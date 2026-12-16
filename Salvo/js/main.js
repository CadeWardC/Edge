// Salvo: the screen. sim.js holds the rules and draw.js the drawing; this file is aiming with a thumb, the
// run of a turn, the menus and the garage, and rooms for playing with friends.
import * as S from './sim.js';
import { draw, strip, PAINT } from './draw.js';
import { hostRoom, joinRoom, makeCode } from './net.js';

const $ = id => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d');
const TURN_TIME = 45, TIP = 'Draw back anywhere and let go to fire. ◀ ▶ drive.', BOTS = ['Otto', 'Vera', 'Mika'], LEVELS = ['Easy', 'Normal', 'Hard'];

const KEY = 'salvo.v1';
const store = Object.assign({ sound: true, name: '', tank: 0, gun: 0, map: -1, level: 1, foes: 1, wins: 0 }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private window */ } };
let audio = null;
function beep(freq, len = .1, vol = .12, type = 'triangle', slide = 0) {
  if (!store.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + len);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(v).connect(audio.destination); o.start(t); o.stop(t + len);
  } catch { /* no sound here */ }
}
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); }
addEventListener('resize', resize);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- a game ----
// G: { s (the game, as sim.js keeps it), mode: 'cpu' | 'hot' | 'room', phase, shot, cam, fx, barrels, aim, queue }
// phase: 'aim' (someone at this phone is to fire), 'bot' (the computer is thinking), 'wait' (a friend is, on
// their phone), 'fly' (a shot is in the air), 'hold' (a beat after it lands), 'over'.
let G = null, room = null;
const SCREENS = ['menu', 'setup', 'friends', 'lobby', 'end', 'help'];
function show(name) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  const playing = !!G && (name === null || name === 'end');
  for (const id of ['hud', 'turn', 'foot']) $(id).hidden = !playing;
  if (name === 'menu') $('mSound').textContent = store.sound ? 'Sound on' : 'Sound off';
}
// Whose hands tank i is in: this phone's, the computer's, or a friend's.
const mine = i => G.mode === 'hot' || (G.mode === 'cpu' ? i === 0 : i === room.me);
function begin(mode, mapNo, picks, seed, level) {
  const s = S.newGame(mapNo, picks, seed);
  G = { s, mode, level, picks, mapNo, phase: 'hold', shot: null, fx: [], queue: [], aim: null, hold: 0, clock: 0,
    cam: { x: s.tanks[0].x, y: 430, k: 1 }, barrels: s.tanks.map(t => t.x < S.W / 2 ? -.6 : Math.PI + .6) };
  resize(); show(null); paintBars(); startTurn();
}
function startTurn() {
  const s = G.s;
  G.aim = null; G.dash = false; G.go = 0; G.unsent = false;
  if (s.over !== null) return gameOver();
  const i = s.turn, t = s.tanks[i];
  G.phase = mine(i) ? 'aim' : G.mode === 'cpu' ? 'bot' : 'wait';
  G.clock = TURN_TIME;
  $('turn').textContent = G.mode === 'hot' ? t.name + '’s turn' : mine(i) ? 'Your turn' : t.name + '’s turn';
  $('tip').textContent = G.phase === 'aim' ? TIP : '';
  paintBars(); paintAbility();
  if (G.phase === 'aim') beep(620, .08);
  if (G.phase === 'bot') { // the computer takes a moment, swings its gun round, and fires
    const game = G;
    setTimeout(() => {
      if (G !== game || G.phase !== 'bot') return;
      G.botAim = { ...S.plan(s, i, G.level), t: .7 };
    }, 700);
  }
  pump();
}
function paintBars() {
  const s = G.s;
  $('bars').innerHTML = s.tanks.map((t, i) => `<div class="${i === s.turn && s.over === null ? 'on' : ''}${t.alive ? '' : ' out'}"><span>${esc(t.name)} · ${S.TANKS[t.tank].name}</span><b>${t.hp}</b><i style="--w:${100 * t.hp / t.max}%;--c:${PAINT[i % 4]}"></i></div>`).join('');
}
function paintAbility() {
  const s = G.s, i = s.turn, t = s.tanks[i], kind = S.TANKS[t.tank], b = $('abil'), me = G.phase === 'aim';
  b.hidden = !me; paintFuel();
  if (!me) return;
  b.className = t.armed || t.sight || t.brace ? 'armed' : t.cd ? '' : 'ready';
  b.disabled = t.cd > 0;
  b.textContent = t.armed ? kind.abil + ' loaded' : t.sight ? 'Sight on' : t.brace ? 'Braced' : t.cd ? `${kind.abil} in ${t.cd}` : kind.abil;
}
// The two driving buttons and the fuel left for this turn. With a dash ready to go, they choose its direction.
function paintFuel() {
  const t = G.s.tanks[G.s.turn], me = G.phase === 'aim', L = $('goL'), R = $('goR');
  L.hidden = R.hidden = $('fuel').hidden = !me;
  if (!me) return;
  L.className = R.className = G.dash ? 'dash' : '';
  L.textContent = G.dash ? '◀ Dash' : '◀'; R.textContent = G.dash ? 'Dash ▶' : '▶';
  L.disabled = R.disabled = !G.dash && t.fuel < 1;
  $('fuel').style.setProperty('--w', 100 * t.fuel / S.TANKS[t.tank].fuel + '%');
}
// What the rules say happened, shown: bangs, numbers floating off tanks, and sounds.
function effects(ev) {
  const s = G.s;
  for (const e of ev) {
    if (e.e === 'boom') { G.fx.push({ k: 'boom', x: e.x, y: e.y, r: e.r, age: 0, life: .45 }); beep(130, .35, .22, 'sawtooth', 40); G.shake = .25; }
    else if (e.e === 'hurt') { const [x, y] = S.tankAt(s, s.tanks[e.i]); G.fx.push({ k: 'num', x, y, text: '−' + e.d, colour: '#ff8a80', big: e.d >= 30, age: 0, life: 1.3 }); if (e.dead) beep(90, .6, .25, 'square', 30); }
    else if (e.e === 'mend') { const [x, y] = S.tankAt(s, s.tanks[e.i]); G.fx.push({ k: 'num', x, y, text: '+' + e.d, colour: '#8ff09a', age: 0, life: 1.3 }); beep(520, .2); }
    else if (e.e === 'abil') { const [x, y] = S.tankAt(s, s.tanks[e.i]); G.fx.push({ k: 'num', x, y, text: e.name, colour: '#ffd23f', age: 0, life: 1.2 }); beep(700, .12); }
    else if (e.e === 'note') { const [x, y] = S.tankAt(s, s.tanks[e.i]); G.fx.push({ k: 'num', x, y: y - 20, text: e.text, colour: '#9fe8ff', age: 0, life: 1.4 }); }
    else if (e.e === 'warp') { const [x, y] = S.tankAt(s, s.tanks[e.i]); G.fx.push({ k: 'boom', x, y, r: 30, age: 0, life: .35 }); beep(300, .25, .15, 'sine', 1200); }
    else if (e.e === 'skip' || e.e === 'split') beep(900, .06, .08);
  }
  if (ev.length) paintBars();
}
// Tell the others where this phone's tank has driven to.
function told(i) { if (room && G.unsent && mine(i)) { const t = G.s.tanks[i]; act({ k: 'move', i, x: t.x, fuel: t.fuel }); } G.unsent = false; G.sentAt = performance.now(); }
function ability(i, dir) {
  told(i);
  effects(S.useAbility(G.s, i, dir));
  if (room && mine(i)) act({ k: 'abil', i, dir });
  G.dash = false; paintAbility();
}
function fire(i, angle, power) {
  G.go = 0; told(i);
  if (room && mine(i)) act({ k: 'shot', i, angle, power });
  launch(S.startShot(G.s, i, angle, power), mine(i) || G.mode === 'cpu');
  G.barrels[i] = angle;
  beep(220, .18, .2, 'square', 70);
}
// `driver`: this phone decides what follows the shot (a falling rock, then the next turn) and tells the others.
function launch(shot, driver) { G.shot = shot; G.driver = driver; G.phase = 'fly'; G.aim = null; $('tip').textContent = ''; paintAbility(); }
function landed() {
  const s = G.s, map = S.MAPS[s.map];
  if (!G.driver) { G.shot = null; G.phase = 'wait'; return pump(); }
  if (map.meteors && G.shot.by >= 0 && Math.random() < map.meteors) { // a rock from the sky, on maps that have them
    if (room) act({ k: 'rock', seed: s.seed });
    return launch(S.startMeteor(s), true);
  }
  G.shot = null;
  passTurn();
}
function passTurn() {
  const s = G.s, ev = S.endTurn(s);
  if (room) { const snap = S.snapshot(s); act({ k: 'state', snap, ev }); S.restore(s, snap); }
  effects(ev); startTurn();
}
function gameOver() {
  const s = G.s, w = s.over;
  G.phase = 'over'; paintBars(); $('tip').textContent = ''; $('abil').hidden = true;
  const won = w >= 0 && mine(w) && G.mode !== 'hot';
  if (won && G.mode === 'cpu') { store.wins++; save(); }
  beep(won ? 660 : 300, .5);
  $('eKind').textContent = S.MAPS[s.map].name;
  $('eBig').textContent = w < 0 ? 'Nobody is left' : won ? 'You win' : s.tanks[w].name + ' wins';
  $('eRows').innerHTML = s.tanks.map((t, i) => `<div><i style="background:${PAINT[i % 4]}"></i><span>${esc(t.name)}</span><em>${S.TANKS[t.tank].name}, ${S.GUNS[t.gun].name}</em><b>${t.alive ? t.hp : 'out'}</b></div>`).join('');
  $('eNote').textContent = room ? (room.host ? '' : 'Waiting for ' + room.players[0].name + '.') : G.mode === 'cpu' && store.wins ? 'Fights won: ' + store.wins : '';
  $('eAgain').hidden = !!room && !room.host; $('eAgain').textContent = room ? 'Back to the room' : 'Fight again';
  setTimeout(() => { if (G && G.phase === 'over') show('end'); }, 1100);
}
$('eAgain').onclick = () => { if (room) toLobby(); else begin(G.mode, mapFor(), G.picks, Math.random(), G.level); };
const home = () => { leaveRoom(); G = null; show('menu'); };
$('quit').onclick = $('eMenu').onclick = home;

// ---- aiming: draw back and let go ----
let finger = null, from = null;
const reach = () => Math.min(190, Math.min(W, H) * .42);
cv.addEventListener('pointerdown', e => { if (!G || G.phase !== 'aim' || finger !== null) return; finger = e.pointerId; cv.setPointerCapture(finger); from = [e.clientX, e.clientY]; });
cv.addEventListener('pointermove', e => {
  if (e.pointerId !== finger || !G || G.phase !== 'aim') return;
  const dx = from[0] - e.clientX, dy = from[1] - e.clientY, len = Math.hypot(dx, dy), s = G.s, i = s.turn;
  if (len < 6) { G.aim = null; return; }
  const angle = Math.atan2(dy, dx), power = S.clamp(len / reach(), 0, 1);
  G.aim = { i, angle, power, pts: S.preview(s, i, angle, power, s.tanks[i].sight), pull: [e.clientX, e.clientY] };
  G.barrels[i] = angle;
  $('tip').textContent = power < .12 ? 'Let go now to cancel.' : `${Math.round((((-angle * 180 / Math.PI) % 360) + 360) % 360)}° · ${Math.round(power * 100)}%`;
});
const release = e => {
  if (e.pointerId !== finger) return;
  finger = null;
  if (!G || G.phase !== 'aim') return;
  const a = G.aim; G.aim = null;
  if (a && a.power >= .12 && e.type === 'pointerup') fire(a.i, a.angle, a.power); else $('tip').textContent = TIP;
};
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
$('abil').onclick = () => {
  if (!G || G.phase !== 'aim') return;
  const i = G.s.turn, kind = S.TANKS[G.s.tanks[i].tank];
  if (!S.canUse(G.s, i)) return;
  if (kind.abil === 'Dash') { G.dash = !G.dash; return paintAbility(); }
  ability(i, 0);
};
// Driving: hold ◀ or ▶, or an arrow key. With a dash ready, a tap picks which way it goes.
const go = dir => { if (!G || G.phase !== 'aim') return; if (G.dash) return ability(G.s.turn, dir); G.go = dir; };
const halt = dir => { if (G && G.go === dir) { G.go = 0; if (G.phase === 'aim') told(G.s.turn); } };
for (const [id, dir] of [['goL', -1], ['goR', 1]]) {
  const b = $(id);
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* gone already */ } go(dir); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => halt(dir));
  b.addEventListener('contextmenu', e => e.preventDefault());
}
const keyDir = e => e.target.tagName === 'INPUT' ? 0 : e.key === 'ArrowLeft' || e.key === 'a' ? -1 : e.key === 'ArrowRight' || e.key === 'd' ? 1 : 0;
addEventListener('keydown', e => { const d = keyDir(e); if (d && !e.repeat) go(d); });
addEventListener('keyup', e => { const d = keyDir(e); if (d) halt(d); });

// ---- the garage, and setting up a fight ----
function garage(el, pick, changed) {
  let all = false; // the whole list of guns, open or shut
  const n = S.GUNS.length;
  const paint = () => {
    const tk = S.TANKS[pick.tank], gun = S.GUNS[pick.gun];
    el.innerHTML = `<h3>Tank</h3><div class="pick">${S.TANKS.map((t, i) => `<button data-t="${i}" class="${i === pick.tank ? 'sel' : ''}">${t.name}</button>`).join('')}</div><p>${tk.hp} armour, drives ${tk.fuel / 10} m a turn. ${tk.what}</p>` +
      `<h3>Gun</h3><div class="step"><button data-step="-1" aria-label="The gun before">‹</button><button class="name" data-all="1">${gun.name}<small>${pick.gun + 1} of ${n} · ${all ? 'hide the list' : 'see them all'}</small></button><button data-step="1" aria-label="The next gun">›</button></div><p>${gun.what}</p>` +
      (all ? `<div class="pick">${S.GUNS.map((t, i) => `<button data-g="${i}" class="${i === pick.gun ? 'sel' : ''}">${t.name}</button>`).join('')}</div>` : '');
  };
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.all) { all = !all; return paint(); }
    if (b.dataset.t) pick.tank = +b.dataset.t; else if (b.dataset.step) pick.gun = (pick.gun + +b.dataset.step + n) % n; else pick.gun = +b.dataset.g;
    paint(); changed && changed();
  };
  paint();
}
const mapName = n => n < 0 ? 'Map: a surprise' : 'Map: ' + S.MAPS[n].name;
const mapFor = () => store.map < 0 ? Math.floor(Math.random() * S.MAPS.length) : store.map;
let setup = null; // { mode, picks, at }: the players at this phone choose one after another
function openSetup(mode) {
  setup = { mode, picks: [{ name: mode === 'hot' ? 'Player 1' : 'You', tank: store.tank, gun: store.gun }], at: 0 };
  if (mode === 'hot') setup.picks.push({ name: 'Player 2', tank: (store.tank + 2) % S.TANKS.length, gun: (store.gun + 1) % S.GUNS.length });
  paintSetup(); show('setup');
}
function paintSetup() {
  const p = setup.picks[setup.at], last = setup.at === setup.picks.length - 1;
  $('sTitle').textContent = setup.mode === 'hot' ? p.name : 'Your tank';
  garage($('sGarage'), p, () => { if (setup.at === 0) { store.tank = p.tank; store.gun = p.gun; save(); } });
  $('sMap').hidden = !last; $('sMap').textContent = mapName(store.map);
  $('sCpu').hidden = setup.mode !== 'cpu'; $('sFoes').textContent = store.foes === 1 ? 'One opponent' : store.foes + ' opponents'; $('sLevel').textContent = LEVELS[store.level];
  $('sGo').textContent = last ? 'Start' : 'Next: ' + setup.picks[setup.at + 1].name;
}
$('sMap').onclick = () => { store.map = store.map + 1 >= S.MAPS.length ? -1 : store.map + 1; save(); paintSetup(); };
$('sFoes').onclick = () => { store.foes = store.foes % 3 + 1; save(); paintSetup(); };
$('sLevel').onclick = () => { store.level = (store.level + 1) % 3; save(); paintSetup(); };
$('sGo').onclick = () => {
  if (setup.at < setup.picks.length - 1) { setup.at++; return paintSetup(); }
  const picks = setup.picks.slice();
  if (setup.mode === 'cpu') for (let k = 0; k < store.foes; k++) picks.push({ name: BOTS[k], tank: Math.floor(Math.random() * S.TANKS.length), gun: Math.floor(Math.random() * S.GUNS.length) });
  begin(setup.mode, mapFor(), picks, Math.random(), store.level);
};
$('mCpu').onclick = () => openSetup('cpu'); $('mHot').onclick = () => openSetup('hot');
$('mHelp').onclick = () => show('help');
$('mSound').onclick = () => { store.sound = !store.sound; save(); show('menu'); beep(660); };
for (const b of document.querySelectorAll('.back')) b.onclick = () => show('menu');

// ---- Rooms: taking turns with friends, each on their own phone ----
// One player hosts; up to three join with the room's code. The phone of whoever's turn it is plays the turn
// and tells the rest what was done; after each turn it sends the whole game, so no two phones drift apart.
//   room: { host, code, me, players: [{ name, tank, gun, gone }], map }  and on the host: net, conns
// To the host:    hi { name, tank, gun }   pick { tank, gun }   act { a }
// From the host:  lobby { code, players, map, you }   start { seed, map }   act { a }   no { why }
// An act is one of: move { i, x, fuel }   abil { i, dir }   shot { i, angle, power }   rock { seed }   state { snap, ev }
const tidy = name => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Gunner';
const fMsg = t => { $('fMsg').textContent = t; };
const here = () => room.players.filter(p => !p.gone);
const myPick = () => ({ tank: store.tank, gun: store.gun });
$('mFriends').onclick = () => { $('name').value = store.name; fMsg(''); show('friends'); };
$('name').onchange = () => { store.name = tidy($('name').value); save(); };
$('fHost').onclick = async () => {
  $('name').onchange(); fMsg('Opening a room…');
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode();
    try {
      const net = await hostRoom(code);
      room = { host: true, code, net, conns: new Map(), me: 0, players: [{ name: store.name, ...myPick() }], map: store.map };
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
    room = { host: false, code, conn, me: -1, players: [] };
    conn.ondata = m => { try { handle(m); } catch (e) { console.error(e); } };
    conn.onclose = () => { if (room && room.conn === conn) { room = null; G = null; show('friends'); fMsg('The host closed the room.'); } };
    conn.send({ t: 'hi', name: store.name, ...myPick() });
  } catch (e) { fMsg(e && e.message && /Room|answer/.test(e.message) ? e.message + '.' : 'Could not join. Are you online?'); }
};
$('code').onkeydown = e => { if (e.key === 'Enter') $('fJoin').click(); };
$('lMap').onclick = () => { if (room.host) { room.map = room.map + 1 >= S.MAPS.length ? -1 : room.map + 1; toLobby(); } };
$('lStart').onclick = () => { if (room.host && here().length > 1) { room.playing = true; deliver({ t: 'start', seed: Math.random().toString(36).slice(2, 10), map: room.map < 0 ? Math.floor(Math.random() * S.MAPS.length) : room.map }); } };
$('lLeave').onclick = home;
function leaveRoom() {
  const r = room; room = null;
  if (!r) return;
  try { if (r.host) { for (const c of r.conns.values()) c.close(); r.net.close(); } else r.conn.close(); } catch { /* already gone */ }
}
const okPick = m => Number.isInteger(m.tank) && m.tank >= 0 && m.tank < S.TANKS.length && Number.isInteger(m.gun) && m.gun >= 0 && m.gun < S.GUNS.length;
function hostConn(conn) {
  const at = room; let who = -1;
  conn.ondata = m => {
    if (room !== at || !m || typeof m !== 'object') return;
    if (m.t === 'hi' && who < 0) {
      if (room.playing) return conn.send({ t: 'no', why: 'That fight has already started.' });
      if (here().length >= 4) return conn.send({ t: 'no', why: 'That room is full.' });
      who = room.players.length; room.players.push({ name: tidy(m.name), tank: okPick(m) ? m.tank : 0, gun: okPick(m) ? m.gun : 0 }); room.conns.set(who, conn); toLobby();
    } else if (who < 0) return;
    else if (m.t === 'pick' && okPick(m) && !room.playing) { room.players[who].tank = m.tank; room.players[who].gun = m.gun; toLobby(); }
    else if (m.t === 'act' && m.a && G && G.s.turn === who && (m.a.i === undefined || m.a.i === who)) { for (const [i, c] of room.conns) if (i !== who) c.send(m); handle(m); } // only the player whose turn it is
  };
  conn.onclose = () => {
    if (room !== at || who < 0) return;
    room.players[who].gone = true; room.conns.delete(who);
    if (!room.playing || !G) return toLobby();
    const s = G.s, theirs = s.turn === who && s.over === null; // their tank is out; if it was their turn, the host moves the game on
    S.retire(s, who);
    const ev = theirs && s.over === null ? S.endTurn(s) : [], snap = S.snapshot(s);
    for (const c of room.conns.values()) c.send({ t: 'act', a: { k: 'state', snap, ev, now: true } });
    G.shot = null; G.queue = []; effects(ev); startTurn(); // a shot in the air is called off; whoever's turn it is takes it again
  };
}
function deliver(m) { for (const [i, c] of room.conns) c.send(m.t === 'lobby' ? { ...m, you: i } : m); handle(m.t === 'lobby' ? { ...m, you: 0 } : m); }
function toLobby() { room.playing = false; deliver({ t: 'lobby', code: room.code, players: room.players, map: room.map }); }
// Tell the others what this phone just did on its turn.
function act(a) { const m = { t: 'act', a }; if (room.host) for (const c of room.conns.values()) c.send(m); else room.conn.send(m); }
function handle(m) {
  if (!room || !m || typeof m !== 'object') return;
  if (m.t === 'no') { leaveRoom(); show('friends'); return fMsg(m.why); }
  if (m.t === 'lobby') {
    room.players = m.players.map(p => ({ name: tidy(p.name), tank: p.tank, gun: p.gun, gone: !!p.gone })); room.me = m.you; room.map = m.map; G = null;
    $('lCode').textContent = m.code;
    $('lPlayers').innerHTML = room.players.map((p, i) => p.gone ? '' : `<div><i style="background:${PAINT[i % 4]}"></i><span>${esc(p.name)}${i === room.me ? ' (you)' : ''}</span><em>${S.TANKS[p.tank].name}, ${S.GUNS[p.gun].name}</em></div>`).join('');
    const n = here().length;
    $('lHint').textContent = room.host ? (n > 1 ? 'Everyone in? Start when you are.' : 'Tell your friends the code. Up to three can join.') : 'Waiting for ' + room.players[0].name + ' to start.';
    if ($('lobby').hidden) garage($('lGarage'), room.pick = myPick(), () => { store.tank = room.pick.tank; store.gun = room.pick.gun; save(); if (room.host) { Object.assign(room.players[0], room.pick); toLobby(); } else room.conn.send({ t: 'pick', ...room.pick }); });
    $('lMap').textContent = mapName(m.map); $('lMap').disabled = !room.host;
    $('lStart').hidden = !room.host; $('lStart').disabled = n < 2;
    show('lobby');
  }
  if (m.t === 'start') {
    const picks = room.players.map(p => ({ name: p.name, tank: p.tank, gun: p.gun }));
    begin('room', m.map, picks, m.seed, 1);
    room.players.forEach((p, i) => { if (p.gone) S.retire(G.s, i); });
    if (!G.s.tanks[G.s.turn].alive) S.endTurn(G.s); // someone who left the room before the start
    startTurn();
  }
  if (m.t === 'act' && G && m.a) { if (m.a.now) { G.queue = []; G.shot = null; G.phase = 'wait'; } G.queue.push(m.a); pump(); }
}
// Play out, in order, what the phone whose turn it is has done.
function pump() {
  while (G && G.phase === 'wait' && G.queue.length) {
    const a = G.queue.shift(), s = G.s;
    if (a.k === 'move') { const t = s.tanks[a.i]; if (t && Number.isFinite(+a.x)) { t.x = S.clamp(+a.x, 40, S.W - 40); t.fuel = Math.max(0, +a.fuel || 0); } }
    else if (a.k === 'abil') effects(S.useAbility(s, a.i, a.dir));
    else if (a.k === 'shot') { G.barrels[a.i] = a.angle; launch(S.startShot(s, a.i, +a.angle, S.clamp(+a.power, 0, 1)), false); beep(220, .18, .2, 'square', 70); }
    else if (a.k === 'rock') { s.seed = a.seed; launch(S.startMeteor(s), false); }
    else if (a.k === 'state') { S.restore(s, a.snap); effects(a.ev || []); startTurn(); }
  }
}

// ---- every frame ----
let then = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - then) / 1000 || 0); then = now;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!G) return g.clearRect(0, 0, W, H);
  const s = G.s;
  if (G.phase === 'fly') {
    for (let k = 0; k < 4 && G.phase === 'fly'; k++) {
      effects(S.tickShot(s, G.shot, dt / 4));
      for (const p of G.shot.ps) if (p.delay <= 0 && Math.random() < .5) G.fx.push({ k: 'puff', x: p.x, y: p.y, age: 0, life: .5 });
      if (G.shot.done) { G.phase = 'hold'; G.hold = .9; }
    }
  } else if (G.phase === 'hold' && G.shot) { G.hold -= dt; if (G.hold <= 0) landed(); }
  if (G.phase === 'bot' && G.botAim) { // the computer's gun swings to its aim, then it fires
    const b = G.botAim, i = s.turn;
    if (b.move) { if (!S.drive(s, i, b.move, 140 * dt)) b.move = 0; } // out of the fire first
    else {
      if (b.ability) { b.ability = false; ability(i, b.dir); }
      b.t -= dt; G.barrels[i] += (b.angle - G.barrels[i]) * Math.min(1, dt * 8);
      if (b.t <= 0) { G.botAim = null; fire(i, b.angle, b.power); }
    }
  }
  if (G.phase === 'aim' && G.go && S.drive(s, s.turn, G.go, 110 * dt)) { // driving, with a thumb on ◀ or ▶
    const i = s.turn, a = G.aim;
    G.unsent = true; paintFuel();
    if (a) a.pts = S.preview(s, i, a.angle, a.power, s.tanks[i].sight);
    if (now - (G.hum || 0) > 90) { G.hum = now; beep(70, .09, .05, 'sawtooth'); }
    if (now - (G.sentAt || 0) > 120) told(i);
  }
  if (room && G.phase === 'aim') { // nobody is kept waiting for ever
    const was = Math.ceil(G.clock); G.clock -= dt;
    if (Math.ceil(G.clock) !== was) $('turn').textContent = 'Your turn · ' + Math.max(0, Math.ceil(G.clock));
    if (G.clock <= 0) { G.aim = null; finger = null; passTurn(); }
  }
  for (const e of G.fx) e.age += dt;
  G.fx = G.fx.filter(e => e.age < e.life);
  // the camera: on the shell while one is flying, otherwise on whoever's turn it is, looking towards the fight
  const cam = G.cam, flying = G.shot && G.shot.ps.find(p => p.delay <= 0), t = s.tanks[s.turn];
  cam.k = Math.min(H / 640, W / 560);
  const rest = 600 - H * .2 / cam.k;
  let tx = t.x + (t.x < S.W / 2 ? 1 : -1) * Math.min(120, W / cam.k * .2), ty = rest;
  if (flying) { tx = flying.x + flying.vx * .12; ty = Math.min(rest, flying.y + H * .12 / cam.k); }
  else if (G.phase === 'hold' || G.phase === 'over') { tx = cam.x; ty = cam.y; }
  const ease = Math.min(1, dt * (flying ? 7 : 3));
  cam.x += (S.clamp(tx, W / 2 / cam.k - 60, S.W - W / 2 / cam.k + 60) - cam.x) * ease; cam.y += (ty - cam.y) * ease;
  G.shake = Math.max(0, (G.shake || 0) - dt);
  const shaken = { ...cam, x: cam.x + Math.sin(now / 13) * G.shake * 18, y: cam.y + Math.cos(now / 11) * G.shake * 18 };
  draw(g, W, H, s, shaken, G.shot, G.fx, G.aim, G.barrels, now);
  const top = (H <= 520 ? 46 : 96) + 8;
  strip(g, 10, top, W - 20, 30, s, cam, W, G.shot);
  // the wind, under the strip
  const wind = s.wind, map = S.MAPS[s.map];
  g.font = '800 13px system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.fillStyle = '#fff';
  const label = !map.wind ? 'No wind' : wind === 0 ? 'Wind: calm' : `Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind)}`.replace(/^Wind ←/, '← Wind');
  g.strokeText(label, W / 2, top + 48); g.fillText(label, W / 2, top + 48);
  if (G.aim && G.aim.pull) { // the pull, as a band from where the finger went down
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.setLineDash([2, 7]); g.lineCap = 'round'; g.beginPath(); g.moveTo(from[0], from[1]); g.lineTo(G.aim.pull[0], G.aim.pull[1]); g.stroke(); g.setLineDash([]);
    g.fillStyle = G.aim.power >= .12 ? '#ffd23f' : '#888'; g.beginPath(); g.arc(G.aim.pull[0], G.aim.pull[1], 9 + 9 * G.aim.power, 0, 7); g.fill();
  }
}
resize(); show('menu'); requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('test')) window.SV = { get G() { return G; }, S, fire, ability, go, halt, store }; // for the automated checks
if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {});
