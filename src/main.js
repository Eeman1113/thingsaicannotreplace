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
import { THEMES, THEME_KEYS, blankTheme } from "./game/themes.js";

const SEED = 20261220;

// Quality ladder, best first. "auto" starts from a guess based on the GPU and walks down (fast)
// or back up (slowly, at most once per level) from measured frame and GPU times.
const QUALITY = {
  high: { shadows: true, shadowSize: 2048, dof: true, targetH: 270, particles: 1, radius: 3, lights: 12 },
  medium: { shadows: true, shadowSize: 1024, dof: true, targetH: 250, particles: 0.7, radius: 3, lights: 8 },
  low: { shadows: false, shadowSize: 512, dof: false, targetH: 220, particles: 0.4, radius: 2, lights: 4 },
  potato: { shadows: false, shadowSize: 512, dof: false, targetH: 200, particles: 0.25, radius: 2, lights: 2 },
};
const LEVELS = ["high", "medium", "low", "potato"];
const BUILD = typeof __BUILD_ID__ !== "undefined" ? __BUILD_ID__ : "dev";

// first guess at what this machine can do, from the GPU name and a few hints
function guessTier(gl) {
  let name = "";
  try {
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    name = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
  } catch { /* hidden by the browser */ }
  const s = name.toLowerCase(), ua = navigator.userAgent || "";
  const mobile = /android|iphone|ipad|ipod|mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(ua));
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  let t = 0;
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen/.test(s)) t = 3;
  else if (/mali-[t4]|mali-g[57]\d\b|adreno \(tm\) [2-5]\d\d|adreno [2-5]\d\d|powervr|sgx|gma|intel.*hd graphics( [2-5]\d{2,3})?\b/.test(s)) t = 2;
  else if (mobile || (/intel/.test(s) && !/iris xe|arc/.test(s))) t = 1;
  if (cores <= 2 || mem <= 2) t = Math.max(t, 2);
  else if (cores <= 4 && mem <= 4) t = Math.max(t, 1);
  return { tier: t, name };
}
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
    this.fps = { level: 0, win: 0, bad: 0, n: 0, cpu: 0, good: 0, hot: 0, grace: 4, gpu: 0, gpuN: 0, fails: [0, 0, 0, 0] };
    this.frameCb = (t) => this.frame(t);
    this.vsync = 16.67; this.vsyncN = 1; this.vsyncWant = 1; this.skipK = 0; this.lastRaf = 0; this.vsyncT = 500;
    this.vsyncBuf = new Float32Array(90); this.vsyncTmp = new Float32Array(90); this.vsyncI = 0; this.vsyncC = 0;
    this.stream = { key: -1, missing: 1, urgent: false };
    this.holdFade = 0;
    this.hudT = 0; this.promptT = 0; this.promptFor = undefined;
    this.sayPool = []; this.says = []; this.kept = [];
    this.lightCand = [];
    this.tgtNpc = { type: "npc", npc: null }; this.tgtProp = { type: "prop", prop: null };
    this.hudState = { day: 1, time: "", weather: "sun", place: "", placeCat: -1, biome: "", found: 0, total: 0 };
    this.musicT = 0; this.musicCur = null; this.musicPend = null; this.musicPendT = 0;
    this.saveWarned = false;
  }

  qualityName() {
    const s = this.settings.quality;
    return s === "auto" || !QUALITY[s] ? LEVELS[this.fps.level] || "high" : s;
  }
  qualityFor() {
    let q = { ...QUALITY[this.qualityName()] };
    if (this.settings.dof === "off") q.dof = false;
    if (this.settings.pixel !== "auto") q.forceScale = +this.settings.pixel;
    return q;
  }

  async boot() {
    // WebGL2 check, and a first guess at how much this GPU can take
    let test = null;
    try { test = document.createElement("canvas").getContext("webgl2"); } catch { test = null; }
    if (!test) { this.fatal("This world needs WebGL2, which this browser or graphics driver does not offer.", "Try a recent Chrome, Firefox, Edge or Safari, and make sure hardware acceleration is switched on."); return; }
    const tier = guessTier(test);
    try { test.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* fine */ }
    this.gpuName = tier.name;
    // start from last visit's level, one step more hopeful (a busy moment last time should not
    // condemn this machine to potato forever), but never above the GPU guess
    const saved = this.settings.autoLevel;
    this.fps.level = Number.isInteger(saved) && saved >= 0 && saved < LEVELS.length ? Math.max(tier.tier, saved - 1) : tier.tier;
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
    const genMsg = { type: "gen", seed: SEED, entries: E.map((e) => [e.cat, e.station, e.biome, ACTS.indexOf(e.act)]), foot, decoKinds: decoForWorker() };
    const onGen = (m, res) => {
      if (m.type === "progress") this.ui.showLoading(m.label, 0.25 + m.p * 0.7);
      else if (m.type === "done") res(m.world);
    };
    let data = null;
    try {
      const worker = new Worker(new URL("./worldgen.worker.js", import.meta.url), { type: "module" });
      data = await new Promise((res, rej) => {
        worker.onmessage = (ev) => onGen(ev.data, res);
        worker.onerror = (e) => { e.preventDefault?.(); rej(e); };
        worker.onmessageerror = (e) => rej(e);
        worker.postMessage(genMsg);
      }).finally(() => worker.terminate());
    } catch (err) {
      // workers blocked or broken (old browser, strict privacy mode): build the world right here
      console.warn("[world] worker failed, generating on the main thread", err && (err.message || err));
      this.ui.showLoading("Raising the land", 0.3);
      await new Promise((r) => setTimeout(r, 30));
      data = await this.generateInline(genMsg, onGen);
    }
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
    this.stream.key = -1;
    this.applyLights(this.qualityFor());
    // compile every shader now, behind the loading screen, so nothing stutters on first sight
    this.ui.showLoading("Lighting the lamps", 0.98);
    await this.prewarm();
    this.ui.hideLoading();
    this.toTitle(true);
    let rz = 0;
    addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { this.renderer.resize(); this.fps.grace = Math.max(this.fps.grace, 1); }); });
    document.addEventListener("visibilitychange", () => this.onVisibility());
    addEventListener("pagehide", () => this.save());
    addEventListener("beforeunload", () => this.save());
    const unlock = () => this.audio.unlock();
    addEventListener("pointerdown", unlock, { once: true, capture: true });
    addEventListener("keydown", unlock, { once: true, capture: true });
    addEventListener("touchend", unlock, { once: true, capture: true });
    this.input.onDevice = (d) => { if (d === "pad" && this.mode === "play") this.ui.toast("Gamepad ready", "Left stick walks, A talks, B runs or goes back, X map, Y list, Start menu.", this.ui.kit.icon("star", 24)); };
    this.canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.contextLost = true; this.save(); }, false);
    this.canvas.addEventListener("webglcontextrestored", () => { this.save(); location.reload(); }, false);
    this.last = this.lastRaf = performance.now();
    requestAnimationFrame(this.frameCb);
    this.registerSW();
  }

  // the worker module, run on this thread when workers are unavailable
  async generateInline(msg, onGen) {
    const prevPM = self.postMessage, prevOM = self.onmessage;
    let resolve;
    const done = new Promise((r) => (resolve = r));
    self.postMessage = (m) => onGen(m, resolve);
    try {
      await import("./worldgen.worker.js");
      const handler = self.onmessage;
      self.onmessage = prevOM;
      handler({ data: msg });
      return await done;
    } finally { self.postMessage = prevPM; self.onmessage = prevOM; }
  }

  fatal(msg, sub) {
    const el = document.getElementById("ui");
    if (el) el.innerHTML = `<div class="nojs">${msg}${sub ? `<br><small>${sub}</small>` : ""}</div>`;
  }

  async prewarm() {
    const R = this.renderer;
    try {
      R.look(this.camFocus.x, this.camFocus.y, this.camFocus.z);
      if (R.r.compileAsync) await Promise.race([R.r.compileAsync(this.scene, R.camera), new Promise((r) => setTimeout(r, 4000))]);
      else R.r.compile(this.scene, R.camera);
      // one real frame compiles the shadow, blur, bloom and composite passes too
      this.drawWorld(0);
    } catch (e) { console.warn("[prewarm]", e); }
  }

  onVisibility() {
    if (document.hidden) {
      this.save();
      this.paused = true;
      this.audio.setHidden(true);
    } else {
      this.paused = false;
      this.last = this.lastRaf = performance.now();
      this.fps.grace = Math.max(this.fps.grace, 2);
      this.audio.setHidden(false);
    }
  }

  registerSW() {
    if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
    // the build id in the URL gives every deploy its own cache, so a new build is never hidden
    // behind an old one
    navigator.serviceWorker.register(url("sw.js?v=" + encodeURIComponent(BUILD))).then((reg) => reg.update?.().catch(() => {})).catch(() => {});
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
    // best first impression: a green, lively village near the middle, ideally brick-and-earth builders
    let best = null, bd = 1e9;
    for (const s of W.settlements) {
      if (s.camp) continue;
      const bb = W.biome[s.y * W.W + s.x];
      if (bb !== B.PLAINS && bb !== B.MEADOW && bb !== B.HILLS) continue;
      const cid = CATS[s.cat].id;
      const bonus = cid === "earth" ? 260 : cid === "food" || cid === "land" || cid === "fiber" ? 120 : 0;
      const d = Math.hypot(s.x - W.W * 0.5, s.y - W.H * 0.55) - s.entries.length * 3 - bonus;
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
    // glow halos follow the same sorted list of nearby emitters that feeds the point lights
    this.lightCand = this.lightCand || [];
    this.renderer.glowList = this.lightCand;
    this.renderer.groundAt = (x, z) => this.world.surface(Math.floor(x), Math.floor(z));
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
    this.softMat = makeSpriteMaterial(A.spriteTex, { blend: true });
    this.softBatch = new SpriteBatch(this.softMat, null, 1000, { dynamic: true, shadows: false });
    this.softBatch.mesh.renderOrder = 2;
    this.scene.add(this.softBatch.mesh);
    this.particles = new Particles(A, 900);
    this.initGpuTimer();
    this.particles.quality = q.particles;
    this.chars = new CharDrawer(A);
    this.light = makeLightState();
  }

  applySettings(rebuild) {
    const s = this.settings;
    const v = (x, d) => (typeof x === "number" && x >= 0 && x <= 1 ? x : d);
    s.master = v(s.master, 0.8); s.music = v(s.music, 0.55); s.sfx = v(s.sfx, 0.8); s.amb = v(s.amb, 0.7);
    if (s.quality !== "auto" && !QUALITY[s.quality]) s.quality = "auto";
    Object.assign(this.audio.vol, { master: s.master, music: s.music, sfx: s.sfx, amb: s.amb });
    this.audio.applyVol();
    this.clock.speed = 14 / (+s.daylen || 14);
    if (rebuild) {
      const q = this.qualityFor();
      const key = JSON.stringify(q);
      if (key !== this.qKey) {
        this.qKey = key;
        this.renderer.setQuality(q);
        this.applyLights(q);
        this.particles.quality = q.particles;
        if (this.chunks.radius !== q.radius) { this.chunks.radius = q.radius; this.stream.key = -1; }
        this.fps.grace = Math.max(this.fps.grace, 5);
      }
    }
    writeSettings(s);
  }

  // fewer point lights on weaker machines: every light costs in every lit pixel
  applyLights(q) {
    const pool = this.renderer.pool, n = Math.min(pool.length, q.lights ?? pool.length);
    for (let i = 0; i < pool.length; i++) pool[i].visible = i < n;
    this.lightN = n;
  }

  // ---------------- modes ----------------
  toTitle(first) {
    this.mode = "title";
    this.ui.hud?.remove(); this.ui.hud = null; this.ui.prompt?.remove();
    this.ui.closeDialog(true); this.ui.closeAlmanac(); this.ui.closeMap(); this.ui.closeMenu();
    const sv = loadSave();
    this.titleT = 0;
    this.clock.t = 8.1 / 24;
    const v = this.startVillage;
    this.titleCam = { x: v.x + 0.5, z: v.y + 3 };
    this.ui.showTitle({
      hasSave: !!sv, count: this.entries.length,
      onBegin: () => this.begin(null), onContinue: () => this.begin(sv), onNew: () => { clearSave(); this.begin(null); },
    });
    this.musicCur = "mus_title";
    this.audio.setMusic("mus_title", 1);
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
      for (const p of this.npcs.list) p.mem = { met: false, friend: 0, visits: 0, lastDay: -1, practised: false };
      for (const [i, m] of Object.entries(sv.mem || {})) { const p = this.npcs.list[+i]; if (p) Object.assign(p.mem, m); }
      // a save from a different world, or a spot that is now inside a wall, starts at the village
      const W = this.world, ok = sv.seed === SEED && sv.x > 1 && sv.z > 1 && sv.x < W.W - 2 && sv.z < W.H - 2 && !W.blocked(Math.floor(sv.x), Math.floor(sv.z));
      this.player.place(ok ? sv.x : this.start.x + 0.5, ok ? sv.z : this.start.y + 0.5);
    } else {
      for (const p of this.npcs.list) p.mem = { met: false, friend: 0, visits: 0, lastDay: -1, practised: false };
      this.clock.t = 8.2 / 24; this.clock.day = 1;
      this.player.place(this.start.x + 0.5, this.start.y + 0.5);
      this.state.attuned.add(this.startVillage.id);
      this.state.visited.add(this.startVillage.id);
    }
    this.applySettings(false);
    this.particles.clear();
    this.animals = []; this.animT = 0;
    this.stream.key = -1; this.stream.urgent = true;
    this.holdFade = 2.5;
    this.ui.buildHUD();
    this.lastSettle = null;
    this.camFocus.set(this.player.x, this.player.y, this.player.z);
    this.saveT = 20;
    this.fade = 1;
    this.fps.grace = Math.max(this.fps.grace, 3);
    const how = this.input.device === "touch" ? "Drag on the left to walk, tap Talk to meet someone, List shows every practice in the world."
      : this.input.device === "pad" ? "Left stick walks, A meets someone, Y shows every practice in the world."
      : "Walk with WASD. Press E to meet someone. L shows every practice in the world.";
    if (!sv) setTimeout(() => this.mode === "play" && this.ui.toast("Welcome", how, this.ui.kit.icon("heart", 24)), 1200);
    this.musicCur = null; this.musicT = 0;
    this.updateMusic(0, true);
  }

  save() {
    if (this.mode !== "play" || !this.npcs) return;
    const mem = {};
    for (const p of this.npcs.list) if (p.mem && p.mem.met) mem[p.i] = p.mem;
    const ok = writeSave({
      v: 1, seed: SEED, x: this.player.x, z: this.player.z, t: this.clock.t, day: this.clock.day,
      discovered: [...this.state.discovered], practised: [...this.state.practised], attuned: [...this.state.attuned], visited: [...this.state.visited],
      waypoint: this.state.waypoint, mem,
    });
    if (!ok && !this.saveWarned) {
      this.saveWarned = true;
      this.ui.toast("Could not save", "This browser is not letting the game store your progress (private mode or full storage).", this.ui.kit.icon("heart", 24));
    }
  }

  locate(entry) {
    const p = this.npcs.byEntry.get(entry.i);
    if (!p) return null;
    const s = this.world.settlements[p.s];
    return { x: p.wx, y: p.wy, village: this.villageName(s), npcName: p.name, s: s.id };
  }
  setWaypoint(loc) { this.state.waypoint = { x: loc.x, y: loc.y, village: loc.village }; }

  // teleport behind a held fade: the screen stays dark while the nearby chunks stream in over a
  // few frames (instead of one long freeze), then fades up
  fastTravel(s) {
    this.fade = 1;
    this.holdFade = 2.5;
    this.player.place(s.x + 0.5, s.y + 1.5);
    this.camFocus.set(this.player.x, this.player.y, this.player.z);
    this.camLead = null;
    this.particles.clear();
    this.animals = []; this.animT = 0;
    this.lastSettle = undefined;
    this.stream.key = -1; this.stream.urgent = true;
    this.fps.grace = Math.max(this.fps.grace, 3);
    this.audio.sfx("sfx_discovery_alt", 0.6);
  }

  // are the chunks under and just around/above the camera in place?
  nearReady(fx, fz) {
    const W = this.world, C = this.chunks, cx = Math.floor(fx / CHUNK), cy = Math.floor(fz / CHUNK);
    for (let dy = -2; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= W.CW || y >= W.CH) continue;
      if (!C.chunks.has(C.key(x, y))) return false;
    }
    return true;
  }

  // stream chunks around (fx, fz). Only does work when the focus chunk changes or chunks are
  // still missing, and builds one chunk per frame while walking so no frame takes the hit of
  // several (a held fade after a teleport allows a bigger budget).
  streamChunks(fx, fz) {
    const S = this.stream;
    const key = Math.floor(fx / CHUNK) * 65536 + Math.floor(fz / CHUNK);
    if (key === S.key && S.missing === 0) return;
    S.key = key;
    const budget = S.urgent ? 12 : 0;
    S.missing = this.chunks.update(fx, fz, budget);
    if (S.missing === 0) S.urgent = false;
  }

  // ---------------- interaction ----------------
  findTarget() {
    const P = this.player;
    const fx = P.dir === "side" ? (P.flip ? -1 : 1) : 0, fz = P.dir === "down" ? 1 : P.dir === "up" ? -1 : 0;
    const px = P.x + fx * 0.6, pz = P.z + fz * 0.6;
    const npc = this.npcs.nearestTo(px, pz, 1.35);
    if (npc) { this.tgtNpc.npc = npc; return this.tgtNpc; }
    // props: wayshrine, notice board, unattended stations
    const tx = Math.floor(px), tz = Math.floor(pz);
    const W = this.world;
    const ccx = Math.floor(tx / CHUNK), ccz = Math.floor(tz / CHUNK);
    let best = null, bd = 2.2 * 2.2;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cx = ccx + dx, cz = ccz + dz;
      if (cx < 0 || cz < 0 || cx >= W.CW || cz >= W.CH) continue;
      const list = W.chunkProps.get(cx + cz * W.CW);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!(p.kind === "wayshrine" || p.kind === "notice_board" || p.e >= 0)) continue;
        const ex = p.x + 0.5 - px, ez = p.y + 0.5 - pz, d = ex * ex + ez * ez;
        if (d < bd) { bd = d; best = p; }
      }
    }
    if (best) { this.tgtProp.prop = best; return this.tgtProp; }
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
      // hand the villager back to their own day
      try { this.npcs.decide(p); } catch { /* brain will re-plan on its next tick */ }
    }, 4300);
  }

  // ---------------- per-frame ----------------
  frame(now) {
    requestAnimationFrame(this.frameCb);
    if (this.paused || this.contextLost) { this.last = this.lastRaf = now; return; }
    // measure the display's refresh interval, then on 120/144/240 Hz screens only do a frame of
    // work every Nth refresh (steady 60 to 82 fps) so fast monitors do not cook laptops
    const raw = now - this.lastRaf;
    this.lastRaf = now;
    const VB = this.vsyncBuf;
    if (raw > 2 && raw < 40) { VB[this.vsyncI] = raw; this.vsyncI = (this.vsyncI + 1) % VB.length; if (this.vsyncC < VB.length) this.vsyncC++; }
    if ((this.vsyncT -= raw) <= 0 && this.vsyncC >= 30) {
      // the refresh interval is the low end of what rAF reports (long gaps are missed frames)
      this.vsyncT = 1000;
      const tmp = this.vsyncTmp;
      for (let i = 0; i < this.vsyncC; i++) tmp[i] = VB[i];
      const sorted = tmp.subarray(0, this.vsyncC).sort();
      this.vsync = sorted[Math.floor(this.vsyncC * 0.2)];
      const n = this.settings.fpscap === "off" ? 1 : Math.max(1, Math.floor(16.67 / this.vsync + 0.08));
      // change the divisor only when two readings in a row agree
      if (n === this.vsyncWant) this.vsyncN = n; else this.vsyncWant = n;
    }
    if (this.vsyncN > 1 && (++this.skipK % this.vsyncN) !== 0) return;
    let dt = (now - this.last) / 1000;
    this.last = now;
    // a long stall (tab switch, debugger, alt-tab) resumes gently instead of teleporting
    if (dt > 0.25) dt = 1 / 60; else if (dt > 0.1) dt = 0.1;
    if (dt <= 0) return;
    const t0 = performance.now();
    this.time += dt;
    U.uTime.value = this.time;
    this.input.setContext(this.mode, this.ui.open);
    this.input.poll(dt);
    if (this.mode === "title") this.updateTitle(dt);
    else if (this.mode === "play") this.updatePlay(dt);
    this.drawWorld(dt);
    // stream chunks after the frame is submitted, so the GPU is already drawing while we build
    // (one chunk per frame), a little ahead of where the player is heading
    const P = this.player, play = this.mode === "play";
    this.streamChunks(this.camFocus.x + (play ? P.vx * 0.6 : 0), this.camFocus.z + (play ? P.vz * 0.6 : 0));
    this.input.endFrame();
    this.adaptQuality(dt, performance.now() - t0);
  }

  // ---- GPU timer (where the browser offers it) for an honest read of GPU load ----
  initGpuTimer() {
    try {
      const gl = this.renderer.r.getContext();
      const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      if (!ext) return;
      this.gt = { gl, ext, q: [], free: [], active: null };
      for (let i = 0; i < 4; i++) this.gt.free.push(gl.createQuery());
    } catch { this.gt = null; }
  }
  gpuBegin() {
    const T = this.gt;
    if (!T) return;
    this.gpuPoll();
    if (T.active || !T.free.length) return;
    try { const q = T.free.pop(); T.gl.beginQuery(T.ext.TIME_ELAPSED_EXT, q); T.active = q; } catch { this.gt = null; }
  }
  gpuEnd() {
    const T = this.gt;
    if (!T || !T.active) return;
    try { T.gl.endQuery(T.ext.TIME_ELAPSED_EXT); T.q.push(T.active); T.active = null; } catch { this.gt = null; }
  }
  // collect finished timings (they arrive a frame or two late)
  gpuPoll() {
    const T = this.gt, gl = T.gl;
    try {
      while (T.q.length && gl.getQueryParameter(T.q[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = T.q.shift();
        const disjoint = gl.getParameter(T.ext.GPU_DISJOINT_EXT);
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        T.free.push(q);
        if (!disjoint) { this.fps.gpu += ns / 1e6; this.fps.gpuN++; this.gpuMs = ns / 1e6; }
      }
    } catch { this.gt = null; }
  }

  // Auto quality. In 2 s windows: when more than a fifth of frames miss their slot (or the GPU
  // is nearly saturated) for two windows running, drop a level. If the GPU timer shows plenty of
  // headroom and our own CPU work is small, missed frames are someone else's (another app, the
  // compositor) and lowering our quality would not help, so we hold. After 20 s of comfortable
  // frames try one level up, but never back to a level that already failed twice.
  adaptQuality(dt, cpuMs) {
    const f = this.fps;
    const reset = () => { f.win = 0; f.n = 0; f.bad = 0; f.cpu = 0; f.gpu = 0; f.gpuN = 0; };
    if (this.settings.quality !== "auto") { reset(); return; }
    // ignore the moments that are slow by design: after a quality change (shaders recompile),
    // a teleport, or while a burst of chunks streams in behind the fade
    if (f.grace > 0 || this.stream.urgent || this.holdFade > 0) { f.grace -= dt; reset(); return; }
    const slot = this.vsync * this.vsyncN;
    f.win += dt; f.n++; f.cpu += cpuMs;
    if (dt * 1000 > slot * 1.45 || cpuMs > slot * 0.9) f.bad++;
    if (f.win < 2) return;
    const badR = f.bad / Math.max(1, f.n), gpu = f.gpuN ? f.gpu / f.gpuN : -1, cpu = f.cpu / Math.max(1, f.n);
    reset();
    const notUs = gpu >= 0 && gpu < slot * 0.45 && cpu < slot * 0.5;
    const hotNow = (badR > 0.2 && !notUs) || gpu > slot * 0.92;
    f.hot = hotNow ? f.hot + 1 : 0;
    const hot = f.hot >= 2 || (hotNow && badR > 0.6 && !notUs);
    if (hot && f.level < LEVELS.length - 1) {
      f.hot = 0;
      f.fails[f.level]++;
      f.level++; f.good = 0;
      this.onAutoLevel("lower", badR, gpu);
      return;
    }
    const comfy = badR < 0.03 && (gpu < 0 ? true : gpu < slot * 0.4);
    f.good = comfy ? f.good + 2 : 0;
    if (f.good >= 20 && f.level > 0 && f.fails[f.level - 1] < 2) {
      f.level--; f.good = 0;
      this.onAutoLevel("raise", badR, gpu);
    }
  }
  onAutoLevel(dir, badR, gpu) {
    console.log(`[quality] ${dir} to ${LEVELS[this.fps.level]} (missed ${(badR * 100) | 0}%, gpu ${gpu < 0 ? "n/a" : gpu.toFixed(1) + " ms"})`);
    this.settings.autoLevel = this.fps.level;
    this.applySettings(true);
  }

  updateTitle(dt) {
    this.titleT += dt;
    const v = this.startVillage;
    const t = this.titleT;
    // slow, gentle drift across the village
    const fx = v.x + 0.5 + Math.sin(t * 0.03) * 12, fz = v.y + 3 + Math.sin(t * 0.021 + 1) * 4;
    this.camFocus.set(fx, this.world.surface(Math.floor(fx), Math.floor(fz)), fz);
    // bright, early morning: long soft sun shafts, the village waking up
    this.clock.t = (8.1 + Math.sin(t * 0.015) * 0.25) / 24;
    this.player.x = fx; this.player.z = fz;
    this.weather.raining = false; this.weather.rain = 0;
    this.npcs.update(dt, this.player, this.clock, this.weather, this.particles);
    this.ambience(dt, null);
    if (this.ui.open === "map") this.mapView.draw(this.time);
    // petals drifting over the title
    if (Math.random() < dt * 2.5) this.particles.emit(Math.random() < 0.5 ? "petal" : "leaf", fx + (Math.random() - 0.5) * 30, this.camFocus.y + 6 + Math.random() * 3, fz + (Math.random() - 0.7) * 16);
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
      // gamepad stick pans the map too
      if (inp.ax || inp.ay) { mv.cx += inp.ax * sp; mv.cy += inp.ay * sp; }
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
      // only touch the prompt DOM when what it says could have changed
      const who = t ? (t.type === "npc" ? t.npc : t.prop) : null;
      this.promptT -= dt;
      if (who !== this.promptFor || this.promptT <= 0) {
        this.promptFor = who; this.promptT = 0.5;
        if (t && t.type === "npc") {
          const p = t.npc;
          const known = p.mem.met;
          ui.setPrompt(p.companion ? `Talk to ${p.name}` : known ? `Talk to ${p.name}` : `Meet ${p.name}`, p.companion ? "" : known ? p.entry.who : "someone new");
        } else if (t && t.type === "prop") {
          const k = t.prop.kind;
          ui.setPrompt(k === "wayshrine" ? (this.state.attuned.has(t.prop.s) ? "Wayshrine" : "Attune wayshrine") : k === "notice_board" ? "Read notice board" : "Look at workplace", "");
        } else ui.setPrompt(null);
      }
      if (t && inp.pressed("KeyE")) {
        // copy: the target objects are reused every frame
        const it = t.type === "npc" ? { type: "npc", npc: t.npc } : { type: "prop", prop: t.prop };
        this.interact(it); ui.setPrompt(null); this.promptFor = undefined;
      }
    } else if (this.promptFor !== null) { ui.setPrompt(null); this.promptFor = null; this.target = null; }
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
    // HUD: a few times a second is plenty for a clock and a place name
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.2;
      const biome = BIOME_NAMES[this.world.biomeAt(Math.floor(P.x), Math.floor(P.z))];
      const night = this.clock.night, st = this.hudState;
      st.day = this.clock.day; st.time = this.clock.label(); st.weather = this.weather.raining ? "rain" : night > 0.5 ? "moon" : "sun";
      st.place = s ? s.name : biome; st.placeCat = s ? s.cat : -1; st.biome = biome; st.found = this.state.discovered.size; st.total = this.entries.length;
      ui.updateHUD(st);
    }
    // minimap: wait while chunks are streaming (those frames already pay for a build)
    // and only when the player has moved a map pixel, or now and then for the villager dots
    this.miniT = (this.miniT || 0) - dt;
    const mpx = Math.round(P.x), mpz = Math.round(P.z), movedPx = mpx !== this.miniX || mpz !== this.miniZ;
    if (ui.miniCtx && ((this.miniT <= 0 && movedPx) || this.miniT <= -0.45) && (this.stream.missing === 0 || this.miniT < -0.6)) {
      this.miniT = 0.15; this.miniX = mpx; this.miniZ = mpz;
      this.mapView.drawMini(ui.miniCtx, this.time);
    }
    if (ui.open === "map") this.mapView.draw(this.time);
    // autosave
    this.saveT -= dt;
    if (this.saveT <= 0) { this.saveT = 30; this.save(); }
    // camera: critically damped follow with a look-ahead that itself eases in and out, so
    // starting, stopping and turning never jerk the view. Frame-rate independent.
    const L = this.camLead || (this.camLead = { x: 0, z: 0 });
    const kl = 1 - Math.exp(-dt * 3.2);
    L.x += (P.vx * 0.42 - L.x) * kl; L.z += (P.vz * 0.32 - L.z) * kl;
    const k = 1 - Math.exp(-dt * 7);
    this.camFocus.x += (P.x + L.x - this.camFocus.x) * k;
    this.camFocus.z += (P.z + L.z - this.camFocus.z) * k;
    this.camFocus.y += (P.y - this.camFocus.y) * (1 - Math.exp(-dt * 4));
    this.ambience(dt, s);
    this.updateMusic(dt, false, s);
  }

  // Music follows where you are and the hour: lively in towns by day, wandering tune in the
  // wilds, the calm fireside loop after dark. Changes wait a few seconds so brushing past a
  // village edge does not flip tracks, and every change is a slow crossfade.
  updateMusic(dt, force, s) {
    this.musicT -= dt;
    if (!force && this.musicT > 0) return;
    this.musicT = 1;
    const P = this.player;
    if (s === undefined) s = this.world.settlementAt(Math.floor(P.x), Math.floor(P.z));
    const night = this.clock.night, rain = this.weather.rain;
    let want, level;
    if (night > 0.55) { want = "mus_village_2"; level = s ? 0.9 : 0.65; }
    else if (s && s.camp) { want = "mus_village_2"; level = 0.85; }
    else if (s) { want = hash(s.id, 3, 5) < 0.6 ? "mus_village_1" : "mus_village_3"; level = 1; }
    else { want = "mus_village_3"; level = 0.7; }
    level *= 1 - rain * 0.25;
    if (want !== this.musicCur && !force) {
      if (this.musicPend !== want) { this.musicPend = want; this.musicPendT = 0; return; }
      if ((this.musicPendT += 1) < 3) return;
    }
    this.musicCur = want; this.musicPend = null;
    this.audio.setMusic(want, level);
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
        if (!this.workProps) {
          // workplaces per settlement, indexed once instead of scanning every prop every 2 s
          this.workProps = new Map();
          for (const p of W.props) if (p.e >= 0) { let l = this.workProps.get(p.s); if (!l) this.workProps.set(p.s, (l = [])); l.push(p); }
        }
        const props = this.workProps.get(s.id) || [];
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
    if (this.holdFade > 0) {
      // stay dark until the ground under the camera exists, then fade up while the rest streams
      this.holdFade -= dt;
      this.fade = 1;
      if (this.nearReady(this.camFocus.x, this.camFocus.z)) this.holdFade = 0;
    } else if (this.fade > 0) { this.fade = Math.max(0, this.fade - dt * 1.5); }
    cu.uFade.value = this.fade;
    // title: the world sits softly out of focus behind the logo; it snaps sharp when you start
    const blurTarget = this.mode === "title" && !this.ui?.open?.match?.(/map/) ? 0.9 : 0;
    cu.uBlurAll.value += (blurTarget - cu.uBlurAll.value) * Math.min(1, dt * 2.5);
    // point lights: nearest emitters at night
    this.updateLights(night);
    // particles + ambient life
    this.ambientParticles(dt, night);
    this.particles.update(dt, this.weather.wind, (x, z) => this.world.surface(Math.floor(x), Math.floor(z)));
    // dynamic sprites
    const db = this.dynBatch;
    db.clear();
    this.softBatch.clear();
    this.particles.draw(db, night, this.softBatch);
    this.softBatch.commit();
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
    // speech bubbles: pooled records, no garbage per frame
    const says = this.says, pool = this.sayPool;
    says.length = 0;
    let used = 0;
    const take = () => pool[used] || (pool[used] = { text: "", x: 0, y: 0, d: 0, plate: false, sub: "" });
    for (const p of npcs) {
      if (p.hidden) continue;
      this.chars.draw(cb, { anim: p.anim, animT: p.animT + p.i * 0.37, flip: p.flip, x: p.x, y: p.y, z: p.z, pal: p.i + 1, hairStyle: p.hairStyle, hat: p.hat, alpha: p.alpha });
      if (p.say) {
        const d = (p.x - P.x) ** 2 + (p.z - P.z) ** 2;
        if (d < 200) {
          this.project(p.x, p.y + 2.1, p.z, this.tmpP);
          const b = take(); used++;
          b.text = p.say; b.x = this.tmpP.x; b.y = this.tmpP.y; b.d = d; b.plate = false; b.sub = "";
          says.push(b);
        }
      }
    }
    // keep only the nearest few speech bubbles, and never let two overlap
    if (says.length > 1) says.sort(bySayDist);
    const kept = this.kept;
    kept.length = 0;
    for (let i = 0; i < says.length && kept.length < 4; i++) {
      const b = says[i];
      let clash = false;
      for (let j = 0; j < kept.length; j++) if (Math.abs(kept[j].x - b.x) < 150 && Math.abs(kept[j].y - b.y) < 34) { clash = true; break; }
      if (!clash) kept.push(b);
    }
    // nameplate for the targeted villager
    if (this.target && this.target.type === "npc" && this.mode === "play" && !this.ui.open) {
      const p = this.target.npc;
      this.project(p.x, p.y + 1.85, p.z, this.tmpP);
      const b = take(); used++;
      b.plate = true; b.text = p.name; b.sub = p.mem.met && p.entry ? p.entry.who : ""; b.x = this.tmpP.x; b.y = this.tmpP.y; b.d = 0;
      kept.push(b);
    }
    if (this.mode !== "play") kept.length = 0;
    this.ui.bubbles(kept);
    cb.commit();
    this.gpuBegin();
    R.render();
    this.gpuEnd();
  }

  // world -> CSS pixels without allocating (same maths as Renderer.project)
  project(x, y, z, out) {
    const R = this.renderer, v = this.tmpV.set(x, y, z).project(R.camera);
    const o = R.compMat.uniforms.uOff.value;
    out.x = ((v.x * 0.5 + 0.5) * R.rw - R.margin - o.x) * R.scale;
    out.y = ((-v.y * 0.5 + 0.5) * R.rh - R.margin + o.y) * R.scale;
    out.z = v.z;
    return out;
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
    const cand = this.lightCand;
    cand.length = 0;
    const lights = this.chunks.lights;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      const d = (l.x - tx) ** 2 + (l.z - tz - 3) ** 2;
      if (d < 26 * 26) { l._d = d; cand.push(l); }
    }
    if (cand.length > 1) cand.sort(byLightDist);
    const n = this.lightN ?? pool.length;
    for (let i = 0; i < pool.length; i++) {
      const pl = pool[i], l = i < n ? cand[i] : null;
      if (!l) { pl.intensity = 0; continue; }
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
      <p><b>Fonts</b>: <a href="https://fonts.google.com/specimen/Atkinson+Hyperlegible+Next" target="_blank" rel="noopener">Atkinson Hyperlegible Next</a> by the Braille Institute (SIL Open Font License 1.1), and <a href="https://fonts.google.com/specimen/Pixelify+Sans" target="_blank" rel="noopener">Pixelify Sans</a> by Stefie Justprince (SIL Open Font License 1.1), both via Google Fonts.</p>
      <p><b>Music and sound</b> (all CC0, thank you):<br>
      Sound effects from <a href="https://kenney.nl" target="_blank" rel="noopener">Kenney</a> (Impact Sounds, Interface Sounds, RPG Audio, Music Jingles).<br>
      Music by MintoDog, RandomMind and Trex0n on <a href="https://opengameart.org" target="_blank" rel="noopener">OpenGameArt</a>.<br>
      Sounds by rubberduck, themightyglider, VishwaJai, StarNinjas, isaiah658, Wolfgang_, Kresiek The Furry, Bashar3A and PagDev on OpenGameArt.<br>
      Ocean, river and market recordings by Joseph SARDIN, <a href="https://bigsoundbank.com" target="_blank" rel="noopener">BigSoundBank</a>.<br>
      Full per-file list in the project README.</p>
      <p>The villagers' names, schedules and conversations are generated on your computer. Nothing you do here is sent anywhere.</p>`;
  }
}

const bySayDist = (a, b) => a.d - b.d;
const byLightDist = (a, b) => a._d - b._d;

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
  const msg = String((e && e.message) || e).replace(/[<>&]/g, "");
  const gl = /webgl|context/i.test(msg);
  game.fatal(gl ? "Your graphics driver would not start the 3D view." : "Something went wrong while building the world.",
    gl ? "Try switching on hardware acceleration in your browser settings, or another browser." : msg + "<br>Reloading the page usually helps.");
});
