#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// Hardware wiring:
//   - I2C 16x2 LCD at address 0x27 (change to 0x3F if needed)
//   - LDR module digital output (DO) connected to Arduino Pin 2
LiquidCrystal_I2C lcd(0x27, 16, 2);

const int LDR_PIN = 2;
const int MAX_MSG_LEN = 64;

// Optical edge debounce (ms) to ignore LM393 comparator chatter on bright camera flash
const unsigned long DEBOUNCE_MS = 18;
const unsigned long MIN_PULSE_MS = 30;

// Dual-Profile Auto-Detection:
//   1) FAST / SCREEN Profile (START = 380 ms, range 280..460 ms):
//      - Bit 0 : 30 .. 125 ms   (app sends 70 ms)
//      - Bit 1 : 126 .. 279 ms  (app sends 190 ms)
//      - END   : 461 .. 800 ms  (app sends 560 ms)
//      - Gap   : 100 ms OFF
//
//   2) TORCH-SAFE PRO Profile (START = 950 ms, range 780..1250 ms):
//      Automatically selected by Web App when using Rear Camera Flash
//      - Bit 0 : 45 .. 225 ms   (app sends 130 ms)
//      - Bit 1 : 226 .. 460 ms  (app sends 330 ms)
//      - END   : 461 .. 779 ms  (app sends 620 ms)
//      - Gap   : 220 ms OFF (gives Camera2 HAL & LDR time to recover)

const unsigned long FAST_START_MIN = 280;
const unsigned long FAST_START_MAX = 460;
const unsigned long FAST_BIT0_MAX  = 125;
const unsigned long FAST_BIT1_MAX  = 279;
const unsigned long FAST_END_MIN   = 461;
const unsigned long FAST_END_MAX   = 770;
const unsigned long FAST_TIMEOUT   = 850;

const unsigned long TORCH_START_MIN = 780;
const unsigned long TORCH_START_MAX = 1250;
const unsigned long TORCH_BIT0_MAX  = 225;
const unsigned long TORCH_BIT1_MAX  = 460;
const unsigned long TORCH_END_MIN   = 461;
const unsigned long TORCH_END_MAX   = 770;
const unsigned long TORCH_TIMEOUT   = 1500;

const unsigned long SCROLL_STEP_MS  = 380;
const unsigned long ERROR_SHOW_MS   = 2200;

enum RxProfile {
  PROFILE_FAST = 0,
  PROFILE_TORCH = 1
};

int darkState = HIGH;
bool inPulse = false;
unsigned long pulseStart = 0;
unsigned long lastOnSeen = 0;
unsigned long lastEdgeTime = 0;

bool receiving = false;
RxProfile activeProfile = PROFILE_FAST;
char msgBuf[MAX_MSG_LEN + 1];
int msgLen = 0;
uint8_t currentByte = 0;
int bitCount = 0;

bool scrolling = false;
int scrollOffset = 0;
int scrollPauseTicks = 0;
unsigned long lastScrollTime = 0;

bool showingError = false;
unsigned long errorShownAt = 0;

void showReadyScreen() {
  lcd.clear();
  lcd.print("Li-Fi Ready");
  lcd.setCursor(0, 1);
  lcd.print("Torch+Screen OK");
}

void showNoDataError(const char* line2) {
  receiving = false;
  scrolling = false;
  showingError = true;
  errorShownAt = millis();
  lcd.clear();
  lcd.print("No Data Found");
  lcd.setCursor(0, 1);
  lcd.print(line2);
  Serial.print("ERR: ");
  Serial.println(line2);
}

void setup() {
  pinMode(LDR_PIN, INPUT);
  Serial.begin(9600);

  lcd.init();
  lcd.backlight();
  lcd.print("Keep torch OFF");
  lcd.setCursor(0, 1);
  lcd.print("Calibrating...");
  delay(1800);

  // Sample 25 times over 250ms for rock-solid ambient calibration
  int highCount = 0;
  for (int i = 0; i < 25; i++) {
    if (digitalRead(LDR_PIN) == HIGH) highCount++;
    delay(10);
  }
  darkState = (highCount >= 13) ? HIGH : LOW;

  showReadyScreen();
  Serial.print("Li-Fi Receiver Ready | darkState=");
  Serial.println(darkState == HIGH ? "HIGH" : "LOW");
}

void loop() {
  unsigned long now = millis();
  bool rawOn = (digitalRead(LDR_PIN) != darkState);

  if (rawOn) {
    if (!inPulse) {
      inPulse = true;
      pulseStart = now;
    }
    lastOnSeen = now;
  } else if (inPulse && (now - lastOnSeen >= DEBOUNCE_MS)) {
    inPulse = false;
    unsigned long t = lastOnSeen - pulseStart;
    lastEdgeTime = lastOnSeen;
    if (t >= MIN_PULSE_MS) {
      handlePulse(t);
    }
  }

  unsigned long activeTimeout = (activeProfile == PROFILE_TORCH) ? TORCH_TIMEOUT : FAST_TIMEOUT;
  if (receiving && !inPulse && (now - lastEdgeTime > activeTimeout)) {
    if (msgLen > 0) {
      finalizeMessage();
    } else {
      showNoDataError("Signal Timeout");
    }
  }

  if (showingError && !receiving && (now - errorShownAt >= ERROR_SHOW_MS)) {
    showingError = false;
    showReadyScreen();
  }

  if (scrolling && !receiving && !showingError && (now - lastScrollTime >= SCROLL_STEP_MS)) {
    lastScrollTime = now;
    updateScrollDisplay();
  }
}

void beginFrame(RxProfile profile) {
  activeProfile = profile;
  receiving = true;
  scrolling = false;
  showingError = false;
  msgLen = 0;
  msgBuf[0] = '\0';
  currentByte = 0;
  bitCount = 0;

  lcd.clear();
  lcd.print(profile == PROFILE_TORCH ? "Rx Torch..." : "Rx Fast...");
  Serial.print("START ");
  Serial.println(profile == PROFILE_TORCH ? "TORCH" : "FAST");
}

void handlePulse(unsigned long t) {
  Serial.print("P:");
  Serial.println(t);

  // Detect TORCH-SAFE START frame (works even if re-triggered mid-stream)
  if (t >= TORCH_START_MIN && t <= TORCH_START_MAX) {
    beginFrame(PROFILE_TORCH);
    return;
  }

  // Detect FAST START frame when idle (or if not already in TORCH mode)
  if (!receiving && t >= FAST_START_MIN && t <= FAST_START_MAX) {
    beginFrame(PROFILE_FAST);
    return;
  }

  if (!receiving) {
    return;
  }

  if (activeProfile == PROFILE_TORCH) {
    if (t >= TORCH_END_MIN && t <= TORCH_END_MAX) {
      if (msgLen > 0) {
        finalizeMessage();
      } else {
        showNoDataError("Empty Torch Rx");
      }
      receiving = false;
      return;
    }

    if (t > TORCH_END_MAX) {
      if (msgLen > 0) {
        finalizeMessage();
      } else {
        showNoDataError("Pulse Merged");
      }
      receiving = false;
      return;
    }

    uint8_t bitVal = (t <= TORCH_BIT0_MAX) ? 0 : 1;
    pushBit(bitVal);
  } else {
    // PROFILE_FAST
    if (t >= FAST_START_MIN && t <= FAST_START_MAX) {
      beginFrame(PROFILE_FAST);
      return;
    }

    if (t >= FAST_END_MIN && t <= FAST_END_MAX) {
      if (msgLen > 0) {
        finalizeMessage();
      } else {
        showNoDataError("Empty Fast Rx");
      }
      receiving = false;
      return;
    }

    if (t > FAST_END_MAX) {
      if (msgLen > 0) {
        finalizeMessage();
      } else {
        showNoDataError("Pulse Too Long");
      }
      receiving = false;
      return;
    }

    uint8_t bitVal = (t <= FAST_BIT0_MAX) ? 0 : 1;
    pushBit(bitVal);
  }
}

void pushBit(uint8_t bitVal) {
  currentByte = (currentByte << 1) | bitVal;
  bitCount++;

  if (bitCount == 8) {
    if (msgLen < MAX_MSG_LEN && currentByte >= 32 && currentByte <= 126) {
      msgBuf[msgLen++] = (char)currentByte;
      msgBuf[msgLen] = '\0';
      showLivePreview();
    }
    bitCount = 0;
    currentByte = 0;
  }
}

void showLivePreview() {
  lcd.setCursor(0, 1);
  int startIdx = (msgLen > 16) ? (msgLen - 16) : 0;
  for (int i = 0; i < 16; i++) {
    int idx = startIdx + i;
    lcd.print((idx < msgLen) ? msgBuf[idx] : ' ');
  }
}

void finalizeMessage() {
  receiving = false;
  showingError = false;
  Serial.print("Received: ");
  Serial.println(msgBuf);

  lcd.clear();
  lcd.print("Received:");
  lcd.setCursor(0, 1);

  if (msgLen <= 16) {
    lcd.print(msgBuf);
    scrolling = false;
  } else {
    for (int i = 0; i < 16; i++) {
      lcd.print(msgBuf[i]);
    }
    scrolling = true;
    scrollOffset = 0;
    scrollPauseTicks = 3;
    lastScrollTime = millis();
  }
}

void updateScrollDisplay() {
  if (scrollPauseTicks > 0) {
    scrollPauseTicks--;
    return;
  }

  int maxOffset = msgLen - 16;
  scrollOffset++;
  if (scrollOffset > maxOffset) {
    scrollOffset = 0;
    scrollPauseTicks = 3;
  } else if (scrollOffset == maxOffset) {
    scrollPauseTicks = 3;
  }

  lcd.setCursor(0, 1);
  for (int i = 0; i < 16; i++) {
    lcd.print(msgBuf[scrollOffset + i]);
  }
}
