// Instanced billboard sprites. One InstancedMesh per batch; static batches per chunk,
// dynamic batches (characters, animals, fx) rewritten every frame with no allocation.
// Static batches shrink to fit on commit and carry real bounds so off-screen chunks are culled.
import * as THREE from "three";
import { makeSpriteGeometry } from "./materials.js";

export const VIEW_PITCH = (54 * Math.PI) / 180; // camera pitch below horizontal
export const LEAN = (34 * Math.PI) / 180;       // sprite lean back from vertical
export const STRETCH = 1 / Math.cos(VIEW_PITCH - LEAN);
const C = Math.cos(LEAN), S = Math.sin(LEAN);
let sharedGeo = null;
export const spriteGeo = () => sharedGeo || (sharedGeo = makeSpriteGeometry(LEAN));


export class SpriteBatch {
  constructor(material, depthMaterial, capacity, { dynamic = false, palette = false, shadows = true } = {}) {
    this.dynamic = dynamic;
    this.material = material; this.depthMaterial = depthMaterial; this.shadows = shadows;
    this.n = 0;
    this.bounds = null;
    this.alloc(capacity, palette);
  }

  // (re)create typed arrays, geometry and mesh for `capacity` instances
  alloc(capacity, palette) {
    this.cap = capacity;
    const geo = spriteGeo().clone();
    this.mat = new Float32Array(capacity * 16);
    this.rect = new Float32Array(capacity * 4);
    this.anim = new Float32Array(capacity * 4);
    this.anchor = new Float32Array(capacity * 3);
    this.tint = new Float32Array(capacity * 4);
    this.sway = new Float32Array(capacity);
    const usage = this.dynamic ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage;
    const mk = (arr, n) => { const a = new THREE.InstancedBufferAttribute(arr, n); a.setUsage(usage); return a; };
    geo.setAttribute("aRect", (this.aRect = mk(this.rect, 4)));
    geo.setAttribute("aAnim", (this.aAnim = mk(this.anim, 4)));
    geo.setAttribute("aAnchor", (this.aAnchor = mk(this.anchor, 3)));
    geo.setAttribute("aTint", (this.aTint = mk(this.tint, 4)));
    geo.setAttribute("aSway", (this.aSway = mk(this.sway, 1)));
    this.pal = null; this.aPal = null;
    if (palette) {
      this.pal = new Float32Array(capacity);
      geo.setAttribute("aPal", (this.aPal = mk(this.pal, 1)));
    }
    const mesh = new THREE.InstancedMesh(geo, this.material, 0);
    // share our own matrix array (InstancedMesh would allocate a second one)
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(this.mat, 16);
    mesh.instanceMatrix.setUsage(usage);
    mesh.castShadow = this.shadows;
    // static scenery takes shadows (sampled at the sprite base by the material); per-frame
    // batches do not need the extra shadow lookups
    mesh.receiveShadow = !this.dynamic && SpriteBatch.staticShadows;
    if (this.depthMaterial) mesh.customDepthMaterial = this.depthMaterial;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.mesh = mesh;
  }

  clear() { this.n = 0; }

  // write a scale + translation matrix straight into the instance array (no Matrix4 round trip)
  _mtx(k, w, h, px, py, pz) {
    const e = this.mat, o = k * 16;
    e[o] = w; e[o + 1] = 0; e[o + 2] = 0; e[o + 3] = 0;
    e[o + 4] = 0; e[o + 5] = h; e[o + 6] = 0; e[o + 7] = 0;
    e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = h; e[o + 11] = 0;
    e[o + 12] = px; e[o + 13] = py; e[o + 14] = pz; e[o + 15] = 1;
  }

  // info: sprite info from Assets; x/z world ground position of anchor, y ground height
  add(info, x, y, z, flip = false, phase = 0, r = 1, g = 1, b = 1, a = 1, scale = 1, frame = -1, palRow = 0, sway = 0) {
    if (!info || this.n >= this.cap) return -1;
    const k = this.n++;
    this.sway[k] = sway;
    const w = (info.w / 16) * scale, h = (info.h / 16) * scale * STRETCH;
    const ax = info.ax / info.w, ay = (info.h - info.ay) / info.h;
    const axl = flip ? 1 - ax - 1 / info.w : ax;
    // place so the anchor pixel lands on (x,y,z)
    this._mtx(k, w, h, x - axl * w, y - C * ay * h, z + S * ay * h);
    const r4 = k * 4;
    if (frame >= 0) {
      this.rect[r4] = info.u0 + frame * info.du; this.rect[r4 + 1] = info.v0; this.rect[r4 + 2] = info.du; this.rect[r4 + 3] = info.dv;
      this.anim[r4] = 1; this.anim[r4 + 1] = 0; this.anim[r4 + 2] = 0;
    } else {
      this.rect[r4] = info.u0; this.rect[r4 + 1] = info.v0; this.rect[r4 + 2] = info.du; this.rect[r4 + 3] = info.dv;
      this.anim[r4] = info.frames; this.anim[r4 + 1] = info.fps; this.anim[r4 + 2] = phase;
    }
    this.anim[r4 + 3] = flip ? 1 : 0;
    const a3 = k * 3;
    this.anchor[a3] = axl; this.anchor[a3 + 1] = C * ay; this.anchor[a3 + 2] = -S * ay;
    this.tint[r4] = r; this.tint[r4 + 1] = g; this.tint[r4 + 2] = b; this.tint[r4 + 3] = a;
    if (this.pal) this.pal[k] = palRow;
    return k;
  }

  // raw add with explicit uv rect in texture space (chars atlas)
  addRect(u0, v0, du, dv, pw, ph, axPx, ayPx, x, y, z, flip, palRow, a = 1, r = 1, g = 1, b = 1) {
    if (this.n >= this.cap) return -1;
    const k = this.n++;
    this.sway[k] = 0;
    const w = pw / 16, h = (ph / 16) * STRETCH;
    const ax = axPx / pw, ay = (ph - ayPx) / ph;
    const axl = flip ? 1 - ax - 1 / pw : ax;
    this._mtx(k, w, h, x - axl * w, y - C * ay * h, z + S * ay * h);
    const r4 = k * 4;
    this.rect[r4] = u0; this.rect[r4 + 1] = v0; this.rect[r4 + 2] = du; this.rect[r4 + 3] = dv;
    this.anim[r4] = 1; this.anim[r4 + 1] = 0; this.anim[r4 + 2] = 0; this.anim[r4 + 3] = flip ? 1 : 0;
    const a3 = k * 3;
    this.anchor[a3] = axl; this.anchor[a3 + 1] = C * ay; this.anchor[a3 + 2] = -S * ay;
    this.tint[r4] = r; this.tint[r4 + 1] = g; this.tint[r4 + 2] = b; this.tint[r4 + 3] = a;
    if (this.pal) this.pal[k] = palRow;
    return k;
  }

  commit() {
    if (!this.dynamic) { this.commitStatic(); return; }
    const m = this.mesh, n = this.n;
    m.count = n;
    // upload only the live range; skip entirely when nothing is drawn
    const upd = (attr) => {
      if (attr.clearUpdateRanges) { attr.clearUpdateRanges(); if (n) attr.addUpdateRange(0, n * attr.itemSize); }
      if (n) attr.needsUpdate = true;
    };
    upd(m.instanceMatrix);
    upd(this.aRect); upd(this.aAnim); upd(this.aAnchor); upd(this.aTint); upd(this.aSway);
    if (this.aPal) upd(this.aPal);
  }

  // Static batches are built once per chunk with a generous capacity. Shrink them to exactly
  // what was added so GPU memory and the one-off upload stay small, and give them real bounds
  // so off-screen chunks are culled from both the main and the shadow pass.
  commitStatic() {
    const n = this.n;
    if (n && n < this.cap) {
      const old = { mat: this.mat, rect: this.rect, anim: this.anim, anchor: this.anchor, tint: this.tint, sway: this.sway, pal: this.pal, geo: this.mesh.geometry };
      this.alloc(n, !!old.pal);
      this.mat.set(old.mat.subarray(0, n * 16)); this.rect.set(old.rect.subarray(0, n * 4)); this.anim.set(old.anim.subarray(0, n * 4));
      this.anchor.set(old.anchor.subarray(0, n * 3)); this.tint.set(old.tint.subarray(0, n * 4)); this.sway.set(old.sway.subarray(0, n));
      if (old.pal) this.pal.set(old.pal.subarray(0, n));
      old.geo.dispose();
    }
    const m = this.mesh;
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    for (const a of [this.aRect, this.aAnim, this.aAnchor, this.aTint, this.aSway, this.aPal]) if (a) a.needsUpdate = true;
    if (n) {
      // bounding sphere over every quad (translation + its scaled extent), padded for wind sway and lean
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      const e = this.mat;
      for (let k = 0; k < n; k++) {
        const o = k * 16, px = e[o + 12], py = e[o + 13], pz = e[o + 14], w = e[o], h = e[o + 5];
        if (px < x0) x0 = px; if (px + w > x1) x1 = px + w;
        if (py < y0) y0 = py; if (py + h > y1) y1 = py + h;
        if (pz - h < z0) z0 = pz - h; if (pz > z1) z1 = pz;
      }
      const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      const r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 2;
      m.boundingSphere = new THREE.Sphere(c, r);
      m.frustumCulled = true;
    }
  }

  dispose() {
    // InstancedMesh.dispose releases the instance matrix buffer; geometry.dispose the rest
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
SpriteBatch.staticShadows = true;
