// Overrun: what the host tells the other phones, and how they turn it back into something to draw.
// The host runs the whole fight. About ten times a second it sends each phone a picture of it: every survivor,
// the infected near that phone's survivor, and anything that changed. The phone keeps a copy shaped like the
// host's game (the same fields draw.js reads), and slides things towards where the host last said they were.
import { build, GATE } from './gen.js';
import { mapById } from './maps.js';
import { KINDS, KIND_LIST, WEAPON_LIST, weaponOf, slotOf, goals, DEAD } from './sim.js';

const PJ = ['shell', 'strand', 'rock', 'acid', 'fire', 'beacon', 'flash'], POOL = ['acid', 'fire', 'gas'], OBJ = ['ammo', 'barrel', 'alarm', 'heat', 'use', 'depot', 'cart', 'core', 'mg', 'beacon'];
const r1 = v => Math.round(v * 10), inf = v => v === Infinity ? -1 : v;

// The picture for survivor `i`. `seen` remembers what that phone already has, so lists that rarely change
// (things on the floor, doors that have opened) only go when they change.
export function pack(G, i, seen, fx) {
  const me = G.ps[i] && G.ps[i].st !== DEAD ? G.ps[i] : G.ps.find(p => p.st !== DEAD) || G.ps[0], s = G.st;
  const m = { k: 's', t: Math.round(G.t * 100) / 100, si: G.si, hud: [G.hud.say || '', G.hud.num || '', G.hud.lim || 0], dark: G.dark, noise: Math.round(G.noise * 100), over: G.over, why: G.why, fx };
  if (G.front) m.fr = [G.front.k, Math.round(G.front.pos * 10) / 10];
  if (G.train) m.tr = [G.train.on ? 1 : 0, r1(G.train.x), G.train.dir, G.train.warn ? 1 : 0];
  if (G.shells.length) m.sh = G.shells.flatMap(o => [r1(o.x), r1(o.y), r1(o.t)]);
  m.ps = G.ps.map(p => { const sl = slotOf(p), am = p.mg >= 0 ? { c: -1, r: 0 } : p.am[sl], it = p.carry >= 0 ? G.items.find(x => x.id === p.carry) : null;
    return [Math.round(p.x * 20), Math.round(p.y * 20), Math.round(p.a * 100), Math.ceil(p.hp), p.st, WEAPON_LIST.indexOf(weaponOf(p)), inf(am.c), inf(am.r), p.thr || '', p.heal || '', it ? it.v : '', p.pin ? 1 : 0,
      (p.mg >= 0 ? 1 : 0) | (p.rl > 0 ? 2 : 0) | (p.healT > 0 ? 4 : 0) | (p.goo > 0 ? 8 : 0) | (p.boost > 0 ? 16 : 0) | (p.inFront ? 32 : 0) | (p.slow > 0 ? 64 : 0) | (p.mob >= 3 ? 128 : 0) | (p.freeHands ? 256 : 0) | (p.bot ? 512 : 0),
      Math.round(p.st === 1 ? p.rev * 33 : p.healT * 33), Math.round(p.cold * 100), p.downs, p.kills, Math.ceil(p.dead), p.i === i ? p.hint : '', p.w[0] ? WEAPON_LIST.indexOf(p.w[0]) : -1, p.name]; });
  const zs = m.zs = [];
  for (const z of G.zs) if (Math.abs(z.x - me.x) < 26 && Math.abs(z.y - me.y) < 22) zs.push(z.id, KIND_LIST.indexOf(z.k), r1(z.x), r1(z.y), r1(z.a), z.st | (z.burn > 0 ? 8 : 0) | (z.pin >= 0 ? 16 : 0) | (z.wind > 0 ? 32 : 0), z.pin >= 0 ? z.pin : Math.round(z.hp / z.max * 100));
  if (G.pj.length) m.pj = G.pj.flatMap(b => [PJ.indexOf(b.k), r1(b.x), r1(b.y), b.lob ? Math.round(Math.min(1, b.t / b.T) * 100) : -1]);
  if (G.pools.length) m.po = G.pools.flatMap(o => [POOL.indexOf(o.k), r1(o.x), r1(o.y), r1(o.r), o.k === 'gas' && !o.on ? 0 : 1]);
  if (seen.iv !== G.iv) { seen.iv = G.iv; m.it = G.items.map(x => [x.id, x.k, x.v, r1(x.x), r1(x.y), x.held]); }
  if (seen.ov !== G.ov) { seen.ov = G.ov; m.ob = G.objs.filter(o => !o.gone).map(o => [o.id, OBJ.indexOf(o.k), o.what || '', r1(o.x), r1(o.y), o.k === 'use' ? (o.live ? 1 : 0) : o.k === 'alarm' ? (o.off ? 1 : 0) : o.k === 'mg' ? o.by : 0, o.r ? r1(o.r) : 0]); }
  if (seen.tv !== G.tv) { seen.tv = G.tv; m.tl = G.tiles; }
  const od = []; // the few things that move or fill up
  for (const o of G.objs) if (!o.gone && ((o.k === 'use' && o.live) || o.k === 'cart' || o.k === 'core' || o.k === 'beacon' || (o.k === 'alarm' && o.ring > 0))) od.push(o.id, r1(o.x), r1(o.y), o.k === 'use' ? Math.round(o.prog * 100) : o.k === 'core' ? Math.round(o.hp / o.max * 100) : o.k === 'cart' ? (o.go ? 1 : 0) | (o.held ? 2 : 0) : o.k === 'alarm' ? 1 : r1(o.t), o.k === 'cart' ? Math.round(o.a * 100) : 0);
  m.od = od; m.go = goals(G).flatMap(g => [r1(g.x), r1(g.y), g.k]); m.st = s ? s.t : '';
  return m;
}

// A phone's copy of the game, before the first picture has come.
export function blank(mapId, diff, names) {
  const def = mapById(mapId), map = build(def);
  for (const s of def.stages) for (const a of [s.on, s.then]) if (a?.open) for (const i of map.gates[a.open === 'gx' ? map.gates.length - 1 : +a.open.slice(1)].tiles) map.t[i] = GATE;
  return { remote: true, def, map, mods: def.mods || {}, diff, t: 0, tick: 0, si: 0, st: null, ps: names.map((n, i) => ({ i, name: n.name, bot: !!n.bot, x: map.start[0], y: map.start[1], tx: map.start[0], ty: map.start[1], a: 0, hp: 100, st: 0, w: [null, 'pistol'], am: [{ c: 0, r: 0 }, { c: 0, r: 0 }], cur: 0, carry: -1, kx: 0, ky: 0, mg: -1, hint: '', kills: 0 })),
    zs: [], zi: new Map(), pj: [], items: [], objs: [], pools: [], fx: [], shells: [], hud: {}, dark: def.mods?.dark || 0, noise: 0, front: null, train: def.mods?.train ? { ...map.marks[def.mods.train + '.track'], on: false, x: 0, dir: 1, warn: 0 } : null, over: null, why: '', goalList: [], dirty: [] };
}
// Take a picture from the host into the copy. `me` is this phone's survivor: its position is the phone's own
// guess, nudged towards the host's, so walking feels immediate.
export function unpack(V, m, me) {
  V.t = m.t; V.si = m.si; V.hud = { say: m.hud[0], num: m.hud[1], lim: m.hud[2] }; V.dark = m.dark; V.noise = m.noise / 100; V.over = m.over; V.why = m.why; V.stage = m.st;
  V.front = m.fr ? { k: m.fr[0], pos: m.fr[1] } : null;
  if (V.train && m.tr) { V.train.on = !!m.tr[0]; V.train.x = m.tr[1] / 10; V.train.dir = m.tr[2]; V.train.warn = m.tr[3]; }
  V.shells = []; if (m.sh) for (let k = 0; k < m.sh.length; k += 3) V.shells.push({ x: m.sh[k] / 10, y: m.sh[k + 1] / 10, t: m.sh[k + 2] / 10 });
  for (const [i, a] of m.ps.entries()) {
    const p = V.ps[i] || (V.ps[i] = { i, x: a[0] / 20, y: a[1] / 20, kx: 0, ky: 0 }), was = p.st;
    p.tx = a[0] / 20; p.ty = a[1] / 20; p.hp = a[3]; p.st = a[4]; p.wk = WEAPON_LIST[a[5]]; p.clip = a[6]; p.res = a[7]; p.thr = a[8] || null; p.heal = a[9] || null; p.carryV = a[10]; p.carry = a[10] ? 1 : -1; p.pin = a[11];
    const f = a[12]; p.mg = f & 1 ? 1 : -1; p.rl = f & 2 ? 1 : 0; p.healT = f & 4 ? 1 : 0; p.goo = f & 8 ? 1 : 0; p.boost = f & 16 ? 1 : 0; p.inFront = !!(f & 32); p.slow = f & 64 ? 1 : 0; p.mob = f & 128 ? 3 : 0; p.freeHands = !!(f & 256); p.bot = !!(f & 512);
    p.bar = a[13] / 100; p.cold = a[14] / 100; p.downs = a[15]; p.kills = a[16]; p.dead = a[17]; if (i === me) p.hint = a[18]; p.prim = a[19] >= 0 ? WEAPON_LIST[a[19]] : null; p.name = a[20];
    if (i !== me) p.ta = a[2] / 100; else if (p.a === undefined) p.a = a[2] / 100;
    if (i !== me && p.a === undefined) p.a = p.ta;
    if (was !== p.st || Math.hypot(p.tx - p.x, p.ty - p.y) > 3) { p.x = p.tx; p.y = p.ty; }
  }
  const live = new Set();
  for (let k = 0; k < m.zs.length; k += 7) {
    const id = m.zs[k]; live.add(id); let z = V.zi.get(id);
    if (!z) { const kind = KIND_LIST[m.zs[k + 1]]; z = { id, k: kind, K: KINDS[kind], r: KINDS[kind].r, x: m.zs[k + 2] / 10, y: m.zs[k + 3] / 10, a: m.zs[k + 4] / 10 }; V.zi.set(id, z); V.zs.push(z); }
    z.tx = m.zs[k + 2] / 10; z.ty = m.zs[k + 3] / 10; z.ta = m.zs[k + 4] / 10; const f = m.zs[k + 5]; z.st = f & 7; z.burn = f & 8 ? 1 : 0; z.pin = f & 16 ? m.zs[k + 6] : -1; z.wind = f & 32 ? 1 : 0; z.hpf = f & 16 ? 1 : m.zs[k + 6] / 100;
    if (Math.hypot(z.tx - z.x, z.ty - z.y) > 4) { z.x = z.tx; z.y = z.ty; }
  }
  if (V.zs.length !== live.size) { V.zs = V.zs.filter(z => live.has(z.id)); for (const id of V.zi.keys()) if (!live.has(id)) V.zi.delete(id); }
  V.pj = []; if (m.pj) for (let k = 0; k < m.pj.length; k += 4) V.pj.push({ k: PJ[m.pj[k]], x: m.pj[k + 1] / 10, y: m.pj[k + 2] / 10, lob: m.pj[k + 3] >= 0, f: m.pj[k + 3] / 100 });
  V.pools = []; if (m.po) for (let k = 0; k < m.po.length; k += 5) V.pools.push({ k: POOL[m.po[k]], x: m.po[k + 1] / 10, y: m.po[k + 2] / 10, r: m.po[k + 3] / 10, on: !!m.po[k + 4], t: 9 });
  if (m.it) V.items = m.it.map(a => ({ id: a[0], k: a[1], v: a[2], x: a[3] / 10, y: a[4] / 10, held: a[5] }));
  if (m.ob) V.objs = m.ob.map(a => { const k = OBJ[a[1]], o = { id: a[0], k, what: a[2], x: a[3] / 10, y: a[4] / 10, prog: 0, r: a[6] / 10 }; if (k === 'use') o.live = !!a[5]; if (k === 'alarm') o.off = !!a[5]; if (k === 'mg') o.by = a[5]; return o; });
  for (const o of V.objs) { if (o.k === 'alarm') o.ring = 0; }
  for (let k = 0; k < m.od.length; k += 5) { const o = V.objs.find(o => o.id === m.od[k]); if (!o) continue; o.x = m.od[k + 1] / 10; o.y = m.od[k + 2] / 10; const v = m.od[k + 3]; if (o.k === 'use') o.prog = v / 100; else if (o.k === 'core') o.hpf = v / 100; else if (o.k === 'cart') { o.go = !!(v & 1); o.held = !!(v & 2); o.a = m.od[k + 4] / 100; } else if (o.k === 'alarm') o.ring = 1; else o.t = v / 10; }
  if (m.tl) for (let k = 0; k < m.tl.length; k += 2) if (V.map.t[m.tl[k]] !== m.tl[k + 1]) { V.map.t[m.tl[k]] = m.tl[k + 1]; V.dirty.push(m.tl[k]); }
  V.goalList = []; for (let k = 0; k < m.go.length; k += 3) V.goalList.push({ x: m.go[k] / 10, y: m.go[k + 1] / 10, k: m.go[k + 2] });
  if (m.fx) for (const e of m.fx) V.fx.push(e);
}
// Between pictures: slide everything towards where the host last put it.
export function ease(V, me, dt) {
  const f = 1 - Math.exp(-dt * 14);
  for (const z of V.zs) { z.x += (z.tx - z.x) * f; z.y += (z.ty - z.y) * f; let d = (z.ta - z.a) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832; z.a += d * f; }
  for (const p of V.ps) { if (p.i === me) { const e = Math.hypot(p.tx - p.x, p.ty - p.y); if (e > .05) { const g = p.st || p.pin || p.mg >= 0 ? f : Math.min(1, dt * (e > 1 ? 6 : 1.5)); p.x += (p.tx - p.x) * g; p.y += (p.ty - p.y) * g; } } else { p.x += (p.tx - p.x) * f; p.y += (p.ty - p.y) * f; let d = (p.ta - p.a) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832; p.a += d * f; } }
}
