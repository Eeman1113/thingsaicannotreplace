// All body animations: locomotion (down/up/side), sit, sleep and the 40 SPEC `act` animations (side, facing right).
"use strict";
const P = require("../pixel.js");
const K = require("./kit.js");
const B = require("./body.js");
const { Canvas, OUT, SKIN, HAIR, SHIRT, PANTS, SHOES, EXTRA, EYE, WOOD, METAL, ACC, WHITE, LEAF } = K;

const D2R = Math.PI / 180;
const dir = (a) => [Math.cos(a * D2R), Math.sin(a * D2R)];
const grip = (h) => [Math.round(h[0] - 0.5), Math.round(h[1] - 0.5)];
// 1px stick from grip point p along angle a (degrees), len forward, back behind the grip
function stick(L, p, a, len, part, back = 0, shade = -1) {
  const [c, s] = dir(a);
  L.line(p[0] - c * back, p[1] - s * back, p[0] + c * len, p[1] + s * len, part, shade);
}
const at = (p, a, d) => { const [c, s] = dir(a); return [p[0] + c * d, p[1] + s * d]; };
// rotated rectangle centred at c (half sizes along/perp angle)
function rrect(L, c, a, hu, hv, part, shade = -1) {
  L.rot(c[0], c[1], a * D2R, (u, v) => Math.abs(u) <= hu + 0.01 && Math.abs(v) <= hv + 0.01, [hu, hv], part, shade);
}
const T = (z, fn, shade) => ({ z, fn, shade });

// ---------------------------------------------------------------- locomotion
function idleDown(i) { return B.front({ by: i === 1 ? 1 : 0, arms: [{ dy: 0 }, { dy: 0 }] }); }
function idleUp(i) { return B.front({ back: true, by: i === 1 ? 1 : 0 }); }
function idleSide(i) { return B.side({ hip: [0, i === 1 ? 1 : 0], legN: { foot: [14.5, 28.5] }, legF: { foot: [16.5, 28.5] } }); }

function walkFront(i, back, run) {
  const s = [0, 1, 0, -1][i]; // -1 left foot up, +1 right foot up
  const lift = run ? 2 : 1;
  return B.front({
    back, by: s === 0 ? 0 : -1 + (run ? 0 : 1),
    legs: [{ lift: s === -1 ? lift : 0 }, { lift: s === 1 ? lift : 0 }],
    arms: [{ dy: s === 1 ? -1 : s === -1 ? 1 : 0 }, { dy: s === -1 ? -1 : s === 1 ? 1 : 0 }],
  });
}
// side walk: contact, passing, contact, passing
function walkSide(i, run) {
  const ph = (i / 4) * Math.PI * 2, st = run ? 4.2 : 3.2;
  const legPos = (p) => {
    const x = Math.cos(p), y = Math.sin(p); // x>0 forward
    const fx = 15.5 + x * st * 0.5 + (run ? 1 : 0);
    const fy = 28.5 - (y > 0 ? y * (run ? 2.5 : 1.6) : 0);
    return { foot: [fx, fy], bend: 1 };
  };
  const n = legPos(ph), f = legPos(ph + Math.PI);
  const bob = [0, -1, 0, -1][i];
  const sw = Math.cos(ph) * (run ? 2.6 : 1.8);
  return B.side({
    hip: [run ? 1 : 0, bob + (run ? 1 : 0)], lean: run ? 1.5 : 0,
    legN: n, legF: f,
    armN: { hand: [15.6 - sw, 22.2 + bob + (run ? -1.5 : 0) + Math.abs(sw) * -0.2], bend: run ? 1 : -1 },
    armF: { hand: [16.4 + sw, 22.2 + bob + (run ? -1.5 : 0)], bend: run ? 1 : -1 },
  });
}
function sitDown(i) {
  return B.front({ sit: 3, by: (i === 1 ? 1 : 0), arms: [{ dy: 0 }, { dy: 0 }] });
}
function sleep(i) {
  // lying on a bedroll under a quilt: head on a pillow at the left, the quilt draped over shoulder, hip
  // and feet (three soft mounds), lit from the top-left; the shoulder mound lifts with each breath.
  const cv = new Canvas(32, 32), br = i === 1 ? 1 : 0;
  const ell = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  // mattress / bedroll under everything
  const mat = cv.layer();
  mat.fill((x, y) => y >= 27 && y < 30 && x >= 2 && x < 30 && !((x < 3 || x >= 29) && y === 27), WHITE);
  cv.draw(mat, { shade: { base: 1 } });
  // pillow
  const pil = cv.layer();
  pil.fill((x, y) => ell(x, y, 7.2, 24.6, 6.4, 2.7), WHITE);
  cv.draw(pil, { shade: { base: 2 }, crease: [[0, 1]], creaseAll: true, creaseTo: 0 });
  const H = cv.layer(), hx = 4, hy = 16;
  H.ascii(B.headRows("down", { eyes: "closed" }), hx, hy, B.HEAD_LEG);
  cv.draw(H, { crease: [[0, 1], [1, 0]], creaseAll: true, creaseTo: 1 });
  // quilt
  const inQ = (x, y) => y < 29 && x >= 12 && (ell(x, y, 16.5, 25.8 - br * 0.6, 5, 5 + br * 0.6) || ell(x, y, 22.6, 26, 4, 4) || ell(x, y, 27, 26.6, 2.7, 3.1) || (y >= 26 && x < 29.5));
  const q = cv.layer();
  q.fill(inQ, EXTRA);
  // tone: top rim lit, body mid, lower skirt falls into shade; crease lines between the mounds
  for (let y = 18; y < 29; y++) for (let x = 11; x < 30; x++) {
    if (!inQ(x + 0.5, y + 0.5)) continue;
    const e1 = !inQ(x + 0.5, y - 0.5), e2 = !inQ(x + 0.5, y - 1.5);
    q.set(x, y, EXTRA, y >= 28 ? 1 : e1 ? 3 : e2 && x < 26 ? 3 : 2);
  }
  q.line(20, 23, 20, 27, EXTRA, 1);
  q.line(25, 24, 25, 27, EXTRA, 1);
  // turned-down sheet at the neck
  for (let y = 18; y < 29; y++) { if (inQ(12.5, y + 0.5)) q.set(12, y, WHITE, 3); if (inQ(13.5, y + 0.5)) q.set(13, y, WHITE, 2); }
  cv.draw(q, { crease: [[0, 1], [1, 0]], creaseAll: true, creaseTo: 1 });
  cv.outline();
  return { cv, head: B.headAnchor(hx, hy, "down") };
}

// ---------------------------------------------------------------- tools
const TOOLS = {
  hammer(L, h, a) { const g = grip(h); stick(L, g, a, 5, WOOD, 1); rrect(L, at(g, a, 5), a + 90, 1.6, 0.6, METAL); },
  mallet(L, h, a) { const g = grip(h); stick(L, g, a, 3, WOOD, 1); rrect(L, at(g, a, 4), a + 90, 1.1, 1.1, WOOD); },
  axe(L, h, a) { const g = grip(h); stick(L, g, a, 7, WOOD, 1); const e = at(g, a, 6); rrect(L, at(e, a + 90, 1.5), a, 1.2, 1.4, METAL); },
  spade(L, h, a) { const g = grip(h); stick(L, g, a, 8, WOOD, 2); rrect(L, at(g, a, 9.5), a, 1.6, 1.1, METAL); stick(L, g, a + 90, 1, WOOD, 1); },
  broom(L, h, a) { const g = grip(h); stick(L, g, a, 7, WOOD, 3); const e = at(g, a, 8.5); rrect(L, e, a, 1.6, 1.6, WOOD, 3); },
};

// ---------------------------------------------------------------- acts
// each returns frame i pose (side view facing right)
const F = (arr, i) => arr[i % arr.length];
const ACTS = {};
const def = (name, n, fps, fn) => (ACTS[name] = { n, fps, fn });

def("hammer", 4, 8, (i) => {
  const h = F([[10.5, 15.5], [11, 14.5], [21, 20.5], [20.5, 19.5]], i), a = F([-120, -95, 20, 0], i);
  return B.side({ lean: F([0, -0.5, 1, 1], i), armN: { hand: h }, armF: { hand: [20.5, 22.5] }, tools: [T("hand", (L) => TOOLS.hammer(L, h, a))] });
});
def("chisel", 4, 8, (i) => {
  const hm = F([[20, 18], [20, 17.5], [20.5, 19.5], [20.5, 19]], i), hf = [21, 22.5];
  return B.side({
    lean: 1, armF: { hand: hf }, armN: { hand: hm },
    tools: [T("body", (L) => { const g = grip(hf); stick(L, g, 60, 3, METAL, 1); }), T("hand", (L) => TOOLS.mallet(L, hm, F([-70, -60, -10, -20], i)))],
  });
});
def("saw", 4, 8, (i) => {
  const dx = F([0, 1.5, 3, 1.5], i), hn = [18 + dx, 21], hf = [19.5 + dx, 21.5];
  return B.side({
    lean: 1 + dx * 0.3, armN: { hand: hn }, armF: { hand: hf },
    tools: [T("hand", (L) => { const g = grip(hn); L.rect(g[0] - 1, g[1] - 1, 2, 3, WOOD); for (let k = 1; k < 8; k++) { L.set(g[0] + k, g[1] + Math.floor(k / 3.5), METAL); L.set(g[0] + k, g[1] + 1 + Math.floor(k / 3.5), METAL); } })],
  });
});
def("plane", 4, 8, (i) => {
  const dx = F([0, 1.5, 3, 1.5], i), hn = [18 + dx, 22], hf = [19.5 + dx, 22];
  return B.side({
    lean: 1.5 + dx * 0.4, legN: { foot: [13.5, 28.5] }, legF: { foot: [18.5, 28.5], bend: 1 },
    armN: { hand: hn }, armF: { hand: hf },
    tools: [T("hand", (L) => { const g = grip(hn); L.rect(g[0] - 1, g[1] + 1, 5, 2, WOOD); L.set(g[0] + 1, g[1], WOOD); L.set(g[0] + 2, g[1], METAL); })],
  });
});
def("knead", 4, 6, (i) => {
  const d = F([0, 1, 2, 1], i), hn = [19, 22 + d * 0.5], hf = [20.5, 22 + d * 0.5];
  return B.side({
    lean: 1 + d * 0.5, hip: [0, d > 1 ? 1 : 0], armN: { hand: hn }, armF: { hand: hf },
    tools: [T("body", (L) => { const w = 3 + d, hgt = 3 - d * 0.5; L.ell(21, 25.2 - hgt / 2 + 0.6, w / 2 + 0.3, hgt / 2 + 0.2, WHITE); })],
  });
});
def("stir", 4, 8, (i) => {
  const ang = (i / 4) * Math.PI * 2, hn = [20 + Math.cos(ang) * 1.5, 20.5 + Math.sin(ang) * 0.8];
  return B.side({
    lean: 0.5, armN: { hand: hn }, armF: { hand: [20.5, 22.5] },
    tools: [T("hand", (L) => { const g = grip(hn); stick(L, g, 95, 6, WOOD, 1); })],
  });
});
def("pour", 4, 6, (i) => {
  const hn = F([[18.5, 21], [19.5, 19], [20, 18.5], [20, 18.5]], i), tilt = F([0, 30, 70, 80], i);
  return B.side({
    armN: { hand: hn }, armF: { hand: [20.5, 21] },
    tools: [T("hand", (L) => {
      const g = grip(hn);
      L.rot(g[0] + 1, g[1] + 0.5, tilt * D2R, (u, v) => (Math.abs(u) <= 1.6 && v >= -1.5 && v <= 2.5) || (u > 1.5 && u < 2.6 && v > -1.6 && v < -0.4), [3, 3], ACC);
    }), ...(i >= 2 ? [T("post", (L) => { const g = grip(hn); const sp = at([g[0] + 1, g[1] + 0.5], tilt - 90, 2.5); for (let y = Math.round(sp[1]); y < 27; y++) L.set(Math.round(sp[0]) + 1 + (i === 3 && y % 2), y, WHITE, 2); })] : [])],
  });
});
def("dig", 4, 6, (i) => {
  const hn = F([[17.5, 18], [19, 22], [16.5, 21], [18, 17]], i), a = F([75, 80, 50, 30], i);
  return B.side({
    lean: F([0, 1.5, -0.5, 0], i), hip: [0, F([0, 1, 1, 0], i)],
    legN: { foot: [14, 28.5] }, legF: { foot: F([[19, 26.5], [19.5, 28.5], [18, 28.5], [18, 28.5]], i), bend: 1 },
    armN: { hand: hn }, armF: { hand: at(hn, a, -3) },
    tools: [T("hand", (L) => TOOLS.spade(L, hn, a)), ...(i === 3 ? [T("post", (L) => { L.set(25, 17, WOOD, 1); L.set(26, 16, WOOD, 0); L.set(24, 15, WOOD, 1); })] : [])],
  });
});
const kneel = (extra = {}) => ({ hip: [0, 3], legN: { foot: [13, 29], knee: [18, 28.4], kneel: true }, legF: { foot: [19.5, 28.5], knee: [19, 25.2] }, ...extra });
def("plant", 4, 6, (i) => {
  const hn = F([[19, 22], [21, 25.5], [21, 26.5], [20, 24]], i);
  return B.side(kneel({
    lean: F([0.5, 2, 2.5, 1.5], i), armN: { hand: hn }, armF: { hand: [19.5, 25.5] },
    tools: [T("front", (L) => {
      const g = grip(hn), base = i >= 2 ? [22, 28] : [g[0] + 1, g[1] + 2];
      if (i < 2) { L.set(g[0] + 1, g[1] - 1, LEAF); L.set(g[0] + 2, g[1] - 2, LEAF); L.set(g[0], g[1] - 2, LEAF); }
      else { L.set(22, 27, LEAF); L.set(23, 26, LEAF); L.set(21, 26, LEAF); L.set(22, 26, LEAF); L.rect(20, 28, 5, 1, WOOD, 0); }
      void base;
    })],
  }));
});
def("harvest", 4, 8, (i) => {
  const hn = F([[17, 19], [20, 22.5], [21.5, 24], [19.5, 21]], i), a = F([-60, 0, 30, -20], i);
  return B.side({
    lean: F([0, 1.5, 2, 1], i), hip: [0, 1], armN: { hand: hn }, armF: { hand: [21, 22] },
    tools: [
      T("body", (L) => { L.line(21, 18, 21, 25, WOOD, 3); L.line(22, 17, 22, 25, WOOD, 2); L.line(20, 19, 21, 25, WOOD, 2); }),
      T("hand", (L) => { const g = grip(hn); stick(L, g, a, 2, WOOD, 1); const e = at(g, a, 2.5); L.rot(e[0], e[1], a * D2R, (u, v) => { const r = Math.hypot(u - 1.5, v + 0.5); return r < 2.6 && r > 1.5 && v < 1.2; }, [4, 4], METAL); }),
    ],
  });
});
def("chop", 4, 8, (i) => {
  const hn = F([[10.5, 14.5], [11, 14], [21, 21], [20.5, 20]], i), a = F([-125, -100, 10, -5], i);
  return B.side({
    lean: F([-0.5, -1, 1.5, 1.5], i), legN: { foot: [13.5, 28.5] }, legF: { foot: [18, 28.5], bend: 1 },
    armN: { hand: hn }, armF: { hand: at(hn, a, -1.5) },
    tools: [T("hand", (L) => TOOLS.axe(L, hn, a))],
  });
});
def("weave", 4, 6, (i) => {
  // upright frame loom in front: warp threads, a growing woven band, the shuttle thrown across the shed
  // (left, middle, right) laying a red weft behind it, then the beater pressed down onto the cloth.
  const sx = F([20, 23, 26, 26], i), beat = i === 3 ? 1 : 0;
  const hn = [Math.min(21.5, sx + 1), 20.5], hf = [21.5, 22 + beat];
  return B.side({
    lean: 1, face: { eyes: "down" }, armN: { hand: hn }, armF: { hand: hf },
    tools: [
      T("back", (L) => { L.rect(21, 12, 1, 17, WOOD); L.rect(29, 12, 1, 17, WOOD); L.rect(21, 12, 9, 1, WOOD); L.rect(21, 25, 9, 1, WOOD); }),
      T("body", (L) => { L.rect(22, 23, 7, 2, ACC); for (let x = 22; x < 29; x++) L.set(x, 23, ACC, x % 2 ? 3 : 2); L.rect(22, 22 + beat, 7, 1, WOOD, 1); }),
      T("post", (L) => {
        const g = Math.round(sx);
        for (let x = 22; x <= 28; x += 2) for (let y = 13; y < 22 + beat; y++) L.set(x, y, WHITE, 2);
        if (i < 3) for (let x = 22; x < g; x++) if (x % 2) L.set(x, 20, ACC, 3); else L.set(x, 20, ACC, 2);
        L.rect(g, 20, 4, 1, WOOD, 1); L.set(g - 1, 20, WOOD, 0); L.set(g + 4, 20, WOOD, 0); L.set(g + 1, 19, WOOD, 2); L.set(g + 2, 19, WOOD, 2);
      }),
    ],
  });
});
def("spin", 4, 8, (i) => {
  // drop spindle: fibre held high in the far hand, near hand drafts the yarn, the spindle hangs and turns.
  const hf = [19.5, 14], dr = F([0, 1, 2, 1], i), hn = [20.5, 17.5 + dr];
  const sp = 25 + F([0, 0, 1, 1], i); // whorl row (spindle bobs on the yarn)
  return B.side({
    lean: 0.5, face: { eyes: "down" }, armF: { hand: hf }, armN: { hand: hn },
    tools: [T("body", (L) => { L.ell(19.8, 12.2, 2.4, 1.9, WHITE); L.set(17, 12, WHITE); L.set(18, 10, WHITE); L.set(22, 13, WHITE); }),
      T("front", (L) => { L.rect(21, sp, 5, 2, WOOD); L.rect(23, sp - 5, 1, 9, WOOD); }),
      T("post", (L) => {
        L.line(20, 14, 21, 17 + dr, WHITE, 3); L.line(22, 18 + dr, 23, sp - 6, WHITE, 3);
        L.set(21 + (i % 4) + (i > 1 ? 0 : 0), sp, ACC, 3); L.set(25 - (i % 4), sp + 1, WOOD, 1);
      })],
  });
});
def("sew", 4, 6, (i) => {
  const hn = F([[20, 21], [19.5, 18.5], [18, 16.5], [19.5, 19.5]], i);
  return B.side({
    lean: 0.5, face: { eyes: "down" }, armF: { hand: [21.5, 22] }, armN: { hand: hn },
    tools: [T("body", (L) => { L.rect(19, 22, 5, 2, ACC); L.set(23, 24, ACC); }),
      T("post", (L) => { const g = grip(hn); L.set(g[0] + 1, g[1] - 1, METAL, 3); L.line(g[0], g[1] + 1, 21, 22, WHITE, 2); })],
  });
});
def("paint", 4, 6, (i) => {
  const hn = F([[21, 18], [22, 17], [22.5, 17.5], [21.5, 19]], i);
  return B.side({
    armF: { hand: [18.5, 21.5] }, armN: { hand: hn },
    tools: [T("body", (L) => { L.ell(18.5, 22.8, 2.2, 1.1, WOOD); L.set(17, 22, ACC); L.set(19, 22, WHITE); L.set(20, 23, LEAF); }),
      T("hand", (L) => { const g = grip(hn); stick(L, g, -20, 3, WOOD, 1); const e = at(g, -20, 3.6); L.set(Math.round(e[0]), Math.round(e[1]), ACC); })],
  });
});
def("write", 4, 6, (i) => {
  const hn = F([[20.5, 22], [21.5, 22], [22.5, 22.5], [21.5, 22.5]], i);
  return B.side({
    lean: 1.5, face: { eyes: "down" }, armF: { hand: [22, 23] }, armN: { hand: hn },
    tools: [T("body", (L) => L.rect(19, 23, 6, 1, WHITE)), T("hand", (L) => { const g = grip(hn); stick(L, g, -60, 3, WHITE, 0); L.set(g[0] + 2, g[1] - 3, WHITE, 3); })],
  });
});
def("read", 4, 4, (i) => {
  const turn = i === 2;
  return B.side({
    face: { eyes: "down" }, head: [0, i === 3 ? 1 : 0], armN: { hand: [20, 21] }, armF: { hand: [21.5, 20.5] },
    tools: [T("hand", (L) => { L.rect(19, 19, 5, 3, WHITE); L.line(18, 22, 24, 20, ACC); L.set(18, 21, ACC); L.set(24, 19, ACC); if (turn) { L.set(21, 18, WHITE, 3); L.set(22, 18, WHITE, 3); } L.set(21, 19, WHITE, 1); L.set(21, 20, WHITE, 1); })],
  });
});
def("play_string", 4, 8, (i) => {
  const hn = F([[17.5, 21], [17.5, 22.5], [17.5, 21], [17.5, 22.5]], i);
  return B.side({
    armF: { hand: [22.5, 18] }, armN: { hand: hn }, head: [0, i % 2],
    tools: [T("body", (L) => { L.ell(17.5, 22.5, 2.3, 2.0, WOOD); L.line(19, 21, 24, 17, WOOD); L.set(24, 16, WOOD, 0); L.set(17, 22, WOOD, 0); L.line(17, 23, 23, 18, WHITE, 3); })],
  });
});
def("play_wind", 4, 6, (i) => {
  const fy = F([0, 1, 0, 1], i);
  return B.side({
    head: [0, 0], hip: [0, i === 2 ? 1 : 0], armN: { hand: [19.5, 17 + fy * 0.3] }, armF: { hand: [22.5, 16.5] },
    tools: [T("hand", (L) => { L.line(19, 15, 26, 16, WOOD); L.set(23, 15, WOOD, 0); L.set(25, 15 + fy, WOOD, 0); })],
  });
});
def("play_drum", 4, 8, (i) => {
  const up = (k) => (k ? [19, 18] : [20.5, 21.5]);
  const hn = up(i % 2 === 0), hf = up(i % 2 === 1);
  return B.side({
    armN: { hand: [hn[0], hn[1]] }, armF: { hand: [hf[0] + 1.5, hf[1]] },
    tools: [T("body", (L) => { L.rect(19, 22, 6, 5, WOOD); L.rect(19, 22, 6, 1, WHITE); for (let x = 19; x < 25; x += 2) L.set(x, 24, ACC); L.line(19, 25, 24, 25, ACC); })],
  });
});
def("sing", 4, 4, (i) => {
  const hn = F([[19.5, 19], [20.5, 17.5], [19.5, 19], [20, 18]], i);
  return B.side({
    face: { mouth: i % 2 === 0 ? "open" : "smile" }, head: [0, F([0, -1, 0, 0], i)], hip: [0, i === 2 ? 1 : 0],
    armN: { hand: hn }, armF: { hand: [17.5, 20] },
  });
});
def("dance", 6, 8, (i) => {
  const fr = [
    { hip: [0, 0], armN: { hand: [21.5, 18], bend: 0 }, armF: { hand: [11.5, 18.5], bend: 0 }, legN: { foot: [19.5, 27], bend: 1 }, legF: { foot: [15, 28.5] } },
    { hip: [0, -1], armN: { hand: [21.5, 15.5] }, armF: { hand: [12, 16] }, legN: { foot: [16.5, 27.5] }, legF: { foot: [15, 27.5] } },
    { hip: [0, 1], armN: { hand: [11.5, 19.5], bend: 0 }, armF: { hand: [22, 18], bend: 0 }, legN: { foot: [14.5, 28.5] }, legF: { foot: [20, 27], bend: 1 } },
    { hip: [0, 0], armN: { hand: [19.5, 21] }, armF: { hand: [20.5, 20.5] }, legN: { foot: [15, 28.5], toe: true }, legF: { foot: [16.5, 28.5] } },
    { hip: [0, -1], armN: { hand: [21.5, 15.5] }, armF: { hand: [11.5, 15.5] }, legN: { foot: [14.5, 27.5] }, legF: { foot: [17.5, 27.5] } },
    { hip: [0, 1], armN: { hand: [17.5, 22], bend: 1 }, armF: { hand: [18, 21.5] }, legN: { foot: [14, 28.5] }, legF: { foot: [17.5, 28.5] } },
  ][i];
  return B.side({ ...fr, face: { mouth: "smile" } });
});
def("teach", 4, 4, (i) => {
  const hn = F([[20.5, 16], [21, 15], [21, 15], [20.5, 16.5]], i), a = F([-40, -50, -45, -35], i);
  return B.side({
    face: { mouth: i % 2 ? "open" : undefined }, armN: { hand: hn }, armF: { hand: F([[18, 21], [18.5, 20], [18, 21], [17.5, 21]], i) },
    tools: [T("hand", (L) => { const g = grip(hn); stick(L, g, a, 7, WOOD, 1); })],
  });
});
def("care", 4, 4, (i) => {
  const hn = F([[21, 24], [22, 23.5], [22, 24], [21.5, 23.5]], i);
  return B.side(kneel({ lean: F([1.5, 2, 2, 1.5], i), head: [0, F([0, 0, 1, 0], i)], armN: { hand: hn }, armF: { hand: [21, 25] } }));
});
def("examine", 4, 4, (i) => {
  const hn = F([[20, 17], [21, 16.5], [21.5, 17], [20.5, 17.5]], i);
  return B.side({
    lean: F([1, 1.5, 2, 1.5], i), armF: { hand: [17.5, 21] }, armN: { hand: hn },
    tools: [T("hand", (L) => { const g = grip(hn); stick(L, g, 110, 1, WOOD, 0); L.ell(g[0] + 1.5, g[1] - 1.5, 2.2, 2.2, METAL); L.ell(g[0] + 1.5, g[1] - 1.5, 1.2, 1.2, WHITE); })],
  });
});
def("carry", 4, 8, (i) => {
  const w = walkLegs(i);
  return B.side({
    hip: [0, w.bob], lean: -0.5, legN: w.n, legF: w.f, armN: { hand: [19.5, 20.5 + w.bob] }, armF: { hand: [20.5, 20 + w.bob] },
    tools: [T("hand", (L) => { const y = 16 + w.bob; L.rect(17, y, 7, 6, WOOD); L.line(17, y + 2, 23, y + 2, WOOD, 1); L.line(17, y + 4, 23, y + 4, WOOD, 1); L.set(18, y + 1, WOOD, 3); })],
  });
});
function walkLegs(i) {
  const ph = (i / 4) * Math.PI * 2, st = 2.8;
  const legPos = (p) => ({ foot: [15.5 + Math.cos(p) * st * 0.5, 28.5 - Math.max(0, Math.sin(p)) * 1.5], bend: 1 });
  return { n: legPos(ph), f: legPos(ph + Math.PI), bob: [0, -1, 0, -1][i] };
}
def("sweep", 4, 6, (i) => {
  const hn = F([[17, 20], [18.5, 20.5], [20, 21], [18.5, 20.5]], i), a = F([105, 95, 80, 95], i);
  return B.side({
    lean: F([0, 0.5, 1, 0.5], i), armN: { hand: hn }, armF: { hand: at(hn, a, -3) },
    tools: [T("hand", (L) => TOOLS.broom(L, hn, a))],
  });
});
def("fish", 4, 3, (i) => {
  const hn = F([[19, 20], [19, 20], [19.5, 19.5], [19, 20]], i), a = -40 + F([0, 2, -6, 0], i);
  return B.side({
    armN: { hand: hn }, armF: { hand: [20.5, 21] },
    tools: [T("hand", (L) => { const g = grip(hn); stick(L, g, a, 9, WOOD, 2); }),
      T("post", (L) => { const g = grip(hn), e = at(g, a, 9); const bob = F([0, 1, 0, 0], i); L.line(Math.round(e[0]), Math.round(e[1]) + 1, 30, 26 + bob, WHITE, 1); L.set(30, 27 + bob, ACC); L.set(29, 27 + bob, ACC); })],
  });
});
const seated = (extra = {}) => ({ hip: [-1, 3], legN: { foot: [20, 28.5], knee: [19, 26.5] }, legF: { foot: [21, 28.5], knee: [20, 26.5] }, ...extra });
def("row", 4, 6, (i) => {
  const hn = F([[21.5, 21], [19, 22], [15.5, 22.5], [18.5, 20.5]], i), lean = F([2, 0.5, -1.5, 0], i);
  return B.side(seated({
    lean, armN: { hand: hn }, armF: { hand: [hn[0] + 0.8, hn[1] - 0.5] },
    tools: [T("hand", (L) => { const g = grip(hn); const a = F([30, 22, 15, 28], i); stick(L, g, a, 10, WOOD, 1); rrect(L, at(g, a, 10), a, 1.6, 0.7, WOOD); })],
  }));
});
def("pull", 4, 6, (i) => {
  const off = F([0, 1, 2, 1], i), hn = [20 - off * 0.5, 21 + (i % 2)], hf = [22 - off * 0.5, 21 + ((i + 1) % 2)];
  return B.side({
    lean: -1 - off * 0.5, hip: [-0.5, 1], legN: { foot: [12.5, 28.5] }, legF: { foot: [19, 28.5], bend: 1 },
    armN: { hand: hn }, armF: { hand: hf },
    tools: [T("hand", (L) => { L.line(Math.round(hn[0]) - 2, Math.round(hn[1]), 31, 21, WOOD); })],
  });
});
def("wheel", 4, 6, (i) => {
  // seated at the potter's wheel: a wide wheel head with a tick that travels round, a clay pot rising
  // between both hands (pulling up the walls), slurry shine on the near side.
  const d = F([0, 1, 2, 1], i), ht = 3 + d;
  return B.side(seated({
    lean: 2, face: { eyes: "down" }, armN: { hand: [21.2, 25.6 - ht * 0.6] }, armF: { hand: [25.6, 25.6 - ht * 0.6] },
    tools: [
      T("back", (L) => { L.rect(22, 27, 3, 2, WOOD); }),
      T("body", (L) => {
        L.ell(23.5, 26.6, 5, 1.2, METAL); for (let x = 19; x <= 28; x++) L.set(x, 27, METAL, 1);
        L.set(F([20, 23, 27, 25], i), 26, METAL, 3);
        const w = 2.2 - d * 0.25; for (let y = 26 - ht; y < 26; y++) for (let x = Math.round(23.5 - w - 0.4); x <= Math.round(23.5 + w - 0.6); x++) L.set(x, y, ACC);
        L.set(Math.round(23.5 - w + 0.6), 26 - ht, WHITE, 1);
      }),
      T("post", (L) => { L.set(F([22, 23, 24, 23], i), 24, ACC, 3); }),
    ],
  }));
});
def("cook", 4, 8, (i) => {
  const hn = F([[19.5, 21], [19.5, 20], [19.5, 20.5], [19.5, 21]], i), food = F([0, 2, 4, 1], i);
  return B.side({
    armN: { hand: hn }, armF: { hand: [18, 21.5] },
    tools: [T("hand", (L) => { const g = grip(hn); L.line(g[0], g[1], g[0] + 2, g[1], WOOD); L.rect(g[0] + 3, g[1], 4, 1, METAL); L.set(g[0] + 3, g[1] - 1, METAL); L.set(g[0] + 6, g[1] - 1, METAL); }),
      T("post", (L) => { const g = grip(hn); L.rect(g[0] + 4, g[1] - 1 - food, 2, 1, WHITE); L.set(g[0] + 4, g[1] - 1 - food, ACC, 3); })],
  });
});
def("pray", 4, 2, (i) => {
  return B.side({
    face: { eyes: "closed" }, head: [0, i >= 2 ? 1 : 0], hip: [0, i >= 2 ? 0 : 0],
    armN: { hand: [19, 19.5 + (i >= 2 ? 0.5 : 0)], elbow: [16, 21] }, armF: { hand: [19.5, 19.5] },
    tools: [T("front", (L) => { L.set(19, 18, SKIN); })],
  });
});
def("talk", 4, 4, (i) => {
  const hn = F([[19.5, 20], [21, 18], [20.5, 19], [21.5, 19]], i);
  return B.side({ face: { mouth: F(["open", undefined, "open", "smile"], i) }, head: [0, F([0, 0, 1, 0], i)], armN: { hand: hn, fist: false }, armF: { hand: F([[17.5, 21.5], [17, 22], [18.5, 20], [17.5, 21.5]], i) } });
});
def("tend_animal", 4, 6, (i) => {
  const hn = F([[20.5, 22], [22, 22.5], [23.5, 23], [22, 22.5]], i);
  return B.side({
    lean: 1.5, hip: [0, 1], armN: { hand: hn }, armF: { hand: [21, 23.5] },
    tools: [T("hand", (L) => { const g = grip(hn); L.rect(g[0], g[1] + 1, 3, 1, WOOD); for (let k = 0; k < 3; k++) L.set(g[0] + k, g[1] + 2, WOOD, 0); })],
  });
});
def("polish", 4, 8, (i) => {
  const ang = (i / 4) * Math.PI * 2, hn = [21 + Math.cos(ang) * 1.2, 21.5 + Math.sin(ang) * 1];
  return B.side({
    lean: 1, armN: { hand: hn }, armF: { hand: [20.5, 23] },
    tools: [T("front", (L) => { const g = grip(hn); L.rect(g[0], g[1] + 1, 3, 2, ACC); L.set(g[0] + 1, g[1] + 3, ACC); })],
  });
});
def("measure", 4, 4, (i) => {
  // tape measure: case held at the chest, the tape pulled out to arm's length by the far hand, tick marks.
  const sp = F([0, 2, 4, 2], i), hn = [17.5, 21], hf = [19 + sp, 20];
  return B.side({
    lean: 0.5 + sp * 0.25, face: { eyes: "down" }, armN: { hand: hn }, armF: { hand: hf, bend: 1 },
    tools: [T("hand", (L) => { const g = grip(hn); L.rect(g[0] - 1, g[1] - 2, 4, 3, METAL); L.set(g[0] + 1, g[1] - 1, ACC); L.set(g[0], g[1] - 1, ACC, 1); }),
      T("front", (L) => { const g = grip(hn), e = Math.round(hf[0]) + 2; for (let x = g[0] + 3; x <= e; x++) L.set(x, g[1] - 1, WOOD, (x - g[0]) % 2 ? 3 : 2); L.set(e, g[1] - 2, METAL, 2); L.set(e, g[1], METAL, 1); })],
  });
});
def("lift", 4, 4, (i) => {
  const fr = [
    { hip: [0, 3], lean: 1.5, hn: [20.5, 25], hf: [22, 24.5], sack: [21.5, 23.5], legN: { foot: [13.5, 28.5] }, legF: { foot: [18.5, 28.5], bend: 1 } },
    { hip: [0, 1], lean: 0, hn: [19.5, 19.5], hf: [21, 19], sack: [20.5, 17], legN: { foot: [13.5, 28.5] }, legF: { foot: [18, 28.5] } },
    { hip: [0, 0], lean: 0, hn: [20.5, 8.5], hf: [11.5, 8.5], sack: [16, 4.5], legN: { foot: [13.5, 28.5] }, legF: { foot: [18, 28.5] } },
    { hip: [0, 1], lean: 0, hn: [20.5, 9.5], hf: [11.5, 9.5], sack: [16, 5.5], legN: { foot: [13.5, 28.5] }, legF: { foot: [18, 28.5] } },
  ][i];
  const sackFn = (L) => { const c = fr.sack; L.ell(c[0], c[1], 4.2, 2.7, WOOD); L.set(Math.round(c[0] + 3), Math.round(c[1] - 3), WOOD, 1); L.set(Math.round(c[0] - 1), Math.round(c[1]), WOOD, 1); L.set(Math.round(c[0] + 1), Math.round(c[1]) + 1, WOOD, 1); };
  return B.side({
    hip: fr.hip, lean: fr.lean, legN: fr.legN, legF: fr.legF,
    armN: { hand: fr.hn, behind: i >= 2, bend: i >= 2 ? 0 : -1 }, armF: { hand: fr.hf, bend: i >= 2 ? 0 : -1 },
    face: i === 0 || i === 3 ? { eyes: "closed" } : {},
    tools: [T(i >= 2 ? "back" : "front", sackFn)],
  });
});
def("juggle", 4, 8, (i) => {
  const hn = F([[20.5, 21], [21, 19.5], [20.5, 21], [21, 19.5]], i), hf = F([[22.5, 19.5], [22, 21], [22.5, 19.5], [22, 21]], i);
  return B.side({
    face: { eyes: "up" }, armN: { hand: hn }, armF: { hand: hf },
    tools: [T("post", (L) => {
      const path = (t) => { const a = t * Math.PI * 2; return [23 + Math.cos(a) * 2.2, 15.5 - Math.sin(a) * 3.5]; };
      [ACC, WHITE, METAL].forEach((c, k) => { const p = path(i / 4 + k / 3); L.rect(Math.round(p[0]), Math.round(p[1] - 2), 2, 2, c); });
    })],
  });
});
def("hug", 4, 4, (i) => {
  const o = F([0, 1, 2, 2], i);
  const hn = [[22, 18.5], [21.5, 19], [19.5, 19.5], [19.5, 19.5]][i], hf = [[23, 17.5], [22.5, 18.5], [20.5, 19], [20.5, 19]][i];
  return B.side({ lean: o * 0.5, face: { eyes: o === 2 ? "closed" : undefined, mouth: "smile" }, armN: { hand: hn, bend: o ? -1 : 1 }, armF: { hand: hf } });
});

const LOCO = {
  idle_down: { n: 2, fps: 2, fn: idleDown },
  idle_up: { n: 2, fps: 2, fn: idleUp },
  idle_side: { n: 2, fps: 2, fn: idleSide },
  walk_down: { n: 4, fps: 8, fn: (i) => walkFront(i, false) },
  walk_up: { n: 4, fps: 8, fn: (i) => walkFront(i, true) },
  walk_side: { n: 4, fps: 8, fn: (i) => walkSide(i) },
  run_down: { n: 4, fps: 12, fn: (i) => walkFront(i, false, true) },
  run_up: { n: 4, fps: 12, fn: (i) => walkFront(i, true, true) },
  run_side: { n: 4, fps: 12, fn: (i) => walkSide(i, true) },
  sit_down: { n: 2, fps: 2, fn: sitDown },
  sleep: { n: 2, fps: 1.5, fn: sleep },
};

module.exports = { ACTS, LOCO };
