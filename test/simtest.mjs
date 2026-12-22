import { newMatch, addPlayer, setInput, step, drainEvents, snapshot, CFG } from '../sim.mjs';

const m = newMatch();
addPlayer(m, { id: 'me', name: 'أنا' });
for (let i = 0; i < 9; i++) addPlayer(m, { id: 'b' + i, name: 'بوت' + i, bot: true });

const counts = {};
let hits = 0, downs = 0, kills = 0, shots = 0;
const dt = CFG.tickMs / 1000;
let t = 0;
let snapsBytes = 0;
let snapN = 0;
while (!m.over && t < 200) {
  const me = m.players.get('me');
  if (me && me.state === 'alive') {
    let best = null, bd = 1e9;
    for (const p of m.players.values()) {
      if (p.id === 'me' || p.state === 'dead') continue;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) {
      const a = Math.atan2(best.y - me.y, best.x - me.x);
      setInput(m, 'me', { mx: bd > 250 ? Math.cos(a) : 0, my: bd > 250 ? Math.sin(a) : 0, fire: bd < 600, aim: a });
    } else setInput(m, 'me', { mx: 0, my: 0, fire: false });
  }
  step(m, dt);
  for (const e of drainEvents(m)) {
    counts[e.t] = (counts[e.t] || 0) + 1;
    if (e.t === 'hit') hits++;
    if (e.t === 'down') downs++;
    if (e.t === 'kill') kills++;
    if (e.t === 'shoot') shots++;
  }
  if (Math.abs(t * 1000 % 100) < 51) { snapsBytes += JSON.stringify(snapshot(m)).length; snapN++; }
  t += dt;
}
const s = snapshot(m);
console.log(JSON.stringify({
  simSeconds: +t.toFixed(1), over: m.over, winner: m.winner ? m.winner.name : null,
  events: counts, hits, downs, kills, shots,
  snapshotKB: snapN ? +(snapsBytes / snapN / 1024).toFixed(2) : 0,
  players: s.p.length, bodies: s.d.length, blood: s.bl.length, alive: s.alive,
  states: [...m.players.values()].map(p => p.name + ':' + p.state + ':' + p.kills),
}, null, 1));
