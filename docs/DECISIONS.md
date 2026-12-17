# Design Decisions

This document records the key product and engineering decisions behind **Tab Audio Mixer**—including why specific UI controls, browser APIs, and constraints exist.

---

## 1. Why `Enable slider` / `Capture` Exists (Hybrid Architecture)

**Decision:** Use a **Hybrid** model combining webpage DOM control (`src/webpage/media-volume.js`) with on-demand `chrome.tabCapture` (`src/audio-engine/web-audio-mixer.js`).

**Why:**
- Normal sites (YouTube, Spotify, Twitch) expose `<video>`/`<audio>` elements whose `.volume` property responds immediately to JavaScript. Every tab appears in one Windows-style list and works straight away—even in the background—without extra clicks or Chrome's tab-capture badge.
- **Google Meet, Discord, Zoom Web, pure Web Audio games, and some custom players** ignore fractional `.volume` (`1%–100%` sounds identical; only `0%` mutes). The **only** way Chrome lets an extension control their volume is `chrome.tabCapture`.
- Chrome blocks `chrome.tabCapture.getMediaStreamId` unless triggered by a **user gesture while on that tab**. That is why **`Enable slider`** (for active WebRTC/Web Audio tabs), **`Switch tab`** (for background ones), and **`Capture`** (manual override on active sites) exist.

**What happens if removed:** Removing `Enable slider` and `tabCapture` drops ~200 lines, but Google Meet and Web Audio sites lose `1%–100%` control and become mute-only.

---

## 2. Auto-Detect WebRTC Streams (`srcObject`) + Learned `captureHosts`

**Decision:** Automatically detect live WebRTC `MediaStream`s in `media-volume.js` (`el.srcObject` having `getAudioTracks`) and remember any site the user manually captures in `chrome.storage.local` (`captureHosts`), instead of hardcoding a domain allowlist.

**Why:** Google Meet and other WebRTC apps place `<audio>` tags in the DOM, which initially fooled the extension into enabling the `0%–100%` DOM slider—yet dragging `1%–100%` had no effect on WebRTC audio output. Detecting `srcObject instanceof MediaStream` handles Meet, Discord, Zoom, Teams, Jitsi, and future WebRTC sites automatically, while `captureHosts` remembers non-WebRTC sites (such as certain DRM/custom players) once captured and forgets them if released (`Captured ×`).

---

## 3. `0%–100%` Volume Range (No `>100%` Boost)

**Decision:** Cap sliders at `0%–100%` rather than offering `200%–400%` gain amplification.

**Why:**
- Matches Windows Volume Mixer's familiar mental model.
- Avoids digital clipping/distortion above `100%`, eliminating the need for a `DynamicsCompressorNode` limiter in the audio pipeline.
- Allows standard sites to work via lightweight DOM `.volume` (which caps at `1.0`) without forcing `tabCapture` everywhere.

---

## 4. Hidden Offscreen Audio Host with Idle Auto-Close

**Decision:** Run Web Audio `AudioContext` + `GainNode` pipelines inside `src/audio-engine/audio-host.html`, managed by a singleton promise lock (`creatingHostPromise`) and closed automatically when idle.

**Why:** MV3 service workers have no DOM or `AudioContext` and terminate after ~30 seconds of inactivity. Using an offscreen document with `USER_MEDIA` + `AUDIO_PLAYBACK` reasons keeps captured tab audio alive after the popup closes, while `closeAudioHostIfIdle()` ensures zero background memory usage when no tabs are captured.

---

## 5. Dual Mute (`chrome.tabs.update` + `0%` Gain/DOM)

**Decision:** Whenever a tab is muted (or dragged to `0%`), apply both Chrome's native `chrome.tabs.update(tabId, { muted })` and `0%` gain/DOM volume.

**Why:** Native tab muting guarantees that even uncaptured Web Audio or WebRTC tabs silence immediately when clicking the speaker icon, while `prevVolume` in `chrome.storage.session` preserves the slider level for unmuting.

---

## 6. Clean Handoff (`RELEASE_CONTROL`) to Avoid Double-Attenuation

**Decision:** Reset DOM media back to `100%` (`RELEASE_CONTROL`) right before starting `tabCapture`, and return `null` from `GET_INITIAL_VOLUME` while a tab is captured.

**Why:** Applying `50%` in `media-volume.js` and `50%` in `GainNode` simultaneously would output `25%`. Once captured, the Web Audio `GainNode` owns 100% of the tab's attenuation.

---

## 7. Native MV3 ES Modules (Zero Build Step)

**Decision:** Use Chrome MV3's native `"type": "module"` in `service-worker.js`, `popup.html`, and `audio-host.html` instead of Vite/Webpack/TypeScript.

**Why:** Keeps the extension zero-install and directly loadable in `chrome://extensions` with clean separation of concerns (`shared/`, `core/`, `audio-engine/`, `webpage/`, `popup/`). Because MV3 content scripts declared in `manifest.json` run as classic scripts, `src/webpage/media-volume.js` remains a self-contained IIFE.

---

## 8. Domain-Oriented Folder Naming

**Decision:** Name source folders by product role (`src/core/`, `src/audio-engine/`, `src/webpage/`, `src/popup/`, `src/shared/`) rather than Chrome-internal runtime names (`background/`, `offscreen/`, `content/`).

**Why:** Makes the codebase immediately understandable to anyone opening the repository without needing to decode Chrome extension terminology first.
