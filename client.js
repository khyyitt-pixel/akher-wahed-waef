// client.js — Egypt on foot: a tourist game, not a shooter.
import * as THREE from './three.module.min.js?v=mxz0gc5l';
import { World3D } from './render3d.js?v=mxz0gc5l';
import { GOVS, govByKey, districtSpec, CAIRO } from './gov.mjs?v=mxz0gc5l';
import { SFX } from './audio.js?v=mxz0gc5l';
import { Recite } from './recite.js?v=mxz0gc5l';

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
  coins: Number(localStorage.getItem('masr.coins') || 120),
  tickets: 0,
  world: null,
  dist: null,
  distId: '',
  specs: new Map(),
  blockers: [],
  me: { x: 0, z: 0, y: 0, ang: Math.PI, vx: 0, vz: 0, speed: 3.4 },
  cam: { yaw: Math.PI, pitch: 0.1, dist: 3.5 },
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
    localStorage.setItem('masr.coins', String(S.coins));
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
  if (gov.key === 'giza') buildGizaSite();
  else buildGenericGate(gov);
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

function buildGizaSite() {
  const g = S.distGroup;
  const sand = new THREE.MeshLambertMaterial({ color: 0xd8bd90 });
  const stone = new THREE.MeshLambertMaterial({ color: 0xd9c49a, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0xb59a70, flatShading: true });
  const metal = new THREE.MeshLambertMaterial({ color: 0x4a5058 });

  const apron = new THREE.Mesh(new THREE.PlaneGeometry(520, 460), sand);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.01, GATE_Z + 150);
  g.add(apron);

  const yard = new THREE.Mesh(new THREE.PlaneGeometry(200, 60), new THREE.MeshLambertMaterial({ color: 0xc9b48c }));
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(0, 0.03, GATE_Z + 24);
  g.add(yard);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(22, 150), new THREE.MeshLambertMaterial({ color: 0x6b6a68 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.06, GATE_Z - 78);
  g.add(road);
  const dash = [];
  for (let i = 0; i < 12; i++) dash.push({ x: 0, y: 0.03, z: GATE_Z - 14 - i * 12, sx: 0.5, sy: 1, sz: 4 });
  const dashes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xe8e2d0 }), dash.length);
  const dm = new THREE.Matrix4(), dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), dv = new THREE.Vector3(), ds = new THREE.Vector3();
  dash.forEach((d, i) => { dv.set(d.x, d.y, d.z); ds.set(d.sx, d.sz, 1); dm.compose(dv, dq, ds); dashes.setMatrixAt(i, dm); });
  g.add(dashes);

  // a stone walk from the gate to the pyramids, so the crowd has a path to stand on
  const path = new THREE.Mesh(new THREE.PlaneGeometry(9, 250), new THREE.MeshLambertMaterial({ color: 0xcbbd9c }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.07, GATE_Z + 118);
  g.add(path);

  // rocks and rubble across the sand
  const rocks = [];
  for (let i = 0; i < 90; i++) {
    const rx = (Math.random() - 0.5) * 300, rz = GATE_Z - 20 + Math.random() * 240;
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
    const sx = i % 2 ? 20 + i * 3 : -20 - i * 3, sz = GATE_Z - 24 - (i % 2) * 6;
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
  pyr(-58, 318, 64, 96, false);
  pyr(46, 342, 52, 78, true);
  pyr(124, 312, 26, 38, false);

  // sphinx: body + head, facing the gate
  const sph = new THREE.Group();
  sph.position.set(-24, 0, 246);
  const body = new THREE.Mesh(new THREE.BoxGeometry(22, 7, 9), stone); body.position.y = 3.5; sph.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8), stone); head.position.set(9, 8, 0); sph.add(head);
  const paws = new THREE.Mesh(new THREE.BoxGeometry(12, 2.4, 9.6), stone); paws.position.set(10, 1.2, 0); sph.add(paws);
  const nemes = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.2, 9.4), dark); nemes.position.set(9, 11.6, 0); sph.add(nemes);
  g.add(sph);
  block(-24, 246, 26, 12);

  // fence with the gate opening in the middle
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const x = side * (10 + i * 6.2);
      addBox(x, GATE_Z, 0.35, 0.35, 3.2, metal, g);
      if (i < 11) addBox(x + side * 3.1, GATE_Z, 6.2, 0.12, 0.14, metal, g, 2.4);
      addBox(x + side * 3.1, GATE_Z, 6.2, 0.10, 0.12, metal, g, 1.0);
    }
    block(side * 47, GATE_Z, 90, 1.2);
  }
  // gate arch
  const arch = new THREE.Group();
  addBox(-9.5, GATE_Z, 2.6, 2.6, 8.6, dark, arch);
  addBox(9.5, GATE_Z, 2.6, 2.6, 8.6, dark, arch);
  addBox(0, GATE_Z, 21.6, 3.0, 1.6, dark, arch, 8.6);
  const gateSign = signPlane('منطقة أهرامات الجيزة · Giza Pyramids', 17, 2.4, '#2a2118', '#ffd479');
  gateSign.position.set(0, 11.4, GATE_Z);
  arch.add(gateSign);
  g.add(arch);
  block(-9.5, GATE_Z, 3.2, 3.2); block(9.5, GATE_Z, 3.2, 3.2);

  // two ticket booths outside the gate
  const boothMat = new THREE.MeshLambertMaterial({ color: 0xd8cdb2 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x7fa8c0, transparent: true, opacity: 0.55 });
  S.booths = [];
  for (const bx of [-27, 27]) {
    const b = new THREE.Group();
    b.position.set(bx, 0, GATE_Z - 15);
    addBox(0, 0, 4.4, 3.4, 3.2, boothMat, b);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.5), glass);
    win.position.set(0, 2.0, 1.75);
    b.add(win);
    addBox(0, 0, 5.0, 4.0, 0.3, dark, b, 3.2);
    const s = signPlane('تذاكر · Tickets', 4.2, 1.1, '#1d4f8f', '#ffffff');
    s.position.set(0, 4.0, 1.9);
    b.add(s);
    g.add(b);
    block(bx, GATE_Z - 15, 5.0, 4.0);
    S.booths.push({ x: S.dist.origin.x + bx, z: S.dist.origin.z + GATE_Z - 15 });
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

// ---------------------------------------------------------------- people
function makePerson(id, opts = {}) {
  const key = opts.model || PEOPLE[Math.floor(Math.random() * PEOPLE.length)];
  let ch = S.world.makePerson(key, opts);
  if (!ch) ch = S.world.makeCivilian(opts);
  S.world.scene.add(ch);
  S.chars.set(id, ch);
  return ch;
}

function animPerson(ch, d, dt) {
  if (ch.userData && ch.userData.mixer) S.world.animPerson(ch, d, dt);
  else S.world.animCivilian(ch, d, dt);
}

function spawnTourist(i, inside, cluster) {
  const [name, country, sex] = NAMES[i % NAMES.length];
  const id = 't' + i;
  const ch = makePerson(id, { model: PEOPLE[i % PEOPLE.length], scale: 0.97 + Math.random() * 0.1 });
  const o = S.dist.origin;
  const z = o.z + (inside
    ? (cluster ? SITE_Z0 + 8 + cluster[1] + (Math.random() - 0.5) * 10 : SITE_Z0 + 10 + Math.random() * 52)
    : GATE_Z - 34 + Math.random() * 22);
  const x = o.x + (inside
    ? (cluster ? cluster[0] + (Math.random() - 0.5) * 11 : (Math.random() - 0.5) * 84)
    : (Math.random() - 0.5) * 84);
  const mode = inside ? (i % 5 === 0 ? 'photo' : i % 7 === 0 ? 'sit' : 'walk') : 'walk';
  const npc = {
    id, name, country, sex, ch, mode, pose: mode === 'photo' ? 'photo' : mode === 'sit' ? 'sit' : '',
    x, z, y: 0, ang: Math.random() * 6.28, vx: 0, vz: 0,
    state: 'ground', homeX: x, homeZ: z,
    wander: inside ? 1 : 0.55, t: Math.random() * 10, inside,
    wanted: GOVS[1 + Math.floor(Math.random() * (GOVS.length - 1))],
    taken: false,
  };
  S.npcs.push(npc);
  return npc;
}

const CLUSTERS = [
  [-34, 6], [6, 10], [34, 8], [-16, 22], [26, 26], [-46, 30], [48, 34], [0, 38], [-26, 44], [22, 46],
];

function buildCrowd() {
  for (const n of S.npcs) { S.world.scene.remove(n.ch); S.chars.delete(n.id); }
  S.npcs = [];
  for (let i = 0; i < 7; i++) spawnTourist(i, false, null);
  let i = 7;
  for (const c of CLUSTERS) {
    const n = 3 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) spawnTourist(i++, true, c);
  }
}

function npcStep(n, dt) {
  if (n.mode === 'photo') {
    n.pose = 'photo'; n.vx = 0; n.vz = 0;
    animPerson(n.ch, n, dt);
    return;
  }
  if (n.mode === 'sit') {
    n.pose = 'sit'; n.vx = 0; n.vz = 0;
    animPerson(n.ch, n, dt);
    return;
  }
  n.pose = '';
  n.t -= dt;
  if (n.t <= 0) {
    n.t = 4 + Math.random() * 6;
    n.tx = n.homeX + (Math.random() - 0.5) * (n.wander > 0.7 ? 64 : 26);
    n.tz = n.homeZ + (Math.random() - 0.5) * (n.wander > 0.7 ? 70 : 20);
  }
  let dx = 0, dz = 0;
  if (n.tx != null) { dx = n.tx - n.x; dz = n.tz - n.z; }
  const d = Math.hypot(dx, dz);
  const sp = n.taken ? 4.2 : 1.1;
  if (d > 0.8) {
    n.vx = (dx / d) * sp; n.vz = (dz / d) * sp;
    n.ang = Math.atan2(n.vz, n.vx);
  } else { n.vx = 0; n.vz = 0; }
  n.x += n.vx * dt; n.z += n.vz * dt;
  animPerson(n.ch, n, dt);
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
  const f = -input.my, r = input.mx;
  const a = S.cam.yaw;
  let wx = Math.cos(a) * f + Math.sin(a) * r;
  let wz = Math.sin(a) * f - Math.cos(a) * r;
  const len = Math.hypot(wx, wz);
  if (len > 1) { wx /= len; wz /= len; }
  const sp = me.speed * (keys.has('shift') ? 1.7 : 1);
  const nx = me.x + wx * sp * dt;
  const nz = me.z + wz * sp * dt;
  if (!blocked(nx, me.z)) me.x = nx;
  if (!blocked(me.x, nz)) me.z = nz;
  const moving = Math.hypot(wx, wz) * sp;
  me.vx = wx * sp; me.vz = wz * sp;
  if (moving > 0.2) me.ang = Math.atan2(wz, wx);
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
  if (!S.meCh) { S.meCh = makePerson('me', { model: 'crowd_spectator_man_blue_tshirt' }); }
  animPerson(S.meCh, p, dt);
}

const input = { mx: 0, my: 0 };
const keys = new Set();

function updateCamera(dt) {
  const cam = S.world.camera;
  const me = S.me;
  const a = S.cam.yaw;
  const dist = S.cam.dist;
  const ty = me.y + 1.75 + S.cam.pitch * 3.2;
  let tx = me.x - Math.cos(a) * dist, tz = me.z - Math.sin(a) * dist;
  for (let t = 0.6; t <= dist; t += 0.3) {
    if (blocked(me.x - Math.cos(a) * t, me.z - Math.sin(a) * t)) { tx = me.x - Math.cos(a) * Math.max(0.8, t - 0.4); tz = me.z - Math.sin(a) * Math.max(0.8, t - 0.4); break; }
  }
  const k = 1 - Math.exp(-dt * 10);
  cam.position.x = lerp(cam.position.x, tx, k);
  cam.position.y = lerp(cam.position.y, ty, k);
  cam.position.z = lerp(cam.position.z, tz, k);
  cam.lookAt(me.x + Math.cos(a) * 4, me.y + 1.45, me.z + Math.sin(a) * 4);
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
  S.target = n.wanted;
  objective('خد ' + n.name + ' على ' + n.wanted.name, 'امشي معاه للعربية أو التوكتوك');
  banner(n.name + ' معاك دلوقتي', 2000, 'rgba(30,110,70,.92)');
}

// ---------------------------------------------------------------- input
function bindInput() {
  const zone = $('joyZone'), base = $('joyBase'), knob = $('joyKnob');
  let joyId = null, ox = 0, oy = 0;
  const R = 58;
  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyId = e.pointerId; ox = e.clientX; oy = e.clientY;
    base.style.left = ox + 'px'; base.style.top = oy + 'px';
    base.classList.remove('hide');
    zone.setPointerCapture(e.pointerId);
    SFX.resume();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    knob.style.left = `calc(50% + ${dx}px)`;
    knob.style.top = `calc(50% + ${dy}px)`;
    input.mx = dx / R; input.my = dy / R;
    if (len < 9) { input.mx = 0; input.my = 0; }
  });
  const rest = () => {
    base.style.left = '84px';
    base.style.top = Math.max(80, zone.clientHeight - 62) + 'px';
    base.classList.remove('hide');
  };
  rest();
  window.addEventListener('resize', rest);
  const end = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; input.mx = 0; input.my = 0;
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
    S.cam.yaw += (e.clientX - lx) * 0.006;
    S.cam.pitch = clamp(S.cam.pitch - (e.clientY - ly) * 0.004, -0.2, 0.9);
    lx = e.clientX; ly = e.clientY;
  });
  const lend = (e) => { if (e.pointerId === lookId) lookId = null; };
  gl.addEventListener('pointerup', lend);
  gl.addEventListener('pointercancel', lend);

  $('actBtn').addEventListener('click', (e) => { e.preventDefault(); act(); });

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

// ---------------------------------------------------------------- loop
function paintPrompt(n) {
  const btn = $('actBtn'), txt = $('actText');
  if (!n) { btn.classList.add('hide'); S.prompt = null; return; }
  S.prompt = n;
  if (S.ride) { txt.textContent = 'انزل'; btn.classList.remove('hide'); S.prompt = { kind: 'exit' }; return; }
  if (n.kind === 'ticket') txt.textContent = 'اشتري تذكرة · ٥٠';
  else if (n.kind === 'ride') txt.textContent = 'اركب ' + VEH[n.v.kind].label;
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
    for (const n of S.npcs) if (!n.taken || n === S.mate) npcStep(n, dt);
    updateCamera(dt);
    const gz = GATE_Z + S.dist.origin.z;
    if (S.phase === 0 && S.me.z > gz + 5) {
      S.phase = 1;
      objective('دوّر على سايح يعجبك', 'فيه ناس كتير جوه — قرّب من اللي تحبه ودوس كلّم');
    }
    if (S.phase === 1) paintPrompt(nearest());
    else if (S.phase === 0) paintPrompt(nearest());
    paintMoney();
    if (window.__dbg) errBox('npc ' + S.npcs.length + ' first ' + Math.round((S.npcs[0] || {}).x) + ',' + Math.round((S.npcs[0] || {}).z) + ' me ' + Math.round(S.me.x) + ',' + Math.round(S.me.z) + ' chars ' + S.chars.size + ' chVis ' + ((S.npcs[0] || {}).ch ? S.npcs[0].ch.visible : 'x'));
  }
  if (S.world) S.world.render();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- boot
async function boot() {
  S.world = new World3D($('gl'));
  window.addEventListener('resize', () => { S.world.resize(); applyView(); });
  window.addEventListener('orientationchange', () => setTimeout(applyView, 250));
  bindInput();
  if (S.nick) $('nameInput').value = S.nick;

  $('btnStart').addEventListener('click', () => {
    S.nick = ($('nameInput').value || '').trim().slice(0, 14) || 'مصري';
    save();
    SFX.init(); SFX.resume();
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
  if (q.get('play')) {
    try { startGame(); } catch (err) { errBox('start: ' + (err && err.stack || err)); }
    if (q.get('x')) S.me.x = Number(q.get('x'));
    if (q.get('z')) S.me.z = Number(q.get('z'));
    if (q.get('yaw')) { S.cam.yaw = Number(q.get('yaw')); }
    if (q.get('pitch')) S.cam.pitch = Number(q.get('pitch'));
    S.world.camera.position.set(S.me.x - Math.cos(S.cam.yaw) * 6, 3.4, S.me.z - Math.sin(S.cam.yaw) * 6);
    if (q.get('ride') && S.vehicles && S.vehicles[0]) enterVehicle(S.vehicles[Number(q.get('ride')) || 0]);
    if (q.get('go')) { input.my = -1; }
  }
}

function startGame() {
  ensureDistrict(CAIRO.key === 'giza' ? govByKey('giza') : govByKey('giza'));
  const o = S.dist.origin;
  S.me.x = o.x; S.me.z = o.z + GATE_Z - 26; S.me.ang = Math.PI / 2;
  S.cam.yaw = Math.PI / 2;
  S.world.camera.position.set(o.x, 3.4, o.z + GATE_Z - 32);
  buildCrowd();
  spawnVehicles();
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

// ---------------------------------------------------------------- vehicles
const VEH = {
  tuk: { label: 'توك توك', speed: 6, accel: 5, turn: 1.9, seat: 0.9 },
  hantour: { label: 'حنطور', speed: 2.4, accel: 2, turn: 1.1, seat: 1.2 },
  car: { label: 'عربية', speed: 15, accel: 8, turn: 1.5, seat: 1.1 },
};

function makeVehicle(kind) {
  const g = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color: kind === 'tuk' ? 0x2f6b4f : kind === 'car' ? 0xc9c2b4 : 0x7a4f2a, flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2b30, flatShading: true });
  const wheel = new THREE.MeshLambertMaterial({ color: 0x1c1c1f });
  const add = (geo, mat, x, y, z, rz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rz) m.rotation.z = rz; g.add(m); return m; };
  if (kind === 'tuk') {
    add(new THREE.BoxGeometry(1.5, 1.1, 2.6), body, 0, 0.85, 0);
    add(new THREE.BoxGeometry(1.6, 0.14, 2.7), dark, 0, 1.5, 0);
    add(new THREE.BoxGeometry(1.3, 0.9, 1.2), body, 0, 1.35, 0.5);
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), wheel, -0.8, 0.32, -1.0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), wheel, 0.8, 0.32, -1.0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), wheel, 0, 0.32, 1.05, Math.PI / 2);
  } else if (kind === 'hantour') {
    add(new THREE.BoxGeometry(1.8, 1.0, 2.4), body, 0, 1.0, -0.4);
    add(new THREE.BoxGeometry(2.0, 0.12, 2.6), dark, 0, 1.62, -0.4);
    add(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 12), wheel, -1.0, 0.55, -0.4, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 12), wheel, 1.0, 0.55, -0.4, Math.PI / 2);
    // horse: simple silhouette in front of the carriage
    const horse = new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true });
    add(new THREE.BoxGeometry(0.7, 1.0, 1.8), horse, 0, 1.1, 2.1);
    add(new THREE.BoxGeometry(0.5, 0.5, 0.8), horse, 0, 1.8, 2.9);
    for (const dz of [1.5, 2.7]) for (const dx of [-0.28, 0.28]) add(new THREE.BoxGeometry(0.16, 1.0, 0.16), horse, dx, 0.5, dz);
  } else {
    add(new THREE.BoxGeometry(2.0, 0.8, 4.4), body, 0, 0.62, 0);
    add(new THREE.BoxGeometry(1.8, 0.62, 2.2), new THREE.MeshLambertMaterial({ color: 0x9fb6c4, flatShading: true }), 0, 1.3, -0.1);
    for (const dz of [-1.4, 1.4]) for (const dx of [-0.95, 0.95]) add(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 10), wheel, dx, 0.36, dz, Math.PI / 2);
  }
  S.world.scene.add(g);
  return g;
}

function spawnVehicles() {
  const o = S.dist.origin;
  const spots = [['tuk', -22, GATE_Z - 24], ['hantour', 24, GATE_Z - 26], ['car', -34, GATE_Z - 18]];
  S.vehicles = spots.map(([kind, lx, lz], i) => {
    const g = makeVehicle(kind);
    const v = { kind, group: g, x: o.x + lx, z: o.z + lz, ang: Math.PI / 2, speed: 0, occupied: false };
    g.position.set(v.x, 0, v.z);
    g.rotation.y = -v.ang + Math.PI / 2;
    block(lx, lz, 2.6, 4.6);
    return v;
  });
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
  v.group.position.set(v.x, 0, v.z);
  v.group.rotation.y = -v.ang + Math.PI / 2;
  S.me.x = v.x; S.me.z = v.z; S.me.ang = v.ang;
  if (S.mate) { S.mate.x = v.x - Math.cos(v.ang) * 1.1; S.mate.z = v.z - Math.sin(v.ang) * 1.1; S.mate.ang = v.ang; S.mate.vx = 0; S.mate.vz = 0; S.world.animCivilian(S.mate.ch, S.mate, dt); }
  if (S.meCh) S.meCh.visible = false;
  travelStep(dt);
}

// ---------------------------------------------------------------- travel + streaming
function travelStep(dt) {
  if (!S.target) return;
  const t = S.target;
  const d = Math.hypot(t.pos.x - S.me.x, t.pos.z - S.me.z);
  const km = Math.max(0, d * 0.1);
  const spd = VEH[S.ride ? S.ride.kind : 'tuk'].speed;
  const eta = Math.max(1, Math.round(km / (spd * 0.1 * 60)));
  $('objSub').textContent = km > 0.4
    ? 'فاضل ' + km.toFixed(1) + ' كم · حوالي ' + eta + ' دقيقة'
    : 'وصلت ' + t.name;
  if (d < 300 && S.distId !== t.key) {
    const prev = S.distId;
    ensureDistrict(t);
    spawnArrival(t);
    banner('وصلت ' + t.name, 2200, 'rgba(30,90,120,.92)');
    if (S.ride) { S.ride.x = S.me.x; S.ride.z = S.me.z; }
  }
}

function spawnArrival(gov) {
  const o = S.dist.origin;
  S.arrival = { gov, at: { x: o.x + 0, z: o.z - 100 } };
  const k = S.dist.KOSHARY;
  S.kosharyAt = { x: o.x + (k.x1 + k.x2) / 2, z: o.z + (k.z1 + k.z2) / 2 };
  objective('لفّه على ' + gov.name, 'خده على ' + (gov.landmark ? gov.landmark.name : 'أشهر مكان') + ' وبعدها كشري');
}

boot();
