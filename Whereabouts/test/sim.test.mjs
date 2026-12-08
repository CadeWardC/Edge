// node Whereabouts/test/sim.test.mjs
// Plays every kind of game headless against the real database and checks the rules.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import * as G from '../js/game.js';
import { distanceKm, greatCircle, toVec, turn, turned, seenAt, decodeWorld, countryAt } from '../js/geo.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = G.parseData(readFileSync(join(root, 'data/cities.txt'), 'utf8'), JSON.parse(readFileSync(join(root, 'data/countries.json'), 'utf8')));
let n = 0;
const test = (name, fn) => { fn(); n++; };

test('the database', () => {
  assert.ok(db.cities.length > 40000, 'cities: ' + db.cities.length);
  for (let i = 1; i < db.cities.length; i++) assert.ok(db.cities[i - 1].pop >= db.cities[i].pop, 'most populous first');
  for (const c of db.cities) assert.ok(c.name && db.countries[c.cc] && c.lat >= -58 && c.lat <= 84 && c.lon >= -180 && c.lon <= 180, JSON.stringify(c));
  const find = (name, cc) => db.cities.find(c => c.name === name && c.cc === cc);
  assert.ok(find('Paris', 'FR').cap && find('Tokyo', 'JP').cap && !find('Sydney', 'AU').cap);
  assert.equal(find('Sydney', 'AU').admin, 'NSW');
  assert.equal(find('Austin', 'US').admin, 'TX');
});

test('distance and projection', () => {
  const d = distanceKm(51.5074, -0.1278, 40.7128, -74.006);
  assert.ok(Math.abs(d - 5570) < 15, 'London to New York: ' + d);
  assert.equal(distanceKm(10, 20, 10, 20), 0);
  // The globe: the place it is turned to sits in the middle, facing out; what is seen at a spot is the place drawn there.
  for (const [lat0, lon0] of [[0, 0], [20, 10], [-45, 170], [80, -120]]) {
    const m = turn(lat0, lon0), mid = turned(m, toVec(lat0, lon0));
    assert.ok(Math.abs(mid[0]) < 1e-9 && Math.abs(mid[1]) < 1e-9 && Math.abs(mid[2] - 1) < 1e-9);
    assert.ok(turned(m, toVec(lat0 > 0 ? lat0 - 30 : lat0 + 30, lon0))[1] * (lat0 > 0 ? -1 : 1) > 0, 'north is up');
    assert.ok(turned(m, toVec(-lat0, lon0 + 180))[2] < -0.99, 'the far side faces away');
    for (const [lat, lon] of [[lat0 + 5, lon0 + 20], [lat0 - 8, lon0 - 30], [lat0, lon0 + 60]]) {
      const v = turned(m, toVec(lat, lon)), back = seenAt(m, v[0], v[1]);
      assert.ok(v[2] > 0 && Math.abs(back[0] - lat) < 1e-6 && Math.abs(((back[1] - lon + 540) % 360) - 180) < 1e-6, lat + ',' + lon);
    }
    assert.equal(seenAt(m, 0.9, 0.9), null);
  }
  const gc = greatCircle(35.7, 139.7, 37.8, -122.4);
  assert.ok(Math.abs(gc[0][0] - 35.7) < 1e-6 && Math.abs(gc.at(-1)[1] + 122.4) < 1e-6 && gc.some(p => p[0] > 45), 'Tokyo to San Francisco arcs north');
});

test('the map shapes', () => {
  const shapes = decodeWorld(JSON.parse(readFileSync(join(root, 'data/world.json'), 'utf8')));
  assert.ok(shapes.length > 200);
  const info = JSON.parse(readFileSync(join(root, 'data/countries.json'), 'utf8')).countries, named = (lat, lon) => { const id = countryAt(shapes, lat, lon); return id == null ? null : Object.values(info).find(c => c[3] === id)?.[0]; };
  assert.equal(named(48.86, 2.35), 'France'); assert.equal(named(-33.87, 151.21), 'Australia'); assert.equal(named(-29.6, 28.2), 'Lesotho');
  assert.equal(named(64.7, 177.5), 'Russia'); assert.equal(named(40.71, -74.01), 'USA'); assert.equal(named(0, -30), null, 'mid ocean is no country');
  for (const s of shapes) for (const r of s.rings) { assert.ok(r.length >= 8); for (let i = 0; i < r.length; i += 2) assert.ok(Math.abs(r[i]) <= 180 && Math.abs(r[i + 1]) <= 90); }
  const coarse = decodeWorld(JSON.parse(readFileSync(join(root, 'data/world.json'), 'utf8')), 8);
  const count = ss => ss.reduce((a, s) => a + s.rings.reduce((b, r) => b + r.length / 2, 0), 0);
  assert.ok(coarse.length === shapes.length && count(coarse) < count(shapes) / 3, 'the coarse outline has far fewer points');
  for (const s of coarse) for (const r of s.rings) assert.ok(r.length >= 6 && r[0] === r.at(-2) && r[1] === r.at(-1), 'and its rings still close');
  // Point in polygon: each of these cities stands inside its own country's shape.
  const inside = (ring, x, y) => { let hit = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) if ((ring[i + 1] > y) !== (ring[j + 1] > y) && x < (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) hit = !hit; return hit; };
  for (const [name, cc] of [['Madrid', 'ES'], ['Brasília', 'BR'], ['Nairobi', 'KE'], ['Delhi', 'IN'], ['Denver', 'US'], ['Alice Springs', 'AU']]) {
    const c = db.cities.find(c => c.name === name && c.cc === cc), shape = shapes.find(s => s.id === db.countries[cc].id);
    assert.ok(shape.rings.filter(r => inside(r, c.lon, c.lat)).length % 2 === 1, name + ' is inside ' + cc);
  }
});

test('scoring', () => {
  assert.equal(G.points(0), 100);
  assert.equal(G.points(50), 100);
  assert.equal(G.points(208), 96); assert.equal(G.points(1189), 77);
  assert.equal(G.points(3129), 51); assert.equal(G.points(5000), 20);
  let last = 101;
  for (let km = 0; km < 20000; km += 137) { const p = G.points(km); assert.ok(p <= last && p >= 0 && Number.isInteger(p)); last = p; }
  assert.equal(G.points(20000), 0);
  assert.ok(G.points(100, 100) < G.points(100, 1500), 'a small region is stricter');
  assert.deepEqual([100, 80, 50, 20, 0].map(G.grade), ['🎯', '🟢', '🟡', '🟠', '🔴']);
  assert.equal(G.WEIGHTS.reduce((a, w) => a + w * G.MAX_POINTS, 0), G.MAX_TOTAL, 'a perfect five is 1,000');
});

test('pools', () => {
  const sizes = ['famous', 'known', 'deep', 'any'].map(t => G.pool(db, 'world', t).length);
  assert.ok(sizes[0] > 150 && sizes[0] < sizes[1] && sizes[1] < sizes[2] && sizes[2] < sizes[3] && sizes[3] === db.cities.length, sizes.join());
  const caps = G.pool(db, 'world', 'capitals');
  assert.ok(caps.length > 180 && caps.length < 200 && caps.every(c => c.cap), 'capitals: ' + caps.length);
  assert.equal(new Set(caps.map(c => c.cc)).size, caps.length, 'one capital a country');
  assert.ok(G.pool(db, 'IE', 'famous').length >= 10, 'a small country still has headliners');
  assert.ok(G.pool(db, 'c2', 'known').every(c => db.countries[c.cc].continent === 2));
  const box = G.regionBox(db, 'JP');
  assert.ok(box.w > 120 && box.e < 150 && box.s > 20 && box.n < 50 && box.scaleKm < 400, JSON.stringify(box));
  assert.ok(G.regionBox(db, 'US').w > -160, 'the far-flung edge is trimmed');
});

test('a game of five', () => {
  const g = G.createGame(db, { mode: 'classic', region: 'world', tier: 'known', seed: 'abc' });
  const seen = [];
  while (!g.over) {
    seen.push(g.current);
    const r = G.guess(g, g.current.lat, g.current.lon);
    assert.equal(r.points, 100); assert.equal(r.weight, G.WEIGHTS[g.round]);
    assert.equal(G.guess(g, 0, 0), null, 'one guess a round');
    G.next(g);
  }
  assert.equal(g.results.length, 5); assert.equal(g.total, 1000); assert.equal(G.percent(g), 100);
  // Later cities count for more: a miss on the last costs three times a miss on the first.
  const late = G.createGame(db, { mode: 'classic', region: 'world', tier: 'known', seed: 'abc' }), early = G.createGame(db, { mode: 'classic', region: 'world', tier: 'known', seed: 'abc' });
  for (let i = 0; i < 5; i++) { const c = late.current; G.guess(late, i === 4 ? -c.lat : c.lat, i === 4 ? c.lon + 180 : c.lon); G.guess(early, i === 0 ? -c.lat : c.lat, i === 0 ? c.lon + 180 : c.lon); G.next(late); G.next(early); }
  assert.equal(late.total, 700); assert.equal(early.total, 900); assert.equal(G.percent(late), 70);
  assert.equal(new Set(seen.map(c => c.cc)).size, 5, 'five different countries');
  const again = G.createGame(db, { mode: 'classic', region: 'world', tier: 'known', seed: 'abc' });
  assert.equal(again.current.i, seen[0].i, 'the same seed asks for the same cities');
  const other = G.createGame(db, { mode: 'classic', region: 'world', tier: 'known', seed: 'abd' });
  const o = []; while (!other.over) { o.push(other.current.i); G.guess(other, 0, 0); G.next(other); }
  assert.notDeepEqual(o, seen.map(c => c.i));
});

test('hints', () => {
  const g = G.createGame(db, { mode: 'classic', region: 'world', tier: 'famous', seed: 'h' });
  assert.ok(G.useHint(g));
  assert.equal(G.guess(g, g.current.lat, g.current.lon).points, 50);
  G.next(g);
  assert.equal(g.hint, false, 'a hint lasts one round');
  assert.equal(G.createGame(db, { mode: 'classic', region: 'FR', tier: 'known', seed: 'h' }).canHint, false, 'no hint inside one country');
});

test('the daily game', () => {
  const a = G.createGame(db, { mode: 'daily', seed: '2026-12-08' }), b = G.createGame(db, { mode: 'daily', seed: '2026-12-08' });
  const run = g => { const out = []; while (!g.over) { out.push(g.current); G.guess(g, 0, 0); G.next(g); } return out; };
  const ca = run(a), cb = run(b);
  assert.deepEqual(ca.map(c => c.i), cb.map(c => c.i));
  assert.ok(G.pool(db, 'world', 'famous').includes(ca[0]), 'the first city is a famous one');
  assert.notDeepEqual(run(G.createGame(db, { mode: 'daily', seed: '2026-12-09' })).map(c => c.i), ca.map(c => c.i));
  // A year of days: always five cities, and the first one varied.
  const firsts = new Set();
  for (let d = 0; d < 365; d++) { const cs = run(G.createGame(db, { mode: 'daily', seed: G.addDays(G.EPOCH, d) })); assert.equal(cs.length, 5); firsts.add(cs[0].i); }
  assert.ok(firsts.size > 120, 'different openers in a year: ' + firsts.size);
  assert.equal(G.dayNumber(G.EPOCH), 1); assert.equal(G.dayNumber('2027-01-01'), 25);
  assert.equal(G.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(G.addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(G.streak({ '2026-12-08': 1, '2026-12-09': 1, '2026-12-10': 1 }, '2026-12-10'), 3);
  assert.equal(G.streak({ '2026-12-08': 1, '2026-12-09': 1 }, '2026-12-10'), 2, 'today not played yet');
  assert.equal(G.streak({ '2026-12-08': 1 }, '2026-12-10'), 0);
});

test('a round with no pin', () => {
  const g = G.createGame(db, { mode: 'classic', region: 'world', tier: 'known', seed: 't' });
  const r = G.skip(g);
  assert.ok(r.skipped && r.points === 0 && r.km === null && g.guessed && g.total === 0);
  assert.equal(G.skip(g), null); assert.equal(G.guess(g, 0, 0), null);
  for (let i = 0; i < 4; i++) { G.next(g); G.skip(g); }
  assert.ok(g.over && g.results.length === 5);
});

test('survival', () => {
  const g = G.createGame(db, { mode: 'survival', region: 'world', tier: 'known', seed: 's' });
  assert.equal(g.lives, 3);
  for (let i = 0; i < 30; i++) { assert.ok(!G.guess(g, g.current.lat, g.current.lon).miss); G.next(g); }
  assert.ok(g.limitKm < G.survivalLimit(0) && g.limitKm >= 300 && !g.over);
  assert.ok(G.pool(db, 'world', 'deep').includes(g.current));
  let misses = 0;
  while (!g.over) { const c = g.current; if (G.guess(g, -c.lat, c.lon + 170).miss) misses++; G.next(g); }
  assert.equal(misses, 3); assert.equal(g.lives, 0); assert.equal(G.finalScore(g), 30);
});

test('rush', () => {
  const g = G.createGame(db, { mode: 'rush', region: 'c2', tier: 'known', seed: 'r' });
  const seen = new Set();
  for (let i = 0; i < 300; i++) { seen.add(g.current.i); G.guess(g, 48, 10); G.next(g); }
  assert.ok(!g.over && seen.size >= Math.min(300, G.pool(db, 'c2', 'known').length), 'no repeats until the pool runs out: ' + seen.size);
  assert.ok(g.results.every(r => r.weight === 1), 'no weights outside a game of five');
  G.finish(g); assert.ok(g.over); assert.equal(G.guess(g, 0, 0), null);
});

test('every region and tier deals a game', () => {
  const regions = ['world', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', ...Object.keys(db.countries).filter(cc => G.validRegion(db, cc))];
  assert.ok(regions.length > 150, 'countries to play in: ' + regions.length);
  for (const region of regions) for (const tier of ['famous', 'known', 'deep', 'any']) {
    const g = G.createGame(db, { mode: 'classic', region, tier, seed: 'x' });
    const ids = new Set();
    while (!g.over) { assert.ok(g.current, region + ' ' + tier); ids.add(g.current.i); G.guess(g, 0, 0); G.next(g); }
    assert.equal(ids.size, 5, region + ' ' + tier);
  }
});

test('words and links', () => {
  assert.equal(G.fmtDist(1234.4), '1,234 km'); assert.equal(G.fmtDist(100, true), '62 mi'); assert.equal(G.fmtDist(3.26), '3.3 km');
  assert.equal(G.fmtPop(8175133), '8.2 million'); assert.equal(G.fmtPop(22315474), '22 million'); assert.equal(G.fmtPop(54321), '54,000');
  const g = G.createGame(db, { mode: 'classic', region: 'JP', tier: 'deep', seed: 'k3j2' });
  assert.deepEqual(G.parseChallenge(db, '#' + G.challengeCode(g)), { mode: 'classic', region: 'JP', tier: 'deep', seed: 'k3j2' });
  for (const bad of ['', '#c=daily.world.known.x', '#c=classic.ZZ.known.x', '#c=classic.world.nope.x', '#c=capitals.FR.capitals.x', '#c=classic.world.capitals.x', '#c=classic.world.known.<script>'])
    assert.equal(G.parseChallenge(db, bad), null, bad);
  while (!g.over) { G.guess(g, g.current.lat, g.current.lon); G.next(g); }
  assert.match(G.shareText(db, g), /Free roam · Deep cuts · Japan\n100% · 1000 \/ 1,000\n🎯🎯🎯🎯🎯/);
  assert.equal(G.bestKey(g), 'classic.JP.deep');
});

console.log(`all ${n} checks passed: ${db.cities.length} cities, ${Object.keys(db.countries).length} countries`);
