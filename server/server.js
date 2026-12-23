// Blocky Shooter server: serves the game and passes player updates between browsers.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { makeBot, placeBot, thinkBot, canSee } from './bots.js';

const PORT = Number(process.env.PORT) || 3000;
const GAME = new URL('../index.html', import.meta.url);
const SOUNDS = new URL('../sounds/', import.meta.url);      // sound files and manifest.json; see sounds/README.md
const SOUND_TYPES = { '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.json': 'application/json' };
const MAX_PLAYERS = 12;
// Match rules. The server owns health and score so every browser agrees.
const WIN_AT = 5, RESPAWN_MS = 3000, SHIELD_MS = 2000, RESET_MS = 6000;
// Health lost per hit, by body part. A headshot is always fatal.
const DAMAGE = { head: 100, torso: 10, armL: 5, armR: 5, legL: 5, legR: 5 };
const ARM_HITS = 2, ARM_ZONES = ['armL', 'armR'];                     // hits before an arm comes off
const TEAM_WIN_AT = 10, MAX_BOTS = 6, TICK_MS = 66;
// Heal boxes: stand within HEAL_RANGE of one to gain HEAL_AMOUNT health every HEAL_MS.
// Reaching full health grows back lost arms. KEEP IN STEP with HEAL_BOXES in index.html and ARENA in bots.js.
const HEAL_BOXES = [[0, 31], [31, -2], [-31, 2], [-6, -17], [17, -31]];
const HEAL_RANGE = 2.4, HEAL_AMOUNT = 3, HEAL_MS = 500;
// Grenades: everyone starts each life with MAX_NADES. Standing within SUPPLY_RANGE of a supply box
// gives one back every SUPPLY_MS (three in about five seconds). KEEP IN STEP with SUPPLY_BOXES in index.html and ARENA in bots.js.
const MAX_NADES = 3, SUPPLY_RANGE = 2.4, SUPPLY_MS = 1667;
const SUPPLY_BOXES = [[9, 0], [-9, 0], [0, 16], [0, -16]];
// Grenades: damage is NADE_DAMAGE at the centre, falling to nothing at NADE_RADIUS, and cover blocks it.
// KEEP NADE_RADIUS IN STEP with NADE.radius in index.html.
const NADE_RADIUS = 6, NADE_DAMAGE = 120, NADE_GAP_MS = 900, NADE_LIFE_MS = 5000, NADE_MAX_LIVE = 3, NADE_MAX_SPEED = 40;

const http = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/healthz') return res.end('ok');
  if (path.startsWith('/sounds/')) {
    // One plain file name from the sounds folder (no slashes, no leading dot), and only sound or manifest types
    const file = path.slice('/sounds/'.length), type = SOUND_TYPES[file.slice(file.lastIndexOf('.'))];
    if (!type || !/^\w[\w.-]*$/.test(file)) { res.writeHead(404); return res.end('Not found'); }
    try {
      const data = await readFile(new URL(file, SOUNDS));
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
      return res.end(data);
    } catch { res.writeHead(404); return res.end('Not found'); }
  }
  if (path !== '/' && path !== '/index.html') { res.writeHead(404); return res.end('Not found'); }
  try {
    const page = await readFile(GAME);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(page);
  } catch { res.writeHead(500); res.end('Game file missing'); }
});

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 2048 });
const players = new Map();              // socket -> {id, name, look, state, hp, kills, dead, ...}
let nextId = 1, winner = null, resetTimer = null;
// 'ffa' = everyone for themselves. 'team' = all the people against the bots.
let mode = 'ffa', botCount = 3, bots = [], score = { humans: 0, bots: 0 };
const humans = () => [...players.values()];
const everyone = () => [...players.values(), ...bots];

const send = (ws, msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
const others = (from, msg) => { for (const ws of players.keys()) if (ws !== from) send(ws, msg); };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const all = (msg) => others(null, msg);
const isPoint = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const view = ({ id, name, look, state, hp, kills, dead, hurt, bot, grenades }) => ({ id, name, look, state, hp, kills, dead, hurt, bot, grenades });
const stats = (p) => all({ type: 'stats', id: p.id, hp: p.hp, kills: p.kills, dead: p.dead, hurt: p.hurt, grenades: p.grenades });

/** Full health and no injuries. */
function heal(p) {
  p.hp = 100; p.armHits = { armL: 0, armR: 0 };
  p.hurt = { torso: false, armL: false, armR: false, legL: false, legR: false };   // arms: true = gone
}

const match = () => ({ type: 'mode', mode, bots: botCount, score, winAt: mode === 'team' ? TEAM_WIN_AT : WIN_AT });

function spawn(p) {
  clearTimeout(p.timer);
  heal(p); p.dead = false; p.safeUntil = Date.now() + SHIELD_MS; p.grenades = MAX_NADES;
  if (p.bot) { placeBot(p, humans()); all({ type: 'state', id: p.id, state: p.state }); }
  stats(p); all({ type: 'spawn', id: p.id });
}
function newMatch() {
  clearTimeout(resetTimer);
  winner = null; score = { humans: 0, bots: 0 };
  for (const p of everyone()) { p.kills = 0; spawn(p); }
  all(match()); all({ type: 'reset' });
}
function setMode(next, count) {
  mode = next; botCount = count;
  const wanted = mode === 'team' ? botCount : 0;
  while (bots.length > wanted) { const p = bots.pop(); clearTimeout(p.timer); all({ type: 'left', id: p.id }); }
  while (bots.length < wanted) {
    const p = makeBot(nextId++, bots.length);
    heal(p); placeBot(p, humans()); bots.push(p);
    all({ type: 'player', ...view(p) });
  }
  newMatch();
}
function hit(from, to, zone) {
  const now = Date.now();
  if (winner || !to || to === from || from.dead || to.dead || !from.state?.in || !to.state?.in) return;
  if (mode === 'team' && !from.bot === !to.bot) return;    // no friendly fire
  if (now < to.safeUntil || now - from.lastHit < 60) return;
  if (!Object.hasOwn(DAMAGE, zone)) zone = 'torso';
  if (to.hurt[zone] && zone.startsWith('arm')) return;     // that arm is already gone
  from.lastHit = now;
  strike(from, to, DAMAGE[zone], zone);
}

/** Take health off someone, and handle injuries, kills and the end of the match. */
function strike(from, to, amount, zone) {
  to.hp = Math.max(0, to.hp - amount);
  if (zone === 'blast') {                                  // big blasts wind you and can take an arm
    if (amount >= 20) to.hurt.torso = true;
    const arms = ARM_ZONES.filter((a) => !to.hurt[a]);
    if (amount >= 35 && arms.length) { const a = arms[Math.floor(Math.random() * arms.length)]; to.hurt[a] = true; to.armHits[a] = ARM_HITS; }
  } else if (zone in to.armHits) to.hurt[zone] = ++to.armHits[zone] >= ARM_HITS;
  else if (zone in to.hurt) to.hurt[zone] = true;
  if (to.hp > 0) return stats(to);
  to.dead = true;
  const suicide = from === to, team = from.bot ? 'bots' : 'humans';
  if (!suicide) { from.kills++; if (mode === 'team') score[team]++; }
  stats(to); stats(from); all({ type: 'down', id: to.id, by: from.id, head: zone === 'head' }); all(match());
  if (!suicide && (mode === 'team' ? score[team] >= TEAM_WIN_AT : from.kills >= WIN_AT)) {
    winner = from.id; all({ type: 'win', id: from.id, team: mode === 'team' ? team : null });
    resetTimer = setTimeout(newMatch, RESET_MS);
  } else to.timer = setTimeout(() => { if (!winner) spawn(to); }, RESPAWN_MS);
}

/** A grenade goes off at pos. Everyone in range and in the open takes damage, including the thrower. */
function blast(from, pos) {
  const [bx, by, bz] = pos, now = Date.now();
  if (winner || Math.abs(bx) > 45 || Math.abs(bz) > 45 || by < -5 || by > 40) return;
  const centre = { x: bx, y: by + .2, z: bz };
  for (const to of everyone()) {
    const s = to.state;
    if (winner) break;
    if (to.dead || !s?.in || now < to.safeUntil) continue;
    if (mode === 'team' && to !== from && !from.bot === !to.bot) continue;    // no friendly fire (your own grenade still hurts you)
    const dist = Math.hypot(s.x - bx, s.y + 1 - by, s.z - bz);
    if (dist >= NADE_RADIUS) continue;
    if (dist > 1.2 && !canSee(centre, { x: s.x, y: s.y + 1, z: s.z })) continue;
    strike(from, to, Math.round(NADE_DAMAGE * (1 - dist / NADE_RADIUS)), 'blast');
  }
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
        p = { id: nextId++, name, look: m.look, state: null, kills: 0, dead: false, safeUntil: 0, lastHit: 0, lastShot: 0, grenades: MAX_NADES };
        heal(p);
        send(ws, { type: 'welcome', id: p.id, players: everyone().map(view) });
        send(ws, match());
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
    } else if (m.type === 'nade' && p && !p.dead && p.state?.in && isPoint(m.from) && isPoint(m.vel) && !(p.hurt.armL && p.hurt.armR)) {
      const now = Date.now();
      p.nades = (p.nades ?? []).filter((t) => t > now);
      if (!(p.grenades > 0) || now - (p.lastNade ?? 0) < NADE_GAP_MS || p.nades.length >= NADE_MAX_LIVE || Math.hypot(...m.vel) > NADE_MAX_SPEED) return;
      p.grenades--; stats(p);
      p.lastNade = now; p.safeUntil = 0; p.nades.push(now + NADE_LIFE_MS);   // throwing gives up the spawn shield
      others(ws, { type: 'nade', id: p.id, from: m.from, vel: m.vel, fuse: Math.min(5, Math.max(0, Number(m.fuse) || 0)) });
    } else if (m.type === 'boom' && p && isPoint(m.pos)) {
      const now = Date.now();
      p.nades = (p.nades ?? []).filter((t) => t > now);
      if (!p.nades.length) return;                           // nothing of theirs is in the air
      p.nades.shift();
      others(ws, { type: 'boom', id: p.id, pos: m.pos });
      blast(p, m.pos);
    } else if (m.type === 'hit' && p) {
      hit(p, everyone().find((q) => q.id === m.id), m.zone);
    } else if (m.type === 'mode' && p && (m.mode === 'ffa' || m.mode === 'team') && Number.isInteger(m.bots)) {
      const count = Math.min(MAX_BOTS, Math.max(1, m.bots));
      if (m.mode !== mode || count !== botCount) setMode(m.mode, count);
    }
  });

  ws.on('close', () => {
    const p = players.get(ws);
    if (!p) return;
    clearTimeout(p.timer);
    players.delete(ws);
    others(ws, { type: 'left', id: p.id });
    if (!players.size) setMode('ffa', botCount);            // the last person has gone: put the bots away
    else if (everyone().length < 2) for (const q of players.values()) { q.kills = 0; if (!q.dead) heal(q); stats(q); }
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

// Run the bots
setInterval(() => {
  if (!players.size) return;
  const people = humans();
  for (const bot of bots) {
    if (bot.dead || winner) continue;
    const shot = thinkBot(bot, people, TICK_MS / 1000);
    all({ type: 'state', id: bot.id, state: bot.state });
    if (!shot) continue;
    bot.safeUntil = 0;
    all({ type: 'shot', id: bot.id, from: shot.from, to: shot.to });
    if (shot.target) hit(bot, shot.target, shot.zone);
  }
}, TICK_MS);

// Heal boxes
setInterval(() => {
  if (winner) return;
  for (const p of everyone()) {
    const s = p.state;
    if (p.dead || !s?.in || p.hp >= 100 && !p.hurt.armL && !p.hurt.armR) continue;
    if (!HEAL_BOXES.some(([x, z]) => Math.hypot(s.x - x, s.z - z) < HEAL_RANGE && s.y > -.5 && s.y < 2.5)) continue;
    p.hp = Math.min(100, p.hp + HEAL_AMOUNT);
    if (p.hp >= 100) heal(p);                               // fully healed: arms and everything else come back
    stats(p);
  }
}, HEAL_MS);

// Supply boxes
setInterval(() => {
  if (winner) return;
  const now = Date.now();
  for (const p of humans()) {
    const s = p.state;
    const near = !p.dead && s?.in && p.grenades < MAX_NADES &&
      SUPPLY_BOXES.some(([x, z]) => Math.hypot(s.x - x, s.z - z) < SUPPLY_RANGE && s.y > -.5 && s.y < 2.5);
    if (!near) { p.nextSupply = 0; continue; }               // the clock restarts whenever you step away
    if (!p.nextSupply) p.nextSupply = now + SUPPLY_MS;
    else if (now >= p.nextSupply) { p.grenades++; p.nextSupply = now + SUPPLY_MS; stats(p); }
  }
}, 100);

process.on('SIGTERM', () => process.exit(0));
http.listen(PORT, () => console.log(`Blocky Shooter on http://localhost:${PORT}`));
