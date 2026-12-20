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
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const nx = (x - cx) / (W / 2), ny = (y - cy) / (H / 2);
      // squircle falloff so the island fills the square, warped edge
      const wx = nx + (fbm(x / 220, y / 220, 3, S + 5) - 0.5) * 0.35;
      const wy = ny + (fbm(x / 220, y / 220, 3, S + 9) - 0.5) * 0.35;
      const d = Math.pow(Math.pow(Math.abs(wx), 3.2) + Math.pow(Math.abs(wy), 3.2), 1 / 3.2);
      const base = fbm(x / 340, y / 340, 5, S);
      const detail = fbm(x / 70, y / 70, 3, S + 77);
      const ridge = ridged(x / 260, y / 260, 4, S + 41);
      let e = base * 0.62 + detail * 0.12 + ridge * ridge * 0.5 - Math.pow(d, 2.6) * 0.95 + 0.12;
      elev[i] = e;
      moist[i] = fbm(x / 260 + 40, y / 260, 4, S + 200) * 0.85 + detail * 0.15;
      // north is cold, south is hot
      temp[i] = 0.04 + y / H * 0.96 + (fbm(x / 300, y / 300, 3, S + 300) - 0.5) * 0.3;
    }
    if ((y & 127) === 0) progress(0.02 + 0.18 * y / H, "Raising the land");
  }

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
      const allowCliff = h >= 7 && hash2(x >> 3, y >> 3, S + 3) > 0.55;
      if (h - mn > (allowCliff ? 3 : 1)) height[i] = mn + (allowCliff ? 3 : 1);
    }
  }
  // beaches: land touching ocean at level 1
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

  // ---- 4. biomes + ground ----
  progress(0.4, "Growing biomes");
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const h = height[i], m = moist[i], t = temp[i], e = elev[i];
    let b, g;
    if (h === 0) {
      b = B.OCEAN; g = e < SEA - 0.06 ? G.DEEP : G.WATER; flags[i] |= F_WATER | F_BLOCK;
    } else if (river[i]) {
      b = B.RIVER; g = G.WATER; flags[i] |= F_WATER | F_BLOCK;
    } else {
      let nearSea = false;
      if (h === 1) {
        for (let k = 1; k <= 3 && !nearSea; k++) {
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
      if (b !== B.SNOW && b !== B.DESERT) {
        const near = river[i - 1] || river[i + 1] || river[i - W] || river[i + W];
        if (near) g = hash2(x, y, S + 11) > 0.5 ? G.CLAY : G.WETSAND;
      }
    }
    biome[i] = b; ground[i] = g;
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
  // camps after villages so villages take the good spots
  plan.sort((a, b) => (a.camp ? 1 : 0) - (b.camp ? 1 : 0));

  const flatScore = (x, y, r) => {
    const h0 = height[y * W + x];
    let bad = 0;
    for (let oy = -r; oy <= r; oy += 2) for (let ox = -r; ox <= r; ox += 2) {
      const xx = x + ox, yy = y + oy;
      if (xx < 2 || yy < 2 || xx >= W - 2 || yy >= H - 2) return 1e9;
      const j = yy * W + xx;
      if (flags[j] & F_WATER) bad += 3;
      bad += Math.abs(height[j] - h0);
      if (flags[j] & F_TOWN) return 1e9;
    }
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

  const MIN_D_V = 62, MIN_D_C = 30;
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
      for (const s of settlements) {
        const dd = Math.hypot(s.x - x, s.y - y);
        if (dd < (p.camp || s.camp ? MIN_D_C : MIN_D_V) + (s.r + R) * 0.4) { ok = false; break; }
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

  // ---- 7. flatten settlements ----
  progress(0.62, "Levelling the village greens");
  for (const s of settlements) {
    const L = Math.max(1, s.level), R = s.r + 1, OUT = 7;
    for (let oy = -R - OUT; oy <= R + OUT; oy++) for (let ox = -R - OUT; ox <= R + OUT; ox++) {
      const xx = s.x + ox, yy = s.y + oy;
      if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
      const i = yy * W + xx;
      const d = Math.sqrt(ox * ox + oy * oy);
      if (d <= R) {
        height[i] = L;
        if (flags[i] & F_WATER) { flags[i] &= ~(F_WATER | F_BLOCK); ground[i] = G.GRASS; biome[i] = B.PLAINS; }
      } else if (d <= R + OUT) {
        const allow = Math.floor((d - R) / 1.6);
        if (!(flags[i] & F_WATER)) height[i] = Math.max(L - allow, Math.min(L + allow, height[i]));
      }
    }
  }

  // ---- 8. roads between settlements (bounded A*) ----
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
  }
  const roadTiles = new Uint8Array(N);
  const astar = makeAStar(W, H);
  let done = 0;
  for (const [a, b2] of edges) {
    const A = settlements[a], Bs = settlements[b2];
    const path = astar(A.x, A.y, Bs.x, Bs.y, (i, j) => {
      // cost to go i->j
      const dh = Math.abs(height[i] - height[j]);
      if (dh > 1) return -1;
      let c = 1 + dh * 4;
      if (flags[j] & F_WATER) {
        if (biome[j] === B.OCEAN && ground[j] === G.DEEP) return -1;
        c += 14; // bridge
      }
      if (roadTiles[j]) c *= 0.35;
      if (ground[j] === G.FOREST) c += 1.5;
      if (biome[j] === B.MOUNTAIN || biome[j] === B.SNOW) c += 1.2;
      return c;
    }, 260000);
    done++;
    if ((done & 7) === 0) progress(0.66 + 0.12 * done / edges.length, "Treading roads");
    if (!path) continue;
    for (const i of path) {
      roadTiles[i] = 1;
      // widen to 2 in non-camp terrain
      const x = i % W;
      if (x + 1 < W && !(flags[i + 1] & F_WATER) && Math.abs(height[i + 1] - height[i]) === 0 && !(A.camp && Bs.camp)) roadTiles[i + 1] = 1;
    }
  }
  for (let i = 0; i < N; i++) if (roadTiles[i]) {
    flags[i] |= F_ROAD | F_NODECO;
    if (flags[i] & F_WATER) { flags[i] = (flags[i] & ~(F_WATER | F_BLOCK)) | F_BRIDGE | F_ROAD | F_NODECO; ground[i] = G.PLANK; }
    else ground[i] = (biome[i] === B.SNOW) ? G.GRAVEL : (biome[i] === B.DESERT || biome[i] === B.BEACH ? G.SAND : G.PATH);
  }

  // ---- 9. lay out each settlement: plaza, streets, lots, houses, stations ----
  progress(0.8, "Building homes and workshops");
  const buildings = [];   // {x,y,w,d,h,wall,roof,door:[x,y],kind}
  const props = [];       // {kind:string, x, y, v(variant seed), s(settlement), e(entry or -1)}
  const npcs = [];        // practitioner + companions
  const occupied = (x, y, w, d) => {
    for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) {
      if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) return true;
      const f = flags[yy * W + xx];
      if (f & (F_BLOCK | F_RESERVED | F_WATER | F_BUILDING)) return true;
    }
    return false;
  };
  const reserve = (x, y, w, d, bit) => {
    for (let yy = y; yy < y + d; yy++) for (let xx = x; xx < x + w; xx++) flags[yy * W + xx] |= bit;
  };
  const paint = (x, y, g) => { if (x >= 0 && y >= 0 && x < W && y < H) { const i = y * W + x; if (!(flags[i] & F_WATER)) { ground[i] = g; flags[i] |= F_NODECO; } } };

  const WALLS = ["plaster", "plaster_warm", "timber", "brick", "stone", "log", "adobe", "boards", "bamboo"];
  const ROOFS = ["red", "teal", "orange", "blue", "slate", "thatch", "shingle", "palm", "snow"];
  const styleFor = (s) => {
    const b = biome[s.y * W + s.x];
    const r = hash2(s.x, s.y, S + 71);
    if (b === B.SNOW || b === B.TUNDRA) return { walls: ["log", "stone", "timber"], roofs: ["snow", "slate"] };
    if (b === B.DESERT || b === B.SAVANNA) return { walls: ["adobe", "plaster_warm"], roofs: ["orange", "thatch", "palm"] };
    if (b === B.BEACH) return { walls: ["plaster", "boards", "bamboo"], roofs: ["teal", "palm", "blue", "red"] };
    if (b === B.JUNGLE || b === B.SWAMP) return { walls: ["bamboo", "boards"], roofs: ["palm", "thatch"] };
    if (b === B.FOREST) return { walls: ["log", "timber", "boards"], roofs: ["shingle", "thatch", "red"] };
    if (b === B.MOUNTAIN || b === B.HILLS) return { walls: ["stone", "timber"], roofs: ["slate", "shingle", "red"] };
    return r < 0.5 ? { walls: ["plaster", "timber", "brick"], roofs: ["red", "teal", "orange"] } : { walls: ["plaster_warm", "brick", "stone"], roofs: ["red", "blue", "orange", "thatch"] };
  };

  for (const s of settlements) {
    const R = s.r, L = height[s.y * W + s.x];
    const st = styleFor(s);
    const pickWall = (k) => st.walls[Math.floor(hash2(s.id, k, S + 5) * st.walls.length)];
    const pickRoof = (k) => st.roofs[Math.floor(hash2(s.id, k, S + 6) * st.roofs.length)];
    s.lots = [];
    if (!s.camp) {
      // plaza
      const pr = 3;
      const bz = biome[s.y * W + s.x];
      const plazaG = bz === B.SNOW || bz === B.TUNDRA ? G.GRAVEL : bz === B.DESERT || bz === B.BEACH || bz === B.SAVANNA ? G.SAND : G.PLAZA;
      for (let oy = -pr; oy <= pr; oy++) for (let ox = -pr; ox <= pr; ox++) if (ox * ox + oy * oy <= pr * pr + 1) paint(s.x + ox, s.y + oy, plazaG);
      // plaza features
      props.push({ kind: "wayshrine", x: s.x, y: s.y - 1, s: s.id, e: -1 });
      reserve(s.x, s.y - 1, 1, 1, F_RESERVED | F_BLOCK);
      props.push({ kind: "notice_board", x: s.x + 2, y: s.y - 2, s: s.id, e: -1 }); reserve(s.x + 2, s.y - 2, 1, 1, F_RESERVED | F_BLOCK);
      props.push({ kind: "street_lamp", x: s.x - 2, y: s.y + 2, s: s.id, e: -1 }); reserve(s.x - 2, s.y + 2, 1, 1, F_RESERVED | F_BLOCK);
      props.push({ kind: "street_lamp", x: s.x + 3, y: s.y + 2, s: s.id, e: -1 }); reserve(s.x + 3, s.y + 2, 1, 1, F_RESERVED | F_BLOCK);
      props.push({ kind: "bench", x: s.x - 3, y: s.y, s: s.id, e: -1, sit: true });
      // the village's colours: banners either side of the square
      const fl = "flag_banner_" + (s.cat % 3);
      for (const [fx2, fy2] of [[s.x - 3, s.y - 3], [s.x + 4, s.y - 1], [s.x - 4, s.y + 3]]) {
        if (!occupied(fx2, fy2, 1, 1)) { props.push({ kind: fl, x: fx2, y: fy2, s: s.id, e: -1 }); reserve(fx2, fy2, 1, 1, F_RESERVED | F_BLOCK); }
      }
      // cross streets
      const streetG = bz === B.DESERT || bz === B.BEACH || bz === B.SAVANNA ? G.SAND : bz === B.SNOW || bz === B.TUNDRA ? G.GRAVEL : G.PATH;
      for (let d = pr + 1; d <= R + 1; d++) {
        paint(s.x + d, s.y, streetG); paint(s.x - d, s.y, streetG); paint(s.x, s.y + d, streetG); paint(s.x, s.y - d, streetG);
        for (const [xx, yy] of [[s.x + d, s.y], [s.x - d, s.y], [s.x, s.y + d], [s.x, s.y - d]]) flags[yy * W + xx] |= F_ROAD | F_RESERVED;
      }
      for (let oy = -pr; oy <= pr; oy++) for (let ox = -pr; ox <= pr; ox++) if (ox * ox + oy * oy <= pr * pr + 1) flags[(s.y + oy) * W + s.x + ox] |= F_RESERVED | F_ROAD;
      // street lamps along streets
      for (let d = 6; d <= R; d += 5) {
        for (const [xx, yy] of [[s.x + d, s.y + 1], [s.x - d, s.y - 1], [s.x + 1, s.y + d], [s.x - 1, s.y - d]]) {
          if (!occupied(xx, yy, 1, 1)) { props.push({ kind: "street_lamp", x: xx, y: yy, s: s.id, e: -1 }); reserve(xx, yy, 1, 1, F_RESERVED | F_BLOCK); }
        }
      }
    } else {
      props.push({ kind: "campfire", x: s.x, y: s.y, s: s.id, e: -1, light: 1 });
      reserve(s.x, s.y, 1, 1, F_RESERVED | F_BLOCK);
      props.push({ kind: "wayshrine", x: s.x + 2, y: s.y - 2, s: s.id, e: -1 });
      reserve(s.x + 2, s.y - 2, 1, 1, F_RESERVED | F_BLOCK);
      props.push({ kind: "tent", x: s.x - 3, y: s.y - 2, s: s.id, e: -1 });
      reserve(s.x - 4, s.y - 3, 3, 2, F_RESERVED | F_BLOCK);
    }

    // lots: spiral of candidate positions around the center
    const lotList = [];
    for (let ring = 0; ring < 8; ring++) {
      const rr = (s.camp ? 3.5 : 6) + ring * (s.camp ? 3 : 4.6);
      if (rr > R + 3) break;
      const count = Math.max(4, Math.floor(rr * 2 * Math.PI / (s.camp ? 4 : 6.2)));
      const off = hash2(s.id, ring, S) * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const a = off + k / count * Math.PI * 2;
        lotList.push([Math.round(s.x + Math.cos(a) * rr), Math.round(s.y + Math.sin(a) * rr * 0.9)]);
      }
    }
    let lotIdx = 0, houseCount = 0;
    let lastHouse = null;
    for (const ei of s.entries) {
      const e = entries[ei];
      const stIdx = e[1];
      const kind = STATIONS[stIdx] || "workbench";
      const [fw, fd] = foot[stIdx] || [2, 1];
      let placed = false;
      for (let tries = 0; tries < lotList.length && !placed; tries++) {
        const [lx, ly] = lotList[(lotIdx + tries) % lotList.length];
        // station occupies fw x fd tiles; worker stands at right side; add margin 1
        const sx = lx - Math.floor(fw / 2), sy = ly - fd + 1;
        if (occupied(sx - 1, sy - 1, fw + 3, fd + 2)) continue;
        // check height uniform
        const hh = height[ly * W + lx];
        let flat = true;
        for (let yy = sy - 1; yy <= sy + fd; yy++) for (let xx = sx - 1; xx <= sx + fw + 1; xx++) if (height[yy * W + xx] !== hh) flat = false;
        if (!flat) continue;
        placed = true;
        lotIdx = (lotIdx + tries + 1) % lotList.length;
        reserve(sx, sy, fw, fd, F_RESERVED | F_BLOCK);
        reserve(sx - 1, sy - 1, fw + 3, fd + 2, F_RESERVED);
        const facingLeft = hash2(lx, ly, S + 9) < 0.5;
        const wx = facingLeft ? sx + fw : sx - 1;   // worker stands beside the station facing it
        const wy = sy + fd - 1;
        props.push({ kind, x: lx, y: ly, s: s.id, e: ei });
        // home: houses shared by up to 3 practitioners
        let home = lastHouse;
        if (!home || home.residents >= (s.camp ? 99 : 3)) {
          home = null;
          if (!s.camp) {
            for (let k = 0; k < 40 && !home; k++) {
              const a = hash2(ei, k, S + 13) * Math.PI * 2, rr = R * (0.55 + 0.5 * hash2(ei, k, S + 14));
              const bw = 3 + Math.floor(hash2(ei, k, S + 15) * 3), bd = 3 + Math.floor(hash2(ei, k, S + 16) * 2);
              const bx = Math.round(s.x + Math.cos(a) * rr) - (bw >> 1), by = Math.round(s.y + Math.sin(a) * rr) - bd;
              if (occupied(bx - 1, by - 1, bw + 2, bd + 3)) continue;
              const hh2 = height[(by + bd) * W + bx];
              let ok = true;
              for (let yy = by - 1; yy <= by + bd + 1 && ok; yy++) for (let xx = bx - 1; xx <= bx + bw; xx++) if (height[yy * W + xx] !== hh2) { ok = false; break; }
              if (!ok) continue;
              const b = { id: buildings.length, x: bx, y: by, w: bw, d: bd, h: 2 + (hash2(bx, by, S) < 0.2 ? 1 : 0), wall: pickWall(buildings.length), roof: pickRoof(buildings.length), door: [bx + (bw >> 1), by + bd], s: s.id, residents: 0 };
              buildings.push(b);
              reserve(bx, by, bw, bd, F_BUILDING | F_BLOCK | F_RESERVED | F_NODECO);
              reserve(bx - 1, by - 1, bw + 2, bd + 2, F_RESERVED | F_NODECO);
              // path from door down one tile
              paint(b.door[0], b.door[1], G.DIRT);
              home = b; houseCount++;
            }
          }
          if (!home) home = { id: -1, door: s.camp ? [s.x - 3, s.y - 1] : [s.x, s.y + 1], residents: 0, virtual: true };
          lastHouse = home;
        }
        home.residents++;
        // ground under the station yard
        for (let yy = sy - 1; yy <= sy + fd; yy++) for (let xx = sx - 1; xx <= sx + fw; xx++) {
          const gi = yy * W + xx;
          if (!(flags[gi] & F_ROAD) && ground[gi] !== G.PLAZA && (kind === "crop_field" || kind === "garden_plot" || kind === "vineyard")) ground[gi] = G.FARM;
          flags[gi] |= F_NODECO;
        }
        npcs.push({ e: ei, s: s.id, home: home.id, hx: home.door[0], hy: home.door[1], wx, wy, face: facingLeft ? -1 : 1, px: lx, py: ly, companion: false });
        const act = ACTS[e[3]];
        if (COMPANION_ACTS.has(act)) {
          // companion stands facing the practitioner on the other side
          const cxp = facingLeft ? wx + 1 : wx - 1;
          const cflags = flags[wy * W + cxp];
          if (!(cflags & (F_BLOCK | F_WATER))) {
            npcs.push({ e: ei, s: s.id, home: home.id, hx: home.door[0], hy: home.door[1], wx: cxp, wy, face: facingLeft ? -1 : 1, px: lx, py: ly, companion: true });
            reserve(cxp, wy, 1, 1, F_RESERVED);
          }
        }
        reserve(wx, wy, 1, 1, F_RESERVED);
      }
      if (!placed) {
        // fall back: worker stands in the plaza with a small market stall
        const a = hash2(ei, 99, S) * Math.PI * 2;
        let wx = Math.round(s.x + Math.cos(a) * 4), wy = Math.round(s.y + Math.sin(a) * 4);
        npcs.push({ e: ei, s: s.id, home: -1, hx: s.x, hy: s.y + 1, wx, wy, face: 1, px: wx + 1, py: wy, companion: false, noStation: true });
      }
    }
    s.houses = houseCount;
    // fences and flowers around houses, decoration
  }

  // ---- 10. decoration: trees, rocks, flowers, grass ----
  progress(0.9, "Planting forests");
  // decoKinds: list of {name, biomes:[...], density, cluster} supplied by main thread
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const f = flags[i];
      if (f & (F_WATER | F_ROAD | F_RESERVED | F_NODECO | F_BUILDING)) continue;
      const b = biome[i];
      const town = f & F_TOWN;
      const r = hash2(x, y, S + 1000);
      const cl = fbm(x / 22, y / 22, 2, S + 500); // clustering
      let chosen = 0, acc = 0;
      for (let k = 0; k < decoKinds.length; k++) {
        const d = decoKinds[k];
        if (!d.density || !d.biomes.includes(b)) continue;
        let p = d.density * (d.cluster ? Math.max(0, cl * 2 - 0.55) * 1.6 : 1);
        if (town) p *= d.tree ? 0.12 : 0.6;
        acc += p;
        if (r < acc) { chosen = k + 1; break; }
      }
      if (!chosen) {
        // second roll for small ground cover
        const r2 = hash2(x, y, S + 2000);
        let acc2 = 0;
        for (let k = 0; k < decoKinds.length; k++) {
          const d = decoKinds[k];
          if (!d.cover || !d.biomes.includes(b)) continue;
          acc2 += d.cover * (town ? 0.4 : 1) * (d.cluster ? Math.max(0, cl * 2 - 0.3) : 1);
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
  // cliffs: block steps >=2
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (flags[i] & F_WATER) flags[i] |= F_BLOCK;
  }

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

  progress(1, "Waking the villagers");
  // strip heavy fields
  for (const s of settlements) delete s.lots;
  return { W, H, height, ground, biome, flags, deco, overview, settlements, buildings, props, npcs, edges, seed };
}

// Bounded A* on the tile grid with a binary heap. cost(i,j) returns -1 if blocked.
function makeAStar(W, H) {
  const N = W * H;
  const g = new Float32Array(N), came = new Int32Array(N), stamp = new Uint32Array(N), closed = new Uint32Array(N);
  let cur = 1;
  const heapI = new Int32Array(1 << 20), heapF = new Float32Array(1 << 20);
  return (sx, sy, tx, ty, cost, maxExp) => {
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
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (closed[j] === cur) continue;
        const c = cost(i, j);
        if (c < 0) continue;
        const ng = g[i] + c;
        if (stamp[j] !== cur || ng < g[j]) {
          stamp[j] = cur; g[j] = ng; came[j] = i;
          const h = Math.abs(nx - tx) + Math.abs(ny - ty);
          push(j, ng + h * 1.05);
        }
      }
    }
    return null;
  };
}
