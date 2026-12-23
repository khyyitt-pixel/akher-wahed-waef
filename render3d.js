// render3d.js — Three.js scene: low-poly Egyptian neighbourhood, characters, effects.
import * as THREE from './three.module.min.js?v=my0c5yg4';
import { GLTFLoader } from './GLTFLoader.js?v=my0c5yg4';
import { clone as skeletonClone } from './SkeletonUtils.js?v=my0c5yg4';
import { mergeGeometries } from './BufferGeometryUtils.js?v=my0c5yg4';

const DEG = Math.PI / 180;

// the district currently built into the scene. One at a time: a district is streamed in
// when the player gets near it and disposed when he leaves, so the whole country never
// has to sit in memory at once.
let D = null;
let groundTexCache = null;
let facadeTexCache = null;

function mat(color, opts = {}) {
  return new THREE.MeshLambertMaterial({ color: new THREE.Color(color), flatShading: true, ...opts });
}

const MATS = new Map();
function matC(color, opts) {
  const key = color + JSON.stringify(opts || {});
  let m = MATS.get(key);
  if (!m) { m = mat(color, opts); MATS.set(key, m); }
  return m;
}

function speckleTex(base, dots, count, size) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < count; i++) {
    g.fillStyle = dots[(Math.random() * dots.length) | 0];
    const r = size * (0.5 + Math.random() * 1.7);
    g.fillRect(Math.random() * 128, Math.random() * 128, r, r);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function texMat(base, dots, count, size, repeat) {
  const t = speckleTex(base, dots, count, size);
  t.repeat.set(repeat, repeat);
  return new THREE.MeshLambertMaterial({ map: t });
}

function softDiscTex(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, color + 'e0');
  gr.addColorStop(0.55, color + '70');
  gr.addColorStop(1, color + '00');
  g.fillStyle = gr;
  g.beginPath(); g.arc(64, 64, 64, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function facadeTexRaw() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  const cols = 5, rows = 6;
  const cw = 256 / cols, ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = k * cw + cw * 0.26, y = r * ch + ch * 0.22;
      const w = cw * 0.46, h = ch * 0.42;
      g.fillStyle = 'rgba(46,52,60,' + (0.55 + Math.random() * 0.3).toFixed(2) + ')';
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillRect(x - 2, y + h, w + 4, 3);
    }
  }
  for (let i = 0; i < 90; i++) {
    g.fillStyle = 'rgba(96,84,64,' + (0.03 + Math.random() * 0.07).toFixed(3) + ')';
    g.fillRect(Math.random() * 256, Math.random() * 120, 1 + Math.random() * 3, 50 + Math.random() * 120);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function chuteCanopyGeo() {
  // panelled dome: alternate fabric colours per panel, shaded darker toward the rim,
  // and a scalloped trailing edge so it does not read as a faceted mushroom
  const P = 12, R = 5, RMAX = 3.2, H = 2.3;
  const cA = new THREE.Color('#f6efdd'), cB = new THREE.Color('#d9542f');
  const pos = [], col = [];
  const pt = (a, j) => {
    const t = j / R;
    const r = RMAX * Math.sin(t * Math.PI / 2);
    let y = H * Math.cos(t * Math.PI / 2);
    if (j === R) y -= 0.34 * Math.abs(Math.sin((a * P) / 2));
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const step = (Math.PI * 2) / P;
  for (let k = 0; k < P; k++) {
    const a0 = k * step, a1 = (k + 1) * step;
    const base = k % 2 === 0 ? cA : cB;
    for (let j = 0; j < R; j++) {
      const shade0 = 1 - (j / R) * 0.28, shade1 = 1 - ((j + 1) / R) * 0.28;
      const q = [pt(a0, j), pt(a1, j), pt(a1, j + 1), pt(a0, j), pt(a1, j + 1), pt(a0, j + 1)];
      const sh = [shade0, shade0, shade1, shade0, shade1, shade1];
      for (let v = 0; v < 6; v++) {
        pos.push(q[v][0], q[v][1], q[v][2]);
        col.push(base.r * sh[v], base.g * sh[v], base.b * sh[v]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function stuccoTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  // soft blotches
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 10 + Math.random() * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() < 0.55;
    gr.addColorStop(0, dark ? 'rgba(120,104,80,0.20)' : 'rgba(255,255,255,0.24)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // vertical weather streaks
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256;
    g.fillStyle = 'rgba(104,90,68,' + (0.03 + Math.random() * 0.07).toFixed(3) + ')';
    g.fillRect(x, Math.random() * 160, 1 + Math.random() * 3, 40 + Math.random() * 90);
  }
  // plaster grain
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(90,78,58,0.10)' : 'rgba(255,255,255,0.12)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function groundTextureRaw() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#cdb58c';
  g.fillRect(0, 0, 1024, 1024);
  const cols = ['#c3aa80', '#d7c39b', '#bfa77c', '#dbcaa6', '#b89e73', '#cdb894', '#c9ae83'];
  // soft blended blobs, no hard edges
  for (let i = 0; i < 380; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, r = 34 + Math.random() * 180;
    const col = cols[(Math.random() * cols.length) | 0];
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col + 'b0');
    gr.addColorStop(0.55, col + '58');
    gr.addColorStop(1, col + '00');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // dried cracks and swept sand streaks
  g.strokeStyle = 'rgba(120,102,74,0.32)';
  for (let i = 0; i < 46; i++) {
    g.lineWidth = 0.8 + Math.random() * 1.8;
    let x = Math.random() * 1024, y = Math.random() * 1024;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 90; y += (Math.random() - 0.5) * 90; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 70; i++) {
    g.save();
    g.translate(Math.random() * 1024, Math.random() * 1024);
    g.rotate(Math.random() * Math.PI);
    g.fillStyle = Math.random() < 0.5 ? 'rgba(214,198,166,0.35)' : 'rgba(176,155,120,0.28)';
    g.fillRect(-40 - Math.random() * 60, -1.6, 80 + Math.random() * 120, 2.4 + Math.random() * 2.4);
    g.restore();
  }
  // gravel / grit speckle, coarse enough to survive mipmapping at phone size
  for (let i = 0; i < 26000; i++) {
    const v = Math.random();
    g.fillStyle = v < 0.42 ? 'rgba(132,114,84,.62)' : v < 0.76 ? 'rgba(238,226,199,.7)' : 'rgba(88,74,55,.5)';
    const r = 1.4 + Math.random() * 4.6;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, r, r);
  }
  // pebbles and clumps
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, r = 2.2 + Math.random() * 5.5;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(150,132,100,0.55)' : 'rgba(226,212,184,0.6)';
    g.beginPath(); g.ellipse(x, y, r, r * (0.55 + Math.random() * 0.5), Math.random() * 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 14);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function facadeTex() {
  if (!facadeTexCache) facadeTexCache = facadeTexRaw();
  return facadeTexCache;
}

function groundTexture() {
  if (!groundTexCache) groundTexCache = groundTextureRaw();
  return groundTexCache;
}

function instanced(geo, material, transforms) {
  const im = new THREE.InstancedMesh(geo, material, Math.max(1, transforms.length));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  transforms.forEach((t, i) => {
    v.set(t.x || 0, t.y || 0, t.z || 0);
    e.set(t.rx || 0, t.ry || 0, t.rz || 0);
    q.setFromEuler(e);
    s.set(t.sx || 1, t.sy || 1, t.sz || 1);
    m4.compose(v, q, s);
    im.setMatrixAt(i, m4);
  });
  im.instanceMatrix.needsUpdate = true;
  im.frustumCulled = false;
  return im;
}

function instancedColored(geo, material, transforms) {
  const im = new THREE.InstancedMesh(geo, material, Math.max(1, transforms.length));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  transforms.forEach((t, i) => {
    v.set(t.x || 0, t.y || 0, t.z || 0);
    e.set(t.rx || 0, t.ry || 0, t.rz || 0);
    q.setFromEuler(e);
    sc.set(t.sx || 1, t.sy || 1, t.sz || 1);
    m4.compose(v, q, sc);
    im.setMatrixAt(i, m4);
    col.set(t.color || '#ffffff');
    im.setColorAt(i, col);
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.frustumCulled = false;
  return im;
}

// A phone-class profile: the same game, cheap enough to hold a frame rate on a mid-range
// Android. ?lite=1 forces it, ?full=1 turns it off, otherwise touch devices get it.
const _qs = new URLSearchParams(location.search);
export const LITE = _qs.get('lite') === '1' ? true
  : _qs.get('full') === '1' ? false
  : (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
     || ((window.matchMedia && matchMedia('(pointer: coarse)').matches) && Math.min(screen.width, screen.height) < 900));
window.__lite = LITE;

export class World3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const _dpr = Number(_qs.get('dpr')) || 0;
    this.renderer.setPixelRatio(_dpr || (LITE ? 1 : Math.min(window.devicePixelRatio || 1, 2)));
    this.renderer.setClearColor(0xd8c49c);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = LITE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xe9dcc0, 105, 335);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
    this.camera.position.set(0, 12, 12);
    this.buildLights();
    this.buildSky();
    this.loadEnv();
    this.buildFarGround();
    this.buildEffects();
    window.__w3d = this;
    this.resize();
  }

  // a real photographed sky drives the light and the reflections, so surfaces read as
  // daylight instead of flat colour. Falls back to the painted gradient if it fails.
  async loadEnv() {
    try {
      const mod = await import('./RGBELoader.js');
      const hdr = await new mod.RGBELoader().loadAsync('./assets/sky/kloppenheim_06_puresky_1k.hdr');
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pm.fromEquirectangular(hdr);
      this.scene.environment = this.envRT.texture;
      this.scene.background = hdr;
      this.scene.backgroundBlurriness = 0.12;
      // the photographed sky is bright enough to tone-map to plain white, so it is
      // pulled down until the blue and the cloud shapes survive the exposure
      if ('backgroundIntensity' in this.scene) this.scene.backgroundIntensity = 0.55;
      if (this.skyDome) this.skyDome.visible = false;
      this.scene.fog.color.set(0xcfc4ae);
      this.renderer.setClearColor(0xcfc4ae);
      pm.dispose();
      window.__envOk = true;
    } catch (e) {
      (window.__errors = window.__errors || []).push('env: ' + (e && e.message));
    }
  }

  // the sun's shadow box follows the player, so a 140-unit box covers what he can see
  followSun(x, z) {
    if (!this.sun) return;
    const az = this.sunAz === undefined ? 0.95 : this.sunAz;
    const el = this.sunEl === undefined ? 1.05 : this.sunEl;
    const R = 150;
    this.sun.position.set(x + Math.cos(az) * Math.cos(el) * R, Math.sin(el) * R, z + Math.sin(az) * Math.cos(el) * R);
    this.sun.target.position.set(x, 0, z);
    this.sun.target.updateMatrixWorld();
  }

  enableShadows(root) {
    root.traverse((o) => {
      if (!o.isMesh || !o.material || o.material.isMeshBasicMaterial) return;
      o.castShadow = true;
      o.receiveShadow = true;
    });
  }

  paintSky(cols) {
    const g = this.skyCtx;
    if (!g) return;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, cols[0]);
    grad.addColorStop(0.3, cols[1]);
    grad.addColorStop(0.62, cols[2]);
    grad.addColorStop(1.0, cols[3]);
    g.fillStyle = grad;
    g.fillRect(0, 0, 8, 256);
    if (this.skyTex) this.skyTex.needsUpdate = true;
  }

  resize() {
    const w = window.VIEW_W || window.innerWidth, h = window.VIEW_H || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < 520 ? 70 : 62;
    this.camera.updateProjectionMatrix();
    this.W = w; this.H = h;
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xdfeaf7, 0xa08a68, 0.72));
    this.scene.add(new THREE.AmbientLight(0xfff2da, 0.16));
    const sun = new THREE.DirectionalLight(0xffe9c2, 1.25);
    sun.position.set(85, 140, 55);
    sun.castShadow = !LITE;   // the phone profile uses a cheap blob shadow instead
    sun.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048);
    const sc = sun.shadow.camera;
    const ext = LITE ? 34 : 70;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 20; sc.far = 420;
    sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.5;
    this.sun = sun;
    this.scene.add(sun);
    this.scene.add(sun.target);
    const fill = new THREE.DirectionalLight(0xbcd0e8, 0.18);
    fill.position.set(-70, 50, -80);
    this.scene.add(fill);
    // rim light from behind so a fighter reads as a silhouette edge against tan walls
    const rim = new THREE.DirectionalLight(0xdff0ff, 0.34);
    rim.position.set(-40, 26, -120);
    this.scene.add(rim);
  }

  buildSky() {
    // smooth vertical gradient painted into a texture: no facets, no arcs, no band
    const c = document.createElement('canvas');
    c.width = 8; c.height = 256;
    const g = c.getContext('2d');
    this.skyCanvas = c;
    this.skyCtx = g;
    this.paintSky(['#2f6bb0', '#7aa6d8', '#c3d3e2', '#e7dcc6']);
    const tex = new THREE.CanvasTexture(c);
    this.skyTex = tex;
    tex.colorSpace = THREE.SRGBColorSpace;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(600, 32, 20),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })
    );
    this.skyDome = dome;
    // the sky is painted first and writes no depth, so the desert in front of it always
    // wins the pixel and the horizon is ground fading into haze, never sky showing through
    dome.renderOrder = -1;
    dome.frustumCulled = false;
    this.scene.add(dome);
  }

  // the country floor: one huge desert plane under every district and every road
  // between them. It is a single draw call and the fog eats its edge, so the world can
  // be tens of thousands of units across without the frame paying for it.
  buildFarGround() {
    const far = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000),
      new THREE.MeshLambertMaterial({ color: 0xc9ad83 }));
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.06;
    far.frustumCulled = false;
    this.scene.add(far);
    this.farGround = far;
  }

  buildGround() {
    const base = new THREE.Mesh(new THREE.PlaneGeometry(D.MAP.size + 40, D.MAP.size + 40),
      new THREE.MeshLambertMaterial({ map: groundTexture() }));
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0;
    this.scene.add(base);
    this.addGround(base);

    // large, very soft colour drifts so the ground never reads as one flat sheet
    const drifts = [];
    for (let i = 0; i < 26; i++) {
      const dx = (Math.random() - 0.5) * D.MAP.size;
      if (Math.abs(dx) < 17) continue;   // never wash colour over the main road
      drifts.push({
        x: dx, y: 0.004, z: (Math.random() - 0.5) * D.MAP.size,
        rx: -Math.PI / 2, rz: Math.random() * 3,
        sx: 18 + Math.random() * 26, sy: 18 + Math.random() * 26,
      });
    }
    this.scene.add(instanced(new THREE.CircleGeometry(1, 20),
      new THREE.MeshBasicMaterial({ map: softDiscTex('#c0a67a'), transparent: true, opacity: 0.55, depthWrite: false }), drifts));
    this.scene.add(instanced(new THREE.CircleGeometry(1, 20),
      new THREE.MeshBasicMaterial({ map: softDiscTex('#e0cfa8'), transparent: true, opacity: 0.5, depthWrite: false }),
      drifts.map((d) => ({ ...d, x: d.x + 9, z: d.z + 7, sx: d.sx * 0.55, sy: d.sy * 0.55 }))));

    // low scrub and gravel spits away from the streets
    const scrub = [], gravel = [];
    for (let i = 0; i < (LITE ? 70 : 220); i++) {
      const x = (Math.random() - 0.5) * (D.MAP.size + 20), z = (Math.random() - 0.5) * (D.MAP.size + 20);
      if (D.blockedAt(x, z, 0.2)) continue;
      if (Math.abs(x) < 14) continue;  // nothing loose on the main road
      if (Math.random() < 0.62) scrub.push({ x, y: 0.12, z, sx: 0.5 + Math.random() * 0.6, sy: 0.3 + Math.random() * 0.4, sz: 0.5 + Math.random() * 0.6, ry: Math.random() * 3 });
      else gravel.push({ x, y: 0.03, z, rx: -Math.PI / 2, rz: Math.random() * 3, sx: 1.2 + Math.random() * 3.4, sy: 1 + Math.random() * 2.8 });
    }
    this.scene.add(instanced(new THREE.DodecahedronGeometry(1, 0), matC('#6f7a45'), scrub));
    this.scene.add(instanced(new THREE.CircleGeometry(1, 14), matC('#b6a482', { transparent: true, opacity: 0.42, depthWrite: false }), gravel));

    // loose pebbles and rubble: near-field detail that reads at phone size
    const peb = [], peb2 = [];
    for (let i = 0; i < (LITE ? 140 : 620); i++) {
      const x = (Math.random() - 0.5) * (D.MAP.size + 10), z = (Math.random() - 0.5) * (D.MAP.size + 10);
      if (D.BUILDINGS.some((b) => b.enterable && x > b.x1 - 0.4 && x < b.x2 + 0.4 && z > b.z1 - 0.4 && z < b.z2 + 0.4)) continue;
      const sc = 0.07 + Math.random() * 0.16;
      (Math.random() < 0.5 ? peb : peb2).push({ x, y: sc * 0.45, z, sx: sc * 1.6, sy: sc, sz: sc * 1.3, ry: Math.random() * 3 });
    }
    this.scene.add(instanced(new THREE.IcosahedronGeometry(1, 0), matC('#b09a76'), peb));
    this.scene.add(instanced(new THREE.IcosahedronGeometry(1, 0), matC('#8f7d5f'), peb2));

    // streets
    const roadT = [], alleyT = [], walkT = [];
    for (const s of D.STREETS) {
      const w = s.x2 - s.x1, d = s.z2 - s.z1;
      const t = { x: (s.x1 + s.x2) / 2, y: 0.02, z: (s.z1 + s.z2) / 2, sx: w, sy: d, rx: -Math.PI / 2 };
      if (s.type === 'road') roadT.push(t); else alleyT.push(t);
      if (s.type === 'road') {
        walkT.push({ ...t, y: 0.015, sx: w + 3, sy: d + 3 });
      }
    }
    this.scene.add(instanced(new THREE.PlaneGeometry(1, 1), matC('#b6a88f'), walkT));
    this.scene.add(instanced(new THREE.PlaneGeometry(1, 1),
      texMat('#4a4944', ['#3c3b37', '#575651', '#43423d', '#33322e'], 1100, 2.0, 8), roadT));
    this.scene.add(instanced(new THREE.PlaneGeometry(1, 1),
      texMat('#a8977a', ['#9c8b6f', '#b4a285', '#92826a', '#bfae90'], 1100, 2.0, 7), alleyT));

    // road centre dashes
    const dashes = [];
    for (let x = -118; x < 118; x += 9) dashes.push({ x, y: 0.03, z: 0, rx: -Math.PI / 2, sx: 4, sy: 0.28 });
    for (let z = -118; z < 118; z += 9) dashes.push({ x: 0, y: 0.03, z, rx: -Math.PI / 2, sx: 0.28, sy: 4 });
    this.scene.add(instanced(new THREE.PlaneGeometry(1, 1), matC('#d8d2b8'), dashes));

    // kerb stones along the main roads
    const kerbs = [];
    for (let x = -118; x < 118; x += 3) { kerbs.push({ x, y: 0.06, z: 7.2, sx: 2.6, sy: 0.12, sz: 0.5 }); kerbs.push({ x, y: 0.06, z: -7.2, sx: 2.6, sy: 0.12, sz: 0.5 }); }
    for (let z = -118; z < 118; z += 3) { kerbs.push({ x: 7.2, y: 0.06, z, sx: 0.5, sy: 0.12, sz: 2.6 }); kerbs.push({ x: -7.2, y: 0.06, z, sx: 0.5, sy: 0.12, sz: 2.6 }); }
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#b9b0a0'), kerbs));

    // street-level detail: manholes, oil stains, tyre marks, litter, puddles
    const man = [], oil = [], tyre = [], litter = [], pud = [];
    const streetPoint = (s, jitter) => {
      const horiz = (s.x2 - s.x1) > (s.z2 - s.z1);
      const along = horiz ? s.x1 + Math.random() * (s.x2 - s.x1) : s.z1 + Math.random() * (s.z2 - s.z1);
      const halfW = ((horiz ? s.z2 - s.z1 : s.x2 - s.x1) / 2) * 0.82;
      const off = (Math.random() * 2 - 1) * halfW;
      return horiz ? { x: along, z: (s.z1 + s.z2) / 2 + off } : { x: (s.x1 + s.x2) / 2 + off, z: along };
    };
    for (const s of D.STREETS) {
      const n = s.type === 'road' ? 14 : 9;
      for (let i = 0; i < n; i++) {
        const p = streetPoint(s);
        const r = Math.random();
        if (r < 0.22) man.push({ x: p.x, y: 0.045, z: p.z, rx: -Math.PI / 2, sx: 1.15, sy: 1.15 });
        else if (r < 0.55) oil.push({ x: p.x, y: 0.04, z: p.z, rx: -Math.PI / 2, sx: 1.2 + Math.random() * 2.2, sy: 0.9 + Math.random() * 1.6, rz: Math.random() * 3 });
        else if (r < 0.78) pud.push({ x: p.x, y: 0.038, z: p.z, rx: -Math.PI / 2, sx: 1.4 + Math.random() * 2.4, sy: 1 + Math.random() * 1.8, rz: Math.random() * 3 });
        else tyre.push({ x: p.x, y: 0.042, z: p.z, rx: -Math.PI / 2, rz: Math.random() < 0.5 ? 0 : Math.PI / 2, sx: 0.35, sy: 3 + Math.random() * 4 });
      }
      for (let i = 0; i < 26; i++) {
        const p = streetPoint(s);
        litter.push({ x: p.x, y: 0.05, z: p.z, rx: -Math.PI / 2, rz: Math.random() * 3, sx: 0.22 + Math.random() * 0.3, sy: 0.22 + Math.random() * 0.35 });
      }
    }
    this.scene.add(instanced(new THREE.CircleGeometry(1, 10), matC('#3a3936'), man));
    this.scene.add(instanced(new THREE.CircleGeometry(1, 9), matC('#33322f', { transparent: true, opacity: 0.5, depthWrite: false }), oil));
    this.scene.add(instanced(new THREE.CircleGeometry(1, 9), matC('#8fa3ad', { transparent: true, opacity: 0.35, depthWrite: false }), pud));
    this.scene.add(instanced(new THREE.PlaneGeometry(1, 1), matC('#2e2d2a', { transparent: true, opacity: 0.3, depthWrite: false }), tyre));
    this.scene.add(instanced(new THREE.PlaneGeometry(1, 1), matC('#c8bda2'), litter));
  }

  buildBuildings() {
    const bodyT = [];
    const winT = [];
    const litT = [];
    const shadowT = [];
    const walkT = [];
    const bandT = [];
    const awnT = [];
    const balcT = [];
    const tankT = [];
    const roofBoxT = [];
    const acT = [];
    const doorT = [];
    const sillT = [];
    const dishT = [];
    const laundryT = [];
    const grimeT = [];
    const boardT = [];
    const roofT = [];
    const parapetT = [];
    const poleT = [];
    const wireT = [];
    const wallT = [];

    for (const b of D.BUILDINGS) {
      const w = b.x2 - b.x1, d = b.z2 - b.z1;
      const cx = (b.x1 + b.x2) / 2, cz = (b.z1 + b.z2) / 2;
      if (!b.enterable) {
        bodyT.push({ x: cx, y: b.h / 2, z: cz, sx: w, sy: b.h, sz: d, color: b.color });
      } else {
        const th = 0.3, dr = b.door || { side: 'south', pos: 0.5, w: 2.4 };
        const half = dr.w / 2;
        const gx = b.x1 + w * dr.pos, gz = b.z1 + d * dr.pos;
        // south = z2 face, north = z1 face, west = x1, east = x2 (same convention as the colliders)
        const spanZ = (zFace, gap) => {
          if (!gap) { wallT.push({ x: cx, y: b.h / 2, z: zFace, sx: w, sy: b.h, sz: th, color: b.color }); return; }
          wallT.push({ x: (b.x1 + gx - half) / 2, y: b.h / 2, z: zFace, sx: Math.max(0.1, gx - half - b.x1), sy: b.h, sz: th, color: b.color });
          wallT.push({ x: (gx + half + b.x2) / 2, y: b.h / 2, z: zFace, sx: Math.max(0.1, b.x2 - gx - half), sy: b.h, sz: th, color: b.color });
          wallT.push({ x: gx, y: b.h - 0.6, z: zFace, sx: dr.w, sy: 1.2, sz: th, color: b.color });
        };
        const spanX = (xFace, gap) => {
          if (!gap) { wallT.push({ x: xFace, y: b.h / 2, z: cz, sx: th, sy: b.h, sz: d, color: b.color }); return; }
          wallT.push({ x: xFace, y: b.h / 2, z: (b.z1 + gz - half) / 2, sx: th, sy: b.h, sz: Math.max(0.1, gz - half - b.z1), color: b.color });
          wallT.push({ x: xFace, y: b.h / 2, z: (gz + half + b.z2) / 2, sx: th, sy: b.h, sz: Math.max(0.1, b.z2 - gz - half), color: b.color });
          wallT.push({ x: xFace, y: b.h - 0.6, z: gz, sx: th, sy: 1.2, sz: dr.w, color: b.color });
        };
        spanZ(b.z2 - th / 2, dr.side === 'south');
        spanZ(b.z1 + th / 2, dr.side === 'north');
        spanX(b.x1 + th / 2, dr.side === 'west');
        spanX(b.x2 - th / 2, dr.side === 'east');
      }
      // roof lip (cornice) + a distinct roof deck and parapet so roofs read from the air
      roofBoxT.push({ x: cx, y: b.h + 0.12, z: cz, sx: w + 0.3, sy: 0.24, sz: d + 0.3 });
      roofT.push({ x: cx, y: b.h + 0.16, z: cz, sx: w - 0.2, sy: 0.12, sz: d - 0.2, color: b.roof });
      const pw = 0.34, ph = 0.78, py = b.h + 0.2 + ph / 2;
      parapetT.push(
        { x: cx, y: py, z: b.z1 + pw / 2, sx: w, sy: ph, sz: pw },
        { x: cx, y: py, z: b.z2 - pw / 2, sx: w, sy: ph, sz: pw },
        { x: b.x1 + pw / 2, y: py, z: cz, sx: pw, sy: ph, sz: d - pw * 2 },
        { x: b.x2 - pw / 2, y: py, z: cz, sx: pw, sy: ph, sz: d - pw * 2 },
      );

      const floors = b.floors;
      const fh = b.h / floors;
      const doorSide = b.enterable ? ((b.door && b.door.side) || 'south') : null;
      // windows on the two street-facing sides (all four, cheap enough).
      // single-storey buildings must still get a row, otherwise they read as blank slabs
      for (let f = Math.min(1, floors - 1); f < floors; f++) {
        const y = f * fh + fh * 0.35;
        const colsX = Math.max(1, Math.floor(w / 2.6));
        const colsZ = Math.max(1, Math.floor(d / 2.6));
        for (let i = 0; i < colsX; i++) {
          const x = b.x1 + (i + 0.5) * (w / colsX);
          const tgt = Math.random() < 0.18 ? litT : winT;
          if (!doorSide || doorSide === 'north') tgt.push({ x, y, z: b.z1 - 0.06, sx: 1.15, sy: 1.5, sz: 0.12 });
          if (!doorSide || doorSide === 'south') (Math.random() < 0.18 ? litT : winT).push({ x, y, z: b.z2 + 0.06, sx: 1.15, sy: 1.5, sz: 0.12 });
          if (Math.random() < 0.22) balcT.push({ x, y: y - 0.5, z: b.z1 - 0.45, sx: 1.9, sy: 0.12, sz: 0.9 });
          if (Math.random() < 0.22) balcT.push({ x, y: y - 0.5, z: b.z2 + 0.45, sx: 1.9, sy: 0.12, sz: 0.9 });
        }
        for (let i = 0; i < colsZ; i++) {
          const z = b.z1 + (i + 0.5) * (d / colsZ);
          if (!doorSide || doorSide === 'west') (Math.random() < 0.18 ? litT : winT).push({ x: b.x1 - 0.06, y, z, sx: 0.12, sy: 1.5, sz: 1.15 });
          if (!doorSide || doorSide === 'east') (Math.random() < 0.18 ? litT : winT).push({ x: b.x2 + 0.06, y, z, sx: 0.12, sy: 1.5, sz: 1.15 });
          if (Math.random() < 0.18) balcT.push({ x: b.x1 - 0.45, y: y - 0.5, z, sx: 0.9, sy: 0.12, sz: 1.9 });
          if (Math.random() < 0.18) balcT.push({ x: b.x2 + 0.45, y: y - 0.5, z, sx: 0.9, sy: 0.12, sz: 1.9 });
        }
      }
      walkT.push({ x: cx, y: 0.035, z: cz, sx: w + 2.4, sy: 0.06, sz: d + 2.4 });
      shadowT.push({ x: cx + 3.4, y: 0.02, z: cz + 3.4, sx: w + 1.0, sy: 0.02, sz: d + 1.0 });
      if (Math.random() < 0.55) bandT.push({ x: cx, y: 1.5, z: b.z1 - 0.09, sx: w * 0.98, sy: 1.9, sz: 0.16 });
      if (b.kind === 'shop' || Math.random() < 0.35) {
        awnT.push({ x: cx, y: 3.3, z: b.z1 - 0.55, sx: Math.min(w - 1, 5), sy: 0.12, sz: 1.1 });
      }
      // roof clutter: water tanks, stair boxes, AC units
      const tanks = Math.random() < 0.85 ? 1 + Math.floor(Math.random() * 3) : 0;
      const tankCols = ['#e7e1d1', '#cdd6da', '#8fb2c6', '#5f6b72'];
      for (let i = 0; i < tanks; i++) {
        const sc = 0.85 + Math.random() * 0.5;
        tankT.push({
          x: b.x1 + 1.4 + Math.random() * Math.max(0.5, w - 2.8), y: b.h + 0.2 + 0.7 * sc, z: b.z1 + 1.4 + Math.random() * Math.max(0.5, d - 2.8),
          sx: sc, sy: sc, sz: sc, ry: Math.random() * 3,
          color: tankCols[Math.floor(Math.random() * tankCols.length)],
        });
      }
      if (Math.random() < 0.72) roofBoxT.push({ x: b.x1 + 1.6, y: b.h + 1.2, z: b.z1 + 1.6, sx: 2.2, sy: 2.2, sz: 2.2 });
      // stair-box / roof room on the bigger roofs
      if (w > 11 && d > 11 && Math.random() < 0.6) {
        roofBoxT.push({ x: b.x2 - 2.0, y: b.h + 1.5, z: b.z2 - 2.0, sx: 3.0, sy: 2.6, sz: 2.6 });
      }
      // antenna poles and a washing line strung across the roof
      if (Math.random() < 0.7) {
        const ax = b.x1 + 1.2 + Math.random() * Math.max(0.5, w - 2.4);
        const az = b.z1 + 1.2 + Math.random() * Math.max(0.5, d - 2.4);
        poleT.push({ x: ax, y: b.h + 1.9, z: az, sx: 0.1, sy: 3.4, sz: 0.1 });
      }
      if (Math.random() < 0.55 && w > 9) {
        const wz = b.z1 + 2.2 + Math.random() * Math.max(0.5, d - 4.4);
        wireT.push({ x: cx, y: b.h + 2.1, z: wz, sx: w * 0.72, sy: 0.05, sz: 0.05 });
        const hang = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < hang; i++) {
          laundryT.push({ x: cx - w * 0.3 + (i + 0.5) * (w * 0.6 / hang), y: b.h + 1.78, z: wz, sx: 0.7, sy: 0.6, sz: 0.04 });
        }
      }
      if (Math.random() < 0.6) acT.push({ x: b.x2 - 1.4, y: Math.max(3, b.h * 0.55), z: b.z2 + 0.35, sx: 1, sy: 0.7, sz: 0.6 });

      // street level: doors, window sills, base grime, shop boards
      const doors = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < doors; i++) {
        const dx = b.x1 + 1.5 + Math.random() * Math.max(0.6, w - 3);
        const onNorth = i % 2 === 0;
        doorT.push({ x: dx, y: 1.18, z: onNorth ? b.z1 - 0.09 : b.z2 + 0.09, sx: 1.3, sy: 2.36, sz: 0.16 });
        sillT.push({ x: dx, y: 2.42, z: onNorth ? b.z1 - 0.14 : b.z2 + 0.14, sx: 1.7, sy: 0.16, sz: 0.34 });
      }
      {
        const dz = b.z1 + 1.5 + Math.random() * Math.max(0.6, d - 3);
        const onWest = Math.random() < 0.5;
        doorT.push({ x: onWest ? b.x1 - 0.09 : b.x2 + 0.09, y: 1.18, z: dz, sx: 0.16, sy: 2.36, sz: 1.3 });
      }
      grimeT.push({ x: cx, y: 0.5, z: b.z1 - 0.07, sx: w * 0.98, sy: 1.0, sz: 0.1 });
      grimeT.push({ x: cx, y: 0.5, z: b.z2 + 0.07, sx: w * 0.98, sy: 1.0, sz: 0.1 });
      // sills under some windows
      for (let i = 0; i < Math.floor(w / 2.6); i++) {
        if (Math.random() < 0.4) {
          const x = b.x1 + (i + 0.5) * (w / Math.max(1, Math.floor(w / 2.6)));
          sillT.push({ x, y: 3.05, z: b.z1 - 0.14, sx: 1.35, sy: 0.12, sz: 0.28 });
          sillT.push({ x, y: 3.05, z: b.z2 + 0.14, sx: 1.35, sy: 0.12, sz: 0.28 });
        }
      }
      // satellite dishes and laundry on balconies / roofs
      const dishes = Math.random() < 0.55 ? 1 + Math.floor(Math.random() * 2) : 0;
      for (let i = 0; i < dishes; i++) {
        const onZ = Math.random() < 0.5;
        const px = b.x1 + 1.2 + Math.random() * Math.max(0.5, w - 2.4);
        const pz = b.z1 + 1.2 + Math.random() * Math.max(0.5, d - 2.4);
        dishT.push({ x: onZ ? px : b.x2 + 0.45, y: Math.random() < 0.5 ? b.h + 0.6 : 4.4, z: onZ ? b.z2 + 0.45 : pz, rx: -Math.PI / 3.2, ry: Math.random() * 3 });
      }
      if (Math.random() < 0.5) {
        const ly = 3.4 + Math.random() * Math.max(0.5, b.h - 4);
        const lx = b.x1 + 2 + Math.random() * Math.max(0.5, w - 4);
        laundryT.push({ x: lx, y: ly, z: b.z1 - 1.0, sx: 2.0, sy: 0.85, sz: 0.06 });
        laundryT.push({ x: lx, y: ly, z: b.z2 + 1.0, sx: 2.0, sy: 0.85, sz: 0.06 });
      }
      if (b.kind === 'shop' || Math.random() < 0.18) {
        boardT.push({ x: cx, y: 4.15, z: b.z1 - 0.34, sx: Math.min(w - 1.2, 6), sy: 0.95, sz: 0.18 });
      }
    }

    // building bodies grouped by colour (few draw calls)
    const byColor = new Map();
    for (const t of bodyT) {
      if (!byColor.has(t.color)) byColor.set(t.color, []);
      byColor.get(t.color).push(t);
    }
    const stucco = stuccoTex();
    const bodyMat = new THREE.MeshLambertMaterial({ map: stucco, flatShading: true });
    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), bodyMat, bodyT));
    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), roofT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#cfc4a9'), parapetT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#7b6650'), roofBoxT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#6d6d68'), poleT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#c8bfa8'), wireT));
    // pale lintel + frame around every window, and shutters on some, so walls read as
    // built facades and not flat boxes when the camera is close to them
    const frameT = [], shutterT = [], shutterT2 = [];
    for (const list of [winT, litT]) {
      for (const w of list) {
        const along = Math.abs(w.sx) > Math.abs(w.sz);
        const pad = 0.34;
        frameT.push({
          x: w.x, y: w.y + 0.06, z: w.z,
          sx: along ? w.sx + pad * 2 : w.sx, sy: w.sy + pad * 2, sz: along ? w.sz : w.sz + pad * 2,
        });
        if (Math.random() < 0.42) {
          const off = (along ? w.sx : w.sz) / 2 + 0.32;
          const t1 = { x: w.x + (along ? -off : 0), y: w.y, z: w.z + (along ? 0 : -off), sx: along ? 0.6 : w.sx * 1.04, sy: w.sy * 1.06, sz: along ? w.sz * 1.04 : 0.6 };
          const t2 = { x: w.x + (along ? off : 0), y: w.y, z: w.z + (along ? 0 : off), sx: t1.sx, sy: t1.sy, sz: t1.sz };
          (Math.random() < 0.5 ? shutterT : shutterT2).push(t1, t2);
        }
      }
    }
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#d9cdb2'), frameT));
    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }),
      shutterT.map((t) => ({ ...t, color: '#3f6b53' })).concat(shutterT2.map((t) => ({ ...t, color: '#8f6a4a' })))));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#39414d'), winT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#c8a55e'), litT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#b3a894'), balcT));
    this.scene.add(instancedColored(new THREE.CylinderGeometry(0.62, 0.62, 1.4, 8), new THREE.MeshLambertMaterial({ flatShading: true }), tankT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#9aa0a6'), acT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#d5c9ae'), walkT));
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x5a4b36, transparent: true, opacity: 0.3, depthWrite: false });
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), shadowMat, shadowT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#9c8468'), bandT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#39423a'), doorT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#d9cfb6'), sillT));
    this.scene.add(instanced(new THREE.CylinderGeometry(0.52, 0.52, 0.09, 10), matC('#c9c9c2'), dishT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#e2d8c0'), laundryT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#8a7458', { transparent: true, opacity: 0.45, depthWrite: false }), grimeT));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#2f5f7a'), boardT));
    const awColors = ['#b8432f', '#2f6b8f', '#c9a13a', '#3f7d5a', '#8a4a7a'];
    const awList = awnT.map((a) => ({ ...a, color: awColors[Math.floor(Math.random() * awColors.length)] }));
    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), awList));
  if (wallT.length) this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), wallT));
    this.buildingWindows = winT.length;
  }

  buildProps() {
    const cars = [], cabins = [], wheels = [], crates = [], barrels = [], tires = [], trash = [], carts = [], trunks = [], fronds = [], benches = [];
    const tuks = [], tukTops = [], stalls = [], stallTops = [], speakers = [];
    for (const p of D.PROPS) {
      const ry = p.rot || 0;
      if (p.type === 'car') {
        cars.push({ x: p.x, y: 0.55, z: p.z, ry, sx: 2.0, sy: 0.8, sz: 4.4, color: p.color });
        cabins.push({ x: p.x, y: 1.15, z: p.z, ry, sx: 1.8, sy: 0.65, sz: 2.2 });
        const c = Math.cos(ry), s = Math.sin(ry);
        for (const [ox, oz] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.4], [0.95, 1.4]]) {
          wheels.push({ x: p.x + ox * c - oz * s, y: 0.34, z: p.z + ox * s + oz * c, ry, rz: Math.PI / 2, sx: 0.34, sy: 0.34, sz: 0.24 });
        }
      } else if (p.type === 'tuk') {
        tuks.push({ x: p.x, y: 0.75, z: p.z, ry, sx: 1.5, sy: 1.1, sz: 2.6, color: p.color || '#2f6b4f' });
        tukTops.push({ x: p.x, y: 1.62, z: p.z, ry, sx: 1.6, sy: 0.14, sz: 2.7 });
        const c = Math.cos(ry), sn = Math.sin(ry);
        for (const [ox, oz] of [[-0.8, -1.0], [0.8, -1.0], [0, 1.05]]) {
          wheels.push({ x: p.x + ox * c - oz * sn, y: 0.3, z: p.z + ox * sn + oz * c, ry, rz: Math.PI / 2, sx: 0.3, sy: 0.3, sz: 0.18 });
        }
      } else if (p.type === 'stall') {
        stalls.push({ x: p.x, y: 0.55, z: p.z, ry, sx: 2.0, sy: 0.8, sz: 1.0 });
        stallTops.push({ x: p.x, y: 2.05, z: p.z, ry, rz: 0.16, sx: 2.4, sy: 0.08, sz: 1.5, color: p.color || '#b8432f' });
      } else if (p.type === 'speaker') {
        for (const [dx, dz, r] of [[0, 0, 0], [0.9, 0, Math.PI / 2], [-0.9, 0, -Math.PI / 2]]) {
          speakers.push({ x: p.x + dx, y: 7.6, z: p.z + dz, ry: r, rz: Math.PI / 2, sx: 0.5, sy: 0.7, sz: 0.5 });
        }
      } else if (p.type === 'crate') {
        crates.push({ x: p.x, y: 0.45, z: p.z, ry, sx: 0.9, sy: 0.9, sz: 0.9 });
      } else if (p.type === 'barrel') {
        barrels.push({ x: p.x, y: 0.45, z: p.z, sx: 0.7, sy: 0.9, sz: 0.7 });
      } else if (p.type === 'tire') {
        tires.push({ x: p.x, y: 0.14, z: p.z, sx: 0.36, sy: 0.36, sz: 0.28 });
      } else if (p.type === 'trash') {
        trash.push({ x: p.x, y: 0.22, z: p.z, ry, sx: 1.1, sy: 0.45, sz: 0.9 });
      } else if (p.type === 'cart') {
        carts.push({ x: p.x, y: 0.5, z: p.z, ry, sx: 1.6, sy: 0.9, sz: 1.1 });
      } else if (p.type === 'bench') {
        benches.push({ x: p.x, y: 0.3, z: p.z, ry, sx: 1.8, sy: 0.12, sz: 0.5 });
      } else if (p.type === 'palm') {
        trunks.push({ x: p.x, y: 2.4, z: p.z, sx: 0.28, sy: 4.8, sz: 0.28 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          fronds.push({ x: p.x + Math.cos(a) * 1.1, y: 4.7, z: p.z + Math.sin(a) * 1.1, ry: -a, rz: 0.5, sx: 2.4, sy: 0.1, sz: 0.7 });
        }
      } else if (p.type === 'tree') {
        trunks.push({ x: p.x, y: 1.5, z: p.z, sx: 0.32, sy: 3, sz: 0.32 });
        fronds.push({ x: p.x, y: 3.6, z: p.z, sx: 3.2, sy: 2.2, sz: 3.2 });
      }
    }

    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), cars));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#3c4650'), cabins));
    this.scene.add(instanced(new THREE.CylinderGeometry(1, 1, 1, 8), matC('#22252a'), wheels));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#8a6a44'), crates));
    this.scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), matC('#4f6b4a'), barrels));
    this.scene.add(instanced(new THREE.CylinderGeometry(1, 1, 1, 10), matC('#2c2f33'), tires));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#6d6a5e'), trash));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#7a5b3a'), carts));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#8a7052'), benches));
    this.scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.7, 1, 6), matC('#6b5136'), trunks));
    this.scene.add(instanced(new THREE.ConeGeometry(1, 1, 6), matC('#5c7a45'), fronds));
    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), tuks));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#23262b'), tukTops));
    this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#8a6a44'), stalls));
    this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), stallTops));
    this.scene.add(instanced(new THREE.ConeGeometry(0.6, 1, 8), matC('#3a3f45'), speakers));
  }
}

// ---------------------------------------------------------------- signs
World3D.prototype.buildSigns = function () {
  const cache = new Map();
  for (const s of D.SIGNS) {
    const key = s.text + s.bg + s.fg;
    let tex = cache.get(key);
    if (!tex) {
      const cw = 512, ch = 128;
      const cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const g = cv.getContext('2d');
      g.fillStyle = s.bg; g.fillRect(0, 0, cw, ch);
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 8; g.strokeRect(4, 4, cw - 8, ch - 8);
      g.fillStyle = s.fg;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.direction = 'rtl';
      let size = 74;
      do { g.font = `bold ${size}px Tahoma, Arial, sans-serif`; size -= 4; }
      while (g.measureText(s.text).width > cw - 60 && size > 24);
      g.fillText(s.text, cw / 2, ch / 2 + 4);
      tex = new THREE.CanvasTexture(cv);
      tex.anisotropy = 2;
      cache.set(key, tex);
    }
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(s.w, s.h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide })
    );
    m.position.set(s.x, s.y, s.z);
    m.rotation.y = s.rot;
    this.scene.add(m);
  }
};

// ---------------------------------------------------------------- landmarks
World3D.prototype.buildLandmarks = function () {
  const h = D.METRO.hall;
  // station hall floor + platform + pillars
  const floor = new THREE.Mesh(new THREE.BoxGeometry(h.x2 - h.x1, 0.12, h.z2 - h.z1), matC('#bdb6a6'));
  floor.position.set((h.x1 + h.x2) / 2, 0.07, (h.z1 + h.z2) / 2);
  this.scene.add(floor);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(h.x2 - h.x1 - 4, 0.5, 5), matC('#7e7a6e'));
  platform.position.set((h.x1 + h.x2) / 2, 0.3, h.z1 + 5);
  this.scene.add(platform);
  const track = new THREE.Mesh(new THREE.BoxGeometry(h.x2 - h.x1 - 4, 0.08, 3.4), matC('#33343a'));
  track.position.set((h.x1 + h.x2) / 2, 0.03, h.z1 + 1.6);
  this.scene.add(track);
  // ceiling light strips so the hall does not read as a cave
  const strips = [];
  for (let i = 0; i < 5; i++) strips.push({ x: (h.x1 + h.x2) / 2, y: 4.55, z: h.z1 + 4 + i * ((h.z2 - h.z1 - 8) / 4), sx: h.x2 - h.x1 - 6, sy: 0.12, sz: 1.1 });
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xfff4d6 }), strips));
  const glow = new THREE.PointLight(0xffe9c0, 1.5, 34, 2);
  glow.position.set((h.x1 + h.x2) / 2, 4.2, (h.z1 + h.z2) / 2);
  this.scene.add(glow);
  const pillars = [];
  for (let i = 0; i < 4; i++) {
    const px = 18 + i * 9;
    pillars.push({ x: px, y: 3.6, z: -29.4, sx: 1, sy: 7.2, sz: 1 });
    pillars.push({ x: px, y: 3.6, z: -21.4, sx: 1, sy: 7.2, sz: 1 });
  }
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#cfc7b4'), pillars));
  // roof slab over the hall
  const roof = new THREE.Mesh(new THREE.BoxGeometry(h.x2 - h.x1 + 2, 0.5, h.z2 - h.z1 + 2), matC('#b8b0a0'));
  roof.position.set((h.x1 + h.x2) / 2, 7.6, (h.z1 + h.z2) / 2);
  this.scene.add(roof);
  // entrance canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 4), matC('#1d4f8f'));
  canopy.position.set(30, 4.6, h.z2 - 1);
  this.scene.add(canopy);

  // ---- inside the hall: a train at the platform, ticket machines, turnstiles, benches
  const body = new THREE.Mesh(new THREE.BoxGeometry(26, 3.1, 2.9), matC('#c9cdd2'));
  body.position.set(30, 1.85, h.z1 + 1.7);
  this.scene.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(26.1, 1.05, 2.95), matC('#2b3a4a'));
  band.position.set(30, 2.35, h.z1 + 1.7);
  this.scene.add(band);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.6), matC('#1d4f8f'));
  cab.position.set(30 - 13.6, 1.7, h.z1 + 1.7);
  this.scene.add(cab);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(h.x2 - h.x1 - 4, 0.06, 0.5), matC('#e0b23c'));
  stripe.position.set((h.x1 + h.x2) / 2, 0.56, h.z1 + 7.6);
  this.scene.add(stripe);
  const turn = [], tvm = [], bench = [];
  for (let i = 0; i < 6; i++) turn.push({ x: 21 + i * 2.6, y: 0.6, z: -16.6, sx: 0.5, sy: 1.2, sz: 1.5 });
  for (let i = 0; i < 3; i++) tvm.push({ x: 16.5, y: 0.85, z: -20 - i * 2.2, sx: 0.8, sy: 1.7, sz: 0.7 });
  for (let i = 0; i < 4; i++) bench.push({ x: 18 + i * 7, y: 0.45, z: h.z1 + 8.2, sx: 3.2, sy: 0.35, sz: 0.7 });
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#4a5058'), turn));
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#1f5fa8'), tvm));
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#8a6b4a'), bench));

  // mosque dome + minaret
  const mcx = (D.MOSQUE.x1 + D.MOSQUE.x2) / 2, mcz = (D.MOSQUE.z1 + D.MOSQUE.z2) / 2;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), matC('#8fae94'));
  dome.position.set(mcx, 9, mcz);
  this.scene.add(dome);
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.2, 8), matC('#d9c98a'));
  finial.position.set(mcx, 14.4, mcz);
  this.scene.add(finial);
  const minaret = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 16, 8), matC('#d8cbb0'));
  minaret.position.set(D.MOSQUE.x1 + 3, 8, D.MOSQUE.z2 - 3);
  this.scene.add(minaret);
  const minaretTop = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3, 8), matC('#8fae94'));
  minaretTop.position.set(D.MOSQUE.x1 + 3, 17.5, D.MOSQUE.z2 - 3);
  this.scene.add(minaretTop);

  // hazy skyline so the horizon reads as a city, not empty sand.
  // Blocks get a body colour band and a dark roof cap, so from the plane they read as
  // buildings with roofs instead of a wall of pale boxes.
  const sky = [], skyRoof = [];
  const skyCols = ['#b6a88c', '#ad9c80', '#c0b192', '#a8977c'];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + Math.random() * 0.05;
    const rr2 = 150 + Math.random() * 70;
    // an opening district (the pyramids gate) keeps its north horizon clear so the
    // landmark stands on open desert instead of a wall of distant blocks
    if (D.open && Math.sin(a) * rr2 > 40) continue;
    const h = 11 + Math.random() * 18 + (i % 7 === 0 ? 12 : 0);
    const sx = 8 + Math.random() * 14, sz = 8 + Math.random() * 14, ry = Math.random() * 0.4;
    sky.push({ x: Math.cos(a) * rr2, y: h / 2, z: Math.sin(a) * rr2, sx, sy: h, sz, ry, color: skyCols[i % skyCols.length] });
    skyRoof.push({ x: Math.cos(a) * rr2, y: h + 0.3, z: Math.sin(a) * rr2, sx: sx + 0.5, sy: 0.6, sz: sz + 0.5, ry, color: '#6f6049' });
  }
  this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ map: facadeTex(), flatShading: true }), sky));
  this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), skyRoof));

  // overhead laundry lines between the alley buildings
  const lines = [];
  for (let i = 0; i < 26; i++) {
    const x = (Math.random() - 0.5) * 200, z = (Math.random() - 0.5) * 200;
    if (Math.abs(x) < 10 || Math.abs(z) < 10) continue;
    lines.push({ x, y: 6 + Math.random() * 4, z, rz: Math.PI / 2, sx: 0.06, sy: 6 + Math.random() * 6, sz: 0.06 });
  }
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#d8d4c8'), lines));
};

// ---------------------------------------------------------------- effects
World3D.prototype.buildEffects = function () {
  // particles
  const N = 320;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pm = new THREE.PointsMaterial({ size: 0.34, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending });
  this.points = new THREE.Points(g, pm);
  this.points.frustumCulled = false;
  this.scene.add(this.points);
  this.parts = [];
  this.partCap = N;

  // tracers
  const M = 64;
  const tg = new THREE.BufferGeometry();
  const tp = new Float32Array(M * 6);
  const tc = new Float32Array(M * 6);
  tg.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
  const tm = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, linewidth: 1 });
  this.tracers = new THREE.LineSegments(tg, tm);
  this.tracers.frustumCulled = false;
  this.scene.add(this.tracers);
  this.tracerList = [];

  // muzzle flash sprite
  const flashGeo = new THREE.PlaneGeometry(1, 1);
  this.flashes = [];
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xffdd88, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.visible = false;
    this.scene.add(m);
    this.flashes.push({ mesh: m, life: 0 });
  }

  // zone wall + ground ring
  // no visual zone wall: the boundary is the ground ring only, so the sky stays clean
  this.zoneWall = null;
  // a thin boundary line on the ground, not a wide sky-coloured band that reads as a
  // misplaced quad when you stand next to it
  // boundary marker: a warm hazard line, so nothing on the ground ever reads as sky
  this.zoneRing = new THREE.Mesh(
    new THREE.RingGeometry(0.994, 1, 128),
    new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
  );
  this.zoneRing.rotation.x = -Math.PI / 2;
  this.zoneRing.position.y = 0.14;
  this.scene.add(this.zoneRing);

  // loot: two instanced pools
  this.lootMed = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), matC('#e8e8ea'), 48);
  this.lootGun = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.32, 0.5), matC('#c8a04a'), 48);
  this.lootMed.frustumCulled = false;
  this.lootGun.frustumCulled = false;
  this.scene.add(this.lootMed);
  this.scene.add(this.lootGun);
  this._lootMat = new THREE.Matrix4();
};

World3D.prototype.setZone = function (x, z, r) {

  this.zoneRing.position.set(x, 0.12, z);
  this.zoneRing.scale.set(r, r, r);

};

World3D.prototype.burst = function (x, y, z, n, color, spread = 3, up = 2.5, life = 0.6, size = 1) {
  for (let i = 0; i < n; i++) {
    if (this.parts.length >= this.partCap) break;
    this.parts.push({
      x, y, z,
      vx: (Math.random() - 0.5) * spread, vy: Math.random() * up, vz: (Math.random() - 0.5) * spread,
      life, max: life, color: new THREE.Color(color), size,
    });
  }
};

World3D.prototype.tracer = function (ax, ay, az, bx, by, bz, color = 0xffd27a, life = 0.09) {
  if (this.tracerList.length >= 60) this.tracerList.shift();
  this.tracerList.push({ ax, ay, az, bx, by, bz, life, max: life, color: new THREE.Color(color) });
};

World3D.prototype.flash = function (x, y, z) {
  const f = this.flashes.find((q) => q.life <= 0) || this.flashes[0];
  f.life = 0.06;
  f.mesh.visible = true;
  f.mesh.position.set(x, y, z);
  f.mesh.scale.setScalar(0.9 + Math.random() * 0.5);
};

World3D.prototype.updateEffects = function (dt) {
  // particles
  const pos = this.points.geometry.attributes.position.array;
  const col = this.points.geometry.attributes.color.array;
  let n = 0;
  for (let i = this.parts.length - 1; i >= 0; i--) {
    const p = this.parts[i];
    p.life -= dt;
    if (p.life <= 0) { this.parts.splice(i, 1); continue; }
    p.vy -= 9.8 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.25; p.vx *= 0.6; p.vz *= 0.6; }
  }
  for (const p of this.parts) {
    if (n >= this.partCap) break;
    pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
    const a = Math.max(0, p.life / p.max);
    col[n * 3] = p.color.r * a; col[n * 3 + 1] = p.color.g * a; col[n * 3 + 2] = p.color.b * a;
    n++;
  }
  this.points.geometry.setDrawRange(0, n);
  this.points.geometry.attributes.position.needsUpdate = true;
  this.points.geometry.attributes.color.needsUpdate = true;

  // tracers
  const tp = this.tracers.geometry.attributes.position.array;
  const tc = this.tracers.geometry.attributes.color.array;
  let m = 0;
  for (let i = this.tracerList.length - 1; i >= 0; i--) {
    const t = this.tracerList[i];
    t.life -= dt;
    if (t.life <= 0) { this.tracerList.splice(i, 1); continue; }
    if (m >= 64) break;
    const a = t.life / t.max;
    tp[m * 6] = t.ax; tp[m * 6 + 1] = t.ay; tp[m * 6 + 2] = t.az;
    tp[m * 6 + 3] = t.bx; tp[m * 6 + 4] = t.by; tp[m * 6 + 5] = t.bz;
    tc[m * 6] = t.color.r * a; tc[m * 6 + 1] = t.color.g * a; tc[m * 6 + 2] = t.color.b * a;
    tc[m * 6 + 3] = t.color.r * a * 0.2; tc[m * 6 + 4] = t.color.g * a * 0.2; tc[m * 6 + 5] = t.color.b * a * 0.2;
    m++;
  }
  this.tracers.geometry.setDrawRange(0, m * 2);
  this.tracers.geometry.attributes.position.needsUpdate = true;
  this.tracers.geometry.attributes.color.needsUpdate = true;

  for (const f of this.flashes) {
    if (f.life > 0) { f.life -= dt; f.mesh.material.opacity = Math.max(0, f.life / 0.06); if (f.life <= 0) f.mesh.visible = false; }
  }
};

const RARITY_COLOR = { med: '#dfe6ee', smg: '#5fd08a', shotgun: '#59a9ff', rifle: '#c07bff' };

World3D.prototype.setLoot = function (list) {
  const m4 = this._lootMat;
  let mi = 0, gi = 0;
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  for (const k of list) {
    v.set(k.x, 0.35, k.z);
    if (k.kind === 'med') {
      if (mi >= 48) continue;
      m4.compose(v, q, s);
      this.lootMed.setColorAt(mi, new THREE.Color(RARITY_COLOR.med));
      this.lootMed.setMatrixAt(mi++, m4);
    } else {
      if (gi >= 48) continue;
      m4.compose(v, q, s);
      this.lootGun.setColorAt(gi, new THREE.Color(RARITY_COLOR[k.kind] || '#cfd6dd'));
      this.lootGun.setMatrixAt(gi++, m4);
    }
  }
  for (let i = mi; i < 48; i++) { m4.compose(new THREE.Vector3(0, -50, 0), q, s); this.lootMed.setMatrixAt(i, m4); }
  for (let i = gi; i < 48; i++) { m4.compose(new THREE.Vector3(0, -50, 0), q, s); this.lootGun.setMatrixAt(i, m4); }
  this.lootMed.instanceMatrix.needsUpdate = true;
  this.lootGun.instanceMatrix.needsUpdate = true;
  if (this.lootMed.instanceColor) this.lootMed.instanceColor.needsUpdate = true;
  if (this.lootGun.instanceColor) this.lootGun.instanceColor.needsUpdate = true;
};

// ---------------------------------------------------------------- characters
const SKIN = ['#c98f63', '#b87a4f', '#e0b089', '#a86b43'];
const SHIRT = ['#3f6f8f', '#7a4f3a', '#4f6b4a', '#8a6a2f', '#5b5f7a', '#7d3f3f', '#2f6b6b', '#6b5f8a'];

World3D.prototype.loadCharacters = async function () {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync('./models/soldier.glb');
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  const h = Math.max(0.001, box.max.y - box.min.y);
  console.log('soldier height units', h, 'box', box.min.y, box.max.y);
  this.charScale = 1.82 / h;            // real human height, PUBG-like scale
  this.charFoot = -box.min.y * this.charScale;
  this.charProto = root;
  this.charClips = gltf.animations || [];
};

World3D.prototype.makeGun = function () {
  // one merged geometry: a rifle costs a single draw call per fighter
  const parts = [];
  const add = (g, x, y, z) => { g.translate(x, y, z); parts.push(g); };
  add(new THREE.BoxGeometry(0.07, 0.10, 0.62), 0, 0, 0.20);
  add(new THREE.BoxGeometry(0.055, 0.20, 0.10), 0, -0.13, 0.12);
  add(new THREE.BoxGeometry(0.05, 0.16, 0.08), 0, -0.10, -0.04);
  add(new THREE.BoxGeometry(0.05, 0.08, 0.22), 0, 0, -0.16);
  const geo = mergeGeometries(parts, false);
  const gun = new THREE.Mesh(geo, matC('#2f3238'));
  return gun;
};

World3D.prototype.createCharacter = function (id, opts = {}) {
  const g = new THREE.Group();
  const tint = new THREE.Color(opts.color || SHIRT[Math.abs(hash(id)) % SHIRT.length]);
  const u = { walk: 0, deadT: 0, cur: '', mixer: null, acts: null, bones: {}, gun: null, chute: null, model: null };

  if (this.charProto) {
    const model = skeletonClone(this.charProto);
    const s = this.charScale * (0.96 + (Math.abs(hash(id + 'h')) % 9) / 100);
    model.scale.setScalar(s);
    model.position.y = this.charFoot;
    u.foot = this.charFoot;
    model.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry.index && o.geometry.index.count < 600) {
        // tiny second primitive on the soldier model (a visor detail): dropping it
        // saves one draw call per fighter and is invisible at gameplay distance
        o.visible = false;
        return;
      }
      if (o.isMesh) {
        o.frustumCulled = false;
        o.material = o.material.clone();
        if (o.material.color) {
          // the source textures are dark camo: lift them hard so a fighter reads at 30 m
          o.material.color.lerp(new THREE.Color(0xffffff), 0.62).lerp(tint, 0.18);
          if (o.material.emissive) {
            o.material.emissive = new THREE.Color(0x3a352c);
          }
        }
      }
      if (o.isBone) u.bones[o.name.replace('mixamorig:', '')] = o;
    });
    g.add(model);
    u.model = model;
    u.mixer = new THREE.AnimationMixer(model);
    u.acts = {};
    for (const c of this.charClips) u.acts[c.name] = u.mixer.clipAction(c);
    const start = u.acts.Idle || u.acts.Walk;
    if (start) { start.reset().play(); u.cur = start.getClip().name; }
  }

  if (opts.gun === false) {
    u.gun = null;
  } else {
    const gun = this.makeGun();
    gun.position.set(0.22, 1.32, 0.26);
    g.add(gun);
    u.gun = gun;
  }

  const chute = new THREE.Group();
  const canopy = new THREE.Mesh(chuteCanopyGeo(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  canopy.position.y = 5.2;
  chute.add(canopy);
  // rigging: one cheap line set from the canopy rim down to the shoulders
  const rp = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    rp.push(Math.cos(a) * 3.05, 5.05, Math.sin(a) * 3.05);
    rp.push(Math.cos(a) * 0.45, 1.5, Math.sin(a) * 0.45);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  chute.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xefe9dd })));
  chute.visible = false;
  g.add(chute);
  u.chute = chute;

  g.userData = u;
  return g;
};

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

// the soldier model's own forward axis, so the body faces the direction it travels
const HEAD_YAW = Math.PI * 1.5;

World3D.prototype.updateCharacter = function (g, d, dt) {
  const u = g.userData;
  g.position.set(d.x, d.y, d.z);

  // face the way he moves; aiming only decides it when he is standing still.
  // the turn is eased, so the body swings round instead of snapping.
  const spd = Math.hypot(d.vx || 0, d.vz || 0);
  const want = spd > 0.7 ? Math.atan2(d.vz, d.vx) : d.ang;
  if (u.heading === undefined || !isFinite(u.heading)) u.heading = want;
  let dh = want - u.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  u.heading += dh * (1 - Math.exp(-dt * 16));
  g.rotation.y = HEAD_YAW - u.heading;

  const moving = Math.hypot(d.vx || 0, d.vz || 0);
  u.walk += moving * dt * 2.4;
  u.turn = dh / Math.max(dt, 0.001);

  const play = (name, speed) => {
    const a = u.acts && u.acts[name];
    if (!a) return;
    if (u.cur !== name) {
      const prev = u.acts[u.cur];
      if (prev) prev.fadeOut(0.18);
      a.reset().fadeIn(0.18).play();
      u.cur = name;
    }
    a.setEffectiveTimeScale(speed);
  };
  const pose = () => {
    // aim pose layered over whatever the clip is doing
    const b = u.bones;
    if (b.RightArm) { b.RightArm.rotation.x -= 1.15; b.RightArm.rotation.z += 0.16; }
    if (b.RightForeArm) b.RightForeArm.rotation.x -= 0.5;
    if (b.LeftArm) { b.LeftArm.rotation.x -= 1.05; b.LeftArm.rotation.z -= 0.3; }
    if (b.LeftForeArm) b.LeftForeArm.rotation.x -= 0.7;
    if (b.Spine2) b.Spine2.rotation.y += 0.06;
  };

  if (u.mixer) u.mixer.update(dt);
  if (u.gun) u.gun.visible = d.state !== 'downed' && d.state !== 'chute' && d.state !== 'freefall';

  if (d.state === 'dead') {
    u.deadT = Math.min(1, u.deadT + dt * 1.8);
    if (u.mixer) u.mixer.timeScale = 0.25;
    g.rotation.x = -Math.PI / 2 * u.deadT;
    g.position.y = 0.16 * u.deadT + (d.y || 0);
    if (u.gun) u.gun.visible = false;
    if (u.chute) u.chute.visible = false;
    return;
  }
  g.rotation.x = 0;

  if (d.state === 'downed') {
    g.rotation.x = -1.1;
    g.position.y = 0.42;
    if (u.mixer) { u.mixer.timeScale = 0.5; play('Idle', 0.5); }
    if (u.gun) u.gun.visible = false;
    if (u.chute) u.chute.visible = false;
    return;
  }

  if (d.state === 'chute' || d.state === 'freefall') {
    if (u.chute) u.chute.visible = d.state === 'chute';
    if (u.mixer) { u.mixer.timeScale = 1; play('Idle', 0.7); }
    const b = u.bones;
    if (b.LeftArm) { b.LeftArm.rotation.x -= 2.5; b.LeftArm.rotation.z -= 0.5; }
    if (b.RightArm) { b.RightArm.rotation.x -= 2.5; b.RightArm.rotation.z += 0.5; }
    if (b.LeftUpLeg) b.LeftUpLeg.rotation.x -= 0.25;
    if (b.RightUpLeg) b.RightUpLeg.rotation.x += 0.15;
    return;
  }

  if (u.chute) u.chute.visible = false;
  if (u.mixer) {
    u.mixer.timeScale = 1;
    if (moving > 3.4) play('Run', Math.max(0.85, Math.min(1.9, moving / 5.2)));
    else if (moving > 0.25) play('Walk', Math.max(0.7, Math.min(1.7, 0.75 + moving * 0.14)));
    else play('Idle', 1);
  }
  if (u.model && u.foot !== undefined) {
    const amp = Math.min(1, moving / 6.4);
    const bob = Math.abs(Math.sin(u.walk * 0.95)) * 0.05 * amp;
    u.model.position.y = u.foot + bob;
    const lean = Math.max(-0.26, Math.min(0.26, -u.turn * 0.035)) * Math.min(1, moving / 5);
    u.model.rotation.z += (lean - u.model.rotation.z) * (1 - Math.exp(-dt * 9));
    u.model.rotation.x += (amp * 0.1 - u.model.rotation.x) * (1 - Math.exp(-dt * 6));
  }
  pose();
  const rec = d.recoil || 0;
  if (u.gun) {
    u.gun.position.z = 0.26 - rec * 0.07;
    u.gun.rotation.x = -0.05 + rec * 0.22;
  }
};

World3D.prototype.buildShopInteriors = function () {
  const boxes = [], cyls = [], dust = [];
  const dustTex = (() => {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 64;
    const g = cv.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,252,242,0.75)');
    gr.addColorStop(0.55, 'rgba(250,244,228,0.34)');
    gr.addColorStop(1, 'rgba(250,244,228,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 31, 0, Math.PI * 2); g.fill();
    const t = new THREE.CanvasTexture(cv); return t;
  })();
  const menuTex = (title, rows) => {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#1d242a'; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#c9a06a'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 240);
    g.textAlign = 'center'; g.textBaseline = 'top'; g.direction = 'rtl';
    g.fillStyle = '#ffe6a8'; g.font = 'bold 42px Tahoma, Arial, sans-serif';
    g.fillText(title, 256, 20);
    g.font = 'bold 27px Tahoma, Arial, sans-serif'; g.fillStyle = '#e8e2d2';
    rows.forEach((r, i) => g.fillText(r, 256, 92 + i * 48));
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 2; return t;
  };
  const texK = menuTex('قائمة الكشري', ['كشري  ·  15 ج', 'طعمية  ·  5 ج', 'مكرونة  ·  12 ج']);
  const texC = menuTex('قهوة الأمانة', ['قهوة تركي  ·  10 ج', 'شاي  ·  5 ج', 'حلويات  ·  20 ج']);
  const texB = menuTex('مخبز الفطير', ['فطير مشلتت  ·  30 ج', 'خبز بلدي  ·  5 ج', 'كرواسون  ·  12 ج']);
  let lit = 0;
  for (const b of D.BUILDINGS) {
    if (!b.enterable) continue;
    const cx = (b.x1 + b.x2) / 2, cz = (b.z1 + b.z2) / 2;
    const w = b.x2 - b.x1, d = b.z2 - b.z1;
    const side = (b.door && b.door.side) || 'south';
    const ns = side === 'south' || side === 'north';
    const sgn = side === 'south' || side === 'east' ? 1 : -1;
    const back = ns ? (side === 'south' ? b.z1 : b.z2) : (side === 'east' ? b.x1 : b.x2);
    const span = ns ? w : d;
    const P = (u, v) => (ns ? { x: cx + u, z: back + sgn * v } : { x: back + sgn * v, z: cz + u });
    const box = (u, v, y, su, sv, sy, color) => { const p = P(u, v); boxes.push({ x: p.x, y, z: p.z, sx: ns ? su : sv, sy, sz: ns ? sv : su, color }); };
    const cyl = (u, v, y, r, h, color) => { const p = P(u, v); cyls.push({ x: p.x, y, z: p.z, sx: r * 2, sy: h, sz: r * 2, color }); };
    const shop = b.shop || '';
    const floorCol = shop.indexOf('كشري') >= 0 ? '#d6cdb4' : shop.indexOf('قهوة') >= 0 ? '#4b4038' : shop.indexOf('مخبز') >= 0 ? '#cfc3a6' : '#c9b18c';
    boxes.push({ x: cx, y: 0.06, z: cz, sx: w - 0.6, sy: 0.12, sz: d - 0.6, color: floorCol });
    boxes.push({ x: cx, y: b.h - 0.18, z: cz, sx: w - 0.2, sy: 0.2, sz: d - 0.2, color: '#8f8578' });
    boxes.push({ x: cx, y: b.h - 0.5, z: cz, sx: Math.min(w - 3, 6), sy: 0.12, sz: 0.9, color: '#fff2cf' });
    if (!shop) continue;
    const cW = Math.min(span - 4, 8);
    if (shop.indexOf('كشري') >= 0) {
      for (let i = -3; i <= 3; i++) box(i * 1.5, d / 2, 0.13, 0.06, d - 0.8, 0.02, '#a79b83');
      for (let j = 1; j <= 4; j++) box(0, j * (d / 5), 0.13, span - 0.9, 0.06, 0.02, '#a79b83');
    } else if (shop.indexOf('مخبز') >= 0) {
      for (let i = 0; i < 9; i++) {
        const u = -span / 2 + 1.2 + Math.random() * (span - 2.4);
        const v = 1.4 + Math.random() * (d - 2.4);
        const q = P(u, v);
        dust.push({ x: q.x, z: q.z, s: 0.9 + Math.random() * 1.5, ry: Math.random() * 3.14 });
      }
    } else if (shop.indexOf('قهوة') >= 0) {
      for (let i = -2; i <= 2; i++) box(i * 1.8, d / 2, 0.13, 0.05, d - 0.9, 0.02, '#3a3129');
    }
    box(0, 1.2, 0.55, cW, 0.95, 1.1, '#b8874f');
    box(0, 1.2, 1.14, cW + 0.24, 1.15, 0.1, '#e8d6b4');
    if (shop.indexOf('كشري') >= 0) {
      for (const u of [-1.4, 0, 1.4]) cyl(u, 1.2, 1.45, 0.3, 0.52, '#b9c0c4');
      for (const u of [-3.1, 3.1]) box(u, 1.2, 1.24, 0.75, 0.5, 0.14, '#d9b96a');
      cyl(span / 2 - 1.5, 3.1, 0.45, 0.42, 0.9, '#cbb894');
    } else if (shop.indexOf('قهوة') >= 0) {
      box(0, 1.2, 1.42, 1.3, 0.6, 0.56, '#3a3f44');
      for (const u of [-1.9, -1.5, 1.5, 1.9]) cyl(u, 1.2, 1.3, 0.09, 0.2, '#f2efe6');
      box(span / 2 - 1.5, 2.1, 0.95, 0.8, 0.75, 1.9, '#dfe8ee');
      box(span / 2 - 1.5, 1.68, 0.95, 0.06, 0.06, 1.72, '#9aa3a8');
      box(span / 2 - 1.5, 1.66, 1.72, 0.72, 0.1, 0.07, '#8d959b');
      box(span / 2 - 1.22, 1.62, 1.3, 0.07, 0.1, 0.62, '#7d858b');
    } else if (shop.indexOf('مخبز') >= 0) {
      for (const u of [-1.7, -0.6, 0.5, 1.6]) box(u, 1.2, 1.27, 0.85, 0.55, 0.16, '#c98f4a');
      box(-cW / 2 - 1.7, 1.7, 0.78, 1.9, 1.2, 1.56, '#7a5a3a');
      box(-cW / 2 - 1.7, 1.12, 0.7, 1.3, 0.16, 0.95, '#241a12');
      for (const u of [span / 2 - 1.2, span / 2 - 2.2]) cyl(u, 3.0, 0.45, 0.4, 0.9, '#cbb894');
    } else {
      box(0, 1.2, 1.3, 0.9, 0.6, 0.2, '#c9a06a');
    }
    const bp = P(0, 0.42);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(cW * 0.85, 5.2), 1.0),
      new THREE.MeshBasicMaterial({ map: shop.indexOf('كشري') >= 0 ? texK : shop.indexOf('قهوة') >= 0 ? texC : texB }));
    board.position.set(bp.x, 3.1, bp.z);
    board.rotation.y = side === 'south' ? 0 : side === 'north' ? Math.PI : side === 'east' ? Math.PI / 2 : -Math.PI / 2;
    this.scene.add(board);
    for (const u of [-span / 4, span / 4]) {
      box(u, 3.5, 0.74, 0.9, 0.9, 0.1, '#a87b4a');
      box(u, 3.5, 0.35, 0.16, 0.16, 0.7, '#7a5a3a');
      for (const du of [-0.8, 0.8]) {
        box(u + du, 3.5, 0.24, 0.48, 0.48, 0.48, '#8a6a44');
        box(u + du, 3.85, 0.62, 0.48, 0.1, 0.52, '#8a6a44');
      }
    }
    const pl = new THREE.PointLight(0xffe0b6, 4.8, Math.max(w, d) * 1.45, 2);
    pl.position.set(cx, b.h - 0.9, cz);
    if (lit < 8) { this.scene.add(pl); lit++; }
  }
  if (boxes.length) this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), boxes));
  if (dust.length) {
    const dg = new THREE.PlaneGeometry(1, 1); dg.rotateX(-Math.PI / 2);
    const dm = new THREE.MeshBasicMaterial({ map: dustTex, transparent: true, opacity: 0.34, depthWrite: false });
    const im = new THREE.InstancedMesh(dg, dm, dust.length);
    const d = new THREE.Object3D();
    dust.forEach((p, i) => { d.position.set(p.x, 0.14, p.z); d.rotation.set(0, p.ry, 0); d.scale.set(p.s, 1, p.s * 0.8); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    im.instanceMatrix.needsUpdate = true;
    this.scene.add(im);
  }
  if (cyls.length) this.scene.add(instancedColored(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), new THREE.MeshLambertMaterial({ flatShading: true }), cyls));
};

World3D.prototype.buildPavements = function () {
  const slabs = [], kerbs = [];
  for (const st of D.STREETS) {
    if (st.type !== 'road') continue;
    const horiz = (st.x2 - st.x1) > (st.z2 - st.z1);
    for (const side of [-1, 1]) {
      if (horiz) {
        const zc = side > 0 ? st.z2 + 1.7 : st.z1 - 1.7;
        slabs.push({ x: (st.x1 + st.x2) / 2, y: 0.08, z: zc, sx: st.x2 - st.x1, sy: 0.16, sz: 3.4 });
        kerbs.push({ x: (st.x1 + st.x2) / 2, y: 0.14, z: side > 0 ? st.z2 + 0.15 : st.z1 - 0.15, sx: st.x2 - st.x1, sy: 0.28, sz: 0.45 });
      } else {
        const xc = side > 0 ? st.x2 + 1.7 : st.x1 - 1.7;
        slabs.push({ x: xc, y: 0.08, z: (st.z1 + st.z2) / 2, sx: 3.4, sy: 0.16, sz: st.z2 - st.z1 });
        kerbs.push({ x: side > 0 ? st.x2 + 0.15 : st.x1 - 0.15, y: 0.14, z: (st.z1 + st.z2) / 2, sx: 0.45, sy: 0.28, sz: st.z2 - st.z1 });
      }
    }
  }
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#b9b2a1'), slabs));
  this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#d2cbb8'), kerbs));
};

World3D.prototype.buildPeds = function () {
  const cols = ['#2f3b4a', '#5a3a2c', '#3a5a44', '#6b4a5a', '#4a4a52', '#7a5a3a', '#2f4a5a', '#5a5246'];
  const peds = [];
  // waiting people inside the metro: platform, turnstiles, benches, train
  const still = [];
  for (let i = 0; i < 10; i++) still.push([16 + i * 2.9, -35.2 + (i % 3) * 0.9, 0]);
  for (let i = 0; i < 5; i++) still.push([24 + i * 1.1, -20.5, Math.PI / 2]);
  for (let i = 0; i < 6; i++) still.push([16 + i * 5, -36.9, Math.PI]);
  for (let i = 0; i < 4; i++) still.push([22 + i * 5, -38.2, 0]);
  for (let i = 0; i < 4; i++) still.push([34 + (i % 2) * 2.2, -26 + i * 1.6, Math.PI / 2]);
  for (const [x, z, ry] of still) {
    peds.push({ horiz: true, lane: z, along: x, dir: 1, speed: 0, ph: Math.random() * 6.28, h: 0.9 + Math.random() * 0.2, color: cols[peds.length % cols.length], ry });
  }
  for (let i = 0; i < 90; i++) {
    const horiz = Math.random() < 0.6;
    const lane = (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 4.4);
    const along = -108 + Math.random() * 216;
    peds.push({
      horiz, lane, along,
      dir: Math.random() < 0.5 ? -1 : 1,
      speed: 1.1 + Math.random() * 0.8,
      ph: Math.random() * 6.28,
      h: 1.02 + Math.random() * 0.22,
      color: cols[i % cols.length],
    });
  }
  this.peds = peds;
  const bodyGeo = new THREE.BoxGeometry(0.5, 1.0, 0.34);
  const headGeo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
  const shoulderGeo = new THREE.BoxGeometry(0.62, 0.18, 0.4);
  const bodyMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const headMat = new THREE.MeshLambertMaterial({ color: 0xa8825f, flatShading: true });
  this.pedBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, peds.length);
  this.pedHeads = new THREE.InstancedMesh(headGeo, headMat, peds.length);
  this.pedShoulders = new THREE.InstancedMesh(shoulderGeo, new THREE.MeshLambertMaterial({ color: 0x2b3038, flatShading: true }), peds.length);
  this.pedShoulders.frustumCulled = false;
  this.pedBodies.frustumCulled = false;
  this.pedHeads.frustumCulled = false;
  const col = new THREE.Color();
  peds.forEach((p, i) => { col.set(p.color); this.pedBodies.setColorAt(i, col); });
  this.scene.add(this.pedBodies);
  this.scene.add(this.pedHeads);
  this.scene.add(this.pedShoulders);
  this._pedT = 0;
  this.updatePeds(0);
};

World3D.prototype.updatePeds = function (dt) {
  if (!this.peds) return;
  this._pedT += dt;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  this.peds.forEach((p, i) => {
    if (p.speed === 0) { p.dir = p.ry != null ? 1 : p.dir; }
    p.along += p.dir * p.speed * dt;
    if (p.along > 108) { p.along = 108; p.dir = -1; }
    if (p.along < -108) { p.along = -108; p.dir = 1; }
    const x = p.horiz ? p.along : p.lane;
    const z = p.horiz ? p.lane : p.along;
    const bob = Math.sin(this._pedT * 6 * p.speed + p.ph) * 0.035;
    const ry = p.ry != null ? p.ry : (p.horiz ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (p.dir > 0 ? 0 : Math.PI));
    e.set(0, ry, 0); q.setFromEuler(e);
    v.set(x, p.h * 0.5 + 0.05 + bob, z);
    sc.set(1, p.h, 1);
    m4.compose(v, q, sc);
    this.pedBodies.setMatrixAt(i, m4);
    v.set(x, p.h + 0.2 + bob, z);
    sc.set(1, 1, 1);
    m4.compose(v, q, sc);
    this.pedHeads.setMatrixAt(i, m4);
    v.set(x, p.h - 0.02 + bob, z);
    m4.compose(v, q, sc);
    this.pedShoulders.setMatrixAt(i, m4);
  });
  this.pedBodies.instanceMatrix.needsUpdate = true;
  this.pedHeads.instanceMatrix.needsUpdate = true;
  this.pedShoulders.instanceMatrix.needsUpdate = true;
};

World3D.prototype.render = function () {
  const now = performance.now();
  const dt = Math.min(0.05, (now - (this._lastRender || now)) / 1000);
  this._lastRender = now;
  this.updatePeds(dt);
  this.renderer.render(this.scene, this.camera);
};

// ---------------------------------------------------------------- streaming
World3D.prototype.applyTheme = function (t) {
  t = t || {};
  if (t.fog) {
    this.scene.fog.color.set(t.fog);
    this.renderer.setClearColor(t.fog);
  }
  if (t.sky) this.paintSky(t.sky);
  // an open district looks far: the haze starts late so the landmark is not eaten
  if (this.district && this.district.userData && this.district.userData.open) {
    this.scene.fog.near = 240;
    this.scene.fog.far = 820;
    this.camera.far = 1400;
    this.camera.updateProjectionMatrix();
  } else {
    this.scene.fog.near = 105;
    this.scene.fog.far = 335;
    this.camera.far = 900;
    this.camera.updateProjectionMatrix();
  }
  if (this.farGround && t.sand) this.farGround.material.color.set(t.sand);
};

World3D.prototype.loadDistrict = function (spec) {
  this.unloadDistrict();
  D = spec;
  const g = new THREE.Group();
  g.position.set(spec.origin.x, 0, spec.origin.z);
  this.district = g;
  const real = this.scene;
  this.scene = g;
  this.buildGround();
  this.buildBuildings();
  this.buildProps();
  this.buildSigns();
  this.buildShopInteriors();
  this.buildPavements();
  this.buildPeds();
  this.buildLandmarks();
  this.buildStreetLife();
  this.buildLandmark();
  this.scene = real;
  this.applyTheme(spec.theme);
  real.add(g);
  return g;
};

World3D.prototype.unloadDistrict = function () {
  if (this.district) {
    this.scene.remove(this.district);
    this.district.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.district = null;
  }
  this.peds = null;
  this.pedBodies = this.pedHeads = this.pedShoulders = null;
  D = null;
};

// ---------------------------------------------------------------- street life
// Balconies, dishes, awnings, kiosks, overhead wires, rebar: the things that make a
// Cairo street read as a Cairo street at phone distance, all instanced.
World3D.prototype.buildStreetLife = function () {
  const bal = [], rails = [], dishes = [], awnings = [], kiosks = [], kioskTops = [], rebar = [], wires = [];
  const AWN = ['#c0392b', '#2e7d5b', '#1d4f8f', '#e0b23c', '#8a4b8a', '#d4691f'];
  let ai = 0;
  for (const b of D.BUILDINGS) {
    if (b.informal) {
      if (b.unfinished) {
        const n = 6;
        for (let i = 0; i < n; i++) {
          rebar.push({ x: b.x1 + 0.6 + (i / (n - 1)) * (b.x2 - b.x1 - 1.2), y: b.h + 0.6, z: b.z2 - 0.5, sx: 0.09, sy: 1.3, sz: 0.09 });
          rebar.push({ x: b.x1 + 0.5, y: b.h + 0.6, z: b.z1 + 0.6 + (i / (n - 1)) * (b.z2 - b.z1 - 1.2), sx: 0.09, sy: 1.3, sz: 0.09 });
        }
      }
      continue;
    }
    const w = b.x2 - b.x1, d = b.z2 - b.z1;
    const floors = Math.max(1, Math.min(5, Math.round(b.h / 3.2)));
    for (let f = 1; f < floors; f++) {
      const y = f * 3.1 + 0.4;
      if (w > d) {
        for (const [sx, sz] of [[b.x1 + w * 0.5, b.z1 - 0.45], [b.x1 + w * 0.5, b.z2 + 0.45]]) {
          bal.push({ x: sx, y, z: sz, sx: Math.min(3.4, w * 0.5), sy: 0.14, sz: 1.0 });
          rails.push({ x: sx, y: y + 0.42, z: sz + (sz > b.z1 ? 0.45 : -0.45), sx: Math.min(3.4, w * 0.5), sy: 0.75, sz: 0.08 });
        }
      } else {
        for (const sx of [b.x1 - 0.45, b.x2 + 0.45]) {
          bal.push({ x: sx, y, z: b.z1 + d * 0.5, sx: 1.0, sy: 0.14, sz: Math.min(3.4, d * 0.5) });
          rails.push({ x: sx + (sx > b.x1 ? 0.45 : -0.45), y: y + 0.42, z: b.z1 + d * 0.5, sx: 0.08, sy: 0.75, sz: Math.min(3.4, d * 0.5) });
        }
      }
      if (Math.random() < 0.22) dishes.push({ x: b.x1 + Math.random() * w, y: b.h + 0.55, z: b.z1 + Math.random() * d, rx: -0.7, sx: 0.8, sy: 0.8, sz: 0.08 });
    }
    if (b.kind === 'shop') {
      awnings.push({ x: (b.x1 + b.x2) / 2, y: 2.9, z: b.z2 + 0.9, sx: Math.min(w - 1.5, 5.4), sy: 0.1, sz: 1.9, rx: 0.22, color: AWN[ai++ % AWN.length] });
    }
  }
  for (const p of D.PROPS) {
    if (p.type !== 'plaza') continue;
  }
  // kiosks along the pavements
  for (let i = 0; i < 9; i++) {
    const s = D.STREETS[i % D.STREETS.length];
    if (s.type !== 'road') continue;
    const horiz = (s.x2 - s.x1) > (s.z2 - s.z1);
    const t = -0.7 + Math.random() * 1.4;
    const x = horiz ? s.x1 + (s.x2 - s.x1) * (0.15 + Math.random() * 0.7) : (Math.random() < 0.5 ? s.x1 - 1.4 : s.x2 + 1.4);
    const z = horiz ? (Math.random() < 0.5 ? s.z1 - 1.4 : s.z2 + 1.4) : s.z1 + (s.z2 - s.z1) * (0.15 + Math.random() * 0.7);
    kiosks.push({ x, y: 1.05, z, sx: 2.1, sy: 2.1, sz: 1.5, ry: horiz ? 0 : Math.PI / 2 });
    kioskTops.push({ x, y: 2.2, z, sx: 2.3, sy: 0.16, sz: 1.7, ry: horiz ? 0 : Math.PI / 2, color: AWN[(i + 2) % AWN.length] });
  }
  // wires across the informal alleys
  for (let i = 0; i < 26; i++) {
    const b = D.BUILDINGS.filter((q) => q.informal)[i];
    if (!b) break;
    wires.push({ x: (b.x1 + b.x2) / 2, y: b.h * 0.55, z: (b.z1 + b.z2) / 2, sx: 9, sy: 0.05, sz: 0.05 });
  }
  if (bal.length) this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#cbb99a'), bal));
  if (rails.length) this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#5a5f66'), rails));
  if (dishes.length) this.scene.add(instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), matC('#cfd3d6'), dishes));
  if (awnings.length) this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), awnings));
  if (kiosks.length) this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#3f6f8f'), kiosks));
  if (kioskTops.length) this.scene.add(instancedColored(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), kioskTops));
  if (rebar.length) this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#6b5b4a'), rebar));
  if (wires.length) this.scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), matC('#2b2b2b'), wires));
};

// ---------------------------------------------------------------- landmark kit
// One recognisable silhouette per governorate, placed on the reserved plaza.
World3D.prototype.buildLandmark = function () {
  const L = D.landmark;
  if (!L) return;
  const px = (D.PLAZA.x1 + D.PLAZA.x2) / 2, pz = (D.PLAZA.z1 + D.PLAZA.z2) / 2;
  const g = new THREE.Group();
  g.position.set(px, 0, pz);
  const stone = matC(L.stone || '#d9c9a6');
  const dark = matC(L.dark || '#a88f68');
  const add = (geo, mat, x, y, z, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry; m.rotation.z = rz;
    g.add(m);
    return m;
  };
  if (L.type === 'pyramid') {
    for (const [dx, dz, s] of [[-9, 4, 1], [6, -4, 0.72], [12, 8, 0.45]]) {
      const p = add(new THREE.ConeGeometry(11 * s, 13 * s, 4), stone, dx, 6.5 * s, dz, Math.PI / 4);
      p.scale.z = 1.15;
    }
    add(new THREE.BoxGeometry(6, 3.4, 6), dark, 0, 1.7, 14);
  } else if (L.type === 'obelisk') {
    add(new THREE.BoxGeometry(3.2, 22, 3.2), stone, 0, 11, 0);
    add(new THREE.ConeGeometry(2.3, 2.6, 4), dark, 0, 23.2, 0, Math.PI / 4);
    add(new THREE.BoxGeometry(9, 0.8, 9), dark, 0, 0.4, 0);
  } else if (L.type === 'temple') {
    for (let i = 0; i < 6; i++) {
      for (const dz of [-4, 4]) add(new THREE.CylinderGeometry(1.1, 1.3, 11, 8), stone, -12 + i * 5, 5.5, dz);
    }
    add(new THREE.BoxGeometry(32, 1.4, 12), dark, 2, 11.7, 0);
    add(new THREE.BoxGeometry(9, 7, 1.4), stone, -17, 3.5, 0);
  } else if (L.type === 'lighthouse') {
    add(new THREE.CylinderGeometry(4.2, 6.4, 24, 12), stone, 0, 12, 0);
    add(new THREE.CylinderGeometry(3.2, 4.2, 4, 12), dark, 0, 26, 0);
    add(new THREE.ConeGeometry(3.4, 5, 12), dark, 0, 30.5, 0);
    add(new THREE.BoxGeometry(18, 2.2, 18), dark, 0, 1.1, 0);
  } else if (L.type === 'fort') {
    for (let i = 0; i < 4; i++) {
      add(new THREE.BoxGeometry(26, 8, 2.2), stone, 0, 4, -13 + i * 8.6);
      add(new THREE.BoxGeometry(2.2, 8, 26), stone, i % 2 ? 12 : -12, 4, 0);
    }
    for (const [dx, dz] of [[-12, -13], [12, -13], [-12, 13], [12, 13]]) add(new THREE.CylinderGeometry(2.2, 2.6, 11, 8), dark, dx, 5.5, dz);
  } else if (L.type === 'mosque') {
    add(new THREE.BoxGeometry(20, 10, 16), stone, 0, 5, 0);
    add(new THREE.SphereGeometry(6.6, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2), dark, 0, 10, 0);
    add(new THREE.CylinderGeometry(1.5, 2.1, 24, 8), stone, -9, 12, -7);
    add(new THREE.ConeGeometry(2.2, 4, 8), dark, -9, 26, -7);
    add(new THREE.CylinderGeometry(1.3, 1.9, 19, 8), stone, 9, 9.5, -7);
    add(new THREE.ConeGeometry(1.9, 3.4, 8), dark, 9, 21, -7);
  } else if (L.type === 'mountain') {
    for (const [dx, dz, r, h] of [[0, 0, 26, 30], [-18, 9, 15, 17], [16, -8, 13, 14]]) {
      add(new THREE.ConeGeometry(r, h, 7), dark, dx, h / 2, dz);
    }
    add(new THREE.BoxGeometry(10, 5, 10), stone, 0, 2.5, 18);
  } else if (L.type === 'library') {
    add(new THREE.CylinderGeometry(15, 15, 7, 22, 1, false, 0, Math.PI), stone, 0, 3.5, 0, 0);
    add(new THREE.BoxGeometry(34, 1.6, 34), dark, 0, 0.8, 0);
    add(new THREE.SphereGeometry(9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), matC('#8fb0c8'), 0, 7, 0);
  } else if (L.type === 'dam') {
    add(new THREE.BoxGeometry(60, 12, 8), stone, 0, 6, 0);
    add(new THREE.BoxGeometry(60, 1.2, 10), dark, 0, 12.4, 0);
    for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(1.6, 1.6, 13, 8), dark, -21 + i * 14, 6.5, 6);
  } else if (L.type === 'statue') {
    add(new THREE.BoxGeometry(8, 3, 8), dark, 0, 1.5, 0);
    add(new THREE.CylinderGeometry(1.7, 2.4, 9, 10), stone, 0, 7.5, 0);
    add(new THREE.SphereGeometry(1.9, 12, 9), stone, 0, 13, 0);
    add(new THREE.BoxGeometry(4.6, 5.4, 1.6), stone, 0, 9.6, 0);
  } else if (L.type === 'university') {
    // الجامعة الحديثة: a long teaching block with a colonnade facing the forecourt, a
    // taller hall behind it, and two flag poles. It has to read as a campus from the
    // gate, because this is where every tour ends.
    add(new THREE.BoxGeometry(34, 11, 12), stone, 0, 5.5, 4);
    for (let i = 0; i < 7; i++) add(new THREE.CylinderGeometry(0.55, 0.62, 6, 8), dark, -15 + i * 5, 3, 11.4);
    add(new THREE.BoxGeometry(35, 1.1, 3.4), dark, 0, 6.3, 11.4);
    add(new THREE.BoxGeometry(12, 16, 12), stone, 0, 8, -8);
    add(new THREE.BoxGeometry(12.8, 2.6, 12.8), matC('#8fb0c8'), 0, 12.4, -8);
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(1.6, 1.1, 0.3), matC('#5a6b7a'), -12 + i * 6, 8.6, 10.1);
    for (const dx of [-16, 16]) {
      add(new THREE.CylinderGeometry(0.16, 0.16, 9, 6), dark, dx, 4.5, 15);
      add(new THREE.BoxGeometry(2.4, 1.4, 0.1), matC('#b02a2a'), dx, 8.6, 15);
    }
  } else if (L.type === 'canal') {
    add(new THREE.BoxGeometry(70, 0.6, 22), matC('#2f6f9f'), 0, 0.25, 0);
    for (const dx of [-14, 14]) {
      add(new THREE.BoxGeometry(3.4, 16, 3.4), stone, dx, 8, 0);
      add(new THREE.BoxGeometry(26, 1.6, 3.6), dark, dx, 16, 0);
    }
  } else {
    add(new THREE.BoxGeometry(16, 12, 16), stone, 0, 6, 0);
    add(new THREE.ConeGeometry(12, 6, 4), dark, 0, 15, 0, Math.PI / 4);
  }
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2a2118'; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#c8a24a'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#ffe6a8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
  ctx.font = 'bold 44px Tahoma, Arial, sans-serif';
  ctx.fillText(L.name, 256, 52);
  const tex = new THREE.CanvasTexture(c);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  board.position.set(0, 4.6, 17);
  g.add(board);
  this.scene.add(g);
  this.landmarkGroup = g;
};

// ---------------------------------------------------------------- civilians
// People, not soldiers: a procedural body in a t-shirt and trousers, with a cap, a
// backpack and a camera for tourists, and a real walk cycle. Cheap (one group of boxes),
// so a whole crowd fits the same budget the fighters did.
const SKINS = ['#e8c39e', '#d9a878', '#b9825a', '#8d5a3b', '#f0d3b4', '#6b452c'];
const SHIRTS = ['#e0574f', '#4f7fe0', '#3fa86b', '#e0a83f', '#9a5fd0', '#e07fb0', '#48b0b8', '#f2efe6', '#2f3b4a', '#c0392b'];
const PANTS = ['#2f3b4a', '#4a5a6b', '#8a7a5a', '#c8c2b4', '#3a3f4a', '#5a4a3a'];
const HAIRS = ['#2b2119', '#4a3524', '#7a5a3a', '#c9a86a', '#1c1c1c', '#8a6a4a'];

World3D.prototype.makeCivilian = function (opts = {}) {
  const g = new THREE.Group();
  const rnd = opts.rnd || Math.random;
  const skin = opts.skin || SKINS[Math.floor(rnd() * SKINS.length)];
  const shirt = opts.shirt || SHIRTS[Math.floor(rnd() * SHIRTS.length)];
  const pant = opts.pants || PANTS[Math.floor(rnd() * PANTS.length)];
  const hair = opts.hair || HAIRS[Math.floor(rnd() * HAIRS.length)];
  const female = !!opts.female;
  const h = (female ? 1.62 : 1.78) * (0.94 + rnd() * 0.12);
  const s = h / 1.78;

  const mSkin = new THREE.MeshLambertMaterial({ color: skin, flatShading: true });
  const mShirt = new THREE.MeshLambertMaterial({ color: shirt, flatShading: true });
  const mPant = new THREE.MeshLambertMaterial({ color: pant, flatShading: true });
  const mHair = new THREE.MeshLambertMaterial({ color: hair, flatShading: true });
  const mShoe = new THREE.MeshLambertMaterial({ color: 0x22252a, flatShading: true });

  const box = (w, hh, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w * s, hh * s, d * s), mat);

  const hips = new THREE.Group();
  hips.position.y = 0.92 * s;
  g.add(hips);

  const legL = new THREE.Group(); legL.position.set(-0.11 * s, 0, 0);
  const legR = new THREE.Group(); legR.position.set(0.11 * s, 0, 0);
  for (const [leg, side] of [[legL, -1], [legR, 1]]) {
    const thigh = box(0.17, 0.52, 0.19, female ? mSkin : mPant);
    thigh.position.y = -0.26 * s;
    leg.add(thigh);
    const shin = box(0.15, 0.46, 0.17, female ? mSkin : mPant);
    shin.position.y = -0.72 * s;
    leg.add(shin);
    const shoe = box(0.17, 0.1, 0.28, mShoe);
    shoe.position.set(0, -0.95 * s, 0.04 * s);
    leg.add(shoe);
    hips.add(leg);
  }

  const torso = new THREE.Group();
  torso.position.y = 0.02 * s;
  hips.add(torso);
  const chest = box(female ? 0.34 : 0.4, 0.56, 0.24, mShirt);
  chest.position.y = 0.3 * s;
  torso.add(chest);
  const waist = box(female ? 0.3 : 0.36, 0.16, 0.22, mPant);
  waist.position.y = 0.02 * s;
  torso.add(waist);

  const armL = new THREE.Group(); armL.position.set((female ? -0.2 : -0.24) * s, 0.52 * s, 0);
  const armR = new THREE.Group(); armR.position.set((female ? 0.2 : 0.24) * s, 0.52 * s, 0);
  for (const arm of [armL, armR]) {
    const upper = box(0.12, 0.32, 0.13, female ? mSkin : mShirt);
    upper.position.y = -0.16 * s;
    arm.add(upper);
    const fore = box(0.11, 0.3, 0.12, mSkin);
    fore.position.y = -0.45 * s;
    arm.add(fore);
    const hand = box(0.1, 0.12, 0.1, mSkin);
    hand.position.y = -0.62 * s;
    arm.add(hand);
    torso.add(arm);
  }

  const neck = box(0.11, 0.08, 0.11, mSkin);
  neck.position.y = 0.6 * s;
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.72 * s;
  torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13 * s, 10, 8), mSkin);
  skull.scale.set(1, 1.15, 1.05);
  head.add(skull);
  const face = box(0.14, 0.1, 0.04, new THREE.MeshLambertMaterial({ color: 0x3a2a20 }));
  face.position.set(0, -0.01 * s, 0.11 * s);
  head.add(face);
  if (female) {
    const hairBack = box(0.24, 0.3, 0.16, mHair);
    hairBack.position.set(0, -0.02 * s, -0.03 * s);
    head.add(hairBack);
  } else {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mHair);
    cap.position.y = 0.02 * s;
    head.add(cap);
  }
  let capBrim = null;
  if (opts.sunhat) {
    capBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.26 * s, 0.03 * s, 12), new THREE.MeshLambertMaterial({ color: 0xe8d9a8 }));
    capBrim.position.y = 0.12 * s;
    head.add(capBrim);
  }
  let pack = null;
  if (opts.backpack) {
    pack = box(0.3, 0.38, 0.16, new THREE.MeshLambertMaterial({ color: 0x2f4a6b }));
    pack.position.set(0, 0.34 * s, -0.19 * s);
    torso.add(pack);
  }
  let camera = null;
  if (opts.camera) {
    camera = new THREE.Group();
    const body = box(0.12, 0.09, 0.07, new THREE.MeshLambertMaterial({ color: 0x1c1c1f }));
    camera.add(body);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.04 * s, 0.07 * s, 8), new THREE.MeshLambertMaterial({ color: 0x33383f }));
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.06 * s;
    camera.add(lens);
    camera.position.set(0, -0.62 * s, 0.06 * s);
    armR.add(camera);
  }
  g.userData = { legs: [legL, legR], arms: [armL, armR], torso, head, walk: Math.random() * 6.28, camera, female, h };
  g.scale.setScalar(1);
  return g;
};

World3D.prototype.animCivilian = function (g, d, dt) {
  const u = g.userData;
  const gy = this.restY(d, 0);
  g.position.set(d.x, gy + (d.y || 0), d.z);
  const moving = Math.hypot(d.vx || 0, d.vz || 0);
  const want = moving > 0.25 ? Math.atan2(d.vz, d.vx) : (d.ang || 0);
  if (u.heading === undefined) u.heading = want;
  let dh = want - u.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  u.heading += dh * (1 - Math.exp(-dt * 10));
  g.rotation.y = Math.PI / 2 - u.heading;
  u.walk += moving * dt * 3.4;
  const swing = Math.sin(u.walk) * Math.min(1, moving / 2.4) * 0.7;
  u.legs[0].rotation.x = swing;
  u.legs[1].rotation.x = -swing;
  u.arms[0].rotation.x = -swing * 0.8;
  if (d.pose === 'photo') {
    u.arms[1].rotation.x = -2.3;
    u.arms[0].rotation.x = -2.1;
    u.head.rotation.x = -0.12;
  } else if (d.pose === 'sit') {
    u.legs[0].rotation.x = -1.4; u.legs[1].rotation.x = -1.4;
    u.arms[0].rotation.x = -0.3; u.arms[1].rotation.x = -0.3;
    g.position.y = gy + (d.y || 0) - 0.45;
  } else {
    u.arms[1].rotation.x = swing * 0.8;
    u.head.rotation.x = 0;
  }
  const bob = Math.abs(Math.sin(u.walk)) * 0.03 * Math.min(1, moving / 2.4);
  u.torso.position.y = 0.02 + bob;
};

// ---------------------------------------------------------------- ground probe
// Every body is placed on whatever surface is actually under it, so the soles sit on
// the tarmac, the stone walk, a kerb or the sand instead of sinking into it.
World3D.prototype.addGround = function (m) {
  if (!this.groundMeshes) this.groundMeshes = [];
  if (m && this.groundMeshes.indexOf(m) < 0) { m.updateMatrixWorld(true); this.groundMeshes.push(m); }
  return m;
};

World3D.prototype.groundY = function (x, z, fb) {
  const list = this.groundMeshes;
  if (!list || !list.length) return fb === undefined ? 0 : fb;
  if (!this._gRay) {
    this._gRay = new THREE.Raycaster();
    this._gFrom = new THREE.Vector3();
    this._gDown = new THREE.Vector3(0, -1, 0);
  }
  this._gFrom.set(x, 40, z);
  this._gRay.set(this._gFrom, this._gDown);
  this._gRay.far = 80;
  const hits = this._gRay.intersectObjects(list, false);
  for (let i = 0; i < hits.length; i++) if (hits[i].point.y < 20) return hits[i].point.y;
  return fb === undefined ? 0 : fb;
};

// cached probe: a body that has barely moved keeps the height it already found
World3D.prototype.restY = function (d, fb) {
  const f = fb === undefined ? 0 : fb;
  if (d._gyX === undefined || Math.abs(d._gyX - d.x) > 0.2 || Math.abs(d._gyZ - d.z) > 0.2) {
    d._gy = this.groundY(d.x, d.z, f);
    d._gyX = d.x; d._gyZ = d.z;
  }
  return d._gy;
};

// ---------------------------------------------------------------- rigged people
// Kayque Rotondo's "Low Poly Characters: Rigged & Animated" pack (CC0 1.0, public
// domain): 19-bone skinned humans, ~1.1-1.8k triangles each, one skinned mesh with
// face, hair and clothes painted in, and 10 looping clips (idle, walk, run, sit,
// wave, point, cheer, push, jump, celebrate). Files live in models/people/.
World3D.prototype.loadPeople = async function (list) {
  const loader = new GLTFLoader();
  this.people = {};
  await Promise.all(list.map(async (key) => {
    try {
      const g = await loader.loadAsync('./models/people/' + key + '.glb');
      const root = g.scene;
      root.traverse((o) => {
        if (o.isMesh && o.material) {
          o.material.roughness = 0.9;
          o.material.metalness = 0;
          if (o.material.map) o.material.map.magFilter = THREE.NearestFilter;
          o.frustumCulled = false;
        }
      });
      this.people[key] = { root, clips: g.animations || [] };
    } catch (e) {
      (window.__errors = window.__errors || []).push('person ' + key + ': ' + e.message);
    }
  }));
};

World3D.prototype.makePerson = function (key, opts = {}) {
  const proto = this.people && this.people[key];
  if (!proto) return null;
  if (proto.footOffset === undefined) {
    const bb = new THREE.Box3().setFromObject(proto.root);
    proto.footOffset = isFinite(bb.min.y) ? -bb.min.y : 0;
  }
  const g = skeletonClone(proto.root);
  const sc = opts.scale || 1;
  g.scale.setScalar(sc);
  const mixer = new THREE.AnimationMixer(g);
  const acts = {};
  for (const c of proto.clips) acts[c.name] = mixer.clipAction(c);
  const start = acts.parado || acts.idle;
  if (start) { start.play(); }
  g.userData = { mixer, acts, cur: start ? (start.getClip().name) : '', key, footOffset: proto.footOffset * sc };
  g.traverse((o) => { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
};

World3D.prototype.animPerson = function (g, d, dt) {
  const u = g.userData;
  if (!u || !u.mixer) return;
  const gy = this.restY(d, 0);
  g.position.set(d.x, gy + (d.y || 0) + (u.footOffset || 0), d.z);
  const moving = Math.hypot(d.vx || 0, d.vz || 0);
  const want = moving > 0.3 ? Math.atan2(d.vz, d.vx) : (d.ang || 0);
  if (u.heading === undefined) u.heading = want;
  let dh = want - u.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  u.heading += dh * (1 - Math.exp(-dt * 9));
  g.rotation.y = Math.PI / 2 - u.heading;
  const play = (name) => {
    const a = u.acts[name];
    if (!a || u.cur === name) return;
    const prev = u.acts[u.cur];
    if (prev) prev.fadeOut(0.2);
    a.reset().fadeIn(0.2).play();
    u.cur = name;
  };
  if (d.pose === 'sit') play('sentar');
  else if (d.pose === 'wave') play('acenar');
  else if (d.pose === 'photo') play('apontar');
  else if (moving > 2.6) play('correr');
  else if (moving > 0.3) play('andar');
  else play('parado');
  // the clip rate follows the ground speed, so the legs never slide under the body
  const speed = moving > 2.6 ? Math.max(0.6, Math.min(2.0, moving / 4.2)) : moving > 0.3 ? Math.max(0.5, Math.min(2.0, moving / 1.9)) : 1;
  const a = u.acts[u.cur];
  if (a) a.setEffectiveTimeScale(speed);
  u.mixer.update(dt);
};
