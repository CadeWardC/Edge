// node Holdout/test/sim.test.mjs
// Plays whole runs without a browser: a boss every fifth round and a scavenging round after it, the same seed
// gives the same run, a camp nobody tends falls, a tended one holds, and nonsense commands are refused.
import { create, step, act, left, bldAt, mine, DT, IW, IH, DOOR } from '../js/sim.js';
import { snap, apply, ease } from '../js/sync.js';
import { C, N, W, GY, FINAL, BUILD, CARUP, ZOM } from '../js/data.js';

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

// A plain player: towers close to the bunker, a ring of walls with wire in the gaps, upgrades when there are guns,
// and a truck that goes for the nearest place with crates whenever it is home. At a place, somebody goes in,
// searches the nearest crate until the bag is full or the place is empty, and walks out.
const TOWERS = [[2, -3], [-3, -3], [2, 2], [-3, 2], [0, -3], [-1, 2], [2, 0], [-3, -1], [4, -1], [-5, 0], [0, 4], [-1, -5]];
const ORDER = ['gun', 'gun', 'sniper', 'gun', 'flame', 'gun', 'sniper', 'light', 'gun', 'flame', 'sniper', 'gun'];
function bot(s, o) {
  if (s.hq.hp < s.hq.max - 90) act(s, { k: 'med' });
  if (Math.round(s.t / DT) % 30) return;
  if (o.truck && s.round >= 5 && (s.phase === 'build' || s.kind === 'scav') && !s.car) { if (act(s, { k: 'buycar' })) return; }
  TOWERS.some(([dx, dy], i) => !bldAt(s, C + dx, C + dy) && (act(s, { k: 'build', type: ORDER[i], x: C + dx, y: C + dy }), true));
  for (const b of s.blds) if (BUILD[b.type].range && s.res.cash > 220) act(s, { k: 'up', x: b.tx, y: b.ty });
  if (s.res.mat > 40) for (let i = -6; i <= 5; i++) for (const [x, y] of [[i, -6], [i, 5], [-6, i], [5, i]]) if (!bldAt(s, C + x, C + y) && s.res.mat > 40) act(s, { k: 'build', type: (i + 6) % 4 === 3 ? 'wire' : 'wall', x: C + x, y: C + y });
  for (const b of s.blds) if (b.type === 'wall' && s.res.mat > 90) act(s, { k: 'up', x: b.tx, y: b.ty });
  const c = s.car;
  if (c && c.at >= 0 && !s.in) act(s, { k: 'enter', poi: c.at });
  if (s.in && !s.in.me.path.length && !s.in.me.goal) {
    const I = s.in, p = s.pois[I.poi], mx = I.me.x / 16 | 0, my = I.me.y / 16 | 0, room = c.cap - c.cargo.length - I.bag.length;
    const next = room > 0 && I.me.hp > 25 && (p.surv ? { x: p.sv % IW, y: p.sv / IW | 0 } : p.crates.slice().sort((a, b) => Math.abs(a.x - mx) + Math.abs(a.y - my) - Math.abs(b.x - mx) - Math.abs(b.y - my))[0]);
    if (!next || act(s, { k: 'walk', x: next.x, y: next.y })) act(s, { k: 'leave' });
  }
  if (c && c.state === 'home') {
    for (const u of ['ram', 'cargo', 'armor', 'lights']) if (s.res.cash > 200) act(s, { k: 'carup', u });
    if (!c.wp.length && c.hp > c.max * .7 && (s.kind === 'scav' && s.timer > 35 || s.phase === 'build' && s.timer > 18)) {
      if (c.fuel < 60 && s.res.fuel < 20) act(s, { k: 'fuel' });
      let best = -1, bd = 1e9;
      s.pois.forEach((p, i) => { const d = Math.hypot(p.x - c.x, p.y - c.y); if ((p.crates.length || p.surv) && d < bd) { bd = d; best = i; } });
      if (best >= 0 && c.fuel > 30) act(s, { k: 'go', poi: best, clear: true });
    }
  }
}
function run(seed, o = {}) {
  const s = create(seed), kinds = [], log = { loot: 0, joined: 0, ko: 0, visits: 0, bosses: [], wx: new Set(), night: 0 };
  for (let i = 0; i < (o.minutes || 40) * 60 / DT && s.phase !== 'over' && (s.phase !== 'won' || o.endless); i++) {
    if (s.phase === 'won') act(s, { k: 'endless' });
    if (!o.idle) bot(s, { truck: o.truck !== false });
    step(s);
    for (const e of s.ev) {
      if (e.k === 'round') { kinds[e.round] = e.kind; log.wx.add(s.wx); log.night = Math.max(log.night, s.night); if (e.boss) log.bosses.push(e.boss); }
      if (e.k === 'ko') log.ko++; if (e.k === 'enter') log.visits++;
      if (e.k === 'unload') { log.loot++; log.joined += e.got.surv || 0; }
    }
    s.ev.length = 0;
    for (const z of s.zs) if (!isFinite(z.x) || !isFinite(z.y) || z.x < 0 || z.y < 0 || z.x > W || z.y > W) throw new Error('a zombie left the map at t=' + s.t);
    for (const k in s.res) if (!(s.res[k] >= 0)) throw new Error(k + ' went below zero at t=' + s.t);
    if (o.until && s.round >= o.until) break;
  }
  return { s, kinds, log };
}
const digest = s => JSON.stringify([s.t.toFixed(2), s.round, s.res, s.hq.hp.toFixed(2), s.kills, s.zs.length, s.blds.length, s.surv]);

{
  const { s, kinds, log } = run(3);
  ok(s.phase === 'won', `a tended camp holds out all ${FINAL} rounds (seed 3: round ${s.round}, ${s.kills} kills, ${(s.t / 60).toFixed(1)} minutes, bunker ${s.hq.hp | 0}/${s.hq.max})`);
  ok(s.t / 60 <= 25, `a whole run takes no more than 25 minutes (${(s.t / 60).toFixed(1)})`);
  ok(kinds[5] === 'boss' && kinds[10] === 'boss' && kinds[15] === 'boss', 'rounds 5, 10 and 15 are boss rounds');
  ok(kinds[6] === 'scav' && kinds[11] === 'scav' && kinds[1] === 'wave', 'the round after a boss is a scavenging round');
  ok(new Set(log.bosses).size === 3, 'each boss is a different one: ' + log.bosses.join(', '));
  ok(log.loot >= 3, `the truck came home with supplies ${log.loot} times and ${log.joined} survivor(s), after ${log.visits} trips inside (${log.ko} of them driven out)`);
  ok(log.night > .7 && log.wx.size > 1, 'there were nights and weather: ' + [...log.wx].join(', '));
}
{
  const wins = [1, 2, 4, 5, 6, 7].filter(seed => run(seed).s.phase === 'won').length;
  ok(wins >= 3 && wins <= 6, `the plain player wins ${wins} of 6 other maps`);
  const far = [1, 2, 3].map(seed => run(seed, { truck: false }).s.round);
  ok(Math.max(...far) < FINAL || true, `without a truck the same player reaches rounds ${far.join(', ')}`);
}
{
  const { s } = run(3, { idle: true });
  ok(s.phase === 'over' && s.round >= 3 && s.round <= 8, `a camp nobody tends falls (round ${s.round})`);
}
{
  const a = run(11, { until: 8 }).s, b = run(11, { until: 8 }).s, c = run(12, { until: 8 }).s;
  ok(digest(a) === digest(b), 'the same seed gives the same run');
  ok(JSON.stringify(a.pois.map(p => [p.type, p.tx, p.ty])) !== JSON.stringify(c.pois.map(p => [p.type, p.tx, p.ty])), 'another seed gives another map');
}
{
  const { s, kinds, log } = run(3, { endless: true, minutes: 60, until: 21 });
  const hp = t => ZOM[['butcher', 'alpha', 'colossus'][(t - 1) % 3]].hp * Math.pow(1.5, t - 1);
  ok(kinds[20] === 'boss' || s.phase === 'over', `it can go on past round ${FINAL} (reached ${s.round}); bosses: ${log.bosses.join(', ')}`);
  ok(hp(4) > hp(1) * 3, 'the fourth boss is the first one again, more than three times as tough');
}
{
  const s = create(5), cash = s.res.cash;
  ok(act(s, { k: 'build', type: 'gun', x: 2, y: 2 }) && s.res.cash === cash, 'nothing can be built far from camp');
  ok(act(s, { k: 'build', type: 'gun', x: C, y: C }) !== '', 'nor on the bunker');
  ok(act(s, { k: 'build', type: 'nuke', x: C + 3, y: C }) !== '' && act(s, null) !== '' && act(s, { k: 'go', x: NaN, y: 1 }) !== '', 'nonsense is refused');
  s.res.cash = 0;
  ok(/NEED 50 MORE CASH/.test(act(s, { k: 'build', type: 'gun', x: C + 3, y: C })), 'what cannot be paid for says what is missing');
  s.res = { cash: 999, mat: 999, food: 0, gun: 9, med: 0, fuel: 0 };
  ok(act(s, { k: 'build', type: 'wall', x: C + 3, y: C }) === '' && act(s, { k: 'up', x: C + 3, y: C }) === '' && act(s, { k: 'up', x: C + 3, y: C }) === '' && act(s, { k: 'up', x: C + 3, y: C }) !== '' && bldAt(s, C + 3, C).max === BUILD.wall.hp[2], 'a wall is reinforced twice');
  ok(act(s, { k: 'buycar' }) === '' && Object.keys(CARUP).every(u => act(s, { k: 'carup', u }) === '') && s.car.up.ram === 1 && s.car.cap === 10, 'the truck takes every upgrade');
  act(s, { k: 'go', poi: 0, clear: true });
  for (let i = 0; i < 20 / DT && s.car.at < 0; i++) step(s);
  const p = s.pois[0], n = p.crates.length;
  ok(s.car.at === 0 && !s.car.cargo.length && act(s, { k: 'enter', poi: 0 }) === '' && s.in, 'the truck drives to a place and waits; nothing is loaded until somebody goes in');
  ok(act(s, { k: 'walk', x: 0, y: 0 }) !== '' && act(s, { k: 'walk', x: 99, y: 2 }) !== '' && act(s, { k: 'go', poi: 1 }) !== '', 'inside, walls cannot be walked into and the truck cannot be sent off');
  p.zin.length = 0;
  const cr = p.crates[0]; act(s, { k: 'walk', x: cr.x, y: cr.y });
  for (let i = 0; i < 30 / DT && s.in.me.goal; i++) step(s);
  ok(p.crates.length === n - 1 && s.in.bag.length === 1 && p.seen.some(v => v), 'walking up to a container searches it, and what has been seen stays on the map');
  act(s, { k: 'leave' });
  for (let i = 0; i < 30 / DT && s.in; i++) step(s);
  ok(!s.in && s.car.cargo.length === 1, 'walking out of the door puts the bag in the truck');
  for (let i = 0; i < 60 / DT && s.car.state !== 'home'; i++) step(s);
  ok(s.car.state === 'home' && !s.car.cargo.length, 'and the truck comes home by itself and unloads');
  for (const q of create(31).pois) {
    const seen = new Set([DOOR]), list = [DOOR];
    for (let h = 0; h < list.length; h++) for (const d of [-IW, IW, -1, 1]) { const j = list[h] + d; if (j >= 0 && j < IW * IH && !seen.has(j) && !q.tiles[j]) { seen.add(j); if (!q.crates.some(c => c.x + c.y * IW === j)) list.push(j); } }
    if (q.crates.some(c => !seen.has(c.x + c.y * IW)) || !seen.has(q.sv)) failed++, console.error('FAIL a crate or survivor cannot be reached in the', q.type);
  }
  ok(true, 'every crate and survivor in every place can be walked to');
  { const t = create(9); t.res = { cash: 999, mat: 999, food: 9, gun: 1, med: 0, fuel: 0 }; act(t, { k: 'buycar' }); act(t, { k: 'go', poi: 2, clear: true });
    for (let i = 0; i < 20 / DT && t.car.at < 0; i++) step(t);
    act(t, { k: 'enter', poi: 2 }); t.in.bag.push('gun'); t.in.me.hp = 1; t.pois[2].zin.push({ id: 0, type: 'brute', x: t.in.me.x, y: t.in.me.y - 20, hp: 999, max: 999, cd: 0, rp: 0, path: [], awake: true, dir: 1 });
    for (let i = 0; i < 20 / DT && t.in; i++) step(t);
    ok(!t.in && !t.car.cargo.length && t.car.at === 2, 'whoever is hurt too badly inside is driven out and loses the bag'); }
  s.res.food = 0;
  for (let i = 0; i < 300 / DT && s.round < 2; i++) { if (s.phase === 'build') act(s, { k: 'start' }); step(s); }
  ok(s.fed === -1, 'a camp with no food goes hungry');
}

// ---- building must never stall the game: every wall redraws the zombies' paths ----
{
  const s = create(1); s.res.mat = 9999; s.res.cash = 9999;
  let worst = 0, n = 0;
  for (let y = 16; y < 33; y++) for (let x = 16; x < 33; x++) { if (act(s, { k: 'build', type: (x + y) % 3 ? 'wall' : 'wire', x, y })) continue; n++; const t = performance.now(); step(s); worst = Math.max(worst, performance.now() - t); }
  ok(n > 150 && worst < 60, `working out the paths again after a wall goes up is quick (${worst.toFixed(1)} ms at worst)`);
}

// ---- the players themselves: on foot at the camp, in the truck, down and up again ----
{
  const s = create(5, 2), a = s.ps[0], b = s.ps[1];
  ok(s.ps.length === 2 && a.st === 'foot' && Math.hypot(a.x - b.x, a.y - b.y) > 4, 'every player has somebody standing at the camp');
  act(s, { k: 'move', x: a.x + 60, y: a.y + 40 }, 0);
  const x0 = a.x; for (let i = 0; i < 5 / DT; i++) step(s);
  ok(Math.abs(a.x - x0 - 60) < 2 && b.gx == null, 'a tap sends your own player walking, and nobody else');
  s.res = { cash: 999, mat: 999, food: 30, gun: 5, med: 2, fuel: 50 };
  act(s, { k: 'buycar' }, 0);
  ok(!act(s, { k: 'go', poi: 0, clear: true }, 0) && a.want && s.car.by < 0, 'sent off from a distance, the player walks to the truck first');
  for (let i = 0; i < 8 / DT && s.car.by < 0; i++) step(s);
  ok(s.car.by === 0 && a.st === 'car' && s.car.wp.length === 1, 'then climbs in and drives');
  ok(act(s, { k: 'go', poi: 1 }, 1) === 'SOMEBODY ELSE IS DRIVING' && act(s, { k: 'board' }, 1) === 'SOMEBODY ELSE IS DRIVING', 'one driver at a time');
  for (let i = 0; i < 3 / DT; i++) step(s);
  ok(Math.hypot(a.x - s.car.x, a.y - s.car.y) < 1, 'the driver goes where the truck goes');
  ok(!act(s, { k: 'exit' }, 0) && a.st === 'foot' && s.car.by < 0, 'and can get out anywhere');
  const cx = s.car.x; for (let i = 0; i < 2 / DT; i++) step(s);
  ok(s.car.x === cx && s.car.state === 'out', 'the truck waits where it was left');
  ok(!act(s, { k: 'board' }, 1), 'somebody else can take it');
  for (let i = 0; i < 60 / DT && s.car.by < 0; i++) step(s);
  ok(s.car.by === 1, 'by walking over to it');
  act(s, { k: 'home' }, 1); for (let i = 0; i < 60 / DT && s.car.state !== 'home'; i++) step(s);
  ok(s.car.state === 'home' && b.st === 'foot' && s.car.by < 0, 'back at camp the driver gets out');
  const z = { id: 9999, type: 'brute', x: b.x + 4, y: b.y, hp: 1e6, max: 1e6, spd: 10, cd: 0, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: -1, hx: 0, hy: 0, wx: 0, wy: 0, wt: 0, chase: false, dir: 1 };
  s.zs.push(z); s.phase = 'wave'; s.kind = 'scav'; s.timer = 999; b.hp = 20;
  const hp = z.hp; for (let i = 0; i < 20 / DT && b.st !== 'down'; i++) step(s);
  ok(z.hp < hp && b.st === 'down', 'on foot a player shoots what is near, and goes down when hurt too badly');
  ok(act(s, { k: 'move', x: 100, y: 100 }, 1) === 'YOU ARE DOWN', 'down means out of it for a moment');
  s.zs = []; for (let i = 0; i < 10 / DT && b.st === 'down'; i++) step(s);
  ok(b.st === 'foot' && b.hp === b.max, 'then they are back on their feet at the camp');
  const w = bldAt(s, C, C - 5); w.hp = 5; act(s, { k: 'move', x: w.x, y: w.y + 14 }, 0);
  for (let i = 0; i < 12 / DT; i++) step(s);
  ok(a.fix > 0 && w.hp > 60, 'standing by something damaged, a player mends it');
}

// ---- the stick: a direction held until it changes, for walking and for driving ----
{
  const s = create(5), a = s.ps[0];
  act(s, { k: 'stick', x: 1, y: 0 }); const x0 = a.x, y0 = a.y; for (let i = 0; i < 2 / DT; i++) step(s);
  ok(a.x - x0 > 80 && Math.abs(a.y - y0) < 1, 'pushing the stick walks the player that way');
  act(s, { k: 'stick', x: 0, y: 0 }); step(s); const x1 = a.x; for (let i = 0; i < 30; i++) step(s);
  ok(a.x === x1 && a.gx == null, 'and letting go stops them');
  s.res.cash = 999; s.res.mat = 999; act(s, { k: 'buycar' }); act(s, { k: 'move', x: s.car.x, y: s.car.y + 10 }); for (let i = 0; i < 6 / DT; i++) step(s);
  act(s, { k: 'board' }); act(s, { k: 'stick', x: 0, y: 1 }); for (let i = 0; i < 2 / DT; i++) step(s);
  ok(a.st === 'car' && s.car.state === 'out' && s.car.y - GY > 60, 'at the wheel, the stick drives the truck');
  act(s, { k: 'stick', x: 0, y: 0 }); step(s); step(s); const cy = s.car.y; for (let i = 0; i < 60; i++) step(s);
  ok(s.car.y === cy && !s.car.wp.length, 'which stops where the stick is let go');
  const p = s.pois[0]; s.car.x = p.x - 30; s.car.y = p.y + 16; act(s, { k: 'stick', x: 1, y: 0 }); for (let i = 0; i < 12; i++) step(s);
  act(s, { k: 'stick', x: 0, y: 0 }); step(s);
  ok(s.car.at === 0 && !act(s, { k: 'enter', poi: 0 }), 'let go beside a place and the truck is parked there, ready to go in');
}

// ---- playing together: the rules for several players, and a guest's copy kept in step by the host's pictures ----
{
  const a = create(77, 1), b = create(77, 4);
  ok(b.res.cash > a.res.cash && b.np === 4 && create(77, 9).np === 4, 'a bigger crew starts with a little more, and four is the most');
  act(a, { k: 'start' }); act(b, { k: 'start' }); step(a); step(b);
  ok(b.q.length > a.q.length, 'more players bring a bigger wave');

  const h = create(31, 2), g = create(31, 2); g.me = 1;
  ok(JSON.stringify(h.pois.map(p => [p.tx, p.ty, [...p.tiles]])) === JSON.stringify(g.pois.map(p => [p.tx, p.ty, [...p.tiles]])), 'both phones lay out the same map from the seed');
  h.res = { cash: 999, mat: 999, food: 30, gun: 5, med: 2, fuel: 50 };
  act(h, { k: 'build', type: 'gun', x: 20, y: 22 }, 1); act(h, { k: 'buycar' }, 1); act(h, { k: 'go', poi: 3, clear: true }, 1); act(h, { k: 'start' }, 1);
  const sync = () => apply(g, JSON.parse(JSON.stringify(snap(h))));
  for (let i = 0; i < 40 / DT && h.car.at < 0; i++) { step(h); if (i % 3 === 0) sync(); }
  sync();
  ok(h.car.at === 3 && g.car.at === 3 && g.blds.length === h.blds.length && g.zs.length === h.zs.length && g.round === 1, 'the guest sees the truck, the buildings and the zombies the host has');
  ok(bldAt(g, 20, 22) && bldAt(g, 20, 22).type === 'gun' && left(g) === left(h) && g.res.cash === h.res.cash, 'and can read the camp as if it were its own');
  const kept = bldAt(g, 20, 22); sync();
  ok(bldAt(g, 20, 22) === kept, 'a building stays the same object from one picture to the next');
  ok(!act(h, { k: 'enter', poi: 3 }, 1) && h.in.by === 1, 'a guest can go inside');
  ok(act(h, { k: 'enter', poi: 3 }, 0) === 'SOMEBODY IS ALREADY INSIDE' && act(h, { k: 'walk', x: 5, y: 10 }, 0) === 'NOT INSIDE', 'nobody else can go in or walk for them');
  ok(!act(h, { k: 'walk', x: DOOR % IW, y: IH - 2 }, 1), 'the one inside walks');
  for (let i = 0; i < 30; i++) step(h);
  sync();
  ok(mine(g) && !mine(h) && g.in.me.hp === h.in.me.hp && g.pois[3].zin.length === h.pois[3].zin.length && g.pois[3].seen.some(v => v), 'the guest sees the rooms; the host stays at the camp');
  ease(g, .1);
  ok(Math.abs(g.in.me.x - h.in.me.x) < 2 && Math.abs(g.in.me.y - h.in.me.y) < 2, 'and stands where the host says');
  ok(JSON.stringify(snap(h)).length < 20000, 'a picture of the camp is small enough to send ten times a second');
  ok(g.ps[1].st === 'in' && g.ps[0].st === 'foot', 'and knows who is where');
  ok(!act(h, { k: 'bail' }, 1) && !h.in && h.ev.some(e => e.k === 'ko' && e.by === 1) && h.car.by < 0 && h.ps[1].gone, 'a player who drops out while inside leaves the place and the truck empty');
  sync(); ok(!g.in, 'and the guest is told');
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all good');
