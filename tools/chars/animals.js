// Animals (real colors). Side view facing right. idle: 2 frames, walk: 4 frames.
// Quadrupeds: body/neck/head melted with P.solid, legs with P.ik, 4-beat walk (LH, LF, RH, RF), ~60% stance.
"use strict";
const P = require("../pixel.js");

const ramp = (hue, sat, l0, l1, shift = 30) => P.hueRamp(5, { hue, sat, light: [l0, l1], shift });
const LIGHT = [-0.55, -0.7, 0.5];
const RW = (b, x, y, w, h, c) => b.rect(x, y, x + w, y + h, c);

function outline(buf, col) {
  const { w, h } = buf, add = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (buf.px[y * w + x] >>> 24) continue;
      const n = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && buf.px[yy * w + xx] >>> 24 && buf.px[yy * w + xx] !== col;
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) add.push(y * w + x);
    }
  for (const i of add) buf.px[i] = col;
  return buf;
}
const solid = (buf, prims, cols, o = {}) => P.solid(buf, prims, cols, { light: LIGHT, k: 0.7, ambient: 0.32, ...o });

// leg: hip -> foot with joint; returns prims
function legPrims(hip, foot, l1, l2, dir, r1, r2) {
  const j = P.ik(hip[0], hip[1], foot[0], foot[1], l1, l2, dir);
  return [P.cap(hip[0], hip[1], j[0], j[1], r1, (r1 + r2) / 2), P.cap(j[0], j[1], foot[0], foot[1], (r1 + r2) / 2, r2)];
}

// 4-beat walk foot offset. p in [0,1)
function gait(p, stride, lift) {
  p = ((p % 1) + 1) % 1;
  if (p < 0.6) return [stride * (0.5 - p / 0.6), 0];
  const s = (p - 0.6) / 0.4;
  return [-stride / 2 + stride * P.ease.sine(s), -Math.sin(Math.PI * s) * lift];
}

// generic quadruped
function quad(spec, mode, i) {
  const s = spec, W = s.w, H = s.h, G = H - 2;
  const buf = new P.Buf(W, H);
  const walk = mode === "walk";
  const bob = walk ? [0, -0.5, 0, -0.5][i] : 0;
  const idleHead = !walk && i === 1 ? s.idleHead || [0, 1] : [0, 0];
  const cx = W / 2 + (s.cxOff || 0), cy = G - s.leg - s.bodyH / 2 + bob + (!walk && i === 1 ? s.breathe || 0 : 0);
  const rx = s.bodyLen / 2, ry = s.bodyH / 2;
  const hipX = cx - rx * 0.62, shX = cx + rx * 0.6, legTop = cy + ry * 0.25;
  const off = { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 };
  const foot = (name, baseX) => {
    if (!walk) return [baseX + (name[0] === "R" ? 1 : 0), G];
    const [dx, dy] = gait(i / 4 + off[name], s.stride, s.lift);
    return [baseX + dx, G + dy];
  };
  const legs = (side, cols) => {
    const prims = [];
    const hind = foot(side + "H", hipX + (s.hindOff || 0)), fore = foot(side + "F", shX);
    prims.push(...legPrims([hipX, legTop], hind, s.leg * 0.55, s.leg * 0.6, -1, s.legR * 1.25, s.legR * 0.8));
    prims.push(...legPrims([shX, legTop], fore, s.leg * 0.55, s.leg * 0.6, 1, s.legR * 1.1, s.legR * 0.8));
    solid(buf, prims, cols, { ambient: 0.5 });
    // hooves / paws
    if (s.hoof) for (const f of [hind, fore]) RW(buf, Math.round(f[0] - s.legR), Math.round(f[1]) - 1, Math.max(2, Math.round(s.legR * 2)), 2, s.hoof);
  };
  legs("R", s.cols.slice(0, 3));
  // tail
  if (s.tail) {
    const sw = walk ? [0, 1, 0, -1][i] : i;
    const t0 = [cx - rx * 0.95, cy - ry * 0.4], t1 = [t0[0] - s.tail[0] + sw * 0.5, t0[1] + s.tail[1]];
    solid(buf, [P.cap(t0[0], t0[1], t1[0], t1[1], s.tail[2], s.tail[3])], s.tailCols || s.cols);
  }
  // body + neck + head
  const nb = [cx + rx * 0.75, cy - ry * 0.35];
  const hd = [cx + rx + s.head[0] + idleHead[0] + (walk ? [0, 0.5, 0, 0.5][i] * (s.nod || 0) : 0), cy + s.head[1] + idleHead[1] - (walk ? [0, 1, 0, 1][i] * (s.nod || 0) * 0.5 : 0)];
  const prims = [P.ell(cx, cy, rx, ry), ...(s.extraBody ? s.extraBody(cx, cy, rx, ry) : [])];
  prims.push(P.cap(nb[0], nb[1], hd[0] - 1, hd[1] + 0.5, s.neck[0], s.neck[1]));
  prims.push(P.ell(hd[0], hd[1], s.headR[0], s.headR[1]));
  prims.push(P.cap(hd[0], hd[1], hd[0] + s.snout[0], hd[1] + s.snout[1], s.snout[2], s.snout[3]));
  if (s.wool) {
    const blobs = [];
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2; blobs.push(P.ell(cx + Math.cos(a) * rx * 0.72, cy + Math.sin(a) * ry * 0.62, rx * 0.42, ry * 0.5)); }
    blobs.push(P.ell(cx, cy, rx * 0.9, ry * 0.85));
    solid(buf, blobs, s.cols, { k: 0.35 });
    solid(buf, [P.ell(hd[0], hd[1], s.headR[0], s.headR[1]), P.cap(hd[0], hd[1], hd[0] + s.snout[0], hd[1] + s.snout[1], s.snout[2], s.snout[3])], s.faceCols);
    solid(buf, [P.ell(hd[0] - 1.5, hd[1] - 1.8, 1.8, 1.4)], s.cols, { k: 0.35 });
  } else solid(buf, prims, s.cols);
  if (s.marks) s.marks(buf, { cx, cy, rx, ry, hd, i, walk });
  legs("L", s.cols.slice(1, 5));
  if (s.after) s.after(buf, { cx, cy, rx, ry, hd, i, walk, G });
  // eye
  const e = s.eye || [0.5, -0.8];
  buf.pset(Math.round(hd[0] + e[0]), Math.round(hd[1] + e[1]), s.eyeCol || [24, 18, 26]);
  return outline(buf, P.col(s.line || s.cols[0]));
}

const C = {
  white: ramp(40, 0.18, 0.5, 0.95, 20), cream: ramp(38, 0.3, 0.45, 0.9, 20), brown: ramp(24, 0.45, 0.14, 0.55), tan: ramp(32, 0.48, 0.28, 0.72),
  grey: ramp(30, 0.08, 0.22, 0.72, 20), dark: ramp(250, 0.1, 0.08, 0.4, 20), pink: ramp(350, 0.45, 0.42, 0.84, 20), black: ramp(240, 0.12, 0.06, 0.32, 20),
  red: ramp(6, 0.68, 0.24, 0.64), sand: ramp(36, 0.42, 0.36, 0.76, 22), orange: ramp(26, 0.72, 0.3, 0.7), chestnut: ramp(18, 0.5, 0.16, 0.56),
  ginger: ramp(28, 0.66, 0.32, 0.72), yellow: ramp(48, 0.8, 0.36, 0.76), blue: ramp(205, 0.5, 0.26, 0.72), slate: ramp(220, 0.18, 0.22, 0.7, 24),
};
const hoof = P.col([44, 34, 40]);

const SPECS = {
  sheep: { w: 26, h: 20, bodyLen: 14, bodyH: 9, leg: 5, legR: 0.8, stride: 3, lift: 1.4, neck: [1.6, 1.4], head: [0.5, -2.5], headR: [2, 2.2], snout: [2, 1, 1.4, 1.2], cols: C.white, faceCols: C.dark, wool: true, hoof, tail: [2, 1, 1.2, 1], line: P.col([70, 60, 70]), eyeCol: [230, 220, 200] },
  goat: { w: 26, h: 22, bodyLen: 12, bodyH: 7, leg: 6, legR: 0.7, stride: 3.4, lift: 1.5, neck: [1.4, 1.2], head: [0.5, -5], headR: [1.8, 1.8], snout: [2.4, 1.3, 1.2, 1], cols: C.cream, hoof, tail: [1, -2, 0.8, 0.6],
    after: (b, c) => { b.line(c.hd[0] - 1, c.hd[1] - 2, c.hd[0] - 3, c.hd[1] - 4, C.dark[2]); b.pset(c.hd[0] - 3, c.hd[1] - 5, C.dark[3]); b.line(c.hd[0] + 1, c.hd[1] + 2, c.hd[0] + 1, c.hd[1] + 3, C.tan[1]); } },
  cow: { w: 36, h: 26, bodyLen: 21, bodyH: 10, leg: 7, legR: 1.2, stride: 4, lift: 1.6, neck: [2.6, 2.2], head: [1, -3], headR: [2.6, 2.6], snout: [2.4, 2, 2, 1.8], cols: C.white, hoof, tail: [2, 7, 0.6, 0.6],
    marks: (b, c) => { solid(b, [P.ell(c.cx - 3, c.cy - 1, 3.5, 3.2), P.ell(c.cx + 5, c.cy + 1, 2.6, 2.4)], C.black); solid(b, [P.ell(c.hd[0] + 2.4, c.hd[1] + 2, 1.6, 1.3)], C.pink); },
    after: (b, c) => { b.pset(c.hd[0] - 1, c.hd[1] - 3, C.cream[3]); b.pset(c.hd[0] - 2, c.hd[1] - 3, C.cream[2]); b.pset(c.hd[0] - 2, c.hd[1] - 1, C.black[2]); } },
  horse: { w: 38, h: 32, bodyLen: 21, bodyH: 10, leg: 9.5, legR: 1.1, stride: 5, lift: 2.2, neck: [2.8, 2.0], head: [1.5, -9], headR: [2.2, 2.2], snout: [3.4, 3, 1.8, 1.5], cols: C.chestnut, hoof, tail: [3, 8, 1.4, 1.0], tailCols: C.dark, nod: 1,
    after: (b, c) => { for (let k = 0; k < 6; k++) b.pset(c.hd[0] - 2 - k * 0.9, c.hd[1] - 1 + k * 1.3, C.dark[1]); b.pset(c.hd[0] - 1, c.hd[1] - 3, C.chestnut[1]); } },
  donkey: { w: 32, h: 26, bodyLen: 16, bodyH: 8, leg: 8, legR: 1, stride: 3.6, lift: 1.6, neck: [2.4, 1.8], head: [1.5, -6], headR: [2, 2.2], snout: [3, 2.4, 1.7, 1.5], cols: C.grey, hoof, tail: [2, 6, 0.6, 0.6], nod: 1,
    after: (b, c) => { b.line(c.hd[0] - 1, c.hd[1] - 2, c.hd[0] - 2, c.hd[1] - 6, C.grey[2]); b.line(c.hd[0], c.hd[1] - 2, c.hd[0] - 1, c.hd[1] - 6, C.grey[3]); b.pset(c.hd[0] + 3, c.hd[1] + 3, C.white[3]); } },
  pig: { w: 26, h: 18, bodyLen: 14, bodyH: 8, leg: 3, legR: 1, stride: 2.4, lift: 1, neck: [3, 3], head: [-0.5, -0.5], headR: [3, 3], snout: [3, 1, 1.6, 1.6], cols: C.pink, hoof: null, tail: [1.5, -1, 0.6, 0.5],
    after: (b, c) => { b.pset(c.hd[0] + 3.5, c.hd[1] + 1, C.pink[1]); b.pset(c.hd[0] - 1, c.hd[1] - 3, C.pink[2]); b.pset(c.hd[0], c.hd[1] - 3, C.pink[3]); } },
  dog: { w: 24, h: 18, bodyLen: 11, bodyH: 5, leg: 5, legR: 0.8, stride: 3, lift: 1.4, neck: [1.6, 1.4], head: [0.5, -4], headR: [2.2, 2.1], snout: [2.6, 0.8, 1.2, 1.0], cols: C.tan, tail: [3, -3, 0.8, 0.6], nod: 0.5,
    after: (b, c) => { b.line(c.hd[0] - 1, c.hd[1] - 1, c.hd[0] - 2, c.hd[1] + 2, C.brown[1]); b.pset(c.hd[0] + 3, c.hd[1] + 0, C.black[1]); } },
  cat: { w: 20, h: 14, bodyLen: 9, bodyH: 4, leg: 3.5, legR: 0.6, stride: 2.4, lift: 1, neck: [1.4, 1.2], head: [0, -3], headR: [2, 1.8], snout: [1, 0.6, 1, 0.8], cols: C.ginger, tail: [3, -4, 0.6, 0.6],
    after: (b, c) => { b.pset(c.hd[0] - 1, c.hd[1] - 2, C.ginger[2]); b.pset(c.hd[0] + 1, c.hd[1] - 2, C.ginger[3]); b.pset(c.hd[0] - 1, c.hd[1] - 3, C.ginger[1]); b.pset(c.hd[0] + 1, c.hd[1] - 3, C.ginger[2]); for (let k = -1; k < 2; k++) b.pset(c.cx + k * 2, c.cy - 1, C.ginger[1]); } },
  camel: { w: 40, h: 38, bodyLen: 18, bodyH: 8, leg: 14, legR: 1.1, stride: 5, lift: 2, neck: [2.0, 1.6], head: [4, -9], headR: [2, 1.8], snout: [3, 1, 1.5, 1.3], cols: C.sand, hoof: null, tail: [1, 5, 0.6, 0.5], nod: 1,
    extraBody: (cx, cy, rx, ry) => [P.ell(cx - 1, cy - ry - 1, 4.6, 3.6)] },
  yak: { w: 36, h: 26, bodyLen: 20, bodyH: 11, leg: 6, legR: 1.3, stride: 3.6, lift: 1.4, neck: [3, 2.8], head: [0.5, -1], headR: [2.6, 2.6], snout: [1.8, 1.5, 1.8, 1.6], cols: C.dark, hoof, tail: [2, 6, 1.2, 1.2],
    extraBody: (cx, cy, rx, ry) => [P.ell(cx + rx * 0.4, cy - ry * 0.6, rx * 0.5, ry * 0.6)],
    after: (b, c) => { b.line(c.hd[0] - 1, c.hd[1] - 2, c.hd[0] - 3, c.hd[1] - 4, C.cream[3]); b.pset(c.hd[0] - 2, c.hd[1] - 5, C.cream[2]); for (let k = 0; k < 8; k++) b.pset(c.cx - c.rx + 2 + k * 2.2, c.cy + c.ry + 0.5, C.dark[1]); } },
  reindeer: { w: 32, h: 30, bodyLen: 15, bodyH: 7, leg: 8, legR: 0.9, stride: 3.8, lift: 1.8, neck: [2.2, 1.8], head: [1.5, -6], headR: [1.8, 1.8], snout: [2.6, 1.6, 1.3, 1.1], cols: C.brown, hoof, tail: [1, -1, 1, 0.8], tailCols: C.white, nod: 0.6,
    marks: (b, c) => { solid(b, [P.ell(c.hd[0] - 2, c.hd[1] + 3.5, 2, 2)], C.cream); },
    after: (b, c) => { const h = [Math.round(c.hd[0] - 1), Math.round(c.hd[1] - 2)], A = C.tan[2];
      b.line(h[0], h[1], h[0] - 2, h[1] - 6, A); b.line(h[0] - 1, h[1] - 3, h[0] + 1, h[1] - 5, A); b.line(h[0] - 2, h[1] - 6, h[0] - 4, h[1] - 7, A); b.line(h[0] - 2, h[1] - 6, h[0], h[1] - 8, A); b.pset(h[0] + 1, h[1] - 1, A); } },
};

// ---------- small creatures (custom) ----------
function chicken(mode, i, duck) {
  const W = 16, H = 14, G = 12, b = new P.Buf(W, H), walk = mode === "walk";
  const cols = duck ? C.white : ramp(28, 0.55, 0.28, 0.75);
  const peck = !walk && i === 1;
  const bob = walk ? [0, -0.5, 0, -0.5][i] : 0, hx = walk ? [0, 1, 0, 1][i] : 0;
  const lx = (k) => (walk ? [[0, -1], [1, 0], [0, 1], [-1, 0]][i][k] : 0);
  const leg = P.col(C.orange[2]);
  b.line(7 + lx(0), G - 3 + bob, 6 + lx(0), G, C.orange[1]); b.line(9 + lx(1), G - 3 + bob, 9 + lx(1), G, leg);
  b.pset(7 + lx(0), G, leg); b.pset(10 + lx(1), G, leg);
  const cy = G - 5.5 + bob;
  const hd = peck ? [12.5, cy + 2.5] : [11 + hx * 0.5, cy - 3.5];
  solid(b, [P.ell(8, cy, 4.2, 3.1), P.cap(4.5, cy - 1, 2.6, cy - 3.5, 1.6, 0.8), P.cap(10, cy - 1, hd[0], hd[1], 1.5, 1.6), P.ell(hd[0], hd[1], 1.8, 1.8)], cols);
  if (duck) { RW(b, Math.round(hd[0] + 1), Math.round(hd[1]), 3, 1, C.orange[3]); RW(b, Math.round(hd[0] + 1), Math.round(hd[1] + 1), 2, 1, C.orange[2]); }
  else { RW(b, Math.round(hd[0] + 1.5), Math.round(hd[1]), 2, 1, C.yellow[3]); b.pset(Math.round(hd[0]), Math.round(hd[1] - 2), C.red[3]); b.pset(Math.round(hd[0] - 1), Math.round(hd[1] - 2), C.red[2]); b.pset(Math.round(hd[0] + 1), Math.round(hd[1] + 1.5), C.red[2]); }
  b.line(6, cy, 9, cy + 1, cols[1]);
  b.pset(Math.round(hd[0] + 0.5), Math.round(hd[1] - 0.6), [20, 16, 22]);
  return outline(b, P.col(duck ? [70, 64, 74] : cols[0]));
}
function falcon(mode, i) {
  const W = 18, H = 22, b = new P.Buf(W, H), G = 20;
  const wood = ramp(28, 0.42, 0.16, 0.56);
  RW(b, 8, 11, 2, 9, wood[2]); RW(b, 9, 11, 1, 9, wood[1]); RW(b, 5, 10, 9, 1, wood[3]); RW(b, 5, 11, 9, 1, wood[1]); RW(b, 6, G - 1, 6, 2, wood[1]);
  const cols = ramp(30, 0.35, 0.2, 0.72), flap = mode === "walk" ? [0, 1, 2, 1][i] : 0;
  const turn = mode === "idle" && i === 1;
  if (flap) {
    const wy = flap === 2 ? -3 : -1;
    solid(b, [P.cap(8, 5, 2, 5 + wy, 1.6, 1), P.cap(10, 5, 16, 5 + wy, 1.6, 1)], cols.slice(0, 4));
  }
  solid(b, [P.ell(9.5, 6.5, 2.6, 3.6), P.cap(9.5, 8, 8.5, 10.5, 1.4, 1), P.ell(10.3, 2.4, 1.8, 1.7)], cols);
  b.line(8, 5, 8, 8, cols[1]);
  b.pset(turn ? 9 : 12, 2, C.yellow[3]); b.pset(turn ? 9 : 12, 3, [40, 36, 40]);
  b.pset(turn ? 10 : 11, 2, [20, 16, 22]);
  b.pset(9, 10, C.yellow[2]); b.pset(10, 10, C.yellow[2]);
  b.pset(11, 7, cols[4]); b.pset(10, 8, cols[3]);
  return outline(b, P.col(cols[0]));
}
function bees(mode, i) {
  const W = 16, H = 14, b = new P.Buf(W, H), n = mode === "walk" ? 4 : 2, t = i / n;
  for (let k = 0; k < 6; k++) {
    const a = (t + k / 6) * Math.PI * 2 * (k % 2 ? 1 : -1), r = 3 + (k % 3);
    const x = Math.round(8 + Math.cos(a) * r * 1.2), y = Math.round(6 + Math.sin(a * 2 + k) * r * 0.45);
    b.pset(x, y, C.yellow[3]); b.pset(x + 1, y, C.black[1]); b.pset(x, y - 1, [230, 240, 250]);
  }
  return b;
}
function butterfly(mode, i) {
  // seen from above-front: two forewings and two smaller hindwings either side of a thin dark body,
  // antennae; the flap squeezes the wings toward the body (open, half, closed, half).
  const W = 15, H = 14, b = new P.Buf(W, H), walk = mode === "walk";
  const k = walk ? [1, 0.62, 0.22, 0.62][i] : [1, 0.85][i], y0 = walk ? [7, 6, 5, 6][i] : 7, cx = 7;
  const wing = C.orange, dark = C.black;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - (cx + 0.5), side = Math.sign(dx), ax = Math.abs(dx);
      if (ax < 0.9) continue;
      const u = (ax - 0.5) / k; // unsquashed distance from body
      const fore = ((u - 3.1) / 3.1) ** 2 + ((y + 0.5 - (y0 - 1.9 - u * 0.25)) / 2.5) ** 2 <= 1;
      const hind = ((u - 2.1) / 2.2) ** 2 + ((y + 0.5 - (y0 + 1.7)) / 1.9) ** 2 <= 1;
      if (!fore && !hind) continue;
      let c = fore ? (u > 4.6 || y + 0.5 < y0 - 3.6 - u * 0.25 ? dark[1] : u < 1.6 ? wing[1] : wing[side < 0 ? 3 : 2]) : u > 3.4 ? dark[1] : wing[side < 0 ? 2 : 1];
      b.pset(x, y, c);
    }
  // white tip spots on the forewings (only while open enough to show them)
  if (k > 0.5) { b.pset(Math.round(cx - 4.6 * k) , y0 - 4, C.white[4]); b.pset(Math.round(cx + 4.6 * k), y0 - 4, C.white[3]); }
  RW(b, cx, y0 - 3, 1, 6, dark[2]);
  b.pset(cx - 1, y0 - 5, dark[2]); b.pset(cx + 1, y0 - 5, dark[2]); b.pset(cx - 2, y0 - 6, dark[3]); b.pset(cx + 2, y0 - 6, dark[3]);
  return outline(b, P.col(C.black[0]));
}
function crab(mode, i) {
  const W = 16, H = 10, b = new P.Buf(W, H), G = 8, walk = mode === "walk";
  const dx = walk ? [0, 1, 2, 1][i] - 1 : 0, cols = C.red;
  for (let k = 0; k < 3; k++) {
    const up = walk && (i + k) % 2 ? -1 : 0;
    b.line(5 + dx - k, G - 3, 4 + dx - k * 1.5, G + up, cols[1]); b.line(10 + dx + k, G - 3, 11 + dx + k * 1.5, G + up, cols[1]);
  }
  solid(b, [P.ell(7.5 + dx, G - 3.5, 4, 2.4)], cols);
  const cl = !walk && i === 1 ? -1 : 0;
  // arms up to two pincers, each with an open notch at the top
  b.line(5 + dx, G - 4, 4 + dx, G - 5 + cl, cols[2]); b.line(10 + dx, G - 4, 11 + dx, G - 5 + cl, cols[1]);
  solid(b, [P.ell(3 + dx, G - 6.5 + cl, 1.9, 1.6), P.ell(12 + dx, G - 6.5 + cl, 1.9, 1.6)], cols);
  b.pset(3 + dx, G - 8 + cl, 0); b.pset(12 + dx, G - 8 + cl, 0); b.pset(3 + dx, G - 7 + cl, 0); b.pset(12 + dx, G - 7 + cl, 0);
  // eyes on short stalks
  b.pset(6 + dx, G - 6, cols[3]); b.pset(9 + dx, G - 6, cols[2]);
  b.pset(6 + dx, G - 7, [20, 16, 22]); b.pset(9 + dx, G - 7, [20, 16, 22]);
  return outline(b, P.col(cols[0]));
}
function fishJump(mode, i) {
  const W = 22, H = 20, b = new P.Buf(W, H), water = C.blue, fishC = ramp(200, 0.25, 0.3, 0.82, 30);
  const wl = 17;
  if (mode === "idle") {
    const r = 2 + i * 2;
    for (let x = -r; x <= r; x++) if (Math.abs(x) > r - 2) b.pset(11 + x, wl, water[4 - i]);
    b.pset(11, wl - 1, water[4]);
    return b;
  }
  const t = (i + 0.5) / 4, x = 4 + t * 14, y = wl - 2 - Math.sin(Math.PI * t) * 11, a = Math.atan2(-Math.cos(Math.PI * t) * 11 * Math.PI, 14);
  const fb = new P.Buf(W, H);
  const c = Math.cos(a), s = Math.sin(a);
  // fish in its own frame: u along the body (head +), v across (back -). Tapered body, forked tail,
  // dorsal fin; dark back, silver flank, pale belly.
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, u = dx * c + dy * s, v = -dx * s + dy * c;
      let col = -1;
      const hw = u > -4.2 && u < 4.2 ? 1.65 * Math.sqrt(1 - (u / 4.2) ** 2) * (u < 0 ? 1 + u / 9 : 1) : 0;
      if (Math.abs(v) < hw) col = v < -0.55 ? 1 : v > 0.75 ? 4 : u > 2.2 ? 3 : 2;
      else if (u <= -3.6 && u > -6.4 && Math.abs(v) < (-3.6 - u) * 0.85 + 0.35 && !(u < -5.4 && Math.abs(v) < 0.6)) col = 1;
      else if (v < 0 && v > -2.4 && u > -1.4 && u < 1 && -v < 1.2 + (1 - u) * 0.5) col = 1;
      if (col >= 0) fb.pset(px, py, fishC[col]);
    }
  fb.pset(Math.round(x + c * 2.6 + s * 0.4 - 0.5), Math.round(y + s * 2.6 - c * 0.4 - 0.5), [20, 16, 22]);
  outline(fb, P.col(fishC[0]));
  b.sprite(fb, 0, 0);
  // splash at take-off / entry
  if (i === 0) { b.pset(3, wl - 1, water[4]); b.pset(6, wl - 1, water[3]); b.pset(4, wl - 2, water[4]); }
  if (i === 3) { b.pset(17, wl - 1, water[4]); b.pset(20, wl - 2, water[3]); b.pset(19, wl - 1, water[4]); }
  for (let k = -3; k <= 3; k++) b.pset((i < 2 ? 5 : 18) + k, wl, water[3]);
  return b;
}

const LIST = ["sheep", "cow", "chicken", "goat", "horse", "dog", "cat", "pig", "duck", "donkey", "camel", "yak", "reindeer", "bee_swarm", "butterfly", "crab", "fish_jump", "falcon_perch"];
function frame(name, mode, i) {
  if (SPECS[name]) return quad(SPECS[name], mode, i);
  if (name === "chicken") return chicken(mode, i, false);
  if (name === "duck") return chicken(mode, i, true);
  if (name === "falcon_perch") return falcon(mode, i);
  if (name === "bee_swarm") return bees(mode, i);
  if (name === "butterfly") return butterfly(mode, i);
  if (name === "crab") return crab(mode, i);
  if (name === "fish_jump") return fishJump(mode, i);
  throw new Error(name);
}
// anchor = ground contact point (px in frame)
function anchor(name, buf) {
  if (name === "bee_swarm" || name === "butterfly") return [buf.w >> 1, buf.h - 1];
  if (name === "fish_jump") return [buf.w >> 1, 17];
  return [buf.w >> 1, buf.h - 2];
}
module.exports = { LIST, frame, anchor };
