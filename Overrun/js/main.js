// Overrun: the screen. sim.js runs the fight, bot.js plays the empty seats, draw.js paints it; this file is
// the sticks and buttons, the menus, the sounds, a chapter from briefing to result, and rooms for friends.
import { create, step, DT, DIFFS, WEAPONS, HEALS, THROWS, KINDS, KIND_LIST, WEAPON_LIST, walk, blankInput, carryOut } from './sim.js';
import { botInput } from './bot.js';
import { CAMPAIGNS, MAPS, mapById } from './maps.js';
import { pack, blank, unpack, ease } from './wire.js';
import { makeScene, render, feed, PAINT } from './draw.js';
import { hostRoom, joinRoom, makeCode } from './net.js';

const $ = id => document.getElementById(id);
const cv = $('c'), g = cv.getContext('2d');
const BOTS = ['Mara', 'Okon', 'Tess', 'Rafe'];

// ---- what is kept on the phone: settings, which chapters are done, and the run in progress ----
const KEY = 'overrun.v1';
const store = Object.assign({ sound: true, name: '', diff: 1, bots: true, done: {}, best: {}, run: null }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* private window */ } };

// ---- sound: everything is made on the spot from tones and hiss ----
let ac = null, hiss = null, lastShot = 0;
function audio() {
  if (!store.sound) return null;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    return ac;
  } catch { return null; }
}
function tone(f, len = .1, vol = .1, type = 'triangle', f2 = f, at = 0) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), v = a.createGain(), t = a.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + len);
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(v).connect(a.destination); o.start(t); o.stop(t + len);
}
function noise(len = .1, vol = .1, freq = 1500, f2 = freq, kind = 'lowpass') {
  const a = audio(); if (!a) return;
  const s = a.createBufferSource(), fl = a.createBiquadFilter(), v = a.createGain(), t = a.currentTime;
  s.buffer = hiss; s.loop = true; fl.type = kind; fl.frequency.setValueAtTime(freq, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + len);
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(fl).connect(v).connect(a.destination); s.start(t, Math.random() * .5); s.stop(t + len);
}
const CUES = [[330, 220], [520, 620], [880, 660], [180, 240], [300, 200], [140, 110], [700, 900], [160, 120]]; // one motif per special
function sound(e) {
  const k = e[0], pl = V.ps[me], who = i => V.ps[i] ? (i === me ? 'You' : V.ps[i].name) : 'Someone';
  const near = (x, y) => pl ? Math.max(0, 1 - Math.hypot(pl.x - x, pl.y - y) / 22) : 0;
  if (k === 's') { const now = performance.now(); if (now - lastShot < 38) return; lastShot = now; const v = near(e[1], e[2]) * (e[5] === me ? 1 : .6), w = WEAPON_LIST[e[6]]; if (v > .05) noise(w === 'shotgun' || w === 'autoshot' ? .22 : w === 'hunting' || w === 'magnum' ? .25 : .09, .16 * v, w === 'crossbow' ? 700 : w === 'shotgun' || w === 'autoshot' ? 900 : 2200, 300); }
  else if (k === 'arc') tone(900, .12, .06, 'sawtooth', 200);
  else if (k === 'flame') noise(.2, .05, 900, 500);
  else if (k === 'saw') tone(95, .12, .07, 'sawtooth', 110);
  else if (k === 'thump') tone(160, .15, .15, 'sine', 60);
  else if (k === 'die') { if (near(e[1], e[2]) > .4 && Math.random() < .5) tone(160 + Math.random() * 60, .12, .035, 'sawtooth', 70); }
  else if (k === 'boom') { const v = near(e[1], e[2]); noise(.7, .35 * v + .05, 500, 60); tone(70, .5, .25 * v, 'sine', 30); }
  else if (k === 'burst' || k === 'splat') noise(.3, .15 * near(e[1], e[2]), 400, 150);
  else if (k === 'whoosh') noise(.6, .15, 600, 1500);
  else if (k === 'flash') { noise(.2, .2, 4000, 2000, 'highpass'); tone(2400, .8, .04, 'sine'); }
  else if (k === 'horde') { banner('HORDE', '', 2.4, true); tone(55, 1.6, .22, 'sawtooth', 130); noise(1.6, .12, 300, 900); }
  else if (k === 'cue') { const c = CUES[(e[1] - 2 + 8) % 8]; tone(c[0], .22, .1, 'square', c[1]); tone(c[1], .3, .1, 'square', c[0], .24); note('You hear a ' + KINDS[KIND_LIST[e[1]]].n + '.', 3.5); }
  else if (k === 'boss') { banner('SOMETHING BIG', 'All of you, on it.', 3, true); tone(48, 1.2, .3, 'sine', 40); tone(52, 1.2, .25, 'sawtooth', 36, .3); }
  else if (k === 'bossdead') { note('It is down.', 4); tone(220, .2, .12); tone(330, .4, .12, 'triangle', 330, .2); }
  else if (k === 'tell') { if (near(e[1], e[2]) > .2) tone(e[3] === 2 ? 900 : 260, e[3] === 2 ? 2 : .3, .08, e[3] === 2 ? 'sawtooth' : 'square', e[3] === 2 ? 1300 : 180); }
  else if (k === 'say') { if (e[1]) { note(e[1], 5); tone(520, .1, .08); tone(780, .16, .08, 'triangle', 780, .1); } }
  else if (k === 'done') { tone(660, .12, .1); tone(990, .3, .1, 'triangle', 990, .12); }
  else if (k === 'woke') { banner('THEY ARE AWAKE', '', 2.6, true); tone(70, 1.4, .25, 'sawtooth', 160); }
  else if (k === 'alarm') { note('A car alarm!', 3); for (let i = 0; i < 6; i++) tone(i % 2 ? 880 : 660, .16, .1, 'square', i % 2 ? 880 : 660, i * .18); }
  else if (k === 'train') { banner('TRAIN', 'Get off the rails.', 3, true); tone(310, 1.1, .16, 'sawtooth', 300); tone(370, 1.1, .12, 'sawtooth', 360); }
  else if (k === 'bolt') noise(1.6, .22, 220, 60);
  else if (k === 'flick') tone(90, .08, .05, 'square');
  else if (k === 'gate') { noise(.8, .15, 300, 120); note('The way is open.', 3); }
  else if (k === 'click') tone(700, .08, .1, 'square');
  else if (k === 'door') noise(.12, .08 * near(e[1], e[2]), 500, 200);
  else if (k === 'smash' || k === 'bang') noise(.15, .14 * near(e[1], e[2]), 300, 100);
  else if (k === 'clang') tone(1300, .08, .05 * near(e[1], e[2]), 'square', 900);
  else if (k === 'ow') { if (e[1] === me) tone(130, .12, .16, 'sawtooth', 70); }
  else if (k === 'down') { note(who(e[1]) + (e[1] === me ? ' are down!' : ' is down!'), 4); tone(300, .5, .15, 'sawtooth', 90); }
  else if (k === 'dead') { note(who(e[1]) + (e[1] === me ? ' are gone. The others can still find you.' : ' is gone.'), 5); tone(200, .9, .15, 'sine', 60); }
  else if (k === 'up' || k === 'back') { note(who(e[1]) + (e[1] === me ? ' are' : ' is') + ' back on ' + (e[1] === me ? 'your' : 'their') + ' feet.', 3); tone(440, .12, .1); tone(660, .2, .1, 'triangle', 660, .12); }
  else if (k === 'pin') { note(who(e[1]) + (e[1] === me ? ' are pinned! Call for help.' : ' is pinned! Shove it off.'), 4); tone(500, .3, .12, 'square', 250); }
  else if (k === 'heal') { if (e[1] === me) tone(520, .25, .08, 'sine', 780); }
  else if (k === 'pick' || k === 'ammo') { if (e[1] === me) tone(880, .06, .07); }
  else if (k === 'reload') { if (e[1] === me) { tone(300, .04, .06, 'square'); tone(420, .04, .06, 'square', 420, .12); } }
  else if (k === 'shove' || k === 'throw') { if (e[1] === me) noise(.1, .1, 500, 200); }
}

// ---- the screen ----
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); }
addEventListener('resize', resize);
let bannerT = 0, noteT = 0;
function banner(big, small, secs, red) { const b = $('banner'); b.hidden = false; b.innerHTML = esc(big) + (small ? `<small>${esc(small)}</small>` : ''); b.classList.toggle('red', !!red); bannerT = secs; }
function note(text, secs) { const n = $('note'); n.hidden = false; n.textContent = text; noteT = secs; }
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

// ---- the controls: two thumbs on glass, or keys and a mouse ----
const ctl = blankInput(), keys = new Set(), sticks = { mv: null, aim: null }, mouse = { x: 0, y: 0, down: false, used: false };
let holdUse = false, holdHeal = false, aimA = 0;
cv.addEventListener('pointerdown', e => {
  if (!V) return; audio();
  if (e.pointerType === 'mouse') { mouse.used = true; mouse.x = e.clientX; mouse.y = e.clientY; if (e.button === 0) mouse.down = true; if (e.button === 2) ctl.sh++; return; }
  mouse.used = false;
  const s = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), far: 0 };
  if (e.clientX < W / 2) { if (!sticks.mv) sticks.mv = s; } else if (!sticks.aim) sticks.aim = s;
  try { cv.setPointerCapture(e.pointerId); } catch { /* gone already */ }
});
cv.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { mouse.used = true; mouse.x = e.clientX; mouse.y = e.clientY; return; }
  for (const s of [sticks.mv, sticks.aim]) if (s && s.id === e.pointerId) { s.x = e.clientX; s.y = e.clientY; s.far = Math.max(s.far, Math.hypot(s.x - s.ox, s.y - s.oy)); }
});
const lift = e => {
  if (e.pointerType === 'mouse') { if (e.button === 0) mouse.down = false; return; }
  if (sticks.mv && sticks.mv.id === e.pointerId) sticks.mv = null;
  if (sticks.aim && sticks.aim.id === e.pointerId) { if (performance.now() - sticks.aim.t0 < 230 && sticks.aim.far < 12) ctl.sh++; sticks.aim = null; } // a tap shoves
};
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || !V) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!keys.has(k)) { if (k === 'q') ctl.sw++; if (k === 'g') ctl.th++; if (k === 'r') ctl.rl++; if (k === ' ') ctl.sh++; }
  keys.add(k); if (k === ' ' || k.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => { keys.clear(); mouse.down = false; });
function hold(el, set) {
  el.addEventListener('pointerdown', e => { set(true); el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch { /* fine */ } });
  const up = () => { set(false); el.classList.remove('on'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
hold($('bUse'), v => holdUse = v); hold($('bHeal'), v => holdHeal = v);
$('bThrow').addEventListener('pointerdown', () => ctl.th++); $('bSwap').addEventListener('pointerdown', () => ctl.sw++);
$('bShove').addEventListener('pointerdown', () => ctl.sh++); $('wpn').addEventListener('pointerdown', () => ctl.rl++);
function readControls() {
  let mx = (keys.has('d') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('a') || keys.has('ArrowLeft') ? 1 : 0), my = (keys.has('s') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('w') || keys.has('ArrowUp') ? 1 : 0);
  if (sticks.mv) { const s = sticks.mv, dx = s.x - s.ox, dy = s.y - s.oy, d = Math.hypot(dx, dy); if (d > 6) { const k = Math.min(1, d / 46) / d; mx = dx * k; my = dy * k; } }
  let fire = false;
  if (sticks.aim) { const s = sticks.aim, dx = s.x - s.ox, dy = s.y - s.oy; if (Math.hypot(dx, dy) > 12) { aimA = Math.atan2(dy, dx); fire = true; } }
  else if (mouse.used && V) { const p = V.ps[me]; aimA = Math.atan2(mouse.y - (H / 2 + (p.y - cam.y) * cam.s), mouse.x - (W / 2 + (p.x - cam.x) * cam.s)); fire = mouse.down; }
  else if ((mx || my) && !mouse.used) aimA = Math.atan2(my, mx); // with one thumb down, face the way you walk
  ctl.mx = mx; ctl.my = my; ctl.a = aimA; ctl.f = fire; ctl.u = holdUse || keys.has('e'); ctl.h = holdHeal || keys.has('h');
  return ctl;
}
function resetControls() { sticks.mv = sticks.aim = null; holdUse = holdHeal = false; mouse.down = false; keys.clear(); }

// ---- a chapter ----
// G is the fight itself (only on the phone that runs it: alone, or hosting). V is this phone's copy of it, which
// is what gets drawn; alone and hosting it is filled from G the same way a friend's phone fills it from the host.
let G = null, V = null, scene = null, me = 0, run = null, room = null, owed = 0, ticks = 0, seen = {}, fxMine = [], shown = false, sendAt = 0, hudAt = 0, quitAt = 0;
const cam = { x: 0, y: 0, s: 32 }, inputs = [], idle = blankInput();
const SCREENS = ['menu', 'camps', 'chaps', 'friends', 'lobby', 'result', 'help'];
function show(name) {
  for (const s of SCREENS) $(s).hidden = s !== name;
  $('hud').hidden = !V || (name !== null && name !== 'result');
  if (!V || name) { $('banner').hidden = $('note').hidden = true; }
  if (name === 'menu') {
    $('mSound').textContent = store.sound ? 'Sound on' : 'Sound off';
    const r = store.run, d = r && mapById(r.map);
    $('mGo').hidden = !d; if (d) $('mGo').textContent = `Continue: ${CAMPAIGNS[d.camp].name} ${d.no + 1}`;
    $('mPlay').classList.toggle('alt', !!d); $('mFriends').classList.toggle('alt', !d);
  }
}
// names: [{ name, bot }] in seat order; you: this phone's seat; hosting: this phone runs the fight.
function begin(mapId, diff, names, you, carry, seed, hosting, live) {
  const d = mapById(mapId);
  V = blank(mapId, diff, names); me = you; scene = makeScene(V.map); shown = false; owed = 0; ticks = 0; seen = {}; fxMine = [];
  G = hosting ? create(mapId, { seed, diff, players: names, carry }) : null;
  cam.x = V.map.start[0]; cam.y = V.map.start[1]; aimA = 0;
  resetControls(); show(null);
  if (!live) banner(d.n, d.brief, 6);
  audio();
}
function seats(people, bots) { const out = people.map(n => ({ name: n })); while (bots && out.length < 4) out.push({ name: BOTS[out.length], bot: true }); return out; }
function solo(mapId, diff, bots, carry) {
  run = { map: mapId, diff, bots, carry: carry || null };
  begin(mapId, diff, seats([store.name || 'You'], bots), 0, carry, (Math.random() * 1e9) | 0, true);
}
function finish() {
  shown = true; const d = V.def, won = V.over === 'won', host = !room || room.host;
  if (won && host) { store.done[d.id] = Math.max(store.done[d.id] || 0, V.diff + 1); if (!store.best[d.id] || V.t < store.best[d.id]) store.best[d.id] = Math.round(V.t); }
  const next = MAPS.find(m => m.camp === d.camp && m.no === d.no + 1), carry = won && G ? carryOut(G) : null;
  if (host && !room) { store.run = won ? (next ? { map: next.id, diff: V.diff, bots: run.bots, carry } : null) : { map: d.id, diff: V.diff, bots: run.bots, carry: run.carry }; }
  save();
  if (won) { tone(523, .15, .12); tone(659, .15, .12, 'triangle', 659, .15); tone(784, .4, .12, 'triangle', 784, .3); } else tone(180, 1.2, .18, 'sawtooth', 50);
  results({ kind: `${CAMPAIGNS[d.camp].name} · chapter ${d.no + 1} of 5 · ${DIFFS[V.diff].n}`, big: won ? (next ? 'Safe' : 'Campaign complete') : 'Overrun', sub: won ? `${d.n}, in ${clock(V.t)}` : V.why,
    rows: V.ps.slice().sort((a, b) => b.kills - a.kills).map(p => ({ colour: PAINT[p.i % 4], name: p.name + (p.bot ? ' (bot)' : ''), right: p.kills + ' killed' })),
    note: !host ? 'Waiting for ' + room.players[0].name + '.' : won && next ? 'Next: ' + next.n + '. You keep your guns and your wounds.' : '',
    a: !host ? null : won ? (next ? ['Next chapter', () => go(next.id, carry)] : ['Campaigns', () => leaveTo('camps')]) : ['Try again', () => go(d.id, run.carry)],
    b: !host ? null : won ? ['Play it again', () => go(d.id, run.carry)] : ['Pick another chapter', () => leaveTo('camps')] });
}
function go(mapId, carry) { if (room) { room.pick.map = mapId; hostStart(carry); } else solo(mapId, run.diff, run.bots, carry); }
function leaveTo(where) { if (room) { stopGame(); toLobby(); } else { stopGame(); if (where === 'camps') openCamps('solo'); else show('menu'); } }
function stopGame() { G = null; V = null; scene = null; }
let onA = null, onB = null;
function results(r) {
  $('rKind').textContent = r.kind; $('rBig').textContent = r.big; $('rSub').textContent = r.sub || ''; $('rNote').textContent = r.note || '';
  $('rRows').innerHTML = r.rows.map(x => `<div><i style="background:${x.colour}"></i><span>${esc(x.name)}</span><b>${esc(x.right)}</b></div>`).join('');
  $('rA').hidden = !r.a; $('rB').hidden = !r.b;
  if (r.a) { $('rA').textContent = r.a[0]; onA = r.a[1]; } if (r.b) { $('rB').textContent = r.b[0]; onB = r.b[1]; }
  show('result');
}
$('rA').onclick = () => onA && onA(); $('rB').onclick = () => onB && onB();
$('rC').onclick = () => home();
function home() { leaveRoom(); stopGame(); show('menu'); }
$('quit').onclick = () => { const now = performance.now(); if (now - quitAt < 2500) { $('quit').classList.remove('sure'); if (room && room.host && G) { stopGame(); toLobby(); } else home(); } else { quitAt = now; $('quit').classList.add('sure'); note('Tap again to leave.', 2.5); } };

// ---- menus ----
let picking = 'solo', sel = { camp: 0, map: 0, diff: store.diff, bots: store.bots };
function openCamps(why) {
  picking = why;
  $('cList').innerHTML = CAMPAIGNS.map((c, i) => { const n = c.maps.filter(m => store.done[m.id]).length; return `<button data-i="${i}">${esc(c.name)}<small>${esc(c.blurb)}</small><small><b>${n} of 5</b> chapters cleared</small></button>`; }).join('');
  show('camps');
}
function openChaps(ci) {
  const c = CAMPAIGNS[ci]; sel.camp = ci; if (mapById(sel.map)?.camp !== ci) sel.map = c.maps[0].id;
  $('hName').textContent = c.name; $('hBlurb').textContent = c.blurb;
  $('hList').innerHTML = c.maps.map(m => { const dn = store.done[m.id]; return `<button data-i="${m.id}" class="${m.id === sel.map ? 'sel' : ''}">${m.no + 1}. ${esc(m.n)}${m.finale ? ' · finale' : ''}<small>${esc(m.brief)}</small>${dn ? `<small><b>Cleared on ${DIFFS[dn - 1].n}</b>${store.best[m.id] ? ' in ' + clock(store.best[m.id]) : ''}</small>` : ''}</button>`; }).join('');
  $('hDiff').innerHTML = DIFFS.map((d, i) => `<button data-i="${i}" class="${i === sel.diff ? 'sel' : ''}">${d.n}</button>`).join('');
  $('hBots').textContent = sel.bots ? 'Bots fill the empty seats' : 'No bots: only people'; $('hStart').textContent = picking === 'room' ? 'Choose' : 'Start';
  show('chaps');
}
$('mPlay').onclick = () => openCamps('solo');
$('mGo').onclick = () => { const r = store.run; if (r && mapById(r.map)) solo(r.map, r.diff, r.bots, r.carry); };
$('cList').onclick = e => { const b = e.target.closest('button'); if (b) openChaps(+b.dataset.i); };
$('hList').onclick = e => { const b = e.target.closest('button'); if (b) { sel.map = +b.dataset.i; openChaps(sel.camp); } };
$('hDiff').onclick = e => { const b = e.target.closest('button'); if (b) { sel.diff = +b.dataset.i; openChaps(sel.camp); } };
$('hBots').onclick = () => { sel.bots = !sel.bots; openChaps(sel.camp); };
$('hBack').onclick = () => openCamps(picking);
$('cBack').onclick = () => { if (picking === 'room') toLobby(); else show('menu'); };
$('hStart').onclick = () => {
  store.diff = sel.diff; store.bots = sel.bots; save();
  if (picking === 'room') { room.pick = { map: sel.map, diff: sel.diff, bots: sel.bots }; toLobby(); } else solo(sel.map, sel.diff, sel.bots, null);
};
$('mHelp').onclick = () => show('help');
$('mSound').onclick = () => { store.sound = !store.sound; save(); show('menu'); tone(660); };
for (const b of document.querySelectorAll('.back')) b.onclick = () => show('menu');

// ---- rooms: the same chapter with friends, each on their own phone ----
// One phone hosts and runs the fight; the others send what their thumbs are doing and are sent pictures of it.
//   room on the host: { host, code, net, players: [{ name, conn }], pick: { map, diff, bots }, seatOf (conn -> seat), in (seat -> input) }
// To the host:    hi { name }   in { i: [mx, my, a, fire, use, heal, swap, throw, shove, reload] }
// From the host:  lobby { code, players, pick, you }   start { map, diff, names, you, live }   s (a picture, see wire.js)   no { why }
const tidy = name => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Survivor';
const fMsg = t => { $('fMsg').textContent = t; };
$('mFriends').onclick = () => { $('name').value = store.name; fMsg(''); show('friends'); };
$('name').onchange = () => { store.name = tidy($('name').value); save(); };
$('fHost').onclick = async () => {
  $('name').onchange(); fMsg('Opening a room…');
  for (let tries = 0; tries < 4; tries++) {
    const code = makeCode();
    try {
      const net = await hostRoom(code);
      room = { host: true, code, net, players: [{ name: store.name, conn: null }], pick: { map: sel.map, diff: store.diff, bots: true }, seatOf: new Map(), in: [], q: new Map(), seen: new Map() };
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
    room = { host: false, code, conn, players: [], pick: null };
    conn.ondata = m => { try { handle(m); } catch (e) { console.error(e); } };
    conn.onclose = () => { if (room && room.conn === conn) { room = null; stopGame(); show('friends'); fMsg('The host closed the room.'); } };
    conn.send({ t: 'hi', name: store.name });
  } catch (e) { fMsg(e && e.message && /Room|answer/.test(e.message) ? e.message + '.' : 'Could not join. Are you online?'); }
};
$('code').onkeydown = e => { if (e.key === 'Enter') $('fJoin').click(); };
$('lMap').onclick = () => { if (room.host) { sel.map = room.pick.map; sel.diff = room.pick.diff; sel.bots = room.pick.bots; openChaps(mapById(room.pick.map).camp); picking = 'room'; } };
$('lDiff').onclick = () => { if (room.host) { room.pick.diff = (room.pick.diff + 1) % DIFFS.length; toLobby(); } };
$('lBots').onclick = () => { if (room.host) { room.pick.bots = !room.pick.bots; toLobby(); } };
$('lStart').onclick = () => { if (room.host) hostStart(null); };
$('lLeave').onclick = home;
function leaveRoom() {
  const r = room; room = null; if (!r) return;
  try { if (r.host) { for (const p of r.players) if (p.conn) p.conn.close(); r.net.close(); } else r.conn.close(); } catch { /* already gone */ }
}
function hostConn(conn) {
  const mine = room; let joined = false;
  conn.ondata = m => {
    if (room !== mine || !m || typeof m !== 'object') return;
    if (m.t === 'hi' && !joined) {
      if (G && !G.over) { // a chapter is under way: take over a bot's seat
        const p = G.ps.find(p => p.bot); if (!p) return conn.send({ t: 'no', why: 'That room is full.' });
        joined = true; p.bot = false; p.bm = null; p.name = tidy(m.name); room.players.push({ name: p.name, conn }); room.seatOf.set(conn, p.i); room.q.set(conn, []); room.seen.set(conn, {});
        return conn.send({ t: 'start', map: G.def.id, diff: G.diff, names: G.ps.map(q => ({ name: q.name, bot: q.bot })), you: p.i, live: true });
      }
      if (room.players.length >= 4) return conn.send({ t: 'no', why: 'That room is full.' });
      joined = true; room.players.push({ name: tidy(m.name), conn }); if (!V) toLobby(); else sendLobby();
    } else if (!joined) return;
    else if (m.t === 'in' && Array.isArray(m.i) && room.seatOf.has(conn)) {
      const a = m.i, n = v => typeof v === 'number' && isFinite(v) ? v : 0, c = v => Math.max(-1, Math.min(1, n(v)));
      room.in[room.seatOf.get(conn)] = { mx: c(a[0]), my: c(a[1]), a: n(a[2]), f: !!a[3], u: !!a[4], h: !!a[5], sw: n(a[6]) | 0, th: n(a[7]) | 0, sh: n(a[8]) | 0, rl: n(a[9]) | 0 };
    }
  };
  conn.onclose = () => {
    if (room !== mine || !joined) return;
    const seat = room.seatOf.get(conn); room.players = room.players.filter(p => p.conn !== conn); room.seatOf.delete(conn); room.q.delete(conn); room.seen.delete(conn);
    if (G && seat !== undefined && G.ps[seat]) { G.ps[seat].bot = true; G.ps[seat].name += ' (bot)'; room.in[seat] = null; } // a bot plays on for whoever left
    if (!V) toLobby();
  };
}
function sendLobby() { for (const [i, p] of room.players.entries()) if (p.conn) p.conn.send({ t: 'lobby', code: room.code, players: room.players.map(q => ({ name: q.name })), pick: room.pick, you: i }); }
function toLobby() { sendLobby(); handle({ t: 'lobby', code: room.code, players: room.players.map(q => ({ name: q.name })), pick: room.pick, you: 0 }); }
function hostStart(carry) {
  const p = room.pick, names = seats(room.players.map(q => q.name), p.bots), seed = (Math.random() * 1e9) | 0;
  run = { map: p.map, diff: p.diff, bots: p.bots, carry: carry || null };
  room.seatOf.clear(); room.in = []; room.q.clear(); room.seen.clear();
  for (const [i, q] of room.players.entries()) if (q.conn) { room.seatOf.set(q.conn, i); room.q.set(q.conn, []); room.seen.set(q.conn, {}); q.conn.send({ t: 'start', map: p.map, diff: p.diff, names, you: i }); }
  begin(p.map, p.diff, names, 0, carry, seed, true);
}
function sendPictures() { for (const [conn, seat] of room.seatOf) conn.send(pack(G, seat, room.seen.get(conn), room.q.get(conn).splice(0))); }
function handle(m) {
  if (!room || !m || typeof m !== 'object') return;
  if (m.k === 's') { if (V && !room.host && Array.isArray(m.ps) && Array.isArray(m.zs)) unpack(V, m, me); return; }
  if (m.t === 'no') { leaveRoom(); show('friends'); return fMsg(m.why); }
  if (m.t === 'lobby') {
    room.players = room.host ? room.players : m.players.map(p => ({ name: tidy(p.name) })); room.pick = m.pick; stopGame();
    const d = mapById(m.pick.map), n = m.players.length;
    $('lCode').textContent = m.code;
    $('lPlayers').innerHTML = m.players.map((p, i) => `<div><i style="background:${PAINT[i % 4]}"></i><span>${esc(tidy(p.name))}${i === m.you ? ' (you)' : ''}${i === 0 ? ' · host' : ''}</span></div>`).join('');
    $('lHint').textContent = room.host ? (n > 1 ? 'Everyone in? Pick a chapter and start.' : 'Tell your friends the code. Up to three can join, now or once you have started.') : 'Waiting for ' + tidy(m.players[0].name) + ' to start.';
    $('lMap').textContent = `${CAMPAIGNS[d.camp].name} · ${d.no + 1}. ${d.n}`; $('lBrief').textContent = d.brief;
    $('lDiff').textContent = DIFFS[m.pick.diff].n; $('lBots').textContent = m.pick.bots ? 'Bots: on' : 'Bots: off';
    $('lMap').disabled = $('lDiff').disabled = $('lBots').disabled = !room.host; $('lStart').hidden = !room.host;
    show('lobby');
  }
  if (m.t === 'start' && !room.host) begin(m.map, m.diff, m.names, m.you, null, 0, false, m.live);
}

// ---- every frame ----
let then = 0, auto = false; // auto: the test hook lets a bot hold this phone's sticks
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - then) / 1000 || 0); then = now;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!V) { g.clearRect(0, 0, W, H); return; }
  const inp = readControls(), pl = V.ps[me];
  if (G) {
    for (owed += dt; owed >= DT && !G.over; owed -= DT) {
      for (const p of G.ps) inputs[p.i] = p.i === me && !auto ? inp : p.i === me ? botInput(G, p, DT) : p.bot ? botInput(G, p, DT) : (room && room.in[p.i]) || idle;
      step(G, inputs); ticks++;
      if (G.fx.length) { for (const e of G.fx) fxMine.push(e); if (room) for (const q of room.q.values()) { for (const e of G.fx) q.push(e); if (q.length > 500) q.splice(0, q.length - 500); } G.fx.length = 0; }
      if (room && (ticks % 3 === 0 || G.over)) sendPictures();
    }
    if (owed > .4) owed = 0;
    unpack(V, pack(G, me, seen, fxMine.splice(0)), me);
    const p = G.ps[me]; pl.x = pl.tx = p.x; pl.y = pl.ty = p.y; pl.a = p.a;
  } else {
    pl.a = inp.a;
    if (pl.st === 0 && !pl.pin && pl.mg < 0) walk(V, pl, inp.mx, inp.my, dt); // my own guess at where I am; the host corrects it
    if (now - sendAt > 50 && room) { sendAt = now; room.conn.send({ t: 'in', i: [Math.round(inp.mx * 100) / 100, Math.round(inp.my * 100) / 100, Math.round(inp.a * 100) / 100, inp.f ? 1 : 0, inp.u ? 1 : 0, inp.h ? 1 : 0, inp.sw, inp.th, inp.sh, inp.rl] }); }
  }
  ease(V, me, dt);
  for (const e of V.fx.splice(0)) { feed(scene, V, e, me); sound(e); }
  // the view follows this phone's survivor, a little ahead of where they aim; when they are gone, a friend
  const eye = pl.st !== 2 ? pl : V.ps.find(p => p.st !== 2) || pl, k = Math.min(1, dt * 7);
  cam.s = Math.max(20, Math.min(Math.max(W, H) / 27, Math.min(W, H) / 12.5));
  cam.x += (eye.x + Math.cos(eye.a) * 1.6 - cam.x) * k; cam.y += (eye.y + Math.sin(eye.a) * 1.6 - cam.y) * k;
  render(g, scene, V, me, cam, W, H, now / 1000, dt);
  for (const s of [sticks.mv, sticks.aim]) if (s) { g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 2; g.beginPath(); g.arc(s.ox, s.oy, 46, 0, 7); g.stroke(); const d = Math.hypot(s.x - s.ox, s.y - s.oy), f = d > 46 ? 46 / d : 1; g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(s.ox + (s.x - s.ox) * f, s.oy + (s.y - s.oy) * f, 20, 0, 7); g.fill(); }
  if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').hidden = true;
  if (noteT > 0 && (noteT -= dt) <= 0) $('note').hidden = true;
  if (now - hudAt > 110) { hudAt = now; hud(pl, now); }
  if (V.over && !shown) finish();
}
function hud(pl, now) {
  if (now - quitAt > 2500) $('quit').classList.remove('sure');
  $('team').innerHTML = V.ps.map(p => `<div class="${p.st === 1 ? 'down' : p.st === 2 ? 'dead' : ''}"><i style="width:${p.st === 0 ? Math.max(0, p.hp) : p.st === 1 ? p.hp / 3 : 0}%;background:${p.st === 1 ? '#ff5a4f' : PAINT[p.i % 4]}"></i><span>${esc(p.name)}${p.st === 1 ? ' · down' : p.st === 2 ? ' · gone' : ''}${p.downs >= 2 && p.st === 0 ? ' · last legs' : ''}</span></div>`).join('');
  $('tSay').textContent = V.hud.say || ''; $('tNum').textContent = [V.hud.num, V.hud.lim ? clock(V.hud.lim) + ' left' : ''].filter(Boolean).join(' · ');
  const mt = V.mods.quiet ? [V.noise, 'noise'] : V.mods.cold ? [pl.cold, 'cold'] : null;
  $('meter').hidden = !mt; if (mt) { $('meter').firstElementChild.style.width = Math.max(0, Math.min(100, mt[0] * 100)) + '%'; $('meter').firstElementChild.style.background = mt[1] === 'cold' ? '#8fd0ff' : '#ff5a4f'; $('meter').lastElementChild.textContent = mt[1]; }
  const Wp = WEAPONS[pl.wk] || WEAPONS.pistol;
  $('wName').textContent = pl.st === 2 ? 'Gone' : pl.rl ? 'Reloading' : Wp.n; $('wAmmo').textContent = pl.st === 2 ? (pl.dead > 0 ? 'back in ' + pl.dead : '…') : (pl.clip < 0 ? '∞' : pl.clip) + (pl.mg >= 0 ? '' : ' / ' + (pl.res < 0 ? '∞' : pl.res));
  $('wpn').classList.toggle('low', pl.clip >= 0 && pl.clip <= Wp.clip * .2);
  $('bUse').hidden = !pl.hint; if (pl.hint) $('bUse').textContent = pl.hint;
  $('bHeal').hidden = !pl.heal; if (pl.heal) $('bHeal').textContent = HEALS[pl.heal];
  $('bThrow').hidden = !pl.thr; if (pl.thr) $('bThrow').textContent = THROWS[pl.thr];
  $('bSwap').textContent = pl.carry >= 0 ? 'Drop' : 'Swap'; $('bSwap').hidden = pl.carry < 0 && !pl.prim;
}
resize(); show('menu');
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('test')) window.OV = { get G() { return G; }, get V() { return V; }, get room() { return room; }, set auto(v) { auto = v; }, ctl, keys, store, solo, cam, mouse }; // for the automated checks

if ('serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {});
