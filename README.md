# LiFi Data Transmission App & Arduino Uno Receiver

An upgraded Li-Fi optical transmitter app matching your reference UI (blue top bar, rounded pink-underlined input card, `Send` button, `Data sent!` status, `Li [bulb] Fi` logo, and 3-dot `About this application` dark dialog) — **without the 10-word limitation**.

## What Was Built

1. **Mobile Web App (`web/`)** — runs immediately on any phone or desktop browser:
   - **Unlimited Text Mode (Default)**: Send **any custom word, number, or sentence** (up to 64 characters).
   - **10-Word Legacy Mode**: Compatible with your unmodified 10-word Arduino Uno sketch (`hi`, `hello`, `how are you?`, `I am fine`, `ok`, `good morning`, `good afternoon`, `good evening`, `thank you`, `sorry`).
   - **Dual Emitter**: Uses the phone's **Camera Flashlight (Torch)** when available on Android Chrome, with automatic **Screen Flash** fallback.

2. **Updated Arduino Uno Receiver (`arduino/lifi_unlimited_receiver/lifi_unlimited_receiver.ino`)**:
   - Uses your **exact same wiring** (`LDR_PIN = 2`, `LiquidCrystal_I2C lcd(0x27, 16, 2)`).
   - Decodes arbitrary ASCII text using self-clocked pulse-width bit encoding (immune to torch lag or clock drift).
   - Automatically scrolls messages longer than 16 characters on the 16×2 LCD.
   - Original 10-word sketch is preserved in `arduino/lifi_10word_receiver/lifi_10word_receiver.ino`.

3. **Native Android Studio Project (`android/`)**:
   - Full Kotlin Android project using `CameraManager.setTorchMode()` so you can build a standalone `.apk` in Android Studio (with both Unlimited Text and 10-Word Legacy modes).

---

## Quick Start

### Step 1: Upload the Unlimited Receiver Sketch to Arduino Uno
1. Open `arduino/lifi_unlimited_receiver/lifi_unlimited_receiver.ino` in the Arduino IDE.
2. Keep your existing hardware setup (LDR module `DO` -> Pin `2`, I2C LCD -> `SDA/SCL`).
3. Upload to your Arduino Uno. Keep the phone torch OFF during the 2-second `"Keep torch OFF"` calibration.

### Step 2: Run the Mobile Web App
```powershell
python server.py
```
- **For Camera Torch over USB (easiest)**: Enable USB debugging on Android, run `adb reverse tcp:8000 tcp:8000`, and open `http://localhost:8000` in Chrome on your phone.
- **Over Wi-Fi**: Open the printed LAN URL (`http://<your-ip>:8000`). If Chrome blocks camera torch over plain HTTP, tap **Screen Flash** mode (works over any HTTP connection) or serve via HTTPS (`python server.py --https` with OpenSSL, or host `web/` on GitHub Pages / Netlify).

### Step 3 (Optional): Build an APK in Android Studio
1. Open the `android/` folder in Android Studio.
2. Let Gradle sync, then click **Run** or **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

---

## Optical Pulse Protocol (`lifi_unlimited_receiver.ino`)

The Arduino receiver auto-detects both **Fast/Screen** (`START` = 380 ms) and **Torch-Safe Pro** (`START` = 950 ms) frames, with `18 ms` optical edge debouncing to eliminate LM393 comparator chatter on intense rear camera LEDs.

### Torch-Safe Pro (Auto-selected for Web Rear Camera Flash)
| Signal | App Flash Duration | Arduino Accepted Range |
|---|---|---|
| Flicker / bounce | — | `< 30 ms` (18 ms debounce) |
| `START_TORCH` | `950 ms` ON / `220 ms` OFF | `780 – 1250 ms` |
| Bit `0` | `130 ms` ON / `220 ms` OFF | `45 – 225 ms` |
| Bit `1` | `330 ms` ON / `220 ms` OFF | `226 – 460 ms` |
| `END` frame | `620 ms` ON | `461 – 770 ms` |

### Fast / Screen Profile (Screen Flash & Native Kotlin APK)
| Signal | App Flash Duration | Arduino Accepted Range |
|---|---|---|
| Flicker ignore | — | `< 30 ms` |
| `START_FAST` | `380 ms` ON / `100 ms` OFF | `280 – 460 ms` |
| Bit `0` | `70 ms` ON / `100 ms` OFF | `30 – 125 ms` |
| Bit `1` | `190 ms` ON / `100 ms` OFF | `126 – 279 ms` |
| `END` frame | `560 ms` ON | `461 – 770 ms` |
