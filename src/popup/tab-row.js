export function speakerIconSvg(volume, muted) {
  if (muted || volume === 0) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path stroke-linecap="round" stroke-linejoin="round" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
      <path stroke-linecap="round" stroke-linejoin="round" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
    </svg>`;
  }
  if (volume <= 50) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path stroke-linecap="round" stroke-linejoin="round" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
  </svg>`;
}

export function sliderFillStyle(effectiveVolume) {
  return `linear-gradient(to right, var(--primary) 0%, var(--primary) ${effectiveVolume}%, var(--track) ${effectiveVolume}%, var(--track) 100%)`;
}

function createFaviconElement(tab) {
  const wrap = document.createElement("div");
  wrap.className = "favicon-wrap";
  const fallbackLetter = (tab.site || tab.title || "?").charAt(0).toUpperCase();

  if (tab.favIconUrl && !tab.favIconUrl.startsWith("chrome://")) {
    const img = document.createElement("img");
    img.src = tab.favIconUrl;
    img.alt = "";
    img.addEventListener("error", () => {
      wrap.textContent = fallbackLetter;
    });
    wrap.appendChild(img);
  } else {
    wrap.textContent = fallbackLetter;
  }

  return wrap;
}

function createActionPill(tab, handlers) {
  if (tab.captured) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill-action is-captured";
    btn.title = "Release browser audio capture";
    btn.textContent = "Captured ×";
    btn.addEventListener("click", () => handlers.onReleaseCapture(tab));
    return btn;
  }

  if (!tab.controllable) {
    const btn = document.createElement("button");
    btn.type = "button";
    if (tab.active) {
      btn.className = "pill-action is-primary";
      btn.textContent = "Enable slider";
      btn.title = "Capture audio for this tab (works on Meet, games, Web Audio)";
      btn.addEventListener("click", () => handlers.onEnableCapture(tab));
    } else {
      btn.className = "pill-action";
      btn.textContent = "Switch tab";
      btn.title = "Focus this tab, then reopen Tab Audio Mixer to enable its slider";
      btn.addEventListener("click", () => handlers.onFocusTab(tab, true));
    }
    return btn;
  }

  if (tab.active) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill-action";
    btn.textContent = "Capture";
    btn.title = "Use browser-level audio capture if this site ignores the slider";
    btn.addEventListener("click", () => handlers.onEnableCapture(tab));
    return btn;
  }

  return null;
}

export function createTabRow(tab, handlers) {
  const effective = tab.muted ? 0 : tab.volume;
  const card = document.createElement("div");
  card.className = "source-card";

  const top = document.createElement("div");
  top.className = "source-top";

  const metaBtn = document.createElement("button");
  metaBtn.type = "button";
  metaBtn.className = "source-meta";
  metaBtn.title = "Switch to tab";
  metaBtn.addEventListener("click", () => handlers.onFocusTab(tab, false));

  const names = document.createElement("div");
  names.className = "source-names";

  const titleEl = document.createElement("div");
  titleEl.className = "source-title";
  titleEl.textContent = tab.title;

  const siteEl = document.createElement("div");
  siteEl.className = "source-site";
  siteEl.textContent = tab.site;

  names.append(titleEl, siteEl);
  metaBtn.append(createFaviconElement(tab), names);

  const rightGroup = document.createElement("div");
  rightGroup.className = "top-right-group";

  const actionPill = createActionPill(tab, handlers);
  if (actionPill) {
    rightGroup.appendChild(actionPill);
  }

  const readoutEl = document.createElement("span");
  readoutEl.className = "source-readout";
  readoutEl.textContent = tab.controllable ? `${effective}%` : tab.muted ? "Muted" : "100%";
  rightGroup.appendChild(readoutEl);

  top.append(metaBtn, rightGroup);

  const controls = document.createElement("div");
  controls.className = "source-controls";

  const muteBtn = document.createElement("button");
  muteBtn.type = "button";
  muteBtn.className = `mute-btn${tab.muted || effective === 0 ? " is-muted" : ""}`;
  muteBtn.title = tab.muted ? "Unmute tab" : "Mute tab";
  muteBtn.innerHTML = speakerIconSvg(effective, tab.muted);

  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.value = String(tab.controllable ? effective : tab.muted ? 0 : 100);
  slider.disabled = !tab.controllable;
  slider.className = "win-slider";
  slider.style.background = sliderFillStyle(Number(slider.value));

  slider.addEventListener("input", () => {
    const val = Number(slider.value);
    tab.volume = val;
    tab.muted = val === 0;
    if (val > 0) tab.prevVolume = val;

    slider.style.background = sliderFillStyle(val);
    readoutEl.textContent = `${val}%`;
    muteBtn.innerHTML = speakerIconSvg(val, tab.muted);
    muteBtn.classList.toggle("is-muted", tab.muted);
    handlers.onVolumeInput(tab, val);
  });

  muteBtn.addEventListener("click", () => handlers.onToggleMute(tab));

  controls.append(muteBtn, slider);
  card.append(top, controls);
  return card;
}
