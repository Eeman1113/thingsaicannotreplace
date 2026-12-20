// World data + queries shared by the renderer, NPC brains and the player.
import { F_BLOCK, F_WATER, F_BUILDING, F_ROAD, CHUNK } from "../defs.js";
import { STEP, WATER_DROP } from "../engine/terrain.js";

export class World {
  constructor(data, entries) {
    Object.assign(this, data);
    this.entries = entries;
    this.N = this.W * this.H;
    this.CW = Math.ceil(this.W / CHUNK);
    this.CH = Math.ceil(this.H / CHUNK);
    // dynamic occupancy for NPC soft avoidance is handled by the NPC system
    // index props and buildings by chunk
    this.chunkProps = new Map();
    this.chunkBuildings = new Map();
    const key = (cx, cy) => cy * this.CW + cx;
    for (const p of this.props) {
      const k = key((p.x / CHUNK) | 0, (p.y / CHUNK) | 0);
      if (!this.chunkProps.has(k)) this.chunkProps.set(k, []);
      this.chunkProps.get(k).push(p);
    }
    for (const b of this.buildings) {
      const k = key((b.door[0] / CHUNK) | 0, (b.door[1] / CHUNK) | 0);
      if (!this.chunkBuildings.has(k)) this.chunkBuildings.set(k, []);
      this.chunkBuildings.get(k).push(b);
    }
    // settlement lookup grid (coarse) for "where am I"
    this.settleGrid = new Int16Array(this.CW * this.CH).fill(-1);
    for (const s of this.settlements) {
      const r = s.r + 4;
      for (let cy = ((s.y - r) / CHUNK) | 0; cy <= ((s.y + r) / CHUNK) | 0; cy++)
        for (let cx = ((s.x - r) / CHUNK) | 0; cx <= ((s.x + r) / CHUNK) | 0; cx++)
          if (cx >= 0 && cy >= 0 && cx < this.CW && cy < this.CH) this.settleGrid[cy * this.CW + cx] = s.id;
    }
  }

  idx(x, y) { return y * this.W + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.W && y < this.H; }
  level(x, y) { return this.inside(x, y) ? this.height[y * this.W + x] : 0; }
  surface(x, y) {
    if (!this.inside(x, y)) return 0;
    const i = y * this.W + x;
    return (this.flags[i] & F_WATER) ? Math.max(this.height[i], 1) * STEP - WATER_DROP : this.height[i] * STEP;
  }
  // smooth ground height under a continuous point, for characters (steps blend over a tiny ramp)
  groundAt(fx, fz) {
    const x = Math.floor(fx), y = Math.floor(fz);
    return this.surface(x, y);
  }
  blocked(x, y) {
    if (!this.inside(x, y)) return true;
    return (this.flags[y * this.W + x] & F_BLOCK) !== 0;
  }
  // can a walker move from tile a to tile b?
  canStep(ax, ay, bx, by) {
    if (this.blocked(bx, by)) return false;
    return Math.abs(this.level(ax, ay) - this.level(bx, by)) <= 1;
  }
  isRoad(x, y) { return this.inside(x, y) && (this.flags[y * this.W + x] & F_ROAD) !== 0; }
  isBuilding(x, y) { return this.inside(x, y) && (this.flags[y * this.W + x] & F_BUILDING) !== 0; }

  settlementAt(x, y) {
    const cx = (x / CHUNK) | 0, cy = (y / CHUNK) | 0;
    if (cx < 0 || cy < 0 || cx >= this.CW || cy >= this.CH) return null;
    const id = this.settleGrid[cy * this.CW + cx];
    if (id < 0) return null;
    const s = this.settlements[id];
    return Math.hypot(s.x - x, s.y - y) < s.r + 6 ? s : null;
  }
  biomeAt(x, y) { return this.inside(x, y) ? this.biome[y * this.W + x] : 0; }
}
