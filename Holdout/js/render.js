// Drawing. The world is drawn at a whole number of screen pixels per world pixel with smoothing off, so every
// sprite stays crisp at any zoom. Markers and words are drawn at their own fixed size so they read when zoomed out.
import { T, N, C, W, HQX, HQY, GX, GY, BUILD_R, BUILD, ZOM, POI } from './data.js';
import { EDGES, IW, IH, DOOR, los, mine } from './sim.js';
import { S, PAL, carSprite, initSprites } from './sprites.js';

export const cam = { x: HQX, y: HQY, sc: 4, def: 4, min: 1, max: 8, us: 4, w: 0, h: 0, dpr: 1, ox: 0, oy: 0, top: 0, bot: 0 };
let terrain = null, lc = null, lx = null, darkNow = 0, fogNow = 0, rainNow = 0;
const parts = [], splats = [], shots = [], pops = [];
const K = PAL.k;

export function fit(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const first = !cam.w;
  cam.w = w; cam.h = h; cam.dpr = dpr;
  cam.def = Math.max(2, Math.round(1.7 * dpr)); cam.min = Math.max(1, Math.floor(.67 * dpr)); cam.max = Math.round(2.7 * dpr); cam.us = Math.max(2, Math.round(2 * dpr));
  if (first) cam.sc = cam.def;
  cam.sc = Math.max(cam.min, Math.min(cam.max, cam.sc));
}
function place() {
  cam.x = Math.max(0, Math.min(W, cam.x)); cam.y = Math.max(0, Math.min(W, cam.y));
  cam.ox = Math.round(cam.w / 2 - cam.x * cam.sc); cam.oy = Math.round((cam.h + (cam.top - cam.bot) * cam.dpr) / 2 - cam.y * cam.sc);   // the middle of what the HUD leaves free
}
export const toWorld = (cx, cy) => { place(); return [(cx * cam.dpr - cam.ox) / cam.sc, (cy * cam.dpr - cam.oy) / cam.sc]; };

const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const GROUND = [
  [[63, 122, 74], [71, 133, 82], [55, 110, 68]], [[138, 106, 74], [150, 116, 82], [125, 95, 66]],
  [[74, 79, 94], [86, 92, 108], [64, 68, 82]], [[52, 104, 66], [60, 116, 72], [46, 94, 60]],
];
// The ground is painted once per map: speckled, with ragged edges where grass meets dirt and road.
export function setWorld(s) {
  initSprites();
  terrain = document.createElement('canvas'); terrain.width = terrain.height = W;
  const x = terrain.getContext('2d'), img = x.createImageData(W, W), d = img.data, m = s.map;
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const jx = Math.max(0, Math.min(W - 1, px + Math.round((hash(px, py + 9999) - .5) * 5))), jy = Math.max(0, Math.min(W - 1, py + Math.round((hash(px + 7777, py) - .5) * 5)));
    const t = m[(jx >> 4) + (jy >> 4) * N], h = hash(px + s.seed, py), c = GROUND[t][h < .72 ? 0 : h < .88 ? 1 : 2], o = (px + py * W) * 4;
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const t = m[tx + ty * N];
    if (t === 2 && hash(tx, ty) < .35) { x.fillStyle = '#ffcd75'; x.fillRect(tx * T + 6, ty * T + 7, 4, 1); }
    if (t === 0 && hash(tx + 31, ty) < .12) { x.fillStyle = hash(tx, ty + 5) < .5 ? '#ffcd75' : '#f4f4f4'; x.fillRect(tx * T + 3 + (hash(ty, tx) * 9 | 0), ty * T + 4 + (hash(ty + 3, tx) * 8 | 0), 1, 1); }
  }
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) if (m[tx + ty * N] === 3) x.drawImage(S.tree[hash(tx, ty) < .5 ? 0 : 1], tx * T + Math.round((hash(tx, ty + 77) - .5) * 4), ty * T - 5);
  parts.length = splats.length = shots.length = pops.length = 0;
  darkNow = s.night; cam.x = HQX; cam.y = HQY;
}

function burst(x, y, color, n, speed, life = .5) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (.3 + Math.random() * .7); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (.6 + Math.random() * .6), color }); }
  if (parts.length > 500) parts.splice(0, parts.length - 500);
}
export function pop(x, y, text, color = PAL.w) { pops.push({ x, y, text, color, life: 1.1 }); }
const LOOT_COL = { cash: PAL.y, mat: PAL.d, food: PAL.o, gun: PAL.l, med: PAL.r, fuel: PAL.o, surv: PAL.c };
const LOOT_TXT = { cash: 'CASH', mat: 'MATERIALS', food: 'FOOD', gun: 'GUN', med: 'MEDKIT', fuel: 'FUEL', surv: 'SURVIVOR' };

// What happened in the simulation, turned into sparks, smoke and floating words.
export function fx(s, e) {
  if (e.k === 'hqhit') { shake = Math.max(shake, .12); hurtT = .25; return; }
  if (e.k === 'enter' || e.k === 'out' || e.k === 'ko') { if ((e.by || 0) !== s.me) return; parts.length = shots.length = pops.length = 0; return; }   // another place, another set of sparks
  if (!!mine(s) !== !!e.in) return;                                // what happens outside is not seen from inside
  if (e.k === 'ihit') { burst(e.x, e.y - 5, PAL.r, 5, 40); hurtT = .2; return; }
  if (e.k === 'growl') { pop(e.x, e.y - 14, '!', PAL.o); return; }
  switch (e.k) {
    case 'shot': shots.push({ x: e.x, y: e.y, tx: e.tx, ty: e.ty, life: e.w === 'sniper' ? .12 : .06, color: e.w === 'sniper' ? PAL.w : PAL.y }); break;
    case 'flame': for (let i = 0; i < 3; i++) { const t = Math.random(); parts.push({ x: e.x + (e.tx - e.x) * t, y: e.y + (e.ty - e.y) * t, vx: (Math.random() - .5) * 20, vy: -10 - Math.random() * 20, life: .25 + Math.random() * .2, color: Math.random() < .5 ? PAL.o : PAL.y }); } break;
    case 'die': burst(e.x, e.y - 4, PAL.r, e.boss ? 40 : 6, e.boss ? 90 : 40); splats.push({ x: e.x, y: e.y, r: e.boss ? 6 : 2 + (Math.random() * 2 | 0), life: e.in ? 6 : 14, in: !!e.in }); if (splats.length > 90) splats.shift(); pop(e.x, e.y - 10, '+' + ZOM[e.type].cash, PAL.y); break;
    case 'boom': burst(e.x, e.y, PAL.o, 22, 110); burst(e.x, e.y, PAL.y, 12, 60); burst(e.x, e.y, PAL.M, 10, 40, 1); splats.push({ x: e.x, y: e.y, r: 7, life: 20, c: 'rgba(26,28,44,.5)' }); shake = .25; break;
    case 'bhit': burst(e.x, e.y, PAL.d, 2, 30, .3); break;
    case 'broke': burst(e.x, e.y, PAL.D, 12, 60); burst(e.x, e.y, PAL.l, 6, 40); break;
    case 'built': burst(e.x, e.y, PAL.w, 8, 45, .3); break;
    case 'up': burst(e.x, e.y, PAL.y, 14, 55, .5); pop(e.x, e.y - 12, 'UP!', PAL.y); break;
    case 'sold': burst(e.x, e.y, PAL.y, 8, 45, .3); break;
    case 'ram': burst(e.x, e.y - 3, PAL.r, 5, 60); break;
    case 'carhit': burst(e.x, e.y, PAL.l, 2, 30, .3); break;
    case 'loot': pop(e.x, e.y - 14, '+' + LOOT_TXT[e.kind], LOOT_COL[e.kind]); burst(e.x, e.y, LOOT_COL[e.kind], 6, 40, .4); break;
    case 'wreck': burst(e.x, e.y, PAL.o, 26, 100); burst(e.x, e.y, PAL.M, 16, 40, 1.2); shake = .3; break;
    case 'heal': burst(HQX, HQY - 8, PAL.g, 16, 50, .7); pop(HQX, HQY - 26, '+HEALTH', PAL.g); break;
    case 'feast': burst(HQX, HQY - 8, PAL.o, 16, 50, .7); pop(HQX, HQY - 26, 'FEAST!', PAL.o); break;
  }
}
let shake = 0, hurtT = 0;

function pline(ctx, x0, y0, x1, y1, skip = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, n = 0;
  for (; ;) {
    if (n++ % skip === 0) ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err; if (e2 > -dy) { err -= dy; x0 += sx; } if (e2 < dx) { err += dx; y0 += sy; }
  }
}
function ring(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  const n = Math.ceil(r * 3.2);
  for (let i = 0; i < n; i += 2) { const a = i / n * 6.283; ctx.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1); }
}
function bar(ctx, x, y, w, f, col) { ctx.fillStyle = K; ctx.fillRect(x - 1, y - 1, w + 2, 3); ctx.fillStyle = col; ctx.fillRect(x, y, Math.max(1, Math.round(w * f)), 1); }
const TURRET = { gun: [6, PAL.l], sniper: [9, PAL.w], flame: [5, PAL.o] };

// Inside a place: the rooms fill the screen, dark where nobody has looked and dim where nobody is looking now.
const room = { sc: 4, x: 0, y: 0 };
export function inTile(cx, cy) { return [Math.floor((cx * cam.dpr - room.x) / room.sc / T), Math.floor((cy * cam.dpr - room.y) / room.sc / T)]; }
function drawInside(ctx, s, ui) {
  const I = mine(s), p = s.pois[I.poi], me = I.me, dt = ui.dt, us = cam.us, top = ui.top * cam.dpr, free = cam.h - (ui.top + ui.bottom) * cam.dpr;
  const sc = room.sc = Math.max(1, Math.floor(Math.min(cam.w / (IW * T + 6), free / (IH * T + 6))));
  room.x = Math.round((cam.w - IW * T * sc) / 2); room.y = Math.round(top + (free - IH * T * sc) / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#0d0e18'; ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.setTransform(sc, 0, 0, sc, room.x, room.y);
  const mt = (me.x / T | 0) + (me.y / T | 0) * IW, lit = i => Math.hypot(i % IW - mt % IW, (i / IW | 0) - (mt / IW | 0)) < 4.6 && los(p, mt, i);
  for (let i = 0; i < IW * IH; i++) {
    if (!p.seen[i]) continue;
    const x = (i % IW) * T, y = (i / IW | 0) * T, t = p.tiles[i];
    ctx.drawImage(t === 1 ? S.iwall : i === DOOR ? S.exit : S.ifloor[p.type], x, y);
    if (t === 2) ctx.drawImage(S.furn[(i * 7 + p.tx) % 3], x, y);
  }
  for (let i = splats.length - 1; i >= 0; i--) { const q = splats[i]; if (!q.in) continue; q.life -= dt; if (q.life <= 0) { splats.splice(i, 1); continue; } ctx.fillStyle = PAL.R; ctx.fillRect(Math.round(q.x - 3), Math.round(q.y - 1), 6, 3); ctx.fillRect(Math.round(q.x - 1), Math.round(q.y - 3), 3, 6); }
  const list = [];
  for (const c of p.crates) if (p.seen[c.x + c.y * IW]) list.push([c.y * T + 12, () => { ctx.drawImage(S.box, c.x * T, c.y * T); if (((ui.time * 2 + c.x) | 0) % 3 === 0) { ctx.fillStyle = PAL.w; ctx.fillRect(c.x * T + 11, c.y * T + 5, 1, 1); } }]);
  if (p.surv && p.seen[p.sv]) list.push([(p.sv / IW | 0) * T + 13, () => ctx.drawImage(S.wave[(ui.time * 3 | 0) % 2], (p.sv % IW) * T + 4, (p.sv / IW | 0) * T + 2)]);
  for (const z of p.zin) if (lit((z.x / T | 0) + (z.y / T | 0) * IW)) list.push([z.y, () => {
    const set = S.z[z.type], d = ZOM[z.type], f = (z.dir > 0 ? set.r : set.l)[z.awake ? (ui.time * 6 + z.id | 0) % 2 : 0];
    ctx.drawImage(f, Math.round(z.x - f.width / 2), Math.round(z.y - f.height + 3));
    if (z.hp < z.max) bar(ctx, Math.round(z.x - 5), Math.round(z.y - f.height), 10, z.hp / z.max, PAL.r);
  }]);
  list.push([me.y, () => {
    const f = S.person, walking = me.path.length && (ui.time * 8 | 0) % 2;
    ctx.save(); ctx.translate(Math.round(me.x), Math.round(me.y - f.height + 3 - walking)); if (me.dir < 0) ctx.scale(-1, 1); ctx.drawImage(f, -4, 0); ctx.restore();
    if (me.goal && !me.path.length && !me.goal.exit) bar(ctx, Math.round(me.x - 6), Math.round(me.y - 13), 12, Math.min(1, me.search / .7), PAL.y);
  }]);
  list.sort((a, b) => a[0] - b[0]);
  for (const e of list) e[1]();
  if (me.path.length) { ctx.fillStyle = 'rgba(244,244,244,.8)'; let px = me.x, py = me.y; for (const n of me.path) { const x = (n % IW) * T + 8, y = (n / IW | 0) * T + 8; pline(ctx, px, py, x, y, 3); px = x; py = y; } }
  for (let i = shots.length - 1; i >= 0; i--) { const q = shots[i]; q.life -= dt; if (q.life <= 0) { shots.splice(i, 1); continue; } ctx.fillStyle = q.color; pline(ctx, q.x, q.y, q.tx, q.ty, 2); ctx.fillRect(Math.round(q.tx) - 1, Math.round(q.ty) - 1, 2, 2); }
  for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.life -= dt; if (q.life <= 0) { parts.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= .92; q.vy *= .92; ctx.fillStyle = q.color; ctx.fillRect(Math.round(q.x), Math.round(q.y), 1, 1); }
  // the torch: full light near whoever is inside, a memory of the rest
  for (let i = 0; i < IW * IH; i++) {
    const x = (i % IW) * T, y = (i / IW | 0) * T;
    if (!p.seen[i]) { ctx.fillStyle = '#0d0e18'; ctx.fillRect(x, y, T, T); continue; }
    const d = Math.hypot(i % IW - mt % IW, (i / IW | 0) - (mt / IW | 0)), a = lit(i) ? Math.max(0, (d - 2) * .11) : .66;
    if (a > 0) { ctx.fillStyle = `rgba(13,14,24,${a})`; ctx.fillRect(x, y, T, T); }
  }
  ctx.setTransform(us, 0, 0, us, 0, 0);
  ctx.font = `700 ${11 * cam.dpr / us}px ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.lineWidth = 3 * cam.dpr / us; ctx.strokeStyle = K;
  const U = (x, y) => [Math.round((x * sc + room.x) / us), Math.round((y * sc + room.y) / us)], word = (str, col, x, y) => { ctx.strokeText(str, x, y); ctx.fillStyle = col; ctx.fillText(str, x, y); };
  if (p.seen[DOOR]) { const [x, y] = U((DOOR % IW) * T + 8, IH * T + 2); word('EXIT', PAL.g, x, y); }
  if (p.surv && p.seen[p.sv] && (ui.time * 2 | 0) % 2) { const [x, y] = U((p.sv % IW) * T + 8, (p.sv / IW | 0) * T - 6); word('HELP!', PAL.o, x, y - 4); }
  for (let i = pops.length - 1; i >= 0; i--) { const q = pops[i]; q.life -= dt; if (q.life <= 0) { pops.splice(i, 1); continue; } q.y -= 10 * dt; const [x, y] = U(q.x, q.y); ctx.globalAlpha = Math.min(1, q.life * 3); word(q.text, q.color, x, y); }
  ctx.globalAlpha = 1;
  const uw = cam.w / us, uh = cam.h / us;
  if (hurtT > 0) { ctx.fillStyle = `rgba(177,62,83,${hurtT * .8})`; ctx.fillRect(0, 0, uw + 1, 3); ctx.fillRect(0, uh - 3, uw + 1, 4); ctx.fillRect(0, 0, 3, uh); ctx.fillRect(uw - 3, 0, 4, uh); }
}

// ui: { dt, time, build (type being placed or ''), hover ([tx,ty] or null), sel (building), drive, flash }
export function draw(ctx, s, ui) {
  const dt = ui.dt, sc = cam.sc, us = cam.us;
  shake = Math.max(0, shake - dt); hurtT = Math.max(0, hurtT - dt);
  if (mine(s)) return drawInside(ctx, s, ui);
  place();
  const kx = shake > 0 ? Math.round((Math.random() - .5) * 2) * sc : 0, ox = cam.ox + kx, oy = cam.oy;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = K; ctx.fillRect(0, 0, cam.w, cam.h);
  ctx.setTransform(sc, 0, 0, sc, ox, oy);
  const vx0 = -ox / sc, vy0 = -oy / sc, vw = cam.w / sc, vh = cam.h / sc, seen = (x, y, m = 24) => x > vx0 - m && y > vy0 - m && x < vx0 + vw + m && y < vy0 + vh + m;
  ctx.drawImage(terrain, 0, 0);

  for (let i = splats.length - 1; i >= 0; i--) { const p = splats[i]; p.life -= dt; if (p.life <= 0) { splats.splice(i, 1); continue; } if (p.in) continue; ctx.globalAlpha = Math.min(1, p.life / 4) * .7; ctx.fillStyle = p.c || PAL.R; ctx.fillRect(Math.round(p.x - p.r), Math.round(p.y - p.r / 2), p.r * 2, p.r); ctx.fillRect(Math.round(p.x - p.r / 2), Math.round(p.y - p.r), p.r, p.r * 2); }
  ctx.globalAlpha = 1;
  ctx.drawImage(S.pad, (C - 1) * T, (C + 1) * T);
  const blink = (ui.time * 2 | 0) % 2;
  for (const b of s.blds) { if (b.type === 'wire') ctx.drawImage(S.wire[b.lv], b.tx * T, b.ty * T); else if (b.type === 'mine') ctx.drawImage(S.mine[blink], b.tx * T, b.ty * T); }

  // everything that stands up, back to front
  const list = [];
  s.pois.forEach((p, i) => list.push([p.y + 10, () => {
    const empty = !p.crates.length && !p.surv;
    if (empty) ctx.globalAlpha = .6;
    ctx.drawImage(S.poi[p.type], p.x - 18, p.y - 18); ctx.globalAlpha = 1;
    if (p.surv) ctx.drawImage(S.wave[(ui.time * 3 + i | 0) % 2], p.x + 20, p.y - 2);
  }]));
  for (const b of s.blds) {
    if (b.type === 'wire' || b.type === 'mine') continue;
    list.push([b.y + 8, () => {
      if (b.type === 'wall') ctx.drawImage(S.wall[b.lv], b.tx * T, b.ty * T);
      else {
        ctx.drawImage(S.base[b.type], b.tx * T, b.ty * T);
        const cx = b.x, cy = b.y - 1;
        if (b.type === 'light') { ctx.fillStyle = PAL.w; pline(ctx, cx, cy, cx + Math.cos(b.a) * 4, cy + Math.sin(b.a) * 4); }
        else {
          const [len, col] = TURRET[b.type], ex = cx + Math.cos(b.a) * len, ey = cy + Math.sin(b.a) * len;
          ctx.fillStyle = K; pline(ctx, cx, cy + 1, ex, ey + 1); ctx.fillStyle = col; pline(ctx, cx, cy, ex, ey);
          if (b.fire > 0 && b.type !== 'flame') { ctx.fillStyle = PAL.w; ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 3, 3); }
        }
        ctx.fillStyle = PAL.y; for (let i = 0; i <= b.lv; i++) ctx.fillRect(b.tx * T + 2 + i * 3, b.ty * T + 13, 2, 2);
      }
    }]);
  }
  list.push([HQY + 16, () => {
    ctx.drawImage(S.hq, HQX - 16, HQY - 18);
    if (hurtT > 0) { ctx.fillStyle = 'rgba(177,62,83,.45)'; ctx.fillRect(HQX - 16, HQY - 14, 32, 30); }
  }]);
  for (const z of s.zs) {
    if (!seen(z.x, z.y, 40)) continue;
    list.push([z.y, () => {
      const set = S.z[z.type], d = ZOM[z.type], f = (z.dir > 0 ? set.r : set.l)[(s.t * (d.spd > 25 ? 9 : 4) + z.id | 0) % 2];
      ctx.drawImage(f, Math.round(z.x - f.width / 2), Math.round(z.y - f.height + 2));
      if (z.hp < z.max) bar(ctx, Math.round(z.x - d.r - 1), Math.round(z.y - f.height - 1), d.r * 2 + 2, z.hp / z.max, d.boss ? PAL.o : PAL.r);
    }]);
  }
  const car = s.car;
  if (car) list.push([car.y + 6, () => {
    const q = (Math.round(car.a / 1.5708) % 4 + 4) % 4, f = carSprite(car.up)[q];
    if (car.state === 'wreck') { ctx.globalAlpha = .5; if (Math.random() < .5) parts.push({ x: car.x, y: car.y, vx: (Math.random() - .5) * 10, vy: -20, life: .8, color: PAL.M }); }
    ctx.drawImage(f, Math.round(car.x - f.width / 2), Math.round(car.y - f.height / 2)); ctx.globalAlpha = 1;
  }]);
  list.sort((a, b) => a[0] - b[0]);
  for (const e of list) e[1]();

  for (let i = shots.length - 1; i >= 0; i--) { const p = shots[i]; p.life -= dt; if (p.life <= 0) { shots.splice(i, 1); continue; } ctx.fillStyle = p.color; pline(ctx, p.x, p.y, p.tx, p.ty, 2); ctx.fillRect(Math.round(p.tx) - 1, Math.round(p.ty) - 1, 2, 2); }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .92; p.vy *= .92; ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.life > .25 ? 2 : 1, p.life > .25 ? 2 : 1); }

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
    const k = 1 - .25 * fogNow, glow = (x, y, r) => { const [px, py] = L(x, y); r = r * k / 2; lx.fillStyle = 'rgba(0,0,0,.4)'; lx.beginPath(); lx.arc(px, py, r, 0, 6.3); lx.fill(); lx.fillStyle = 'rgba(0,0,0,.75)'; lx.beginPath(); lx.arc(px, py, r * .68, 0, 6.3); lx.fill(); };
    glow(HQX, HQY, 78 + Math.sin(ui.time * 7) * 2);
    for (const b of s.blds) if (BUILD[b.type].range && b.type !== 'light') glow(b.x, b.y, b.fire > 0 ? 40 : 30);
    lx.fillStyle = 'rgba(0,0,0,.85)';
    for (const b of lights) { wedge(b.x, b.y, b.a, BUILD.light.arc[b.lv], BUILD.light.range[b.lv] * k); glow(b.x, b.y, 18); }
    if (car && car.state !== 'wreck') { glow(car.x, car.y, 30); lx.fillStyle = 'rgba(0,0,0,.8)'; wedge(car.x, car.y, car.a, car.up.lights ? .55 : .35, (car.up.lights ? 130 : 60) * k); }
    for (const p of s.pois) if (p.crates.length || p.surv) glow(p.x, p.y, 20);
    for (const p of shots) glow(p.tx, p.ty, 12);
  }
  lx.globalCompositeOperation = 'source-over'; lx.fillStyle = 'rgba(255,236,160,.13)';
  for (const b of lights) wedge(b.x, b.y, b.a, BUILD.light.arc[b.lv], BUILD.light.range[b.lv]);
  ctx.drawImage(lc, bx, by, lw * 2, lh * 2);
  if (da > .3) for (const z of s.zs) {                        // eyes in the dark
    if (!seen(z.x, z.y) || z.lit > 0) continue;
    const d = ZOM[z.type], h = S.z[z.type].r[0].height, big = h > 20 ? 2 : 1;
    ctx.fillStyle = d.boss ? PAL.r : PAL.y; ctx.fillRect(Math.round(z.x + z.dir * big), Math.round(z.y - h * (z.type === 'dog' || z.type === 'alpha' ? .5 : .78) + 2), big, big);
  }

  // marks on the ground: where you can build, how far a tower reaches, the truck's route
  if (ui.build) {
    ring(ctx, HQX, HQY, BUILD_R * T, 'rgba(244,244,244,.7)');
    if (ui.hover) { const [tx, ty] = ui.hover; ctx.fillStyle = ui.hoverOk ? 'rgba(167,240,112,.45)' : 'rgba(177,62,83,.5)'; ctx.fillRect(tx * T, ty * T, T, T); const r = BUILD[ui.build].range; if (r && ui.hoverOk) ring(ctx, tx * T + 8, ty * T + 8, r[0], PAL.w); }
  }
  const b = ui.sel;
  if (b) { ctx.fillStyle = PAL.w; for (const [a, c, w, h] of [[0, 0, 16, 1], [0, 15, 16, 1], [0, 0, 1, 16], [15, 0, 1, 16]]) ctx.fillRect(b.tx * T + a, b.ty * T + c, w, h); const r = BUILD[b.type].range; if (r) ring(ctx, b.x, b.y, r[b.lv], PAL.w); }
  for (const o of s.blds) if (o.hp < o.max && o.type !== 'mine') bar(ctx, o.tx * T + 2, o.ty * T - 1, 12, o.hp / o.max, o.hp / o.max > .5 ? PAL.g : PAL.o);
  if (car && car.state === 'out') {
    let px = car.x, py = car.y;
    for (const w of car.wp) { ctx.fillStyle = 'rgba(244,244,244,.85)'; pline(ctx, px, py, w.x, w.y, 3); px = w.x; py = w.y; if (!w.home && w.poi < 0) { ctx.fillStyle = K; ctx.fillRect(px - 2, py - 2, 5, 5); ctx.fillStyle = PAL.y; ctx.fillRect(px - 1, py - 1, 3, 3); } }
    bar(ctx, Math.round(car.x - 8), Math.round(car.y - 12), 16, car.hp / car.max, PAL.g);
    bar(ctx, Math.round(car.x - 8), Math.round(car.y - 9), 16, car.fuel / car.tank, PAL.o);
  }

  // from here on, things of a fixed size on the screen
  const U = (wx, wy) => [Math.round((wx * sc + ox) / us), Math.round((wy * sc + oy) / us)], uw = cam.w / us, uh = cam.h / us;
  ctx.setTransform(us, 0, 0, us, 0, 0);
  // words use the HUD's own type, edged in dark so they read on any ground
  ctx.font = `700 ${11 * cam.dpr / us}px ui-monospace, "SF Mono", Menlo, Consolas, "Roboto Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.lineWidth = 3 * cam.dpr / us; ctx.strokeStyle = K;
  const word = (str, col, x, y) => { ctx.strokeText(str, x, y); ctx.fillStyle = col; ctx.fillText(str, x, y); };
  s.pois.forEach((p, i) => {
    const [x, y] = U(p.x, p.y - 18), d = POI[p.type], n = p.crates.length, here = car && car.at === i;
    if (!seen(p.x, p.y, 60)) return;
    word(d.name, n || p.surv ? PAL.w : PAL.l, x, y + Math.round(30 * sc / us) + 1);
    if (!n && !p.surv) return;
    const bob = Math.round(Math.sin(ui.time * 4 + i) * 1.5), yy = y - 14 + bob;
    ctx.fillStyle = K; ctx.fillRect(x - 6, yy, 12, 12); ctx.fillRect(x - 1, yy + 12, 2, 2); ctx.fillStyle = here ? PAL.y : PAL.w; ctx.fillRect(x - 5, yy + 1, 10, 10);
    ctx.drawImage(S.icon[d.icon], x - 4, yy + 2);
    if (n) word('x' + n, PAL.y, x + 15, yy + 2);
    if (p.surv && blink) word('SOS', PAL.o, x - 18, yy + 2);
    if (here && blink) word('GO IN!', PAL.y, x, yy - 10);
  });
  if (car && car.state !== 'home' && car.cargo.length) { const [x, y] = U(car.x, car.y - 14); word(car.cargo.length + '/' + car.cap, car.cargo.length >= car.cap ? PAL.o : PAL.w, x, y - 8); }
  for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i]; p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; } p.y -= 14 * dt; const [x, y] = U(p.x, p.y); ctx.globalAlpha = Math.min(1, p.life * 3); word(p.text, p.color, x, y); }
  ctx.globalAlpha = 1;

  // arrows at the edge of the screen for what matters off it
  const top = ui.top / us * cam.dpr + 8, bot = uh - ui.bottom / us * cam.dpr - 8;
  const edge = (wx, wy, icon, col) => {
    const [x, y] = U(wx, wy);
    if (x > 6 && x < uw - 6 && y > top && y < bot) return;
    const ex = Math.max(9, Math.min(uw - 9, x)), ey = Math.max(top + 4, Math.min(bot - 4, y));
    ctx.fillStyle = K; ctx.fillRect(ex - 6, ey - 6, 12, 12); ctx.fillStyle = col; ctx.fillRect(ex - 5, ey - 5, 10, 10); ctx.drawImage(S.icon[icon], ex - 4, ey - 4);
  };
  if (s.phase === 'wave' && s.t - s.roundT < 9 && blink) for (const e of s.edges) edge(HQX + EDGES[e][1] * 17 * T, HQY + EDGES[e][2] * 17 * T, 'skull', PAL.r);
  for (const z of s.zs) if (ZOM[z.type].boss) edge(z.x, z.y, 'skull', PAL.o);
  if (ui.drive) s.pois.forEach(p => { if (p.crates.length || p.surv) edge(p.x, p.y, POI[p.type].icon, PAL.w); });
  if (car && car.state === 'out' && !ui.drive) edge(car.x, car.y, 'truck', PAL.y);

  // weather on top of it all
  if (rainNow > .02) {
    ctx.fillStyle = `rgba(148,176,194,${.55 * Math.min(1, rainNow + .3)})`;
    const n = Math.round(90 * rainNow * (uw * uh) / 60000) + 10, slant = s.wx === 'storm' ? 1.2 : .5;
    for (let i = 0; i < n; i++) { const sp = 190 + hash(i, 3) * 120, y = (hash(i, 1) * uh + ui.time * sp) % uh, x = ((hash(i, 2) * uw - ui.time * sp * slant) % uw + uw) % uw; ctx.fillRect(x | 0, y | 0, 1, 3); if (slant > 1) ctx.fillRect((x | 0) - 1, (y | 0) + 3, 1, 2); }
  }
  if (fogNow > .02) { ctx.fillStyle = `rgba(200,212,220,${.07 * fogNow})`; for (let i = 0; i < 6; i++) { const w = uw * (.5 + hash(i, 8) * .6), x = ((hash(i, 9) * uw * 2 + ui.time * (4 + i * 2)) % (uw + w)) - w; ctx.fillRect(x | 0, (hash(i, 10) * uh) | 0, w | 0, (20 + hash(i, 11) * 40) | 0); } }
  if (ui.flash > 0) { ctx.fillStyle = `rgba(244,244,244,${Math.min(.6, ui.flash * 4)})`; ctx.fillRect(0, 0, uw + 1, uh + 1); }
  if (hurtT > 0) { ctx.fillStyle = `rgba(177,62,83,${hurtT * .8})`; ctx.fillRect(0, 0, uw + 1, 3); ctx.fillRect(0, uh - 3, uw + 1, 4); ctx.fillRect(0, 0, 3, uh); ctx.fillRect(uw - 3, 0, 4, uh); }
}
