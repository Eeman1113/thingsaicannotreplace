// Nature atlas: trees, plants, rocks, props and small FX sprites.
// node tools/gen_nature.js  ->  assets/nature.png, assets/nature.json, assets/preview/nature_preview.png
"use strict";
const fs = require("fs");
const path = require("path");
const P = require("./pixel.js");

const ROOT = path.join(__dirname, "..");
const OUTDIR = path.join(ROOT, "assets");
const PREV = path.join(OUTDIR, "preview");
fs.mkdirSync(PREV, { recursive: true });

// ---------------------------------------------------------------- helpers
const rgba = (r, g, b, a = 255) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
const unp = (c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24];
const H = (n, hue, sat, light, shift = 40, satDrop) => P.hueRamp(n, { hue, sat, light, shift, satDrop });
const A = (c) => c >>> 24;
const buf = (w, h) => new P.Buf(w, h);

// outline colours: every ramp registers colour -> [lit-side outline, shade-side outline]
const OUT = new Map();
const reg = (ramp, lit = 1, dark = 0) => {
  for (const c of ramp) if (!OUT.has(c)) OUT.set(c, [ramp[Math.min(lit, ramp.length - 1)], ramp[dark]]);
  return ramp;
};
const darken = (c, k) => {
  const [r, g, b] = unp(c);
  const [h, s, l] = P.toHsl([r, g, b]);
  const d = ((240 - h + 540) % 360) - 180;
  return P.col(P.hsl(h + Math.sign(d) * Math.min(Math.abs(d), 25), Math.min(1, s * 0.95), l * k));
};
const outlineCol = (c, lit) => (OUT.has(c) ? OUT.get(c)[lit ? 0 : 1] : darken(c, lit ? 0.62 : 0.42));

// 1px outline from each neighbour's own ramp, lit (top-left) side lighter. Grows buffer by 1 on each side.
function outlineAuto(b, opt = {}) {
  const W = b.w + 2, Hh = b.h + 2, o = buf(W, Hh);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) o.px[(y + 1) * W + x + 1] = b.px[y * b.w + x];
  const src = o.px.slice();
  const S = (x, y) => (x >= 0 && y >= 0 && x < W && y < Hh && A(src[y * W + x]) === 255 ? src[y * W + x] : 0);
  for (let y = 0; y < Hh; y++)
    for (let x = 0; x < W; x++) {
      if (A(src[y * W + x])) continue;
      const r = S(x + 1, y), d = S(x, y + 1), l = S(x - 1, y), u = S(x, y - 1);
      if (!(r || d || l || u)) continue;
      const lit = (r || d) && !(l || u) && !opt.allDark;
      o.px[y * W + x] = outlineCol(u || l || r || d, lit);
    }
  return o;
}

function bounds(frames) {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (const f of frames)
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++)
        if (A(f.px[y * f.w + x])) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
}
function crop(b, x, y, w, h) {
  const o = buf(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const sx = x + i, sy = y + j;
    if (sx >= 0 && sy >= 0 && sx < b.w && sy < b.h) o.px[j * w + i] = b.px[sy * b.w + sx];
  }
  return o;
}

const SPR = [];
// frames drawn in buffer coords; anchor (ax, ay) in the same coords
function add(name, frames, ax, ay, ex = {}) {
  if (!Array.isArray(frames)) frames = [frames];
  if (frames.length > 1 && frames.every((f) => f.px.every((c, i) => c === frames[0].px[i]))) { frames = [frames[0]]; ex = { ...ex, fps: undefined }; }
  if (!ex.noOutline) { frames = frames.map((f) => outlineAuto(f, ex)); ax += 1; ay += 1; }
  const bb = bounds(frames);
  const x0 = Math.min(bb.x0, ax), y0 = Math.min(bb.y0, ay), x1 = Math.max(bb.x1, ax), y1 = Math.max(bb.y1, ay);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  frames = frames.map((f) => crop(f, x0, y0, w, h));
  SPR.push({ name, frames, ax: ax - x0, ay: ay - y0, kind: ex.kind || "prop", fps: ex.fps, foot: ex.foot, light: ex.light && { ...ex.light, x: ex.light.x - x0 + (ex.noOutline ? 0 : 1), y: ex.light.y - y0 + (ex.noOutline ? 0 : 1) }, fx: ex.fx });
}

// colour sets: which pixels of a buffer belong to a ramp
const inSet = (ramp) => { const s = new Set(ramp); return (c) => s.has(c); };
const idxOf = (ramp) => { const m = new Map(ramp.map((c, i) => [c, i])); return (c) => (m.has(c) ? m.get(c) : -1); };

// wind frames: still + moved render -> leafFlicker
function windFrames(draw, w, h, n = 3, density = 0.12) {
  const still = buf(w, h), moved = buf(w, h);
  draw(still, null);
  draw(moved, { phase: 0.25, amp: 1.3, flutter: 0.4 });
  return P.leafFlicker(still, moved, n, { density });
}

// ---------------------------------------------------------------- palettes
const LEAF = {
  oak: reg(H(7, 100, 0.44, [0.13, 0.58], 42)),
  oakWarm: reg(H(7, 90, 0.46, [0.14, 0.6], 42)),
  forest: reg(H(7, 122, 0.36, [0.08, 0.44], 42)),
  birch: reg(H(7, 82, 0.46, [0.16, 0.62], 38)),
  willow: reg(H(7, 88, 0.4, [0.15, 0.62], 38)),
  pine: reg(H(7, 146, 0.32, [0.11, 0.5], 40)),
  palm: reg(H(7, 96, 0.44, [0.12, 0.56], 42)),
  acacia: reg(H(7, 80, 0.38, [0.13, 0.54], 42)),
  olive: reg(H(6, 88, 0.24, [0.2, 0.66], 35)),
  cherry: reg(H(7, 338, 0.58, [0.36, 0.86], 35)),
  orangeT: reg(H(7, 112, 0.4, [0.09, 0.5], 42)),
  mangrove: reg(H(7, 110, 0.4, [0.1, 0.52], 42)),
  bamboo: reg(H(7, 86, 0.44, [0.17, 0.62], 38)),
  bush: reg(H(7, 104, 0.42, [0.12, 0.56], 42)),
  hedge: reg(H(7, 114, 0.38, [0.1, 0.5], 42)),
};
const BARK = {
  oak: reg(H(5, 26, 0.4, [0.14, 0.5], 30), 2),
  birch: reg(H(5, 45, 0.08, [0.4, 0.92], 20), 1),
  birchMark: rgba(48, 44, 50),
  pine: reg(H(5, 16, 0.42, [0.14, 0.44], 30), 2),
  palm: reg(H(6, 34, 0.36, [0.2, 0.64], 30), 2),
  baobab: reg(H(6, 24, 0.2, [0.22, 0.62], 30), 2),
  dead: reg(H(5, 30, 0.1, [0.18, 0.62], 25), 2),
  cherry: reg(H(5, 350, 0.26, [0.13, 0.42], 30), 2),
  olive: reg(H(5, 35, 0.16, [0.2, 0.56], 25), 2),
  mangrove: reg(H(5, 24, 0.28, [0.15, 0.48], 30), 2),
  bamboo: reg(H(6, 66, 0.38, [0.24, 0.68], 30), 2),
};
OUT.set(BARK.birchMark, [BARK.birch[0], BARK.birch[0]]);
const NUT = reg(H(5, 48, 0.5, [0.16, 0.5], 25), 2);
const SNOW = reg(H(5, 210, 0.3, [0.66, 0.97], 20), 2);

// ---------------------------------------------------------------- trees
const TREE_FPS = 2.5;
function treeAdd(name, w, h, ax, ay, draw, post, ex = {}) {
  let frames = windFrames(draw, w, h, ex.n ?? 3, ex.density ?? 0.12);
  if (post) frames = frames.map((f, i) => (post(f, i), f));
  add(name, frames, ax, ay, { kind: "tree", fps: TREE_FPS, foot: ex.foot ?? [1, 1], ...ex });
}

// broadleaf crowns: branchTree with extra density
function broadleaf(name, o, ex = {}) {
  const W = o.W, Hh = o.H, x = W / 2, base = Hh - 3;
  treeAdd(name, W, Hh, x, base, (b, wind) => {
    P.branchTree(b, { x, base, cell: 2.2, ambient: 0.3, gain: 1.05, midLeaves: 2, ...o, wind });
  }, ex.post, ex);
}

// sprinkle round fruit on lit-ish leaf pixels of the crown
function fruitify(f, leaf, cols, seed, dens, size = 2) {
  const isLeaf = idxOf(leaf), pts = [];
  for (let y = 2; y < f.h - 2; y++)
    for (let x = 2; x < f.w - 2; x++) {
      const k = isLeaf(f.px[y * f.w + x]);
      if (k < 2 || P.hash(x, y, seed) > dens) continue;
      if (isLeaf(f.px[(y + 2) * f.w + x]) < 0 || isLeaf(f.px[y * f.w + x + 2]) < 0) continue;
      if (pts.some(([a, b2]) => Math.abs(a - x) < 5 && Math.abs(b2 - y) < 5)) continue;
      pts.push([x, y]);
    }
  for (const [x, y] of pts) {
    if (size === 1) { f.px[y * f.w + x] = cols[1]; continue; }
    f.px[y * f.w + x] = cols[2]; f.px[y * f.w + x + 1] = cols[1];
    f.px[(y + 1) * f.w + x] = cols[1]; f.px[(y + 1) * f.w + x + 1] = cols[0];
  }
}

function makeTrees() {
  // oak / broadleaf
  for (let i = 0; i < 3; i++) {
    const leaf = i === 1 ? LEAF.oakWarm : LEAF.oak;
    broadleaf(`oak_big_${i}`, { W: 96, H: 92, trunk: 21 + i * 2, width: 3.6, depth: 4, spread: 0.62, up: 0.12, decay: 0.72, clumpR: [7, 11], tipClumps: 4, cols: leaf, bark: BARK.oak, seed: 11 + i * 7 });
    broadleaf(`oak_med_${i}`, { W: 72, H: 66, trunk: 15 + i, width: 2.7, depth: 4, spread: 0.6, up: 0.15, decay: 0.7, clumpR: [5, 8], tipClumps: 3, cols: leaf, bark: BARK.oak, seed: 31 + i * 5 });
    broadleaf(`oak_small_${i}`, { W: 48, H: 44, trunk: 10 + i, width: 1.9, depth: 3, spread: 0.6, up: 0.2, decay: 0.72, clumpR: [4, 6], tipClumps: 3, cell: 1.9, cols: leaf, bark: BARK.oak, seed: 51 + i * 3 });
  }
  // dense dark forest tree: tall, narrow, many clumps
  for (let i = 0; i < 3; i++)
    broadleaf(`forest_${i}`, { W: 84, H: 100, trunk: 16 + i * 2, width: 3.4, depth: 4, spread: 0.52, up: 0.3, decay: 0.8, clumpR: [7.5, 11], tipClumps: 5, midLeaves: 2, cols: LEAF.forest, bark: BARK.pine, seed: 71 + i * 9 });
  // birch: slender pale trunk with dark marks
  for (let i = 0; i < 3; i++)
    broadleaf(`birch_${i}`, { W: 60, H: 92, trunk: 8 + i * 2, width: 1.9, depth: 5, spread: 0.36, up: 0.4, decay: 0.8, clumpR: [3.2, 5], tipClumps: 3, midLeaves: 4, three: 0.5, hang: 9 + i * 2, hangTo: 92 - 3 - 18 - i * 2, gaps: 0.22, cell: 1.8, cols: LEAF.birch, bark: BARK.birch, seed: 91 + i * 4 }, {
      post: (f) => {
        const isB = inSet(BARK.birch);
        for (let y = 0; y < f.h; y++)
          for (let x = 0; x < f.w; x++) {
            if (!isB(f.px[y * f.w + x])) continue;
            const l = isB(f.px[y * f.w + x - 1]), rr = isB(f.px[y * f.w + x + 1]);
            const row = P.hash(1, y, 300 + i) < 0.22, side = (!l && P.hash(x, y, 311) < 0.9) || (!rr && P.hash(x, y, 312) < 0.5);
            if (row && side) f.px[y * f.w + x] = BARK.birchMark;
          }
      },
    });
  // willow near water: low arching crown + curtains of hanging leaf chains
  for (let i = 0; i < 3; i++) {
    const W = 100, Hh = 82, x = W / 2, base = Hh - 3, L = LEAF.willow;
    treeAdd(`willow_${i}`, W, Hh, x, base, (b, wind) => {
      const r = P.rng(121 + i);
      P.branchTree(b, { x, base, trunk: 17 + i * 2, width: 3.2, depth: 4, spread: 0.85, up: 0.06, decay: 0.66, clumpR: [4, 6], tipClumps: 3, midLeaves: 1, cell: 1.8, cols: L, bark: BARK.oak, seed: 111 + i * 6, ambient: 0.32, gain: 1.04, wind });
      const isL = idxOf(L), low = new Array(W).fill(-1), top = new Array(W).fill(-1);
      for (let xx = 0; xx < W; xx++) for (let y = 0; y < Hh; y++) if (isL(b.px[y * W + xx]) >= 0) { if (top[xx] < 0) top[xx] = y; low[xx] = y; }
      const xs = []; low.forEach((v, k) => v >= 0 && xs.push(k));
      const xl = xs[0], xr = xs[xs.length - 1], cxm = (xl + xr) / 2, hw = (xr - xl) / 2, cl = [];
      for (let c = 0; c < 15; c++) {
        const u = (c + 0.5) / 15, cxp = xl + 2 + u * (xr - xl - 4) + (r() - 0.5) * 2, n = 2 + (r() < 0.5 ? 1 : 0);
        const edge = Math.abs(cxp - cxm) / hw, front = edge < 0.55;
        for (let k = 0; k < n; k++) {
          const sx = cxp + k * 2.3, col = Math.round(P.clamp(sx, xl, xr));
          if (low[col] < 0) continue;
          const y0 = front ? (top[col] + low[col]) / 2 + 2 + r() * 4 : low[col] - 4;
          const len = (base - 6 - y0) * (0.55 + r() * 0.45) * (front ? 0.85 : 1);
          const out = Math.sign(sx - cxm) * edge, ph = r(), z0 = 14 + r() * 4 + (front ? 6 : 0);
          for (let t = 0; t * 1.7 < len; t++) {
            const v = (t * 1.7) / len, sw = wind ? Math.sin(Math.PI * 2 * (wind.phase + ph)) * wind.amp * v * v : 0;
            cl.push({ x: sx + out * v * v * 2.5 + sw, y: y0 + t * 1.7, r: 1.75 - v * 0.45, z: z0 - t * 0.02 });
          }
        }
      }
      P.foliage(b, cl, { cols: L, cell: 1.4, edge: 0.75, seed: 130 + i, ambient: 0.36, gain: 1.04, shadowDist: 2 });
    }, null, { density: 0.1 });
  }
  // pine + snowy pine: drooping tiers
  const conifer = (b, o, wind) => {
    const r = P.rng(o.seed), cl = [], topY = o.base - o.h, cx = o.x;
    P.limb(b, cx, o.base, cx, topY + 3, 1.9, 0.6, BARK.pine);
    const tiers = o.tiers;
    for (let j = 0; j < tiers; j++) {
      const u = j / (tiers - 1), yj = o.base - o.bare - u * (o.h - o.bare - 5), wj = o.rx * Math.pow(1 - u * 0.92, 0.95) * (0.92 + r() * 0.16);
      const steps = Math.max(2, Math.round(wj / 1.7));
      for (let k = -steps; k <= steps; k++) {
        const s = k / steps, ax = Math.abs(s);
        cl.push({ x: cx + s * wj + (r() - 0.5), y: yj - (1 - ax) * 3.2 * (1 - u * 0.5) + ax * ax * 1.6, r: 2.9 - ax * 0.9 + (1 - u) * 0.4, z: j * 1.6 + (1 - ax) * 3 + r() });
      }
      cl.push({ x: cx, y: yj - 4.5 * (1 - u * 0.5), r: 2.6, z: j * 1.6 + 4 });
    }
    cl.push({ x: cx, y: topY + 2, r: 1.7, z: tiers * 1.6 + 4 });
    cl.push({ x: cx, y: topY + 4.5, r: 2.1, z: tiers * 1.6 + 3 });
    P.foliage(b, cl, { cols: LEAF.pine, cell: 2.0, edge: 0.62, seed: o.seed, ambient: 0.3, gain: 1.1, shadowDist: 3, wind });
  };
  for (let i = 0; i < 3; i++) {
    const h = [58, 68, 46][i], rx = [15, 17, 12][i], W = 50, Hh = h + 8;
    const o = { x: W / 2, base: Hh - 3, h, rx, bare: 5, tiers: [8, 9, 7][i], seed: 131 + i * 3 };
    treeAdd(`pine_${i}`, W, Hh, W / 2, Hh - 3, (b, w) => conifer(b, o, w));
    treeAdd(`pine_snow_${i}`, W, Hh, W / 2, Hh - 3, (b, w) => conifer(b, o, w), (f) => snowCap(f, LEAF.pine, 140 + i));
  }
  makePalms();
  makeSavanna();
  makeCacti();
  // fruit trees
  const RED = [rgba(120, 18, 30), rgba(206, 40, 44), rgba(255, 120, 96)];
  const ORA = [rgba(170, 70, 10), rgba(240, 138, 24), rgba(255, 214, 110)];
  const OLV = [rgba(46, 30, 60), rgba(78, 60, 92), rgba(120, 110, 70)];
  for (let i = 0; i < 3; i++) {
    broadleaf(`apple_${i}`, { W: 64, H: 58, trunk: 12 + i, width: 2.4, depth: 4, spread: 0.65, up: 0.12, decay: 0.68, clumpR: [5, 7.5], tipClumps: 3, cols: LEAF.oak, bark: BARK.oak, seed: 211 + i * 5 }, { post: (f) => fruitify(f, LEAF.oak, RED, 220 + i, 0.05) });
    broadleaf(`orange_tree_${i}`, { W: 60, H: 56, trunk: 10 + i, width: 2.2, depth: 4, spread: 0.5, up: 0.2, decay: 0.66, clumpR: [5, 7.5], tipClumps: 4, midLeaves: 3, cols: LEAF.orangeT, bark: BARK.oak, seed: 231 + i * 5 }, { post: (f) => fruitify(f, LEAF.orangeT, ORA, 240 + i, 0.06) });
    broadleaf(`cherry_${i}`, { W: 76, H: 64, trunk: 13 + i, width: 2.6, depth: 4, spread: 0.7, up: 0.1, decay: 0.7, clumpR: [5, 8], tipClumps: 3, cols: LEAF.cherry, bark: BARK.cherry, seed: 251 + i * 5 });
    broadleaf(`olive_${i}`, { W: 64, H: 52, trunk: 9 + i, width: 3, depth: 4, spread: 0.75, up: 0.05, decay: 0.7, jitter: 0.9, clumpR: [4, 6], tipClumps: 3, gaps: 0.18, cell: 1.8, cols: LEAF.olive, bark: BARK.olive, seed: 271 + i * 5 }, { post: (f) => fruitify(f, LEAF.olive, OLV, 280 + i, 0.06, 1) });
  }
  makeBamboo();
  makeMangroves();
  for (let i = 0; i < 3; i++) {
    const W = 64, Hh = [60, 70, 46][i];
    const fr = buf(W, Hh);
    P.branchTree(fr, { x: W / 2, base: Hh - 3, trunk: [16, 20, 12][i], width: [2.8, 3.2, 2.2][i], depth: 4, spread: 0.6, up: 0.2, decay: 0.7, jitter: 0.7, tipClumps: 0, midLeaves: -1, cols: LEAF.oak, bark: BARK.dead, seed: 301 + i * 7 });
    add(`dead_tree_${i}`, fr, W / 2, Hh - 3, { kind: "tree", foot: [1, 1] });
  }
}

// snow on the top surfaces of a conifer
function snowCap(f, leaf, seed) {
  const isL = idxOf(leaf), src = f.px.slice(), w = f.w;
  for (let y = 1; y < f.h; y++)
    for (let x = 0; x < w; x++) {
      const k = isL(src[y * w + x]);
      if (k < 0) continue;
      const up1 = isL(src[(y - 1) * w + x]) < 0, up2 = y > 1 && isL(src[(y - 2) * w + x]) < 0;
      if (up1 || (up2 && P.hash(x, y, seed) < 0.6)) {
        const lit = isL(src[y * w + x - 1]) < 0 ? 4 : k >= 3 ? 3 : 2;
        f.px[y * w + x] = SNOW[up1 ? lit : Math.max(1, lit - 1)];
      }
    }
}

// ---------- palms
function makePalms() {
  const frondCols = LEAF.palm;
  // trunk along quadratic bezier; ring bands every 3px
  const trunk = (b, x0, y0, x1, y1, cx, w0, w1, pal) => {
    const n = 80; let s = 0, px = x0, py = y0;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * ((y0 + y1) / 2) + t * t * y1;
      s += Math.hypot(x - px, y - py); px = x; py = y;
      const w = w0 + (w1 - w0) * t + (t < 0.08 ? (0.08 - t) * 14 : 0);
      for (let k = -w; k <= w; k += 0.5) {
        const u = k / w, ring = s % 3.2 < 1;
        let v = 0.62 - u * 0.42 - (ring ? 0.2 : 0);
        b.pset(Math.round(x + k), Math.round(y), pal[P.band(P.clamp(v), pal.length, Math.round(x + k), Math.round(y), 0.2)]);
      }
    }
  };
  // one frond: arching rachis, leaflet blade hanging below it with a serrated lower edge
  const frond = (b, x0, y0, ang, L, back, wind, seed) => {
    const r = P.rng(seed), dx = Math.cos(ang), dy = Math.sin(ang) * 0.5; // vertical foreshortened by camera pitch
    const N = Math.ceil(L * 2.2), tipW = wind ? Math.sin(Math.PI * 2 * (wind.phase + r() * 0.3)) * wind.amp * 0.9 : 0;
    const side = Math.abs(dx), rise = L * (0.22 + 0.12 * side), droop = L * (0.5 + 0.2 * r());
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      pts.push([x0 + dx * s * L + tipW * s * s, y0 + dy * s * L - rise * Math.sin(s * Math.PI * 0.8) + droop * Math.pow(s, 2.4)]);
    }
    const base = back ? -1 : 0, wMax = 3.4 + side * 2.6;
    for (let i = 1; i < pts.length; i++) {
      const s = i / pts.length, [x, y] = pts[i], [px, py] = pts[i - 1];
      const w = wMax * Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.05)), 0.6) * (1 - 0.5 * ((i % 3) / 2));
      // blade hangs down and outward from the rachis
      let nx = -(y - py), ny = x - px; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; }
      const hx = nx * 0.5, hy = ny * 0.5 + 0.7, hl = Math.hypot(hx, hy);
      for (let k = 0; k <= w; k += 0.5) {
        const X = Math.round(x + (hx / hl) * k), Y = Math.round(y + (hy / hl) * k);
        const v = 3.6 - (k / Math.max(w, 1)) * 2.6 + s * 0.9 + base + (k < 1 ? 0.6 : 0);
        b.pset(X, Y, frondCols[P.clamp(Math.round(v), 0, 6)]);
      }
      // thin upper edge of leaflets above the rachis on the lit side
      if (i % 2 === 0 && s > 0.15 && s < 0.85) b.pset(Math.round(x - (hx / hl)), Math.round(y - (hy / hl)), frondCols[P.clamp(4 + base + Math.round(s), 0, 6)]);
    }
    for (let i = 0; i < pts.length; i++) b.pset(pts[i][0], pts[i][1], frondCols[P.clamp(5 + base + (i > pts.length * 0.6 ? 1 : 0), 0, 6)]);
  };
  const drawPalm = (b, o, wind) => {
    const { x, base, h, lean } = o, tx = x + lean, ty = base - h;
    trunk(b, x, base, tx, ty, x + lean * 0.2, 2.4, 1.6, BARK.palm);
    const r = P.rng(o.seed), n = o.fronds;
    const fr = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.4 + 0.2;
      fr.push({ a, L: o.L * (0.85 + r() * 0.3), back: Math.sin(a) < -0.2, seed: o.seed * 31 + i });
    }
    fr.sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
    for (const f of fr) frond(b, tx, ty, f.a, f.L * (f.back ? 0.75 : 1) * (0.75 + 0.25 * Math.abs(Math.cos(f.a))), f.back, wind, f.seed);
    P.solid(b, [P.ell(tx, ty + 0.5, 2, 1.6)], LEAF.palm.slice(1, 5), { ambient: 0.35 });
    if (o.nuts) for (const [dx, dy] of o.nuts) P.solid(b, [P.ell(tx + dx, ty + dy + 1, 1.9, 1.9)], NUT, { ambient: 0.3 });
  };
  for (let i = 0; i < 3; i++) {
    const o = { x: 40, base: 84, h: [50, 58, 44][i], lean: [3, -4, 5][i], L: [22, 24, 20][i], fronds: 13, seed: 401 + i };
    treeAdd(`palm_${i}`, 80, 88, o.x, o.base, (b, w) => drawPalm(b, o, w), null, { density: 0.14 });
    const c = { x: 40, base: 84, h: [46, 52, 40][i], lean: [16, -18, 13][i], L: [21, 23, 19][i], fronds: 12, seed: 421 + i, nuts: [[-2, 2], [1, 3], [3, 1.5], [-0.5, 4]].slice(0, 3 + (i % 2)) };
    treeAdd(`palm_coconut_${i}`, 88, 88, c.x, c.base, (b, w) => drawPalm(b, c, w), null, { density: 0.14 });
  }
}

// ---------- savanna: baobab + acacia
function makeSavanna() {
  for (let i = 0; i < 3; i++) {
    const W = 72, Hh = 72, x = W / 2, base = Hh - 3, th = [30, 34, 26][i], tr = [7, 8, 6][i];
    treeAdd(`baobab_${i}`, W, Hh, x, base, (b, wind) => {
      const r = P.rng(501 + i), cl = [];
      // branches first (behind), from the trunk top
      const top = base - th;
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k / 5 - 0.5) * 2.3 + (r() - 0.5) * 0.3, L = 9 + r() * 6;
        const x1 = x + Math.cos(a) * L * 1.1, y1 = top + 2 + Math.sin(a) * L * 0.8;
        P.limb(b, x + (k / 5 - 0.5) * tr, top + 3, x1, y1, 1.8, 1, BARK.baobab);
        for (let j = 0; j < 2; j++) {
          const a2 = a + (j - 0.5) * 0.9, x2 = x1 + Math.cos(a2) * 4, y2 = y1 + Math.sin(a2) * 3 - 1;
          P.limb(b, x1, y1, x2, y2, 0.9, 0.6, BARK.baobab);
          cl.push({ x: x2, y: y2 - 1, r: 3.2 + r() * 1.5, z: 4 + r() * 4 });
        }
      }
      P.foliage(b, cl, { cols: LEAF.acacia, cell: 1.7, seed: 510 + i, ambient: 0.32, gain: 1.08, edge: 0.6, wind });
      // bottle trunk
      P.solid(b, [P.cap(x, base - 1, x, top + 4, tr, tr * 0.55), P.ell(x, base - th * 0.35, tr * 1.08, th * 0.32)], BARK.baobab, { ambient: 0.32, k: 1.4 });
      const isB = idxOf(BARK.baobab);
      for (let y = top + 4; y < base; y++) for (const dx of [-tr * 0.45, tr * 0.3]) {
        const xx = Math.round(x + dx + Math.sin(y * 0.3 + i) * 0.6), c = b.get(xx, y), k = isB(c);
        if (k > 0) b.pset(xx, y, BARK.baobab[k - 1]);
      }
    }, null, { foot: [1, 1] });
  }
  for (let i = 0; i < 3; i++) {
    const W = 84, Hh = 60, x = W / 2, base = Hh - 3;
    treeAdd(`acacia_${i}`, W, Hh, x, base, (b, wind) => {
      const r = P.rng(531 + i), ch = [30, 34, 26][i], crx = [24, 28, 20][i], cl = [];
      const fork = base - 12;
      P.limb(b, x, base, x + 1, fork, 2.2, 1.6, BARK.oak);
      const arms = [-1, 0.15, 1].map((s) => s * crx * 0.55 + (r() - 0.5) * 3);
      for (const ax of arms) {
        const tx = x + ax, ty = base - ch + 3 + r() * 2;
        P.limb(b, x + 1, fork, (x + tx) / 2 + ax * 0.1, (fork + ty) / 2, 1.5, 1.1, BARK.oak);
        P.limb(b, (x + tx) / 2 + ax * 0.1, (fork + ty) / 2, tx, ty, 1.1, 0.8, BARK.oak);
      }
      // flat umbrella crown: several clumps on a wide flat disc, seen from above
      const cy = base - ch;
      for (let k = 0; k < 34; k++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r());
        cl.push({ x: x + Math.cos(a) * crx * d, y: cy + Math.sin(a) * 4.2 * d - (1 - d) * 2, r: 3.6 + r() * 2.2, z: (1 - d) * 6 + r() * 2 + (Math.sin(a) > 0 ? 2 : 0) });
      }
      P.foliage(b, cl, { cols: LEAF.acacia, cell: 1.9, seed: 540 + i, ambient: 0.3, gain: 1.05, edge: 0.66, gaps: 0.1, wind });
    }, null, { foot: [1, 1] });
  }
}

// ---------- cacti
function makeCacti() {
  const G = reg(H(6, 116, 0.3, [0.16, 0.58], 35));
  const SP = rgba(240, 236, 200);
  const ribs = (b, x0, x1, y0, y1) => {
    const isG = idxOf(G);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const k = isG(b.get(x, y));
      if (k < 1) continue;
      const l = b.get(x - 1, y), rr = b.get(x + 1, y);
      if (!A(l) || !A(rr)) continue;
      if ((x & 1) === 0) b.pset(x, y, G[k - 1]);
    }
  };
  const arms = [
    [[-1, 18, 7, 30], [1, 24, 6, 34]],
    [[1, 14, 8, 28]],
    [[-1, 16, 6, 26], [1, 12, 7, 22], [-1, 26, 5, 34]],
  ];
  for (let i = 0; i < 3; i++) {
    const W = 40, Hh = 56, x = W / 2, base = Hh - 3, h = [44, 38, 48][i];
    const b = buf(W, Hh), prims = [P.cap(x, base, x, base - h, 4, 3.6)];
    for (const [s, y0, dx, top] of arms[i]) {
      prims.push(P.cap(x, base - y0, x + s * dx, base - y0 - 2, 2.4, 2.4));
      prims.push(P.cap(x + s * dx, base - y0 - 2, x + s * dx, base - top, 2.4, 2.1));
    }
    P.solid(b, prims, G, { ambient: 0.3, k: 0.5 });
    ribs(b, 0, W, 0, Hh);
    for (let y = 2; y < Hh; y += 3) for (let xx = 0; xx < W; xx++) {
      const c = b.get(xx, y);
      if (A(c) && !A(b.get(xx - 1, y)) && P.hash(xx, y, 600 + i) < 0.7) b.pset(xx - 1, y, SP);
    }
    if (i === 2) { b.pset(x - 1, base - h - 3, rgba(255, 240, 240)); b.pset(x, base - h - 4, rgba(255, 250, 250)); b.pset(x + 1, base - h - 3, rgba(240, 220, 230)); b.pset(x, base - h - 3, rgba(255, 210, 90)); }
    add(`cactus_saguaro_${i}`, b, x, base, { kind: "tree", foot: [1, 1] });
  }
  const PAD = reg(H(6, 98, 0.36, [0.2, 0.6], 35));
  const FR = reg(H(4, 330, 0.62, [0.3, 0.62], 25));
  const pads = [
    [[0, -5, 6, 5.5, 0], [-6, -12, 4.5, 4, -0.4], [5, -13, 4.5, 4.2, 0.35], [0, -18, 3.6, 3.4, 0]],
    [[0, -5, 5.5, 5, 0.1], [5, -11, 4.5, 4, 0.5], [-3, -14, 4, 3.6, -0.2]],
    [[-4, -4, 5, 4.5, -0.2], [5, -5, 4.6, 4.2, 0.3], [0, -11, 4.6, 4.4, 0], [-6, -14, 3.6, 3.2, -0.5], [6, -15, 3.4, 3.2, 0.5]],
  ];
  for (let i = 0; i < 3; i++) {
    const W = 36, Hh = 32, x = W / 2, base = Hh - 3, b = buf(W, Hh);
    for (const [dx, dy, rx, ry, rot] of pads[i]) {
      P.solid(b, [P.ell(x + dx, base + dy, rx * 0.82, ry * 1.12, rot)], PAD, { ambient: 0.32 });
      for (let k = 0; k < 4; k++) b.pset(x + dx + ((k % 2) * 2 - 1) * rx * 0.35, base + dy + (k < 2 ? -1 : 2), SP);
    }
    const top = pads[i][pads[i].length - 1];
    for (let k = 0; k < 2 + i; k++) {
      const p = pads[i][(k * 2 + 1) % pads[i].length];
      P.solid(b, [P.ell(x + p[0] + (k - 1) * 2, base + p[1] - p[3] * 1.1, 1.2, 1.5)], FR, { ambient: 0.4 });
    }
    void top;
    add(`cactus_pear_${i}`, b, x, base, { kind: "tree", foot: [1, 1] });
  }
}

// ---------- bamboo
function makeBamboo() {
  const C = BARK.bamboo;
  for (let i = 0; i < 3; i++) {
    const W = 52, Hh = 70, x = W / 2, base = Hh - 3;
    treeAdd(`bamboo_${i}`, W, Hh, x, base, (b, wind) => {
      const r = P.rng(701 + i), n = 6 + i, cl = [];
      const culms = [];
      for (let k = 0; k < n; k++) culms.push({ dx: (k / (n - 1) - 0.5) * 12 + (r() - 0.5) * 2, h: 44 + r() * 18, lean: (k / (n - 1) - 0.5) * 9 + (r() - 0.5) * 3, z: r() });
      culms.sort((p, q) => p.z - q.z);
      for (const c of culms) {
        const x0 = x + c.dx;
        let seg = 4 + Math.floor(r() * 2);
        for (let y = 0; y < c.h; y++) {
          const u = y / c.h, xx = x0 + c.lean * u * u;
          const node = y % 6 === seg % 6;
          const k0 = node ? 5 : 3, k1 = node ? 2 : 1;
          b.pset(Math.round(xx), base - y, C[node ? 4 : k0 - (c.z < 0.4 ? 1 : 0)]);
          b.pset(Math.round(xx) + 1, base - y, C[k1 + (c.z < 0.4 ? 0 : 1)]);
          if (y > c.h * 0.45 && node && r() < 0.8) {
            const s = r() < 0.5 ? -1 : 1;
            cl.push({ x: xx + s * 3, y: base - y + 1, r: 2.4 + r() * 1.2, z: c.z * 4 + r() * 3 });
          }
        }
        cl.push({ x: x0 + c.lean, y: base - c.h, r: 2.8, z: c.z * 4 + 3 });
      }
      P.foliage(b, cl, { cols: LEAF.bamboo, cell: 1.5, seed: 710 + i, ambient: 0.32, gain: 1.08, edge: 0.55, wind });
    }, null, { foot: [1, 1], density: 0.12 });
  }
}

// ---------- mangrove: dense crown on arching stilt roots
function makeMangroves() {
  for (let i = 0; i < 3; i++) {
    const W = 76, Hh = 66, x = W / 2, base = Hh - 3;
    treeAdd(`mangrove_${i}`, W, Hh, x, base, (b, wind) => {
      const r = P.rng(801 + i), hub = base - 9;
      for (let k = 0; k < 7; k++) {
        const s = (k / 6 - 0.5) * 2, fx = x + s * (9 + r() * 4), sy = hub + (r() - 0.3) * 3;
        let px = x + s * 1.2, py = sy;
        for (let t = 1; t <= 6; t++) {
          const u = t / 6, nx = x + s * 1.2 + (fx - x - s * 1.2) * u, ny = sy + (base + (k % 2) - sy) * (u * u) - Math.sin(u * Math.PI) * 3;
          P.limb(b, px, py, nx, ny, 0.9, 0.8, BARK.mangrove);
          px = nx; py = ny;
        }
      }
      P.branchTree(b, { x, base: hub + 1, trunk: 9 + i, width: 2.4, depth: 4, spread: 0.65, up: 0.12, decay: 0.7, clumpR: [5, 8], tipClumps: 4, midLeaves: 2, cols: LEAF.mangrove, bark: BARK.mangrove, seed: 811 + i * 4, cell: 2, ambient: 0.3, gain: 1.05, wind });
    }, null, { foot: [1, 1] });
  }
}

// ================================================================ bushes & ground plants
const GRASS = reg(H(6, 96, 0.42, [0.16, 0.58], 36));
const GRASS_LUSH = reg(H(6, 110, 0.38, [0.12, 0.52], 38));
const GRASS_DRY = reg(H(6, 52, 0.5, [0.24, 0.68], 30));
const STEM = reg(H(5, 102, 0.38, [0.16, 0.48], 35));

function bushClumps(r, cx, base, rx, ry, n, rr = [2.6, 4.2]) {
  const cl = [];
  for (let k = 0; k < n; k++) {
    const a = Math.PI + r() * Math.PI, d = Math.sqrt(r());
    const x = cx + Math.cos(a) * rx * d, y = base - ry * 0.55 + Math.sin(a) * ry * d * 0.9;
    cl.push({ x, y: Math.min(y, base - 2.5), r: rr[0] + (rr[1] - rr[0]) * r(), z: (1 - d) * 5 + r() * 2 + (y - base) * -0.1 });
  }
  for (let k = -2; k <= 2; k++) cl.push({ x: cx + k * rx * 0.38, y: base - 3, r: rr[0] + 0.4, z: 3 + (2 - Math.abs(k)) });
  return cl;
}
function bushAdd(name, W, Hh, cx, base, cols, seed, rx, ry, n, post, ex = {}) {
  treeAdd(name, W, Hh, cx, base, (b, wind) => {
    const r = P.rng(seed);
    P.foliage(b, bushClumps(r, cx, base, rx, ry, n, ex.rr), { cols, cell: ex.cell ?? 1.8, edge: 0.66, seed, ambient: 0.32, gain: 1.08, shadowDist: 3, wind: wind && { ...wind, amp: 0.8 } });
  }, post, { kind: "plant", density: 0.08, foot: ex.foot, ...ex });
}
// small 5-petal flower: centre + 4 petals, lit petal upper-left
function flower(f, x, y, cols, centre, big) {
  const put = (xx, yy, c) => { if (xx >= 0 && yy >= 0 && xx < f.w && yy < f.h) f.px[yy * f.w + xx] = c; };
  put(x, y, centre);
  put(x - 1, y, cols[2]); put(x, y - 1, cols[2]); put(x + 1, y, cols[1]); put(x, y + 1, cols[1]);
  if (big) { put(x - 1, y - 1, cols[2]); put(x + 1, y - 1, cols[1]); put(x - 1, y + 1, cols[1]); put(x + 1, y + 1, cols[0]); }
}
function sprinkle(f, leafRamp, seed, dens, minD, fn) {
  const isL = idxOf(leafRamp), pts = [];
  for (let y = 2; y < f.h - 2; y++) for (let x = 2; x < f.w - 2; x++) {
    if (isL(f.px[y * f.w + x]) < 1 || P.hash(x, y, seed) > dens) continue;
    if (pts.some(([a, c]) => Math.abs(a - x) < minD && Math.abs(c - y) < minD)) continue;
    pts.push([x, y]);
  }
  for (const [x, y] of pts) fn(x, y);
}

function makeBushes() {
  for (let i = 0; i < 3; i++) bushAdd(`bush_${i}`, 34, 24, 17, 21, i === 2 ? LEAF.oakWarm : LEAF.bush, 900 + i, [9, 11, 7][i], [9, 11, 7][i], [12, 16, 9][i]);
  const BER = [[rgba(40, 40, 110), rgba(70, 80, 170), rgba(150, 170, 230)], [rgba(120, 10, 30), rgba(210, 30, 50), rgba(255, 130, 120)], [rgba(60, 20, 70), rgba(120, 40, 120), rgba(200, 120, 200)]];
  for (let i = 0; i < 3; i++)
    bushAdd(`bush_berry_${i}`, 34, 24, 17, 21, LEAF.hedge, 910 + i, 9, 9, 13, (f) => sprinkle(f, LEAF.hedge, 915 + i, 0.08, 3, (x, y) => { f.px[y * f.w + x] = BER[i][1]; f.px[y * f.w + x + 1] = BER[i][0]; f.px[(y - 1) * f.w + x] = BER[i][2]; }));
  const HIB = [reg(H(3, 356, 0.75, [0.36, 0.66], 20)), reg(H(3, 330, 0.65, [0.5, 0.82], 20)), reg(H(3, 24, 0.85, [0.44, 0.7], 20))];
  for (let i = 0; i < 3; i++)
    bushAdd(`bush_hibiscus_${i}`, 36, 26, 18, 23, LEAF.orangeT, 920 + i, 10, 10, 15, (f) => sprinkle(f, LEAF.orangeT, 925 + i, 0.07, 5, (x, y) => flower(f, x, y, HIB[i], rgba(255, 220, 80), true)));
  // hedge: tileable 16px segment (box of clumps; top face lit), end piece and flowering piece
  for (let i = 0; i < 3; i++) {
    const W = 40, Hh = 30, x0 = 12, base = 26, L = LEAF.hedge;
    const frames = windFrames((b, wind) => {
      const r = P.rng(940 + i), cl = [];
      const xa = i === 1 ? x0 + 2 : x0 - 8, xb = i === 1 ? x0 + 14 : x0 + 24;
      for (let x = xa; x <= xb; x += 2.6) {
        for (let y = base - 3; y >= base - 12; y -= 3) cl.push({ x: x + (r() - 0.5), y: y + (r() - 0.5), r: 2.6 + r() * 0.8, z: 4 + r() });
        cl.push({ x: x + (r() - 0.5), y: base - 14 + (r() - 0.5), r: 2.8, z: 6 + r() * 2 });
      }
      P.foliage(b, cl, { cols: L, cell: 1.7, edge: 0.75, seed: 945 + i, ambient: 0.32, gain: 1.08, shadowDist: 3, wind: wind && { ...wind, amp: 0.6 } });
    }, W, Hh, 2, 0.06).map((f) => {
      if (i === 2) sprinkle(f, L, 950, 0.06, 4, (x, y) => flower(f, x, y, HIB[1], rgba(255, 240, 160), false));
      let o = outlineAuto(f);
      if (i !== 1) o = crop(o, x0 + 1, 0, 16, o.h); // seamless: cut to exactly one tile, no side outline
      return o;
    });
    if (i !== 1) add(`hedge_${i}`, frames, 8, base + 1, { kind: "plant", noOutline: true, fps: 2, foot: [1, 1] });
    else add(`hedge_${i}`, frames, x0 + 1 + 8, base + 1, { kind: "plant", noOutline: true, fps: 2, foot: [1, 1] });
  }
}

function makeGroundPlants() {
  // tall grass tuft: a fan of tapered, folded blades; 3-frame sway of the tips
  const ramps = [GRASS, GRASS_LUSH, GRASS_DRY];
  for (let i = 0; i < 3; i++) {
    const G = ramps[i], frames = [], r = P.rng(960 + i), blades = [];
    const n = 9;
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1) - 0.5;
      blades.push({ x: 11 + u * 9 + (r() - 0.5) * 1.5, a: u * 1.1 + (r() - 0.5) * 0.25, h: 9 + (1 - Math.abs(u) * 1.4) * 4 + r() * 2, back: k % 2 === 1, ph: r() });
    }
    blades.sort((p2, q) => (p2.back === q.back ? 0 : p2.back ? -1 : 1));
    for (let t = 0; t < 3; t++) {
      const bb = buf(24, 20), base = 18;
      for (const bl of blades) {
        const sw = Math.round(Math.sin(Math.PI * 2 * (t / 3 + bl.ph)) * 1.0);
        const tipx = bl.x + Math.sin(bl.a) * bl.h, tipy = base - Math.cos(bl.a) * bl.h;
        for (let y = Math.floor(tipy); y <= base; y++) {
          const v = (base - y) / (base - tipy), rest = bl.x + Math.sin(bl.a) * bl.h * Math.pow(v, 1.3), cxp = rest + sw * Math.pow(P.clamp((v - 0.45) / 0.55), 1.5), w = 1.6 * (1 - v) + 0.4;
          for (let x = Math.floor(cxp - w); x <= Math.ceil(cxp + w); x++) {
            const d = (x + 0.5 - cxp) / w;
            if (Math.abs(d) > 1) continue;
            let k = 1 + Math.round(v * 2.6) + (d < 0 ? 1 : 0) - (bl.back ? 1 : 0);
            bb.pset(x, y, G[P.clamp(k, 0, 5)]);
          }
        }
      }
      frames.push(bb);
    }
    add(`grass_tall_${i}`, frames, 11, 18, { kind: "plant", fps: 2.5 });
  }
  // reeds & cattails
  const CAT = reg(H(4, 22, 0.5, [0.16, 0.42], 25), 2);
  for (let i = 0; i < 3; i++) {
    const frames = [];
    for (let t = 0; t < 3; t++) {
      const b = buf(26, 34), r = P.rng(970 + i), base = 31;
      for (let k = 0; k < 11 + i * 2; k++) {
        const x0 = 6 + r() * 14, h = 14 + r() * 13, lean = (r() - 0.5) * 6, ph = r(), cat = k % 3 === 0;
        const sw = Math.sin(Math.PI * 2 * (t / 3 + ph)) * 0.9;
        for (let y = 0; y <= h; y++) {
          const u = y / h, x = Math.round(x0 + lean * u * u + sw * Math.pow(P.clamp((u - 0.4) / 0.6), 2));
          b.pset(x, base - y, STEM[P.band(0.25 + u * 0.6 + (k % 2) * 0.1, STEM.length, x, base - y, 0.25)]);
        }
        if (cat) {
          const u = 0.85, tx = x0 + lean * u * u + sw * Math.pow((u - 0.4) / 0.6, 2), ty = base - h * u;
          for (let j = 0; j < 5; j++) { b.pset(Math.round(tx), Math.round(ty - j), CAT[j < 2 ? 1 : 2]); b.pset(Math.round(tx) + 1, Math.round(ty - j), CAT[j < 1 ? 0 : 1]); }
        }
      }
      frames.push(b);
    }
    add(`reeds_${i}`, frames, 13, 31, { kind: "plant", fps: 2.5 });
  }
  // ferns: pinnate fronds arching out of one crown
  const FERN = reg(H(6, 108, 0.4, [0.14, 0.54], 38));
  for (let i = 0; i < 3; i++) {
    const W = 34, Hh = 22, cx = 17, base = 19;
    treeAdd(`fern_${i}`, W, Hh, cx, base, (b, wind) => {
      const r = P.rng(980 + i), n = 5 + i;
      const fr = [];
      for (let k = 0; k < n; k++) fr.push({ a: Math.PI * 1.08 + (k / (n - 1)) * Math.PI * 0.84 + (r() - 0.5) * 0.2, L: 10 + r() * 4, ph: r() });
      fr.sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
      fr.push({ a: 0.5 * Math.PI - 0.6, L: 6, ph: 0.3 }, { a: 0.5 * Math.PI + 0.6, L: 6, ph: 0.6 });
      for (const f of fr) {
        const dx = Math.cos(f.a), dy = Math.sin(f.a) * 0.6, tw = wind ? Math.sin(Math.PI * 2 * (wind.phase + f.ph)) * 0.9 : 0, N = Math.ceil(f.L * 1.5), pts = [];
        for (let j = 0; j <= N; j++) { const s = j / N; pts.push([cx + dx * s * f.L + tw * s * s, base - 2 + dy * s * f.L - Math.sin(s * Math.PI) * f.L * 0.35 + s * s * f.L * 0.35]); }
        for (let j = 1; j < pts.length; j++) {
          const s = j / pts.length, [x, y] = pts[j], [px, py] = pts[j - 1];
          let nx = -(y - py), ny = x - px; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
          const len = (1 - s) * 2.4 + 0.8, fx2 = (x - px) / nl * 0.6, fy2 = (y - py) / nl * 0.6;
          if (j % 3 === 1) for (const sd of [-1, 1]) b.line(x, y, x + (nx * sd + fx2) * len, y + (ny * sd + fy2) * len + len * 0.3, FERN[P.clamp(Math.round(2 + s * 2 + (sd * ny < 0 ? 1 : 0)), 0, 5)]);
          b.pset(x, y, FERN[P.clamp(Math.round(3 + s * 1.5), 0, 5)]);
        }
      }
    }, null, { kind: "plant", density: 0.1 });
  }
  // flower clusters
  const FL = [[356, 0.75, [0.34, 0.66]], [48, 0.9, [0.42, 0.74]], [220, 0.12, [0.7, 0.97]], [275, 0.55, [0.34, 0.7]], [212, 0.7, [0.4, 0.74]], [330, 0.7, [0.5, 0.84]]];
  const CEN = [rgba(255, 220, 80), rgba(170, 90, 20), rgba(255, 210, 60), rgba(255, 230, 120), rgba(255, 250, 220), rgba(255, 230, 120)];
  for (let i = 0; i < 6; i++) {
    const pr = reg(H(3, FL[i][0], FL[i][1], FL[i][2], 20));
    const W = 22, Hh = 16, cx = 11, base = 13;
    treeAdd(`flowers_${i}`, W, Hh, cx, base, (b, wind) => {
      const r = P.rng(1000 + i), cl = [];
      for (let k = 0; k < 7; k++) cl.push({ x: cx + (r() - 0.5) * 12, y: base - 1.5 - r() * 2.5, r: 2 + r() * 0.8, z: r() * 3 });
      P.foliage(b, cl, { cols: GRASS, cell: 1.5, edge: 0.6, seed: 1010 + i, ambient: 0.35, gain: 1.05, wind: wind && { ...wind, amp: 0.5 } });
      const pts = [];
      for (let k = 0; k < 7; k++) {
        let x, y, tries = 0;
        do { x = Math.round(cx + (r() - 0.5) * 13); y = Math.round(base - 3 - r() * 5); tries++; } while (pts.some(([a, c]) => Math.abs(a - x) < 3 && Math.abs(c - y) < 3) && tries < 30);
        pts.push([x, y]);
      }
      pts.sort((p, q) => p[1] - q[1]);
      pts.forEach(([x, y], k) => { const sw = wind && k % 2 === 1 ? ((k >> 1) % 2 ? 1 : -1) : 0; b.line(x + sw, y + 1, x, base - 1, STEM[2]); flower(b, x + sw, y, pr, CEN[i], false); });
    }, null, { kind: "plant", density: 0.05, n: 2 });
  }
  // sunflowers
  const PET = reg(H(4, 48, 0.92, [0.4, 0.72], 20)), DISC = reg(H(3, 25, 0.5, [0.14, 0.34], 20));
  for (let i = 0; i < 3; i++) {
    const W = 20, Hh = 36, cx = 10, base = 33;
    treeAdd(`sunflower_${i}`, W, Hh, cx, base, (b, wind) => {
      const heads = i === 2 ? [[0, 26], [5, 18]] : [[i === 1 ? -1 : 0, [27, 22][i]]];
      for (const [dx, h] of heads) {
        const sw = wind ? 1 : 0, hx = cx + dx + sw * 0.6, hy = base - h;
        b.line(cx + dx * 0.3, base, hx, hy + 2, STEM[2]);
        b.line(cx + dx * 0.3 + 1, base, hx + 1, hy + 2, STEM[1]);
        P.solid(b, [P.ell(cx + dx * 0.3 - 3, base - h * 0.45, 3, 1.6, 0.5)], STEM, { ambient: 0.35 });
        P.solid(b, [P.ell(cx + dx * 0.3 + 4, base - h * 0.3, 3, 1.6, -0.5)], STEM, { ambient: 0.35 });
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2, px = hx + Math.cos(a) * 3.6, py = hy + Math.sin(a) * 3.3;
          const c = PET[Math.cos(a - 3.9) > 0.3 ? 3 : Math.cos(a - 3.9) > -0.4 ? 2 : 1];
          b.pset(px, py, c); b.pset(hx + Math.cos(a) * 4.6, hy + Math.sin(a) * 4.2, PET[Math.max(0, (Math.cos(a - 3.9) > 0 ? 2 : 1))]);
        }
        P.solid(b, [P.ell(hx, hy, 2.6, 2.4)], DISC, { ambient: 0.4 });
      }
    }, null, { kind: "plant", density: 0.06 });
  }
  // lily pads & lotus
  const PAD = reg(H(6, 102, 0.4, [0.18, 0.56], 38)), LOT = reg(H(4, 335, 0.6, [0.5, 0.88], 25)), LOTW = reg(H(4, 50, 0.25, [0.66, 0.96], 20));
  const pad = (b, cx, cy, rx, notch) => {
    const ry = rx * 0.6;
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, q = dx * dx + dy * dy;
      if (q > 1) continue;
      const a = Math.atan2(dy, dx);
      if (Math.abs(((a - notch + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.32 && q > 0.02) continue;
      const vein = Math.abs(Math.sin(a * 4.5)) < 0.18 && q > 0.12 && q < 0.75;
      let v = 0.55 - dx * 0.2 - dy * 0.25 + (q > 0.8 ? -0.12 : 0);
      let k = P.band(P.clamp(v), PAD.length, x, y, 0.2);
      if (vein) k = Math.max(0, k - 1);
      b.pset(x, y, PAD[k]);
    }
  };
  const lotus = (b, x, y, cols, open) => {
    const n = open ? 7 : 3;
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (k / (n - 1) - 0.5) * (open ? 2.6 : 0.9);
      const tx = x + Math.cos(a) * (open ? 4.5 : 2), ty = y + Math.sin(a) * (open ? 4 : 5);
      P.solid(b, [P.cap(x, y, tx, ty, 1.3, 0.5)], cols, { ambient: 0.4 });
    }
    if (open) { b.pset(x, y - 1, rgba(255, 220, 90)); b.pset(x + 1, y - 1, rgba(230, 180, 60)); }
  };
  const lily = [
    (b) => pad(b, 12, 10, 7, 0.6),
    (b) => { pad(b, 9, 9, 5.5, 2.4); pad(b, 16, 12, 4.5, 0.3); pad(b, 6, 14, 3.5, 1.2); },
    (b) => { pad(b, 12, 11, 7, 0.9); lotus(b, 10, 10, LOTW, true); },
    (b) => { pad(b, 11, 11, 6, 2.2); lotus(b, 13, 10, LOT, false); },
  ];
  lily.forEach((f, i) => { const b = buf(24, 20); f(b); add(`lilypad_${i}`, b, 12, 12, { kind: "water" }); });
  for (let i = 0; i < 3; i++) {
    const b = buf(24, 22);
    pad(b, 12, 15, 7.5, 0.4 + i);
    lotus(b, 12, 14, i === 2 ? LOTW : LOT, i !== 1);
    if (i === 1) lotus(b, 15, 13, LOT, false);
    add(`lotus_${i}`, b, 12, 15, { kind: "water" });
  }
  // mushrooms
  const CAP = [reg(H(5, 4, 0.7, [0.22, 0.6], 25)), reg(H(5, 28, 0.45, [0.2, 0.6], 25)), reg(H(5, 38, 0.35, [0.35, 0.78], 25)), reg(H(5, 195, 0.6, [0.3, 0.78], 25))];
  const STALK = reg(H(4, 40, 0.2, [0.6, 0.92], 20));
  const shroom = (b, x, base, h, r, cap, spots) => {
    const cy = base - h, ry = r * 0.7;
    const tmp = buf(b.w, b.h);
    P.solid(tmp, [P.ell(x, cy + 1, r, ry)], cap, { ambient: 0.32 });
    for (let yy = 0; yy < b.h; yy++) for (let xx = 0; xx < b.w; xx++) { const c = tmp.px[yy * b.w + xx]; if (A(c) && yy <= cy + 1) b.px[yy * b.w + xx] = c; }
    for (let xx = Math.ceil(x - r + 1); xx < x + r - 1; xx++) b.pset(xx, cy + 2, STALK[xx < x ? 1 : 0]);
    P.solid(b, [P.cap(x, base, x, cy + 2.5, r * 0.32 + 0.4, r * 0.28 + 0.3)], STALK, { ambient: 0.45 });
    if (spots) for (const [dx, dy] of [[-0.45, -0.25], [0.3, -0.55], [0.05, 0.1], [0.65, -0.05], [-0.75, 0.25]]) b.pset(x + dx * r, cy + 1 + dy * ry, rgba(250, 246, 236));
  };
  const mush = [
    (b) => shroom(b, 8, 13, 6, 5, CAP[0], true),
    (b) => { shroom(b, 6, 13, 4, 3.4, CAP[1], false); shroom(b, 10, 13, 6, 4, CAP[1], false); shroom(b, 13, 13, 3, 2.6, CAP[1], false); },
    (b) => { shroom(b, 7, 14, 8, 3, CAP[2], false); shroom(b, 11, 14, 5, 2.4, CAP[2], false); },
    (b) => { shroom(b, 6, 13, 5, 3, CAP[3], true); shroom(b, 10, 13, 3.5, 2.4, CAP[3], false); },
  ];
  mush.forEach((f, i) => { const b = buf(18, 16); f(b); add(`mushroom_${i}`, b, 9, 13 + (i === 2 ? 1 : 0), { kind: "plant", light: i === 3 ? { x: 7, y: 8, color: "#7fe8ff", r: 1.5 } : undefined, fx: i === 3 ? "glow" : undefined }); });
}

// ================================================================ rocks
const STONE = reg(H(6, 220, 0.12, [0.2, 0.76], 25), 2);
const STONE_W = reg(H(6, 32, 0.12, [0.2, 0.74], 30), 2);
const MOSS = reg(H(5, 92, 0.38, [0.2, 0.54], 35));
const SANDST = reg(H(6, 24, 0.45, [0.26, 0.78], 30), 2);
function rockShape(cx, base, rx, ry, seed, nv = 9) {
  const r = P.rng(seed), pts = [];
  for (let k = 0; k < nv; k++) {
    const a = Math.PI + (k / (nv - 1)) * Math.PI, rr = 0.82 + r() * 0.3;
    pts.push([cx + Math.cos(a) * rx * rr, base - ry * 0.12 + Math.sin(a) * ry * rr * (k === 0 || k === nv - 1 ? 0.2 : 1)]);
  }
  pts.push([cx + rx * 0.85, base], [cx + rx * 0.3, base + 1], [cx - rx * 0.4, base + 1], [cx - rx * 0.88, base]);
  return pts;
}
function rockDraw(b, o) {
  const { cx, base, rx, ry, seed } = o, pts = rockShape(cx, base, rx, ry, seed, o.nv);
  const rh = P.rockHeight({ sx: o.sx ?? Math.max(5, rx * 0.8), sy: o.sy ?? Math.max(3, ry * 0.5), seed, crack: 0.12, tilt: 1.6, warp: 2 });
  const cy = base - ry * 0.45;
  const height = (x, y) => {
    const dx = (x - cx) / rx, dy = (y - cy) / (ry * 0.85), q = dx * dx + dy * dy;
    return Math.sqrt(Math.max(0, 1 - q)) * ry * 0.9 + rh(x, y) * (o.rough ?? 1.3);
  };
  const strata = o.strata ? (x, y) => 0.86 + 0.14 * Math.sign(Math.sin(y * 1.2 + P.fbm(x * 0.15, y * 0.1, 2, seed) * 3)) : null;
  P.surface(b, { height, cols: o.cols, relief: o.relief ?? 1.1, ambient: 0.34, gain: 1.05, mask: (x, y) => P.inPoly(x + 0.5, y + 0.5, pts), moss: o.moss, mossUp: 0.12, mossCut: 0.42, shade: strata, x0: Math.floor(cx - rx - 2), x1: Math.ceil(cx + rx + 2), y0: Math.floor(base - ry * 1.3 - 2), y1: base + 2 });
  if (o.snow) {
    for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) {
      let top = -1;
      for (let y = Math.floor(base - ry * 1.4); y <= base; y++) if (A(b.get(x, y))) { top = y; break; }
      if (top < 0) continue;
      const d = Math.round(1 + ry * 0.2 * (1 - Math.abs(x - cx) / rx) + P.noise(x * 0.4, 3, seed) * 1.6);
      for (let y = top; y < top + d && y < base - 1; y++) b.pset(x, y, SNOW[P.clamp(4 - (y - top > 1 ? 1 : 0) - (x > cx + rx * 0.3 ? 1 : 0), 0, 4)]);
    }
  }
}
function makeRocks() {
  const defs = [
    ["rock_small", [[5, 4], [6, 4.5], [4.5, 3.6]], STONE, {}, undefined],
    ["rock_med", [[8, 7], [9, 6.5], [7.5, 7.5]], STONE, {}, [1, 1]],
    ["boulder", [[13, 14], [15, 13], [12, 15]], STONE, {}, [2, 1]],
    ["rock_mossy", [[9, 7.5], [12, 9], [7, 5.5]], STONE, { moss: MOSS }, [1, 1]],
    ["rock_sand", [[9, 8], [13, 10], [7, 6]], SANDST, { strata: true, rough: 0.8 }, [1, 1]],
    ["rock_snow", [[9, 7.5], [13, 10], [6, 5]], STONE, { snow: true }, [1, 1]],
  ];
  for (const [nm, sizes, cols, ex, foot] of defs)
    sizes.forEach(([rx, ry], i) => {
      const W = Math.ceil(rx * 2 + 8), Hh = Math.ceil(ry * 1.5 + 8), b = buf(W, Hh), base = Hh - 3;
      rockDraw(b, { cx: W / 2, base, rx, ry, seed: 1100 + nm.length * 13 + i * 7, cols: i === 1 && nm === "rock_small" ? STONE_W : cols, ...ex });
      add(`${nm}_${i}`, b, Math.round(W / 2), base, { kind: "rock", foot: foot && (nm === "boulder" && i === 2 ? [2, 1] : foot) });
    });
}

// ================================================================ wood props
const RINGS = reg(H(5, 34, 0.42, [0.36, 0.78], 25), 2);
function stump(b, cx, base, r, h, bark, mossy, seed) {
  const ry = r * 0.62, top = base - h;
  for (let x = Math.floor(cx - r - 3); x <= cx + r + 3; x++)
    for (let y = Math.floor(top); y <= base + ry; y++) {
      const flare = y > base - 3 ? (y - (base - 3)) * 0.7 : 0, rr = r + flare, u = (x + 0.5 - cx) / rr;
      if (Math.abs(u) > 1 || y > base + ry * 0.7 * Math.sqrt(1 - u * u)) continue;
      const groove = Math.abs(((x - cx + 0.5) * 1.0 + Math.sin(y * 0.7 + x) * 0.3) % 2) < 0.7;
      const v = 0.6 - u * 0.42 - (groove ? 0.16 : 0) - (y > base ? 0.1 : 0);
      b.pset(x, y, bark[P.band(P.clamp(v), bark.length, x, y, 0.15)]);
    }
  for (let y = Math.floor(top - ry - 1); y <= top + ry + 1; y++)
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const dx = (x + 0.5 - cx) / r, dy = (y + 0.5 - top) / ry, d = Math.hypot(dx, dy);
      if (d > 1) continue;
      if (d > 0.8) { b.pset(x, y, bark[dy < 0.2 ? 3 : 1]); continue; }
      const ring = Math.floor(d * r * 0.62 + 0.4) % 2;
      b.pset(x, y, RINGS[d < 0.14 ? 1 : ring ? 2 : dx + dy < 0.2 ? 4 : 3]);
    }
  if (mossy) for (let x = Math.floor(cx - r - 2); x <= cx; x++) for (let y = Math.floor(top + ry * 0.6); y < base + 2; y++) if (A(b.get(x, y)) && P.noise(x * 0.5, y * 0.4, seed) > 0.5) b.pset(x, y, MOSS[P.band(0.65 - (y - top) * 0.05, 5, x, y, 0.3)]);
}
function log(b, x0, x1, cy, r, bark, seed, mossy) {
  const ry = r, ex = r * 0.45;
  for (let x = Math.floor(x0); x <= x1 + ex; x++)
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      const v0 = (y + 0.5 - cy) / ry;
      if (Math.abs(v0) > 1) continue;
      const xr = x1 + ex * Math.sqrt(1 - v0 * v0);
      if (x > xr) continue;
      const v = 0.78 - (v0 + 0.35) * 0.45 + (P.fbm(x * 0.15, y * 0.9, 2, seed) - 0.5) * 0.35;
      let c = bark[P.band(P.clamp(v), bark.length, x, y, 0.2)];
      if (mossy && v0 < -0.2 && P.noise(x * 0.35, y * 0.6, seed) > 0.48) c = MOSS[P.band(0.75 + v0 * 0.2, 5, x, y, 0.3)];
      b.pset(x, y, c);
    }
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(x0 - ex - 1); x <= x0 + ex + 1; x++) {
      const dx = (x + 0.5 - x0) / ex, dy = (y + 0.5 - cy) / ry, d = Math.hypot(dx, dy);
      if (d > 1) continue;
      if (d > 0.8) { b.pset(x, y, bark[2]); continue; }
      const ring = Math.floor(d * r * 0.8) % 2;
      b.pset(x, y, RINGS[P.clamp(4 - ring - (dy > 0.3 ? 1 : 0), 0, 4)]);
    }
}
const DRIFT = reg(H(5, 34, 0.12, [0.36, 0.86], 25), 2);
function makeWoodProps() {
  for (let i = 0; i < 3; i++) {
    const b = buf(28, 24), base = 19;
    stump(b, 14, base, [5.5, 7, 4.5][i], [6, 8, 4][i], BARK.oak, i === 1, 1200 + i);
    add(`stump_${i}`, b, 14, base + 1, { kind: "wood", foot: [1, 1] });
  }
  for (let i = 0; i < 3; i++) {
    const b = buf(40, 16);
    log(b, 6, [32, 30, 26][i], 8, [4, 4.5, 3.5][i], i === 2 ? BARK.birch : BARK.oak, 1210 + i, i === 1);
    if (i === 2) for (let x = 8; x < 26; x++) for (let y = 4; y < 13; y++) if (BARK.birch.includes(b.get(x, y)) && P.hash(x >> 1, y, 1215) < 0.12) b.pset(x, y, BARK.birchMark);
    add(`log_${i}`, b, 19, 12, { kind: "wood", foot: [2, 1] });
  }
  for (let i = 0; i < 3; i++) {
    const b = buf(36, 16), r = P.rng(1220 + i);
    let x = 4, y = 10, w = 2.4;
    const segs = [];
    for (let k = 0; k < 5; k++) { const nx = x + 5 + r() * 2, ny = y + (r() - 0.5) * 3; segs.push([x, y, nx, ny, w, w * 0.85]); x = nx; y = ny; w *= 0.88; }
    for (const s of segs) P.limb(b, ...s, DRIFT);
    P.limb(b, segs[1][2], segs[1][3], segs[1][2] + 3, segs[1][3] - 4, 1, 0.6, DRIFT);
    if (i !== 1) P.limb(b, segs[3][2], segs[3][3], segs[3][2] + 2, segs[3][3] + 3, 0.9, 0.6, DRIFT);
    add(`driftwood_${i}`, b, 16, 13, { kind: "wood" });
  }
}

// ================================================================ crystal, coral, shells, ice, snowman
function shard(b, x, base, h, w, tilt, cols, dim = 0) {
  const tip = [x + tilt * h, base - h - w * 0.9];
  const pts = [[x - w, base], [x + w, base], [x + w + tilt * h, base - h], tip, [x - w + tilt * h, base - h]];
  for (let y = Math.floor(tip[1]); y <= base; y++)
    for (let xx = Math.floor(x - w - 2 + Math.min(0, tilt * h)); xx <= x + w + 2 + Math.max(0, tilt * h); xx++) {
      if (!P.inPoly(xx + 0.5, y + 0.5, pts)) continue;
      const t = P.clamp((base - y) / h), c = x + tilt * h * t, u = (xx + 0.5 - c) / w;
      let k = u < -0.35 ? 4 : u < 0.3 ? 3 : 1;
      if (y < base - h + 1) k = u < 0 ? 5 : 3;
      if (Math.abs(u + 0.35) < 0.15 && t > 0.2) k = 5;
      k -= dim;
      b.pset(xx, y, cols[P.clamp(k, 0, cols.length - 1)]);
    }
}
const ICE = reg(H(6, 196, 0.45, [0.42, 0.96], 25), 2);
function makeMinerals() {
  const CR = [reg(H(6, 186, 0.7, [0.24, 0.9], 30), 2), reg(H(6, 272, 0.55, [0.24, 0.86], 30), 2), reg(H(6, 330, 0.6, [0.28, 0.88], 30), 2)];
  const LC = ["#6ff0ff", "#c08cff", "#ff8ad0"];
  for (let i = 0; i < 3; i++) {
    const b = buf(36, 34), base = 30, cx = 18;
    rockDraw(b, { cx, base: base + 1, rx: 10, ry: 4, seed: 1300 + i, cols: STONE });
    const sh = [[-6, 10, 2.2, -0.35, 1], [5, 12, 2.4, 0.3, 1], [-1, 20, 3, 0.05, 0], [3, 9, 2, 0.15, 0], [-4, 8, 1.8, -0.2, 0]];
    for (const [dx, h, w, t, dim] of sh) shard(b, cx + dx, base, h * (0.85 + i * 0.1), w, t, CR[i], dim);
    add(`crystal_${i}`, b, cx, base + 1, { kind: "rock", foot: [1, 1], light: { x: cx, y: base - 12, color: LC[i], r: 2.5 }, fx: "glow" });
  }
  // coral
  const CO = [reg(H(6, 352, 0.62, [0.3, 0.78], 30)), reg(H(6, 22, 0.75, [0.34, 0.76], 30)), reg(H(6, 290, 0.45, [0.3, 0.76], 30)), reg(H(6, 30, 0.6, [0.3, 0.8], 30))];
  { // branching
    const b = buf(30, 28), r = P.rng(1400);
    const grow = (x, y, a, L, w, d) => {
      const x1 = x + Math.cos(a) * L, y1 = y + Math.sin(a) * L;
      P.limb(b, x, y, x1, y1, w, w * 0.85, CO[0]);
      if (d === 0) { P.solid(b, [P.ell(x1, y1, w + 0.4, w + 0.4)], CO[0], { ambient: 0.4 }); return; }
      for (const s of [-1, 1]) grow(x1, y1, a + s * (0.4 + r() * 0.3), L * 0.75, w * 0.8, d - 1);
    };
    grow(15, 25, -Math.PI / 2, 7, 1.6, 3);
    add(`coral_0`, b, 15, 25, { kind: "water" });
  }
  { // brain coral
    const b = buf(24, 18);
    P.solid(b, [P.ell(12, 11, 8, 5.5)], CO[3], { ambient: 0.35 });
    const ci = idxOf(CO[3]);
    for (let y = 0; y < 18; y++) for (let x = 0; x < 24; x++) {
      const k = ci(b.get(x, y)); if (k < 1) continue;
      if (Math.abs(Math.sin(x * 1.1 + Math.sin(y * 0.9) * 2.2 + P.fbm(x * 0.2, y * 0.2, 2, 1401) * 3)) < 0.38) b.pset(x, y, CO[3][Math.max(0, k - 2)]);
    }
    add(`coral_1`, b, 12, 16, { kind: "water" });
  }
  { // sea fan
    const b = buf(28, 28), r = P.rng(1402);
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI / 2 + (k / 8 - 0.5) * 2.2;
      let x = 14, y = 25;
      for (let s = 0; s < 4; s++) { const L = 5 - s * 0.6, aa = a + (r() - 0.5) * 0.4, nx = x + Math.cos(aa) * L, ny = y + Math.sin(aa) * L * 0.9; P.limb(b, x, y, nx, ny, 0.6, 0.5, CO[2]); x = nx; y = ny; }
    }
    for (let y = 4; y < 24; y += 3) for (let x = 2; x < 26; x++) if (A(b.get(x, y - 1)) || A(b.get(x, y + 1))) if (!A(b.get(x, y)) && Math.hypot(x - 14, (y - 25) * 1.1) < 19 && P.hash(x, y, 1403) < 0.5) b.pset(x, y, CO[2][2]);
    add(`coral_2`, b, 14, 25, { kind: "water" });
  }
  { // tube coral
    const b = buf(26, 22);
    for (const [dx, h, rr] of [[-5, 7, 2.2], [5, 9, 2.4], [0, 12, 2.6], [-2, 5, 1.8], [7, 5, 1.8]]) {
      P.solid(b, [P.cap(13 + dx, 19, 13 + dx, 19 - h, rr, rr * 1.1)], CO[1], { ambient: 0.35 });
      for (let y = -2; y <= 2; y++) for (let x = -3; x <= 3; x++) { const q = (x / (rr * 0.8)) ** 2 + (y / (rr * 0.45)) ** 2; if (q < 1) b.pset(13 + dx + x, 19 - h + y - 0.5, q < 0.45 ? CO[1][0] : CO[1][4]); }
    }
    add(`coral_3`, b, 13, 19, { kind: "water" });
  }
  // shells
  const SH = reg(H(5, 20, 0.45, [0.5, 0.92], 25), 2), CONCH = reg(H(5, 28, 0.6, [0.4, 0.88], 25), 2), STAR = reg(H(5, 18, 0.75, [0.32, 0.72], 25), 2), SNAIL = reg(H(5, 300, 0.25, [0.4, 0.86], 25), 2);
  { const b = buf(14, 12); // scallop
    for (let y = 0; y < 12; y++) for (let x = 0; x < 14; x++) {
      const dx = x + 0.5 - 7, dy = 9.5 - (y + 0.5), a = Math.atan2(dx, dy), d = Math.hypot(dx, dy * 1.15);
      if (d > 5.6 || Math.abs(a) > 1.25) continue;
      const rib = Math.floor((a + 1.25) / 0.36) % 2;
      b.pset(x, y, SH[P.clamp(3 - rib - (dx > 1.5 ? 1 : 0) + (d < 1.5 ? 1 : 0), 0, 4)]);
    }
    b.rect(5, 9, 9, 11, SH[2]); add(`shell_0`, b, 7, 10, { kind: "beach" }); }
  { const b = buf(14, 12); // conch spiral
    P.solid(b, [P.ell(6, 6, 4.5, 3.2, -0.3), P.cap(8, 6, 12, 4, 1.8, 0.6)], CONCH, { ambient: 0.4 });
    for (let t = 0; t < 9; t++) { const a = t * 0.9, rr = 3.2 - t * 0.32; b.pset(Math.round(5 + Math.cos(a) * rr), Math.round(6 + Math.sin(a) * rr * 0.7), CONCH[1]); }
    add(`shell_1`, b, 7, 9, { kind: "beach" }); }
  { const b = buf(14, 12); // starfish
    const prims = [];
    for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k / 5) * Math.PI * 2; prims.push(P.cap(7, 6, 7 + Math.cos(a) * 5, 6 + Math.sin(a) * 4, 1.6, 0.6)); }
    P.solid(b, prims, STAR, { ambient: 0.4 });
    b.pset(7, 6, STAR[4]); b.pset(7, 4, STAR[4]); b.pset(5, 6, STAR[4]); b.pset(9, 6, STAR[4]);
    add(`shell_2`, b, 7, 9, { kind: "beach" }); }
  { const b = buf(12, 12); // snail / moon shell
    P.solid(b, [P.ell(6, 6, 3.8, 3.2)], SNAIL, { ambient: 0.4 });
    for (let t = 0; t < 14; t++) { const a = t * 0.55, rr = 3 - t * 0.2; b.pset(Math.round(6 + Math.cos(a) * rr), Math.round(6 + Math.sin(a) * rr * 0.85), SNAIL[1]); }
    add(`shell_3`, b, 6, 9, { kind: "beach" }); }
  // ice chunks: faceted, top faces lightest
  for (let i = 0; i < 3; i++) {
    const rx = [7, 10, 5][i], ry = [7, 9, 5][i], W = rx * 2 + 8, Hh = ry * 2 + 6, b = buf(W, Hh), base = Hh - 3, cx = W / 2, r = P.rng(1500 + i);
    const pts = []; const nv = 7;
    for (let k = 0; k < nv; k++) { const a = Math.PI + (k / (nv - 1)) * Math.PI; pts.push([cx + Math.cos(a) * rx * (0.8 + r() * 0.3), base - ry * 0.1 + Math.sin(a) * ry * (0.75 + r() * 0.4) * (k === 0 || k === nv - 1 ? 0.15 : 1)]); }
    pts.push([cx + rx * 0.8, base], [cx - rx * 0.8, base]);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      if (!P.inPoly(x + 0.5, y + 0.5, pts)) continue;
      const v = P.voronoi(x / (rx * 0.55), y / (ry * 0.5), 1510 + i), nxv = P.hash(v.cx, v.cy, 1511) - 0.5;
      const upF = (base - y) / (ry * 1.6);
      let k = Math.round(2 + upF * 2.5 - nxv * 2 - (x - cx) / rx * 0.8);
      if (v.edge < 0.08) k += 1;
      b.pset(x, y, ICE[P.clamp(k, 0, 5)]);
    }
    b.pset(Math.round(cx - rx * 0.3), Math.round(base - ry * 1.2 + 2), rgba(255, 255, 255));
    add(`ice_${i}`, b, Math.round(cx), base, { kind: "rock", foot: i === 2 ? undefined : [1, 1] });
  }
  // snowman
  const CARROT = reg(H(3, 24, 0.85, [0.35, 0.62], 15)), SCARF = [reg(H(4, 356, 0.7, [0.25, 0.6], 25)), reg(H(4, 205, 0.6, [0.25, 0.6], 25))];
  for (let i = 0; i < 2; i++) {
    const b = buf(30, 34), cx = 15, base = 31;
    P.limb(b, cx - 4, base - 15, cx - 10, base - 20, 0.6, 0.5, BARK.oak);
    P.limb(b, cx + 4, base - 15, cx + 10, base - 19, 0.6, 0.5, BARK.oak);
    P.solid(b, [P.ell(cx, base - 6, 7, 6)], SNOW, { ambient: 0.42 });
    P.solid(b, [P.ell(cx, base - 15, 5, 4.6)], SNOW, { ambient: 0.42 });
    P.solid(b, [P.ell(cx, base - 22.5, 3.8, 3.6)], SNOW, { ambient: 0.42 });
    for (let x = cx - 4; x <= cx + 4; x++) { b.pset(x, base - 19, SCARF[i][x < cx ? 2 : 1]); b.pset(x, base - 18, SCARF[i][x < cx ? 1 : 0]); }
    b.rect(cx + 2, base - 18, cx + 4, base - 13, SCARF[i][1]); b.pset(cx + 2, base - 13, SCARF[i][2]);
    const coal = rgba(36, 34, 44);
    b.pset(cx - 1.5, base - 24, coal); b.pset(cx + 1.5, base - 24, coal);
    b.pset(cx, base - 22, CARROT[2]); b.pset(cx + 1, base - 22, CARROT[1]); b.pset(cx + 2, base - 22, CARROT[0]);
    for (const y of [base - 16, base - 13, base - 8]) b.pset(cx, y, coal);
    if (i === 1) { b.rect(cx - 3, base - 29, cx + 4, base - 26, rgba(40, 40, 52)); b.rect(cx - 4, base - 26, cx + 5, base - 25, rgba(58, 56, 72)); }
    add(`snowman_${i}`, b, cx, base, { kind: "prop", foot: [1, 1] });
  }
}

makeBushes();
makeGroundPlants();
makeRocks();
makeWoodProps();
makeMinerals();

// ================================================================ FX sprites
const ap = (b, x, y, rgb, a) => {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= b.w || y >= b.h || a <= 0) return;
  const i = y * b.w + x, old = b.px[i] >>> 24, na = Math.round(P.clamp(a) * 255);
  if (na >= old) b.px[i] = rgba(rgb[0], rgb[1], rgb[2], na);
};
const bmp = (rows, map, ox = 0, oy = 0, b) => {
  b = b || buf(rows[0].length + ox, rows.length + oy);
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (map[ch] != null) b.pset(x + ox, y + oy, map[ch]); }));
  return b;
};
const qa = (a, steps = 4) => Math.round(P.clamp(a) * steps) / steps;

// soft see-through puff: a smooth metaball cluster (one big body + two shoulder lobes) lit from the top-left,
// three flat tone bands, alpha steps only at the rim. No lumps: lobes melt with a soft union.
function puffFrames(n, W, Hh, cols, o) {
  const frames = [], r = P.rng(o.seed);
  const subs = [{ dx: 0, dy: -0.12, r: 1 }, { dx: -0.62, dy: 0.22, r: 0.7 }, { dx: 0.6, dy: 0.26, r: 0.66 }, { dx: (r() - 0.5) * 0.3, dy: -0.6, r: 0.55 }];
  for (let f = 0; f < n; f++) {
    const t = f / Math.max(1, n - 1), b = buf(W, Hh), R = o.r0 + (o.r1 - o.r0) * P.ease.quad(t), fl = o.flat || 1;
    const cx = W / 2 + (o.drift || 0) * t, cy = Hh - 2 - o.r0 * fl - (o.rise || 0) * t;
    const fade = o.a * (1 - Math.pow(t, 1.5) * 0.8);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (const s2 of subs) {
        const rr = s2.r * R * (1 + (s2.dy < -0.4 ? -0.25 * t : 0.08 * t));
        const q = ((x + 0.5 - (cx + s2.dx * R)) / rr) ** 2 + ((y + 0.5 - (cy + s2.dy * R * fl)) / (rr * fl)) ** 2;
        v += Math.exp(-q * 1.6);
      }
      if (v < 0.2) continue;
      const nx = (x + 0.5 - cx) / R, ny = (y + 0.5 - cy) / (R * fl);
      const lit = -(nx * 0.7 + ny * 0.9) + (v - 0.6) * 0.6;
      const k = lit > 0.55 ? 3 : lit > -0.05 ? 2 : lit > -0.6 ? 1 : 0;
      const a = qa(fade * (v > 0.34 ? 1 : 0.55), 4);
      if (a > 0) ap(b, x, y, cols[Math.min(k, cols.length - 1)], a);
    }
    frames.push(b);
  }
  return frames;
}
function heartShape(b, cx, cy, s, cols) {
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const u = (x + 0.5 - cx) / s, v = -(y + 0.5 - cy) / s, q = u * u + v * v - 1;
    if (q * q * q - u * u * v * v * v > 0) continue;
    const k = u + v * -1 < -0.6 ? 2 : u - v > 0.7 ? 0 : 1;
    b.pset(x, y, cols[k]);
  }
}
function leafShape(b, cx, cy, L, Wd, ang, sq, cols) {
  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
    const ww = Wd * sq * (u > 0 ? 1 - (u / L) * 0.55 : 1);
    if ((u / L) ** 2 + (v / Math.max(0.5, ww)) ** 2 > 1) continue;
    const rib = Math.abs(v) < 0.5 && sq > 0.45;
    b.pset(x, y, cols[rib ? 1 : v * (sq > 0 ? 1 : -1) < 0 ? 3 : 2]);
  }
}
function bubbleBox(glyph) {
  const W = 13, Hh = 12, b = buf(W, Hh), wh = rgba(252, 250, 244), sh = rgba(214, 216, 230);
  for (let y = 0; y <= 9; y++) for (let x = 0; x <= 12; x++) {
    const corner = (x === 0 || x === 12) && (y === 0 || y === 9);
    if (corner) continue;
    b.pset(x, y, y >= 8 || x === 12 ? sh : wh);
  }
  b.pset(4, 10, sh); b.pset(5, 10, sh); b.pset(4, 11, sh);
  if (glyph) glyph(b);
  return b;
}
const INK = reg([rgba(40, 36, 60), rgba(70, 66, 96)], 1);
OUT.set(rgba(252, 250, 244), [INK[0], INK[0]]); OUT.set(rgba(214, 216, 230), [INK[0], INK[0]]);

function makeFX() {
  const fx = (name, frames, ax, ay, fps, ex = {}) => add(`fx_${name}`, frames, ax, ay, { kind: "fx", fps, noOutline: !ex.outline, ...ex });
  // spark (forge)
  {
    const W = rgba(255, 252, 220), Y = rgba(255, 214, 90), O = rgba(250, 140, 40), Rd = rgba(200, 60, 30);
    const f = [
      [".......", "...o...", "...y...", ".oywyo.", "...y...", "...o...", "......."],
      [".......", ".o...o.", "..y.y..", "...w...", "..y.y..", ".o...o.", "......."],
      ["o.....o", ".......", "..o.o..", "...y...", "..o.o..", ".......", "o.....o"],
      [".......", ".......", "...r...", "..r.r..", "...r...", ".......", "......."],
    ].map((rows) => bmp(rows, { w: W, y: Y, o: O, r: Rd }));
    fx("spark", f, 3, 3, 12, { light: { x: 3, y: 3, color: "#ffb040", r: 1 } });
  }
  // ember: rises, cools
  {
    const C = [[255, 236, 150], [255, 170, 50], [230, 90, 24], [140, 46, 30]];
    const f = C.map((c, k) => { const b = buf(5, 10); const y = 8 - k * 2; ap(b, 2, y, c, 1); ap(b, 2, y + 1, c, 0.5); if (k < 2) ap(b, 3, y, C[k + 1], 0.8); return b; });
    fx("ember", f, 2, 9, 6, { light: { x: 2, y: 6, color: "#ff8a30", r: 0.6 } });
  }
  fx("smoke_puff", puffFrames(6, 24, 24, [[92, 90, 104], [134, 132, 144], [176, 174, 184], [208, 206, 214]], { seed: 1, r0: 2.4, r1: 6.4, rise: 8, drift: 1.5, a: 0.85 }), 12, 23, 6);
  fx("steam_puff", puffFrames(6, 22, 24, [[196, 210, 222], [222, 232, 240], [240, 246, 250], [255, 255, 255]], { seed: 2, r0: 2, r1: 5.6, rise: 10, drift: -1, a: 0.7 }), 11, 23, 8);
  fx("dust_puff", puffFrames(5, 24, 12, [[150, 120, 84], [186, 158, 112], [212, 188, 142], [232, 214, 174]], { seed: 3, r0: 2, r1: 5.4, rise: 3, a: 0.8, flat: 0.6 }), 12, 11, 10);
  // music notes
  {
    const NOTE = reg([rgba(40, 36, 60), rgba(120, 100, 200), rgba(250, 246, 220), rgba(255, 255, 255)], 1);
    const m = { "#": NOTE[2], h: NOTE[3], s: NOTE[1] };
    const n0 = ["..#...", "..h#..", "..#.#.", "..#..#", "..#...", "..#...", ".##...", "#h#s..", ".##..."];
    const n1 = ["..######", "..h#####", "..#....#", "..#....#", "..#....#", ".##...##", "#h#s.#h#", ".##...##"];
    const tilt = (rows) => rows.map((r, i) => (i < rows.length / 2 ? "." + r.slice(0, -1) : r));
    fx("music_note_0", [bmp(n0, m), bmp(tilt(n0), m)], 3, 8, 3, { outline: true, allDark: true });
    fx("music_note_1", [bmp(n1, m), bmp(tilt(n1), m)], 4, 7, 3, { outline: true, allDark: true });
  }
  // heart pulse
  {
    const HC = reg([rgba(170, 20, 50), rgba(232, 52, 74), rgba(255, 150, 160)], 0);
    const a = buf(13, 12), b2 = buf(13, 12);
    heartShape(a, 6.5, 5.6, 3.6, HC); heartShape(b2, 6.5, 5.2, 4.4, HC);
    a.pset(3, 3, rgba(255, 230, 230)); b2.pset(3, 2, rgba(255, 230, 230));
    fx("heart", [a, b2], 6, 11, 4, { outline: true });
  }
  // bubble
  {
    const f = [[3, 3], [3.5, 2.8], [2.8, 3.5]].map(([rx, ry]) => {
      const b = buf(9, 9);
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
        const d = Math.hypot((x + 0.5 - 4.5) / rx, (y + 0.5 - 4.5) / ry);
        if (d > 1.05) continue;
        if (d > 0.72) ap(b, x, y, x + y < 8 ? [220, 248, 255] : [120, 190, 220], 0.9);
        else ap(b, x, y, [170, 225, 245], 0.25);
      }
      ap(b, 3, 3, [255, 255, 255], 1); ap(b, 4, 3, [255, 255, 255], 0.7);
      return b;
    });
    fx("bubble", f, 4, 8, 4);
  }
  // sparkle / twinkle
  {
    const Wt = [255, 255, 250], Yl = [255, 236, 150];
    const f = [1, 2, 4, 2].map((s) => {
      const b = buf(9, 9);
      ap(b, 4, 4, Wt, 1);
      for (let k = 1; k <= s; k++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ap(b, 4 + dx * k, 4 + dy * k, k === s ? Yl : Wt, k === s && s > 1 ? 0.7 : 1);
      if (s >= 4) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) ap(b, 4 + dx, 4 + dy, Yl, 0.8);
      return b;
    });
    fx("sparkle", f, 4, 4, 8);
  }
  // falling leaves (4-frame tumble) and petal
  const LC = [[110, 0.6, [0.18, 0.56]], [52, 0.85, [0.3, 0.66]], [26, 0.85, [0.3, 0.62]], [4, 0.7, [0.26, 0.56]]];
  const tumble = [[0.3, 1], [1.3, 0.45], [2.3, 0.95], [3.2, -0.35]];
  LC.forEach(([h, s, l], i) => {
    const cols = reg(H(4, h, s, l, 30), 1);
    const f = tumble.map(([a, sq]) => { const b = buf(9, 9); leafShape(b, 4.5, 4.5, 3.4, 1.7, a, Math.abs(sq), sq < 0 ? [cols[0], cols[0], cols[1], cols[2]] : cols); return b; });
    fx(`leaf_${i}`, f, 5, 5, 6, { outline: true });
  });
  {
    const cols = reg(H(4, 338, 0.6, [0.55, 0.9], 25), 1);
    const f = tumble.map(([a, sq]) => { const b = buf(7, 7); leafShape(b, 3.5, 3.5, 2.2, 1.6, a, Math.abs(sq) + 0.1, [cols[1], cols[1], cols[2], cols[3]]); return b; });
    fx("petal", f, 3, 3, 6);
  }
  // raindrop, splash ring
  {
    const f = [0, 1].map((k) => { const b = buf(3, 8); for (let y = 0; y < 6 + k; y++) ap(b, 1, y, [200, 225, 255], qa(0.3 + (y / 6) * 0.6)); return b; });
    fx("raindrop", f, 1, 7, 8);
    const s = [2, 4, 6, 7.5].map((rx, k) => {
      const b = buf(17, 10), ry = rx * 0.42, a = [0.9, 0.75, 0.5, 0.25][k];
      for (let y = 0; y < 10; y++) for (let x = 0; x < 17; x++) { const d = Math.hypot((x + 0.5 - 8.5) / rx, (y + 0.5 - 7) / ry); if (d > 0.7 && d < 1.15) ap(b, x, y, y < 7 ? [236, 250, 255] : [170, 220, 240], a); }
      if (k < 2) for (const [dx, dy] of [[-2, -3 - k * 2], [2, -2 - k * 2], [0, -4 - k * 2]]) ap(b, 8 + dx * (1 + k), 7 + dy, [230, 248, 255], 0.9 - k * 0.3);
      return b;
    });
    fx("splash", s, 8, 7, 10);
  }
  // firefly glow
  {
    const f = [2.4, 3.2, 2.6, 1.6].map((rr) => {
      const b = buf(9, 9);
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const d = Math.hypot(x + 0.5 - 4.5, y + 0.5 - 4.5); if (d < rr) ap(b, x, y, [190, 255, 100], qa(d < rr * 0.5 ? 0.55 : 0.28)); }
      ap(b, 4, 4, [246, 255, 200], 1);
      return b;
    });
    fx("firefly", f, 4, 4, 4, { light: { x: 4, y: 4, color: "#c8ff6a", r: 1 } });
  }
  // butterflies
  {
    const sets = [[rgba(60, 30, 20), rgba(236, 120, 30), rgba(255, 196, 90)], [rgba(30, 40, 90), rgba(60, 130, 230), rgba(150, 210, 255)]];
    const open = ["...a...a...", "....a.a....", ".ddd.b.ddd.", "dllmdbdmlld", "dlmmmbmmmld", ".dmmmbmmmd.", "..ddmbmdd..", ".dlmmbmmld.", ".dmmdbdmmd.", "..dd...dd.."];
    const half = ["...a...a...", "....a.a....", "..dd.b.dd..", "..dlmbmld..", "..dlmbmld..", "..dmmbmmd..", "...dmbmd...", "..dlmbmld..", "..dmdbdmd..", "...d...d..."];
    const shut = ["...a...a...", "....a.a....", "....dbd....", "....lbl....", "....mbm....", "....mbm....", "....dbd....", "....lbl....", "....dbd....", "..........."];
    sets.forEach((c, i) => { reg(c, 0); const m = { d: c[0], m: c[1], l: c[2], b: rgba(30, 26, 30), a: rgba(30, 26, 30) }; fx(`butterfly_${i}`, [bmp(open, m), bmp(half, m), bmp(shut, m), bmp(half, m)], 5, 9, 10); });
  }
  // gull, 4-frame flap
  {
    const G = reg([rgba(60, 64, 80), rgba(150, 156, 172), rgba(246, 246, 250)], 0);
    const m = { d: G[0], g: G[1], w: G[2], b: G[2], y: rgba(240, 180, 40) };
    const up = ["d.......d", ".g.....g.", "..g...g..", "...wbw...", "....y...."];
    const mid = [".........", ".........", "dggwbwggd", "...www...", "....y...."];
    const dn = [".........", "...www...", "..gwbwg..", ".g..y..g.", "d.......d"];
    fx("bird", [bmp(up, m), bmp(mid, m), bmp(dn, m), bmp(mid, m)], 4, 4, 8, { outline: true });
  }
  // emotes
  {
    const RED = rgba(220, 40, 50), BLU = rgba(50, 90, 210);
    const ex = (dy) => (b) => { b.rect(5, 1 + dy, 7, 5 + dy, RED); b.rect(5, 6 + dy, 7, 8 + dy, RED); b.px[(6 + dy) * b.w + 5] = 0; b.px[(6 + dy) * b.w + 6] = 0; };
    const exf = [0, -1].map((d) => bubbleBox((b) => { b.rect(5, 2 + d + 1, 7, 6 + d + 1, RED); b.rect(5, 7 + d + 1, 7, 8 + d + 1, RED); }));
    void ex;
    fx("emote_exclaim", exf, 4, 11, 3, { outline: true });
    const q = [".###.", "#...#", "...#.", "..#..", ".....", "..#.."];
    const qf = [1, 0].map((d) => bubbleBox((b) => bmp(q, { "#": BLU }, 4, 1 + d, b)));
    fx("emote_question", qf, 4, 11, 3, { outline: true });
    const DOT = rgba(80, 76, 100);
    const df = [1, 2, 3].map((n) => bubbleBox((b) => { for (let k = 0; k < n; k++) b.rect(2 + k * 3.5, 4, 4 + k * 3.5, 6, DOT); }));
    fx("emote_dots", df, 4, 11, 3, { outline: true });
    const HC = [rgba(170, 20, 50), rgba(232, 52, 74), rgba(255, 150, 160)];
    const hf = [2.3, 2.9].map((s) => bubbleBox((b) => heartShape(b, 6.5, 4.4, s, HC)));
    fx("emote_heart", hf, 4, 11, 3, { outline: true });
  }
  // zzz
  {
    const Z = reg([rgba(40, 50, 90), rgba(170, 200, 255), rgba(236, 244, 255)], 0);
    const z3 = ["###", "..#", ".#.", "###"], z4 = ["####", "..#.", ".#..", "####"], z5 = ["#####", "...#.", "..#..", ".#...", "#####"];
    const f = [1, 2, 3].map((n) => { const b = buf(14, 14); bmp(z3, { "#": Z[1] }, 1, 9, b); if (n > 1) bmp(z4, { "#": Z[2] }, 5, 5, b); if (n > 2) bmp(z5, { "#": Z[2] }, 9, 0, b); return b; });
    fx("zzz", f, 2, 13, 2, { outline: true, allDark: true });
  }
  // ground shadows (semi-transparent)
  [["s", 5, 2.2], ["m", 9, 3.6], ["l", 15, 5.5]].forEach(([n, rx, ry]) => {
    const W = Math.ceil(rx * 2 + 2), Hh = Math.ceil(ry * 2 + 2), b = buf(W, Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const d = Math.hypot((x + 0.5 - W / 2) / rx, (y + 0.5 - Hh / 2) / ry); if (d <= 1) ap(b, x, y, [16, 20, 44], d < 0.6 ? 0.42 : d < 0.85 ? 0.3 : 0.16); }
    add(`shadow_${n}`, b, Math.floor(W / 2), Math.floor(Hh / 2), { kind: "fx", noOutline: true });
  });
}
makeFX();

// ================================================================ pack + write
function pack(maxW = 1024) {
  const items = SPR.map((sp) => ({ sp, w: sp.frames[0].w * sp.frames.length + (sp.frames.length - 1), h: sp.frames[0].h }));
  items.sort((a, b) => b.h - a.h || b.w - a.w);
  let x = 1, y = 1, shelf = 0;
  for (const it of items) {
    if (x + it.w + 1 > maxW) { x = 1; y += shelf + 1; shelf = 0; }
    it.x = x; it.y = y; x += it.w + 1; shelf = Math.max(shelf, it.h);
  }
  const used = y + shelf + 1;
  let H2 = 16; while (H2 < used) H2 *= 2;
  return { items, W: maxW, H: H2, used };
}
function writeAtlas() {
  const { items, W, H: Hh, used } = pack(1024);
  const img = buf(W, Hh), json = { image: "nature.png", w: W, h: Hh, sprites: {} };
  for (const { sp, x, y } of items) {
    const fw = sp.frames[0].w, fh = sp.frames[0].h;
    sp.frames.forEach((f, k) => { for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) img.px[(y + j) * W + x + k * (fw + 1) + i] = f.px[j * fw + i]; });
    const e = { x, y, w: fw, h: fh, ax: sp.ax, ay: sp.ay };
    if (sp.frames.length > 1) { e.frames = sp.frames.length; e.fps = sp.fps ?? 4; e.gap = 1; }
    if (sp.foot) e.foot = sp.foot;
    if (sp.light) e.light = sp.light;
    if (sp.fx) e.fx = sp.fx;
    e.kind = sp.kind;
    json.sprites[sp.name] = e;
  }
  P.save(img, path.join(OUTDIR, "nature.png"));
  const keys = Object.keys(json.sprites).sort();
  const sorted = {}; for (const k of keys) sorted[k] = json.sprites[k];
  json.sprites = sorted;
  const body = keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(sorted[k])}`).join(",\n");
  fs.writeFileSync(path.join(OUTDIR, "nature.json"), `{ "image": "nature.png", "w": ${W}, "h": ${Hh},\n "sprites": {\n${body}\n } }\n`);
  return { W, Hh, used, n: items.length };
}

// ---------------------------------------------------------------- preview
const blendPx = (dst, i, c) => {
  const a = c >>> 24;
  if (!a) return;
  if (a === 255) { dst.px[i] = c; return; }
  const [r, g, b] = unp(c), [R, G, B] = unp(dst.px[i]), u = a / 255;
  dst.px[i] = rgba(R + (r - R) * u, G + (g - G) * u, B + (b - B) * u);
};
const get = (name) => SPR.find((s) => s.name === name);
function stamp(dst, name, x, y, frame = 0) {
  const sp = get(name); if (!sp) throw new Error("no sprite " + name);
  const f = sp.frames[frame % sp.frames.length], x0 = Math.round(x - sp.ax), y0 = Math.round(y - sp.ay);
  for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
    const X = x0 + i, Y = y0 + j;
    if (X >= 0 && Y >= 0 && X < dst.w && Y < dst.h) blendPx(dst, Y * dst.w + X, f.px[j * f.w + i]);
  }
}
// 24px placeholder villager for scale only
function person(dst, x, y, shirt) {
  const b = buf(12, 26), skin = reg(H(4, 28, 0.45, [0.3, 0.72], 20)), cl = reg(H(4, shirt, 0.55, [0.22, 0.6], 25)), tr = reg(H(4, 220, 0.3, [0.16, 0.42], 20)), hair = reg(H(4, 20, 0.4, [0.1, 0.3], 20));
  P.solid(b, [P.cap(4.5, 18, 4.5, 23, 1.3), P.cap(7.5, 18, 7.5, 23, 1.3)], tr, { ambient: 0.4 });
  P.solid(b, [P.cap(6, 11, 6, 17.5, 3.2, 3.4)], cl, { ambient: 0.4 });
  P.solid(b, [P.ell(6, 6, 3.6, 3.8)], skin, { ambient: 0.45 });
  P.solid(b, [P.ell(6, 4.3, 3.8, 2.6)], hair, { ambient: 0.45 });
  b.pset(5, 7, rgba(40, 30, 30)); b.pset(7, 7, rgba(40, 30, 30));
  const o = outlineAuto(b);
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) { const X = x - 7 + i, Y = y - 25 + j; if (X >= 0 && Y >= 0 && X < dst.w && Y < dst.h) blendPx(dst, Y * dst.w + X, o.px[j * o.w + i]); }
}
function scene() {
  const W = 512, Hh = 288, b = buf(W, Hh);
  const GR = H(5, 96, 0.36, [0.34, 0.5], 30), SA = H(4, 40, 0.45, [0.66, 0.8], 20), WA = H(4, 186, 0.5, [0.4, 0.6], 25), SN = H(4, 212, 0.25, [0.82, 0.95], 15), DG = H(4, 110, 0.32, [0.2, 0.36], 30);
  const shore = (y) => 300 + Math.sin(y * 0.05) * 10, sea = (y) => 382 + Math.sin(y * 0.07 + 1) * 6, snowEdge = (x) => 92 + Math.sin(x * 0.08) * 6;
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const n = P.fbm(x * 0.03, y * 0.03, 3, 7), k = P.band(n, 4, x, y, 0.3);
    let c;
    if (x > 300 && y < snowEdge(x)) c = SN[P.band(n * 0.9 + 0.1, 4, x, y, 0.3)];
    else if (x < 150 && y < 90 + Math.sin(x * 0.07) * 8) c = DG[k];
    else if (x < shore(y)) c = GR[P.band(n * 0.8 + 0.1, 5, x, y, 0.3)];
    else if (x < sea(y)) c = SA[P.band(n * 0.7 + 0.2, 4, x, y, 0.3)];
    else { const d = x - sea(y); c = d < 3 ? rgba(240, 250, 250) : WA[P.clamp(3 - P.band(P.clamp(d / 110), 4, x, y, 0.3), 0, 3)]; }
    b.px[y * W + x] = c;
  }
  const L = [];
  const put = (name, x, y, f = 0) => L.push({ name, x, y, f });
  const sh = (s, x, y) => L.push({ name: "shadow_" + s, x: x + 3, y: y, f: 0, z: -1 });
  // forest edge (top-left): dense dark forest trees, then oaks spilling out
  [[18, 70, 0], [52, 62, 1], [88, 74, 2], [122, 66, 0], [36, 96, 1], [70, 100, 2], [106, 98, 0], [142, 92, 1]].forEach(([x, y, i]) => { sh("l", x, y); put(`forest_${i}`, x, y, (x >> 3) % 3); });
  [[176, 110, "oak_big_0"], [30, 150, "oak_med_1"], [210, 160, "oak_small_2"], [120, 140, "birch_1"], [150, 150, "birch_0"], [62, 210, "willow_0"], [250, 104, "oak_med_2"]].forEach(([x, y, n]) => { sh(n.includes("small") ? "m" : "l", x, y); put(n, x, y, 1); });
  [[90, 160, "bush_0"], [196, 132, "bush_berry_1"], [240, 196, "bush_hibiscus_0"], [100, 230, "rock_mossy_0"], [128, 200, "stump_0"], [160, 236, "log_1"], [44, 248, "fern_1"], [200, 222, "flowers_0"], [176, 186, "flowers_1"], [224, 240, "flowers_3"], [148, 172, "mushroom_0"], [60, 176, "grass_tall_0"], [78, 186, "grass_tall_0"], [230, 212, "grass_tall_1"], [16, 210, "reeds_0"], [112, 262, "sunflower_0"], [270, 150, "rock_med_0"], [186, 262, "boulder_1"], [250, 270, "bush_1"], [132, 116, "mushroom_1"], [20, 270, "lilypad_2"]].forEach(([x, y, n]) => put(n, x, y, (x >> 2) % 3));
  // beach (right): palms, coconut palms, shells, driftwood; coral + splash in water
  [[312, 150, "palm_0"], [350, 196, "palm_coconut_0"], [300, 240, "palm_2"], [362, 120, "palm_coconut_2"], [330, 280, "palm_1"]].forEach(([x, y, n]) => { sh("m", x, y); put(n, x, y, 1); });
  [[340, 230, "shell_0"], [356, 252, "shell_2"], [326, 210, "shell_1"], [370, 168, "driftwood_0"], [300, 186, "rock_sand_1"], [282, 214, "grass_tall_2"], [410, 210, "coral_0"], [440, 240, "coral_3"], [430, 180, "fx_splash"], [460, 150, "lilypad_1"]].forEach(([x, y, n]) => put(n, x, y, 1));
  // snow (top-right)
  [[330, 70, "pine_snow_0"], [372, 56, "pine_snow_1"], [420, 74, "pine_snow_2"], [470, 62, "pine_snow_0"], [500, 84, "pine_snow_1"], [446, 40, "pine_1"]].forEach(([x, y, n]) => { sh("m", x, y); put(n, x, y, (x >> 3) % 3); });
  [[396, 86, "snowman_0"], [350, 90, "rock_snow_1"], [480, 96, "ice_1"], [440, 98, "ice_2"]].forEach(([x, y, n]) => put(n, x, y));
  L.sort((p2, q) => (p2.z ?? 0) - (q.z ?? 0) || p2.y - q.y);
  // people for scale, sorted in with the rest
  const ppl = [[150, 206, 4], [320, 226, 200], [410, 104, 140]];
  let pi = 0;
  for (const it of L) {
    while (pi < ppl.length && it.z !== -1 && ppl[pi][1] < it.y) { person(b, ...ppl[pi]); pi++; }
    stamp(b, it.name, it.x, it.y, it.f);
  }
  while (pi < ppl.length) { person(b, ...ppl[pi]); pi++; }
  // a few fx in the air
  stamp(b, "fx_butterfly_0", 186, 176); stamp(b, "fx_leaf_1", 196, 70, 1); stamp(b, "fx_leaf_2", 230, 86, 2); stamp(b, "fx_bird", 420, 150, 0); stamp(b, "fx_bird", 440, 160, 2);
  stamp(b, "fx_emote_heart", 150, 176); stamp(b, "fx_music_note_0", 330, 196); stamp(b, "fx_sparkle", 470, 92, 2);
  return b;
}
function preview(stats) {
  const sc = scene().scaled(2);
  const comp = (f) => { const o = buf(f.w, f.h); o.clear([48, 52, 62]); for (let i = 0; i < f.px.length; i++) blendPx(o, i, f.px[i]); return o; };
  const items = SPR.map((s) => ({ buf: comp(s.frames[0]), label: s.name.replace(/_/g, " ") + (s.frames.length > 1 ? " x" + s.frames.length : "") }));
  const sheet = P.sheet(items, { cols: 16, scale: 2, labelScale: 1, gap: 6 });
  // animation strips: every frame of a few animated sprites, plus a frame-diff map
  const anim = [];
  for (const n of ["oak_big_0", "palm_0", "willow_1", "pine_snow_1", "grass_tall_0", "reeds_1", "fx_smoke_puff", "fx_bird", "fx_leaf_2"]) {
    const sp = get(n);
    sp.frames.forEach((f, k) => anim.push({ buf: comp(f), label: `${n} ${k}`.replace(/_/g, " ") }));
  }
  const an = P.sheet(anim, { cols: 14, scale: 2, labelScale: 1, gap: 6 });
  const W = Math.max(sc.w, sheet.w, an.w), out = buf(W, sc.h + sheet.h + an.h + 40);
  out.clear([22, 22, 26]);
  const blitB = (src, ox, oy) => { for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) out.px[(oy + j) * W + ox + i] = src.px[j * src.w + i]; };
  P.text(out, 6, 6, `NATURE ATLAS ${stats.W}X${stats.Hh} - ${stats.n} SPRITES - SCENE 2X`, [235, 235, 235], 2);
  blitB(sc, 0, 20); blitB(an, 0, 24 + sc.h); blitB(sheet, 0, 28 + sc.h + an.h);
  P.save(out, path.join(PREV, "nature_preview.png"));
}

// ================================================================ run
makeTrees();
if (require.main === module) {
  const st = writeAtlas();
  preview(st);
  console.log(`${st.n} sprites, atlas ${st.W}x${st.Hh} (rows used ${st.used})`);
}
module.exports = { SPR };
