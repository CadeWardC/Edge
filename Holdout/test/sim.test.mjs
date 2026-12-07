// node Holdout/test/sim.test.mjs
// Plays whole runs without a browser: a boss every fifth round and a scavenging round after it, the same seed
// gives the same run, a camp nobody tends falls, a tended one holds, and nonsense commands are refused.
import { upkeep, rifles, nests, nestMul, slots, create as make, used, fits, step, act, left, bldAt, forecast, room, within, DT, IW, IH, DOOR } from '../js/sim.js';
import { snap, apply, ease, slim } from '../js/sync.js';
import { C, N, W, GX, GY, HQX, HQY, PLAYER, BUILD, CARUP, ZOM, WEAPON, THROW, RADIO, COIN, CRATE, ROAM, CAR, TREE, CREW, DAY, NIGHT, NEST, DROP, KIT, SCOUT } from '../js/data.js';

// Most of these build things to see what they then do, so they are put up at once; the whole runs below build them by hand.
const create = (...a) => { const s = make(...a); s.quick = true; s.shop = 1; s.crewN = 1; for (const p of s.ps) p.thr = { molotov: 1, decoy: 1, flare: 1 }; return s; };      // ...with the workshop's things unlocked and one of everything to throw
let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.error('FAIL', msg); } else console.log('ok  ', msg); };

// A plain player: towers close to the bunker, a ring of walls with wire in the gaps, upgrades when there are guns,
// and a truck that goes for the nearest place with crates whenever it is home. At a place, somebody goes in,
// searches the nearest crate until the bag is full or the place is empty, and walks out.
const TOWERS = [[2, -3], [-3, -3], [2, 2], [-3, 2], [0, -3], [-1, 2], [2, 0], [-3, -1], [4, -1], [-5, 0], [0, 4], [-1, -5]];
const ORDER = ['gun', 'gun', 'sniper', 'gun', 'flame', 'gun', 'sniper', 'light', 'gun', 'flame', 'sniper', 'gun'];
const WXY = (p, x, y) => [(p.ox + x) * 16 + 8, (p.oy + y) * 16 + 8], wait = (s, secs) => { for (let i = 0; i < secs / DT; i++) step(s); };
// The floor next to a crate, where somebody has to stand to search it.
function nextTo(p, cr) {
  const d = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => { const x = cr.x + dx, y = cr.y + dy; return x > 0 && y > 0 && x < IW - 1 && y < IH && !p.tiles[x + y * IW] && !p.crates.some(c => c.x === x && c.y === y); });
  return d ? WXY(p, cr.x + d[0], cr.y + d[1]) : null;
}
function beside(a, p, cr) { [a.x, a.y] = nextTo(p, cr); a.gx = null; a.st = 'foot'; a.search = 0; }
// The plain player's trip out: drive to a place, get out, walk in, search what is there a bag at a time, carry
// each bag back to the truck, and drive home before dark or when hurt.
const TRIP = new WeakMap();
function scavenge(s) {
  const c = s.car, me = s.ps[0]; let st = TRIP.get(s); if (!st) TRIP.set(s, st = { k: '' });
  if ((me.bleed || me.hp < 50) && me.st !== 'down') { if (!me.band) act(s, { k: 'craft', what: 'band' }); if (me.band) act(s, { k: 'band' }); }      // a wound is bandaged, and more are made at the bench
  if (!c || c.state === 'wreck' || me.st === 'down') { st.k = ''; return; }
  if (!st.k) {
    if (me.st === 'car' && c.state === 'home') { act(s, { k: 'exit' }); return; }
    if (c.state === 'out' && me.st === 'foot') { act(s, { k: 'home' }); st.k = 'back'; return; }      // the truck was left out there: fetch it
    if (c.state === 'home' && !c.wp.length && c.hp > c.max * .7 && me.hp > 60 && (s.kind === 'scav' && s.timer > 35 || s.phase === 'build' && s.timer > 30)) {
      let best = -1, bd = 1e9;
      s.pois.forEach((p, i) => { const d = Math.hypot(p.x - c.x, p.y - c.y) - (p.part === 1 ? 500 : 0) - (p.type === 'gas' && s.res.fuel + c.fuel < 150 ? 500 : 0); if ((p.crates.length || p.surv) && d < bd) { bd = d; best = i; } });
      if (best >= 0 && (c.fuel > 60 || (s.res.fuel < 1 && c.fuel > 20))) { act(s, { k: 'go', poi: best, clear: true }); st.k = 'out'; st.poi = best; st.t = s.t; }
    }
    return;
  }
  const p = s.pois[st.poi];
  if (st.k === 'out') { if (c.at === st.poi && me.st === 'car') { act(s, { k: 'exit' }); st.k = 'loot'; } else if (s.t - st.t > 60) st.k = 'back'; return; }
  if (st.k === 'loot') {
    if (me.st !== 'foot') { st.k = 'back'; return; }
    const space = c.cap - c.cargo.length - me.bag.length, late = s.phase === 'build' ? s.timer < 14 : s.kind !== 'scav' || s.timer < 20;
    const list = p.crates.filter(q => nextTo(p, q) && (q.k !== 'part' || (!me.bag.length && space >= RADIO.weight)));
    if (me.hp < 40 || late || space <= 0 || (!list.length && !p.surv)) st.k = 'back';
    else if (used(me) >= PLAYER.slots) act(s, { k: 'move', x: c.x, y: c.y });      // to the truck, to empty the bag
    else if (me.gx == null && !(me.search > 0)) {
      const cr = list.sort((a, b) => (b.k === 'part') - (a.k === 'part') || Math.hypot(...nextTo(p, a).map((v, i) => v - (i ? me.y : me.x))) - Math.hypot(...nextTo(p, b).map((v, i) => v - (i ? me.y : me.x))))[0];
      const [x, y] = cr ? nextTo(p, cr) : WXY(p, p.sv % IW, p.sv / IW | 0);
      if (Math.hypot(x - me.x, y - me.y) > 3) act(s, { k: 'move', x, y });
    }
    return;
  }
  if (st.k === 'back') { if (c.state === 'home') st.k = ''; else if (me.st === 'car' ? !c.wp.length : !me.want) act(s, { k: 'home' }); }
}
function bot(s, o) {
  s.crew.forEach((m, i) => { const want = i === 0 ? 'builder' : i === 4 ? 'cook' : 'watch'; if (m.st === 'ok' && m.job !== want) act(s, { k: 'job', id: m.id, job: want }); });      // one builds, the fourth cooks, the rest keep watch
  if (s.hq.hp < s.hq.max - 90) act(s, { k: 'mend' });
  const keep = s.car && !s.radio && !s.endless ? RADIO.cost.scrap : 0, save = s.res.scrap < keep + 30;     // once there is a truck, some materials are put by for the radio
  const gears = cost => !cost.gear || s.res.gear - cost.gear >= (s.car && !s.radio && !s.endless ? RADIO.cost.gear : 0);      // gears are spent only once the radio's are put by
  if (s.parts >= RADIO.parts && s.phase === 'build' && s.round >= (o.call || 7)) act(s, { k: 'radio' });
  { const a = s.ps[0], pi = a.st === 'foot' ? within(s, a.x, a.y) : -1, z = a.st === 'foot' && (pi >= 0 ? s.pois[pi].zin.filter(z => z.awake && z.hp > 0) : s.zs.filter(z => z.lurk < 0 && z.hp > 0)).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];
    if (Math.round(s.t / DT) % 6 === 0) act(s, { k: 'aim', x: z && Math.hypot(z.x - a.x, z.y - a.y) < 110 ? z.x - a.x : 0, y: z && Math.hypot(z.x - a.x, z.y - a.y) < 110 ? z.y - a.y : 0 }); }
  if (Math.round(s.t / DT) % 30) return;
  if (o.truck && s.round >= (o.car || 3) && (s.phase === 'build' || s.kind === 'scav') && !s.car && !s.blds.some(b => b.type === 'garage')) { if (act(s, { k: 'build', type: 'garage', x: C + 2, y: C + 3 })) return; }
  if (o.truck && !s.car && s.blds.some(b => b.type === 'garage' && !b.site)) act(s, { k: 'buycar' });
  if (!save) TOWERS.some(([dx, dy], i) => {
    if (bldAt(s, C + dx, C + dy)) return false;
    if (BUILD[ORDER[i]].needs && !s.shop) { if (s.blds.some(b => b.type === 'shop')) return true; if (!gears(BUILD.shop.cost)) return false; act(s, { k: 'build', type: 'shop', x: C - 2, y: C + 3 }); return true; }      // the workshop comes before what it unlocks
    if (!gears(BUILD[ORDER[i]].cost)) return false;      // no gears for it yet: the next plain one instead
    act(s, { k: 'build', type: ORDER[i], x: C + dx, y: C + dy }); return true;
  });
  for (const b of s.blds) if (BUILD[b.type].range && s.res.scrap > 110 && !save && BUILD[b.type].up[b.lv] && gears(BUILD[b.type].up[b.lv])) act(s, { k: 'up', x: b.tx, y: b.ty });
  if (s.res.scrap > 40 + keep) for (let i = -6; i <= 5; i++) for (const [x, y] of [[i, -6], [i, 5], [-6, i], [5, i]]) if (!bldAt(s, C + x, C + y) && s.res.scrap > 40 + keep) act(s, { k: 'build', type: (i + 6) % 4 === 3 ? 'wire' : i === 0 || i === -1 ? 'gate' : 'wall', x: C + x, y: C + y });
  for (const b of s.blds) if ((b.type === 'wall' || b.type === 'gate') && s.res.scrap > 90 + keep) act(s, { k: 'up', x: b.tx, y: b.ty });
  const me = s.ps[0];                                    // on foot, go and pick up what the dead dropped, never far from the bunker
  if (me.st === 'foot' && !(TRIP.get(s) || {}).k) {
    const job = s.blds.filter(b => b.site || b.upw).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];      // what has been placed is built first
    const near = job ? { x: job.x, y: job.y + 14 } : s.coins.filter(q => Math.hypot(q.x - HQX, q.y - HQY) < 130).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    act(s, { k: 'move', x: near ? near.x : HQX, y: near ? near.y : GY + 24 });
  }
  const c = s.car;
  scavenge(s);
  if (c && c.state === 'home') {
    for (const u of ['ram', 'cargo', 'armor', 'lights']) if (s.res.scrap > 110 + keep && CARUP[u].cost[c.up[u]] && gears(CARUP[u].cost[c.up[u]])) act(s, { k: 'carup', u });
  }
  if (s.phase === 'build' && s.timer > 2 && s.timer < DAY.secs - 170 && !(TRIP.get(s) || {}).k && (!c || c.state === 'home') && !s.blds.some(b => b.site || b.upw)) {      // nothing left to do with the day: wait for night
    const worth = c && c.fuel > 60 && me.hp > 60 && s.timer > 30 && s.pois.some(p => p.crates.length || p.surv);
    if (!worth) act(s, { k: 'start' });
  }
}
function run(seed, o = {}) {
  const s = make(seed), kinds = [], log = { loot: 0, joined: 0, ko: 0, visits: 0, bosses: [], wx: new Set(), night: 0, parts: 0, final: 0, loud: [] };
  for (let i = 0; i < (o.minutes || 80) * 60 / DT && s.phase !== 'over' && (s.phase !== 'won' || o.endless); i++) {
    if (s.phase === 'won') act(s, { k: 'endless' });
    if (!o.idle) bot(s, { truck: o.truck !== false });
    step(s);
    for (const e of s.ev) {
      if (e.k === 'round') { kinds[e.round] = e.kind; log.loud.push(e.loud); if (e.kind === 'final') log.final = e.round; log.wx.add(s.wx); log.night = Math.max(log.night, s.night); if (e.boss) log.bosses.push(e.boss); }
      if (e.k === 'pdown') log.ko++; if (e.k === 'parked') log.visits++;
      if (e.k === 'unload') { log.loot++; log.joined += e.got.surv || 0; log.parts += e.got.part || 0; }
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
  const { s, kinds, log } = run(4);
  ok(s.phase === 'won' && log.parts === RADIO.parts && s.radio === 2, `a tended camp brings the radio home and is flown out (seed 4: last night was round ${log.final}, ${s.kills} kills, ${(s.t / 60).toFixed(1)} minutes, bunker ${s.hq.hp | 0}/${s.hq.max})`);
  ok(s.t / 60 <= 60, `a whole run takes no more than 60 minutes (${(s.t / 60).toFixed(1)})`);
  ok(kinds[5] === 'boss' && kinds[1] === 'wave' && (log.final <= 6 || kinds[6] === 'scav'), 'round 5 is a boss round and the one after it is for scavenging');
  ok(log.loot >= 3, `the truck came home with supplies ${log.loot} times and ${log.joined} survivor(s), after ${log.visits} trips inside (${log.ko} of them driven out)`);
  ok(Math.max(...log.loud) > Math.min(...log.loud), `noise made the waves bigger or smaller: ${Math.min(...log.loud)}% to ${Math.max(...log.loud)}%`);
}
{
  const runs = [1, 2, 3, 5, 6, 7].map(seed => run(seed)), wins = runs.filter(r => r.s.phase === 'won').length;
  ok(wins >= 2 && wins <= 6, `the plain player is flown out of ${wins} of 6 other maps (rounds ${runs.map(r => r.s.round).join(', ')}; minutes ${runs.map(r => (r.s.t / 60).toFixed(0)).join(', ')}; parts ${runs.map(r => r.s.parts).join(', ')}; end ${runs.map(r => r.s.kind + "/radio" + r.s.radio + "/blds" + r.s.blds.length + "/car" + (r.s.car ? r.s.car.state : "-")).join(", ")}; trips ${runs.map(r => r.log.loot + '/' + r.log.visits + '/' + r.log.ko).join(', ')})`);
  ok(runs.every(r => r.s.phase !== 'build' && r.s.phase !== 'wave' || r.s.t / 60 >= 54), 'every run ends one way or the other');
  const far = [1, 2, 3].map(seed => run(seed, { truck: false, minutes: 80 }).s);
  ok(far.every(s => s.phase === 'over'), `without a truck there is no radio and no way out: the same player falls in rounds ${far.map(s => s.round).join(', ')}`);
}
{
  const { s } = run(3, { idle: true });
  ok(s.phase === 'over' && s.round >= 2 && s.round <= 8, `a camp nobody tends falls (round ${s.round})`);
}
{
  const a = run(11, { until: 8 }).s, b = run(11, { until: 8 }).s, c = run(12, { until: 8 }).s;
  ok(digest(a) === digest(b), 'the same seed gives the same run');
  ok(JSON.stringify(a.pois.map(p => [p.type, p.tx, p.ty])) !== JSON.stringify(c.pois.map(p => [p.type, p.tx, p.ty])), 'another seed gives another map');
}
{
  const { s, kinds, log } = run(4, { endless: true, minutes: 60, until: 16 });
  const hp = t => ZOM[['butcher', 'alpha', 'colossus'][(t - 1) % 3]].hp * Math.pow(1.5, t - 1);
  ok(s.endless && s.round > log.final, `it can go on after the rescue (reached round ${s.round}); bosses: ${log.bosses.join(', ')}`);
  ok(hp(4) > hp(1) * 3, 'the fourth boss is the first one again, more than three times as tough');
}
{
  const s = create(5), cash = s.res.scrap;
  ok(act(s, { k: 'build', type: 'gun', x: 2, y: 2 }) && s.res.scrap === cash, 'nothing can be built far from camp');
  ok(act(s, { k: 'build', type: 'gun', x: C, y: C }) !== '', 'nor on the bunker');
  ok(act(s, { k: 'build', type: 'nuke', x: C + 3, y: C }) !== '' && act(s, null) !== '' && act(s, { k: 'go', x: NaN, y: 1 }) !== '', 'nonsense is refused');
  s.res.scrap = 0;
  ok(/NEED 25 MORE SCRAP/.test(act(s, { k: 'build', type: 'gun', x: C + 3, y: C })), 'what cannot be paid for says what is missing');
  s.res = { gear: 99, scrap: 9999, food: 0, ammo: 999 };
  ok(act(s, { k: 'build', type: 'wall', x: C + 3, y: C }) === '' && act(s, { k: 'up', x: C + 3, y: C }) === '' && act(s, { k: 'up', x: C + 3, y: C }) === '' && act(s, { k: 'up', x: C + 3, y: C }) !== '' && bldAt(s, C + 3, C).max === BUILD.wall.hp[2], 'a wall is reinforced twice');
  ok(act(s, { k: 'buycar' }) === '' && Object.keys(CARUP).every(u => act(s, { k: 'carup', u }) === '') && s.car.up.ram === 1 && s.car.cap === 10, 'the truck takes every upgrade');
  act(s, { k: 'go', poi: 0, clear: true });
  for (let i = 0; i < 60 / DT && s.car.at < 0; i++) { s.zs = []; step(s); }
  const p = s.pois[0], n = p.crates.length, a0 = s.ps[0];
  ok(s.car.at === 0 && a0.st === 'car' && !s.car.cargo.length, 'sent to a place, you walk to the truck, drive there and park at the door');
  act(s, { k: 'exit' }); p.zin.length = 0; s.zs = []; s.ev.length = 0;
  beside(a0, p, p.crates.find(c => CRATE[c.k])); wait(s, 1);
  ok(p.crates.length === n - 1 && a0.bag.length === 1 && s.ev.some(e => e.k === 'loot'), 'standing still beside a crate searches it, and what was in it goes in the bag');
  a0.x = s.car.x + 10; a0.y = s.car.y; a0.gx = null; step(s);
  ok(!a0.bag.length && s.car.cargo.length === 1, 'carried up to the truck, the bag goes in the back');
  act(s, { k: 'home' }); for (let i = 0; i < 90 / DT && s.car.state !== 'home'; i++) { s.zs = []; step(s); }
  ok(s.car.state === 'home' && !s.car.cargo.length, 'and driven home, it is unloaded');
  for (const q of create(31).pois) {
    const seen = new Set([DOOR]), list = [DOOR];
    for (let h = 0; h < list.length; h++) for (const d of [-IW, IW, -1, 1]) { const j = list[h] + d; if (j >= 0 && j < IW * IH && !seen.has(j) && !q.tiles[j]) { seen.add(j); if (!q.crates.some(c => c.x + c.y * IW === j)) list.push(j); } }
    if (q.crates.some(c => !seen.has(c.x + c.y * IW)) || !seen.has(q.sv)) failed++, console.error('FAIL a crate or survivor cannot be reached in the', q.type);
  }
  ok(true, 'every crate and survivor in every place can be walked to');
  { const t = create(9), b = t.ps[0], q = t.pois[2]; t.zs = []; q.zin.length = 0; [b.x, b.y] = WXY(q, 5, IH - 2); b.bag = ['scrap']; b.hp = 1;
    q.zin.push({ id: 0, type: 'brute', in: true, x: b.x, y: b.y - 10, hp: 999, max: 999, cd: 0, rp: 0, path: [], awake: true, dir: 1 });
    wait(t, 3);
    ok(b.st === 'down' && !b.bag.length && t.coins.some(o => o.bag), 'whoever is hurt too badly inside goes down there, and the bag lies where they fell'); }
  s.res.food = 0; s.hq.hp = s.hq.max = 1e6;
  for (let i = 0; i < 300 / DT && s.round < 2; i++) { if (s.phase === 'build') act(s, { k: 'start' }); step(s); }
  ok(s.fed === -1, 'a camp with no food goes hungry');
}

// ---- building must never stall the game: every wall redraws the zombies' paths ----
{
  const s = create(1); s.res.scrap = 9999; s.res.gear = 99;
  let worst = 0, n = 0;
  for (let y = C - 8; y < C + 9; y++) for (let x = C - 8; x < C + 9; x++) { if (act(s, { k: 'build', type: (x + y) % 3 ? 'wall' : 'wire', x, y })) continue; n++; const t = performance.now(); step(s); worst = Math.max(worst, performance.now() - t); }
  ok(n > 150 && worst < 60, `working out the paths again after a wall goes up is quick (${worst.toFixed(1)} ms at worst)`);
}

// ---- the players themselves: on foot at the camp, in the truck, down and up again ----
{
  const s = create(5, 2), a = s.ps[0], b = s.ps[1];
  ok(s.ps.length === 2 && a.st === 'foot' && Math.hypot(a.x - b.x, a.y - b.y) > 4, 'every player has somebody standing at the camp');
  act(s, { k: 'move', x: a.x + 60, y: a.y + 40 }, 0);
  const x0 = a.x; for (let i = 0; i < 5 / DT; i++) step(s);
  ok(Math.abs(a.x - x0 - 60) < 2 && b.gx == null, 'a tap sends your own player walking, and nobody else');
  s.res = { gear: 99, scrap: 9999, food: 30, ammo: 999 };
  act(s, { k: 'buycar' }, 0);
  ok(!act(s, { k: 'go', poi: 0, clear: true }, 0) && a.want && s.car.by < 0, 'sent off from a distance, the player walks to the truck first');
  for (let i = 0; i < 8 / DT && s.car.by < 0; i++) step(s);
  ok(s.car.by === 0 && a.st === 'car' && s.car.wp.length === 1, 'then climbs in and drives');
  ok(act(s, { k: 'go', poi: 1 }, 1) === 'SOMEBODY ELSE IS DRIVING', 'one driver at a time');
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
  s.zs = []; a.x = b.x + 200; act(s, { k: 'stick', x: 1, y: 0 }, 1); const bx = b.x; for (let i = 0; i < 1 / DT; i++) step(s);
  ok(b.st === 'down' && b.x - bx > 8 && b.x - bx < 20 && !act(s, { k: 'throw', t: 'flare', x: b.x + 30, y: b.y }, 1) && s.fld.length === 1, 'but a downed player can still crawl and throw');
  act(s, { k: 'stick', x: 0, y: 0 }, 1);
  for (let i = 0; i < 20 / DT && b.st === 'down'; i++) step(s);
  ok(b.st === 'foot' && b.hp === b.max, 'then they are back on their feet at the camp');
  b.hp = 0; step(s); s.ev.length = 0; a.x = b.x + 8; a.y = b.y; a.gx = null;
  for (let i = 0; i < 4 / DT && b.st === 'down'; i++) step(s);
  ok(b.st === 'foot' && b.hp === b.max * .5 && s.ev.some(e => e.k === 'pup' && e.friend === 0), 'a friend standing over them gets them up where they lie');
  s.zs.push({ ...z, id: 9998, x: 300, y: 300, hp: 50 }); act(s, { k: 'ping', x: 300, y: 300 }, 1);
  ok(s.zs.some(q => q.id === 9998 && q.lit > 3), 'calling out a spot lights up what stands there');
  s.zs = []; s.ev.length = 0;
  act(s, { k: 'build', type: 'wall', x: C, y: C - 5 }); const w = bldAt(s, C, C - 5); w.hp = 5; act(s, { k: 'move', x: w.x, y: w.y + 14 }, 0);
  for (let i = 0; i < 12 / DT; i++) step(s);
  ok(a.fix > 0 && w.hp > 60, 'standing by something damaged, a player mends it');
}

// ---- weapons, coins, things to throw, rage and noise ----
{
  const mk = (s, x, y, hp = 40, type = 'walker') => { const z = { id: s.id++, type, x, y, hp, max: hp, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 9, hx: x, hy: y, wx: x, wy: y, wt: 1e9, chase: false, dir: 1, e: -1 }; s.zs.push(z); return z; };
  const s = create(5), a = s.ps[0];
  s.res.scrap = 9999; s.res.gear = 99; a.thr = { molotov: 0, decoy: 0, flare: 0 };
  ok(Object.keys(WEAPON).every(w => !act(s, { k: 'arm', w })) && Object.keys(s.own).length === 6 && a.w === 'flamer', 'every weapon can be bought, and the last one bought is in hand');
  const cash = s.res.scrap; act(s, { k: 'arm', w: 'bat' });
  ok(s.res.scrap === cash && a.w === 'bat', 'what the camp owns is swapped for nothing');
  act(s, { k: 'aim', x: 1, y: 0 });                    // nothing is fired unless the stick is pushed
  let z = mk(s, a.x + 14, a.y, 500), far = mk(s, a.x + 60, a.y, 500); const n0 = s.noise;
  for (let i = 0; i < 2 / DT; i++) step(s);
  ok(z.hp < 500 && far.hp === 500 && z.x > a.x + 20 && s.noise === n0, 'the bat hits what is at arm\'s length, knocks it back and makes no noise');
  s.zs = []; act(s, { k: 'arm', w: 'shotgun' }); a.cd = 0;
  const two = [mk(s, a.x + 30, a.y - 8, 500), mk(s, a.x + 30, a.y + 8, 500)], behind = mk(s, a.x - 45, a.y, 500);
  for (let i = 0; i < 12 && two[0].hp === 500; i++) step(s);
  ok(two.every(q => q.hp < 500) && behind.hp === 500 && s.noise > n0 + 1, 'the shotgun hits everything in front of it, and is heard');
  s.zs = []; act(s, { k: 'arm', w: 'pistol' }); a.cd = 0; s.coins = [];
  z = mk(s, a.x + 50, a.y, 5); const c0 = s.res.scrap;
  for (let i = 0; i < 20 && z.hp > 0; i++) step(s);
  ok(z.hp <= 0 && s.res.scrap === c0 && s.coins.length === 1 && s.coins[0].v === ZOM.walker.drop && a.rage > 0, 'a kill pays nothing by itself: it leaves scrap on the ground, and feeds the rage bar');
  act(s, { k: 'move', x: s.coins[0].x, y: s.coins[0].y }); const c1 = s.res.scrap;
  for (let i = 0; i < 3 / DT && s.coins.length; i++) step(s);
  ok(!s.coins.length && s.res.scrap > c1 && s.ev.some(e => e.k === 'coin'), 'walking over the scrap picks it up');
  z = mk(s, a.x + 300, a.y, 5); z.hp = 0; s.zs.pop(); s.coins.push({ id: 1, x: 5, y: 5, v: 3, t: 1 }); const c2 = s.res.scrap;
  for (let i = 0; i < 2 / DT; i++) step(s);
  ok(!s.coins.length && s.res.scrap === c2, 'a coin nobody fetches is gone after a few seconds');
  for (let i = 0; i < 9; i++) { const q = mk(s, a.x + 40, a.y, 1); a.cd = 0; step(s); }
  ok(a.fury > 0 && s.ev.some(e => e.k === 'rage'), 'kills in a row set a player raging');
  const x0 = a.x; act(s, { k: 'stick', x: 1, y: 0 }); for (let i = 0; i < 30; i++) step(s); act(s, { k: 'stick', x: 0, y: 0 });
  ok(a.x - x0 > PLAYER.spd * 1.2, 'which makes them faster on their feet');
  // the aiming stick
  a.x += 40; s.zs = []; s.coins = []; a.fury = 0; a.rage = 0; a.w = 'pistol'; a.cd = 0;
  const east = mk(s, a.x + 50, a.y, 500), west = mk(s, a.x - 20, a.y, 500);
  act(s, { k: 'aim', x: 1, y: 0 }); for (let i = 0; i < 40; i++) step(s);
  ok(east.hp < 500 && west.hp === 500 && a.dir === 1, 'the aiming stick shoots the way it is pushed, not at whatever is closest');
  s.zs = []; a.cd = 0; s.ev.length = 0; const nz = s.noise; act(s, { k: 'aim', x: 0, y: -1 }); step(s);
  ok(s.ev.some(e => e.k === 'shot' && e.by === 0) && s.noise > nz, 'at nothing, if there is nothing there');
  act(s, { k: 'aim', x: 0, y: 0 }); mk(s, a.x - 20, a.y, 500); a.cd = 0; step(s);
  for (let i = 0; i < 30; i++) step(s);
  ok(s.zs[0].hp === 500, 'and let go, nothing is fired, even at a zombie within reach');

  // thrown things
  s.zs = []; s.fld = []; s.ev.length = 0; a.fury = 0; a.tcd = 0; a.thr = { molotov: 1, decoy: 1, flare: 1 };
  ok(act(s, { k: 'throw', t: 'brick', x: 1, y: 1 }) !== '' && !act(s, { k: 'throw', t: 'molotov', x: a.x + 900, y: a.y }) && a.thr.molotov === 0 && s.fld[0].x - a.x < 121, 'a throw only goes so far, and uses one up');
  z = mk(s, s.fld[0].x, a.y, 60); z.lurk = 9;
  for (let i = 0; i < 5 / DT; i++) step(s);
  ok(z.hp <= 0 && act(s, { k: 'throw', t: 'molotov', x: 1, y: 1 }) === 'NONE LEFT', 'a molotov burns what stands in it');
  a.x = HQX; a.y = HQY + 40; ok(!act(s, { k: 'buythr', t: 'molotov' }) && a.thr.molotov + s.thr.molotov === 1, 'more can be made at the workbench');
  s.zs = []; s.fld = []; a.tcd = 0;
  z = mk(s, a.x + 150, a.y + 140, 500); z.lurk = -1; z.spd = 20; z.cd = 0;
  act(s, { k: 'throw', t: 'decoy', x: a.x + 50, y: a.y + 100 }); a.w = 'bat'; const lx = s.fld[0].x, ly = s.fld[0].y;
  for (let i = 0; i < 5 / DT; i++) step(s);
  ok(Math.hypot(z.x - lx, z.y - ly) < 14, 'a noisemaker drags zombies to where it lands');
  s.zs = []; s.fld = []; a.tcd = 0; s.night = .88; a.w = 'pistol';
  z = mk(s, a.x + 100, a.y, 500); act(s, { k: 'throw', t: 'flare', x: z.x, y: z.y });
  for (let i = 0; i < 1 / DT; i++) step(s);
  ok(z.lit > 0, 'a flare lights up what is near it');
}
// ---- the horde remembers, and the radio is the way out ----
{
  const s = create(8), side = (s.next.edges[0] + 2) % 4;
  act(s, { k: 'start' }); step(s); s.q = [];
  const z = { id: s.id++, type: 'walker', x: HQX + 20, y: HQY, hp: 1e6, max: 1e6, spd: 10, cd: 0, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: -1, hx: 0, hy: 0, wx: 0, wy: 0, wt: 0, chase: false, dir: 1, e: side };
  s.zs = [z]; for (let i = 0; i < 3 / DT; i++) step(s);
  z.hp = 0; step(s); const calm = s.timer; for (let i = 0; i < (NIGHT.calm + 1) / DT && s.phase === 'wave'; i++) step(s);
  ok(calm <= NIGHT.calm && calm > NIGHT.calm - 1, 'with the last of them dead the night is quiet, and morning is a few seconds off');
  ok(s.phase === 'build' && s.mem === side && s.next.edges[0] === side && s.next.why === 'breach', 'the next wave comes back to the side where the last one got its teeth in');
  s.scav = [0, 0, 5, 0]; s.round = 4; s.mem = -1;
  ok(forecast(s, 5).edges[0] === 2 && forecast(s, 5).why === 'scav', 'and a boss comes from the side that has been looted most');
  // noise
  const q = create(8), l = create(8); l.noise = 100;
  act(q, { k: 'start' }); act(l, { k: 'start' }); step(q); step(l);
  ok(l.q.length > q.q.length * 1.5 && l.noise < 100, 'a loud camp draws a bigger wave, and then the noise dies down');
  // the radio
  const t = create(9), pi = t.pois.findIndex(p => p.part === 1), p = t.pois[pi];
  ok(t.pois.filter(o => o.part === 1).length === RADIO.parts && t.pois.every(o => !o.part || (o.crates[0].k === 'part' && o.zin.some(z => z.type === 'warden'))), 'three places hold a radio part, each with a warden standing over it');
  ok(/MORE RADIO PART/.test(act(t, { k: 'radio' })), 'no radio without the parts');
  t.res = { gear: 99, scrap: 9999, food: 99, ammo: 999 }; t.timer = 1e9; t.zs = []; p.zin.length = 0; const b = t.ps[0];
  b.bag = ['food']; beside(b, p, p.crates[0]); wait(t, 1);
  ok(p.part === 1 && t.ev.some(e => e.k === 'full' && e.part), 'a part is heavy: it needs the whole bag to itself');
  b.bag = []; b.search = 0; t.ev.length = 0; wait(t, 1);
  ok(p.part === 2 && b.bag.length === RADIO.weight && p.crates.every(c => c.k !== 'part'), 'with the bag empty, it is picked up');
  b.hp = 0; step(t);
  ok(b.st === 'down' && p.part === 1 && p.crates[0].k === 'part', 'dropped, it is back where it was');
  b.st = 'foot'; b.hp = 100; b.search = 0; beside(b, p, p.crates[0]); wait(t, 1);
  act(t, { k: 'move', x: GX, y: GY + 10 }); for (let i = 0; i < 300 / DT && b.bag.length; i++) { t.zs = []; step(t); }
  ok(t.parts === 1 && p.part === 3, 'and carried home, it counts');
  t.parts = RADIO.parts; t.zs = [];
  ok(!act(t, { k: 'radio' }) && t.radio === 1 && t.next.kind === 'final' && t.next.edges.length === 4 && act(t, { k: 'radio' }) !== '', 'with all three the radio goes up, and the last night comes from every side');
  for (let x = C - 4; x <= C + 3; x++) for (let y = C - 4; y <= C + 3; y++) act(t, { k: 'build', type: 'sniper', x, y });
  t.hq.max = t.hq.hp = 1e6; if (t.phase === 'build') act(t, { k: 'start' });
  let secs = 0; for (let i = 0; i < 400 / DT && t.phase !== 'won' && t.phase !== 'over'; i++) { step(t); if (t.kind === 'final') secs += DT; }
  ok(t.phase === 'won' && Math.abs(secs - RADIO.secs) < 1 && t.radio === 2, `hold out ${RADIO.secs} seconds of it and the helicopter comes`);
  ok(!act(t, { k: 'endless' }) && t.phase === 'build' && t.next.kind !== 'final', 'after which the camp can stay and fight on');
}


// ---- the stick: a direction held until it changes, for walking and for driving ----
{
  const s = create(5), a = s.ps[0];
  act(s, { k: 'stick', x: 1, y: 0 }); const x0 = a.x, y0 = a.y; for (let i = 0; i < 2 / DT; i++) step(s);
  ok(a.x - x0 > PLAYER.spd * 1.6 && Math.abs(a.y - y0) < 1, 'pushing the stick walks the player that way');
  act(s, { k: 'stick', x: 0, y: 0 }); step(s); const x1 = a.x; for (let i = 0; i < 30; i++) step(s);
  ok(a.x === x1 && a.gx == null, 'and letting go stops them');
  s.res.scrap = 9999; s.res.gear = 99; act(s, { k: 'buycar' }); act(s, { k: 'move', x: s.car.x, y: s.car.y + 10 }); for (let i = 0; i < 6 / DT; i++) step(s);
  act(s, { k: 'board' }); const cx0 = s.car.x; act(s, { k: 'stick', x: 0, y: -1 }); for (let i = 0; i < 2 / DT; i++) step(s);
  ok(a.st === 'car' && s.car.state === 'out' && s.car.x - cx0 > 60 && Math.abs(s.car.y - GY) < 2, 'at the wheel, pushing up drives the truck the way it is facing');
  act(s, { k: 'stick', x: .7, y: -.7 }); for (let i = 0; i < 1 / DT; i++) step(s);
  ok(s.car.a > .5 && s.car.y > GY + 5, 'sliding the wheel to the right turns it to its right');
  const cx1 = s.car.x, cy1 = s.car.y, a1 = s.car.a; act(s, { k: 'stick', x: 0, y: 1 }); for (let i = 0; i < 1 / DT; i++) step(s);
  ok((s.car.x - cx1) * Math.cos(a1) + (s.car.y - cy1) * Math.sin(a1) < -10 && Math.abs(s.car.a - a1) < .01, 'pulling it down backs the truck up without turning it round');
  act(s, { k: 'stick', x: 1, y: 0 }); step(s); step(s); const cx2 = s.car.x; for (let i = 0; i < 20; i++) step(s);
  ok(s.car.x === cx2, 'the wheel alone, with no pedal, moves nothing');
  { const z = { id: s.id++, type: 'walker', x: s.car.x + 40, y: s.car.y, hp: 500, max: 500, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: -1, hx: 0, hy: 0, wx: 0, wy: 0, wt: 1e9, chase: false, dir: 1, e: -1 }; s.zs.push(z);
    for (let i = 0; i < 1 / DT; i++) { z.x = s.car.x + 40; z.y = s.car.y; step(s); }
    ok(z.hp < 500, 'the driver shoots without aiming'); s.zs = []; }
  act(s, { k: 'stick', x: 0, y: 0 }); step(s); step(s); const cy = s.car.y; for (let i = 0; i < 60; i++) step(s);
  ok(s.car.y === cy && !s.car.wp.length, 'which stops where the stick is let go');
  const p = s.pois[0]; s.car.x = p.x - 30; s.car.y = p.y + 16; s.car.a = 0; act(s, { k: 'stick', x: 0, y: -1 }); for (let i = 0; i < 12; i++) step(s);
  act(s, { k: 'stick', x: 0, y: 0 }); step(s);
  ok(s.car.at === 0, 'let go beside a place and the truck is parked there');
}

// ---- playing together: the rules for several players, and a guest's copy kept in step by the host's pictures ----
{
  const a = create(77, 1), b = create(77, 4);
  ok(b.res.scrap > a.res.scrap && b.np === 4 && create(77, 9).np === 4, 'a bigger crew starts with a little more, and four is the most');
  act(a, { k: 'start' }); act(b, { k: 'start' }); step(a); step(b);
  ok(b.q.length > a.q.length, 'more players bring a bigger wave');

  const h = create(31, 2), g = create(31, 2); g.me = 1;
  ok(JSON.stringify(h.pois.map(p => [p.tx, p.ty, [...p.tiles]])) === JSON.stringify(g.pois.map(p => [p.tx, p.ty, [...p.tiles]])), 'both phones lay out the same map from the seed');
  h.res = { gear: 99, scrap: 9999, food: 30, ammo: 999 };
  act(h, { k: 'build', type: 'gun', x: C - 4, y: C - 2 }, 1); act(h, { k: 'buycar' }, 1); act(h, { k: 'go', poi: 3, clear: true }, 1); act(h, { k: 'start' }, 1);
  const sync = () => apply(g, JSON.parse(JSON.stringify(snap(h))));
  for (let i = 0; i < 40 / DT && h.car.at < 0; i++) { step(h); if (i % 3 === 0) sync(); }
  sync();
  ok(h.car.at === 3 && g.car.at === 3 && g.blds.length === h.blds.length && g.zs.length === h.zs.length && g.round === 1, 'the guest sees the truck, the buildings and the zombies the host has');
  ok(bldAt(g, C - 4, C - 2) && bldAt(g, C - 4, C - 2).type === 'gun' && left(g) === left(h) && g.res.scrap === h.res.scrap, 'and can read the camp as if it were its own');
  const kept = bldAt(g, C - 4, C - 2); sync();
  ok(bldAt(g, C - 4, C - 2) === kept, 'a building stays the same object from one picture to the next');
  act(h, { k: 'exit' }, 1); [h.ps[1].x, h.ps[1].y] = WXY(h.pois[3], 5, IH - 2); h.pois[3].zin.forEach(z => { z.awake = false; });
  for (let i = 0; i < 30; i++) step(h);
  sync();
  ok(within(g, g.ps[1].x, g.ps[1].y) === 3 && g.ps[1].st === 'foot' && g.pois[3].zin.length === h.pois[3].zin.length && g.pois[3].crates.length === h.pois[3].crates.length, 'the guest is seen inside the place, with what lurks there');
  ease(g, .1);
  ok(Math.abs(g.ps[1].x - h.ps[1].x) < 2 && Math.abs(g.ps[1].y - h.ps[1].y) < 2, 'and stands where the host says');
  ok(JSON.stringify(snap(h)).length < 20000, 'a picture of the camp is small enough to send many times a second');
  ok(!act(h, { k: 'bail' }, 1) && h.car.by < 0 && h.ps[1].gone, 'a player who drops out leaves the truck empty');
  sync(); ok(g.ps[1].gone, 'and the guest is told');
}
{
  // walls are solid, a gate is not, and the bunker is in the way
  const s = create(9); s.timer = 1e9; s.res.scrap = 9999; s.res.gear = 99; const a = s.ps[0], T = 16;
  const go = (x, y, secs = 20) => { act(s, { k: 'move', x, y }); for (let i = 0; i < secs / DT && a.gx != null; i++) step(s); };
  for (let x = C - 4; x <= C + 4; x++) act(s, { k: 'build', type: 'wall', x, y: C + 8 });
  a.x = HQX; a.y = (C + 7) * T + 8; a.jx = 0; a.jy = 1;
  for (let i = 0; i < 3 / DT; i++) step(s);
  ok(a.y < (C + 8) * T, 'a player pushing at a wall stays on this side of it');
  a.jy = 0; step(s);
  go(HQX, (C + 10) * T + 8);
  ok(Math.hypot(a.x - HQX, a.y - (C + 10) * T - 8) < 3, 'sent to the far side, they walk round the end of it');
  act(s, { k: 'sell', x: C, y: C + 8 }); ok(!act(s, { k: 'build', type: 'gate', x: C, y: C + 8 }), 'a gate can be built into the wall');
  const t0 = s.t; go(HQX + 8, (C + 7) * T + 8);
  ok(s.t - t0 < 1.6 && a.y < (C + 8) * T, 'and they walk straight through it');
  step(s); ok(s.nxt[C + (C + 10) * N] !== C + (C + 9) * N || s.flow[C + (C + 9) * N] > s.flow[C + 1 + (C + 9) * N] - 1, 'zombies still take a gate for a wall');
  a.x = HQX; a.y = HQY - 30; go(HQX, HQY + 30, 6);
  ok(Math.hypot(a.x - HQX, a.y - HQY) > 16 && a.y > HQY, 'nobody walks through the bunker; they go round');
  const p = s.pois[0], my = (p.oy + 6) * T + 8; a.x = p.ox * T - 20; a.y = my; go((p.ox + IW) * T + 20, my, 20);
  ok(a.x > (p.ox + IW) * T, 'nor through the walls of a house in town: they go round');
}
{
  // scavenging on foot: the door is open, a bag of four, carried home by hand
  const s = create(9); s.timer = 1e9; s.zs = []; const a = s.ps[0], pi = s.pois.findIndex(p => p.part !== 1 && p.crates.filter(c => CRATE[c.k]).length >= 2), p = s.pois[pi];
  a.x = p.x; a.y = p.y + 40; act(s, { k: 'stick', x: 0, y: -1 }); wait(s, 1.5); act(s, { k: 'stick', x: 0, y: 0 }); step(s);
  ok(within(s, a.x, a.y) === pi && a.st === 'foot' && a.inp === pi && !s.car, 'no truck needed: walk in at the door and you are inside, with no other screen');
  p.zin.length = 0; s.zs = [];
  beside(a, p, p.crates.find(c => CRATE[c.k])); wait(s, 1); beside(a, p, p.crates.find(c => CRATE[c.k])); wait(s, 1);
  const n = a.bag.length;
  ok(n === 2 && s.ev.filter(e => e.k === 'loot').length === 2, 'standing still beside a crate searches it: two crates, two in the bag');
  const m = snap(s), g = create(9); apply(g, JSON.parse(JSON.stringify(m)));
  ok(g.ps[0].bag.length === n && g.pois[pi].crates.length === p.crates.length, 'the others see the bag, and the crates that are gone');
  const before = JSON.stringify(s.res), sv = s.surv; s.ev.length = 0;
  act(s, { k: 'move', x: GX, y: GY + 10 });
  for (let i = 0; i < 120 / DT && a.bag.length; i++) step(s);
  ok(!a.bag.length && (JSON.stringify(s.res) !== before || s.surv > sv || !n) && (!n || s.ev.some(e => e.k === 'unload')), 'carried to the bunker, it goes into the stores');
  a.x = HQX + 200; a.y = HQY; a.gx = null; a.bag = ['scrap', 'scrap']; a.hp = -1; step(s);
  ok(a.st === 'down' && !a.bag.length && s.coins.some(o => o.bag && o.bag.length === 2), 'whoever goes down drops what they carry, and it lies where they fell');
  { const o = s.coins.find(o => o.bag); a.st = 'foot'; a.hp = 100; a.x = o.x + 60; a.y = o.y; a.gx = null; const sc = s.res.scrap; act(s, { k: 'move', x: o.x, y: o.y }); for (let i = 0; i < 5 / DT && !a.bag.length; i++) step(s);
    ok(a.bag.length === 2 && !s.coins.some(o => o.bag), 'walking back over the bag picks it up again'); }
}
{
  // bullets run out: a gun eats ammo, a box in the bag is broken open, and after that there is the knife
  const s = create(9); s.timer = 1e9; const a = s.ps[0];
  a.x = HQX + 300; a.y = HQY; a.ammo = 3; act(s, { k: 'aim', x: 1, y: 0 });
  for (let i = 0; i < 1 / DT; i++) step(s);
  ok(a.ammo < 3, 'every shot uses a bullet');
  a.bag = ['ammo']; for (let i = 0; i < 3 / DT && a.bag.length; i++) step(s);
  ok(!a.bag.length && a.ammo > 3 && s.ev.some(e => e.k === 'reload'), 'out of bullets, a box of ammo in the bag is broken open');
  a.ammo = 0; s.ev = []; const z = { id: s.id++, type: 'walker', x: a.x + 14, y: a.y, hp: 500, max: 500, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 9, hx: a.x, hy: a.y, wx: a.x, wy: a.y, wt: 1e9, chase: false, dir: 1, e: -1 }, far = { ...z, id: s.id++, x: a.x + 50 }; s.zs.push(z, far);
  for (let i = 0; i < 2 / DT; i++) step(s);
  ok(a.ammo === 0 && z.hp < 500 && far.hp === 500 && s.ev.some(e => e.k === 'dry'), 'with nothing left there is only the knife, at arm\'s length');
  s.own.bat = 1; if (!a.guns.includes('bat')) a.guns.push('bat'); act(s, { k: 'arm', w: 'bat' }); const h = z.hp; for (let i = 0; i < 1 / DT; i++) step(s);
  ok(z.hp < h && a.ammo === 0, 'the bat never runs out');
  s.zs = []; act(s, { k: 'aim', x: 0, y: 0 }); act(s, { k: 'arm', w: 'pistol' });
  ok(/WORKBENCH/.test(act(s, { k: 'craft', what: 'ammo' })) && /WORKBENCH/.test(act(s, { k: 'buythr', t: 'flare' })) && /WORKBENCH/.test(act(s, { k: 'arm', w: 'rifle' })), 'nothing is made away from the workbench');
  a.x = HQX; a.y = HQY + 40; s.res.ammo = 10; step(s);
  ok(a.ammo === 10 && s.res.ammo === 0, 'at the bunker the pockets are filled from the stores');
  const sc = s.res.scrap; ok(act(s, { k: 'craft', what: 'ammo' }) === '' && a.ammo === 30 && s.res.scrap < sc, 'the workbench turns scrap into bullets');
  a.hp = a.max; const b0 = a.band; ok(act(s, { k: 'craft', what: 'band' }) === '' && a.band === b0 + 1 && act(s, { k: 'band' }) !== '', 'and into bandages, which nobody unhurt needs');
  a.hp = 30; ok(act(s, { k: 'band' }) === '' && a.hp === 80 && a.band === b0, 'a bandage puts back half your health');
  s.hq.hp = 100; ok(act(s, { k: 'mend' }) === '' && s.hq.hp === 180, 'scrap patches the bunker');
}
{
  // indoors the sticks work as they do outside, and nothing is fired for you
  const s = create(9); s.timer = 1e9; s.zs = []; const a = s.ps[0], pi = s.pois.findIndex(p => p.part !== 1 && p.crates.length >= 2), p = s.pois[pi];
  p.zin.length = 0; p.surv = 0; [a.x, a.y] = WXY(p, 5, IH - 2);
  act(s, { k: 'stick', x: -1, y: 0 }); wait(s, 6); act(s, { k: 'stick', x: 0, y: 0 }); step(s);
  const tile = room(p, a.x, a.y);
  ok(tile >= 0 && !p.tiles[tile] && !p.crates.some(c => c.x + c.y * IW === tile), 'walls and crates stop you indoors as they do outside');
  [a.x, a.y] = WXY(p, 5, IH - 2); const z = { id: 999, type: 'walker', in: true, x: a.x + 20, y: a.y, hp: 500, max: 500, cd: 9, rp: 9, awake: true, path: [], dir: 1 }; p.zin.push(z);
  wait(s, 1.5);
  ok(z.hp === 500, 'nobody shoots for you in there');
  act(s, { k: 'aim', x: 1, y: 0 }); wait(s, 1.5);
  ok(z.hp < 500, 'push the aim stick and the zombie in the room is hit');
  act(s, { k: 'aim', x: 0, y: 0 }); p.zin.length = 0; act(s, { k: 'stick', x: 0, y: 1 }); wait(s, 2);
  ok(within(s, a.x, a.y) < 0 && a.st === 'foot', 'and you walk out of the door the way you came in');
}
{
  // what lurks indoors wakes when it sees you, and comes round the walls
  const s = create(9); s.timer = 1e9; s.zs = []; const a = s.ps[0], p = s.pois.find(p => p.zin.length), z = p.zin[0], hp = a.hp;
  [a.x, a.y] = [z.x, z.y + 4]; step(s); wait(s, 3);
  ok(z.awake && a.hp < hp && s.ev.some(e => e.k === 'growl'), 'a zombie in a room wakes when it sees you, and bites');
  const q = s.pois.find(q => q !== p && q.zin.length), n = q.zin.length; wait(s, 2);
  ok(q.zin.length === n && q.zin.every(o => !o.awake), 'the ones in a house nobody is in sleep on');
}
{
  // the truck does not fit through a door
  const s = create(9); s.timer = 1e9; s.zs = []; s.res.scrap = 9999; s.res.gear = 99; act(s, { k: 'buycar' }); const c = s.car, a = s.ps[0], p = s.pois[0];
  a.x = c.x + 6; a.y = c.y; act(s, { k: 'board' }); step(s);
  c.state = 'out'; c.x = p.x; c.y = p.y + 34; c.a = -Math.PI / 2; act(s, { k: 'stick', x: 0, y: -1 }); wait(s, 3);
  ok(a.st === 'car' && within(s, c.x, c.y) < 0 && c.y > p.y, 'the truck is stopped at the door of a house');
}
{
  // the truck is stopped by walls too
  const s = create(9); s.timer = 1e9; s.res.scrap = 9999; s.res.gear = 99; const a = s.ps[0];
  act(s, { k: 'buycar' }); const c = s.car;
  for (let y = C - 3; y <= C + 5; y++) act(s, { k: 'build', type: 'wall', x: C + 4, y });
  a.x = c.x + 8; a.y = c.y + 10; act(s, { k: 'board' }); act(s, { k: 'stick', x: 0, y: -1 });
  for (let i = 0; i < 4 / DT; i++) step(s);
  ok(a.st === 'car' && c.x > GX + 20 && c.x < (C + 4) * 16, 'driven at a wall, the truck stops against it');
  act(s, { k: 'stick', x: 0, y: 0 }); step(s); step(s);
  act(s, { k: 'go', x: (C + 8) * 16, y: c.y, clear: true });
  for (let i = 0; i < 15 / DT && c.wp.length; i++) step(s);
  ok(c.x > (C + 6) * 16 && Math.abs(c.x - (C + 8) * 16) < 4, 'sent to the far side, it drives round the end');
}
{
  // the country is alive: things lie about, zombies wander by day, and somebody out there wants to come home
  const s = create(21); s.timer = 1e9; const a = s.ps[0];
  ok(s.finds.length > 25 && s.finds.every(o => within(s, o.x, o.y) < 0 && Math.hypot(o.x - HQX, o.y - HQY) > 13 * 16), 'small finds lie about the country, none in a house or at the camp');
  const wild = s.zs.filter(z => z.lurk === 99);
  ok(wild.length >= 3 && wild.every(z => Math.hypot(z.x - HQX, z.y - HQY) > 18 * 16), 'zombies wander the country from the first morning, well away from the camp');
  const at = wild.map(z => [z.x, z.y]); for (let i = 0; i < 30 / DT; i++) step(s);
  ok(wild.some((z, i) => Math.hypot(z.x - at[i][0], z.y - at[i][1]) > 20) && wild.every(z => Math.hypot(z.x - HQX, z.y - HQY) > 14 * 16) && s.hq.hp === s.hq.max, 'they keep moving and leave the camp alone');
  const f = s.finds.find(o => o.k === 'ammo') || s.finds[0], n0 = s.finds.length, am = a.ammo, st = { ...s.res }, b0 = a.band; s.zs = [];
  a.x = f.x; a.y = f.y; s.ev = []; step(s);
  ok(s.finds.length === n0 - 1 && s.ev.some(e => e.k === 'find') && (a.ammo > am || a.band > b0 || s.res.scrap > st.scrap || s.res.food > st.food), 'walking over a find picks it up');
  const g = s.fol[0], sv = s.surv; ok(s.fol.length === 2 && g.to < 0, 'two strangers wait out there');
  a.x = g.x + 10; a.y = g.y; step(s);
  ok(g.to === 0 && s.ev.some(e => e.k === 'met'), 'walk up to one and they come along');
  const m = snap(s), h = create(21); apply(h, JSON.parse(JSON.stringify(m)));
  ok(h.finds.length === s.finds.length && h.fol.length === 2 && h.fol[0].to === 0, 'the other phones see the finds and the strangers');
  a.x = HQX + 80; a.y = HQY + 60; g.x = a.x + 20; g.y = a.y; for (let i = 0; i < 6 / DT && s.fol.length === 2; i++) { act(s, { k: 'stick', x: -1, y: -.4 }); step(s); }
  ok(s.fol.length === 1 && s.surv === sv + 1 && s.ev.some(e => e.k === 'joined'), 'brought to the camp, they stay');
  const z = s.zs[s.zs.push({ id: s.id++, type: 'walker', x: a.x + 80, y: a.y + 200, hp: 26, max: 26, spd: 16, cd: 0, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 99, hx: 0, hy: 0, wx: a.x + 120, wy: a.y + 200, wt: 1e9, chase: false, dir: 1, e: -1 }) - 1];
  a.x += 0; a.y += 120; act(s, { k: 'stick', x: 0, y: 0 }); act(s, { k: 'aim', x: -1, y: 0 }); const d0 = Math.hypot(z.x - a.x, z.y - a.y); for (let i = 0; i < 3 / DT; i++) step(s);
  ok(Math.hypot(z.x - a.x, z.y - a.y) < d0 - 10, 'a shot brings the ones wandering nearby');
}
{
  // wounds bleed until they are bandaged, seen to at the bunker or rested by a fire; a campfire lights what comes near
  const s = create(31); s.timer = 1e9; s.zs = []; const a = s.ps[0];
  a.x = HQX + 200; a.y = HQY; a.bleed = 1; a.hp = 60; wait(s, 5);
  ok(a.hp < 56 && a.hp > 50, 'an open wound bleeds');
  a.hp = 13; wait(s, 5); ok(a.hp >= 12, 'but not to death');
  a.hp = a.max; ok(act(s, { k: 'band' }) === '' && !a.bleed, 'a bandage closes it, even at full health');
  a.bleed = 1; a.x = HQX; a.y = HQY + 40; step(s); ok(!a.bleed, 'so does getting back to the bunker');
  s.res.scrap = 99; ok(act(s, { k: 'build', type: 'fire', x: C + 5, y: C }) === '', 'a campfire can be built');
  const f = s.blds.find(b => b.type === 'fire'); a.x = f.x + 20; a.y = f.y; a.gx = null; a.hp = 50; a.bleed = 1; wait(s, 4);
  ok(!a.bleed && a.hp > 58, 'sitting by the fire closes a wound and mends');
  s.night = .8; const z = { id: s.id++, type: 'walker', x: f.x + 30, y: f.y + 30, hp: 500, max: 500, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 9, hx: f.x, hy: f.y, wx: f.x + 30, wy: f.y + 30, wt: 1e9, chase: false, dir: 1, e: -1 }; s.zs.push(z); step(s);
  ok(z.lit > 0, 'and at night it lights up what comes near');
  const h = create(31); a.bleed = 1; apply(h, JSON.parse(JSON.stringify(snap(s)))); ok(h.ps[0].bleed === 1, 'the other phones see who is bleeding');
}
{
  // nothing puts itself up: somebody has to stand by it; roads end at the doors; every kind of place is laid out its own way
  const s = make(41); s.crewN = 1; s.timer = 1e9; s.zs = []; const a = s.ps[0]; s.res.scrap = 500; s.res.gear = 99;      // nobody at the camp is a builder here
  ok(act(s, { k: 'build', type: 'gun', x: C + 5, y: C }) === '', 'a tower is placed');
  const b = s.blds[0]; a.x = HQX - 150; a.y = HQY; wait(s, 12);
  ok(b.site === BUILD.gun.secs, 'left alone it does not build itself');
  const z = { id: s.id++, type: 'walker', x: b.x + 30, y: b.y, hp: 500, max: 500, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 9, hx: b.x, hy: b.y, wx: b.x + 30, wy: b.y, wt: 1e9, chase: false, dir: 1, e: -1 }; s.zs.push(z); wait(s, 2);
  ok(z.hp === 500, 'and does not shoot');
  s.zs = []; a.x = b.x - 20; a.y = b.y; wait(s, BUILD.gun.secs - 1); ok(b.site > 0 && b.site < 2, 'with somebody beside it, it goes up');
  wait(s, 1.2); ok(b.site === 0 && s.ev.some(e => e.k === 'done'), 'and is finished in the time it takes');
  const g = create(41); apply(g, JSON.parse(JSON.stringify(snap(s)))); ok(g.blds[0].site === 0, 'the other phones see it built');
  ok(act(s, { k: 'up', x: b.tx, y: b.ty }) === '' && b.lv === 0 && b.upw > 0, 'an upgrade is paid for and waits for work too');
  wait(s, BUILD.gun.secs + .3); ok(b.lv === 1 && !b.upw, 'which somebody standing there does');
  let bad = 0, kinds = new Set();
  for (let seed = 1; seed <= 12; seed++) { const q = make(seed); for (const p of q.pois) { if (q.map[p.tx + (p.ty + 1) * N] !== 2) bad++; for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) if (q.map[p.ox + x + (p.oy + y) * N] === 2) bad++; kinds.add(p.type + ':' + p.tiles.join('').replace(/[^2]/g, '').length); } }
  ok(bad === 0, 'every road ends in front of a door and none runs under a house');
  ok(kinds.size > 12, 'the places are furnished each in their own way');
}
{
  // creeping: seen from half as far, less again from behind; running feet are heard; a blade in the back of one that has not noticed
  const s = create(51); s.timer = 1e9; s.zs = []; const a = s.ps[0]; a.x = HQX + 400; a.y = HQY + 300;
  const mk = (dx, dir) => { const z = { id: s.id++, type: 'walker', x: a.x + dx, y: a.y, hp: 60, max: 60, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 99, hx: 0, hy: 0, wx: a.x + dx, wy: a.y, wt: 1e9, chase: false, dir, e: -1 }; s.zs.push(z); return z; };
  let z = mk(50, -1); step(s); step(s);
  ok(z.hunt && s.ev.some(e => e.k === 'spot'), 'one that faces you sees you standing in the open');
  s.zs = []; s.ev = []; z = mk(50, 1); wait(s, 1); ok(!z.hunt, 'from behind it does not, at the same distance');
  act(s, { k: 'stick', x: .5, y: 0 }); wait(s, .6); ok(a.quiet && a.moving && !z.hunt, 'creeping up on it goes unnoticed');
  act(s, { k: 'stick', x: 0, y: 0 }); a.x = z.x - 24; s.own.bat = 1; a.w = 'bat'; a.cd = 0; act(s, { k: 'aim', x: 1, y: 0 }); step(s);
  ok(z.hp <= 0 || s.ev.some(e => e.k === 'sneak'), 'and a blow it never saw coming does three times the harm');
  act(s, { k: 'aim', x: 0, y: 0 }); s.zs = []; z = mk(40, 1); a.x = z.x - 40; act(s, { k: 'stick', x: -1, y: 0 }); wait(s, .2);
  ok(z.hunt, 'running feet are heard even behind its back');
  ok(N >= 128 && [1, 2, 3, 4].every(seed => { const q = make(seed); return q.pois.every((p, i) => q.pois.every((o, j) => i === j || Math.abs(p.tx - o.tx) >= IW + 6 || Math.abs(p.ty - o.ty) >= IH + 6)); }), 'the map is bigger and the places stand well apart');
}
{
  // friends ride along in the truck and do the shooting; with more than one player in the game it never shoots by itself
  const s = create(61, 3); s.timer = 1e9; s.zs = []; s.res.scrap = 500; s.res.gear = 99; const [a, b, d] = s.ps;
  act(s, { k: 'buycar' }); const c = s.car; for (const q of s.ps) { q.x = c.x + 10; q.y = c.y + 8; }
  ok(act(s, { k: 'board' }, 0) === '' && c.by === 0 && a.st === 'car', 'the first one in drives');
  ok(act(s, { k: 'board' }, 1) === '' && c.riders[0] === 1 && b.st === 'car' && c.by === 0, 'the second rides along');
  ok(act(s, { k: 'board' }, 2) === '' && c.riders.length === 2 && d.st === 'car', 'and so does the third');
  act(s, { k: 'stick', x: 0, y: -1 }, 0); act(s, { k: 'stick', x: 1, y: 0 }, 1); const x0 = c.x; wait(s, 2);
  ok(c.x > x0 + 40 && Math.abs(b.x - c.x) < 1 && Math.abs(b.y - c.y) < 1 && Math.abs(c.a) < .01, 'a passenger goes where the truck goes, and their stick steers nothing');
  act(s, { k: 'stick', x: 0, y: 0 }, 0); wait(s, .5);
  const z = { id: s.id++, type: 'walker', x: c.x + 40, y: c.y, hp: 5000, max: 5000, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: 9, hx: c.x, hy: c.y, wx: c.x + 40, wy: c.y, wt: 1e9, chase: false, dir: 1, e: -1 }; s.zs.push(z);
  s.ev = []; wait(s, 2); ok(!s.ev.some(e => e.k === 'shot') && z.hp === 5000, 'with friends in the game nothing in the truck shoots by itself');
  act(s, { k: 'aim', x: 1, y: 0 }, 1); s.ev = []; wait(s, 1.5); act(s, { k: 'aim', x: 0, y: 0 }, 1);
  ok(s.ev.some(e => e.k === 'shot' && e.by === 1) && !s.ev.some(e => e.k === 'shot' && e.by !== 1) && z.hp < 5000, 'a passenger shoots with the aiming stick');
  act(s, { k: 'aim', x: 1, y: 0 }, 0); s.ev = []; wait(s, 1); act(s, { k: 'aim', x: 0, y: 0 }, 0); ok(!s.ev.some(e => e.k === 'shot' && e.by === 0), 'the driver has both hands on the wheel');
  s.zs = []; const g = create(61, 3); apply(g, JSON.parse(JSON.stringify(snap(s)))); ok(g.car.riders.join() === '1,2' && g.ps[1].st === 'car', 'the other phones see who is in it');
  ok(act(s, { k: 'exit' }, 0) === '' && a.st === 'foot' && c.by === 1 && c.riders.join() === '2', 'when the driver gets out, the first passenger has the wheel');
  ok(act(s, { k: 'board' }, 0) === '' && c.riders.includes(0), 'and the old driver can ride along');
  act(s, { k: 'bail' }, 1); ok(c.by === 2 && c.riders.join() === '0', 'a driver who leaves the game hands it over too');
  const solo = create(62); solo.timer = 1e9; solo.zs = []; solo.res.scrap = 500; solo.res.gear = 99; act(solo, { k: 'buycar' }); solo.ps[0].x = solo.car.x + 8; solo.ps[0].y = solo.car.y + 8; act(solo, { k: 'board' });
  solo.zs.push({ ...z, id: solo.id++, x: solo.car.x + 40, y: solo.car.y, hp: 5000 }); wait(solo, 2); ok(solo.zs[0].hp < 5000, 'alone, the driver\'s gun still fires by itself');
}
{
  // quiet days, loud nights: a screamer gives you away, a bloater goes off over everything near it, and the dark brings the wanderers in
  const s = create(71); s.timer = 1e9; s.zs = []; const a = s.ps[0]; a.x = HQX + 500; a.y = HQY + 300;
  const mk = (type, x, y, lurk, hp = ZOM[type].hp) => { const z = { id: s.id++, type, x, y, hp, max: hp, spd: 0, cd: 9, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk, hx: x, hy: y, wx: x, wy: y, wt: 1e9, chase: false, dir: -1, e: -1 }; s.zs.push(z); return z; };
  const sc = mk('screamer', a.x + 40, a.y, 99), far = mk('walker', a.x + 200, a.y, 99, 500); far.dir = 1; s.ev = []; step(s); step(s);
  ok(s.ev.some(e => e.k === 'scream') && far.heard > s.t && Math.abs(far.wx - a.x) < 2, 'a screamer that sees you brings the ones out of sight');
  s.zs = []; s.ev = []; const bl = mk('bloater', a.x + 60, a.y, 9), near = mk('walker', a.x + 75, a.y, 9), off = mk('walker', a.x + 140, a.y, 9); a.hp = a.max;
  act(s, { k: 'aim', x: 1, y: 0 }); for (let i = 0; i < 12 / DT && !s.ev.some(e => e.k === 'burst'); i++) { a.ammo = 60; step(s); }
  ok(s.ev.some(e => e.k === 'burst') && near.hp <= 0 && off.hp > 0 && a.hp === a.max, 'a bloater shot at a distance takes its neighbours with it and not you');
  act(s, { k: 'aim', x: 0, y: 0 }); s.zs = []; s.ev = []; const b2 = mk('bloater', a.x + 12, a.y, 9, 1); b2.cd = 9; act(s, { k: 'aim', x: 1, y: 0 }); for (let i = 0; i < 3 / DT && !s.ev.some(e => e.k === 'burst'); i++) step(s); step(s);
  ok(a.hp < a.max, 'one that bursts beside you hurts');
  act(s, { k: 'aim', x: 0, y: 0 }); s.zs = []; const w1 = mk('walker', HQX + 200, HQY, 99), w2 = mk('walker', HQX + 900, HQY, 99); a.x = HQX; a.y = HQY + 30; s.timer = 0; for (let i = 0; i < 2 / DT && s.phase === 'build'; i++) step(s);
  ok(s.phase !== 'build' && w1.lurk === -1 && w2.lurk === 99 && ROAM.join > 0, 'when night falls the wanderers near the camp come in with the wave');
}
{
  // the pack holds eight things; the stash is at the bunker; a workshop and a garage open what the camp cannot do at first
  const s = make(81); s.timer = 1e9; s.zs = []; s.res.scrap = 999; s.res.gear = 99; const a = s.ps[0]; a.x = HQX; a.y = HQY + 40;
  ok(used(a) === 3 && a.guns.join() === 'pistol' && a.band === 1 && a.thr.molotov === 1 && s.thr.decoy === 1 && s.thr.flare === 1, 'you set out with a pistol, a bandage and a molotov; the rest waits in the stash');
  ok(act(s, { k: 'take', what: 'decoy' }) === '' && a.thr.decoy === 1 && s.thr.decoy === 0 && used(a) === 4 && act(s, { k: 'take', what: 'decoy' }) === 'NONE IN THE STASH', 'at the bunker things come out of the stash');
  ok(act(s, { k: 'stow', what: 'decoy' }) === '' && a.thr.decoy === 0 && s.thr.decoy === 1 && used(a) === 3, 'and go back in');
  ok(act(s, { k: 'buythr', t: 'molotov' }) === '' && act(s, { k: 'buythr', t: 'molotov' }) === '' && a.thr.molotov === 3 && used(a) === 3 && act(s, { k: 'buythr', t: 'molotov' }) === '' && used(a) === 4, 'three of a kind share a slot, the fourth takes another');
  ok(/WORKSHOP/.test(act(s, { k: 'arm', w: 'rifle' })) && /WORKSHOP/.test(act(s, { k: 'build', type: 'sniper', x: C + 3, y: C + 3 })) && act(s, { k: 'arm', w: 'bat' }) === '' && act(s, { k: 'build', type: 'gun', x: C + 3, y: C + 3 }) === '', 'the big weapons and towers need a workshop; the plain ones do not');
  ok(act(s, { k: 'build', type: 'shop', x: C + 3, y: C + 4 }) === '' && !s.shop && act(s, { k: 'build', type: 'shop', x: C + 4, y: C + 4 }) === 'ONE IS ENOUGH', 'a workshop is a building, and one is enough');
  a.x = (C + 3) * 16 + 8; a.y = (C + 4) * 16 + 22; for (let i = 0; i < 30 / DT && !s.shop; i++) step(s);
  ok(s.shop === 1 && s.ev.some(e => e.k === 'unlock') && act(s, { k: 'build', type: 'sniper', x: C + 4, y: C + 4 }) === '', 'once it stands, the rest can be built');
  a.x = HQX; a.y = HQY + 40; ok(act(s, { k: 'arm', w: 'rifle' }) === '' && a.w === 'rifle' && a.guns.length === 3, 'and made');
  ok(act(s, { k: 'buycar' }) === 'BUILD A GARAGE FIRST' && !s.car && act(s, { k: 'build', type: 'garage', x: C - 3, y: C + 4 }) === '', 'the truck is built at a garage');
  a.x = (C - 3) * 16 + 8; a.y = (C + 4) * 16 + 22; for (let i = 0; i < 30 / DT && s.blds.some(b => b.site); i++) step(s);
  ok(!s.car && s.ev.some(e => e.k === 'unlock' && e.what === 'garage') && act(s, { k: 'build', type: 'garage', x: C - 4, y: C + 4 }) === 'ONE IS ENOUGH', 'a finished garage is not yet a truck');
  { const sc = s.res.scrap, g = s.blds.find(b => b.type === 'garage');
    ok(act(s, { k: 'buycar' }) === '' && s.car && s.res.scrap === sc - CAR.cost.scrap && s.car.x === g.x && s.car.y === g.y + 16 && s.car.state === 'home', 'the truck is paid for there, and stands in front of it');
    const c = s.car; c.fuel = 10; s.res.fuel = 30; step(s);
    ok(c.fuel > 10 && c.fuel < 11 && s.res.fuel < 30, 'parked there it is filled a little at a time, out of the camp\'s fuel');
    for (let i = 0; i < 20 / DT; i++) step(s);
    ok(Math.abs(c.fuel - 40) < .01 && s.res.fuel < .01, 'and no further than the fuel goes');
    c.cargo = ['fuel']; c.state = 'out'; c.x += 60; act(s, { k: 'home' }); for (let i = 0; i < 20 / DT && c.state !== 'home'; i++) step(s);
    ok(c.state === 'home' && c.x === g.x && s.res.fuel > 40, 'it comes home to the garage, and a can of fuel in the back goes into the store'); }
  a.x = HQX; a.y = HQY + 40; a.bag = ['scrap', 'scrap', 'scrap']; a.thr.molotov = 1;      // 3 guns + bandage + molotov + 3 crates = 8
  ok(used(a) === 8 && act(s, { k: 'take', what: 'flare' }) === 'YOUR PACK IS FULL' && act(s, { k: 'arm', w: 'crossbow' }) === 'YOUR PACK IS FULL' && !fits(a, 'decoy') && fits(a, 'molotov'), 'a full pack takes nothing new, but a stack that is started still fills');
  ok(act(s, { k: 'stow', what: 'rifle' }) === '' && a.w !== 'rifle' && a.guns.length === 2 && act(s, { k: 'stow', what: a.guns[0] }) === '' && act(s, { k: 'stow', what: a.guns[0] }) === 'KEEP ONE WEAPON', 'a weapon put away leaves your hands; the last one stays');
  a.x = HQX + 400; ok(/BUNKER/.test(act(s, { k: 'take', what: 'flare' })) && /STASH/.test(act(s, { k: 'arm', w: 'rifle' })), 'away from the bunker the stash is out of reach');
  a.band = 0; s.band = 1; a.hp = 20; ok(/STASH/.test(act(s, { k: 'band' })), 'and so are the bandages in it');
  { const q = create(82); q.res.scrap = 500; q.res.gear = 99; act(q, { k: 'build', type: 'wall', x: C + 4, y: C }); act(q, { k: 'build', type: 'wall', x: C + 5, y: C }); const [w1, w2] = q.blds;
    ok(act(q, { k: 'repairall' }) === 'NOTHING IS DAMAGED', 'with nothing damaged there is nothing to repair');
    w1.hp = 10; w2.hp = 30; const sc = q.res.scrap; ok(act(q, { k: 'repairall' }) === '' && w1.hp === w1.max && w2.hp === w2.max && q.res.scrap < sc, 'one order mends everything that is damaged');
    w1.hp = 10; w2.hp = 60; q.res.scrap = 1; ok(act(q, { k: 'repairall' }) === '' && w2.hp === w2.max && w1.hp === 10 && act(q, { k: 'repairall' }) === 'NOT ENOUGH SCRAP', 'short of scrap, the cheapest fixes are made first'); }
  const g = make(81), m = snap(s); apply(g, JSON.parse(JSON.stringify(m)));
  ok(g.shop === 1 && g.ps[0].guns.join() === a.guns.join() && g.ps[0].band === 0 && g.ps[0].thr.molotov === 1, 'the other phones see the pack and the workshop');
}
// ---- the truck is driven home, not sent; and a guest's own steps do not wait for the host ----
{
  const s = create(83, 2); act(s, { k: 'buycar' }); const c = s.car, a = s.ps[0];
  a.x = c.x + 8; a.y = c.y; act(s, { k: 'board' }); act(s, { k: 'stick', x: 0, y: -1 }); for (let i = 0; i < 3 / DT; i++) step(s);
  act(s, { k: 'stick', x: 0, y: 0 }); step(s); step(s); c.cargo = Array(c.cap).fill('scrap'); act(s, { k: 'exit' });
  const at = [c.x, c.y]; for (let i = 0; i < 20 / DT; i++) step(s);
  ok(c.state === 'out' && c.x === at[0] && c.y === at[1] && c.cargo.length === c.cap, 'a full truck left out there stays out there: somebody has to drive it back');
  const h = create(84, 2), g = make(84, 2), last = {}; act(h, { k: 'start' }); step(h);
  const m1 = slim(snap(h), last, false), m2 = slim(snap(h), last, false), m3 = slim(snap(h), last, true);
  ok(m1.fi && m1.p && !m2.fi && !m2.p && m3.fi && m3.p, 'what has not changed is left out of the next picture, and sent anyway now and then');
  apply(g, JSON.parse(JSON.stringify(m1)), 1); const n = g.finds.length; apply(g, JSON.parse(JSON.stringify(m2)), 1);
  ok(g.finds.length === n && g.blds.length === h.blds.length, 'and a guest keeps what it was not told again');
  const me = g.ps[1], x0 = me.x; act(g, { k: 'stick', x: 1, y: 0 }, 1); ease(g, .1, 1);
  ok(me.x > x0 + 3 && g.ps[0].x === h.ps[0].x, 'a guest walks at once, before the host has heard of it');
  act(h, { k: 'stick', x: 1, y: 0 }, 1); for (let i = 0; i < 1 / DT; i++) { step(h); if (i % 3 === 2) apply(g, JSON.parse(JSON.stringify(snap(h))), 1); ease(g, DT, 1); }
  ok(Math.abs(me.x - h.ps[1].x) < 16 && Math.abs(me.y - h.ps[1].y) < 16, 'and the two stay together');
}
// ---- an axe to a tree; and a player who dropped out comes back as themselves ----
{
  const h = create(85, 2), g = make(85, 2), a = h.ps[1], i = h.map.indexOf(3), tx = i % N, ty = i / N | 0, sc = h.res.scrap, nz = h.noise;
  ok(i >= 0 && act(h, { k: 'chop', x: tx, y: ty, q: 1 }, 1) === 'WALK UP TO THE TREE', 'a tree is chopped from beside it');
  a.x = tx * 16 + 8; a.y = ty * 16 + 20;
  for (let k = 0; k < TREE.hits - 1; k++) { ok(act(h, { k: 'chop', x: tx, y: ty, q: 1 }, 1) === '', 'a clean swing'); for (let j = 0; j < 20; j++) step(h); }
  ok(h.map[i] === 3 && h.noise > nz, 'it stands until the last swing, and the chopping is heard');
  act(h, { k: 'chop', x: tx, y: ty, q: 0 }, 1); for (let j = 0; j < 20; j++) step(h);
  ok(h.map[i] === 3, 'a bad swing barely marks it');
  act(h, { k: 'chop', x: tx, y: ty, q: 1 }, 1);
  ok(h.map[i] === 0 && h.res.scrap === sc + TREE.scrap && h.cut.includes(i) && act(h, { k: 'chop', x: tx, y: ty, q: 1 }, 1) === 'NO TREE THERE', 'down it comes, for scrap');
  apply(g, JSON.parse(JSON.stringify(snap(h))), 1);
  ok(g.map[i] === 0 && g.cut.includes(i), 'and it is down on the other phones too');
  a.band = 2; act(h, { k: 'bail' }, 1); for (let j = 0; j < 40; j++) step(h);
  ok(a.gone, 'a player whose phone froze is gone from the camp');
  act(h, { k: 'back' }, 1); step(h);
  ok(!a.gone && a.st === 'foot' && a.hp === a.max && a.band === 2 && Math.hypot(a.x - GX, a.y - GY) < 40, 'and with the same code they are back as themselves, at the bunker, with what they carried');
  const f = make(85, 2); apply(f, JSON.parse(JSON.stringify(snap(h))), 1);
  ok(f.map[i] === 0 && !f.ps[1].gone && f.ps[1].band === 2, 'their phone is told the whole camp afresh');
}
// ---- the people of the camp: each has a job, and out in the open they can be pulled down ----
{
  const s = make(86); s.timer = 1e9; s.zs = []; s.surv = 4; s.res.scrap = 500; s.res.gear = 99; const a = s.ps[0]; step(s);
  const [b1, w1, w2, w3] = s.crew;
  ok(s.crew.length === 4 && b1.job === 'builder' && w1.job === 'watch' && rifles(s) === Math.min(3, Object.keys(s.own).length + 1), 'the first of them builds, the rest keep watch from the bunker');
  ok(act(s, { k: 'job', id: w3.id, job: 'cook' }) === '' && act(s, { k: 'job', id: w3.id, job: 'king' }) === 'WHAT WORK?' && act(s, { k: 'job', id: -5, job: 'cook' }) !== '', 'a tap gives somebody other work');
  ok(upkeep(s) === 3, 'a cook makes four mouths eat like three');
  a.hp = 20; a.x = HQX; a.y = HQY + 30; wait(s, 2); const fast = a.hp; act(s, { k: 'job', id: w3.id, job: 'watch' }); a.hp = 20; wait(s, 2);
  ok(fast > a.hp + 5, 'and with a medic at the bunker you are patched up far faster');
  act(s, { k: 'build', type: 'gun', x: C + 5, y: C }); const g = s.blds.find(b => b.type === 'gun'); a.x = HQX - 150; a.y = HQY;
  wait(s, BUILD.gun.secs + 8);
  ok(!g.site && Math.hypot(a.x - g.x, a.y - g.y) > 100, 'the builder walks over and puts up what was marked out, with nobody else near');
  g.hp = g.max * .5; wait(s, 4); ok(g.hp > g.max * .5 + 10, 'and mends what is broken');
  g.hp = g.max; wait(s, 6);
  const z = { id: s.id++, type: 'walker', x: b1.x + 12, y: b1.y, hp: 1e5, max: 1e5, spd: 16, cd: 0, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: -1, hx: 0, hy: 0, wx: 0, wy: 0, wt: 0, chase: false, dir: 1, e: -1 }; s.zs.push(z);
  for (let i = 0; i < 40 / DT && b1.st !== 'down'; i++) step(s);
  ok(b1.st === 'down' && s.ev.length >= 0 && w1.hp === CREW.hp, 'caught in the open a survivor is pulled down; those in the bunker are safe');
  s.zs = []; ok(act(s, { k: 'job', id: b1.id, job: 'watch' }) === 'THEY ARE DOWN: GET TO THEM', 'and can be given no work');
  const h = make(86); apply(h, JSON.parse(JSON.stringify(snap(s))));
  ok(h.crew.length === 4 && h.crew[0].st === 'down' && h.crew[0].job === 'builder' && Math.abs(h.crew[0].x - b1.x) < 1, 'the other phones see them, and where they lie');
  a.x = b1.x + 6; a.y = b1.y; wait(s, CREW.revive + .2);
  ok(b1.st === 'ok' && b1.hp > 0 && s.surv === 4, 'a player standing by them gets them up');
  b1.st = 'down'; b1.t = 1; a.x = HQX - 200; wait(s, 1.5);
  ok(s.surv === 3 && s.crew.length === 3 && !s.crew.includes(b1), 'left lying too long they are lost');
}
// ---- gears, nests, supply drops, nights that last, scouts and kit ----
{
  const s = make(91); s.crewN = 1; const a = s.ps[0], reg = (x, y) => Math.floor((Math.atan2(y - HQY, x - HQX) + 6.2832 + (s.seed % 628) / 100) / 1.5708) % 4;
  ok(s.res.gear === 0 && /NEED 2 MORE GEARS/.test(act(s, { k: 'build', type: 'shop', x: C + 3, y: C + 4 })), 'the camp starts with no gears, and there is no workshop without them');
  ok(s.pois.every(p => p.crates.some(c => c.k === 'gear')), 'every place has a crate of gears in it');
  const ns = s.zs.filter(z => z.type === 'nest');
  ok(ns.length === NEST.n && new Set(ns.map(z => reg(z.x, z.y))).size === NEST.n && ns.every(z => Math.hypot(z.x - HQX, z.y - HQY) >= NEST.far * 16), 'there is a nest in every quarter of the country, well away from the camp');
  ok(ns.every(z => s.zs.filter(q => q.lurk === 98 && q !== z && Math.hypot(q.x - z.x, q.y - z.y) < 60).length >= NEST.guards), 'each with a few of them standing round it');
  const n0 = ns[0], at = [n0.x, n0.y], big = nestMul(s); wait(s, 5);
  ok(n0.x === at[0] && n0.y === at[1], 'a nest does not move');
  s.zs = s.zs.filter(z => z.type === 'nest'); a.x = n0.x + 30; a.y = n0.y; a.ammo = 999; s.ev.length = 0; act(s, { k: 'aim', x: -1, y: 0 });
  for (let i = 0; i < 40 / DT && n0.hp > 0; i++) step(s);
  ok(n0.hp <= 0 && s.res.gear === ZOM.nest.gear && nests(s) === NEST.n - 1 && nestMul(s) < big && s.ev.some(e => e.k === 'nest'), 'shot to pieces, it gives up its gears and the nights get smaller');
  act(s, { k: 'aim', x: 0, y: 0 });
  // a night has a length, and they come in pushes
  s.zs = s.zs.filter(z => z.type === 'nest'); a.x = HQX; a.y = HQY + 40; s.hq.max = s.hq.hp = 1e6; s.round = 4; s.next = forecast(s, 5); s.next.kind = 'wave'; act(s, { k: 'start' }); step(s);
  const len = s.timer, ts = s.q.map(o => o.t - s.t).sort((x, y) => x - y), gaps = ts.slice(1).map((t, i) => t - ts[i]);
  ok(Math.abs(len - Math.min(NIGHT.max, NIGHT.secs + NIGHT.more * 5)) < 1 && ts[ts.length - 1] > len * .4 && gaps.filter(g => g > 8).length === NIGHT.pushes - 1, `a night lasts (${len | 0} seconds for the fifth) and they come in ${NIGHT.pushes} pushes with a breath between`);
  // morning: a supply drop
  s.q = []; s.zs = s.zs.filter(z => z.type === 'nest'); s.ev.length = 0; for (let i = 0; i < 15 / DT && s.phase === 'wave'; i++) step(s);
  const d = s.finds.find(o => o.k === 'drop');
  ok(s.phase === 'build' && !!d && s.ev.some(e => e.k === 'drop') && Math.hypot(d.x - HQX, d.y - HQY) >= DROP.far * 16 && s.zs.filter(z => z.lurk === 99 && Math.hypot(z.x - d.x, z.y - d.y) < 60).length >= DROP.pack, 'in the morning something comes down on a parachute, out there, and the dead gather round it');
  const g0 = s.res.gear, f0 = s.res.food; s.zs = []; a.x = d.x; a.y = d.y; step(s);
  ok(s.res.gear === g0 + DROP.got.gear && s.res.food === f0 + DROP.got.food && !s.finds.some(o => o.k === 'drop'), 'walk over it and what it held is the camp\'s');
  s.finds.push({ id: s.id++, x: 100, y: 100, k: 'drop' });
  // a scout is out all day
  s.surv = 3; a.x = HQX; a.y = HQY + 40; step(s); const m = s.crew[2]; ok(act(s, { k: 'job', id: m.id, job: 'scout' }) === '' && m.job === 'scout' && s.crew.filter(q => q.job === 'watch').length === 2, 'somebody is sent out as a scout, and is one fewer on watch');
  const before = { ...s.res }; s.ev.length = 0; s.timer = DAY.secs * .3; wait(s, DAY.secs * .3 + 1);
  const e = s.ev.find(e => e.k === 'scout'), sum = k => (s.res[k] - before[k]);
  ok(s.phase === 'wave' && e && e.n === 1 && (e.none === 1 || Object.keys(e.got).every(k => k !== 'gear' && e.got[k] === SCOUT.got[k])), 'at dusk they are back with what they found: scrap, food or ammo, never gears');
  ok(!s.finds.some(o => o.k === 'drop'), 'and a drop nobody fetched is gone by dark');
  // kit for everybody
  const t = create(92, 2), b = t.ps[0]; b.x = HQX; b.y = HQY + 40;
  ok(/GEARS/.test(act(t, { k: 'kit', what: 'frame' })), 'kit is made out of gears');
  t.res.gear = 99; t.res.scrap = 999;
  ok(Object.keys(KIT).every(k => act(t, { k: 'kit', what: k }) === '') && act(t, { k: 'kit', what: 'boots' }) !== '' && slots(t) === PLAYER.slots + KIT.frame.slots, 'each piece is made once, and pack frames make every pack bigger');
  b.ammo = 0; t.res.ammo = 500; step(t); ok(b.ammo === PLAYER.ammo + KIT.pouch.ammo, 'pouches hold more rounds');
  const walk = q => { const p = q.ps[0]; q.zs = []; q.timer = 1e9; p.x = HQX; p.y = HQY + 60; act(q, { k: 'stick', x: 1, y: 0 }); wait(q, 2); return p.x - HQX; }, plain = create(92, 2);
  ok(Math.abs(walk(t) / walk(plain) - KIT.boots.spd) < .02, 'boots make for faster feet');
  const bite = q => { const p = q.ps[1]; p.x = HQX + 300; p.y = HQY + 300; p.hp = 100; q.zs = []; const z = { id: q.id++, type: 'brute', x: p.x + 4, y: p.y, hp: 999, max: 999, spd: 0, cd: 0, hitcd: 0, ox: 0, oy: 0, lit: 0, lurk: -1, hx: 0, hy: 0, wx: 0, wy: 0, wt: 0, chase: false, dir: 1, e: -1 }; q.zs.push(z); step(q); return 100 - p.hp; };
  ok(Math.abs(bite(t) / bite(plain) - KIT.vest.dmg) < .01, 'and a vest takes a quarter off a bite');
  const guest = make(92, 2); apply(guest, JSON.parse(JSON.stringify(snap(t))), 1);
  ok(guest.kit.frame === 1 && slots(guest) === slots(t) && guest.res.gear === t.res.gear, 'the other phones see the gears and the kit');
}
if (failed) { console.error(failed + ' failed'); process.exit(1); }
console.log('all good');
