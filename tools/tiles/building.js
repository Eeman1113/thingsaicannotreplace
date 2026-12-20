"use strict";
// Building walls (vertical faces, tile in x and y) + overlay decals: windows, doors, awnings, chimney
const G = require("../gen_tiles.js");
const { P, S, T, mod, C, pn, pfbm, fill, copy, at, wset, nudge, bandI, addV, add } = G;
const { crack } = G.helpers;

// plinth: bottom 4 rows of stone for the course that meets the ground
function withBase(b, ramp = S.stone) {
  const o = copy(b);
  for (let x = 0; x < T; x++) {
    for (let y = 12; y < T; y++) {
      const block = Math.floor((x + (y > 13 ? 4 : 0)) / 8);
      const lx = mod(x + (y > 13 ? 4 : 0), 8);
      let k = y === 12 ? 4 : y === 15 ? 2 : 3;
      if (lx === 0) k = 1;
      if (P.hash(block, y > 13 ? 1 : 0, 9) > 0.6 && k === 3) k = 2;
      o.px[y * T + x] = C(ramp[k]);
    }
  }
  return o;
}

// soft stain blobs inside the tile (keeps edges identical across variants)
function stain(b, ramp, vs, d = -1) {
  const bl = G.blobs(vs, { n: 1, r0: 2, r1: 1.6 });
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (bl(x, y) > 0.12) nudge(b, x, y, ramp, d);
}

// ---- plaster (white / warm)
function plasterSet(name, ramp) {
  const b0 = fill((x, y) => ramp[bandI(0.85 + (pfbm(x, y, 2, 2, 901) - 0.5) * 0.3, 3, 4, x, y, 0.2)]);
  const v1 = copy(b0);
  crack(v1, [[9, 3], [10, 6], [9, 8], [11, 11]], ramp[2], ramp);
  const v2 = copy(b0);
  // patch of fallen plaster showing bricks
  for (let y = 5; y < 11; y++)
    for (let x = 4; x < 12; x++) {
      const d = Math.hypot(x - 7.5, (y - 7.8) * 1.5) + (pn(x, y, 4, 903) - 0.5) * 1.6;
      if (d < 3) {
        const row = Math.floor(y / 3), lx = mod(x + (row & 1) * 2, 4);
        wset(v2, x, y, y % 3 === 2 || lx === 0 ? ramp[2] : S.brick[(x + row) % 3 === 0 ? 4 : 3]);
      } else if (d < 3.8 && x + y > 15) nudge(v2, x, y, ramp, -1);
    }
  const v3 = copy(b0);
  stain(v3, ramp, 905);
  addV(name, [b0, v1, v2, v3]);
  add(name + "_base", withBase(b0));
  return b0;
}
const PLASTER = plasterSet("wall_plaster", S.plaster);
plasterSet("wall_plaster_warm", S.plasterWarm);

// ---- timber frame: plaster infill with dark beams (post at x 0-1, rail at y 0-1)
function timberSet() {
  const W = S.wood, PL = S.plaster;
  const beam = (b, brace) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (x <= 1) wset(b, x, y, W[x === 0 ? 3 : 2]);
      else if (y <= 1) wset(b, x, y, W[y === 0 ? 3 : 2]);
      else if (x === 2 || y === 2) nudge(b, x, y, PL, -1); // shadow cast by beams onto plaster
    }
    if (brace)
      for (let t = 0; t <= 13; t++) {
        const x = brace > 0 ? 2 + t : 15 - t, y = 15 - t;
        if (y < 2) continue;
        wset(b, x, y, W[2]);
        wset(b, x + (brace > 0 ? 1 : -1), y, W[3]);
        if (y + 1 < T) nudge(b, x, y + 1, PL, -1);
      }
    // pegs
    wset(b, 0, 7, W[4]);
    return b;
  };
  const p = () => fill((x, y) => PL[bandI(0.85 + (pfbm(x, y, 2, 2, 911) - 0.5) * 0.3, 3, 4, x, y, 0.2)]);
  const v = [beam(p()), beam(p(), 1), beam(p(), -1)];
  addV("wall_timber", v);
  add("wall_timber_base", withBase(v[0]));
}
timberSet();

// ---- red brick, running bond 8x4
function brickSet() {
  const R = S.brick, M = S.plaster[2];
  const make = (seed) =>
    fill((x, y) => {
      const row = Math.floor(y / 4), ly = y % 4, off = (row & 1) * 4, bx = Math.floor((x + off) / 8), lx = mod(x + off, 8);
      if (ly === 3 || lx === 7) return M; // mortar
      const tone = P.hash(mod(bx, 2), row, seed) > 0.66 ? -1 : P.hash(mod(bx, 2), row, seed + 1) > 0.8 ? 1 : 0;
      let k = 3 + tone;
      if (ly === 0) k += 1; // lit top
      if (lx === 6 || ly === 2) k -= lx === 6 && ly === 2 ? 1 : 0;
      if (lx === 6 && ly === 2) k -= 0;
      return R[P.clamp(k, 0, 5)];
    });
  const b0 = make(921), v1 = copy(b0), v2 = copy(b0);
  // under-mortar shadow already implicit; variants: soot stain, cracked brick
  stain(v1, R, 923);
  crack(v2, [[6, 5], [7, 6], [8, 9]], R[1], R);
  addV("wall_brick", [b0, v1, v2]);
  add("wall_brick_base", withBase(b0));
}
brickSet();

// ---- dressed stone blocks (ashlar), rows of 5/5/6 px
function stoneSet() {
  const R = S.stone;
  const rows = [[0, 5, [0, 9]], [5, 10, [4, 12]], [10, 16, [0, 7]]];
  const make = () =>
    fill((x, y) => {
      const [y0, y1, cuts] = rows.find((r) => y >= r[0] && y < r[1]);
      const ly = y - y0, h = y1 - y0;
      let id = 0, x0 = 0;
      for (let i = 0; i < cuts.length; i++) if (x >= cuts[i]) { id = i; x0 = cuts[i]; }
      if (x < cuts[0]) { id = cuts.length - 1; x0 = cuts[cuts.length - 1] - 16; }
      const next = id + 1 < cuts.length ? cuts[id + 1] : cuts[0] + 16, lx = x - x0, w = next - x0;
      if (ly === h - 1 || lx === w - 1) return R[1]; // joint
      const t = 3 + (P.hash(id, y0, 931) > 0.6 ? 1 : 0);
      if (ly === 0 || lx === 0) return R[t + 1];
      if (ly === h - 2 || lx === w - 2) return R[t - 1];
      return R[t];
    });
  const b0 = make(), v1 = copy(b0), v2 = copy(b0);
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if (pfbm(x, y, 2, 2, 933) + (y - 8) * 0.04 > 0.6 && at(v1, x, y) !== C(R[1])) wset(v1, x, y, S.moss[at(b0, x, y) === C(R[4]) ? 3 : 2]);
  crack(v2, [[10, 6], [11, 8], [10, 9]], R[1], R);
  addV("wall_stone", [b0, v1, v2]);
}
stoneSet();

// ---- log wall: horizontal round logs 4px tall
function logSet() {
  const W = S.wood;
  const make = (seed) =>
    fill((x, y) => {
      const ly = y % 4, log = Math.floor(y / 4);
      if (ly === 3) return W[0]; // chink
      let k = [4, 3, 2][ly];
      if (ly === 1 && pn(x, log * 4, 4, seed + log, 1) > 0.68) k = 2; // bark streak
      return W[k];
    });
  const b0 = make(941), v1 = copy(b0), v2 = copy(b0);
  // knot
  wset(v1, 7, 5, W[1]);
  wset(v1, 8, 5, W[2]);
  wset(v1, 7, 4, W[5]);
  // light chinking (moss) in a gap
  for (let x = 3; x < 12; x++) if (pn(x, 0, 4, 943, 1) > 0.45) wset(v2, x, 7, S.moss[2]);
  addV("wall_log", [b0, v1, v2]);
  add("wall_log_base", withBase(b0));
}
logSet();

// ---- adobe: warm smooth earth plaster with soft relief, viga beam ends variant
function adobeSet() {
  const R = S.adobe;
  const b0 = fill((x, y) => R[bandI(0.85 + (pfbm(x, y, 2, 2, 951) - 0.5) * 0.3, 3, 4, x, y, 0.2)]);
  const v1 = copy(b0), v2 = copy(b0), v3 = copy(b0);
  // viga (round beam end) with cast shadow down-right
  const viga = (b, cx, cy) => {
    for (let y = -2; y <= 3; y++) for (let x = -2; x <= 3; x++) {
      const d = Math.hypot(x, y), ds = Math.hypot(x - 1, y - 1);
      if (d < 2.3) wset(b, cx + x, cy + y, d < 1 ? S.wood[2] : x + y < 0 ? S.wood[4] : S.wood[3]);
      else if (ds < 2.3) nudge(b, cx + x, cy + y, R, -1);
    }
  };
  viga(v1, 7, 6);
  crack(v2, [[4, 4], [5, 7], [4, 10]], R[2], R);
  stain(v3, R, 955);
  addV("wall_adobe", [b0, v1, v2, v3]);
  add("wall_adobe_base", withBase(b0, S.sandstone));
}
adobeSet();

// ---- vertical wooden boards (board-and-batten)
function boardSet() {
  const W = S.woodLight;
  const make = () =>
    fill((x, y) => {
      const lx = x % 4, bd = Math.floor(x / 4);
      if (lx === 3) return S.wood[1]; // gap
      let k = lx === 0 ? 4 : 3;
      if (lx === 2) k = 2;
      if (lx === 1 && pn(bd * 4, y, 1, 961 + bd, 4) > 0.64) k = 2; // grain
      if ((y === 2 || y === 13) && lx === 1) return S.wood[2]; // nails
      return W[k];
    });
  const b0 = make(), v1 = copy(b0), v2 = copy(b0);
  wset(v1, 5, 8, S.wood[2]);
  wset(v1, 5, 7, W[1]);
  stain(v2, W, 963);
  addV("wall_boards", [b0, v1, v2]);
  add("wall_boards_base", withBase(b0));
}
boardSet();

// ---- bamboo: vertical culms 4px wide with staggered nodes
function bambooSet() {
  const B = S.bamboo;
  const nodes = [3, 11, 7, 14];
  const make = () =>
    fill((x, y) => {
      const lx = x % 4, c = Math.floor(x / 4), ny = nodes[c];
      if (lx === 3) return B[0];
      if (y === ny) return B[1];
      if (y === mod(ny + 1, 16)) return B[lx === 0 ? 5 : 4];
      return B[[4, 3, 2][lx]];
    });
  const b0 = make(), v1 = copy(b0);
  // lashing cord across
  for (let x = 0; x < 16; x++) {
    wset(v1, x, 8, x % 4 === 3 ? S.wood[1] : S.wood[3]);
    nudge(v1, x, 9, B, -1);
  }
  addV("wall_bamboo", [b0, v1]);
  add("wall_bamboo_base", withBase(b0));
}
bambooSet();

// ---------------------------------------------------------------- decals (transparent background)
const GL = S.glass;
function windowDecal(frame, litOn, opt = {}) {
  const b = new P.Buf(T, T);
  const x0 = 3, x1 = 12, y0 = 2, y1 = 12; // frame outer box (inclusive)
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || y === y0 || y === y1;
      if (edge) {
        wset(b, x, y, frame[x === x0 || y === y0 ? 3 : 1]);
        continue;
      }
      const ix = x - x0 - 1, iy = y - y0 - 1; // 0..7, 0..8
      if (ix === 4 || iy === 4) {
        wset(b, x, y, frame[2]); // mullions
        continue;
      }
      if (litOn) {
        const g = S.glow;
        wset(b, x, y, g[iy < 1 || ix < 1 ? 2 : (ix + iy) % 9 === 2 ? 4 : 3]);
      } else {
        // dark glass with reflection streak (diagonal, from the top-left light)
        const d = ix + iy;
        wset(b, x, y, d === 3 || d === 4 ? GL[4] : iy < 1 ? GL[1] : GL[2]);
      }
    }
  // sill with lit top + shadow below
  for (let x = x0 - 1; x <= x1 + 1; x++) {
    wset(b, x, y1 + 1, frame[3]);
    wset(b, x, y1 + 2, frame[1]);
  }
  // lintel shadow
  for (let x = x0; x <= x1; x++) wset(b, x, y0 - 1, frame[1]);
  if (opt.box) {
    for (let x = x0; x <= x1; x++) {
      wset(b, x, y1, x % 3 === 0 ? [236, 74, 70] : x % 3 === 1 ? S.leaf[3] : [255, 222, 84]);
      wset(b, x, y1 - 1, x % 3 === 1 ? [250, 160, 196] : S.leaf[4]);
    }
  }
  if (opt.shutters)
    for (let y = y0; y <= y1; y++) {
      for (const sx of [x0 - 2, x0 - 1, x1 + 1, x1 + 2]) wset(b, sx, y, opt.shutters[y % 3 === 0 ? 1 : sx < x0 ? 3 : 2]);
    }
  return b;
}
add("window_wood", windowDecal(S.wood, false));
add("window_wood_lit", windowDecal(S.wood, true));
add("window_white", windowDecal(S.plaster.map((c, i) => S.plaster[Math.max(0, i + 1)] ?? c), false));
add("window_white_lit", windowDecal(S.plaster.map((c, i) => S.plaster[Math.max(0, i + 1)] ?? c), true));
add("window_shutter", windowDecal(S.wood, false, { shutters: S.roofTeal }));
add("window_shutter_lit", windowDecal(S.wood, true, { shutters: S.roofTeal }));
add("window_flowers", windowDecal(S.wood, false, { box: true }));
add("window_flowers_lit", windowDecal(S.wood, true, { box: true }));

// doors: 1 tile wide, 2 tall. Panel x 2..13. top piece: lintel + small window; bottom: handle + step
function door(ramp, frame, part) {
  const b = new P.Buf(T, T);
  const x0 = 2, x1 = 13;
  for (let y = 0; y < T; y++)
    for (let x = x0; x <= x1; x++) {
      const Y = part === "top" ? y : y + 16; // 0..31 over the door
      if (Y < 3) continue;
      // frame + lintel
      if (Y === 3 || Y === 4) {
        wset(b, x, y, frame[Y === 3 ? 3 : 2]);
        continue;
      }
      if (x === x0 || x === x1) {
        wset(b, x, y, frame[x === x0 ? 3 : 1]);
        continue;
      }
      if (Y >= 30) {
        // stone step
        wset(b, x, y, S.stone[Y === 30 ? 4 : 2]);
        continue;
      }
      const lx = x - x0 - 1; // 0..9
      if (Y === 5) {
        wset(b, x, y, ramp[1]); // shadow under lintel
        continue;
      }
      // little window in the upper part
      if (Y >= 8 && Y <= 12 && lx >= 3 && lx <= 6) {
        wset(b, x, y, Y === 8 || lx === 3 ? ramp[1] : (lx + Y) % 5 === 0 ? GL[4] : GL[2]);
        continue;
      }
      // vertical planks with two cross rails
      let k = lx % 3 === 0 ? 2 : lx % 3 === 1 ? 4 : 3;
      if (Y === 16 || Y === 25) k = 4;
      if (Y === 17 || Y === 26) k = 1;
      wset(b, x, y, ramp[k]);
    }
  if (part === "bottom") {
    wset(b, 11, 4, S.brass[4]);
    wset(b, 11, 5, S.brass[2]);
  }
  return b;
}
for (const [nm, ramp] of [["wood", S.wood], ["teal", S.roofTeal], ["red", S.roofRed], ["blue", S.roofBlue]]) {
  add(`door_${nm}_top`, door(ramp, S.wood, "top"));
  add(`door_${nm}_bottom`, door(ramp, S.wood, "bottom"));
}

// awnings: striped cloth (body tiles) + scalloped valance edge (transparent below)
function awning(col) {
  const W = S.plaster;
  const shade = (y) => (y < 3 ? 1 : y < 11 ? 0 : -1); // cloth slopes away: lit top, shaded bottom
  const pick = (x, y) => {
    const stripe = Math.floor(x / 4) % 2 === 0;
    const r = stripe ? col : W;
    const base = stripe ? 2 : 4;
    return r[P.clamp(base + shade(y) + (x % 4 === 3 ? -1 : 0), 0, r.length - 1)];
  };
  const body = fill((x, y) => pick(x, y));
  const edge = fill((x, y) => {
    if (y < 7) return pick(x, y + 4);
    // valance: 4px stripes each ending in a half-round scallop
    const lx = (x % 4) - 1.5, depth = 7 + 3.5 + Math.sqrt(Math.max(0, 4 - lx * lx)) * 1.2;
    if (y > depth) return null;
    const stripe = Math.floor(x / 4) % 2 === 0, r = stripe ? col : W;
    if (y === 7) return r[stripe ? 1 : 2]; // fold line
    return r[P.clamp((stripe ? 2 : 4) - (y > depth - 1.2 ? 1 : 0), 0, r.length - 1)];
  });
  return { body, edge };
}
for (const [nm, col] of [["red", S.roofRed], ["teal", S.roofTeal], ["yellow", S.brass]]) {
  const a = awning(col);
  add(`awning_${nm}`, a.body);
  add(`awning_${nm}_edge`, a.edge);
}

// chimney: brick stack column (x 4..11) + capped top with smoke hole
function chimney(top) {
  const R = S.brick;
  return fill((x, y) => {
    if (top && y < 3) return null;
    if (top && y < 6) {
      if (x < 3 || x > 12) return null;
      if (y === 3) return x === 3 || x === 12 ? S.stone[3] : x > 4 && x < 11 ? S.stone[0] : S.stone[4]; // cap slab with dark flue
      return S.stone[y === 4 ? 3 : 2];
    }
    if (x < 4 || x > 11) return null;
    const row = Math.floor(y / 4), ly = y % 4, lx = mod(x - 4 + (row & 1) * 2, 4);
    if (ly === 3 || lx === 3) return S.stone[2];
    if (top && y === 6) return R[1]; // shadow under cap
    return R[x === 4 ? 4 : x === 11 ? 2 : 3];
  });
}
add("chimney", chimney(false));
add("chimney_top", chimney(true));
G.WALL = { PLASTER };
