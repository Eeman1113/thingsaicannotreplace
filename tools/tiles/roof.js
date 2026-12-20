"use strict";
// Roofs (sloped faces). Each style: roof_<s>_0..n (body, tiles in x and y), roof_<s>_ridge (top), roof_<s>_eave (bottom edge)
const G = require("../gen_tiles.js");
const { P, S, T, mod, C, pn, pfbm, fill, copy, at, wset, nudge, addV, add } = G;

const cl = (r, k) => r[P.clamp(k, 0, r.length - 1)];

// ---- body pattern functions: (x, y, v) -> color ; v = variant (changes only interior pieces)
const inner = (x, y) => x >= 3 && x <= 12 && y >= 3 && y <= 12;
function barrel(R) {
  // clay barrel tiles: 4px columns (lit left, shaded right), 4px courses with lit lip and shadow under it
  return (x, y, v) => {
    const lx = mod(x, 4), ly = mod(y, 4), col = Math.floor(mod(x, 16) / 4), row = Math.floor(mod(y, 16) / 4);
    if (lx === 3) return R[1];
    let k = [4, 3, 3][lx];
    if (ly === 0) k -= 2;
    if (ly === 3) k += 1;
    if (v && inner(x, y) && P.hash(col, row, 40 + v) > 0.8) k -= 1; // an older, darker tile
    return cl(R, k);
  };
}
function fishscale(R) {
  // glazed scalloped tiles, 4 wide, offset half a tile each course
  return (x, y, v) => {
    const row = Math.floor(mod(y, 16) / 4), ly = mod(y, 4), lx = mod(x + (row & 1) * 2, 4), col = Math.floor(mod(x + (row & 1) * 2, 16) / 4);
    if (ly === 3 && (lx === 0 || lx === 3)) return R[1]; // between the rounded bottoms
    let k = ly === 0 ? 2 : ly === 1 ? 4 : 3;
    if (lx === 3 && ly < 3) k -= 1;
    if (ly === 3) k = 2;
    if (lx === 0 && ly === 1) k = 5; // glaze glint
    if (v && inner(x, y) && P.hash(col, row, 50 + v) > 0.9 && ly > 0) k -= 1;
    return cl(R, k);
  };
}
function slate(R) {
  // rectangular slates 8x4, offset 4 each course
  return (x, y, v) => {
    const row = Math.floor(mod(y, 16) / 4), ly = mod(y, 4), lx = mod(x + (row & 1) * 4, 8), id = Math.floor(mod(x + (row & 1) * 4, 16) / 8);
    if (ly === 3 || lx === 7) return R[1];
    let k = 3 + (P.hash(id, row, 60) > 0.6 ? -1 : 0);
    if (ly === 0) k += 1;
    if (lx === 6) k -= 1;
    if (v && inner(x, y) && P.hash(id, row, 60 + v) > 0.75) k += v === 2 ? -1 : 1;
    return cl(R, k);
  };
}
function shingle(R) {
  // wooden shingles 4x4, offset 2, tone by piece, grain streak
  return (x, y, v) => {
    const row = Math.floor(mod(y, 16) / 4), ly = mod(y, 4), lx = mod(x + (row & 1) * 2, 4), id = Math.floor(mod(x + (row & 1) * 2, 16) / 4);
    if (ly === 3) return S.wood[1];
    if (lx === 3) return S.wood[2];
    let k = 3 + (P.hash(id, row, 70) > 0.62 ? -1 : P.hash(id, row, 71) > 0.8 ? 1 : 0);
    if (ly === 0) k += 1;
    if (lx === 1 && ly === 2) k -= 1;
    if (v && inner(x, y) && P.hash(id, row, 70 + v) > 0.8) k = 1;
    return cl(R, k);
  };
}
function thatch(R) {
  // straw laid in 4px courses: lit top, strand lines, ragged darker ends where longer straws hang over
  return (x, y, v) => {
    const row = Math.floor(mod(y, 16) / 4), ly = mod(y, 4);
    const long = pn(x, row * 4, 8, 80 + row, 1) > 0.55;
    let k = ly === 0 ? 4 : ly === 1 ? 4 : ly === 2 ? 3 : long ? 2 : 1;
    if (ly > 0 && ly < 3 && mod(x + row * 2 + (ly === 2 ? 1 : 0), 4) === 0) k -= 1; // strands
    if (ly === 0 && long) k = 5;
    if (v && inner(x, y) && pfbm(x, y, 2, 2, 81 + v) > 0.62 && ly < 3) k -= 1; // weathered patch
    return cl(R, k);
  };
}
function palm(R) {
  // dried palm fronds: courses 8 tall; slanting leaflet lines every 4px, light at the top of each course,
  // pointed leaflet tips hanging over the course below
  return (x, y, v) => {
    const row = Math.floor(mod(y, 16) / 8), ly = mod(y, 8), xs = x + row * 3;
    const tip = 5 + mod(xs, 4) % 3;
    if (ly > tip || ly === 0) return R[1];
    if (mod(xs - Math.floor(ly / 2), 4) === 0) return R[2]; // leaflet edge line
    let k = ly <= 2 ? 4 : ly <= 4 ? 3 : 3;
    if (ly === 1) k = 5;
    if (ly >= 6) k = 2;
    if (v && inner(x, y) && mod(xs, 4) === 2 && pfbm(x, y, 2, 2, 90 + v) > 0.55) k -= 1;
    return cl(R, k);
  };
}
function snowRoof(R) {
  // soft snow lying on a roof: slow horizontal drifts, lit upper edges
  return (x, y, v) => {
    const w = y + (pn(x, 0, 2, 100, 1) - 0.5) * 3;
    const ph = mod(w, 8) / 8;
    let k = ph < 0.15 ? 5 : ph > 0.8 ? 3 : 4;
    if (k === 4 && pn(x, y, 4, 102) > 0.68) k = 5; // soft lumps catching light
    if (v === 1 && inner(x, y)) {
      // red tiles peeking through
      const d = Math.hypot(x - 8, (y - 8) * 1.2) + (pn(x, y, 4, 101) - 0.5) * 1.5;
      if (d < 3.4) return barrel(S.roofRed)(x, y, 0);
      if (d < 4.4) k = d < 3.9 && y > 8 ? 2 : 3;
    }
    return cl(R, k);
  };
}

// ---- ridge and eave builders
function ridgeCap(body, R, o = {}) {
  return fill((x, y) => {
    if (y > 5) return body(x, y, 0);
    if (o.custom) return o.custom(x, y);
    if (y === 0) return R[1];
    if (y === 5) return R[0]; // shadow under the cap
    const seg = mod(x, 8);
    if (seg === 7) return R[1];
    return cl(R, [0, 5, 4, 3, 2][y] - (seg === 6 ? 1 : 0));
  });
}
function eave(body, R, o = {}) {
  return fill((x, y) => {
    if (o.custom) return o.custom(x, y);
    if (y < 12) return body(x, y, 0);
    if (o.barrelEnds && y < 14) {
      const lx = mod(x, 4);
      if (y === 12) return lx === 3 ? R[1] : cl(R, [4, 3, 3][lx]);
      return lx === 1 || lx === 2 ? R[0] : lx === 3 ? R[1] : R[2]; // open barrel ends
    }
    if (y === 12) return cl(R, 4);
    if (y === 13) return S.wood[3]; // fascia board
    if (y === 14) return S.wood[2];
    return S.wood[0];
  });
}

function style(name, body, R, o = {}) {
  const n = o.n ?? 3;
  addV(`roof_${name}`, Array.from({ length: n }, (_, v) => fill((x, y) => body(x, y, v))));
  add(`roof_${name}_ridge`, ridgeCap(body, R, o.ridge || {}));
  add(`roof_${name}_eave`, eave(body, R, o.eave || {}));
}

style("red", barrel(S.roofRed), S.roofRed, { eave: { barrelEnds: true } });
style("orange", barrel(S.roofOrange), S.roofOrange, { eave: { barrelEnds: true } });
style("teal", fishscale(S.roofTeal), S.roofTeal);
style("blue", slate(S.roofBlue), S.roofBlue);
style("slate", slate(S.slate), S.slate);
style("shingle", shingle(S.woodLight), S.woodLight);

// thatch: ridge is a bound straw roll with rope ties; eave is ragged straw ends (transparent tips)
{
  const R = S.thatch, body = thatch(R);
  style("thatch", body, R, {
    ridge: {
      custom: (x, y) => {
        if (y === 5) return R[0];
        if (mod(x, 8) === 2 && y >= 1 && y <= 4) return S.wood[y === 1 ? 3 : 2]; // rope tie
        return cl(R, [1, 5, 4, 3, 2][y]);
      },
    },
    eave: {
      custom: (x, y) => {
        const cut = 12 + Math.round(pn(x, 0, 8, 111, 1) * 3);
        if (y > cut) return null;
        if (y >= 12) return cl(R, y === cut ? 1 : 2);
        return body(x, y, 0);
      },
    },
  });
}
// palm-leaf thatch: thick frond bundle on the ridge, jagged leaf tips at the eave
{
  const R = S.palm, body = palm(R);
  style("palm", body, R, {
    ridge: {
      custom: (x, y) => {
        if (y === 0) return R[1];
        if (y === 5) return R[0];
        const s = mod(x - y, 4);
        return cl(R, (s === 0 ? 2 : [0, 5, 4, 3, 3][y]));
      },
    },
    eave: {
      custom: (x, y) => {
        if (y < 12) return body(x, y, 0);
        const tip = 12 + [3, 2, 1, 2][mod(x, 4)];
        if (y > tip) return null;
        return cl(R, y === tip ? 2 : 3);
      },
    },
  });
}
// snow-covered roof: rounded snow ridge; eave = snow overhang with icicles
{
  const R = S.snow, body = snowRoof(R);
  style("snow", body, R, {
    n: 2,
    ridge: {
      custom: (x, y) => cl(R, [2, 5, 5, 4, 4, 3][y]),
    },
    eave: {
      custom: (x, y) => {
        if (y < 11) return body(x, y, 0);
        if (y === 11) return R[4];
        if (y === 12) return R[2]; // underside of the overhang
        const len = P.hash(mod(x, 16), 0, 121) < 0.45 ? 1 + Math.floor(P.hash(mod(x, 16), 1, 121) * 3) : 0;
        if (y - 12 <= len) return y - 12 === len ? S.ice[5] : S.ice[3];
        return null;
      },
    },
  });
}
