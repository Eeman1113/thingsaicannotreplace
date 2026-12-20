"use strict";
// Tile atlas generator: node tools/gen_tiles.js -> assets/tiles.png + assets/tiles.json (+ preview)
// Every texture is built from functions that are periodic over 16 px, so a tile wraps onto itself,
// and variants share the same edge pixels (decorations stay inside a 2px margin) so they wrap onto each other.
const P = require("./pixel.js");
const S = require("./style.js");
const fs = require("fs");
const path = require("path");

const T = 16; // tile size
const NF = 8; // animation frames for water / foam / waterfall
const ROOT = path.join(__dirname, "..");
const mod = (a, n) => ((a % n) + n) % n;
const sstep = (t) => t * t * (3 - 2 * t);
const C = P.col;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- periodic noise
// f = lattice cells across one 16px period (integer), so the field repeats every 16px exactly.
function pn(x, y, f, seed = 0, fy = f) {
  const X = (x * f) / T, Y = (y * fy) / T, ix = Math.floor(X), iy = Math.floor(Y);
  const sx = sstep(X - ix), sy = sstep(Y - iy);
  const h = (i, j) => P.hash(mod(i, f), mod(j, fy), seed);
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function pfbm(x, y, f, oct = 3, seed = 0, fy = f) {
  let v = 0, amp = 0.5, sum = 0;
  for (let i = 0; i < oct; i++) {
    v += pn(x, y, f << i, seed + i * 31, fy << i) * amp;
    sum += amp;
    amp *= 0.5;
  }
  return v / sum;
}
// periodic voronoi: f x fy cells over the 16px period, distances in pixels. move(hx,hy) -> [dx,dy] in cells.
function pvor(x, y, f, seed = 0, fy = f, jit = 0.8, move = null) {
  const cw = T / f, ch = T / fy, X = x / cw, Y = y / ch, ix = Math.floor(X), iy = Math.floor(Y);
  let f1 = 99, f2 = 99, hx1 = 0, hy1 = 0, px1 = 0, py1 = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const gx = ix + dx, gy = iy + dy, hx = mod(gx, f), hy = mod(gy, fy);
      let px = gx + 0.5 + (P.hash(hx, hy, seed) - 0.5) * jit, py = gy + 0.5 + (P.hash(hx, hy, seed + 1) - 0.5) * jit;
      if (move) {
        const m = move(hx, hy);
        px += m[0];
        py += m[1];
      }
      const d = Math.hypot((X - px) * cw, (Y - py) * ch);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        hx1 = hx;
        hy1 = hy;
        px1 = px * cw;
        py1 = py * ch;
      } else if (d < f2) f2 = d;
    }
  return { f1, f2, edge: f2 - f1, cx: hx1, cy: hy1, px: px1, py: py1, r: P.hash(hx1, hy1, seed + 2), r2: P.hash(hx1, hy1, seed + 3) };
}

// ---------------------------------------------------------------- buffers
const nb = () => new P.Buf(T, T);
const fill = (fn) => {
  const b = nb();
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const c = fn(x, y);
      if (c != null && c !== 0) b.px[y * T + x] = C(c);
    }
  return b;
};
const copy = (b) => {
  const o = new P.Buf(b.w, b.h);
  o.px.set(b.px);
  return o;
};
const at = (b, x, y) => b.px[mod(y, b.h) * b.w + mod(x, b.w)];
const wset = (b, x, y, c) => {
  b.px[mod(Math.round(y), b.h) * b.w + mod(Math.round(x), b.w)] = C(c);
};
const rgbDist = (a, b) => {
  const A = P.unpack(a), B = P.unpack(b);
  return (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2;
};
const nearestIdx = (ramp, c) => {
  let bi = 0, bd = 1e9;
  ramp.forEach((r, i) => {
    const d = rgbDist(r, c);
    if (d < bd) {
      bd = d;
      bi = i;
    }
  });
  return bi;
};
// shift a pixel along a ramp by d steps (relative shading that adapts to the band under it)
const nudge = (b, x, y, ramp, d) => {
  const c = at(b, x, y);
  if (!(c >>> 24)) return;
  const i = nearestIdx(ramp, c);
  wset(b, x, y, ramp[P.clamp(i + d, 0, ramp.length - 1)]);
};
// stamp: rows of chars; map char -> number (relative nudge) or {c: color} (absolute)
const stamp = (b, x, y, rows, map, ramp, wrap = true) => {
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      const m = map[ch];
      if (m == null) return;
      const X = x + i, Y = y + j;
      if (!wrap && (X < 0 || Y < 0 || X >= b.w || Y >= b.h)) return;
      if (typeof m === "number") nudge(b, X, Y, ramp, m);
      else wset(b, X, Y, m.c);
    })
  );
};
// map 0..1 to ramp index range [lo, hi] in flat bands with thin dither strips
const bandI = (v, lo, hi, x, y, strip = 0.3) => lo + P.band(P.clamp(v), hi - lo + 1, x, y, strip);
// light a periodic height field (light from top-left), returns 0..1
const L3 = (() => {
  const l = [-0.55, -0.65, 0.52], n = Math.hypot(...l);
  return l.map((v) => v / n);
})();
const lit = (h, x, y, k = 1) => {
  const nx = -(h(x + 1, y) - h(x - 1, y)) * 0.5 * k, ny = -(h(x, y + 1) - h(x, y - 1)) * 0.5 * k, nl = Math.hypot(nx, ny, 1);
  return Math.max(0, (nx * L3[0] + ny * L3[1] + L3[2]) / nl);
};
const LIT_FLAT = L3[2];
// deterministic picks
const rnd = (seed) => P.rng(seed * 7919 + 13);

// ---------------------------------------------------------------- registry
const REG = [];
const VARS = {};
function add(name, frames, fps) {
  REG.push({ name, frames: Array.isArray(frames) ? frames : [frames], fps });
}
const WEIGHTS = {};
function addV(name, list, fps, weights) {
  list.forEach((f, i) => add(`${name}_${i}`, f, fps));
  VARS[name] = list.length;
  if (!name.endsWith("_edge")) WEIGHTS[name] = weights || list.map((_, i) => (i === 0 ? 4 : i === 1 ? 2 : 1));
}

module.exports = { P, S, T, NF, ROOT, mod, sstep, C, TAU, pn, pfbm, pvor, nb, fill, copy, at, wset, nearestIdx, nudge, stamp, bandI, lit, LIT_FLAT, rnd, REG, VARS, WEIGHTS, add, addV };

if (require.main === module) {
  require("./tiles/ground.js");
  require("./tiles/water.js");
  require("./tiles/vertical.js");
  require("./tiles/building.js");
  require("./tiles/roof.js");
  require("./tiles/pack.js");
}
