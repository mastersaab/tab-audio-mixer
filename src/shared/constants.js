export const STORAGE_KEYS = Object.freeze({
  SESSION_TAB_STATES: "tabStates",
  REMEMBER_PER_SITE: "rememberPerSite",
  SITE_VOLUMES: "siteVolumes",
});

export const DEFAULT_LOCAL_PREFS = Object.freeze({
  rememberPerSite: true,
  siteVolumes: {},
});

/**
 * WebRTC / voice call domains whose DOM <audio> elements ignore fractional
 * `.volume` adjustments in Chrome and therefore require `tabCapture`.
 */
export const CAPTURE_REQUIRED_HOSTS = new Set([
  "meet.google.com",
  "discord.com",
  "teams.microsoft.com",
  "zoom.us",
  "app.zoom.us",
]);

export const DEFAULT_VOLUME = 100;
export const GAIN_RAMP_TIME_SECONDS = 0.015;
