import WebSocket from 'ws';
const URL = process.argv[2];
const N = Number(process.argv[3] || 15);
const DUR = Number(process.argv[4] || 12000);
let code = '';
const cs = [];

function mk(i) {
  return new Promise((res) => {
    const st = { i, snaps: 0, bytes: 0, gaps: [], id: null, started: false, over: null, alive: null, players: 0 };
    const ws = new WebSocket(URL);
    const to = setTimeout(() => { console.log('timeout', i); res({ ws, st }); }, 10000);
    ws.on('open', () => ws.send(JSON.stringify(i === 0 ? { t: 'create', name: 'C' + i } : { t: 'join', code, name: 'C' + i })));
    ws.on('message', (d) => {
      st.bytes += d.length;
      const m = JSON.parse(d.toString());
      if (m.t === 'joined') { st.id = m.you; code = m.code; clearTimeout(to); res({ ws, st }); }
      if (m.t === 'err') { console.log('err', i, m.msg); clearTimeout(to); res({ ws, st }); }
      if (m.t === 'start') st.started = true;
      if (m.t === 'snap') {
        st.snaps++;
        const now = Date.now();
        if (st.last) st.gaps.push(now - st.last);
        st.last = now;
        st.alive = m.s.alive; st.players = m.s.p.length;
        if (Math.random() < 0.4) ws.send(JSON.stringify({ t: 'input', mx: Math.random() * 2 - 1, my: Math.random() * 2 - 1, fire: Math.random() < 0.6, aim: Math.random() * 6.28 }));
      }
      if (m.t === 'over') st.over = m;
    });
    ws.on('error', (e) => { console.log('wserr', i, e.message); clearTimeout(to); res({ ws, st }); });
  });
}

for (let i = 0; i < N; i++) { cs.push(await mk(i)); await new Promise((r) => setTimeout(r, 120)); }
const joined = cs.filter((c) => c.st.id).length;
console.log('joined', joined, 'code', code);
cs[0].ws.send(JSON.stringify({ t: 'start' }));
await new Promise((r) => setTimeout(r, DUR));
const snaps = cs.map((c) => c.st.snaps).filter((n) => n > 0);
const gaps = cs.flatMap((c) => c.st.gaps).sort((a, b) => a - b);
const pct = (q) => gaps.length ? gaps[Math.floor(gaps.length * q)] : 0;
const last = cs[0].st;
console.log(JSON.stringify({
  joined, started: cs.filter((c) => c.st.started).length,
  playersInMatch: last.players, aliveNow: last.alive,
  snapshots: { min: Math.min(...snaps), max: Math.max(...snaps), avg: Math.round(snaps.reduce((a, b) => a + b, 0) / snaps.length) },
  gapMs: { p50: pct(0.5), p95: pct(0.95), max: gaps[gaps.length - 1] || 0 },
  kbPerClient: Math.round(cs.reduce((a, c) => a + c.st.bytes, 0) / cs.length / 1024),
  overs: cs.filter((c) => c.st.over).length,
}, null, 1));
cs.forEach((c) => { try { c.ws.close(); } catch (e) {} });
process.exit(0);
