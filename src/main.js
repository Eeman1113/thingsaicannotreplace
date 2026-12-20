import * as THREE from "three";
import { CATS, ACTS, STATIONS, BIOME_NAMES, CAMP_CATS, CHUNK, B } from "./defs.js";
import { Assets, url } from "./engine/assets.js";
import { Renderer } from "./engine/renderer.js";
import { U, makeGroundMaterial, makeSpriteMaterial, makeSpriteDepthMaterial, makeCloudTexture } from "./engine/materials.js";
import { TerrainBuilder } from "./engine/terrain.js";
import { BuildingBuilder } from "./engine/buildings.js";
import { ChunkManager } from "./engine/chunks.js";
import { SpriteBatch } from "./engine/sprites.js";
import { CharDrawer } from "./engine/chars.js";
import { Particles } from "./engine/particles.js";
import { World } from "./game/world.js";
import { NPCSystem } from "./game/npc.js";
import { Player } from "./game/player.js";
import { Input } from "./game/input.js";
import { Clock, Weather, lighting, makeLightState, DAY_SECONDS } from "./game/env.js";
import { Audio } from "./game/audio.js";
import { converse, prettyStation } from "./game/dialogue.js";
import { DECO, decoForWorker } from "./game/deco.js";
import { loadSave, writeSave, clearSave, loadSettings, writeSettings } from "./game/save.js";
import { UI, h } from "./ui/ui.js";
import { MapView } from "./ui/mapview.js";

const SEED = 20261220;

// Every region has its own light: tint, haze, god-ray strength, saturation, shimmer and particles.
const TH = (tint, haze, hazeAmt, rays, sat, extra = {}) => ({ tint, haze, hazeAmt, rays, sat, shimmer: 0, ...extra });
const THEMES = {
  [B.PLAINS]: TH([1.0, 1.0, 0.98], [0.78, 0.88, 0.97], 0.12, 0.45, 1.06, { motes: 0.5 }),
  [B.MEADOW]: TH([1.03, 1.02, 0.95], [0.92, 0.94, 0.86], 0.1, 0.5, 1.1, { motes: 0.7, petals: 1 }),
  [B.FOREST]: TH([0.95, 1.02, 0.93], [0.52, 0.72, 0.56], 0.2, 1.0, 1.0, { motes: 1.4 }),
  [B.JUNGLE]: TH([0.94, 1.03, 0.9], [0.5, 0.74, 0.5], 0.26, 1.0, 1.04, { motes: 1.2 }),
  [B.BEACH]: TH([1.04, 1.03, 1.0], [0.82, 0.95, 1.0], 0.12, 0.3, 1.14, { motes: 0.2 }),
  [B.OCEAN]: TH([1.0, 1.03, 1.06], [0.8, 0.94, 1.0], 0.14, 0.25, 1.12, {}),
  [B.DESERT]: TH([1.08, 0.98, 0.85], [1.0, 0.84, 0.6], 0.24, 0.3, 1.04, { shimmer: 1, sand: 1 }),
  [B.SAVANNA]: TH([1.07, 1.0, 0.88], [0.98, 0.87, 0.64], 0.16, 0.38, 1.04, { shimmer: 0.45, sand: 0.3, motes: 0.3 }),
  [B.SNOW]: TH([0.93, 0.98, 1.08], [0.86, 0.92, 1.0], 0.26, 0.5, 0.9, { snow: 1 }),
  [B.TUNDRA]: TH([0.95, 0.99, 1.05], [0.82, 0.88, 0.96], 0.22, 0.4, 0.92, { snow: 0.5 }),
  [B.MOUNTAIN]: TH([0.96, 0.99, 1.05], [0.74, 0.82, 0.96], 0.22, 0.6, 0.98, { snow: 0.15 }),
  [B.HILLS]: TH([1.0, 1.0, 1.0], [0.8, 0.88, 0.96], 0.14, 0.55, 1.06, { motes: 0.5 }),
  [B.SWAMP]: TH([0.9, 1.0, 0.86], [0.46, 0.6, 0.42], 0.32, 0.65, 0.9, { motes: 1, dayFireflies: 1 }),
  [B.RIVER]: TH([0.98, 1.01, 1.02], [0.78, 0.9, 0.96], 0.12, 0.45, 1.06, { motes: 0.5 }),
  [B.LAKE]: TH([0.98, 1.01, 1.03], [0.78, 0.9, 0.98], 0.12, 0.4, 1.06, {}),
};
const THEME_KEYS = ["tint", "haze", "hazeAmt", "rays", "sat", "shimmer", "motes", "petals", "snow", "sand", "dayFireflies"];
const blankTheme = () => ({ tint: [1, 1, 1], haze: [0.8, 0.9, 1], hazeAmt: 0.12, rays: 0.4, sat: 1.06, shimmer: 0, motes: 0, petals: 0, snow: 0, sand: 0, dayFireflies: 0 });
const QUALITY = {
  high: { shadows: true, shadowSize: 2048, dof: true, targetH: 270, particles: 1, radius: 3 },
  medium: { shadows: true, shadowSize: 1024, dof: true, targetH: 250, particles: 0.7, radius: 3 },
  low: { shadows: false, shadowSize: 512, dof: false, targetH: 220, particles: 0.4, radius: 2 },
};
const hash = (a, b, s = 0) => {
  let x = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(s | 0, 2246822519);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

// ---------- village names ----------
const PRE = {
  earth: ["Brick", "Adobe", "Mortar", "Cob", "Thatch", "Lime", "Mason"], fire: ["Anvil", "Ember", "Forge", "Bellow", "Cinder", "Ironh"], wood: ["Oak", "Adze", "Cooper", "Timber", "Ash", "Lathe"],
  fiber: ["Loom", "Spindle", "Indigo", "Bobbin", "Weft", "Madder"], clay: ["Kiln", "Glaze", "Potter", "Slip", "Terra", "Raku"], food: ["Hearth", "Crust", "Honey", "Salt", "Leaven", "Ladle"],
  land: ["Furrow", "Sheaf", "Hedge", "Barley", "Orchard", "Meadow"], water: ["Tide", "Net", "Gull", "Coracle", "Pearl", "Drift"], care: ["Mercy", "Balm", "Cradle", "Haven", "Mend", "Kindle"],
  teach: ["Slate", "Lantern", "Quill", "Primer", "Hornbook", "Abacus"], stage: ["Curtain", "Chorus", "Lyre", "Masque", "Encore", "Footlight"], art: ["Gilt", "Easel", "Ochre", "Vellum", "Fresco", "Inkwell"],
  spirit: ["Bell", "Candle", "Vigil", "Psalm", "Lantern", "Hallow"], guard: ["Beacon", "Watch", "Rescue", "Lifeline", "Bastion", "Signal"], repair: ["Tinker", "Solder", "Mend", "Rivet", "Gear", "Spanner"],
  beast: ["Fold", "Paddock", "Hound", "Falcon", "Drover", "Byre"], wild: ["Cairn", "Ridge", "Tracker", "Summit", "Bramble", "Lichen"], moment: ["Heart", "Hearthside", "Promise", "Kindred", "Embrace", "Welcome"],
  body: ["Stride", "Sinew", "Vault", "Wrestle", "Rally", "Sprint"], heritage: ["Lantern", "Legacy", "Elder", "Ancestor", "Weave", "Festival"], play: ["Kite", "Marble", "Hopscotch", "Swing", "Conker", "Jacks"],
  field: ["Trowel", "Compass", "Fossil", "Survey", "Strata", "Sextant"], service: ["Teacup", "Welcome", "Lodge", "Shears", "Tavern", "Lamp"], sound: ["Fiddle", "Reed", "Drum", "Harp", "Bellows", "Tuning"],
};
const SUF = ["hollow", "ford", "wick", "stead", "by", "ton", "mere", "vale", "haven", "crest", "field", "moor", "gate", "well", "brook", "bury", "combe", "ness", "holm", "thorpe", "ley", "shaw", "cross", "bridge"];
const CAMP_SUF = ["Camp", "Rest", "Outpost", "Hut", "Station", "Lookout"];

class Game {
  constructor() {
    this.canvas = document.getElementById("game");
    this.input = new Input();
    this.audio = new Audio();
    this.settings = Object.assign({ master: 0.8, music: 0.55, sfx: 0.8, amb: 0.7, quality: "auto", pixel: "auto", dof: "on", daylen: "14" }, loadSettings() || {});
    this.state = { discovered: new Set(), practised: new Set(), attuned: new Set(), visited: new Set(), waypoint: null, mem: {} };
    this.mode = "boot";
    this.time = 0;
    this.assetsUrl = (p) => url(p);
    this.tmpV = new THREE.Vector3();
    this.tmpP = { x: 0, y: 0, z: 0 };
    this.fps = { acc: 0, n: 0, t: 0, level: 0 };
  }

  qualityFor() {
    const s = this.settings.quality;
    let q = QUALITY[s] || QUALITY.high;
    if (s === "auto") q = QUALITY[["high", "medium", "low"][this.fps.level]] || QUALITY.high;
    q = { ...q };
    if (this.settings.dof === "off") q.dof = false;
    if (this.settings.pixel !== "auto") q.forceScale = +this.settings.pixel;
    return q;
  }

  async boot() {
    // WebGL2 check
    const test = document.createElement("canvas").getContext("webgl2");
    if (!test) { document.getElementById("ui").innerHTML = `<div class="nojs">This world needs WebGL2. Please try a recent Chrome, Firefox, Edge or Safari.</div>`; return; }
    this.assets = new Assets();
    const loadingEl = document.createElement("div");
    loadingEl.id = "loading";
    loadingEl.innerHTML = `<div class="lt">Gathering materials</div><div class="bar"><i></i></div>`;
    document.getElementById("ui").append(loadingEl);
    const setL = (t, p) => { loadingEl.querySelector(".lt").textContent = t; loadingEl.querySelector("i").style.width = Math.round(p * 100) + "%"; };
    const [_, entriesRaw] = await Promise.all([
      this.assets.load((p) => setL("Gathering materials", p * 0.25)),
      fetch(url("data/entries.json")).then((r) => r.json()),
    ]);
    const E = entriesRaw.e.map((a, i) => ({ i, id: a[0], name: a[1], who: a[2], cat: a[3], desc: a[4], why: a[5], line: a[6], act: ACTS[a[7]] || "examine", station: a[8], biome: a[9], origin: a[10] }));
    this.entries = E;
    this.entryById = new Map(E.map((e) => [e.id, e]));
    loadingEl.remove();
    this.ui = new UI(this);
    this.ui.showLoading("Raising the land", 0.25);

    // ---- world generation in a worker ----
    const foot = STATIONS.map((s) => {
      const sp = this.assets.sprite(s) || this.assets.sprite(s + "_0");
      const f = sp && sp.foot ? sp.foot : [1, 1];
      return [Math.min(4, Math.max(1, f[0])), Math.min(3, Math.max(1, f[1]))];
    });
    const worker = new Worker(new URL("./worldgen.worker.js", import.meta.url), { type: "module" });
    const data = await new Promise((res, rej) => {
      worker.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === "progress") this.ui.showLoading(m.label, 0.25 + m.p * 0.7);
        else if (m.type === "done") res(m.world);
      };
      worker.onerror = (e) => rej(e);
      worker.postMessage({ type: "gen", seed: SEED, entries: E.map((e) => [e.cat, e.station, e.biome, ACTS.indexOf(e.act)]), foot, decoKinds: decoForWorker() });
    });
    worker.terminate();
    console.log(`[world] generated in ${data.ms | 0} ms: ${data.settlements.length} settlements, ${data.npcs.length} villagers, ${data.props.length} props`);
    this.ui.showLoading("Waking the villagers", 0.96);
    this.world = new World(data, E);
    this.makeVillageNames();
    this.setupRender();
    this.npcs = new NPCSystem(this.world, E, this.assets);
    this.charBatch = new SpriteBatch(this.charMat, this.charDepth, 2400, { dynamic: true, palette: true });
    this.scene.add(this.charBatch.mesh);
    this.palRef.value = this.npcs.palTex;
    this.player = new Player(this.world);
    this.mapView = new MapView(this);
    this.clock = new Clock(17.4);
    this.weather = new Weather();
    this.animals = [];
    this.animalSettle = new Set();
    // title: camera over a lovely village at golden hour
    this.pickStart();
    this.player.place(this.start.x + 0.5, this.start.y + 0.5);
    this.camFocus = new THREE.Vector3(this.player.x, this.player.y, this.player.z);
    this.chunks.warm(this.player.x, this.player.z);
    this.ui.hideLoading();
    this.toTitle(true);
    addEventListener("resize", () => this.renderer.resize());
    document.addEventListener("visibilitychange", () => { if (document.hidden) { this.save(); this.paused = true; } else { this.paused = false; this.last = performance.now(); } });
    addEventListener("pointerdown", () => this.audio.unlock(), { once: true });
    addEventListener("keydown", () => this.audio.unlock(), { once: true });
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    this.registerSW();
  }

  registerSW() {
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register(url("sw.js")).catch(() => {});
  }

  makeVillageNames() {
    const used = new Set();
    for (const s of this.world.settlements) {
      const cid = CATS[s.cat].id;
      const pre = PRE[cid] || ["Home"];
      let name;
      for (let k = 0; k < 20; k++) {
        const a = pre[Math.floor(hash(s.id, k, 1) * pre.length)];
        name = s.camp ? `${a} ${CAMP_SUF[Math.floor(hash(s.id, k, 2) * CAMP_SUF.length)]}` : a + SUF[Math.floor(hash(s.id, k, 3) * SUF.length)];
        if (!used.has(name)) break;
      }
      used.add(name);
      s.name = name;
    }
  }
  villageName(s) { return s ? s.name : "the wilds"; }

  pickStart() {
    const W = this.world;
    // a village near the middle, prefer a lively category
    let best = null, bd = 1e9;
    for (const s of W.settlements) {
      if (s.camp) continue;
      if (CATS[s.cat].id !== "earth") continue;
      const bb = W.biome[s.y * W.W + s.x];
      if (bb !== B.PLAINS && bb !== B.MEADOW) continue;
      const d = Math.hypot(s.x - W.W * 0.5, s.y - W.H * 0.55) - s.entries.length * 3;
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) best = W.settlements.find((s) => !s.camp) || W.settlements[0];
    this.startVillage = best;
    this.start = { x: best.x, y: best.y + 2 };
  }

  setupRender() {
    const q = this.qualityFor();
    this.renderer = new Renderer(this.canvas, q);
    this.scene = this.renderer.scene;
    const A = this.assets;
    U.uCloud.value = makeCloudTexture();
    U.uTileCell.value.set(A.tiles.cell / A.tiles.w, A.tiles.cell / A.tiles.h);
    this.groundMat = makeGroundMaterial(A.tilesTex);
    this.spriteMat = makeSpriteMaterial(A.spriteTex);
    this.spriteDepth = makeSpriteDepthMaterial(A.spriteTex);
    // character material gets the palette texture once NPCs exist
    const palRef = { value: null };
    this.charMat = makeSpriteMaterial(A.charTex || A.spriteTex, { charPalette: true });
    const ob = this.charMat.onBeforeCompile;
    this.charMat.onBeforeCompile = (sh, r) => { ob(sh, r); sh.uniforms.uPal = palRef; };
    this.charDepth = makeSpriteDepthMaterial(A.charTex || A.spriteTex);
    this.palRef = palRef;
    this.terrain = new TerrainBuilder(this.world, A, this.groundMat);
    this.buildings = new BuildingBuilder(this.world, A, this.groundMat);
    this.chunks = new ChunkManager({
      scene: this.scene, world: this.world, assets: A, terrain: this.terrain, buildings: this.buildings,
      spriteMat: this.spriteMat, spriteDepth: this.spriteDepth, decoKinds: DECO,
      propSprite: (p) => A.variant(p.kind, hash(p.x, p.y, 77)),
    });
    this.chunks.radius = q.radius;
    this.dynBatch = new SpriteBatch(this.spriteMat, this.spriteDepth, 1600, { dynamic: true });
    this.scene.add(this.dynBatch.mesh);
    this.particles = new Particles(A, 900);
    this.particles.quality = q.particles;
    this.chars = new CharDrawer(A);
    this.light = makeLightState();
  }

  applySettings(rebuild) {
    const s = this.settings;
    Object.assign(this.audio.vol, { master: s.master, music: s.music, sfx: s.sfx, amb: s.amb });
    this.audio.applyVol();
    this.clock.speed = 14 / (+s.daylen || 14);
    if (rebuild) {
      const q = this.qualityFor();
      this.renderer.setQuality(q);
      this.particles.quality = q.particles;
      if (this.chunks.radius !== q.radius) { this.chunks.radius = q.radius; }
    }
    writeSettings(s);
  }

  // ---------------- modes ----------------
  toTitle(first) {
    this.mode = "title";
    this.ui.hud?.remove(); this.ui.hud = null; this.ui.prompt?.remove();
    this.ui.closeDialog(true); this.ui.closeAlmanac(); this.ui.closeMap(); this.ui.closeMenu();
    const sv = loadSave();
    this.titleT = 0;
    this.clock.t = 17.3 / 24;
    const v = this.startVillage;
    this.titleCam = { x: v.x + 0.5, z: v.y + 3 };
    this.ui.showTitle({
      hasSave: !!sv, count: this.entries.length,
      onBegin: () => this.begin(null), onContinue: () => this.begin(sv), onNew: () => { clearSave(); this.begin(null); },
    });
    this.audio.playMusic("mus_title");
  }

  begin(sv) {
    this.ui.hideTitle();
    this.mode = "play";
    this.state = { discovered: new Set(), practised: new Set(), attuned: new Set(), visited: new Set(), waypoint: null };
    if (sv) {
      this.state.discovered = new Set(sv.discovered || []);
      this.state.practised = new Set(sv.practised || []);
      this.state.attuned = new Set(sv.attuned || []);
      this.state.visited = new Set(sv.visited || []);
      this.state.waypoint = sv.waypoint || null;
      this.clock.t = sv.t ?? 8 / 24; this.clock.day = sv.day || 1;
      for (const [i, m] of Object.entries(sv.mem || {})) { const p = this.npcs.list[+i]; if (p) Object.assign(p.mem, m); }
      this.player.place(sv.x ?? this.start.x + 0.5, sv.z ?? this.start.y + 0.5);
    } else {
      for (const p of this.npcs.list) p.mem = { met: false, friend: 0, visits: 0, lastDay: -1, practised: false };
      this.clock.t = 8.2 / 24; this.clock.day = 1;
      this.player.place(this.start.x + 0.5, this.start.y + 0.5);
      this.state.attuned.add(this.startVillage.id);
      this.state.visited.add(this.startVillage.id);
    }
    this.applySettings(false);
    this.chunks.warm(this.player.x, this.player.z);
    this.ui.buildHUD();
    this.lastSettle = null;
    this.camFocus.set(this.player.x, this.player.y, this.player.z);
    this.saveT = 20;
    this.fade = 1;
    if (!sv) setTimeout(() => this.ui.toast("Welcome", "Walk with WASD. Press E to meet someone. L shows every practice in the world.", this.ui.kit.icon("heart", 24)), 1200);
    this.audio.playMusic("mus_village_" + (1 + Math.floor(Math.random() * 3)));
  }

  save() {
    if (this.mode !== "play") return;
    const mem = {};
    for (const p of this.npcs.list) if (p.mem.met) mem[p.i] = p.mem;
    writeSave({
      v: 1, seed: SEED, x: this.player.x, z: this.player.z, t: this.clock.t, day: this.clock.day,
      discovered: [...this.state.discovered], practised: [...this.state.practised], attuned: [...this.state.attuned], visited: [...this.state.visited],
      waypoint: this.state.waypoint, mem,
    });
  }

  locate(entry) {
    const p = this.npcs.byEntry.get(entry.i);
    if (!p) return null;
    const s = this.world.settlements[p.s];
    return { x: p.wx, y: p.wy, village: this.villageName(s), npcName: p.name, s: s.id };
  }
  setWaypoint(loc) { this.state.waypoint = { x: loc.x, y: loc.y, village: loc.village }; }

  fastTravel(s) {
    this.fade = 1;
    this.player.place(s.x + 0.5, s.y + 1.5);
    this.camFocus.set(this.player.x, this.player.y, this.player.z);
    this.chunks.update(this.player.x, this.player.z, 1e9);
    this.audio.sfx("sfx_discovery_alt", 0.6);
  }

  // ---------------- interaction ----------------
  findTarget() {
    const P = this.player;
    const fx = P.dir === "side" ? (P.flip ? -1 : 1) : 0, fz = P.dir === "down" ? 1 : P.dir === "up" ? -1 : 0;
    const px = P.x + fx * 0.6, pz = P.z + fz * 0.6;
    const npc = this.npcs.nearestTo(px, pz, 1.35);
    if (npc) return { type: "npc", npc };
    // props: wayshrine, notice board, unattended stations
    const tx = Math.floor(px), tz = Math.floor(pz);
    const W = this.world;
    const k = Math.floor(tx / CHUNK) + Math.floor(tz / CHUNK) * W.CW;
    let best = null, bd = 2.2;
    for (const dk of [0, -1, 1, -W.CW, W.CW, -W.CW - 1, -W.CW + 1, W.CW - 1, W.CW + 1]) {
      const list = W.chunkProps.get(k + dk);
      if (!list) continue;
      for (const p of list) {
        const d = Math.hypot(p.x + 0.5 - px, p.y + 0.5 - pz);
        if (d < bd && (p.kind === "wayshrine" || p.kind === "notice_board" || p.e >= 0)) { bd = d; best = p; }
      }
    }
    if (best) return { type: "prop", prop: best };
    return null;
  }

  interact(t) {
    const ui = this.ui;
    if (t.type === "npc") {
      const p = t.npc, e = p.entry;
      if (!e) return;
      this.audio.sfx("sfx_interact_pop", 0.7);
      const prevMode = p.mode;
      p.mode = "chat_player";
      const s = this.world.settlements[p.s];
      const roster = this.npcs.bySettle.get(p.s) || [];
      const nb = roster.length > 1 ? roster[(p.mem.visits + p.i) % roster.length] : null;
      const neighbour = nb && nb !== p && nb.entry ? { name: nb.name, who: nb.entry.who, station: nb.entry.station } : null;
      const host = p.companion ? p.host : null;
      const ctx = { hour: this.clock.hour, raining: this.weather.raining, rand: Math.random, neighbour, villageName: this.villageName(s), host };
      const lines = converse(p, e, ctx);
      const firstMeet = !p.mem.met && !p.companion;
      ui.dialog({
        name: p.name, title: p.companion ? `with ${host ? host.name : "a friend"}` : `${e.who} . ${CATS[e.cat].name}`, cat: e.cat, lines,
        hearts: Math.min(5, p.mem.friend),
        onDone: () => { p.mode = prevMode === "chat_player" ? "idle" : prevMode; p.think = 0.4; },
        onOffer: () => this.practise(p),
      });
      if (!p.companion) {
        if (firstMeet) {
          p.mem.met = true; p.mem.friend = 1; p.mem.lastDay = this.clock.day;
          this.discover(e);
        } else if (p.mem.lastDay !== this.clock.day) {
          p.mem.friend = Math.min(5, p.mem.friend + 1); p.mem.lastDay = this.clock.day;
        }
        p.mem.visits++;
      }
    } else if (t.type === "prop") {
      const pr = t.prop;
      const s = this.world.settlements[pr.s];
      if (pr.kind === "wayshrine") {
        if (!this.state.attuned.has(s.id)) {
          this.state.attuned.add(s.id);
          this.audio.sfx("sfx_discovery", 0.8);
          this.particles.emit("glow", pr.x + 0.5, this.world.surface(pr.x, pr.y) + 1, pr.y + 0.6, 12);
          ui.toast("Wayshrine attuned", `You can now travel to ${s.name} from the map (M).`, ui.kit.icon("quest_done", 24));
        } else ui.toast(s.name, "Open the map (M) and click an attuned village to travel.", ui.kit.icon("map", 24));
      } else if (pr.kind === "notice_board") {
        const ppl = (this.npcs.bySettle.get(s.id) || []).filter((p) => p.entry);
        const met = ppl.filter((p) => this.state.discovered.has(p.entry.id)).length;
        const lines = [{ text: `${s.name}. Known for ${CATS[s.cat].name.toLowerCase()}. ${CATS[s.cat].blurb}`, kind: "narrate" },
          { text: `${ppl.length} people practise here. You have met ${met}.`, kind: "narrate" }];
        const unmet = ppl.filter((p) => !this.state.discovered.has(p.entry.id)).slice(0, 6);
        if (unmet.length) lines.push({ text: "Still to meet: " + unmet.map((p) => `${p.name} (${p.entry.who})`).join(", ") + (ppl.length - met > 6 ? ", and more." : "."), kind: "say" });
        ui.dialog({ name: "Notice board", title: s.name, cat: s.cat, lines, hearts: 0 });
      } else if (pr.e >= 0) {
        const e = this.entries[pr.e];
        const p = this.npcs.byEntry.get(pr.e);
        const known = this.state.discovered.has(e.id);
        const where = p ? (p.hidden ? "at home asleep" : "nearby") : "away";
        ui.dialog({ name: known ? e.name : "A workplace", title: `${prettyStation(e.station)}`, cat: e.cat,
          lines: [{ text: known ? `${p ? p.name : "Someone"}'s ${prettyStation(e.station)}. ${e.desc}` : `Someone works here with their hands. They are ${where}. Come back in working hours to meet them.`, kind: "narrate" }], hearts: 0 });
      }
    }
  }

  discover(e) {
    const st = this.state;
    if (st.discovered.has(e.id)) return;
    st.discovered.add(e.id);
    const ui = this.ui;
    this.audio.sfx("sfx_discovery", 0.75);
    ui.toast("New practice discovered", `${e.name} (${st.discovered.size.toLocaleString()} of ${this.entries.length.toLocaleString()})`, ui.kit.catIcon(e.cat, 32));
    // category milestones
    const ofCat = this.entries.filter((x) => x.cat === e.cat);
    const n = ofCat.filter((x) => st.discovered.has(x.id)).length;
    if ([5, 25, 50, 100].includes(n) || n === ofCat.length) setTimeout(() => ui.toast(CATS[e.cat].name, `${n} of ${ofCat.length} met. ${CATS[e.cat].blurb}`, ui.kit.icon("star", 24)), 900);
    this.save();
  }

  practise(p) {
    const e = p.entry;
    const P = this.player;
    P.act = this.npcs.actAnim(e.act);
    P.actT = 4.5;
    P.flip = p.face < 0;
    p.mode = "work";
    this.particles.emit("hearts", P.x, P.y + 1.5, P.z, 2);
    setTimeout(() => {
      p.mem.practised = true;
      if (!this.state.practised.has(e.id)) {
        this.state.practised.add(e.id);
        this.audio.sfx("sfx_coins", 0.6);
        this.ui.toast("You helped out", `${p.name} showed you ${e.name.toLowerCase()}. It is harder than it looks.`, this.ui.kit.icon("star", 24));
        this.save();
      }
    }, 4300);
  }

  // ---------------- per-frame ----------------
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    if (this.paused) return;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    this.time += dt;
    U.uTime.value = this.time;
    this.input.poll();
    this.adaptQuality(dt);
    if (this.mode === "title") this.updateTitle(dt);
    else if (this.mode === "play") this.updatePlay(dt);
    this.drawWorld(dt);
    this.input.endFrame();
  }

  adaptQuality(dt) {
    if (this.settings.quality !== "auto") return;
    const f = this.fps;
    f.acc += dt; f.n++;
    if (f.acc > 3) {
      const avg = f.acc / f.n;
      f.acc = 0; f.n = 0;
      if (avg > 1 / 38 && f.level < 2) { f.level++; this.applySettings(true); console.log("[quality] lowering to", f.level); }
      else if (avg < 1 / 58 && f.level > 0 && (f.up = (f.up || 0) + 1) > 6) { f.up = 0; f.level--; this.applySettings(true); }
    }
  }

  updateTitle(dt) {
    this.titleT += dt;
    const v = this.startVillage;
    const t = this.titleT;
    // slow, gentle drift across the village
    const fx = v.x + 0.5 + Math.sin(t * 0.045) * 14, fz = v.y + 2 + Math.sin(t * 0.031 + 1) * 6;
    this.camFocus.set(fx, this.world.surface(Math.floor(fx), Math.floor(fz)), fz);
    this.clock.t = (17.3 + Math.sin(t * 0.02) * 0.4) / 24;
    this.player.x = fx; this.player.z = fz;
    this.weather.raining = false; this.weather.rain = 0;
    this.npcs.update(dt, this.player, this.clock, this.weather, this.particles);
    this.ambience(dt, null);
    if (this.ui.open === "map") this.mapView.draw(this.time);
    // petals drifting over the title
    if (Math.random() < dt * 6) this.particles.emit(Math.random() < 0.5 ? "petal" : "leaf", fx + (Math.random() - 0.5) * 30, this.camFocus.y + 6 + Math.random() * 3, fz + (Math.random() - 0.7) * 16);
    const inp = this.input;
    if (inp.pressed("Escape")) { if (this.ui.alm) this.ui.closeAlmanac(); else if (this.ui.menu) this.ui.closeMenu(); else if (this.ui.mapEl) this.ui.closeMap(); }
  }

  updatePlay(dt) {
    const inp = this.input, ui = this.ui, P = this.player;
    // ---- UI keys ----
    if (ui.open === "dialog") {
      if (inp.pressed("KeyE") || inp.pressed("Space") || inp.pressed("Enter")) ui.dlgAdvance && ui.dlgAdvance();
      if (inp.pressed("Escape")) ui.closeDialog();
    } else if (ui.open === "almanac") {
      if (inp.pressed("Escape") || (inp.pressed("KeyL") && document.activeElement?.tagName !== "INPUT")) ui.closeAlmanac();
    } else if (ui.open === "map") {
      if (inp.pressed("Escape") || inp.pressed("KeyM")) ui.closeMap();
      const mv = this.mapView, sp = 260 / mv.zoom * dt;
      if (inp.down("KeyA") || inp.down("ArrowLeft")) mv.cx -= sp; if (inp.down("KeyD") || inp.down("ArrowRight")) mv.cx += sp;
      if (inp.down("KeyW") || inp.down("ArrowUp")) mv.cy -= sp; if (inp.down("KeyS") || inp.down("ArrowDown")) mv.cy += sp;
    } else if (ui.open === "menu") {
      if (inp.pressed("Escape")) ui.closeMenu();
    } else {
      if (inp.pressed("Escape")) ui.openMenu();
      else if (inp.pressed("KeyL") || inp.pressed("KeyJ") || inp.pressed("Tab")) ui.openAlmanac();
      else if (inp.pressed("KeyM")) ui.openMap();
    }
    const free = !ui.open;
    P.locked = !free;
    // ---- simulation ----
    this.clock.update(dt);
    this.weather.update(dt, this.clock);
    P.update(dt, inp, (pl) => this.footstep(pl));
    this.npcs.update(dt, P, this.clock, this.weather, this.particles);
    this.updateAnimals(dt);
    // target + prompt
    if (free) {
      const t = this.findTarget();
      this.target = t;
      if (t && t.type === "npc") {
        const p = t.npc;
        const known = p.mem.met;
        ui.setPrompt(p.companion ? `Talk to ${p.name}` : known ? `Talk to ${p.name}` : `Meet ${p.name}`, p.companion ? "" : known ? p.entry.who : "someone new");
      } else if (t && t.type === "prop") {
        const k = t.prop.kind;
        ui.setPrompt(k === "wayshrine" ? (this.state.attuned.has(t.prop.s) ? "Wayshrine" : "Attune wayshrine") : k === "notice_board" ? "Read notice board" : "Look at workplace", "");
      } else ui.setPrompt(null);
      if (t && inp.pressed("KeyE")) { this.interact(t); ui.setPrompt(null); }
    } else ui.setPrompt(null);
    // where am I
    const s = this.world.settlementAt(Math.floor(P.x), Math.floor(P.z));
    if (s !== this.lastSettle) {
      this.lastSettle = s;
      if (s) {
        const firstVisit = !this.state.visited.has(s.id);
        this.state.visited.add(s.id);
        ui.banner(s.name, `${CATS[s.cat].name}${firstVisit ? " . first visit" : ""}`);
        if (firstVisit) this.audio.sfx("sfx_page_flip", 0.5);
      }
    }
    // waypoint reached
    const wp = this.state.waypoint;
    if (wp && Math.hypot(wp.x - P.x, wp.y - P.z) < 3) { this.state.waypoint = null; ui.toast("You've arrived", wp.village || "", ui.kit.icon("quest_done", 24)); }
    // HUD
    const biome = BIOME_NAMES[this.world.biomeAt(Math.floor(P.x), Math.floor(P.z))];
    const night = this.clock.night;
    ui.updateHUD({
      day: this.clock.day, time: this.clock.label(), weather: this.weather.raining ? "rain" : night > 0.5 ? "moon" : "sun",
      place: s ? s.name : biome, placeCat: s ? s.cat : -1, biome, found: this.state.discovered.size, total: this.entries.length,
    });
    this.miniT = (this.miniT || 0) - dt;
    if (this.miniT <= 0 && ui.miniCtx) { this.miniT = 0.1; this.mapView.drawMini(ui.miniCtx, this.time); }
    if (ui.open === "map") this.mapView.draw(this.time);
    // autosave
    this.saveT -= dt;
    if (this.saveT <= 0) { this.saveT = 30; this.save(); }
    // camera
    const lead = 0.35;
    const tx = P.x + P.vx * lead, tz = P.z + P.vz * lead;
    const k = Math.min(1, dt * 6);
    this.camFocus.x += (tx - this.camFocus.x) * k;
    this.camFocus.z += (tz - this.camFocus.z) * k;
    this.camFocus.y += (P.y - this.camFocus.y) * Math.min(1, dt * 4);
    this.ambience(dt, s);
  }

  footstep(P) {
    const W = this.world, x = Math.floor(P.x), z = Math.floor(P.z);
    const g = W.ground[z * W.W + x];
    const kind = (g === 19) ? "wood" : (g === 8 || g === 9 || g === 17 || g === 20) ? "stone" : "grass";
    this.audio.sfx("sfx_step_" + kind, P.running ? 0.32 : 0.22);
    if (P.running) this.particles.emit("footdust", P.x, P.y + 0.05, P.z + 0.1, 1);
  }

  ambience(dt, s) {
    this.ambT = (this.ambT || 0) - dt;
    if (this.ambT > 0) return;
    this.ambT = 0.8;
    const W = this.world, P = this.player;
    let water = 0, river = 0;
    const tgt = blankTheme();
    for (const k of THEME_KEYS) if (Array.isArray(tgt[k])) tgt[k] = [0, 0, 0]; else tgt[k] = 0;
    let n = 0;
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2, r = 4 + (k % 3) * 5;
      const x = Math.floor(P.x + Math.cos(a) * r), y = Math.floor(P.z + Math.sin(a) * r);
      const b = W.biomeAt(x, y);
      if (b === B.OCEAN) water++; else if (b === B.RIVER || b === B.LAKE) river++;
      const th = THEMES[b] || THEMES[B.PLAINS];
      for (const key of THEME_KEYS) {
        const v = th[key] ?? 0;
        if (Array.isArray(v)) for (let c = 0; c < 3; c++) tgt[key][c] += v[c]; else tgt[key] += v;
      }
      n++;
    }
    for (const key of THEME_KEYS) { if (Array.isArray(tgt[key])) for (let c = 0; c < 3; c++) tgt[key][c] /= n; else tgt[key] /= n; }
    this.themeTarget = tgt;
    const night = this.clock.night, rain = this.weather.rain;
    let fire = 0;
    for (const l of this.chunks.lights) if (l.flicker && Math.abs(l.x - P.x) < 6 && Math.abs(l.z - P.z) < 6) fire = 1;
    this.audio.ambience({
      amb_birds: (1 - night) * (1 - rain) * 0.8, amb_crickets: night * (1 - rain * 0.7), amb_ocean: Math.min(1, water / 8),
      amb_river: Math.min(1, river / 5) * 0.8, amb_rain: rain, amb_wind: 0.15 + (W.biomeAt(Math.floor(P.x), Math.floor(P.z)) >= 7 ? 0.5 : 0) + rain * 0.3,
      amb_fire: fire * 0.6, amb_market: s && !s.camp && night < 0.5 ? 0.35 : 0,
    });
  }

  // ---- small animal life near the player ----
  updateAnimals(dt) {
    const P = this.player, W = this.world;
    this.animT = (this.animT || 0) - dt;
    if (this.animT <= 0) {
      this.animT = 2;
      // spawn for nearby settlements, despawn far
      this.animals = this.animals.filter((a) => Math.abs(a.x - P.x) < 46 && Math.abs(a.z - P.z) < 46);
      const here = new Set(this.animals.map((a) => a.s));
      for (const s of W.settlements) {
        if (Math.abs(s.x - P.x) > 40 || Math.abs(s.y - P.z) > 40 || here.has(s.id)) continue;
        const props = W.props.filter((p) => p.s === s.id && p.e >= 0);
        for (const p of props) {
          const e = this.entries[p.e];
          const kinds = animalsFor(e, p.kind);
          kinds.forEach((kind, j) => {
            const walk = this.assets.sprite(kind + "_walk"), idle = this.assets.sprite(kind + "_idle");
            if (!walk && !idle) return;
            const ax = p.x + 0.5 + (hash(p.x, j, 4) - 0.5) * 3, az = p.y + 1.6 + hash(p.y, j, 5) * 1.5;
            this.animals.push({ s: s.id, kind, walk, idle, hx: ax, hz: az, x: ax, z: az, tx: ax, tz: az, t: Math.random() * 3, flip: false, moving: false, speed: kind === "chicken" || kind === "duck" ? 1.1 : 0.7 });
          });
        }
        // a few free-roaming village animals
        if (!s.camp) for (let j = 0; j < 3; j++) {
          const kind = ["chicken", "cat", "dog", "duck"][Math.floor(hash(s.id, j, 9) * 4)];
          const walk = this.assets.sprite(kind + "_walk"), idle = this.assets.sprite(kind + "_idle");
          if (!walk) continue;
          const ax = s.x + (hash(s.id, j, 10) - 0.5) * 10, az = s.y + (hash(s.id, j, 11) - 0.5) * 10;
          this.animals.push({ s: s.id, kind, walk, idle, hx: ax, hz: az, x: ax, z: az, tx: ax, tz: az, t: 0, flip: false, moving: false, speed: 1, roam: 6 });
        }
      }
    }
    for (const a of this.animals) {
      a.t -= dt;
      if (a.t <= 0) {
        a.t = 2 + Math.random() * 5;
        const R = a.roam || 2;
        const nx = a.hx + (Math.random() - 0.5) * R * 2, nz = a.hz + (Math.random() - 0.5) * R * 2;
        if (!W.blocked(Math.floor(nx), Math.floor(nz))) { a.tx = nx; a.tz = nz; }
      }
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
      a.moving = d > 0.05;
      if (a.moving) {
        const st = Math.min(d, a.speed * dt);
        const nx = a.x + dx / d * st, nz = a.z + dz / d * st;
        if (!W.blocked(Math.floor(nx), Math.floor(nz))) { a.x = nx; a.z = nz; } else { a.tx = a.x; a.tz = a.z; }
        if (Math.abs(dx) > 0.02) a.flip = dx < 0;
      }
    }
  }

  // ---------------- rendering ----------------
  drawWorld(dt) {
    const R = this.renderer, P = this.player;
    // lighting from time of day
    const L = lighting(this.clock.hour, this.light);
    const rain = this.weather.rain;
    const night = this.clock.night;
    U.uNight.value = night;
    U.uWet.value = rain;
    U.uCloudAmt.value = 0.22 + rain * 0.25;
    U.uWind.value.set(0.012 + this.weather.wind * 0.01, 0.006);
    const dim = 1 - rain * 0.35;
    R.look(this.camFocus.x, this.camFocus.y, this.camFocus.z);
    R.setSun(L.dir, L.sun, L.si * dim * Math.PI * 0.62, L.sky, L.gnd, L.hi * (1 - rain * 0.15) * Math.PI * 0.78);
    R.scene.fog.color.copy(L.fog);
    R.scene.background = L.fog;
    const cu = R.compMat.uniforms;
    cu.uGain.value.set(L.gain[0], L.gain[1], L.gain[2]);
    cu.uLift.value.set(L.lift[0], L.lift[1], L.lift[2]);
    // region theme, eased so walking between biomes feels like a slow change of weather
    const T = this.theme || (this.theme = blankTheme());
    const TT = this.themeTarget || T;
    const ek = Math.min(1, dt * 0.6);
    for (const key of THEME_KEYS) {
      if (Array.isArray(T[key])) for (let c = 0; c < 3; c++) T[key][c] += (TT[key][c] - T[key][c]) * ek;
      else T[key] += ((TT[key] ?? 0) - T[key]) * ek;
    }
    const h = this.clock.hour;
    const lowSun = h > 5.5 && h < 20 ? 0.6 + 0.6 * (1 - Math.sin(Math.min(1, Math.max(0, (h - 5.5) / 14)) * Math.PI)) : 0;
    cu.uSat.value = L.sat * T.sat * 0.94 * (1 - rain * 0.2);
    cu.uVig.value = 0.3 + night * 0.25;
    cu.uTint.value.set(T.tint[0], T.tint[1], T.tint[2]);
    cu.uHaze.value.setRGB(T.haze[0], T.haze[1], T.haze[2]).lerp(L.fog, 0.35 + night * 0.5);
    cu.uHazeAmt.value = T.hazeAmt * (1 + rain * 1.5) * (1 - night * 0.4);
    cu.uRays.value = T.rays * lowSun * (1 - night) * (1 - rain * 0.85);
    cu.uRayCol.value.copy(L.sun);
    const rd = cu.uRayDir.value; rd.set(-L.dir.x, L.dir.z); if (rd.lengthSq() < 0.01) rd.set(0.5, -0.8); rd.normalize(); if (rd.y > -0.3) { rd.y = -0.3; rd.normalize(); }
    cu.uShimmer.value = T.shimmer * (1 - night) * (h > 9 && h < 17 ? 1 : 0.3);
    cu.uShadowTint.value.set(-0.015, 0.005, 0.05 + night * 0.04);
    cu.uHighTint.value.set(0.05 * (1 - night), 0.03 * (1 - night), -0.02);
    U.uWindAmt.value = 0.6 + this.weather.wind * 1.2;
    if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt * 1.5); }
    cu.uFade.value = this.fade;
    // stream chunks
    this.chunks.update(this.camFocus.x, this.camFocus.z, 4);
    // point lights: nearest emitters at night
    this.updateLights(night);
    // particles + ambient life
    this.ambientParticles(dt, night);
    this.particles.update(dt, this.weather.wind, (x, z) => this.world.surface(Math.floor(x), Math.floor(z)));
    // dynamic sprites
    const db = this.dynBatch;
    db.clear();
    this.particles.draw(db, night);
    for (const a of this.animals) {
      const info = a.moving ? a.walk || a.idle : a.idle || a.walk;
      if (info) db.add(info, a.x, this.world.surface(Math.floor(a.x), Math.floor(a.z)), a.z, a.flip, a.x * 3);
    }
    // emotes above villagers
    const npcs = this.npcs.active;
    const A = this.assets;
    for (const p of npcs) {
      if (p.hidden || !p.bubble) continue;
      const nm = p.bubble === "exclamation" ? "fx_emote_exclaim" : p.bubble === "heart" ? "fx_emote_heart" : p.bubble === "speech" ? "fx_emote_dots" : "fx_emote_question";
      const info = A.sprite(nm);
      if (info) db.add(info, p.x, p.y + 1.75 + Math.sin(this.time * 6) * 0.04, p.z, false);
    }
    // waypoint marker
    const wp = this.state.waypoint;
    if (wp && this.mode === "play") {
      const info = A.sprite("ui:quest_marker") || A.sprite("quest_marker");
      if (info && Math.abs(wp.x - P.x) < 40 && Math.abs(wp.y - P.z) < 40) db.add(info, wp.x + 0.5, this.world.surface(wp.x, wp.y) + 1.6 + Math.sin(this.time * 3) * 0.15, wp.y + 0.6, false);
    }
    // sleepers' zzz over houses at night is too costly to track; skip
    db.commit();
    // characters
    const cb = this.charBatch;
    cb.clear();
    if (this.mode === "play") this.chars.draw(cb, { anim: P.act || this.playerAnim(), animT: P.animT, flip: P.flip, x: P.x, y: P.y, z: P.z, pal: 0, hairStyle: "short", hat: "straw_hat", alpha: 1 });
    const says = [];
    const cam = R.camera.position;
    for (const p of npcs) {
      if (p.hidden) continue;
      this.chars.draw(cb, { anim: p.anim, animT: p.animT + p.i * 0.37, flip: p.flip, x: p.x, y: p.y, z: p.z, pal: p.i + 1, hairStyle: p.hairStyle, hat: p.hat, alpha: p.alpha });
      if (p.say) {
        const d = (p.x - P.x) ** 2 + (p.z - P.z) ** 2;
        if (d < 200) {
          this.tmpV.set(p.x, p.y + 2.1, p.z);
          R.project(this.tmpV, this.tmpP);
          says.push({ text: p.say, x: this.tmpP.x, y: this.tmpP.y, d });
        }
      }
    }
    // keep only the nearest few speech bubbles, and never let two overlap
    says.sort((a, b) => a.d - b.d);
    const kept = [];
    for (const b of says) {
      if (kept.length >= 4) break;
      if (kept.some((k) => Math.abs(k.x - b.x) < 150 && Math.abs(k.y - b.y) < 34)) continue;
      kept.push(b);
    }
    says.length = 0; says.push(...kept);
    // nameplate for the targeted villager
    if (this.target && this.target.type === "npc" && this.mode === "play" && !this.ui.open) {
      const p = this.target.npc;
      this.tmpV.set(p.x, p.y + 1.85, p.z);
      R.project(this.tmpV, this.tmpP);
      says.push({ plate: true, text: p.name, sub: p.mem.met && p.entry ? p.entry.who : "", x: this.tmpP.x, y: this.tmpP.y });
    }
    this.ui.bubbles(this.mode === "play" || this.mode === "title" ? says : []);
    cb.commit();
    R.render();
  }

  playerAnim() {
    const P = this.player;
    if (P.moving) return (P.running && this.chars.J?.anims["run_" + P.dir] ? "run_" : "walk_") + P.dir;
    return "idle_" + P.dir;
  }

  updateLights(night) {
    const R = this.renderer;
    const pool = R.pool;
    if (night < 0.05) { for (const l of pool) l.intensity = 0; return; }
    const tx = this.camFocus.x, tz = this.camFocus.z;
    const cand = this.lightCand || (this.lightCand = []);
    cand.length = 0;
    for (const l of this.chunks.lights) {
      const d = (l.x - tx) ** 2 + (l.z - tz - 3) ** 2;
      if (d < 26 * 26) cand.push([d, l]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < pool.length; i++) {
      const pl = pool[i], c = cand[i];
      if (!c) { pl.intensity = 0; continue; }
      const l = c[1];
      pl.position.set(l.x, l.y + 0.4, l.z + 0.2);
      pl.color.copy(l.color);
      const fl = l.flicker ? 0.85 + Math.sin(this.time * 13 + l.x) * 0.08 + Math.sin(this.time * 7.3 + l.z) * 0.07 : 1;
      pl.intensity = night * (l.window ? 1.4 : 3.2) * fl * Math.PI * 1.4;
      pl.distance = (l.r || 4) * 1.6;
    }
  }

  ambientParticles(dt, night) {
    const P = this.particles, W = this.world, cx = this.camFocus.x, cz = this.camFocus.z, cy = this.camFocus.y;
    // prop emitters near the camera
    for (const e of this.chunks.emitters) {
      if (Math.abs(e.x - cx) > 18 || Math.abs(e.z - cz) > 14) continue;
      const rate = e.fx === "sparks" ? 2.5 : e.fx === "smoke" ? 0.9 : e.fx === "steam" ? 1.2 : e.fx === "notes" ? 0.7 : e.fx === "bubbles" ? 1.5 : e.fx === "glow" ? (night > 0.3 ? 1.2 : 0.3) : e.fx === "dust" ? 0.6 : 0.5;
      e.acc += dt * rate * P.quality;
      while (e.acc > 1) { e.acc -= 1; P.emit(e.fx === "glow" ? "glow" : e.fx, e.x, e.y, e.z); }
    }
    // chimney smoke from buildings near the camera (cheap: one in a few)
    // wind-blown leaves and petals
    const b = W.biomeAt(Math.floor(cx), Math.floor(cz));
    const leafy = b === B.FOREST || b === B.PLAINS || b === B.JUNGLE || b === B.MEADOW || b === B.HILLS;
    if (leafy && Math.random() < dt * 3 * P.quality) P.emit(b === B.MEADOW && Math.random() < 0.5 ? "petal" : "leaf", cx + (Math.random() - 0.6) * 30, cy + 4 + Math.random() * 3, cz + (Math.random() - 0.7) * 18);
    if (night > 0.6 && leafy && Math.random() < dt * 4 * P.quality) P.emit("firefly", cx + (Math.random() - 0.5) * 26, cy + 0.4 + Math.random() * 1.2, cz + (Math.random() - 0.6) * 18);
    if (night < 0.2 && (b === B.MEADOW || b === B.PLAINS) && Math.random() < dt * 0.6 * P.quality) P.emit("butterfly", cx + (Math.random() - 0.5) * 22, cy + 0.6 + Math.random(), cz + (Math.random() - 0.6) * 14);
    const T = this.theme || blankTheme();
    if (T.motes > 0.05 && night < 0.5 && Math.random() < dt * 6 * T.motes * P.quality) P.emit("mote", cx + (Math.random() - 0.5) * 26, cy + 0.5 + Math.random() * 2.5, cz + (Math.random() - 0.6) * 16);
    if (T.petals > 0.05 && Math.random() < dt * 2 * T.petals * P.quality) P.emit("petal", cx + (Math.random() - 0.6) * 30, cy + 4 + Math.random() * 3, cz + (Math.random() - 0.7) * 18);
    if (T.snow > 0.05) { const ns = Math.floor(T.snow * 40 * dt * 60 * P.quality * 0.25 + Math.random()); for (let i = 0; i < ns; i++) P.emit("snow", cx + (Math.random() - 0.5) * 34, cy + 5 + Math.random() * 3, cz + (Math.random() - 0.65) * 24); }
    if (T.sand > 0.05 && Math.random() < dt * 12 * T.sand * P.quality) P.emit("sand", cx + (Math.random() - 0.5) * 30, cy + 0.2 + Math.random() * 1.2, cz + (Math.random() - 0.6) * 18);
    if (T.dayFireflies > 0.1 && night < 0.6 && Math.random() < dt * 3 * P.quality) P.emit("firefly", cx + (Math.random() - 0.5) * 24, cy + 0.5 + Math.random(), cz + (Math.random() - 0.6) * 16);
    // rain
    const r = this.weather.rain;
    if (r > 0.05) {
      const n = Math.floor(r * 70 * dt * 60 * P.quality * 0.25);
      for (let i = 0; i < n; i++) P.emit("rain", cx + (Math.random() - 0.5) * 34, cy + 7 + Math.random() * 3, cz + (Math.random() - 0.65) * 24);
    }
  }

  creditsHTML() {
    return `
      <p><b>Things AI Cannot Replace</b> by eeman1113. An open world of ${this.entries.length.toLocaleString()} human practices across ${CATS.length} kinds of work and life, researched from the UNESCO Lists of Intangible Cultural Heritage, the Heritage Crafts Red List of Endangered Crafts and many other sources.</p>
      <p><b>Pixel art</b>: every tile, sprite, villager, icon and the logo were generated in code with <a href="https://github.com/mankidev/codixel" target="_blank" rel="noopener">Codixel</a> by mankidev (MIT).</p>
      <p><b>Engine</b>: <a href="https://threejs.org" target="_blank" rel="noopener">three.js</a> (MIT). Built with <a href="https://vitejs.dev" target="_blank" rel="noopener">Vite</a> (MIT).</p>
      <p><b>Font</b>: <a href="https://fonts.google.com/specimen/Pixelify+Sans" target="_blank" rel="noopener">Pixelify Sans</a> by Stefie Justprince (SIL Open Font License 1.1).</p>
      <p><b>Music and sound</b> (all CC0, thank you):<br>
      Sound effects from <a href="https://kenney.nl" target="_blank" rel="noopener">Kenney</a> (Impact Sounds, Interface Sounds, RPG Audio, Music Jingles).<br>
      Music by MintoDog, RandomMind and Trex0n on <a href="https://opengameart.org" target="_blank" rel="noopener">OpenGameArt</a>.<br>
      Sounds by rubberduck, themightyglider, VishwaJai, StarNinjas, isaiah658, Wolfgang_, Kresiek The Furry, Bashar3A and PagDev on OpenGameArt.<br>
      Ocean, river and market recordings by Joseph SARDIN, <a href="https://bigsoundbank.com" target="_blank" rel="noopener">BigSoundBank</a>.<br>
      Full per-file list in the project README.</p>
      <p>The villagers' names, schedules and conversations are generated on your computer. Nothing you do here is sent anywhere.</p>`;
  }
}

// which animals belong with a workplace
function animalsFor(e, kind) {
  const t = (e.name + " " + e.desc).toLowerCase();
  const out = [];
  const add = (k, n = 1) => { for (let i = 0; i < n; i++) out.push(k); };
  if (/sheep|shear|wool|shepherd|fleece/.test(t)) add("sheep", 3);
  else if (/goat/.test(t)) add("goat", 2);
  else if (/\bcow|cattle|dairy|milk|cheese|drover|ox\b|oxen/.test(t) && kind !== "kitchen") add("cow", 2);
  else if (/horse|farrier|saddl|equestr|riding|polo|buzkashi/.test(t)) add("horse", 1);
  else if (/camel/.test(t)) add("camel", 1);
  else if (/yak/.test(t)) add("yak", 2);
  else if (/reindeer/.test(t)) add("reindeer", 2);
  else if (/donkey|mule/.test(t)) add("donkey", 1);
  else if (/pig|swine|hog/.test(t)) add("pig", 2);
  else if (/chicken|hen|poultry|egg/.test(t) || kind === "coop") add("chicken", 3);
  else if (/duck|goose/.test(t)) add("duck", 2);
  else if (/falcon|hawk|eagle/.test(t)) add("falcon_perch", 1);
  else if (/\bdog|hound|sheepdog|kennel|guide dog|mush|sled/.test(t) || kind === "kennel") add("dog", 2);
  else if (/\bcat\b|cats/.test(t)) add("cat", 1);
  else if (/bee|honey|apiar/.test(t)) add("bee_swarm", 1);
  else if (/crab|lobster/.test(t)) add("crab", 2);
  else if (kind === "animal_pen") add("sheep", 2);
  else if (kind === "stable") add("horse", 1);
  return out;
}

const game = new Game();
window.__game = game;
game.boot().catch((e) => {
  console.error(e);
  document.getElementById("ui").innerHTML = `<div class="nojs">Something went wrong while building the world.<br><small>${String(e && e.message || e)}</small></div>`;
});
