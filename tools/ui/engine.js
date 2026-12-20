// UI art generator: logo, UI atlas (panels, buttons, keys, icons), favicon/PWA icons, bitmap font.
// Deterministic. Run: node tools/gen_ui.js
"use strict";
const fs = require("fs");
const path = require("path");
const P = require("../pixel.js");

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "assets");
const PREV = path.join(OUT, "preview");
fs.mkdirSync(PREV, { recursive: true });

// ---------------------------------------------------------------- colour helpers
const rgba = (r, g, b, a = 255) => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
const un = (c) => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255, c >>> 24];
const withA = (c, a) => ((c & 0xffffff) | ((a & 255) << 24)) >>> 0;
const hex = (h) => P.col([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
const toHex = (c) => "#" + un(c).slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("");
const mixc = (a, b, u) => P.col(P.mix(un(a), un(b), u));
const R6 = (hue, o = {}) => P.hueRamp(o.n ?? 6, { hue, shift: 40, sat: 0.55, satDrop: 0.3, light: [0.13, 0.8], ...o });

// shared material ramps (dark -> light), 6 steps each
const M = {
  iron: R6(222, { sat: 0.16, light: [0.1, 0.8], shift: 25 }),
  steel: R6(205, { sat: 0.22, light: [0.12, 0.86], shift: 25 }),
  wood: R6(26, { sat: 0.5, light: [0.12, 0.62], shift: 30 }),
  woodL: R6(32, { sat: 0.48, light: [0.2, 0.72], shift: 25 }),
  gold: R6(44, { sat: 0.8, light: [0.16, 0.8], shift: 34 }),
  red: R6(356, { sat: 0.68, light: [0.15, 0.7], shift: 30 }),
  pink: R6(345, { sat: 0.65, light: [0.2, 0.8], shift: 30 }),
  clay: R6(16, { sat: 0.6, light: [0.14, 0.68], shift: 30 }),
  brick: R6(8, { sat: 0.55, light: [0.13, 0.62], shift: 30 }),
  cream: R6(42, { sat: 0.5, light: [0.3, 0.94], shift: 25 }),
  bread: R6(32, { sat: 0.66, light: [0.16, 0.74], shift: 32 }),
  wheat: R6(46, { sat: 0.72, light: [0.18, 0.78], shift: 30 }),
  leaf: R6(100, { sat: 0.46, light: [0.12, 0.64], shift: 38 }),
  emerald: R6(148, { sat: 0.46, light: [0.1, 0.64], shift: 38 }),
  teal: R6(180, { sat: 0.5, light: [0.12, 0.7], shift: 30 }),
  sky: R6(198, { sat: 0.62, light: [0.16, 0.8], shift: 30 }),
  blue: R6(214, { sat: 0.55, light: [0.13, 0.7], shift: 30 }),
  purple: R6(272, { sat: 0.45, light: [0.12, 0.7], shift: 30 }),
  skin: R6(24, { sat: 0.5, light: [0.22, 0.8], shift: 25 }),
  porcelain: R6(205, { sat: 0.25, light: [0.3, 0.97], shift: 20 }),
  stone: R6(225, { sat: 0.12, light: [0.14, 0.82], shift: 25 }),
  snow: R6(205, { sat: 0.35, light: [0.45, 0.98], shift: 20 }),
  orange: R6(24, { sat: 0.75, light: [0.16, 0.72], shift: 30 }),
  glass: R6(190, { sat: 0.5, light: [0.25, 0.94], shift: 25 }),
  ink: R6(235, { sat: 0.3, light: [0.08, 0.4], shift: 20 }),
  flame: [hex("#6e1a24"), hex("#c2341f"), hex("#ee6a1c"), hex("#ffa62e"), hex("#ffd75e"), hex("#fff6c8")],
  wax: R6(40, { sat: 0.35, light: [0.32, 0.95], shift: 25 }),
  violet: R6(300, { sat: 0.42, light: [0.15, 0.72], shift: 30 }),
};

// ---------------------------------------------------------------- SDF shapes (design units, y down)
const SD = {
  circle: (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r,
  ellipse: (cx, cy, rx, ry, rot = 0) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    return (x, y) => {
      const dx = x - cx, dy = y - cy, u = dx * c + dy * s, v = -dx * s + dy * c;
      const k = Math.hypot(u / rx, v / ry);
      return (k - 1) * Math.min(rx, ry);
    };
  },
  box: (x0, y0, x1, y1, r = 0) => {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2 - r, hy = (y1 - y0) / 2 - r;
    return (x, y) => {
      const qx = Math.abs(x - cx) - hx, qy = Math.abs(y - cy) - hy;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };
  },
  seg: (ax, ay, bx, by, ra, rb = ra) => (x, y) => {
    const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, L = ex * ex + ey * ey || 1;
    const t = P.clamp((wx * ex + wy * ey) / L);
    return Math.hypot(wx - ex * t, wy - ey * t) - (ra + (rb - ra) * t);
  },
  poly: (pts, r = 0) => (x, y) => {
    let d = Infinity, s = 1;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i++) {
      const vi = pts[i], vj = pts[j], ex = vj[0] - vi[0], ey = vj[1] - vi[1], wx = x - vi[0], wy = y - vi[1];
      const t = P.clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1));
      const bx = wx - ex * t, by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      const c1 = y >= vi[1], c2 = y < vj[1], c3 = ex * wy > ey * wx;
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
    }
    return s * Math.sqrt(d) - r;
  },
  path: (pts, r) => (x, y) => {
    let d = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, SD.seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r)(x, y));
    return d;
  },
  ring: (cx, cy, r, w) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - w / 2,
  heart: (cx, cy, s) => {
    // two lobes + wedge, s = half width
    const a = SD.circle(cx - s * 0.5, cy - s * 0.18, s * 0.54), b = SD.circle(cx + s * 0.5, cy - s * 0.18, s * 0.54);
    const w = SD.poly([[cx - s * 0.98, cy + 0.02 * s], [cx + s * 0.98, cy + 0.02 * s], [cx, cy + s * 1.02]], s * 0.06);
    const k = s * 0.35;
    return (x, y) => SD.smin(SD.smin(a(x, y), b(x, y), k * 0.5), w(x, y), k);
  },
  // hand-drawn mask ("#" rows) as an SDF; each cell is 1 design unit, placed at (ox, oy)
  mask: (rows, ox = 0, oy = 0) => {
    const g = (typeof rows === "string" ? rows.trim().split(/\s+/) : rows).map((r) => [...r].map((c) => c === "#"));
    const H = g.length, W = g[0].length, cells = [], holes = [];
    for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) ((g[y] && g[y][x]) ? cells : holes).push([x, y]);
    const dbox = (px, py, x, y) => Math.hypot(Math.max(x - px, 0, px - x - 1), Math.max(y - py, 0, py - y - 1));
    return (X, Y) => {
      const px = X - ox, py = Y - oy, cx = Math.floor(px), cy = Math.floor(py);
      const inside = g[cy] && g[cy][cx];
      let d = Infinity;
      for (const [x, y] of inside ? holes : cells) { const q = dbox(px, py, x, y); if (q < d) d = q; }
      return inside ? -d : d;
    };
  },
  smin: (a, b, k) => {
    const h = P.clamp(0.5 + (0.5 * (b - a)) / k);
    return b + (a - b) * h - k * h * (1 - h);
  },
  star: (cx, cy, ro, ri, n = 5, rot = -Math.PI / 2, round = 0) => {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i * Math.PI) / n, r = i & 1 ? ri : ro;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return SD.poly(pts, round);
  },
  union: (...f) => (x, y) => Math.min(...f.map((g) => g(x, y))),
  sub: (a, ...b) => (x, y) => Math.max(a(x, y), ...b.map((g) => -g(x, y))),
  inter: (...f) => (x, y) => Math.max(...f.map((g) => g(x, y))),
  rot: (f, cx, cy, a) => {
    const c = Math.cos(-a), s = Math.sin(-a);
    return (x, y) => {
      const dx = x - cx, dy = y - cy;
      return f(cx + dx * c - dy * s, cy + dx * s + dy * c);
    };
  },
  move: (f, dx, dy) => (x, y) => f(x - dx, y - dy),
  // negative on the right-hand side of a->b (screen coords, y down)
  side: (ax, ay, bx, by) => {
    const L = Math.hypot(bx - ax, by - ay);
    return (x, y) => -((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / L;
  },
  grow: (f, d) => (x, y) => f(x, y) - d,
  shell: (f, w) => (x, y) => Math.abs(f(x, y)) - w / 2,
};

// ---------------------------------------------------------------- icon renderer
// parts: [{ s: sdf, m: ramp, r: bevel radius (design units), tone, idx (fixed ramp step), line, cast, w, only, spec }]
// Later parts are on top. Light from top-left.
const LIGHT = (() => { const v = [-1, -1.15, 1.35], l = Math.hypot(...v); return v.map((a) => a / l); })();
function renderIcon(size, parts, opt = {}) {
  const unit = opt.unit ?? 16, k = size / unit, n = 4, W = size, H = opt.h ? Math.round(opt.h * k) : size;
  parts = parts.filter((p) => !p.only || p.only === size || (p.only === "big" && size > unit) || (p.only === "small" && size <= unit));
  const own = new Int16Array(W * H).fill(-1), cnt = new Float32Array(parts.length);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      cnt.fill(0);
      let tot = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = (px + (i + 0.5) / n) / k, y = (py + (j + 0.5) / n) / k;
          for (let q = parts.length - 1; q >= 0; q--)
            if (parts[q].s(x, y) < 0) {
              if (!parts[q].hole) cnt[q] += 1;
              tot += parts[q].hole ? 0 : 1;
              break;
            }
        }
      if (tot < (n * n) * (opt.fill ?? 0.5)) {
        // thin parts may still claim the pixel
        let best = -1, bv = 0;
        for (let q = 0; q < parts.length; q++) if (parts[q].w && cnt[q] * parts[q].w >= n * n * 0.5 && cnt[q] * parts[q].w > bv) (bv = cnt[q] * parts[q].w), (best = q);
        own[py * W + px] = best;
        continue;
      }
      let best = -1, bv = 0;
      for (let q = 0; q < parts.length; q++) {
        const v = cnt[q] * (parts[q].w ?? 1);
        if (v > bv) (bv = v), (best = q);
      }
      own[py * W + px] = best;
    }
  // shading
  const idx = new Int8Array(W * H).fill(-1);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const q = own[py * W + px];
      if (q < 0) continue;
      const p = parts[q], ramp = p.m, N = ramp.length;
      if (p.idx != null) { idx[py * W + px] = Math.max(0, Math.min(N - 1, p.idx)); continue; }
      const x = (px + 0.5) / k, y = (py + 0.5) / k, e = 0.25 / k;
      const sh = p.sh ?? p.s;
      const d = sh(x, y) * k, gx = (sh(x + e, y) - sh(x - e, y)) / (2 * e), gy = (sh(x, y + e) - sh(x, y - e)) / (2 * e);
      const gl = Math.hypot(gx, gy) || 1;
      const R = Math.max(0.6, (p.r ?? 1.2) * k);
      const t = P.clamp(-d / R, 0, 1), u = 1 - t;
      const slope = Math.min(2.4, u / Math.sqrt(Math.max(1e-4, 1 - u * u)));
      let nx = (gx / gl) * slope, ny = (gy / gl) * slope, nz = 1;
      const nl = Math.hypot(nx, ny, nz);
      nx /= nl, ny /= nl, nz /= nl;
      let lam = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
      let v = (lam - 0.12) / 0.92 + (p.tone ?? 0) * 0.17;
      if (p.grad) v -= p.grad * ((y - (p.gy ?? unit / 2)) / unit);
      if (p.glow) v += p.glow[3] * (1 - P.clamp(Math.hypot(x - p.glow[0], y - p.glow[1]) / p.glow[2]));
      if (p.spec && lam > 0.985) v = 1;
      const strip = size > unit ? 0.22 : 0;
      let i = P.band(P.clamp(v), N, px, py, strip || 1e-6);
      i = Math.max(p.min ?? 1, Math.min(p.max ?? N - 1, i));
      idx[py * W + px] = i;
    }
  // internal lines + cast shadow (drawn on the lower part)
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : own[y * W + x]);
  const lineAt = new Int16Array(W * H).fill(-1);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      const q = own[py * W + px];
      if (q < 0) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const o = at(px + dx, py + dy);
        if (o > q && parts[o].line !== false && parts[o].m !== parts[q].m + "x" && !(parts[o].group != null && parts[o].group === parts[q].group)) {
          if (lineAt[py * W + px] < o) lineAt[py * W + px] = o;
        }
      }
    }
  const buf = new P.Buf(W, H);
  for (let i = 0; i < W * H; i++) {
    const q = own[i];
    if (q < 0) continue;
    const p = parts[q];
    let c;
    if (lineAt[i] >= 0) {
      const o = parts[lineAt[i]];
      c = (o.lc ?? o.m)[o.li ?? 0];
    } else {
      let j = idx[i];
      const x = i % W, y = (i / W) | 0, s = at(x - 1, y - 1);
      if (s > q && parts[s].cast) j = Math.max(0, j - (parts[s].cast === 2 ? 2 : 1));
      c = p.m[j];
    }
    buf.px[i] = c;
  }
  // outer outline: lit side uses ramp[1], shaded side ramp[0]
  if (opt.outline === false) return buf;
  const out = new P.Buf(W, H);
  out.px.set(buf.px);
  for (let py = 0; py < H; py++)
    for (let px = 0; px < W; px++) {
      if (own[py * W + px] >= 0) continue;
      let best = -1, lit = false;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], ...(opt.corners ? [[1, 1], [-1, -1], [1, -1], [-1, 1]] : [])]) {
        const o = at(px + dx, py + dy);
        if (o >= 0 && parts[o].ol !== false && o > best) {
          best = o;
          lit = dx > 0 || dy > 0;
        }
      }
      if (best < 0) continue;
      const p = parts[best], r = p.lc ?? p.m;
      out.px[py * W + px] = r[lit && opt.selout !== false ? 1 : 0];
    }
  return out;
}

module.exports = { P, M, SD, renderIcon, rgba, un, withA, hex, toHex, mixc, R6, OUT, PREV };
