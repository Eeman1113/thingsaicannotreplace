// Props atlas A: first half of the station props.
// node tools/gen_props_a.js  ->  assets/props_a.png, assets/props_a.json, assets/preview/props_a_preview.png
"use strict";
const P = require("./pixel.js");
const S = require("./style.js");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const R = (hue, opt = {}) => P.hueRamp(opt.n ?? 6, { hue, shift: 40, sat: 0.55, light: [0.14, 0.7], ...opt });

// ---------------------------------------------------------------- extra ramps
const C = {
  red: R(2, { sat: 0.66, light: [0.18, 0.66] }),
  teal: R(176, { sat: 0.5, light: [0.16, 0.64] }),
  yellow: R(46, { sat: 0.78, light: [0.26, 0.8] }),
  blue: R(214, { sat: 0.55, light: [0.18, 0.68] }),
  purple: R(285, { sat: 0.42, light: [0.16, 0.64] }),
  orange: R(24, { sat: 0.75, light: [0.24, 0.7] }),
  green: R(104, { sat: 0.4, light: [0.16, 0.6] }),
  linen: R(42, { sat: 0.2, light: [0.42, 0.95], shift: 25 }),
  cream: R(42, { sat: 0.4, light: [0.4, 0.9], shift: 25 }),
  wheat: R(42, { sat: 0.72, light: [0.24, 0.72], shift: 25 }),
  straw: R(42, { sat: 0.55, light: [0.24, 0.76], shift: 25 }),
  rope: R(36, { sat: 0.35, light: [0.24, 0.74], shift: 25 }),
  wetClay: R(18, { sat: 0.45, light: [0.18, 0.62] }),
  greenClay: R(32, { sat: 0.32, light: [0.3, 0.76], shift: 25 }),
  terracotta: R(20, { sat: 0.5, light: [0.24, 0.76], shift: 30 }),
  mahogany: R(8, { sat: 0.5, light: [0.1, 0.5] }),
  ebony: R(230, { sat: 0.14, light: [0.07, 0.46], shift: 20 }),
  leather: R(26, { sat: 0.5, light: [0.16, 0.6] }),
  pink: R(352, { sat: 0.5, light: [0.32, 0.86], shift: 25 }),
  grape: R(280, { sat: 0.45, light: [0.12, 0.56] }),
  grapeG: R(70, { sat: 0.52, light: [0.3, 0.76] }),
  cabbage: R(124, { sat: 0.3, light: [0.2, 0.7] }),
  water: S.water,
  sandstone: R(34, { sat: 0.38, light: [0.28, 0.84], shift: 25 }),
  marble: R(215, { sat: 0.08, light: [0.4, 0.96], shift: 20 }),
  ash: R(220, { sat: 0.06, light: [0.1, 0.5], shift: 20 }),
  glass: R(170, { sat: 0.4, light: [0.2, 0.72] }),
  amber: R(36, { sat: 0.8, light: [0.2, 0.66] }),
  gold: S.brass,
};
const FIRE = S.fire;

// ---------------------------------------------------------------- painting core
const cl = (v) => P.clamp(v, 0, 1);
function V(b, x, y, ramp, v) {
  if (v == null) return;
  b.pset(x, y, ramp[P.band(cl(v), ramp.length, x, y, 0.3)]);
}
function K(b, x, y, ramp, k) {
  b.pset(x, y, ramp[Math.max(0, Math.min(ramp.length - 1, k))]);
}
function rectV(b, x0, y0, x1, y1, ramp, f) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const u = (x - x0 + 0.5) / (x1 - x0), v = (y - y0 + 0.5) / (y1 - y0);
      V(b, x, y, ramp, typeof f === "number" ? f : f(x, y, u, v));
    }
}
function rectK(b, x0, y0, x1, y1, ramp, k) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) K(b, x, y, ramp, k);
}
function ellV(b, cx, cy, rx, ry, ramp, f) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      V(b, x, y, ramp, typeof f === "number" ? f : f(x, y, dx, dy));
    }
}
function polyV(b, pts, ramp, f) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of pts) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++)
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
      if (!P.inPoly(x + 0.5, y + 0.5, pts)) continue;
      const u = (x + 0.5 - x0) / (x1 - x0 || 1), v = (y + 0.5 - y0) / (y1 - y0 || 1);
      V(b, x, y, ramp, typeof f === "number" ? f : f(x, y, u, v));
    }
}
// 1px line in a fixed ramp step, pixel perfect-ish (stepping on the major axis)
function lineK(b, x0, y0, x1, y1, ramp, k) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) K(b, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), ramp, k);
}
// thick slanted stick: lit pixel on the left, body to the right
function stick(b, x0, y0, x1, y1, ramp, k, w = 2) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    for (let j = 0; j < w; j++) K(b, x + j, y, ramp, j === 0 ? k + 1 : j === w - 1 && w > 2 ? k - 1 : k);
  }
}
// upright post, cylinder-ish steps by column
function post(b, x, y0, y1, w, ramp, k = 3) {
  for (let y = y0; y < y1; y++)
    for (let j = 0; j < w; j++) K(b, x + j, y, ramp, j === 0 ? k + 1 : j === w - 1 && w > 1 ? k - 1 : k);
}

// lighting helpers (light from top-left, front-facing)
const LX = -0.55, LY = -0.65, LZ = 0.52;
const cylL = (dx) => {
  const nz = Math.sqrt(Math.max(0, 1 - dx * dx));
  return P.clamp((LX * dx + LZ * nz) / 0.757);
};
const sphL = (dx, dy) => {
  const nz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
  return P.clamp(LX * dx + LY * dy + LZ * nz);
};

// textures: value functions (x,y,u,v) -> value
const T = {
  planksH(y0, pitch, base, seed = 1, grain = 0.06) {
    return (x, y, u) => {
      const a = y - y0, p = Math.floor(a / pitch), r = a - p * pitch;
      const joint = (x + Math.floor(P.hash(p, seed, 9) * 23)) % 19 === 0;
      if (r === pitch - 1 || joint) return base - 0.2;
      return base + (P.hash(p, seed, 3) - 0.5) * 0.1 + (P.fbm(x * 0.15, a * 0.8 + p * 3, 2, seed) - 0.5) * grain + (0.5 - u) * 0.12 + (r === 0 ? 0.05 : 0);
    };
  },
  planksV(x0, pitch, base, seed = 1, grain = 0.06) {
    return (x, y, u, v) => {
      const a = x - x0, p = Math.floor(a / pitch), r = a - p * pitch;
      if (r === pitch - 1) return base - 0.2;
      return base + (P.hash(p, seed, 3) - 0.5) * 0.1 + (P.fbm(a * 0.8 + p * 3, y * 0.15, 2, seed) - 0.5) * grain + (r === 0 ? 0.06 : 0) - v * 0.1 + (0.5 - u) * 0.08;
    };
  },
  blocks(x0, y0, bw, bh, base, seed = 1, mortar = -0.24) {
    return (x, y, u) => {
      const ry = y - y0, row = Math.floor(ry / bh), off = (row & 1) * Math.floor(bw / 2);
      const rx = x - x0 + off + 64, col = Math.floor(rx / bw), ix = rx - col * bw, iy = ry - row * bh;
      if (iy === bh - 1 || ix === bw - 1) return base + mortar;
      const tone = (P.hash(col, row, seed) - 0.5) * 0.14;
      const bev = iy === 0 || ix === 0 ? 0.07 : iy === bh - 2 ? -0.04 : 0;
      return base + tone + bev + (0.5 - u) * 0.1;
    };
  },
  shingles(x0, y0, pitch, sw, base, seed = 1) {
    return (x, y, u, v) => {
      const ry = y - y0, row = Math.floor(ry / pitch), iy = ry - row * pitch;
      const rx = x - x0 + (row & 1) * Math.floor(sw / 2) + 64, ix = rx % sw;
      if (iy === 0) return base - 0.24;
      if (ix === sw - 1 && iy < pitch - 1) return base - 0.16;
      return base + (P.hash(Math.floor(rx / sw), row, seed) - 0.5) * 0.1 + (iy === pitch - 1 ? 0.06 : 0) + (0.5 - u) * 0.1 - v * 0.06;
    };
  },
};

// generic 3/4 box: top face (t rows) above a front face (h rows)
function box(b, x, y, w, t, h, ramp, o = {}) {
  const topV = o.topV ?? 0.78, frV = o.frontV ?? 0.48;
  if (t > 0) rectV(b, x, y, x + w, y + t, ramp, o.top || ((X, Y, u, v) => topV + (0.5 - u) * 0.1 - v * 0.06));
  if (h > 0) rectV(b, x, y + t, x + w, y + t + h, ramp, o.front || ((X, Y, u, v) => frV + (0.5 - u) * 0.14 - v * 0.12));
}
// vertical cylinder: top ellipse at (cx, yt), body h px tall below
function cyl(b, cx, yt, rx, ry, h, ramp, o = {}) {
  const bodyF = o.body || ((x, y, dx) => 0.22 + 0.62 * cylL(dx));
  for (let y = Math.floor(yt); y <= Math.ceil(yt + h + ry + 1); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx;
      if (Math.abs(dx) > 1) continue;
      const yb = yt + h + ry * Math.sqrt(1 - dx * dx);
      if (y + 0.5 > yb) continue;
      V(b, x, y, ramp, bodyF(x, y, dx, (y - yt) / (h + ry)));
    }
  if (o.top !== false) ellV(b, cx, yt, rx, ry, o.topRamp || ramp, o.top || ((x, y, dx, dy) => (o.topV ?? 0.8) - dx * 0.08 - dy * 0.06));
}

// ---------------------------------------------------------------- outline
const darkCache = new Map();
function darkOf(c) {
  let d = darkCache.get(c);
  if (d) return d;
  const [h, s, l] = P.toHsl(c);
  let hh = h;
  if (s > 0.05) {
    const dd = ((240 - h + 540) % 360) - 180;
    hh = h + Math.sign(dd) * Math.min(Math.abs(dd), 25);
  }
  d = P.col(P.hsl(hh, Math.min(1, s * 0.85 + 0.1), P.clamp(l * 0.4, 0.06, 0.21)));
  darkCache.set(c, d);
  return d;
}
const lumOf = (c) => {
  const [r, g, b] = P.unpack(c);
  return r * 0.3 + g * 0.59 + b * 0.11;
};
function outlineIn(b) {
  const W = b.w, H = b.h, src = b.px.slice();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (src[i] >>> 24) continue;
      let best = 0, bl = 1e9;
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const c = src[ny * W + nx];
        if (c >>> 24 && lumOf(c) < bl) (bl = lumOf(c)), (best = c);
      }
      if (best) b.px[i] = darkOf(best);
    }
}
// draw a part on its own layer, outline it, composite (internal outlines keep parts crisp)
function part(b, fn, o = {}) {
  const t = new P.Buf(b.w, b.h);
  t.ox = b.ox;
  t.oy = b.oy;
  fn(t);
  const orig = t.px.slice();
  if (!o.noOutline) outlineIn(t);
  for (let i = 0; i < t.px.length; i++) {
    if (orig[i] >>> 24) b.px[i] = t.px[i];
    else if (t.px[i] >>> 24 && (!o.ext || !(b.px[i] >>> 24))) b.px[i] = t.px[i];
  }
}

// ---------------------------------------------------------------- effects
// small seamless flame (loop over T frames)
function flame(b, cx, ground, H, W, t, T, o = {}) {
  const rough = o.rough ?? 1.2, seed = o.seed ?? 3, clip = o.clip;
  for (let y = Math.floor(ground - H * 1.3); y <= ground; y++) {
    const h = (ground - y) / H;
    const pw = Math.pow(Math.max(0, 1 - h * 0.85), 0.9) * Math.sqrt(P.clamp((h + 0.1) / 0.2));
    if (pw <= 0) continue;
    const sway = Math.sin((t / T) * Math.PI * 2 + h * 2.5) * h * h * (o.sway ?? 1.6);
    const hw = Math.max(0.6, W * pw);
    for (let x = Math.floor(cx - W * 1.6 - 3); x <= Math.ceil(cx + W * 1.6 + 3); x++) {
      if (clip && !clip(x, y)) continue;
      const dx = (x + 0.5 - cx - sway) / hw;
      const n = P.loopNoise(x * 0.32, y * 0.2, t, T, -0.55, 3, seed);
      const v = 1 - h * 1.05 - dx * dx * 0.75 + (n - 0.5) * rough * (0.3 + h);
      if (v <= 0.05) continue;
      b.pset(x, y, FIRE[P.ditherIndex(P.clamp(v * 1.05), FIRE.length, x, y, 0.35)]);
    }
  }
}
// glowing coal bed inside a mask
function coals(b, mask, x0, y0, x1, y1, t, T, o = {}) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (mask && !mask(x, y)) continue;
      const vo = P.voronoi(x / 2.3, y / 1.6, o.seed ?? 5);
      if (vo.edge < 0.14) {
        K(b, x, y, C.ash, 1);
        continue;
      }
      const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
      const n = P.loopNoise(x * 0.4, y * 0.6, t, T, 0.35, 2, o.seed ?? 5);
      const heat = 0.15 + vo.r * 0.25 + (n - 0.5) * 0.7 + (1 - d) * (o.core ?? 0.45);
      if (heat < 0.12) K(b, x, y, C.ash, 2);
      else b.pset(x, y, FIRE[P.band(P.clamp(heat), FIRE.length - 1, x, y, 0.4)]);
    }
}

// ---------------------------------------------------------------- registry
const SPR = [];
const ALIAS = {};
function def(name, o) {
  SPR.push({ name, frames: 1, ...o });
}
function variants(base, list, mk) {
  list.forEach((arg, i) => def(`${base}_${i}`, mk(arg, i)));
  ALIAS[base] = `${base}_0`;
}

// ================================================================ PROPS
// ---------------- forge
def("forge", {
  w: 48, h: 40, ax: 22, ay: 38, foot: [3, 1], frames: 4, fps: 6, fx: "sparks",
  light: { x: 19, y: 22, color: "#ff8a3c", r: 4 },
  draw(b, f) {
    // chimney + hood (behind)
    part(b, (t) => {
      rectV(t, 14, 1, 25, 11, S.brick, T.blocks(14, 1, 4, 3, 0.5, 3, -0.2));
      rectV(t, 13, 0, 26, 2, S.stone, (x, y, u) => 0.7 + (0.5 - u) * 0.2);
      polyV(t, [[13, 10], [26, 10], [31, 19], [8, 19]], S.brick, (x, y, u, v) => T.blocks(8, 10, 4, 3, 0.52, 4, -0.2)(x, y, u) - v * 0.12);
      rectV(t, 8, 18, 31, 19, S.stone, 0.6);
    });
    // hearth block
    part(b, (t) => {
      box(t, 3, 19, 32, 6, 13, S.stone, { top: (x, y, u) => 0.82 + (0.5 - u) * 0.1, front: T.blocks(3, 25, 7, 4, 0.5, 7) });
      // ash pit arch
      ellV(t, 19, 33, 4.5, 4, C.ash, (x, y, dx, dy) => (y >= 33 ? null : 0.1));
      rectV(t, 15, 33, 24, 38, C.ash, 0.1);
    });
    coals(b, (x, y) => !(x < 7 && y < 21) && !(x > 30 && y < 21) && !(x < 7 && y > 23) && !(x > 30 && y > 23), 6, 20, 32, 25, f, 4);
    // embers glowing in the ash pit
    for (let x = 16; x < 23; x++) {
      const n = P.loopNoise(x * 0.5, 0, f, 4, 0.3, 2, 9);
      b.pset(x, 37, FIRE[n > 0.55 ? 2 : 1]);
      if (n > 0.6) b.pset(x, 36, FIRE[1]);
    }
    // tongs leaning on the hearth
    lineK(b, 5, 26, 2, 37, S.iron, 2);
    lineK(b, 6, 26, 4, 37, S.iron, 3);
    // stump + anvil
    part(b, (t) => {
      cyl(t, 40, 30, 5, 2, 8, S.wood, { topRamp: S.woodLight, top: (x, y, dx, dy) => (Math.hypot(dx, dy) > 0.6 ? 0.55 : 0.75) });
    });
    part(b, (t) => {
      box(t, 35, 22, 9, 1, 2, S.iron, { topV: 0.9, frontV: 0.6 });
      polyV(t, [[44, 22], [47, 23], [44, 25]], S.iron, 0.55);
      rectV(t, 38, 25, 42, 27, S.iron, 0.35);
      box(t, 36, 27, 8, 1, 2, S.iron, { topV: 0.6, frontV: 0.35 });
    });
    // hammer on the anvil
    lineK(b, 36, 20, 40, 21, S.woodLight, 3);
    rectK(b, 40, 19, 42, 22, S.iron, 3);
  },
});

// ---------------- kiln
def("kiln", {
  w: 52, h: 46, ax: 21, ay: 44, foot: [3, 2], frames: 4, fps: 8, fx: "smoke",
  light: { x: 21, y: 39, color: "#ff8a3c", r: 4 },
  draw(b, f) {
    const cx = 21;
    part(b, (t) => cyl(t, cx, 3, 3.5, 1.4, 6, S.brick, { topRamp: C.ash, top: 0.1 }));
    part(b, (t) => {
      const brick = T.blocks(0, 0, 5, 3, 0, 11, -0.18);
      for (let y = 5; y <= 44; y++)
        for (let x = 3; x <= 40; x++) {
          const dx = (x + 0.5 - cx) / 17.5;
          let lit;
          if (y >= 26) {
            if (Math.abs(dx) > 1) continue;
            lit = cylL(dx) * 0.9;
          } else {
            const dy = (y + 0.5 - 26) / 20.5;
            if (dx * dx + dy * dy > 1) continue;
            lit = sphL(dx, dy);
          }
          const base = y >= 41 ? T.blocks(0, 41, 7, 4, 0, 2)(x, y, 0.5) : brick(x, y, 0.5);
          V(t, x, y, S.brick, 0.2 + lit * 0.62 + base);
        }
    });
    // firebox arch with stone surround
    const inArch = (x, y, r) => (y >= 37 ? Math.abs(x + 0.5 - cx) <= r : Math.hypot(x + 0.5 - cx, y + 0.5 - 37) <= r);
    part(b, (t) => {
      for (let y = 28; y <= 44; y++)
        for (let x = cx - 10; x <= cx + 10; x++) {
          if (!inArch(x, y, 8.5) || inArch(x, y, 6)) continue;
          const a = Math.atan2(y + 0.5 - 37, x + 0.5 - cx), seg = Math.floor((a + Math.PI) / (Math.PI / 6));
          V(t, x, y, S.stone, 0.62 + (P.hash(seg, 1, 4) - 0.5) * 0.15 - (x - cx) * 0.015 + ((seg & 1) && Math.abs(a % (Math.PI / 6)) < 0.08 ? -0.2 : 0));
        }
    });
    for (let y = 30; y <= 44; y++) for (let x = cx - 6; x <= cx + 6; x++) if (inArch(x, y, 6)) K(b, x, y, C.ash, y > 41 ? 1 : 0);
    flame(b, cx, 44, 9, 4.5, f, 4, { clip: (x, y) => inArch(x, y, 5.9), seed: 4 });
    coals(b, (x, y) => inArch(x, y, 5.5), cx - 6, 42, cx + 7, 45, f, 4, { core: 0.2 });
    // firewood stack (log ends)
    part(b, (t) => {
      const logs = [[42, 41], [47, 41], [44.5, 37.5], [49, 37.5]];
      for (const [x, y] of logs) {
        ellV(t, x, y, 2.6, 2.6, S.woodLight, (X, Y, dx, dy) => (Math.hypot(dx, dy) > 0.72 ? 0.3 : Math.hypot(dx, dy) > 0.38 ? 0.62 - dx * 0.1 : 0.8));
      }
    });
  },
});

// ---------------- brick yard
def("brick_yard", {
  w: 54, h: 34, ax: 27, ay: 32, foot: [3, 2],
  draw(b) {
    // a stack of bricks drawn brick by brick: top face rows, then staggered courses with clear joints.
    // open: a drying "hack" (green bricks with air gaps between them) instead of a tight fired stack
    const stack = (t, x, y, w, rows, ramp, open) => {
      const L = open ? 6 : 5;
      for (let j = 0; j < 4; j++) for (let i = 0; i < w; i++) {
        const X = x + i, gap = (i + (j >> 1) * 3) % L === L - 1;
        K(t, X, y + j, ramp, gap ? (open ? 1 : 2) : j === 0 ? 5 : 4);
      }
      for (let r = 0; r < rows; r++) for (let iy = 0; iy < 3; iy++) for (let i = 0; i < w; i++) {
        const X = x + i, Y = y + 4 + r * 3 + iy, ix = (i + (r & 1) * 3) % L;
        if (iy === 2) { K(t, X, Y, ramp, open ? 0 : 1); continue; }
        if (ix === L - 1) { K(t, X, Y, ramp, open ? 0 : 1); continue; }
        const shade = i > w - 3 ? -1 : 0, bottom = r === rows - 1 ? -1 : 0;
        K(t, X, Y, ramp, (ix === 0 ? 4 : iy === 0 ? 3 : 2) + shade + bottom + (P.hash(X - ix, r, 7) > 0.8 ? -1 : 0));
      }
    };
    part(b, (t) => stack(t, 2, 8, 23, 6, C.greenClay, true));
    part(b, (t) => stack(t, 20, 16, 15, 4, S.brick, false));
    // moulding table with a sanded wooden mould and a freshly struck brick
    part(b, (t) => {
      post(t, 37, 22, 31, 2, S.wood, 2);
      post(t, 49, 22, 31, 2, S.wood, 2);
      box(t, 35, 18, 17, 3, 2, S.wood, { top: T.planksH(18, 3, 0.75, 4) });
    });
    part(b, (t) => {
      // mould: a two-cell frame of dark wood filled with clay
      rectK(t, 37, 15, 46, 19, S.wood, 2);
      rectK(t, 38, 16, 41, 18, C.wetClay, 4);
      rectK(t, 42, 16, 45, 18, C.wetClay, 3);
      K(t, 38, 16, C.wetClay, 5); K(t, 42, 16, C.wetClay, 4);
      // strike stick
      lineK(t, 46, 15, 51, 13, S.woodLight, 3);
    });
    // sand tray
    part(b, (t) => { rectK(t, 47, 17, 52, 19, C.sandstone, 4); rectK(t, 47, 17, 52, 18, C.sandstone, 5); });
    // green bricks laid out to dry in a row on the sanded ground
    for (let k = 0; k < 4; k++) part(b, (t) => {
      const x = 35 + k * 5;
      rectK(t, x, 28, x + 4, 29, C.greenClay, 5);
      rectK(t, x, 29, x + 4, 31, C.greenClay, 3);
      K(t, x, 29, C.greenClay, 4); K(t, x + 3, 30, C.greenClay, 2);
    });
  },
});

// ---------------- pottery wheel
def("pottery_wheel", {
  w: 32, h: 26, ax: 14, ay: 24, foot: [1, 1], frames: 4, fps: 10,
  draw(b, f) {
    part(b, (t) => {
      post(t, 4, 18, 24, 2, S.wood, 2);
      post(t, 20, 18, 24, 2, S.wood, 2);
      rectK(t, 6, 21, 20, 22, S.wood, 1);
      box(t, 3, 12, 20, 4, 3, S.wood, { top: T.planksH(12, 2, 0.72, 2, 0) });
    });
    const cx = 13;
    part(b, (t) => {
      ellV(t, cx, 14, 6.5, 2, S.iron, (x, y, dx, dy) => (dy > 0.4 ? 0.35 : 0.65 - dx * 0.15));
      ellV(t, cx, 13.4, 6, 1.6, S.stone, (x, y, dx) => 0.72 - dx * 0.12);
    });
    // spin notch on the wheel head
    const a = (f / 4) * Math.PI * 2;
    if (Math.sin(a) > -0.3) b.pset(Math.round(cx + Math.cos(a) * 5), 14, S.iron[1]);
    // pot on the wheel
    // round-bellied pot: narrow foot, belly at y=9, neck at y=5, flared lip
    const hw = (y) => (y > 13 || y < 3 ? 0 : y <= 4 ? 2.9 : y <= 6 ? 2.1 + (y - 5) * 0.6 : 4.6 * Math.sqrt(Math.max(0, 1 - ((y - 9.5) / 5.2) ** 2)) + 0.3);
    part(b, (t) => {
      for (let y = 3; y <= 13; y++) {
        const w = hw(y);
        for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
          const dx = (x + 0.5 - cx) / w;
          if (Math.abs(dx) > 1) continue;
          let v = 0.22 + 0.68 * cylL(dx);
          if (y === 3) v = 0.75 - dx * 0.2;
          V(t, x, y, C.wetClay, v);
        }
      }
    });
    // throwing ribs that turn with the wheel (3 ribs, 120 deg symmetry, 30 deg per frame)
    for (let k = 0; k < 3; k++) {
      const ph = (k / 3) * Math.PI * 2 + (f / 4) * (Math.PI * 2 / 3);
      if (Math.cos(ph) < 0.15) continue;
      for (let y = 5; y <= 12; y++) {
        const x = Math.round(cx + hw(y) * 0.92 * Math.sin(ph) - 0.5);
        b.pset(x, y, C.wetClay[1]);
      }
    }
    // water bucket
    part(b, (t) => {
      cyl(t, 27, 18, 3.5, 1.4, 5, S.woodLight, { topRamp: C.water, top: 0.45, body: (x, y, dx, v) => 0.25 + 0.6 * cylL(dx) + (y === 19 || y === 23 ? -0.25 : 0) });
    });
  },
});

// ---------------- loom
variants("loom", [
  [C.red, C.yellow],
  [C.teal, C.linen],
  [C.purple, C.orange],
], ([ca, cb]) => ({
  w: 40, h: 38, ax: 20, ay: 36, foot: [2, 1], frames: 6, fps: 6,
  draw(b, f) {
    // back frame
    part(b, (t) => {
      post(t, 3, 4, 34, 3, S.wood, 3);
      post(t, 34, 4, 34, 3, S.wood, 3);
      box(t, 1, 3, 38, 1, 3, S.wood, { topV: 0.85, frontV: 0.55 });
      box(t, 2, 30, 36, 1, 2, S.wood, { topV: 0.7, frontV: 0.4 });
      box(t, 0, 33, 8, 1, 3, S.wood, { topV: 0.7, frontV: 0.45 });
      box(t, 32, 33, 8, 1, 3, S.wood, { topV: 0.7, frontV: 0.45 });
    });
    // shuttle path: left->right on frames 0..2, back on 3..5; the shed flips at each end
    const xs = [6, 14, 22, 28, 20, 12], pass = f < 3 ? 0 : 1;
    const beat = f === 0 || f === 3; // beater pressed against the fell right after the shed flips
    // warp threads: alternate threads lifted (lit, upper) or lowered (shaded) to open the shed
    for (let x = 7; x <= 33; x += 2) {
      const up = ((x >> 1) + pass) & 1;
      for (let y = 6; y < 15; y++) {
        if (y >= 11 && y <= 13) { if (up ? y === 13 : y === 11) continue; }
        K(b, x, y, C.linen, y < 10 ? 4 : up ? 4 : 2);
      }
    }
    // heddle frame (rises with the lifted set) and beater/reed bar (swings toward the cloth on the beat)
    part(b, (t) => box(t, 5, 5 + pass, 31, 0, 1, S.woodLight, { frontV: 0.66 }));
    part(b, (t) => box(t, 5, beat ? 15 : 14, 31, 0, 1, S.wood, { frontV: 0.5 }));
    // woven cloth with weft stripes; grows by a row on the beat
    const fell = beat ? 17 : 17;
    part(b, (t) => {
      rectV(t, 6, fell, 35, 23, ca, (x, y, u, v) => {
        const s2 = Math.floor((y - 15) / 2) % 3;
        return s2 === 1 ? null : 0.55 + (0.5 - u) * 0.18 + ((x & 1) ^ (y & 1) ? 0.05 : -0.05);
      });
      rectV(t, 6, fell, 35, 23, cb, (x, y, u) => (Math.floor((y - 15) / 2) % 3 === 1 ? 0.6 + (0.5 - u) * 0.18 : null));
    });
    // cloth beam
    part(b, (t) => box(t, 3, 23, 34, 1, 3, S.wood, { topV: 0.8, frontV: 0.5 }));
    // weft thread trailing back to the selvedge it left from
    const x = xs[f], sx = pass ? 34 : 6;
    lineK(b, sx, 12, pass ? x + 7 : x, 12, cb, 4);
    // boat shuttle: dark pointed hull with a bright bobbin, clearly in front of the warp
    part(b, (t) => {
      polyV(t, [[x, 12], [x + 2, 10], [x + 6, 10], [x + 8, 12], [x + 6, 14], [x + 2, 14]], S.wood, (X, Y) => (Y < 11 ? 0.78 : Y < 13 ? 0.6 : 0.36));
      rectK(t, x + 3, 11, x + 6, 13, cb, 4);
      K(t, x + 3, 11, cb, 5);
    });
  },
}));

// ---------------- spinning wheel
def("spinning_wheel", {
  w: 34, h: 30, ax: 15, ay: 28, foot: [1, 1], frames: 4, fps: 8,
  draw(b, f) {
    // back leg + bench
    part(b, (t) => {
      stick(t, 16, 24, 16, 27, S.wood, 1);
      stick(t, 6, 24, 4, 28, S.wood, 2);
      stick(t, 24, 24, 26, 28, S.wood, 2);
      box(t, 3, 21, 24, 1, 2, S.wood, { topV: 0.8, frontV: 0.48 });
    });
    // uprights
    part(b, (t) => {
      post(t, 7, 12, 21, 2, S.wood, 2);
      post(t, 15, 12, 21, 2, S.wood, 2);
    });
    // wheel
    const cx = 12, cy = 11.5, r = 9, a0 = (f / 4) * (Math.PI / 3);
    part(b, (t) => {
      for (let k = 0; k < 6; k++) {
        const a = a0 + (k * Math.PI) / 3;
        lineK(t, cx + Math.cos(a) * 1.5, cy + Math.sin(a) * 1.5, cx + Math.cos(a) * 7.5, cy + Math.sin(a) * 7.5, S.woodLight, 2);
      }
      for (let y = 0; y < 24; y++)
        for (let x = 0; x < 24; x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
          if (d > r || d < r - 2) continue;
          const lit = -(dx * LX + dy * LY) / d; // outer face toward light -> brighter
          V(t, x, y, S.wood, 0.5 - lit * 0.25 + (d > r - 1 ? 0.06 : -0.06));
        }
      ellV(t, cx, cy, 1.8, 1.8, S.iron, (x, y, dx, dy) => 0.3 + sphL(dx, dy) * 0.6);
    });
    // mother-of-all, bobbin
    part(b, (t) => {
      post(t, 21, 12, 17, 1, S.wood, 2);
      post(t, 27, 12, 17, 1, S.wood, 2);
      box(t, 20, 16, 9, 1, 2, S.wood, { topV: 0.75, frontV: 0.45 });
      rectV(t, 22, 12, 27, 15, C.cream, (x, y, u, v) => 0.75 - v * 0.4);
    });
    // drive band
    lineK(b, 12, 2, 23, 12, C.cream, 4);
    lineK(b, 12, 21, 23, 15, C.cream, 3);
    // distaff with wool
    part(b, (t) => {
      stick(t, 28, 16, 30, 6, S.woodLight, 2, 1);
      P.solid(t, [P.ell(30, 5, 3, 3.5), P.ell(29, 7, 2.5, 2.5)], C.linen, { k: 0.8 });
    });
  },
});

// ---------------- workbench
variants("workbench", [S.wood, S.woodLight], (ramp) => ({
  w: 44, h: 26, ax: 22, ay: 24, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      post(t, 3, 14, 24, 3, ramp, 2);
      post(t, 38, 14, 24, 3, ramp, 2);
      box(t, 3, 18, 38, 1, 2, ramp, { topV: 0.6, frontV: 0.4 });
    });
    // timber on the lower shelf
    part(b, (t) => box(t, 9, 16, 22, 2, 2, S.woodLight, { topV: 0.7, frontV: 0.45 }));
    part(b, (t) => box(t, 1, 7, 42, 6, 3, ramp, { top: T.planksH(7, 3, 0.78, 5), front: (x, y, u) => 0.5 + (0.5 - u) * 0.14 }));
    // vise
    part(b, (t) => {
      box(t, 4, 11, 6, 1, 5, S.iron, { topV: 0.8, frontV: 0.45 });
      lineK(t, 2, 14, 11, 14, S.iron, 4);
    });
    // plane + shavings
    part(b, (t) => {
      box(t, 22, 8, 7, 1, 2, S.woodLight, { topV: 0.85, frontV: 0.55 });
      rectK(t, 25, 7, 27, 8, S.iron, 4);
    });
    for (const [x, y] of [[18, 10], [19, 9], [17, 11], [31, 11], [30, 12]]) K(b, x, y, C.cream, 4);
    // hammer + chisel
    lineK(b, 33, 10, 39, 9, S.woodLight, 3);
    rectK(b, 38, 7, 40, 11, S.iron, 3);
    lineK(b, 12, 9, 16, 9, S.iron, 4);
    lineK(b, 10, 9, 11, 9, C.red, 3);
  },
}));

// ---------------- sawhorse
def("sawhorse", {
  w: 36, h: 22, ax: 18, ay: 20, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      stick(t, 8, 10, 11, 18, S.wood, 1);
      stick(t, 27, 10, 24, 18, S.wood, 1);
    });
    part(b, (t) => box(t, 3, 8, 30, 1, 2, S.wood, { topV: 0.8, frontV: 0.5 }));
    part(b, (t) => {
      stick(t, 6, 10, 3, 20, S.wood, 2);
      stick(t, 29, 10, 32, 20, S.wood, 2);
    });
    // board being sawn
    part(b, (t) => box(t, 9, 5, 25, 2, 2, S.woodLight, { top: T.planksH(5, 9, 0.85, 3, 0), frontV: 0.55 }));
    // saw stuck in the cut
    part(b, (t) => {
      polyV(t, [[24, 1], [30, 0], [27, 8], [25, 8]], S.iron, (x, y, u) => 0.8 - u * 0.25);
      box(t, 29, -1, 4, 1, 3, S.woodLight, { topV: 0.85, frontV: 0.55 });
    });
    // sawdust
    part(b, (t) => P.solid(t, [P.ell(26, 19.5, 4, 1.6)], C.cream, { k: 0.7 }));
  },
});

// ---------------- lathe
def("lathe", {
  w: 46, h: 28, ax: 23, ay: 26, foot: [2, 1], frames: 4, fps: 12,
  draw(b, f) {
    part(b, (t) => {
      post(t, 6, 17, 26, 2, S.wood, 2);
      post(t, 37, 17, 26, 2, S.wood, 2);
      lineK(t, 9, 24, 35, 22, S.wood, 2);
      lineK(t, 9, 25, 35, 23, S.wood, 1);
    });
    part(b, (t) => box(t, 4, 14, 37, 2, 3, S.wood, { top: T.planksH(14, 1, 0.75, 6, 0) }));
    // headstock (left, with drive pulley) and tailstock (right)
    part(b, (t) => {
      box(t, 5, 4, 7, 2, 8, S.wood, { topV: 0.85, frontV: 0.5 });
      ellV(t, 8.5, 3.5, 2.6, 1.4, S.iron, (x, y, dx, dy) => 0.62 - dx * 0.2 - dy * 0.15);
    });
    part(b, (t) => box(t, 34, 6, 6, 2, 6, S.wood, { topV: 0.85, frontV: 0.5 }));
    // drive belt to the treadle below
    lineK(b, 7, 5, 7, 14, C.leather, 1);
    // workpiece: a chair-leg spindle with beads and coves, centred on y = 9
    const cy = 9.5, x0 = 13, x1 = 33;
    const prof = (x) => {
      const u = (x - x0) / (x1 - x0);
      const beads = [0.12, 0.34, 0.5, 0.66, 0.88], cove = Math.min(...beads.map((c) => Math.abs(u - c)));
      return u < 0.06 || u > 0.95 ? 1.4 : cove < 0.045 ? 3.6 : 1.5 + 1.1 * Math.min(1, Math.abs(u - 0.5) * 2.2);
    };
    part(b, (t) => {
      for (let x = x0; x < x1; x++) {
        const r = prof(x + 0.5);
        for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
          const dy = (y + 0.5 - cy) / r;
          if (Math.abs(dy) > 1) continue;
          let v = 0.28 + 0.62 * P.clamp(-dy * 0.55 + Math.sqrt(1 - dy * dy) * 0.6);
          // spinning grain: short streaks that slide along the turn each frame
          const u2 = (x + 0.5 - x0) / (x1 - x0), cv = Math.min(...[0.12, 0.34, 0.5, 0.66, 0.88].map((c) => Math.abs(u2 - c)));
          if (cv > 0.045 && cv < 0.075) v -= 0.22; // fillet shadow beside each bead
          if (dy < -0.4 && dy > -0.8 && ((x + f) & 3) === 0) v += 0.18; // glint ticking round with the spin
          V(t, x, y, C.sandstone, v);
        }
      }
    });
    // centres
    K(b, x0 - 1, 9, S.iron, 4); K(b, x1, 9, S.iron, 4);
    // tool rest + gouge touching the work
    part(b, (t) => { lineK(t, 15, 14, 31, 14, S.iron, 3); lineK(t, 23, 13, 27, 17, S.iron, 4); lineK(t, 27, 17, 29, 19, S.wood, 3); });
    // shavings curling off the cut (move each frame)
    const sh = [[22, 12], [21, 11], [20, 12], [21, 13]];
    K(b, sh[f][0], sh[f][1] - 1, C.cream, 5);
    K(b, sh[(f + 2) % 4][0] - 2, sh[(f + 2) % 4][1] - 2, C.cream, 4);
    for (const [x, y] of [[18, 19], [21, 20], [25, 19], [16, 20]]) K(b, x, y, C.cream, 4);
    part(b, (t) => P.solid(t, [P.ell(22, 25, 6, 1.4)], C.cream, { k: 0.7 }));
  },
});

// ---------------- easel
const paintings = [
  (b, x0, y0) => {
    // hills under a blue sky with a sun
    rectV(b, x0, y0, x0 + 14, y0 + 17, C.blue, (x, y) => 0.75 - (y - y0) * 0.012);
    ellV(b, x0 + 10, y0 + 4, 2, 2, C.yellow, 0.9);
    for (let x = x0; x < x0 + 14; x++) {
      const h1 = y0 + 10 + Math.round(Math.sin((x - x0) * 0.5) * 1.5), h2 = y0 + 13 + Math.round(Math.sin((x - x0) * 0.4 + 2));
      for (let y = h1; y < y0 + 17; y++) K(b, x, y, S.grass, y >= h2 ? 4 : 3);
    }
  },
  (b, x0, y0) => {
    // sea with a red sail
    rectV(b, x0, y0, x0 + 14, y0 + 9, C.yellow, (x, y) => 0.85 - (y - y0) * 0.03);
    rectV(b, x0, y0 + 9, x0 + 14, y0 + 17, C.water, (x, y) => ((x + y * 3) % 7 === 0 ? 0.75 : 0.5 - (y - y0 - 9) * 0.03));
    polyV(b, [[x0 + 6, y0 + 3], [x0 + 6, y0 + 9], [x0 + 10, y0 + 9]], C.red, 0.6);
    rectK(b, x0 + 4, y0 + 9, x0 + 11, y0 + 10, S.wood, 2);
  },
  (b, x0, y0) => {
    // flowers in a vase
    rectV(b, x0, y0, x0 + 14, y0 + 17, C.teal, (x, y, u) => 0.4 + u * 0.15);
    polyV(b, [[x0 + 5, y0 + 11], [x0 + 9, y0 + 11], [x0 + 10, y0 + 16], [x0 + 4, y0 + 16]], C.terracotta, (x, y, u) => 0.7 - u * 0.3);
    for (const [dx, dy, c] of [[4, 4, C.red], [8, 3, C.yellow], [10, 6, C.red], [6, 7, C.yellow], [3, 8, C.purple]]) {
      lineK(b, x0 + 7, y0 + 11, x0 + dx, y0 + dy, S.leaf, 3);
      ellV(b, x0 + dx, y0 + dy, 1.6, 1.6, c, (x, y, ddx, ddy) => 0.6 + sphL(ddx, ddy) * 0.3);
    }
  },
];
variants("easel", paintings, (paint) => ({
  w: 24, h: 38, ax: 12, ay: 36, foot: [1, 1],
  draw(b) {
    part(b, (t) => stick(t, 12, 6, 13, 34, S.wood, 1));
    part(b, (t) => {
      stick(t, 11, 1, 4, 36, S.wood, 2);
      stick(t, 12, 1, 19, 36, S.wood, 2);
    });
    // canvas
    part(b, (t) => {
      rectK(t, 4, 6, 20, 25, C.linen, 4);
      rectK(t, 20, 7, 21, 25, C.linen, 2);
      paint(t, 5, 7);
    });
    // clamp + ledge with paint dabs
    part(b, (t) => {
      box(t, 9, 4, 7, 0, 2, S.wood, { frontV: 0.6 });
      box(t, 3, 25, 19, 1, 2, S.wood, { topV: 0.8, frontV: 0.5 });
    });
    K(b, 6, 25, C.red, 4);
    K(b, 8, 25, C.yellow, 5);
    K(b, 10, 25, C.blue, 4);
  },
}));

// ---------------- desk
def("desk", {
  w: 36, h: 30, ax: 18, ay: 28, foot: [2, 1],
  light: { x: 31, y: 7, color: "#ffd27a", r: 1.5 },
  draw(b) {
    // chair back (behind)
    part(b, (t) => {
      post(t, 12, 4, 13, 2, S.wood, 2);
      post(t, 22, 4, 13, 2, S.wood, 2);
      box(t, 12, 3, 12, 0, 2, S.wood, { frontV: 0.65 });
      for (const x of [15, 17, 19]) post(t, x, 5, 12, 1, S.wood, 2);
    });
    part(b, (t) => {
      // left drawer pedestal, right leg
      box(t, 3, 18, 10, 0, 10, S.wood, {
        front: (x, y, u, v) => ((y - 18) % 5 === 4 ? 0.25 : 0.5 + (0.5 - u) * 0.12 + ((y - 18) % 5 === 0 ? 0.08 : 0)),
      });
      post(t, 30, 18, 28, 3, S.wood, 2);
      rectK(t, 13, 18, 30, 20, S.wood, 0);
      box(t, 2, 12, 32, 6, 2, S.wood, { top: T.planksH(12, 3, 0.78, 8), frontV: 0.5 });
    });
    K(b, 8, 20, C.gold, 5);
    K(b, 8, 25, C.gold, 5);
    // papers, book, inkwell + quill, candle
    part(b, (t) => {
      rectK(t, 5, 12, 12, 16, C.linen, 4);
      rectK(t, 6, 13, 13, 16, C.linen, 5);
      rectK(t, 15, 13, 20, 16, C.linen, 5);
      rectK(t, 20, 13, 25, 16, C.linen, 4);
      rectK(t, 15, 16, 25, 17, C.red, 2);
    }, { ext: true });
    lineK(b, 7, 14, 11, 14, C.linen, 2);
    lineK(b, 16, 14, 19, 14, C.linen, 3);
    lineK(b, 21, 14, 24, 14, C.linen, 2);
    part(b, (t) => {
      rectK(t, 26, 13, 29, 16, C.glass, 1);
      K(t, 26, 13, C.glass, 3);
      lineK(t, 28, 13, 30, 8, C.linen, 5);
    });
    part(b, (t) => {
      rectK(t, 31, 10, 33, 15, C.linen, 5);
      K(t, 32, 10, C.linen, 3);
      rectK(t, 30, 15, 34, 16, C.gold, 3);
    });
    K(b, 31, 9, FIRE, 3);
    K(b, 31, 8, FIRE, 2);
  },
});

// ---------------- lectern
def("lectern", {
  w: 20, h: 30, ax: 10, ay: 28, foot: [1, 1],
  draw(b) {
    part(b, (t) => {
      box(t, 3, 24, 14, 2, 2, S.wood, { topV: 0.75, frontV: 0.45 });
      post(t, 8, 12, 24, 4, S.wood, 3);
    });
    part(b, (t) => {
      polyV(t, [[3, 4], [17, 4], [18, 11], [2, 11]], S.wood, (x, y, u, v) => 0.62 + v * 0.18 + (0.5 - u) * 0.1);
      box(t, 2, 11, 16, 0, 2, S.wood, { frontV: 0.45 });
    });
    // open book with a ribbon
    part(b, (t) => {
      polyV(t, [[4, 5], [10, 6], [10, 11], [4, 10]], C.linen, (x, y, u) => 0.85 - u * 0.15);
      polyV(t, [[10, 6], [16, 5], [16, 10], [10, 11]], C.linen, (x, y, u) => 0.7 + u * 0.1);
    }, { ext: true });
    for (let y = 7; y <= 9; y++) {
      lineK(b, 5, y, 8, y + 0.5, C.linen, 2);
      lineK(b, 12, y + 0.5, 15, y, C.linen, 2);
    }
    lineK(b, 10, 11, 10, 13, C.red, 3);
  },
});

// ---------------- stage
variants("stage", [C.red, C.blue, C.purple], (cur) => ({
  w: 66, h: 42, ax: 33, ay: 40, foot: [4, 2], fx: "notes",
  draw(b) {
    part(b, (t) => {
      post(t, 3, 2, 24, 3, S.wood, 3);
      post(t, 60, 2, 24, 3, S.wood, 3);
      box(t, 2, 1, 62, 1, 2, S.wood, { topV: 0.85, frontV: 0.5 });
    });
    // backdrop curtain with folds; drawn open at the middle (gathered to the sides)
    part(b, (t) => {
      rectV(t, 6, 4, 60, 23, cur, (x, y, u, v) => {
        const fold = Math.sin((x - 6) * ((Math.PI * 2) / 5));
        return 0.48 + fold * 0.2 + (0.5 - u) * 0.12 - v * 0.08;
      });
      // valance with gold fringe
      for (let x = 6; x < 60; x++) {
        const sc = 6 + Math.round(1.6 * Math.sin(((x - 6) / 9) * Math.PI) ** 2);
        for (let y = 4; y <= sc; y++) V(t, x, y, cur, 0.62 + (0.5 - (x - 6) / 54) * 0.1 - (y - 4) * 0.05);
        K(t, x, sc + 1, C.gold, (x & 1) ? 4 : 3);
      }
    });
    // platform
    part(b, (t) => box(t, 1, 22, 64, 12, 6, S.woodLight, {
      top: T.planksH(22, 3, 0.72, 12, 0.05),
      front: T.planksV(1, 4, 0.42, 13, 0),
    }));
    // skirt trim
    for (let x = 2; x < 64; x++) K(b, x, 35, (x >> 2) & 1 ? cur : C.gold, (x >> 2) & 1 ? 3 : 4);
    // lanterns at the front corners
    for (const x of [4, 59]) {
      part(b, (t) => {
        rectK(t, x, 25, x + 3, 30, C.gold, 2);
        rectK(t, x + 1, 26, x + 2, 29, C.yellow, 5);
      });
    }
  },
  light: { x: 33, y: 28, color: "#ffd27a", r: 3 },
}));

// ---------------- music stand
def("music_stand", {
  w: 16, h: 26, ax: 8, ay: 24, foot: [1, 1], fx: "notes",
  draw(b) {
    part(b, (t) => {
      lineK(t, 8, 20, 3, 24, S.iron, 2);
      lineK(t, 8, 20, 13, 24, S.iron, 2);
      lineK(t, 8, 20, 8, 23, S.iron, 1);
      post(t, 7, 10, 21, 2, S.iron, 3);
    });
    part(b, (t) => {
      polyV(t, [[1, 3], [15, 3], [14, 11], [2, 11]], S.iron, (x, y, u, v) => 0.5 + v * 0.2);
      rectK(t, 2, 11, 14, 12, S.iron, 4);
      rectK(t, 3, 4, 13, 11, C.linen, 5);
    });
    for (const y of [5, 7, 9]) lineK(b, 3, y, 12, y, C.linen, 3);
    for (const [x, y] of [[4, 5], [6, 6], [8, 4], [10, 7], [5, 8], [9, 9], [11, 9]]) K(b, x, y, S.iron, 0);
  },
});

// ---------------- piano
variants("piano", [C.mahogany, C.ebony], (wood) => ({
  w: 42, h: 36, ax: 21, ay: 34, foot: [2, 1], fx: "notes",
  draw(b) {
    part(b, (t) => {
      box(t, 3, 3, 36, 4, 14, wood, {
        topV: 0.82,
        front: (x, y, u, v) => {
          const inPanel = (x >= 6 && x <= 18) || (x >= 23 && x <= 35);
          const edge = (x === 6 || x === 23 || y === 9) && inPanel;
          return 0.52 + (0.5 - u) * 0.14 + (inPanel && y >= 9 && y <= 15 ? -0.08 : 0) + (edge ? -0.12 : 0);
        },
      });
      // lower body + cheeks
      rectV(t, 5, 21, 37, 34, wood, (x, y, u, v) => 0.36 + (0.5 - u) * 0.1 - v * 0.06);
      post(t, 3, 21, 34, 3, wood, 3);
      post(t, 36, 21, 34, 3, wood, 3);
    });
    // keyboard
    part(b, (t) => {
      rectV(t, 2, 17, 40, 21, C.linen, (x, y) => ((x - 2) % 3 === 2 ? 0.55 : 0.92 - (y - 17) * 0.05));
      for (let x = 3; x < 39; x += 3) {
        const o = Math.floor((x - 3) / 3) % 7;
        if (o === 2 || o === 6) continue;
        rectK(t, x + 1, 17, x + 3, 19, S.iron, 1);
      }
      box(t, 2, 21, 38, 0, 2, wood, { frontV: 0.55 });
    });
    // sheet music + sconces
    part(b, (t) => {
      rectK(t, 15, 9, 27, 15, C.linen, 5);
      rectK(t, 14, 15, 28, 16, wood, 4);
    });
    for (const y of [11, 13]) lineK(b, 16, y, 26, y, C.linen, 3);
    for (const x of [6, 35]) {
      K(b, x, 11, C.gold, 4);
      K(b, x, 10, C.linen, 5);
      K(b, x, 9, C.linen, 5);
    }
    // pedals
    for (const x of [18, 21, 24]) K(b, x, 32, C.gold, 4);
    // books on top
    part(b, (t) => {
      box(t, 28, 1, 6, 1, 2, C.teal, { topV: 0.8, frontV: 0.5 });
      box(t, 29, -1, 5, 1, 1, C.red, { topV: 0.8, frontV: 0.5 });
    });
  },
}));

// ---------------- drums
variants("drums", [C.red, C.teal], (paint) => ({
  w: 38, h: 28, ax: 19, ay: 26, foot: [2, 1], fx: "notes",
  draw(b) {
    // djembe (left)
    part(b, (t) => {
      const cx = 7, prof = (y) => (y < 14 ? 0 : y < 20 ? 4.6 - (y - 14) * 0.45 : y < 22 ? 2 : 2 + (y - 21) * 0.6);
      for (let y = 14; y <= 25; y++) {
        const w = prof(y);
        for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
          const dx = (x + 0.5 - cx) / w;
          if (Math.abs(dx) > 1) continue;
          V(t, x, y, S.wood, 0.25 + 0.62 * cylL(dx) + (y === 19 ? -0.2 : 0));
        }
      }
      ellV(t, cx, 13.5, 5, 2, C.cream, (x, y, dx, dy) => 0.75 - dx * 0.1);
    });
    // big drum (centre)
    part(b, (t) => {
      cyl(t, 19, 9, 8.5, 3, 13, paint, {
        topRamp: C.cream,
        top: (x, y, dx, dy) => 0.8 - dx * 0.08 - dy * 0.06,
        body: (x, y, dx, v) => {
          const yy = y - 9;
          if (yy <= 2 || y >= 22 + Math.round(3 * Math.sqrt(1 - dx * dx)) - 1) return 0.35 + 0.5 * cylL(dx); // hoops
          return 0.2 + 0.62 * cylL(dx);
        },
      });
    });
    // lacing zigzag
    for (let x = 12; x <= 26; x++) {
      const ph = ((x - 12) % 6) / 6, yy = 13 + Math.round(Math.abs(ph - 0.5) * 2 * 6);
      if (x > 11 && x < 27) K(b, x, yy, C.cream, 3);
    }
    // bongos (right)
    part(b, (t) => {
      cyl(t, 31, 15, 4.5, 1.8, 8, S.woodLight, { topRamp: C.cream, top: (x, y, dx) => 0.78 - dx * 0.1 });
    });
    // sticks resting on the big drum skin
    lineK(b, 14, 8, 23, 6, S.woodLight, 4);
    lineK(b, 15, 10, 24, 9, S.woodLight, 3);
  },
}));

// ---------------- bread oven
def("bread_oven", {
  w: 46, h: 40, ax: 23, ay: 38, foot: [3, 2], frames: 4, fps: 6, fx: "smoke",
  light: { x: 23, y: 20, color: "#ff9a3c", r: 3.5 },
  draw(b, f) {
    part(b, (t) => cyl(t, 31, 3, 2.5, 1, 7, S.brick, { topRamp: C.ash, top: 0.1 }));
    part(b, (t) => {
      box(t, 2, 22, 42, 5, 11, S.stone, { top: (x, y, u) => 0.78 + (0.5 - u) * 0.1, front: T.blocks(2, 27, 7, 4, 0.5, 21) });
    });
    // wood niche in the base with log ends
    part(b, (t) => {
      ellV(t, 23, 32, 6, 3.5, C.ash, (x, y) => (y > 32 ? null : 0.1));
      rectK(t, 17, 32, 29, 38, C.ash, 0);
    });
    for (const [x, y] of [[19.5, 36], [23, 36], [26.5, 36], [21, 33], [25, 33]]) ellV(b, x, y, 1.7, 1.7, S.woodLight, (X, Y, dx, dy) => (Math.hypot(dx, dy) > 0.6 ? 0.35 : 0.75));
    // dome
    const cx = 23;
    part(b, (t) => {
      for (let y = 4; y <= 24; y++)
        for (let x = 5; x <= 41; x++) {
          const dx = (x + 0.5 - cx) / 17.5, dy = (y + 0.5 - 24) / 19.5;
          if (dx * dx + dy * dy > 1) continue;
          const crack = (P.fbm(x * 0.2, y * 0.2, 2, 31) > 0.7 ? -0.08 : 0);
          V(t, x, y, C.terracotta, 0.18 + sphL(dx, dy * 0.9) * 0.72 + crack);
        }
    });
    // mouth: brick arch ring + glowing inside
    const inM = (x, y, r) => (y >= 18 ? Math.abs(x + 0.5 - cx) <= r && y <= 24 : Math.hypot(x + 0.5 - cx, y + 0.5 - 18) <= r);
    part(b, (t) => {
      for (let y = 10; y <= 24; y++)
        for (let x = cx - 9; x <= cx + 9; x++) {
          if (!inM(x, y, 7.6) || inM(x, y, 5.2)) continue;
          const a = Math.atan2(y + 0.5 - 18, x + 0.5 - cx), seg = Math.floor((a + Math.PI) / (Math.PI / 7));
          V(t, x, y, S.brick, 0.6 + (P.hash(seg, 2, 3) - 0.5) * 0.2 - (x - cx) * 0.015);
        }
    });
    for (let y = 12; y <= 24; y++)
      for (let x = cx - 6; x <= cx + 6; x++) {
        if (!inM(x, y, 5.2)) continue;
        const n = P.loopNoise(x * 0.35, y * 0.3, f, 4, -0.4, 2, 17);
        const heat = (y - 13) / 11 * 0.55 + (n - 0.5) * 0.5;
        b.pset(x, y, heat < 0.12 ? C.ash[0] : FIRE[P.band(P.clamp(heat), 4, x, y, 0.4)]);
      }
    coals(b, (x, y) => inM(x, y, 5), cx - 5, 22, cx + 6, 25, f, 4, { core: 0.3, seed: 8 });
    // loaves cooling on the ledge
    part(b, (t) => {
      P.solid(t, [P.ell(7, 23, 3.5, 2)], C.wheat, { k: 0.6 });
      P.solid(t, [P.ell(11.5, 25, 3.5, 2)], C.wheat, { k: 0.6 });
    });
    K(b, 6, 22, C.wheat, 5);
    K(b, 10, 24, C.wheat, 5);
    // peel leaning on the right
    part(b, (t) => {
      stick(t, 43, 6, 41, 30, S.woodLight, 2, 1);
      polyV(t, [[38, 29], [44, 29], [44, 37], [38, 37]], S.woodLight, (x, y, u) => 0.68 - u * 0.15);
    });
  },
});

// ---------------- cauldron
def("cauldron", {
  w: 28, h: 30, ax: 14, ay: 28, foot: [1, 1], frames: 4, fps: 8, fx: "steam",
  light: { x: 14, y: 24, color: "#ff8a3c", r: 3 },
  draw(b, f) {
    const stone = (t, x, y, rx, ry) => P.solid(t, [P.ell(x, y, rx, ry)], S.stone, { k: 0.6 });
    part(b, (t) => {
      stone(t, 5, 25, 3, 2.2);
      stone(t, 23, 25, 3, 2.2);
    });
    // pot
    part(b, (t) => {
      ellV(t, 14, 16.5, 10, 6.5, S.iron, (x, y, dx, dy) => 0.2 + sphL(dx, dy) * 0.7);
      ellV(t, 14, 10.5, 10, 3, S.iron, (x, y, dx, dy) => 0.7 - dx * 0.15);
      ellV(t, 14, 10.8, 8.2, 2.2, C.orange, (x, y, dx, dy) => 0.5 - dy * 0.12);
      // ears
      rectK(t, 3, 12, 4, 15, S.iron, 2);
      rectK(t, 24, 12, 25, 15, S.iron, 1);
    });
    // bubbles that rise and pop (each lives across the loop)
    const bub = [[10, 10, 0], [16, 11, 1], [13, 10, 2], [18, 10, 3], [9, 11, 2]];
    for (const [x, y, p] of bub) {
      const s = (f + p) % 4;
      if (s === 0) K(b, x, y, C.orange, 4);
      else if (s === 1) (K(b, x, y, C.orange, 5), K(b, x + 1, y, C.orange, 4));
      else if (s === 2) (K(b, x, y - 1, C.orange, 5), K(b, x, y, C.orange, 3));
    }
    // flames licking up around the pot belly (drawn in front, clipped below it)
    flame(b, 14, 28, 9, 6.5, f, 4, { seed: 6, clip: (x, y) => y >= 21 || Math.abs(x - 13.5) > 9 });
    part(b, (t) => {
      stone(t, 14, 27, 3.5, 2);
      stick(t, 6, 27, 11, 26, S.wood, 2);
      stick(t, 17, 26, 22, 27, S.wood, 2);
    });
  },
});

// ---------------- kitchen
def("kitchen", {
  w: 50, h: 38, ax: 25, ay: 36, foot: [3, 1], fx: "steam",
  light: { x: 39, y: 31, color: "#ff8a3c", r: 2.5 },
  draw(b) {
    // tiled backsplash + shelf
    part(b, (t) => {
      rectV(t, 2, 2, 48, 16, C.linen, (x, y, u) => ((x - 2) % 5 === 4 || (y - 2) % 5 === 4 ? 0.45 : 0.72 + (0.5 - u) * 0.1 + (((x - 2) / 5 + (y - 2) / 5) & 1 ? 0.0 : 0.05)));
      for (let x = 2; x < 48; x++) if (((x - 2) % 10) === 2) for (let y = 2; y < 16; y++) if ((y - 2) % 5 === 2) K(t, x, y, C.blue, 3);
    });
    part(b, (t) => box(t, 3, 6, 44, 1, 2, S.wood, { topV: 0.8, frontV: 0.5 }));
    // jars on the shelf
    part(b, (t) => {
      cyl(t, 8, 4, 2, 0.8, 2, C.terracotta, { topV: 0.7 });
      cyl(t, 14, 3, 2, 0.8, 3, C.glass, { topV: 0.7 });
      cyl(t, 20, 4, 2.2, 0.8, 2, C.amber, { topV: 0.8 });
      cyl(t, 38, 3.5, 2.5, 0.8, 2.5, C.terracotta, { topV: 0.7 });
    });
    // hanging ladle + pan
    part(b, (t) => {
      lineK(t, 28, 8, 28, 13, S.iron, 3);
      ellV(t, 28, 14, 1.6, 1.4, S.iron, 0.5);
      lineK(t, 33, 8, 33, 10, S.iron, 3);
      ellV(t, 33, 12.5, 3, 2.6, S.iron, (x, y, dx, dy) => 0.3 + sphL(dx, dy) * 0.5);
    });
    // counter: cupboard + brick stove
    part(b, (t) => {
      box(t, 1, 16, 30, 5, 15, S.wood, {
        top: (x, y, u) => 0.82 + (0.5 - u) * 0.08,
        front: (x, y, u, v) => {
          const door = x === 16 || x === 15 ? -0.25 : 0;
          const edge = (x === 2 || x === 29 || y === 22 || y === 35) ? 0.06 : 0;
          return 0.48 + (0.5 - u) * 0.12 - v * 0.1 + door + edge;
        },
      });
      box(t, 31, 16, 18, 5, 15, S.brick, { top: (x, y, u) => 0.72 + (0.5 - u) * 0.1, front: T.blocks(31, 21, 5, 3, 0.48, 5, -0.18) });
    });
    rectK(b, 1, 16, 31, 17, S.stone, 5);
    K(b, 13, 27, C.gold, 5);
    K(b, 18, 27, C.gold, 5);
    // fire door
    for (let y = 26; y <= 34; y++) for (let x = 35; x <= 43; x++) {
      const inA = y >= 29 ? true : Math.hypot(x + 0.5 - 39.5, y + 0.5 - 29.5) <= 4.5;
      if (!inA) continue;
      const heat = 0.15 + (y - 26) * 0.07 + (P.hash(x, y, 3) - 0.5) * 0.15;
      b.pset(x, y, heat < 0.25 ? C.ash[0] : FIRE[P.band(P.clamp(heat), 4, x, y, 0.4)]);
    }
    // pot on the stove + cutting board with veg
    part(b, (t) => {
      cyl(t, 40, 15, 5, 1.6, 4, S.iron, { topRamp: C.orange, top: 0.5 });
      rectK(t, 34, 14, 35, 16, S.iron, 2);
    });
    part(b, (t) => box(t, 5, 17, 12, 2, 1, S.woodLight, { topV: 0.85, frontV: 0.55 }));
    part(b, (t) => {
      stick(t, 7, 17, 11, 18, C.orange, 3, 1);
      stick(t, 8, 18, 12, 19, C.orange, 3, 1);
      ellV(t, 21, 17.5, 2.6, 2.4, C.cabbage, (x, y, dx, dy) => 0.3 + sphL(dx, dy) * 0.6);
      ellV(t, 27, 18.5, 2.8, 1.4, C.terracotta, (x, y, dx, dy) => (dy < -0.2 ? 0.35 : 0.65 - dx * 0.15));
    });
    K(b, 6, 17, S.leaf, 4);
    K(b, 7, 18, S.leaf, 3);
  },
});

// ---------------- market stall
variants("market_stall", [C.red, C.teal, C.yellow], (awn) => ({
  w: 50, h: 46, ax: 25, ay: 44, foot: [3, 1],
  draw(b) {
    // shaded back wall under the awning + back posts
    part(b, (t) => {
      rectV(t, 5, 13, 45, 30, S.wood, (x, y, u, v) => 0.2 + (x % 4 === 0 ? -0.06 : 0) + v * 0.06);
    });
    // counter
    part(b, (t) => box(t, 3, 28, 44, 6, 10, S.woodLight, { top: T.planksH(28, 3, 0.75, 2), front: T.planksV(3, 4, 0.46, 3) }));
    // cloth banner on the counter front
    part(b, (t) => {
      rectV(t, 18, 34, 32, 40, awn, (x, y, u) => 0.55 + (0.5 - u) * 0.15);
      for (let x = 18; x < 32; x += 2) K(t, x, 40, awn, 3);
    });
    // goods: apples crate, oranges basket, cabbage crate
    part(b, (t) => {
      box(t, 5, 26, 11, 2, 3, S.wood, { topV: 0.75, frontV: 0.45 });
      ellV(t, 23, 28, 5, 2.2, C.straw, (x, y, dx, dy) => 0.5 - dx * 0.15 + ((x + y) & 1 ? 0.05 : -0.05));
      box(t, 32, 26, 11, 2, 3, S.wood, { topV: 0.75, frontV: 0.45 });
    });
    const fruit = (cx, cy, ramp, n, rx, ry, seed) => {
      const r = P.rng(seed);
      for (let i = 0; i < n; i++) {
        const x = Math.round(cx + (r() - 0.5) * rx * 2), y = Math.round(cy + (r() - 0.5) * ry * 2);
        K(b, x, y, ramp, 3);
        K(b, x + 1, y, ramp, 2);
        K(b, x, y - 1, ramp, 5);
        K(b, x + 1, y - 1, ramp, 4);
      }
    };
    fruit(10, 26, C.red, 9, 4, 1.2, 3);
    fruit(23, 27, C.orange, 7, 3.5, 1, 5);
    for (const [x, y] of [[34, 26], [38, 26], [41, 27], [36, 27]]) ellV(b, x, y, 2, 1.7, C.cabbage, (X, Y, dx, dy) => 0.35 + sphL(dx, dy) * 0.55);
    // front posts
    part(b, (t) => {
      post(t, 3, 12, 44, 3, S.wood, 3);
      post(t, 44, 12, 44, 3, S.wood, 3);
    });
    // awning with fanning stripes + scalloped valance
    part(b, (t) => {
      const yt = 1, yb = 12, xl0 = 5, xr0 = 45, xl1 = 1, xr1 = 49, N = 10;
      for (let y = yt; y <= yb + 4; y++)
        for (let x = 0; x < 50; x++) {
          const d = P.clamp((y - yt) / (yb - yt)), xl = P.lerp(xl0, xl1, d), xr = P.lerp(xr0, xr1, d);
          const u = (x + 0.5 - xl) / (xr - xl);
          if (u < 0 || u > 1) continue;
          const si = Math.floor(u * N), su = u * N - si;
          if (y > yb) {
            const sc = yb + 1 + Math.round(2.6 * Math.sin(su * Math.PI));
            if (y > sc) continue;
          }
          const front = y > yb;
          const ramp = si & 1 ? C.linen : awn;
          const base = (si & 1 ? 0.72 : 0.6) + (0.5 - u) * 0.12 - d * 0.1 - (front ? 0.2 : 0);
          V(t, x, y, ramp, base);
        }
    });
  },
}));

// ---------------- garden plot
variants("garden_plot", ["veg", "pumpkin"], (kind) => ({
  w: 36, h: 26, ax: 18, ay: 24, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      box(t, 2, 6, 32, 11, 7, S.wood, {
        top: (x, y, u, v) => {
          const inner = x >= 4 && x < 32 && y >= 7 && y < 16;
          return inner ? null : 0.76 + (0.5 - u) * 0.1;
        },
        front: T.planksH(17, 3, 0.48, 7, 0),
      });
      // soil with furrows
      rectV(t, 4, 7, 32, 16, S.dirt, (x, y, u) => ((y - 7) % 3 === 0 ? 0.25 : (y - 7) % 3 === 1 ? 0.58 : 0.45) + (0.5 - u) * 0.08);
    });
    const rows = [9, 12, 15];
    rows.forEach((ry, ri) => {
      for (let i = 0; i < 5; i++) {
        const x = 7 + i * 5.5 + (P.hash(i, ri, 4) - 0.5) * 1.5;
        const type = kind === "veg" ? ["lettuce", "cabbage", "carrot"][ri] : ["herb", "pumpkin", "herb"][ri];
        part(b, (t) => {
          if (type === "lettuce") {
            ellV(t, x, ry - 1, 2.3, 1.6, S.leafWarm, (X, Y, dx, dy) => 0.45 + sphL(dx, dy) * 0.45);
            K(t, Math.round(x), ry - 2, S.leafWarm, 5);
          } else if (type === "cabbage") {
            ellV(t, x, ry - 1.5, 2.6, 2.2, C.cabbage, (X, Y, dx, dy) => 0.3 + sphL(dx, dy) * 0.6 + (Math.abs(dx) < 0.15 ? -0.15 : 0));
          } else if (type === "carrot") {
            for (const [dx, h] of [[-1, 3], [0, 4], [1, 3]]) lineK(t, x, ry, x + dx, ry - h, S.leafWarm, dx === 0 ? 4 : 3);
            K(t, Math.round(x), ry, C.orange, 4);
          } else if (type === "herb") {
            for (const [dx, h] of [[-1, 2], [0, 3], [1, 2]]) lineK(t, x, ry, x + dx, ry - h, S.leaf, 3 + (dx === 0 ? 1 : 0));
          } else if (type === "pumpkin" && i % 2 === 0) {
            P.solid(t, [P.ell(x - 1, ry - 1.5, 2.2, 2), P.ell(x + 1.2, ry - 1.5, 2.2, 2)], C.orange, { k: 0.5 });
            K(t, Math.round(x), ry - 4, S.leaf, 2);
          } else if (type === "pumpkin") {
            ellV(t, x, ry - 1, 2.5, 1.5, S.leaf, (X, Y, dx, dy) => 0.4 + sphL(dx, dy) * 0.45);
          }
        }, { ext: type === "carrot" || type === "herb" });
      }
    });
  },
}));

// ---------------- crop field
variants("crop_field", ["wheat", "cabbage", "corn"], (kind) => ({
  w: 50, h: 36, ax: 25, ay: 34, foot: [3, 2],
  draw(b) {
    // soil patch with furrows and a front lip
    part(b, (t) => {
      rectV(t, 1, 4, 49, 32, S.dirt, (x, y, u, v) => ((y - 4) % 5 === 0 ? 0.3 : (y - 4) % 5 === 1 ? 0.6 : 0.48) + (0.5 - u) * 0.08);
      rectV(t, 1, 32, 49, 34, S.dirt, (x, y, u) => 0.28 + (0.5 - u) * 0.08);
    });
    if (kind === "wheat") {
      for (let row = 0; row < 6; row++) {
        const by = 9 + row * 4.6;
        for (let x = 2; x < 48; x++) {
          const hs = P.hash(x, row, 11);
          if (hs < 0.12) continue;
          const h = 7 + Math.round(hs * 3), lean = (P.noise(x * 0.15, row, 3) - 0.5) * 2.5, base = Math.round(by);
          for (let k = 0; k <= h; k++) {
            const u = k / h, xx = Math.round(x + lean * u * u), y = base - k;
            const head = k >= h - 2;
            K(b, xx, y, C.wheat, head ? (k === h ? (hs > 0.75 ? 5 : 4) : 3) : k < 3 ? 1 : 2);
          }
        }
        for (let x = 2; x < 48; x++) K(b, x, Math.round(by) + 1, S.dirt, 1);
      }
    } else if (kind === "cabbage") {
      for (let row = 0; row < 5; row++) {
        const by = 9 + row * 5.6;
        for (let i = 0; i < 7; i++) {
          const x = 5 + i * 6.6 + (row & 1) * 2.5 + (P.hash(i, row, 4) - 0.5);
          part(b, (t) => {
            ellV(t, x, by - 2, 3.2, 2.6, C.cabbage, (X, Y, dx, dy) => 0.3 + sphL(dx, dy) * 0.62 + (Math.abs(dx + dy * 0.3) < 0.12 ? -0.15 : 0));
            ellV(t, x - 2.2, by - 0.5, 1.6, 1, S.leafWarm, 0.5);
          });
        }
      }
    } else {
      for (let row = 0; row < 3; row++) {
        const by = 13 + row * 9;
        for (let i = 0; i < 9; i++) {
          const x = 4 + i * 5.3 + (row & 1) * 2 + (P.hash(i, row, 6) - 0.5);
          const h = 12 + Math.round(P.hash(i, row, 7) * 3);
          part(b, (t) => {
            post(t, Math.round(x), by - h, by + 1, 1, S.leafWarm, 3);
            lineK(t, x, by - 4, x - 3, by - 7, S.leafWarm, 4);
            lineK(t, x, by - 7, x + 3, by - 10, S.leafWarm, 3);
            lineK(t, x, by - 9, x - 2, by - 12, S.leafWarm, 4);
            K(t, Math.round(x), by - h - 1, C.wheat, 5);
            rectK(t, Math.round(x) + 1, by - 7, Math.round(x) + 2, by - 4, C.yellow, 4);
          }, { ext: true });
        }
      }
    }
  },
}));

// ---------------- orchard tree with ladder and basket
variants("orchard", [C.red, C.orange], (fr) => ({
  w: 62, h: 70, ax: 30, ay: 68, foot: [1, 1],
  draw(b) {
    const tree = new P.Buf(b.w, b.h);
    P.branchTree(tree, { x: 30, base: 68, trunk: 20, width: 3, depth: 3, spread: 0.62, up: 0.12, clumpR: [6, 9], tipClumps: 3, cols: S.leaf, bark: S.wood, seed: 7, decay: 0.7, cell: 2.4 });
    // fruit on the crown
    const leafSet = new Set(S.leaf);
    const crown = (x, y) => leafSet.has(tree.px[y * tree.w + x]);
    const r = P.rng(21);
    const spots = [];
    for (let i = 0; i < 400 && spots.length < 26; i++) {
      const x = Math.floor(r() * 60), y = Math.floor(r() * 52);
      if (!crown(x, y) || !crown(x + 1, y + 1) || !crown(x - 1, y - 1)) continue;
      if (spots.some(([a, c]) => Math.abs(a - x) < 4 && Math.abs(c - y) < 4)) continue;
      spots.push([x, y]);
    }
    for (const [x, y] of spots) {
      K(tree, x, y, fr, 4);
      K(tree, x + 1, y, fr, 3);
      K(tree, x, y + 1, fr, 3);
      K(tree, x + 1, y + 1, fr, 2);
      K(tree, x, y - 1, fr, 5);
    }
    outlineIn(tree);
    for (let i = 0; i < b.px.length; i++) if (tree.px[i] >>> 24) b.px[i] = tree.px[i];
    // ladder leaning on the crown
    part(b, (t) => {
      stick(t, 43, 68, 38, 28, S.woodLight, 3, 1);
      stick(t, 48, 68, 43, 28, S.woodLight, 2, 1);
      for (let y = 32; y < 68; y += 5) {
        const k = (68 - y) / 40;
        lineK(t, Math.round(43 - k * 5) + 1, y, Math.round(48 - k * 5) - 1, y, S.woodLight, 4);
      }
    });
    // basket with fruit at the foot
    part(b, (t) => {
      cyl(t, 18, 62, 5.5, 2, 4, C.straw, { top: false, body: (x, y, dx) => 0.25 + 0.6 * cylL(dx) + (((x + y) & 1) ? 0.05 : -0.06) + (y === 62 ? 0.12 : 0) });
      ellV(t, 18, 62, 5.5, 2, C.straw, 0.35);
      for (const [x, y] of [[15, 61], [18, 60], [21, 61], [16.5, 62.5], [19.5, 62.5]]) ellV(t, x, y, 1.5, 1.4, fr, (X, Y, dx, dy) => 0.35 + sphL(dx, dy) * 0.6);
    });
    // a fallen fruit
    K(b, 25, 67, fr, 3);
    K(b, 26, 67, fr, 2);
    K(b, 25, 66, fr, 5);
  },
}));

// ---------------- vineyard
variants("vineyard", [C.grape, C.grapeG], (gr) => ({
  w: 50, h: 36, ax: 25, ay: 34, foot: [3, 1],
  draw(b) {
    const row = (top, base, seed) => {
      part(b, (t) => {
        for (const x of [3, 24, 45]) post(t, x, top, base + 1, 2, S.wood, 2);
      });
      lineK(b, 4, top + 2, 46, top + 2, S.iron, 3);
      // gnarled trunks
      for (const x of [9, 16, 31, 38]) part(b, (t) => stick(t, x, base, x + 1, top + 5, S.wood, 1, 2));
      const cls = [];
      const r = P.rng(seed);
      for (let x = 3; x <= 47; x += 2.2) cls.push({ x: x + (r() - 0.5) * 1.5, y: top + 4 + (r() - 0.5) * 2, r: 3 + r() * 1.3, z: r() * 3 });
      part(b, (t) => P.foliage(t, cls, { cols: S.leafWarm, cell: 1.9, seed, edge: 0.75 }));
      // grape clusters
      for (let x = 6; x < 46; x += 5 + Math.floor(r() * 3)) {
        const y = top + 6 + Math.floor(r() * 2);
        part(b, (t) => {
          for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [0.5, 1], [1.5, 1], [1, 2]]) {
            const X = x + dx, Y = y + dy;
            V(t, Math.round(X), Y, gr, 0.75 - dy * 0.2 - dx * 0.06);
          }
        });
      }
    };
    row(6, 22, 4);
    row(17, 33, 9);
  },
}));

// ---------------- beehive
variants("beehive", [C.linen, C.blue, C.yellow], (paint) => ({
  w: 30, h: 30, ax: 14, ay: 28, foot: [1, 1], frames: 4, fps: 8,
  draw(b, f) {
    part(b, (t) => {
      post(t, 3, 21, 28, 2, S.wood, 2);
      post(t, 17, 21, 28, 2, S.wood, 2);
      box(t, 1, 20, 20, 1, 2, S.wood, { topV: 0.8, frontV: 0.5 });
    });
    part(b, (t) => {
      box(t, 3, 8, 16, 0, 12, paint, {
        front: (x, y, u, v) => (y === 14 ? 0.25 : 0.62 + (0.5 - u) * 0.16 - ((y - 8) % 6) * 0.03),
      });
      box(t, 2, 4, 18, 2, 2, S.wood, { topV: 0.85, frontV: 0.5 });
    });
    rectK(b, 7, 18, 15, 19, S.wood, 0);
    rectK(b, 6, 19, 16, 20, S.woodLight, 4);
    // skep on a stump
    part(b, (t) => cyl(t, 24.5, 25, 3.5, 1.2, 2, S.wood, { topRamp: S.woodLight, topV: 0.7 }));
    part(b, (t) => {
      for (let y = 13; y <= 25; y++)
        for (let x = 18; x <= 30; x++) {
          const dx = (x + 0.5 - 24.5) / 5.5, dy = (y + 0.5 - 25) / 11;
          if (dx * dx + dy * dy > 1 || y > 24) continue;
          V(t, x, y, C.straw, 0.2 + sphL(dx, dy * 0.8) * 0.72 + ((y - 13) % 2 === 1 ? -0.14 : 0));
        }
      ellV(t, 24.5, 23, 1.4, 1.2, C.ash, 0.05);
    });
  },
  post(b, f) {
    // bees circling the two entrances (seamless: each loops once per 4 frames)
    const bees = [[11, 17, 4, 3, 0], [11, 16, 6, 4, 1.7], [24, 21, 3.5, 3, 0.6], [14, 13, 5, 3, 3.1], [25, 18, 4.5, 3.5, 2.2]];
    bees.forEach(([cx, cy, rx, ry, ph], i) => {
      const a = ph + (f / 4) * Math.PI * 2 * (i & 1 ? 1 : -1);
      const x = Math.round(cx + Math.cos(a) * rx), y = Math.round(cy + Math.sin(a) * ry);
      b.pset(x, y, C.yellow[4]);
      b.pset(x + 1, y, S.iron[0]);
    });
  },
}));

// ---------------- well
variants("well", [S.roofRed, S.roofTeal], (roof) => ({
  w: 36, h: 46, ax: 18, ay: 44, foot: [2, 2],
  draw(b) {
    part(b, (t) => {
      post(t, 3, 9, 32, 3, S.wood, 3);
      post(t, 30, 9, 32, 3, S.wood, 3);
    });
    // axle with wound rope + crank
    part(b, (t) => {
      for (let x = 5; x < 32; x++) for (let y = 12; y <= 15; y++) K(t, x, y, S.wood, [4, 3, 2, 1][y - 12]);
      for (let x = 13; x < 23; x++) for (let y = 11; y <= 16; y++) K(t, x, y, C.rope, ((x & 1) ? 1 : 0) + [5, 4, 3, 3, 2, 1][y - 11]);
    });
    lineK(b, 33, 14, 34, 18, S.iron, 3);
    lineK(b, 34, 18, 34, 20, S.woodLight, 4);
    // roof
    part(b, (t) => {
      polyV(t, [[6, 1], [30, 1], [35, 10], [1, 10]], roof, T.shingles(1, 1, 3, 4, 0.62, 2));
      rectK(t, 6, 0, 30, 1, S.woodLight, 4);
      box(t, 1, 10, 34, 0, 1, S.wood, { frontV: 0.45 });
    });
    // stone ring
    const cx = 18, cy = 30, rx = 15, ry = 5, wallH = 13;
    part(b, (t) => {
      for (let y = cy - ry - 1; y <= cy + wallH + ry; y++)
        for (let x = 2; x <= 34; x++) {
          const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, q = dx * dx + dy * dy;
          if (Math.abs(dx) > 1) continue;
          const front = cy + ry * Math.sqrt(1 - dx * dx);
          if (q <= 1) {
            // rim top: ring between inner and outer ellipse
            const ix = (x + 0.5 - cx) / 11.5, iy = (y + 0.5 - cy) / 3.4;
            if (ix * ix + iy * iy <= 1) {
              V(t, x, y, y > cy ? C.water : C.ash, y > cy + 1 ? 0.55 - (cy + 3 - y) * 0.05 : y > cy ? 0.35 : 0.08);
              continue;
            }
            const a = Math.atan2(dy, dx), seg = Math.floor((a + Math.PI) / (Math.PI / 7));
            V(t, x, y, S.stone, 0.76 + (P.hash(seg, 0, 2) - 0.5) * 0.12 - dx * 0.08 + (Math.abs(((a + Math.PI) % (Math.PI / 7))) < 0.07 ? -0.2 : 0));
          } else if (y > front && y <= cy + wallH + ry * Math.sqrt(1 - dx * dx)) {
            // curved wall: block columns follow the angle
            const ang = Math.asin(P.clamp(dx)), row = Math.floor((y - front) / 4), iy = (y - Math.floor(front)) % 4;
            const col = Math.floor((ang + Math.PI / 2 + (row & 1) * 0.18) / 0.36), fc = (ang + Math.PI / 2 + (row & 1) * 0.18) / 0.36 - col;
            let v = 0.22 + 0.6 * cylL(dx) + (P.hash(col, row, 5) - 0.5) * 0.12;
            if (iy === 3 || fc > 0.9) v -= 0.22;
            V(t, x, y, S.stone, v);
          }
        }
    });
    // rope + bucket
    lineK(b, 18, 16, 18, 20, C.rope, 3);
    part(b, (t) => {
      cyl(t, 18, 21.5, 3, 1, 4, S.woodLight, { topRamp: C.water, top: 0.5, body: (x, y, dx) => 0.25 + 0.6 * cylL(dx) + (y === 23 || y === 26 ? -0.25 : 0) });
    });
  },
}));

// ---------------- dock
def("dock", {
  w: 50, h: 34, ax: 25, ay: 32,
  draw(b) {
    // posts below the deck, wet at the waterline
    part(b, (t) => {
      for (const x of [3, 23, 43])
        for (let y = 26; y <= 32; y++) for (let j = 0; j < 4; j++) {
          const wet = y >= 30;
          K(t, x + j, y, wet ? S.deepWater : S.wood, (wet ? 2 : 2) + (j === 0 ? 1 : j === 3 ? -1 : 0));
        }
    });
    part(b, (t) => box(t, 1, 4, 48, 20, 3, S.woodLight, { top: T.planksH(4, 4, 0.7, 31, 0.05), frontV: 0.4 }));
    // nail heads at the plank joists
    for (let y = 5; y < 24; y += 4) for (const x of [5, 25, 45]) K(b, x, y, S.iron, 2);
    // crate + rope coil + bollard
    part(b, (t) => box(t, 8, 7, 10, 4, 6, S.wood, { top: (x, y, u) => 0.8 + (0.5 - u) * 0.1, front: (x, y, u, v) => (x === 8 || x === 17 || y === 11 || y === 16 ? 0.62 : 0.45 + (0.5 - u) * 0.1) }));
    part(b, (t) => {
      for (let y = 11; y <= 19; y++)
        for (let x = 27; x <= 39; x++) {
          const dx = (x + 0.5 - 33) / 5.5, dy = (y + 0.5 - 15.5) / 3.5, d = Math.hypot(dx, dy);
          if (d > 1 || d < 0.35) continue;
          V(t, x, y, C.rope, 0.45 + (Math.floor(d * 6) & 1 ? 0.15 : -0.05) - dx * 0.1 - dy * 0.1);
        }
    });
    part(b, (t) => cyl(t, 44, 17, 2.5, 1, 4, S.wood, { topV: 0.75 }));
  },
});

// ---------------- net rack
def("net_rack", {
  w: 42, h: 34, ax: 21, ay: 32, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      post(t, 4, 4, 32, 3, S.wood, 3);
      post(t, 35, 4, 32, 3, S.wood, 3);
      box(t, 2, 3, 38, 1, 2, S.wood, { topV: 0.8, frontV: 0.5 });
    });
    // net mesh (see-through), sagging between the posts, gathered in folds
    const bot = (x) => 22 + Math.round(4 * Math.sin((Math.PI * (x - 7)) / 28));
    for (let x = 7; x <= 34; x++)
      for (let y = 6; y <= bot(x); y++) {
        const fold = Math.abs(Math.sin((x - 7) * 0.45)) < 0.2;
        if ((x + y) % 3 === 0 || (x - y + 60) % 3 === 0 || fold) K(b, x, y, C.rope, fold ? 2 : y < 12 ? 4 : 3);
      }
    // cork floats along the bottom
    for (let x = 8; x <= 33; x += 5) {
      const y = bot(x);
      part(b, (t) => {
        rectK(t, x, y, x + 2, y + 2, C.orange, 3);
        K(t, x, y, C.orange, 5);
      });
    }
    // basket of fish
    part(b, (t) => {
      cyl(t, 13, 27, 5, 1.8, 3, C.straw, { top: false, body: (x, y, dx) => 0.25 + 0.6 * cylL(dx) + ((x + y) & 1 ? 0.05 : -0.06) });
      ellV(t, 13, 27, 5, 1.8, C.straw, 0.3);
      for (const [x, y] of [[10, 26], [13, 25], [16, 26]]) {
        rectK(t, x, y, x + 3, y + 1, C.marble, 4);
        K(t, x + 3, y - 1, C.marble, 3);
      }
    });
  },
});

// ---------------- boat
variants("boat", [C.red, C.teal, C.blue], (paint) => ({
  w: 52, h: 28, ax: 26, ay: 24, frames: 4, fps: 3,
  draw(b, f) {
    b.oy = -[0, 0, 1, 1][f];
    const cx = 26, rxB = 23, cy = 11, ry = 5;
    const sheer = (dx) => -3.2 * Math.pow(Math.abs(dx), 3.5);
    part(b, (t) => {
      for (let x = 2; x <= 50; x++) {
        const dx = (x + 0.5 - cx) / rxB;
        if (Math.abs(dx) > 1) continue;
        const s = Math.sqrt(1 - dx * dx), sh = sheer(dx);
        const back = cy - ry * s + sh, frontY = cy + ry * s + sh, keel = frontY + 9 * Math.pow(s, 0.7);
        for (let y = Math.floor(back); y <= Math.ceil(keel); y++) {
          if (y + 0.5 < back) continue;
          if (y + 0.5 <= frontY) {
            // interior: dark planking, with lit back rim
            const inside = y + 0.5 > back + 1.2 && y + 0.5 < frontY - 0.6;
            V(t, x, y, S.wood, inside ? 0.3 + ((y & 1) ? 0 : 0.05) + (0.5 - (x / 52)) * 0.1 : 0.8);
          } else if (y + 0.5 <= keel) {
            const d = (y + 0.5 - frontY) / (keel - frontY);
            const ramp = d < 0.18 ? C.linen : paint;
            V(t, x, y, ramp, (d < 0.18 ? 0.75 : 0.62 - d * 0.35) + (0.5 - (x / 52)) * 0.12);
          }
        }
      }
    });
    // thwarts (seats)
    for (const x0 of [16, 33]) {
      const dx = (x0 + 0.5 - cx) / rxB, s = Math.sqrt(1 - dx * dx);
      part(b, (t) => rectV(t, x0, Math.round(cy - ry * s + 1.5), x0 + 3, Math.round(cy + ry * s), S.woodLight, (x, y, u) => 0.8 - u * 0.25), { ext: true });
    }
    // oars resting inside
    lineK(b, 8, 10, 40, 13, S.woodLight, 4);
    part(b, (t) => rectV(t, 39, 12, 45, 15, S.woodLight, (x, y, u) => 0.75 - u * 0.2), { ext: true });
  },
}));

// ---------------- animal pen
variants("animal_pen", ["pig", "sheep"], (animal) => ({
  w: 54, h: 38, ax: 27, ay: 36, foot: [3, 2],
  draw(b) {
    const fence = (t, pts, top, rails) => {
      // pts: list of [x, groundY]; posts at each, rails between
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        for (const rh of rails) stick(t, x0, y0 - rh, x1, y1 - rh, S.woodLight, 3, 1);
      }
      for (const [x, y] of pts) post(t, x - 1, y - top, y + 1, 2, S.wood, 3);
    };
    // back fence
    part(b, (t) => fence(t, [[7, 16], [17, 16], [27, 16], [37, 16], [47, 16]], 10, [4, 8]));
    // side fences receding
    part(b, (t) => {
      fence(t, [[7, 16], [4, 26], [1, 36]], 10, [4, 8]);
      fence(t, [[47, 16], [50, 26], [53, 36]], 10, [4, 8]);
    });
    // hay pile + trough at the back
    part(b, (t) => P.solid(t, [P.ell(14, 19, 5, 2.6), P.ell(12, 18, 3, 2.4)], C.straw, { k: 0.8 }));
    for (const [x, y] of [[10, 17], [13, 16], [16, 17], [18, 19]]) K(b, x, y, C.straw, 5);
    part(b, (t) => {
      box(t, 33, 17, 11, 2, 3, S.wood, { topV: 0.7, frontV: 0.45 });
      rectK(t, 34, 17, 43, 19, C.water, 3);
    });
    // animal
    if (animal === "pig") {
      part(b, (t) => {
        for (const x of [23, 25, 30, 32]) rectK(t, x, 28, x + 1, 31, C.pink, 1);
        P.solid(t, [P.ell(27.5, 25.5, 6, 3.6), P.ell(34, 24.5, 2.8, 2.6)], C.pink, { k: 0.8 });
        rectK(t, 36, 24, 38, 26, C.pink, 3);
      });
      K(b, 35, 23, S.iron, 0);
      K(b, 37, 25, C.pink, 1);
      K(b, 33, 22, C.pink, 2);
      K(b, 21, 24, C.pink, 3);
    } else {
      part(b, (t) => {
        for (const x of [23, 25, 30, 32]) rectK(t, x, 28, x + 1, 31, C.ash, 1);
        P.solid(t, [P.ell(27, 24.5, 6, 4), P.ell(24, 23.5, 3, 3), P.ell(30, 23.5, 3, 3)], C.linen, { k: 0.9 });
        ellV(t, 34.5, 24.5, 2.3, 2.1, C.ash, (x, y, dx, dy) => 0.3 + sphL(dx, dy) * 0.4);
      });
      K(b, 35, 24, C.linen, 5);
    }
    // front fence with a gate
    part(b, (t) => {
      fence(t, [[1, 36], [14, 36]], 10, [3, 7]);
      fence(t, [[40, 36], [53, 36]], 10, [3, 7]);
      post(t, 14, 26, 37, 2, S.wood, 3);
      post(t, 39, 26, 37, 2, S.wood, 3);
    });
    part(b, (t) => {
      for (const rh of [3, 7]) stick(t, 16, 36 - rh, 38, 36 - rh, S.woodLight, 3, 1);
      stick(t, 17, 33, 37, 29, S.woodLight, 3, 1);
      post(t, 16, 28, 35, 1, S.woodLight, 3);
      post(t, 37, 28, 35, 1, S.woodLight, 3);
    });
  },
}));

// ---------------- stable
variants("stable", [S.roofRed, S.thatch], (roof) => ({
  w: 56, h: 54, ax: 28, ay: 52, foot: [3, 2],
  draw(b) {
    part(b, (t) => {
      rectV(t, 4, 22, 52, 52, S.wood, T.planksV(4, 4, 0.5, 5, 0.05));
      post(t, 3, 22, 52, 3, S.wood, 2);
      post(t, 50, 22, 52, 3, S.wood, 2);
    });
    // open door: dark interior with hay
    part(b, (t) => {
      rectV(t, 17, 28, 39, 52, S.wood, (x, y) => 0.08 + (y > 44 ? 0.05 : 0));
      for (let x = 17; x < 39; x++) for (let y = 37; y < 40; y++) if (P.hash(x, y, 2) > 0.4) K(t, x, y, C.straw, 2);
      box(t, 16, 26, 24, 0, 2, S.wood, { frontV: 0.35 });
      post(t, 15, 26, 52, 2, S.wood, 3);
      post(t, 39, 26, 52, 2, S.wood, 3);
    });
    // half door with Z brace
    part(b, (t) => {
      rectV(t, 17, 40, 39, 52, S.woodLight, T.planksV(17, 4, 0.55, 8, 0));
      box(t, 17, 39, 22, 1, 0, S.woodLight, { topV: 0.85 });
      stick(t, 18, 50, 37, 42, S.woodLight, 3, 2);
    });
    // horseshoe above the door
    for (const [x, y] of [[26, 24], [26, 25], [27, 26], [28, 26], [29, 25], [29, 24]]) K(b, x, y, S.iron, 4);
    // roof
    part(b, (t) => {
      polyV(t, [[7, 2], [49, 2], [55, 22], [1, 22]], roof, roof === S.thatch ? (x, y, u, v) => 0.6 + (0.5 - u) * 0.12 - v * 0.08 + ((x * 3 + y * 7) % 11 === 0 ? -0.18 : 0) + ((y - 2) % 4 === 0 ? -0.15 : 0) : T.shingles(1, 2, 4, 5, 0.6, 4));
      rectK(t, 7, 1, 49, 2, S.wood, 3);
      box(t, 1, 22, 54, 0, 2, S.wood, { frontV: 0.42 });
    });
    // hay bale + bucket
    part(b, (t) => box(t, 4, 42, 11, 3, 7, C.straw, { top: (x, y, u) => 0.82 + (0.5 - u) * 0.1, front: (x, y, u) => (x === 7 || x === 11 ? 0.3 : 0.55 + (0.5 - u) * 0.14 + ((x * 5 + y * 3) % 7 === 0 ? -0.12 : 0)) }));
    part(b, (t) => cyl(t, 45, 46, 2.8, 1, 5, S.wood, { topRamp: C.water, top: 0.45, body: (x, y, dx) => 0.25 + 0.6 * cylL(dx) + (y === 48 || y === 51 ? -0.25 : 0) }));
  },
}));

// ---------------- coop
variants("coop", [S.roofRed, S.roofTeal], (roof) => ({
  w: 36, h: 34, ax: 16, ay: 32, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      for (const x of [5, 24]) post(t, x, 22, 32, 2, S.wood, 2);
    });
    part(b, (t) => {
      rectV(t, 3, 10, 28, 23, C.cream, T.planksV(3, 3, 0.6, 3, 0));
      // window with mesh
      rectV(t, 6, 13, 12, 18, C.ash, (x, y) => ((x + y) % 2 === 0 ? 0.45 : 0.1));
      // door
      for (let y = 15; y <= 22; y++) for (let x = 18; x <= 23; x++) if (y > 17 || Math.hypot(x + 0.5 - 21, y + 0.5 - 18) <= 3) K(t, x, y, S.wood, 0);
    });
    part(b, (t) => {
      polyV(t, [[4, 2], [27, 2], [31, 10], [0, 10]], roof, T.shingles(0, 2, 3, 4, 0.62, 6));
      box(t, 0, 10, 31, 0, 1, S.wood, { frontV: 0.45 });
    });
    // ramp with cleats
    part(b, (t) => {
      for (let i = 0; i <= 12; i++) {
        const x = 20 + i, y = 23 + Math.round(i * 0.75);
        K(t, x, y, S.woodLight, 4);
        K(t, x, y + 1, S.woodLight, 2);
        if (i % 3 === 1) K(t, x, y - 1, S.woodLight, 3);
      }
    });
    // hen
    part(b, (t) => {
      P.solid(t, [P.ell(8, 28, 3.4, 2.6), P.ell(11, 25.5, 1.8, 1.8), P.ell(4.5, 26.5, 1.5, 2)], C.linen, { k: 0.7 });
      lineK(t, 7, 31, 7, 32, C.yellow, 3);
      lineK(t, 9, 31, 9, 32, C.yellow, 3);
    });
    K(b, 11, 23, C.red, 3);
    K(b, 12, 23, C.red, 4);
    K(b, 13, 26, C.yellow, 4);
    K(b, 11, 25, S.iron, 0);
  },
}));

// ---------------- kennel
variants("kennel", [S.roofRed, S.roofBlue], (roof) => ({
  w: 28, h: 26, ax: 13, ay: 24, foot: [1, 1],
  draw(b) {
    // side wall receding to the right
    part(b, (t) => polyV(t, [[21, 11], [25, 8], [25, 21], [21, 24]], S.wood, (x, y, u, v) => 0.3 + v * 0.05));
    // roof plane going back (seen from above)
    part(b, (t) => polyV(t, [[12, 2], [22, 11], [26, 8], [16, -1]], roof, (x, y, u, v) => 0.4 + ((x + y) % 3 === 0 ? -0.12 : 0)));
    part(b, (t) => {
      polyV(t, [[3, 11], [12, 3], [21, 11], [21, 24], [3, 24]], S.woodLight, T.planksV(3, 3, 0.58, 4, 0));
      for (let y = 15; y <= 24; y++) for (let x = 8; x <= 15; x++) if (y >= 18 || Math.hypot(x + 0.5 - 12, y + 0.5 - 18.5) <= 4) K(t, x, y, S.wood, 0);
    });
    // roof edge strips on the gable
    part(b, (t) => {
      stick(t, 1, 12, 12, 1, roof, 4, 3);
      stick(t, 12, 1, 23, 12, roof, 3, 3);
    });
    // name plate + bowl
    rectK(b, 10, 9, 15, 11, C.cream, 4);
    part(b, (t) => {
      ellV(t, 22, 22.5, 3, 1.4, C.red, (x, y, dx, dy) => (dy < 0 ? 0.6 : 0.4));
      ellV(t, 22, 22, 2, 0.8, C.leather, 0.5);
    });
  },
}));

// ---------------- care bed
variants("care_bed", [C.blue, C.red, C.green], (blanket) => ({
  w: 38, h: 30, ax: 16, ay: 28, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      post(t, 3, 4, 14, 2, S.wood, 3);
      post(t, 27, 4, 14, 2, S.wood, 3);
      for (let x = 5; x < 27; x++) {
        const top = 5 + Math.round(1.5 * (1 - Math.sin(((x - 5) / 22) * Math.PI)));
        for (let y = top; y < 12; y++) V(t, x, y, S.wood, 0.62 + (0.5 - (x - 5) / 22) * 0.15 - (y - top) * 0.02);
      }
    });
    // mattress + sheet top
    part(b, (t) => box(t, 2, 11, 28, 10, 0, C.linen, { topV: 0.8 }));
    // pillow
    part(b, (t) => P.solid(t, [P.ell(11, 13, 5, 2.2), P.ell(20, 13, 5, 2.2)], C.linen, { k: 0.7 }));
    // blanket with a turned-down sheet edge, draped down the front
    part(b, (t) => {
      rectV(t, 2, 16, 30, 21, blanket, (x, y, u, v) => 0.62 + (0.5 - u) * 0.12 - v * 0.08 + (x === 16 ? -0.12 : 0));
      rectV(t, 2, 21, 30, 24, blanket, (x, y, u, v) => 0.38 + (0.5 - u) * 0.12 + (x % 6 === 2 ? -0.08 : 0));
      rectK(t, 2, 16, 30, 17, C.linen, 5);
    });
    part(b, (t) => {
      post(t, 3, 24, 28, 2, S.wood, 2);
      post(t, 27, 24, 28, 2, S.wood, 2);
    });
    // bedside table with water jug + cup
    part(b, (t) => {
      box(t, 31, 15, 6, 2, 7, S.woodLight, { topV: 0.8, frontV: 0.5 });
      post(t, 31, 24, 28, 1, S.wood, 2);
      post(t, 36, 24, 28, 1, S.wood, 2);
    });
    part(b, (t) => {
      ellV(t, 33, 13, 1.8, 2.4, C.terracotta, (x, y, dx, dy) => 0.3 + sphL(dx, dy) * 0.6);
      rectK(t, 35, 14, 37, 16, C.linen, 4);
    });
  },
}));

// ---------------- massage table
variants("massage_table", [C.teal, C.leather], (pad) => ({
  w: 36, h: 24, ax: 16, ay: 22, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      post(t, 8, 12, 19, 1, S.wood, 1);
      post(t, 24, 12, 19, 1, S.wood, 1);
      rectK(t, 6, 17, 27, 18, S.wood, 2);
      stick(t, 5, 12, 4, 22, S.wood, 2);
      stick(t, 26, 12, 27, 22, S.wood, 2);
    });
    // padded top
    part(b, (t) => box(t, 2, 5, 28, 5, 2, pad, { top: (x, y, u, v) => 0.75 + (0.5 - u) * 0.1 - v * 0.06 + (x === 9 ? -0.1 : 0), frontV: 0.4 }));
    // face rest ring at the head end
    part(b, (t) => {
      for (let y = 4; y <= 10; y++) for (let x = -1; x <= 5; x++) {
        const dx = (x + 0.5 - 2) / 3, dy = (y + 0.5 - 7) / 2.2, d = Math.hypot(dx, dy);
        if (d > 1) continue;
        V(t, x + 1, y, pad, d < 0.5 ? 0.25 : 0.7 - dx * 0.1);
      }
    });
    // rolled towel
    part(b, (t) => P.solid(t, [P.cap(21, 6.5, 28, 6.5, 1.8)], C.linen, { k: 0.6 }));
    // small stool with oil bottles
    part(b, (t) => {
      post(t, 30, 15, 22, 1, S.wood, 2);
      post(t, 34, 15, 22, 1, S.wood, 2);
      box(t, 29, 13, 7, 1, 2, S.woodLight, { topV: 0.8, frontV: 0.5 });
    });
    part(b, (t) => {
      rectV(t, 30, 9, 32, 13, C.amber, (x) => (x === 30 ? 0.75 : 0.45));
      K(t, 30, 8, S.wood, 3);
      rectV(t, 33, 10, 35, 13, C.glass, (x) => (x === 33 ? 0.75 : 0.45));
      K(t, 33, 9, S.wood, 3);
    });
  },
}));

// ---------------- barber chair with turning pole
variants("barber_chair", [C.red, C.green], (seat) => ({
  w: 34, h: 36, ax: 14, ay: 34, foot: [1, 1], frames: 4, fps: 6,
  draw(b, f) {
    part(b, (t) => {
      ellV(t, 14, 32.5, 7, 1.8, S.iron, (x, y, dx, dy) => (dy < 0 ? 0.75 - dx * 0.1 : 0.35));
      post(t, 12, 24, 32, 4, S.iron, 3);
      rectK(t, 8, 27, 20, 28, S.iron, 4);
    });
    part(b, (t) => {
      // backrest with buttons
      rectV(t, 7, 4, 21, 18, seat, (x, y, u, v) => 0.6 + (0.5 - u) * 0.2 - v * 0.08 + ((x - 7) % 4 === 2 && (y - 4) % 4 === 2 ? -0.2 : 0));
      rectV(t, 9, 1, 19, 4, seat, (x, y, u) => 0.68 + (0.5 - u) * 0.2);
    });
    part(b, (t) => box(t, 6, 18, 16, 3, 3, seat, { topV: 0.78, frontV: 0.48 }));
    part(b, (t) => {
      box(t, 3, 14, 4, 1, 1, S.wood, { topV: 0.85, frontV: 0.55 });
      box(t, 21, 14, 4, 1, 1, S.wood, { topV: 0.85, frontV: 0.55 });
      post(t, 4, 16, 20, 1, S.iron, 3);
      post(t, 23, 16, 20, 1, S.iron, 2);
    });
    // barber pole: stripes travel upward 1px per frame (period 4)
    part(b, (t) => {
      for (let y = 4; y < 32; y++)
        for (let x = 27; x <= 30; x++) {
          const dx = (x + 0.5 - 29) / 2;
          const s = ((x - y - f + 400) % 8);
          const ramp = s < 3 ? C.red : s < 4 ? C.linen : s < 7 ? C.linen : C.blue;
          V(t, x, y, ramp, 0.3 + cylL(dx) * 0.6);
        }
      cyl(t, 29, 2, 2.6, 1, 2, C.gold, { topV: 0.85 });
      box(t, 26, 32, 6, 0, 2, C.gold, { frontV: 0.5 });
    });
  },
}));

// ---------------- shrine
variants("shrine", [
  { pillar: C.red, roof: S.roofBlue, base: S.stone },
  { pillar: S.stone, roof: S.roofTeal, base: C.sandstone },
], (st) => ({
  w: 34, h: 44, ax: 17, ay: 42, foot: [2, 1], fx: "glow",
  light: { x: 17, y: 28, color: "#ffcf7a", r: 2 },
  draw(b) {
    part(b, (t) => {
      box(t, 2, 34, 30, 3, 5, st.base, { topV: 0.8, front: T.blocks(2, 37, 6, 5, 0.5, 3) });
      box(t, 6, 29, 22, 3, 2, st.base, { topV: 0.85, frontV: 0.55 });
    });
    // niche + idol (a gold disc on a small stone)
    part(b, (t) => {
      rectV(t, 9, 13, 25, 29, S.wood, (x, y) => 0.08 + (y > 25 ? 0.05 : 0));
      ellV(t, 17, 20, 3.6, 3.6, C.gold, (x, y, dx, dy) => 0.35 + sphL(dx, dy) * 0.6);
      box(t, 14, 24, 7, 1, 4, S.stone, { topV: 0.7, frontV: 0.45 });
    });
    part(b, (t) => {
      post(t, 7, 12, 29, 3, st.pillar, 3);
      post(t, 24, 12, 29, 3, st.pillar, 3);
    });
    // curved roof with upturned eaves
    part(b, (t) => {
      polyV(t, [[10, 4], [24, 4], [30, 10], [34, 8], [33, 13], [1, 13], [0, 8], [4, 10]], st.roof, (x, y, u, v) => (y >= 12 ? 0.35 : T.shingles(0, 4, 3, 3, 0.62, 8)(x, y, u, v)));
      rectK(t, 10, 3, 24, 4, st.roof, 2);
      rectK(t, 16, 1, 18, 3, C.gold, 4);
    });
    // candles + flowers
    for (const x of [10, 24]) {
      rectK(b, x, 26, x + 1, 29, C.linen, 5);
      K(b, x, 25, FIRE, 3);
      K(b, x, 24, FIRE, 2);
    }
    for (const [x, c] of [[4, C.red], [6, C.yellow], [27, C.yellow], [29, C.red]]) {
      K(b, x, 34, S.leaf, 3);
      K(b, x, 33, c, 4);
      K(b, x + 1, 33, c, 3);
      K(b, x, 32, c, 5);
    }
  },
}));

// ---------------- campfire
def("campfire", {
  w: 28, h: 32, ax: 14, ay: 30, foot: [1, 1], frames: 6, fps: 10, fx: "smoke",
  light: { x: 14, y: 20, color: "#ff9a3c", r: 5 },
  draw(b, f) {
    const cx = 14, cy = 26.5, n = 8;
    const stones = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.2;
      stones.push({ x: cx + Math.cos(a) * 10, y: cy + Math.sin(a) * 3.6, a, s: 0.8 + P.hash(i, 1, 2) * 0.5 });
    }
    const drawStone = (t, s) => P.solid(t, [P.ell(s.x, s.y, 2.6 * s.s, 1.9 * s.s)], S.stone, { k: 0.6 });
    part(b, (t) => stones.filter((s) => Math.sin(s.a) < 0).forEach((s) => drawStone(t, s)));
    ellV(b, cx, cy, 7, 2.6, C.ash, (x, y, dx, dy) => 0.15 + (P.hash(x, y, 5) > 0.7 ? 0.2 : 0));
    part(b, (t) => {
      stick(t, 7, 28, 20, 24, S.wood, 2, 2);
      stick(t, 8, 24, 21, 28, S.wood, 1, 2);
    });
    coals(b, null, cx - 5, cy - 1, cx + 6, cy + 2, f, 6, { core: 0.4 });
    flame(b, cx, cy + 0.5, 17, 5.5, f, 6, { seed: 2 });
    part(b, (t) => stones.filter((s) => Math.sin(s.a) >= 0).forEach((s) => drawStone(t, s)));
  },
});

// ---------------- stone block
variants("stone_block", [S.stone, C.sandstone, C.marble], (stone) => ({
  w: 36, h: 28, ax: 17, ay: 26, foot: [2, 1],
  draw(b) {
    part(b, (t) => {
      box(t, 5, 20, 6, 1, 5, S.wood, { topV: 0.75, frontV: 0.45 });
      box(t, 23, 20, 6, 1, 5, S.wood, { topV: 0.75, frontV: 0.45 });
    });
    const rough = (x, y) => x > 26 && y < 9 && (x - 26) + (9 - y) > 5 + P.hash(x, y, 4) * 2.5;
    part(b, (t) => {
      box(t, 3, 4, 28, 7, 12, stone, {
        top: (x, y, u, v) => (rough(x, y) ? null : 0.82 + (0.5 - u) * 0.1 - v * 0.05 + ((x * 2 + y * 3) % 9 === 0 ? -0.08 : 0)),
        front: (x, y, u, v) => {
          if (rough(x, y)) return null;
          const tool = (x + y * 2) % 5 === 0 && P.hash(x >> 2, y >> 2, 7) > 0.45 ? -0.14 : 0;
          return 0.5 + (0.5 - u) * 0.14 - v * 0.12 + tool;
        },
      });
      // the rough corner: broken facets
      for (let y = 4; y < 11; y++) for (let x = 26; x < 31; x++) if (rough(x, y) && (x - 26) + (9 - y) < 9) V(t, x, y, stone, 0.35 + (P.hash(x >> 1, y >> 1, 8) - 0.5) * 0.3);
    });
    // chisel on top, mallet leaning
    lineK(b, 9, 7, 14, 6, S.iron, 4);
    K(b, 15, 6, S.woodLight, 4);
    part(b, (t) => {
      stick(t, 33, 25, 32, 16, S.woodLight, 3, 1);
      box(t, 30, 12, 5, 1, 4, S.wood, { topV: 0.8, frontV: 0.5 });
    });
    // chips
    for (const [x, y] of [[2, 25], [4, 26], [31, 26], [12, 26]]) (K(b, x, y, stone, 4), K(b, x + 1, y, stone, 2));
  },
}));

// ================================================================ RENDER + PACK
function render(spr) {
  const frames = [];
  for (let f = 0; f < spr.frames; f++) {
    const b = new P.Buf(spr.w, spr.h);
    spr.draw(b, f);
    b.ox = 0;
    b.oy = 0;
    outlineIn(b);
    if (spr.post) spr.post(b, f);
    frames.push(b);
  }
  return frames;
}

function main() {
  const items = SPR.map((s) => ({ s, frames: render(s) }));
  // shelf pack, tallest first
  const W = 512, G = 1;
  const order = items.slice().sort((a, b) => b.s.h - a.s.h || b.s.w * b.s.frames - a.s.w * a.s.frames);
  let x = G, y = G, rowH = 0;
  for (const it of order) {
    const w = it.s.w * it.s.frames;
    if (x + w + G > W) (x = G), (y += rowH + G), (rowH = 0);
    it.x = x;
    it.y = y;
    x += w + G;
    rowH = Math.max(rowH, it.s.h);
  }
  const H = Math.ceil((y + rowH + G) / 16) * 16;
  const atlas = new P.Buf(W, H);
  const sprites = {};
  for (const it of order) {
    it.frames.forEach((fb, i) => {
      for (let j = 0; j < fb.h; j++) atlas.px.set(fb.px.subarray(j * fb.w, (j + 1) * fb.w), (it.y + j) * W + it.x + i * fb.w);
    });
    const s = it.s, e = { x: it.x, y: it.y, w: s.w, h: s.h, ax: s.ax, ay: s.ay };
    if (s.frames > 1) (e.frames = s.frames), (e.fps = s.fps);
    if (s.foot) e.foot = s.foot;
    if (s.light) e.light = s.light;
    if (s.fx) e.fx = s.fx;
    sprites[s.name] = e;
  }
  for (const [a, t] of Object.entries(ALIAS)) sprites[a] = { ...sprites[t] };
  const sorted = {};
  for (const k of Object.keys(sprites).sort()) sorted[k] = sprites[k];
  fs.mkdirSync(path.join(ROOT, "assets", "preview"), { recursive: true });
  P.save(atlas, path.join(ROOT, "assets", "props_a.png"));
  fs.writeFileSync(path.join(ROOT, "assets", "props_a.json"), JSON.stringify({ image: "props_a.png", w: W, h: H, sprites: sorted }, null, 1));

  // preview: each prop on grass next to a 24px person, all frames shown
  const grass = P.col(P.hsl(96, 0.4, 0.42));
  const personCol = P.col(P.hsl(230, 0.25, 0.22));
  const person = (b, x, g) => {
    b.blob(x + 4, g - 20.5, 3.2, personCol);
    b.poly([[x + 1, g - 17], [x + 7, g - 17], [x + 8, g - 8], [x, g - 8]], personCol);
    b.rect(x + 1, g - 8, x + 3, g, personCol);
    b.rect(x + 5, g - 8, x + 7, g, personCol);
  };
  const filter = process.argv[2];
  const cells = items
    .filter((it) => !filter || filter.split(",").some((q) => it.s.name.startsWith(q)))
    .map((it) => {
      const s = it.s, fw = s.w * s.frames + (s.frames - 1) * 2, ch = Math.max(s.h, 26) + 4, cw = fw + 14;
      const c = new P.Buf(cw, ch);
      c.clear(grass);
      const g = ch - 2 - (s.h - 1 - s.ay);
      person(c, 1, g + 1);
      it.frames.forEach((fb, i) => c.sprite(fb, 12 + i * (s.w + 2), g - s.ay));
      return { buf: c, label: s.name.replace(/_/g, "-") };
    });
  P.save(P.sheet(cells, { cols: filter ? 3 : 6, scale: filter ? 3 : 2, labelScale: 1, gap: 6 }), path.join(ROOT, "assets", "preview", filter ? "props_a_zoom.png" : "props_a_preview.png"));
  console.log(`atlas ${W}x${H}, ${Object.keys(sorted).length} sprite entries`);
}
main();
