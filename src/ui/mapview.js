// The live pixel map. 1 texel per tile, integer zoom, pan/zoom, and everything moves:
// water shimmers, cloud shadows drift, every villager is a dot walking their real schedule,
// the sky tints with the time of day. Also used for the HUD minimap.
import { CATS, F_WATER, F_BUILDING } from "../defs.js";

const PIX = 2; // css pixels per map pixel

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
      let v = vn(x / 32, y / 32, 32) * 0.6 + vn(x / 16, y / 16, 16) * 0.3 + vn(x / 8, y / 8, 8) * 0.1;
      const a = v > 0.62 ? 70 : v > 0.56 ? 40 : 0;
      const o = (y * 128 + x) * 4; cd.data[o] = 10; cd.data[o + 1] = 20; cd.data[o + 2] = 40; cd.data[o + 3] = a;
    }
    cg.putImageData(cd, 0, 0);
    this.clouds = cl;
    this.tmp = document.createElement("canvas");
    this.cx = W.W / 2; this.cy = W.H / 2; this.zoom = 1;
    this.dotsT = 0; this.dots = new Float32Array(0);
    this.hover = null;
  }

  attach(cv, tip, ui) {
    this.cv = cv; this.tip = tip; this.ui = ui;
    const P = this.g.player;
    this.cx = P.x; this.cy = P.z;
    const rect = cv.getBoundingClientRect();
    this.fitZoom = Math.min(rect.width / PIX / this.W, rect.height / PIX / this.H);
    this.zoom = 2;
    let drag = null;
    cv.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy, moved: false }; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = (e) => {
      const r = cv.getBoundingClientRect();
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        this.cx = drag.cx - dx / PIX / this.zoom; this.cy = drag.cy - dy / PIX / this.zoom;
      }
      this.mouse = { x: (e.clientX - r.left), y: (e.clientY - r.top) };
    };
    cv.onpointerup = (e) => { if (drag && !drag.moved) this.click(); drag = null; };
    cv.onpointerleave = () => { this.mouse = null; };
    cv.onwheel = (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.25 : 0.8;
      this.zoom = Math.max(this.fitZoom * 0.9, Math.min(8, this.zoom * f));
    };
  }
  detach() { if (this.cv) { this.cv.onpointerdown = this.cv.onpointermove = this.cv.onpointerup = this.cv.onwheel = null; } this.cv = null; }

  screenToWorld(sx, sy) {
    const r = this.cv.getBoundingClientRect();
    return { x: this.cx + (sx - r.width / 2) / PIX / this.zoom, y: this.cy + (sy - r.height / 2) / PIX / this.zoom };
  }

  click() {
    const v = this.hover;
    if (!v) return;
    const g = this.g;
    if (g.state.attuned.has(v.id)) {
      this.ui.closeMap();
      g.fastTravel(v);
    } else {
      g.setWaypoint({ x: v.x, y: v.y + 2, village: g.villageName(v), npcName: "" });
      this.ui.toast("Waypoint set", g.villageName(v), this.ui.kit.icon("map_pin", 24));
    }
  }

  // draw the big map; dt for animation
  draw(time) {
    const cv = this.cv;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    // render at half resolution and upscale with crisp pixels: the map is pixel art too
    const Wc = Math.max(1, Math.round(r.width / PIX)), Hc = Math.max(1, Math.round(r.height / PIX));
    if (cv.width !== Wc || cv.height !== Hc) { cv.width = Wc; cv.height = Hc; }
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const z = this.zoom;
    // view rect in world tiles
    const vw = Wc / z, vh = Hc / z;
    const x0 = this.cx - vw / 2, y0 = this.cy - vh / 2;
    ctx.fillStyle = "#1d4f7a"; ctx.fillRect(0, 0, Wc, Hc);
    ctx.drawImage(this.base, x0, y0, vw, vh, 0, 0, Wc, Hc);
    this.layers(ctx, x0, y0, vw, vh, Wc, Hc, z, time, true);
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
    ctx.translate(-((x0 + wx) * z) % (128 * cs), -((y0 + wy) * z) % (128 * cs));
    ctx.scale(cs, cs);
    ctx.fillStyle = pat2;
    ctx.fillRect(-128, -128, Wc / cs + 256, Hc / cs + 256);
    ctx.restore();
    // night tint
    const night = g.clock.night;
    if (night > 0.02) { ctx.fillStyle = `rgba(16,24,60,${night * 0.45})`; ctx.fillRect(0, 0, Wc, Hc); }
    // villages
    const S = g.world.settlements;
    const ds = Math.max(1, Math.round(z * 0.9));
    this.hover = null;
    const ms = this.mouse ? this.screenToWorld(this.mouse.x, this.mouse.y) : null;
    for (const s of S) {
      const sx = (s.x - x0) * z, sy = (s.y - y0) * z;
      if (sx < -40 || sy < -40 || sx > Wc + 40 || sy > Hc + 40) continue;
      const att = g.state.attuned.has(s.id), vis = g.state.visited.has(s.id);
      // wayshrine glow
      const pulse = 0.6 + 0.4 * Math.sin(time * 3 + s.id);
      ctx.fillStyle = att ? `rgba(127,247,255,${pulse})` : vis ? "rgba(255,240,200,0.9)" : "rgba(255,255,255,0.35)";
      const rs = Math.max(2, Math.round(z * 1.6));
      ctx.fillRect(Math.round(sx - rs / 2), Math.round(sy - rs / 2), rs, rs);
      if (ms && big && Math.abs(ms.x - s.x) < s.r && Math.abs(ms.y - s.y) < s.r) this.hover = s;
      if (big && (z > 1.6 || vis)) {
        ctx.font = `${z >= 3 ? 10 : 8}px "Pixelify Sans", monospace`;
        ctx.textAlign = "center";
        const name = vis ? g.villageName(s) : "?";
        ctx.fillStyle = "#000a"; ctx.fillText(name, sx + 1, sy - rs - 2);
        ctx.fillStyle = att ? "#bff" : "#fff6d8"; ctx.fillText(name, sx, sy - rs - 3);
      }
    }
    // villagers: every one of them, moving along their day
    this.dotsT -= 1;
    const npcs = g.npcs.list;
    if (this.dotsT <= 0 || this.dots.length !== npcs.length * 2) {
      this.dotsT = big ? 2 : 6;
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
    ctx.fillStyle = night > 0.5 ? "#ffe08a" : "#ffd25a";
    const dsz = big ? Math.max(1, Math.round(z * 0.6)) : 1;
    for (let i = 0; i < npcs.length; i++) {
      const x = this.dots[i * 2];
      if (x < 0) continue;
      const sx = (x - x0) * z, sy = (this.dots[i * 2 + 1] - y0) * z;
      if (sx < 0 || sy < 0 || sx > Wc || sy > Hc) continue;
      ctx.fillRect(sx | 0, sy | 0, dsz, dsz);
    }
    // waypoint
    const wp = g.state.waypoint;
    if (wp) {
      const sx = (wp.x - x0) * z, sy = (wp.y - y0) * z;
      ctx.fillStyle = "#ff3b5c"; const s2 = Math.max(3, Math.round(z * 1.8));
      ctx.fillRect(sx - s2 / 2, sy - s2 * 1.5 + Math.sin(time * 4) * 2, s2, s2);
    }
    // player
    const P = g.player;
    const px = (P.x - x0) * z, py = (P.z - y0) * z;
    const blink = Math.sin(time * 6) > -0.3;
    ctx.fillStyle = "#000"; const pz = Math.max(3, Math.round(z * 1.6));
    ctx.fillRect(px - pz / 2 - 1, py - pz / 2 - 1, pz + 2, pz + 2);
    ctx.fillStyle = blink ? "#fff" : "#ff5a7a";
    ctx.fillRect(px - pz / 2, py - pz / 2, pz, pz);
    // tooltip
    if (big && this.tip) {
      if (this.hover) {
        const s = this.hover, att = g.state.attuned.has(s.id), vis = g.state.visited.has(s.id);
        this.tip.classList.remove("hidden");
        const r = this.cv.getBoundingClientRect();
        this.tip.style.left = (this.mouse.x + (r.left - this.cv.parentElement.getBoundingClientRect().left)) + "px";
        this.tip.style.zIndex = 2;
        this.tip.style.top = (this.mouse.y + (r.top - this.cv.parentElement.getBoundingClientRect().top)) + "px";
        const key = s.id + "|" + att + vis;
        if (this.tip._k !== key) {
          this.tip._k = key;
          this.tip.textContent = vis ? `${g.villageName(s)} . ${CATS[s.cat].name} . ${s.entries.length} practices. ${att ? "Click to travel." : "Click to set a waypoint."}` : `Unexplored ${s.camp ? "camp" : "village"} . click to set a waypoint`;
        }
      } else this.tip.classList.add("hidden");
    }
  }

  // minimap: 67x67 canvas, 1 px per tile around the player, rotated never (north up)
  drawMini(ctx, time) {
    const g = this.g, P = g.player;
    const Wc = ctx.canvas.width, Hc = ctx.canvas.height;
    const z = 1;
    const x0 = P.x - Wc / 2, y0 = P.z - Hc / 2;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#1d4f7a"; ctx.fillRect(0, 0, Wc, Hc);
    ctx.drawImage(this.base, x0, y0, Wc, Hc, 0, 0, Wc, Hc);
    this.layers(ctx, x0, y0, Wc, Hc, Wc, Hc, z, time, false);
  }
}
