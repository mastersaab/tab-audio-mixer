import { GAIN_RAMP_TIME_SECONDS } from "../shared/constants.js";
import { MESSAGE_TARGET, MESSAGE_TYPE } from "../shared/messages.js";

const pipelines = new Map();

function clamp01(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return 1;
  return Math.max(0, Math.min(1, num));
}

async function releasePipeline(tabId) {
  const entry = pipelines.get(tabId);
  if (!entry) return pipelines.size;

  pipelines.delete(tabId);
  entry.stream.getTracks().forEach((track) => {
    track.onended = null;
    track.stop();
  });

  try {
    entry.source.disconnect();
    entry.gainNode.disconnect();
    await entry.ctx.close();
  } catch {
    // Context may already be closing.
  }

  return pipelines.size;
}

async function startCapture(tabId, streamId, volume) {
  await releasePipeline(tabId);

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: "tab",
        chromeMediaSourceId: streamId,
      },
    },
    video: false,
  });

  const audioTracks = stream.getAudioTracks();
  if (audioTracks.length === 0) {
    throw new Error("No audio track available in captured tab stream.");
  }

  const ctx = new AudioContext();
  if (ctx.state === "suspended") {
    await ctx.resume();
  }

  const source = ctx.createMediaStreamSource(stream);
  const gainNode = ctx.createGain();
  const initialGain = clamp01(Number(volume) / 100);
  gainNode.gain.setValueAtTime(initialGain, ctx.currentTime);

  source.connect(gainNode);
  gainNode.connect(ctx.destination);

  pipelines.set(tabId, { stream, ctx, source, gainNode });

  audioTracks.forEach((track) => {
    track.onended = () => {
      releasePipeline(tabId).then((remaining) => {
        chrome.runtime
          .sendMessage({ type: MESSAGE_TYPE.CAPTURE_ENDED, tabId, remaining })
          .catch(() => {});
      });
    };
  });

  return { ok: true, activeCount: pipelines.size };
}

function setGain(tabId, volume) {
  const entry = pipelines.get(tabId);
  if (!entry) return { ok: false };

  if (entry.ctx.state === "suspended") {
    entry.ctx.resume().catch(() => {});
  }

  const target = clamp01(Number(volume) / 100);
  try {
    entry.gainNode.gain.cancelScheduledValues(entry.ctx.currentTime);
    entry.gainNode.gain.setTargetAtTime(target, entry.ctx.currentTime, GAIN_RAMP_TIME_SECONDS);
  } catch {
    entry.gainNode.gain.value = target;
  }
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== MESSAGE_TARGET.AUDIO_ENGINE) return false;

  const handle = async () => {
    switch (msg.type) {
      case MESSAGE_TYPE.ENGINE_CAPTURE:
        return startCapture(msg.tabId, msg.streamId, msg.volume);
      case MESSAGE_TYPE.ENGINE_SET_GAIN:
        return setGain(msg.tabId, msg.volume);
      case MESSAGE_TYPE.ENGINE_RELEASE: {
        const remaining = await releasePipeline(msg.tabId);
        return { ok: true, remaining };
      }
      default:
        return { ok: false };
    }
  };

  handle()
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true;
});
