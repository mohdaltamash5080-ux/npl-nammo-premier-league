const KEY = 'npl.settings.v1';

const DEFAULTS = {
  quality: 'auto',
  targetFps: 60,
  adaptive: true,
  sound: true,
  replays: 'auto',
  overs: 2,
  running: 'assist',
};

export function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* private mode */ }
  return { ...DEFAULTS, ...saved };
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
