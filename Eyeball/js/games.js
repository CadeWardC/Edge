// Eyeball: the rules of the six minigames, with nothing about the screen in them. A round is dealt from a
// seed and scored from an answer, so the same seed always gives the same round and node can play it headless.
// Everything is measured on a board that runs from -1 to 1 both ways, y downwards.

export const KINDS = ['halve', 'centre', 'clock', 'square', 'pour', 'free'];
export const TITLES = { halve: 'Halve it', centre: 'Dead centre', clock: 'Stop the clock', square: 'Square up', pour: 'Pour', free: 'Freehand' };
const TAU = Math.PI * 2, RAD = Math.PI / 180;

// ---- random numbers from a seed ----
export function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function rng(seed) {
  let a = typeof seed === 'string' ? hashSeed(seed) : seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r, a, b) => a + r() * (b - a);
const pick = (r, list) => list[Math.floor(r() * list.length)];

// ---- polygons ----
export function area(p) {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
export function centroid(p) {
  let s = 0, x = 0, y = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], k = a[0] * b[1] - b[0] * a[1];
    s += k; x += (a[0] + b[0]) * k; y += (a[1] + b[1]) * k;
  }
  return [x / (3 * s), y / (3 * s)];
}
// The part of a polygon on the side of the line through p that n points to. A shape cut into several pieces
// comes back as one outline joined along the cut, which has the right area and fills correctly.
export function clipHalf(poly, p, n) {
  const out = [], d = v => (v[0] - p[0]) * n[0] + (v[1] - p[1]) * n[1];
  for (let i = 0, len = poly.length; i < len; i++) {
    const a = poly[i], b = poly[(i + 1) % len], da = d(a), db = d(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pairs = flat => { const o = []; for (let i = 0; i < flat.length; i += 2) o.push([flat[i], flat[i + 1]]); return o; };
const arc = (cx, cy, rx, ry, from, to, n) => Array.from({ length: n + 1 }, (_, i) => { const t = from + (to - from) * i / n; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
function round(pts, times) { // cut the corners off (Chaikin)
  for (; times > 0; times--) {
    const o = [];
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]);
    }
    pts = o;
  }
  return pts;
}
// Turn a shape, and fit it in a circle of radius `size` around (ox, oy). Holes go wherever their shape goes.
function place(pts, turn, size, ox = 0, oy = 0, holes = []) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, c = Math.cos(turn), s = Math.sin(turn);
  let far = 0;
  for (const [x, y] of pts) far = Math.max(far, Math.hypot(x - cx, y - cy));
  const k = size / far, move = ring => ring.map(([x, y]) => [ox + ((x - cx) * c - (y - cy) * s) * k, oy + ((x - cx) * s + (y - cy) * c) * k]);
  return { pts: move(pts), holes: holes.map(move) };
}
function blob(r, bumps) {
  const waves = [2, 3, 4, 5].map(k => [k, between(r, 0, bumps / k), r() * TAU]);
  return Array.from({ length: 72 }, (_, i) => {
    const t = i / 72 * TAU, rad = 1 + waves.reduce((s, [k, a, ph]) => s + a * Math.sin(k * t + ph), 0);
    return [Math.cos(t) * rad, Math.sin(t) * rad];
  });
}

// The things there are to cut in half.
const THINGS = {
  'letter L': () => pairs([0, 0, 4, 0, 4, 6, 9, 6, 9, 10, 0, 10]),
  'lightning bolt': () => pairs([5, 0, 9, 0, 6, 4, 9, 4, 2, 11, 4, 6, 1, 6]),
  boot: () => round(pairs([2, 0, 6, 0, 6, 6, 10, 7.5, 10, 10, 2, 10]), 1),
  house: () => pairs([0, 5, 5, 0, 6.5, 1.5, 6.5, 0, 8.5, 0, 8.5, 3.5, 10, 5, 10, 10, 0, 10]),
  key: () => { const a = Math.asin(.6 / 2.2); return [...arc(0, 0, 2.2, 2.2, a, TAU - a, 28), ...pairs([9, -.6, 9, .6, 8, .6, 8, 1.6, 7, 1.6, 7, .6, 6, .6, 6, 2, 5, 2, 5, .6])]; },
  arrow: () => pairs([0, 3.5, 6, 3.5, 6, 1, 10, 5, 6, 9, 6, 6.5, 0, 6.5]),
  flag: () => pairs([0, 0, 1, 0, 1, .5, 8, 3, 1, 5.5, 1, 10, 0, 10]),
  fish: () => [...arc(0, 0, 4, 2.2, .35, TAU - .35, 30), [6.5, -2.6], [5.6, 0], [6.5, 2.6]],
  'pizza slice': () => [[0, 0], ...arc(0, 0, 10, 10, -.38, .38, 12)],
  heart: () => Array.from({ length: 60 }, (_, i) => { const t = i / 60 * TAU; return [16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]; }),
  star: () => Array.from({ length: 10 }, (_, i) => { const t = i / 10 * TAU, k = i % 2 ? .45 : 1; return [Math.sin(t) * k, -Math.cos(t) * k]; }),
  moon: () => { const a = .9, c = .45, b = Math.atan2(Math.sin(a), Math.cos(a) - c), r2 = Math.hypot(Math.sin(a), Math.cos(a) - c); return [...arc(0, 0, 1, 1, a, TAU - a, 30), ...arc(c, 0, r2, r2, TAU - b, b, 24).slice(1, -1)]; },
  mushroom: () => [[-1.2, 5], [-1.2, 0], ...arc(0, 0, 5, 4.5, Math.PI, TAU, 24), [1.2, 0], [1.2, 5]],
  bottle: () => round(pairs([-.9, 0, .9, 0, .9, .6, .75, .6, .75, 3, 2, 4.5, 2, 10, -2, 10, -2, 4.5, -.75, 3, -.75, .6, -.9, .6]), 1),
  'pine tree': () => pairs([5, 0, 7.5, 3.5, 6.3, 3.5, 8.8, 7, 5.8, 7, 5.8, 10, 4.2, 10, 4.2, 7, 1.2, 7, 3.7, 3.5, 2.5, 3.5]),
  boomerang: () => round(pairs([0, 0, 10, 3, 4, 4, 3, 10]), 2),
};
// Holes are not part of a shape: a cut has to share out what is left around them.
const circle = (x, y, r) => arc(x, y, r, r, 0, TAU, 28).slice(1);
const HOLES = {
  key: () => [circle(-.6, 0, .9)],
  doughnut: () => [circle(.28, 0, .42)],
  cheese: () => [circle(3, 8, .8), circle(6.5, 6, 1), circle(8, 8.6, .6)],
};
THINGS.doughnut = () => circle(0, 0, 1);
THINGS.cheese = () => pairs([0, 6, 10, 2, 10, 10, 0, 10]);
export const THING_NAMES = Object.keys(THINGS);
export const thing = (name, turn = 0) => place(THINGS[name](), turn, .72, 0, 0, HOLES[name] ? HOLES[name]() : []);

// ---- Pour: how the water rises ----
export const GLASSES = ['straight', 'wide', 'flask'];
// How wide the glass is at height h (0 the bottom, 1 the brim), 1 being its widest.
export const glassWidth = (glass, h) => glass === 'wide' ? .5 + .5 * h : glass === 'flask' ? 1 - .55 * h : 1;
// The level after pouring for so many seconds. The tap runs steadily, so a narrow part fills faster.
export function levelAfter(spec, seconds) {
  let h = 0;
  for (let t = 0, dt = 1 / 240; t < seconds && h < 1; t += dt) h += spec.rate * dt / glassWidth(spec.glass, h);
  return Math.min(1, h);
}

// ---- dealing ----
export function makeRound(kind, r) {
  if (kind === 'halve') {
    // One round in five asks for a third, not a half, and one in five turns the shape while you aim.
    const twist = r(), extra = { share: twist < .2 ? 100 / 3 : 50, spin: twist > .8 ? (r() < .5 ? -1 : 1) * between(r, .5, .9) : 0 };
    if (r() < .3) return { kind, name: 'blob', ...place(blob(r, .5), 0, .72), ...extra };
    const name = pick(r, THING_NAMES);
    return { kind, name, ...thing(name, r() * TAU), ...extra };
  }
  if (kind === 'centre') {
    const shape = pick(r, ['ellipse', 'rect', 'tri', 'poly', 'blob', 'half', 'slice']);
    let pts;
    if (shape === 'ellipse') pts = arc(0, 0, 1, between(r, .45, 1), 0, TAU, 60).slice(1);
    else if (shape === 'rect') { const h = between(r, .35, 1); pts = pairs([-1, -h, 1, -h, 1, h, -1, h]); }
    else if (shape === 'tri') { const t = r() * TAU; pts = [0, 1, 2].map(i => { const a = t + i * TAU / 3 + between(r, -.5, .5), k = between(r, .55, 1); return [Math.cos(a) * k, Math.sin(a) * k]; }); }
    else if (shape === 'poly') { const n = 5 + Math.floor(r() * 3), t = r() * TAU; pts = Array.from({ length: n }, (_, i) => { const a = t + (i + between(r, -.25, .25)) * TAU / n, k = between(r, .6, 1); return [Math.cos(a) * k, Math.sin(a) * k]; }); }
    else if (shape === 'blob') pts = blob(r, .35);
    else if (shape === 'half') pts = arc(0, 0, 1, 1, 0, Math.PI, 30);
    else { const a = between(r, .3, .7); pts = [[0, 0], ...arc(0, 0, 1, 1, -a, a, 16)]; }
    return { kind, shape, pts: place(pts, r() * TAU, between(r, .45, .6), between(r, -.22, .22), between(r, -.22, .22)).pts };
  }
  if (kind === 'clock') return { kind, target: 3 + Math.floor(r() * 6), hide: between(r, 1, 1.8) };
  if (kind === 'square') {
    const variant = pick(r, ['level', 'upright', 'square', 'square', 'parallel']);
    const ref = (r() < .5 ? 0 : 90) + between(r, 15, 75);
    const target = variant === 'level' ? 0 : variant === 'upright' ? 90 : variant === 'square' ? ref + 90 : ref;
    return { kind, variant, ref, target: target % 180, start: target + (r() < .5 ? -1 : 1) * between(r, 15, 60), hatch: (r() < .5 ? -1 : 1) * between(r, 4, 9) };
  }
  if (kind === 'pour') return { kind, glass: pick(r, GLASSES), mark: between(r, .3, .85), rate: between(r, .2, .3) };
  if (kind === 'free') {
    if (r() < .5) return { kind, variant: 'circle' };
    const t = r() * Math.PI, len = between(r, .55, .75), ox = between(r, -.1, .1), oy = between(r, -.1, .1);
    return { kind, variant: 'line', a: [ox - Math.cos(t) * len, oy - Math.sin(t) * len], b: [ox + Math.cos(t) * len, oy + Math.sin(t) * len] };
  }
  throw new Error('no such minigame: ' + kind);
}
// A game is one round of each minigame, in an order of its own.
export function dealRun(seed) {
  const r = rng(seed), order = KINDS.slice();
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return order.map(k => makeRound(k, r));
}

// ---- scoring ----
// How far off is still worth a point, in each minigame's own measure (see scoreRound).
export const TOLERANCE = { halve: 20, centre: .5, clock: 1, square: 10, pour: .3, circle: .2, line: .08 };
// 100 for dead on (within a hundredth of the tolerance), falling in a straight line to 0 at the tolerance.
export const grade = (err, tol) => Math.max(0, Math.min(100, Math.round(100 * (1 - Math.max(0, err - tol * .01) / tol))));

export function resample(pts, n) {
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + dist(pts[i - 1], pts[i]));
  const total = d[d.length - 1], out = [];
  for (let k = 0, i = 1; k < n; k++) {
    const want = total * k / (n - 1);
    while (i < pts.length - 1 && d[i] < want) i++;
    const span = d[i] - d[i - 1] || 1, t = (want - d[i - 1]) / span;
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
  }
  return { pts: out, length: total };
}

// What a shape weighs with its holes taken out, and how much of that lies on the side of a line n points to.
export const netArea = spec => Math.abs(area(spec.pts)) - (spec.holes || []).reduce((s, h) => s + Math.abs(area(h)), 0);
export const shareOf = (spec, p, n) => (Math.abs(area(clipHalf(spec.pts, p, n))) - (spec.holes || []).reduce((s, h) => s + Math.abs(area(clipHalf(h, p, n))), 0)) / netArea(spec);

// The centre of the circle that fits a stroke best (least squares on x² + y² + Dx + Ey + F = 0).
function fitCircle(pts) {
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  const n = pts.length;
  for (const [x, y] of pts) { const z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; }
  const a = sxx - sx * sx / n, b = sxy - sx * sy / n, d = syy - sy * sy / n, e = sxz - sx * sz / n, f = syz - sy * sz / n, det = a * d - b * b;
  if (Math.abs(det) < 1e-9) return [sx / n, sy / n];
  return [(e * d - b * f) / det / 2, (a * f - b * e) / det / 2];
}

// The answer to a round, marked. Returns null for an answer that is no attempt at all (a cut that misses the
// shape, a scribble too small to judge), which the player may simply take again.
//   halve  { p, q }   two points on the cut, as the shape lies in the round (not as it has been spun)
//          centre { p }      the point tapped
//   clock  { t }      seconds when stopped         square { angle }  degrees, the line as left
//   pour   { held }   seconds poured               free   { pts }    the stroke
export function scoreRound(spec, ans) {
  const k = spec.kind;
  if (k === 'halve') {
    const dx = ans.q[0] - ans.p[0], dy = ans.q[1] - ans.p[1], len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    const n = [-dy / len, dx / len], share = shareOf(spec, ans.p, n) * 100;
    if (share < .5 || share > 99.5) return null;
    return { score: grade(Math.abs(Math.min(share, 100 - share) - (spec.share || 50)), TOLERANCE.halve), a: share, b: 100 - share };
  }
  if (k === 'centre') {
    const c = centroid(spec.pts), off = dist(ans.p, c) / Math.sqrt(Math.abs(area(spec.pts)) / Math.PI);
    return { score: grade(off, TOLERANCE.centre), c, off };
  }
  if (k === 'clock') { const diff = ans.t - spec.target; return { score: grade(Math.abs(diff), TOLERANCE.clock), diff }; }
  if (k === 'square') {
    let off = ((ans.angle - spec.target) % 180 + 180) % 180;
    if (off > 90) off -= 180;
    return { score: grade(Math.abs(off), TOLERANCE.square), off };
  }
  if (k === 'pour') {
    const level = levelAfter(spec, ans.held), diff = level - spec.mark;
    return { score: level >= 1 ? 0 : grade(Math.abs(diff), TOLERANCE.pour), level, diff, spilled: level >= 1 };
  }
  if (spec.variant === 'circle') {
    if (ans.pts.length < 8) return null;
    const { pts, length } = resample(ans.pts, 72);
    if (length < 1.2) return null;
    const c = fitCircle(pts);
    const rs = pts.map(p => dist(p, c)), R = rs.reduce((s, x) => s + x, 0) / rs.length;
    const wobble = Math.sqrt(rs.reduce((s, x) => s + (x - R) ** 2, 0) / rs.length) / R;
    let sweep = 0;
    for (let i = 1; i < pts.length; i++) {
      let d = Math.atan2(pts[i][1] - c[1], pts[i][0] - c[0]) - Math.atan2(pts[i - 1][1] - c[1], pts[i - 1][0] - c[0]);
      if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
      sweep += d;
    }
    const open = Math.max(0, 1 - Math.abs(sweep) / TAU), gap = dist(pts[0], pts[pts.length - 1]) / R;
    return { score: grade(wobble + .5 * open + .15 * gap, TOLERANCE.circle), wobble, c, R, open: open > .08 || gap > .35 };
  }
  const len = dist(spec.a, spec.b);
  if (ans.pts.length < 4) return null;
  const { pts, length } = resample(ans.pts, 48);
  if (length < len * .4) return null;
  const ux = (spec.b[0] - spec.a[0]) / len, uy = (spec.b[1] - spec.a[1]) / len;
  const wobble = Math.sqrt(pts.reduce((s, p) => s + ((p[0] - spec.a[0]) * uy - (p[1] - spec.a[1]) * ux) ** 2, 0) / pts.length) / len;
  const first = pts[0], last = pts[pts.length - 1];
  const ends = Math.min(dist(first, spec.a) + dist(last, spec.b), dist(first, spec.b) + dist(last, spec.a)) / len;
  return { score: grade(wobble + .3 * ends, TOLERANCE.line), wobble, ends };
}

// ---- the daily game ----
const pad = n => String(n).padStart(2, '0');
export const today = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const dayNumber = date => Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse('2026-12-14T00:00:00Z')) / 864e5) + 1;
export const rating = total => total >= 570 ? 'Laser eye' : total >= 510 ? 'Sharp' : total >= 420 ? 'Steady' : total >= 300 ? 'A bit wobbly' : 'Eyes open next time';
export { RAD };
