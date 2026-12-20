// Time of day, weather and the lighting curves that follow from them.
import * as THREE from "three";

export const DAY_SECONDS = 14 * 60; // one in-game day = 14 real minutes

const C = (h) => new THREE.Color(h);
// key frames over the day: hour -> sun color/intensity, hemi sky/ground/intensity, grade gain/lift, fog
const KEYS = [
  { h: 0, sun: C("#6f86c8"), si: 0.6, sky: C("#3a4c88"), gnd: C("#1c2438"), hi: 0.8, gain: [0.78, 0.86, 1.12], lift: [0.0, 0.01, 0.04], fog: C("#1a2240"), sat: 0.92 },
  { h: 4.8, sun: C("#6f86c8"), si: 0.58, sky: C("#3a4c88"), gnd: C("#1c2438"), hi: 0.8, gain: [0.8, 0.86, 1.1], lift: [0.0, 0.01, 0.04], fog: C("#1c2442"), sat: 0.92 },
  { h: 6.0, sun: C("#ff9a6a"), si: 1.2, sky: C("#f3b8a0"), gnd: C("#5a4a50"), hi: 0.8, gain: [1.06, 0.95, 0.92], lift: [0.02, 0.0, 0.02], fog: C("#e9b6a6"), sat: 1.05 },
  { h: 8.0, sun: C("#ffe2b8"), si: 2.0, sky: C("#cfe6ff"), gnd: C("#71894f"), hi: 1.05, gain: [1.03, 1.0, 0.98], lift: [0, 0, 0], fog: C("#b9dcec"), sat: 1.08 },
  { h: 12.5, sun: C("#fff6e8"), si: 2.35, sky: C("#d8ecff"), gnd: C("#6f8a4c"), hi: 1.1, gain: [1.02, 1.01, 1.0], lift: [0, 0, 0], fog: C("#a8d8ea"), sat: 1.1 },
  { h: 16.5, sun: C("#ffe0a8"), si: 2.1, sky: C("#e4e6ff"), gnd: C("#6f804a"), hi: 1.0, gain: [1.05, 1.0, 0.95], lift: [0.01, 0, 0], fog: C("#c4d8e4"), sat: 1.1 },
  { h: 18.6, sun: C("#ff8a4a"), si: 1.55, sky: C("#ffb88a"), gnd: C("#5a4440"), hi: 0.85, gain: [1.12, 0.95, 0.86], lift: [0.03, 0.0, 0.02], fog: C("#f0a888"), sat: 1.12 },
  { h: 19.8, sun: C("#b46aa8"), si: 0.7, sky: C("#7a5a9a"), gnd: C("#2a2236"), hi: 0.7, gain: [0.95, 0.86, 1.02], lift: [0.02, 0.0, 0.04], fog: C("#5a4a7a"), sat: 1.0 },
  { h: 21.0, sun: C("#6f86c8"), si: 0.62, sky: C("#3c4e8a"), gnd: C("#1c2438"), hi: 0.82, gain: [0.8, 0.86, 1.1], lift: [0.0, 0.01, 0.04], fog: C("#1c2442"), sat: 0.94 },
  { h: 24, sun: C("#6f86c8"), si: 0.6, sky: C("#3a4c88"), gnd: C("#1c2438"), hi: 0.8, gain: [0.78, 0.86, 1.12], lift: [0.0, 0.01, 0.04], fog: C("#1a2240"), sat: 0.92 },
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

const tmpC = new THREE.Color();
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
  // sun path: rises in the east, sets in the west, always a little north so shadows fall toward the viewer
  const day = Math.min(1, Math.max(0, (hour - 5.5) / 14));
  if (hour > 5.2 && hour < 20.2) {
    out.dir.set(0.95 - day * 1.9, 0.35 + Math.sin(day * Math.PI) * 1.1, -0.55).normalize();
  } else {
    // moonlight from high north-west
    out.dir.set(-0.4, 1.2, -0.6).normalize();
  }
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
