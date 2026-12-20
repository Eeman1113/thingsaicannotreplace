"use strict";
// Preview sheet: a mock 20x12 scene composed only from atlas tiles + roof/wall stacks + the raw atlas at 2x
const G = require("../gen_tiles.js");
const { P, T, ROOT, REG, WEIGHTS } = G;
const path = require("path");

const byName = {};
for (const t of REG) byName[t.name] = t;
const frame = (name, f = 0) => {
  const t = byName[name];
  if (!t) throw new Error("missing tile " + name);
  return t.frames[f % t.frames.length];
};
const pickVar = (g, c, r) => {
  const w = WEIGHTS[g] || [1];
  const tot = w.reduce((a, b) => a + b, 0);
  let q = P.hash(c, r, 77) * tot, i = 0;
  while (q > w[i] && i < w.length - 1) q -= w[i++];
  return `${g}_${i}`;
};
function draw(dst, src, cx, cy) {
  for (let j = 0; j < T; j++)
    for (let i = 0; i < T; i++) {
      const c = src.px[j * T + i];
      if (c >>> 24) dst.px[(cy * T + j) * dst.w + cx * T + i] = c;
    }
}

function scene(f = 0) {
  const W = 20, H = 12, b = new P.Buf(W * T, H * T);
  // ground material map
  const M = [];
  for (let r = 0; r < H; r++) {
    M.push([]);
    for (let c = 0; c < W; c++) {
      let m = "grass";
      if (r === 8 && c <= 13) m = "path";
      if (c === 12 && r >= 6 && r <= 8) m = "path";
      if (c === 4 && r >= 9) m = "path";
      if (c + r * 0.5 >= 18.5) m = "beach";
      if (c + r * 0.5 >= 20.5) m = "wet";
      if (c + r * 0.5 >= 21.5) m = "shallow";
      if (c + r * 0.5 >= 23.5) m = "deep";
      if (r >= 5 && r <= 6 && c >= 3 && c <= 6) m = "shallow"; // pond under the waterfall
      if ((r === 9 || r === 10) && c >= 7 && c <= 9) m = "meadow";
      M[r].push(m);
    }
  }
  const at = (r, c) => (r < 0 || c < 0 || r >= H || c >= W ? null : M[r][c]);
  const isWater = (m) => m === "shallow" || m === "deep";
  const mask = (r, c, same) => {
    let k = 0;
    [[-1, 0, 1], [0, 1, 2], [1, 0, 4], [0, -1, 8]].forEach(([dr, dc, bit]) => {
      const n = at(r + dr, c + dc);
      if (n != null && !same(n)) k |= bit;
    });
    return k;
  };
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      const m = M[r][c];
      if (m === "grass") draw(b, frame(pickVar("grass", c, r)), c, r);
      else if (m === "meadow") draw(b, frame(pickVar("meadow", c, r)), c, r);
      else if (m === "path") {
        draw(b, frame(pickVar("grass", c, r)), c, r);
        draw(b, frame("path_edge_" + mask(r, c, (n) => n === "path")), c, r);
      } else if (m === "beach") {
        draw(b, frame(pickVar("grass", c, r)), c, r);
        draw(b, frame("sand_edge_" + mask(r, c, (n) => n !== "grass" && n !== "path" && n !== "meadow")), c, r);
      } else if (m === "wet") draw(b, frame(pickVar("wet_sand", c, r)), c, r);
      else if (isWater(m)) {
        const base = m === "deep" ? "water_deep" : "water_shallow";
        draw(b, frame(`${base}_${(c + r) % 2}`, f), c, r);
        draw(b, frame("shore_edge_" + mask(r, c, (n) => isWater(n)), f), c, r);
      }
    }
  // plateau (raised grass) rows 0-2, cols 0-8, cliff face rows 3-4 with a waterfall at col 5
  for (let r = 0; r <= 2; r++) for (let c = 0; c <= 8; c++) draw(b, frame(pickVar("grass", c + 40, r)), c, r);
  draw(b, frame("water_shallow_0", f), 5, 1);
  draw(b, frame("water_shallow_0", f), 5, 2);
  draw(b, frame("shore_edge_10", f), 5, 1);
  draw(b, frame("shore_edge_10", f), 5, 2);
  for (let c = 0; c <= 8; c++) {
    if (c === 5) {
      draw(b, frame("waterfall_top", f), c, 3);
      draw(b, frame("waterfall_bottom", f), c, 4);
      continue;
    }
    draw(b, frame(c % 3 === 1 ? "cliff_rock_top_1" : "cliff_rock_top"), c, 3);
    draw(b, frame(pickVar("cliff_rock", c, 4)), c, 4);
  }
  // house: roof rows 1-3 (ridge/body/eave), walls rows 4-5, cols 10-14
  for (let c = 10; c <= 14; c++) {
    draw(b, frame("roof_red_ridge"), c, 1);
    draw(b, frame(pickVar("roof_red", c, 2)), c, 2);
    draw(b, frame("roof_red_eave"), c, 3);
    draw(b, frame(pickVar("wall_plaster_warm", c, 4)), c, 4);
    draw(b, frame("wall_plaster_warm_base"), c, 5);
  }
  draw(b, frame("chimney_top"), 13, 0);
  draw(b, frame("chimney"), 13, 1);
  draw(b, frame("door_teal_top"), 12, 4);
  draw(b, frame("door_teal_bottom"), 12, 5);
  draw(b, frame("window_shutter"), 10, 4);
  draw(b, frame("window_flowers_lit"), 14, 4);
  draw(b, frame("window_wood"), 11, 4);
  // little shop: awning over a brick wall, cols 15-17 rows 2-4
  for (let c = 15; c <= 17; c++) {
    draw(b, frame("roof_teal_ridge"), c, 0);
    draw(b, frame("roof_teal_eave"), c, 1);
    draw(b, frame(pickVar("wall_brick", c, 2)), c, 2);
    draw(b, frame("wall_brick_base"), c, 3);
    draw(b, frame("awning_yellow_edge"), c, 2);
  }
  draw(b, frame("door_wood_top"), 16, 2);
  draw(b, frame("door_wood_bottom"), 16, 3);
  // dock planks out into the water
  draw(b, frame("planks_v_0"), 18, 7);
  draw(b, frame("planks_v_1"), 18, 8);
  return b;
}

// stacks: roofs (ridge, 2 body, eave) x 3 wide; walls (3 rows + base) x 3 wide with decals
function stack(rows) {
  const b = new P.Buf(3 * T, rows.length * T);
  rows.forEach((row, r) => {
    for (let c = 0; c < 3; c++) {
      const names = (Array.isArray(row) ? row : [row]).map((n) => (n.includes("*") ? n.replace("*", String(c % (G.VARS[n.replace("_*", "")] || 1))) : n));
      for (const n of names) if (n) draw(b, frame(n), c, r);
    }
  });
  return b;
}
const roofs = ["red", "orange", "teal", "blue", "slate", "shingle", "thatch", "palm", "snow"].map((s) => ({
  buf: stack([`roof_${s}_ridge`, `roof_${s}_*`, `roof_${s}_*`, `roof_${s}_eave`]),
  label: s,
  scale: 3,
}));
const walls = ["plaster", "plaster_warm", "timber", "brick", "stone", "log", "adobe", "boards", "bamboo"].map((s) => {
  const base = byName[`wall_${s}_base`] ? `wall_${s}_base` : `wall_${s}_0`;
  return {
    buf: (() => {
      const b = stack([`wall_${s}_*`, `wall_${s}_*`, base]);
      draw(b, frame("window_white"), 0, 0);
      draw(b, frame("window_wood_lit"), 2, 0);
      draw(b, frame("door_red_top"), 1, 1);
      draw(b, frame("door_red_bottom"), 1, 2);
      return b;
    })(),
    label: s,
    scale: 3,
  };
});
const S0 = scene(0), S4 = scene(4);
const items = [
  { buf: S0, label: "scene frame 0", scale: 3 },
  { buf: S4, label: "scene frame 4", scale: 2 },
];
const sheetA = P.sheet(items, { cols: 2 });
const sheetB = P.sheet([...roofs, ...walls], { cols: 9 });
const atlas2 = G.ATLAS.atlas.scaled(2);
const sheetC = P.sheet([{ buf: atlas2, label: "atlas 2x" }], { cols: 1 });
// stack the three sheets vertically
const Wd = Math.max(sheetA.w, sheetB.w, sheetC.w), out = new P.Buf(Wd, sheetA.h + sheetB.h + sheetC.h);
out.clear([22, 22, 26]);
let y0 = 0;
for (const s of [sheetA, sheetB, sheetC]) {
  for (let y = 0; y < s.h; y++) out.px.set(s.px.subarray(y * s.w, (y + 1) * s.w), (y0 + y) * Wd);
  y0 += s.h;
}
P.save(out, path.join(ROOT, "assets/preview/tiles_preview.png"));
if (process.env.PREV) {
  P.save(sheetA, process.env.PREV + "_scene.png");
  P.save(sheetB, process.env.PREV + "_stacks.png");
}
