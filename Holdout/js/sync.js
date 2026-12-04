// Playing together: the host's phone runs the game and, ten times a second, tells the others what the camp
// looks like. `snap` writes that picture down as small as it will go, `apply` lays it over a guest's copy of the
// game (made from the same seed, so the map and the rooms already match) and `ease` slides what moves between
// one picture and the next. No DOM in here, so the tests can run it.
import { N, T, BUILD } from './data.js';

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

export function snap(s) {
  const I = s.in, c = s.car;
  return {
    t: r2(s.t), round: s.round, phase: s.phase, kind: s.kind, timer: r1(s.timer), roundT: r2(s.roundT), endless: s.endless,
    res: { ...s.res }, surv: s.surv, hq: { hp: r1(s.hq.hp), max: s.hq.max }, fed: s.fed, feast: s.feast, kills: s.kills,
    wx: s.wx, night: s.night, edges: s.edges, next: s.next, qn: s.q.length,
    noise: r1(s.noise), own: s.own, thr: s.thr, band: s.band, parts: s.parts, radio: s.radio,
    c: s.coins.map(o => [o.id, r1(o.x), r1(o.y), o.v, r1(o.t)]),
    f: s.fld.map(o => [o.k, r1(o.x), r1(o.y), r2(o.t), o.w || 0, o.x0 == null ? 0 : r1(o.x0), o.y0 == null ? 0 : r1(o.y0)]),
    b: s.blds.map(b => [b.type, b.lv, r1(b.hp), b.max, b.tx, b.ty, r2(b.a), b.fire > 0 ? r2(b.fire) : 0]),
    z: s.zs.map(z => [z.id, z.type, r1(z.x), r1(z.y), r1(z.hp), r1(z.max), z.dir, z.lit > 0 ? 1 : 0, z.lurk < 0 ? -1 : 0]),
    car: c && { ...c, x: r1(c.x), y: r1(c.y), a: r2(c.a), hp: r1(c.hp), fuel: r1(c.fuel), up: { ...c.up } },
    p: s.pois.map(p => [p.surv, p.crates, p.part]),
    a: s.ps.map(a => [r1(a.x), r1(a.y), r1(a.hp), a.st, a.dir, a.moving ? 1 : 0, a.gone ? 1 : 0, a.gx == null ? null : Math.round(a.gx), a.gx == null ? null : Math.round(a.gy), r1(a.t), a.fix ? r1(a.fix) : 0, a.stick ? 1 : 0, a.w, r2(a.rage), r1(Math.max(0, a.fury)), r1(a.rv), a.bag, Math.floor(a.ammo)]),
    in: I && {
      by: I.by, poi: I.poi, cap: I.cap, foot: !!I.foot, bag: I.bag, seen: Array.from(s.pois[I.poi].seen),
      me: { x: r1(I.me.x), y: r1(I.me.y), hp: r1(I.me.hp), max: I.me.max, dir: I.me.dir, search: r2(I.me.search), mv: I.me.mv ? 1 : 0, path: I.me.path, goal: I.me.goal && { exit: !!I.me.goal.exit } },
      z: s.pois[I.poi].zin.map(z => [z.id, z.type, r1(z.x), r1(z.y), r1(z.hp), r1(z.max), z.dir, z.awake ? 1 : 0]),
    },
  };
}

// Move a thing to where the host says it is: far off (or new) it jumps, close by it slides there.
function aim(o, x, y, jump = 40) {
  if (o.x == null || Math.hypot(x - o.x, y - o.y) > jump) { o.x = x; o.y = y; }
  o.nx = x; o.ny = y;
}
function zombiesInto(list, rows, inside) {
  const old = new Map(list.map(z => [z.id, z])), out = [];
  for (const [id, type, x, y, hp, max, dir, f, lurk] of rows) {
    const z = old.get(id) || { id, type };
    aim(z, x, y); z.hp = hp; z.max = max; z.dir = dir;
    if (inside) { z.awake = !!f; z.path = []; } else { z.lit = f ? .3 : 0; z.lurk = lurk; }
    out.push(z);
  }
  return out;
}

export function apply(s, m) {
  for (const k of ['t', 'round', 'phase', 'kind', 'timer', 'roundT', 'endless', 'res', 'surv', 'hq', 'fed', 'feast', 'kills', 'wx', 'night', 'edges', 'next', 'noise', 'own', 'thr', 'band', 'parts', 'radio']) s[k] = m[k];
  s.coins = m.c.map(([id, x, y, v, t]) => ({ id, x, y, v, t }));
  s.fld = m.f.map(([k, x, y, t, w, x0, y0]) => ({ k, x, y, t, w, x0, y0 }));
  s.q = new Array(m.qn);
  // buildings: keep the ones already known as the same objects, so a panel open on one stays on it
  const g = s.grid, old = new Map();
  for (const b of s.blds) { old.set(b.type + ',' + b.tx + ',' + b.ty, b); g[b.tx + b.ty * N] = null; }
  s.blds = m.b.map(([type, lv, hp, max, tx, ty, a, fire]) => {
    const b = old.get(type + ',' + tx + ',' + ty) || { type, tx, ty, x: tx * T + 8, y: ty * T + 8, cd: 0 };
    b.lv = lv; b.hp = hp; b.max = max; b.a = a; b.fire = fire;
    if (BUILD[type]) g[tx + ty * N] = b;
    return b;
  });
  s.zs = zombiesInto(s.zs, m.z, false);
  if (!m.car) s.car = null;
  else {
    const c = s.car || (s.car = {}), { x, y, ...rest } = m.car;
    Object.assign(c, rest); aim(c, x, y, 60);
  }
  m.a.forEach(([x, y, hp, st, dir, moving, gone, gx, gy, t, fix, stick, w, rage, fury, rv, bag, ammo], i) => { const a = s.ps[i]; if (!a) return; if (a.st !== st) a.x = null; aim(a, x, y, 50); Object.assign(a, { hp, st, dir, moving: !!moving, gone: !!gone, gx, gy, t, fix, stick: !!stick, want: null, w, rage, fury, rv, bag: bag || [], ammo: ammo || 0 }); });
  m.p.forEach(([surv, crates, part], i) => { s.pois[i].surv = surv; s.pois[i].crates = crates; s.pois[i].part = part; });
  if (!m.in) s.in = null;
  else {
    const p = s.pois[m.in.poi], I = s.in && s.in.by === m.in.by && s.in.poi === m.in.poi ? s.in : (s.in = { by: m.in.by, poi: m.in.poi, me: {} });
    const { x, y, ...me } = m.in.me;
    I.bag = m.in.bag; I.cap = m.in.cap; I.foot = m.in.foot; Object.assign(I.me, me); aim(I.me, x, y, 30);
    p.seen.set(m.in.seen); p.zin = zombiesInto(p.zin, m.in.z, true);
  }
}

export function ease(s, dt) {
  const k = Math.min(1, dt * 12), go = o => { if (o.nx != null) { o.x += (o.nx - o.x) * k; o.y += (o.ny - o.y) * k; } };
  s.t += dt;
  for (const z of s.zs) go(z);
  for (const b of s.blds) if (b.fire > 0) b.fire -= dt;
  for (const o of s.coins) o.t -= dt;
  for (const o of s.fld) o.t = Math.max(.01, o.t - dt);
  if (s.car) go(s.car);
  for (const a of s.ps) go(a);
  if (s.in) { go(s.in.me); for (const z of s.pois[s.in.poi].zin) go(z); }
}
