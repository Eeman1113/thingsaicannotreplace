// Character palette ramps (4 colors, dark -> light, hue-shifted).
"use strict";
const P = require("../pixel.js");

const hex = (c) => "#" + P.unpack(c).map((v) => v.toString(16).padStart(2, "0")).join("");
// 4-step ramp around a mid colour; shadow end turns toward blue/purple, light end toward yellow
const R = (hue, sat, l0, l1, shift = 28, satDrop = 0.3) => P.hueRamp(4, { hue, sat, light: [l0, l1], shift, satDrop }).map(hex);

const skin = {
  porcelain: R(24, 0.62, 0.6, 0.9, 18),
  fair: R(22, 0.58, 0.54, 0.86, 18),
  rosy: R(14, 0.55, 0.5, 0.82, 18),
  light: R(26, 0.55, 0.48, 0.8, 18),
  olive: R(34, 0.42, 0.42, 0.74, 16),
  golden: R(30, 0.52, 0.4, 0.7, 18),
  tan: R(26, 0.48, 0.34, 0.63, 18),
  brown: R(22, 0.44, 0.27, 0.54, 18),
  bronze: R(20, 0.46, 0.22, 0.47, 18),
  dark: R(18, 0.4, 0.17, 0.4, 18),
  deep: R(14, 0.36, 0.12, 0.32, 18),
  ebony: R(10, 0.32, 0.09, 0.26, 20),
};

const hair = {
  black: R(230, 0.2, 0.07, 0.24, 20),
  softblack: R(260, 0.12, 0.09, 0.3, 30),
  darkbrown: R(22, 0.38, 0.1, 0.32, 24),
  brown: R(26, 0.45, 0.16, 0.42, 24),
  chestnut: R(18, 0.52, 0.18, 0.46, 24),
  auburn: R(8, 0.55, 0.18, 0.48, 24),
  copper: R(18, 0.68, 0.26, 0.6, 24),
  ginger: R(26, 0.74, 0.32, 0.66, 20),
  dirtyblonde: R(38, 0.42, 0.3, 0.64, 22),
  blonde: R(44, 0.62, 0.4, 0.78, 18),
  platinum: R(48, 0.35, 0.55, 0.88, 18),
  grey: R(220, 0.08, 0.36, 0.72, 20),
  silver: R(215, 0.1, 0.5, 0.86, 20),
  white: R(210, 0.12, 0.62, 0.95, 20),
  dyeblue: R(212, 0.6, 0.2, 0.6, 26),
  dyepink: R(330, 0.6, 0.32, 0.74, 24),
  dyegreen: R(160, 0.5, 0.18, 0.56, 26),
  dyepurple: R(276, 0.45, 0.2, 0.6, 26),
};

const C = (hue, sat, l0 = 0.2, l1 = 0.66, shift = 30) => R(hue, sat, l0, l1, shift);
const cloth = {
  red: C(2, 0.62), crimson: C(350, 0.55, 0.16, 0.56), maroon: C(345, 0.45, 0.12, 0.44), coral: C(10, 0.65, 0.32, 0.74),
  terracotta: C(16, 0.55, 0.22, 0.6), rust: C(22, 0.62, 0.2, 0.56), orange: C(28, 0.75, 0.3, 0.7), mustard: C(44, 0.65, 0.3, 0.68),
  yellow: C(50, 0.75, 0.38, 0.8), olive: C(72, 0.42, 0.18, 0.54), leaf: C(105, 0.45, 0.2, 0.6), forest: C(135, 0.4, 0.12, 0.46),
  mint: C(150, 0.38, 0.38, 0.8), teal: C(178, 0.48, 0.16, 0.54), turquoise: C(186, 0.58, 0.28, 0.68), sky: C(204, 0.55, 0.36, 0.78),
  denim: C(214, 0.42, 0.2, 0.6), navy: C(226, 0.45, 0.1, 0.4), indigo: C(240, 0.38, 0.14, 0.5), lavender: C(262, 0.35, 0.4, 0.8),
  plum: C(290, 0.32, 0.14, 0.5), magenta: C(318, 0.5, 0.22, 0.62), pink: C(338, 0.6, 0.42, 0.82), cream: C(42, 0.42, 0.56, 0.92, 22),
  white: C(215, 0.14, 0.62, 0.96, 20), grey: C(220, 0.1, 0.3, 0.7, 20), charcoal: C(235, 0.12, 0.1, 0.36, 20), khaki: C(40, 0.35, 0.3, 0.68, 22),
  tan: C(30, 0.38, 0.28, 0.64, 22), brown: C(24, 0.4, 0.14, 0.46, 24), saffron: C(36, 0.85, 0.36, 0.72), sage: C(100, 0.2, 0.32, 0.7, 24),
};

const shoes = {
  leather: R(24, 0.42, 0.12, 0.42, 24), darkleather: R(20, 0.3, 0.08, 0.3, 24), tan: R(30, 0.45, 0.22, 0.56, 22),
  black: R(235, 0.14, 0.07, 0.28, 20), grey: R(220, 0.08, 0.22, 0.56, 20), red: R(4, 0.5, 0.16, 0.5, 26), white: R(215, 0.12, 0.55, 0.9, 20),
  straw: R(40, 0.45, 0.3, 0.68, 20),
};

// fixed ramps per part
const fixed = {
  0: R(275, 0.28, 0.08, 0.24, 20), // outline: deep plum, never black
  7: [ "#1d1424", "#1d1424", "#2a2030", "#2a2030" ], // eyes / mouth
  8: R(32, 0.45, 0.24, 0.68, 22), // tool wood (also straw)
  9: R(220, 0.14, 0.28, 0.82, 20), // tool metal
  10: R(4, 0.62, 0.24, 0.64, 28), // tool cloth / accent
  11: R(215, 0.16, 0.66, 0.97, 20), // white: paper, teeth, eye-white
  12: R(100, 0.4, 0.2, 0.56, 30), // leaf green (seedlings, crowns) - extension beyond SPEC parts 0-11
};

module.exports = { skin, hair, cloth, shoes, fixed, hex };
