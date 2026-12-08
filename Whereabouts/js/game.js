// The rules of Whereabouts, with no browser in it: the city database, which cities a game asks for,
// how a guess is scored, and the four kinds of game. Everything here is deterministic for a given seed,
// so the daily game and a challenge link ask everybody for the same cities.
import { distanceKm } from './geo.js';

export const EPOCH = '2026-12-08'; // the date of daily game number 1
export const ROUNDS = 5, MAX_POINTS = 100, RUSH_SECONDS = 90, LIVES = 3;
// A pin scores from 0 to 100 per cent. In a game of five the later cities count for more: the third twice,
// the fourth and fifth three times, which makes a perfect game 1,000 points.
export const WEIGHTS = [1, 1, 2, 3, 3], MAX_TOTAL = 1000;

export const TIERS = {
  famous: { name: 'Headliners', blurb: 'The giants: cities of millions and the big capitals.', pop: 1500000, capPop: 500000, top: 10 },
  known: { name: 'Well travelled', blurb: 'Cities most people have heard of.', pop: 400000, capPop: 100000, top: 30 },
  deep: { name: 'Deep cuts', blurb: 'Every city over 100,000 people.', pop: 100000, capPop: 0, top: 100 },
  any: { name: 'Needle in a haystack', blurb: 'Every town in the database. Good luck.', pop: 0, capPop: 0, top: Infinity },
  capitals: { name: 'Capitals', blurb: 'National capitals only.' },
};
export const MODES = {
  daily: { name: "Today's five" },
  classic: { name: 'Free roam' },
  capitals: { name: 'Capitals' },
  survival: { name: 'Survival' },
  rush: { name: 'Rush' },
};
const DAILY_TIERS = ['famous', 'famous', 'known', 'known', 'deep'];

// ---- random numbers from a seed ----
export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
export function rng(seed) {
  let a = typeof seed === 'string' ? hashSeed(seed) : seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const randomSeed = () => Math.floor(Math.random() * 36 ** 6).toString(36);

// ---- the database ----
// cities.txt: one city a line, most populous first: name, country code, state, latitude, longitude, population, capital.
export function parseData(citiesText, info) {
  const cities = citiesText.split('\n').filter(Boolean).map((line, i) => {
    const f = line.split('\t');
    return { i, name: f[0], cc: f[1], admin: f[2], lat: +f[3], lon: +f[4], pop: +f[5], cap: f[6] === '1' };
  });
  const countries = {};
  for (const [cc, c] of Object.entries(info.countries)) countries[cc] = { cc, name: c[0], continent: c[1], flag: c[2], id: c[3], sovereign: !!c[4], count: 0 };
  for (const c of cities) countries[c.cc].count++;
  return { cities, countries, continents: info.continents, cache: new Map() };
}

// A region is 'world', a continent ('c0' to 'c5') or a country code ('JP').
export const isCountry = region => region !== 'world' && !/^c\d$/.test(region);
export function regionName(db, region) {
  if (region === 'world') return 'The world';
  return isCountry(region) ? db.countries[region].name : db.continents[+region[1]];
}
export function validRegion(db, region) {
  return region === 'world' || (/^c\d$/.test(region) ? +region[1] < db.continents.length : !!db.countries[region] && db.countries[region].count >= 5);
}
function memo(db, key, make) { if (!db.cache.has(key)) db.cache.set(key, make()); return db.cache.get(key); }
export function citiesIn(db, region) {
  return memo(db, 'in:' + region, () => region === 'world' ? db.cities
    : isCountry(region) ? db.cities.filter(c => c.cc === region)
    : db.cities.filter(c => db.countries[c.cc].continent === +region[1]));
}
// The cities a game may ask for. Besides those over the tier's size, the biggest few of the region always
// count, so "Headliners" of Ireland is still a game.
export function pool(db, region, tier) {
  return memo(db, 'pool:' + region + ':' + tier, () => {
    const all = citiesIn(db, region), t = TIERS[tier];
    if (tier === 'capitals') return all.filter(c => c.cap && db.countries[c.cc].sovereign);
    return all.filter((c, n) => n < t.top || c.pop >= t.pop || (c.cap && c.pop >= t.capPop && db.countries[c.cc].sovereign));
  });
}
// The box to show for a region, leaving out the far-flung 1% at each edge (Hawaii, say), and how far a
// guess may be off before the points fall away: about a twelfth of the way across.
export function regionBox(db, region) {
  return memo(db, 'box:' + region, () => {
    if (region === 'world') return { w: -180, e: 180, s: -58, n: 84, scaleKm: 1500 };
    const all = citiesIn(db, region), cut = a => { a.sort((x, y) => x - y); const k = Math.floor(a.length * 0.01); return [a[k], a[a.length - 1 - k]]; };
    const [s, n] = cut(all.map(c => c.lat)), [w, e] = cut(all.map(c => c.lon));
    const diag = distanceKm(s, w, n, e);
    return { w, e, s, n, scaleKm: Math.max(40, Math.min(1500, diag * 0.08)) };
  });
}

// ---- scoring ----
// 100% inside the bullseye (a thirtieth of the scale: 50 km on the world map). Beyond it a slow, even fade
// that loses about a fifth for every 1,000 km on the world map, then a steep drop for a pin a continent
// away: 208 km scores 96%, 1,189 km 77%, 3,129 km 51% and 5,000 km 20%.
const FADE = 4625 / 1500, FAR = 5325 / 1500;
export function points(km, scaleKm = 1500) {
  if (km <= scaleKm / 30) return MAX_POINTS;
  return Math.round(MAX_POINTS * Math.exp(-km / (scaleKm * FADE) - (km / (scaleKm * FAR)) ** 10));
}
export const grade = pct => pct >= 95 ? '🎯' : pct >= 75 ? '🟢' : pct >= 45 ? '🟡' : pct >= 15 ? '🟠' : '🔴';
export const weightOf = g => g.rounds === ROUNDS ? WEIGHTS[g.round] : 1;
// A game of five as one percentage: its points out of 1,000.
export const percent = g => Math.round(g.total / MAX_TOTAL * 100);
// How far off a Survival guess may be: generous at first, tighter every round.
export const survivalLimit = (round, scaleKm = 1500) => Math.round(Math.max(scaleKm * 0.2, scaleKm * 1.6 * 0.93 ** round));
const survivalTier = round => round < 4 ? 'famous' : round < 12 ? 'known' : 'deep';

// ---- choosing cities ----
// No city twice, and no country twice until every country has had a turn. A country with many cities
// comes up more often than one with few, but far less than its share (the square root of it).
export function makePicker(db, region, random) {
  const usedCity = new Set();
  let usedCountry = new Set();
  return tier => {
    const groups = new Map();
    for (const c of pool(db, region, tier)) if (!usedCity.has(c.i)) { if (!groups.has(c.cc)) groups.set(c.cc, []); groups.get(c.cc).push(c); }
    if (!groups.size) { usedCity.clear(); return pool(db, region, tier)[Math.floor(random() * pool(db, region, tier).length)]; }
    let open = [...groups.keys()].filter(cc => !usedCountry.has(cc));
    if (!open.length) { usedCountry = new Set(); open = [...groups.keys()]; }
    let sum = 0;
    const w = open.map(cc => sum += Math.sqrt(groups.get(cc).length));
    const r = random() * sum, cc = open[Math.max(0, w.findIndex(x => r < x))];
    const list = groups.get(cc), city = list[Math.floor(random() * list.length)];
    usedCity.add(city.i); usedCountry.add(cc);
    return city;
  };
}

// ---- a game ----
// opts: { mode, region, tier, seed }. A daily game's seed is its date ('2026-12-08').
export function createGame(db, opts) {
  const mode = opts.mode, daily = mode === 'daily';
  const region = daily ? 'world' : opts.region || 'world';
  const tier = mode === 'capitals' ? 'capitals' : opts.tier || 'known';
  const g = {
    mode, region, tier, seed: String(opts.seed),
    rounds: mode === 'survival' || mode === 'rush' ? Infinity : ROUNDS,
    round: 0, total: 0, lives: mode === 'survival' ? LIVES : null, results: [], over: false,
    scaleKm: regionBox(db, region).scaleKm, hint: false, current: null, limitKm: null, guessed: false,
  };
  g.pick = makePicker(db, region, rng((daily ? 'daily:' : mode + ':' + region + ':' + tier + ':') + g.seed));
  g.canHint = mode !== 'survival' && mode !== 'rush' && !isCountry(region);
  deal(g);
  return g;
}
function deal(g) {
  const tier = g.mode === 'daily' ? DAILY_TIERS[g.round] : g.mode === 'survival' ? survivalTier(g.round) : g.tier;
  g.current = g.pick(tier);
  g.hint = false; g.guessed = false;
  g.limitKm = g.mode === 'survival' ? survivalLimit(g.round, g.scaleKm) : null;
}
// A hint shows the country and halves the round's score.
export function useHint(g) { if (g.canHint && !g.guessed) g.hint = true; return g.hint; }
export function guess(g, lat, lon) {
  if (g.over || g.guessed) return null;
  const c = g.current, km = distanceKm(lat, lon, c.lat, c.lon);
  let pts = points(km, g.scaleKm);
  if (g.hint) pts = Math.round(pts / 2);
  const res = { city: c, lat, lon, km, points: pts, weight: weightOf(g), hint: g.hint, miss: false };
  if (g.mode === 'survival') {
    res.miss = km > g.limitKm; res.limitKm = g.limitKm;
    if (res.miss) g.lives--;
  }
  g.results.push(res); g.total += pts * res.weight; g.guessed = true;
  if (g.round + 1 >= g.rounds || g.lives === 0) g.over = true;
  return res;
}
// A round that ends with no pin on the map (the clock ran out in a game against friends) scores nothing.
export function skip(g) {
  if (g.over || g.guessed) return null;
  const res = { city: g.current, lat: null, lon: null, km: null, points: 0, weight: weightOf(g), hint: false, miss: false, skipped: true };
  g.results.push(res); g.guessed = true;
  if (g.round + 1 >= g.rounds) g.over = true;
  return res;
}
export function next(g) {
  if (g.over || !g.guessed) return g.current;
  g.round++; deal(g);
  return g.current;
}
export function finish(g) { g.over = true; } // the Rush clock ran out
// What a game is worth on the scoreboard: Survival counts the cities found, the others the points.
export const finalScore = g => g.mode === 'survival' ? g.results.filter(r => !r.miss).length : g.total;
export const bestKey = g => g.mode === 'daily' ? 'daily' : [g.mode, g.region, g.tier].join('.');

// ---- days ----
const pad = n => String(n).padStart(2, '0');
export const dateStr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayIndex = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const dayNumber = s => dayIndex(s) - dayIndex(EPOCH) + 1;
export function addDays(s, n) { const d = new Date((dayIndex(s) + n) * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
// Days in a row with a finished daily game, counting back from today (or from yesterday, if today's is not played yet).
export function streak(played, today) {
  let d = played[today] ? today : addDays(today, -1), n = 0;
  while (played[d]) { n++; d = addDays(d, -1); }
  return n;
}

// ---- words ----
export function fmtDist(km, miles) {
  const v = miles ? km * 0.621371 : km, u = miles ? ' mi' : ' km';
  return (v < 10 ? (Math.round(v * 10) / 10).toLocaleString('en') : Math.round(v).toLocaleString('en')) + u;
}
export function fmtPop(n) {
  return n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + ' million' : n >= 1e4 ? Math.round(n / 1e3) + ',000' : n.toLocaleString('en');
}
export const cityLabel = c => c.name + (c.admin ? ', ' + c.admin : '');
export function gameTitle(db, g) {
  if (g.mode === 'daily') return 'Daily #' + dayNumber(g.seed);
  const where = g.region === 'world' ? '' : ' · ' + regionName(db, g.region);
  return MODES[g.mode].name + (g.mode === 'capitals' ? '' : ' · ' + TIERS[g.tier].name) + where;
}
export function shareText(db, g, miles) {
  const head = 'Whereabouts · ' + gameTitle(db, g);
  if (g.mode === 'survival') return head + '\n' + finalScore(g) + ' cities found before the map beat me';
  if (g.mode === 'rush') return head + '\n' + g.total.toLocaleString('en') + ' points from ' + g.results.length + ' cities in ' + RUSH_SECONDS + ' seconds';
  const best = Math.min(...g.results.map(r => r.km));
  return head + '\n' + percent(g) + '% · ' + g.total + ' / ' + MAX_TOTAL.toLocaleString('en') + '\n' + g.results.map(r => grade(r.points)).join('') + '\nClosest pin: ' + fmtDist(best, miles);
}

// ---- challenge links: the part after # in the address ----
export const challengeCode = g => ['c=' + g.mode, g.region, g.tier, g.seed].join('.');
export function parseChallenge(db, hash) {
  const m = /^#?c=(classic|capitals|survival|rush)\.([A-Za-z0-9]{2,5})\.([a-z]+)\.([a-z0-9]{1,12})$/.exec(hash || '');
  if (!m || !validRegion(db, m[2]) || !TIERS[m[3]]) return null;
  if (m[1] === 'capitals' ? isCountry(m[2]) || m[3] !== 'capitals' : m[3] === 'capitals') return null;
  return { mode: m[1], region: m[2], tier: m[3], seed: m[4] };
}
