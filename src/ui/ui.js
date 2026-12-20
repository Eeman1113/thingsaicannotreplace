// DOM UI layered over the canvas. Pixel art comes from the UI atlas (cropped to data URLs and
// scaled by whole device pixels so it stays crisp), text uses a hyperlegible web font with a pixel
// display face for titles. No framework, minimal DOM churn per frame.
import { CATS } from "../defs.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
export { h, $ };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// game strings use " . " as a separator; show a proper middle dot
const pretty = (s) => String(s ?? "").replace(/ \. /g, " · ");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmt = (n) => n.toLocaleString("en-US");

// tiny 2px-stroke glyphs for key caps the atlas does not have (drawn in the same style as its caps)
const GLYPHS = {
  l: ["XX....", "XX....", "XX....", "XX....", "XX....", "XX....", "XXXXXX"],
  "+": ["......", "..XX..", "..XX..", "XXXXXX", "..XX..", "..XX..", "......"],
  "-": ["......", "......", "......", "XXXXXX", "......", "......", "......"],
  "?": ["XXXXX.", "....XX", "....XX", "..XXX.", "..XX..", "......", "..XX.."],
};

export class UIKit {
  constructor(assets) {
    this.a = assets;
    this.cache = new Map();
    this.extra = {};
    const img = assets.uiImg, json = assets.uiJson;
    this.img = img; this.json = json;
    this.metrics();
    const root = document.documentElement.style;
    const set = (v, name) => { const u = this.url(name, 1); if (u) root.setProperty(v, `url(${u})`); };
    set("--panel-parch", "panel_parchment");
    set("--panel-glass", "panel_glass");
    set("--btn-normal", "button_normal");
    set("--btn-hover-src", "button_hover");
    set("--btn-pressed-src", "button_pressed");
    set("--bar-frame", "bar_frame");
    set("--bar-fill", "bar_fill");
    for (const ch of Object.keys(GLYPHS)) this.makeKey(ch);
    // match flat fills (detail pages, sticky bars) to the parchment art exactly
    const pp = json && json.sprites.panel_parchment;
    if (pp && img) {
      try {
        const c = document.createElement("canvas"); c.width = c.height = 1;
        const g = c.getContext("2d"); g.drawImage(img, pp.x + (pp.w >> 1), pp.y + (pp.h >> 1), 1, 1, 0, 0, 1, 1);
        const d = g.getImageData(0, 0, 1, 1).data;
        if (d[3] > 200) root.setProperty("--parch-fill", `rgb(${d[0]},${d[1]},${d[2]})`);
      } catch (e) { /* tainted canvas: keep the default */ }
    }
  }

  // one place decides how big the UI is: root font size and the integer art pixel size
  metrics() {
    const w = window.innerWidth, hh = window.innerHeight;
    const m = Math.min(w / 1.6, hh);
    const fs = Math.max(15, Math.min(30, Math.round(8.5 + m * 0.0091)));
    this.fs = fs;
    this.s = fs / 18;
    this.dpr = window.devicePixelRatio || 1;
    this.px = fs >= 27 ? 4 : fs >= 21 ? 3 : 2;
    const r = document.documentElement;
    r.style.fontSize = fs + "px";
    r.style.setProperty("--px", this.px + "px");
  }
  // css size for `n` art pixels at the largest whole device-pixel scale that keeps it near `target` css px
  snap(n, target) {
    const k = Math.max(1, Math.round((target * this.dpr) / n));
    return (n * k) / this.dpr;
  }

  sprite(name) { return (this.json && this.json.sprites[name]) || this.extra[name]; }
  url(name, scale = 1) {
    const key = name + "@" + scale;
    if (this.cache.has(key)) return this.cache.get(key);
    const s = this.json && this.json.sprites[name];
    if (!s || !this.img) return null;
    const c = document.createElement("canvas");
    c.width = s.w * scale; c.height = s.h * scale;
    const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
    g.drawImage(this.img, s.x, s.y, s.w, s.h, 0, 0, s.w * scale, s.h * scale);
    const u = c.toDataURL();
    this.cache.set(key, u);
    return u;
  }
  makeKey(ch) {
    const b = this.json && this.json.sprites.key_e;
    if (!b || !this.img) return;
    const c = document.createElement("canvas"); c.width = b.w; c.height = b.h;
    const g = c.getContext("2d");
    g.drawImage(this.img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    g.fillStyle = "#dcd8c7"; g.fillRect(2, 2, 9, 8);
    g.fillStyle = "#3a2230";
    GLYPHS[ch].forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === "X") g.fillRect(4 + x, 3 + y, 1, 1); });
    const name = "key_" + ch;
    this.extra[name] = { w: b.w, h: b.h };
    this.cache.set(name + "@1", c.toDataURL());
  }
  // size: design px at a 1080p screen; scaled with the UI and snapped to whole device pixels
  sized(e) {
    const s = this.sprite(e.dataset.n);
    if (!s) return e;
    const hh = this.snap(s.h, +e.dataset.sz * this.s);
    e.style.width = (s.w * hh) / s.h + "px";
    e.style.height = hh + "px";
    return e;
  }
  icon(name, size = 32, cls = "icon") {
    if (!this.sprite(name) && this.sprite("icon_" + name)) name = "icon_" + name;
    const u = this.url(name, 1);
    const e = h("span", { class: cls, "aria-hidden": "true", "data-n": name, "data-sz": size });
    if (u) e.style.backgroundImage = `url(${u})`;
    return this.sized(e);
  }
  key(k, size = 26) {
    const name = "key_" + k.toLowerCase();
    if (!this.sprite(name)) return h("span", { class: "kcap" }, k);
    const e = this.icon(name, size, "key");
    e.setAttribute("aria-hidden", "false");
    e.setAttribute("role", "img");
    e.setAttribute("aria-label", k);
    return e;
  }
  catIcon(ci, size = 32) {
    const big = size * this.s * this.dpr >= 28 && this.sprite("cat_" + CATS[ci].id + "_32");
    return this.icon("cat_" + CATS[ci].id + (big ? "_32" : ""), size);
  }
  refresh(root) { for (const e of root.querySelectorAll("[data-n]")) this.sized(e); }
}

// ---------------------------------------------------------------------------------------------
export class UI {
  constructor(game) {
    this.g = game;
    this.kit = new UIKit(game.assets);
    this.root = $("#ui");
    this.says = [];
    this.open = null; // "dialog" | "almanac" | "map" | "menu" | "title"
    this.bubbleLayer = h("div", { id: "bubbles", "aria-hidden": "true" });
    this.toastsEl = h("div", { id: "toasts", role: "status", "aria-live": "polite" });
    this.bannerEl = h("div", { id: "banner", "aria-live": "polite" }, h("div", { class: "b1" }), h("div", { class: "b2" }));
    this.root.append(this.bubbleLayer, this.toastsEl, this.bannerEl);
    let rt = 0;
    addEventListener("resize", () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => this.onResize()); });
    document.addEventListener("keydown", (e) => this.onKey(e), true);
    // remember whether the person navigates with the keyboard so focus rings only show for them
    addEventListener("pointerdown", () => document.documentElement.classList.remove("kbd"), true);
    addEventListener("keydown", (e) => { if (e.key === "Tab" || e.key.startsWith("Arrow")) document.documentElement.classList.add("kbd"); }, true);
  }

  onResize() {
    this.kit.metrics();
    this.kit.refresh(this.root);
    if (this.titleEl) this.layoutTitle();
    if (this.hud) this.layoutHUD();
  }

  sfx(name, v) { try { this.g.audio.sfx(name, v); } catch (e) { /* audio is optional */ } }

  // ---------------- keyboard: the game listens on window, we get first look on document ----------------
  onKey(e) {
    const k = e.key;
    const stop = () => { e.stopPropagation(); e.preventDefault(); };
    const top = this.menu || this.alm || this.mapEl || (this.open === "title" ? this.titleEl : null);
    if (k === "Tab" && top) { e.stopPropagation(); this.trap(e, top); return; }
    if (this.alm) { if (this.almKey && this.almKey(e)) stop(); return; }
    if (this.menu) {
      if (k === "ArrowDown" || k === "ArrowUp") { this.moveFocus(this.menu, k === "ArrowDown" ? 1 : -1, true); stop(); }
      else if (k === "Escape" && this.menuBack) { this.menuBack(); stop(); }
      return;
    }
    if (this.mapEl) { if (this.mapKey && this.mapKey(e)) stop(); return; }
    if (this.open === "title" && this.titleEl) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === "ArrowLeft" || k === "ArrowRight") { this.moveFocus(this.titleEl, k === "ArrowDown" || k === "ArrowRight" ? 1 : -1); stop(); }
      return;
    }
    if (this.dlg && this.dlgOffer) {
      if (k === "ArrowLeft" || k === "ArrowRight") { this.moveFocus(this.dlg, k === "ArrowRight" ? 1 : -1); stop(); }
      else if (k === "Enter" || k === " ") { const b = document.activeElement; if (b && this.dlg.contains(b) && b.tagName === "BUTTON") { b.click(); stop(); } }
    }
  }
  focusables(root) {
    return $$("button:not([disabled]), input, select, a[href], [tabindex='0']", root).filter((x) => x.offsetParent !== null && !x.closest(".hidden, [inert]"));
  }
  trap(e, root) {
    const f = this.focusables(root);
    if (!f.length) { e.preventDefault(); return; }
    const i = f.indexOf(document.activeElement);
    if (i < 0) { e.preventDefault(); f[0].focus(); return; }
    if (e.shiftKey && i === 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
  moveFocus(root, d, all) {
    const f = this.focusables(root).filter((x) => all ? x.tagName !== "DIV" : x.tagName === "BUTTON");
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    const n = f[(i < 0 ? (d > 0 ? 0 : f.length - 1) : (i + d + f.length) % f.length)];
    n.focus();
    this.sfx("sfx_ui_hover", 0.3);
  }
  button(label, fn, cls = "") {
    const b = h("button", { class: "btn " + cls, type: "button" }, label);
    b.addEventListener("click", (e) => { try { this.g.audio.unlock(); } catch (er) { /* */ } this.sfx("sfx_ui_select", 0.7); fn(e); });
    b.addEventListener("mouseenter", () => this.sfx("sfx_ui_hover", 0.3));
    return b;
  }
  closeBtn(fn, label) {
    const b = h("button", { class: "xbtn", type: "button", "aria-label": label, title: label }, h("span", { "aria-hidden": "true" }));
    b.addEventListener("click", fn);
    return b;
  }

  // ---------------- loading / title ----------------
  showLoading(text, p) {
    if (!this.loadEl) {
      this.loadEl = h("div", { id: "loading", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 },
        h("div", { class: "lt" }), h("div", { class: "bar" }, h("i")));
      this.root.append(this.loadEl);
    }
    $(".lt", this.loadEl).textContent = text;
    $(".bar i", this.loadEl).style.width = Math.round(p * 100) + "%";
    this.loadEl.setAttribute("aria-valuenow", Math.round(p * 100));
  }
  hideLoading() { this.loadEl?.remove(); this.loadEl = null; }

  showTitle({ hasSave, count, onBegin, onContinue, onNew }) {
    this.hideTitle();
    this.open = "title";
    const g = this.g;
    const logo = h("img", { src: g.assetsUrl("logo.png"), class: "px t2-logo", alt: "Things AI Cannot Replace", draggable: "false" });
    const shine = h("div", { class: "t2-shine", "aria-hidden": "true" });
    shine.style.webkitMaskImage = shine.style.maskImage = `url(${g.assetsUrl("logo_glow.png")})`;
    const items = [];
    if (hasSave) items.push(["Continue", onContinue], ["New Journey", onNew]);
    else items.push(["Begin", onBegin]);
    items.push(["The List", () => this.openAlmanac()], ["Settings", () => this.openMenu("settings")], ["Credits", () => this.openMenu("credits")]);
    const menu = h("nav", { class: "t2-menu", "aria-label": "Main menu" });
    let sel = 0;
    const btns = items.map(([label, fn], i) => {
      const b = h("button", { class: "t2-item", type: "button" }, h("span", { class: "t2-arrow", "aria-hidden": "true" }), h("span", { class: "t2-label" }, label));
      b.addEventListener("mouseenter", () => setSel(i, true));
      b.addEventListener("focus", () => setSel(i, false));
      b.addEventListener("click", () => { g.audio.unlock(); g.audio.sfx("sfx_ui_select", 0.7); fn(); });
      menu.append(b);
      return b;
    });
    const setSel = (i, sound) => {
      if (i === sel && btns[i].classList.contains("on")) return;
      sel = (i + btns.length) % btns.length;
      btns.forEach((b, k) => b.classList.toggle("on", k === sel));
      if (sound) g.audio.sfx("sfx_ui_blip", 0.25);
    };
    const press = h("div", { class: "t2-press" }, "Press any key");
    // the hook: typed out under the logo, one letter at a time
    const HOOK = "My job is gone. Is yours?";
    const hook = h("p", { class: "t2-hook", "aria-label": HOOK }, h("span", { class: "t2-typed" }), h("span", { class: "t2-caret", "aria-hidden": "true" }));
    const typed = $(".t2-typed", hook);
    let hi = 0;
    clearInterval(this._hookT);
    setTimeout(() => {
      this._hookT = setInterval(() => {
        if (!this.titleEl) { clearInterval(this._hookT); return; }
        hi++;
        typed.textContent = HOOK.slice(0, hi);
        if (hi >= HOOK.length) { clearInterval(this._hookT); hook.classList.add("done"); }
      }, HOOK[hi] === "." ? 260 : 70);
    }, 1500);
    const stage = h("main", { class: "t2-stage" }, h("h1", { class: "t2-logowrap" }, logo, shine), hook, press, menu);
    this.titleEl = h("div", { id: "title2" },
      h("div", { class: "t2-haze", "aria-hidden": "true" }),
      stage,
      h("div", { class: "t2-corner t2-left" }, h("b", {}, fmt(count)), " things only people can do"),
      h("div", { class: "t2-corner t2-right" }, "eeman1113 . 2026"));
    this.root.append(this.titleEl);
    // two beats: the world and the logo first, then the menu once you press something
    let awake = false;
    const wake = () => {
      if (awake || !this.titleEl) return;
      awake = true;
      g.audio.unlock();
      this.titleEl.classList.add("awake");
      setSel(0, false);
      setTimeout(() => btns[0]?.focus({ preventScroll: true }), 30);
    };
    this._titleKey = (e) => {
      if (this.open !== "title" || !this.titleEl) return;
      if (!awake) { if (!["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) { e.preventDefault(); wake(); } return; }
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { e.preventDefault(); setSel(sel + 1, true); btns[sel].focus({ preventScroll: true }); }
      else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") { e.preventDefault(); setSel(sel - 1, true); btns[sel].focus({ preventScroll: true }); }
      else if (e.key === "Enter" || e.key === " " || e.key === "e" || e.key === "E") { e.preventDefault(); btns[sel].click(); }
    };
    this._titleClick = () => wake();
    document.addEventListener("keydown", this._titleKey);
    this.titleEl.addEventListener("pointerdown", this._titleClick);
    this.layoutTitle();
  }
  layoutTitle() {
    const el = this.titleEl;
    if (!el) return;
    const k = this.kit, W = window.innerWidth, H = window.innerHeight, dpr = k.dpr || 1;
    // biggest whole-pixel scale for the 116x72 logo that leaves room for the menu
    const sc = Math.max(2, Math.floor(Math.min((W * 0.8 * dpr) / 116, (H * (H < 560 ? 0.34 : 0.42) * dpr) / 72)));
    const wrap = $(".t2-logowrap", el);
    wrap.style.width = (116 * sc) / dpr + "px"; wrap.style.height = (72 * sc) / dpr + "px";
  }
  hideTitle() {
    if (this._titleKey) { document.removeEventListener("keydown", this._titleKey); this._titleKey = null; }
    this.titleEl?.remove(); this.titleEl = null; if (this.open === "title") this.open = null;
  }

  // ---------------- HUD ----------------
  buildHUD() {
    const k = this.kit;
    this.hud?.remove();
    clearTimeout(this.hintT);
    const dial = h("canvas", { class: "dial px", width: 48, height: 46, "aria-hidden": "true" });
    this.hud = h("div", { id: "hud" },
      h("div", { class: "tl" },
        h("div", { class: "glass hcard clock", role: "status", "aria-label": "Time" },
          dial, h("div", { class: "ct" }, h("b", { class: "t" }), h("span", { class: "d" })), h("span", { class: "w" })),
        h("div", { class: "glass hcard place" }, h("span", { class: "pi" }), h("div", { class: "pt" }, h("b", { class: "pn" }), h("span", { class: "cat" })))),
      h("div", { class: "tr" },
        h("div", { class: "mini", "aria-hidden": "true" }, h("canvas", { width: 61, height: 61 }), h("span", { class: "frame", "data-n": "minimap_frame", "data-sz": 150, style: `background-image:url(${k.url("minimap_frame", 1)})` })),
        h("div", { class: "glass hcard count", title: "Practices you have met" }, k.icon("star", 20), h("b", { class: "c" }), h("span", { class: "of" }))),
      h("div", { class: "bl glass" },
        h("span", {}, k.key("W", 22), k.key("A", 22), k.key("S", 22), k.key("D", 22), "walk"),
        h("span", {}, k.key("Shift", 22), "run"), h("span", {}, k.key("E", 22), "talk"),
        h("span", {}, k.key("L", 22), "list"), h("span", {}, k.key("M", 22), "map"), h("span", {}, k.key("Esc", 22), "menu")));
    this.prompt = h("div", { id: "prompt", class: "glass hidden", role: "status" });
    this.promptOn = false; this._pk = null;
    this.root.append(this.hud, this.prompt);
    k.refresh(this.hud);
    this.mini = $(".mini canvas", this.hud);
    this.miniCtx = this.mini.getContext("2d");
    this.miniCtx.imageSmoothingEnabled = false;
    this.dial = dial.getContext("2d");
    this.dial.imageSmoothingEnabled = false;
    this._dialA = null;
    this.layoutHUD();
    // the controls hint is for the first minutes only
    this.hintT = setTimeout(() => $(".bl", this.hud || document)?.classList.add("faded"), 28000);
  }
  layoutHUD() {
    const k = this.kit, hud = this.hud;
    const mini = $(".mini", hud), fr = $(".frame", hud);
    const target = window.innerWidth < 640 ? 104 : 150;
    fr.dataset.sz = target;
    k.sized(fr);
    const sz = parseFloat(fr.style.width), u = sz / 76;
    mini.style.width = mini.style.height = sz + "px";
    Object.assign(this.mini.style, { left: 7 * u + "px", top: 7 * u + "px", width: 61 * u + "px", height: 61 * u + "px" });
    const dial = $(".dial", hud);
    const dh = k.snap(46, 44 * k.s);
    dial.style.height = dh + "px"; dial.style.width = (dh * 48) / 46 + "px";
    requestAnimationFrame(() => {
      if (!this.hud) return;
      const r = $(".tr", this.hud).getBoundingClientRect();
      const narrow = window.innerWidth < 640;
      const tl = $(".tl", this.hud).getBoundingClientRect();
      document.documentElement.style.setProperty("--toast-top", Math.round((narrow ? Math.max(r.bottom, tl.bottom) : r.bottom) + 12) + "px");
    });
  }
  hideHUD(v) { this.hud?.classList.toggle("hidden", v); this.prompt?.classList.toggle("hidden", v || !this.promptOn); }

  drawDial() {
    const ctx = this.dial, k = this.kit;
    const fr = k.sprite("dial_frame"), disc = k.sprite("dial_disc");
    if (!ctx || !fr || !disc || !k.img) return;
    const hour = this.g.clock?.hour ?? 12;
    const a = ((hour - 12) / 24) * Math.PI * 2;
    if (this._dialA !== null && Math.abs(a - this._dialA) < 0.02) return;
    this._dialA = a;
    const wnd = fr.window || { cx: 24, cy: 24, r: 18.6 };
    ctx.clearRect(0, 0, 48, 46);
    ctx.save();
    ctx.beginPath(); ctx.arc(wnd.cx, wnd.cy, wnd.r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(wnd.cx, wnd.cy); ctx.rotate(-a);
    ctx.drawImage(k.img, disc.x, disc.y, disc.w, disc.h, -disc.ax, -disc.ay, disc.w, disc.h);
    ctx.restore();
    ctx.drawImage(k.img, fr.x, fr.y, fr.w, fr.h, 0, 0, fr.w, fr.h);
  }

  updateHUD(st) {
    if (!this.hud) return;
    const k = this.kit;
    const clk = $(".clock", this.hud);
    this.drawDial();
    const d = `Day ${st.day}`;
    if (clk._d !== d) { $(".d", clk).textContent = d; clk._d = d; }
    if (clk._t !== st.time) { $(".t", clk).textContent = st.time; clk._t = st.time; clk.setAttribute("aria-label", `${d}, ${st.time}`); }
    const wk = st.weather;
    if (clk._w !== wk) { const w = $(".w", clk); w.innerHTML = ""; w.append(k.icon("weather_" + wk + "_32", 26)); w.title = wk === "rain" ? "Rain" : wk === "moon" ? "Clear night" : "Clear"; clk._w = wk; }
    const place = $(".place", this.hud);
    if (place._p !== st.place) {
      $(".pn", place).textContent = st.place;
      const c = $(".cat", place), pi = $(".pi", place);
      pi.innerHTML = "";
      if (st.placeCat >= 0) { pi.append(k.catIcon(st.placeCat, 32)); c.textContent = CATS[st.placeCat].name; }
      else { pi.append(k.icon("icon_map_32", 32)); c.textContent = st.biome && st.biome !== st.place ? st.biome : "The wilds"; }
      place._p = st.place;
    }
    if (this._found !== st.found) {
      this._found = st.found;
      $(".count .c", this.hud).textContent = fmt(st.found);
      $(".count .of", this.hud).textContent = `of ${fmt(st.total)} met`;
    }
  }

  setPrompt(text, sub) {
    if (!this.prompt) return;
    const key = text + "|" + sub;
    if (!text) { if (this.promptOn) { this.prompt.classList.add("hidden"); this.promptOn = false; } return; }
    if (this._pk !== key) {
      this.prompt.innerHTML = "";
      this.prompt.append(this.kit.key("E", 26), h("b", {}, text));
      if (sub) this.prompt.append(h("small", {}, pretty(sub)));
      this._pk = key;
    }
    if (!this.promptOn) { this.prompt.classList.remove("hidden"); this.promptOn = true; }
  }

  // speech bubbles/nameplates: pooled DOM elements positioned each frame
  bubbles(list) {
    const hide = !!(this.alm || this.mapEl || this.menu);
    while (this.says.length < list.length) { const e = h("div", { class: "say" }); this.bubbleLayer.append(e); this.says.push(e); }
    for (let i = 0; i < this.says.length; i++) {
      let b = hide ? null : list[i];
      const e = this.says[i];
      // on the title screen keep bubbles clear of the logo, tagline and menu
      if (b && this.titleEl) {
        const now = performance.now();
        if (!this._tbT || now - this._tbT > 500) { this._tbT = now; this._tb = $$(".logo-wrap, .tag, .menu, .foot", this.titleEl).map((x) => x.getBoundingClientRect()); }
        if (this._tb.some((r) => b.x + 130 > r.left && b.x - 130 < r.right && b.y > r.top - 10 && b.y - 60 < r.bottom)) b = null;
      }
      if (!b) { if (!e._hid) { e.style.display = "none"; e._hid = true; } continue; }
      if (e._hid) { e.style.display = ""; e._hid = false; }
      const key = (b.plate ? "p|" : "s|") + b.text + "|" + (b.sub || "");
      if (e._txt !== key) {
        e._txt = key;
        e.className = b.plate ? "nameplate" : "say";
        if (b.plate) e.innerHTML = `<b>${esc(b.text)}</b>${b.sub ? `<em>${esc(pretty(b.sub))}</em>` : ""}`;
        else e.textContent = b.text;
      }
      e.style.transform = `translate(${Math.round(b.x)}px, ${Math.round(b.y)}px) translate(-50%, -100%)`;
    }
  }

  toast(title, line, icon) {
    const t = h("div", { class: "toast glass" }, icon ? h("span", { class: "ti" }, icon) : null, h("div", { class: "tt" }, h("b", { class: "t1" }, pretty(title)), h("span", {}, pretty(line))));
    this.toastsEl.append(t);
    while (this.toastsEl.children.length > 3) this.toastsEl.firstChild.remove();
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 420); }, 4600);
  }
  banner(a, b) {
    $(".b1", this.bannerEl).textContent = pretty(a); $(".b2", this.bannerEl).textContent = pretty(b);
    this.bannerEl.classList.remove("show"); void this.bannerEl.offsetWidth; this.bannerEl.classList.add("show");
  }

  // ---------------- dialogue ----------------
  dialog({ name, title, cat, lines, hearts, onDone, onOffer }) {
    this.closeDialog(true);
    this.open = "dialog";
    const k = this.kit;
    const hr = h("div", { class: "hearts", role: "img", "aria-label": `Friendship ${hearts || 0} of 5` });
    if (hearts > 0) for (let i = 0; i < 5; i++) hr.append(k.icon(i < hearts ? "heart" : "heart_empty", 22));
    const txt = h("div", { class: "txt", "aria-live": "polite" });
    const label = h("div", { class: "why-label", "aria-hidden": "true" }, k.icon("star", 18), h("span", {}, "Why AI can't replace this"), k.icon("star", 18));
    const more = h("div", { class: "more" });
    const pips = h("div", { class: "pips", "aria-hidden": "true" }, ...lines.map(() => h("i")));
    const row = h("div", { class: "row" }, pips, more);
    this.dlg = h("section", { id: "dialog", class: "panel", role: "dialog", "aria-label": `Talking with ${name}` },
      h("header", { class: "who" },
        cat >= 0 ? h("span", { class: "portrait" }, k.catIcon(cat, 32)) : null,
        h("div", { class: "id" }, h("b", {}, name), title ? h("small", {}, pretty(title)) : null),
        hr),
      h("div", { class: "body" }, label, txt), row);
    this.dlg.addEventListener("click", (e) => { if (!e.target.closest("button")) this.dlgAdvance && this.dlgAdvance(); });
    this.root.append(this.dlg);
    this.hud?.classList.add("talking");
    k.refresh(this.dlg);
    let i = 0, raf = 0, typing = false;
    const finish = () => {
      cancelAnimationFrame(raf); typing = false;
      txt.firstChild && (txt.firstChild.textContent = lines[i].text);
      txt.lastChild && txt.lastChild !== txt.firstChild && (txt.lastChild.textContent = "");
      this.dlg?.classList.add("done");
    };
    const show = () => {
      const L = lines[i];
      const kind = L.kind === "narrate" ? "narrate" : L.kind === "why" ? "why" : L.kind === "offer" ? "offer" : "say";
      this.dlg.dataset.kind = kind;
      this.dlg.classList.remove("done");
      [...pips.children].forEach((p, j) => p.classList.toggle("on", j <= i));
      const full = L.text;
      // the whole line is laid out from the first frame (unrevealed part transparent) so words never jump lines
      const shown = h("span", { class: "on" }), hidden = h("span", { class: "off", "aria-hidden": "true" }, full);
      txt.innerHTML = ""; txt.append(shown, hidden);
      txt.setAttribute("aria-label", full);
      more.innerHTML = "";
      this.dlgOffer = L.kind === "offer";
      if (L.kind === "offer") {
        shown.textContent = full; hidden.textContent = "";
        const yes = this.button("Help out", () => { this.closeDialog(); onOffer && onOffer(); }, "small primary-btn");
        const no = this.button("Not now", () => this.closeDialog(), "small");
        more.append(h("div", { class: "opts" }, yes, no));
        k.refresh(more);
        setTimeout(() => yes.focus({ preventScroll: true }), 30);
        this.dlg.classList.add("done");
        return;
      }
      const touch = this.g.input && this.g.input.device === "touch";
      more.append(h("span", { class: "adv" }, touch ? null : k.key("E", 22), h("span", {}, touch ? (i < lines.length - 1 ? "Tap for more" : "Tap to finish") : i < lines.length - 1 ? "next" : "done"), h("i", { class: "caret", "aria-hidden": "true" })));
      k.refresh(more);
      if (L.kind === "why") this.sfx("sfx_ui_select", 0.35);
      if (reduced()) { typing = true; finish(); return; }
      typing = true;
      const t0 = performance.now(), cps = 52;
      let n = 0, wait = 0, last = t0, ticks = 0;
      const step = (now) => {
        if (!this.dlg) return;
        let budget = ((now - last) / 1000) * cps;
        last = now;
        if (wait > 0) { wait -= budget; raf = requestAnimationFrame(step); return; }
        while (budget >= 1 && n < full.length) {
          n++; budget--;
          const c = full[n - 1];
          if (".!?".includes(c) && full[n] === " ") { wait = 6; break; }
          if (",;:".includes(c) && full[n] === " ") { wait = 2.5; break; }
        }
        if (budget > 0 && budget < 1 && n < full.length) last -= (budget / cps) * 1000;
        shown.textContent = full.slice(0, n); hidden.textContent = full.slice(n);
        if (++ticks % 5 === 0 && n < full.length) { try { this.g.audio.sfx("sfx_ui_blip", 0.06, 1.3 + Math.random() * 0.3); } catch (er) { /* */ } }
        if (n >= full.length) { finish(); return; }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    this.dlgAdvance = () => {
      if (typing) { finish(); return; }
      if (lines[i].kind === "offer") return;
      i++;
      this.sfx("sfx_ui_blip", 0.4);
      if (i >= lines.length) { this.closeDialog(); return; }
      show();
    };
    this.dlgStop = () => cancelAnimationFrame(raf);
    this.dlgDone = onDone;
    show();
  }
  closeDialog(silent) {
    if (!this.dlg) return;
    this.dlgStop && this.dlgStop();
    this.dlg.remove(); this.dlg = null; this.dlgAdvance = null; this.dlgOffer = false;
    this.hud?.classList.remove("talking");
    if (this.open === "dialog") this.open = null;
    const d = this.dlgDone; this.dlgDone = null;
    if (!silent && d) d();
  }

  // ---------------- Almanac / The List (L) ----------------
  openAlmanac(selectId) {
    if (this.alm) return;
    const g = this.g, k = this.kit;
    const prev = this.open;
    this.open = "almanac";
    this.almPrev = prev;
    this.almFocus = document.activeElement;
    this.sfx("sfx_page", 0.7);
    const entries = g.entriesSorted || (g.entriesSorted = [...g.entries].sort((a, b) => a.cat - b.cat || a.name.localeCompare(b.name)));
    if (!g._hay || g._hay.length !== entries.length) {
      g._hay = entries.map((e) => (e.name + "\n" + e.who + "\n" + e.origin + "\n" + CATS[e.cat].name + "\n" + (e.desc || "")).toLowerCase());
      g._nameL = entries.map((e) => e.name.toLowerCase());
    }
    const hay = g._hay, nameL = g._nameL;
    const st = g.state || { discovered: new Set(), practised: new Set() };
    const disc = st.discovered, prac = st.practised || new Set();
    const counts = CATS.map(() => [0, 0]);
    entries.forEach((e) => { counts[e.cat][1]++; if (disc.has(e.id)) counts[e.cat][0]++; });
    let cat = -1, q = "", filter = "all";

    // --- header
    const pct = disc.size / Math.max(1, entries.length);
    const head = h("header", { class: "bk-head" },
      h("div", { class: "bk-title" }, k.icon("icon_almanac_32", 32), h("h2", { id: "alm-h" }, "The List")),
      h("div", { class: "bk-prog" },
        h("span", {}, h("b", {}, fmt(disc.size)), ` of ${fmt(entries.length)} practices met`),
        h("div", { class: "pbar", role: "progressbar", "aria-label": "Practices met", "aria-valuemin": 0, "aria-valuemax": entries.length, "aria-valuenow": disc.size }, h("i", { style: `width:${Math.max(disc.size ? 1 : 0, pct * 100)}%` }))),
      this.closeBtn(() => this.closeAlmanac(), "Close the List (L or Esc)"));

    // --- categories
    const side = h("nav", { class: "side", "aria-label": "Kinds of practice" });
    const btns = [];
    const catBtn = (ci, label, iconEl, done, total) => {
      const b = h("button", { class: "catbtn", type: "button", "aria-pressed": "false" },
        iconEl, h("span", { class: "nm" }, label), h("span", { class: "n" }, `${fmt(done)}/${fmt(total)}`),
        h("span", { class: "bar", "aria-hidden": "true" }, h("i", { style: `width:${(done / Math.max(1, total)) * 100}%` })));
      b.onclick = () => { cat = ci; btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); render(); this.sfx("sfx_ui_hover", 0.3); };
      btns.push(b);
      side.append(b);
      return b;
    };
    catBtn(-1, "Everything", k.icon("icon_almanac", 26), disc.size, entries.length).setAttribute("aria-pressed", "true");
    CATS.forEach((c, ci) => catBtn(ci, c.name, k.catIcon(ci, 26), counts[ci][0], counts[ci][1]));

    // --- tools
    const search = h("input", { class: "search", type: "search", placeholder: window.innerWidth < 520 ? "Search practices, people, places" : `Search ${fmt(entries.length)} practices, people, places`, "aria-label": "Search the List", autocomplete: "off", spellcheck: "false" });
    const clear = h("button", { class: "clear hidden", type: "button", "aria-label": "Clear search" });
    const seg = h("div", { class: "seg", role: "group", "aria-label": "Show" });
    const segBtns = [["all", "All"], ["met", "Met"], ["unmet", "Not yet met"]].map(([v, t]) => {
      const b = h("button", { type: "button", "aria-pressed": String(v === "all"), "data-v": v }, t);
      b.onclick = () => { filter = v; segBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); render(); };
      seg.append(b);
      return b;
    });
    const info = h("p", { class: "info", "aria-live": "polite" });
    const list = h("div", { class: "list", role: "list" });
    const empty = h("div", { class: "empty hidden" });
    const main = h("section", { class: "main", "aria-labelledby": "alm-h" },
      h("div", { class: "tools" }, h("div", { class: "sbox" }, k.icon("cat_field", 18), search, clear), seg), info, list, empty);
    const book = h("div", { class: "book panel" }, head, side, main);
    this.alm = h("div", { class: "overlay", id: "almanac", role: "dialog", "aria-modal": "true", "aria-labelledby": "alm-h", onclick: (e) => { if (e.target === this.alm) this.closeAlmanac(); } }, book);
    this.root.append(this.alm);
    this.titleEl?.setAttribute("inert", "");
    k.refresh(this.alm);

    let shown = [], drawn = 0, detailEl = null;
    const hl = (name, i) => {
      if (!q) return esc(name);
      const j = nameL[i].indexOf(q);
      if (j < 0) return esc(name);
      return esc(name.slice(0, j)) + "<mark>" + esc(name.slice(j, j + q.length)) + "</mark>" + esc(name.slice(j + q.length));
    };
    const more = (upTo = 0) => {
      const frag = document.createDocumentFragment();
      const end = Math.min(shown.length, Math.max(drawn + 120, upTo + 1));
      for (; drawn < end; drawn++) {
        const ix = shown[drawn], e = entries[ix], met = disc.has(e.id), pr = prac.has(e.id);
        const c = h("button", { class: "card" + (met ? " met" : ""), type: "button", role: "listitem", "data-i": drawn },
          k.catIcon(e.cat, 30),
          h("span", { class: "cb" }, h("b", { html: hl(e.name, ix) }), h("small", {}, e.who)),
          pr ? k.icon("star", 16, "icon st") : met ? k.icon("check", 16, "icon st") : null);
        c.setAttribute("aria-label", `${e.name}, ${e.who}. ${pr ? "Practised" : met ? "Met" : "Not met yet"}`);
        frag.append(c);
      }
      list.append(frag);
    };
    list.addEventListener("click", (ev) => { const c = ev.target.closest(".card"); if (c) detail(+c.dataset.i, c); });
    list.addEventListener("scroll", () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 600 && drawn < shown.length) more(); }, { passive: true });
    const render = () => {
      q = search.value.trim().toLowerCase();
      clear.classList.toggle("hidden", !search.value);
      const words = q.split(/\s+/).filter(Boolean);
      shown = [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (cat >= 0 && e.cat !== cat) continue;
        if (filter !== "all" && (filter === "met") !== disc.has(e.id)) continue;
        if (words.length && !words.every((w) => hay[i].includes(w))) continue;
        shown.push(i);
      }
      // name matches first when searching
      if (q) shown.sort((a, b) => (nameL[a].includes(q) ? 0 : 1) - (nameL[b].includes(q) ? 0 : 1));
      const n = shown.length;
      const where = cat >= 0 ? ` in ${CATS[cat].name}` : "";
      info.innerHTML = "";
      info.append(h("b", {}, `${fmt(n)} ${n === 1 ? "practice" : "practices"}${where}`), h("span", {}, q ? `matching “${search.value.trim()}”` : cat >= 0 ? CATS[cat].blurb : "Every one of them is out there in the world, done by someone's hands."));
      list.innerHTML = ""; drawn = 0; list.scrollTop = 0;
      empty.classList.toggle("hidden", n > 0);
      empty.textContent = n ? "" : filter === "met" && !disc.size ? "You have not met anyone yet. Walk up to a villager and press E." : "Nothing matches that. Try a shorter word, or another kind of practice.";
      more();
    };
    let tmr;
    search.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(render, 70); });
    clear.onclick = () => { search.value = ""; render(); search.focus(); };

    const closeDetail = () => {
      if (!detailEl) return;
      const from = detailEl._from;
      detailEl.remove(); detailEl = null;
      main.classList.remove("has-detail");
      if (from && from.isConnected) from.focus({ preventScroll: false }); else search.focus();
    };
    const detail = (pos, from) => {
      const e = entries[shown[pos]];
      if (!e) return;
      const met = disc.has(e.id), pr = prac.has(e.id);
      const loc = g.locate ? g.locate(e) : null;
      const status = pr ? ["star", "You have practised this"] : met ? ["check", "Met"] : ["star_empty", "Not met yet"];
      const nav = (d) => { const p = pos + d; if (p < 0 || p >= shown.length) return; if (p >= drawn) more(p); const c = list.querySelector(`[data-i="${p}"]`); detail(p, c || from); };
      const prevB = h("button", { class: "nb", type: "button", "aria-label": "Previous practice", disabled: pos <= 0 }, "‹");
      const nextB = h("button", { class: "nb", type: "button", "aria-label": "Next practice", disabled: pos >= shown.length - 1 }, "›");
      prevB.onclick = () => nav(-1); nextB.onclick = () => nav(1);
      const back = h("button", { class: "back", type: "button" }, "‹ Back to the list");
      back.onclick = closeDetail;
      const d = h("article", { class: "detail", "aria-label": e.name },
        h("div", { class: "dnav" }, back, h("span", { class: "pos" }, `${fmt(pos + 1)} of ${fmt(shown.length)}`), prevB, nextB),
        h("div", { class: "dinner" },
          h("header", { class: "dh" }, h("span", { class: "portrait" }, k.catIcon(e.cat, 32)),
            h("div", {}, h("h3", {}, e.name),
              h("div", { class: "chips" }, h("span", { class: "chip" }, e.who), h("span", { class: "chip" }, CATS[e.cat].name), e.origin ? h("span", { class: "chip" }, e.origin) : null))),
          h("div", { class: "status" + (met ? " met" : "") }, k.icon(status[0], 16), status[1]),
          h("p", { class: "desc" }, e.desc),
          h("div", { class: "why" }, h("div", { class: "wl" }, k.icon("star", 16), "Why AI can't replace this"), h("p", {}, e.why)),
          e.line ? h("blockquote", { class: "quote" }, h("p", {}, e.line), h("cite", {}, loc?.npcName && met ? loc.npcName : `A ${e.who.toLowerCase()}`)) : null,
          h("p", { class: "where" }, met ? `You met ${loc?.npcName || "them"} in ${loc?.village || "the world"}.` : loc ? `${loc.npcName} practises this in ${loc.village}.` : "Somewhere out in the world."),
          loc ? h("div", { class: "acts" }, this.button("Show the way", () => {
            g.setWaypoint(loc);
            this.toast("Waypoint set", `${loc.village}: ${e.name}`, k.icon("map_pin", 22));
            this.closeAlmanac();
          })) : null));
      d._from = from;
      if (detailEl) detailEl.replaceWith(d); else main.append(d);
      detailEl = d;
      main.classList.add("has-detail");
      k.refresh(d);
      this.sfx("sfx_page_flip", 0.4);
      setTimeout(() => back.focus({ preventScroll: true }), 20);
    };

    const cols = () => getComputedStyle(list).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
    this.almKey = (e) => {
      const key = e.key, ae = document.activeElement, inSearch = ae === search;
      if (detailEl) {
        if (key === "Escape" || (key === "Backspace" && !inSearch)) { closeDetail(); return true; }
        if (key === "ArrowLeft") { detailEl.querySelector(".nb")?.click(); return true; }
        if (key === "ArrowRight") { detailEl.querySelectorAll(".nb")[1]?.click(); return true; }
        return false;
      }
      if (key === "Escape") {
        if (inSearch && search.value) { search.value = ""; render(); return true; }
        this.closeAlmanac(); return true;
      }
      if (key === "/" && !inSearch) { search.focus(); search.select(); return true; }
      if (inSearch) { if (key === "ArrowDown" || key === "Enter") { list.querySelector(".card")?.focus(); return true; } return false; }
      const card = ae && ae.classList?.contains("card") ? ae : null;
      if (card) {
        const i = +card.dataset.i, c = cols();
        const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + c, ArrowUp: i - c, Home: 0, End: shown.length - 1, PageDown: i + c * 4, PageUp: i - c * 4 }[key];
        if (to === undefined) return false;
        if (to < 0) { if (key === "ArrowUp" || key === "PageUp") search.focus(); return true; }
        const t = Math.min(shown.length - 1, to);
        if (t >= drawn) more(t);
        list.querySelector(`[data-i="${t}"]`)?.focus();
        return true;
      }
      if (ae && ae.classList?.contains("catbtn") && (key === "ArrowDown" || key === "ArrowUp" || key === "ArrowLeft" || key === "ArrowRight")) {
        const i = btns.indexOf(ae), d = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
        btns[(i + d + btns.length) % btns.length].focus();
        return true;
      }
      return false;
    };
    render();
    if (selectId) { const ix = entries.findIndex((x) => x.id === selectId); const p = shown.indexOf(ix); if (p >= 0) detail(p, null); }
    else if (!matchMedia("(pointer: coarse)").matches) setTimeout(() => search.focus({ preventScroll: true }), 30);
  }
  closeAlmanac() {
    if (!this.alm) return;
    this.alm.remove(); this.alm = null; this.almKey = null;
    this.titleEl?.removeAttribute("inert");
    this.open = this.almPrev === "title" && this.titleEl ? "title" : null;
    this.sfx("sfx_page", 0.5);
    if (this.open === "title") (this.almFocus && this.almFocus.isConnected ? this.almFocus : this.titleEl?.querySelector(".btn"))?.focus({ preventScroll: true });
    else document.activeElement?.blur?.();
  }

  // ---------------- Menu (Esc) ----------------
  openMenu(page = "main") {
    const wasOpen = !!this.menu;
    if (!wasOpen) { this.menuPrev = this.open; this.menuFocus = document.activeElement; }
    this.menu?.remove(); this.menu = null;
    const g = this.g, k = this.kit;
    this.open = "menu";
    const fromTitle = this.menuPrev === "title";
    const P = h("div", { class: "panel mpanel", "data-page": page });
    this.menu = h("div", { class: "overlay", id: "menu", role: "dialog", "aria-modal": "true", "aria-labelledby": "menu-h", onclick: (e) => { if (e.target === this.menu) this.closeMenu(); } }, P);
    const go = (p) => this.openMenu(p);
    const backFn = () => (fromTitle ? this.closeMenu() : go("main"));
    this.menuBack = page === "main" ? null : backFn;
    const backBtn = () => h("div", { class: "mfoot" }, this.button(fromTitle ? "Close" : "Back", backFn, "small"));
    const title = (t) => h("h2", { id: "menu-h" }, t);
    if (page === "main") {
      P.append(title("Paused"),
        h("div", { class: "mlist" },
          this.button("Resume", () => this.closeMenu()),
          this.button("The List", () => { this.closeMenu(); this.openAlmanac(); }),
          this.button("Map", () => { this.closeMenu(); this.openMap(); }),
          this.button("Settings", () => go("settings")),
          this.button("How to play", () => go("help")),
          this.button("Credits", () => go("credits")),
          this.button("Save and quit", () => { g.save(); this.closeMenu(); g.toTitle(); })));
    } else if (page === "settings") {
      const s = g.settings;
      let uid = 0;
      const slider = (label, key) => {
        const id = "set-" + key + uid++;
        const out = h("output", { for: id }, Math.round(s[key] * 100) + "%");
        const i = h("input", { type: "range", id, min: 0, max: 100, step: 5, value: Math.round(s[key] * 100) });
        const paint = () => { i.style.setProperty("--v", i.value + "%"); out.textContent = i.value + "%"; };
        i.oninput = () => { s[key] = i.value / 100; paint(); g.applySettings(); };
        paint();
        return h("div", { class: "setrow" }, h("label", { for: id }, label), h("div", { class: "ctl" }, i, out));
      };
      const select = (label, key, opts) => {
        const id = "set-" + key;
        const el = h("select", { id }, ...opts.map(([v, t]) => h("option", { value: v, selected: s[key] === v }, t)));
        el.onchange = () => { s[key] = el.value; g.applySettings(true); };
        return h("div", { class: "setrow" }, h("label", { for: id }, label), h("div", { class: "ctl" }, h("span", { class: "sel" }, el)));
      };
      P.append(title("Settings"),
        h("div", { class: "sets" },
          h("h3", {}, "Sound"),
          slider("Master volume", "master"), slider("Music", "music"), slider("Sounds", "sfx"), slider("Ambience", "amb"),
          h("h3", {}, "Picture"),
          select("Graphics", "quality", [["auto", "Auto (adapts)"], ["high", "High"], ["medium", "Medium"], ["low", "Low (older computers)"], ["potato", "Potato (very old computers)"]]),
          select("Frame rate", "fpscap", [["on", "Smooth 60 (saves power)"], ["off", "Uncapped (high refresh screens)"]]),
          select("Pixel size", "pixel", [["auto", "Auto"], ["2", "2x"], ["3", "3x"], ["4", "4x"], ["5", "5x"], ["6", "6x"]]),
          select("Depth of field", "dof", [["on", "On"], ["off", "Off"]]),
          h("h3", {}, "World"),
          select("Day length", "daylen", [["8", "8 minutes"], ["14", "14 minutes"], ["24", "24 minutes"]])),
        backBtn());
    } else if (page === "help") {
      const krow = (keys, text) => h("li", {}, h("span", { class: "ks" }, ...keys.map((x) => k.key(x, 24))), h("span", {}, text));
      P.append(title("How to play"),
        h("div", { class: "help" },
          h("p", {}, "This world holds thousands of villagers. Each one practises something only people can do. They wake up, walk to work, take breaks, gossip, go home at dusk and notice you."),
          h("ul", { class: "keylist" },
            krow(["W", "A", "S", "D"], "Walk (arrow keys work too)"),
            krow(["Shift"], "Run"),
            krow(["E"], "Talk, read, attune a wayshrine"),
            krow(["L"], "The List of every practice"),
            krow(["M"], "The map and fast travel"),
            krow(["Esc"], "Pause")),
          h("p", {}, "Meeting someone adds their practice to The List. Visit again on another day to become friends; good friends will let you help out."),
          h("p", {}, "Glowing wayshrines sit in every village square. Attune one, then fast travel to it from the map."),
          h("p", { class: "soft" }, "Gamepads work too: left stick moves, A talks, Y opens the List, X opens the map.")),
        backBtn());
    } else if (page === "credits") {
      P.classList.add("wide");
      P.append(title("Credits"), h("div", { class: "credits", tabindex: "0", html: g.creditsHTML() }), backBtn());
    }
    this.root.append(this.menu);
    this.titleEl?.setAttribute("inert", "");
    k.refresh(this.menu);
    if (!wasOpen) this.sfx("sfx_page", 0.5);
    setTimeout(() => (P.querySelector(".mlist .btn, input, select, .btn") || P.querySelector("button"))?.focus({ preventScroll: true }), 30);
  }
  closeMenu() {
    if (!this.menu) return;
    this.menu.remove(); this.menu = null; this.menuBack = null;
    this.titleEl?.removeAttribute("inert");
    this.open = this.menuPrev === "title" && this.titleEl ? "title" : null;
    if (this.open === "title") (this.menuFocus && this.menuFocus.isConnected ? this.menuFocus : this.titleEl?.querySelector(".btn"))?.focus({ preventScroll: true });
    else document.activeElement?.blur?.();
  }

  // ---------------- Map (M) ----------------
  openMap() {
    if (this.mapEl) return;
    const g = this.g, k = this.kit;
    this.mapPrev = this.open;
    this.open = "map";
    this.sfx("sfx_page", 0.6);
    const cv = h("canvas", { "aria-label": "World map. Drag or use WASD to pan, wheel or plus and minus to zoom." });
    const tip = h("div", { class: "tip glass hidden", role: "tooltip" });
    const zin = h("button", { class: "zb", type: "button", "aria-label": "Zoom in (+)", title: "Zoom in (+)" }, "+");
    const zout = h("button", { class: "zb", type: "button", "aria-label": "Zoom out (-)", title: "Zoom out (-)" }, "−");
    const me = h("button", { class: "zb me", type: "button", "aria-label": "Centre on me (C)", title: "Centre on me (C)" }, h("i"));
    const mv = g.mapView;
    zin.onclick = () => mv.zoomStep(1); zout.onclick = () => mv.zoomStep(-1); me.onclick = () => mv.focus(g.player.x, g.player.z);
    const S = g.world.settlements, att = S.filter((s) => g.state.attuned.has(s.id)).sort((a, b) => g.villageName(a).localeCompare(g.villageName(b)));
    const travel = h("ul", { class: "travel" }, ...att.map((s) => {
      const b = h("button", { type: "button", class: "tv" }, k.catIcon(s.cat, 22), h("span", {}, h("b", {}, g.villageName(s)), h("small", {}, CATS[s.cat].name)));
      b.onclick = () => { this.closeMap(); g.fastTravel(s); };
      b.onmouseenter = b.onfocus = () => { mv.focus(s.x, s.y); mv.highlight = s; };
      b.onmouseleave = b.onblur = () => { if (mv.highlight === s) mv.highlight = null; };
      return h("li", {}, b);
    }));
    const visited = g.state.visited.size;
    const legend = h("ul", { class: "legend" },
      h("li", {}, h("i", { class: "lg you" }), "You"),
      h("li", {}, h("i", { class: "lg shrine" }), "Attuned wayshrine"),
      h("li", {}, h("i", { class: "lg village" }), "Visited village"),
      h("li", {}, h("i", { class: "lg unknown" }), "Not yet visited"),
      h("li", {}, h("i", { class: "lg folk" }), "Villagers, live"),
      h("li", {}, k.icon("map_pin", 18), "Your waypoint"));
    const view = h("div", { class: "mview" }, cv, tip, h("div", { class: "zoom" }, zin, zout, me));
    this.mapEl = h("div", { class: "overlay", id: "map", role: "dialog", "aria-modal": "true", "aria-labelledby": "map-h", onclick: (e) => { if (e.target === this.mapEl) this.closeMap(); } },
      h("div", { class: "mapbook panel" },
        h("header", { class: "bk-head" },
          h("div", { class: "bk-title" }, k.icon("icon_map_32", 32), h("h2", { id: "map-h" }, "World Map")),
          h("div", { class: "bk-prog" }, h("span", {}, h("b", {}, fmt(visited)), ` of ${fmt(S.length)} places visited · `, h("b", {}, fmt(att.length)), ` ${att.length === 1 ? "wayshrine" : "wayshrines"} attuned`)),
          this.closeBtn(() => this.closeMap(), "Close the map (M or Esc)")),
        h("div", { class: "mbody" }, view,
          h("aside", { class: "mside" },
            h("h3", {}, "Fast travel"),
            att.length ? travel : h("p", { class: "soft" }, "Attune a wayshrine in a village square to travel back to it."),
            h("h3", {}, "Legend"), legend,
            h("p", { class: "mhelp" }, "Drag or ", k.key("W", 20), k.key("A", 20), k.key("S", 20), k.key("D", 20), " to pan. Wheel, pinch or ", k.key("+", 20), k.key("-", 20), " to zoom. Click a wayshrine to travel there, or anywhere else to set a waypoint.")))));
    this.root.append(this.mapEl);
    k.refresh(this.mapEl);
    this.mapKey = (e) => {
      const key = e.key;
      if (key === "+" || key === "=") { mv.zoomStep(1); return true; }
      if (key === "-" || key === "_") { mv.zoomStep(-1); return true; }
      if (key === "c" || key === "C" || key === "0") { mv.focus(g.player.x, g.player.z); return true; }
      if (key === "Escape" && this.mapPrev === "title") { this.closeMap(); return true; }
      return false;
    };
    mv.attach(cv, tip, this);
  }
  closeMap() {
    if (!this.mapEl) return;
    this.g.mapView.detach();
    this.mapEl.remove(); this.mapEl = null; this.mapKey = null;
    this.open = this.mapPrev === "title" && this.titleEl ? "title" : null;
    document.activeElement?.blur?.();
  }
}
