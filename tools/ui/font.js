// Bitmap pixel font for in-world signs/labels. Cap height 7, x-height 5, descender 2. Regular + bold.
"use strict";
const { P } = require("./engine.js");

// each glyph: 9 rows (0-6 above baseline, 7-8 descender), "." empty, "#" ink. Width = row length.
const G = {};
const def = (ch, s) => { G[ch] = s.trim().split(/\s+/); };
const up = (ch, s, w) => { // 7-row glyph, padded with 2 empty descender rows
  const r = s.trim().split(/\s+/);
  const wd = w ?? r[0].length;
  while (r.length < 9) r.push(".".repeat(wd));
  G[ch] = r;
};
const lo = (ch, s) => { // 5-row x-height glyph (+ optional 2 descender rows), padded above
  const r = s.trim().split(/\s+/), w = r[0].length;
  while (r.length < 7) r.push(".".repeat(w));
  G[ch] = [".".repeat(w), ".".repeat(w), ...r];
};
const lodesc = (ch, s) => { // 7 rows: x-height 5 + 2 descender
  const r = s.trim().split(/\s+/), w = r[0].length;
  G[ch] = [".".repeat(w), ".".repeat(w), ...r];
};

// ---- capitals
up("A", ".###. #...# #...# ##### #...# #...# #...#");
up("B", "####. #...# #...# ####. #...# #...# ####.");
up("C", ".###. #...# #.... #.... #.... #...# .###.");
up("D", "####. #...# #...# #...# #...# #...# ####.");
up("E", "##### #.... #.... ####. #.... #.... #####");
up("F", "##### #.... #.... ####. #.... #.... #....");
up("G", ".###. #...# #.... #.### #...# #...# .####");
up("H", "#...# #...# #...# ##### #...# #...# #...#");
up("I", "### .#. .#. .#. .#. .#. ###");
up("J", "..### ...#. ...#. ...#. ...#. #..#. .##..");
up("K", "#...# #..#. #.#.. ##... #.#.. #..#. #...#");
up("L", "#.... #.... #.... #.... #.... #.... #####");
up("M", "#...# ##.## #.#.# #.#.# #...# #...# #...#");
up("N", "#...# #...# ##..# #.#.# #..## #...# #...#");
up("O", ".###. #...# #...# #...# #...# #...# .###.");
up("P", "####. #...# #...# ####. #.... #.... #....");
up("Q", ".###. #...# #...# #...# #.#.# #..#. .##.#");
up("R", "####. #...# #...# ####. #.#.. #..#. #...#");
up("S", ".###. #...# #.... .###. ....# #...# .###.");
up("T", "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..");
up("U", "#...# #...# #...# #...# #...# #...# .###.");
up("V", "#...# #...# #...# #...# .#.#. .#.#. ..#..");
up("W", "#...# #...# #...# #.#.# #.#.# ##.## #...#");
up("X", "#...# #...# .#.#. ..#.. .#.#. #...# #...#");
up("Y", "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..");
up("Z", "##### ....# ...#. ..#.. .#... #.... #####");

// ---- lowercase
def("b", "#... #... ###. #..# #..# #..# ###. .... ....");
def("d", "...# ...# .### #..# #..# #..# .### .... ....");
def("f", ".## #.. ### #.. #.. #.. #.. ... ...");
def("h", "#... #... ###. #..# #..# #..# #..# .... ....");
def("i", "# . # # # # # . .");
def("j", ".# .. .# .# .# .# .# .# #.");
def("k", "#... #... #..# #.#. ##.. #.#. #..# .... ....");
def("l", "#. #. #. #. #. #. .# .. ..");
def("t", ".#.. .#.. ###. .#.. .#.. .#.. ..## .... ....");
lo("a", ".##. ...# .### #..# .###");
lo("c", ".### #... #... #... .###");
lo("e", ".##. #..# #### #... .###");
lo("m", "##.#. #.#.# #.#.# #.#.# #.#.#");
lo("n", "###. #..# #..# #..# #..#");
lo("o", ".##. #..# #..# #..# .##.");
lo("r", "#.## ##.. #... #... #...");
lo("s", ".### #... .##. ...# ###.");
lo("u", "#..# #..# #..# #..# .###");
lo("v", "#...# #...# .#.#. .#.#. ..#..");
lo("w", "#...# #...# #.#.# #.#.# .#.#.");
lo("x", "#..# #..# .##. #..# #..#");
lo("z", "#### ...# .##. #... ####");
lodesc("g", ".### #..# #..# #..# .### ...# ###.");
lodesc("p", "###. #..# #..# #..# ###. #... #...");
lodesc("q", ".### #..# #..# #..# .### ...# ...#");
lodesc("y", "#..# #..# #..# #..# .### ...# ###.");

// ---- digits
up("0", ".###. #...# #..## #.#.# ##..# #...# .###.");
up("1", "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.");
up("2", ".###. #...# ....# ...#. ..#.. .#... #####");
up("3", ".###. #...# ....# ..##. ....# #...# .###.");
up("4", "...#. ..##. .#.#. #..#. ##### ...#. ...#.");
up("5", "##### #.... ####. ....# ....# #...# .###.");
up("6", "..##. .#... #.... ####. #...# #...# .###.");
up("7", "##### ....# ...#. ..#.. ..#.. .#... .#...");
up("8", ".###. #...# #...# .###. #...# #...# .###.");
up("9", ".###. #...# #...# .#### ....# ...#. .##..");

// ---- punctuation
def(" ", "... ... ... ... ... ... ... ... ...");
def(".", ". . . . . . # . .");
def(",", ".. .. .. .. .. .. .# #. ..");
def(":", ". . # . . . # . .");
def(";", ".. .. .# .. .. .. .# #. ..");
def("!", "# # # # # . # . .");
def("?", ".###. #...# ....# ...#. ..#.. ..... ..#.. ..... .....");
def("'", "# # . . . . . . .");
def("’", ".# .# #. .. .. .. .. .. ..");
def("‘", ".# #. #. .. .. .. .. .. ..");
def('"', "#.# #.# ... ... ... ... ... ... ...");
def("“", ".#.# #.#. #.#. .... .... .... .... .... ....");
def("”", ".#.# .#.# #.#. .... .... .... .... .... ....");
def("(", ".# #. #. #. #. #. #. .# ..");
def(")", "#. .# .# .# .# .# .# #. ..");
def("[", "## #. #. #. #. #. #. ## ..");
def("]", "## .# .# .# .# .# .# ## ..");
def("/", "..# ..# .#. .#. .#. #.. #.. ... ...");
def("+", "... ... .#. ### .#. ... ... ... ...");
def("-", "... ... ... ### ... ... ... ... ...");
def("=", "... ... ### ... ### ... ... ... ...");
def("–", "..... ..... ..... ##### ..... ..... ..... ..... .....");
def("—", "....... ....... ....... ####### ....... ....... ....... ....... .......");
def("…", "..... ..... ..... ..... ..... ..... #.#.# ..... .....");
def("&", ".##.. #..#. #.#.. .#... #.#.# #..#. .##.#  ..... .....");
def("%", "##..# ##.#. ...#. ..#.. .#... .#.## #..## ..... .....");
def("#", "..... .#.#. ##### .#.#. ##### .#.#. ..... ..... .....");
def("*", "... #.# .#. #.# ... ... ... ... ...");
def("_", ".... .... .... .... .... .... .... #### ....");
def("<", "... ..# .#. #.. .#. ..# ... ... ...");
def(">", "... #.. .#. ..# .#. #.. ... ... ...");
def("@", ".###. #...# #.### #.#.# #.### #.... .###. ..... .....");
def("$", "..#.. .#### #.#.. .###. ..#.# ####. ..#.. ..... .....");
def("×", "... ... #.# .#. #.# ... ... ... ...");
def("·", ". . . # . . . . .");

// hand-drawn bold overrides
const GB = {};
const bd = (ch, s) => { GB[ch] = s.trim().split(/\s+/); };
bd("M", "##...## ###.### ##.#.## ##.#.## ##...## ##...## ##...## ....... .......");
bd("W", "##...## ##...## ##...## ##.#.## ##.#.## ###.### ##...## ....... .......");
bd("m", "........ ........ #######. ##.##.## ##.##.## ##.##.## ##.##.## ........ ........");
bd("w", "........ ........ ##....## ##....## ##.##.## ##.##.## .##..##. ........ ........");
bd("N", "##...## ##...## ###..## ##.#.## ##..### ##...## ##...## ....... .......");
bd("…", "........ ........ ........ ........ ........ ........ ##.##.## ........ ........");
bd('"', "##.## ##.## ..... ..... ..... ..... ..... ..... .....");
bd("“", ".##.## ##.##. ##.##. ...... ...... ...... ...... ...... ......");
bd("”", ".##.## .##.## ##.##. ...... ...... ...... ...... ...... ......");
bd("%", "##...## ##..##. ....##. ...##.. ..##... .##..## ##...## ....... .......");
bd("#", "....... .##.##. ####### .##.##. ####### .##.##. ....... ....... .......");
bd("&", ".###... ##.##.. ##.#... .##.... ##.##.# ##..##. .###.## ....... .......");
bd("×", "... ... #.# .#. #.# ... ... ... ...".replace(/#/g, "#"));
bd("@", ".####. ##..## ##.### ##.### ##.### ##.... .####. ...... ......");

const CELL_H = 9, LINE_H = 11, BASE = 7;

function checkGlyphs() {
  for (const [ch, r] of Object.entries(G)) {
    if (r.length !== CELL_H) throw new Error(`glyph ${ch} has ${r.length} rows`);
    if (r.some((x) => x.length !== r[0].length)) throw new Error(`glyph ${ch} ragged`);
  }
  for (const [ch, r] of Object.entries(GB)) if (r.length !== CELL_H || r.some((x) => x.length !== r[0].length)) throw new Error(`bold glyph ${ch} bad`);
}

// build atlas: regular rows then bold rows. White ink so the engine can tint.
function buildFont() {
  checkGlyphs();
  const chars = Object.keys(G);
  // bold = smear right, but never close a 1px counter ("#.#" stays open); a few glyphs are hand-drawn
  const smear = (rows) => {
    const w = rows[0].length, any = new Array(w + 1).fill(false);
    rows.forEach((r) => { for (let i = 0; i <= w; i++) if (r[i] === "#" || (r[i - 1] === "#" && r[i + 1] !== "#")) any[i] = true; });
    const W = any[w] ? w + 1 : w;
    return rows.map((r) => { let o = ""; for (let i = 0; i < W; i++) o += r[i] === "#" || (r[i - 1] === "#" && r[i + 1] !== "#") ? "#" : "."; return o; });
  };
  const bold = (c) => (c === " " ? G[c] : GB[c] ?? smear(G[c]));
  const sets = { regular: chars.map((c) => [c, G[c]]), bold: chars.map((c) => [c, bold(c)]) };
  const AW = 256, out = {}, ink = P.col([255, 255, 255]);
  let y = 0;
  const pending = [];
  for (const [name, list] of Object.entries(sets)) {
    out[name] = {};
    let x = 0;
    for (const [c, rows] of list) {
      const w = rows[0].length;
      if (x + w + 1 > AW) { x = 0; y += CELL_H + 1; }
      out[name][c] = { x, y, w };
      pending.push([x, y, rows]);
      x += w + 1;
    }
    y += CELL_H + 1;
  }
  const AH = Math.ceil(y / 16) * 16;
  const buf = new P.Buf(AW, AH);
  for (const [x, yy, rows] of pending) rows.forEach((r, j) => [...r].forEach((c, i) => { if (c === "#") buf.pset(x + i, yy + j, ink); }));
  const json = {
    image: "font.png", w: AW, h: AH,
    cellHeight: CELL_H, lineHeight: LINE_H, baseline: BASE, capHeight: 7, xHeight: 5, descent: 2,
    spacing: 1, boldSpacing: 1, spaceWidth: 3,
    note: "glyph rect = (x, y, w, cellHeight); advance = w + spacing. Ink is white: tint at draw time.",
    regular: out.regular, bold: out.bold,
  };
  return { buf, json };
}

// draw text with the font into a buffer (for previews/signs)
function drawText(buf, x, y, str, color, font, style = "regular") {
  const { json, atlas } = font;
  const set = json[style];
  let cx = x;
  for (const ch of str) {
    const g = set[ch] ?? set["?"];
    for (let j = 0; j < json.cellHeight; j++) for (let i = 0; i < g.w; i++) if (atlas.px[(g.y + j) * atlas.w + g.x + i] >>> 24) buf.pset(cx + i, y + j, color);
    cx += g.w + json.spacing;
  }
  return cx - x;
}
function textWidth(str, font, style = "regular") {
  const set = font.json[style];
  let w = 0;
  for (const ch of str) w += (set[ch] ?? set["?"]).w + font.json.spacing;
  return Math.max(0, w - font.json.spacing);
}

module.exports = { buildFont, drawText, textWidth, G };
