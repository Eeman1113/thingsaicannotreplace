// localStorage save, wrapped so private windows, full quotas or blocked storage never break the
// game. Each write keeps the previous good save as a backup; a save that fails to parse or
// validate falls back to that backup instead of losing the journey.
const KEY = "taicr_save_v1";
const BAK = "taicr_save_v1_bak";
const SKEY = "taicr_settings_v1";

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const del = (k) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };

const num = (v) => typeof v === "number" && Number.isFinite(v);
const strs = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" || typeof x === "number") : []);

// sanitise whatever came out of storage into a shape the game can trust
export function validSave(s) {
  if (!s || typeof s !== "object" || Array.isArray(s)) return null;
  if (!num(s.x) || !num(s.z)) return null;
  const out = {
    v: num(s.v) ? s.v : 1, seed: s.seed, x: s.x, z: s.z,
    t: num(s.t) ? ((s.t % 1) + 1) % 1 : 8 / 24, day: num(s.day) && s.day >= 1 ? Math.floor(s.day) : 1,
    discovered: strs(s.discovered), practised: strs(s.practised), attuned: strs(s.attuned), visited: strs(s.visited),
    waypoint: s.waypoint && num(s.waypoint.x) && num(s.waypoint.y) ? { x: s.waypoint.x, y: s.waypoint.y, village: String(s.waypoint.village || "") } : null,
    mem: {},
    savedAt: num(s.savedAt) ? s.savedAt : 0,
  };
  if (s.mem && typeof s.mem === "object") {
    for (const [k, m] of Object.entries(s.mem)) {
      if (!m || typeof m !== "object") continue;
      out.mem[k] = { met: !!m.met, friend: num(m.friend) ? Math.max(0, Math.min(5, m.friend)) : 0, visits: num(m.visits) ? m.visits : 0, lastDay: num(m.lastDay) ? m.lastDay : -1, practised: !!m.practised };
    }
  }
  return out;
}

function parse(raw) { if (!raw) return null; try { return validSave(JSON.parse(raw)); } catch { return null; } }

export function loadSave() { return parse(get(KEY)) || parse(get(BAK)); }

export function writeSave(data) {
  let json;
  try { json = JSON.stringify({ ...data, savedAt: Date.now() }); } catch { return false; }
  const prev = get(KEY);
  if (prev && prev !== json && parse(prev)) set(BAK, prev);
  if (set(KEY, json)) return true;
  // quota: drop the backup and try once more
  del(BAK);
  return set(KEY, json);
}

export function clearSave() { del(KEY); del(BAK); }

export function loadSettings() {
  const raw = get(SKEY);
  if (!raw) return null;
  try { const s = JSON.parse(raw); return s && typeof s === "object" && !Array.isArray(s) ? s : null; } catch { return null; }
}
export function writeSettings(s) { try { return set(SKEY, JSON.stringify(s)); } catch { return false; } }
