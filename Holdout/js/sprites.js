// Every picture in the game is drawn here, in code, onto small canvases: nothing is downloaded.
// Characters and icons are written as rows of letters (one letter, one pixel); buildings are stacked rectangles.
import { POI } from './data.js';

export const PAL = {
  k: '#1a1c2c', w: '#f4f4f4', l: '#94b0c2', m: '#566c86', M: '#333c57', g: '#a7f070', G: '#38b764', C: '#257179',
  r: '#b13e53', R: '#5d275d', o: '#ef7d57', y: '#ffcd75', u: '#41a6f6', U: '#3b5dc9', n: '#29366f', c: '#73eff7',
  d: '#c28a52', D: '#8a5a34', b: '#6e4428', t: '#f0c8a0', s: '#8a6fa8', S: '#5d4a7a', p: '#3b4466', e: '#ffcd75',
};
const K = PAL.k;
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function mk(rows, swap) {
  const w = Math.max(...rows.map(r => r.length)), c = cv(w, rows.length), x = c.getContext('2d');
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const ch = r[i]; if (ch === '.' || ch === ' ') continue; x.fillStyle = (swap && swap[ch]) || PAL[ch] || '#f0f'; x.fillRect(i, j, 1, 1); } });
  return c;
}
function flip(c) { const o = cv(c.width, c.height), x = o.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); return o; }
function grow(c, k) { const o = cv(c.width * k, c.height * k), x = o.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(c, 0, 0, o.width, o.height); return o; }
function rot(c, q) {
  if (!q) return c;
  const o = cv(q % 2 ? c.height : c.width, q % 2 ? c.width : c.height), x = o.getContext('2d');
  x.imageSmoothingEnabled = false; x.translate(o.width / 2, o.height / 2); x.rotate(q * Math.PI / 2); x.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}
function paint(w, h, fn) { const c = cv(w, h), x = c.getContext('2d'); fn((col, a, b, ww, hh) => { x.fillStyle = col; x.fillRect(a, b, ww, hh); }, x); return c; }

const WALK = [[
  '..kkkk..', '.kGgggk.', '.kGgegk.', '.kGggrk.', '..kssk..', '.kssgggk', '.ksskkk.', '.kssSk..', '.kpppk..', '.kp.pk..', '.kk.kk..',
], [
  '..kkkk..', '.kGgggk.', '.kGgegk.', '.kGggrk.', '..kssk..', '.kssgggk', '.ksskkk.', '.kssSk..', '.kpppk..', '..kpk...', '..kkk...',
]];
const DOG = [[
  '.........kk.', 'k.......kbbk', 'kbbbbbbbbbek', '.kbbbbbbbkr.', '.kbkkkkkbk..', '.kk.....kk..',
], [
  '.........kk.', 'k.......kbbk', 'kbbbbbbbbbek', '.kbbbbbbbkr.', '..kbkkkbk...', '...kk.kk....',
]];
const BRUTE = [[
  '...kkkkkk...', '..kGgggggk..', '..kGggegek..', '..kGgggrrk..', '.kksssssskk.', 'kggsssssgggk', 'kggsSsssgggk', 'kgksSsssskgk', '.kkssSsssk..', '..kpppppk...', '..kppkppk...', '..kpk.kpk...', '..kkk.kkk...',
], [
  '...kkkkkk...', '..kGgggggk..', '..kGggegek..', '..kGgggrrk..', '.kksssssskk.', 'kggsssssgggk', 'kggsSsssgggk', 'kgksSsssskgk', '.kkssSsssk..', '..kpppppk...', '..kppkppk...', '.kpk...kpk..', '.kkk...kkk..',
]];
const PERSON = ['..kkkk..', '.kbbbbk.', '.kbttbk.', '.kttttk.', '..kttk..', '.kuuuuk.', 'kukuukuk', 'ktkuuktk', '.kppppk.', '.kp..pk.', '.kk..kk.'];
const WAVE = ['k.kkkk.k', 'tkbbbbkt', 'kkbttbkk', 'kuttttuk', '.kkttkk.', '.kuuuuk.', '.kuuuuk.', '.kuuuuk.', '.kppppk.', '.kp..pk.', '.kk..kk.'];

const ICON = {
  cash: ['..kkkk..', '.kyyyyk.', 'kyyooyyk', 'kyoyyyyk', 'kyoyyyyk', 'kyyooyyk', '.kyyyyk.', '..kkkk..'],
  mat: ['kkkkkkkk', 'kddddddk', 'kkkkkkkk', 'kDDdDDDk', 'kkkkkkkk', 'kddddDdk', 'kkkkkkkk', '........'],
  food: ['.kkkkkk.', 'kllllllk', 'kkkkkkkk', 'krrrrrrk', 'krwwrrrk', 'krrrrrrk', 'kkkkkkkk', '........'],
  gun: ['........', 'kkkkkkkk', 'kllllllk', 'kkkkkmmk', '..kMkkk.', '..kMk...', '..kkk...', '........'],
  med: ['kkkkkkkk', 'kwwrrwwk', 'kwwrrwwk', 'krrrrrrk', 'krrrrrrk', 'kwwrrwwk', 'kwwrrwwk', 'kkkkkkkk'],
  fuel: ['.kkk.kk.', 'krrrkok.', 'krrrrrrk', 'krorrork', 'krroorrk', 'krorrork', 'krrrrrrk', 'kkkkkkkk'],
  surv: ['..kkkk..', '.kbbbbk.', '.kttttk.', '.ktkktk.', '..kttk..', '.kuuuuk.', 'kuuuuuuk', 'kkkkkkkk'],
  heart: ['.kk..kk.', 'krrkkrrk', 'krwrrrrk', 'krrrrrrk', '.krrrrk.', '..krrk..', '...kk...', '........'],
  skull: ['.kkkkkk.', 'kwwwwwwk', 'kwkwwkwk', 'kwwwwwwk', '.kwkkwk.', '.kwwwwk.', '..kkkk..', '........'],
  star: ['...kk...', '..kyyk..', 'kkkyykkk', 'kyyyyyyk', '.kyyyyk.', '.kyykyyk', 'kyk..kyk', 'kk....kk'],
  truck: ['........', 'kkkkkk..', 'kddddkkk', 'kddddkuk', 'krrrrrrk', 'kkkrrkkk', '.kk..kk.', '........'],
};

function wall(lv) {
  return paint(16, 16, R => {
    R(K, 0, 0, 16, 16);
    if (lv === 0) { R(PAL.d, 1, 1, 14, 9); R(PAL.D, 1, 10, 14, 5); for (const x of [5, 10]) { R(PAL.D, x, 1, 1, 9); R(PAL.b, x, 10, 1, 5); } R(PAL.b, 1, 5, 14, 1); R(PAL.y, 2, 2, 2, 1); }
    else if (lv === 1) { R(PAL.l, 1, 1, 14, 9); R(PAL.m, 1, 10, 14, 5); R(PAL.M, 1, 5, 14, 1); R(PAL.M, 8, 1, 1, 14); for (const [x, y] of [[2, 2], [13, 2], [2, 8], [13, 8], [2, 12], [13, 12]]) R(K, x, y, 1, 1); R(PAL.w, 3, 2, 3, 1); }
    else { R('#c9d2da', 1, 1, 14, 9); R(PAL.l, 1, 10, 14, 5); R(PAL.w, 1, 1, 14, 2); R(PAL.m, 1, 12, 14, 1); R(PAL.m, 6, 4, 1, 3); R(PAL.m, 7, 6, 3, 1); R(PAL.m, 4, 10, 1, 2); R(PAL.m, 11, 13, 1, 2); }
  });
}
function base(type) {
  return paint(16, 16, R => {
    if (type === 'gun') { R(K, 1, 2, 14, 13); R(K, 2, 1, 12, 15); R('#d9b877', 2, 2, 12, 12); R(PAL.D, 2, 12, 12, 2); for (const x of [5, 9, 13]) R(PAL.D, x, 2, 1, 10); R(PAL.D, 2, 6, 12, 1); R(PAL.M, 5, 4, 6, 6); R(K, 6, 5, 4, 4); }
    else if (type === 'sniper') { R(K, 1, 0, 14, 16); R(PAL.d, 2, 1, 12, 10); R(PAL.D, 2, 11, 12, 4); R(PAL.b, 2, 4, 12, 1); R(PAL.b, 2, 8, 12, 1); R(K, 4, 11, 1, 4); R(K, 11, 11, 1, 4); R(PAL.b, 6, 12, 4, 1); R(PAL.M, 6, 3, 4, 5); }
    else if (type === 'flame') { R(K, 1, 1, 14, 14); R(PAL.M, 2, 2, 12, 12); R(PAL.m, 2, 2, 12, 1); R(K, 3, 4, 6, 8); R(PAL.r, 4, 5, 4, 6); R(PAL.o, 4, 7, 4, 1); R(PAL.w, 4, 5, 1, 2); R(PAL.l, 10, 6, 3, 4); }
    else { R(K, 1, 1, 14, 14); R(PAL.m, 2, 2, 12, 12); R(PAL.l, 2, 2, 12, 1); R(PAL.M, 2, 12, 12, 2); R(K, 4, 4, 8, 8); R(PAL.l, 5, 5, 6, 6); R(PAL.y, 6, 6, 4, 4); R(PAL.w, 7, 7, 2, 2); }
  });
}
const wire = lv => paint(16, 16, R => {
  const a = lv ? PAL.w : PAL.l, b = lv ? PAL.l : PAL.m;
  for (let i = 0; i < 16; i += 2) { R(b, i, (i * 3 + 2) % 7 + 2, 1, 1); R(a, i + 1, (i * 5 + 1) % 6 + 8, 1, 1); }
  for (let i = 1; i < 15; i++) { R(i % 3 ? b : a, i, 4 + (i % 4 < 2 ? 0 : 1), 1, 1); R(i % 3 ? b : a, i, 11 + (i % 4 < 2 ? 1 : 0), 1, 1); }
  for (const x of [1, 7, 13]) { R(PAL.b, x, 2, 2, 12); R(K, x, 13, 2, 1); R(PAL.D, x, 2, 2, 1); }
  if (lv) for (const x of [4, 10]) { R(PAL.w, x, 3, 1, 1); R(PAL.w, x + 1, 12, 1, 1); R(PAL.w, x, 7, 1, 1); }
});
const mine = on => paint(16, 16, R => { R(K, 5, 6, 6, 5); R(K, 6, 5, 4, 7); R(PAL.M, 6, 6, 4, 5); R(PAL.m, 6, 6, 4, 1); R(on ? PAL.r : PAL.R, 7, 7, 2, 2); });
const hq = () => paint(32, 34, R => {
  R(K, 0, 4, 32, 30); R(PAL.m, 1, 5, 30, 17); R(PAL.l, 1, 5, 30, 2); R(PAL.M, 1, 20, 30, 2);
  for (const x of [8, 16, 24]) R(PAL.M, x, 7, 1, 13);
  R(PAL.l, 1, 22, 30, 11); R('#c9d2da', 1, 22, 30, 1); R(PAL.m, 1, 31, 30, 2);
  R(K, 12, 23, 8, 10); R(PAL.M, 13, 24, 6, 9); R(PAL.y, 18, 28, 1, 1);
  for (const x of [4, 23]) { R(K, x, 24, 6, 5); R(PAL.y, x + 1, 25, 4, 3); R(PAL.o, x + 1, 27, 4, 1); }
  R(K, 26, 0, 1, 10); R(PAL.r, 27, 0, 5, 4); R(PAL.R, 27, 3, 5, 1);
  R(PAL.w, 4, 10, 1, 7); R(PAL.w, 7, 10, 1, 7); R(PAL.w, 5, 13, 2, 1);                // H on the roof
});
const pad = () => paint(32, 16, R => { R('#6b5340', 0, 0, 32, 16); R('#5d4836', 1, 1, 30, 14); for (let i = 0; i < 32; i += 4) { R(PAL.y, i, 0, 2, 1); R(PAL.y, i + 2, 15, 2, 1); } });
const tree = v => paint(16, 20, R => {
  R(PAL.b, 7, 13, 2, 6); R(K, 6, 18, 4, 1);
  R(K, 3, 1, 10, 14); R(K, 1, 3, 14, 10); R(K, 2, 2, 12, 12);
  R(PAL.C, 3, 2, 10, 12); R(PAL.C, 2, 3, 12, 10);
  R(PAL.G, 4, 3, 7, 6); R(PAL.G, 3, 4, 9, 4); R(v ? PAL.g : PAL.G, 5, 4, 3, 2); R(PAL.C, 9, 8, 2, 2);
});
function place(type, icons) {
  const d = POI[type];
  return paint(36, 28, (R, x) => {
    R(K, 0, 0, 36, 28); R(d.roof, 1, 1, 34, 14); R('rgba(26,28,44,.18)', 1, 12, 34, 3); R('rgba(255,255,255,.3)', 1, 1, 34, 1);
    R(d.wall, 1, 15, 34, 12); R('rgba(26,28,44,.25)', 1, 25, 34, 2);
    R(K, 15, 18, 6, 9); R(PAL.M, 16, 19, 4, 8);
    for (const a of [4, 25]) { R(K, a, 18, 7, 5); R(PAL.n, a + 1, 19, 5, 3); R(PAL.c, a + 1, 19, 2, 1); }
    R(K, 12, 2, 12, 12); R(PAL.w, 13, 3, 10, 10); x.drawImage(icons[d.icon], 14, 4);
  });
}
function car(up) {
  const body = up.armor > 1 ? PAL.m : up.armor ? PAL.l : PAL.r, hood = up.armor > 1 ? PAL.M : up.armor ? PAL.m : PAL.R;
  return paint(24, 14, R => {
    R(K, 4, 0, 4, 14); R(K, 14, 0, 4, 14); R(K, 1, 1, 19, 12);
    R(body, 2, 2, 17, 10); R(PAL.b, 3, 3, 8, 8); R(PAL.D, 3, 3, 8, 1);
    if (up.cargo) { R(PAL.d, 4, 5, 3, 3); R(PAL.d, 8, 7, 2, 3); } if (up.cargo > 1) R(PAL.y, 4, 9, 3, 1);
    R(PAL.u, 13, 3, 2, 8); R(PAL.c, 13, 3, 2, 1); R(hood, 16, 3, 3, 8);
    R(PAL.y, 19, 2, 1, 2); R(PAL.y, 19, 10, 1, 2);
    if (up.lights) { R(PAL.w, 19, 2, 1, 3); R(PAL.w, 19, 9, 1, 3); R(PAL.w, 12, 2, 1, 1); R(PAL.w, 12, 11, 1, 1); }
    if (up.ram) { R(K, 20, 0, 4, 14); R(PAL.l, 21, 1, 2, 12); R(PAL.w, 22, 1, 1, 12); R(PAL.m, 21, 6, 2, 2); }
  });
}

export const S = {};
const cars = new Map();
export function carSprite(up) {
  const key = `${up.ram}${up.armor}${up.lights}${up.cargo}`;
  if (!cars.has(key)) { const c = car(up); cars.set(key, [0, 1, 2, 3].map(q => rot(c, q))); }
  return cars.get(key);
}
export function initSprites() {
  if (S.icon) return;
  S.icon = {}; for (const k in ICON) S.icon[k] = mk(ICON[k]);
  const two = (rows, swap, k = 1) => { const r = rows.map(f => grow(mk(f, swap), k)); return { r, l: r.map(flip) }; };
  S.z = {
    walker: two(WALK), runner: two(WALK, { g: '#d8e6a0', G: '#94b0c2', s: PAL.r, S: PAL.R, p: PAL.M }),
    dog: two(DOG, { b: PAL.m, e: PAL.r, r: PAL.r }), brute: two(BRUTE, { s: PAL.d, S: PAL.D }),
    butcher: two(BRUTE, { s: PAL.w, S: PAL.r, g: '#c6d98a', p: PAL.R }, 2), alpha: two(DOG, { b: PAL.M, e: PAL.y, r: PAL.r }, 2),
    colossus: two(BRUTE, { g: '#b48ad0', G: PAL.R, s: PAL.M, S: K, e: PAL.r, p: PAL.n }, 3),
  };
  S.person = mk(PERSON); S.wave = [mk(WAVE), mk(PERSON)];
  S.wall = [0, 1, 2].map(wall); S.base = {}; for (const t of ['gun', 'sniper', 'flame', 'light']) S.base[t] = base(t);
  S.wire = [0, 1].map(wire); S.mine = [mine(false), mine(true)];
  S.hq = hq(); S.pad = pad(); S.tree = [tree(0), tree(1)];
  S.poi = {}; for (const t in POI) S.poi[t] = place(t, S.icon);
  // the inside of a place: a floor in the building's own colour, walls, things in the way, things to search
  S.ifloor = {}; for (const t in POI) S.ifloor[t] = paint(16, 16, R => { R(POI[t].wall, 0, 0, 16, 16); R('rgba(255,255,255,.22)', 0, 0, 16, 16); R('rgba(26,28,44,.10)', 0, 0, 8, 8); R('rgba(26,28,44,.10)', 8, 8, 8, 8); R('rgba(26,28,44,.22)', 0, 15, 16, 1); R('rgba(26,28,44,.22)', 15, 0, 1, 16); });
  S.iwall = paint(16, 16, R => { R(K, 0, 0, 16, 16); R(PAL.M, 0, 0, 16, 9); R(PAL.m, 0, 0, 16, 2); R(PAL.n, 0, 9, 16, 7); R(K, 0, 12, 16, 1); R(K, 5, 9, 1, 3); R(K, 11, 12, 1, 4); });
  S.furn = [paint(16, 16, R => { R(K, 1, 1, 14, 14); R(PAL.D, 2, 2, 12, 12); for (const y of [2, 6, 10]) { R(PAL.b, 2, y + 3, 12, 1); R(PAL.l, 3, y + 1, 2, 2); R(PAL.r, 6, y + 1, 2, 2); R(PAL.y, 10, y + 1, 3, 2); } }),
    paint(16, 16, R => { R(K, 1, 3, 14, 11); R(PAL.d, 2, 4, 12, 6); R(PAL.D, 2, 10, 12, 3); R(PAL.y, 2, 4, 12, 1); R(K, 3, 13, 2, 2); R(K, 11, 13, 2, 2); R(PAL.w, 5, 6, 4, 2); }),
    paint(16, 16, R => { R(K, 2, 1, 12, 14); R(PAL.l, 3, 2, 10, 12); R(PAL.w, 3, 2, 10, 4); R(PAL.u, 3, 7, 10, 7); R(PAL.U, 3, 12, 10, 2); })];
  S.box = paint(16, 16, R => { R(K, 2, 3, 12, 12); R(PAL.d, 3, 4, 10, 10); R(PAL.y, 3, 4, 10, 1); R(PAL.D, 3, 8, 10, 1); R(PAL.D, 7, 4, 2, 10); R(PAL.b, 3, 13, 10, 1); R(PAL.w, 4, 5, 1, 1); });
  S.exit = paint(16, 16, R => { R(PAL.G, 0, 0, 16, 16); R(PAL.g, 1, 1, 14, 14); R(PAL.G, 7, 3, 2, 8); R(PAL.G, 5, 9, 6, 1); R(PAL.G, 6, 10, 4, 1); R(PAL.G, 7, 11, 2, 1); });
  S.crate = paint(8, 8, R => { R(K, 0, 0, 8, 8); R(PAL.d, 1, 1, 6, 6); R(PAL.D, 1, 3, 6, 1); R(PAL.D, 3, 1, 1, 6); R(PAL.y, 1, 1, 6, 1); });
}
// What a thing looks like on a button.
export function bldIcon(type) {
  if (type === 'wall') return S.wall[0]; if (type === 'wire') return S.wire[0]; if (type === 'mine') return S.mine[1];
  return paint(16, 16, (R, x) => { x.drawImage(S.base[type], 0, 0); if (type !== 'light') { R(K, 8, 3, 7, 3); R(type === 'flame' ? PAL.o : PAL.l, 8, 4, type === 'sniper' ? 7 : 5, 1); } });
}
