// DOM UI layered over the canvas. Pixel art comes from the UI atlas (cropped to data URLs at an
// integer scale), text uses a pixel web font. No framework, minimal DOM churn per frame.
import { CATS } from "../defs.js";

const $ = (sel, root = document) => root.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
export { h, $ };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export class UIKit {
  constructor(assets) {
    this.a = assets;
    this.cache = new Map();
    const img = assets.uiImg, json = assets.uiJson;
    this.img = img; this.json = json;
    const root = document.documentElement.style;
    // 9-slice sources at 1x (border-image scales them with integer-ish widths)
    const set = (v, name) => { const u = this.url(name, 1); if (u) root.setProperty(v, `url(${u})`); };
    set("--panel-parch", "panel_parchment");
    set("--panel-glass", "panel_glass");
    set("--btn-normal", "button_normal");
    set("--bar-frame", "bar_frame");
    const hv = this.url("button_hover", 1), pr = this.url("button_pressed", 1);
    if (hv) root.setProperty("--btn-hover-src", `url(${hv})`);
    if (pr) root.setProperty("--btn-pressed-src", `url(${pr})`);
  }
  sprite(name) { return this.json && this.json.sprites[name]; }
  url(name, scale = 2) {
    const key = name + "@" + scale;
    if (this.cache.has(key)) return this.cache.get(key);
    const s = this.sprite(name);
    if (!s || !this.img) return null;
    const c = document.createElement("canvas");
    c.width = s.w * scale; c.height = s.h * scale;
    const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
    g.drawImage(this.img, s.x, s.y, s.w, s.h, 0, 0, s.w * scale, s.h * scale);
    const u = c.toDataURL();
    this.cache.set(key, u);
    return u;
  }
  icon(name, size = 32, cls = "icon") {
    const s = this.sprite(name);
    const u = this.url(name, Math.max(1, Math.round(size / (s ? s.h : 16))));
    const e = h("span", { class: cls, style: `width:${s ? Math.round(s.w * size / s.h) : size}px;height:${size}px;${u ? `background-image:url(${u})` : ""}` });
    return e;
  }
  key(k, size = 28) {
    const name = "key_" + k.toLowerCase();
    const s = this.sprite(name);
    if (!s) return h("span", { class: "key", style: "padding:0 4px;border:2px solid #fff" }, k);
    return h("span", { class: "key", style: `width:${Math.round(s.w * size / s.h)}px;height:${size}px;background-image:url(${this.url(name, 3)})` });
  }
  catIcon(ci, size = 32) { return this.icon("cat_" + CATS[ci].id + (size > 20 ? "_32" : ""), size); }
}

// ---------------------------------------------------------------------------------------------
export class UI {
  constructor(game) {
    this.g = game;
    this.kit = new UIKit(game.assets);
    this.root = $("#ui");
    this.says = [];
    this.open = null; // "dialog" | "almanac" | "map" | "menu" | "title"
    this.toastsEl = h("div", { id: "toasts" });
    this.bannerEl = h("div", { id: "banner" }, h("div", { class: "b1" }), h("div", { class: "b2" }));
    this.root.append(this.toastsEl, this.bannerEl);
  }

  // ---------------- loading / title ----------------
  showLoading(text, p) {
    if (!this.loadEl) {
      this.loadEl = h("div", { id: "loading" }, h("div", { class: "lt" }), h("div", { class: "bar" }, h("i")));
      this.root.append(this.loadEl);
    }
    $(".lt", this.loadEl).textContent = text;
    $(".bar i", this.loadEl).style.width = Math.round(p * 100) + "%";
  }
  hideLoading() { this.loadEl?.remove(); this.loadEl = null; }

  showTitle({ hasSave, count, onBegin, onContinue, onNew }) {
    this.open = "title";
    const scale = Math.max(3, Math.min(8, Math.floor(Math.min(window.innerWidth / 150, window.innerHeight / 150))));
    const logo = h("img", { src: this.g.assetsUrl("logo.png"), class: "px", width: 116 * scale, height: 72 * scale, alt: "Things AI Cannot Replace", draggable: "false" });
    const shine = h("div", { class: "shine" });
    shine.style.webkitMaskImage = shine.style.maskImage = `url(${this.g.assetsUrl("logo_glow.png")})`;
    const menu = h("div", { class: "menu" });
    const mk = (label, fn, small) => h("button", { class: "btn" + (small ? " small" : ""), onclick: (e) => { this.g.audio.unlock(); this.g.audio.sfx("sfx_ui_select", 0.8); fn(e); } }, label);
    if (hasSave) {
      menu.append(mk("Continue", onContinue));
      menu.append(mk("New Journey", onNew));
    } else menu.append(mk("Begin", onBegin));
    const row = h("div", { style: "display:flex;gap:10px;margin-top:4px" },
      mk("The List", () => this.openAlmanac(), true), mk("Settings", () => this.openMenu("settings"), true), mk("Credits", () => this.openMenu("credits"), true));
    menu.append(row);
    this.titleEl = h("div", { id: "title" },
      h("div", { class: "vignette-title" }),
      h("div", { class: "logo-wrap" }, logo, shine),
      h("div", { class: "tag" }, `${count.toLocaleString()} things only people can do. A whole world of them, each one alive in a villager's hands. Go and meet them.`),
      menu,
      h("div", { class: "foot" }, "WASD to walk, E to talk, L for the list, M for the map. Made with care, pixel by pixel."));
    this.root.append(this.titleEl);
    for (const b of this.titleEl.querySelectorAll("button")) b.addEventListener("mouseenter", () => this.g.audio.sfx("sfx_ui_hover", 0.35));
    setTimeout(() => this.titleEl?.querySelector(".btn")?.focus(), 50);
  }
  hideTitle() { this.titleEl?.remove(); this.titleEl = null; if (this.open === "title") this.open = null; }

  // ---------------- HUD ----------------
  buildHUD() {
    const k = this.kit;
    this.hud = h("div", { id: "hud" },
      h("div", { class: "tl" },
        h("div", { class: "glass clock" }, h("div", { class: "d" }), h("b", { class: "t" }), h("span", { class: "w", style: "margin-left:6px" })),
        h("div", { class: "glass place" }, h("div", { class: "pn" }), h("div", { class: "cat" }))),
      h("div", { class: "tr" },
        h("div", { class: "mini" }, h("canvas", { width: 67, height: 67 }), h("div", { class: "frame", style: `background-image:url(${k.url("minimap_frame", 3)})` })),
        h("div", { class: "glass count" }, k.icon("star", 22), h("span", { class: "c" }))),
      h("div", { class: "bl" },
        h("span", {}, k.key("E", 24), "talk"), h("span", {}, k.key("L", 24), "list"), h("span", {}, k.key("M", 24), "map"),
        h("span", {}, k.key("Shift", 24), "run"), h("span", {}, k.key("Esc", 24), "menu")));
    this.prompt = h("div", { id: "prompt", class: "glass hidden" });
    this.root.append(this.hud, this.prompt);
    this.mini = $("canvas", this.hud);
    this.miniCtx = this.mini.getContext("2d");
    this.miniCtx.imageSmoothingEnabled = false;
  }
  hideHUD(v) { this.hud?.classList.toggle("hidden", v); this.prompt?.classList.toggle("hidden", v || !this.promptOn); }

  updateHUD(st) {
    if (!this.hud) return;
    const k = this.kit;
    const clk = $(".clock", this.hud);
    const d = `Day ${st.day}`;
    if (clk._d !== d) { $(".d", clk).textContent = d; clk._d = d; }
    if (clk._t !== st.time) { $(".t", clk).textContent = st.time; clk._t = st.time; }
    const wk = st.weather;
    if (clk._w !== wk) { const w = $(".w", clk); w.innerHTML = ""; w.append(k.icon(wk, 20)); clk._w = wk; }
    const place = $(".place", this.hud);
    if (place._p !== st.place) {
      $(".pn", place).textContent = st.place;
      const c = $(".cat", place); c.innerHTML = "";
      if (st.placeCat >= 0) c.append(k.catIcon(st.placeCat, 16), CATS[st.placeCat].name); else c.append(st.biome || "");
      place._p = st.place;
    }
    const cs = `${st.found.toLocaleString()} / ${st.total.toLocaleString()}`;
    const cEl = $(".count .c", this.hud);
    if (cEl.textContent !== cs) cEl.textContent = cs;
  }

  setPrompt(text, sub) {
    const key = text + "|" + sub;
    if (!text) { if (this.promptOn) { this.prompt.classList.add("hidden"); this.promptOn = false; } return; }
    if (this._pk !== key) {
      this.prompt.innerHTML = "";
      this.prompt.append(this.kit.key("E", 26), text);
      if (sub) this.prompt.append(h("small", {}, sub));
      this._pk = key;
    }
    if (!this.promptOn) { this.prompt.classList.remove("hidden"); this.promptOn = true; }
  }

  // speech bubbles/nameplates: pooled DOM elements positioned each frame
  bubbles(list) {
    while (this.says.length < list.length) { const e = h("div", { class: "say" }); this.root.append(e); this.says.push(e); }
    for (let i = 0; i < this.says.length; i++) {
      const e = this.says[i], b = list[i];
      if (!b) { if (!e._hid) { e.style.display = "none"; e._hid = true; } continue; }
      if (e._hid) { e.style.display = ""; e._hid = false; }
      if (e._txt !== b.text) { e.textContent = b.text; e._txt = b.text; e.className = b.plate ? "nameplate" : "say"; if (b.plate) e.innerHTML = `${esc(b.text)} <em>${esc(b.sub || "")}</em>`; }
      e.style.left = (b.x | 0) + "px"; e.style.top = (b.y | 0) + "px";
    }
  }

  toast(title, line, icon) {
    const t = h("div", { class: "toast glass" }, icon || null, h("div", {}, h("span", { class: "t1" }, title), line));
    this.toastsEl.append(t);
    while (this.toastsEl.children.length > 4) this.toastsEl.firstChild.remove();
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 420); }, 3800);
  }
  banner(a, b) {
    $(".b1", this.bannerEl).textContent = a; $(".b2", this.bannerEl).textContent = b;
    this.bannerEl.classList.remove("show"); void this.bannerEl.offsetWidth; this.bannerEl.classList.add("show");
  }

  // ---------------- dialogue ----------------
  dialog({ name, title, cat, lines, hearts, onDone, onOffer }) {
    this.closeDialog(true);
    this.open = "dialog";
    const k = this.kit;
    const hr = h("div", { class: "hearts" });
    for (let i = 0; i < 5; i++) hr.append(k.icon(i < hearts ? "heart" : "heart_empty", 18));
    const txt = h("div", { class: "txt" });
    const row = h("div", { class: "row" }, h("span", { class: "more" }), hr);
    this.dlg = h("div", { id: "dialog", class: "panel" },
      h("div", { class: "who" }, cat >= 0 ? k.catIcon(cat, 32) : null, h("div", {}, h("b", {}, name), h("small", {}, title))),
      txt, row);
    this.root.append(this.dlg);
    let i = 0, typing = null;
    const show = () => {
      const L = lines[i];
      txt.className = "txt " + (L.kind === "narrate" ? "narrate" : L.kind === "why" ? "why" : "");
      const full = L.text;
      let n = 0;
      clearInterval(typing);
      txt.textContent = "";
      const more = $(".more", row);
      more.innerHTML = "";
      if (L.kind === "offer") {
        txt.textContent = full;
        const o = h("div", { class: "opts" },
          h("button", { class: "btn small", onclick: () => { this.closeDialog(); onOffer && onOffer(); } }, "Help out"),
          h("button", { class: "btn small", onclick: () => this.closeDialog() }, "Not now"));
        more.append(o);
        return;
      }
      typing = setInterval(() => {
        n += 2;
        txt.textContent = full.slice(0, n);
        if (n >= full.length) { clearInterval(typing); typing = null; }
      }, 16);
      more.append(k.key("E", 20), i < lines.length - 1 ? " next" : " done");
    };
    this.dlgAdvance = () => {
      if (typing) { clearInterval(typing); typing = null; txt.textContent = lines[i].text; return; }
      if (lines[i].kind === "offer") return;
      i++;
      this.g.audio.sfx("sfx_ui_blip", 0.5);
      if (i >= lines.length) { this.closeDialog(); return; }
      show();
    };
    this.dlgDone = onDone;
    show();
  }
  closeDialog(silent) {
    if (!this.dlg) return;
    this.dlg.remove(); this.dlg = null; this.dlgAdvance = null;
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
    g.audio.sfx("sfx_page", 0.7);
    const entries = g.entriesSorted || (g.entriesSorted = [...g.entries].sort((a, b) => a.cat - b.cat || a.name.localeCompare(b.name)));
    const disc = g.state.discovered;
    const counts = CATS.map(() => [0, 0]);
    entries.forEach((e) => { counts[e.cat][1]++; if (disc.has(e.id)) counts[e.cat][0]++; });
    let cat = -1, q = "", filter = "all";
    const side = h("div", { class: "side" });
    const allBtn = h("button", { class: "catbtn on" }, k.icon("almanac_32", 28), "Everything", h("span", { class: "n" }, `${disc.size}/${entries.length}`));
    side.append(h("h2", {}, "The List"), allBtn);
    const btns = [allBtn];
    allBtn.onclick = () => { cat = -1; sel(allBtn); render(); };
    CATS.forEach((c, ci) => {
      const b = h("button", { class: "catbtn" }, k.catIcon(ci, 28), c.name, h("span", { class: "n" }, `${counts[ci][0]}/${counts[ci][1]}`));
      b.onclick = () => { cat = ci; sel(b); render(); };
      side.append(b, h("div", { class: "prog" }, h("i", { style: `width:${(counts[ci][0] / Math.max(1, counts[ci][1])) * 100}%` })));
      btns.push(b);
    });
    const sel = (b) => btns.forEach((x) => x.classList.toggle("on", x === b));
    const search = h("input", { class: "search", placeholder: "Search 5,000+ practices, people, places...", type: "search" });
    const fsel = h("select", { class: "search", style: "width:auto" }, h("option", { value: "all" }, "All"), h("option", { value: "met" }, "Met"), h("option", { value: "unmet" }, "Not yet met"));
    const list = h("div", { class: "list" });
    const info = h("div", { style: "font-size:15px;color:var(--ink-soft);margin:-2px 0 6px" });
    const main = h("div", { class: "main", style: "position:relative" }, h("div", { class: "tools" }, search, fsel), info, list);
    const book = h("div", { class: "book panel", style: "position:relative" }, side, main, h("button", { class: "close", onclick: () => this.closeAlmanac(), title: "Close (L)" }, "x"));
    this.alm = h("div", { class: "overlay", id: "almanac", onclick: (e) => { if (e.target === this.alm) this.closeAlmanac(); } }, book);
    this.root.append(this.alm);
    this.almPrev = prev;
    let shown = [], drawn = 0;
    const more = () => {
      const frag = document.createDocumentFragment();
      const end = Math.min(shown.length, drawn + 240);
      for (; drawn < end; drawn++) {
        const e = shown[drawn], met = disc.has(e.id), pr = g.state.practised.has(e.id);
        const c = h("div", { class: "card" + (met ? "" : " unmet") },
          h("span", { class: "st" }, pr ? k.icon("star", 16) : met ? k.icon("check", 16) : null),
          h("b", {}, e.name), h("small", {}, `${e.who} . ${CATS[e.cat].name}`));
        c.onclick = () => detail(e);
        frag.append(c);
      }
      list.append(frag);
    };
    list.addEventListener("scroll", () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 400 && drawn < shown.length) more(); });
    const render = () => {
      const qq = q.trim().toLowerCase();
      shown = entries.filter((e) => (cat < 0 || e.cat === cat) &&
        (filter === "all" || (filter === "met") === disc.has(e.id)) &&
        (!qq || e.name.toLowerCase().includes(qq) || e.who.toLowerCase().includes(qq) || e.origin.toLowerCase().includes(qq) || (e.desc || "").toLowerCase().includes(qq)));
      info.textContent = `${shown.length.toLocaleString()} ${shown.length === 1 ? "practice" : "practices"}${cat >= 0 ? " in " + CATS[cat].name : ""}. ${cat >= 0 ? CATS[cat].blurb : "Every one of them is out there in the world, done by someone's hands."}`;
      list.innerHTML = ""; drawn = 0; list.scrollTop = 0;
      more();
    };
    let tmr;
    search.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(() => { q = search.value; render(); }, 120); });
    fsel.addEventListener("change", () => { filter = fsel.value; render(); });
    const detail = (e) => {
      const met = disc.has(e.id);
      const loc = g.locate(e);
      const d = h("div", { class: "detail" },
        h("button", { class: "close", onclick: () => d.remove() }, "x"),
        h("div", { style: "display:flex;gap:12px;align-items:center" }, k.catIcon(e.cat, 40), h("div", {}, h("h3", {}, e.name), h("div", { class: "sub" }, `${e.who} . ${CATS[e.cat].name} . ${e.origin}`))),
        h("p", {}, e.desc),
        h("p", { class: "why" }, h("b", {}, "Why AI cannot replace it: "), e.why),
        h("p", { class: "quote" }, `"${e.line}"`),
        h("p", { style: "font-size:16px;color:var(--ink-soft)" }, met ? `You met ${loc?.npcName || "them"} in ${loc?.village || "the world"}.` : `Not met yet. ${loc ? `${loc.npcName} works in ${loc.village}.` : ""}`),
        loc ? h("button", { class: "btn small", onclick: () => { g.setWaypoint(loc); this.toast("Waypoint set", `${loc.village}: ${e.name}`, k.icon("map_pin", 24)); this.closeAlmanac(); } }, "Show the way") : null);
      main.append(d);
    };
    render();
    if (selectId) { const e = entries.find((x) => x.id === selectId); if (e) detail(e); }
    setTimeout(() => search.focus(), 30);
  }
  closeAlmanac() {
    if (!this.alm) return;
    this.alm.remove(); this.alm = null;
    this.open = this.almPrev === "title" ? "title" : null;
    this.g.audio.sfx("sfx_page", 0.5);
  }

  // ---------------- Menu (Esc) ----------------
  openMenu(page = "main") {
    this.closeMenu();
    const g = this.g;
    const prev = this.open;
    this.open = "menu";
    const P = h("div", { class: "panel" });
    this.menu = h("div", { class: "overlay", id: "menu", onclick: (e) => { if (e.target === this.menu) this.closeMenu(); } }, P);
    this.menuPrev = prev === "menu" ? this.menuPrev : prev;
    const go = (p) => this.openMenu(p);
    if (page === "main") {
      P.append(h("h2", {}, "Paused"),
        h("div", { style: "display:flex;flex-direction:column;gap:10px;align-items:center" },
          h("button", { class: "btn", onclick: () => this.closeMenu() }, "Resume"),
          h("button", { class: "btn", onclick: () => { this.closeMenu(); this.openAlmanac(); } }, "The List"),
          h("button", { class: "btn", onclick: () => { this.closeMenu(); this.openMap(); } }, "Map"),
          h("button", { class: "btn", onclick: () => go("settings") }, "Settings"),
          h("button", { class: "btn", onclick: () => go("help") }, "How to play"),
          h("button", { class: "btn", onclick: () => go("credits") }, "Credits"),
          h("button", { class: "btn", onclick: () => { g.save(); this.closeMenu(); g.toTitle(); } }, "Save and quit")));
    } else if (page === "settings") {
      const s = g.settings;
      const slider = (label, key) => {
        const i = h("input", { type: "range", min: 0, max: 100, value: Math.round(s[key] * 100) });
        i.oninput = () => { s[key] = i.value / 100; g.applySettings(); };
        return h("div", { class: "setrow" }, label, i);
      };
      const select = (label, key, opts) => {
        const el = h("select", {}, ...opts.map(([v, t]) => h("option", { value: v, selected: s[key] === v ? "" : null }, t)));
        el.onchange = () => { s[key] = el.value; g.applySettings(true); };
        return h("div", { class: "setrow" }, label, el);
      };
      P.append(h("h2", {}, "Settings"),
        slider("Master volume", "master"), slider("Music", "music"), slider("Sounds", "sfx"), slider("Ambience", "amb"),
        select("Graphics", "quality", [["auto", "Auto (adapts to your computer)"], ["high", "High"], ["medium", "Medium"], ["low", "Low (old computers)"]]),
        select("Pixel size", "pixel", [["auto", "Auto"], ["2", "2x"], ["3", "3x"], ["4", "4x"], ["5", "5x"], ["6", "6x"]]),
        select("Depth of field", "dof", [["on", "On"], ["off", "Off"]]),
        select("Day length", "daylen", [["14", "14 minutes"], ["24", "24 minutes"], ["8", "8 minutes"]]),
        h("div", { style: "text-align:center;margin-top:12px" }, h("button", { class: "btn small", onclick: () => (this.menuPrev === "title" ? this.closeMenu() : go("main")) }, "Back")));
    } else if (page === "help") {
      P.append(h("h2", {}, "How to play"),
        h("div", { style: "font-size:17px;line-height:1.5" },
          h("p", {}, "This world holds thousands of villagers. Each one practises something only people can do. They wake up, walk to work, take breaks, gossip, go home at dusk and notice you."),
          h("p", {}, "Walk with WASD or the arrow keys, run with Shift. Press E to talk to someone. Meeting them adds their practice to The List (L). Visit again on another day to become friends; good friends will let you help out."),
          h("p", {}, "Glowing wayshrines sit in every village square. Press E at one to attune it, then fast travel from the Map (M). Notice boards list who lives in a village."),
          h("p", {}, "Gamepads work too: left stick moves, A talks, Y opens the list, X opens the map.")),
        h("div", { style: "text-align:center;margin-top:10px" }, h("button", { class: "btn small", onclick: () => go("main") }, "Back")));
    } else if (page === "credits") {
      P.style.width = "min(680px,100%)";
      P.append(h("h2", {}, "Credits"), h("div", { class: "credits", html: "" }));
      $(".credits", P).innerHTML = g.creditsHTML();
      P.append(h("div", { style: "text-align:center;margin-top:10px" }, h("button", { class: "btn small", onclick: () => (this.menuPrev === "title" ? this.closeMenu() : go("main")) }, "Back")));
    }
    this.root.append(this.menu);
  }
  closeMenu() {
    if (!this.menu) return;
    this.menu.remove(); this.menu = null;
    this.open = this.menuPrev === "title" ? "title" : null;
  }

  // ---------------- Map (M) ----------------
  openMap() {
    if (this.mapEl) return;
    const prev = this.open;
    this.open = "map";
    this.g.audio.sfx("sfx_page", 0.6);
    const k = this.kit;
    const cv = h("canvas");
    const tip = h("div", { class: "tip glass hidden" });
    this.mapEl = h("div", { class: "overlay", id: "map", onclick: (e) => { if (e.target === this.mapEl) this.closeMap(); } },
      h("div", { class: "frame panel" }, cv, tip,
        h("div", { class: "legend glass" }, h("span", {}, h("i", { style: "background:#fff" }), "you"), h("span", {}, h("i", { style: "background:#ffd25a" }), "villagers"), h("span", {}, h("i", { style: "background:#7ff7ff" }), "wayshrine"), h("span", {}, k.icon("map_pin", 14), "waypoint")),
        h("div", { class: "hint glass" }, "Drag to pan, wheel to zoom, click a village. ", k.key("M", 20), " close"),
        h("button", { class: "close", style: "color:#fff;text-shadow:0 2px 0 #000", onclick: () => this.closeMap() }, "x")));
    this.root.append(this.mapEl);
    this.mapPrev = prev;
    this.g.mapView.attach(cv, tip, this);
  }
  closeMap() {
    if (!this.mapEl) return;
    this.g.mapView.detach();
    this.mapEl.remove(); this.mapEl = null;
    this.open = this.mapPrev === "title" ? "title" : null;
  }
}
