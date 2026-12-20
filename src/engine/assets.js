// Loads atlases and packs every sprite atlas into ONE runtime texture so all props, trees,
// animals and fx draw with a single material (and a handful of draw calls).
import * as THREE from "three";

const BASE = import.meta.env.BASE_URL || "./";
export const url = (p) => BASE + p;

async function loadImage(src) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode().catch(() => { throw new Error("image " + src); });
  return img;
}
async function loadJSON(src) {
  const r = await fetch(src);
  if (!r.ok) throw new Error("json " + src);
  return r.json();
}
async function tryAtlas(name) {
  try {
    const [json, img] = await Promise.all([loadJSON(url(name + ".json")), loadImage(url(name + ".png"))]);
    return { json, img };
  } catch (e) {
    console.warn("[assets] missing atlas", name, e.message);
    return null;
  }
}

function nearestTex(src) {
  const t = new THREE.Texture(src);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

// Shelf-pack rects into a canvas
function pack(items, maxW) {
  items.sort((a, b) => b.h - a.h);
  let x = 1, y = 1, rowH = 0;
  for (const it of items) {
    if (x + it.w + 1 > maxW) { x = 1; y += rowH + 2; rowH = 0; }
    it.px = x; it.py = y;
    x += it.w + 2;
    rowH = Math.max(rowH, it.h);
  }
  return y + rowH + 2;
}

export class Assets {
  constructor() {
    this.sprites = new Map(); // name -> sprite info (runtime atlas)
    this.groups = new Map();  // base name -> [variant names]
    this.chars = null;
    this.tiles = null;
  }

  async load(onProgress = () => {}) {
    const names = ["props_a", "props_b", "nature", "ui", "chars_animals"];
    const loaded = await Promise.all(names.map(tryAtlas));
    onProgress(0.4);
    const [tiles, chars, charsOverlay, palettes] = await Promise.all([
      tryAtlas("tiles"), tryAtlas("chars"), tryAtlas("chars_overlay"),
      loadJSON(url("chars_palettes.json")).catch(() => null),
    ]);
    onProgress(0.7);

    // ---- sprites runtime atlas ----
    const items = [];
    loaded.forEach((a, k) => {
      if (!a) return;
      for (const [name, s] of Object.entries(a.json.sprites || {})) {
        const frames = s.frames || 1;
        items.push({ name, src: a.img, sx: s.x, sy: s.y, w: s.w * frames, h: s.h, meta: s, atlas: names[k] });
      }
    });
    // tiny procedural particles: snowflakes and the floating light motes seen in sun shafts
    const mk = (name, w, h, draw) => {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      draw(c.getContext("2d"));
      items.push({ name, src: c, sx: 0, sy: 0, w, h, meta: { w, h, ax: w >> 1, ay: h - 1 }, atlas: "gen" });
    };
    mk("fx_snow_0", 3, 3, (g) => { g.fillStyle = "#ffffff"; g.fillRect(1, 0, 1, 3); g.fillRect(0, 1, 3, 1); });
    mk("fx_snow_1", 2, 2, (g) => { g.fillStyle = "#f2f8ff"; g.fillRect(0, 0, 2, 2); });
    mk("fx_snow_2", 1, 1, (g) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, 1, 1); });
    mk("fx_mote_0", 1, 1, (g) => { g.fillStyle = "#fff6c8"; g.fillRect(0, 0, 1, 1); });
    mk("fx_mote_1", 2, 2, (g) => { g.fillStyle = "rgba(255,240,190,0.9)"; g.fillRect(0, 0, 2, 2); });
    mk("fx_sand_0", 1, 1, (g) => { g.fillStyle = "#f3d9a4"; g.fillRect(0, 0, 1, 1); });
    const W = 2048;
    let H = pack(items, W);
    H = Math.max(64, 1 << Math.ceil(Math.log2(H)));
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    for (const it of items) {
      const f = it.meta.frames || 1, fw = it.meta.w, gap = it.meta.gap || 0;
      for (let k = 0; k < f; k++) ctx.drawImage(it.src, it.sx + k * (fw + gap), it.sy, fw, it.h, it.px + k * fw, it.py, fw, it.h);
    }
    this.spriteTex = nearestTex(cv);
    // linear + the pixel-art AA sampler in the shader = crisp texels without shimmer
    this.spriteTex.magFilter = this.spriteTex.minFilter = THREE.LinearFilter;
    this.spriteCanvas = cv;
    for (const it of items) {
      const s = it.meta, frames = s.frames || 1;
      const info = {
        name: it.name, atlas: it.atlas,
        u0: it.px / W, v0: it.py / H, du: s.w / W, dv: s.h / H,
        px: it.px, py: it.py,
        w: s.w, h: s.h, ax: s.ax ?? s.w / 2, ay: s.ay ?? s.h - 1,
        frames, fps: s.fps || 6, foot: s.foot || null, light: s.light || null, fx: s.fx || null,
      };
      // don't let the UI atlas shadow world sprites with the same name
      if (this.sprites.has(it.name) && it.atlas === "ui") { this.sprites.set("ui:" + it.name, info); continue; }
      this.sprites.set(it.name, info);
      if (it.atlas === "ui") this.sprites.set("ui:" + it.name, info);
      const base = it.name.replace(/_\d+$/, "");
      if (!this.groups.has(base)) this.groups.set(base, []);
      this.groups.get(base).push(it.name);
    }
    this.uiImg = loaded[3]?.img || null;
    this.uiJson = loaded[3]?.json || null;

    // ---- tiles ----
    if (tiles) {
      this.tilesTex = nearestTex(tiles.img);
      this.tilesTex.magFilter = this.tilesTex.minFilter = THREE.LinearFilter;
      const tj = tiles.json, cell = tj.tile || 16;
      const cols = tiles.img.width / cell, rows = tiles.img.height / cell;
      this.tiles = { json: tj, cell, cols, rows, w: tiles.img.width, h: tiles.img.height, map: new Map(), groups: new Map() };
      for (const [name, t] of Object.entries(tj.tiles)) {
        const info = { name, x: t.x, y: t.y, frames: t.frames || 1, fps: t.fps || 4 };
        this.tiles.map.set(name, info);
        const base = name.replace(/_\d+$/, "");
        if (!this.tiles.groups.has(base)) this.tiles.groups.set(base, []);
        this.tiles.groups.get(base).push(info);
      }
      this.tilesImg = tiles.img;
    } else {
      // emergency checker tiles
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const g = c.getContext("2d"); g.fillStyle = "#6a4"; g.fillRect(0, 0, 64, 64);
      this.tilesTex = nearestTex(c);
      this.tiles = { json: { tiles: {} }, cell: 16, cols: 4, rows: 4, w: 64, h: 64, map: new Map(), groups: new Map() };
    }

    // ---- characters: body + overlays packed side by side into one index texture ----
    if (chars) {
      const ov = charsOverlay;
      const w = Math.max(chars.img.width, ov ? ov.img.width : 0);
      const h = chars.img.height + (ov ? ov.img.height + 2 : 0);
      const c = document.createElement("canvas");
      c.width = w; c.height = 1 << Math.ceil(Math.log2(h));
      const g = c.getContext("2d"); g.imageSmoothingEnabled = false;
      g.drawImage(chars.img, 0, 0);
      const oy = chars.img.height + 2;
      if (ov) g.drawImage(ov.img, 0, oy);
      const t = new THREE.Texture(c);
      t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false;
      t.colorSpace = THREE.NoColorSpace; // index data, not color!
      t.needsUpdate = true;
      this.charTex = t;
      this.chars = { json: chars.json, overlay: ov ? ov.json : null, overlayY: oy, W: c.width, H: c.height };
    }
    this.palettes = palettes;
    onProgress(1);
  }

  sprite(name) { return this.sprites.get(name) || null; }

  // pick a variant of a sprite group deterministically
  variant(base, seed) {
    const g = this.groups.get(base);
    if (g && g.length) return this.sprites.get(g[Math.floor(seed * g.length) % g.length]);
    return this.sprites.get(base) || null;
  }
  has(base) { return this.groups.has(base) || this.sprites.has(base); }

  tileVariants(base) { return this.tiles.groups.get(base) || null; }
}
