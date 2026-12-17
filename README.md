# Tab Audio Mixer

A lightweight Manifest V3 Chrome extension that gives you a **Windows Volume Mixer** style popup to control the volume of each audio-playing browser tab (`0%–100%`) from one place—with a **Hybrid `tabCapture` fallback** for Google Meet, Discord, games, and Web Audio sites.

![Tab Audio Mixer controlling Hotstar, Google Meet, and YouTube simultaneously](docs/screenshot.jpg)

## Features

- **Instant per-tab `0%–100%` sliders** for tabs playing `<audio>` or `<video>` (YouTube, Spotify, Twitch, etc.).
- **Hybrid `tabCapture` mode** (`Enable slider` / `Capture`) for Google Meet, WebRTC calls, browser games, and pure Web Audio sites.
- **Instant mute/unmute** per tab via the speaker icon (synced with Chrome's native tab mute).
- **Mute all / Unmute all** and **Reset 100%** global controls.
- **Click-to-focus**: click any tab's title or icon in the mixer to jump straight to that tab.
- **Remember per site**: optionally saves your preferred volume per hostname.
- **Automatic dark/light theme** matching your system appearance.

## Installation (Chrome / Chromium)

1. Open `chrome://extensions` in Chrome, Edge, Brave, or another Chromium browser.
2. Turn on **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select the `tab-audio-mixer` folder (or click the **Reload** icon on the extension card if updating).
4. *(Recommended)* Pin **Tab Audio Mixer** from the puzzle-piece extensions menu for one-click access.

## How to Use

1. Start playing audio, video, or a call in one or more tabs.
2. Click the **Tab Audio Mixer** icon in your browser toolbar.
3. Control each tab:
   - **Slider (`0%–100%`)**: Drag to adjust that tab's volume in real time. Setting a slider to `0%` also mutes the tab.
   - **Speaker icon**: Click to mute or unmute that tab while remembering its previous volume level.
   - **Google Meet / Web Audio / stubborn sites**:
     - If you are currently on that tab, click **`Enable slider`** (or **`Capture`** if a slider is shown but the site ignores it) to route the tab's audio through Chrome's `tabCapture` Web Audio pipeline.
     - If the tab is in the background, click **`Switch tab`**, then reopen Tab Audio Mixer and click **`Enable slider`**.
     - Click **`Captured ×`** anytime to release browser audio capture and remove Chrome's tab capture indicator.
   - **Mute all / Unmute all**: Mute or restore all active sound sources at once.
   - **Remember per site** (bottom-left): Saves preferred volume per domain.
   - **Reset 100%** (bottom-right): Releases captures, unmutes active tabs, and resets them to `100%`.

## How It Works

![Tab Audio Mixer Audio Routing Flow](docs/flow-diagram.svg)

## Documentation

- [docs/DECISIONS.md](docs/DECISIONS.md) — Key product & engineering decisions (why `Enable slider` exists, Hybrid engine, `0%–100%` range, etc.).
- [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md) — Implementation plan, challenges faced, and solutions.
- [docs/architecture-diagram.html](docs/architecture-diagram.html) — Self-contained interactive HTML architecture & data-flow diagram (open in any browser).

## Project Structure

```text
tab-audio-mixer/
├── manifest.json
├── README.md
├── LICENSE
├── .gitignore
├── docs/
│   ├── DECISIONS.md
│   ├── IMPLEMENTATION.md
│   ├── architecture-diagram.html
│   ├── flow-diagram.svg
│   └── screenshot.jpg
├── icons/
│   ├── icon-16.png
│   ├── icon-48.png
│   └── icon-128.png
└── src/
    ├── shared/
    │   ├── constants.js                 # Storage keys, defaults & WebRTC host rules
    │   └── messages.js                  # Message target & action constants
    ├── core/
    │   ├── service-worker.js            # MV3 service worker entry & message router
    │   ├── storage.js                   # chrome.storage.session & local helpers
    │   ├── audio-host-manager.js        # Singleton audio host lifecycle
    │   └── tab-audio-manager.js         # Tab discovery, injection, capture & mute routing
    ├── audio-engine/
    │   ├── audio-host.html              # Hidden host document for Web Audio API
    │   └── web-audio-mixer.js           # MediaStream + AudioContext GainNode pipelines
    ├── webpage/
    │   └── media-volume.js              # Page/iframe <audio> & <video> volume controller
    └── popup/
        ├── popup.html                   # Extension action popup markup
        ├── popup.css                    # Adaptive light/dark Windows-style UI
        ├── popup.js                     # Popup bootstrap, state sync & action wiring
        └── tab-row.js                   # Sound-source card & icon rendering
```
