// 24 category icons + UI glyph icons, described as SDF parts in a 16-unit design space.
"use strict";
const { P, M, SD, renderIcon } = require("./engine.js");
const { circle: C, ellipse: E, box: B, seg: S, poly: Y, path: PA, union: U, sub: SU, inter: I, rot: RO, side: SI, shell: SH } = SD;
const PI = Math.PI;

const CAT = {};

// earth: stacked bricks in oblique view
CAT.earth = () => {
  const brick = (x, y, w, h, d, g) => [
    { s: B(x, y, x + w, y + h, 0.25), m: M.brick, r: 0.8, group: g },
    { s: Y([[x, y], [x + d, y - d], [x + w + d, y - d], [x + w, y]]), m: M.brick, r: 0.5, tone: 1.4, group: g, line: false },
    { s: Y([[x + w, y], [x + w + d, y - d], [x + w + d, y + h - d], [x + w, y + h]]), m: M.brick, r: 0.4, tone: -1.2, group: g, line: false },
  ];
  return [
    ...brick(1, 10.4, 6.6, 4.1, 1.6, 1),
    ...brick(7.6, 10.4, 6.4, 4.1, 1.6, 2),
    ...brick(4.2, 5.6, 6.6, 4.1, 1.6, 3),
    { s: S(5.6, 7.3, 9.4, 7.3, 0.3), m: M.brick, idx: 2, line: false, only: "big" },
    { s: S(2.6, 12.2, 6.2, 12.2, 0.3), m: M.brick, idx: 2, line: false, only: "big" },
    { s: S(9.2, 12.2, 12.6, 12.2, 0.3), m: M.brick, idx: 2, line: false, only: "big" },
  ];
};

// fire: anvil with a glowing bar and a spark
CAT.fire = () => {
  const anvil = Y([[0.8, 5.4], [3.6, 4.6], [14.6, 4.6], [14.6, 7.4], [12, 7.8], [10.6, 10], [13.4, 11.8], [13.4, 14.4], [3.4, 14.4], [3.4, 11.8], [6.2, 10], [5.6, 7.9], [3.6, 7.2]], 0.15);
  return [
    { s: anvil, m: M.iron, r: 1.6 },
    { s: I(anvil, B(0, 0, 16, 5.7)), sh: anvil, m: M.iron, r: 1.6, tone: 0.9, line: false },
    { s: B(5.4, 3, 12.2, 4.9, 0.5), m: M.flame, r: 1, tone: 0.5, cast: true },
    { s: SD.star(10.6, 1.9, 1.9, 0.6, 4, -PI / 2), m: M.flame, r: 0.6, tone: 1, w: 2, line: false },
    { s: SD.star(4.4, 2.2, 1.1, 0.4, 4, -PI / 2), m: M.flame, r: 0.6, tone: 0.8, w: 2, line: false, only: "big" },
  ];
};

// wood: hand saw
CAT.wood = () => {
  const a = -0.42, c = [8, 8];
  const T = (f) => RO(f, c[0], c[1], a);
  const teeth = [];
  for (let i = 0; i < 6; i++) {
    const x0 = 0.6 + i * 1.75;
    teeth.push(Y([[x0, 10.2], [x0 + 1.75, 10.2], [x0 + 0.5, 11.9]]));
  }
  const blade = T(U(Y([[0.2, 6.6], [11.6, 4.2], [11.6, 10.6], [0.6, 10.4]], 0.15), ...teeth));
  const handle = T(SU(B(10.6, 3.2, 16.2, 11.6, 2), B(12.4, 5.4, 14.6, 9.4, 0.8)));
  return [
    { s: blade, m: M.steel, r: 0.9, tone: 0.2 },
    { s: T(B(1.6, 7.6, 10.8, 8.4)), sh: blade, m: M.steel, idx: 5, line: false, only: "big" },
    { s: handle, m: M.wood, r: 1.4, tone: 0.3 },
    { s: T(C(11.4, 5.4, 0.5)), m: M.gold, r: 0.4, tone: 1, line: false, only: "big" },
    { s: T(C(11.4, 9.6, 0.5)), m: M.gold, r: 0.4, tone: 1, line: false, only: "big" },
  ];
};

// fiber: spool of thread with needle
CAT.fiber = () => {
  const thread = B(4.4, 3.8, 11.6, 12.2, 0.4);
  const lines = [];
  for (const y of [5.6, 7.6, 9.6]) lines.push({ s: I(thread, B(4, y - 0.32, 12, y + 0.32)), sh: thread, m: M.red, r: 3.5, tone: -0.9, line: false });
  return [
    { s: S(1.6, 13.6, 14.4, 2.6, 0.42), m: M.steel, r: 0.5, tone: 0.6 },
    { s: SH(C(14.1, 2.85, 0.75), 0.42), m: M.steel, r: 0.3, tone: 0.6, only: "big" },
    { s: thread, m: M.red, r: 3.5 },
    ...lines,
    { s: PA([[11.4, 10.6], [13.4, 11.4], [14.6, 13.4], [14.2, 15.2]], 0.4), m: M.red, r: 0.5, w: 2 },
    { s: B(2.6, 1.6, 13.4, 4.2, 0.8), m: M.woodL, r: 1 },
    { s: B(2.6, 11.8, 13.4, 14.4, 0.8), m: M.woodL, r: 1 },
  ];
};

// clay: amphora vase with decorative band
CAT.clay = () => {
  const body = U(E(8, 9.6, 5.2, 4.7), B(6.1, 3.2, 9.9, 7), B(6, 12.6, 10, 14.8, 0.4));
  const lip = B(4.8, 1.6, 11.2, 3.5, 0.7);
  return [
    { s: PA([[6.4, 4.4], [3.4, 4.8], [3.2, 7.6]], 0.6), m: M.clay, r: 0.6 },
    { s: PA([[9.6, 4.4], [12.6, 4.8], [12.8, 7.6]], 0.6), m: M.clay, r: 0.6 },
    { s: body, m: M.clay, r: 4.6 },
    { s: I(body, B(0, 8.4, 16, 9.8)), sh: body, m: M.cream, r: 4.6, tone: -0.6, line: false },
    { s: I(body, B(0, 11.4, 16, 12)), sh: body, m: M.clay, r: 4.6, tone: -1.4, line: false, only: "big" },
    { s: lip, m: M.clay, r: 1, tone: 0.4 },
  ];
};

// food: scored bread loaf
CAT.food = () => {
  const loaf = U(E(8, 8.8, 7, 4.8), B(1, 9, 15, 13.4, 2));
  const cut = (x) => S(x + 1.4, 6.0, x - 0.8, 9.6, 0.62);
  return [
    { s: loaf, m: M.bread, r: 3.2 },
    ...[4.6, 8, 11.4].map((x) => ({ s: I(loaf, cut(x)), sh: loaf, m: M.wheat, r: 3.2, tone: 1.2, lc: M.bread, li: 1 })),
    { s: I(loaf, B(0, 12.4, 16, 16)), sh: loaf, m: M.bread, r: 3.2, tone: -0.6, line: false },
  ];
};

// land: wheat sheaf
CAT.land = () => {
  const parts = [];
  const stalks = [[8, 15, 8, 4.2], [7.4, 15, 3.2, 5.4], [8.6, 15, 12.8, 5.4]];
  for (const [x0, y0, x1, y1] of stalks) parts.push({ s: S(x0, y0, x1, y1, 0.42), m: M.wheat, r: 0.5, tone: -0.8, w: 2 });
  const heads = [[8, 1.0, 8, 6.2], [3.0, 2.4, 4.6, 7.6], [13, 2.4, 11.4, 7.6]];
  for (const [ax, ay, bx, by] of heads) {
    const ang = Math.atan2(by - ay, bx - ax);
    for (let i = 0; i < 4; i++) {
      const t = i / 3, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      for (const sd of [-1, 1]) {
        const ox = Math.cos(ang + PI / 2) * 0.85 * sd, oy = Math.sin(ang + PI / 2) * 0.85 * sd;
        parts.push({ s: E(x + ox, y + oy + 0.4, 0.85, 1.25, ang - PI / 2 + sd * 0.5), m: M.wheat, r: 1, group: 1 });
      }
    }
    parts.push({ s: E(ax, ay - 0.1, 0.7, 1.1, ang - PI / 2), m: M.wheat, r: 0.8, group: 1, tone: 0.4 });
  }
  parts.push({ s: B(5.2, 10.5, 10.8, 12.3, 0.6), m: M.red, r: 0.8 });
  return parts;
};

// water: fish
CAT.water = () => {
  const body = E(7.2, 8.2, 5.9, 3.7);
  return [
    { s: Y([[11.4, 8.2], [15.2, 4.4], [14.2, 8.2], [15.2, 12.0]], 0.3), m: M.teal, r: 0.8, tone: -0.2 },
    { s: Y([[4.6, 5.2], [8.2, 3.0], [10, 5.2]], 0.3), m: M.teal, r: 0.6, tone: -0.4 },
    { s: body, m: M.teal, r: 3.2 },
    { s: I(body, B(0, 9.4, 16, 16)), sh: body, m: M.sky, r: 3.2, tone: 1, line: false },
    { s: SH(E(5.2, 8.2, 1.6, 2.8), 0.55), sh: body, m: M.teal, r: 3.2, tone: -1, line: false, only: "big" },
    { s: I(SH(E(5.2, 8.2, 1.6, 2.8), 0.6), SI(5.2, 0, 5.2, 16)), sh: body, m: M.teal, idx: 1, line: false, only: "small" },
    { s: C(3.4, 7.4, 0.95), m: M.porcelain, r: 0.6, tone: 1, line: false, only: "big" },
    { s: C(3.5, 7.4, 0.55), m: M.ink, idx: 0, line: false },
    { s: Y([[7, 9.4], [9.2, 9.2], [7.6, 11.2]], 0.1), m: M.teal, r: 0.4, tone: -0.4, only: "big" },
  ];
};

// care: heart with a bandage
CAT.care = () => {
  const ht = SD.heart(8, 8.6, 6.8);
  const band = RO(B(1, 6.5, 15, 9.9, 1.3), 8, 8.2, -0.62);
  const pad = I(band, RO(B(6.2, 5, 9.8, 12), 8, 8.2, -0.62));
  return [
    { s: ht, m: M.red, r: 3.6 },
    { s: I(band, SD.grow(ht, 0.9)), m: M.cream, r: 0.9, tone: 0.5, cast: true },
    { s: I(pad, SD.grow(ht, 0.9)), m: M.cream, r: 0.6, tone: -0.7, line: false },
    ...[[7.4, 7.6], [8.6, 8.8], [7.4, 9.2], [8.6, 7.2]].map(([x, y]) => ({ s: C(x, y, 0.35), m: M.cream, idx: 1, line: false, only: "big" })),
  ];
};

// teach: book with an apple
CAT.teach = () => {
  const apple = U(C(6.6, 6.6, 3.1), C(10, 6.6, 3.1), C(8.3, 7.6, 3.2));
  return [
    { s: B(1.2, 12.6, 14.8, 14.8, 0.7), m: M.emerald, r: 0.9 },
    { s: B(2.4, 10.4, 14.4, 13, 0.3), m: M.cream, r: 0.6, tone: 0.4 },
    ...[11.3, 12.2].map((y) => ({ s: B(3.4, y - 0.18, 14.2, y + 0.18), m: M.cream, idx: 2, line: false, only: "big" })),
    { s: B(1.2, 9.4, 14.8, 11, 0.7), m: M.emerald, r: 0.9, tone: 0.5 },
    { s: B(1.2, 9.4, 3.2, 14.8, 0.9), m: M.emerald, r: 1, tone: -0.2, line: false },
    { s: apple, m: M.red, r: 2.8, cast: true },
    { s: S(8.3, 4.2, 8.9, 1.6, 0.42), m: M.wood, r: 0.4, w: 2 },
    { s: E(10.8, 2.6, 1.8, 0.85, -0.45), m: M.leaf, r: 0.7, tone: 0.4 },
  ];
};

// stage: comedy + tragedy masks. Shield-shaped carved masks (broad brow, tapered chin), almond eye holes,
// tied with a ribbon: pale lacquered comedy in front, dark tragedy behind, so it never reads as a round smiley.
CAT.stage = () => {
  const mask = (cx, cy, rx, ry) => U(
    E(cx, cy - ry * 0.28, rx, ry * 0.62),
    Y([[cx - rx * 0.96, cy - ry * 0.3], [cx + rx * 0.96, cy - ry * 0.3], [cx + rx * 0.42, cy + ry * 0.86], [cx, cy + ry], [cx - rx * 0.42, cy + ry * 0.86]], 0.6),
  );
  const bx = 11.3, by = 5.2, fx = 5.6, fy = 9.9;
  const bk = (f) => RO(f, bx, by, 0.34), fr = (f) => RO(f, fx, fy, -0.2);
  return [
    // ribbon tails behind both masks
    { s: S(0.9, 15.0, 2.8, 11.4, 0.6), m: M.red, r: 0.5, tone: 0.1 },
    { s: S(15.3, 0.9, 14.8, 4.6, 0.6), m: M.red, r: 0.5, tone: 0.1 },
    // tragedy (back): downturned almond eyes, open frown
    { s: bk(mask(bx, by, 4.1, 4.7)), m: M.violet, r: 2.4, tone: 0.1 },
    { s: bk(U(E(bx - 1.6, by - 1.3, 1.15, 0.6, 0.55), E(bx + 1.6, by - 1.3, 1.15, 0.6, -0.55))), m: M.ink, idx: 0, line: false },
    { s: bk(SU(E(bx + 0.2, by + 2.6, 1.7, 1.2), E(bx + 0.2, by + 1.7, 2.1, 1.1))), m: M.ink, idx: 0, line: false },
    // comedy (front): raised almond eyes, wide grin, gilded brow
    { s: fr(mask(fx, fy, 4.7, 5.4)), m: M.cream, r: 2.6, tone: 0.2, cast: true },
    { s: fr(SU(E(fx, fy - 3.1, 4.2, 1.5), E(fx, fy - 2.2, 4.4, 1.4))), m: M.gold, r: 0.6, tone: 0.2, line: false, only: "big" },
    { s: fr(U(E(fx - 1.9, fy - 1.3, 1.3, 0.68, -0.45), E(fx + 1.9, fy - 1.3, 1.3, 0.68, 0.45))), m: M.ink, idx: 0, line: false },
    { s: fr(SU(E(fx, fy + 1.7, 2.6, 1.8), E(fx, fy + 0.6, 2.9, 1.4))), m: M.ink, idx: 0, line: false },
    { s: fr(U(C(fx - 3.1, fy + 1.0, 0.65), C(fx + 3.1, fy + 1.0, 0.65))), m: M.pink, r: 0.5, tone: 0.3, line: false, only: "big" },
  ];
};

// art: painter's palette with a brush
CAT.art = () => {
  const pal = SU(U(E(7.2, 9.2, 6.6, 5.2, -0.15), E(4, 11.4, 3, 2.6)), C(4.6, 11.0, 1.25), E(13.2, 12.4, 2.2, 1.7));
  return [
    { s: pal, m: M.woodL, r: 2.2, tone: 0.3 },
    { s: C(5.2, 6.8, 1.35), m: M.red, r: 1, tone: 0.4 },
    { s: C(8.6, 5.6, 1.35), m: M.gold, r: 1, tone: 0.4 },
    { s: C(11.6, 7.2, 1.35), m: M.sky, r: 1, tone: 0.4 },
    { s: C(8.0, 9.6, 1.25), m: M.leaf, r: 1, tone: 0.4 },
    { s: S(15.2, 0.8, 10.2, 6.8, 0.95, 0.75), m: M.red, r: 0.9, tone: -0.2 },
    { s: S(10.4, 6.6, 9.0, 8.2, 1.0), m: M.steel, r: 0.8, tone: 0.3 },
    { s: S(9.0, 8.2, 6.6, 11.6, 1.25, 0.2), m: M.sky, r: 1, tone: 0.2 },
  ];
};

// spirit: candle on a dish
CAT.spirit = () => {
  const wax = U(B(5.4, 5.6, 10.6, 13, 0.6), S(9.4, 5.8, 9.4, 8.6, 0.65), S(6.4, 5.8, 6.4, 7.2, 0.5));
  const flame = U(C(8, 3.4, 1.45), Y([[6.6, 3.4], [9.4, 3.4], [8.3, 0.2]], 0.1));
  return [
    { s: E(8, 13.2, 6.6, 1.9), m: M.gold, r: 1.4 },
    { s: wax, m: M.wax, r: 2.2, glow: [8, 5.8, 3, 0.4] },
    { s: S(8, 5.8, 8, 4.5, 0.32), m: M.ink, idx: 1, line: false, w: 2 },
    { s: flame, m: M.flame, r: 1.4, tone: 0.6, lc: M.flame, li: 1 },
    { s: E(8, 3.7, 0.55, 0.9), m: M.flame, idx: 5, line: false, only: "big" },
  ];
};

// guard: shield with a flame
CAT.guard = () => {
  const sh = U(B(1.8, 1.6, 14.2, 7.6, 1), Y([[1.8, 7], [14.2, 7], [13, 10.8], [8, 15], [3, 10.8]], 0.4));
  const field = SD.grow(sh, -1.35);
  const fl = U(C(8, 9.7, 2.5), Y([[5.6, 9.4], [10.4, 9.4], [9, 3.6], [8.2, 5.6], [7.0, 4.4]], 0.2));
  return [
    { s: sh, m: M.gold, r: 1.2 },
    { s: field, m: M.blue, r: 2.6, tone: -0.2, lc: M.gold, li: 1 },
    { s: fl, m: M.flame, r: 1.6, tone: 0.6 },
  ];
};

// repair: wrench
CAT.repair = () => {
  const head = SU(C(11.2, 4.8, 3.6), RO(B(10.0, -1, 12.4, 4.8), 11.2, 4.8, PI / 4));
  const w = SU(U(S(2.8, 13.2, 10.2, 5.8, 1.35), head), C(3.4, 12.6, 0.7));
  return [
    { s: w, m: M.steel, r: 1.3 },
    { s: I(S(4.6, 11.4, 9, 7, 0.4), w), m: M.steel, idx: 2, line: false, only: "big" },
  ];
};

// beast: paw print
CAT.beast = () => [
  { s: U(E(8, 11.4, 4, 3.1), E(8, 9.8, 2.7, 2.2)), m: M.wood, r: 3, tone: 0.4 },
  { s: E(2.8, 7.4, 1.6, 2.1, -0.45), m: M.wood, r: 1.6, tone: 0.4 },
  { s: E(6, 4.0, 1.7, 2.3, -0.15), m: M.wood, r: 1.6, tone: 0.4 },
  { s: E(10, 4.0, 1.7, 2.3, 0.15), m: M.wood, r: 1.6, tone: 0.4 },
  { s: E(13.2, 7.4, 1.6, 2.1, 0.45), m: M.wood, r: 1.6, tone: 0.4 },
];

// wild: mountains with snow
CAT.wild = () => {
  const back = Y([[6.2, 14.6], [11.2, 4.2], [15.6, 14.6]], 0.1);
  const front = Y([[0.4, 14.6], [6.4, 1.6], [12.8, 14.6]], 0.1);
  const snowB = Y([[11.2, 3], [8.6, 8.6], [10, 7.8], [11, 9], [12.2, 7.6], [13.2, 8.4]]);
  const snowF = Y([[6.4, 0.4], [3.0, 7.8], [4.4, 7], [5.6, 8.6], [6.8, 7.2], [8.2, 8.8], [9.6, 7.6], [10.4, 8.2]]);
  const ridgeB = SI(11.2, 4.2, 12, 14.6), ridgeF = SI(6.4, 1.6, 7.6, 14.6);
  return [
    { s: back, m: M.stone, r: 0.7, tone: -0.2, group: 1 },
    { s: I(back, ridgeB), m: M.stone, r: 0.7, tone: -1.3, group: 1 },
    { s: I(back, snowB), m: M.snow, r: 0.7, tone: 0.3, group: 1 },
    { s: I(back, snowB, ridgeB), m: M.snow, r: 0.7, tone: -0.9, group: 1 },
    { s: front, m: M.stone, r: 0.7, tone: 0.3, group: 2 },
    { s: I(front, ridgeF), m: M.stone, r: 0.7, tone: -1, group: 2 },
    { s: I(front, snowF), m: M.snow, r: 0.7, tone: 0.6, group: 2 },
    { s: I(front, snowF, ridgeF), m: M.snow, r: 0.7, tone: -0.7, group: 2 },
  ];
};

// moment: hands cradling a heart
CAT.moment = () => [
  { s: SD.heart(8, 5.4, 4.6), m: M.pink, r: 2.6 },
  { s: U(E(4.6, 11.4, 4.4, 2.3, 0.5), E(1.9, 9.2, 0.9, 1.8, -0.3)), m: M.skin, r: 1.8, cast: true },
  { s: U(E(11.4, 11.4, 4.4, 2.3, -0.5), E(14.1, 9.2, 0.9, 1.8, 0.3)), m: M.skin, r: 1.8, cast: true, tone: -0.2 },
  { s: S(4.6, 12.6, 6.8, 11.4, 0.22), m: M.skin, idx: 2, line: false, only: "big" },
  { s: S(11.4, 12.6, 9.2, 11.4, 0.22), m: M.skin, idx: 2, line: false, only: "big" },
];

// body: runner in stride
CAT.body = () => [
  { s: PA([[7.1, 9.3], [4.6, 11.6], [1.8, 12.4]], 0.95), m: M.blue, r: 0.8, tone: -0.7 },
  { s: E(1.6, 12.8, 1.2, 0.8, 0.2), m: M.red, r: 0.6, tone: -0.4 },
  { s: PA([[8.6, 5.8], [6, 7], [4.6, 9]], 0.78), m: M.skin, r: 0.7, tone: -0.6 },
  { s: S(9.3, 5, 7.3, 9.2, 1.6, 1.4), m: M.orange, r: 1.4 },
  { s: PA([[7.6, 9.4], [10.6, 11.2], [9.8, 14]], 0.95), m: M.blue, r: 0.8 },
  { s: E(10.8, 14.4, 1.4, 0.8), m: M.red, r: 0.6 },
  { s: PA([[9.2, 5.8], [11.8, 7.4], [13.6, 5.6]], 0.78), m: M.skin, r: 0.7 },
  { s: C(10.6, 2.6, 2), m: M.skin, r: 1.6 },
  { s: I(C(10.6, 2.6, 2), Y([[8, 0], [13, 0], [13, 2], [11, 1.6], [8.4, 3.6]])), m: M.wood, r: 1, tone: 0.3, line: false },
  { s: S(0.8, 4.6, 3.8, 4.6, 0.3), m: M.porcelain, idx: 3, ol: true, w: 2, only: "big" },
  { s: S(1.6, 7.0, 3.6, 7.0, 0.3), m: M.porcelain, idx: 3, ol: true, w: 2, only: "big" },
];

// heritage: round paper lantern
CAT.heritage = () => {
  const body = E(8, 8.4, 6.2, 5.4);
  const rib = (rx) => I(SH(E(8, 8.4, rx, 5.4), 0.4), body);
  return [
    { s: S(8, 0, 8, 2, 0.3), m: M.ink, idx: 2, line: false, w: 2 },
    { s: body, m: M.red, r: 4.6, glow: [7.4, 8, 5, 0.55] },
    { s: rib(3.4), sh: body, m: M.red, r: 4.6, tone: -0.9, line: false, glow: [7.4, 8, 5, 0.4] },
    { s: I(S(8, 2, 8, 15, 0.22), body), sh: body, m: M.red, r: 4.6, tone: -0.9, line: false, glow: [7.4, 8, 5, 0.4], only: "big" },
    { s: B(5.6, 1.6, 10.4, 3.6, 0.5), m: M.gold, r: 0.8 },
    { s: B(5.6, 13.2, 10.4, 15, 0.5), m: M.gold, r: 0.8 },
    { s: S(8, 15, 8, 16, 0.4), m: M.gold, r: 0.4, only: "big" },
  ];
};

// play: kite with tail and bows
CAT.play = () => {
  const k = Y([[10.2, 0.6], [15, 5.4], [10.2, 11.4], [5.4, 5.4]], 0.2);
  const v = SI(10.2, 0, 10.2, 16), h = SI(16, 5.4, 0, 5.4);
  const bow = (x, y) => Y([[x - 1.4, y - 1], [x + 1.4, y + 1], [x + 1.4, y - 1], [x - 1.4, y + 1]]);
  return [
    { s: PA([[10.2, 11.2], [8.8, 13], [6.4, 12.6], [4, 14], [1.2, 13.6]], 0.3), m: M.wood, idx: 2, ol: true, w: 3 },
    { s: bow(7.2, 12.8), m: M.sky, r: 0.5, tone: 0.4 },
    { s: bow(2.6, 13.8), m: M.sky, r: 0.5, tone: 0.4 },
    { s: k, m: M.gold, r: 0.9, group: 1 },
    { s: I(k, v, (x, y) => -h(x, y)), m: M.red, r: 0.9, group: 1 },
    { s: I(k, (x, y) => -v(x, y), h), m: M.red, r: 0.9, group: 1, tone: -0.4 },
    { s: I(k, U(S(10.2, 0.6, 10.2, 11.4, 0.24), S(5.4, 5.4, 15, 5.4, 0.24))), m: M.wood, idx: 2, line: false, w: 2, only: "big" },
  ];
};

// field: magnifier crossed with a trowel
CAT.field = () => [
  { s: Y([[15.2, 0.8], [14.4, 5.8], [11.4, 7.0], [9.4, 4.8], [10.6, 1.8]], 0.2), m: M.steel, r: 0.9 },
  { s: S(10.2, 6, 7.8, 8.4, 0.45), m: M.steel, r: 0.4, tone: -0.4 },
  { s: S(7.8, 8.4, 2.4, 13.8, 1.1), m: M.wood, r: 1 },
  { s: S(9.2, 9.2, 14.4, 14.4, 1.25), m: M.red, r: 1.1, tone: -0.2 },
  { s: S(8.4, 8.4, 9.8, 9.8, 1.35), m: M.gold, r: 0.8 },
  { s: SH(C(6, 6, 4.2), 1.5), m: M.gold, r: 0.8 },
  { s: C(6, 6, 3.5), m: M.glass, r: 3.4, tone: -0.5, lc: M.gold, li: 1 },
  { s: S(4.2, 4.0, 5.2, 3.3, 0.4), m: M.glass, idx: 5, line: false, w: 2 },
];

// service: teacup on a saucer with steam
CAT.service = () => {
  const cup = I(B(2.2, 6.4, 12.8, 13.6), E(7.5, 6.4, 5.4, 7.2));
  return [
    { s: E(7.8, 13.6, 7, 1.8), m: M.porcelain, r: 1.2, tone: -0.2 },
    { s: I(SH(C(12.6, 9.4, 2), 1), B(12, 0, 16, 16)), m: M.porcelain, r: 0.6 },
    { s: cup, m: M.porcelain, r: 2.6 },
    { s: I(cup, B(0, 9.4, 16, 10.6)), sh: cup, m: M.teal, r: 2.6, tone: 0.5, line: false },
    { s: E(7.5, 6.6, 5.1, 1.2), m: M.porcelain, r: 0.5, tone: -1.2, line: false },
    { s: E(7.5, 6.9, 4.2, 0.75), m: M.wood, idx: 2, line: false },
    { s: PA([[6, 4.6], [5.2, 3.2], [6.2, 2], [5.6, 0.6]], 0.42), m: M.porcelain, idx: 4, lc: M.stone, li: 1, w: 2 },
    { s: PA([[9.2, 4.6], [8.4, 3.2], [9.4, 2], [8.8, 0.6]], 0.42), m: M.porcelain, idx: 4, lc: M.stone, li: 1, w: 2, only: "big" },
  ];
};

// sound: lute
CAT.sound = () => {
  const body = U(E(5.8, 10.2, 5.3, 4.5, -PI / 4), E(7.6, 8.4, 3.2, 2.6, -PI / 4));
  return [
    { s: S(8.2, 7.8, 13.2, 2.8, 0.85), m: M.wood, r: 0.8 },
    { s: S(13.2, 2.8, 15.2, 3.6, 0.75), m: M.wood, r: 0.6, tone: -0.4 },
    { s: body, m: M.woodL, r: 4.2 },
    { s: C(6.6, 9.4, 1.35), m: M.wood, idx: 0, line: false },
    { s: SH(C(6.6, 9.4, 1.9), 0.4), m: M.gold, idx: 3, line: false, only: "big" },
    { s: RO(B(3, 12.2, 5.6, 13.1, 0.3), 4.3, 12.6, -PI / 4), m: M.wood, r: 0.5 },
    { s: U(S(4.1, 12.9, 13.4, 3.6, 0.15), S(3.7, 12.5, 13, 3.2, 0.15)), m: M.cream, idx: 5, line: false, w: 3, only: "big" },
    { s: S(3.9, 12.7, 13.2, 3.4, 0.2), m: M.cream, idx: 5, line: false, w: 3, only: "small" },
  ];
};

const CAT_IDS = ["earth", "fire", "wood", "fiber", "clay", "food", "land", "water", "care", "teach", "stage", "art", "spirit", "guard", "repair", "beast", "wild", "moment", "body", "heritage", "play", "field", "service", "sound"];

module.exports = { CAT, CAT_IDS, catIcon: (id, size) => renderIcon(size, CAT[id]()) };
