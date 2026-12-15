// Eyeball: the screen. The rules of each minigame are in games.js; this file draws a round, takes the
// player's answer with a thumb, shows how close it was, and keeps the scores.
import { KINDS, TITLES, rng, makeRound, dealRun, scoreRound, clipHalf, centroid, levelAfter, glassWidth, today, dayNumber, rating } from './games.js';
import { hostRoom, joinRoom, makeCode } from './net.js';

const $ = id => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d');
const CREAM = '#f6ecd2', GOLD = '#ffd23f', CORAL = '#ff6b5e', DIM = '#a9c7bd', DEEP = '#082621', WATER = '#5cc8ff';
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const PER_GAME = KINDS.length, PRACTICE_SET = 10;
const COLOURS = ['#5cc8ff', '#ff8fd0', '#9be36b', '#ffa94d']; // one for each player in a room
const ROUND_TIME = 30; // seconds for a round in a room, so nobody is kept waiting

// ---- what is kept on the phone ----
const KEY = 'eyeball.v1';
const store = Object.assign({ best: 0, sound: true, daily: null, practice: {}, name: '' }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private window */ } };

// ---- sound ----
let audio = null;
function beep(freq, len = .09, when = 0, vol = .12) {
  if (!store.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + when;
    o.type = 'triangle'; o.frequency.value = freq;
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(v).connect(audio.destination); o.start(t); o.stop(t + len);
  } catch { /* no sound on this device */ }
}
const chime = score => { beep(330, .1); if (score >= 60) beep(440, .1, .09); if (score >= 85) beep(660, .18, .18); if (score === 100) beep(880, .3, .28); };

// ---- the board: a square from -1 to 1, fitted between the prompt and the buttons ----
let W = 0, H = 0, DPR = 1, S = 100, CX = 0, CY = 0;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 3); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const low = H <= 520, top = low ? 44 : 124, bottom = low ? 16 : room ? 196 : 150, side = low ? 170 : 10;
  S = Math.max(60, Math.min(W - side * 2, H - top - bottom, 620)) / 2;
  CX = W / 2; CY = top + (H - top - bottom) / 2;
}
addEventListener('resize', resize);
const X = u => CX + u * S, Y = v => CY + v * S;
const toBoard = e => [(e.clientX - CX) / S, (e.clientY - CY) / S];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- a game ----
let run = null; // { mode: 'play' | 'daily' | 'practice' | 'room', rounds, scores, i, kind, deal }
let room = null; // the room this phone is in, if any (see Rooms below)
let R = null;   // the round on the board: { spec, phase: 'play' | 'done', res, ... }
const screens = ['menu', 'practice', 'end', 'help', 'friends', 'lobby'];
function show(name) {
  for (const s of screens) $(s).hidden = s !== name;
  for (const id of ['hud', 'prompt', 'foot']) $(id).hidden = name !== null;
  if (name === 'menu') refreshMenu();
}
function start(mode, kind, seed) {
  resize();
  if (mode === 'room') run = { mode, rounds: dealRun('room:' + seed), scores: [], i: 0 };
  else if (mode === 'practice') { const r = rng((Math.random() * 2 ** 32) >>> 0); run = { mode, kind, scores: [], i: 0, deal: () => makeRound(kind, r) }; }
  else { const date = today(); run = { mode, date, rounds: dealRun(mode === 'daily' ? 'daily:' + date : String(Math.random())), scores: [], i: 0 }; }
  show(null); begin();
}
const PROMPTS = {
  halve: s => (s.share === 50 ? `One straight swipe. Cut the ${s.name} into two equal pieces.` : `One straight swipe. Cut a third off the ${s.name}: one piece twice the other.`) + (s.spin ? ' It will not keep still.' : '') + (s.holes.length ? ' Holes count for nothing.' : ''),
  centre: () => 'Tap its balance point. Drag anywhere to nudge, then lock in.',
  clock: s => `Stop the clock at exactly ${s.target}.00 seconds. It hides after a moment.`,
  square: s => ({ level: 'Drag to turn the line until it is dead level.', upright: 'Drag to turn the line until it is bolt upright.', square: 'Drag to turn your line square to the red one: a right angle.', parallel: 'Drag to turn your line until it runs alongside the red one.' })[s.variant],
  pour: () => 'Hold to pour up to the line. It hides when you start. One go.',
  free: s => s.variant === 'circle' ? 'Draw a circle in one stroke. Big, round and closed.' : 'Draw a straight line from one dot to the other.',
};
function begin() {
  const spec = run.mode === 'practice' ? run.deal() : run.rounds[run.i];
  R = { spec, phase: 'play', angle: spec.start, t: performance.now() };
  if (room) { room.revealed = false; room.answers = []; room.sent = false; clearTimeout(room.force); if (room.host) room.force = setTimeout(hostReveal, (ROUND_TIME + 8) * 1000); }
  R.label = run.mode === 'practice' ? 'Practice ' + (run.i + 1) : (run.mode === 'daily' ? 'Daily ' : 'Round ') + (run.i + 1) + ' of ' + PER_GAME;
  $('hRound').textContent = R.label;
  showTotal();
  $('pTitle').textContent = spec.kind === 'halve' && spec.share !== 50 ? 'Cut a third' : TITLES[spec.kind];
  say(PROMPTS[spec.kind](spec));
  $('res').hidden = true; $('board').hidden = true;
  const act = $('act'), label = { centre: 'Lock in', square: 'Lock in', clock: 'Start' }[spec.kind];
  act.hidden = !label; act.textContent = label || ''; act.disabled = spec.kind === 'centre';
}
function showTotal() {
  const sum = run.scores.reduce((a, b) => a + b, 0);
  $('hTotal').textContent = run.mode === 'practice' ? (run.scores.length ? 'avg ' + Math.round(sum / run.scores.length) : '') : sum;
}
let sayTimer = 0;
function say(text, warn) {
  clearTimeout(sayTimer);
  const el = $('pText'); el.textContent = text; el.classList.toggle('warn', !!warn);
  if (warn) sayTimer = setTimeout(() => R && R.phase === 'play' && say(PROMPTS[R.spec.kind](R.spec)), 1800);
}
const DETAIL = {
  halve: r => Math.max(r.a, r.b).toFixed(1) + ' / ' + Math.min(r.a, r.b).toFixed(1),
  centre: r => r.off < .02 ? 'Dead centre' : 'Off by ' + Math.round(r.off * 50) + '% of its width',
  clock: (r, s) => (s.target + r.diff).toFixed(2) + ' s, ' + (Math.abs(r.diff) < .005 ? 'dead on' : Math.abs(r.diff).toFixed(2) + (r.diff > 0 ? ' late' : ' early')),
  square: r => Math.abs(r.off) < .05 ? 'Dead on' : Math.abs(r.off).toFixed(1) + '° off',
  pour: r => r.spilled ? 'Spilled!' : Math.abs(r.diff) < .005 ? 'To the line' : Math.round(Math.abs(r.diff) * 100) + '% ' + (r.diff > 0 ? 'over' : 'short'),
  free: r => (r.open ? 'Not closed, ' : '') + (r.wobble * 100).toFixed(1) + '% wobble',
};
const detail = (res, spec) => res.none ? 'Out of time' : DETAIL[spec.kind](res, spec);
// Mark an answer. An answer that is no attempt (see scoreRound) is handed back with a word of why.
// In a room the answer also goes to the host, and the round waits for everybody's.
function finish(ans, whyNot) {
  const res = ans ? scoreRound(R.spec, ans) : { score: 0, none: true };
  if (!res) { say(whyNot, true); return false; }
  Object.assign(R, { phase: 'done', ans, res, doneAt: performance.now() });
  run.scores.push(res.score); showTotal(); chime(res.score);
  $('hRound').textContent = R.label;
  $('rScore').textContent = res.score; $('rDetail').textContent = detail(res, R.spec);
  $('res').hidden = false; say('');
  const act = $('act'); act.hidden = false; act.disabled = false;
  act.textContent = run.mode !== 'practice' && run.i === PER_GAME - 1 ? 'See the total' : 'Next';
  if (room) { act.disabled = true; act.textContent = 'Waiting for the others…'; sendAnswer(ans); }
  if (run.mode === 'practice' && run.scores.length % PRACTICE_SET === 0) {
    const avg = Math.round(run.scores.slice(-PRACTICE_SET).reduce((a, b) => a + b, 0) / PRACTICE_SET);
    if (avg > (store.practice[run.kind] || 0)) { store.practice[run.kind] = avg; save(); $('rDetail').textContent += `. New best over ${PRACTICE_SET}: ${avg}`; }
  }
  return true;
}
function next() {
  if (room) { if (room.host) deliver({ t: 'next', round: run.i + 1 }); return; }
  run.i++;
  if (run.mode !== 'practice' && run.i >= PER_GAME) return endGame();
  begin();
}
function endGame() {
  const total = run.scores.reduce((a, b) => a + b, 0), kinds = run.rounds.map(s => s.kind);
  let note = '';
  if (run.mode === 'daily') { if (!store.daily || store.daily.date !== run.date) { store.daily = { date: run.date, scores: run.scores, kinds }; save(); } }
  else if (total > store.best) { store.best = total; save(); note = 'Your best yet.'; }
  else note = 'Your best: ' + store.best;
  showEnd({ mode: run.mode, date: run.date, scores: run.scores, kinds }, note);
  R = null;
}
let ended = null;
function showEnd(game, note) {
  ended = game;
  const total = game.scores.reduce((a, b) => a + b, 0);
  $('eKind').textContent = game.mode === 'daily' ? 'Daily #' + dayNumber(game.date) : 'Six rounds';
  $('eTotal').textContent = total + ' / ' + PER_GAME * 100;
  $('eRating').textContent = rating(total);
  $('eRounds').innerHTML = game.kinds.map((k, i) => `<div><span>${TITLES[k]}</span><i style="--w:${game.scores[i]}%"></i><b>${game.scores[i]}</b></div>`).join('');
  $('eBest').textContent = game.mode === 'daily' ? 'A new six tomorrow.' : note;
  $('eAgain').textContent = game.mode === 'daily' ? 'Play six more' : 'Play again';
  $('eAgain').hidden = false; $('eAgain').disabled = false; $('eShare').hidden = false;
  show('end');
}
function refreshMenu() {
  const d = store.daily && store.daily.date === today() ? store.daily : null;
  $('mDaily').textContent = d ? `Today's six: ${d.scores.reduce((a, b) => a + b, 0)} / ${PER_GAME * 100}` : "Today's six";
  $('mBest').textContent = store.best ? 'Best: ' + store.best + ' / ' + PER_GAME * 100 : '';
  $('mSound').textContent = store.sound ? 'Sound on' : 'Sound off';
}

// ---- Rooms: the same six rounds with friends, each on their own phone ----
// One player hosts; up to three join with the room's code. Every phone deals the rounds from the same seed
// and marks every answer itself, so all that travels is who is in the room and what each player answered.
//   room: { host, code, me, players: [{ name, gone }], totals, playing, revealed, sent }
//   and on the host: net (the room), conns (player number -> connection), answers, force (a timer)
// Messages. To the host:   hi { name }   ans { round, ans }
// From the host:   lobby { code, players, you }   who { players }   start { seed }
//                  reveal { round, answers }   next { round }   no { why }
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tidy = name => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Player';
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
      room = { host: true, code, net, conns: new Map(), me: 0, players: [{ name: store.name }], answers: [], totals: [] };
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
    room = { host: false, code, conn, me: -1, players: [], totals: [] };
    conn.ondata = m => { try { handle(m); } catch (e) { console.error(e); } };
    conn.onclose = () => { if (room && room.conn === conn) { room = null; R = null; run = null; show('friends'); fMsg('The host closed the room.'); } };
    conn.send({ t: 'hi', name: store.name });
  } catch (e) { fMsg(e && e.message && /Room|answer/.test(e.message) ? e.message + '.' : 'Could not join. Are you online?'); }
};
$('code').onkeydown = e => { if (e.key === 'Enter') $('fJoin').click(); };
$('lStart').onclick = () => { if (room && room.host && here().length > 1) { room.playing = true; deliver({ t: 'start', seed: Math.random().toString(36).slice(2, 10) }); } };
$('lLeave').onclick = () => { leaveRoom(); show('menu'); };
function leaveRoom() {
  const r = room; room = null;
  if (!r) return;
  clearTimeout(r.force);
  try { if (r.host) { for (const c of r.conns.values()) c.close(); r.net.close(); } else r.conn.close(); } catch { /* already gone */ }
}
// The host's side: who is in the room, and each round's answers.
function hostConn(conn) {
  const mine = room; let who = -1;
  conn.ondata = m => {
    if (room !== mine || !m || typeof m !== 'object') return;
    if (m.t === 'hi' && who < 0) {
      if (room.playing) return conn.send({ t: 'no', why: 'That game has already started.' });
      if (here().length >= 4) return conn.send({ t: 'no', why: 'That room is full.' });
      who = room.players.length; room.players.push({ name: tidy(m.name) }); room.conns.set(who, conn); toLobby();
    } else if (m.t === 'ans' && who >= 0) hostAnswer(who, m.round, m.ans);
  };
  conn.onclose = () => {
    if (room !== mine || who < 0) return;
    room.players[who].gone = true; room.conns.delete(who);
    if (room.playing) { deliver({ t: 'who', players: room.players }); hostAnswer(-1); } else toLobby();
  };
}
function hostAnswer(who, round, ans) {
  if (!run || room.revealed) return;
  if (who >= 0) { if (round !== run.i || room.answers[who] !== undefined) return; room.answers[who] = ans && typeof ans === 'object' ? ans : null; }
  if (room.players.every((p, i) => p.gone || room.answers[i] !== undefined)) hostReveal();
}
function hostReveal() {
  if (!room || !room.host || !run || room.revealed) return;
  clearTimeout(room.force);
  deliver({ t: 'reveal', round: run.i, answers: room.players.map((p, i) => room.answers[i] || null) });
}
function sendAnswer(ans) {
  if (room.sent) return;
  room.sent = true;
  if (room.host) hostAnswer(0, run.i, ans); else room.conn.send({ t: 'ans', round: run.i, ans });
}
// From the host to every phone, the host's own included.
function deliver(m) { for (const [i, c] of room.conns) c.send(m.t === 'lobby' ? { ...m, you: i } : m); handle(m.t === 'lobby' ? { ...m, you: 0 } : m); }
function toLobby() { room.playing = false; deliver({ t: 'lobby', code: room.code, players: room.players }); }
function handle(m) {
  if (!room || !m || typeof m !== 'object') return;
  if (m.t === 'no') { leaveRoom(); show('friends'); return fMsg(m.why); }
  if (m.t === 'lobby' || m.t === 'who') room.players = m.players.map(p => ({ name: tidy(p.name), gone: !!p.gone }));
  if (m.t === 'lobby') {
    room.me = m.you; R = null; run = null;
    $('lCode').textContent = m.code;
    $('lPlayers').innerHTML = room.players.map((p, i) => p.gone ? '' : `<div><i style="background:${COLOURS[i % 4]}"></i>${esc(p.name)}${i === room.me ? ' (you)' : ''}${i === 0 ? ' · host' : ''}</div>`).join('');
    const n = here().length;
    $('lHint').textContent = room.host ? (n > 1 ? 'Everyone in? Start when you are.' : 'Tell your friends the code. Up to three can join.') : 'Waiting for ' + room.players[0].name + ' to start.';
    $('lStart').hidden = !room.host; $('lStart').disabled = n < 2;
    show('lobby');
  }
  if (m.t === 'start') { room.totals = room.players.map(() => 0); start('room', null, m.seed); }
  if (m.t === 'reveal' && run && m.round === run.i && !room.revealed) reveal(m.answers);
  if (m.t === 'next' && run && m.round === run.i + 1) { run.i = m.round; if (run.i >= PER_GAME) endRoom(); else begin(); }
}
// Out of time in a room: what is on the board is the answer, and nothing on the board is no answer.
function timeUp(now) {
  const k = R.spec.kind; R.held = false; R.turn = R.turnNow || 0;
  finish(k === 'centre' && R.mark ? { p: R.mark } : k === 'square' ? { angle: R.angle } : (k === 'pour' || k === 'clock') && R.t0 ? (k === 'pour' ? { held: (now - R.t0) / 1000 } : { t: (now - R.t0) / 1000 }) : null);
}
// Everybody's answers are in: mark them all, show them together on the board, and list the scores.
function reveal(answers) {
  room.revealed = true;
  if (R.phase === 'play') { R.held = false; R.turn = R.turnNow || 0; Object.assign(R, { phase: 'done', ans: null, res: { score: 0, none: true } }); run.scores.push(0); showTotal(); say(''); }
  R.all = room.players.map((p, i) => {
    let ans = answers[i], res = null;
    try { res = ans && scoreRound(R.spec, ans); } catch { /* not an answer this game understands */ }
    if (!res) { ans = null; res = { score: 0, none: true }; }
    room.totals[i] += res.score;
    return { i, ans, res, colour: COLOURS[i % 4], name: p.name, gone: p.gone };
  });
  R.doneAt = performance.now();
  const rows = R.all.filter(a => !a.gone || a.ans).sort((a, b) => b.res.score - a.res.score);
  $('board').innerHTML = rows.map(a => `<div${a.i === room.me ? ' class="me"' : ''}><i style="background:${a.colour}"></i><span>${esc(a.name)}</span><em>${esc(detail(a.res, R.spec))}</em><b>${a.res.score}</b><u>${room.totals[a.i]}</u></div>`).join('');
  $('res').hidden = true; $('board').hidden = false;
  const act = $('act'), last = run.i === PER_GAME - 1;
  act.hidden = false; act.disabled = !room.host;
  act.textContent = room.host ? (last ? 'See who won' : 'Next') : 'Waiting for ' + room.players[0].name + '…';
  beep(520, .08); beep(700, .12, .1);
}
function endRoom() {
  const rows = room.players.map((p, i) => ({ i, name: p.name, total: room.totals[i], gone: p.gone })).sort((a, b) => b.total - a.total);
  const top = rows[0], tie = rows.length > 1 && rows[1].total === top.total;
  R = null; ended = null;
  $('eKind').textContent = 'Room ' + room.code;
  $('eTotal').textContent = tie ? 'A tie' : top.i === room.me ? 'You win' : top.name + ' wins';
  $('eRating').textContent = top.total + ' / ' + PER_GAME * 100;
  $('eRounds').innerHTML = rows.map(a => `<div><span>${esc(a.name)}${a.i === room.me ? ' (you)' : ''}</span><i style="--w:${a.total / PER_GAME}%"></i><b>${a.total}</b></div>`).join('');
  $('eBest').textContent = room.host ? 'Back to the room takes everyone with you.' : 'Waiting for ' + room.players[0].name + ' to start another.';
  $('eAgain').textContent = 'Back to the room'; $('eAgain').hidden = !room.host; $('eShare').hidden = true;
  show('end');
}


// ---- buttons ----
$('mPlay').onclick = () => start('play');
$('mDaily').onclick = () => { const d = store.daily; if (d && d.date === today()) showEnd({ mode: 'daily', ...d }); else start('daily'); };
$('mPractice').onclick = () => {
  $('kinds').innerHTML = KINDS.map(k => `<button data-kind="${k}">${TITLES[k]}<small>${store.practice[k] ? 'Best ' + store.practice[k] : 'Not tried'}</small></button>`).join('');
  show('practice');
};
$('kinds').onclick = e => { const b = e.target.closest('button'); if (b) start('practice', b.dataset.kind); };
$('prBack').onclick = $('hBack').onclick = $('fBack').onclick = () => show('menu');
$('eMenu').onclick = () => { leaveRoom(); show('menu'); };
$('mHelp').onclick = () => show('help');
$('mSound').onclick = () => { store.sound = !store.sound; save(); refreshMenu(); beep(660); };
$('quit').onclick = () => { leaveRoom(); R = null; run = null; show('menu'); };
$('eAgain').onclick = () => { if (room) { if (room.host) toLobby(); } else start('play'); };
$('eShare').onclick = async () => {
  const total = ended.scores.reduce((a, b) => a + b, 0), marks = ended.scores.map(s => s >= 90 ? '🟩' : s >= 70 ? '🟨' : s >= 40 ? '🟧' : '🟥').join('');
  const text = `Eyeball ${ended.mode === 'daily' ? 'Daily #' + dayNumber(ended.date) : ''}: ${total}/${PER_GAME * 100}\n${marks}\n${location.href.split(/[?#]/)[0]}`;
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); $('eShare').textContent = 'Copied'; setTimeout(() => $('eShare').textContent = 'Share the score', 1500); } } catch { /* the player changed their mind */ }
};
// The clock is stopped the instant a thumb lands, not when it lifts.
function clockPress() {
  if (!R.t0) { R.t0 = performance.now(); $('act').textContent = 'Stop'; say(`Stop at ${R.spec.target}.00`); beep(520, .05); }
  else finish({ t: (performance.now() - R.t0) / 1000 });
}
let pressed = -1e9; // the click that follows such a press is the same press, not another
$('act').addEventListener('pointerdown', e => { if (R && R.phase === 'play' && R.spec.kind === 'clock') { e.preventDefault(); pressed = performance.now(); clockPress(); } });
$('act').addEventListener('click', () => {
  if (performance.now() - pressed < 500) { pressed = -1e9; return; }
  if (!R) return;
  if (R.phase === 'done') return next();
  const k = R.spec.kind;
  if (k === 'clock') clockPress();
  else if (k === 'centre' && R.mark) finish({ p: R.mark });
  else if (k === 'square') finish({ angle: R.angle });
});

// ---- thumbs on the board ----
const TOUCH = {
  halve: {
    down(u) { R.p = R.q = u; },
    move(u) { R.q = u; },
    up() {
      R.turn = R.turnNow || 0; // the answer is the cut as it lies on the shape, however far that has spun
      if (dist(R.p, R.q) > .2 && finish({ p: turned(R.p, -R.turn), q: turned(R.q, -R.turn) }, 'That missed. Cut right through it.')) return;
      R.p = R.q = null;
    },
  },
  centre: {
    down(u) { if (!R.mark) { R.mark = u; $('act').disabled = false; } R.grab = [R.mark[0] - u[0], R.mark[1] - u[1]]; },
    move(u) { R.mark = [clamp(u[0] + R.grab[0], -1, 1), clamp(u[1] + R.grab[1], -1, 1)]; },
  },
  square: {
    down(u) { R.from = Math.atan2(u[1], u[0]) / RAD; },
    move(u) {
      if (Math.hypot(u[0], u[1]) < .06) return;
      const a = Math.atan2(u[1], u[0]) / RAD; let d = a - R.from;
      if (d > 180) d -= 360; else if (d < -180) d += 360;
      R.angle += d; R.from = a;
    },
  },
  pour: {
    down() { if (!R.t0) { R.t0 = performance.now(); say(''); } },
    up() { if (R.t0) finish({ held: (performance.now() - R.t0) / 1000 }); },
  },
  free: {
    down(u) { R.pts = [u]; },
    move(u) { if (dist(u, R.pts[R.pts.length - 1]) > .008) R.pts.push(u); },
    up() { if (!finish({ pts: R.pts.slice(0, 600).map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]) }, R.spec.variant === 'circle' ? 'Too small to judge. Draw it bigger.' : 'Too short. Go from dot to dot.')) R.pts = null; },
  },
};
let finger = null;
cv.addEventListener('pointerdown', e => {
  if (!R || R.phase !== 'play' || finger !== null) return;
  finger = e.pointerId; cv.setPointerCapture(finger); R.held = true;
  TOUCH[R.spec.kind]?.down?.(toBoard(e));
});
cv.addEventListener('pointermove', e => { if (e.pointerId === finger && R && R.phase === 'play') TOUCH[R.spec.kind]?.move?.(toBoard(e)); });
const lift = e => { if (e.pointerId !== finger) return; finger = null; if (R && R.phase === 'play' && R.held) TOUCH[R.spec.kind]?.up?.(toBoard(e)); };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);

// ---- drawing ----
function path(pts, dx = 0, dy = 0, close = true) {
  g.beginPath();
  pts.forEach((p, i) => i ? g.lineTo(X(p[0] + dx), Y(p[1] + dy)) : g.moveTo(X(p[0] + dx), Y(p[1] + dy)));
  if (close) g.closePath();
}
function shape(pts, fill, dx, dy) {
  g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
  path(pts, dx, dy); g.fillStyle = fill; g.fill(); g.restore();
}
function stroke(colour, width, dash) { g.strokeStyle = colour; g.lineWidth = width; g.lineCap = g.lineJoin = 'round'; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }
function seg(a, b, colour, width, dash) { g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); stroke(colour, width, dash); }
function dot(p, r, colour) { g.beginPath(); g.arc(X(p[0]), Y(p[1]), r, 0, TAU); g.fillStyle = colour; g.fill(); }
function text(s, u, v, size, colour, weight = 800) {
  g.font = `${weight} ${Math.round(size)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = colour; g.fillText(s, X(u), Y(v));
}
// A figure on a dark tablet, readable whatever is behind it.
function label(s, u, v, colour) {
  const size = Math.max(14, S * .085), w = size * (s.length * .62 + .9), h = size * 1.55;
  g.beginPath(); g.roundRect(X(u) - w / 2, Y(v) - h / 2, w, h, h / 2); g.fillStyle = 'rgba(8,38,33,.9)'; g.fill();
  text(s, u, v + .004, size, colour, 900);
}
// A line right across the board through two points.
function across(p, q, colour, width, dash) {
  const d = dist(p, q) || 1, ux = (q[0] - p[0]) / d, uy = (q[1] - p[1]) / d;
  seg([p[0] - ux * 4, p[1] - uy * 4], [p[0] + ux * 4, p[1] + uy * 4], colour, width, dash);
}
const along = (angle, len, c = [0, 0]) => { const x = Math.cos(angle * RAD) * len, y = Math.sin(angle * RAD) * len; return [[c[0] - x, c[1] - y], [c[0] + x, c[1] + y]]; };

const turned = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
// A shape with its holes: every outline in one path, filled so that the holes stay empty.
function solid(outlines, fill, dx = 0, dy = 0) {
  g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 18; g.shadowOffsetY = 6;
  g.beginPath();
  for (const o of outlines) { if (o.length < 3) continue; o.forEach((p, i) => i ? g.lineTo(X(p[0] + dx), Y(p[1] + dy)) : g.moveTo(X(p[0] + dx), Y(p[1] + dy))); g.closePath(); }
  g.fillStyle = fill; g.fill('evenodd'); g.restore();
}
function glass(s, level, pouring) {
  const top = -.72, bottom = .72, wide = .42, yOf = h => bottom - h * (bottom - top);
  const side = (to, sign) => Array.from({ length: 21 }, (_, i) => { const h = to * i / 20; return [sign * wide * glassWidth(s.glass, h), yOf(h)]; });
  if (level > 0) { path([...side(level, -1), ...side(level, 1).reverse()]); g.fillStyle = WATER; g.fill(); }
  if (pouring) seg([0, -.98], [0, yOf(level)], WATER, 7);
  path([...side(1, -1).reverse(), ...side(1, 1)], 0, 0, false); stroke(CREAM, 5);
  // a line across the glass at a height, with an arrow on the left
  return (h, colour, width, dash, arrow) => {
    const w = wide * glassWidth(s.glass, h), y = yOf(h);
    seg([-w - (arrow ? .1 : 0), y], [w + .1, y], colour, width, dash);
    if (arrow) { path([[-w - .2, y - .045], [-w - .12, y], [-w - .2, y + .045]]); g.fillStyle = colour; g.fill(); }
  };
}
// Everybody's answers to this round, once a room has them all: [{ ans, res, colour }], or nothing.
const everyone = () => R.all ? R.all.filter(a => a.ans) : null;

const DRAW = {
  halve(now, rv) {
    const s = R.spec, turn = R.phase === 'play' ? s.spin * (now - R.t) / 1000 : R.turn || 0;
    const outlines = [s.pts, ...s.holes].map(o => o.map(p => turned(p, turn)));
    R.turnNow = turn;
    const all = everyone();
    if (R.phase === 'play' || all || !R.ans) {
      solid(outlines, CREAM);
      if (R.phase === 'play' && R.p && dist(R.p, R.q) > .02) across(R.p, R.q, GOLD, 3, [10, 8]);
      if (all) { g.globalAlpha = rv; for (const a of all) across(turned(a.ans.p, turn), turned(a.ans.q, turn), a.colour, 3.5); g.globalAlpha = 1; }
      return;
    }
    const p = turned(R.ans.p, turn), q = turned(R.ans.q, turn), len = dist(p, q), n = [-(q[1] - p[1]) / len, (q[0] - p[0]) / len], gap = .05 * rv;
    const one = outlines.map(o => clipHalf(o, p, n)), two = outlines.map(o => clipHalf(o, p, [-n[0], -n[1]]));
    solid(one, CREAM, n[0] * gap, n[1] * gap); solid(two, CORAL, -n[0] * gap, -n[1] * gap);
    across(p, q, GOLD, 2, [10, 8]);
    g.globalAlpha = rv;
    const c1 = centroid(one[0]), c2 = centroid(two[0]);
    label(R.res.a.toFixed(1) + '%', c1[0] + n[0] * .14, c1[1] + n[1] * .14, CREAM);
    label(R.res.b.toFixed(1) + '%', c2[0] - n[0] * .14, c2[1] - n[1] * .14, CORAL);
    g.globalAlpha = 1;
  },
  centre(now, rv) {
    shape(R.spec.pts, CREAM);
    const cross = (m, colour) => { for (const [dx, dy] of [[1, 0], [0, 1]]) seg([m[0] - dx * .07, m[1] - dy * .07], [m[0] + dx * .07, m[1] + dy * .07], colour, 2.5); dot(m, 3.5, colour); };
    const all = everyone(), m = R.phase === 'done' ? R.ans && R.ans.p : R.mark;
    if (R.phase === 'done') {
      const c = centroid(R.spec.pts);
      g.globalAlpha = rv;
      if (m && !all) seg(m, c, CORAL, 2, [4, 4]);
      g.beginPath(); g.arc(X(c[0]), Y(c[1]), 9, 0, TAU); stroke(DEEP, 3);
      dot(c, 3, DEEP);
      g.globalAlpha = 1;
    }
    if (all) for (const a of all) { cross(a.ans.p, DEEP); g.beginPath(); g.arc(X(a.ans.p[0]), Y(a.ans.p[1]), 7, 0, TAU); g.fillStyle = a.colour; g.fill(); stroke(DEEP, 2); }
    else if (m) cross(m, CORAL);
  },
  clock(now, rv) {
    const s = R.spec, done = R.phase === 'done', all = everyone();
    const t = done ? (R.ans ? R.ans.t : 0) : R.t0 ? (now - R.t0) / 1000 : 0;
    const seen = done ? rv : clamp(1 - (t - s.hide) / .4, 0, 1);
    g.beginPath(); g.arc(X(0), Y(0), S * .6, 0, TAU); stroke('rgba(246,236,210,.16)', 10);
    if (all) {
      // once round the ring is the time asked for: the gold mark at the top is dead on
      seg([0, -.68], [0, -.52], GOLD, 4);
      g.globalAlpha = rv;
      for (const a of all) { const at = -Math.PI / 2 + TAU * a.ans.t / s.target; g.beginPath(); g.arc(X(Math.cos(at) * .6), Y(Math.sin(at) * .6), 9, 0, TAU); g.fillStyle = a.colour; g.fill(); stroke(DEEP, 2.5); }
      g.globalAlpha = 1;
      text(s.target + '.00', 0, 0, S * .3, GOLD, 900);
      return;
    }
    if (seen > 0) {
      g.globalAlpha = seen;
      g.beginPath(); g.arc(X(0), Y(0), S * .6, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(t / s.target, 1)); stroke(done ? GOLD : CREAM, 10);
      text(t.toFixed(2), 0, 0, S * .3, done ? GOLD : CREAM, 900);
      g.globalAlpha = 1;
    }
    if (seen < 1 && !done) { g.globalAlpha = 1 - seen; text('?.??', 0, 0, S * .3, DIM, 900); g.globalAlpha = 1; }
    text('Stop at ' + s.target + '.00', 0, .3, S * .075, DIM, 700);
  },
  square(now, rv) {
    const s = R.spec, all = everyone();
    g.save(); g.beginPath(); g.arc(X(0), Y(0), S * .95, 0, TAU); g.clip();
    for (let i = -8; i <= 8; i++) { const [a, b] = along(s.hatch, 2, [Math.sin(-s.hatch * RAD) * i * .22, Math.cos(s.hatch * RAD) * i * .22]); seg(a, b, 'rgba(246,236,210,.07)', 2); }
    g.restore();
    const mine = [0, 0], away = s.variant === 'parallel' ? [Math.sin(s.ref * RAD) * .38, -Math.cos(s.ref * RAD) * .38] : [0, 0];
    if (s.variant === 'parallel') { mine[0] = -away[0] * .6; mine[1] = -away[1] * .6; }
    if (s.variant === 'square' || s.variant === 'parallel') { const [a, b] = along(s.ref, .7, away); seg(a, b, CORAL, 6); }
    if (R.phase === 'done') { g.globalAlpha = rv; const [a, b] = along(s.target, .9, mine); seg(a, b, GOLD, 2, [8, 7]); g.globalAlpha = 1; }
    if (all) { for (const a of all) { const [p, q] = along(a.ans.angle, .7, mine); seg(p, q, a.colour, 4); dot(p, 6, a.colour); dot(q, 6, a.colour); } dot(mine, 4, DEEP); return; }
    const [a, b] = along(R.phase === 'done' ? R.ans.angle : R.angle, .7, mine);
    seg(a, b, CREAM, 6); dot(a, 9, CREAM); dot(b, 9, CREAM); dot(mine, 4, DEEP);
  },
  pour(now, rv) {
    const s = R.spec, done = R.phase === 'done', pouring = !done && R.t0, all = everyone();
    const level = all ? 0 : done ? R.res.level || 0 : pouring ? levelAfter(s, (now - R.t0) / 1000) : 0;
    const line = glass(s, level, pouring);
    const shown = done ? rv : pouring ? 0 : 1;
    if (shown > 0) { g.globalAlpha = shown; line(s.mark, done ? GOLD : CORAL, 3, [8, 6], true); g.globalAlpha = 1; }
    if (all) for (const a of all) line(levelAfter(s, a.ans.held), a.colour, 4);
    if (pouring && level >= 1) finish({ held: (now - R.t0) / 1000 });
  },
  free(now, rv) {
    const s = R.spec, all = everyone(), pts = R.phase === 'done' ? R.ans && R.ans.pts : R.pts;
    if (s.variant === 'line') { dot(s.a, 8, CORAL); dot(s.b, 8, CORAL); }
    else if (!pts && !all) { g.beginPath(); g.arc(X(0), Y(0), S * .55, 0, TAU); stroke('rgba(246,236,210,.1)', 2, [3, 9]); }
    if (R.phase === 'done') {
      g.globalAlpha = rv;
      if (s.variant === 'line') seg(s.a, s.b, GOLD, 2, [8, 7]);
      else if (!all && R.res.R) { g.beginPath(); g.arc(X(R.res.c[0]), Y(R.res.c[1]), R.res.R * S, 0, TAU); stroke(GOLD, 2, [8, 7]); }
      g.globalAlpha = 1;
    }
    if (all) for (const a of all) { path(a.ans.pts, 0, 0, false); stroke(a.colour, 3.5); }
    else if (pts && pts.length > 1) { path(pts, 0, 0, false); stroke(CREAM, 5); }
  },
};
function frame(now) {
  requestAnimationFrame(frame);
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  if (!R) return;
  if (room && R.phase === 'play') {
    const left = Math.ceil(ROUND_TIME - (now - R.t) / 1000);
    if (left !== R.left) { R.left = left; $('hRound').textContent = R.label + ' · ' + Math.max(0, left) + 's'; if (left <= 3 && left > 0) beep(440, .05); }
    if (left <= 0) return timeUp(now);
  }
  const t = R.phase === 'done' ? Math.min(1, (now - R.doneAt) / 450) : 0;
  DRAW[R.spec.kind](now, 1 - (1 - t) ** 3);
}
resize();
requestAnimationFrame(frame);
show('menu');

if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {});
