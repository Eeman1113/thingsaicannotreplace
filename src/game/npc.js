// Villager simulation.
// - Every villager has a home, a workplace, a body clock (lark, owl, child, elder), a personality,
//   a few friends in the village and a memory of you.
// - Their day is a pure function of (person, hour, day, rain): far villagers are placed straight
//   from it (that is what moves on the map), near villagers act it out with a full little brain.
// - Near villagers path-find on roads, cut corners only where it is clear, sidestep each other,
//   claim the spot they stand on so nobody stands inside anybody, face what they work on, chat in
//   small rings facing each other, visit friends at work, gather to watch performers, sit on
//   benches, sweep doorsteps, run for cover in the rain and go home through their own door.
import * as THREE from "three";
import { CATS, STATIONS } from "../defs.js";
import { uniqueName } from "./names.js";
import { LEAN, STRETCH } from "../engine/sprites.js";
import { ambientLine, chatExchange, greetLine, setWorldInfo } from "./dialogue.js";

const ACTIVE_R = 30, DEACTIVE_R = 38, MAX_ACTIVE = 140;
const VIEW_X = 17, VIEW_Z = 12; // beyond this from the player a villager is off camera
const hash = (a, b, s = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// performers draw a crowd; partner acts face their companion; hardy trades work through rain
const PERFORM = new Set(["sing", "play_string", "play_wind", "play_drum", "dance", "juggle"]);
const FACE_PARTNER = new Set(["hug", "dance", "talk", "teach", "care"]);
const NEED_PARTNER = new Set(["hug", "dance", "talk", "care"]);
const FOLLOW_ACTS = new Set(["hug", "dance", "talk"]); // companions who spend their free time with their host
const HARDY = new Set(["land", "water", "guard", "wild", "field", "earth", "fire", "beast", "wood", "body", "spirit"]);

// working hours per category (before personal body-clock shifts)
const SCHEDULE = {
  stage: { start: 15, end: 22.75, lunch: 18.25 },
  play: { start: 9, end: 17, lunch: 12.5 },
  moment: { start: 7.5, end: 20.5, lunch: 13 },
  food: { start: 5.75, end: 18.5, lunch: 14 },
  guard: { start: 6, end: 20, lunch: 12.5 },
  care: { start: 6.5, end: 19.5, lunch: 12.5 },
  land: { start: 5.5, end: 17.5, lunch: 12 },
  water: { start: 5, end: 16, lunch: 11.5 },
  service: { start: 8, end: 20.5, lunch: 15 },
  teach: { start: 8, end: 16, lunch: 12.25 },
  spirit: { start: 6, end: 18, lunch: 12.5 },
  default: { start: 7.5, end: 17.5, lunch: 12.25 },
};

// hats that suit a category (matched against overlay names, first that exists wins)
const CAT_HATS = {
  earth: ["hard_hat", "flat_cap", "bandana"], fire: ["bandana", "flat_cap"], wood: ["flat_cap", "beanie"],
  fiber: ["headscarf", "flower_crown"], food: ["chef_toque", "bandana"], land: ["straw_hat", "wide_brim", "conical_hat"],
  water: ["beanie", "wide_brim", "bandana"], care: ["nurse_cap"], guard: ["hard_hat", "beanie"], wild: ["wide_brim", "beanie"],
  field: ["wide_brim", "sun_visor"], body: ["sun_visor", "bandana"], service: ["flat_cap"], beast: ["straw_hat", "wide_brim"],
  play: ["flower_crown", "beanie"], heritage: ["turban", "kufi", "hijab", "conical_hat", "headscarf"], spirit: ["kufi", "headscarf"],
  art: ["beret"], stage: ["beret", "flower_crown"],
};
// hair: natural ramps for most, greys for elders, bright dyes for a few artists and kids
const NATURAL_HAIR = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], GREY_HAIR = [11, 12, 13], DYED_HAIR = [14, 15, 16, 17];
const KID_STYLES = ["short", "bob", "ponytail", "pigtails", "curly", "afro", "braids", "bun", "wavy"];
const ELDER_STYLES = ["elder", "bun", "short", "bald_beard", "buzz", "sidepart"];

// standing spots around a chat anchor: left, right and one behind facing out toward the camera,
// so a small group reads as a little triangle of faces rather than a stack of heads
const RING = [[-0.68, 0.06], [0.68, 0.06], [0, -0.66]];
const NR = RING.length;
// stage boards height in sprite px; sprites lean back, so "up the sprite" is up and a little north
const STAGE_FLOOR = 17;
const LEAN_C = Math.cos(LEAN), LEAN_S = Math.sin(LEAN);
const KINDS = ["sleep", "gohome", "indoor", "work", "break", "doorstep", "shelter", "social", "sit", "watch", "visit", "wander", "play"];
const K = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const HIDDEN = (k) => k === K.sleep || k === K.indoor;
const HOMEWARD = (k) => k === K.sleep || k === K.gohome || k === K.indoor;

export class NPCSystem {
  constructor(world, entries, assets) {
    this.w = world; this.entries = entries; this.assets = assets;
    this.list = [];
    this.active = [];
    this.pathQueue = [];
    this.byEntry = new Map();
    this.time = 0;
    this.day = 1;
    this.hour = 8;
    this.raining = false;
    this.claims = [];          // {p, x, z}: spots people are standing on or heading to
    this.convos = new Map();   // chat ring id -> conversation state
    this._bucket = new Map();
    this._pa = mkPlan(); this._pb = mkPlan(); this._ap = { x: 0, y: 0, kind: "idle" };
    this.sayGate = 0; this.excGate = 0; this.greetGate = 0; this.playerMovedT = -99;
    this.playerName = "";
    this.buildPeople();
    this.buildPlaces();
    setWorldInfo({ statusOf: (p) => this.statusOf(p), day: () => this.day, playerName: () => this.playerName });
  }

  // ---------------------------------------------------------------------------------------------
  // people
  buildPeople() {
    const W = this.w, A = this.assets;
    const pal = A.palettes || {};
    const skins = pal.skin || [[[60, 40, 30], [120, 80, 60], [170, 120, 90], [210, 160, 120]]];
    const hairs = pal.hair || [[[20, 15, 10], [50, 35, 25], [80, 60, 40], [110, 85, 60]]];
    const cloths = pal.cloth || [[[30, 40, 80], [50, 70, 130], [80, 110, 180], [130, 160, 220]]];
    const ov = A.chars && A.chars.overlay;
    const hairStyles = ov ? Object.keys(ov.hair || {}) : [];
    const hats = ov ? Object.keys(ov.hats || ov.headwear || {}) : [];
    const namesUsed = new Map();
    const hairIdx = (set, r) => { const ok = set.filter((k) => k < hairs.length); return ok.length ? ok[Math.floor(r * ok.length)] : Math.floor(r * hairs.length); };
    const styleFrom = (set, r) => { const ok = set.filter((k) => hairStyles.includes(k)); return ok.length ? ok[Math.floor(r * ok.length)] : (hairStyles.length ? hairStyles[Math.floor(r * hairStyles.length)] : null); };
    W.npcs.forEach((n, i) => {
      const e = this.entries[n.e];
      const r = (k) => hash(i, k, 991);
      const origin = e ? e.origin : "";
      const cat = e ? CATS[e.cat].id : "moment";
      if (!namesUsed.has(n.s)) namesUsed.set(n.s, new Set());
      const act = e ? e.act : "examine";
      const p = {
        i, e: n.e, entry: e, s: n.s, home: n.home, hx: n.hx, hy: n.hy, wx: n.wx, wy: n.wy, face: n.face, px: n.px, py: n.py,
        companion: n.companion, noStation: !!n.noStation, act,
        name: uniqueName(origin, r(1), namesUsed.get(n.s)),
        cat,
        // personality
        soc: 0.25 + r(3) * 0.75,      // sociability
        dil: 0.4 + r(4) * 0.6,        // diligence
        speed: 1.75 + r(5) * 0.5,
        // look
        skin: Math.floor(r(8) * skins.length), hair: 0,
        c1: Math.floor(r(10) * cloths.length), c2: Math.floor(r(11) * cloths.length), c3: Math.floor(r(12) * cloths.length),
        hairStyle: null, hat: null,
        // memory of the player
        mem: { met: false, friend: 0, visits: 0, lastDay: -1, practised: false },
        // live state
        active: false, x: n.wx + 0.5, z: n.wy + 0.6, y: 0, dir: "down", flip: false, mode: "idle", anim: "idle_down", animT: 0,
        path: null, pathI: 0, pathPending: false, goal: null, think: 0, bubble: null, bubbleT: 0, alpha: 1,
        hidden: false, noticed: 0, sayT: 0, say: null, partner: null,
        plan: mkPlan(), planKey: -1, tgt: mkTarget(), friends: [], comp: null, host: null,
        vx: 0, vz: 0, lx: (r(30) - 0.5) * 0.3, lz: (r(31) - 0.5) * 0.2,
      };
      // age: kids play and learn, a few elders rest more and go grey
      const learner = n.companion && act === "teach";
      p.age = cat === "play" || learner ? "kid" : r(20) < 0.13 ? "elder" : "adult";
      if (p.age === "elder") { p.hair = hairIdx(GREY_HAIR, r(9)); p.hairStyle = styleFrom(ELDER_STYLES, r(13)); p.speed = 1.3 + r(5) * 0.3; }
      else if (p.age === "kid") { p.hair = hairIdx(r(21) < 0.1 ? DYED_HAIR : NATURAL_HAIR, r(9)); p.hairStyle = styleFrom(KID_STYLES, r(13)); p.speed = 2.2 + r(5) * 0.4; }
      else {
        const dyed = (cat === "art" || cat === "stage") ? 0.2 : 0.03;
        p.hair = hairIdx(r(21) < dyed ? DYED_HAIR : r(22) < 0.05 ? GREY_HAIR : NATURAL_HAIR, r(9));
        p.hairStyle = hairStyles.length ? hairStyles.filter((s) => s !== "elder" && s !== "pigtails")[Math.floor(r(13) * (hairStyles.length - 2))] || hairStyles[0] : null;
      }
      if (hats.length && r(14) < (CAT_HATS[cat] ? 0.34 : 0.14)) {
        const want = (CAT_HATS[cat] || []).filter((h) => hats.includes(h));
        p.hat = want.length && r(15) < 0.75 ? want[Math.floor(r(16) * want.length)] : hats[Math.floor(r(18) * hats.length)];
        if (p.hat === "hijab" || p.hat === "turban" || p.hat === "kufi") { if (cat !== "heritage" && cat !== "spirit" && r(19) < 0.5) p.hat = null; }
        if (p.age === "kid" && (p.hat === "hard_hat" || p.hat === "chef_toque" || p.hat === "nurse_cap")) p.hat = null;
      }
      if (p.companion) { p.hat = r(17) < 0.2 ? p.hat : null; }
      p.performer = !p.companion && !p.noStation && PERFORM.has(act);
      this.list.push(p);
      if (!p.companion && e) this.byEntry.set(n.e, p);
    });
    // nobody lives in the middle of the square: villagers without a house of their own lodge with a
    // neighbour (same house for a practitioner and their companion)
    const houses = new Map();
    for (const b of W.buildings || []) { if (!houses.has(b.s)) houses.set(b.s, []); houses.get(b.s).push(b); }
    for (const p of this.list) {
      const S = W.settlements[p.s];
      if (p.home >= 0 || !S || S.camp) continue;
      const hs = houses.get(p.s);
      if (!hs || !hs.length) continue;
      const b = hs[Math.floor(hash(p.e, p.s, 57) * hs.length)];
      p.hx = b.door[0]; p.hy = b.door[1]; p.home = b.id;
    }
    // per-settlement roster for neighbour gossip
    this.bySettle = new Map();
    for (const p of this.list) {
      if (!this.bySettle.has(p.s)) this.bySettle.set(p.s, []);
      if (!p.companion) this.bySettle.get(p.s).push(p);
    }
    for (const p of this.list) if (p.companion) { p.host = this.byEntry.get(p.e) || null; if (p.host) p.host.comp = p; }
    // friends: neighbours in the roster ring, symmetric, two to four each
    for (const [, ro] of this.bySettle) {
      const n = ro.length;
      if (n < 2) continue;
      const off = n > 6 ? 3 : 2;
      ro.forEach((p, k) => {
        const fs = new Set([ro[(k + 1) % n], ro[(k - 1 + n) % n]]);
        if (n > 4) { fs.add(ro[(k + off) % n]); fs.add(ro[(k - off + n) % n]); }
        fs.delete(p);
        p.friends = [...fs];
        p.ri = k;
      });
    }
    for (const p of this.list) if (p.companion && p.host) { p.ri = p.host.ri | 0; p.friends = p.host.friends; }
    for (const p of this.list) this.persona(p);
    this.buildPalette(skins, hairs, cloths, pal);
  }

  // body clock and working day
  persona(p) {
    const r = (k) => hash(p.i, k, 4243);
    if (p.companion && p.host) {
      const H = p.host.P || this.persona(p.host);
      p.chrono = p.host.chrono;
      p.P = { wake: H.wake - 0.1, bed: p.age === "kid" ? Math.min(H.bed, 20.8 + r(2) * 0.4) : H.bed + 0.05, ws: H.ws, we: H.we, lunch: H.lunch, sweeper: false };
      return p.P;
    }
    const sc = SCHEDULE[p.cat] || SCHEDULE.default;
    let chrono;
    if (p.age === "kid") chrono = "kid";
    else if (p.age === "elder") chrono = "lark";
    else if (p.performer || p.cat === "stage") chrono = r(1) < 0.75 ? "owl" : "normal";
    else chrono = r(1) < 0.25 ? "lark" : r(1) > 0.75 ? "owl" : "normal";
    p.chrono = chrono;
    const wake = chrono === "kid" ? 7 + r(2) * 0.5 : chrono === "lark" ? 5 + r(2) * 0.6 : chrono === "owl" ? 7.3 + r(2) * 0.7 : 6 + r(2) * 0.8;
    const bed = chrono === "kid" ? 20.4 + r(3) * 0.5 : p.age === "elder" ? 20.5 + r(3) * 0.8 : chrono === "lark" ? 21 + r(3) * 0.5 : chrono === "owl" ? 23.6 + r(3) * 1.2 : 22 + r(3) * 0.8;
    let ws = sc.start + (chrono === "lark" ? -0.4 : chrono === "owl" ? 0.5 : 0) + (r(4) - 0.5) * 0.4;
    let we = sc.end + (chrono === "owl" ? 0.5 : chrono === "lark" ? -0.3 : 0) + (r(5) - 0.5) * 0.5;
    if (p.age === "elder") we -= 1;
    ws = Math.max(ws, wake + 0.6); we = Math.min(we, bed - 1);
    let lunch = sc.lunch + (r(6) - 0.5) * 0.5;
    if (lunch < ws + 1 || lunch + 0.75 > we - 0.5) lunch = -1;
    p.P = { wake, bed, ws, we, lunch, sweeper: r(7) < 0.25 + p.dil * 0.3 };
    return p.P;
  }

  // palette texture: row per character (row 0 = player), 13 parts x 4 shades
  buildPalette(skins, hairs, cloths, pal) {
    const rows = this.list.length + 1;
    const Wt = 52;
    const data = new Uint8Array(Wt * rows * 4);
    const fixed = pal.fixed || {};
    const F = (k, d) => fixed[k] || d;
    const outline = F("0", F("outline", [[30, 22, 30], [30, 22, 30], [40, 30, 40], [50, 38, 50]]));
    const eyes = F("7", F("eyes", [[25, 20, 35], [25, 20, 35], [25, 20, 35], [25, 20, 35]]));
    const wood = F("8", F("wood", [[70, 40, 25], [110, 70, 40], [150, 100, 60], [190, 140, 90]]));
    const metal = F("9", F("metal", [[60, 64, 80], [110, 116, 130], [170, 176, 186], [225, 230, 236]]));
    const accent = F("10", F("accent", [[120, 30, 40], [180, 60, 60], [220, 110, 90], [250, 170, 140]]));
    const white = F("11", F("white", [[190, 190, 200], [225, 225, 230], [245, 245, 248], [255, 255, 255]]));
    const leaf = F("12", [[30, 80, 40], [50, 130, 60], [90, 180, 80], [150, 220, 120]]);
    const shoes = pal.shoes || [[[40, 22, 22], [77, 46, 35], [112, 84, 51], [139, 126, 76]]];
    const put = (row, part, ramp) => {
      for (let s = 0; s < 4; s++) {
        const c = toRGB(ramp[Math.min(s, ramp.length - 1)]);
        const o = (row * Wt + part * 4 + s) * 4;
        data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
      }
    };
    const fill = (row, skin, hair, c1, c2, c3, sh) => {
      put(row, 0, outline); put(row, 1, skin); put(row, 2, hair); put(row, 3, c1); put(row, 4, c2); put(row, 5, sh || shoes[0]);
      put(row, 6, c3); put(row, 7, eyes); put(row, 8, wood); put(row, 9, metal); put(row, 10, accent); put(row, 11, white); put(row, 12, leaf);
    };
    fill(0, skins[Math.min(3, skins.length - 1)], hairs[0], pal.player?.shirt || [[20, 70, 80], [30, 120, 120], [60, 170, 160], [130, 220, 200]], pal.player?.pants || [[20, 24, 50], [35, 45, 90], [60, 75, 130], [100, 115, 170]], pal.player?.extra || [[90, 50, 30], [150, 90, 50], [200, 140, 80], [235, 190, 130]]);
    this.list.forEach((p, k) => fill(k + 1, skins[p.skin], hairs[p.hair], cloths[p.c1], cloths[p.c2], (p.i % 3 === 0) ? cloths[p.c1] : cloths[p.c3], shoes[p.i % shoes.length]));
    const t = new THREE.DataTexture(data, Wt, rows, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    this.palTex = t;
  }

  // ---------------------------------------------------------------------------------------------
  // places: chat rings, benches, shelters, audience spots, streets, per settlement
  buildPlaces() {
    const W = this.w;
    const workSpots = new Map(); // settlement -> [[x,z]]
    for (const p of this.list) { if (!workSpots.has(p.s)) workSpots.set(p.s, []); workSpots.get(p.s).push([p.wx + 0.5, p.wy + 0.6]); }
    const nearWork = (s, x, z, d) => { for (const w of workSpots.get(s) || []) if (Math.abs(w[0] - x) < d && Math.abs(w[1] - z) < d) return true; return false; };
    const doors = new Map();
    for (const b of W.buildings) { if (!doors.has(b.s)) doors.set(b.s, []); doors.get(b.s).push(b.door); }
    // standing just north of a house hides you behind its roof: keep spots in the open
    const seen = (x, y) => !W.isBuilding(x, y + 1) && !W.isBuilding(x, y + 2) && !W.isBuilding(x, y + 3);
    const free = (x, y) => !W.blocked(x, y);
    const flat = (x, y, l) => free(x, y) && W.level(x, y) === l;
    this.si = W.settlements.map((s) => {
      const ro = this.rosterOf(s.id);
      const I = { groups: [], seats: [], shelters: [], streets: [], performers: [], camp: !!s.camp, s, n: ro.length };
      // chat anchors: open tiles with free neighbours, spread out, a few on the plaza and some along streets
      const want = s.camp ? 1 : Math.max(2, Math.min(7, Math.round(ro.length / 7)));
      if (s.camp) {
        I.groups.push({ x: s.x + 0.5, z: s.y + 0.55, ring: 1.0, lamp: true });
      } else {
        const cand = [];
        const R = Math.min(s.r, 22);
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          const x = s.x + dx, y = s.y + dy, d = Math.hypot(dx, dy);
          if (d > R * 0.85 || d < 2) continue;
          const l = W.level(x, y);
          if (!flat(x, y, l) || !flat(x - 1, y, l) || !flat(x + 1, y, l) || !flat(x, y - 1, l) || !flat(x, y + 1, l)) continue;
          if (!seen(x - 1, y - 1) || !seen(x + 1, y - 1)) continue;
          if (nearWork(s.id, x + 0.5, y + 0.55, 2.2)) continue;
          if ((doors.get(s.id) || []).some((dr) => Math.abs(dr[0] - x) < 2 && Math.abs(dr[1] - y) < 2)) continue;
          const road = W.isRoad(x, y);
          // on the street itself people would block it: stand beside it instead
          const besideRoad = !road && (W.isRoad(x + 1, y) || W.isRoad(x - 1, y) || W.isRoad(x, y + 1) || W.isRoad(x, y - 1));
          const sc = (besideRoad ? 2 : road && d < 5 ? 1.2 : 0.6) + hash(x, y, 77) * 1.2 - d / R * 0.6;
          cand.push([sc, x, y, d]);
        }
        cand.sort((a, b) => b[0] - a[0]);
        for (const c of cand) {
          if (I.groups.length >= want) break;
          if (I.groups.some((g) => Math.abs(g.x - (c[1] + 0.5)) < 6 && Math.abs(g.z - (c[2] + 0.55)) < 5)) continue;
          if (c[3] < 5 && I.groups.some((g) => g.lamp)) continue; // one ring on the square is plenty
          I.groups.push({ x: c[1] + 0.5, z: c[2] + 0.55, ring: 0, lamp: c[3] < 5 });
        }
      }
      // benches: two seats each
      for (const pr of W.props) {
        if (pr.s !== s.id || !pr.sit) continue;
        // benches block their own tiles: you walk to the tile in front, then sit back onto the seat
        for (const ox of [-0.5, 0.5]) {
          const x = pr.x + ox, z = pr.y + 0.9, ax = Math.floor(x), ay = pr.y + 1;
          if (free(ax, ay) && W.level(ax, ay) === W.level(ax, pr.y) && seen(ax, pr.y)) I.seats.push({ x, z, ax, ay });
        }
      }
      // shelters: under the eaves either side of every door
      for (const dr of doors.get(s.id) || []) {
        for (const ox of [-1, 1]) {
          const x = dr[0] + ox, y = dr[1];
          if (free(x, y) && W.level(x, y) === W.level(dr[0], dr[1]) && !nearWork(s.id, x + 0.5, y + 0.3, 0.9)) I.shelters.push({ x: x + 0.5 - ox * 0.15, z: y + 0.32 });
        }
      }
      if (s.camp) { I.shelters.push({ x: s.x - 2.5, z: s.y - 0.6 }, { x: s.x - 3.5, z: s.y - 0.6 }); }
      // streets for strolling
      const R2 = Math.min(s.r + 2, 24);
      for (let dy = -R2; dy <= R2; dy++) for (let dx = -R2; dx <= R2; dx++) {
        const x = s.x + dx, y = s.y + dy;
        if (!free(x, y) || (!W.isRoad(x, y) && !s.camp) || hash(x, y, 91) > 0.35 || !seen(x, y)) continue;
        if (!s.camp && dx * dx + dy * dy < 20) continue; // strollers pass through the square, they don't loiter in it
        if (nearWork(s.id, x + 0.5, y + 0.55, 1.2)) continue;
        I.streets.push([x, y]);
      }
      if (!I.streets.length) I.streets.push([s.x, s.y + 1]);
      // performers and the spots in front of them where a crowd can stand
      for (const p of ro) {
        if (!p.performer) continue;
        const spots = [];
        const l = W.level(p.wx, p.wy);
        let cx = p.wx + 0.5 + p.face * 0.6, cz = p.wy + 0.6;
        // a real stage: perform up on the boards, in front of the curtain
        const stInfo = p.entry && STATIONS[p.entry.station] === "stage" ? this.assets.sprite && this.assets.sprite("stage") : null;
        if (stInfo && W.props.some((q) => q.x === p.px && q.y === p.py && q.e === p.e)) {
          const fw = stInfo.foot ? stInfo.foot[0] : 4;
          const sx = fw % 2 === 1 ? p.px + 0.5 : p.px;
          // the boards are STAGE_FLOOR px up the (leaning) sprite: lift by that along the sprite's up axis
          const up = (STAGE_FLOOR / 16) * STRETCH;
          p.stage = { x: sx - p.face * 0.55, z: p.py + 0.85 + 0.07 - up * LEAN_S, y: up * LEAN_C, x0: sx - fw / 2 + 0.3, x1: sx + fw / 2 - 0.3, zf: p.py + 1 };
          cx = sx; cz = p.py + 0.25;
          // a dance partner or duet joins them up there, facing them
          if (p.comp) p.comp.stage = Object.assign({}, p.stage, { x: sx + p.face * 0.55 });
        }
        for (const [ox, oz] of [[0, 1.9], [-0.8, 2.0], [0.8, 2.0], [-1.6, 2.2], [1.6, 2.2], [-0.4, 2.8], [0.4, 2.8], [1.2, 2.9], [-1.2, 2.9]]) {
          const x = cx + ox, z = cz + oz;
          if (!flat(Math.floor(x), Math.floor(z), l) || nearWork(s.id, x, z, 0.7) || !seen(Math.floor(x), Math.floor(z))) continue;
          if (!clearLine(W, x, z, cx, cz + 0.9)) continue; // nothing between them and the show
          spots.push({ x, z });
        }
        if (spots.length >= 2) { p.audience = spots; I.performers.push(p); }
      }
      return I;
    });
    // per person: where a friend stands to visit them at work, and where they step away for a break
    for (const p of this.list) {
      const l = W.level(p.wx, p.wy);
      const below = flat(p.wx, p.wy + 1, l) && !nearWork(p.s, p.wx + 0.5, p.wy + 1.45, 0.5);
      const back = flat(p.wx - p.face, p.wy, l) && !nearWork(p.s, p.wx + 0.5 - p.face, p.wy + 0.6, 0.5);
      p.visitSpot = below ? { x: p.wx + 0.5 - p.face * 0.25, z: p.wy + 1.45 } : back ? { x: p.wx + 0.5 - p.face * 0.95, z: p.wy + 0.6 } : null;
      p.breakSpot = back && !p.comp ? { x: p.wx + 0.5 - p.face * 1.0, z: p.wy + 0.62 } : below ? { x: p.wx + 0.5, z: p.wy + 1.5 } : { x: p.wx + 0.5, z: p.wy + 0.6 };
    }
  }

  // ---------------------------------------------------------------------------------------------
  // the day plan: pure function of (person, hour, day, rain) -> what and where
  isWorking(p, h) {
    const P = p.P, t = h < 4 ? h + 24 : h;
    return t >= P.ws && t < P.we && !(P.lunch > 0 && t >= P.lunch && t < P.lunch + 0.75);
  }

  plan(p, h, raining, out, depth = 0) {
    const P = p.P;
    const t = h < 4 ? h + 24 : h, day = h < 4 ? this.day - 1 : this.day;
    const dj = (hash(p.i, day, 5) - 0.5) * 0.4;
    out.ref = -1; out.slot = 0; out.follow = false;
    if (t < P.wake + dj || t >= P.bed + dj * 0.5) return setP(out, K.sleep, p.hx, p.hy);
    if (t >= P.bed + dj * 0.5 - 0.45) return setP(out, K.gohome, p.hx, p.hy);
    if (p.companion && p.host && depth === 0) return this.companionPlan(p, h, raining, out);
    const S = this.si[p.s];
    const slot = Math.floor(t * 2) + day * 48;
    const ws = P.ws + dj * 0.5, we = P.we + dj * 0.5;
    const working = t >= ws && t < we && !(P.lunch > 0 && t >= P.lunch && t < P.lunch + 0.75);
    if (working) {
      if (raining && (p.noStation || (!HARDY.has(p.cat) && hash(p.i, day, 6) < 0.45)) && S.shelters.length) return this.shelterPlan(p, out, slot);
      // two proper breaks on most days, a little after a third and two thirds of the shift
      const span = we - ws;
      if (span > 3) for (let k = 0; k < 2; k++) {
        const bt = ws + span * (k ? 0.7 : 0.32) + (hash(p.i, day, 7 + k) - 0.5) * 0.6;
        if (t >= bt && t < bt + 0.3 && hash(p.i, day, 9 + k) < 0.45 + (1 - p.dil) * 0.5) return this.breakPlan(p, h, out, depth);
      }
      return setP(out, K.work, p.wx, p.wy);
    }
    // free time
    if (raining) return hash(p.i, slot, 11) < 0.7 || !S.shelters.length ? setP(out, K.indoor, p.hx, p.hy) : this.shelterPlan(p, out, slot);
    if (t < ws && t < P.wake + dj + 0.5 && hash(p.i, day, 12) < 0.65) return setP(out, K.doorstep, p.hx, p.hy);
    if (P.lunch > 0 && t >= P.lunch && t < P.lunch + 0.75) {
      const r = hash(p.i, day, 13);
      if (r < 0.4) return setP(out, K.indoor, p.hx, p.hy);
    }
    if (t >= 21.5 && p.chrono !== "owl") return setP(out, K.indoor, p.hx, p.hy);
    return this.freePlan(p, h, t, slot, out, depth);
  }

  freePlan(p, h, t, slot, out, depth) {
    const S = this.si[p.s];
    const r = hash(p.i, slot, 31), r2 = hash(p.i, slot, 32);
    const late = t >= 20.5;
    // candidates
    let perf = null;
    if (t >= 16 && S.performers.length) {
      // the crowd goes to whoever is playing now (the village agrees which, each half hour)
      const n = S.performers.length, k0 = Math.floor(hash(p.s, slot, 33) * n);
      for (let k = 0; k < n && !perf; k++) { const c = S.performers[(k0 + k) % n]; if (c !== p && c !== p.host && this.isWorking(c, h)) perf = c; }
    }
    let fr = null;
    if (depth === 0 && p.friends.length) { const c = p.friends[Math.floor(r2 * p.friends.length)]; if (c.visitSpot && this.isWorking(c, h) && Math.abs(c.wx - p.wx) + Math.abs(c.wy - p.wy) < 30) fr = c; }
    const wSocial = S.groups.length ? 0.35 + p.soc * 0.6 + (late ? 0.3 : 0) : 0;
    const wSit = S.seats.length ? (p.age === "elder" ? 1.3 : 0.2) : 0;
    const wWatch = perf ? 1.1 : 0;
    const wVisit = fr ? 0.45 : 0;
    const wWander = late ? 0.1 : 0.35;
    const wHome = 0.1 + (1 - p.soc) * 0.35 + (late ? 0.35 : 0);
    const wPlay = p.age === "kid" && !late ? 1.6 : 0;
    let x = r * (wSocial + wSit + wWatch + wVisit + wWander + wHome + wPlay);
    if ((x -= wPlay) < 0) {
      // all the village's kids pick the same patch of grass, away from the square if there is one
      const open = S.open || (S.open = S.groups.filter((q) => !q.lamp).length ? S.groups.filter((q) => !q.lamp) : S.groups);
      const g = open[Math.floor(hash(p.s, slot, 34) * open.length)] || S.groups[0]; out.ref = S.groups.indexOf(g); return setP(out, K.play, Math.floor(g ? g.x : p.hx), Math.floor(g ? g.z : p.hy + 1)); }
    if ((x -= wWatch) < 0) { out.ref = perf.i; out.slot = Math.floor(r2 * perf.audience.length); return setP(out, K.watch, Math.floor(perf.audience[out.slot].x), Math.floor(perf.audience[out.slot].z)); }
    if ((x -= wSocial) < 0) {
      // friends meet: neighbours in the roster share a circle, and a circle picks one spot per half hour
      const live = Math.max(1, Math.min(S.groups.length, Math.ceil(S.n / 7)));
      out.ref = Math.floor(hash(p.s * 131 + Math.floor(p.ri / 4), slot, 35) * live); out.slot = Math.floor(r2 * NR);
      const g = S.groups[out.ref];
      return setP(out, K.social, Math.floor(g.x + RING[out.slot][0] * (g.ring ? 1.6 : 1)), Math.floor(g.z + RING[out.slot][1] * (g.ring ? 1.6 : 1)));
    }
    if ((x -= wSit) < 0) { out.ref = Math.floor(r2 * S.seats.length); const s = S.seats[out.ref]; return setP(out, K.sit, Math.floor(s.x), Math.floor(s.z)); }
    if ((x -= wVisit) < 0) { out.ref = fr.i; return setP(out, K.visit, Math.floor(fr.visitSpot.x), Math.floor(fr.visitSpot.z)); }
    if ((x -= wWander) < 0) { out.ref = Math.floor(r2 * S.streets.length); const st = S.streets[out.ref]; return setP(out, K.wander, st[0], st[1]); }
    return setP(out, K.indoor, p.hx, p.hy);
  }

  breakPlan(p, h, out, depth) {
    const fr = p.friends.length ? p.friends[p.i % p.friends.length] : null;
    if (depth === 0 && fr && fr.visitSpot && this.isWorking(fr, h) && Math.abs(fr.wx - p.wx) + Math.abs(fr.wy - p.wy) < 14) { out.ref = fr.i; return setP(out, K.visit, Math.floor(fr.visitSpot.x), Math.floor(fr.visitSpot.z)); }
    const S = this.si[p.s];
    for (let k = 0; k < S.seats.length; k++) { const s = S.seats[k]; if (Math.abs(s.x - p.wx) + Math.abs(s.z - p.wy) < 9) { out.ref = k; return setP(out, K.sit, Math.floor(s.x), Math.floor(s.z)); } }
    return setP(out, K.break, Math.floor(p.breakSpot.x), Math.floor(p.breakSpot.z));
  }

  shelterPlan(p, out, slot) {
    const S = this.si[p.s];
    // the shelter nearest home or work, whichever they are closer to by habit
    let best = 0, bd = 1e9;
    const ox = hash(p.i, 3, 41) < 0.5 ? p.hx : p.wx, oy = hash(p.i, 3, 41) < 0.5 ? p.hy : p.wy;
    for (let k = 0; k < S.shelters.length; k++) { const s = S.shelters[k], d = Math.abs(s.x - ox) + Math.abs(s.z - oy); if (d < bd) { bd = d; best = k; } }
    out.ref = best;
    return setP(out, K.shelter, Math.floor(S.shelters[best].x), Math.floor(S.shelters[best].z));
  }

  // companions keep their host's day: same hours, and in free time they go wherever the host goes
  companionPlan(p, h, raining, out) {
    const host = p.host;
    this.plan(host, h, raining, out, 1);
    if (out.kind === K.work || out.kind === K.break) return setP(out, K.work, p.wx, p.wy);
    if (HOMEWARD(out.kind)) { out.x = p.hx; out.y = p.hy; return out; }
    // students, patients and helpers have their own evenings; only partners go everywhere together
    if (!FOLLOW_ACTS.has(p.act)) {
      const t = h < 4 ? h + 24 : h, day = h < 4 ? this.day - 1 : this.day;
      return this.freePlan(p, h, t, Math.floor(t * 2) + day * 48, out, 1);
    }
    out.follow = true;
    out.x += 1;
    return out;
  }

  // cheap position for far villagers & the map: blends between planned spots over 20 game-minutes
  approxPos(p, h, raining) {
    const o = this._ap;
    const hq = Math.floor(h * 120);
    if (p._apT === hq && p._apR === raining && p._apD === this.day) { o.x = p._apx; o.y = p._apy; o.kind = p._apk; return o; }
    const a = this.plan(p, h, raining, this._pa);
    const b = this.plan(p, h >= 0.33 ? h - 0.33 : h + 23.67, raining, this._pb);
    let x, y, kind;
    if (a.x === b.x && a.y === b.y) { x = a.x + 0.5; y = a.y + 0.5; kind = HIDDEN(a.kind) ? "sleep" : KINDS[a.kind]; }
    else {
      // when did the switch happen inside the window? (coarse, two probes)
      const ax = a.x, ay = a.y, bx = b.x, by = b.y, ak = a.kind;
      let lo = h - 0.33, hi = h;
      for (let k = 0; k < 2; k++) { const mid = (lo + hi) / 2; const c = this.plan(p, mid < 0 ? mid + 24 : mid, raining, this._pb); if (c.x === ax && c.y === ay) hi = mid; else lo = mid; }
      const d = Math.abs(ax - bx) + Math.abs(ay - by);
      const u = Math.min(1, ((h - hi) * 35 * p.speed) / Math.max(1, d)); // walk at their own pace (1 game hour = 35 s)
      x = bx + (ax - bx) * u + 0.5; y = by + (ay - by) * u + 0.5;
      kind = u < 1 ? "walk" : HIDDEN(ak) ? "sleep" : KINDS[ak];
    }
    p._apT = hq; p._apR = raining; p._apD = this.day; p._apx = x; p._apy = y; p._apk = kind;
    o.x = x; o.y = y; o.kind = kind;
    return o;
  }

  // where someone is right now, in words (for gossip)
  statusOf(p) {
    const pl = this.plan(p, this.hour, this.raining, this._pb);
    const st = p.entry ? (p.entry.station !== undefined ? stName(p.entry.station) : "workshop") : "workshop";
    switch (pl.kind) {
      case K.sleep: return "fast asleep by now, I should think";
      case K.indoor: case K.gohome: return "at home just now";
      case K.work: case K.break: return `at the ${st} right now`;
      case K.social: return "down chatting by the square";
      case K.sit: return "resting on the bench by the square";
      case K.watch: return "watching the music, last I saw";
      case K.shelter: return "hiding from the rain somewhere";
      default: return "wandering about the village";
    }
  }

  // ---------------------------------------------------------------------------------------------
  // main update
  update(dt, player, clock, weather, particles) {
    this.time += dt;
    const h = clock.hour;
    this.hour = h; this.day = clock.day || 1; this.raining = !!weather.raining;
    this.particles = particles;
    if (player.moving) this.playerMovedT = this.time;
    this.player = player;
    // (de)activation every ~0.5s
    this.actT = (this.actT || 0) - dt;
    if (this.actT <= 0) { this.actT = 0.5; this.refreshActive(player, h, this.raining); }
    // path requests: budget
    const t0 = performance.now();
    let budget = 6;
    while (budget-- > 0 && this.pathQueue.length && performance.now() - t0 < 1.2) {
      const p = this.pathQueue.shift();
      p.pathPending = false;
      if (!p.active || !p.goal) continue;
      p.path = findPath(this.w, Math.floor(p.x), Math.floor(p.z), p.goal.x, p.goal.y);
      p.pathI = 0;
    }
    for (const p of this.active) this.brain(p, dt, player);
    this.separate(dt, player);
    this.socialT = (this.socialT || 0) - dt;
    if (this.socialT <= 0) { this.socialT = 0.5; this.converseTick(0.5); }
  }

  refreshActive(player, h, raining) {
    const px = player.x, pz = player.z;
    for (let k = this.active.length - 1; k >= 0; k--) {
      const p = this.active[k];
      if (Math.abs(p.x - px) > DEACTIVE_R || Math.abs(p.z - pz) > DEACTIVE_R) {
        p.active = false; p.path = null; p.pathPending = false; p.partner = null; p.say = null; p.bubble = null;
        this.release(p);
        this.active.splice(k, 1);
      }
    }
    if (this.active.length >= MAX_ACTIVE) return;
    let budget = 10; // spread a crowd waking up over a few ticks (they are far off camera anyway)
    for (const s of this.w.settlements) {
      if (Math.abs(s.x - px) > ACTIVE_R + s.r || Math.abs(s.y - pz) > ACTIVE_R + s.r) continue;
      const roster = this.rosterOf(s.id);
      // hosts before companions so companions can find their host's spot
      for (let pass = 0; pass < 2; pass++) for (const p of roster) {
        if (p.active || (pass === 0) === !!p.companion) continue;
        const a = this.approxPos(p, h, raining);
        if (Math.abs(a.x - px) > ACTIVE_R || Math.abs(a.y - pz) > ACTIVE_R) continue;
        this.activate(p, a.x, a.y, a.kind);
        if (this.active.length >= MAX_ACTIVE) return;
        if (--budget <= 0) { this.actT = 0.15; return; }
      }
    }
  }
  rosterOf(sid) {
    if (!this._roster) {
      this._roster = new Map();
      for (const p of this.list) { if (!this._roster.has(p.s)) this._roster.set(p.s, []); this._roster.get(p.s).push(p); }
    }
    return this._roster.get(sid) || [];
  }

  activate(p, ax, az, akind) {
    p.active = true;
    p.path = null; p.goal = null; p.partner = null; p.stuckN = 0; p.pathPending = false;
    p.think = 0.3 + Math.random() * 0.6; p.say = null; p.sayT = 0; p.bubble = null; p.noticed = 0;
    p.talkT = 0; p.glanceT = 0; p.lookT = 0; p.microT = 0; p.breakT = 4 + Math.random() * 10;
    this.plan(p, this.hour, this.raining, p.plan);
    p.planKey = planKey(p.plan);
    if (HIDDEN(p.plan.kind)) {
      p.mode = "home"; p.hidden = true; p.alpha = 0;
      p.x = p.hx + 0.5; p.z = p.hy + 0.55; p.y = this.w.surface(p.hx, p.hy);
      this.active.push(p);
      return;
    }
    p.hidden = false; p.alpha = 1;
    this.resolve(p);
    if (akind !== "walk") {
      p.x = p.tgt.x; p.z = p.tgt.z;
      p.y = this.w.surface(Math.floor(p.x), Math.floor(p.z));
      this.arrive(p);
    } else {
      const fix = this.freeNear(Math.floor(ax), Math.floor(az));
      p.x = fix ? fix[0] + 0.5 : ax; p.z = fix ? fix[1] + 0.55 : az;
      p.y = this.w.surface(Math.floor(p.x), Math.floor(p.z));
      this.go(p);
    }
    this.active.push(p);
  }

  freeNear(x, y) {
    const W = this.w;
    for (let r = 0; r < 5; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (!W.blocked(x + dx, y + dy)) return [x + dx, y + dy];
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------
  // spots: claim a place to stand so two people never pick the same one
  claimFree(p, x, z, rad = 0.5, onProp = false) {
    for (const c of this.claims) if (c.p !== p && Math.abs(c.x - x) < rad && Math.abs(c.z - z) < rad * 0.8) return false;
    const W = this.w;
    if (!onProp && W.blocked(Math.floor(x), Math.floor(z))) return false;
    return true;
  }
  claim(p, x, z) { this.release(p); const c = p._claim || (p._claim = { p, x, z }); c.x = x; c.z = z; this.claims.push(c); }
  release(p) { if (p._claim) { const k = this.claims.indexOf(p._claim); if (k >= 0) { this.claims[k] = this.claims[this.claims.length - 1]; this.claims.pop(); } } }

  // plan -> concrete target spot, facing and mode on arrival
  resolve(p) {
    const pl = p.plan, T = p.tgt, S = this.si[p.s], W = this.w;
    T.kind = pl.kind; T.mode = "stand"; T.ptx = -1; T.fx = NaN; T.fz = NaN; T.dir = "down"; T.flip = false; T.act = null; T.gid = -1; T.ok = true;
    this.release(p);
    const set = (x, z) => { T.x = x; T.z = z; };
    const tryClaim = (x, z) => { if (this.claimFree(p, x, z)) { set(x, z); this.claim(p, x, z); return true; } return false; };
    switch (pl.kind) {
      case K.sleep: case K.gohome: case K.indoor:
        set(p.hx + 0.5, p.hy + 0.55); T.mode = "enter"; break;
      case K.work:
        if (p.stage) { set(p.stage.x, p.stage.z); T.ptx = p.wx; T.pty = p.wy; } // walk to the steps, then up
        else set(p.wx + 0.5, p.wy + 0.6);
        T.mode = "work"; this.claim(p, T.x, T.z); break;
      case K.break: {
        const b = p.breakSpot;
        if (!tryClaim(b.x, b.z)) tryClaim(p.wx + 0.5, p.wy + 0.6) || set(p.wx + 0.5, p.wy + 0.6);
        T.fx = p.wx + 0.5 + p.face * 2; T.fz = p.wy + 2.5; // looking out over the village
        break;
      }
      case K.doorstep: {
        const ok = tryClaim(p.hx + 0.5, p.hy + 0.72) || tryClaim(p.hx - 0.3, p.hy + 0.9) || tryClaim(p.hx + 1.3, p.hy + 0.9) || tryClaim(p.hx + 0.5, p.hy + 1.6);
        if (!ok) set(p.hx + 0.5, p.hy + 1.6);
        T.dir = "down";
        if (p.P.sweeper && !p.companion && p.age !== "kid") { T.act = "sweep"; T.dir = "side"; T.flip = hash(p.i, this.day, 3) < 0.5; }
        break;
      }
      case K.shelter: {
        let ok = false;
        for (let k = 0; k < S.shelters.length && !ok; k++) { const s = S.shelters[(pl.ref + k) % S.shelters.length]; ok = tryClaim(s.x, s.z); }
        if (!ok) { T.kind = K.indoor; set(p.hx + 0.5, p.hy + 0.55); T.mode = "enter"; }
        T.dir = "down";
        break;
      }
      case K.sit: {
        let ok = false;
        for (let k = 0; k < S.seats.length && !ok; k++) { const s = S.seats[(pl.ref + k) % S.seats.length]; if (this.claimFree(p, s.x, s.z, 0.6, true)) { set(s.x, s.z); this.claim(p, s.x, s.z); T.ptx = s.ax; T.pty = s.ay; ok = true; } }
        if (ok) { T.mode = "sit"; break; }
        // bench full: stand and chat instead
        pl.kind = K.social; pl.ref = p.i % Math.max(1, S.groups.length); pl.slot = p.i % NR;
        return this.resolve(p);
      }
      case K.watch: {
        const perf = this.list[pl.ref];
        let ok = false;
        for (let k = 0; k < perf.audience.length && !ok; k++) { const s = perf.audience[(pl.slot + k) % perf.audience.length]; ok = tryClaim(s.x, s.z); }
        if (!ok) { pl.kind = K.wander; return this.resolve(p); }
        T.fx = perf.stage ? perf.stage.x : perf.wx + 0.5; T.fz = perf.stage ? perf.stage.z : perf.wy + 0.6; T.gid = 200000 + perf.i;
        break;
      }
      case K.visit: {
        const fr = this.list[pl.ref];
        const v = fr.visitSpot;
        if (!v || !tryClaim(v.x, v.z)) { pl.kind = K.wander; return this.resolve(p); }
        T.fx = fr.wx + 0.5; T.fz = fr.wy + 0.6; T.gid = 100000 + fr.i;
        break;
      }
      case K.social: {
        let ok = false;
        const G = S.groups.length;
        for (let gk = 0; gk < G && !ok; gk++) {
          const gi = (pl.ref + gk) % G, g = S.groups[gi], sc = g.ring ? 1.6 : 1;
          for (let k = 0; k < NR && !ok; k++) {
            const o = RING[(pl.slot + k) % NR];
            const x = g.x + o[0] * sc, z = g.z + o[1] * sc;
            if (W.level(Math.floor(x), Math.floor(z)) !== W.level(Math.floor(g.x), Math.floor(g.z))) continue;
            if (tryClaim(x, z)) { ok = true; T.fx = g.x; T.fz = g.z; T.gid = p.s * 16 + gi; }
          }
        }
        if (!ok) { pl.kind = K.wander; return this.resolve(p); }
        break;
      }
      case K.play: {
        const g = S.groups[pl.ref] || S.groups[0];
        set(g ? g.x : p.hx + 0.5, g ? g.z : p.hy + 1.5); T.mode = "play";
        break;
      }
      case K.wander: default: {
        T.kind = K.wander;
        const n = S.streets.length;
        let ok = false;
        const base = (pl.ref >= 0 ? pl.ref : p.i) + (p.strollN || 0) * 7;
        for (let k = 0; k < 6 && !ok; k++) { const st = S.streets[(base + k * 13) % n]; ok = tryClaim(st[0] + 0.5 + p.lx, st[1] + 0.55 + p.lz); }
        if (!ok) set(p.x, p.z);
        T.dir = Math.random() < 0.5 ? "down" : "side"; T.flip = Math.random() < 0.5;
        p.strollT = 5 + Math.random() * 9;
      }
    }
    // companions stand beside their host
    if (pl.follow && p.host && p.host.active && !p.host.hidden && p.host.tgt.kind === T.kind && (T.kind === K.wander || T.kind === K.shelter || T.kind === K.doorstep)) {
      const H = p.host.tgt;
      for (const ox of [0.75, -0.75, 0]) {
        const z = H.z + (ox === 0 ? 0.7 : 0.05);
        if (tryClaim(H.x + ox, z)) { T.fx = H.x; T.fz = H.z; T.mode = T.mode === "sit" ? "stand" : T.mode; break; }
      }
    }
    if (T.ptx >= 0 && (T.mode === "sit" || T.mode === "work")) { T.tx = T.ptx; T.ty = T.pty; } else { T.tx = Math.floor(T.x); T.ty = Math.floor(T.z); }
  }

  // start moving toward the current target
  go(p) {
    const T = p.tgt;
    if (Math.abs(p.x - T.x) < 0.08 && Math.abs(p.z - T.z) < 0.08) { this.arrive(p); return; }
    p.mode = "walk"; p.stuckN = 0; p.ranSaid = false;
    p.ckx = p.x; p.ckz = p.z; p.progT = 0;
    if (Math.floor(p.x) === T.tx && Math.floor(p.z) === T.ty) { p.path = [[T.tx, T.ty]]; p.pathI = 0; p.goal = null; return; }
    p.path = null;
    p.goal = { x: T.tx, y: T.ty };
    if (!p.pathPending) { p.pathPending = true; this.pathQueue.push(p); }
  }

  arrive(p) {
    const T = p.tgt;
    p.path = null; p.vx = p.vz = 0; p.stuckN = 0;
    switch (T.mode) {
      case "enter": p.mode = "enter"; p.dir = "up"; p.flip = false; if (this.raining && Math.random() < 0.3) this.speak(p, "run"); else if (this.hour >= 20 && Math.random() < 0.3) this.speak(p, "night"); break;
      case "work": p.mode = "work"; p.x = T.x; p.z = T.z; p.breakT = 3 + Math.random() * 8; p.microT = 0; break;
      case "sit": p.mode = "sit"; p.x = T.x; p.z = T.z; p.dir = "down"; p.flip = false; break;
      case "play": p.mode = "play"; p.playT = 0; p.playGoal = null; break;
      default:
        p.mode = "stand"; p.idleT = 2 + Math.random() * 4;
        if (T.kind === K.doorstep && this.hour < 10 && Math.random() < 0.35) this.speak(p, "morning");
        if (T.kind === K.shelter && this.raining && Math.random() < 0.4) this.speak(p, "shelter");
    }
  }

  // ---------------------------------------------------------------------------------------------
  // per-frame brain
  brain(p, dt, player) {
    if (p.bubbleT > 0) { p.bubbleT -= dt; if (p.bubbleT <= 0) p.bubble = null; }
    if (p.sayT > 0) { p.sayT -= dt; if (p.sayT <= 0) p.say = null; }
    if (p.talkT > 0) p.talkT -= dt;
    if (p.mode === "chat_player") {
      // keep sitting if they were on the bench; otherwise turn to you
      if (p.chatPrev === "sit") p.anim = this.has("sit_down") ? "sit_down" : "idle_down";
      else { this.faceToward(p, player.x, player.z); p.anim = this.animName("idle", p.dir); }
      p.animT += dt;
      return;
    }
    p.chatPrev = p.mode;
    if (p.mode === "talk") p.mode = "stand"; // legacy mode from older saves/callers

    // notice the player (only once they have really walked up, not on the title camera)
    const dxp = player.x - p.x, dzp = player.z - p.z, dp = dxp * dxp + dzp * dzp;
    if (p.noticed > 0) p.noticed -= dt;
    else if (dp < 4.4 && !p.hidden && this.time - this.playerMovedT < 4 && p.mode !== "enter" && p.mode !== "exit") {
      p.noticed = 30;
      if (!p.mem.met && !p.companion) { if (this.time > this.excGate && p.mode !== "work") { p.bubble = "exclamation"; p.bubbleT = 1.4; this.excGate = this.time + 1.6; } }
      else if (p.mem.met && p.mem.friend >= 2 && p.greetDay !== this.day && this.time > this.greetGate) {
        p.greetDay = this.day; this.greetGate = this.time + 3;
        p.say = greetLine(p, { hour: this.hour }); p.sayT = 2.8; p.bubble = "heart"; p.bubbleT = 1.4;
      }
      if (p.mode === "stand") { p.lookT = 2.4; p.lookP = true; }
      else if (p.mode === "work" && p.mem.met) { p.glanceT = 1.4; p.glanceX = player.x; p.glanceZ = player.z; }
    }

    p.think -= dt;
    if (p.think <= 0) { p.think = 0.7 + Math.random() * 0.9; this.decide(p); }

    let walkRate = 1;
    switch (p.mode) {
      case "walk": walkRate = this.walk(p, dt, player); break;
      case "work": this.work(p, dt); break;
      case "stand": this.stand(p, dt, player); break;
      case "sit": p.anim = this.has("sit_down") ? "sit_down" : "idle_down"; p.dir = "down"; p.flip = false; this.chatter(p, dt, "sit", 0.012); break;
      case "play": walkRate = this.play(p, dt); break;
      case "enter":
        p.alpha -= dt * 2.6; p.anim = this.animName("walk", "up"); p.dir = "up"; p.flip = false;
        p.z -= dt * 0.7;
        if (p.alpha <= 0) { p.alpha = 0; p.hidden = true; p.mode = "home"; p.z = p.hy + 0.55; p.x = p.hx + 0.5; this.release(p); }
        break;
      case "home": p.hidden = true; p.alpha = 0; break;
      case "exit":
        p.alpha += dt * 2.6; p.anim = this.animName("walk", "down"); p.dir = "down"; p.flip = false;
        p.z += dt * 0.7;
        if (p.alpha >= 1) { p.alpha = 1; p.mode = "idle"; p.planKey = -1; p.think = 0.8; this.decide(p); }
        break;
      default: // idle fallback (lost, or a caller set it)
        p.anim = this.animName("idle", p.dir);
        if (p.holdT > 0) p.holdT -= dt; else if (p.mode === "idle") { p.planKey = -1; p.think = Math.min(p.think, 0.2); }
    }
    // personal space: standing villagers step back if you walk into them, and drift back after
    if (!p.hidden && (p.mode === "stand" || p.mode === "idle") && dp < 0.36 && dp > 1e-6) {
      const d = Math.sqrt(dp), push = (0.62 - d) * Math.min(1, dt * 8);
      const nx = p.x - (dxp / d) * push, nz = p.z - (dzp / d) * push;
      if (!this.w.blocked(Math.floor(nx), Math.floor(nz))) { p.x = nx; p.z = nz; }
    }
    if (p.mode !== "home") {
      let gy = this.w.surface(Math.floor(p.x), Math.floor(p.z));
      const st = p.stage;
      if (st && p.x > st.x0 && p.x < st.x1 && p.z < st.zf) { gy = this.w.surface(p.wx, p.wy) + st.y; } // on the boards
      p.y += (gy - p.y) * Math.min(1, dt * 12);
    }
    p.animT += dt * walkRate;
  }

  // re-plan; if the plan changed, pick a new target and set off
  decide(p) {
    if (p.mode === "enter" || p.mode === "exit" || p.mode === "chat_player") return;
    const pl = this.plan(p, this.hour, this.raining, p.plan);
    const key = planKey(pl);
    if (p.mode === "home") {
      if (HIDDEN(pl.kind) || pl.kind === K.gohome) { p.planKey = key; return; }
      // leave the house through the door
      p.planKey = key;
      this.resolve(p);
      p.hidden = false; p.mode = "exit"; p.x = p.hx + 0.5; p.z = p.hy + 0.2; p.y = this.w.surface(p.hx, p.hy); p.alpha = 0;
      return;
    }
    if (key === p.planKey && p.mode !== "idle") return;
    // a companion whose host has not yet reached the spot waits for them
    p.planKey = key;
    if (p.mode === "talk") p.mode = "stand";
    this.resolve(p);
    this.go(p);
  }

  // ---------------------------------------------------------------------------------------------
  // walking along a path, cutting clear corners, with a watchdog for getting stuck
  walk(p, dt, player) {
    const T = p.tgt;
    if (p.pathPending) { p.anim = this.animName("idle", p.dir); return 1; }
    if (!p.path) { this.stuck(p, player); return 1; }
    const n = p.path.length;
    const last = p.pathI >= n - 1;
    let wx, wz;
    if (last) { wx = T.x; wz = T.z; }
    else {
      // string pulling: head for a later waypoint when the straight line there is clear
      p.skipT = (p.skipT || 0) - dt;
      if (p.skipT <= 0 && p.pathI + 1 < n) {
        p.skipT = 0.12;
        const q = p.path[p.pathI + 1];
        const qx = p.pathI + 1 === n - 1 ? T.x : q[0] + 0.5 + p.lx, qz = p.pathI + 1 === n - 1 ? T.z : q[1] + 0.55 + p.lz;
        if (clearLine(this.w, p.x, p.z, qx, qz)) p.pathI++;
      }
      if (p.pathI >= n - 1) { wx = T.x; wz = T.z; }
      else { const c = p.path[p.pathI]; wx = c[0] + 0.5 + p.lx; wz = c[1] + 0.55 + p.lz; }
    }
    const ddx = wx - p.x, ddz = wz - p.z, d = Math.hypot(ddx, ddz);
    const hurry = this.raining && (HOMEWARD(T.kind) || T.kind === K.shelter);
    const sp = p.speed * (hurry ? 1.7 : 1);
    const step = sp * dt;
    if (d <= step || d < 1e-4) {
      p.x = wx; p.z = wz;
      if (p.pathI >= n - 1) { this.arrive(p); return 1; }
      p.pathI++;
    } else {
      p.vx = ddx / d; p.vz = ddz / d;
      p.x += p.vx * step; p.z += p.vz * step;
      this.setDir(p, ddx, ddz, true);
    }
    p.anim = this.animName(hurry && this.has("run_down") ? "run" : "walk", p.dir);
    if (hurry && !p.ranSaid && Math.random() < dt * 0.15) { p.ranSaid = true; this.speak(p, "run"); }
    // watchdog
    p.progT = (p.progT || 0) + dt;
    if (p.progT > 1.4) {
      const moved = Math.abs(p.x - p.ckx) + Math.abs(p.z - p.ckz);
      p.progT = 0; p.ckx = p.x; p.ckz = p.z;
      if (moved < 0.35) this.stuck(p, player);
    }
    return hurry ? 1 : Math.min(1.15, Math.max(0.75, sp / 2.2));
  }

  stuck(p, player) {
    p.stuckN = (p.stuckN || 0) + 1;
    const T = p.tgt;
    const off = Math.abs(p.x - player.x) > VIEW_X || Math.abs(p.z - player.z) > VIEW_Z;
    const tOff = Math.abs(T.x - player.x) > VIEW_X || Math.abs(T.z - player.z) > VIEW_Z;
    if (off && tOff) { p.x = T.x; p.z = T.z; p.y = this.w.surface(Math.floor(p.x), Math.floor(p.z)); this.arrive(p); return; }
    if (p.stuckN >= 3) {
      // give up for now: stand where we are a moment, then think again
      this.release(p);
      p.mode = "idle"; p.path = null; p.holdT = 3 + Math.random() * 3; p.planKey = -1; p.think = p.holdT;
      return;
    }
    p.path = null;
    p.goal = { x: T.tx, y: T.ty };
    if (!p.pathPending) { p.pathPending = true; this.pathQueue.push(p); }
  }

  // sidestep: walkers keep to their right around each other, around people standing, and around you
  separate(dt, player) {
    const A = this.active, W = this.w;
    for (const a of A) {
      if ((a.mode !== "walk" && a.mode !== "play") || a.hidden || a.pathPending) continue;
      let ox = 0, oz = 0;
      const consider = (bx, bz, moving) => {
        const dx = a.x - bx, dz = a.z - bz;
        if (dx > 0.62 || dx < -0.62 || dz > 0.5 || dz < -0.5) return;
        const d = Math.hypot(dx, dz * 1.25) || 1e-3;
        if (d >= 0.6) return;
        const s = (0.6 - d) / 0.6;
        ox += (dx / d) * s; oz += (dz / d) * s;
        // keep right of whoever is ahead
        if (a.vx * -dx + a.vz * -dz > 0) { ox += -a.vz * s * (moving ? 0.9 : 1.2); oz += a.vx * s * (moving ? 0.9 : 1.2); }
      };
      for (const b of A) { if (b === a || b.hidden || b.alpha < 0.3) continue; consider(b.x, b.z, b.mode === "walk"); }
      consider(player.x, player.z, !!player.moving);
      if (ox === 0 && oz === 0) continue;
      const k = Math.min(0.08, dt * 2.4);
      const nx = a.x + ox * k, nz = a.z + oz * k;
      if (!W.blocked(Math.floor(nx), Math.floor(nz)) && W.level(Math.floor(nx), Math.floor(nz)) === W.level(Math.floor(a.x), Math.floor(a.z))) { a.x = nx; a.z = nz; }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // at the station
  work(p, dt) {
    const act = p.act;
    const P = this.particles;
    if (p.tgt.mode !== "work") {
      // set to work somewhere else by a caller (showing you the craft): carry on a moment, then resume the day
      p.practT = (p.practT || 0) + dt;
      if (p.practT > 4.6) { p.practT = 0; p.mode = "idle"; p.planKey = -1; p.think = 0; }
    }
    if (p.companion) return this.companionWork(p, dt);
    let flip = p.face < 0;
    // partner acts face their companion when the companion is there
    const c = p.comp;
    const cHere = c && c.active && !c.hidden && c.mode === "work" && Math.abs(c.x - p.x) < 1.8 && Math.abs(c.z - p.z) < 1;
    if (FACE_PARTNER.has(act) && cHere) flip = c.x < p.x;
    p.dir = "side";
    if (p.glanceT > 0) {
      p.glanceT -= dt;
      this.faceToward(p, p.glanceX, p.glanceZ);
      p.anim = this.animName("idle", p.dir);
      return;
    }
    if (NEED_PARTNER.has(act) && !cHere) { p.flip = flip; p.anim = this.animName("idle", "side"); this.lookAround(p, dt); return; }
    if (p.microT > 0) {
      p.microT -= dt;
      switch (p.micro) {
        case 0: p.dir = "down"; p.flip = false; p.anim = this.animName("idle", "down"); break;
        case 1: p.flip = !flip; p.anim = this.animName("idle", "side"); break;
        case 2: p.flip = flip; p.anim = this.actAnim("examine"); break;
        case 3: p.dir = "up"; p.flip = false; p.anim = this.animName("idle", "up"); break;
        default: p.dir = "down"; p.flip = false; p.anim = this.animName("idle", "down");
      }
      return;
    }
    p.breakT -= dt;
    if (p.breakT < 0) {
      p.breakT = 7 + Math.random() * 16 * p.dil;
      p.microT = 1.4 + Math.random() * 2.2;
      const r = Math.random();
      p.micro = r < 0.32 ? 0 : r < 0.5 ? 1 : r < 0.72 && act !== "examine" && !PERFORM.has(act) ? 2 : r < 0.84 ? 3 : 4;
      if (p.performer && (p.audienceN || 0) >= 2 && Math.random() < 0.5) { p.micro = 0; this.speak(p, "bow"); }
      else if (p.micro === 4 || Math.random() < 0.12) this.speak(p, "work");
      return;
    }
    if (p.stage && p.tgt.mode === "work" && !(FACE_PARTNER.has(act) && cHere)) {
      p.turnT = (p.turnT ?? 5 + Math.random() * 5) - dt;
      if (p.turnT < 0) { p.turnT = 5 + Math.random() * 6; p.stageFlip = !p.stageFlip; }
      flip = !!p.stageFlip;
    }
    p.flip = flip;
    p.anim = this.actAnim(act);
    if (P) {
      if (PERFORM.has(act) && act !== "dance" && act !== "juggle") {
        p.noteT = (p.noteT || 0) - dt;
        if (p.noteT < 0) { p.noteT = 0.5 + Math.random() * 0.6; P.emit("notes", p.x, p.y + 1.4, p.z); }
      }
      if (act === "hug" || act === "care") {
        p.heartT = (p.heartT || 0) - dt;
        if (p.heartT < 0) { p.heartT = 2.5 + Math.random() * 3; P.emit("hearts", p.x + (p.flip ? -0.3 : 0.3), p.y + 1.5, p.z); }
      }
      if (act === "dig") {
        p.dustT = (p.dustT || 0) - dt;
        if (p.dustT < 0) { p.dustT = 0.8 + Math.random(); P.emit("dust", p.x + (p.flip ? -0.5 : 0.5), p.y + 0.1, p.z); }
      }
    }
  }

  companionWork(p, dt) {
    const H = p.host;
    const here = H && H.active && !H.hidden && H.mode === "work" && Math.abs(H.x - p.x) < 1.8 && Math.abs(H.z - p.z) < 1;
    p.dir = "side";
    if (p.glanceT > 0) { p.glanceT -= dt; this.faceToward(p, p.glanceX, p.glanceZ); p.anim = this.animName("idle", p.dir); return; }
    if (!here) { p.flip = p.face < 0; p.anim = this.animName("idle", "side"); this.lookAround(p, dt); return; }
    if (p.act === "tend_animal") { p.flip = p.face < 0; p.anim = this.actAnim("tend_animal"); return; }
    p.flip = H.x < p.x;
    // mirror the host: when they pause, so do you
    if (H.microT > 0 || H.glanceT > 0) { p.anim = this.animName("idle", "side"); return; }
    const ca = companionAct(p.act);
    p.anim = ca === "idle" ? this.animName("idle", "side") : this.actAnim(ca);
  }

  // standing somewhere: chatting, watching, sheltering, strolling
  stand(p, dt, player) {
    const T = p.tgt;
    // drift back onto the spot if nudged (by you, or by arriving at an angle)
    const ex = T.x - p.x, ez = T.z - p.z;
    const pd = (player.x - T.x) ** 2 + (player.z - T.z) ** 2;
    if ((Math.abs(ex) > 0.04 || Math.abs(ez) > 0.04) && pd > 0.5) { const k = Math.min(1, dt * 2.5); p.x += ex * k; p.z += ez * k; }
    if (p.lookT > 0) {
      p.lookT -= dt;
      if (p.lookP) this.faceToward(p, player.x, player.z); else this.setDir(p, p.lookDX, p.lookDZ);
      if (p.lookT <= 0) p.lookP = false;
    } else if (!isNaN(T.fx)) this.faceToward(p, T.fx, T.fz);
    else { p.dir = T.dir; p.flip = T.dir === "side" ? T.flip : false; }
    // what the body does
    if (p.talkT > 0 && p.dir === "side") p.anim = this.actAnim("talk");
    else if (T.act && p.lookT <= 0) { p.dir = "side"; p.flip = T.flip; p.anim = this.actAnim(T.act); }
    else p.anim = this.animName("idle", p.dir);
    // alone at a chat spot, sheltering, strolling: glance around now and then
    const alone = T.gid < 0 || !(p.convoN > 1);
    if (alone && T.kind !== K.watch) this.lookAround(p, dt);
    // nobody came to my spot: drift over to a group that is already talking, or go for a stroll
    if (T.kind === K.social) {
      p.lonelyT = alone ? (p.lonelyT || 0) + dt : 0;
      if (p.lonelyT > 6) { p.lonelyT = -4; this.regroup(p); }
    }
    if (T.kind === K.watch) this.chatter(p, dt, "watch", 0.01);
    if (T.kind === K.shelter) this.chatter(p, dt, "shelter", 0.006);
    if (T.kind === K.wander) {
      p.strollT -= dt;
      if (p.strollT <= 0) { p.strollN = (p.strollN || 0) + 1; this.resolve(p); this.go(p); }
    }
  }

  regroup(p) {
    const S = this.si[p.s], T = p.tgt, W = this.w;
    let best = -1, bd = 14 * 14;
    for (const [gid, arr] of this._bucket) {
      if (gid >= 100000 || gid === T.gid || !arr.length || ((gid / 16) | 0) !== p.s || arr.length >= NR) continue;
      const g = S.groups[gid % 16];
      const d = (g.x - p.x) ** 2 + (g.z - p.z) ** 2;
      if (d < bd) { bd = d; best = gid; }
    }
    if (best >= 0) {
      const g = S.groups[best % 16], sc = g.ring ? 1.6 : 1;
      for (let k = 0; k < NR; k++) {
        const x = g.x + RING[k][0] * sc, z = g.z + RING[k][1] * sc;
        if (W.level(Math.floor(x), Math.floor(z)) !== W.level(Math.floor(g.x), Math.floor(g.z))) continue;
        if (this.claimFree(p, x, z)) { this.claim(p, x, z); T.x = x; T.z = z; T.fx = g.x; T.fz = g.z; T.gid = best; T.tx = Math.floor(x); T.ty = Math.floor(z); this.go(p); return; }
      }
    }
    if (Math.random() < 0.5) { p.plan.kind = K.wander; p.plan.ref = -1; this.resolve(p); this.go(p); }
  }

  lookAround(p, dt) {
    p.idleT = (p.idleT ?? 3) - dt;
    if (p.idleT > 0) return;
    p.idleT = 2.5 + Math.random() * 5;
    if (p.mode === "work") { if (Math.random() < 0.5) { p.glanceT = 1 + Math.random(); p.glanceX = p.x + (Math.random() - 0.5) * 4; p.glanceZ = p.z + 0.5 + Math.random() * 2; } return; }
    p.lookT = 1.2 + Math.random() * 1.6; p.lookP = false;
    const a = Math.random() * Math.PI * 2;
    p.lookDX = Math.cos(a); p.lookDZ = Math.sin(a) * 0.8 + 0.25;
  }

  // kids at play: dart about in a little area, pause, dart again
  play(p, dt) {
    const T = p.tgt, W = this.w;
    p.playT -= dt;
    if (!p.playGoal || p.playT <= 0) {
      p.playT = 0.9 + Math.random() * 1.6;
      p.pause = Math.random() < 0.3 ? 0.5 + Math.random() * 0.9 : 0;
      for (let k = 0; k < 5; k++) {
        const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 2.2;
        const gx = T.x + Math.cos(a) * r, gz = T.z + Math.sin(a) * r * 0.8;
        if (clearLine(W, p.x, p.z, gx, gz)) { p.playGoal = p.playGoal || [0, 0]; p.playGoal[0] = gx; p.playGoal[1] = gz; break; }
      }
      if (Math.random() < 0.1) this.speak(p, "play");
    }
    if (p.pause > 0 || !p.playGoal) { p.pause -= dt; p.anim = this.animName("idle", p.dir); return 1; }
    const dx = p.playGoal[0] - p.x, dz = p.playGoal[1] - p.z, d = Math.hypot(dx, dz);
    if (d < 0.08) { p.pause = 0.3 + Math.random() * 0.6; return 1; }
    const st = Math.min(d, 3.1 * dt);
    const nx = p.x + dx / d * st, nz = p.z + dz / d * st;
    if (W.blocked(Math.floor(nx), Math.floor(nz))) { p.playGoal = null; return 1; }
    p.x = nx; p.z = nz; p.vx = dx / d; p.vz = dz / d;
    this.setDir(p, dx, dz, true);
    p.anim = this.animName(this.has("run_down") ? "run" : "walk", p.dir);
    return 1;
  }

  // ---------------------------------------------------------------------------------------------
  // conversations: rings of friends take turns; visitors chat with whoever they came to see;
  // a performer knows how big their crowd is
  converseTick(dt) {
    const B = this._bucket;
    for (const [, v] of B) v.length = 0;
    for (const p of this.active) {
      p.convoN = 0;
      if (p.hidden || p.mode !== "stand" || p.tgt.gid < 0) continue;
      if (Math.abs(p.x - p.tgt.x) > 0.3 || Math.abs(p.z - p.tgt.z) > 0.3) continue;
      let arr = B.get(p.tgt.gid);
      if (!arr) { arr = []; B.set(p.tgt.gid, arr); }
      arr.push(p);
    }
    for (const [gid, arr] of B) {
      if (gid >= 200000) { const perf = this.list[gid - 200000]; perf.audienceN = arr.length; continue; }
      const visit = gid >= 100000;
      const members = arr;
      if (visit) { const fr = this.list[gid - 100000]; if (fr.active && fr.mode === "work" && !fr.hidden) members.push(fr); }
      for (const m of members) m.convoN = members.length;
      if (members.length < 2) { this.convos.delete(gid); continue; }
      let c = this.convos.get(gid);
      if (!c) { c = { t: 0.5 + Math.random() * 2, q: [], qt: 0, turn: 0 }; this.convos.set(gid, c); }
      // queued replies
      if (c.q.length) {
        c.qt -= dt;
        if (c.qt <= 0) {
          const [who, text] = c.q.shift();
          if (members.includes(who)) this.utter(who, text, members);
          c.qt = 2.7;
        }
        continue;
      }
      c.t -= dt;
      if (c.t > 0) continue;
      c.t = 6 + Math.random() * 7;
      const a = members[c.turn++ % members.length];
      let b = members[(c.turn + Math.floor(Math.random() * (members.length - 1))) % members.length];
      if (b === a) b = members[(members.indexOf(a) + 1) % members.length];
      if (Math.abs(a.x - this.player.x) > VIEW_X || Math.abs(a.z - this.player.z) > VIEW_Z) continue; // nobody to hear it
      const lines = chatExchange(a, b, { hour: this.hour, raining: this.raining, visit, villageName: this.w.settlements[a.s].name }, Math.random());
      this.utter(a, lines[0], members);
      for (let k = 1; k < lines.length; k++) c.q.push([k % 2 ? b : a, lines[k]]);
      c.qt = 2.7;
    }
  }
  utter(p, text, members) {
    p.say = text; p.sayT = 2.6; p.talkT = 2.4;
    if (p.mode === "work") { const o = members.find((m) => m !== p); if (o) { p.glanceT = 2.6; p.glanceX = o.x; p.glanceZ = o.z; } }
    for (const m of members) if (m !== p && m.mode === "stand" && m.lookT <= 0) m.idleT = Math.max(m.idleT || 0, 3);
  }

  chatter(p, dt, kind, rate) { if (Math.random() < dt * rate * 10) this.speak(p, kind); }

  speak(p, kind) {
    if (p.sayT > 0 || this.time < this.sayGate) return;
    if (this.player && (Math.abs(p.x - this.player.x) > VIEW_X || Math.abs(p.z - this.player.z) > VIEW_Z)) return;
    this.sayGate = this.time + 1.1;
    let perf = null;
    if (kind === "watch" && p.tgt.gid >= 200000) perf = this.list[p.tgt.gid - 200000];
    p.say = ambientLine(p, p.entry, { hour: this.hour, raining: this.raining, kind, performer: perf, friend: p.friends[0] }, Math.random());
    p.sayT = 3.2;
  }

  faceToward(p, x, z) { this.setDir(p, x - p.x, z - p.z); }
  // pick the facing; while walking, keep the old facing on near-diagonals so it never flickers
  setDir(p, dx, dz, moving) {
    const ax = Math.abs(dx), az = Math.abs(dz);
    if (ax < 1e-4 && az < 1e-4) return;
    if (moving) {
      if (p.dir === "side" && ax > az * 0.7) { p.flip = dx < 0; return; }
      if (p.dir !== "side" && az > ax * 0.7) { p.dir = dz > 0 ? "down" : "up"; p.flip = false; return; }
    }
    if (ax > az * 1.1) { p.dir = "side"; p.flip = dx < 0; }
    else { p.dir = dz > 0 ? "down" : "up"; p.flip = false; }
  }

  // --- animation name resolution against the chars atlas ---
  has(n) { return !!(this.assets.chars && this.assets.chars.json.anims[n]); }
  animName(kind, dir) { const n = kind + "_" + dir; return this.has(n) ? n : (this.has(kind + "_down") ? kind + "_down" : "idle_down"); }
  actAnim(act) {
    if (this.has(act)) return act;
    if (this.has("act_" + act)) return "act_" + act;
    return this.animName("idle", "side");
  }

  // the villager you are facing (used by the player's interaction)
  nearestTo(x, z, maxD) {
    let best = null, bd = maxD * maxD;
    for (const p of this.active) {
      if (p.hidden || p.alpha < 0.5 || p.mode === "enter") continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
}

// ---------------------------------------------------------------------------------------------
function mkPlan() { return { kind: 0, x: 0, y: 0, ref: -1, slot: 0, follow: false }; }
function mkTarget() { return { kind: 0, mode: "stand", x: 0, z: 0, tx: 0, ty: 0, ptx: -1, pty: 0, fx: NaN, fz: NaN, dir: "down", flip: false, act: null, gid: -1, ok: true }; }
function setP(o, kind, x, y) { o.kind = kind; o.x = x; o.y = y; return o; }
function planKey(pl) { return ((pl.kind * 2048 + (pl.x & 2047)) * 2048 + (pl.y & 2047)) * 64 + ((pl.ref + 1) & 63) * 4 + (pl.slot & 3); }
function stName(i) { return (typeof i === "string" ? i : STATIONS[i] || "workshop").replace(/_/g, " "); }

function companionAct(act) {
  if (act === "teach") return "read";
  if (act === "care") return "idle";
  return act; // hug, dance, talk, tend_animal mirror each other
}

function toRGB(c) {
  if (Array.isArray(c)) return c;
  if (typeof c === "string") { const n = parseInt(c.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  if (typeof c === "number") return [c & 255, (c >> 8) & 255, (c >> 16) & 255];
  return [255, 0, 255];
}

// is the straight walk from (x0,z0) to (x1,z1) free of walls, water, props and ledges?
// samples a thin capsule so corners are not shaved through
function clearLine(W, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  const l0 = W.level(Math.floor(x0), Math.floor(z0));
  const n = Math.max(1, Math.ceil(len / 0.25));
  const px = len > 0 ? (-dz / len) * 0.22 : 0, pz = len > 0 ? (dx / len) * 0.22 : 0;
  for (let k = 1; k <= n; k++) {
    const x = x0 + (dx * k) / n, z = z0 + (dz * k) / n;
    for (let s = -1; s <= 1; s++) {
      const tx = Math.floor(x + px * s), tz = Math.floor(z + pz * s);
      if (W.blocked(tx, tz) || W.level(tx, tz) !== l0) return false;
    }
  }
  return true;
}

// ---------- local A* on the tile grid (bounded window, 4-neighbour, height-step aware) ----------
const WIN = 128;
const gScore = new Float32Array(WIN * WIN), came = new Int32Array(WIN * WIN), seen = new Uint32Array(WIN * WIN), shut = new Uint32Array(WIN * WIN);
const hI = new Int32Array(WIN * WIN * 4), hF = new Float32Array(WIN * WIN * 4);
let stampA = 1;
export function findPath(W, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [[tx, ty]];
  const ox = Math.min(sx, tx) - 24, oy = Math.min(sy, ty) - 24;
  if (Math.max(sx, tx) - ox >= WIN || Math.max(sy, ty) - oy >= WIN) return null;
  stampA++;
  let n = 0;
  const push = (i, f) => { let k = n++; while (k > 0) { const q = (k - 1) >> 1; if (hF[q] <= f) break; hI[k] = hI[q]; hF[k] = hF[q]; k = q; } hI[k] = i; hF[k] = f; };
  const pop = () => { const top = hI[0]; const li = hI[--n], lf = hF[n]; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hF[c + 1] < hF[c]) c++; if (hF[c] >= lf) break; hI[k] = hI[c]; hF[k] = hF[c]; k = c; } hI[k] = li; hF[k] = lf; return top; };
  const L = (x, y) => (y - oy) * WIN + (x - ox);
  const s = L(sx, sy), t = L(tx, ty);
  gScore[s] = 0; seen[s] = stampA; came[s] = -1; push(s, 0);
  let exp = 0;
  while (n) {
    const i = pop();
    if (shut[i] === stampA) continue;
    shut[i] = stampA;
    if (i === t) {
      const out = [];
      let k = i; while (k !== -1) { out.push([(k % WIN) + ox, ((k / WIN) | 0) + oy]); k = came[k]; }
      out.reverse(); out.shift();
      return out;
    }
    if (++exp > 6000) return null;
    const x = (i % WIN) + ox, y = ((i / WIN) | 0) + oy;
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
      if (nx < ox || ny < oy || nx >= ox + WIN || ny >= oy + WIN) continue;
      const j = L(nx, ny);
      if (shut[j] === stampA) continue;
      if (!W.canStep(x, y, nx, ny)) continue;
      const cost = 1 + (W.isRoad(nx, ny) ? 0 : 0.4);
      const ng = gScore[i] + cost;
      if (seen[j] !== stampA || ng < gScore[j]) {
        seen[j] = stampA; gScore[j] = ng; came[j] = i;
        push(j, ng + (Math.abs(nx - tx) + Math.abs(ny - ty)) * 1.1);
      }
    }
  }
  return null;
}
