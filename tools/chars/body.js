// Villager body: front (down), back (up) and side (facing right) builders.
// All coordinates are cell pixels (32x32 cell, feet ground line y=30, centre between x=15|16).
"use strict";
const P = require("../pixel.js");
const K = require("./kit.js");
const { Canvas, OUT, SKIN, HAIR, SHIRT, PANTS, SHOES, EXTRA, EYE, WOOD, METAL, ACC, WHITE } = K;

// ---------- heads (10 x 8 interior; digits = skin shade, e = eye, m = mouth, w = white) ----------
const HEAD_LEG = { 0: [SKIN, 0], 1: [SKIN, 1], 2: [SKIN, 2], 3: [SKIN, 3], e: [EYE, 0], m: [EYE, 0], w: [WHITE, 3], o: [OUT, 0], r: [SKIN, 1] };
const HEADS = {
  down: [
    "..333322..",
    ".33333222.",
    "3333222221",
    "3322222221",
    "32e2222e21",
    "32e2222e21",
    ".22222221.",
    "..222111..",
  ],
  up: [
    "..333322..",
    ".33333222.",
    "3333222221",
    "3322222221",
    "3222222221",
    "3222222221",
    ".22222211.",
    "..221111..",
  ],
  side: [
    "..333322..",
    ".33333222.",
    "333322222.",
    "322222222.",
    "3221222e2.",
    "3221222e22",
    ".22222222.",
    "...22221..",
  ],
};
// face variants: replace eye/mouth pixels
function headRows(view, face = {}) {
  let rows = HEADS[view].slice();
  const put = (r, c, ch) => { rows[r] = rows[r].slice(0, c) + ch + rows[r].slice(c + 1); };
  if (view === "down") {
    if (face.eyes === "closed") { put(4, 2, "2"); put(4, 7, "2"); put(5, 2, "e"); put(5, 7, "e"); put(5, 1, "e"); put(5, 8, "e"); put(5, 1, "2"); put(5, 8, "1"); }
    if (face.eyes === "happy") { put(5, 2, "2"); put(5, 7, "2"); put(4, 1, "2"); }
    if (face.mouth === "open") { put(6, 4, "m"); put(6, 5, "m"); }
    if (face.mouth === "smile") { put(6, 4, "m"); put(6, 5, "m"); }
  }
  if (view === "side") {
    if (face.eyes === "closed") { put(4, 7, "2"); }
    if (face.eyes === "down") { put(4, 7, "2"); put(6, 7, "e"); }
    if (face.eyes === "up") { put(5, 7, "2"); put(3, 7, "e"); }
    if (face.mouth === "open") { put(6, 8, "m"); put(7, 7, "m"); }
    if (face.mouth === "smile") { put(6, 8, "m"); }
  }
  return rows;
}

// head-top anchor (for hair/hat overlays): interior origin (x0,y0) -> [x0+5, y0-1]
const headAnchor = (x0, y0, facing) => [x0 + 5, y0 - 1, facing];

// rounded block helper
function block(L, x0, y0, w, h, part, cut = [1, 1, 0, 0], shade = -1) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const tl = cut[0] && x === x0 && y === y0, tr = cut[1] && x === x0 + w - 1 && y === y0;
      const bl = cut[3] && x === x0 && y === y0 + h - 1, br = cut[2] && x === x0 + w - 1 && y === y0 + h - 1;
      if (!(tl || tr || bl || br)) L.set(x, y, part, shade);
    }
}

// ---------- FRONT / BACK ----------
// pose: { by, hy, hx, legs:[{lift, dx},{lift,dx}], arms:[{dy, dx, out},{...}], face, back, sit }
function front(pose = {}) {
  const cv = new Canvas(32, 32), back = !!pose.back, by = (pose.by | 0) + (pose.sit | 0);
  const legs = pose.legs || [{}, {}], arms = pose.arms || [{}, {}];
  const sit = pose.sit | 0; // pixels the body drops when sitting (legs foreshortened)

  // legs
  const Lg = cv.layer();
  [0, 1].forEach((k) => {
    const g = legs[k] || {}, lift = g.lift | 0, dx = g.dx | 0;
    const x0 = (k === 0 ? 12 : 16) + dx;
    const top = 23 + by, bot = 27 - lift;
    if (sit) {
      // thighs come toward camera: short block, shins hang
      block(Lg, x0, top, 4, 2, PANTS, [0, 0, 0, 0]);
      block(Lg, x0 + (k === 0 ? 0 : 1), top + 2, 3, Math.max(1, bot - top - 1), PANTS, [0, 0, 0, 0]);
    } else block(Lg, x0, top, 4, bot - top + 1, PANTS, [0, 0, 0, 0]);
    const sx = k === 0 ? x0 : x0 + 1;
    block(Lg, sx, bot + 1, 3, 2, SHOES, [0, 0, 1, 1].map((v, i) => (k === 0 ? [0, 0, 0, 1][i] : [0, 0, 1, 0][i])));
  });
  // inner crease between legs
  cv.draw(Lg, { shade: { hi: true, hiLeft: false } });
  for (let y = 23 + by + 1; y <= 27; y++) if (cv.get(16, y) === PANTS) cv.s[y * 32 + 16] = Math.min(cv.s[y * 32 + 16], 1);

  // torso
  const T = cv.layer();
  block(T, 12, 17 + by, 8, 6, SHIRT, [1, 1, 0, 0]);
  if (!back) {
    // apron / overall bib (part 6) — palette may equal shirt or trousers
    block(T, 14, 19 + by, 4, 3, EXTRA, [0, 0, 0, 0]);
    block(T, 13, 22 + by, 6, 1, EXTRA, [0, 0, 0, 0]);
  } else block(T, 12, 22 + by, 8, 1, EXTRA, [0, 0, 0, 0]);
  cv.draw(T, { shade: { hiLeft: true } });
  // apron skirt over thighs
  if (!back) {
    const A = cv.layer();
    block(A, 13, 23 + by, 6, 2 - (sit ? 1 : 0), EXTRA, [0, 0, 1, 1]);
    cv.draw(A, { shade: { hi: false } });
  }

  // arms
  [0, 1].forEach((k) => {
    const a = arms[k] || {}, dy = a.dy | 0, dx = a.dx | 0;
    const A = cv.layer(), x0 = (k === 0 ? 10 : 20) + dx;
    if (a.up) {
      // raised arm (hand above shoulder)
      block(A, x0, 14 + by + dy, 2, 4, SHIRT, [0, 0, 0, 0]);
      block(A, x0, 12 + by + dy, 2, 2, SKIN, [0, 0, 0, 0]);
    } else {
      block(A, x0, 18 + by, 2, 3 + Math.max(0, dy), SHIRT, [k === 0, k === 1, 0, 0]);
      block(A, x0, 21 + by + dy, 2, 2, SKIN, [0, 0, 1, 1]);
    }
    cv.draw(A, { crease: k === 0 ? [[1, 0]] : [[-1, 0]], shade: { hiLeft: k === 0 } });
  });

  // head
  const H = cv.layer(), hx = 11 + (pose.hx | 0), hy = 9 + by + (pose.hy | 0);
  H.ascii(headRows(back ? "up" : "down", pose.face), hx, hy, HEAD_LEG);
  cv.draw(H, { crease: [[0, 1]], creaseAll: true, creaseTo: 1 });

  if (pose.extra) pose.extra(cv);
  cv.outline();
  return { cv, head: headAnchor(hx, hy, back ? "up" : "down") };
}
// ---------- SIDE (facing right) ----------
// pose: {
//   hip:[dx,dy]   pelvis offset (crouch = +dy), lean: shoulder x offset, head:[dx,dy] extra head offset, face
//   legN/legF: { foot:[x,y] ankle centre (absolute), knee:[x,y] optional, bend, toe, kneel }
//   armN/armF: { hand:[x,y] hand centre (absolute), elbow:[x,y] optional, bend, sleeve, fist }
//   tools: [{ z, fn(L, ctx) }]  z: back | legs | body | hand | front | post(no outline)
// }
function side(pose = {}) {
  const cv = new Canvas(32, 32);
  const hipDx = pose.hip ? pose.hip[0] : 0, hipDy = pose.hip ? pose.hip[1] : 0, lean = pose.lean || 0;
  const hip = [15.5 + hipDx, 24 + hipDy];
  const top = [hip[0] + lean, 17 + hipDy]; // top of torso (centre)
  const sh = [top[0], top[1] + 1.2]; // shoulder joint
  const tools = pose.tools || [];
  const ctx = { hip, top, sh };
  const drawTools = (z) => tools.filter((t) => (t.z || "hand") === z).forEach((t) => { const L = cv.layer(); t.fn(L, ctx); cv.draw(L, t.opt || { shade: t.shade || {} }); });

  const leg = (g, far) => {
    const L = cv.layer();
    const hx = hip[0] + (far ? 1 : -1), hy = hip[1];
    const foot = g.foot || [hx, 28.5];
    const bend = g.bend ?? (g.foot ? 1 : 0);
    const kn = g.knee || (bend === 0 ? [(hx + foot[0]) / 2, (hy + foot[1]) / 2] : P.ik(hx, hy, foot[0], foot[1], 2.4, 2.4, bend));
    L.thick(hx, hy, kn[0], kn[1], PANTS);
    L.thick(kn[0], kn[1], foot[0], foot[1] - 0.5, PANTS);
    const fx = Math.round(foot[0] - 1), fy = Math.round(foot[1] - 0.5);
    if (g.toe) { L.rect(fx, fy - 1, 2, 2, SHOES); L.set(fx + 1, fy + 1, SHOES); }
    else if (g.kneel) { L.rect(fx - 1, fy, 3, 2, SHOES); }
    else { L.rect(fx, fy, 3, 2, SHOES); L.set(fx + 3, fy + 1, SHOES); }
    cv.draw(L, { dim: far ? 1 : 0, shade: { hiLeft: true } });
    ctx[far ? "kneeF" : "kneeN"] = kn;
  };
  const arm = (a, far) => {
    const L = cv.layer();
    const s = [sh[0] + (far ? 1 : 0), sh[1]];
    const hand = a.hand || [s[0] + 0.2, s[1] + 4.4];
    const bend = a.bend ?? (a.hand ? -1 : 0);
    const el = a.elbow || (bend === 0 ? [(s[0] + hand[0]) / 2, (s[1] + hand[1]) / 2] : P.ik(s[0], s[1], hand[0], hand[1], 2.6, 2.6, bend));
    L.thick(s[0], s[1], el[0], el[1], SHIRT);
    L.thick(el[0], el[1], hand[0], hand[1], a.sleeve ? SHIRT : SKIN);
    const hxp = Math.round(hand[0] - 1), hyp = Math.round(hand[1] - 1);
    L.rect(hxp, hyp, 2, 2, SKIN);
    if (a.fist) L.set(hxp + 2, hyp + 1, SKIN);
    cv.draw(L, { dim: far ? 1 : 0, crease: far ? false : [[1, 0]], creaseTo: 0, shade: { hiLeft: true } });
    ctx[far ? "handF" : "handN"] = hand;
    ctx[far ? "elbowF" : "elbowN"] = el;
  };

  drawTools("back");
  if (!pose.noArmF) arm(pose.armF || {}, true);
  leg(pose.legF || {}, true);
  leg(pose.legN || {}, false);
  drawTools("legs");

  // torso: 6 wide, rows top..hip; sheared by lean
  const T = cv.layer();
  const ty = Math.round(top[1]), byy = Math.round(hip[1]) - 1, rows = byy - ty + 1;
  for (let j = 0; j < rows; j++) {
    const u = rows > 1 ? j / (rows - 1) : 0, cx = top[0] + (hip[0] - top[0]) * u, x0 = Math.round(cx - 3.5);
    for (let i = 0; i < 7; i++) {
      if (j === 0 && (i === 0 || i === 6)) continue;
      let part = j >= rows - 1 ? PANTS : SHIRT;
      if (j >= rows - 2 && i >= 5) part = EXTRA; // apron front panel
      T.set(x0 + i, ty + j, part);
    }
  }
  cv.draw(T, { shade: { hiLeft: true } });
  drawTools("body");

  const H = cv.layer();
  const hdx = pose.head ? pose.head[0] : 0, hdy = pose.head ? pose.head[1] : 0;
  const hx0 = Math.round(top[0] - 4.5 + hdx), hy0 = Math.round(top[1] - 8 + hdy);
  H.ascii(headRows("side", pose.face), hx0, hy0, HEAD_LEG);
  // a raised arm behind the head (hand above shoulder, not in front of the face) is drawn before the head
  const an = pose.armN || {};
  const behind = an.behind ?? (an.hand && an.hand[1] < sh[1] - 1.5 && an.hand[0] < top[0] + 2.5);
  if (behind) { drawTools("hand"); if (!pose.noArmN) arm(an, false); }
  cv.draw(H, { crease: [[0, 1]], creaseAll: true, creaseTo: 1 });
  if (!behind) { drawTools("hand"); if (!pose.noArmN) arm(an, false); }
  drawTools("front");
  if (pose.extra) pose.extra(cv, ctx);
  cv.outline();
  drawTools("post");
  return { cv, head: headAnchor(hx0, hy0, "side"), ctx };
}

module.exports = { front, side, headRows, HEADS, HEAD_LEG, block, headAnchor };
