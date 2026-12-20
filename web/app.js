// Li-Fi Photonics Studio v3.0
// Features:
//  - Dual-Profile Optical Protocol:
//      1) Torch-Safe Pro (START 950ms, BIT0 130ms, BIT1 330ms, END 620ms, GAP 220ms) -> Rear Camera Flash
//      2) Fast Screen    (START 380ms, BIT0 70ms,  BIT1 190ms, END 560ms, GAP 100ms) -> Screen Flash / APK
//  - Active <video> stream sink fix for Android Chrome Camera2 Torch reliability
//  - 10-Word Legacy Mode compatible with lifi_10word_receiver.ino
//  - Full-HD Canvas Photon Grid, Laser Beam Tunnel, Digital Phosphor Oscilloscope & 16x2 I2C LCD Twin

const LEGACY_MESSAGES = [
  { text: "hi", pulseMs: 270 }, // bumped from 230 -> 270ms for safer torch margin (limit <= 380ms)
  { text: "hello", pulseMs: 520 },
  { text: "how are you?", pulseMs: 760 },
  { text: "I am fine", pulseMs: 960 },
  { text: "ok", pulseMs: 1160 },
  { text: "good morning", pulseMs: 1360 },
  { text: "good afternoon", pulseMs: 1560 },
  { text: "good evening", pulseMs: 1760 },
  { text: "thank you", pulseMs: 1960 },
  { text: "sorry", pulseMs: 2200 }
];

const UNLIMITED_SAMPLES = [
  "Hello Li-Fi!",
  "Arduino Uno",
  "100% Working",
  "Optics 2026",
  "Mini Project"
];

const PROFILES = {
  torch_safe: {
    name: "Torch-Safe Pro",
    START_ON_MS: 950,  // Arduino accepts 780..1250ms
    BIT_0_MS: 130,     // Arduino accepts 45..225ms
    BIT_1_MS: 330,     // Arduino accepts 226..460ms
    END_ON_MS: 620,    // Arduino accepts 461..770ms
    GAP_OFF_MS: 220,   // Allows Camera2 HAL + CdS LDR full recovery
    PRE_SETTLE_MS: 350
  },
  fast: {
    name: "Fast Screen",
    START_ON_MS: 380,  // Arduino accepts 280..460ms
    BIT_0_MS: 70,      // Arduino accepts 30..125ms
    BIT_1_MS: 190,     // Arduino accepts 126..279ms
    END_ON_MS: 560,    // Arduino accepts 461..770ms
    GAP_OFF_MS: 100,
    PRE_SETTLE_MS: 180
  }
};

const state = {
  mode: "unlimited",         // "unlimited" | "legacy"
  emitter: "auto",           // "auto" | "torch" | "screen"
  timingProfile: "auto",     // "auto" | "torch_safe" | "fast"
  soundEnabled: true,
  loopEnabled: false,
  isTransmitting: false,
  abortFlag: false,
  torchStream: null,
  torchTrack: null,
  torchSupported: false,
  torchLabel: "",
  torchLatencyMs: null,
  lightOn: false,
  activePulseKind: "idle",   // "idle" | "start" | "bit0" | "bit1" | "end"
  history: [],
  serialPort: null,
  serialReader: null,
  serialConnected: false,
  lcdScrollTimer: null
};

// DOM References
const bootOverlay = document.getElementById("bootOverlay");
const skipBootBtn = document.getElementById("skipBootBtn");
const torchVideoSink = document.getElementById("torchVideoSink");
const httpWarnBanner = document.getElementById("httpWarnBanner");
const dismissWarnBtn = document.getElementById("dismissWarnBtn");

const headerOrb = document.getElementById("headerOrb");
const systemBadge = document.getElementById("systemBadge");
const systemBadgeText = document.getElementById("systemBadgeText");
const soundToggleBtn = document.getElementById("soundToggleBtn");
const serialConnectBtn = document.getElementById("serialConnectBtn");
const serialConnectBtn2 = document.getElementById("serialConnectBtn2");
const serialBtnText = document.getElementById("serialBtnText");
const aboutBtn = document.getElementById("aboutBtn");

const modeUnlimitedBtn = document.getElementById("modeUnlimitedBtn");
const modeLegacyBtn = document.getElementById("modeLegacyBtn");
const messageInput = document.getElementById("messageInput");
const clearInputBtn = document.getElementById("clearInputBtn");
const charCountBadge = document.getElementById("charCountBadge");
const metricBytes = document.getElementById("metricBytes");
const metricPulses = document.getElementById("metricPulses");
const metricEta = document.getElementById("metricEta");

const presetsTitle = document.getElementById("presetsTitle");
const presetsSketchHint = document.getElementById("presetsSketchHint");
const presetChips = document.getElementById("presetChips");

const sendBtn = document.getElementById("sendBtn");
const sendBtnText = document.getElementById("sendBtnText");
const loopToggleBtn = document.getElementById("loopToggleBtn");

const pulseDot = document.getElementById("pulseDot");
const statusText = document.getElementById("statusText");
const progressPct = document.getElementById("progressPct");
const progressBar = document.getElementById("progressBar");
const pulseLabel = document.getElementById("pulseLabel");
const elapsedLabel = document.getElementById("elapsedLabel");

const emitterGroup = document.getElementById("emitterGroup");
const profileGroup = document.getElementById("profileGroup");
const activeProfileNote = document.getElementById("activeProfileNote");
const testFlashBtn = document.getElementById("testFlashBtn");
const calibrateTorchBtn = document.getElementById("calibrateTorchBtn");
const torchDiagText = document.getElementById("torchDiagText");

const signalStatePill = document.getElementById("signalStatePill");
const logoWrap = document.getElementById("logoWrap");
const ldrGraphic = document.getElementById("ldrGraphic");
const emitterNodeSub = document.getElementById("emitterNodeSub");
const beamPacketTag = document.getElementById("beamPacketTag");

const lcdRow0 = document.getElementById("lcdRow0");
const lcdRow1 = document.getElementById("lcdRow1");
const lcdSyncMode = document.getElementById("lcdSyncMode");

const tabBitstreamBtn = document.getElementById("tabBitstreamBtn");
const tabHistoryBtn = document.getElementById("tabHistoryBtn");
const tabSerialBtn = document.getElementById("tabSerialBtn");
const tabBitstream = document.getElementById("tabBitstream");
const tabHistory = document.getElementById("tabHistory");
const tabSerial = document.getElementById("tabSerial");

const protocolSpecs = document.getElementById("protocolSpecs");
const bitstreamSummary = document.getElementById("bitstreamSummary");
const bitstreamGrid = document.getElementById("bitstreamGrid");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const serialStatusText = document.getElementById("serialStatusText");
const serialConsole = document.getElementById("serialConsole");

const screenFlashOverlay = document.getElementById("screenFlashOverlay");
const flashOverlayProgress = document.getElementById("flashOverlayProgress");
const flashOverlayStep = document.getElementById("flashOverlayStep");
const cancelFlashBtn = document.getElementById("cancelFlashBtn");

const aboutBackdrop = document.getElementById("aboutBackdrop");
const aboutPresetList = document.getElementById("aboutPresetList");
const aboutOkBtn = document.getElementById("aboutOkBtn");
const aboutCloseX = document.getElementById("aboutCloseX");

// Canvases
const bgCanvas = document.getElementById("bgCanvas");
const beamCanvas = document.getElementById("beamCanvas");
const scopeCanvas = document.getElementById("scopeCanvas");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// =========================================================================
// Web Audio API Optical Synth
// =========================================================================
let audioCtx = null;
function playTone(freq, durationMs, gainVal = 0.04, type = "sine") {
  if (!state.soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationMs / 1000 + 0.02);
  } catch {
    // Ignore audio errors
  }
}

function playSuccessChime() {
  playTone(587.33, 90, 0.05, "triangle");
  setTimeout(() => playTone(880, 140, 0.05, "triangle"), 95);
  setTimeout(() => playTone(1174.66, 220, 0.045, "sine"), 195);
}

// =========================================================================
// Boot Overlay & Secure Context Notice
// =========================================================================
function hideBootOverlay() {
  bootOverlay.classList.add("fade-out");
}
setTimeout(hideBootOverlay, 1250);
skipBootBtn.addEventListener("click", hideBootOverlay);

if (!window.isSecureContext) {
  httpWarnBanner.classList.remove("hidden");
}
dismissWarnBtn.addEventListener("click", () => {
  httpWarnBanner.classList.add("hidden");
});

// =========================================================================
// LCD 16x2 Digital Twin Controller
// =========================================================================
function padLcd(str) {
  return String(str || "").slice(0, 16).padEnd(16, " ");
}

function stopLcdScroll() {
  if (state.lcdScrollTimer) {
    clearInterval(state.lcdScrollTimer);
    state.lcdScrollTimer = null;
  }
}

function setLcdDisplay(line0, line1, scrollLongLine1 = false) {
  stopLcdScroll();
  lcdRow0.textContent = padLcd(line0);
  const full = String(line1 || "");
  if (!scrollLongLine1 || full.length <= 16) {
    lcdRow1.textContent = padLcd(full);
    return;
  }

  let offset = 0;
  let pause = 3;
  const maxOffset = full.length - 16;
  lcdRow1.textContent = full.slice(0, 16);

  state.lcdScrollTimer = setInterval(() => {
    if (pause > 0) {
      pause--;
      return;
    }
    offset++;
    if (offset > maxOffset) {
      offset = 0;
      pause = 3;
    } else if (offset === maxOffset) {
      pause = 3;
    }
    lcdRow1.textContent = full.slice(offset, offset + 16);
  }, 380);
}

// =========================================================================
// Timing Profile & Payload Metrics
// =========================================================================
function getEffectiveProfile(useTorchOverride = null) {
  if (state.timingProfile === "torch_safe") return PROFILES.torch_safe;
  if (state.timingProfile === "fast") return PROFILES.fast;

  // "auto": choose Torch-Safe Pro whenever rear torch is selected/active
  const expectTorch =
    useTorchOverride !== null
      ? useTorchOverride
      : state.emitter === "torch" || (state.emitter === "auto" && (state.torchSupported || window.isSecureContext));
  return expectTorch ? PROFILES.torch_safe : PROFILES.fast;
}

function setStatus(text, type = "") {
  statusText.textContent = text;
  statusText.className = "status-text" + (type ? ` ${type}` : "");

  systemBadge.classList.remove("tx", "err");
  if (type === "error") {
    systemBadge.classList.add("err");
    systemBadgeText.textContent = "ATTENTION";
  } else if (state.isTransmitting) {
    systemBadge.classList.add("tx");
    systemBadgeText.textContent = "OPTICAL TX ACTIVE";
  } else if (type === "success") {
    systemBadgeText.textContent = "FRAME DELIVERED";
  } else {
    systemBadgeText.textContent = state.torchSupported ? "TORCH LOCKED READY" : "OPTICAL LINK READY";
  }
}

function updatePayloadInspector() {
  const raw = messageInput.value;
  const clean = raw.trim();
  const prof = getEffectiveProfile();

  charCountBadge.textContent = `${raw.length} / 64 chars`;

  if (state.mode === "legacy") {
    const match = LEGACY_MESSAGES.find((m) => m.text.toLowerCase() === clean.toLowerCase());
    metricBytes.textContent = match ? "1 preset frame" : "Not in 10 presets";
    metricPulses.textContent = "1 timed pulse";
    metricEta.textContent = match ? `~${((match.pulseMs + 120) / 1000).toFixed(2)}s` : "—";
    renderProtocolSpecs(prof, true);
    renderLegacyBitstream(match);
    return;
  }

  const bytes = new TextEncoder().encode(clean).slice(0, 64);
  const pulseCount = bytes.length > 0 ? bytes.length * 8 + 2 : 0;
  let totalMs = 0;
  if (bytes.length > 0) {
    totalMs += prof.PRE_SETTLE_MS + prof.START_ON_MS + prof.GAP_OFF_MS + prof.END_ON_MS + 100;
    for (let i = 0; i < bytes.length; i++) {
      for (let bit = 7; bit >= 0; bit--) {
        const isOne = (bytes[i] >> bit) & 1;
        totalMs += (isOne ? prof.BIT_1_MS : prof.BIT_0_MS) + prof.GAP_OFF_MS;
      }
    }
  }

  metricBytes.textContent = `${bytes.length} byte${bytes.length === 1 ? "" : "s"}`;
  metricPulses.textContent = `${pulseCount} pulses`;
  metricEta.textContent = bytes.length ? `~${(totalMs / 1000).toFixed(1)}s ETA` : "0.0s";

  renderProtocolSpecs(prof, false);
  renderUnlimitedBitstream(bytes);
}

function renderProtocolSpecs(prof, isLegacy) {
  if (isLegacy) {
    protocolSpecs.innerHTML = `
      <div class="spec-card"><div class="spec-name">MODE</div><div class="spec-val">10-Word Legacy</div></div>
      <div class="spec-card"><div class="spec-name">PULSE RANGE</div><div class="spec-val">270 &ndash; 2200 ms</div></div>
      <div class="spec-card"><div class="spec-name">SKETCH</div><div class="spec-val">lifi_10word</div></div>
      <div class="spec-card"><div class="spec-name">DEBOUNCE</div><div class="spec-val">18 ms Optical</div></div>
    `;
    return;
  }

  protocolSpecs.innerHTML = `
    <div class="spec-card"><div class="spec-name">PROFILE</div><div class="spec-val">${prof.name}</div></div>
    <div class="spec-card"><div class="spec-name">START / END</div><div class="spec-val">${prof.START_ON_MS} / ${prof.END_ON_MS} ms</div></div>
    <div class="spec-card"><div class="spec-name">BIT 0 / BIT 1</div><div class="spec-val">${prof.BIT_0_MS} / ${prof.BIT_1_MS} ms</div></div>
    <div class="spec-card"><div class="spec-name">OFF RECOVERY GAP</div><div class="spec-val">${prof.GAP_OFF_MS} ms</div></div>
  `;
}

function renderLegacyBitstream(match) {
  if (!match) {
    bitstreamSummary.textContent = "Select a preset";
    bitstreamGrid.innerHTML = `<div class="empty-state">Enter or tap one of the 10 preset phrases on the left (e.g., "hello", "thank you").</div>`;
    return;
  }
  bitstreamSummary.textContent = `1 pulse (${match.pulseMs} ms)`;
  bitstreamGrid.innerHTML = `
    <div class="frame-card" id="frameCard-0">
      <span class="frame-char">PRESET "${escapeHtml(match.text)}"</span>
      <span class="frame-hex">${match.pulseMs} ms ON</span>
    </div>
  `;
