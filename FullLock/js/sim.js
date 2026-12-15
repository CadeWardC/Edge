// Full Lock: the driving, with nothing about the screen in it. How a car moves, the race tracks, the
// computer's drivers, the parking scenarios and how a parking job is marked. Distances are metres, angles
// radians, x to the right and y down the page, so a heading of 0 points right and a quarter turn points down.

const TAU = Math.PI * 2, G = 9.81;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
export function rng(seed) {
  let a = 0;
  for (const ch of String(seed)) a = Math.imul(a ^ ch.charCodeAt(0), 16777619) + 0x9e3779b9 | 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- the car ----
// A car is { x, y, h, v, st }: the middle of its rear axle, its heading, its speed (negative backwards) and
// the angle of its front wheels. The body runs from `back` behind the rear axle to len - back ahead of it.
export const CAR = { len: 4.2, wid: 1.8, base: 2.6, back: .8, lock: .62 };
export const MID = CAR.len / 2 - CAR.back; // from the rear axle forward to the middle of the body
export const RACE = { acc: 9, rev: 4, brake: 17, top: 31, topRev: 7, grip: 1.3 };
export const PARK = { acc: 3, rev: 2.4, brake: 9, top: 8, topRev: 4.5, grip: 1 };
export const newCar = (x, y, h) => ({ x, y, h, v: 0, st: 0 });
export const middle = c => [c.x + Math.cos(c.h) * MID, c.y + Math.sin(c.h) * MID];
// A box is { x, y, l, w, h }: its middle, its length along its heading and its width across.
export const carBox = c => { const [x, y] = middle(c); return { x, y, l: CAR.len, w: CAR.wid, h: c.h }; };
export function corners(b) {
  const c = Math.cos(b.h), s = Math.sin(b.h), l = b.l / 2, w = b.w / 2;
  return [[l, w], [l, -w], [-l, -w], [-l, w]].map(([a, d]) => [b.x + a * c - d * s, b.y + a * s + d * c]);
}
// Do two boxes overlap? (Separating axes: they do not if some side of either has the other wholly beyond it.)
export function overlap(a, b) {
  const pa = corners(a), pb = corners(b);
  for (const h of [a.h, a.h + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
    const ux = Math.cos(h), uy = Math.sin(h);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of pa) { const d = p[0] * ux + p[1] * uy; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const p of pb) { const d = p[0] * ux + p[1] * uy; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
// Move a car on by dt seconds. inp is { wheel: -1 (full left lock) to 1, gas: 0 to 1, brake: 0 to 1, gear: 1 or -1 }.
// The faster it goes the less the front wheels can bite, so a corner taken too fast runs wide.
export function drive(c, inp, dt, tune, loose) {
  const grip = tune.grip * (loose ? .55 : 1);
  if (inp.gas > 0) {
    const near = inp.gear > 0 ? c.v / tune.top : -c.v / tune.topRev; // how close to flat out in this gear
    c.v += inp.gear * inp.gas * (inp.gear > 0 ? tune.acc : tune.rev) * (1 - clamp(near, 0, 1) ** 3) * dt;
  }
  const slow = (inp.brake * tune.brake + (inp.gas > 0 ? 0 : .5) + (loose ? Math.min(6, Math.abs(c.v) * .9) : 0)) * dt + Math.abs(c.v) * .04 * dt;
  c.v = Math.abs(c.v) <= slow ? (inp.gas > 0 ? c.v : 0) : c.v - Math.sign(c.v) * slow;
  const bite = Math.abs(c.v) > 1 ? Math.min(CAR.lock, Math.atan(CAR.base * grip * G / (c.v * c.v))) : CAR.lock;
  const want = inp.wheel * CAR.lock;
  c.st = clamp(want, -bite, bite);
  if (Math.abs(want) > bite * 1.6) c.v -= c.v * .5 * dt; // the front tyres scrub
  c.x += Math.cos(c.h) * c.v * dt; c.y += Math.sin(c.h) * c.v * dt;
  c.h += c.v / CAR.base * Math.tan(c.st) * dt;
}

// ---- race tracks ----
// A track is drawn through a ring of points; it is tall, to fit a phone held upright.
const TRACKS = [
  { name: 'The Paperclip', pts: [-30, -72, 30, -72, 44, -56, 44, 56, 30, 72, -30, 72, -44, 56, -44, -56] },
  { name: 'The Bean', pts: [-34, -70, 18, -76, 42, -52, 28, -16, 6, 6, 30, 32, 42, 60, 16, 78, -30, 72, -44, 40, -26, 6, -44, -30] },
  { name: 'Switchbacks', pts: [-40, -76, 38, -76, 46, -58, 36, -42, -12, -42, -24, -27, -12, -12, 36, -12, 46, 8, 36, 26, -12, 26, -24, 41, -12, 56, 34, 58, 44, 70, 30, 80, -40, 80, -47, 60, -47, -58] },
  { name: 'The Delta', pts: [0, -78, 38, -42, 45, 18, 41, 68, 12, 78, -8, 50, -38, 72, -46, 32, -20, 0, -45, -42] },
];
export const TRACK_NAMES = TRACKS.map(t => t.name);
export const LAPS = 3;
const built = [];
// The same closed curve again, as points a fixed distance apart.
function evenly(P, gap) {
  let total = 0; const run = [0], out = [];
  for (let k = 0; k < P.length; k++) { const q = P[(k + 1) % P.length]; total += Math.hypot(q[0] - P[k][0], q[1] - P[k][1]); run.push(total); }
  const n = Math.round(total / gap), step = total / n;
  for (let k = 0, j = 0; k < n; k++) {
    const want = k * step;
    while (run[j + 1] < want) j++;
    const a = P[j], b = P[(j + 1) % P.length], t = (want - run[j]) / (run[j + 1] - run[j]);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  out.step = step;
  return out;
}
export function track(i) {
  if (built[i]) return built[i];
  const def = TRACKS[i], P = [], m = def.pts.length / 2, at = k => [def.pts[(k % m + m) % m * 2], def.pts[(k % m + m) % m * 2 + 1]];
  for (let k = 0; k < m; k++) { // a smooth curve through the ring (Catmull-Rom)
    const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    for (let s = 0; s < 40; s++) {
      const t = s / 40, t2 = t * t, t3 = t2 * t;
      P.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  // Points every two metres or so; then ease the corners, so none is tighter than the road is wide.
  let pts = evenly(P, 2);
  for (let pass = 0; pass < 22; pass++) pts = pts.map((p, k) => { const a = pts[(k + pts.length - 1) % pts.length], b = pts[(k + 1) % pts.length]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
  pts = evenly(pts, 2);
  const n = pts.length, step = pts.step, total = n * step;
  const width = 11, dir = [], bend = [], left = [], right = [], kl = [], kr = [];
  for (let k = 0; k < n; k++) { const a = pts[(k + n - 1) % n], b = pts[(k + 1) % n]; dir.push(Math.atan2(b[1] - a[1], b[0] - a[0])); }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let k = 0; k < n; k++) {
    bend.push(Math.abs(angDiff(dir[(k + 1) % n], dir[(k + n - 1) % n])) / (2 * step)); // how sharply it turns here, per metre
    const nx = -Math.sin(dir[k]), ny = Math.cos(dir[k]), [x, y] = pts[k], e = width / 2;
    left.push([x - nx * e, y - ny * e]); right.push([x + nx * e, y + ny * e]);
    kl.push([x - nx * (e + 1.2), y - ny * (e + 1.2)]); kr.push([x + nx * (e + 1.2), y + ny * (e + 1.2)]);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return built[i] = { name: def.name, pts, n, step, length: total, width, dir, bend, left, right, kl, kr, view: { x0: x0 - 12, y0: y0 - 12, x1: x1 + 12, y1: y1 + 12 } };
}
// Where a car is along the track: the nearest point at or a little ahead of where it last was.
export function locate(t, c, from) {
  let best = -1, bd = Infinity;
  const [x, y] = middle(c), span = from == null ? [0, t.n] : [-8, 30];
  for (let k = span[0]; k < span[1]; k++) {
    const i = ((from || 0) + k + t.n) % t.n, d = (t.pts[i][0] - x) ** 2 + (t.pts[i][1] - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { i: best, off: Math.sqrt(bd) };
}
// The grid: place k (0 at the front) sits behind the line, on alternate sides.
export function gridCar(t, k) {
  const i = t.n - 3 - 3 * k, h = t.dir[i], side = k % 2 ? 2.4 : -2.4;
  const c = newCar(t.pts[i][0] - Math.sin(h) * side - Math.cos(h) * MID, t.pts[i][1] + Math.cos(h) * side - Math.sin(h) * MID, h);
  return Object.assign(c, { idx: i, lap: -1, off: 0, done: 0 });
}
// Move a racing car on, and keep count of where it is and how many times it has crossed the line.
export function raceStep(t, c, inp, dt) {
  drive(c, inp, dt, RACE, c.off > t.width / 2 + .6);
  const at = locate(t, c, c.idx);
  if (at.off < t.width / 2 + 9) { // a car far out on the grass is not getting anywhere
    if (at.i < t.n * .25 && c.idx > t.n * .75) c.lap++;
    else if (at.i > t.n * .75 && c.idx < t.n * .25) c.lap--;
    c.idx = at.i;
  }
  c.off = at.off;
}
export const progress = (t, c) => c.lap * t.n + c.idx;
// The computer's driver: aim at a point up the road, and brake in time for the sharpest bend coming.
export function botDrive(t, c, skill) {
  const v = Math.abs(c.v), ahead = Math.max(3, Math.round((5 + v * .35) / t.step)), aim = t.pts[(c.idx + ahead) % t.n];
  const dx = aim[0] - c.x, dy = aim[1] - c.y, turn = angDiff(Math.atan2(dy, dx), c.h);
  const wheel = clamp(Math.atan(2 * CAR.base * Math.sin(turn) / Math.hypot(dx, dy)) / CAR.lock, -1, 1);
  let limit = RACE.top;
  for (let k = 0; k < 45; k++) {
    const corner = Math.sqrt(RACE.grip * G / Math.max(t.bend[(c.idx + k) % t.n], .004)) * skill;
    limit = Math.min(limit, Math.sqrt(corner * corner + 2 * RACE.brake * .55 * k * t.step));
  }
  return { wheel, gear: 1, gas: v < limit ? 1 : 0, brake: v > limit + 1.5 ? 1 : 0 };
}

// ---- parking ----
// A scenario is { name, hint, start, bay, boxes, lines, view, par }. The bay is a box; `h` is the way the car
// must face in it (`either` if both ways will do). Boxes are things to hit: 'car', 'wall', 'kerb', 'cone'.
const BW = 2.8, BL = 5.4, UP = -Math.PI / 2, DOWN = Math.PI / 2;
const parked = (r, x, y, h) => ({ t: 'car', x: x + (r() - .5) * .3, y: y + (r() - .5) * .4, l: CAR.len, w: CAR.wid, h: h + (r() - .5) * .06, c: Math.floor(r() * 6) });
const wall = (x0, y0, x1, y1, t = 'wall') => ({ t, x: (x0 + x1) / 2, y: (y0 + y1) / 2, l: Math.abs(x1 - x0), w: Math.abs(y1 - y0), h: 0 });
const cone = (x, y) => ({ t: 'cone', x, y, l: .45, w: .45, h: 0 });
// Fence a scenario in, so nobody drives off the edge of it.
function fenced(s, x0, y0, x1, y1) {
  s.view = { x0: x0 - .6, y0: y0 - .6, x1: x1 + .6, y1: y1 + .6 };
  s.boxes.push(wall(x0 - .4, y0 - .4, x1 + .4, y0), wall(x0 - .4, y1, x1 + .4, y1 + .4), wall(x0 - .4, y0, x0, y1), wall(x1, y0, x1 + .4, y1));
  return s;
}
// A row of bays along the top of a car park, with the lane you drive along below it.
function row(o) {
  const r = rng(o.name), n = o.n, x0 = -n * BW / 2, lane = o.lane || 7.5, boxes = [], lines = [];
  const bayX = i => x0 + (i + .5) * BW;
  for (let i = 0; i <= n; i++) lines.push([x0 + i * BW, -BL, x0 + i * BW, 0]);
  lines.push([x0, -BL, x0 + n * BW, -BL]);
  for (const i of o.full || []) boxes.push(parked(r, bayX(i), -BL / 2, r() < .5 ? UP : DOWN));
  if (o.facing) { // a second row across the lane, every bay taken
    for (let i = 0; i <= n; i++) lines.push([x0 + i * BW, lane, x0 + i * BW, lane + BL]);
    lines.push([x0, lane + BL, x0 + n * BW, lane + BL]);
    for (let i = 0; i < n; i++) if (!(o.gapsFacing || []).includes(i)) boxes.push(parked(r, bayX(i), lane + BL / 2, r() < .5 ? UP : DOWN));
  }
  for (const b of o.extra || []) boxes.push(b);
  const far = o.target < 0, i = far ? -o.target - 1 : o.target; // a negative target is a bay in the facing row
  const bay = far ? { x: bayX(i), y: lane + BL / 2, l: BL, w: BW, h: o.reverse ? UP : DOWN } : { x: bayX(i), y: -BL / 2, l: BL, w: BW, h: o.reverse ? DOWN : UP };
  const s = { name: o.name, hint: o.hint, par: o.par, start: o.start, bay, boxes, lines };
  return fenced(s, Math.min(x0 - 5, o.start[0] - 3), -BL - .5, x0 + n * BW + (o.tight ? .5 : 5), lane + (o.facing ? BL + .5 : 2.5));
}
// A street with cars parked along the kerb and one gap. `near` puts the kerb on the driver's right.
function street(o) {
  const r = rng(o.name), boxes = [], lines = [], gap = o.gap, k = o.near ? 1 : -1, y = v => o.near ? 9.5 - v : v;
  for (const x of [-gap / 2 - 2.3, -gap / 2 - 7.6, gap / 2 + 2.3, gap / 2 + 7.6]) boxes.push(parked(r, x, y(1.2), 0));
  for (const x of [-gap / 2 - 10.2, -gap / 2 - 4.9, -gap / 2, gap / 2, gap / 2 + 4.9, gap / 2 + 10.2]) lines.push([x, y(0), x, y(2.4)]);
  lines.push([-gap / 2 - 10.2, y(2.4), gap / 2 + 10.2, y(2.4)]);
  const s = { name: o.name, hint: o.hint, par: o.par, start: [-gap / 2 - 13, y(4.4), 0], bay: { x: 0, y: y(1.2), l: gap - .3, w: 2.4, h: 0 }, boxes, lines };
  return fenced(s, -gap / 2 - 17, 0, gap / 2 + 13, 9.5);
}
// Bays on the slant, the way a car driving along the lane would turn into them.
function slant(o) {
  const r = rng(o.name), a = .52, h = UP + a, s = BW / Math.cos(a), boxes = [], lines = [], n = 7;
  const mouth = i => (i - 3) * s, ux = Math.cos(h), uy = Math.sin(h);
  for (let i = 0; i <= n; i++) { const x = mouth(i) - s / 2; lines.push([x, 0, x + ux * BL, uy * BL]); }
  for (let i = 0; i < n; i++) if (i !== 3) boxes.push(parked(r, mouth(i) + ux * BL / 2, uy * BL / 2, h));
  const sc = { name: o.name, hint: o.hint, par: o.par, start: o.start, bay: { x: ux * BL / 2, y: uy * BL / 2, l: BL, w: BW, h: o.reverse ? h + Math.PI : h }, boxes, lines };
  return fenced(sc, -16, -BL - .3, 17, 9);
}
// A garage: walls on three sides and not much room to spare.
function garage(o) {
  const w = 1.6, boxes = [wall(-w - .4, -6, -w, 0), wall(w, -6, w + .4, 0), wall(-w - .4, -6.4, w + .4, -6), wall(-14, -.4, -w - .4, 0), wall(w + .4, -.4, 14, 0)];
  const s = { name: o.name, hint: o.hint, par: o.par, start: o.start, bay: { x: 0, y: -3, l: 6, w: w * 2, h: o.reverse ? DOWN : UP }, boxes, lines: [[-w, 0, w, 0]] };
  return fenced(s, -14, -6.6, 14, 9);
}
const SCENARIOS = [
  () => row({ name: 'Nose in', hint: 'Drive forwards into the marked bay.', par: 14, n: 7, target: 4, start: [-12, 3.8, 0] }),
  () => row({ name: 'Between two', hint: 'Forwards into the bay, between the parked cars.', par: 16, n: 7, target: 4, full: [0, 1, 3, 5, 6], start: [-12, 4, 0] }),
  () => row({ name: 'Back it in', hint: 'Reverse into the bay, so you can drive straight out.', par: 22, n: 7, target: 3, full: [1, 2, 4, 6], reverse: true, start: [-12, 3.6, 0] }),
  () => street({ name: 'Parallel park', hint: 'Park by the kerb between the two cars. Pull past the gap and reverse in.', par: 26, gap: 7.4, near: true }),
  () => row({ name: 'Full house', hint: 'One bay left, and cars on both sides of the lane.', par: 18, n: 8, target: 5, full: [0, 1, 2, 3, 4, 6, 7], facing: true, lane: 7, start: [-14, 3.5, 0] }),
  () => slant({ name: 'On the slant', hint: 'Forwards into the slanted bay.', par: 13, start: [-13, 4.5, 0] }),
  () => garage({ name: 'The garage', hint: 'Forwards into the garage. Mind the walls.', par: 16, start: [-10, 4.6, 0] }),
  () => street({ name: 'Parallel, far kerb', hint: 'The same again, with the kerb on your left.', par: 26, gap: 7.4 }),
  () => row({ name: 'Back in, full house', hint: 'Reverse into the one free bay. The lane is narrow.', par: 26, n: 8, target: 4, full: [0, 1, 2, 3, 5, 6, 7], facing: true, lane: 7, reverse: true, start: [-14, 3.5, 0] }),
  () => street({ name: 'Nose-first parallel', hint: 'A long gap: swing in forwards and straighten up.', par: 18, gap: 10.5, near: true }),
  () => fenced({ name: 'Three-point turn', hint: 'Turn round in the road and stop in the box, facing the other way.', par: 24, start: [-5, 5.6, 0], bay: { x: -3, y: 1.9, l: 7, w: 3.2, h: Math.PI }, boxes: [], lines: [[-12, 3.75, -8, 3.75], [-5, 3.75, -1, 3.75], [2, 3.75, 6, 3.75]] }, -12, 0, 9, 7.5),
  () => garage({ name: 'Reverse into the garage', hint: 'Back into the garage, nose out.', par: 26, reverse: true, start: [-10, 4.6, 0] }),
  () => row({ name: 'Cone alley', hint: 'Weave through the cones to the bay at the far end.', par: 24, n: 12, target: 10, full: [8, 9, 11], start: [-20.5, 5.6, 0], extra: [0, 1, 2, 3, 4].flatMap(j => [cone(-9, .4 + j * .95), cone(-1, 7.1 - j * .95), cone(7, .4 + j * .95)]) }),
  () => slant({ name: 'Slant, backwards', hint: 'Reverse into the slanted bay: drive past it first.', par: 26, reverse: true, start: [-13, 4.5, 0] }),
  () => street({ name: 'Tight parallel', hint: 'Barely longer than the car. It will take a shuffle.', par: 34, gap: 6.1, near: true }),
  () => fenced({ name: 'The long reverse', hint: 'Back all the way up the alley to the box at its end.', par: 30, start: [-8, 4, 0], bay: { x: 0, y: -13.2, l: 5.6, w: 3.4, h: DOWN }, boxes: [wall(-12, -16, -1.7, 0), wall(1.7, -16, 12, 0)], lines: [[-1.7, -10.4, 1.7, -10.4]] }, -12, -16, 12, 9),
  () => row({ name: 'Behind you', hint: 'The bay is back the way you came. Turn round, or reverse to it.', par: 24, n: 8, target: 1, full: [0, 2, 3, 5, 6], start: [5, 3.8, 0] }),
  () => row({ name: 'Against the wall', hint: 'The last bay in the row, hard against the wall.', par: 20, n: 6, target: 5, full: [2, 3, 4], tight: true, start: [-13, 3.8, 0] }),
  () => row({ name: 'Across the lane', hint: 'The free bay is in the row on your right. Reverse into it.', par: 26, n: 8, target: -5, full: [0, 1, 2, 3, 4, 5, 6, 7], facing: true, gapsFacing: [4], reverse: true, start: [-14, 3.5, 0] }),
  () => street({ name: 'Tight, far kerb', hint: 'A short gap with the kerb on your left.', par: 34, gap: 6.3 }),
];
export const SCENARIO_COUNT = SCENARIOS.length;
const made = [];
export const scenario = i => made[i] || (made[i] = Object.assign(SCENARIOS[i](), { id: i }));
export const startCar = s => newCar(s.start[0], s.start[1], s.start[2]);
// Is the car touching anything in the scenario?
export const hits = (s, c) => { const me = carBox(c); return s.boxes.some(b => overlap(me, b)); };
// Where the car is in the bay: how far along and across its middle is from the bay's, how far it is turned
// from square, whether all of it is inside, and whether it faces the way asked.
export function inBay(s, c) {
  const b = s.bay, ch = Math.cos(b.h), sh = Math.sin(b.h);
  const rel = p => [(p[0] - b.x) * ch + (p[1] - b.y) * sh, -(p[0] - b.x) * sh + (p[1] - b.y) * ch];
  const inside = corners(carBox(c)).every(p => { const [a, d] = rel(p); return Math.abs(a) <= b.l / 2 + .06 && Math.abs(d) <= b.w / 2 + .06; });
  const [along, across] = rel(middle(c));
  let turn = angDiff(c.h, b.h), facing = Math.abs(turn) < .5;
  if (!facing && b.either && Math.abs(angDiff(turn, Math.PI)) < .5) { turn = angDiff(turn, Math.PI); facing = true; }
  if (!facing) turn = angDiff(turn, Math.PI); // square but the wrong way round is still square
  return { inside, facing, along: Math.abs(along), across: Math.abs(across), turn: Math.abs(turn) };
}
// Marks out of 100 for a finished parking job: up to 40 for how square and central the car is, up to 40 for
// time (all of them at par, none at two and a half times par), and 20 for touching nothing (10 off a touch).
export function parkScore(s, c, seconds, touches) {
  const at = inBay(s, c);
  const neat = Math.round(40 * Math.max(0, 1 - (at.across / .5 + at.along / 1.2 + at.turn / .2) / 3));
  const quick = Math.round(40 * clamp((s.par * 2.5 - seconds) / (s.par * 1.5), 0, 1));
  const clean = Math.max(0, 20 - 10 * touches);
  return { neat, quick, clean, score: neat + quick + clean };
}
export const stars = score => score >= 85 ? 3 : score >= 65 ? 2 : score > 0 ? 1 : 0;
// The scenarios of a game with friends: five of them from a seed, easier ones first.
export function parkSeries(seed, count = 5) {
  const r = rng(seed), all = SCENARIOS.map((_, i) => i);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all.slice(0, count).sort((a, b) => a - b);
}
