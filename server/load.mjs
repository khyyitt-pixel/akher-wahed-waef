import WebSocket from 'ws';

const URL = process.argv[2] || 'ws://127.0.0.1:8080/ws';
const N = Number(process.argv[3] || 15);
const DURATION = Number(process.argv[4] || 8000);
const bots = process.argv[5] === 'bots';

function client(i) {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL);
    const st = { i, snaps: 0, events: 0, bytes: 0, joined: false, started: false, over: null, id: null, kills: 0, lastSnapAt: 0, gaps: [], hp: 100, alive: true };
    ws.on('open', () => {
      ws.send(JSON.stringify({ t: i === 0 ? 'create' : 'join', name: 'C' + i, code: global.code }));
    });
    ws.on('message', (d) => {
      st.bytes += d.length;
      const m = JSON.parse(d.toString());
      if (m.t === 'joined') { st.joined = true; st.id = m.you; if (m.code) global.code = m.code; resolve({ ws, st }); }
      if (m.t === 'lobby' && i === 0 && m.players.length === N) { if (bots) ws.send(JSON.stringify({ t: 'addbot' })); }
      if (m.t === 'lobby' && i === 0 && m.players.length >= 2) {
        setTimeout(() => ws.send(JSON.stringify({ t: 'start' })), 400);
      }
      if (m.t === 'start') { st.started = true; }
      if (m.t === 'snap') {
        st.snaps++;
        const now = Date.now();
        if (st.lastSnapAt) st.gaps.push(now - st.lastSnapAt);
        st.lastSnapAt = now;
        const mine = m.s.p.find((p) => p[0] === st.id);
        if (mine) { st.hp = mine[3]; st.alive = mine[4] !== 2; }
        st.aliveCount = m.s.alive;
        st.players = m.s.p.length;
        if (Math.random() < 0.25) ws.send(JSON.stringify({ t: 'input', mx: Math.random() * 2 - 1, my: Math.random() * 2 - 1, fire: Math.random() < 0.5, aim: Math.random() * 6.28 }));
      }
      if (m.t === 'over') { st.over = m; }
    });
    ws.on('error', (e) => { st.err = e.message; resolve({ ws, st }); });
  });
}

global.code = '';
const first = await client(0);
await new Promise((r) => setTimeout(r, 300));
const rest = [];
for (let i = 1; i < N; i++) rest.push(await client(i));
const all = [first, ...rest];
await new Promise((r) => setTimeout(r, DURATION));

const started = all.filter((c) => c.st.started).length;
const snaps = all.map((c) => c.st.snaps);
const totalBytes = all.reduce((a, c) => a + c.st.bytes, 0);
const allGaps = all.flatMap((c) => c.st.gaps);
allGaps.sort((a, b) => a - b);
const p = (q) => allGaps.length ? allGaps[Math.floor(allGaps.length * q)] : 0;
const last = all[0].st;
console.log(JSON.stringify({
  clients: N, joined: all.filter((c) => c.st.joined).length, started,
  playersInMatch: last.players, aliveNow: last.aliveCount,
  snapshotsEach: { min: Math.min(...snaps), max: Math.max(...snaps) },
  snapGapMs: { p50: p(0.5), p95: p(0.95), max: allGaps[allGaps.length - 1] || 0 },
  bytesPerClient: Math.round(totalBytes / N), totalKB: Math.round(totalBytes / 1024),
  overs: all.filter((c) => c.st.over).length,
}, null, 1));
all.forEach((c) => { try { c.ws.close(); } catch (e) {} });
process.exit(0);
