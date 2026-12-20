// Web Audio: music with crossfades, ambience beds mixed by where you are, one-shot SFX.
// Everything is lazy: nothing decodes until the first user gesture, and only what is used.
import { url } from "../engine/assets.js";

export class Audio {
  constructor() {
    this.ctx = null; this.map = {}; this.buffers = new Map(); this.loading = new Map();
    this.vol = { master: 0.8, music: 0.55, sfx: 0.8, amb: 0.7 };
    this.beds = new Map(); this.music = null; this.musicName = null;
    this.ready = fetch(url("audio/audio.json")).then((r) => (r.ok ? r.json() : {})).then((j) => { this.map = j.sounds || j || {}; }).catch(() => {});
    this.ext = (() => { const a = document.createElement("audio"); return a.canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "m4a"; })();
  }
  unlock() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    this.gMusic = this.ctx.createGain(); this.gMusic.connect(this.master);
    this.gSfx = this.ctx.createGain(); this.gSfx.connect(this.master);
    this.gAmb = this.ctx.createGain(); this.gAmb.connect(this.master);
    this.applyVol();
  }
  applyVol() {
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master; this.gMusic.gain.value = this.vol.music; this.gSfx.gain.value = this.vol.sfx; this.gAmb.gain.value = this.vol.amb;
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
  async buf(name) {
    if (!this.ctx) return null;
    if (this.buffers.has(name)) return this.buffers.get(name);
    if (this.loading.has(name)) return this.loading.get(name);
    const src = this.file(this.info(name));
    if (!src) return null;
    const p = fetch(src).then((r) => r.arrayBuffer()).then((ab) => this.ctx.decodeAudioData(ab)).then((b) => { this.buffers.set(name, b); return b; }).catch(() => null);
    this.loading.set(name, p);
    return p;
  }
  // pick a random variant: name may be a prefix ("sfx_step_grass" -> sfx_step_grass_1..3)
  resolve(name) {
    if (this.map[name]) return name;
    const vs = Object.keys(this.map).filter((k) => k.startsWith(name));
    return vs.length ? vs[Math.floor(Math.random() * vs.length)] : null;
  }
  async sfx(name, vol = 1, rate = 1) {
    if (!this.ctx) return;
    const n = this.resolve(name); if (!n) return;
    const b = await this.buf(n); if (!b) return;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = this.ctx.createGain(); g.gain.value = vol * (this.info(n).volume ?? 1);
    s.connect(g); g.connect(this.gSfx); s.start();
  }
  async playMusic(name) {
    if (!this.ctx || this.musicName === name) return;
    this.musicName = name;
    const n = this.resolve(name); if (!n) return;
    const b = await this.buf(n); if (!b || this.musicName !== name) return;
    const t = this.ctx.currentTime;
    if (this.music) { const old = this.music; old.g.gain.setTargetAtTime(0, t, 1.2); setTimeout(() => { try { old.s.stop(); } catch {} }, 5000); }
    const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(this.info(n).volume ?? 1, t, 1.5);
    s.connect(g); g.connect(this.gMusic); s.start();
    this.music = { s, g };
  }
  // levels: {amb_birds: 0..1, ...}
  async ambience(levels) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [name, lv] of Object.entries(levels)) {
      let bed = this.beds.get(name);
      if (!bed) {
        if (lv < 0.02) continue;
        const n = this.resolve(name); if (!n) continue;
        this.beds.set(name, (bed = { pending: true }));
        const b = await this.buf(n);
        if (!b) continue;
        const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true;
        const g = this.ctx.createGain(); g.gain.value = 0;
        s.connect(g); g.connect(this.gAmb); s.start(0, Math.random() * b.duration);
        Object.assign(bed, { s, g, base: this.info(n).volume ?? 1, pending: false });
      }
      if (bed.g) bed.g.gain.setTargetAtTime(lv * bed.base, t, 0.8);
    }
  }
}
