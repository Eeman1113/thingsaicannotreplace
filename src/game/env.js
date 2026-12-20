// Time of day, weather and the lighting curves that follow from them.
import * as THREE from "three";

export const DAY_SECONDS = 14 * 60; // one in-game day = 14 real minutes

const C = (h) => new THREE.Color(h);
// Key frames over the day. Lighting is linear (the renderer encodes to sRGB once), so intensities
// are physical-ish: at noon the lit ground shows the art at its authored colour and shade sits near
// 45% of that, lit by a cool sky. Low sun is warm against violet-blue shade; night is a readable
// moonlit blue, never black.
//   sun/si: key light colour and strength  sky/gnd/hi: hemisphere fill  gain/lift: display grade
//   fog: distance fog and haze colour      sat: saturation multiplier
const K = (h, sun, si, sky, gnd, hi, gain, lift, fog, sat) => ({ h, sun: C(sun), si, sky: C(sky), gnd: C(gnd), hi, gain, lift, fog: C(fog), sat });
const NIGHT = ["#a8bcf0", 0.52, "#5a70b6", "#232c44", 0.28, [0.9, 0.97, 1.14], [0.016, 0.024, 0.055], "#1e2a4c", 0.84];
const KEYS = [
  K(0, ...NIGHT),
  K(4.4, ...NIGHT),
  // blue hour before dawn
  K(5.3, "#a898cc", 0.36, "#6e74ae", "#2c2c44", 0.34, [0.95, 0.96, 1.1], [0.025, 0.025, 0.06], "#4c4c7c", 0.88),
  // dawn: first pink light
  K(6.1, "#ffa07c", 1.05, "#a6a6d2", "#4a4048", 0.42, [1.04, 0.98, 1.0], [0.03, 0.018, 0.04], "#d8a8a8", 0.98),
  // sunrise: warm key, cool shade
  K(7.0, "#ffc792", 1.3, "#b6c6ec", "#5a5848", 0.52, [1.03, 0.995, 0.98], [0.015, 0.008, 0.02], "#e4ccc0", 1.04),
  // morning
  K(9.0, "#ffefd8", 1.08, "#c8dfff", "#5f6a48", 0.62, [1.01, 1.0, 0.995], [0.004, 0.004, 0.008], "#b8d6ea", 1.05),
  // noon: neutral and clean, softest shadows
  K(12.5, "#fff8ee", 1.06, "#d2e6ff", "#636e4a", 0.66, [1.0, 1.0, 1.0], [0.0, 0.0, 0.004], "#a8d2e8", 1.03),
  // afternoon
  K(15.5, "#ffeed2", 1.04, "#d0e0fa", "#646a48", 0.6, [1.015, 1.0, 0.985], [0.004, 0.002, 0.004], "#bad4e2", 1.05),
  // golden hour
  K(17.4, "#ffc47e", 1.28, "#b4c0e6", "#5e5644", 0.5, [1.05, 1.0, 0.94], [0.015, 0.006, 0.01], "#e6c8a2", 1.09),
  // sunset: amber light, violet shade
  K(18.5, "#ffa46a", 1.22, "#9ea2d2", "#4a3c44", 0.46, [1.04, 0.985, 0.97], [0.026, 0.012, 0.035], "#d8a08c", 1.02),
  // dusk: rose afterglow
  K(19.3, "#e0909a", 0.78, "#7e80bc", "#2e2a3e", 0.46, [1.0, 0.95, 1.04], [0.03, 0.02, 0.055], "#6c5c8c", 0.95),
  // blue hour after sunset
  K(20.2, "#a4acde", 0.42, "#5e6aac", "#262a40", 0.34, [0.93, 0.97, 1.12], [0.022, 0.028, 0.065], "#30406a", 0.88),
  K(21.4, ...NIGHT),
  K(24, ...NIGHT),
];

export class Clock {
  constructor(hour = 8, day = 1) { this.t = hour / 24; this.day = day; this.speed = 1; }
  get hour() { return this.t * 24; }
  update(dt) {
    this.t += (dt * this.speed) / DAY_SECONDS;
    if (this.t >= 1) { this.t -= 1; this.day++; }
  }
  label() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60 / 10) * 10;
    const ap = h < 12 ? "am" : "pm", hh = ((h + 11) % 12) + 1;
    return `${hh}:${String(m).padStart(2, "0")} ${ap}`;
  }
  // 0 = full day, 1 = deep night
  get night() {
    const h = this.hour;
    if (h < 4.8 || h >= 21) return 1;
    if (h < 6.4) return 1 - (h - 4.8) / 1.6;
    if (h >= 18.8) return (h - 18.8) / 2.2;
    return 0;
  }
}

const sunV = new THREE.Vector3(), moonV = new THREE.Vector3();
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function lighting(hour, out) {
  let a = KEYS[0], b = KEYS[1];
  for (let i = 0; i < KEYS.length - 1; i++) if (hour >= KEYS[i].h && hour <= KEYS[i + 1].h) { a = KEYS[i]; b = KEYS[i + 1]; break; }
  const u = (hour - a.h) / Math.max(0.0001, b.h - a.h);
  const s = u * u * (3 - 2 * u);
  out.sun.copy(a.sun).lerp(b.sun, s);
  out.si = a.si + (b.si - a.si) * s;
  out.sky.copy(a.sky).lerp(b.sky, s);
  out.gnd.copy(a.gnd).lerp(b.gnd, s);
  out.hi = a.hi + (b.hi - a.hi) * s;
  out.fog.copy(a.fog).lerp(b.fog, s);
  out.sat = a.sat + (b.sat - a.sat) * s;
  for (let k = 0; k < 3; k++) { out.gain[k] = a.gain[k] + (b.gain[k] - a.gain[k]) * s; out.lift[k] = a.lift[k] + (b.lift[k] - a.lift[k]) * s; }
  // sun path: rises in the east, sets in the west, always a little north so shadows fall toward
  // the viewer. The moon hangs high in the north-west. Blend between them smoothly in the dark
  // hours so shadows never jump.
  const day = Math.min(1, Math.max(0, (hour - 5.5) / 14));
  sunV.set(0.95 - day * 1.9, 0.35 + Math.sin(day * Math.PI) * 1.1, -0.55).normalize();
  moonV.set(-0.45, 1.2, -0.62).normalize();
  const m = hour < 12 ? 1 - sstep(4.6, 5.8, hour) : sstep(19.6, 20.8, hour);
  out.dir.copy(sunV).lerp(moonV, m).normalize();
  return out;
}
export const makeLightState = () => ({ sun: new THREE.Color(), si: 1, sky: new THREE.Color(), gnd: new THREE.Color(), hi: 1, fog: new THREE.Color(), sat: 1, gain: [1, 1, 1], lift: [0, 0, 0], dir: new THREE.Vector3() });

export class Weather {
  constructor(seed = 1) { this.raining = false; this.rain = 0; this.wind = 0.4; this.t = 0; this.next = 240; this.seed = seed; }
  update(dt, clock) {
    this.t += dt;
    this.next -= dt;
    if (this.next <= 0) {
      const r = Math.random();
      this.raining = this.raining ? r < 0.3 : r < 0.18;
      this.next = this.raining ? 90 + Math.random() * 150 : 200 + Math.random() * 400;
    }
    const target = this.raining ? 1 : 0;
    this.rain += (target - this.rain) * Math.min(1, dt * 0.25);
    this.wind = 0.35 + Math.sin(this.t * 0.07) * 0.25 + this.rain * 0.6;
  }
}
