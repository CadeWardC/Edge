// Full Lock: the screen. sim.js moves the cars and draw.js draws them; this file is the wheel, the pedals and
// the gearbox, the menus, a race or a parking job from start to finish, and rooms for playing with friends.
import * as S from './sim.js';
import { top, inside, PAINT } from './draw.js';
import { hostRoom, joinRoom, makeCode } from './net.js';

const $ = id => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d');
const STEP = 1 / 120, FULL = 2.5 * Math.PI; // the wheel turns a turn and a quarter each way from straight
const PARK_LIMIT = 90, RACE_GRACE = 30, ROUNDS = 5;

// ---- what is kept on the phone ----
const KEY = 'fulllock.v1';
const store = Object.assign({ sound: true, seat: false, name: '', park: {}, race: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private window */ } };

let audio = null;
function beep(freq, len = .1, vol = .12, type = 'triangle') {
  if (!store.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
    o.type = type; o.frequency.value = freq; v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(v).connect(audio.destination); o.start(t); o.stop(t + len);
  } catch { /* no sound here */ }
}

// ---- the screen: the view above, the controls below (or over it, on a phone held sideways) ----
let W = 0, H = 0, DPR = 1, view = { x: 0, y: 0, w: 1, h: 1 };
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const low = H <= 520, ch = low ? Math.round(H * .5) : Math.round(Math.max(190, Math.min(250, H * .32)));
  document.documentElement.style.setProperty('--ch', ch + 'px');
  view = { x: 0, y: 0, w: W, h: low ? H : H - ch };
}
addEventListener('resize', resize);

// ---- the controls ----
const inp = { wheel: 0, gas: 0, brake: 0, gear: 1 };
let turn = 0, gripped = null, lastAng = 0, gasDown = false, brakeDown = false, keySteer = false;
const keys = new Set();
const wheelEl = $('wheel');
const angleAt = e => { const r = wheelEl.getBoundingClientRect(); return [Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2), Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / (r.width / 2)]; };
wheelEl.addEventListener('pointerdown', e => { if (gripped !== null) return; gripped = e.pointerId; wheelEl.setPointerCapture(gripped); lastAng = angleAt(e)[0]; keySteer = false; });
wheelEl.addEventListener('pointermove', e => {
  if (e.pointerId !== gripped) return;
  const [a, r] = angleAt(e);
  if (r > .22) turn = S.clamp(turn + S.angDiff(a, lastAng), -FULL, FULL); // too near the hub to tell which way it is going
  lastAng = a;
});
const letGo = e => { if (e.pointerId === gripped) gripped = null; };
wheelEl.addEventListener('pointerup', letGo); wheelEl.addEventListener('pointercancel', letGo);
function pedal(el, set) {
  let id = null;
  el.addEventListener('pointerdown', e => { id = e.pointerId; el.setPointerCapture(id); set(true); el.classList.add('on'); });
  const up = e => { if (e.pointerId === id) { id = null; set(false); el.classList.remove('on'); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
pedal($('gas'), v => gasDown = v); pedal($('brake'), v => brakeDown = v);
function shift(to) {
  if (to === inp.gear) return;
  if (G && Math.abs(G.cars[G.me].v) > 1.2) { $('gear').classList.remove('no'); void $('gear').offsetWidth; $('gear').classList.add('no'); beep(160, .12, .1, 'square'); return; } // stop first
  inp.gear = to; beep(to > 0 ? 500 : 360, .06);
  for (const b of $('gear').children) b.classList.toggle('on', +b.dataset.g === to);
}
$('gear').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b) shift(+b.dataset.g); });
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.key);
  if (e.key === ' ') { shift(-inp.gear); e.preventDefault(); }
  if (e.key === 'v' || e.key === 'V') swapView();
  if (e.key.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.key));
addEventListener('blur', () => keys.clear());
// Read the controls. Left to itself the wheel straightens, quicker the faster the car is going, as a real one does.
function controls(dt, speed) {
  const left = keys.has('ArrowLeft'), right = keys.has('ArrowRight');
  if (left || right) { keySteer = true; turn = S.clamp(turn + (right ? 1 : -1) * 5.5 * dt, -FULL, FULL); }
  else if (gripped === null) { const back = (keySteer ? 9 : Math.min(9, Math.abs(speed) * 1.1)) * dt; turn = Math.abs(turn) <= back ? 0 : turn - Math.sign(turn) * back; }
  inp.wheel = turn / FULL;
  const gas = gasDown || keys.has('ArrowUp'), brake = brakeDown || keys.has('ArrowDown');
  inp.gas = S.clamp(inp.gas + (gas ? 5 : -8) * dt, 0, 1); // a foot goes down quickly, not at once
  inp.brake = S.clamp(inp.brake + (brake ? 7 : -10) * dt, 0, 1);
  $('gas').classList.toggle('on', gas); $('brake').classList.toggle('on', brake);
}
function resetControls() { turn = 0; inp.gas = inp.brake = 0; inp.gear = 1; gasDown = brakeDown = false; for (const b of $('gear').children) b.classList.toggle('on', b.dataset.g === '1'); }
function swapView() { store.seat = !store.seat; save(); paintView(); }
function paintView() { $('hView').textContent = store.seat ? 'From above' : 'Driver’s seat'; $('mView').textContent = 'View: ' + (store.seat ? 'driver’s seat' : 'from above'); }
$('hView').onclick = $('mView').onclick = swapView;

// ---- a game ----
// G is the game on screen: { mode: 'race' | 'park', state: 'count' | 'go' | 'done', cars, me, t, ... }
let G = null, room = null;
const SCREENS = ['menu', 'race', 'park', 'friends', 'lobby', 'result', 'help'];
function show(name) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  const playing = !!G && (name === null || name === 'result');
  for (const id of ['hud', 'ctrl']) $(id).hidden = !playing;
  if (!playing) { $('hint').hidden = $('banner').hidden = true; }
  if (name === 'menu') { $('mSound').textContent = store.sound ? 'Sound on' : 'Sound off'; paintView(); }
}
const clock = t => Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60).toFixed(1);
function banner(text, small) { const b = $('banner'); b.hidden = !text; b.textContent = text || ''; b.classList.toggle('small', !!small); }
function hint(text, warn) { const h = $('hint'); h.hidden = !text; h.textContent = text || ''; h.classList.toggle('warn', !!warn); }

// A race: `names` are the drivers in grid order, `me` which of them is this phone; `bots` drive the rest here.
function startRace(trackNo, names, me, bots) {
  const track = S.track(trackNo);
  G = { mode: 'race', trackNo, track, state: 'count', count: 3.6, t: 0, me,
    cars: names.map((name, k) => Object.assign(S.gridCar(track, k), { name, colour: PAINT[k % PAINT.length], me: k === me, bot: bots && k !== me ? [.8, .86, .91][k % 3] : 0, ghost: k !== me })) };
  resetControls(); hint(''); resize(); show(null);
}
function raceTick(dt) {
  const t = G.track;
  if (G.state === 'count') {
    const was = Math.ceil(G.count); G.count -= dt;
    const now = Math.ceil(G.count);
    if (now !== was) beep(now > 0 ? 440 : 880, now > 0 ? .12 : .4);
    banner(G.count > 0 ? String(Math.min(3, now)) : 'GO');
    if (G.count <= 0) G.state = 'go';
    return;
  }
  if (G.t < 1 === (G.t + dt >= 1)) banner('');
  G.t += dt;
  for (const c of G.cars) {
    if (c.done || (!c.me && !c.bot)) continue; // other people's cars are moved by what their phones send
    S.raceStep(t, c, c.me ? inp : S.botDrive(t, c, c.bot), dt);
    if (c.lap >= S.LAPS) { c.done = G.t; if (c.me) raceDone(); }
  }
}
function raceDone() {
  G.state = 'done'; beep(660, .15); beep(990, .4);
  const mine = G.cars[G.me].done;
  if (room) { banner('Finished', true); return report(mine); }
  const order = G.cars.slice().sort((a, b) => (a.done || 1e9) - (b.done || 1e9) || S.progress(G.track, b) - S.progress(G.track, a));
  const best = store.race[G.trackNo], record = !best || mine < best;
  if (record) { store.race[G.trackNo] = mine; save(); }
  const place = order.findIndex(c => c.me) + 1;
  results({ kind: G.track.name, big: ['1st', '2nd', '3rd', '4th'][place - 1], sub: clock(mine),
    rows: order.map(c => ({ colour: c.colour, name: c.name, right: c.done ? clock(c.done) : 'still out' })),
    note: record ? 'Your best time here.' : 'Your best: ' + clock(best),
    a: ['Race again', () => soloRace(G.trackNo)], b: ['Another track', () => { G = null; openRace(); }] });
}
const soloRace = n => startRace(n, ['Vera', 'Otto', 'Mika', 'You'], 3, true);

// A parking job.
function startPark(id, names, me) {
  const lot = S.scenario(id);
  G = { mode: 'park', lot, state: 'go', t: 0, me, touches: 0, sore: 0, still: 0, moved: false,
    cars: names.map((name, k) => Object.assign(S.startCar(lot), { name, colour: PAINT[k % PAINT.length], me: k === me, ghost: k !== me })) };
  resetControls(); banner(''); hint(lot.hint); resize(); show(null);
}
function parkTick(dt) {
  if (G.state !== 'go') return;
  const c = G.cars[G.me], lot = G.lot;
  if (inp.gas > 0) G.moved = true;
  if (G.moved || room) G.t += dt; // alone, the clock starts when you do
  const was = { x: c.x, y: c.y, h: c.h };
  S.drive(c, inp, dt, S.PARK);
  G.sore -= dt;
  if (S.hits(lot, c)) { // touching anything stops the car where it was
    Object.assign(c, was, { v: 0 });
    if (G.sore <= 0) { G.touches++; G.sore = .8; beep(110, .18, .2, 'square'); hint('Touched! That costs marks.', true); }
  }
  const at = S.inBay(lot, c);
  if (at.inside && !at.facing && Math.abs(c.v) < .1) hint('Wrong way round: face the way the arrow points.', true);
  G.still = at.inside && at.facing && Math.abs(c.v) < .1 ? G.still + dt : 0;
  if (G.still > .8) return parkDone(S.parkScore(lot, c, G.t, G.touches));
  if (room && G.t > PARK_LIMIT) parkDone({ neat: 0, quick: 0, clean: 0, score: 0, late: true });
}
function parkDone(res) {
  G.state = 'done'; G.res = res; hint('');
  if (res.score) { beep(520, .12); beep(780, .3); }
  if (room) { banner(res.late ? 'Out of time' : 'Parked: ' + res.score, true); return report(res.score); }
  const id = G.lot.id, best = store.park[id] || 0;
  if (res.score > best) { store.park[id] = res.score; save(); }
  const n = S.stars(res.score);
  results({ kind: (id + 1) + '. ' + G.lot.name, big: res.score + ' / 100', sub: '★'.repeat(n) + '☆'.repeat(3 - n),
    rows: [['Neat', res.neat, 40], ['Quick', res.quick, 40], ['Clean', res.clean, 20]].map(([name, v, of]) => ({ name, right: v + ' / ' + of })),
    note: `${clock(G.t)} (par ${G.lot.par} s), ${G.touches} touch${G.touches === 1 ? '' : 'es'}.` + (res.score > best && best ? ' Your best yet.' : ''),
    a: id + 1 < S.SCENARIO_COUNT ? ['Next scenario', () => startPark(id + 1, ['You'], 0)] : ['All scenarios', () => { G = null; openPark(); }],
    b: ['Again', () => startPark(id, ['You'], 0)] });
}
// The card shown over the game when it ends: a title, a big figure, rows, and what to do next.
let onA = null, onB = null;
function results(r) {
  $('rKind').textContent = r.kind; $('rBig').textContent = r.big; $('rSub').textContent = r.sub || ''; $('rNote').textContent = r.note || '';
  $('rRows').innerHTML = r.rows.map(x => `<div>${x.colour ? `<i style="background:${x.colour}"></i>` : ''}<span>${esc(x.name)}</span>${x.mid != null ? `<em>${esc(x.mid)}</em>` : ''}<b>${esc(x.right)}</b></div>`).join('');
  $('rA').hidden = !r.a; $('rB').hidden = !r.b;
  if (r.a) { $('rA').textContent = r.a[0]; onA = r.a[1]; }
  if (r.b) { $('rB').textContent = r.b[0]; onB = r.b[1]; }
  banner(''); show('result');
}
$('rA').onclick = () => onA && onA(); $('rB').onclick = () => onB && onB();
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- menus ----
function openRace() {
  $('tracks').innerHTML = S.TRACK_NAMES.map((n, i) => `<button data-i="${i}">${n}<small>${store.race[i] ? 'Best ' + clock(store.race[i]) : 'Not raced'}</small></button>`).join('');
  show('race');
}
function openPark() {
  $('lots').innerHTML = Array.from({ length: S.SCENARIO_COUNT }, (_, i) => { const b = store.park[i] || 0, n = S.stars(b); return `<button data-i="${i}">${i + 1}. ${S.scenario(i).name}<small>${b ? `<b>${'★'.repeat(n)}${'☆'.repeat(3 - n)}</b> ${b}` : 'Not tried'}</small></button>`; }).join('');
  show('park');
}
$('mRace').onclick = openRace; $('mPark').onclick = openPark;
$('tracks').onclick = e => { const b = e.target.closest('button'); if (b) soloRace(+b.dataset.i); };
$('lots').onclick = e => { const b = e.target.closest('button'); if (b) startPark(+b.dataset.i, ['You'], 0); };
$('mHelp').onclick = () => show('help');
$('mSound').onclick = () => { store.sound = !store.sound; save(); show('menu'); beep(660); };
for (const b of document.querySelectorAll('.back')) b.onclick = () => show('menu');
const home = () => { leaveRoom(); G = null; show('menu'); };
$('quit').onclick = $('rC').onclick = home;

// ---- Rooms: racing and parking against friends, each on their own phone ----
// One player hosts; up to three join with the room's code. Every phone drives its own car and marks its own
// parking; what travels is where each car is, a dozen times a second, and each player's time or score.
//   room: { host, code, me, players: [{ name, gone }], pick: { mode, track }, totals, cars (what the others sent) }
//   and on the host: net, conns (player number -> connection), got (this round's results), timer
// To the host:    hi { name }   pos { s }   done { round, v }
// From the host:  lobby { code, players, pick, you }   start { mode, track, seed }   all { cars }
//                 board { round, got }   next { round }   no { why }
const tidy = name => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Driver';
const fMsg = t => { $('fMsg').textContent = t; };
const here = () => room.players.filter(p => !p.gone);
$('mFriends').onclick = () => { $('name').value = store.name; fMsg(''); show('friends'); };
$('name').onchange = () => { store.name = tidy($('name').value); save(); };
$('fHost').onclick = async () => {
  $('name').onchange(); fMsg('Opening a room…');
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode();
    try {
      const net = await hostRoom(code);
      room = { host: true, code, net, conns: new Map(), me: 0, players: [{ name: store.name }], pick: { mode: 'race', track: 0 }, cars: [], got: [] };
      net.onconn = hostConn; fMsg(''); return toLobby();
    } catch (e) { if (!e || e.type !== 'unavailable-id') return fMsg('Could not open a room. Are you online?'); }
  }
  fMsg('Could not open a room. Try again.');
};
$('fJoin').onclick = async () => {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return fMsg('A room code is four letters.');
  $('name').onchange(); fMsg('Looking for room ' + code + '…');
  try {
    const conn = await joinRoom(code);
    room = { host: false, code, conn, me: -1, players: [], cars: [] };
    conn.ondata = m => { try { handle(m); } catch (e) { console.error(e); } };
    conn.onclose = () => { if (room && room.conn === conn) { room = null; G = null; show('friends'); fMsg('The host closed the room.'); } };
    conn.send({ t: 'hi', name: store.name });
  } catch (e) { fMsg(e && e.message && /Room|answer/.test(e.message) ? e.message + '.' : 'Could not join. Are you online?'); }
};
$('code').onkeydown = e => { if (e.key === 'Enter') $('fJoin').click(); };
$('lRace').onclick = () => { if (room.host) { room.pick.mode = 'race'; toLobby(); } };
$('lPark').onclick = () => { if (room.host) { room.pick.mode = 'park'; toLobby(); } };
$('lTrack').onclick = () => { if (room.host) { room.pick.track = (room.pick.track + 1) % S.TRACK_NAMES.length; toLobby(); } };
$('lStart').onclick = () => { if (room.host && here().length > 1) { room.playing = true; deliver({ t: 'start', ...room.pick, seed: Math.random().toString(36).slice(2, 10) }); } };
$('lLeave').onclick = home;
function leaveRoom() {
  const r = room; room = null;
  if (!r) return;
  clearTimeout(r.timer);
  try { if (r.host) { for (const c of r.conns.values()) c.close(); r.net.close(); } else r.conn.close(); } catch { /* already gone */ }
}
function hostConn(conn) {
  const mine = room; let who = -1;
  conn.ondata = m => {
    if (room !== mine || !m || typeof m !== 'object') return;
    if (m.t === 'hi' && who < 0) {
      if (room.playing) return conn.send({ t: 'no', why: 'That game has already started.' });
      if (here().length >= 4) return conn.send({ t: 'no', why: 'That room is full.' });
      who = room.players.length; room.players.push({ name: tidy(m.name) }); room.conns.set(who, conn); toLobby();
    } else if (who < 0) return;
    else if (m.t === 'pos' && Array.isArray(m.s)) room.cars[who] = m.s;
    else if (m.t === 'done') hostDone(who, m.round, m.v);
  };
  conn.onclose = () => {
    if (room !== mine || who < 0) return;
    room.players[who].gone = true; room.conns.delete(who); room.cars[who] = null;
    if (room.playing) hostDone(-1); else toLobby();
  };
}
// The host keeps each round's results, and calls the round when everyone is in or time is up.
function hostDone(who, round, v) {
  if (!G || room.called) return;
  if (who >= 0) {
    if (round !== room.round || room.got[who] !== undefined) return;
    room.got[who] = typeof v === 'number' && isFinite(v) ? v : null;
    if (G.mode === 'race' && !room.timer) room.timer = setTimeout(hostCall, RACE_GRACE * 1000); // the rest have half a minute
  }
  if (room.players.every((p, i) => p.gone || room.got[i] !== undefined)) hostCall();
}
function hostCall() {
  if (!room || !room.host || room.called) return;
  clearTimeout(room.timer); room.timer = 0;
  deliver({ t: 'board', round: room.round, got: room.players.map((p, i) => room.got[i] ?? null) });
}
function report(v) { if (room.host) hostDone(0, room.round, v); else room.conn.send({ t: 'done', round: room.round, v }); }
function deliver(m) { for (const [i, c] of room.conns) c.send(m.t === 'lobby' ? { ...m, you: i } : m); handle(m.t === 'lobby' ? { ...m, you: 0 } : m); }
function toLobby() { room.playing = false; clearTimeout(room.timer); room.timer = 0; deliver({ t: 'lobby', code: room.code, players: room.players, pick: room.pick }); }
function newRound(n) {
  room.round = n; room.called = false; room.got = []; room.cars = [];
  if (room.host && G.mode === 'park') { clearTimeout(room.timer); room.timer = setTimeout(hostCall, (PARK_LIMIT + 8) * 1000); }
}
function handle(m) {
  if (!room || !m || typeof m !== 'object') return;
  if (m.t === 'no') { leaveRoom(); show('friends'); return fMsg(m.why); }
  if (m.t === 'lobby') {
    room.players = m.players.map(p => ({ name: tidy(p.name), gone: !!p.gone })); room.me = m.you; room.pick = m.pick; G = null;
    $('lCode').textContent = m.code;
    $('lPlayers').innerHTML = room.players.map((p, i) => p.gone ? '' : `<div><i style="background:${PAINT[i % PAINT.length]}"></i><span>${esc(p.name)}${i === room.me ? ' (you)' : ''}${i === 0 ? ' · host' : ''}</span></div>`).join('');
    const n = here().length, race = m.pick.mode === 'race';
    $('lHint').textContent = room.host ? (n > 1 ? 'Everyone in? Pick the game and start.' : 'Tell your friends the code. Up to three can join.') : 'Waiting for ' + room.players[0].name + ' to start.';
    $('lRace').classList.toggle('sel', race); $('lPark').classList.toggle('sel', !race);
    $('lRace').disabled = $('lPark').disabled = $('lTrack').disabled = !room.host;
    $('lTrack').hidden = !race; $('lTrack').textContent = 'Track: ' + S.TRACK_NAMES[m.pick.track];
    $('lWhat').textContent = race ? `${S.LAPS} laps. Once the first driver is home the rest have ${RACE_GRACE} seconds.` : `${ROUNDS} parking scenarios, the same for everyone, ${PARK_LIMIT} seconds each. Highest total wins.`;
    $('lStart').hidden = !room.host; $('lStart').disabled = n < 2;
    show('lobby');
  }
  if (m.t === 'start') {
    room.totals = room.players.map(() => 0); room.seed = m.seed;
    const names = room.players.map(p => p.name);
    if (m.mode === 'race') startRace(m.track, names, room.me, false);
    else { room.series = S.parkSeries(m.seed, ROUNDS); startPark(room.series[0], names, room.me); }
    for (const [i, p] of room.players.entries()) if (p.gone) G.cars[i].out = true;
    newRound(0);
  }
  if (m.t === 'all' && G) room.cars = m.cars;
  if (m.t === 'board' && G && m.round === room.round && !room.called) board(m.got);
  if (m.t === 'next' && G && m.round === room.round + 1) { startPark(room.series[m.round], room.players.map(p => p.name), room.me); newRound(m.round); }
}
// A round's results from everybody.
function board(got) {
  room.called = true; G.state = 'done';
  const race = G.mode === 'race', last = race || room.round === ROUNDS - 1;
  const rows = room.players.map((p, i) => ({ i, name: p.name + (i === room.me ? ' (you)' : ''), colour: PAINT[i % PAINT.length], v: got[i], gone: p.gone })).filter(r => !r.gone || r.v != null);
  if (race) rows.sort((a, b) => (a.v ?? 1e9) - (b.v ?? 1e9));
  else { for (const r of rows) room.totals[r.i] += r.v || 0; rows.sort((a, b) => room.totals[b.i] - room.totals[a.i]); }
  const first = rows[0], tie = rows.length > 1 && (race ? rows[1].v === first.v : room.totals[rows[1].i] === room.totals[first.i]);
  const won = tie ? 'A tie' : first.i === room.me ? 'You win' : first.name + ' wins';
  results({ kind: race ? G.track.name : `${room.round + 1} of ${ROUNDS}: ${G.lot.name}`,
    big: last ? won : 'Scores', sub: '',
    rows: rows.map(r => race ? { ...r, right: r.v != null ? clock(r.v) : 'did not finish' } : { ...r, mid: r.v != null ? '+' + r.v : 'out of time', right: String(room.totals[r.i]) }),
    note: room.host ? '' : 'Waiting for ' + room.players[0].name + '.',
    a: room.host ? (last ? ['Back to the room', toLobby] : ['Next scenario', () => deliver({ t: 'next', round: room.round + 1 })]) : null, b: null });
}
// Where the cars are. Each phone sends its own; the host passes everyone's on to everyone.
setInterval(() => {
  if (!room || !G) return;
  const c = G.cars[G.me], s = [c.x, c.y, c.h, c.st, c.idx || 0, c.lap || 0].map(v => +v.toFixed(3));
  if (room.host) { room.cars[0] = s; for (const k of room.conns.values()) k.send({ t: 'all', cars: room.cars }); }
  else room.conn.send({ t: 'pos', s });
}, 80);
function ghosts(dt) {
  const k = Math.min(1, dt * 14);
  for (const [i, c] of G.cars.entries()) {
    if (c.me) continue;
    const s = room.cars[i];
    c.out = !s && (c.out || room.players[i].gone);
    if (!s) continue;
    c.x += (s[0] - c.x) * k; c.y += (s[1] - c.y) * k; c.h += S.angDiff(s[2], c.h) * k; c.st = s[3]; c.idx = s[4]; c.lap = s[5];
  }
}

// ---- every frame ----
let then = 0, owed = 0, hudAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - then) / 1000 || 0); then = now;
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  if (!G) return;
  const me = G.cars[G.me];
  controls(dt, me.v);
  for (owed += dt; owed >= STEP; owed -= STEP) { if (G.mode === 'race') raceTick(STEP); else parkTick(STEP); if (!G) return; }
  if (room) ghosts(dt);
  const scene = { track: G.track, lot: G.lot, cars: G.cars.filter(c => !c.out) };
  if (store.seat) {
    inside(g, view, scene, me, now);
    const m = Math.min(view.w, view.h) * (G.track ? .3 : .34), r = { x: view.x + view.w - m - 8, y: view.y + 54, w: m, h: m * (G.track ? 1.45 : 1) };
    g.globalAlpha = .88; top(g, r, scene, now, { small: true }); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; g.strokeRect(r.x, r.y, r.w, r.h);
  } else top(g, view, scene, now);
  wheelEl.firstElementChild.style.transform = `rotate(${turn}rad)`;
  if (now - hudAt > 90) {
    hudAt = now;
    const kmh = Math.round(Math.abs(me.v) * 3.6) + ' km/h';
    if (G.mode === 'race') {
      const place = 1 + G.cars.filter(c => !c.out && c !== me && (c.done && !me.done || !c.done && !me.done && S.progress(G.track, c) > S.progress(G.track, me))).length;
      $('hInfo').textContent = `Lap ${S.clamp(me.lap + 1, 1, S.LAPS)}/${S.LAPS} · P${place} · ${clock(G.t)} · ${kmh}`;
    } else $('hInfo').textContent = `${clock(G.t)} · ${G.touches} touch${G.touches === 1 ? '' : 'es'} · ${kmh}`;
  }
}
resize(); paintView(); show('menu');
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('test')) window.FL = { get G() { return G; }, inp, S, turnTo: v => { turn = v * FULL; }, store }; // for the automated checks

if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {});
