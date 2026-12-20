// Index-canvas kit for palette-swapped characters.
// A Canvas holds (part, shade) per pixel instead of colors. Layers are drawn one by one
// (each with its own auto shading), then an outer outline (part 0) is added.
"use strict";
const P = require("../pixel.js");

const OUT = 0, SKIN = 1, HAIR = 2, SHIRT = 3, PANTS = 4, SHOES = 5, EXTRA = 6, EYE = 7, WOOD = 8, METAL = 9, ACC = 10, WHITE = 11, LEAF = 12;

class Layer {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.p = new Int8Array(w * h).fill(-1);
    this.s = new Int8Array(w * h).fill(-1); // -1 = auto shade
    this.ox = 0; this.oy = 0;
  }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x, y, part, shade = -1) {
    x = Math.round(x) + this.ox; y = Math.round(y) + this.oy;
    if (!this.in(x, y)) return;
    const i = y * this.w + x; this.p[i] = part; this.s[i] = shade;
  }
  // fill pixels whose centre is inside fn(x+.5,y+.5)
  fill(fn, part, shade = -1, box = [0, 0, this.w, this.h]) {
    for (let y = Math.max(0, Math.floor(box[1])); y < Math.min(this.h, Math.ceil(box[3])); y++)
      for (let x = Math.max(0, Math.floor(box[0])); x < Math.min(this.w, Math.ceil(box[2])); x++)
        if (fn(x + 0.5, y + 0.5)) { const i = y * this.w + x; this.p[i] = part; this.s[i] = shade; }
  }
  rect(x0, y0, w, h, part, shade = -1) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y, part, shade); }
  ell(cx, cy, rx, ry, part, shade = -1) {
    this.fill((x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, part, shade, [cx - rx - 1, cy - ry - 1, cx + rx + 1, cy + ry + 1]);
  }
  // thick segment (capsule), radius r measured to pixel centres
  cap(ax, ay, bx, by, r, part, shade = -1, rb = r) {
    const box = [Math.min(ax, bx) - r - 1, Math.min(ay, by) - r - 1, Math.max(ax, bx) + r + 1, Math.max(ay, by) + r + 1];
    this.fill((x, y) => {
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, u = P.clamp(((x - ax) * dx + (y - ay) * dy) / l2);
      const rr = r + (rb - r) * u;
      return Math.hypot(x - ax - dx * u, y - ay - dy * u) < rr;
    }, part, shade, box);
  }
  // 1px pixel-perfect line between pixel coords
  line(x0, y0, x1, y1, part, shade = -1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const pts = [];
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy;
    for (;;) {
      pts.push([x0, y0]);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
    // pixel-perfect: drop L corners
    const keep = pts.filter((p, i) => {
      if (i === 0 || i === pts.length - 1) return true;
      const a = pts[i - 1], b = pts[i + 1];
      return !(a[0] !== b[0] && a[1] !== b[1] && Math.abs(a[0] - b[0]) === 1 && Math.abs(a[1] - b[1]) === 1);
    });
    for (const [x, y] of keep) this.set(x, y, part, shade);
  }
  // 2px-wide limb along centre line (float centres); constant width
  thick(x0, y0, x1, y1, part, shade = -1) {
    const vert = Math.abs(y1 - y0) >= Math.abs(x1 - x0);
    const ax = vert ? Math.round(x0 - 0.5) : Math.round(x0), ay = vert ? Math.round(y0) : Math.round(y0 - 0.5);
    const bx = vert ? Math.round(x1 - 0.5) : Math.round(x1), by = vert ? Math.round(y1) : Math.round(y1 - 0.5);
    const T = new Layer(this.w, this.h);
    T.line(ax - this.ox, ay - this.oy, bx - this.ox, by - this.oy, 1);
    for (let i = 0; i < T.p.length; i++) if (T.p[i] === 1) {
      const x = i % this.w, y = (i / this.w) | 0;
      this.set(x - this.ox, y - this.oy, part, shade);
      if (vert) this.set(x + 1 - this.ox, y - this.oy, part, shade); else this.set(x - this.ox, y + 1 - this.oy, part, shade);
    }
  }
  poly(pts, part, shade = -1) {
    this.fill((x, y) => P.inPoly(x, y, pts), part, shade);
  }
  // ascii stamp: legend maps char -> [part, shade]
  ascii(rows, x0, y0, legend, flip = false) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[flip ? row.length - 1 - i : i], L = legend[ch];
        if (L) this.set(x0 + i, y0 + j, L[0], L.length > 1 ? L[1] : -1);
      }
    });
  }
  // rotate-and-draw a small local shape: fn(u,v) in tool space; origin (x,y), angle a
  rot(x, y, a, fn, box, part, shade = -1) {
    const c = Math.cos(a), s = Math.sin(a), R = Math.max(...box.map(Math.abs)) + 2;
    this.fill((px, py) => {
      const dx = px - x, dy = py - y, u = dx * c + dy * s, v = -dx * s + dy * c;
      return fn(u, v);
    }, part, shade, [x - R, y - R, x + R, y + R]);
  }
}

// auto shading per layer: light from top-left.
// style: { hi: true/false (top/left rim light), lo: true (right/bottom dark rim), base }
function autoShade(L, st = {}) {
  const { w, h } = L, base = st.base ?? 2, hi = st.hi ?? true, lo = st.lo ?? true, hiLeft = st.hiLeft ?? true, loBottom = st.loBottom ?? true;
  const same = (x, y, part) => x >= 0 && y >= 0 && x < w && y < h && L.p[y * w + x] === part;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, part = L.p[i];
      if (part < 0 || L.s[i] >= 0) continue;
      if (part === EYE) { L.s[i] = 0; continue; }
      const up = same(x, y - 1, part), lf = same(x - 1, y, part), rt = same(x + 1, y, part), dn = same(x, y + 1, part);
      let v = base;
      if (lo && (!rt || (loBottom && !dn))) v = base - 1;
      else if (hi && (!up || (hiLeft && !lf))) v = base + 1;
      L.s[i] = P.clamp(v, 0, 3);
    }
}

class Canvas {
  constructor(w = 32, h = 32) {
    this.w = w; this.h = h;
    this.p = new Int8Array(w * h).fill(-1);
    this.s = new Int8Array(w * h);
  }
  layer() { return new Layer(this.w, this.h); }
  // draw layer on top. opt.crease: darken pixels under the layer edge (shadow line) on right/bottom
  draw(L, opt = {}) {
    autoShade(L, opt.shade);
    const { w, h } = this;
    if (opt.dim) for (let i = 0; i < L.p.length; i++) if (L.p[i] >= 0 && L.p[i] !== EYE) L.s[i] = Math.max(0, L.s[i] - opt.dim);
    if (opt.crease) {
      // pixels already on the canvas that touch the new layer get a shadow step
      const sides = opt.crease === true ? [[1, 0], [0, 1], [-1, 0]] : opt.crease;
      const mark = [];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (L.p[i] >= 0 || this.p[i] <= 0 || this.p[i] === EYE) continue;
          for (const [dx, dy] of sides) {
            const xx = x - dx, yy = y - dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const j = yy * w + xx;
            if (L.p[j] >= 0 && L.p[j] !== EYE && (L.p[j] === this.p[i] || opt.creaseAll)) { mark.push(i); break; }
          }
        }
      for (const i of mark) this.s[i] = opt.creaseTo != null ? Math.min(this.s[i], opt.creaseTo) : Math.max(0, Math.min(this.s[i], 2) - 1);
    }
    for (let i = 0; i < L.p.length; i++) if (L.p[i] >= 0) { this.p[i] = L.p[i]; this.s[i] = L.s[i]; }
    return this;
  }
  outline(part = OUT, shade = 0) {
    const { w, h } = this, add = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (this.p[y * w + x] >= 0) continue;
        const n = (xx, yy) => xx >= 0 && yy >= 0 && xx < w && yy < h && this.p[yy * w + xx] >= 0 && this.p[yy * w + xx] !== OUT;
        if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) add.push(y * w + x);
      }
    for (const i of add) { this.p[i] = part; this.s[i] = shade; }
    return this;
  }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.p[y * this.w + x]; }
  // RGBA index encoding: R = part*16+8, G = shade*64+32
  encode() {
    const b = new P.Buf(this.w, this.h);
    for (let i = 0; i < this.p.length; i++) if (this.p[i] >= 0) b.px[i] = P.rgb(this.p[i] * 16 + 8, this.s[i] * 64 + 32, 0);
    return b;
  }
  bbox() {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.p[y * this.w + x] >= 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return [x0, y0, x1, y1];
  }
}

module.exports = { Layer, Canvas, autoShade, LEAF: 12, OUT, SKIN, HAIR, SHIRT, PANTS, SHOES, EXTRA, EYE, WOOD, METAL, ACC, WHITE };
