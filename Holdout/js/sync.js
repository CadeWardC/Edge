// Playing together: the host's phone runs the game and, twenty times a second, tells the others what the camp
// looks like. `snap` writes that picture down as small as it will go, `apply` lays it over a guest's copy of the
// game (made from the same seed, so the map and the rooms already match) and `ease` slides what moves between
// one picture and the next. A guest's own survivor does not wait for that: it moves at once (`predict`) and is
// only pulled back when it and the host disagree. No DOM in here, so the tests can run it.
import { N, T, BUILD } from './data.js';
import { paint, within, predict } from './sim.js';

const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

export function snap(s) {
  const c = s.car;
  return {
    t: r2(s.t), round: s.round, phase: s.phase, kind: s.kind, timer: r1(s.timer), roundT: r2(s.roundT), endless: s.endless,
    res: { ...s.res }, surv: s.surv, hq: { hp: r1(s.hq.hp), max: s.hq.max }, fed: s.fed, feast: s.feast, kills: s.kills,
    cr: s.crew.map(m => [m.id, m.n, m.job, m.st, r1(m.x), r1(m.y), r1(m.hp), m.dir, m.moving ? 1 : 0, r1(m.t), s.t - m.fix < .3 ? 1 : 0]),
    cut: s.cut, wx: s.wx, night: s.night, edges: s.edges, next: s.next, qn: s.q.length,
    noise: r1(s.noise), own: s.own, thr: s.thr, band: s.band, shop: s.shop, parts: s.parts, radio: s.radio, kit: s.kit,
    fi: s.finds.map(o => [o.id, r1(o.x), r1(o.y), o.k]), fo: s.fol.map(f => [f.id, r1(f.x), r1(f.y), f.to, f.ride, f.dir, f.moving ? 1 : 0]),
    c: s.coins.map(o => [o.id, r1(o.x), r1(o.y), o.v, r1(o.t)]),
    f: s.fld.map(o => [o.k, r1(o.x), r1(o.y), r2(o.t), o.w || 0, o.x0 == null ? 0 : r1(o.x0), o.y0 == null ? 0 : r1(o.y0)]),
    b: s.blds.map(b => [b.type, b.lv, r1(b.hp), b.max, b.tx, b.ty, r2(b.a), b.fire > 0 ? r2(b.fire) : 0, b.site ? r1(b.site) : 0, b.upw ? r1(b.upw) : 0]),
    z: s.zs.map(z => [z.id, z.type, r1(z.x), r1(z.y), r1(z.hp), r1(z.max), z.dir, z.lit > 0 ? 1 : 0, z.lurk < 0 ? -1 : 0]),
    car: c && { ...c, riders: (c.riders || []).slice(), x: r1(c.x), y: r1(c.y), a: r2(c.a), hp: r1(c.hp), fuel: r1(c.fuel), up: { ...c.up } },
    p: s.pois.map(p => [p.surv, p.crates, p.part, p.zin.filter(z => z.hp > 0).map(z => [z.id, z.type, r1(z.x), r1(z.y), r1(z.hp), r1(z.max), z.dir, z.awake ? 1 : 0])]),
    a: s.ps.map(a => [r1(a.x), r1(a.y), r1(a.hp), a.st, a.dir, a.moving ? 1 : 0, a.gone ? 1 : 0, a.gx == null ? null : Math.round(a.gx), a.gx == null ? null : Math.round(a.gy), r1(a.t), a.fix ? r1(a.fix) : 0, a.stick ? 1 : 0, a.w, r2(a.rage), r1(Math.max(0, a.fury)), r1(a.rv), a.bag, Math.floor(a.ammo), r2(Math.max(0, a.search || 0)), a.bleed ? 1 : 0, a.quiet ? 1 : 0, a.seen > s.t ? 1 : 0, a.guns, a.band, a.thr]),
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

// What rarely changes (things lying about, the insides of places) is left out of a picture when it is the same as
// in the one before; every so often it goes anyway.
export function slim(m, last, full) {
  for (const k of ['fi', 'p', 'b', 'cut']) { const j = JSON.stringify(m[k]); if (!full && last[k] === j) delete m[k]; last[k] = j; }
  return m;
}

export function apply(s, m, me = -1) {
  for (const k of ['t', 'round', 'phase', 'kind', 'timer', 'roundT', 'endless', 'res', 'surv', 'hq', 'fed', 'feast', 'kills', 'wx', 'night', 'edges', 'next', 'noise', 'own', 'thr', 'band', 'shop', 'parts', 'radio']) s[k] = m[k];
  s.kit = m.kit || {};
  { const old = new Map(s.crew.map(q => [q.id, q])); s.crew = (m.cr || []).map(([id, n, job, st, x, y, hp, dir, mv, t, fix]) => { const q = old.get(id) || { id }; if (q.job !== job) q.x = null; aim(q, x, y); Object.assign(q, { n, job, st, hp, dir, moving: !!mv, t, fix: fix ? m.t : -9 }); return q; }); }
  if (m.cut) { for (const i of m.cut) s.map[i] = 0; s.cut = m.cut; }      // the trees that have come down
  if (m.fi) s.finds = m.fi.map(([id, x, y, k]) => ({ id, x, y, k }));
  { const old = new Map(s.fol.map(f => [f.id, f])); s.fol = (m.fo || []).map(([id, x, y, to, ride, dir, mv]) => { const f = old.get(id) || { id, x, y }; f.nx = x; f.ny = y; f.to = to; f.ride = ride; f.dir = dir; f.moving = !!mv; return f; }); }
  s.coins = m.c.map(([id, x, y, v, t]) => ({ id, x, y, v, t }));
  s.fld = m.f.map(([k, x, y, t, w, x0, y0]) => ({ k, x, y, t, w, x0, y0 }));
  s.q = new Array(m.qn);
  // buildings: keep the ones already known as the same objects, so a panel open on one stays on it
  if (m.b) {
  const g = s.grid, old = new Map();
  for (const b of s.blds) { old.set(b.type + ',' + b.tx + ',' + b.ty, b); g[b.tx + b.ty * N] = null; }
  s.blds = m.b.map(([type, lv, hp, max, tx, ty, a, fire, site, upw]) => {
    const b = old.get(type + ',' + tx + ',' + ty) || { type, tx, ty, x: tx * T + 8, y: ty * T + 8, cd: 0 };
    b.lv = lv; b.hp = hp; b.max = max; b.a = a; b.fire = fire; b.site = site || 0; b.upw = upw || 0;
    if (BUILD[type]) g[tx + ty * N] = b;
    return b;
  });
  }
  s.zs = zombiesInto(s.zs, m.z, false);
  if (!m.car) s.car = null;
  else {
    const c = s.car || (s.car = {}), { x, y, a, ...rest } = m.car;
    // whoever is driving on this phone keeps their own wheel, nudged toward the host's
    if (c.a == null || rest.by !== me || me < 0) c.a = a; else { let d = a - c.a; d = Math.atan2(Math.sin(d), Math.cos(d)); c.a += Math.abs(d) > .8 ? d : d * .12; }
    Object.assign(c, rest); aim(c, x, y, 60);
  }
  m.a.forEach(([x, y, hp, st, dir, moving, gone, gx, gy, t, fix, stick, w, rage, fury, rv, bag, ammo, search, bleed, quiet, seen, guns, band, thr], i) => { const a = s.ps[i]; if (!a) return; if (a.st !== st) a.x = null; aim(a, x, y, 50); const mine = i === me && (a.jx || a.jy); Object.assign(a, { hp, st, dir: mine ? a.dir : dir, moving: mine ? a.moving : !!moving, gone: !!gone, gx, gy, t, fix, stick: !!stick, want: null, w, rage, fury, rv, bag: bag || [], ammo: ammo || 0, search: search || 0, bleed: bleed || 0, quiet: !!quiet, seen: seen ? m.t + .5 : 0, guns: guns || ['pistol'], band: band || 0, thr: thr || {} }); a.inp = within(s, a.x, a.y); });
  if (m.p) m.p.forEach(([surv, crates, part, z], i) => { const p = s.pois[i], n = p.crates.length; p.surv = surv; p.crates = crates; p.part = part; p.zin = zombiesInto(p.zin, z || [], true); if (n !== crates.length) paint(s, p); });
}

export function ease(s, dt, me = -1) {
  const k = Math.min(1, dt * 16), go = o => { if (o.nx != null) { o.x += (o.nx - o.x) * k; o.y += (o.ny - o.y) * k; } };
  s.t += dt;
  for (const z of s.zs) go(z);
  for (const b of s.blds) if (b.fire > 0) b.fire -= dt;
  for (const o of s.coins) o.t -= dt;
  for (const f of s.fol) go(f);
  for (const q of s.crew) go(q);
  for (const o of s.fld) o.t = Math.max(.01, o.t - dt);
  // This phone's own survivor (or the truck under them) goes where the stick says at once; the host, a moment
  // behind, only pulls it back by what is more than that moment's worth.
  const mine = s.ps[me], drive = mine && mine.st === 'car' && s.car && s.car.by === me, lead = mine && predict(s, mine, dt);
  const pull = (o, slack) => { if (o.nx == null) return; const ex = o.nx - o.x, ey = o.ny - o.y, d = Math.hypot(ex, ey); if (d > slack) { const f = (d - slack) / d * k; o.x += ex * f; o.y += ey * f; } };
  if (s.car) { if (drive && lead) pull(s.car, 22); else go(s.car); }
  for (const a of s.ps) { if (a === mine && lead) { if (drive) { a.x = s.car.x; a.y = s.car.y; } else pull(a, 14); } else go(a); }
  for (const p of s.pois) for (const z of p.zin) go(z);
}
