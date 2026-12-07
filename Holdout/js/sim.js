// The game itself: the camp, the rounds, the zombies, the towers and the truck. No DOM and no network, so the
// same code runs in the browser and in the headless tests. Everything the player does comes in through act(),
// and every random number comes from the seed, so a run can be replayed (and later shared between phones).
import { T, N, C, W, HQX, HQY, GX, GY, BUILD_R, START, BUILD, SELL, ZOM, BOSSES, BOSS_GROW, POI, CRATE, CAR, CARUP, RES_NAME, BAND, AMMO, MEND, BENCH_R, KNIFE, PLAYER, WEAPON, THROW, THROW_R, START_THROW, STASH_THROW, RADIO, RAGE, COIN, NOISE, DAY, REGION, FIND, ROAM, WOUND, SNEAK, TREE, CREW, JOBS, NIGHT, NEST, DROP, KIT, SCOUT } from './data.js';

export const DT = 1 / 30;
export const IW = 11, IH = 13, DOOR = 5 + (IH - 1) * IW;      // the inside of a place: tiles across and down, and its door
export const EDGES = [['NORTH', 0, -1], ['EAST', 1, 0], ['SOUTH', 0, 1], ['WEST', -1, 0]];
const HQ = { type: 'hq' }, PAD = { type: 'pad' };
const hyp = Math.hypot, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const blocks = b => !!b && !b.site && !!BUILD[b.type] && !!BUILD[b.type].block;      // what is still going up stops nobody
const loud = (s, n) => { s.noise = Math.min(100, s.noise + n); };
// Where people cannot walk: through the bunker, through a place out in town, or through what has been built
// (a gate lets them pass). A person is a small box, so they cannot squeeze past a corner either.
// `s.sol`: 1 a wall of a place, 2 a crate standing in it, 3 its door, which people fit through and the truck does not.
const solid = (s, tx, ty, car) => { if (tx < 0 || ty < 0 || tx >= N || ty >= N) return true; const i = tx + ty * N, b = s.grid[i], v = s.sol[i]; return (v && (v !== 3 || !!car)) || b === HQ || (blocks(b) && !BUILD[b.type].gate); };
const hit = (s, x, y, car, r = 3) => { const a = (x - r) / T | 0, b = (x + r) / T | 0, c = (y - r) / T | 0, d = (y + r) / T | 0; return solid(s, a, c, car) || solid(s, b, c, car) || solid(s, a, d, car) || solid(s, b, d, car); };
function clearWay(s, x0, y0, x1, y1, car, r) {
  const n = Math.ceil(hyp(x1 - x0, y1 - y0) / 4);
  for (let i = 1; i <= n; i++) if (hit(s, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, car, r)) return false;
  return true;
}
// One step for a person: stopped by what is solid, sliding along it. Whoever is somehow inside a wall walks out.
function shove(s, a, dx, dy, car) {
  const x0 = a.x, y0 = a.y, nx = clamp(a.x + dx, 6, W - 6), ny = clamp(a.y + dy, 6, W - 6);
  if (hit(s, a.x, a.y, car) || !hit(s, nx, ny, car)) { a.x = nx; a.y = ny; }
  else if (!hit(s, nx, a.y, car)) a.x = nx;
  else if (!hit(s, a.x, ny, car)) a.y = ny;
  return hyp(a.x - x0, a.y - y0);
}
const ROUTE = new WeakMap(), mid = i => [(i % N) * T + 8, (i / N | 0) * T + 8];      // the way the truck is taking, kept out of what is sent to the other phones
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
// The way round: tile by tile to where a person was sent, or as near to it as they can get.
function route(s, a, car) {
  a.px = a.gx; a.py = a.gy; a.pt = s.t; a.path = [];
  if (clearWay(s, a.x, a.y, a.gx, a.gy, car)) return;
  const st = (a.x / T | 0) + (a.y / T | 0) * N, gx = a.gx / T | 0, gy = a.gy / T | 0, gt = gx + gy * N, from = new Int32Array(N * N).fill(-1), q = [st];
  let best = st, bd = 1e9; from[st] = st;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % N, y = i / N | 0, d = hyp(x - gx, y - gy);
    if (d < bd) { bd = d; best = i; }
    if (i === gt) break;
    for (const [ex, ey] of D8) {
      const nx = x + ex, ny = y + ey, j = nx + ny * N;
      if (solid(s, nx, ny, car) || from[j] >= 0 || (ex && ey && (solid(s, nx, y, car) || solid(s, x, ny, car)))) continue;
      from[j] = i; q.push(j);
    }
  }
  for (let i = best; i !== st; i = from[i]) a.path.unshift(i);
  if (best !== gt) { a.gx = a.px = (best % N) * T + 8; a.gy = a.py = (best / N | 0) * T + 8; }
}
// What was carried home, by truck or by hand, goes into the stores.
function unload(s, list) {
  const got = {};
  for (const k of list) { if (k === '+') continue; if (k === 'part') { s.parts++; got.part = (got.part || 0) + 1; for (const p of s.pois) if (p.part === 2) { p.part = 3; break; } } else if (k === 'surv') { s.surv++; got.surv = (got.surv || 0) + 1; } else { s.res[k] += CRATE[k]; got[k] = (got[k] || 0) + CRATE[k]; } }
  if (list.length) s.ev.push({ k: 'unload', got });
}
// Which side of the camp a place lies on: 0 north, 1 east, 2 south, 3 west.
const sideOf = p => Math.abs(p.tx - C) > Math.abs(p.ty - C) ? (p.tx > C ? 1 : 3) : (p.ty > C ? 2 : 0);

export function rnd(s) {
  s.r = s.r + 0x6D2B79F5 | 0;
  let t = Math.imul(s.r ^ s.r >>> 15, 1 | s.r);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
function weighted(s, w) {
  let sum = 0;
  for (const k in w) sum += w[k];
  let x = rnd(s) * sum;
  for (const k in w) { x -= w[k]; if (x < 0) return k; }
  return Object.keys(w)[0];
}

export function create(seed, players = 1) {
  const np = Math.max(1, Math.min(4, players | 0)), s = {
    seed, np, me: 0, r: seed | 0, t: 0, id: 1, round: 0, phase: 'build', kind: '', timer: DAY.secs, roundT: 0, endless: false,
    res: { ...START, scrap: START.scrap + 25 * (np - 1), food: START.food + 2 * (np - 1), ammo: START.ammo + 30 * (np - 1), fuel: CAR.fuel0 }, band: 0, shop: 0, surv: 2, hq: { hp: 300, max: 300 }, hqcd: 0, fed: 0, feast: false, kills: 0,
    grid: new Array(N * N).fill(null), blds: [], zs: [], q: [], car: null, pois: [], map: new Uint8Array(N * N),
    ps: [], sol: new Uint8Array(N * N), roof: new Uint8Array(N * N),
    finds: [], fol: [], noise: 0, own: { pistol: 1 }, thr: { ...STASH_THROW }, coins: [], fld: [], parts: 0, radio: 0, breach: [0, 0, 0, 0], scav: [0, 0, 0, 0], mem: -1,
    wx: 'clear', night: 0, edges: [], next: null, ev: [], dirty: true, kit: {}, dawn: 0, flow: new Float32Array(N * N), nxt: new Int32Array(N * N), cut: [], chops: {}, crew: [],
  };
  for (const [x, y] of [[C - 1, C - 1], [C, C - 1], [C - 1, C], [C, C]]) s.grid[x + y * N] = HQ;
  s.grid[C - 1 + (C + 1) * N] = PAD; s.grid[C + (C + 1) * N] = PAD;
  genMap(s);
  for (let i = 0; i < np; i++) s.ps.push({ id: i, x: GX + (i - (np - 1) / 2) * 12, y: GY + 16, gx: null, gy: null, hp: PLAYER.hp, max: PLAYER.hp, cd: 0, dir: 1, st: 'foot', t: 0, want: null, bag: [], pp: -1, inp: -1, search: 0, moving: false, w: 'pistol', guns: ['pistol'], band: BAND.start, thr: { ...START_THROW }, ammo: PLAYER.ammo, rage: 0, fury: 0, rt: 0, rv: 0, tcd: 0, ping: 0 });
  restock(s, 0);
  for (let i = 0; i < NEST.n; i++) nest(s);
  scatter(s, FIND.n); roam(s); stranger(s); stranger(s);
  s.next = forecast(s, 1);
  return s;
}

// Tiles: 0 grass, 1 dirt, 2 road, 3 trees. The places to loot sit in a ring around the camp, each at the end of a road.
function genMap(s) {
  const m = s.map, types = Object.keys(POI), list = [...types, types[Math.floor(rnd(s) * types.length)], types[Math.floor(rnd(s) * types.length)]];
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1));[list[i], list[j]] = [list[j], list[i]]; }
  const off = rnd(s) * 6.283;
  list.forEach((type, i) => {
    // Each place is a whole house standing in the world, door at the bottom: well out of sight of the camp, and clear of the others.
    let tx = 0, ty = 0;
    for (let k = 0; k < 40; k++) {
      const a = off + (i + (rnd(s) - .5) * .5) * 6.283 / list.length, d = 27 + rnd(s) * 33 + k * .4;
      tx = clamp(Math.round(C + Math.cos(a) * d), 8, N - 9); ty = clamp(Math.round(C + Math.sin(a) * d) + 6, IH + 2, N - 4);
      if (!s.pois.some(q => Math.abs(q.tx - tx) < IW + 12 && Math.abs(q.ty - ty) < IH + 12)) break;
    }
    const p = { type, tx, ty, ox: tx - 5, oy: ty - IH + 1, x: tx * T + 8, y: ty * T + 8, crates: [], surv: 0, part: 0, zin: [] };
    makeRoom(p, (s.seed ^ Math.imul(i + 1, 0x9e3779b1)) | 0);
    s.pois.push(p);
    for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) s.roof[p.ox + x + (p.oy + y) * N] = i + 1;
    paint(s, p);
  });
  const idx = s.pois.map((p, i) => i);                   // three of the places hold a part of the radio
  for (let k = 0; k < RADIO.parts; k++) s.pois[idx.splice(Math.floor(rnd(s) * idx.length), 1)[0]].part = 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (hyp(x + .5 - C, y + .5 - C) < 5.6) m[x + y * N] = 1;
  for (const p of s.pois) pave(s, p);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (m[x + y * N] || hyp(x + .5 - C, y + .5 - C) < BUILD_R + 1.5 || rnd(s) > REGION[Math.max(0, region(s, x * T + 8, y * T + 8))].trees) continue;
    if (!s.pois.some(p => x >= p.ox - 1 && x <= p.ox + IW && y >= p.oy - 1 && y <= p.ty + 2)) m[x + y * N] = 3;
  }
}

// A road from the camp to the ground in front of a door: round every house, straight where it can be, and along
// a road that is already there rather than beside it.
function pave(s, p) {
  const m = s.map, goal = p.tx + (p.ty + 1) * N, start = C + C * N, D = [1, -1, N, -N];
  const cost = new Float64Array(N * N * 4).fill(1e9), from = new Int32Array(N * N * 4).fill(-1), heap = [];
  const push = (k, c) => { let i = heap.push([c, k]) - 1; while (i > 0) { const q = (i - 1) >> 1; if (heap[q][0] <= c) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let q = i * 2 + 1; if (q >= heap.length) break; if (q + 1 < heap.length && heap[q + 1][0] < heap[q][0]) q++; if (heap[i][0] <= heap[q][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } } return top; };
  for (let d = 0; d < 4; d++) { cost[start * 4 + d] = 0; push(start * 4 + d, 0); }
  while (heap.length) {
    const [c0, cur] = pop(), i = cur >> 2, d0 = cur & 3;
    if (c0 > cost[cur]) continue;
    if (i === goal) { for (let c = cur; c >= 0; c = from[c]) m[c >> 2] = 2; return; }
    for (let d = 0; d < 4; d++) {
      const j = i + D[d], x = j % N, y = j / N | 0;
      if (x < 2 || y < 2 || x > N - 3 || y > N - 3 || Math.abs(x - i % N) > 1 || s.roof[j]) continue;
      const side = j !== goal && (s.roof[j - 1] || s.roof[j + 1] || s.roof[j - N] || s.roof[j + N]) ? 3 : 0;      // not hugging a wall
      const c = c0 + (m[j] === 2 ? .3 : 1) + (d === d0 ? 0 : 1.6) + side, k = j * 4 + d;
      if (c < cost[k]) { cost[k] = c; from[k] = cur; push(k, c); }
    }
  }
}
// Which quarter of the country a spot is in, or -1 for the camp and the ground around it.
export function region(s, x, y) {
  if (hyp(x - HQX, y - HQY) < 13 * T) return -1;
  return Math.floor((Math.atan2(y - HQY, x - HQX) + 6.2832 + (s.seed % 628) / 100) / 1.5708) % 4;
}
// A spot out in the open, at least `far` tiles from the camp and not in a house. Null when it cannot find one.
function open(s, far, away = 0) {
  for (let k = 0; k < 30; k++) {
    const tx = 3 + Math.floor(rnd(s) * (N - 6)), ty = 3 + Math.floor(rnd(s) * (N - 6)), i = tx + ty * N, x = tx * T + 8, y = ty * T + 8;
    if (hyp(tx - C, ty - C) < far || s.roof[i] || s.sol[i] || s.grid[i]) continue;
    if (away && s.ps.some(a => hyp(a.x - x, a.y - y) < away)) continue;
    return [x, y];
  }
  return null;
}
// Small things lying about: a tin, a few rounds, a bandage. Walk over one and it is yours.
function scatter(s, n) {
  for (let k = 0; k < n; k++) { const at = open(s, 14); if (at) s.finds.push({ id: s.id++, x: at[0] + (rnd(s) - .5) * 8, y: at[1] + (rnd(s) - .5) * 8, k: weighted(s, REGION[region(s, at[0], at[1])].find) }); }
}
// The ones that wander the country all day, more of them as the days go by.
function roam(s) {
  const want = Math.min(ROAM.max, ROAM.base + ROAM.round * s.round), mul = 1 + .08 * Math.max(0, s.round - 1);
  for (let k = s.zs.reduce((n, z) => n + (z.lurk === 99 ? 1 : 0), 0); k < want; k++) {
    const at = open(s, 19, 170); if (!at) continue;
    const r = region(s, at[0], at[1]); if (rnd(s) > REGION[r].roam / 1.5) continue;
    const pack = 1 + Math.floor(rnd(s) * Math.min(5, 2.2 + s.round * .4));      // they drift about in packs
    for (let j = 0; j < pack && k < want; j++, k++) spawn(s, j === 0 && s.round >= 1 && rnd(s) < .3 ? 'screamer' : r === 0 && rnd(s) < .3 ? 'dog' : s.round >= 2 && rnd(s) < .25 ? 'runner' : 'walker', at[0] + (rnd(s) - .5) * 44, at[1] + (rnd(s) - .5) * 44, mul, 99);
    k--;
  }
}
// A nest: one to a quarter of the country, well away from the camp and the places, with a few of them standing
// round it. It does not move. While it stands every night is bigger; kill it and the gears in it are yours.
export const nests = s => s.zs.reduce((n, z) => n + (z.type === 'nest' && z.hp > 0 ? 1 : 0), 0);
export const nestMul = s => NEST.base + NEST.each * nests(s);
function nest(s) {
  for (let k = 0; k < 60; k++) {
    const at = open(s, NEST.far, 200); if (!at) continue;
    const [x, y] = at, r = region(s, x, y);
    if (s.map[(x / T | 0) + (y / T | 0) * N] === 2 || s.pois.some(p => hyp(p.x - x, p.y - 96 - y) < 15 * T)) continue;
    if (s.zs.some(z => z.type === 'nest' && ((k < 40 && region(s, z.x, z.y) === r) || hyp(z.x - x, z.y - y) < 420))) continue;
    const mul = 1 + .08 * Math.max(0, s.round - 1);
    spawn(s, 'nest', x, y, 1 + .25 * Math.floor(s.round / 5), 98);
    for (let j = 0; j < NEST.guards + Math.min(3, Math.floor(s.round / 4)); j++) spawn(s, s.round >= 3 && rnd(s) < .3 ? 'runner' : 'walker', x + (rnd(s) - .5) * 50, y + (rnd(s) - .5) * 40, mul, 98);
    return true;
  }
  return false;
}
// Something on a parachute, somewhere out there, gone by dark. Every wanderer that saw it come down is on its way.
function drop(s) {
  const at = open(s, DROP.far, 110); if (!at) return;
  const [x, y] = at, mul = 1 + .08 * Math.max(0, s.round - 1);
  s.finds.push({ id: s.id++, x, y, k: 'drop' });
  for (const q of s.zs) if (q.lurk === 99 && !q.hunt && hyp(q.x - x, q.y - y) < DROP.hear) { q.wx = x + (rnd(s) - .5) * 60; q.wy = y + (rnd(s) - .5) * 60; q.wt = s.t + 70; q.heard = s.t + 25; }
  for (let j = 0; j < Math.min(8, DROP.pack + Math.floor(s.round / 2)); j++) { const z = spawn(s, s.round >= 2 && rnd(s) < .25 ? 'runner' : 'walker', x + (rnd(s) - .5) * 70, y + (rnd(s) - .5) * 70, mul, 99); z.wx = z.x; z.wy = z.y; z.wt = s.t + DAY.secs; }
  s.ev.push({ k: 'drop', x, y });
}
// Somebody alone out there. Walk up and they come along; get them to the camp and they stay.
function stranger(s) { const at = open(s, 17, 120); if (at) s.fol.push({ id: s.id++, x: at[0], y: at[1], to: -1, ride: 0, dir: 1, moving: false }); }
function folk(s) {
  if (!s.fol.length) return;
  for (const f of s.fol) {
    f.moving = false;
    const a = f.to >= 0 ? s.ps[f.to] : null;
    if (!a) { const m = s.ps.find(q => !q.gone && q.st === 'foot' && hyp(q.x - f.x, q.y - f.y) < 22); if (m) { f.to = m.id; s.ev.push({ k: 'met', x: f.x, y: f.y, by: m.id }); } continue; }
    const dx = a.x - f.x, dy = a.y - f.y, l = hyp(dx, dy);
    if (a.gone || a.st === 'down' || l > 260) { f.to = -1; f.ride = 0; s.ev.push({ k: 'lost', x: f.x, y: f.y, by: a.id }); continue; }
    f.ride = a.st === 'car' && l < 44 ? 1 : 0;
    if (f.ride) { f.x = a.x; f.y = a.y; }
    else if (l > 15) { f.moving = shove(s, f, dx / l * PLAYER.spd * 1.05 * DT, dy / l * PLAYER.spd * 1.05 * DT) > .1; if (Math.abs(dx) > 1) f.dir = dx > 0 ? 1 : -1; }
    if (hyp(f.x - HQX, f.y - HQY) < BENCH_R) { f.done = 1; s.surv++; s.ev.push({ k: 'joined', x: f.x, y: f.y, by: a.id }); }
  }
  if (s.fol.some(f => f.done)) s.fol = s.fol.filter(f => !f.done);
}

// ---- inside a place: a few rooms behind one door. Tiles: 0 floor, 1 wall, 2 furniture. ----
// The rooms stand in the world itself, at (ox, oy): these turn a room tile into a spot on the map and back.
const wx = (p, i) => (p.ox + i % IW) * T + 8, wy = (p, i) => (p.oy + (i / IW | 0)) * T + 8;
export const room = (p, x, y) => { const tx = Math.floor(x / T) - p.ox, ty = Math.floor(y / T) - p.oy; return tx >= 0 && ty >= 0 && tx < IW && ty < IH ? tx + ty * IW : -1; };
export const within = (s, x, y) => s.roof[clamp(x / T | 0, 0, N - 1) + clamp(y / T | 0, 0, N - 1) * N] - 1;      // which place a spot is inside, or -1
export function paint(s, p) {                                 // its walls, its door and the crates standing in it, as the world sees them
  for (let i = 0; i < IW * IH; i++) s.sol[p.ox + i % IW + (p.oy + (i / IW | 0)) * N] = i === DOOR ? 3 : p.tiles[i] ? 1 : 0;
  for (const c of p.crates) s.sol[p.ox + c.x + (p.oy + c.y) * N] = 2;
}
const crateAt = (p, i) => p.crates.find(c => c.x + c.y * IW === i);
function reach(p, from, goal, t = p.tiles) {          // steps from one tile to the first that `goal` accepts
  const prev = new Int16Array(IW * IH).fill(-1), q = [from];
  prev[from] = from;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    if (goal(i)) { const path = []; for (let k = i; k !== from; k = prev[k]) path.unshift(k); return path; }
    for (const d of [-IW, IW, -1, 1]) { const j = i + d; if (j < 0 || j >= IW * IH || prev[j] >= 0 || t[j] || (p.crates.length && crateAt(p, j))) continue; prev[j] = i; q.push(j); }
  }
  return null;
}
export function los(p, a, b) {                         // can one tile see another? Only walls are in the way.
  let x0 = a % IW, y0 = a / IW | 0; const x1 = b % IW, y1 = b / IW | 0, dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  for (let err = dx - dy; x0 !== x1 || y0 !== y1;) { const e2 = 2 * err; if (e2 > -dy) { err -= dy; x0 += sx; } if (e2 < dx) { err += dx; y0 += sy; } if ((x0 !== x1 || y0 !== y1) && p.tiles[x0 + y0 * IW] === 1) return false; }
  return true;
}
function makeRoom(p, seed) {
  let a = seed; const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, ri = n => Math.floor(r() * n);
  const t = p.tiles = new Uint8Array(IW * IH), front = DOOR - IW;
  for (let y = 0; y < IH; y++) for (let x = 0; x < IW; x++) if (!x || !y || x === IW - 1 || y === IH - 1) t[x + y * IW] = 1;
  t[DOOR] = 0;
  const wallH = (y, gap, x0 = 1, x1 = IW - 1) => { for (let x = x0; x < x1; x++) if (x !== gap) t[x + y * IW] = 1; };
  const wallV = (x, gap, y0, y1) => { for (let y = y0; y < y1; y++) if (y !== gap) t[x + y * IW] = 1; };
  const k = p.type; let hy = 4 + ri(3);
  if (k === 'market' || k === 'hardware') { hy = 3; wallH(hy, 1 + ri(IW - 2)); }                         // one big hall, a storeroom at the back
  else if (k === 'gunshop') { hy = 4; wallH(hy, 2 + ri(IW - 4)); wallV(5, 1 + ri(3), 1, hy); }           // the shop, and two locked rooms behind it
  else if (k === 'gas') { hy = 4; wallH(hy, 7 + ri(2), 6, IW - 1); wallV(6, 1 + ri(3), 1, hy); }         // a small shop with an office in the corner
  else {                                                                                                // clinic, checkpoint: rooms off a hall
    const vx = 3 + ri(5); wallH(hy, 1 + ri(IW - 2)); wallV(vx, 1 + ri(hy - 1), 1, hy);
    if (k === 'clinic' || r() < .5) { const lx = [3, 4, 6, 7][ri(4)]; wallV(lx, hy + 1 + ri(IH - hy - 2), hy + 1, IH - 1); }
  }
  // everything on the floor must stay reachable from the door, with every container spot (3) in the way
  const fine = () => { const seen = new Set([DOOR]), q = [DOOR]; for (let h = 0; h < q.length; h++) for (const d of [-IW, IW, -1, 1]) { const j = q[h] + d; if (j >= 0 && j < IW * IH && !seen.has(j)) { if (t[j] === 0) q.push(j); if (t[j] === 0 || t[j] === 3) seen.add(j); } } for (let i = 0; i < IW * IH; i++) if ((t[i] === 0 || t[i] === 3) && !seen.has(i)) return false; return true; };
  if (!fine()) for (let i = 0; i < IW * IH; i++) { const x = i % IW, y = i / IW | 0; if (x && y && x < IW - 1 && y < IH - 1) t[i] = 0; }   // a sealed room: knock the inner walls out
  const nearWall = i => [-IW, IW, -1, 1].some(d => t[i + d] === 1), free = () => { const i = 1 + ri(IW - 2) + (1 + ri(IH - 2)) * IW; return t[i] === 0 && i !== front ? i : -1; };
  const F = (x, y) => { const i = x + y * IW; if (t[i] === 0 && i !== front) { t[i] = 2; if (!fine()) t[i] = 0; } };
  const walls = n => { for (let j = 0; j < n; j++) { const i = free(); if (i >= 0 && nearWall(i)) F(i % IW, i / IW | 0); } };
  if (k === 'market') { for (const x of [2, 4, 6, 8]) for (let y = 5; y <= 9; y++) if (y !== 7) F(x, y); walls(4); }                    // aisles of shelves
  else if (k === 'hardware') { for (const y of [5, 7, 9]) for (let x = 2; x <= 8; x++) if (x !== 5) F(x, y); walls(4); }               // long racks across
  else if (k === 'gunshop') { const gap = r() < .5 ? 1 : IW - 2; for (let x = 1; x < IW - 1; x++) if (x !== gap) F(x, 8); for (const x of [1, IW - 2]) for (const y of [5, 6]) F(x, y); walls(6); }      // a counter, racks on the walls
  else if (k === 'gas') { for (let x = 1; x <= 3; x++) F(x, 9); for (const x of [2, 4]) for (let y = 5; y <= 7; y++) F(x, y); for (let y = 6; y <= 9; y++) F(8, y); walls(4); }      // the till by the door, short shelves
  else if (k === 'military') { for (let x = 3; x <= 7; x++) if (x !== 5) F(x, IH - 4); walls(12); }                                   // sandbags facing the door, bunks and lockers
  else walls(14);                                                                                                                     // beds and cabinets along the walls
  p.spots = [];
  for (let k = 0; k < 200 && p.spots.length < 12; k++) { const i = free(); if (i < 0) continue; t[i] = 3; if (fine()) p.spots.push(i); else t[i] = 0; }
  for (const i of p.spots) t[i] = 0;
  const far = []; for (let i = 0; i < IW * IH; i++) if (t[i] === 0 && !p.spots.includes(i) && (i / IW | 0) < hy) far.push(i);
  p.sv = far.length ? far[ri(far.length)] : front;
  p.ps = p.spots.slice().sort((a, b) => (a / IW | 0) - (b / IW | 0) || Math.abs(b % IW - 5) - Math.abs(a % IW - 5))[0];   // where a radio part would be: as far in as it gets
}

// Fill every place with crates and zombies, post a lurker or two outside, and put a survivor or two out there.
function restock(s, tier) {
  const mul = 1 + .08 * Math.max(0, s.round - 1);
  s.pois.forEach((p, i) => {
    const d = POI[p.type], spots = p.spots.filter(j => !p.part || j !== p.ps), n0 = p.part === 1 ? 1 : 0;
    for (let k = spots.length - 1; k > 0; k--) { const j = Math.floor(rnd(s) * (k + 1));[spots[k], spots[j]] = [spots[j], spots[k]]; }
    p.crates = n0 ? [{ k: 'part', x: p.ps % IW, y: p.ps / IW | 0 }] : []; p.surv = 0;
    for (let k = 0; k < Math.min(spots.length, d.n + Math.min(3, tier)); k++) p.crates.push({ k: weighted(s, d.loot), x: spots[k] % IW, y: spots[k] / IW | 0 });
    if (p.crates.length > n0 && rnd(s) < (p.type === 'gunshop' ? 1 : p.type === 'military' ? .6 : .15)) p.crates[n0].k = 'w';          // a weapon somebody left behind
    if (p.crates.length > n0 + 1 && rnd(s) < .35) p.crates[n0 + 1].k = 'thr';
    if (p.crates.length > n0 + 2 && !p.crates.some(c => c.k === 'gear')) p.crates[p.crates.length - 1].k = 'gear';      // every place has gears in it somewhere
    paint(s, p);
    const floor = []; for (let j = 0; j < IW * IH; j++) if (!p.tiles[j] && !crateAt(p, j) && (j / IW | 0) < IH - 5) floor.push(j);
    for (let k = p.zin.length; k < Math.min(7, 2 + tier + (d.guards ? 2 : 0)) && floor.length; k++) {
      const j = floor[Math.floor(rnd(s) * floor.length)], type = tier >= 2 && rnd(s) < .3 ? 'dog' : tier >= 1 && rnd(s) < .3 ? 'runner' : tier >= 3 && rnd(s) < .2 ? 'brute' : 'walker', hp = ZOM[type].hp * mul;
      p.zin.push({ id: s.id++, type, in: true, x: wx(p, j), y: wy(p, j), hp, max: hp, cd: 0, rp: 0, path: [], awake: false, dir: 1 });
    }
    if (n0 && floor.length && !p.zin.some(z => z.type === 'warden')) {                     // and something big stands over the radio part
      const far = j => hyp(j % IW - p.ps % IW, (j / IW | 0) - (p.ps / IW | 0)), j = floor.reduce((a, b) => far(b) < far(a) ? b : a), hp = ZOM.warden.hp * mul;
      p.zin.push({ id: s.id++, type: 'warden', in: true, x: wx(p, j), y: wy(p, j), hp, max: hp, cd: 0, rp: 0, path: [], awake: false, dir: 1 });
    }
    const have = s.zs.filter(z => z.lurk === i).length, want = Math.min(4, (1 + (tier >= 2 ? 1 : 0)) * (d.guards || 1));
    for (let k = have; k < want; k++) spawn(s, tier >= 2 && rnd(s) < .35 ? 'dog' : rnd(s) < .25 ? 'runner' : 'walker', p.x + (rnd(s) - .5) * 56, p.y + 16 + rnd(s) * 20, mul, i);
  });
  for (let k = 0; k < (tier ? 2 : 1); k++) s.pois[Math.floor(rnd(s) * s.pois.length)].surv++;
}

// A radio part that was being carried is back where it was found.
function dropPart(s, i) {
  const p = s.pois[i];
  if (p.part === 2) { p.part = 1; p.crates.unshift({ k: 'part', x: p.ps % IW, y: p.ps / IW | 0 }); paint(s, p); }
}
function wound(s, a, d) { if (!a.bleed && rnd(s) < (d.dmg >= 12 ? WOUND.hard : WOUND.chance)) { a.bleed = 1; s.ev.push({ k: 'bleed', by: a.id, x: a.x, y: a.y }); } }
// A campfire lights what comes near it, and whoever sits by it mends.
function fires(s) {
  const wet = s.wx === 'storm' ? .6 : 1;
  for (const b of s.blds) {
    if (b.type !== 'fire' || b.site) continue;
    const d = BUILD.fire;
    if (s.night > .3) for (const z of s.zs) if (hyp(z.x - b.x, z.y - b.y) < d.light * wet) z.lit = Math.max(z.lit, .3);
    for (const a of s.ps) if (a.st === 'foot' && !a.gone && hyp(a.x - b.x, a.y - b.y) < d.warm) { a.bleed = 0; if (!a.moving) a.hp = Math.min(a.max, a.hp + d.heal * DT); }
  }
}
// Kills in a row fill a player's rage bar; when it is full they go wild for a few seconds.
function credit(s, by, boss) {
  const a = s.ps[by]; if (!a) return;
  a.rt = RAGE.hold;
  if (a.fury > 0) { a.fury = Math.min(RAGE.secs, a.fury + .5); return; }
  a.rage += boss ? 1 : RAGE.kill;
  if (a.rage >= 1) { a.rage = 0; a.fury = RAGE.secs; s.ev.push({ k: 'rage', by, x: a.x, y: a.y }); }
}
// The pack: a weapon or a loot crate takes a slot each, and so does every three (or part of three) of one small thing.
export const used = a => a.guns.length + a.bag.length + Math.ceil(a.band / PLAYER.stack) + Object.keys(THROW).reduce((n, k) => n + Math.ceil((a.thr[k] || 0) / PLAYER.stack), 0);
const count = (a, k) => k === 'band' ? a.band : a.thr[k] || 0;
export const slots = s => PLAYER.slots + (s.kit.frame ? KIT.frame.slots : 0);      // pack frames make every pack bigger
export const fits = (a, k, cap = PLAYER.slots) => k in WEAPON ? !a.guns.includes(k) && used(a) < cap : count(a, k) % PLAYER.stack !== 0 || used(a) < cap;
const tough = s => s.kit.vest ? KIT.vest.dmg : 1;
const bump = (o, k, n) => { if (k === 'band') o.band += n; else o.thr[k] = (o.thr[k] || 0) + n; };
// Small things go in the pack while there is room; what does not fit is sent to the stash at the bunker.
function give(s, a, k, n) { let got = 0; for (; n > 0; n--) { if (fits(a, k, slots(s))) { bump(a, k, 1); got++; } else bump(s, k, 1); } return got; }
// What a player standing beside it gets out of a crate, or the survivor who comes along. False when the bag is full.
function take(s, pi, a, cr) {
  const p = s.pois[pi], k = cr ? cr.k : 'surv', now = k === 'w' || k === 'thr' || k === 'band', wt = k === 'part' ? RADIO.weight : 1;      // weapons and things to throw are taken in hand, not in the bag
  if (!now && (k === 'part' ? a.bag.length > 0 : used(a) + wt > slots(s))) { s.ev.push({ k: 'full', by: a.id, part: k === 'part' }); return false; }
  const x = cr ? (p.ox + cr.x) * T + 8 : wx(p, p.sv), y = cr ? (p.oy + cr.y) * T + 8 : wy(p, p.sv);
  let kind = k, name = '';
  if (cr) { p.crates.splice(p.crates.indexOf(cr), 1); s.sol[p.ox + cr.x + (p.oy + cr.y) * N] = 0; } else p.surv--;
  s.scav[sideOf(p)]++;
  if (k === 'w') {
    const list = Object.keys(WEAPON).filter(w => !s.own[w]), w = list[Math.floor(rnd(s) * list.length)];
    if (!w) { kind = 'ammo'; a.ammo += CRATE.ammo; } else { s.own[w] = 1; name = WEAPON[w].name; if (fits(a, w, slots(s))) { a.guns.push(w); if (a.w === 'pistol') a.w = w; } }
  } else if (k === 'band') { give(s, a, 'band', 2); name = '2 BANDAGES'; }
  else if (k === 'thr') { const t = Object.keys(THROW)[Math.floor(rnd(s) * 3)]; give(s, a, t, 2); name = '2 ' + THROW[t].name + 'S'; }
  else if (k === 'part') { p.part = 2; a.pp = pi; a.bag.push('part', '+', '+', '+'); for (const z of p.zin) z.awake = true; s.ev.push({ k: 'alarm', by: a.id, guard: p.zin.some(z => z.type === 'warden') }); }
  else a.bag.push(k);
  s.ev.push({ k: 'loot', x, y, kind, name, by: a.id });
  return true;
}
// Whoever walks through a door is inside: no other screen, the same sticks. What lurks there wakes when it sees
// them and comes round the walls; a crate is searched by standing still beside it.
function indoors(s) {
  for (const a of s.ps) a.inp = a.st === 'foot' || a.st === 'down' ? within(s, a.x, a.y) : -1;
  s.pois.forEach((p, pi) => {
    const who = s.ps.filter(a => a.inp === pi && a.st === 'foot' && !a.gone);
    if (p.zin.some(z => z.hp <= 0)) p.zin = p.zin.filter(z => z.hp > 0);
    for (const a of who) {
      const cr = a.moving ? null : p.crates.find(c => hyp((p.ox + c.x) * T + 8 - a.x, (p.oy + c.y) * T + 8 - a.y) < 23);
      const sv = !cr && !a.moving && p.surv > 0 && hyp(wx(p, p.sv) - a.x, wy(p, p.sv) - a.y) < 23;
      if (a.search < 0) a.search = Math.min(0, a.search + DT);
      else if (cr || sv) { a.search += DT; if (a.search >= .7) a.search = take(s, pi, a, cr) ? 0 : -2.5; }
      else a.search = 0;
    }
    if (!who.length) return;
    for (const z of p.zin) {
      z.cd -= DT; z.rp -= DT;
      const zt = room(p, z.x, z.y); if (zt < 0) continue;
      let me = null, l = 1e9;
      for (const a of who) { const d = hyp(z.x - a.x, z.y - a.y); if (d < l && (z.awake || (d < (a.quiet ? 46 : 84) && los(p, zt, room(p, a.x, a.y))))) { l = d; me = a; } }
      if (!me) continue;
      if (!z.awake) { z.awake = true; s.ev.push({ k: 'growl', x: z.x, y: z.y }); }
      const d = ZOM[z.type], mt = room(p, me.x, me.y);
      if (l < 13) { if (z.cd <= 0) { z.cd = 1 / d.rate; me.hp -= d.dmg * .7 * tough(s); s.ev.push({ k: 'phit', x: me.x, y: me.y, by: me.id }); wound(s, me, d); } continue; }
      if (z.rp <= 0) { z.rp = .35; z.path = zt === mt ? [] : reach(p, zt, i => i === mt) || []; }
      const n = z.path[0], tx = n == null ? me.x : wx(p, n), ty = n == null ? me.y : wy(p, n), dx = tx - z.x, dy = ty - z.y, dl = hyp(dx, dy), mv = Math.min(40, d.spd * 1.3) * DT;
      if (dl <= mv) { z.x = tx; z.y = ty; z.path.shift(); } else { z.x += dx / dl * mv; z.y += dy / dl * mv; if (Math.abs(dx) > 1) z.dir = dx > 0 ? 1 : -1; }
    }
  });
}
// A bag carried up to the truck goes in the back, as far as there is room.
function stow(s, a, c) {
  let n = 0;
  while (a.bag.length) { const wt = a.bag[0] === 'part' ? RADIO.weight : 1; if (c.cargo.length + wt > c.cap) break; c.cargo.push(...a.bag.splice(0, wt)); n++; }
  if (n) s.ev.push({ k: 'stow', by: a.id, n, left: a.bag.length });
}
function put(s, type, tx, ty) {
  const d = BUILD[type], b = { type, lv: 0, hp: d.hp[0], max: d.hp[0], tx, ty, x: tx * T + 8, y: ty * T + 8, cd: 0, a: -1.57, fire: 0, site: s.quick ? 0 : d.secs, upw: 0 };
  s.grid[tx + ty * N] = b; s.blds.push(b); s.dirty = true;
  return b;
}
const raise = (s, b) => { const d = BUILD[b.type]; b.lv++; b.max = d.hp[b.lv]; b.hp = b.max; s.dirty = true; s.ev.push({ k: 'up', x: b.x, y: b.y }); };
// Nothing puts itself up: somebody has to stand by it, one job at a time each, the nearest first.
function works(s) {
  if (!s.blds.some(b => b.site || b.upw)) return;
  for (const a of s.ps) {
    if (a.gone || a.st !== 'foot') continue;
    let b = null, bd = PLAYER.work;
    for (const o of s.blds) if (o.site || o.upw) { const l = hyp(o.x - a.x, o.y - a.y); if (l < bd) { bd = l; b = o; } }
    if (!b) continue;
    a.fix = s.t;
    if (b.site) { b.site = Math.max(0, b.site - DT); if (!b.site) { s.dirty = true; s.ev.push({ k: 'done', x: b.x, y: b.y, type: b.type, by: a.id }); opened(s, b); } }
    else { b.upw = Math.max(0, b.upw - DT); if (!b.upw) raise(s, b); }
  }
}
// Where the truck lives: on the apron in front of the garage, or by the bunker while there is no garage.
export const garageOf = s => s.blds.find(b => b.type === 'garage' && !b.site);
export const homeAt = s => { const b = garageOf(s); return b ? [b.x, b.y + 16] : [GX, GY]; };
const newCar = s => ({ x: homeAt(s)[0], y: homeAt(s)[1], a: 0, hp: CAR.hp, max: CAR.hp, fuel: CAR.tank, tank: CAR.tank, cap: CAR.cap, cargo: [], wp: [], at: -1, lt: 0, gcd: 0, cd: 0, slow: 0, wt: 0, by: -1, riders: [], state: 'home', up: { ram: 0, armor: 0, lights: 0, cargo: 0, tank: 0 } });
// A workshop or a garage that has just been finished: what it unlocks stays unlocked, whatever becomes of the building.
function opened(s, b) {
  if (b.type === 'shop' && !s.shop) { s.shop = 1; s.ev.push({ k: 'unlock', what: 'shop' }); }
  if (b.type === 'garage') s.ev.push({ k: 'unlock', what: 'garage' });
}
function unput(s, b) {
  s.grid[b.tx + b.ty * N] = null; s.blds.splice(s.blds.indexOf(b), 1); s.dirty = true;
}

function spawn(s, type, x, y, mul, lurk = -1, e = -1) {
  const d = ZOM[type];
  const z = { id: s.id++, type, x, y, hp: d.hp * mul, max: d.hp * mul, spd: d.spd * (.9 + rnd(s) * .2) * (1 + .008 * s.round), cd: 0, hitcd: 0, ox: (rnd(s) - .5) * 8, oy: (rnd(s) - .5) * 8, lit: 0, lurk, hx: x, hy: y, wx: x, wy: y, wt: 0, chase: false, dir: 1, e };
  s.zs.push(z);
  return z;
}

// ---- what the round to come looks like: its kind, the hour, the weather and where they come from ----
export function forecast(s, round) {
  if (s.radio === 1 && !s.endless) return { round, kind: 'final', night: .88, wx: 'clear', edges: [0, 1, 2, 3], why: '' };   // the radio calls everything in
  const m = round % 5, kind = m === 0 ? 'boss' : m === 1 && round > 1 ? 'scav' : 'wave';
  let night = kind === 'scav' ? .5 : m === 0 || m === 4 ? .8 : .58;      // they come after dark, every time; some nights have a moon
  if (round > 10 && night >= .8) night = .88;
  let wx = 'clear';
  if (round > 1 && rnd(s) < Math.min(.7, .1 + round * .04)) wx = (round >= 7 ? ['rain', 'fog', 'storm', 'fog'] : ['rain', 'fog'])[Math.floor(rnd(s) * (round >= 7 ? 4 : 2))];
  const n = kind === 'boss' ? (round >= 10 ? 2 : 1) : round < 4 ? 1 : round < 9 ? 2 : 3, all = [0, 1, 2, 3], edges = [];
  // The horde remembers: a wave comes back to the side where the last one got its teeth into something, and a
  // boss comes from the side the truck has been looting most.
  let first = -1, why = '';
  if (kind === 'boss') { const m = Math.max(...s.scav); if (m > 0) { first = s.scav.indexOf(m); why = 'scav'; } }
  else if (kind === 'wave' && s.mem >= 0) { first = s.mem; why = 'breach'; }
  if (first >= 0) edges.push(all.splice(first, 1)[0]);
  while (edges.length < n) edges.push(all.splice(Math.floor(rnd(s) * all.length), 1)[0]);
  return { round, kind, night, wx, edges, why };
}
export const todName = n => n >= .7 ? 'NIGHT' : n >= .3 ? 'DUSK' : 'DAY';
export const bossOf = round => BOSSES[(Math.max(1, Math.ceil(round / 5)) - 1) % BOSSES.length];
export const waveMul = s => NOISE.low + (NOISE.high - NOISE.low) * s.noise / 100;      // what the noise so far does to the next wave

function startRound(s) {
  const f = s.next, round = ++s.round, fin = f.kind === 'final', size = fin ? Math.max(round, 8) + 2 : round, mul = (1 + .08 * (size - 1)) * NIGHT.hp, q = s.q, nm = waveMul(s);
  const len = fin ? RADIO.secs : Math.min(NIGHT.max, NIGHT.secs + NIGHT.more * round);      // the night has a length, and morning does not come early
  s.kind = f.kind; s.night = f.night; s.wx = f.wx; s.edges = f.edges; s.phase = 'wave'; s.roundT = s.t; s.timer = len;
  if (s.finds.some(o => o.k === 'drop')) s.finds = s.finds.filter(o => o.k !== 'drop');      // what came down this morning and nobody fetched is gone
  scouts(s);
  let n = (6 + size * 3 + Math.floor(size * size * .09)) * NIGHT.mul;
  if (f.kind === 'scav') n *= .3;
  if (f.kind === 'boss') n *= .6;
  if (fin) { n *= 1.5; s.radio = 2; }
  n = Math.ceil(n * nm * nestMul(s) * (1 + .35 * (s.np - 1)));               // a loud camp draws more of them, and so does every nest left standing; more hands at the camp, more mouths at the wire
  const P = f.kind === 'scav' ? 1 : round < 3 && !fin ? 2 : NIGHT.pushes, gap = len * NIGHT.span / P, burst = f.kind === 'scav' ? len * .7 : Math.min(gap * .6, 10 + round);      // they come in pushes, with a breath between
  s.noise *= NOISE.keep;
  const w = { walker: 10 };
  if (size >= 2) w.runner = 2 + size * .4;
  if (size >= 4) w.dog = 1 + size * .35;
  if (size >= 6) w.brute = .5 + size * .15;
  if (size >= 3) w.bloater = .5 + size * .08;
  if (f.kind !== 'scav') { let k = 3 + round; for (const z of s.zs) if (k > 0 && z.lurk === 99 && hyp(z.x - HQX, z.y - HQY) < ROAM.join) { z.lurk = -1; z.hunt = false; k--; } }      // dark: the ones wandering near the camp come in with the rest
  for (let i = 0; i < n; i++) q.push({ t: s.t + 2 + (i % P) * gap + rnd(s) * burst, type: weighted(s, w), e: f.why === 'breach' && rnd(s) < .5 ? f.edges[0] : f.edges[Math.floor(rnd(s) * f.edges.length)], lat: (rnd(s) - .5) * 14, mul });
  if (f.kind === 'boss' || fin) {
    const tier = Math.max(1, Math.ceil(round / 5)), type = bossOf(round), bm = Math.pow(BOSS_GROW, tier - 1) * (1 + .3 * (s.np - 1)), e = f.edges[0], lat = (rnd(s) - .5) * 6, t = s.t + (fin ? 30 : 7);
    q.push({ t, type, e, lat, mul: bm });
    const pack = type === 'alpha' ? ['dog', 6 + 2 * tier] : type === 'colossus' ? ['brute', 2 + tier] : ['walker', 4 + 2 * tier];
    for (let i = 0; i < pack[1]; i++) q.push({ t: t + .4 + i * .35, type: pack[0], e, lat: lat + (rnd(s) - .5) * 5, mul });
    if (type === 'colossus') for (let i = 0; i < 6; i++) q.push({ t: t + 3 + i * .3, type: 'dog', e, lat: lat + (rnd(s) - .5) * 5, mul });
  }
  q.sort((a, b) => a.t - b.t);
  s.ev.push({ k: 'round', round, kind: f.kind, boss: f.kind === 'boss' ? ZOM[bossOf(round)].boss : '', loud: Math.round(nm * 100), why: f.why });
}

// The scouts come home at dusk with what they could carry, if they were out for the best part of the day.
function scouts(s) {
  const got = {}; let none = 0, n = 0;
  for (const m of s.crew) {
    if (m.job !== 'scout' || m.st !== 'ok' || (m.jt || 0) > s.dawn + (s.t - s.dawn) * (1 - SCOUT.day)) continue;
    n++;
    if (rnd(s) < SCOUT.miss) { none++; continue; }
    const k = weighted(s, SCOUT.loot); s.res[k] += SCOUT.got[k]; got[k] = (got[k] || 0) + SCOUT.got[k];
  }
  if (n) s.ev.push({ k: 'scout', got, none, n });
}
const jobs = (s, job) => s.crew.reduce((n, m) => n + (m.job === job && m.st === 'ok' ? 1 : 0), 0);
export const cooks = s => Math.min(CREW.cooks, jobs(s, 'cook'));
export const upkeep = s => Math.max(1, Math.ceil(s.surv * (1 - CREW.cook * cooks(s))));      // a cook makes the food go further
export const feastCost = s => 8 + 2 * s.surv;
export const rifles = s => Math.min(s.crew.length ? jobs(s, 'watch') : s.surv, Object.keys(s.own).length + 1);      // those on watch, if the camp has a weapon for them
// The gun in a player's hands, or the knife when there is nothing left to put in it. A box of ammo in the bag is
// broken open on the spot.
function gun(s, a, bag = a.bag) {
  const w = WEAPON[a.w] || WEAPON.pistol;
  if (!w.use || a.ammo >= w.use) { a.dry = false; return w; }
  const i = bag.indexOf('ammo');
  if (i >= 0) { bag.splice(i, 1); a.ammo += CRATE.ammo; a.dry = false; s.ev.push({ k: 'reload', by: a.id }); return w; }
  if (!a.dry) { a.dry = true; s.ev.push({ k: 'dry', by: a.id }); }
  return KNIFE;
}
const spend = (a, w) => { if (w.use) a.ammo = Math.max(0, a.ammo - w.use); };
export const atBench = (s, a) => a && ((a.st === 'foot' && hyp(a.x - HQX, a.y - HQY) < BENCH_R) || (a.st === 'car' && s.car && s.car.state === 'home'));
function refill(s, a) { const n = Math.min(PLAYER.ammo + (s.kit.pouch ? KIT.pouch.ammo : 0) - a.ammo, s.res.ammo); if (n > 0) { a.ammo += n; s.res.ammo -= n; } }
export const fireMul = s => (s.fed > 0 ? 1.15 : s.fed < 0 ? .75 : 1) * (s.feast ? 1.3 : 1);
export const repairMul = s => (s.fed > 0 ? 1.5 : s.fed < 0 ? .3 : 1) * (s.feast ? 2 : 1);
export const visMul = s => Math.max(.5, (1 - .4 * s.night * Math.min(1, Math.max(0, s.round - 1) / 4)) *      // the first nights are kind: eyes get used to the dark
  (s.wx === 'fog' ? .72 : s.wx === 'storm' ? .85 : s.wx === 'rain' ? .92 : 1));

function endRound(s) {
  const boss = s.kind === 'boss', cash = 6 + s.round * 2 + (boss ? 25 : 0), need = upkeep(s);      // what the people at the camp picked out of the wreckage
  s.res.scrap += cash; s.feast = false;
  let left = false;
  if (s.res.food >= need) { s.res.food -= need; s.fed = s.res.food >= need * 2 ? 1 : 0; }
  else { s.res.food = 0; s.fed = -1; if (s.surv > 1 && rnd(s) < .5) { s.surv--; left = true; } }
  if (boss) { restock(s, s.round / 5); if (nests(s) < NEST.n) nest(s); }      // and somewhere a nest has grown back
  s.ev.push({ k: 'clear', round: s.round, cash, boss, fed: s.fed, left });
  const m = Math.max(...s.breach); s.mem = m > 0 ? s.breach.indexOf(m) : -1; s.breach = [0, 0, 0, 0];
  scatter(s, Math.min(10, FIND.keep - s.finds.length)); roam(s); if (s.fol.length < 2 && s.round % 2 === 0) stranger(s);
  s.next = forecast(s, s.round + 1);
  s.phase = 'build'; s.timer = DAY.secs; s.dawn = s.t;
  drop(s);
}

// ---- paths: how far every tile is from the bunker. Walls can be chewed through, at a price, so zombies head
// for a gap if there is one and for the weakest stretch if there is not. ----
function flow(s) {
  s.dirty = false;
  const dist = s.flow, nxt = s.nxt, g = s.grid, hd = [], hi = [];
  dist.fill(1e9); nxt.fill(-1);
  const push = (d, i) => { let k = hd.length; hd.push(d); hi.push(i); while (k > 0) { const p = (k - 1) >> 1; if (hd[p] <= d) break; hd[k] = hd[p]; hi[k] = hi[p]; k = p; } hd[k] = d; hi[k] = i; };
  const pop = () => {
    const i0 = hi[0], d = hd.pop(), i = hi.pop(), n = hd.length;
    if (n) { let k = 0; for (; ;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && hd[c + 1] < hd[c]) c++; if (hd[c] >= d) break; hd[k] = hd[c]; hi[k] = hi[c]; k = c; } hd[k] = d; hi[k] = i; }
    return i0;
  };
  for (let i = 0; i < N * N; i++) if (g[i] === HQ) { dist[i] = 0; push(0, i); }
  while (hd.length) {
    const d = hd[0], i = pop();
    if (d > dist[i]) continue;
    const x = i % N, y = i / N | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      if (dx && dy && (blocks(g[nx + y * N]) || blocks(g[x + ny * N]))) continue;
      const j = nx + ny * N; if (s.roof[j]) continue;      // the horde goes round a house, not through it
      const b = g[j], c = (dx && dy ? 1.41 : 1) + (blocks(b) ? 4 + b.hp / 8 : b && b.type === 'wire' ? 1.5 : 0);
      const nd = Math.fround(d + c);                   // dist holds 32-bit numbers: compare like with like, or a tile is queued again and again
      if (nd < dist[j]) { dist[j] = nd; nxt[j] = i; push(nd, j); }
    }
  }
}

// `by` is the player whose hand it was, if it was one. What it was worth falls to the ground as scrap, which
// somebody has to go out and pick up before it is gone.
function hurt(s, z, dmg, by) {
  if (z.hp <= 0) return;
  z.hp -= dmg;
  if (z.hp > 0) return;
  const d = ZOM[z.type], c = d.drop, n = d.boss ? 6 : 1;
  s.kills++;
  for (let i = 0; i < n; i++) s.coins.push({ id: s.id++, x: clamp(z.x + (n > 1 ? (rnd(s) - .5) * 30 : 0), 4, W - 4), y: clamp(z.y + (n > 1 ? (rnd(s) - .5) * 30 : 0), 4, W - 4), v: Math.ceil(c / n), t: COIN.secs + (n > 1 ? 6 : 0) });
  if (s.coins.length > 140) s.coins.splice(0, s.coins.length - 140);
  if (by != null) credit(s, by, !!d.boss);
  if (d.gear) { s.res.gear += d.gear; s.ev.push({ k: 'nest', x: z.x, y: z.y, n: d.gear, left: nests(s), by }); }      // a nest burnt out: what was in it, and smaller nights from now on
  else if (d.boss) s.res.gear += 2;
  s.ev.push({ k: 'die', x: z.x, y: z.y, type: z.type, boss: !!d.boss, c, by });
  if (d.burst) (s.pops ||= []).push({ x: z.x, y: z.y, by });
}
// A bloater that has died goes off: whatever stands close is caught in it, theirs and yours.
function pops(s) {
  if (!s.pops || !s.pops.length) return;
  const b = ZOM.bloater.burst, all = s.pops; s.pops = [];
  for (const o of all) {
    s.ev.push({ k: 'burst', x: o.x, y: o.y });
    for (const z of s.zs) if (z.hp > 0 && hyp(z.x - o.x, z.y - o.y) < b.rad + ZOM[z.type].r) hurt(s, z, b.dmg * (ZOM[z.type].boss ? .3 : 1), o.by);
    for (const a of s.ps) if (a.st === 'foot' && hyp(a.x - o.x, a.y - o.y) < b.rad) { a.hp -= b.dmg * .5 * tough(s); s.ev.push({ k: 'phit', x: a.x, y: a.y, by: a.id }); }
    for (const q of s.blds.slice()) if (!q.site && hyp(q.x - o.x, q.y - o.y) < b.rad) hitBld(s, q, b.dmg * .5);
  }
}
function boom(s, x, y, rad, dmg) {
  for (const z of s.zs) if (hyp(z.x - x, z.y - y) < rad + ZOM[z.type].r) hurt(s, z, dmg);
  loud(s, NOISE.boom); s.ev.push({ k: 'boom', x, y });
}
function hitBld(s, b, dmg) {
  b.hp -= dmg;
  s.ev.push({ k: 'bhit', x: b.x, y: b.y });
  if (b.hp <= 0) { unput(s, b); s.ev.push({ k: 'broke', x: b.x, y: b.y, type: b.type }); }
}

function zombies(s) {
  pops(s);
  const car = s.car && s.car.state === 'out' ? s.car : null, g = s.grid, lures = s.fld.filter(o => o.k === 'decoy');
  for (const z of s.zs) {
    if (z.hp <= 0) continue;
    const d = ZOM[z.type];
    z.lit = Math.max(0, z.lit - DT); z.cd -= DT; z.hitcd -= DT;
    if (d.still) continue;                               // a nest goes nowhere
    let spd = z.spd, tx = HQX, ty = HQY, atk = null, direct = false;
    const i = clamp(z.x / T | 0, 0, N - 1) + clamp(z.y / T | 0, 0, N - 1) * N, b = g[i];
    if (b && b.type === 'wire' && !b.site) {
      spd *= d.wire; hurt(s, z, (d.cut || 1) * (2 + b.lv * 2) * DT);
      b.hp -= 2.2 * DT; if (b.hp <= 0) { unput(s, b); s.ev.push({ k: 'broke', x: b.x, y: b.y, type: 'wire' }); }
      if (z.hp <= 0) continue;
    } else if (b && b.type === 'mine' && !b.site) { unput(s, b); boom(s, b.x, b.y, BUILD.mine.rad, BUILD.mine.dmg); if (z.hp <= 0) continue; }
    const lu = d.boss ? null : lures.find(o => hyp(z.x - o.x, z.y - o.y) < THROW.decoy.rad);
    const dc = car ? hyp(z.x - car.x, z.y - car.y) : 1e9;
    const wild = z.lurk === 99; let pl = null, dp = wild ? (z.hunt ? ROAM.keep : ROAM.see) * (s.wx === 'fog' ? .6 : s.wx === 'clear' ? 1 : .8) : z.hunt ? 64 : 38;
    for (const a of s.ps) if (a.st === 'foot') {         // creeping, you are seen from half as far, and from less again behind their back; running feet are heard all round
      const l = hyp(z.x - a.x, z.y - a.y), back = (a.x - z.x) * z.dir < 0, k = z.hunt ? 1 : (a.quiet ? SNEAK.seen : 1) * (back ? SNEAK.behind : 1);
      if (l < dp && (l < dp * k || (!a.quiet && a.moving && l < SNEAK.steps))) { dp = l; pl = a; }
    }
    let cw = null; if (!pl) { let dm = Math.min(dp, CREW.see); for (const m of s.crew) if (m.st === 'ok' && m.job !== 'watch' && m.job !== 'scout') { const l = hyp(z.x - m.x, z.y - m.y); if (l < dm) { dm = l; cw = m; } } if (cw) dp = dm; }      // nobody of yours in sight: the camp's people will do
    if (pl && !z.hunt) s.ev.push({ k: 'spot', x: z.x, y: z.y, by: pl.id });
    if (pl && !z.hunt && d.scream && !(z.cry > s.t)) {      // a screamer has seen you: the whole neighbourhood knows where you are
      z.cry = s.t + 8; loud(s, 3); s.ev.push({ k: 'scream', x: z.x, y: z.y, by: pl.id });
      for (const q of s.zs) if (q !== z && q.lurk === 99 && !q.hunt && hyp(q.x - z.x, q.y - z.y) < d.scream) { q.wx = pl.x; q.wy = pl.y; q.wt = q.heard = s.t + 10; }
    }
    if (pl) pl.seen = s.t + .5;
    z.hunt = !!pl;
    z.chase = dc < (z.chase ? 110 : 55);
    if (lu) { tx = lu.x + z.ox; ty = lu.y + z.oy; direct = true; }                      // a noisemaker: nothing else matters
    else if (pl && dp <= dc && !(Math.abs(z.x - HQX) < 18 + d.r && Math.abs(z.y - HQY) < 18 + d.r)) { tx = pl.x; ty = pl.y; direct = true; if (dp < d.r + 8) atk = pl; }
    else if (cw) { tx = cw.x; ty = cw.y; direct = true; if (dp < d.r + 8) atk = cw; }
    else if (z.chase) { tx = car.x; ty = car.y; if (dc < d.r + 10) atk = car; }
    else if (wild) {
      if (z.wt <= s.t) {
        const home = hyp(z.x - HQX, z.y - HQY) < 16 * T, a = home ? Math.atan2(z.y - HQY, z.x - HQX) + (rnd(s) - .5) : rnd(s) * 6.283, l = 40 + rnd(s) * 70;
        z.wx = clamp(z.x + Math.cos(a) * l, 24, W - 24); z.wy = clamp(z.y + Math.sin(a) * l, 24, W - 24); z.wt = s.t + 4 + rnd(s) * 7;
        if (s.roof[(z.wx / T | 0) + (z.wy / T | 0) * N]) { z.wx = z.x; z.wy = z.y; }
      }
      tx = z.wx; ty = z.wy; spd *= hyp(tx - z.x, ty - z.y) < 3 ? 0 : z.heard > s.t ? ROAM.rush : .4;
    }
    else if (z.lurk >= 0) {
      if (z.wt <= s.t) { z.wx = z.hx + (rnd(s) - .5) * 44; z.wy = z.hy + (rnd(s) - .5) * 30; z.wt = s.t + 2 + rnd(s) * 4; }
      tx = z.wx; ty = z.wy; spd *= .35;
    } else {
      if (Math.abs(z.x - HQX) < 18 + d.r && Math.abs(z.y - HQY) < 18 + d.r) atk = HQ;
      else {
        const n = s.nxt[i], pi = n < 0 ? s.roof[i] - 1 : -1;
        if (pi >= 0) {                                   // it followed somebody into a house: back out of the door
          const p = s.pois[pi], zt = room(p, z.x, z.y), path = zt === DOOR ? [] : reach(p, zt, k => k === DOOR) || [];
          tx = path.length ? wx(p, path[0]) : p.x; ty = path.length ? wy(p, path[0]) : p.y + 24;
        } else if (n >= 0) {
          const nb = g[n], nx = (n % N) * T + 8, ny = (n / N | 0) * T + 8;
          if (blocks(nb)) { tx = nx; ty = ny; if (hyp(z.x - nx, z.y - ny) < 13 + d.r) atk = nb; }
          else if (nb === HQ) { tx = HQX; ty = HQY; }
          else { tx = nx + z.ox; ty = ny + z.oy; }
        }
      }
    }
    if (direct && !atk) {                                // going straight for somebody: a wall in the way has to come down first
      const dx = tx - z.x, dy = ty - z.y, l = hyp(dx, dy);
      if (l > 1) { const nb = g[clamp((z.x + dx / l * 9) / T | 0, 0, N - 1) + clamp((z.y + dy / l * 9) / T | 0, 0, N - 1) * N]; if (blocks(nb)) atk = nb; }
    }
    if (atk) {
      if (z.cd <= 0) {
        z.cd = 1 / d.rate;
        if (z.e >= 0 && atk !== pl && atk !== car && atk !== cw) s.breach[z.e] += d.dmg * (atk === HQ ? 3 : 1);      // remembered for the next wave
        if (atk === HQ) { s.hq.hp -= d.dmg; s.ev.push({ k: 'hqhit' }); }
        else if (atk === pl) { pl.hp -= d.dmg * .55 * tough(s); s.ev.push({ k: 'phit', x: pl.x, y: pl.y, by: pl.id }); wound(s, pl, d); }
        else if (atk === cw) { cw.hp -= d.dmg * .55; cw.hit = s.t; s.ev.push({ k: 'phit', x: cw.x, y: cw.y }); if (cw.hp <= 0) { cw.hp = 0; cw.st = 'down'; cw.t = CREW.down; cw.rv = 0; s.ev.push({ k: 'cdown', x: cw.x, y: cw.y }); } }
        else if (atk === car) { car.hp -= d.dmg * .6 * (1 - .25 * car.up.armor); s.ev.push({ k: 'carhit', x: car.x, y: car.y }); }
        else hitBld(s, atk, d.dmg * (d.smash || 1));
      }
    } else {
      const dx = tx - z.x, dy = ty - z.y, l = hyp(dx, dy);
      if (l > 1) {
        const mv = Math.min(l, spd * DT), nx = z.x + dx / l * mv, ny = z.y + dy / l * mv, wall = (x, y) => { const v = s.sol[clamp(x / T | 0, 0, N - 1) + clamp(y / T | 0, 0, N - 1) * N]; return v === 1 || v === 2; };
        if (!wall(nx, ny) || wall(z.x, z.y)) { z.x = nx; z.y = ny; } else if (!wall(nx, z.y)) z.x = nx; else if (!wall(z.x, ny)) z.y = ny;      // the walls of a house stop them too
        if (Math.abs(dx) > 1) z.dir = dx > 0 ? 1 : -1;
      }
    }
  }
  if (s.hq.hp <= 0) { s.hq.hp = 0; s.phase = 'over'; s.ev.push({ k: 'over' }); }
}

// The zombie a tower would shoot: within range (shorter in the dark unless something lights it up), closest to
// getting in, or for snipers the toughest.
function target(s, x, y, range, vis, tough, near) {
  let best = null, score = 1e9;
  for (const z of s.zs) {
    if (z.hp <= 0) continue;
    const r = (z.lit > 0 ? range : range * vis) + ZOM[z.type].r, dx = z.x - x, dy = z.y - y;
    if (dx * dx + dy * dy > r * r) continue;
    const sc = tough ? -z.hp : near ? dx * dx + dy * dy : hyp(z.x - HQX, z.y - HQY);
    if (sc < score) { score = sc; best = z; }
  }
  return best;
}

function towers(s) {
  const fr = fireMul(s), vis = visMul(s), wet = s.wx === 'rain' || s.wx === 'storm';
  for (const b of s.blds) {
    const d = BUILD[b.type];
    if (b.site) continue;
    b.cd -= DT; b.fire = Math.max(0, b.fire - DT);
    if (b.type === 'gun' || b.type === 'sniper') {
      if (b.cd > 0) continue;
      const z = target(s, b.x, b.y, d.range[b.lv], vis, b.type === 'sniper');
      if (!z) { b.cd = .12; continue; }
      b.cd = 1 / (d.rate[b.lv] * fr); b.a = Math.atan2(z.y - b.y, z.x - b.x); b.fire = .08;
      s.ev.push({ k: 'shot', w: b.type, x: b.x, y: b.y - 4, tx: z.x, ty: z.y - 4 });
      hurt(s, z, d.dmg[b.lv] * (z.lit > 0 ? 1.25 : 1));
    } else if (b.type === 'flame') {
      if (b.cd > 0) continue;
      b.cd = .2;
      const z = target(s, b.x, b.y, d.range[b.lv], Math.max(vis, .85), false);
      if (!z) continue;
      b.a = Math.atan2(z.y - b.y, z.x - b.x); b.fire = .25;
      const dmg = d.dmg[b.lv] * .2 * fr * (wet ? .7 : 1);
      for (const o of s.zs) if (hyp(o.x - z.x, o.y - z.y) < 15) hurt(s, o, dmg * (o.lit > 0 ? 1.25 : 1));
      s.ev.push({ k: 'flame', x: b.x, y: b.y - 4, tx: z.x, ty: z.y - 3 });
    } else if (b.type === 'light') {
      const R = d.range[b.lv], arc = d.arc[b.lv];
      let near = null, nd = R;
      for (const z of s.zs) { if (z.lurk >= 0) continue; const l = hyp(z.x - b.x, z.y - b.y); if (l < nd) { nd = l; near = z; } }
      if (near) { let da = Math.atan2(near.y - b.y, near.x - b.x) - b.a; da = Math.atan2(Math.sin(da), Math.cos(da)); b.a += clamp(da, -2.4 * DT, 2.4 * DT); }
      else b.a += .5 * DT;
      for (const z of s.zs) {
        const dx = z.x - b.x, dy = z.y - b.y;
        if (dx * dx + dy * dy > R * R) continue;
        let da = Math.atan2(dy, dx) - b.a; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
        if (da < arc || dx * dx + dy * dy < 144) z.lit = .6;
      }
    }
  }
  // the survivors in the bunker shoot too, one rifle each
  s.hqcd -= DT;
  if (s.hqcd <= 0 && rifles(s) > 0) {
    const z = target(s, HQX, HQY, 84, vis, false);
    if (!z) s.hqcd = .15;
    else { s.hqcd = 1 / (2 * rifles(s) * fr); s.ev.push({ k: 'shot', w: 'hq', x: HQX, y: HQY - 8, tx: z.x, ty: z.y - 4 }); hurt(s, z, 8 * (z.lit > 0 ? 1.25 : 1)); }
  }
  if (s.fed > 0 && s.hq.hp < s.hq.max) s.hq.hp = Math.min(s.hq.max, s.hq.hp + .5 * DT);
}

// ---- the people of the camp ----
function crew(s) {
  const L = s.crew;
  while (L.length < s.surv) { const n = L.length; L.push({ id: s.id++, n: (s.crewN = (s.crewN || 0) + 1), job: s.crewN === 1 ? 'builder' : 'watch', x: HQX + ((n % 5) - 2) * 9, y: HQY + 26, hp: CREW.hp, st: 'ok', t: 0, rv: 0, dir: 1, moving: false, fix: 0 }); }
  while (L.length > s.surv) { let i = L.findIndex(m => m.st === 'ok' && m.job === 'watch'); L.splice(i < 0 ? L.length - 1 : i, 1); }      // somebody walked away hungry
  const g = s.grid, spot = (m, k) => [HQX + (k ? 24 : -24) + ((m.n % 3) - 1) * 7, HQY + 27 + (m.n % 2) * 6];
  const walk = (m, gx, gy) => {
    if (!m.path || s.t - m.pt > 1 || hyp(gx - m.px, gy - m.py) > 6) { m.gx = gx; m.gy = gy; route(s, m); }
    while (m.path.length && clearWay(s, m.x, m.y, ...(m.path.length > 1 ? mid(m.path[1]) : [gx, gy]), false, 4.6)) m.path.shift();
    const [tx, ty] = m.path.length ? mid(m.path[0]) : [gx, gy], dx = tx - m.x, dy = ty - m.y, l = hyp(dx, dy);
    if (l < 1.5) { if (m.path.length) m.path.shift(); return; }
    const mv = Math.min(l, CREW.spd * DT); shove(s, m, dx / l * mv, dy / l * mv); m.moving = true; if (Math.abs(dx) > 1) m.dir = dx > 0 ? 1 : -1;
  };
  for (let i = L.length - 1; i >= 0; i--) {
    const m = L[i]; m.moving = false;
    if (m.st === 'down') {                               // down: a player kneeling by them gets them up; left too long they are lost
      m.t -= DT;
      const f = s.ps.find(a => !a.gone && a.st === 'foot' && hyp(a.x - m.x, a.y - m.y) < 18);
      m.rv = f ? m.rv + DT : 0;
      if (m.rv >= CREW.revive) { m.st = 'ok'; m.hp = CREW.hp * .5; m.rv = 0; s.ev.push({ k: 'cup', x: m.x, y: m.y, by: f.id }); }
      else if (m.t <= 0) { L.splice(i, 1); s.surv--; s.ev.push({ k: 'clost', x: m.x, y: m.y }); }
      continue;
    }
    if (s.t - (m.hit || -9) > 4) m.hp = Math.min(CREW.hp, m.hp + 2 * DT);
    if (m.job === 'watch' || m.job === 'scout') { m.x = HQX; m.y = HQY + 22; m.path = null; continue; }      // inside the bunker, at a loophole; a scout is out of sight, out there or asleep      // inside the bunker, at a loophole
    if (m.job === 'cook') { const [x, y] = spot(m, 0); if (hyp(x - m.x, y - m.y) > 3) walk(m, x, y); continue; }
    // a builder: what is marked out first, then whatever is most broken, the nearest of them; but not with the dead upon them
    const near = (x, y, r) => s.zs.some(z => z.hp > 0 && hyp(z.x - x, z.y - y) < r && clearWay(s, z.x, z.y, x, y, false));      // behind a wall that still stands they keep working
    let b = null, bd = 1e9;
    if (near(m.x, m.y, 46)) { m.at = null; const [x, y] = spot(m, 1); if (hyp(x - m.x, y - m.y) > 3) walk(m, x, y); continue; }      // they fall back to the bunker
    for (const o of s.blds) { if (!(o.site || o.upw) && !(o.hp < o.max - .5 && o.type !== 'wire' && o.type !== 'mine')) continue; const l = hyp(o.x - m.x, o.y - m.y) + (o.site || o.upw ? 0 : 400) + (L.some(q => q !== m && q.at === o) ? 60 : 0); if (l < bd) { bd = l; b = o; } }
    m.at = b;
    if (!b) { const [x, y] = spot(m, 1); if (hyp(x - m.x, y - m.y) > 3) walk(m, x, y); continue; }
    if (hyp(b.x - m.x, b.y - m.y) > 19) { walk(m, b.x + (m.x < b.x ? -13 : 13), b.y + 3); if (hyp(b.x - m.x, b.y - m.y) > 26) continue; }
    m.fix = s.t; m.dir = b.x >= m.x ? 1 : -1;
    if (b.site) { b.site = Math.max(0, b.site - DT); if (!b.site) { s.dirty = true; s.ev.push({ k: 'done', x: b.x, y: b.y, type: b.type }); opened(s, b); } }
    else if (b.upw) { b.upw = Math.max(0, b.upw - DT); if (!b.upw) raise(s, b); }
    else b.hp = Math.min(b.max, b.hp + CREW.fix * repairMul(s) * DT);
  }
}

// ---- the truck ----
const dark = s => s.night > .4 && !s.car.up.lights;
// whoever stays with the truck shoots at what gets close
function guard(s, c) {
  if (c.by >= 0 || s.ps.reduce((n, q) => n + (q.gone ? 0 : 1), 0) > 1) { if (c.hp <= 0) wreck(s, c); return; }      // with a driver in it, or friends in the game, the truck does no shooting of its own
  c.cd -= DT;
  if (c.cd > 0) return;
  let near = null, nd = 46;
  for (const z of s.zs) { const l = hyp(z.x - c.x, z.y - c.y); if (z.hp > 0 && l < nd) { nd = l; near = z; } }
  if (near) { c.cd = .5; s.ev.push({ k: 'shot', w: 'hq', x: c.x, y: c.y - 3, tx: near.x, ty: near.y - 4 }); hurt(s, near, 9); } else c.cd = .15;
  if (c.hp <= 0) wreck(s, c);
}
function wreck(s, c) {
  c.state = 'wreck'; c.wt = 6; c.cargo = []; c.wp = []; c.at = -1;
  s.pois.forEach((p, i) => dropPart(s, i));               // a radio part on board goes back to where it was found
  s.ev.push({ k: 'wreck', x: c.x, y: c.y });
}
function truck(s) {
  const c = s.car;
  if (!c) return;
  c.slow = Math.max(0, c.slow - DT); c.gcd -= DT;
  if (c.state === 'wreck') { c.wt -= DT; if (c.wt <= 0) { c.state = 'home'; [c.x, c.y] = homeAt(s); c.a = 0; c.hp = c.max * .3; } return; }
  if (c.state === 'home') {
    c.hp = Math.min(c.max, c.hp + 4 * DT);
    if (c.fuel < c.tank && (garageOf(s) || s.quick)) {      // filled at the garage, a little at a time, out of what the camp has brought home
      const n = Math.min(CAR.fill * DT, c.tank - c.fuel, s.quick && !garageOf(s) ? 1e9 : s.res.fuel);
      if (n > 0) { c.fuel += n; if (garageOf(s)) s.res.fuel -= n; c.filling = s.t; }
    }
    if (!c.wp.length) return;
    if (c.wp[0].home) { c.wp.shift(); return; }
    c.state = 'out';
  }
  if (c.at >= 0) {                       // parked at a place until whoever went in comes out, or it is sent on
    if (!c.wp.length) { guard(s, c); return; }
    c.at = -1;
  }
  if (!c.wp.length) { guard(s, c); return; }             // it never drives itself home, full or not: it stays where it was left until somebody takes the wheel
  const w = c.wp[0];
  let tx = w.x, ty = w.y, free = false;                  // walls stop the truck as they stop people; left to itself it finds the way round
  if (!w.stick) {
    let r = ROUTE.get(c);
    if (!r || r.w !== w || s.t - r.t > 1) { const o = { x: c.x, y: c.y, gx: w.x, gy: w.y }; route(s, o, true); r = { w, t: s.t, path: o.path, ok: o.gx === w.x && o.gy === w.y }; ROUTE.set(c, r); }
    free = !r.ok;                                        // walled out altogether: it is let through rather than left stranded
    if (!free) {
      const P = r.path;
      while (P.length && clearWay(s, c.x, c.y, ...(P.length > 1 ? mid(P[1]) : [w.x, w.y]), true, 4.6)) P.shift();
      if (P.length) { [tx, ty] = mid(P[0]); if (hyp(tx - c.x, ty - c.y) < 2) { P.shift(); return; } }
    }
  }
  const dx = tx - c.x, dy = ty - c.y, l = hyp(dx, dy) || 1, far = hyp(w.x - c.x, w.y - c.y) > 2;
  const tile = s.map[clamp(c.x / T | 0, 0, N - 1) + clamp(c.y / T | 0, 0, N - 1) * N];
  const sp = (w.stick ? w.gas : 1) * CAR.spd * (tile === 2 ? 1.25 : tile === 3 ? .6 : 1) * (dark(s) ? .7 : 1) * (s.wx === 'rain' || s.wx === 'storm' ? .88 : 1) * (c.fuel <= 0 ? .3 : 1) * (c.slow > 0 ? .45 : 1);
  if (far) {
    const mv = Math.min(l, sp * DT);
    if (free) { c.x += dx / l * mv; c.y += dy / l * mv; } else shove(s, c, dx / l * mv, dy / l * mv, true); c.a = w.rev ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx); c.fuel = Math.max(0, c.fuel - mv * CAR.burn); loud(s, mv * NOISE.truck);
    for (const z of s.zs) {
      const d = ZOM[z.type];
      if (z.hp <= 0 || z.hitcd > 0 || hyp(z.x - c.x, z.y - c.y) > d.r + 8) continue;
      z.hitcd = .5;
      if (c.up.ram) { hurt(s, z, 55); if (!d.still) { z.x += dx / l * 6; z.y += dy / l * 6; } if (d.boss) { c.hp -= 4; c.slow = .3; } }
      else { hurt(s, z, 10); c.hp -= 3 * (1 - .25 * c.up.armor); c.slow = .35; }
      s.ev.push({ k: 'ram', x: z.x, y: z.y });
    }
  } else {
    c.wp.shift();
    if (w.home) {
      const dr = s.ps[c.by]; unload(s, dr ? c.cargo.concat(dr.bag.splice(0)) : c.cargo);
      c.cargo = []; c.state = 'home'; c.a = 0; [c.x, c.y] = homeAt(s); alight(s, c);
    } else if (w.poi >= 0) { c.at = w.poi; s.ev.push({ k: 'parked', poi: w.poi }); }
  }
  guard(s, c);
  if (c.up.lights) for (const z of s.zs) if (hyp(z.x - c.x, z.y - c.y) < 70) z.lit = Math.max(z.lit, .3);
  if (c.hp <= 0) wreck(s, c);
}

// On a guest's phone: their own survivor, or the truck they are driving, moves at once the way the host is about to
// move it, rather than wait to be told. The host's word still wins: `ease` pulls it back if the two drift apart.
export function predict(s, a, dt) {
  const c = s.car, wet = s.wx === 'rain' || s.wx === 'storm';
  if (a.st === 'car' && c && c.by === a.id && c.state !== 'wreck') {
    const gas = -(a.jy || 0); if (Math.abs(gas) <= .15) return false;
    const rev = gas < 0, g = Math.min(1, Math.abs(gas) * 1.25) * (rev ? .5 : 1), k = rev ? -1 : 1;
    c.a += (a.jx || 0) * CAR.turn * g * k * dt;
    const tile = s.map[clamp(c.x / T | 0, 0, N - 1) + clamp(c.y / T | 0, 0, N - 1) * N];
    const mv = g * CAR.spd * (tile === 2 ? 1.25 : tile === 3 ? .6 : 1) * (dark(s) ? .7 : 1) * (wet ? .88 : 1) * (c.fuel <= 0 ? .3 : 1) * (c.slow > 0 ? .45 : 1) * dt;
    shove(s, c, Math.cos(c.a) * k * mv, Math.sin(c.a) * k * mv, true); a.x = c.x; a.y = c.y;
    return true;
  }
  const push = Math.min(1, hyp(a.jx || 0, a.jy || 0));
  if (a.st !== 'foot' || !push) return false;
  const b = s.grid[clamp(a.x / T | 0, 0, N - 1) + clamp(a.y / T | 0, 0, N - 1) * N], load = a.bag.includes('part') ? .7 : 1 - .05 * a.bag.length;
  const mv = PLAYER.spd * (s.kit.boots ? KIT.boots.spd : 1) * (a.fury > 0 ? RAGE.spd : 1) * Math.max(.35, push) * (b && b.type === 'wire' ? .6 : 1) * (a.inp < 0 && s.map[(a.x / T | 0) + (a.y / T | 0) * N] !== 2 ? (s.wx === 'storm' ? .85 : s.wx === 'rain' ? .92 : 1) : 1) * load * dt;
  const went = shove(s, a, a.jx / push * mv, a.jy / push * mv);
  a.moving = went > mv * .2; if (Math.abs(a.jx) > .2) a.dir = a.jx > 0 ? 1 : -1;
  return true;
}

// ---- the players: one each, on foot unless they are driving the truck or inside a place ----
function alight(s, c, hurtBy = 0, id = c.by) {         // out of either seat; if the driver goes, whoever rode along takes the wheel
  const a = s.ps[id];
  const r = c.riders.indexOf(id); if (r >= 0) c.riders.splice(r, 1); else if (c.by === id) c.by = c.riders.length ? c.riders.shift() : -1;
  if (!a || a.st !== 'car') return;
  a.st = 'foot'; a.x = clamp(c.x + 12 * (a.id % 2 ? -1 : 1), 6, W - 6); a.y = clamp(c.y + 12, 6, W - 6); a.gx = null; a.want = null; a.hp -= hurtBy;
}
function board(s, a) {
  const c = s.car;
  if (!c || c.state === 'wreck' || (c.by >= 0 && c.by !== a.id && c.riders.length >= CAR.seats - 1 && !c.riders.includes(a.id))) { a.want = null; return false; }
  if (c.by < 0 || c.by === a.id) c.by = a.id; else { if (!c.riders.includes(a.id)) c.riders.push(a.id); a.want = null; }      // whoever gets in after the driver rides along
  a.st = 'car'; a.gx = null; a.moving = false;
  if (a.bag.length) stow(s, a, c);                       // what they carry goes in the back
  const w = a.want; a.want = null;
  if (w && w.k !== 'board') act(s, w, a.id);
  return true;
}
// One pull of the trigger (or swing of the bat) at the zombie `z`.
// With the aiming stick pushed there may be nothing there: `z` is null and the shot goes where `ang` points.
function fire(s, a, w, z, ang = Math.atan2(z.y - a.y, z.x - a.x), foes = s.zs) {
  const px = z ? z.x : a.x + Math.cos(ang) * w.range, py = z ? z.y : a.y + Math.sin(ang) * w.range;
  const wet = s.wx === 'rain' || s.wx === 'storm', e = { w: w === KNIFE ? 'bat' : a.w, by: a.id, x: a.x, y: a.y - 7, tx: px, ty: py - 4 };
  const hit = (o, dmg) => {
    if (w.kb && !ZOM[o.type].boss && !ZOM[o.type].still && !o.in) { const l = hyp(o.x - a.x, o.y - a.y) || 1; o.x = clamp(o.x + (o.x - a.x) / l * w.kb, 4, W - 4); o.y = clamp(o.y + (o.y - a.y) / l * w.kb, 4, W - 4); }
    hurt(s, o, dmg * (o.lit > 0 ? 1.25 : 1), a.id);
  };
  if (Math.abs(px - a.x) > 1) a.dir = px > a.x ? 1 : -1;
  loud(s, w.noise);
  if (w.noise >= .2 && foes === s.zs) for (const q of s.zs) if (q.lurk === 99 && !q.hunt && hyp(q.x - a.x, q.y - a.y) < ROAM.hear * (wet ? .5 : 1) * Math.min(1.4, .6 + w.noise)) { q.wx = a.x; q.wy = a.y; q.wt = q.heard = s.t + 9; s.ev.push({ k: 'heard', x: q.x, y: q.y, by: a.id }); }      // a shot carries: the ones wandering nearby come to look
  if (w.melee) {
    let n = 0;
    for (const o of foes) if (o.hp > 0 && n < 3 && hyp(o.x - a.x, o.y - a.y) < w.range + ZOM[o.type].r + 3) { const un = !(o.in ? o.awake : o.hunt) && !ZOM[o.type].boss; if (un) s.ev.push({ k: 'sneak', x: o.x, y: o.y, by: a.id }); hit(o, w.dmg * (un ? SNEAK.kill : 1)); n++; }
    s.ev.push({ k: 'swing', ...e });
  } else if (w.cone) {
    for (const o of foes) {
      const l = hyp(o.x - a.x, o.y - a.y);
      if (o.hp <= 0 || l > w.range + ZOM[o.type].r) continue;
      const da = Math.atan2(o.y - a.y, o.x - a.x) - ang;
      if (o === z || Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < w.cone) hit(o, w.dmg * (l < 26 ? 1.6 : 1));
    }
    s.ev.push({ k: 'blast', ...e });
  } else if (w.flame) {
    for (const o of foes) if (o.hp > 0 && hyp(o.x - px, o.y - py) < 15) hit(o, w.dmg * (wet ? .7 : 1));
    s.ev.push({ k: 'flame', ...e });
  } else { if (z) hit(z, w.dmg); s.ev.push({ k: 'shot', ...e }); }
}
// Coins lie where a zombie fell, slide to whoever comes close, and are gone after a few seconds.
function coins(s) {
  for (const a of s.ps) {
    if (a.gone || a.st !== 'foot') continue;
    const o = s.finds.find(o => Math.abs(o.x - a.x) < 11 && Math.abs(o.y - a.y) < 11 && (o.k !== 'band' || fits(a, 'band', slots(s)))); if (!o) continue;      // a bandage stays where it lies if the pack is full
    if (o.k === 'drop') { for (const k in DROP.got) s.res[k] += DROP.got[k]; s.finds.splice(s.finds.indexOf(o), 1); s.ev.push({ k: 'gotdrop', x: o.x, y: o.y, by: a.id }); continue; }
    const n = FIND[o.k];
    if (o.k === 'ammo') a.ammo += n; else if (o.k === 'band') a.band += n; else s.res[o.k] += n;
    s.finds.splice(s.finds.indexOf(o), 1);
    s.ev.push({ k: 'find', x: o.x, y: o.y, kind: o.k, n, by: a.id });
  }
  if (!s.coins.length) return;
  const c = s.car, who = s.ps.filter(a => !a.gone && (a.st === 'foot' || (a.st === 'car' && c && c.by === a.id)));
  for (const o of s.coins) {
    o.t -= DT;
    for (const a of who) {
      const dx = a.x - o.x, dy = a.y - o.y, l = hyp(dx, dy);
      if (l > COIN.pull) continue;
      if (o.bag) { if (l < COIN.reach && a.st === 'foot' && used(a) + o.bag.length <= slots(s)) { o.t = 0; a.bag.push(...o.bag); s.ev.push({ k: 'pickbag', x: o.x, y: o.y, by: a.id }); break; } continue; }
      if (l < COIN.reach) { o.t = 0; s.res.scrap += o.v; s.ev.push({ k: 'coin', x: o.x, y: o.y, v: o.v, by: a.id }); break; }
      o.x += dx / l * 130 * DT; o.y += dy / l * 130 * DT;
    }
  }
  s.coins = s.coins.filter(o => o.t > 0);
}
// What has been thrown: in the air, then on the ground doing its work until it burns out.
function fields(s) {
  if (!s.fld.length) return;
  const wet = s.wx === 'rain' || s.wx === 'storm';
  for (const o of s.fld) {
    o.t -= DT;
    if (o.k === 'fly') { if (o.t <= 0) { o.k = o.w; o.t = THROW[o.w].secs * (o.w === 'molotov' && wet ? .6 : 1); if (o.w === 'molotov') loud(s, 2); s.ev.push({ k: 'land', w: o.w, x: o.x, y: o.y }); } continue; }
    const d = THROW[o.k];
    if (o.k === 'molotov') { for (const z of s.zs) if (z.hp > 0 && hyp(z.x - o.x, z.y - o.y) < d.rad + ZOM[z.type].r) hurt(s, z, d.dps * DT, o.by); }
    else if (o.k === 'flare') for (const z of s.zs) if (hyp(z.x - o.x, z.y - o.y) < d.rad) z.lit = Math.max(z.lit, .3);
  }
  s.fld = s.fld.filter(o => o.t > 0);
}
// Whoever goes down, or leaves, drops what they were carrying; a radio part goes back to where it was found.
function spill(s, a) {
  if (!a.bag.length) return;
  if (a.bag.includes('part') && s.pois[a.pp]) dropPart(s, a.pp);
  const keep = a.bag.filter(k => k !== 'part' && k !== '+');      // the rest lies where they fell, for whoever comes back for it
  if (keep.length) s.coins.push({ id: s.id++, x: a.x, y: a.y, v: -keep.length, t: COIN.bag, bag: keep });
  s.ev.push({ k: 'spill', by: a.id, n: a.bag.filter(k => k !== '+').length }); a.bag = [];
}
function players(s) {
  const c = s.car, g = s.grid;
  if (c && !c.riders) c.riders = [];
  const multi = s.ps.reduce((n, q) => n + (q.gone ? 0 : 1), 0) > 1;      // with friends in the game nothing shoots for you from the truck: somebody has to ride along
  while (c && c.state === 'wreck' && c.by >= 0) alight(s, c, 30);
  const trigger = a => {
    a.cd -= DT;
    if (a.cd <= 0) {
      const w = a.ax || a.ay ? gun(s, a) : WEAPON[a.w] || WEAPON.pistol, vis = w.melee ? 1 : visMul(s), cd = 1 / (w.rate * fireMul(s) * (a.fury > 0 ? RAGE.rate : 1));
      if (a.ax || a.ay) {                                // the aiming stick: shoot that way, at the nearest thing in the line of fire
        const ang = Math.atan2(a.ay, a.ax), wide = w.melee ? 1.1 : w.flame ? .5 : .32;
        const here = s.pois[a.inp], at = here ? room(here, a.x, a.y) : -1, foes = here && here.zin.length ? s.zs.concat(here.zin.filter(o => { const zt = room(here, o.x, o.y); return zt >= 0 && los(here, zt, at); })) : s.zs;      // indoors, what is in the same rooms
        if (here && w.noise > 0) for (const o of here.zin) o.awake = true;
        let z = null, zd = 1e9;
        for (const o of foes) {
          const l = hyp(o.x - a.x, o.y - a.y);
          if (o.hp <= 0 || l >= zd || l > (o.lit > 0 ? w.range : w.range * vis) + ZOM[o.type].r) continue;
          const da = Math.atan2(o.y - a.y, o.x - a.x) - ang;
          if (l < 10 || Math.abs(Math.atan2(Math.sin(da), Math.cos(da))) < wide) { zd = l; z = o; }
        }
        a.cd = cd; spend(a, w); fire(s, a, w, z, w.cone || !z ? ang : undefined, foes);
      } else a.cd = 0;                                   // hands off it: nobody shoots for you
    }
  };
  for (const a of s.ps) {
    if (a.gone) continue;
    const push = Math.min(1, hyp(a.jx || 0, a.jy || 0));                      // how far the stick is pushed, if it is
    a.tcd -= DT;
    if (a.fury > 0) a.fury -= DT; else if ((a.rt -= DT) <= 0) a.rage = Math.max(0, a.rage - RAGE.fade * DT);
    if (a.st === 'down') {                               // down: crawl, throw, call out targets, and hope a friend comes by
      a.t -= DT; a.moving = false;
      if (push) { shove(s, a, a.jx / push * PLAYER.crawl * DT, a.jy / push * PLAYER.crawl * DT); a.moving = true; if (Math.abs(a.jx) > .2) a.dir = a.jx > 0 ? 1 : -1; }
      const f = s.ps.find(o => o !== a && !o.gone && o.st === 'foot' && hyp(o.x - a.x, o.y - a.y) < 18);
      a.rv = f ? a.rv + DT : 0;
      if (a.rv >= PLAYER.revive) { a.st = 'foot'; a.hp = a.max * .5; a.rv = 0; a.gx = null; s.ev.push({ k: 'pup', by: a.id, x: a.x, y: a.y, friend: f.id }); }
      else if (a.t <= 0) { a.st = 'foot'; a.hp = a.max; a.rv = 0; a.x = GX + (a.id - (s.np - 1) / 2) * 12; a.y = GY + 16; s.ev.push({ k: 'pup', by: a.id, x: a.x, y: a.y }); }
      continue;
    }
    if (a.st === 'car' && c && c.by === a.id && c.state !== 'wreck') {
      const gas = -(a.jy || 0), turn = a.jx || 0;         // the wheel: up is the pedal, down is reverse, sideways steers
      if (Math.abs(gas) > .15) {
        const rev = gas < 0, g = Math.min(1, Math.abs(gas) * 1.25) * (rev ? .5 : 1);
        c.a += turn * CAR.turn * g * (rev ? -1 : 1) * DT;
        const d = rev ? -40 : 40;
        c.wp = [{ x: clamp(c.x + Math.cos(c.a) * d, 6, W - 6), y: clamp(c.y + Math.sin(c.a) * d, 6, W - 6), poi: -1, home: false, stick: true, gas: g, rev }]; c.at = -1; c.idle = false; a.stick = true;
      }
      else if (a.stick) {                                  // off the pedal: stop, and park if this is a place to park
        a.stick = false; c.wp = c.wp.filter(w => !w.stick);
        const i = s.pois.findIndex(p => hyp(c.x - p.x, c.y - p.y - 16) < 26);
        if (i >= 0) { c.at = i; s.ev.push({ k: 'parked', poi: i }); } else if (c.state === 'out' && hyp(c.x - homeAt(s)[0], c.y - homeAt(s)[1]) < 30) c.wp.push({ x: homeAt(s)[0], y: homeAt(s)[1], poi: -1, home: true });
      }
    }
    if (a.st === 'car' && c && c.by === a.id && !multi && c.state !== 'wreck') {      // alone at the wheel, the gun fires by itself at what is closest
      a.x = c.x; a.y = c.y; a.cd -= DT;
      if (a.cd <= 0) {
        if (c.state === 'home') refill(s, a);
        const w = gun(s, a), z = target(s, c.x, c.y, w.melee ? w.range + 8 : w.range, w.melee ? 1 : visMul(s), false, true);
        if (!z) a.cd = .1; else { a.cd = 1 / (w.rate * fireMul(s)); spend(a, w); fire(s, a, w, z); }
      }
    }
    if (a.bleed && a.st !== 'down' && a.hp > WOUND.floor) a.hp = Math.max(WOUND.floor, a.hp - WOUND.rate * DT);
    if (a.st !== 'foot') {
      if (c) { a.x = c.x; a.y = c.y; }
      if (multi && c && a.st === 'car' && c.by !== a.id && c.state !== 'wreck') { if (c.state === 'home') refill(s, a); trigger(a); }      // riding along: the right stick shoots, as it does on foot
      continue;
    }
    if (push) { a.gx = clamp(a.x + a.jx / push * 24, 6, W - 6); a.gy = clamp(a.y + a.jy / push * 24, 6, W - 6); a.want = null; a.stick = true; }
    else if (a.stick) { a.stick = false; a.gx = null; }
    if (a.want && c) { a.gx = c.x; a.gy = c.y; if (hyp(c.x - a.x, c.y - a.y) < PLAYER.reach) { board(s, a); if (a.st !== 'foot') continue; } }
    else if (a.want) a.want = null;
    a.moving = false; a.quiet = true;
    if (a.gx != null) {
      if (a.stick) a.path = [];
      else if (!a.path || hyp(a.gx - a.px, a.gy - a.py) > 6 || s.t - a.pt > 1) route(s, a);
      const mid = i => [(i % N) * T + 8, (i / N | 0) * T + 8];
      while (a.path.length && clearWay(s, a.x, a.y, ...(a.path.length > 1 ? mid(a.path[1]) : [a.gx, a.gy]), false, 4.6)) a.path.shift();      // a corner is cut only with room to spare
      const [tx, ty] = a.path.length ? mid(a.path[0]) : [a.gx, a.gy], dx = tx - a.x, dy = ty - a.y, l = hyp(dx, dy);
      if (l < 1.5) { if (a.path.length) a.path.shift(); else a.gx = null; }
      else {
        const b = g[clamp(a.x / T | 0, 0, N - 1) + clamp(a.y / T | 0, 0, N - 1) * N], load = a.bag.includes('part') ? .7 : 1 - .05 * a.bag.length;      // a full bag is heavy, a radio part more so
        const mv = Math.min(l, PLAYER.spd * (s.kit.boots ? KIT.boots.spd : 1) * (a.fury > 0 ? RAGE.spd : 1) * (a.stick ? Math.max(.35, push) : 1) * (b && b.type === 'wire' ? .6 : 1) * (a.inp < 0 && s.map[(a.x / T | 0) + (a.y / T | 0) * N] !== 2 ? (s.wx === 'storm' ? .85 : s.wx === 'rain' ? .92 : 1) : 1) * load * DT);
        const went = shove(s, a, dx / l * mv, dy / l * mv);
        a.moving = went > mv * .2; if (Math.abs(dx) > 1) a.dir = dx > 0 ? 1 : -1;
        a.quiet = !a.moving || (!!a.stick && push < SNEAK.push);
        if (!a.stick && went < mv * .05) a.gx = null;     // nothing but wall this way
      }
    }
    if (a.gx == null) a.path = null;
    if (a.bag.length && c && c.state === 'out' && hyp(a.x - c.x, a.y - c.y) < PLAYER.reach) stow(s, a, c);
    if (a.bag.length && hyp(a.x - HQX, a.y - HQY) < 52) { unload(s, a.bag.splice(0)); }      // home with the bag
    if (hyp(a.x - HQX, a.y - HQY) < 52) { refill(s, a); a.bleed = 0; }      // and somebody at the bunker sees to a wound
    trigger(a);
    if (!a.moving) for (const b of s.blds) if (b.hp < b.max && b.type !== 'wire' && b.type !== 'mine' && hyp(b.x - a.x, b.y - a.y) < 22) { b.hp = Math.min(b.max, b.hp + PLAYER.fix * repairMul(s) * DT); a.fix = s.t; break; }
    if (a.hp > 0 && hyp(a.x - HQX, a.y - HQY) < 44) a.hp = Math.min(a.max, a.hp + (5 + CREW.heal * cooks(s)) * DT);
    if (a.hp <= 0) { a.st = 'down'; a.bleed = 0; a.t = s.np > 1 ? PLAYER.downMp : PLAYER.down; a.rv = 0; a.rage = 0; a.fury = 0; a.gx = null; a.want = null; spill(s, a); s.ev.push({ k: 'pdown', by: a.id, x: a.x, y: a.y }); }
  }
}

export function step(s) {
  if (s.phase === 'over' || s.phase === 'won') return;
  s.t += DT;
  if (s.dirty) flow(s);
  if (s.phase === 'build') {                             // daylight: the sky clears after the night, and turns again towards dusk
    s.night = s.timer < DAY.dusk ? Math.max(s.night - DT / 5, (s.next ? s.next.night : .6) * (1 - s.timer / DAY.dusk)) : Math.max(0, s.night - DT / 5);
    s.timer -= DT; if (s.timer <= 0) startRound(s);
  }
  while (s.q.length && s.q[0].t <= s.t) {
    const o = s.q.shift(), [, ex, ey] = EDGES[o.e];
    let x = clamp(HQX + (ex * 17 - ey * o.lat) * T, 8, W - 8), y = clamp(HQY + (ey * 17 + ex * o.lat) * T, 8, W - 8); const pi = within(s, x, y);
    if (pi >= 0) { x = s.pois[pi].x + o.lat * 2; y = s.pois[pi].y + 26; }      // not inside a house: out of its door
    spawn(s, o.type, x, y, o.mul, -1, o.e);
    if (ZOM[o.type].boss) s.ev.push({ k: 'boss', name: ZOM[o.type].boss });
  }
  zombies(s);
  if (s.phase === 'over') return;
  towers(s);
  truck(s);
  players(s);
  crew(s);
  fields(s);
  works(s);
  coins(s);
  fires(s);
  folk(s);
  indoors(s);
  if (s.zs.some(z => z.hp <= 0)) s.zs = s.zs.filter(z => z.hp > 0);
  if (s.phase === 'wave') {
    s.timer = Math.max(0, s.timer - DT);
    if (s.kind === 'final') { if (s.timer <= 0) { s.phase = 'won'; s.ev.push({ k: 'won' }); } }   // the helicopter is here
    else if (s.kind === 'scav') { if (s.timer <= 0) endRound(s); }
    else if (!s.q.length && !s.zs.some(z => z.lurk < 0)) {      // the last of them is dead: a quiet end to the night, and then morning
      if (s.timer > NIGHT.calm) s.timer = NIGHT.calm;
      if (s.timer <= 0) endRound(s);
    }
  }
}

// ---- what the player can do ----
export function missing(s, cost) {
  for (const k in cost) if (!(s.res[k] >= cost[k])) return `NEED ${Math.ceil(cost[k] - (s.res[k] || 0))} MORE ${RES_NAME[k].toUpperCase()}${k === 'gear' ? ': THEY ARE FOUND OUT THERE' : ''}`;
  return '';
}
function pay(s, cost) { const m = missing(s, cost); if (!m) for (const k in cost) s.res[k] -= cost[k]; return m; }
export function tileFree(s, tx, ty) {
  if (!(tx >= 0 && ty >= 0 && tx < N && ty < N)) return 'OFF THE MAP';
  if (hyp(tx + .5 - C, ty + .5 - C) > BUILD_R) return 'TOO FAR FROM CAMP';
  if (s.grid[tx + ty * N]) return 'SOMETHING IS ALREADY THERE';
  return '';
}
export const bldAt = (s, tx, ty) => { const b = tx >= 0 && ty >= 0 && tx < N && ty < N ? s.grid[tx + ty * N] : null; return b && BUILD[b.type] ? b : null; };
export const repairCost = b => ({ scrap: Math.max(1, Math.ceil((1 - b.hp / b.max) * (Math.min(12, BUILD[b.type].cost.scrap) + b.lv * 8) * .6)) });
export const hurtBlds = s => s.blds.filter(b => !b.site && b.hp < b.max).sort((a, b) => repairCost(a).scrap - repairCost(b).scrap);      // the cheap fixes first, so a short purse mends the most
export function sellValue(b) { const c = BUILD[b.type].cost, o = {}; for (const k in c) o[k] = Math.floor(c[k] * SELL); return o; }
export const left = s => s.q.length + s.zs.reduce((n, z) => n + (z.lurk < 0 ? 1 : 0), 0);

// Returns '' when it is done, or a few words on why not.
// The player whose screen this is, if they are the one inside a place. Everybody else stays at the camp.

export function act(s, c, who = 0) {
  if (!c || typeof c !== 'object') return 'WHAT?';
  if (s.phase === 'over') return 'THE CAMP HAS FALLEN';
  if (s.phase === 'won') { if (c.k !== 'endless') return 'YOU MADE IT'; s.endless = true; s.phase = 'build'; s.timer = DAY.secs; s.kind = ''; s.q = []; s.zs = s.zs.filter(z => z.lurk >= 0); s.next = forecast(s, s.round + 1); return ''; }
  const car = s.car, a = s.ps[who];
  switch (c.k) {
    case 'stick': {                                    // the joystick: a direction held until it changes
      if (!a) return 'WHAT?';
      const x = +c.x || 0, y = +c.y || 0, l = Math.max(1, hyp(x, y));
      a.jx = x / l; a.jy = y / l; return '';
    }
    case 'aim': {                                      // the other stick: where to shoot, or nowhere in particular
      if (!a) return 'WHAT?';
      const x = +c.x || 0, y = +c.y || 0, l = hyp(x, y);
      a.ax = l > .01 ? x / l : 0; a.ay = l > .01 ? y / l : 0; return '';
    }
    case 'move': {
      if (!a || !(isFinite(c.x) && isFinite(c.y))) return 'WHERE?';
      if (a.st === 'down') return 'YOU ARE DOWN'; if (a.st !== 'foot') return 'GET OUT OF THE TRUCK FIRST';
      a.gx = clamp(c.x, 6, W - 6); a.gy = clamp(c.y, 6, W - 6); a.want = null; return '';
    }
    case 'board': case 'exit': {
      if (!a || !car) return 'NO TRUCK'; if (a.st === 'down') return 'YOU ARE DOWN';
      if (c.k === 'exit') { if (a.st !== 'car') return 'NOT IN THE TRUCK'; if (car.by === a.id && car.state === 'out') { car.wp = []; if (car.at < 0) car.idle = true; } alight(s, car, 0, a.id); return ''; }
      if (a.st !== 'foot') return ''; if (car.state === 'wreck') return 'THE TRUCK IS BEING TOWED HOME'; if (car.by >= 0 && car.riders.length >= CAR.seats - 1) return 'THE TRUCK IS FULL';
      a.want = { k: 'board' }; if (hyp(car.x - a.x, car.y - a.y) < PLAYER.reach) board(s, a); return '';
    }
    case 'arm': {                                      // take a weapon in hand: one you carry, one from the stash at the bunker, or one made there
      const w = WEAPON[c.w]; if (!a || !w) return 'WHAT?';
      if (!a.guns.includes(c.w)) {
        if (!atBench(s, a)) return s.own[c.w] ? 'IT IS IN THE STASH AT THE BUNKER' : 'MAKE IT AT THE WORKBENCH BY THE BUNKER';
        if (!s.own[c.w] && w.needs && !s.shop) return 'BUILD A WORKSHOP FIRST';
        if (!fits(a, c.w, slots(s))) return 'YOUR PACK IS FULL';
        if (!s.own[c.w]) { const e = pay(s, w.cost); if (e) return e; s.own[c.w] = 1; s.ev.push({ k: 'bought', by: who }); }
        a.guns.push(c.w);
      }
      a.w = c.w; a.cd = Math.max(a.cd, .3); return '';
    }
    case 'take': case 'stow': {                        // between the pack and the stash, at the bunker
      if (!a) return 'WHAT?'; const k = c.what; if (!atBench(s, a)) return 'THE STASH IS AT THE BUNKER';
      if (k in WEAPON) {
        if (c.k === 'take') { if (!s.own[k]) return 'THE CAMP HAS NONE'; if (a.guns.includes(k)) return 'YOU HAVE ONE'; if (!fits(a, k, slots(s))) return 'YOUR PACK IS FULL'; a.guns.push(k); return ''; }
        if (!a.guns.includes(k)) return 'YOU DO NOT CARRY IT'; if (a.guns.length < 2) return 'KEEP ONE WEAPON';
        a.guns.splice(a.guns.indexOf(k), 1); if (a.w === k) a.w = a.guns[0]; return '';
      }
      if (k !== 'band' && !THROW[k]) return 'WHAT?';
      if (c.k === 'take') { if (!(count(s, k) > 0)) return 'NONE IN THE STASH'; if (!fits(a, k, slots(s))) return 'YOUR PACK IS FULL'; bump(s, k, -1); bump(a, k, 1); return ''; }
      if (!(count(a, k) > 0)) return 'YOU CARRY NONE'; bump(a, k, -1); bump(s, k, 1); return '';
    }
    case 'buythr': {
      const d = THROW[c.t]; if (!d) return 'WHAT?';
      if (s.thr[c.t] + (a ? a.thr[c.t] : 0) >= 9) return 'THAT IS PLENTY'; if (!atBench(s, a)) return 'MAKE IT AT THE WORKBENCH BY THE BUNKER';
      const e = pay(s, d.cost); if (e) return e;
      give(s, a, c.t, 1); s.ev.push({ k: 'bought', by: who }); return '';
    }
    case 'throw': {
      const d = THROW[c.t]; if (!a || !d || !(isFinite(c.x) && isFinite(c.y))) return 'WHAT?';
      if (a.st !== 'foot' && a.st !== 'down') return 'NOT FROM IN THERE';
      if (!(a.thr[c.t] > 0)) return 'NONE LEFT'; if (a.tcd > 0) return '';
      const far = a.st === 'down' ? THROW_R * .6 : THROW_R, dx = c.x - a.x, dy = c.y - a.y, l = hyp(dx, dy), k = l > far ? far / l : 1;
      a.thr[c.t]--; a.tcd = .5;
      s.fld.push({ k: 'fly', w: c.t, x0: a.x, y0: a.y, x: clamp(a.x + dx * k, 4, W - 4), y: clamp(a.y + dy * k, 4, W - 4), t: .45, by: who });
      s.ev.push({ k: 'throw', by: who, x: a.x, y: a.y }); return '';
    }
    case 'ping': {                                     // "over there!": what stands at the spot is lit up for everybody
      if (!a || !(isFinite(c.x) && isFinite(c.y))) return 'WHERE?'; if (s.t < a.ping) return '';
      a.ping = s.t + 1.2;
      for (const z of s.zs) if (hyp(z.x - c.x, z.y - c.y) < 36) z.lit = Math.max(z.lit, 5);
      s.ev.push({ k: 'ping', by: who, x: clamp(c.x, 0, W), y: clamp(c.y, 0, W) }); return '';
    }
    case 'radio': {
      if (s.radio) return 'THE RADIO IS UP'; if (s.endless) return 'NOBODY IS LISTENING NOW';
      if (s.parts < RADIO.parts) return `${RADIO.parts - s.parts} MORE RADIO PART${RADIO.parts - s.parts === 1 ? '' : 'S'} TO FIND`;
      const e = pay(s, RADIO.cost); if (e) return e;
      s.radio = 1; if (s.phase === 'build') { s.next = forecast(s, s.round + 1); s.timer = Math.max(s.timer, 30); }
      s.ev.push({ k: 'radio' }); return '';
    }
    case 'start': if (s.phase !== 'build') return 'THE ROUND IS ON'; s.timer = 0; return '';
    case 'build': {
      const d = BUILD[c.type]; if (!d) return 'WHAT?';
      if (d.needs && !s.shop) return 'BUILD A WORKSHOP FIRST';
      if (d.one && (s.blds.some(b => b.type === c.type) || (c.type === 'shop' && s.shop))) return 'ONE IS ENOUGH';
      const e = tileFree(s, c.x | 0, c.y | 0) || pay(s, d.cost); if (e) return e;
      const b = put(s, c.type, c.x | 0, c.y | 0); s.ev.push({ k: 'built', x: b.x, y: b.y }); if (!b.site) opened(s, b); return '';
    }
    case 'repairall': {                                // everything damaged, for as far as the scrap goes
      const list = hurtBlds(s); if (!list.length) return 'NOTHING IS DAMAGED';
      let n = 0; for (const b of list) { if (pay(s, repairCost(b))) break; b.hp = b.max; n++; s.ev.push({ k: 'built', x: b.x, y: b.y }); }
      return n ? '' : 'NOT ENOUGH SCRAP';
    }
    case 'up': case 'repair': case 'sell': {
      const b = bldAt(s, c.x | 0, c.y | 0); if (!b) return 'NOTHING THERE';
      const d = BUILD[b.type];
      if (c.k === 'up') {
        if (b.lv >= d.up.length) return 'FULLY UPGRADED';
        if (b.site) return 'NOT BUILT YET'; if (b.upw) return 'ALREADY BEING WORKED ON';
        const e = pay(s, d.up[b.lv]); if (e) return e;
        if (s.quick) raise(s, b); else { b.upw = d.secs; s.ev.push({ k: 'built', x: b.x, y: b.y }); }
      } else if (c.k === 'repair') {
        if (b.hp >= b.max) return 'NOT DAMAGED';
        const e = pay(s, repairCost(b)); if (e) return e;
        b.hp = b.max; s.ev.push({ k: 'built', x: b.x, y: b.y });
      } else { const v = sellValue(b); for (const k in v) s.res[k] += v[k]; unput(s, b); s.ev.push({ k: 'sold', x: b.x, y: b.y }); }
      return '';
    }
    case 'mend': {                                     // scrap into the bunker's walls
      if (s.hq.hp >= s.hq.max) return 'THE BUNKER IS WHOLE';
      const e = pay(s, MEND.cost); if (e) return e;
      s.hq.hp = Math.min(s.hq.max, s.hq.hp + MEND.heal); s.ev.push({ k: 'heal' }); return '';
    }
    case 'craft': {                                    // the workbench: bandages and bullets out of scrap
      const d = c.what === 'band' ? BAND : c.what === 'ammo' ? AMMO : null; if (!a || !d) return 'WHAT?';
      if (!atBench(s, a)) return 'MAKE IT AT THE WORKBENCH BY THE BUNKER';
      if (d === BAND && s.band + a.band >= 9) return 'THAT IS PLENTY';
      const e = pay(s, d.cost); if (e) return e;
      if (d === BAND) give(s, a, 'band', 1); else { s.res.ammo += AMMO.n; refill(s, a); }
      s.ev.push({ k: 'bought', by: who }); return '';
    }
    case 'band': {                                     // a bandage on yourself, wherever you are
      if (!a) return 'WHAT?'; if (a.st === 'down') return 'YOU ARE DOWN';
      const me = a, max = a.max;
      if (me.hp >= max && !me.bleed) return 'YOU ARE NOT HURT'; if (a.band < 1) return s.band > 0 ? 'YOUR BANDAGES ARE IN THE STASH' : 'NO BANDAGES';
      a.band--; me.bleed = 0; me.hp = Math.min(max, me.hp + BAND.heal); s.ev.push({ k: 'band', by: who }); return '';
    }
    case 'kit': {                                      // kit for everybody, out of gears
      const d = KIT[c.what]; if (!a || !d) return 'WHAT?';
      if (s.kit[c.what]) return 'THE CAMP HAS THEM'; if (!atBench(s, a)) return 'MAKE IT AT THE WORKBENCH BY THE BUNKER';
      const e = pay(s, d.cost); if (e) return e;
      s.kit[c.what] = 1; s.ev.push({ k: 'bought', by: who }); return '';
    }
    case 'feast': {
      if (s.feast) return 'ALREADY FEASTING';
      const e = pay(s, { food: feastCost(s) }); if (e) return e;
      s.feast = true; s.ev.push({ k: 'feast' }); return '';
    }
    case 'buycar': {
      if (car) return 'YOU HAVE A TRUCK'; if (!garageOf(s) && !s.quick) return 'BUILD A GARAGE FIRST';      // built at the garage (the tests may skip it)
      const e = pay(s, CAR.cost); if (e) return e;
      s.car = newCar(s);
      s.ev.push({ k: 'up', x: GX, y: GY }); return '';
    }
    case 'carup': {
      const d = CARUP[c.u]; if (!car || !d) return 'NO TRUCK';
      if (car.state !== 'home') return 'BRING THE TRUCK BACK TO THE GARAGE FIRST';
      if (car.up[c.u] >= d.cost.length) return 'FULLY UPGRADED';
      const e = pay(s, d.cost[car.up[c.u]]); if (e) return e;
      car.up[c.u]++;
      if (c.u === 'armor') { car.max += 50; car.hp += 50; } else if (c.u === 'cargo') car.cap += 4; else if (c.u === 'tank') car.tank += 60;
      s.ev.push({ k: 'up', x: GX, y: GY }); return '';
    }
    case 'go': case 'home': {
      if (!car) return 'BUY A TRUCK FIRST'; if (car.state === 'wreck') return 'THE TRUCK IS BEING TOWED HOME';
      if (a && a.st === 'down') return 'YOU ARE DOWN';
      if (car.by >= 0 && car.by !== who) return 'SOMEBODY ELSE IS DRIVING';
      if (a && a.st === 'foot') {                        // walk to the truck first, then do it
        a.want = { ...c }; if (hyp(car.x - a.x, car.y - a.y) < PLAYER.reach) board(s, a); return '';
      }
      car.idle = false;
      const home = c.k === 'home', poi = home ? -1 : Number.isInteger(c.poi) && s.pois[c.poi] ? c.poi : -1;
      if (!home && !(isFinite(c.x) && isFinite(c.y)) && poi < 0) return 'WHERE?';
      if (home || c.clear) { car.wp = []; car.at = -1; }
      if (car.wp.length >= 8) return 'TOO MANY WAYPOINTS';
      car.wp.push(home ? { x: homeAt(s)[0], y: homeAt(s)[1], poi: -1, home: true } : poi >= 0 ? { x: s.pois[poi].x, y: s.pois[poi].y + 16, poi, home: false } : { x: clamp(c.x, 6, W - 6), y: clamp(c.y, 6, W - 6), poi: -1, home: false });
      return '';
    }
    case 'chop': {                                     // an axe to a tree: a clean swing bites deep, a bad one barely marks it, and all of it is loud
      if (!a || a.st !== 'foot') return 'ON FOOT ONLY';
      const tx = c.x | 0, ty = c.y | 0, i = tx + ty * N, x = tx * T + 8, y = ty * T + 8;
      if (!(tx >= 0 && ty >= 0 && tx < N && ty < N) || s.map[i] !== 3) return 'NO TREE THERE';
      if (hyp(x - a.x, y - a.y) > TREE.reach) return 'WALK UP TO THE TREE';
      if (s.t < (a.chopT || 0)) return '';
      a.chopT = s.t + .2;
      const n = s.chops[i] = (s.chops[i] || 0) + (c.q ? 1 : .34);
      loud(s, TREE.noise);
      for (const q of s.zs) if (q.lurk === 99 && !q.hunt && hyp(q.x - a.x, q.y - a.y) < TREE.hear) { q.wx = a.x; q.wy = a.y; q.wt = q.heard = s.t + 9; }
      s.ev.push({ k: 'chop', x, y, by: who });
      if (n >= TREE.hits - .01) { delete s.chops[i]; s.map[i] = 0; s.cut.push(i); s.res.scrap += TREE.scrap; s.ev.push({ k: 'fell', x, y, by: who, n: TREE.scrap }); }
      return '';
    }
    case 'job': {                                      // somebody at the camp is given other work
      const m = s.crew.find(q => q.id === c.id); if (!m) return 'NOBODY BY THAT NAME';
      if (!JOBS[c.job]) return 'WHAT WORK?'; if (m.st !== 'ok') return 'THEY ARE DOWN: GET TO THEM';
      if (m.job === 'watch' && c.job !== 'watch') { m.x = HQX; m.y = HQY + 22; }
      if (m.job !== c.job) m.jt = s.t;
      m.job = c.job; m.path = null; m.at = null; return '';
    }
    case 'back':                                       // somebody who dropped out has found the camp again
      if (a && a.gone) { a.gone = false; a.st = 'foot'; a.hp = a.max; a.t = 0; a.rv = 0; a.jx = a.jy = 0; a.gx = null; a.x = GX + (a.id - (s.np - 1) / 2) * 12; a.y = GY + 16; s.ev.push({ k: 'pup', by: a.id, x: a.x, y: a.y }); }
      return '';
    case 'bail':                                       // the player inside has left the game: nobody is in there any more
      if (car && car.by === who && car.riders.length) car.by = car.riders.shift();      // whoever rode along takes the wheel
      else if (car && car.by === who) { car.by = -1; car.idle = false; }
      if (a && a.st === 'car' && car) alight(s, car, 0, a.id);
      if (a) { spill(s, a); a.gone = true; a.st = 'down'; a.t = 1e9; }
      return '';
  }
  return 'WHAT?';
}
