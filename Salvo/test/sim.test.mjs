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

// A duel on flat ground to check each rule on its own.
const flat = (tank = 0, gun = 0, map = 0) => { const G = S.newGame(map, [{ name: 'A', tank, gun }, { name: 'B', tank: 0, gun: 0 }], 'flat'); G.ground.fill(600); G.wind = 0; return G; };
const lob = (G, power = .7) => run(G, S.startShot(G, 0, S.GUNS[G.tanks[0].gun].flat ? -.1 : -Math.PI / 4, power));
for (let gun = 0; gun < S.GUNS.length; gun++) {
  const G = flat(0, gun), ev = lob(G), booms = ev.filter(e => e.e === 'boom');
  ok(booms.length === (S.GUNS[gun].count || 1), S.GUNS[gun].name + ': each shell goes off once');
  ok(Math.max(...G.ground) > 600, S.GUNS[gun].name + ': leaves a crater');
  ok(ev.filter(e => e.e === 'skip').length === (S.GUNS[gun].bounce || 0), S.GUNS[gun].name + ': bounces as often as it should');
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
