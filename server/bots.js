// Computer-controlled opponents. They live on the server and only use the ground floor.

/* The parts of the arena that matter to bots, as [x, z, width, depth, top, bottom].
   KEEP IN STEP with section 4 (Arena) of index.html. */
export const ARENA = [
  // Centre plateau, the blocks on it and its two ramps
  [0, 0, 12, 10, 2.4], [-4.8, 0, 1, 4, 3.45], [4.8, 0, 1, 4, 3.45], [0, 8.5, 5, 7, 1.2], [0, -8.5, 5, 7, 1.2],
  // Side lookouts and their ramps
  [26, 14, 8, 8, 3], [26, 22, 4, 8, 1.5], [-26, -16, 8, 8, 3], [-26, -8, 4, 8, 1.5],
  // High platforms: bots walk underneath, but these stop bolts
  [-16, -4, 8, 7, 8, 7.2], [16, -4, 8, 7, 8, 7.2], [0, -27, 11, 6, 8.6, 7.8],
  // Cover
  [-9, 17, 4.5, 1.2, 1.05], [9, 17, 4.5, 1.2, 1.05], [-20, 21, 3, 3, 2], [-17, 21, 3, 2, 1], [-13, 27, 1.2, 5, 1.05], [13, 27, 1.2, 5, 1.05],
  [13, -14, 3, 3, 1.4], [-12, -15, 5, 1.2, 1.05], [23, -21, 4, 4, 2.2], [20, -21, 2, 3, 1.05], [24, -9, 1.2, 5, 1.05],
  [-25, 6, 5, 1.2, 1.05], [-20, -26, 1.2, 5, 1.05], [12, 10, 2, 2, 1.4], [-12, 10, 2, 2, 1.4],
  // Heal boxes
  [0, 31, 1.4, 1.4, 1.1], [31, -2, 1.4, 1.4, 1.1], [-31, 2, 1.4, 1.4, 1.1], [-6, -17, 1.4, 1.4, 1.1], [17, -31, 1.4, 1.4, 1.1],
  // Supply boxes
  [9, 0, 1.4, 1.4, 1.1], [-9, 0, 1.4, 1.4, 1.1], [0, 16, 1.4, 1.4, 1.1], [0, -16, 1.4, 1.4, 1.1],
  // Pillars
  [10, -23, 2.2, 2.2, 5.5], [-10, -23, 2.2, 2.2, 5.5], [30.5, 30.5, 3.4, 3.4, 9], [-30.5, 30.5, 3.4, 3.4, 9],
  [30.5, -30.5, 3.4, 3.4, 9], [-30.5, -30.5, 3.4, 3.4, 9]
].map(([x, z, w, d, top, bottom = 0]) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: bottom, y1: top }));

/* ---------- Getting around: a grid of 1 x 1 squares ---------- */
const HALF = 34, SIZE = HALF * 2, BODY = .45;     // under half a square, so square centres never sit on an edge
const solidAt = (x, z) => Math.abs(x) > HALF - BODY || Math.abs(z) > HALF - BODY ||
  ARENA.some(b => b.y0 === 0 && x > b.x0 - BODY && x < b.x1 + BODY && z > b.z0 - BODY && z < b.z1 + BODY);
const cellOf = (x, z) => Math.min(SIZE - 1, Math.max(0, Math.floor(x + HALF))) + SIZE * Math.min(SIZE - 1, Math.max(0, Math.floor(z + HALF)));
const centre = (c) => ({ x: c % SIZE - HALF + .5, z: Math.floor(c / SIZE) - HALF + .5 });
const open = Array.from({ length: SIZE * SIZE }, (_, c) => !solidAt(centre(c).x, centre(c).z));

/** Does the line a -> b pass through a box? Each axis is [start, change, low, high]. */
function crosses(...axes) {
  let near = 0, far = 1;
  for (const [o, v, lo, hi] of axes) {
    if (Math.abs(v) < 1e-8) { if (o <= lo || o >= hi) return false; continue; }
    const t0 = (lo - o) / v, t1 = (hi - o) / v;
    near = Math.max(near, Math.min(t0, t1)); far = Math.min(far, Math.max(t0, t1));
    if (near >= far) return false;
  }
  return true;
}

/** Can a bot walk in a straight line from a to b? */
const clearWalk = (a, b) => !solidAt(b.x, b.z) &&
  !ARENA.some(k => k.y0 === 0 && crosses([a.x, b.x - a.x, k.x0 - BODY, k.x1 + BODY], [a.z, b.z - a.z, k.z0 - BODY, k.z1 + BODY]));

/** The next point to walk toward on the shortest way to `goal` (breadth-first search). */
export function nextStep(from, goal) {
  if (clearWalk(from, goal)) return goal;
  const start = cellOf(from.x, from.z), end = cellOf(goal.x, goal.z);
  const came = new Int32Array(SIZE * SIZE).fill(-1), queue = [start];
  came[start] = start;
  let best = start, bestGap = Infinity;             // if the goal is up on something, get as close as we can
  const target = centre(end);
  for (let head = 0; head < queue.length && best !== end; head++) {
    const c = queue[head], x = c % SIZE, z = Math.floor(c / SIZE);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx, nz = z + dz, n = nx + SIZE * nz;
      if (nx < 0 || nz < 0 || nx >= SIZE || nz >= SIZE || came[n] >= 0 || !open[n]) continue;
      if (dx && dz && (!open[c + dx] || !open[c + dz * SIZE])) continue;    // don't cut corners
      came[n] = c; queue.push(n);
      const p = centre(n), gap = Math.hypot(p.x - target.x, p.z - target.z);
      if (gap < bestGap) { bestGap = gap; best = n; }
    }
  }
  // Walk back along the route to the furthest point we can head straight for
  for (let c = best; c !== start; c = came[c]) if (clearWalk(from, centre(c))) return centre(c);
  // Off to one side of this square, with a corner in the way: get to the middle of it first
  const middle = centre(start);
  if (open[start] && Math.hypot(middle.x - from.x, middle.z - from.z) > .01) return middle;
  let c = best;
  while (c !== start && came[c] !== start) c = came[c];
  return centre(c);
}

/** Is there a clear line between two points in the air? */
export const canSee = (a, b) => !ARENA.some(k => crosses([a.x, b.x - a.x, k.x0, k.x1], [a.y, b.y - a.y, k.y0, k.y1], [a.z, b.z - a.z, k.z0, k.z1]));

/* ---------- The bots themselves ---------- */
const NAMES = ['Bolt', 'Rusty', 'Widget', 'Gizmo', 'Sprocket', 'Clank'];
const SPAWNS = [[0, -18], [-22, -4], [22, 4], [-22, 26], [22, 26], [0, -32], [-18, -20], [18, -10]];
const rand = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const turn = (a, b, amount) => a + Math.max(-amount, Math.min(amount, wrap(b - a)));

export function makeBot(id, n) {
  return {
    id, bot: true, name: `${NAMES[n % NAMES.length]} (bot)`,
    look: { build: n % 4, helmet: n % 4, gear: n % 4, shoulders: n % 3, primary: '#3a3553', trim: '#ff5a4a', accent: '#ff4438', gunBody: '#3a3553', gunGlow: '#ff4438' },
    state: null, kills: 0, dead: false, safeUntil: 0, lastHit: 0, brain: null
  };
}

/** Put a bot at the start point farthest from the people in the arena. */
export function placeBot(bot, humans) {
  const gap = ([x, z]) => Math.min(999, ...humans.filter(p => p.state?.in).map(p => Math.hypot(p.state.x - x, p.state.z - z)));
  const [x, z] = [...SPAWNS].sort((a, b) => gap(b) - gap(a) + rand(-6, 6))[0];
  bot.state = { in: true, x, y: 0, z, yaw: 0, pitch: 0, speed: 0, vy: 0, twist: 0, stride: 1, grounded: true, ready: true };
  bot.brain = { seen: 0, cool: 1, think: 0, side: 1, sideFor: 0, way: null, wander: null };
}

/**
 * Move one bot on by dt seconds. Returns a shot {from, to, target, zone} when it fires;
 * target is null for a miss.
 */
export function thinkBot(bot, humans, dt) {
  const s = bot.state, b = bot.brain, w = bot.hurt;
  const eye = { x: s.x, y: 1.45, z: s.z };
  const chest = (p) => ({ x: p.state.x, y: p.state.y + 1.1, z: p.state.z });
  const alive = humans.filter(p => p.state?.in && !p.dead)
    .map(p => ({ p, dist: Math.hypot(p.state.x - s.x, p.state.z - s.z), visible: canSee(eye, chest(p)) }))
    .sort((a, c) => c.visible - a.visible || a.dist - c.dist);
  const target = alive[0];
  b.seen = target?.visible ? b.seen + dt : 0;

  // Where to go: close in until in sight and in range, then sidestep
  const legs = w.legL + w.legR;
  const speed = 3.6 * Math.max(.3, [1, .65, .4][legs] * (w.torso ? .45 : 1));
  let mx = 0, mz = 0;
  b.sideFor -= dt; b.think -= dt;
  if (target && target.visible && target.dist < 18) {
    if (b.sideFor <= 0) { b.sideFor = rand(.8, 2.2); b.side = Math.random() < .5 ? -1 : 1; }
    const fx = (target.p.state.x - s.x) / (target.dist || 1), fz = (target.p.state.z - s.z) / (target.dist || 1);
    const back = target.dist < 7 ? -.8 : 0;
    mx = -fz * b.side + fx * back; mz = fx * b.side + fz * back;
    b.way = null;
  } else {
    let goal = target && { x: target.p.state.x, z: target.p.state.z };
    if (!goal) {                                        // nobody to chase: wander about
      if (!b.wander || Math.hypot(b.wander.x - s.x, b.wander.z - s.z) < 1.5) b.wander = { x: rand(-30, 30), z: rand(-30, 30) };
      goal = b.wander;
    }
    if (b.think <= 0 || !b.way || Math.hypot(b.way.x - s.x, b.way.z - s.z) < .3) { b.think = .4; b.way = nextStep(s, goal); }
    mx = b.way.x - s.x; mz = b.way.z - s.z;
  }

  const len = Math.hypot(mx, mz);
  let moved = 0;
  if (len > .005) {
    const step = Math.min(speed * dt, b.way ? len : Infinity);
    const nx = s.x + mx / len * step, nz = s.z + mz / len * step;
    // If the way is blocked, slide along whatever is there
    const spot = [[nx, nz], [nx, s.z], [s.x, nz]].find(([x, z]) => !solidAt(x, z) && Math.hypot(x - s.x, z - s.z) > step * .2);
    if (spot) { moved = Math.hypot(spot[0] - s.x, spot[1] - s.z); [s.x, s.z] = spot; }
    else { b.side = -b.side; b.way = null; b.wander = null; }
  }
  s.speed = moved / dt;

  // Face the target, with the hips turned toward the way we are walking
  const travel = moved ? Math.atan2(mx, mz) : s.yaw;
  const face = target?.visible ? Math.atan2(target.p.state.x - s.x, target.p.state.z - s.z) : travel;
  s.yaw = wrap(turn(s.yaw, face, 6 * dt));
  s.pitch = target?.visible ? Math.atan2(chest(target.p).y - eye.y, target.dist) : 0;
  let twist = moved ? wrap(travel - s.yaw) : 0;
  s.stride = 1;
  if (Math.abs(twist) > Math.PI / 2 + .1) { twist = wrap(twist + Math.PI); s.stride = -1; }
  s.twist = twist * .75;

  // Shooting: slow to react, and misses more often than not
  b.cool -= dt;
  const armless = w.armL && w.armR;
  if (!target?.visible || armless || b.cool > 0 || b.seen < .8 || target.dist > 40) return null;
  if (Math.abs(wrap(face - s.yaw)) > .3 || Date.now() < target.p.safeUntil) return null;
  b.cool = rand(.45, .9) * (w.armL || w.armR ? 1.8 : 1);
  let chance = Math.max(.08, .45 - target.dist * .012);
  if (target.p.state.speed > 5) chance *= .6;           // sprinting is a good defence
  if (w.armR) chance *= .5; else if (w.armL) chance *= .75;
  const from = [s.x - Math.cos(s.yaw) * .35 + Math.sin(s.yaw) * .7, 1.35, s.z + Math.sin(s.yaw) * .35 + Math.cos(s.yaw) * .7];
  const aim = chest(target.p), to = [aim.x, aim.y, aim.z];
  if (Math.random() < chance) {
    const roll = Math.random() * 100;                   // headshots are rare on purpose
    const zone = roll < 2 ? 'head' : roll < 52 ? 'torso' : roll < 64 ? 'armL' : roll < 76 ? 'armR' : roll < 88 ? 'legL' : 'legR';
    return { from, to, target: target.p, zone };
  }
  to[0] += rand(.8, 1.8) * (Math.random() < .5 ? -1 : 1); to[1] += rand(-.4, 1); to[2] += rand(.8, 1.8) * (Math.random() < .5 ? -1 : 1);
  return { from, to, target: null };
}
