// Prop drawing kit for gen_props_b.js (3/4 top-down, light from top-left).
// All ramps are 6 packed colors dark->light; index 0 is reserved for outlines.
"use strict";
const P = require("./pixel.js");
const S = require("./style.js");

const OWN = new Map(); // color -> ramp
const reg = (r) => {
  r.forEach((c) => { if (!OWN.has(c)) OWN.set(c, r); });
  return r;
};
for (const k of Object.keys(S)) if (Array.isArray(S[k])) reg(S[k]);
const mk = (hue, sat = 0.55, l0 = 0.16, l1 = 0.68, shift = 35) => reg(P.hueRamp(6, { hue, sat, light: [l0, l1], shift }));

const R = {
  wood: S.wood, woodL: S.woodLight, stone: S.stone, rock: S.rock, iron: S.iron, brass: S.brass,
  plaster: S.plaster, brick: S.brick, thatch: S.thatch, roofRed: S.roofRed, roofTeal: S.roofTeal,
  roofOrange: S.roofOrange, roofBlue: S.roofBlue, leaf: S.leaf, leafWarm: S.leafWarm, grass: S.grass,
  dirt: S.dirt, sand: S.sand, water: S.water, clay: S.clay,
  woodDark: mk(20, 0.4, 0.1, 0.46, 30),
  woodPale: mk(38, 0.38, 0.32, 0.8, 25),
  red: mk(358, 0.62, 0.18, 0.66),
  orange: mk(24, 0.72, 0.2, 0.7),
  yellow: mk(46, 0.75, 0.24, 0.78, 25),
  green: mk(104, 0.42, 0.14, 0.6),
  teal: mk(176, 0.5, 0.14, 0.62),
  blue: mk(214, 0.55, 0.16, 0.66),
  purple: mk(282, 0.42, 0.16, 0.64),
  pink: mk(336, 0.58, 0.26, 0.78, 25),
  cream: mk(42, 0.45, 0.4, 0.9, 20),
  white: mk(215, 0.18, 0.42, 0.95, 20),
  canvas: mk(40, 0.3, 0.32, 0.86, 25),
  leather: mk(22, 0.5, 0.16, 0.56, 30),
  hide: mk(30, 0.42, 0.28, 0.72, 25),
  hay: mk(46, 0.62, 0.26, 0.76, 25),
  black: mk(230, 0.18, 0.08, 0.4, 20),
  cheese: mk(44, 0.78, 0.3, 0.8, 25),
  meat: mk(356, 0.55, 0.22, 0.7, 25),
  glowBlue: mk(190, 0.75, 0.3, 0.92, 25),
  marble: mk(220, 0.08, 0.38, 0.9, 15),
  green2: mk(140, 0.38, 0.16, 0.6),
  slate: mk(160, 0.18, 0.1, 0.36, 20),
  rope: mk(36, 0.45, 0.28, 0.74, 25),
  copper: mk(18, 0.6, 0.2, 0.66, 30),
};
const FIRE = [[110, 24, 20], [196, 54, 22], [246, 122, 32], [255, 196, 70], [255, 244, 200]];

// value 0..1 -> ramp color (indices 1..5), thin dither strips at band edges
const ix = (v, x, y, strip = 0.3) => 1 + P.band(P.clamp(v), 5, x, y, strip);
const C = (r, v, x, y, d = 0, strip) => r[Math.max(1, Math.min(5, ix(v, x, y, strip) + d))];

const newBuf = (w, h) => new P.Buf(w, h);

// fill pixels in bbox where test passes; col(x,y) returns a color or null
function area(b, x0, y0, x1, y1, test, col) {
  for (let y = Math.floor(y0); y < Math.ceil(y1); y++)
    for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
      if (test && !test(x, y)) continue;
      const c = col(x, y);
      if (c != null) b.pset(x, y, c);
    }
}

// Box in 3/4 view. (x, y) = left, ground line (rows y-h..y-1 front face; y-h-d..y-h-1 top face).
function box(b, o) {
  const { x, y, w, h, d, r } = o;
  const top = o.top ?? 0.78, front = o.front ?? 0.42, g = o.grain ?? 0;
  const gr = (px, py) => (g ? (P.fbm(px * 0.09, py * 0.7, 2, o.seed ?? 3) - 0.5) * g : 0);
  const rt = o.rTop || r;
  if (d > 0)
    area(b, x, y - h - d, x + w, y - h, o.topTest, (px, py) => {
      let dd = 0;
      if (o.topSeams && o.topSeams((px - x), (py - (y - h - d)))) dd = -1;
      return C(rt, top - 0.16 * ((px - x) / w) + 0.06 * ((py - (y - h - d)) / d) + gr(px, py), px, py, dd);
    });
  if (h > 0)
    area(b, x, y - h, x + w, y, o.frontTest, (px, py) => {
      const i = px - x, j = py - (y - h);
      let dd = 0;
      if (j === 0 && o.edge !== false && d > 0) dd = 1;
      if (o.seams && o.seams(i, j)) dd = -1;
      return C(r, front - 0.14 * (i / w) - 0.12 * (j / h) + gr(px, py), px, py, dd);
    });
}

// vertical cylinder; (cx, y) bottom centre ground point
function cyl(b, o) {
  const { cx, y, rx, h, r } = o, ry = o.ry ?? Math.max(1, rx * 0.5);
  const yTop = y - ry - h; // centre of top ellipse
  const bulge = o.bulge || 0;
  for (let py = Math.floor(yTop); py < y; py++) {
    const tt = P.clamp((py - yTop) / Math.max(1, h)); // 0 at top .. 1 at bottom
    const rr = rx + bulge * Math.sin(Math.PI * tt);
    for (let px = Math.floor(cx - rr - 1); px <= Math.ceil(cx + rr); px++) {
      const nx = (px + 0.5 - cx) / rr;
      if (Math.abs(nx) > 1) continue;
      const bot = y - ry + ry * Math.sqrt(1 - nx * nx);
      if (py + 0.5 > bot) continue;
      const lam = P.clamp(-0.6 * nx + 0.8 * Math.sqrt(1 - nx * nx));
      let v = (o.lo ?? 0.12) + (o.span ?? 0.72) * lam - 0.08 * tt;
      let rr2 = r, dd = 0;
      if (o.bands) for (const bd of o.bands) if (py - yTop >= bd[0] && py - yTop < bd[1]) { rr2 = bd[2] || r; if (!bd[2]) dd = -1; }
      if (o.staves && o.staves(nx, py)) dd -= 1;
      b.pset(px, py, C(rr2, v, px, py, dd));
    }
  }
  if (o.top !== false) {
    const tr = o.rTop || r;
    ellipse(b, cx, yTop, rx + (bulge ? 0 : 0), ry, (px, py) => {
      const nx = (px + 0.5 - cx) / rx, ny = (py + 0.5 - yTop) / ry;
      if (o.inner && nx * nx / (o.inner * o.inner) + ny * ny / (o.inner * o.inner) < 1) return o.innerCol ? o.innerCol(px, py, nx, ny) : C(tr, 0.15 + 0.25 * (ny + 1) / 2, px, py);
      return C(tr, (o.topV ?? 0.82) - 0.15 * nx - 0.1 * ny, px, py);
    });
  }
}

function ellipse(b, cx, cy, rx, ry, col) {
  for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py++)
    for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
      const dx = (px + 0.5 - cx) / rx, dy = (py + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) {
        const c = col(px, py, dx, dy);
        if (c != null) b.pset(px, py, c);
      }
    }
}

function poly(b, pts, col) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [px, py] of pts) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
  for (let py = Math.floor(y0); py <= Math.ceil(y1); py++)
    for (let px = Math.floor(x0); px <= Math.ceil(x1); px++)
      if (P.inPoly(px + 0.5, py + 0.5, pts)) {
        const c = typeof col === "function" ? col(px, py) : col;
        if (c != null) b.pset(px, py, c);
      }
}

// vertical post, w px wide, lit from the left
function post(b, x, y0, y1, w, r, o = {}) {
  const shades = { 1: [3], 2: [4, 2], 3: [4, 3, 2], 4: [4, 3, 3, 2], 5: [4, 4, 3, 3, 2], 6: [5, 4, 3, 3, 2, 2] }[w] || [4, 3, 2];
  for (let py = Math.round(y0); py < Math.round(y1); py++)
    for (let i = 0; i < w; i++) {
      let k = shades[i] + (o.d || 0);
      if (o.capTop && py === Math.round(y0)) k = Math.min(5, k + 1);
      b.pset(x + i, py, r[Math.max(1, Math.min(5, k))]);
    }
}
// horizontal beam th px thick (top row lit)
function beam(b, x0, x1, y, th, r, o = {}) {
  const shades = { 1: [3], 2: [4, 2], 3: [5, 3, 2], 4: [5, 4, 3, 2], 5: [5, 4, 3, 3, 2] }[th];
  for (let j = 0; j < th; j++) for (let px = Math.round(x0); px < Math.round(x1); px++) b.pset(px, y + j, r[Math.max(1, Math.min(5, shades[j] + (o.d || 0)))]);
}
// diagonal rod, w px thick, upper/left side lighter
function rod(b, x0, y0, x1, y1, r, w = 2, o = {}) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  // normal pointing up-left gets light
  const s = nx * -0.6 + ny * -0.8 > 0 ? 1 : -1;
  const n = Math.ceil(L * 2);
  for (let k = 0; k < w; k++) {
    const off = (k - (w - 1) / 2) * s; // k=0 on lit side
    const kk = w === 1 ? 3 : w === 2 ? [4, 2][k] : [4, 3, 2, 2][Math.min(k, 3)];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.pset(x0 + dx * t + nx * off, y0 + dy * t + ny * off, r[Math.max(1, Math.min(5, kk + (o.d || 0)))]);
    }
  }
}
// sphere-ish lit body via P.solid using ramp[1..5]
function solid(b, prims, r, o = {}) {
  P.solid(b, prims, r.slice(1), { k: 0.8, ambient: 0.3, ...o });
}

// Auto outline: transparent pixels 4-adjacent to opaque get the darkest step of that neighbour's ramp.
function outline(b, o = {}) {
  const W = b.w, H = b.h, src = b.px.slice();
  const dark = (c) => {
    const r = OWN.get(c);
    if (r) return r[0];
    const [cr, cg, cb] = P.unpack(c);
    return P.col(P.mix([cr, cg, cb], [24, 18, 44], 0.72));
  };
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (src[y * W + x] >>> 24) continue;
      let best = 0;
      for (const [dx, dy] of nb) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const c = src[ny * W + nx];
        if (c >>> 24 === 255) { best = c; if (dy === -1 || dx === -1) break; }
      }
      if (best) b.px[y * W + x] = dark(best);
    }
  // inner contour: optional — darken pixels whose colour belongs to a different ramp than the pixel above-left
  return b;
}

// Inner separation line between two materials: pixel becomes its own ramp[1] where the pixel above is a different ramp (for overlaps)
function innerEdges(b, which = (c) => true) {
  const W = b.w, H = b.h, src = b.px.slice();
  for (let y = 1; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = src[y * W + x], u = src[(y - 1) * W + x];
      if (!(c >>> 24) || !(u >>> 24)) continue;
      const rc = OWN.get(c), ru = OWN.get(u);
      if (rc && ru && rc !== ru && which(c, u)) b.px[y * W + x] = rc[Math.max(0, rc.indexOf(c) - 1)];
    }
}

// Looping flame (seamless over T frames) — value field with bands, brightest small at base
function flame(b, cx, ground, t, T, o = {}) {
  const H = o.h ?? 30, Wd = o.w ?? 10, cols = (o.cols || FIRE).map(P.col), n = cols.length, sp = o.speed ?? 0.9;
  for (let py = Math.floor(ground - H * 1.3); py <= ground + 1; py++) {
    const h = (ground - py) / H;
    if (h < -0.06 || h > 0.98) continue;
    const prof = Math.pow(Math.max(0, 1 - h * 0.85), 0.9) * Math.sqrt(P.clamp((h + 0.1) / 0.2));
    const hw = Math.max(0.6, Wd * prof);
    const sway = (P.loopNoise(h * 1.2, 0, t, T, 0.6, 2, 7) - 0.5) * (o.swayAmp ?? 5) * h * h;
    for (let px = Math.floor(cx - Wd * 1.3 - 6); px <= Math.ceil(cx + Wd * 1.3 + 6); px++) {
      const sx = px - sway, dx = (sx + 0.5 - cx) / hw;
      const nz = P.loopNoise(sx * (o.fx ?? 0.22), py * (o.fy ?? 0.16), t, T, sp, 3, o.seed ?? 1);
      const v = 1 - h * 1.05 - dx * dx * 0.75 + (nz - 0.5) * (o.rough ?? 1.4) * (0.3 + h);
      if (v <= 0.05) continue;
      b.pset(px, py, cols[P.ditherIndex(P.clamp(v * 1.05), n, px, py, 0.4)]);
    }
  }
}

// soft additive glow (for emissive things) — blends toward a colour by radial falloff, banded
function glow(b, cx, cy, rad, rgb, amt = 0.6, onlyOpaque = false) {
  for (let py = Math.floor(cy - rad); py <= Math.ceil(cy + rad); py++)
    for (let px = Math.floor(cx - rad); px <= Math.ceil(cx + rad); px++) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) / rad;
      if (d >= 1) continue;
      const k = P.band(1 - d, 4, px, py, 0.35) / 3;
      if (k <= 0) continue;
      const c = b.get(px, py);
      if (!(c >>> 24)) { if (onlyOpaque) continue; else continue; }
      const nc = P.col(P.mix(P.unpack(c), rgb, k * amt));
      b.pset(px, py, nc);
    }
}

module.exports = { P, S, R, FIRE, mk, reg, OWN, ix, C, newBuf, area, box, cyl, ellipse, poly, post, beam, rod, solid, outline, innerEdges, flame, glow };
