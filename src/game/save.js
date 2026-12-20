// localStorage save, wrapped so private windows / blocked storage never break the game.
const KEY = "taicr_save_v1";
const SKEY = "taicr_settings_v1";
export function loadSave() {
  try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch { return null; }
}
export function writeSave(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}
export function clearSave() { try { localStorage.removeItem(KEY); } catch {} }
export function loadSettings() {
  try { const s = localStorage.getItem(SKEY); return s ? JSON.parse(s) : null; } catch { return null; }
}
export function writeSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch {} }
