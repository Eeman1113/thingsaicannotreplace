"use strict";
// Ground top faces + blend-edge sets
const G = require("../gen_tiles.js");
const { P, S, T, mod, C, pn, pfbm, pvor, fill, copy, at, wset, nudge, stamp, bandI, lit, rnd, add, addV } = G;

// ---------------------------------------------------------------- shared stamps
// grass blade clusters: L = one step lighter, H = two lighter, D = one darker
const TUFTS = [
  ["D.D", "D.D"],
  ["L..L", "DL.D", ".D.."],
  ["D...D", ".D.D."],
  ["L.L.", "D.DL", "D..D"],
];
const TMAP = { H: 2, L: 1, D: -1, K: -2 };
const tuft = (b, x, y, k, ramp) => stamp(b, x, y, TUFTS[k % TUFTS.length], TMAP, ramp);

const FL = {
  white: [[255, 252, 236], [214, 218, 226]],
  yellow: [[255, 222, 84], [222, 160, 40]],
  red: [[236, 74, 70], [176, 40, 58]],
  pink: [[250, 160, 196], [212, 104, 156]],
  blue: [[120, 168, 250], [80, 104, 210]],
  purple: [[190, 130, 236], [130, 82, 190]],
};
const CENTER = { white: [250, 200, 60], yellow: [196, 110, 30], red: [255, 220, 120], pink: [255, 236, 150], blue: [255, 246, 200], purple: [255, 230, 130] };
// a small 5-petal flower, lit from top-left, with a 1px cast shadow bottom-right
function flower(b, x, y, kind, ramp) {
  const [lt, dk] = FL[kind];
  nudge(b, x + 1, y + 2, ramp, -2);
  nudge(b, x + 2, y + 1, ramp, -1);
  nudge(b, x + 2, y + 2, ramp, -1);
  wset(b, x, y - 1, lt);
  wset(b, x - 1, y, lt);
  wset(b, x + 1, y, dk);
  wset(b, x, y + 1, dk);
  wset(b, x, y, CENTER[kind]);
}
function tinyFlower(b, x, y, kind, ramp) {
  const [lt, dk] = FL[kind];
  nudge(b, x + 1, y + 1, ramp, -1);
  wset(b, x, y, lt);
  wset(b, x + 1, y, dk);
}
// pebble: a small lit stone with cast shadow, colors from a stone ramp
function pebble(b, x, y, sz, ramp, rock = S.rock, tone = 0) {
  const r = (i) => rock[P.clamp(i + tone, 0, rock.length - 1)];
  if (sz === 1) {
    nudge(b, x + 1, y + 1, ramp, -1);
    wset(b, x, y, r(4));
    return;
  }
  if (sz === 2) {
    nudge(b, x + 1, y + 2, ramp, -1);
    nudge(b, x + 2, y + 1, ramp, -1);
    nudge(b, x + 2, y + 2, ramp, -1);
    wset(b, x, y, r(5));
    wset(b, x + 1, y, r(4));
    wset(b, x, y + 1, r(3));
    wset(b, x + 1, y + 1, r(2));
    return;
  }
  // 3 wide
  for (const [i, j] of [[1, 2], [2, 2], [3, 1], [3, 2], [2, 3], [1, 3]]) nudge(b, x + i, y + j, ramp, -1);
  wset(b, x + 1, y - 0, r(5));
  wset(b, x, y + 1, r(4));
  wset(b, x + 1, y + 1, r(4));
  wset(b, x + 2, y + 1, r(3));
  wset(b, x + 1, y + 2, r(2));
  wset(b, x, y + 2, r(3));
  wset(b, x + 2, y, r(4));
}
// a 1px pixel-perfect crack line in one fixed colour
function crack(b, pts, col, ramp) {
  for (let k = 0; k < pts.length - 1; k++) {
    let [x0, y0] = pts[k];
    const [x1, y1] = pts[k + 1], dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (;;) {
      if (typeof col === "number" && col < 16) nudge(b, x0, y0, ramp, col);
      else wset(b, x0, y0, col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy && e2 < dx) {
        // diagonal step: corner-to-corner
        err += -dy + dx;
        x0 += sx;
        y0 += sy;
      } else if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      } else {
        err += dx;
        y0 += sy;
      }
    }
  }
}
G.helpers = { tuft, flower, tinyFlower, pebble, crack, FL };

// soft two/three band base from periodic fbm
// window: 0 on the tile border, 1 from 4px inside. Variants change only the interior.
const WIN = (x, y) => {
  const d = Math.min(x, y, 15 - x, 15 - y);
  return G.sstep(P.clamp((d - 0.5) / 3.5));
};
G.WIN = WIN;
// soft organic blobs fully inside the 2px margin (variant-specific). Returns field >0 inside a blob.
const blobs = (vs, opt = {}) => {
  const r = rnd(vs), n = opt.n ?? 1 + Math.floor(r() * 2), list = [];
  for (let i = 0; i < n; i++) {
    const rx = (opt.r0 ?? 1.8) + r() * (opt.r1 ?? 1.6), ry = rx * (0.6 + r() * 0.5);
    const m = 2.2;
    list.push({ cx: m + rx * 1.25 + r() * (16 - 2 * (m + rx * 1.25)), cy: m + ry * 1.25 + r() * (16 - 2 * (m + ry * 1.25)), rx, ry, s: vs * 7 + i });
  }
  return (x, y) => {
    let v = 0;
    for (const b of list) {
      const d = Math.hypot((x - b.cx) / b.rx, (y - b.cy) / b.ry) + (pn(x, y, 4, b.s) - 0.5) * 0.7;
      v = Math.max(v, 1.15 - d);
    }
    return v * WIN(x, y);
  };
};
G.blobs = blobs;
// field: near-flat shared value with darker blob patches (sign -1) or lighter ones (sign 1)
const vfield = (seed, vs, f = 2, sign = -1) => {
  const bl = vs == null ? () => 0 : blobs(vs);
  return (x, y) => 0.5 + (pfbm(x, y, f, 2, seed) - 0.5) * 0.1 + sign * P.clamp(bl(x, y) * 3) * 0.5;
};
G.vfield = vfield;
const base = (ramp, lo, hi, seed, f = 2, k = 2.2, off = 0.55, strip = 0.3, vs = null) => {
  const fn = vfield(seed, vs, f);
  return fill((x, y) => ramp[bandI((fn(x, y) - 0.5) * k + off, lo, hi, x, y, strip)]);
};

// place decorations inside the 2px margin so variants share their edge pixels
const IN = (r) => 2 + Math.floor(r() * 10);

// ---------------------------------------------------------------- grass
function grassSet(ramp, seed, opt = {}) {
  const mk = (v) => {
    const b = base(ramp, opt.lo ?? 2, opt.hi ?? 3, seed, 2, 2.4, opt.off ?? 0.75, 0.3, null);
    return b;
  };
  const out = [];
  const nv = opt.n ?? 5;
  for (let v = 0; v < nv; v++) {
    const b = mk(v), r = rnd(seed + v * 101);
    const kinds = opt.flowers || ["white", "yellow"];
    const TP = [
      [[6, 5, 1], [11, 11, 0], [3, 10, 2]],
      [[4, 4, 3], [11, 3, 1], [8, 10, 0]],
      [[3, 7, 1], [9, 12, 2]],
      [[6, 6, 0], [10, 10, 2], [2, 3, 1], [12, 6, 0]],
      [[3, 3, 3], [10, 5, 0], [5, 11, 1]],
    ][v % 5];
    TP.forEach(([x, y, k]) => tuft(b, x, y, k, ramp));
    if (opt.flowerVar !== false && v === 2) {
      flower(b, 11, 4, kinds[0], ramp);
      tinyFlower(b, 5, 3, kinds[1 % kinds.length], ramp);
    }
    if (opt.flowerVar !== false && v === 4) tinyFlower(b, 7, 8, kinds[0], ramp);
    out.push(b);
  }
  return out;
}
const GRASS = grassSet(S.grass, 11);
addV("grass", GRASS);

// meadow: warmer, lighter, many flowers
function meadowSet() {
  const ramp = S.meadow;
  const mk = (v) => {
    const b = base(ramp, 2, 3, 23, 2, 2.4, 0.78, 0.3, null);
    return b;
  };
  const kinds = [["yellow", "white", "pink"], ["red", "white", "yellow"], ["blue", "pink", "white"], ["purple", "yellow", "white"], ["white", "pink", "yellow"]];
  const spots = [
    [[4, 4], [10, 9], [5, 11], [11, 3]],
    [[6, 3], [3, 9], [11, 7], [8, 12]],
    [[3, 5], [9, 4], [7, 10], [12, 11]],
    [[5, 6], [11, 5], [3, 11], [9, 12]],
    [[8, 4], [4, 8], [11, 10], [3, 3]],
  ];
  return kinds.map((ks, v) => {
    const b = mk(v);
    spots[v].forEach(([x, y], i) => (i < 2 ? flower(b, x, y, ks[i], ramp) : i === 2 ? tinyFlower(b, x, y, ks[2], ramp) : tuft(b, x - 1, y - 1, i + v, ramp)));
    return b;
  });
}
addV("meadow", meadowSet());

// dark forest floor: deep green with leaf litter, twigs and moss
function forestSet() {
  const ramp = S.grassDeep;
  const b0 = base(ramp, 1, 2, 37, 2, 2.2, 0.5, 0.2);
  const mk = (v) => {
    const b = base(ramp, 1, 2, 37, 2, 2.2, 0.82, 0.2, v === 2 || v === 4 ? 370 + v : null);
    for (let i = 0; i < T * T; i++) if (b0.px[i] !== b0x.px[i]) b.px[i] = b0.px[i];
    return b;
  };
  const b0x = copy(b0);
  const leaf = (b, x, y, c1, c2, dir) => {
    wset(b, x, y, c1);
    wset(b, x + dir, y, c2);
    nudge(b, x + (dir > 0 ? 1 : 0), y + 1, ramp, -1);
  };
  const L = [S.leafWarm[3], S.leafWarm[2], S.wood[3], S.wood[2], S.clay[3], S.clay[2]];
  leaf(b0, 0, 3, L[0], L[1], 1);
  leaf(b0, 8, 14, L[2], L[3], 1);
  tuft(b0, 13, 9, 2, ramp);
  const out = [];
  for (let v = 0; v < 5; v++) {
    const b = mk(v), r = rnd(400 + v);
    for (let k = 0; k < 3; k++) {
      const i = Math.floor(r() * 3) * 2;
      leaf(b, IN(r), IN(r), L[i], L[i + 1], r() < 0.5 ? 1 : -1);
    }
    if (v === 1) crack(b, [[4, 9], [7, 8], [10, 9]], S.wood[2], ramp); // twig
    if (v === 2) for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) if (Math.hypot(x - 8, (y - 8) * 1.3) + (pn(x, y, 4, 77) - 0.5) * 3 < 2.4) wset(b, x, y, S.grassDeep[x + y < 15 ? 3 : 2]);
    if (v === 3) pebble(b, 7, 6, 2, ramp, S.stone, -1);
    if (v === 4) tuft(b, 5, 5, 1, ramp);
    out.push(b);
  }
  return out;
}
addV("forest_floor", forestSet());

// ---------------------------------------------------------------- earth / sand
function earthSet(name, ramp, lo, hi, seed, opt = {}) {
  const mk = (v) => {
    const b0 = base(ramp, lo, hi, seed, 2, 2.2, opt.off ?? 0.45, 0.3, v === 2 || v === 4 ? seed * 10 + v : null);
    if (opt.basePebbles) {
      pebble(b0, 14, 2, 2, ramp, opt.rock || S.rock);
      pebble(b0, 1, 12, 1, ramp, opt.rock || S.rock);
    }
    return b0;
  };
  const out = [];
  for (let v = 0; v < (opt.n ?? 5); v++) {
    const b = mk(v), r = rnd(seed * 3 + v);
    if (opt.deco) opt.deco(b, v, r);
    else {
      if (v === 4) pebble(b, 6, 7, 2, ramp, opt.rock || S.rock);
      if (v === 1) {
        pebble(b, 4, 4, 3, ramp, opt.rock || S.rock);
        pebble(b, 11, 10, 1, ramp, opt.rock || S.rock);
      }
      if (v === 2) crack(b, [[3, 6], [6, 8], [8, 7], [11, 10]], -1, ramp);
      if (v === 3) {
        pebble(b, 9, 4, 1, ramp, opt.rock || S.rock);
        pebble(b, 4, 10, 2, ramp, opt.rock || S.rock);
        pebble(b, 11, 11, 1, ramp, opt.rock || S.rock);
      }
      if (v === 4) for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 8, (y - 7) * 1.4) + (pn(x, y, 4, seed) - 0.5) * 3 < 3.2) nudge(b, x, y, ramp, -1);
    }
    out.push(b);
  }
  addV(name, out);
  return out;
}
const PATH = earthSet("path", S.pathDirt, 2, 3, 51, { off: 0.75 });
const SANDPATH = earthSet("sand_path", S.sand, 2, 3, 53, { off: 0.75 });

// beach sand: pale, soft wind ripples, shells
function rippleSand(ramp, lo, seed, amp = 1) {
  return fill((x, y) => {
    const w = y + Math.sin(((x + pn(x, y, 2, seed) * 6) / T) * Math.PI * 2) * 1.5 * amp + pn(x, y, 2, seed + 1) * 3;
    const ph = mod(w, 8) / 8; // 2 ripples per tile
    const gap = pn(x, y, 4, seed + 5) < 0.42; // ripples break up
    if (ph < 0.13 && !gap) return ramp[lo + 2]; // lit crest
    if (ph >= 0.13 && ph < 0.25 && !gap && pn(x, y, 4, seed + 6) < 0.45) return ramp[lo]; // short lee shadow
    return ramp[lo + 1];
  });
}
function beachSet() {
  const ramp = S.sand, b0 = rippleSand(ramp, 2, 61);
  const shell = (b, x, y, kind) => {
    const pal = kind ? [[250, 214, 200], [226, 150, 142]] : [[252, 248, 236], [196, 186, 178]];
    nudge(b, x + 1, y + 1, ramp, -1);
    wset(b, x, y, pal[0]);
    wset(b, x + 1, y, pal[1]);
    if (kind) wset(b, x, y + 1, pal[1]);
  };
  const out = [];
  for (let v = 0; v < 5; v++) {
    const b = copy(b0), r = rnd(610 + v);
    if (v === 1) shell(b, 5, 6, 0);
    if (v === 2) shell(b, 9, 9, 1);
    if (v === 3) pebble(b, 4, 10, 1, ramp, S.stone);
    if (v === 4) {
      shell(b, 10, 4, 0);
      pebble(b, 4, 9, 2, ramp, S.stone);
    }
    out.push(b);
  }
  return out;
}
const BEACH = beachSet();
addV("beach", BEACH);

// wet sand: darker, glossy sky glints, tiny crab holes
function wetSet() {
  const ramp = S.sand;
  const wetR = [P.col([128, 104, 90]), P.col([164, 136, 104]), P.col([184, 156, 116]), P.col([206, 196, 170]), P.col([226, 236, 230])];
  const b0 = fill((x, y) => wetR[bandI((pfbm(x, y, 2, 2, 71) - 0.5) * 0.5 + 0.88, 1, 2, x, y)]);
  // glossy streaks: thin reflections of sky running along the shore
  const out = [];
  for (let v = 0; v < 4; v++) {
    const b = copy(b0);
    const r = rnd(700 + v);
    for (let k = 0; k < (v % 2) + 1; k++) {
      const y = 3 + Math.floor(r() * 10), x0 = 2 + Math.floor(r() * 5), len = 3 + Math.floor(r() * 5);
      for (let x = x0; x < Math.min(14, x0 + len); x++) wset(b, x, y, x === x0 || x === x0 + len - 1 ? wetR[3] : wetR[4]);
    }
    if (v === 1) {
      wset(b, 9, 10, wetR[0]);
      wset(b, 10, 10, wetR[1]);
    }
    if (v === 3) {
      wset(b, 5, 11, wetR[0]);
      wset(b, 11, 5, wetR[0]);
    }
    out.push(b);
  }
  return out;
}
addV("wet_sand", wetSet());

// desert: warm orange dunes with long ripples
function desertSet() {
  const ramp = S.desert;
  const b0 = fill((x, y) => {
    const w = y + Math.sin((x / T) * Math.PI * 2 + pn(x, y, 1, 81) * 2) * 2 + pn(x, y, 2, 82) * 2;
    const ph = mod(w, 8) / 8;
    const gap = pn(x, y, 4, 83) < 0.38;
    if (ph < 0.14 && !gap) return ramp[4];
    if (ph < 0.3 && !gap && pn(x, y, 4, 84) < 0.5) return ramp[2];
    return ramp[3];
  });
  const out = [];
  for (let v = 0; v < 4; v++) {
    const b = copy(b0);
    if (v === 1) pebble(b, 6, 6, 2, ramp, S.sandstone);
    if (v === 2) pebble(b, 10, 9, 1, ramp, S.rock);
    if (v === 3) {
      // a dry twig
      crack(b, [[4, 10], [7, 9], [9, 10]], S.wood[2], ramp);
      wset(b, 7, 8, S.wood[3]);
    }
    out.push(b);
  }
  return out;
}
addV("desert", desertSet());

// savanna: dry yellow grass
function savannaSet() {
  const ramp = S.savanna;
  const out = grassSet(ramp, 91, { lo: 2, hi: 3, off: 0.72, flowerVar: false, n: 5 });
  // bare dry patch variant
  const b = out[3];
  pebble(b, 5, 9, 2, ramp, S.rock);
  pebble(out[4], 8, 7, 1, ramp, S.rock);
  return out;
}
addV("savanna", savannaSet());

// ---------------------------------------------------------------- cold
function snowSet() {
  const ramp = S.snow;
  const out = [];
  for (let v = 0; v < 5; v++) {
    const bl = v === 0 || v === 3 ? () => 0 : blobs(1000 + v * 3, { n: v === 4 ? 2 : 1, r0: 2.2, r1: 1.6 });
    const h = (x, y) => Math.sqrt(P.clamp(bl(x, y))) * 2.2;
    const b = fill((x, y) => ramp[bandI(0.5 + (lit(h, x, y, 1) - G.LIT_FLAT) * 1.6 + (pfbm(x, y, 2, 2, 101) - 0.5) * 0.25, 3, 5, x, y, 0.25) - 0]);
    const r = rnd(1000 + v);
    // a couple of glints (one step lighter, never pure grain)
    for (let k = 0; k < 2; k++) wset(b, IN(r), IN(r), ramp[5]);
    if (v === 1) {
      // small buried stone
      wset(b, 7, 7, S.stone[3]);
      wset(b, 8, 7, S.stone[2]);
      wset(b, 6, 6, ramp[5]);
      wset(b, 7, 6, ramp[5]);
      wset(b, 8, 6, ramp[4]);
      nudge(b, 8, 8, ramp, -1);
      nudge(b, 9, 8, ramp, -1);
    }
    if (v === 2) for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) if (Math.hypot(x - 8, (y - 8) * 1.5) + pn(x, y, 4, 103) * 2 < 3) nudge(b, x, y, ramp, x + y < 16 ? 1 : -1); // drift lump
    if (v === 3) {
      // twig poking out
      crack(b, [[5, 9], [8, 7]], S.wood[2], ramp);
      wset(b, 9, 7, S.wood[3]);
    }
    out.push(b);
  }
  return out;
}
const SNOW = snowSet();
addV("snow", SNOW);

function iceSet() {
  const ramp = S.ice;
  const b0 = fill((x, y) => {
    const v = pfbm(x, y, 1, 2, 111);
    return ramp[bandI((v - 0.5) * 1.2 + 0.7, 2, 3, x, y)];
  });
  const out = [];
  const glare = (b, x0, y0, n) => {
    for (let k = 0; k < n; k++) {
      wset(b, x0 + k, y0 - k, ramp[5]);
      if (k > 0 && k < n - 1) wset(b, x0 + k + 1, y0 - k, ramp[4]);
    }
  };
  for (let v = 0; v < 4; v++) {
    const b = copy(b0);
    if (v !== 1) glare(b, 3 + v, 11 - (v & 1), 5 + v);
    if (v === 0) glare(b, 9, 12, 3);
    if (v === 1) crack(b, [[3, 5], [6, 7], [7, 11], [9, 12]], ramp[1], ramp);
    if (v === 2) {
      crack(b, [[10, 3], [9, 6], [12, 8]], ramp[1], ramp);
      crack(b, [[9, 6], [5, 8]], ramp[1], ramp);
    }
    if (v === 3) {
      // trapped bubbles
      for (const [x, y] of [[5, 9], [7, 10], [6, 12]]) {
        wset(b, x, y, ramp[5]);
        wset(b, x + 1, y + 1, ramp[2]);
      }
    }
    out.push(b);
  }
  return out;
}
addV("ice", iceSet());

// ---------------------------------------------------------------- farm, mud, clay
function farmSet(wet) {
  const ramp = wet ? S.mud : S.pathDirt;
  const sh = wet ? 1 : 0;
  // two ridges per tile: north-facing slope lit (light from the top-left), south slope shaded, dark furrow
  const ROW = [4, 3, 3, 2, 2, 1, 1, 4];
  const b0 = fill((x, y) => {
    const w = mod(y + (pn(x, 0, 2, 121, 1) > 0.7 ? 1 : 0), 8);
    return ramp[P.clamp(ROW[w] - 1 + sh + (wet ? 0 : 1) - 1, 0, 5)];
  });
  const out = [];
  for (let v = 0; v < 4; v++) {
    const b = copy(b0), r = rnd(1200 + v + (wet ? 50 : 0));
    if (wet) {
      // wet sheen lying in the furrows (dull sky reflection)
      for (let k = 0; k < 2; k++) {
        const x = 2 + Math.floor(r() * 9), y = 8 * Math.floor(r() * 2) + 5;
        for (let i = 0; i < 2 + (k & 1); i++) wset(b, x + i, y, i ? [104, 104, 112] : [128, 128, 134]);
      }
    } else {
      // soil clods on the ridges
      for (let k = 0; k < 1 + (v & 1); k++) {
        const x = 2 + Math.floor(r() * 11), y = 8 * Math.floor(r() * 2) + 1;
        wset(b, x, y, ramp[4]);
        nudge(b, x + 1, y + 1, ramp, -1);
      }
    }
    if (v === 3) {
      // sprout on a ridge
      wset(b, 8, 1, S.leaf[4]);
      wset(b, 7, 1, S.leaf[3]);
      wset(b, 9, 0, S.leaf[4]);
      wset(b, 8, 2, S.leaf[2]);
    }
    out.push(b);
  }
  return out;
}
const FARM = farmSet(false);
addV("farmland", FARM);
addV("farmland_wet", farmSet(true));

function mudSet() {
  const ramp = S.mud;
  const PUD = [[70, 74, 86], [96, 104, 116], [136, 146, 154]];
  const out = [];
  for (let v = 0; v < 4; v++) {
    const b = base(ramp, 2, 3, 131, 2, 2.4, 0.75, 0.3, v === 3 ? 1333 : null), r = rnd(1300 + v);
    if (v < 3) {
      // puddle: dull sky reflection, dark near rim (top-left), glint on the far side
      const cx = 6 + r() * 4, cy = 6 + r() * 4, rad = 2 + r() * 1.4;
      for (let y = 2; y < 14; y++)
        for (let x = 2; x < 14; x++) {
          const d = Math.hypot(x - cx, (y - cy) * 1.4) + (pn(x, y, 4, 132 + v) - 0.5) * 1.6;
          if (d < rad) wset(b, x, y, d > rad - 1 && x - cx + (y - cy) < 0 ? PUD[0] : PUD[1]);
          else if (d < rad + 1 && x - cx + (y - cy) > 1) nudge(b, x, y, ramp, 1);
        }
      wset(b, Math.round(cx + 0.5), Math.round(cy), PUD[2]);
      wset(b, Math.round(cx + 1.5), Math.round(cy), PUD[2]);
    }
    if (v === 2) pebble(b, 3, 11, 1, ramp, S.rock);
    if (v === 3) crack(b, [[3, 9], [7, 8], [11, 9]], -1, ramp); // rut
    out.push(b);
  }
  return out;
}
addV("mud", mudSet());

function claySet() {
  const ramp = S.clay;
  const b0 = fill((x, y) => {
    const w = y + pn(x, y, 1, 141) * 4 + pn(x, y, 2, 142) * 1.5;
    const ph = mod(w, 8) / 8;
    return ramp[ph < 0.15 ? 4 : ph < 0.7 ? 3 : 2];
  });
  const out = [];
  for (let v = 0; v < 4; v++) {
    const b = copy(b0);
    if (v === 1) crack(b, [[3, 6], [7, 7], [9, 10], [12, 11]], ramp[1], ramp);
    if (v === 2) pebble(b, 7, 6, 2, ramp, S.rock);
    if (v === 3) {
      crack(b, [[5, 4], [6, 7], [5, 10]], ramp[1], ramp);
      crack(b, [[6, 7], [10, 8]], ramp[1], ramp);
    }
    out.push(b);
  }
  return out;
}
addV("clay", claySet());

// ---------------------------------------------------------------- built surfaces
// cobblestones: periodic voronoi pillows, lit top-left, mortar between
const COB_MORTAR = S.stone[1];
function cobbleSet(ramp = S.stone, opt = {}) {
  const f = opt.f ?? 3, seed = opt.seed ?? 151;
  const cell = (x, y) => pvor(x, y, f, seed, f, 0.7);
  const h = (x, y) => Math.sqrt(Math.min(cell(x, y).edge, 3));
  const mortar = opt.mortar ?? COB_MORTAR;
  const make = (v) =>
    fill((x, y) => {
      const c = cell(x, y);
      if (c.edge < 0.95) return mortar;
      const tone = c.r > 0.72 ? 1 : 0;
      const l = lit(h, x, y, 1.6);
      let k = bandI((l - 0.25) * 1.6, 2, 4, x, y, 0.2) + tone;
      if (opt.moss && opt.moss(x, y, c)) return S.moss[P.clamp(k - 1, 1, 5)];
      return ramp[P.clamp(k, 1, 5)];
    });
  return make;
}
function cobble() {
  const make = cobbleSet(S.stone);
  const b0 = make();
  const out = [b0];
  // variants: one darker worn stone, one with grass in joints, one with a pebble
  const b1 = copy(b0);
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if (at(b1, x, y) === C(COB_MORTAR) && pn(x, y, 4, 9) > 0.55) wset(b1, x, y, S.grass[2]);
  out.push(b1);
  const b2 = copy(b0);
  for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) if (at(b2, x, y) !== C(COB_MORTAR)) nudge(b2, x, y, S.stone, -1);
  out.push(b2);
  const b3 = copy(b0);
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if (at(b3, x, y) === C(COB_MORTAR) && pn(x, y, 4, 19) > 0.5) wset(b3, x, y, S.moss[3]);
  out.push(b3);
  return out;
}
const COBBLE = cobble();
addV("cobble", COBBLE);

// flagstone plaza: big rectangular slabs with bevels
function flagSet() {
  const ramp = S.stone;
  const slab = (x, y) => {
    const row = y < 8 ? 0 : 1, cuts = row ? [5, 13] : [0, 10];
    let id = 0, x0 = cuts[0];
    const xm = mod(x, 16);
    if (row === 0) {
      id = xm < 10 ? 0 : 1;
      x0 = id ? 10 : 0;
    } else {
      id = xm >= 5 && xm < 13 ? 2 : 3;
      x0 = id === 2 ? 5 : 13;
    }
    return { id, row, lx: mod(xm - x0, 16), ly: y - row * 8 };
  };
  const tones = [3, 4, 3, 4];
  const b0 = fill((x, y) => {
    const s = slab(x, y), w = s.id === 0 ? 10 : s.id === 1 ? 6 : s.id === 2 ? 8 : 8;
    if (s.lx === 0 || s.ly === 0) return ramp[1]; // joint (top/left of each slab)
    const t = tones[s.id] + (pfbm(x, y, 2, 2, 161 + s.id) > 0.62 ? -1 : 0);
    if (s.ly === 1 || s.lx === 1) return ramp[P.clamp(t + 1, 0, 5)]; // lit bevel
    if (s.ly === 7 || s.lx === w - 1) return ramp[P.clamp(t - 1, 0, 5)]; // shaded bevel
    return ramp[t];
  });
  const out = [b0];
  const b1 = copy(b0);
  crack(b1, [[3, 3], [5, 5], [6, 4]], ramp[2], ramp);
  out.push(b1);
  const b2 = copy(b0);
  crack(b2, [[7, 10], [9, 12], [11, 11]], ramp[2], ramp);
  out.push(b2);
  const b3 = copy(b0);
  for (let x = 2; x < 14; x++) if (at(b3, x, 8) === C(ramp[1]) && pn(x, 8, 4, 33) > 0.45) wset(b3, x, 8, S.grass[2 + (x % 3 === 0 ? 1 : 0)]);
  out.push(b3);
  return out;
}
addV("flagstone", flagSet());

// wooden planks (bridge / dock): boards 4px wide, staggered butt joints and nails
function plankSet(vertical) {
  const ramp = S.woodLight;
  const joints = [3, 11, 7, 14];
  const make = (knot) =>
    fill((X, Y) => {
      const x = vertical ? Y : X, y = vertical ? X : Y;
      const board = Math.floor(y / 4), ly = y % 4, j = joints[board];
      if (ly === 3) return S.wood[1]; // gap between boards
      if (x === j) return S.wood[2]; // butt joint
      let k = ly === 0 ? 4 : ly === 1 ? 3 : 3;
      if (ly === 2) k = 2;
      // grain: soft streaks along the board
      if (ly !== 0 && pn(x, board * 4, 4, 171 + board, 1) > 0.66) k -= 1;
      if ((x === mod(j + 2, 16) || x === mod(j - 2, 16)) && ly === 1) return S.wood[2]; // nail head (dark dot)
      if (knot && board === knot[0] && Math.abs(x - knot[1]) <= 1 && ly >= 1) return x === knot[1] ? S.wood[2] : ramp[2];
      return ramp[P.clamp(k, 0, 5)];
    });
  return [make(null), make([1, 7]), make([2, 4]), make([0, 9])];
}
addV("planks", plankSet(false));
addV("planks_v", plankSet(true));

// gravel: small packed pebbles
function gravelSet() {
  const ramp = S.rock;
  const make = (v) => {
    const b = fill(() => ramp[3]);
    // one 2px pebble per 4x4 cell, jittered; positions periodic so the tile wraps
    for (let cy = 0; cy < 4; cy++)
      for (let cx = 0; cx < 4; cx++) {
        const inner = cx > 0 && cx < 3 && cy > 0 && cy < 3, s = inner ? 1900 + v : 1900;
        const ox = Math.floor(P.hash(cx, cy, s) * 3), oy = Math.floor(P.hash(cx, cy, s + 1) * 3), t = P.hash(cx, cy, s + 2);
        pebble(b, cx * 4 + ox, cy * 4 + oy, t < 0.2 ? 1 : 2, ramp, t > 0.6 ? S.stone : S.rock, t > 0.8 ? -1 : 0);
      }
    return b;
  };
  const out = [make(0), make(1), make(2)];
  pebble(out[2], 6, 6, 3, S.rock, S.stone);
  return out;
}
addV("gravel", gravelSet());

function mossStoneSet() {
  const make = cobbleSet(S.stone, { f: 2, seed: 191, mortar: S.grassDeep[1], moss: (x, y, c) => pfbm(x, y, 2, 2, 192 + Math.floor(c.r * 3)) + (c.py - y) * 0.06 + (c.px - x) * 0.03 > 0.55 });
  const b0 = make();
  const out = [b0];
  const b1 = copy(b0);
  tuft(b1, 6, 6, 2, S.moss);
  out.push(b1);
  const b2 = copy(b0);
  tinyFlower(b2, 8, 5, "white", S.moss);
  out.push(b2);
  return out;
}
addV("moss_stone", mossStoneSet());

function swampSet() {
  const ramp = S.swamp;
  const out = [];
  for (let v = 0; v < 4; v++) {
    const bl = v === 1 || v === 3 ? blobs(2000 + v, { n: 2, r0: 1.4, r1: 1.2 }) : () => 0;
    const b = fill((x, y) => {
      const q = bl(x, y);
      if (q > 0.05) return S.moss[q > 0.4 && x + y < 16 + q * 4 ? 3 : 2]; // duckweed raft
      return ramp[bandI((pfbm(x, y, 1, 2, 202) - 0.5) * 0.5 + 0.85, 1, 2, x, y)];
    });
    if (v === 0) {
      for (const [x, y] of [[5, 6], [7, 5], [9, 7]]) {
        wset(b, x, y, S.savanna[3]);
        wset(b, x, y + 1, S.savanna[1]);
        wset(b, x + 1, y + 1, ramp[0]);
      }
      wset(b, 11, 10, ramp[4]);
    }
    if (v === 2) {
      // lily pad: round leaf with a narrow wedge notch, dark rim, cast shadow down-right
      const cx = 7.5, cy = 7.5;
      for (let y = 2; y < 14; y++)
        for (let x = 2; x < 14; x++) {
          const d = Math.hypot(x - cx, y - cy);
          const notch = x > cx && Math.abs(y - cy) <= (x - cx) * 0.28 + 0.2;
          const ds = Math.hypot(x - cx - 1, y - cy - 1);
          if (d < 3.9 && !notch) wset(b, x, y, d > 3.0 ? S.leaf[1] : x + y < 14 ? S.leaf[4] : S.leaf[3]);
          else if (ds < 3.9 && !notch) nudge(b, x, y, ramp, -1);
        }
      wset(b, 6, 6, S.leaf[5]);
      wset(b, 7, 6, S.leaf[5]);
    }
    out.push(b);
  }
  return out;
}
addV("swamp", swampSet());

// ---------------------------------------------------------------- blend edges
// mask bits: N=1 E=2 S=4 W=8. A set bit = that neighbour is a different material: the tile frays into
// transparency along that side. The fray line is periodic along the edge, so neighbours line up.
const SIDES = [
  { bit: 1, e: (x, y) => y, along: (x, y) => x },
  { bit: 2, e: (x, y) => 15 - x, along: (x, y) => y },
  { bit: 4, e: (x, y) => 15 - y, along: (x, y) => x },
  { bit: 8, e: (x, y) => x, along: (x, y) => y },
];
function edgeMask(m, depth, opt = {}) {
  // returns per pixel: null (outside) or {e, side} (inside, e = distance past fray line, side = nearest side)
  const R = opt.round ?? 4;
  const out = [];
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      let ok = true, best = 99, bs = -1;
      const es = [];
      SIDES.forEach((s, i) => {
        if (!(m & s.bit)) return es.push(99);
        const e = s.e(x, y) - depth(i, s.along(x, y));
        es.push(e);
        if (e < 0) ok = false;
        if (e < best) {
          best = e;
          bs = i;
        }
      });
      if (ok)
        for (let i = 0; i < 4; i++) {
          const a = es[i], b = es[(i + 1) % 4];
          if (a < R && b < R && Math.hypot(R - a, R - b) > R) ok = false;
          else if (a < R && b < R) {
            const d = R - Math.hypot(R - a, R - b);
            if (d < best) {
              best = d;
              bs = a < b ? i : (i + 1) % 4;
            }
          }
        }
      out.push(ok ? { e: best, side: bs } : null);
    }
  return out;
}
function edgeSet(name, src, opt) {
  const list = [];
  for (let m = 0; m < 16; m++) {
    const b = copy(src), M = edgeMask(m, opt.depth, opt);
    for (let i = 0; i < T * T; i++) {
      const x = i % T, y = (i / T) | 0, q = M[i];
      if (!q) {
        b.px[i] = 0;
        continue;
      }
      if (opt.rim && q.side >= 0) opt.rim(b, x, y, q.e, q.side);
    }
    if (opt.post) opt.post(b, m, M);
    list.push(b);
  }
  addV(name + "_edge", list);
}
const dep = (D, amp, f, seed, extra) => (side, a) => D + (pn(a, side * 5, f, seed + side, 1) - 0.5) * 2 * amp + (extra ? extra(side, a) : 0);

// grass: spiky blade tips along the fray, shaded underside on the far (S/E) sides
edgeSet("grass", GRASS[0], {
  depth: dep(3, 1.2, 4, 301, (side, a) => (P.hash(mod(a, 16), side, 302) < 0.3 ? -1.5 : P.hash(mod(a, 16), side, 303) < 0.3 ? 1 : 0)),
  round: 3,
  rim: (b, x, y, e, side) => {
    if (e < 1) nudge(b, x, y, S.grass, side === 0 || side === 3 ? 1 : -1);
    else if (e < 2 && (side === 1 || side === 2)) nudge(b, x, y, S.grass, -1);
  },
});
// path: worn soft edge with a darker lip
edgeSet("path", PATH[0], {
  depth: dep(2, 1, 2, 311),
  rim: (b, x, y, e, side) => {
    if (e < 1) nudge(b, x, y, S.pathDirt, -1);
  },
});
edgeSet("sand", BEACH[0], {
  depth: dep(3, 1.6, 2, 321),
  round: 5,
  rim: (b, x, y, e, side) => {
    if (e < 1) nudge(b, x, y, S.sand, side === 0 || side === 3 ? 1 : -1);
  },
});
edgeSet("snow", SNOW[0], {
  depth: dep(3, 1.3, 2, 331),
  round: 5,
  rim: (b, x, y, e, side) => {
    if (e < 1) wset(b, x, y, side === 0 || side === 3 ? S.snow[5] : S.snow[1]);
    else if (e < 2 && (side === 1 || side === 2)) wset(b, x, y, S.snow[2]);
  },
});
edgeSet("farmland", FARM[0], {
  depth: dep(2, 0.6, 2, 341),
  round: 2,
  rim: (b, x, y, e, side) => {
    if (e < 1) wset(b, x, y, side === 0 || side === 3 ? S.dirt[4] : S.dirt[1]);
  },
});
// cobble: whole stones in or out (decided by the stone's centre), so the edge is a row of stones
{
  const src = COBBLE[0], list = [];
  const mortar = C(COB_MORTAR);
  for (let m = 0; m < 16; m++) {
    const b = copy(src);
    for (let y = 0; y < T; y++)
      for (let x = 0; x < T; x++) {
        const c = pvor(x, y, 3, 151, 3, 0.7);
        let keep = true;
        SIDES.forEach((s) => {
          if (!(m & s.bit)) return;
          if (s.e(c.px, c.py) < 2.2 || s.e(x, y) < 0.5) keep = false;
        });
        if (!keep) {
          b.px[y * T + x] = 0;
          continue;
        }
        // mortar on the outer rim goes away so stones read as rounded
        if (b.px[y * T + x] === mortar) {
          let nearOut = false;
          SIDES.forEach((s) => {
            if (m & s.bit && s.e(x, y) < 4) nearOut = true;
          });
          if (nearOut) {
            const cc = pvor(x, y, 3, 151, 3, 0.7);
            let inside = 0;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const xx = x + dx, yy = y + dy;
              if (xx < 0 || yy < 0 || xx > 15 || yy > 15) continue;
              const n = pvor(xx, yy, 3, 151, 3, 0.7);
              let k = true;
              SIDES.forEach((s) => {
                if (m & s.bit && s.e(n.px, n.py) < 2.2) k = false;
              });
              if (k && at(src, xx, yy) !== mortar) inside++;
            }
            if (inside < 2) b.px[y * T + x] = 0;
          }
        }
      }
    list.push(b);
  }
  addV("cobble_edge", list);
}
