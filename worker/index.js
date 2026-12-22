import { Arena } from './arena.js';

export { Arena };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const id = env.ARENA.idFromName('arena-main');
    const stub = env.ARENA.get(id);
    if (url.pathname === '/ws') return stub.fetch(request);
    if (url.pathname === '/api/leaderboard') {
      return stub.fetch(new Request('https://arena/leaderboard', { headers: request.headers }));
    }
    if (url.pathname === '/api/stats') {
      return stub.fetch(new Request('https://arena/stats', { headers: request.headers }));
    }
    if (url.pathname === '/health') return new Response('ok');
    return new Response('akher-wahed-waef server. websocket: /ws', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
};
