// sim3d.mjs — third-person battle royale simulation (x/z ground plane, y = altitude).
// Shared by the browser (solo) and the Durable Object (rooms).
import { MAP, PLANE, LOOT_SPOTS, LOOT_KINDS, COLLIDERS, blockedAt, segmentBlocked, freeSpot } from './map3d.mjs?v=mxysuzh1';

export const CFG = {
  tickMs: 50,
  snapHz: 12,
  playerR: 0.45,
  speed: 6.6,
  downSpeed: 1.4,
  downTime: 9,
  maxHp: 100,
  maxPlayers: 40,
  pickupR: 1.6,
  planeY: PLANE.y,
  planeDur: 18,
  freefallTime: 2.2,
  chuteFall: 14,
  chuteSteer: 9,
  jumpAuto: 0.88,
  sprintSpeed: 10.6,
  accelT: 0.22,
  brakeT: 0.13,
  jumpV: 4.9,
  gravity: 15,
};

export const WEAPONS = {
  pistol: { id: 'pistol', label: 'مسدس', dmg: 20, rof: 2.6, spread: 0.02, ammo: Infinity, mag: 12, reload: 1.1, pellets: 1, range: 55, rarity: 'common' },
  smg: { id: 'smg', label: 'رشاش', dmg: 10, rof: 11, spread: 0.05, ammo: 30, mag: 30, reload: 1.8, pellets: 1, range: 45, rarity: 'uncommon' },
  shotgun: { id: 'shotgun', label: 'شوزن', dmg: 11, rof: 1.2, spread: 0.11, ammo: 6, mag: 6, reload: 2.4, pellets: 6, range: 22, rarity: 'rare' },
  rifle: { id: 'rifle', label: 'بندقية', dmg: 30, rof: 3.4, spread: 0.012, ammo: 20, mag: 20, reload: 2.1, pellets: 1, range: 110, rarity: 'epic' },
};
export const RARITY = { common: '#cfd6dd', uncommon: '#5fd08a', rare: '#59a9ff', epic: '#c07bff' };

// wait = seconds the zone holds that radius before the next shrink starts.
// Nothing moves for the first five minutes, then every stage is slow: a whole
// match can run past fifteen minutes without the circle ever hurrying anyone.
// Kills never touch these numbers.
export const ZONE_PHASES = [
  { r: 150, wait: 300, shrink: 75 },
  { r: 108, wait: 120, shrink: 60 },
  { r: 74, wait: 100, shrink: 50 },
  { r: 48, wait: 85, shrink: 42 },
  { r: 26, wait: 70, shrink: 34 },
  { r: 11, wait: 60, shrink: 28 },
];

let seq = 1;
const nid = () => (seq++).toString(36);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const d2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;

export function newMatch(opts = {}) {
  const m = {
    players: new Map(),
    pickups: [],
    events: [],
    time: 0,
    over: false,
    winner: null,
    plane: { t: 0, x: PLANE.from.x, z: PLANE.from.z, a: Math.atan2(PLANE.to.z - PLANE.from.z, PLANE.to.x - PLANE.from.x), done: false },
    zone: { x: 0, z: 0, r: ZONE_PHASES[0].r, phase: 0, t: 0, shrinkLeft: 0, dmg: 2 },
    seedPickups: opts.pickups !== false,
  };
  if (m.seedPickups) {
    LOOT_SPOTS.forEach((spot, i) => {
      m.pickups.push({ id: nid(), x: spot.x, z: spot.z, kind: LOOT_KINDS[i % LOOT_KINDS.length], taken: false });
    });
  }
  return m;
}

export function planePos(m) {
  const p = m.plane;
  const k = clamp(p.t / CFG.planeDur, 0, 1);
  return {
    x: PLANE.from.x + (PLANE.to.x - PLANE.from.x) * k,
    z: PLANE.from.z + (PLANE.to.z - PLANE.from.z) * k,
    a: p.a,
  };
}

export function addPlayer(m, { id, name, bot = false, team = 0 }) {
  if (m.players.size >= CFG.maxPlayers) return null;
  const pp = planePos(m);
  const p = {
    id, name: (name || 'لاعب').slice(0, 14), bot, team,
    x: pp.x + rnd(-3, 3), z: pp.z + rnd(-3, 3), y: CFG.planeY,
    vx: 0, vz: 0,
    hp: CFG.maxHp, state: 'plane', downT: 0, angle: pp.a, chuteT: 0,
    weapon: 'pistol', ammo: WEAPONS.pistol.mag, fireCd: 0, recoil: 0,
    slots: ['pistol', null], ammoBy: { pistol: WEAPONS.pistol.mag }, reloadT: 0,
    kills: 0, dmgDone: 0, input: { mx: 0, mz: 0, fire: false, aim: null, jump: false },
    botState: { jumpAt: bot ? rnd(0.15, 0.85) : 1.1, retarget: 0, fireCd: 0, burst: 0, seen: 0, lx: 0, lz: 0, stuck: 0, tx: 0, tz: 0 },
    walk: 0, joinedAt: m.time, landedAt: 0, aim: 0, vy: 0, sprint: false,
  };
  m.players.set(id, p);
  m.events.push({ t: 'join', id, name: p.name });
  return p;
}

export function removePlayer(m, id) {
  const p = m.players.get(id);
  if (!p) return;
  m.players.delete(id);
  m.events.push({ t: 'leave', id, name: p.name });
}

export function setInput(m, id, input) {
  const p = m.players.get(id);
  if (!p || p.state === 'dead') return;
  let mx = +input.mx || 0, mz = +input.mz || 0;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  p.input.mx = mx; p.input.mz = mz;
  p.input.fire = !!input.fire;
  if (input.pick) p.wantPick = true;
  if (input.reload) p.input.reload = true;
  if (input.swap) p.input.swap = true;
  if (typeof input.aim === 'number' && isFinite(input.aim)) p.aim = input.aim;
  if (input.jump) p.input.jump = true;
  p.input.sprint = !!input.sprint;
}

function jump(m, p) {
  if (p.state !== 'plane') return;
  const pp = planePos(m);
  p.state = 'freefall';
  p.y = CFG.planeY;
  p.x = pp.x + rnd(-2, 2);
  p.z = pp.z + rnd(-2, 2);
  p.vx = Math.cos(pp.a) * 10;
  p.vz = Math.sin(pp.a) * 10;
  p.chuteT = CFG.freefallTime;
  m.events.push({ t: 'jump', id: p.id, name: p.name, x: +p.x.toFixed(1), z: +p.z.toFixed(1) });
}

// a fighter who ends up inside a wall can never move again, because every axis of
// moveGround() is rejected: landing on a roof used to do exactly that. Push him to the
// nearest free ground instead of leaving him frozen.
function unstick(p) {
  for (let r = 0.8; r <= 18; r += 0.7) {
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const x = p.x + Math.cos(ang) * r, z = p.z + Math.sin(ang) * r;
      if (!blockedAt(x, z, CFG.playerR + 0.12)) { p.x = x; p.z = z; p.vx = 0; p.vz = 0; return true; }
    }
  }
  return false;
}

function land(m, p) {
  p.state = 'ground';
  p.y = 0;
  p.vy = 0;
  p.landedAt = m.time;
  if (blockedAt(p.x, p.z, CFG.playerR)) unstick(p);
  m.events.push({ t: 'land', id: p.id, name: p.name, x: +p.x.toFixed(1), z: +p.z.toFixed(1) });
}

function rayBoxT(ox, oz, dx, dz, c) {
  let t0 = 0, t1 = 1e9;
  if (Math.abs(dx) < 1e-8) { if (ox < c.x1 || ox > c.x2) return Infinity; }
  else {
    let ta = (c.x1 - ox) / dx, tb = (c.x2 - ox) / dx;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return Infinity;
  }
  if (Math.abs(dz) < 1e-8) { if (oz < c.z1 || oz > c.z2) return Infinity; }
  else {
    let ta = (c.z1 - oz) / dz, tb = (c.z2 - oz) / dz;
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

function rayWall(ox, oz, dx, dz, range) {
  let best = range;
  for (const c of COLLIDERS) {
    const t = rayBoxT(ox, oz, dx, dz, c);
    if (t < best) best = t;
  }
  return best;
}

function rayCircle(ox, oz, dx, dz, cx, cz, r) {
  const ex = cx - ox, ez = cz - oz;
  const t = ex * dx + ez * dz;
  if (t < 0) return Infinity;
  const px = ox + dx * t, pz = oz + dz * t;
  const d2v = (px - cx) ** 2 + (pz - cz) ** 2;
  if (d2v > r * r) return Infinity;
  const back = Math.sqrt(r * r - d2v);
  return Math.max(0, t - back);
}

function startReload(p) {
  if (p.reloadT > 0) return;
  const w = WEAPONS[p.weapon];
  if (p.ammo >= w.mag) return;
  p.reloadT = w.reload;
}

function swapWeapon(p) {
  const other = p.slots[1];
  if (!other || p.reloadT > 0) return;
  p.ammoBy[p.weapon] = p.ammo;
  p.slots[1] = p.weapon;
  p.weapon = other;
  p.ammo = p.ammoBy[other] != null ? p.ammoBy[other] : WEAPONS[other].mag;
  p.fireCd = Math.max(p.fireCd, 0.35);
}

function fire(m, p) {
  if (p.state !== 'ground' || p.fireCd > 0 || p.reloadT > 0) return;
  const w = WEAPONS[p.weapon];
  if (p.ammo <= 0) { startReload(p); return; }
  p.fireCd = 1 / w.rof;
  p.recoil = Math.min(1, p.recoil + (w.pellets > 1 ? 0.9 : 0.35));
  for (let i = 0; i < w.pellets; i++) {
    const a = p.aim + (Math.random() - 0.5) * w.spread * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    let best = rayWall(p.x, p.z, dx, dz, w.range);
    let hit = null;
    for (const q of m.players.values()) {
      if (q.id === p.id) continue;
      if (q.state === 'plane' || q.state === 'freefall' || q.state === 'chute' || q.state === 'dead') continue;
      const t = rayCircle(p.x, p.z, dx, dz, q.x, q.z, 0.62);
      if (t < best) { best = t; hit = q; }
    }
    const ex = p.x + dx * best, ez = p.z + dz * best;
    m.events.push({
      t: 'shot', id: p.id, w: p.weapon, a: +a.toFixed(2),
      x: +p.x.toFixed(1), z: +p.z.toFixed(1), y: 1.45,
      ex: +ex.toFixed(1), ez: +ez.toFixed(1),
      hit: hit ? 1 : 0,
    });
    if (hit) applyDamage(m, hit, w.dmg, p.id);
  }
  if (p.ammo !== Infinity) p.ammo -= 1;
}

function killPlayer(m, victim, attackerId, byZone) {
  if (victim.state === 'dead') return;
  victim.state = 'dead';
  victim.hp = 0;
  const atk = m.players.get(attackerId);
  if (atk && atk.id !== victim.id && atk.state !== 'dead') atk.kills += 1;
  m.events.push({
    t: 'kill', by: atk && !byZone ? atk.name : 'المنطقة', byId: atk && !byZone ? atk.id : '',
    id: victim.id, name: victim.name, zone: !!byZone, x: +victim.x.toFixed(1), z: +victim.z.toFixed(1), w: victim.weapon,
    aw: atk ? atk.weapon : '',
  });
}

function applyDamage(m, victim, dmg, attackerId, opts = {}) {
  if (victim.state === 'dead') return;
  const atk = m.players.get(attackerId);
  // teammates never damage each other
  if (atk && atk.id !== victim.id && atk.team === victim.team) return;
  if (victim.state === 'downed') {
    m.events.push({ t: 'hit', id: victim.id, by: attackerId || '', dmg: Math.round(dmg), x: +victim.x.toFixed(1), z: +victim.z.toFixed(1), fin: 1 });
    killPlayer(m, victim, attackerId, !!opts.zone);
    return;
  }
  victim.hp = Math.max(0, Math.min(CFG.maxHp, victim.hp - dmg));
  if (atk && atk.id !== victim.id) atk.dmgDone += dmg;
  if (!opts.silent) m.events.push({ t: 'hit', id: victim.id, by: attackerId || '', dmg: Math.round(dmg), x: +victim.x.toFixed(1), z: +victim.z.toFixed(1) });
  if (victim.hp <= 0) {
    if (opts.zone) { killPlayer(m, victim, null, true); return; }
    victim.hp = 0;
    victim.state = 'downed';
    victim.downT = CFG.downTime;
    m.events.push({ t: 'down', id: victim.id, name: victim.name, by: atk ? atk.name : '', byId: atk ? atk.id : '', x: +victim.x.toFixed(1), z: +victim.z.toFixed(1) });
  }
}

function nearestEnemy(m, p, maxD) {
  let best = null, bd = maxD * maxD;
  for (const q of m.players.values()) {
    if (q.id === p.id || q.state === 'dead' || q.state === 'plane' || q.state === 'freefall' || q.state === 'chute') continue;
    if (q.team === p.team) continue;
    const d = d2(p.x, p.z, q.x, q.z);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

function botThink(m, p, dt) {
  const b = p.botState;
  if (p.state === 'plane') { if (m.plane.t / CFG.planeDur > b.jumpAt) jump(m, p); return; }
  if (p.state === 'freefall' || p.state === 'chute') {
    // steer toward the middle of the map while falling
    const dx = 0 - p.x, dz = 0 - p.z, d = Math.hypot(dx, dz) || 1;
    p.input.mx = dx / d; p.input.mz = dz / d;
    return;
  }
  if (p.state === 'downed') { p.input.mx = 0; p.input.mz = 0; return; }

  b.retarget -= dt;
  b.stuck += dt;
  if (b.stuck > 1.2) { if (Math.hypot(p.x - b.lx, p.z - b.lz) < 0.6) b.retarget = 0; b.lx = p.x; b.lz = p.z; b.stuck = 0; }

  const zDist = Math.hypot(p.x - m.zone.x, p.z - m.zone.z);
  const outside = zDist > m.zone.r - 6;
  let tx, tz;
  if (outside) { tx = m.zone.x; tz = m.zone.z; }
  else {
    const target = nearestEnemy(m, p, 45);
    if (target && !segmentBlocked(p.x, p.z, target.x, target.z)) {
      b.seen += dt;
      p.aim = Math.atan2(target.z - p.z, target.x - p.x) + (Math.random() - 0.5) * 0.06;
      const d = Math.hypot(target.x - p.x, target.z - p.z);
      if (d > 14) { tx = target.x; tz = target.z; } else if (d < 5) { tx = p.x - (target.x - p.x); tz = p.z - (target.z - p.z); }
      else { tx = p.x; tz = p.z; }
      b.fireCd -= dt;
      if (b.seen > 0.35 && b.fireCd <= 0) {
        if (b.burst > 0) { p.input.fire = true; b.burst -= 1; b.fireCd = rnd(0.1, 0.2); }
        else { b.burst = rnd(2, 5); b.fireCd = rnd(0.5, 1.1); }
      }
    } else {
      b.seen = 0;
      if (b.retarget <= 0) {
        const pk = m.pickups.find((k) => !k.taken && d2(k.x, k.z, p.x, p.z) < 40 * 40);
        if (pk && Math.random() < 0.75) { b.tx = pk.x; b.tz = pk.z; }
        else {
          const a = Math.random() * Math.PI * 2, r = Math.random() * Math.max(8, m.zone.r - 12);
          b.tx = m.zone.x + Math.cos(a) * r; b.tz = m.zone.z + Math.sin(a) * r;
        }
        b.retarget = rnd(2.5, 5);
      }
      tx = b.tx; tz = b.tz;
      p.aim = Math.atan2(tz - p.z, tx - p.x);
    }
  }
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
  if (d > 1.2) { p.input.mx = dx / d; p.input.mz = dz / d; } else { p.input.mx = 0; p.input.mz = 0; }
}

function moveGround(p, dt, speed) {
  const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
  const r = CFG.playerR;
  let x = clamp(nx, -MAP.half + 2, MAP.half - 2);
  let z = clamp(nz, -MAP.half + 2, MAP.half - 2);
  if (blockedAt(x, p.z, r)) {
    if (!blockedAt(p.x, p.z, r)) x = p.x;
    else x = p.x;
  }
  if (blockedAt(x, z, r)) {
    if (!blockedAt(x, p.z, r)) z = p.z; else { x = p.x; z = p.z; }
  }
  p.x = x; p.z = z;
}

export function step(m, dt) {
  if (m.over) return;
  m.time += dt;

  // plane
  if (!m.plane.done) {
    m.plane.t += dt;
    if (m.plane.t >= CFG.planeDur) m.plane.done = true;
  }

  // zone
  const z = m.zone;
  const ph = ZONE_PHASES[Math.min(z.phase, ZONE_PHASES.length - 1)];
  z.t += dt;
  if (z.shrinkLeft > 0) {
    const rate = Math.max(1.2, (z.r - ph.r) / Math.max(0.5, z.shrinkLeft));
    z.r = Math.max(ph.r, z.r - rate * dt);
    z.shrinkLeft -= dt;
  } else if (z.phase < ZONE_PHASES.length - 1 && z.t > ph.wait) {
    z.phase += 1; z.t = 0;
    const next = ZONE_PHASES[z.phase];
    z.shrinkLeft = next.shrink;
    z.dmg = 2 + z.phase * 2;
    const a = Math.random() * Math.PI * 2, r = Math.max(0, z.r - next.r) * Math.random() * 0.65;
    z.x = clamp(z.x + Math.cos(a) * r, -next.r * 0.7, next.r * 0.7);
    z.z = clamp(z.z + Math.sin(a) * r, -next.r * 0.7, next.r * 0.7);
    m.events.push({ t: 'zone', phase: z.phase, x: +z.x.toFixed(1), z: +z.z.toFixed(1), r: +next.r.toFixed(1) });
  }

  const k = 1 - Math.exp(-dt * 14);
  for (const p of m.players.values()) {
    if (p.state === 'dead') continue;
    if (p.bot) botThink(m, p, dt);
    if (p.input.jump) {
      p.input.jump = false;
      if (p.state === 'plane') jump(m, p);
      else if (p.state === 'ground' && p.y <= 0.02) p.vy = CFG.jumpV;
    }
    if (p.input.reload) { p.input.reload = false; startReload(p); }
    if (p.input.swap) { p.input.swap = false; swapWeapon(p); }
    if (p.reloadT > 0) {
      p.reloadT -= dt;
      if (p.reloadT <= 0) { p.reloadT = 0; p.ammo = WEAPONS[p.weapon].mag; }
    }
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.recoil = Math.max(0, p.recoil - dt * 3);

    if (p.state === 'plane') {
      const pp = planePos(m);
      p.x = pp.x + Math.sin(m.time * 0.7 + p.joinedAt) * 1.5;
      p.z = pp.z + Math.cos(m.time * 0.7 + p.joinedAt) * 1.5;
      p.y = CFG.planeY;
      if (m.plane.done) jump(m, p);
      continue;
    }

    if (p.state === 'freefall') {
      p.chuteT -= dt;
      p.y -= 55 * dt;
      const sp = 16;
      p.vx += (p.input.mx * sp - p.vx) * (1 - Math.exp(-dt * 2));
      p.vz += (p.input.mz * sp - p.vz) * (1 - Math.exp(-dt * 2));
      moveGround(p, dt, sp);
      if (p.chuteT <= 0) { p.state = 'chute'; p.y = Math.max(p.y, 60); m.events.push({ t: 'chute', id: p.id, name: p.name }); }
      continue;
    }

    if (p.state === 'chute') {
      p.y -= CFG.chuteFall * dt;
      const sp = CFG.chuteSteer;
      p.vx += (p.input.mx * sp - p.vx) * (1 - Math.exp(-dt * 2));
      p.vz += (p.input.mz * sp - p.vz) * (1 - Math.exp(-dt * 2));
      moveGround(p, dt, sp);
      if (p.y <= 0) land(m, p);
      continue;
    }

    // on the ground (or downed)
    const downed = p.state === 'downed';
    const stick = Math.hypot(p.input.mx, p.input.mz);
    const sprinting = !downed && p.input.sprint && stick > 0.35;
    const sp = downed ? CFG.downSpeed : sprinting ? CFG.sprintSpeed : CFG.speed;
    // speed ramps in and out instead of snapping to full velocity: accelerate over
    // ~0.22 s, brake over ~0.13 s, so the run reads as a body starting and stopping
    const tau = stick > 0.06 ? CFG.accelT : CFG.brakeT;
    const ak = 1 - Math.exp(-dt / tau);
    p.vx += (p.input.mx * sp - p.vx) * ak;
    p.vz += (p.input.mz * sp - p.vz) * ak;
    if (Math.abs(p.vx) < 0.05) p.vx = 0;
    if (Math.abs(p.vz) < 0.05) p.vz = 0;
    if (p.vx || p.vz) moveGround(p, dt, sp);
    if (p.vy !== 0 || p.y > 0) {
      p.vy -= CFG.gravity * dt;
      p.y += p.vy * dt;
      if (p.y <= 0) { p.y = 0; p.vy = 0; }
    }
    if (blockedAt(p.x, p.z, CFG.playerR)) unstick(p);
    p.walk += Math.hypot(p.vx, p.vz) * dt * 1.7;
    if (!downed && p.input.fire) { fire(m, p); p.input.fire = false; }
    if (downed) {
      p.downT -= dt;
      if (p.downT <= 0) killPlayer(m, p, null, true);
    }
    if (Math.hypot(p.x - z.x, p.z - z.z) > z.r) {
      applyDamage(m, p, z.dmg * dt, null, { zone: true, silent: true });
      if (Math.random() < dt * 1.5) m.events.push({ t: 'burn', id: p.id });
    }
  }

  // pickups
  for (const kk of m.pickups) {
    if (kk.taken) continue;
    for (const p of m.players.values()) {
      if (p.state !== 'ground') continue;
      if (d2(p.x, p.z, kk.x, kk.z) > CFG.pickupR * CFG.pickupR) continue;
      if (!p.bot && !p.wantPick) continue;   // humans pick up with the button
      if (kk.kind === 'med') {
        if (p.hp >= CFG.maxHp) continue;
        p.hp = Math.min(CFG.maxHp, p.hp + 40);
      } else {
        p.ammoBy[p.weapon] = p.ammo;
        p.slots[1] = kk.kind;
        p.weapon = kk.kind;
        p.ammo = WEAPONS[kk.kind].mag;
        p.ammoBy[kk.kind] = p.ammo;
        p.reloadT = 0;
        p.fireCd = Math.max(p.fireCd, 0.3);
      }
      kk.taken = true;
      p.wantPick = false;
      m.events.push({ t: 'pick', id: p.id, kind: kk.kind, x: +kk.x.toFixed(1), z: +kk.z.toFixed(1) });
      break;
    }
  }

  if (!m.over) {
    const standing = [...m.players.values()].filter((p) => p.state !== 'dead');
    if (m.players.size >= 2 && standing.length <= 1) {
      m.over = true;
      m.winner = standing[0] ? { id: standing[0].id, name: standing[0].name } : null;
      m.events.push({ t: 'over', winner: m.winner });
    } else if (m.players.size >= 1 && standing.length === 0) {
      m.over = true; m.winner = null;
      m.events.push({ t: 'over', winner: null });
    }
  }
}

export function drainEvents(m) {
  const e = m.events;
  m.events = [];
  return e;
}

const ST = { plane: 0, freefall: 1, chute: 2, ground: 3, downed: 4, dead: 5 };

export function snapshot(m) {
  const players = [];
  for (const p of m.players.values()) {
    players.push([
      p.id, +p.x.toFixed(1), +p.z.toFixed(1), +p.y.toFixed(1), Math.max(0, Math.min(CFG.maxHp, Math.round(p.hp))),
      ST[p.state] ?? 5, p.weapon, +p.aim.toFixed(2), p.kills,
      p.ammo === Infinity ? -1 : p.ammo, +p.recoil.toFixed(2),
    ]);
  }
  const ph = ZONE_PHASES[Math.min(m.zone.phase, ZONE_PHASES.length - 1)];
  return {
    t: +m.time.toFixed(2),
    pl: m.plane.done ? 1 : 0,
    pt: +m.plane.t.toFixed(1),
    z: [+m.zone.x.toFixed(1), +m.zone.z.toFixed(1), +m.zone.r.toFixed(1), m.zone.phase, Math.round(m.zone.shrinkLeft), Math.round(ph.wait - m.zone.t)],
    p: players,
    k: m.pickups.filter((x) => !x.taken).map((x) => [+x.x.toFixed(1), +x.z.toFixed(1), x.kind]),
    over: m.over ? 1 : 0,
    w: m.winner ? m.winner.name : '',
    alive: players.filter((p) => p[5] !== 5).length,
  };
}
