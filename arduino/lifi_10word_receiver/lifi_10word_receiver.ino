#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

const int LDR_PIN = 2;
const unsigned long DEBOUNCE_MS = 18;
const unsigned long MIN_PULSE_MS = 80;

const char* MESSAGES[] = {
  "hi", "hello", "how are you?", "I am fine", "ok",
  "good morning", "good afternoon", "good evening",
  "thank you", "sorry"
};

// longest flash time (ms) accepted for each message
const unsigned long LIMITS[] = {
  380, 660, 860, 1060, 1260, 1460, 1660, 1860, 2060, 2350
};

int darkState = HIGH;
bool inPulse = false;
unsigned long pulseStart = 0;
unsigned long lastOnSeen = 0;

void setup() {
  pinMode(LDR_PIN, INPUT);
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  lcd.print("Keep torch OFF");
  delay(1800);

  int highCount = 0;
  for (int i = 0; i < 20; i++) {
    if (digitalRead(LDR_PIN) == HIGH) highCount++;
    delay(10);
  }
  darkState = (highCount >= 10) ? HIGH : LOW;

  lcd.clear();
  lcd.print("Li-Fi Ready");
  lcd.setCursor(0, 1);
  lcd.print("10-Word Mode");
  Serial.println("Li-Fi 10-Word Receiver Ready");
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
    if (t >= MIN_PULSE_MS) {
      showMessage(t);
    }
  }
}

void showMessage(unsigned long t) {
  Serial.print("Pulse ms: ");
  Serial.println(t);

  for (int i = 0; i < 10; i++) {
    if (t <= LIMITS[i]) {
      lcd.clear();
      lcd.print("Received:");
      lcd.setCursor(0, 1);
      lcd.print(MESSAGES[i]);
      Serial.print("Received: ");
      Serial.println(MESSAGES[i]);
      return;
    }
  }

  lcd.clear();
  lcd.print("No Data Found");
  lcd.setCursor(0, 1);
  lcd.print("Pulse Too Long");
}
