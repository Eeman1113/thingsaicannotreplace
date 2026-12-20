// Builds 3D terrain meshes for 16x16-tile chunks: tile tops with blended edges, cliff faces,
// animated water and waterfalls, bridges. One BufferGeometry per chunk, one material for all.
import * as THREE from "three";
import { G, F_WATER, F_BRIDGE, CHUNK } from "../defs.js";

export const STEP = 1.0;        // height of one terrace level in world units
export const WATER_DROP = 0.22; // water surface sits below the bank

// Rendered ground height of a tile. The sea (level 0) is drawn just under the lowest land so beaches
// shelve gently into the water instead of standing on a one-step cliff.
export function surfaceOf(world, x, y) {
  if (x < 0 || y < 0 || x >= world.W || y >= world.H) return 0;
  const i = y * world.W + x, h = world.height[i];
  if (world.flags[i] & F_WATER) return Math.max(h, 1) * STEP - WATER_DROP;
  return h * STEP;
}

const CANDS = {
  [G.WATER]: ["water_shallow", "water"],
  [G.DEEP]: ["ocean", "water_deep", "water_shallow"],
  [G.SAND]: ["beach", "sand_path"],
  [G.GRASS]: ["grass"],
  [G.MEADOW]: ["meadow", "meadow_grass", "grass_flowers", "grass"],
  [G.FOREST]: ["forest_floor", "dark_grass", "forest", "grass"],
  [G.DIRT]: ["path", "mud"],
  [G.PATH]: ["path", "sand_path"],
  [G.COBBLE]: ["cobble", "cobblestone", "cobble_road", "flagstone"],
  [G.PLAZA]: ["path", "sand_path"],
  [G.FARM]: ["farmland", "farmland_dry", "tilled", "dirt"],
  [G.SNOW]: ["snow"],
  [G.ICE]: ["ice", "snow"],
  [G.DESERT]: ["desert", "beach"],
  [G.SAVANNA]: ["savanna", "dry_grass", "savanna_grass", "meadow"],
  [G.MUD]: ["mud", "dirt"],
  [G.CLAY]: ["clay", "clay_bank", "mud"],
  [G.ROCK]: ["gravel", "moss_stone"],
  [G.SWAMP]: ["swamp", "mud"],
  [G.PLANK]: ["planks", "wood_planks", "plank", "bridge"],
  [G.GRAVEL]: ["gravel", "rock"],
  [G.WETSAND]: ["wet_sand", "beach"],
  [G.FARMWET]: ["farmland_wet", "farmland_watered", "farmland"],
  [G.MOSS]: ["moss_stone", "moss", "forest_floor"],
};
// materials that fray over their neighbours
const EDGE = {
  [G.PATH]: ["path_edge", "dirt_path_edge"],
  [G.PLAZA]: ["path_edge"],
  [G.GRASS]: ["grass_edge"],
  [G.MEADOW]: ["grass_edge"],
  [G.DIRT]: ["path_edge"],
  [G.SAND]: ["sand_edge"],
  [G.DESERT]: ["sand_edge"],
  [G.SNOW]: ["snow_edge"],
  [G.FARM]: ["farmland_edge", "farm_edge"],
  [G.FARMWET]: ["farmland_edge", "farm_edge"],
  [G.COBBLE]: ["cobble_edge"],
};
const WATERISH = new Set([G.WATER, G.DEEP]);
// materials that only fray over a specific set of neighbours (others fray over anything)
const EDGE_ONLY = {
  [G.GRASS]: new Set([G.FOREST, G.SAVANNA, G.SWAMP, G.MUD, G.DESERT, G.SNOW, G.GRAVEL, G.WETSAND, G.CLAY, G.ROCK]),
  [G.MEADOW]: new Set([G.FOREST, G.SAVANNA, G.SWAMP, G.MUD, G.WETSAND, G.CLAY, G.GRASS]),
  // loose sand drifts over soft ground, never over laid paths, planks or fields
  [G.SAND]: new Set([G.GRASS, G.MEADOW, G.FOREST, G.SAVANNA, G.SWAMP, G.MUD, G.CLAY, G.WETSAND, G.ROCK, G.GRAVEL, G.DESERT]),
  [G.DESERT]: new Set([G.GRASS, G.MEADOW, G.SAVANNA, G.MUD, G.CLAY, G.WETSAND, G.ROCK, G.GRAVEL]),
};
// pairs where only one side may fray, or both would draw ragged double edges
const EDGE_NOT = {
  [G.PATH]: new Set([G.COBBLE, G.FARM, G.FARMWET, G.PLANK]),
  [G.DIRT]: new Set([G.COBBLE, G.FARM, G.FARMWET, G.PLANK]),
  [G.PLAZA]: new Set([G.COBBLE, G.PLANK]),
  [G.FARM]: new Set([G.PATH, G.DIRT, G.PLAZA, G.COBBLE, G.FARMWET, G.PLANK]),
  [G.FARMWET]: new Set([G.PATH, G.DIRT, G.PLAZA, G.COBBLE, G.FARM, G.PLANK]),
  [G.COBBLE]: new Set([G.PLANK]),
  [G.SNOW]: new Set([G.PLANK]),
};

export class TerrainBuilder {
  constructor(world, assets, material) {
    this.w = world; this.a = assets; this.mat = material;
    const T = assets.tiles;
    this.cu = T.cell / T.w; this.cv = T.cell / T.h;
    this.resolved = {};
    for (const g of Object.values(G)) this.resolved[g] = this.resolveGroup(CANDS[g] || ["grass"]);
    this.edges = {};
    for (const [g, names] of Object.entries(EDGE)) {
      for (const n of names) if (T.map.has(n + "_1")) { this.edges[g] = n; break; }
    }
    this.shore = ["shore_edge", "water_shore_edge", "foam_edge", "shore_foam_edge", "water_edge"].find((n) => T.map.has(n + "_1")) || null;
    const pick = (...ns) => { for (const n of ns) { const v = this.resolveGroup([n], true); if (v) return v; } return null; };
    this.cliff = {
      [G.SNOW]: pick("cliff_snow", "snow_cliff"),
      [G.DESERT]: pick("cliff_sandstone", "sandstone_cliff"),
      [G.SAND]: pick("cliff_sandstone", "sandstone_cliff", "dirt_bank"),
      [G.SAVANNA]: pick("cliff_sandstone", "sandstone_cliff"),
      def: pick("cliff_rock", "cliff", "rock_cliff", "cliff_side", "cliff_earth"),
      earth: pick("cliff_earth", "dirt_bank", "earth_cliff"),
      lip: pick("cliff_rock_top", "cliff_grass_top"),
      lipEarth: pick("cliff_earth_top", "cliff_grass_top", "cliff_rock_top"),
      lipSnow: pick("cliff_snow_top"), lipSand: pick("cliff_sandstone_top"), lipBank: pick("dirt_bank_top"),
      bank: pick("dirt_bank", "cliff_earth", "bank"),
    };
    this.waterfall = pick("waterfall");
    this.waterfallTop = pick("waterfall_top");
    this.plankSide = pick("planks_side", "boards", "wall_boards");
  }

  resolveGroup(names, quiet) {
    const T = this.a.tiles;
    for (const n of names) {
      const g = T.groups.get(n);
      if (g && g.length) return g;
      if (T.map.has(n)) return [T.map.get(n)];
    }
    if (quiet) return null;
    // fallback: first tile in atlas
    const first = T.map.values().next().value;
    return first ? [first] : [{ x: 0, y: 0, frames: 1, fps: 1 }];
  }

  uvOf(t) { return [t.x * this.cu, t.y * this.cv]; }

  // grow-only scratch buffers shared by every chunk build (17 floats per vertex, 4 vertices per quad)
  ensure(quads) {
    if (this.capQ >= quads) return;
    let c = Math.max(this.capQ || 2048, 2048);
    while (c < quads) c *= 2;
    this.capQ = c;
    const V = c * 4;
    this.bPos = new Float32Array(V * 3); this.bNrm = new Float32Array(V * 3);
    this.bUv = new Float32Array(V * 2); this.bUv2 = new Float32Array(V * 2);
    this.bAnim = new Float32Array(V * 4); this.bEmit = new Float32Array(V); this.bAlt = new Float32Array(V * 2);
    this.bIdx = new Uint32Array(c * 6);
  }

  // edge and shore overlays resolved once per material and mask (no string building per tile)
  edgeTile(g, mask) {
    let tab = this.edgeCache?.[g];
    if (!tab) {
      this.edgeCache = this.edgeCache || {};
      const name = this.edges[g];
      tab = this.edgeCache[g] = [];
      for (let m = 0; m < 16; m++) tab[m] = name ? this.a.tiles.map.get(name + "_" + m) || null : null;
    }
    return tab[mask];
  }
  shoreTile(mask) {
    if (!this.shoreCache) {
      this.shoreCache = [];
      for (let m = 0; m < 16; m++) this.shoreCache[m] = this.shore ? this.a.tiles.map.get(this.shore + "_" + m) || null : null;
    }
    return this.shoreCache[mask];
  }

  build(cx, cy) {
    const { W, H, height, ground, flags } = this.w;
    const eps = 0.02 / 16;
    const cu = this.cu, cv = this.cv;
    this.ensure(1024);
    let nq = 0;
    let P = this.bPos, NR = this.bNrm, UV = this.bUv, UV2 = this.bUv2, AN = this.bAnim, EM = this.bEmit, AL = this.bAlt, IX = this.bIdx;
    // one quad: corners TL, TR, BR, BL; crop < 1 shows only the top part of the texture
    const quad = (x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz, t, t2, crop) => {
      if (nq >= this.capQ) {
        const keep = nq;
        const old = [this.bPos, this.bNrm, this.bUv, this.bUv2, this.bAnim, this.bEmit, this.bAlt, this.bIdx];
        this.ensure(keep + 1);
        [this.bPos, this.bNrm, this.bUv, this.bUv2, this.bAnim, this.bEmit, this.bAlt, this.bIdx].forEach((arr, k) => arr.set(old[k].subarray(0, Math.min(old[k].length, arr.length))));
        P = this.bPos; NR = this.bNrm; UV = this.bUv; UV2 = this.bUv2; AN = this.bAnim; EM = this.bEmit; AL = this.bAlt; IX = this.bIdx;
      }
      const v = nq * 4, p3 = v * 3, p2 = v * 2, p4 = v * 4;
      P[p3] = x0; P[p3 + 1] = y0; P[p3 + 2] = z0; P[p3 + 3] = x1; P[p3 + 4] = y1; P[p3 + 5] = z1;
      P[p3 + 6] = x2; P[p3 + 7] = y2; P[p3 + 8] = z2; P[p3 + 9] = x3; P[p3 + 10] = y3; P[p3 + 11] = z3;
      for (let k = 0; k < 12; k += 3) { NR[p3 + k] = nx; NR[p3 + k + 1] = ny; NR[p3 + k + 2] = nz; }
      const u0 = t.x * cu, v0 = t.y * cv, vb = crop ? v0 + cv * crop : v0 + cv - eps;
      UV[p2] = u0 + eps; UV[p2 + 1] = v0 + eps; UV[p2 + 2] = u0 + cu - eps; UV[p2 + 3] = v0 + eps;
      UV[p2 + 4] = u0 + cu - eps; UV[p2 + 5] = vb; UV[p2 + 6] = u0 + eps; UV[p2 + 7] = vb;
      const o0 = t2 ? t2.x * cu : 0, o1 = t2 ? t2.y * cv : 0;
      UV2[p2] = o0 + eps; UV2[p2 + 1] = o1 + eps; UV2[p2 + 2] = o0 + cu - eps; UV2[p2 + 3] = o1 + eps;
      UV2[p2 + 4] = o0 + cu - eps; UV2[p2 + 5] = o1 + cv - eps; UV2[p2 + 6] = o0 + eps; UV2[p2 + 7] = o1 + cv - eps;
      const fr = t.frames || 1, fps = t.fps || 4, f2 = t2 ? (t2.frames || 1) : 1, h2 = t2 ? 1 : 0;
      for (let k = 0; k < 16; k += 4) { AN[p4 + k] = fr; AN[p4 + k + 1] = fps; AN[p4 + k + 2] = f2; AN[p4 + k + 3] = h2; }
      EM[v] = EM[v + 1] = EM[v + 2] = EM[v + 3] = 0;
      AL.fill(0, p2, p2 + 8);
      const q6 = nq * 6;
      IX[q6] = v; IX[q6 + 1] = v + 3; IX[q6 + 2] = v + 2; IX[q6 + 3] = v; IX[q6 + 4] = v + 2; IX[q6 + 5] = v + 1;
      nq++;
    };
    const surf = (i) => ((flags[i] & F_WATER) ? Math.max(height[i], 1) * STEP - WATER_DROP : height[i] * STEP);
    const hv = (x, y, s) => (((Math.imul(x, 374761393) + Math.imul(y, 668265263) + s * 97) >>> 0) % 1000) / 1000;
    const variantOf = (arr, x, y, salt = 0) => {
      // first variant is the "plain" one; others sprinkle in
      if (arr.length === 1) return arr[0];
      const r = hv(x, y, salt);
      return r < 0.55 ? arr[0] : arr[1 + Math.floor((r - 0.55) / 0.45 * (arr.length - 1)) % (arr.length - 1)];
    };

    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    for (let y = y0; y < y0 + CHUNK && y < H; y++) {
      for (let x = x0; x < x0 + CHUNK && x < W; x++) {
        const i = y * W + x;
        const g = ground[i];
        const isW = (flags[i] & F_WATER) !== 0;
        const sy = surf(i);
        const iN = y > 0 ? i - W : i, iE = x < W - 1 ? i + 1 : i, iS = y < H - 1 ? i + W : i, iW = x > 0 ? i - 1 : i;
        // ---- top face ----
        let baseT, ovT = null;
        const own = this.resolved[g];
        if (this.edges[g]) {
          let mask = 0, other = -1;
          const only = EDGE_ONLY[g], not = EDGE_NOT[g];
          for (let k = 0; k < 4; k++) {
            const j = k === 0 ? iN : k === 1 ? iE : k === 2 ? iS : iW;
            const gn = ground[j];
            const same = gn === g || (g === G.PLAZA && (gn === G.PATH || gn === G.DIRT)) || ((g === G.PATH || g === G.DIRT) && (gn === G.PLAZA || gn === G.PATH || gn === G.DIRT));
            if (!same && !WATERISH.has(gn) && (!only || only.has(gn)) && (!not || !not.has(gn)) && height[j] === height[i]) {
              mask |= 1 << k;
              if (other < 0 || this.edges[gn] === undefined) other = gn;
            }
          }
          if (mask) {
            baseT = variantOf(this.resolved[other] || this.resolved[G.GRASS], x, y, 3);
            ovT = this.edgeTile(g, mask);
            if (!ovT) baseT = variantOf(own, x, y);
          } else baseT = variantOf(own, x, y);
        } else baseT = variantOf(own, x, y);
        if (isW && this.shore) {
          const mask = (flags[iN] & F_WATER ? 0 : 1) | (flags[iE] & F_WATER ? 0 : 2) | (flags[iS] & F_WATER ? 0 : 4) | (flags[iW] & F_WATER ? 0 : 8);
          if (mask) ovT = this.shoreTile(mask);
        }
        quad(x, sy, y, x + 1, sy, y, x + 1, sy, y + 1, x, sy, y + 1, 0, 1, 0, baseT, ovT, 0);

        // ---- side faces toward lower neighbours (S, E, W). North faces are never seen. ----
        for (let d = 0; d < 3; d++) {
          const j = d === 0 ? (y < H - 1 ? i + W : -1) : d === 1 ? (x < W - 1 ? i + 1 : -1) : (x > 0 ? i - 1 : -1);
          if (j < 0) continue;
          const sj = surf(j);
          if (sj >= sy - 0.001) continue;
          // pick face texture
          let tex;
          if (isW) tex = this.waterfall || this.resolved[G.WATER];
          else if (flags[i] & F_BRIDGE) tex = this.plankSide || this.resolved[G.PLANK];
          else if (sy - sj < 0.5) tex = this.cliff.bank || this.cliff.earth || this.cliff.def;
          else if (this.cliff[g]) tex = this.cliff[g];
          // soil under soft ground, bare rock only where the ground itself is stone
          else if (g === G.ROCK || g === G.GRAVEL || g === G.MOSS || g === G.COBBLE) tex = this.cliff.def || this.cliff.earth;
          else tex = (flags[j] & F_WATER) && sy - sj < 1.5 ? (this.cliff.bank || this.cliff.earth) : (this.cliff.earth || this.cliff.def);
          // split into unit-high slabs so the texture keeps its pixel scale
          let top = sy;
          let first = true;
          while (top > sj + 0.001) {
            const bot = Math.max(sj, top - STEP);
            let t = tex;
            if (first && !isW) {
              // a low step down to water: wet sand under beaches, an earthy bank elsewhere
              if (sy - sj < 0.5) t = (g === G.SAND || g === G.WETSAND || g === G.DESERT) ? this.resolved[G.WETSAND] : (this.cliff.lipBank || tex);
              else if (g === G.SNOW) t = this.cliff.lipSnow || tex;
              else if (g === G.DESERT || g === G.SAVANNA || g === G.SAND) t = this.cliff.lipSand || tex;
              else if (g === G.ROCK || g === G.GRAVEL || g === G.MOSS) t = this.cliff.lip || tex;
              else if (g === G.GRASS || g === G.MEADOW || g === G.FOREST || g === G.PATH || g === G.DIRT || g === G.FARM || g === G.CLAY || g === G.WETSAND) t = this.cliff.lipEarth || this.cliff.lip || tex;
            }
            if (isW && first && this.waterfallTop) t = this.waterfallTop;
            const tt = variantOf(t, x * 7 + (d === 1 ? 1 : 0), y * 3 + Math.round(top), 9);
            const frac = (top - bot) / STEP; // partial slab: crop texture from top
            const crop = frac < 0.999 ? frac : 0;
            if (d === 0) quad(x, top, y + 1, x + 1, top, y + 1, x + 1, bot, y + 1, x, bot, y + 1, 0, 0, 1, tt, null, crop);
            else if (d === 1) quad(x + 1, top, y + 1, x + 1, top, y, x + 1, bot, y, x + 1, bot, y + 1, 1, 0, 0, tt, null, crop);
            else quad(x, top, y, x, top, y + 1, x, bot, y + 1, x, bot, y, -1, 0, 0, tt, null, crop);
            top = bot; first = false;
          }
        }
      }
    }
    if (!nq) return null;
    const nv = nq * 4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.bPos.slice(0, nv * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(this.bNrm.slice(0, nv * 3), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(this.bUv.slice(0, nv * 2), 2));
    geo.setAttribute("aUv2", new THREE.BufferAttribute(this.bUv2.slice(0, nv * 2), 2));
    geo.setAttribute("aAnim", new THREE.BufferAttribute(this.bAnim.slice(0, nv * 4), 4));
    geo.setAttribute("aEmit", new THREE.BufferAttribute(this.bEmit.slice(0, nv), 1));
    geo.setAttribute("aAlt", new THREE.BufferAttribute(this.bAlt.slice(0, nv * 2), 2));
    const idx = this.bIdx.subarray(0, nq * 6);
    geo.setIndex(nv > 65535 ? new THREE.BufferAttribute(idx.slice(), 1) : new THREE.BufferAttribute(Uint16Array.from(idx), 1));
    // the chunk's bounds are known: skip the vertex scan
    let ymin = 1e9, ymax = -1e9;
    for (let k = 1; k < nv * 3; k += 3) { const yy = this.bPos[k]; if (yy < ymin) ymin = yy; if (yy > ymax) ymax = yy; }
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + CHUNK / 2, (ymin + ymax) / 2, y0 + CHUNK / 2), Math.hypot(CHUNK / 2, CHUNK / 2, (ymax - ymin) / 2) + 0.01);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }
}
