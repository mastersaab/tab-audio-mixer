import { MESSAGE_TARGET, MESSAGE_TYPE } from "../shared/messages.js";
import { setRememberPerSite } from "./storage.js";
import {
  cleanupClosedTab,
  getAudioTabs,
  getInitialTabVolume,
  handleCaptureEnded,
  injectWebpageScript,
  muteAllTabs,
  releaseTabCapture,
  resetAllTabs,
  setTabVolume,
  startTabCapture,
  toggleTabMute,
} from "./tab-audio-manager.js";

const MESSAGE_HANDLERS = {
  [MESSAGE_TYPE.GET_TABS]: () => getAudioTabs(),
  [MESSAGE_TYPE.START_TAB_CAPTURE]: (msg) => startTabCapture(msg.tabId, msg.streamId, msg.volume),
  [MESSAGE_TYPE.RELEASE_TAB_CAPTURE]: (msg) => releaseTabCapture(msg.tabId),
  [MESSAGE_TYPE.SET_TAB_VOLUME]: (msg) => setTabVolume(msg.tabId, msg.volume),
  [MESSAGE_TYPE.TOGGLE_MUTE]: (msg) => toggleTabMute(msg.tabId),
  [MESSAGE_TYPE.MUTE_ALL]: (msg) => muteAllTabs(Boolean(msg.mute), msg.tabIds),
  [MESSAGE_TYPE.RESET_ALL]: (msg) => resetAllTabs(msg.tabIds),
  [MESSAGE_TYPE.SET_REMEMBER_PER_SITE]: async (msg) => {
    await setRememberPerSite(msg.value);
    return { ok: true };
  },
  [MESSAGE_TYPE.GET_INITIAL_VOLUME]: (_msg, sender) => getInitialTabVolume(sender),
  [MESSAGE_TYPE.CAPTURE_ENDED]: (msg) => handleCaptureEnded(msg.tabId),
};

chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }).catch(() => []);
  await Promise.all(tabs.map(injectWebpageScript));
});

chrome.tabs.onRemoved.addListener((tabId) => {
  cleanupClosedTab(tabId);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== "string" || msg.target === MESSAGE_TARGET.AUDIO_ENGINE) {
    return false;
  }

  const handler = MESSAGE_HANDLERS[msg.type];
  if (!handler) return false;

  Promise.resolve(handler(msg, sender))
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err.message }));

  return true;
});
