// Shared ramps for every art generator. Use these so all atlases match.
// Each ramp is an array of packed colors (P.col) dark -> light, hue-shifted.
const P = require("./pixel.js");

const R = (hue, opt = {}) => P.hueRamp(opt.n ?? 6, { hue, shift: 40, sat: 0.55, light: [0.14, 0.7], ...opt });

const S = {
  grass: R(96, { sat: 0.4, light: [0.17, 0.57], shift: 34 }),
  grassDeep: R(110, { sat: 0.3, light: [0.11, 0.46], shift: 36 }),
  leaf: R(104, { sat: 0.4, light: [0.13, 0.56], shift: 38 }),
  leafWarm: R(82, { sat: 0.44, light: [0.15, 0.6], shift: 36 }),
  pine: R(146, { sat: 0.3, light: [0.1, 0.46] }),
  sand: R(40, { sat: 0.45, light: [0.42, 0.84], shift: 25 }),
  dirt: R(30, { sat: 0.38, light: [0.2, 0.6], shift: 30 }),
  clay: R(14, { sat: 0.5, light: [0.22, 0.64] }),
  water: R(184, { sat: 0.44, light: [0.22, 0.72], shift: 25 }),
  deepWater: R(202, { sat: 0.44, light: [0.14, 0.5], shift: 25 }),
  snow: R(210, { sat: 0.25, light: [0.6, 0.96], shift: 20 }),
  stone: R(220, { sat: 0.1, light: [0.18, 0.74], shift: 20 }),
  rock: R(30, { sat: 0.12, light: [0.16, 0.66], shift: 30 }),
  wood: R(28, { sat: 0.45, light: [0.14, 0.6], shift: 30 }),
  woodLight: R(34, { sat: 0.42, light: [0.3, 0.74], shift: 25 }),
  roofRed: R(4, { sat: 0.6, light: [0.2, 0.62] }),
  roofTeal: R(178, { sat: 0.45, light: [0.16, 0.58] }),
  roofOrange: R(22, { sat: 0.65, light: [0.22, 0.66] }),
  roofBlue: R(212, { sat: 0.45, light: [0.18, 0.62] }),
  thatch: R(44, { sat: 0.5, light: [0.24, 0.7] }),
  plaster: R(40, { sat: 0.25, light: [0.5, 0.9], shift: 20 }),
  brick: R(10, { sat: 0.5, light: [0.2, 0.6] }),
  iron: R(225, { sat: 0.12, light: [0.1, 0.62], shift: 20 }),
  brass: R(45, { sat: 0.65, light: [0.2, 0.75] }),
  fire: [P.col([90, 20, 20]), P.col([190, 50, 20]), P.col([245, 120, 30]), P.col([255, 200, 70]), P.col([255, 245, 200])],
  cloth: (hue) => R(hue, { n: 4, sat: 0.5, light: [0.2, 0.66] }),
  // --- added by gen_tiles (terrain / building extras) ---
  meadow: R(86, { sat: 0.38, light: [0.2, 0.62], shift: 34 }),
  pathDirt: R(30, { sat: 0.42, light: [0.24, 0.72], shift: 18 }),
  desert: R(30, { sat: 0.55, light: [0.36, 0.8], shift: 25 }),
  savanna: R(50, { sat: 0.5, light: [0.24, 0.72], shift: 30 }),
  ice: R(196, { sat: 0.45, light: [0.42, 0.92], shift: 20 }),
  mud: R(24, { sat: 0.3, light: [0.12, 0.48], shift: 25 }),
  moss: R(90, { sat: 0.36, light: [0.16, 0.54] }),
  swamp: R(76, { sat: 0.28, light: [0.1, 0.44], shift: 35 }),
  slate: R(222, { sat: 0.14, light: [0.16, 0.64], shift: 20 }),
  plasterWarm: R(30, { sat: 0.5, light: [0.42, 0.86], shift: 20 }),
  adobe: R(20, { sat: 0.42, light: [0.3, 0.74], shift: 25 }),
  bamboo: R(60, { sat: 0.5, light: [0.22, 0.74], shift: 30 }),
  palm: R(68, { sat: 0.42, light: [0.2, 0.68], shift: 30 }),
  sandstone: R(26, { sat: 0.5, light: [0.26, 0.74], shift: 25 }),
  glass: R(200, { sat: 0.35, light: [0.16, 0.78], shift: 25 }),
  glow: [P.col([120, 52, 34]), P.col([214, 120, 52]), P.col([250, 182, 84]), P.col([255, 224, 140]), P.col([255, 246, 206])],
  foam: [P.col([150, 220, 222]), P.col([212, 244, 240]), P.col([250, 255, 250])],
};

module.exports = S;
