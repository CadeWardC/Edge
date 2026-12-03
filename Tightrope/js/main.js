// Menus, controls, the game loop, and who runs the show: this device (alone or as host) or another one.
// Every device walks its own walker and tells the others where it is. The host also walks the computer's
// walkers, decides when an act is over and keeps the points.
import * as S from './sim.js';
import { makeBot, botInput } from './bot.js';
import { draw, fit, COLORS } from './render.js';
import { hostRoom, joinRoom, makeCode } from './net.js';
import { makeChat, clean, tooSoon } from './chat.js';

const $ = id => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d');
const params = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem('tightrope-' + k); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tightrope-' + k, v); } catch { /* private mode */ } },
};
const { clamp } = S;
const ORD = ['1st', '2nd', '3rd', '4th'];
const BOTS = ['Pip', 'Dot', 'Zam'];
const SKILLS = { 0: [], 1: [.55], 2: [.4, .7], 3: [.35, .55, .75] };

let mode = 'menu';            // menu (the computer walks behind it) | solo | host | client
let run = null;               // the show: { seed, daily, together, roster, ws, pts, time, n }
let race = null;              // the act under way: { C, t, bots, over }
let phase = 'race';           // race | after (results and props) | over (the show has ended)
let me = 0, paused = false, acc = 0, tick = 0, last = performance.now(), snap = true;
let room = null, conn = null, code = '', nextId = 1, lobby = [], ready = [], afterTimer = 0, picked = false;
let ptr = null, autoBot = null;
let teamMode = false, votes = {};   // the host's choice in the lobby: one walker for everybody; and who chose which prop
const keys = new Set();
const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

// ---------- screens ----------
const SCREENS = ['menu', 'lobby', 'help', 'after', 'pause', 'over'];
let helpBack = 'menu';
function screen(id) { for (const s of SCREENS) $(s).hidden = s !== id; }
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 3200); }
function setMode(m) {
  mode = m; paused = false; acc = 0; ptr = null;
  document.body.classList.toggle('playing', m !== 'menu');
  $('hud').hidden = m === 'menu';
  if (m !== 'menu') { screen(null); if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); }
}
const authority = () => mode !== 'client';

// ---------- sound ----------
let ac = null, soundOn = store.get('sound', '1') === '1';
function beep(f, dur = .08, type = 'triangle', vol = .12, slide = 0) {
  if (!soundOn || mode === 'menu') return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  } catch { /* no audio on this device */ }
}
function fx(e) {
  if (e.k === 'fall') { beep(520, .7, 'sawtooth', .09, -420); if (e.line) toast('Your safety line caught you'); }
  else if (e.k === 'up') beep(330, .12, 'triangle', .08, 200);
  else if (e.k === 'bird') { beep(1500, .06, 'sine', .08, 500); setTimeout(() => beep(1800, .06, 'sine', .08, 400), 90); }
  else if (e.k === 'flew') beep(1200, .1, 'sine', .05, 700);
  else if (e.k === 'done') { beep(520, .12); setTimeout(() => beep(660, .12), 120); setTimeout(() => beep(880, .25), 240); }
}

// ---------- a show and its acts ----------
const newSeed = () => (params.get('seed') | 0) || ((Math.random() * 2 ** 31) | 0) || 1;
function startShow(seed, roster, mine, daily, together) {
  run = { seed, daily: !!daily, together: !!together, roster, ws: roster.map((p, i) => Object.assign(S.makeWalker(i, seed), { name: p.name })), pts: roster.map(() => 0), time: roster.map(() => 0), n: 0 };
  me = mine;
  const box = $('track'); box.textContent = '';
  roster.forEach((_, i) => { const d = document.createElement('i'); d.style.background = COLORS[i]; if (i === me) d.className = 'me'; box.append(d); });
}
function startAct(n) {
  run.n = n;
  for (const w of run.ws) { S.resetWalker(w); w.td = 0; w.tth = 0; }
  for (const p of lobby) p.inp = null;
  race = { C: S.makeCourse(run.seed, n, run.together), t: -S.LEAD, bots: run.roster.map((p, i) => p.bot ? makeBot(p.skill, S.mix(run.seed, 700 + n * 10 + i)) : null), over: false, count: '', gust: null };
  phase = 'race'; snap = true; ptr = null; tick = 0; acc = 0; picked = false; paused = false; clearTimeout(afterTimer);
  autoBot = params.has('bot') ? makeBot(+params.get('bot') || .7, 5) : null;
  $('hVenue').textContent = race.C.venue.name;
  $('hAct').textContent = `Act ${n + 1} of ${S.ACTS}` + (race.C.finale ? ' · double points' : '');
  if (mode !== 'menu') screen(null);
  if (mode === 'host') send({ k: 'act', n });
}
// The computer walks every rope behind the menu.
function attract() {
  const seed = ((Math.random() * 2 ** 31) | 0) || 1;
  setMode('menu');
  startShow(seed, [.5, .7, .6, .8].map((skill, i) => ({ name: '', bot: true, skill })), 1 + ((Math.random() * 2) | 0), false);
  startAct((Math.random() * S.ACTS) | 0);
  race.t = 0;
}
function makeRoster(people) {
  const bonus = Math.min(.15, (+store.get('wins', 0) || 0) * .02), skills = SKILLS[S.ROPES - people.length];
  return [...people.map(name => ({ name, bot: false })), ...skills.map((s, i) => ({ name: BOTS[skills.length === 1 ? 1 : skills.length === 2 ? i * 2 : i], bot: true, skill: s + bonus }))];
}
function startSolo(daily) {
  setMode('solo');
  startShow(daily ? today() : newSeed(), makeRoster([myName()]), 0, daily);
  startAct(0);
}
function startHosted() {
  // Together, everybody shares the first rope's walker and the computer walks the other three.
  const seed = newSeed(), tog = teamMode, roster = makeRoster(tog ? ['The troupe'] : lobby.map(p => p.name));
  lobby.forEach((p, i) => { p.slot = tog ? 0 : i; });
  setMode('host');
  for (const p of lobby) if (p.conn) p.conn.send({ k: 'show', seed, you: p.slot, tog, roster: roster.map(({ name, bot }) => ({ name, bot })) });
  startShow(seed, roster, 0, false, tog);
  startAct(0);
}
function leave() {
  if (conn) { const c = conn; conn = null; c.close(); }
  if (room) { for (const p of lobby) if (p.conn) p.conn.close(); room.close(); room = null; }
  lobby = []; clearTimeout(afterTimer); chat.sync();
  attract(); screen('menu'); menuText();
}

// The act is over: points, the computer's props, and on to the results.
function endAct() {
  const { ws, pts, time, n } = run, ord = S.order(ws), gain = ws.map(() => 0);
  ord.forEach((i, k) => { gain[i] = S.POINTS[k] * (race.C.finale ? 2 : 1); pts[i] += gain[i]; });
  ws.forEach((w, i) => { time[i] += w.st === 'done' ? w.fin : race.t; });
  const res = { k: 'end', n, ord, gain, pts: [...pts], time: [...time], fin: ws.map(w => w.st === 'done' ? +w.fin.toFixed(2) : 0), d: ws.map(w => Math.floor(w.d)) };
  if (n < S.ACTS - 1) run.roster.forEach((p, i) => { if (p.bot) { const o = S.offers(run.seed, n, i, ws[i].perks, lastOnPoints(pts, i) ? 4 : 3); if (o.length) S.addPerk(ws[i], o[0]); } });
  if (mode === 'host') send(res);
  showAfter(res);
}
const lastOnPoints = (pts, i) => pts.every((p, k) => k === i || p > pts[i] || (p === pts[i] && k < i));
const standing = (pts, time) => pts.map((_, i) => i).sort((a, b) => pts[b] - pts[a] || time[a] - time[b] || a - b);
function rows(box, list, res, final) {
  box.textContent = '';
  list.forEach((i, k) => {
    const d = document.createElement('div'), el = (tag, text) => { const e = document.createElement(tag); e.textContent = text; d.append(e); return e; };
    if (i === me) d.className = 'me';
    el('b', k + 1).style.textAlign = 'left'; el('i', '').style.background = COLORS[i]; el('span', run.roster[i].name);
    el('small', final ? Math.round(res.time[i]) + ' s' : res.fin[i] ? res.fin[i].toFixed(1) + ' s' : res.d[i] + ' m');
    el('em', final ? '' : '+' + res.gain[i]); el('b', res.pts[i]);
    box.append(d);
  });
}
function showAfter(res) {
  if (mode === 'menu') { attract(); return; }
  run.pts = res.pts; run.time = res.time; ptr = null; paused = false;
  const venue = race.C.venue.name;
  if (res.n >= S.ACTS - 1) { showOver(res); return; }
  phase = 'after'; ready = run.roster.map(p => p.bot); votes = {};
  const tog = run.together;
  $('aTitle').textContent = `Act ${res.n + 1} · ${venue}`;
  const place = res.ord.indexOf(me);
  $('aSub').textContent = (res.fin[me] ? `You were ${ORD[place]} across, in ${res.fin[me].toFixed(1)} s.` : `You got ${res.d[me]} m along the rope and came ${ORD[place]}.`) + ' Time or distance, points for the act, and the total:';
  rows($('aRows'), res.ord, res, false);
  const extra = lastOnPoints(res.pts, me), offer = S.offers(run.seed, res.n, me, run.ws[me].perks, extra ? 4 : 3), box = $('aCards');
  box.textContent = '';
  const hint = () => { $('aHint').textContent = picked ? (ready.every(Boolean) || mode === 'solo' ? '' : 'Waiting for the others to choose.') : (tog ? 'Everyone chooses. The troupe keeps the prop most of you choose.' : 'Choose a prop to keep for the rest of the show.') + (extra ? ' You are last on points, so you get four to choose from.' : ''); };
  for (const k of offer) {
    const b = document.createElement('button'), n = document.createElement('b'), d = document.createElement('span'), have = run.ws[me].perks[k] || 0;
    n.textContent = S.PERKS[k].name + (have ? `  (you have ${have})` : ''); d.textContent = S.PERKS[k].desc; b.append(n, d);
    b.onclick = () => {
      if (picked) return;
      picked = true; b.classList.add('on'); beep(660, .12, 'triangle', .09, 300);
      for (const o of box.children) o.disabled = true;
      // A shared walker's prop is settled by the host once everyone has chosen.
      if (tog) { hint(); if (conn) conn.send({ k: 'ready', n: res.n, pick: k }); else { votes[0] = k; tally(); } return; }
      S.addPerk(run.ws[me], k); ready[me] = true; hint();
      if (conn) conn.send({ k: 'ready', n: res.n }); else nextAct();
    };
    box.append(b);
  }
  hint(); screen('after');
  if (!offer.length) { picked = true; ready[me] = true; hint(); if (conn && !tog) conn.send({ k: 'ready', n: res.n }); }
  // Nobody is kept waiting for long by a player who does not choose.
  if (mode === 'host') afterTimer = setTimeout(() => { if (phase !== 'after') return; if (run.together) tally(true); if (phase === 'after') startAct(run.n + 1); }, 30000);
  if (authority() && !offer.length) nextAct();
}
// Together: once every player has chosen (or time is up), the troupe takes the prop most of them chose.
function tally(force) {
  if (!run || !run.together || phase !== 'after' || !authority() || ready[0]) return;
  if (!force && !lobby.every(p => votes[p.id])) return;
  const best = S.chosen(S.offers(run.seed, run.n, 0, run.ws[0].perks, lastOnPoints(run.pts, 0) ? 4 : 3), lobby.map(p => votes[p.id]));
  if (best && S.addPerk(run.ws[0], best)) { send({ k: 'prop', n: run.n, p: best }); if (lobby.length > 1) toast('The troupe takes the ' + S.PERKS[best].name.toLowerCase()); }
  ready[0] = true; nextAct();
}
function nextAct() { if (authority() && phase === 'after' && ready.every(Boolean)) startAct(run.n + 1); }
function showOver(res) {
  phase = 'over';
  const list = standing(res.pts, res.time), won = list[0] === me, place = list.indexOf(me);
  $('oTitle').textContent = won ? 'You are the star of the show' : `${run.roster[list[0]].name} is the star of the show`;
  $('oSub').textContent = `You came ${ORD[place]} with ${res.pts[me]} points. Total time and points:`;
  rows($('oRows'), list, res, true);
  if (won) store.set('wins', (+store.get('wins', 0) || 0) + 1);
  const key = run.daily ? 'daily-' + today() : 'best', old = +store.get(key, 0) || 0;
  if (res.pts[me] > old) store.set(key, res.pts[me]);
  $('oBest').textContent = (res.pts[me] > old ? (run.daily ? 'Your best on today\'s show.' : 'Your best show yet.') : `Your best: ${old} points` + (run.daily ? ' today' : '')) + (mode === 'client' ? '  ·  Waiting for the host to start another.' : '');
  $('oAgain').hidden = mode === 'client';
  if (won) { beep(520, .15); setTimeout(() => beep(660, .15), 150); setTimeout(() => beep(780, .15), 300); setTimeout(() => beep(1040, .4), 450); }
  screen('over');
}

// ---------- chat ----------
// A line goes to the host, who passes it on to everybody with the name and colour of whoever said it.
const chat = makeChat({
  place: { top: 'calc(max(8px, env(safe-area-inset-top)) + 84px)', right: 'max(12px, env(safe-area-inset-right))' },
  active: () => !!(conn || room),
  send: text => { if (conn) conn.send({ k: 'chat', text }); else if (room && lobby[0]) said(lobby[0], text); },
});
function said(p, text) {
  text = clean(text);
  if (!text || tooSoon(p)) return;
  const m = { k: 'chat', name: p.name, c: COLORS[(mode === 'host' && !run.together ? p.slot : Math.max(0, lobby.indexOf(p))) % COLORS.length], text };
  send(m); chat.got(m);
}

// ---------- multiplayer: host ----------
const myName = () => ($('name').value.trim() || 'Walker').slice(0, 12);
function send(m) { for (const p of lobby) if (p.conn) p.conn.send(m); }
async function host() {
  $('mMsg').textContent = 'Opening a room…';
  code = makeCode();
  try { room = await hostRoom(code); } catch (e) { $('mMsg').textContent = 'Could not open a room: ' + (e.message || e.type || e); return; }
  $('mMsg').textContent = '';
  lobby = [{ id: 0, name: myName(), conn: null, slot: 0 }]; nextId = 1; teamMode = false;
  room.onconn = c => {
    if (mode !== 'menu' || lobby.length >= S.ROPES) { c.send({ k: 'no', why: mode !== 'menu' ? 'That show has already started.' : 'Every rope is taken.' }); setTimeout(() => c.close(), 300); return; }
    const p = { id: nextId++, name: 'Walker', conn: c, slot: -1 };
    lobby.push(p);
    c.ondata = m => fromPlayer(p, m);
    c.onclose = () => {
      if (!lobby.includes(p)) return;
      lobby = lobby.filter(o => o !== p);
      if (mode === 'host' && run && run.together) { toast(p.name + ' left the troupe'); tally(); }
      else if (mode === 'host' && run && run.roster[p.slot]) {
        // The computer takes over the rope of a player who leaves.
        const r = run.roster[p.slot], w = run.ws[p.slot];
        r.bot = true; r.skill = .55; ready[p.slot] = true;
        if (race) race.bots[p.slot] = makeBot(r.skill, S.mix(run.seed, 900 + p.slot));
        if (w.st === 'fall') w.back = Math.floor(w.d / S.POST) * S.POST;
        toast(p.name + ' left; the computer walks their rope');
        nextAct();
      } else sendLobby();
    };
    sendLobby();
  };
  sendLobby(); screen('lobby');
}
function fromPlayer(p, m) {
  if (!m || typeof m !== 'object') return;
  if (m.k === 'name') { if (mode === 'menu') { p.name = String(m.name || 'Walker').slice(0, 12); sendLobby(); } return; }
  if (m.k === 'chat') { said(p, m.text); return; }
  if (mode !== 'host' || !run || !run.roster[p.slot] || run.roster[p.slot].bot) return;
  if (run.together) {
    // Everybody is on one walker: players send what their thumb is doing, and which prop they would take.
    if (m.k === 'in' && phase === 'race' && m.n === run.n) p.inp = { go: !!m.go, u: clamp(+m.u || 0, -1, 1) };
    else if (m.k === 'ready' && phase === 'after' && m.n === run.n && typeof m.pick === 'string' && S.PERKS[m.pick]) { votes[p.id] = m.pick; tally(); }
    return;
  }
  if (m.k === 'w' && phase === 'race') { const r = S.report(m, race.C); if (r) heard(run.ws[p.slot], r); }
  else if (m.k === 'ready' && phase === 'after' && m.n === run.n) { ready[p.slot] = true; nextAct(); if (phase === 'after' && picked) $('aHint').textContent = 'Waiting for the others to choose.'; }
}
function sendLobby() {
  const players = lobby.map(({ id, name }) => ({ id, name }));
  for (const p of lobby) if (p.conn) p.conn.send({ k: 'lobby', players, you: p.id, code, tog: teamMode });
  drawLobby(players, 0, true, teamMode);
}
function drawLobby(players, you, hosting, tog) {
  $('lCode').textContent = code;
  const spare = S.ROPES - players.length;
  const what = tog ? 'Together: everyone balances one walker against the computer\'s three.' : 'Versus: a rope each. ' + (spare ? `The computer walks the other ${spare === 1 ? 'rope' : spare + ' ropes'}.` : 'Every rope is taken.');
  $('lHint').textContent = hosting ? (players.length < 2 ? 'Share this code. ' : '') + what : what + ' Waiting for the host to start.';
  $('lStart').hidden = !hosting; $('lMode').hidden = !hosting;
  $('lMode').textContent = tog ? 'Change to Versus' : 'Change to Together';
  const box = $('lPlayers'); box.textContent = '';
  players.forEach((p, i) => {
    const d = document.createElement('div'), dot = document.createElement('i'), s = document.createElement('small');
    dot.style.background = COLORS[i % 4]; d.append(dot, p.name); s.textContent = p.id === 0 ? 'host' : p.id === you ? 'you' : ''; d.append(s); box.append(d);
  });
}

// ---------- multiplayer: joining ----------
async function join() {
  code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('mMsg').textContent = 'Type the 4-letter code from the host.'; return; }
  $('mMsg').textContent = 'Looking for room ' + code + '…';
  let c;
  try { c = await joinRoom(code); } catch (e) { $('mMsg').textContent = e.message || 'Could not join.'; return; }
  $('mMsg').textContent = '';
  conn = c;
  c.ondata = m => {
    if (!m || typeof m !== 'object' || conn !== c) return;
    if (m.k === 'lobby') { if (mode === 'menu') { drawLobby(m.players, m.you, false, !!m.tog); screen('lobby'); } }
    else if (m.k === 'no') { conn = null; c.close(); screen('menu'); $('mMsg').textContent = m.why; }
    else if (m.k === 'chat') chat.got(m);
    else if (m.k === 'show' && Array.isArray(m.roster) && m.roster.length === S.ROPES) {
      setMode('client');
      startShow(m.seed | 0, m.roster.map(p => ({ name: String(p.name || '').slice(0, 12), bot: !!p.bot })), m.tog ? 0 : clamp(m.you | 0, 0, S.ROPES - 1), false, !!m.tog);
      race = null; phase = 'race';
    }
    else if (!run || mode !== 'client') return;
    else if (m.k === 'act' && m.n >= 0 && m.n < S.ACTS) startAct(m.n | 0);
    else if (m.k === 'r' && race && phase === 'race' && Array.isArray(m.w)) m.w.forEach((a, i) => { const r = (i !== me || run.together) && a && S.report({ n: m.n, d: a[0], th: a[1], st: a[2], fin: a[3], b: a[4], go: a[5] }, race.C); if (r && run.ws[i]) heard(run.ws[i], r); });
    else if (m.k === 'prop' && run.together && m.n === run.n && typeof m.p === 'string' && S.addPerk(run.ws[0], m.p)) toast('The troupe takes the ' + S.PERKS[m.p].name.toLowerCase());
    else if (m.k === 'end' && race && m.n === run.n && phase === 'race' && [m.ord, m.gain, m.pts, m.time, m.fin, m.d].every(a => Array.isArray(a) && a.length === S.ROPES)) showAfter(m);
  };
  c.onclose = () => { if (conn === c) { conn = null; toast('The host left'); leave(); } };
  c.send({ k: 'name', name: myName() });
}
// What another device says about its walker. The walker glides to where it says it is.
function heard(w, r) {
  w.td = r.d; w.tth = r.th; w.v = r.go ? S.SPEED : 0; w.bird = r.bird ? { s: r.bird } : null;
  const shared = run.together && w === run.ws[me];   // on the other phones a shared walker is only heard of, so its sounds are made here
  if (r.st === 'fall' && w.st !== 'fall') { w.st = 'fall'; w.ft = S.FALL_T; w.fs = Math.sign(r.th) || 1; w.falls++; w.back = Math.floor(w.d / S.POST) * S.POST; if (shared) fx({ k: 'fall' }); }
  else if (r.st === 'walk' && w.st !== 'walk') { w.st = 'walk'; w.d = r.d; w.th = r.th; }
  else if (r.st === 'done' && w.st !== 'done') { w.st = 'done'; w.fin = r.fin; w.d = r.d; w.th = 0; w.v = 0; if (shared) fx({ k: 'done' }); }
}
function glide(w) {
  if (w.st === 'fall') { w.ft = Math.max(.01, w.ft - S.DT); return; }
  if (w.st !== 'walk') return;
  w.d = Math.abs(w.td - w.d) > 8 ? w.td : w.d + (w.td - w.d) * .15;
  w.th += (w.tth - w.th) * .25;
}
const wire = w => [+w.d.toFixed(2), +w.th.toFixed(3), w.st === 'fall' ? 1 : w.st === 'done' ? 2 : 0, w.st === 'done' ? +w.fin.toFixed(3) : 0, w.bird ? w.bird.s : 0, w.v > .3 ? 1 : 0];

// ---------- what the player does ----------
const live = () => mode !== 'menu' && phase === 'race' && !paused && race;
const reach = () => clamp(innerWidth * .2, 50, 90);
cv.addEventListener('pointerdown', e => {
  if (!live() || ptr) return;
  ptr = { id: e.pointerId, x0: e.clientX, x: e.clientX, y: e.clientY };
  try { cv.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
  e.preventDefault();
});
cv.addEventListener('pointermove', e => {
  if (!ptr || ptr.id !== e.pointerId) return;
  // A thumb that has gone past the end of its travel drags the middle along, so turning back counts at once.
  const R = reach(); ptr.x = e.clientX; ptr.x0 = clamp(ptr.x0, ptr.x - R, ptr.x + R);
});
const lift = e => { if (ptr && ptr.id === e.pointerId) ptr = null; };
cv.addEventListener('pointerup', lift);
cv.addEventListener('pointercancel', lift);
cv.addEventListener('contextmenu', e => e.preventDefault());
const KEYS = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ' ': 'u' };
addEventListener('keydown', e => { if (KEYS[e.key] && live() && e.target.tagName !== 'INPUT') { keys.add(KEYS[e.key]); e.preventDefault(); } });
addEventListener('keyup', e => keys.delete(KEYS[e.key]));
addEventListener('blur', () => { keys.clear(); ptr = null; });
function myInput(w) {
  if (autoBot) return botInput(autoBot, w, race.C, race.t);
  if (ptr) return { go: true, u: (ptr.x - ptr.x0) / reach() };
  if (keys.size) return { go: true, u: (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) };
  return { go: false, u: 0 };
}

// ---------- one sixtieth of a second ----------
function stepAll() {
  const { ws, roster } = run, { C } = race;
  race.t += S.DT; tick++;
  ws.forEach((w, i) => {
    if (i === me && mode !== 'menu' && run.together && mode === 'client') glide(w);   // the host walks the shared walker
    else if (i === me && mode !== 'menu') {
      const mine = myInput(w);
      S.step(w, run.together ? S.together([mine, ...lobby.filter(p => p.conn).map(p => p.inp)]) : mine, C, race.t);
      for (const e of w.ev) fx(e);
    }
    else if (authority() && roster[i].bot) S.step(w, botInput(race.bots[i], w, C, race.t), C, race.t);
    else glide(w);
    w.ev.length = 0;
  });
  if (tick % (run.together ? 2 : 4) === 0) {
    if (mode === 'client' && conn && run.together) { const a = myInput(ws[me]); conn.send({ k: 'in', n: run.n, go: a.go ? 1 : 0, u: +clamp(a.u, -1, 1).toFixed(2) }); }
    else if (mode === 'client' && conn) { const a = wire(ws[me]); conn.send({ k: 'w', n: run.n, d: a[0], th: a[1], st: a[2], fin: a[3], b: a[4], go: a[5] }); }
    else if (mode === 'host') send({ k: 'r', n: run.n, w: ws.map(wire) });
  }
  if (authority() && !race.over && S.actOver(ws, race.t)) { race.over = true; const r = race; setTimeout(() => { if (race === r && phase === 'race') endAct(); }, mode === 'menu' ? 2500 : 1400); }
}

// ---------- heads-up display ----------
function text(el, s) { if (el.textContent !== s) el.textContent = s; }
function hud() {
  const { ws } = run, w = ws[me], t = race.t, C = race.C;
  const place = S.order(ws).indexOf(me);
  text($('place'), t < 0 ? '' : ORD[place]);
  [...$('track').children].forEach((d, i) => { d.style.left = (ws[i].d / C.L * 100).toFixed(1) + '%'; });
  const c = t < 0 ? String(Math.min(3, Math.ceil(-t))) : t < .9 ? 'GO!' : '';
  if (c !== race.count) { race.count = c; $('count').hidden = !c; text($('count'), c); if (c) beep(c === 'GO!' ? 880 : 440, c === 'GO!' ? .35 : .12); }
  const g = S.gustNear(C, t);
  if (g !== race.gust) { race.gust = g; if (g && w.st === 'walk') beep(160, 1.1, 'sine', .07, 260); }
  let tip = '';
  if (w.st === 'done') { const first = Math.min(...ws.filter(o => o.st === 'done').map(o => o.fin)); tip = `Across in ${w.fin.toFixed(1)} s` + (race.over ? '' : `  ·  the others have ${Math.max(0, Math.ceil(first + S.WAIT - t))} s`); }
  else if (w.st === 'fall') tip = w.back === w.d ? 'Caught by your safety line' : 'Climbing back up at ' + (w.back ? `the ${w.back} m post` : 'the start');
  else if (run.n === 0 && t < 9 && !w.falls) tip = run.together && mode !== 'solo' ? 'One walker for all of you  ·  it walks while half of you hold  ·  your shifts are averaged' : 'Hold to walk  ·  slide your thumb to balance  ·  let go to steady yourself';
  else { const first = ws.filter(o => o.st === 'done'); if (first.length && !race.over) tip = `${Math.max(0, Math.ceil(Math.min(...first.map(o => o.fin)) + S.WAIT - t))} s left to get across`; }
  text($('tip'), tip); $('tip').style.opacity = tip ? 1 : 0;
}

// ---------- loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  fit(cv);
  if (race && phase === 'race' && !(paused && mode === 'solo')) {
    acc += dt;
    for (let n = 0; acc >= S.DT && n < 6 && phase === 'race'; n++) { acc -= S.DT; stepAll(); }
    if (acc > S.DT * 6) acc = 0;
  }
  if (!race) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#161225'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  const R = reach();
  draw(ctx, {
    C: race.C, t: race.t, me, snap,
    walkers: run.ws.map(w => ({ d: w.d, th: w.th, st: w.st, ft: w.ft, fs: w.fs, v: w.v, back: w.back, bird: w.bird ? w.bird.s : 0, name: w.name, perks: w.perks, pre: race.t < 0 })),
    ptr: ptr && live() ? { x0: ptr.x0, y: ptr.y, R, u: clamp((ptr.x - ptr.x0) / R, -1, 1) } : null,
  }, dt);
  snap = false;
  if (mode !== 'menu') hud();
}

// ---------- buttons ----------
function menuText() {
  const wins = +store.get('wins', 0) || 0, best = +store.get('best', 0) || 0, day = +store.get('daily-' + today(), 0) || 0;
  $('mBest').textContent = [wins ? `Shows won ${wins}` : '', best ? `best show ${best} points` : '', day ? `today's show ${day} points` : ''].filter(Boolean).join('  ·  ');
  $('mSound').textContent = soundOn ? 'Sound on' : 'Sound off';
}
$('name').value = store.get('name', '');
$('name').onchange = () => store.set('name', $('name').value.trim().slice(0, 12));
$('mSolo').onclick = () => startSolo(false);
$('mDaily').onclick = () => startSolo(true);
$('mHost').onclick = host;
$('mJoin').onclick = join;
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
$('mSound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn ? '1' : '0'); menuText(); };
$('mHelp').onclick = () => { helpBack = 'menu'; screen('help'); };
$('pHelp').onclick = () => { helpBack = 'pause'; screen('help'); };
$('hClose').onclick = () => screen(helpBack);
$('lBack').onclick = leave;
$('lStart').onclick = startHosted;
$('lMode').onclick = () => { teamMode = !teamMode; sendLobby(); };
function pause() { if (phase !== 'race' || mode === 'menu') return; paused = true; ptr = null; keys.clear(); $('pTitle').textContent = mode === 'solo' ? 'Paused' : 'The show goes on'; screen('pause'); }
$('pauseBtn').onclick = pause;
$('pResume').onclick = () => { paused = false; if (phase === 'race') screen(null); };
$('pQuit').onclick = leave;
$('oMenu').onclick = leave;
$('oAgain').onclick = () => { if (mode === 'host') startHosted(); else startSolo(run.daily); };
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo') pause(); });
addEventListener('pagehide', () => { if (conn) conn.close(); if (room) room.close(); });
{ const ver = new URL(import.meta.url).searchParams.get('v'); $('mVer').textContent = 'Version ' + (ver ? ver.slice(0, 7) : 'dev'); }

attract(); screen('menu'); menuText();
requestAnimationFrame(frame);
