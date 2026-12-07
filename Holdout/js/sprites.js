// Every picture in the game is drawn here, in code: nothing is downloaded. Things are drawn straight onto the
// game's canvas as smooth shapes with a dark outline (the same hand as Warcamp), in world units: a tile is 16.
// Only the little icons are kept as pictures, because the page's buttons and counters use them too.
import { POI } from './data.js';

export const PAL = {
  k: '#1a1c2c', w: '#f4f4f4', l: '#94b0c2', m: '#566c86', M: '#333c57', g: '#a7f070', G: '#38b764', C: '#257179',
  r: '#b13e53', R: '#5d275d', o: '#ef7d57', y: '#ffcd75', u: '#41a6f6', U: '#3b5dc9', n: '#29366f', c: '#73eff7',
  d: '#c28a52', D: '#8a5a34', b: '#6e4428', t: '#f0c8a0', s: '#8a6fa8', S: '#5d4a7a', p: '#3b4466', e: '#ffcd75',
};
export const INK = '#241f2e';
export const PCOL = ['#ffcd75', '#73eff7', '#a7f070', '#ef7d57'];            // one colour per player
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const line = (g, x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); };
const oval = (g, x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); };
const pen = (g, w = .9) => { g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = 'round'; g.lineCap = 'round'; };
const fs = (g, col) => { g.fillStyle = col; g.fill(); g.stroke(); };
const shadow = (g, x, y, rx, ry) => { g.fillStyle = 'rgba(0,0,0,.24)'; oval(g, x, y, rx, ry); g.fill(); };
// A box seen from above and slightly in front: a top face, and a darker front face below it.
function block(g, x, y, w, h, d, top, front, r = 2) {
  g.fillStyle = front; rr(g, x, y + d, w, h, r); g.fill(); g.stroke();
  g.fillStyle = top; rr(g, x, y, w, h, r); g.fill(); g.stroke();
}

// ---- icons: 8 units across, drawn large and shrunk by whoever shows them ----
const ICONS = {
  scrap(g) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(4 + Math.cos(i * 1.0472) * 3.3, 4 + Math.sin(i * 1.0472) * 3.3); g.closePath(); fs(g, '#94b0c2'); disc(g, 4, 4, 1.3); fs(g, '#566c86'); },
  ammo(g) { for (const x of [1.3, 4.3]) { g.beginPath(); g.moveTo(x, 7.2); g.lineTo(x, 3); g.quadraticCurveTo(x + 1.2, .2, x + 2.4, 3); g.lineTo(x + 2.4, 7.2); g.closePath(); fs(g, '#ffcd75'); g.fillStyle = '#c98f3a'; g.fillRect(x + .4, 5.6, 1.6, 1.2); } },
  band(g) { g.save(); g.translate(4, 4); g.rotate(-.6); rr(g, -3.6, -1.5, 7.2, 3, 1.4); fs(g, '#f0c8a0'); g.fillStyle = '#f4f4f4'; g.fillRect(-1.3, -1, 2.6, 2); g.restore(); },
  bag(g) { rr(g, 1.2, 2, 5.6, 5.4, 1.6); fs(g, '#c28a52'); g.strokeStyle = INK; g.lineWidth = .7; g.beginPath(); g.arc(4, 2.2, 1.5, Math.PI, 0); g.stroke(); g.fillStyle = '#8a5a34'; g.fillRect(1.6, 4, 4.8, 1); },
  cash(g) { disc(g, 4, 4, 3.2); fs(g, '#ffcd75'); g.strokeStyle = '#c98f3a'; g.lineWidth = .7; disc(g, 4, 4, 1.9); g.stroke(); },
  mat(g) { for (const [y, c] of [[1, '#c28a52'], [3.2, '#a8733f'], [5.4, '#c28a52']]) { rr(g, .8, y, 6.4, 1.8, .6); fs(g, c); } },
  food(g) { rr(g, 1.4, 1, 5.2, 6, 1); fs(g, '#b13e53'); g.fillStyle = '#f4f4f4'; g.fillRect(1.8, 3, 4.4, 1.6); g.fillStyle = '#94b0c2'; g.fillRect(1.8, 1.4, 4.4, .8); },
  gun(g) { g.beginPath(); g.moveTo(.6, 2.2); g.lineTo(7.4, 2.2); g.lineTo(7.4, 4); g.lineTo(4.4, 4); g.lineTo(3.6, 6.8); g.lineTo(1.6, 6.8); g.lineTo(2, 4); g.lineTo(.6, 4); g.closePath(); fs(g, '#94b0c2'); },
  med(g) { rr(g, .8, .8, 6.4, 6.4, 1.4); fs(g, '#f4f4f4'); g.fillStyle = '#b13e53'; g.fillRect(3.2, 1.8, 1.6, 4.4); g.fillRect(1.8, 3.2, 4.4, 1.6); },
  fuel(g) { rr(g, 1.2, 1.6, 5.6, 5.6, 1); fs(g, '#ef7d57'); rr(g, 4.2, .5, 2, 1.6, .4); fs(g, '#b13e53'); g.strokeStyle = '#7a2a3a'; g.lineWidth = .7; line(g, 2.4, 3, 5.6, 6); line(g, 5.6, 3, 2.4, 6); },
  surv(g) { g.beginPath(); g.arc(4, 8.4, 3.4, Math.PI, 0); g.closePath(); fs(g, '#41a6f6'); disc(g, 4, 3, 2.1); fs(g, '#f0c8a0'); g.fillStyle = '#6e4428'; g.beginPath(); g.arc(4, 2.6, 2.1, Math.PI, 0); g.fill(); },
  heart(g) { g.beginPath(); g.moveTo(4, 7); g.bezierCurveTo(-1.5, 3.5, 1.5, -.5, 4, 2.4); g.bezierCurveTo(6.5, -.5, 9.5, 3.5, 4, 7); fs(g, '#b13e53'); },
  skull(g) { g.beginPath(); g.arc(4, 3.4, 3, Math.PI * .85, Math.PI * .15); g.lineTo(5.6, 7.2); g.lineTo(2.4, 7.2); g.closePath(); fs(g, '#f4f4f4'); g.fillStyle = INK; disc(g, 2.8, 3.6, .9); g.fill(); disc(g, 5.2, 3.6, .9); g.fill(); g.fillRect(3.7, 5.6, .6, 1.4); },
  star(g) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -1.5708 + i * .6283, r = i % 2 ? 1.5 : 3.5; g.lineTo(4 + Math.cos(a) * r, 4.2 + Math.sin(a) * r); } g.closePath(); fs(g, '#ffcd75'); },
  truck(g) { rr(g, .6, 2.4, 4.4, 3, .6); fs(g, '#c28a52'); rr(g, 4.6, 3, 2.8, 2.4, .7); fs(g, '#b13e53'); g.fillStyle = INK; disc(g, 2.2, 5.9, 1); g.fill(); disc(g, 5.8, 5.9, 1); g.fill(); },
  radio(g) { g.strokeStyle = INK; g.lineWidth = 1.5; line(g, 4, 7.4, 4, 2.4); g.strokeStyle = '#94b0c2'; g.lineWidth = .8; line(g, 4, 7.4, 4, 2.4); pen(g, .8); line(g, 2, 7.4, 6, 7.4); disc(g, 4, 2, 1.1); fs(g, '#ef7d57'); g.strokeStyle = '#73eff7'; g.lineWidth = .7; g.beginPath(); g.arc(4, 2, 2.4, -.9, .9); g.stroke(); g.beginPath(); g.arc(4, 2, 2.4, Math.PI - .9, Math.PI + .9); g.stroke(); },
  molotov(g) { rr(g, 2.4, 3, 3.2, 4.4, .9); fs(g, '#38b764'); rr(g, 3.3, 1.6, 1.4, 1.8, .3); fs(g, '#94b0c2'); g.beginPath(); g.moveTo(4, 1.6); g.quadraticCurveTo(6.6, 1.2, 5.6, -.2); g.quadraticCurveTo(5, 1, 4, .4); g.closePath(); fs(g, '#ef7d57'); },
  decoy(g) { rr(g, 1.6, 2.6, 4.8, 4.6, 1); fs(g, '#566c86'); disc(g, 4, 4.9, 1.3); fs(g, '#ffcd75'); g.strokeStyle = '#f4f4f4'; g.lineWidth = .7; g.beginPath(); g.arc(4, 2.4, 1.6, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); g.beginPath(); g.arc(4, 2.4, 2.8, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); },
  gear(g) { g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * .3927 + .2, r = i % 2 ? 3.6 : 2.6; g.lineTo(4 + Math.cos(a) * r, 4 + Math.sin(a) * r); g.lineTo(4 + Math.cos(a + .2) * r, 4 + Math.sin(a + .2) * r); } g.closePath(); fs(g, '#ffcd75'); disc(g, 4, 4, 1.1); fs(g, '#8a5a34'); },
  drop(g) { g.beginPath(); g.arc(4, 3.2, 3.3, Math.PI, 0); g.closePath(); fs(g, '#ef7d57'); g.strokeStyle = INK; g.lineWidth = .5; line(g, .9, 3.2, 3, 5.4); line(g, 7.1, 3.2, 5, 5.4); line(g, 4, 3.2, 4, 5.4); pen(g, .8); rr(g, 2.4, 5, 3.2, 2.6, .5); fs(g, '#c28a52'); },
  flare(g) { g.save(); g.translate(4, 4); g.rotate(-.7); rr(g, -3.4, -.9, 5, 1.8, .5); fs(g, '#b13e53'); g.restore(); disc(g, 5.9, 2.2, 1.5); fs(g, '#fff3c4'); g.strokeStyle = '#ffcd75'; g.lineWidth = .6; for (let i = 0; i < 6; i++) { const a = i * 1.05; line(g, 5.9 + Math.cos(a) * 2, 2.2 + Math.sin(a) * 2, 5.9 + Math.cos(a) * 2.8, 2.2 + Math.sin(a) * 2.8); } },
};
export const S = {};
export function initSprites() {
  if (S.icon) return;
  S.icon = {};
  for (const k in ICONS) { const c = cv(48, 48), g = c.getContext('2d'); g.scale(6, 6); pen(g, .8); ICONS[k](g); S.icon[k] = c; }
}
// What a thing looks like on a button.
export function bldIcon(type) {
  const c = cv(64, 64), g = c.getContext('2d');
  g.scale(3.2, 3.2); g.translate(2, 3);
  bld(g, { type, lv: 0, tx: 0, ty: 0, x: 8, y: 8, a: -.5, fire: 0, hp: 1, max: 1 }, 1);
  return c;
}

// ---- people and zombies: feet at (x, y), `step` swings the legs, `face` is -1 or 1 ----
export function person(g, x, y, face, step, col, o = {}) {
  g.save(); g.translate(x, y);
  if (o.down) { g.rotate(1.45 * face); g.globalAlpha = .75; } else shadow(g, 0, 0, 5, 2.2);
  g.translate(0, -(step ? Math.abs(Math.sin(step)) * 1.2 : 0)); g.scale(face < 0 ? -1 : 1, 1); pen(g);
  const sw = step ? Math.sin(step) * 1.6 : 0;
  g.fillStyle = '#333c57'; g.fillRect(-2.6 + sw * .5, -3.4, 2, 3.4); g.fillRect(.6 - sw * .5, -3.4, 2, 3.4);
  rr(g, -3.4, -9.6, 6.8, 6.8, 1.6); fs(g, col);
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-2.6, -8.8, 1.8, 4.4);
  disc(g, 0, -12, 3); fs(g, '#f0c8a0');
  g.fillStyle = o.hair || '#6e4428'; g.beginPath(); g.arc(0, -12.4, 3, Math.PI * .95, Math.PI * .05); g.fill();
  g.fillStyle = INK; g.fillRect(.7, -12.4, .9, 1.1); g.fillRect(2.1, -12.4, .7, 1.1);
  if (o.wave) { g.strokeStyle = '#f0c8a0'; g.lineWidth = 1.4; line(g, -2.6, -8.6, -5, -13 - Math.sin(o.wave) * 1.6); line(g, 2.6, -8.6, 5, -13 + Math.sin(o.wave) * 1.6); }
  else if (!o.bare) held(g, o.w);
  if (o.carry) { pen(g, .8); rr(g, -3, -20.4, 6, 4.4, 1); fs(g, '#566c86'); g.strokeStyle = '#73eff7'; g.lineWidth = .7; line(g, 1.6, -20.4, 1.6, -23); }
  g.restore();
}
// What is in a player's hands.
function held(g, w) {
  const two = (len, wide, col) => { g.strokeStyle = '#1a1c2c'; g.lineWidth = wide + .9; line(g, 1.4, -6.6, 1.4 + len, -7.4); g.strokeStyle = col; g.lineWidth = wide; line(g, 2, -6.9, 1.2 + len, -7.5); };
  if (w === 'bat') { g.strokeStyle = '#1a1c2c'; g.lineWidth = 2.3; line(g, 2.6, -6.4, 6.4, -14); g.strokeStyle = '#c28a52'; g.lineWidth = 1.4; line(g, 2.6, -6.4, 6.4, -14); g.fillStyle = '#f4f4f4'; g.fillRect(4.6, -12.6, .8, .8); g.fillRect(6.2, -11.6, .8, .8); }
  else if (w === 'crossbow') { two(6, .9, '#8a5a34'); g.strokeStyle = '#1a1c2c'; g.lineWidth = .9; g.beginPath(); g.arc(4.6, -7.4, 3.2, -1.2, 1.2); g.stroke(); }
  else if (w === 'shotgun') two(7.4, 1.5, '#8a5a34');
  else if (w === 'rifle') { two(8.6, 1.1, '#566c86'); g.fillStyle = '#1a1c2c'; g.fillRect(4, -6.8, 1.2, 2.2); }
  else if (w === 'flamer') { two(7, 1.7, '#ef7d57'); g.fillStyle = '#ffcd75'; g.fillRect(8.2, -8.2, 1.2, 1.4); }
  else two(5.6, .7, '#94b0c2');
}
const ZLOOK = {
  walker: { k: 'man', s: 1, skin: '#9bd06a', shirt: '#8a6fa8' }, runner: { k: 'man', s: .95, skin: '#d8e6a0', shirt: '#b13e53', lean: .25 },
  brute: { k: 'man', s: 1.5, skin: '#7fbf5a', shirt: '#c28a52', wide: 1.35 }, dog: { k: 'dog', s: 1, fur: '#566c86' },
  butcher: { k: 'man', s: 2.5, skin: '#c6d98a', shirt: '#f4f4f4', wide: 1.35, apron: '#b13e53' }, alpha: { k: 'dog', s: 2.2, fur: '#333c57', eye: '#ffcd75' },
  screamer: { k: 'man', s: 1.05, skin: '#f4f4f4', shirt: '#333c57', eye: '#ef5d5d', lean: .15 }, bloater: { k: 'man', s: 1.5, skin: '#c6d98a', shirt: '#5d8a3a', wide: 1.7 },
  warden: { k: 'man', s: 1.9, skin: '#8fd3c8', shirt: '#29366f', wide: 1.3, eye: '#ef7d57' },
  nest: { k: 'nest', s: 1 },
  colossus: { k: 'man', s: 3.6, skin: '#b48ad0', shirt: '#333c57', wide: 1.4, eye: '#ef7d57' },
};
export const zTall = type => { const L = ZLOOK[type]; return (L.k === 'dog' ? 9 : L.k === 'nest' ? 17 : 15) * L.s; };
export function zombie(g, type, x, y, face, step, still) {
  const L = ZLOOK[type], s = L.s, sw = still ? 0 : Math.sin(step) * 1.5;
  if (L.k === 'nest') {                                // a heap of flesh and bone that breathes
    const k = 1 + Math.sin(step * .25) * .04;
    g.save(); g.translate(x, y); shadow(g, 0, 0, 12, 3.4); g.scale(k, 2 - k); pen(g, 1);
    oval(g, 0, -6, 11, 7); fs(g, '#7a2a3a'); oval(g, -4, -10, 6, 5); fs(g, '#b13e53'); oval(g, 4.5, -8, 5, 4.4); fs(g, '#9c3350');
    g.fillStyle = INK; oval(g, 0, -3.4, 3.6, 2.6); g.fill();
    for (const [ex, ey] of [[-5, -11], [-2.4, -9.4], [4, -9], [6.4, -7.4]]) { g.fillStyle = '#ffcd75'; disc(g, ex, ey, .9); g.fill(); }
    g.strokeStyle = '#f4f4f4'; g.lineWidth = 1; line(g, -9, -3, -12, -9); line(g, 9, -3, 12.5, -8); line(g, -1, -13, 0, -17);
    g.restore(); return;
  }
  g.save(); g.translate(x, y); shadow(g, 0, 0, (L.k === 'dog' ? 7 : 5 * (L.wide || 1)) * s, 2.2 * s);
  g.scale(face < 0 ? -s : s, s); pen(g, .9 / Math.sqrt(s));
  if (L.k === 'dog') {
    g.fillStyle = INK; for (const lx of [-4.4, -2.4, 2.2, 4.2]) g.fillRect(lx + (lx < 0 ? sw : -sw) * .7, -3, 1.3, 3);
    g.strokeStyle = L.fur; g.lineWidth = 1.3; line(g, -5.6, -5.4, -8, -7.6 + sw * .4); pen(g, .9 / Math.sqrt(s));
    oval(g, -.6, -5, 5.6, 2.7); fs(g, L.fur);
    oval(g, 5.4, -6.4, 2.8, 2.3); fs(g, L.fur);
    g.beginPath(); g.moveTo(4, -8.2); g.lineTo(4.6, -10.4); g.lineTo(5.8, -8.4); g.closePath(); fs(g, L.fur);
    g.fillStyle = L.eye || '#ef7d57'; g.fillRect(5.8, -7.2, 1.1, 1); g.fillStyle = '#b13e53'; g.fillRect(6.4, -5.6, 1.8, .9);
  } else {
    const w = L.wide || 1;
    if (L.lean) g.rotate(L.lean);
    g.fillStyle = '#3b4466'; g.fillRect(-2.6 * w + sw * .5, -3.4, 2 * w, 3.4); g.fillRect(.6 * w - sw * .5, -3.4, 2 * w, 3.4);
    rr(g, -3.4 * w, -9.6, 6.8 * w, 6.8, 1.6); fs(g, L.shirt);
    if (L.apron) { g.fillStyle = L.apron; g.fillRect(-1.6 * w, -8, 3.2 * w, 4.8); }
    g.strokeStyle = L.skin; g.lineWidth = 1.7; line(g, 1.5 * w, -8, 6.6 * w, -8.8 + sw * .5); line(g, .5 * w, -6.8, 6 * w, -6.4 - sw * .5); pen(g, .9 / Math.sqrt(s));
    disc(g, .4, -12, 3); fs(g, L.skin);
    g.fillStyle = L.eye || '#ffcd75'; g.fillRect(1, -12.6, 1, 1.1); g.fillRect(2.5, -12.6, .8, 1.1);
    g.fillStyle = '#b13e53'; g.fillRect(1.4, -10.6, 1.6, .8);
  }
  g.restore();
}

// ---- what gets built ----
const WALLC = [['#c9955c', '#8a5a34'], ['#a9bccb', '#566c86'], ['#dfe5ea', '#94b0c2']];
export function bld(g, b, time) {
  const x = b.tx * 16, y = b.ty * 16, t = b.type; pen(g);
  if (t === 'wall') {
    const [top, front] = WALLC[b.lv];
    block(g, x + .6, y + .4, 14.8, 10.2, 4.6, top, front, 1.6);
    g.strokeStyle = 'rgba(36,31,46,.35)'; g.lineWidth = .7;
    if (b.lv === 0) { line(g, x + 5.4, y + 1.4, x + 5.4, y + 9.8); line(g, x + 10.6, y + 1.4, x + 10.6, y + 9.8); }
    else if (b.lv === 1) { g.fillStyle = 'rgba(36,31,46,.55)'; for (const [a, c] of [[3, 2.6], [13, 2.6], [3, 8.4], [13, 8.4]]) { disc(g, x + a, y + c, .7); g.fill(); } }
    else { line(g, x + 4, y + 3, x + 7, y + 6); line(g, x + 10, y + 12, x + 12, y + 14); }
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x + 2, y + 1.6, 4, 1.2);
  } else if (t === 'gate') {                             // two posts and a low door between them
    const [top, front] = WALLC[b.lv];
    g.fillStyle = 'rgba(36,31,46,.28)'; g.fillRect(x + 3.6, y + 9.4, 8.8, 4.4);
    g.fillStyle = b.lv ? '#73eff7' : '#a7f070'; rr(g, x + 3.8, y + 4.6, 8.4, 5.4, 1); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(36,31,46,.45)'; g.lineWidth = .7; line(g, x + 8, y + 5, x + 8, y + 9.6);
    pen(g); block(g, x + .4, y + .4, 4, 10.2, 5.4, top, front, 1.3); block(g, x + 11.6, y + .4, 4, 10.2, 5.4, top, front, 1.3);
  } else if (t === 'fire') {
    shadow(g, x + 8, y + 12, 6, 2);
    g.fillStyle = '#6e4428'; rr(g, x + 3, y + 9.5, 10, 2.6, 1); g.fill(); g.stroke(); g.save(); g.translate(x + 8, y + 10.5); g.rotate(.7); rr(g, -5, -1.2, 10, 2.4, 1); g.fill(); g.stroke(); g.restore();
    const f = Math.sin(time * 11) * .8, h = 6.5 + Math.sin(time * 7) * 1.2;
    g.fillStyle = '#ef7d57'; g.beginPath(); g.moveTo(x + 4.6, y + 10); g.quadraticCurveTo(x + 4 + f, y + 5, x + 8 + f, y + 10 - h - 3); g.quadraticCurveTo(x + 12 + f, y + 5, x + 11.4, y + 10); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffcd75'; g.beginPath(); g.moveTo(x + 6.2, y + 10); g.quadraticCurveTo(x + 6, y + 7, x + 8 - f * .5, y + 10 - h * .7); g.quadraticCurveTo(x + 10, y + 7, x + 9.8, y + 10); g.closePath(); g.fill();
  } else if (t === 'wire') {
    g.fillStyle = '#6e4428'; for (const px of [2, 8, 14]) { rr(g, x + px - 1, y + 2, 2, 12, .6); g.fill(); g.stroke(); }
    g.strokeStyle = b.lv ? '#f4f4f4' : '#94b0c2'; g.lineWidth = .8;
    for (const wy of [5, 10.5]) { g.beginPath(); for (let i = 0; i <= 16; i += 2) g.lineTo(x + i, y + wy + (i % 4 ? 1.4 : -1.4)); g.stroke(); }
  } else if (t === 'mine') {
    shadow(g, x + 8, y + 10, 4, 1.6); disc(g, x + 8, y + 8, 3.4); fs(g, '#333c57');
    g.fillStyle = (time * 2 | 0) % 2 ? '#ef7d57' : '#5d275d'; disc(g, x + 8, y + 8, 1.2); g.fill();
  } else if (t === 'shop') {                             // a shed with a workbench out front and a cog on the wall
    shadow(g, x + 9, y + 14, 8, 3); block(g, x + .8, y - 2, 14.4, 11, 6, '#c28a52', '#8a5a34', 1.6);
    g.fillStyle = '#ffcd75'; disc(g, x + 8, y + 3.4, 2.6); g.fill(); g.stroke(); g.fillStyle = '#8a5a34'; disc(g, x + 8, y + 3.4, 1); g.fill();
    g.fillStyle = '#94b0c2'; rr(g, x + 3, y + 11.2, 10, 2, .6); g.fill(); g.stroke();
  } else if (t === 'garage') {                           // a tin shed with a roll-up door
    shadow(g, x + 9, y + 14, 8, 3); block(g, x + .4, y - 3, 15.2, 12, 7, '#94b0c2', '#566c86', 1.6);
    g.fillStyle = '#333c57'; rr(g, x + 3, y + 9.6, 10, 5.6, .8); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(244,244,244,.35)'; g.lineWidth = .6; for (const dy of [11.2, 12.8]) line(g, x + 3.6, y + dy, x + 12.4, y + dy);
    g.fillStyle = '#ffcd75'; g.fillRect(x + 6.4, y + 1, 3.2, 1.4);
  } else {
    shadow(g, x + 9, y + 14, 8, 3);
    const c = t === 'gun' ? ['#d9b877', '#8a5a34'] : t === 'sniper' ? ['#c28a52', '#6e4428'] : t === 'flame' ? ['#566c86', '#333c57'] : ['#94b0c2', '#566c86'];
    block(g, x + 1.4, y + (t === 'sniper' ? -3 : 1), 13.2, t === 'sniper' ? 12 : 9.6, t === 'sniper' ? 7 : 4, c[0], c[1], 2.4);
    const cx = b.x, cy = b.y - (t === 'sniper' ? 5 : 2.2);
    if (t === 'light') {
      disc(g, cx, cy, 4); fs(g, '#333c57');
      g.fillStyle = '#ffcd75'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 3.6, b.a - .7, b.a + .7); g.closePath(); g.fill();
      disc(g, cx, cy, 1.4); g.fillStyle = '#f4f4f4'; g.fill();
    } else {
      const len = t === 'sniper' ? 10 : t === 'flame' ? 6 : 7, ex = cx + Math.cos(b.a) * len, ey = cy + Math.sin(b.a) * len;
      g.strokeStyle = INK; g.lineWidth = t === 'flame' ? 3.6 : 2.6; line(g, cx, cy, ex, ey);
      g.strokeStyle = t === 'flame' ? '#ef7d57' : t === 'sniper' ? '#f4f4f4' : '#94b0c2'; g.lineWidth = t === 'flame' ? 2 : 1.2; line(g, cx, cy, ex, ey);
      pen(g); disc(g, cx, cy, 3.2); fs(g, '#566c86');
      if (b.fire > 0 && t !== 'flame') { g.fillStyle = '#fff3c4'; disc(g, ex, ey, 2); g.fill(); }
    }
    g.fillStyle = '#ffcd75'; for (let i = 0; i <= b.lv; i++) { disc(g, x + 3.4 + i * 3, y + 14.4, 1); g.fill(); g.stroke(); }
  }
}
export function hq(g, x, y, hurt, radio, time = 0) {
  pen(g, 1); shadow(g, x + 1, y + 16, 19, 5);
  block(g, x - 15.5, y - 16, 31, 20, 11, '#7d8fa3', '#566c86', 3);
  g.fillStyle = '#94b0c2'; rr(g, x - 13, y - 13.6, 26, 15, 2); g.fill();
  g.strokeStyle = '#f4f4f4'; g.lineWidth = 1.6; line(g, x - 9, y - 10, x - 9, y - 2); line(g, x - 4, y - 10, x - 4, y - 2); line(g, x - 9, y - 6, x - 4, y - 6);  // H on the roof
  pen(g, 1); rr(g, x - 4, y + 5, 8, 10, 1.4); fs(g, '#333c57');
  for (const wx of [-12, 7]) { rr(g, x + wx, y + 6.4, 5, 4, 1); fs(g, '#ffcd75'); }
  g.lineWidth = 1.2; line(g, x + 11, y - 13, x + 11, y - 24); g.beginPath(); g.moveTo(x + 11, y - 24); g.lineTo(x + 18, y - 22); g.lineTo(x + 11, y - 19.6); g.closePath(); fs(g, '#b13e53');
  if (radio) {                                         // the mast, with a light that blinks
    g.strokeStyle = INK; g.lineWidth = 2; line(g, x - 9, y - 13, x - 9, y - 40); g.strokeStyle = '#dfe5ea'; g.lineWidth = 1; line(g, x - 9, y - 13, x - 9, y - 40);
    g.strokeStyle = INK; g.lineWidth = .7; line(g, x - 9, y - 30, x - 14, y - 14); line(g, x - 9, y - 30, x - 4, y - 14); line(g, x - 12, y - 34, x - 6, y - 34); line(g, x - 11.4, y - 37, x - 6.6, y - 37);
    g.fillStyle = (time * 2 | 0) % 2 ? '#ef7d57' : '#5d275d'; disc(g, x - 9, y - 41, 1.6); g.fill(); pen(g, .7); g.stroke();
  }
  if (hurt) { g.fillStyle = 'rgba(177,62,83,.45)'; rr(g, x - 15.5, y - 16, 31, 31, 3); g.fill(); }
}
export function pad(g, x, y) {
  g.fillStyle = '#6b5340'; rr(g, x - 16, y - 8, 32, 16, 3); g.fill();
  g.strokeStyle = '#ffcd75'; g.lineWidth = 1; g.setLineDash([3, 3]); rr(g, x - 15, y - 7, 30, 14, 2.4); g.stroke(); g.setLineDash([]);
}
export function tree(g, x, y, v) {
  shadow(g, x + 1, y + 6, 6.4, 2.6); pen(g);
  rr(g, x - 1.2, y, 2.4, 6, 1); fs(g, '#6e4428');
  disc(g, x, y - 3, 6.6); fs(g, '#257179');
  g.fillStyle = v ? '#4fc878' : '#38b764'; disc(g, x - 1.2, y - 4.6, 4.2); g.fill();
  g.fillStyle = 'rgba(167,240,112,.55)'; disc(g, x - 2.2, y - 5.8, 1.8); g.fill();
}
export function place(g, type, x, y, alpha = 1) {
  const d = POI[type];
  g.save(); g.globalAlpha = alpha; pen(g, 1); shadow(g, x + 1, y + 12, 21, 4.6);
  block(g, x - 18, y - 17, 36, 17, 11, d.roof, d.wall, 2.6);
  g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x - 16, y - 15.4, 32, 2);
  rr(g, x - 3, y + 2, 6, 9, 1); fs(g, '#333c57');
  for (const wx of [-14, 7.5]) { rr(g, x + wx, y + 2.6, 6.5, 4.4, 1); fs(g, '#29366f'); g.fillStyle = '#73eff7'; g.fillRect(x + wx + .9, y + 3.4, 2.2, 1); }
  rr(g, x - 6, y - 15, 12, 12, 2); fs(g, '#f4f4f4'); g.drawImage(S.icon[d.icon], x - 4.6, y - 13.6, 9.2, 9.2);
  g.restore();
}
export function car(g, c, wreck) {
  const up = c.up, body = up.armor > 1 ? '#566c86' : up.armor ? '#94b0c2' : '#b13e53', hood = up.armor > 1 ? '#333c57' : up.armor ? '#566c86' : '#8f2f43';
  g.save(); g.translate(c.x, c.y); if (wreck) g.globalAlpha = .5;
  shadow(g, 1, 3, 13, 8); g.rotate(c.a); pen(g);
  g.fillStyle = INK; for (const [wx, wy] of [[-7, -7.6], [-7, 5.2], [5, -7.6], [5, 5.2]]) { rr(g, wx, wy, 5, 2.4, 1); g.fill(); }
  rr(g, -11, -6.2, 21, 12.4, 2.6); fs(g, body);
  rr(g, -10, -5, 10, 10, 1.4); fs(g, '#8a5a34');
  if (up.cargo) { g.fillStyle = '#c28a52'; g.fillRect(-9, -3.6, 3.4, 3.4); g.fillRect(-5, 0, 3, 3.4); } if (up.cargo > 1) { g.fillStyle = '#ffcd75'; g.fillRect(-9, 1, 3, 2.4); }
  rr(g, 1.4, -4.8, 3.4, 9.6, 1); fs(g, '#41a6f6'); g.fillStyle = hood; g.fillRect(5.6, -5, 3.4, 10);
  g.fillStyle = up.lights ? '#fffbe0' : '#ffcd75'; g.fillRect(9.2, -5.2, 1.2, 2.6); g.fillRect(9.2, 2.6, 1.2, 2.6);
  if (up.ram) { rr(g, 10.4, -7.4, 3, 14.8, 1); fs(g, '#94b0c2'); }
  g.restore();
}

// ---- inside a place: a tile at (x, y) ----
export function ifloor(g, type, x, y) {
  g.fillStyle = POI[type].wall; g.fillRect(x, y, 16.2, 16.2); g.fillStyle = 'rgba(255,255,255,.26)'; g.fillRect(x, y, 16.2, 16.2);
  g.strokeStyle = 'rgba(26,28,44,.14)'; g.lineWidth = .8; g.strokeRect(x + .4, y + .4, 15.4, 15.4);
}
export function iwall(g, x, y) { pen(g); g.fillStyle = '#29366f'; g.fillRect(x, y + 8, 16.2, 8.2); g.fillStyle = '#3d4a6e'; g.fillRect(x, y, 16.2, 9); g.fillStyle = '#566c86'; g.fillRect(x, y, 16.2, 2); g.strokeStyle = 'rgba(26,28,44,.5)'; g.lineWidth = .7; line(g, x, y + 9, x + 16, y + 9); }
const GOODS = { market: ['#b13e53', '#ffcd75', '#a7f070', '#ef7d57'], hardware: ['#94b0c2', '#566c86', '#ef7d57', '#ffcd75'], gas: ['#41a6f6', '#ffcd75', '#b13e53', '#f4f4f4'] };
export function furn(g, type, k, x, y) {
  pen(g); shadow(g, x + 8, y + 14, 7, 2);
  const row = k / 11 | 0, v = (k * 7 + row * 3) % 4;
  const shelf = cols => { block(g, x + 1.2, y + .6, 13.6, 9, 5, '#a8733f', '#6e4428', 1.4); for (let i = 0; i < 3; i++) { g.fillStyle = cols[(v + i) % cols.length]; g.fillRect(x + 2.8 + i * 3.7, y + 2.2, 2.6, 2.6); g.fillStyle = cols[(v + i + 2) % cols.length]; g.fillRect(x + 2.8 + i * 3.7, y + 5.8, 2.6, 2.2); } };
  const counter = (top, front) => { block(g, x + .6, y + 3.4, 14.8, 6.6, 3.8, top, front, 1.4); };
  const bed = (sheet, rug) => { block(g, x + 2.4, y + .4, 11.2, 10, 4, sheet, '#566c86', 1.6); g.fillStyle = '#f4f4f4'; rr(g, x + 4.2, y + 1.6, 7.6, 2.6, 1); g.fill(); g.fillStyle = rug; g.fillRect(x + 3, y + 6, 10, 3.6); };
  if (type === 'market' || type === 'hardware') shelf(GOODS[type]);
  else if (type === 'gas') {
    if (row === 9 && k % 11 <= 3) { counter('#dfe5ea', '#b13e53'); if (k % 11 === 2) { g.fillStyle = '#333c57'; rr(g, x + 5, y + 2.2, 6, 4, 1); g.fill(); g.stroke(); g.fillStyle = '#a7f070'; g.fillRect(x + 6.2, y + 3.2, 3.6, 1.4); } }
    else if (v === 0) { block(g, x + 4, y + 1.4, 8, 8.6, 4.6, '#ef7d57', '#b13e53', 3.4); g.fillStyle = '#333c57'; disc(g, x + 8, y + 5.6, 1.6); g.fill(); }      // an oil drum
    else shelf(GOODS.gas);
  } else if (type === 'gunshop') {
    if (row === 8) { counter('#73eff7', '#6e4428'); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + 2, y + 4.6, 12, 1.2); g.fillStyle = '#333c57'; g.fillRect(x + 4, y + 7, 8, 1.2); }      // a glass counter
    else { block(g, x + 1.4, y + .2, 13.2, 10, 4.6, '#6e4428', '#4a2c1a', 1.4); g.strokeStyle = '#333c57'; g.lineWidth = 1.5; for (let i = 0; i < 3; i++) line(g, x + 4 + i * 4, y + 2, x + 4 + i * 4, y + 8.4); g.strokeStyle = '#c28a52'; g.lineWidth = 1.7; for (let i = 0; i < 3; i++) line(g, x + 4 + i * 4, y + 6.6, x + 4 + i * 4, y + 8.6); pen(g); }      // a rack of long guns
  } else if (type === 'clinic') {
    if (v < 2) bed('#dfe5ea', '#41a6f6');
    else { block(g, x + 2.6, y + .4, 10.8, 9.6, 5, '#f4f4f4', '#94b0c2', 1.6); g.fillStyle = '#b13e53'; g.fillRect(x + 7, y + 2.4, 2, 5.6); g.fillRect(x + 5.2, y + 4.2, 5.6, 2); }      // a medicine cabinet
  } else {                                               // the checkpoint
    if (row === 9) { for (const [a, b] of [[1, 6], [8, 6], [4.5, 1.6]]) { g.fillStyle = '#c2a36b'; rr(g, x + a, y + b, 7, 5, 2.2); g.fill(); g.stroke(); } }      // sandbags
    else if (v < 2) bed('#5a7d4a', '#38592f');
    else { block(g, x + 3, y + .2, 10, 10, 5, '#38592f', '#24402a', 1.2); g.strokeStyle = 'rgba(0,0,0,.4)'; line(g, x + 8, y + 1.4, x + 8, y + 9); pen(g); }      // a locker
  }
}
export function box(g, x, y, glint, kind) {
  pen(g); shadow(g, x + 8, y + 14.4, 6.4, 2);
  if (kind === 'part') {                               // a radio set: grey, with a dial and an aerial
    block(g, x + 2, y + 2.6, 12, 7.4, 4.4, '#94b0c2', '#566c86', 1.6);
    g.strokeStyle = INK; g.lineWidth = .9; line(g, x + 11.6, y + 3.4, x + 13.4, y - 4); g.fillStyle = '#ef7d57'; disc(g, x + 13.4, y - 4.4, 1); g.fill();
    g.fillStyle = '#1a1c2c'; g.fillRect(x + 3.6, y + 11, 5, 2); g.fillStyle = glint ? '#a7f070' : '#38b764'; disc(g, x + 11, y + 12, 1); g.fill();
    return;
  }
  block(g, x + 2.6, y + 3, 10.8, 7, 4, kind === 'w' ? '#6f8f6a' : kind === 'thr' ? '#c97b6a' : kind === 'gear' ? '#ffcd75' : '#d9a05e', kind === 'w' ? '#3f5b47' : kind === 'thr' ? '#7a3b3b' : kind === 'gear' ? '#b9862f' : '#8a5a34', 1.4);      // a yellow crate has gears in it
  g.strokeStyle = 'rgba(36,31,46,.5)'; g.lineWidth = .8; line(g, x + 8, y + 3.4, x + 8, y + 9.6); line(g, x + 3, y + 6.4, x + 13, y + 6.4);
  if (glint) { g.fillStyle = '#fff'; disc(g, x + 11.4, y + 4.6, .8); g.fill(); }
}
export function exitMat(g, x, y) {
  g.fillStyle = '#38b764'; g.fillRect(x, y, 16.2, 16.2); rr(g, x + 1.4, y + 1.4, 13.2, 13.2, 2); g.fillStyle = '#a7f070'; g.fill();
  g.strokeStyle = '#257179'; g.lineWidth = 1.6; g.lineCap = 'round'; g.lineJoin = 'round'; line(g, x + 8, y + 3.6, x + 8, y + 11.6); g.beginPath(); g.moveTo(x + 5, y + 8.8); g.lineTo(x + 8, y + 11.8); g.lineTo(x + 11, y + 8.8); g.stroke();
}

// The helicopter, seen from above; `spin` turns the blades.
export function heli(g, x, y, a, spin) {
  g.save(); g.translate(x, y); shadow(g, 6, 16, 16, 7); g.rotate(a); pen(g, 1);
  rr(g, -24, -2, 16, 4, 1.6); fs(g, '#566c86'); rr(g, -26, -5, 3, 10, 1); fs(g, '#b13e53');
  g.beginPath(); g.ellipse(0, 0, 12, 7.5, 0, 0, 7); fs(g, '#38b764');
  g.beginPath(); g.ellipse(6, 0, 4.6, 5.4, 0, -1.3, 1.3); g.closePath(); fs(g, '#73eff7');
  g.rotate(spin); g.strokeStyle = 'rgba(26,28,44,.75)'; g.lineWidth = 2; line(g, -22, 0, 22, 0); line(g, 0, -22, 0, 22);
  g.restore();
}