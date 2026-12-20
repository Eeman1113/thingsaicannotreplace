// Decode index-encoded character pixels (R = part*16+8, G = shade*64+32) into real colors.
// Usage (Node):
//   const D = require("./char_decode.js");
//   const pal = JSON.parse(fs.readFileSync("assets/chars_palettes.json"));
//   const set = D.makeSet(pal, { skin: "tan", hair: "black", shirt: "teal", pants: "denim", shoes: "leather", extra: "cream", hat: "red" });
//   const colored = D.decode(P.crop(sheet, x, y, 32, 32), set);       // P.Buf in, P.Buf out
// The same logic is what the game's shader does: part -> ramp, shade -> step.
"use strict";
const P = require("./pixel.js");

const toCol = (c) => (typeof c === "number" ? c : Array.isArray(c) ? P.rgb(c[0], c[1], c[2]) : P.rgb(parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)));

// returns { part: [4 packed colors] } for parts 0..11
function makeSet(pal, ch = {}) {
  // groups are arrays of ramps (chars_palettes.json); key = index or a name from pal.names[group]
  const pick = (group, key) => {
    const g = pal[group];
    let r;
    if (Array.isArray(g)) {
      const idx = typeof key === "number" ? key : pal.names && pal.names[group] ? pal.names[group].indexOf(key) : 0;
      r = g[idx >= 0 ? idx % g.length : 0];
    } else r = g[key] || g[Object.keys(g)[0]];
    return r.map(toCol);
  };
  const set = {};
  for (const k of Object.keys(pal.fixed)) set[k] = pal.fixed[k].map(toCol);
  set[1] = pick("skin", ch.skin);
  set[2] = pick("hair", ch.hair);
  set[3] = pick("cloth", ch.shirt);
  set[4] = pick("cloth", ch.pants);
  set[5] = pal.shoes ? pick("shoes", ch.shoes) : pick("cloth", ch.shoes);
  set[6] = pick("cloth", ch.extra ?? ch.shirt);
  if (ch.hat) set.hat = pick("cloth", ch.hat); // optional: ramp used for part 6 on headwear overlays
  return set;
}

function randomChoice(pal, rnd) {
  const r = (g) => Math.floor(rnd() * (Array.isArray(pal[g]) ? pal[g].length : Object.keys(pal[g]).length));
  return { skin: r("skin"), hair: r("hair"), shirt: r("cloth"), pants: r("cloth"), shoes: r("shoes"), extra: r("cloth"), hat: r("cloth") };
}

// decode one buffer; opt.hat: use set.hat for part 6 (headwear overlays)
function decode(buf, set, opt = {}) {
  const out = new P.Buf(buf.w, buf.h);
  for (let i = 0; i < buf.px.length; i++) {
    const c = buf.px[i];
    if (!(c >>> 24)) continue;
    const part = ((c & 255) - 8) >> 4, shade = (((c >>> 8) & 255) - 32) >> 6;
    const ramp = part === 6 && opt.hat && set.hat ? set.hat : set[part];
    out.px[i] = ramp ? ramp[Math.max(0, Math.min(3, shade))] : P.rgb(255, 0, 255);
  }
  return out;
}

// composite overlay (hair/hat) onto a decoded body frame at the head anchor
// body: decoded P.Buf (cell), ov: decoded overlay P.Buf, head: [hx, hy], ovAnchor: [ax, ay]
function overlay(body, ov, head, ovAnchor) {
  const ox = head[0] - ovAnchor[0], oy = head[1] - ovAnchor[1];
  for (let y = 0; y < ov.h; y++)
    for (let x = 0; x < ov.w; x++) {
      const c = ov.px[y * ov.w + x];
      if (!(c >>> 24)) continue;
      const bx = x + ox, by = y + oy;
      if (bx >= 0 && by >= 0 && bx < body.w && by < body.h) body.px[by * body.w + bx] = c;
    }
  return body;
}

module.exports = { decode, makeSet, randomChoice, overlay, toCol };
