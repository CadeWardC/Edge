// Overrun: the survivors nobody is playing. A bot stays with the people who are playing, shoots what it can
// see, shoves what gets close, lifts friends and patches itself up. When nobody is playing at all (the headless
// tests), the bots do the chapter's jobs themselves, which is how every chapter is checked to be finishable.
import { FLOOR, WATER, DOOR } from './gen.js';
import { ALIVE, DOWN, DEAD, WEAPONS, KINDS, los, tileAt, slotOf, weaponOf, goals, angDiff, blankInput } from './sim.js';

const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const pass = t => t === FLOOR || t === WATER || t === DOOR;
// Distance to a goal tile from everywhere a survivor can walk. Kept per goal until the ground changes.
function navField(G, gx, gy) {
  const m = G.map, goal = (gy | 0) * m.w + (gx | 0);
  if (G.navV !== G.tv + ':' + G.ov) { G.navV = G.tv + ':' + G.ov; G.nav = new Map(); G.shy = null; }
  let d = G.nav.get(goal); if (d) return d;
  if (!G.shy) { // tiles beside a car whose alarm is still armed: go round if there is a way round
    G.shy = new Uint8Array(m.w * m.h);
    for (const o of G.objs) if (o.k === 'alarm' && !o.off) for (let y = Math.floor(o.y - o.r - .6); y <= o.y + o.r + .6; y++) for (let x = Math.floor(o.x - o.r - .6); x <= o.x + o.r + .6; x++) if (x >= 0 && y >= 0 && x < m.w && y < m.h) G.shy[y * m.w + x] = 1;
  }
  d = new Int16Array(m.w * m.h).fill(-1); const q = G.q, w = m.w, t = m.t, shy = G.shy; let head = 0, tail = 0;
  d[goal] = 0; q[tail++] = goal;
  while (head < tail) {
    const c = q[head++], dc = d[c] + (shy[c] ? 12 : 1);
    for (const n of [c - 1, c + 1, c - w, c + w]) if (d[n] < 0 && pass(t[n])) { d[n] = Math.min(dc, 32000); q[tail++] = n; }
  }
  if (G.nav.size > 24) G.nav.clear();
  G.nav.set(goal, d); return d;
}
// The next tile to step to on the way to a goal, or null when there is no way.
function stepTo(G, p, gx, gy) {
  const m = G.map, w = m.w, d = navField(G, gx, gy), cx = p.x | 0, cy = p.y | 0, c = cy * w + cx;
  if (d[c] < 0) return null;
  let best = c, bd = d[c];
  for (const [dx, dy] of N8) { const n = c + dy * w + dx, v = d[n]; if (v < 0 || (dx && dy && (d[c + dx] < 0 || d[c + dy * w] < 0))) continue; if (v < bd) { bd = v; best = n; } }
  return [best % w + .5, ((best / w) | 0) + .5];
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// What bot p does this tick: the same kind of input a player's phone sends.
export function botInput(G, p, dt) {
  const b = p.bm || (p.bm = { inp: blankInput(), a: p.a, still: 0, lx: p.x, ly: p.y, jig: 0, ja: 0, pulse: 0, warm: false }), inp = b.inp, m = G.map;
  inp.mx = inp.my = 0; inp.f = inp.u = inp.h = false; inp.a = b.a;
  if (p.st === DEAD || p.pin) return inp;
  const W = WEAPONS[weaponOf(p)], quiet = !!G.mods.quiet, team = G.ps.filter(q => q.st !== DEAD);
  // what is worth shooting: anything awake that can be seen, and first whatever has hold of a friend
  let tgt = null, ts = -1e9, close = 0, crowd = 0, big = null;
  for (const z of G.zs) {
    if (z.dead) continue; const d = dist(z, p);
    if (d > 26) continue;
    const awake = z.st !== 0 || (z.K.still && d < 14) || (!quiet && d < 9);
    if (!awake) continue;
    if (d < 1.7 && !z.K.still) close++; if (d < 9) crowd++;
    if (z.K.boss && d < 7) big = z;
    if (d > W.rng * .9 || !los(m, p.x, p.y, z.x, z.y)) continue;
    if (quiet && z.st === 0 && !z.K.still) continue;
    const s = (z.pin >= 0 ? 60 : 0) + (z.K.sp ? 14 : 0) + (z.K.boss ? 10 : 0) + (z.K.still ? -4 : 0) - d * 2 + (z === b.tgt ? 3 : 0);
    if (s > ts) { ts = s; tgt = z; }
  }
  b.tgt = tgt;
  if (tgt) { const want = Math.atan2(tgt.y - p.y, tgt.x - p.x), dd = angDiff(want, b.a); b.a += Math.max(-10 * dt, Math.min(10 * dt, dd)); inp.a = b.a; inp.f = Math.abs(dd) < .16 + .5 / Math.max(1, dist(tgt, p)); }
  if (p.st === DOWN) return inp;
  if (close && p.shove <= 0 && !(tgt && tgt.K.boss)) { inp.sh++; if (!tgt) { const z = G.zs.find(z => !z.dead && dist(z, p) < 1.7); if (z) inp.a = b.a = Math.atan2(z.y - p.y, z.x - p.x); } }
  if (crowd >= 9 && p.thr && tgt && dist(tgt, p) > 3 && G.tick % 20 === 0) inp.th++;
  const am = p.am[slotOf(p)];
  if (!crowd && am.c < W.clip * .4 && am.r > 0 && p.rl <= 0) inp.rl++;
  if (p.cur === 1 && p.w[0] && (p.am[0].c > 0 || p.am[0].r > 0) && p.carry < 0) inp.sw++;
  if (p.heal && ((p.hp < 40 && crowd < 3) || p.hp < 22)) inp.h = p.heal === 'medkit' ? true : G.tick % 4 < 2;

  // where to go
  let goal = null, stop = .4, use = false;
  const people = G.ps.filter(q => !q.bot && q.st === ALIVE), fallen = team.filter(q => q.st === DOWN && q !== p).sort((x, y) => dist(x, p) - dist(y, p))[0];
  const mates = G.ps.filter(q => q.bot && q.st === ALIVE), rank = mates.indexOf(p);
  if (fallen && (dist(fallen, p) < 14 || !people.length) && mates.filter(q => dist(q, fallen) < dist(p, fallen)).length < 2) { goal = fallen; stop = 1.2; use = dist(fallen, p) < 1.7; }
  else if (people.length) { const lead = people.sort((x, y) => dist(x, p) - dist(y, p))[0]; goal = lead; stop = 2.2 + rank * .5; }
  else {
    const gs = goals(G), s = G.st;
    if (s?.t === 'collect') {
      const drop = gs.find(g => g.k === 'drop'), items = gs.filter(g => g.k === 'item');
      if (p.carry >= 0) { goal = drop; stop = 1; }
      else { const mine = items[(rank >> 1) % Math.max(1, items.length)]; const carrier = G.ps.find(q => q.carry >= 0 && q.st === ALIVE); goal = mine && rank % 2 === 0 ? mine : mine ? (mates[rank - 1] || mine) : carrier || drop; stop = goal === mine && rank % 2 === 0 ? 0 : 1.6; }
    } else if (gs.length) {
      const g = gs[(rank >> 1) % gs.length] || gs[0]; goal = g;
      if (g.k === 'use') { stop = 1.1; use = Math.hypot(g.x - p.x, g.y - p.y) < 1.7; }
      else if (g.k === 'kill') stop = los(m, p.x, p.y, g.x, g.y) ? Math.min(W.rng * .55, 7) : 0;
      else stop = Math.max(.5, (g.r || 2) * (s.t === 'hold' || s.t === 'defend' ? .35 : .4)) + (s.t === 'safe' ? 0 : rank * .3);
      if (s.t === 'safe') stop = .2 + rank * .45;
    }
  }
  // things that outrank the plan: the cold, a train, a shell on its way, a vent that is blowing
  if (G.mods.cold) { if (p.cold > .7) b.warm = true; if (p.cold < .12) b.warm = false; if (b.warm) { const h = G.objs.filter(o => o.k === 'heat').sort((x, y) => dist(x, p) - dist(y, p))[0]; if (h && dist(h, p) < 40) { goal = h; stop = 2.5; use = false; } } }
  let dodge = null;
  for (const s of G.shells) if (dist(s, p) < 4.2) dodge = [p.x - s.x, p.y - s.y];
  if (big && !dodge) dodge = [p.x - big.x, p.y - big.y];
  const T = G.train;
  if (T && (T.warn || T.on) && p.y > T.y0 - .6 && p.y < T.y1 + .6) { // off the rails, by the nearest way
    let best = null, bd = 1e9;
    for (let y = T.y0 - 3; y <= T.y1 + 2; y += T.y1 - T.y0 + 4) for (let x = Math.max(1, (p.x | 0) - 14); x < Math.min(m.w - 1, (p.x | 0) + 14); x++) if (pass(tileAt(m, x, y)) && pass(tileAt(m, x, y < T.y0 ? y + 1 : y - 1)) && pass(tileAt(m, x, y < T.y0 ? y + 2 : y - 2))) { const d = Math.abs(x + .5 - p.x) + Math.abs(y + .5 - p.y); if (d < bd) { bd = d; best = { x: x + .5, y: y + .5 }; } }
    if (best) { goal = best; stop = .3; use = false; }
  }
  if (goal) {
    const d = Math.hypot(goal.x - p.x, goal.y - p.y);
    if (d > stop) {
      const n = d < 1.2 && los(m, p.x, p.y, goal.x, goal.y) ? [goal.x, goal.y] : stepTo(G, p, goal.x, goal.y);
      if (n) {
        const gas = G.pools.find(o => o.k === 'gas' && o.on && Math.hypot(o.x - n[0], o.y - n[1]) < o.r + .9 && Math.hypot(o.x - p.x, o.y - p.y) > o.r + .3);
        if (!gas) { const l = Math.hypot(n[0] - p.x, n[1] - p.y) || 1; inp.mx = (n[0] - p.x) / l; inp.my = (n[1] - p.y) / l; }
      }
    }
  }
  for (const o of G.pools) if ((o.k !== 'gas' || o.on) && dist(o, p) < o.r + .4 && !(inp.mx || inp.my)) dodge = [p.x - o.x, p.y - o.y];
  if (dodge) { const l = Math.hypot(dodge[0], dodge[1]) || 1; inp.mx = inp.mx * .4 + dodge[0] / l; inp.my = inp.my * .4 + dodge[1] / l; }
  if (use) { inp.u = true; inp.mx = inp.my = 0; }
  else if (/^Take/.test(p.hint) && p.carry < 0) { // a better gun on the floor
    const it = G.items.find(i => i.k === 'w' && i.held < 0 && dist(i, p) < 1.4), have = p.w[WEAPONS[it?.v]?.side ? 1 : 0];
    if (it && (!have || (WEAPONS[it.v].tier || 2) > (WEAPONS[have].tier || 0) || (p.am[0].c + p.am[0].r === 0 && !WEAPONS[it.v].side))) { b.pulse = (b.pulse + 1) % 6; inp.u = b.pulse < 3; }
  }
  if (inp.h && p.heal === 'medkit') inp.mx = inp.my = 0;
  // stuck against something: wriggle
  if (inp.mx || inp.my) { b.still = Math.hypot(p.x - b.lx, p.y - b.ly) < .02 ? b.still + dt : 0; if (b.still > .6) { b.jig = .5; b.ja = G.rnd() * 6.28; b.still = 0; } } else b.still = 0;
  if (b.jig > 0) { b.jig -= dt; inp.mx = Math.cos(b.ja); inp.my = Math.sin(b.ja); }
  b.lx = p.x; b.ly = p.y;
  void KINDS;
  return inp;
}
