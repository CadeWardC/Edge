// Whereabouts: the screens, the buttons and what is remembered between visits. The rules are in game.js.
import * as G from './game.js';
import { decodeWorld } from './geo.js';
import { MapView } from './map.js';

const V = new URL(import.meta.url).search; // ?v=release, so the data comes from the same release as this script
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const num = n => n.toLocaleString('en');

// ---- what is remembered ----
const KEY = 'whereabouts.v1';
const store = Object.assign({ miles: false, borders: true, daily: {}, progress: null, best: {}, games: 0, setup: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private browsing: play on without saving */ } };

let db, map, game = null, timer = null, clock = 0, autoNext = 0, setupMode = 'classic';
const today = () => G.dateStr(new Date());

// ---- screens ----
const SCREENS = ['loading', 'menu', 'setup', 'days', 'help', 'over'];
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
  $('mDailySub').textContent = done ? 'Played: ' + num(done.total) + ' points. Back tomorrow!' : going ? 'Carry on: city ' + (going + 1) + ' of ' + G.ROUNDS : 'Daily #' + G.dayNumber(t) + ' · the same five cities for everyone';
  const s = G.streak(store.daily, t);
  $('mStreak').textContent = s > 1 ? s + ' days in a row' : s === 1 && !done ? 'Play today to keep your streak going' : '';
  $('mUnits').textContent = store.miles ? 'Miles' : 'Kilometres';
  $('mBorders').textContent = store.borders ? 'Borders on' : 'Borders off';
  $('mVer').textContent = num(db.cities.length) + ' cities in ' + Object.values(db.countries).filter(c => c.count).length + ' countries and territories';
}

// ---- starting a game ----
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
  $('sStart').onclick = () => { store.setup[mode] = { region: sel.value, tier }; save(); start({ mode, region: sel.value, tier, seed: G.randomSeed() }); };
  show('setup');
}

function start(opts, replay = []) {
  stopClock();
  game = G.createGame(db, opts);
  map.borders = store.borders; map.locked = false; map.setMarks([]); map.setPin(null); map.setHighlight(null);
  show(null);
  $('scoreLbl').textContent = game.mode === 'survival' ? 'found' : 'points';
  measure();
  map.fit(G.regionBox(db, game.region), 600);
  // A daily game left half way is played back to where it stopped.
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

function showRound() {
  const c = game.current, country = db.countries[c.cc];
  $('askRound').textContent = game.rounds === Infinity ? (game.mode === 'rush' ? 'Rush · city ' : 'City ') + (game.round + 1) : 'City ' + (game.round + 1) + ' of ' + game.rounds;
  $('askCity').textContent = G.cityLabel(c);
  $('askWhere').textContent = (country.flag ? country.flag + ' ' : '') + country.name;
  $('score').textContent = num(G.finalScore(game));
  $('guessBar').hidden = false; $('result').hidden = true;
  $('hint').hidden = !game.canHint; $('hint').disabled = false; $('hint').textContent = 'Hint';
  $('lock').hidden = game.mode === 'rush';
  $('lock').disabled = true; $('lock').textContent = 'Tap the map to drop your pin';
  $('meter').hidden = game.mode !== 'survival' && game.mode !== 'rush';
  if (game.mode === 'survival') { $('meterFill').style.width = '0'; $('meterText').textContent = '♥'.repeat(game.lives) + '♡'.repeat(G.LIVES - game.lives) + '  ·  land within ' + G.fmtDist(game.limitKm, store.miles); }
  if (game.mode === 'rush') paintClock();
  map.locked = false; map.setPin(null); map.setMarks([]); map.setHighlight(null);
  measure();
}

function placePin(lat, lon) {
  if (!game || game.over || game.guessed || $('hud').hidden) return;
  map.setPin({ lat, lon });
  if (game.mode === 'rush') return lockIn();
  $('lock').disabled = false; $('lock').textContent = 'Lock it in';
}

function lockIn() {
  if (!game || game.guessed || !map.pin) return;
  const { lat, lon } = map.pin, res = G.guess(game, lat, lon);
  if (!res) return;
  const c = res.city, rush = game.mode === 'rush';
  map.locked = true; map.setPin(null); map.setHighlight(null);
  map.setMarks([{ lat, lon, tlat: c.lat, tlon: c.lon, label: c.name }]);
  if (game.mode === 'daily') { store.progress = { date: game.seed, guesses: game.results.map(r => [r.lat, r.lon, r.hint ? 1 : 0]) }; save(); }
  $('score').textContent = num(G.finalScore(game));
  $('guessBar').hidden = true; $('result').hidden = false; $('result').classList.toggle('quick', rush);
  $('rDist').textContent = res.points === G.MAX_POINTS || (res.hint && res.points === G.MAX_POINTS / 2) ? 'Bullseye! ' + G.fmtDist(res.km, store.miles) : G.fmtDist(res.km, store.miles) + ' away';
  $('rPts').className = res.miss ? 'miss' : '';
  $('rPts').textContent = game.mode === 'survival' ? (res.miss ? 'Too far: a life lost' : 'Safe') : '+' + num(res.points) + (res.hint ? ' (hint)' : '');
  const country = db.countries[c.cc];
  $('rFact').textContent = G.cityLabel(c) + (c.cap ? ' is the capital of ' + country.name : ' is in ' + country.name) + (c.pop ? ', with about ' + G.fmtPop(c.pop) + ' people.' : '.');
  $('nextBtn').textContent = game.over ? 'See how you did' : 'Next city';
  if (game.mode === 'survival') $('meterText').textContent = '♥'.repeat(game.lives) + '♡'.repeat(G.LIVES - game.lives) + '  ·  the margin was ' + G.fmtDist(res.limitKm, store.miles);
  measure();
  if (rush) { stopClock(); autoNext = setTimeout(advance, 1100); }
  else map.fitPoints([[lat, lon], [c.lat, c.lon]], 800);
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
function stopClock() { clearInterval(timer); timer = null; clearTimeout(autoNext); }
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
  if (fresh) {
    store.games++;
    if (g.mode === 'daily') { store.daily[g.seed] = { total: g.total, pts: g.results.map(r => r.points), km: g.results.map(r => Math.round(r.km)) }; store.progress = null; }
    if (g.results.length && score > (store.best[key] || 0)) { record = g.mode !== 'daily' && store.best[key] != null; store.best[key] = score; }
    save();
  }
  $('oKind').textContent = G.gameTitle(db, g);
  $('oTitle').textContent = g.mode === 'survival' ? score + (score === 1 ? ' city found' : ' cities found') : num(g.total) + (g.rounds === Infinity ? ' points' : ' / ' + num(G.ROUNDS * G.MAX_POINTS));
  const s = G.streak(store.daily, today());
  $('oSub').textContent = record ? 'A new best for this game!' : g.mode === 'daily' ? (s > 1 ? s + ' days in a row. ' : '') + 'A new five arrives at midnight.' : g.mode === 'rush' ? g.results.length + ' cities in ' + G.RUSH_SECONDS + ' seconds' : g.mode === 'survival' ? 'Out of lives after ' + g.results.length + ' cities' : verdict(g.total);
  const rows = $('oRows'); rows.textContent = '';
  const shown = g.results.length > 8 ? g.results.slice().sort((a, b) => a.km - b.km).slice(0, 8) : g.results;
  if (shown !== g.results) rows.append(row('Your closest pins', '', '', ''));
  for (const r of shown) rows.append(row(G.grade(r.points) + ' ' + G.cityLabel(r.city), db.countries[r.city.cc].name, G.fmtDist(r.km, store.miles), g.mode === 'survival' ? (r.miss ? '✗' : '✓') : num(r.points)));
  $('oChallenge').hidden = g.mode === 'daily';
  $('oAgain').textContent = g.mode === 'daily' ? 'Play Free roam' : 'Play again';
  show('over');
  map.locked = true; map.setPin(null); map.setHighlight(null);
  const marks = g.results.slice(-12);
  map.setMarks(marks.map(r => ({ lat: r.lat, lon: r.lon, tlat: r.city.lat, tlon: r.city.lon, label: marks.length <= 6 ? r.city.name : '' })));
  measure();
  if (marks.length) map.fitPoints(marks.flatMap(r => [[r.lat, r.lon], [r.city.lat, r.city.lon]]), 900);
}
const verdict = t => t >= 4800 ? 'You could draw the map yourself.' : t >= 4000 ? 'A seasoned navigator.' : t >= 3000 ? 'You know your way around.' : t >= 1800 ? 'A few wrong turns.' : 'Lost, but in interesting places.';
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
  stat(days.length ? num(Math.round(days.reduce((a, d) => a + d.total, 0) / days.length)) : '–', 'daily average'); stat(store.games, 'games in all');
  for (let i = 0; i < 8; i++) {
    const date = G.addDays(t, -i), done = store.daily[date], n = G.dayNumber(date);
    const label = (i === 0 ? 'Today' : i === 1 ? 'Yesterday' : new Date(date + 'T12:00').toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'short' }));
    let b = null;
    if (!done) { b = el('button', '', store.progress && store.progress.date === date ? 'Carry on' : 'Play'); b.onclick = () => startDaily(date); }
    else if (i === 0) { b = el('button', '', 'Share'); b.onclick = () => share('Whereabouts · Daily #' + n + '\n' + num(done.total) + ' / ' + num(G.ROUNDS * G.MAX_POINTS) + '\n' + done.pts.map(G.grade).join(''), pageUrl()); }
    list.append(row(label, n > 0 ? 'Daily #' + n : '', done ? done.pts.map(G.grade).join('') : '', done ? num(done.total) : '', b));
  }
  const best = $('dBest'); best.textContent = '';
  const keys = Object.keys(store.best).filter(k => k !== 'daily').sort((a, b) => store.best[b] - store.best[a]);
  $('dBestHead').hidden = !keys.length;
  for (const k of keys.slice(0, 12)) {
    const [mode, region, tier] = k.split('.');
    if (!G.MODES[mode] || !G.validRegion(db, region) || !G.TIERS[tier]) continue;
    best.append(row(G.MODES[mode].name + (mode === 'classic' || mode === 'rush' ? ' · ' + G.TIERS[tier].name : ''), G.regionName(db, region), '', num(store.best[k]) + (mode === 'survival' ? ' found' : '')));
  }
  show('days');
}

// ---- buttons ----
function wire() {
  map.onTap = placePin;
  $('lock').onclick = lockIn;
  $('nextBtn').onclick = advance;
  $('hint').onclick = () => {
    if (!game || game.guessed || !G.useHint(game)) return;
    const country = db.countries[game.current.cc];
    map.setHighlight(country.id); $('hint').disabled = true; $('hint').textContent = 'Half points';
    const box = G.regionBox(db, game.current.cc);
    if (country.count >= 5 && game.region === 'world') map.fitPoints([[box.s, box.w], [box.n, box.e], [game.current.lat > 0 ? Math.max(-58, box.s - 30) : Math.min(84, box.n + 30), (box.w + box.e) / 2]], 700);
    toast(country.name + ' is lit up. Half points this round.');
  };
  $('quit').onclick = () => {
    if (game && !game.over && game.results.length && game.mode !== 'daily' && !confirm('Leave this game?')) return;
    stopClock(); game = null; map.setMarks([]); map.setPin(null); map.setHighlight(null); map.fit(G.regionBox(db, 'world'), 500); show('menu');
  };
  $('zIn').onclick = () => map.zoomBy(2); $('zOut').onclick = () => map.zoomBy(0.5);
  $('mDaily').onclick = () => startDaily(today());
  $('mClassic').onclick = () => setupFor('classic'); $('mCapitals').onclick = () => setupFor('capitals');
  $('mSurvival').onclick = () => setupFor('survival'); $('mRush').onclick = () => setupFor('rush');
  $('mDays').onclick = showDays; $('dClose').onclick = () => show('menu');
  $('mHelp').onclick = () => show('help'); $('hClose').onclick = () => show('menu');
  $('sBack').onclick = () => show('menu');
  $('mUnits').onclick = () => { store.miles = !store.miles; save(); refreshMenu(); };
  $('mBorders').onclick = () => { store.borders = !store.borders; save(); map.borders = store.borders; map.dirty = true; refreshMenu(); };
  $('oShare').onclick = () => share(G.shareText(db, game, store.miles), game.mode === 'daily' ? pageUrl() : pageUrl() + '#' + G.challengeCode(game));
  $('oChallenge').onclick = () => share('Can you beat ' + (game.mode === 'survival' ? G.finalScore(game) + ' cities' : num(game.total) + ' points') + ' at Whereabouts? Same cities:', pageUrl() + '#' + G.challengeCode(game));
  $('oAgain').onclick = () => game.mode === 'daily' ? setupFor('classic') : start({ mode: game.mode, region: game.region, tier: game.tier, seed: G.randomSeed() });
  $('oMenu').onclick = () => { game = null; map.setMarks([]); map.fit(G.regionBox(db, 'world'), 500); show('menu'); };
  addEventListener('resize', () => { map.resize(); measure(); });
  addEventListener('keydown', e => {
    if ($('hud').hidden || e.target.tagName === 'SELECT') return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (game.guessed) advance(); else lockIn(); }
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
  if (!c) return false;
  history.replaceState(null, '', location.pathname + location.search);
  start(c); toast('A challenge: the same cities your friend had.', 3200);
  return true;
}

// ---- start up ----
async function boot() {
  try {
    const get = async (f, json) => { const r = await fetch('data/' + f + V); if (!r.ok) throw new Error(f + ' ' + r.status); return json ? r.json() : r.text(); };
    const [cities, info, world] = await Promise.all([get('cities.txt'), get('countries.json', true), get('world.json', true)]);
    db = G.parseData(cities, info);
    map = new MapView($('map'), decodeWorld(world));
    map.borders = store.borders; map.resize(); map.fit(G.regionBox(db, 'world'), 0);
    wire();
    if (!challenge()) show('menu');
    if (/[?&]debug/.test(location.search)) window.wb = { G, db, map, store, get game() { return game; } };
  } catch (e) {
    $('loadMsg').textContent = 'The map would not load. Check your connection and reload. (' + e.message + ')';
  }
}
boot();
