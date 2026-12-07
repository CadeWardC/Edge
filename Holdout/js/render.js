// Drawing. The world is drawn as smooth shapes at any zoom; markers and words are drawn at their own fixed size
// so they read when zoomed out. What nobody on the team has seen yet is black, and what nobody is looking at now
// is dimmed and shows no zombies.
import { T, N, W, HQX, HQY, GX, GY, BUILD_R, BUILD, ZOM, POI, THROW, THROW_R, COIN, RADIO, PLAYER, REGION, CREW } from './data.js';
import { EDGES, IW, IH, DOOR, within, region } from './sim.js';
import * as A from './sprites.js';
import { S, PAL, INK, PCOL, rr } from './sprites.js';

export const cam = { x: HQX, y: HQY, sc: 4, def: 4, min: 1, max: 8, w: 0, h: 0, dpr: 1, ox: 0, oy: 0, top: 0, bot: 0 };
let terrain = null, lc = null, lx = null, darkNow = 0, fogNow = 0, rainNow = 0, shake = 0, amp = 0, hurtT = 0;
const parts = [], splats = [], shots = [], pops = [], bodies = [], rings = [];
// Shake the view: `n` is how hard, in world pixels.
export function kick(n, secs = .2) { amp = Math.max(shake > 0 ? amp : 0, n); shake = Math.max(shake, secs); }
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
  for (const a of s.ps) if (!a.gone && a.st === 'down') look(a.x, a.y, 3.5);
  for (const o of s.fld) if (o.k === 'flare') look(o.x, o.y, THROW.flare.rad / T + .5);
  const d = fog.img.data;
  for (let i = 0; i < N * N; i++) d[i * 4 + 3] = !exp[i] ? 255 : vis[i] ? 0 : 120;
  fog.g.putImageData(fog.img, 0, 0);
}

// A tree that has come down is painted out of the ground: grass where it stood, a stump, and its neighbours put back.
let tg = null; const felled = new Set();
function fell(s) {
  for (const i of s.cut) {
    if (felled.has(i)) continue; felled.add(i);
    const g = tg, m = s.map, tx = i % N, ty = i / N | 0, at = (ax, ay) => [ax * T + 8 + (hash(ax, ay + 77) - .5) * 5, ay * T + 8 + (hash(ax + 77, ay) - .5) * 3], [x, y] = at(tx, ty), r = region(s, x, y);
    for (const c of ['#4c8a55', r >= 0 ? REGION[r].tint : '', 'rgba(30,84,62,.3)']) { if (!c) continue; g.fillStyle = c; disc(g, x, y - 3, 8.4); g.beginPath(); g.ellipse(x + 1, y + 6, 8, 3.6, 0, 0, 7); g.fill(); }
    g.fillStyle = '#241f2e'; rr(g, x - 2.4, y + 1.4, 4.8, 3.6, 1.2); g.fill(); g.fillStyle = '#b98a5a'; rr(g, x - 1.7, y + 1.9, 3.4, 2.2, 1); g.fill();
    for (let ay = Math.max(0, ty - 2); ay <= Math.min(N - 1, ty + 2); ay++) for (let ax = Math.max(0, tx - 2); ax <= Math.min(N - 1, tx + 2); ax++) if (m[ax + ay * N] === 3) A.tree(g, ...at(ax, ay), hash(ax, ay) < .5);
  }
}

// The ground is painted once per map: soft patches of grass, the worn dirt of the camp, roads, and the trees.
export function setWorld(s, all) {
  A.initSprites();
  let Q = 2;
  terrain = document.createElement('canvas'); if (W * Q > 4096) Q = 4096 / W;      // phones refuse a canvas much bigger than this
  terrain.width = terrain.height = W * Q;
  const g = terrain.getContext('2d'), m = s.map, sd = s.seed | 0;
  g.scale(Q, Q); tg = g; felled.clear();
  g.fillStyle = '#4c8a55'; g.fillRect(0, 0, W, W);
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) { const r = region(s, tx * T + 8, ty * T + 8); if (r >= 0) { g.fillStyle = REGION[r].tint; g.fillRect(tx * T, ty * T, T, T); } }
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
  parts.length = splats.length = shots.length = pops.length = bodies.length = rings.length = 0;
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
const LOOT_COL = { scrap: PAL.l, food: PAL.o, ammo: PAL.y, band: PAL.r, surv: PAL.c, part: PAL.c, w: PAL.g, thr: PAL.o, gear: PAL.y, fuel: PAL.o };
const LOOT_TXT = { scrap: 'scrap', food: 'food', ammo: 'ammo', surv: 'survivor', part: 'RADIO PART', gear: 'GEARS', fuel: 'fuel' };
const SHOT = { sniper: [.12, '#ffffff', 1], crossbow: [.16, '#dfe5ea', 1.2], rifle: [.06, '#fff3c4', 1.2], pistol: [.07, '#ffe9a8', 1] };

// What happened in the simulation, turned into sparks, smoke and floating words.
export function fx(s, e) {
  if (e.k === 'hqhit') { kick(1.6, .12); hurtT = .25; return; }
  if (e.k === 'radio') { burst(HQX - 9, HQY - 30, PAL.c, 30, 80, .9); pop(HQX, HQY - 50, 'On the air!', PAL.c); return; }
  if (e.k === 'enter' || e.k === 'out' || e.k === 'ko') { if ((e.by || 0) !== s.me) return; parts.length = shots.length = pops.length = 0; return; }   // another place, another set of sparks
  if (e.k === 'ihit') { burst(e.x, e.y - 5, PAL.r, 5, 40); hurtT = .2; return; }
  if (e.k === 'growl') { pop(e.x, e.y - 14, '!', PAL.o); return; }
  if (!e.in && e.x != null && !sees(e.x, e.y) && !(e.tx != null && sees(e.tx, e.ty))) return;      // nothing shows through the fog
  switch (e.k) {
    case 'shot': { const [life, color, wide] = SHOT[e.w] || SHOT.pistol; shots.push({ x: e.x, y: e.y, tx: e.tx, ty: e.ty, life, color, wide }); if (e.by != null) parts.push({ x: e.x + (e.tx > e.x ? 6 : -6), y: e.y, vx: 0, vy: 0, life: .05, color: '#fff3c4', r: e.w === 'rifle' ? 2.6 : 1.8 }); break; }
    case 'swing': rings.push({ x: e.x, y: e.y, a: Math.atan2(e.ty - e.y, e.tx - e.x), arc: 1.1, r: 24, life: .14, max: .14, color: '#f4f4f4' }); burst(e.tx, e.ty, PAL.w, 3, 50, .2); break;
    case 'blast': { const a = Math.atan2(e.ty - e.y, e.tx - e.x); rings.push({ x: e.x, y: e.y, a, arc: .6, r: 54, life: .1, max: .1, color: '#fff3c4', fill: true }); for (let i = 0; i < 7; i++) { const d = a + (Math.random() - .5) * 1.2, v = 180 + Math.random() * 120; parts.push({ x: e.x, y: e.y, vx: Math.cos(d) * v, vy: Math.sin(d) * v, life: .16, color: '#ffe9a8', r: 1 }); } if (e.by === s.me) kick(1.6, .1); break; }
    case 'coin': pop(e.x, e.y - 8, '+' + e.v + ' scrap', PAL.l); burst(e.x, e.y, PAL.l, 4, 34, .3); break;
    case 'throw': burst(e.x, e.y - 8, PAL.w, 3, 30, .2); break;
    case 'land':
      if (e.w === 'molotov') { burst(e.x, e.y, PAL.o, 26, 90); burst(e.x, e.y, PAL.y, 12, 50); splats.push({ x: e.x, y: e.y, r: 12, life: 16, c: 'rgba(26,28,44,.45)' }); kick(1.2, .12); }
      else if (e.w === 'decoy') { burst(e.x, e.y, PAL.y, 8, 40, .3); pop(e.x, e.y - 12, 'Beep! Beep!', PAL.y); }
      else { burst(e.x, e.y, '#fff3c4', 24, 110, .5); rings.push({ x: e.x, y: e.y, r: THROW.flare.rad, life: .5, max: .5, color: '#fff3c4', grow: true }); }
      break;
    case 'ping': rings.push({ x: e.x, y: e.y, r: 36, life: 1.4, max: 1.4, color: PCOL[e.by % 4], grow: true, ping: true }); pop(e.x, e.y - 22, 'Here!', PCOL[e.by % 4]); break;
    case 'rage': burst(e.x, e.y - 8, PAL.o, 26, 100, .6); rings.push({ x: e.x, y: e.y, r: 30, life: .4, max: .4, color: PAL.o, grow: true }); pop(e.x, e.y - 26, 'RAGE!', PAL.o); if (e.by === s.me) kick(2, .2); break;
    case 'alarm': hurtT = .2; break;
    case 'flame': for (let i = 0; i < 3; i++) { const t = Math.random(); parts.push({ x: e.x + (e.tx - e.x) * t, y: e.y + (e.ty - e.y) * t, vx: (Math.random() - .5) * 20, vy: -10 - Math.random() * 20, life: .25 + Math.random() * .2, color: Math.random() < .5 ? PAL.o : PAL.y, r: 1.8 }); } break;
    case 'die': {
      burst(e.x, e.y - 4, PAL.r, e.boss ? 40 : 6, e.boss ? 90 : 40); splats.push({ x: e.x, y: e.y, r: e.boss ? 7 : 2.4 + Math.random() * 1.6, life: e.in ? 6 : 14, in: !!e.in }); if (splats.length > 90) splats.shift();
      if (e.in) pop(e.x, e.y - 10, '+' + e.c + ' scrap', PAL.l);
      // the body is thrown back from whoever did it, and tumbles
      const k = e.by != null && s.ps[e.by] && !e.in ? s.ps[e.by] : null, a = k ? Math.atan2(e.y - k.y, e.x - k.x) : Math.random() * 6.283, v = e.boss ? 20 : 70;
      bodies.push({ type: e.type, x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: 0, sp: (Math.random() < .5 ? -1 : 1) * (e.boss ? 2 : 9), life: e.boss ? .9 : .4, max: e.boss ? .9 : .4, in: !!e.in });
      if (bodies.length > 40) bodies.shift();
      if (e.boss) kick(4, .5);
      break;
    }
    case 'boom': burst(e.x, e.y, PAL.o, 22, 110); burst(e.x, e.y, PAL.y, 12, 60); burst(e.x, e.y, PAL.M, 10, 40, 1); splats.push({ x: e.x, y: e.y, r: 8, life: 20, c: 'rgba(26,28,44,.5)' }); kick(3, .25); break;
    case 'bhit': burst(e.x, e.y, PAL.d, 2, 30, .3); break;
    case 'broke': burst(e.x, e.y, PAL.D, 12, 60); burst(e.x, e.y, PAL.l, 6, 40); break;
    case 'built': burst(e.x, e.y, PAL.w, 8, 45, .3); break;
    case 'up': burst(e.x, e.y, PAL.y, 14, 55, .5); pop(e.x, e.y - 12, 'Up!', PAL.y); break;
    case 'sold': burst(e.x, e.y, PAL.y, 8, 45, .3); break;
    case 'ram': burst(e.x, e.y - 3, PAL.r, 5, 60); break;
    case 'chop': burst(e.x, e.y - 2, '#b98a5a', 6, 55, .4); kick(.6, .06); break;
    case 'fell': burst(e.x, e.y - 6, '#38b764', 18, 70, .6); burst(e.x, e.y - 2, '#b98a5a', 8, 50); break;
    case 'carhit': burst(e.x, e.y, PAL.l, 2, 30, .3); break;
    case 'phit': burst(e.x, e.y - 6, PAL.r, 4, 40, .3); if (e.by === s.me) { hurtT = .2; kick(1.4, .1); } break;
    case 'pdown': burst(e.x, e.y - 6, PAL.r, 14, 60); break;
    case 'pup': burst(e.x, e.y - 6, PAL.g, 12, 50); if (e.friend != null) pop(e.x, e.y - 24, 'Up you get!', PAL.g); break;
    case 'scream': pop(e.x, e.y - 26, 'SCREEECH!', '#ef5d5d'); burst(e.x, e.y - 6, '#f4f4f4', 14, 90); kick(2, .2); break;
    case 'burst': burst(e.x, e.y, '#a7f070', 26, 100); burst(e.x, e.y, '#38b764', 14, 50, 1); splats.push({ x: e.x, y: e.y, r: 11, life: 20, c: 'rgba(56,183,100,.45)' }); kick(2, .2); break;
    case 'spot': pop(e.x, e.y - 20, '!', '#ef5d5d'); break;
    case 'heard': pop(e.x, e.y - 20, '?', '#ffcd75'); break;
    case 'sneak': pop(e.x, e.y - 24, 'SNEAK ATTACK', '#73eff7'); break;
    case 'bleed': burst(e.x, e.y - 6, PAL.r, 8, 50, .5); break;
    case 'find': pop(e.x, e.y - 10, '+' + e.n + ' ' + (e.kind === 'band' ? 'bandage' : e.kind), LOOT_COL[e.kind]); break;
    case 'loot': pop(e.x, e.y - 14, '+' + (e.name || LOOT_TXT[e.kind]), LOOT_COL[e.kind]); burst(e.x, e.y, LOOT_COL[e.kind], 6, 40, .4); break;
    case 'wreck': burst(e.x, e.y, PAL.o, 26, 100); burst(e.x, e.y, PAL.M, 16, 40, 1.2); kick(3.5, .3); break;
    case 'nest': burst(e.x, e.y - 6, PAL.r, 40, 110, .8); burst(e.x, e.y - 6, PAL.y, 16, 70, .6); splats.push({ x: e.x, y: e.y, r: 12, life: 30 }); pop(e.x, e.y - 24, '+' + e.n + ' GEARS', PAL.y); kick(3, .3); break;
    case 'gotdrop': burst(e.x, e.y - 4, PAL.y, 20, 70, .5); pop(e.x, e.y - 16, 'SUPPLIES!', PAL.y); break;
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
  for (let i = shots.length - 1; i >= 0; i--) { const p = shots[i]; p.life -= dt; if (p.life <= 0) { shots.splice(i, 1); continue; } g.strokeStyle = p.color; g.lineWidth = p.wide || 1; g.globalAlpha = .9; seg(g, p.x, p.y, p.tx, p.ty); g.fillStyle = '#fff'; disc(g, p.tx, p.ty, 1.4); }
  g.globalAlpha = 1;
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .92; p.vy *= .92; g.globalAlpha = Math.min(1, p.life * 4); g.fillStyle = p.color; disc(g, p.x, p.y, (p.r || 1.1) * (inside ? .8 : 1)); }
  g.globalAlpha = 1;
  for (let i = rings.length - 1; i >= 0; i--) {         // swings, blasts and rings that spread
    const p = rings[i]; p.life -= dt; if (p.life <= 0) { rings.splice(i, 1); continue; }
    const k = p.life / p.max, r = p.grow ? p.r * (1 - k * .8) : p.r;
    g.globalAlpha = Math.min(1, k * 1.6) * (p.fill ? .35 : .9); g.strokeStyle = g.fillStyle = p.color; g.lineWidth = p.ping ? 1.6 : 2;
    g.beginPath();
    if (p.arc) { if (p.fill) g.moveTo(p.x, p.y); g.arc(p.x, p.y, r, p.a - p.arc, p.a + p.arc); if (p.fill) { g.closePath(); g.fill(); } else g.stroke(); }
    else { g.arc(p.x, p.y, r, 0, 7); g.stroke(); }
  }
  g.globalAlpha = 1;
}
function tumble(g, dt, inside) {
  for (let i = bodies.length - 1; i >= 0; i--) {
    const p = bodies[i]; p.life -= dt; if (p.life <= 0) { bodies.splice(i, 1); continue; }
    if (p.in !== !!inside) continue;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .9; p.vy *= .9; p.rot += p.sp * dt;
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, p.life / p.max * 1.5); A.zombie(g, p.type, 0, 3, 1, 0, true); g.restore();
  }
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
// A place with its roof off: the floor and walls of its rooms, where they stand in the world.
function rooms(g, p) {
  const x0 = p.ox * T, y0 = p.oy * T;
  for (let i = 0; i < IW * IH; i++) {
    const x = x0 + (i % IW) * T, y = y0 + (i / IW | 0) * T, t = p.tiles[i];
    if (t === 1) A.iwall(g, x, y); else if (i === DOOR) A.exitMat(g, x, y); else A.ifloor(g, p.type, x, y);
  }
}
// And the roof over it, which fades away for whoever is standing underneath.
function roof(g, p, a) {
  const d = POI[p.type], x = p.ox * T, y = p.oy * T, w = IW * T, h = (IH - 1) * T, cx = x + w / 2, cy = y + h / 2;
  g.globalAlpha = a;
  g.fillStyle = INK; rr(g, x - 2.5, y - 5, w + 5, h + 5.5, 6); g.fill();
  g.fillStyle = d.roof; rr(g, x - 1, y - 3.5, w + 2, h + 2.5, 5); g.fill();
  g.fillStyle = 'rgba(255,255,255,.16)'; rr(g, x + 3, y, w - 6, 5, 2.5); g.fill();
  g.fillStyle = 'rgba(0,0,0,.14)'; for (let k = 1; k < 5; k++) g.fillRect(x + 1, y - 3.5 + k * (h + 2.5) / 5, w - 2, 1.2);
  g.fillStyle = INK; rr(g, cx - 13, cy - 13, 26, 26, 7); g.fill(); g.fillStyle = PAL.w; rr(g, cx - 11.5, cy - 11.5, 23, 23, 5.5); g.fill();
  g.drawImage(S.icon[d.icon], cx - 9, cy - 9, 18, 18);
  g.globalAlpha = 1;
}

// ui: { dt, time, build (type being placed or ''), hover ([tx,ty] or null), sel (building), drive, flash, names }
export function draw(g, s, ui) {
  const dt = ui.dt, dpr = cam.dpr;
  shake = Math.max(0, shake - (dt || .016)); hurtT = Math.max(0, hurtT - dt);
  if ((fog.t -= dt) <= 0 || !dt) { fog.t = .15; updateFog(s); }
  place();
  const sc = cam.sc, ox = cam.ox + (shake > 0 ? (Math.random() - .5) * 2 * amp * sc : 0), oy = cam.oy + (shake > 0 ? (Math.random() - .5) * 2 * amp * sc : 0);
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true;
  g.fillStyle = DARK; g.fillRect(0, 0, cam.w, cam.h);
  g.setTransform(sc, 0, 0, sc, ox, oy);
  const vx0 = -ox / sc, vy0 = -oy / sc, vw = cam.w / sc, vh = cam.h / sc, on = (x, y, m = 24) => x > vx0 - m && y > vy0 - m && x < vx0 + vw + m && y < vy0 + vh + m;
  if (s.cut && s.cut.length !== felled.size) fell(s);
  g.drawImage(terrain, 0, 0, W, W);

  for (let i = splats.length - 1; i >= 0; i--) { const p = splats[i]; p.life -= dt; if (p.life <= 0) { splats.splice(i, 1); continue; } if (p.in) continue; g.globalAlpha = Math.min(1, p.life / 4) * .6; g.fillStyle = p.c || PAL.R; g.beginPath(); g.ellipse(p.x, p.y, p.r * 1.3, p.r * .8, 0, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  const meIn = s.ps[s.me] ? within(s, s.ps[s.me].x, s.ps[s.me].y) : -1;
  s.pois.forEach((p, i) => { p.ra = Math.max(0, Math.min(1, (p.ra ?? 1) + (i === meIn ? -1 : 1) * (dt || 0) * 4)); if (on(p.x, p.y - IH * T / 2, IH * T)) rooms(g, p); });
  { const gb = s.blds.find(b => b.type === 'garage' && !b.site); if (gb) A.pad(g, gb.x, gb.y + 16); else if (s.car) A.pad(g, GX, GY); }      // where the truck parks
  const bld = b => { if (b.site) { g.globalAlpha = .4; A.bld(g, b, ui.time); g.globalAlpha = 1; } else A.bld(g, b, ui.time); };      // what is still going up is a ghost of itself
  for (const b of s.blds) if (b.type === 'wire' || b.type === 'mine') bld(b);
  const meA = s.ps[s.me];
  for (const o of s.fld) {                               // what has been thrown and is at work on the ground
    if (o.k === 'fly' || !sees(o.x, o.y)) continue;
    if (o.k === 'molotov') {
      const r = THROW.molotov.rad, k = Math.min(1, o.t / 1.2);
      g.globalAlpha = .5 * k; g.fillStyle = PAL.o; disc(g, o.x, o.y, r); g.globalAlpha = .55 * k; g.fillStyle = PAL.y; disc(g, o.x, o.y, r * (.55 + Math.sin(ui.time * 13 + o.x) * .08)); g.globalAlpha = 1;
      if (dt && Math.random() < .7) { const a = Math.random() * 6.283, d = Math.random() * r; parts.push({ x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d * .8, vx: 0, vy: -24 - Math.random() * 20, life: .3 + Math.random() * .3, color: Math.random() < .5 ? PAL.o : PAL.y, r: 1.6 }); }
    } else if (o.k === 'decoy') {
      for (let i = 0; i < 2; i++) { const k = (ui.time * 1.4 + i * .5) % 1; g.globalAlpha = (1 - k) * .7; g.strokeStyle = PAL.y; g.lineWidth = 1.2; g.beginPath(); g.arc(o.x, o.y, 4 + k * 26, 0, 7); g.stroke(); }
      g.globalAlpha = 1; g.drawImage(S.icon.decoy, o.x - 5, o.y - 6, 10, 10);
    } else { g.fillStyle = '#fff3c4'; disc(g, o.x, o.y, 2 + Math.sin(ui.time * 30) * .6); g.fillStyle = PAL.r; disc(g, o.x, o.y, 1); if (dt && Math.random() < .5) parts.push({ x: o.x, y: o.y, vx: (Math.random() - .5) * 26, vy: -30 - Math.random() * 30, life: .4, color: Math.random() < .5 ? '#fff3c4' : PAL.r, r: 1 }); }
  }
  for (const o of s.finds) {                             // small things lying about
    if (!sees(o.x, o.y)) continue;
    if (o.k === 'drop') {                                // a supply drop: a crate under its parachute, red smoke going up
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(o.x, o.y + 4, 8, 2.6, 0, 0, 7); g.fill();
      g.drawImage(S.icon.drop, o.x - 10, o.y - 15, 20, 20);
      if (dt && Math.random() < .5) parts.push({ x: o.x + (Math.random() - .5) * 4, y: o.y - 4, vx: 6 + (Math.random() - .5) * 8, vy: -26 - Math.random() * 16, life: 1.4, color: Math.random() < .6 ? '#ef5d5d' : PAL.o, r: 2 });
      continue;
    }
    g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(o.x, o.y + 3, 3.4, 1.3, 0, 0, 7); g.fill();
    g.drawImage(S.icon[o.k], o.x - 4.5, o.y - 5.5 - Math.abs(Math.sin(ui.time * 2.4 + o.id)) * .8, 9, 9);
    if (((ui.time * 1.5 + o.id * .37) % 3) < .25) { g.fillStyle = '#fff'; disc(g, o.x + 3, o.y - 5, .9); }
  }
  for (const o of s.coins) {                             // scrap on the ground: it blinks before it goes
    if (!sees(o.x, o.y) || (o.t < 3 && (ui.time * 8 | 0) % 2)) continue;
    const by = Math.abs(Math.sin(ui.time * 5 + o.id)) * 1.6;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(o.x, o.y + 1.6, 2.4, 1, 0, 0, 7); g.fill();
    if (o.v < 0) {                                       // a bag somebody dropped
      g.fillStyle = INK; rr(g, o.x - 4.2, o.y - 7.2 - by * .4, 8.4, 8.4, 2.4); g.fill(); g.fillStyle = '#c28a52'; rr(g, o.x - 3.2, o.y - 6.2 - by * .4, 6.4, 6.4, 1.8); g.fill(); g.fillStyle = '#8a5a34'; g.fillRect(o.x - 3.2, o.y - 4 - by * .4, 6.4, 1.2);
      continue;
    }
    g.fillStyle = INK; disc(g, o.x, o.y - 1 - by, 2.7); g.fillStyle = '#94b0c2'; disc(g, o.x, o.y - 1 - by, 2); g.fillStyle = INK; disc(g, o.x, o.y - 1 - by, .8);
  }
  if (meA && meA.st === 'foot' && meA.gx != null && !meA.stick) { g.strokeStyle = 'rgba(244,244,244,.7)'; g.lineWidth = 1; g.setLineDash([2, 3]); seg(g, meA.x, meA.y, meA.gx, meA.gy); g.setLineDash([]); g.beginPath(); g.arc(meA.gx, meA.gy, 3, 0, 7); g.stroke(); }

  // everything that stands up, back to front
  const list = [];
  s.pois.forEach((p, i) => {                             // what is in the rooms shows once the roof is off
    if (!on(p.x, p.y - IH * T / 2, IH * T) || p.ra > .95) return;
    const x0 = p.ox * T, y0 = p.oy * T;
    for (let k = 0; k < IW * IH; k++) if (p.tiles[k] === 2) list.push([y0 + (k / IW | 0) * T + 11, () => A.furn(g, p.type, k, x0 + (k % IW) * T, y0 + (k / IW | 0) * T)]);
    for (const c of p.crates) list.push([y0 + c.y * T + 12, () => A.box(g, x0 + c.x * T, y0 + c.y * T, ((ui.time * 2 + c.x) | 0) % 3 === 0, c.k)]);
    if (p.surv) list.push([y0 + (p.sv / IW | 0) * T + 13, () => A.person(g, x0 + (p.sv % IW) * T + 8, y0 + (p.sv / IW | 0) * T + 14, 1, 0, PAL.u, { wave: ui.time * 7 })]);
    for (const z of p.zin) if (z.hp > 0) list.push([z.y, () => { A.zombie(g, z.type, z.x, z.y + 3, z.dir, ui.time * 9 + z.id, !z.awake); if (z.hp < z.max) bar(g, z.x - 5, z.y - A.zTall(z.type) - 1, 10, z.hp / z.max, PAL.r); }]);
  });
  for (const f of s.fol) if (!f.ride && sees(f.x, f.y)) list.push([f.y, () => A.person(g, f.x, f.y + 3, f.dir || 1, f.moving ? ui.time * 9 : 0, PAL.u, f.to < 0 ? { wave: ui.time * 7 } : {})]);
  for (const b of s.blds) if (b.type !== 'wire' && b.type !== 'mine') list.push([b.y + 8, () => bld(b)]);
  list.push([HQY + 16, () => A.hq(g, HQX, HQY, hurtT > 0, s.radio, ui.time)]);
  if (s.hq.hp < s.hq.max) list.push([HQY + 17, () => bar(g, HQX - 12, HQY - 30, 24, s.hq.hp / s.hq.max, s.hq.hp < s.hq.max * .35 ? '#ff6b6b' : '#8ce99a')]);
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
      if (a.id === s.me && a.st === 'foot') { g.strokeStyle = a.seen > s.t ? 'rgba(239,93,93,.95)' : a.quiet && a.moving ? 'rgba(115,239,247,.55)' : 'rgba(255,255,255,.85)';      // red: they are after you; pale blue: creeping
        g.lineWidth = 1; g.beginPath(); g.ellipse(a.x, a.y, 7, 3.2, 0, 0, 7); g.stroke(); }
      if (a.fury > 0 && a.st === 'foot') { const k = .5 + Math.sin(ui.time * 18) * .2; g.fillStyle = `rgba(239,125,87,${k * .5})`; g.beginPath(); g.ellipse(a.x, a.y, 10, 4.6, 0, 0, 7); g.fill(); if (dt && Math.random() < .6) parts.push({ x: a.x + (Math.random() - .5) * 8, y: a.y - 4, vx: 0, vy: -30, life: .3, color: PAL.o, r: 1.2 }); }
      A.person(g, a.x, a.y, a.dir, a.moving ? ui.time * 13 + a.id : 0, PCOL[a.id % 4], { down: a.st === 'down', w: a.w, carry: a.bag && a.bag.includes('part') });
      if (a.bleed && a.st === 'foot') {                  // an open wound: a red patch on them, drops falling, and a trail behind
        g.fillStyle = PAL.r; disc(g, a.x + a.dir * 1.4, a.y - 5.6, 1.5); disc(g, a.x + a.dir * .4, a.y - 3.6, .9);
        if (dt && Math.random() < dt * 9) parts.push({ x: a.x + a.dir * 1.4 + (Math.random() - .5) * 3, y: a.y - 5, vx: (Math.random() - .5) * 12, vy: 22, life: .4, color: PAL.r, r: 1 });
        if (dt && Math.random() < dt * (a.moving ? 5 : 1.2)) { splats.push({ x: a.x + (Math.random() - .5) * 4, y: a.y + 1 + (Math.random() - .5) * 2, r: .9 + Math.random() * 1.1, life: 9, in: a.inp >= 0 }); if (splats.length > 160) splats.shift(); }
      }
      if (a.bag && a.bag.length && a.st === 'foot') { g.fillStyle = '#c28a52'; g.strokeStyle = '#241f2e'; g.lineWidth = .8; g.beginPath(); g.arc(a.x - a.dir * 3.6, a.y - 6.5, 2.2 + a.bag.length * .25, 0, 6.3); g.fill(); g.stroke(); }      // the bag on their back
      if (a.st === 'foot' && a.search > 0) bar(g, a.x - 6, a.y - 19, 12, Math.min(1, a.search / .7), PAL.y);      // going through a crate
      if (a.st === 'foot' && a.fix && s.t - a.fix < .3 && (ui.time * 6 | 0) % 2) { g.fillStyle = PAL.y; disc(g, a.x + a.dir * 6, a.y - 5, 1.2); }
    }]);
  }
  for (const m of s.crew || []) {                        // the people of the camp who are out of the bunker
    if ((m.job === 'watch' || m.job === 'scout') && m.st === 'ok') continue;
    list.push([m.y, () => {
      A.person(g, m.x, m.y, m.dir, m.moving ? ui.time * 12 + m.id : 0, m.job === 'cook' ? PAL.w : '#ef7d57', { down: m.st === 'down', bare: true, hair: ['#6e4428', '#241f2e', '#c9a25a', '#8a8f9c'][m.n % 4] });      // an orange vest for a builder, a white apron for a cook; no gun in their hands
      if (m.st === 'down') { bar(g, m.x - 7, m.y - 12, 14, m.t / CREW.down, PAL.r); return; }
      if (m.job === 'cook') { g.fillStyle = PAL.r; g.fillRect(m.x - .6, m.y - 8.2, 1.2, 3.2); g.fillRect(m.x - 1.6, m.y - 7.2, 3.2, 1.2); }      // a red cross on the apron
      if (s.t - m.fix < .3 && (ui.time * 6 | 0) % 2) { g.fillStyle = PAL.y; disc(g, m.x + m.dir * 6, m.y - 5, 1.2); }
      if (m.hp < CREW.hp - 1) bar(g, m.x - 6, m.y - 17, 12, m.hp / CREW.hp, PAL.g);
    }]);
  }
  const car = s.car;
  if (car) list.push([car.y + 6, () => {
    if (car.state === 'wreck' && Math.random() < .5) parts.push({ x: car.x, y: car.y, vx: (Math.random() - .5) * 10, vy: -20, life: .8, color: PAL.M, r: 2 });
    A.car(g, car, car.state === 'wreck');
  }]);
  list.sort((a, b) => a[0] - b[0]);
  for (const e of list) e[1]();
  for (const p of s.pois) if (p.ra > 0 && on(p.x, p.y - IH * T / 2, IH * T)) roof(g, p, p.ra);
  tumble(g, dt, false);
  for (const o of s.fld) if (o.k === 'fly') {            // in the air: an arc from the hand to where it lands
    const k = 1 - Math.max(0, o.t) / .45, x = o.x0 + (o.x - o.x0) * k, y = o.y0 + (o.y - o.y0) * k - Math.sin(k * 3.14) * 26 - 8;
    g.save(); g.translate(x, y); g.rotate(ui.time * 14); g.drawImage(S.icon[o.w], -5, -5, 10, 10); g.restore();
  }
  sparks(g, dt);

  // night and fog: a coarse dark sheet with holes cut where there is light
  darkNow += (s.night - darkNow) * Math.min(1, dt * .8);
  fogNow += ((s.wx === 'fog' ? 1 : 0) - fogNow) * Math.min(1, dt * .6);
  rainNow += ((s.wx === 'rain' ? .6 : s.wx === 'storm' ? 1 : 0) - rainNow) * Math.min(1, dt * .6);
  const storm = s.wx === 'storm' ? .08 : 0, da = Math.min(.9, darkNow + storm), lw = Math.ceil(vw / 2) + 2, lh = Math.ceil(vh / 2) + 2, bx = Math.floor(vx0 / 2) * 2, by = Math.floor(vy0 / 2) * 2;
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
    for (const b of s.blds) if (b.type === 'fire') glow(b.x, b.y, (s.wx === 'storm' ? 64 : 104) + Math.sin(ui.time * 9 + b.tx) * 4);
    for (const a of s.ps) if (!a.gone && a.st === 'foot') {                // a torch: a little light all round, and a beam the way they face
      glow(a.x, a.y, a.fury > 0 ? 54 : 40);
      const ang = a.ax || a.ay ? Math.atan2(a.ay, a.ax) : a.jx || a.jy ? Math.atan2(a.jy, a.jx) : a.dir < 0 ? Math.PI : 0;
      a.ta = a.ta == null ? ang : a.ta + Math.atan2(Math.sin(ang - a.ta), Math.cos(ang - a.ta)) * Math.min(1, dt * 10);
      lx.fillStyle = 'rgba(0,0,0,.6)'; wedge(a.x, a.y, a.ta, .5, 96 * k);
    }
    for (const o of s.fld) if (o.k === 'flare') glow(o.x, o.y, THROW.flare.rad * 2.1 * Math.min(1, o.t / 2)); else if (o.k === 'molotov') glow(o.x, o.y, 70);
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
    if (!on(z.x, z.y) || z.lit > 0 || !sees(z.x, z.y) || ZOM[z.type].still) continue;
    const d = ZOM[z.type], h = A.zTall(z.type);
    g.fillStyle = d.boss ? PAL.o : PAL.y; disc(g, z.x + z.dir * h * .1, z.y - h * (z.type === 'dog' || z.type === 'alpha' ? .65 : .8) + 2, h > 20 ? 1.2 : .7);
  }
  // what the team has not seen is black; what it is not looking at now is dim
  if (!fog.all) g.drawImage(fog.cv, 0, 0, W, W);

  // marks on the ground: where you can build, how far a tower reaches, the truck's route
  if (ui.build) {
    ring(g, HQX, HQY, BUILD_R * T, 'rgba(244,244,244,.75)');
    if (ui.hover) { const [tx, ty] = ui.hover; g.fillStyle = ui.hoverOk ? 'rgba(167,240,112,.45)' : 'rgba(177,62,83,.5)'; rr(g, tx * T, ty * T, T, T, 3); g.fill(); const r = BUILD[ui.build].range; if (r && ui.hoverOk) ring(g, tx * T + 8, ty * T + 8, r[0], PAL.w);
      if (ui.hoverOk) { g.globalAlpha = .6; A.bld(g, { type: ui.build, lv: 0, tx, ty, x: tx * T + 8, y: ty * T + 8, a: -1.57, fire: 0, hp: 1, max: 1 }, ui.time); g.globalAlpha = 1; } }
  }
  const b = ui.sel;
  if (b) { g.strokeStyle = PAL.g; g.lineWidth = 1.4; rr(g, b.tx * T - .5, b.ty * T - .5, T + 1, T + 1, 3.5); g.stroke(); const r = BUILD[b.type].range; if (r) ring(g, b.x, b.y, r[b.lv], PAL.w); }
  for (const o of s.blds) if (o.site || o.upw) bar(g, o.tx * T + 2, o.ty * T - 3, 12, 1 - (o.site || o.upw) / BUILD[o.type].secs, PAL.y);
  for (const o of s.blds) if (o.hp < o.max && o.type !== 'mine') bar(g, o.tx * T + 2, o.ty * T - 3, 12, o.hp / o.max, o.hp / o.max > .5 ? PAL.g : PAL.o);
  for (const a of s.ps) {
    if (a.gone) continue;
    if (a.st === 'foot' && a.hp < a.max) bar(g, a.x - 6, a.y - 19, 12, a.hp / a.max, a.hp / a.max > .4 ? PAL.g : PAL.o);
    if (a.st === 'foot' && (a.fury > 0 || a.rage > .01)) bar(g, a.x - 6, a.y - 22, 12, a.fury > 0 ? a.fury / 6 : a.rage, a.fury > 0 ? ((ui.time * 8 | 0) % 2 ? PAL.y : PAL.o) : PAL.o);
    if (a.st === 'down' && a.rv > 0) bar(g, a.x - 8, a.y - 10, 16, a.rv / PLAYER.revive, PAL.g);
  }
  if (ui.shoot && meA && meA.st === 'foot') {            // which way the aiming stick points
    const x = meA.x + ui.shoot.x * 12, y = meA.y - 7 + ui.shoot.y * 12;
    g.strokeStyle = 'rgba(239,125,87,.75)'; g.lineWidth = 1; g.setLineDash([2, 4]); seg(g, x, y, meA.x + ui.shoot.x * 70, meA.y - 7 + ui.shoot.y * 70); g.setLineDash([]);
  }
  if (ui.aim && meA) {                                   // where the throw will land
    const far = meA.st === 'down' ? THROW_R * .6 : THROW_R, dx = ui.aim.x - meA.x, dy = ui.aim.y - meA.y, l = Math.hypot(dx, dy) || 1, k = Math.min(1, far / l), x = meA.x + dx * k, y = meA.y + dy * k, r = THROW[ui.aim.t].rad;
    ring(g, meA.x, meA.y, far, 'rgba(244,244,244,.35)');
    g.strokeStyle = PAL.y; g.lineWidth = 1.2; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(meA.x, meA.y - 8); g.quadraticCurveTo((meA.x + x) / 2, (meA.y + y) / 2 - 30, x, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(255,205,117,.22)'; disc(g, x, y, r); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  }
  if (s.kind === 'final' && s.phase !== 'build' && s.timer < 9) {      // the helicopter comes in over the trees
    const k = Math.max(0, s.timer / 9), a = 2.2, hx = HQX - Math.cos(a) * k * 520, hy = HQY - 30 - Math.sin(a) * k * 520;
    A.heli(g, hx, hy, a, ui.time * 40);
  }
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
    const cy = (p.oy + (IH - 1) / 2) * T;
    if (!known(p.tx, p.ty) || !on(p.x, cy, IH * T)) return;
    for (const c of p.crates) if (c.k === 'part' && p.ra < .5) { const [x, y] = U((p.ox + c.x) * T + 8, (p.oy + c.y) * T - 8); word('RADIO', PAL.c, x, y - 8); }
    if (p.surv && p.ra < .5 && blink) { const [x, y] = U((p.ox + p.sv % IW) * T + 8, (p.oy + (p.sv / IW | 0)) * T - 6); word('Help!', PAL.o, x, y - 8); }
    if (p.ra < .5) return;
    const [x, y] = U(p.x, cy), d = POI[p.type], n = p.crates.length, dn = 15 * sc / dpr;
    word(d.name, n || p.surv ? PAL.w : PAL.l, x, y + dn + 2);
    if (p.part === 1) word('RADIO PART', PAL.c, x, y + dn + 15);
    if (n) word('×' + n, PAL.y, x + 20 * sc / dpr, y - 6);
    if (p.surv && blink) word('SOS', PAL.o, x - 22 * sc / dpr, y - 6);
  });
  for (const z of s.zs) if (z.type === 'nest' && on(z.x, z.y) && sees(z.x, z.y)) { const [x, y] = U(z.x, z.y - 22); word('NEST', '#ef5d5d', x, y - 6); }
  for (const o of s.finds) if (o.k === 'drop') {         // the drop is seen coming down from anywhere: its mark shows through the dark
    const [x, y] = U(o.x, o.y);
    if (!sees(o.x, o.y) && x > 12 && x < uw - 12) badge(g, x, y, 'drop', PAL.o);
    if (blink || sees(o.x, o.y)) word('SUPPLY DROP', PAL.y, x, y - 26);
  }
  for (const a of s.ps) {
    if (a.gone) continue;
    const name = names[a.id];
    if (a.st === 'down') { const [x, y] = U(a.x, a.y); word(a.id === s.me ? `Down · ${Math.ceil(a.t)}` : `${name || 'Down'} · ${Math.ceil(a.t)}${(ui.time * 2 | 0) % 2 ? ' · Help!' : ''}`, PAL.o, x, y - 30 * sc / dpr / 2 - 6); }
    else if (name && a.id !== s.me && sees(a.x, a.y) && (a.st === 'foot' || (a.st === 'car' && car))) { const [x, y] = U(a.x, a.y); word(name, PCOL[a.id % 4], x, y - (a.st === 'car' ? 22 : 21) * sc / dpr - 12); }
  }
  if (car && car.state !== 'home' && car.cargo.length) { const [x, y] = U(car.x, car.y); word(car.cargo.length + '/' + car.cap, car.cargo.length >= car.cap ? PAL.o : PAL.w, x, y - 15 * sc / dpr - 13); }
  for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; } p.y -= 14 * dt; const [x, y] = U(p.x, p.y); g.globalAlpha = Math.min(1, p.life * 3); word(p.text, p.color, x, y); }
  g.globalAlpha = 1;

  if (sc < cam.def * .7) {                               // the map: the quarters of the country by name
    const off = (s.seed % 628) / 100;
    REGION.forEach((r, i) => { const a = (i + .5) * 1.5708 - off, [x, y] = U(HQX + Math.cos(a) * 21 * T, HQY + Math.sin(a) * 21 * T); word(r.name, 'rgba(244,244,244,.6)', x, y); });
  }
  const top = ui.top + 16, bot = uh - ui.bottom - 16;
  const edge = (wx, wy, icon, col) => {
    const [x, y] = U(wx, wy);
    if (x > 12 && x < uw - 12 && y > top && y < bot) return;
    badge(g, Math.max(15, Math.min(uw - 15, x)), Math.max(top, Math.min(bot, y)), icon, col);
  };
  if (ui.pin) {                                          // the pin: a flag where it stands, an arrow and the distance when it is off the screen
    const [x, y] = U(ui.pin.x, ui.pin.y), me = s.ps[s.me], inx = x > 14 && x < uw - 14 && y > top && y < bot, px = Math.max(18, Math.min(uw - 18, x)), py = Math.max(top, Math.min(bot, y));
    g.lineWidth = 2; g.strokeStyle = INK; g.fillStyle = '#ef5d5d'; g.lineJoin = 'round';
    if (inx) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 20); g.stroke(); g.beginPath(); g.moveTo(x, y - 20); g.lineTo(x + 12, y - 15); g.lineTo(x, y - 10); g.closePath(); g.fill(); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
    else { const a = Math.atan2(y - py, x - px); g.save(); g.translate(px, py); g.rotate(a); g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -7); g.lineTo(-2, 0); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke(); g.restore(); }
    if (me && !inx) word(Math.round(Math.hypot(me.x - ui.pin.x, me.y - ui.pin.y) / T) + ' m', '#ffb3b3', Math.max(34, Math.min(uw - 34, px)), py + (py > uh / 2 ? -16 : 16));
  }
  if (s.phase === 'wave' && s.t - s.roundT < 9 && blink) for (const e of s.edges) edge(HQX + EDGES[e][1] * 17 * T, HQY + EDGES[e][2] * 17 * T, 'skull', '#e8788a');
  for (const z of s.zs) if (ZOM[z.type].boss) edge(z.x, z.y, 'skull', PAL.o);
  for (const o of s.finds) if (o.k === 'drop') edge(o.x, o.y, 'drop', PAL.y);
  if (ui.drive) s.pois.forEach(p => { if ((p.crates.length || p.surv) && known(p.tx, p.ty)) edge(p.x, p.y, p.part === 1 ? 'radio' : POI[p.type].icon, p.part === 1 ? PAL.c : PAL.w); });
  for (const a of s.ps) if (!a.gone && a.st === 'down' && a.id !== s.me) edge(a.x, a.y, 'heart', PAL.o);
  for (const m of s.crew || []) if (m.st === 'down') { edge(m.x, m.y, 'heart', PAL.r); if ((ui.time * 2 | 0) % 2) { const [x, y] = U(m.x, m.y - 22); word('HELP!', PAL.o, x, y); } }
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
