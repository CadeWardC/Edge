// node Tightrope/test/sim.test.mjs
// Walks the ropes without a browser: every act of a show can be crossed, the same seed gives the same show,
// letting go of the controls ends in a fall, the props do what they say, and bad reports from the network
// are thrown away.
import { DT, ACTS, POST, CAP, WAIT, SPEED, FALL_T, PERKS, VENUES, showPlan, makeCourse, makeWalker, resetWalker, step, order, actOver, offers, addPerk, report, windAt, gustNear, slackAt } from '../js/sim.js';
import { makeBot, botInput } from '../js/bot.js';

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

// One act with walkers of the given skills. Returns the walkers and the time the act ended.
function act(seed, n, skills, perks = [], whole = false) {
  const C = makeCourse(seed, n), ws = skills.map((_, i) => makeWalker(i, seed)), bots = skills.map((s, i) => makeBot(s, seed * 31 + i));
  ws.forEach((w, i) => { for (const k of perks[i] || []) addPerk(w, k); resetWalker(w); });
  let t = -1;
  for (; whole ? t < CAP && ws.some(w => w.st !== 'done') : !actOver(ws, t); t += DT) {
    ws.forEach((w, i) => step(w, botInput(bots[i], w, C, t), C, t));
    for (const w of ws) { if (!isFinite(w.th) || !isFinite(w.d) || w.d < 0 || w.d > C.L) throw new Error('walker left the rope at t=' + t); w.ev.length = 0; }
  }
  return { C, ws, t };
}

// The plan: five acts, four different ordinary venues and then the storm.
for (const seed of [1, 2, 99, 20261203]) {
  const p = showPlan(seed);
  ok(p.length === ACTS && new Set(p).size === ACTS && p[ACTS - 1] === VENUES.length - 1, `seed ${seed}: ${p.map(i => VENUES[i].name).join(', ')}`);
}

// What is on a rope stays clear of both ends and is in order.
{
  let bad = 0, n = 0;
  for (let seed = 1; seed <= 40; seed++) for (let a = 0; a < ACTS; a++) {
    const C = makeCourse(seed, a); n++;
    const ds = [...C.birds.map(b => b.d), ...C.slack.flatMap(z => [z.d0, z.d1])];
    if (ds.some(d => d < 12 || d > C.L - 6) || C.slack.some(z => z.d1 <= z.d0) || C.birds.some((b, i) => i && b.d <= C.birds[i - 1].d)) bad++;
    if (C.gusts.some((g, i) => g.t0 < 3 || (i && g.t0 < C.gusts[i - 1].t0 + C.gusts[i - 1].dur))) bad++;
    if (C.venue.wind === 0 && C.gusts.length) bad++;
  }
  ok(bad === 0, `${n} ropes: birds, slack and gusts are in order and leave both ends clear`);
}

// Computer walkers of every skill get across every act of several shows, and the better ones are faster.
{
  const sum = [0, 0, 0], falls = [0, 0, 0]; let unfinished = 0, acts = 0, longest = 0;
  for (const seed of [3, 4, 5, 6, 7, 8]) for (let n = 0; n < ACTS; n++) {
    const { ws, t, C } = act(seed, n, [.3, .6, .9], [], true); acts++;
    ws.forEach((w, i) => { if (w.st !== 'done') unfinished++; sum[i] += w.st === 'done' ? w.fin : t; falls[i] += w.falls; });
    longest = Math.max(longest, ws[2].fin / (C.L / SPEED));
  }
  ok(unfinished === 0, `${acts} acts: walkers of skill .3, .6 and .9 average ${sum.map(s => (s / acts).toFixed(0)).join(' / ')} s with ${falls.map(f => (f / acts).toFixed(1)).join(' / ')} falls an act (${unfinished} did not finish in time)`);
  ok(sum[2] < sum[1] && sum[1] < sum[0], 'the better the walker, the sooner they are across');
  ok(falls[0] > falls[2], 'the weakest walker falls more often than the best');
  ok(sum.reduce((a, b) => a + b) / acts / 3 * ACTS < 10 * 60, `a whole show of five acts takes about ${(sum[1] / acts * ACTS / 60).toFixed(1)} minutes of walking`);
}

// The same seed gives the same show.
{
  const a = act(42, 2, [.5, .7]), b = act(42, 2, [.5, .7]);
  ok(a.t === b.t && a.ws.every((w, i) => w.fin === b.ws[i].fin && w.falls === b.ws[i].falls), 'the same seed and the same walkers give the same race');
  ok(JSON.stringify(makeCourse(42, 2)) === JSON.stringify(makeCourse(42, 2)) && JSON.stringify(makeCourse(42, 2)) !== JSON.stringify(makeCourse(43, 2)), 'the same seed gives the same rope, another seed another');
}

// Walking with no hand on the balance ends in a fall, and the walker is back at the last post soon after.
{
  const C = makeCourse(9, 4), w = makeWalker(0, 9); resetWalker(w);
  let t = 0, at = 0;
  for (; w.st === 'walk' && t < 60; t += DT) step(w, { go: true, u: 0 }, C, t);
  ok(w.st === 'fall' && w.falls === 1, `walking without balancing ends in a fall (after ${t.toFixed(1)} s, ${w.d.toFixed(0)} m along)`);
  at = w.d;
  for (let i = 0; i < (FALL_T + .1) / DT; i++, t += DT) step(w, { go: false, u: 0 }, C, t);
  ok(w.st === 'walk' && w.d === Math.floor(at / POST) * POST && w.th === 0, `the walker climbs back up at the post behind (${w.d} m)`);
}

// Standing still with nothing pressed is safe, even in the storm, and gets nowhere.
{
  const C = makeCourse(9, 4), w = makeWalker(0, 9); resetWalker(w);
  let worst = 0;
  for (let t = 0; t < 60; t += DT) { step(w, { go: false, u: 0 }, C, t); worst = Math.max(worst, Math.abs(w.th)); }
  ok(w.falls === 0 && w.d === 0 && worst < .6, `standing with knees bent never falls (worst lean ${worst.toFixed(2)})`);
}

// Nothing moves before the countdown ends.
{
  const C = makeCourse(5, 0), w = makeWalker(0, 5); resetWalker(w);
  for (let t = -2; t < 0; t += DT) step(w, { go: true, u: 1 }, C, t);
  ok(w.d === 0 && w.th === 0, 'nobody moves before the countdown is over');
}

// Props.
{
  const C = makeCourse(9, 4);
  const lean = perks => { const w = makeWalker(0, 9); for (const k of perks) addPerk(w, k); resetWalker(w); let t = 0; for (; w.st === 'walk' && t < 60; t += DT) step(w, { go: true, u: 0 }, C, t); return { w, t }; };
  const plain = lean([]), line = lean(['line']), ladder = lean(['ladder', 'ladder']);
  ok(line.w.back === line.w.d && line.w.line === 0 && plain.w.back < plain.w.d, 'a safety line puts the walker back where they fell, once');
  ok(ladder.w.ft < plain.w.ft, 'the fast ladder shortens the climb back');
  const w = makeWalker(0, 1); let n = 0; while (addPerk(w, 'pole')) n++;
  ok(n === PERKS.pole.max && !addPerk(w, 'nonsense'), 'a prop can be taken only as often as it says, and only real ones');
  const o = offers(7, 1, 2, { pole: PERKS.pole.max });
  ok(o.length === 3 && new Set(o).size === 3 && !o.includes('pole') && String(o) === String(offers(7, 1, 2, { pole: PERKS.pole.max })) && offers(7, 1, 2, {}, 4).length === 4, 'three different props are offered, never one already at its limit');
  let bare = 0, kit = 0;
  for (let seed = 21; seed < 29; seed++) { bare += act(seed, 1, [.8], [], true).ws[0].fin; kit += act(seed, 1, [.8], [['feet', 'feet', 'feet', 'pole', 'pole', 'pole']], true).ws[0].fin; }
  ok(kit < bare, `light feet and a long pole get the same walker across sooner (${(kit / 8).toFixed(1)} s against ${(bare / 8).toFixed(1)} s on average)`);
}

// Who came where, and when the act ends.
{
  const ws = [{ st: 'walk', d: 50, fin: 0 }, { st: 'done', d: 100, fin: 40 }, { st: 'fall', d: 70, fin: 0 }, { st: 'done', d: 100, fin: 35 }];
  ok(String(order(ws)) === '3,1,2,0', 'finishers come first by time, then the others by distance');
  ok(!actOver(ws, 35 + WAIT - 1) && actOver(ws, 35 + WAIT) && actOver([ws[1], ws[3]], 41) && actOver([ws[0]], CAP), 'the act ends when all are across, a while after the first, or at the cap');
}

// Wind, warnings and slack are found where the rope says they are.
{
  const C = makeCourse(8, 4), g = C.gusts[0], z = C.slack[0];
  ok(windAt(C, g.t0 - .1) === 0 && Math.sign(windAt(C, g.t0 + g.dur / 2)) === g.dir && gustNear(C, g.t0 - 1) === g && gustNear(C, g.t0 - 2) === null, 'a gust is warned of before it blows');
  ok(!z || (slackAt(C, (z.d0 + z.d1) / 2) === z && slackAt(C, z.d0 - 1) === null), 'a slack stretch is found between its ends');
}

// Reports from other phones.
{
  const C = makeCourse(5, 1);
  const good = report({ n: 1, d: 30, th: .2, st: 0, fin: 0, b: 1 }, C);
  ok(good && good.d === 30 && good.st === 'walk' && good.bird === 1, 'a sensible report is taken');
  const bad = [null, 'x', { n: 0, d: 30, th: 0 }, { n: 1, d: -5, th: 0 }, { n: 1, d: 1e9, th: 0 }, { n: 1, d: NaN, th: 0 }, { n: 1, d: 30, th: 'a' },
    { n: 1, d: C.L, th: 0, st: 2, fin: 1 }, { n: 1, d: 10, th: 0, st: 2, fin: 60 }, { n: 1, d: C.L, th: 0, st: 2, fin: Infinity }];
  ok(bad.every(m => report(m, C) === null), 'reports for another act, off the rope, or finished impossibly fast are thrown away');
  ok(report({ n: 1, d: 30, th: 9, st: 0 }, C).th <= 1.2, 'a wild lean is kept within what can be drawn');
}

if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all passed');
