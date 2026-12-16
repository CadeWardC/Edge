// node Overrun/test/sim.test.mjs
// Plays headless: every chapter builds with a way from the first safe room to the last, four bots finish every
// chapter on Easy, the same seed plays out the same way twice, nonsense from a joining phone is shrugged off,
// and the picture the host sends another phone can be read back.
import { create, step, DT, DOWN, DEAD, WEAPONS, KINDS, blankInput, carryOut } from '../js/sim.js';
import { botInput } from '../js/bot.js';
import { CAMPAIGNS, MAPS, mapById } from '../js/maps.js';
import { build, flood, walkable } from '../js/gen.js';
import { pack, blank, unpack, ease } from '../js/wire.js';

let fails = 0;
const ok = (cond, what) => { if (!cond) { fails++; console.error('FAIL', what); } };
const four = () => [0, 1, 2, 3].map(i => ({ name: 'Bot ' + i, bot: true }));
function play(id, seed, diff, until = 900) {
  const G = create(id, { seed, diff, players: four() }), inputs = [];
  while (!G.over && G.t < until) { for (const p of G.ps) inputs[p.i] = botInput(G, p, DT); step(G, inputs); G.fx.length = 0; }
  return G;
}
const sum = G => G.ps.map(p => [p.x.toFixed(3), p.y.toFixed(3), Math.round(p.hp), p.kills].join()).join(';') + '|' + G.zs.length + '|' + G.t.toFixed(2);

ok(CAMPAIGNS.length === 10 && MAPS.length === 50, 'ten campaigns of five chapters');
ok(new Set(MAPS.map(m => m.n)).size === 50 && new Set(MAPS.map(m => m.seed)).size === 50, 'every chapter has its own name and seed');
const stageKinds = new Set(), makers = new Set();
for (const d of MAPS) {
  const m = build(d); for (const s of d.stages) stageKinds.add(s.t); for (const p of d.parts) makers.add(p[1]);
  ok(m.dug === 0 || m.dug === undefined, `${d.n}: every part joins the next without digging`);
  ok(m.len > 60, `${d.n}: a walk of ${m.len} tiles from safe room to safe room`);
  ok(d.stages[d.stages.length - 1].t === 'safe' || d.finale, `${d.n}: ends in a safe room or a finale`);
  ok(d.brief && d.brief.length < 140, `${d.n}: has a short briefing`);
  // with every gate open, all the floor is one piece
  const t = m.t.slice(); for (const g of m.gates) for (const i of g.tiles) m.t[i] = 0;
  const seen = flood(m, [(m.start[1] | 0) * m.w + (m.start[0] | 0)], walkable);
  let cut = 0; for (let i = 0; i < m.t.length; i++) if (walkable(m.t[i]) && seen[i] < 0) cut++;
  ok(cut === 0, `${d.n}: ${cut} floor tiles cannot be reached`); m.t = t;
}
ok(stageKinds.size >= 9, 'the chapters use at least nine kinds of task (' + [...stageKinds].join(', ') + ')');
ok(makers.size >= 13, 'the chapters use at least thirteen kinds of place');
ok(Object.keys(WEAPONS).length >= 13 && Object.keys(KINDS).length >= 12, 'thirteen guns and twelve kinds of infected');

let secs = 0;
for (const d of MAPS) {
  let G; try { G = play(d.id, 1, 0); } catch (e) { ok(false, `${d.n}: ${e.stack.split('\n').slice(0, 3).join(' | ')}`); continue; }
  ok(G.over === 'won', `${d.n}: four bots finish it on Easy (${G.over || 'ran out of time'} at stage ${G.si + 1} of ${G.stages.length}, ${G.hud.say})`);
  ok(G.t > 30, `${d.n}: takes more than half a minute (${G.t.toFixed(0)} s)`); secs += G.t;
}
ok(sum(play(3, 7, 1, 40)) === sum(play(3, 7, 1, 40)), 'the same seed plays out the same way twice');
ok(sum(play(3, 7, 1, 40)) !== sum(play(3, 8, 1, 40)), 'another seed plays out differently');

{ // nonsense input, and a seat with nobody on it
  const G = create(0, { seed: 5, diff: 1, players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] });
  const junk = [{ mx: NaN, my: Infinity, a: NaN, f: 1, u: 'x', sw: 1e9, th: -4, sh: {}, rl: null }, null, undefined];
  let threw = null; try { for (let k = 0; k < 600; k++) step(G, k % 2 ? junk : [blankInput()]); } catch (e) { threw = e; }
  ok(!threw, 'nonsense input does not stop the game' + (threw ? ': ' + threw.message : ''));
  ok(G.ps.every(p => isFinite(p.x) && isFinite(p.y) && isFinite(p.a)), 'and leaves every survivor somewhere real');
}
{ // nobody fights back: everyone goes down, and the chapter is lost
  const G = create(2, { seed: 3, diff: 3, players: [{ name: 'A' }] }); let downs = 0;
  for (let k = 0; k < 30 * 600 && !G.over; k++) { step(G, [{ ...blankInput(), f: false }]); if (G.t > 5 && G.tick % 300 === 0) G.noise = 2; for (const e of G.fx) if (e[0] === 'down') downs++; G.fx.length = 0; if (k === 60) for (let j = 0; j < 4; j++) G.fx.length = 0; }
  ok(G.over === 'lost' || G.ps[0].st === DOWN || G.ps[0].st === DEAD || G.t >= 599, 'a survivor who never shoots does not win');
}
{ // what the host sends, read back on another phone
  const G = create(12, { seed: 9, diff: 1, players: four() }), V = blank(12, 1, four()), seen = {}, inputs = [];
  for (let k = 0; k < 30 * 25; k++) { for (const p of G.ps) inputs[p.i] = botInput(G, p, DT); step(G, inputs); if (k % 3 === 0) { const msg = JSON.parse(JSON.stringify(pack(G, 1, seen, G.fx.splice(0)))); unpack(V, msg, 1); ease(V, 1, .1); } }
  ok(V.ps.every((p, i) => Math.hypot(p.tx - G.ps[i].x, p.ty - G.ps[i].y) < .5 && p.st === G.ps[i].st), 'the other phone has every survivor where the host does');
  ok(V.zs.length > 0 && V.zs.length <= G.zs.length && V.zs.every(z => G.zi.has(z.id)), 'and the infected near its own survivor');
  ok(V.items.length === G.items.length && V.hud.say === G.hud.say, 'and the things on the floor and the task');
  ok(JSON.stringify(pack(G, 1, {}, [])).length < 12000, 'a picture is small enough to send ten times a second');
  const c = carryOut(G); ok(c.length === 4 && c.every(x => x.hp >= 30 && x.w.length === 2), 'survivors carry their guns into the next chapter');
  const N = create(13, { seed: 1, diff: 1, players: four(), carry: c }); ok(N.ps.every((p, i) => p.w[0] === c[i].w[0]), 'and start it with them');
}
ok(mapById(94) && !mapById(95), 'chapters are found by number');
if (fails) { console.error(fails + ' failed'); process.exit(1); }
console.log(`all 50 chapters build and are finished by bots (${Math.round(secs / 60)} minutes of play), and the rest holds`);
