"use strict";
// Vertical faces: cliffs (tile in x and y), cliff tops with overhanging lips, waterfall (animated), dirt bank
const G = require("../gen_tiles.js");
const { P, S, T, NF, mod, C, TAU, pn, pfbm, pvor, fill, copy, at, wset, nudge, bandI, lit, addV, add } = G;
const { pebble, crack } = G.helpers;

// rock face: periodic blocks split by cracks, each block a tilted facet; light from top-left
function rockFace(ramp, o = {}) {
  const f = o.f ?? 2, fy = o.fy ?? 3, seed = o.seed ?? 701;
  const cell = (x, y) => pvor(x, y, f, seed, fy, o.jit ?? 0.7);
  const h = (x, y) => {
    const c = cell(x, y);
    const tx = (P.hash(c.cx, c.cy, seed + 4) - 0.5) * 0.5, ty = -0.35 - P.hash(c.cx, c.cy, seed + 5) * 0.3;
    return tx * (x - c.px) + ty * (y - c.py) * -1 + Math.min(c.edge, 2.2) * 0.9 + (o.strata ? Math.sin((y / T) * TAU * o.strata) * 0.3 : 0);
  };
  return fill((x, y) => {
    const c = cell(x, y);
    if (c.edge < (o.crack ?? 0.85)) return ramp[c.edge < 0.45 ? 0 : 1];
    const l = lit(h, x, y, 1.3);
    let k = bandI((l - 0.3) * 1.5 + (c.r - 0.5) * 0.25, 2, o.hi ?? 4, x, y, 0.22);
    // snow / moss on up-facing block tops (just below the crack above)
    if (o.cap) {
      const above = cell(x, y - 2);
      if ((above.cx !== c.cx || above.cy !== c.cy) && pn(x, y, 4, seed + 7) > (o.capCut ?? 0.3)) return o.cap[mod(y + x, 8) === 0 ? 1 : 2] ?? o.cap[2];
    }
    return ramp[k];
  });
}
// layered earth / sandstone: horizontal strata with wobble, lit lips at the top of each layer
function strataFace(ramp, o) {
  const seed = o.seed;
  return fill((x, y) => {
    const w = y + (pn(x, 0, 2, seed, 1) - 0.5) * 2.4 + (pn(x, y, 4, seed + 1) - 0.5) * 0.8;
    const L = o.layers, ph = mod(w, T / L) / (T / L);
    const layer = mod(Math.floor(w / (T / L)), L);
    const base = o.tones[layer % o.tones.length];
    if (ph < 0.12) return ramp[P.clamp(base + 1, 0, 5)]; // lit ledge
    if (ph > 0.86) return ramp[P.clamp(base - 1, 0, 5)]; // shadow under the next ledge
    return ramp[base];
  });
}
// overhanging lip on the top rows (grass/snow/sand) with drips, casting a 1px shadow onto the face
function lip(face, faceRamp, lipRamp, seed, o = {}) {
  const b = copy(face);
  for (let x = 0; x < T; x++) {
    let d = (o.d ?? 3.5) + (pn(x, 0, 4, seed, 1) - 0.5) * 2.5;
    if (P.hash(mod(x, 16), 0, seed + 1) < (o.drip ?? 0.18)) d += 2 + P.hash(x, 1, seed) * 2;
    d = Math.round(d);
    for (let y = 0; y < d; y++) {
      const k = y === 0 ? 4 : y === d - 1 ? 1 : y === d - 2 ? 2 : 3;
      wset(b, x, y, lipRamp[o.tone ? o.tone(k) : k]);
    }
    if (d < T) nudge(b, x, d, faceRamp, -1);
    if (d + 1 < T && o.shadow2) nudge(b, x, d + 1, faceRamp, -1);
  }
  if (o.tufts) for (const [x, y] of o.tufts) wset(b, x, y, lipRamp[5]);
  return b;
}

// ---- rock cliff
const rock = [701, 702, 703].map(() => rockFace(S.rock, { seed: 701, f: 2, fy: 2, hi: 5, jit: 0.9 }));
// variants differ only inside (crack / pebble / moss spot), edges stay shared
crack(rock[1], [[5, 4], [6, 7], [8, 9]], S.rock[1], S.rock);
for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) if (Math.hypot(x - 8, y - 8) + pn(x, y, 4, 9) * 2 < 2.6 && (at(rock[2], x, y) !== C(S.rock[0]) && at(rock[2], x, y) !== C(S.rock[1]))) wset(rock[2], x, y, S.moss[(x + y) < 15 ? 3 : 2]);
addV("cliff_rock", rock);
add("cliff_rock_top", lip(rock[0], S.rock, S.grass, 711, { tufts: [[3, 0], [11, 0]] }));
add("cliff_rock_top_1", lip(rock[1], S.rock, S.grass, 711, { tufts: [[7, 0]] }));

// ---- earth cliff (strata + pebbles + roots)
const earthBase = strataFace(S.pathDirt, { seed: 721, layers: 3, tones: [2, 3, 2] });
const earth = [copy(earthBase), copy(earthBase), copy(earthBase)];
pebble(earth[0], 6, 7, 2, S.pathDirt, S.rock);
pebble(earth[1], 10, 4, 3, S.pathDirt, S.rock);
pebble(earth[1], 4, 11, 1, S.pathDirt, S.rock);
crack(earth[2], [[4, 3], [5, 6], [4, 9]], S.wood[2], S.pathDirt); // root
crack(earth[2], [[5, 6], [8, 8]], S.wood[2], S.pathDirt);
addV("cliff_earth", earth);
add("cliff_earth_top", lip(earth[0], S.pathDirt, S.grass, 731, { tufts: [[5, 0], [12, 0]] }));

// ---- sandstone: warm horizontal bands
const ssBase = strataFace(S.sandstone, { seed: 741, layers: 4, tones: [3, 2, 3, 4] });
const ss = [copy(ssBase), copy(ssBase), copy(ssBase)];
crack(ss[1], [[7, 3], [7, 6], [8, 8]], S.sandstone[1], S.sandstone);
for (const [x, y] of [[5, 9], [10, 6]]) {
  wset(ss[2], x, y, S.sandstone[1]);
  wset(ss[2], x + 1, y, S.sandstone[1]);
  wset(ss[2], x, y - 1, S.sandstone[0]);
}
addV("cliff_sandstone", ss);
add("cliff_sandstone_top", lip(ss[0], S.sandstone, S.savanna, 751, { d: 3, drip: 0.1 }));

// ---- snow cliff: cool slate rock with snow on the ledges
const snowRock = [0, 1, 2].map(() => rockFace(S.slate, { seed: 761, cap: S.snow, capCut: 0.25 }));
crack(snowRock[1], [[9, 4], [8, 7], [9, 10]], S.slate[1], S.slate);
pebble(snowRock[2], 6, 8, 1, S.slate, S.ice);
addV("cliff_snow", snowRock);
add("cliff_snow_top", lip(snowRock[0], S.slate, S.snow, 771, { d: 4, drip: 0.22, tone: (k) => (k === 1 ? 2 : k === 2 ? 3 : k === 3 ? 4 : 5) }));

// ---- dirt bank (lower, softer earth face with roots and a grass lip)
const bankBase = strataFace(S.dirt, { seed: 781, layers: 2, tones: [3, 2] });
const bank = [copy(bankBase), copy(bankBase), copy(bankBase)];
crack(bank[1], [[6, 5], [7, 8], [6, 11]], S.wood[2], S.dirt);
crack(bank[1], [[7, 8], [9, 9]], S.wood[2], S.dirt);
pebble(bank[2], 8, 7, 2, S.dirt, S.rock);
addV("dirt_bank", bank);
add("dirt_bank_top", lip(bank[0], S.dirt, S.grass, 791, { d: 4, drip: 0.25 }));

// ---------------------------------------------------------------- waterfall (8 frames, falls 16px per loop = 2px/frame)
const WF = [S.deepWater[2], S.water[2], S.water[3], S.water[4], S.water[5], P.col([236, 252, 250])];
function fallVal(x, y, f) {
  const yy = y - f * 2; // exact 16px per loop -> seamless
  const col = pn(x, 0, 8, 801, 1); // per-column streaks, 2px wide
  return 0.5 * col + 0.35 * pn(x, yy, 8, 802, 1) + 0.15 * pn(x, yy, 8, 803, 2);
}
function waterfall(kind) {
  const frames = [];
  for (let f = 0; f < NF; f++) {
    const b = fill((x, y) => {
      let v = fallVal(x, y, f);
      if (kind === "top") {
        // curved lip at the crest: bright rounded edge, transparent above
        const top = 2 + (pn(x, 0, 2, 811, 1) - 0.5) * 1.5;
        if (y < top) return null;
        if (y < top + 1.5) return WF[5];
        if (y < top + 3) return WF[4];
        v += 0.15 * (1 - (y - top) / 10);
      }
      let k = bandI((v - 0.5) * 2.6 + 0.5, 1, 5, x, y, 0.15);
      if (kind === "bottom") {
        // churning foam rising at the base (slow: 1px/frame up)
        const foam = (15 - y) / 8 + (pn(x, y + f * 2, 4, 821, 2) - 0.5) * 0.8;
        if (foam < 0.75) k = foam < 0.45 ? 5 : 4;
      }
      return WF[k];
    });
    frames.push(b);
  }
  return frames;
}
add("waterfall", waterfall("mid"), 8);
add("waterfall_top", waterfall("top"), 8);
add("waterfall_bottom", waterfall("bottom"), 8);
