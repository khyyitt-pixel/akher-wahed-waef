import WebSocket from 'ws';
const ws = new WebSocket('wss://akher-wahed-waef.khyyitt.workers.dev/ws');
const t0 = Date.now();
ws.on('open', () => { console.log('open', Date.now()-t0); ws.send(JSON.stringify({t:'create', name:'dbg'})); });
ws.on('message', d => { console.log('msg', Date.now()-t0, d.toString().slice(0,300)); });
ws.on('error', e => console.log('err', e.message));
ws.on('close', (c,r) => console.log('close', c, r.toString()));
ws.on('unexpected-response', (req,res) => console.log('unexpected', res.statusCode));
setTimeout(()=>{ console.log('timeout'); process.exit(0); }, 12000);
