// Hair and headwear overlays, index-encoded, anchored to the body's head-top anchor.
// Overlay cell 24x24, anchor (12, 8) <-> head anchor (hx, hy) of the body frame.
// Art is written in head-interior coordinates: (0,0) = top-left pixel of the 10x8 head interior.
// Legend: digits 0-3 hair shade (part 2), '#' hair auto-shade, a-d part 6 shades 0-3, '=' part 6 auto,
// p-s part 10 shades, '+' part 10 auto, w-z part 11 shades, '*' part 11 auto, f-i part 8 shades, '~' part 8 auto,
// j-m part 9 shades, 'o' outline, 'e' eye/dark, '.' or ' ' empty, '_' explicit transparent hole (cuts outline).
"use strict";
const K = require("./kit.js");
const B = require("./body.js");
const { Canvas, OUT, HAIR, EXTRA, ACC, WHITE, WOOD, METAL, EYE, SKIN } = K;

const CELL = 24, AX = 12, AY = 8, HX0 = AX - 5, HY0 = AY + 1; // head interior origin inside overlay cell

const LEG = { G: [12], "#": [HAIR], "=": [EXTRA], "+": [ACC], "*": [WHITE], "~": [WOOD], o: [OUT, 0], e: [EYE, 0] };
"0123".split("").forEach((c, i) => (LEG[c] = [HAIR, i]));
"abcd".split("").forEach((c, i) => (LEG[c] = [EXTRA, i]));
"pqrs".split("").forEach((c, i) => (LEG[c] = [ACC, i]));
"wxyz".split("").forEach((c, i) => (LEG[c] = [WHITE, i]));
"fghi".split("").forEach((c, i) => (LEG[c] = [WOOD, i]));
"jklm".split("").forEach((c, i) => (LEG[c] = [METAL, i]));

// head interior masks (true where the bare head has skin), per facing
const headMask = {};
for (const f of ["down", "up", "side"]) {
  const m = new Uint8Array(CELL * CELL);
  B.HEADS[f].forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== ".") m[(HY0 + j) * CELL + HX0 + i] = 1; });
  headMask[f] = m;
}

// piece: { x, y, rows } in head coords; returns Canvas
function build(view, pieces, opt = {}) {
  const cv = new Canvas(CELL, CELL);
  const holes = new Uint8Array(CELL * CELL);
  for (const pc of pieces) {
    const L = cv.layer();
    pc.rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = row[i], x = HX0 + pc.x + i, y = HY0 + pc.y + j;
        if (ch === "_") { holes[y * CELL + x] = 1; continue; }
        const L2 = LEG[ch];
        if (L2) L.set(x, y, L2[0], L2.length > 1 ? L2[1] : -1);
      }
    });
    cv.draw(L, { shade: pc.shade || opt.shade || {} });
  }
  // outline outside the head mask only (over the face the hair edge itself is enough)
  const hm = headMask[view], add = [];
  for (let y = 0; y < CELL; y++)
    for (let x = 0; x < CELL; x++) {
      const i = y * CELL + x;
      if (cv.p[i] >= 0 || hm[i] || holes[i]) continue;
      const n = (xx, yy) => xx >= 0 && yy >= 0 && xx < CELL && yy < CELL && cv.p[yy * CELL + xx] > 0;
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) add.push(i);
    }
  for (const i of add) { cv.p[i] = OUT; cv.s[i] = 0; }
  return cv;
}

// ---------------------------------------------------------------- HAIR
// each style: { down:[pieces], up:[pieces], side:[pieces] }
const S = (x, y, rows) => ({ x, y, rows });
const HAIRS = {
  short: {
    down: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "2222222211",
      "21.1..1.11",
      "1........1"])],
    up: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "3322222221",
      "3222222221",
      "2222222211",
      "2122212111",
      ".1.11.11.."])],
    side: [S(0, -1, [
      "..33322...",
      ".33322222.",
      "333222222.",
      "322222221.",
      "2222.1....",
      "221.......",
      "21........",
      ".1........"])],
  },
  buzz: {
    down: [S(1, 0, [
      ".322221.",
      "32222221",
      "21111111"]), S(0, 2, ["1........1"])],
    up: [S(1, 0, [
      ".322221.",
      "32222221"]), S(0, 2, [
      "2222222221",
      "2222222221",
      "1222222211",
      "1111111111",
      ".11111111."])],
    side: [S(1, 0, [
      ".322221.",
      "3222221.",
      "2222111.",
      "1211....",
      "11......",
      "11......",
      ".1......"])],
  },
  sidepart: {
    down: [S(-1, -2, [
      "...33322....",
      "..3333222...",
      ".3333222211.",
      ".333222221.1",
      "332222.2221.",
      "22221...2211",
      "#1........1#",
      "#1........1#"])],
    up: [S(-1, -2, [
      "...33322....",
      "..3333222...",
      ".3332222221.",
      "333222222221",
      "332222222221",
      "322222222221",
      "222222222211",
      "122222222111",
      ".1222221111.",
      "..1.11.1...."])],
    side: [S(-1, -2, [
      "...3322.....",
      "..3333322...",
      ".333332222..",
      "3333222222..",
      "32222222211.",
      "32222.21....",
      "22221.......",
      "2221........",
      ".11........."])],
  },
  bob: {
    down: [S(-1, -2, [
      "...333222...",
      ".3333322222.",
      "333332222221",
      "332222222221",
      "3221.2..1221",
      "321......121",
      "32........21",
      "22........11",
      "221......111",
      ".11......11."])],
    up: [S(-1, -2, [
      "...333222...",
      ".3333322222.",
      "333332222221",
      "333222222221",
      "332222222221",
      "322222222221",
      "322222222221",
      "222222222211",
      "222222222211",
      "122122212111",
      ".11.11.11.1."])],
    side: [S(-1, -2, [
      "...33322....",
      ".33333222...",
      "33333222222.",
      "33322222221.",
      "32222222.1..",
      "3222221.....",
      "222221......",
      "222211......",
      "222111......",
      "21211.......",
      ".1.1........"])],
  },
  long: {
    down: [S(-1, -2, [
      "...333222...",
      ".3333322222.",
      "333332222221",
      "332222222221",
      "3221.2..1221",
      "321......121",
      "32........21",
      "32........21",
      "22........11",
      "22........11",
      "21........11",
      "21........11",
      "21........11",
      ".1........1."])],
    up: [S(-1, -2, [
      "...333222...",
      ".3333322222.",
      "333332222221",
      "333222222221",
      "332222222221",
      "322222222221",
      "322222222221",
      "222222222211",
      "222222222211",
      "222222222211",
      "222222222211",
      "222222222111",
      "221222212111",
      "1211212.1111",
      ".1.11.1..11."])],
    side: [S(-2, -2, [
      "....33322....",
      "..33333222...",
      ".33333222222.",
      "333322222221.",
      "3322222222.1.",
      "322222221....",
      "3222221......",
      "222221.......",
      "222221.......",
      "222211.......",
      "22211........",
      "22211........",
      "2211.........",
      "1111.........",
      ".11.........."])],
  },
  ponytail: {
    down: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "2222222211",
      "21.1..1.11",
      "1........1"])],
    up: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "3322222221",
      "3222p22221",
      "2222222211",
      "1222222111",
      ".11....11."]), S(3, 5, [
      ".22.",
      ".221",
      ".221",
      ".21.",
      ".21.",
      "..1."])],
    side: [S(0, -1, [
      "..33322...",
      ".33322222.",
      "333222222.",
      "322222221.",
      "2222.1....",
      "221.......",
      "21........"]), S(-3, 2, [
      "..pp",
      ".321",
      "3221",
      "221.",
      "221.",
      "21..",
      "1..."])],
  },
  bun: {
    down: [S(2, -4, [
      ".3322.",
      "332221",
      "322211"]), S(0, -1, [
      "..333222..",
      ".33322222.",
      "3332222221",
      "3222222211",
      "21.....111",
      "1........1"])],
    up: [S(2, -4, [
      ".3322.",
      "332221",
      "322211"]), S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "3322222221",
      "3222222221",
      "2222222211",
      "1222222111",
      ".11111111."])],
    side: [S(-1, -3, [
      ".322.",
      "33221",
      "32211",
      ".211."]), S(0, -1, [
      "..33322...",
      ".33322222.",
      "333222222.",
      "322222221.",
      "2222.1....",
      "221.......",
      "21........",
      ".1........"])],
  },
  braids: {
    down: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "2222.22211",
      "21......11",
      "1........1"]), S(-2, 4, [
      "32..........21",
      "21..........11",
      "32..........21",
      "21..........11",
      "32..........21",
      "pp..........pp",
      ".1...........1"])],
    up: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332122221",
      "3322122221",
      "3222122221",
      "2222122211",
      "1222122111",
      ".11.1.11.."]), S(-1, 5, [
      "32........21",
      "21........11",
      "32........21",
      "21........11",
      "32........21",
      "pp........pp",
      ".1.........1"])],
    side: [S(0, -1, [
      "..33322...",
      ".33322222.",
      "333222222.",
      "322222221.",
      "2222.1....",
      "221.......",
      "21........"]), S(-1, 5, [
      "32.",
      "21.",
      "32.",
      "21.",
      "32.",
      "pp.",
      "1.."])],
  },
  afro: {
    down: [S(-2, -4, [
      "...33332222...",
      ".3333322222221",
      "33333322222221",
      "33332222222221",
      "33222222222221",
      "32222222222211",
      "32221.1.122211",
      "3221......1211",
      "221........111",
      "121........111",
      ".11........11."])],
    up: [S(-2, -4, [
      "...33332222...",
      ".3333322222221",
      "33333322222221",
      "33332222222221",
      "33222222222221",
      "32222222222211",
      "32222222222211",
      "32222222222211",
      "22222222222111",
      "12222222221111",
      ".112211211111."])],
    side: [S(-3, -4, [
      "...33332222...",
      ".333332222221.",
      "33333222222211",
      "33322222222211",
      "3322222222221.",
      "322222222221..",
      "222222.21.....",
      "22221.........",
      "12211.........",
      ".111.........."])],
  },
  curly: {
    down: [S(-1, -3, [
      "..3.32.2.2..",
      ".3333322222.",
      "333332222221",
      "333222222221",
      "32221212.221",
      "321.1...1.21",
      "21........11",
      "21........11",
      ".1........1."])],
    up: [S(-1, -3, [
      "..3.32.2.2..",
      ".3333322222.",
      "333332222221",
      "333222222221",
      "332222222221",
      "322222222221",
      "322222222211",
      "222222222211",
      "212212212111",
      ".1.1.1.1.1.."])],
    side: [S(-2, -3, [
      "...3.32.2...",
      "..33333222..",
      ".3333322222.",
      "33332222221.",
      "3322222121..",
      "32222.1.....",
      "2222........",
      "2221........",
      "2121........",
      ".1.1........"])],
  },
  mohawk: {
    down: [S(3, -3, [
      ".32.",
      "3221",
      "3221",
      "3221",
      "2211"])],
    up: [S(3, -3, [
      ".32.",
      "3221",
      "3221",
      "3221",
      "3221",
      "3221",
      "2221",
      "2211",
      ".11."])],
    side: [S(-1, -3, [
      "...33322...",
      "..33322221.",
      ".322222211.",
      ".2221111...",
      ".11........"])],
  },
  bald_beard: {
    down: [S(0, 3, [
      "1........1",
      "1........1",
      "21......12",
      "22.1111.22",
      ".22222222.",
      "..222211..",
      "...2211..."])],
    up: [S(0, 3, [
      "1........1",
      "1........1",
      "1........1"])],
    side: [S(0, 3, [
      "....1.....",
      "....11....",
      "....12....",
      "....22211.",
      "...222222.",
      "....22221.",
      ".....221.."])],
  },
  elder: {
    down: [S(0, 2, [
      "3........2",
      "3........1",
      "21......11",
      "21.2111.11",
      ".22222222.",
      "..322221..",
      "..322221..",
      "...3221...",
      "....21...."])],
    up: [S(0, 2, [
      "3........2",
      "32......21",
      "3222222221",
      ".22222221.",
      "..1.1.1..."])],
    side: [S(-1, 1, [
      "...........",
      ".321.......",
      ".321.1.....",
      ".221.21....",
      ".....22211.",
      "....3222221",
      ".....32222.",
      ".....3222..",
      "......321..",
      "......21..."])],
  },
  pigtails: {
    down: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332222221",
      "2222.22211",
      "21.1...111",
      "1........1"]), S(-3, 1, [
      ".p............p.",
      "32............21",
      "322..........221",
      "221..........211",
      ".21..........11.",
      "..1..........1.."])],
    up: [S(0, -1, [
      "..333222..",
      ".33332222.",
      "3332122221",
      "3322122221",
      "3222122221",
      "2222122211",
      "1222122111",
      ".11.1.11.."]), S(-3, 1, [
      ".p............p.",
      "32............21",
      "322..........221",
      "221..........211",
      ".21..........11.",
      "..1..........1.."])],
    side: [S(0, -1, [
      "..33322...",
      ".33322222.",
      "333222222.",
      "322222221.",
      "2222.1....",
      "221.......",
      "21........"]), S(-3, 1, [
      ".p..",
      "322.",
      "3221",
      "2211",
      ".21.",
      "..1."])],
  },
  wavy: {
    down: [S(-1, -2, [
      "...333222...",
      ".3333322222.",
      "333332222221",
      "3322.2222221",
      "3221...1.221",
      "321......121",
      "22........21",
      "322......221",
      "221......211",
      ".21......11.",
      "..1......1.."])],
    up: [S(-1, -2, [
      "...333222...",
      ".3333322222.",
      "333332222221",
      "333222222221",
      "332222222221",
      "322222222221",
      "322222222221",
      "222222222211",
      "322222222221",
      "222222222211",
      ".2122212211.",
      "..1..1..1..."])],
    side: [S(-2, -2, [
      "....33322...",
      "..33333222..",
      ".33333222222",
      "333322222221",
      "3322222221..",
      "322222.1....",
      "322221......",
      "222221......",
      "322211......",
      "22211.......",
      ".2111.......",
      "..1........."])],
  },
};

// ---------------------------------------------------------------- HEADWEAR
// parts: 6 (=, a-d) main cloth, 10 (+, p-s) accent, 11 (*, w-z) white, 8 (~, f-i) straw/wood
const HATS = {
  straw_hat: {
    down: [S(-3, -4, [
      "....hhhhgg....",
      "...hiihhhgg...",
      "...hhhhhhgg...",
      "...qqrrrqqq...",
      "hhhiihhhhhhggf",
      ".fgggggggggff."])],
    up: [S(-3, -4, [
      "....hhhhgg....",
      "...hiihhhgg...",
      "...hhhhhhgg...",
      "...qqrrrqqq...",
      "hhhiihhhhhhggf",
      ".fgggggggggff."])],
    side: [S(-3, -4, [
      "....hhhgg.....",
      "...hiihhgg....",
      "...hhhhhgg....",
      "...qrrrqqq....",
      "hhiihhhhhhhggf",
      ".ffggggggggff."])],
  },
  flat_cap: {
    down: [S(-1, -2, [
      "...cccbb....",
      ".cdddcccbb..",
      "cdddccccccb.",
      "bccccccccbb.",
      ".aaaaaaaaa..",
      "...aaaaa...."])],
    up: [S(-1, -2, [
      "...cccbb....",
      ".cdddcccbb..",
      "cdddccccccb.",
      "cccccccccbbb",
      "bbbbbbbbbbbb"])],
    side: [S(-1, -2, [
      "..cccbb......",
      ".cdddccbb....",
      "cdddccccccb..",
      "bccccccccccbb",
      "bbbbbbbbaaaa."])],
  },
  beanie: {
    down: [S(0, -3, [
      "....ss....",
      "..dddccb..",
      ".ddcccccb.",
      "dddcccccbb",
      "dccccccbbb",
      "rqrqrqrqrq",
      "qqqqqqqqqp"])],
    up: [S(0, -3, [
      "....ss....",
      "..dddccb..",
      ".ddcccccb.",
      "dddcccccbb",
      "dccccccbbb",
      "rqrqrqrqrq",
      "qqqqqqqqqp"])],
    side: [S(0, -3, [
      "...ss.....",
      ".dddccb...",
      "ddcccccb..",
      "dccccccbb.",
      "cccccccbb.",
      "rqrqrqrqq.",
      "qqqqqqqp.."])],
  },
  chef_toque: {
    down: [S(0, -8, [
      ".zzzyzyy..",
      "zzzzyyyyx.",
      "zzzyyyyyxx",
      "zzzyyyyyxx",
      ".zzyyyyxx.",
      ".zyyyyyxx.",
      ".zyyyyyxx.",
      "zyyyyyyyxw",
      "yyyyyyyxxw",
      "xxxxxxxxww"])],
    up: [S(0, -8, [
      ".zzzyzyy..",
      "zzzzyyyyx.",
      "zzzyyyyyxx",
      "zzzyyyyyxx",
      ".zzyyyyxx.",
      ".zyyyyyxx.",
      ".zyyyyyxx.",
      "zyyyyyyyxw",
      "yyyyyyyxxw",
      "xxxxxxxxww"])],
    side: [S(0, -8, [
      ".zzzyyy...",
      "zzzyyyyx..",
      "zzzyyyyxx.",
      "zzyyyyyxx.",
      ".zyyyyxx..",
      ".zyyyyxx..",
      ".zyyyyxx..",
      "zyyyyyyxx.",
      "yyyyyyyxw.",
      "xxxxxxxww."])],
  },
  bandana: {
    down: [S(0, -1, [
      "..rrrqq...",
      ".rrrsqqqq.",
      "rrsrrqqqqp",
      "rqqqqqqqqp",
      "qpppppppqp"])],
    up: [S(-1, -1, [
      "...rrrqq...",
      "..rrrsqqqq.",
      ".rrsrrqqqqp",
      ".rqqqqqqqqp",
      ".qqqqqqqqpp",
      ".....rq.....",
      "....rqpq....",
      "....q..p...."])],
    side: [S(-3, -1, [
      ".....rrrq...",
      "....rrrsqqq.",
      "...rrsrqqqqp",
      "rq.rqqqqqqqp",
      "rqqqqpppppp.",
      ".qp.........",
      "..p........."])],
  },
  hard_hat: {
    down: [S(-1, -3, [
      "....ssr.....",
      "..ssssrrrq..",
      ".sssrrsrrrq.",
      ".ssrrrsrrqq.",
      ".srrrrsrrqq.",
      "rrrrrrrrrrqq",
      "qqqqqqqqqqpp"])],
    up: [S(-1, -3, [
      "....ssr.....",
      "..ssssrrrq..",
      ".sssrrsrrrq.",
      ".ssrrrsrrqq.",
      ".srrrrsrrqq.",
      "rrrrrrrrrrqq",
      "qqqqqqqqqqpp"])],
    side: [S(-1, -3, [
      "...ssrr......",
      ".sssrrrrq....",
      "sssrrsrrrq...",
      "ssrrrsrrrqq..",
      "srrrrsrrrqq..",
      "rrrrrrrrrrqqq",
      "qqqqqqqqqqppp"])],
  },
  turban: {
    down: [S(-1, -4, [
      "...dddcc....",
      ".dddcccccb..",
      "ddcddcccbcb.",
      "dcccdcccbccb",
      "dcccccdcbbcb",
      "ccdccccdccbb",
      "bccbbbbbcbba",
      ".bbaaaaaabb."])],
    up: [S(-1, -4, [
      "...dddcc....",
      ".dddcccccb..",
      "ddcdccccbcb.",
      "dccdccccbccb",
      "dcccdcccbbcb",
      "cccccdcccbbb",
      "bccccccccbba",
      ".bbbbbbbbbb."])],
    side: [S(-2, -4, [
      "...dddccc....",
      ".dddcccccb...",
      "ddcddcccbcb..",
      "dcccdcccbccb.",
      "dcccccdcbbcbb",
      "ccdccccdcccb.",
      "bccbbbbbbba..",
      ".bbaaa......."])],
  },
  hijab: {
    down: [S(-2, -2, [
      "....dddcc.....",
      "..ddddcccccb..",
      ".dddcccccccbb.",
      "ddcccbbbbbcbbb",
      "dccb......bcbb",
      "dcb........cbb",
      "dcb........cba",
      "dcb........cba",
      "dccb......bcba",
      "dcccbbbbbbccba",
      "cccccccccccbba",
      ".bccccccccbba.",
      "..bbbbbbbbaa.."])],
    up: [S(-2, -2, [
      "....dddcc.....",
      "..ddddcccccb..",
      ".dddcccccccbb.",
      "ddcccccccccbbb",
      "dccccccccccbbb",
      "dcccccccccccbb",
      "dcccccccccccba",
      "dcccccccccccba",
      "dcccccccccccba",
      "dccccccccccbba",
      "cccccccccccbba",
      ".bccccccccbba.",
      "..bbbbbbbbaa.."])],
    side: [S(-2, -2, [
      "....dddcc.....",
      "..ddddccccb...",
      ".dddcccccccb..",
      "ddccccccbbbbb.",
      "dcccccccb.....",
      "dccccccb......",
      "dcccccccb.....",
      "dcccccccb.....",
      "dccccccccbb...",
      "dcccccccccbb..",
      "cccccccccccb..",
      ".bccccccccba..",
      "..bbbbbbbaa..."])],
  },
  kufi: {
    down: [S(0, -2, [
      "..dddccc..",
      ".ddxcxcxcb",
      "dccccccccb",
      "bbbbbbbbba"])],
    up: [S(0, -2, [
      "..dddccc..",
      ".ddxcxcxcb",
      "dccccccccb",
      "bbbbbbbbba"])],
    side: [S(0, -2, [
      "..dddcc...",
      ".dxcxcxcb.",
      "dccccccccb",
      "bbbbbbbbba"])],
  },
  conical_hat: {
    down: [S(-4, -6, [
      ".......ih.......",
      "......iihg......",
      ".....iihhgg.....",
      "....iihhhhgg....",
      "...iiihhhhhgg...",
      "..iihhhhhhhhgg..",
      ".iihhhhhhhhhhggf",
      "fggggggggggggfff"])],
    up: [S(-4, -6, [
      ".......ih.......",
      "......iihg......",
      ".....iihhgg.....",
      "....iihhhhgg....",
      "...iiihhhhhgg...",
      "..iihhhhhhhhgg..",
      ".iihhhhhhhhhhggf",
      "fggggggggggggfff"])],
    side: [S(-4, -6, [
      ".......ih.......",
      "......iihg......",
      ".....iihhgg.....",
      "....iihhhhgg....",
      "...iiihhhhhgg...",
      "..iihhhhhhhhgg..",
      ".iihhhhhhhhhhggf",
      "fggggggggggggfff"])],
  },
  sun_visor: {
    down: [S(-1, 1, [
      "dccccccccccb",
      "abbbbbbbbbba",
      ".aaaaaaaaaa."])],
    up: [S(-1, 1, [
      "dccccccccccb",
      "bbbbbbbbbbbb"])],
    side: [S(-1, 1, [
      "dcccccccccb...",
      "bbbbbbbbccccb.",
      "......aaaaaaa."])],
  },
  nurse_cap: {
    down: [S(1, -2, [
      ".zzzyyx.",
      "zzzrryxx",
      "zzyrryxx",
      "yyyyyxxw"])],
    up: [S(1, -2, [
      ".zzzyyx.",
      "zzzyyyxx",
      "zzyyyyxx",
      "yyyyyxxw"])],
    side: [S(1, -2, [
      ".zzzyy..",
      "zzrryyx.",
      "zyrryxx.",
      "yyyyxxw."])],
  },
  wide_brim: {
    down: [S(-3, -4, [
      "....dddcccb...",
      "...ddcccccbb..",
      "...dcccccccb..",
      "...rrrrqqqqp..",
      "cddcccccccccbb",
      ".abbbbbbbbbba."])],
    up: [S(-3, -4, [
      "....dddcccb...",
      "...ddcccccbb..",
      "...dcccccccb..",
      "...rrrrqqqqp..",
      "cddcccccccccbb",
      ".abbbbbbbbbba."])],
    side: [S(-3, -4, [
      "....dddccb....",
      "...ddccccbb...",
      "...dcccccbb...",
      "...rrrqqqqp...",
      "ccdcccccccccbb",
      ".abbbbbbbbbba."])],
  },
  flower_crown: {
    down: [S(-1, -1, [
      "..s.zy.rs...",
      ".srqyzxrq.s.",
      "sqGGqGsrGrqs",
      ".q.......xq."])],
    up: [S(-1, -1, [
      "..s.zy.rs...",
      ".srqyzxrq.s.",
      "sqGGqGsrGrqs",
      ".q........q."])],
    side: [S(-1, -1, [
      "...zys.r....",
      ".srqyxqrs...",
      "sqGGGGrqGs..",
      ".q......q..."])],
  },
  headscarf: {
    down: [S(-1, -2, [
      "...dddccb...",
      ".dddcccccbb.",
      "ddccccccccbb",
      "dccccccccccb",
      "bbbbbbbbbbbb",
      "a..........a"])],
    up: [S(-1, -2, [
      "...dddccb...",
      ".dddcccccbb.",
      "ddccccccccbb",
      "dccccccccccb",
      "cccccccccccb",
      "bbbbbcbbbbba",
      ".....dcb....",
      "....dcbcb...",
      "....cb.ba..."])],
    side: [S(-3, -2, [
      ".....dddccb..",
      "...dddcccccb.",
      "..ddccccccccb",
      "..dccccccccb.",
      "dcbbbbbbbbb..",
      "dcb..........",
      ".cb.........."])],
  },
  beret: {
    down: [S(-2, -3, [
      "......c.....",
      "...ddddccb...",
      ".dddccccccbb.",
      "ddcccccccccbb",
      ".bbbbbbbbbba."])],
    up: [S(-2, -3, [
      "......c.....",
      "...ddddccb...",
      ".dddccccccbb.",
      "ddcccccccccbb",
      ".bbbbbbbbbba."])],
    side: [S(-2, -3, [
      "....c........",
      "..ddddccb....",
      ".dddcccccbb..",
      "ddcccccccccb.",
      ".bbbbbbbbba.."])],
  },
};

// headwear that hides hair entirely (engine: draw no hair, or only beard part)
const HIDES_HAIR = ["hijab", "turban", "chef_toque", "headscarf"];

function renderSet(defs) {
  const out = {};
  for (const [name, d] of Object.entries(defs)) {
    out[name] = {};
    for (const v of ["down", "up", "side"]) out[name][v] = build(v, d[v]);
  }
  return out;
}

module.exports = { HAIRS, HATS, HIDES_HAIR, renderSet, build, CELL, AX, AY, HX0, HY0 };
