// Drawing. The world is drawn as smooth shapes at any zoom; markers and words are drawn at their own fixed size
// so they read when zoomed out. What nobody on the team has seen yet is black, and what nobody is looking at now
// is dimmed and shows no zombies.
import { T, N, W, HQX, HQY, GX, GY, BUILD_R, BUILD, ZOM, POI } from './data.js';
import { EDGES, IW, IH, DOOR, los, mine } from './sim.js';
import * as A from './sprites.js';
import { S, PAL, INK, PCOL, rr } from './sprites.js';

export const cam = { x: HQX, y: HQY, sc: 4, def: 4, min: 1, max: 8, w: 0, h: 0, dpr: 1, ox: 0, oy: 0, top: 0, bot: 0 };
let terrain = null, lc = null, lx = null, darkNow = 0, fogNow = 0, rainNow = 0, shake = 0, hurtT = 0;
const parts = [], splats = [], shots = [], pops = [];
const DARK = '#0b0e18', FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export function fit(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const first = !cam.w;
  cam.w = w; cam.h = h; cam.dpr = dpr;
  cam.def = 1.9 * dpr; cam.min = Math.max(.5 * dpr, Math.min(w, h) / W * .9); cam.max = 3.6 * dpr;
  if (first) cam.sc = cam.def;
  cam.sc = Math.max(cam.min, Math.min(cam.max, cam.sc));
}
function place() {
  cam.x = Math.max(0, Math.min(W, cam.x)); cam.y = Math.max(0, Math.min(W, cam.y));
  cam.ox = cam.w / 2 - cam.x * cam.sc; cam.oy = (cam.h + (cam.top - cam.bot) * cam.dpr) / 2 - cam.y * cam.sc;   // the middle of what the HUD leaves free
}
export const toWorld = (cx, cy) => { place(); return [(cx * cam.dpr - cam.ox) / cam.sc, (cy * cam.dpr - cam.oy) / cam.sc]; };

const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };

// ---- fog of war: one number per tile for "seen now" and one for "ever seen", shared by the whole team ----
const fog = { vis: new Uint8Array(N * N), exp: new Uint8Array(N * N), cv: null, g: null, img: null, t: 0, all: false };
export const known = (tx, ty) => fog.all || (tx >= 0 && ty >= 0 && tx < N && ty < N && !!fog.exp[tx + ty * N]);
const sees = (x, y) => fog.all || !!fog.vis[Math.max(0, Math.min(N - 1, x / T | 0)) + Math.max(0, Math.min(N - 1, y / T | 0)) * N];
function updateFog(s) {
  const { vis, exp } = fog;
  if (fog.all) return;
  vis.fill(0);
  const look = (x, y, r) => {
    const cx = x / T, cy = y / T, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(N - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(N - 1, Math.ceil(cy + r));
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if ((tx + .5 - cx) ** 2 + (ty + .5 - cy) ** 2 <= r * r) { vis[tx + ty * N] = 1; exp[tx + ty * N] = 1; }
  };
  const dim = 1 - .25 * s.night;
  look(HQX, HQY, BUILD_R + 2);
  for (const a of s.ps) if (!a.gone && a.st === 'foot') look(a.x, a.y, 6.5 * dim);
  if (s.car && s.car.state !== 'wreck') look(s.car.x, s.car.y, (s.car.up.lights ? 9 : 7) * (s.car.up.lights ? 1 : dim));
  for (const b of s.blds) { const r = BUILD[b.type].range; if (r) look(b.x, b.y, Math.min(9, r[b.lv] / T + 1)); }
  const d = fog.img.data;
  for (let i = 0; i < N * N; i++) d[i * 4 + 3] = !exp[i] ? 255 : vis[i] ? 0 : 120;
  fog.g.putImageData(fog.img, 0, 0);
}

// The ground is painted once per map: soft patches of grass, the worn dirt of the camp, roads, and the trees.
export function setWorld(s, all) {
  A.initSprites();
  const Q = 2;
  terrain = document.createElement('canvas'); terrain.width = terrain.height = W * Q;
  const g = terrain.getContext('2d'), m = s.map, sd = s.seed | 0;
  g.scale(Q, Q);
  g.fillStyle = '#4c8a55'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 700; i++) { g.fillStyle = hash(i, sd) < .5 ? 'rgba(120,190,110,.07)' : 'rgba(20,60,50,.07)'; disc(g, hash(i, sd + 1) * W, hash(i, sd + 2) * W, 10 + hash(i, sd + 3) * 34); }
  const each = fn => { for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) fn(m[tx + ty * N], tx, ty, tx * T + 8, ty * T + 8); };
  each((t, tx, ty, x, y) => { if (t === 3) { g.fillStyle = 'rgba(30,84,62,.55)'; disc(g, x, y, 13); } });
  each((t, tx, ty, x, y) => { if (t === 1) { g.fillStyle = '#93714f'; disc(g, x + (hash(tx, ty) - .5) * 3, y + (hash(ty, tx) - .5) * 3, 12.5); } });
  each((t, tx, ty, x, y) => { if (t === 1 && hash(tx + 5, ty) < .5) { g.fillStyle = hash(tx, ty + 9) < .5 ? 'rgba(170,134,96,.5)' : 'rgba(110,82,58,.4)'; disc(g, x + (hash(tx, ty + 2) - .5) * 10, y + (hash(ty + 2, tx) - .5) * 10, 2 + hash(tx, ty + 4) * 3); } });
  g.fillStyle = '#3e4354'; each((t, tx, ty) => { if (t === 2) { rr(g, tx * T - 2.5, ty * T - 2.5, T + 5, T + 5, 6); g.fill(); } });
  g.fillStyle = '#555b70'; each((t, tx, ty) => { if (t === 2) { rr(g, tx * T - 1, ty * T - 1, T + 2, T + 2, 5); g.fill(); } });
  each((t, tx, ty, x, y) => {
    if (t === 2 && hash(tx, ty) < .4) { g.fillStyle = 'rgba(255,205,117,.75)'; const h = m[tx + 1 + ty * N] === 2 || m[tx - 1 + ty * N] === 2; rr(g, x - (h ? 3 : .7), y - (h ? .7 : 3), h ? 6 : 1.4, h ? 1.4 : 6, .7); g.fill(); }
    if (t === 0 && hash(tx + 31, ty) < .3) { const px = tx * T + 2 + hash(ty, tx) * 12, py = ty * T + 3 + hash(ty + 3, tx) * 11; g.strokeStyle = 'rgba(150,215,125,.5)'; g.lineWidth = .8; g.lineCap = 'round'; g.beginPath(); g.moveTo(px - 1.6, py); g.lineTo(px - 2.2, py - 2.6); g.moveTo(px, py); g.lineTo(px, py - 3.2); g.moveTo(px + 1.6, py); g.lineTo(px + 2.2, py - 2.6); g.stroke(); }
    if (t === 0 && hash(tx + 77, ty + 3) < .06) { g.fillStyle = hash(tx, ty + 5) < .5 ? '#ffcd75' : '#f4f4f4'; disc(g, tx * T + 3 + hash(ty, tx + 8) * 10, ty * T + 3 + hash(ty + 8, tx) * 10, .9); }
  });
  each((t, tx, ty, x, y) => { if (t === 3) A.tree(g, x + (hash(tx, ty + 77) - .5) * 5, y + (hash(tx + 77, ty) - .5) * 3, hash(tx, ty) < .5); });
  parts.length = splats.length = shots.length = pops.length = 0;
  darkNow = s.night; cam.x = HQX; cam.y = HQY;
  fog.all = !!all; fog.vis.fill(0); fog.exp.fill(0); fog.t = 0;
  if (!fog.cv) { fog.cv = document.createElement('canvas'); fog.cv.width = fog.cv.height = N; fog.g = fog.cv.getContext('2d'); fog.img = fog.g.createImageData(N, N); }
  for (let i = 0, d = fog.img.data; i < N * N; i++) { d[i * 4] = 11; d[i * 4 + 1] = 14; d[i * 4 + 2] = 24; d[i * 4 + 3] = all ? 0 : 255; }
  fog.g.putImageData(fog.img, 0, 0);
}

function burst(x, y, color, n, speed, life = .5) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (.3 + Math.random() * .7); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (.6 + Math.random() * .6), color }); }
  if (parts.length > 500) parts.splice(0, parts.length - 500);
}
export function pop(x, y, text, color = PAL.w) { pops.push({ x, y, text, color, life: 1.1 }); }
const LOOT_COL = { cash: PAL.y, mat: PAL.d, food: PAL.o, gun: PAL.l, med: PAL.r, fuel: PAL.o, surv: PAL.c };
const LOOT_TXT = { cash: 'cash', mat: 'materials', food: 'food', gun: 'gun', med: 'medkit', fuel: 'fuel', surv: 'survivor' };

// What happened in the simulation, turned into sparks, smoke and floating words.
export function fx(s, e) {
  if (e.k === 'hqhit') { shake = Math.max(shake, .12); hurtT = .25; return; }
  if (e.k === 'enter' || e.k === 'out' || e.k === 'ko') { if ((e.by || 0) !== s.me) return; parts.length = shots.length = pops.length = 0; return; }   // another place, another set of sparks
  if (!!mine(s) !== !!e.in) return;                                // what happens outside is not seen from inside
  if (e.k === 'ihit') { burst(e.x, e.y - 5, PAL.r, 5, 40); hurtT = .2; return; }
  if (e.k === 'growl') { pop(e.x, e.y - 14, '!', PAL.o); return; }
  if (!e.in && e.x != null && !sees(e.x, e.y) && !(e.tx != null && sees(e.tx, e.ty))) return;      // nothing shows through the fog
  switch (e.k) {
    case 'shot': shots.push({ x: e.x, y: e.y, tx: e.tx, ty: e.ty, life: e.w === 'sniper' ? .12 : .07, color: e.w === 'sniper' ? '#ffffff' : '#ffe9a8' }); break;
    case 'flame': for (let i = 0; i < 3; i++) { const t = Math.random(); parts.push({ x: e.x + (e.tx - e.x) * t, y: e.y + (e.ty - e.y) * t, vx: (Math.random() - .5) * 20, vy: -10 - Math.random() * 20, life: .25 + Math.random() * .2, color: Math.random() < .5 ? PAL.o : PAL.y, r: 1.8 }); } break;
    case 'die': burst(e.x, e.y - 4, PAL.r, e.boss ? 40 : 6, e.boss ? 90 : 40); splats.push({ x: e.x, y: e.y, r: e.boss ? 7 : 2.4 + Math.random() * 1.6, life: e.in ? 6 : 14, in: !!e.in }); if (splats.length > 90) splats.shift(); pop(e.x, e.y - 10, '+' + ZOM[e.type].cash, PAL.y); break;
    case 'boom': burst(e.x, e.y, PAL.o, 22, 110); burst(e.x, e.y, PAL.y, 12, 60); burst(e.x, e.y, PAL.M, 10, 40, 1); splats.push({ x: e.x, y: e.y, r: 8, life: 20, c: 'rgba(26,28,44,.5)' }); shake = .25; break;
    case 'bhit': burst(e.x, e.y, PAL.d, 2, 30, .3); break;
    case 'broke': burst(e.x, e.y, PAL.D, 12, 60); burst(e.x, e.y, PAL.l, 6, 40); break;
    case 'built': burst(e.x, e.y, PAL.w, 8, 45, .3); break;
    case 'up': burst(e.x, e.y, PAL.y, 14, 55, .5); pop(e.x, e.y - 12, 'Up!', PAL.y); break;
    case 'sold': burst(e.x, e.y, PAL.y, 8, 45, .3); break;
    case 'ram': burst(e.x, e.y - 3, PAL.r, 5, 60); break;
    case 'carhit': burst(e.x, e.y, PAL.l, 2, 30, .3); break;
    case 'phit': burst(e.x, e.y - 6, PAL.r, 4, 40, .3); if (e.by === s.me) hurtT = .2; break;
    case 'pdown': burst(e.x, e.y - 6, PAL.r, 14, 60); break;
    case 'pup': burst(e.x, e.y - 6, PAL.g, 12, 50); break;
    case 'loot': pop(e.x, e.y - 14, '+' + LOOT_TXT[e.kind], LOOT_COL[e.kind]); burst(e.x, e.y, LOOT_COL[e.kind], 6, 40, .4); break;
    case 'wreck': burst(e.x, e.y, PAL.o, 26, 100); burst(e.x, e.y, PAL.M, 16, 40, 1.2); shake = .3; break;
    case 'heal': burst(HQX, HQY - 8, PAL.g, 16, 50, .7); pop(HQX, HQY - 26, '+health', PAL.g); break;
    case 'feast': burst(HQX, HQY - 8, PAL.o, 16, 50, .7); pop(HQX, HQY - 26, 'Feast!', PAL.o); break;
  }
}

const seg = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
function ring(g, x, y, r, color) { g.strokeStyle = color; g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.setLineDash([]); }
function bar(g, x, y, w, f, col) { g.fillStyle = 'rgba(11,14,24,.85)'; rr(g, x - .7, y - .7, w + 1.4, 3, 1.2); g.fill(); g.fillStyle = col; rr(g, x, y, Math.max(1.2, w * Math.max(0, Math.min(1, f))), 1.6, .8); g.fill(); }
// sparks, tracers and smoke, shared by the map and the rooms
function sparks(g, dt, inside) {
  g.lineCap = 'round';
  for (let i = shots.length - 1; i >= 0; i--) { const p = shots[i]; p.life -= dt; if (p.life <= 0) { shots.splice(i, 1); continue; } g.strokeStyle = p.color; g.lineWidth = 1; g.globalAlpha = .9; seg(g, p.x, p.y, p.tx, p.ty); g.fillStyle = '#fff'; disc(g, p.tx, p.ty, 1.4); }
  g.globalAlpha = 1;
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .92; p.vy *= .92; g.globalAlpha = Math.min(1, p.life * 4); g.fillStyle = p.color; disc(g, p.x, p.y, (p.r || 1.1) * (inside ? .8 : 1)); }
  g.globalAlpha = 1;
}
function words(g) {
  g.font = `800 11px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(11,14,24,.9)';
  return (str, col, x, y) => { g.strokeText(str, x, y); g.fillStyle = col; g.fillText(str, x, y); };
}
function badge(g, x, y, icon, col) { g.fillStyle = 'rgba(11,14,24,.9)'; rr(g, x - 11, y - 11, 22, 22, 7); g.fill(); g.fillStyle = col; rr(g, x - 9.5, y - 9.5, 19, 19, 5.5); g.fill(); g.drawImage(S.icon[icon], x - 8, y - 8, 16, 16); }
function hurtEdge(g, uw, uh) { if (hurtT <= 0) return; const a = hurtT * .9, e = 26; for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, 0, e, 0, 0, uw, e], [0, uh, 0, uh - e, 0, uh - e, uw, e], [0, 0, e, 0, 0, 0, e, uh], [uw, 0, uw - e, 0, uw - e, 0, e, uh]]) { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(177,62,83,${a})`); gr.addColorStop(1, 'rgba(177,62,83,0)'); g.fillStyle = gr; g.fillRect(rx, ry, rw, rh); } }

// Inside a place: the rooms fill the screen, dark where nobody has looked and dim where nobody is looking now.
const room = { sc: 4, x: 0, y: 0 };
export function inTile(cx, cy) { return [Math.floor((cx * cam.dpr - room.x) / room.sc / T), Math.floor((cy * cam.dpr - room.y) / room.sc / T)]; }
function drawInside(g, s, ui) {
  const I = mine(s), p = s.pois[I.poi], me = I.me, dt = ui.dt, dpr = cam.dpr, top = ui.top * dpr, free = cam.h - (ui.top + ui.bottom) * dpr;
  const sc = room.sc = Math.max(1, Math.min(cam.w / (IW * T + 6), free / (IH * T + 26)));
  room.x = (cam.w - IW * T * sc) / 2; room.y = top + (free - IH * T * sc) / 2;
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; g.fillStyle = DARK; g.fillRect(0, 0, cam.w, cam.h);
  g.setTransform(sc, 0, 0, sc, room.x, room.y);
  const mt = (me.x / T | 0) + (me.y / T | 0) * IW, lit = i => Math.hypot(i % IW - mt % IW, (i / IW | 0) - (mt / IW | 0)) < 4.6 && los(p, mt, i);
  for (let i = 0; i < IW * IH; i++) {
    if (!p.seen[i]) continue;
    const x = (i % IW) * T, y = (i / IW | 0) * T, t = p.tiles[i];
    if (t === 1) A.iwall(g, x, y); else if (i === DOOR) A.exitMat(g, x, y); else A.ifloor(g, p.type, x, y);
  }
  for (let i = splats.length - 1; i >= 0; i--) { const q = splats[i]; if (!q.in) continue; q.life -= dt; if (q.life <= 0) { splats.splice(i, 1); continue; } g.globalAlpha = Math.min(1, q.life / 3) * .7; g.fillStyle = PAL.R; g.beginPath(); g.ellipse(q.x, q.y, q.r * 1.3, q.r * .8, 0, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  const list = [];
  for (let i = 0; i < IW * IH; i++) if (p.seen[i] && p.tiles[i] === 2) list.push([(i / IW | 0) * T + 11, () => A.furn(g, (i * 7 + p.tx) % 3, (i % IW) * T, (i / IW | 0) * T)]);
  for (const c of p.crates) if (p.seen[c.x + c.y * IW]) list.push([c.y * T + 12, () => A.box(g, c.x * T, c.y * T, ((ui.time * 2 + c.x) | 0) % 3 === 0)]);
  if (p.surv && p.seen[p.sv]) list.push([(p.sv / IW | 0) * T + 13, () => A.person(g, (p.sv % IW) * T + 8, (p.sv / IW | 0) * T + 14, 1, 0, PAL.u, { wave: ui.time * 7 })]);
  for (const z of p.zin) if (lit((z.x / T | 0) + (z.y / T | 0) * IW)) list.push([z.y, () => {
    A.zombie(g, z.type, z.x, z.y + 3, z.dir, ui.time * 9 + z.id, !z.awake);
    if (z.hp < z.max) bar(g, z.x - 5, z.y - A.zTall(z.type) - 1, 10, z.hp / z.max, PAL.r);
  }]);
  list.push([me.y, () => {
    A.person(g, me.x, me.y + 3, me.dir, me.path.length ? ui.time * 12 : 0, PCOL[I.by % 4]);
    if (me.goal && !me.path.length && !me.goal.exit) bar(g, me.x - 6, me.y - 17, 12, Math.min(1, me.search / .7), PAL.y);
  }]);
  list.sort((a, b) => a[0] - b[0]);
  for (const e of list) e[1]();
  if (me.path.length) { g.strokeStyle = 'rgba(244,244,244,.75)'; g.lineWidth = 1; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(me.x, me.y); for (const n of me.path) g.lineTo((n % IW) * T + 8, (n / IW | 0) * T + 8); g.stroke(); g.setLineDash([]); }
  sparks(g, dt, true);
  // the torch: full light near whoever is inside, a memory of the rest
  for (let i = 0; i < IW * IH; i++) {
    const x = (i % IW) * T, y = (i / IW | 0) * T;
    if (!p.seen[i]) { g.fillStyle = DARK; g.fillRect(x - .2, y - .2, T + .4, T + .4); continue; }
    const d = Math.hypot(i % IW - mt % IW, (i / IW | 0) - (mt / IW | 0)), a = lit(i) ? Math.max(0, (d - 2) * .11) : .66;
    if (a > 0) { g.fillStyle = `rgba(11,14,24,${a})`; g.fillRect(x - .2, y - .2, T + .4, T + .4); }
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const U = (x, y) => [(x * sc + room.x) / dpr, (y * sc + room.y) / dpr], word = words(g);
  if (p.seen[DOOR]) { const [x, y] = U((DOOR % IW) * T + 8, IH * T + 2); word('EXIT', PAL.g, x, y); }
  if (p.surv && p.seen[p.sv] && (ui.time * 2 | 0) % 2) { const [x, y] = U((p.sv % IW) * T + 8, (p.sv / IW | 0) * T - 6); word('Help!', PAL.o, x, y - 8); }
  for (let i = pops.length - 1; i >= 0; i--) { const q = pops[i]; q.life -= dt; if (q.life <= 0) { pops.splice(i, 1); continue; } q.y -= 10 * dt; const [x, y] = U(q.x, q.y); g.globalAlpha = Math.min(1, q.life * 3); word(q.text, q.color, x, y); }
  g.globalAlpha = 1;
  hurtEdge(g, cam.w / dpr, cam.h / dpr);
}

// ui: { dt, time, build (type being placed or ''), hover ([tx,ty] or null), sel (building), drive, flash, names }
export function draw(g, s, ui) {
  const dt = ui.dt, dpr = cam.dpr;
  shake = Math.max(0, shake - dt); hurtT = Math.max(0, hurtT - dt);
  if (mine(s)) return drawInside(g, s, ui);
  if ((fog.t -= dt) <= 0 || !dt) { fog.t = .15; updateFog(s); }
  place();
  const sc = cam.sc, ox = cam.ox + (shake > 0 ? (Math.random() - .5) * 4 * sc : 0), oy = cam.oy;
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true;
  g.fillStyle = DARK; g.fillRect(0, 0, cam.w, cam.h);
  g.setTransform(sc, 0, 0, sc, ox, oy);
  const vx0 = -ox / sc, vy0 = -oy / sc, vw = cam.w / sc, vh = cam.h / sc, on = (x, y, m = 24) => x > vx0 - m && y > vy0 - m && x < vx0 + vw + m && y < vy0 + vh + m;
  g.drawImage(terrain, 0, 0, W, W);

  for (let i = splats.length - 1; i >= 0; i--) { const p = splats[i]; p.life -= dt; if (p.life <= 0) { splats.splice(i, 1); continue; } if (p.in) continue; g.globalAlpha = Math.min(1, p.life / 4) * .6; g.fillStyle = p.c || PAL.R; g.beginPath(); g.ellipse(p.x, p.y, p.r * 1.3, p.r * .8, 0, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  A.pad(g, GX, GY);
  for (const b of s.blds) if (b.type === 'wire' || b.type === 'mine') A.bld(g, b, ui.time);
  const meA = s.ps[s.me];
  if (meA && meA.st === 'foot' && meA.gx != null && !meA.stick) { g.strokeStyle = 'rgba(244,244,244,.7)'; g.lineWidth = 1; g.setLineDash([2, 3]); seg(g, meA.x, meA.y, meA.gx, meA.gy); g.setLineDash([]); g.beginPath(); g.arc(meA.gx, meA.gy, 3, 0, 7); g.stroke(); }

  // everything that stands up, back to front
  const list = [];
  s.pois.forEach((p, i) => { if (known(p.tx, p.ty)) list.push([p.y + 10, () => { A.place(g, p.type, p.x, p.y, !p.crates.length && !p.surv ? .6 : 1); if (p.surv) A.person(g, p.x + 24, p.y + 10, -1, 0, PAL.u, { wave: ui.time * 7 + i }); }]); });
  for (const b of s.blds) if (b.type !== 'wire' && b.type !== 'mine') list.push([b.y + 8, () => A.bld(g, b, ui.time)]);
  list.push([HQY + 16, () => A.hq(g, HQX, HQY, hurtT > 0)]);
  for (const z of s.zs) {
    if (!on(z.x, z.y, 60) || !sees(z.x, z.y)) continue;
    list.push([z.y, () => {
      const d = ZOM[z.type];
      A.zombie(g, z.type, z.x, z.y + 2, z.dir, s.t * (d.spd > 25 ? 16 : 8) + z.id);
      if (z.hp < z.max) bar(g, z.x - d.r - 1, z.y - A.zTall(z.type) - 2, d.r * 2 + 2, z.hp / z.max, d.boss ? PAL.o : PAL.r);
    }]);
  }
  for (const a of s.ps) {
    if (a.gone || (a.st !== 'foot' && a.st !== 'down')) continue;
    list.push([a.y, () => {
      if (a.id === s.me && a.st === 'foot') { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1; g.beginPath(); g.ellipse(a.x, a.y, 7, 3.2, 0, 0, 7); g.stroke(); }
      A.person(g, a.x, a.y, a.dir, a.moving ? ui.time * 13 + a.id : 0, PCOL[a.id % 4], { down: a.st === 'down' });
      if (a.st === 'foot' && a.fix && s.t - a.fix < .3 && (ui.time * 6 | 0) % 2) { g.fillStyle = PAL.y; disc(g, a.x + a.dir * 6, a.y - 5, 1.2); }
    }]);
  }
  const car = s.car;
  if (car) list.push([car.y + 6, () => {
    if (car.state === 'wreck' && Math.random() < .5) parts.push({ x: car.x, y: car.y, vx: (Math.random() - .5) * 10, vy: -20, life: .8, color: PAL.M, r: 2 });
    A.car(g, car, car.state === 'wreck');
  }]);
  list.sort((a, b) => a[0] - b[0]);
  for (const e of list) e[1]();
  sparks(g, dt);

  // night and fog: a coarse dark sheet with holes cut where there is light
  darkNow += (s.night - darkNow) * Math.min(1, dt * .8);
  fogNow += ((s.wx === 'fog' ? 1 : 0) - fogNow) * Math.min(1, dt * .6);
  rainNow += ((s.wx === 'rain' ? .6 : s.wx === 'storm' ? 1 : 0) - rainNow) * Math.min(1, dt * .6);
  const storm = s.wx === 'storm' ? .08 : 0, da = Math.min(.8, darkNow * .9 + storm), lw = Math.ceil(vw / 2) + 2, lh = Math.ceil(vh / 2) + 2, bx = Math.floor(vx0 / 2) * 2, by = Math.floor(vy0 / 2) * 2;
  if (!lc) { lc = document.createElement('canvas'); lx = lc.getContext('2d'); }
  if (lc.width !== lw || lc.height !== lh) { lc.width = lw; lc.height = lh; }
  lx.globalCompositeOperation = 'source-over'; lx.clearRect(0, 0, lw, lh);
  const L = (x, y) => [(x - bx) / 2, (y - by) / 2], lights = s.blds.filter(b => b.type === 'light');
  const wedge = (x, y, a, arc, r) => { const [px, py] = L(x, y); lx.beginPath(); lx.moveTo(px, py); lx.arc(px, py, r / 2, a - arc, a + arc); lx.closePath(); lx.fill(); };
  if (da > .02 || fogNow > .02) {
    if (da > .02) { lx.fillStyle = `rgba(12,14,38,${da})`; lx.fillRect(0, 0, lw, lh); }
    if (fogNow > .02) { lx.fillStyle = `rgba(160,176,186,${.34 * fogNow})`; lx.fillRect(0, 0, lw, lh); }
    lx.globalCompositeOperation = 'destination-out';
    const k = 1 - .25 * fogNow, glow = (x, y, r) => { const [px, py] = L(x, y); r = r * k / 2; const gr = lx.createRadialGradient(px, py, r * .35, px, py, r); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); lx.fillStyle = gr; lx.beginPath(); lx.arc(px, py, r, 0, 6.3); lx.fill(); };
    glow(HQX, HQY, 86 + Math.sin(ui.time * 7) * 2);
    for (const b of s.blds) if (BUILD[b.type].range && b.type !== 'light') glow(b.x, b.y, b.fire > 0 ? 46 : 34);
    for (const a of s.ps) if (!a.gone && a.st === 'foot') glow(a.x, a.y, 44);
    lx.fillStyle = 'rgba(0,0,0,.85)';
    for (const b of lights) { wedge(b.x, b.y, b.a, BUILD.light.arc[b.lv], BUILD.light.range[b.lv] * k); glow(b.x, b.y, 22); }
    if (car && car.state !== 'wreck') { glow(car.x, car.y, 36); lx.fillStyle = 'rgba(0,0,0,.8)'; wedge(car.x, car.y, car.a, car.up.lights ? .55 : .35, (car.up.lights ? 130 : 60) * k); }
    for (const p of s.pois) if (p.crates.length || p.surv) glow(p.x, p.y, 26);
    for (const p of shots) glow(p.tx, p.ty, 16);
  }
  lx.globalCompositeOperation = 'source-over'; lx.fillStyle = 'rgba(255,236,160,.13)';
  for (const b of lights) wedge(b.x, b.y, b.a, BUILD.light.arc[b.lv], BUILD.light.range[b.lv]);
  g.drawImage(lc, bx, by, lw * 2, lh * 2);
  if (da > .3) for (const z of s.zs) {                        // eyes in the dark
    if (!on(z.x, z.y) || z.lit > 0 || !sees(z.x, z.y)) continue;
    const d = ZOM[z.type], h = A.zTall(z.type);
    g.fillStyle = d.boss ? PAL.o : PAL.y; disc(g, z.x + z.dir * h * .1, z.y - h * (z.type === 'dog' || z.type === 'alpha' ? .65 : .8) + 2, h > 20 ? 1.2 : .7);
  }
  // what the team has not seen is black; what it is not looking at now is dim
  if (!fog.all) g.drawImage(fog.cv, 0, 0, W, W);

  // marks on the ground: where you can build, how far a tower reaches, the truck's route
  if (ui.build) {
    ring(g, HQX, HQY, BUILD_R * T, 'rgba(244,244,244,.75)');
    if (ui.hover) { const [tx, ty] = ui.hover; g.fillStyle = ui.hoverOk ? 'rgba(167,240,112,.45)' : 'rgba(177,62,83,.5)'; rr(g, tx * T, ty * T, T, T, 3); g.fill(); const r = BUILD[ui.build].range; if (r && ui.hoverOk) ring(g, tx * T + 8, ty * T + 8, r[0], PAL.w); }
  }
  const b = ui.sel;
  if (b) { g.strokeStyle = PAL.g; g.lineWidth = 1.4; rr(g, b.tx * T - .5, b.ty * T - .5, T + 1, T + 1, 3.5); g.stroke(); const r = BUILD[b.type].range; if (r) ring(g, b.x, b.y, r[b.lv], PAL.w); }
  for (const o of s.blds) if (o.hp < o.max && o.type !== 'mine') bar(g, o.tx * T + 2, o.ty * T - 3, 12, o.hp / o.max, o.hp / o.max > .5 ? PAL.g : PAL.o);
  for (const a of s.ps) if (!a.gone && a.st === 'foot' && a.hp < a.max) bar(g, a.x - 6, a.y - 19, 12, a.hp / a.max, a.hp / a.max > .4 ? PAL.g : PAL.o);
  if (car && car.state === 'out') {
    let px = car.x, py = car.y;
    g.strokeStyle = 'rgba(244,244,244,.8)'; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(px, py); for (const w of car.wp) if (!w.stick) g.lineTo(w.x, w.y); g.stroke(); g.setLineDash([]);
    for (const w of car.wp) if (!w.home && w.poi < 0 && !w.stick) { g.fillStyle = INK; disc(g, w.x, w.y, 2.6); g.fillStyle = PAL.y; disc(g, w.x, w.y, 1.6); }
    bar(g, car.x - 8, car.y - 14, 16, car.hp / car.max, PAL.g);
    bar(g, car.x - 8, car.y - 11, 16, car.fuel / car.tank, PAL.o);
  }

  // from here on, things of a fixed size on the screen
  const U = (wx, wy) => [(wx * sc + ox) / dpr, (wy * sc + oy) / dpr], uw = cam.w / dpr, uh = cam.h / dpr, blink = (ui.time * 2 | 0) % 2;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const word = words(g), names = ui.names || [];
  s.pois.forEach((p, i) => {
    if (!known(p.tx, p.ty) || !on(p.x, p.y, 60)) return;
    const [x, y] = U(p.x, p.y), d = POI[p.type], n = p.crates.length, here = car && car.at === i, up = 20 * sc / dpr, dn = 14 * sc / dpr;
    word(d.name, n || p.surv ? PAL.w : PAL.l, x, y + dn + 2);
    if (!n && !p.surv) return;
    const yy = y - up - 16 + Math.sin(ui.time * 4 + i) * 2;
    badge(g, x, yy, d.icon, here ? PAL.y : PAL.w);
    if (n) word('×' + n, PAL.y, x + 22, yy - 6);
    if (p.surv && blink) word('SOS', PAL.o, x - 26, yy - 6);
    if (here && blink) word('Go in!', PAL.y, x, yy - 26);
  });
  for (const a of s.ps) {
    if (a.gone) continue;
    const name = names[a.id];
    if (a.st === 'down') { const [x, y] = U(a.x, a.y); word(a.id === s.me ? `Down · ${Math.ceil(a.t)}` : `${name || 'Down'} · ${Math.ceil(a.t)}`, PAL.o, x, y - 30 * sc / dpr / 2 - 6); }
    else if (name && a.id !== s.me && sees(a.x, a.y) && (a.st === 'foot' || (a.st === 'car' && car))) { const [x, y] = U(a.x, a.y); word(name, PCOL[a.id % 4], x, y - (a.st === 'car' ? 22 : 21) * sc / dpr - 12); }
  }
  if (car && car.state !== 'home' && car.cargo.length) { const [x, y] = U(car.x, car.y); word(car.cargo.length + '/' + car.cap, car.cargo.length >= car.cap ? PAL.o : PAL.w, x, y - 15 * sc / dpr - 13); }
  for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; } p.y -= 14 * dt; const [x, y] = U(p.x, p.y); g.globalAlpha = Math.min(1, p.life * 3); word(p.text, p.color, x, y); }
  g.globalAlpha = 1;

  // badges at the edge of the screen for what matters off it
  const top = ui.top + 16, bot = uh - ui.bottom - 16;
  const edge = (wx, wy, icon, col) => {
    const [x, y] = U(wx, wy);
    if (x > 12 && x < uw - 12 && y > top && y < bot) return;
    badge(g, Math.max(15, Math.min(uw - 15, x)), Math.max(top, Math.min(bot, y)), icon, col);
  };
  if (s.phase === 'wave' && s.t - s.roundT < 9 && blink) for (const e of s.edges) edge(HQX + EDGES[e][1] * 17 * T, HQY + EDGES[e][2] * 17 * T, 'skull', '#e8788a');
  for (const z of s.zs) if (ZOM[z.type].boss) edge(z.x, z.y, 'skull', PAL.o);
  if (ui.drive) s.pois.forEach(p => { if ((p.crates.length || p.surv) && known(p.tx, p.ty)) edge(p.x, p.y, POI[p.type].icon, PAL.w); });
  if (car && car.state === 'out' && !ui.drive) edge(car.x, car.y, 'truck', PAL.y);
  if (meA && meA.st !== 'car' && !ui.nome) edge(HQX, HQY, 'heart', PAL.g);

  // weather on top of it all
  if (rainNow > .02) {
    g.strokeStyle = `rgba(170,196,214,${.5 * Math.min(1, rainNow + .3)})`; g.lineWidth = 1; g.beginPath();
    const n = Math.round(90 * rainNow * (uw * uh) / 250000) + 10, slant = s.wx === 'storm' ? 1.2 : .5;
    for (let i = 0; i < n; i++) { const sp = 420 + hash(i, 3) * 260, y = (hash(i, 1) * uh + ui.time * sp) % uh, x = ((hash(i, 2) * uw - ui.time * sp * slant) % uw + uw) % uw; g.moveTo(x, y); g.lineTo(x - 7 * slant, y + 9); }
    g.stroke();
  }
  if (fogNow > .02) { for (let i = 0; i < 6; i++) { const w = uw * (.5 + hash(i, 8) * .6), x = ((hash(i, 9) * uw * 2 + ui.time * (8 + i * 4)) % (uw + w)) - w, y = hash(i, 10) * uh, h = 40 + hash(i, 11) * 80; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(200,212,220,0)'); gr.addColorStop(.5, `rgba(200,212,220,${.1 * fogNow})`); gr.addColorStop(1, 'rgba(200,212,220,0)'); g.fillStyle = gr; g.fillRect(x, y, w, h); } }
  if (ui.flash > 0) { g.fillStyle = `rgba(244,244,244,${Math.min(.6, ui.flash * 4)})`; g.fillRect(0, 0, uw + 1, uh + 1); }
  hurtEdge(g, uw, uh);
}
