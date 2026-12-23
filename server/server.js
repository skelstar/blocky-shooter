// Blocky Shooter server: serves the game and passes player updates between browsers.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const GAME = new URL('../index.html', import.meta.url);
const MAX_PLAYERS = 12;
// Match rules. The server owns health and score so every browser agrees.
const WIN_AT = 5, RESPAWN_MS = 3000, SHIELD_MS = 2000, RESET_MS = 6000;
// Health lost per hit, by body part. A headshot is always fatal.
const DAMAGE = { head: 100, torso: 10, armL: 5, armR: 5, legL: 5, legR: 5 };
const ARM_HITS = 2;                     // hits before an arm comes off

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
const players = new Map();              // socket -> {id, name, look, state, hp, kills, dead, ...}
let nextId = 1, winner = null;

const send = (ws, msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
const others = (from, msg) => { for (const ws of players.keys()) if (ws !== from) send(ws, msg); };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const all = (msg) => others(null, msg);
const isPoint = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const view = ({ id, name, look, state, hp, kills, dead, hurt }) => ({ id, name, look, state, hp, kills, dead, hurt });
const stats = (p) => all({ type: 'stats', id: p.id, hp: p.hp, kills: p.kills, dead: p.dead, hurt: p.hurt });

/** Full health and no injuries. */
function heal(p) {
  p.hp = 100; p.armHits = { armL: 0, armR: 0 };
  p.hurt = { torso: false, armL: false, armR: false, legL: false, legR: false };   // arms: true = gone
}

function spawn(p) {
  clearTimeout(p.timer);
  heal(p); p.dead = false; p.safeUntil = Date.now() + SHIELD_MS;
  stats(p); all({ type: 'spawn', id: p.id });
}
function newMatch() {
  winner = null;
  for (const p of players.values()) { p.kills = 0; spawn(p); }
  all({ type: 'reset' });
}
function hit(from, to, zone) {
  const now = Date.now();
  if (winner || !to || to === from || from.dead || to.dead || !from.state?.in || !to.state?.in) return;
  if (now < to.safeUntil || now - from.lastHit < 60) return;
  if (!Object.hasOwn(DAMAGE, zone)) zone = 'torso';
  if (to.hurt[zone] && zone.startsWith('arm')) return;     // that arm is already gone
  from.lastHit = now;
  to.hp = Math.max(0, to.hp - DAMAGE[zone]);
  if (zone in to.armHits) to.hurt[zone] = ++to.armHits[zone] >= ARM_HITS;
  else if (zone in to.hurt) to.hurt[zone] = true;
  if (to.hp > 0) return stats(to);
  to.dead = true; from.kills++;
  stats(to); stats(from); all({ type: 'down', id: to.id, by: from.id, head: zone === 'head' });
  if (from.kills >= WIN_AT) {
    winner = from.id; all({ type: 'win', id: from.id });
    setTimeout(newMatch, RESET_MS);
  } else to.timer = setTimeout(() => { if (!winner) spawn(to); }, RESPAWN_MS);
}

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
        p = { id: nextId++, name, look: m.look, state: null, kills: 0, dead: false, safeUntil: 0, lastHit: 0, lastShot: 0 };
        heal(p);
        send(ws, { type: 'welcome', id: p.id, players: [...players.values()].map(view) });
        players.set(ws, p);
        console.log(`join ${p.id} ${name} (${players.size} online)`);
      }
      p.name = name; p.look = m.look;
      others(ws, { type: 'player', ...view(p) });
    } else if (m.type === 'state' && p && isObject(m.state)) {
      if (m.state.in && !p.state?.in) p.safeUntil = Date.now() + SHIELD_MS;   // just dropped in
      p.state = m.state;
      others(ws, { type: 'state', id: p.id, state: m.state });
    } else if (m.type === 'shot' && p && !p.dead && isPoint(m.from) && isPoint(m.to) && !(p.hurt.armL && p.hurt.armR) && Date.now() - p.lastShot > 80) {
      p.lastShot = Date.now(); p.safeUntil = 0;           // shooting gives up the spawn shield
      others(ws, { type: 'shot', id: p.id, from: m.from, to: m.to });
    } else if (m.type === 'hit' && p) {
      hit(p, [...players.values()].find((q) => q.id === m.id), m.zone);
    }
  });

  ws.on('close', () => {
    const p = players.get(ws);
    if (!p) return;
    clearTimeout(p.timer);
    players.delete(ws);
    others(ws, { type: 'left', id: p.id });
    if (players.size < 2) for (const q of players.values()) { q.kills = 0; if (!q.dead) heal(q); stats(q); }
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
http.listen(PORT, () => console.log(`Blocky Shooter on http://localhost:${PORT}`));
