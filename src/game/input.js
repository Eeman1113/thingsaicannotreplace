// Keyboard + gamepad. `pressed` is edge-triggered and cleared each frame.
export class Input {
  constructor() {
    this.keys = new Set();
    this.pressedSet = new Set();
    this.pad = null;
    this.enabled = true;
    addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressedSet.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));
    addEventListener("blur", () => this.keys.clear());
    this.padPrev = {};
  }
  down(c) { return this.enabled && this.keys.has(c); }
  pressed(c) { return this.pressedSet.has(c); }
  consume(c) { this.pressedSet.delete(c); }
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const g = pads && [...pads].find((p) => p && p.connected);
    if (!g) { this.pad = null; return; }
    const dz = (v) => (Math.abs(v) < 0.2 ? 0 : v);
    const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed);
    let x = dz(g.axes[0] || 0), y = dz(g.axes[1] || 0);
    if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
    this.pad = { x, y, run: b(1) || b(7) };
    const map = { 0: "KeyE", 3: "KeyL", 2: "KeyM", 9: "Escape" };
    for (const [i, code] of Object.entries(map)) {
      const now = b(+i);
      if (now && !this.padPrev[i]) this.pressedSet.add(code);
      this.padPrev[i] = now;
    }
  }
  endFrame() { this.pressedSet.clear(); }
}
