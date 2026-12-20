// Pooled particles drawn through a dynamic sprite batch. Fixed pool = no GC, no runaway counts.
const KINDS = {
  sparks: { sprite: ["spark", "ember"], life: [0.4, 0.9], vy: [1.5, 3.2], vx: 1.2, g: -6, n: 3, fade: false, scale: 1 },
  smoke: { sprite: ["smoke_puff"], life: [2.5, 4.5], vy: [0.5, 0.9], vx: 0.15, g: 0.05, n: 1, fade: true, grow: 0.5, scale: 1 },
  steam: { sprite: ["steam_puff", "smoke_puff"], life: [1.4, 2.4], vy: [0.6, 1.0], vx: 0.12, g: 0, n: 1, fade: true, grow: 0.4, scale: 0.8 },
  notes: { sprite: ["music_note"], life: [1.6, 2.4], vy: [0.6, 0.9], vx: 0.4, g: 0, n: 1, fade: true, wobble: 2, scale: 1 },
  hearts: { sprite: ["heart"], life: [1.4, 2.0], vy: [0.5, 0.8], vx: 0.1, g: 0, n: 1, fade: true, wobble: 1.5, scale: 1 },
  dust: { sprite: ["dust_puff"], life: [0.5, 0.9], vy: [0.2, 0.5], vx: 0.6, g: 0, n: 2, fade: true, scale: 1 },
  bubbles: { sprite: ["bubble"], life: [0.8, 1.4], vy: [0.4, 0.8], vx: 0.15, g: 0, n: 1, fade: true, scale: 1 },
  glow: { sprite: ["sparkle", "firefly"], life: [0.8, 1.4], vy: [0.1, 0.3], vx: 0.2, g: 0, n: 1, fade: true, scale: 1 },
  leaf: { sprite: ["leaf", "falling_leaf"], life: [3, 5], vy: [-0.25, -0.4], vx: 0.9, g: 0, n: 1, fade: true, wobble: 3, scale: 1 },
  petal: { sprite: ["petal"], life: [4, 6], vy: [-0.2, -0.35], vx: 1.2, g: 0, n: 1, fade: true, wobble: 3, scale: 1 },
  firefly: { sprite: ["firefly"], life: [3, 6], vy: [-0.05, 0.1], vx: 0.25, g: 0, n: 1, fade: true, wobble: 1.2, blink: true, scale: 1 },
  butterfly: { sprite: ["butterfly"], life: [6, 10], vy: [-0.1, 0.1], vx: 0.6, g: 0, n: 1, fade: true, wobble: 2.5, scale: 1 },
  rain: { sprite: ["raindrop"], life: [0.5, 0.6], vy: [-14, -12], vx: 0.6, g: 0, n: 1, fade: false, scale: 1, splash: true },
  splash: { sprite: ["splash"], life: [0.25, 0.35], vy: [0, 0], vx: 0, g: 0, n: 1, fade: true, scale: 1 },
  snow: { sprite: ["snow"], life: [5, 8], vy: [-0.9, -0.6], vx: 0.5, g: 0, n: 1, fade: true, wobble: 1.6, scale: 1 },
  mote: { sprite: ["mote"], life: [4, 7], vy: [-0.05, 0.08], vx: 0.15, g: 0, n: 1, fade: true, wobble: 0.8, blink: true, scale: 1, glow: 1 },
  sand: { sprite: ["sand"], life: [1.5, 2.5], vy: [-0.1, 0.15], vx: 3.5, g: 0, n: 1, fade: true, scale: 1 },
  footdust: { sprite: ["dust_puff"], life: [0.35, 0.5], vy: [0.1, 0.3], vx: 0.25, g: 0, n: 1, fade: true, scale: 0.6 },
};

export class Particles {
  constructor(assets, cap = 900) {
    this.a = assets;
    this.cap = cap;
    this.n = 0;
    const F = () => new Float32Array(cap);
    this.x = F(); this.y = F(); this.z = F(); this.vx = F(); this.vy = F(); this.vz = F();
    this.life = F(); this.max = F(); this.ph = F();
    this.kind = new Uint8Array(cap);
    this.kindList = Object.keys(KINDS);
    this.K = this.kindList.map((k) => KINDS[k]);
    this.index = new Map(this.kindList.map((k, i) => [k, i]));
    this.spr = this.kindList.map((k) => {
      for (const s0 of KINDS[k].sprite) for (const s of ["fx_" + s0, s0]) { const g = assets.groups.get(s); if (g) return g.map((n) => assets.sprite(n)).filter(Boolean); if (assets.sprite(s)) return [assets.sprite(s)]; }
      return null;
    });
    // per-kind flags resolved once instead of per particle per frame
    this.glows = this.kindList.map((k) => !!(KINDS[k].glow || k === "firefly" || k === "sparks"));
    this.windy = this.kindList.map((k) => (KINDS[k].sprite[0] === "smoke_puff" || KINDS[k].wobble ? 0.6 : 0));
    this.splashKind = this.index.get("splash");
    this.quality = 1;
  }

  emit(kind, x, y, z, count) {
    const ki = this.index.get(kind);
    if (ki === undefined || !this.spr[ki] || !this.spr[ki].length) return;
    const K = this.K[ki];
    const n = Math.max(1, Math.round((count ?? K.n) * this.quality));
    for (let k = 0; k < n; k++) {
      if (this.n >= this.cap) return;
      const i = this.n++;
      this.kind[i] = ki;
      this.x[i] = x + (Math.random() - 0.5) * 0.2; this.y[i] = y; this.z[i] = z + (Math.random() - 0.5) * 0.1;
      this.vx[i] = (Math.random() - 0.5) * K.vx * 2;
      this.vz[i] = (Math.random() - 0.5) * K.vx * 0.5;
      this.vy[i] = K.vy[0] + Math.random() * (K.vy[1] - K.vy[0]);
      this.max[i] = this.life[i] = K.life[0] + Math.random() * (K.life[1] - K.life[0]);
      this.ph[i] = Math.random() * 10;
    }
  }

  update(dt, wind, groundAt) {
    for (let i = 0; i < this.n; i++) {
      const ki = this.kind[i], K = this.K[ki];
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); i--; continue; }
      this.vy[i] += (K.g || 0) * dt;
      let wx = 0;
      if (K.wobble) wx = Math.sin(this.ph[i] + this.life[i] * K.wobble) * 0.6;
      this.x[i] += (this.vx[i] + wx + wind * this.windy[ki]) * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] += this.vz[i] * dt;
      if (K.splash && groundAt) {
        const gy = groundAt(this.x[i], this.z[i]);
        if (this.y[i] <= gy) { const x = this.x[i], z = this.z[i]; this.kill(i); i--; if (Math.random() < 0.35) this.emit("splash", x, gy + 0.02, z); continue; }
      }
    }
  }

  kill(i) {
    const j = --this.n;
    if (i === j) return;
    this.x[i] = this.x[j]; this.y[i] = this.y[j]; this.z[i] = this.z[j];
    this.vx[i] = this.vx[j]; this.vy[i] = this.vy[j]; this.vz[i] = this.vz[j];
    this.life[i] = this.life[j]; this.max[i] = this.max[j]; this.ph[i] = this.ph[j]; this.kind[i] = this.kind[j];
  }

  // drop everything (after a teleport the old particles would hang in mid air far away)
  clear() { this.n = 0; }

  draw(batch, night, soft) {
    const glowV = 1.4 + night * 1.5;
    for (let i = 0; i < this.n; i++) {
      const ki = this.kind[i], K = this.K[ki], arr = this.spr[ki];
      const info = arr[(i + (this.ph[i] * 10 | 0)) % arr.length];
      const t = 1 - this.life[i] / this.max[i];
      let a = K.fade ? Math.min(1, (1 - t) * 2.2, t * 8 + 0.2) : 1;
      if (K.blink) a *= 0.5 + 0.5 * Math.sin(this.ph[i] * 3 + this.life[i] * 4);
      const sc = (K.scale || 1) * (1 + (K.grow || 0) * t);
      const fr = info.frames > 1 ? Math.floor((t * info.frames * 2 + this.ph[i]) % info.frames) : -1;
      const glow = this.glows[ki] ? glowV : 1;
      // see-through things (smoke, steam, motes, any fading particle) go to the blended batch
      const b = soft && (K.fade || a < 0.98) ? soft : batch;
      b.add(info, this.x[i], this.y[i], this.z[i], false, 0, glow, glow, glow, a, sc, fr);
    }
  }
}
