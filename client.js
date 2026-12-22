// client.js — Egypt on foot: a tourist game, not a shooter.
import * as THREE from './three.module.min.js?v=mxyyhxrx';
import { World3D } from './render3d.js?v=mxyyhxrx';
import { GOVS, govByKey, districtSpec, CAIRO } from './gov.mjs?v=mxyyhxrx';
import { SFX } from './audio.js?v=mxyyhxrx';
import { Recite } from './recite.js?v=mxyyhxrx';

const $ = (id) => document.getElementById(id);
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
  cam: { yaw: Math.PI, pitch: 0.12, dist: 5.6 },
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

  const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 90), new THREE.MeshLambertMaterial({ color: 0x4b4b4d }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.04, GATE_Z - 46);
  g.add(road);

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
  pyr(-58, 400, 62, 92, false);
  pyr(44, 424, 50, 74, true);
  pyr(122, 392, 26, 38, false);

  // sphinx: body + head, facing the gate
  const sph = new THREE.Group();
  sph.position.set(-22, 0, 286);
  const body = new THREE.Mesh(new THREE.BoxGeometry(22, 7, 9), stone); body.position.y = 3.5; sph.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8), stone); head.position.set(9, 8, 0); sph.add(head);
  const paws = new THREE.Mesh(new THREE.BoxGeometry(12, 2.4, 9.6), stone); paws.position.set(10, 1.2, 0); sph.add(paws);
  const nemes = new THREE.Mesh(new THREE.BoxGeometry(9.4, 3.2, 9.4), dark); nemes.position.set(9, 11.6, 0); sph.add(nemes);
  g.add(sph);
  block(-22, 286, 26, 12);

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
  for (const bx of [-15, 15]) {
    const b = new THREE.Group();
    b.position.set(bx, 0, GATE_Z - 9);
    addBox(0, 0, 4.4, 3.4, 3.2, boothMat, b);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.5), glass);
    win.position.set(0, 2.0, 1.75);
    b.add(win);
    addBox(0, 0, 5.0, 4.0, 0.3, dark, b, 3.2);
    const s = signPlane('تذاكر · Tickets', 4.2, 1.1, '#1d4f8f', '#ffffff');
    s.position.set(0, 4.0, 1.9);
    b.add(s);
    g.add(b);
    block(bx, GATE_Z - 9, 5.0, 4.0);
    S.booths.push({ x: S.dist.origin.x + bx, z: S.dist.origin.z + GATE_Z - 9 });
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
function makePerson(id, opts) {
  const ch = S.world.createCharacter(id, { color: opts.color, gun: false });
  ch.userData.scale = opts.scale || 1;
  ch.scale.setScalar(opts.scale || 1);
  S.world.scene.add(ch);
  S.chars.set(id, ch);
  return ch;
}

function spawnTourist(i, inside) {
  const [name, country, sex] = NAMES[i % NAMES.length];
  const id = 't' + i;
  const shirts = ['#e0574f', '#4f7fe0', '#3fa86b', '#e0a83f', '#9a5fd0', '#e07fb0', '#48b0b8', '#d8d2c4'];
  const ch = makePerson(id, { color: shirts[i % shirts.length], scale: sex === 'f' ? 0.93 : 1.0 });
  const o = S.dist.origin;
  const z = o.z + (inside ? SITE_Z0 + 10 + Math.random() * 52 : GATE_Z - 34 + Math.random() * 22);
  const x = o.x + (Math.random() - 0.5) * 84;
  const npc = {
    id, name, country, sex, ch,
    x, z, y: 0, ang: Math.random() * 6.28, vx: 0, vz: 0,
    state: 'ground', homeX: x, homeZ: z,
    wander: inside ? 1 : 0.55, t: Math.random() * 10, inside,
    wanted: GOVS[1 + Math.floor(Math.random() * (GOVS.length - 1))],
    taken: false,
  };
  S.npcs.push(npc);
  return npc;
}

function buildCrowd() {
  for (const n of S.npcs) { S.world.scene.remove(n.ch); S.chars.delete(n.id); }
  S.npcs = [];
  for (let i = 0; i < 7; i++) spawnTourist(i, false);
  for (let i = 7; i < 28; i++) spawnTourist(i, true);
}

function npcStep(n, dt) {
  n.t -= dt;
  if (n.t <= 0) {
    n.t = 3 + Math.random() * 5;
    n.tx = n.homeX + (Math.random() - 0.5) * (n.wander > 0.7 ? 60 : 26);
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
  if (S.world.updateCharacter) S.world.updateCharacter(n.ch, n, dt);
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
    S.world.updateCharacter(m.ch, m, dt);
  }
  const p = { x: me.x, z: me.z, y: me.y, vx: me.vx, vz: me.vz, ang: me.ang, state: 'ground' };
  if (!S.meCh) { S.meCh = makePerson('me', { color: '#c9a13a' }); }
  S.world.updateCharacter(S.meCh, p, dt);
}

const input = { mx: 0, my: 0 };
const keys = new Set();

function updateCamera(dt) {
  const cam = S.world.camera;
  const me = S.me;
  const a = S.cam.yaw;
  const dist = S.cam.dist;
  const ty = me.y + 1.9 + S.cam.pitch * 5;
  let tx = me.x - Math.cos(a) * dist, tz = me.z - Math.sin(a) * dist;
  for (let t = 0.6; t <= dist; t += 0.3) {
    if (blocked(me.x - Math.cos(a) * t, me.z - Math.sin(a) * t)) { tx = me.x - Math.cos(a) * Math.max(0.8, t - 0.4); tz = me.z - Math.sin(a) * Math.max(0.8, t - 0.4); break; }
  }
  const k = 1 - Math.exp(-dt * 10);
  cam.position.x = lerp(cam.position.x, tx, k);
  cam.position.y = lerp(cam.position.y, ty, k);
  cam.position.z = lerp(cam.position.z, tz, k);
  cam.lookAt(me.x + Math.cos(a) * 3, me.y + 1.5, me.z + Math.sin(a) * 3);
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
  for (const n of S.npcs) {
    if (n.taken) continue;
    const d = Math.hypot(n.x - me.x, n.z - me.z);
    if (d < bd) { bd = d; best = { kind: 'tourist', npc: n, x: n.x, z: n.z }; }
  }
  return best;
}

function act() {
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
  if (n.kind === 'ticket') txt.textContent = 'اشتري تذكرة · ٥٠';
  else if (n.kind === 'needTicket') txt.textContent = 'محتاج تذكرة';
  else if (n.kind === 'tourist') txt.textContent = 'كلّم ' + n.npc.name;
  btn.classList.remove('hide');
}

function loop(ts) {
  const dt = Math.min(0.05, (ts - S.lastT) / 1000 || 0.016);
  S.lastT = ts;
  if (S.screen === 'play') {
    movePlayer(dt);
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
  try { await S.world.loadCharacters(); } catch (e) { (window.__errors = window.__errors || []).push('glb ' + e); }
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
  }
}

function startGame() {
  ensureDistrict(CAIRO.key === 'giza' ? govByKey('giza') : govByKey('giza'));
  const o = S.dist.origin;
  S.me.x = o.x; S.me.z = o.z + GATE_Z - 26; S.me.ang = Math.PI / 2;
  S.cam.yaw = Math.PI / 2;
  S.world.camera.position.set(o.x, 3.4, o.z + GATE_Z - 32);
  buildCrowd();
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
boot();
