// node Eyeball/test/sim.test.mjs
// Plays every minigame headless: a perfect answer scores 100, a poor one scores little, an answer that is no
// attempt is handed back, and a seed always deals the same game.
import { KINDS, THING_NAMES, GLASSES, thing, rng, makeRound, dealRun, scoreRound, area, centroid, shareOf, netArea, levelAfter, today, dayNumber } from '../js/games.js';

let fails = 0;
const inside = (poly, [x, y]) => { let in_ = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) in_ = !in_; } return in_; };
const ok = (cond, what) => { if (!cond) { fails++; console.error('FAIL', what); } };
const TAU = Math.PI * 2;

// The cut at a given angle that halves a shape, found by moving the line until both sides weigh the same.
function halvingCut(spec, angle, want = (spec.share || 50) / 100) {
  const d = [Math.cos(angle), Math.sin(angle)], n = [-d[1], d[0]];
  const at = m => { const p = [n[0] * m, n[1] * m]; return { p, q: [p[0] + d[0], p[1] + d[1]] }; };
  let lo = -3, hi = 3; // the share on n's side falls from all to nothing as the line moves along n
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (shareOf(spec, at(m).p, n) > want) lo = m; else hi = m; }
  return at((lo + hi) / 2);
}
function perfect(spec) {
  if (spec.kind === 'halve') return halvingCut(spec, 1);
  if (spec.kind === 'centre') return { p: centroid(spec.pts) };
  if (spec.kind === 'clock') return { t: spec.target };
  if (spec.kind === 'square') return { angle: spec.target + 180 };
  if (spec.kind === 'pour') { let lo = 0, hi = 20; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (levelAfter(spec, m) < spec.mark) lo = m; else hi = m; } return { held: hi }; }
  if (spec.variant === 'circle') return { pts: Array.from({ length: 81 }, (_, i) => [.1 + .5 * Math.cos(i / 80 * TAU), .5 * Math.sin(i / 80 * TAU)]) };
  return { pts: Array.from({ length: 30 }, (_, i) => [spec.a[0] + (spec.b[0] - spec.a[0]) * i / 29, spec.a[1] + (spec.b[1] - spec.a[1]) * i / 29]) };
}
function poor(spec) {
  if (spec.kind === 'halve') { const c = halvingCut(spec, 1), n = [-Math.sin(1), Math.cos(1)]; return { p: [c.p[0] + n[0] * .12, c.p[1] + n[1] * .12], q: [c.q[0] + n[0] * .12, c.q[1] + n[1] * .12] }; }
  if (spec.kind === 'centre') { const c = centroid(spec.pts); return { p: [c[0] + .3, c[1] + .2] }; }
  if (spec.kind === 'clock') return { t: spec.target + .8 };
  if (spec.kind === 'square') return { angle: spec.target + 8 };
  if (spec.kind === 'pour') return { held: perfect(spec).held * .5 };
  if (spec.variant === 'circle') return { pts: Array.from({ length: 81 }, (_, i) => [.8 * Math.cos(i / 80 * TAU), .35 * Math.sin(i / 80 * TAU)]) };
  return { pts: Array.from({ length: 30 }, (_, i) => [spec.a[0] + (spec.b[0] - spec.a[0]) * i / 29 + .12 * Math.sin(i / 3), spec.a[1] + (spec.b[1] - spec.a[1]) * i / 29 + .12 * Math.cos(i / 3)]) };
}

const r = rng('test'), seen = {};
for (let i = 0; i < 2400; i++) {
  const kind = KINDS[i % KINDS.length], spec = makeRound(kind, r);
  if (kind === 'halve') seen[spec.share === 50 ? 'a half' : 'a third'] = seen[spec.spin ? 'spinning' : 'still'] = 1;
  const tag = kind + ':' + (spec.name || spec.shape || spec.variant || spec.glass || spec.target);
  seen[tag] = (seen[tag] || 0) + 1;
  if (spec.pts) {
    ok((kind === 'halve' ? netArea(spec) : Math.abs(area(spec.pts))) > .05, tag + ' has an area worth the name');
    ok(spec.pts.every(p => Math.abs(p[0]) <= 1 && Math.abs(p[1]) <= 1), tag + ' fits on the board');
  }
  if (kind === 'free' && spec.variant === 'line') ok([spec.a, spec.b].every(p => Math.abs(p[0]) <= .9 && Math.abs(p[1]) <= .9), 'the line fits on the board');
  const best = scoreRound(spec, perfect(spec)), bad = scoreRound(spec, poor(spec));
  ok(best && best.score === 100, `${tag}: a perfect answer scores 100 (got ${best && best.score})`);
  ok(bad && bad.score < 75, `${tag}: a poor answer scores under 75 (got ${bad && bad.score})`);
  ok(bad.score < best.score, tag + ': worse answers score less');
}
for (const name of THING_NAMES) {
  ok(seen['halve:' + name], name + ' turns up to be cut');
  // No outline may cross itself: its area must be the same whichever way it is cut in two.
  const spec = { kind: 'halve', ...thing(name) }, whole = netArea(spec);
  ok(spec.holes.every(h => h.every(p => shareOf({ pts: spec.pts }, p, [1, 0]) >= 0 && inside(spec.pts, p))), name + ' keeps its holes inside it');
  for (const a of [0, .7, 1.6, 2.4]) { const c = halvingCut(spec, a), res = scoreRound(spec, c); ok(res && Math.abs(res.a - 50) < .05, `${name} can be halved at angle ${a}`); }
  ok(whole > 0, name + ' has an area');
}
for (const k of ['a half', 'a third', 'spinning', 'still']) ok(seen[k], 'Halve it deals ' + k);
ok(netArea({ kind: 'halve', ...thing('doughnut') }) < Math.abs(area(thing('doughnut').pts)) * .9, 'a hole weighs nothing');
for (const g of GLASSES) ok(seen['pour:' + g], g + ' glass turns up');

// Not attempts: these are handed back instead of marked.
const cutMe = makeRound('halve', rng(5));
ok(scoreRound(cutMe, { p: [-1, -.99], q: [1, -.99] }) === null, 'a cut that misses the shape is not marked');
ok(scoreRound({ kind: 'free', variant: 'circle' }, { pts: [[0, 0], [.01, 0], [.02, 0], [.03, 0], [.04, 0], [.05, 0], [.06, 0], [.07, 0], [.08, 0]] }) === null, 'a dot is not a circle');
// An open circle loses marks, and a spilled glass scores nothing.
const half = scoreRound({ kind: 'free', variant: 'circle' }, { pts: Array.from({ length: 41 }, (_, i) => [.6 * Math.cos(i / 80 * TAU), .6 * Math.sin(i / 80 * TAU)]) });
ok(half.score < 40, 'half a circle scores little (got ' + half.score + ')');
ok(scoreRound({ kind: 'pour', glass: 'straight', mark: .8, rate: .25 }, { held: 60 }).score === 0, 'a spilled glass scores nothing');
ok(Math.abs(levelAfter({ glass: 'straight', rate: .25 }, 2) - .5) < .01, 'a straight glass fills steadily');
ok(levelAfter({ glass: 'wide', rate: .25 }, 1) > levelAfter({ glass: 'straight', rate: .25 }, 1), 'a glass fills faster where it is narrow');

// One of each, and the same game from the same seed.
for (const seed of ['a', 'b', 'daily:2026-12-14']) {
  const run = dealRun(seed);
  ok(run.length === 6 && new Set(run.map(s => s.kind)).size === 6, 'a game is one round of each minigame');
  ok(JSON.stringify(run) === JSON.stringify(dealRun(seed)), 'a seed always deals the same game');
}
ok(JSON.stringify(dealRun('a')) !== JSON.stringify(dealRun('b')), 'different seeds deal different games');
ok(dayNumber('2026-12-14') === 1 && dayNumber('2026-12-20') === 7, 'days are numbered from the first');
ok(/^\d{4}-\d\d-\d\d$/.test(today()), 'today is a date');

if (fails) { console.error(fails + ' checks failed'); process.exit(1); }
console.log(`all six minigames play: ${Object.keys(seen).length} kinds of round dealt, perfect answers score 100`);
