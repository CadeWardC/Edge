// Whereabouts: the screens, the buttons and what is remembered between visits. The rules are in game.js.
import * as G from './game.js';
import { decodeWorld, countryAt, distanceKm as kmBetween } from './geo.js';
import { MapView, COL } from './map.js';
import { hostRoom, joinRoom, makeCode } from './net.js';

const V = new URL(import.meta.url).search; // ?v=release, so the data comes from the same release as this script
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const num = n => n.toLocaleString('en');
const pctOf = total => Math.round(total / G.MAX_TOTAL * 100) + '%';

// ---- what is remembered ----
const KEY = 'whereabouts.v1';
const store = Object.assign({ miles: false, daily: {}, progress: null, best: {}, games: 0, setup: {}, name: '' }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
// Scores used to be points out of 1,000 a city. Daily games already played are turned into percentages, and
// the old bests, which the new scores could never reach, are let go.
if (store.scale !== 2) {
  for (const d of Object.values(store.daily)) { d.pts = d.pts.map(p => Math.round(p / 10)); d.total = d.pts.reduce((a, p, i) => a + p * G.WEIGHTS[i], 0); }
  store.best = {}; store.scale = 2;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private browsing: play on without saving */ } };

let db, map, game = null, timer = null, clock = 0, autoNext = 0, setupMode = 'classic';
let vsTimer = null, vs = null; // a game against friends: see the end of this file
const today = () => G.dateStr(new Date());

// ---- screens ----
const SCREENS = ['loading', 'menu', 'setup', 'lobby', 'days', 'help', 'over'];
function show(name) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  if (name) { $(name).scrollTop = 0; $(name).firstElementChild.scrollTop = 0; }
  $('hud').hidden = name !== null;
  $('zoom').hidden = !(name === null || name === 'over');
  document.body.classList.toggle('playing', name === null);
  if (name === 'menu') refreshMenu();
}
let toastT = 0;
function toast(text, ms = 2200) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }

function refreshMenu() {
  const t = today(), done = store.daily[t], going = store.progress && store.progress.date === t && store.progress.guesses.length;
  $('mDailySub').textContent = done ? 'Played: ' + pctOf(done.total) + '. Back tomorrow!' : going ? 'Carry on: city ' + (going + 1) + ' of ' + G.ROUNDS : 'Daily #' + G.dayNumber(t) + ' · the same five cities for everyone';
  const last = soloOpts();
  $('mSoloSub').textContent = 'Five new cities · ' + G.regionName(db, last.region) + ' · ' + G.TIERS[last.tier].name;
  $('name').value = store.name;
  const s = G.streak(store.daily, t);
  $('mStreak').textContent = s > 1 ? s + ' days in a row' : s === 1 && !done ? 'Play today to keep your streak going' : '';
  $('mUnits').textContent = store.miles ? 'Miles' : 'Kilometres';
  $('mVer').textContent = num(db.cities.length) + ' cities in ' + Object.values(db.countries).filter(c => c.count).length + ' countries and territories';
}

// ---- starting a game ----
// Play solo deals a new five straight away, from wherever Free roam was last set to.
function soloOpts() {
  const p = store.setup.classic || {};
  return { mode: 'classic', region: p.region && G.validRegion(db, p.region) ? p.region : 'world', tier: p.tier && G.TIERS[p.tier] && p.tier !== 'capitals' ? p.tier : 'known' };
}
function setupFor(mode) {
  setupMode = mode;
  const prev = store.setup[mode] || {};
  $('sTitle').textContent = G.MODES[mode].name;
  $('sBlurb').textContent = { classic: 'Five cities. Choose where, and how well known.', capitals: 'Five national capitals. Choose where.', survival: 'Three lives. The margin for error shrinks and the cities get more obscure.', rush: G.RUSH_SECONDS + ' seconds. Every tap is final.' }[mode];
  const sel = $('sRegion'); sel.textContent = '';
  sel.append(new Option('The whole world', 'world'));
  const conts = el('optgroup'); conts.label = 'Continents';
  db.continents.forEach((name, i) => conts.append(new Option(name, 'c' + i)));
  sel.append(conts);
  if (mode !== 'capitals') {
    const cs = el('optgroup'); cs.label = 'Countries';
    Object.values(db.countries).filter(c => G.validRegion(db, c.cc)).sort((a, b) => a.name.localeCompare(b.name))
      .forEach(c => cs.append(new Option(c.flag + ' ' + c.name, c.cc)));
    sel.append(cs);
  }
  sel.value = prev.region && [...sel.options].some(o => o.value === prev.region) ? prev.region : 'world';
  const tiers = $('sTiers'); tiers.textContent = ''; tiers.hidden = mode === 'capitals' || mode === 'survival';
  let tier = mode === 'capitals' ? 'capitals' : prev.tier && G.TIERS[prev.tier] && prev.tier !== 'capitals' ? prev.tier : 'known';
  const count = () => {
    const n = mode === 'survival' ? 0 : G.pool(db, sel.value, tier).length;
    $('sCount').textContent = n ? num(n) + (n === 1 ? ' city' : ' cities') + ' to draw from' : '';
  };
  for (const id of ['famous', 'known', 'deep', 'any']) {
    const b = el('button', id === tier ? 'on' : '');
    b.append(el('b', '', G.TIERS[id].name), el('span', '', G.TIERS[id].blurb));
    b.onclick = () => { tier = id; for (const x of tiers.children) x.classList.toggle('on', x === b); count(); };
    tiers.append(b);
  }
  sel.onchange = count; count();
  $('sStart').onclick = () => { store.setup[mode] = { region: sel.value, tier }; save(); start(fresh({ mode, region: sel.value, tier })); };
  show('setup');
}

function start(opts, replay = []) {
  stopClock();
  game = G.createGame(db, opts);
  map.locked = false; map.setMarks([]); map.setPin(null); map.setHighlight(null);
  show(null);
  $('scoreLbl').textContent = game.mode === 'survival' ? 'found' : 'points';
  measure();
  map.fit(G.regionBox(db, game.region), 600);
  // A daily game left half way is played back to where it stopped.
  if (vs) game.canHint = false;
  $('rRows').hidden = !vs;
  for (const [lat, lon, hint] of replay) { if (game.over) break; if (hint) G.useHint(game); G.guess(game, lat, lon); G.next(game); }
  if (game.over) return end(false);
  if (game.mode === 'rush') { clock = G.RUSH_SECONDS * 1000; startClock(); }
  showRound();
}
function startDaily(date) {
  if (store.daily[date]) return showDays();
  const p = store.progress && store.progress.date === date ? store.progress.guesses : [];
  start({ mode: 'daily', seed: date }, p);
}

// The map keeps what it shows clear of the cards at the top and bottom.
function measure() {
  if ($('hud').hidden) { map.pad = { top: 0, bottom: $('over').hidden ? 0 : Math.min(innerHeight * 0.62, $('over').firstElementChild.offsetHeight) }; return; }
  map.pad = { top: $('top').getBoundingClientRect().bottom + ($('meter').hidden ? 0 : 38), bottom: innerHeight - $('bottom').getBoundingClientRect().top };
}

// A new game opens on countries that have not come up lately: of a dozen random deals, the one whose first
// cities share the fewest countries with the last thirty played. The deal still follows from the seed alone,
// so a friend or a challenge link gets the very same cities.
function fresh(opts) {
  const seen = new Set(store.recent || []);
  let best = null, least = Infinity;
  for (let i = 0; i < 12 && least > 0; i++) {
    const o = { ...opts, seed: G.randomSeed() }, g = G.createGame(db, o);
    let hits = 0;
    for (let r = 0; r < 6 && !g.over; r++) { const c = g.current; if (seen.has(c.cc)) hits++; G.guess(g, c.lat, c.lon); if (!g.over) G.next(g); }
    if (hits < least) { least = hits; best = o; }
  }
  return best;
}
function showRound() {
  const c = game.current, country = db.countries[c.cc];
  if (game.mode !== 'daily') { store.recent = [...(store.recent || []).filter(cc => cc !== c.cc), c.cc].slice(-30); save(); }
  $('askRound').textContent = game.rounds === Infinity ? (game.mode === 'rush' ? 'Rush · city ' : 'City ') + (game.round + 1) : 'City ' + (game.round + 1) + ' of ' + game.rounds + (G.weightOf(game) > 1 ? ' · counts ×' + G.weightOf(game) : '');
  $('askCity').textContent = G.cityLabel(c);
  $('askWhere').textContent = (country.flag ? country.flag + ' ' : '') + country.name;
  $('score').textContent = num(G.finalScore(game));
  $('guessBar').hidden = false; $('result').hidden = true; map.setOutlines([]);
  $('hint').hidden = !game.canHint; $('hint').disabled = false; $('hint').textContent = 'Hint';
  $('lock').hidden = game.mode === 'rush';
  $('lock').disabled = true; $('lock').textContent = 'Tap the map to drop your pin';
  $('meter').hidden = game.mode !== 'survival' && game.mode !== 'rush' && !(vs && vs.opts.secs);
  if (game.mode === 'survival') { $('meterFill').style.width = '0'; $('meterText').textContent = '♥'.repeat(game.lives) + '♡'.repeat(G.LIVES - game.lives) + '  ·  land within ' + G.fmtDist(game.limitKm, store.miles); }
  if (game.mode === 'rush') paintClock();
  if (vs && vs.opts.secs) vsClock();
  map.locked = false; map.setPin(null); map.setMarks([]); map.setHighlight(null);
  measure();
}

// The country a place is in (or null at sea), from the shapes on the map.
let shapes = [];
const byId = {};
function countryOf(lat, lon) { const id = countryAt(shapes, lat, lon); return id == null ? null : byId[id] || { id, name: '' }; }
function placePin(lat, lon) {
  if (!game || game.over || game.guessed || $('hud').hidden) return;
  map.setPin({ lat, lon });
  if (game.mode === 'rush') return lockIn();
  $('lock').disabled = false; $('lock').textContent = 'Lock it in';
}

function lockIn() {
  if (!game || game.guessed || !map.pin) return;
  if (vs) return vsLock();
  const { lat, lon } = map.pin, res = G.guess(game, lat, lon);
  if (!res) return;
  showResult(res);
}
function showResult(res, marks) {
  const { lat, lon } = res;
  clearInterval(vsTimer); vsTimer = null; if (vs) $('meter').hidden = true; $('toast').hidden = true;
  const c = res.city, rush = game.mode === 'rush';
  map.locked = true; map.setPin(null); map.setHighlight(null);
  // The right country drawn round, and the one my pin went into if that was another.
  const right = db.countries[c.cc], into = res.skipped ? null : countryOf(lat, lon), wrong = into && into.id !== right.id;
  map.setOutlines([...(wrong ? [{ id: into.id, col: COL.pin }] : []), { id: right.id, col: COL.target }]);
  map.setMarks(marks || [{ lat, lon, tlat: c.lat, tlon: c.lon, label: c.name }]);
  if (game.mode === 'daily') { store.progress = { date: game.seed, guesses: game.results.map(r => [r.lat, r.lon, r.hint ? 1 : 0]) }; save(); }
  $('score').textContent = num(G.finalScore(game));
  $('guessBar').hidden = true; $('result').hidden = false; $('result').classList.toggle('quick', rush);
  $('rDist').textContent = res.skipped ? 'Out of time' : res.points === G.MAX_POINTS || (res.hint && res.points === G.MAX_POINTS / 2) ? 'Bullseye! ' + G.fmtDist(res.km, store.miles) : G.fmtDist(res.km, store.miles) + ' away';
  $('rPts').className = res.miss ? 'miss' : '';
  $('rPts').textContent = game.mode === 'survival' ? (res.miss ? 'Too far: a life lost' : 'Safe') : res.points + '%' + (res.weight > 1 ? ' ×' + res.weight : '') + (res.hint ? ' (hint)' : '');
  const country = db.countries[c.cc];
  $('rFact').textContent = G.cityLabel(c) + (c.cap ? ' is the capital of ' + country.name : ' is in ' + country.name) + (c.pop ? ', with about ' + G.fmtPop(c.pop) + ' people.' : '.')
    + (res.skipped ? '' : wrong && into.name ? ' Your pin was in ' + into.name + '.' : !into ? ' Your pin was in the sea.' : '');
  $('nextBtn').textContent = game.over ? (vs ? 'See who won' : 'See how you did') : 'Next city';
  if (game.mode === 'survival') $('meterText').textContent = '♥'.repeat(game.lives) + '♡'.repeat(G.LIVES - game.lives) + '  ·  the margin was ' + G.fmtDist(res.limitKm, store.miles);
  measure();
  if (rush) { stopClock(); autoNext = setTimeout(advance, 1100); }
  else map.fitPoints([[c.lat, c.lon], ...(marks || [{ lat, lon }]).map(m => [m.lat, m.lon])], 800);
}

function advance() {
  clearTimeout(autoNext);
  if (!game || !game.guessed) return;
  if (game.over) return end(true);
  G.next(game);
  if (game.mode !== 'rush') map.fit(G.regionBox(db, game.region), 600);
  else startClock();
  showRound();
}

// ---- the Rush clock ----
function startClock() {
  stopClock();
  let last = performance.now();
  timer = setInterval(() => {
    const now = performance.now(); clock -= now - last; last = now;
    if (clock <= 0) { clock = 0; stopClock(); G.finish(game); end(true); } else paintClock();
  }, 100);
}
function stopClock() { clearInterval(timer); timer = null; clearTimeout(autoNext); clearInterval(vsTimer); vsTimer = null; }
function paintClock() {
  $('meterFill').style.width = clock / (G.RUSH_SECONDS * 10) + '%';
  $('meterFill').classList.toggle('low', clock < 15000);
  $('meterText').textContent = Math.ceil(clock / 1000) + ' s';
}

// ---- the end of a game ----
function end(fresh) {
  stopClock();
  const g = game, score = G.finalScore(g), key = G.bestKey(g);
  let record = false;
  if (fresh && vs) { store.games++; save(); }
  else if (fresh) {
    store.games++;
    if (g.mode === 'daily') { store.daily[g.seed] = { total: g.total, pts: g.results.map(r => r.points), km: g.results.map(r => Math.round(r.km)) }; store.progress = null; }
    if (g.results.length && score > (store.best[key] || 0)) { record = g.mode !== 'daily' && store.best[key] != null; store.best[key] = score; }
    save();
  }
  $('oKind').textContent = G.gameTitle(db, g);
  $('oTitle').textContent = g.mode === 'survival' ? score + (score === 1 ? ' city found' : ' cities found') : g.rounds === Infinity ? num(g.total) + ' points' : G.percent(g) + '%';
  const s = G.streak(store.daily, today());
  $('oSub').textContent = record ? 'A new best for this game!' : g.mode === 'daily' ? (s > 1 ? s + ' days in a row. ' : '') + g.total + ' of ' + num(G.MAX_TOTAL) + ' points. A new five arrives at midnight.' : g.mode === 'rush' ? g.results.length + ' cities in ' + G.RUSH_SECONDS + ' seconds' : g.mode === 'survival' ? 'Out of lives after ' + g.results.length + ' cities' : g.total + ' of ' + num(G.MAX_TOTAL) + ' points. ' + verdict(G.percent(g));
  const rows = $('oRows'); rows.textContent = '';
  const shown = g.results.length > 8 ? g.results.slice().sort((a, b) => a.km - b.km).slice(0, 8) : g.results;
  if (shown !== g.results) rows.append(row('Your closest pins', '', '', ''));
  for (const r of shown) rows.append(row(G.grade(r.points) + ' ' + G.cityLabel(r.city), db.countries[r.city.cc].name, r.skipped ? 'no pin' : G.fmtDist(r.km, store.miles), g.mode === 'survival' ? (r.miss ? '✗' : '✓') : r.points + '%' + (r.weight > 1 ? ' ×' + r.weight : '')));
  $('oChallenge').hidden = g.mode === 'daily' || !!vs;
  $('oAgain').hidden = !!vs && !vs.host;
  $('oAgain').textContent = vs ? 'Play again' : g.mode === 'daily' ? 'Play Free roam' : 'New game';
  if (vs) vsEnd(rows);
  show('over');
  map.locked = true; map.setPin(null); map.setHighlight(null);
  const marks = g.results.slice(-12);
  map.setMarks(marks.map(r => ({ only: r.skipped, lat: r.skipped ? r.city.lat : r.lat, lon: r.skipped ? r.city.lon : r.lon, tlat: r.city.lat, tlon: r.city.lon, label: marks.length <= 6 ? r.city.name : '' })));
  measure();
  if (marks.length) map.fitPoints(marks.flatMap(r => r.skipped ? [[r.city.lat, r.city.lon]] : [[r.lat, r.lon], [r.city.lat, r.city.lon]]), 900);
}
const verdict = t => t >= 96 ? 'You could draw the map yourself.' : t >= 80 ? 'A seasoned navigator.' : t >= 60 ? 'You know your way around.' : t >= 36 ? 'A few wrong turns.' : 'Lost, but in interesting places.';
function row(name, sub, far, pts, button) {
  const d = el('div'), who = el('div', 'who');
  who.append(el('b', '', name)); if (sub) who.append(el('span', '', sub));
  d.append(who); if (far) d.append(el('span', 'far', far)); if (pts !== '') d.append(el('span', 'num', pts)); if (button) d.append(button);
  return d;
}

async function share(text, url) {
  const full = text + (url ? '\n' + url : '');
  try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text: full }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(full); toast('Copied. Paste it anywhere.'); } catch { prompt('Copy this:', full); }
}
const pageUrl = () => location.origin + location.pathname;

// ---- scores and past days ----
function showDays() {
  const t = today(), days = Object.values(store.daily), list = $('dList'); list.textContent = '';
  const stats = $('dStats'); stats.textContent = '';
  const stat = (n, label) => { const d = el('div'); d.append(el('b', '', n), el('span', '', label)); stats.append(d); };
  stat(G.streak(store.daily, t), 'day streak'); stat(days.length, 'dailies played');
  stat(days.length ? pctOf(days.reduce((a, d) => a + d.total, 0) / days.length) : '–', 'daily average'); stat(store.games, 'games in all');
  for (let i = 0; i < 8; i++) {
    const date = G.addDays(t, -i), done = store.daily[date], n = G.dayNumber(date);
    const label = (i === 0 ? 'Today' : i === 1 ? 'Yesterday' : new Date(date + 'T12:00').toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'short' }));
    let b = null;
    if (!done) { b = el('button', '', store.progress && store.progress.date === date ? 'Carry on' : 'Play'); b.onclick = () => startDaily(date); }
    else if (i === 0) { b = el('button', '', 'Share'); b.onclick = () => share('Whereabouts · Daily #' + n + '\n' + pctOf(done.total) + ' · ' + done.total + ' / ' + num(G.MAX_TOTAL) + '\n' + done.pts.map(G.grade).join(''), pageUrl()); }
    list.append(row(label, n > 0 ? 'Daily #' + n : '', done ? done.pts.map(G.grade).join('') : '', done ? pctOf(done.total) : '', b));
  }
  const best = $('dBest'); best.textContent = '';
  const keys = Object.keys(store.best).filter(k => k !== 'daily').sort((a, b) => store.best[b] - store.best[a]);
  $('dBestHead').hidden = !keys.length;
  for (const k of keys.slice(0, 12)) {
    const [mode, region, tier] = k.split('.');
    if (!G.MODES[mode] || !G.validRegion(db, region) || !G.TIERS[tier]) continue;
    best.append(row(G.MODES[mode].name + (mode === 'classic' || mode === 'rush' ? ' · ' + G.TIERS[tier].name : ''), G.regionName(db, region), '', (mode === 'survival' ? store.best[k] + ' found' : mode === 'rush' ? num(store.best[k]) : pctOf(store.best[k]))));
  }
  show('days');
}

// ---- buttons ----
function wire() {
  map.onTap = placePin;
  $('lock').onclick = lockIn;
  $('nextBtn').onclick = () => vs ? vsSend({ t: 'next', round: game.round }) : advance();
  $('hint').onclick = () => {
    if (!game || game.guessed || !G.useHint(game)) return;
    const country = db.countries[game.current.cc];
    map.setHighlight(country.id); $('hint').disabled = true; $('hint').textContent = 'Half score';
    // The globe turns to face the country, from far enough off not to give the city away.
    if (country.count >= 5 && game.region === 'world') { const box = G.regionBox(db, game.current.cc); map.fitPoints([[box.s, box.w], [box.n, box.e], [box.s, box.e], [box.n, box.w]], 700, 2.2); }
    toast(country.name + ' is lit up. Half the score this round.');
  };
  $('quit').onclick = () => {
    if (game && !game.over && (vs || (game.results.length && game.mode !== 'daily')) && !confirm('Leave this game?')) return;
    vsLeave(); stopClock(); game = null; map.setMarks([]); map.setPin(null); map.setHighlight(null); map.fit(G.regionBox(db, 'world'), 500); show('menu');
  };
  $('zIn').onclick = () => map.zoomBy(2); $('zOut').onclick = () => map.zoomBy(0.5);
  // Country borders: off unless switched on, and remembered.
  const borders = () => { map.setBorders(store.borders); $('zBorders').setAttribute('aria-pressed', store.borders ? 'true' : 'false'); };
  $('zBorders').onclick = () => { store.borders = !store.borders; save(); borders(); toast(store.borders ? 'Country borders on' : 'Country borders off'); };
  borders();
  $('mDaily').onclick = () => startDaily(today());
  $('mSolo').onclick = () => start(fresh(soloOpts()));
  wireVs();
  $('mClassic').onclick = () => setupFor('classic'); $('mCapitals').onclick = () => setupFor('capitals');
  $('mSurvival').onclick = () => setupFor('survival'); $('mRush').onclick = () => setupFor('rush');
  $('mDays').onclick = showDays; $('dClose').onclick = () => show('menu');
  $('mHelp').onclick = () => show('help'); $('hClose').onclick = () => show('menu');
  $('sBack').onclick = () => show('menu');
  $('mUnits').onclick = () => { store.miles = !store.miles; save(); refreshMenu(); };
  $('oShare').onclick = () => vs ? share(vsShare(), pageUrl()) : share(G.shareText(db, game, store.miles), game.mode === 'daily' ? pageUrl() : pageUrl() + '#' + G.challengeCode(game));
  $('oChallenge').onclick = () => share('Can you beat ' + (game.mode === 'survival' ? G.finalScore(game) + ' cities' : game.rounds === Infinity ? num(game.total) + ' points' : G.percent(game) + '%') + ' at Whereabouts? Same cities:', pageUrl() + '#' + G.challengeCode(game));
  $('oAgain').onclick = () => vs ? vsLobby() : game.mode === 'daily' ? setupFor('classic') : start(fresh({ mode: game.mode, region: game.region, tier: game.tier }));
  $('oMenu').onclick = () => { vsLeave(); game = null; map.setMarks([]); map.fit(G.regionBox(db, 'world'), 500); show('menu'); };
  addEventListener('resize', () => { map.resize(); measure(); });
  addEventListener('keydown', e => {
    if ($('hud').hidden || e.target.tagName === 'SELECT') return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (game.guessed) $('nextBtn').click(); else lockIn(); }
    else if ((e.key === 'h' || e.key === 'H') && !$('hint').hidden) $('hint').click();
    else if (e.key === '+' || e.key === '=') map.zoomBy(2);
    else if (e.key === '-') map.zoomBy(0.5);
  });
  addEventListener('hashchange', challenge);
  // Coming back to a tab left open overnight: the menu shows the new day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('menu').hidden) refreshMenu(); });
}
function challenge() {
  const c = G.parseChallenge(db, location.hash);
  if (!c || vs) return false;
  history.replaceState(null, '', location.pathname + location.search);
  start(c); toast('A challenge: the same cities your friend had.', 3200);
  return true;
}

// ---- against a friend ----
// One player hosts the room; the others join with its code. Every phone deals the same cities from the same
// seed and scores them itself, so all that travels is who is in the room and where each pin went. The host
// collects the pins and tells everybody to show the answer once every pin is in.
//   vs = { host, code, me, players: [{ name, gone }], opts, totals, pins (this round's, once shown), locked: Set, mine }
//   and on the host: room, conns (player number -> connection), guesses (this round's), playing, revealed
const COLORS = ['#ff5e3a', '#7a5cff', '#e09a00', '#e0409a'];
const SECS = [0, 20, 30, 60], GRACE = 3000; // the clock choices, and how long the host waits past zero for late pins
const myName = () => (store.name || '').trim().slice(0, 12) || 'Player';
const cleanName = n => String(n == null ? '' : n).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) || 'Player';
const active = () => vs.players.map((p, i) => i).filter(i => !vs.players[i].gone);
const vsOptsOk = o => o && (o.mode === 'classic' || o.mode === 'capitals') && typeof o.region === 'string' && G.validRegion(db, o.region) && !!G.TIERS[o.tier]
  && (o.mode === 'capitals') === (o.tier === 'capitals') && !(o.mode === 'capitals' && G.isCountry(o.region)) && /^[a-z0-9]{1,12}$/.test(String(o.seed == null ? 'x' : o.seed)) && SECS.includes(o.secs);

function wireVs() {
  const msg = t => { $('mMsg').textContent = t; };
  $('name').onchange = () => { store.name = $('name').value.trim().slice(0, 12); save(); };
  $('code').oninput = () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z]/g, ''); };
  $('code').onkeydown = e => { if (e.key === 'Enter') $('mJoin').click(); };
  $('mHost').onclick = async () => {
    $('name').onchange(); msg('Opening a room…');
    for (let tries = 0; tries < 4; tries++) {
      const code = makeCode();
      try {
        const room = await hostRoom(code);
        const p = store.setup.vs || {};
        vs = { host: true, code, room, conns: new Map(), me: 0, players: [{ name: myName() }], guesses: [], playing: false, revealed: false,
          opts: { mode: p.tier === 'capitals' ? 'capitals' : 'classic', region: p.region && G.validRegion(db, p.region) && !(p.tier === 'capitals' && G.isCountry(p.region)) ? p.region : 'world', tier: G.TIERS[p.tier] ? p.tier : 'known', secs: SECS.includes(p.secs) ? p.secs : 30 } };
        room.onconn = hostConn; msg(''); return vsLobby();
      } catch (e) { if (!e || e.type !== 'unavailable-id') return msg('Could not open a room. Are you online?'); }
    }
    msg('Could not open a room. Try again.');
  };
  $('mJoin').onclick = async () => {
    const code = $('code').value;
    if (code.length !== 4) return msg('Type the 4-letter code your friend sees.');
    $('name').onchange(); msg('Looking for room ' + code + '…');
    try {
      const conn = await joinRoom(code);
      vs = { host: false, code, conn, me: -1, players: [], opts: null };
      conn.ondata = m => { if (vs && vs.conn === conn && m && typeof m === 'object') vsHandle(m); };
      conn.onclose = () => { if (vs && vs.conn === conn) { vs = null; backToMenu(); toast('The host closed the room.', 3200); } };
      conn.send({ t: 'hello', name: myName() }); msg('');
    } catch (e) { msg(e && e.message && /Room|answer/.test(e.message) ? e.message + '.' : 'Could not join. Are you online?'); }
  };
  $('lBack').onclick = () => { vsLeave(); show('menu'); };
  $('lStart').onclick = () => {
    if (!vs || !vs.host || active().length < 2) return;
    store.setup.vs = { region: vs.opts.region, tier: vs.opts.tier, secs: vs.opts.secs }; save();
    vs.opts.seed = fresh(vs.opts).seed; vs.playing = true; vs.revealed = false; vs.guesses = [];
    vsDeliver({ t: 'start', opts: vs.opts, players: vs.players.map(p => ({ name: p.name, gone: !!p.gone })) });
    hostDeadline();
  };
  // The host's choice of where and which cities.
  const reg = $('lRegion'), tier = $('lTier');
  reg.append(new Option('The whole world', 'world'));
  const conts = el('optgroup'); conts.label = 'Continents'; db.continents.forEach((n, i) => conts.append(new Option(n, 'c' + i))); reg.append(conts);
  const cs = el('optgroup'); cs.label = 'Countries';
  Object.values(db.countries).filter(c => G.validRegion(db, c.cc)).sort((a, b) => a.name.localeCompare(b.name)).forEach(c => cs.append(new Option(c.flag + ' ' + c.name, c.cc)));
  reg.append(cs);
  for (const id of ['famous', 'known', 'deep', 'any', 'capitals']) tier.append(new Option(G.TIERS[id].name, id));
  const changed = () => {
    if (!vs || !vs.host) return;
    if (tier.value === 'capitals' && G.isCountry(reg.value)) reg.value = 'world';
    vs.opts = { mode: tier.value === 'capitals' ? 'capitals' : 'classic', region: reg.value, tier: tier.value, secs: +$('lTime').value };
    vsLobby();
  };
  reg.onchange = changed; tier.onchange = changed; $('lTime').onchange = changed;
  addEventListener('pagehide', () => { if (vs) vsLeave(); });
}
function backToMenu() { stopClock(); game = null; map.setMarks([]); map.setPin(null); map.setHighlight(null); map.fit(G.regionBox(db, 'world'), 500); show('menu'); }
function vsLeave() {
  if (!vs) return;
  const v = vs; vs = null;
  clearTimeout(v.dl); clearInterval(vsTimer); vsTimer = null;
  try { if (v.host) { for (const c of v.conns.values()) c.close(); v.room.close(); } else v.conn.close(); } catch { /* already gone */ }
}

// The host's side: who is in the room, and each round's pins.
function hostConn(conn) {
  let me = -1;
  const room = vs;
  conn.ondata = m => {
    if (vs !== room || !m || typeof m !== 'object') return;
    if (me < 0) {
      if (m.t !== 'hello') return;
      if (vs.playing) { conn.send({ t: 'no', why: 'They are in the middle of a game. Join when it ends.' }); return; }
      if (active().length >= 4) { conn.send({ t: 'no', why: 'That room is full.' }); return; }
      me = vs.players.length; vs.players.push({ name: cleanName(m.name) }); vs.conns.set(me, conn);
      return vsLobby();
    }
    hostMsg(me, m);
  };
  conn.onclose = () => {
    if (vs !== room || me < 0 || vs.players[me].gone) return;
    vs.players[me].gone = true; vs.conns.delete(me);
    if (vs.playing) { vsDeliver({ t: 'left', who: me }); hostCheck(); } else vsLobby();
  };
}
function hostMsg(i, m) {
  if (!vs.playing || !game || m.round !== game.round) return;
  if (m.t === 'guess' && !vs.revealed && !vs.guesses[i] && (m.pass === true || (Number.isFinite(m.lat) && Number.isFinite(m.lon) && Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180))) {
    vs.guesses[i] = m.pass === true ? { pass: true } : { lat: m.lat, lon: m.lon };
    vsDeliver({ t: 'locked', who: i }); hostCheck();
  } else if (m.t === 'next' && vs.revealed) {
    vs.revealed = false; vs.guesses = [];
    vsDeliver({ t: 'next', round: m.round });
    if (game && !game.over) hostDeadline(); else clearTimeout(vs.dl);
  }
}
function hostCheck() {
  if (vs.revealed || !active().every(i => vs.guesses[i])) return;
  vs.revealed = true; clearTimeout(vs.dl);
  vsDeliver({ t: 'reveal', round: game.round, guesses: vs.players.map((p, i) => vs.guesses[i] && !vs.guesses[i].pass ? vs.guesses[i] : null) });
}
// With a clock, every phone sends its pin (or none) at zero. The host waits a little longer, then shows the
// answer whatever has arrived, so a phone that has gone quiet cannot hold the round up.
function hostDeadline() {
  clearTimeout(vs.dl);
  if (!vs.opts.secs) return;
  const room = vs, round = game.round;
  vs.dl = setTimeout(() => {
    if (vs !== room || !vs.playing || vs.revealed || !game || game.round !== round) return;
    for (const i of active()) if (!vs.guesses[i]) vs.guesses[i] = { pass: true };
    hostCheck();
  }, vs.opts.secs * 1000 + GRACE);
}
function vsDeliver(m) { for (const [i, c] of vs.conns) c.send(m.t === 'lobby' ? { ...m, you: i } : m); vsHandle(m.t === 'lobby' ? { ...m, you: 0 } : m); }
const vsSend = m => { if (!vs) return; if (vs.host) hostMsg(0, m); else vs.conn.send(m); };
// Back to the room: the host calls this, and it tells everybody who is there and what will be played.
function vsLobby() {
  if (!vs.host) return;
  vs.playing = false; vs.revealed = false; vs.guesses = []; clearTimeout(vs.dl);
  vsDeliver({ t: 'lobby', code: vs.code, opts: vs.opts, players: vs.players.map(p => ({ name: p.name, gone: !!p.gone })) });
}

// Everybody's side.
function vsHandle(m) {
  if (m.t === 'no') { const why = String(m.why || 'Could not join.').slice(0, 80); vsLeave(); show('menu'); $('mMsg').textContent = why; return; }
  if (m.t === 'lobby' || m.t === 'start') {
    if (!Array.isArray(m.players) || m.players.length > 40) return;
    vs.players = m.players.map(p => ({ name: cleanName(p && p.name), gone: !!(p && p.gone) }));
  }
  if (m.t === 'lobby') {
    if (!Number.isInteger(m.you) || !vs.players[m.you]) return;
    vs.me = m.you; if (!vs.host) vs.opts = m.opts;
    stopClock(); game = null; map.setMarks([]); map.setPin(null);
    paintLobby(); if ($('lobby').hidden) { map.fit(G.regionBox(db, 'world'), 500); show('lobby'); }
  } else if (m.t === 'start') {
    if (!vsOptsOk(m.opts) || vs.me < 0) return;
    vs.opts = m.opts; vs.totals = vs.players.map(() => 0); vs.locked = new Set(); vs.mine = null; vs.history = [];
    start({ mode: m.opts.mode, region: m.opts.region, tier: m.opts.tier, seed: String(m.opts.seed) });
  } else if (!game || !vs.totals) return;
  else if (m.t === 'locked' && vs.players[m.who]) {
    vs.locked.add(m.who);
    if (m.who !== vs.me) toast(vs.players[m.who].name + ' has pinned');
    paintWaiting();
  } else if (m.t === 'left' && vs.players[m.who]) {
    vs.players[m.who].gone = true; toast(vs.players[m.who].name + ' left the game'); paintWaiting();
  } else if (m.t === 'reveal' && m.round === game.round && !game.guessed && Array.isArray(m.guesses)) vsReveal(m.guesses);
  else if (m.t === 'next' && m.round === game.round && game.guessed) { vs.locked = new Set(); vs.mine = null; advance(); }
}
function paintLobby() {
  $('lCode').textContent = vs.code;
  const n = active().length;
  $('lHint').textContent = vs.host ? (n < 2 ? 'Tell your friend this code. They type it on their own phone and tap Join.' : 'Everyone here? Up to four can play.') : 'Waiting for ' + vs.players[0].name + ' to start the game.';
  const list = $('lPlayers'); list.textContent = '';
  for (const i of active()) { const r = row(vs.players[i].name + (i === vs.me ? ' (you)' : ''), i === 0 ? 'Host' : '', '', ''); const d = el('span', 'dot'); d.style.background = COLORS[i % 4]; r.prepend(d); list.append(r); }
  $('lWhere').hidden = $('lHow').hidden = $('lClock').hidden = !vs.host;
  const o = vs.opts, ok = o && G.validRegion(db, String(o.region)) && G.TIERS[o.tier];
  if (vs.host) { $('lRegion').value = o.region; $('lTier').value = o.tier; $('lTime').value = o.secs; }
  const pace = ok && SECS.includes(o.secs) ? (o.secs ? ' · ' + o.secs + ' seconds a city' : ' · no clock') : '';
  $('lPick').textContent = ok ? 'Five cities · ' + G.regionName(db, o.region) + ' · ' + G.TIERS[o.tier].name + (vs.host ? ' · ' + num(G.pool(db, o.region, o.tier).length) + ' to draw from' : pace) : '';
  $('lStart').hidden = !vs.host; $('lStart').disabled = n < 2;
  $('lStart').textContent = n < 2 ? 'Waiting for a friend…' : 'Start';
}
function vsLock() {
  if (vs.mine || !map.pin) return;
  vs.mine = { lat: map.pin.lat, lon: map.pin.lon }; map.locked = true;
  paintWaiting();
  vsSend({ t: 'guess', round: game.round, lat: vs.mine.lat, lon: vs.mine.lon });
}
// The round's clock. At zero the pin on the map is locked in as it stands; with no pin, the round is passed.
function vsClock() {
  clearInterval(vsTimer);
  const total = vs.opts.secs * 1000, end = performance.now() + total, round = game.round;
  const paint = left => {
    $('meterFill').style.width = left / total * 100 + '%'; $('meterFill').classList.toggle('low', left < 6000);
    $('meterText').textContent = Math.ceil(left / 1000) + ' s';
  };
  paint(total);
  vsTimer = setInterval(() => {
    if (!vs || !game || game.round !== round || game.guessed) { clearInterval(vsTimer); vsTimer = null; return; }
    const left = end - performance.now();
    if (left > 0) return paint(left);
    clearInterval(vsTimer); vsTimer = null; paint(0); $('meterText').textContent = "Time's up";
    if (vs.mine) return;
    if (map.pin) return vsLock();
    vs.mine = { pass: true }; map.locked = true; paintWaiting();
    vsSend({ t: 'guess', round: game.round, pass: true });
  }, 100);
}
function paintWaiting() {
  if (!vs || !vs.mine || game.guessed) return;
  const wait = active().filter(i => !vs.locked.has(i) && i !== vs.me).map(i => vs.players[i].name);
  $('lock').disabled = true; $('lock').textContent = wait.length ? 'Waiting for ' + wait.join(', ') + '…' : 'All pins are in…';
}
// Every pin is in: score them all, show them all.
function vsReveal(guesses) {
  const mine = guesses[vs.me], c = game.current, pinned = mine && Number.isFinite(mine.lat) && Number.isFinite(mine.lon);
  const res = pinned ? G.guess(game, mine.lat, mine.lon) : G.skip(game), marks = [], round = [];
  map.setPin(null);
  vs.players.forEach((p, i) => {
    const g = guesses[i];
    if (p.gone && !g) return;
    if (!g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) { round.push({ i, km: null, pts: 0 }); return; }
    const km = i === vs.me ? res.km : kmBetween(g.lat, g.lon, c.lat, c.lon), pts = i === vs.me ? res.points : G.points(km, game.scaleKm);
    vs.totals[i] += pts * res.weight; round.push({ i, km, pts });
    marks.push({ lat: g.lat, lon: g.lon, tlat: c.lat, tlon: c.lon, col: COLORS[i % 4], who: i === vs.me ? 'You' : p.name, plain: true, mine: i === vs.me });
  });
  vs.history.push(round);
  // My pin is drawn over the others, and the answer over them all.
  marks.sort((a, b) => (a.mine ? 1 : 0) - (b.mine ? 1 : 0));
  marks.push({ only: true, lat: c.lat, lon: c.lon, tlat: c.lat, tlon: c.lon, label: c.name });
  showResult(res, marks);
  const rows = $('rRows'); rows.textContent = '';
  for (const r of round.sort((a, b) => b.pts - a.pts || (a.km == null) - (b.km == null) || a.km - b.km)) {
    const d = row((r.i === vs.me ? 'You' : vs.players[r.i].name), '', r.km == null ? 'no pin' : G.fmtDist(r.km, store.miles), r.pts + '%  ·  ' + num(vs.totals[r.i]));
    const dot = el('span', 'dot'); dot.style.background = COLORS[r.i % 4]; d.prepend(dot); rows.append(d);
  }
  $('score').textContent = num(vs.totals[vs.me]);
  measure(); map.fitPoints([[c.lat, c.lon], ...marks.map(k => [k.lat, k.lon])], 800);
}
function vsRanking() { return vs.players.map((p, i) => ({ i, name: i === vs.me ? 'You' : p.name, total: vs.totals[i], gone: p.gone })).filter(r => !r.gone || r.total > 0).sort((a, b) => b.total - a.total); }
function vsEnd(rows) {
  const rank = vsRanking(), top = rank[0], tie = rank.length > 1 && rank[1].total === top.total;
  $('oKind').textContent = 'Against ' + rank.filter(r => r.i !== vs.me).map(r => r.name).join(', ') + ' · ' + G.gameTitle(db, game).replace(/^Free roam · /, '');
  $('oTitle').textContent = tie ? 'A tie!' : top.i === vs.me ? 'You win!' : top.name + ' wins';
  $('oSub').textContent = vs.host ? 'Play again takes everyone back to the room.' : 'Waiting for ' + vs.players[0].name + ' to start another.';
  const mine = [...rows.children]; rows.textContent = '';
  for (const r of rank) { const d = row(r.name, '', pctOf(r.total), num(r.total)); const dot = el('span', 'dot'); dot.style.background = COLORS[r.i % 4]; d.prepend(dot); rows.append(d); }
  rows.append(...mine);
}
function vsShare() {
  const rank = vsRanking();
  return 'Whereabouts · ' + G.gameTitle(db, game).replace(/^Free roam · /, '') + '\n' + rank.map((r, n) => (n === 0 && (rank.length < 2 || rank[1].total < r.total) ? '🏆 ' : '') + (r.i === vs.me ? myName() : r.name) + ' ' + pctOf(r.total)).join('\n');
}

// ---- start up ----
async function boot() {
  try {
    const get = async (f, json) => { const r = await fetch('data/' + f + V); if (!r.ok) throw new Error(f + ' ' + r.status); return json ? r.json() : r.text(); };
    const [cities, info, world] = await Promise.all([get('cities.txt'), get('countries.json', true), get('world.json', true)]);
    db = G.parseData(cities, info);
    const levels = [1, 2, 4, 8].map(step => decodeWorld(world, step));
    shapes = levels[0]; for (const c of Object.values(db.countries)) byId[c.id] = c;
    map = new MapView($('map'), levels, { small: 'data/land-s.jpg' + V, west: 'data/land-w.jpg' + V, east: 'data/land-e.jpg' + V, sea: 'data/sea.jpg' + V });
    map.resize(); map.fit(G.regionBox(db, 'world'), 0);
    wire();
    if (!challenge()) show('menu');
    if (/[?&]debug/.test(location.search)) window.wb = { G, db, map, store, get game() { return game; } };
  } catch (e) {
    $('loadMsg').textContent = 'The map would not load. Check your connection and reload. (' + e.message + ')';
  }
}
boot();
