import { MESSAGE_TYPE } from "../shared/messages.js";
import { createTabRow } from "./tab-row.js";

const sourceCountEl = document.getElementById("source-count");
const mixerListEl = document.getElementById("mixer-list");
const muteAllBtnEl = document.getElementById("mute-all-btn");
const resetBtnEl = document.getElementById("reset-btn");
const rememberCheckboxEl = document.getElementById("remember-checkbox");

let currentTabs = [];
let statusError = "";
const pendingVolumeUpdates = new Map();

// Coalesce rapid slider drags per tab so messages never arrive out of order.
function queueVolumeUpdate(tabId, volume) {
  const existing = pendingVolumeUpdates.get(tabId);
  if (existing) {
    existing.nextVolume = volume;
    return;
  }

  const entry = { nextVolume: volume };
  pendingVolumeUpdates.set(tabId, entry);

  const flush = async () => {
    const volToSend = entry.nextVolume;
    entry.nextVolume = null;
    await chrome.runtime.sendMessage({
      type: MESSAGE_TYPE.SET_TAB_VOLUME,
      tabId,
      volume: volToSend,
    });
    if (entry.nextVolume !== null) {
      return flush();
    }
    pendingVolumeUpdates.delete(tabId);
  };

  flush();
}

async function enableTabCapture(tab) {
  statusError = "";
  try {
    const streamId = await new Promise((resolve, reject) => {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }, (id) => {
        if (chrome.runtime.lastError || !id) {
          reject(new Error(chrome.runtime.lastError?.message || "Could not capture this tab."));
          return;
        }
        resolve(id);
      });
    });

    const res = await chrome.runtime.sendMessage({
      type: MESSAGE_TYPE.START_TAB_CAPTURE,
      tabId: tab.id,
      streamId,
      volume: tab.volume,
    });

    if (!res?.ok) {
      statusError = res?.error || "Failed to start tab audio capture.";
    }
  } catch (err) {
    statusError = err.message || "Switch to this tab and reopen Tab Audio Mixer to capture its audio.";
  }

  await loadState();
}

function updateGlobalControls() {
  const count = currentTabs.length;
  sourceCountEl.textContent =
    count === 0 ? "No active sound sources" : `${count} sound source${count === 1 ? "" : "s"}`;

  muteAllBtnEl.disabled = count === 0;
  resetBtnEl.disabled = count === 0;

  if (count > 0) {
    const allMuted = currentTabs.every((t) => t.muted || t.volume === 0);
    muteAllBtnEl.textContent = allMuted ? "Unmute all" : "Mute all";
  } else {
    muteAllBtnEl.textContent = "Mute all";
  }
}

const rowHandlers = {
  onFocusTab: async (tab, closePopup) => {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    if (closePopup) window.close();
  },
  onEnableCapture: enableTabCapture,
  onReleaseCapture: async (tab) => {
    await chrome.runtime.sendMessage({
      type: MESSAGE_TYPE.RELEASE_TAB_CAPTURE,
      tabId: tab.id,
    });
    await loadState();
  },
  onVolumeInput: (tab, volume) => {
    updateGlobalControls();
    queueVolumeUpdate(tab.id, volume);
  },
  onToggleMute: async (tab) => {
    const res = await chrome.runtime.sendMessage({
      type: MESSAGE_TYPE.TOGGLE_MUTE,
      tabId: tab.id,
    });
    if (res?.state) {
      tab.volume = res.state.volume;
      tab.muted = res.state.muted;
      tab.prevVolume = res.state.prevVolume;
      renderTabs();
    }
  },
};

function renderTabs() {
  updateGlobalControls();
  mixerListEl.innerHTML = "";

  if (statusError) {
    const banner = document.createElement("div");
    banner.className = "error-banner";
    banner.textContent = statusError;
    mixerListEl.appendChild(banner);
  }

  if (currentTabs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      "No tabs are playing audio right now. Play a video, call, or song in any tab to control its volume here.";
    mixerListEl.appendChild(empty);
    return;
  }

  currentTabs.forEach((tab) => {
    mixerListEl.appendChild(createTabRow(tab, rowHandlers));
  });
}

async function loadState() {
  const res = await chrome.runtime.sendMessage({ type: MESSAGE_TYPE.GET_TABS });
  currentTabs = res?.tabs || [];
  rememberCheckboxEl.checked = res?.rememberPerSite ?? true;
  renderTabs();
}

muteAllBtnEl.addEventListener("click", async () => {
  const allMuted = currentTabs.every((t) => t.muted || t.volume === 0);
  await chrome.runtime.sendMessage({
    type: MESSAGE_TYPE.MUTE_ALL,
    mute: !allMuted,
    tabIds: currentTabs.map((t) => t.id),
  });
  await loadState();
});

resetBtnEl.addEventListener("click", async () => {
  statusError = "";
  await chrome.runtime.sendMessage({
    type: MESSAGE_TYPE.RESET_ALL,
    tabIds: currentTabs.map((t) => t.id),
  });
  await loadState();
});

rememberCheckboxEl.addEventListener("change", async () => {
  await chrome.runtime.sendMessage({
    type: MESSAGE_TYPE.SET_REMEMBER_PER_SITE,
    value: rememberCheckboxEl.checked,
  });
});

loadState();
