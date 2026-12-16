// node Salvo/test/sim.test.mjs
// Plays headless: on every map, with every tank and gun, the computer's gunners fight games to the end;
// shells, craters, drums, fire, lava and abilities do what they say; and a game can be handed on and resumed.
import * as S from '../js/sim.js';

let fails = 0;
const ok = (cond, what) => { if (!cond) { fails++; console.error('FAIL', what); } };
let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const run = (G, shot) => { const all = []; while (!shot.done && shot.t < 20) all.push(...S.tickShot(G, shot, 1 / 120)); return all; };

let games = 0, turnsAll = 0;
for (let m = 0; m < S.MAPS.length; m++) for (let n = 2; n <= 4; n++) {
  const picks = Array.from({ length: n }, (_, i) => ({ name: 'P' + i, tank: (m + i * 5 + n) % S.TANKS.length, gun: (m * 2 + i + n) % S.GUNS.length }));
  const G = S.newGame(m, picks, 'test' + n), tag = `${S.MAPS[m].name}, ${n} tanks`;
  ok(G.ground.length === S.NC && G.ground.every(y => y >= 120 && y <= S.H - 40), tag + ': the ground is on the map');
  ok(JSON.stringify(S.newGame(m, picks, 'test' + n)) === JSON.stringify(G), tag + ': a seed makes the same game');
  ok(G.tanks.every(t => !(S.MAPS[m].lava && S.groundAt(G, t.x) >= S.MAPS[m].lava - 2)), tag + ': nobody starts in lava');
  ok(G.tanks.every(t => !(S.MAPS[m].blocks || []).some(([bx, by, bw, bh]) => t.x > bx - 24 && t.x < bx + bw + 24 && S.groundAt(G, t.x) - 13 > by && S.groundAt(G, t.x) - 30 < by + bh)), tag + ': nobody starts inside steel');
  let turns = 0;
  for (; G.over === null && turns < 400; turns++) {
    const i = G.turn, p = S.plan(G, i, 1 + (i % 2), r);
    if (p.move) S.drive(G, i, p.move, G.tanks[i].fuel);
    if (p.ability) S.useAbility(G, i, p.dir);
    run(G, S.startShot(G, i, p.angle, p.power));
    if (S.MAPS[m].meteors && r() < S.MAPS[m].meteors) run(G, S.startMeteor(G));
    S.endTurn(G);
    ok(G.over !== null || G.tanks[G.turn].alive, tag + ': the turn goes to a tank still standing');
  }
  ok(G.over !== null, `${tag}: the game ends (${turns} turns)`);
  ok(G.tanks.filter(t => t.alive).length <= 1 && G.tanks.every(t => t.hp >= 0 && t.hp <= t.max), tag + ': one tank or none is left');
  games++; turnsAll += turns;
}

// Every gun fights a duel against itself, and it comes to an end.
for (let gun = 0; gun < S.GUNS.length; gun++) {
  const m = gun % S.MAPS.length, G = S.newGame(m, [{ name: 'A', tank: gun % S.TANKS.length, gun }, { name: 'B', tank: (gun + 3) % S.TANKS.length, gun }], 'gun' + gun);
  let turns = 0;
  for (; G.over === null && turns < 400; turns++) {
    const i = G.turn, p = S.plan(G, i, 2, r);
    if (p.move) S.drive(G, i, p.move, G.tanks[i].fuel);
    if (p.ability) S.useAbility(G, i, p.dir);
    run(G, S.startShot(G, i, p.angle, p.power));
    S.endTurn(G);
  }
  ok(G.over !== null, `${S.GUNS[gun].name}: a duel with it ends (${turns} turns)`);
  if (process.argv.includes('-v')) console.log(S.GUNS[gun].name.padEnd(12), turns, 'turns');
  games++; turnsAll += turns;
}

// A duel on flat ground to check each rule on its own.
const flat = (tank = 0, gun = 0, map = 0) => { const G = S.newGame(map, [{ name: 'A', tank, gun }, { name: 'B', tank: 0, gun: 0 }], 'flat'); G.ground.fill(600); G.wind = 0; return G; };
const lob = (G, power = .7) => run(G, S.startShot(G, 0, S.GUNS[G.tanks[0].gun].flat ? -.1 : -Math.PI / 4, power));
for (let gun = 0; gun < S.GUNS.length; gun++) {
  const G = flat(0, gun), ev = lob(G), booms = ev.filter(e => e.e === 'boom');
  const g = S.GUNS[gun], want = (g.count || 1) * (g.fan || 1) * (g.split || 1) * (1 + (g.thump || 0)) + (g.burst || 0) + (g.strike || 0);
  ok(booms.length === want, `${g.name}: goes off ${want} times (${booms.length})`);
  ok(g.mound ? Math.min(...G.ground) < 600 : Math.max(...G.ground) > 600, g.name + (g.mound ? ': heaps up a hill' : ': leaves a crater'));
  ok(ev.filter(e => e.e === 'skip').length === (g.bounce || 0) + (g.roll ? 1 : 0), g.name + ': bounces as often as it should');
  ok(G.tanks.every(t => t.x >= 40 && t.x <= S.W - 40 && Number.isFinite(t.hp)), g.name + ': leaves the tanks on the map');
}
ok(new Set(S.GUNS.map(g => g.id)).size === S.GUNS.length && S.GUNS.every(g => g.name && g.what && g.dmg > 0 && g.r > 0), 'every gun has its own id, a name and a line about it');
{ // what the new shells do, each dropped on or beside tank B
  const gunNo = id => S.GUNS.findIndex(g => g.id === id);
  const drop = (id, dx = 0, tweak) => { const G = flat(0, gunNo(id)); if (tweak) tweak(G); const b = G.tanks[1], g = S.GUNS[gunNo(id)];
    const ev = run(G, { by: 0, ps: [{ x: b.x + dx, y: 300, vx: 0, vy: 300, dmg: g.dmg, r: g.r, bounce: 0, dig: 0, flat: 1, by: 0, delay: 0, age: 1, g, fire: !!g.fire, pierce: 0, thump: 0 }], later: [], t: 0, done: false }); return [G, ev]; };
  let [G] = drop('needle'); ok(G.tanks[1].hp === 130 - Math.round(S.GUNS[gunNo('needle')].dmg * 1.15), 'Needle: a direct hit is terrible');
  [G] = drop('needle', 26); ok(G.tanks[1].hp >= 130 - 12, 'Needle: a near miss is next to nothing');
  [G] = drop('fire'); ok(G.fires.length === 1, 'Firebomb leaves a fire');
  [G] = drop('mud', 0); ok(S.groundAt(G, G.tanks[1].x) < 560, 'Mudslinger lifts the tank it lands by');
  [G] = drop('thumper', -30); ok(G.tanks[1].x > 1450 + 40, 'Thumper shoves a tank away from the blast');
  [G] = drop('leech', 0, G => { G.tanks[0].hp = 50; }); ok(G.tanks[0].hp === 50 + Math.round((130 - G.tanks[1].hp) * .6), 'Leech mends the tank that fired it');
  [G] = drop('emp', 20); ok(G.tanks[1].jam, 'Jammer jams a tank'); S.endTurn(G); ok(G.turn === 1 && G.tanks[1].fuel === 0 && !S.canUse(G, 1) && !G.tanks[1].jam, 'a jammed tank has no fuel and no trick for a turn');
  S.endTurn(G); S.endTurn(G); ok(G.tanks[1].fuel === S.TANKS[0].fuel && S.canUse(G, 1), 'and is itself again the turn after');
  [G] = drop('acid', 20); let hp = G.tanks[1].hp; S.endTurn(G); ok(G.tanks[1].hp === hp - 7 && G.tanks[1].rot === 2, 'Corroder eats armour when the turn comes');
  for (let k = 0; k < 8; k++) S.endTurn(G); ok(G.tanks[1].hp === hp - 21 && G.tanks[1].rot === 0, 'for three turns and no more');
  [G] = drop('jump', -300); ok(Math.abs(G.tanks[0].x - (G.tanks[1].x - 300)) < 1, 'Jump jet brings the tank to where it lands');
  [G] = drop('jump', 0); ok(Math.abs(G.tanks[0].x - G.tanks[1].x) >= 44, 'but not on top of another tank');
  let ev; [G, ev] = drop('strike', -400); ok(ev.filter(e => e.e === 'boom').length === 5, 'Air strike: a flare and four bombs');
  [G, ev] = drop('pop', -400); ok(ev.filter(e => e.e === 'boom').length === 5, 'Popcorn: one bang and four bomblets');
  // a seeker bends towards its target; a piercer goes through a hill that stops a cannon; a roller runs downhill
  const reachOf = id => { const G = flat(0, gunNo(id)); G.tanks[1].x = 1000; return S.tryShot(G, 0, -Math.PI / 4, .55).first[0]; };
  ok(Math.abs(reachOf('seeker') - 1000) < Math.abs(reachOf('cannon') - 1000) - 30, 'Seeker lands nearer its target than a plain shell would');
  const hill = id => { const G = flat(0, gunNo(id)); for (let c = 180; c <= 200; c++) G.ground[c] = 420; return S.tryShot(G, 0, -.25, .9); };
  ok(hill('cannon').dealt[1] === 0 && hill('piercer').first[0] > 800, 'Piercer bores through a wall of earth that stops a cannon');
  G = flat(0, gunNo('roller')); for (let c = 0; c < S.NC; c++) G.ground[c] = 500 + c * .5; G.tanks[1].x = 1400;
  ok(S.tryShot(G, 0, -Math.PI / 4, .6).dealt[1] > 20, 'Roller rolls down the slope into the tank at the bottom');
}
{ // driving
  let G = flat(); const x = G.tanks[0].x, fuel = S.TANKS[0].fuel;
  ok(S.drive(G, 0, 1, 30) === 30 && G.tanks[0].x === x + 30 && G.tanks[0].fuel === fuel - 30, 'a tank drives forward on its fuel');
  S.drive(G, 0, -1, 30); ok(G.tanks[0].x === x && G.tanks[0].fuel === fuel - 60, 'and back again');
  ok(S.drive(G, 0, 1, 500) === fuel - 60 && G.tanks[0].fuel === 0 && S.drive(G, 0, 1, 10) === 0, 'until the fuel is gone');
  S.endTurn(G); S.endTurn(G); ok(G.tanks[0].fuel === fuel, 'and there is more next turn');
  G = flat(); for (let c = 50; c < 60; c++) G.ground[c] = 500; ok(S.drive(G, 0, 1, 70) < 60, 'a steep bank stops it');
  G = flat(); G.tanks[0].x = 50; ok(S.drive(G, 0, -1, 70) === 10, 'and so does the edge of the map');
  G = flat(); G.tanks[1].x = G.tanks[0].x + 60; ok(S.drive(G, 0, 1, 70) === 16, 'and another tank');
  G = flat(0, 0, 5); G.ground.fill(S.MAPS[5].lava); for (let c = 0; c < 70; c++) G.ground[c] -= (70 - c) * 2; G.tanks[1].x = 300; G.turn = 1;
  ok(S.plan(G, 1, 2, r).move === -1, 'the computer drives out of the lava');
}
{ // a direct hit, and bracing against one
  const G = flat(), hitAt = pw => S.tryShot(G, 0, -Math.PI / 4, pw).dealt[1];
  let best = 0, bestPw = 0; for (let pw = .5; pw <= 1; pw += .002) { const d = hitAt(pw); if (d > best) { best = d; bestPw = pw; } }
  ok(best >= S.GUNS[0].dmg, 'a direct hit does the gun\'s full damage (' + best + ')');
  G.tanks[1].brace = true; ok(hitAt(bestPw) === Math.round(best / 2), 'a braced tank takes half');
  ok(S.tryShot(G, 0, -Math.PI / 4, .3).dealt.every(d => d === 0), 'a shell that falls short hurts nobody');
  ok(S.tryShot(G, 0, -Math.PI / 2, .5).dealt[0] > 0, 'straight up comes straight back down');
  G.wind = 120; ok(S.tryShot(G, 0, -Math.PI / 4, .6).first[0] > S.tryShot({ ...G, wind: 0 }, 0, -Math.PI / 4, .6).first[0] + 20, 'a tail wind carries a shell further');
  ok(S.preview(G, 0, -Math.PI / 4, .7).length > 5 && S.preview(G, 0, -Math.PI / 4, .7, true).length > S.preview(G, 0, -Math.PI / 4, .7).length, 'the sight shows more of the path');
}
{ // abilities
  let G = flat(2); S.useAbility(G, 0); const ev = lob(G);
  ok(ev.filter(e => e.e === 'boom').length === 3 && G.tanks[0].cd === 3 && !G.tanks[0].armed, 'Cluster: three shells from one, once');
  G = flat(5); S.useAbility(G, 0); lob(G, .55); ok(G.fires.length === 1, 'Napalm leaves a fire');
  const at = G.fires[0].x; G.tanks[1].x = at; const before = G.tanks[1].hp; S.endTurn(G); ok(G.turn === 1 && G.tanks[1].hp === before - 10, 'a tank standing in fire burns when its turn comes');
  G = flat(4); G.tanks[0].hp = 60; S.useAbility(G, 0); ok(G.tanks[0].hp === 85, 'Repair mends 25'); S.useAbility(G, 0); ok(G.tanks[0].hp === 85, 'and not again until it has cooled down');
  G = flat(1); const x = G.tanks[0].x; S.useAbility(G, 0, 1); ok(G.tanks[0].x === x + 150, 'Dash drives 150 along');
  G = flat(3); S.useAbility(G, 0); ok(G.tanks[0].sight, 'Sight is on for the turn'); S.endTurn(G); S.endTurn(G); ok(!G.tanks[0].sight && G.tanks[0].cd === 2, 'and off again next turn, cooling down');
}
{ // the things on the maps
  let G = flat(0, 0, 2); const drum = G.barrels[0]; G.tanks[1].x = drum.x + 40;
  const ev = run(G, { by: 0, ps: [{ x: drum.x - 30, y: 300, vx: 0, vy: 100, dmg: 5, r: 40, bounce: 0, dig: 0, flat: 1, by: 0, delay: 0, age: 1 }], later: [], t: 0, done: false });
  ok(!drum.alive && ev.filter(e => e.e === 'boom').length >= 2 && G.tanks[1].hp < G.tanks[1].max - 10, 'a fuel drum goes up and hurts what is beside it');
  const [bx, by] = S.MAPS[2].blocks[0], g0 = G.ground.slice();
  const ev2 = run(G, { by: 0, ps: [{ x: bx - 200, y: by + 40, vx: 400, vy: 0, dmg: 5, r: 20, bounce: 0, dig: 0, flat: 0, by: 0, delay: 0, age: 1 }], later: [], t: 0, done: false });
  ok(ev2.some(e => e.e === 'boom' && Math.abs(e.x - bx) < 8) && G.ground.every((v, i) => v === g0[i]), 'steel stops a shell and is not dented');
  G = flat(0, 0, 3); G.tanks[1].x = 1500; ok(lob(G, .5).filter(e => e.e === 'skip').length === 1, 'a shell skips once off the ice');
  G = flat(0, 0, 4); const far = S.tryShot(G, 0, -Math.PI / 4, .3).first[0]; ok(far > S.tryShot(flat(), 0, -Math.PI / 4, .3).first[0] + 100, 'a shell goes further on the Moon');
  G = flat(0, 0, 5); G.ground.fill(S.MAPS[5].lava); const hp = G.tanks[1].hp; S.endTurn(G); ok(G.tanks[1].hp === hp - 14, 'lava burns a tank standing in it');
  ok(run(G, S.startMeteor(G)).some(e => e.e === 'boom'), 'a falling rock lands');
}
{ // handing a game on
  const G = S.newGame(2, [{ name: 'A', tank: 1, gun: 3 }, { name: 'B', tank: 4, gun: 2 }], 'x'), C = S.newGame(2, [{ name: 'A', tank: 1, gun: 3 }, { name: 'B', tank: 4, gun: 2 }], 'x');
  run(G, S.startShot(G, 0, -.9, .8)); S.endTurn(G); const sent = JSON.parse(JSON.stringify(S.snapshot(G))); S.restore(C, sent); S.restore(G, sent); // the sender keeps what it sent
  run(G, S.startShot(G, 1, -2.2, .7)); S.endTurn(G); run(C, S.startShot(C, 1, -2.2, .7)); S.endTurn(C);
  ok(JSON.stringify(S.snapshot(G)) === JSON.stringify(S.snapshot(C)), 'a game sent to another phone carries on the same');
  S.retire(G, 1); ok(G.over === 0, 'when a player leaves a duel, the other wins');
}
if (fails) { console.error(fails + ' checks failed'); process.exit(1); }
console.log(`${games} games fought to the end on ${S.MAPS.length} maps (${Math.round(turnsAll / games)} turns each on average)`);
