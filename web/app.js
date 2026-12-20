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
}

function renderUnlimitedBitstream(bytes) {
  if (!bytes.length) {
    bitstreamSummary.textContent = "0 pulses";
    bitstreamGrid.innerHTML = `<div class="empty-state">Type a message to inspect its live ASCII binary framing.</div>`;
    return;
  }

  bitstreamSummary.textContent = `${bytes.length * 8 + 2} optical pulses`;
  const parts = [];

  parts.push(`
    <div class="frame-card" id="frameStartCard">
      <span class="frame-char">START FRAME</span>
      <span class="frame-hex">SYNC PREAMBLE</span>
    </div>
  `);

  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    const ch = b === 32 ? "SPC" : b >= 33 && b <= 126 ? String.fromCharCode(b) : "?";
    const hex = "0x" + b.toString(16).toUpperCase().padStart(2, "0");
    let bitsHtml = "";
    for (let bit = 7; bit >= 0; bit--) {
      const val = (b >> bit) & 1;
      const bitIdx = 7 - bit;
      bitsHtml += `<span class="bit-cell ${val ? "one" : "zero"}" id="bit-${i}-${bitIdx}">${val}</span>`;
    }
    parts.push(`
      <div class="frame-card" id="byteCard-${i}">
        <span class="frame-char">${escapeHtml(ch)} <span class="frame-hex">${hex}</span></span>
        <div class="bits-row">${bitsHtml}</div>
      </div>
    `);
  }

  parts.push(`
    <div class="frame-card" id="frameEndCard">
      <span class="frame-char">END FRAME</span>
      <span class="frame-hex">EOT LOCK</span>
    </div>
  `);

  bitstreamGrid.innerHTML = parts.join("");
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// =========================================================================
// Presets & UI Sync
// =========================================================================
function populatePresets() {
  presetChips.innerHTML = "";
  aboutPresetList.innerHTML = "";

  const list = state.mode === "unlimited"
    ? UNLIMITED_SAMPLES.map((t) => ({ text: t }))
    : LEGACY_MESSAGES;

  list.forEach((item) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "preset-chip";
    chip.textContent = item.text;
    chip.addEventListener("click", () => {
      messageInput.value = item.text;
      updatePayloadInspector();
      messageInput.focus();
    });
    presetChips.appendChild(chip);
  });

  LEGACY_MESSAGES.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item.text;
    li.title = "Tap to load preset";
    li.addEventListener("click", () => {
      state.mode = "legacy";
      messageInput.value = item.text;
      syncUI();
      closeAboutDialog();
    });
    aboutPresetList.appendChild(li);
  });
}

function syncUI() {
  const isUnlimited = state.mode === "unlimited";
  modeUnlimitedBtn.classList.toggle("active", isUnlimited);
  modeLegacyBtn.classList.toggle("active", !isUnlimited);

  presetsTitle.textContent = isUnlimited ? "Quick Demo Payloads" : "10-Word Arduino Presets (tap to fill)";
  presetsSketchHint.textContent = isUnlimited ? "lifi_unlimited_receiver.ino" : "lifi_10word_receiver.ino";
  messageInput.placeholder = isUnlimited
    ? "Type any word, number, or sentence..."
    : "Enter one of 10 preset words...";

  emitterGroup.querySelectorAll(".choice-chip").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.emitter === state.emitter);
  });

  profileGroup.querySelectorAll(".choice-chip").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.profile === state.timingProfile);
  });

  const activeProf = getEffectiveProfile();
  activeProfileNote.textContent =
    state.timingProfile === "auto"
      ? `Auto: ${activeProf.name}`
      : `Manual: ${activeProf.name}`;

  emitterNodeSub.textContent =
    state.emitter === "screen" ? "Screen Matrix Flash" : "Rear Camera LED";

  if (!state.isTransmitting) {
    setLcdDisplay("Li-Fi Ready", isUnlimited ? "Torch+Screen OK" : "10-Word Mode");
  }

  populatePresets();
  updatePayloadInspector();
}

// =========================================================================
// Rear Camera Torch Controller (Fixed with Active Video Sink + Multi-Lens Scan)
// =========================================================================
function releaseTorchStream() {
  if (state.torchStream) {
    state.torchStream.getTracks().forEach((t) => {
      try { t.stop(); } catch {}
    });
  }
  torchVideoSink.srcObject = null;
  state.torchStream = null;
  state.torchTrack = null;
  state.torchSupported = false;
}

async function attachStreamToSink(stream) {
  torchVideoSink.srcObject = stream;
  try {
    await torchVideoSink.play();
  } catch {
    // Autoplay muted playsinline usually succeeds
  }
  // Allow Android Camera2 CaptureSession to initialize frame pumping
  await sleep(180);
}

async function probeTrackTorch(track) {
  const caps = track.getCapabilities ? track.getCapabilities() : {};
  if (caps && caps.torch === true) {
    return { supported: true, blinked: false };
  }
  // Fallback probe for devices that omit torch in getCapabilities()
  try {
    await track.applyConstraints({ advanced: [{ torch: true }] });
    await sleep(80);
    await track.applyConstraints({ advanced: [{ torch: false }] });
    await sleep(220);
    return { supported: true, blinked: true };
  } catch {
    return { supported: false, blinked: false };
  }
}

async function initTorchIfAvailable() {
  if (state.emitter === "screen") {
    return { ok: false, reason: "Screen Flash selected" };
  }

  if (state.torchTrack && state.torchTrack.readyState === "live" && state.torchSupported) {
    return { ok: true, reason: "" };
  }

  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const msg = "HTTP blocks camera torch. Use Screen Flash, HTTPS (--https), or adb reverse.";
    torchDiagText.textContent = "Blocked (Insecure HTTP)";
    return { ok: false, reason: msg };
  }

  releaseTorchStream();
  torchDiagText.textContent = "Probing rear camera flash...";

  const tryOpenDevice = async (videoConstraints) => {
    const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    await attachStreamToSink(stream);
    const track = stream.getVideoTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      return null;
    }
    const res = await probeTrackTorch(track);
    if (res.supported) {
      return { stream, track };
    }
    stream.getTracks().forEach((t) => t.stop());
    return null;
  };

  try {
    // 1) Try primary rear camera (low res = fast Camera2 pipeline startup)
    let found = await tryOpenDevice({
      facingMode: { ideal: "environment" },
      width: { ideal: 640 },
      height: { ideal: 480 }
    });

    // 2) Scan all rear lenses on multi-camera phones (ultra-wide/macro often lack flash)
    if (!found) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === "videoinput");
      for (const dev of videoInputs) {
        if (dev.label && /front|selfie|user/i.test(dev.label)) continue;
        try {
          found = await tryOpenDevice({
            deviceId: { exact: dev.deviceId },
            width: { ideal: 640 },
            height: { ideal: 480 }
          });
          if (found) break;
        } catch {
          // Try next lens
        }
      }
    }

    if (found) {
      state.torchStream = found.stream;
      state.torchTrack = found.track;
      state.torchSupported = true;
      state.torchLabel = found.track.label || "Rear Camera LED";
      torchDiagText.textContent = `Locked: ${state.torchLabel}`;
      return { ok: true, reason: "" };
    }

    torchDiagText.textContent = "No rear flash found (Screen fallback)";
    return { ok: false, reason: "No torch-capable rear camera found on this device." };
  } catch (err) {
    torchDiagText.textContent = `Camera error (${err.name || "denied"})`;
    return { ok: false, reason: `Camera error: ${err.message || err.name}` };
  }
}

async function calibrateRearTorch() {
  if (state.isTransmitting) return;
  setStatus("Calibrating rear camera torch HAL...");
  const prevEmitter = state.emitter;
  if (prevEmitter === "screen") {
    state.emitter = "auto";
    syncUI();
  }

  const res = await initTorchIfAvailable();
  if (!res.ok) {
    setStatus(res.reason, "error");
    return;
  }

  const t0 = performance.now();
  await state.torchTrack.applyConstraints({ advanced: [{ torch: true }] });
  const onCost = performance.now() - t0;
  await sleep(140);
  const t1 = performance.now();
  await state.torchTrack.applyConstraints({ advanced: [{ torch: false }] });
  const offCost = performance.now() - t1;

  const avgMs = Math.round((onCost + offCost) / 2);
  state.torchLatencyMs = avgMs;
  torchDiagText.textContent = `Locked (${avgMs}ms HAL) — ${state.torchLabel}`;
  setStatus(`Rear torch calibrated (~${avgMs} ms HAL latency)`, "success");
  playSuccessChime();
}

// =========================================================================
// Light State Control (Physical Torch + Visual HUD Sync)
// =========================================================================
async function setLight(on, useTorch, kind = "bit0") {
  state.lightOn = on;
  state.activePulseKind = on ? kind : "idle";

  pulseDot.classList.toggle("on", on);
  headerOrb.classList.toggle("flashing", on);
  logoWrap.classList.toggle("glowing", on);
  ldrGraphic.classList.toggle("lit", on);
  signalStatePill.classList.toggle("high", on);
  signalStatePill.textContent = on ? `HIGH // ${kind.toUpperCase()}` : "LOW // 0 mW";

  if (on) {
    if (kind === "start") playTone(740, 65, 0.045, "triangle");
    else if (kind === "end") playTone(880, 75, 0.045, "triangle");
    else if (kind === "bit1") playTone(620, 45, 0.035, "sine");
    else playTone(440, 35, 0.03, "sine");
    spawnBeamPacket(kind);
  }

  if (useTorch && state.torchTrack) {
    try {
      await state.torchTrack.applyConstraints({
        advanced: [{ torch: on }]
      });
    } catch (err) {
      console.warn("Torch applyConstraints error:", err);
    }
  } else if (!useTorch) {
    screenFlashOverlay.classList.toggle("flash-on", on);
  }
}

// =========================================================================
// Pulse Sequence Builder & Transmitter Engine
// =========================================================================
function buildPulseSequence(text, profile) {
  if (state.mode === "legacy") {
    const normalized = text.trim().toLowerCase();
    const match = LEGACY_MESSAGES.find((m) => m.text.toLowerCase() === normalized);
    if (!match) {
      return {
        error: `Legacy mode only supports the 10 preset phrases. Switch to Unlimited to send "${text.trim()}"!`
      };
    }
    return {
      cleanText: match.text,
      pulses: [
        {
          onMs: match.pulseMs,
          offMs: 140,
          kind: "start",
          label: `Legacy "${match.text}" (${match.pulseMs}ms)`,
          byteIndex: -1,
          bitIndex: -1
        }
      ]
    };
  }

  const cleanText = text.trim();
  if (!cleanText) {
    return { error: "Please enter a message to send." };
  }

  const bytes = new TextEncoder().encode(cleanText).slice(0, 64);
  const pulses = [];

  pulses.push({
    onMs: profile.START_ON_MS,
    offMs: profile.GAP_OFF_MS,
    kind: "start",
    label: `START frame (${profile.START_ON_MS}ms)`,
    byteIndex: -2,
    bitIndex: -1
  });

  for (let b = 0; b < bytes.length; b++) {
    const byteVal = bytes[b];
    const ch = String.fromCharCode(byteVal);
    for (let bit = 7; bit >= 0; bit--) {
      const isOne = (byteVal >> bit) & 1;
      const bitIdx = 7 - bit;
      pulses.push({
        onMs: isOne ? profile.BIT_1_MS : profile.BIT_0_MS,
        offMs: profile.GAP_OFF_MS,
        kind: isOne ? "bit1" : "bit0",
        label: `Char '${ch}' bit ${bitIdx + 1}/8 = ${isOne ? "1" : "0"}`,
        byteIndex: b,
        bitIndex: bitIdx,
        charDone: bitIdx === 7,
        charValue: ch
      });
    }
  }

  pulses.push({
    onMs: profile.END_ON_MS,
    offMs: 140,
    kind: "end",
    label: `END frame (${profile.END_ON_MS}ms)`,
    byteIndex: -3,
    bitIndex: -1
  });

  return { pulses, cleanText };
}

function highlightBitstreamStep(step, markSent = false) {
  document.querySelectorAll(".bit-cell.active").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".frame-card.active").forEach((el) => el.classList.remove("active"));

  if (step.byteIndex === -2) {
    const el = document.getElementById("frameStartCard");
    if (el) el.classList.toggle("active", !markSent);
    if (el && markSent) el.classList.add("done");
  } else if (step.byteIndex === -3) {
    const el = document.getElementById("frameEndCard");
    if (el) el.classList.toggle("active", !markSent);
    if (el && markSent) el.classList.add("done");
  } else if (step.byteIndex >= 0) {
    const card = document.getElementById(`byteCard-${step.byteIndex}`);
    const cell = document.getElementById(`bit-${step.byteIndex}-${step.bitIndex}`);
    if (card) {
      card.classList.toggle("active", !markSent);
      if (markSent && step.charDone) card.classList.add("done");
    }
    if (cell) {
      if (markSent) cell.classList.add("sent");
      else cell.classList.add("active");
    }
  }
}

async function transmitMessage() {
  if (state.isTransmitting) {
    state.abortFlag = true;
    state.loopEnabled = false;
    loopToggleBtn.classList.remove("active");
    return;
  }

  const rawText = messageInput.value;
  if (!rawText.trim()) {
    setStatus("Please enter a message to send.", "error");
    return;
  }

  state.isTransmitting = true;
  state.abortFlag = false;
  sendBtn.classList.add("transmitting");
  sendBtnText.textContent = "ABORT TRANSMISSION";
  progressBar.style.width = "0%";
  progressPct.textContent = "0%";

  setStatus("Preparing optical emitter...");
  const torchRes = await initTorchIfAvailable();
  let useTorch = torchRes.ok;

  if (!useTorch && state.emitter === "torch") {
    state.isTransmitting = false;
    sendBtn.classList.remove("transmitting");
    sendBtnText.textContent = "TRANSMIT OPTICAL DATA";
    setStatus(torchRes.reason || "Rear camera torch unavailable.", "error");
    return;
  }

  const profile = getEffectiveProfile(useTorch);
  const plan = buildPulseSequence(rawText, profile);
  if (plan.error) {
    state.isTransmitting = false;
    sendBtn.classList.remove("transmitting");
    sendBtnText.textContent = "TRANSMIT OPTICAL DATA";
    setStatus(plan.error, "error");
    return;
  }

  updatePayloadInspector();

  if (!useTorch) {
    screenFlashOverlay.classList.remove("hidden");
    screenFlashOverlay.classList.remove("flash-on");
    flashOverlayProgress.textContent = "0%";
    flashOverlayStep.textContent = "Align LDR sensor...";
    setStatus(torchRes.reason ? "Fallback: Screen Flash Active" : "Transmitting via Screen Flash...");
    await sleep(profile.PRE_SETTLE_MS);
  } else {
    setStatus(`Rear Torch TX (${profile.name})...`);
    await sleep(profile.PRE_SETTLE_MS);
  }

  const pulses = plan.pulses;
  const startTime = performance.now();
  let decodedPreview = "";
  let wasAborted = false;

  if (state.mode === "unlimited") {
    setLcdDisplay(useTorch ? "Rx Torch..." : "Rx Fast...", "");
  } else {
    setLcdDisplay("Receiving...", "Legacy Pulse");
  }

  try {
    for (let i = 0; i < pulses.length; i++) {
      if (state.abortFlag) {
        wasAborted = true;
        break;
      }

      const step = pulses[i];
      pulseLabel.textContent = step.label;
      beamPacketTag.textContent = step.kind.toUpperCase();
      if (!useTorch) flashOverlayStep.textContent = step.label;

      highlightBitstreamStep(step, false);
      await setLight(true, useTorch, step.kind);
      await sleep(step.onMs);

      if (state.abortFlag) {
        wasAborted = true;
        break;
      }

      await setLight(false, useTorch, step.kind);
      highlightBitstreamStep(step, true);

      if (step.charDone && step.charValue) {
        decodedPreview += step.charValue;
        const view = decodedPreview.length > 16 ? decodedPreview.slice(-16) : decodedPreview;
        setLcdDisplay(useTorch ? "Rx Torch..." : "Rx Fast...", view);
      }

      await sleep(step.offMs);

      const pct = Math.round(((i + 1) / pulses.length) * 100);
      const elapsedSec = ((performance.now() - startTime) / 1000).toFixed(1);
      progressBar.style.width = `${pct}%`;
      progressPct.textContent = `${pct}%`;
      elapsedLabel.textContent = `${elapsedSec}s`;
      if (!useTorch) flashOverlayProgress.textContent = `${pct}%`;
      setStatus(`Transmitting (${useTorch ? "Rear Torch" : "Screen"})... ${pct}%`);
    }
  } finally {
    await setLight(false, useTorch);
    screenFlashOverlay.classList.add("hidden");
    screenFlashOverlay.classList.remove("flash-on");
    beamPacketTag.textContent = "CARRIER READY";

    state.isTransmitting = false;
    state.abortFlag = false;
    sendBtn.classList.remove("transmitting");
    sendBtnText.textContent = "TRANSMIT OPTICAL DATA";

    if (wasAborted) {
      pulseLabel.textContent = "Transmission aborted";
      setStatus("Transmission cancelled.", "error");
      setLcdDisplay("Li-Fi Ready", "Cancelled");
    } else {
      const totalSec = ((performance.now() - startTime) / 1000).toFixed(1);
      pulseLabel.textContent = `Complete in ${totalSec}s`;
      setStatus(`Data sent! (${totalSec}s via ${useTorch ? "Rear Torch" : "Screen"})`, "success");
      setLcdDisplay("Received:", plan.cleanText, true);
      playSuccessChime();
      addHistoryRecord({
        text: plan.cleanText,
        mode: state.mode,
        emitter: useTorch ? "Rear Torch" : "Screen Flash",
        profile: state.mode === "legacy" ? "Legacy Pulse" : profile.name,
        duration: `${totalSec}s`,
        time: new Date().toLocaleTimeString()
      });

      if (state.loopEnabled) {
        setTimeout(() => {
          if (state.loopEnabled && !state.isTransmitting) transmitMessage();
        }, 2500);
      }
    }
  }
}

async function testTorchFlash() {
  if (state.isTransmitting) return;
  setStatus("Testing light pulse (500ms)...");
  const torchRes = await initTorchIfAvailable();
  const useTorch = torchRes.ok;

  if (!useTorch) {
    screenFlashOverlay.classList.remove("hidden");
    flashOverlayProgress.textContent = "TEST";
    flashOverlayStep.textContent = "500ms Optical Pulse";
    setStatus(torchRes.reason || "Testing Screen Flash (500ms)...");
    await sleep(160);
  } else {
    setStatus("Testing Rear Camera Torch (500ms)...");
  }

  await setLight(true, useTorch, "start");
  await sleep(500);
  await setLight(false, useTorch, "start");
  screenFlashOverlay.classList.add("hidden");
  setStatus(useTorch ? "Rear camera torch test complete!" : "Screen flash test complete!", "success");
}

// =========================================================================
// History Persistence
// =========================================================================
function loadHistory() {
  try {
    const raw = localStorage.getItem("lifi_tx_history_v3");
    if (raw) state.history = JSON.parse(raw);
  } catch {
    state.history = [];
  }
  renderHistory();
}

function addHistoryRecord(item) {
  state.history.unshift(item);
  state.history = state.history.slice(0, 20);
  try {
    localStorage.setItem("lifi_tx_history_v3", JSON.stringify(state.history));
  } catch {}
  renderHistory();
}

function renderHistory() {
  if (!state.history.length) {
    historyList.innerHTML = `<div class="empty-state">No transmissions recorded yet. Send a message to see live telemetry!</div>`;
    return;
  }
  historyList.innerHTML = state.history
    .map(
      (item, idx) => `
      <div class="history-item">
        <div>
          <div class="history-msg">${escapeHtml(item.text)}</div>
          <div class="history-meta">${escapeHtml(item.time)} &bull; ${escapeHtml(item.emitter)} &bull; ${escapeHtml(item.profile)} &bull; ${escapeHtml(item.duration)}</div>
        </div>
        <button class="mini-action-btn" data-resend="${idx}" type="button">Resend</button>
      </div>
    `
    )
    .join("");

  historyList.querySelectorAll("[data-resend]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = state.history[Number(btn.dataset.resend)];
      if (!entry) return;
      state.mode = entry.mode;
      messageInput.value = entry.text;
      syncUI();
      transmitMessage();
    });
  });
}

// =========================================================================
// Optional Arduino USB Web Serial Monitor
// =========================================================================
async function toggleSerialConnection() {
  if (state.serialConnected && state.serialPort) {
    try {
      if (state.serialReader) await state.serialReader.cancel();
      await state.serialPort.close();
    } catch {}
    state.serialConnected = false;
    state.serialPort = null;
    serialBtnText.textContent = "USB RX";
    serialStatusText.textContent = "Disconnected";
    lcdSyncMode.textContent = "SIMULATED MIRROR";
    return;
  }

  if (!("serial" in navigator)) {
    setStatus("Web Serial requires Chrome/Edge on Desktop USB.", "error");
    switchTab("serial");
    return;
  }

  try {
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 9600 });
    state.serialPort = port;
    state.serialConnected = true;
    serialBtnText.textContent = "USB ON";
    serialStatusText.textContent = "Connected @ 9600 baud";
    lcdSyncMode.textContent = "USB + TWIN LIVE";
    serialConsole.textContent = "[USB Serial Connected at 9600 baud]\n";
    switchTab("serial");

    const decoder = new TextDecoderStream();
    port.readable.pipeTo(decoder.writable).catch(() => {});
    const reader = decoder.readable.getReader();
    state.serialReader = reader;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        serialConsole.textContent += value;
        serialConsole.scrollTop = serialConsole.scrollHeight;
      }
    }
  } catch (err) {
    if (err.name !== "NotFoundError") {
      setStatus(`USB Serial error: ${err.message}`, "error");
    }
  }
}

// =========================================================================
// Canvas Visualizations (Background Photon Field, Beam Tunnel, Oscilloscope)
// =========================================================================
const bgParticles = Array.from({ length: 55 }, () => ({
  x: Math.random(),
  y: Math.random(),
  vx: (Math.random() - 0.5) * 0.00045,
  vy: (Math.random() - 0.5) * 0.00045,
  r: Math.random() * 1.8 + 0.7,
  hue: Math.random() > 0.5 ? 196 : 262
}));

const beamPackets = [];
function spawnBeamPacket(kind) {
  const colorMap = {
    start: "#f472b6",
    bit0: "#38bdf8",
    bit1: "#fde047",
    end: "#34d399"
  };
  beamPackets.push({
    progress: 0,
    speed: kind === "bit0" ? 0.045 : 0.032,
    color: colorMap[kind] || "#38bdf8",
    label: kind === "bit0" ? "0" : kind === "bit1" ? "1" : kind.toUpperCase()
  });
}

const scopeSamples = new Array(140).fill(null).map(() => ({ v: 0, color: "#38bdf8" }));
let lastScopePush = 0;

function resizeCanvasToDisplay(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width * dpr));
  const h = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { ctx: canvas.getContext("2d"), w, h, dpr };
}

function renderBackground(ts) {
  const { ctx, w, h, dpr } = resizeCanvasToDisplay(bgCanvas);
  ctx.clearRect(0, 0, w, h);

  // Subtle perspective cyber-grid along bottom
  ctx.save();
  ctx.strokeStyle = state.lightOn ? "rgba(56, 189, 248, 0.14)" : "rgba(56, 189, 248, 0.06)";
  ctx.lineWidth = 1 * dpr;
  const horizon = h * 0.58;
  const cx = w * 0.5;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 38 * dpr, horizon);
    ctx.lineTo(cx + i * 210 * dpr, h);
    ctx.stroke();
  }
  const drift = ((ts * 0.03) % 45) / 45;
  for (let row = 0; row < 10; row++) {
    const t = Math.pow((row + drift) / 10, 1.7);
    const y = horizon + t * (h - horizon);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.restore();

  // Floating optical photons
  for (const p of bgParticles) {
    p.x = (p.x + p.vx + 1) % 1;
    p.y = (p.y + p.vy + 1) % 1;
    const px = p.x * w;
    const py = p.y * h;
    ctx.beginPath();
    ctx.arc(px, py, p.r * dpr * (state.lightOn ? 1.35 : 1), 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${p.hue}, 92%, 70%, ${state.lightOn ? 0.65 : 0.35})`;
    ctx.fill();
  }
}

function renderBeamTunnel(ts) {
  const { ctx, w, h, dpr } = resizeCanvasToDisplay(beamCanvas);
  ctx.clearRect(0, 0, w, h);
  const midY = h * 0.5;

  // Optical waveguide core
  const grad = ctx.createLinearGradient(0, midY, w, midY);
  grad.addColorStop(0, "rgba(56, 189, 248, 0.45)");
  grad.addColorStop(0.5, state.lightOn ? "rgba(253, 224, 71, 0.95)" : "rgba(129, 140, 248, 0.35)");
  grad.addColorStop(1, "rgba(52, 211, 153, 0.45)");

  ctx.strokeStyle = grad;
  ctx.lineWidth = (state.lightOn ? 5 : 2) * dpr;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(w, midY);
  ctx.stroke();

  // Sinusoidal carrier ripple
  ctx.strokeStyle = state.lightOn ? "rgba(103, 232, 249, 0.7)" : "rgba(56, 189, 248, 0.18)";
  ctx.lineWidth = 1.4 * dpr;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 4 * dpr) {
    const amp = state.lightOn ? 14 * dpr : 4 * dpr;
    const y = midY + Math.sin(x * 0.045 - ts * 0.012) * amp;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Traveling photon packets
  for (let i = beamPackets.length - 1; i >= 0; i--) {
    const pkt = beamPackets[i];
    pkt.progress += pkt.speed;
    if (pkt.progress > 1.05) {
      beamPackets.splice(i, 1);
      continue;
    }
    const x = pkt.progress * w;
    ctx.save();
    ctx.shadowColor = pkt.color;
    ctx.shadowBlur = 16 * dpr;
    ctx.fillStyle = pkt.color;
    ctx.beginPath();
    ctx.arc(x, midY, 8 * dpr, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#020617";
    ctx.font = `bold ${Math.round(9 * dpr)}px monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pkt.label.slice(0, 1), x, midY);
    ctx.restore();
  }
}

function renderOscilloscope(ts) {
  const { ctx, w, h, dpr } = resizeCanvasToDisplay(scopeCanvas);
  if (ts - lastScopePush > 24) {
    lastScopePush = ts;
    const colorMap = {
      start: "#f472b6",
      bit0: "#38bdf8",
      bit1: "#fbbf24",
      end: "#34d399",
      idle: "#38bdf8"
    };
    scopeSamples.shift();
    scopeSamples.push({
      v: state.lightOn ? 1 : 0,
      color: colorMap[state.activePulseKind] || "#38bdf8"
    });
  }

  ctx.clearRect(0, 0, w, h);

  // Gridlines
  ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
  ctx.lineWidth = 1 * dpr;
  for (let gx = 0; gx <= 10; gx++) {
    const x = (gx / 10) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let gy = 1; gy <= 4; gy++) {
    const y = (gy / 5) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const lowY = h * 0.8;
  const highY = h * 0.22;
  const stepX = w / (scopeSamples.length - 1);

  // Voltage labels
  ctx.fillStyle = "rgba(148, 163, 184, 0.65)";
  ctx.font = `${Math.round(10 * dpr)}px monospace`;
  ctx.fillText("5V OPTICAL HIGH", 8 * dpr, highY - 6 * dpr);
  ctx.fillText("0V DARK BASELINE", 8 * dpr, lowY + 13 * dpr);

  // Draw square wave segments
  ctx.lineWidth = 2.6 * dpr;
  ctx.lineJoin = "round";
  for (let i = 1; i < scopeSamples.length; i++) {
    const prev = scopeSamples[i - 1];
    const curr = scopeSamples[i];
    const x0 = (i - 1) * stepX;
    const x1 = i * stepX;
    const y0 = prev.v ? highY : lowY;
    const y1 = curr.v ? highY : lowY;

    ctx.save();
    ctx.strokeStyle = curr.v || prev.v ? curr.color : "rgba(56, 189, 248, 0.45)";
    ctx.shadowColor = curr.color;
    ctx.shadowBlur = curr.v ? 12 * dpr : 0;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    if (y0 !== y1) ctx.lineTo(x0, y1);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }
}

function animationLoop(ts) {
  renderBackground(ts);
  renderBeamTunnel(ts);
  renderOscilloscope(ts);
  requestAnimationFrame(animationLoop);
}
requestAnimationFrame(animationLoop);

// =========================================================================
// Tabs & Modals & Event Wiring
// =========================================================================
function switchTab(tabName) {
  const map = {
    bitstream: [tabBitstreamBtn, tabBitstream],
    history: [tabHistoryBtn, tabHistory],
    serial: [tabSerialBtn, tabSerial]
  };
  Object.entries(map).forEach(([key, [btn, pane]]) => {
    const active = key === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
    pane.classList.toggle("hidden", !active);
    pane.classList.toggle("active", active);
  });
}

function openAboutDialog() {
  aboutBackdrop.classList.remove("hidden");
}
function closeAboutDialog() {
  aboutBackdrop.classList.add("hidden");
}

modeUnlimitedBtn.addEventListener("click", () => {
  state.mode = "unlimited";
  syncUI();
  setStatus("Unlimited Text mode active");
});

modeLegacyBtn.addEventListener("click", () => {
  state.mode = "legacy";
  syncUI();
  setStatus("10-Word Legacy mode active");
});

messageInput.addEventListener("input", updatePayloadInspector);
messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    transmitMessage();
  }
});

clearInputBtn.addEventListener("click", () => {
  messageInput.value = "";
  updatePayloadInspector();
  messageInput.focus();
});

sendBtn.addEventListener("click", transmitMessage);

loopToggleBtn.addEventListener("click", () => {
  state.loopEnabled = !state.loopEnabled;
  loopToggleBtn.classList.toggle("active", state.loopEnabled);
  loopToggleBtn.setAttribute("aria-pressed", String(state.loopEnabled));
  setStatus(state.loopEnabled ? "Loop Demo enabled" : "Loop Demo disabled");
});

emitterGroup.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-emitter]");
  if (!btn || state.isTransmitting) return;
  state.emitter = btn.dataset.emitter;
  if (state.emitter === "screen") releaseTorchStream();
  syncUI();
});

profileGroup.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-profile]");
  if (!btn || state.isTransmitting) return;
  state.timingProfile = btn.dataset.profile;
  syncUI();
});

testFlashBtn.addEventListener("click", testTorchFlash);
calibrateTorchBtn.addEventListener("click", calibrateRearTorch);
cancelFlashBtn.addEventListener("click", () => {
  state.abortFlag = true;
  state.loopEnabled = false;
  loopToggleBtn.classList.remove("active");
});

soundToggleBtn.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  soundToggleBtn.classList.toggle("muted", !state.soundEnabled);
  soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
});

serialConnectBtn.addEventListener("click", toggleSerialConnection);
serialConnectBtn2.addEventListener("click", toggleSerialConnection);

aboutBtn.addEventListener("click", openAboutDialog);
aboutOkBtn.addEventListener("click", closeAboutDialog);
aboutCloseX.addEventListener("click", closeAboutDialog);
aboutBackdrop.addEventListener("click", (e) => {
  if (e.target === aboutBackdrop) closeAboutDialog();
});

tabBitstreamBtn.addEventListener("click", () => switchTab("bitstream"));
tabHistoryBtn.addEventListener("click", () => switchTab("history"));
tabSerialBtn.addEventListener("click", () => switchTab("serial"));

clearHistoryBtn.addEventListener("click", () => {
  state.history = [];
  try { localStorage.removeItem("lifi_tx_history_v3"); } catch {}
  renderHistory();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

loadHistory();
syncUI();
