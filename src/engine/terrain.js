// Builds 3D terrain meshes for 16x16-tile chunks: tile tops with blended edges, cliff faces,
// animated water and waterfalls, bridges. One BufferGeometry per chunk, one material for all.
import * as THREE from "three";
import { G, F_WATER, F_BRIDGE, CHUNK } from "../defs.js";

export const STEP = 1.0;        // height of one terrace level in world units
export const WATER_DROP = 0.22; // water surface sits below the bank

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
  [G.GRASS]: new Set([G.FOREST, G.SAVANNA, G.SWAMP, G.MUD, G.DESERT, G.SNOW, G.GRAVEL]),
  [G.MEADOW]: new Set([G.FOREST, G.SAVANNA, G.SWAMP, G.MUD]),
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

  build(cx, cy) {
    const { W, H, height, ground, flags } = this.w;
    const pos = [], uv = [], uv2 = [], anim = [], emit = [], alt = [], nrm = [], idx = [];
    const eps = 0.02 / 16;
    const cu = this.cu, cv = this.cv;
    let vtx = 0;
    const quad = (p, n, t, t2, an) => {
      // p: 4 corners [x,y,z]*4 in order TL, TR, BR, BL (TL maps to tile top-left)
      const [u0, v0] = this.uvOf(t);
      const us = [u0 + eps, u0 + cu - eps, u0 + cu - eps, u0 + eps], vs = [v0 + eps, v0 + eps, v0 + cv - eps, v0 + cv - eps];
      let o0 = 0, o1 = 0;
      if (t2) { [o0, o1] = this.uvOf(t2); }
      const ous = [o0 + eps, o0 + cu - eps, o0 + cu - eps, o0 + eps], ovs = [o1 + eps, o1 + eps, o1 + cv - eps, o1 + cv - eps];
      for (let k = 0; k < 4; k++) {
        pos.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        nrm.push(n[0], n[1], n[2]);
        uv.push(us[k], vs[k]);
        uv2.push(ous[k], ovs[k]);
        anim.push(t.frames || 1, t.fps || 4, t2 ? (t2.frames || 1) : 1, t2 ? 1 : 0);
        emit.push(0); alt.push(0, 0);
      }
      idx.push(vtx, vtx + 3, vtx + 2, vtx, vtx + 2, vtx + 1);
      vtx += 4;
    };
    const surf = (i) => height[i] * STEP - ((flags[i] & F_WATER) ? WATER_DROP : 0);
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
        // ---- top face ----
        let baseT, ovT = null;
        const own = this.resolved[g];
        const edgeName = this.edges[g];
        if (edgeName) {
          let mask = 0, other = -1;
          const nb = [y > 0 ? i - W : i, x < W - 1 ? i + 1 : i, y < H - 1 ? i + W : i, x > 0 ? i - 1 : i];
          for (let k = 0; k < 4; k++) {
            const gn = ground[nb[k]];
            const only = EDGE_ONLY[g];
            const same = gn === g || (g === G.PLAZA && (gn === G.PATH || gn === G.DIRT)) || ((g === G.PATH || g === G.DIRT) && (gn === G.PLAZA || gn === G.PATH || gn === G.DIRT));
            if (!same && !WATERISH.has(gn) && (!only || only.has(gn)) && height[nb[k]] === height[i]) {
              mask |= 1 << k;
              if (other < 0 || this.edges[gn] === undefined) other = gn;
            }
          }
          if (mask) {
            baseT = variantOf(this.resolved[other] || this.resolved[G.GRASS], x, y, 3);
            ovT = this.a.tiles.map.get(edgeName + "_" + mask) || null;
            if (!ovT) baseT = variantOf(own, x, y);
          } else baseT = variantOf(own, x, y);
        } else baseT = variantOf(own, x, y);
        if (isW && this.shore) {
          let mask = 0;
          const nb = [y > 0 ? i - W : i, x < W - 1 ? i + 1 : i, y < H - 1 ? i + W : i, x > 0 ? i - 1 : i];
          for (let k = 0; k < 4; k++) if (!(flags[nb[k]] & F_WATER)) mask |= 1 << k;
          if (mask) ovT = this.a.tiles.map.get(this.shore + "_" + mask) || null;
        }
        quad([x, sy, y, x + 1, sy, y, x + 1, sy, y + 1, x, sy, y + 1], [0, 1, 0], baseT, ovT);

        // ---- side faces toward lower neighbours (S, E, W). North faces are never seen. ----
        const sides = [
          [y < H - 1 ? i + W : -1, "S"],
          [x < W - 1 ? i + 1 : -1, "E"],
          [x > 0 ? i - 1 : -1, "W"],
        ];
        for (const [j, dir] of sides) {
          if (j < 0) continue;
          const sj = surf(j);
          if (sj >= sy - 0.001) continue;
          // pick face texture
          let tex;
          if (isW) tex = this.waterfall || this.resolved[G.WATER];
          else if (flags[i] & F_BRIDGE) tex = this.plankSide || this.resolved[G.PLANK];
          else if (sy - sj < 0.5) tex = this.cliff.bank || this.cliff.earth || this.cliff.def;
          else tex = this.cliff[g] || this.cliff.def || this.cliff.earth;
          // split into unit-high slabs so the texture keeps its pixel scale
          let top = sy;
          let first = true;
          while (top > sj + 0.001) {
            const bot = Math.max(sj, top - STEP);
            let t = tex;
            if (first && !isW) {
              if (sy - sj < 0.5) t = this.cliff.lipBank || tex;
              else if (g === G.SNOW) t = this.cliff.lipSnow || tex;
              else if (g === G.DESERT || g === G.SAVANNA || g === G.SAND) t = this.cliff.lipSand || tex;
              else if (g === G.GRASS || g === G.MEADOW || g === G.FOREST || g === G.PATH || g === G.DIRT) t = this.cliff.lip || tex;
            }
            if (isW && first && this.waterfallTop) t = this.waterfallTop;
            t = variantOf(t, x * 7 + (dir === "E" ? 1 : 0), y * 3 + Math.round(top), 9);
            const frac = (top - bot) / STEP; // partial slab: crop texture from top
            const tt = frac < 0.999 ? { ...t, _crop: frac } : t;
            if (dir === "S") quad([x, top, y + 1, x + 1, top, y + 1, x + 1, bot, y + 1, x, bot, y + 1], [0, 0, 1], tt, null);
            else if (dir === "E") quad([x + 1, top, y + 1, x + 1, top, y, x + 1, bot, y, x + 1, bot, y + 1], [1, 0, 0], tt, null);
            else quad([x, top, y, x, top, y + 1, x, bot, y + 1, x, bot, y], [-1, 0, 0], tt, null);
            if (tt._crop) {
              // shrink the v range of the last quad to the visible part
              const base = uv.length - 8;
              const v0 = uv[base + 1];
              uv[base + 5] = uv[base + 7] = v0 + cv * tt._crop;
            }
            top = bot; first = false;
          }
        }
      }
    }
    if (!vtx) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("aUv2", new THREE.Float32BufferAttribute(uv2, 2));
    geo.setAttribute("aAnim", new THREE.Float32BufferAttribute(anim, 4));
    geo.setAttribute("aEmit", new THREE.Float32BufferAttribute(emit, 1));
    geo.setAttribute("aAlt", new THREE.Float32BufferAttribute(alt, 2));
    geo.setIndex(vtx > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }
}
