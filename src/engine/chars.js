// Draws characters (body + hair + hat) from the index-encoded atlas into a palette-swapped batch.
export class CharDrawer {
  constructor(assets) {
    this.a = assets;
    const C = assets.chars;
    this.ok = !!C;
    if (!C) return;
    this.J = C.json; this.O = C.overlay; this.oy = C.overlayY;
    this.TW = C.W; this.TH = C.H;
    this.cell = this.J.cell || 32;
    this.ax = this.J.ax ?? 16; this.ay = this.J.ay ?? 30;
    this.ocell = this.O?.cell || 24; this.oax = this.O?.ax ?? 12; this.oay = this.O?.ay ?? 8;
    this.hats = this.O ? (this.O.hats || this.O.headwear || {}) : {};
    this.hair = this.O ? (this.O.hair || {}) : {};
  }

  anim(name) { return this.J.anims[name] || this.J.anims.idle_down; }

  frameOf(name, t, frameOverride = -1) {
    const A = this.anim(name);
    if (!A) return 0;
    if (frameOverride >= 0) return frameOverride % A.frames;
    return Math.floor(t * (A.fps || 6)) % (A.frames || 1);
  }

  // c: {anim, animT, flip, x, y, z, pal, hairStyle, hat, alpha}
  draw(batch, c) {
    if (!this.ok || c.alpha <= 0.01) return;
    let name = c.anim;
    if (!this.J.anims[name]) name = "idle_down";
    const A = this.J.anims[name];
    if (!A) return;
    const f = this.frameOf(name, c.animT);
    const cell = this.cell, TW = this.TW, TH = this.TH;
    const hd = this.J.head && this.J.head[name] ? this.J.head[name][f] || this.J.head[name][0] : null;
    // only side-facing frames are mirrored: a mirrored front or back view would flip the baked
    // top-left lighting and any asymmetric detail, and its overlays with it
    const flip = !!c.flip && (hd ? hd[2] === "side" : !/_(down|up)$/.test(name) && name !== "sleep");
    // body
    batch.addRect((A.x + f * cell) / TW, A.y / TH, cell / TW, cell / TH, cell, cell, this.ax, this.ay, c.x, c.y, c.z, flip, c.pal, c.alpha);
    // overlays
    if (!this.O || !hd) return;
    const [hx, hy, facing] = hd;
    const hat = c.hat ? this.hats[c.hat] : null;
    const layers = [];
    if (c.hairStyle && this.hair[c.hairStyle] && !(hat && hat.hidesHair)) layers.push(this.hair[c.hairStyle]);
    if (hat) layers.push(hat);
    let off = 0.012;
    for (const L of layers) {
      const r = L[facing] || L.down;
      if (!r) continue;
      const oc = this.ocell;
      // overlay anchor pixel (oax,oay) must land on body pixel (hx,hy); express as a "feet" anchor
      // (mirroring keeps this relation, so the same anchor works flipped or not)
      const axPx = this.ax - (hx - this.oax), ayPx = this.ay - (hy - this.oay);
      // render slightly toward the camera so it wins the depth test
      const dz = off * 0.588, dy = off * 0.809; // along the view ray (pitch 54deg)
      batch.addRect(r.x / TW, (r.y + this.oy) / TH, oc / TW, oc / TH, oc, oc, axPx, ayPx, c.x, c.y + dy, c.z + dz, flip, c.pal, c.alpha);
      off += 0.012;
    }
  }
}
