// The live pixel map. Rendered at device resolution with whole-device-pixel texels when at rest,
// so the pixel art stays crisp; zoom glides between those crisp levels. Everything moves:
// water shimmers, cloud shadows drift, every villager is a dot walking their real schedule,
// the sky tints with the time of day. Also used for the HUD minimap.
import { CATS, F_WATER } from "../defs.js";

const PIX = 2; // `zoom` is css px per tile / PIX (main.js pans at 260 / zoom tiles per second)
const LEVELS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32]; // device px per tile at rest

export class MapView {
  constructor(game) {
    this.g = game;
    const W = game.world;
    this.W = W.W; this.H = W.H;
    // base image
    const c = document.createElement("canvas");
    c.width = W.W; c.height = W.H;
    const g = c.getContext("2d");
    const id = new ImageData(new Uint8ClampedArray(W.overview.buffer.slice(0)), W.W, W.H);
    g.putImageData(id, 0, 0);
    this.base = c;
    // water mask (white where water) for the shimmer layer
    const m = document.createElement("canvas");
    m.width = W.W; m.height = W.H;
    const mg = m.getContext("2d");
    const md = mg.createImageData(W.W, W.H);
    for (let i = 0, n = W.W * W.H; i < n; i++) if (W.flags[i] & F_WATER) { md.data[i * 4 + 3] = 255; md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = 255; }
    mg.putImageData(md, 0, 0);
    this.waterMask = m;
    // shimmer pattern: sparse diagonal glints (tileable 32x32)
    const p = document.createElement("canvas"); p.width = p.height = 32;
    const pg = p.getContext("2d");
    pg.fillStyle = "rgba(220,255,255,0.9)";
    for (let k = 0; k < 14; k++) { const x = (k * 13) % 32, y = (k * 7 + (k * k) % 11) % 32; pg.fillRect(x, y, 2, 1); }
    pg.fillStyle = "rgba(160,230,240,0.6)";
    for (let k = 0; k < 10; k++) { const x = (k * 19 + 5) % 32, y = (k * 11 + 3) % 32; pg.fillRect(x, y, 1, 1); }
    this.glint = p;
    // cloud shadow texture (tileable, soft-banded, pixel)
    const cl = document.createElement("canvas"); cl.width = cl.height = 128;
    const cg = cl.getContext("2d"); const cd = cg.createImageData(128, 128);
    const hs = (x, y) => { let n = Math.imul(x & 127, 374761393) + Math.imul(y & 127, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    const vn = (x, y, f) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy; const P = 128 / f; const w = (a, b) => hs(((a % P) + P) % P * f, ((b % P) + P) % P * f); const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); const a = w(ix, iy), b = w(ix + 1, iy), c2 = w(ix, iy + 1), d = w(ix + 1, iy + 1); return a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d) * sx * sy; };
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const v = vn(x / 32, y / 32, 32) * 0.6 + vn(x / 16, y / 16, 16) * 0.3 + vn(x / 8, y / 8, 8) * 0.1;
      const a = v > 0.62 ? 70 : v > 0.56 ? 40 : 0;
      const o = (y * 128 + x) * 4; cd.data[o] = 10; cd.data[o + 1] = 20; cd.data[o + 2] = 40; cd.data[o + 3] = a;
    }
    cg.putImageData(cd, 0, 0);
    this.clouds = cl;
    this.tmp = document.createElement("canvas");
    this.cx = W.W / 2; this.cy = W.H / 2; this.zoom = 1; this.zt = 1;
    this.dotsT = 0; this.dots = new Float32Array(0);
    this.hover = null; this.highlight = null;
    this.pins = new Map();
  }

  // ---- view state ----
  res() {
    const r = this.rect || { width: 800, height: 600 };
    const dpr = window.devicePixelRatio || 1;
    // keep the backing store reasonable on huge screens
    return Math.max(1, Math.min(dpr, Math.sqrt(7e6 / Math.max(1, r.width * r.height))));
  }
  // device px per tile for a zoom value
  T(z = this.zoom) { return z * PIX * this.res(); }
  zoomFromT(t) { return t / (PIX * this.res()); }
  levels() {
    const r = this.rect, rs = this.res();
    const fit = Math.min((r.width * rs) / this.W, (r.height * rs) / this.H);
    const L = LEVELS.filter((t) => t > fit * 1.05);
    return [fit, ...L];
  }
  zoomStep(d, ax, ay) {
    if (!this.cv) return;
    const L = this.levels(), cur = this.T(this.zt);
    let i = L.findIndex((t) => t >= cur - 1e-6);
    if (i < 0) i = L.length - 1;
    if (Math.abs(L[i] - cur) > 1e-3 && d < 0) i++;
    const n = Math.max(0, Math.min(L.length - 1, i + d));
    this.setZoom(this.zoomFromT(L[n]), ax, ay);
  }
  setZoom(z, ax, ay) {
    this.zt = z;
    const r = this.rect;
    // keep the world point under the anchor (css px inside the canvas) fixed while gliding
    const sx = ax ?? r.width / 2, sy = ay ?? r.height / 2;
    this.anchor = { sx, sy, ...this.screenToWorld(sx, sy) };
    this.pan = null;
  }
  focus(x, y) { this.pan = { x, y }; }
  screenToWorld(sx, sy) {
    const r = this.rect || this.cv.getBoundingClientRect();
    const t = this.zoom * PIX;
    return { x: this.cx + (sx - r.width / 2) / t, y: this.cy + (sy - r.height / 2) / t };
  }

  attach(cv, tip, ui) {
    this.cv = cv; this.tip = tip; this.ui = ui;
    const P = this.g.player;
    this.cx = P.x; this.cy = P.z;
    this.rect = cv.getBoundingClientRect();
    this.zoom = this.zt = this.zoomFromT(this.levels().reduce((a, t) => (Math.abs(t - 4 * this.res()) < Math.abs(a - 4 * this.res()) ? t : a), 1));
    this.anchor = null; this.pan = null; this.highlight = null; this.mouse = null;
    this.lastT = null; this._cx = undefined;
    const pts = new Map();
    let drag = null, pinch = null;
    const local = (e) => { const r = this.rect; return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, local(e));
      if (pts.size === 1) { const p = local(e); drag = { x: p.x, y: p.y, cx: this.cx, cy: this.cy, moved: false }; this.mouse = p; this.pan = null; }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoom };
        drag = null;
      }
    };
    cv.onpointermove = (e) => {
      const p = local(e);
      if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
      if (pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const L = this.levels();
        const z = Math.max(this.zoomFromT(L[0]), Math.min(this.zoomFromT(L[L.length - 1]), pinch.z * (d / Math.max(1, pinch.d))));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const w = this.screenToWorld(mx, my);
        this.zoom = this.zt = z;
        const t = z * PIX;
        this.cx = w.x - (mx - this.rect.width / 2) / t; this.cy = w.y - (my - this.rect.height / 2) / t;
        this.anchor = null;
        return;
      }
      if (drag) {
        const dx = p.x - drag.x, dy = p.y - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 5) { drag.moved = true; cv.classList.add("dragging"); }
        if (drag.moved) { const t = this.zoom * PIX; this.cx = drag.cx - dx / t; this.cy = drag.cy - dy / t; this.anchor = null; }
      }
      this.mouse = p;
    };
    const end = (e) => {
      pts.delete(e.pointerId);
      if (pinch) { if (pts.size < 2) { pinch = null; this.zoomStep(0); } return; }
      if (drag && !drag.moved && e.type === "pointerup") { this.mouse = local(e); this.pick(); this.click(); }
      drag = null;
      cv.classList.remove("dragging");
      if (e.pointerType !== "mouse") this.mouse = null;
    };
    cv.onpointerup = end; cv.onpointercancel = end;
    cv.onpointerleave = (e) => { if (e.pointerType === "mouse" && !drag) this.mouse = null; };
    let wheelAcc = 0;
    cv.onwheel = (e) => {
      e.preventDefault();
      const p = local(e);
      // trackpads send many small deltas: accumulate into whole steps
      wheelAcc += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      if (Math.abs(wheelAcc) < 40) return;
      const d = wheelAcc < 0 ? 1 : -1;
      wheelAcc = 0;
      this.zoomStep(d, p.x, p.y);
    };
    this.ro = new ResizeObserver(() => { this.rect = cv.getBoundingClientRect(); });
    this.ro.observe(cv);
  }
  detach() {
    if (this.cv) { this.cv.onpointerdown = this.cv.onpointermove = this.cv.onpointerup = this.cv.onpointercancel = this.cv.onpointerleave = this.cv.onwheel = null; }
    this.ro?.disconnect(); this.ro = null;
    this.cv = null; this.tip = null; this.hover = null; this.highlight = null;
  }

  click() {
    const v = this.hover;
    const g = this.g;
    if (!v) {
      if (!this.mouse) return;
      const w = this.screenToWorld(this.mouse.x, this.mouse.y);
      if (w.x < 0 || w.y < 0 || w.x >= this.W || w.y >= this.H) return;
      g.setWaypoint({ x: w.x, y: w.y, village: "Your mark", npcName: "" });
      this.ui.toast("Waypoint set", "Follow the marker on your minimap.", this.ui.kit.icon("map_pin", 22));
      return;
    }
    if (g.state.attuned.has(v.id)) {
      this.ui.closeMap();
      g.fastTravel(v);
    } else {
      g.setWaypoint({ x: v.x, y: v.y + 2, village: g.villageName(v), npcName: "" });
      this.ui.toast("Waypoint set", g.villageName(v), this.ui.kit.icon("map_pin", 22));
    }
  }

  // nearest settlement to the pointer (generous hit area so small markers are easy to hit)
  pick() {
    this.hover = null;
    if (!this.mouse || !this.cv) return;
    const t = this.zoom * PIX;
    const w = this.screenToWorld(this.mouse.x, this.mouse.y);
    let best = null, bd = Infinity;
    const lim = Math.max(18 / t, 0);
    for (const s of this.g.world.settlements) {
      const d = Math.hypot(s.x - w.x, s.y - w.y);
      const r = Math.max(lim, Math.min(s.r || 0, 40 / t));
      if (d < r && d < bd) { bd = d; best = s; }
    }
    this.hover = best;
  }

  sprite(name) {
    const k = this.ui?.kit || this.g.ui?.kit;
    return k && k.sprite(name) && k.img ? { s: k.sprite(name), img: k.img } : null;
  }

  // draw the big map
  draw(time) {
    const cv = this.cv;
    if (!cv) return;
    const dt = this.lastT == null ? 1 / 60 : Math.min(0.1, Math.max(0, time - this.lastT));
    this.lastT = time;
    const r = this.rect || (this.rect = cv.getBoundingClientRect());
    if (r.width < 2 || r.height < 2) return;
    const rs = this.res();
    const Wc = Math.round(r.width * rs), Hc = Math.round(r.height * rs);
    if (cv.width !== Wc || cv.height !== Hc) { cv.width = Wc; cv.height = Hc; }
    // main.js pans with the keyboard by moving cx/cy directly: that wins over any glide
    if (this._cx !== undefined && (Math.abs(this._cx - this.cx) > 1e-6 || Math.abs(this._cy - this.cy) > 1e-6)) { this.pan = null; this.anchor = null; }
    // glide zoom toward the target, keeping the anchor still
    if (Math.abs(this.zoom - this.zt) > 1e-4) {
      const k = 1 - Math.exp(-dt * 14);
      this.zoom += (this.zt - this.zoom) * k;
      if (Math.abs(this.zoom - this.zt) < this.zt * 0.004) this.zoom = this.zt;
      if (this.anchor) { const t = this.zoom * PIX; this.cx = this.anchor.x - (this.anchor.sx - r.width / 2) / t; this.cy = this.anchor.y - (this.anchor.sy - r.height / 2) / t; }
    } else this.anchor = null;
    if (this.pan) {
      const k = 1 - Math.exp(-dt * 7);
      this.cx += (this.pan.x - this.cx) * k; this.cy += (this.pan.y - this.cy) * k;
      if (Math.hypot(this.pan.x - this.cx, this.pan.y - this.cy) < 0.05) this.pan = null;
    }
    this.cx = Math.max(0, Math.min(this.W, this.cx)); this.cy = Math.max(0, Math.min(this.H, this.cy));
    this._cx = this.cx; this._cy = this.cy;
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const z = this.zoom * PIX * rs; // device px per tile
    // snap the origin to whole device pixels at rest so texels never shimmer
    let x0 = this.cx - Wc / 2 / z, y0 = this.cy - Hc / 2 / z;
    x0 = Math.round(x0 * z) / z; y0 = Math.round(y0 * z) / z;
    const vw = Wc / z, vh = Hc / z;
    ctx.fillStyle = "#1d4f7a"; ctx.fillRect(0, 0, Wc, Hc);
    // draw only the part of the world that is inside the view (drawImage dislikes out of range rects)
    const sx0 = Math.max(0, Math.floor(x0)), sy0 = Math.max(0, Math.floor(y0));
    const sx1 = Math.min(this.W, Math.ceil(x0 + vw)), sy1 = Math.min(this.H, Math.ceil(y0 + vh));
    if (sx1 > sx0 && sy1 > sy0) ctx.drawImage(this.base, sx0, sy0, sx1 - sx0, sy1 - sy0, (sx0 - x0) * z, (sy0 - y0) * z, (sx1 - sx0) * z, (sy1 - sy0) * z);
    this.layers(ctx, x0, y0, vw, vh, Wc, Hc, z, time, true);
    this.pick();
    this.markers(ctx, x0, y0, Wc, Hc, z, time, rs);
    this.drawTip(r);
    this.cv.style.cursor = this.hover ? "pointer" : "";
  }

  layers(ctx, x0, y0, vw, vh, Wc, Hc, z, time, big) {
    const g = this.g;
    // water shimmer: pattern clipped to the water mask
    const t = this.tmp;
    if (t.width !== Wc || t.height !== Hc) { t.width = Wc; t.height = Hc; }
    const tg = t.getContext("2d");
    tg.imageSmoothingEnabled = false;
    tg.globalCompositeOperation = "source-over";
    tg.clearRect(0, 0, Wc, Hc);
    tg.save();
    const ps = Math.max(1, Math.round(z));
    tg.scale(ps, ps);
    const pat = tg.createPattern(this.glint, "repeat");
    const off = (time * 3) % 32;
    tg.translate(-((x0 * z / ps) % 32) + off, -((y0 * z / ps) % 32) + off * 0.5);
    tg.fillStyle = pat;
    tg.fillRect(-64, -64, Wc / ps + 128, Hc / ps + 128);
    tg.restore();
    tg.globalCompositeOperation = "destination-in";
    tg.drawImage(this.waterMask, x0, y0, vw, vh, 0, 0, Wc, Hc);
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 1.7);
    ctx.drawImage(t, 0, 0);
    ctx.globalAlpha = 1;
    // drifting cloud shadows
    ctx.save();
    const cs = 4 * z; // cloud texel = 4 tiles
    const pat2 = ctx.createPattern(this.clouds, "repeat");
    const wx = time * 1.2, wy = time * 0.5;
    ctx.translate(-(((x0 + wx) * z) % (128 * cs)), -(((y0 + wy) * z) % (128 * cs)));
    ctx.scale(cs, cs);
    ctx.fillStyle = pat2;
    ctx.fillRect(-128, -128, Wc / cs + 256, Hc / cs + 256);
    ctx.restore();
    // night tint
    const night = g.clock.night;
    if (night > 0.02) { ctx.fillStyle = `rgba(16,24,60,${night * 0.45})`; ctx.fillRect(0, 0, Wc, Hc); }
    // villagers: every one of them, moving along their day
    const npcs = g.npcs.list;
    if (!big) {
      // minimap: only villagers of the settlements in view (a few dozen), not all of them
      const md = this.miniDots || (this.miniDots = []);
      md.length = 0;
      const hr = g.clock.hour, rain = g.weather.raining;
      for (const s of g.world.settlements) {
        if (s.x + s.r < x0 - 4 || s.y + s.r < y0 - 4 || s.x - s.r > x0 + vw + 4 || s.y - s.r > y0 + vh + 4) continue;
        for (const p of g.npcs.rosterOf(s.id)) {
          if (p.active) { if (!p.hidden) md.push(p.x, p.z); continue; }
          const a = g.npcs.approxPos(p, hr, rain);
          if (a.kind !== "sleep") md.push(a.x, a.y);
        }
      }
      ctx.fillStyle = night > 0.5 ? "#ffe08a" : "#ffd25a";
      for (let i = 0; i < md.length; i += 2) {
        const sx = (md[i] - x0) * z, sy = (md[i + 1] - y0) * z;
        if (sx < 0 || sy < 0 || sx > Wc || sy > Hc) continue;
        ctx.fillRect(sx | 0, sy | 0, 1, 1);
      }
      return;
    }
    this.dotsT -= 1;
    if (this.dotsT <= 0 || this.dots.length !== npcs.length * 2) {
      this.dotsT = 2;
      if (this.dots.length !== npcs.length * 2) this.dots = new Float32Array(npcs.length * 2);
      const hr = g.clock.hour, rain = g.weather.raining;
      for (let i = 0; i < npcs.length; i++) {
        const p = npcs[i];
        if (p.active) { this.dots[i * 2] = p.hidden ? -1 : p.x; this.dots[i * 2 + 1] = p.z; continue; }
        const a = g.npcs.approxPos(p, hr, rain);
        if (a.kind === "sleep") { this.dots[i * 2] = -1; continue; }
        this.dots[i * 2] = a.x; this.dots[i * 2 + 1] = a.y;
      }
    }
    const dsz = big ? Math.max(1, Math.min(Math.round(z * 0.5), Math.round(4 * this.res()))) : 1;
    if (big && dsz >= 2) {
      ctx.fillStyle = "rgba(40,24,8,0.55)";
      for (let i = 0; i < npcs.length; i++) {
        const x = this.dots[i * 2];
        if (x < 0) continue;
        const sx = (x - x0) * z, sy = (this.dots[i * 2 + 1] - y0) * z;
        if (sx < -4 || sy < -4 || sx > Wc || sy > Hc) continue;
        ctx.fillRect((sx | 0) - 1, (sy | 0) - 1, dsz + 2, dsz + 2);
      }
    }
    ctx.fillStyle = night > 0.5 ? "#ffe08a" : "#ffd25a";
    for (let i = 0; i < npcs.length; i++) {
      const x = this.dots[i * 2];
      if (x < 0) continue;
      const sx = (x - x0) * z, sy = (this.dots[i * 2 + 1] - y0) * z;
      if (sx < 0 || sy < 0 || sx > Wc || sy > Hc) continue;
      ctx.fillRect(sx | 0, sy | 0, dsz, dsz);
    }
  }

  // villages, wayshrines, waypoint, player and labels (big map, device pixels)
  markers(ctx, x0, y0, Wc, Hc, z, time, rs) {
    const g = this.g;
    const kit = this.ui.kit;
    const S = g.world.settlements;
    const u = Math.max(1, Math.round(kit.s * rs)); // one "ui pixel" in device px
    const fs = Math.round(15 * kit.s * rs);
    ctx.font = `600 ${fs}px "Pixelify Sans", system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    const labels = [];
    const near = z >= 3 * rs;
    for (const s of S) {
      const sx = Math.round((s.x - x0) * z), sy = Math.round((s.y - y0) * z);
      if (sx < -80 || sy < -60 || sx > Wc + 80 || sy > Hc + 60) continue;
      const att = g.state.attuned.has(s.id), vis = g.state.visited.has(s.id);
      const hot = this.hover === s || this.highlight === s;
      const m = (att ? 5 : 4) * u + (hot ? u : 0);
      if (att) {
        // wayshrine: a glowing diamond with a soft pulse
        const pulse = 0.5 + 0.5 * Math.sin(time * 3 + s.id);
        ctx.fillStyle = `rgba(127,247,255,${0.18 + 0.2 * pulse})`;
        this.diamond(ctx, sx, sy, m + 3 * u + Math.round(pulse * 2 * u));
        ctx.fillStyle = "#0b2a33"; this.diamond(ctx, sx, sy, m + u);
        ctx.fillStyle = "#7ff7ff"; this.diamond(ctx, sx, sy, m);
        ctx.fillStyle = "#e9ffff"; this.diamond(ctx, sx, sy - Math.round(m / 3), Math.max(1, Math.round(m / 3)));
      } else {
        ctx.fillStyle = "#1a120c"; ctx.fillRect(sx - m - u, sy - m - u, (m + u) * 2, (m + u) * 2);
        ctx.fillStyle = vis ? "#fff1cf" : "rgba(255,255,255,0.55)";
        ctx.fillRect(sx - m, sy - m, m * 2, m * 2);
        if (!vis) { ctx.fillStyle = "#1a120c"; ctx.fillRect(sx - u, sy - u, u * 2, u * 2); }
      }
      if (hot) { ctx.strokeStyle = "#ffe08a"; ctx.lineWidth = 2 * u; ctx.strokeRect(sx - m - 4 * u, sy - m - 4 * u, (m + 4 * u) * 2, (m + 4 * u) * 2); }
      if (vis || near || hot) labels.push({ s, sx, sy: sy - m - 4 * u, text: vis ? g.villageName(s) : "?", pri: hot ? 3 : att ? 2 : vis ? 1 : 0, att, hot });
    }
    // labels: most important first, skip any that would collide
    labels.sort((a, b) => b.pri - a.pri);
    const placed = [];
    const pad = 3 * u;
    for (const L of labels) {
      const w = ctx.measureText(L.text).width;
      const box = { x: L.sx - w / 2 - pad, y: L.sy - fs - pad, w: w + pad * 2, h: fs + pad * 2 };
      if (!L.hot && placed.some((b) => box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y)) continue;
      placed.push(box);
      L.box = box;
    }
    for (const L of labels) {
      if (!L.box) continue;
      const b = L.box;
      ctx.fillStyle = L.hot ? "rgba(20,14,8,0.92)" : "rgba(14,20,28,0.72)";
      ctx.fillRect(Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h));
      ctx.fillStyle = L.hot ? "#ffe08a" : L.att ? "#b9fbff" : L.text === "?" ? "#d8d2c4" : "#fff6dc";
      ctx.fillText(L.text, Math.round(L.sx), Math.round(L.sy - pad * 0.9));
    }
    // waypoint pin
    const wp = g.state.waypoint;
    if (wp) {
      const sx = Math.round((wp.x - x0) * z), sy = Math.round((wp.y - y0) * z);
      const sp = this.sprite("map_pin");
      const bob = Math.round((Math.sin(time * 4) * 0.5 + 0.5) * 3 * u);
      if (sp) {
        const k = Math.max(2, Math.round(2 * kit.s * rs));
        ctx.drawImage(sp.img, sp.s.x, sp.s.y, sp.s.w, sp.s.h, sx - (sp.s.ax ?? 5) * k, sy - (sp.s.ay ?? 14) * k - bob, sp.s.w * k, sp.s.h * k);
      } else { ctx.fillStyle = "#ff3b5c"; ctx.fillRect(sx - 4 * u, sy - 10 * u - bob, 8 * u, 8 * u); }
    }
    // player: white marker with a dark rim and an expanding ring
    const P = g.player;
    const px = Math.round((P.x - x0) * z), py = Math.round((P.z - y0) * z);
    const ph = (time % 1.6) / 1.6;
    ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - ph)})`;
    ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.arc(px, py, (5 + ph * 14) * u, 0, Math.PI * 2); ctx.stroke();
    const pz = 4 * u;
    ctx.fillStyle = "#14100c"; ctx.fillRect(px - pz - u, py - pz - u, (pz + u) * 2, (pz + u) * 2);
    ctx.fillStyle = Math.sin(time * 5) > -0.6 ? "#ffffff" : "#ff7a95";
    ctx.fillRect(px - pz, py - pz, pz * 2, pz * 2);
  }
  diamond(ctx, x, y, r) {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
  }

  drawTip(r) {
    const tip = this.tip, g = this.g;
    if (!tip) return;
    const s = this.hover;
    if (!s || !this.mouse) { if (!tip._hid) { tip.classList.add("hidden"); tip._hid = true; tip._k = null; } return; }
    const att = g.state.attuned.has(s.id), vis = g.state.visited.has(s.id);
    const key = s.id + "|" + att + vis;
    if (tip._k !== key) {
      tip._k = key;
      const k = this.ui.kit;
      tip.innerHTML = "";
      const met = vis ? (s.entries || []).filter((i) => g.entries[i] && g.state.discovered.has(g.entries[i].id)).length : 0;
      const head = document.createElement("div"); head.className = "th";
      head.append(k.catIcon(s.cat, 22));
      const nm = document.createElement("b"); nm.textContent = vis ? g.villageName(s) : `Unexplored ${s.camp ? "camp" : "village"}`;
      head.append(nm);
      const sub = document.createElement("span"); sub.className = "ts";
      sub.textContent = vis ? `${CATS[s.cat].name} · ${(s.entries || []).length} practices · ${met} met` : "Nobody here knows you yet.";
      const act = document.createElement("span"); act.className = "ta" + (att ? " go" : "");
      act.textContent = att ? "Click to travel here" : "Click to set a waypoint";
      tip.append(head, sub, act);
    }
    if (tip._hid) { tip.classList.remove("hidden"); tip._hid = false; }
    // keep the tip inside the view; flip below or left near edges
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = this.mouse.x + 18, y = this.mouse.y - th - 14;
    if (x + tw > r.width - 8) x = this.mouse.x - tw - 18;
    if (y < 8) y = this.mouse.y + 22;
    x = Math.max(8, Math.min(r.width - tw - 8, x)); y = Math.max(8, Math.min(r.height - th - 8, y));
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // minimap: 61x61 canvas, 1 px per tile around the player, north up
  drawMini(ctx, time) {
    const g = this.g, P = g.player;
    const Wc = ctx.canvas.width, Hc = ctx.canvas.height;
    const z = 1;
    const x0 = Math.round(P.x) - Wc / 2, y0 = Math.round(P.z) - Hc / 2;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#1d4f7a"; ctx.fillRect(0, 0, Wc, Hc);
    ctx.drawImage(this.base, x0, y0, Wc, Hc, 0, 0, Wc, Hc);
    this.layers(ctx, x0, y0, Wc, Hc, Wc, Hc, z, time, false);
    for (const s of g.world.settlements) {
      const sx = Math.round(s.x - x0), sy = Math.round(s.y - y0);
      if (sx < -2 || sy < -2 || sx > Wc + 2 || sy > Hc + 2) continue;
      const att = g.state.attuned.has(s.id);
      ctx.fillStyle = "#1a120c"; ctx.fillRect(sx - 2, sy - 2, 4, 4);
      ctx.fillStyle = att ? "#7ff7ff" : g.state.visited.has(s.id) ? "#fff1cf" : "rgba(255,255,255,0.6)";
      ctx.fillRect(sx - 1, sy - 1, 2, 2);
    }
    const wp = g.state.waypoint;
    if (wp) {
      // waypoint: on the map if near, else an edge arrow pointing to it
      let sx = wp.x - x0, sy = wp.y - y0;
      const cx = Wc / 2, cy = Hc / 2, dx = sx - cx, dy = sy - cy, d = Math.hypot(dx, dy), R = Wc / 2 - 4;
      if (d > R) { sx = cx + (dx / d) * R; sy = cy + (dy / d) * R; }
      const on = Math.sin(time * 6) > -0.4;
      ctx.fillStyle = "#1a120c"; ctx.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 5, 5);
      ctx.fillStyle = on ? "#ff3b5c" : "#ff8aa0"; ctx.fillRect(Math.round(sx) - 1, Math.round(sy) - 1, 3, 3);
    }
    const px = Math.floor(Wc / 2), py = Math.floor(Hc / 2);
    ctx.fillStyle = "#14100c"; ctx.fillRect(px - 2, py - 2, 5, 5);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(px - 1, py - 1, 3, 3);
  }
}
