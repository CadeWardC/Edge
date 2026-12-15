// node FullLock/test/sim.test.mjs
// Drives headless: the computer's drivers finish a race on every track without leaving it for long, every
// parking scenario starts clear with a bay a car fits in, and a car put neatly in the bay scores well.
import * as S from '../js/sim.js';

let fails = 0;
const ok = (cond, what) => { if (!cond) { fails++; console.error('FAIL', what); } };

for (let ti = 0; ti < S.TRACK_NAMES.length; ti++) {
  const t = S.track(ti);
  ok(t.n > 150 && t.step > 1.9 && t.step < 2.1, t.name + ' is a closed loop of points');
  // No part of the track may run close beside another part: the road is 11 m wide.
  let closest = Infinity;
  for (let i = 0; i < t.n; i++) for (let j = i + 20; j < t.n; j++) if (t.n - (j - i) >= 20) closest = Math.min(closest, Math.hypot(t.pts[i][0] - t.pts[j][0], t.pts[i][1] - t.pts[j][1]));
  ok(closest > t.width + 6, `${t.name}: stretches of road keep ${closest.toFixed(1)} m apart`);
  ok(Math.max(...t.bend) < .17, `${t.name}: no bend is tighter than a car can turn (${Math.max(...t.bend).toFixed(3)})`);
  const cars = [.86, .92, .97].map((skill, k) => Object.assign(S.gridCar(t, k), { skill }));
  let time = 0, offRoad = 0, steps = 0;
  for (; time < 400 && cars.some(c => !c.done); time += 1 / 120) {
    for (const c of cars) {
      if (c.done) continue;
      S.raceStep(t, c, S.botDrive(t, c, c.skill), 1 / 120);
      steps++; if (c.off > t.width / 2) offRoad++;
      if (c.lap >= S.LAPS) c.done = time;
    }
  }
  ok(cars.every(c => c.done), `${t.name}: every computer driver finishes ${S.LAPS} laps (${cars.map(c => c.done ? c.done.toFixed(1) : 'no').join(', ')} s)`);
  ok(offRoad / steps < .02, `${t.name}: they stay on the road (${(100 * offRoad / steps).toFixed(1)}% off it)`);
  ok(cars[2].done < cars[0].done, t.name + ': the better driver wins');
  const g = S.gridCar(t, 0); ok(S.locate(t, g).off < t.width / 2, t.name + ': the grid is on the road');
}

const names = new Set();
for (let i = 0; i < S.SCENARIO_COUNT; i++) {
  const s = S.scenario(i), c = S.startCar(s), tag = `${i + 1} ${s.name}`;
  names.add(s.name);
  ok(!S.hits(s, c), tag + ': the car starts clear of everything');
  ok(!S.inBay(s, c).inside, tag + ': the car does not start in the bay');
  // A car put square in the middle of the bay, facing the way asked: it fits, touches nothing and scores full marks.
  const p = S.newCar(s.bay.x - Math.cos(s.bay.h) * S.MID, s.bay.y - Math.sin(s.bay.h) * S.MID, s.bay.h), at = S.inBay(s, p);
  ok(at.inside && at.facing && !S.hits(s, p), tag + ': a car fits in the bay');
  ok(S.parkScore(s, p, s.par, 0).score === 100, tag + ': square, central, on time and clean is 100');
  const back = S.newCar(s.bay.x + Math.cos(s.bay.h) * S.MID, s.bay.y + Math.sin(s.bay.h) * S.MID, s.bay.h + Math.PI);
  ok(S.inBay(s, back).inside && !S.inBay(s, back).facing, tag + ': the wrong way round does not count');
  const v = s.view; ok(S.corners({ ...s.bay }).every(q => q[0] > v.x0 && q[0] < v.x1 && q[1] > v.y0 && q[1] < v.y1), tag + ': the bay is in view');
  ok(S.parkScore(s, p, s.par * 3, 3).score === 40, tag + ': slow and clumsy keeps only the marks for neatness');
}
ok(names.size === S.SCENARIO_COUNT && S.SCENARIO_COUNT >= 18, 'every scenario has a name of its own');

// The car itself.
const c = S.newCar(0, 0, 0), inp = { wheel: 0, gas: 1, brake: 0, gear: 1 };
for (let i = 0; i < 1200; i++) S.drive(c, inp, 1 / 120, S.RACE);
ok(c.v > 25 && c.v <= S.RACE.top && Math.abs(c.y) < 1e-9, 'flat out in a straight line nears top speed (' + c.v.toFixed(1) + ')');
for (let i = 0; i < 600; i++) S.drive(c, { ...inp, gas: 0, brake: 1 }, 1 / 120, S.RACE);
ok(c.v === 0, 'the brake stops it');
for (let i = 0; i < 600; i++) S.drive(c, { ...inp, gear: -1 }, 1 / 120, S.PARK);
ok(c.v < -3 && c.v >= -S.PARK.topRev, 'reverse goes backwards, slowly');
const turn = S.newCar(0, 0, 0);
for (let i = 0; i < 2400 && turn.h < Math.PI * 2; i++) S.drive(turn, { wheel: 1, gas: .5, brake: 0, gear: 1 }, 1 / 120, S.PARK);
ok(turn.h >= Math.PI * 2 && Math.hypot(turn.x, turn.y) < 1.5, 'full lock goes round in a circle and comes back');
ok(S.overlap({ x: 0, y: 0, l: 4, w: 2, h: 0 }, { x: 2.5, y: 0, l: 4, w: 2, h: 1 }) && !S.overlap({ x: 0, y: 0, l: 4, w: 2, h: 0 }, { x: 0, y: 2.2, l: 4, w: 2, h: 0 }), 'boxes know when they touch');
ok(JSON.stringify(S.parkSeries('a')) === JSON.stringify(S.parkSeries('a')) && JSON.stringify(S.parkSeries('a')) !== JSON.stringify(S.parkSeries('b')) && new Set(S.parkSeries('a')).size === 5, 'a seed deals the same five scenarios, and another seed deals others');

if (fails) { console.error(fails + ' checks failed'); process.exit(1); }
console.log(`${S.TRACK_NAMES.length} tracks raced and ${S.SCENARIO_COUNT} parking scenarios checked`);
