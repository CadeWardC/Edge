// The climb itself: the wall, the rope, the climbers, the storm. No DOM and no network, so the same
// code runs in the browser, on the host of a multiplayer game and in the headless tests.
// Heights grow upwards: y is how far above the first ledge a point is, in wall pixels (M of them to a metre).
export const W = 540, ROW = 100, CAMP_ROWS = 16, M = 40;
export const G = 1400, JUMP = 650, KICK = 330, ROPE = 200, REACH = 34;
export const T_ROCK = 0, T_CRUMBLE = 1, T_ICE = 2, T_REST = 3, T_SPRING = 4, T_MOVE = 5;
export const SPRING = 1.35, CLEAN = .2, FLOW_MAX = 5;
// A sliding hold moves from side to side; where it is depends only on the time, so every device agrees.
export const holdX = (h, t) => h.t === T_MOVE ? h.x + h.a * Math.sin(t * h.w + h.p) : h.x;
export const jumpOf = (s, c) => s.jump * (1 + .03 * (c.flow || 0)) * (c.hold >= 0 && s.world.hold(c.hold).t === T_SPRING ? SPRING : 1);
export const price = k => Math.min(8, 3 + k);
export const DT = 1 / 60;
// Things to pick up beside the gems: a ruby is three gems, chalk fills everyone's strength, a flare beats the storm back.
export const P_GEM = 0, P_RUBY = 1, P_CHALK = 2, P_FLARE = 3;
// An updraft is a column of rising air: anyone in the air inside it is carried up.
export const VENT_H = 340, VENT_W = 84, VENT_V = 520;
// Players with these ids are climbed by the computer (js/bot.js); the climb itself treats them like anyone else.
export const CPU = 100, isCpu = id => id >= CPU;

// Goals give the team something to go after besides height; each one done pays gems. `n` is how many the
// first one asks for, and later ones ask for more.
export const GOALS = {
  clean: { name: 'Clean catches', n: 8 },
  gems: { name: 'Gems picked up', n: 5 },
  saves: { name: 'Falls caught on the rope', n: 2 },
  kicks: { name: 'Kicks off the wall', n: 4 },
  flow: { name: 'Full flow reached', n: 1 },
  springs: { name: 'Leaps from springs', n: 2, from: 1 },
  vents: { name: 'Updrafts ridden', n: 1, from: 1 },
};

export const PERKS = {
  rope: { name: 'Longer rope', desc: 'The rope between climbers is 15% longer.', max: 3 },
  chalk: { name: 'Chalk bag', desc: 'Everyone can hold on 25% longer.', max: 4 },
  legs: { name: 'Spring legs', desc: 'Jumps go 8% harder.', max: 3 },
  reach: { name: 'Long reach', desc: 'Grab holds from 25% further away.', max: 3 },
  wind: { name: 'Second wind', desc: 'Strength comes back 40% faster.', max: 3 },
  layers: { name: 'Warm layers', desc: 'The storm climbs 12% slower.', max: 3 },
  piton: { name: 'Pitons', desc: 'Crumbling holds last twice as long.', max: 1 },
  helmet: { name: 'Helmets', desc: 'Falling rocks no longer knock you off.', max: 1 },
  claws: { name: 'Ice claws', desc: 'Icy holds tire you no faster than rock.', max: 1 },
};

export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function mix(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h | 0;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// The wall is made row by row from the seed, so every device builds the same one and it never ends.
// Each row has one hold on a wandering line that is always within a jump of the row below; the rest are extras.
// A hold's id is its row times 16 plus its place in the row.
export function makeWorld(seed) {
  const r0 = mulberry(mix(seed, 7)), p1 = r0() * 6.283, p2 = r0() * 6.283, rows = new Map();
  const pathX = r => clamp(W / 2 + 130 * Math.sin(r * .43 + p1) + 80 * Math.sin(r * .17 + p2), 50, W - 50);
  // Updrafts stay clear of the ledges, and of each other.
  const ventAt = r => r >= 8 && r % CAMP_ROWS >= 2 && r % CAMP_ROWS <= 10 && mulberry(mix(seed, r * 2 + 900001))() < .14;
  function row(r) {
    if (r < 0) return [];
    let h = rows.get(r);
    if (h) return h;
    h = [];
    const rnd = mulberry(mix(seed, r * 2 + 1));
    if (r % CAMP_ROWS === 0) {
      for (let x = 45; x <= W - 44; x += 75) h.push({ x, y: r * ROW, t: T_REST });
    } else {
      const d = Math.min(1, r / 150);
      h.push({ x: pathX(r) + (rnd() - .5) * 30, y: r * ROW + (rnd() - .5) * 24, t: r > 48 && rnd() < .25 * d ? T_ICE : T_ROCK });
      const extra = r < 6 ? 3 : Math.max(1, Math.round(3.2 - 2 * d + (rnd() - .5) * 1.6));
      for (let k = 0, tries = 0; k < extra && tries < 24; tries++) {
        const x = 40 + rnd() * (W - 80), q = rnd(), jy = (rnd() - .5) * 44;
        if (h.some(o => Math.abs(o.x - x) < 95)) continue;
        let t = T_ROCK;
        if (r >= 6) { if (q < .08 + .3 * d) t = T_CRUMBLE; else if (r > 32 && q < .13 + .55 * d) t = T_ICE; else if (r >= 10 && q > .9) t = T_SPRING; else if (r > 24 && q > .78 - .1 * d) t = T_MOVE; }
        const o = { x, y: r * ROW + jy, t };
        if (t === T_MOVE) { o.x = clamp(x, 95, W - 95); o.a = 55; o.w = 1.3 + rnd() * 1.2; o.p = rnd() * 6.283; }
        h.push(o); k++;
      }
      // A gem sits between rows, away from the sure line of holds: worth a detour, never on the way.
      if (r >= 2 && rnd() < .4) {
        let gx = 40 + rnd() * (W - 80);
        if (Math.abs(gx - pathX(r)) < 130) gx = pathX(r) + (gx < pathX(r) ? -1 : 1) * 130;
        if (gx < 30 || gx > W - 30) gx = clamp(2 * pathX(r) - gx, 30, W - 30);
        const q = rnd();
        h.gem = { x: gx, y: r * ROW + 50, k: r >= 16 && q < .07 ? P_FLARE : r >= 8 && q < .16 ? P_CHALK : q < .3 ? P_RUBY : P_GEM };
      }
      if (ventAt(r) && !ventAt(r - 1) && !ventAt(r - 2) && !ventAt(r - 3)) h.vent = { x: 70 + mulberry(mix(seed, r * 2 + 900002))() * (W - 140), y: r * ROW + 30 };
    }
    h.forEach((o, j) => { o.id = r * 16 + j; });
    rows.set(r, h);
    return h;
  }
  const hold = id => row(id >> 4)[id & 15];
  return { seed, row, hold, pathX };
}
// The updraft a point is inside, if any.
export function ventOf(world, x, y) {
  for (let r = Math.floor((y - VENT_H - 30) / ROW); r <= Math.floor((y - 30) / ROW); r++) {
    const v = world.row(r).vent;
    if (v && Math.abs(x - v.x) < VENT_W / 2 && y >= v.y && y <= v.y + VENT_H) return v;
  }
  return null;
}

// players: one id per person. A person alone gets two climbers (one for each thumb); otherwise one each.
export function create(seed, players) {
  const world = makeWorld(seed), owners = players.length === 1 ? [players[0], players[0]] : players.slice(0, 4);
  const n = owners.length, start = world.row(0);
  const s = {
    seed, world, t: 0, players: players.slice(0, 4), rnd: mulberry(mix(seed, 99)),
    climbers: owners.map((owner, i) => {
      const h = start[Math.round(3 - (n - 1) / 2 + i)];
      return { owner, col: i, x: h.x, y: h.y, vx: 0, vy: 0, hold: h.id, st: 100, reach: false, noGrab: 0, kickCd: 0, flow: 0, reachT: -9, whiffT: -9, ventT: 0, saveCd: 0 };
    }),
    tens: [], stormY: -700, stormOn: false, stormK: 2 / Math.max(2, n),
    broken: new Set(), crumble: new Map(), rocks: [], nextRock: 4, wind: null, nextWind: 8,
    perks: {}, camp: null, campsDone: 0, best: 0, over: false, ev: [], gems: 0, taken: new Set(), stall: 0,
    stats: { clean: 0, gems: 0, saves: 0, kicks: 0, flow: 0, springs: 0, vents: 0, bestFlow: 0, goals: 0 }, goals: [],
  };
  derive(s);
  for (let k = 0; k < 3; k++) newGoal(s, k, 0);
  return s;
}
const lvl = (s, k) => s.perks[k] || 0;
// A new goal in place k: a kind the team is not already after, asking for more the higher the team has got.
function newGoal(s, k, tier) {
  const pool = Object.keys(GOALS).filter(g => tier >= (GOALS[g].from || 0) && !s.goals.some(o => o && o.k === g));
  const g = pool[(s.rnd() * pool.length) | 0];
  s.goals[k] = { k: g, need: Math.round(GOALS[g].n * (1 + .5 * tier)), base: s.stats[g], have: 0, reward: Math.min(6, 2 + tier), done: false };
}
function derive(s) {
  s.L = ROPE * (1 + .15 * lvl(s, 'rope'));
  s.stMax = 100 * (1 + .25 * lvl(s, 'chalk'));
  s.jump = JUMP * (1 + .08 * lvl(s, 'legs'));
  s.reachR = REACH * (1 + .25 * lvl(s, 'reach'));
  s.regen = 1 + .4 * lvl(s, 'wind');
}

// What a player can do. dx, dy is a direction with a length up to 1 (how hard), y upwards.
export function act(s, i, dx, dy) {
  const c = s.climbers[i];
  if (!c || s.over || s.camp || !isFinite(dx) || !isFinite(dy)) return;
  const len = Math.hypot(dx, dy);
  if (len < .05) return;
  if (len > 1) { dx /= len; dy /= len; }
  if (c.hold >= 0) {
    const v = jumpOf(s, c), spring = s.world.hold(c.hold).t === T_SPRING;
    c.hold = -1; c.vx = dx * v; c.vy = dy * v; c.noGrab = .12; c.reach = false; s.stormOn = true;
    if (spring) s.stats.springs++;
    s.ev.push({ k: 'jump', i, spring });
  } else if (c.kickCd <= 0 && c.st >= 15) {
    c.vx += dx * KICK; c.vy += dy * KICK; c.st -= 15; c.kickCd = .7;
    s.stats.kicks++;
    s.ev.push({ k: 'kick', i });
  }
}
export function letGo(s, i) {
  const c = s.climbers[i];
  if (!c || s.over || s.camp || c.hold < 0) return;
  c.hold = -1; c.noGrab = .25; c.reach = false; s.stormOn = true;
}
// Reaching is what catches a hold. A press that started only a moment before the catch makes it a clean one;
// a press that catches nothing spoils the next, so tapping wildly does not work.
export function setReach(s, i, on) {
  const c = s.climbers[i];
  if (!c || c.reach === !!on) return;
  c.reach = !!on;
  if (on) c.reachT = s.t; else if (c.hold < 0) c.whiffT = s.t;
}
// At a camp each player picks one piece of gear for nothing. After that the team's gems buy more, and a player
// who is done says so; the climb goes on when everyone has, or when the time runs out.
export function pick(s, player, k) {
  const camp = s.camp;
  if (!camp || !(k >= 0 && k < camp.offers.length) || !s.players.includes(player) || camp.ready[player]) return;
  const perk = camp.offers[k | 0];
  if (lvl(s, perk) >= PERKS[perk].max) return;
  if (camp.picks[player] == null) camp.picks[player] = k | 0;
  else if (s.gems >= camp.price) { s.gems -= camp.price; camp.bought++; }
  else return;
  s.perks[perk] = lvl(s, perk) + 1;
  derive(s);
  s.ev.push({ k: 'gear' });
}
export function ready(s, player) {
  const camp = s.camp;
  if (camp && s.players.includes(player) && camp.picks[player] != null) camp.ready[player] = true;
}
// A player who leaves is cut from the rope; the others climb on.
export function removePlayer(s, player) {
  s.players = s.players.filter(p => p !== player);
  s.climbers = s.climbers.filter(c => c.owner !== player);
  if (!s.climbers.length) s.over = true;
}

function drop(s, c, noGrab) { c.hold = -1; c.noGrab = noGrab; c.vx = 0; c.vy = 0; c.flow = 0; }

function offers(s) {
  const pool = Object.keys(PERKS).filter(k => lvl(s, k) < PERKS[k].max), out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice((s.rnd() * pool.length) | 0, 1)[0]);
  return out;
}
function endCamp(s) {
  const camp = s.camp;
  for (const c of s.climbers) c.st = s.stMax;
  s.campsDone = camp.k; s.camp = null;
  s.goals.forEach((g, k) => { if (g.done) newGoal(s, k, camp.k); });
  s.stormY = Math.min(s.stormY, camp.k * CAMP_ROWS * ROW - 420);
  s.ev.push({ k: 'go' });
}

export function step(s, dt = DT) {
  if (s.over) return;
  const cs = s.climbers, n = cs.length, world = s.world;
  if (s.camp) {
    s.camp.t -= dt;
    if (s.camp.t <= 0 || s.players.every(p => s.camp.ready[p])) endCamp(s);
    return;
  }
  s.t += dt;
  const gust = s.wind && s.t >= s.wind.t0 && s.t < s.wind.t0 + s.wind.dur ? s.wind.dir : 0;

  // Move. A climber on a hold stays on it; the rest fall, and the rope is put right afterwards.
  for (const c of cs) {
    c.noGrab -= dt; c.kickCd -= dt;
    if (c.hold >= 0) { c.x = holdX(world.hold(c.hold), s.t); c.px = c.x; c.py = c.y; continue; }
    c.px = c.x; c.py = c.y;
    c.vy -= G * dt; c.vx += gust * 420 * dt;
    if (ventOf(world, c.x, c.y)) {
      if (c.vy < VENT_V) c.vy = Math.min(VENT_V, c.vy + (G + 1500) * dt);
      c.ventT += dt;
      if (c.ventT >= .4 && c.ventT - dt < .4) { s.stats.vents++; s.ev.push({ k: 'vent', i: cs.indexOf(c) }); }
    }
    c.vx *= 1 - .25 * dt; c.vy *= 1 - .08 * dt;
    c.x += c.vx * dt; c.y += c.vy * dt;
  }
  const L = s.L;
  for (let i = 0; i < n - 1; i++) s.tens[i] = Math.hypot(cs[i + 1].x - cs[i].x, cs[i + 1].y - cs[i].y) > L * .985;
  s.tens.length = Math.max(0, n - 1);
  for (let it = 0; it < 10; it++) {
    for (let i = 0; i < n - 1; i++) {
      const a = cs[i], b = cs[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d <= L || d === 0) continue;
      const k = (d - L) / d, fa = a.hold < 0, fb = b.hold < 0;
      if (fa && fb) { a.x += dx * k * .5; a.y += dy * k * .5; b.x -= dx * k * .5; b.y -= dy * k * .5; }
      else if (fa) { a.x += dx * k; a.y += dy * k; }
      else if (fb) { b.x -= dx * k; b.y -= dy * k; }
    }
  }
  // Two climbers on holds that slide apart: the rope pulls the one on the sliding hold off it.
  for (let i = 0; i < n - 1; i++) {
    const a = cs[i], b = cs[i + 1];
    if (a.hold < 0 || b.hold < 0 || Math.hypot(b.x - a.x, b.y - a.y) <= L + 14) continue;
    const m = world.hold(a.hold).t === T_MOVE ? a : b;
    drop(s, m, .4); s.ev.push({ k: 'slip', i: cs.indexOf(m) });
  }
  for (let i = 0; i < n; i++) {
    const c = cs[i];
    if (c.hold >= 0) continue;
    const was = c.vy;
    c.vx = (c.x - c.px) / dt; c.vy = (c.y - c.py) / dt;
    // A fall stopped short by the rope is a catch for whoever is holding the other end.
    c.saveCd -= dt;
    if (was < -450 && c.vy > was + 200 && c.saveCd <= 0) {
      const j = i > 0 && s.tens[i - 1] && cs[i - 1].hold >= 0 ? i - 1 : i < n - 1 && s.tens[i] && cs[i + 1].hold >= 0 ? i + 1 : -1;
      if (j >= 0) { c.saveCd = 1.5; s.stats.saves++; s.ev.push({ k: 'save', i: j, of: i }); }
    }
    if (c.x < 14) { c.x = 14; c.vx = Math.abs(c.vx) * .4; }
    if (c.x > W - 14) { c.x = W - 14; c.vx = -Math.abs(c.vx) * .4; }
  }

  // Grab: a climber who is reaching takes the nearest hold in reach, if the rope lets them stay there.
  for (let i = 0; i < n; i++) {
    const c = cs[i];
    if (c.hold >= 0 || !c.reach || c.noGrab > 0 || c.y < s.stormY) continue;
    let best = null, bd = s.reachR;
    for (let r = Math.floor((c.y - bd - 30) / ROW); r <= Math.ceil((c.y + bd + 30) / ROW); r++) {
      for (const h of world.row(r)) {
        const hx = holdX(h, s.t), d = Math.hypot(hx - c.x, h.y - c.y);
        if (d >= bd || s.broken.has(h.id) || h.y < s.stormY) continue;
        const ok = j => { const o = cs[j]; return !o || o.hold < 0 || Math.hypot(o.x - hx, o.y - h.y) <= L + 6; };
        if (ok(i - 1) && ok(i + 1)) { best = h; bd = d; }
      }
    }
    if (best) {
      c.hold = best.id; c.x = holdX(best, s.t); c.y = best.y; c.vx = c.vy = 0; c.ventT = 0;
      if (best.t === T_CRUMBLE && !s.crumble.has(best.id)) s.crumble.set(best.id, lvl(s, 'piton') ? 3.2 : 1.6);
      // A clean catch builds flow (harder jumps) and gives a little strength back; a late one costs strength.
      const clean = s.t - c.reachT <= CLEAN && c.reachT - c.whiffT > .4;
      if (clean) {
        if (c.flow === FLOW_MAX - 1) s.stats.flow++;
        c.flow = Math.min(FLOW_MAX, c.flow + 1); c.st = Math.min(s.stMax, c.st + 6);
        s.stats.clean++; s.stats.bestFlow = Math.max(s.stats.bestFlow, c.flow);
      }
      else { c.flow = 0; if (best.t !== T_REST) c.st = Math.max(1, c.st - 6); }
      s.ev.push({ k: 'grab', i, t: best.t, clean, flow: c.flow });
    }
  }

  // Strength. Holding a partner's weight wears a climber out; hanging on the rope or resting together brings it back.
  const allOn = cs.every(c => c.hold >= 0);
  for (let i = 0; i < n; i++) {
    const c = cs[i];
    if (c.hold < 0) { c.st = Math.min(s.stMax, c.st + 9 * s.regen * dt); continue; }
    const t = world.hold(c.hold).t, icy = t === T_ICE && !lvl(s, 'claws');
    const loaded = (i > 0 && s.tens[i - 1] && cs[i - 1].hold < 0) || (i < n - 1 && s.tens[i] && cs[i + 1].hold < 0);
    let d;
    if (t === T_REST) d = 40;
    else if (loaded) d = icy ? -29 : -13;
    else if (allOn) d = icy ? -4 : 22 * s.regen;
    else d = icy ? -8 : -2;
    c.st = clamp(c.st + d * dt, 0, s.stMax);
    if (c.st <= 0) { drop(s, c, .9); c.st = 12; s.ev.push({ k: 'slip', i }); }
  }

  // Gems: touched by any climber, they go into the team's purse for the next camp.
  for (const c of cs) {
    for (let r = Math.floor((c.y - 80) / ROW); r <= Math.floor((c.y + 30) / ROW); r++) {
      const g = world.row(r).gem;
      if (!g || s.taken.has(r) || Math.abs(g.x - c.x) > 30 || Math.abs(g.y - c.y) > 30) continue;
      const n = g.k === P_RUBY ? 3 : g.k === P_GEM ? 1 : 0;
      s.taken.add(r); s.gems += n; s.stats.gems += n;
      if (g.k === P_CHALK) for (const o of cs) o.st = s.stMax;
      if (g.k === P_FLARE) { s.stormY -= 260; s.stall = 6; }
      s.ev.push({ k: 'gem', x: g.x, y: g.y, p: g.k });
    }
  }
  for (const g of s.goals) {
    if (g.done) continue;
    g.have = Math.min(g.need, s.stats[g.k] - g.base);
    if (g.have >= g.need) { g.done = true; s.gems += g.reward; s.stats.goals++; s.ev.push({ k: 'goal', g: g.k, n: g.reward }); }
  }

  for (const [id, t] of s.crumble) {
    if (t - dt > 0) { s.crumble.set(id, t - dt); continue; }
    s.crumble.delete(id); s.broken.add(id);
    const h = world.hold(id);
    for (const c of cs) if (c.hold === id) drop(s, c, .25);
    s.ev.push({ k: 'crumble', x: h.x, y: h.y });
  }

  let lo = Infinity, hi = -Infinity;
  for (const c of cs) { lo = Math.min(lo, c.y); hi = Math.max(hi, c.y); }
  if (lo > s.best) s.best = lo;

  // The storm climbs after the team. Nothing can be held inside it, and the run ends when it has everyone.
  if (s.stormOn) {
    let v = Math.min(38, 14 + 2.5 * s.campsDone) * s.stormK * Math.pow(.88, lvl(s, 'layers'));
    if (lo - s.stormY > 1000) v += (lo - s.stormY - 1000) * .5;
    if (s.stall > 0) s.stall -= dt; else s.stormY += v * dt;
    for (let i = 0; i < n; i++) if (cs[i].hold >= 0 && cs[i].y < s.stormY) { drop(s, cs[i], .5); s.ev.push({ k: 'slip', i }); }
    if (hi < s.stormY - 30) { s.over = true; s.ev.push({ k: 'over' }); return; }
  }

  // Falling rocks, from the second stretch of wall on.
  if (hi > 20 * ROW) {
    s.nextRock -= dt;
    if (s.nextRock <= 0) {
      const d = Math.min(1, hi / (150 * ROW)), c = cs[(s.rnd() * n) | 0];
      s.rocks.push({ x: clamp(c.x + (s.rnd() - .5) * 160, 20, W - 20), y: hi + 1000, vy: 0, hit: false });
      s.nextRock = 5 - 2.8 * d + s.rnd() * 2;
    }
  }
  for (const o of s.rocks) {
    o.vy = Math.max(o.vy - G * .5 * dt, -620); o.y += o.vy * dt;
    if (o.hit) continue;
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      if (Math.abs(c.x - o.x) > 24 || Math.abs(c.y - o.y) > 24) continue;
      o.hit = true;
      if (c.hold < 0) { c.vy -= 250; c.vx += (c.x < o.x ? -1 : 1) * 120; }
      else if (!lvl(s, 'helmet')) drop(s, c, .6);
      s.ev.push({ k: 'rock', i, x: o.x, y: o.y, safe: c.hold >= 0 });
      break;
    }
  }
  if (s.rocks.length) s.rocks = s.rocks.filter(o => o.y > lo - 900);

  // Gusts of wind, higher up. A gust is announced a second before it blows.
  if (hi > 48 * ROW) {
    s.nextWind -= dt;
    if (s.nextWind <= 0) {
      s.wind = { dir: s.rnd() < .5 ? -1 : 1, t0: s.t + 1, dur: 2.5 };
      s.nextWind = 8 + s.rnd() * 7;
      s.ev.push({ k: 'wind' });
    }
  }

  // A ledge is a camp: once everyone is on it, the team picks new gear and the storm waits.
  const k = s.campsDone + 1, r = k * CAMP_ROWS;
  if (cs.every(c => c.hold >= 0 && c.hold >> 4 === r)) {
    s.camp = { k, offers: offers(s), picks: {}, ready: {}, bought: 0, price: price(k), t: 30 };
    s.ev.push({ k: 'camp' });
  } else if (lo > r * ROW + 350) s.campsDone = k;
}

// What the other devices need to draw the climb.
const r1 = v => Math.round(v * 10) / 10;
export function snapshot(s) {
  let lo = Infinity;
  for (const c of s.climbers) lo = Math.min(lo, c.y);
  const from = (Math.floor(lo / ROW) - 14) * 16;
  return {
    t: Math.round(s.t * 1000) / 1000, c: s.climbers.map(c => [r1(c.x), r1(c.y), c.hold, Math.round(c.st), c.reach ? 1 : 0, c.owner, c.col, c.flow]),
    tn: s.tens.map(v => v ? 1 : 0), sy: r1(s.stormY), b: [...s.broken].filter(id => id >= from), cr: [...s.crumble].map(([id, t]) => [id, r1(t)]),
    r: s.rocks.map(o => [r1(o.x), r1(o.y)]), w: s.wind ? [s.wind.dir, s.wind.t0, s.wind.dur] : 0,
    camp: s.camp && { k: s.camp.k, offers: s.camp.offers, picks: s.camp.picks, ready: s.camp.ready, price: s.camp.price, t: Math.ceil(s.camp.t) },
    g: s.gems, gt: [...s.taken].filter(r => r * 16 >= from), go: s.goals.map(g => [g.k, g.have, g.need, g.reward, g.done ? 1 : 0]),
    st: [s.stats.clean, s.stats.bestFlow, s.stats.saves, s.stats.gems, s.stats.goals],
    best: Math.round(s.best), done: s.campsDone, L: s.L, sm: s.stMax, rr: s.reachR, jp: s.jump, perks: s.perks, over: s.over ? 1 : 0,
  };
}
