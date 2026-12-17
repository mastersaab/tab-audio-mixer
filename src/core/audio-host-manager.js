import { MESSAGE_TARGET } from "../shared/messages.js";
import { getSessionTabStates } from "./storage.js";

const AUDIO_HOST_PATH = "src/audio-engine/audio-host.html";
let creatingHostPromise = null;

export async function hasAudioHost() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
  });
  return contexts.length > 0;
}

async function ensureAudioHost() {
  if (await hasAudioHost()) return;
  if (creatingHostPromise) {
    await creatingHostPromise;
    return;
  }

  creatingHostPromise = chrome.offscreen.createDocument({
    url: AUDIO_HOST_PATH,
    reasons: [chrome.offscreen.Reason.USER_MEDIA, chrome.offscreen.Reason.AUDIO_PLAYBACK],
    justification: "Control per-tab audio volume locally with Web Audio GainNode.",
  });

  try {
    await creatingHostPromise;
  } finally {
    creatingHostPromise = null;
  }
}

export async function sendToAudioEngine(message, { createIfMissing = false } = {}) {
  if (createIfMissing) {
    await ensureAudioHost();
  } else if (!(await hasAudioHost())) {
    return { ok: false };
  }

  try {
    return await chrome.runtime.sendMessage({
      ...message,
      target: MESSAGE_TARGET.AUDIO_ENGINE,
    });
  } catch {
    return { ok: false };
  }
}

export async function closeAudioHostIfIdle(existingStates) {
  const states = existingStates || (await getSessionTabStates());
  const hasCapturedTab = Object.values(states).some((state) => Boolean(state?.captured));
  if (!hasCapturedTab && (await hasAudioHost())) {
    await chrome.offscreen.closeDocument().catch(() => {});
  }
}
