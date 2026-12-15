// Full Lock: the two ways of looking at it. `top` draws the whole track or car park from above; `inside`
// draws what the driver sees, with the ground and everything standing on it put in perspective by hand.
// A scene is { track } or { lot } (a parking scenario), with cars: [{ x, y, h, st, colour, ghost, me }].
import { CAR, MID, corners, middle } from './sim.js';

const TAU = Math.PI * 2;
export const PAINT = ['#ff5a4f', '#4fb3ff', '#ffd23f', '#7be07b', '#c58bff', '#ff9a4f'];
const PARKED = ['#8d99a6', '#b8554d', '#4d7fb8', '#d8d3c4', '#3f4650', '#5f8f6a'];
const ROAD = '#3b3f47', GRASS = '#3f8f4f', LOT = '#4a4e57', LINE = '#e9e6dc', GOLD = '#ffd23f';
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(clampByte(v * k))).join(',')})`; };
const clampByte = v => Math.max(0, Math.min(255, v));

// ---- from above ----
// Fit the scene's view into a rectangle of the screen, turning it a quarter turn if that fits better.
function fit(g, rect, view) {
  const vw = view.x1 - view.x0, vh = view.y1 - view.y0, turned = (vw > vh) !== (rect.w > rect.h);
  const k = turned ? Math.min(rect.w / vh, rect.h / vw) : Math.min(rect.w / vw, rect.h / vh);
  g.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
  if (turned) g.rotate(-Math.PI / 2);
  g.scale(k, k); g.translate(-(view.x0 + view.x1) / 2, -(view.y0 + view.y1) / 2);
  return k;
}
function line(g, pts, close) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); }
function carTop(g, c, big) {
  g.save(); g.translate(c.x, c.y); g.rotate(c.h);
  if (c.ghost) g.globalAlpha = .6;
  const l = CAR.len, w = CAR.wid, x0 = -CAR.back;
  g.fillStyle = '#15171c';
  for (const [x, y, st] of [[0, -w / 2, 0], [0, w / 2, 0], [CAR.base, -w / 2, c.st], [CAR.base, w / 2, c.st]]) { g.save(); g.translate(x, y); g.rotate(st || 0); g.fillRect(-.38, -.16, .76, .32); g.restore(); }
  g.fillStyle = c.colour; g.beginPath(); g.roundRect(x0, -w / 2, l, w, .45); g.fill();
  g.fillStyle = 'rgba(12,16,24,.8)'; g.beginPath(); g.roundRect(x0 + l * .5, -w / 2 + .22, l * .2, w - .44, .15); g.fill();
  g.beginPath(); g.roundRect(x0 + l * .14, -w / 2 + .25, l * .12, w - .5, .12); g.fill();
  if (c.me && big) { g.strokeStyle = '#fff'; g.lineWidth = big; g.beginPath(); g.arc(MID, 0, 4.2, 0, TAU); g.stroke(); }
  g.restore();
}
function trackTop(g, t) {
  line(g, t.pts, true); g.lineJoin = 'round';
  g.strokeStyle = '#d94b3f'; g.lineWidth = t.width + 2.4; g.stroke();
  g.setLineDash([3, 3]); g.strokeStyle = '#f3efe6'; g.stroke(); g.setLineDash([]);
  g.strokeStyle = ROAD; g.lineWidth = t.width; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = .3; g.setLineDash([3, 5]); g.stroke(); g.setLineDash([]);
  line(g, [t.left[0], t.right[0]]); g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.stroke();
}
function lotTop(g, s, pulse) {
  g.strokeStyle = LINE; g.lineWidth = .14; g.lineCap = 'butt';
  for (const [a, b, c, d] of s.lines) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
  const b = s.bay;
  g.save(); g.translate(b.x, b.y); g.rotate(b.h);
  g.fillStyle = `rgba(255,210,63,${.16 + .1 * pulse})`; g.fillRect(-b.l / 2, -b.w / 2, b.l, b.w);
  g.strokeStyle = GOLD; g.lineWidth = .16; g.setLineDash([.6, .4]); g.strokeRect(-b.l / 2, -b.w / 2, b.l, b.w); g.setLineDash([]);
  g.fillStyle = GOLD; g.beginPath(); g.moveTo(1.3, 0); g.lineTo(.2, -.7); g.lineTo(.2, -.25); g.lineTo(-1.2, -.25); g.lineTo(-1.2, .25); g.lineTo(.2, .25); g.lineTo(.2, .7); g.closePath(); g.fill(); // the way to face
  g.restore();
  for (const o of s.boxes) {
    if (o.t === 'car') carTop(g, { ...o, x: o.x - Math.cos(o.h) * MID, y: o.y - Math.sin(o.h) * MID, st: 0, colour: PARKED[o.c] });
    else { line(g, corners(o), true); g.fillStyle = o.t === 'cone' ? '#ff8a2b' : o.t === 'kerb' ? '#9aa0a8' : '#9a9488'; g.fill(); }
  }
}
// opts: { small } for the little map in the corner of the driver's view.
export function top(g, rect, scene, now, opts = {}) {
  const view = scene.track ? scene.track.view : scene.lot.view;
  g.save(); g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip();
  g.fillStyle = scene.track ? GRASS : LOT; g.fillRect(rect.x, rect.y, rect.w, rect.h);
  const k = fit(g, opts.small ? rect : { x: rect.x + 6, y: rect.y + 76, w: rect.w - 12, h: rect.h - 84 }, view); // clear of the buttons and the hint along the top
  if (scene.track) trackTop(g, scene.track); else lotTop(g, scene.lot, .5 + .5 * Math.sin(now / 300));
  if (opts.small) for (const c of scene.cars) { g.fillStyle = c.colour; g.beginPath(); g.arc(...middle(c), (c.me ? 4.5 : 3.5) / k, 0, TAU); g.fill(); if (c.me) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 / k; g.stroke(); } }
  else { for (const c of scene.cars) if (!c.me) carTop(g, c); for (const c of scene.cars) if (c.me) carTop(g, c, scene.track ? 1.5 / k : 0); }
  g.restore();
}

// ---- from the driver's seat ----
// The eye sits above the front of the car. A point is put on screen by how far ahead of the eye it is and how
// far to its right; anything behind the eye is cut away first.
let E = null;
const NEAR = .35;
const seen = p => { const dx = p[0] - E.x, dy = p[1] - E.y; return [dx * E.c + dy * E.s, -dx * E.s + dy * E.c, p[2] || 0]; };
function poly(g, pts, fill) {
  let v = pts.map(seen), out = [];
  for (let i = 0; i < v.length; i++) { // cut at the near plane
    const a = v[i], b = v[(i + 1) % v.length];
    if (a[0] >= NEAR) out.push(a);
    if ((a[0] >= NEAR) !== (b[0] >= NEAR)) { const t = (NEAR - a[0]) / (b[0] - a[0]); out.push([NEAR, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  if (out.length < 3) return;
  g.beginPath();
  out.forEach((p, i) => { const x = E.cx + p[1] / p[0] * E.f, y = E.hy + (E.z - p[2]) / p[0] * E.f; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.fillStyle = fill; g.fill();
}
// A box standing on the ground from height z0 to z1: the sides that face the eye, and the top if the eye is above it.
function block(g, b, z0, z1, colour) {
  const p = corners(b);
  for (let i = 0; i < 4; i++) {
    const a = p[i], c = p[(i + 1) % 4], nx = c[1] - a[1], ny = -(c[0] - a[0]); // this side's outward normal
    if ((E.x - a[0]) * nx + (E.y - a[1]) * ny <= 0) continue;
    poly(g, [[a[0], a[1], z0], [c[0], c[1], z0], [c[0], c[1], z1], [a[0], a[1], z1]], shade(colour, [.78, .62, .9, .7][i]));
  }
  if (E.z > z1) poly(g, p.map(q => [q[0], q[1], z1]), colour);
}
function carSolid(g, c, colour) {
  const [x, y] = c.t ? [c.x, c.y] : middle(c);
  block(g, { x, y, l: CAR.len, w: CAR.wid, h: c.h }, .18, .78, colour);
  block(g, { x: x - Math.cos(c.h) * .35, y: y - Math.sin(c.h) * .35, l: CAR.len * .5, w: CAR.wid - .2, h: c.h }, .78, 1.36, shade(colour, .5));
}
export function inside(g, rect, scene, me, now) {
  const c = Math.cos(me.h), s = Math.sin(me.h);
  E = { x: me.x + c * 1.7, y: me.y + s * 1.7, c, s, z: 1.2, f: Math.max(rect.w, rect.h * .9) * .62, cx: rect.x + rect.w / 2, hy: rect.y + rect.h * .4 };
  g.save(); g.beginPath(); g.rect(rect.x, rect.y, rect.w, rect.h); g.clip();
  const sky = g.createLinearGradient(0, rect.y, 0, E.hy); sky.addColorStop(0, '#5aa7e8'); sky.addColorStop(1, '#cfe6f5');
  g.fillStyle = sky; g.fillRect(rect.x, rect.y, rect.w, E.hy - rect.y);
  g.fillStyle = scene.track ? GRASS : LOT; g.fillRect(rect.x, E.hy, rect.w, rect.y + rect.h - E.hy);
  const things = []; // everything that stands up, to be drawn furthest first
  const far = (x, y) => (x - E.x) ** 2 + (y - E.y) ** 2;
  if (scene.track) {
    const t = scene.track, n = t.n;
    for (let i = 0; i < n; i++) { // the kerbs, then the road over them
      const j = (i + 1) % n, stripe = (i >> 1) & 1 ? '#d94b3f' : '#f3efe6';
      poly(g, [t.kl[i], t.kl[j], t.left[j], t.left[i]], stripe); poly(g, [t.right[i], t.right[j], t.kr[j], t.kr[i]], stripe);
    }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly(g, [t.left[i], t.left[j], t.right[j], t.right[i]], (i >> 2) & 1 ? ROAD : '#40444d'); }
    poly(g, [t.left[0], t.left[1], t.right[1], t.right[0]], '#f3efe6');
    for (let i = 0; i < n; i += 6) for (const e of [t.kl[i], t.kr[i]]) { // posts along both sides, to judge speed and distance by
      const nx = e[0] - t.pts[i][0], ny = e[1] - t.pts[i][1], d = Math.hypot(nx, ny), x = e[0] + nx / d * 2.2, y = e[1] + ny / d * 2.2;
      things.push({ d: far(x, y), draw: () => block(g, { x, y, l: .5, w: .5, h: 0 }, 0, 1.1, (i / 6) & 1 ? '#f3efe6' : '#d94b3f') });
    }
  } else {
    const lot = scene.lot, b = lot.bay;
    poly(g, corners(b), `rgba(255,210,63,${.3 + .12 * Math.sin(now / 300)})`);
    for (const [x0, y0, x1, y1] of lot.lines) {
      const d = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / d * .08, ny = (x1 - x0) / d * .08, parts = Math.ceil(d / 3);
      for (let k = 0; k < parts; k++) { // in short lengths, so a long line stays straight when part of it is behind the eye
        const a = k / parts, e = (k + 1) / parts, ax = x0 + (x1 - x0) * a, ay = y0 + (y1 - y0) * a, ex = x0 + (x1 - x0) * e, ey = y0 + (y1 - y0) * e;
        poly(g, [[ax - nx, ay - ny], [ex - nx, ey - ny], [ex + nx, ey + ny], [ax + nx, ay + ny]], LINE);
      }
    }
    for (const o of lot.boxes) things.push({ d: far(o.x, o.y), draw: () => o.t === 'car' ? carSolid(g, o, PARKED[o.c]) : block(g, o, 0, o.t === 'cone' ? .7 : o.t === 'kerb' ? .15 : 2.4, o.t === 'cone' ? '#ff8a2b' : '#8a8478') });
  }
  for (const o of scene.cars) if (!o.me) { const [x, y] = middle(o); things.push({ d: far(x, y), draw: () => { g.globalAlpha = o.ghost ? .7 : 1; carSolid(g, o, o.colour); g.globalAlpha = 1; } }); }
  things.sort((a, b) => b.d - a.d);
  for (const t of things) if (t.d < 260 * 260) t.draw();
  // the bonnet
  const w = rect.w, y1 = rect.y + rect.h, bx = E.cx, mine = scene.cars.find(o => o.me);
  g.beginPath(); g.moveTo(bx - w * .46, y1); g.quadraticCurveTo(bx - w * .36, y1 - rect.h * .085, bx, y1 - rect.h * .09); g.quadraticCurveTo(bx + w * .36, y1 - rect.h * .085, bx + w * .46, y1); g.closePath();
  g.fillStyle = shade(mine ? mine.colour : PAINT[0], .8); g.fill();
  g.restore();
}
