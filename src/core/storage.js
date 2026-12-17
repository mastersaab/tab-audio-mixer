import { DEFAULT_LOCAL_PREFS, STORAGE_KEYS } from "../shared/constants.js";

export async function getSessionTabStates() {
  const result = await chrome.storage.session.get({
    [STORAGE_KEYS.SESSION_TAB_STATES]: {},
  });
  return result[STORAGE_KEYS.SESSION_TAB_STATES] || {};
}

export async function saveSessionTabStates(states) {
  await chrome.storage.session.set({
    [STORAGE_KEYS.SESSION_TAB_STATES]: states,
  });
}

export async function getLocalPrefs() {
  return chrome.storage.local.get(DEFAULT_LOCAL_PREFS);
}

export async function setRememberPerSite(value) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.REMEMBER_PER_SITE]: Boolean(value),
  });
}

export async function saveSiteVolumes(siteVolumes) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.SITE_VOLUMES]: siteVolumes,
  });
}

export async function saveCaptureHosts(captureHosts) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.CAPTURE_HOSTS]: captureHosts,
  });
}
