// World generator. Runs in a Web Worker so the title screen never stutters.
// Input: { seed, entries: [[catIndex, stationIndex, biomePrefString, actIndex, keywordsFlags]], foot: {stationIdx:[w,h]} }
// Output: typed arrays for terrain + lists of settlements, buildings, props and NPCs.
import { B, G, F_BLOCK, F_WATER, F_ROAD, F_TOWN, F_BRIDGE, F_BUILDING, F_RESERVED, F_NODECO, CATS, PREF, CAMP_CATS, STATIONS, ACTS, WORLD_W as W, WORLD_H as H, COMPANION_ACTS } from "./defs.js";

// ---------- deterministic noise ----------
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, oct, s) {
  let v = 0, amp = 0.5, f = 1, sum = 0;
  for (let i = 0; i < oct; i++) { v += vnoise(x * f, y * f, s + i * 31) * amp; sum += amp; amp *= 0.5; f *= 2.03; }
  return v / sum;
}
function ridged(x, y, oct, s) {
  let v = 0, amp = 0.5, f = 1, sum = 0;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(vnoise(x * f, y * f, s + i * 13) * 2 - 1); v += n * n * amp; sum += amp; amp *= 0.5; f *= 2.1; }
  return v / sum;
}

// Rasterise a thick polyline: calls fn(x, y) once per tile whose centre lies within rad of the line.
function strokeLine(pts, rad, fn) {
  const seen = new Set();
  for (let k = 0; k < pts.length; k++) {
    const p0 = pts[k], p1 = pts[Math.min(pts.length - 1, k + 1)];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const n = Math.max(1, Math.ceil(len / 0.3));
    for (let t = 0; t <= n; t++) {
      const px = p0[0] + (p1[0] - p0[0]) * t / n, py = p0[1] + (p1[1] - p0[1]) * t / n;
      for (let y = Math.floor(py - rad); y <= Math.floor(py + rad); y++) for (let x = Math.floor(px - rad); x <= Math.floor(px + rad); x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py;
        if (dx * dx + dy * dy > rad * rad) continue;
        const key = y * 65536 + x;
        if (seen.has(key)) continue;
        seen.add(key);
        fn(x, y);
      }
    }
  }
}

// Remove one-tile terrace artefacts: lone pits, lone pillars and one-tile-wide ledges that read as noise.
function smoothTerraces(height, flags, W, H, passes) {
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, h = height[i];
      if (h === 0 || (flags[i] & 2)) continue;
      const l = height[i - 1], r = height[i + 1], u = height[i - W], d = height[i + W];
      if (l > h && r > h) height[i] = Math.min(l, r);
      else if (u > h && d > h) height[i] = Math.min(u, d);
      else if (l < h && r < h && l > 0 && r > 0) height[i] = Math.max(l, r);
      else if (u < h && d < h && u > 0 && d > 0) height[i] = Math.max(u, d);
    }
  }
}

// Elevation, moisture and temperature for every tile, bilinearly sampled from the noise lattices.
function raiseLand(coarse, fine, elev, moist, temp) {
  const cx = W / 2, cy = H / 2, CL = coarse.LW, FL = fine.LW;
  const [c0, c1, c2, c3, c4, c5, c6] = coarse.out, f0 = fine.out[0];
  for (let y = 0; y < H; y++) {
    const gy = y / 4, iy = gy | 0, fy = gy - iy, hy = y / 2, jy = hy | 0, ey = hy - jy;
    const ny = (y - cy) / (H / 2), tbase = 0.04 + y / H * 0.96;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const gx = x / 4, ix = gx | 0, fx = gx - ix;
      const j = iy * CL + ix;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const L = (a) => a[j] * w00 + a[j + 1] * w10 + a[j + CL] * w01 + a[j + CL + 1] * w11;
      const hx = x / 2, jx = hx | 0, ex = hx - jx, k = jy * FL + jx;
      const detail = (f0[k] * (1 - ex) + f0[k + 1] * ex) * (1 - ey) + (f0[k + FL] * (1 - ex) + f0[k + FL + 1] * ex) * ey;
      const nx = (x - cx) / (W / 2);
      // squircle falloff so the island fills the square, warped edge
      const mw = (L(c6) - 0.5) * 0.16;
      const wx = nx + (L(c0) - 0.5) * 0.42 + mw;
      const wy = ny + (L(c1) - 0.5) * 0.42 - mw;
      const ax = Math.abs(wx), ay = Math.abs(wy);
      const dp = Math.pow(ax * ax * ax + ay * ay * ay, 2.6 / 3); // = d^2.6 for a cubic squircle
      const ridge = L(c3);
      elev[i] = L(c2) * 0.62 + detail * 0.12 + ridge * ridge * 0.5 - dp * 0.95 + 0.12;
      moist[i] = L(c4) * 0.85 + detail * 0.15;
      // north is cold, south is hot
      temp[i] = tbase + (L(c5) - 0.5) * 0.3;
    }
  }
}

const post = (type, data, transfer) => self.postMessage({ type, ...data }, transfer || []);
const progress = (p, label) => post("progress", { p, label });

self.onmessage = (ev) => {
  const msg = ev.data;
  if (msg.type !== "gen") return;
  const t0 = performance.now();
  const out = generate(msg);
  out.ms = performance.now() - t0;
  const transfer = [out.height.buffer, out.ground.buffer, out.biome.buffer, out.flags.buffer, out.deco.buffer, out.overview.buffer];
  post("done", { world: out }, transfer);
};


function generate({ seed, entries, foot, decoKinds }) {
  const N = W * H;
  const rnd = mulberry(seed);
  const height = new Uint8Array(N);   // terrace level 0..12
  const ground = new Uint8Array(N);
  const biome = new Uint8Array(N);
  const flags = new Uint8Array(N);
  const deco = new Uint16Array(N);    // 0 = none, else decoKind index+1 (engine resolves sprite variant by hash)
  const elev = new Float32Array(N);
  const moist = new Float32Array(N);
  const temp = new Float32Array(N);
  const S = seed % 9973;

  // ---- 1. continent + climate ----
  progress(0.02, "Raising the land");
  const cx = W / 2, cy = H / 2;
  // The broad fields are smooth (wavelengths of 20+ tiles), so they are evaluated on a coarse
  // lattice and bilinearly sampled: same shapes, a fraction of the noise calls.
  const lattice = (step, n, fn) => {
    const LW = Math.ceil(W / step) + 2, LH = Math.ceil(H / step) + 2;
    const out = [];
    for (let k = 0; k < n; k++) out.push(new Float32Array(LW * LH));
    const tmp = new Float32Array(n);
    for (let ly = 0; ly < LH; ly++) for (let lx = 0; lx < LW; lx++) {
      fn(lx * step, ly * step, tmp);
      for (let k = 0; k < n; k++) out[k][ly * LW + lx] = tmp[k];
    }
    return { LW, step, out };
  };
  const coarse = lattice(4, 8, (x, y, o) => {
    o[0] = fbm(x / 220, y / 220, 3, S + 5); o[1] = fbm(x / 220, y / 220, 3, S + 9);
    o[2] = fbm(x / 340, y / 340, 5, S); o[3] = ridged(x / 260, y / 260, 4, S + 41);
    o[4] = fbm(x / 260 + 40, y / 260, 4, S + 200); o[5] = fbm(x / 300, y / 300, 3, S + 300);
    // medium warp: coves, headlands and capes so the coast never reads as a squircle
    o[6] = fbm(x / 95, y / 95, 3, S + 13);
    o[7] = fbm(x / 60, y / 60, 2, S + 88); // road roughness
  });
  const fine = lattice(2, 2, (x, y, o) => { o[0] = fbm(x / 70, y / 70, 3, S + 77); o[1] = fbm(x / 15, y / 15, 2, S + 97); });
  const sampleL = (L, k, x, y) => {
    const gx = x / L.step, gy = y / L.step, ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, a = L.out[k], j = iy * L.LW + ix;
    return (a[j] * (1 - fx) + a[j + 1] * fx) * (1 - fy) + (a[j + L.LW] * (1 - fx) + a[j + L.LW + 1] * fx) * fy;
  };
  raiseLand(coarse, fine, elev, moist, temp);

  // ---- 2. quantize to terraces ----
  const SEA = 0.30;
  progress(0.2, "Cutting terraces");
  for (let i = 0; i < N; i++) {
    const e = elev[i];
    if (e < SEA) { height[i] = 0; continue; }
    const t = (e - SEA) / (1 - SEA); // 0..~1
    // gentle lowlands, steeper highlands
    const lvl = 1 + Math.floor(Math.pow(t, 1.15) * 14);
    height[i] = Math.min(12, lvl);
  }
  // limit slope so most of the land is walkable (diff<=1), keep some cliffs (>=2) in mountains
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, h = height[i];
      if (h === 0) continue;
      const mn = Math.min(height[i - 1], height[i + 1], height[i - W], height[i + W]);
      const allowCliff = h >= 7 && vnoise(x / 13, y / 13, S + 3) > 0.56;
      if (h - mn > (allowCliff ? 3 : 1)) height[i] = mn + (allowCliff ? 3 : 1);
    }
  }
  smoothTerraces(height, flags, W, H, 2);
  // ---- 3. rivers ----
  progress(0.3, "Carving rivers");
  const river = new Uint8Array(N);
  const chan = new Uint8Array(N);
  // distance-to-sea on a coarse grid (multi-source BFS), used as a smooth downhill guide
  const CW = W >> 2, CH = H >> 2, dsea = new Float32Array(CW * CH).fill(1e9);
  {
    const q = new Int32Array(CW * CH); let qh = 0, qt = 0;
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) if (height[(y * 4) * W + x * 4] === 0) { dsea[y * CW + x] = 0; q[qt++] = y * CW + x; }
    while (qh < qt) {
      const c = q[qh++], x = c % CW, y = (c / CW) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= CW || ny >= CH) continue;
        const j = ny * CW + nx;
        if (dsea[j] > dsea[c] + 1) { dsea[j] = dsea[c] + 1; q[qt++] = j; }
      }
    }
  }
  const guide = (x, y) => {
    const gx = x / 4, gy = y / 4, ix = Math.max(0, Math.min(CW - 2, Math.floor(gx))), iy = Math.max(0, Math.min(CH - 2, Math.floor(gy)));
    const fx = gx - ix, fy = gy - iy;
    const a0 = dsea[iy * CW + ix], a1 = dsea[iy * CW + ix + 1], b0 = dsea[(iy + 1) * CW + ix], b1 = dsea[(iy + 1) * CW + ix + 1];
    const d = (a0 * (1 - fx) + a1 * fx) * (1 - fy) + (b0 * (1 - fx) + b1 * fx) * fy;
    return d * 4 + fbm(x / 90, y / 90, 3, S + 600) * 70;
  };
  const nRivers = 46; let riversMade = 0;
  for (let r = 0; r < nRivers; r++) {
    let sx = 0, sy = 0, best = -1;
    for (let k = 0; k < 80; k++) {
      const x = 40 + Math.floor(rnd() * (W - 80)), y = 40 + Math.floor(rnd() * (H - 80));
      const e = elev[y * W + x];
      if (e > best && !river[y * W + x]) { best = e; sx = x; sy = y; }
    }
    if (best < 0.45) continue;
    riversMade++;
    const rid = (r % 250) + 2;
    let x = sx + 0.5, y = sy + 0.5, ang = rnd() * Math.PI * 2, wid = 0.8, hcur = height[sy * W + sx];
    for (let step = 0; step < 5000; step++) {
      const tx = x | 0, ty = y | 0;
      if (tx < 2 || ty < 2 || tx >= W - 2 || ty >= H - 2) break;
      const i = ty * W + tx;
      if (height[i] === 0) break;
      if (chan[i] && chan[i] !== rid) break;
      chan[i] = rid;
      hcur = Math.min(hcur, height[i]);
      wid = Math.min(2.6, 0.8 + step / 260);
      const R2 = Math.ceil(wid);
      for (let oy = -R2; oy <= R2; oy++) for (let ox = -R2; ox <= R2; ox++) {
        if (ox * ox + oy * oy > wid * wid) continue;
        const j = (ty + oy) * W + tx + ox;
        if (!river[j]) river[j] = rid;
        if (height[j] > hcur) height[j] = hcur;
      }
      const gxp = guide(x + 1.5, y), gxm = guide(x - 1.5, y), gyp = guide(x, y + 1.5), gym = guide(x, y - 1.5);
      let dx = -(gxp - gxm), dy = -(gyp - gym);
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const target = Math.atan2(dy, dx);
      let da = ((target - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      ang += da * 0.18 + (vnoise(step / 18, r * 7.1, S + 17) - 0.5) * 0.5;
      x += Math.cos(ang) * 0.7; y += Math.sin(ang) * 0.7;
    }
  }
  self.__rivers = riversMade;
  // river tiles: set to water at local min height, flatten banks
  for (let pass = 0; pass < 2; pass++)
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!river[i] || height[i] === 0) continue;
      let mn = height[i];
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const j = i + oy * W + ox;
        if (river[j] || height[j] === 0) mn = Math.min(mn, height[j]);
      }
      height[i] = mn;
    }
  // banks: a one-step drop to the water is graded into a low floodplain two tiles wide,
  // so rivers run between soft banks instead of in a trench (real gorges stay as cliffs)
  {
    const bank = new Uint8Array(N);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (river[i] || bank[i] === 1 || height[i] === 0) continue;
        let m = 99;
        for (const j of [i - 1, i + 1, i - W, i + W]) if ((river[j] && height[j] > 0) || bank[j] === 1) m = Math.min(m, height[j]);
        if (m < 99 && height[i] === m + 1 && Math.max(height[i - 1], height[i + 1], height[i - W], height[i + W]) <= m + 1) { height[i] = m; bank[i] = 2; }
      }
      for (let i = 0; i < N; i++) if (bank[i] === 2) bank[i] = 1;
    }
  }

  // ---- 4. biomes + ground ----
  progress(0.4, "Growing biomes");
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    // a little fine-grained wobble on the climate keeps biome borders from tracing smooth contours
    const wob = sampleL(fine, 1, x, y) - 0.5;
    const h = height[i], m = moist[i] + wob * 0.07, t = temp[i] + wob * 0.04, e = elev[i];
    let b, g;
    if (h === 0) {
      b = B.OCEAN; g = e < SEA - 0.06 ? G.DEEP : G.WATER; flags[i] |= F_WATER | F_BLOCK;
    } else if (river[i]) {
      b = B.RIVER; g = G.WATER; flags[i] |= F_WATER | F_BLOCK;
    } else {
      let nearSea = false;
      if (h === 1) {
        // beach width breathes along the coast: thin strands, wide bays
        const bw = 2 + Math.floor(sampleL(fine, 0, x, y) * 5);
        for (let k = 1; k <= bw && !nearSea; k++) {
          if ((x - k >= 0 && height[i - k] === 0) || (x + k < W && height[i + k] === 0) ||
              (y - k >= 0 && height[i - k * W] === 0) || (y + k < H && height[i + k * W] === 0)) nearSea = true;
        }
      }
      if (nearSea && t > 0.25) { b = B.BEACH; g = G.SAND; }
      else if (t < 0.17 || (h >= 10)) { b = B.SNOW; g = G.SNOW; }
      else if (t < 0.27) { b = B.TUNDRA; g = m > 0.5 ? G.SNOW : G.GRAVEL; }
      else if (h >= 8) { b = B.MOUNTAIN; g = G.ROCK; }
      else if (t > 0.74 && m < 0.42) { b = B.DESERT; g = G.DESERT; }
      else if (t > 0.66 && m < 0.5) { b = B.SAVANNA; g = G.SAVANNA; }
      else if (m > 0.66 && h <= 3 && t > 0.4) { b = B.SWAMP; g = G.SWAMP; }
      else if (m > 0.6 && t > 0.62) { b = B.JUNGLE; g = G.FOREST; }
      else if (m > 0.53) { b = B.FOREST; g = G.FOREST; }
      else if (h >= 6) { b = B.HILLS; g = G.GRASS; }
      else if (m > 0.44) { b = B.PLAINS; g = G.GRASS; }
      else { b = B.MEADOW; g = G.MEADOW; }
      // clay banks near rivers
      if (b !== B.SNOW && b !== B.DESERT && b !== B.TUNDRA && b !== B.MOUNTAIN) {
        const near = river[i - 1] || river[i + 1] || river[i - W] || river[i + W];
        if (near) g = vnoise(x / 6, y / 6, S + 11) > 0.7 ? G.CLAY : G.WETSAND;
      }
    }
    biome[i] = b; ground[i] = g;
  }
  // tidy: a tile whose ground matches none of its four neighbours takes the most common one
  for (let pass = 0; pass < 2; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (flags[i] & F_WATER) continue;
    const g = ground[i], n4 = [i - 1, i + 1, i - W, i + W];
    let same = 0;
    for (const j of n4) if (ground[j] === g) same++;
    if (same >= 1) continue;
    let bestJ = -1, bestC = 0;
    for (const j of n4) {
      if (flags[j] & F_WATER) continue;
      let c = 0;
      for (const k of n4) if (ground[k] === ground[j]) c++;
      if (c > bestC) { bestC = c; bestJ = j; }
    }
    if (bestJ >= 0 && bestC >= 2) { ground[i] = ground[bestJ]; biome[i] = biome[bestJ]; }
  }
  // ponds: still water in the lowland greens, ringed by reeds and lily pads later
  {
    let made = 0;
    for (let t = 0; t < 1400 && made < 90; t++) {
      const x = 30 + Math.floor(rnd() * (W - 60)), y = 30 + Math.floor(rnd() * (H - 60)), i = y * W + x;
      const b = biome[i];
      if (b !== B.PLAINS && b !== B.MEADOW && b !== B.FOREST && b !== B.SWAMP && b !== B.JUNGLE) continue;
      const rr = 1.8 + rnd() * 2.2, h0 = height[i], R2 = Math.ceil(rr) + 3;
      let ok = true;
      for (let oy = -R2; oy <= R2 && ok; oy++) for (let ox = -R2; ox <= R2; ox++) {
        const j = (y + oy) * W + x + ox;
        if (height[j] !== h0 || (flags[j] & F_WATER) || river[j]) { ok = false; break; }
      }
      if (!ok) continue;
      made++;
      for (let oy = -R2; oy <= R2; oy++) for (let ox = -R2; ox <= R2; ox++) {
        const j = (y + oy) * W + x + ox;
        const d = Math.hypot(ox, oy * 1.15) + (vnoise((x + ox) / 2.2, (y + oy) / 2.2, S + 707) - 0.5) * 1.6;
        if (d <= rr) { flags[j] |= F_WATER | F_BLOCK; ground[j] = G.WATER; biome[j] = B.LAKE; }
        else if (d <= rr + 1.1 && b === B.SWAMP) ground[j] = G.MUD;
      }
    }
  }
  // lakes: ocean-connected test - inland level-0 pockets become lakes (fine as water anyway)

  // ---- 5. connectivity: largest walkable component ----
  progress(0.5, "Finding the paths between things");
  const comp = new Int32Array(N).fill(-1);
  const canStep = (a, b2) => !(flags[b2] & F_WATER) && Math.abs(height[a] - height[b2]) <= 1;
  let bestComp = -1, bestSize = 0, cid = 0;
  const stack = new Int32Array(N);
  for (let i0 = 0; i0 < N; i0 += 97) {
    if (comp[i0] !== -1 || (flags[i0] & F_WATER)) continue;
    let sp = 0; stack[sp++] = i0; comp[i0] = cid; let size = 0;
    while (sp) {
      const i = stack[--sp]; size++;
      const x = i % W;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W];
      for (const j of nb) if (j >= 0 && j < N && comp[j] === -1 && canStep(i, j)) { comp[j] = cid; stack[sp++] = j; }
    }
    if (size > bestSize) { bestSize = size; bestComp = cid; }
    cid++;
  }
  const inMain = (i) => comp[i] === bestComp;

  // ---- 6. settlements ----
  progress(0.56, "Founding villages");
  // group entries by category
  const byCat = CATS.map(() => []);
  entries.forEach((e, idx) => byCat[e[0]].push(idx));
  const settlements = [];
  // per category, how many settlements
  const plan = [];
  CATS.forEach((c, ci) => {
    const list = byCat[ci];
    if (!list.length) return;
    const camp = CAMP_CATS.has(c.id);
    const per = camp ? 5 : (c.id === "moment" ? 16 : 22);
    const n = Math.max(1, Math.ceil(list.length / per));
    for (let k = 0; k < n; k++) plan.push({ cat: ci, camp, entries: list.slice(Math.floor(k * list.length / n), Math.floor((k + 1) * list.length / n)) });
  });
  // shuffle so categories interleave in placement order
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  // mix villages: swap about a third of each village's practices with other villages,
  // so every place has a main craft but also a baker, a carer, a musician...
  {
    const vil = plan.filter((p) => !p.camp);
    const wet = new Set(["dock", "boat", "net_rack", "lifeguard_tower"].map((n) => STATIONS.indexOf(n)));
    for (const p of vil) {
      const n = Math.floor(p.entries.length * 0.34);
      for (let k = 0; k < n; k++) {
        const q = vil[Math.floor(rnd() * vil.length)];
        if (q === p || !q.entries.length) continue;
        const a = Math.floor(rnd() * p.entries.length), b2 = Math.floor(rnd() * q.entries.length);
        if (wet.has(entries[p.entries[a]][1]) || wet.has(entries[q.entries[b2]][1])) continue;
        const t = p.entries[a]; p.entries[a] = q.entries[b2]; q.entries[b2] = t;
      }
    }
  }
  // variety: no village should be a row of identical workplaces. Keep at most 3 of any
  // non-water station per village; swap the extras with other villages' different stations.
  {
    const vil = plan.filter((p) => !p.camp);
    const wetSt = new Set(["dock", "boat", "net_rack", "lifeguard_tower"].map((n) => STATIONS.indexOf(n)));
    const cnt = (p, st) => p.entries.reduce((n, e) => n + (entries[e][1] === st ? 1 : 0), 0);
    for (let pass = 0; pass < 2; pass++) for (const p of vil) {
      const seen = new Map();
      for (let a = 0; a < p.entries.length; a++) {
        const st = entries[p.entries[a]][1];
        if (wetSt.has(st)) continue;
        const n = (seen.get(st) || 0) + 1; seen.set(st, n);
        if (n <= 3) continue;
        for (let tries = 0; tries < 30; tries++) {
          const q = vil[Math.floor(rnd() * vil.length)];
          if (q === p || !q.entries.length) continue;
          const b2 = Math.floor(rnd() * q.entries.length), st2 = entries[q.entries[b2]][1];
          if (st2 === st || wetSt.has(st2) || cnt(q, st) >= 3 || cnt(p, st2) >= 3) continue;
          const t = p.entries[a]; p.entries[a] = q.entries[b2]; q.entries[b2] = t;
          break;
        }
      }
    }
  }
  // camps after villages so villages take the good spots
  plan.sort((a, b) => (a.camp ? 1 : 0) - (b.camp ? 1 : 0));

  const flatScore = (x, y, r) => {
    const h0 = height[y * W + x];
    let bad = 0, wet = 0, n = 0;
    for (let oy = -r; oy <= r; oy += 2) for (let ox = -r; ox <= r; ox += 2) {
      if (ox * ox + oy * oy > r * r) continue;
      const xx = x + ox, yy = y + oy;
      if (xx < 2 || yy < 2 || xx >= W - 2 || yy >= H - 2) return 1e9;
      const j = yy * W + xx;
      n++;
      if (flags[j] & F_WATER) { bad += 5; wet++; }
      bad += Math.abs(height[j] - h0);
      if (flags[j] & F_TOWN) return 1e9;
    }
    // villages keep the water they stand by, so they need most of their circle on dry land
    if (wet > n * 0.3) return 1e9;
    return bad;
  };
  const prefBiomes = (ci) => {
    const s = new Set();
    for (const p of CATS[ci].pref) { const arr = PREF[p]; if (!arr) return null; arr.forEach((b) => s.add(b)); }
    return s;
  };
  const coastal = (x, y, r) => {
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      const xx = Math.round(x + Math.cos(a) * r), yy = Math.round(y + Math.sin(a) * r);
      if (xx >= 0 && yy >= 0 && xx < W && yy < H && (flags[yy * W + xx] & F_WATER)) return true;
    }
    return false;
  };

  const MIN_D_V = 50, MIN_D_C = 24;
  for (const p of plan) {
    const R = p.camp ? 6 : Math.round(9 + Math.sqrt(p.entries.length) * 2.4);
    const want = prefBiomes(p.cat);
    const needsWater = CATS[p.cat].id === "water";
    let best = null, bestS = 1e9;
    for (let tries = 0; tries < 900; tries++) {
      const x = 60 + Math.floor(rnd() * (W - 120)), y = 60 + Math.floor(rnd() * (H - 120));
      const i = y * W + x;
      if (!inMain(i) || (flags[i] & F_WATER)) continue;
      let ok = true;
      for (let k = 0; k < settlements.length; k++) {
        const s = settlements[k], ddx = s.x - x, ddy = s.y - y, lim = (p.camp || s.camp ? MIN_D_C : MIN_D_V) + (s.r + R) * 0.4;
        if (ddx * ddx + ddy * ddy < lim * lim) { ok = false; break; }
      }
      if (!ok) continue;
      let sc = flatScore(x, y, Math.min(R, 14));
      if (sc > 1e8) continue;
      if (want && !want.has(biome[i])) sc += 40;
      if (needsWater && !coastal(x, y, R + 6)) sc += 60;
      sc += rnd() * 8;
      if (sc < bestS) { bestS = sc; best = { x, y }; }
      if (tries > 250 && bestS < 20) break;
    }
    if (!best) continue;
    const s = { id: settlements.length, x: best.x, y: best.y, r: R, cat: p.cat, camp: p.camp, entries: p.entries, level: height[best.y * W + best.x] };
    settlements.push(s);
    // reserve
    for (let oy = -R - 2; oy <= R + 2; oy++) for (let ox = -R - 2; ox <= R + 2; ox++) {
      const xx = s.x + ox, yy = s.y + oy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      if (ox * ox + oy * oy <= (R + 2) * (R + 2)) flags[yy * W + xx] |= F_TOWN;
    }
  }

  // orphaned entries (settlement couldn't be placed) -> append to nearest same-cat or any settlement
  const placedEntries = new Set();
  settlements.forEach((s) => s.entries.forEach((e) => placedEntries.add(e)));
  const orphans = [];
  entries.forEach((_, i) => { if (!placedEntries.has(i)) orphans.push(i); });
  for (const e of orphans) {
    const cands = settlements.filter((s) => s.cat === entries[e][0]);
    const pool = cands.length ? cands : settlements;
    pool.sort((a, b) => a.entries.length - b.entries.length);
    pool[0].entries.push(e);
  }

  const C = { N, S, rnd, height, ground, biome, flags, deco, settlements, entries, foot, decoKinds, coarse, sampleL };
  const { edges, junctions } = flattenAndRoads(C);
  C.junctions = junctions;
  const { buildings, propsOut, npcs, core } = layoutVillages(C);
  C.core = core;
  decorate(C);
  const overview = drawOverview(C);

  progress(1, "Waking the villagers");
  // strip heavy fields
  for (const s of settlements) delete s.lots;
  return { W, H, height, ground, biome, flags, deco, overview, settlements, buildings, props: propsOut, npcs, edges, seed };
}

function flattenAndRoads(C) {
  const { N, S, rnd, height, ground, biome, flags, deco, settlements, entries, foot, decoKinds, coarse, sampleL } = C;
  // ---- 7. flatten settlements ----
  progress(0.62, "Levelling the village greens");
  for (const s of settlements) {
    const L = Math.max(1, s.level), R = s.r + 1, OUT = 7;
    s.level = L;
    for (let oy = -R - OUT; oy <= R + OUT; oy++) for (let ox = -R - OUT; ox <= R + OUT; ox++) {
      const xx = s.x + ox, yy = s.y + oy;
      if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
      const i = yy * W + xx;
      const d = Math.sqrt(ox * ox + oy * oy);
      if (d <= R) {
        // rivers and the sea stay where they are: a village sits on its bank, it never dams it
        if (flags[i] & F_WATER) { if (height[i] > L) height[i] = L; continue; }
        height[i] = L;
      } else if (d <= R + OUT) {
        const allow = Math.floor((d - R) / 1.6);
        if (!(flags[i] & F_WATER)) height[i] = Math.max(L - allow, Math.min(L + allow, height[i]));
      }
    }
  }
  smoothTerraces(height, flags, W, H, 1);

  // ---- 8. roads between settlements (bounded A*, 8-way, then smoothed into 2-wide lanes) ----
  progress(0.66, "Treading roads");
  const edges = [];
  {
    // MST over settlements + a few extra nearest links
    const n = settlements.length, inT = new Uint8Array(n), dist = new Float64Array(n).fill(1e18), par = new Int32Array(n).fill(-1);
    if (n) dist[0] = 0;
    for (let k = 0; k < n; k++) {
      let u = -1;
      for (let v = 0; v < n; v++) if (!inT[v] && (u < 0 || dist[v] < dist[u])) u = v;
      inT[u] = 1;
      if (par[u] >= 0) edges.push([par[u], u]);
      for (let v = 0; v < n; v++) if (!inT[v]) {
        const d = Math.hypot(settlements[u].x - settlements[v].x, settlements[u].y - settlements[v].y);
        if (d < dist[v]) { dist[v] = d; par[v] = u; }
      }
    }
    for (let a = 0; a < n; a++) {
      let bi = -1, bd = 1e9;
      for (let b2 = 0; b2 < n; b2++) {
        if (a === b2) continue;
        const d = Math.hypot(settlements[a].x - settlements[b2].x, settlements[a].y - settlements[b2].y);
        if (d < bd && !edges.some((e) => (e[0] === a && e[1] === b2) || (e[0] === b2 && e[1] === a))) { bd = d; bi = b2; }
      }
      if (bi >= 0 && bd < 160 && rnd() < 0.55) edges.push([a, bi]);
    }
    // short edges first: the long ones then reuse them and branch off at junctions
    edges.sort((e1, e2) => Math.hypot(settlements[e1[0]].x - settlements[e1[1]].x, settlements[e1[0]].y - settlements[e1[1]].y) -
      Math.hypot(settlements[e2[0]].x - settlements[e2[1]].x, settlements[e2[0]].y - settlements[e2[1]].y));
  }
  const roadTiles = new Uint8Array(N);   // 1 = road surface, 2 = bridge deck
  const pmark = new Int32Array(N);        // which edge's raw path passes here (stamp)
  const junctions = [];
  const astar = makeAStar(W, H);
  let done = 0;
  const roadCost = (i, j) => {
    const dh = Math.abs(height[i] - height[j]);
    if (dh > 1) return -1;
    let c = 1 + dh * 4;
    if (flags[j] & F_WATER) {
      if (biome[j] === B.OCEAN && ground[j] === G.DEEP) return -1;
      c += 14; // bridge
    }
    if (roadTiles[j]) return c * 0.3;
    if (ground[j] === G.FOREST) c += 1.2;
    if (biome[j] === B.MOUNTAIN || biome[j] === B.SNOW) c += 1;
    // gentle meanders: roads bend around rough ground instead of running ruler-straight
    c += rough[j] * 1.6;
    return c;
  };
  const rough = new Uint8Array(N);
  {
    const c7 = coarse.out[7], CL = coarse.LW;
    for (let y = 0; y < H; y++) {
      const gy = y / 4, iy = gy | 0, fy = gy - iy;
      for (let x = 0; x < W; x++) {
        const gx = x / 4, ix = gx | 0, fx = gx - ix, j = iy * CL + ix;
        const v = (c7[j] * (1 - fx) + c7[j + 1] * fx) * (1 - fy) + (c7[j + CL] * (1 - fx) + c7[j + CL + 1] * fx) * fy;
        rough[y * W + x] = v > 0.55 ? Math.min(3, Math.round((v - 0.55) * 12)) : 0;
      }
    }
  }
  for (let ei = 0; ei < edges.length; ei++) {
    const [a, b2] = edges[ei];
    const A = settlements[a], Bs = settlements[b2];
    const path = astar(A.x, A.y, Bs.x, Bs.y, roadCost, 260000, true);
    done++;
    if ((done & 7) === 0) progress(0.66 + 0.12 * done / edges.length, "Treading roads");
    if (!path) continue;
    const stamp = ei + 1;
    for (const i of path) pmark[i] = stamp;
    // junction: the path joins an existing road out in the country
    for (let k = 1; k < path.length; k++) {
      const i = path[k], ip = path[k - 1];
      if (roadTiles[i] && !roadTiles[ip] && !(flags[i] & F_TOWN)) junctions.push(i);
    }
    // smooth: control points every 3 tiles, two rounds of Chaikin corner cutting
    let pts = [];
    for (let k = 0; k < path.length; k += 3) pts.push([(path[k] % W) + 0.5, ((path[k] / W) | 0) + 0.5]);
    const last = path[path.length - 1];
    pts.push([(last % W) + 0.5, ((last / W) | 0) + 0.5]);
    for (let it = 0; it < 2; it++) {
      const q = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const p0 = pts[k], p1 = pts[k + 1];
        q.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25], [p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75]);
      }
      q.push(pts[pts.length - 1]);
      pts = q;
    }
    const camp = A.camp && Bs.camp;
    const rad = camp ? 0.62 : 0.98;
    strokeLine(pts, rad, (x, y) => {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return;
      const i = y * W + x;
      if (roadTiles[i]) return;
      if (flags[i] & F_WATER) {
        // a bridge deck only where the true path crosses (plus its twin lane)
        if (pmark[i] === stamp || pmark[i - 1] === stamp || pmark[i + 1] === stamp || pmark[i - W] === stamp || pmark[i + W] === stamp) {
          let wet = false;
          for (const j of [i, i - 1, i + 1, i - W, i + W]) if (pmark[j] === stamp && (flags[j] & F_WATER)) wet = true;
          if (wet) roadTiles[i] = 2;
        }
        return;
      }
      // keep the lane on the terrace the walker actually uses
      let ok = false;
      for (let oy = -2; oy <= 2 && !ok; oy++) for (let ox = -2; ox <= 2; ox++) {
        const j = i + oy * W + ox;
        if (pmark[j] === stamp && Math.abs(height[j] - height[i]) <= 1) { ok = true; break; }
      }
      if (ok) roadTiles[i] = 1;
    });
    // the true path's water tiles always become deck so the crossing is never broken
    for (const i of path) if (flags[i] & F_WATER) roadTiles[i] = 2;
  }
  // square off each crossing: a deck is a clean rectangle, never a ragged staircase of planks
  {
    const seen = new Uint8Array(N), st = [];
    for (let i0 = 0; i0 < N; i0++) {
      if (roadTiles[i0] !== 2 || seen[i0]) continue;
      const comp = [];
      st.push(i0); seen[i0] = 1;
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      while (st.length) {
        const i = st.pop(); comp.push(i);
        const x = i % W, y = (i / W) | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (const j of [i - 1, i + 1, i - W, i + W]) if (roadTiles[j] === 2 && !seen[j]) { seen[j] = 1; st.push(j); }
      }
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 60) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (flags[i] & F_WATER) { roadTiles[i] = 2; seen[i] = 1; }
      }
    }
  }
  for (let i = 0; i < N; i++) if (roadTiles[i]) {
    flags[i] |= F_ROAD | F_NODECO;
    if (flags[i] & F_WATER) { flags[i] = (flags[i] & ~(F_WATER | F_BLOCK)) | F_BRIDGE | F_ROAD | F_NODECO; ground[i] = G.PLANK; if (height[i] === 0) height[i] = 1; biome[i] = biome[i] === B.OCEAN ? B.BEACH : biome[i]; }
    else ground[i] = ground[i] === G.SNOW ? G.GRAVEL : G.PATH;
  }

  return { edges, junctions };
}

function layoutVillages(C) {
  const { N, S, rnd, height, ground, biome, flags, deco, settlements, entries, foot, decoKinds, coarse, sampleL } = C;
  const { junctions } = C;
  // ---- 9. lay out each settlement: plaza, streets, houses, yards, workplaces ----
  progress(0.8, "Building homes and workshops");
  const buildings = [];   // {x,y,w,d,h,wall,roof,door:[x,y],kind}
  const props = [];       // {kind:string, x, y, s(settlement), e(entry or -1)}
  const npcs = [];        // practitioner + companions
  const use = new Uint8Array(N);
  const U_STREET = 1, U_PLAZA = 2, U_BLD = 3, U_YARD = 4, U_PROP = 5, U_PATH = 6, U_FIELD = 7, U_KEEP = 8;
  const core = new Uint8Array(N); // inner village: no wild trees or boulders
  const frontage = new Uint8Array(N); // the view in front of a door: no other house may stand here
  const paint = (x, y, g) => { if (x >= 0 && y >= 0 && x < W && y < H) { const i = y * W + x; if (!(flags[i] & F_WATER)) { ground[i] = g; flags[i] |= F_NODECO; } } };
  const okT = (x, y, h0, yard) => {
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
    const i = y * W + x, u = use[i];
    if (u && !(yard && u === U_YARD)) return false;
    return !(flags[i] & (F_WATER | F_BLOCK | F_BUILDING | F_ROAD | F_BRIDGE)) && height[i] === h0;
  };
  const rectOk = (x, y, w, d, h0, yard) => {
    for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) if (!okT(xx, yy, h0, yard)) return false;
    return true;
  };
  const markRect = (x, y, w, d, u, fl) => {
    for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) {
      const i = yy * W + xx;
      if (u && (!use[i] || use[i] === U_YARD || u === U_KEEP)) use[i] = u;
      flags[i] |= fl | F_RESERVED | F_NODECO;
    }
  };
  // footprints of decor sprites (anchor = bottom row, centred like the chunk renderer centres them)
  const FOOT = {
    fountain: [3, 2], well: [2, 2], bench: [2, 1], notice_board: [2, 1], flower_bed: [2, 1], market_crates_fruit: [2, 1],
    sack_pile: [2, 1], hay_bale: [2, 1], firewood_pile: [2, 1], water_trough: [2, 1], wagon: [3, 1], cart_hand: [2, 1],
    barrels: [2, 1], crate_stack: [2, 1], windmill: [3, 2], lighthouse: [2, 2], bonfire_big: [2, 1], statue: [2, 1],
    tent: [2, 2], log: [2, 1], gate: [2, 1], umbrella_beach: [3, 1], picnic_blanket: [3, 1], tool_rack: [2, 1],
    market_stall: [3, 1], boulder: [2, 1], sawhorse: [2, 1], chalkboard: [2, 1], gym_mat: [2, 1], playground: [4, 2],
  };
  const footOf = (kind) => FOOT[kind] || [1, 1];
  const addProp = (kind, x, y, sid, o = {}) => {
    const [fw, fd] = o.foot || footOf(kind);
    const sx = x - (fw >> 1), sy = y - fd + 1;
    if (!o.water) markRect(sx, sy, fw, fd, o.use || U_PROP, o.walk ? 0 : F_BLOCK);
    else markRect(sx, sy, fw, fd, U_PROP, 0);
    const p = { kind, x, y, s: sid, e: o.e ?? -1 };
    if (o.flip) p.flip = true;
    if (o.sit) p.sit = true;
    if (o.dz !== undefined) p.dz = o.dz;
    if (o.dx !== undefined) p.dx = o.dx;
    if (o.dec) { p._t = [sx, sy, fw, fd]; p._dec = 1; }
    props.push(p);
    return p;
  };
  const canProp = (kind, x, y, h0, yard, fp) => {
    const [fw, fd] = fp || footOf(kind);
    return rectOk(x - (fw >> 1), y - fd + 1, fw, fd, h0, yard);
  };
  // hedge/fence/flower decor that may be removed if it ever traps someone
  const decor = (kind, x, y, sid, h0, o = {}) => {
    if (!canProp(kind, x, y, h0, o.yard !== false, o.foot)) return null;
    return addProp(kind, x, y, sid, { ...o, dec: 1 });
  };

  // bridge rails: on the deck's outer edges, never blocking the 2-wide lane
  for (let i = W; i < N - W; i++) {
    if (!(flags[i] & F_BRIDGE)) continue;
    const x = i % W, y = (i / W) | 0;
    const wetN = (flags[i - W] & F_WATER) && !(flags[i - W] & F_BRIDGE), wetS = (flags[i + W] & F_WATER) && !(flags[i + W] & F_BRIDGE);
    const wetW = (flags[i - 1] & F_WATER) && !(flags[i - 1] & F_BRIDGE), wetE = (flags[i + 1] & F_WATER) && !(flags[i + 1] & F_BRIDGE);
    if (wetN) props.push({ kind: "bridge_rail", x, y, s: -1, e: -1, dz: 0.08 });
    if (wetS) props.push({ kind: "bridge_rail", x, y, s: -1, e: -1, dz: 0.98 });
    if (wetW && !wetN && !wetS) props.push({ kind: "fence_v", x, y, s: -1, e: -1, dx: -0.44, dz: 0.9 });
    if (wetE && !wetN && !wetS) props.push({ kind: "fence_v", x, y, s: -1, e: -1, dx: 0.44, dz: 0.9 });
    for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) flags[i + oy * W + ox] |= F_NODECO;
  }
  // signposts where country roads meet
  {
    const placed = [];
    for (const i of junctions) {
      const x = i % W, y = (i / W) | 0;
      if (placed.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y) < 14)) continue;
      let best = null;
      for (let r = 1; r <= 3 && !best; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) {
        const xx = x + dx, yy = y + dy, j = yy * W + xx;
        if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
        if (flags[j] & (F_ROAD | F_WATER | F_BLOCK | F_TOWN | F_BRIDGE)) continue;
        if (Math.abs(height[j] - height[i]) > 0) continue;
        // must actually touch the road so it reads as a signpost, not a stray post
        if (!(flags[j - 1] & F_ROAD) && !(flags[j + 1] & F_ROAD) && !(flags[j - W] & F_ROAD) && !(flags[j + W] & F_ROAD)) continue;
        best = [xx, yy]; break;
      }
      if (!best) continue;
      placed.push(best);
      props.push({ kind: "sign_post", x: best[0], y: best[1], s: -1, e: -1, flip: best[0] < x });
      flags[best[1] * W + best[0]] |= F_BLOCK | F_RESERVED | F_NODECO;
    }
  }

  const WALLS = ["plaster", "plaster_warm", "timber", "brick", "stone", "log", "adobe", "boards", "bamboo"];
  const styleFor = (s) => {
    const b = biome[s.y * W + s.x];
    const r = hash2(s.x, s.y, S + 71);
    if (b === B.SNOW || b === B.TUNDRA) return { walls: ["log", "stone", "timber"], roofs: ["snow", "slate"], g: "snow" };
    if (b === B.DESERT || b === B.SAVANNA) return { walls: ["adobe", "plaster_warm"], roofs: ["orange", "thatch", "palm"], g: "dry" };
    if (b === B.BEACH) return { walls: ["plaster", "boards", "bamboo"], roofs: ["teal", "palm", "blue", "red"], g: "beach" };
    if (b === B.JUNGLE || b === B.SWAMP) return { walls: ["bamboo", "boards"], roofs: ["palm", "thatch"], g: "jungle" };
    if (b === B.FOREST) return { walls: ["log", "timber", "boards"], roofs: ["shingle", "thatch", "red"], g: "forest" };
    if (b === B.MOUNTAIN || b === B.HILLS) return { walls: ["stone", "timber"], roofs: ["slate", "shingle", "red"], g: "hill" };
    return r < 0.5 ? { walls: ["plaster", "timber", "brick"], roofs: ["red", "teal", "orange"], g: "green" } : { walls: ["plaster_warm", "brick", "stone"], roofs: ["red", "blue", "orange", "thatch"], g: "green" };
  };
  const FLAMMABLE = new Set(["thatch", "palm"]);
  const SN = (n) => STATIONS.indexOf(n);
  const setOf = (...names) => new Set(names.map(SN).filter((k) => k >= 0));
  const WET = setOf("dock", "boat", "net_rack", "lifeguard_tower");
  const ONWATER = setOf("dock", "boat");
  const FIELD = setOf("crop_field", "vineyard", "orchard", "animal_pen", "stable", "coop", "beehive", "mill", "dig_site", "rope_walk", "stone_block", "brick_yard", "tanning_rack", "watchtower", "telescope", "kennel", "tent", "dye_vats");
  const FIRE = setOf("forge", "kiln", "glass_furnace", "bread_oven", "smokehouse", "brick_yard", "cauldron", "campfire");
  const SQUARE = setOf("market_stall", "stage", "statue", "fountain", "shrine", "music_stand", "piano", "drums", "playground", "fire_bell", "sign_post", "well", "well_pump", "flower_bed", "bench", "tea_table", "barber_chair", "lectern", "gym_mat", "chalkboard");
  // little signature props that give each craft's village its own look
  const FLAVOR = {
    earth: ["wagon", "sack_pile", "crate_stack", "tool_rack"], fire: ["barrels", "firewood_pile", "crate_stack"], wood: ["firewood_pile", "log", "sawhorse", "cart_hand"],
    fiber: ["flower_bed", "dress_form", "sack_pile"], clay: ["sack_pile", "crate_stack", "barrels"], food: ["market_crates_fruit", "barrels", "sack_pile", "cart_hand"],
    land: ["hay_bale", "wagon", "scarecrow", "water_trough"], water: ["barrels", "crate_stack", "sack_pile"], care: ["flower_bed", "bench"],
    teach: ["chalkboard", "bench", "flower_bed"], stage: ["flag_banner_0", "flag_banner_1", "flag_banner_2", "bench"], art: ["easel", "flower_bed", "bench"],
    spirit: ["lantern_post", "flower_bed", "wayshrine"], guard: ["fire_bell", "barrels", "crate_stack"], repair: ["tool_rack", "crate_stack", "cart_hand"],
    beast: ["hay_bale", "water_trough", "cart_hand"], moment: ["bench", "flower_bed", "picnic_blanket"], body: ["gym_mat", "bench", "barrels"],
    heritage: ["flag_banner_1", "lantern_post", "flower_bed"], play: ["playground", "picnic_blanket", "bench"], service: ["market_crates_fruit", "bench", "barrels"],
    sound: ["barrels", "bench", "log"],
  };

  const vis = new Uint32Array(N); let visStamp = 0;
  const fq = new Int32Array(1 << 16);
  // flood fill from a tile over walkable ground, bounded to a box; marks vis with the stamp
  const floodBox = (sx, sy, x0, y0, x1, y1) => {
    const st = ++visStamp;
    let qh = 0, qt = 0;
    const s0 = sy * W + sx;
    vis[s0] = st; fq[qt++] = s0;
    while (qh < qt) {
      const i = fq[qh++], x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
        const j = ny * W + nx;
        if (vis[j] === st || (flags[j] & F_BLOCK) || Math.abs(height[j] - height[i]) > 1) continue;
        vis[j] = st;
        if (qt < fq.length) fq[qt++] = j;
      }
    }
    return st;
  };

  const layoutOne = (s) => {
    const R = s.r, L = height[s.y * W + s.x], cx = s.x, cy = s.y, sid = s.id;
    const st = styleFor(s);
    const cat = CATS[s.cat].id;
    const H2 = (a, b) => hash2(sid * 131 + a, b, S + 404);
    // village palette: one main roof and wall, the others as accents
    const mainRoof = st.roofs[Math.floor(H2(1, 1) * st.roofs.length)], mainWall = st.walls[Math.floor(H2(2, 2) * st.walls.length)];
    const pickWall = (k) => (H2(k, 5) < 0.6 ? mainWall : st.walls[Math.floor(H2(k, 6) * st.walls.length)]);
    const pickRoof = (k) => (H2(k, 7) < 0.6 ? mainRoof : st.roofs[Math.floor(H2(k, 8) * st.roofs.length)]);
    const bx0 = Math.max(1, cx - R - 14), by0 = Math.max(1, cy - R - 14), bx1 = Math.min(W - 2, cx + R + 14), by1 = Math.min(H - 2, cy + R + 14);
    const myNpcStart = npcs.length, myBldStart = buildings.length;
    const keep = []; // tiles that must stay reachable: doorsteps and work spots
    const dry = st.g === "dry" || st.g === "beach", cold = st.g === "snow";
    const streetG = cold ? G.GRAVEL : G.PATH;
    const footpathG = cold ? G.GRAVEL : G.DIRT;

    // village green: forest floor, marsh and jungle give way to a mown clearing with a soft edge
    (() => {
    {
      const RR = R + 7;
      for (let oy = -RR; oy <= RR; oy++) for (let ox = -RR; ox <= RR; ox++) {
        const xx = cx + ox, yy = cy + oy;
        if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
        const i = yy * W + xx, d = Math.sqrt(ox * ox + oy * oy);
        if (flags[i] & (F_WATER | F_ROAD)) continue;
        const edge = d - (R + 1) + (vnoise(xx / 4, yy / 4, S + 61) - 0.5) * 6 + (hash2(xx, yy, S + 62) - 0.5) * 1.2;
        if (edge > 0) continue;
        const g = ground[i];
        if (g === G.FOREST || g === G.SWAMP || g === G.MUD) ground[i] = G.GRASS;
        if (d < R - 1) core[i] = 1;
      }
    }
    })();

    if (!s.camp) {
      // ---- plaza ----
      const pr = R >= 17 ? 4 : 3;
      const plazaG = cold ? G.GRAVEL : dry ? G.SAND : G.COBBLE;
      const inPlaza = (ox, oy) => Math.abs(ox) <= pr && Math.abs(oy) <= pr && !(Math.abs(ox) === pr && Math.abs(oy) === pr);
      for (let oy = -pr; oy <= pr; oy++) for (let ox = -pr; ox <= pr; ox++) if (inPlaza(ox, oy)) {
        const i = (cy + oy) * W + cx + ox;
        if (flags[i] & F_WATER) continue;
        ground[i] = plazaG; use[i] = U_PLAZA; flags[i] |= F_ROAD | F_RESERVED | F_NODECO;
      }
      // ---- streets: the country roads run in as main streets; add spokes so every village has a few ----
      const angles = [];
      for (let k = 0; k < 96; k++) {
        const a = k / 96 * Math.PI * 2, xx = Math.round(cx + Math.cos(a) * (R + 1)), yy = Math.round(cy + Math.sin(a) * (R + 1));
        if (flags[yy * W + xx] & F_ROAD) { if (!angles.some((b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.45)) angles.push(a); }
      }
      const roadAngles = angles.slice();
      for (let oy = -R - 1; oy <= R + 1; oy++) for (let ox = -R - 1; ox <= R + 1; ox++) {
        if (ox * ox + oy * oy > (R + 1) * (R + 1)) continue;
        const i = (cy + oy) * W + cx + ox;
        if ((flags[i] & F_ROAD) && !use[i]) { use[i] = U_STREET; flags[i] |= F_RESERVED; if (!(flags[i] & F_BRIDGE)) ground[i] = streetG; }
      }
      const want = R < 12 ? 2 : R < 17 ? 3 : 3 + (H2(4, 7) < 0.5 ? 1 : 0);
      const angDist = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      for (let tries = 0; angles.length < want && tries < 24; tries++) {
        // the direction furthest from every existing street
        let bestA = 0, bestD = -1;
        for (let k = 0; k < 16; k++) {
          const a = k / 16 * Math.PI * 2 + H2(9, tries) * 0.3;
          const dmin = angles.length ? Math.min(...angles.map((b) => angDist(a, b))) : 9;
          if (dmin > bestD) { bestD = dmin; bestA = a; }
        }
        angles.push(bestA);
        const pts = [];
        let a = bestA, px = cx + 0.5, py = cy + 0.5;
        for (let step = 0; step < R + 2; step++) {
          pts.push([px, py]);
          const ni = Math.floor(py) * W + Math.floor(px);
          if (Math.hypot(px - cx - 0.5, py - cy - 0.5) > R - 1 || (flags[ni] & F_WATER) || height[ni] !== L) break;
          a += (vnoise(step / 5, sid * 3.7 + tries, S + 23) - 0.5) * 0.36;
          a += angDist(a, bestA) > 0.5 ? (((bestA - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * 0.3 : 0;
          px += Math.cos(a); py += Math.sin(a);
        }
        strokeLine(pts, 0.98, (x, y) => {
          const i = y * W + x;
          if (use[i] || (flags[i] & (F_WATER | F_BLOCK)) || height[i] !== L) return;
          ground[i] = streetG; use[i] = U_STREET; flags[i] |= F_ROAD | F_RESERVED | F_NODECO;
        });
      }
      // a ring lane ties the spokes together in bigger villages
      if (R >= 14 && H2(4, 4) < 0.7) {
        const rr = R * (0.5 + H2(4, 5) * 0.16), sq = 0.8 + H2(4, 6) * 0.3;
        let seg = [];
        const flush = () => { if (seg.length > 3) strokeLine(seg, 0.72, (x, y) => { const i = y * W + x; if (use[i] || (flags[i] & (F_WATER | F_BLOCK)) || height[i] !== L) return; ground[i] = streetG; use[i] = U_STREET; flags[i] |= F_ROAD | F_RESERVED | F_NODECO; }); seg = []; };
        for (let k = 0; k <= 64; k++) {
          const a = k / 64 * Math.PI * 2, r2 = rr + (vnoise(k / 9, sid, S + 29) - 0.5) * 2.4;
          const px = cx + 0.5 + Math.cos(a) * r2 / sq, py = cy + 0.5 + Math.sin(a) * r2 * sq;
          const ni = Math.floor(py) * W + Math.floor(px);
          if ((flags[ni] & F_WATER) || height[ni] !== L) { flush(); continue; }
          seg.push([px, py]);
        }
        flush();
      }
      // street distance field (BFS over open ground), used to put doors and workshops on streets
      var dS = new Uint8Array((bx1 - bx0 + 1) * (by1 - by0 + 1)).fill(255);
      var dIdx = (x, y) => (y - by0) * (bx1 - bx0 + 1) + (x - bx0);
      (() => {
      {
        const q = [];
        for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
          const u = use[y * W + x];
          if (u === U_STREET || u === U_PLAZA) { dS[dIdx(x, y)] = 0; q.push(x, y); }
        }
        for (let h = 0; h < q.length; h += 2) {
          const x = q[h], y = q[h + 1], d0 = dS[dIdx(x, y)];
          if (d0 >= 12) continue;
          for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (nx < bx0 || ny < by0 || nx > bx1 || ny > by1) continue;
            const k = dIdx(nx, ny), j = ny * W + nx;
            if (dS[k] <= d0 + 1 || (flags[j] & (F_WATER | F_BLOCK))) continue;
            dS[k] = d0 + 1; q.push(nx, ny);
          }
        }
      }
      })();
      const keepT = (x, y) => { markRect(x, y, 1, 1, U_KEEP, 0); keep.push([x, y]); };
      // arrival spot south of the centre stays open (fast travel and the first step into the game)
      keepT(cx, cy + 1); keepT(cx, cy + 2);

      // ---- plaza furniture ----
      const plazaOk = (x, y, w, d) => {
        for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) {
          const i = yy * W + xx;
          if (use[i] !== U_PLAZA || (flags[i] & (F_BLOCK | F_WATER))) return false;
          // never sit on the mouth of a street
          if (use[i - 1] === U_STREET || use[i + 1] === U_STREET || use[i - W] === U_STREET || use[i + W] === U_STREET) return false;
        }
        return true;
      };
      const plazaProp = (kind, cands, o = {}) => {
        const [fw, fd] = o.foot || footOf(kind);
        for (const [x, y] of cands) if (plazaOk(x - (fw >> 1), y - fd + 1, fw, fd)) return addProp(kind, x, y, sid, o);
        return null;
      };
      const ring = [];
      for (let oy = -pr; oy <= pr; oy++) for (let ox = -pr; ox <= pr; ox++) if (inPlaza(ox, oy) && (Math.abs(ox) >= pr - 1 || Math.abs(oy) >= pr - 1)) ring.push([cx + ox, cy + oy]);
      ring.sort((p, q) => (p[1] - q[1]) || (Math.abs(p[0] - cx) - Math.abs(q[0] - cx)));
      // centrepiece
      const centre = cold ? "bonfire_big" : (dry ? "well" : (["food", "land", "earth", "beast", "clay"].includes(cat) ? "well" : ["spirit", "heritage"].includes(cat) ? "statue" : "fountain"));
      if (centre === "fountain") plazaProp("fountain", [[cx, cy]], { light: 0 });
      else if (centre === "well") plazaProp("well", [[cx + 1, cy]]);
      else plazaProp(centre, [[cx + 1, cy]]);
      // wayshrine and notice board in every square (north edge, facing the camera)
      const north = ring.filter((p) => p[1] <= cy - pr + 1);
      const ws = plazaProp("wayshrine", [[cx - 2, cy - pr + 1], [cx - 2, cy - pr + 2], ...north, ...ring]);
      const nb = plazaProp("notice_board", [[cx + 3, cy - pr + 1], [cx + 2, cy - pr + 1], [cx + 3, cy - pr + 2], ...north.map((p) => [p[0] + 1, p[1]]), ...ring.map((p) => [p[0] + 1, p[1]])]);
      for (const [p, k] of [[ws, "wayshrine"], [nb, "notice_board"]]) if (!p) {
        // squeeze it in at the nearest open tile so no square ever lacks one
        for (let r = 1; r < 8; r++) {
          let done2 = false;
          for (let oy = -r; oy <= r && !done2; oy++) for (let ox = -r; ox <= r; ox++) {
            const x = cx + ox, y = cy + oy, [fw] = footOf(k);
            if (rectOk(x - (fw >> 1), y, fw, 1, L, true) || (use[y * W + x] === U_PLAZA && plazaOk(x - (fw >> 1), y, fw, 1))) { addProp(k, x, y, sid); done2 = true; break; }
          }
          if (done2) break;
        }
      }
      // benches facing the square, lamps at its corners, the village banners
      plazaProp("bench", [[cx - 1, cy + pr - 1], [cx - 2, cy + pr - 1]], { sit: true });
      plazaProp("bench", [[cx + 3, cy + pr - 1], [cx + 2, cy + pr - 1]], { sit: true });
      for (const [x, y] of [[cx - pr, cy - pr], [cx + pr, cy - pr], [cx - pr, cy + pr], [cx + pr, cy + pr]]) {
        if (okT(x, y, L, true)) addProp("street_lamp", x, y, sid);
      }
      const fl = "flag_banner_" + (s.cat % 3);
      for (const [x, y] of [[cx - pr - 1, cy - 1], [cx + pr + 1, cy - 1]]) if (okT(x, y, L, true) && dS[dIdx(x, y)] <= 1) addProp(fl, x, y, sid);
      if (H2(3, 3) < 0.6) plazaProp("flower_bed", ring.filter((p) => p[1] >= cy + pr - 1), { dec: 1 });

      // ---- generic spot finder for workplaces and decor ----
      const findSpot = (fw, fd, o) => {
        let best = null, bestSc = 1e9, valid = 0;
        const tries = o.tries || 70;
        for (let t = 0; t < tries && valid < (o.enough || 10); t++) {
          const a = H2(o.salt + t, 11) * Math.PI * 2, r = o.r0 + H2(o.salt + t, 12) * (o.r1 - o.r0);
          const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r * 0.92);
          if (x < bx0 + 2 || y < by0 + 2 || x > bx1 - 2 || y > by1 - 2) continue;
          const h0 = o.anyLevel ? height[y * W + x] : L;
          const sx = x - (fw >> 1), sy = y - fd + 1;
          if (!rectOk(sx, sy, fw, fd, h0, o.yard)) continue;
          // a clear ring so neighbours never touch, and a side to stand on
          let ringOk = true;
          for (let yy = sy - 1; yy <= sy + fd && ringOk; yy++) for (let xx = sx - 1; xx <= sx + fw; xx++) {
            const i = yy * W + xx, u = use[i];
            if (u === U_BLD || u === U_PROP || u === U_KEEP || u === U_FIELD || (flags[i] & (F_BLOCK | F_BUILDING)) || Math.abs(height[i] - h0) > 0) { ringOk = false; break; }
          }
          if (!ringOk) continue;
          const sideL = okT(sx - 1, sy + fd - 1, h0, true) && vis[(sy + fd - 1) * W + sx - 1] === reach, sideR = okT(sx + fw, sy + fd - 1, h0, true) && vis[(sy + fd - 1) * W + sx + fw] === reach;
          if (!sideL && !sideR) continue;
          const sc = o.score(x, y, sx, sy) + H2(o.salt + t, 13) * 2;
          valid++;
          if (sc < bestSc) { bestSc = sc; best = { x, y, sx, sy, h0, side: sideL && sideR ? (H2(x, y) < 0.5 ? -1 : 1) : sideL ? -1 : 1 }; }
        }
        return best;
      };
      const ds = (x, y) => (x < bx0 || y < by0 || x > bx1 || y > by1) ? 255 : dS[dIdx(x, y)];
      const placeStation = (ei, spot, kind, fw, fd) => {
        const { x, y, sx, sy } = spot;
        markRect(sx, sy, fw, fd, U_PROP, F_BLOCK);
        for (let yy = sy - 1; yy <= sy + fd; yy++) for (let xx = sx - 1; xx <= sx + fw; xx++) { const i = yy * W + xx; if (!use[i]) use[i] = U_YARD; }
        const facingLeft = spot.side > 0;
        const wx = facingLeft ? sx + fw : sx - 1, wy = sy + fd - 1;
        props.push({ kind, x, y, s: sid, e: ei });
        keepT(wx, wy);
        return { wx, wy, facingLeft, px: x, py: y };
      };

      // ---- the people and their workplaces ----
      const jobs = s.entries.map((ei) => {
        const e = entries[ei], stIdx = e[1];
        const kind = STATIONS[stIdx] || "workbench";
        const [fw, fd] = foot[stIdx] || [2, 1];
        const group = WET.has(stIdx) ? 0 : FIELD.has(stIdx) ? 1 : FIRE.has(stIdx) ? 3 : SQUARE.has(stIdx) ? 4 : 5;
        return { ei, e, stIdx, kind, fw, fd, group, spot: null };
      });

      let reach = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
      // 3. houses along the streets, front doors facing the street
      const nHouses = Math.max(3, Math.ceil(s.entries.length / 3));
      const houses = [];
      // the square stays open to the south: no house turns its back on it there
      for (let yy = cy + pr; yy <= cy + pr + 4; yy++) for (let xx = cx - pr - 1; xx <= cx + pr + 1; xx++) frontage[yy * W + xx] = 1;
      // candidate doorsteps: open tiles one to four steps off a street, in a stable shuffled order
      const doorCands = [];
      for (let oy = -R + 1; oy <= R - 1; oy++) for (let ox = -R + 1; ox <= R - 1; ox++) {
        const x = cx + ox, y = cy + oy, d = ds(x, y);
        if (d < 1 || d > 4 || ox * ox + oy * oy > R * R || Math.max(Math.abs(ox), Math.abs(oy)) <= pr) continue;
        if (!okT(x, y, L, false) || vis[y * W + x] !== reach) continue;
        doorCands.push([x, y, H2(x * 7 + y, 27)]);
      }
      doorCands.sort((a, b) => a[2] - b[2]);
      (() => {
      for (let hN = 0; hN < nHouses; hN++) {
        const hall = hN === 0 && s.entries.length >= 10;
        let best = null, bestSc = 1e9, valid = 0;
        const off = Math.floor(H2(hN, 20) * doorCands.length);
        for (let t = 0; t < doorCands.length && t < 500 && valid < 16; t++) {
          const [dx, dy] = doorCands[(off + t) % doorCands.length];
          const r = Math.hypot(dx - cx, dy - cy);
          // the hall faces the square from its north side
          if (hall && (r > pr + 8 || dy > cy - pr || Math.abs(dx - cx) > pr + 2)) continue;
          const bw = hall ? 5 + (H2(hN, 23) < 0.5 ? 1 : 0) : 3 + Math.floor(H2(hN * 31 + t, 24) * 2.99);
          const bd = hall ? 4 : (bw >= 5 ? 4 : 3 + (H2(hN * 31 + t, 25) < 0.3 ? 1 : 0));
          const bx = dx - (bw >> 1), by = dy - bd;
          // body + side alleys + back strip must be open, and the doorstep row in front
          if (!rectOk(bx - 1, by - 1, bw + 2, bd + 1, L, false)) continue;
          // never in front of another door (its roof would hide that door), never with a house in front of ours
          let blocked = false;
          for (let yy = by - 1; yy < by + bd && !blocked; yy++) for (let xx = bx - 1; xx <= bx + bw; xx++) if (frontage[yy * W + xx]) { blocked = true; break; }
          for (let yy = dy + 1; yy <= dy + 3 && !blocked; yy++) for (let xx = dx - 1; xx <= dx + 1; xx++) if (use[yy * W + xx] === U_BLD) { blocked = true; break; }
          if (blocked) continue;
          if (!okT(dx, dy, L, false)) continue;
          const dd = ds(dx, dy);
          if (dd > 5 || dd === 0) continue;
          // walk down the distance field to the street: that is the garden path
          const path = [];
          let px = dx, py = dy, okP = true;
          while (ds(px, py) > 0 && okP) {
            path.push([px, py]);
            const d0 = ds(px, py);
            let nx = -1, ny = -1;
            for (const [qx, qy] of [[px, py + 1], [px - 1, py], [px + 1, py], [px, py - 1]]) {
              if (qx >= bx - 1 && qx <= bx + bw && qy >= by - 1 && qy < by + bd) continue; // never through the house
              if (ds(qx, qy) === d0 - 1 && (okT(qx, qy, L, true) || use[qy * W + qx] === U_STREET || use[qy * W + qx] === U_PLAZA || use[qy * W + qx] === U_PATH)) { nx = qx; ny = qy; break; }
            }
            if (nx < 0) okP = false; else { px = nx; py = ny; }
          }
          if (!okP) continue;
          valid++;
          const straight = path.every((p) => p[0] === dx);
          const sc = path.length * 1.2 + (straight ? 0 : 1.2) + r / R * (hall ? 0 : 3) + H2(hN * 31 + t, 26) * 1.5;
          if (sc < bestSc) { bestSc = sc; best = { bx, by, bw, bd, dx, dy, path }; }
        }
        if (!best) continue;
        const { bx, by, bw, bd, dx, dy, path } = best;
        const b = {
          id: buildings.length, x: bx, y: by, w: bw, d: bd, h: hall ? 3 : 2 + (H2(bx, by) < 0.18 && bw >= 4 ? 1 : 0),
          wall: pickWall(buildings.length), roof: pickRoof(buildings.length), door: [dx, dy], s: sid, residents: 0,
        };
        if (hall) b.hall = true;
        buildings.push(b); houses.push(b);
        markRect(bx, by, bw, bd, U_BLD, F_BUILDING | F_BLOCK);
        for (let yy = by - 1; yy <= by + bd; yy++) for (let xx = bx - 1; xx <= bx + bw; xx++) { const i = yy * W + xx; if (!use[i]) { use[i] = U_YARD; flags[i] |= F_RESERVED; } }
        for (const [qx, qy] of path) { const i = qy * W + qx; if (use[i] !== U_STREET && use[i] !== U_PLAZA) { use[i] = U_PATH; ground[i] = footpathG; flags[i] |= F_ROAD | F_RESERVED | F_NODECO; } }
        keepT(dx, dy);
        if (path.length > 1) keepT(path[1][0], path[1][1]);
        for (let yy = dy + 1; yy <= dy + 3; yy++) for (let xx = dx - 1; xx <= dx + 1; xx++) frontage[yy * W + xx] = 1;
      }
      })();
      // 1. water work: docks and boats out on the water, net racks and lifeguards on the shore
      reach = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
      const shore = [];
      (() => {
      for (let y = by0 + 1; y < by1; y++) for (let x = bx0 + 1; x < bx1; x++) {
        const i = y * W + x;
        if (flags[i] & (F_WATER | F_BLOCK | F_BUILDING | F_BRIDGE)) continue;
        if ((use[i] && use[i] !== U_YARD) || vis[i] !== reach) continue;
        if ((flags[i - 1] | flags[i + 1] | flags[i - W] | flags[i + W]) & F_WATER) {
          const d = Math.hypot(x - cx, y - cy);
          if (d < R + 16) shore.push([x, y, d]);
        }
      }
      })();
      shore.sort((a, b) => a[2] - b[2]);
      const waterBox = (x0, y0, w, d) => {
        for (let yy = y0; yy < y0 + d; yy++) for (let xx = x0; xx < x0 + w; xx++) {
          if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) return false;
          const i = yy * W + xx;
          if (!(flags[i] & F_WATER) || (flags[i] & F_BRIDGE) || use[i] || ground[i] === G.DEEP && false) return false;
        }
        return true;
      };
      const mooring = () => {
        // moored right at the bank first, then a little way out (the worker stands on the bank facing it)
        for (let out = 0; out <= 2; out++) for (let k = 0; k < shore.length; k++) {
          const [x, y] = shore[k];
          if (use[y * W + x]) continue;
          for (const [bx2, by2, ax, ay] of [[x - 1, y - 2 - out, x, y - 1 - out], [x + 1 + out, y - 1, x + 2 + out, y], [x - 3 - out, y - 1, x - 2 - out, y], [x - 1, y + 1 + out, x, y + 2 + out]]) {
            if (!waterBox(bx2, by2, 3, 2)) continue;
            // the water between bank and boat must be open too
            markRect(bx2, by2, 3, 2, U_PROP, 0);
            return { x: ax, y: ay, wx: x, wy: y };
          }
        }
        return null;
      };
      for (const j of jobs) if (j.group === 0) {
        if (ONWATER.has(j.stIdx)) {
          const m = mooring();
          if (m) {
            props.push({ kind: j.kind, x: m.x, y: m.y, s: sid, e: j.ei });
            keepT(m.wx, m.wy);
            j.spot = { wx: m.wx, wy: m.wy, facingLeft: m.x < m.wx, px: m.x, py: m.y };
            continue;
          }
        }
        if (ONWATER.has(j.stIdx)) {
          // no open water left: the boat is drawn up on the bank beside its owner
          const t = shore.find(([x, y]) => { const h0 = height[y * W + x]; return rectOk(x - 1, y, 4, 1, h0, false) && vis[y * W + x + 2] === reach; });
          if (t) {
            const [x, y] = t;
            markRect(x - 1, y, 3, 1, U_PROP, F_BLOCK);
            props.push({ kind: "boat", x, y, s: sid, e: j.ei });
            keepT(x + 2, y);
            j.spot = { wx: x + 2, wy: y, facingLeft: true, px: x, py: y };
            continue;
          }
        }
        // a dock or boat can never stand on dry land: its keeper mends nets on the bank instead
        if (ONWATER.has(j.stIdx)) { j.kind = "net_rack"; j.fw = 2; j.fd = 1; }
        // shore work: as close to the water as we can
        const sp = findSpot(j.fw, j.fd, {
          salt: j.ei * 7, r0: 2, r1: R + 9, tries: 90, anyLevel: true, yard: true,
          score: (x, y) => { let m = 99; for (let k = 0; k < Math.min(shore.length, 400); k += 3) { const d = Math.abs(shore[k][0] - x) + Math.abs(shore[k][1] - y); if (d < m) m = d; } return m * 2 + Math.hypot(x - cx, y - cy) * 0.15; },
        });
        if (sp) j.spot = placeStation(j.ei, sp, j.kind, j.fw, j.fd);
        else j.group = 5;
      }
      // the harbour gets a rowing boat or two drawn up by the docks
      if (jobs.some((j) => j.group === 0 && j.spot) || cat === "water") {
        for (let k = 0; k < 2; k++) { const m = mooring(); if (m) props.push({ kind: "boat_rowing", x: m.x, y: m.y, s: sid, e: -1 }); }
      }

      // 2. fields, pens and yards on the outskirts
      for (const j of jobs) if (j.group === 1) {
        const big = j.fw * j.fd >= 4;
        const sp = findSpot(j.fw, j.fd, {
          salt: j.ei * 13, r0: R * 0.62, r1: R + 5, tries: 90, anyLevel: true,
          score: (x, y) => -Math.hypot(x - cx, y - cy) * (big ? 0.5 : 0.25) + Math.max(0, ds(x, y) - 4) * 0.8,
        });
        if (!sp) { j.group = 5; continue; }
        j.spot = placeStation(j.ei, sp, j.kind, j.fw, j.fd);
        const { sx, sy, h0 } = sp;
        if (j.kind === "crop_field" || j.kind === "vineyard") {
          for (let yy = sy - 1; yy <= sy + j.fd - 1; yy++) for (let xx = sx - 1; xx <= sx + j.fw; xx++) {
            const i = yy * W + xx;
            if (!(flags[i] & (F_ROAD | F_WATER)) && use[i] !== U_KEEP && height[i] === h0) { ground[i] = G.FARM; flags[i] |= F_NODECO; if (use[i] === U_YARD) use[i] = U_FIELD; }
          }
          // a fence behind the field frames it against the meadow
          for (let xx = sx - 1; xx <= sx + j.fw; xx++) decor("fence_h", xx, sy - 2, sid, h0, { yard: true });
          if (j.kind === "crop_field" && H2(j.ei, 4) < 0.6) decor("scarecrow", sx + j.fw + 1 + (j.spot.facingLeft ? 1 : 0), sy, sid, h0);
        } else if (j.kind === "stable" || j.kind === "animal_pen") {
          decor(H2(j.ei, 5) < 0.5 ? "hay_bale" : "water_trough", sx + (j.spot.facingLeft ? -1 : j.fw + 2), sy + j.fd - 1, sid, h0);
        } else if (j.kind === "beehive") {
          for (let k = 0; k < 4; k++) decor("flowers", sx - 1 + Math.floor(H2(j.ei, k) * 4), sy - 1 + Math.floor(H2(j.ei, k + 9) * 3), sid, h0, { walk: true });
        } else if (j.kind === "orchard") {
          for (let k = 0; k < 3; k++) decor(["apple", "orange_tree", "cherry"][Math.floor(H2(j.ei, k + 3) * 3)], sx - 2 + k * 2, sy - 2 - (k & 1), sid, h0);
        }
      }


      reach = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
      // 4. forges, kilns and ovens: outer half of the village, well away from thatch
      for (const j of jobs) if (j.group === 3) {
        const thatchNear = (x, y) => { let m = 0; for (const b of houses) if (FLAMMABLE.has(b.roof)) { const d = Math.max(b.x - x, x - (b.x + b.w), b.y - y, y - (b.y + b.d), 0); if (d < 5) m += 5 - d; } return m; };
        const sp = findSpot(j.fw, j.fd, {
          salt: j.ei * 17, r0: R * 0.45, r1: R + 3, tries: 90, yard: true,
          score: (x, y) => thatchNear(x, y) * 4 + Math.max(0, ds(x, y) - 2) * 1.2 - Math.hypot(x - cx, y - cy) * 0.1,
        });
        if (!sp) { j.group = 5; continue; }
        j.spot = placeStation(j.ei, sp, j.kind, j.fw, j.fd);
        // anything thatched that still ended up close gets a fire-safe roof
        for (const b of houses) if (FLAMMABLE.has(b.roof) && Math.max(b.x - sp.x, sp.x - (b.x + b.w), b.y - sp.y, sp.y - (b.y + b.d), 0) < 5) {
          b.roof = st.roofs.find((r) => !FLAMMABLE.has(r)) || (cold ? "slate" : "orange");
        }
        if (j.kind === "forge" || j.kind === "smokehouse" || j.kind === "bread_oven") decor(cold || st.g === "forest" ? "firewood_pile" : "barrels", sp.sx + (j.spot.facingLeft ? -2 : j.fw + 2), sp.sy + j.fd - 1, sid, L);
      }

      reach = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
      // 5. the square's own trades (market stalls, stages, statues) ring the plaza
      for (const j of jobs) if (j.group === 4) {
        const sp = findSpot(j.fw, j.fd, {
          salt: j.ei * 19, r0: pr + 1, r1: Math.max(pr + 6, R * 0.6), tries: 90, yard: true,
          score: (x, y) => Math.hypot(x - cx, y - cy) * 0.6 + ds(x, y) * 1.5,
        });
        if (!sp) { j.group = 5; continue; }
        j.spot = placeStation(j.ei, sp, j.kind, j.fw, j.fd);
        if (j.kind === "market_stall") decor(H2(j.ei, 3) < 0.5 ? "market_crates_fruit" : "sack_pile", sp.sx + (j.spot.facingLeft ? -2 : j.fw + 2), sp.y, sid, L);
      }
      reach = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
      // 6. everything else: workshops in front of and beside the houses, on the street
      for (const j of jobs) if (j.group === 5 && !j.spot) {
        let sp = findSpot(j.fw, j.fd, {
          salt: j.ei * 23, r0: pr + 2, r1: R + 1, tries: 90, yard: true,
          score: (x, y) => {
            const d = ds(x, y);
            let hd = 30; for (const b of houses) { const q = Math.abs(b.door[0] - x) + Math.abs(b.door[1] - y); if (q < hd) hd = q; }
            return (d === 0 ? 9 : Math.abs(d - 1.5)) * 1.2 + Math.abs(hd - 3.5) * 0.7 - Math.hypot(x - cx, y - cy) * 0.05;
          },
        });
        if (!sp) sp = findSpot(j.fw, j.fd, { salt: j.ei * 29, r0: 2, r1: R + 8, tries: 160, yard: true, anyLevel: true, score: (x, y) => Math.hypot(x - cx, y - cy) * 0.1 });
        if (sp) j.spot = placeStation(j.ei, sp, j.kind, j.fw, j.fd);
      }

      // no thatch within reach of any fire, whichever stage placed it
      for (const j of jobs) if (j.spot && FIRE.has(j.stIdx)) for (const b of houses) {
        if (FLAMMABLE.has(b.roof) && Math.max(b.x - j.spot.px, j.spot.px - (b.x + b.w), b.y - j.spot.py, j.spot.py - (b.y + b.d), 0) < 5) b.roof = st.roofs.find((r) => !FLAMMABLE.has(r)) || (cold ? "slate" : "orange");
      }
      // homes: each worker lives in the nearest house with room (three to a house)
      for (const j of jobs) {
        let home = null, hd = 1e9;
        const wx = j.spot ? j.spot.wx : cx, wy = j.spot ? j.spot.wy : cy;
        for (const b of houses) {
          if (b.residents >= (b.hall ? 5 : 3)) continue;
          const d = Math.abs(b.door[0] - wx) + Math.abs(b.door[1] - wy);
          if (d < hd) { hd = d; home = b; }
        }
        if (!home) for (const b of houses) { const d = Math.abs(b.door[0] - wx) + Math.abs(b.door[1] - wy) + b.residents * 6; if (d < hd) { hd = d; home = b; } }
        if (!home) home = { id: -1, door: [cx, cy + 1], residents: 0 };
        home.residents++;
        j.home = home;
      }
      for (const j of jobs) {
        const act = ACTS[j.e[3]];
        const home = j.home;
        if (j.spot) {
          const { wx, wy, facingLeft, px, py } = j.spot;
          npcs.push({ e: j.ei, s: sid, home: home.id, hx: home.door[0], hy: home.door[1], wx, wy, face: facingLeft ? -1 : 1, px, py, companion: false });
          if (COMPANION_ACTS.has(act)) {
            const cxp = facingLeft ? wx + 1 : wx - 1;
            const ci = wy * W + cxp;
            const cu = use[ci];
            if (!(flags[ci] & (F_BLOCK | F_WATER)) && Math.abs(height[ci] - height[wy * W + wx]) <= 1 && (!cu || cu === U_YARD || cu === U_PATH || cu === U_STREET || cu === U_PLAZA)) {
              npcs.push({ e: j.ei, s: sid, home: home.id, hx: home.door[0], hy: home.door[1], wx: cxp, wy, face: facingLeft ? -1 : 1, px, py, companion: true });
              keepT(cxp, wy);
            }
          }
        } else {
          // no workplace fitted: they keep a pitch at the edge of the square, on open ground
          const a = hash2(j.ei, 99, S) * Math.PI * 2;
          let wx = Math.round(cx + Math.cos(a) * (pr + 1)), wy = Math.round(cy + Math.sin(a) * (pr + 1));
          const st2 = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
          for (let r = 0, found = false; r < 8 && !found; r++) for (let k = 0; k < 16 && !found; k++) {
            const qx = Math.round(wx + Math.cos(k / 16 * Math.PI * 2) * r), qy = Math.round(wy + Math.sin(k / 16 * Math.PI * 2) * r), qi = qy * W + qx;
            if (vis[qi] === st2 && !(flags[qi] & F_BLOCK) && use[qi] !== U_KEEP) { wx = qx; wy = qy; found = true; }
          }
          npcs.push({ e: j.ei, s: sid, home: home.id, hx: home.door[0], hy: home.door[1], wx, wy, face: 1, px: wx + 1, py: wy, companion: false, noStation: true });
        }
      }

      // ---- yards: flower beds by the door, picket fences or hedges, a tree behind, a mailbox ----
      const fenceKind = st.g === "forest" || st.g === "hill" ? "hedge" : st.g === "green" ? (H2(7, 7) < 0.55 ? "fence_h" : "hedge") : st.g === "jungle" ? "bush_hibiscus" : null;
      const yardTree = cold ? "pine_snow" : st.g === "dry" ? (H2(8, 8) < 0.5 ? "palm" : "olive") : st.g === "beach" ? "palm_coconut" : st.g === "jungle" ? "palm" : st.g === "forest" ? "birch" : st.g === "hill" ? "cherry" : "apple";
      for (const b of houses) {
        const [dx, dy] = b.door, sx2 = b.x, ex = b.x + b.w - 1;
        const r = (k) => H2(b.id * 7 + k, 41);
        // flower beds hugging the front wall on the doorstep row
        if (!cold && r(1) < (dry ? 0.35 : 0.85)) {
          if (dx - 2 >= sx2 - 1) decor("flower_bed", dx - 1, dy, sid, L);
          if (r(2) < 0.6 && dx + 2 <= ex + 1) decor("flower_bed", dx + 2, dy, sid, L);
        }
        if (r(3) < 0.45) decor("mailbox", dx + 1, dy, sid, L);
        if (cold && r(4) < 0.7) decor("firewood_pile", ex + 1, dy - 1, sid, L, { foot: [2, 1] });
        // a fence or hedge line across the front garden, gap at the path
        if (fenceKind && r(5) < 0.7) {
          const fy = dy + 1;
          let n = 0;
          for (let xx = sx2 - 1; xx <= ex + 1; xx++) if (okT(xx, fy, L, true)) n++;
          if (n >= b.w) for (let xx = sx2 - 1; xx <= ex + 1; xx++) {
            if (Math.abs(xx - dx) < 1) continue;
            decor(fenceKind, xx, fy, sid, L);
          }
        }
        // a tree behind the house and the odd barrel by the wall
        if (r(6) < 0.6) {
          const tx = r(7) < 0.5 ? sx2 - 2 : ex + 2, ty = b.y;
          if (!core[ty * W + tx] || r(8) < 0.8) decor(yardTree, tx, ty, sid, L);
        }
        if (r(9) < 0.35) decor(r(10) < 0.5 ? "crate" : "barrels", r(11) < 0.5 ? ex + 1 : sx2 - 1, b.y + b.d - 1, sid, L, { foot: [1, 1] });
      }
      // ---- street furniture: lamps every few steps, a bench here and there, craft flavour ----
      const lamps = [[cx - pr, cy - pr], [cx + pr, cy - pr], [cx - pr, cy + pr], [cx + pr, cy + pr]], benches = [];
      const cand = [];
      for (let oy = -R; oy <= R; oy++) for (let ox = -R; ox <= R; ox++) {
        const x = cx + ox, y = cy + oy, i = y * W + x;
        if (ox * ox + oy * oy > R * R || use[i]) continue;
        if (ds(x, y) === 1) cand.push([x, y, hash2(x, y, S + 808)]);
      }
      cand.sort((a, b) => a[2] - b[2]);
      for (const [x, y, h] of cand) {
        if (!lamps.some((q) => Math.abs(q[0] - x) + Math.abs(q[1] - y) < 9)) { if (decor("street_lamp", x, y, sid, L, { yard: false })) lamps.push([x, y]); }
        else if (h > 0.965 && Math.hypot(x - cx, y - cy) > pr + 4 && !benches.some((q) => Math.abs(q[0] - x) + Math.abs(q[1] - y) < 18) && decor("bench", x, y, sid, L, { yard: false, sit: true })) benches.push([x, y]);
      }
      const flav = FLAVOR[cat] || ["barrels"];
      for (let k = 0; k < 4 + (R >> 3); k++) {
        const kind = flav[Math.floor(H2(k, 51) * flav.length)];
        const sp = findSpot(footOf(kind)[0], footOf(kind)[1], { salt: 5000 + k * 3, r0: pr + 2, r1: R, tries: 30, enough: 4, yard: true, score: (x, y) => Math.abs(ds(x, y) - 1) * 2 });
        if (sp) decor(kind, sp.x, sp.y, sid, L, { sit: kind === "bench" });
      }
      // a landmark: windmill for farm villages, lighthouse for sea villages
      if ((cat === "land" || cat === "food") && !cold) {
        const sp = findSpot(3, 2, { salt: 777, r0: R * 0.7, r1: R + 6, tries: 60, anyLevel: true, score: (x, y) => -Math.hypot(x - cx, y - cy) * 0.2 });
        if (sp) addProp("windmill", sp.x, sp.y, sid);
      }
      if ((cat === "water" || cat === "guard") && shore.length) {
        for (let k = shore.length - 1; k >= 0; k -= 5) {
          const [x, y] = shore[k];
          if (rectOk(x - 1, y - 1, 2, 2, height[y * W + x], true) && shore[k][2] > R * 0.6) { addProp("lighthouse", x, y, sid); break; }
        }
      }
      // signpost at each street that leaves the village
      for (const a of roadAngles) {
        let px = cx + Math.cos(a) * (R + 1), py = cy + Math.sin(a) * (R + 1);
        let done2 = false;
        for (let k = -3; k <= 3 && !done2; k++) {
          const x = Math.round(px - Math.sin(a) * k), y = Math.round(py + Math.cos(a) * k), i = y * W + x;
          if (use[i] || (flags[i] & (F_ROAD | F_WATER | F_BLOCK))) continue;
          if (!((flags[i - 1] | flags[i + 1] | flags[i - W] | flags[i + W]) & F_ROAD)) continue;
          addProp("sign_post", x, y, sid, { flip: Math.cos(a) < 0 });
          done2 = true;
        }
      }
    } else {
      // ---- camps: a fire, tents in a loose ring, logs to sit on ----
      const keepT = (x, y) => { markRect(x, y, 1, 1, U_KEEP, 0); keep.push([x, y]); };
      keepT(cx, cy + 1); keepT(cx, cy + 2);
      addProp("campfire", cx, cy, sid, { e: -1 });
      props[props.length - 1].light = 1;
      if (canProp("log", cx - 1, cy + 1, L, false)) { /* keep the arrival tile clear */ }
      decor("log", cx + 2, cy, sid, L, { walk: true });
      decor("log", cx - 1, cy - 1, sid, L, { walk: true });
      const wsx = [[cx + 2, cy - 2], [cx - 2, cy - 2], [cx + 3, cy + 2], [cx - 3, cy + 1]].find(([x, y]) => okT(x, y, L, true));
      if (wsx) addProp("wayshrine", wsx[0], wsx[1], sid);
      else addProp("wayshrine", cx + 2, cy - 2, sid);
      const tents = [];
      for (let k = 0; k < 3; k++) {
        const a = H2(k, 61) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(a) * 4.5), y = Math.round(cy + Math.sin(a) * 4);
        if (canProp("tent", x, y, L, false) && !tents.some((t) => Math.abs(t[0] - x) < 4 && Math.abs(t[1] - y) < 3)) { addProp("tent", x, y, sid); tents.push([x, y]); }
      }
      if (!tents.length) tents.push([cx - 3, cy - 1]);
      let ti = 0;
      for (const ei of s.entries) {
        const e = entries[ei], stIdx = e[1];
        const kind = STATIONS[stIdx] || "workbench";
        const [fw, fd] = foot[stIdx] || [2, 1];
        let best = null;
        for (let t = 0; t < 60 && !best; t++) {
          const a = H2(ei + t, 71) * Math.PI * 2, r = 3 + H2(ei + t, 72) * (R + 1);
          const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
          const sx = x - (fw >> 1), sy = y - fd + 1;
          const h0 = height[y * W + x];
          if (!rectOk(sx - 1, sy - 1, fw + 2, fd + 2, h0, false)) continue;
          best = { x, y, sx, sy, side: H2(ei, t) < 0.5 ? -1 : 1 };
        }
        const tent = tents[ti++ % tents.length];
        const door = [tent[0], tent[1] + 1];
        if (best) {
          const { x, y, sx, sy } = best;
          markRect(sx, sy, fw, fd, U_PROP, F_BLOCK);
          const facingLeft = best.side > 0;
          const wx = facingLeft ? sx + fw : sx - 1, wy = sy + fd - 1;
          props.push({ kind, x, y, s: sid, e: ei });
          keepT(wx, wy);
          npcs.push({ e: ei, s: sid, home: -1, hx: door[0], hy: door[1], wx, wy, face: facingLeft ? -1 : 1, px: x, py: y, companion: false });
          const act = ACTS[e[3]];
          if (COMPANION_ACTS.has(act)) {
            const cxp = facingLeft ? wx + 1 : wx - 1, ci = wy * W + cxp;
            if (!(flags[ci] & (F_BLOCK | F_WATER))) { npcs.push({ e: ei, s: sid, home: -1, hx: door[0], hy: door[1], wx: cxp, wy, face: facingLeft ? -1 : 1, px: x, py: y, companion: true }); keepT(cxp, wy); }
          }
        } else {
          const a = hash2(ei, 99, S) * Math.PI * 2;
          const wx = Math.round(cx + Math.cos(a) * 3), wy = Math.round(cy + Math.sin(a) * 3);
          npcs.push({ e: ei, s: sid, home: -1, hx: door[0], hy: door[1], wx, wy, face: 1, px: wx + 1, py: wy, companion: false, noStation: true });
        }
      }
      s.houses = 0;
    }

    // ---- never trap anyone: everything that matters must be reachable from the square ----
    for (let iter = 0; iter < 4; iter++) {
      const stp = floodBox(cx, cy + 1, bx0, by0, bx1, by1);
      const lost = keep.filter(([x, y]) => vis[y * W + x] !== stp);
      if (!lost.length) break;
      let removed = 0;
      for (const p of props) {
        if (!p._dec || p._dead || p.s !== sid) continue;
        if (!lost.some(([x, y]) => Math.abs(p.x - x) <= 4 && Math.abs(p.y - y) <= 4)) continue;
        p._dead = 1; removed++;
        const [sx, sy, fw, fd] = p._t;
        for (let yy = sy; yy < sy + fd; yy++) for (let xx = sx; xx < sx + fw; xx++) flags[yy * W + xx] &= ~F_BLOCK;
      }
      if (!removed) {
        // last resort: workplaces near the stranded spot stop blocking (the sprite stays)
        for (const [x, y] of lost) for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) {
          const i = (y + oy) * W + x + ox;
          if (use[i] === U_PROP && !(flags[i] & F_BUILDING)) { flags[i] &= ~F_BLOCK; removed++; }
        }
        if (!removed || iter === 3) break;
      }
    }
    if (!s.camp) s.houses = buildings.length - myBldStart;
    void myNpcStart;
  };
  for (const s of settlements) layoutOne(s);
  const propsOut = [];
  for (const p of props) { if (p._dead) continue; delete p._t; delete p._dec; propsOut.push(p); }

  return { buildings, propsOut, npcs, core };
}

function decorate(C) {
  const { N, S, rnd, height, ground, biome, flags, deco, settlements, entries, foot, decoKinds, coarse, sampleL } = C;
  const { core } = C;
  // ---- 10. decoration: trees, rocks, flowers, grass ----
  progress(0.9, "Planting forests");
  // decoKinds: list of {biomes, density, cover, cluster, tree, block, water, shore} supplied by main thread
  // forest share in an 11x11 window: woods thin out over several tiles and spill a few trees into the fields
  const woods = new Uint8Array(N);
  {
    const row = new Uint8Array(N);
    for (let y = 0; y < H; y++) {
      let run = 0;
      for (let x = -5; x < W; x++) {
        const xa = x + 5, xr = x - 6;
        if (xa < W) { const bb = biome[y * W + xa]; if (bb === B.FOREST || bb === B.JUNGLE) run++; }
        if (xr >= 0) { const bb = biome[y * W + xr]; if (bb === B.FOREST || bb === B.JUNGLE) run--; }
        if (x >= 0) row[y * W + x] = run;
      }
    }
    for (let x = 0; x < W; x++) {
      let run = 0;
      for (let y = -5; y < H; y++) {
        const ya = y + 5, yr = y - 6;
        if (ya < H) run += row[ya * W + x];
        if (yr >= 0) run -= row[yr * W + x];
        if (y >= 0) woods[y * W + x] = run;
      }
    }
  }
  const forestKinds = decoKinds.map((d) => d.biomes.includes(B.FOREST) || d.biomes.includes(B.JUNGLE));
  const bmask = decoKinds.map((d) => d.biomes.reduce((m, b) => m | (1 << b), 0));
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const f = flags[i];
      if (f & F_WATER) {
        // floating plants on still fresh water
        const b = biome[i];
        if ((b !== B.LAKE && b !== B.RIVER) || (f & F_BRIDGE)) continue;
        const r2 = hash2(x, y, S + 2100);
        const shoreN = !(flags[i - 1] & flags[i + 1] & flags[i - W] & flags[i + W] & F_WATER);
        let acc2 = 0;
        for (let k = 0; k < decoKinds.length; k++) {
          const d = decoKinds[k];
          if (!d.water || !(bmask[k] & (1 << b))) continue;
          acc2 += d.cover * (shoreN ? 1.6 : 0.6) * (b === B.RIVER ? 0.35 : 1);
          if (r2 < acc2) { deco[i] = k + 1; break; }
        }
        continue;
      }
      if (f & (F_ROAD | F_RESERVED | F_NODECO | F_BUILDING)) continue;
      // jittered biome lookup: neighbouring biomes interleave over a few tiles instead of meeting on a line
      let b = biome[i];
      {
        const jx = Math.round((hash2(x, y, S + 3001) - 0.5) * 5), jy = Math.round((hash2(x, y, S + 3002) - 0.5) * 5);
        const j = (y + jy) * W + x + jx;
        if (j > 0 && j < N && !(flags[j] & F_WATER) && height[j] === height[i]) {
          const bj = biome[j];
          if (bj !== B.BEACH || b === B.PLAINS || b === B.MEADOW || b === B.SAVANNA) b = bj;
        }
      }
      const town = f & F_TOWN, inCore = core[i];
      const wf = woods[i] / 121;
      const nearFresh = ((flags[i - 1] | flags[i + 1] | flags[i - W] | flags[i + W]) & F_WATER) &&
        (biome[i - 1] === B.LAKE || biome[i + 1] === B.LAKE || biome[i - W] === B.LAKE || biome[i + W] === B.LAKE || biome[i - 1] === B.RIVER || biome[i + 1] === B.RIVER || biome[i - W] === B.RIVER || biome[i + W] === B.RIVER);
      const r = hash2(x, y, S + 1000);
      const cl = fbm(x / 22, y / 22, 2, S + 500); // clustering
      let chosen = 0, acc = 0;
      if (!inCore) for (let k = 0; k < decoKinds.length; k++) {
        const d = decoKinds[k];
        if (!d.density || d.water || d.shore) continue;
        const forestTree = d.tree && forestKinds[k];
        let p;
        if (bmask[k] & (1 << b)) {
          p = d.density * (d.cluster ? Math.max(0, cl * 2 - 0.55) * 1.6 : 1);
          // thin toward the forest edge
          if (forestTree && (b === B.FOREST || b === B.JUNGLE)) p *= Math.min(1, Math.max(0.12, (wf - 0.3) / 0.5));
        } else if (forestTree && wf > 0.06 && wf < 0.6 && (b === B.PLAINS || b === B.MEADOW || b === B.HILLS)) {
          // stragglers out in the open just beyond the woods
          p = d.density * wf * 0.45;
        } else continue;
        if (town) p *= d.tree ? 0.12 : 0.4;
        acc += p;
        if (r < acc) { chosen = k + 1; break; }
      }
      if (!chosen) {
        // second roll for small ground cover
        const r2 = hash2(x, y, S + 2000);
        let acc2 = 0;
        for (let k = 0; k < decoKinds.length; k++) {
          const d = decoKinds[k];
          if (!d.cover || d.water) continue;
          if (d.shore) { if (!nearFresh || !(bmask[k] & (1 << b))) continue; }
          else if (!(bmask[k] & (1 << b))) continue;
          if (inCore && d.block) continue;
          acc2 += d.cover * (inCore ? 0.35 : town ? 0.5 : 1) * (d.cluster ? Math.max(0, cl * 2 - 0.3) : 1);
          if (r2 < acc2) { chosen = k + 1; break; }
        }
      }
      if (chosen) {
        const d = decoKinds[chosen - 1];
        // trees need clearance from neighbours' trees (avoid overlapping trunks)
        if (d.tree) {
          if (deco[i - 1] && decoKinds[deco[i - 1] - 1].tree) continue;
          if (deco[i - W] && decoKinds[deco[i - W] - 1].tree) continue;
          if (deco[i - W - 1] && decoKinds[deco[i - W - 1] - 1].tree) continue;
          if (deco[i - W + 1] && decoKinds[deco[i - W + 1] - 1].tree) continue;
        }
        deco[i] = chosen;
        if (d.block) flags[i] |= F_BLOCK;
      }
    }
  }
  // roadside: a path is never hidden behind a tree. Tree sprites are tall and lean back over the
  // tiles to their north, so the tiles just south of a road (and beside it) get no trees, the next
  // band only small ones. In woods the cleared verge looks lightly logged: stumps, a fallen log,
  // the odd broken dead tree set back from the path.
  {
    const kind = (n) => decoKinds.findIndex((d) => d.sprite === n) + 1;
    const STUMP = kind("stump"), LOG = kind("log"), DEAD = kind("dead_tree"), SMALL = kind("oak_small"), BUSH = kind("bush");
    const band = new Uint8Array(N); // 1 = must be clear of trees, 2 = small trees only
    for (let y = 2; y < H - 6; y++) for (let x = 3; x < W - 3; x++) {
      if (!(flags[y * W + x] & F_ROAD)) continue;
      // big crowns are ~5 tiles wide and reach ~4-5 tiles north of their trunk
      for (let dy = -1; dy <= 5; dy++) for (let dx = -3; dx <= 3; dx++) {
        const j = (y + dy) * W + x + dx;
        if (j < 0 || j >= N) continue;
        const v = (dy <= 3 && Math.abs(dx) <= 2) ? 1 : 2;
        if (!band[j] || v < band[j]) band[j] = v;
      }
    }
    const isTree = (d) => d && decoKinds[d - 1].tree;
    for (let i = 0; i < N; i++) {
      const b = band[i];
      if (!b || !isTree(deco[i])) continue;
      const bio = biome[i];
      const woods = bio === B.FOREST || bio === B.JUNGLE || bio === B.HILLS || bio === B.MOUNTAIN || bio === B.TUNDRA;
      const r = hash2(i % W, (i / W) | 0, S + 4242);
      let nd = 0;
      if (b === 1) {
        // right by the path: cleared, with a few signs of felling in the woods
        if (woods && r < 0.2 && STUMP) nd = STUMP;
        else if (woods && r < 0.27 && LOG) nd = LOG;
      } else {
        // a step back: low growth, and now and then a snapped dead trunk
        if (woods && r < 0.09 && DEAD) nd = DEAD;
        else if (r < 0.42 && SMALL && (bio === B.PLAINS || bio === B.MEADOW || bio === B.HILLS || bio === B.FOREST)) nd = SMALL;
        else if (r < 0.6 && BUSH) nd = BUSH;
        else if (woods && r < 0.7 && STUMP) nd = STUMP;
      }
      deco[i] = nd;
      flags[i] &= ~F_BLOCK;
      if (nd && decoKinds[nd - 1].block) flags[i] |= F_BLOCK;
    }
  }
  // cliffs: block steps >=2
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (flags[i] & F_WATER) flags[i] |= F_BLOCK;
  }

}

function drawOverview(C) {
  const { N, S, rnd, height, ground, biome, flags, deco, settlements, entries, foot, decoKinds, coarse, sampleL } = C;
  // ---- 11. overview map image (1 px per tile, RGBA) ----
  progress(0.96, "Drawing the map");
  const overview = new Uint8ClampedArray(N * 4);
  const GC = {
    [G.WATER]: [64, 170, 190], [G.DEEP]: [38, 104, 160], [G.SAND]: [236, 214, 150], [G.GRASS]: [104, 178, 70], [G.MEADOW]: [134, 192, 82],
    [G.FOREST]: [58, 128, 62], [G.DIRT]: [168, 122, 80], [G.PATH]: [214, 186, 130], [G.COBBLE]: [170, 164, 158], [G.PLAZA]: [208, 196, 176],
    [G.FARM]: [130, 92, 58], [G.SNOW]: [236, 242, 250], [G.ICE]: [190, 226, 240], [G.DESERT]: [232, 190, 120], [G.SAVANNA]: [196, 182, 92],
    [G.MUD]: [110, 86, 64], [G.CLAY]: [184, 110, 80], [G.ROCK]: [138, 134, 130], [G.SWAMP]: [92, 120, 70], [G.PLANK]: [160, 112, 70],
    [G.GRAVEL]: [160, 160, 156], [G.WETSAND]: [196, 172, 120], [G.FARMWET]: [100, 70, 50], [G.MOSS]: [90, 140, 70],
  };
  for (let i = 0; i < N; i++) {
    const c = GC[ground[i]] || [255, 0, 255];
    let k = 0.82 + Math.min(height[i], 12) * 0.03;
    // hillshade: compare with north-west neighbour
    const nw = i - W - 1;
    if (nw >= 0) { const dh = height[i] - height[nw]; if (dh > 0) k += 0.12; else if (dh < 0) k -= 0.14; }
    if (deco[i] && decoKinds[deco[i] - 1].tree) k *= 0.78;
    if (flags[i] & F_BUILDING) { overview[i * 4] = 196; overview[i * 4 + 1] = 84; overview[i * 4 + 2] = 70; overview[i * 4 + 3] = 255; continue; }
    overview[i * 4] = Math.min(255, c[0] * k); overview[i * 4 + 1] = Math.min(255, c[1] * k); overview[i * 4 + 2] = Math.min(255, c[2] * k); overview[i * 4 + 3] = 255;
  }

  return overview;
}


// Bounded A* on the tile grid with a binary heap. cost(i,j) returns -1 if blocked.
const DX8 = [1, -1, 0, 0, 1, -1, 1, -1], DY8 = [0, 0, 1, -1, 1, 1, -1, -1];
function makeAStar(W, H) {
  const N = W * H;
  const g = new Float32Array(N), came = new Int32Array(N), stamp = new Uint32Array(N), closed = new Uint32Array(N);
  let cur = 1;
  const heapI = new Int32Array(1 << 20), heapF = new Float32Array(1 << 20);
  return (sx, sy, tx, ty, cost, maxExp, diag) => {
    cur++;
    let n = 0;
    const push = (i, f) => {
      if (n >= heapI.length) return;
      let k = n++;
      while (k > 0) { const p = (k - 1) >> 1; if (heapF[p] <= f) break; heapI[k] = heapI[p]; heapF[k] = heapF[p]; k = p; }
      heapI[k] = i; heapF[k] = f;
    };
    const pop = () => {
      const top = heapI[0]; const li = heapI[--n], lf = heapF[n];
      let k = 0;
      while (true) {
        let c = 2 * k + 1; if (c >= n) break;
        if (c + 1 < n && heapF[c + 1] < heapF[c]) c++;
        if (heapF[c] >= lf) break;
        heapI[k] = heapI[c]; heapF[k] = heapF[c]; k = c;
      }
      heapI[k] = li; heapF[k] = lf;
      return top;
    };
    const s = sy * W + sx, t = ty * W + tx;
    g[s] = 0; stamp[s] = cur; came[s] = -1; push(s, 0);
    let exp = 0;
    while (n > 0) {
      const i = pop();
      if (closed[i] === cur) continue;
      closed[i] = cur;
      if (i === t) {
        const path = [];
        let k = i; while (k !== -1) { path.push(k); k = came[k]; }
        return path.reverse();
      }
      if (++exp > maxExp) return null;
      const x = i % W, y = (i / W) | 0;
      for (let d = 0; d < (diag ? 8 : 4); d++) {
        const ddx = DX8[d], ddy = DY8[d];
        const nx = x + ddx, ny = y + ddy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (closed[j] === cur) continue;
        let c = cost(i, j);
        if (c < 0) continue;
        if (d >= 4) {
          // diagonal: both elbows must be passable dry land so the lane stays walkable 4-way
          const a = y * W + nx, b = ny * W + x;
          const ca = cost(i, a), cb = cost(i, b);
          if (ca < 0 || cb < 0 || ca > 12 || cb > 12 || c > 12) continue;
          c *= 1.414;
        }
        const ng = g[i] + c;
        if (stamp[j] !== cur || ng < g[j]) {
          stamp[j] = cur; g[j] = ng; came[j] = i;
          const ax = Math.abs(nx - tx), ay = Math.abs(ny - ty);
          const h = diag ? Math.max(ax, ay) + 0.414 * Math.min(ax, ay) : ax + ay;
          push(j, ng + h * 1.05);
        }
      }
    }
    return null;
  };
}
