// HD-2D renderer: low-res scene render, integer upscale, tilt-shift DOF, bloom, grade.
import * as THREE from "three";
import { VIEW_PITCH } from "./sprites.js";
import { U } from "./materials.js";

const FS_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class Renderer {
  constructor(canvas, quality) {
    this.canvas = canvas;
    this.q = quality;
    const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", alpha: false, stencil: false, depth: true, preserveDrawingBuffer: false });
    r.setPixelRatio(1);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = quality.shadows;
    r.shadowMap.type = THREE.PCFShadowMap;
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
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b8a4a, 1.1);
    this.scene.add(this.hemi);
    this.pool = [];
    for (let i = 0; i < 12; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 6, 1.6);
      this.pool.push(l); this.scene.add(l);
    }

    // post
    this.post = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.PlaneGeometry(2, 2);
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRad: { value: 1.5 } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uRad; varying vec2 vUv;
        void main(){
          vec3 c = vec3(0.0); float w = 0.0;
          for (int i = 0; i < 12; i++) {
            float a = float(i) * 2.39996; float r = sqrt(float(i) + 0.5) / 3.5 * uRad;
            vec2 o = vec2(cos(a), sin(a)) * r * uTexel;
            c += texture2D(tSrc, vUv + o).rgb; w += 1.0;
          }
          gl_FragColor = vec4(c / w, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tSharp: { value: null }, tBlur: { value: null }, tBloom: { value: null },
        uDof: { value: quality.dof ? 1 : 0 }, uBloom: { value: 0.45 }, uNight: U.uNight, uVig: { value: 0.32 }, uTime: U.uTime,
        uLift: { value: new THREE.Vector3(0, 0, 0) }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.08 },
        uFade: { value: 0 }, uFadeCol: { value: new THREE.Color(0, 0, 0) }, uFocus: { value: 0.5 },
        uSize: { value: new THREE.Vector2(1, 1) }, uView: { value: new THREE.Vector2(1, 1) }, uOff: { value: new THREE.Vector2(0, 0) }, uMargin: { value: 2 },
        uRays: { value: 0.5 }, uRayDir: { value: new THREE.Vector2(0.55, -0.83) }, uRayCol: { value: new THREE.Color(1, 0.9, 0.7) },
        uHaze: { value: new THREE.Color(0.75, 0.86, 0.95) }, uHazeAmt: { value: 0.12 },
        uShadowTint: { value: new THREE.Vector3(-0.02, 0.0, 0.05) }, uHighTint: { value: new THREE.Vector3(0.05, 0.03, -0.02) },
        uShimmer: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) },
        uGreenDesat: { value: 0.5 }, uGreenDim: { value: 0.1 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSharp, tBlur, tBloom; uniform float uDof, uBloom, uNight, uVig, uSat, uFade, uFocus, uTime, uMargin, uRays, uHazeAmt, uShimmer, uGreenDesat, uGreenDim;
        uniform vec3 uLift, uGain, uFadeCol, uRayCol, uHaze, uShadowTint, uHighTint, uTint; uniform vec2 uSize, uView, uOff, uRayDir; varying vec2 vUv;
        float h1(float n){ return fract(sin(n) * 43758.5453); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(h1(i), h1(i + 1.0), f); }
        void main(){
          // sub-pixel smooth camera: the low-res frame is rendered on the pixel grid with a margin,
          // then shifted by the leftover fraction so motion is perfectly smooth at 60fps
          vec2 px = vUv * uView + uMargin + uOff;
          if (uShimmer > 0.0) px.x += sin(px.y * 0.9 + uTime * 4.0) * 0.35 * uShimmer * smoothstep(0.2, 1.0, 1.0 - vUv.y);
          vec2 uv = px / uSize;
          vec3 s = texture2D(tSharp, uv).rgb;
          vec3 b = texture2D(tBlur, uv).rgb;
          float d = abs(vUv.y - uFocus);
          float t = smoothstep(0.16, 0.5, d) * uDof;
          vec3 c = mix(s, b, t);
          // bloom: soft glow around bright things, much stronger at night for lamps and windows
          vec3 bl = texture2D(tBloom, uv).rgb;
          float th = mix(0.66, 0.38, uNight);
          c += max(bl - th, 0.0) * uBloom * (1.2 + uNight * 2.6);
          c += bl * 0.06 * (1.0 - uNight);
          // god rays: slanted shafts of sun that drift slowly, strongest at the top of the frame
          if (uRays > 0.001) {
            vec2 q = vUv * vec2(uView.x / uView.y, 1.0);
            vec2 pd = vec2(-uRayDir.y, uRayDir.x);
            float across = dot(q, pd) * 7.0;
            float along = dot(q, uRayDir);
            float sh = n1(across * 1.3 + uTime * 0.05) * 0.6 + n1(across * 3.1 - uTime * 0.08) * 0.4;
            sh = smoothstep(0.45, 0.9, sh);
            float fade = smoothstep(1.2, -0.2, along + 0.55) * (0.55 + 0.45 * smoothstep(0.0, 0.7, vUv.y));
            float lum = dot(s, vec3(0.3, 0.59, 0.11));
            float rays = sh * fade * uRays * (0.55 + lum * 0.8);
            c = 1.0 - (1.0 - c) * (1.0 - clamp(rays * uRayCol * 0.85, 0.0, 1.0));
          }
          // aerial haze toward the top (far) of the view
          c = mix(c, uHaze, uHazeAmt * smoothstep(0.35, 1.0, vUv.y));
          // grade: region tint, gain/lift, split toning (cool shadows, warm highlights), saturation
          c *= uTint;
          c = c * uGain + uLift;
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          c += uShadowTint * (1.0 - smoothstep(0.0, 0.55, l)) + uHighTint * smoothstep(0.45, 1.0, l);
          c = mix(vec3(l), c, uSat);
          // tame vivid greens: grass and leaves get softer, a touch darker and warmer (olive, not neon)
          float gd = clamp((c.g - max(c.r, c.b)) * 2.2, 0.0, 1.0);
          float lg = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(c, vec3(lg) * vec3(1.03, 1.04, 0.9), gd * uGreenDesat);
          c *= 1.0 - gd * uGreenDim;
          c.r += gd * 0.025;
          // soft-clip chroma so nothing reads as neon (orange paths, red roofs, flowers)
          float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
          float chroma = mx - mn;
          c = mix(vec3(lg), c, 1.0 / (1.0 + max(chroma - 0.32, 0.0) * 1.6));
          // gentle filmic shoulder so highlights roll off instead of clipping
          c = c / (1.0 + max(c - 0.82, 0.0) * 1.4);
          vec2 qv = vUv - 0.5; qv.x *= 1.25;
          c *= 1.0 - uVig * dot(qv, qv) * 2.0;
          c = mix(c, uFadeCol, uFade);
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
    this.rtScene?.dispose(); this.rtBlur?.dispose(); this.rtBloom?.dispose();
    this.rtScene = this.makeRT(rw, rh, THREE.NearestFilter, true);
    this.rtBlur = this.makeRT(Math.ceil(rw / 2), Math.ceil(rh / 2), THREE.LinearFilter, false);
    this.rtBloom = this.makeRT(Math.ceil(rw / 4), Math.ceil(rh / 4), THREE.LinearFilter, false);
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
  }

  setSun(dir, color, intensity, hemiSky, hemiGround, hemiI) {
    const t = this.target;
    // snap the shadow camera to texel steps so shadows don't shimmer
    const ws = (this.sun.shadow.camera.right - this.sun.shadow.camera.left) / this.sun.shadow.mapSize.x;
    const sx = Math.round(t.x / ws) * ws, sz = Math.round(t.z / ws) * ws;
    this.sun.target.position.set(sx, t.y, sz);
    this.sun.position.set(sx + dir.x * 60, t.y + dir.y * 60, sz + dir.z * 60);
    this.sun.target.updateMatrixWorld();
    this.sun.color.copy(color); this.sun.intensity = intensity;
    this.hemi.color.copy(hemiSky); this.hemi.groundColor.copy(hemiGround); this.hemi.intensity = hemiI;
  }

  render() {
    const r = this.r;
    r.setRenderTarget(this.rtScene);
    r.render(this.scene, this.camera);
    // DOF blur (half res) and bloom (quarter res) from the sharp image
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tSrc.value = this.rtScene.texture;
    this.blurMat.uniforms.uTexel.value.set(1 / this.rw, 1 / this.rh);
    this.blurMat.uniforms.uRad.value = 2.2;
    r.setRenderTarget(this.rtBlur); r.render(this.post, this.postCam);
    this.blurMat.uniforms.tSrc.value = this.rtBlur.texture;
    this.blurMat.uniforms.uTexel.value.set(2 / this.rw, 2 / this.rh);
    this.blurMat.uniforms.uRad.value = 3.5;
    r.setRenderTarget(this.rtBloom); r.render(this.post, this.postCam);
    // composite to screen
    this.quad.material = this.compMat;
    const u = this.compMat.uniforms;
    u.tSharp.value = this.rtScene.texture; u.tBlur.value = this.rtBlur.texture; u.tBloom.value = this.rtBloom.texture;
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
