import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { CFG, WEAPONS, newMatch, addPlayer, removePlayer, setInput, step, drainEvents, snapshot } from '../sim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = process.env.PORT || 8080;
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || CFG.maxPlayers);
const TICK = CFG.tickMs / 1000;
const SNAP_EVERY = 1 / CFG.snapHz;
const LB_FILE = path.join(ROOT, 'data', 'leaderboard.json');

const rooms = new Map();
const wins = new Map();
let seq = 1;
const uid = () => 'p' + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

try {
  const raw = JSON.parse(fs.readFileSync(LB_FILE, 'utf8'));
  for (const [k, v] of Object.entries(raw)) wins.set(k, Number(v) || 0);
} catch (e) {}

let saveTimer = null;
function saveLb() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(LB_FILE), { recursive: true });
      fs.writeFileSync(LB_FILE, JSON.stringify(Object.fromEntries(wins)));
    } catch (e) {}
  }, 800);
}

function topLb(n = 10) {
  return [...wins.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, v]) => ({ name, wins: v }));
}

function makeCode() {
  for (let i = 0; i < 200; i++) {
    let c = '';
    for (let j = 0; j < 4; j++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  return 'R' + Math.floor(Math.random() * 9000 + 1000);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/leaderboard') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ rows: topLb(10), rooms: rooms.size, players: [...rooms.values()].reduce((a, r) => a + r.players.size, 0) }));
    return;
  }
  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return; }
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('no'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('مش موجود'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws' });

function send(ws, obj) {
  if (ws.readyState === 1) {
    try { ws.send(JSON.stringify(obj)); } catch (e) {}
  }
}

function roomState(room) {
  const players = [...room.players.values()].map((p) => ({ id: p.id, name: p.name, bot: p.bot }));
  return { t: 'lobby', code: room.code, host: room.host, you: '', players, max: MAX_PLAYERS };
}

function broadcastLobby(room) {
  for (const p of room.players.values()) {
    if (!p.bot) send(p.ws, { ...roomState(room), you: p.id });
  }
}

function stopRoom(room) {
  if (room.loop) { clearInterval(room.loop); room.loop = null; }
}

function killRoom(room) {
  stopRoom(room);
  rooms.delete(room.code);
}

function addBot(room) {
  if (!room.match) return;
  const n = room.players.size + 1;
  const id = 'bot' + (room.bots++);
  addPlayer(room.match, { id, name: 'بوت ' + n, bot: true });
  room.players.set(id, { id, name: 'بوت ' + n, ws: null, bot: true });
}

function startMatch(room) {
  if (room.players.size < 1) return;
  const m = newMatch();
  room.match = m;
  room.started = true;
  room.snapAcc = 0;
  room.lastOver = false;
  for (const p of room.players.values()) {
    addPlayer(m, { id: p.id, name: p.name, bot: p.bot });
  }
  for (const p of room.players.values()) if (!p.bot) send(p.ws, { t: 'start', code: room.code });
  if (room.loop) clearInterval(room.loop);
  room.loop = setInterval(() => tickRoom(room), CFG.tickMs);
}

function tickRoom(room) {
  const m = room.match;
  if (!m) return;
  for (const p of room.players.values()) {
    if (p.bot) continue;
    const inp = p.input;
    if (inp) setInput(m, p.id, inp);
  }
  step(m, TICK);
  const events = drainEvents(m);
  room.snapAcc += TICK;
  const sendSnap = room.snapAcc >= SNAP_EVERY;
  if (sendSnap) room.snapAcc = 0;
  const snap = sendSnap ? snapshot(m) : null;
  for (const p of room.players.values()) {
    if (p.bot) continue;
    if (events.length) send(p.ws, { t: 'ev', e: events });
    if (snap) send(p.ws, { t: 'snap', s: snap });
  }
  if (m.over && !room.lastOver) {
    room.lastOver = true;
    if (m.winner && !String(m.winner.id).startsWith('bot')) {
      const nm = m.winner.name;
      wins.set(nm, (wins.get(nm) || 0) + 1);
      saveLb();
    }
    for (const p of room.players.values()) {
      if (p.bot) continue;
      const me = m.players.get(p.id);
      let placement = 0;
      if (me) placement = [...m.players.values()].filter((q) => q.state !== 'dead').length + (me.state === 'dead' ? 1 : 0);
      send(p.ws, { t: 'over', winner: m.winner ? m.winner.name : '', placement: me && me.state !== 'dead' ? 1 : placement });
    }
    stopRoom(room);
    setTimeout(() => {
      if (rooms.get(room.code) !== room) return;
      room.started = false;
      room.match = null;
      for (const p of [...room.players.values()]) if (p.bot) room.players.delete(p.id);
      broadcastLobby(room);
    }, 6000);
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.room = null;
  ws.playerId = null;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data.toString()); } catch (e) { return; }
    if (!msg || typeof msg.t !== 'string') return;
    const room = ws.room;

    if (msg.t === 'create') {
      const code = makeCode();
      const id = uid();
      const name = String(msg.name || 'لاعب').slice(0, 14);
      const r = { code, players: new Map(), host: id, match: null, started: false, loop: null, snapAcc: 0, bots: 0, lastOver: false, emptyAt: 0 };
      r.players.set(id, { id, name, ws, bot: false });
      rooms.set(code, r);
      ws.room = r; ws.playerId = id;
      send(ws, { t: 'joined', code, you: id, host: true });
      broadcastLobby(r);
      return;
    }

    if (msg.t === 'join') {
      const code = String(msg.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) { send(ws, { t: 'err', msg: 'مفيش غرفة بالكود دا', fatal: true }); return; }
      if (r.players.size >= MAX_PLAYERS) { send(ws, { t: 'err', msg: 'الغرفة مليانة', fatal: true }); return; }
      if (r.started) { send(ws, { t: 'err', msg: 'المباراة بدأت خلاص', fatal: true }); return; }
      const id = uid();
      const name = String(msg.name || 'لاعب').slice(0, 14);
      r.players.set(id, { id, name, ws, bot: false });
      ws.room = r; ws.playerId = id;
      send(ws, { t: 'joined', code, you: id, host: false });
      broadcastLobby(r);
      return;
    }

    if (!room) return;

    if (msg.t === 'input') {
      const p = room.players.get(ws.playerId);
      if (!p) return;
      p.input = { mx: msg.mx, mz: msg.mz, my: msg.my, fire: msg.fire, aim: msg.aim, jump: !!msg.jump, sprint: !!msg.sprint };
      return;
    }

    if (msg.t === 'start') {
      if (room.host !== ws.playerId) return;
      if (room.started) return;
      startMatch(room);
      return;
    }

    if (msg.t === 'addbot') {
      if (room.host !== ws.playerId || !room.match) return;
      addBot(room);
      return;
    }

    if (msg.t === 'lb') { send(ws, { t: 'lb', rows: topLb(10) }); return; }

    if (msg.t === 'leave') { cleanup(ws); return; }
  });

  ws.on('close', () => cleanup(ws));
  ws.on('error', () => {});
});

function cleanup(ws) {
  const room = ws.room;
  const id = ws.playerId;
  ws.room = null; ws.playerId = null;
  if (!room) return;
  room.players.delete(id);
  if (room.match) removePlayer(room.match, id);
  if (room.host === id) {
    const next = [...room.players.values()].find((p) => !p.bot);
    room.host = next ? next.id : null;
  }
  if (room.players.size === 0) { killRoom(room); return; }
  if (room.started) {
    const humans = [...room.players.values()].filter((p) => !p.bot);
    if (humans.length === 0) { killRoom(room); return; }
  }
  broadcastLobby(room);
}

setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  });
}, 30000);

setInterval(() => {
  for (const r of [...rooms.values()]) {
    if (r.players.size === 0) killRoom(r);
  }
}, 60000);

server.listen(PORT, () => {
  console.log('listening on ' + PORT + ' max players ' + MAX_PLAYERS);
});
