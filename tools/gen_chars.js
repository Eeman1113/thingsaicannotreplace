// Character atlas generator: index-encoded villager bodies, hair/hat overlays, palettes, animals, preview.
// Run: node tools/gen_chars.js
// Outputs: assets/chars.png/json, assets/chars_overlay.png/json, assets/chars_palettes.json,
//          assets/chars_animals.png/json, assets/preview/chars_preview.png
"use strict";
const fs = require("fs");
const path = require("path");
const P = require("./pixel.js");
const D = require("./char_decode.js");
const PAL = require("./chars/palettes.js");
const A = require("./chars/acts.js");
const O = require("./chars/overlays.js");
const AN = require("./chars/animals.js");

const ROOT = path.join(__dirname, "..");
const OUT = (f) => path.join(ROOT, "assets", f);
fs.mkdirSync(OUT("preview"), { recursive: true });

// ---------------------------------------------------------------- palettes
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const group = (g) => Object.values(g).map((r) => r.map(rgb));
const palettes = {
  skin: group(PAL.skin), hair: group(PAL.hair), cloth: group(PAL.cloth), shoes: group(PAL.shoes),
  fixed: Object.fromEntries(Object.entries(PAL.fixed).map(([k, r]) => [k, r.map(rgb)])),
  names: { skin: Object.keys(PAL.skin), hair: Object.keys(PAL.hair), cloth: Object.keys(PAL.cloth), shoes: Object.keys(PAL.shoes) },
  notes: "Each ramp = 4 [r,g,b] dark->light. Parts: 0 outline,1 skin,2 hair,3 shirt,4 trousers,5 shoes,6 apron/vest/headwear,7 eyes,8 wood/straw,9 metal,10 accent,11 white,12 leaf green (extension; used by plant/flower_crown). Part 5 may use 'shoes' ramps (or any cloth). Part 6 on the body is an apron/bib/belt panel: give it the shirt ramp to hide it, the trousers ramp for overalls, or any cloth for an apron.",
};
fs.writeFileSync(OUT("chars_palettes.json"), JSON.stringify(palettes));

// ---------------------------------------------------------------- body sheet
const ALL = { ...A.LOCO, ...A.ACTS };
const CELL = 32, SHEET_W = 512;
const anims = {}, head = {}, frames = {};
let cx = 0, cy = 0;
for (const [name, a] of Object.entries(ALL)) {
  const w = a.n * CELL;
  if (cx + w > SHEET_W) { cx = 0; cy += CELL + 1; }
  anims[name] = { x: cx, y: cy, frames: a.n, fps: a.fps };
  frames[name] = [];
  head[name] = [];
  for (let i = 0; i < a.n; i++) {
    const f = a.fn(i);
    frames[name].push(f);
    head[name].push([f.head[0], f.head[1], f.head[2]]);
  }
  cx += w + 1;
}
const sheetH = Math.ceil((cy + CELL) / 16) * 16;
const sheet = new P.Buf(SHEET_W, sheetH);
for (const [name, fr] of Object.entries(frames)) fr.forEach((f, i) => sheet.sprite(f.cv.encode(), anims[name].x + i * CELL, anims[name].y));
P.save(sheet, OUT("chars.png"));
fs.writeFileSync(OUT("chars.json"), JSON.stringify({
  image: "chars.png", w: SHEET_W, h: sheetH, cell: CELL, ax: 16, ay: 30, anims, head,
  encoding: "index: R = part*16+8, G = shade*64+32 (shade 0 dark..3 light), B = 0. See chars_palettes.json.",
  headAnchor: "head[anim][frame] = [hx, hy, facing]: top-centre of the head (hy = top outline row, head interior spans hx-5..hx+4). Place overlay so its (ax,ay) lands on (hx,hy). Side anims face right; mirror body and overlays about their anchors for left.",
}));

// ---------------------------------------------------------------- overlays
const hairs = O.renderSet(O.HAIRS), hats = O.renderSet(O.HATS);
const OC = O.CELL, ovRows = Object.keys(hairs).length + Object.keys(hats).length, OPR = 5; // 5 styles (15 cells) per row
const ovW = OPR * 3 * (OC + 1), ovH = Math.ceil(ovRows / OPR) * (OC + 1);
const ov = new P.Buf(Math.ceil(ovW / 16) * 16, Math.ceil(ovH / 16) * 16);
const ovJson = { image: "chars_overlay.png", w: ov.w, h: ov.h, cell: OC, ax: O.AX, ay: O.AY, hair: {}, hats: {} };
let k = 0;
const place = (kind, name, set) => {
  const bx = (k % OPR) * 3 * (OC + 1), by = Math.floor(k / OPR) * (OC + 1);
  const e = {};
  ["down", "up", "side"].forEach((v, j) => { ov.sprite(set[v].encode(), bx + j * (OC + 1), by); e[v] = { x: bx + j * (OC + 1), y: by }; });
  if (kind === "hats") e.hidesHair = O.HIDES_HAIR.includes(name);
  ovJson[kind][name] = e;
  k++;
};
for (const [n, s] of Object.entries(hairs)) place("hair", n, s);
for (const [n, s] of Object.entries(hats)) place("hats", n, s);
P.save(ov, OUT("chars_overlay.png"));
fs.writeFileSync(OUT("chars_overlay.json"), JSON.stringify(ovJson));

// ---------------------------------------------------------------- animals (normal colors)
const animalFrames = {};
for (const n of AN.LIST) {
  animalFrames[n + "_idle"] = { fps: 2, fr: [0, 1].map((i) => AN.frame(n, "idle", i)) };
  animalFrames[n + "_walk"] = { fps: n === "bee_swarm" || n === "butterfly" ? 10 : n === "fish_jump" ? 8 : 6, fr: [0, 1, 2, 3].map((i) => AN.frame(n, "walk", i)) };
}
const AW = 512, sprites = {};
let ax = 0, ay = 0, rowH = 0;
for (const [name, a] of Object.entries(animalFrames)) {
  const fw = a.fr[0].w, fh = a.fr[0].h, w = fw * a.fr.length;
  if (ax + w > AW) { ax = 0; ay += rowH + 1; rowH = 0; }
  const anc = AN.anchor(name.replace(/_(idle|walk)$/, ""), a.fr[0]);
  sprites[name] = { x: ax, y: ay, w: fw, h: fh, ax: anc[0], ay: anc[1], frames: a.fr.length, fps: a.fps };
  ax += w + 1; rowH = Math.max(rowH, fh);
}
const animH = Math.ceil((ay + rowH) / 16) * 16, asheet = new P.Buf(AW, animH);
for (const [name, a] of Object.entries(animalFrames)) a.fr.forEach((f, i) => asheet.sprite(f, sprites[name].x + i * sprites[name].w, sprites[name].y));
P.save(asheet, OUT("chars_animals.png"));
fs.writeFileSync(OUT("chars_animals.json"), JSON.stringify({ image: "chars_animals.png", w: AW, h: animH, sprites }));

// ---------------------------------------------------------------- preview
const pal = palettes;
const rnd = P.rng(7);
const pickI = (n) => Math.floor(rnd() * n);
const hairNames = Object.keys(hairs), hatNames = Object.keys(hats);
const villager = (anim, fi, look) => {
  const f = frames[anim][fi], set = D.makeSet(pal, look.c);
  const b = D.decode(f.cv.encode(), set);
  const facing = f.head[2];
  if (look.hair && !(look.hat && O.HIDES_HAIR.includes(look.hat))) D.overlay(b, D.decode(hairs[look.hair][facing].encode(), set), f.head, [O.AX, O.AY]);
  if (look.hat) D.overlay(b, D.decode(hats[look.hat][facing].encode(), set, { hat: true }), f.head, [O.AX, O.AY]);
  return b;
};
const looks = [];
for (let v = 0; v < 16; v++) {
  const c = D.randomChoice(pal, rnd);
  const r = rnd(); c.extra = r < 0.4 ? c.shirt : r < 0.6 ? c.pants : c.extra;
  looks.push({ c, hair: hairNames[v % hairNames.length], hat: v % 3 === 1 ? hatNames[pickI(hatNames.length)] : v % 5 === 3 ? hatNames[(v * 3) % hatNames.length] : null });
}
const bg = [[58, 110, 52], [64, 118, 56]];
const items = [];
const showAnims = ["idle_down", "walk_down", "idle_side", "walk_side", "idle_up", "walk_up", "sit_down", "run_side"];
looks.forEach((l, v) => {
  const an = showAnims[v % showAnims.length], fi = v % frames[an].length;
  items.push({ buf: villager(an, fi, l), scale: 3, label: (l.hat || l.hair).slice(0, 8) });
});
const s1 = P.sheet(items, { cols: 8, gap: 4, labelScale: 1, check: bg });
// 1x crowd strip
const crowd = new P.Buf(16 * 22 + 8, 36);
crowd.clear(bg[0]);
looks.forEach((l, v) => crowd.sprite(villager(["idle_down", "walk_side", "idle_side", "walk_down"][v % 4], v % 2, l), 4 + v * 22 - 6, 2));
// every act for villager 0 (numbered)
const hero = { c: { skin: 6, hair: 2, shirt: 13, pants: 29, shoes: 0, extra: 23 }, hair: "short", hat: null };
const actItems = [];
for (const name of Object.keys(ALL)) frames[name].forEach((_, i) => actItems.push({ buf: P.crop(villager(name, i, hero), 0, 0, 32, 32), scale: 2, label: i === 0 ? name.slice(0, 11) : String(i) }));
const s2 = P.sheet(actItems, { cols: 18, gap: 2, labelScale: 1, check: bg });
const aniItems = [];
for (const [n, a] of Object.entries(animalFrames)) a.fr.forEach((f, i) => aniItems.push({ buf: f, scale: 2, label: i === 0 ? n.replace("_walk", " w").replace("_idle", "").slice(0, 10) : String(i) }));
const s3 = P.sheet(aniItems, { cols: 18, gap: 2, labelScale: 1, check: bg });
// scale reference: villager next to animals at 1x and 2x
const ref = new P.Buf(400, 44);
ref.clear(bg[0]);
let rx = 2;
ref.sprite(villager("idle_side", 0, looks[2]), rx - 8, 8); rx += 20;
for (const n of ["horse", "cow", "camel", "yak", "reindeer", "donkey", "sheep", "goat", "pig", "dog", "cat", "chicken", "duck", "falcon_perch"]) {
  const f = animalFrames[n + "_idle"].fr[0], sp = sprites[n + "_idle"];
  ref.sprite(f, rx, 38 - sp.ay); rx += f.w - 4;
}
const final = P.sheet([{ buf: s1, label: "villagers (random palettes / hair / hats)" }, { buf: crowd, scale: 3, label: "1x crowd (x3)" }, { buf: ref, scale: 2, label: "scale vs person (x2)" }, { buf: s2, label: "every animation - one villager" }, { buf: s3, label: "animals" }], { cols: 1, gap: 8, labelScale: 2 });
P.save(final, OUT("preview/chars_preview.png"));
console.log("chars.png", SHEET_W, sheetH, "anims", Object.keys(anims).length, "| overlay", ov.w, ov.h, "hair", hairNames.length, "hats", hatNames.length, "| animals", AW, animH, "| preview", final.w, final.h);
