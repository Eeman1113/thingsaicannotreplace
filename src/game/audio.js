// Web Audio: music that crossfades by region and time of day, ambience beds mixed by where you
// are, and one-shot SFX with a voice limit.
// Everything is lazy and never blocks a frame: nothing is fetched or decoded until the first user
// gesture, and only what is actually heard. With master volume at zero nothing loads or plays.
import { url } from "../engine/assets.js";

const MAX_VOICES = 12;
const COMMON = ["sfx_ui_select", "sfx_ui_blip", "sfx_ui_back", "sfx_interact_pop", "sfx_page", "sfx_step_grass", "sfx_step_stone", "sfx_step_wood", "sfx_discovery"];

export class Audio {
  constructor() {
    this.ctx = null; this.map = {}; this.buffers = new Map(); this.loading = new Map(); this.variants = new Map();
    this.vol = { master: 0.8, music: 0.55, sfx: 0.8, amb: 0.7 };
    this.beds = new Map(); this.music = null; this.musicName = null; this.musicWant = null; this.musicLevel = 1;
    this.voices = 0; this.lastPlay = new Map();
    this.hidden = false;
    this.ready = fetch(url("audio/audio.json")).then((r) => (r.ok ? r.json() : {})).then((j) => { this.map = (j && (j.sounds || j)) || {}; this.variants.clear(); }).catch(() => {});
    this.ext = (() => { try { const a = document.createElement("audio"); return a.canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "m4a"; } catch { return "m4a"; } })();
    // browsers (iOS especially) can suspend or interrupt the context at any time; any later
    // gesture brings it back
    const wake = () => { if (this.ctx && this.ctx.state !== "running" && !this.hidden) this.ctx.resume().catch(() => {}); };
    addEventListener("pointerdown", wake, true);
    addEventListener("keydown", wake, true);
  }
  get muted() { return !(this.vol.master > 0.001); }

  unlock() {
    if (this.ctx) { if (this.ctx.state !== "running" && !this.hidden) this.ctx.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    try { this.ctx = new C({ latencyHint: "interactive" }); } catch { try { this.ctx = new C(); } catch { this.ctx = null; return; } }
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    this.gMusic = this.ctx.createGain(); this.gMusic.connect(this.master);
    this.gSfx = this.ctx.createGain(); this.gSfx.connect(this.master);
    this.gAmb = this.ctx.createGain(); this.gAmb.connect(this.master);
    this.applyVol(true);
    this.ready.then(() => this.preload(COMMON));
    // music requested before the gesture starts now
    if (this.musicWant) { const w = this.musicWant; this.musicName = null; this.setMusic(w, this.musicLevel); }
  }

  applyVol(instant) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const put = (g, v) => { if (instant) g.gain.value = v; else g.gain.setTargetAtTime(v, t, 0.05); };
    put(this.master, this.vol.master); put(this.gMusic, this.vol.music); put(this.gSfx, this.vol.sfx); put(this.gAmb, this.vol.amb);
    if (this.muted) { this.fadeOutMusic(); this.musicName = null; return; }
    this.ready.then(() => this.preload(COMMON));
    // coming back from mute: start whatever should be playing
    if (this.musicWant && this.musicName !== this.musicWant) { const w = this.musicWant; this.musicName = null; this.setMusic(w, this.musicLevel); }
  }

  // pause everything while the tab is hidden; nothing is lost
  setHidden(h) {
    this.hidden = h;
    if (!this.ctx) return;
    if (h) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {});
  }

  info(name) { return this.map[name] || null; }
  file(info) {
    if (!info) return null;
    let f = info.file || info.src || (typeof info === "string" ? info : null);
    if (info.files) f = info.files[this.ext] || info.files.ogg || Object.values(info.files)[0];
    if (!f) return null;
    if (this.ext === "m4a" && f.endsWith(".ogg")) f = f.replace(/\.ogg$/, ".m4a");
    return url("audio/" + f.replace(/^.*audio\//, ""));
  }
  // resolves to the decoded buffer, or null; never throws
  buf(name) {
    if (!this.ctx) return Promise.resolve(null);
    if (this.buffers.has(name)) return Promise.resolve(this.buffers.get(name));
    if (this.loading.has(name)) return this.loading.get(name);
    const src = this.file(this.info(name));
    if (!src) return Promise.resolve(null);
    const p = fetch(src).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((ab) => new Promise((res, rej) => { const q = this.ctx.decodeAudioData(ab, res, rej); if (q && q.catch) q.catch(rej); }))
      .then((b) => { this.buffers.set(name, b); this.loading.delete(name); return b; })
      .catch(() => { this.loading.delete(name); this.buffers.set(name, null); return null; });
    this.loading.set(name, p);
    return p;
  }
  // pick a random variant: name may be a prefix ("sfx_step_grass" -> sfx_step_grass_1..3)
  resolve(name) {
    if (this.map[name]) return name;
    let vs = this.variants.get(name);
    if (!vs) { vs = Object.keys(this.map).filter((k) => k.startsWith(name)); if (Object.keys(this.map).length) this.variants.set(name, vs); }
    return vs.length ? vs[Math.floor(Math.random() * vs.length)] : null;
  }

  sfx(name, vol = 1, rate = 1) {
    if (!this.ctx || this.muted || this.hidden || !(this.vol.sfx > 0.001)) return;
    const n = this.resolve(name); if (!n) return;
    const b = this.buffers.get(n);
    if (b === undefined) {
      // first use: load now and still play if it arrives quickly enough to feel connected
      const t0 = this.ctx.currentTime;
      this.buf(n).then((bb) => { if (bb && this.ctx && this.ctx.currentTime - t0 < 0.25) this.play(n, bb, vol, rate); });
      return;
    }
    if (b) this.play(n, b, vol, rate);
  }
  play(n, b, vol, rate) {
    if (this.voices >= MAX_VOICES || this.muted) return;
    // the same sound twice within a few ms just sounds louder and clips
    const now = this.ctx.currentTime, last = this.lastPlay.get(n) ?? -1;
    if (now - last < 0.035) return;
    this.lastPlay.set(n, now);
    try {
      const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
      const g = this.ctx.createGain(); g.gain.value = vol * (this.info(n)?.volume ?? 1);
      s.connect(g); g.connect(this.gSfx);
      this.voices++;
      s.onended = () => { this.voices--; s.disconnect(); g.disconnect(); };
      s.start();
    } catch { /* never let a sound break the game */ }
  }

  // warm the few sounds that should be instant the first time they play
  preload(names) {
    if (!this.ctx || this.muted) return;
    for (const nm of names) {
      if (this.map[nm]) { this.buf(nm); continue; }
      this.resolve(nm);
      for (const v of this.variants.get(nm) || []) this.buf(v);
    }
  }

  playMusic(name) { this.setMusic(name, 1); }

  // crossfade to `name` at relative `level` (0..1). Same track: only the level glides.
  setMusic(name, level = 1) {
    this.musicWant = name; this.musicLevel = level;
    if (!this.ctx || this.muted) return;
    const n = name && this.resolve(name);
    if (this.musicName === name && this.music) {
      if (Math.abs((this.music.level ?? 1) - level) > 0.01) { this.music.level = level; this.music.g.gain.setTargetAtTime((this.info(n)?.volume ?? 1) * level, this.ctx.currentTime, 2); }
      return;
    }
    this.musicName = name;
    if (!n) { this.fadeOutMusic(); return; }
    this.buf(n).then((b) => {
      if (!b || this.musicWant !== name || !this.ctx) return;
      const t = this.ctx.currentTime;
      this.fadeOutMusic();
      try {
        const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true;
        const g = this.ctx.createGain(); g.gain.value = 0.0001;
        g.gain.setTargetAtTime((this.info(n).volume ?? 1) * this.musicLevel, t + 0.4, 1.4);
        s.connect(g); g.connect(this.gMusic); s.start(t + 0.05);
        this.music = { s, g, level: this.musicLevel };
      } catch { this.music = null; }
    });
  }
  fadeOutMusic() {
    if (!this.music || !this.ctx) return;
    const old = this.music, t = this.ctx.currentTime;
    this.music = null;
    try { old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.setTargetAtTime(0, t, 1.1); old.s.stop(t + 6); } catch { /* already stopped */ }
    old.s.onended = () => { try { old.s.disconnect(); old.g.disconnect(); } catch { /* */ } };
  }

  // levels: {amb_birds: 0..1, ...}. Beds start silently and glide to their level.
  ambience(levels) {
    if (!this.ctx || this.hidden) return;
    const t = this.ctx.currentTime;
    for (const name in levels) {
      const lv = this.muted ? 0 : levels[name];
      let bed = this.beds.get(name);
      if (!bed) {
        if (lv < 0.02) continue;
        const n = this.resolve(name); if (!n) continue;
        bed = { pending: true, want: lv, base: this.info(n).volume ?? 1 };
        this.beds.set(name, bed);
        this.buf(n).then((b) => {
          if (!b || !this.ctx) { this.beds.delete(name); return; }
          try {
            const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true;
            const g = this.ctx.createGain(); g.gain.value = 0;
            s.connect(g); g.connect(this.gAmb); s.start(0, Math.random() * b.duration);
            Object.assign(bed, { s, g, pending: false });
            g.gain.setTargetAtTime(bed.want * bed.base, this.ctx.currentTime, 0.8);
          } catch { this.beds.delete(name); }
        });
        continue;
      }
      bed.want = lv;
      if (bed.g) bed.g.gain.setTargetAtTime(lv * bed.base, t, 0.8);
    }
  }
}
