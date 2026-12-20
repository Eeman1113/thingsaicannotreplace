// Streams chunks around the camera focus. Builds at most a few per frame (time-budgeted)
// and disposes far chunks so memory stays flat no matter how far you walk.
import * as THREE from "three";
import { CHUNK } from "../defs.js";
import { SpriteBatch } from "./sprites.js";
import { surfaceOf } from "./terrain.js";

const hash = (x, y, s) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export class ChunkManager {
  constructor({ scene, world, assets, terrain, buildings, spriteMat, spriteDepth, decoKinds, propSprite }) {
    Object.assign(this, { scene, world, assets, terrain, buildings, spriteMat, spriteDepth, decoKinds, propSprite });
    this.chunks = new Map();
    this.queue = [];
    this.radius = 3;
    this.lights = []; // flattened emissive sources in loaded chunks
    this.emitters = [];
    this.dirtyLights = true;
  }

  key(cx, cy) { return cy * this.world.CW + cx; }

  update(fx, fz, budgetMs = 5) {
    const W = this.world;
    const ccx = Math.floor(fx / CHUNK), ccy = Math.floor(fz / CHUNK);
    const R = this.radius;
    // wanted set: a box skewed north (the camera sees further up the screen)
    const want = new Set();
    for (let dy = -R - 1; dy <= R - 1; dy++) for (let dx = -R; dx <= R; dx++) {
      const cx = ccx + dx, cy = ccy + dy;
      if (cx < 0 || cy < 0 || cx >= W.CW || cy >= W.CH) continue;
      want.add(this.key(cx, cy));
    }
    // unload
    for (const [k, c] of this.chunks) {
      if (!want.has(k)) {
        const cx = k % W.CW, cy = (k / W.CW) | 0;
        if (Math.abs(cx - ccx) > R + 1 || Math.abs(cy - ccy) > R + 1) { this.disposeChunk(c); this.chunks.delete(k); this.dirtyLights = true; }
      }
    }
    // queue missing, nearest first
    const missing = [];
    for (const k of want) if (!this.chunks.has(k)) {
      const cx = k % W.CW, cy = (k / W.CW) | 0;
      missing.push([k, cx, cy, (cx - ccx) ** 2 + (cy - ccy + 0.5) ** 2]);
    }
    missing.sort((a, b) => a[3] - b[3]);
    const t0 = performance.now();
    for (const [k, cx, cy] of missing) {
      if (performance.now() - t0 > budgetMs && this.chunks.size > 0) break;
      this.chunks.set(k, this.buildChunk(cx, cy));
      this.dirtyLights = true;
    }
    if (this.dirtyLights) this.collectLights();
    return missing.length;
  }

  // build everything synchronously (used before first frame / after teleport)
  warm(fx, fz) {
    this.update(fx, fz, 1e9);
  }

  buildChunk(cx, cy) {
    const W = this.world, A = this.assets;
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const chunk = { cx, cy, group, lights: [], emitters: [], batch: null, terrain: null, bld: null };
    const t = this.terrain.build(cx, cy);
    if (t) { group.add(t); chunk.terrain = t; }
    // static sprites: decorations + props
    const decoCount = [];
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const props = W.chunkProps.get(this.key(cx, cy)) || [];
    let cap = props.length + 8;
    for (let y = y0; y < y0 + CHUNK; y++) for (let x = x0; x < x0 + CHUNK; x++) if (W.inside(x, y) && W.deco[y * W.W + x]) cap++;
    const batch = new SpriteBatch(this.spriteMat, this.spriteDepth, cap, { dynamic: false });
    for (let y = y0; y < y0 + CHUNK; y++) for (let x = x0; x < x0 + CHUNK; x++) {
      if (!W.inside(x, y)) continue;
      const d = W.deco[y * W.W + x];
      if (!d) continue;
      const kind = this.decoKinds[d - 1];
      const r = hash(x, y, 7);
      const info = A.variant(kind.sprite, r);
      if (!info) continue;
      const jx = kind.tree ? (hash(x, y, 2) - 0.5) * 0.3 : (hash(x, y, 2) - 0.5) * 0.6;
      const jz = kind.tree ? (hash(x, y, 3) - 0.5) * 0.2 : (hash(x, y, 3) - 0.5) * 0.6;
      const flip = hash(x, y, 5) < 0.5;
      const sc = kind.tree ? 0.9 + hash(x, y, 4) * 0.2 : 1;
      const tint = kind.tree ? 0.92 + hash(x, y, 6) * 0.1 : 1;
      // wind: px of sway at the top. grass and reeds move most, tree crowns a little, rocks not at all
      const sway = kind.tree ? 0.05 : (kind.cover && !/rock|shell|drift|ice|mushroom|lily|lotus/.test(kind.sprite)) ? 0.09 : /bush|hedge/.test(kind.sprite) ? 0.03 : 0;
      batch.add(info, x + 0.5 + jx, surfaceOf(W, x, y), y + 0.62 + jz, flip, hash(x, y, 8) * 10, tint, tint, tint, 1, sc, -1, 0, sway);
      if (info.light && kind.sprite === "crystal") chunk.lights.push(this.lightFrom(info, x + 0.5, surfaceOf(W, x, y), y + 0.6, false, sc));
    }
    for (const p of props) {
      const info = this.propSprite(p);
      if (!info) continue;
      const fw = info.foot ? info.foot[0] : 1;
      // dx/dz let rails and fences sit on a tile edge instead of its middle
      const ax = (fw % 2 === 1 ? p.x + 0.5 : p.x + (fw > 1 ? 0 : 0.5)) + (p.dx || 0);
      const flip = !!p.flip;
      const gy = surfaceOf(W, p.x, p.y);
      const pz = p.y + (p.dz !== undefined ? p.dz : 0.85);
      batch.add(info, ax, gy, pz, flip, hash(p.x, p.y, 1) * 10);
      p._info = info;
      if (info.light) chunk.lights.push(this.lightFrom(info, ax, gy, pz, flip, 1));
      if (info.fx) chunk.emitters.push({ fx: info.fx, x: ax + ((info.light ? info.light.x : info.w / 2) - info.ax) / 16 * (flip ? -1 : 1), y: gy + (info.ay - (info.light ? info.light.y : info.h * 0.3)) / 16 * 1.1, z: p.y + 0.8, acc: 0, p });
    }
    batch.commit();
    if (batch.n) { group.add(batch.mesh); chunk.batch = batch; } else batch.dispose();
    // buildings
    const blds = W.chunkBuildings.get(this.key(cx, cy)) || [];
    if (blds.length) {
      const bm = this.buildings.build(blds);
      if (bm) { group.add(bm.mesh); chunk.bld = bm.mesh; for (const l of bm.lights) chunk.lights.push(l); }
    }
    group.updateMatrixWorld(true);
    this.scene.add(group);
    return chunk;
  }

  lightFrom(info, x, y, z, flip, sc) {
    const L = info.light;
    const lx = x + ((L.x - info.ax) / 16) * (flip ? -1 : 1) * sc;
    const ly = y + ((info.ay - L.y) / 16) * sc * 1.05;
    const c = new THREE.Color(L.color || "#ffb060");
    return { x: lx, y: ly + 0.1, z: z - 0.1, gy: y, color: c, r: L.r || 4, flicker: /fire|forge|kiln|oven|camp|furnace|bonfire|cauldron/.test(info.name) };
  }

  collectLights() {
    this.lights.length = 0; this.emitters.length = 0;
    for (const c of this.chunks.values()) { for (const l of c.lights) this.lights.push(l); for (const e of c.emitters) this.emitters.push(e); }
    this.dirtyLights = false;
  }

  disposeChunk(c) {
    this.scene.remove(c.group);
    if (c.terrain) c.terrain.geometry.dispose();
    if (c.batch) c.batch.dispose();
    if (c.bld) c.bld.geometry.dispose();
  }

  clear() {
    for (const c of this.chunks.values()) this.disposeChunk(c);
    this.chunks.clear();
    this.dirtyLights = true;
  }
}
