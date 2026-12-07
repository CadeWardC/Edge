// Menus, controls, the game loop, and who runs the climb: this device (alone or as host) or another one.
import * as S from './sim.js';
import { makeBot, botStep } from './bot.js';
import { draw, fit, burst, pop, COLORS } from './render.js';
import { hostRoom, joinRoom, makeCode } from './net.js';
import { makeChat, clean, tooSoon } from './chat.js';

const $ = id => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d');
const params = new URLSearchParams(location.search);
const store = {
  get(k, d) { try { const v = localStorage.getItem('belay-' + k); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('belay-' + k, v); } catch { /* private mode */ } },
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

let mode = 'menu';            // menu (bots climb behind it) | solo | host | client
let sim = null, view = null, world = null, bot = makeBot();
let me = 0, paused = false, acc = 0, tick = 0, last = performance.now();
let room = null, conn = null, code = '', nextId = 1, lobby = [], evBuf = [], snaps = [];
let shownCamp = 0, overShown = false, perksShown = '', goalsShown = '', zoneShown = 0, niceT = -99, bestM = +store.get('best', 0) || 0, daily = false;
// Climbing alone: beside a computer partner ('cpu'), or with two climbers, one for each thumb ('two').
let style = store.get('style', 'cpu') === 'two' ? 'two' : 'cpu';
const CPU_NAMES = ['Moss', 'Juno', 'Piper'], cpuName = id => CPU_NAMES[(id - S.CPU) % CPU_NAMES.length];
const ZONE_NAMES = [[32, 'Granite'], [72, 'Blue ice'], [120, 'The dark']];
// The daily climb is one wall for everybody, new each day, with a best of its own.
const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const bestKey = () => daily ? 'daily-' + today() : 'best';
const aims = new Map();

// ---------- screens ----------
const SCREENS = ['menu', 'lobby', 'help', 'camp', 'pause', 'over'];
let helpBack = 'menu';
function show(id) { for (const s of SCREENS) $(s).hidden = s !== id; }
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 3200); }
function setMode(m) {
  mode = m; paused = false; acc = 0; aims.clear(); shownCamp = 0; overShown = false; perksShown = ''; goalsShown = ''; zoneShown = 0; niceT = -99;
  document.body.classList.toggle('playing', m !== 'menu');
  $('hud').hidden = m === 'menu';
  $('goals').textContent = '';
  if (m !== 'menu') { show(null); if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); }
}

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
  const c = view && view.climbers[e.i];
  if (e.k === 'say') { if (c) pop(c.x, c.y + 52, e.text, COLORS[c.col], true); }
  else if (e.k === 'save') {
    const b = view && view.climbers[e.of];
    if (!c || !b) return;
    burst(b.x, b.y, '#fff', 8, 150); beep(330, .1, 'triangle', .1, 330);
    // A computer partner says so when it catches a person, and says thanks when a person catches it.
    if (S.isCpu(c.owner) && !S.isCpu(b.owner)) pop(c.x, c.y + 52, 'Got you!', COLORS[c.col], true);
    else if (S.isCpu(b.owner) && !S.isCpu(c.owner)) { pop(b.x, b.y + 52, 'Thanks!', COLORS[b.col], true); pop(c.x, c.y + 44, 'CAUGHT', '#fff'); }
    else pop(c.x, c.y + 44, 'CAUGHT', '#fff');
  }
  else if (e.k === 'vent') { if (c) pop(c.x, c.y + 44, 'UPDRAFT', '#bfefff'); beep(240, .5, 'sine', .08, 700); }
  else if (e.k === 'goal') { toast('Goal done: ' + S.GOALS[e.g].name.toLowerCase() + '  +' + e.n + ' ◆'); beep(660, .1, 'triangle', .1); setTimeout(() => beep(880, .1, 'triangle', .1), 100); setTimeout(() => beep(1320, .18, 'triangle', .1), 200); }
  else if (e.k === 'jump') beep(e.spring ? 420 : 300, e.spring ? .2 : .12, 'triangle', .1, e.spring ? 600 : 260);
  else if (e.k === 'kick') beep(220, .08, 'square', .05, 120);
  else if (e.k === 'grab') {
    if (c) { burst(c.x, c.y, e.clean ? '#ffd166' : 'rgba(255,240,210,.9)', e.clean ? 10 : 5, e.clean ? 170 : 110); if (e.clean) pop(c.x, c.y + 44, e.flow >= S.FLOW_MAX ? 'FLOW!' : e.flow > 1 ? 'CLEAN ×' + e.flow : 'CLEAN', '#ffd166'); }
    if (e.clean) beep(520 + e.flow * 90, .09, 'triangle', .1, 120); else beep(e.t === S.T_ICE ? 900 : 380, .05, 'square', .05);
    // Full flow gets a word from a computer partner, now and then.
    if (c && e.clean && e.flow >= S.FLOW_MAX && !S.isCpu(c.owner) && view.t - niceT > 25) {
      const p = view.climbers.find(o => S.isCpu(o.owner));
      if (p) { niceT = view.t; pop(p.x, p.y + 52, 'Nice climbing!', COLORS[p.col], true); }
    }
  }
  else if (e.k === 'gem') {
    const col = e.p === S.P_RUBY ? '#ff6b9a' : e.p === S.P_CHALK ? '#ffffff' : e.p === S.P_FLARE ? '#ff8a3d' : '#ffd166';
    burst(e.x, e.y, col, e.p ? 18 : 10, e.p ? 230 : 160);
    pop(e.x, e.y + 20, e.p === S.P_RUBY ? '+3' : e.p === S.P_CHALK ? 'CHALK: STRENGTH BACK' : e.p === S.P_FLARE ? 'FLARE: THE STORM FALLS BACK' : '+1', col);
    if (e.p === S.P_FLARE) beep(140, .6, 'sawtooth', .1, 500);
    else { beep(e.p ? 660 : 880, .07, 'sine', .1); setTimeout(() => beep(e.p ? 990 : 1320, .1, 'sine', .1), 70); if (e.p) setTimeout(() => beep(1480, .14, 'sine', .1), 150); }
  }
  else if (e.k === 'gear') beep(660, .12, 'triangle', .09, 300);
  else if (e.k === 'slip') beep(260, .3, 'sawtooth', .08, -200);
  else if (e.k === 'crumble') { burst(e.x, e.y, '#b9795a', 14, 220); beep(120, .2, 'sawtooth', .1, -60); }
  else if (e.k === 'rock') { burst(e.x, e.y, '#5a5260', 12, 240); beep(90, .25, 'square', .12, -40); }
  else if (e.k === 'camp') { beep(520, .12); setTimeout(() => beep(780, .18), 120); }
  else if (e.k === 'wind') beep(180, .6, 'sine', .05, 200);
  else if (e.k === 'over') beep(200, .7, 'sawtooth', .1, -150);
}

// ---------- starting and leaving ----------
const newSeed = () => (params.get('seed') | 0) || (Math.random() * 2 ** 31) | 0;
function attract() {
  sim = S.create((Math.random() * 2 ** 31) | 0, [0, 1, 2]); world = sim.world; view = sim; bot = makeBot();
  setMode('menu');
}
function startSolo(isDaily) {
  daily = isDaily === true; bestM = +store.get(bestKey(), 0) || 0;
  sim = S.create(daily ? today() : newSeed(), style === 'cpu' ? [0, S.CPU] : [0]); world = sim.world; view = sim; me = 0; bot = makeBot(); setMode('solo');
}
function startHosted() {
  const seed = newSeed();
  daily = false; bestM = +store.get('best', 0) || 0;
  sim = S.create(seed, lobby.map(p => p.id)); world = sim.world; view = sim; me = 0; evBuf = []; tick = 0; bot = makeBot();
  for (const p of lobby) if (p.conn) p.conn.send({ k: 'start', seed, you: p.id });
  setMode('host');
}
function leave() {
  if (conn) { const c = conn; conn = null; c.close(); }
  if (room) { for (const p of lobby) if (p.conn) p.conn.close(); room.close(); room = null; }
  lobby = []; snaps = []; chat.sync();
  attract(); show('menu'); menuText();
}

// ---------- chat ----------
// A line goes to the host, who passes it on to everybody with the name and colour of whoever said it.
const chat = makeChat({
  active: () => !!(conn || room),
  send: text => { if (conn) conn.send({ k: 'chat', text }); else if (room && lobby[0]) said(lobby[0], text); },
});
function said(p, text) {
  text = clean(text);
  if (!text || tooSoon(p)) return;
  // In the lobby a player's colour is their place in the list; on the wall it is their climber's.
  const cl = mode === 'host' && sim ? sim.climbers.find(c => c.owner === p.id) : null;
  const m = { k: 'chat', name: p.name, c: COLORS[(cl ? cl.col : Math.max(0, lobby.indexOf(p))) % COLORS.length], text };
  for (const o of lobby) if (o.conn) o.conn.send(m);
  chat.got(m);
}

// ---------- multiplayer: host ----------
const myName = () => ($('name').value.trim() || 'Climber').slice(0, 12);
async function host() {
  $('mMsg').textContent = 'Opening a room…';
  code = makeCode();
  try { room = await hostRoom(code); } catch (e) { $('mMsg').textContent = 'Could not open a room: ' + (e.message || e.type || e); return; }
  $('mMsg').textContent = '';
  lobby = [{ id: 0, name: myName(), conn: null }]; nextId = 1;
  room.onconn = c => {
    if (mode !== 'menu' || lobby.length >= 4) { c.send({ k: 'no', why: mode !== 'menu' ? 'That climb has already started.' : 'That rope is full.' }); setTimeout(() => c.close(), 300); return; }
    const p = { id: nextId++, name: 'Climber', conn: c };
    lobby.push(p);
    c.ondata = m => fromPlayer(p, m);
    c.onclose = () => {
      if (!lobby.includes(p)) return;
      lobby = lobby.filter(o => o !== p);
      if (mode === 'host' && sim) { S.removePlayer(sim, p.id); toast(p.name + ' left the rope'); }
      sendLobby();
    };
    sendLobby();
  };
  sendLobby(); show('lobby');
}
// The host can fill places on the rope with computer climbers.
function addCpu() {
  if (lobby.length >= 4) return;
  let id = S.CPU;
  while (lobby.some(p => p.id === id)) id++;
  lobby.push({ id, name: cpuName(id), conn: null, cpu: true });
}
function fromPlayer(p, m) {
  if (!m || typeof m !== 'object') return;
  if (m.k === 'name') { p.name = String(m.name || 'Climber').slice(0, 12); sendLobby(); return; }
  if (m.k === 'chat') { said(p, m.text); return; }
  if (mode !== 'host' || !sim) return;
  const i = m.i | 0, own = sim.climbers[i] && sim.climbers[i].owner === p.id;
  if (m.k === 'act' && own) S.act(sim, i, +m.dx, +m.dy);
  else if (m.k === 'go' && own) S.letGo(sim, i);
  else if (m.k === 'reach' && own) S.setReach(sim, i, m.on);
  else if (m.k === 'pick') S.pick(sim, p.id, i);
  else if (m.k === 'ready') S.ready(sim, p.id);
}
function sendLobby() {
  const players = lobby.map(({ id, name, cpu }) => ({ id, name, cpu: !!cpu }));
  for (const p of lobby) if (p.conn) p.conn.send({ k: 'lobby', players, you: p.id, code });
  drawLobby(players, 0, true);
}
function drawLobby(players, you, hosting) {
  $('lCode').textContent = code;
  $('lHint').textContent = hosting ? (players.length < 2 ? 'Share this code. Alone, you climb with two climbers.' : 'Share this code. Everyone gets one climber on the same rope.') : 'Waiting for the host to start.';
  $('lStart').hidden = !hosting; $('lAdd').hidden = !hosting || players.length >= 4;
  const box = $('lPlayers'); box.textContent = '';
  players.forEach((p, i) => {
    const d = document.createElement('div'), dot = document.createElement('i'), s = document.createElement('small');
    dot.style.background = COLORS[i % 4]; d.append(dot, p.name); s.textContent = p.cpu ? 'computer' : p.id === 0 ? 'host' : p.id === you ? 'you' : ''; d.append(s);
    if (p.cpu && hosting) {
      const x = document.createElement('button');
      x.textContent = 'Remove'; x.onclick = () => { lobby = lobby.filter(o => o.id !== p.id); sendLobby(); };
      d.append(x);
    }
    box.append(d);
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
    if (m.k === 'lobby') { me = m.you; if (mode === 'menu') { drawLobby(m.players, me, false); show('lobby'); } }
    else if (m.k === 'no') { conn = null; c.close(); show('menu'); $('mMsg').textContent = m.why; }
    else if (m.k === 'chat') chat.got(m);
    else if (m.k === 'start') { daily = false; bestM = +store.get('best', 0) || 0; world = S.makeWorld(m.seed); me = m.you; snaps = []; view = null; setMode('client'); }
    else if (m.k === 's' && mode === 'client') {
      snaps.push({ at: performance.now(), d: m });
      if (snaps.length > 12) snaps.shift();
      seen(m);
    }
  };
  c.onclose = () => { if (conn === c) { conn = null; toast('The host left'); leave(); } };
  c.send({ k: 'name', name: myName() });
}
// Broken holds stay broken, so they are remembered from every snapshot; events play as they arrive.
const brokenSeen = new Set(), takenSeen = new Set();
function seen(d) {
  if (!snaps[1]) { brokenSeen.clear(); takenSeen.clear(); }
  for (const id of d.b) brokenSeen.add(id);
  for (const r of d.gt || []) takenSeen.add(r);
  if (view) for (const e of d.ev || []) fx(e);
}
// The other devices draw a moment behind the host and glide between the two snapshots around that moment.
function clientView(now) {
  if (!snaps.length) return null;
  const rt = now - 90;
  let k = 0;
  for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].at <= rt) { k = i; break; }
  const a = snaps[k], b = snaps[k + 1] || a, f = a === b ? 1 : clamp((rt - a.at) / (b.at - a.at), 0, 1), d = b.d, lerp = (p, q) => p + (q - p) * f;
  return {
    t: lerp(a.d.t, d.t), stormY: lerp(a.d.sy, d.sy), broken: brokenSeen, crumble: new Map(d.cr),
    climbers: d.c.map(c => { const p = a.d.c.find(o => o[6] === c[6]) || c; return { x: lerp(p[0], c[0]), y: lerp(p[1], c[1]), hold: f < 1 ? p[2] : c[2], st: c[3], reach: !!c[4], owner: c[5], col: c[6], flow: c[7] || 0 }; }),
    rocks: d.r.map((o, i) => { const p = a.d.r.length === d.r.length ? a.d.r[i] : o; return { x: lerp(p[0], o[0]), y: lerp(p[1], o[1]) }; }),
    wind: d.w ? { dir: d.w[0], t0: d.w[1], dur: d.w[2] } : null, camp: d.camp, best: d.best, campsDone: d.done,
    gems: d.g || 0, taken: takenSeen, goals: (d.go || []).map(g => ({ k: g[0], have: g[1], need: g[2], reward: g[3], done: !!g[4] })),
    stats: d.st ? { clean: d.st[0], bestFlow: d.st[1], saves: d.st[2], gems: d.st[3], goals: d.st[4] } : null, L: d.L, stMax: d.sm, reachR: d.rr, jump: d.jp, perks: d.perks, over: !!d.over,
  };
}

// ---------- what the player does ----------
const mine = () => { const out = []; if (view) view.climbers.forEach((c, i) => { if (c.owner === me) out.push(i); }); return out; };
const local = () => mode === 'solo' || mode === 'host';
function doAct(i, dx, dy) { if (local()) S.act(sim, i, dx, dy); else if (conn) conn.send({ k: 'act', i, dx, dy }); }
function doLetGo(i) { if (local()) S.letGo(sim, i); else if (conn) conn.send({ k: 'go', i }); }
function doReach(i, on) { if (local()) S.setReach(sim, i, on); else if (conn) conn.send({ k: 'reach', i, on }); }
function doPick(i) { if (local()) S.pick(sim, me, i); else if (conn) conn.send({ k: 'pick', i }); }
function doReady() { if (local()) S.ready(sim, me); else if (conn) conn.send({ k: 'ready' }); }

cv.addEventListener('pointerdown', e => {
  if (mode === 'menu' || paused || !view || view.camp || view.over) return;
  const m = mine();
  if (!m.length) return;
  const i = m.length > 1 ? (e.clientX < innerWidth / 2 ? m[0] : m[1]) : m[0], c = view.climbers[i];
  for (const a of aims.values()) if (a.i === i) return;
  const a = { i, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), air: c.hold < 0, caught: false, dx: 0, dy: 0, power: 0 };
  aims.set(e.pointerId, a);
  if (a.air) doReach(i, true);
  try { cv.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
  e.preventDefault();
});
cv.addEventListener('pointermove', e => {
  const a = aims.get(e.pointerId);
  if (!a) return;
  a.x = e.clientX; a.y = e.clientY;
  const d = Math.hypot(a.x - a.x0, a.y - a.y0);
  if (d > 14 && !a.caught) { a.dx = (a.x - a.x0) / d; a.dy = -(a.y - a.y0) / d; a.power = clamp(d / 95, .3, 1); } else a.power = 0;
});
function release(e, cancel) {
  const a = aims.get(e.pointerId);
  if (!a) return;
  aims.delete(e.pointerId);
  const c = view && view.climbers[a.i];
  if (a.air) doReach(a.i, false);
  if (cancel || !c || paused) return;
  if (a.air) { if (!a.caught && c.hold < 0 && a.power > 0) doAct(a.i, a.dx * a.power, a.dy * a.power); }
  else if (c.hold >= 0) { if (a.power > 0) doAct(a.i, a.dx * a.power, a.dy * a.power); else if (performance.now() - a.t0 < 400) doLetGo(a.i); }
}
cv.addEventListener('pointerup', e => release(e, false));
cv.addEventListener('pointercancel', e => release(e, true));
cv.addEventListener('contextmenu', e => e.preventDefault());
// A thumb that is down keeps trying to hold on: one that started on a hold and lost it reaches for the next,
// and one that caught a hold does not jump off it when lifted.
function tendAims() {
  for (const a of aims.values()) {
    const c = view && view.climbers[a.i];
    if (!c) continue;
    if (a.air && c.hold >= 0) { a.caught = true; a.power = 0; }
    else if (!a.air && c.hold < 0) { a.air = true; a.caught = false; doReach(a.i, true); }
  }
}

// ---------- heads-up display ----------
function hud() {
  const m = Math.max(0, Math.floor(view.best / S.M));
  $('hM').textContent = m;
  $('hBest').textContent = bestM ? (m > bestM ? 'New best' : 'Best ' + bestM + ' m') : '';
  $('gems').textContent = '◆ ' + view.gems;
  const gk = JSON.stringify(view.goals);
  if (gk !== goalsShown) {
    goalsShown = gk; const box = $('goals'); box.textContent = '';
    for (const g of view.goals) {
      const s = document.createElement('span'), b = document.createElement('b');
      b.textContent = g.done ? '✓' : g.have + '/' + g.need;
      s.append(S.GOALS[g.k].name + ' ', b); s.classList.toggle('done', g.done); box.append(s);
    }
  }
  while (zoneShown < ZONE_NAMES.length && view.best >= ZONE_NAMES[zoneShown][0] * S.ROW) toast(ZONE_NAMES[zoneShown++][1] + '  ·  ' + m + ' m');
  const partner = mine().length === 1 && view.climbers.some(c => S.isCpu(c.owner));
  $('tip').textContent = view.campsDone ? '' : view.t > 5 && partner ? cpuName(view.climbers.find(c => S.isCpu(c.owner)).owner) + ' holds the rope while you jump, and climbs when you are on a hold' : 'Swipe to jump  ·  press just before a hold to catch it clean';
  $('tip').style.opacity = view.t < (partner ? 12 : 9) && !view.campsDone && !view.camp ? 1 : 0;

  if (view.camp) {
    const camp = view.camp;
    if (shownCamp !== camp.k) {
      shownCamp = camp.k; aims.clear();
      $('cTitle').textContent = 'Camp ' + camp.k + '  ·  ' + camp.k * S.CAMP_ROWS * S.ROW / S.M + ' m';
      const box = $('cCards'); box.textContent = '';
      camp.offers.forEach((k, i) => {
        const b = document.createElement('button'), n = document.createElement('b'), d = document.createElement('span'), s = document.createElement('small');
        n.textContent = S.PERKS[k].name; d.textContent = S.PERKS[k].desc; b.append(n, d, s);
        b.onclick = () => doPick(i);
        box.append(b);
      });
      show('camp');
    }
    const team = new Set(view.climbers.map(c => c.owner)).size, picked = camp.picks[me] != null, done = !!camp.ready[me];
    const gearNow = Object.keys(view.perks).map(k => S.PERKS[k].name + (view.perks[k] > 1 ? ' ×' + view.perks[k] : '')).join(', ');
    $('cGear').textContent = gearNow ? 'The team has: ' + gearNow : '';
    $('cHint').textContent = (!picked ? (team > 1 ? 'Each climber picks one piece of gear for the team.' : 'Pick one piece of gear.') : `Gems buy more: ${camp.price} ◆ each. The team has ${view.gems} ◆.`) + '\n' + Math.max(0, Math.ceil(camp.t)) + ' s left';
    [...$('cCards').children].forEach((b, i) => {
      const k = camp.offers[i], full = (view.perks[k] || 0) >= S.PERKS[k].max;
      b.classList.toggle('on', camp.picks[me] === i);
      b.disabled = done || full || (picked && view.gems < camp.price);
      b.lastChild.textContent = full ? 'As good as it gets' : !picked ? 'Free' : 'Buy for ' + camp.price + ' ◆' + ((view.perks[k] || 0) ? '  ·  have ' + view.perks[k] : '');
    });
    $('cGo').hidden = !picked; $('cGo').disabled = done;
    $('cGo').textContent = done ? 'Waiting for the others' : 'Climb on';
  } else if (shownCamp && !$('camp').hidden) show(null);

  if (view.over && !overShown) {
    overShown = true; aims.clear();
    $('oM').textContent = m;
    $('oTitle').textContent = daily ? "Today's wall" : 'The storm took the team';
    if (m > bestM) { bestM = m; store.set(bestKey(), m); $('oBest').textContent = daily ? 'Your best on this wall today.' : 'Your best climb yet.'; }
    else $('oBest').textContent = 'Best ' + bestM + ' m' + (daily ? ' today' : '');
    const st = view.stats;
    $('oStats').textContent = st ? [[st.clean, 'clean catches'], [st.bestFlow, 'best flow'], [st.saves, 'falls caught'], [st.gems, 'gems'], [st.goals, 'goals done']].filter(x => x[0]).map(x => x[0] + ' ' + x[1]).join('  ·  ') : '';
    $('oAgain').hidden = mode === 'client';
    if (mode === 'client') $('oBest').textContent += '  ·  Waiting for the host to climb again.';
    show('over');
  }
}

// ---------- loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  fit(cv);
  if (mode === 'client') view = clientView(now);
  else {
    if (!(paused && mode === 'solo')) {
      acc += dt;
      for (let n = 0; acc >= S.DT && n < 6; n++) {
        acc -= S.DT;
        if (mode === 'menu' || params.has('bot')) botStep(sim, bot, S.DT, params.get('bot') !== 'climb');
        else if (sim.players.some(S.isCpu)) botStep(sim, bot, S.DT, true, S.isCpu);
        S.step(sim); tick++;
        view = sim;
        for (const e of sim.ev) { fx(e); if (mode === 'host') evBuf.push(e); }
        sim.ev.length = 0;
        if (mode === 'host' && tick % 2 === 0) {
          const d = S.snapshot(sim); d.k = 's'; d.ev = evBuf; evBuf = [];
          for (const p of lobby) if (p.conn) p.conn.send(d);
        }
      }
      if (acc > S.DT * 6) acc = 0;
    }
    if (mode === 'menu' && (sim.over || sim.t > 150)) attract();
  }
  if (!view) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#1a1420'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  tendAims();
  const own = mode === 'menu' ? [] : mine();
  // For the first seconds each climber is named: yours, and the computer's.
  const labels = mode === 'menu' || view.t > 6 ? null : view.climbers.map((c, i) => S.isCpu(c.owner) ? cpuName(c.owner).toUpperCase() : own.length === 2 ? (own[0] === i ? 'LEFT' : own[1] === i ? 'RIGHT' : '') : own[0] === i && view.climbers.length > 1 ? 'YOU' : '');
  draw(ctx, view, world, { aims: [...aims.values()], mine: own, labels, dt, quiet: view.t > 20 });
  if (mode !== 'menu') hud();
}

// ---------- buttons ----------
function setStyle(v) { style = v; store.set('style', v); $('sCpu').classList.toggle('on', v === 'cpu'); $('sTwo').classList.toggle('on', v === 'two'); }
$('sCpu').onclick = () => setStyle('cpu');
$('sTwo').onclick = () => setStyle('two');
$('lAdd').onclick = () => { addCpu(); sendLobby(); };
setStyle(style);
function menuText() {
  const all = +store.get('best', 0) || 0, day = +store.get('daily-' + today(), 0) || 0;
  $('mBest').textContent = [all ? 'Best climb ' + all + ' m' : '', day ? 'today\'s wall ' + day + ' m' : ''].filter(Boolean).join('  ·  ');
  $('mSound').textContent = soundOn ? 'Sound on' : 'Sound off';
}
$('name').value = store.get('name', '');
$('name').onchange = () => store.set('name', $('name').value.trim().slice(0, 12));
$('mSolo').onclick = () => startSolo(false);
$('mDaily').onclick = () => startSolo(true);
$('cGo').onclick = doReady;
$('mHost').onclick = host;
$('mJoin').onclick = join;
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
$('mSound').onclick = () => { soundOn = !soundOn; store.set('sound', soundOn ? '1' : '0'); menuText(); };
$('mHelp').onclick = () => { helpBack = 'menu'; show('help'); };
$('pHelp').onclick = () => { helpBack = 'pause'; show('help'); };
$('hClose').onclick = () => show(helpBack);
$('lBack').onclick = leave;
$('lStart').onclick = startHosted;
function pauseInfo() {
  const gear = Object.keys(view.perks || {}).map(k => S.PERKS[k].name + (view.perks[k] > 1 ? ' ×' + view.perks[k] : ''));
  $('pInfo').textContent = [gear.length ? 'Gear: ' + gear.join(', ') : '', ...(view.goals || []).map(g => (g.done ? '✓ ' : '') + S.GOALS[g.k].name + ' ' + g.have + '/' + g.need + '  (+' + g.reward + ' ◆)')].filter(Boolean).join('\n');
}
function pause() { paused = true; aims.clear(); pauseInfo(); show('pause'); }
$('pauseBtn').onclick = () => { if (view && !view.over && !view.camp) pause(); };
$('pResume').onclick = () => { paused = false; show(null); };
$('pQuit').onclick = leave;
$('oMenu').onclick = leave;
$('oAgain').onclick = () => { if (mode === 'host') startHosted(); else startSolo(daily); };
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo' && view && !view.over && !view.camp) pause(); });
addEventListener('pagehide', () => { if (conn) conn.close(); if (room) room.close(); });
{ const ver = new URL(import.meta.url).searchParams.get('v'); $('mVer').textContent = 'Version ' + (ver ? ver.slice(0, 7) : 'dev'); }

attract(); show('menu'); menuText();
requestAnimationFrame(frame);
