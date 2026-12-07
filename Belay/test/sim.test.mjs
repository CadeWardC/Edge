// node Belay/test/sim.test.mjs
// Climbs the wall without a browser: every wall can be climbed, the same seed gives the same climb,
// the storm ends a run, and bad input from the network is ignored.
import { create, step, act, letGo, setReach, pick, ready, removePlayer, snapshot, makeWorld, jumpOf, mulberry, DT, ROW, CAMP_ROWS, W, JUMP, G, REACH, T_SPRING, T_MOVE, CPU, isCpu, P_RUBY, P_CHALK, P_FLARE, VENT_H } from '../js/sim.js';
import { makeBot, botStep, aim, inAir, newMem } from '../js/bot.js';

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

function climb(seed, players, seconds) {
  const s = create(seed, players), bot = makeBot();
  let camps = 0;
  for (let i = 0; i < seconds * 60 && !s.over; i++) {
    botStep(s, bot, DT); step(s);
    if (s.camp) camps = Math.max(camps, s.camp.k);
    for (const c of s.climbers) if (!isFinite(c.x) || !isFinite(c.y) || c.x < 0 || c.x > W) throw new Error('climber left the wall at t=' + s.t);
    s.ev.length = 0;
  }
  return { s, camps };
}

// Every row's sure hold is within a jump of the one below.
for (const seed of [1, 2, 3, 77, 4242]) {
  const w = makeWorld(seed);
  let worst = -Infinity;
  for (let r = 1; r < 400; r++) {
    if (r % CAMP_ROWS === 0 || (r - 1) % CAMP_ROWS === 0) continue;
    const a = w.row(r - 1)[0], b = w.row(r)[0], dy = b.y - a.y, dx = Math.abs(b.x - a.x);
    const reachX = Math.sqrt(Math.max(0, (JUMP * JUMP / (2 * G) - dy) * 2 * JUMP * JUMP / G)) + REACH;
    worst = Math.max(worst, dx - reachX);
  }
  ok(worst < 0, `seed ${seed}: each row can be reached from the one below (margin ${(-worst).toFixed(0)}px)`);
}

for (const [seed, n] of [[11, 1], [12, 2], [13, 3], [14, 4], [15, 1]]) {
  const players = Array.from({ length: n }, (_, i) => i), { s, camps } = climb(seed, players, 240);
  ok(camps >= 2, `seed ${seed}, ${n} player(s): the team reached camp ${camps} at ${(s.best / 40).toFixed(0)} m in ${s.t.toFixed(0)} s`);
}

{
  const a = climb(5, [0], 60).s, b = climb(5, [0], 60).s;
  ok(JSON.stringify(snapshot(a)) === JSON.stringify(snapshot(b)), 'the same seed gives the same climb');
  ok(JSON.stringify(snapshot(a)).length < 2000, 'a snapshot is small (' + JSON.stringify(snapshot(a)).length + ' bytes)');
}

{
  const s = create(9, [0]);
  letGo(s, 0); letGo(s, 1);
  for (let i = 0; i < 60 * 60 && !s.over; i++) step(s);
  ok(s.over, 'a team that lets go is lost to the storm');
}
{
  const s = create(9, [0]);
  for (let i = 0; i < 600; i++) step(s);
  ok(!s.over && s.stormY === -700, 'the storm waits until the first move');
  act(s, 0, 0, 1); setReach(s, 0, true);
  for (let i = 0; i < 60 * 120 && !s.over; i++) step(s);
  ok(s.over, 'a team that stops climbing is caught by the storm');
}
{
  const s = create(3, [0, 1, 2]);
  act(s, 0, NaN, 1); act(s, 9, 0, 1); act(s, 1, 1e9, 1e9); letGo(s, -1); setReach(s, 7, true); pick(s, 5, 0); pick(s, 0, 99);
  for (let i = 0; i < 120; i++) step(s);
  ok(s.climbers.every(c => isFinite(c.x) && isFinite(c.y)) && Math.hypot(s.climbers[1].x - s.climbers[0].x, s.climbers[1].y - s.climbers[0].y) <= s.L + 1, 'bad input is ignored and the rope holds');
  removePlayer(s, 1);
  for (let i = 0; i < 60; i++) step(s);
  ok(s.climbers.length === 2 && s.players.length === 2, 'a player who leaves is cut from the rope');
}

{
  // Clean and late catches, on a hand-made moment: a climber in the air beside a hold.
  const fly = (press) => {
    const s = create(21, [0]), c = s.climbers[0];
    let r = 3;
    while (s.world.row(r)[0].t !== 0 || [r - 1, r - 2, r - 3].some(q => s.world.row(q).some(o => Math.abs(o.x - s.world.row(r)[0].x) < 80))) r++;
    const h = s.world.row(r)[0];
    s.climbers.pop(); c.hold = -1; c.x = h.x; c.y = h.y - 130; c.vx = 0; c.vy = 560; c.noGrab = 0;
    for (let i = 0; i < 40 && c.hold < 0; i++) { if (press(s, c, h, i)) setReach(s, 0, true); step(s); }
    return c;
  };
  const late = fly((s, c, h, i) => i === 0), clean = fly((s, c, h) => h.y - c.y < 60);
  ok(late.hold >= 0 && late.flow === 0 && late.st < 100, 'a thumb held down long before the hold makes a late catch that costs strength');
  ok(clean.hold >= 0 && clean.flow === 1, 'a press just before the hold makes a clean catch and builds flow');
}
{
  const s = create(31, [0, 1]);
  let gem = null, r = 2;
  for (; !gem; r++) gem = s.world.row(r).gem;
  const c = s.climbers[0]; c.hold = -1; c.x = gem.x; c.y = gem.y; s.climbers[1].hold = -1; s.climbers[1].x = gem.x; s.climbers[1].y = gem.y - 20;
  step(s);
  ok(s.gems === 1 && s.taken.size === 1, 'touching a gem takes it for the team, once');
  s.gems = 20; s.camp = { k: 1, offers: ['rope', 'chalk', 'helmet'], picks: {}, ready: {}, bought: 0, price: 4, t: 30 };
  pick(s, 0, 0); pick(s, 0, 1); pick(s, 0, 2); pick(s, 0, 2); ready(s, 1); step(s);
  ok(s.perks.rope === 1 && s.perks.chalk === 1 && s.perks.helmet === 1 && s.gems === 12 && s.camp, 'the first gear is free, more costs gems, nothing goes past its limit, and nobody is ready before picking');
  pick(s, 1, 0); ready(s, 0); ready(s, 1); step(s);
  ok(!s.camp && s.perks.rope === 2 && s.campsDone === 1, 'the climb goes on once everyone is ready');
}
{
  const w = makeWorld(8); let springs = 0, movers = 0, gems = 0, bad = 0;
  for (let r = 1; r < 300; r++) { const h = w.row(r); if (h.gem) gems++; h.forEach((o, j) => { if (o.t === T_SPRING) springs++; if (o.t === T_MOVE) { movers++; if (j === 0 || o.x - o.a < 30 || o.x + o.a > W - 30) bad++; } }); }
  ok(springs > 5 && movers > 5 && gems > 60 && !bad, `the wall has springs (${springs}), sliding holds (${movers}) and gems (${gems}), and the sure line is never a sliding hold`);
}

// A person beside a computer partner. The person here is a stand-in: it picks its jumps the way the computer
// does, but in its own time (half a second to a second and a half between moves), gets one jump in eight
// wrong, and does not wait its turn.
function withPartner(seed, seconds, moves = true) {
  const s = create(seed, [0, CPU]), bot = makeBot(), rnd = mulberry(seed * 31 + 5), hm = newMem();
  let wait = 1, camps = 0, unbelayed = 0, said = 0;
  for (let f = 0; f < seconds * 60 && !s.over; f++) {
    botStep(s, bot, DT, true, isCpu);
    const c = s.climbers[0];
    if (s.camp) { camps = s.camp.k; pick(s, 0, 0); if (s.camp.t < 27) ready(s, 0); }
    else if (c.hold < 0) inAir(s, hm, 0, DT);
    else if (moves) {
      hm.air = 0; wait -= DT;
      if (wait <= 0 && s.climbers[1].hold >= 0) {
        const j = aim(s, c, 0);
        if (j) { const v = jumpOf(s, c), e = rnd() < .12 ? 1 + (rnd() - .5) * .3 : 1; hm.left = c.hold; hm.leftT = .4; hm.goal = -1; act(s, 0, j.vx * e / v, j.vy / v); }
        wait = .5 + rnd() * .9;
      }
    }
    const air = c.hold < 0;
    step(s);
    for (const e of s.ev) { if (e.k === 'jump' && e.i === 1 && air) unbelayed++; if (e.k === 'say') said++; }
    s.ev.length = 0;
  }
  return { s, camps, unbelayed, said };
}
{
  let worst = Infinity, unbelayed = 0;
  for (const seed of [2, 3, 5, 8, 21, 26]) { const r = withPartner(seed, 150); worst = Math.min(worst, r.camps); unbelayed += r.unbelayed; }
  ok(worst >= 3, `a person and a computer partner get past camp 3 on six walls (the worst reached camp ${worst})`);
  ok(unbelayed === 0, 'the computer partner never jumps while the person is in the air');
  const r = withPartner(4, 20, false), [p, c] = r.s.climbers;
  ok(c.y - p.y < r.s.L && c.y > p.y && c.hold >= 0 && r.said > 0, 'beside a person who does not move, the partner goes a little ahead, holds on and calls them up');
  const pk = create(6, [0, CPU]); pk.camp = { k: 1, offers: ['claws', 'chalk', 'legs'], picks: {}, ready: {}, bought: 0, price: 4, t: 20 }; pk.gems = 9;
  botStep(pk, makeBot(), DT, true, isCpu);
  ok(pk.perks.chalk === 1 && pk.gems === 9 && pk.camp.ready[CPU] && !pk.camp.ready[0], 'at a camp the partner picks its own gear, leaves the gems alone and waits for the person');
}
{
  // Updrafts, the other things to pick up, catches on the rope and goals.
  const s = create(8, [0, 1]), w = s.world;
  let rv = 8; while (!w.row(rv).vent) rv++;
  const v = w.row(rv).vent, [a, b] = s.climbers;
  a.hold = b.hold = -1; a.x = v.x; a.y = v.y + 20; b.x = v.x; b.y = v.y + 10; a.vy = b.vy = 0;
  for (let i = 0; i < 40; i++) step(s);
  ok(a.y > v.y + 150 && s.stats.vents === 2 && rv % CAMP_ROWS >= 2 && v.y + VENT_H < (Math.floor(rv / CAMP_ROWS) + 1) * CAMP_ROWS * ROW, `an updraft carries climbers up (${(a.y - v.y - 20) | 0}px in 0.7 s) and stops short of the ledge`);

  const find = k => { for (let r = 2; ; r++) { const g = w.row(r).gem; if (g && g.k === k && !s.taken.has(r)) return g; } };
  const touch = g => { a.hold = b.hold = -1; a.x = b.x = g.x; a.y = g.y; b.y = g.y - 20; a.vx = a.vy = b.vx = b.vy = 0; step(s); };
  const before = s.gems; touch(find(P_RUBY));
  ok(s.gems === before + 3, 'a ruby is worth three gems');
  a.st = b.st = 20; touch(find(P_CHALK));
  ok(a.st === s.stMax && b.st === s.stMax, 'a chalk ball gives everyone their strength back');
  const g = find(P_FLARE); s.stormOn = true; s.stormY = g.y - 500; touch(g);
  const y0 = s.stormY; for (let i = 0; i < 120; i++) { a.y = b.y = g.y + 400; a.vy = b.vy = 0; step(s); }
  ok(y0 < g.y - 700 && s.stormY === y0, 'a flare beats the storm back and holds it still');

  const t = create(8, [0, 1]), [h, f] = t.climbers, saves = t.goals.find(o => o.k === 'saves') || (t.goals[0] = { k: 'saves', need: 1, base: 0, have: 0, reward: 2, done: false });
  saves.need = 1; f.hold = -1; f.noGrab = 9; const gems = t.gems;
  for (let i = 0; i < 90; i++) step(t);
  ok(h.hold >= 0 && t.stats.saves === 1 && t.ev.some(e => e.k === 'save' && e.i === 0 && e.of === 1), 'a fall stopped by the rope counts as a catch for whoever held on');
  ok(saves.done && t.gems === gems + saves.reward && t.ev.some(e => e.k === 'goal'), 'a goal that is done pays its gems');
  ok(new Set(create(3, [0]).goals.map(o => o.k)).size === 3, 'a climb starts with three different goals');
}

{
  // The drawing code, run against a canvas that draws nothing: it must get through a whole climb, with
  // updrafts, every kind of pickup, speech bubbles and labels on screen, without throwing.
  const { draw, cam, pop } = await import('../js/render.js');
  const noop = () => {}, grad = { addColorStop: noop }, ctx = new Proxy({}, { get: (o, k) => k === 'measureText' ? () => ({ width: 60 }) : /Gradient$/.test(k) ? () => grad : k in o ? o[k] : noop, set: (o, k, v) => { o[k] = v; return true; } });
  Object.assign(cam, { w: 390, h: 780, sc: 390 / W, ox: 0, dpr: 2 });
  const s = create(7, [0, CPU]), bot = makeBot();
  let frames = 0, err = null;
  try {
    for (let i = 0; i < 60 * 60 && !s.over; i++) {
      botStep(s, bot, DT); step(s);
      for (const e of s.ev) if (e.k === 'grab') pop(s.climbers[e.i].x, s.climbers[e.i].y, 'Climb on!', '#fff', i % 2 === 0);
      s.ev.length = 0;
      if (i % 6 === 0) { draw(ctx, s, s.world, { aims: [{ i: 0, dx: .3, dy: .9, power: .8, air: false, x0: 10, y0: 10, x: 20, y: 30 }], mine: [0], labels: ['YOU', 'MOSS'], dt: .1, quiet: false }); frames++; }
    }
  } catch (e) { err = e; }
  ok(!err && frames > 300, 'the drawing code gets through a climb' + (err ? ': ' + err.stack : ` (${frames} frames, to ${(s.best / 40) | 0} m)`));
}

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all passed');
