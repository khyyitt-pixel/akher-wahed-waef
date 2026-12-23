// client.js — Egypt on foot: a tourist game, not a shooter.
import * as THREE from './three.module.min.js?v=my0bv4q0';
import { World3D, LITE } from './render3d.js?v=my0bv4q0';
import { GOVS, govByKey, districtSpec, CAIRO, VILLAGE, MOKATTAM } from './gov.mjs?v=my0bv4q0';
import { SFX } from './audio.js?v=my0bv4q0';
import { Recite } from './recite.js?v=my0bv4q0';
import { mergeGeometries } from './BufferGeometryUtils.js?v=my0bv4q0';

const $ = (id) => document.getElementById(id);
function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;

const S = {
  screen: 'home',
  nick: localStorage.getItem('masr.nick') || '',
  coins: Number(localStorage.getItem('masr.coins.v2') || 600),
  tickets: 0,
  world: null,
  dist: null,
  distId: '',
  specs: new Map(),
  blockers: [],
  me: { x: 0, z: 0, y: 0, ang: Math.PI, vx: 0, vz: 0, speed: 5.0, cur: 0 },
  cam: { yaw: Math.PI, yawT: Math.PI, pitch: 0.1, dist: 3.5 },
  chars: new Map(),
  npcs: [],
  mate: null,
  quest: 'ticket',
  target: null,
  phase: 0,
  prompt: null,
  camShake: 0,
  lastT: 0,
};

const PEOPLE = [
  'crowd_spectator_man_blue_tshirt', 'crowd_spectator_woman_pink_tshirt', 'crowd_spectator_man_red_tshirt_shorts',
  'crowd_spectator_woman_green_polo', 'crowd_spectator_man_white_tshirt_beard', 'crowd_spectator_man_gray_jacket',
  'crowd_spectator_woman_purple_jacket', 'crowd_spectator_man_red_shirt_cap', 'crowd_spectator_old_woman_headscarf',
  'crowd_spectator_old_man_straw_hat', 'co_driver_fiona', 'co_driver_lucia', 'co_driver_caetano',
  'radio_host_lu', 'team_director_marta', 'crowd_spectator_man_navy_suit_tie',
];

const NAMES = [
  ['Lukas', 'ألمانيا', 'm'], ['Sofia', 'إيطاليا', 'f'], ['James', 'إنجلترا', 'm'],
  ['Emma', 'فرنسا', 'f'], ['Yuki', 'اليابان', 'f'], ['Marco', 'إسبانيا', 'm'],
  ['Hannah', 'أمريكا', 'f'], ['Dmitri', 'روسيا', 'm'], ['Aisha', 'ماليزيا', 'f'],
  ['Noah', 'هولندا', 'm'], ['Elena', 'اليونان', 'f'], ['Omar', 'المغرب', 'm'],
  ['Chloe', 'كندا', 'f'], ['Tom', 'أستراليا', 'm'], ['Priya', 'الهند', 'f'],
  ['Ali', 'تركيا', 'm'],
];

function show(id) {
  document.querySelectorAll('.screen').forEach((e) => e.classList.add('hide'));
  if (id) { const el = $(id); if (el) el.classList.remove('hide'); }
  $('hud').classList.toggle('hide', id !== null);
  S.screen = id || 'play';
}

function banner(text, ms = 1900, color) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('hide');
  b.style.background = color || 'rgba(20,40,60,.92)';
  clearTimeout(banner._t);
  banner._t = setTimeout(() => b.classList.add('hide'), ms);
}

function objective(text, sub) {
  $('objText').textContent = text;
  $('objSub').textContent = sub || '';
}

function save() {
  try {
    localStorage.setItem('masr.nick', S.nick);
    localStorage.setItem('masr.coins.v2', String(S.coins));
  } catch (e) {}
}

// ---------------------------------------------------------------- world
function specFor(gov) {
  let s = S.specs.get(gov.key);
  if (!s) { s = districtSpec(gov); S.specs.set(gov.key, s); }
  return s;
}

function ensureDistrict(gov) {
  if (S.distId === gov.key) return;
  const spec = specFor(gov);
  S.dist = spec;
  S.distGroup = S.world.loadDistrict(spec);
  S.distGroup.userData.open = !!spec.open;
  S.distId = gov.key;
  S.blockers = [];
  S.dropGate = null;
  if (gov.key === 'giza') buildGizaSite();
  // shadows only where he can see them: the district he is standing in
  else if (gov.village) buildVillageSite();
  else if (gov.mokattam) buildMokattamSite(gov);
  else buildGenericGate(gov);
  // where the koshary shop and the landmark plaza are in this district, whoever he came with
  const oo = S.dist.origin, kk = S.dist.KOSHARY;
  S.kosharyAt = { x: oo.x + (kk.x1 + kk.x2) / 2, z: oo.z + (kk.z1 + kk.z2) / 2 };
  S.landmarkAt = S.dropGate || { x: oo.x + 86, z: oo.z + 86 };
  S.tourGov = gov;
  if (S.world && S.world.enableShadows) S.world.enableShadows(S.distGroup);
}

function addBox(x, z, sx, sz, h, mat, parent, y) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), mat);
  m.position.set(x, (y || 0) + h / 2, z);
  parent.add(m);
  return m;
}

function block(cx, cz, sx, sz) {
  S.blockers.push({ x1: cx - sx / 2, z1: cz - sz / 2, x2: cx + sx / 2, z2: cz + sz / 2 });
}

function signPlane(text, w, h, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.max(96, Math.round(512 * h / w));
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 8; g.strokeRect(4, 4, c.width - 8, c.height - 8);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
  let size = Math.round(c.height * 0.55);
  do { g.font = `bold ${size}px Tahoma, Arial, sans-serif`; size -= 3; }
  while (g.measureText(text).width > c.width - 50 && size > 18);
  g.fillText(text, c.width / 2, c.height / 2 + 3);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
  m.rotation.y = Math.PI;
  return m;
}

// ---------------------------------------------------------------- Giza opening
const GATE_Z = 150, SITE_Z0 = 158, SITE_Z1 = 300;

function texSet(name, rx, ry) {
  const tl = new THREE.TextureLoader();
  const t = (file, srgb) => {
    const x = tl.load('./assets/tex/' + file);
    x.wrapS = x.wrapT = THREE.RepeatWrapping;
    x.repeat.set(rx, ry);
    x.anisotropy = 4;
    if (srgb) x.colorSpace = THREE.SRGBColorSpace;
    return x;
  };
  return {
    map: t(name + '_Diffuse.jpg', true),
    normalMap: t(name + '_nor_gl.jpg', false),
    roughnessMap: t(name + '_Rough.jpg', false),
  };
}

function buildGizaSite() {
  const g = S.distGroup;
  const sandSet = texSet('sand_01', 30, 26);
  const sand = new THREE.MeshStandardMaterial({ ...sandSet, color: 0xf0e2c8, roughness: 1, metalness: 0 });
  const rockSet = texSet('rock_face_03', 5, 4);
  const stone = new THREE.MeshStandardMaterial({ ...rockSet, color: 0xe8dcc0, roughness: 0.95, metalness: 0 });
  const dark = new THREE.MeshLambertMaterial({ color: 0xb59a70, flatShading: true });
  const metal = new THREE.MeshLambertMaterial({ color: 0x4a5058 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.55, metalness: 0.75 });

  const apron = new THREE.Mesh(new THREE.PlaneGeometry(520, 460), sand);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.01, GATE_Z + 150);
  g.add(apron);
  S.world.addGround(apron);

  const yard = new THREE.Mesh(new THREE.PlaneGeometry(200, 60), new THREE.MeshLambertMaterial({ color: 0xc9b48c }));
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(0, 0.03, GATE_Z + 24);
  g.add(yard);
  S.world.addGround(yard);

  const asSet = texSet('aerial_asphalt_01', 3, 20);
  const roadMat = new THREE.MeshStandardMaterial({ ...asSet, color: 0x8f8d88, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(22, 150), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.10, GATE_Z - 78);
  g.add(road);
  S.world.addGround(road);
  S.mapRoad = { x0: S.dist.origin.x - 11, x1: S.dist.origin.x + 11, z0: S.dist.origin.z + GATE_Z - 153, z1: S.dist.origin.z + GATE_Z - 3 };
  // kerbs both sides, so the road reads as a road and not a grey field
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.9, metalness: 0 });
  for (const sx of [-11.6, 11.6]) {
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 150), kerbMat);
    kerb.position.set(sx, 0.26, GATE_Z - 78);
    g.add(kerb);
    S.world.addGround(kerb);
  }
  // thin white edge lines only, no centre line
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xe8e2d0, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -20 });
  for (const sx of [-10.3, 10.3]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 150), edgeMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(sx, 0.11, GATE_Z - 78);
    g.add(line);
  }

  // a stone walk from the gate to the pyramids, so the crowd has a path to stand on
  const path = new THREE.Mesh(new THREE.PlaneGeometry(9, 250), new THREE.MeshLambertMaterial({ color: 0xcbbd9c }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.07, GATE_Z + 118);
  g.add(path);
  S.world.addGround(path);

  // rocks and rubble across the sand
  const rocks = [];
  for (let i = 0; i < 90; i++) {
    let rx = (Math.random() - 0.5) * 300, rz = GATE_Z - 20 + Math.random() * 240;
    // nothing loose on the tarmac or the stone walk
    if (Math.abs(rx) < 14 && rz < GATE_Z + 8) rx += (rx < 0 ? -16 : 16);
    if (Math.abs(rx) < 6) rx += (rx < 0 ? -8 : 8);
    rocks.push({ x: rx, y: 0.12, z: rz, sx: 0.5 + Math.random() * 1.6, sy: 0.3 + Math.random() * 0.9, sz: 0.5 + Math.random() * 1.5, ry: Math.random() * 3 });
  }
  const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xb9a683, flatShading: true }), rocks.length);
  const rm = new THREE.Matrix4(), rq = new THREE.Quaternion(), re = new THREE.Euler(), rv = new THREE.Vector3(), rs = new THREE.Vector3();
  rocks.forEach((r, i) => { re.set(0, r.ry, 0); rq.setFromEuler(re); rv.set(r.x, r.y, r.z); rs.set(r.sx, r.sy, r.sz); rm.compose(rv, rq, rs); rockMesh.setMatrixAt(i, rm); });
  g.add(rockMesh);

  // camels and a horse by the pyramids, and stalls outside the gate
  const hide = new THREE.MeshLambertMaterial({ color: 0xb08a52, flatShading: true });
  const camel = (cx, cz, ry) => {
    const c = new THREE.Group();
    c.position.set(cx, 0, cz); c.rotation.y = ry;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 2.6), hide); body.position.y = 1.55; c.add(body);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.3, 0.4), hide); neck.position.set(0, 2.2, 1.2); neck.rotation.x = 0.35; c.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.4, 0.8), hide); head.position.set(0, 2.85, 1.6); c.add(head);
    for (const dz of [-0.9, 0.9]) for (const dx of [-0.5, 0.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.5, 0.22), hide); leg.position.set(dx, 0.75, dz); c.add(leg);
    }
    g.add(c);
    block(cx, cz, 2.2, 3.4);
  };
  camel(-52, GATE_Z + 26, 0.6);
  camel(-58, GATE_Z + 34, 0.9);
  camel(58, GATE_Z + 40, -0.5);

  const stallMat = new THREE.MeshLambertMaterial({ color: 0x8a6a44, flatShading: true });
  const cloth = [0xc0392b, 0x2e7d5b, 0x1d4f8f, 0xe0b23c];
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 ? 11 + i * 2 : -11 - i * 2, sz = GATE_Z - 26 - (i % 2) * 5;
    const st = new THREE.Group();
    st.position.set(sx, 0, sz);
    const t = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.0, 1.4), stallMat); t.position.y = 0.55; st.add(t);
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 1.8), new THREE.MeshLambertMaterial({ color: cloth[i] }));
    top.position.y = 2.0; st.add(top);
    for (const dx of [-1.3, 1.3]) for (const dz of [-0.6, 0.6]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.08), stallMat); pole.position.set(dx, 1.0, dz); st.add(pole);
    }
    g.add(st);
    block(sx, sz, 3.2, 2.2);
  }

  // the three pyramids, real silhouette: Khufu biggest, then Khafre with its cap, Menkaure
  const pyr = (x, z, r, h, cap) => {
    const p = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), stone);
    p.position.set(x, h / 2, z);
    p.rotation.y = Math.PI / 4;
    p.scale.z = 1.06;
    g.add(p);
    if (cap) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, h * 0.2, 4), new THREE.MeshLambertMaterial({ color: 0xe8dcbc }));
      c.position.set(x, h - h * 0.1, z);
      c.rotation.y = Math.PI / 4;
      c.scale.z = 1.06;
      g.add(c);
    }
    block(x, z, r * 1.5, r * 1.5);
  };
  pyr(-58, 318, 64, 81, false);
  pyr(46, 342, 52, 66, true);
  pyr(124, 312, 26, 33, false);

  // sphinx: body + head, facing the gate (still blocky, next stage)
  const sph = new THREE.Group();
  sph.position.set(-24, 0, 246);
  const body = new THREE.Mesh(new THREE.BoxGeometry(22, 7, 9), stone); body.position.y = 3.5; sph.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8), stone); head.position.set(9, 8, 0); sph.add(head);
  const paws = new THREE.Mesh(new THREE.BoxGeometry(12, 2.4, 9.6), stone); paws.position.set(10, 1.2, 0); sph.add(paws);
  const nemes = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.2, 9.4), dark); nemes.position.set(9, 11.6, 0); sph.add(nemes);
  g.add(sph);
  block(-24, 246, 26, 12);
  block(-24, 246, 26, 12);

  // fence with the gate opening in the middle
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const x = side * (10 + i * 6.2);
      addBox(x, GATE_Z, 0.22, 0.22, 3.0, ironMat, g);
      if (i < 11) addBox(x + side * 3.1, GATE_Z, 6.2, 0.06, 0.06, ironMat, g, 2.7);
      addBox(x + side * 3.1, GATE_Z, 6.2, 0.06, 0.06, ironMat, g, 0.9);
      for (let k = 1; k <= 5; k++) {
        addBox(x + side * (k * 1.03), GATE_Z, 0.05, 0.05, 2.0, ironMat, g, 0.9);
      }
    }
    block(side * 47, GATE_Z, 90, 1.2);
  }
  // gate arch
  const arch = new THREE.Group();
  const gateStone = new THREE.MeshStandardMaterial({ ...texSet('aerial_ground_rock', 3, 3), color: 0xd6c8ab, roughness: 0.95, metalness: 0 });  // stone with no clear grain
  addBox(-9.5, GATE_Z, 2.6, 2.6, 8.6, gateStone, arch);
  addBox(9.5, GATE_Z, 2.6, 2.6, 8.6, gateStone, arch);
  addBox(0, GATE_Z, 21.6, 3.0, 1.6, gateStone, arch, 8.6);
  const gateSign = signPlane('منطقة أهرامات الجيزة · Giza Pyramids', 17, 2.4, '#2a2118', '#ffd479');
  gateSign.position.set(0, 11.4, GATE_Z);
  arch.add(gateSign);
  g.add(arch);
  block(-9.5, GATE_Z, 3.2, 3.2); block(9.5, GATE_Z, 3.2, 3.2);

  // two ticket booths outside the gate
  const boothMat = new THREE.MeshLambertMaterial({ color: 0xd8cdb2 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x7fa8c0, transparent: true, opacity: 0.55 });
  S.booths = [];
  for (const bx of [-8.5, 8.5]) {
    const b = new THREE.Group();
    b.position.set(bx, 0, GATE_Z - 12);
    addBox(0, 0, 4.4, 3.4, 3.2, boothMat, b);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.5), glass);
    win.position.set(0, 2.0, 1.75);
    b.add(win);
    addBox(0, 0, 5.0, 4.0, 0.3, dark, b, 3.2);
    const s = signPlane('تذاكر · Tickets', 4.2, 1.1, '#1d4f8f', '#ffffff');
    s.position.set(0, 4.0, 1.9);
    b.add(s);
    g.add(b);
    block(bx, GATE_Z - 12, 5.0, 4.0);
    S.booths.push({ x: S.dist.origin.x + bx, z: S.dist.origin.z + GATE_Z - 12 });
  }
  // a tour bus and a couple of parked cars outside
  const bus = new THREE.Group();
  bus.position.set(-30, 0, GATE_Z - 30);
  addBox(0, 0, 11, 3.2, 3.4, new THREE.MeshLambertMaterial({ color: 0x2f6f9f }), bus);
  addBox(0, 0, 9, 3.0, 1.6, new THREE.MeshLambertMaterial({ color: 0x9fc6dd }), bus, 3.0);
  g.add(bus);
  block(-30, GATE_Z - 30, 11, 3.4);
}

function buildGenericGate(gov) {
  const g = S.distGroup;
  const s = signPlane(gov.name, 12, 2.2, '#1d4f8f', '#ffffff');
  s.position.set(0, 5.4, 14);
  g.add(s);
}

// ---------------------------------------------------------------- المقطم · الجامعة الحديثة
// The tour ends here, so the campus is a real place and not a backdrop: a gate he drives
// up to, the long teaching block behind it, a forecourt, a fence, the guard booth and the
// limestone cliff of the Muqattam plateau standing over all of it.
function buildMokattamSite(gov) {
  const g = S.distGroup;
  const o = S.dist.origin;
  const conc = new THREE.MeshLambertMaterial({ color: 0xcfc8b8, flatShading: true });
  const concDark = new THREE.MeshLambertMaterial({ color: 0xa89f8a, flatShading: true });
  const rock = new THREE.MeshLambertMaterial({ color: 0xd8cbaa, flatShading: true });

  // the approach from the street, and the campus yard behind the gate: paving, not sand
  const pave = new THREE.MeshLambertMaterial({ color: 0xd6d0c0 });
  const fore = new THREE.Mesh(new THREE.PlaneGeometry(76, 46), pave);
  fore.rotation.x = -Math.PI / 2;
  fore.position.set(86, 0.045, 32);
  g.add(fore);
  S.world.addGround(fore);
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(60, 58), new THREE.MeshLambertMaterial({ color: 0xcfc9b8 }));
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(86, 0.05, 88);
  g.add(yard);
  S.world.addGround(yard);

  // the gate: two pillars, a lintel, and the name of the university over the road
  const GX = 86, GZ = 66;
  addBox(GX - 10, GZ, 1.8, 1.8, 7.2, conc, g);
  addBox(GX + 10, GZ, 1.8, 1.8, 7.2, conc, g);
  addBox(GX, GZ, 22.4, 2.2, 1.7, conc, g, 7.2);
  block(GX - 10, GZ, 2.6, 2.6); block(GX + 10, GZ, 2.6, 2.6);
  const nameAr = signPlane('الجامعة الحديثة للتكنولوجيا والمعلومات', 21, 2.4, '#0b3d6b', '#ffffff');
  nameAr.position.set(GX, 9.9, GZ + 0.2);
  g.add(nameAr);
  const nameEn = signPlane('Modern University for Technology & Information', 18, 1.1, '#ffffff', '#0b3d6b');
  nameEn.position.set(GX, 8.4, GZ + 0.2);
  g.add(nameEn);

  // the fence either side of the gate, so the campus has an edge
  addBox(66, GZ, 20, 0.7, 1.6, concDark, g);
  addBox(106, GZ, 20, 0.7, 1.6, concDark, g);
  block(66, GZ, 20, 1.2); block(106, GZ, 20, 1.2);

  // the guard booth, and the kerbed drop-off bay in front of the gate
  addBox(73, GZ + 3, 3.2, 3.2, 2.9, concDark, g);
  addBox(73, GZ + 3, 3.4, 0.5, 0.5, conc, g, 1.7);
  block(73, GZ + 3, 3.6, 3.6);
  addBox(GX, GZ + 8, 26, 0.5, 0.22, concDark, g);
  const bay = signPlane('نزول الطلبة', 4.4, 0.9, '#1d4f8f', '#ffffff');
  bay.position.set(GX - 12, 1.9, GZ + 7);
  g.add(bay);

  // the cliff of the plateau behind the campus: one instanced mesh, one draw call
  const cliff = [];
  for (let i = 0; i < 9; i++) {
    cliff.push({ x: 40 + i * 11 + (i % 2 ? 2 : -1), y: 0, z: 106 + (i % 3) * 5, sx: 13 + (i % 3), sy: 9 + (i % 4) * 2.6, sz: 16 });
  }
  const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), rock, cliff.length);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  cliff.forEach((c, i) => {
    pos.set(c.x, c.y + c.sy / 2, c.z); sc.set(c.sx, c.sy, c.sz);
    mtx.compose(pos, q, sc); cm.setMatrixAt(i, mtx);
  });
  g.add(cm);

  // where he lets the tourist out: the bay, right under the name of the university
  S.dropGate = { x: o.x + GX, z: o.z + GZ + 9 };

  // people waiting at the gate, so the next tour can start right where this one ended
  const waits = [[-14, 12], [10, 10], [4, 20]];
  waits.forEach(([dx, dz], i) => {
    const n = spawnTourist(900 + i, true, [86 + dx, dz], 'walk', { x: o.x + GX + dx, z: o.z + GZ + dz });
    if (n) { n.homeX = o.x + GX + dx; n.homeZ = o.z + GZ + dz; }
  });
}

// ---------------------------------------------------------------- people
let blobGeo = null, blobMat = null;
function addBlobShadow(ch) {
  if (!LITE) return;
  if (!blobGeo) {
    blobGeo = new THREE.CircleGeometry(0.55, 12);
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c2 = cv.getContext('2d');
    const g = c2.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.65, 'rgba(0,0,0,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    blobMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  }
  const b = new THREE.Mesh(blobGeo, blobMat);
  b.rotation.x = -Math.PI / 2; b.position.y = 0.03; b.renderOrder = 1;
  ch.add(b);
  ch.userData.blob = b;
}

function makePerson(id, opts = {}) {
  const key = opts.model || PEOPLE[Math.floor(Math.random() * PEOPLE.length)];
  let ch = S.world.makePerson(key, opts);
  if (!ch) ch = S.world.makeCivilian(opts);
  S.world.scene.add(ch);
  addBlobShadow(ch);
  S.chars.set(id, ch);
  return ch;
}

function animPerson(ch, d, dt) {
  if (ch.userData && ch.userData.mixer) S.world.animPerson(ch, d, dt);
  else S.world.animCivilian(ch, d, dt);
}

// ---------------------------------------------------------------- crowd with life
// Everyone in the square has a small part to play: a tourist walking somewhere,
// two friends talking with their hands, a water seller calling from his stall,
// kids chasing each other, someone sitting on the sand. Nothing stands still.
const SPEEDS = [0.95, 1.1, 1.25, 1.4, 1.55];

function rugUnder(x, z, w, d, color) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, S.world.groundY(x, z, 0) + 0.015, z);
  S.world.scene.add(m);
  return m;
}

function spawnTourist(i, inside, cluster, role, at) {
  const [name, country, sex] = NAMES[i % NAMES.length];
  const id = 't' + i;
  const kid = role === 'kid';
  const scale = kid ? 0.6 : 0.97 + Math.random() * 0.1;
  const ch = makePerson(id, { model: PEOPLE[i % PEOPLE.length], scale });
  const o = S.dist.origin;
  const z = at ? at.z : o.z + (inside
    ? (cluster ? SITE_Z0 + 8 + cluster[1] + (Math.random() - 0.5) * 8 : SITE_Z0 + 10 + Math.random() * 52)
    : GATE_Z - 34 + Math.random() * 22);
  const x = at ? at.x : o.x + (inside
    ? (cluster ? cluster[0] + (Math.random() - 0.5) * 9 : (Math.random() - 0.5) * 84)
    : (Math.random() - 0.5) * 84);
  const npc = {
    id, name, country, sex, ch, role, mode: role, pose: '',
    x, z, y: 0, ang: Math.random() * 6.28, vx: 0, vz: 0,
    state: 'ground', homeX: x, homeZ: z, inside,
    sp: SPEEDS[i % SPEEDS.length] * (kid ? 3.6 : 1),
    pause: Math.random() * 2, t: Math.random() * 8, gest: Math.random() * 6,
    wpX: x, wpZ: z, talkX: x, talkZ: z, gestFor: 0, rug: null,
    wanted: GOVS[1 + Math.floor(Math.random() * (GOVS.length - 1))],
    taken: false,
  };
  pickWaypoint(npc);
  if (role === 'sit') {
    npc.pose = 'sit';
    npc.rug = rugUnder(x, z, 1.5, 1.1, [0x8f3b32, 0x2f5f4f, 0x6b4f8a][i % 3]);
    npc.ang = Math.random() * 6.28;
  }
  if (role === 'vendor') {
    npc.stallAng = npc.x > o.x ? Math.PI : 0;   // faces the road, back to his table
    npc.ang = npc.stallAng;
  }
  S.npcs.push(npc);
  return npc;
}

// a pair or a trio standing in a small circle, turned in towards each other
function spawnGroup(startIdx, cluster, n) {
  const o = S.dist.origin;
  const cx = o.x + cluster[0], cz = o.z + SITE_Z0 + 8 + cluster[1];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.random() * 0.4;
    const r = 0.85 + Math.random() * 0.3;
    const npc = spawnTourist(startIdx + k, true, cluster, 'talk',
      { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
    npc.talkX = cx; npc.talkZ = cz;
    npc.ang = Math.atan2(cz - npc.z, cx - npc.x);
  }
}

const CLUSTERS = [
  [-14, 3], [7, 5], [15, 12], [-8, 14], [-19, 20], [10, 24], [-3, 28], [18, 30], [-23, 33], [4, 38],
];

function buildCrowd() {
  for (const n of S.npcs) { S.world.scene.remove(n.ch); S.chars.delete(n.id); if (n.rug) S.world.scene.remove(n.rug); }
  S.npcs = [];
  const o = S.dist.origin;
  let i = 0;
  // outside the gate: two men walking the tarmac, a water seller at his stall, kids
  spawnTourist(i++, false, null, 'walk');
  spawnTourist(i++, false, null, 'walk');
  spawnTourist(i++, false, null, 'vendor', { x: o.x + 12.4, z: o.z + GATE_Z - 26 });
  spawnTourist(i++, false, null, 'buyer', { x: o.x + 10.1, z: o.z + GATE_Z - 26 });
  spawnTourist(i++, false, null, 'kid', { x: o.x + 4, z: o.z + GATE_Z - 30 });
  if (!LITE) {
    spawnTourist(i++, false, null, 'kid', { x: o.x - 5, z: o.z + GATE_Z - 28 });
    spawnTourist(i++, false, null, 'walk');
    spawnTourist(i++, false, null, 'vendor', { x: o.x - 12.4, z: o.z + GATE_Z - 31 });
    spawnTourist(i++, false, null, 'buyer', { x: o.x - 10.1, z: o.z + GATE_Z - 31 });
  }
  // a trio right at the gate, so the first thing he sees walking in is people
  spawnGroup(i, [-3, -6], 3); i += 3;
  spawnTourist(i++, true, [-9, -2], 'walk');
  spawnTourist(i++, true, [8, 0], 'walk');
  const groups = LITE ? [[-14, 3], [7, 5], [15, 12], [-8, 14], [-19, 20]] : CLUSTERS;
  groups.forEach((c, gi) => {
    const kind = gi % 4;
    if (kind === 0) { spawnGroup(i, c, 2); i += 2; }
    else if (kind === 1) { spawnGroup(i, c, 3); i += 3; }
    else if (kind === 2) { spawnTourist(i++, true, c, 'sit'); spawnTourist(i++, true, c, 'walk'); }
    else { spawnTourist(i++, true, c, 'photo'); spawnTourist(i++, true, c, 'walk'); }
  });
}

function pickWaypoint(n) {
  const o = S.dist.origin;
  if (n.inside) {
    const a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 24;
    n.wpX = n.homeX + Math.cos(a) * r;
    n.wpZ = n.homeZ + Math.sin(a) * r * 0.9;
  } else {
    n.wpX = o.x + (Math.random() - 0.5) * 66;
    n.wpZ = o.z + GATE_Z - 42 + Math.random() * 46;
  }
}

function npcWalk(n, dt) {
  if (n.pause > 0) {
    n.pause -= dt; n.vx = 0; n.vz = 0; n.pose = '';
    n.ang += dt * 0.55;                      // looking around while standing
    if (n.pause <= 0) pickWaypoint(n);
  } else {
    const dx = n.wpX - n.x, dz = n.wpZ - n.z, d = Math.hypot(dx, dz);
    if (d < 0.9) { n.pause = 1.4 + Math.random() * 4.5; n.vx = 0; n.vz = 0; }
    else { n.vx = (dx / d) * n.sp; n.vz = (dz / d) * n.sp; n.ang = Math.atan2(n.vz, n.vx); }
  }
  n.x += n.vx * dt; n.z += n.vz * dt;
  animPerson(n.ch, n, dt);
}

function npcKid(n, dt) {
  if (n.pause > 0) {
    n.pause -= dt; n.vx = 0; n.vz = 0; n.pose = '';
    n.ang += dt * 2.2;
  } else {
    const dx = n.wpX - n.x, dz = n.wpZ - n.z, d = Math.hypot(dx, dz);
    if (d < 0.7) { n.pause = 0.5 + Math.random() * 1.5; pickWaypoint(n); }
    else { n.vx = (dx / d) * 4.3; n.vz = (dz / d) * 4.3; n.ang = Math.atan2(n.vz, n.vx); }
  }
  n.x += n.vx * dt; n.z += n.vz * dt;
  animPerson(n.ch, n, dt);
}

function npcTalk(n, dt) {
  n.vx = 0; n.vz = 0;
  n.ang = Math.atan2(n.talkZ - n.z, n.talkX - n.x);
  n.t -= dt;
  if (n.t <= 0) {
    n.t = 2.5 + Math.random() * 5;
    n.pose = Math.random() < 0.6 ? 'wave' : '';
    n.gestFor = 0.9 + Math.random() * 1.2;
  }
  if (n.pose && n.gestFor > 0) { n.gestFor -= dt; if (n.gestFor <= 0) n.pose = ''; }
  animPerson(n.ch, n, dt);
}

function npcSit(n, dt) {
  n.vx = 0; n.vz = 0; n.pose = 'sit';
  animPerson(n.ch, n, dt);
}

function npcStall(n, dt) {
  n.vx = 0; n.vz = 0;
  n.ang = n.role === 'vendor' ? n.stallAng : n.stallAng + Math.PI;
  n.t -= dt;
  if (n.t <= 0) {
    n.t = n.role === 'vendor' ? 4 + Math.random() * 5 : 5 + Math.random() * 6;
    n.pose = Math.random() < 0.7 ? 'wave' : 'photo';
    n.gestFor = 1 + Math.random();
  }
  if (n.pose && n.gestFor > 0) { n.gestFor -= dt; if (n.gestFor <= 0) n.pose = ''; }
  animPerson(n.ch, n, dt);
}

function npcPhoto(n, dt) {
  n.vx = 0; n.vz = 0;
  n.pose = 'photo';
  n.t -= dt;
  if (n.t <= 0) { n.t = 5 + Math.random() * 7; n.ang += (Math.random() - 0.5) * 1.6; }
  animPerson(n.ch, n, dt);
}

function npcStep(n, dt) {
  if (n.role === 'talk') return npcTalk(n, dt);
  if (n.role === 'sit') return npcSit(n, dt);
  if (n.role === 'vendor' || n.role === 'buyer') return npcStall(n, dt);
  if (n.role === 'photo') return npcPhoto(n, dt);
  if (n.role === 'kid') return npcKid(n, dt);
  return npcWalk(n, dt);
}

// ---------------------------------------------------------------- movement
function blocked(x, z) {
  if (S.dist && S.dist.blockedAt(x - S.dist.origin.x, z - S.dist.origin.z, 0.4)) return true;
  for (const b of S.blockers) {
    const wx = b.x1 + S.dist.origin.x, wz = b.z1 + S.dist.origin.z;
    if (x > wx - 0.35 && x < wx + (b.x2 - b.x1) + 0.35 && z > wz - 0.35 && z < wz + (b.z2 - b.z1) + 0.35) return true;
  }
  return false;
}

function movePlayer(dt) {
  const me = S.me;
  const ki = 1 - Math.exp(-dt * 22);
  input.mx += (input.tx - input.mx) * ki;
  input.my += (input.ty - input.my) * ki;
  if (Math.abs(input.mx) < 0.002) input.mx = 0;
  if (Math.abs(input.my) < 0.002) input.my = 0;
  const f = -input.my, r = input.mx;
  const a = S.cam.yaw;
  let wx = Math.cos(a) * f + Math.sin(a) * r;
  let wz = Math.sin(a) * f - Math.cos(a) * r;
  const len = Math.hypot(wx, wz);
  if (len > 1) { wx /= len; wz /= len; }
  const sp = me.speed * (keys.has('shift') ? 1.7 : 1);
  // the stick sets a target speed and the body eases into it, so there is no snap
  let dx = 0, dz = 0;
  if (len > 0.001) { dx = wx / len; dz = wz / len; }
  if (me.cur === undefined) me.cur = 0;
  const target = len * sp;
  me.cur += (target - me.cur) * (1 - Math.exp(-dt * 11));
  if (me.cur < 0.02) me.cur = 0;
  const nx = me.x + dx * me.cur * dt;
  const nz = me.z + dz * me.cur * dt;
  if (!blocked(nx, me.z)) me.x = nx;
  if (!blocked(me.x, nz)) me.z = nz;
  const moving = me.cur;
  me.vx = dx * me.cur; me.vz = dz * me.cur;
  if (moving > 0.2) me.ang = Math.atan2(dz, dx);
  if (S.mate) {
    const m = S.mate;
    const dx = me.x - m.x, dz = me.z - m.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.2) {
      m.vx = (dx / d) * Math.min(6, 2 + d); m.vz = (dz / d) * Math.min(6, 2 + d);
      m.ang = Math.atan2(m.vz, m.vx);
      m.x += m.vx * dt; m.z += m.vz * dt;
    } else { m.vx = 0; m.vz = 0; m.ang = me.ang; }
    animPerson(m.ch, m, dt);
  }
  const p = { x: me.x, z: me.z, y: me.y, vx: me.vx, vz: me.vz, ang: me.ang };
  if (!S.meCh) { S.meCh = makePerson('me', { model: 'crowd_spectator_man_white_tshirt_beard', scale: 1.03 }); }
  animPerson(S.meCh, p, dt);
}

const input = { mx: 0, my: 0, tx: 0, ty: 0 };
// lets a test drive one fixed simulation step without waiting on the browser frame clock
window.__step = (dt) => { if (S.ride) driveStep(dt); else movePlayer(dt); updateCamera(dt); tourStep(); };
const keys = new Set();

function updateCamera(dt) {
  const cam = S.world.camera;
  if (S.freeCam) {
    const f = S.freeCam;
    cam.position.set(f.fx, f.fy, f.fz);
    cam.lookAt(f.tx, f.ty, f.tz);
    return;
  }
  const me = S.me;
  S.cam.yaw += (S.cam.yawT - S.cam.yaw) * (1 - Math.exp(-dt * 24));
  const a = S.cam.yaw;
  const rid = !!S.ride;
  const dist = S.cam.dist + (rid ? 4.2 : 0);
  const ty = me.y + (rid ? 3.1 : 1.75) + S.cam.pitch * 3.2;
  let tx = me.x - Math.cos(a) * dist, tz = me.z - Math.sin(a) * dist;
  // while driving, the vehicle he is in must not push its own camera in
  if (!rid) for (let t = 0.6; t <= dist; t += 0.3) {
    if (blocked(me.x - Math.cos(a) * t, me.z - Math.sin(a) * t)) { tx = me.x - Math.cos(a) * Math.max(0.8, t - 0.4); tz = me.z - Math.sin(a) * Math.max(0.8, t - 0.4); break; }
  }
  const k = 1 - Math.exp(-dt * 13);
  cam.position.x = lerp(cam.position.x, tx, k);
  cam.position.y = lerp(cam.position.y, ty, k);
  cam.position.z = lerp(cam.position.z, tz, k);
  cam.lookAt(me.x + Math.cos(a) * (rid ? 7 : 4), me.y + (rid ? 1.1 : 1.45), me.z + Math.sin(a) * (rid ? 7 : 4));
}

// ---------------------------------------------------------------- interaction
function nearest() {
  const me = S.me;
  let best = null, bd = 4.2;
  for (const b of S.booths || []) {
    const d = Math.hypot(b.x - me.x, b.z - me.z);
    if (d < bd) { bd = d; best = { kind: 'ticket', x: b.x, z: b.z }; }
  }
  const gz = GATE_Z + S.dist.origin.z;
  if (!S.tickets && Math.hypot(me.x - S.dist.origin.x, me.z - gz) < 9) best = best || { kind: 'needTicket', x: 0, z: gz };
  if (S.houseAt) {
    const d = Math.hypot(S.houseAt.x - me.x, S.houseAt.z - me.z);
    if (d < 7 && S.quest !== 'lunch-done') { bd = Math.min(bd, d); best = { kind: 'lunch', x: S.houseAt.x, z: S.houseAt.z }; }
  }
  for (const v of S.vehicles || []) {
    const d = Math.hypot(v.x - me.x, v.z - me.z);
    if (d < 5.0) { bd = Math.min(bd, d); best = { kind: 'ride', v }; }
  }
  for (const n of S.npcs) {
    if (n.taken) continue;
    const d = Math.hypot(n.x - me.x, n.z - me.z);
    if (d < bd) { bd = d; best = { kind: 'tourist', npc: n, x: n.x, z: n.z }; }
  }
  return best;
}

function act() {
  if (S.ride) { exitVehicle(); paintPrompt(null); return; }
  const n = S.prompt;
  if (!n) return;
  if (n.kind === 'ticket') {
    if (S.tickets) { banner('معاك تذكرة أصلاً', 1400); return; }
    if (S.coins < 50) { banner('الفلوس مش كفاية — محتاج ٥٠ جنيه', 1800, 'rgba(150,40,40,.92)'); return; }
    S.coins -= 50;
    S.tickets = 1;
    save();
    paintMoney();
    SFX.click();
    banner('خدت تذكرة · فضل معاك ' + S.coins + ' جنيه', 2000, 'rgba(30,110,70,.92)');
    objective('ادخل من البوابة', 'معاك تذكرة — كمّل من تحت القوس');
  } else if (n.kind === 'needTicket') {
    banner('لازم تذكرة الأول — شباك التذاكر جنب البوابة', 2000, 'rgba(150,40,40,.92)');
  } else if (n.kind === 'tourist') {
    openTalk(n.npc);
  } else if (n.kind === 'ride') {
    enterVehicle(n.v);
  } else if (n.kind === 'lunch') {
    startLunch();
  }
}

function paintMoney() {
  $('coinCount').textContent = String(S.coins);
  $('ticketCount').textContent = String(S.tickets);
}

function openTalk(npc) {
  S.talkNpc = npc;
  $('talkWho').textContent = npc.name + ' · ' + npc.country;
  $('talkLine').textContent = 'I want to see ' + npc.wanted.name + '!';
  $('talkSub').textContent = '«عايز أشوف ' + npc.wanted.name + '»';
  show('screenTalk');
}

function recruit() {
  const n = S.talkNpc;
  show(null);
  if (!n) return;
  n.taken = true;
  S.mate = n;
  S.ateKoshary = false;
  S.tourStage = 'food';
  S.target = n.wanted;
  if (n.wanted.key === S.distId && S.kosharyAt) {
    // he already wants something in this very district: the koshary stop comes first
    S.target = { name: 'كشري أبو طارق', pos: S.kosharyAt, key: S.distId, kind: 'food' };
    objective('ودّيه ياكل كشري أبو طارق', 'المحل جوّه ' + n.wanted.name + ' — علّم عليه في الخريطة');
  } else {
    objective('خد ' + n.name + ' على ' + n.wanted.name, 'امشي معاه للعربية أو التوكتوك');
  }
  banner(n.name + ' معاك دلوقتي', 2000, 'rgba(30,110,70,.92)');
}

// ---------------------------------------------------------------- input
function bindInput() {
  const zone = $('joyZone'), base = $('joyBase'), knob = $('joyKnob');
  let joyId = null, ox = 0, oy = 0;
  const R = 58, DZ = 7;
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyId = e.pointerId;
    const r = base.getBoundingClientRect();
    ox = r.left + r.width / 2; oy = r.top + r.height / 2;
    base.classList.remove('hide');
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    SFX.resume();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    knob.style.left = `calc(50% + ${dx}px)`;
    knob.style.top = `calc(50% + ${dy}px)`;
    // the stick only reports a target; the loop eases the real input towards it, so the
    // body never jumps when the thumb crosses the dead zone or when a touch event is late
    const l = Math.min(len, R);
    const mag = l <= DZ ? 0 : Math.min(1, (l - DZ) / (R - DZ));
    if (mag <= 0 || l < 0.001) { input.tx = 0; input.ty = 0; }
    else { input.tx = (dx / l) * mag; input.ty = (dy / l) * mag; }
  });
  const rest = () => {
    knob.style.left = '50%'; knob.style.top = '50%';
    base.classList.remove('hide');
  };
  rest();
  window.addEventListener('resize', rest);
  const end = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; input.tx = 0; input.ty = 0;
    knob.style.left = '50%'; knob.style.top = '50%';
    rest();
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);

  let lookId = null, lx = 0, ly = 0;
  const gl = $('gl');
  gl.addEventListener('pointerdown', (e) => { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; gl.setPointerCapture(e.pointerId); });
  gl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    S.cam.yawT += (e.clientX - lx) * 0.006;
    S.cam.pitch = clamp(S.cam.pitch - (e.clientY - ly) * 0.004, -0.2, 0.9);
    lx = e.clientX; ly = e.clientY;
  });
  const lend = (e) => { if (e.pointerId === lookId) lookId = null; };
  gl.addEventListener('pointerup', lend);
  gl.addEventListener('pointercancel', lend);

  $('actBtn').addEventListener('click', (e) => { e.preventDefault(); act(); });
  const fb = $('fastBtn');
  if (fb) {
    ['pointerdown', 'touchstart'].forEach((ev) => fb.addEventListener(ev, (e) => e.stopPropagation()));
    fb.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); fastTravel(); });
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'e' || k === ' ') { e.preventDefault(); act(); }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
}

// ---------------------------------------------------------------- viewport
function applyView() {
  const iw = window.innerWidth, ih = window.innerHeight;
  const portrait = ih > iw * 1.05;
  window.VIEW_ROT = portrait;
  const st = $('stage');
  if (portrait) {
    window.VIEW_W = ih; window.VIEW_H = iw;
    st.style.width = ih + 'px'; st.style.height = iw + 'px';
    st.style.transform = 'translateX(' + iw + 'px) rotate(90deg)';
  } else {
    window.VIEW_W = iw; window.VIEW_H = ih;
    st.style.width = '100%'; st.style.height = '100%'; st.style.transform = 'none';
  }
  if (S.world) S.world.resize();
  resizeHud();
}

function mapPointer(e) {
  if (!window.VIEW_ROT) return;
  try {
    Object.defineProperty(e, 'clientX', { value: e.clientY, configurable: true });
    Object.defineProperty(e, 'clientY', { value: window.innerWidth - e.clientX, configurable: true });
  } catch (_) {}
}
for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) window.addEventListener(t, mapPointer, true);

function resizeHud() {
  const c = $('hud2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.floor(window.innerWidth * dpr);
  c.height = Math.floor(window.innerHeight * dpr);
  c.style.width = window.innerWidth + 'px';
  c.style.height = window.innerHeight + 'px';
}

// ---------------------------------------------------------------- life
// Light that moves and dust in the air: the cheapest way to make a still world feel
// like a place where time passes.
function startLife() {
  const N = LITE ? 90 : 200;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 40;
    pos[i * 3 + 1] = 0.15 + Math.random() * 2.4;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 40;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xcbb492, size: 0.05, transparent: true, opacity: 0.22, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  S.world.scene.add(pts);
  S.dust = pts;
  S.sunT = 0.32;
  S.lifeT = 0;
}

function lifeStep(dt) {
  S.sunT = (S.sunT + dt * 0.0011) % 1;
  const az = 0.55 + S.sunT * 1.9;
  const el = 0.78 + 0.30 * Math.sin(S.sunT * Math.PI * 2);
  S.world.sunAz = az;
  S.world.sunEl = el;
  const sun = S.world.sun;
  if (sun) {
    const warm = Math.max(0, 1 - el / 1.1);
    sun.color.setRGB(1, 0.90 + warm * 0.06, 0.74 + warm * 0.12);
    sun.intensity = 0.75 + 0.55 * Math.min(1, el);
  }
  // blob shadows slide away from the sun, so even the phone profile shows light moving
  const sx = -Math.cos(az) * Math.cos(el), sz = -Math.sin(az) * Math.cos(el);
  const put = (ch) => {
    const b = ch && ch.userData && ch.userData.blob;
    if (!b) return;
    b.position.x = sx * 0.42;
    b.position.z = sz * 0.42;
    const st = 1 + (1 - Math.min(1, el)) * 0.5;
    b.scale.set(st, st * 0.9, 1);
    b.rotation.z = Math.atan2(sz, sx);
  };
  put(S.meCh);
  for (const n of S.npcs) put(n.ch);
  // dust drifts downwind and recycles around the player
  const d = S.dust;
  if (d) {
    d.position.x = S.me.x; d.position.z = S.me.z;
    const a = d.geometry.attributes.position;
    const arr = a.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += dt * 1.6;
      arr[i + 1] += Math.sin((arr[i] + arr[i + 2]) * 0.7 + S.lifeT) * dt * 0.25;
      if (arr[i] > 20) arr[i] -= 40;
      if (arr[i + 1] < 0.1) arr[i + 1] = 2.4;
    }
    a.needsUpdate = true;
  }
  S.lifeT += dt;
}

// ---------------------------------------------------------------- map
// A round map under the money: the road, where he is, and where he is taking the tourist.
function initMap() {
  const c = document.createElement('canvas');
  c.id = 'minimap';
  c.width = 132; c.height = 132;
  (document.getElementById('stage') || document.body).appendChild(c);
  S.mapCv = c;
  S.mapCtx = c.getContext('2d');
  S.mapTick = 0;
}

function drawMap() {
  const ctx = S.mapCtx;
  if (!ctx) return;
  const W = 132, R = W / 2, SC = 0.55;
  const px = S.me.x, pz = S.me.z;
  const mx = (x) => R + (x - px) * SC, mz = (z) => R + (z - pz) * SC;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(10,14,20,.74)'; ctx.fillRect(0, 0, W, W);
  const rd = S.mapRoad;
  if (rd) {
    const ax = mx(rd.x0), az = mz(rd.z0), bx = mx(rd.x1), bz = mz(rd.z1);
    ctx.fillStyle = 'rgba(150,160,175,.55)';
    ctx.fillRect(Math.min(ax, bx), Math.min(az, bz), Math.max(2, Math.abs(bx - ax)), Math.abs(bz - az));
  }
  // the tourist he is carrying
  if (S.mate) {
    ctx.fillStyle = '#9fe8ff';
    ctx.beginPath(); ctx.arc(mx(S.mate.x), mz(S.mate.z), 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // the destination, pinned to the rim when it is further than the map shows
  const t = S.target;
  if (t && t.pos) {
    let tx = mx(t.pos.x), tz = mz(t.pos.z);
    const dx = tx - R, dz = tz - R, d = Math.hypot(dx, dz);
    const edge = d > R - 12;
    if (edge) { tx = R + (dx / d) * (R - 12); tz = R + (dz / d) * (R - 12); }
    ctx.fillStyle = '#ffd479';
    ctx.beginPath(); ctx.arc(tx, tz, edge ? 3.6 : 5, 0, Math.PI * 2); ctx.fill();
    if (edge) { ctx.strokeStyle = 'rgba(255,212,121,.8)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(tx, tz, 8, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.save();
  ctx.translate(R, R); ctx.rotate(S.me.ang + Math.PI / 2);
  ctx.fillStyle = '#7fe3a0';
  ctx.beginPath(); ctx.moveTo(0, -6.5); ctx.lineTo(4.6, 5); ctx.lineTo(-4.6, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.stroke();
}

// ---------------------------------------------------------------- loop
function paintPrompt(n) {
  const btn = $('actBtn'), txt = $('actText');
  if (!n) { btn.classList.add('hide'); S.prompt = null; return; }
  S.prompt = n;
  if (S.ride) { txt.textContent = 'انزل'; btn.classList.remove('hide'); S.prompt = { kind: 'exit' }; return; }
  if (n.kind === 'ticket') txt.textContent = 'اشتري تذكرة · ٥٠';
  else if (n.kind === 'ride') txt.textContent = 'اركب ' + VEH[n.v.kind].label;
  else if (n.kind === 'lunch') txt.textContent = 'اتغدى مع العيلة';
  else if (n.kind === 'needTicket') txt.textContent = 'محتاج تذكرة';
  else if (n.kind === 'tourist') txt.textContent = 'كلّم ' + n.npc.name;
  btn.classList.remove('hide');
}

let fpsAcc = 0, fpsFrames = 0;
function loop(ts) {
  const dt = Math.min(0.05, (ts - S.lastT) / 1000 || 0.016);
  S.lastT = ts;
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 1) { window.__fps = Math.round(fpsFrames / fpsAcc); fpsAcc = 0; fpsFrames = 0; }
  if (S.screen === 'play') {
    if (S.ride) driveStep(dt); else movePlayer(dt);
    for (const n of S.npcs) if (!n.taken || n === S.mate || n.villager) npcStep(n, dt);
    updateCamera(dt);
    trafficStep(dt);
    lifeStep(dt);
    tourStep();
    if ((S.mapTick = (S.mapTick || 0) + 1) % 3 === 0) drawMap();
    paintTravel();
    if (S.world.followSun) S.world.followSun(S.me.x, S.me.z);
    const gz = GATE_Z + S.dist.origin.z;
    if (!S.village && S.phase === 0 && S.me.z > gz + 5) {
      S.phase = 1;
      objective('دوّر على سايح يعجبك', 'فيه ناس كتير جوه — قرّب من اللي تحبه ودوس كلّم');
    }
    if (S.phase === 1) paintPrompt(nearest());
    else if (S.phase === 0) paintPrompt(nearest());
    paintMoney();
  }
  if (S.world) S.world.render();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- boot
async function boot() {
  S.world = new World3D($('gl'));
  S.peopleReady = S.world.loadPeople(PEOPLE).catch((e) => { (window.__errors = window.__errors || []).push('people: ' + e.message); });
  window.addEventListener('resize', () => { S.world.resize(); applyView(); });
  window.addEventListener('orientationchange', () => setTimeout(applyView, 250));
  bindInput();
  if (S.nick) $('nameInput').value = S.nick;

  $('btnStart').addEventListener('click', async () => {
    S.nick = ($('nameInput').value || '').trim().slice(0, 14) || 'مصري';
    save();
    SFX.init(); SFX.resume();
    await S.peopleReady;
    startGame();
  });
  $('talkOk').addEventListener('click', recruit);
  $('talkNo').addEventListener('click', () => { show(null); });
  $('quitBtn').addEventListener('click', () => { show('screenHome'); });
  $('btnAgain').addEventListener('click', () => { location.reload(); });

  Recite.init();
  document.addEventListener('touchstart', () => { SFX.init(); SFX.resume(); Recite.start(); }, { once: true });
  document.addEventListener('click', () => { SFX.init(); SFX.resume(); Recite.start(); }, { once: true });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  applyView();
  show('loading');
  show('screenHome');
  window.__ready = true;
  window.__S = S;
  requestAnimationFrame(loop);
  // screenshot hooks: ?play=1 opens the game straight away, ?x/?z place the player,
  // ?yaw turns the camera. They exist so a real browser can be checked without taps.
  const q = new URLSearchParams(location.search);
  if (q.get('debug')) window.__dbg = true;
  if (q.get('gov')) S.startGov = q.get('gov') === 'village' ? VILLAGE : govByKey(q.get('gov'));
  if (q.get('play')) {
    await S.peopleReady;
    try { startGame(); } catch (err) { errBox('start: ' + (err && err.stack || err)); }
    if (q.get('lunch')) { try { startLunch(); } catch (err) { errBox('lunch: ' + (err && err.stack || err)); } }
    if (q.get('x')) S.me.x = Number(q.get('x'));
    if (q.get('z')) S.me.z = Number(q.get('z'));
    if (q.get('yaw')) { S.cam.yaw = Number(q.get('yaw')); S.cam.yawT = S.cam.yaw; }
    if (q.get('pitch')) S.cam.pitch = Number(q.get('pitch'));
    S.world.camera.position.set(S.me.x - Math.cos(S.cam.yaw) * 6, 3.4, S.me.z - Math.sin(S.cam.yaw) * 6);
    if (q.get('ride') && S.vehicles && S.vehicles[0]) enterVehicle(S.vehicles[Number(q.get('ride')) || 0]);
    if (q.get('go')) { input.my = -1; }
    if (q.get('free')) {
      S.freeCam = { fx: Number(q.get('fx')), fy: Number(q.get('fy')), fz: Number(q.get('fz')),
                    tx: Number(q.get('tx')), ty: Number(q.get('ty')), tz: Number(q.get('tz')) };
    }
  }
}

function startGame() {
  const gv = S.startGov || govByKey('giza');
  ensureDistrict(gv);
  const o = S.dist.origin;
  if (gv.village) {
    S.me.x = o.x + 2; S.me.z = o.z + 286; S.me.ang = Math.PI;
    S.cam.yaw = -Math.PI / 2; S.cam.yawT = S.cam.yaw;
    S.world.camera.position.set(o.x + 2, 3.4, o.z + 292);
    objective('وصلت كفر الحصة', 'الصيدلية وبيت الحاج أنور على الشارع الرئيسي');
    show(null);
    banner('كفر الحصة · مركز نبروه', 2600, 'rgba(40,90,60,.94)');
    return;
  }
  S.me.x = o.x; S.me.z = o.z + GATE_Z - 30; S.me.ang = Math.PI / 2;
  S.cam.yaw = Math.PI / 2; S.cam.yawT = S.cam.yaw;
  S.cam.pitch = 0.25; S.cam.dist = 4.6;
  S.world.camera.position.set(o.x, 3.9, o.z + GATE_Z - 32);
  buildCrowd();
  spawnVehicles();
  spawnTraffic();
  startLife();
  initMap();
  S.phase = 0;
  S.tickets = 0;
  objective('قف عند شباك التذاكر', 'التذكرة بـ ٥٠ جنيه من الشباك جنب البوابة');
  paintMoney();
  show(null);
  banner('بوابة أهرامات الجيزة', 2600, 'rgba(20,40,60,.92)');
}

function errBox(msg) {
  let d = document.getElementById('errbox');
  if (!d) {
    d = document.createElement('div');
    d.id = 'errbox';
    d.style.cssText = 'position:fixed;left:0;bottom:0;z-index:999;background:#300;color:#f88;font:11px monospace;max-width:100%;white-space:pre-wrap;padding:4px;direction:ltr';
    document.body.appendChild(d);
  }
  d.textContent = String(msg).slice(0, 400);
}
window.addEventListener('error', (e) => { (window.__errors = window.__errors || []).push(String(e.message || e)); errBox(e.message || e); });
window.addEventListener('unhandledrejection', (e) => { (window.__errors = window.__errors || []).push('promise: ' + String(e.reason)); errBox('promise: ' + String(e.reason)); });

function startLunch() {
  S.quest = 'lunch';
  const t = S.tableAt;
  if (S.mate) { S.mate.x = t.x - 1.6; S.mate.z = t.z - 1.4; S.mate.pose = 'sit'; }
  S.me.x = t.x + 2.2; S.me.z = t.z + 1.6;
  const fam = [[-1.8, 0.6], [1.8, 0.6], [0, -2.0], [-2.2, -1.4]];
  fam.forEach(([dx, dz], i) => {
    const id = 'fam' + i;
    const ch = makePerson(id, { model: i % 2 ? 'crowd_spectator_old_woman_headscarf' : 'crowd_spectator_old_man_straw_hat' });
    if (!ch) return;
    const n = { id, name: 'عيلة الحاج أنور', ch, x: t.x + dx, z: t.z + dz, y: 0, ang: Math.atan2(-dz, -dx), vx: 0, vz: 0, pose: 'sit', mode: 'idle', taken: true, villager: true };
    S.npcs.push(n);
    S.family = S.family || [];
    S.family.push(n);
  });
  objective('الغدا في بيت الحاج أنور', 'طبلية كشري ومحشي وشاي — العيلة حواليك');
  banner('أهل كفر الحصة عازمينك على الغدا', 3200, 'rgba(40,90,60,.94)');
  SFX.click();
  setTimeout(() => {
    S.quest = 'lunch-done';
    objective('خلصت الغدا', 'شكراً يا حاج أنور — كمّل الرحلة');
    if (S.family) S.family.forEach((n) => { n.pose = 'wave'; });
  }, 9000);
}

// ---------------------------------------------------------------- vehicles
const VEH = {
  tuk: { label: 'توك توك', speed: 6, accel: 5, turn: 1.9, seat: 0.9 },
  hantour: { label: 'حنطور', speed: 2.4, accel: 2, turn: 1.1, seat: 1.2 },
  car: { label: 'عربية', speed: 15, accel: 8, turn: 1.5, seat: 1.1 },
};

// a vehicle is built as a list of parts and merged per material, so a whole tuk-tuk
// costs six draw calls instead of twenty
const VMAT = {};
function vmat(key, color, extra) {
  if (!VMAT[key]) VMAT[key] = new THREE.MeshLambertMaterial({ color, flatShading: true, ...(extra || {}) });
  return VMAT[key];
}

function buildRig(spec) {
  const groups = new Map();
  for (const part of spec) {
    const [geo, key, x, y, z, rx, ry, rz] = part;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x || 0, y || 0, z || 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
      new THREE.Vector3(1, 1, 1));
    const g = geo.clone();
    g.applyMatrix4(m);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(g);
  }
  const out = new THREE.Group();
  for (const [key, geos] of groups) {
    const merged = mergeGeometries(geos, false);
    out.add(new THREE.Mesh(merged, VMAT[key]));
  }
  return out;
}

function plateTexture(text) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 56;
  const g = c.getContext('2d');
  g.fillStyle = '#f3f0e2'; g.fillRect(0, 0, 128, 56);
  g.strokeStyle = '#1c2b4a'; g.lineWidth = 5; g.strokeRect(3, 3, 122, 50);
  g.fillStyle = '#1c2b4a'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 30);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeVehicle(kind) {
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const C = (r, h, seg) => new THREE.CylinderGeometry(r, r, h, seg || 12);
  const V = new THREE.Vector3(0, 1, 0);
  let rig;
  if (kind === 'tuk') {
    // Bajaj-style Egyptian tuk-tuk: one front wheel, two at the back, a canopy over a
    // bench, handlebars and a number plate on the tail
    vmat('tukBody', 0x1f7a4d);
    vmat('tukDark', 0x22252a);
    vmat('tukChrome', 0xb9c2c9);
    vmat('tukSeat', 0x5a2f1e);
    vmat('tukCloth', 0x16303c);
    vmat('tukGlass', 0x9fc6d8, { transparent: true, opacity: 0.45 });
    const plateMat = new THREE.MeshLambertMaterial({ map: plateTexture('٢٩٤٧'), transparent: false });
    rig = buildRig([
      [B(1.3, 0.5, 2.05), 'tukBody', 0, 0.62, 0],
      [B(0.08, 0.42, 1.6), 'tukBody', 0.63, 0.98, -0.3],
      [B(0.08, 0.42, 1.6), 'tukBody', -0.63, 0.98, -0.3],
      [B(0.06, 0.86, 0.06), 'tukChrome', 0.63, 1.48, 0.42],
      [B(0.06, 0.86, 0.06), 'tukChrome', -0.63, 1.48, 0.42],
      [B(1.24, 0.06, 0.34), 'tukDark', 0, 0.42, -1.0],
      [B(1.46, 0.16, 2.02), 'tukBody', 0, 1.96, -0.2],
      [B(1.38, 0.3, 1.92), 'tukCloth', 0, 1.8, -0.22],
      [B(0.92, 0.72, 0.62), 'tukBody', 0, 0.98, 1.16],
      [B(0.52, 0.4, 0.5), 'tukBody', 0, 0.72, 1.46],
      [B(0.94, 0.72, 0.06), 'tukGlass', 0, 1.62, 1.3],
      [C(0.032, 0.64, 8), 'tukChrome', 0, 1.5, 1.22, 0, 0, Math.PI / 2],
      [C(0.032, 0.3, 8), 'tukChrome', 0, 1.44, 1.24, Math.PI / 2, 0, 0],
      [C(0.1, 0.12, 10), 'tukChrome', 0, 1.02, 1.56, Math.PI / 2, 0, 0],
      [B(1.16, 0.12, 0.62), 'tukSeat', 0, 1.04, -0.62],
      [B(1.16, 0.32, 0.1), 'tukSeat', 0, 1.22, -0.96],
      [B(0.36, 0.1, 0.74), 'tukBody', 0, 0.62, 1.08],
      [C(0.28, 0.14, 12), 'tukDark', 0, 0.29, 1.08, 0, 0, Math.PI / 2],
      [C(0.3, 0.16, 12), 'tukDark', 0.62, 0.3, -0.78, 0, 0, Math.PI / 2],
      [C(0.3, 0.16, 12), 'tukDark', -0.62, 0.3, -0.78, 0, 0, Math.PI / 2],
      [B(0.06, 0.06, 1.5), 'tukChrome', 0.66, 1.02, -0.25],
      [B(0.06, 0.06, 1.5), 'tukChrome', -0.66, 1.02, -0.25],
      [B(0.3, 0.14, 0.05), 'tukBody', 0.42, 0.9, -1.04],
      [B(0.3, 0.14, 0.05), 'tukBody', -0.42, 0.9, -1.04],
    ]);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.17), plateMat);
    plate.position.set(0, 0.62, -1.04);
    plate.rotation.y = Math.PI;
    rig.add(plate);
  } else if (kind === 'hantour') {
    vmat('hanBody', 0x7a4f2a);
    vmat('hanDark', 0x2b2b30);
    vmat('hanHorse', 0x6b4a2f);
    rig = buildRig([
      [B(1.8, 1.0, 2.4), 'hanBody', 0, 1.0, -0.4],
      [B(2.0, 0.12, 2.6), 'hanDark', 0, 1.62, -0.4],
      [C(0.55, 0.12, 14), 'hanDark', -1.0, 0.55, -0.4, 0, 0, Math.PI / 2],
      [C(0.55, 0.12, 14), 'hanDark', 1.0, 0.55, -0.4, 0, 0, Math.PI / 2],
      [B(0.7, 1.0, 1.8), 'hanHorse', 0, 1.1, 2.1],
      [B(0.5, 0.5, 0.8), 'hanHorse', 0, 1.8, 2.9],
      [B(0.16, 1.0, 0.16), 'hanHorse', -0.28, 0.5, 1.5],
      [B(0.16, 1.0, 0.16), 'hanHorse', 0.28, 0.5, 1.5],
      [B(0.16, 1.0, 0.16), 'hanHorse', -0.28, 0.5, 2.7],
      [B(0.16, 1.0, 0.16), 'hanHorse', 0.28, 0.5, 2.7],
    ]);
  } else {
    vmat('carBody', 0xc9c2b4);
    vmat('carDark', 0x2b2b30);
    vmat('carGlass', 0x9fb6c4);
    rig = buildRig([
      [B(2.0, 0.8, 4.4), 'carBody', 0, 0.62, 0],
      [B(1.8, 0.62, 2.2), 'carGlass', 0, 1.3, -0.1],
      [C(0.36, 0.24, 12), 'carDark', -0.95, 0.36, -1.4, 0, 0, Math.PI / 2],
      [C(0.36, 0.24, 12), 'carDark', 0.95, 0.36, -1.4, 0, 0, Math.PI / 2],
      [C(0.36, 0.24, 12), 'carDark', -0.95, 0.36, 1.4, 0, 0, Math.PI / 2],
      [C(0.36, 0.24, 12), 'carDark', 0.95, 0.36, 1.4, 0, 0, Math.PI / 2],
    ]);
  }
  S.world.scene.add(rig);
  return rig;
}

function spawnVehicles() {
  const o = S.dist.origin;
  const spots = [['tuk', -4.6, GATE_Z - 21], ['car', 5.6, GATE_Z - 22], ['hantour', -13, GATE_Z - 19]];
  S.vehicles = spots.map(([kind, lx, lz], i) => {
    const g = makeVehicle(kind);
    const v = { kind, group: g, x: o.x + lx, z: o.z + lz, ang: Math.PI / 2, speed: 0, occupied: false };
    g.position.set(v.x, S.world.groundY(v.x, v.z, 0), v.z);
    g.rotation.y = -v.ang + Math.PI / 2;
    block(lx, lz, 2.6, 4.6);
    return v;
  });
}

// ---------------------------------------------------------------- traffic
// A tuk-tuk and a car running the road on their own, so the street is never empty.
function spawnTraffic() {
  const o = S.dist.origin;
  const lane = [-5.6, 5.6];
  const defs = [
    { kind: 'tuk', lane: 0, dir: 1, z: 0.15, speed: 5.5 },
    { kind: 'car', lane: 1, dir: -1, z: 0.62, speed: 9.5 },
  ];
  if (!LITE) defs.push({ kind: 'tuk', lane: 1, dir: -1, z: 0.85, speed: 4.8 });
  S.traffic = defs.map((d) => {
    const g = makeVehicle(d.kind);
    const v = { kind: d.kind, group: g, x: o.x + lane[d.lane], z: o.z - 4 + d.z * 190, dir: d.dir, speed: d.speed, ang: d.dir > 0 ? Math.PI / 2 : -Math.PI / 2 };
    g.rotation.y = -v.ang + Math.PI / 2;
    return v;
  });
}

function trafficStep(dt) {
  const o = S.dist.origin;
  const z0 = o.z - 6, z1 = o.z + 186;
  for (const v of S.traffic || []) {
    v.z += v.dir * v.speed * dt;
    if (v.z > z1) v.z = z0;
    if (v.z < z0) v.z = z1;
    v.group.position.set(v.x, S.world.groundY(v.x, v.z, 0.1), v.z);
    v.group.rotation.y = -v.ang + Math.PI / 2;
  }
}

function enterVehicle(v) {
  S.ride = v;
  v.occupied = true;
  S.me.x = v.x; S.me.z = v.z;
  if (S.mate) { S.mate.x = v.x; S.mate.z = v.z; }
  objective(S.target ? 'روح على ' + S.target.name : 'اتمشى بالمركبة', VEH[v.kind].label);
  banner('ركبت ' + VEH[v.kind].label, 1500, 'rgba(30,90,120,.92)');
}

function exitVehicle() {
  const v = S.ride;
  if (!v) return;
  v.occupied = false;
  S.me.x = v.x + 2.4; S.me.z = v.z;
  S.ride = null;
}

function driveStep(dt) {
  const v = S.ride;
  if (!v) return;
  const cfg = VEH[v.kind];
  const throttle = -input.my;
  v.speed += throttle * cfg.accel * dt;
  v.speed = clamp(v.speed, -cfg.speed * 0.3, cfg.speed);
  v.speed *= (1 - 1.2 * dt);
  if (Math.abs(v.speed) < 0.05) v.speed = 0;
  v.ang += input.mx * cfg.turn * dt * clamp(Math.abs(v.speed) / 6, 0.15, 1);
  const nx = v.x + Math.cos(v.ang) * v.speed * dt;
  const nz = v.z + Math.sin(v.ang) * v.speed * dt;
  if (!blocked(nx, nz)) { v.x = nx; v.z = nz; } else v.speed *= 0.3;
  v.group.position.set(v.x, S.world.groundY(v.x, v.z, 0), v.z);
  v.group.rotation.y = -v.ang + Math.PI / 2;
  S.me.x = v.x; S.me.z = v.z; S.me.ang = v.ang;
  // the tourist rides in the back and he drives, both seated in the vehicle
  const seatY = v.kind === 'hantour' ? 0.95 : 0.42;
  const back = v.kind === 'car' ? -0.95 : v.kind === 'hantour' ? -0.5 : -0.62;
  if (S.mate) {
    const m = S.mate;
    m.x = v.x + Math.cos(v.ang) * back;
    m.z = v.z + Math.sin(v.ang) * back;
    m.ang = v.ang; m.vx = 0; m.vz = 0; m.pose = 'sit'; m.y = seatY;
    animPerson(m.ch, m, dt);
  }
  if (S.meCh) {
    S.meCh.visible = true;
    const pd = { x: v.x + Math.cos(v.ang) * 0.3, z: v.z + Math.sin(v.ang) * 0.3, y: seatY, vx: 0, vz: 0, ang: v.ang, pose: 'sit' };
    animPerson(S.meCh, pd, dt);
  }
  travelStep(dt);
}

// ---------------------------------------------------------------- travel + streaming
// real road speeds, so the time on screen is the time the trip really takes
const SPEED_KMH = { tuk: 30, hantour: 10, car: 80, walk: 5 };

function fmtDur(hours) {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  if (h <= 0) return m + ' دقيقة';
  return h + ' ساعة' + (m ? ' و' + m + ' دقيقة' : '');
}

function travelInfo() {
  const t = S.target;
  if (!t) return null;
  const km = Math.max(0, Math.hypot(t.pos.x - S.me.x, t.pos.z - S.me.z) * 0.1);
  const kmh = SPEED_KMH[S.ride ? S.ride.kind : 'walk'];
  return { t, km, kmh, hours: km / kmh };
}

function paintTravel() {
  const btn = $('fastBtn');
  const info = travelInfo();
  if (!btn) return;
  const can = !!(info && S.ride && S.mate && info.km > 5);
  btn.classList.toggle('hide', !can);
  if (can) btn.textContent = 'سفر سريع · ' + fmtDur(info.hours);
}

function fastTravel() {
  const info = travelInfo();
  const v = S.ride;
  if (!info || !v) return;
  const { t, hours } = info;
  const fade = $('travelFade'), txt = $('travelText');
  if (txt) txt.textContent = 'مسافر ' + t.name + ' · ' + fmtDur(hours);
  if (fade) fade.classList.add('on');
  setTimeout(() => {
    S.me.x = t.pos.x; S.me.z = t.pos.z - 3;
    v.x = S.me.x; v.z = S.me.z;
    if (S.mate) { S.mate.x = S.me.x; S.mate.z = S.me.z; }
    travelStep(0.016);
  }, 550);
  setTimeout(() => { if (fade) fade.classList.remove('on'); }, 1500);
}

function travelStep(dt) {
  if (!S.target) return;
  const t = S.target;
  const d = Math.hypot(t.pos.x - S.me.x, t.pos.z - S.me.z);
  const km = Math.max(0, d * 0.1);
  const kmh = SPEED_KMH[S.ride ? S.ride.kind : 'walk'];
  $('objSub').textContent = km > 0.4
    ? 'فاضل ' + km.toFixed(1) + ' كم · ' + VEH[S.ride ? S.ride.kind : 'tuk'].label + ' ' + kmh + ' كم/س · حوالي ' + fmtDur(km / kmh)
    : 'وصلت ' + t.name;
  if (d < 300 && S.distId !== t.key) {
    const prev = S.distId;
    ensureDistrict(t.place || t);
    spawnArrival(t);
    banner('وصلت ' + t.name, 2200, 'rgba(30,90,120,.92)');
    if (S.ride) { S.ride.x = S.me.x; S.ride.z = S.me.z; }
  }
}

function spawnArrival(gov) {
  const o = S.dist.origin;
  S.tourGov = gov;
  S.arrival = { gov, at: { x: o.x + 0, z: o.z - 100 } };
  const k = S.dist.KOSHARY;
  S.kosharyAt = { x: o.x + (k.x1 + k.x2) / 2, z: o.z + (k.z1 + k.z2) / 2 };
  // the landmark plaza is a fixed plot in every district, except where the site puts its
  // own destination: in المقطم that is the gate of الجامعة الحديثة
  S.landmarkAt = S.dropGate || { x: o.x + 86, z: o.z + 86 };
  // he is already on the last leg: the drop-off, not another koshary stop
  if (S.mate && S.tourStage === 'drop') {
    S.target = { name: 'الجامعة الحديثة', pos: S.landmarkAt, key: gov.key, kind: 'drop' };
    objective('نزّل السايح عند الجامعة الحديثة', 'البوابة قدّامك في المقطم');
    return;
  }
  if (S.mate) {
    S.ateKoshary = false;
    S.tourStage = 'food';
    S.target = { name: 'كشري أبو طارق', pos: S.kosharyAt, key: gov.key, kind: 'food' };
    objective('ودّيه ياكل كشري أبو طارق', 'المحل جوّه ' + gov.name + ' — علّم عليه في الخريطة');
  } else {
    objective('لفّه على ' + gov.name, 'خده على ' + (gov.landmark ? gov.landmark.name : 'أشهر مكان') + ' وبعدها كشري');
  }
}

// the tour itself, in the order he described it: koshary with the tourist, the landmark
// of the governorate he asked for, then the real drop-off — المقطم, at الجامعة الحديثة
function eatKoshary() {
  S.ateKoshary = true;
  S.tourStage = 'landmark';
  S.coins = Math.max(0, S.coins - 60);
  paintMoney();
  banner('كشري أبو طارق · ' + (S.mate ? S.mate.name + ' مبسوط' : 'أكلت'), 2600, 'rgba(160,90,30,.94)');
  const lm = S.tourGov && S.tourGov.landmark ? S.tourGov.landmark.name : 'أشهر مكان';
  S.target = { name: lm, pos: S.landmarkAt, key: S.distId, kind: 'tour' };
  objective('خده على ' + lm, 'بعد الكشري ناقص اللفّة');
}

// the last leg: he asked to be let out at الجامعة الحديثة in المقطم, so that is where the
// tour ends, whatever governorate he came from. The distance is the real one.
function goDropOff() {
  S.tourStage = 'drop';
  const gate = { x: MOKATTAM.pos.x + 86, z: MOKATTAM.pos.z + 75 };
  S.target = { name: 'الجامعة الحديثة · المقطم', pos: gate, key: MOKATTAM.key, kind: 'drop', place: MOKATTAM };
  const km = Math.hypot(gate.x - S.me.x, gate.z - S.me.z) * 0.1;
  objective('ودّي ' + (S.mate ? S.mate.name : 'السايح') + ' المقطم',
    km > 5 ? 'الجامعة الحديثة بعيدة ' + km.toFixed(0) + ' كم — فيه سفر سريع تحت' : 'نزّله عند بوابة الجامعة الحديثة');
  banner('آخر مشوار · الجامعة الحديثة في المقطم', 2800, 'rgba(30,80,140,.94)');
}

function finishTour() {
  const n = S.mate;
  if (!n) return;
  S.coins += 150;
  paintMoney();
  banner('نزّلته الجامعة الحديثة · ' + n.name + ' دفعلك ١٥٠ جنيه', 3000, 'rgba(30,110,70,.94)');
  objective('اللفّة خلصت', 'سايح تاني مستنيك عند بوابة الجامعة');
  n.taken = false;
  S.mate = null;
  S.target = null;
  S.ateKoshary = false;
  S.tourStage = null;
}

function tourStep() {
  if (!S.mate) return;
  const dK = S.kosharyAt ? Math.hypot(S.kosharyAt.x - S.me.x, S.kosharyAt.z - S.me.z) : 1e9;
  const dL = S.landmarkAt ? Math.hypot(S.landmarkAt.x - S.me.x, S.landmarkAt.z - S.me.z) : 1e9;
  if (S.tourStage === 'food' || (!S.tourStage && !S.ateKoshary)) {
    if (dK < 9) eatKoshary();
  } else if (S.tourStage === 'landmark' || (S.ateKoshary && !S.tourStage)) {
    if (dL < 16) goDropOff();
  } else if (S.tourStage === 'drop') {
    // only counts once he is really in المقطم, at the gate, not at some plaza elsewhere
    if (S.distId === MOKATTAM.key && dL < 16) finishTour();
  }
}


function spawnVillagers() {
  const o = S.dist.origin;
  const looks = ['crowd_spectator_old_woman_headscarf', 'crowd_spectator_old_man_straw_hat', 'crowd_spectator_man_gray_jacket', 'co_driver_lucia', 'crowd_spectator_man_white_tshirt_beard', 'crowd_spectator_woman_green_polo'];
  const spots = [[-8, 120], [7, 132], [-6, 150], [8, 168], [-9, 186], [6, 204], [-7, 222], [9, 236], [-3, 250], [4, 268], [11, 272], [15, 273], [21, 272], [-19, 264]];
  spots.forEach(([lx, lz], i) => {
    const id = 'v' + i;
    const ch = makePerson(id, { model: looks[i % looks.length] });
    if (!ch) return;
    const n = {
      id, name: 'قروي', country: '', sex: 'm', ch, mode: i % 3 === 0 ? 'walk' : 'idle', pose: '',
      x: o.x + lx, z: o.z + lz, y: 0, ang: (lz > 262 ? Math.PI * 0.9 : Math.random() * 6.28), vx: 0, vz: 0,
      homeX: o.x + lx, homeZ: o.z + lz, wander: 0.5, t: Math.random() * 6, inside: true, taken: true, villager: true,
    };
    S.npcs.push(n);
  });
}

// ---------------------------------------------------------------- كفر الحصة
// His village: a Delta main street with the mosque, the market row, the council, the
// post office, the school, the clinic and the water tower; brick houses with water
// tanks and rebar; fields, a canal and a bridge around it. The pharmacy of Dr Emad and
// بيت الحاج أنور stand next to each other on that street, and the family feeds you.
const V_MAIN = 14;

function brickHouse(g, cx, cz, w, d, floors, opts = {}) {
  const h = floors * 3.1;
  const mat = new THREE.MeshLambertMaterial({ color: opts.color || 0xb5643f, flatShading: true });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  b.position.set(cx, h / 2, cz);
  g.add(b);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.3, d + 0.5), new THREE.MeshLambertMaterial({ color: 0x8a7157, flatShading: true }));
  roof.position.set(cx, h + 0.15, cz);
  g.add(roof);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 8), new THREE.MeshLambertMaterial({ color: 0xd8d4c4 }));
  tank.position.set(cx + w * 0.25, h + 1.0, cz - d * 0.2);
  g.add(tank);
  if (opts.rebar) {
    for (let i = 0; i < 5; i++) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.08), new THREE.MeshLambertMaterial({ color: 0x6b5b4a }));
      r.position.set(cx - w / 2 + 0.7 + i * (w - 1.4) / 4, h + 0.9, cz + d / 2 - 0.4);
      g.add(r);
    }
  }
  if (opts.dishes !== false) {
    for (let i = 0; i < 2; i++) {
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 10), new THREE.MeshLambertMaterial({ color: 0xcfd3d6 }));
      dish.position.set(cx - w * 0.3 + i * 1.6, h + 1.6, cz + d * 0.25);
      dish.rotation.x = -0.7;
      g.add(dish);
    }
  }
  block(cx, cz, w, d);
  return b;
}

function buildVillageSite() {
  const g = S.distGroup;
  const o = S.dist.origin;
  const sandMat = new THREE.MeshLambertMaterial({ color: 0xc2b189 });
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x6e6b64 });

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(560, 560), sandMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0.01, 150);
  g.add(ground);
  S.world.addGround(ground);

  // main street running north out of the village
  const street = new THREE.Mesh(new THREE.PlaneGeometry(V_MAIN, 380), asphalt);
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, 0.14, 180);
  g.add(street);
  S.world.addGround(street);

  // fields: green and brown plots on both sides, with low earth bunds
  const fieldCols = [0x6f8f45, 0x7fa04d, 0x8a7a4a, 0x6a7f42, 0x9a8a55];
  for (let i = 0; i < 10; i++) {
    const fx = (i % 2 ? 1 : -1) * (60 + (i % 3) * 34);
    const fz = 60 + i * 26;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(46, 22), new THREE.MeshLambertMaterial({ color: fieldCols[i % fieldCols.length] }));
    f.rotation.x = -Math.PI / 2;
    f.position.set(fx, 0.1, fz);
    g.add(f);
  }
  // canal + bridge
  const canal = new THREE.Mesh(new THREE.PlaneGeometry(500, 9), new THREE.MeshLambertMaterial({ color: 0x3f6f7f }));
  canal.rotation.x = -Math.PI / 2;
  canal.position.set(0, 0.2, 205);
  g.add(canal);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(V_MAIN + 4, 0.5, 12), new THREE.MeshLambertMaterial({ color: 0x9a8f78 }));
  bridge.position.set(0, 0.34, 205);
  g.add(bridge);
  S.world.addGround(bridge);

  // palms along the street and the canal
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b5136, flatShading: true });
  const frondMat = new THREE.MeshLambertMaterial({ color: 0x5c7a45, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const px = (i % 2 ? 1 : -1) * (11 + (i % 3) * 2.5);
    const pz = 96 + i * 15;
    if (pz > 232 && px > 0) continue;   // keep the بيت الحاج أنور plot clear
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 5.2, 6), trunkMat);
    trunk.position.set(px, 2.6, pz);
    g.add(trunk);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const fr = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.6, 5), frondMat);
      fr.position.set(px + Math.cos(a) * 1.1, 5.1, pz + Math.sin(a) * 1.1);
      fr.rotation.z = Math.cos(a) * 0.9;
      fr.rotation.x = Math.sin(a) * 0.9;
      g.add(fr);
    }
  }

  // mosque: hall, dome, minaret, and the village's call sign
  const mosque = new THREE.Group();
  mosque.position.set(-22, 0, 128);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(18, 8, 14), new THREE.MeshLambertMaterial({ color: 0xd8cbb0, flatShading: true }));
  hall.position.y = 4; mosque.add(hall);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8fae94 }));
  dome.position.y = 8; mosque.add(dome);
  const minaret = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 17, 8), new THREE.MeshLambertMaterial({ color: 0xd8cbb0 }));
  minaret.position.set(-7, 8.5, -5); mosque.add(minaret);
  const mtop = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3, 8), new THREE.MeshLambertMaterial({ color: 0x8fae94 }));
  mtop.position.set(-7, 18.5, -5); mosque.add(mtop);
  const msign = signPlane('جامع كفر الحصة', 9, 1.8, '#1d6b4f', '#f7f1d8');
  msign.position.set(0, 5.4, 7.2);
  msign.rotation.y = 0;
  mosque.add(msign);
  g.add(mosque);
  block(-22, 128, 18, 14);

  // market row: four shops with awnings on the east side
  const shops = [['بقالة عم سيد', '#e0b23c'], ['جزارة الحاج رمضان', '#c0392b'], ['فرن كفر الحصة', '#d4691f'], ['حلاق الأسطى مجدي', '#1d4f8f']];
  shops.forEach(([name, col], i) => {
    const sz = 112 + i * 12;
    brickHouse(g, 26, sz, 12, 10, 2, { color: 0xc07348 });
    const aw = new THREE.Mesh(new THREE.BoxGeometry(9, 0.14, 2.6), new THREE.MeshLambertMaterial({ color: col }));
    aw.position.set(21, 3.0, sz);
    aw.rotation.z = 0.12;
    g.add(aw);
    const sgn = signPlane(name, 7.5, 1.3, col, '#fff8e7');
    sgn.position.set(20.6, 3.9, sz);
    sgn.rotation.y = -Math.PI / 2;
    g.add(sgn);
  });

  // the service buildings across the street
  const civic = (cz, name, col) => {
    brickHouse(g, -30, cz, 16, 12, 2, { color: 0xcfc6b2, dishes: false });
    const sgn = signPlane(name, 11, 1.6, col, '#ffffff');
    sgn.position.set(-22.2, 4.2, cz);
    sgn.rotation.y = Math.PI / 2;
    g.add(sgn);
  };
  civic(96, 'مجلس قروي كفر الحصة', '#1d4f8f');
  civic(180, 'مكتب بريد كفر الحصة', '#2e7d5b');
  civic(212, 'مدرسة كفر الحصة الابتدائية', '#8a4b8a');
  civic(244, 'الوحدة الصحية', '#c0392b');

  // water tower on legs
  const tower = new THREE.Group();
  tower.position.set(34, 0, 176);
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 12, 0.4), new THREE.MeshLambertMaterial({ color: 0xb8b0a0 }));
    leg.position.set(dx, 6, dz);
    tower.add(leg);
  }
  const tankBig = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 4, 12), new THREE.MeshLambertMaterial({ color: 0xd8d4c4 }));
  tankBig.position.y = 14;
  tower.add(tankBig);
  g.add(tower);
  block(34, 176, 4.4, 4.4);

  // ---- the street he asked for: صيدلية دكتور عماد and بيت الحاج أنور side by side
  const PH_Z = 258;                      // north of the spawn, both fronts facing the player
  const pharm = new THREE.Group();
  pharm.position.set(-15, 0, PH_Z);
  const phBody = new THREE.Mesh(new THREE.BoxGeometry(13, 7.5, 12), new THREE.MeshLambertMaterial({ color: 0xe2ddcf, flatShading: true }));
  phBody.position.y = 3.75; pharm.add(phBody);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 3.2), new THREE.MeshLambertMaterial({ color: 0x9fc6dd, transparent: true, opacity: 0.62 }));
  glass.position.set(0, 1.9, 6.05); pharm.add(glass);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.3, 0.3), new THREE.MeshLambertMaterial({ color: 0x9aa3a8 }));
  frame.position.set(0, 3.6, 6.05); pharm.add(frame);
  // shelves behind the glass
  for (let i = 0; i < 3; i++) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.16, 0.7), new THREE.MeshLambertMaterial({ color: 0xcfc6b2 }));
    shelf.position.set(0, 1.1 + i * 0.9, 4.6);
    pharm.add(shelf);
    for (let k = 0; k < 9; k++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.35), new THREE.MeshLambertMaterial({ color: [0xffffff, 0x3fa86b, 0x4f7fe0, 0xe0574f][k % 4] }));
      box.position.set(-3.8 + k * 0.95, 1.3 + i * 0.9, 4.6);
      pharm.add(box);
    }
  }
  // green cross + the name board
  const crossCv = document.createElement('canvas');
  crossCv.width = crossCv.height = 128;
  const cx2 = crossCv.getContext('2d');
  cx2.fillStyle = '#ffffff'; cx2.fillRect(0, 0, 128, 128);
  cx2.fillStyle = '#0f9d58';
  cx2.fillRect(50, 16, 28, 96); cx2.fillRect(16, 50, 96, 28);
  const crossTex = new THREE.CanvasTexture(crossCv);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: crossTex, transparent: true }));
  cross.position.set(0, 5.5, 6.1);
  pharm.add(cross);
  const phSign = signPlane('صيدلية دكتور عماد', 11, 1.7, '#0f9d58', '#ffffff');
  phSign.position.set(0, 7.0, 6.1);
  phSign.rotation.y = 0;
  pharm.add(phSign);
  g.add(pharm);
  block(-15, PH_Z, 13, 12);
  S.pharmacyAt = { x: o.x - 15, z: o.z + PH_Z + 6 };

  // بيت الحاج أنور: about 360 m², three floors set back behind a courtyard and a wide gate
  const HOUSE_X = 18, HOUSE_W = 19, HOUSE_D = 14, PLOT_FRONT = 6;
  const house = new THREE.Group();
  house.position.set(HOUSE_X, 0, PH_Z);
  const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(HOUSE_W, 9.6, HOUSE_D), new THREE.MeshLambertMaterial({ color: 0xb5643f, flatShading: true }));
  mainBlock.position.set(0, 4.8, -15);
  house.add(mainBlock);
  const hroof = new THREE.Mesh(new THREE.BoxGeometry(HOUSE_W + 0.6, 0.3, HOUSE_D + 0.6), new THREE.MeshLambertMaterial({ color: 0x8a7157 }));
  hroof.position.set(0, 9.75, -15);
  house.add(hroof);
  // rebar sticking out of the roof, water tank, satellite dishes
  for (let i = 0; i < 6; i++) {
    const rb = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.4, 0.09), new THREE.MeshLambertMaterial({ color: 0x6b5b4a }));
    rb.position.set(-HOUSE_W / 2 + 1 + i * (HOUSE_W - 2) / 5, 10.6, -9);
    house.add(rb);
  }
  const htank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 8), new THREE.MeshLambertMaterial({ color: 0xd8d4c4 }));
  htank.position.set(4, 10.6, -19);
  house.add(htank);
  for (const [dx, dz] of [[-6, -20], [-2.5, -20]]) {
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), new THREE.MeshLambertMaterial({ color: 0xdcd8cc }));
    dish.position.set(dx, 10.2, dz);
    dish.rotation.x = -1.1;
    house.add(dish);
  }
  // courtyard wall with a wide metal gate, on the street line
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xc07348 });
  const wallL = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.8, 0.35), wallMat);
  wallL.position.set(-7.05, 1.4, PLOT_FRONT); house.add(wallL);
  const wallR = new THREE.Mesh(new THREE.BoxGeometry(8.9, 2.8, 0.35), wallMat);
  wallR.position.set(5.05, 1.4, PLOT_FRONT); house.add(wallR);
  const gateMat = new THREE.MeshLambertMaterial({ color: 0x2f5f4a });
  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 0.16), gateMat);
    leaf.position.set(-2 + side * 1.35, 1.3, PLOT_FRONT - 0.45);
    leaf.rotation.y = side * 1.45;
    house.add(leaf);
  }
  const gateBar = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.18, 0.3), new THREE.MeshLambertMaterial({ color: 0x24483a }));
  gateBar.position.set(-2, 3.0, PLOT_FRONT); house.add(gateBar);
  const plate = signPlane('بيت الحاج أنور', 6.4, 1.2, '#2a2118', '#ffd479');
  plate.position.set(4.6, 1.9, PLOT_FRONT + 0.25);
  plate.rotation.y = 0;
  house.add(plate);
  g.add(house);
  block(HOUSE_X, PH_Z - 15, HOUSE_W, HOUSE_D);
  block(HOUSE_X - 7.05, PH_Z + PLOT_FRONT, 4.9, 0.6);
  block(HOUSE_X + 5.05, PH_Z + PLOT_FRONT, 8.9, 0.6);
  S.houseAt = { x: o.x + HOUSE_X - 2, z: o.z + PH_Z + PLOT_FRONT + 1 };

  // طبلية in the courtyard with the lunch laid out
  const table = new THREE.Group();
  table.position.set(HOUSE_X + 1.5, 0, PH_Z - 1);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 16), new THREE.MeshLambertMaterial({ color: 0x8a6a44 }));
  top.position.y = 0.5; table.add(top);
  const legT = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.45, 12), new THREE.MeshLambertMaterial({ color: 0x6b5136 }));
  legT.position.y = 0.24; table.add(legT);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const plate2 = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 10), new THREE.MeshLambertMaterial({ color: 0xf2efe6 }));
    plate2.position.set(Math.cos(a) * 0.85, 0.58, Math.sin(a) * 0.85);
    table.add(plate2);
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshLambertMaterial({ color: [0xd8a13c, 0x9a6a3a, 0xc0703a, 0xd8c070, 0x8a5a2a][i] }));
    food.position.set(Math.cos(a) * 0.85, 0.68, Math.sin(a) * 0.85);
    table.add(food);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    const tea = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.18, 8), new THREE.MeshLambertMaterial({ color: 0xc98a3a }));
    tea.position.set(Math.cos(a) * 1.15, 0.66, Math.sin(a) * 1.15);
    table.add(tea);
  }
  g.add(table);
  S.tableAt = { x: o.x + HOUSE_X + 1.5, z: o.z + PH_Z - 1 };

  // a tractor, tuk-tuks and livestock on the street
  const tractor = new THREE.Group();
  tractor.position.set(-9, 0, 236);
  const tb = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 3.4), new THREE.MeshLambertMaterial({ color: 0x2f6f9f }));
  tb.position.y = 1.1; tractor.add(tb);
  for (const [dx, dz, r] of [[-1.2, -1.1, 0.8], [1.2, -1.1, 0.8], [0, 1.3, 1.4]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.35, 12), new THREE.MeshLambertMaterial({ color: 0x1c1c1f }));
    w.position.set(dx, r, dz); w.rotation.z = Math.PI / 2; tractor.add(w);
  }
  g.add(tractor);
  block(-9, 236, 3, 4);

  const beast = (bx, bz, col) => {
    const b = new THREE.Group();
    b.position.set(bx, 0, bz);
    const body2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 2.0), new THREE.MeshLambertMaterial({ color: col, flatShading: true }));
    body2.position.y = 1.1; b.add(body2);
    const head2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.8), new THREE.MeshLambertMaterial({ color: col, flatShading: true }));
    head2.position.set(0, 1.5, 1.2); b.add(head2);
    for (const dz of [-0.7, 0.7]) for (const dx of [-0.35, 0.35]) {
      const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.9, 0.18), new THREE.MeshLambertMaterial({ color: col }));
      leg2.position.set(dx, 0.45, dz); b.add(leg2);
    }
    g.add(b);
  };
  beast(-34, 210, 0x5a5a52);
  beast(-38, 216, 0x8a7a5a);
  beast(40, 232, 0x6b5a44);

  S.village = true;
  spawnVillagers();
  objective('وصلت كفر الحصة', 'الصيدلية وبيت الحاج أنور على الشارع الرئيسي');
}


// perf probe: ?perf=1 measures 240 frames and writes the numbers into the page
const _pq = new URLSearchParams(location.search);
if (_pq.get('vw')) { window.VIEW_W = Number(_pq.get('vw')); window.VIEW_H = Number(_pq.get('vh') || 915); if (window.__w3d) window.__w3d.resize(); }
if (_pq.get('perf')) {
  const samples = [];
  let last = 0;
  const probe = (t) => {
    if (last) samples.push(t - last);
    last = t;
    if (samples.length < 240) { requestAnimationFrame(probe); return; }
    const s = samples.slice(40).sort((a, b) => a - b);
    const avg = s.reduce((a, b) => a + b, 0) / s.length;
    const p95 = s[Math.floor(s.length * 0.95)];
    const info = window.__w3d && window.__w3d.renderer ? window.__w3d.renderer.info.render : { triangles: 0, calls: 0 };
    const d = document.createElement('div');
    d.id = 'perfout';
    d.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;background:#000;color:#0f0;font:12px monospace;padding:4px';
    d.textContent = 'PERF n=' + s.length + ' avg=' + avg.toFixed(1) + ' p95=' + p95.toFixed(1)
      + ' tris=' + info.triangles + ' calls=' + info.calls + ' lite=' + (window.__lite ? 1 : 0)
      + ' dpr=' + window.devicePixelRatio + ' size=' + (window.__w3d ? window.__w3d.W + 'x' + window.__w3d.H : '?');
    document.body.appendChild(d);
  };
  requestAnimationFrame(probe);
}

// test hooks: ?debug=1 lets a run pick up a tourist and climb into a vehicle on demand
if (_pq.get('debug')) {
  window.__mate = () => {
    const n = S.npcs.find((x) => !x.taken && !x.villager);
    if (!n) return null;
    n.taken = true; S.mate = n; S.ateKoshary = false; S.tourStage = 'food';
    S.target = n.wanted.key === S.distId && S.kosharyAt
      ? { name: 'كشري أبو طارق', pos: S.kosharyAt, key: S.distId, kind: 'food' }
      : n.wanted;
    return n.name;
  };
  window.__ride = (i) => { enterVehicle(S.vehicles[Number(i) || 0]); return true; };
  // jump to the last leg: the drop-off at الجامعة الحديثة, and the district itself
  window.__drop = () => { if (!S.mate) return 'no mate'; goDropOff(); return S.target ? S.target.name : '?'; };
  window.__tp = (key) => {
    const g = key === 'mokattam' ? MOKATTAM : govByKey(key);
    ensureDistrict(g);
    S.me.x = S.dist.origin.x + 86; S.me.z = S.dist.origin.z + 20;
    if (S.ride) { S.ride.x = S.me.x; S.ride.z = S.me.z; }
    return g.key + ' · ' + S.dist.origin.x.toFixed(0) + ',' + S.dist.origin.z.toFixed(0);
  };
  // walks the real path a player takes: pick a tourist, talk, recruit
  window.__recruit = (key) => {
    const n = S.npcs.find((x) => !x.taken && !x.villager && (!key || (x.wanted && x.wanted.key === key)));
    if (!n) return null;
    S.talkNpc = n;
    recruit();
    return n.name + ' → ' + (S.target ? S.target.name : '?');
  };
}

// joystick harness: ?joy=1 drags the stick by itself and logs the input per frame,
// so the feel of the stick is measured instead of eyeballed
if (_pq.get('joy')) {
  setTimeout(() => {
    const zone = $('joyZone'), base = $('joyBase'), knob = $('joyKnob');
    const r = base.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const rows = [];
    const fire = (type, x, y) => zone.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: true }));
    fire('pointerdown', cx, cy);
    let f = 0;
    const step = () => {
      let t;
      if (f < 40) t = f / 40;
      else if (f < 60) t = 1;
      else if (f < 100) t = 1 - (f - 60) / 40;
      else t = 0;
      fire('pointermove', cx + t * 90, cy - t * 30);
      if (window.__step) window.__step(1 / 60);
      const kb = knob.style.left.replace(/[^0-9.-]/g, '');
      rows.push([f, +input.tx.toFixed(3), +input.ty.toFixed(3), +input.mx.toFixed(3), +input.my.toFixed(3),
        +(S.me.cur || 0).toFixed(2), +S.cam.yaw.toFixed(3), kb]);
      f++;
      if (f <= 104) setTimeout(step, 16);
      else {
        const d = document.createElement('div');
        d.id = 'joyout';
        d.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;background:#000;color:#0f0;font:11px monospace;padding:4px;white-space:pre';
        d.textContent = 'JOY f tx ty mx my speed yaw knob\n' + rows.filter((_, i) => i % 4 === 0 || i < 3).map((x) => x.join(' ')).join('\n');
        document.body.appendChild(d);
      }
    };
    setTimeout(step, 16);
  }, 2500);
}

// debug eye for grounding checks: ?feet=N puts a low camera 4 m from crowd member N
if (_pq.get('feet')) {
  setTimeout(() => {
    const n = S.npcs[Number(_pq.get('feet')) || 0];
    if (!n) return;
    const a = Math.PI * 0.25;
    S.freeCam = { fx: n.x - Math.cos(a) * 3.4, fy: 0.42, fz: n.z - Math.sin(a) * 3.4, tx: n.x, ty: 0.85, tz: n.z };
    S.feetTarget = n;
  }, 2500);
}

// fixed-step movement harness: ?sim=1 steps the simulation itself (no rAF, no display),
// so the curve is the same on any machine
if (_pq.get('sim')) {
  setTimeout(() => {
    const rows = [];
    const dt = 1 / 60;
    for (let i = 0; i < 180; i++) {
      const inp = i < 60 ? i / 60 : i < 120 ? 1 : Math.max(0, 1 - (i - 120) / 25);
      input.mx = 0; input.my = -inp;
      const x0 = S.me.x, z0 = S.me.z;
      movePlayer(dt);
      const u = S.meCh && S.meCh.userData ? S.meCh.userData : {};
      const act = u.acts && u.cur ? u.acts[u.cur] : null;
      rows.push([i, +inp.toFixed(2), +(S.me.cur || 0).toFixed(2),
        +(Math.hypot(S.me.x - x0, S.me.z - z0) / dt).toFixed(2),
        u.cur || '-', act ? +act.getEffectiveTimeScale().toFixed(2) : 0]);
    }
    input.my = 0;
    const pick = rows.filter((r) => r[0] % 10 === 0 || r[0] === 59 || r[0] === 119 || r[0] === 179);
    const d = document.createElement('div'); d.id = 'simout';
    d.textContent = 'SIM ' + JSON.stringify(pick);
    document.body.appendChild(d);
  }, 2500);
}

boot();
