// The computer climber. It climbs for the players it is given: the partner of somebody climbing alone, a
// spare place on a rope team, or everybody (the picture behind the menu, and the tests).
//
// How it thinks, in the order it matters:
//  - Somebody in the air is never left without a belay: it only jumps when everyone else is on a hold.
//  - Climbers take turns from the bottom. When the one below is a person it waits for them, moving on only
//    when it is level with them (so they get an anchor above), when the storm is close, or off a bad hold.
//  - It rests when it is tired, waits out a gust of wind, stops on the ledge so the team can camp, and
//    prefers sound rock, a gem on the way, and a line that does not cross an updraft.
//  - In the air it reaches just before the hold, which makes its catches clean.
import { G, ROW, CAMP_ROWS, T_MOVE, T_CRUMBLE, T_ICE, PERKS, act, letGo, setReach, pick, ready, holdX, jumpOf, ventOf } from './sim.js';

export function makeBot() { return { c: [] }; }

// Gear it asks for first: what keeps a rope team alive, then what makes it faster.
const WANT = ['chalk', 'rope', 'wind', 'reach', 'helmet', 'legs', 'layers', 'piton', 'claws'];

// cpu: tells which player ids the computer climbs for; without it, all of them.
export function botStep(s, mem, dt, picks = true, cpu = null) {
  if (s.over) return;
  const cs = s.climbers, n = cs.length, m = mem.c;
  const human = i => !!cpu && !cpu(cs[i].owner), people = !!cpu && cs.some((c, i) => human(i));
  if (s.camp) {
    if (!picks) return;
    // With people at the camp it takes a moment to choose, and leaves the gems for them to spend.
    if (people && s.camp.t > 28.8) return;
    for (const p of s.players) {
      if ((cpu && !cpu(p)) || s.camp.ready[p]) continue;
      const k = WANT.map(w => s.camp.offers.indexOf(w)).find(k => k >= 0 && (s.perks[s.camp.offers[k]] || 0) < PERKS[s.camp.offers[k]].max);
      if (s.camp.picks[p] == null && k != null) pick(s, p, k);
      ready(s, p);
    }
    return;
  }
  const say = (i, text, every) => { if (people && m[i].say <= 0) { m[i].say = every; s.ev.push({ k: 'say', i, text }); } };
  let lo = Infinity;
  for (let i = 0; i < n; i++) {
    const c = cs[i], mm = m[i] || (m[i] = newMem());
    mm.wait -= dt; mm.say -= dt; lo = Math.min(lo, c.y);
    if (c.hold >= 0 && c.hold === mm.hold) mm.still += dt; else { mm.still = 0; mm.hold = c.hold; }
    if (c.hold >= 0) { mm.air = 0; mm.miss = 0; continue; }
    if (!human(i)) inAir(s, mm, i, dt);
  }
  if (!cs.every(c => c.hold >= 0)) return;

  const urgent = lo - s.stormY < 420, ledge = (s.campsDone + 1) * CAMP_ROWS, ledgeY = ledge * ROW;
  const gust = s.wind && s.t > s.wind.t0 - .4 && s.t < s.wind.t0 + s.wind.dur;
  const order = cs.map((c, i) => i).sort((a, b) => cs[a].y - cs[b].y || a - b);
  let below = -1;                      // the lowest person under the climber being looked at
  for (const i of order) {
    const c = cs[i], mm = m[i];
    if (human(i)) { if (below < 0) below = i; continue; }
    const hold = s.world.hold(c.hold), row = c.hold >> 4;
    const bad = (hold.t === T_CRUMBLE && (s.crumble.get(c.hold) || 9) < 1.1) || (hold.t === T_ICE && c.st < 55);
    const onLedge = row === ledge && cs.some((o, k) => o !== c && (o.y <= ledgeY + 20 || (o.y <= ledgeY + 150 && m[k].still < 3)));
    if (below >= 0 && !bad) {
      const p = cs[below], lead = c.y - p.y;
      if (lead >= 50) {
        // It is their move. If the rope to this climber leaves them nowhere to go, come back towards them.
        if (m[below].still > 1.2 && mm.wait <= 0 && !aim(s, p, below)) {
          const j = closer(s, c, i, p);
          if (j) { say(i, 'Giving you rope', 5); leap(s, mm, i, j); mm.wait = 1.5; return; }
        }
        if (m[below].still > 2.2) say(i, urgent ? 'Hurry!' : 'Climb on!', urgent ? 4 : 7);
        continue;
      }
    }
    // On the ledge it stays, so that the team can camp, unless the rest have climbed past it.
    if (onLedge) continue;
    if (mm.wait > 0) return;
    if (!urgent && !bad) {
      if (c.st < Math.min(34, s.stMax * .34)) { say(i, 'Catching my breath', 6); return; }
      if (gust) return;
      // Whoever would have to catch it must have the strength to.
      if ([i - 1, i + 1].some(j => cs[j] && cs[j].st < 18)) return;
    }
    // A hold that would leave a person below with nowhere to jump to (the rope too short for any of their
    // moves) is worth less than one a row lower that does not.
    const keep = { x: c.x, y: c.y, hold: c.hold };
    const lost = new Set(), strands = h => {
      c.x = holdX(h, s.t); c.y = h.y; c.hold = h.id;
      const stuck = cs.some((p, k) => human(k) && p.y < h.y - 50 && !aim(s, p, k));
      Object.assign(c, keep);
      if (stuck) lost.add(h.id);
      // A full rope's length above somebody is a long way for them to fall.
      return stuck ? 250 : cs.some((p, k) => human(k) && p.y < h.y && Math.hypot(p.x - holdX(h, s.t), p.y - h.y) > s.L - 45) ? 50 : 0;
    };
    const cap = row < ledge ? ledge : Infinity, j = aim(s, c, i, cap, people ? strands : null);
    if (!j) {
      // Nowhere to go from here and nobody else can move first: drop onto the rope and swing for something.
      mm.stuck += dt;
      if (mm.stuck > 2.5 && c.y <= lo + 10 && n > 1 && [i - 1, i + 1].some(k => cs[k] && cs[k].st > 40)) { mm.stuck = 0; mm.left = c.hold; mm.leftT = 3; mm.goal = -1; mm.air = 0; letGo(s, i); return; }
      continue;
    }
    mm.stuck = 0;
    // When every way up would strand a person who has a move of their own, it is better that they go first.
    if (j && lost.has(j.h) && !urgent && cs.some((p, k) => human(k) && m[k].still < 4 && aim(s, p, k))) continue;
    leap(s, mm, i, j);
    mm.wait = people ? .45 : .3;
    for (const k of order) if (k !== i && !human(k)) m[k].wait = Math.max(m[k].wait, .15);
    return;
  }
}

// A climber in the air. Straight after a jump it wants the hold it jumped for and nothing else; after that
// it takes what comes. It reaches only when a hold is about to come into range, which is what makes a catch
// clean, and a reach that caught nothing is taken back so that the next one can be clean again.
export function inAir(s, mm, i, dt) {
  const c = s.climbers[i];
  mm.air += dt;
  const only = mm.air < mm.goalT ? mm.goal : -1, not = mm.air < mm.leftT ? mm.left : -1;   // not straight back onto the hold it left
  const close = nearest(s, c, i, s.reachR + Math.hypot(c.vx, c.vy) * .08, 20, not, only);
  if (!c.reach && close) setReach(s, i, true);
  if (c.reach && !close) { mm.miss += dt; if (mm.miss > .3 || only >= 0) { setReach(s, i, false); mm.miss = 0; } } else mm.miss = 0;
  // Hanging on the rope: kick for the nearest hold, and failing that, upwards and towards the wall's middle.
  // A kick goes with the swing, never against it, so each one swings wider than the last.
  if (mm.air > .9 && c.kickCd <= 0 && c.st >= 15) {
    const h = nearest(s, c, i, 300, 40, not);
    if (h) {
      const hx = holdX(h, s.t), d = Math.hypot(hx - c.x, h.y - c.y) || 1;
      if (d < 110 || Math.abs(c.vx) < 70 || Math.sign(c.vx) === Math.sign(hx - c.x)) act(s, i, (hx - c.x) / d, (h.y - c.y) / d + .35);
    } else if (mm.air > 2.5 && (Math.abs(c.vx) < 70 || Math.sign(c.vx) === (c.x < 270 ? 1 : -1))) act(s, i, c.x < 270 ? .8 : -.8, .6);
  }
}
export const newMem = () => ({ wait: 0, air: 0, still: 0, say: 2, hold: -2, miss: 0, stuck: 0, left: -1, leftT: 0, goal: -1, goalT: 0 });
function leap(s, mm, i, j) {
  const c = s.climbers[i], v = jumpOf(s, c);
  mm.left = c.hold; mm.leftT = .4; mm.goal = j.h; mm.goalT = j.T + .2; mm.air = 0;
  act(s, i, j.vx / v, j.vy / v);
}

// Could climber i stay on hold h, with the rope to the climbers either side of it?
const roped = (s, i, h) => [i - 1, i + 1].every(j => { const o = s.climbers[j]; return !o || o.hold < 0 || Math.hypot(o.x - holdX(h, s.t), o.y - h.y) <= s.L - (h.t === T_MOVE ? 70 : 8); });

function nearest(s, c, i, far, clear = 20, not = -1, only = -1) {
  let best = null, bd = far;
  for (let r = Math.floor((c.y - far) / ROW); r <= Math.ceil((c.y + far) / ROW); r++) {
    for (const h of s.world.row(r)) {
      const d = Math.hypot(holdX(h, s.t) - c.x, h.y - c.y);
      if (d < bd && h.id !== not && (only < 0 || h.id === only) && !s.broken.has(h.id) && h.y > s.stormY + clear && roped(s, i, h)) { best = h; bd = d; }
    }
  }
  return best;
}

// What a jump passes on its way: 1 for something worth picking up, and -3 if it crosses an updraft, which
// would carry it off its line (so that is a last resort).
function onTheWay(s, c, j) {
  let found = 0;
  for (let k = 1; k <= 8; k++) {
    const t = j.T * k / 8, x = c.x + j.vx * t, y = c.y + j.vy * t - G * t * t / 2;
    if (ventOf(s.world, x, y)) return -3;
    for (let r = Math.floor((y - 80) / ROW); r <= Math.floor((y + 30) / ROW); r++) {
      const g = s.world.row(r).gem;
      if (g && !s.taken.has(r) && Math.abs(g.x - x) < 26 && Math.abs(g.y - y) < 26) found = 1;
    }
  }
  return found;
}

// The jump from a climber to a point dx, dy away, or nothing if it is out of range. The first choice tops
// out just above the point, so the catch is slow and easy; when that is too far, the flattest jump that still
// gets there, caught in passing.
function jumpTo(dx, dy, max) {
  if (dy >= 20) {
    const vy = Math.sqrt(2 * G * (dy + 12)), T = vy / G, vx = dx / T;
    if (Math.hypot(vx, vy) <= max) return { vx, vy, T };
  }
  const d = Math.hypot(dx, dy), v = Math.sqrt(G * (dy + d)) * 1.02;
  if (d < 40 || v > max) return null;
  const a = Math.PI / 4 + Math.atan2(dy, Math.abs(dx)) / 2, vx = Math.sign(dx) * v * Math.cos(a);
  return { vx, vy: v * Math.sin(a), T: Math.abs(dx / vx) };
}

// A sliding hold is aimed at where it will be when the jump gets there.
function jumpAt(s, c, h, max) {
  let j = jumpTo(holdX(h, s.t) - c.x, h.y - c.y, max);
  if (j && h.t === T_MOVE) for (let k = 0; k < 2 && j; k++) j = jumpTo(holdX(h, s.t + j.T) - c.x, h.y - c.y, max);
  return j;
}

// Where to jump: the best hold above that is within reach and no higher than row `cap`; `cost` can make a
// hold less wanted. With nothing above, a hop sideways or down towards the next row's sure hold, which the
// wall promises can be reached from this row's, and failing that towards this row's.
export function aim(s, c, i, cap = Infinity, cost = null) {
  let best = null;
  const r0 = Math.round(c.y / ROW), max = jumpOf(s, c) * .97, taken = h => s.climbers.some(o => o.hold === h.id);
  const usable = h => h.id !== c.hold && !s.broken.has(h.id) && h.y > s.stormY + 60 && roped(s, i, h);
  for (let r = Math.min(cap, r0 + 3); r >= r0; r--) {
    for (const h of s.world.row(r)) {
      if (h.y - c.y < 20 || s.crumble.has(h.id) || !usable(h)) continue;
      const j = jumpAt(s, c, h, max);
      if (!j) continue;
      j.h = h.id; j.score = h.y - Math.abs(j.vx * j.T) * .2 - (h.t === T_CRUMBLE ? 70 : h.t === T_ICE ? 45 : h.t === T_MOVE ? 80 : 0) - (taken(h) ? 30 : 0) + onTheWay(s, c, j) * 60 - (cost ? cost(h) : 0);
      if (!best || j.score > best.score) best = j;
    }
  }
  if (best || r0 >= cap) return best;
  for (const goal of [s.world.row(r0 + 1)[0], s.world.row(r0)[0]]) {
    const far = h => Math.hypot(h.x - goal.x, h.y - goal.y);
    let bd = far(c) - 20;
    for (let r = r0 - 1; r <= r0; r++) {
      for (const h of s.world.row(r)) {
        if (!usable(h) || h.t === T_MOVE || far(h) >= bd) continue;
        const j = jumpAt(s, c, h, max);
        if (j) { j.h = h.id; best = j; bd = far(h); }
      }
    }
    if (best) return best;
  }
  return null;
}

// A hop that brings climber i closer to climber p, to give them rope to move with.
function closer(s, c, i, p) {
  let best = null, bd = Math.hypot(c.x - p.x, c.y - p.y) - 50;
  const r0 = Math.round(c.y / ROW), max = jumpOf(s, c) * .97;
  for (let r = r0 - 2; r <= r0; r++) {
    for (const h of s.world.row(r)) {
      const hx = holdX(h, s.t), d = Math.hypot(hx - p.x, h.y - p.y);
      if (h.id === c.hold || h.t === T_MOVE || h.t === T_CRUMBLE || s.broken.has(h.id) || h.y < s.stormY + 60 || h.y < p.y - 20 || d >= bd || !roped(s, i, h)) continue;
      const j = jumpTo(hx - c.x, h.y - c.y, max);
      if (j) { j.h = h.id; best = j; bd = d; }
    }
  }
  return best;
}
