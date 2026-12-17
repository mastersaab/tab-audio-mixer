import { DEFAULT_VOLUME } from "../shared/constants.js";
import { MESSAGE_TYPE } from "../shared/messages.js";
import { closeAudioHostIfIdle, sendToAudioEngine } from "./audio-host-manager.js";
import {
  getLocalPrefs,
  getSessionTabStates,
  saveCaptureHosts,
  saveSessionTabStates,
  saveSiteVolumes,
} from "./storage.js";

const WEBPAGE_SCRIPT_PATH = "src/webpage/media-volume.js";

export function clampVolume(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return DEFAULT_VOLUME;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function getHostname(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname || null;
  } catch {
    return null;
  }
}

async function sendTabMessage(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    return null;
  }
}

async function setNativeMute(tabId, muted) {
  try {
    await chrome.tabs.update(tabId, { muted });
  } catch {
    // Tab may have closed concurrently.
  }
}

export async function injectWebpageScript(tab) {
  if (!tab?.url || (!tab.url.startsWith("http://") && !tab.url.startsWith("https://"))) {
    return false;
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      files: [WEBPAGE_SCRIPT_PATH],
    });
    return true;
  } catch {
    return false;
  }
}

function resolveTabState(tab, sessionStates, prefs) {
  const existing = sessionStates[tab.id];
  const nativeMuted = Boolean(tab.mutedInfo?.muted);
  const host = getHostname(tab.url);

  if (existing) {
    return {
      volume: existing.volume,
      muted: nativeMuted || existing.muted,
      prevVolume: existing.prevVolume > 0 ? existing.prevVolume : DEFAULT_VOLUME,
      captured: Boolean(existing.captured),
    };
  }

  let initialVolume = DEFAULT_VOLUME;
  if (prefs.rememberPerSite && host && typeof prefs.siteVolumes[host] === "number") {
    initialVolume = clampVolume(prefs.siteVolumes[host]);
  }

  return {
    volume: initialVolume,
    muted: nativeMuted || initialVolume === 0,
    prevVolume: initialVolume > 0 ? initialVolume : DEFAULT_VOLUME,
    captured: false,
  };
}

async function applyAudioRouting(tabId, state) {
  const effectiveVolume = state.muted ? 0 : state.volume;
  await setNativeMute(tabId, state.muted);

  if (state.captured) {
    const res = await sendToAudioEngine({
      type: MESSAGE_TYPE.ENGINE_SET_GAIN,
      tabId,
      volume: effectiveVolume,
    });
    if (res?.ok) return;
    state.captured = false;
  }

  await sendTabMessage(tabId, {
    type: MESSAGE_TYPE.APPLY_VOLUME,
    volume: effectiveVolume,
  });
}

export async function getAudioTabs() {
  const [allTabs, sessionStates, prefs] = await Promise.all([
    chrome.tabs.query({}),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);

  const candidates = allTabs.filter(
    (tab) => tab.audible || tab.mutedInfo?.muted || Boolean(sessionStates[tab.id])
  );

  const items = await Promise.all(
    candidates.map(async (tab) => {
      const state = resolveTabState(tab, sessionStates, prefs);
      const host = getHostname(tab.url);
      const isLearnedCaptureHost = Boolean(host && prefs.captureHosts.includes(host));

      let probe = await sendTabMessage(tab.id, { type: MESSAGE_TYPE.PING_MEDIA });
      if (probe === null && (await injectWebpageScript(tab))) {
        probe = await sendTabMessage(tab.id, { type: MESSAGE_TYPE.PING_MEDIA });
      }

      const hasLiveStream = Boolean(probe?.hasLiveStream);
      const hasDomMedia =
        !isLearnedCaptureHost && !hasLiveStream && Boolean(probe && probe.mediaCount > 0);

      return {
        id: tab.id,
        windowId: tab.windowId,
        title: tab.title || "Untitled Tab",
        site: host || "browser",
        favIconUrl: tab.favIconUrl || "",
        active: tab.active,
        audible: Boolean(tab.audible),
        controllable: state.captured || hasDomMedia,
        hasDomMedia,
        captured: state.captured,
        volume: state.volume,
        muted: state.muted,
        prevVolume: state.prevVolume,
      };
    })
  );

  items.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.audible !== b.audible) return a.audible ? -1 : 1;
    return a.id - b.id;
  });

  return { tabs: items, rememberPerSite: prefs.rememberPerSite };
}

export async function startTabCapture(tabId, streamId, requestedVolume) {
  const [tab, sessionStates, prefs] = await Promise.all([
    chrome.tabs.get(tabId).catch(() => null),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);

  if (!tab || !streamId) return { ok: false, error: "Invalid tab or streamId" };

  const current = resolveTabState(tab, sessionStates, prefs);
  const volume =
    typeof requestedVolume === "number" ? clampVolume(requestedVolume) : current.volume;
  const muted = current.muted || volume === 0;
  const effectiveVolume = muted ? 0 : volume;

  await sendTabMessage(tabId, { type: MESSAGE_TYPE.RELEASE_CONTROL });

  const engineRes = await sendToAudioEngine(
    { type: MESSAGE_TYPE.ENGINE_CAPTURE, tabId, streamId, volume: effectiveVolume },
    { createIfMissing: true }
  );

  if (!engineRes?.ok) {
    return { ok: false, error: engineRes?.error || "Failed to capture tab audio" };
  }

  const nextState = {
    volume,
    muted,
    prevVolume: volume > 0 ? volume : current.prevVolume,
    captured: true,
  };

  sessionStates[tabId] = nextState;
  await saveSessionTabStates(sessionStates);

  const host = getHostname(tab.url);
  if (host && !prefs.captureHosts.includes(host)) {
    await saveCaptureHosts([...prefs.captureHosts, host]);
  }

  return { ok: true, state: nextState };
}

export async function releaseTabCapture(tabId) {
  const [tab, sessionStates, prefs] = await Promise.all([
    chrome.tabs.get(tabId).catch(() => null),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);
  const existing = sessionStates[tabId];

  await sendToAudioEngine({ type: MESSAGE_TYPE.ENGINE_RELEASE, tabId });

  const host = getHostname(tab?.url);
  if (host && prefs.captureHosts.includes(host)) {
    await saveCaptureHosts(prefs.captureHosts.filter((h) => h !== host));
  }

  if (existing) {
    existing.captured = false;
    await saveSessionTabStates(sessionStates);
    const effectiveVolume = existing.muted ? 0 : existing.volume;
    await sendTabMessage(tabId, { type: MESSAGE_TYPE.APPLY_VOLUME, volume: effectiveVolume });
  }

  await closeAudioHostIfIdle(sessionStates);
  return { ok: true };
}

export async function setTabVolume(tabId, rawVolume) {
  const volume = clampVolume(rawVolume);
  const [tab, sessionStates, prefs] = await Promise.all([
    chrome.tabs.get(tabId).catch(() => null),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);

  if (!tab) return { ok: false };

  const current = resolveTabState(tab, sessionStates, prefs);
  const nextState = {
    volume,
    muted: volume === 0,
    prevVolume: volume > 0 ? volume : current.prevVolume,
    captured: current.captured,
  };

  await applyAudioRouting(tabId, nextState);
  sessionStates[tabId] = nextState;
  await saveSessionTabStates(sessionStates);

  const host = getHostname(tab.url);
  if (prefs.rememberPerSite && host) {
    prefs.siteVolumes[host] = volume;
    await saveSiteVolumes(prefs.siteVolumes);
  }

  return { ok: true, state: nextState };
}

export async function toggleTabMute(tabId) {
  const [tab, sessionStates, prefs] = await Promise.all([
    chrome.tabs.get(tabId).catch(() => null),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);

  if (!tab) return { ok: false };

  const current = resolveTabState(tab, sessionStates, prefs);
  const currentlyMuted = current.muted || current.volume === 0;
  const restored = current.prevVolume > 0 ? current.prevVolume : DEFAULT_VOLUME;

  const nextState = currentlyMuted
    ? { volume: restored, muted: false, prevVolume: restored, captured: current.captured }
    : {
        volume: current.volume,
        muted: true,
        prevVolume: current.volume > 0 ? current.volume : DEFAULT_VOLUME,
        captured: current.captured,
      };

  await applyAudioRouting(tabId, nextState);
  sessionStates[tabId] = nextState;
  await saveSessionTabStates(sessionStates);

  return { ok: true, state: nextState };
}

export async function muteAllTabs(mute, tabIds) {
  const [allTabs, sessionStates, prefs] = await Promise.all([
    chrome.tabs.query({}),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);

  const targetSet = new Set(tabIds || []);
  const targets = allTabs.filter((tab) => targetSet.has(tab.id));

  await Promise.all(
    targets.map(async (tab) => {
      const current = resolveTabState(tab, sessionStates, prefs);
      const fallbackVol = current.volume > 0 ? current.volume : current.prevVolume;
      const nextState = {
        volume: mute ? current.volume : fallbackVol,
        muted: mute,
        prevVolume: fallbackVol,
        captured: current.captured,
      };

      await applyAudioRouting(tab.id, nextState);
      sessionStates[tab.id] = nextState;
    })
  );

  await saveSessionTabStates(sessionStates);
  return { ok: true };
}

export async function resetAllTabs(tabIds) {
  const [allTabs, sessionStates, prefs] = await Promise.all([
    chrome.tabs.query({}),
    getSessionTabStates(),
    getLocalPrefs(),
  ]);

  const targetSet = new Set(tabIds || []);
  const targets = allTabs.filter((tab) => targetSet.has(tab.id) || Boolean(sessionStates[tab.id]));

  await Promise.all(
    targets.map(async (tab) => {
      const wasCaptured = Boolean(sessionStates[tab.id]?.captured);
      delete sessionStates[tab.id];

      const host = getHostname(tab.url);
      if (host && host in prefs.siteVolumes) {
        delete prefs.siteVolumes[host];
      }
      if (host && prefs.captureHosts.includes(host)) {
        prefs.captureHosts = prefs.captureHosts.filter((h) => h !== host);
      }

      if (wasCaptured) {
        await sendToAudioEngine({ type: MESSAGE_TYPE.ENGINE_RELEASE, tabId: tab.id });
      }

      await Promise.all([
        setNativeMute(tab.id, false),
        sendTabMessage(tab.id, { type: MESSAGE_TYPE.APPLY_VOLUME, volume: DEFAULT_VOLUME }),
      ]);
    })
  );

  await Promise.all([
    saveSessionTabStates(sessionStates),
    saveSiteVolumes(prefs.siteVolumes),
    saveCaptureHosts(prefs.captureHosts),
    closeAudioHostIfIdle(sessionStates),
  ]);

  return { ok: true };
}

export async function getInitialTabVolume(sender) {
  const tab = sender.tab;
  if (!tab) return { volume: null };

  const [sessionStates, prefs] = await Promise.all([getSessionTabStates(), getLocalPrefs()]);
  const existing = sessionStates[tab.id];
  if (existing) {
    if (existing.captured) return { volume: null };
    return { volume: existing.muted ? 0 : existing.volume };
  }

  const host = getHostname(tab.url);
  if (prefs.rememberPerSite && host && typeof prefs.siteVolumes[host] === "number") {
    return { volume: clampVolume(prefs.siteVolumes[host]) };
  }

  return { volume: null };
}

export async function cleanupClosedTab(tabId) {
  const sessionStates = await getSessionTabStates();
  const entry = sessionStates[tabId];
  if (!entry) return;

  if (entry.captured) {
    await sendToAudioEngine({ type: MESSAGE_TYPE.ENGINE_RELEASE, tabId });
  }
  delete sessionStates[tabId];
  await saveSessionTabStates(sessionStates);
  await closeAudioHostIfIdle(sessionStates);
}

export async function handleCaptureEnded(tabId) {
  const sessionStates = await getSessionTabStates();
  if (sessionStates[tabId]) {
    sessionStates[tabId].captured = false;
    await saveSessionTabStates(sessionStates);
  }
  await closeAudioHostIfIdle(sessionStates);
  return { ok: true };
}
