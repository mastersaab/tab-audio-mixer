export const STORAGE_KEYS = Object.freeze({
  SESSION_TAB_STATES: "tabStates",
  REMEMBER_PER_SITE: "rememberPerSite",
  SITE_VOLUMES: "siteVolumes",
  CAPTURE_HOSTS: "captureHosts",
});

export const DEFAULT_LOCAL_PREFS = Object.freeze({
  rememberPerSite: true,
  siteVolumes: {},
  captureHosts: [],
});

export const DEFAULT_VOLUME = 100;
export const GAIN_RAMP_TIME_SECONDS = 0.015;
