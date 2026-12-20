// Instanced billboard sprites. One InstancedMesh per batch; static batches per chunk,
// dynamic batches (characters, animals, fx) rewritten every frame with no allocation.
import * as THREE from "three";
import { makeSpriteGeometry } from "./materials.js";

export const VIEW_PITCH = (54 * Math.PI) / 180; // camera pitch below horizontal
export const LEAN = (34 * Math.PI) / 180;       // sprite lean back from vertical
export const STRETCH = 1 / Math.cos(VIEW_PITCH - LEAN);
const C = Math.cos(LEAN), S = Math.sin(LEAN);
let sharedGeo = null;
export const spriteGeo = () => sharedGeo || (sharedGeo = makeSpriteGeometry(LEAN));

const _m = new THREE.Matrix4();

export class SpriteBatch {
  constructor(material, depthMaterial, capacity, { dynamic = false, palette = false, shadows = true } = {}) {
    this.cap = capacity;
    const geo = spriteGeo().clone();
    this.rect = new Float32Array(capacity * 4);
    this.anim = new Float32Array(capacity * 4);
    this.anchor = new Float32Array(capacity * 3);
    this.tint = new Float32Array(capacity * 4);
    this.sway = new Float32Array(capacity);
    const usage = dynamic ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage;
    const mk = (arr, n) => { const a = new THREE.InstancedBufferAttribute(arr, n); a.setUsage(usage); return a; };
    geo.setAttribute("aRect", (this.aRect = mk(this.rect, 4)));
    geo.setAttribute("aAnim", (this.aAnim = mk(this.anim, 4)));
    geo.setAttribute("aAnchor", (this.aAnchor = mk(this.anchor, 3)));
    geo.setAttribute("aTint", (this.aTint = mk(this.tint, 4)));
    geo.setAttribute("aSway", (this.aSway = mk(this.sway, 1)));
    if (palette) {
      this.pal = new Float32Array(capacity);
      geo.setAttribute("aPal", (this.aPal = mk(this.pal, 1)));
    }
    const mesh = new THREE.InstancedMesh(geo, material, capacity);
    mesh.instanceMatrix.setUsage(usage);
    mesh.castShadow = shadows;
    mesh.receiveShadow = false;
    if (depthMaterial) mesh.customDepthMaterial = depthMaterial;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.mesh = mesh;
    this.n = 0;
    this.bounds = null;
  }

  clear() { this.n = 0; }

  // info: sprite info from Assets; x/z world ground position of anchor, y ground height
  add(info, x, y, z, flip = false, phase = 0, r = 1, g = 1, b = 1, a = 1, scale = 1, frame = -1, palRow = 0, sway = 0) {
    if (!info || this.n >= this.cap) return -1;
    const k = this.n++;
    this.sway[k] = sway;
    const w = (info.w / 16) * scale, h = (info.h / 16) * scale * STRETCH;
    const ax = info.ax / info.w, ay = (info.h - info.ay) / info.h;
    const axl = flip ? 1 - ax - 1 / info.w : ax;
    // place so the anchor pixel lands on (x,y,z)
    const px = x - axl * w, py = y - C * ay * h, pz = z + S * ay * h;
    _m.makeScale(w, h, h);
    _m.elements[12] = px; _m.elements[13] = py; _m.elements[14] = pz;
    this.mesh.setMatrixAt(k, _m);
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
    _m.makeScale(w, h, h);
    _m.elements[12] = x - axl * w; _m.elements[13] = y - C * ay * h; _m.elements[14] = z + S * ay * h;
    this.mesh.setMatrixAt(k, _m);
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
    const m = this.mesh;
    m.count = this.n;
    m.instanceMatrix.needsUpdate = true;
    const upd = (attr) => { attr.needsUpdate = true; attr.clearUpdateRanges?.(); attr.addUpdateRange?.(0, this.n * attr.itemSize); };
    upd(m.instanceMatrix);
    upd(this.aRect); upd(this.aAnim); upd(this.aAnchor); upd(this.aTint); upd(this.aSway);
    if (this.aPal) upd(this.aPal);
  }

  dispose() { this.mesh.geometry.dispose(); }
}
