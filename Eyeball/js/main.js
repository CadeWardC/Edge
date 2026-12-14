// Eyeball: the screen. The rules of each minigame are in games.js; this file draws a round, takes the
// player's answer with a thumb, shows how close it was, and keeps the scores.
import { KINDS, TITLES, rng, makeRound, dealRun, scoreRound, clipHalf, centroid, levelAfter, glassWidth, today, dayNumber, rating } from './games.js';

const $ = id => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d');
const CREAM = '#f6ecd2', GOLD = '#ffd23f', CORAL = '#ff6b5e', DIM = '#a9c7bd', DEEP = '#082621', WATER = '#5cc8ff';
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const PER_GAME = KINDS.length, PRACTICE_SET = 10;

// ---- what is kept on the phone ----
const KEY = 'eyeball.v1';
const store = Object.assign({ best: 0, sound: true, daily: null, practice: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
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
  const low = H <= 520, top = low ? 44 : 124, bottom = low ? 16 : 150, side = low ? 170 : 10;
  S = Math.max(60, Math.min(W - side * 2, H - top - bottom, 620)) / 2;
  CX = W / 2; CY = top + (H - top - bottom) / 2;
}
addEventListener('resize', resize); resize();
const X = u => CX + u * S, Y = v => CY + v * S;
const toBoard = e => [(e.clientX - CX) / S, (e.clientY - CY) / S];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- a game ----
let run = null; // { mode: 'play' | 'daily' | 'practice', rounds, scores, i, kind, deal }
let R = null;   // the round on the board: { spec, phase: 'play' | 'done', res, ... }
const screens = ['menu', 'practice', 'end', 'help'];
function show(name) {
  for (const s of screens) $(s).hidden = s !== name;
  for (const id of ['hud', 'prompt', 'foot']) $(id).hidden = name !== null;
  if (name === 'menu') refreshMenu();
}
function start(mode, kind) {
  if (mode === 'practice') { const r = rng((Math.random() * 2 ** 32) >>> 0); run = { mode, kind, scores: [], i: 0, deal: () => makeRound(kind, r) }; }
  else { const date = today(); run = { mode, date, rounds: dealRun(mode === 'daily' ? 'daily:' + date : String(Math.random())), scores: [], i: 0 }; }
  show(null); begin();
}
const PROMPTS = {
  halve: s => `One straight swipe. Cut the ${s.name} into two equal pieces.`,
  centre: () => 'Tap its balance point. Drag anywhere to nudge, then lock in.',
  clock: s => `Stop the clock at exactly ${s.target}.00 seconds. It hides after a moment.`,
  square: s => ({ level: 'Drag to turn the line until it is dead level.', upright: 'Drag to turn the line until it is bolt upright.', square: 'Drag to turn your line square to the red one: a right angle.', parallel: 'Drag to turn your line until it runs alongside the red one.' })[s.variant],
  pour: () => 'Hold to pour up to the line. It hides when you start. One go.',
  free: s => s.variant === 'circle' ? 'Draw a circle in one stroke. Big, round and closed.' : 'Draw a straight line from one dot to the other.',
};
function begin() {
  const spec = run.mode === 'practice' ? run.deal() : run.rounds[run.i];
  R = { spec, phase: 'play', angle: spec.start };
  $('hRound').textContent = run.mode === 'practice' ? 'Practice ' + (run.i + 1) : (run.mode === 'daily' ? 'Daily ' : 'Round ') + (run.i + 1) + ' of ' + PER_GAME;
  showTotal();
  $('pTitle').textContent = TITLES[spec.kind];
  say(PROMPTS[spec.kind](spec));
  $('res').hidden = true;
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
  halve: r => r.a.toFixed(1) + ' / ' + r.b.toFixed(1),
  centre: r => r.off < .02 ? 'Dead centre' : 'Off by ' + Math.round(r.off * 50) + '% of its width',
  clock: (r, s) => (s.target + r.diff).toFixed(2) + ' s, ' + (Math.abs(r.diff) < .005 ? 'dead on' : Math.abs(r.diff).toFixed(2) + (r.diff > 0 ? ' late' : ' early')),
  square: r => Math.abs(r.off) < .05 ? 'Dead on' : Math.abs(r.off).toFixed(1) + '° off',
  pour: r => r.spilled ? 'Spilled!' : Math.abs(r.diff) < .005 ? 'To the line' : Math.round(Math.abs(r.diff) * 100) + '% ' + (r.diff > 0 ? 'over' : 'short'),
  free: r => (r.open ? 'Not closed, ' : '') + (r.wobble * 100).toFixed(1) + '% wobble',
};
// Mark an answer. An answer that is no attempt (see scoreRound) is handed back with a word of why.
function finish(ans, whyNot) {
  const res = scoreRound(R.spec, ans);
  if (!res) { say(whyNot, true); return false; }
  Object.assign(R, { phase: 'done', ans, res, doneAt: performance.now() });
  run.scores.push(res.score); showTotal(); chime(res.score);
  $('rScore').textContent = res.score; $('rDetail').textContent = DETAIL[R.spec.kind](res, R.spec);
  $('res').hidden = false; say('');
  const act = $('act'); act.hidden = false; act.disabled = false;
  act.textContent = run.mode !== 'practice' && run.i === PER_GAME - 1 ? 'See the total' : 'Next';
  if (run.mode === 'practice' && run.scores.length % PRACTICE_SET === 0) {
    const avg = Math.round(run.scores.slice(-PRACTICE_SET).reduce((a, b) => a + b, 0) / PRACTICE_SET);
    if (avg > (store.practice[run.kind] || 0)) { store.practice[run.kind] = avg; save(); $('rDetail').textContent += `. New best over ${PRACTICE_SET}: ${avg}`; }
  }
  return true;
}
function next() {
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
  show('end');
}
function refreshMenu() {
  const d = store.daily && store.daily.date === today() ? store.daily : null;
  $('mDaily').textContent = d ? `Today's six: ${d.scores.reduce((a, b) => a + b, 0)} / ${PER_GAME * 100}` : "Today's six";
  $('mBest').textContent = store.best ? 'Best: ' + store.best + ' / ' + PER_GAME * 100 : '';
  $('mSound').textContent = store.sound ? 'Sound on' : 'Sound off';
}

// ---- buttons ----
$('mPlay').onclick = () => start('play');
$('mDaily').onclick = () => { const d = store.daily; if (d && d.date === today()) showEnd({ mode: 'daily', ...d }); else start('daily'); };
$('mPractice').onclick = () => {
  $('kinds').innerHTML = KINDS.map(k => `<button data-kind="${k}">${TITLES[k]}<small>${store.practice[k] ? 'Best ' + store.practice[k] : 'Not tried'}</small></button>`).join('');
  show('practice');
};
$('kinds').onclick = e => { const b = e.target.closest('button'); if (b) start('practice', b.dataset.kind); };
$('prBack').onclick = $('hBack').onclick = $('eMenu').onclick = () => show('menu');
$('mHelp').onclick = () => show('help');
$('mSound').onclick = () => { store.sound = !store.sound; save(); refreshMenu(); beep(660); };
$('quit').onclick = () => { R = null; run = null; show('menu'); };
$('eAgain').onclick = () => start('play');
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
let swallow = false;
$('act').addEventListener('pointerdown', e => { if (R && R.phase === 'play' && R.spec.kind === 'clock') { e.preventDefault(); swallow = true; clockPress(); } });
$('act').addEventListener('click', () => {
  if (swallow) { swallow = false; return; }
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
    up() { if (dist(R.p, R.q) > .2 && finish({ p: R.p, q: R.q }, 'That missed. Cut right through it.')) return; R.p = R.q = null; },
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
    up() { if (!finish({ pts: R.pts }, R.spec.variant === 'circle' ? 'Too small to judge. Draw it bigger.' : 'Too short. Go from dot to dot.')) R.pts = null; },
  },
};
let finger = null;
cv.addEventListener('pointerdown', e => {
  if (!R || R.phase !== 'play' || finger !== null) return;
  finger = e.pointerId; cv.setPointerCapture(finger);
  TOUCH[R.spec.kind]?.down?.(toBoard(e));
});
cv.addEventListener('pointermove', e => { if (e.pointerId === finger && R && R.phase === 'play') TOUCH[R.spec.kind]?.move?.(toBoard(e)); });
const lift = e => { if (e.pointerId !== finger) return; finger = null; if (R && R.phase === 'play') TOUCH[R.spec.kind]?.up?.(toBoard(e)); };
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

const DRAW = {
  halve(now, rv) {
    const s = R.spec;
    if (R.phase === 'play') {
      shape(s.pts, CREAM);
      if (R.p && dist(R.p, R.q) > .02) across(R.p, R.q, GOLD, 3, [10, 8]);
      return;
    }
    const { p } = R.ans, n = R.res.n, gap = .05 * rv;
    const one = clipHalf(s.pts, p, n), two = clipHalf(s.pts, p, [-n[0], -n[1]]);
    shape(one, CREAM, n[0] * gap, n[1] * gap); shape(two, CORAL, -n[0] * gap, -n[1] * gap);
    across(p, R.ans.q, GOLD, 2, [10, 8]);
    g.globalAlpha = rv;
    const c1 = centroid(one), c2 = centroid(two);
    label(R.res.a.toFixed(1) + '%', c1[0] + n[0] * .14, c1[1] + n[1] * .14, CREAM);
    label(R.res.b.toFixed(1) + '%', c2[0] - n[0] * .14, c2[1] - n[1] * .14, CORAL);
    g.globalAlpha = 1;
  },
  centre(now, rv) {
    shape(R.spec.pts, CREAM);
    const m = R.phase === 'done' ? R.ans.p : R.mark;
    if (R.phase === 'done') {
      g.globalAlpha = rv;
      seg(m, R.res.c, CORAL, 2, [4, 4]);
      g.beginPath(); g.arc(X(R.res.c[0]), Y(R.res.c[1]), 9, 0, TAU); stroke(DEEP, 3);
      dot(R.res.c, 3, DEEP);
      g.globalAlpha = 1;
    }
    if (m) {
      for (const [dx, dy] of [[1, 0], [0, 1]]) seg([m[0] - dx * .07, m[1] - dy * .07], [m[0] + dx * .07, m[1] + dy * .07], CORAL, 2.5);
      dot(m, 3.5, CORAL);
    }
  },
  clock(now, rv) {
    const s = R.spec, t = R.phase === 'done' ? R.ans.t : R.t0 ? (now - R.t0) / 1000 : 0;
    const seen = R.phase === 'done' ? rv : clamp(1 - (t - s.hide) / .4, 0, 1);
    g.beginPath(); g.arc(X(0), Y(0), S * .6, 0, TAU); stroke('rgba(246,236,210,.16)', 10);
    if (seen > 0) {
      g.globalAlpha = seen;
      const end = R.phase === 'done' ? Math.min(t / s.target, 2) : t / s.target;
      g.beginPath(); g.arc(X(0), Y(0), S * .6, -Math.PI / 2, -Math.PI / 2 + TAU * (end % 1 || (end >= 1 ? 1 : 0))); stroke(R.phase === 'done' ? GOLD : CREAM, 10);
      text(t.toFixed(2), 0, 0, S * .3, R.phase === 'done' ? GOLD : CREAM, 900);
      g.globalAlpha = 1;
    }
    if (seen < 1 && R.phase === 'play') { g.globalAlpha = 1 - seen; text('?.??', 0, 0, S * .3, DIM, 900); g.globalAlpha = 1; }
    text('Stop at ' + s.target + '.00', 0, .3, S * .075, DIM, 700);
  },
  square(now, rv) {
    const s = R.spec;
    g.save(); g.beginPath(); g.arc(X(0), Y(0), S * .95, 0, TAU); g.clip();
    for (let i = -8; i <= 8; i++) { const [a, b] = along(s.hatch, 2, [Math.sin(-s.hatch * RAD) * i * .22, Math.cos(s.hatch * RAD) * i * .22]); seg(a, b, 'rgba(246,236,210,.07)', 2); }
    g.restore();
    const mine = [0, 0], away = s.variant === 'parallel' ? [Math.sin(s.ref * RAD) * .38, -Math.cos(s.ref * RAD) * .38] : [0, 0];
    if (s.variant === 'parallel') { mine[0] = -away[0] * .6; mine[1] = -away[1] * .6; }
    if (s.variant === 'square' || s.variant === 'parallel') { const [a, b] = along(s.ref, .7, away); seg(a, b, CORAL, 6); }
    if (R.phase === 'done') { g.globalAlpha = rv; const [a, b] = along(s.target, .9, mine); seg(a, b, GOLD, 2, [8, 7]); g.globalAlpha = 1; }
    const [a, b] = along(R.phase === 'done' ? R.ans.angle : R.angle, .7, mine);
    seg(a, b, CREAM, 6); dot(a, 9, CREAM); dot(b, 9, CREAM); dot(mine, 4, DEEP);
  },
  pour(now, rv) {
    const s = R.spec, top = -.72, bottom = .72, wide = .42, yOf = h => bottom - h * (bottom - top);
    const pouring = R.phase === 'play' && R.t0;
    const level = R.phase === 'done' ? R.res.level : pouring ? levelAfter(s, (now - R.t0) / 1000) : 0;
    const side = (to, sign) => Array.from({ length: 21 }, (_, i) => { const h = to * i / 20; return [sign * wide * glassWidth(s.glass, h), yOf(h)]; });
    if (level > 0) { path([...side(level, -1), ...side(level, 1).reverse()]); g.fillStyle = WATER; g.fill(); }
    if (pouring) seg([0, -.98], [0, yOf(level)], WATER, 7);
    path([...side(1, -1).reverse(), ...side(1, 1)], 0, 0, false); stroke(CREAM, 5);
    const shown = R.phase === 'done' ? rv : pouring ? 0 : 1;
    if (shown > 0) {
      g.globalAlpha = shown;
      const w = wide * glassWidth(s.glass, s.mark), y = yOf(s.mark), colour = R.phase === 'done' ? GOLD : CORAL;
      seg([-w - .1, y], [w + .1, y], colour, 3, [8, 6]);
      path([[-w - .2, y - .045], [-w - .12, y], [-w - .2, y + .045]]); g.fillStyle = colour; g.fill();
      g.globalAlpha = 1;
    }
    if (pouring && level >= 1) finish({ held: (now - R.t0) / 1000 });
  },
  free(now, rv) {
    const s = R.spec, pts = R.phase === 'done' ? R.ans.pts : R.pts;
    if (s.variant === 'line') { dot(s.a, 8, CORAL); dot(s.b, 8, CORAL); }
    else if (!pts) { g.beginPath(); g.arc(X(0), Y(0), S * .55, 0, TAU); stroke('rgba(246,236,210,.1)', 2, [3, 9]); }
    if (R.phase === 'done') {
      g.globalAlpha = rv;
      if (s.variant === 'line') seg(s.a, s.b, GOLD, 2, [8, 7]);
      else { g.beginPath(); g.arc(X(R.res.c[0]), Y(R.res.c[1]), R.res.R * S, 0, TAU); stroke(GOLD, 2, [8, 7]); }
      g.globalAlpha = 1;
    }
    if (pts && pts.length > 1) { path(pts, 0, 0, false); stroke(CREAM, 5); }
  },
};
function frame(now) {
  requestAnimationFrame(frame);
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H);
  if (!R) return;
  const t = R.phase === 'done' ? Math.min(1, (now - R.doneAt) / 450) : 0;
  DRAW[R.spec.kind](now, 1 - (1 - t) ** 3);
}
requestAnimationFrame(frame);
show('menu');

if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {});
