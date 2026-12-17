# Tab Audio Mixer — Plan, Challenges & Architecture Decisions

This document captures the implementation plan, real-world browser challenges encountered during development, and the key architectural decisions behind **Tab Audio Mixer**.

---
̵
## 1. Implementation Plan & System Design

### Goal
Provide a **Windows Volume Mixer** experience inside Chrome: click one toolbar icon, see every tab currently producing sound, and adjust `0%–100%` volume or mute any tab cleanly.

### Runtime Modules

| Layer | Folder | Responsibility |
| :--- | :--- | :--- |
| **Shared** | `src/shared/` | Single source of truth for storage keys, message types, and default preferences |
| **Core** | `src/core/` | MV3 service worker: tab discovery, script injection, session/site storage, and routing |
| **Audio Engine** | `src/audio-engine/` | Hidden offscreen host running Web Audio `AudioContext` + `GainNode` for captured tabs |
| **Webpage** | `src/webpage/` | Classic script injected into pages/iframes to control `<audio>` and `<video>` elements |
| **Popup UI** | `src/popup/` | Lightweight `340px` mixer popup with adaptive light/dark styling |

### Data Flow
1. **Popup opens (`popup.js`):** Sends `GET_TABS` to `service-worker.js`.
2. **Tab discovery (`tab-audio-manager.js`):** Queries tabs that are `audible`, natively `muted`, or tracked in `chrome.storage.session`. Probing `media-volume.js` determines whether DOM media controls are available.
3. **Volume update (`SET_TAB_VOLUME`):**
   - **Normal media tabs (YouTube, Spotify, Twitch):** `tab-audio-manager.js` forwards the target percentage to `media-volume.js`, which sets `el.volume` (`0.0–1.0`).
   - **Captured tabs (Google Meet, Web Audio, stubborn players):** `tab-audio-manager.js` forwards the target percentage to `web-audio-mixer.js`, which ramps `gainNode.gain`.
   - **Mute (`0%` or speaker button):** Synced with `chrome.tabs.update(tabId, { muted })` so even uncaptured pure Web Audio tabs silence reliably.

---

## 2. Challenges Faced & Solutions

### 1. MV3 Service Workers Cannot Run Web Audio
- **Challenge:** Manifest V3 service workers have no DOM, no `AudioContext`, and terminate after ~30 seconds of idle time.
- **Solution:** Added `src/audio-engine/audio-host.html` (an MV3 offscreen document) managed by `audio-host-manager.js` with a singleton creation lock (`creatingHostPromise`) to prevent duplicate-creation race conditions, `USER_MEDIA` + `AUDIO_PLAYBACK` reasons, and automatic teardown (`closeAudioHostIfIdle`) when no tabs remain captured.

### 2. Chrome's `tabCapture` User-Gesture Rule vs. Single-List UX
- **Challenge:** `chrome.tabCapture.getMediaStreamId` only works on the tab where the user invoked the extension—meaning a pure `tabCapture` extension cannot immediately adjust background tabs from one list without switching to each tab first.
- **Solution:** Adopted a **Hybrid engine**. Standard `<audio>`/`<video>` tabs use injected webpage control (working immediately from any tab), while `tabCapture` is reserved for tabs that need browser-level interception.

### 3. Google Meet Appearing Controllable While Ignoring DOM `.volume`
- **Challenge:** Google Meet renders `<audio>` elements in the DOM (causing the popup to enable the slider automatically), yet Meet's WebRTC audio pipeline ignores `1%–100%` `.volume` changes while `0%` still mutes via Chrome's native tab mute.
- **Solution:** `media-volume.js` inspects `el.srcObject` for live `MediaStream` tracks (`hasLiveStream`) so WebRTC apps (Google Meet, Discord, Zoom, Teams, etc.) are automatically flagged as capture-required without maintaining a hardcoded domain list, while `captureHosts` in `chrome.storage.local` remembers any stubborn site the user manually captures.

### 4. Tabs Open Before Installing/Reloading Missed the Webpage Script
- **Challenge:** Tabs already open before loading or reloading the extension lacked `media-volume.js`, causing `PING_MEDIA` to fail and standard YouTube tabs to fall back to `Enable slider`.
- **Solution:** Added `scripting` + `host_permissions` (`<all_urls>`) so `service-worker.js` injects `media-volume.js` into open HTTP(S) tabs on `onInstalled`, and `tab-audio-manager.js` lazily injects it whenever `PING_MEDIA` returns `null`.

### 5. `all_frames: true` `sendResponse` Race Condition
- **Challenge:** Because `media-volume.js` runs in all frames, an empty child/ad iframe with `0` `<video>` tags could call `sendResponse({ mediaCount: 0 })` faster than the main player frame, falsely reporting `0` media elements.
- **Solution:** Frames with `mediaCount > 0` respond immediately; empty child frames stay silent, and only `window === window.top` falls back to `{ mediaCount: 0 }` after a `30ms` grace window.

### 6. Double-Attenuation When Switching to `tabCapture`
- **Challenge:** If a tab was lowered to `50%` via DOM `.volume` and then switched to `tabCapture` at `50%`, applying both layers would yield `25%` output.
- **Solution:** `startTabCapture` sends `RELEASE_CONTROL` to `media-volume.js` (resetting DOM media to `100%` and clearing `targetVolume`) before starting the Web Audio pipeline, and `getInitialTabVolume` returns `null` for captured tabs.

### 7. Rapid Slider Drags & Audio Clicks
- **Challenge:** Dragging a slider fires dozens of `input` events per second; direct `chrome.runtime.sendMessage` calls can arrive out of order, and abrupt gain changes cause audible clicks.
- **Solution:** Added per-tab update coalescing (`queueVolumeUpdate` in `popup.js`) and smooth exponential gain ramping (`setTargetAtTime(..., 0.015)` in `web-audio-mixer.js`).

---

## 3. Key Architectural Decisions

1. **Hybrid (`webpage` + `tabCapture`) over pure DOM or pure `tabCapture`**
   - Pure DOM fails on WebRTC calls and Web Audio games; pure `tabCapture` forces a user gesture on every tab and shows Chrome's capture badge on YouTube/Spotify. Hybrid gives zero-friction sliders for 90% of sites and rock-solid `tabCapture` for the remaining 10%.
2. **Native MV3 ES Modules (`"type": "module"`) over Bundlers (Vite / Webpack)**
   - Chrome MV3 natively supports ES modules in service workers, popups, and offscreen pages. Skipping a bundler keeps the project zero-install, zero-build, and directly loadable in `chrome://extensions` while keeping clean module boundaries.
   - *Constraint:* Manifest-declared `content_scripts` in Chrome still execute as classic scripts, so `src/webpage/media-volume.js` stays a self-contained IIFE with no `import`/`export`.
3. **`0%–100%` Range Instead of `400%` Amplification**
   - Matching Windows Volume Mixer (`0%–100%`) avoids digital clipping, removes the need for a `DynamicsCompressorNode` limiter, and keeps the popup UI focused and minimal.
4. **Domain-Oriented Folder Naming (`core`, `audio-engine`, `webpage`, `popup`)**
   - Naming folders by functional role instead of Chrome-internal process names (`background`, `offscreen`, `content`) makes the codebase immediately legible to any developer opening the repository.
