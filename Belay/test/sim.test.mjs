// node Belay/test/sim.test.mjs
// Climbs the wall without a browser: every wall can be climbed, the same seed gives the same climb,
// the storm ends a run, and bad input from the network is ignored.
import { create, step, act, letGo, setReach, pick, ready, removePlayer, snapshot, makeWorld, DT, ROW, CAMP_ROWS, W, JUMP, G, REACH, T_SPRING, T_MOVE } from '../js/sim.js';
import { makeBot, botStep } from '../js/bot.js';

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

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all passed');
