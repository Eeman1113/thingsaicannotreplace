// Custom materials built on three's Lambert so we keep real lights + shadow maps,
// patched with onBeforeCompile for atlases, animation, palette swap and cloud shadows.
import * as THREE from "three";

export const U = {
  uTime: { value: 0 },
  uNight: { value: 0 },        // 0 day .. 1 deep night
  uCloud: { value: null },     // cloud noise texture
  uCloudAmt: { value: 0.22 },
  uWind: { value: new THREE.Vector2(0.012, 0.006) },
  uTileCell: { value: new THREE.Vector2(1 / 64, 1 / 64) },
  uWet: { value: 0 },
  uWindAmt: { value: 1 },
};

const CLOUD_FRAG = /* glsl */ `
  #ifdef USE_CLOUDS
    float cl = texture2D(uCloud, vWorldXZ * 0.006 + uWind * uTime).r;
    cl = smoothstep(0.4, 0.78, cl);
    // cloud shade is lit by blue sky, so it takes out more warm light than cool
    diffuseColor.rgb *= 1.0 - cl * uCloudAmt * (1.0 - uNight) * vec3(1.08, 1.0, 0.8);
  #endif
`;

function common(shader) {
  Object.assign(shader.uniforms, U);
  shader.uniforms.uWindAmt = U.uWindAmt;
  shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
    varying vec2 vWorldXZ;`);
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
    uniform float uTime; uniform float uNight; uniform sampler2D uCloud; uniform float uCloudAmt; uniform vec2 uWind; uniform float uWet;
    varying vec2 vWorldXZ;
    float bayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4;
      float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i] + 0.5) / 16.0; }`);
}

// ---------- ground / terrain ----------
const PX = `
  // pixel-art AA sampling: texels stay crisp, but texel edges get a one-screen-pixel blend.
  // This stops the shimmer/crawl ("moving roof tiles") when a texel is not exactly one screen
  // pixel (sloped roofs, perspective). box = allowed uv rect so atlas neighbours never bleed in.
  uniform vec2 uTexSize;
  vec2 pxaa(vec2 uv, vec4 box) {
    vec2 p = uv * uTexSize;
    vec2 seam = floor(p + 0.5);
    vec2 d = max(fwidth(p), vec2(1e-4));
    p = seam + clamp((p - seam) / d, -0.5, 0.5);
    p = clamp(p, box.xy * uTexSize + 0.5, box.zw * uTexSize - 0.5);
    return p / uTexSize;
  }
`;

export function makeGroundMaterial(tilesTex) {
  const m = new THREE.MeshLambertMaterial({ map: tilesTex });
  m.defines = { USE_CLOUDS: "" };
  m.onBeforeCompile = (shader) => {
    common(shader);
    shader.uniforms.uTexSize = { value: new THREE.Vector2(tilesTex.image.width, tilesTex.image.height) };
    shader.uniforms.uTileCellF = U.uTileCell;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec2 aUv2; attribute vec4 aAnim; attribute float aEmit; attribute vec2 aAlt;
        uniform float uTime; uniform float uNight; uniform vec2 uTileCell;
        varying vec2 vUv2; varying float vHas2; varying float vEmit;`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        {
          // aAnim: x = base frames, y = fps, z = overlay frames, w = overlay present
          float f0 = aAnim.x > 1.0 ? floor(mod(uTime * aAnim.y, aAnim.x)) : 0.0;
          float f1 = aAnim.z > 1.0 ? floor(mod(uTime * aAnim.y, aAnim.z)) : 0.0;
          vMapUv = uv + vec2(f0 * uTileCell.x, 0.0);
          vUv2 = aUv2 + vec2(f1 * uTileCell.x, 0.0) + aAlt * step(0.45, uNight);
          vHas2 = aAnim.w;
          vEmit = aEmit;
        }`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vUv2; varying float vHas2; varying float vEmit;
        uniform vec2 uTileCellF;
        ${PX}`)
      .replace("#include <map_fragment>", `
        vec2 c0 = floor(vMapUv / uTileCellF) * uTileCellF;
        vec4 baseC = texture2D(map, pxaa(vMapUv, vec4(c0, c0 + uTileCellF)));
        vec4 ovC = vec4(0.0);
        if (vHas2 > 0.5) { vec2 c1 = floor(vUv2 / uTileCellF) * uTileCellF; ovC = texture2D(map, pxaa(vUv2, vec4(c1, c1 + uTileCellF))); baseC.rgb = mix(baseC.rgb, ovC.rgb, ovC.a); }
        diffuseColor *= baseC;
        diffuseColor.rgb *= 1.0 - uWet * 0.18;
        ${CLOUD_FRAG}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // lit windows: warm, slightly over 1 so the bloom picks them up after dark
        totalEmissiveRadiance += vEmit * smoothstep(0.3, 0.75, uNight) * ovC.a * ovC.rgb * vec3(1.35, 1.0, 0.55);`);
  };
  m.customProgramCacheKey = () => "ground";
  return m;
}

// ---------- sprites (props, trees, animals, fx) ----------
// Geometry: unit quad with origin at its bottom-left, leaning back to face the camera.
export function makeSpriteGeometry(tilt) {
  const g = new THREE.BufferGeometry();
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, c, -s, 0, c, -s]);
  const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

const SPRITE_VERT_HEAD = `
  attribute vec4 aRect;   // u0, v0, du(frame width), dv
  attribute vec4 aAnim;   // frames, fps, phase, flip
  attribute vec3 aAnchor; // anchor in quad-local coords (for shadow sampling)
  attribute vec4 aTint;   // rgb multiply, a = alpha (for dither fade)
  attribute float aSway;  // wind sway amount (0 = rigid)
  uniform float uTime; uniform float uWindAmt;
  varying vec4 vTint; varying vec4 vFrame;
`;
const SPRITE_UV = `
  {
    float fr = aAnim.x > 1.0 ? floor(mod(uTime * aAnim.y + aAnim.z, aAnim.x)) : 0.0;
    float ux = aAnim.w > 0.5 ? 1.0 - uv.x : uv.x;
    vMapUv = vec2(aRect.x + (fr + ux) * aRect.z, aRect.y + (1.0 - uv.y) * aRect.w);
    vFrame = vec4(aRect.x + fr * aRect.z, aRect.y, aRect.x + (fr + 1.0) * aRect.z, aRect.y + aRect.w);
    vTint = aTint;
  }
`;

export function makeSpriteMaterial(atlasTex, { charPalette = null, receiveSun = true, blend = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ map: atlasTex, alphaTest: blend ? 0.01 : 0.5, side: THREE.DoubleSide });
  m.defines = { USE_CLOUDS: "" };
  // soft particles (smoke, steam, motes) blend smoothly instead of screen-door dithering
  if (blend) { m.defines.SPRITE_BLEND = ""; m.transparent = true; m.depthWrite = false; }
  if (charPalette) m.defines.CHAR_PALETTE = "";
  m.onBeforeCompile = (shader) => {
    common(shader);
    shader.uniforms.uTexSize = { value: new THREE.Vector2(atlasTex.image.width, atlasTex.image.height) };
    if (charPalette) shader.uniforms.uPal = { value: charPalette };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        ${SPRITE_VERT_HEAD}
        #ifdef CHAR_PALETTE
          attribute float aPal; varying float vPal;
        #endif`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        ${SPRITE_UV}
        #ifdef CHAR_PALETTE
          vPal = aPal;
        #endif`)
      .replace("#include <beginnormal_vertex>", `vec3 objectNormal = vec3(0.0, 1.0, 0.25);`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
        if (aSway > 0.0) {
          vec3 ip = instanceMatrix[3].xyz;
          float ph = uTime * 1.6 + ip.x * 0.37 + ip.z * 0.23;
          float gust = 0.6 + 0.4 * sin(uTime * 0.35 + ip.x * 0.05);
          float w = (sin(ph) + 0.35 * sin(ph * 2.3 + 1.7)) * gust * uWindAmt;
          float k = uv.y * uv.y;
          transformed.x += w * aSway * k / max(0.001, length(instanceMatrix[0].xyz));
        }
        #endif`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        // light + shadow the whole sprite as if it stood at its anchor
        {
          vec4 ap = vec4(aAnchor, 1.0);
          #ifdef USE_INSTANCING
            ap = instanceMatrix * ap;
          #endif
          vec4 wpa = modelMatrix * ap;
          vWorldXZ = wpa.xz;
          #if defined( USE_SHADOWMAP )
            worldPosition = wpa; worldPosition.y += 0.05;
          #endif
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec4 vTint; varying vec4 vFrame;
        ${PX}
        #ifdef CHAR_PALETTE
          uniform sampler2D uPal; varying float vPal;
        #endif`)
      .replace("#include <map_fragment>", `
        #ifdef CHAR_PALETTE
          vec4 sc = texture2D(map, vMapUv); // index data: must be exact texels
        #else
          vec4 sc = texture2D(map, pxaa(vMapUv, vFrame));
        #endif
        #ifdef CHAR_PALETTE
          if (sc.a > 0.5) {
            int part = int(sc.r * 255.0 / 16.0);
            int shade = int(sc.g * 255.0 / 64.0);
            sc.rgb = texelFetch(uPal, ivec2(part * 4 + shade, int(vPal + 0.5)), 0).rgb;
          }
        #endif
        sc.a *= vTint.a;
        #ifndef SPRITE_BLEND
        if (sc.a < 0.98 && sc.a > 0.02) { if (sc.a < bayer4(gl_FragCoord.xy)) discard; else sc.a = 1.0; }
        #endif
        diffuseColor *= vec4(sc.rgb * vTint.rgb, sc.a);
        ${CLOUD_FRAG}`);
  };
  m.customProgramCacheKey = () => (charPalette ? "sprite-char" : blend ? "sprite-blend" : "sprite");
  return m;
}

// depth material so sprites cast correctly cut-out shadows
export function makeSpriteDepthMaterial(atlasTex) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlasTex, alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.uTime;
    shader.uniforms.uWindAmt = U.uWindAmt;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        ${SPRITE_VERT_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
        if (aSway > 0.0) {
          vec3 ip = instanceMatrix[3].xyz;
          float ph = uTime * 1.6 + ip.x * 0.37 + ip.z * 0.23;
          float gust = 0.6 + 0.4 * sin(uTime * 0.35 + ip.x * 0.05);
          float w = (sin(ph) + 0.35 * sin(ph * 2.3 + 1.7)) * gust * uWindAmt;
          transformed.x += w * aSway * uv.y * uv.y / max(0.001, length(instanceMatrix[0].xyz));
        }
        #endif`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        ${SPRITE_UV}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec4 vTint; varying vec4 vFrame;`)
      .replace("#include <alphatest_fragment>", `if (diffuseColor.a * vTint.a < 0.5) discard;`);
  };
  m.customProgramCacheKey = () => "sprite-depth";
  return m;
}

// procedural cloud noise texture (tileable)
export function makeCloudTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const h = (x, y) => {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const vn = (x, y, p) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const w = (a, b) => h(((a % p) + p) % p, ((b % p) + p) % p);
    const a = w(ix, iy), b = w(ix + 1, iy), c = w(ix, iy + 1), d = w(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = 0.5, f = 4, sum = 0;
    for (let o = 0; o < 4; o++) { v += vn(x / size * f, y / size * f, f) * amp; sum += amp; amp *= 0.5; f *= 2; }
    const c = Math.round((v / sum) * 255);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = c; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
