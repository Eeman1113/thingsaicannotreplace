// UI kit: 9-slice panels, buttons, keycaps, prompt bubble, HUD icons, minimap frame, compass, cursor, dial, weather.
"use strict";
const { P, M, SD, renderIcon, rgba, un, withA, hex, mixc, R6 } = require("./engine.js");
const { circle: C, ellipse: E, box: B, seg: S, poly: Y, path: PA, union: U, sub: SU, inter: I, rot: RO, shell: SH } = SD;
const PI = Math.PI;

const PARCH = R6(40, { sat: 0.55, light: [0.42, 0.9], shift: 22 });
const OUTL = hex("#24101c");

// ---------------------------------------------------------------- helpers
const inRR = (x, y, w, h, r) => {
  // inside rounded rect [0,w)x[0,h) with corner radius r (pixel-art style corners)
  const cx = x < r ? r - x - 0.5 : x >= w - r ? x - (w - r) + 0.5 : 0, cy = y < r ? r - y - 0.5 : y >= h - r ? y - (h - r) + 0.5 : 0;
  return cx * cx + cy * cy <= r * r + 0.3;
};
function edgeDist(m, w, h) {
  // chebyshev distance to outside, per pixel (small sizes only)
  const d = new Int16Array(w * h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x]) continue;
    let k = 1;
    for (; k < 40; k++) {
      let hit = false;
      for (let j = -k; j <= k && !hit; j++) for (let i = -k; i <= k; i++) {
        if (Math.abs(i) !== k && Math.abs(j) !== k) continue;
        const X = x + i, Y2 = y + j;
        if (X < 0 || Y2 < 0 || X >= w || Y2 >= h || !m[Y2 * w + X]) { hit = true; break; }
      }
      if (hit) break;
    }
    d[y * w + x] = k;
  }
  return d;
}

// ---------------------------------------------------------------- parchment panel (9-slice, 48x48, slice 13)
function panelParchment() {
  const W = 48, H = 48, b = new P.Buf(W, H), wood = M.wood;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inRR(x, y, W, H, 3)) continue;
      const d = Math.min(x, y, W - 1 - x, H - 1 - y); // ring index from outside
      const horiz = Math.min(y, H - 1 - y) <= Math.min(x, W - 1 - x); // on top/bottom edge
      const topOrLeft = horiz ? y < H / 2 : x < W / 2;
      let c;
      if (d === 0) c = OUTL;
      else if (d <= 6) {
        // wood frame: grain runs along the edge (stretch-safe)
        const t = d; // 1..6 across the frame
        const grain = [4, 3, 3, 2, 3, 2][t - 1];
        let k = grain + (topOrLeft ? 0 : -1);
        if (t === 1) k = topOrLeft ? 5 : 3;
        if (t === 6) k = topOrLeft ? 1 : 2;
        c = wood[Math.max(1, Math.min(5, k))];
      } else if (d === 7) c = OUTL;
      else if (d === 8) c = PARCH[topOrLeft ? 2 : 4];
      else if (d === 9) c = PARCH[topOrLeft ? 3 : 4];
      else c = PARCH[4];
      b.pset(x, y, c);
    }
  // mitre seams at the corners of the frame
  for (let i = 1; i <= 6; i++) {
    b.pset(i, i, wood[1]); b.pset(W - 1 - i, i, wood[1]); b.pset(i, H - 1 - i, wood[1]); b.pset(W - 1 - i, H - 1 - i, wood[1]);
  }
  // brass corner plates with rivets
  const plate = renderIcon(11, [
    { s: U(B(0.5, 0.5, 10.5, 4.6, 1.2), B(0.5, 0.5, 4.6, 10.5, 1.2)), m: M.gold, r: 1.2 },
    { s: C(2.6, 2.6, 1.15), m: M.gold, r: 1.1, tone: 1.2, lc: M.gold, li: 1 },
  ], { unit: 11, selout: false });
  const flipX = (s) => { const o = new P.Buf(s.w, s.h); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) o.px[y * s.w + s.w - 1 - x] = s.px[y * s.w + x]; return o; };
  const flipY = (s) => { const o = new P.Buf(s.w, s.h); for (let y = 0; y < s.h; y++) o.px.set(s.px.subarray(y * s.w, (y + 1) * s.w), (s.h - 1 - y) * s.w); return o; };
  b.sprite(plate, 0, 0); b.sprite(flipX(plate), W - 11, 0); b.sprite(flipY(plate), 0, H - 11); b.sprite(flipY(flipX(plate)), W - 11, H - 11);
  return { buf: b, slice: [13, 13, 13, 13] };
}

// ---------------------------------------------------------------- dark glass panel (9-slice, 24x24, slice 6)
function panelGlass() {
  const W = 24, H = 24, b = new P.Buf(W, H);
  const edge = hex("#0a0e1a"), rimT = hex("#9fe3d2"), rim = hex("#4d8f98"), rimB = hex("#2b4f66");
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inRR(x, y, W, H, 3)) continue;
      const d = Math.min(x, y, W - 1 - x, H - 1 - y);
      let c;
      if (d === 0) c = edge;
      else if (d === 1) c = withA(y <= 1 ? rimT : y >= H - 2 ? rimB : rim, y <= 1 ? 235 : 200);
      else if (d === 2 && y === 2) c = rgba(70, 110, 140, 200);
      else if (y <= 4 && y >= 2) c = rgba(26, 40, 62, 222);
      else c = rgba(14, 20, 36, 214);
      b.pset(x, y, c);
    }
  // inner corner of the rim
  for (const [x, y] of [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]]) b.pset(x, y, withA(rim, 200));
  return { buf: b, slice: [6, 6, 6, 6] };
}

// ---------------------------------------------------------------- buttons (9-slice 32x18)
function button(state) {
  const W = 32, H = 18, b = new P.Buf(W, H), em = M.emerald, gold = M.gold;
  const lip = state === "pressed" ? 0 : 2, top = state === "pressed" ? 2 : 0, lift = state === "hover" ? 1 : 0;
  const faceH = H - 2 - lip - top;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const yy = y - top;
      if (yy < 0 || !inRR(x, yy, W, H - top, 3)) continue;
      const d = Math.min(x, yy, W - 1 - x, H - top - 1 - yy);
      let c;
      if (d === 0) c = OUTL;
      else if (yy >= faceH + 1 && yy < faceH + 1 + lip) c = yy === faceH + 1 ? em[1] : em[0]; // side lip
      else if (d === 1) c = yy === 1 ? gold[5] : x === 1 ? gold[4] : yy >= faceH ? gold[2] : gold[3];
      else {
        const t = (yy - 2) / Math.max(1, faceH - 3);
        let k = t < 0.45 ? 4 : 3;
        if (yy === 2) k = 5;
        if (yy === faceH - 1) k = 2;
        c = em[Math.min(5, k + lift)];
        if (state === "pressed") c = em[Math.max(1, k - 1)];
      }
      b.pset(x, y, c);
    }
  return { buf: b, slice: [6, 6, 6, 7], pad: top };
}

// ---------------------------------------------------------------- keycaps
const KEYCAP = R6(38, { sat: 0.28, light: [0.3, 0.95], shift: 20 });
function keycap(label, w, font, drawText, textWidth, down = false) {
  const H = 14, b = new P.Buf(w, H), lip = down ? 0 : 2, top = down ? 2 : 0;
  const faceB = H - 1 - lip - 1; // last face row
  for (let y = top; y < H; y++)
    for (let x = 0; x < w; x++) {
      const yy = y - top, hh = H - top;
      if (!inRR(x, yy, w, hh, 2)) continue;
      const d = Math.min(x, yy, w - 1 - x, hh - 1 - yy);
      let c;
      if (d === 0) c = OUTL;
      else if (y > faceB) c = y === faceB + 1 ? KEYCAP[1] : KEYCAP[0];
      else if (yy === 1) c = KEYCAP[5];
      else if (x === 1) c = KEYCAP[5];
      else if (x === w - 2 || y === faceB) c = KEYCAP[3];
      else c = KEYCAP[4];
      b.pset(x, y, c);
    }
  const style = "bold", tw = textWidth(label, font, style);
  const ty = top + Math.round((faceB - top - 7) / 2) + 1 - (label.length > 1 ? 0 : 0);
  drawText(b, Math.round((w - tw) / 2), ty, label, hex("#3a2230"), font, style);
  return b;
}

// ---------------------------------------------------------------- "E" interact bubble
function promptBubble(font, drawText, textWidth) {
  const W = 19, H = 21, b = new P.Buf(W, H);
  const fill = PARCH[5], sh = PARCH[3];
  for (let y = 0; y < 17; y++) for (let x = 0; x < W; x++) {
    if (!inRR(x, y, W, 17, 5)) continue;
    const d = Math.min(x, y, W - 1 - x, 16 - y);
    b.pset(x, y, d === 0 ? OUTL : y >= 14 ? sh : fill);
  }
  // tail
  const tail = [[7, 17, 5], [8, 18, 3], [9, 19, 1]];
  for (const [x0, y, n] of tail) for (let i = 0; i < n; i++) b.pset(x0 + i, y, i === 0 || i === n - 1 ? OUTL : sh);
  b.pset(9, 20, OUTL);
  for (let i = 7; i <= 11; i++) b.pset(i, 16, sh);
  b.pset(7, 16, sh); b.pset(11, 16, sh);
  const k = keycap("E", 11, font, drawText, textWidth);
  b.sprite(k, 4, 1);
  return b;
}

// ---------------------------------------------------------------- small HUD icons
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
const heartIcon = (kind) => {
  const parts = [];
  const gray = R6(250, { sat: 0.14, light: [0.12, 0.5], shift: 20 });
  if (kind === "empty") parts.push({ s: SD.mask(HEART, 0.5, 0.5), m: gray, r: 2.2, tone: -0.4 });
  else {
    parts.push({ s: SD.mask(HEART, 0.5, 0.5), m: kind === "half" ? gray : M.red, r: 2.6, tone: kind === "half" ? -0.4 : 0 });
    if (kind === "half") parts.push({ s: I(SD.mask(HEART, 0.5, 0.5), B(0, 0, 6.5, 12)), sh: SD.mask(HEART, 0.5, 0.5), m: M.red, r: 2.6, line: false });
    parts.push({ s: SD.mask(["##", ".#"], 2.5, 2), m: M.red, idx: 5, line: false });
  }
  return renderIcon(12, parts, { unit: 12, h: 11 });
};
const starIcon = (empty) => renderIcon(13, [
  { s: SD.star(6.5, 7, 6.1, 2.7, 5, -PI / 2, 0.35), m: empty ? R6(250, { sat: 0.14, light: [0.12, 0.5] }) : M.gold, r: 2.2, tone: empty ? -0.4 : 0.2 },
], { unit: 13 });
const checkIcon = () => renderIcon(12, [
  { s: PA([[1.6, 6.4], [4.6, 9.4], [10.6, 2.4]], 1.35), m: M.leaf, r: 1.1, tone: 0.3 },
], { unit: 12 });
const crossIcon = () => renderIcon(12, [
  { s: U(S(2.2, 2.2, 9.8, 9.8, 1.3), S(9.8, 2.2, 2.2, 9.8, 1.3)), m: M.red, r: 1.1, tone: 0.3 },
], { unit: 12 });

// weather (16)
const sunParts = (cx = 8, cy = 8, R = 3.6) => {
  const rays = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4, r0 = R + 1.3, r1 = R + (i % 2 ? 2.6 : 3.6);
    rays.push(S(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, 0.62));
  }
  return [
    { s: U(...rays), m: M.flame, r: 0.6, tone: 0.6, group: 9 },
    { s: C(cx, cy, R), m: M.gold, r: 2.6, tone: 0.5, group: 9 },
  ];
};
const cloudSD = (cx, cy, s = 1) => U(C(cx - 2.6 * s, cy + 0.6 * s, 2.4 * s), C(cx + 0.2 * s, cy - 1 * s, 3.2 * s), C(cx + 3 * s, cy + 0.8 * s, 2.2 * s), B(cx - 4.8 * s, cy + 0.6 * s, cx + 5 * s, cy + 3 * s, 1.2 * s));
const WEATHER = {
  sun: () => sunParts(),
  rain: () => [
    ...[[4.4, 11.4], [8, 12.6], [11.6, 11.4]].map(([x, y]) => ({ s: S(x + 0.6, y, x - 0.6, y + 2.6, 0.55), m: M.sky, r: 0.5, tone: 0.6, w: 2 })),
    { s: cloudSD(8, 6.6), m: M.porcelain, r: 2.2, tone: -0.3 },
  ],
  moon: () => [
    { s: SU(C(7.6, 8.4, 5.6), C(10.6, 6.2, 4.6)), m: M.wheat, r: 2.2, tone: 0.5 },
    { s: SD.star(12.4, 3.4, 2.1, 0.7, 4), m: M.wheat, r: 0.5, tone: 1, w: 2 },
    { s: SD.star(13.4, 10.6, 1.4, 0.5, 4), m: M.wheat, r: 0.5, tone: 1, w: 2, only: "big" },
  ],
  cloud: () => [{ s: cloudSD(8, 8), m: M.porcelain, r: 2.4 }],
  snow: () => [
    { s: cloudSD(8, 5.6), m: M.porcelain, r: 2.2, tone: -0.2 },
    ...[[4.2, 12], [8, 13.6], [11.8, 12]].map(([x, y]) => ({ s: SD.star(x, y, 1.7, 0.55, 6, -PI / 2), m: M.snow, r: 0.5, tone: 0.8, w: 2 })),
  ],
  storm: () => [
    { s: Y([[8.4, 8], [5.6, 12.2], [7.8, 12.2], [6.6, 15.4], [10.6, 10.4], [8.4, 10.4], [9.8, 8]], 0.1), m: M.gold, r: 0.6, tone: 0.8, w: 2 },
    { s: cloudSD(8, 5.6), m: M.stone, r: 2.2, tone: 0.1 },
  ],
};

// almanac book, map, pin, quest marker
const ICON = {
  almanac: () => [
    { s: B(3, 2.2, 14.6, 15, 1), m: M.cream, r: 0.6, tone: 0.4 },
    { s: B(1.8, 1.2, 13.2, 14.4, 1.2), m: M.emerald, r: 1.4, tone: -0.1 },
    { s: B(1.8, 1.2, 3.8, 14.4, 0.8), m: M.emerald, r: 0.8, tone: -0.6, line: false },
    { s: SH(B(5.2, 3.6, 11.6, 11.6, 1), 0.7), m: M.gold, r: 0.6, tone: 0.4, line: false },
    { s: U(E(8.4, 7.2, 1.7, 2.6, 0.6), S(7, 9.6, 8.6, 7.8, 0.3)), m: M.leaf, r: 0.8, tone: 0.7 },
    { s: B(11.4, 6, 14.8, 8.8, 0.6), m: M.gold, r: 0.6, tone: 0.3 },
  ],
  map: () => {
    const sheet = Y([[1.2, 3], [5.6, 1.6], [10.4, 3], [14.8, 1.6], [14.8, 13], [10.4, 14.4], [5.6, 13], [1.2, 14.4]]);
    return [
      { s: sheet, m: M.cream, r: 0.6, tone: 0.3, group: 1 },
      { s: I(sheet, Y([[5.6, 0], [10.4, 0], [10.4, 16], [5.6, 16]])), m: M.cream, r: 0.6, tone: -0.7, group: 1 },
      { s: PA([[3.2, 11.6], [5, 9.2], [7.6, 9.8], [9.4, 7], [11, 6.2]], 0.36), m: M.red, idx: 3, line: false, w: 2, dash: 1 },
      { s: U(S(10.6, 3.4, 13.4, 6.2, 0.55), S(13.4, 3.4, 10.6, 6.2, 0.55)), m: M.red, r: 0.4, tone: 0.4, w: 2, line: false },
    ];
  },
  pin: () => [
    { s: U(C(5.5, 5, 4.2), Y([[2, 7.4], [9, 7.4], [5.5, 13.8]], 0.2)), m: M.red, r: 2.6 },
    { s: C(5.5, 5, 1.6), m: M.porcelain, r: 1, tone: 0.8, lc: M.red, li: 1 },
  ],
  quest: () => [
    { s: Y([[5.5, 0.6], [10.6, 7], [5.5, 13.4], [0.4, 7]], 0.6), m: M.gold, r: 1.6, tone: 0.2 },
    { s: U(B(4.5, 3.0, 6.5, 8.4, 0.6), C(5.5, 10.4, 1.05)), m: OUTL_RAMP(), idx: 1, line: false },
  ],
  quest_done: () => [
    { s: Y([[5.5, 0.6], [10.6, 7], [5.5, 13.4], [0.4, 7]], 0.6), m: M.sky, r: 1.6, tone: 0.2 },
    { s: PA([[3.4, 6.8], [5, 8.6], [7.8, 4.8]], 0.75), m: OUTL_RAMP(), idx: 1, line: false },
  ],
  clock: () => [
    { s: C(8, 8.4, 6.6), m: M.gold, r: 1.6 },
    { s: C(8, 8.4, 5.1), m: M.porcelain, r: 3, tone: 0.3, lc: M.gold, li: 1 },
    { s: U(S(8, 8.4, 8, 4.6, 0.5), S(8, 8.4, 10.8, 9.8, 0.5)), m: M.ink, idx: 1, line: false, w: 2 },
    { s: B(6.6, 0.6, 9.4, 2.4, 0.4), m: M.gold, r: 0.6 },
  ],
};
function OUTL_RAMP() { return [OUTL, hex("#3a2230"), hex("#5a3440"), hex("#7a4c4c"), hex("#a0705c"), hex("#c89c78")]; }

// ---------------------------------------------------------------- minimap frame (round, 76x76)
function minimapFrame() {
  const S0 = 76, c = 37.5, rIn = 31, rOut = 36.5;
  const ring = SH(C(c, c, (rIn + rOut) / 2), rOut - rIn);
  const b = renderIcon(S0, [
    { s: ring, m: M.gold, r: 2.6 },
    { s: SH(C(c, c, rIn + 2.2), 0.7), m: M.gold, idx: 2, line: false },
    ...[0, 1, 2, 3].map((i) => { const a = (i * PI) / 2 + PI / 4; return { s: C(c + Math.cos(a) * 33.7, c + Math.sin(a) * 33.7, 1.4), m: M.gold, r: 1.2, tone: 1 }; }),
    // north cap
    { s: U(C(c, 3.6, 5.4), B(c - 3.6, 3.6, c + 3.6, 7.4, 1)), m: M.gold, r: 2.4, tone: 0.2 },
    // compass ticks E/S/W
    { s: Y([[c + 31.4, c], [c + 37.6, c - 2.6], [c + 37.6, c + 2.6]], 0.2), m: M.gold, r: 1, tone: 0.4 },
    { s: Y([[c - 31.4, c], [c - 37.6, c - 2.6], [c - 37.6, c + 2.6]], 0.2), m: M.gold, r: 1, tone: 0.4 },
    { s: Y([[c, c + 31.4], [c - 2.6, c + 37.6], [c + 2.6, c + 37.6]], 0.2), m: M.gold, r: 1, tone: 0.4 },
  ], { unit: S0 });
  // inner dark edge ring (vignette) to seat the map
  for (let y = 0; y < S0; y++) for (let x = 0; x < S0; x++) {
    const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
    if (d < rIn && d >= rIn - 1 && !(b.px[y * S0 + x] >>> 24)) b.px[y * S0 + x] = OUTL;
    else if (d < rIn - 1 && d >= rIn - 3 && !(b.px[y * S0 + x] >>> 24)) b.px[y * S0 + x] = rgba(20, 10, 24, d >= rIn - 2 ? 120 : 60);
  }
  // ruby on the north cap
  const gem = new P.Gem({ size: 9, tilt: 30, lean: -30, ss: 3 }).render(0.4);
  b.sprite(gem, Math.round(c - 4.5), 0);
  return { buf: b, inner: { cx: c, cy: c, r: rIn - 1 } };
}

// ---------------------------------------------------------------- compass rose (32) + needle
function compass() {
  const c = 16;
  const pts = (r1, r2, n, rot) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = rot + (i * PI) / n; const r = i & 1 ? r2 : r1; p.push([c + Math.cos(a) * r, c + Math.sin(a) * r]); } return p; };
  return renderIcon(32, [
    { s: C(c, c, 15), m: M.gold, r: 2.2 },
    { s: C(c, c, 12.8), m: PARCH, r: 6, tone: 0.2, lc: M.gold, li: 1 },
    { s: Y(pts(10.6, 3.4, 4, -PI / 4)), m: M.teal, r: 1, tone: -0.2 },
    { s: Y(pts(12.4, 2.6, 4, -PI / 2)), m: M.porcelain, r: 1.2, tone: 0.2, group: 3 },
    { s: I(Y(pts(12.4, 2.6, 4, -PI / 2)), B(0, 0, 32, c)), m: M.red, r: 1.2, tone: 0.2, group: 3, sh: Y(pts(12.4, 2.6, 4, -PI / 2)) },
    { s: C(c, c, 1.8), m: M.gold, r: 1.2, tone: 0.8 },
  ], { unit: 32 });
}
const compassNeedle = () => renderIcon(7, [
  { s: Y([[3.5, 0.4], [6, 11.5], [1, 11.5]], 0.2), m: M.red, r: 1.2 },
  { s: Y([[3.5, 22.6], [6, 11.5], [1, 11.5]], 0.2), m: M.porcelain, r: 1.2, tone: -0.2 },
  { s: C(3.5, 11.5, 1.4), m: M.gold, r: 1, tone: 0.6 },
], { unit: 7, h: 23 });

// ---------------------------------------------------------------- cursors
// hand-pixelled: o outline, w light, c fill, s shade
function pix(rows, pal) {
  const r = rows.trim().split(/\s+/), b = new P.Buf(r[0].length, r.length);
  r.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch] != null) b.pset(x, y, pal[ch]); }));
  return b;
}
function cursorArrow() {
  return pix(`
o...........
oo..........
owo.........
owwo........
owcco.......
owccco......
owcccco.....
owccccco....
owcccccco...
owccccccco..
owccccoooo..
owccoco.....
owcoocso....
oco.ocso....
oo...ocso...
......oso...
......oo....`, { o: OUTL, w: K_W, c: K_C, s: K_S });
}
function cursorHand() {
  return pix(`
....oo........
...owco.......
...owco.......
...owco.......
...owcoooo....
...owcowcoooo.
.oooowcowcowco
owcowcccccccso
owcccccccccsco
.occccccccccso
..occcccccccso
..osccccccccso
...occcccccso.
....occcccso..
....osssssso..
....ooooooo...`, { o: OUTL, w: K_W, c: K_C, s: K_S });
}
const K_W = hex("#fffbe8"), K_C = hex("#f2dcae"), K_S = hex("#c99a6e");

// ---------------------------------------------------------------- day/night dial: disc rotates behind an arched frame
function dialDisc() {
  const S0 = 40, c = 20, R = 19.5, b = new P.Buf(S0, S0);
  const day = R6(200, { sat: 0.6, light: [0.35, 0.78], shift: 20 }), night = R6(236, { sat: 0.45, light: [0.08, 0.32], shift: 25 });
  for (let y = 0; y < S0; y++) for (let x = 0; x < S0; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - c, d = Math.hypot(dx, dy);
    if (d > R) continue;
    const ang = Math.atan2(dy, dx); // day on top half (dy<0)
    let col;
    if (d > R - 1) col = OUTL;
    else if (dy < -0.5) col = day[P.band(0.25 + (1 - d / R) * 0.7, 6, x, y, 0.3)];
    else if (dy > 0.5) col = night[P.band(0.3 + (1 - d / R) * 0.6, 6, x, y, 0.3)];
    else col = M.flame[2];
    b.pset(x, y, col);
  }
  const sun = renderIcon(13, sunParts(6.5, 6.5, 3), { unit: 13 });
  b.sprite(sun, c - 6, 3);
  const moon = renderIcon(11, [{ s: SU(C(5.2, 5.6, 4.2), C(7.6, 3.8, 3.4)), m: M.wheat, r: 2, tone: 0.5 }], { unit: 11 });
  b.sprite(moon, c - 5, S0 - 15);
  for (const [x, y] of [[9, 26], [30, 25], [13, 33], [27, 32], [6, 21], [33, 21]]) b.pset(x, y, hex("#fff2c0"));
  return b;
}
function dialFrame() {
  const c = 24, cy = 24;
  const b = renderIcon(48, [
    { s: SU(I(C(c, cy, 23.5), B(0, 0, 48, cy + 1)), I(C(c, cy, 18.6), B(0, 0, 48, cy))), m: M.wood, r: 1.8 },
    { s: I(SH(C(c, cy, 21.2), 0.9), B(0, 0, 48, cy)), m: M.gold, idx: 3, line: false, sh: C(c, cy, 21) },
    { s: B(0.5, cy - 1.5, 47.5, 45.5, 3), m: M.wood, r: 1.6, tone: 0.1 },
    { s: B(4.5, cy + 3, 43.5, 42, 1.6), m: PARCH, r: 1.4, tone: 0.4, lc: M.wood, li: 1 },
    { s: U(C(4, cy + 2.5, 1.2), C(44, cy + 2.5, 1.2), C(4, 42.4, 1.2), C(44, 42.4, 1.2)), m: M.gold, r: 1, tone: 0.8 },
    { s: Y([[c, 7.2], [c - 2.8, 1.4], [c + 2.8, 1.4]], 0.3), m: M.red, r: 1, tone: 0.6 },
  ], { unit: 48, h: 46 });
  return { buf: b, window: { cx: c, cy, r: 18.6 }, plaque: { x: 6, y: cy + 4, w: 36, h: 13 } };
}

// ---------------------------------------------------------------- progress bar (frame + fill)
function barFrame() {
  const W = 24, H = 9, b = new P.Buf(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inRR(x, y, W, H, 2)) continue;
    const d = Math.min(x, y, W - 1 - x, H - 1 - y);
    b.pset(x, y, d === 0 ? OUTL : d === 1 ? (y === 1 ? M.gold[5] : y === H - 2 ? M.gold[2] : M.gold[3]) : y === 2 ? rgba(10, 8, 20, 230) : rgba(24, 20, 40, 220));
  }
  return { buf: b, slice: [3, 3, 3, 3] };
}
function barFill() {
  const W = 8, H = 5, b = new P.Buf(W, H), g = M.leaf;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b.pset(x, y, g[[5, 4, 3, 3, 2][y]]);
  return { buf: b, slice: [1, 1, 1, 1] };
}

// ---------------------------------------------------------------- favicon / app icon (32)
function favicon() {
  const ring = M.gold;
  const ht = SD.mask(`
..####...####..
.######.######.
###############
###############
###############
###############
.#############.
..###########..
...#########...
....#######....
.....#####.....
......###......
.......#.......`, 8.5, 9.5);
  // running stitch across the heart (hand-made)
  const st = [];
  for (let i = 0; i < 4; i++) { const x = 10.2 + i * 3.4; st.push(S(x, 14.6 + i * 0.9, x + 1.8, 15.1 + i * 0.9, 0.55)); }
  return renderIcon(32, [
    { s: C(16, 16, 15.2), m: ring, r: 2.6 },
    { s: C(16, 16, 12.8), m: M.emerald, r: 9, tone: -0.5, lc: ring, li: 1 },
    { s: ht, m: M.red, r: 4.2, tone: 0.2 },
    { s: SD.mask(["###", "##.", "#.."], 11, 11.5), m: M.red, idx: 5, line: false },
    { s: SD.star(24.6, 7.4, 2.6, 0.8, 4), m: M.wheat, r: 0.5, tone: 1.2, w: 2, line: false },
  ], { unit: 32 });
}

module.exports = {
  panelParchment, panelGlass, button, keycap, promptBubble, heartIcon, starIcon, checkIcon, crossIcon, WEATHER, ICON,
  minimapFrame, compass, compassNeedle, cursorArrow, cursorHand, dialDisc, dialFrame, barFrame, barFill, favicon, PARCH, OUTL,
};
