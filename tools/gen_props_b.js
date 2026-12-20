// Props atlas B: stations (second half) + world furniture.
// node tools/gen_props_b.js  ->  assets/props_b.png, assets/props_b.json, assets/preview/props_b_preview.png
"use strict";
const fs = require("fs");
const path = require("path");
const K = require("./propkit_b.js");
const { P, R, FIRE, mk, C, area, box, cyl, ellipse, poly, post, beam, rod, solid, outline, flame, glow } = K;

const DEFS = [];
// add(name, W, H, ax, ay, draw(b, f, F), meta) — draw in local coords 0..W-1 / 0..H-1; ay = ground line row.
// meta: { frames, fps, foot, light:{x,y,color,r}, fx, post(b,f,F) drawn after the outline (emissive / see-through) }
const add = (name, W, H, ax, ay, draw, meta = {}) => DEFS.push({ name, W, H, ax, ay, draw, meta });

const rr = (seed) => P.rng(seed);
const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length];
// draw a part into its own layer, give it its own outline, then lay it over b (keeps overlapping parts apart)
const layer = (b, fn) => {
  const t = new P.Buf(b.w, b.h);
  fn(t); outline(t);
  for (let i = 0; i < t.px.length; i++) if (t.px[i] >>> 24) b.px[i] = t.px[i];
};

// ---------------------------------------------------------------- shared pieces
function crate(b, x, y, w = 14, h = 10, d = 7, r = R.woodL) {
  // top face planks
  box(b, { x, y: y - h, w, h: 0, d, r, top: 0.82, topSeams: (i) => i % 4 === 3 });
  // front: inner panel (darker vertical planks)
  area(b, x, y - h, x + w, y, null, (px, py) => r[(px - x) % 4 === 3 ? 2 : 3]);
  // frame boards
  for (let i = 0; i < w; i++) { b.pset(x + i, y - h, r[5]); b.pset(x + i, y - h + 1, r[4]); b.pset(x + i, y - 1, r[3]); b.pset(x + i, y - 2, r[4]); }
  for (let j = 0; j < h; j++) { b.pset(x, y - h + j, r[4]); b.pset(x + 1, y - h + j, r[4]); b.pset(x + w - 2, y - h + j, r[3]); b.pset(x + w - 1, y - h + j, r[3]); }
  // diagonal brace
  for (let k = 0; k <= w - 5; k++) {
    const px = x + 2 + k, py = Math.round(y - 3 - ((h - 5) * k) / (w - 5));
    b.pset(px, py, r[4]); b.pset(px, py + 1, r[2]);
  }
  // nails
  for (const [i, j] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) b.pset(x + i, y - h + j, R.iron[2]);
}

function barrel(b, cx, y, rx = 6, h = 13, r = R.wood) {
  const ry = 2.5;
  cyl(b, { cx, y, rx, ry, h, r, bulge: 1, lo: 0.1, span: 0.78, top: false,
    staves: (nx) => Math.abs(Math.sin(nx * 4.2)) < 0.12,
    bands: [[2, 3, R.iron], [h - 2, h - 1, R.iron]] });
  const yt = y - ry - h;
  ellipse(b, cx, yt, rx, ry, (px, py, dx, dy) => {
    const q = dx * dx + dy * dy;
    if (q > 0.55) return dy < 0 ? r[2] : r[3];
    return C(R.woodL, 0.62 - 0.2 * dx, px, py, (px - cx + 20) % 3 === 0 ? -1 : 0);
  });
}

function book(b, x, y, w, h, r) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) b.pset(x + i, y - h + j, r[i === 0 ? 4 : i === w - 1 && w > 2 ? 2 : 3]);
  if (h > 5) b.pset(x + (w > 2 ? 1 : 0), y - h + 2, r[5]);
}

function grassTuft(b, x, y, r = R.grass) {
  b.pset(x, y - 1, r[3]); b.pset(x + 1, y - 2, r[4]); b.pset(x + 2, y - 1, r[3]); b.pset(x + 1, y - 1, r[2]);
}

function flower(b, x, y, r, big = false) {
  b.pset(x, y, r[4]); b.pset(x + 1, y, r[3]); b.pset(x, y + 1, r[3]); b.pset(x + 1, y + 1, r[2]);
  if (big) { b.pset(x - 1, y, r[3]); b.pset(x, y - 1, r[5]); }
  b.pset(x, y, R.yellow[5]);
}

// ---------------------------------------------------------------- batch 1
add("crate", 18, 20, 9, 18, (b) => crate(b, 2, 18), { foot: [1, 1] });

add("crate_stack", 34, 34, 17, 32, (b) => {
  crate(b, 2, 32, 14, 10, 7, R.woodL);
  crate(b, 17, 32, 14, 10, 7, R.wood);
  crate(b, 9, 22, 14, 10, 7, R.woodL);
}, { foot: [2, 1] });

add("barrels", 32, 30, 16, 28, (b) => {
  barrel(b, 9, 21, 6, 13);
  barrel(b, 23, 22, 6, 13, R.woodDark);
  barrel(b, 16, 29, 6, 14);
}, { foot: [2, 1] });

add("bench", 34, 24, 17, 22, (b) => {
  // back legs/uprights (iron)
  post(b, 4, 6, 17, 2, R.iron); post(b, 28, 6, 17, 2, R.iron);
  // back rest boards
  beam(b, 2, 32, 6, 3, R.woodL); beam(b, 2, 32, 10, 3, R.woodL);
  // seat (top face visible) + front edge
  box(b, { x: 2, y: 19, w: 30, h: 2, d: 5, r: R.woodL, top: 0.75, front: 0.45, topSeams: (i, j) => j === 2 });
  // front legs + arm rests
  post(b, 4, 19, 22, 2, R.iron); post(b, 28, 19, 22, 2, R.iron);
  post(b, 4, 15, 17, 2, R.iron); post(b, 28, 15, 17, 2, R.iron);
  beam(b, 2, 8, 13, 2, R.iron); beam(b, 26, 32, 13, 2, R.iron);
}, { foot: [2, 1] });

add("scaffold", 46, 64, 23, 62, (b) => {
  const pole = R.woodPale, gy = 62, back = 8;
  // back poles
  post(b, 6, 4, gy - back, 2, pole, { d: -1 }); post(b, 38, 4, gy - back, 2, pole, { d: -1 });
  // back ledgers
  beam(b, 6, 40, 14, 2, pole, { d: -1 }); beam(b, 6, 40, 34, 2, pole, { d: -1 });
  // platforms (planks)
  for (const py of [gy - 22, gy - 44]) box(b, { x: 3, y: py, w: 40, h: 2, d: back, r: R.woodL, top: 0.78, front: 0.5, topSeams: (i, j) => j % 3 === 2, seams: (i) => i % 10 === 9 });
  // front poles
  post(b, 3, 2, gy, 3, pole); post(b, 40, 2, gy, 3, pole);
  // front ledgers + guard rail
  beam(b, 3, 43, gy - 30, 2, pole); beam(b, 3, 43, gy - 52, 2, pole); beam(b, 3, 43, gy - 8, 2, pole);
  // diagonal brace
  rod(b, 6, gy - 3, 39, gy - 21, pole, 2);
  // ladder on right side
  post(b, 30, gy - 44, gy, 1, R.wood); post(b, 35, gy - 44, gy, 1, R.wood);
  for (let y = gy - 42; y < gy; y += 4) beam(b, 30, 36, y, 1, R.wood);
  // rope lashings
  for (const [x, y] of [[3, gy - 30], [40, gy - 30], [3, gy - 52], [40, gy - 52], [3, gy - 8], [40, gy - 8]]) { b.pset(x + 1, y, R.rope[4]); b.pset(x + 1, y + 1, R.rope[2]); }
  // bucket + bricks on top platform
  cyl(b, { cx: 12, y: gy - 46, rx: 3, h: 4, r: R.iron, inner: 0.7 });
  box(b, { x: 22, y: gy - 46, w: 8, h: 3, d: 3, r: R.brick, seams: (i, j) => j === 1 || (i === 4) });
}, { foot: [3, 1] });

add("bookshelf", 32, 42, 16, 40, (b) => {
  const r = rr(7), gy = 40;
  box(b, { x: 2, y: gy, w: 28, h: 34, d: 5, r: R.wood, top: 0.7, front: 0.42 });
  // inner back panel per shelf
  const shelves = [gy - 30, gy - 22, gy - 14, gy - 6];
  for (let s = 0; s < 4; s++) {
    const top = shelves[s] - 0 , bot = top + 7;
    area(b, 4, top, 28, bot, null, (x, y) => C(R.woodDark, 0.2 + 0.1 * ((y - top) / 7), x, y));
    let x = 4;
    while (x < 27) {
      const w = r() < 0.3 ? 3 : 2, h = 5 + Math.floor(r() * 2.5);
      if (x + w > 28) break;
      if (r() < 0.12) { x += 2; continue; }
      book(b, x, bot, w, Math.min(h, 7), pick(r, [R.red, R.blue, R.green, R.yellow, R.purple, R.teal, R.leather, R.orange]));
      x += w;
    }
    beam(b, 3, 29, bot, 1, R.wood, { d: 1 });
  }
  // crown moulding
  beam(b, 2, 30, gy - 34, 1, R.woodL);
}, { foot: [2, 1] });

function tent(b, canvas, trim, seed) {
  const cx = 20, gy = 34, hw = 17, ap = gy - 24, back = 9;
  // roof planes going back
  poly(b, [[cx, ap - back], [cx, ap], [cx - hw, gy], [cx - hw, gy - back]], (x, y) => C(canvas, 0.75 - 0.1 * ((y - ap) / 24), x, y, (x - (cx - hw)) % 6 === 0 ? -1 : 0));
  poly(b, [[cx, ap - back], [cx, ap], [cx + hw, gy], [cx + hw, gy - back]], (x, y) => C(canvas, 0.38 - 0.1 * ((y - ap) / 24), x, y));
  // front triangle
  poly(b, [[cx, ap], [cx - hw, gy], [cx + hw + 1, gy]], (x, y) => C(canvas, 0.52 - 0.12 * ((x - cx + hw) / (2 * hw)), x, y));
  // trim along front edges
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    b.pset(Math.round(cx - hw * t), Math.round(ap + 24 * t), trim[4]);
    b.pset(Math.round(cx + hw * t), Math.round(ap + 24 * t), trim[2]);
  }
  // door opening
  poly(b, [[cx, ap + 6], [cx - 7, gy], [cx + 8, gy]], (x, y) => C(R.black, 0.15 + 0.2 * ((y - ap) / 24), x, y));
  // tied flaps
  poly(b, [[cx, ap + 6], [cx - 7, gy], [cx - 10, gy], [cx - 4, gy - 12]], (x, y) => C(canvas, 0.72, x, y));
  poly(b, [[cx, ap + 6], [cx + 8, gy], [cx + 11, gy], [cx + 4, gy - 12]], (x, y) => C(canvas, 0.34, x, y));
  b.pset(cx - 5, gy - 12, trim[3]); b.pset(cx + 5, gy - 12, trim[3]);
  // pole tip
  post(b, cx, ap - 3, ap + 1, 1, R.wood);
  b.line(cx, ap - back - 2, cx, ap - back, R.wood[3]);
  // guy ropes + pegs
  b.line(cx - 1, ap - 1, cx - hw - 3, gy - 2, R.rope[3]); b.line(cx + 1, ap - 1, cx + hw + 3, gy - 2, R.rope[3]);
  post(b, cx - hw - 3, gy - 2, gy, 1, R.wood); post(b, cx + hw + 3, gy - 2, gy, 1, R.wood);
}
add("tent_0", 42, 38, 20, 34, (b) => tent(b, R.canvas, R.leather, 1), { foot: [2, 2] });
add("tent_1", 42, 38, 20, 34, (b) => tent(b, R.teal, R.cream, 2), { foot: [2, 2] });
add("tent_2", 42, 38, 20, 34, (b) => tent(b, R.red, R.yellow, 3), { foot: [2, 2] });

add("street_lamp", 14, 46, 7, 44, (b) => {
  const gy = 44;
  // base
  box(b, { x: 3, y: gy, w: 8, h: 3, d: 3, r: R.iron });
  post(b, 5, gy - 9, gy - 3, 4, R.iron);
  post(b, 6, 12, gy - 9, 2, R.iron);
  // lantern
  beam(b, 3, 11, 10, 2, R.iron);
  area(b, 4, 4, 10, 10, null, (x, y) => (x === 4 || x === 9 || x === 7 ? R.iron[x === 4 ? 3 : 2] : R.yellow[y < 7 ? 5 : 4]));
  poly(b, [[7, 0], [2, 4], [12, 4]], (x, y) => C(R.iron, 0.6 - 0.1 * (x - 2) / 10, x, y));
  b.pset(7, 0, R.iron[4]);
}, { foot: [1, 1], light: { x: 7, y: 7, color: "#ffd27a", r: 5 }, fx: "glow" });

// fountain: animated water
add("fountain", 52, 46, 26, 43, (b, f, F) => {
  const cx = 26, gy = 43;
  // outer basin wall (cylinder) with water inside
  cyl(b, { cx, y: gy, rx: 23, ry: 9, h: 6, r: R.stone, lo: 0.25, span: 0.55, inner: 0.84,
    staves: (nx) => Math.abs(Math.sin(nx * 7)) < 0.1, topV: 0.85,
    innerCol: (x, y, nx, ny) => {
      const d = Math.hypot(nx, ny * 1.0);
      const rip = Math.sin(d * 14 - (f / F) * Math.PI * 2 * 2);
      return C(R.water, 0.35 + 0.18 * ny + (rip > 0.75 ? 0.22 : 0) + (ny < -0.5 ? -0.12 : 0), x, y);
    } });
  // central column + upper bowl
  post(b, cx - 2, gy - 26, gy - 13, 4, R.stone);
  cyl(b, { cx, y: gy - 24, rx: 8, ry: 3, h: 3, r: R.stone, inner: 0.75, lo: 0.25, span: 0.55,
    innerCol: (x, y, nx, ny) => C(R.water, 0.55 + 0.2 * ny, x, y) });
  post(b, cx - 1, gy - 34, gy - 28, 2, R.stone);
  ellipse(b, cx, gy - 34, 2, 1.2, (x, y) => R.stone[4]);
}, { frames: 4, fps: 6, foot: [3, 2], fx: "bubbles",
  post: (b, f, F) => {
    const cx = 26, gy = 43;
    // jet from top + spill from bowl edges (animated drops)
    const wl = R.water;
    for (let i = 0; i < 4; i++) { b.pset(cx, gy - 35 - i, wl[5]); }
    for (const s of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const t = k / 6, x = cx + s * (2 + 4 * t), y = gy - 38 + 10 * t * t;
        if ((k + f) % 4 !== 0) b.pset(x, y, wl[k < 3 ? 5 : 4]);
      }
      // spill from upper bowl to basin
      for (let y = gy - 26; y < gy - 12; y++) {
        const x = cx + s * 9 + s * Math.floor((y - (gy - 26)) / 6);
        if ((y + f * 2) % 5 !== 0) b.pset(x, y, wl[(y + f) % 3 === 0 ? 5 : 4]);
      }
      // splash
      for (let k = 0; k < 3; k++) if ((k + f) % 2 === 0) b.pset(cx + s * (10 + k), gy - 12 - ((k + f) % 2), wl[5]);
    }
  } });

// bonfire (8 frames)
add("bonfire_big", 44, 62, 22, 56, (b) => {
  const cx = 22, gy = 56;
  // stone ring back half
  for (let a = Math.PI; a <= Math.PI * 2 + 0.01; a += Math.PI / 6) solid(b, [P.ell(cx + Math.cos(a) * 17, gy - 5 + Math.sin(a) * 6, 3, 2.2)], R.stone);
  // teepee logs
  const logs = [[-12, 0, -2, -22], [12, 0, 2, -22], [-7, 2, 1, -24], [7, 2, -1, -24], [-14, -2, 6, -18], [14, -2, -6, -18]];
  for (const [x0, y0, x1, y1] of logs) rod(b, cx + x0, gy - 4 + y0, cx + x1, gy - 4 + y1, R.wood, 3);
  // stone ring front half
  for (let a = 0; a <= Math.PI + 0.01; a += Math.PI / 6) solid(b, [P.ell(cx + Math.cos(a) * 17, gy - 5 + Math.sin(a) * 6, 3, 2.2)], R.stone);
}, { frames: 8, fps: 10, foot: [2, 1], light: { x: 22, y: 36, color: "#ff9a3c", r: 7 }, fx: "sparks",
  post: (b, f, F) => {
    flame(b, 22, 52, f, F, { h: 34, w: 11, speed: 1.2, swayAmp: 6, seed: 5 });
    // embers at base
    for (let i = -8; i <= 8; i += 2) b.pset(22 + i, 51 + (Math.abs(i) % 3 === 0 ? 1 : 0), P.col(FIRE[(i + f + 20) % 3 + 1]));
  } });

function statue(b, r, seed) {
  const cx = 13, gy = 50;
  // plinth: two steps
  box(b, { x: 1, y: gy, w: 24, h: 4, d: 7, r: R.stone, top: 0.78, front: 0.42 });
  box(b, { x: 4, y: gy - 4, w: 18, h: 9, d: 5, r: R.stone, top: 0.8, front: 0.48, seams: (i, j) => j === 1 || j === 7 });
  const fy = gy - 15; // feet on the plinth top
  // separate parts painted back to front, each lit on its own so arm, head and robe never melt into one blob
  const crease = (pts) => pts.forEach(([x, y]) => b.pset(x, y, r[1]));
  // robe: flares to the hem, two feet peeking out
  solid(b, [P.cap(cx, fy - 3, cx, fy - 14, 4.6, 3.0)], r, { k: 0.5 });
  area(b, cx - 3, fy - 1, cx - 1, fy, null, () => r[3]); area(b, cx + 1, fy - 1, cx + 3, fy, null, () => r[2]);
  // chest and shoulders
  solid(b, [P.cap(cx - 3, fy - 17, cx + 3, fy - 17, 2.2, 2.2), P.cap(cx, fy - 14, cx, fy - 18, 2.8, 2.6)], r, { k: 0.5 });
  // belt line separates torso from robe
  for (let x = cx - 3; x <= cx + 3; x++) b.pset(x, fy - 14, r[2]);
  // robe folds (fixed one step darker, straight from the belt to the hem)
  crease([[cx - 2, fy - 12], [cx - 2, fy - 11], [cx - 2, fy - 10], [cx - 3, fy - 9], [cx - 3, fy - 8], [cx - 3, fy - 7], [cx - 4, fy - 6], [cx - 4, fy - 5], [cx - 4, fy - 4]]);
  crease([[cx + 1, fy - 11], [cx + 1, fy - 10], [cx + 1, fy - 9], [cx + 2, fy - 8], [cx + 2, fy - 7], [cx + 2, fy - 6], [cx + 2, fy - 5], [cx + 3, fy - 4]]);
  // neck + head with a hair knot, clearly apart from the shoulders
  area(b, cx - 1, fy - 21, cx + 1, fy - 19, null, () => r[2]);
  solid(b, [P.ell(cx, fy - 23.5, 2.6, 2.8)], r, { k: 0.6 });
  solid(b, [P.ell(cx - 1.5, fy - 26, 1.4, 1.2)], r, { k: 0.6 });
  b.pset(cx + 1, fy - 23, r[2]); // eye shadow on the shade side
  if (seed === 1) {
    // torch-bearer: right arm raised high, left arm holding a book at the hip
    solid(b, [P.cap(cx + 3, fy - 17, cx + 6, fy - 22, 1.3, 1.2), P.cap(cx + 6, fy - 22, cx + 7, fy - 28, 1.2, 1.1)], r, { k: 0.5 });
    area(b, cx + 6, fy - 31, cx + 9, fy - 29, null, (x) => r[x === cx + 6 ? 4 : 3]);
    solid(b, [P.ell(cx + 7.5, fy - 32.5, 1.8, 1.6)], r, { k: 0.6 });
    solid(b, [P.cap(cx - 3, fy - 16, cx - 4, fy - 11, 1.3, 1.2)], r, { k: 0.5 });
    area(b, cx - 6, fy - 12, cx - 2, fy - 8, null, (x, y) => (y === fy - 12 ? r[4] : x === cx - 6 ? r[3] : r[2]));
    crease([[cx + 4, fy - 18], [cx + 5, fy - 19]]);
  } else if (seed === 3) {
    // reader: both forearms raised to the chest holding an open book, head bowed toward it
    solid(b, [P.cap(cx - 4, fy - 17, cx - 4, fy - 12, 1.3, 1.2), P.cap(cx + 4, fy - 17, cx + 3, fy - 12, 1.3, 1.2)], r, { k: 0.5 });
    area(b, cx - 4, fy - 13, cx + 5, fy - 9, null, (x, y) => (y === fy - 10 ? r[1] : x === cx ? R.cream[2] : y === fy - 13 ? R.cream[5] : x < cx ? R.cream[4] : R.cream[3]));
    crease([[cx - 3, fy - 16], [cx - 3, fy - 15], [cx + 3, fy - 16], [cx + 3, fy - 15]]);
  } else {
    // keeper with a staff: tall staff in the left hand, right hand on the chest
    for (let y = fy - 30; y <= fy; y++) { b.pset(cx - 5, y, r[3]); b.pset(cx - 6, y, r[4]); }
    solid(b, [P.ell(cx - 5.5, fy - 31, 1.6, 1.4)], r, { k: 0.6 });
    solid(b, [P.cap(cx - 3, fy - 17, cx - 5, fy - 13, 1.3, 1.2)], r, { k: 0.5 });
    solid(b, [P.cap(cx + 3, fy - 17, cx + 3, fy - 13, 1.2, 1.1), P.cap(cx + 3, fy - 13, cx, fy - 15, 1.1, 1.1)], r, { k: 0.5 });
    crease([[cx + 2, fy - 16], [cx + 2, fy - 15]]);
  }
  // plaque
  area(b, 9, gy - 10, 17, gy - 7, null, (x, y) => (y === gy - 9 && x > 9 && x < 16 ? R.brass[2] : R.brass[4]));
}
add("statue_0", 26, 56, 13, 50, (b) => statue(b, mk(36, 0.14, 0.36, 0.94, 20), 1), { foot: [2, 1] });
add("statue_1", 26, 56, 13, 50, (b) => statue(b, mk(168, 0.32, 0.16, 0.62, 30), 2), { foot: [2, 1] });
add("statue_2", 26, 56, 13, 50, (b) => statue(b, mk(28, 0.42, 0.14, 0.62, 30), 3), { foot: [2, 1] });

function flowerBed(b, cols, seed) {
  const r = rr(seed), gy = 20;
  box(b, { x: 1, y: gy, w: 30, h: 4, d: 10, r: R.woodL, top: 0.3, front: 0.48, rTop: R.dirt, seams: (i, j) => i % 10 === 9 });
  // soil edging boards (top rim)
  beam(b, 1, 31, gy - 14, 1, R.woodL); post(b, 1, gy - 14, gy - 4, 1, R.woodL); post(b, 30, gy - 14, gy - 4, 1, R.woodL);
  // leaves + flowers in rows (back row first)
  for (let row = 0; row < 3; row++) {
    const y = gy - 12 + row * 3;
    for (let x = 3 + (row % 2) * 2; x < 28; x += 4 + Math.floor(r() * 2)) {
      solid(b, [P.ell(x + 1, y + 1, 2.2, 1.6)], R.leaf);
      const c = pick(r, cols);
      flower(b, x + Math.floor(r() * 2), y - 1 - Math.floor(r() * 2), c, r() < 0.5);
    }
  }
}
add("flower_bed_0", 32, 26, 16, 20, (b) => flowerBed(b, [R.red, R.yellow, R.orange], 3), { foot: [2, 1] });
add("flower_bed_1", 32, 26, 16, 20, (b) => flowerBed(b, [R.blue, R.purple, R.pink, R.white], 4), { foot: [2, 1] });

// ---------------------------------------------------------------- helpers 2
// table: top surface w x d at height h above ground line gy
function table(b, x, gy, w, d, h, r = R.wood, o = {}) {
  const lg = o.leg ?? 2;
  post(b, x + 1, gy - d - h, gy - d, lg, r, { d: -1 }); post(b, x + w - 1 - lg, gy - d - h, gy - d, lg, r, { d: -1 });
  box(b, { x, y: gy - h + 2, w, h: 2, d, r: o.rt || r, top: o.top ?? 0.78, front: 0.45, topSeams: o.topSeams });
  post(b, x + 1, gy - h + 2, gy, lg, r); post(b, x + w - 1 - lg, gy - h + 2, gy, lg, r);
  return gy - h; // y of the top face front edge (objects on table sit with ground = this - something)
}
// spoked wheel facing camera
function wheel(b, cx, cy, rad, r = R.wood, spokes = 8, rim = R.iron, ph = 0) {
  ellipse(b, cx, cy, rad, rad, (x, y, dx, dy) => {
    const d = Math.hypot(dx, dy);
    if (d > (rad - 1) / rad) return rim[dx + dy < -0.3 ? 4 : dx + dy > 0.4 ? 2 : 3];
    if (d > (rad - 2.2) / rad) return r[dx + dy < 0 ? 4 : 2];
    if (d < 1.6 / rad) return rim[d < 0.8 / rad ? 4 : 2];
    const a = Math.atan2(dy, dx) + ph, k = (a / (Math.PI * 2)) * spokes;
    if (Math.abs(k - Math.round(k)) < 0.5 / (rad * d * 2 * Math.PI / spokes) + 0.02) return r[3];
    return null;
  });
}
function cloth(b, x, y0, y1, w, r, o = {}) { // hanging cloth with folds
  for (let py = y0; py < y1; py++) for (let i = 0; i < w; i++) {
    const fold = Math.sin((i + (o.ph || 0)) * 1.3) * 0.18;
    b.pset(x + i + (o.skew ? Math.round(((py - y0) / (y1 - y0)) * o.skew) : 0), py, C(r, 0.55 + fold - 0.15 * ((py - y0) / (y1 - y0)) - 0.12 * (i / w), x + i, py));
  }
}

// ---------------------------------------------------------------- batch 2
function truss(b, x0, x1, base, apex, r, dd) {
  const cx = (x0 + x1) / 2;
  rod(b, x0, base, cx, apex, r, 3, { d: dd }); rod(b, x1, base, cx, apex, r, 3, { d: dd });
  beam(b, x0, x1 + 1, base, 3, r, { d: dd });
  post(b, Math.round(cx) - 1, apex + 2, base, 3, r, { d: dd });
  rod(b, cx - 1, base - 1, (x0 + cx) / 2 + 1, (base + apex) / 2 + 1, r, 2, { d: dd });
  rod(b, cx + 1, base - 1, (x1 + cx) / 2 - 1, (base + apex) / 2 + 1, r, 2, { d: dd });
}
add("roof_frame", 52, 46, 26, 44, (b) => {
  const gy = 44, back = 12;
  // wall plates (sills) left and right running back
  box(b, { x: 2, y: gy, w: 48, h: 4, d: back, r: R.stone, top: 0.65, front: 0.45, topTest: (x, y) => x < 8 || x > 43, seams: (i) => i % 8 === 7 });
  // back truss
  truss(b, 4, 47, gy - 4 - back, 6, R.woodPale, -1);
  // ridge + purlins (running back->front, drawn as short diagonals)
  for (const t of [0, 0.5]) {
    const xl = P.lerp(26, 4, t), yl = P.lerp(6, gy - 4 - back, t);
    rod(b, xl, yl, xl, yl + back, R.woodPale, 2, { d: -1 });
    const xr = P.lerp(26, 48, t);
    rod(b, xr - 1, yl, xr - 1, yl + back, R.woodPale, 2, { d: -1 });
  }
  // front truss
  truss(b, 4, 47, gy - 4, 6 + back, R.woodPale, 0);
  // pegs
  b.pset(25, 6 + back + 5, R.woodDark[2]); b.pset(10, gy - 7, R.woodDark[2]); b.pset(41, gy - 7, R.woodDark[2]);
}, { foot: [3, 1] });

function vat(b, cx, gy, liquid, r = R.wood) {
  cyl(b, { cx, y: gy, rx: 8, ry: 3.5, h: 8, r, lo: 0.12, span: 0.72, inner: 0.78, rTop: r,
    staves: (nx) => Math.abs(Math.sin(nx * 5)) < 0.13, bands: [[2, 3, R.iron], [7, 8, R.iron]],
    innerCol: (x, y, nx, ny) => C(liquid, 0.4 + 0.25 * ny - 0.15 * nx + (Math.abs(nx + 0.2) < 0.18 && ny < 0 ? 0.25 : 0), x, y) });
}
add("dye_vats", 52, 34, 26, 32, (b) => {
  vat(b, 10, 24, R.red); vat(b, 30, 22, R.blue); vat(b, 22, 32, R.yellow, R.woodDark);
  // dyed cloth draped over rims
  cloth(b, 37, 12, 22, 3, R.blue);
  cloth(b, 2, 14, 23, 3, R.red, { ph: 1 });
  // stirring paddle
  rod(b, 24, 23, 33, 6, R.woodL, 2);
  // drying rack hint
}, { foot: [3, 1], fx: "steam" });

add("tanning_rack", 34, 40, 17, 38, (b) => {
  const gy = 38;
  post(b, 3, 4, gy, 3, R.wood); post(b, 28, 4, gy, 3, R.wood);
  beam(b, 1, 33, 5, 3, R.wood); beam(b, 3, 31, 31, 2, R.wood);
  // hide shape
  const hide = [[8, 9], [13, 8], [17, 10], [21, 8], [26, 9], [25, 15], [27, 21], [25, 27], [21, 28], [17, 26], [13, 28], [9, 27], [7, 21], [9, 15]];
  poly(b, hide, (x, y) => {
    const v = 0.5 + 0.18 * Math.sin(x * 0.4 + y * 0.25) - 0.12 * ((x - 7) / 20) + 0.08 * ((28 - y) / 20);
    return C(R.hide, v, x, y);
  });
  // lashings
  for (const [hx, hy, fx, fy] of [[8, 9, 5, 7], [26, 9, 28, 7], [17, 10, 17, 7], [7, 21, 5, 21], [27, 21, 28, 21], [9, 27, 5, 30], [25, 27, 28, 30], [17, 26, 17, 30]]) b.line(hx, hy, fx, fy, R.rope[4]);
  // scraper leaning
  rod(b, 30, gy, 33, gy - 9, R.woodL, 1);
}, { foot: [2, 1] });

add("glass_furnace", 44, 50, 22, 46, (b, f, F) => {
  const cx = 22, gy = 46;
  // chimney behind
  box(b, { x: 25, y: 18, w: 7, h: 16, d: 4, r: R.brick, seams: (i, j) => j % 3 === 2 || (i + (Math.floor(j / 3) % 2) * 2) % 4 === 0 });
  // stone footing
  box(b, { x: 3, y: gy, w: 38, h: 4, d: 10, r: R.stone, seams: (i) => i % 7 === 6 });
  // brick dome (beehive)
  ellipse(b, cx, gy - 12, 17, 16, (x, y, dx, dy) => {
    if (y > gy - 4) return null;
    const nz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
    const lam = P.clamp(-0.55 * dx - 0.6 * dy + 0.6 * nz);
    const row = Math.floor((y - 2) / 3), mortar = (y - 2) % 3 === 0 || (x + row * 2) % 5 === 0;
    return C(R.brick, 0.15 + 0.75 * lam, x, y, mortar ? -1 : 0);
  });
  // glory hole (mouth) — dark arch
  ellipse(b, cx, gy - 11, 6, 6, (x, y) => (y > gy - 6 ? null : R.black[1]));
  // stone arch around mouth
  for (let a = Math.PI; a <= Math.PI * 2; a += 0.12) b.pset(cx + Math.cos(a) * 7, gy - 11 + Math.sin(a) * 7, R.stone[4]);
  // small side port
  ellipse(b, cx + 11, gy - 17, 2, 2, () => R.black[1]);
  // blowpipe + bench
  rod(b, 2, gy - 2, 12, gy - 18, R.iron, 1);
}, { frames: 4, fps: 6, foot: [3, 2], light: { x: 22, y: 36, color: "#ffa040", r: 5 }, fx: "sparks",
  post: (b, f, F) => {
    const cx = 22, gy = 46, pal = [R.orange[3], R.orange[4], R.yellow[4], R.yellow[5], R.cream[5]];
    ellipse(b, cx, gy - 10, 4.6, 5, (x, y, dx, dy) => {
      if (y > gy - 6) return null;
      const v = 1 - Math.hypot(dx, dy * 0.8) + (P.loopNoise(x * 0.5, y * 0.5, f, F, 0.5) - 0.5) * 0.7;
      return pal[Math.max(0, Math.min(4, Math.floor(v * 5)))];
    });
    ellipse(b, cx + 11, gy - 17, 1.2, 1.2, () => R.yellow[(f % 2) + 4]);
  } });

add("printing_press", 34, 44, 17, 42, (b) => {
  const gy = 42;
  // back posts
  post(b, 6, 4, gy - 8, 3, R.woodDark, { d: -1 }); post(b, 25, 4, gy - 8, 3, R.woodDark, { d: -1 });
  // bed/table (long, runs front)
  box(b, { x: 2, y: gy - 6, w: 30, h: 3, d: 8, r: R.wood, top: 0.7, seams: (i) => i % 10 === 9 });
  // legs
  post(b, 3, gy - 6, gy, 2, R.wood); post(b, 29, gy - 6, gy, 2, R.wood);
  // paper on bed
  box(b, { x: 9, y: gy - 9, w: 10, h: 1, d: 5, r: R.white, top: 0.9 });
  // front posts
  post(b, 4, 2, gy - 6, 3, R.wood); post(b, 27, 2, gy - 6, 3, R.wood);
  // head beam + platen
  beam(b, 3, 31, 3, 4, R.wood); beam(b, 7, 27, 18, 2, R.wood);
  box(b, { x: 10, y: 24, w: 14, h: 3, d: 2, r: R.iron });
  // screw
  for (let y = 7; y < 18; y++) { b.pset(16, y, R.iron[(y % 2) ? 4 : 2]); b.pset(17, y, R.iron[(y % 2) ? 3 : 1]); }
  // bar/lever
  rod(b, 17, 12, 31, 9, R.iron, 2);
  ellipse(b, 31, 9, 1.5, 1.5, () => R.woodDark[3]);
  // stack of printed sheets on floor
  box(b, { x: 22, y: gy + 0, w: 8, h: 3, d: 3, r: R.white, top: 0.9, seams: (i, j) => j === 1 });
}, { foot: [2, 1] });

add("chalkboard", 32, 38, 16, 36, (b) => {
  const gy = 36;
  // rear leg
  rod(b, 16, 3, 16, gy - 5, R.wood, 2, { d: -1 });
  // front legs
  rod(b, 9, 3, 3, gy, R.wood, 2); rod(b, 23, 3, 29, gy, R.wood, 2);
  // board
  area(b, 4, 6, 28, 24, null, (x, y) => (x === 4 || x === 27 || y === 6 || y === 23 ? R.woodL[x === 27 || y === 23 ? 2 : 4] : C(R.slate, 0.55 - 0.15 * ((x - 4) / 24), x, y)));
  // chalk: a sum and a little house
  const ch = R.white[5], ch2 = R.white[3];
  P.text(b, 6, 9, "1+2", ch);
  b.line(6, 16, 15, 16, ch2);
  for (const [x, y] of [[19, 15], [23, 15], [19, 20], [23, 20]]) b.pset(x, y, ch);
  b.line(19, 15, 19, 20, ch); b.line(23, 15, 23, 20, ch); b.line(19, 20, 23, 20, ch); b.line(18, 15, 21, 12, ch); b.line(21, 12, 24, 15, ch);
  P.text(b, 6, 18, "ABC", ch2);
  // tray
  beam(b, 3, 29, 24, 2, R.woodL);
  b.pset(8, 23, R.white[5]); b.pset(9, 23, R.white[4]);
}, { foot: [2, 1] });

add("cradle", 26, 24, 13, 22, (b) => {
  const gy = 22;
  // rockers
  for (let x = 1; x < 25; x++) { const y = gy - 2 + Math.round(((x - 13) / 12) ** 2 * 2); b.pset(x, y, R.wood[3]); b.pset(x, y - 1, R.wood[4]); }
  // basket body (box with spindles)
  box(b, { x: 3, y: gy - 3, w: 20, h: 7, d: 8, r: R.woodL, top: 0.3, front: 0.55, rTop: R.woodDark, seams: (i, j) => j > 1 && j < 6 && i % 3 === 1 });
  // blanket and pillow inside
  box(b, { x: 5, y: gy - 10, w: 16, h: 0, d: 6, r: R.blue, top: 0.6 });
  area(b, 5, gy - 16, 21, gy - 10, (x, y) => y > gy - 16 + 1 || x > 6, (x, y) => (x < 10 ? C(R.white, 0.8, x, y) : C(R.blue, 0.62 + 0.15 * Math.sin(x * 0.9), x, y)));
  // head board (taller at left)
  box(b, { x: 3, y: gy - 10, w: 3, h: 6, d: 8, r: R.woodL, top: 0.8 });
  // rail on top front
  beam(b, 3, 23, gy - 10, 1, R.woodL, { d: 1 });
}, { foot: [1, 1] });

add("telescope", 28, 36, 13, 34, (b) => {
  const gy = 34;
  // tripod
  rod(b, 13, 16, 13, gy - 3, R.wood, 2, { d: -1 }); rod(b, 13, 16, 5, gy, R.wood, 2); rod(b, 13, 16, 21, gy, R.wood, 2);
  // mount
  ellipse(b, 13, 16, 2, 2, () => R.brass[3]);
  // tube (brass) pointing up-right
  const x0 = 4, y0 = 22, x1 = 25, y1 = 5;
  rod(b, x0, y0, x1, y1, R.brass, 4);
  // dark rings + lens
  for (const t of [0.15, 0.55, 0.92]) { const x = P.lerp(x0, x1, t), y = P.lerp(y0, y1, t); rod(b, x - 1, y - 2, x + 1, y + 2, R.leather, 1); }
  ellipse(b, x1 + 0.5, y1 + 0.5, 1.8, 2.2, (x, y, dx) => (dx < 0 ? R.glowBlue[4] : R.glowBlue[2]));
  b.pset(x0 - 1, y0 + 1, R.iron[2]);
}, { foot: [1, 1] });

add("dig_site", 52, 34, 26, 30, (b) => {
  const r = rr(11);
  // spoil heap behind-left
  solid(b, [P.ell(9, 9, 8, 5), P.ell(15, 7, 5, 4)], R.dirt);
  // pit: ground rim (lit dirt) around a sunken floor; far wall faces the camera
  const x0 = 6, x1 = 44, y0 = 10, y1 = 28;
  area(b, x0 - 2, y0 - 2, x1 + 2, y1 + 2, null, (x, y) => C(R.dirt, 0.78 - 0.1 * ((x - x0) / 38), x, y));
  area(b, x0, y0, x1, y1, null, (x, y) => {
    if (y < y0 + 5) return C(R.dirt, 0.5 - 0.12 * ((y - y0) / 5) - 0.08 * ((x - x0) / 38), x, y, (x - x0) % 9 === 0 ? -1 : 0);
    if (x < x0 + 2) return R.dirt[2]; // left inner wall in shade
    return C(R.dirt, 0.18 + 0.12 * ((y - y0 - 5) / 13), x, y);
  });
  // a shelf step on the left side of the floor
  box(b, { x: x0, y: y1, w: 9, h: 2, d: 7, r: R.dirt, top: 0.5, front: 0.3 });
  // grid strings + pegs
  for (const x of [x0, 19, 31, x1 - 1]) { post(b, x, y0 - 3, y0 + 1, 1, R.woodL); post(b, x, y1 - 1, y1 + 2, 1, R.woodL); }
  for (const x of [19, 31]) b.line(x, y0, x, y1, R.white[4]);
  b.line(x0, y0 - 2, x1 - 1, y0 - 2, R.white[4]); b.line(x0, 19, x1 - 1, 19, R.white[3]);
  // finds: pot shards, bone, a bowl
  ellipse(b, 25, 23, 3, 1.6, (x, y, dx) => C(R.clay, 0.6 - 0.3 * dx, x, y));
  b.line(36, 24, 40, 22, R.cream[5]); b.pset(36, 25, R.cream[4]); b.pset(40, 21, R.cream[4]);
  b.pset(14, 17, R.clay[4]); b.pset(15, 17, R.clay[3]);
  // trowel + bucket + sieve on right
  cyl(b, { cx: 48, y: 30, rx: 3, ry: 1.5, h: 4, r: R.iron, inner: 0.7, innerCol: (x, y) => R.dirt[2] });
  rod(b, 44, 32, 47, 29, R.woodL, 1);
}, { foot: [3, 2], fx: "dust" });

add("watchtower", 44, 92, 22, 90, (b) => {
  const gy = 90, back = 10;
  // back legs
  post(b, 8, 34, gy - back, 3, R.wood, { d: -1 }); post(b, 33, 34, gy - back, 3, R.wood, { d: -1 });
  // front legs (splayed)
  rod(b, 7, 36, 4, gy - 1, R.wood, 3); rod(b, 35, 36, 38, gy - 1, R.wood, 3);
  // cross braces
  for (const [ya, yb] of [[42, 62], [62, 86]]) {
    const xa = (y) => P.lerp(7, 4, (y - 36) / (gy - 37)), xb = (y) => P.lerp(35, 38, (y - 36) / (gy - 37));
    rod(b, xa(ya) + 1, ya, xb(yb) - 1, yb, R.wood, 2); rod(b, xb(ya) - 1, ya, xa(yb) + 1, yb, R.wood, 2);
    beam(b, xa(yb), xb(yb) + 1, yb, 2, R.wood);
  }
  // ladder
  post(b, 18, 40, gy, 1, R.woodL); post(b, 24, 40, gy, 1, R.woodL);
  for (let y = 43; y < gy; y += 4) beam(b, 18, 25, y, 1, R.woodL);
  // platform
  box(b, { x: 3, y: 40, w: 38, h: 3, d: back, r: R.woodL, top: 0.75, topSeams: (i) => i % 4 === 3 });
  // cabin posts + railing
  post(b, 4, 16, 37, 2, R.wood); post(b, 38, 16, 37, 2, R.wood); post(b, 20, 16, 37, 2, R.wood);
  area(b, 6, 28, 38, 37, null, (x, y) => C(R.woodL, 0.55 - 0.12 * ((x - 6) / 32), x, y, (x - 6) % 4 === 3 ? -1 : 0));
  beam(b, 3, 41, 27, 2, R.wood);
  // roof (pyramidal)
  poly(b, [[22, 1], [0, 17], [44, 17]], (x, y) => C(R.roofRed, x < 22 ? 0.72 - 0.15 * (y / 17) : 0.4 - 0.1 * (y / 17), x, y, (y % 4 === 3) ? -1 : 0));
  beam(b, 0, 44, 16, 2, R.roofRed, { d: -1 });
  b.pset(22, 0, R.iron[3]);
}, { foot: [2, 2] });

add("fire_bell", 26, 44, 13, 42, (b) => {
  const gy = 42;
  box(b, { x: 2, y: gy, w: 22, h: 3, d: 6, r: R.stone });
  post(b, 3, 10, gy - 3, 3, R.wood); post(b, 20, 10, gy - 3, 3, R.wood);
  beam(b, 1, 25, 10, 3, R.wood);
  // little roof
  poly(b, [[13, 1], [0, 9], [26, 9]], (x, y) => C(R.roofRed, x < 13 ? 0.7 : 0.38, x, y));
  // bell
  const bx = 13;
  b.line(bx, 13, bx, 14, R.iron[2]);
  poly(b, [[bx - 3, 15], [bx + 3, 15], [bx + 4, 21], [bx + 6, 24], [bx - 6, 24], [bx - 4, 21]], (x, y) => C(R.brass, 0.85 - 0.6 * ((x - bx + 6) / 12) + (x === bx - 3 ? 0.15 : 0), x, y));
  b.pset(bx, 25, R.iron[2]);
  // rope
  for (let y = 25; y < gy - 6; y++) b.pset(bx + Math.round(Math.sin(y * 0.4) * 0.6), y, R.rope[(y % 2) ? 4 : 3]);
}, { foot: [1, 1] });

add("lifeguard_tower", 40, 66, 20, 64, (b) => {
  const gy = 64, wh = R.white, back = 8;
  // stilts
  post(b, 7, 30, gy - back, 2, wh, { d: -1 }); post(b, 31, 30, gy - back, 2, wh, { d: -1 });
  post(b, 5, 30, gy, 3, wh); post(b, 32, 30, gy, 3, wh);
  rod(b, 7, 34, 33, 58, wh, 2); rod(b, 33, 34, 7, 58, wh, 2);
  // ramp
  for (let k = 0; k < 20; k++) beam(b, 14 + 0, 26, 32 + k + Math.floor(k * 0.6), 1, R.woodL, { d: k % 2 ? -1 : 0 });
  // platform
  box(b, { x: 3, y: 32, w: 34, h: 3, d: back, r: R.woodL, topSeams: (i) => i % 4 === 3 });
  // hut
  box(b, { x: 7, y: 24, w: 26, h: 12, d: 0, r: R.teal, front: 0.55, seams: (i) => i % 3 === 2 });
  area(b, 11, 15, 19, 21, null, () => R.glowBlue[2]); // window
  area(b, 21, 15, 29, 21, null, () => R.glowBlue[2]);
  b.line(11, 15, 18, 15, R.glowBlue[4]); b.line(21, 15, 28, 15, R.glowBlue[4]);
  // roof
  poly(b, [[20, 2], [3, 12], [37, 12]], (x, y) => C(R.red, x < 20 ? 0.7 : 0.4, x, y, (x % 6 < 3) ? 0 : 1));
  beam(b, 3, 37, 11, 2, R.red, { d: -1 });
  // flag
  post(b, 36, 0, 12, 1, R.iron);
  area(b, 37, 0, 41, 4, null, (x, y) => (y < 2 ? R.red[4] : R.yellow[4]));
  // life ring
  ellipse(b, 34, 28, 3, 3, (x, y, dx, dy) => (Math.hypot(dx, dy) < 0.45 ? null : ((Math.atan2(dy, dx) + 4) * 1.27 | 0) % 2 ? R.red[4] : R.white[5]));
}, { foot: [2, 2] });

// ---------------------------------------------------------------- batch 3
function cheeseWheel(b, cx, gy, rx, h) {
  cyl(b, { cx, y: gy, rx, ry: rx * 0.45, h, r: R.cheese, lo: 0.25, span: 0.65, topV: 0.85, bulge: 0.5 });
}
add("cheese_press", 34, 38, 15, 36, (b) => {
  const gy = 36;
  // base board with drip spout
  box(b, { x: 2, y: gy, w: 24, h: 4, d: 9, r: R.woodL, top: 0.72 });
  b.pset(14, gy, R.woodL[3]); b.pset(14, gy + 1, R.white[4]);
  // posts + crossbeam
  post(b, 3, 6, gy - 4, 3, R.wood); post(b, 22, 6, gy - 4, 3, R.wood);
  beam(b, 1, 27, 6, 4, R.wood);
  // screw + handle
  for (let y = 10; y < 19; y++) { b.pset(13, y, R.woodDark[(y % 2) ? 4 : 2]); b.pset(14, y, R.woodDark[(y % 2) ? 3 : 1]); }
  beam(b, 7, 22, 3, 2, R.woodL); ellipse(b, 14, 4, 2, 2, () => R.woodDark[3]);
  // follower board + mould hoop
  box(b, { x: 8, y: 21, w: 13, h: 2, d: 3, r: R.woodL });
  cyl(b, { cx: 14.5, y: gy - 6, rx: 6, ry: 2.5, h: 8, r: R.woodPale, lo: 0.2, span: 0.65, top: false, bands: [[2, 3, R.iron], [6, 7, R.iron]] });
  // cheese wheels stacked at side
  cheeseWheel(b, 29, gy, 4.5, 4); cheeseWheel(b, 29, gy - 5, 4, 4);
}, { foot: [2, 1] });

add("butcher_block", 30, 30, 15, 28, (b) => {
  const gy = 28;
  // legs
  post(b, 5, 14, gy - 6, 3, R.woodDark, { d: -1 }); post(b, 22, 14, gy - 6, 3, R.woodDark, { d: -1 });
  // thick block: end-grain top (checker of blocks with rings)
  box(b, { x: 3, y: gy - 6, w: 24, h: 9, d: 9, r: R.woodL, top: 0.7, front: 0.5, rTop: R.woodPale,
    topSeams: (i, j) => i % 6 === 5 || j % 4 === 3, seams: (i) => i % 6 === 5 });
  post(b, 4, gy - 6, gy, 3, R.wood); post(b, 23, gy - 6, gy, 3, R.wood);
  beam(b, 6, 24, gy - 3, 2, R.wood, { d: -1 });
  // meat joint
  solid(b, [P.ell(11, 7, 5, 3)], R.meat);
  ellipse(b, 9.5, 6.5, 1.6, 1.1, () => R.cream[5]);
  // cleaver stuck in block
  area(b, 18, 3, 24, 8, (x, y) => !(x === 23 && y === 3), (x, y) => (x === 18 ? R.iron[5] : R.iron[y < 5 ? 4 : 3]));
  rod(b, 23, 4, 27, 1, R.woodDark, 2);
}, { foot: [2, 1] });

add("smokehouse", 40, 64, 20, 50, (b) => {
  const gy = 50;
  // stone base
  box(b, { x: 4, y: gy, w: 32, h: 4, d: 10, r: R.stone, seams: (i) => i % 6 === 5 });
  // plank walls
  box(b, { x: 5, y: gy - 4, w: 30, h: 22, d: 0, r: R.woodDark, front: 0.6, seams: (i) => i % 4 === 3 });
  // door
  area(b, 14, gy - 20, 26, gy - 4, null, (x, y) => C(R.wood, 0.55 - 0.15 * ((x - 14) / 12), x, y, (x - 14) % 4 === 3 ? -1 : 0));
  beam(b, 14, 26, gy - 15, 1, R.woodDark, { d: 1 }); beam(b, 14, 26, gy - 9, 1, R.woodDark, { d: 1 });
  b.pset(24, gy - 12, R.iron[4]);
  // smoke stain + vent slits
  area(b, 8, gy - 24, 32, gy - 22, (x) => x % 3 === 0, () => R.black[1]);
  // shingled gable roof
  const ry0 = gy - 26;
  poly(b, [[20, 8], [1, ry0 + 2], [39, ry0 + 2]], (x, y) => C(R.woodDark, x < 20 ? 0.7 : 0.4, x, y, (y + (x >> 2)) % 3 === 0 ? -1 : 0));
  poly(b, [[20, 8], [1, ry0 + 2], [5, ry0 + 2]], (x, y) => R.woodDark[3]);
  beam(b, 1, 39, ry0 + 1, 2, R.woodDark, { d: 0 });
  // stack
  box(b, { x: 25, y: 14, w: 6, h: 9, d: 3, r: R.stone, seams: (i, j) => j % 3 === 2 });
}, { foot: [2, 2], fx: "smoke", light: undefined });

add("tea_table", 40, 26, 20, 23, (b) => {
  const gy = 23;
  // cushions (back)
  solid(b, [P.ell(20, 6, 6, 2.6)], R.purple);
  // table: low round top
  post(b, 10, 14, gy - 2, 2, R.woodDark); post(b, 28, 14, gy - 2, 2, R.woodDark);
  cyl(b, { cx: 20, y: gy - 4, rx: 14, ry: 5.5, h: 2, r: R.woodDark, topV: 0.75, rTop: R.wood, lo: 0.2, span: 0.6 });
  // floor cushions: flat square pillows with a button tuft, one each side and one in front
  const cushion = (x, y, w, r) => { area(b, x, y - 6, x + w, y, (px, py) => !((px === x || px === x + w - 1) && (py === y - 6 || py === y - 1)), (px, py) => r[py >= y - 2 ? 2 : py === y - 6 || px === x ? 5 : 4]); b.pset(x + (w >> 1), y - 4, r[2]); };
  cushion(0, 20, 8, R.red); cushion(32, 20, 8, R.teal); cushion(15, gy, 10, R.yellow);
  // tray, teapot, cups
  ellipse(b, 19, 9, 8, 2.6, (x, y, dx) => C(R.brass, 0.6 - 0.3 * dx, x, y));
  solid(b, [P.ell(17, 6, 3.4, 3)], R.blue); b.pset(17, 2, R.blue[4]); rod(b, 20, 6, 22, 4, R.blue, 1);
  b.pset(13, 7, R.blue[3]); b.pset(14, 6, R.blue[3]);
  for (const cx of [23, 26]) { area(b, cx - 1, 7, cx + 2, 10, null, (x) => (x === cx - 1 ? R.white[5] : R.white[3])); b.pset(cx, 7, R.leather[2]); }
}, { foot: [2, 1], fx: "steam" });

add("jeweler_bench", 34, 34, 17, 32, (b) => {
  const gy = 32;
  // desk body with drawers
  box(b, { x: 2, y: gy, w: 30, h: 14, d: 9, r: R.wood, top: 0.75, front: 0.42, rTop: R.woodL,
    seams: (i, j) => j === 4 || j === 9 || i === 10 || i === 20 });
  for (const [x, y] of [[6, gy - 12], [16, gy - 12], [26, gy - 12], [6, gy - 7], [26, gy - 7]]) b.pset(x, y, R.brass[4]);
  // half-moon cutout + leather skin
  ellipse(b, 15, gy - 14, 5, 2.5, (x, y, dx, dy) => (dy > -0.2 ? R.black[2] : null));
  // bench peg
  box(b, { x: 13, y: gy - 14, w: 4, h: 1, d: 2, r: R.woodPale });
  // lamp
  post(b, 27, 6, gy - 16, 1, R.iron);
  rod(b, 27, 6, 22, 4, R.iron, 1);
  poly(b, [[19, 4], [25, 4], [26, 8], [18, 8]], (x, y) => C(R.green2, 0.7 - 0.4 * ((x - 18) / 8), x, y));
  b.line(19, 8, 25, 8, R.yellow[5]);
  // tools & gems on top
  b.pset(7, gy - 19, R.red[5]); b.pset(8, gy - 18, R.blue[5]); b.pset(10, gy - 20, R.green[5]);
  rod(b, 4, gy - 16, 8, gy - 18, R.iron, 1);
  ellipse(b, 21, gy - 18, 1.6, 1.6, (x, y, dx) => (dx < 0 ? R.glowBlue[5] : R.brass[3]));
}, { foot: [2, 1], light: { x: 22, y: 9, color: "#fff0b0", r: 2 } });

add("clock_bench", 40, 50, 22, 48, (b) => {
  const gy = 48;
  // longcase clock on the left
  box(b, { x: 2, y: gy, w: 11, h: 40, d: 5, r: R.woodDark, top: 0.65, front: 0.5, seams: (i, j) => j === 14 || j === 30 || ((i === 2 || i === 8) && j > 16 && j < 29) });
  ellipse(b, 7.5, gy - 32, 4, 4, (x, y, dx, dy) => (Math.hypot(dx, dy) > 0.8 ? R.brass[3] : R.cream[5]));
  b.line(7, gy - 32, 7, gy - 35, R.black[1]); b.line(7, gy - 32, 9, gy - 32, R.black[1]);
  ellipse(b, 7.5, gy - 20, 1.6, 1.6, () => R.brass[5]); b.line(7, gy - 28, 7, gy - 21, R.brass[2]);
  poly(b, [[7.5, gy - 47], [2, gy - 41], [13, gy - 41]], (x, y) => C(R.woodDark, x < 8 ? 0.7 : 0.45, x, y));
  // workbench
  const ty = table(b, 15, gy, 24, 8, 14, R.wood, { topSeams: (i, j) => i % 6 === 5 });
  // clock face propped + gears
  ellipse(b, 23, ty - 8, 4.5, 4.5, (x, y, dx, dy) => (Math.hypot(dx, dy) > 0.78 ? R.brass[dx + dy < 0 ? 4 : 2] : R.cream[5]));
  b.pset(23, ty - 10, R.black[2]); b.pset(23, ty - 9, R.black[2]); b.pset(24, ty - 8, R.black[2]);
  for (const [gx, gy2, rad] of [[31, ty - 3, 2.6], [35, ty - 4, 1.6]])
    ellipse(b, gx, gy2, rad, rad * 0.6, (x, y, dx, dy) => (Math.hypot(dx, dy) < 0.35 ? null : C(R.brass, 0.75 - 0.35 * dx, x, y, ((Math.atan2(dy, dx) * 3) | 0) % 2 ? 0 : -1)));
  rod(b, 17, ty - 2, 20, ty - 4, R.iron, 1);
}, { foot: [2, 1] });

function shoe(b, x, y, r) {
  area(b, x, y - 3, x + 6, y, (px, py) => !(py === y - 3 && px > x + 2), (px, py) => (py === y - 1 ? R.black[2] : px === x ? r[4] : r[3]));
}
add("cobbler_bench", 36, 28, 18, 26, (b) => {
  const gy = 26;
  // low bench with tool tray
  box(b, { x: 2, y: gy, w: 20, h: 6, d: 8, r: R.wood, top: 0.72, rTop: R.leather, seams: (i) => i === 0 || i === 19 });
  // tray at back with tools
  box(b, { x: 12, y: gy - 13, w: 10, h: 3, d: 3, r: R.woodL });
  b.pset(14, gy - 17, R.iron[4]); b.pset(15, gy - 18, R.iron[3]); b.pset(18, gy - 17, R.woodDark[4]); b.pset(18, gy - 18, R.woodDark[4]);
  // last on iron stand
  post(b, 27, 12, gy, 2, R.iron);
  box(b, { x: 25, y: gy, w: 6, h: 1, d: 3, r: R.iron });
  solid(b, [P.ell(28, 10, 4, 2.2)], R.woodPale);
  shoe(b, 25, 12, R.leather);
  // pair of finished shoes on floor
  shoe(b, 4, gy - 2, R.red); shoe(b, 10, gy - 1, R.red);
  // hammer
  rod(b, 3, gy - 10, 8, gy - 12, R.woodL, 1); area(b, 8, gy - 14, 10, gy - 11, null, () => R.iron[3]);
}, { foot: [2, 1] });

add("sewing_table", 34, 34, 17, 32, (b) => {
  const gy = 32;
  // cast iron treadle frame
  rod(b, 4, gy - 12, 8, gy, R.iron, 2); rod(b, 8, gy - 12, 4, gy, R.iron, 2);
  rod(b, 26, gy - 12, 30, gy, R.iron, 2); rod(b, 30, gy - 12, 26, gy, R.iron, 2);
  wheel(b, 23, gy - 7, 4.5, R.iron, 5, R.iron);
  box(b, { x: 8, y: gy - 1, w: 18, h: 2, d: 3, r: R.iron });
  // top
  box(b, { x: 2, y: gy - 12, w: 30, h: 3, d: 9, r: R.wood, top: 0.75, rTop: R.woodL });
  // fabric draped on the table
  poly(b, [[3, gy - 21], [14, gy - 21], [12, gy - 12], [10, gy - 7], [4, gy - 8]], (x, y) => C(R.pink, 0.62 + 0.15 * Math.sin(x * 0.9 + y * 0.4), x, y));
  // machine (black + gold)
  box(b, { x: 13, y: gy - 15, w: 16, h: 2, d: 4, r: R.black });
  area(b, 25, gy - 27, 29, gy - 15, null, (x) => R.black[x === 25 ? 4 : 2]);
  area(b, 14, gy - 27, 29, gy - 23, null, (x, y) => R.black[y === gy - 27 ? 4 : 3]);
  area(b, 14, gy - 23, 17, gy - 18, null, (x) => R.black[x === 14 ? 4 : 2]);
  b.line(15, gy - 18, 15, gy - 16, R.iron[4]);
  b.line(18, gy - 25, 26, gy - 25, R.brass[4]);
  ellipse(b, 30, gy - 22, 2, 3, (x, y, dx) => (dx < 0 ? R.iron[4] : R.iron[2]));
  // spool
  area(b, 20, gy - 30, 22, gy - 27, null, (x) => R.red[x === 20 ? 4 : 3]);
}, { foot: [2, 1] });

function dressForm(b, dress) {
  const cx = 8, gy = 36;
  // tripod base + pole
  rod(b, cx, gy - 5, cx - 5, gy, R.woodDark, 1); rod(b, cx, gy - 5, cx + 5, gy, R.woodDark, 1); rod(b, cx, gy - 5, cx, gy - 1, R.woodDark, 1);
  post(b, cx - 0.5, gy - 14, gy - 4, 2, R.woodDark);
  // torso (linen) via solid
  solid(b, [P.cap(cx, 5, cx, 12, 4.2, 3.2), P.cap(cx, 12, cx, 17, 3.2, 4.4), P.ell(cx, 4, 4.8, 2)], R.canvas);
  // knob
  ellipse(b, cx, 1.5, 1, 1, () => R.woodDark[3]);
  // half-made dress: skirt
  poly(b, [[cx - 4, 14], [cx + 5, 14], [cx + 7, 24], [cx - 6, 24]], (x, y) => C(dress, 0.65 - 0.35 * ((x - cx + 6) / 13), x, y, (x - cx + 8) % 3 === 0 && y > 16 ? -1 : 0));
  b.line(cx - 4, 14, cx + 5, 14, dress[2]);
  // tape + pins
  b.line(cx - 4, 9, cx + 4, 11, R.yellow[4]);
  b.pset(cx - 2, 6, R.iron[5]); b.pset(cx + 2, 7, R.iron[5]);
}
add("dress_form_0", 18, 38, 8, 36, (b) => dressForm(b, R.blue), { foot: [1, 1] });
add("dress_form_1", 18, 38, 8, 36, (b) => dressForm(b, R.red), { foot: [1, 1] });
add("dress_form_2", 18, 38, 8, 36, (b) => dressForm(b, R.green2), { foot: [1, 1] });

add("rope_walk", 76, 30, 38, 28, (b) => {
  const gy = 28;
  // spinning jack (left): frame with hooks + crank wheel
  post(b, 2, 6, gy, 3, R.wood); post(b, 12, 6, gy, 3, R.wood); beam(b, 1, 16, 6, 3, R.wood); beam(b, 1, 16, 18, 2, R.wood);
  wheel(b, 8, 12, 4, R.woodL, 6, R.iron);
  // sledge/post (right)
  box(b, { x: 64, y: gy, w: 10, h: 4, d: 6, r: R.wood });
  post(b, 67, 8, gy - 4, 3, R.wood); beam(b, 65, 72, 8, 2, R.wood);
  // stake supports in between
  for (const x of [30, 48]) { post(b, x, 12, gy, 2, R.woodL); beam(b, x - 2, x + 4, 12, 2, R.woodL); }
  // three separate strands from the jack hooks run to the "top"; past it they are laid into one rope
  for (let x = 16; x < 39; x++) {
    const u = (x - 16) / 22;
    for (let k = 0; k < 3; k++) {
      const y = Math.round(12 + (k - 1) * 3.2 * (1 - u));
      b.pset(x, y, R.rope[k === 0 ? 5 : 4]);
    }
  }
  for (let x = 42; x < 66; x++) for (let y = 11; y <= 13; y++) {
    const g = (x + (y - 11)) % 3; // diagonal lay of the twist
    b.pset(x, y, R.rope[g === 0 ? 2 : y === 11 ? 5 : y === 12 ? 4 : 3]);
  }
  // the "top" (grooved cone) where strands meet
  poly(b, [[38, 7], [42, 9], [42, 15], [38, 17]], (x, y) => C(R.woodPale, 0.6 - 0.3 * ((y - 7) / 10), x, y, (y % 3 === 0) ? -1 : 0));
  // coil of rope on the ground: a flat stack of loops, grooves between turns, lit top-left
  for (let y = 20; y <= 27; y++) for (let x = 33; x <= 47; x++) {
    const dx = (x + 0.5 - 40) / 6.6, dy = (y + 0.5 - 24) / 3, d = Math.hypot(dx, dy);
    if (d > 1) continue;
    if (d < 0.26) { b.pset(x, y, R.rope[1]); continue; }
    const ring = Math.floor(d * 4), groove = (d * 4) % 1 < 0.28;
    b.pset(x, y, R.rope[groove ? 2 : dx + dy < -0.2 ? 5 : dx + dy < 0.5 ? 4 : 3]);
  }
}, { foot: [4, 1] });

add("mill", 44, 46, 22, 42, (b) => {
  const gy = 42;
  // frame posts (back)
  post(b, 6, 4, gy - 10, 3, R.wood, { d: -1 }); post(b, 35, 4, gy - 10, 3, R.wood, { d: -1 });
  beam(b, 5, 39, 4, 3, R.wood, { d: -1 });
  // hopper (funnel) hanging from beam
  poly(b, [[14, 8], [30, 8], [25, 17], [19, 17]], (x, y) => C(R.woodL, 0.7 - 0.35 * ((x - 14) / 16), x, y, (y - 8) % 3 === 2 ? -1 : 0));
  area(b, 15, 8, 29, 10, null, (x, y) => C(R.hay, 0.75 - 0.2 * ((x - 15) / 14), x, y));
  b.line(21, 17, 22, 20, R.woodL[3]);
  // bed stone + runner stone
  cyl(b, { cx: 22, y: gy, rx: 18, ry: 6, h: 5, r: R.stone, lo: 0.2, span: 0.6, rTop: R.stone, topV: 0.6 });
  cyl(b, { cx: 22, y: gy - 6, rx: 12, ry: 4.2, h: 5, r: R.rock, lo: 0.2, span: 0.65, topV: 0.8, inner: 0.22, innerCol: () => R.rock[1],
    staves: (nx) => Math.abs(Math.sin(nx * 9)) < 0.15 });
  // flour spill
  ellipse(b, 9, gy - 4, 4, 1.6, (x, y) => C(R.white, 0.9, x, y));
  // turning bar
  rod(b, 22, gy - 16, 43, gy - 20, R.woodL, 2);
  // sack
  solid(b, [P.cap(38, gy - 3, 38, gy - 9, 4, 3), P.ell(38, gy - 10, 2.2, 1.6)], R.canvas);
  b.line(36, gy - 10, 40, gy - 10, R.rope[2]);
}, { foot: [3, 2] });

function wagon(b, load) {
  const gy = 36;
  // far wheels (peek out, darker)
  wheel(b, 14, gy - 14, 7, R.woodDark, 8, R.iron, 0.2);
  wheel(b, 44, gy - 14, 7, R.woodDark, 8, R.iron, 0.2);
  // tongue
  rod(b, 1, gy - 6, 9, gy - 11, R.wood, 2);
  // bed
  box(b, { x: 6, y: gy - 9, w: 46, h: 8, d: 11, r: R.wood, top: 0.3, front: 0.55, rTop: R.woodDark, seams: (i, j) => j === 3 || i % 12 === 0 });
  // load
  if (load === "hay") solid(b, [P.ell(18, gy - 22, 11, 6), P.ell(33, gy - 23, 12, 6.5), P.ell(44, gy - 21, 7, 5)], R.hay, { k: 0.6 });
  if (load === "crates") { crate(b, 9, gy - 16, 12, 8, 6); crate(b, 22, gy - 16, 12, 8, 6, R.wood); solid(b, [P.cap(41, gy - 18, 41, gy - 23, 4, 3), P.ell(41, gy - 24, 2, 1.4)], R.canvas); solid(b, [P.cap(48, gy - 17, 48, gy - 21, 3, 2.5)], R.canvas); }
  // side rail
  beam(b, 6, 52, gy - 17, 2, R.woodL);
  for (const x of [8, 20, 32, 44, 50]) post(b, x, gy - 17, gy - 9, 2, R.woodL);
  // near wheels
  wheel(b, 15, gy - 7, 7, R.wood, 8, R.iron);
  wheel(b, 45, gy - 7, 7, R.wood, 8, R.iron);
}
add("wagon_0", 56, 40, 30, 36, (b) => wagon(b, "hay"), { foot: [3, 1] });
add("wagon_1", 56, 40, 30, 36, (b) => wagon(b, "crates"), { foot: [3, 1] });

// ---------------------------------------------------------------- batch 4
function arrowBoard(b, x, y, len, dir, r) {
  // dir 1 = points right, -1 left; board 4px tall
  const x0 = dir > 0 ? x : x - len, x1 = dir > 0 ? x + len : x;
  poly(b, dir > 0 ? [[x0, y], [x1 - 3, y], [x1, y + 2], [x1 - 3, y + 4], [x0, y + 4]] : [[x1, y], [x0 + 3, y], [x0, y + 2], [x0 + 3, y + 4], [x1, y + 4]],
    (px, py) => r[py === y ? 5 : py === y + 3 ? 3 : 4]);
  for (let i = 2; i < len - 4; i += 2) b.pset(x0 + i + (dir > 0 ? 0 : 3), y + 2, r[2]);
}
add("sign_post", 26, 36, 13, 34, (b) => {
  const gy = 34;
  post(b, 12, 2, gy, 3, R.wood);
  arrowBoard(b, 15, 5, 11, 1, R.woodL);
  arrowBoard(b, 12, 11, 11, -1, R.woodPale);
  arrowBoard(b, 15, 17, 9, 1, R.woodL);
  b.pset(13, 1, R.wood[4]);
  grassTuft(b, 9, gy); grassTuft(b, 15, gy);
}, { foot: [1, 1] });

add("gym_mat", 38, 22, 19, 19, (b) => {
  const gy = 19;
  // padded mat in three folding panels: flat panel tone, a dark seam between panels, lit top-left rim
  box(b, { x: 2, y: gy, w: 32, h: 2, d: 0, r: R.blue, front: 0.36 });
  area(b, 2, gy - 14, 34, gy - 2, null, (x, y) => {
    const i = x - 2, j = y - (gy - 14);
    if (i === 10 || i === 21) return R.blue[2];
    if (j === 0 || i === 0 || i === 11 || i === 22) return R.blue[4];
    return R.blue[i < 10 ? 3 : 3];
  });
  // dumbbells
  for (const [x, y] of [[24, 9], [25, 13]]) { b.line(x, y, x + 6, y, R.iron[4]); area(b, x - 1, y - 1, x + 1, y + 2, null, () => R.black[3]); area(b, x + 6, y - 1, x + 8, y + 2, null, () => R.black[2]); }
  // kettlebell
  solid(b, [P.ell(7, 12, 3, 2.6)], R.black); b.ring(7, 9, 1.6, 0.9, R.black[3]);
  // rolled towel
  solid(b, [P.cap(14, 6, 21, 6, 1.8)], R.white);
}, { foot: [2, 1] });

add("playground", 66, 46, 33, 44, (b) => {
  const gy = 44, back = 8;
  // swing set: A-frames
  for (const [x, dd] of [[6, 0], [36, 0]]) { rod(b, x, 4, x - 4, gy, R.red, 2); rod(b, x, 4, x + 4, gy - back, R.red, 2, { d: -1 }); }
  beam(b, 4, 40, 3, 3, R.red);
  // swings (chains + seats)
  for (const sx of [14, 27]) {
    for (let y = 6; y < 30; y++) { b.pset(sx, y, R.iron[(y % 2) ? 4 : 2]); b.pset(sx + 6, y, R.iron[(y % 2) ? 3 : 2]); }
    box(b, { x: sx - 1, y: 32, w: 9, h: 2, d: 2, r: R.yellow });
  }
  // slide on the right: ladder tower + chute
  post(b, 46, 14, gy, 2, R.blue); post(b, 52, 14, gy, 2, R.blue);
  for (let y = 18; y < gy; y += 4) beam(b, 46, 54, y, 1, R.blue, { d: 1 });
  box(b, { x: 45, y: 16, w: 11, h: 2, d: 5, r: R.blue });
  poly(b, [[54, 14], [58, 14], [66, gy - 2], [61, gy]], (x, y) => C(R.orange, 0.75 - 0.3 * ((x - 54) / 12), x, y));
  b.line(54, 14, 62, gy, R.orange[5]);
  // sandy patch under swings
  ellipse(b, 23, gy - 9, 10, 2, (x, y) => C(R.sand, 0.4, x, y));
}, { foot: [4, 2] });

add("well_pump", 22, 34, 10, 32, (b) => {
  const gy = 32;
  // stone pad + drain
  box(b, { x: 1, y: gy, w: 20, h: 3, d: 8, r: R.stone, seams: (i) => i === 10 });
  ellipse(b, 13, gy - 6, 3, 1.3, () => R.water[3]);
  // pump body (cast iron, green paint)
  const g = mk(150, 0.35, 0.1, 0.5, 25);
  post(b, 6, 8, gy - 4, 5, g);
  area(b, 5, 6, 12, 9, null, (x) => g[x < 8 ? 4 : 2]);
  ellipse(b, 8.5, 5, 3, 1.6, (x, y, dx) => g[dx < 0 ? 4 : 2]);
  // spout
  rod(b, 11, 14, 15, 14, g, 2); b.pset(15, 16, g[2]); b.pset(14, 16, g[3]);
  // handle
  rod(b, 5, 7, 0, 2, R.iron, 2); ellipse(b, 0, 2, 1.2, 1.2, () => R.woodL[4]);
  // drip
  b.pset(15, 18, R.water[5]); b.pset(15, 20, R.water[4]);
  // bucket
  cyl(b, { cx: 18, y: gy - 2, rx: 3, ry: 1.4, h: 4, r: R.woodL, inner: 0.7, innerCol: () => R.water[4], bands: [[1, 2, R.iron]] });
}, { foot: [1, 1] });

add("tool_rack", 36, 40, 18, 38, (b) => {
  const gy = 38;
  // backboard
  post(b, 3, 4, gy, 3, R.wood); post(b, 30, 4, gy, 3, R.wood);
  area(b, 6, 6, 30, 34, null, (x, y) => C(R.woodDark, 0.32 - 0.1 * ((x - 6) / 24), x, y, (x - 6) % 6 === 5 ? -1 : 0, 0));
  beam(b, 2, 34, 4, 3, R.wood); beam(b, 4, 32, 34, 2, R.woodL);
  // pegs along the top rail
  beam(b, 6, 30, 8, 1, R.wood);
  for (const x of [9, 15, 21, 27]) { b.pset(x, 9, R.iron[5]); b.pset(x, 10, R.iron[3]); }
  // spade: D-grip, shaft, broad blade with a lit left edge and a dark socket
  area(b, 7, 9, 12, 12, (x, y) => !(y === 10 && x > 7 && x < 11), (x, y) => R.woodPale[y === 9 ? 5 : x === 7 ? 4 : 3]);
  rod(b, 9, 12, 9, 22, R.woodPale, 2);
  area(b, 8, 22, 11, 24, null, () => R.iron[2]);
  poly(b, [[6.5, 24], [12.5, 24], [12.5, 31], [9.5, 33], [6.5, 31]], (x, y) => R.iron[x < 8 ? 5 : x < 11 ? 4 : 3]);
  // rake: shaft and a wide head with clear tines
  rod(b, 15, 10, 15, 27, R.woodPale, 2);
  beam(b, 12, 20, 27, 2, R.iron);
  for (let x = 12; x < 20; x += 2) { b.pset(x, 29, R.iron[5]); b.pset(x, 30, R.iron[4]); }
  // pitchfork: three long tines
  rod(b, 21, 10, 21, 22, R.woodPale, 2);
  beam(b, 18, 25, 22, 1, R.iron);
  for (const x of [18, 21, 24]) for (let y = 23; y < 31; y++) b.pset(x, y, R.iron[y === 23 ? 5 : 4]);
  // axe: haft and a big bearded head
  rod(b, 27, 10, 27, 30, R.woodPale, 2);
  poly(b, [[23, 11], [27, 11], [27, 16], [24.5, 18], [22.5, 17]], (x, y) => R.iron[x < 24 ? 5 : x < 26 ? 4 : 3]);
}, { foot: [2, 1] });

add("lantern_post", 20, 40, 6, 38, (b) => {
  const gy = 38;
  post(b, 4, 4, gy, 3, R.wood);
  beam(b, 3, 16, 5, 2, R.wood);
  rod(b, 7, 11, 12, 6, R.wood, 1);
  b.line(14, 7, 14, 9, R.iron[3]);
  // lantern
  poly(b, [[14, 9], [11, 12], [17, 12]], (x, y) => R.iron[x < 14 ? 4 : 2]);
  area(b, 11, 12, 18, 19, null, (x, y) => (x === 11 || x === 17 ? R.iron[x === 11 ? 3 : 2] : y === 18 ? R.iron[2] : R.yellow[y < 15 ? 5 : 4]));
  b.pset(14, 14, R.cream[5]);
  grassTuft(b, 1, gy); grassTuft(b, 7, gy);
}, { foot: [1, 1], light: { x: 14, y: 15, color: "#ffc66a", r: 4 }, fx: "glow" });

add("wayshrine", 26, 40, 13, 37, (b, f, F) => {
  const gy = 37;
  // base stones
  solid(b, [P.ell(5, gy - 3, 4, 2.6), P.ell(21, gy - 3, 4, 2.6), P.ell(13, gy - 2, 6, 2.6)], R.stone);
  // monolith (rounded top)
  solid(b, [P.cap(13, gy - 6, 13, 7, 7, 5.5)], R.rock, { k: 1.2, inflate: 4, inflateMix: 0.7 });
  // carved rune channel
  const rune = [[13, 9], [13, 27], [10, 13], [16, 13], [10, 13], [13, 17], [16, 13], [11, 22], [15, 22]];
  b.line(13, 9, 13, 27, R.rock[1]); b.line(10, 13, 13, 17, R.rock[1]); b.line(16, 13, 13, 17, R.rock[1]); b.line(11, 22, 15, 22, R.rock[1]);
  b.ring(13, 9, 2.2, 1, R.rock[1]);
  // moss
  for (const [x, y] of [[9, 8], [10, 7], [17, 10], [8, 26], [9, 27]]) b.pset(x, y, R.leaf[3]);
  // offerings
  b.pset(4, gy - 7, R.red[4]); b.pset(5, gy - 7, R.yellow[5]); b.pset(21, gy - 7, R.white[5]);
}, { frames: 6, fps: 6, foot: [1, 1], light: { x: 13, y: 16, color: "#7ff4e4", r: 4 }, fx: "glow",
  post: (b, f, F) => {
    const k = 0.5 + 0.5 * Math.sin((f / F) * Math.PI * 2);
    const g = mk(178, 0.8, 0.35, 0.95, 20);
    const pts = [];
    const L = (x0, y0, x1, y1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) pts.push([Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n)]); };
    L(13, 9, 13, 27); L(10, 13, 13, 17); L(16, 13, 13, 17); L(11, 22, 15, 22);
    for (let a = 0; a < 6.28; a += 0.4) pts.push([Math.round(13 + Math.cos(a) * 2.6 - 0.5), Math.round(9 + Math.sin(a) * 2.6 - 0.5)]);
    // halo on stone (blend) then core
    for (const [x, y] of pts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = b.get(x + dx, y + dy);
      if (c >>> 24 && !pts.some((p) => p[0] === x + dx && p[1] === y + dy)) b.pset(x + dx, y + dy, P.col(P.mix(P.unpack(c), P.unpack(g[3]), 0.25 + 0.35 * k)));
    }
    for (const [x, y] of pts) b.pset(x, y, g[Math.round(3 + 2 * k)]);
    // floating motes
    for (let i = 0; i < 3; i++) {
      const t = ((f / F) + i / 3) % 1, x = 13 + Math.round(Math.sin((i * 2.1 + t * 6.28)) * (5 + i)), y = Math.round(28 - t * 26);
      if (t < 0.85) b.pset(x, y, g[t < 0.5 ? 5 : 4]);
    }
  } });

function mailbox(b, r) {
  const gy = 24;
  post(b, 6, 13, gy, 2, R.wood);
  beam(b, 3, 12, 13, 1, R.wood, { d: -1 });
  // long box seen from the side: curved top (lit) over a flat side
  area(b, 1, 5, 14, 13, (x, y) => !((y === 5 && (x < 3 || x > 11)) || (y === 6 && (x < 2 || x > 12))), (x, y) => {
    if (y <= 6) return r[x < 8 ? 5 : 4];
    if (y === 7) return r[4];
    return r[y === 12 ? 2 : 3];
  });
  // door at the front end (left) + latch
  area(b, 1, 6, 3, 13, (x, y) => !(y === 6 && x < 2), (x, y) => r[x === 1 ? 4 : 2]);
  b.pset(3, 9, R.iron[4]);
  // flag on the side (raised)
  post(b, 10, 2, 10, 1, R.red); area(b, 11, 2, 14, 5, null, (x, y) => R.red[y === 2 ? 5 : 4]);
}
add("mailbox_0", 16, 26, 6, 24, (b) => mailbox(b, R.blue), { foot: [1, 1] });
add("mailbox_1", 16, 26, 6, 24, (b) => mailbox(b, mk(140, 0.4, 0.14, 0.56)), { foot: [1, 1] });
add("mailbox_2", 16, 26, 6, 24, (b) => mailbox(b, R.white), { foot: [1, 1] });

add("notice_board", 34, 40, 17, 38, (b) => {
  const r = rr(21), gy = 38;
  post(b, 3, 6, gy, 3, R.wood); post(b, 28, 6, gy, 3, R.wood);
  // little roof
  poly(b, [[17, 0], [0, 6], [34, 6]], (x, y) => C(R.roofTeal, x < 17 ? 0.75 : 0.42, x, y));
  beam(b, 0, 34, 6, 2, R.roofTeal, { d: -1 });
  // cork board
  area(b, 5, 9, 29, 27, null, (x, y) => (x === 5 || y === 9 || x === 28 || y === 26 ? R.wood[x === 28 || y === 26 ? 2 : 4] : C(R.clay, 0.62 - 0.12 * ((x - 5) / 24), x, y)));
  // papers
  const papers = [[7, 11, 6, 7, R.white], [14, 12, 7, 5, R.cream], [22, 11, 5, 8, R.white], [8, 19, 7, 6, R.cream], [16, 18, 5, 6, R.yellow], [22, 20, 5, 5, R.white]];
  for (const [x, y, w, h, pr] of papers) {
    area(b, x, y, x + w, y + h, null, (px, py) => pr[px === x + w - 1 || py === y + h - 1 ? 3 : 5]);
    for (let yy = y + 2; yy < y + h - 1; yy += 2) b.line(x + 1, yy, x + w - 2 - Math.floor(r() * 2), yy, R.black[3]);
    b.pset(x + (w >> 1), y, pick(r, [R.red[4], R.blue[4]]));
  }
}, { foot: [2, 1] });

add("sack_pile", 32, 24, 16, 21, (b) => {
  // grain sacks: plump body, cinched neck tied with twine, flared ears above the tie, one seam down the front
  const sack = (x, y, s = 1, r = R.canvas) => layer(b, (t) => {
    solid(t, [P.cap(x, y - 3 * s, x, y - 7.5 * s, 4.4 * s, 3.4 * s)], r, { k: 0.7 });
    solid(t, [P.ell(x, y - 10.2 * s, 1.6 * s, 1.1 * s)], r, { k: 0.7 });
    solid(t, [P.ell(x - 1.4, y - 12 * s, 1.5, 1.0), P.ell(x + 1.4, y - 12 * s, 1.4, 1.0)], r, { k: 0.7 });
    const ty = Math.round(y - 11 * s);
    for (let i = -1; i <= 1; i++) t.pset(x + i, ty, R.rope[i < 0 ? 4 : 3]);
    for (let yy = Math.round(y - 8.5 * s); yy < y - 1; yy++) t.pset(x + 1, yy, r[3]);
  });
  sack(9, 15, 1); sack(22, 15, 1, R.hide);
  // a sack lying on its side in front
  layer(b, (t) => {
    solid(t, [P.cap(5, 19, 10, 19.5, 3, 3)], R.canvas, { k: 0.7 });
    solid(t, [P.ell(2.2, 18.6, 1.2, 1.6)], R.canvas, { k: 0.7 });
    t.pset(3, 18, R.rope[4]); t.pset(3, 19, R.rope[3]);
  });
  sack(15.5, 21, 1.05); sack(27, 21, 0.9);
}, { foot: [2, 1] });

add("hay_bale_0", 26, 22, 13, 20, (b) => {
  const gy = 20;
  box(b, { x: 1, y: gy, w: 24, h: 10, d: 8, r: R.hay, top: 0.8, front: 0.5, grain: 0.35, seed: 4, seams: (i, j) => (i % 3 === 0 && j % 4 === 1) });
  for (const x of [7, 17]) { b.line(x, gy - 18, x, gy - 10, R.rope[2]); b.line(x, gy - 10, x, gy - 1, R.rope[2]); }
  for (const [x, y] of [[3, gy - 18], [12, gy - 19], [22, gy - 18], [0, gy - 6], [25, gy - 4]]) b.pset(x, y, R.hay[4]);
}, { foot: [2, 1] });
add("hay_bale_1", 26, 26, 13, 24, (b) => {
  const gy = 24;
  // round bale lying on its side: we see the round end + top of the roll going back
  area(b, 4, 2, 23, 14, null, (x, y) => C(R.hay, 0.75 - 0.25 * ((x - 4) / 19) - 0.05 * ((y - 2) / 12), x, y, (x + y * 2) % 7 === 0 ? -1 : 0));
  ellipse(b, 12, 14, 10, 10, (x, y, dx, dy) => {
    const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const spiral = Math.sin(d * 18 - a * 1);
    const v = 0.62 - 0.25 * dx - 0.2 * dy;
    return C(R.hay, v, x, y, spiral > 0.7 ? -1 : 0);
  });
  b.line(3, 8, 22, 8, R.rope[2]);
}, { foot: [2, 1] });

// tileable fence pieces (fixW keeps them exactly 16 wide so runs join)
function fenceRun(b, r, gy) {
  beam(b, 0, 16, gy - 11, 2, r); beam(b, 0, 16, gy - 6, 2, r);
  post(b, 0, gy - 14, gy, 3, r); b.pset(0, gy - 14, r[5]); b.pset(1, gy - 15, r[4]);
}
add("fence_h", 16, 20, 8, 18, (b) => fenceRun(b, R.woodL, 18), { foot: [1, 1], fixW: true });
add("fence_h_1", 16, 20, 8, 18, (b) => fenceRun(b, R.white, 18), { foot: [1, 1], fixW: true });
add("fence_v", 16, 30, 8, 28, (b) => {
  const gy = 28, r = R.woodL;
  // rails run north (up the screen) from the post
  for (const h of [11, 6]) { post(b, 7, gy - h - 13, gy - h + 1, 2, r); }
  post(b, 6, gy - 14, gy, 3, r); b.pset(7, gy - 15, r[4]);
}, { foot: [1, 1] });
add("fence_post", 16, 20, 8, 18, (b) => { post(b, 6, 4, 18, 3, R.woodL); b.pset(7, 3, R.woodL[4]); }, { foot: [1, 1] });
add("gate", 32, 22, 16, 20, (b) => {
  const gy = 20, r = R.woodL;
  post(b, 0, gy - 17, gy, 3, R.wood); post(b, 29, gy - 17, gy, 3, R.wood);
  for (const [x0, x1] of [[3, 15], [17, 29]]) {
    beam(b, x0, x1, gy - 14, 2, r); beam(b, x0, x1, gy - 5, 2, r);
    for (let x = x0 + 1; x < x1; x += 3) post(b, x, gy - 14, gy - 3, 2, r, { d: -1 });
    rod(b, x0 + 1, gy - 5, x1 - 2, gy - 13, r, 2);
  }
  b.pset(15, gy - 9, R.iron[4]); b.pset(17, gy - 9, R.iron[4]);
  b.pset(1, gy - 17, R.wood[5]); b.pset(30, gy - 17, R.wood[5]);
}, { foot: [2, 1], fixW: true });
add("bridge_rail", 16, 20, 8, 18, (b) => {
  const gy = 18, r = R.woodDark;
  beam(b, 0, 16, gy - 13, 3, r);
  for (let x = 2; x < 16; x += 4) post(b, x, gy - 10, gy - 1, 2, r, { d: -1 });
  beam(b, 0, 16, gy - 2, 2, r);
  post(b, 0, gy - 15, gy, 2, r); b.pset(0, gy - 15, r[5]);
}, { foot: [1, 1], fixW: true });

// ---------------------------------------------------------------- batch 5
function flagBanner(b, f, F, r, r2) {
  const gy = 44, px = 2;
  box(b, { x: 0, y: gy, w: 6, h: 2, d: 3, r: R.stone });
  post(b, px, 2, gy - 2, 2, R.iron);
  ellipse(b, px + 1, 1.5, 1.6, 1.6, () => R.brass[4]);
  // cloth: 16 x 11, waving
  const L = 16, H = 11, ph = (f / F) * Math.PI * 2;
  for (let i = 0; i < L; i++) {
    const a = (i / L), amp = 2.2 * a;
    const off = Math.sin(i * 0.45 - ph) * amp, slope = Math.cos(i * 0.45 - ph) * amp * 0.45;
    const droop = Math.round(a * 1.5);
    for (let j = 0; j < H; j++) {
      const x = px + 2 + i, y = Math.round(4 + j + off + droop);
      const v = 0.55 - slope * 0.5 - 0.1 * (j / H);
      let rr2 = r;
      if (r2 && j >= 4 && j < 7) rr2 = r2;
      if (i >= L - 3 && (j === 5)) continue; // swallowtail notch
      if (i >= L - 2 && (j === 4 || j === 6)) continue;
      b.pset(x, y, C(rr2, v, x, y));
    }
  }
}
add("flag_banner_0", 22, 46, 3, 44, (b, f, F) => flagBanner(b, f, F, R.red, R.yellow), { frames: 6, fps: 8, foot: [1, 1] });
add("flag_banner_1", 22, 46, 3, 44, (b, f, F) => flagBanner(b, f, F, R.blue, R.white), { frames: 6, fps: 8, foot: [1, 1] });
add("flag_banner_2", 22, 46, 3, 44, (b, f, F) => flagBanner(b, f, F, R.teal, R.orange), { frames: 6, fps: 8, foot: [1, 1] });

add("picnic_blanket", 36, 22, 18, 19, (b) => {
  const gy = 19;
  // gingham blanket (flat on the ground, slight wrinkle shading)
  poly(b, [[3, 4], [33, 3], [35, gy - 1], [1, gy]], (x, y) => {
    const chk = ((x >> 2) + (y >> 1 >> 1)) & 1, row = (y >> 1 >> 1) & 1;
    const base = chk && row ? R.red[4] : chk || row ? R.red[5] : R.white[5];
    return x + y * 0.3 > 34 ? P.col(P.mix(P.unpack(base), P.unpack(R.red[2]), 0.3)) : base;
  });
  // basket
  box(b, { x: 6, y: 12, w: 10, h: 5, d: 4, r: R.woodPale, top: 0.3, rTop: R.woodDark, seams: (i, j) => (i + j) % 2 === 0 });
  b.ring(11, 6, 4, 0.9, R.woodPale[3], 1, 0.6);
  // bread loaf, apples, bottle
  solid(b, [P.cap(20, 9, 26, 9, 2.2)], R.orange);
  solid(b, [P.ell(28, 14, 1.8, 1.6)], R.red); solid(b, [P.ell(24, 15, 1.8, 1.6)], R.green);
  area(b, 30, 5, 32, 11, null, (x, y) => (y < 7 ? R.cream[4] : R.green2[x === 30 ? 4 : 2]));
}, {});

function umbrella(b, ca, cb) {
  const gy = 42, hx = 20, hy = 10;
  // towel under
  poly(b, [[8, gy - 7], [30, gy - 8], [32, gy], [6, gy]], (x, y) => ((x >> 1) % 3 === 0 ? R.yellow[4] : R.white[5]));
  // pole (slanted)
  rod(b, hx, hy, hx + 3, gy - 1, R.white, 2);
  // canopy: dome ellipse sliced into segments
  ellipse(b, hx, hy, 18, 9, (x, y, dx, dy) => {
    if (dy > 0.25) return null;
    const a = Math.atan2(dy * 1.6 + 0.8, dx), seg = Math.floor((a + Math.PI) / (Math.PI / 5)) % 2;
    const r = seg ? ca : cb, v = 0.7 - 0.35 * dx - 0.2 * (dy + 1);
    return C(r, v, x, y);
  });
  // scalloped rim
  for (let x = hx - 17; x <= hx + 17; x++) {
    const y = hy + 2 + (Math.abs((x - hx) % 4) < 2 ? 1 : 0);
    const dx = (x - hx) / 18, seg = Math.floor((Math.atan2(0.8 + 0.4, dx) + Math.PI) / (Math.PI / 5)) % 2;
    b.pset(x, y, (seg ? ca : cb)[2]);
  }
  ellipse(b, hx, hy - 9, 1.5, 1.2, () => R.white[5]);
}
add("umbrella_beach_0", 40, 44, 22, 42, (b) => umbrella(b, R.red, R.white), {});
add("umbrella_beach_1", 40, 44, 22, 42, (b) => umbrella(b, R.teal, R.yellow), {});

function fruitCrate(b, x, y, w, fruit) {
  const r = rr(x * 7 + y);
  box(b, { x, y, w, h: 6, d: 0, r: R.woodL, seams: (i, j) => j === 2 || i === 0 || i === w - 1 });
  // mound of fruit poking above
  for (let k = 0; k < w + 2; k++) {
    const fx = x + 1 + ((k * 3) % (w - 2)), fy = y - 7 - ((k * 5) % 3);
    solid(b, [P.ell(fx + 0.5, fy + 0.5, 1.8, 1.6)], fruit);
  }
}
add("market_crates_fruit", 40, 30, 20, 27, (b) => {
  const gy = 27;
  // back tier (raised on a box)
  box(b, { x: 4, y: gy - 6, w: 32, h: 6, d: 0, r: R.wood, seams: (i) => i % 8 === 7 });
  fruitCrate(b, 4, gy - 12, 10, R.orange); fruitCrate(b, 15, gy - 12, 10, R.green); fruitCrate(b, 26, gy - 12, 10, R.purple);
  // front tier
  fruitCrate(b, 2, gy, 12, R.red); fruitCrate(b, 15, gy, 11, R.yellow); fruitCrate(b, 27, gy, 11, R.red);
  // price slate
  area(b, 16, gy - 4, 22, gy - 1, null, () => R.slate[2]); b.line(17, gy - 3, 20, gy - 3, R.white[4]);
}, { foot: [2, 1] });

add("firewood_pile", 36, 30, 16, 27, (b) => {
  const gy = 27;
  // stakes
  post(b, 1, 4, gy, 2, R.wood); post(b, 27, 4, gy, 2, R.wood);
  // logs end-on in rows
  for (let row = 0; row < 4; row++) {
    const y = gy - 3 - row * 5, n = 4 - (row === 3 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const cx = 6 + k * 6 + (row % 2) * 3, cy = y;
      ellipse(b, cx, cy, 3, 2.7, (x, yy, dx, dy) => {
        const d = Math.hypot(dx, dy);
        if (d > 0.72) return R.wood[dx + dy < 0 ? 3 : 2];
        return R.woodPale[d < 0.3 ? 3 : (d > 0.5 ? 4 : 5)];
      });
    }
  }
  // chopping stump with axe
  cyl(b, { cx: 33, y: gy, rx: 3, ry: 1.4, h: 4, r: R.wood, rTop: R.woodPale, topV: 0.7 });
  rod(b, 33, gy - 7, 35, gy - 14, R.woodL, 1); area(b, 31, gy - 9, 34, gy - 6, null, () => R.iron[4]);
}, { foot: [2, 1] });

add("water_trough", 36, 22, 18, 19, (b) => {
  const gy = 19;
  box(b, { x: 2, y: gy, w: 32, h: 7, d: 8, r: R.wood, top: 0.75, front: 0.5, topTest: (x, y) => x < 4 || x > 31 || y < gy - 13 || y > gy - 9,
    seams: (i, j) => j === 3 || i === 0 || i === 31 });
  area(b, 4, gy - 13, 32, gy - 9, null, (x, y) => C(R.water, 0.45 + 0.1 * ((y - gy + 13) / 4) + ((x + y) % 9 === 0 ? 0.3 : 0), x, y));
  for (const x of [3, 30]) post(b, x, gy - 7, gy, 2, R.woodDark);
}, { foot: [2, 1] });

add("scarecrow", 28, 44, 13, 42, (b) => {
  const gy = 42;
  post(b, 12, 6, gy, 3, R.wood);
  beam(b, 1, 27, 15, 2, R.wood);
  // shirt with patches
  poly(b, [[8, 14], [18, 14], [19, 30], [7, 30]], (x, y) => C(R.blue, 0.6 - 0.35 * ((x - 7) / 12), x, y, (x - 7) % 4 === 0 && y > 20 ? -1 : 0));
  area(b, 2, 14, 8, 18, null, (x, y) => C(R.blue, 0.65, x, y)); area(b, 18, 14, 25, 18, null, (x, y) => C(R.blue, 0.4, x, y));
  area(b, 14, 22, 17, 25, null, () => R.red[4]);
  // straw tufts
  for (const [x, y] of [[1, 16], [0, 17], [25, 15], [26, 17], [8, 31], [11, 31], [16, 31], [18, 30]]) { b.pset(x, y, R.hay[5]); b.pset(x, y + 1, R.hay[3]); }
  b.line(8, 18, 18, 18, R.rope[2]);
  // sack head + hat
  solid(b, [P.ell(13.5, 10, 4, 4)], R.canvas);
  b.pset(12, 9, R.black[2]); b.pset(15, 9, R.black[2]); b.line(12, 12, 15, 12, R.black[3]);
  area(b, 7, 6, 21, 7, null, (x) => R.hay[x < 14 ? 4 : 3]);
  poly(b, [[10, 6], [17, 6], [16, 1], [11, 1]], (x, y) => C(R.hay, 0.65 - 0.3 * ((x - 10) / 7), x, y));
  b.line(10, 5, 17, 5, R.red[3]);
}, { foot: [1, 1] });

function windmillSails(b, hx, hy, ang) {
  const R0 = 6, R1 = 31, Wd = 8;
  for (let y = Math.floor(hy - R1 - 2); y <= hy + R1 + 2; y++)
    for (let x = Math.floor(hx - R1 - 2); x <= hx + R1 + 2; x++) {
      const px = x + 0.5 - hx, py = y + 0.5 - hy;
      for (let k = 0; k < 4; k++) {
        const a = ang + (k * Math.PI) / 2, dx = Math.cos(a), dy = Math.sin(a);
        const along = px * dx + py * dy, side = -px * dy + py * dx;
        if (along < 0 || along > R1) continue;
        if (Math.abs(side) < 0.9) { b.pset(x, y, R.woodDark[along % 6 < 3 ? 3 : 2]); break; }
        if (along > R0 && side > 0.9 && side < Wd) {
          const lat = (along % 4.5) < 0.9 || side > Wd - 1;
          b.pset(x, y, lat ? R.wood[3] : C(R.canvas, 0.72 - 0.25 * (side / Wd) - 0.1 * (along / R1), x, y));
          break;
        }
      }
    }
  ellipse(b, hx, hy, 2.6, 2.6, (x, y, dx, dy) => R.iron[dx + dy < 0 ? 4 : 2]);
}
add("windmill", 72, 104, 36, 102, (b, f, F) => {
  const gy = 102, cx = 36;
  // tapered tower (plaster) with stone base
  poly(b, [[cx - 13, 30], [cx + 13, 30], [cx + 18, gy - 6], [cx - 18, gy - 6]], (x, y) => {
    const w = P.lerp(13, 18, (y - 30) / (gy - 36)), nx = (x + 0.5 - cx) / w;
    return C(R.plaster, 0.2 + 0.7 * P.clamp(-0.55 * nx + 0.8 * Math.sqrt(Math.max(0, 1 - nx * nx))), x, y);
  });
  box(b, { x: cx - 20, y: gy, w: 40, h: 6, d: 10, r: R.stone, seams: (i, j) => j === 2 || (i + (j > 2 ? 3 : 0)) % 6 === 5 });
  // door + windows
  area(b, cx - 4, gy - 18, cx + 4, gy - 6, (x, y) => y > gy - 17 || (x > cx - 4 && x < cx + 3), (x, y) => C(R.wood, 0.5 - 0.2 * ((x - cx + 4) / 8), x, y, (x - cx) % 3 === 0 ? -1 : 0));
  for (const [wx, wy] of [[cx - 2, 46], [cx + 6, 66], [cx - 8, 76]]) { area(b, wx, wy, wx + 4, wy + 5, null, (x, y) => (y === wy ? R.wood[4] : R.black[2])); }
  // cap (thatch, conical)
  poly(b, [[cx, 8], [cx - 16, 32], [cx + 16, 32]], (x, y) => C(R.thatch, x < cx ? 0.72 - 0.1 * ((y - 8) / 24) : 0.4 - 0.1 * ((y - 8) / 24), x, y, (y % 4 === 0) ? -1 : 0));
  beam(b, cx - 16, cx + 17, 31, 2, R.thatch, { d: -1 });
  b.pset(cx, 7, R.iron[3]); b.pset(cx, 6, R.iron[4]);
  // sails
  windmillSails(b, cx, 28, (f / F) * (Math.PI / 2) + 0.3);
}, { frames: 8, fps: 6, foot: [3, 2] });

add("lighthouse", 36, 112, 18, 110, (b) => {
  const gy = 110, cx = 18;
  box(b, { x: 1, y: gy, w: 34, h: 6, d: 10, r: R.rock, seams: (i, j) => j === 3 || (i + (j > 3 ? 4 : 0)) % 8 === 7 });
  // tower with stripes
  poly(b, [[cx - 8, 26], [cx + 8, 26], [cx + 13, gy - 6], [cx - 13, gy - 6]], (x, y) => {
    const w = P.lerp(8, 13, (y - 26) / (gy - 32)), nx = (x + 0.5 - cx) / w;
    const lam = P.clamp(-0.55 * nx + 0.8 * Math.sqrt(Math.max(0, 1 - nx * nx)));
    const band = Math.floor((y - 26) / 14) % 2;
    return C(band ? R.red : R.white, 0.15 + 0.75 * lam, x, y);
  });
  // door + windows
  area(b, cx - 3, gy - 17, cx + 3, gy - 6, (x, y) => y > gy - 16 || (x > cx - 3 && x < cx + 2), (x) => R.woodDark[x === cx - 3 ? 4 : 2]);
  for (const wy of [44, 72]) area(b, cx - 1, wy, cx + 2, wy + 4, null, (x, y) => (y === wy ? R.white[2] : R.black[2]));
  // gallery
  box(b, { x: cx - 12, y: 27, w: 24, h: 2, d: 5, r: R.black, top: 0.6 });
  for (let x = cx - 12; x < cx + 12; x += 3) b.line(x, 19, x, 24, R.black[3]);
  beam(b, cx - 12, cx + 12, 18, 1, R.black, { d: 1 });
  // lantern room glass
  area(b, cx - 6, 10, cx + 6, 21, null, (x, y) => (x === cx - 6 || x === cx + 5 || x === cx ? R.black[3] : y < 14 ? R.yellow[5] : R.cream[5]));
  // dome
  ellipse(b, cx, 10, 7, 6, (x, y, dx, dy) => (dy > 0 ? null : C(R.red, 0.75 - 0.4 * dx - 0.15 * dy, x, y)));
  b.pset(cx, 3, R.iron[4]); b.pset(cx, 2, R.iron[3]);
}, { foot: [2, 2], light: { x: 18, y: 15, color: "#fff2b0", r: 10 }, fx: "glow" });

function rowboat(b, hull) {
  const gy = 22;
  // inside of the boat (visible from above): dark wood
  ellipse(b, 22, 9, 20, 5, (x, y, dx, dy) => C(R.woodDark, 0.25 + 0.3 * (dy + 1) / 2, x, y));
  // thwarts (seats)
  for (const x of [13, 22, 31]) post(b, x, 5, 11, 3, R.woodL);
  // oars resting across
  rod(b, 2, 4, 40, 12, R.woodPale, 2);
  // hull side (painted) — curved bottom, pointed bow on the right
  area(b, 1, 9, 45, gy, (x, y) => {
    const t = (x + 0.5 - 22) / 21;
    if (Math.abs(t) > 1) return false;
    const bottom = 9 + 12 * Math.sqrt(1 - Math.pow(Math.abs(t), 2.6));
    return y + 0.5 <= bottom && y >= 9 + (t > 0.8 ? (t - 0.8) * -10 : 0);
  }, (x, y) => {
    if (y === 9) return R.woodL[5];
    if (y === 10) return R.woodL[3];
    return C(hull, 0.65 - 0.25 * ((y - 11) / 10) - 0.12 * ((x - 1) / 44), x, y, (y - 11) % 4 === 3 ? -1 : 0);
  });
  // bow post
  b.line(43, 6, 42, 9, R.woodL[4]);
}
add("boat_rowing_0", 46, 24, 22, 22, (b) => rowboat(b, R.teal), { foot: [3, 1] });
add("boat_rowing_1", 46, 24, 22, 22, (b) => rowboat(b, R.red), { foot: [3, 1] });

add("cart_hand", 34, 28, 14, 26, (b) => {
  const gy = 26;
  // handles going right
  rod(b, 20, 15, 33, 12, R.woodL, 2);
  // bed
  box(b, { x: 2, y: gy - 9, w: 22, h: 6, d: 7, r: R.woodL, top: 0.3, front: 0.55, rTop: R.wood, seams: (i, j) => j === 2 });
  // load: sacks + a pumpkin
  solid(b, [P.cap(8, 10, 8, 5, 4, 3)], R.canvas); solid(b, [P.cap(15, 10, 15, 6, 3.5, 2.8)], R.hide);
  solid(b, [P.ell(20, 9, 3, 2.4)], R.orange);
  // prop leg + wheel
  post(b, 21, gy - 9, gy, 2, R.wood);
  wheel(b, 11, gy - 7, 7, R.wood, 6, R.iron);
}, { foot: [2, 1] });

// @@MORE@@

// ================================================================ BUILD
function renderDef(d) {
  const F = d.meta.frames || 1, frames = [];
  for (let f = 0; f < F; f++) {
    const b = new P.Buf(d.W + 2, d.H + 2);
    b.ox = -1; b.oy = -1;
    d.draw(b, f, F);
    if (!d.meta.noOutline) outline(b);
    if (d.meta.post) d.meta.post(b, f, F);
    frames.push(b);
  }
  // union bounds
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (const b of frames) for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.px[y * b.w + x] >>> 24) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (d.meta.fixW) { x0 = 1; x1 = d.W; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = frames.map((b) => P.crop(b, x0, y0, w, h));
  const dx = x0 - 1, dy = y0 - 1; // local coord of crop origin
  const m = { w, h, ax: d.ax - dx, ay: d.ay - dy };
  if (F > 1) { m.frames = F; m.fps = d.meta.fps || 8; }
  if (d.meta.foot) m.foot = d.meta.foot;
  if (d.meta.light) m.light = { ...d.meta.light, x: d.meta.light.x - dx, y: d.meta.light.y - dy };
  if (d.meta.fx) m.fx = d.meta.fx;
  return { name: d.name, frames: out, m };
}

function build(defs, name) {
  const items = defs.map(renderDef);
  // shelf packing, tallest first, 1px gutter
  const order = items.slice().sort((a, b) => b.m.h - a.m.h || b.m.w * (b.m.frames || 1) - a.m.w * (a.m.frames || 1));
  const AW = 1024;
  let x = 1, y = 1, rowH = 0;
  for (const it of order) {
    const tw = it.m.w * (it.m.frames || 1);
    if (x + tw + 1 > AW) { x = 1; y += rowH + 1; rowH = 0; }
    it.m.x = x; it.m.y = y;
    x += tw + 1; rowH = Math.max(rowH, it.m.h);
  }
  const AH = Math.ceil((y + rowH + 1) / 16) * 16;
  const atlas = new P.Buf(AW, AH);
  for (const it of items) it.frames.forEach((fb, i) => atlas.sprite(fb, it.m.x + i * it.m.w, it.m.y));
  const assets = path.join(__dirname, "..", "assets");
  fs.mkdirSync(path.join(assets, "preview"), { recursive: true });
  P.save(atlas, path.join(assets, name + ".png"));
  const sprites = {};
  for (const it of items) {
    const m = it.m, o = { x: m.x, y: m.y, w: m.w, h: m.h, ax: m.ax, ay: m.ay };
    for (const k of ["frames", "fps", "foot", "light", "fx"]) if (m[k] !== undefined) o[k] = m[k];
    sprites[it.name] = o;
  }
  // base-name aliases (tent -> tent_0 etc.) so station ids resolve directly
  for (const it of items) {
    const m = /^(.*)_0$/.exec(it.name);
    if (m && !sprites[m[1]]) sprites[m[1]] = { ...sprites[it.name] };
  }
  fs.writeFileSync(path.join(assets, name + ".json"), JSON.stringify({ image: name + ".png", w: AW, h: AH, sprites }, null, 1));
  preview(items, path.join(assets, "preview", name + "_preview.png"));
  console.log(`${items.length} sprites -> ${AW}x${AH}`);
  return items;
}

function person() {
  const b = new P.Buf(12, 24), c = P.col([34, 30, 58]), c2 = P.col([58, 52, 92]);
  ellipse(b, 6, 4.5, 3.6, 3.8, () => c2);
  area(b, 2, 9, 10, 18, (x, y) => !(y < 11 && (x === 2 || x === 9)), () => c2);
  area(b, 3, 18, 6, 24, null, () => c); area(b, 7, 18, 10, 24, null, () => c);
  area(b, 1, 10, 2, 17, null, () => c); area(b, 10, 10, 11, 17, null, () => c);
  return b;
}

function previewCell(it, showF, g1, g2, man) {
  const w = it.m.w * showF + (showF - 1) * 2 + 18, h = Math.max(it.m.h, 24) + 6;
  const b = new P.Buf(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.px[y * w + x] = ((x >> 3) + (y >> 3)) & 1 ? g1 : g2;
  const gy = h - 3; // ground line
  b.sprite(man, 2, gy - 24 + 1);
  for (let f = 0; f < showF; f++) {
    const ox = 16 + f * (it.m.w + 2), oy = gy - it.m.ay;
    b.sprite(it.frames[f], ox, oy);
    if (f === 0) b.pset(ox + it.m.ax, gy + 1, [255, 40, 200]); // anchor marker
    if (f === 0 && it.m.light) b.pset(ox + it.m.light.x, oy + it.m.light.y, [255, 255, 255]);
  }
  return b;
}

function preview(items, file) {
  const g1 = P.col(P.hsl(105, 0.5, 0.42)), g2 = P.col(P.hsl(103, 0.5, 0.45)), man = person();
  // sort by height so rows pack tighter
  const all = items.slice().sort((a, b) => a.m.h - b.m.h);
  const statics = all.map((it) => ({ buf: previewCell(it, 1, g1, g2, man), label: it.name.replace(/_/g, "-") }));
  const anims = items.filter((it) => it.frames.length > 1).map((it) => ({ buf: previewCell(it, it.frames.length, g1, g2, man), label: it.name.replace(/_/g, "-") + " frames" }));
  const A = P.sheet(statics, { cols: 12, scale: 2, labelScale: 1, gap: 6 });
  const B = P.sheet(anims, { cols: 1, scale: 2, labelScale: 1, gap: 6 });
  const out = new P.Buf(Math.max(A.w, B.w), A.h + B.h);
  out.clear([22, 22, 26]);
  out.sprite(A, 0, 0); out.sprite(B, 0, A.h);
  P.save(out, file);
}

module.exports = { DEFS, add, build, outlineFn: outline };
if (require.main === module) build(DEFS, "props_b");
