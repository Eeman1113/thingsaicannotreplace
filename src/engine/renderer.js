// HD-2D renderer: low-res scene render, integer upscale, tilt-shift DOF, bloom, god rays, grade.
//
// Colour pipeline: the scene is lit in linear light and stored in sRGB8 render targets (so samples
// come back linear). Everything physical (DOF, bloom, god rays, haze, tone curve) happens in linear;
// the result is encoded to sRGB once, and the artistic grade (tint, gain/lift, split toning,
// saturation, green taming) runs in display space where those numbers make visual sense.
import * as THREE from "three";
import { VIEW_PITCH, LEAN, STRETCH } from "./sprites.js";
import { U } from "./materials.js";

const LAMP_K = 0.38; // point-light rescale for the linear pipeline
const FS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// golden-angle disc blur; optional soft-knee bright pass for bloom
const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uRad; uniform float uTh; varying vec2 vUv;
  void main(){
    vec3 c = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.39996; float r = sqrt(float(i) + 0.5) / 3.5 * uRad;
      vec2 o = vec2(cos(a), sin(a)) * r * uTexel;
      vec3 v = texture2D(tSrc, vUv + o).rgb;
      #ifdef BRIGHT
        // soft knee on the brightest channel keeps glow coloured (lamps stay amber, not white)
        float m = max(v.r, max(v.g, v.b));
        float k = clamp((m - uTh) / 0.25, 0.0, 1.0);
        v *= k * k * (m - uTh * 0.75) / max(m, 1e-4);
      #endif
      c += v;
    }
    gl_FragColor = vec4(c / 12.0, 1.0);
  }`;

// soft round glow sprite for lamps, windows and fires (alpha-less, used additively)
function makeHaloTexture(n = 32) {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x + 0.5) / n * 2 - 1, dy = (y + 0.5) / n * 2 - 1;
    const r = Math.min(1, Math.sqrt(dx * dx + dy * dy));
    // bright core with a long gentle tail, zero at the edge
    const v = Math.pow(1 - r, 2.2) * 0.75 + Math.pow(Math.max(0, 1 - r * 2.6), 2) * 0.6;
    const i = (y * n + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.round(Math.min(1, v) * 255); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Renderer {
  constructor(canvas, quality) {
    this.canvas = canvas;
    this.q = quality;
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", alpha: false, stencil: false, depth: true, preserveDrawingBuffer: false });
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = quality.shadows;
    r.shadowMap.type = quality.shadowSize >= 2048 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = true;
    this.r = r;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x9fd3e6, 60, 120);
    this.camera = new THREE.PerspectiveCamera(20, 16 / 9, 5, 400);
    this.target = new THREE.Vector3();
    this.ppu = 16;

    // lights
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
    this.sun.castShadow = quality.shadows;
    const sm = quality.shadowSize;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 140;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 2;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b8a4a, 1.1);
    this.scene.add(this.hemi);
    // Point lights the game fills with the nearest emitters each night frame.
    this.pool = [];
    for (let i = 0; i < 12; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 6, 1.6);
      this.pool.push(l); this.scene.add(l);
    }
    this._lastI = new Float32Array(this.pool.length);
    // Glow halos: cheap additive sprites, so every lamp, window and fire in view glows without
    // paying for more point lights in the shaders. They follow glowList (the game's sorted list
    // of nearby emitters) when it is given, otherwise the point-light pool.
    this.glowList = null;
    this.groundAt = null; // optional (x, z) => ground height, for halos on hills
    this.halos = [];
    const haloTex = makeHaloTexture();
    for (let i = 0; i < 40; i++) {
      const hm = new THREE.SpriteMaterial({ map: haloTex, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false });
      const h = new THREE.Sprite(hm);
      h.visible = false; h.renderOrder = 10; h.frustumCulled = false;
      this.halos.push(h); this.scene.add(h);
    }
    this._sunDir = new THREE.Vector3(0, 1, 0);

    // post
    this.post = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.PlaneGeometry(2, 2);
    const blurU = () => ({ tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRad: { value: 1.5 }, uTh: { value: 0.7 } });
    this.blurMat = new THREE.ShaderMaterial({ uniforms: blurU(), vertexShader: FS_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false });
    this.brightMat = new THREE.ShaderMaterial({ uniforms: blurU(), vertexShader: FS_VERT, fragmentShader: BLUR_FRAG, defines: { BRIGHT: "" }, depthTest: false, depthWrite: false });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tSharp: { value: null }, tBlur: { value: null }, tBloom: { value: null }, tBloom2: { value: null }, tNoise: U.uCloud,
        uDof: { value: quality.dof ? 1 : 0 }, uBlurAll: { value: 0 }, uBloom: { value: 0.45 }, uNight: U.uNight, uVig: { value: 0.32 }, uTime: U.uTime,
        uLift: { value: new THREE.Vector3(0, 0, 0) }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.08 },
        uFade: { value: 0 }, uFadeCol: { value: new THREE.Color(0, 0, 0) }, uFocus: { value: 0.5 },
        uSize: { value: new THREE.Vector2(1, 1) }, uView: { value: new THREE.Vector2(1, 1) }, uOff: { value: new THREE.Vector2(0, 0) }, uMargin: { value: 2 },
        uRays: { value: 0.5 }, uRayDir: { value: new THREE.Vector2(0.55, -0.83) }, uRayCol: { value: new THREE.Color(1, 0.9, 0.7) }, uRayCam: { value: new THREE.Vector2() },
        uHaze: { value: new THREE.Color(0.75, 0.86, 0.95) }, uHazeAmt: { value: 0.12 },
        uShadowTint: { value: new THREE.Vector3(-0.02, 0.0, 0.05) }, uHighTint: { value: new THREE.Vector3(0.05, 0.03, -0.02) },
        uShimmer: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
        uGreenDesat: { value: 0.32 }, uGreenDim: { value: 0.05 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSharp, tBlur, tBloom, tBloom2, tNoise; uniform float uBlurAll; uniform float uDof, uBloom, uNight, uVig, uSat, uFade, uFocus, uTime, uMargin, uRays, uHazeAmt, uShimmer, uGreenDesat, uGreenDim;
        uniform vec3 uLift, uGain, uFadeCol, uRayCol, uHaze, uShadowTint, uHighTint, uTint; uniform vec2 uSize, uView, uOff, uRayDir, uRayCam; varying vec2 vUv;
        vec3 toSRGB(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        void main(){
          // sub-pixel smooth camera: the low-res frame is rendered on the pixel grid with a margin,
          // then shifted by the leftover fraction so motion is perfectly smooth at 60fps
          vec2 px = vUv * uView + uMargin + uOff;
          if (uShimmer > 0.0) px.x += sin(px.y * 0.9 + uTime * 4.0) * 0.35 * uShimmer * smoothstep(0.2, 1.0, 1.0 - vUv.y);
          vec2 uv = px / uSize;
          vec3 s = texture2D(tSharp, uv).rgb;
          vec3 b = texture2D(tBlur, uv).rgb;
          // tilt-shift: the far band (top) blurs a little earlier than the near band
          float d = vUv.y > uFocus ? (vUv.y - uFocus) * 1.12 : (uFocus - vUv.y);
          float t = max(smoothstep(0.17, 0.5, d) * uDof, uBlurAll);
          vec3 c = mix(s, b, t);
          float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));

          // god rays: long soft shafts of scattered sun anchored to the world (they stay put as you
          // walk), broken into canopy gaps by stretched noise, strongest on the sun side of the view
          if (uRays > 0.001) {
            float asp = uView.x / uView.y;
            vec2 q = vUv * vec2(asp, 1.0);
            vec2 pd = vec2(-uRayDir.y, uRayDir.x);
            vec2 w = q + uRayCam;
            float across = dot(w, pd), along = dot(w, uRayDir);
            float n1 = texture2D(tNoise, vec2(across * 1.2 + uTime * 0.0035, along * 0.045)).r;
            float n2 = texture2D(tNoise, vec2(across * 2.9 - uTime * 0.006 + 0.37, along * 0.08 + 0.21)).r;
            // normalise the noise (mean 0.5, sd ~0.13) so shafts cover about a third of the view
            float z = ((n1 - 0.5) * 0.62 + (n2 - 0.5) * 0.38) / 0.098;
            float sh = smoothstep(-0.5, 1.9, z);
            sh *= sh;
            sh *= 0.8 + 0.2 * sin(uTime * 0.35 + across * 3.0);
            // enter from the sun side of the frame, fade toward the far edge and the bottom
            float src = dot(q - vec2(asp * 0.5, 0.5), uRayDir);
            float fade = smoothstep(0.75, -0.6, src) * (0.45 + 0.55 * smoothstep(0.05, 0.85, vUv.y));
            // scattering reads best against shade; very bright ground barely changes
            float vis = 0.55 + 0.45 * (1.0 - smoothstep(0.08, 0.6, lum));
            float rays = sh * fade * vis * uRays;
            // scattered light picks up a golden cast from the canopy and dust it passes through
            vec3 rc = uRayCol * vec3(1.0, 0.86, 0.62);
            c += rc * rays * 0.4;
            // the floor inside a shaft is a touch brighter too (dappled light)
            c *= 1.0 + rays * 0.25 * rc;
          }

          // bloom: a tight glow and a wide one, both from a soft-knee bright pass
          vec3 bl1 = texture2D(tBloom, uv).rgb, bl2 = texture2D(tBloom2, uv).rgb;
          c += (bl1 * 0.55 + bl2 * 0.75) * uBloom;

          // filmic shoulder in linear light: highlights roll off instead of clipping
          c = mix(c, 0.72 + (c - 0.72) / (1.0 + (c - 0.72) * 2.4), step(0.72, c));

          // ---- display-space grade ----
          c = toSRGB(c);
          // aerial haze toward the top (far) of the view, mixed in display space so darks stay clean
          c = mix(c, toSRGB(uHaze), uHazeAmt * smoothstep(0.3, 1.0, vUv.y));
          c *= uTint;
          c = c * uGain + uLift * (1.0 - c);
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          // split toning: cool shade, warm light
          c += uShadowTint * (1.0 - smoothstep(0.0, 0.5, l)) + uHighTint * smoothstep(0.42, 0.95, l);
          c = mix(vec3(l), c, uSat);
          // soft filmic contrast: gentle S around the mid tones with a lifted toe
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
          // tame vivid greens: grass and leaves soften toward a warm sage, never neon
          float gd = clamp((c.g - max(c.r, c.b)) * 2.4, 0.0, 1.0);
          float lg = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(c, vec3(lg) * vec3(1.04, 1.03, 0.9), gd * uGreenDesat);
          c *= 1.0 - gd * uGreenDim;
          c.r += gd * 0.018;
          // soft-clip chroma so nothing reads as neon (orange paths, red roofs, flowers)
          float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
          c = mix(vec3(lg), c, 1.0 / (1.0 + max(mx - mn - 0.34, 0.0) * 1.5));
          vec2 qv = vUv - 0.5; qv.x *= 1.25;
          c *= 1.0 - uVig * dot(qv, qv) * 2.0;
          c = mix(c, uFadeCol, uFade);
          // one step of dither so slow gradients (haze, rays, vignette) never band
          c += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(quad, this.compMat);
    this.quad.frustumCulled = false;
    this.post.add(this.quad);
    this.rtScene = null;
    this.resize();
  }

  makeRT(w, h, filter, depth) {
    const rt = new THREE.WebGLRenderTarget(w, h, { minFilter: filter, magFilter: filter, depthBuffer: depth, stencilBuffer: false, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
    rt.texture.generateMipmaps = false;
    return rt;
  }

  resize() {
    const W = Math.max(320, window.innerWidth), H = Math.max(200, window.innerHeight);
    // integer pixel scale so every art pixel is the same size on screen
    let scale = this.q.forceScale || Math.max(2, Math.round(H / this.q.targetH));
    scale = Math.min(scale, 8);
    this.scale = scale;
    const w = Math.ceil(W / scale), h = Math.ceil(H / scale);
    // canvas is an exact multiple of the low-res target (may overhang the window by < scale px)
    this.r.setSize(w * scale, h * scale, false);
    this.canvas.style.width = w * scale + "px"; this.canvas.style.height = h * scale + "px";
    this.lw = w; this.lh = h;
    const M = 2; // margin texels for sub-pixel scrolling
    this.margin = M;
    const rw = w + M * 2, rh = h + M * 2;
    this.rw = rw; this.rh = rh;
    this.rtScene?.dispose(); this.rtBlur?.dispose(); this.rtBloom?.dispose(); this.rtBloom2?.dispose();
    this.rtScene = this.makeRT(rw, rh, THREE.NearestFilter, true);
    this.rtBlur = this.makeRT(Math.ceil(rw / 2), Math.ceil(rh / 2), THREE.LinearFilter, false);
    this.rtBloom = this.makeRT(Math.ceil(rw / 4), Math.ceil(rh / 4), THREE.LinearFilter, false);
    this.rtBloom2 = this.makeRT(Math.ceil(rw / 8), Math.ceil(rh / 8), THREE.LinearFilter, false);
    this.camera.aspect = rw / rh;
    this.camera.updateProjectionMatrix();
    this.dist = rh / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.ppu);
    const u = this.compMat.uniforms;
    u.uSize.value.set(rw, rh); u.uView.value.set(w, h); u.uMargin.value = M;
    // scene fog relative to camera distance
    this.scene.fog.near = this.dist * 1.1; this.scene.fog.far = this.dist * 2.4;
  }

  setQuality(q) {
    this.q = q;
    this.r.shadowMap.enabled = q.shadows;
    this.r.shadowMap.type = q.shadowSize >= 2048 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.sun.castShadow = q.shadows;
    if (this.sun.shadow.map && this.sun.shadow.mapSize.x !== q.shadowSize) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    this.compMat.uniforms.uDof.value = q.dof ? 1 : 0;
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  // place camera looking at (x, y, z) world point, snapped to the art pixel grid
  look(x, y, z) {
    const s = 1 / this.ppu;
    // snap along the camera's own screen axes so one step is exactly one art pixel
    const sz = s / Math.sin(VIEW_PITCH);
    const tx = Math.round(x / s) * s, tz = Math.round(z / sz) * sz;
    const ty = y;
    this.target.set(tx, ty, tz);
    const D = this.dist;
    this.camera.position.set(tx, ty + Math.sin(VIEW_PITCH) * D, tz + Math.cos(VIEW_PITCH) * D);
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    // leftover fraction in low-res texels, applied in the composite for perfectly smooth motion
    this._v = this._v || new THREE.Vector3();
    this._v.set(x, ty, z).project(this.camera);
    const off = this.compMat.uniforms.uOff.value;
    off.set(this._v.x * 0.5 * this.rw, this._v.y * 0.5 * this.rh);
    off.x = Math.max(-1.9, Math.min(1.9, off.x)); off.y = Math.max(-1.9, Math.min(1.9, off.y));
    // world anchor for the god-ray pattern, in view-height units (x right, y up on screen)
    const ppuH = this.ppu / this.lh;
    this.compMat.uniforms.uRayCam.value.set((x * ppuH) % 4096, (-z * Math.sin(VIEW_PITCH) * ppuH) % 4096);
  }

  setSun(dir, color, intensity, hemiSky, hemiGround, hemiI) {
    const t = this.target;
    this._sunDir.copy(dir).normalize();
    // snap the shadow camera to whole shadow texels in light space so shadows never shimmer
    const sc = this.sun.shadow.camera;
    const ws = (sc.right - sc.left) / this.sun.shadow.mapSize.x;
    const f = this._sunDir;
    const rx = this._rx || (this._rx = new THREE.Vector3()), ry = this._ry || (this._ry = new THREE.Vector3());
    rx.set(0, 1, 0).cross(f); if (rx.lengthSq() < 1e-6) rx.set(1, 0, 0); rx.normalize();
    ry.copy(f).cross(rx).normalize();
    const a = Math.round(t.dot(rx) / ws) * ws, b = Math.round(t.dot(ry) / ws) * ws, c = t.dot(f);
    const p = this._sp || (this._sp = new THREE.Vector3());
    p.copy(rx).multiplyScalar(a).addScaledVector(ry, b).addScaledVector(f, c);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(f, 60);
    this.sun.target.updateMatrixWorld();
    this.sun.color.copy(color); this.sun.intensity = intensity;
    this.hemi.color.copy(hemiSky); this.hemi.groundColor.copy(hemiGround); this.hemi.intensity = hemiI;
  }

  // per-frame look that belongs to the renderer: ray response to sun height, bloom by time of day,
  // lamp light falloff and glowing halos around every active light
  frameLook() {
    const u = this.compMat.uniforms, night = U.uNight.value;
    const elev = this._sunDir.y;
    // shafts are a low-sun phenomenon: a whisper at noon, full at dawn and golden hour
    // and they need a real sun: gone once it is below the trees at dusk and before dawn
    u.uRays.value *= (0.3 + 0.7 * (1 - THREE.MathUtils.smoothstep(elev, 0.5, 0.92))) * (1 - THREE.MathUtils.smoothstep(night, 0.0, 0.45));
    u.uBloom.value = 0.22 + night * 0.9;
    const th = 0.78 - night * 0.3;
    this.brightMat.uniforms.uTh.value = th;
    for (let i = 0; i < this.pool.length; i++) {
      const pl = this.pool[i];
      // the game sets pool intensities each frame; rescale once for the linear pipeline
      if (pl.intensity !== this._lastI[i]) { pl.intensity *= LAMP_K; this._lastI[i] = pl.intensity; }
    }
    const halos = this.halos, list = this.glowList;
    let n = 0;
    if (night >= 0.05) {
      if (list) {
        const t = U.uTime.value;
        for (let i = 0; i < list.length && n < halos.length; i++) {
          const l = list[i];
          const fl = l.flicker ? 0.85 + Math.sin(t * 13 + l.x) * 0.08 + Math.sin(t * 7.3 + l.z) * 0.07 : 1;
          this.placeHalo(halos[n++], l.x, l.y, l.z, l.color, !!l.window, fl, night, l.gy);
        }
      } else {
        for (let i = 0; i < this.pool.length && n < halos.length; i++) {
          const pl = this.pool[i];
          if (pl.intensity <= 0.001 || pl.visible === false) continue;
          const base = pl.intensity / LAMP_K / Math.max(0.05, night * Math.PI * 1.4); // ~1.4 window, ~3.2 lamp/fire
          const win = base < 2.2;
          this.placeHalo(halos[n++], pl.position.x, pl.position.y - 0.4, pl.position.z - 0.2, pl.color, win, base / (win ? 1.4 : 3.2), night);
        }
      }
    }
    for (let i = n; i < halos.length; i++) halos[i].visible = false;
  }

  placeHalo(h, x, ly, lz, color, win, fl, night, gy) {
    const sinP = Math.sin(VIEW_PITCH), cosP = Math.cos(VIEW_PITCH);
    if (win) h.position.set(x, ly, lz + 0.1);
    else {
      // sprite lights sit on a quad that leans back: put the halo on the drawn bulb itself
      // ground under the light: given by the light, by the game's height lookup, or the camera's
      const y0 = gy ?? (this.groundAt ? this.groundAt(x, lz) : this.target.y);
      const d = Math.max(0, (ly - 0.1 - y0) / 1.05);
      h.position.set(x, y0 + d * STRETCH * Math.cos(LEAN), lz + 0.1 - d * STRETCH * Math.sin(LEAN));
    }
    // pull toward the camera along the view ray (same screen spot) so the halo clears its sprite
    h.position.y += sinP * 0.6; h.position.z += cosP * 0.6;
    const g = Math.min(1, night * 1.4) * (win ? 0.42 : 0.8) * Math.min(1.3, fl);
    h.material.color.copy(color).multiplyScalar(g);
    const sz = win ? 1.4 : 2.3;
    h.scale.set(sz, sz, 1);
    h.visible = true;
  }

  render() {
    const r = this.r;
    this.frameLook();
    r.setRenderTarget(this.rtScene);
    r.render(this.scene, this.camera);
    // DOF blur (half res) from the sharp image
    this.quad.material = this.blurMat;
    const bu = this.blurMat.uniforms;
    bu.tSrc.value = this.rtScene.texture; bu.uTexel.value.set(1 / this.rw, 1 / this.rh); bu.uRad.value = 2.2;
    r.setRenderTarget(this.rtBlur); r.render(this.post, this.postCam);
    // bloom: bright pass (quarter res) then a wide blur (eighth res)
    this.quad.material = this.brightMat;
    const gu = this.brightMat.uniforms;
    gu.tSrc.value = this.rtBlur.texture; gu.uTexel.value.set(2 / this.rw, 2 / this.rh); gu.uRad.value = 3.0;
    r.setRenderTarget(this.rtBloom); r.render(this.post, this.postCam);
    this.quad.material = this.blurMat;
    bu.tSrc.value = this.rtBloom.texture; bu.uTexel.value.set(4 / this.rw, 4 / this.rh); bu.uRad.value = 4.0;
    r.setRenderTarget(this.rtBloom2); r.render(this.post, this.postCam);
    // composite to screen
    this.quad.material = this.compMat;
    const u = this.compMat.uniforms;
    u.tSharp.value = this.rtScene.texture; u.tBlur.value = this.rtBlur.texture; u.tBloom.value = this.rtBloom.texture; u.tBloom2.value = this.rtBloom2.texture;
    r.setRenderTarget(null);
    r.render(this.post, this.postCam);
  }

  // world -> screen CSS pixels (for DOM speech bubbles / prompts)
  project(v, out) {
    const p = v.clone().project(this.camera);
    const o = this.compMat.uniforms.uOff.value;
    out.x = ((p.x * 0.5 + 0.5) * this.rw - this.margin - o.x) * this.scale;
    out.y = ((-p.y * 0.5 + 0.5) * this.rh - this.margin + o.y) * this.scale;
    out.z = p.z;
    return out;
  }
}
