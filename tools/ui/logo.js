// Title logo: custom chunky letterforms, hue-shifted chrome ramps, bevel, extrusion, outline, drop shadow,
// ornaments (hammer, heart, seedling, needle and thread). Also builds the shimmer mask.
"use strict";
const { P, M, SD, renderIcon, rgba, hex, mixc, R6 } = require("./engine.js");
const { circle: C, ellipse: E, box: B, seg: S, poly: Y, path: PA, union: U, sub: SU, inter: I, rot: RO } = SD;

// ---------------------------------------------------------------- glyphs
const g = (rows) => rows.trim().split(/\s+/).map((r) => [...r].map((c) => (c === "#" ? 1 : 0)));

// BIG: cap 16, vertical stroke 4, horizontal stroke 3
const BIG = {
  C: g(`
...#########..
.############.
##############
#####....#####
####......###.
####..........
####..........
####..........
####..........
####..........
####..........
####......###.
#####....#####
##############
.############.
...#########..`),
  A: g(`
...########...
.############.
##############
#####....#####
####......####
####......####
####......####
####......####
##############
##############
##############
####......####
####......####
####......####
####......####
###........###`),
  O: g(`
...########...
.############.
##############
#####....#####
####......####
####......####
####......####
####......####
####......####
####......####
####......####
####......####
#####....#####
##############
.############.
...########...`),
  T: g(`
.############.
##############
##############
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....
.....####.....`),
};
// N built from stems + a thick diagonal
BIG.N = (() => {
  const rows = [];
  for (let r = 0; r < 16; r++) {
    const row = Array(14).fill(0);
    for (let x = 0; x < 4; x++) row[x] = 1, row[10 + x] = 1;
    const c = 1.6 + (r * 10.8) / 15;
    for (let x = Math.round(c - 2); x <= Math.round(c + 1.6); x++) if (x >= 0 && x < 14) row[x] = 1;
    rows.push(row);
  }
  rows[0][13] = 0; rows[15][0] = 0; rows[0][10] = 1;
  rows[15][0] = 0;
  return rows;
})();

// MID: cap 11, stroke 3, bars 2
const MID = {
  R: g(`
########..
#########.
###...####
###....###
###...####
#########.
########..
###..###..
###...###.
###....###
###....###`),
  E: g(`
#########
#########
###......
###......
#######..
#######..
###......
###......
###......
#########
#########`),
  P: g(`
########..
#########.
###...####
###....###
###...####
#########.
########..
###.......
###.......
###.......
###.......`),
  L: g(`
###......
###......
###......
###......
###......
###......
###......
###......
###......
#########
#########`),
  A: g(`
..######..
.########.
####..####
###....###
###....###
##########
##########
###....###
###....###
###....###
###....###`),
  C: g(`
..#######.
.#########
####....##
###.......
###.......
###.......
###.......
###.......
####....##
.#########
..#######.`),
};

// SMALL: cap 7, stroke 2
const SMALL = {
  T: g(`
######
######
..##..
..##..
..##..
..##..
..##..`),
  H: g(`
##..##
##..##
##..##
######
##..##
##..##
##..##`),
  I: g(`
##
##
##
##
##
##
##`),
  N: g(`
##...##
###..##
####.##
##.####
##..###
##...##
##...##`),
  G: g(`
.#####.
##...##
##.....
##..###
##...##
##...##
.#####.`),
  S: g(`
.#####
##....
##....
.####.
....##
....##
#####.`),
  A: g(`
.####.
##..##
##..##
######
##..##
##..##
##..##`),
};

// ---------------------------------------------------------------- masks
class Mask {
  constructor(w, h) { this.w = w; this.h = h; this.a = new Uint8Array(w * h); }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.a[y * this.w + x]; }
  set(x, y, v = 1) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.a[y * this.w + x] = v; }
  clone() { const m = new Mask(this.w, this.h); m.a.set(this.a); return m; }
  or(o, dx = 0, dy = 0) { for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (o.a[y * o.w + x]) this.set(x + dx, y + dy, o.a[y * o.w + x]); return this; }
  dilate(corners = false) {
    const m = this.clone();
    const d = corners ? [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.a[y * this.w + x]) for (const [a, b] of d) if (this.get(x + a, y + b)) { m.a[y * this.w + x] = 1; break; }
    return m;
  }
  minus(o) { const m = this.clone(); for (let i = 0; i < m.a.length; i++) if (o.a[i]) m.a[i] = 0; return m; }
  shift(dx, dy) { const m = new Mask(this.w, this.h); for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.a[y * this.w + x]) m.set(x + dx, y + dy, this.a[y * this.w + x]); return m; }
}

// lay out a word; returns mask (value = letter index + 1) plus per-letter top rows
function word(font, text, opt = {}) {
  const gap = opt.gap ?? 2, sp = opt.space ?? 4, arch = opt.arch ?? [];
  const H = Math.max(...Object.values(font).map((r) => r.length)) + (opt.pad ?? 0) * 2 + Math.max(0, ...arch);
  let W = 0;
  for (const ch of text) W += ch === " " ? sp : font[ch][0].length + gap;
  W -= gap;
  const m = new Mask(W, H), tops = [];
  let x = 0, li = 0;
  for (const ch of text) {
    if (ch === " ") { x += sp; continue; }
    const gl = font[ch], dy = arch[li] ?? 0;
    for (let r = 0; r < gl.length; r++) for (let c = 0; c < gl[r].length; c++) if (gl[r][c]) m.set(x + c, r + dy, li + 1);
    tops.push({ x, y: dy, w: gl[0].length, h: gl.length, ch });
    x += gl[0].length + gap;
    li++;
  }
  return { m, tops, w: W, h: H };
}

// ---------------------------------------------------------------- chrome face shading
// ramp: dark->light (8). The face has a bright upper half, a crisp "horizon" just below middle, and a reflected
// warm lower half. Bevel: lit rim on the top-left edge, a shaded step on the bottom-right edge.
function shadeFace(buf, m, ox, oy, ramp, opt = {}) {
  const n = ramp.length, cap = opt.cap, hz = opt.horizon ?? 0.52;
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const li = m.a[y * m.w + x];
      if (!li) continue;
      const top = opt.tops[li - 1].y, t = (y - top) / (cap - 1);
      let v = t < hz ? 0.98 - (t / hz) * 0.32 : 0.3 + ((t - hz) / (1 - hz)) * 0.36;
      const up = m.get(x, y - 1) === li, lf = m.get(x - 1, y) === li, dn = m.get(x, y + 1) === li, rt = m.get(x + 1, y) === li;
      let k = P.band(P.clamp(v), n, x + ox, y + oy, 0.3);
      if (!up || !lf) k += 1;
      if (!up && !lf) k += 1;
      if ((!dn || !rt) && up && lf) k -= 1;
      k = Math.max(1, Math.min(n - 1, k));
      buf.pset(ox + x, oy + y, ramp[k]);
    }
}

// one decorated line of letters drawn into `buf` at (ox, oy)
function plate(buf, wd, ox, oy, st) {
  const { m } = wd, depth = st.depth;
  const W = m.w + 6, H = m.h + depth + 6, L = new Mask(W, H);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x]) L.set(x + 3, y + 3, 1);
  let ext = new Mask(W, H);
  for (let d = 1; d <= depth; d++) ext.or(L.shift(0, d).minus(L).minus(ext).clone(), 0, 0);
  const body = L.clone().or(ext), out1 = body.dilate(true).minus(body);
  const out2 = st.outer ? body.or(out1).dilate(false).minus(body).minus(out1) : null;
  const X = ox - 3, Yo = oy - 3;
  if (out2) for (let i = 0; i < out2.a.length; i++) if (out2.a[i]) buf.pset(X + (i % W), Yo + ((i / W) | 0), st.outer);
  for (let i = 0; i < out1.a.length; i++) if (out1.a[i]) buf.pset(X + (i % W), Yo + ((i / W) | 0), st.outline);
  // extrusion: depth bands, lit from the left
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!ext.get(x, y)) continue;
      let d = 0;
      while (d < depth && !L.get(x, y - d - 1)) d++;
      let k = Math.min(st.ext.length - 1, d);
      if (!ext.get(x - 1, y) && !L.get(x - 1, y)) k = Math.max(0, k - 1);
      buf.pset(X + x, Yo + y, st.ext[st.ext.length - 1 - k]);
    }
  shadeFace(buf, m, ox, oy, st.ramp, { cap: st.cap, tops: wd.tops, horizon: st.horizon });
  return { mask: L, body: body.or(out1), X, Y: Yo };
}

// ---------------------------------------------------------------- ramps for the logo
const RAMP = {
  gold: [hex("#4a1d1c"), hex("#8a3a1a"), hex("#c06a1c"), hex("#e2961f"), hex("#f2bd33"), hex("#fadb63"), hex("#fff09e"), hex("#fffbe0")],
  goldExt: [hex("#3a1420"), hex("#5c2224"), hex("#7f3524"), hex("#a14c22")],
  emerald: [hex("#0f2e2c"), hex("#0f5146"), hex("#14785a"), hex("#22a066"), hex("#46c46e"), hex("#82df7a"), hex("#c4f29a"), hex("#effccd")],
  emeraldExt: [hex("#10202c"), hex("#123a3c"), hex("#165246")],
  ivory: [hex("#3c2430"), hex("#6e4a46"), hex("#a47b5e"), hex("#cfa77a"), hex("#e8cb98"), hex("#f6e4b8"), hex("#fff4d8"), hex("#fffdf2")],
  ivoryExt: [hex("#2a1828"), hex("#4a2c36")],
  ai: [hex("#16203a"), hex("#22385e"), hex("#2f5c84"), hex("#3f86a6"), hex("#5eb0c2"), hex("#8fd4d6"), hex("#c8f0ea"), hex("#f2fffb")],
  aiExt: [hex("#121a32"), hex("#1c2c4a")],
  outline: hex("#24101c"),
  outer: hex("#fff3d6"),
};

// ---------------------------------------------------------------- ornaments (small SDF icons)
const HEART = `
.###...###.
#####.#####
###########
###########
###########
.#########.
..#######..
...#####...
....###....
.....#.....`;
const ORN = {
  hammer: () => renderIcon(17, [
    { s: S(2.6, 15, 10.4, 7.2, 1.25, 1.05), m: M.wood, r: 1.2 },
    { s: RO(U(B(5.2, 2.2, 15.6, 6.6, 0.5), Y([[5.2, 2.6], [3.2, 3.4], [3.2, 5.4], [5.2, 6.2]], 0.3)), 10.4, 4.4, Math.PI / 4), m: M.iron, r: 1.4 },
    { s: RO(B(14, 2.2, 15.6, 6.6, 0.4), 10.4, 4.4, Math.PI / 4), m: M.iron, r: 0.6, tone: 1, line: false },
  ], { unit: 17 }),
  heart: () => renderIcon(13, [
    { s: SD.mask(HEART, 1, 1.5), m: M.red, r: 3.2 },
    { s: SD.mask(["##", ".#"], 3, 3.5), m: M.red, idx: 5, line: false },
  ], { unit: 13 }),
  sprout: () => renderIcon(11, [
    { s: PA([[4.4, 16], [4.4, 9], [5, 6.4]], 0.6), m: M.leaf, r: 0.5, tone: -0.4, w: 2 },
    { s: E(2.4, 6.0, 2.5, 1.45, 0.55), m: M.leaf, r: 1.1, tone: 0.2 },
    { s: E(7.2, 4.2, 3.0, 1.6, -0.6), m: M.leaf, r: 1.1, tone: 0.7 },
    { s: S(1.4, 4.6, 3.6, 5.8, 0.18), m: M.leaf, idx: 2, line: false, only: 99 },
  ], { unit: 11, h: 16 }),
  seedling: () => renderIcon(12, [
    { s: PA([[6, 12], [6, 7.2], [6.4, 5.6]], 0.55), m: M.leaf, r: 0.5, tone: -0.6, w: 2 },
    { s: E(3.4, 4.8, 2.9, 1.6, 0.42), m: M.leaf, r: 1.2, tone: 0.3 },
    { s: E(9.0, 3.6, 3.0, 1.7, -0.5), m: M.leaf, r: 1.2, tone: 0.6 },
    { s: S(1.6, 4.0, 5.4, 5.8, 0.2), m: M.leaf, idx: 2, line: false, only: 99 },
  ], { unit: 12 }),
  needle: () => renderIcon(32, [
    { s: PA([[0.4, 13.6], [2.2, 12.8], [3.6, 10.8], [4.2, 10.2]], 0.55), m: M.red, r: 0.4, tone: 0.6, w: 3 },
    { s: RO(SU(S(1.0, 10, 19.4, 10, 1.45, 0.22), E(3.7, 10, 1.9, 0.5)), 10, 10, -0.42), m: M.steel, r: 0.9, tone: 0.6 },
    { s: RO(S(6.5, 9.4, 17.0, 9.6, 0.28), 10, 10, -0.42), m: M.steel, idx: 5, line: false },
    { s: PA([[4.0, 10.4], [5.2, 12.0], [6.8, 12.8]], 0.55), m: M.red, r: 0.4, tone: 0.6, w: 3 },
  ], { unit: 20 }),
  spark: (r = 3) => {
    const b = new P.Buf(r * 2 + 1, r * 2 + 1), c = r;
    const W = hex("#fffbe0"), Yc = hex("#ffe27a");
    for (let i = -r; i <= r; i++) { b.pset(c + i, c, Math.abs(i) <= 1 ? W : Yc); b.pset(c, c + i, Math.abs(i) <= 1 ? W : Yc); }
    return b;
  },
};

// ---------------------------------------------------------------- full lockup
function buildLogo() {
  const big = word(BIG, "CANNOT", { gap: 2, arch: [2, 1, 0, 0, 1, 2] });
  const mid = word(MID, "REPLACE", { gap: 2 });
  const sml = word(SMALL, "THINGS AI", { gap: 1, space: 5 });
  const W = 150, H = 84;
  const buf = new P.Buf(W, H);
  const cx = (w) => Math.round((W - w) / 2);
  const pos = { sml: [cx(sml.w), 6], big: [cx(big.w), 20], mid: [cx(mid.w), 47] };
  const top = new P.Buf(W, H); // letters + ornaments, shadow added under afterwards

  const midR = plate(top, mid, pos.mid[0], pos.mid[1], { ramp: RAMP.emerald, ext: RAMP.emeraldExt, depth: 3, outline: RAMP.outline, cap: 11 });
  // running stitch under REPLACE, ending in a threaded needle
  const sy = pos.mid[1] + 17, sx0 = pos.mid[0] - 6, sx1 = pos.mid[0] + mid.w + 2;
  const st = new Mask(W, H);
  const cyx = (x) => sy + Math.round(-1.6 * (1 - ((x - (sx0 + sx1) / 2) / ((sx1 - sx0) / 2)) ** 2));
  for (let x = sx0; x <= sx1; x++) if ((x - sx0) % 6 < 4) st.set(x, cyx(x));
  const sto = st.dilate(true).minus(st);
  for (let i = 0; i < sto.a.length; i++) if (sto.a[i]) top.pset(i % W, (i / W) | 0, RAMP.outline);
  for (let i = 0; i < st.a.length; i++) if (st.a[i]) top.pset(i % W, (i / W) | 0, ((i % W) - sx0) % 6 === 0 ? M.red[3] : M.red[4]);
  // knot
  top.pset(sx0 - 1, sy - 1, RAMP.outline); top.pset(sx0 - 2, sy, RAMP.outline); top.pset(sx0 - 1, sy + 1, RAMP.outline); top.pset(sx0 - 1, sy, M.red[3]);
  const nd = ORN.needle();
  top.sprite(nd, sx1 - 9, sy - 22);

  const bigR = plate(top, big, pos.big[0], pos.big[1], { ramp: RAMP.gold, ext: RAMP.goldExt, depth: 4, outline: RAMP.outline, cap: 16 });
  // seedling growing out of the L, leaves overlapping the gold line
  const tl = mid.tops[3];
  top.sprite(ORN.sprout(), pos.mid[0] + tl.x + 1, pos.mid[1] - 7);
  // THINGS in ivory, AI in cool steel
  const things = { m: new Mask(sml.w, sml.h), tops: sml.tops }, ai = { m: new Mask(sml.w, sml.h), tops: sml.tops };
  for (let i = 0; i < sml.m.a.length; i++) { const v = sml.m.a[i]; if (v) (v <= 6 ? things : ai).m.a[i] = v; }
  plate(top, things, pos.sml[0], pos.sml[1], { ramp: RAMP.ivory, ext: RAMP.ivoryExt, depth: 2, outline: RAMP.outline, cap: 7 });
  plate(top, ai, pos.sml[0], pos.sml[1], { ramp: RAMP.ai, ext: RAMP.aiExt, depth: 2, outline: RAMP.outline, cap: 7 });

  // ornaments flanking the top line
  top.sprite(ORN.hammer(), pos.sml[0] - 20, pos.sml[1] - 5);
  top.sprite(ORN.heart(), pos.sml[0] + sml.w + 5, pos.sml[1] - 3);
  // sparkles on the gold
  top.sprite(ORN.spark(2), pos.big[0] + big.tops[0].x + 1, pos.big[1] + big.tops[0].y - 1);
  top.sprite(ORN.spark(3), pos.big[0] + big.tops[4].x + 9, pos.big[1] + big.tops[4].y - 2);

  // glow mask: letter faces only
  const glow = new P.Buf(W, H);
  const faceCols = new Set([...RAMP.gold, ...RAMP.emerald, ...RAMP.ivory, ...RAMP.ai]);
  // derive from masks directly for exactness
  const addFace = (wd, ox, oy) => { for (let y = 0; y < wd.m.h; y++) for (let x = 0; x < wd.m.w; x++) if (wd.m.a[y * wd.m.w + x]) glow.pset(ox + x, oy + y, rgba(255, 255, 255)); };
  addFace(big, ...pos.big); addFace(mid, ...pos.mid); addFace(sml, ...pos.sml);

  // soft drop shadow: offset silhouette, two alpha steps
  const sil = new Mask(W, H);
  for (let i = 0; i < top.px.length; i++) if (top.px[i] >>> 24) sil.a[i] = 1;
  const core = sil.shift(2, 3), soft = core.dilate(true);
  for (let i = 0; i < W * H; i++) {
    if (core.a[i]) buf.px[i] = rgba(20, 8, 24, 120);
    else if (soft.a[i]) buf.px[i] = rgba(20, 8, 24, 56);
  }
  for (let i = 0; i < W * H; i++) if (top.px[i] >>> 24) buf.px[i] = top.px[i];
  // crop to content (+1 margin), apply same crop to glow
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (buf.px[y * W + x] >>> 24) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
  return { logo: P.crop(buf, x0, y0, x1 - x0 + 1, y1 - y0 + 1), glow: P.crop(glow, x0, y0, x1 - x0 + 1, y1 - y0 + 1) };
}

module.exports = { buildLogo, BIG, MID, SMALL, RAMP, ORN, Mask };
