"use strict";
const G = require("../gen_tiles.js");
const { P, T, REG, VARS, WEIGHTS, ROOT } = G;
const fs = require("fs"), path = require("path");

const COLS = 32;
// layout: animated tiles keep their frames in one row
let cx = 0, cy = 0;
const placed = [];
for (const t of REG) {
  const n = t.frames.length;
  if (cx + n > COLS) { cx = 0; cy++; }
  placed.push({ ...t, x: cx, y: cy });
  cx += n;
}
const rows = cy + 1;
let H = 16; while (H < rows * T) H *= 2;
const W = COLS * T;
const atlas = new P.Buf(W, H);
const tiles = {};
for (const t of placed) {
  t.frames.forEach((f, i) => { for (let j = 0; j < T; j++) atlas.px.set(f.px.subarray(j * T, (j + 1) * T), (t.y * T + j) * W + (t.x + i) * T); });
  const e = { x: t.x, y: t.y };
  if (t.frames.length > 1) { e.frames = t.frames.length; e.fps = t.fps ?? 4; }
  tiles[t.name] = e;
}
for (const k in VARS) tiles[k] = { ...tiles[k + "_0"], variants: VARS[k], ...(WEIGHTS[k] ? { weights: WEIGHTS[k] } : {}) };
const json = {
  image: "tiles.png", w: W, h: H, tile: T, gutter: 0, cols: COLS,
  note: "Tile coords x,y are in 16px cell units. Animated tiles: frames laid out to the right in the same row. 'name' = 'name_0' plus variants count; all variants of a name tile seamlessly with each other. *_edge_N: N is a 4-bit mask N=1,E=2,S=4,W=8 of neighbours that are a DIFFERENT material; the tile is transparent (frayed) toward those sides, layer it over the neighbour's base. door_*_top sits above door_*_bottom. Decals (window_*, door_*, awning_*_edge, chimney*) have transparent backgrounds and are overlaid on wall tiles.",
  tiles,
};
fs.mkdirSync(path.join(ROOT, "assets/preview"), { recursive: true });
P.save(atlas, path.join(ROOT, "assets/tiles.png"));
fs.writeFileSync(path.join(ROOT, "assets/tiles.json"), JSON.stringify(json, null, 1));
console.log(`atlas ${W}x${H}, ${REG.length} tiles, ${rows} rows`);
G.ATLAS = { atlas, tiles, placed };

// --- debug seam sheet: each variant group shown as a 5x5 random mix of its variants
if (process.env.DEBUG) {
  const want = process.env.DEBUG.split(",");
  const items = [];
  const groups = {};
  for (const t of REG) {
    const m = t.name.match(/^(.*)_(\d+)$/);
    const g = m ? m[1] : t.name;
    (groups[g] = groups[g] || []).push(t);
  }
  for (const g in groups) {
    if (want[0] !== "all" && !want.some((w) => g.startsWith(w))) continue;
    const list = groups[g];
    if (g.endsWith("_edge")) {
      const b = new P.Buf(8 * 17, 34);
      list.forEach((t, i) => { const f = t.frames[0], ox = (i % 8) * 17, oy = (i >> 3) * 17; for (let j = 0; j < 16; j++) for (let x = 0; x < 16; x++) b.px[(oy + j) * b.w + ox + x] = f.px[j * 16 + x]; });
      items.push({ buf: b, label: g, scale: 4 });
      continue;
    }
    const N = 5, b = new P.Buf(N * T, N * T), r = P.rng(5);
    for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
      const topT = REG.find((q) => q.name === g + "_top" || q.name === g + "_ridge"); const botT = REG.find((q) => q.name === g + "_eave" || q.name === g + "_base"); const wl = WEIGHTS[g] || list.map(() => 1), tot = wl.reduce((a, b) => a + b, 0); let q = r() * tot, ii = 0; while (q > wl[ii] && ii < wl.length - 1) q -= wl[ii++]; const t = ty === 0 && topT ? topT : ty === N - 1 && botT ? botT : list[ii], f = t.frames[(tx + ty) % t.frames.length] && t.frames[0];
      for (let j = 0; j < T; j++) b.px.set(f.px.subarray(j * T, (j + 1) * T), (ty * T + j) * b.w + tx * T);
    }
    items.push({ buf: b, label: g + " " + list.length, scale: 6 });
  }
  P.save(P.sheet(items, { cols: +(process.env.COLS || 4) }), process.env.OUT || "/tmp/dbg.png");
}
require("./preview.js");
// --- debug animation sheet: DEBUGANIM=name1,name2 -> each frame tiled 3x3, plus change ratio per frame
if (process.env.DEBUGANIM) {
  const items = [];
  for (const nm of process.env.DEBUGANIM.split(",")) {
    const t = REG.find((r) => r.name === nm);
    if (!t) continue;
    const rates = [];
    t.frames.forEach((f, i) => {
      const b = new P.Buf(48, 48);
      b.clear([40, 120, 70]);
      for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const c = f.px[(y % 16) * 16 + (x % 16)]; if (c >>> 24) b.px[y * 48 + x] = c; }
      const g = t.frames[(i + 1) % t.frames.length];
      let n = 0; for (let k = 0; k < 256; k++) if (f.px[k] !== g.px[k]) n++;
      rates.push((n / 256).toFixed(2));
      items.push({ buf: b, label: nm.slice(0, 10) + " " + i, scale: 4 });
    });
    console.log(nm, "change/frame", rates.join(" "));
  }
  P.save(P.sheet(items, { cols: 8, labelScale: 1 }), process.env.OUT || "/tmp/anim.png");
}
