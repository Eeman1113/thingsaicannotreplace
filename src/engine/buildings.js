// Builds 3D houses (box walls + gabled roof) textured from the tile atlas.
// Windows switch to their lit decal at night and glow; door on the south wall.
import * as THREE from "three";
import { STEP } from "./terrain.js";

export class BuildingBuilder {
  constructor(world, assets, material) {
    this.w = world; this.a = assets; this.mat = material;
    const T = assets.tiles;
    this.cu = T.cell / T.w; this.cv = T.cell / T.h;
    const names = [...T.groups.keys()];
    this.find = (...needles) => {
      for (const n of needles) {
        if (T.groups.has(n)) return T.groups.get(n);
        if (T.map.has(n)) return [T.map.get(n)];
      }
      return null;
    };
    this.fuzzy = (must, ...prefer) => {
      const cands = names.filter((n) => must.every((m) => n.includes(m)));
      for (const p of prefer) { const c = cands.find((n) => n.includes(p)); if (c) return T.groups.get(c); }
      return cands.length ? T.groups.get(cands[0]) : null;
    };
    this.cache = {};
  }

  style(kind, style) {
    const k = kind + ":" + style;
    if (this.cache[k] !== undefined) return this.cache[k];
    let r = null;
    const s = style.replace("plaster_warm", "plaster_warm");
    if (kind === "wall") r = this.find("wall_" + s, s + "_wall") || this.fuzzy(["wall", s.split("_")[0]], "wall_" + s) || this.fuzzy(["wall"], "plaster");
    else if (kind === "roof") r = this.find("roof_" + s, s + "_roof") || this.fuzzy(["roof", s], "roof_" + s) || this.fuzzy(["roof"], "red");
    else if (kind === "ridge") r = this.find("roof_" + s + "_ridge", "ridge_" + s) || this.fuzzy(["ridge", s]) || null;
    else if (kind === "eave") r = this.find("roof_" + s + "_eave", "eave_" + s, "roof_" + s + "_edge") || this.fuzzy(["eave", s]) || null;
    this.cache[k] = r;
    return r;
  }

  build(list) {
    const pos = [], uv = [], uv2 = [], anim = [], emit = [], alt = [], nrm = [], idx = [];
    const lights = [];
    let vtx = 0;
    const cu = this.cu, cv = this.cv, eps = 0.02 / 16;
    const uvOf = (t) => [t.x * cu, t.y * cv];
    // quad with tile texture; p = TL, TR, BR, BL; repeat = [ru, rv] tile repeats across the quad
    const quad = (p, n, t, t2, opts = {}) => {
      const [u0, v0] = uvOf(t);
      const us = [u0 + eps, u0 + cu - eps, u0 + cu - eps, u0 + eps];
      const vtop = opts.vcrop0 ? v0 + cv * opts.vcrop0 : v0;
      const vs = [vtop + eps, vtop + eps, v0 + cv - eps, v0 + cv - eps];
      if (opts.tri) { us[0] = us[1] = u0 + cu / 2; }
      let o = [0, 0];
      if (t2) o = uvOf(t2);
      const ous = [o[0] + eps, o[0] + cu - eps, o[0] + cu - eps, o[0] + eps], ovs = [o[1] + eps, o[1] + eps, o[1] + cv - eps, o[1] + cv - eps];
      const a2 = opts.alt ? [(opts.alt.x - t2.x) * cu, (opts.alt.y - t2.y) * cv] : [0, 0];
      for (let k = 0; k < 4; k++) {
        pos.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        nrm.push(n[0], n[1], n[2]);
        uv.push(us[k], vs[k]);
        uv2.push(ous[k], ovs[k]);
        anim.push(1, 1, 1, t2 ? 1 : 0);
        emit.push(opts.emit ? 1 : 0);
        alt.push(a2[0], a2[1]);
      }
      idx.push(vtx, vtx + 3, vtx + 2, vtx, vtx + 2, vtx + 1);
      vtx += 4;
    };
    const hv = (a, b, c) => (((Math.imul(a, 374761393) + Math.imul(b, 668265263) + c * 977) >>> 0) % 1000) / 1000;
    const pickV = (g, a, b, c = 0) => (g ? g[Math.floor(hv(a, b, c) * g.length) % g.length] : null);

    const T = this.a.tiles;
    const one = (n) => (T.map.get(n + "_0") || T.map.get(n) || null);
    const WIN = ["window_wood", "window_white", "window_shutter", "window_flowers"].filter((n) => one(n));
    const DOOR = ["door_wood", "door_teal", "door_red", "door_blue"].filter((n) => one(n + "_top"));
    const chimney = this.find("chimney");

    for (const b of list) {
      const base = this.w.level(b.door[0], b.door[1] - 1) * STEP;
      const wallG = this.style("wall", b.wall) || this.style("wall", "plaster");
      const roofG = this.style("roof", b.roof) || this.style("roof", "red");
      const ridgeG = this.style("ridge", b.roof);
      const eaveG = this.style("eave", b.roof);
      if (!wallG || !roofG) continue;
      const x0 = b.x, x1 = b.x + b.w, z0 = b.y, z1 = b.y + b.d, H = b.h;
      const top = base + H;
      const doorCol = b.door[0];
      const wn = WIN.length ? WIN[Math.floor(hv(b.id, 4, 4) * WIN.length)] : null;
      const winUn = wn ? [one(wn)] : null, winLit = wn && one(wn + "_lit") ? [one(wn + "_lit")] : null;
      const dn = DOOR.length ? DOOR[Math.floor(hv(b.id, 5, 5) * DOOR.length)] : null;
      const doorTop = dn ? [one(dn + "_top")] : null, doorBot = dn ? [one(dn + "_bottom")] : null;
      const baseG = this.find("wall_" + b.wall + "_base");
      // ---- south wall ----
      for (let r = 0; r < H; r++) for (let c = 0; c < b.w; c++) {
        const x = x0 + c, yb = base + r, yt = yb + 1;
        const wt = r === 0 && baseG ? pickV(baseG, x, r, b.id) : pickV(wallG, x, r, b.id);
        let dec = null, opt = {};
        if (x === doorCol && r === 0 && doorBot) dec = doorBot[0];
        else if (x === doorCol && r === 1 && doorTop) dec = doorTop[0];
        else if (r === (H >= 3 ? 1 : 1) && (c % 2 === (doorCol - x0) % 2 ? 0 : 1) === 1 && winUn) {
          dec = winUn[0]; if (winLit) opt = { alt: winLit[0], emit: hv(b.id, c, 3) < 0.75 };
        }
        quad([x, yt, z1, x + 1, yt, z1, x + 1, yb, z1, x, yb, z1], [0, 0, 1], wt, dec, opt);
        if (opt.emit && r === 1) lights.push({ x: x + 0.5, y: yb + 0.5, z: z1 + 0.6, color: new THREE.Color("#ffb45a"), r: 3, window: true });
      }
      // ---- east / west walls ----
      for (let r = 0; r < H; r++) for (let c = 0; c < b.d; c++) {
        const yb = base + r, yt = yb + 1;
        const zz = z0 + c;
        const win = r === 1 && c === Math.floor(b.d / 2) && winUn;
        const opt = win && winLit ? { alt: winLit[0], emit: true } : {};
        quad([x1, yt, zz + 1, x1, yt, zz, x1, yb, zz, x1, yb, zz + 1], [1, 0, 0], pickV(wallG, zz, r, b.id + 1), win ? winUn[0] : null, opt);
        quad([x0, yt, zz, x0, yt, zz + 1, x0, yb, zz + 1, x0, yb, zz], [-1, 0, 0], pickV(wallG, zz, r, b.id + 2), win ? winUn[0] : null, opt);
      }
      // ---- north wall (only for shadows / silhouette) ----
      for (let r = 0; r < H; r++) for (let c = 0; c < b.w; c++) {
        const x = x0 + c, yb = base + r, yt = yb + 1;
        quad([x + 1, yt, z0, x, yt, z0, x, yb, z0, x + 1, yb, z0], [0, 0, -1], pickV(wallG, x, r, b.id + 3), null);
      }
      // ---- gabled roof, ridge running east-west ----
      const ov = 0.35, rise = Math.max(1.2, b.d * 0.42);
      const zm = (z0 + z1) / 2, ridgeY = top + rise;
      const slopeLen = Math.hypot(zm - (z0 - ov), rise + 0.2);
      const rows = Math.max(1, Math.round(slopeLen));
      const xa = x0 - ov, xb = x1 + ov;
      const cols = Math.max(1, Math.round(xb - xa));
      const colW = (xb - xa) / cols;
      for (const side of [1, -1]) {
        // side 1 = south slope (faces camera), -1 = north slope
        const zEave = side === 1 ? z1 + ov : z0 - ov;
        const yEave = top - 0.2;
        const n = new THREE.Vector3(0, zm - zEave === 0 ? 1 : Math.abs(zEave - zm), (ridgeY - yEave) * side).normalize();
        for (let r = 0; r < rows; r++) {
          // r = 0 at ridge
          const f0 = r / rows, f1 = (r + 1) / rows;
          const zt = zm + (zEave - zm) * f0, zb = zm + (zEave - zm) * f1;
          const yt = ridgeY + (yEave - ridgeY) * f0, yb = ridgeY + (yEave - ridgeY) * f1;
          for (let c = 0; c < cols; c++) {
            const xl = xa + c * colW, xr = xl + colW;
            let g = roofG;
            if (r === 0 && ridgeG) g = ridgeG;
            else if (r === rows - 1 && eaveG) g = eaveG;
            const t = pickV(g, c, r, b.id + (side === 1 ? 5 : 6));
            if (side === 1) quad([xl, yt, zt, xr, yt, zt, xr, yb, zb, xl, yb, zb], [n.x, n.y, n.z], t, null);
            else quad([xr, yt, zt, xl, yt, zt, xl, yb, zb, xr, yb, zb], [n.x, n.y, n.z], t, null);
          }
        }
      }
      // gable triangles (as degenerate quads: top two corners at ridge)
      const gt = pickV(wallG, b.id, 9, 1);
      quad([x1, ridgeY, zm, x1, ridgeY, zm, x1, top, z0, x1, top, z1], [1, 0, 0], gt, null, { tri: true });
      quad([x0, ridgeY, zm, x0, ridgeY, zm, x0, top, z1, x0, top, z0], [-1, 0, 0], gt, null, { tri: true });
      // chimney
      if (chimney && hv(b.id, 1, 2) < 0.5) {
        const cxp = x0 + 0.6 + hv(b.id, 2, 2) * (b.w - 1.6), czp = zm + 0.2;
        const ct = chimney[0];
        const y0c = ridgeY - 0.6, y1c = ridgeY + 0.6;
        quad([cxp, y1c, czp + 0.5, cxp + 0.5, y1c, czp + 0.5, cxp + 0.5, y0c, czp + 0.5, cxp, y0c, czp + 0.5], [0, 0, 1], ct, null);
        quad([cxp + 0.5, y1c, czp + 0.5, cxp + 0.5, y1c, czp, cxp + 0.5, y0c, czp, cxp + 0.5, y0c, czp + 0.5], [1, 0, 0], ct, null);
        quad([cxp, y1c, czp, cxp + 0.5, y1c, czp, cxp + 0.5, y1c, czp + 0.5, cxp, y1c, czp + 0.5], [0, 1, 0], ct, null);
        b.chimney = { x: cxp + 0.25, y: y1c + 0.1, z: czp + 0.25 };
      }
    }
    if (!vtx) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("aUv2", new THREE.Float32BufferAttribute(uv2, 2));
    geo.setAttribute("aAnim", new THREE.Float32BufferAttribute(anim, 4));
    geo.setAttribute("aEmit", new THREE.Float32BufferAttribute(emit, 1));
    geo.setAttribute("aAlt", new THREE.Float32BufferAttribute(alt, 2));
    geo.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    return { mesh, lights };
  }
}
