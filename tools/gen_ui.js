// UI art generator for "Things AI Cannot Replace".
// Writes: assets/logo.png, assets/logo_glow.png, assets/ui.png + ui.json, assets/font.png + font.json,
//         assets/favicon.png, assets/icon-192.png, assets/icon-512.png, assets/preview/ui_preview.png
// Run: node tools/gen_ui.js   (deterministic; modules live in tools/ui/)
"use strict";
const fs = require("fs");
const path = require("path");
const { P, rgba, hex, OUT, PREV } = require("./ui/engine.js");
const { CAT_IDS, catIcon } = require("./ui/icons.js");
const { buildLogo } = require("./ui/logo.js");
const F = require("./ui/font.js");
const K = require("./ui/kit.js");
const { renderIcon } = require("./ui/engine.js");

// ---------------------------------------------------------------- font
const { buf: fontBuf, json: fontJson } = F.buildFont();
const font = { json: fontJson, atlas: fontBuf };
P.save(fontBuf, path.join(OUT, "font.png"));
fs.writeFileSync(path.join(OUT, "font.json"), JSON.stringify(fontJson, (k, v) => (/[\u2014\u2015]/.test(k) ? undefined : v))); // no em dash in shipped JSON

// ---------------------------------------------------------------- logo
const { logo, glow } = buildLogo();
P.save(logo, path.join(OUT, "logo.png"));
P.save(glow, path.join(OUT, "logo_glow.png"));

// ---------------------------------------------------------------- sprites
const sprites = []; // { name, buf, meta }
const add = (name, buf, meta = {}) => sprites.push({ name, buf, meta });

const pp = K.panelParchment(); add("panel_parchment", pp.buf, { slice: pp.slice });
const pg = K.panelGlass(); add("panel_glass", pg.buf, { slice: pg.slice });
for (const st of ["normal", "hover", "pressed"]) { const b = K.button(st); add("button_" + st, b.buf, { slice: b.slice, pad: b.pad }); }
const KEYS = ["W", "A", "S", "D", "E", "J", "M", "Q", "Esc", "Shift", "Tab", "Space"];
for (const k of KEYS) {
  const w = k.length === 1 ? 13 : Math.max(19, F.textWidth(k, font, "bold") + 8 + (k === "Space" ? 14 : 0));
  add("key_" + k.toLowerCase(), K.keycap(k, w, font, F.drawText, F.textWidth));
  add("key_" + k.toLowerCase() + "_down", K.keycap(k, w, font, F.drawText, F.textWidth, true));
}
add("prompt_e", K.promptBubble(font, F.drawText, F.textWidth), { ax: 9, ay: 20 });
add("heart", K.heartIcon("full")); add("heart_half", K.heartIcon("half")); add("heart_empty", K.heartIcon("empty"));
add("star", K.starIcon(false)); add("star_empty", K.starIcon(true));
add("check", K.checkIcon()); add("cross", K.crossIcon());
const mm = K.minimapFrame(); add("minimap_frame", mm.buf, { inner: mm.inner });
add("compass", K.compass(), { ax: 16, ay: 16 });
add("compass_needle", K.compassNeedle(), { ax: 3, ay: 11 });
add("cursor", K.cursorArrow(), { ax: 1, ay: 1 });
add("cursor_hand", K.cursorHand(), { ax: 4, ay: 1 });
add("dial_disc", K.dialDisc(), { ax: 20, ay: 20, note: "rotate: angle 0 = noon (sun up), PI = midnight" });
const df = K.dialFrame(); add("dial_frame", df.buf, { ax: 24, ay: 24, window: df.window, plaque: df.plaque });
const bf = K.barFrame(); add("bar_frame", bf.buf, { slice: bf.slice });
const bl = K.barFill(); add("bar_fill", bl.buf, { slice: bl.slice });
for (const w of Object.keys(K.WEATHER)) { add("weather_" + w, renderIcon(16, K.WEATHER[w]())); add("weather_" + w + "_32", renderIcon(32, K.WEATHER[w]())); }
for (const n of ["almanac", "map", "clock"]) { add("icon_" + n, renderIcon(16, K.ICON[n]())); add("icon_" + n + "_32", renderIcon(32, K.ICON[n]())); }
add("map_pin", renderIcon(11, K.ICON.pin(), { unit: 11, h: 15 }), { ax: 5, ay: 14 });
add("quest_marker", renderIcon(11, K.ICON.quest(), { unit: 11, h: 14 }), { ax: 5, ay: 13, fx: "glow" });
add("quest_done", renderIcon(11, K.ICON.quest_done(), { unit: 11, h: 14 }), { ax: 5, ay: 13, fx: "glow" });
for (const id of CAT_IDS) { add("cat_" + id, catIcon(id, 16)); add("cat_" + id + "_32", catIcon(id, 32)); }

// ---------------------------------------------------------------- pack (shelf, 1px gutter)
function pack(list, AW) {
  const order = [...list].sort((a, b) => b.buf.h - a.buf.h || b.buf.w - a.buf.w || (a.name < b.name ? -1 : 1));
  let x = 1, y = 1, rowH = 0;
  for (const s of order) {
    if (x + s.buf.w + 1 > AW) { x = 1; y += rowH + 1; rowH = 0; }
    s.x = x; s.y = y; x += s.buf.w + 1; rowH = Math.max(rowH, s.buf.h);
  }
  return Math.ceil((y + rowH + 1) / 16) * 16;
}
const AW = 256;
let AH = pack(sprites, AW);
const pow2 = (v) => 1 << Math.ceil(Math.log2(v));
AH = Math.max(AH, 16);
const atlas = new P.Buf(AW, pow2(AH));
const json = { image: "ui.png", w: atlas.w, h: atlas.h, sprites: {} };
for (const s of sprites) {
  atlas.sprite(s.buf, s.x, s.y);
  json.sprites[s.name] = { x: s.x, y: s.y, w: s.buf.w, h: s.buf.h, ...s.meta };
}
json.notes = {
  slice: "9-slice insets [left, top, right, bottom]; edges stretch along their axis, centre is flat (stretch or tile).",
  pad: "button content offset in px (pressed state sinks 2px).",
  keys: "key_<name> and key_<name>_down (pressed). Names: w a s d e j m q esc shift tab space.",
  cat: "cat_<id> is 16x16, cat_<id>_32 is 32x32, one per SPEC category id.",
  minimap_frame: "inner = transparent circle where the map shows (cx, cy, r in px).",
  dial: "draw dial_disc centred on dial_frame's anchor (24,24), rotated by time of day, then dial_frame on top: its plaque hides the lower half (write day/time text in plaque).",
};
P.save(atlas, path.join(OUT, "ui.png"));
fs.writeFileSync(path.join(OUT, "ui.json"), JSON.stringify(json, null, 1));

// ---------------------------------------------------------------- favicon / PWA icons
const fav = K.favicon();
P.save(fav, path.join(OUT, "favicon.png"));
const appIcon = (n) => {
  // opaque, square, maskable-safe: deep night background, emblem centred at ~70%
  const S = 32 * n, b = new P.Buf(S, S);
  b.clear([26, 22, 44]);
  const big = fav.scaled(Math.floor(n * 0.75));
  const o = Math.round((S - big.w) / 2);
  for (let y = 0; y < big.h; y++) for (let x = 0; x < big.w; x++) { const c = big.px[y * big.w + x]; if (c >>> 24) b.px[(y + o) * S + x + o] = c; }
  return b;
};
P.save(appIcon(6), path.join(OUT, "icon-192.png"));
P.save(appIcon(16), path.join(OUT, "icon-512.png"));

// ---------------------------------------------------------------- preview
const get = (n) => sprites.find((s) => s.name === n).buf;
const nine = (dst, src, sl, x0, y0, w, h) => {
  const [l, t, r, bm] = sl, sw = src.w, sh = src.h;
  const map = (v, total, a, b2, s) => (v < a ? v : v >= total - b2 ? s - (total - v) : a + Math.floor(((v - a) * (s - a - b2)) / Math.max(1, total - a - b2)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = map(x, w, l, r, sw), sy = map(y, h, t, bm, sh), c = src.px[sy * sw + sx];
    if (c >>> 24) P.blend(dst, x0 + x, y0 + y, P.unpack(c), (c >>> 24) / 255);
  }
};
const scene = (w, h, bg) => { const b = new P.Buf(w, h); b.clear(bg); return b; };
const comp = (dst, src, x, y) => { for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) { const c = src.px[j * src.w + i]; if (c >>> 24) P.blend(dst, x + i, y + j, P.unpack(c), (c >>> 24) / 255); } };
const label = (s) => s.toUpperCase().replace(/_/g, "-");
const items = [];

// logo on scenic-ish backgrounds
const sky = scene(logo.w + 16, logo.h + 12, [44, 52, 88]);
for (let y = 0; y < sky.h; y++) for (let x = 0; x < sky.w; x++) sky.pset(x, y, P.mix([40, 44, 86], [112, 84, 120], y / sky.h));
comp(sky, logo, 8, 6);
items.push({ buf: sky, scale: 3, label: "logo 3x" });
const meadow = scene(logo.w + 16, logo.h + 12, [118, 178, 86]); comp(meadow, logo, 8, 6);
const sand = scene(logo.w + 16, logo.h + 12, [232, 214, 172]); comp(sand, logo, 8, 6);
items.push({ buf: sky, scale: 1, label: "1x" }, { buf: meadow, scale: 1, label: "1x" }, { buf: sand, scale: 1, label: "1x" }, { buf: glow, scale: 1, label: "glow" });
const sheetLogo = P.sheet(items, { cols: 5, bg: [22, 20, 30] });

// UI composition demo: 9-sliced panels with text and buttons
const demo = scene(300, 150, [96, 150, 84]);
for (let y = 0; y < demo.h; y++) for (let x = 0; x < demo.w; x++) if (((x >> 4) + (y >> 4)) & 1) demo.pset(x, y, [104, 160, 90]);
nine(demo, get("panel_parchment"), pp.slice, 6, 6, 150, 92);
F.drawText(demo, 20, 20, "Brick Moulding", hex("#3a2230"), font, "bold");
F.drawText(demo, 20, 33, "Throws wet clay into a sanded", hex("#5a3a32"), font);
F.drawText(demo, 20, 44, "wooden mould by hand.", hex("#5a3a32"), font);
demo.sprite(get("cat_earth_32"), 118, 54);
nine(demo, get("button_normal"), [6, 6, 6, 7], 20, 64, 40, 18);
F.drawText(demo, 26, 68, "Learn", hex("#fff4d8"), font, "bold");
nine(demo, get("button_hover"), [6, 6, 6, 7], 64, 64, 50, 18);
F.drawText(demo, 70, 68, "Almanac", hex("#fff4d8"), font, "bold");
nine(demo, get("panel_glass"), pg.slice, 164, 6, 130, 50);
demo.sprite(get("heart"), 172, 14); demo.sprite(get("heart"), 185, 14); demo.sprite(get("heart_half"), 198, 14); demo.sprite(get("heart_empty"), 211, 14);
demo.sprite(get("star"), 232, 13); F.drawText(demo, 248, 15, "128/2000", hex("#fff4d8"), font, "bold");
demo.sprite(get("key_e"), 172, 32); F.drawText(demo, 188, 34, "Talk", hex("#d8f4ec"), font);
demo.sprite(get("key_j"), 214, 32); F.drawText(demo, 230, 34, "Journal", hex("#d8f4ec"), font);
comp(demo, get("minimap_frame"), 220, 70);
demo.sprite(get("dial_disc"), 164, 74); comp(demo, get("dial_frame"), 160, 70);
F.drawText(demo, 174, 100, "Day 3", hex("#3a2230"), font, "bold");
demo.sprite(get("prompt_e"), 136, 100); demo.sprite(get("map_pin"), 128, 116); demo.sprite(get("quest_marker"), 144, 114);
nine(demo, get("bar_frame"), bf.slice, 6, 104, 80, 9); nine(demo, get("bar_fill"), bl.slice, 9, 106, 50, 5);
demo.sprite(get("cursor_hand"), 100, 74); demo.sprite(get("cursor"), 92, 128);
demo.sprite(get("compass"), 100, 108);
const sheetDemo = P.sheet([{ buf: demo, scale: 3, label: "ui in use (9-slice stretch test) 3x" }], { bg: [22, 20, 30] });

// every atlas sprite, labelled
const it2 = sprites.filter((s) => !s.name.startsWith("cat_") && !s.name.endsWith("_down")).map((s) => ({ buf: s.buf, scale: s.buf.w > 40 ? 2 : 3, label: label(s.name.replace(/^(weather|icon)_/, "")) }));
const sheetKit = P.sheet(it2, { cols: 10, bg: [58, 50, 46] });
const it3 = [];
for (const id of CAT_IDS) { it3.push({ buf: get("cat_" + id), scale: 3, label: label(id) }); it3.push({ buf: get("cat_" + id + "_32"), scale: 2, label: "" }); }
const sheetCat = P.sheet(it3, { cols: 12, bg: [58, 50, 46] });
const one = scene(24 * 18 + 6, 58, [226, 208, 168]);
CAT_IDS.forEach((id, i) => { one.sprite(get("cat_" + id), 4 + i * 18, 4); });
CAT_IDS.slice(0, 12).forEach((id, i) => { one.sprite(get("cat_" + id + "_32"), 4 + i * 36, 23); });
const sheetOne = P.sheet([{ buf: one, scale: 2, label: "category icons on parchment 2x" }, { buf: one, scale: 1, label: "1x" }], { cols: 2, bg: [22, 20, 30] });

// font sample
const fs1 = scene(250, 64, [226, 208, 168]);
const lines = ["THINGS AI CANNOT REPLACE: The Almanac", "Brick Moulder’s Yard — “too wet & it slumps…”", "0123456789 ? ! , . : ; ' \" ( ) / + - % &"];
lines.forEach((l, i) => { F.drawText(fs1, 4, 4 + i * 20, l, hex("#3a2230"), font); F.drawText(fs1, 4, 4 + i * 20 + 10, l, hex("#3a2230"), font, "bold"); });
const sheetFont = P.sheet([{ buf: fs1, scale: 3, label: "font regular + bold 3x" }, { buf: fav, scale: 4, label: "favicon 4x" }, { buf: fav, scale: 1, label: "1x" }], { cols: 3, bg: [22, 20, 30] });

const parts = [sheetLogo, sheetDemo, sheetKit, sheetCat, sheetOne, sheetFont];
const PW = Math.max(...parts.map((p) => p.w)), PH = parts.reduce((a, p) => a + p.h, 0);
const prev = new P.Buf(PW, PH);
prev.clear([22, 20, 30]);
let yy = 0;
for (const p of parts) { prev.sprite(p, 0, yy); yy += p.h; }
P.save(prev, path.join(PREV, "ui_preview.png"));
if (process.env.UI_PARTS) parts.forEach((p, i) => P.save(p, path.join(process.env.UI_PARTS, `part${i}.png`)));
console.log(`ui.png ${atlas.w}x${atlas.h} (${sprites.length} sprites), logo ${logo.w}x${logo.h}, font ${fontJson.w}x${fontJson.h}, preview ${PW}x${PH}`);
