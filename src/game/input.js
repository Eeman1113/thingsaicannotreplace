// Keyboard, gamepad and touch, all funnelled into one small API.
//   down(code)    held keys (keyboard only)
//   pressed(code) edge-triggered, cleared each frame
//   ax, ay        analog movement from the stick or the touch joystick, length <= 1
//   runHeld       run from a pad button or the touch run toggle
// Gamepad and touch buttons are delivered as synthetic key events so menus, dialogs and the
// game all react exactly as they do to the keyboard. Nothing here allocates per frame.
const PREVENT = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"]);
const KEYS = { KeyE: "e", KeyL: "l", KeyM: "m", Escape: "Escape", Enter: "Enter", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight" };
const DEAD = 0.2;

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressedSet = new Set();
    this.pad = null;          // kept for compatibility: { x, y, run } when a pad is active
    this.ax = 0; this.ay = 0; this.runHeld = false;
    this.enabled = true;
    this.device = "keys";
    this.onDevice = null;
    this.mode = "boot"; this.uiOpen = null;
    this.padIndex = -1;
    this.padPrev = new Uint8Array(20);
    this.padRepeat = { dir: "", t: 0 };
    this.padState = { x: 0, y: 0, run: false };
    this.touch = { id: -1, ox: 0, oy: 0, x: 0, y: 0, run: false };
    try { document.documentElement.classList.add("input-keys"); } catch { /* no DOM */ }
    addEventListener("keydown", (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.isTrusted) this.setDevice("keys");
      if (!this.keys.has(e.code)) this.pressedSet.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    const reset = () => { this.keys.clear(); this.touchEnd(); };
    addEventListener("blur", reset);
    document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); });
    addEventListener("gamepadconnected", (e) => { this.padIndex = e.gamepad.index; this.setDevice("pad"); });
    addEventListener("gamepaddisconnected", (e) => { if (e.gamepad.index === this.padIndex) { this.padIndex = -1; this.pad = null; } });
    // touch UI appears for coarse pointers, or the first time someone touches the screen
    this.touchEl = null;
    const coarse = matchMedia && matchMedia("(pointer: coarse)").matches;
    if (coarse) this.buildTouch();
    addEventListener("touchstart", () => { if (!this.touchEl) this.buildTouch(); this.setDevice("touch"); }, { passive: true, capture: true });
  }

  down(c) { return this.enabled && this.keys.has(c); }
  pressed(c) { return this.pressedSet.has(c); }
  consume(c) { this.pressedSet.delete(c); }
  endFrame() { this.pressedSet.clear(); }

  setDevice(d) {
    if (this.device === d) return;
    this.device = d;
    // lets the stylesheet swap key hints for touch or pad ones: html.input-touch / input-pad / input-keys
    const cl = document.documentElement.classList;
    cl.remove("input-keys", "input-pad", "input-touch"); cl.add("input-" + d);
    this.syncTouch();
    if (this.onDevice) this.onDevice(d);
  }

  // the game tells us where it is so pads and touch can behave sensibly
  setContext(mode, uiOpen) {
    if (mode === this.mode && uiOpen === this.uiOpen) return;
    this.mode = mode; this.uiOpen = uiOpen;
    this.syncTouch();
  }

  // a key press as if it came from the keyboard (UI handlers listen on document, the game on window)
  tap(code) {
    const key = KEYS[code] || code;
    const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document;
    target.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true }));
    target.dispatchEvent(new KeyboardEvent("keyup", { key, code, bubbles: true, cancelable: true }));
    this.keys.delete(code);
  }

  // ---------------- gamepad ----------------
  poll(dt = 1 / 60) {
    let g = null;
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      if (pads) {
        if (this.padIndex >= 0 && pads[this.padIndex] && pads[this.padIndex].connected) g = pads[this.padIndex];
        else for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) { g = pads[i]; this.padIndex = i; break; }
      }
    }
    let x = 0, y = 0, run = false;
    if (g) {
      const btn = (i) => !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.4));
      // radial dead zone, rescaled so the stick still reaches full speed smoothly
      let sx = g.axes[0] || 0, sy = g.axes[1] || 0;
      const m = Math.hypot(sx, sy);
      if (m < DEAD) { sx = 0; sy = 0; } else { const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m; sx *= k; sy *= k; }
      if (btn(14)) sx = -1; if (btn(15)) sx = 1; if (btn(12)) sy = -1; if (btn(13)) sy = 1;
      const mm = Math.hypot(sx, sy); if (mm > 1) { sx /= mm; sy /= mm; }
      const ui = this.uiOpen && this.uiOpen !== "map";
      const anyBtn = btn(0) || btn(1) || btn(2) || btn(3) || btn(9) || mm > 0.5;
      if (anyBtn) this.setDevice("pad");
      // buttons, edge-triggered
      const edge = (i) => { const now = btn(i) ? 1 : 0, was = this.padPrev[i]; this.padPrev[i] = now; return now && !was; };
      if (edge(0)) {
        const a = document.activeElement;
        if (ui && a && a !== document.body && (a.tagName === "BUTTON" || a.tagName === "A")) a.click();
        else this.tap("KeyE");
      }
      if (edge(1)) { if (this.uiOpen && this.uiOpen !== "title") this.tap("Escape"); }
      if (edge(2)) this.tap("KeyM");
      if (edge(3)) this.tap("KeyL");
      if (edge(8)) this.tap("KeyM");
      if (edge(9)) this.tap("Escape");
      // run: hold B while walking, or any shoulder/trigger
      run = (!this.uiOpen && btn(1)) || btn(4) || btn(5) || btn(6) || btn(7);
      if (ui) {
        // stick and d-pad move focus through menus, with key-like auto repeat
        const dir = Math.abs(sy) > 0.6 ? (sy < 0 ? "ArrowUp" : "ArrowDown") : Math.abs(sx) > 0.6 ? (sx < 0 ? "ArrowLeft" : "ArrowRight") : "";
        const R = this.padRepeat;
        if (dir !== R.dir) { R.dir = dir; R.t = 0.38; if (dir) this.tap(dir); }
        else if (dir) { R.t -= dt; if (R.t <= 0) { R.t = 0.12; this.tap(dir); } }
      } else { x = sx; y = sy; this.padRepeat.dir = ""; }
      const P = this.padState; P.x = x; P.y = y; P.run = run;
      this.pad = P;
    } else this.pad = null;
    // combine with the touch joystick
    const T = this.touch;
    if (T.id >= 0) {
      const R = 52;
      let tx = (T.x - T.ox) / R, ty = (T.y - T.oy) / R;
      const m = Math.hypot(tx, ty);
      if (m < 0.12) { tx = 0; ty = 0; } else if (m > 1) { tx /= m; ty /= m; }
      x += tx; y += ty;
    }
    const mm = Math.hypot(x, y); if (mm > 1) { x /= mm; y /= mm; }
    this.ax = x; this.ay = y;
    this.runHeld = run || T.run;
  }

  // ---------------- touch ----------------
  buildTouch() {
    if (this.touchEl || !document.body) return;
    const css = (el, s) => { el.style.cssText = s; return el; };
    const div = (s) => css(document.createElement("div"), s);
    const root = div("position:fixed;inset:0;pointer-events:none;z-index:1;display:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;");
    root.id = "touch";
    // left half: a joystick that appears where the thumb lands
    const zone = div("position:absolute;left:0;bottom:0;width:50%;height:70%;pointer-events:auto;touch-action:none;");
    const base = div("position:absolute;width:112px;height:112px;margin:-56px 0 0 -56px;border-radius:50%;background:rgba(20,16,28,0.28);border:3px solid rgba(255,255,255,0.35);box-shadow:0 0 0 3px rgba(0,0,0,0.25);display:none;");
    const knob = div("position:absolute;left:50%;top:50%;width:50px;height:50px;margin:-25px 0 0 -25px;border-radius:50%;background:rgba(255,246,220,0.82);border:3px solid #2b1d14;");
    base.append(knob); zone.append(base);
    const T = this.touch;
    zone.addEventListener("pointerdown", (e) => {
      if (T.id >= 0) return;
      e.preventDefault();
      T.id = e.pointerId; T.ox = T.x = e.clientX; T.oy = T.y = e.clientY;
      zone.setPointerCapture?.(e.pointerId);
      base.style.left = e.clientX + "px"; base.style.top = e.clientY - zone.getBoundingClientRect().top + "px";
      base.style.display = "block"; knob.style.transform = "translate(0,0)";
    });
    zone.addEventListener("pointermove", (e) => {
      if (e.pointerId !== T.id) return;
      T.x = e.clientX; T.y = e.clientY;
      let dx = T.x - T.ox, dy = T.y - T.oy;
      const m = Math.hypot(dx, dy), R = 52;
      if (m > R) { dx *= R / m; dy *= R / m; }
      knob.style.transform = `translate(${dx | 0}px,${dy | 0}px)`;
    });
    const up = (e) => { if (e.pointerId === T.id) this.touchEnd(); };
    zone.addEventListener("pointerup", up); zone.addEventListener("pointercancel", up); zone.addEventListener("lostpointercapture", up);
    this.touchBase = base;
    // right side: big action button and a cluster of small ones
    const btn = (label, s, onDown) => {
      const b = div(`position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 15px \"Atkinson Hyperlegible Next\",system-ui,sans-serif;color:#fff;text-shadow:0 2px 0 #000;background:rgba(20,16,28,0.45);border:3px solid rgba(255,255,255,0.5);box-shadow:0 3px 0 rgba(0,0,0,0.35);${s}`);
      b.textContent = label;
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); b.style.background = "rgba(255,210,90,0.55)"; onDown(); });
      const rel = () => { b.style.background = this.touch.run && b === this.runBtn ? "rgba(255,210,90,0.45)" : "rgba(20,16,28,0.45)"; };
      b.addEventListener("pointerup", rel); b.addEventListener("pointercancel", rel); b.addEventListener("pointerleave", rel);
      b._rel = rel;
      return b;
    };
    const R = "env(safe-area-inset-right, 0px)", Bt = "env(safe-area-inset-bottom, 0px)";
    const act = btn("Talk", `right:calc(28px + ${R});bottom:calc(40px + ${Bt});width:84px;height:84px;font-size:17px;`, () => this.tap("KeyE"));
    this.runBtn = btn("Run", `right:calc(124px + ${R});bottom:calc(30px + ${Bt});width:62px;height:62px;`, () => { T.run = !T.run; });
    const list = btn("List", `right:calc(34px + ${R});bottom:calc(138px + ${Bt});width:54px;height:54px;font-size:13px;`, () => this.tap("KeyL"));
    const map = btn("Map", `right:calc(100px + ${R});bottom:calc(112px + ${Bt});width:54px;height:54px;font-size:13px;`, () => this.tap("KeyM"));
    const menu = btn("II", `right:calc(16px + ${R});top:calc(50% - 22px);width:44px;height:44px;font-size:14px;`, () => this.tap("Escape"));
    root.append(zone, act, this.runBtn, list, map, menu);
    const ui = document.getElementById("ui");
    // below #ui so dialogs, menus and the map always sit on top of the controls
    if (ui && ui.parentNode) ui.parentNode.insertBefore(root, ui); else document.body.append(root);
    this.touchEl = root;
    this.syncTouch();
  }
  touchEnd() {
    const T = this.touch;
    T.id = -1; T.x = T.ox; T.y = T.oy;
    if (this.touchBase) this.touchBase.style.display = "none";
  }
  syncTouch() {
    if (!this.touchEl) return;
    const show = this.device === "touch" && this.mode === "play" && !this.uiOpen;
    const v = show ? "block" : "none";
    if (this.touchEl.style.display !== v) this.touchEl.style.display = v;
    if (!show) this.touchEnd();
    if (this.runBtn) this.runBtn._rel();
  }
}
