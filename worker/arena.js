import { CFG, newMatch, addPlayer, removePlayer, setInput, step, drainEvents, snapshot } from './sim3d.mjs';
import { MAP, blockedAt } from './map3d.mjs';

const TICK = CFG.tickMs / 1000;
const SNAP_EVERY = 1 / CFG.snapHz;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PUBLIC_LOBBY_MS = 8000;
const PUBLIC_RESTART_MS = 9000;
const BOT_FILL = 10;

const BOT_NAMES = ['ظل', 'صقر', 'نمر', 'فهد', 'ذئب', 'عقرب', 'بركان', 'عاصفة', 'سهم', 'خنجر', 'صخرة', 'ريح', 'شبح', 'رعد', 'غيمة', 'نسر'];

function j(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' },
  });
}

export class Arena {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.rooms = new Map();
    this.wins = new Map();
    this.seq = 1;
    this.loop = null;
    this.lastSave = 0;
    state.blockConcurrencyWhile(async () => {
      try {
        const stored = await state.storage.get('wins');
        if (stored) for (const [k, v] of Object.entries(stored)) this.wins.set(k, Number(v) || 0);
      } catch (e) {}
    });
  }

  uid() { return 'p' + (this.seq++).toString(36) + Math.random().toString(36).slice(2, 6); }

  topLb(n = 10) {
    return [...this.wins.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, v]) => ({ name, wins: v }));
  }

  saveWins() {
    const now = Date.now();
    if (now - this.lastSave < 3000) return;
    this.lastSave = now;
    try { this.state.storage.put('wins', Object.fromEntries(this.wins)); } catch (e) {}
  }

  makeCode() {
    for (let i = 0; i < 200; i++) {
      let c = '';
      for (let k = 0; k < 4; k++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
    return 'R' + Math.floor(1000 + Math.random() * 9000);
  }

  makePublicCode() {
    for (let i = 1; i < 90; i++) {
      const c = 'PUB' + i;
      if (!this.rooms.has(c)) return c;
    }
    return this.makeCode();
  }

  humans(room) { return [...room.players.values()].filter((p) => !p.bot).length; }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/leaderboard') return j({ rows: this.topLb(10), rooms: this.rooms.size });
    if (url.pathname === '/stats') {
      let online = 0, playing = 0, rooms = 0;
      for (const r of this.rooms.values()) {
        const h = this.humans(r);
        if (h > 0) rooms++;
        online += h;
        if (r.started) playing += h;
      }
      return j({ online, playing, rooms });
    }
    if (req.headers.get('Upgrade') !== 'websocket') return j({ ok: true, hint: 'websocket at /ws' });
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.accept(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  accept(ws) {
    ws.accept();
    ws.room = null;
    ws.playerId = null;
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      this.onMessage(ws, msg);
    });
    const done = () => this.cleanup(ws);
    ws.addEventListener('close', done);
    ws.addEventListener('error', done);
  }

  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch (e) {}
  }

  lobbyState(room, you) {
    const players = [...room.players.values()].map((p) => ({ id: p.id, name: p.name, bot: p.bot, team: p.team || 0 }));
    return {
      t: 'lobby', code: room.code, host: room.host, you, players, max: CFG.maxPlayers,
      public: !!room.public, started: !!room.started, teamSize: room.teamSize || 1,
      startsIn: room.startAt ? Math.max(0, Math.round((room.startAt - Date.now()) / 1000)) : 0,
    };
  }

  broadcastLobby(room) {
    for (const p of room.players.values()) if (!p.bot && p.ws) this.send(p.ws, this.lobbyState(room, p.id));
  }

  newRoom(code, pub, teamSize) {
    const id = this.uid();
    const r = {
      code, players: new Map(), host: id, match: null, started: false,
      snapAcc: 0, bots: 0, lastOver: false, public: !!pub,
      teamSize: teamSize > 1 ? teamSize : 1, seatN: 0,
      startAt: pub ? Date.now() + PUBLIC_LOBBY_MS : 0,
    };
    this.rooms.set(code, r);
    return r;
  }

  nextTeam(room) {
    const n = room.seatN || 0;
    room.seatN = n + 1;
    return Math.floor(n / (room.teamSize || 1));
  }

  seat(ws, room, name) {
    const id = this.uid();
    room.players.set(id, { id, name: String(name || 'لاعب').slice(0, 14), ws, bot: false, team: this.nextTeam(room) });
    ws.room = room;
    ws.playerId = id;
    return id;
  }

  // a late joiner parachutes into the running round
  spawnLate(room, id) {
    const m = room.match;
    const p = addPlayer(m, { id, name: room.players.get(id).name, bot: false, team: room.players.get(id).team || 0 });
    if (!p) return;
    let spot = null;
    for (let i = 0; i < 120; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * Math.max(6, m.zone.r - 10);
      const x = m.zone.x + Math.cos(a) * r, z = m.zone.z + Math.sin(a) * r;
      if (Math.abs(x) > MAP.half - 4 || Math.abs(z) > MAP.half - 4) continue;
      if (blockedAt(x, z, 2)) continue;
      spot = { x, z };
      break;
    }
    if (!spot) spot = { x: m.zone.x, z: m.zone.z };
    p.x = spot.x; p.z = spot.z; p.y = 70; p.state = 'chute'; p.chuteT = 0;
  }

  onMessage(ws, msg) {
    if (!msg || typeof msg.t !== 'string') return;
    const room = ws.room;

    if (msg.t === 'quick') {
      const ts = msg.teamSize > 1 ? Number(msg.teamSize) : 1;
      let best = null, bestN = -1;
      for (const r of this.rooms.values()) {
        if (!r.public) continue;
        if ((r.teamSize || 1) !== ts) continue;
        const h = this.humans(r);
        if (h >= CFG.maxPlayers) continue;
        if (h > bestN) { bestN = h; best = r; }
      }
      let target = best;
      if (!target) target = this.newRoom(this.makePublicCode(), true, ts);
      const id = this.seat(ws, target, msg.name);
      const live = target.started && target.match && !target.match.over;
      if (live) this.spawnLate(target, id);
      this.send(ws, { t: 'joined', code: target.code, you: id, host: target.host === id, public: true, started: !!live });
      if (live) {
        this.send(ws, { t: 'start', code: target.code });
        this.send(ws, { t: 'snap', s: snapshot(target.match), e: [] });
      } else if (!target.startAt) target.startAt = Date.now() + PUBLIC_LOBBY_MS;
      this.broadcastLobby(target);
      this.ensureLoop();
      return;
    }

    if (msg.t === 'create') {
      const code = this.makeCode();
      const r = this.newRoom(code, false, msg.teamSize);
      const id = this.seat(ws, r, msg.name);
      r.host = id;
      this.send(ws, { t: 'joined', code, you: id, host: true, public: false, started: false });
      this.broadcastLobby(r);
      this.ensureLoop();
      return;
    }

    if (msg.t === 'join') {
      const code = String(msg.code || '').toUpperCase().trim();
      const r = this.rooms.get(code);
      if (!r) { this.send(ws, { t: 'err', msg: 'مفيش غرفة بالكود دا', fatal: true }); return; }
      if (this.humans(r) >= CFG.maxPlayers) { this.send(ws, { t: 'err', msg: 'الغرفة مليانة', fatal: true }); return; }
      const live = r.started && r.match && !r.match.over;
      if (live && !r.public) { this.send(ws, { t: 'err', msg: 'المباراة بدأت خلاص', fatal: true }); return; }
      const id = this.seat(ws, r, msg.name);
      if (live) {
        this.spawnLate(r, id);
        this.send(ws, { t: 'joined', code: r.code, you: id, host: r.host === id, public: !!r.public, started: true });
        this.send(ws, { t: 'start', code: r.code });
        this.send(ws, { t: 'snap', s: snapshot(r.match), e: [] });
      } else {
        this.send(ws, { t: 'joined', code: r.code, you: id, host: r.host === id, public: !!r.public, started: false });
      }
      this.broadcastLobby(r);
      this.ensureLoop();
      return;
    }

    if (!room) return;

    if (msg.t === 'input') {
      const p = room.players.get(ws.playerId);
      if (p) p.input = { mx: msg.mx, mz: msg.mz, fire: msg.fire, aim: msg.aim, jump: !!msg.jump, pick: !!msg.pick, sprint: !!msg.sprint, reload: !!msg.reload, swap: !!msg.swap };
      return;
    }
    if (msg.t === 'start') {
      if (room.host !== ws.playerId || room.started) return;
      this.startMatch(room);
      return;
    }
    if (msg.t === 'addbot') {
      if (room.host !== ws.playerId || !room.match) return;
      const id = 'bot' + (room.bots++);
      const nm = BOT_NAMES[room.bots % BOT_NAMES.length];
      const team = this.nextTeam(room);
      addPlayer(room.match, { id, name: nm, bot: true, team });
      room.players.set(id, { id, name: nm, ws: null, bot: true, team });
      this.broadcastLobby(room);
      return;
    }
    if (msg.t === 'lb') { this.send(ws, { t: 'lb', rows: this.topLb(10) }); return; }
    if (msg.t === 'leave') { this.cleanup(ws); return; }
  }

  startMatch(room) {
    if (this.humans(room) < 1) return;
    const m = newMatch();
    room.match = m;
    room.started = true;
    room.snapAcc = 0;
    room.lastOver = false;
    room.startAt = 0;
    for (const [id, p] of [...room.players]) if (p.bot) room.players.delete(id);
    for (const p of room.players.values()) addPlayer(m, { id: p.id, name: p.name, bot: false, team: p.team || 0 });
    if (room.public) {
      let total = room.players.size;
      while (total < BOT_FILL) {
        const id = 'bot' + (room.bots++);
        const nm = BOT_NAMES[room.bots % BOT_NAMES.length];
        const team = Math.floor(total / (room.teamSize || 1));
        addPlayer(m, { id, name: nm, bot: true, team });
        room.players.set(id, { id, name: nm, ws: null, bot: true, team });
        total++;
      }
    }
    for (const p of room.players.values()) if (!p.bot && p.ws) this.send(p.ws, { t: 'start', code: room.code });
    this.broadcastLobby(room);
    this.ensureLoop();
  }

  ensureLoop() {
    if (this.loop) return;
    this.loop = setInterval(() => this.tickAll(), CFG.tickMs);
  }

  stopLoopIfIdle() {
    const active = [...this.rooms.values()].some((r) => this.humans(r) > 0);
    if (!active && this.loop) { clearInterval(this.loop); this.loop = null; }
  }

  tickAll() {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      if (room.match && room.started) this.tickRoom(room);
      else if (room.public && room.startAt && now >= room.startAt && this.humans(room) > 0) this.startMatch(room);
    }
    this.stopLoopIfIdle();
  }

  tickRoom(room) {
    const m = room.match;
    for (const p of room.players.values()) {
      if (p.bot || !p.input) continue;
      setInput(m, p.id, p.input);
    }
    step(m, TICK);
    const events = drainEvents(m);
    room.snapAcc += TICK;
    const doSnap = room.snapAcc >= SNAP_EVERY;
    if (doSnap) room.snapAcc = 0;
    const snap = doSnap ? snapshot(m) : null;
    for (const p of room.players.values()) {
      if (p.bot || !p.ws) continue;
      if (events.length) this.send(p.ws, { t: 'ev', e: events });
      if (snap) this.send(p.ws, { t: 'snap', s: snap });
    }
    if (m.over && !room.lastOver) {
      room.lastOver = true;
      const winner = m.winner;
      if (winner && !String(winner.id).startsWith('bot')) {
        this.wins.set(winner.name, (this.wins.get(winner.name) || 0) + 1);
        this.saveWins();
      }
      const standing = [...m.players.values()].filter((q) => q.state !== 'dead').length;
      for (const p of room.players.values()) {
        if (p.bot || !p.ws) continue;
        const me = m.players.get(p.id);
        const alive = me && me.state !== 'dead';
        this.send(p.ws, {
          t: 'over', winner: winner ? winner.name : '', youWon: !!(winner && winner.id === p.id),
          placement: alive ? 1 : standing + 1,
          kills: me ? me.kills : 0, dmg: me ? Math.round(me.dmgDone) : 0,
          survived: Math.round(m.time), nextIn: room.public ? Math.round(PUBLIC_RESTART_MS / 1000) : 0,
        });
      }
      room.started = false;
      room.match = null;
      if (room.public) room.startAt = Date.now() + PUBLIC_RESTART_MS;
      setTimeout(() => {
        if (this.rooms.get(room.code) !== room) return;
        for (const p of [...room.players.values()]) if (p.bot) room.players.delete(p.id);
        this.broadcastLobby(room);
      }, 1200);
    }
  }

  cleanup(ws) {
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
    if (this.humans(room) === 0) {
      this.rooms.delete(room.code);
      room.match = null; room.started = false;
      this.stopLoopIfIdle();
      return;
    }
    this.broadcastLobby(room);
  }
}
