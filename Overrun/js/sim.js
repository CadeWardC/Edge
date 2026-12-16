// Overrun: the fight itself. Survivors, the infected, guns, the director that decides when the horde comes, and
// the jobs a chapter asks for. No DOM and no network: the same code runs on the phone that hosts a room, alone,
// and in the headless tests. Distances are in tiles (about a metre); the clock ticks 30 times a second.
import { build, mulberry, FLOOR, WALL, LOW, WATER, DOOR, GATE } from './gen.js';
import { mapById } from './maps.js';

export const DT = 1 / 30, ALIVE = 0, DOWN = 1, DEAD = 2;
export const DIFFS = [
  { n: 'Easy', dmg: .5, hp: .8, mob: .7, sp: 1.5, cap: 2, boss: .2 },
  { n: 'Normal', dmg: 1, hp: 1, mob: 1, sp: 1, cap: 3, boss: .4 },
  { n: 'Hard', dmg: 1.6, hp: 1.15, mob: 1.25, sp: .75, cap: 4, boss: .6 },
  { n: 'Nightmare', dmg: 2.4, hp: 1.3, mob: 1.5, sp: .6, cap: 5, boss: .85 },
];
// rof shots a second, spr spread in radians, rl seconds to reload, res spare rounds (Infinity: never runs out).
export const WEAPONS = {
  pistol: { n: 'Pistol', dmg: 15, rof: 5.5, clip: 15, res: Infinity, spr: .035, rng: 22, rl: 1.1, side: 1, loud: .5 },
  magnum: { n: 'Magnum', dmg: 75, rof: 2.2, clip: 8, res: Infinity, spr: .012, rng: 26, rl: 1.6, side: 1, pierce: 2 },
  smg: { n: 'SMG', dmg: 11, rof: 13, clip: 50, res: 450, spr: .07, rng: 18, rl: 1.7, tier: 1 },
  shotgun: { n: 'Shotgun', dmg: 12, pel: 8, rof: 1.35, clip: 8, res: 64, spr: .2, rng: 10, rl: 2.2, tier: 1, loud: 2 },
  rifle: { n: 'Rifle', dmg: 20, rof: 9.5, clip: 40, res: 320, spr: .04, rng: 24, rl: 1.9, tier: 2 },
  autoshot: { n: 'Auto shotgun', dmg: 10, pel: 9, rof: 3.6, clip: 10, res: 80, spr: .19, rng: 10, rl: 2.5, tier: 2, loud: 2 },
  hunting: { n: 'Hunting rifle', dmg: 120, rof: 1.7, clip: 10, res: 90, spr: .004, rng: 34, rl: 2.5, tier: 2, pierce: 5 },
  crossbow: { n: 'Crossbow', dmg: 190, rof: 1.1, clip: 1, res: 36, spr: .004, rng: 28, rl: .9, tier: 2, pierce: 6, loud: 0 },
  lmg: { n: 'Machine gun', dmg: 23, rof: 11, clip: 150, res: 0, spr: .075, rng: 24, rl: 0, tier: 3 },
  flamer: { n: 'Flamethrower', dmg: 5, rof: 15, clip: 180, res: 0, spr: .3, rng: 6.5, rl: 0, tier: 3, how: 'flame', loud: 0 },
  launcher: { n: 'Grenade launcher', dmg: 320, rof: .9, clip: 1, res: 14, spr: .01, rng: 20, rl: 1.6, tier: 3, how: 'shell', loud: 2 },
  arc: { n: 'Arc gun', dmg: 46, rof: 3, clip: 45, res: 0, spr: 0, rng: 9, rl: 0, tier: 3, how: 'arc', loud: 0 },
  saw: { n: 'Chainsaw', dmg: 22, rof: 12, clip: 240, res: 0, spr: .7, rng: 1.9, rl: 0, tier: 3, how: 'saw', loud: 0 },
  mg: { n: 'Mounted gun', dmg: 26, rof: 15, clip: Infinity, res: 0, spr: .05, rng: 26, rl: 0 },
};
export const HEALS = { medkit: 'First aid kit', pills: 'Painkillers', adren: 'Adrenaline' };
export const THROWS = { beacon: 'Beeper bomb', fire: 'Firebomb', flash: 'Stun grenade' };
export const CARRY = { fuel: 'Fuel', fuse: 'Fuse', keycard: 'Keycard', survivor: 'Survivor', dynamite: 'Dynamite', wood: 'Firewood', wheel: 'Valve wheel', battery: 'Battery', sample: 'Sample' };
// The infected. sp marks the special ones the director rations; boss the ones a chapter is built round.
export const KINDS = {
  walker: { n: 'Infected', hp: 32, spd: 4.5, dmg: 6, rate: .9, r: .32, reach: 1.05 },
  crawler: { n: 'Crawler', hp: 10, spd: 5.6, dmg: 3, rate: .7, r: .24, reach: .95 },
  lunger: { n: 'Lunger', hp: 150, spd: 5, dmg: 8, rate: .8, r: .36, reach: 1.1, sp: 3 },
  weaver: { n: 'Weaver', hp: 120, spd: 3.8, dmg: 8, rate: 1, r: .36, reach: 1.1, sp: 2 },
  howler: { n: 'Howler', hp: 80, spd: 4.6, dmg: 6, rate: 1, r: .32, reach: 1.05, sp: 1.5 },
  burster: { n: 'Burster', hp: 55, spd: 5.3, dmg: 0, rate: 1, r: .42, reach: 1.2, sp: 2 },
  retcher: { n: 'Retcher', hp: 110, spd: 3.6, dmg: 8, rate: 1, r: .38, reach: 1.1, sp: 2 },
  bull: { n: 'Bull', hp: 480, spd: 4.3, dmg: 14, rate: 1.1, r: .5, reach: 1.3, sp: 1.5 },
  shade: { n: 'Shade', hp: 95, spd: 5.6, dmg: 16, rate: 1.2, r: .32, reach: 1.1, sp: 1.5 },
  shell: { n: 'Shellback', hp: 300, spd: 3, dmg: 22, rate: 1.3, r: .45, reach: 1.25, sp: 1.5 },
  nest: { n: 'Nest', hp: 380, spd: 0, dmg: 0, rate: 1, r: .8, reach: 0, still: 1 },
  brute: { n: 'Brute', hp: 6000, spd: 4.5, dmg: 28, rate: 1.2, r: .5, reach: 1.6, boss: 1 },
  mother: { n: 'Mother', hp: 9000, spd: 1.8, dmg: 30, rate: 1.4, r: .5, reach: 1.8, boss: 1 },
};
export const KIND_LIST = Object.keys(KINDS), WEAPON_LIST = Object.keys(WEAPONS);
const IDLE = 0, CHASE = 1, WIND = 2, ACT = 3, STUN = 4, FLEE = 5;
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const angDiff = (a, b) => { let d = (a - b) % 6.283185307; if (d > Math.PI) d -= 6.283185307; if (d < -Math.PI) d += 6.283185307; return d; };

// ---- the ground ----
export const tileAt = (m, x, y) => x < 0 || y < 0 || x >= m.w || y >= m.h ? WALL : m.t[(y | 0) * m.w + (x | 0)];
const solid = t => t === WALL || t === LOW || t === DOOR || t === GATE;
const opaque = t => t === WALL || t === DOOR || t === GATE;
const roam = t => t === FLOOR || t === WATER || t === DOOR; // where the infected can go: they break doors, not gates
function blockedAt(m, x, y, r) {
  for (let j = Math.floor(y - r); j <= Math.floor(y + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) if (solid(tileAt(m, i, j))) return true;
  return false;
}
export function slide(m, e, dx, dy, r) {
  let moved = false;
  if (dx && !blockedAt(m, e.x + dx, e.y, r)) { e.x += dx; moved = true; }
  if (dy && !blockedAt(m, e.x, e.y + dy, r)) { e.y += dy; moved = true; }
  return moved;
}
// How far a straight line from (x, y) at angle a gets before something you cannot see through, up to max.
export function ray(m, x, y, a, max) {
  const dx = Math.cos(a), dy = Math.sin(a); let ix = Math.floor(x), iy = Math.floor(y);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, tdx = Math.abs(1 / (dx || 1e-9)), tdy = Math.abs(1 / (dy || 1e-9));
  let tx = (dx > 0 ? ix + 1 - x : x - ix) * tdx, ty = (dy > 0 ? iy + 1 - y : y - iy) * tdy, t = 0;
  while (t < max) {
    if (tx < ty) { t = tx; tx += tdx; ix += sx; } else { t = ty; ty += tdy; iy += sy; }
    if (opaque(tileAt(m, ix, iy))) return Math.min(t, max);
  }
  return max;
}
export const los = (m, x0, y0, x1, y1) => { const d = Math.hypot(x1 - x0, y1 - y0); return d < .01 || ray(m, x0, y0, Math.atan2(y1 - y0, x1 - x0), d) >= d - .01; };
function setTile(G, i, t) { if (G.map.t[i] === t) return; G.map.t[i] = t; G.tiles.push(i, t); G.tv++; }

// ---- a new chapter ----
// o: { seed, diff, players: [{ name, bot }], carry: [what each survivor brings from the last chapter] }
export function create(mapId, o = {}) {
  const def = mapById(mapId), map = build(def), rnd = mulberry((o.seed || 1) * 7919 + mapId), D = DIFFS[o.diff ?? 1];
  const G = { def, map, rnd, D, diff: o.diff ?? 1, t: 0, tick: 0, ps: [], zs: [], zi: new Map(), nid: 1, pj: [], items: [], objs: [], pools: [], fx: [], tiles: [], tv: 0, iv: 0, ov: 0,
    si: -1, st: null, dark: def.mods?.dark || 0, base: def.mods?.dark || 0, front: null, over: null, why: '', noise: 0, shells: [], train: null, lure: null, doors: new Map(), hud: {}, used: new Set(),
    dir: { mob: 40 + rnd() * 25, sp: 18 + rnd() * 10, wave: 6, tr: 5, bossAt: !def.finale && rnd() < D.boss ? .45 + rnd() * .3 : 9, storm: 10 + rnd() * 8, shell: 6 }, mods: def.mods || {} };
  G.ff = new Int16Array(map.w * map.h).fill(-1); G.q = new Int32Array(map.w * map.h);
  G.gw = Math.ceil(map.w / 2); G.gh = Math.ceil(map.h / 2); G.head = new Int32Array(G.gw * G.gh); G.next = new Int32Array(512);
  G.floor = []; for (let i = 0; i < map.t.length; i++) if (map.t[i] === FLOOR && map.dStart[i] > 0) G.floor.push(i);
  const names = o.players || [{ name: 'You' }];
  for (const [i, pl] of names.entries()) {
    const c = o.carry?.[i], a = i * 1.57 + .8;
    G.ps.push({ i, name: pl.name, bot: !!pl.bot, x: map.start[0] + Math.cos(a) * 1.3, y: map.start[1] + Math.sin(a) * 1.3, a: 0, hp: c?.hp ?? 100, st: ALIVE, downs: 0,
      w: c?.w ? c.w.slice() : ['smg', 'pistol'], am: c?.am ? c.am.map(x => ({ ...x })) : [{ c: 50, r: 450 }, { c: 15, r: Infinity }], cur: 0, thr: c?.thr || null, heal: c?.heal || null,
      carry: -1, pin: 0, mg: -1, cd: 0, rl: 0, healT: 0, rev: 0, shove: 0, slow: 0, boost: 0, goo: 0, cold: 0, kx: 0, ky: 0, dead: 0, mob: 0, loud: -9, kills: 0, hint: '', seen: {}, useWas: false, moved: 0 });
    for (const [k, key] of G.ps[i].w.entries()) if (key && WEAPONS[key].res === Infinity) G.ps[i].am[k].r = Infinity; // JSON loses Infinity on the way between chapters
  }
  // gates that a job opens start shut
  for (const s of def.stages) for (const a of [s.on, s.then]) if (a?.open) for (const i of gate(G, a.open).tiles) map.t[i] = GATE;
  G.stages = def.stages.map(s => ({ ...s }));
  for (const s of G.stages) { // decide where everything is before any loot is put down
    if (typeof s.at === 'string') s.pos = [place(G, s.at)]; else if (s.at) s.pos = places(G, s.at.n, s.at.a, s.at.b);
    if (s.to) s.dst = place(G, s.to);
    if (s.t === 'collect' || s.t === 'destroy') s.spots = places(G, s.n, s.a, s.b);
    if (s.t === 'use') s.ids = s.pos.map(([x, y]) => addObj(G, { k: 'use', what: s.what, x, y, prog: 0, need: s.secs || 3, live: false }).id);
    if (s.t === 'collect') addObj(G, { k: 'depot', x: s.dst[0], y: s.dst[1], what: s.item });
  }
  const [sx, sy] = map.start;
  addObj(G, { k: 'ammo', x: sx, y: sy + 2 });
  for (const [k, v] of (def.kit || ['shotgun']).entries()) addItem(G, 'w', v, sx - 2 + k * 1.2, sy - 2); addItem(G, 'heal', 'medkit', sx + 2, sy - 2); addItem(G, 'heal', 'pills', sx + 2, sy - 1); addItem(G, 'thr', 'beacon', sx - 2, sy - 1);
  for (const p of map.pts) if (!G.used.has(p.i)) loot(G, p);
  for (const f of [.3, .6, .85]) { const [x, y] = place(G, '@' + f), s = nearFree(G, x, y, 2); addObj(G, { k: 'ammo', x: s[0], y: s[1] }); }
  for (let k = 0; k < 8; k++) { const i = G.floor[(rnd() * G.floor.length) | 0]; if (map.dStart[i] > 14) addObj(G, { k: 'barrel', x: i % map.w + .5, y: ((i / map.w) | 0) + .5, hp: 20 }); }
  for (const pr of map.props) if (pr.k === 'car' && pr.alarm) addObj(G, { k: 'alarm', x: pr.x + pr.w / 2, y: pr.y + pr.h / 2, r: Math.max(pr.w, pr.h) / 2 + .75 });
  if (G.mods.cold) { for (let f = .12; f < 1; f += 18 / map.len) { const [x, y] = place(G, '@' + f), s = nearFree(G, x, y, 2); addObj(G, { k: 'heat', x: s[0], y: s[1] }); } for (const p of map.pts) if (rnd() < .4) addObj(G, { k: 'heat', x: p.x + 1, y: p.y }); }
  if (G.mods.vents) for (let k = 0; k < G.mods.vents; k++) { const [x, y] = place(G, '@' + (.14 + .76 * (k + rnd() * .6) / G.mods.vents)); G.pools.push({ k: 'gas', x, y, r: 2.4, t: Infinity, cyc: 3.5 + rnd() * 2.5, ph: rnd() * 8 }); }
  if (G.mods.nests) for (const [x, y] of places(G, G.mods.nests, .2, .9)) spawn(G, 'nest', x, y, IDLE);
  if (G.mods.front) G.front = { ...G.mods.front, pos: -G.mods.front.delay * G.mods.front.spd };
  if (G.mods.train) G.train = { ...map.marks[G.mods.train + '.track'], next: 14 + rnd() * 6, warn: 0, x: 0, dir: 1, on: false, hit: new Set() };
  const n = Math.round(G.floor.length / 55 * (def.pop || 1) * (.6 + .4 * D.mob));
  for (let k = 0; k < n; k++) { const i = G.floor[(rnd() * G.floor.length) | 0]; if (map.dStart[i] > 16 && map.dEnd[i] > 8) spawn(G, 'walker', i % map.w + .5, ((i / map.w) | 0) + .5, IDLE); }
  field(G); advance(G);
  return G;
}
const gate = (G, ref) => G.map.gates[ref === 'gx' ? G.map.gates.length - 1 : +ref.slice(1)];
// A named place: 'start', 'end', '@.5' (halfway along the way through), 'g1' (by a gate), or a mark a maker left.
export function place(G, ref) {
  const m = G.map;
  if (ref === 'start') return m.start; if (ref === 'end') return m.end;
  if (ref[0] === '@') { const i = m.path[clamp(Math.round(+ref.slice(1) * (m.path.length - 1)), 0, m.path.length - 1)]; return [i % m.w + .5, ((i / m.w) | 0) + .5]; }
  if (/^g(\d+|x)$/.test(ref)) { const g = gate(G, ref); return [g.x, g.y]; }
  if (m.marks[ref]) return m.marks[ref];
  throw new Error(`${m.name}: no place called ${ref}`);
}
// n side rooms between two points along the way, as far from each other as can be; open floor if rooms run out.
function places(G, n, a = 0, b = 1) {
  const m = G.map, out = [], far = (x, y) => out.reduce((d, p) => Math.min(d, Math.hypot(p[0] - x, p[1] - y)), 99);
  const cand = m.pts.filter(p => p.prog >= a && p.prog <= b && !G.used.has(p.i) && m.part[p.i] !== 0 && m.part[p.i] !== m.parts.length - 1);
  while (out.length < n && cand.length) {
    let best = 0, bs = -1;
    for (const [k, p] of cand.entries()) { const s = Math.min(far(p.x, p.y), 30) + Math.min(p.off, 12) * .7 + G.rnd() * 3; if (s > bs) { bs = s; best = k; } }
    const p = cand.splice(best, 1)[0]; G.used.add(p.i); out.push([p.x, p.y]);
  }
  for (let tries = 0; out.length < n && tries < 4000; tries++) {
    const i = G.floor[(G.rnd() * G.floor.length) | 0], f = m.dStart[i] / m.len, x = i % m.w + .5, y = ((i / m.w) | 0) + .5;
    if (f < a || f > b || G.used.has(i) || far(x, y) < (tries < 2000 ? 9 : 3) || m.dPath[i] < (tries < 1000 ? 3 : 0)) continue;
    G.used.add(i); out.push([x, y]);
  }
  if (out.length < n) throw new Error(`${m.name}: nowhere to put ${n} things between ${a} and ${b}`);
  return out;
}
function nearFree(G, x, y, r) {
  for (let k = 0; k < 30; k++) { const X = x + (G.rnd() * 2 - 1) * r, Y = y + (G.rnd() * 2 - 1) * r; if (tileAt(G.map, X, Y) === FLOOR && G.map.dStart[(Y | 0) * G.map.w + (X | 0)] >= 0 && !blockedAt(G.map, X, Y, .3)) return [X, Y]; }
  return [x, y];
}
function addObj(G, o) { o.id = G.nid++; G.objs.push(o); G.ov++; return o; }
function addItem(G, k, v, x, y, am) { const it = { id: G.nid++, k, v, x, y, held: -1, am }; G.items.push(it); G.iv++; return it; }
function loot(G, p) {
  const r = G.rnd(), rich = G.def.loot || 1, x = p.x, y = p.y, pick = a => a[(G.rnd() * a.length) | 0];
  if (r < .2 * rich) { const q = G.rnd(); addItem(G, 'w', q < .08 ? 'magnum' : p.prog < .3 && q < .8 ? pick(['smg', 'shotgun']) : q < .72 ? pick(['rifle', 'autoshot', 'hunting', 'crossbow']) : pick(['lmg', 'flamer', 'launcher', 'arc', 'saw']), x, y); }
  else if (r < .36) addObj(G, { k: 'ammo', x, y });
  else if (r < .5) addItem(G, 'heal', 'medkit', x, y);
  else if (r < .64) addItem(G, 'heal', G.rnd() < .7 ? 'pills' : 'adren', x, y);
  else if (r < .84) addItem(G, 'thr', pick(['beacon', 'fire', 'flash']), x, y);
  else if (r < .93) addObj(G, { k: 'barrel', x, y, hp: 20 });
}
function spawn(G, k, x, y, st = CHASE) {
  const K = KINDS[k], z = { id: G.nid++, k, K, x, y, a: G.rnd() * 6.28, hp: K.hp * (K.boss || K.sp ? G.D.hp : 1), st, t: 0, cd: 1 + G.rnd() * 2, tg: -1, sp: K.spd * (.85 + .3 * G.rnd()), r: K.r, kx: 0, ky: 0, burn: 0, pin: -1, wind: 0, n: 0, px: 0, py: 0, got: 0, sub: (G.rnd() * 30) | 0 };
  z.max = z.hp; G.zs.push(z); G.zi.set(z.id, z); return z;
}

// ---- helpers the bots and the screen share ----
export const weaponOf = p => p.mg >= 0 ? 'mg' : p.w[slotOf(p)];
export const slotOf = p => p.st === DOWN || (p.carry >= 0 && !p.freeHands) || !p.w[0] ? 1 : p.cur;
export const progress = (G, p) => 1 - G.map.dEnd[(p.y | 0) * G.map.w + (p.x | 0)] / G.map.len;
export const humans = G => G.ps.filter(p => !p.bot);
// Who has to be there for a job that needs "everyone": the people playing, or the bots if nobody is.
function needed(G) { const h = G.ps.filter(p => !p.bot && p.st === ALIVE); return h.length ? h : humans(G).some(p => p.st !== DEAD) ? [] : G.ps.filter(p => p.st === ALIVE); }
// What the team should be heading for right now: [{ x, y, k }] with k one of go, use, item, drop, kill.
export function goals(G) {
  const s = G.st, out = [];
  if (!s) return out;
  if (s.t === 'use') { for (const id of s.ids) { const o = G.objs.find(o => o.id === id); if (o.prog < 1) out.push({ x: o.x, y: o.y, k: 'use', id }); } }
  else if (s.t === 'hold' || s.t === 'reach' || s.t === 'defend') { if (s.pos) out.push({ x: s.pos[0][0], y: s.pos[0][1], k: 'go', r: s.r || (s.t === 'hold' ? 10 : 3) }); }
  else if (s.t === 'collect') { for (const it of G.items) if (it.k === 'obj' && it.held < 0) out.push({ x: it.x, y: it.y, k: 'item', id: it.id }); out.push({ x: s.dst[0], y: s.dst[1], k: 'drop' }); }
  else if (s.t === 'escort') out.push({ x: s.cart.x, y: s.cart.y, k: 'go', r: 2.5 });
  else if (s.t === 'destroy' || s.t === 'boss') { for (const id of s.ids) { const z = G.zi.get(id); if (z) out.push({ x: z.x, y: z.y, k: 'kill', id }); } }
  else if (s.t === 'safe') out.push({ x: G.map.end[0], y: G.map.end[1], k: 'go', r: 2 });
  return out;
}

// ---- the jobs ----
function act(G, a) {
  if (!a) return;
  const m = G.map;
  if (a.open) { for (const i of gate(G, a.open).tiles) setTile(G, i, a.open === 'gx' || a.open === 'g0' ? DOOR : FLOOR); G.fx.push(['gate', gate(G, a.open).x, gate(G, a.open).y]); }
  if (a.alarm) horde(G, a.alarm * 1.2);
  if (a.dark != null) { G.dark = G.base = a.dark; }
  if (a.front) G.front = { ...a.front, pos: -a.front.delay * a.front.spd };
  if (a.vents === 0) G.pools = G.pools.filter(p => p.k !== 'gas');
  if (a.heat) { const [x, y] = place(G, a.heat); addObj(G, { k: 'heat', x: x + 1, y: y + 1 }); }
  if (a.boom) { const [x, y] = place(G, a.boom); boom(G, x, y, 4, 500, 30); }
  void m;
}
function advance(G) {
  if (G.st) act(G, G.st.then);
  G.si++; const s = G.st = G.stages[G.si];
  if (!s) { G.over = 'won'; return; }
  act(G, s.on); s.lim = s.limit || 0;
  G.fx.push(['say', s.say]);
  if (s.t === 'use') for (const id of s.ids) { G.objs.find(o => o.id === id).live = true; G.ov++; }
  if (s.t === 'hold' || s.t === 'defend') s.left = s.secs;
  if (s.t === 'collect') { s.got = 0; for (const [x, y] of s.spots) addItem(G, 'obj', s.item, x, y); }
  if (s.t === 'escort') { s.from = s.pi = along(G, s.a); s.end = along(G, s.b); s.cart = addObj(G, { k: 'cart', what: s.what, x: 0, y: 0, a: 0 }); cartAt(G, s); }
  if (s.t === 'defend') s.core = addObj(G, { k: 'core', what: s.what, x: s.pos[0][0], y: s.pos[0][1], hp: s.hp || 600, max: s.hp || 600 });
  if (s.t === 'destroy') s.ids = s.spots.map(([x, y]) => spawn(G, 'nest', x, y, IDLE).id);
  if (s.t === 'boss') { const at = s.pos ? s.pos[0] : spawnSpots(G, 1, 14, 26)[0] || G.map.end; s.ids = [spawn(G, s.kind || 'brute', at[0], at[1], CHASE).id]; G.fx.push(['boss', at[0], at[1]]); }
  if ((s.t === 'hold' || s.t === 'defend' || s.t === 'boss') && s.pos) { // something to fight with
    const [x, y] = s.pos[0];
    if (!G.objs.some(o => o.k === 'ammo' && Math.hypot(o.x - x, o.y - y) < 8)) { const p = nearFree(G, x, y, 3); addObj(G, { k: 'ammo', x: p[0], y: p[1] }); }
    const p = nearFree(G, x, y, 3), q = nearFree(G, x, y, 3); addItem(G, 'heal', 'medkit', p[0], p[1]); addItem(G, 'thr', ['beacon', 'fire', 'flash'][(G.rnd() * 3) | 0], q[0], q[1]);
    for (let k = 0; k < (s.mg || 0); k++) { const g = nearFree(G, x, y, 4); addObj(G, { k: 'mg', x: g[0], y: g[1], by: -1 }); }
  }
  G.dir.wave = 5;
}
// How far along the way through a place is: a fraction, or the nearest point of the way to a named place.
function along(G, ref) {
  const m = G.map; if (typeof ref === 'number') return ref * (m.path.length - 1);
  const [x, y] = place(G, ref); let best = 0, bd = 1e9;
  for (const [k, i] of m.path.entries()) { const d = Math.hypot(i % m.w + .5 - x, ((i / m.w) | 0) + .5 - y); if (d < bd) { bd = d; best = k; } }
  return best;
}
function cartAt(G, s) {
  const m = G.map, i = Math.floor(s.pi), f = s.pi - i, a = m.path[i], b = m.path[Math.min(i + 1, m.path.length - 1)];
  const ax = a % m.w + .5, ay = ((a / m.w) | 0) + .5, bx = b % m.w + .5, by = ((b / m.w) | 0) + .5;
  s.cart.x = ax + (bx - ax) * f; s.cart.y = ay + (by - ay) * f; if (a !== b) s.cart.a = Math.atan2(by - ay, bx - ax);
}
function stageTick(G, dt) {
  const s = G.st; if (!s || G.over) return;
  const up = G.ps.filter(p => p.st === ALIVE), near = (x, y, r) => up.some(p => Math.hypot(p.x - x, p.y - y) < r);
  let done = false, num = '';
  if (s.lim) { s.lim -= dt; if (s.lim <= 0) return lose(G, 'Out of time.'); }
  if (s.t === 'use') { const objs = s.ids.map(id => G.objs.find(o => o.id === id)), n = objs.filter(o => o.prog >= 1).length; done = n === objs.length; num = objs.length > 1 ? `${n} / ${objs.length}` : Math.round(objs[0].prog * 100) + '%'; }
  else if (s.t === 'hold') { if (!s.pos || near(s.pos[0][0], s.pos[0][1], s.r || 10)) s.left -= dt; done = s.left <= 0; num = Math.ceil(s.left) + ' s'; }
  else if (s.t === 'reach') { const n = needed(G); done = n.length > 0 && n.every(p => Math.hypot(p.x - s.pos[0][0], p.y - s.pos[0][1]) < (s.r || 3)); }
  else if (s.t === 'collect') { done = s.got >= s.n; num = `${s.got} / ${s.n}`; }
  else if (s.t === 'escort') {
    const c = s.cart, held = G.zs.some(z => z.st !== IDLE && !z.K.still && Math.hypot(z.x - c.x, z.y - c.y) < 2.2 && los(G.map, z.x, z.y, c.x, c.y));
    c.go = near(c.x, c.y, 3.5) && !held; c.held = held;
    if (c.go) { s.pi = Math.min(s.end, s.pi + (s.spd || 1.3) * dt); cartAt(G, s); }
    done = s.pi >= s.end; num = Math.round((s.pi - s.from) / (s.end - s.from) * 100) + '%';
  } else if (s.t === 'defend') { s.left -= dt; if (s.core.hp <= 0) return lose(G, `The ${s.what || 'machine'} was destroyed.`); done = s.left <= 0; num = Math.ceil(s.left) + ' s'; }
  else if (s.t === 'destroy' || s.t === 'boss') { const n = s.ids.filter(id => G.zi.has(id)).length; done = n === 0; num = s.t === 'destroy' ? `${s.ids.length - n} / ${s.ids.length}` : ''; }
  else if (s.t === 'safe') { const E = G.map.parts[G.map.parts.length - 1], n = needed(G); done = n.length > 0 && n.every(p => p.x > E.x + .6 && p.x < E.x + E.w - .6 && p.y > E.y + .6 && p.y < E.y + E.h - .6); }
  G.hud.say = s.say; G.hud.num = num; G.hud.lim = s.lim ? Math.ceil(s.lim) : 0;
  if (done) { for (const o of [s.core, s.cart]) if (o) { o.gone = true; G.ov++; } G.fx.push(['done']); advance(G); }
}
function lose(G, why) { if (!G.over) { G.over = 'lost'; G.why = why; } }

// ---- hurting things ----
function hurt(G, p, dmg, quiet) {
  if (p.st === DEAD || G.over) return;
  p.hp -= dmg; p.hurtT = G.t; if (!quiet) { p.slow = .35; G.fx.push(['ow', p.i]); }
  if (p.hp > 0) return;
  if (p.st === ALIVE && p.downs < 2) { p.st = DOWN; p.hp = 300; p.downs++; p.rev = 0; drop(G, p); unmount(G, p); freePin(G, p); G.fx.push(['down', p.i]); }
  else { p.st = DEAD; p.hp = 0; p.dead = 35; drop(G, p); unmount(G, p); freePin(G, p); G.fx.push(['dead', p.i]); }
}
function freePin(G, p) { const z = G.zi.get(p.pin); if (z) { z.pin = -1; z.st = CHASE; z.cd = 4; } p.pin = 0; }
function drop(G, p) { if (p.carry >= 0) { const it = G.items.find(i => i.id === p.carry); if (it) { it.held = -1; it.x = p.x; it.y = p.y; } p.carry = -1; p.freeHands = false; G.iv++; } }
function unmount(G, p) { if (p.mg >= 0) { const o = G.objs.find(o => o.id === p.mg); if (o) o.by = -1; p.mg = -1; G.ov++; } }
// Damage to one of the infected. from: the survivor who did it; ax, ay: where it came from (a Shellback's front shrugs it off).
function hit(G, z, dmg, from, ax, ay, kind) {
  if (z.dead) return;
  if (z.k === 'shell' && kind !== 'fire' && kind !== 'boom' && ax != null && Math.abs(angDiff(Math.atan2(ay - z.y, ax - z.x), z.a)) < 1.15) { dmg *= .15; G.fx.push(['clang', z.x, z.y]); }
  if (z.st === IDLE) wake(G, z, true);
  z.hp -= dmg; z.got += dmg; if (!z.K.boss && !z.K.sp) z.slowT = .18;
  if (z.hp <= 0) kill(G, z, from);
}
function wake(G, z, spread) {
  if (z.st !== IDLE) return; if (!z.K.still) z.st = CHASE;
  if (spread) for (const o of G.zs) if (o.st === IDLE && !o.K.still && Math.hypot(o.x - z.x, o.y - z.y) < (G.mods.quiet ? 3 : 5)) o.st = CHASE;
}
function kill(G, z, from) {
  z.dead = true; G.zi.delete(z.id); G.fx.push(['die', z.x, z.y, KIND_LIST.indexOf(z.k)]);
  if (from >= 0 && G.ps[from]) G.ps[from].kills++;
  if (z.pin >= 0) { const p = G.ps[z.pin]; if (p && p.pin === z.id) p.pin = 0; }
  if (z.k === 'burster') burst(G, z);
  if (z.K.boss) G.fx.push(['bossdead', z.x, z.y]);
}
function burst(G, z) {
  G.fx.push(['burst', z.x, z.y]);
  for (const p of G.ps) if (p.st !== DEAD && Math.hypot(p.x - z.x, p.y - z.y) < 3.2) { hurt(G, p, 18 * G.D.dmg); p.goo = 9; for (const [x, y] of spawnSpots(G, 6, 10, 20)) spawn(G, 'walker', x, y); }
}
function boom(G, x, y, r, zd, pd, from = -1) {
  G.fx.push(['boom', x, y, r]);
  for (const z of G.zs) { const d = Math.hypot(z.x - x, z.y - y); if (!z.dead && d < r + z.r) hit(G, z, zd * (1 - .6 * d / r), from, x, y, 'boom'); }
  for (const p of G.ps) { const d = Math.hypot(p.x - x, p.y - y); if (p.st !== DEAD && d < r) hurt(G, p, pd * (1 - d / r) * Math.max(.6, G.D.dmg)); }
  for (const o of G.objs) if (!o.gone && Math.hypot(o.x - x, o.y - y) < r) { if (o.k === 'barrel') o.hp = Math.min(o.hp, 0); if (o.k === 'alarm' && !o.off) setOff(G, o); }
}
function setOff(G, o) { o.off = true; o.ring = 8; G.ov++; G.fx.push(['alarm', o.x, o.y]); horde(G, 1); }

// ---- the director ----
// Distance from every tile to the nearest survivor, the way the infected walk it. They follow it downhill.
function field(G) {
  const m = G.map, ff = G.ff, q = G.q, w = m.w, t = m.t; ff.fill(-1); let head = 0, tail = 0;
  const src = (x, y) => { const i = (y | 0) * w + (x | 0); if (ff[i] < 0 && roam(t[i])) { ff[i] = 0; q[tail++] = i; } };
  for (const p of G.ps) if (p.st !== DEAD) src(p.x, p.y);
  if (G.st?.core && !G.st.core.gone) src(G.st.core.x + 1, G.st.core.y);
  while (head < tail) {
    const c = q[head++], d = ff[c]; if (d >= 70) continue;
    if (ff[c - 1] < 0 && roam(t[c - 1])) { ff[c - 1] = d + 1; q[tail++] = c - 1; }
    if (ff[c + 1] < 0 && roam(t[c + 1])) { ff[c + 1] = d + 1; q[tail++] = c + 1; }
    if (ff[c - w] < 0 && roam(t[c - w])) { ff[c - w] = d + 1; q[tail++] = c - w; }
    if (ff[c + w] < 0 && roam(t[c + w])) { ff[c + w] = d + 1; q[tail++] = c + w; }
  }
}
// Places for the infected to come from: a walk of lo to hi tiles from the team, out of sight where that can be had.
function spawnSpots(G, n, lo, hi) {
  const m = G.map, out = [], up = G.ps.filter(p => p.st !== DEAD);
  for (let pass = 0; pass < 3 && out.length < n; pass++) for (let k = 0; k < 250 && out.length < n; k++) {
    const i = G.floor[(G.rnd() * G.floor.length) | 0], d = G.ff[i], x = i % m.w + .5, y = ((i / m.w) | 0) + .5;
    if (d < lo - pass * 3 || d > hi + pass * 12) continue;
    if (G.front && m.dStart[i] < G.front.pos + 3) continue;
    if (up.some(p => Math.hypot(p.x - x, p.y - y) < 10 - pass * 2 || (pass < 1 && Math.hypot(p.x - x, p.y - y) < 17 && los(m, x, y, p.x, p.y)))) continue;
    out.push([x, y]);
  }
  return out;
}
export function horde(G, size) {
  if (G.zs.length > 150) return;
  const up = G.ps.filter(p => p.st === ALIVE).length, n = Math.round((15 + G.rnd() * 8) * size * G.D.mob * (.5 + .125 * up)), spots = spawnSpots(G, 3, 13, 24);
  if (!spots.length) return;
  for (let k = 0; k < n; k++) { const [x, y] = spots[k % spots.length], p = nearFree(G, x, y, 1.5); spawn(G, 'walker', p[0], p[1]); }
  G.fx.push(['horde']);
}
function direct(G, dt) {
  const d = G.dir, s = G.st, D = G.D, up = G.ps.filter(p => p.st !== DEAD);
  if (!up.length || !s) return;
  const lead = Math.max(...up.map(p => progress(G, p))), busy = G.zs.reduce((n, z) => n + (z.st !== IDLE && !z.K.still ? 1 : 0), 0);
  d.mob -= dt * (s.rush ? 5 : 1); d.sp -= dt * (s.horde || s.rush ? 1.4 : 1); d.wave -= dt; d.tr -= dt;
  if (lead < .06 && G.t < 40 && !s.horde) return; // nobody is hunted in the first safe room
  if (d.mob <= 0) { d.mob = (70 + G.rnd() * 50) / D.mob; if (busy < 45 && !s.horde) horde(G, s.rush ? .55 : 1); }
  if (s.horde && d.wave <= 0) { d.wave = 12 + G.rnd() * 4; if (busy < 55) horde(G, .75 * s.horde); }
  if (d.sp <= 0) {
    d.sp = (20 + G.rnd() * 16) * D.sp;
    if (G.zs.reduce((n, z) => n + (z.K.sp ? 1 : 0), 0) < D.cap) {
      const w = G.def.sp || {}, list = KIND_LIST.filter(k => KINDS[k].sp && w[k] !== 0); let tot = 0, r;
      for (const k of list) tot += KINDS[k].sp * (w[k] || 1);
      r = G.rnd() * tot; let pick = list[0];
      for (const k of list) { r -= KINDS[k].sp * (w[k] || 1); if (r <= 0) { pick = k; break; } }
      const at = spawnSpots(G, 1, 14, 26)[0]; if (at) { spawn(G, pick, at[0], at[1]); G.fx.push(['cue', KIND_LIST.indexOf(pick)]); }
    }
  }
  if (lead > d.bossAt) { d.bossAt = 9; const at = spawnSpots(G, 1, 16, 28)[0]; if (at) { spawn(G, 'brute', at[0], at[1]); G.fx.push(['boss', at[0], at[1]]); } }
  if (d.tr <= 0) { d.tr = 6; if (G.zs.length < 70 && !G.mods.quiet) for (const [x, y] of spawnSpots(G, 3, 20, 40)) spawn(G, 'walker', x, y, IDLE); }
}

// ---- what the place does ----
function world(G, dt) {
  const m = G.map, mods = G.mods, d = G.dir;
  if (mods.blackout) { const on = (G.t % (2 * mods.blackout)) < mods.blackout, v = on ? G.base : .94; if (v !== G.dark) { G.dark = v; G.fx.push(['flick']); } }
  if (mods.storm) { d.storm -= dt; if (d.storm <= 0) { d.storm = 9 + G.rnd() * 9; G.fx.push(['bolt']); if (G.rnd() < .3 && G.t > 30) horde(G, .5); } }
  if (mods.shell) {
    d.shell -= dt * mods.shell;
    if (d.shell <= 0) { d.shell = 4 + G.rnd() * 5; const up = G.ps.filter(p => p.st !== DEAD); if (up.length && G.t > 15) { const p = up[(G.rnd() * up.length) | 0], a = G.rnd() * 6.28, r = G.rnd() * 6; G.shells.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, t: 2.3 }); } }
  }
  for (const s of G.shells) { s.t -= dt; if (s.t <= 0) boom(G, s.x, s.y, 3.2, 450, 55); }
  G.shells = G.shells.filter(s => s.t > 0);
  if (mods.quiet) { G.noise = G.noise < 0 ? G.noise + .04 * dt : Math.max(0, G.noise - .06 * dt); if (G.noise >= 1) { G.noise = -.6; G.fx.push(['woke']); for (const z of G.zs) if (z.st === IDLE && !z.K.still && G.ff[(z.y | 0) * m.w + (z.x | 0)] >= 0 && G.ff[(z.y | 0) * m.w + (z.x | 0)] < 26) z.st = CHASE; horde(G, .8); } }
  const T = G.train;
  if (T) {
    if (!T.on) { T.next -= dt; if (T.next <= 4 && !T.warn) { T.warn = 1; T.dir = G.rnd() < .5 ? 1 : -1; G.fx.push(['train']); } if (T.next <= 0) { T.on = true; T.x = T.dir > 0 ? T.x0 - 4 : T.x1 + 4; T.hit.clear(); } }
    else {
      T.x += T.dir * 46 * dt; const a = Math.min(T.x, T.x - T.dir * 34), b = Math.max(T.x, T.x - T.dir * 34);
      for (const p of G.ps) if (p.st !== DEAD && !T.hit.has(p.i) && p.y > T.y0 && p.y < T.y1 && p.x > a && p.x < b) { T.hit.add(p.i); hurt(G, p, 65); p.ky = (p.y < (T.y0 + T.y1) / 2 ? -1 : 1) * 14; }
      for (const z of G.zs) if (!z.dead && z.y > T.y0 && z.y < T.y1 && z.x > a && z.x < b) hit(G, z, z.K.boss ? 600 : 9999, -1);
      if (T.dir > 0 ? a > T.x1 : b < T.x0) { T.on = false; T.warn = 0; T.next = 20 + G.rnd() * 12; }
    }
  }
  const F = G.front;
  if (F) {
    F.pos = Math.min(m.len - 6, F.pos + F.spd * dt);
    const dps = { fire: 14, flood: 6, gas: 9, cave: 45, snow: 30 }[F.k];
    for (const p of G.ps) { if (p.st === DEAD) continue; const ds = m.dStart[(p.y | 0) * m.w + (p.x | 0)]; p.inFront = ds >= 0 && ds < F.pos - (F.k === 'flood' ? 5 : 0); if (ds >= 0 && ds < F.pos) { if (F.k === 'flood') p.slow = Math.max(p.slow, .1); if (p.inFront) hurt(G, p, dps * dt * Math.max(.7, G.D.dmg), true); } }
    if (G.tick % 15 === 0 && F.k !== 'flood' && F.k !== 'gas') for (const z of G.zs) { const ds = m.dStart[(z.y | 0) * m.w + (z.x | 0)]; if (!z.dead && !z.K.boss && ds >= 0 && ds < F.pos - 1) hit(G, z, F.k === 'fire' ? 30 : 9999, -1, null, null, 'fire'); }
    if (G.tick % 30 === 0) for (const it of G.items) if (it.k === 'obj' && it.held < 0 && m.dStart[(it.y | 0) * m.w + (it.x | 0)] < F.pos + 2) { const i = m.path[clamp(Math.round(F.pos + 10), 0, m.path.length - 1)]; it.x = i % m.w + .5; it.y = ((i / m.w) | 0) + .5; G.iv++; }
  }
  if (mods.cold) for (const p of G.ps) {
    if (p.st !== ALIVE) continue;
    const warm = G.objs.some(o => o.k === 'heat' && Math.hypot(o.x - p.x, o.y - p.y) < 6) || G.pools.some(o => o.k === 'fire' && Math.hypot(o.x - p.x, o.y - p.y) < 6);
    p.cold = clamp(p.cold + (warm ? -dt / 3 : dt / 16), 0, 1); if (p.cold >= 1) hurt(G, p, 2.2 * dt, true);
  }
  for (const o of G.pools) {
    if (o.t !== Infinity) o.t -= dt;
    if (o.k === 'gas') o.on = ((G.t + o.ph) % (2 * o.cyc)) < o.cyc;
    if (o.k === 'gas' && !o.on) continue;
    for (const p of G.ps) if (p.st !== DEAD && Math.hypot(p.x - o.x, p.y - o.y) < o.r) hurt(G, p, (o.k === 'acid' ? 12 : o.k === 'fire' ? 10 : 11) * dt * Math.max(.6, G.D.dmg), true);
    if (o.k === 'fire' && G.tick % 6 === 0) for (const z of G.zs) if (!z.dead && Math.hypot(z.x - o.x, z.y - o.y) < o.r + z.r) z.burn = 4;
  }
  G.pools = G.pools.filter(o => o.t > 0);
  for (const o of G.objs) {
    if (o.gone) continue;
    if (o.k === 'barrel' && o.hp <= 0) { o.gone = true; G.ov++; boom(G, o.x, o.y, 3.6, 420, 35); G.pools.push({ k: 'fire', x: o.x, y: o.y, r: 1.8, t: 6 }); }
    if (o.k === 'alarm') { if (o.ring > 0) o.ring -= dt; if (!o.off) for (const p of G.ps) if (p.st === ALIVE && Math.hypot(p.x - o.x, p.y - o.y) < o.r + .2) setOff(G, o); }
    if (o.k === 'beacon') { o.t -= dt; G.lure = o; if (o.t <= 0) { o.gone = true; G.lure = null; G.ov++; boom(G, o.x, o.y, 4.2, 600, 30, o.from); } }
  }
  if (G.objs.length > 60 && G.tick % 300 === 0) G.objs = G.objs.filter(o => !o.gone);
}

// ---- the survivors ----
export const blankInput = () => ({ mx: 0, my: 0, a: 0, f: false, u: false, h: false, sw: 0, th: 0, sh: 0, rl: 0 });
// Move a survivor the way their stick points. The joining phones run this too, to move their own survivor
// before the host's word comes back.
export function walk(G, p, mx, my, dt) {
  const m = G.map, len = Math.hypot(mx, my); if (len > 1) { mx /= len; my /= len; }
  let sp = p.hp < 40 ? 3.5 : 4.2;
  if (p.carry >= 0 && !p.freeHands) sp *= .86; if (p.boost > 0) sp *= 1.25; if (p.slow > 0) sp *= .6; if (p.mob >= 3) sp *= .62; if (p.healT > 0) sp *= .3;
  if (tileAt(m, p.x, p.y) === WATER) sp *= .62; if (p.inFront && G.front?.k === 'flood') sp *= .7;
  slide(m, p, (mx * sp + p.kx) * dt, (my * sp + p.ky) * dt, .35);
  p.kx *= .82; p.ky *= .82;
}
function playerStep(G, p, inp, dt) {
  const m = G.map;
  if (p.st === DEAD) {
    p.dead -= dt;
    if (p.dead <= 0 && G.st && !G.st.horde) { const up = G.ps.filter(q => q.st === ALIVE).sort((a, b) => progress(G, b) - progress(G, a))[0]; if (up) { const s = nearFree(G, up.x, up.y, 1.5); Object.assign(p, { st: ALIVE, hp: 50, x: s[0], y: s[1], downs: 0, w: ['smg', p.w[1]], cur: 0, pin: 0, cold: 0 }); p.am[0] = { c: 50, r: 150 }; G.fx.push(['back', p.i]); } else p.dead = 5; }
    return;
  }
  for (const k of ['cd', 'slow', 'boost', 'goo', 'shove']) if (p[k] > 0) p[k] -= dt;
  if (isFinite(inp.a)) p.a = inp.a;
  const pressed = k => { const now = inp[k] | 0, was = p.seen[k]; p.seen[k] = now; return was !== undefined && now !== was; };
  const swap = pressed('sw'), thr = pressed('th'), shv = pressed('sh'), rel = pressed('rl'), useNow = !!inp.u && !p.useWas; p.useWas = !!inp.u;
  p.hint = ''; p.mob = 0;
  for (const z of G.zs) if (z.st !== IDLE && !z.dead && Math.abs(z.x - p.x) < 1.1 && Math.abs(z.y - p.y) < 1.1) p.mob++;
  if (p.st === DOWN) { p.hp -= (p.rev > 0 ? 0 : 5) * dt; p.rev = Math.max(0, p.rev - dt * .5); if (p.hp <= 0) hurt(G, p, 1); else shoot(G, p, inp, dt, false); return; }
  if (p.pin) { const z = G.zi.get(p.pin); if (!z) p.pin = 0; else { p.struggle = (p.struggle || 0) + dt; return; } }
  p.struggle = 0;
  // healing: a first aid kit takes three seconds standing still; the rest work at once
  if (inp.h && p.heal === 'medkit' && p.hp < 100) { p.healT += dt; if (p.healT >= 3) { p.hp = Math.min(100, p.hp + Math.max(40, (100 - p.hp) * .8)); p.downs = 0; p.heal = null; p.healT = 0; G.fx.push(['heal', p.i]); } }
  else { p.healT = 0; if (inp.h && !p.healWas && p.heal && p.heal !== 'medkit') { if (p.heal === 'pills') p.hp = Math.min(100, p.hp + 35); else { p.hp = Math.min(100, p.hp + 20); p.boost = 15; } p.heal = null; G.fx.push(['heal', p.i]); } }
  p.healWas = !!inp.h;
  // moving
  if (p.mg >= 0) { p.moved = Math.hypot(inp.mx, inp.my) > .7 ? p.moved + dt : 0; if (p.moved > .25 || useNow) unmount(G, p); }
  else walk(G, p, inp.mx, inp.my, dt);
  const cx = p.x | 0, cy = p.y | 0;
  for (const [dx, dy] of N8) { const i = (cy + dy) * m.w + cx + dx; if (m.t[i] === DOOR && Math.hypot(cx + dx + .5 - p.x, cy + dy + .5 - p.y) < 1.1) { setTile(G, i, FLOOR); G.fx.push(['door', cx + dx + .5, cy + dy + .5]); } }
  if (swap) { if (p.carry >= 0) drop(G, p); else if (p.w[0]) { p.cur = 1 - p.cur; p.rl = 0; } }
  // what Use would do here, in order: lift a friend, work the job, take the gun on the floor, man the mounted gun
  let used = false;
  const pal = G.ps.find(q => q.st === DOWN && q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 1.8);
  if (pal) { p.hint = 'Help ' + pal.name + ' up'; if (inp.u) { used = true; pal.rev += dt * 1.5; if (pal.rev >= 3) { pal.st = ALIVE; pal.hp = 30; pal.rev = 0; G.fx.push(['up', pal.i]); } } }
  if (!used && G.st?.t === 'use') for (const id of G.st.ids) { const o = G.objs.find(o => o.id === id); if (o.prog < 1 && Math.hypot(o.x - p.x, o.y - p.y) < 1.9) { p.hint = 'Work the ' + (o.what || 'switch'); if (inp.u) { used = true; o.prog = Math.min(1, o.prog + dt / o.need); o.busy = G.tick; if (o.prog >= 1) { G.ov++; G.fx.push(['click', o.x, o.y]); } } break; } }
  if (!used && !p.hint) { const it = G.items.find(i => i.k === 'w' && i.held < 0 && Math.hypot(i.x - p.x, i.y - p.y) < 1.4 && i.v !== p.w[WEAPONS[i.v].side ? 1 : 0]); if (it) { p.hint = 'Take the ' + WEAPONS[it.v].n.toLowerCase(); if (useNow) { take(G, p, it); used = true; } } }
  if (!used && !p.hint && p.mg < 0) { const o = G.objs.find(o => o.k === 'mg' && o.by < 0 && Math.hypot(o.x - p.x, o.y - p.y) < 1.5); if (o) { p.hint = 'Man the gun'; if (useNow) { drop(G, p); p.mg = o.id; o.by = p.i; p.x = o.x; p.y = o.y; p.moved = 0; G.ov++; } } }
  // things picked up by walking over them
  for (const it of G.items) {
    if (it.held >= 0 || Math.abs(it.x - p.x) > 1 || Math.abs(it.y - p.y) > 1) continue;
    if (it.k === 'heal' && !p.heal) { p.heal = it.v; gone(G, it); G.fx.push(['pick', p.i]); }
    else if (it.k === 'thr' && !p.thr) { p.thr = it.v; gone(G, it); G.fx.push(['pick', p.i]); }
    else if (it.k === 'w' && !p.w[0] && !WEAPONS[it.v].side) take(G, p, it);
    else if (it.k === 'obj' && p.carry < 0 && p.mg < 0 && G.st?.t === 'collect' && it.v === G.st.item) { p.carry = it.id; it.held = p.i; p.freeHands = it.v === 'survivor' || it.v === 'keycard'; G.iv++; G.fx.push(['pick', p.i]); }
    else continue;
    break;
  }
  if (p.carry >= 0) { const it = G.items.find(i => i.id === p.carry), s = G.st; if (!it) p.carry = -1; else { it.x = p.x; it.y = p.y; if (s?.t === 'collect' && Math.hypot(s.dst[0] - p.x, s.dst[1] - p.y) < 2) { s.got++; p.carry = -1; p.freeHands = false; gone(G, it); G.fx.push(['click', s.dst[0], s.dst[1]]); } } }
  const a0 = p.am[0];
  if (p.w[0] && a0.r < WEAPONS[p.w[0]].res && G.tick % 10 === 0 && G.objs.some(o => o.k === 'ammo' && Math.hypot(o.x - p.x, o.y - p.y) < 1.5)) { a0.r = WEAPONS[p.w[0]].res; G.fx.push(['ammo', p.i]); }
  if (shv && p.shove <= 0 && p.healT === 0) shove(G, p);
  if (thr && p.thr && p.healT === 0) { const d = Math.max(1, Math.min(8.5, ray(m, p.x, p.y, p.a, 8.5) - .6)); G.pj.push({ k: p.thr, x: p.x, y: p.y, sx: p.x, sy: p.y, tx: p.x + Math.cos(p.a) * d, ty: p.y + Math.sin(p.a) * d, t: 0, T: .55, from: p.i, lob: true }); p.thr = null; G.fx.push(['throw', p.i]); }
  shoot(G, p, inp, dt, rel);
}
function gone(G, it) { G.items.splice(G.items.indexOf(it), 1); G.iv++; }
function take(G, p, it) {
  const W = WEAPONS[it.v], s = W.side ? 1 : 0;
  if (p.w[s] && !W.side) addItem(G, 'w', p.w[s], p.x, p.y, { ...p.am[s] });
  p.w[s] = it.v; p.am[s] = it.am || { c: W.clip, r: W.res }; p.cur = s; p.rl = 0; gone(G, it); G.fx.push(['pick', p.i]);
}
function shove(G, p) {
  p.shove = .55; G.fx.push(['shove', p.i]);
  for (const z of G.zs) {
    const d = Math.hypot(z.x - p.x, z.y - p.y);
    if (z.dead || d > 1.9 + z.r || Math.abs(angDiff(Math.atan2(z.y - p.y, z.x - p.x), p.a)) > .95) continue;
    if (z.pin >= 0 && z.k !== 'bull') { const q = G.ps[z.pin]; if (q) q.pin = 0; z.pin = -1; z.st = STUN; z.t = 1.6; z.cd = 4; }
    if (z.K.boss || z.K.still) continue;
    const heavy = z.k === 'bull' || z.k === 'shell';
    if (z.st === IDLE) z.st = CHASE; if (z.pin < 0) { z.st = STUN; z.t = heavy ? .3 : .75; }
    if (!heavy) { z.kx = Math.cos(p.a) * 9; z.ky = Math.sin(p.a) * 9; }
    hit(G, z, 12, p.i, p.x, p.y, 'shove');
  }
  for (const q of G.ps) if (q !== p && q.pin && Math.hypot(q.x - p.x, q.y - p.y) < 1.9) { const z = G.zi.get(q.pin); if (z && z.k === 'weaver') { q.pin = 0; z.pin = -1; z.cd = 6; z.st = CHASE; } }
}
function shoot(G, p, inp, dt, rel) {
  const s = slotOf(p), key = weaponOf(p), W = WEAPONS[key], am = p.mg >= 0 ? { c: Infinity, r: 0 } : p.am[s];
  if (p.rl > 0) { p.rl -= dt; if (p.rl <= 0) { const n = Math.min(W.clip - am.c, am.r); am.c += n; am.r -= n; } return; }
  if ((rel || am.c <= 0) && am.c < W.clip && am.r > 0 && W.rl) { p.rl = W.rl * (p.st === DOWN ? 1.5 : 1); G.fx.push(['reload', p.i]); return; }
  if (am.c <= 0 && s === 0 && inp.f) { p.cur = 1; return; } // dry: the sidearm comes out
  if (!inp.f || p.cd > 0 || am.c <= 0 || p.healT > 0) return;
  p.cd = 1 / W.rof * (p.st === DOWN ? 1.8 : 1); am.c--;
  if (W.loud !== 0) { p.loud = G.t; if (G.mods.quiet) G.noise += .06 * (W.loud || 1); }
  const m = G.map, ox = p.x + Math.cos(p.a) * .5, oy = p.y + Math.sin(p.a) * .5;
  if (W.how === 'shell') { G.pj.push({ k: 'shell', x: ox, y: oy, vx: Math.cos(p.a) * 20, vy: Math.sin(p.a) * 20, t: 0, T: 1.1, from: p.i, dmg: W.dmg }); G.fx.push(['thump', p.i]); return; }
  if (W.how === 'flame' || W.how === 'saw') {
    for (const z of G.zs) { const d = Math.hypot(z.x - p.x, z.y - p.y); if (!z.dead && d < W.rng + z.r && Math.abs(angDiff(Math.atan2(z.y - p.y, z.x - p.x), p.a)) < (W.how === 'saw' ? .8 : .36) && los(m, p.x, p.y, z.x, z.y)) { hit(G, z, W.dmg, p.i, p.x, p.y, W.how === 'saw' ? 'saw' : 'fire'); if (W.how === 'flame') z.burn = 4; } }
    if (G.tick % 3 === 0) G.fx.push([W.how === 'saw' ? 'saw' : 'flame', p.i]); return;
  }
  if (W.how === 'arc') { // jumps from one to the next
    let from = p, left = 5; const done = new Set(), pts = [ox, oy];
    while (left-- > 0) { let best = null, bd = left === 4 ? W.rng : 4.2; for (const z of G.zs) { const d = Math.hypot(z.x - from.x, z.y - from.y); if (!z.dead && !done.has(z) && d < bd && (from !== p || Math.abs(angDiff(Math.atan2(z.y - p.y, z.x - p.x), p.a)) < .5) && los(m, from.x, from.y, z.x, z.y)) { bd = d; best = z; } } if (!best) break; done.add(best); pts.push(best.x, best.y); hit(G, best, W.dmg, p.i, p.x, p.y, 'boom'); if (!best.dead && !best.K.boss) { best.st = STUN; best.t = .5; } from = best; }
    if (pts.length === 2) pts.push(ox + Math.cos(p.a) * 3, oy + Math.sin(p.a) * 3);
    G.fx.push(['arc', p.i, ...pts.map(v => Math.round(v * 10) / 10)]); return;
  }
  for (let k = 0; k < (W.pel || 1); k++) {
    const a = p.a + (G.rnd() - .5) * 2 * W.spr * (p.st === DOWN ? 2 : 1), dx = Math.cos(a), dy = Math.sin(a), max = ray(m, p.x, p.y, a, W.rng), hits = [];
    for (const z of G.zs) { if (z.dead) continue; const rx = z.x - p.x, ry = z.y - p.y, al = rx * dx + ry * dy; if (al < 0 || al > max + z.r) continue; if (Math.abs(rx * dy - ry * dx) < z.r + .14) hits.push([al, z]); }
    for (const o of G.objs) { if (o.k !== 'barrel' || o.gone) continue; const rx = o.x - p.x, ry = o.y - p.y, al = rx * dx + ry * dy; if (al > 0 && al < max && Math.abs(rx * dy - ry * dx) < .4) hits.push([al, o]); }
    hits.sort((a, b) => a[0] - b[0]); let left = (W.pierce || 0) + 1, end = max;
    for (const [d, t] of hits) { if (t.K) hit(G, t, W.dmg, p.i, p.x, p.y); else t.hp -= W.dmg; if (--left <= 0) { end = d; break; } }
    G.fx.push(['s', Math.round(ox * 10) / 10, Math.round(oy * 10) / 10, Math.round((p.x + dx * end) * 10) / 10, Math.round((p.y + dy * end) * 10) / 10, p.i, WEAPON_LIST.indexOf(key)]);
  }
}

// ---- the infected ----
function go(G, z, tx, ty, sp, dt) {
  const dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy) || 1; z.a = Math.atan2(dy, dx);
  if (tileAt(G.map, z.x, z.y) === WATER) sp *= .7; if (z.slowT > 0) sp *= .55;
  return slide(G.map, z, (dx / d * sp + z.px * 3) * dt, (dy / d * sp + z.py * 3) * dt, Math.min(z.r, .45));
}
// One step along the field: towards the survivors, or (away) the other way.
function steer(G, z, sp, dt, away) {
  const m = G.map, w = m.w, cx = z.x | 0, cy = z.y | 0, c = cy * w + cx, ff = G.ff; let best = -1, bd = away ? ff[c] : ff[c] < 0 ? 1e9 : ff[c];
  for (const [dx, dy] of N8) { const n = c + dy * w + dx, d = ff[n]; if (d < 0 || (dx && dy && (ff[c + dx] < 0 || ff[c + dy * w] < 0 || m.t[c + dx] === DOOR || m.t[c + dy * w] === DOOR || m.t[n] === DOOR))) continue; if (away ? d > bd : d < bd) { bd = d; best = n; } }
  if (best < 0) return false;
  if (m.t[best] === DOOR) { const left = (G.doors.get(best) ?? 2.5) - dt * (z.K.boss ? 12 : z.k === 'bull' ? 4 : 1); G.doors.set(best, left); z.a = Math.atan2(((best / w) | 0) - cy, best % w - cx); if (left <= 0) { setTile(G, best, FLOOR); G.fx.push(['smash', best % w + .5, ((best / w) | 0) + .5]); } if (G.tick % 20 === z.sub % 20) G.fx.push(['bang', best % w + .5, ((best / w) | 0) + .5]); return true; }
  go(G, z, best % w + .5, ((best / w) | 0) + .5, sp, dt); return true;
}
function nearest(G, z) { let best = null, bd = 1e9; for (const p of G.ps) { if (p.st === DEAD) continue; const d = Math.hypot(p.x - z.x, p.y - z.y); if (d < bd) { bd = d; best = p; } } return best; }
function zombieStep(G, z, dt) {
  const m = G.map, K = z.K;
  if (z.burn > 0) { z.burn -= dt; hit(G, z, 26 * dt, -1, null, null, 'fire'); if (z.dead) return; }
  if (z.cd > 0) z.cd -= dt; if (z.slowT > 0) z.slowT -= dt;
  if (z.kx || z.ky) { slide(m, z, z.kx * dt, z.ky * dt, Math.min(z.r, .45)); z.kx *= .8; z.ky *= .8; if (Math.abs(z.kx) + Math.abs(z.ky) < .3) z.kx = z.ky = 0; }
  if (z.st === STUN) { z.t -= dt; if (z.t <= 0) z.st = CHASE; return; }
  if (z.st === IDLE) { // asleep on its feet until someone comes close, or shoots nearby
    if ((G.tick + z.sub) % 8) return;
    const p = nearest(G, z); if (!p) return; const d = Math.hypot(p.x - z.x, p.y - z.y), q = G.mods.quiet;
    if (K.still) { if (z.k === 'nest' && d < 15 && z.cd <= 0 && z.n < 8) { z.cd = 2.4; const s = nearFree(G, z.x, z.y, 1.6), c = spawn(G, 'crawler', s[0], s[1]); c.mom = z.id; z.n++; } return; }
    if (d < (q ? 2.2 : 3.5) || (d < (q ? 4 : G.mods.fog ? 7 : 10) && los(m, z.x, z.y, p.x, p.y)) || (!q && G.t - p.loud < .6 && d < 13)) wake(G, z, !q);
    return;
  }
  if ((G.tick + z.sub) % 10 === 0 || z.tg < 0 || G.ps[z.tg]?.st === DEAD) z.tg = nearest(G, z)?.i ?? -1;
  let p = G.ps[z.tg]; if (!p) return;
  if (z.k === 'shade' && (G.tick + z.sub) % 30 === 0) { // goes for whoever has wandered off
    let far = null, fd = -1; for (const q of G.ps) { if (q.st !== ALIVE) continue; const dd = Math.min(...G.ps.filter(o => o !== q && o.st !== DEAD).map(o => Math.hypot(o.x - q.x, o.y - q.y)), 30); if (dd > fd) { fd = dd; far = q; } } if (far) z.tg = far.i;
  }
  p = G.ps[z.tg]; if (!p || p.st === DEAD) return;
  const dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy), see = d < 16 && los(m, z.x, z.y, p.x, p.y);
  const chase = (sp = z.sp) => { if (see && d < 7) go(G, z, p.x, p.y, sp, dt); else if (!steer(G, z, sp, dt)) go(G, z, p.x, p.y, sp * .5, dt); };
  const strike = () => { if (z.wind > 0) { z.wind -= dt; if (z.wind <= 0 && d < K.reach + z.r + .5) { hurt(G, p, K.dmg * G.D.dmg); if (K.boss) { p.kx = dx / d * 16; p.ky = dy / d * 16; } } return true; } if (d < K.reach + z.r && z.cd <= 0) { z.cd = K.rate; z.wind = .22; z.a = Math.atan2(dy, dx); return true; } return false; };
  const core = G.st?.core;
  if (core && !core.gone && !K.boss && Math.hypot(core.x - z.x, core.y - z.y) < 1.9 && d > 2.5) { if (z.cd <= 0) { z.cd = K.rate; core.hp -= Math.max(4, K.dmg) * G.D.dmg; G.fx.push(['bang', core.x, core.y]); } return; }
  const L = G.lure;
  if (L && !K.sp && !K.boss && Math.hypot(L.x - z.x, L.y - z.y) < 14) { if (Math.hypot(L.x - z.x, L.y - z.y) > 1) go(G, z, L.x, L.y, z.sp, dt); return; }
  switch (z.k) {
    case 'lunger':
      if (z.pin >= 0) { const q = G.ps[z.pin]; if (!q || q.pin !== z.id || q.st === DEAD) { z.pin = -1; z.st = CHASE; z.cd = 3; } else { z.x = q.x; z.y = q.y; hurt(G, q, 9 * G.D.dmg * dt, true); if (q.struggle > (G.ps.length > 1 ? 9 : 3.5)) { q.pin = 0; z.pin = -1; z.st = STUN; z.t = 1.5; z.cd = 5; } } return; }
      if (z.st === WIND) { z.t -= dt; if (z.t <= 0) { z.st = ACT; z.t = .75; z.vx = Math.cos(z.a) * 14; z.vy = Math.sin(z.a) * 14; } return; }
      if (z.st === ACT) { z.t -= dt; const ok = slide(m, z, z.vx * dt, z.vy * dt, z.r); for (const q of G.ps) if (q.st === ALIVE && !q.pin && Math.hypot(q.x - z.x, q.y - z.y) < .9) { q.pin = z.id; z.pin = q.i; drop(G, q); unmount(G, q); q.struggle = 0; G.fx.push(['pin', q.i]); z.st = CHASE; return; } if (z.t <= 0 || !ok) { z.st = CHASE; z.cd = 3; } return; }
      if (see && d > 2.5 && d < 8 && z.cd <= 0 && p.st === ALIVE && !p.pin) { z.st = WIND; z.t = .5; z.a = Math.atan2(dy, dx); G.fx.push(['tell', z.x, z.y, 0]); return; }
      if (!strike()) chase(); return;
    case 'weaver':
      if (z.pin >= 0) { const q = G.ps[z.pin]; if (!q || q.pin !== z.id || q.st === DEAD || !los(m, z.x, z.y, q.x, q.y)) { if (q && q.pin === z.id) q.pin = 0; z.pin = -1; z.cd = 7; } else { hurt(G, q, 6 * G.D.dmg * dt, true); const dd = Math.hypot(q.x - z.x, q.y - z.y); if (dd > 1.4) slide(m, q, (z.x - q.x) / dd * 1.8 * dt, (z.y - q.y) / dd * 1.8 * dt, .35); if (q.struggle > (G.ps.length > 1 ? 10 : 4)) { q.pin = 0; z.pin = -1; z.cd = 7; } } return; }
      if (z.st === WIND) { z.t -= dt; if (z.t <= 0) { z.st = CHASE; z.cd = 6; G.pj.push({ k: 'strand', x: z.x, y: z.y, vx: Math.cos(z.a) * 17, vy: Math.sin(z.a) * 17, t: 0, T: .8, z: z.id }); } return; }
      if (see && d < 11 && z.cd <= 0 && p.st === ALIVE && !p.pin) { z.st = WIND; z.t = .7; z.a = Math.atan2(dy, dx); G.fx.push(['tell', z.x, z.y, 1]); return; }
      if (see && d < 5.5) { if (!steer(G, z, z.sp, dt, true)) strike(); } else if (!see || d > 9) chase(); return;
    case 'howler':
      if (z.st === WIND) { z.t -= dt; if (z.t <= 0) { z.st = FLEE; z.t = 6; z.cd = 24; horde(G, .8); } return; }
      if (z.st === FLEE) { z.t -= dt; if (z.t <= 0) z.st = CHASE; steer(G, z, z.sp, dt, true); return; }
      if (see && d < 12 && z.cd <= 0) { z.st = WIND; z.t = 2.3; G.fx.push(['tell', z.x, z.y, 2]); return; }
      if (d < 6 && see) { if (!strike()) steer(G, z, z.sp, dt, true); } else chase(); return;
    case 'burster':
      if (d < 1.4) { hit(G, z, 9999, -1); return; } chase(); return;
    case 'retcher': case 'mother':
      if (z.st === WIND) { z.t -= dt; if (z.t <= 0) { z.st = CHASE; z.cd = z.k === 'mother' ? 2.6 : 5; const q = z.k === 'mother' ? G.ps.filter(q => q.st !== DEAD)[(G.rnd() * G.ps.filter(q => q.st !== DEAD).length) | 0] || p : p; G.pj.push({ k: 'acid', x: z.x, y: z.y, sx: z.x, sy: z.y, tx: q.x, ty: q.y, t: 0, T: .9, lob: true }); } return; }
      if (z.k === 'mother' && (G.tick + z.sub) % 40 === 0 && G.zs.reduce((n, o) => n + (o.mom === z.id ? 1 : 0), 0) < 14) for (let k = 0; k < 2; k++) { const s = nearFree(G, z.x, z.y, 2); spawn(G, 'crawler', s[0], s[1]).mom = z.id; }
      if ((see || z.k === 'mother') && d < 12 && z.cd <= 0) { z.st = WIND; z.t = .6; G.fx.push(['tell', z.x, z.y, 3]); return; }
      if (z.k === 'mother') { if (!strike()) chase(); } else if (see && d < 5) { if (!steer(G, z, z.sp, dt, true)) strike(); } else if (!see || d > 9) chase(); return;
    case 'bull':
      if (z.pin >= 0) { const q = G.ps[z.pin]; if (!q || q.pin !== z.id || q.st === DEAD) { z.pin = -1; z.cd = 5; } else if (z.st === ACT) { q.x = z.x + Math.cos(z.a) * .8; q.y = z.y + Math.sin(z.a) * .8; if (blockedAt(m, q.x, q.y, .35)) { q.x = z.x; q.y = z.y; } } else { hurt(G, q, 11 * G.D.dmg * dt, true); if (z.got > 170 || q.struggle > (G.ps.length > 1 ? 10 : 4)) { q.pin = 0; z.pin = -1; z.st = STUN; z.t = 1.2; z.cd = 6; } return; } }
      if (z.st === WIND) { z.t -= dt; if (z.t <= 0) { z.st = ACT; z.t = 1.4; } return; }
      if (z.st === ACT) { z.t -= dt; const ok = slide(m, z, Math.cos(z.a) * 12 * dt, Math.sin(z.a) * 12 * dt, z.r) && !blockedAt(m, z.x + Math.cos(z.a) * .7, z.y + Math.sin(z.a) * .7, .3); for (const q of G.ps) if (q.st === ALIVE && !q.pin && Math.hypot(q.x - z.x, q.y - z.y) < 1.1) { if (z.pin < 0) { q.pin = z.id; z.pin = q.i; z.got = 0; q.struggle = 0; drop(G, q); unmount(G, q); G.fx.push(['pin', q.i]); } else if (q.i !== z.pin) { hurt(G, q, 10 * G.D.dmg); q.kx = -Math.sin(z.a) * 10; q.ky = Math.cos(z.a) * 10; } } if (z.t <= 0 || !ok) { z.st = z.pin >= 0 ? CHASE : STUN; z.t = .8; z.cd = 6; if (!ok) G.fx.push(['smash', z.x, z.y]); } return; }
      if (see && d > 4 && d < 14 && z.cd <= 0 && p.st === ALIVE && z.pin < 0) { z.st = WIND; z.t = .8; z.a = Math.atan2(dy, dx); G.fx.push(['tell', z.x, z.y, 4]); return; }
      if (z.pin < 0 && !strike()) chase(); return;
    case 'shade':
      if (z.st === FLEE) { z.t -= dt; if (z.t <= 0) z.st = CHASE; steer(G, z, z.sp, dt, true); return; }
      if (z.wind > 0 && z.wind - dt <= 0) { strike(); z.st = FLEE; z.t = 2.2; return; }
      if (!strike()) chase(); return;
    case 'brute':
      if (z.st === WIND) { z.t -= dt; if (z.t <= 0) { z.st = CHASE; z.cd = 4; G.pj.push({ k: 'rock', x: z.x, y: z.y, vx: Math.cos(z.a) * 14, vy: Math.sin(z.a) * 14, t: 0, T: 1.6 }); } return; }
      if (see && d > 7 && d < 18 && z.cd <= 0 && G.rnd() < .03) { z.st = WIND; z.t = .9; z.a = Math.atan2(dy, dx); G.fx.push(['tell', z.x, z.y, 5]); return; }
      if (!strike()) chase(z.burn > 0 ? z.sp * .8 : z.sp); return;
    default:
      if (z.k === 'crawler' && z.mom && !G.zi.has(z.mom)) { hit(G, z, 999, -1); return; }
      if (!strike()) chase();
  }
}
function projectiles(G, dt) {
  const m = G.map;
  for (const b of G.pj) {
    b.t += dt;
    if (b.lob) { const f = Math.min(1, b.t / b.T); b.x = b.sx + (b.tx - b.sx) * f; b.y = b.sy + (b.ty - b.sy) * f; if (f < 1) continue; b.dead = true;
      if (b.k === 'acid') { G.pools.push({ k: 'acid', x: b.x, y: b.y, r: 1.9, t: 7 }); G.fx.push(['splat', b.x, b.y]); }
      else if (b.k === 'fire') { G.pools.push({ k: 'fire', x: b.x, y: b.y, r: 2.7, t: 9 }); G.fx.push(['whoosh', b.x, b.y]); }
      else if (b.k === 'beacon') addObj(G, { k: 'beacon', x: b.x, y: b.y, t: 5.5, from: b.from });
      else if (b.k === 'flash') { G.fx.push(['flash', b.x, b.y]); for (const z of G.zs) if (!z.dead && Math.hypot(z.x - b.x, z.y - b.y) < 6.5) { if (z.pin >= 0) { const q = G.ps[z.pin]; if (q) q.pin = 0; z.pin = -1; } if (!z.K.still) { z.st = STUN; z.t = z.K.boss ? 1.5 : 3.5; } } }
      continue; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const wall = opaque(tileAt(m, b.x, b.y));
    if (b.k === 'shell') { const z = G.zs.find(z => !z.dead && Math.hypot(z.x - b.x, z.y - b.y) < z.r + .2); if (wall || z || b.t > b.T) { b.dead = true; boom(G, b.x - b.vx * dt, b.y - b.vy * dt, 3.6, b.dmg, 30, b.from); } }
    else { const p = G.ps.find(p => p.st === ALIVE && !p.pin && Math.hypot(p.x - b.x, p.y - b.y) < (b.k === 'rock' ? .9 : .55));
      if (p && b.k === 'rock') { hurt(G, p, 22 * G.D.dmg); p.kx = b.vx * .8; p.ky = b.vy * .8; G.fx.push(['smash', b.x, b.y]); b.dead = true; }
      else if (p && b.k === 'strand') { const z = G.zi.get(b.z); if (z) { p.pin = z.id; z.pin = p.i; p.struggle = 0; drop(G, p); unmount(G, p); G.fx.push(['pin', p.i]); } b.dead = true; }
      else if (wall || b.t > b.T) { b.dead = true; if (b.k === 'rock') G.fx.push(['smash', b.x, b.y]); } }
  }
  G.pj = G.pj.filter(b => !b.dead);
}

// ---- one tick ----
// inputs[i] is what survivor i's player (or bot) is doing; missing ones stand still.
export function step(G, inputs) {
  if (G.over) return;
  const dt = DT, m = G.map; G.t += dt; G.tick++;
  if (G.tick % 6 === 1) field(G);
  for (const p of G.ps) playerStep(G, p, inputs[p.i] || blankInput(), dt);
  for (const p of G.ps) for (const q of G.ps) if (p.i < q.i && p.st === ALIVE && q.st === ALIVE) { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy); if (d < .7) { const k = (.7 - d) * .25, ux = d > .01 ? dx / d : Math.cos(p.i * 2.4), uy = d > .01 ? dy / d : Math.sin(p.i * 2.4); slide(m, p, -ux * k, -uy * k, .35); slide(m, q, ux * k, uy * k, .35); } } // survivors do not stand inside each other
  // who is standing on whom: a coarse grid of the infected, so each only looks at its neighbours
  G.head.fill(-1); if (G.next.length < G.zs.length) G.next = new Int32Array(G.zs.length * 2);
  for (let i = 0; i < G.zs.length; i++) { const z = G.zs[i], c = (z.y >> 1) * G.gw + (z.x >> 1); G.next[i] = G.head[c]; G.head[c] = i; z.px = z.py = 0; }
  for (let i = 0; i < G.zs.length; i++) {
    const z = G.zs[i]; if (z.st === IDLE || z.K.still) continue;
    const gx = z.x >> 1, gy = z.y >> 1;
    for (let j = gy - 1; j <= gy + 1; j++) for (let k = gx - 1; k <= gx + 1; k++) { if (k < 0 || j < 0 || k >= G.gw || j >= G.gh) continue; for (let o = G.head[j * G.gw + k]; o >= 0; o = G.next[o]) { if (o === i) continue; const q = G.zs[o], dx = z.x - q.x, dy = z.y - q.y, d = Math.hypot(dx, dy), want = z.r + q.r; if (d < want && d > .001) { z.px += dx / d * (want - d); z.py += dy / d * (want - d); } } }
  }
  for (let i = 0, n = G.zs.length; i < n; i++) if (!G.zs[i].dead) zombieStep(G, G.zs[i], dt);
  projectiles(G, dt); world(G, dt);
  if (G.tick % 15 === 0) direct(G, .5);
  stageTick(G, dt);
  if (G.zs.some(z => z.dead)) G.zs = G.zs.filter(z => !z.dead);
  if (!G.over) { if (G.ps.some(p => p.st === ALIVE)) G.gone = 0; else { G.gone = (G.gone || 0) + dt; if (G.gone > 1.5) lose(G, 'Everyone is down.'); } }
  for (const p of G.ps) if (!isFinite(p.x) || !isFinite(p.y)) throw new Error('a survivor left the map');
  void m;
}
// What each survivor takes into the next chapter.
export const carryOut = G => G.ps.map(p => ({ hp: p.st === ALIVE ? Math.max(30, Math.round(p.hp)) : 50, w: p.w.slice(), am: p.am.map(a => ({ ...a })), thr: p.thr, heal: p.heal }));
