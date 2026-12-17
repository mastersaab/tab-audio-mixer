(() => {
  if (window.__tabMixerLoaded) return;
  window.__tabMixerLoaded = true;

  /** @type {number | null} */
  let targetVolume = null;

  function clampVolume(value) {
    return Math.max(0, Math.min(100, Number(value)));
  }

  function getMediaElements() {
    return Array.from(document.querySelectorAll("audio, video"));
  }

  function applyToElement(el) {
    if (targetVolume === null || !(el instanceof HTMLMediaElement)) return;
    const normalized = Math.max(0, Math.min(1, targetVolume / 100));
    if (Math.abs(el.volume - normalized) > 0.001) {
      el.volume = normalized;
    }
  }

  function applyAll() {
    const elements = getMediaElements();
    if (targetVolume !== null) {
      elements.forEach(applyToElement);
    }
    return elements.length;
  }

  function respondWithMediaCount(count, sendResponse) {
    if (count > 0) {
      sendResponse({ mediaCount: count });
      return false;
    }
    // Let child iframes with media win the sendResponse race before top frame falls back to 0.
    if (window === window.top) {
      setTimeout(() => sendResponse({ mediaCount: getMediaElements().length }), 30);
      return true;
    }
    return false;
  }

  function onMediaLifecycle(event) {
    if (targetVolume === null) return;
    applyToElement(event.target);
  }

  document.addEventListener("play", onMediaLifecycle, true);
  document.addEventListener("loadedmetadata", onMediaLifecycle, true);

  function startObserver() {
    const root = document.documentElement || document.body;
    if (!root) return;

    const observer = new MutationObserver((mutations) => {
      if (targetVolume === null) return;
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches("audio, video")) {
            applyToElement(node);
          } else {
            node.querySelectorAll("audio, video").forEach(applyToElement);
          }
        }
      }
    });

    observer.observe(root, { childList: true, subtree: true });
  }

  if (document.documentElement) {
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", startObserver, { once: true });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== "string") return false;

    if (msg.type === "APPLY_VOLUME") {
      targetVolume = clampVolume(msg.volume);
      return respondWithMediaCount(applyAll(), sendResponse);
    }

    if (msg.type === "RELEASE_CONTROL") {
      targetVolume = 100;
      const count = applyAll();
      targetVolume = null;
      return respondWithMediaCount(count, sendResponse);
    }

    if (msg.type === "PING_MEDIA") {
      return respondWithMediaCount(getMediaElements().length, sendResponse);
    }

    return false;
  });

  chrome.runtime.sendMessage({ type: "GET_INITIAL_VOLUME" }, (res) => {
    if (chrome.runtime.lastError) return;
    if (res && typeof res.volume === "number") {
      targetVolume = clampVolume(res.volume);
      applyAll();
    }
  });
})();
