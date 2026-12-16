// Overrun: drawing. The ground is painted once, in squares of 16 by 16 tiles, and kept; everything that
// moves is drawn over it each frame, and the dark is laid on top with holes cut in it for torches and fires.
// This file reads the phone's copy of the game (see wire.js) and never changes it.
import { FLOOR, WALL, LOW, WATER, DOOR, GATE } from './gen.js';

export const PAINT = ['#58c7f3', '#ffb454', '#a5dd6b', '#f28dbb'];
const TP = 24, CH = 16;
// A look: ground, paved, indoors, planks, grass, steel, wall top, wall face, water, trees.
const LOOKS = {
  city: ['#4b4a46', '#3d3e42', '#5c5449', '#7a6448', '#42603c', '#5a6068', '#24252b', '#6e5c4d', '#2a5670', '#2f5d34'],
  night: ['#373943', '#2c2e38', '#4b4741', '#5e5040', '#2e4a3a', '#4a505c', '#181a22', '#4c4858', '#1c3a55', '#234a30'],
  metro: ['#3e3e3e', '#5b574e', '#4a4a4a', '#6a5a46', '#3c4a3a', '#525860', '#1b1b1f', '#5e5e64', '#2a4a5a', '#2f4d34'],
  mall: ['#59534b', '#4c4c52', '#6f6759', '#7d6a50', '#4a6a44', '#6a7078', '#27232a', '#8c715c', '#2f6f8a', '#3a6a3c'],
  rail: ['#4f483e', '#46423c', '#5c5449', '#74603f', '#4a5a38', '#5c6066', '#2a2622', '#7c4c36', '#2a5670', '#35552f'],
  hospital: ['#56615f', '#4b5353', '#7d8b89', '#7a6a55', '#4a6a4c', '#73808a', '#2b3437', '#b9c5c1', '#3a7a90', '#356238'],
  lab: ['#4c525c', '#444a54', '#6d7581', '#6a6458', '#3f5a48', '#5b6573', '#20262e', '#8f9bad', '#2f6a8a', '#2f5a40'],
  plant: ['#4f4b45', '#45433f', '#5f5b53', '#74603f', '#4a5636', '#595f66', '#26221e', '#7e6b4f', '#2c5a66', '#34522e'],
  hive: ['#3e2d34', '#3a2a32', '#4b3641', '#5a4238', '#46382e', '#4a3c46', '#1d1218', '#6c3b4d', '#3a5a3c', '#5a2c3e'],
  forest: ['#5b5241', '#4c4a44', '#5e5546', '#7a6448', '#40633a', '#5a6068', '#1f3d24', '#5a4634', '#2f6480', '#2c5a30'],
  farm: ['#7a6646', '#5c5648', '#6a5c48', '#86704c', '#6f7b3d', '#62666a', '#2c2a20', '#8a4a34', '#3a6a7a', '#8a9a3a'],
  swamp: ['#4c4a36', '#45453c', '#5a5244', '#7b654a', '#4b5b35', '#525a58', '#1d3322', '#5a4a38', '#3d5b4b', '#2a4a2c'],
  harbour: ['#4d4f52', '#4a4e55', '#5c564c', '#76634b', '#4a6040', '#5c646c', '#22262c', '#6a5a4e', '#22485e', '#2f5a36'],
  autumn: ['#5f5139', '#4c4840', '#5e5546', '#7a6448', '#6b6b39', '#5a6068', '#3a2a1c', '#6a4a34', '#2f6078', '#a9652b'],
  mine: ['#4b4139', '#443c36', '#554a40', '#74603f', '#4a4a34', '#555a5e', '#221c18', '#5b4b3d', '#2c4a52', '#3a4a2c'],
  snow: ['#d5dde2', '#b9c3ca', '#6a6258', '#8a765a', '#c6d1d8', '#7c8890', '#3c3836', '#7a685a', '#7aa6c0', '#3a5a4a'],
  ship: ['#566068', '#4c565e', '#5f6469', '#7c684c', '#4a6040', '#5d656a', '#1e2a30', '#8b3b2f', '#1c3e56', '#2f5a36'],
  war: ['#5b5545', '#4b4b45', '#5a5648', '#74603f', '#56603c', '#5a5e58', '#2c2c26', '#6b6b55', '#3a5a5a', '#3f4f2c'],
  burnt: ['#45413b', '#3d3b38', '#544c44', '#5e5040', '#3b3731', '#50545a', '#1c1a18', '#5a4a3c', '#3a5a6a', '#1e1c1a'],
  sewer: ['#3d4139', '#3a3e38', '#4a4e44', '#5e5444', '#3c4a34', '#4a524c', '#181c18', '#4b5345', '#3b5139', '#2c4a2c'],
};
const look = (m, i) => LOOKS[m.parts[m.part[i]]?.th] || LOOKS.city;
const hash = (x, y) => { let h = Math.imul(x * 374761393 + y * 668265263, 1274126177); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; };
const CARS = ['#b5483c', '#3f6ea8', '#d8d2c4', '#3c3f46', '#c9a23a', '#4d8a5a'];

export function makeScene(map) { return { map, chunks: new Map(), light: document.createElement('canvas'), tr: [], pt: [], rings: [], glow: [], shake: 0, flash: 0, bolt: 0, splat: [] }; }
function chunk(sc, cx, cy) {
  const key = cx + cy * 1000; let c = sc.chunks.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = CH * TP; sc.chunks.set(key, c);
  const g = c.getContext('2d'), m = sc.map;
  for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) { const x = cx * CH + i, y = cy * CH + j; if (x < m.w && y < m.h) tile(g, m, x, y, i * TP, j * TP); }
  for (const p of m.props) if (p.k === 'car' && p.x + p.w > cx * CH && p.x < (cx + 1) * CH && p.y + p.h > cy * CH && p.y < (cy + 1) * CH) car(g, (p.x - cx * CH) * TP, (p.y - cy * CH) * TP, p.w * TP, p.h * TP, CARS[p.c % 6]);
  return c;
}
function car(g, x, y, w, h, col) {
  g.fillStyle = 'rgba(0,0,0,.3)'; rr(g, x + 3, y + 4, w - 4, h - 4, 6); g.fill();
  g.fillStyle = col; rr(g, x + 2, y + 2, w - 4, h - 4, 6); g.fill();
  g.fillStyle = 'rgba(20,28,36,.8)'; if (w > h) { rr(g, x + w * .22, y + 5, w * .16, h - 10, 2); g.fill(); rr(g, x + w * .66, y + 5, w * .12, h - 10, 2); g.fill(); } else { rr(g, x + 5, y + h * .22, w - 10, h * .16, 2); g.fill(); rr(g, x + 5, y + h * .66, w - 10, h * .12, 2); g.fill(); }
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function floorCol(L, v) { return [L[0], L[1], L[2], L[3], L[4], L[0], L[0], L[5]][v] || L[0]; }
function tile(g, m, x, y, X, Y) {
  const i = y * m.w + x, t = m.t[i], v = m.v[i], L = look(m, i), h = hash(x, y), T = TP;
  if (t === WALL) {
    if (v === 9) { g.fillStyle = '#0a0b0e'; g.fillRect(X, Y, T, T); return; }
    const below = y + 1 < m.h ? m.t[i + m.w] : WALL;
    if (v === 2 || v === 4) { // trees, hedge, cane
      g.fillStyle = L[4]; g.fillRect(X, Y, T, T); g.fillStyle = L[9];
      for (let k = 0; k < 3; k++) { g.globalAlpha = .75 + .25 * hash(x + k, y * 3); g.beginPath(); g.arc(X + T * hash(x * 7 + k, y), Y + T * hash(x, y * 5 + k), T * (.42 + .2 * hash(x + k * 3, y + 9)), 0, 7); g.fill(); }
      g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.arc(X + T * .6, Y + T * .65, T * .3, 0, 7); g.fill(); return;
    }
    if (v === 1) { g.fillStyle = L[6]; g.fillRect(X, Y, T, T); g.fillStyle = 'rgba(255,255,255,.05)'; g.beginPath(); g.moveTo(X + T * h, Y); g.lineTo(X + T, Y + T * hash(x + 2, y)); g.lineTo(X + T * .4, Y + T); g.fill(); if (below !== WALL) { g.fillStyle = L[7]; g.fillRect(X, Y + T * .7, T, T * .3); } return; }
    if (v === 3) { const col = ['#a8553a', '#3d6f8f', '#5f8a4a', '#b8963c', '#77707a'][Math.floor(hash(x >> 1, y >> 1) * 5)]; g.fillStyle = col; g.fillRect(X, Y, T, T); g.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 2; k < T; k += 5) g.fillRect(X + k, Y, 1.5, T); if (below !== WALL) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(X, Y + T * .72, T, T * .28); } return; }
    g.fillStyle = L[6]; g.fillRect(X, Y, T, T);
    if (below !== WALL) { g.fillStyle = L[7]; g.fillRect(X, Y + T * .55, T, T * .45); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(X, Y + T * .55, T, 2); if (h < .3) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(X + T * .3, Y + T * .66, T * .4, T * .22); } }
    return;
  }
  const fv = t === LOW ? m.f[i] : v;
  if (t === WATER || (t === LOW && v === 5)) {
    g.fillStyle = L[8]; g.fillRect(X, Y, T, T);
    if (t === LOW) { g.fillStyle = 'rgba(0,0,10,.45)'; g.fillRect(X, Y, T, T); }
    g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 1; g.beginPath(); g.moveTo(X + T * h, Y + T * .3); g.lineTo(X + T * h + 7, Y + T * .3); g.moveTo(X + T * (1 - h) - 6, Y + T * .75); g.lineTo(X + T * (1 - h), Y + T * .75); g.stroke(); return;
  }
  g.fillStyle = floorCol(L, fv); g.fillRect(X, Y, T, T);
  g.fillStyle = h < .5 ? `rgba(0,0,0,${.07 * h})` : `rgba(255,255,255,${.05 * (h - .5)})`; g.fillRect(X, Y, T, T);
  if (fv === 2) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(X, Y, T, 1); g.fillRect(X, Y, 1, T); }
  else if (fv === 3) { g.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 0; k < T; k += 6) g.fillRect(X, Y + k, T, 1); }
  else if (fv === 4 && h > .6) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(X + T * h * .8, Y + T * (1 - h), 2, 4); g.fillRect(X + T * (1 - h), Y + T * h * .7, 2, 3); }
  else if (fv === 5) { g.fillStyle = 'rgba(0,0,0,.3)'; for (let k = 2; k < T; k += 8) g.fillRect(X + k, Y, 3, T); g.fillStyle = '#8a8d92'; g.fillRect(X, Y + T * .22, T, 2); g.fillRect(X, Y + T * .74, T, 2); }
  else if (fv === 6) { g.fillStyle = 'rgba(120,90,50,.35)'; g.fillRect(X, Y, T, T); }
  else if (fv === 7) { g.fillStyle = 'rgba(0,0,0,.16)'; for (let k = 3; k < T; k += 6) { g.fillRect(X + k, Y, 1, T); g.fillRect(X, Y + k, T, 1); } }
  else if (fv === 1 && h > .93) { g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.moveTo(X + 3, Y + T * h); g.lineTo(X + T * .5, Y + T * .5); g.lineTo(X + T - 4, Y + T * (1 - h) + 6); g.stroke(); }
  if (t === DOOR || t === GATE) {
    const side = m.t[i - 1] === WALL || m.t[i + 1] === WALL || m.t[i - 1] === t || m.t[i + 1] === t;
    if (t === GATE) { g.fillStyle = '#8b9097'; if (side) g.fillRect(X, Y + T * .25, T, T * .5); else g.fillRect(X + T * .25, Y, T * .5, T); g.fillStyle = '#e0b021'; for (let k = 0; k < T; k += 8) { if (side) g.fillRect(X + k, Y + T * .42, 4, T * .16); else g.fillRect(X + T * .42, Y + k, T * .16, 4); } }
    else { g.fillStyle = '#8a5a2c'; if (side) g.fillRect(X + 1, Y + T * .34, T - 2, T * .32); else g.fillRect(X + T * .34, Y + 1, T * .32, T - 2); g.fillStyle = '#d9b65a'; g.fillRect(X + T * .5 - 2, Y + T * .5 - 2, 4, 4); }
    return;
  }
  if (t !== LOW) return;
  const cx = X + T / 2, cy = Y + T / 2;
  if (v === 0) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(X + 3, Y + 4, T - 4, T - 4); g.fillStyle = '#8a6a3c'; g.fillRect(X + 2, Y + 2, T - 4, T - 4); g.strokeStyle = '#5e4526'; g.lineWidth = 1.5; g.strokeRect(X + 3, Y + 3, T - 6, T - 6); g.beginPath(); g.moveTo(X + 3, Y + 3); g.lineTo(X + T - 3, Y + T - 3); g.stroke(); }
  else if (v === 1) { if (!m.props.some(p => p.k === 'car' && x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h)) car(g, X, Y, T, T, CARS[Math.floor(h * 6)]); }
  else if (v === 2) { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(cx + 2, cy + 3, T * .46, 0, 7); g.fill(); g.fillStyle = L[9]; g.beginPath(); g.arc(cx, cy, T * .46, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(cx - 3, cy - 3, T * .22, 0, 7); g.fill(); }
  else if (v === 3) { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(cx + 2, cy + 3, T * .4, 0, 7); g.fill(); g.fillStyle = '#7d7a74'; g.beginPath(); g.moveTo(X + 4, cy + 2); g.lineTo(cx - 2, Y + 3); g.lineTo(X + T - 4, cy - 3); g.lineTo(X + T - 6, Y + T - 5); g.lineTo(X + 7, Y + T - 4); g.fill(); }
  else if (v === 4) { const hz = m.t[i - 1] === LOW || m.t[i + 1] === LOW; g.fillStyle = '#7a5a36'; if (hz) { g.fillRect(X, cy - 2, T, 3); g.fillRect(X + 3, cy - 6, 3, 12); g.fillRect(X + T - 6, cy - 6, 3, 12); } else { g.fillRect(cx - 2, Y, 3, T); g.fillRect(cx - 6, Y + 3, 12, 3); g.fillRect(cx - 6, Y + T - 6, 12, 3); } }
  else if (v === 6) { const bed = m.parts[m.part[i]]?.o.bed; g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(X + 4, Y + 5, T - 6, T - 6); g.fillStyle = bed ? '#d5d9d6' : '#7b5b3a'; g.fillRect(X + 3, Y + 3, T - 6, T - 6); g.fillStyle = bed ? '#7fb2c9' : '#5e4428'; g.fillRect(X + 3, Y + (bed ? T * .45 : 3), T - 6, bed ? T * .4 : 4); }
  else if (v === 8) { g.fillStyle = '#9a8a62'; for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(X + 5 + k * 7, cy, 5, 8, 0, 0, 7); g.fill(); } g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1; g.strokeRect(X + 1, cy - 8, T - 2, 16); }
}
// Blood and scorch marks go straight onto the painted ground, so they stay.
function stain(sc, x, y, r, col) {
  const cx = Math.floor(x / CH), cy = Math.floor(y / CH), c = sc.chunks.get(cx + cy * 1000); if (!c) return;
  const g = c.getContext('2d'); g.fillStyle = col;
  for (let k = 0; k < 4; k++) { g.beginPath(); g.arc((x - cx * CH + (Math.random() - .5) * r) * TP, (y - cy * CH + (Math.random() - .5) * r) * TP, TP * r * (.15 + Math.random() * .3), 0, 7); g.fill(); }
}

// Turn the fight's events into things to see. (main.js makes the noises.)
export function feed(sc, V, e, me) {
  const k = e[0], pl = V.ps[me];
  if (k === 's') { sc.tr.push({ x0: e[1], y0: e[2], x1: e[3], y1: e[4], t: .07 }); sc.glow.push({ x: e[1], y: e[2], r: 3.5, t: .06 }); }
  else if (k === 'arc') { const a = e.slice(2); for (let i = 0; i + 3 < a.length; i += 2) sc.tr.push({ x0: a[i], y0: a[i + 1], x1: a[i + 2], y1: a[i + 3], t: .12, arc: 1 }); }
  else if (k === 'die') { stain(sc, e[1], e[2], .9, e[3] === 6 || e[3] === 5 ? 'rgba(110,140,30,.5)' : 'rgba(110,14,18,.55)'); for (let i = 0; i < 6; i++) sc.pt.push({ x: e[1], y: e[2], vx: (Math.random() - .5) * 6, vy: (Math.random() - .5) * 6, t: .35, c: '#9a1620' }); }
  else if (k === 'boom') { sc.rings.push({ x: e[1], y: e[2], r: e[3], t: .35, T: .35, c: '#ffb347', fill: 1 }); sc.glow.push({ x: e[1], y: e[2], r: e[3] * 3, t: .3 }); stain(sc, e[1], e[2], e[3] * .7, 'rgba(0,0,0,.4)'); if (pl && Math.hypot(pl.x - e[1], pl.y - e[2]) < 14) sc.shake = .35; }
  else if (k === 'burst' || k === 'splat') { sc.rings.push({ x: e[1], y: e[2], r: k === 'burst' ? 3.2 : 1.9, t: .3, T: .3, c: '#a8d13a', fill: 1 }); stain(sc, e[1], e[2], 1.6, 'rgba(120,150,30,.4)'); }
  else if (k === 'whoosh') sc.glow.push({ x: e[1], y: e[2], r: 8, t: .4 });
  else if (k === 'flash') { sc.rings.push({ x: e[1], y: e[2], r: 6.5, t: .3, T: .3, c: '#ffffff', fill: 1 }); if (pl && Math.hypot(pl.x - e[1], pl.y - e[2]) < 9) sc.flash = .5; }
  else if (k === 'tell') sc.rings.push({ x: e[1], y: e[2], r: e[3] === 2 ? 5 : 1.6, t: e[3] === 2 ? 2.3 : .7, T: e[3] === 2 ? 2.3 : .7, c: ['#ff5a4f', '#c38bff', '#ffffff', '#a8d13a', '#ff9a3c', '#ff5a4f'][e[3]], pulse: e[3] === 2 });
  else if (k === 'smash' || k === 'door' || k === 'bang' || k === 'clang') { for (let i = 0; i < 4; i++) sc.pt.push({ x: e[1], y: e[2], vx: (Math.random() - .5) * 5, vy: (Math.random() - .5) * 5, t: .3, c: k === 'clang' ? '#ffe9a0' : '#a08060' }); }
  else if (k === 'click' || k === 'gate') sc.rings.push({ x: e[1], y: e[2], r: 2, t: .5, T: .5, c: '#ffd23f' });
  else if (k === 'alarm') sc.rings.push({ x: e[1], y: e[2], r: 6, t: 1, T: 1, c: '#ff5a4f', pulse: 1 });
  else if (k === 'bolt') sc.bolt = .5;
  else if (k === 'ow' && e[1] === me) sc.hurt = .4;
  else if (k === 'shove') { const p = V.ps[e[1]]; if (p) sc.rings.push({ x: p.x + Math.cos(p.a), y: p.y + Math.sin(p.a), r: 1.1, t: .15, T: .15, c: '#ffffff' }); }
  else if (k === 'flame') { const p = V.ps[e[1]]; if (p) for (let i = 0; i < 5; i++) { const a = p.a + (Math.random() - .5) * .6, s = 9 + Math.random() * 6; sc.pt.push({ x: p.x + Math.cos(a) * .6, y: p.y + Math.sin(a) * .6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: .45, c: Math.random() < .5 ? '#ffb347' : '#ff6a2a', big: 1 }); } if (p) sc.glow.push({ x: p.x + Math.cos(p.a) * 3, y: p.y + Math.sin(p.a) * 3, r: 6, t: .12 }); }
}

const item = { medkit: ['#e04a40', '+'], pills: ['#f1efe9', '•'], adren: ['#5ad1e6', '↯'], beacon: ['#ffd23f', '◉'], fire: ['#ff7a2a', '▲'], flash: ['#d8e6ff', '✦'] };
const zcol = { walker: '#7d8a62', crawler: '#4d3f3a', lunger: '#8a2f35', weaver: '#8a5fc0', howler: '#d9d4c7', burster: '#b5c94a', retcher: '#5f9a4a', bull: '#8a6038', shade: '#16161c', shell: '#7f8890', nest: '#8a3050', brute: '#7a2a2a', mother: '#c9a9b5' };

// Draw the whole view. cam: { x, y, s } (centre in tiles, pixels to a tile); me: which survivor is this phone's.
export function render(g, sc, V, me, cam, W, H, now, dt) {
  const m = V.map, S = cam.s, pl = V.ps[me], sh = sc.shake > 0 ? (Math.random() - .5) * sc.shake * 18 : 0;
  for (const i of V.dirty.splice(0)) { const x = i % m.w, y = (i / m.w) | 0; sc.chunks.delete(Math.floor(x / CH) + Math.floor(y / CH) * 1000); }
  const ox = W / 2 - cam.x * S + sh, oy = H / 2 - cam.y * S + sh, X = x => x * S + ox, Y = y => y * S + oy;
  g.fillStyle = '#0a0b0e'; g.fillRect(0, 0, W, H);
  const x0 = Math.floor((-ox) / S / CH), x1 = Math.floor((W - ox) / S / CH), y0 = Math.floor((-oy) / S / CH), y1 = Math.floor((H - oy) / S / CH);
  g.imageSmoothingEnabled = S > TP * 1.5;
  for (let cy = Math.max(0, y0); cy <= y1 && cy * CH < m.h; cy++) for (let cx = Math.max(0, x0); cx <= x1 && cx * CH < m.w; cx++) g.drawImage(chunk(sc, cx, cy), Math.round(X(cx * CH)), Math.round(Y(cy * CH)), Math.ceil(CH * S) + 1, Math.ceil(CH * S) + 1);
  const vis = (x, y, pad = 2) => X(x) > -pad * S && X(x) < W + pad * S && Y(y) > -pad * S && Y(y) < H + pad * S;
  const circ = (x, y, r) => { g.beginPath(); g.arc(X(x), Y(y), r * S, 0, 7); };
  // whatever is following the team: fire, water, snow, a falling roof
  const F = V.front;
  if (F && F.pos > 0) {
    const tx0 = Math.max(0, Math.floor(-ox / S)), tx1 = Math.min(m.w - 1, Math.floor((W - ox) / S)), ty0 = Math.max(0, Math.floor(-oy / S)), ty1 = Math.min(m.h - 1, Math.floor((H - oy) / S));
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const d = m.dStart[y * m.w + x]; if (d < 0 || d >= F.pos) continue; const edge = F.pos - d < 3, fl = .5 + .5 * Math.sin(now * 9 + x * 1.7 + y * 2.3);
      g.fillStyle = F.k === 'fire' ? (edge ? `rgba(255,${120 + 80 * fl | 0},30,${.55 + .3 * fl})` : 'rgba(30,14,8,.78)') : F.k === 'flood' ? `rgba(40,90,120,${edge ? .4 : .72})` : F.k === 'snow' ? `rgba(235,242,248,${edge ? .6 : .95})` : F.k === 'gas' ? 'rgba(150,190,60,.5)' : `rgba(40,32,26,${edge ? .6 : .96})`;
      g.fillRect(X(x), Y(y), S + 1, S + 1);
    }
  }
  for (const o of V.pools) {
    if (!vis(o.x, o.y, o.r + 1)) continue;
    if (o.k === 'gas') { circ(o.x, o.y, .5); g.fillStyle = '#20242a'; g.fill(); if (!o.on) continue; for (let k = 0; k < 5; k++) { const a = now * .8 + k * 1.3; circ(o.x + Math.cos(a) * o.r * .4, o.y + Math.sin(a * 1.3) * o.r * .4, o.r * .62); g.fillStyle = 'rgba(170,205,70,.2)'; g.fill(); } }
    else if (o.k === 'acid') { circ(o.x, o.y, o.r); g.fillStyle = 'rgba(150,200,40,.45)'; g.fill(); circ(o.x + .3, o.y - .2, o.r * .5); g.fillStyle = 'rgba(200,240,90,.3)'; g.fill(); }
    else { for (let k = 0; k < 6; k++) { const a = k * 1.05 + now * 2, fl = .6 + .4 * Math.sin(now * 12 + k * 2); circ(o.x + Math.cos(a) * o.r * .45, o.y + Math.sin(a) * o.r * .45, o.r * .5 * fl); g.fillStyle = k % 2 ? 'rgba(255,150,40,.5)' : 'rgba(255,80,20,.45)'; g.fill(); } }
  }
  for (const s of V.shells) { circ(s.x, s.y, 3.2); g.strokeStyle = `rgba(255,90,79,${.5 + .5 * Math.sin(now * 20)})`; g.lineWidth = 2; g.stroke(); circ(s.x, s.y, 3.2 * (1 - s.t / 2.3)); g.fillStyle = 'rgba(255,90,79,.25)'; g.fill(); }
  const T = V.train;
  if (T && (T.warn || T.on)) { g.fillStyle = `rgba(255,60,50,${.12 + .1 * Math.sin(now * 14)})`; g.fillRect(X(T.x0), Y(T.y0), (T.x1 - T.x0) * S, (T.y1 - T.y0) * S); }
  // things on the ground
  for (const o of V.objs) {
    if (o.gone || !vis(o.x, o.y, 3)) continue; const px = X(o.x), py = Y(o.y);
    if (o.k === 'ammo') { g.fillStyle = '#4c5a3a'; g.fillRect(px - S * .45, py - S * .3, S * .9, S * .6); g.fillStyle = '#d9b65a'; for (let k = -1; k <= 1; k++) g.fillRect(px + k * S * .22 - 2, py - S * .18, 4, S * .36); }
    else if (o.k === 'barrel') { circ(o.x, o.y, .38); g.fillStyle = '#b5372c'; g.fill(); g.strokeStyle = '#ffd23f'; g.lineWidth = 2; g.stroke(); }
    else if (o.k === 'alarm') { if (!o.off || o.ring) { circ(o.x, o.y, .16); g.fillStyle = o.ring ? (Math.sin(now * 30) > 0 ? '#ff4030' : '#ffd23f') : `rgba(255,60,50,${.4 + .6 * (Math.sin(now * 4) > .6 ? 1 : 0)})`; g.fill(); } }
    else if (o.k === 'heat') { circ(o.x, o.y, .35); g.fillStyle = '#3a3a3c'; g.fill(); const fl = .7 + .3 * Math.sin(now * 13 + o.id); circ(o.x, o.y - .1, .26 * fl); g.fillStyle = '#ff9a3c'; g.fill(); circ(o.x, o.y, 6); g.strokeStyle = 'rgba(255,170,80,.12)'; g.lineWidth = 2; g.stroke(); }
    else if (o.k === 'depot') { g.strokeStyle = '#ffd23f'; g.lineWidth = 2; g.setLineDash([6, 5]); circ(o.x, o.y, 1.6); g.stroke(); g.setLineDash([]); }
    else if (o.k === 'use') { g.fillStyle = o.live ? '#ffd23f' : '#5a5d66'; g.fillRect(px - S * .3, py - S * .3, S * .6, S * .6); g.fillStyle = '#23262f'; g.fillRect(px - S * .12, py - S * .22, S * .24, S * .44); if (o.live && o.prog < 1) { g.strokeStyle = '#ffd23f'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, S * .7, -1.57, -1.57 + 6.283 * o.prog); g.stroke(); circ(o.x, o.y, .9 + .12 * Math.sin(now * 5)); g.strokeStyle = 'rgba(255,210,63,.35)'; g.lineWidth = 1.5; g.stroke(); } if (o.prog >= 1) { g.fillStyle = '#7ddc6a'; g.fillRect(px - S * .3, py - S * .3, S * .6, S * .6); } }
    else if (o.k === 'cart') { g.save(); g.translate(px, py); g.rotate(o.a || 0); const big = o.what === 'truck' || o.what === 'dozer' ? 1.5 : 1; g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(-S * .7 * big + 3, -S * .45 * big + 3, S * 1.4 * big, S * .9 * big); g.fillStyle = o.what === 'truck' ? '#5d6a48' : o.what === 'dozer' ? '#d9a521' : '#8a7a5a'; g.fillRect(-S * .7 * big, -S * .45 * big, S * 1.4 * big, S * .9 * big); g.fillStyle = '#2a2d33'; g.fillRect(S * .2 * big, -S * .35 * big, S * .3 * big, S * .7 * big); g.restore(); circ(o.x, o.y, 3.5); g.strokeStyle = o.held ? 'rgba(255,90,79,.6)' : o.go ? 'rgba(125,220,106,.5)' : 'rgba(255,210,63,.35)'; g.lineWidth = 2; g.setLineDash([5, 6]); g.stroke(); g.setLineDash([]); }
    else if (o.k === 'core') { g.fillStyle = '#3a3f4a'; g.fillRect(px - S * .6, py - S * .6, S * 1.2, S * 1.2); g.fillStyle = '#ffd23f'; g.fillRect(px - S * .25, py - S * .25, S * .5, S * .5); g.fillStyle = '#23262f'; g.fillRect(px - S, py - S * 1.1, S * 2, 6); g.fillStyle = (o.hpf ?? 1) > .35 ? '#7ddc6a' : '#ff5a4f'; g.fillRect(px - S, py - S * 1.1, S * 2 * (o.hpf ?? 1), 6); }
    else if (o.k === 'mg') { circ(o.x, o.y, .45); g.fillStyle = '#4a4f58'; g.fill(); g.fillStyle = '#9a8a62'; g.fillRect(px - S * .6, py + S * .3, S * 1.2, S * .25); }
    else if (o.k === 'beacon') { circ(o.x, o.y, .2); g.fillStyle = Math.sin(now * 25) > 0 ? '#ffd23f' : '#ff5a4f'; g.fill(); circ(o.x, o.y, (now * 3) % 2); g.strokeStyle = 'rgba(255,210,63,.4)'; g.lineWidth = 1.5; g.stroke(); }
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const it of V.items) {
    if (it.held >= 0 || !vis(it.x, it.y)) continue; const px = X(it.x), py = Y(it.y), bob = Math.sin(now * 3 + it.id) * 2;
    if (it.k === 'w') { g.fillStyle = 'rgba(0,0,0,.45)'; rr(g, px - S * .5, py - S * .22 + bob, S, S * .44, 4); g.fill(); g.fillStyle = '#cfd4dc'; g.fillRect(px - S * .36, py - S * .06 + bob, S * .72, S * .12); g.fillRect(px - S * .3, py + bob, S * .12, S * .16); g.strokeStyle = '#ffd23f'; g.lineWidth = 1; rr(g, px - S * .5, py - S * .22 + bob, S, S * .44, 4); g.stroke(); }
    else if (it.k === 'obj') { const who = it.v === 'survivor'; circ(it.x, it.y, .34); g.fillStyle = who ? '#e9d8b8' : '#ffd23f'; g.fill(); g.strokeStyle = '#1a1708'; g.lineWidth = 2; g.stroke(); circ(it.x, it.y, .7 + .15 * Math.sin(now * 4)); g.strokeStyle = 'rgba(255,210,63,.6)'; g.stroke(); }
    else { const [c, ch] = item[it.v] || ['#fff', '?']; circ(it.x, it.y + bob / S, .28); g.fillStyle = c; g.fill(); g.fillStyle = '#15171c'; g.font = `900 ${S * .38}px system-ui`; g.fillText(ch, px, py + bob + 1); }
  }
  // the infected
  for (const z of V.zs) {
    if (!vis(z.x, z.y, 3)) continue; const r = z.r, px = X(z.x), py = Y(z.y);
    let al = 1;
    if (z.k === 'shade' && pl) al = z.wind || z.st === 4 ? 1 : Math.max(.04, Math.min(1, 1 - (Math.hypot(pl.x - z.x, pl.y - z.y) - 3) / 2.5));
    g.globalAlpha = al;
    if (z.k === 'nest') { const pu = 1 + .06 * Math.sin(now * 3 + z.id); for (let k = 0; k < 5; k++) { circ(z.x + Math.cos(k * 1.26) * .45, z.y + Math.sin(k * 1.26) * .45, .5 * pu); g.fillStyle = k % 2 ? '#8a3050' : '#6a2440'; g.fill(); } circ(z.x, z.y, .42 * pu); g.fillStyle = '#d9607a'; g.fill(); }
    else {
      g.save(); g.translate(px, py); g.rotate(z.a);
      const big = z.K.boss ? 1.7 : z.k === 'bull' ? 1.35 : 1, R = Math.max(r, .3) * S * big, c = zcol[z.k], sw = Math.sin(now * 9 + z.id) * .25 * (z.st === 0 ? .2 : 1);
      g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.arc(2, 3, R, 0, 7); g.fill();
      g.fillStyle = z.k === 'walker' ? ['#7d8a62', '#8a8468', '#6f8070', '#8c7a6a'][z.id % 4] : c;
      g.strokeStyle = g.fillStyle; g.lineWidth = R * .42; g.lineCap = 'round';
      if (z.k !== 'burster') { g.beginPath(); g.moveTo(R * .2, -R * .8); g.lineTo(R * (1.15 + sw), -R * .55); g.moveTo(R * .2, R * .8); g.lineTo(R * (1.15 - sw), R * .55); g.stroke(); }
      g.beginPath(); if (z.k === 'burster') g.arc(0, 0, R * (1.05 + .08 * Math.sin(now * 8)), 0, 7); else g.ellipse(0, 0, R * .8, R, 0, 0, 7); g.fill();
      g.fillStyle = z.k === 'howler' ? '#3a1418' : z.k === 'shade' ? '#e03030' : 'rgba(40,20,16,.75)'; g.beginPath(); g.arc(R * .3, 0, R * (z.k === 'howler' && z.st === 2 ? .6 : .42), 0, 7); g.fill();
      if (z.k === 'shell') { g.strokeStyle = '#d5dade'; g.lineWidth = R * .3; g.beginPath(); g.arc(0, 0, R * 1.05, -1.1, 1.1); g.stroke(); }
      if (z.k === 'bull') { g.fillStyle = '#5a3c22'; g.beginPath(); g.ellipse(R * .2, R * .75, R * .75, R * .5, 0, 0, 7); g.fill(); }
      if (z.k === 'brute') { g.fillStyle = '#5a1c1c'; g.beginPath(); g.ellipse(R * .1, -R * .9, R * .55, R * .4, 0, 0, 7); g.ellipse(R * .1, R * .9, R * .55, R * .4, 0, 0, 7); g.fill(); }
      if (z.k === 'mother') { g.strokeStyle = '#a07888'; g.lineWidth = 3; for (let k = 0; k < 6; k++) { const a = k * 1.05 + Math.sin(now * 2 + k) * .3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R * 1.8, Math.sin(a) * R * 1.8); g.stroke(); } }
      if (z.k === 'lunger' && z.st === 2) { g.strokeStyle = '#ff5a4f'; g.lineWidth = 2; g.beginPath(); g.moveTo(R, 0); g.lineTo(R * 3, 0); g.stroke(); }
      if (z.k === 'retcher') { g.fillStyle = '#a8d13a'; g.beginPath(); g.arc(R * .7, 0, R * .25, 0, 7); g.fill(); }
      if (z.st === 4) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, R * 1.3, now * 6, now * 6 + 2); g.stroke(); }
      g.restore();
      if (z.burn) { circ(z.x, z.y - .1, .3 + .1 * Math.sin(now * 20 + z.id)); g.fillStyle = 'rgba(255,140,40,.8)'; g.fill(); }
    }
    g.globalAlpha = 1;
    if ((z.K.boss || z.K.still || z.K.sp) && z.hpf < 1 && z.pin < 0) { const w = (z.K.boss ? 2.2 : 1.1) * S; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(px - w / 2, py - (r + .9) * S, w, 4); g.fillStyle = '#ff5a4f'; g.fillRect(px - w / 2, py - (r + .9) * S, w * z.hpf, 4); }
    if (z.k === 'weaver' && z.pin >= 0 && V.ps[z.pin]) { g.strokeStyle = '#c38bff'; g.lineWidth = 3; g.beginPath(); g.moveTo(px, py); g.lineTo(X(V.ps[z.pin].x), Y(V.ps[z.pin].y)); g.stroke(); }
  }
  // the survivors
  for (const p of V.ps) {
    if (p.st === 2 || !vis(p.x, p.y, 3)) continue; const px = X(p.x), py = Y(p.y), col = PAINT[p.i % 4];
    if (p.carryV === 'survivor') { circ(p.x - Math.cos(p.a) * .8, p.y - Math.sin(p.a) * .8, .3); g.fillStyle = '#e9d8b8'; g.fill(); g.strokeStyle = '#1a1708'; g.lineWidth = 2; g.stroke(); }
    g.save(); g.translate(px, py); g.rotate(p.a);
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(2, 3, S * .4, 0, 7); g.fill();
    if (p.st === 1) { g.fillStyle = col; g.globalAlpha = .7; g.beginPath(); g.ellipse(0, 0, S * .55, S * .3, 0, 0, 7); g.fill(); g.globalAlpha = 1; }
    else {
      g.fillStyle = '#2b2e36'; g.fillRect(S * .1, -S * .07, S * (p.wk === 'pistol' || p.wk === 'magnum' ? .5 : .78), S * .14);
      g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, S * .3, S * .42, 0, 0, 7); g.fill();
      g.fillStyle = '#e9c9a0'; g.beginPath(); g.arc(S * .04, 0, S * .2, 0, 7); g.fill();
      if (p.carryV && p.carryV !== 'survivor') { g.fillStyle = '#ffd23f'; g.fillRect(-S * .45, -S * .2, S * .3, S * .4); }
    }
    g.restore();
    if (p.st === 1) { circ(p.x, p.y, .8 + .1 * Math.sin(now * 6)); g.strokeStyle = '#ff5a4f'; g.lineWidth = 2; g.stroke(); if (p.bar > 0) { g.strokeStyle = '#7ddc6a'; g.lineWidth = 4; g.beginPath(); g.arc(px, py, S * .8, -1.57, -1.57 + 6.283 * Math.min(1, p.bar)); g.stroke(); } }
    else if (p.bar > 0) { g.strokeStyle = '#7ddc6a'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, S * .6, -1.57, -1.57 + 6.283 * Math.min(1, p.bar)); g.stroke(); }
    if (p.pin) { circ(p.x, p.y, .7); g.strokeStyle = `rgba(255,90,79,${.5 + .5 * Math.sin(now * 12)})`; g.lineWidth = 3; g.stroke(); }
    if (p.i !== me) { g.font = `700 ${Math.max(10, S * .34)}px system-ui`; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(p.name, px + 1, py - S * .85 + 1); g.fillStyle = col; g.fillText(p.name, px, py - S * .85); }
  }
  for (const b of V.pj) { if (!vis(b.x, b.y)) continue; const up = b.lob ? Math.sin(b.f * Math.PI) * 1.2 : 0; circ(b.x, b.y - up, b.k === 'rock' ? .5 : b.k === 'strand' ? .18 : .22); g.fillStyle = { shell: '#30343a', rock: '#6a625a', strand: '#c38bff', acid: '#a8d13a', fire: '#ff7a2a', beacon: '#ffd23f', flash: '#e8f0ff' }[b.k]; g.fill(); }
  // shots, sparks, rings
  g.lineCap = 'round';
  for (const t of sc.tr) { t.t -= dt; g.strokeStyle = t.arc ? `rgba(140,220,255,${Math.min(1, t.t * 12)})` : `rgba(255,236,170,${Math.min(1, t.t * 16)})`; g.lineWidth = t.arc ? 3 : 1.5; g.beginPath(); g.moveTo(X(t.x0), Y(t.y0)); g.lineTo(X(t.x1), Y(t.y1)); g.stroke(); }
  for (const p of sc.pt) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .9; p.vy *= .9; g.fillStyle = p.c; g.globalAlpha = Math.max(0, Math.min(1, p.t * 4)); const r = p.big ? S * .22 : 2.5; g.fillRect(X(p.x) - r, Y(p.y) - r, r * 2, r * 2); }
  g.globalAlpha = 1;
  for (const r of sc.rings) { r.t -= dt; const f = 1 - Math.max(0, r.t) / r.T; circ(r.x, r.y, r.pulse ? r.r * (.3 + .7 * ((f * 4) % 1)) : r.r * (.3 + .7 * f)); g.globalAlpha = 1 - f * (r.pulse ? .5 : 1); if (r.fill) { g.fillStyle = r.c; g.globalAlpha *= .5; g.fill(); } else { g.strokeStyle = r.c; g.lineWidth = 2.5; g.stroke(); } g.globalAlpha = 1; }
  sc.tr = sc.tr.filter(t => t.t > 0); sc.pt = sc.pt.filter(p => p.t > 0); sc.rings = sc.rings.filter(r => r.t > 0);
  if (T && T.on) { const a = Math.min(T.x, T.x - T.dir * 34); g.fillStyle = '#c9ced6'; g.fillRect(X(a), Y(T.y0 + .3), 34 * S, (T.y1 - T.y0 - .6) * S); g.fillStyle = '#2a3340'; for (let k = 1; k < 34; k += 3) g.fillRect(X(a + k), Y(T.y0 + .7), S * 1.6, (T.y1 - T.y0 - 1.4) * S); g.fillStyle = '#ffec9a'; g.fillRect(X(T.dir > 0 ? a + 33.4 : a), Y(T.y0 + .6), S * .6, (T.y1 - T.y0 - 1.2) * S); }
  // weather, then fog, then the dark
  const wth = V.mods.weather;
  if (wth) { g.fillStyle = g.strokeStyle = { rain: 'rgba(170,200,230,.35)', snow: 'rgba(255,255,255,.8)', ash: 'rgba(60,56,52,.7)', spore: 'rgba(190,220,90,.5)' }[wth]; g.lineWidth = 1; const n = wth === 'rain' ? 90 : 60; for (let k = 0; k < n; k++) { const sp = wth === 'rain' ? 900 : wth === 'snow' ? 60 : 30, hx = hash(k, 7) * W, hy = hash(k, 13) * H; const x = ((hx + now * sp * .3 + Math.sin(now + k) * 20) % W + W) % W, y = ((hy + now * sp) % H + H) % H; if (wth === 'rain') { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 4, y + 12); g.stroke(); } else g.fillRect(x, y, wth === 'snow' ? 2.5 : 2, wth === 'snow' ? 2.5 : 2); } }
  const L = sc.light, lw = Math.ceil(W / 3), lh = Math.ceil(H / 3); if (L.width !== lw || L.height !== lh) { L.width = lw; L.height = lh; }
  const lg = L.getContext('2d'), hole = (x, y, r, a = 1) => { const gx = X(x) / 3, gy = Y(y) / 3, gr = r * S / 3, gd = lg.createRadialGradient(gx, gy, gr * .15, gx, gy, gr); gd.addColorStop(0, `rgba(0,0,0,${a})`); gd.addColorStop(1, 'rgba(0,0,0,0)'); lg.fillStyle = gd; lg.beginPath(); lg.arc(gx, gy, gr, 0, 7); lg.fill(); };
  if (V.mods.fog && pl) { lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, lw, lh); lg.fillStyle = wth === 'spore' ? 'rgba(120,140,70,.8)' : wth === 'snow' ? 'rgba(225,232,238,.86)' : 'rgba(150,160,168,.82)'; lg.fillRect(0, 0, lw, lh); lg.globalCompositeOperation = 'destination-out'; hole(pl.x, pl.y, V.mods.fog * 1.25); for (const p of V.ps) if (p !== pl && p.st !== 2) hole(p.x, p.y, 3, .6); g.drawImage(L, 0, 0, W, H); }
  const dark = Math.max(0, V.dark - (sc.bolt > 0 ? sc.bolt * 1.6 : 0));
  if (dark > .02) {
    lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, lw, lh); lg.fillStyle = `rgba(2,3,10,${dark})`; lg.fillRect(0, 0, lw, lh); lg.globalCompositeOperation = 'destination-out';
    for (const p of V.ps) { if (p.st === 2) continue; hole(p.x, p.y, 3.2, .9); const gx = X(p.x) / 3, gy = Y(p.y) / 3, gr = 11 * S / 3, gd = lg.createRadialGradient(gx, gy, 0, gx, gy, gr); gd.addColorStop(0, 'rgba(0,0,0,1)'); gd.addColorStop(.7, 'rgba(0,0,0,.75)'); gd.addColorStop(1, 'rgba(0,0,0,0)'); lg.fillStyle = gd; lg.beginPath(); lg.moveTo(gx, gy); lg.arc(gx, gy, gr, p.a - .52, p.a + .52); lg.closePath(); lg.fill(); }
    for (const l of m.lights) if (vis(l.x, l.y, l.r)) hole(l.x, l.y, l.r, .55);
    for (const o of V.objs) if (!o.gone && (o.k === 'heat' || o.k === 'beacon' || (o.k === 'use' && o.live))) hole(o.x, o.y, o.k === 'heat' ? 6 : 2.5, .8);
    for (const o of V.pools) if (o.k === 'fire') hole(o.x, o.y, o.r * 2.5, .9);
    for (const z of V.zs) if (z.burn) hole(z.x, z.y, 2.5, .8);
    for (const l of sc.glow) hole(l.x, l.y, l.r, 1);
    if (F && F.k === 'fire' && pl) { const d = m.dStart[(pl.y | 0) * m.w + (pl.x | 0)]; if (d >= 0 && d - F.pos < 14) hole(pl.x, pl.y, 9, .5); }
    g.drawImage(L, 0, 0, W, H);
  }
  for (const l of sc.glow) l.t -= dt; sc.glow = sc.glow.filter(l => l.t > 0);
  // what the player's own body tells them: hurt, cold, covered in bile, blinded
  if (sc.bolt > 0) { g.fillStyle = `rgba(230,240,255,${sc.bolt * .5})`; g.fillRect(0, 0, W, H); sc.bolt -= dt; }
  if (sc.flash > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(1, sc.flash * 2)})`; g.fillRect(0, 0, W, H); sc.flash -= dt; }
  if (sc.shake > 0) sc.shake -= dt; if (sc.hurt > 0) sc.hurt -= dt;
  if (pl) {
    const edge = (col, a) => { const gd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .7); gd.addColorStop(0, 'rgba(0,0,0,0)'); gd.addColorStop(1, col.replace('A', a)); g.fillStyle = gd; g.fillRect(0, 0, W, H); };
    if (sc.hurt > 0 || (pl.st === 0 && pl.hp < 30)) edge('rgba(200,20,20,A)', Math.max(sc.hurt > 0 ? sc.hurt * 1.5 : 0, pl.hp < 30 ? .3 + .15 * Math.sin(now * 5) : 0).toFixed(2));
    if (pl.cold > .25) edge('rgba(170,215,255,A)', (pl.cold * .8).toFixed(2));
    if (pl.st === 1) edge('rgba(120,0,0,A)', '.7'); if (pl.inFront) edge(F && F.k === 'fire' ? 'rgba(255,120,20,A)' : 'rgba(60,120,170,A)', '.6');
    if (pl.goo) { g.fillStyle = 'rgba(140,170,40,.62)'; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(hash(k, 3) * W, hash(k, 5) * H, 40 + hash(k, 9) * 90, 0, 7); g.fill(); } }
  }
  // arrows to whatever is off the screen and matters: the job, and friends in trouble
  const arrow = (x, y, col, big) => { const px = X(x), py = Y(y); if (px > 30 && px < W - 30 && py > 60 && py < H - 30) return false; const a = Math.atan2(py - H / 2, px - W / 2), rx = W / 2 - 34, ry = H / 2 - 64, k = Math.min(rx / Math.abs(Math.cos(a) || 1e-6), ry / Math.abs(Math.sin(a) || 1e-6)); g.save(); g.translate(W / 2 + Math.cos(a) * k, H / 2 + Math.sin(a) * k); g.rotate(a); g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(12, 0); g.lineTo(-8, big ? -11 : -8); g.lineTo(-4, 0); g.lineTo(-8, big ? 11 : 8); g.closePath(); g.fill(); g.stroke(); g.restore(); return true; };
  let shown = 0;
  for (const go of V.goalList) { if (shown >= 4) break; if (pl && go.k === 'drop' && pl.carry < 0) continue; if (!arrow(go.x, go.y, '#ffd23f', true) && go.k !== 'kill' && go.k !== 'item') { circ(go.x, go.y, .5 + .1 * Math.sin(now * 5)); g.strokeStyle = 'rgba(255,210,63,.5)'; g.lineWidth = 2; g.stroke(); } shown++; }
  for (const p of V.ps) if (p.i !== me && p.st !== 2) arrow(p.x, p.y, p.st === 1 || p.pin ? '#ff5a4f' : PAINT[p.i % 4], p.st === 1 || p.pin);
}
