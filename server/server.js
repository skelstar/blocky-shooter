// Sky Arena server: serves the game and passes player updates between browsers.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const GAME = new URL('../index.html', import.meta.url);
const MAX_PLAYERS = 12;

const http = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/healthz') return res.end('ok');
  if (path !== '/' && path !== '/index.html') { res.writeHead(404); return res.end('Not found'); }
  try {
    const page = await readFile(GAME);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(page);
  } catch { res.writeHead(500); res.end('Game file missing'); }
});

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 2048 });
const players = new Map();              // socket -> {id, name, look, state}
let nextId = 1;

const send = (ws, msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
const others = (from, msg) => { for (const ws of players.keys()) if (ws !== from) send(ws, msg); };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => ws.terminate());

  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!isObject(m)) return;
    let p = players.get(ws);

    if (m.type === 'hello' && isObject(m.look)) {
      const name = String(m.name ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 16) || 'Player';
      if (!p) {
        if (players.size >= MAX_PLAYERS) { send(ws, { type: 'full' }); return ws.close(); }
        p = { id: nextId++, name, look: m.look, state: null };
        send(ws, { type: 'welcome', id: p.id, players: [...players.values()] });
        players.set(ws, p);
        console.log(`join ${p.id} ${name} (${players.size} online)`);
      }
      p.name = name; p.look = m.look;
      others(ws, { type: 'player', id: p.id, name, look: p.look, state: p.state });
    } else if (m.type === 'state' && p && isObject(m.state)) {
      p.state = m.state;
      others(ws, { type: 'state', id: p.id, state: m.state });
    }
  });

  ws.on('close', () => {
    const p = players.get(ws);
    if (!p) return;
    players.delete(ws);
    others(ws, { type: 'left', id: p.id });
    console.log(`left ${p.id} ${p.name} (${players.size} online)`);
  });
});

// Drop connections that stop answering (closed laptop, lost wifi)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 10000);

process.on('SIGTERM', () => process.exit(0));
http.listen(PORT, () => console.log(`Sky Arena on http://localhost:${PORT}`));
