// client.js — third-person battle royale client: screens, input, camera, HUD, net.
import { World3D } from './render3d.js?v=mxyy17xd';
import { CFG, WEAPONS, ZONE_PHASES, newMatch, addPlayer, setInput, step, drainEvents, snapshot } from './sim3d.mjs?v=mxyy17xd';
import { MAP, PLANE, BUILDINGS, STREETS, METRO, MOSQUE, blockedAt } from './map3d.mjs?v=mxyy17xd';
import * as THREE from './three.module.min.js?v=mxyy17xd';
import { SERVER_WS } from './config.js?v=mxyy17xd';
import { SFX } from './audio.js?v=mxyy17xd';
import { Recite } from './recite.js?v=mxyy17xd';

const $ = (id) => document.getElementById(id);
const BOT_NAMES = ['3ezz_99', 'ZiadX', 'حمو_٢٢', 'Kobra_EG', 'Mo_Salah11', 'سيف_الليل', 'Tarek_77', 'Ghost_EG', 'كريم_٠٧', 'SniperX', 'Youssef_23', 'رعد_5', 'Ahmed_PRO', 'نمر_٩٩'];

const ST = { plane: 0, freefall: 1, chute: 2, ground: 3, downed: 4, dead: 5 };
const ST_NAME = ['plane', 'freefall', 'chute', 'ground', 'downed', 'dead'];

const S = {
  screen: 'home',
  mode: null,
  meId: 'me',
  nick: localStorage.getItem('a5er3.nick') || '',
  ws: null,
  roomCode: '',
  isHost: false,
  lobby: [],
  names: new Map(),
  teamSize: Number(localStorage.getItem('a5er3.team')) || 1,
  teams: new Map(),
  m: null,
  snap: null,
  snapAt: 0,
  viewP: new Map(),
  chars: new Map(),
  cam: { yaw: 0, pitch: 0.1, dist: 4.8, shake: 0 },
  me: { x: 0, z: 0, y: 0, state: 'plane', hp: 100, weapon: 'pistol', ammo: Infinity, kills: 0, ang: 0, vx: 0, vz: 0 },
  zone: { x: 0, z: 0, r: 150, phase: 0, wait: 40 },
  alive: 0,
  planeT: 0,
  kills: 0,
  dmgDone: 0,
  endShown: false,
  nextRoundIn: 0,
  hitmark: 0,
  dmgDirs: [],
  feed: [],
  lastShotAt: 0,
  stepAcc: 0,
  camShake: 0,
  world: null,
  attract: 0,
};

let input = { mx: 0, my: 0, fire: false, sprint: false };
const keys = new Set();

// ---------------------------------------------------------------- screens
function show(id) {
  document.querySelectorAll('.screen').forEach((e) => e.classList.add('hide'));
  if (id) { const el = $(id); if (el) el.classList.remove('hide'); }
  $('hud').classList.toggle('hide', id !== null);
  S.screen = id || 'play';
  if (id === 'screenHome') refreshOnline();
}

function banner(text, ms = 1800, color) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('hide');
  b.style.background = color || 'rgba(200,40,40,.9)';
  clearTimeout(banner._t);
  banner._t = setTimeout(() => b.classList.add('hide'), ms);
}

function addFeed(text) {
  const el = document.createElement('div');
  el.textContent = text;
  $('feed').appendChild(el);
  setTimeout(() => el.remove(), 4600);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
}

function saveNick() {
  const v = ($('nameInput').value || '').trim().slice(0, 14);
  S.nick = v || 'لاعب';
  localStorage.setItem('a5er3.nick', S.nick);
  return S.nick;
}

function serverURL() {
  if (SERVER_WS) return SERVER_WS;
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    if (location.hostname.endsWith('github.io')) return '';
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
  }
  return '';
}

function httpBase() {
  const u = serverURL();
  return u ? u.replace(/^ws/, 'http').replace(/\/ws$/, '') : '';
}

async function refreshOnline() {
  const el = $('onlineText');
  const base = httpBase();
  if (!base) { el.textContent = 'اللعب الجماعي محتاج سيرفر'; return; }
  try {
    const r = await fetch(base + '/api/stats', { cache: 'no-store' });
    const d = await r.json();
    el.textContent = d.online ? `${d.online} لاعب أونلاين · ${d.playing} في مباراة` : 'مفيش حد أونلاين دلوقتي — ابدأ انت';
  } catch (e) { el.textContent = 'النت مش متاح دلوقتي'; }
}

// ---------------------------------------------------------------- sharing
function shareURL(extra) {
  const base = location.origin + location.pathname;
  return extra ? base + extra : base;
}

function share(text, url) {
  const msg = text + ' ' + url;
  if (navigator.share) {
    navigator.share({ text: msg, url }).catch(() => {});
    return;
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
}

function shareRoom() {
  const url = shareURL('?r=' + encodeURIComponent(S.roomCode || ''));
  share('تعالى العب معايا «آخر واحد واقف» في نفس الغرفة:', url);
}

// ---------------------------------------------------------------- networking
function wsSend(obj) {
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj));
}

function connect(onOpen) {
  const url = serverURL();
  if (!url) { $('roomErr').textContent = 'اللعب الجماعي محتاج سيرفر شغال'; return; }
  if (S.ws && S.ws.readyState <= 1) { onOpen && onOpen(); return; }
  try { S.ws = new WebSocket(url); } catch (e) { $('roomErr').textContent = 'مش قادر أوصل للسيرفر'; return; }
  S.ws.onopen = () => onOpen && onOpen();
  S.ws.onmessage = (ev) => { try { handleMsg(JSON.parse(ev.data)); } catch (e) {} };
  S.ws.onclose = () => {
    if (S.mode === 'room' && S.screen === 'play') {
      banner('الاتصال قطع', 2500);
      setTimeout(() => { S.mode = null; show('screenHome'); }, 1500);
    }
    S.ws = null;
  };
  S.ws.onerror = () => { $('roomErr').textContent = 'مش قادر أوصل للسيرفر'; };
}

// a player's health is always 0..100, whatever a stale or odd value says
function clampHp(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 100;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function handleMsg(msg) {
  if (msg.t === 'joined') {
    S.mode = 'room'; S.roomCode = msg.code; S.meId = msg.you; S.isHost = !!msg.host;
    $('lobbyCode').textContent = msg.code;
    if (msg.started) { beginRound(); } else { show('screenLobby'); }
  } else if (msg.t === 'lobby') {
    S.lobby = msg.players;
    S.isHost = msg.host === msg.you;
    S.names = new Map(msg.players.map((p) => [p.id, p.name]));
    S.teams = new Map(msg.players.map((p) => [p.id, p.team]));
    S.teamSize = msg.teamSize || 1;
    const myTeam = S.teams.get(msg.you);
    const ul = $('lobbyList');
    ul.innerHTML = '';
    msg.players.forEach((p) => {
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.textContent = p.name + (p.bot ? ' (بوت)' : '');
      li.appendChild(nm);
      if (p.team === myTeam && p.id !== msg.you) { const mate = document.createElement('span'); mate.className = 'tag mate'; mate.textContent = 'زميلك'; li.appendChild(mate); }
      if (p.id === msg.host) { const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = 'المضيف'; li.appendChild(tag); }
      ul.appendChild(li);
    });
    $('lobbyCount').textContent = String(msg.players.filter((p) => !p.bot).length);
    $('btnStart').classList.toggle('hide', !S.isHost);
    const modeTxt = (msg.teamSize === 4 ? 'سكواد' : msg.teamSize === 2 ? 'دويو' : 'فردي');
    $('lobbyHint').textContent = (msg.public
      ? (msg.started ? 'الجولة شغالة — هتنزل معاهم' : 'غرفة عامة — المباراة بتبدأ لوحدها')
      : (S.isHost ? 'ابعت الكود لأصحابك وابدأ لما تحب' : 'مستنيين المضيف يبدأ')) + ' · ' + modeTxt;
    if (S.screen === 'screenLobby' && msg.started) beginRound();
  } else if (msg.t === 'err') {
    $('roomErr').textContent = msg.msg || 'حصل خطأ';
    if (msg.fatal) { if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; } S.mode = null; show('screenRooms'); }
  } else if (msg.t === 'start') {
    beginRound();
  } else if (msg.t === 'snap') {
    applySnap(msg.s);
    if (msg.e && msg.e.length) msg.e.forEach(handleEvent);
  } else if (msg.t === 'ev') {
    (msg.e || []).forEach(handleEvent);
  } else if (msg.t === 'over') {
    endMatch(msg);
  } else if (msg.t === 'lb') {
    renderBoard(msg.rows || []);
  }
}

function beginRound() {
  if (S.world.zoneRing) S.world.zoneRing.visible = true;
  if (S.world.lootMed) { S.world.lootMed.visible = true; S.world.lootGun.visible = true; }
  S.endShown = false;
  S.kills = 0; S.dmgDone = 0;
  S.viewP.clear();
  S.chars.forEach((c) => c.parent && c.parent.remove(c));
  S.chars.clear();
  S.cam.yaw = Math.random() * Math.PI * 2;
  show(null);
  banner('استعد… الطيارة في الطريق', 2200, 'rgba(30,80,150,.92)');
  SFX.init(); SFX.resume();
}

function applySnap(s) {
  S.snapAt = performance.now();
  S.snap = s;
  S.planeT = s.pt;
  S.zone = { x: s.z[0], z: s.z[1], r: s.z[2], phase: s.z[3], wait: s.z[5] };
  S.alive = s.alive;
  for (const e of s.p) {
    const [id, x, z, y, hp, st, wpn, ang, kills, ammo, rec] = e;
    let v = S.viewP.get(id);
    if (!v) {
      v = { x, z, y, hp, st, wpn, ang, kills, ammo, rec, dx: x, dz: z, dy: y, dang: ang, vx: 0, vz: 0, lx: x, lz: z };
      S.viewP.set(id, v);
    }
    v.x = x; v.z = z; v.y = y; v.hp = hp; v.st = st; v.wpn = wpn; v.ang = ang; v.kills = kills; v.ammo = ammo; v.rec = rec;
  }
  const ids = new Set(s.p.map((e) => e[0]));
  for (const id of [...S.viewP.keys()]) if (!ids.has(id)) S.viewP.delete(id);
  const me = S.viewP.get(S.meId);
  if (me) {
    S.me.x = me.dx; S.me.z = me.dz; S.me.y = me.dy;
    S.me.state = ST_NAME[me.st]; S.me.hp = clampHp(me.hp); S.me.weapon = me.wpn; S.me.ammo = me.ammo; S.me.kills = me.kills;
  }
  if (s.over && !S.endShown) {
    // server sends the 'over' message with stats; this is the fallback
  }
}

// ---------------------------------------------------------------- modes
function startSolo() {
  SFX.init(); SFX.resume();
  const name = saveNick();
  const m = newMatch();
  S.m = m; S.mode = 'solo'; S.meId = 'me';
  addPlayer(m, { id: 'me', name, team: 0 });
  for (let i = 0; i < 20; i++) addPlayer(m, { id: 'b' + i, name: BOT_NAMES[i % BOT_NAMES.length], bot: true, team: i + 1 });
  beginRound();
  const me = m.players.get('me');
  S.me.x = me.x; S.me.z = me.z; S.me.y = me.y; S.me.state = me.state;
}

function startPublic() {
  SFX.init(); SFX.resume();
  const name = saveNick();
  $('roomErr').textContent = '';
  show('loading');
  $('loadingText').textContent = 'بندور على غرفة فيها ناس…';
  connect(() => wsSend({ t: 'quick', name, teamSize: S.teamSize }));
}

function createRoom() {
  SFX.init(); SFX.resume();
  $('roomErr').textContent = '';
  const name = saveNick();
  connect(() => wsSend({ t: 'create', name, teamSize: S.teamSize }));
}

function joinRoom(code) {
  SFX.init(); SFX.resume();
  $('roomErr').textContent = '';
  const c = String(code || '').trim().toUpperCase();
  if (c.length < 4) { $('roomErr').textContent = 'الكود 4 حروف'; return; }
  const name = saveNick();
  show('loading');
  $('loadingText').textContent = 'بندخل الغرفة…';
  connect(() => wsSend({ t: 'join', code: c, name }));
}

function leaveRoom() {
  wsSend({ t: 'leave' });
  S.mode = null;
  if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; }
  S.chars.forEach((c) => S.world.scene.remove(c));
  S.chars.clear();
  show('screenHome');
}

function endMatch(info) {
  if (S.endShown) return;
  S.endShown = true;
  const won = !!info.youWon || (info.winner && info.winner === (S.mode === 'solo' ? S.nick : S.names.get(S.meId)));
  const kills = info.kills != null ? info.kills : S.kills;
  const dmg = info.dmg != null ? info.dmg : Math.round(S.dmgDone);
  const surv = info.survived != null ? info.survived : Math.round(S.m ? S.m.time : 0);
  $('endTitle').textContent = won ? 'فزت! 🏆' : 'خلصت';
  $('endStats').innerHTML = `
    <div><b>${info.placement || (won ? 1 : '-')}</b><small>مركزك</small></div>
    <div><b>${kills}</b><small>قتلات</small></div>
    <div><b>${dmg}</b><small>ضرر</small></div>
    <div><b>${Math.floor(surv / 60)}:${String(surv % 60).padStart(2, '0')}</b><small>مدة</small></div>`;
  $('endNext').textContent = info.nextIn ? `الجولة الجاية بعد ${info.nextIn} ثانية` : '';
  S.nextRoundIn = info.nextIn || 0;
  show('screenEnd');
  try { if (won) SFX.win(); else SFX.lose(); SFX.heart(false); } catch (e) {}
  if (S.ws) wsSend({ t: 'lb' });
}

function playAgain() {
  if (S.mode === 'solo') { startSolo(); return; }
  if (S.isHost) wsSend({ t: 'start' });
  else banner('استنى المضيف يبدأ', 1800);
}

// ---------------------------------------------------------------- events
function handleEvent(e) {
  (window.__log = window.__log || []).push({ t: e.t, id: e.id, by: e.by, name: e.name });
  if (window.__log.length > 120) window.__log.shift();
  const me = S.me;
  const dx = (e.x || 0) - me.x, dz = (e.z || 0) - me.z;
  const dist = Math.hypot(dx, dz);
  const pan = Math.max(-0.9, Math.min(0.9, dx / 12));
  if (e.t === 'shot') {
    const mine = e.id === S.meId;
    SFX.shot(e.w, mine ? 0 : dist, pan, mine);
    if (mine) { S.camShake = Math.max(S.camShake, e.w === 'shotgun' ? 0.5 : 0.22); }
    const y0 = e.y || 1.45;
    S.world.tracer(e.x, y0, e.z, e.ex, y0 + (e.hit ? 0.1 : -0.4), e.ez, mine ? 0xfff0b0 : 0xffc46a);
    if (mine) S.world.flash(e.x + Math.cos(e.a) * 0.7, y0, e.z + Math.sin(e.a) * 0.7);
    if (e.hit) {
      S.world.burst(e.ex, 1.2, e.ez, 6, 0xb01818, 2.6, 1.6, 0.45);
      if (mine) { S.hitmark = 0.18; SFX.hit(pan); if (navigator.vibrate) navigator.vibrate(10); }
    } else {
      S.world.burst(e.ex, 1.0, e.ez, 4, 0xc8b89a, 1.8, 1.2, 0.35);
      SFX.impact(pan, dist);
    }
  } else if (e.t === 'hit') {
    if (e.by === S.meId) {
      S.dmgDone += e.dmg || 0;
      hitMarker(e.dmg || 0, !!e.fin);
    }
    if (e.id === S.meId) {
      SFX.hurt(0); S.camShake = Math.max(S.camShake, 0.7);
      S.dmgDirs.push({ a: Math.atan2(dz, dx), life: 1.4 });
      if (navigator.vibrate) navigator.vibrate(30);
    }
    S.world.burst(e.x, 1.3, e.z, e.fin ? 12 : 6, 0xa01010, 2.4, 2, 0.5);
  } else if (e.t === 'down') {
    SFX.down(pan);
    if (e.id === S.meId) banner('وقعت! استنى…', 2200);
    else if (e.by) addFeed(`${e.by} وقّع ${e.name}`);
    if (e.by === S.meId) { S.kills += 1; }
  } else if (e.t === 'kill') {
    SFX.death(pan);
    if (e.id === S.meId) { setTimeout(() => endMatch({ winner: '', placement: 0, kills: S.kills, dmg: Math.round(S.dmgDone) }), 900); }
    else {
      const wn = e.aw && WEAPONS[e.aw] ? ` · ${WEAPONS[e.aw].label}` : '';
      addFeed(e.zone ? `${e.name} مات في المنطقة` : `${e.by} قتل ${e.name}${wn}`);
      if (e.by === S.meId) S.kills += 1;
    }
  } else if (e.t === 'pick') {
    if (e.id === S.meId) {
      SFX.pickup();
      banner(e.kind === 'med' ? '+40 صحة' : 'خدت ' + (WEAPONS[e.kind] ? WEAPONS[e.kind].label : ''), 1100, 'rgba(30,120,70,.92)');
    }
  } else if (e.t === 'land') {
    if (e.id === S.meId) { S.world.burst(e.x, 0.2, e.z, 14, 0xcbb894, 3, 1.4, 0.6); SFX.step(0, 0); }
  } else if (e.t === 'zone') {
    SFX.siren();
    banner('المنطقة بتصغر!', 2000);
  } else if (e.t === 'over') {
    if (S.mode === 'solo' && e.winner) {
      const won = e.winner.id === 'me';
      endMatch({ youWon: won, winner: e.winner.name, placement: won ? 1 : 0, kills: S.m ? (S.m.players.get('me') || {}).kills || 0 : 0, dmg: Math.round(S.dmgDone), survived: Math.round(S.m ? S.m.time : 0) });
    }
  }
}

// ---------------------------------------------------------------- solo stepping
function updateInput(dt) {
  const me = S.mode === 'solo' ? S.m.players.get('me') : S.viewP.get(S.meId);
  if (!me) return;
  let fwd = 0, strafe = 0;
  if (keys.size) {
    if (keys.has('w') || keys.has('arrowup')) fwd += 1;
    if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
    if (keys.has('a') || keys.has('arrowleft')) strafe -= 1;
    if (keys.has('d') || keys.has('arrowright')) strafe += 1;
  }
  fwd += -input.my; strafe += input.mx;
  const len = Math.hypot(fwd, strafe);
  if (len > 1) { fwd /= len; strafe /= len; }
  const a = S.cam.yaw;
  const wx = Math.cos(a) * fwd + Math.sin(a) * strafe;
  const wz = Math.sin(a) * fwd - Math.cos(a) * strafe;
  const pack = { mx: wx, mz: wz, fire: input.fire || keys.has(' '), aim: a, jump: pendingJump, pick: pendingPick, reload: pendingReload, swap: pendingSwap, sprint: !!input.sprint };
  pendingJump = false; pendingPick = false; pendingReload = false; pendingSwap = false;
  if (S.mode === 'solo') setInput(S.m, 'me', pack);
  else wsSend({ t: 'input', mx: wx, mz: wz, fire: pack.fire, aim: a, jump: pack.jump, pick: pack.pick, reload: pack.reload, swap: pack.swap, sprint: pack.sprint });
}

// the solo match runs on its own fixed 60 Hz clock, independent of the network
// tick rate, so the player's own movement is simulated locally every frame
const SOLO_TICK = 1 / 60;
function stepSolo(dt) {
  S.stepAcc += dt;
  const tick = SOLO_TICK;
  let guard = 0;
  while (S.stepAcc >= tick && guard++ < 8) {
    updateInput(tick);
    step(S.m, tick);
    for (const e of drainEvents(S.m)) handleEvent(e);
    S.stepAcc -= tick;
  }
}

function collectPlayers() {
  if (S.mode === 'solo') {
    const out = [];
    for (const p of S.m.players.values()) {
      out.push({
        id: p.id, name: p.name, x: p.x, z: p.z, y: p.y, state: p.state, ang: p.aim,
        hp: p.hp, weapon: p.weapon, ammo: p.ammo, kills: p.kills, recoil: p.recoil,
        vx: p.vx, vz: p.vz, me: p.id === 'me',
      });
    }
    return out;
  }
  const out = [];
  const k = 1 - Math.exp(-(1 / 60) * 16);
  for (const [id, v] of S.viewP) {
    v.lx = v.dx; v.lz = v.dz;
    v.dx += (v.x - v.dx) * k;
    v.dz += (v.z - v.dz) * k;
    v.dy += (v.y - v.dy) * k;
    let da = v.ang - v.dang;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    v.dang += da * k;
    v.vx = (v.dx - v.lx) * 60;
    v.vz = (v.dz - v.lz) * 60;
    out.push({
      id, name: S.names.get(id) || '', x: v.dx, z: v.dz, y: v.dy, state: ST_NAME[v.st], ang: v.dang,
      hp: v.hp, weapon: v.wpn, ammo: v.ammo, kills: v.kills, recoil: v.rec,
      vx: v.vx, vz: v.vz, me: id === S.meId,
    });
  }
  return out;
}

// ---------------------------------------------------------------- camera
const _v = new THREE.Vector3();

function planePosition() {
  const k = Math.max(0, Math.min(1, S.planeT / CFG.planeDur));
  return {
    x: PLANE.from.x + (PLANE.to.x - PLANE.from.x) * k,
    z: PLANE.from.z + (PLANE.to.z - PLANE.from.z) * k,
    a: Math.atan2(PLANE.to.z - PLANE.from.z, PLANE.to.x - PLANE.from.x),
  };
}

// is this point inside (or hugging) a building volume?
function pointInBuilding(x, y, z) {
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    if (x > b.x1 - 0.32 && x < b.x2 + 0.32 && z > b.z1 - 0.32 && z < b.z2 + 0.32 && y < b.h + 0.15) return true;
  }
  return false;
}

function cameraDistance(px, pz, a, maxD, minD = 0.9) {
  for (let t = minD; t <= maxD; t += 0.35) {
    if (blockedAt(px - Math.cos(a) * t, pz - Math.sin(a) * t, 0.3)) return Math.max(minD, t - 0.35);
  }
  return maxD;
}

function boomClamp(hx, hy, hz, tx, ty, tz) {
  const dx = tx - hx, dy = ty - hy, dz = tz - hz;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-4) return { x: tx, y: ty, z: tz, t: 0 };
  const steps = Math.max(2, Math.ceil(len / 0.16));
  let ok = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (pointInBuilding(hx + dx * t, hy + dy * t, hz + dz * t)) break;
    ok = t;
  }
  const t = Math.max(0, ok - 0.03);
  return { x: hx + dx * t, y: hy + dy * t, z: hz + dz * t, t };
}


// ---- screenshot camera hook: ?cam=street&at=koshary -------------------------
const CAM_SPOTS = {
  koshary: { p: [-36, 2.2, -8], t: [-38, 3.0, -20] },
  coffee: { p: [-50, 2.2, 18], t: [-52, 3.4, 10] },
  bakery: { p: [-64, 2.2, 18], t: [-66, 3.2, 10] },
  metro: { p: [30, 2.4, -14], t: [30, 2.0, -36] },
  street: { p: [0, 2.0, 26], t: [0, 1.6, -6] },
  inside: { p: [-36, 1.7, -18.4], t: [-36, 1.2, -27] },
  coffeein: { p: [-50, 1.7, 14.4], t: [-50, 1.2, 23] },
  bakeryin: { p: [-64, 1.7, 14.4], t: [-64, 1.2, 23] },
  kosharyside: { p: [-18, 2.0, -22], t: [-29, 3.5, -22] },
  coffeeout: { p: [-51.8, 2.1, 3.6], t: [-51.8, 2.2, 12] },
};
function camHook() {
  const q = new URLSearchParams(location.search);
  const name = q.get('at') || 'street';
  if (!q.get('cam')) return null;
  return CAM_SPOTS[name] || CAM_SPOTS.street;
}
function applyCamHook(spot) {
  for (const el of document.querySelectorAll('.screen')) el.style.display = 'none';
  const w = window.__w3d;
  if (!w) return;
  const cam = w.camera;
  cam.position.set(spot.p[0], spot.p[1], spot.p[2]);
  cam.lookAt(spot.t[0], spot.t[1], spot.t[2]);
  cam.updateMatrixWorld();
}
function camHookLoop() {
  const spot = camHook();
  if (!spot) return;
  setInterval(() => { try { applyCamHook(spot); } catch (e) {} }, 200);
  applyCamHook(spot);
}

function updateCamera(dt) {
  const cam = S.world.camera;
  const me = S.me;
  S.camShake = Math.max(0, S.camShake - dt * 3.2);
  const sh = S.camShake * 0.12;

  if (me.state === 'plane') {
    const pp = planePosition();
    const fx = Math.cos(pp.a), fz = Math.sin(pp.a);
    _v.set(pp.x - fx * 26 + 8, CFG.planeY + 12, pp.z - fz * 26 - 8);
    cam.position.lerp(_v, 1 - Math.exp(-dt * 3));
    cam.lookAt(pp.x + fx * 46, CFG.planeY - 46, pp.z + fz * 46);
    return;
  }

  const a = S.cam.yaw;
  const fx = Math.cos(a), fz = Math.sin(a);
  const chute = me.state === 'chute';
  const air = chute || me.state === 'freefall';
  const want = chute ? 12 : me.state === 'freefall' ? 8 : 5.4;
  const dist = air ? want : cameraDistance(me.x, me.z, a, want, 1.1);
  // tight = how boxed in the camera is. As it fills, the camera lifts and swings to a
  // near top-down look so the player and the street stay in frame instead of a wall.
  const tight = air ? 0 : Math.min(1, Math.max(0, 1 - dist / 5.4));
  const height = chute ? -1.2 : me.state === 'freefall' ? 1.6 : 2.5 + tight * 3.0 + S.cam.pitch * 2.6;
  const rx = Math.sin(a), rz = -Math.cos(a);
  const shoulder = air ? 0 : 0.85 * (1 - tight);
  const tx = me.x - fx * dist + rx * shoulder, tz = me.z - fz * dist + rz * shoulder, ty = me.y + height;
  // deterministic anti-clip: the target camera point must never sit inside a building.
  // 1) lift it above the player's head, 2) pull it in to the head, 3) first person.
  let lookY = air ? me.y + 2.2 : me.y + 1.6 * (1 - tight) + 1.05 * tight + S.cam.pitch * 9;
  let ahead = air ? 6 : 20 * (1 - tight) + 1.0 * tight;
  let firstPerson = false;
  if (!air && pointInBuilding(tx, ty, tz)) {
    let solved = false;
    for (let up = 1.6; up <= 6.4; up += 1.2) {
      const hy = me.y + 2.2 + up;
      if (!pointInBuilding(tx, hy, tz)) { ty = hy; lookY = me.y + 1.1; ahead = 2.2; solved = true; break; }
    }
    if (!solved) {
      for (let d = dist; d >= 0.3; d -= 0.25) {
        const px = me.x - fx * d, pz = me.z - fz * d;
        if (!pointInBuilding(px, me.y + 1.55, pz)) { tx = px; tz = pz; ty = me.y + 1.55; lookY = me.y + 1.4; ahead = 3; solved = true; break; }
      }
    }
    if (!solved) {
      tx = me.x; ty = me.y + 1.62; tz = me.z; lookY = me.y + 1.5; ahead = 6; firstPerson = true;
    }
  }
  const own = S.chars.get(S.meId);
  if (own) own.visible = !firstPerson;

  const k = 1 - Math.exp(-dt * (air ? 6 : 11));
  cam.position.x += (tx - cam.position.x) * k;
  cam.position.y += (ty - cam.position.y) * k;
  cam.position.z += (tz - cam.position.z) * k;
  if (sh > 0.001) {
    cam.position.x += (Math.random() - 0.5) * sh;
    cam.position.y += (Math.random() - 0.5) * sh;
  }
  // the smoothed camera can cut a corner into a wall on its way to the target, so the
  // boom is clamped every frame from the head outwards: the camera stops at the last
  // point outside geometry, and if that leaves no room the player model is hidden
  // rather than the inside of a wall being drawn.
  const hx = me.x, hy = me.y + 1.5, hz = me.z;
  const cl = boomClamp(hx, hy, hz, cam.position.x, cam.position.y, cam.position.z);
  cam.position.set(cl.x, cl.y, cl.z);
  // when there is no room behind him the camera stops flush on the wall, which fills the
  // frame with flat facade. With nowhere to go backwards it goes up instead: it climbs
  // above head height and looks down, so the frame shows the street and the ground.
  let lifted = false;
  if (!air && !firstPerson) {
    const flat = Math.hypot(cam.position.x - hx, cam.position.z - hz);
    if (flat < 2.8) {
      const wantY = hy + 1.1 + (2.8 - flat) * 1.9;
      cam.position.y += (wantY - cam.position.y) * (1 - Math.exp(-dt * 9));
      const cl2 = boomClamp(hx, hy, hz, cam.position.x, cam.position.y, cam.position.z);
      cam.position.set(cl2.x, cl2.y, cl2.z);
      lifted = true;
    }
  }
  const camRoom = Math.sqrt((cam.position.x - hx) ** 2 + (cam.position.y - hy) ** 2 + (cam.position.z - hz) ** 2);
  if (own) own.visible = !firstPerson && camRoom > 1.15;
  if (lifted) { lookY = me.y + 0.6; ahead = Math.max(1.2, ahead * 0.4); }
  cam.lookAt(me.x + fx * ahead + rx * shoulder * 0.6, lookY, me.z + fz * ahead + rz * shoulder * 0.6);
}

function attractCamera(dt) {
  S.attract += dt * 0.05;
  const cam = S.world.camera;
  const r = 30;
  const a = S.attract;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  cam.position.set(x, 13 + Math.sin(a * 1.3) * 2.5, z);
  cam.lookAt(0, 4.5, 0);
  if (S.world.zoneRing) S.world.zoneRing.visible = false;
  if (S.world.lootMed) { S.world.lootMed.visible = false; S.world.lootGun.visible = false; }
}

// ---------------------------------------------------------------- world update
function buildPlaneMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 16, 8), new THREE.MeshLambertMaterial({color:0xc9cdd2, flatShading:true}));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3, 8), new THREE.MeshLambertMaterial({color:0xb9bec4, flatShading:true}));
  nose.rotation.z = -Math.PI / 2;
  nose.position.x = 9.2;
  g.add(nose);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.4, 22), new THREE.MeshLambertMaterial({color:0xc2c7cc, flatShading:true}));
  g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(2, 3.2, 0.5), new THREE.MeshLambertMaterial({color:0xb9bec4, flatShading:true}));
  tail.position.set(-7, 1.6, 0);
  g.add(tail);
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 8), new THREE.MeshLambertMaterial({color:0xc2c7cc, flatShading:true}));
  tailWing.position.set(-7, 0.4, 0);
  g.add(tailWing);
  g.visible = false;
  S.world.scene.add(g);
  S.planeMesh = g;
}

function updateWorld(dt, list) {
  const seen = new Set();

  for (const p of list) {
    seen.add(p.id);
    let ch = S.chars.get(p.id);
    if (!ch) {
      ch = S.world.createCharacter(p.id, { color: p.me ? '#c9a13a' : undefined });
      S.world.scene.add(ch);
      S.chars.set(p.id, ch);
    }
    // hide very distant fighters (keeps draw calls low)
    const d2v = (p.x - S.me.x) ** 2 + (p.z - S.me.z) ** 2;
    const far = d2v > 55 * 55;
    ch.visible = !far || p.state === 'dead';
    if (p.me && ch.visible) {
      const dc = Math.hypot(S.world.camera.position.x - p.x, S.world.camera.position.z - p.z);
      if (dc < 0.85) ch.visible = false;
    }
    if (ch.visible) S.world.updateCharacter(ch, p, dt);

    // footsteps of nearby fighters
    if (p.state === 'ground' && Math.hypot(p.vx || 0, p.vz || 0) > 1.2) {
      p._stepAcc = (p._stepAcc || 0) + dt;
      if (p._stepAcc > 0.34) {
        p._stepAcc = 0;
        const d = Math.sqrt(d2v);
        if (d < 26) SFX.step(Math.max(-0.9, Math.min(0.9, (p.x - S.me.x) / 10)), d);
      }
    }
  }
  for (const [id, ch] of [...S.chars]) {
    if (!seen.has(id)) { S.world.scene.remove(ch); S.chars.delete(id); }
  }

  // loot
  const loot = S.mode === 'solo'
    ? [...S.m.pickups].filter((k) => !k.taken).map((k) => ({ x: k.x, z: k.z, kind: k.kind }))
    : (S.snap ? S.snap.k.map((k) => ({ x: k[0], z: k[1], kind: k[2] })) : []);
  S.loot = loot;
  S.world.setLoot(loot);

  S.world.setZone(S.zone.x, S.zone.z, S.zone.r);
  S.world.updateEffects(dt);

  if (S.planeMesh) {
    const pp = planePosition();
    S.planeMesh.visible = S.me.state === 'plane' && !S.snap?.pl;
    S.planeMesh.position.set(pp.x, CFG.planeY, pp.z);
    S.planeMesh.rotation.y = -pp.a;
  }
}

// ---------------------------------------------------------------- HUD
const mm = $('minimap');
const mmx = mm.getContext('2d');
const hud2d = $('hud2d');
const hx = hud2d.getContext('2d');

// the compact home layout must be right on the first paint, before the world loads and
// applyView() runs, otherwise the tall stack shows clipped for the whole load
try { document.body.classList.toggle('short', Math.min(window.innerWidth, window.innerHeight) < 420); } catch (_) {}

// ---------------------------------------------------------------- viewport + auto-landscape
const stageEl = () => document.getElementById('stage');
const vw = () => window.VIEW_W || window.innerWidth;
const vh = () => window.VIEW_H || window.innerHeight;

// The whole app lives inside #stage. If the device stays portrait we rotate the stage
// 90deg and swap its size, so the player always sees landscape without touching anything.
function applyView() {
  const iw = window.innerWidth, ih = window.innerHeight;
  const portrait = ih > iw * 1.05;
  window.VIEW_ROT = portrait;
  const st = stageEl();
  if (portrait) {
    window.VIEW_W = ih; window.VIEW_H = iw;
    if (st) {
      st.style.width = ih + 'px';
      st.style.height = iw + 'px';
      st.style.transform = 'translateX(' + iw + 'px) rotate(90deg)';
    }
  } else {
    window.VIEW_W = iw; window.VIEW_H = ih;
  document.body.classList.toggle('short', ih < 420);
    if (st) { st.style.width = '100%'; st.style.height = '100%'; st.style.transform = 'none'; }
  }
  if (S.world) S.world.resize();
  resizeHud();
}

// pointer coordinates arrive in screen space; the rotated stage needs them in its own
// space, so map them before any game handler sees the event
function mapPointer(e) {
  if (!window.VIEW_ROT) return;
  const x = e.clientY, y = window.innerWidth - e.clientX;
  try {
    Object.defineProperty(e, 'clientX', { value: x, configurable: true });
    Object.defineProperty(e, 'clientY', { value: y, configurable: true });
  } catch (_) {}
}
for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  window.addEventListener(t, mapPointer, true);
}

// ask the browser for landscape; every failure is swallowed so nothing ever blocks play
async function goLandscape() {
  try {
    if (!document.fullscreenElement) {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) { try { await req.call(el, { navigationUI: 'hide' }); } catch (_) {} }
    }
  } catch (_) {}
  try {
    if (screen.orientation && screen.orientation.lock) {
      try { await screen.orientation.lock('landscape'); } catch (_) {}
    }
  } catch (_) {}
  applyView();
}

function resizeHud() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  hud2d.width = Math.floor(vw() * dpr);
  hud2d.height = Math.floor(vh() * dpr);
  hud2d.style.width = vw() + 'px';
  hud2d.style.height = vh() + 'px';
  hx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawMapTo(ctx, w, h) {
  const mmx = ctx;
  const sc = w / (MAP.size + 16);
  const ox = w / 2, oz = h / 2;
  const X = (x) => ox + x * sc, Z = (z) => oz + z * sc;
  mmx.clearRect(0, 0, w, h);
  mmx.fillStyle = 'rgba(120,104,78,.55)';
  mmx.fillRect(0, 0, w, h);
  const k = w / 220;
  mmx.fillStyle = 'rgba(104,99,88,.7)';
  for (const s of STREETS) {
    if (s.type === 'road') continue;
    mmx.fillRect(X(s.x1), Z(s.z1), (s.x2 - s.x1) * sc, (s.z2 - s.z1) * sc);
  }
  mmx.fillStyle = 'rgba(52,50,46,.85)';
  for (const s of STREETS) {
    if (s.type !== 'road') continue;
    mmx.fillRect(X(s.x1), Z(s.z1), (s.x2 - s.x1) * sc, (s.z2 - s.z1) * sc);
  }
  mmx.fillStyle = 'rgba(226,214,186,.9)';
  for (const b of BUILDINGS) {
    mmx.fillRect(X(b.x1), Z(b.z1), Math.max(1.5 * k, (b.x2 - b.x1) * sc), Math.max(1.5 * k, (b.z2 - b.z1) * sc));
  }
  // landmarks
  mmx.fillStyle = 'rgba(60,120,180,.9)';
  mmx.fillRect(X(METRO.hall.x1), Z(METRO.hall.z1), (METRO.hall.x2 - METRO.hall.x1) * sc, (METRO.hall.z2 - METRO.hall.z1) * sc);
  mmx.fillStyle = 'rgba(70,140,100,.9)';
  mmx.fillRect(X(MOSQUE.x1), Z(MOSQUE.z1), (MOSQUE.x2 - MOSQUE.x1) * sc, (MOSQUE.z2 - MOSQUE.z1) * sc);
  // zone
  mmx.strokeStyle = '#5fb8ff';
  mmx.lineWidth = 2 * k;
  mmx.beginPath();
  mmx.arc(X(S.zone.x), Z(S.zone.z), Math.max(2, S.zone.r * sc), 0, Math.PI * 2);
  mmx.stroke();
  // plane path while dropping
  if (S.me.state === 'plane') {
    mmx.strokeStyle = 'rgba(255,212,121,.8)';
    mmx.setLineDash([4, 4]);
    mmx.beginPath();
    mmx.moveTo(X(PLANE.from.x), Z(PLANE.from.z));
    mmx.lineTo(X(PLANE.to.x), Z(PLANE.to.z));
    mmx.stroke();
    mmx.setLineDash([]);
    const pp = planePosition();
    mmx.fillStyle = '#ffd479';
    mmx.beginPath(); mmx.arc(X(pp.x), Z(pp.z), 4, 0, Math.PI * 2); mmx.fill();
  }
  // me
  const a = S.cam.yaw;
  mmx.save();
  mmx.translate(X(S.me.x), Z(S.me.z));
  mmx.rotate(a);
  mmx.fillStyle = '#7cf0c0';
  mmx.beginPath();
  mmx.moveTo(7 * k, 0); mmx.lineTo(-4 * k, 4.5 * k); mmx.lineTo(-4 * k, -4.5 * k);
  mmx.closePath(); mmx.fill();
  mmx.restore();
}

function drawMinimap() {
  drawMapTo(mmx, mm.width, mm.height);
}

function drawBigMap() {
  const c = $('bigmap');
  drawMapTo(c.getContext('2d'), c.width, c.height);
}

function drawTags(list) {
  const W = vw(), H = vh();
  hx.clearRect(0, 0, W, H);
  if (S.me.state === 'plane') return;
  const cam = S.world.camera;
  for (const p of list) {
    if (p.me || p.state === 'dead') continue;
    const d = Math.hypot(p.x - S.me.x, p.z - S.me.z);
    if (d > 70) continue;
    _v.set(p.x, p.y + 2.15, p.z).project(cam);
    if (_v.z > 1 || _v.x < -1.2 || _v.x > 1.2 || _v.y < -1.2 || _v.y > 1.2) continue;
    const sx = (_v.x * 0.5 + 0.5) * W;
    const sy = (-_v.y * 0.5 + 0.5) * H;
    const alpha = Math.max(0.15, 1 - d / 70);
    hx.globalAlpha = alpha;
    hx.font = '600 11px Tahoma, sans-serif';
    hx.textAlign = 'center';
    hx.fillStyle = 'rgba(0,0,0,.6)';
    const label = p.name || '؟';
    const tw = hx.measureText(label).width;
    hx.fillRect(sx - tw / 2 - 4, sy - 13, tw + 8, 14);
    const mate = S.mode !== 'solo' && S.teams.get(p.id) != null && S.teams.get(p.id) === S.teams.get(S.meId);
    hx.fillStyle = p.state === 'downed' ? '#ff9a9a' : mate ? '#9df3b4' : '#ffdede';
    hx.fillText(label, sx, sy - 2);
    // hp bar
    hx.fillStyle = 'rgba(0,0,0,.55)';
    hx.fillRect(sx - 15, sy + 2, 30, 3);
    hx.fillStyle = p.state === 'downed' ? '#ff5555' : '#5ce08a';
    hx.fillRect(sx - 15, sy + 2, 30 * Math.max(0, Math.min(1, p.hp / 100)), 3);
  }
  hx.globalAlpha = 1;

  // damage direction arcs
  for (let i = S.dmgDirs.length - 1; i >= 0; i--) {
    const d = S.dmgDirs[i];
    d.life -= 1 / 60;
    if (d.life <= 0) { S.dmgDirs.splice(i, 1); continue; }
    const rel = d.a - S.cam.yaw + Math.PI / 2;
    const cx = W / 2, cy = H / 2;
    const r = Math.min(W, H) * 0.13;
    hx.save();
    hx.translate(cx, cy);
    hx.rotate(rel);
    hx.globalAlpha = Math.min(1, d.life);
    hx.strokeStyle = '#ff4d4d';
    hx.lineWidth = 4;
    hx.beginPath();
    hx.arc(0, 0, r, -0.34, 0.34);
    hx.stroke();
    hx.restore();
  }
  hx.globalAlpha = 1;

  // hitmarker
  if (S.hitmark > 0) {
    S.hitmark -= 1 / 60;
    const cx = W / 2, cy = H / 2, r1 = 7, r2 = 14;
    hx.strokeStyle = `rgba(255,255,255,${Math.min(1, S.hitmark * 6)})`;
    hx.lineWidth = 2;
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      hx.beginPath(); hx.moveTo(cx + sx * r1, cy + sy * r1); hx.lineTo(cx + sx * r2, cy + sy * r2); hx.stroke();
    }
  }
}

let hudAcc = 0;
function updateHud(list, dt) {
  const me = S.me;
  $('aliveCount').textContent = String(Math.max(0, S.mode === 'solo' ? [...S.m.players.values()].filter((p) => p.state !== 'dead').length : S.alive));
  $('killCount').textContent = String(me.kills || S.kills || 0);
  const hp = clampHp(me.hp);
  $('hpBar').style.width = (me.state === 'downed' ? 100 : hp) + '%';
  $('hpBar').style.background = me.state === 'downed'
    ? 'linear-gradient(90deg,#c1121f,#ff6b6b)'
    : hp > 55 ? 'linear-gradient(90deg,#2fbf71,#7ce8a6)' : hp > 25 ? 'linear-gradient(90deg,#e8a33d,#ffd27a)' : 'linear-gradient(90deg,#c1121f,#ff6b6b)';
  $('hpText').textContent = me.state === 'downed' ? 'واقع' : String(hp);
  const w = WEAPONS[me.weapon] || WEAPONS.pistol;
  $('wpnName').textContent = w.label;
  const reloading = S.reloadUntil && performance.now() < S.reloadUntil;
  $('ammoText').textContent = reloading ? '⟳' : (me.ammo === Infinity || me.ammo < 0 ? '∞' : String(me.ammo));
  $('ammoText').style.color = reloading ? '#ffd34d' : '';

  const z = S.zone;
  const zt = z.wait > 0 ? `المنطقة ${z.phase + 1} · ${Math.max(0, Math.round(z.wait))}ث` : `المنطقة بتصغر · ${z.phase + 1}`;
  $('zoneText').textContent = zt;

  const air = me.state === 'plane' || me.state === 'chute' || me.state === 'freefall';
  $('altBox').classList.toggle('hide', !air);
  if (air) $('altText').textContent = String(Math.max(0, Math.round(me.y)));
  $('crosshair').classList.toggle('hide', air);
  $('jumpBtn').classList.toggle('hide', !(me.state === 'plane' || me.state === 'ground'));
  $('fireBtn').classList.toggle('off', air);

  SFX.heart(me.state === 'ground' && hp < 32);

  hudAcc += dt;
  if (hudAcc > 0.1) { hudAcc = 0; drawMinimap(); }
  const loot = S.loot || [];
  let near = 99;
  for (const k of loot) {
    const d = Math.hypot(k.x - S.me.x, k.z - S.me.z);
    if (d < near) near = d;
  }
  const showPick = S.me.state === 'ground' && near < 2.6;
  const pb = $('pickBtn');
  if (pb && pb.classList.contains('hide') === showPick) pb.classList.toggle('hide', !showPick);
  drawTags(list);
}

// ---------------------------------------------------------------- input
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let pendingJump = false;
let pendingPick = false;
let pendingReload = false;
let pendingSwap = false;

function bindInput() {
  const zone = $('joyZone'), base = $('joyBase'), knob = $('joyKnob');
  let joyId = null, ox = 0, oy = 0;
  const R = 58;

  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyId = e.pointerId;
    ox = e.clientX; oy = e.clientY;
    base.style.left = ox + 'px'; base.style.top = oy + 'px';
    base.classList.remove('hide');
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
    knob.style.left = `calc(50% + ${dx}px)`;
    knob.style.top = `calc(50% + ${dy}px)`;
    input.mx = dx / R;
    input.my = dy / R;
    if (len < 9) { input.mx = 0; input.my = 0; }
  });
  const restJoy = () => {
    base.style.left = '84px';
    base.style.top = Math.max(80, zone.clientHeight - 62) + 'px';
    base.classList.remove('hide');
  };
  restJoy();
  window.addEventListener('resize', restJoy);
  const joyEnd = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null; input.mx = 0; input.my = 0;
    knob.style.left = '50%'; knob.style.top = '50%';
    restJoy();
  };
  zone.addEventListener('pointerup', joyEnd);
  zone.addEventListener('pointercancel', joyEnd);

  // look: drag anywhere on the right side / the 3D view
  let lookId = null, lx = 0, ly = 0;
  const gl = $('gl');
  gl.addEventListener('pointerdown', (e) => {
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
    gl.setPointerCapture(e.pointerId);
  });
  gl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    S.cam.yaw += dx * 0.0055;
    S.cam.pitch = clamp(S.cam.pitch - dy * 0.0035, -0.45, 0.85);
  });
  const lookEnd = (e) => { if (e.pointerId === lookId) lookId = null; };
  gl.addEventListener('pointerup', lookEnd);
  gl.addEventListener('pointercancel', lookEnd);

  const fire = $('fireBtn');
  const down = (e) => { e.preventDefault(); input.fire = true; SFX.resume(); };
  const up = (e) => { e.preventDefault(); input.fire = false; };
  fire.addEventListener('pointerdown', down);
  fire.addEventListener('pointerup', up);
  fire.addEventListener('pointercancel', up);
  fire.addEventListener('pointerleave', up);

  $('reloadBtn').addEventListener('click', () => {
    SFX.click();
    S.reloadUntil = performance.now() + (WEAPONS[S.me.weapon] ? WEAPONS[S.me.weapon].reload * 1000 : 1800);
    pendingReload = true;
    if (S.mode === 'solo') { const p = S.m.players.get('me'); if (p) p.input.reload = true; }
    else if (S.mode === 'room') wsSend({ t: 'input', mx: 0, mz: 0, fire: false, aim: S.cam.yaw, reload: true });
  });
  $('swapBtn').addEventListener('click', () => {
    SFX.click();
    pendingSwap = true;
    if (S.mode === 'solo') { const p = S.m.players.get('me'); if (p) p.input.swap = true; }
    else if (S.mode === 'room') wsSend({ t: 'input', mx: 0, mz: 0, fire: false, aim: S.cam.yaw, swap: true });
  });
  $('pickBtn').addEventListener('click', () => {
    SFX.click();
    pendingPick = true;
    if (S.mode === 'solo') { const p = S.m.players.get('me'); if (p) p.wantPick = true; }
    else if (S.mode === 'room') wsSend({ t: 'input', mx: 0, mz: 0, fire: false, aim: S.cam.yaw, jump: false, pick: true });
  });
  $('minimap').addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    drawBigMap();
    $('mapOverlay').classList.remove('hide');
  });
  $('mapClose').addEventListener('click', () => $('mapOverlay').classList.add('hide'));
  $('mapOverlay').addEventListener('pointerdown', (e) => { if (e.target.id === 'mapOverlay') $('mapOverlay').classList.add('hide'); });

  const sprintBtn = $('sprintBtn');
  const sprintOn = (e) => { e.preventDefault(); input.sprint = true; sprintBtn.classList.add('on'); SFX.resume(); };
  const sprintOff = (e) => { if (e) e.preventDefault(); input.sprint = false; sprintBtn.classList.remove('on'); };
  sprintBtn.addEventListener('pointerdown', sprintOn);
  sprintBtn.addEventListener('pointerup', sprintOff);
  sprintBtn.addEventListener('pointercancel', sprintOff);
  sprintBtn.addEventListener('pointerleave', sprintOff);
  window.addEventListener('blur', sprintOff);

  $('jumpBtn').addEventListener('click', () => {
    SFX.click();
    pendingJump = true;
    if (S.mode === 'room') wsSend({ t: 'input', mx: 0, mz: 0, fire: false, aim: S.cam.yaw, jump: true });
    else if (S.mode === 'solo') { const p = S.m.players.get('me'); if (p) { p.input.jump = true; } }
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === ' ') e.preventDefault();
    if (k === ' ') input.fire = true;
    if (k === 'f' || k === 'e') { pendingJump = true; }
    if (k === 'r') { pendingReload = true; S.reloadUntil = performance.now() + (WEAPONS[S.me.weapon] ? WEAPONS[S.me.weapon].reload * 1000 : 1800); }
    if (k === 'q' || k === '1' || k === '2') { pendingSwap = true; }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === ' ') input.fire = false;
  });
}

// ---------------------------------------------------------------- loop
function updateMyState() {
  if (S.mode === 'solo') {
    const p = S.m.players.get('me');
    if (!p) return;
    S.me.x = p.x; S.me.z = p.z; S.me.y = p.y; S.me.state = p.state;
    S.me.hp = clampHp(p.hp); S.me.weapon = p.weapon; S.me.ammo = p.ammo; S.me.kills = p.kills;
    S.planeT = S.m.plane.t;
    S.zone = { x: S.m.zone.x, z: S.m.zone.z, r: S.m.zone.r, phase: S.m.zone.phase, wait: ZONE_PHASES[Math.min(S.m.zone.phase, ZONE_PHASES.length - 1)].wait - S.m.zone.t };
    S.alive = [...S.m.players.values()].filter((q) => q.state !== 'dead').length;
    return;
  }
  const v = S.viewP.get(S.meId);
  if (!v) return;
  S.me.x = v.dx; S.me.z = v.dz; S.me.y = v.dy; S.me.state = ST_NAME[v.st];
  S.me.hp = clampHp(v.hp); S.me.weapon = v.wpn; S.me.ammo = v.ammo; S.me.kills = v.kills;
}

let lastT = 0, netAcc = 0;
function loop(ts) {
  const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);
  lastT = ts;
  if (S.screen === 'play' && S.mode) {
    if (S.mode === 'solo') {
      stepSolo(dt);
    } else {
      netAcc += dt;
      if (netAcc >= 0.05) { netAcc = 0; updateInput(dt); }
    }
    updateMyState();
    const list = collectPlayers();
    updateWorld(dt, list);
    if (S.camSpot) applyCamHook(S.camSpot); else updateCamera(dt);
    updateHud(list, dt);
    S.world.render();
  } else {
    if (S.camSpot) applyCamHook(S.camSpot); else attractCamera(dt);
    if (S.world) S.world.render();
  }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- board
async function fetchBoard() {
  const localWins = parseInt(localStorage.getItem('a5er3.wins') || '0', 10);
  const ul = $('boardList');
  ul.innerHTML = `<li><span>انتصاراتك</span><b>${localWins}</b></li>`;
  const base = httpBase();
  if (!base) { $('boardNote').textContent = 'الترتيب الأونلاين محتاج سيرفر'; return; }
  try {
    const r = await fetch(base + '/api/leaderboard', { cache: 'no-store' });
    const d = await r.json();
    renderBoard(d.rows || []);
    $('boardNote').textContent = 'الترتيب بيتجمع من الغرف الأونلاين';
  } catch (e) { $('boardNote').textContent = 'مش قادر أجيب الترتيب دلوقتي'; }
}

function renderBoard(rows) {
  const ul = $('boardList');
  const localWins = parseInt(localStorage.getItem('a5er3.wins') || '0', 10);
  ul.innerHTML = `<li><span>انتصاراتك</span><b>${localWins}</b></li>`;
  if (!rows.length) { ul.innerHTML += '<li><span>لسه محدش كسب أونلاين</span><b>-</b></li>'; return; }
  rows.forEach((r, i) => { ul.innerHTML += `<li><span>${i + 1}. ${r.name}</span><b>${r.wins}</b></li>`; });
}

// ---------------------------------------------------------------- hit feedback
function hitMarker(dmg, fin) {
  const c = $('crosshair');
  if (c) { c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit'); }
  const el = document.createElement('div');
  el.className = 'dmgNum' + (fin ? ' fin' : '');
  el.textContent = fin ? 'قتل' : String(dmg);
  el.style.left = (vw() / 2 + (Math.random() - 0.5) * 40) + 'px';
  el.style.top = (vh() / 2 - 30 + (Math.random() - 0.5) * 20) + 'px';
  document.getElementById('hud').appendChild(el);
  setTimeout(() => el.remove(), 700);
  if (navigator.vibrate) navigator.vibrate(fin ? 45 : 12);
}

// ---------------------------------------------------------------- boot
async function boot() {
  const gl = $('gl');
  S.world = new World3D(gl);
  S.camSpot = camHook();
  camHookLoop();
  const endParam = new URLSearchParams(location.search).get('end');
  if (endParam) {
    const payload = { youWon: endParam === 'win', winner: '', placement: endParam === 'win' ? 1 : 0, kills: 7, dmg: 640, survived: 412 };
    setTimeout(() => { try { endMatch(payload); } catch (e) { window.__endErr = String(e); } }, 1000);
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      const home = document.getElementById('screenHome');
      if (home) { home.classList.add('hide'); home.style.display = 'none'; }
      const end = document.getElementById('screenEnd');
      if (end) end.classList.remove('hide');
      const hud = document.getElementById('hud');
      if (hud) hud.classList.add('hide');
      if (tries > 10) clearInterval(t);
    }, 500);
  }
  if (S.camSpot) { document.getElementById('screenHome').classList.add('hide'); document.getElementById('screenHome').style.display='none'; }
  buildPlaneMesh();
  resizeHud();
  window.addEventListener('resize', () => { S.world.resize(); resizeHud(); });
  window.addEventListener('orientationchange', () => setTimeout(() => { S.world.resize(); resizeHud(); }, 250));
  bindInput();

  if (S.nick) $('nameInput').value = S.nick;

  $('btnSolo').addEventListener('click', startSolo);
  $('btnPublic').addEventListener('click', startPublic);
  $('btnRooms').addEventListener('click', () => { saveNick(); $('roomErr').textContent = ''; show('screenRooms'); });
  const chips = [...document.querySelectorAll('.chip[data-team]')];
  const paintChips = () => chips.forEach((b) => b.classList.toggle('on', Number(b.dataset.team) === S.teamSize));
  chips.forEach((b) => b.addEventListener('click', () => {
    S.teamSize = Number(b.dataset.team) || 1;
    localStorage.setItem('a5er3.team', String(S.teamSize));
    paintChips();
  }));
  paintChips();
  $('btnCreate').addEventListener('click', createRoom);
  $('btnJoin').addEventListener('click', () => joinRoom($('codeInput').value));
  $('btnBackHome').addEventListener('click', () => show('screenHome'));
  $('btnStart').addEventListener('click', () => wsSend({ t: 'start' }));
  $('btnLeaveLobby').addEventListener('click', leaveRoom);
  $('btnAgain').addEventListener('click', playAgain);
  $('btnEndHome').addEventListener('click', () => {
    if (S.ws) { try { S.ws.close(); } catch (e) {} S.ws = null; }
    S.mode = null; S.chars.forEach((c) => S.world.scene.remove(c)); S.chars.clear();
    show('screenHome');
  });
  $('btnBoard').addEventListener('click', () => { show('screenBoard'); fetchBoard(); });
  $('btnBoardBack').addEventListener('click', () => show('screenHome'));
  $('btnShareHome').addEventListener('click', () => share('العب معايا «آخر واحد واقف» — باتل رويال 3D في شوارع مصر:', shareURL('?p=1')));
  $('btnShareLobby').addEventListener('click', shareRoom);
  $('btnShareEnd').addEventListener('click', () => (S.mode === 'room' ? shareRoom() : share('العب معايا «آخر واحد واقف»:', shareURL('?p=1'))));
  $('quitBtn').addEventListener('click', () => {
    if (S.mode === 'solo') { S.mode = null; show('screenHome'); }
    else leaveRoom();
  });

  Recite.init();
  document.addEventListener('touchstart', () => { SFX.init(); SFX.resume(); Recite.start(); }, { once: true });
  document.addEventListener('click', () => { SFX.init(); SFX.resume(); Recite.start(); }, { once: true });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  applyView();
  goLandscape();
  window.addEventListener('resize', () => { applyView(); });
  window.addEventListener('orientationchange', () => setTimeout(applyView, 250));
  const firstTouch = () => {
    window.removeEventListener('pointerdown', firstTouch, true);
    goLandscape();
    Recite.start();
  };
  window.addEventListener('pointerdown', firstTouch, true);

  const q = new URLSearchParams(location.search);
  const room = q.get('r');
  const pub = q.get('p');
  requestAnimationFrame(loop);
  show('loading');
  $('loadingText').textContent = 'بيجهّز اللاعبين…';
  try { await S.world.loadCharacters(); } catch (e) { (window.__errors = window.__errors || []).push('glb: ' + e); }
  show('screenHome');
  if (room) {
    $('codeInput').value = room.toUpperCase();
    setTimeout(() => joinRoom(room), 400);
  } else if (pub) {
    setTimeout(() => startPublic(), 400);
  }
}

window.addEventListener('error', (e) => { (window.__errors = window.__errors || []).push(String(e.message || e)); });
window.addEventListener('unhandledrejection', (e) => { (window.__errors = window.__errors || []).push('promise: ' + String(e.reason)); });

boot();
