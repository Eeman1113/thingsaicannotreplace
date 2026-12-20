"use strict";
// Animated water (seamless in space and time) + shore foam edge set
const G = require("../gen_tiles.js");
const { P, S, T, NF, mod, C, TAU, pn, pfbm, pvor, fill, wset, bandI, addV, add } = G;

// Units: 1 px = 1/16 m, 4 fps -> 8 frames = 2 s loop. Ripple texture drifts <= ~1 px/frame (calm water).
function waterFrames(o) {
  const frames = [];
  for (let f = 0; f < NF; f++) {
    const th = (f / NF) * TAU;
    // body tone: periodic noise orbiting a small circle (r = 2px over the loop) -> slow sloshing, loops exactly
    const body = (x, y) => pfbm(x + 2 * Math.cos(th), y + 2 * Math.sin(th), 1, 2, o.seed);
    // caustic / ripple network: voronoi cells whose points wobble ~1px in small circles
    const net = (x, y) =>
      pvor(x, y, o.cells, o.seed + 5, o.cellsY ?? o.cells, o.jit ?? 1, (hx, hy) => {
        const ph = P.hash(hx, hy, o.seed + 9) * TAU;
        return [0.09 * Math.cos(th + ph), 0.09 * Math.sin(th * (P.hash(hx, hy, o.seed + 8) < 0.5 ? 1 : -1) + ph)];
      });
    const b = fill((x, y) => {
      const v = body(x, y);
      let k = bandI((v - 0.5) * o.k + (o.off ?? 0.5), o.lo, o.lo + 1, x, y, o.strip ?? 0.15);
      const n = net(x, y);
      if (n.edge < o.line && pn(x, y, 2, o.seed + 3) > o.lineGap) k = o.lineIdx ?? k + 1;
      return o.ramp[P.clamp(k, 0, o.ramp.length - 1)];
    });
    // wave crests (ocean): short bright dashes drifting 1 px/frame east... looped over 16px? -> use 2 cycles of 8px
    if (o.crests)
      for (const [cx, cy, len, ph] of o.crests) {
        const p = mod(f + ph, NF), x0 = cx + Math.round(p * 0.5);
        const vis = p < 6; // fade in/out: grow then shrink
        const L = vis ? Math.max(1, Math.round(len * Math.sin(((p + 0.5) / 6) * Math.PI))) : 0;
        for (let i = 0; i < L; i++) wset(b, x0 + i, cy, i === 0 || i === L - 1 ? o.crestCols[0] : o.crestCols[1]);
        if (L > 2) for (let i = 1; i < L - 1; i++) wset(b, x0 + i, cy + 1, o.ramp[o.lo - 1]);
      }
    // sparkles: tiny glints on two-frame cycles
    for (const [sx, sy, ph] of o.sparkles || []) {
      const p = mod(f - ph, NF);
      if (p === 0) wset(b, sx, sy, [255, 255, 250]);
      if (p === 1) {
        wset(b, sx, sy, [255, 255, 250]);
        wset(b, sx - 1, sy, o.ramp[5]);
        wset(b, sx + 1, sy, o.ramp[5]);
        wset(b, sx, sy - 1, o.ramp[5]);
        wset(b, sx, sy + 1, o.ramp[5]);
      }
      if (p === 2) wset(b, sx, sy, o.ramp[5]);
    }
    frames.push(b);
  }
  return frames;
}

const SHALLOW = S.water;
// shallow: bright turquoise with a clear caustic net over the bottom
const shallow = [
  waterFrames({ ramp: SHALLOW, seed: 501, lo: 3, k: 2, off: 0.25, cells: 2, line: 0.6, lineGap: 0.3, lineIdx: 4, sparkles: [[4, 3, 0], [11, 10, 4]] }),
  waterFrames({ ramp: SHALLOW, seed: 501, lo: 3, k: 2, off: 0.25, cells: 2, line: 0.6, lineGap: 0.3, lineIdx: 4, sparkles: [[12, 4, 2], [5, 12, 6]] }),
];
addV("water_shallow", shallow, 4);
// deep: darker blue-teal, sparse ripple lines
const DEEP = S.water;
const deep = [
  waterFrames({ ramp: DEEP, seed: 511, lo: 2, k: 2, off: 0.6, cells: 2, line: 0.75, lineGap: 0.5, lineIdx: 3, sparkles: [[9, 5, 1]] }),
  waterFrames({ ramp: DEEP, seed: 511, lo: 2, k: 2, off: 0.6, cells: 2, line: 0.75, lineGap: 0.5, lineIdx: 3, sparkles: [[4, 11, 5]] }),
];
addV("water_deep", deep, 4);
// ocean: deep blue, wave crests drifting, rare sparkles
const OCEAN = [...S.deepWater.slice(0, 5), S.water[4]];
const ocean = [
  waterFrames({ ramp: OCEAN, seed: 521, lo: 2, k: 2, off: 0.35, cells: 2, line: 0.55, lineGap: 0.55, lineIdx: 3, crests: [[2, 4, 4, 0], [9, 11, 5, 4]], crestCols: [S.water[3], S.water[5]], sparkles: [[12, 6, 2]] }),
  waterFrames({ ramp: OCEAN, seed: 521, lo: 2, k: 2, off: 0.35, cells: 2, line: 0.55, lineGap: 0.55, lineIdx: 3, crests: [[8, 3, 5, 2], [1, 12, 4, 6]], crestCols: [S.water[3], S.water[5]], sparkles: [[4, 9, 6]] }),
];
addV("ocean", ocean, 4);

// ---------------------------------------------------------------- shore foam (overlay on water)
// mask bits N=1 E=2 S=4 W=8 = sides where LAND is. Foam hugs those sides and a thin wave line laps in and out.
const SIDES = [
  { bit: 1, e: (x, y) => y, a: (x, y) => x },
  { bit: 2, e: (x, y) => 15 - x, a: (x, y) => y },
  { bit: 4, e: (x, y) => 15 - y, a: (x, y) => x },
  { bit: 8, e: (x, y) => x, a: (x, y) => y },
];
const FOAM = S.foam;
const shore = [];
for (let m = 0; m < 16; m++) {
  const frames = [];
  for (let f = 0; f < NF; f++) {
    const th = (f / NF) * TAU;
    const b = new P.Buf(T, T);
    for (let y = 0; y < T; y++)
      for (let x = 0; x < T; x++) {
        let col = null;
        SIDES.forEach((s, i) => {
          if (!(m & s.bit)) return;
          const e = s.e(x, y), a = s.a(x, y);
          // the lapping line: comes in (ease) and goes back out over the loop
          const reach = 1.2 + 2.6 * (0.5 - 0.5 * Math.cos(th)) + (pn(a, i * 4, 4, 601 + i, 1) - 0.5) * 1.6;
          const shoreLine = 0.55 + (pn(a, i * 4 + 1, 4, 611 + i, 1) - 0.5) * 1.4 + 0.5 * Math.sin(th + a * 0.785);
          let c = null;
          if (e < shoreLine) c = 2;
          else if (e < shoreLine + 0.8 && pn(a, i * 3, 4, 631 + i, 1) > 0.35) c = 1;
          else if (Math.abs(e - reach - 1.4) < 0.55 && pn(a + f, i * 7, 4, 621 + i, 1) > 0.32) c = f < 5 ? 1 : 0;
          if (c != null && (col == null || c > col)) col = c;
        });
        if (col != null) b.px[y * T + x] = FOAM[col];
      }
    frames.push(b);
  }
  shore.push(frames);
}
shore.forEach((fr, i) => add(`shore_edge_${i}`, fr, 4));
G.VARS["shore_edge"] = 16;
G.WATER = { shallow, deep, ocean, shore };
