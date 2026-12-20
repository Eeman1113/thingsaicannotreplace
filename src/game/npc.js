// Villager simulation.
// - Every villager has a home, a workplace, a personality, needs and a memory of you.
// - Far villagers are simulated cheaply from their schedule (that's what moves on the map).
// - Near villagers get a full brain: they path-find, work with their hands, take breaks,
//   chat with each other, sit, go home at night, shelter from rain and notice you.
import * as THREE from "three";
import { CATS, ACTS, STATIONS, F_BLOCK, F_WATER } from "../defs.js";
import { nameFor } from "./names.js";
import { ambientLine } from "./dialogue.js";

const ACTIVE_R = 30, DEACTIVE_R = 38, MAX_ACTIVE = 140;
const hash = (a, b, s = 0) => {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// categories with unusual hours
const SCHEDULE = {
  stage: { start: 14, end: 22.5, lunch: 17.5 },
  play: { start: 8.5, end: 18, lunch: 12.5 },
  moment: { start: 7.5, end: 21.5, lunch: 13 },
  food: { start: 5.5, end: 19, lunch: 14 },
  guard: { start: 6, end: 20, lunch: 12.5 },
  care: { start: 6.5, end: 20, lunch: 12.5 },
  land: { start: 5.5, end: 18, lunch: 12 },
  water: { start: 5, end: 16.5, lunch: 11.5 },
  service: { start: 8, end: 21, lunch: 15 },
  default: { start: 7.5, end: 17.5, lunch: 12.25 },
};

// hats that suit a category (matched against overlay names, first that exists wins)
const CAT_HATS = {
  earth: ["hard_hat", "flat_cap", "bandana"], fire: ["bandana", "flat_cap"], wood: ["flat_cap", "beanie"],
  fiber: ["headscarf", "flower_crown"], food: ["chef_toque", "bandana"], land: ["straw_hat", "wide_brim", "conical_hat"],
  water: ["beanie", "wide_brim", "bandana"], care: ["nurse_cap"], guard: ["hard_hat", "beanie"], wild: ["wide_brim", "beanie"],
  field: ["wide_brim", "sun_visor"], body: ["sun_visor", "bandana"], service: ["flat_cap"], beast: ["straw_hat", "wide_brim"],
  play: ["flower_crown", "beanie"], heritage: ["turban", "kufi", "hijab", "conical_hat", "headscarf"], spirit: ["kufi", "headscarf"],
};

export class NPCSystem {
  constructor(world, entries, assets) {
    this.w = world; this.entries = entries; this.assets = assets;
    this.list = [];
    this.active = [];
    this.pathQueue = [];
    this.byEntry = new Map();
    this.time = 0;
    this.settleNames = [];
    this.buildPeople();
  }

  buildPeople() {
    const W = this.w, A = this.assets;
    const pal = A.palettes || {};
    const skins = pal.skin || [[[60, 40, 30], [120, 80, 60], [170, 120, 90], [210, 160, 120]]];
    const hairs = pal.hair || [[[20, 15, 10], [50, 35, 25], [80, 60, 40], [110, 85, 60]]];
    const cloths = pal.cloth || [[[30, 40, 80], [50, 70, 130], [80, 110, 180], [130, 160, 220]]];
    const ov = A.chars && A.chars.overlay;
    const hairStyles = ov ? Object.keys(ov.hair || {}) : [];
    const hats = ov ? Object.keys(ov.hats || ov.headwear || {}) : [];
    W.npcs.forEach((n, i) => {
      const e = this.entries[n.e];
      const r = (k) => hash(i, k, 991);
      const origin = e ? e.origin : "";
      const cat = e ? CATS[e.cat].id : "moment";
      const p = {
        i, e: n.e, entry: e, s: n.s, home: n.home, hx: n.hx, hy: n.hy, wx: n.wx, wy: n.wy, face: n.face, px: n.px, py: n.py,
        companion: n.companion, noStation: !!n.noStation,
        name: nameFor(origin, r(1)),
        cat,
        // personality
        off: (r(2) - 0.5) * 1.6,     // chronotype: hours earlier / later
        soc: 0.25 + r(3) * 0.75,      // sociability
        dil: 0.4 + r(4) * 0.6,        // diligence
        speed: 1.7 + r(5) * 0.7,
        // needs 0..1 (1 = satisfied)
        energy: 0.7 + r(6) * 0.3, social: 0.4 + r(7) * 0.6,
        // look
        skin: Math.floor(r(8) * skins.length), hair: Math.floor(r(9) * hairs.length),
        c1: Math.floor(r(10) * cloths.length), c2: Math.floor(r(11) * cloths.length), c3: Math.floor(r(12) * cloths.length),
        hairStyle: hairStyles.length ? hairStyles[Math.floor(r(13) * hairStyles.length)] : null,
        hat: null,
        // memory of the player
        mem: { met: false, friend: 0, visits: 0, lastDay: -1, practised: false },
        // live state
        active: false, x: 0, z: 0, y: 0, dir: "down", flip: false, mode: "idle", anim: "idle_down", animT: 0,
        path: null, pathI: 0, target: null, goal: null, think: 0, bubble: null, bubbleT: 0, alpha: 1, partner: null,
        hidden: false, noticed: 0, sayT: 0, say: null,
      };
      if (hats.length && r(14) < (CAT_HATS[cat] ? 0.34 : 0.14)) {
        const want = (CAT_HATS[cat] || []).filter((h) => hats.includes(h));
        p.hat = want.length && r(15) < 0.75 ? want[Math.floor(r(16) * want.length)] : hats[Math.floor(r(18) * hats.length)];
        if (p.hat === "hijab" || p.hat === "turban" || p.hat === "kufi") { if (cat !== "heritage" && cat !== "spirit" && r(19) < 0.5) p.hat = null; }
      }
      if (p.companion) { p.hat = r(17) < 0.2 ? p.hat : null; }
      this.list.push(p);
      if (!p.companion && e) this.byEntry.set(n.e, p);
    });
    // per-settlement roster for neighbour gossip
    this.bySettle = new Map();
    for (const p of this.list) {
      if (!this.bySettle.has(p.s)) this.bySettle.set(p.s, []);
      if (!p.companion) this.bySettle.get(p.s).push(p);
    }
    for (const p of this.list) if (p.companion) p.host = this.byEntry.get(p.e) || null;
    this.buildPalette(skins, hairs, cloths, pal);
  }

  // palette texture: row per character (row 0 = player), 12 parts x 4 shades
  buildPalette(skins, hairs, cloths, pal) {
    const rows = this.list.length + 1;
    const Wt = 52; // 13 parts x 4 shades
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
    // player: warm skin, dark hair, teal shirt, navy trousers, tan accents
    const teal = cloths.find((c) => true) || cloths[0];
    fill(0, skins[Math.min(3, skins.length - 1)], hairs[0], pal.player?.shirt || [[20, 70, 80], [30, 120, 120], [60, 170, 160], [130, 220, 200]], pal.player?.pants || [[20, 24, 50], [35, 45, 90], [60, 75, 130], [100, 115, 170]], pal.player?.extra || [[90, 50, 30], [150, 90, 50], [200, 140, 80], [235, 190, 130]]);
    this.list.forEach((p, k) => fill(k + 1, skins[p.skin], hairs[p.hair], cloths[p.c1], cloths[p.c2], (p.i % 3 === 0) ? cloths[p.c1] : cloths[p.c3], shoes[p.i % shoes.length]));
    const t = new THREE.DataTexture(data, Wt, rows, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    this.palTex = t;
  }

  // ---------- schedule ----------
  sched(p) { return SCHEDULE[p.cat] || SCHEDULE.default; }

  // what should this villager be doing at hour h? returns {kind, x, y}
  plan(p, h, raining) {
    const sc = this.sched(p);
    const o = p.off;
    const wake = 6 + o, sleep = 22 + o * 0.8;
    const S = this.w.settlements[p.s];
    if (h < wake || h >= sleep) return { kind: "sleep", x: p.hx, y: p.hy };
    if (h >= sleep - 0.6) return { kind: "gohome", x: p.hx, y: p.hy };
    const start = sc.start + o * 0.5, end = sc.end + o * 0.4;
    const lunch = sc.lunch;
    if (raining && !p.noStation && p.cat !== "guard" && hash(p.i, Math.floor(h), 77) < 0.5 && !(h >= start && h < end)) return { kind: "gohome", x: p.hx, y: p.hy };
    if (h >= start && h < end && !(h >= lunch && h < lunch + 0.75)) return { kind: "work", x: p.wx, y: p.wy };
    // free time: social at the square, sit on a bench, or wander
    const slot = Math.floor(h * 2);
    const r = hash(p.i, slot, 31);
    if (S && r < 0.45 + p.soc * 0.4) {
      const a = hash(p.i, slot, 32) * Math.PI * 2, d = (S.camp ? 2 : 3.5) + hash(p.i, slot, 33) * (S.camp ? 2 : Math.max(5, S.r * 0.6));
      return { kind: "social", x: Math.round(S.x + Math.cos(a) * d), y: Math.round(S.y + Math.sin(a) * d + 1) };
    }
    if (h < start) return { kind: "morning", x: p.hx + Math.round((r - 0.5) * 6), y: p.hy + 1 + Math.round(hash(p.i, slot, 34) * 2) };
    return { kind: "wander", x: p.wx + Math.round((r - 0.5) * 10), y: p.wy + Math.round((hash(p.i, slot, 35) - 0.5) * 8) };
  }

  // cheap position for far villagers & the map: blends between planned spots over 20 game-minutes
  approxPos(p, h, raining) {
    const a = this.plan(p, h, raining);
    const b = this.plan(p, Math.max(0, h - 0.33), raining);
    if (a.x === b.x && a.y === b.y) return { x: a.x + 0.5, y: a.y + 0.5, kind: a.kind };
    // find when the switch happened within the window (coarse)
    let t = 0;
    for (let k = 1; k <= 4; k++) { const c = this.plan(p, h - 0.33 + k * 0.0825, raining); if (c.x === a.x && c.y === a.y) { t = (k - 1) / 4; break; } }
    const u = Math.min(1, (h - (h - 0.33 + t * 0.33)) / 0.33);
    return { x: b.x + (a.x - b.x) * u + 0.5, y: b.y + (a.y - b.y) * u + 0.5, kind: u < 1 ? "walk" : a.kind };
  }

  // ---------- main update ----------
  update(dt, player, clock, weather, particles) {
    this.time += dt;
    const h = clock.hour;
    const W = this.w;
    // (de)activation every ~0.5s, spread out
    this.actT = (this.actT || 0) - dt;
    if (this.actT <= 0) {
      this.actT = 0.5;
      this.refreshActive(player, h, weather.raining);
    }
    // path requests: budget
    let budget = 4;
    while (budget-- > 0 && this.pathQueue.length) {
      const p = this.pathQueue.shift();
      if (!p.active || !p.goal) continue;
      p.path = findPath(W, Math.floor(p.x), Math.floor(p.z), p.goal.x, p.goal.y);
      p.pathI = 0;
      p.pathPending = false;
      if (!p.path) { p.path = null; p.stuck = (p.stuck || 0) + 1; }
    }
    for (const p of this.active) this.brain(p, dt, h, player, weather, particles);
    // social pairing pass (cheap: only active, free villagers)
    this.socialT = (this.socialT || 0) - dt;
    if (this.socialT <= 0) { this.socialT = 1.2; this.pairUp(h); }
  }

  refreshActive(player, h, raining) {
    const px = player.x, pz = player.z;
    // deactivate far
    for (let k = this.active.length - 1; k >= 0; k--) {
      const p = this.active[k];
      if (Math.abs(p.x - px) > DEACTIVE_R || Math.abs(p.z - pz) > DEACTIVE_R) {
        p.active = false; p.path = null; p.partner = null;
        this.active.splice(k, 1);
      }
    }
    if (this.active.length >= MAX_ACTIVE) return;
    // activate near: only consider villagers of nearby settlements
    for (const s of this.w.settlements) {
      if (Math.abs(s.x - px) > ACTIVE_R + s.r || Math.abs(s.y - pz) > ACTIVE_R + s.r) continue;
      const roster = this.rosterOf(s.id);
      for (const p of roster) {
        if (p.active) continue;
        const a = this.approxPos(p, h, raining);
        if (Math.abs(a.x - px) > ACTIVE_R || Math.abs(a.y - pz) > ACTIVE_R) continue;
        this.activate(p, a, h, raining);
        if (this.active.length >= MAX_ACTIVE) return;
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

  activate(p, a, h, raining) {
    p.active = true;
    let x = a.x, z = a.y;
    // don't spawn inside walls: nudge to a free tile
    const fix = this.freeNear(Math.floor(x), Math.floor(z));
    if (a.kind === "work") { x = p.wx + 0.5; z = p.wy + 0.6; }
    else if (fix) { x = fix[0] + 0.5; z = fix[1] + 0.5; }
    p.x = x; p.z = z; p.y = this.w.surface(Math.floor(x), Math.floor(z));
    p.mode = a.kind === "sleep" ? "home" : "idle";
    p.hidden = a.kind === "sleep";
    p.alpha = p.hidden ? 0 : 1;
    p.think = Math.random() * 0.5;
    p.path = null; p.goal = null; p.partner = null; p.stuck = 0;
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

  requestPath(p, gx, gy) {
    const fx = this.freeNear(gx, gy) || [gx, gy];
    p.goal = { x: fx[0], y: fx[1] };
    if (!p.pathPending) { p.pathPending = true; this.pathQueue.push(p); }
  }

  brain(p, dt, h, player, weather, particles) {
    p.animT += dt;
    if (p.bubbleT > 0) { p.bubbleT -= dt; if (p.bubbleT <= 0) p.bubble = null; }
    if (p.sayT > 0) { p.sayT -= dt; if (p.sayT <= 0) p.say = null; }
    if (p.mode === "chat_player") { this.faceToward(p, player.x, player.z); p.anim = this.animName("idle", p.dir); return; }

    // notice the player
    const dxp = player.x - p.x, dzp = player.z - p.z, dp = dxp * dxp + dzp * dzp;
    if (dp < 5 && !p.hidden && p.noticed <= 0 && this.time > (this.noticeGate || 0) && (p.mode === "idle" || p.mode === "walk" || p.mode === "social")) {
      p.noticed = 40;
      this.noticeGate = this.time + 0.9;
      if (!p.mem.met) { p.bubble = "exclamation"; p.bubbleT = 1.4; }
      else if (p.mem.friend >= 2) { p.bubble = "heart"; p.bubbleT = 1.4; }
      if (p.mode !== "walk") this.faceToward(p, player.x, player.z);
    }
    if (p.noticed > 0) p.noticed -= dt;

    p.think -= dt;
    const plan = this.plan(p, h, weather.raining);
    if (p.think <= 0) {
      p.think = 0.8 + Math.random() * 1.2;
      this.decide(p, plan, h);
    }

    // movement along path
    if (p.mode === "walk" || p.mode === "gohome") {
      if (p.path && p.pathI < p.path.length) {
        const [tx, ty] = p.path[p.pathI];
        const cx = tx + 0.5, cz = ty + 0.55;
        const ddx = cx - p.x, ddz = cz - p.z, d = Math.hypot(ddx, ddz);
        const sp = p.speed * (weather.raining ? 1.25 : 1) * dt;
        if (d <= sp) { p.x = cx; p.z = cz; p.pathI++; }
        else { p.x += (ddx / d) * sp; p.z += (ddz / d) * sp; }
        this.setDir(p, ddx, ddz);
        p.anim = this.animName("walk", p.dir);
      } else if (!p.pathPending && p.path) {
        // arrived
        p.path = null;
        this.arrive(p, plan);
      } else if (!p.pathPending && !p.path && p.goal) {
        // no path found: give up gracefully
        p.mode = "idle"; p.goal = null;
      } else {
        p.anim = this.animName("idle", p.dir);
      }
      const gy = this.w.surface(Math.floor(p.x), Math.floor(p.z));
      p.y += (gy - p.y) * Math.min(1, dt * 12);
    }

    if (p.mode === "work") {
      const act = p.entry ? ACTS[p.entry.act] : "examine";
      // short breaks: look around, stretch
      p.breakT = (p.breakT ?? 6 + Math.random() * 10) - dt;
      if (p.breakT < 0) {
        p.anim = this.animName("idle", "down");
        if (p.breakT < -2.2) { p.breakT = 6 + Math.random() * 12 * p.dil; if (Math.random() < 0.35) this.speak(p, h, weather); }
      } else {
        p.anim = this.actAnim(p.companion ? companionAct(act) : act);
        p.flip = p.face < 0;
        p.dir = "side";
      }
      if (act === "sing" || act === "play_string" || act === "play_wind" || act === "play_drum") {
        p.noteT = (p.noteT || 0) - dt;
        if (p.noteT < 0 && particles) { p.noteT = 0.5 + Math.random() * 0.6; particles.emit("notes", p.x, p.y + 1.4, p.z); }
      }
      if ((act === "hug" || act === "care") && particles) {
        p.heartT = (p.heartT || 0) - dt;
        if (p.heartT < 0) { p.heartT = 2.5 + Math.random() * 3; particles.emit("hearts", p.x, p.y + 1.5, p.z); }
      }
      if (act === "dig" && particles) {
        p.dustT = (p.dustT || 0) - dt;
        if (p.dustT < 0) { p.dustT = 0.8 + Math.random(); particles.emit("dust", p.x + p.face * 0.5, p.y + 0.1, p.z); }
      }
    } else if (p.mode === "talk") {
      if (p.partner) this.faceToward(p, p.partner.x, p.partner.z);
      p.anim = this.actAnim("talk");
      p.talkT -= dt;
      if (p.talkT <= 0 || !p.partner || p.partner.partner !== p) { p.mode = "idle"; p.partner = null; p.social = Math.min(1, p.social + 0.5); }
      else if (Math.random() < dt * 0.25) this.speak(p, h, weather);
    } else if (p.mode === "sit") {
      p.anim = this.has("sit_down") ? "sit_down" : this.animName("idle", "down");
      p.dir = "down";
    } else if (p.mode === "idle" || p.mode === "social") {
      p.anim = this.animName("idle", p.dir);
    } else if (p.mode === "enter") {
      p.alpha -= dt * 2.5;
      p.anim = this.animName("walk", "up");
      p.z -= dt * 0.6;
      if (p.alpha <= 0) { p.alpha = 0; p.hidden = true; p.mode = "home"; }
    } else if (p.mode === "home") {
      p.hidden = true; p.alpha = 0;
    } else if (p.mode === "exit") {
      p.alpha += dt * 2.5;
      p.anim = this.animName("walk", "down");
      if (p.alpha >= 1) { p.alpha = 1; p.mode = "idle"; }
    }
    // personal space: villagers step around the player instead of standing inside them
    if (!p.hidden && p.mode !== "work" && dp < 0.5 && dp > 1e-6) {
      const d = Math.sqrt(dp), push = (0.71 - d) * Math.min(1, dt * 8);
      const nx = p.x - (dxp / d) * push, nz = p.z - (dzp / d) * push;
      if (!this.w.blocked(Math.floor(nx), Math.floor(nz))) { p.x = nx; p.z = nz; }
    }
    // needs drift
    p.social = Math.max(0, p.social - dt * 0.004 * p.soc);
  }

  decide(p, plan, h) {
    if (p.mode === "talk" || p.mode === "enter" || p.mode === "exit") return;
    const atGoal = (x, y) => Math.abs(p.x - (x + 0.5)) < 0.7 && Math.abs(p.z - (y + 0.6)) < 0.7;
    if (plan.kind === "sleep" || plan.kind === "gohome") {
      if (p.mode === "home") return;
      if (atGoal(plan.x, plan.y) || (p.stuck > 2)) { p.mode = "enter"; return; }
      if (p.mode !== "walk" && p.mode !== "gohome") { p.mode = "gohome"; this.requestPath(p, plan.x, plan.y); }
      return;
    }
    if (p.mode === "home") {
      // leave the house
      p.hidden = false; p.mode = "exit"; p.x = p.hx + 0.5; p.z = p.hy + 0.7; p.y = this.w.surface(p.hx, p.hy); p.alpha = 0;
      return;
    }
    if (plan.kind === "work") {
      if (p.mode === "work") return;
      if (atGoal(p.wx, p.wy)) { p.mode = "work"; p.x = p.wx + 0.5; p.z = p.wy + 0.6; p.breakT = 3 + Math.random() * 8; return; }
      if (p.mode !== "walk" || !p.goal || p.goal.x !== p.wx || p.goal.y !== p.wy) { p.mode = "walk"; this.requestPath(p, p.wx, p.wy); }
      return;
    }
    // free time
    if (p.mode === "work") p.mode = "idle";
    if (p.mode === "walk") return;
    if (p.mode === "sit" && Math.random() < 0.9) return;
    if (p.mode === "social" && Math.random() < 0.7) return;
    if (!atGoal(plan.x, plan.y) && Math.random() < 0.6) { p.mode = "walk"; p.planKind = plan.kind; this.requestPath(p, plan.x, plan.y); return; }
    if (Math.random() < 0.2) { const d = ["down", "side", "up"][Math.floor(Math.random() * 3)]; p.dir = d; p.flip = Math.random() < 0.5; }
    p.mode = plan.kind === "social" ? "social" : "idle";
  }

  arrive(p, plan) {
    if (p.mode === "gohome") { p.mode = "enter"; return; }
    if (plan.kind === "work" && Math.abs(p.x - (p.wx + 0.5)) < 1 && Math.abs(p.z - (p.wy + 0.6)) < 1) {
      p.mode = "work"; p.x = p.wx + 0.5; p.z = p.wy + 0.6; p.breakT = 4 + Math.random() * 8; return;
    }
    // sit if a bench is near
    p.mode = plan.kind === "social" ? "social" : "idle";
  }

  pairUp(h) {
    const free = this.active.filter((p) => (p.mode === "social" || p.mode === "idle") && !p.hidden && p.social < 0.85 && !p.partner);
    for (let i = 0; i < free.length; i++) {
      const a = free[i];
      if (a.partner) continue;
      for (let j = i + 1; j < free.length; j++) {
        const b = free[j];
        if (b.partner) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < 4.5 && Math.random() < (a.soc + b.soc) * 0.35) {
          a.partner = b; b.partner = a;
          a.mode = b.mode = "talk";
          a.talkT = b.talkT = 5 + Math.random() * 8;
          a.bubble = "speech"; a.bubbleT = 1.5;
          break;
        }
      }
    }
  }

  speak(p, h, weather) {
    p.say = ambientLine(p, p.entry, { hour: h, raining: weather.raining }, Math.random());
    p.sayT = 3.2;
  }

  faceToward(p, x, z) { this.setDir(p, x - p.x, z - p.z); }
  setDir(p, dx, dz) {
    if (Math.abs(dx) > Math.abs(dz) * 1.1) { p.dir = "side"; p.flip = dx < 0; }
    else { p.dir = dz > 0 ? "down" : "up"; }
  }

  // --- animation name resolution against the chars atlas ---
  has(n) { return !!(this.assets.chars && this.assets.chars.json.anims[n]); }
  animName(kind, dir) { const n = kind + "_" + dir; return this.has(n) ? n : (this.has(kind + "_down") ? kind + "_down" : "idle_down"); }
  actAnim(act) {
    if (this.has(act)) return act;
    if (this.has("act_" + act)) return "act_" + act;
    return this.animName("idle", "side");
  }

  // hand-built talk list for the player's interaction
  nearestTo(x, z, maxD) {
    let best = null, bd = maxD * maxD;
    for (const p of this.active) {
      if (p.hidden || p.alpha < 0.5) continue;
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
}

function companionAct(act) {
  if (act === "teach") return "read";
  if (act === "care") return "talk";
  if (act === "tend_animal") return "tend_animal";
  return act; // hug, dance, talk mirror each other
}

function toRGB(c) {
  if (Array.isArray(c)) return c;
  if (typeof c === "string") { const n = parseInt(c.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  if (typeof c === "number") return [c & 255, (c >> 8) & 255, (c >> 16) & 255];
  return [255, 0, 255];
}

// ---------- local A* on the tile grid (bounded window, 4-neighbour, height-step aware) ----------
const WIN = 128;
const gScore = new Float32Array(WIN * WIN), came = new Int32Array(WIN * WIN), seen = new Uint32Array(WIN * WIN), shut = new Uint32Array(WIN * WIN);
const hI = new Int32Array(WIN * WIN * 4), hF = new Float32Array(WIN * WIN * 4);
let stampA = 1;
export function findPath(W, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [[tx, ty]];
  const ox = Math.min(sx, tx) - 24, oy = Math.min(sy, ty) - 24;
  if (Math.max(sx, tx) - ox >= WIN || Math.max(sy, ty) - oy >= WIN) return straightLine(sx, sy, tx, ty);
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
      const goal = nx === tx && ny === ty;
      if (!goal && !W.canStep(x, y, nx, ny)) continue;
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
function straightLine(sx, sy, tx, ty) {
  const out = [], n = Math.max(Math.abs(tx - sx), Math.abs(ty - sy));
  for (let k = 1; k <= n; k++) out.push([Math.round(sx + (tx - sx) * k / n), Math.round(sy + (ty - sy) * k / n)]);
  return out;
}
