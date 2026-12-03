// Drawing. The ropes run away from the viewer towards the far platform; your own walker is seen from behind,
// near the bottom of the screen, and leans left and right in the plane of the screen.
import { ROPES, POST, FALL_T, windAt, gustNear, clamp } from './sim.js';

export const COLORS = ['#ff6b5e', '#3ec5ff', '#ffd166', '#c08bff'];
const INK = '#161225';
const GAP = 2.6;                // metres between ropes
const DEEP = 34;                // metres down to the ground
const SEE = 150;                // metres drawn ahead
export const ropeX = k => (k - (ROPES - 1) / 2) * GAP;

const SKY = {
  bigtop: ['#3a1730', '#b23a48', '#2a1024', '#12081a'],
  canyon: ['#5fb7e6', '#ffd9a0', '#b5562f', '#5c2616'],
  roofs: ['#2d3a73', '#ff9e7a', '#3a3350', '#16132a'],
  harbour: ['#6fc3d8', '#e9f6ee', '#2f7f9e', '#123a56'],
  falls: ['#3f8f7a', '#d8f3e4', '#2c6a5c', '#0f3330'],
  storm: ['#11131f', '#3b3f58', '#1d2030', '#07080f'],
};

export const cam = { w: 0, h: 0, dpr: 1, f: 300, hor: 0, x: 0, y: 2.7, z: -6.5 };
export function fit(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  cam.w = w; cam.h = h; cam.dpr = dpr;
  cam.f = Math.min(w * 1.45, h * .72);
  cam.hor = h * .36;
}
// A point in the world (x across, y up from the rope, z along it) to a point on screen and its scale in pixels a metre.
function at(x, y, z) {
  const dz = Math.max(.4, z - cam.z), s = cam.f / dz;
  return [cam.w / 2 + (x - cam.x) * s, cam.hor + (cam.y - y) * s, s];
}

const streaks = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), l: .05 + Math.random() * .1, v: .7 + Math.random() * .8 }));
const drops = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), v: .9 + Math.random() * .6 }));
const hash = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

function backdrop(ctx, id, t, w, h) {
  const c = SKY[id] || SKY.storm, hor = cam.hor;
  let g = ctx.createLinearGradient(0, 0, 0, hor);
  g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, hor + 1);
  // What stands on the horizon.
  ctx.fillStyle = c[2];
  if (id === 'bigtop') {
    for (let i = -6; i < 6; i++) { ctx.fillStyle = i & 1 ? 'rgba(255,236,200,.13)' : 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.moveTo(w / 2, -hor * .25); ctx.lineTo(w / 2 + i * w * .22, hor); ctx.lineTo(w / 2 + (i + 1) * w * .22, hor); ctx.fill(); }
    for (let i = 0; i < 9; i++) { ctx.fillStyle = `rgba(255,230,160,${.5 + .4 * Math.sin(t * 3 + i * 1.7)})`; ctx.beginPath(); ctx.arc(w * (i + .5) / 9, hor * (.3 + .12 * Math.sin(i * 2.4)), 2.5, 0, 7); ctx.fill(); }
  } else if (id === 'canyon') {
    for (let i = 0; i < 7; i++) { const x = w * (i / 6 - .1) + hash(i) * 30, bw = w * (.12 + hash(i + 9) * .14), bh = hor * (.12 + hash(i + 3) * .25) * (Math.abs(i - 3) / 3 + .25); ctx.fillStyle = i & 1 ? c[2] : '#c96a3c'; ctx.beginPath(); ctx.moveTo(x - bw * .6, hor); ctx.lineTo(x - bw * .45, hor - bh); ctx.lineTo(x + bw * .45, hor - bh); ctx.lineTo(x + bw * .6, hor); ctx.fill(); }
  } else if (id === 'roofs') {
    for (let i = 0; i < 22; i++) { const x = w * i / 21, bh = hor * (.08 + hash(i) * .3); ctx.fillStyle = c[2]; ctx.fillRect(x - w / 40, hor - bh, w / 19, bh); ctx.fillStyle = 'rgba(255,214,130,.75)'; for (let k = 0; k < 3; k++) if (hash(i * 7 + k) > .45) ctx.fillRect(x - w / 60 + k * w / 90, hor - bh + 6 + hash(i + k) * bh * .5, 2.5, 3.5); }
  } else if (id === 'harbour') {
    ctx.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 4; i++) { const x = ((hash(i) + t * .004 * (i + 1)) % 1.2 - .1) * w, y = hor * (.2 + hash(i + 5) * .4); ctx.beginPath(); ctx.ellipse(x, y, 46, 11, 0, 0, 7); ctx.ellipse(x + 26, y - 8, 30, 12, 0, 0, 7); ctx.fill(); }
    ctx.strokeStyle = c[3]; ctx.lineWidth = 2; for (let i = 0; i < 8; i++) { const x = w * (hash(i + 20) * 1.1 - .05), mh = hor * (.12 + hash(i + 31) * .2); ctx.beginPath(); ctx.moveTo(x, hor); ctx.lineTo(x, hor - mh); ctx.moveTo(x - mh * .25, hor - mh * .7); ctx.lineTo(x + mh * .25, hor - mh * .7); ctx.stroke(); }
  } else if (id === 'falls') {
    ctx.fillStyle = c[2]; ctx.fillRect(0, hor * .45, w, hor * .55);
    for (let i = 0; i < 16; i++) { const x = w * (.2 + .6 * hash(i + 40)), o = (t * (.5 + hash(i)) + hash(i + 2)) % 1; ctx.fillStyle = `rgba(255,255,255,${.25 + .3 * hash(i + 7)})`; ctx.fillRect(x, hor * (.45 + .55 * o), 3 + hash(i) * 5, hor * .12); }
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(w * .18, hor * .45, w * .64, hor * .55);
  } else {
    for (let i = 0; i < 7; i++) { const x = ((hash(i + 50) + t * .01 * (1 + hash(i))) % 1.3 - .15) * w, y = hor * (.1 + hash(i + 55) * .6); ctx.fillStyle = `rgba(${60 + i * 6},${64 + i * 6},${90 + i * 6},.55)`; ctx.beginPath(); ctx.ellipse(x, y, 90, 22, 0, 0, 7); ctx.ellipse(x + 50, y - 12, 60, 24, 0, 0, 7); ctx.fill(); }
    const fl = (t * .37) % 1; if (fl < .04 || (fl > .08 && fl < .1)) { ctx.fillStyle = 'rgba(220,225,255,.28)'; ctx.fillRect(0, 0, w, h); }
  }
  g = ctx.createLinearGradient(0, hor, 0, h);
  g.addColorStop(0, c[2]); g.addColorStop(1, c[3]);
  ctx.fillStyle = g; ctx.fillRect(0, hor, w, h - hor);
}

function figure(ctx, x, y, s, w, k, mine, t) {
  const col = COLORS[k % COLORS.length], falling = w.st === 'fall', p = falling ? 1 - clamp(w.ft / FALL_T, 0, 1) : 0;
  if (falling && p > .45) return;
  const moving = w.st === 'walk' && w.v > .3, crouch = w.st === 'walk' && !moving && !w.pre ? .82 : 1, sw = moving ? Math.sin(w.d * 4.5) : 0;
  ctx.save();
  ctx.translate(x, y + (falling ? p * p * cam.h * 3.2 : 0));
  ctx.rotate(falling ? w.fs * (.7 + p * 5) : w.th * .66);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const u = s * crouch, hip = -.82 * u, sh = -1.42 * u, lw = Math.max(1.5, .11 * s);
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.9;
  const legs = () => { ctx.beginPath(); ctx.moveTo(-.1 * s, hip); ctx.lineTo(-.05 * s - sw * .03 * s, -.02 * s - Math.max(0, sw) * .1 * s); ctx.moveTo(.1 * s, hip); ctx.lineTo(.05 * s + sw * .03 * s, -.02 * s - Math.max(0, -sw) * .1 * s); ctx.stroke(); };
  legs(); ctx.strokeStyle = '#2b2440'; ctx.lineWidth = lw; legs();
  // The pole, with a bird on one end if one has landed.
  const py = -1.05 * u, pl = 1.75 * s * (1 + .12 * ((w.perks && w.perks.pole) || 0));
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.5; ctx.beginPath(); ctx.moveTo(-pl, py + .04 * s); ctx.quadraticCurveTo(0, py - .05 * s, pl, py + .04 * s); ctx.stroke();
  ctx.strokeStyle = '#f4e3b5'; ctx.lineWidth = lw * .7; ctx.stroke();
  if (w.bird) bird(ctx, w.bird * pl * .94, py - .06 * s, s * .9, t, true);
  ctx.fillStyle = col; ctx.strokeStyle = INK; ctx.lineWidth = lw * .8;
  ctx.beginPath(); ctx.roundRect(-.2 * s, sh, .4 * s, hip - sh + .06 * s, .1 * s); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = lw * 1.7; const arms = () => { ctx.beginPath(); ctx.moveTo(-.2 * s, sh + .1 * s); ctx.lineTo(-.42 * s, py); ctx.moveTo(.2 * s, sh + .1 * s); ctx.lineTo(.42 * s, py); ctx.stroke(); };
  arms(); ctx.strokeStyle = col; ctx.lineWidth = lw * .9; arms();
  ctx.fillStyle = '#f0c9a0'; ctx.strokeStyle = INK; ctx.lineWidth = lw * .8; ctx.beginPath(); ctx.arc(0, sh - .2 * s, .17 * s, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(0, sh - .22 * s, .175 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  if (w.st === 'done') { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(0, sh - .5 * s); ctx.lineTo(0, sh - .75 * s - .05 * s * Math.sin(t * 9)); ctx.stroke(); }
  ctx.restore();
  if (!mine && w.name && s > 9 && !falling) {
    ctx.font = `700 ${clamp(s * .3, 10, 15)}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.strokeText(w.name, x, y - 2.05 * s); ctx.fillStyle = col; ctx.fillText(w.name, x, y - 2.05 * s);
  }
}
function bird(ctx, x, y, s, t, sitting) {
  const fl = sitting ? .15 : Math.sin(t * 11 + x) * .5;
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, .07 * s); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(x, y - .1 * s, .15 * s, .1 * s, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x + .12 * s, y - .2 * s, .07 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.moveTo(x + .18 * s, y - .22 * s); ctx.lineTo(x + .28 * s, y - .19 * s); ctx.lineTo(x + .18 * s, y - .16 * s); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - .32 * s, y - (.2 + fl * .3) * s); ctx.quadraticCurveTo(x - .14 * s, y - .28 * s, x, y - .12 * s); ctx.quadraticCurveTo(x + .1 * s, y - .28 * s, x + .3 * s, y - (.22 + fl * .3) * s); ctx.stroke();
}

// view: { C, t, me, walkers: [{ d, th, st, ft, fs, v, bird (-1, 0, 1), name, perks, pre }], ptr }
export function draw(ctx, view, dt) {
  const { C, t, walkers } = view, me = walkers[view.me] || walkers[0], w = cam.w, h = cam.h;
  ctx.setTransform(cam.dpr, 0, 0, cam.dpr, 0, 0);
  // The camera stays behind your walker; when they fall it waits, then glides back to the post.
  const tz = (me.st === 'fall' ? (me.ft < FALL_T * .45 ? me.back : me.d) : me.d) - 6.5, tx = ropeX(view.me) * .86;
  const k = view.snap ? 1 : Math.min(1, dt * 7);
  cam.z += (tz - cam.z) * k; cam.x += (tx - cam.x) * k;
  backdrop(ctx, C.venue.id, t, w, h);
  const wind = windAt(C, t), near = cam.z + .7, far = Math.min(C.L, cam.z + SEE), edge = ropeX(ROPES - 1) + 2.2;

  // The ground far below slides by.
  ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1;
  for (let z = Math.ceil(near / 10) * 10; z < cam.z + 170; z += 10) { const y = at(0, -DEEP, z)[1]; ctx.globalAlpha = clamp(1.2 - (z - cam.z) / 150, 0, 1); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.globalAlpha = 1;

  // The far platform and its banner.
  if (C.L - cam.z < SEE + 60) {
    const [x0, y0, s] = at(-edge, 0, C.L), x1 = at(edge, 0, C.L)[0];
    ctx.fillStyle = 'rgba(22,18,37,.6)'; ctx.fillRect(x0, y0, x1 - x0, DEEP * s);
    ctx.fillStyle = '#f4e3b5'; ctx.fillRect(x0, y0 - .12 * s, x1 - x0, .24 * s);
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, .12 * s); ctx.beginPath(); ctx.moveTo(x0 + .2 * s, y0); ctx.lineTo(x0 + .2 * s, y0 - 4.2 * s); ctx.lineTo(x1 - .2 * s, y0 - 4.2 * s); ctx.lineTo(x1 - .2 * s, y0); ctx.stroke();
    for (let i = 0; i < 12; i++) { ctx.fillStyle = COLORS[i % 4]; const bx = x0 + .2 * s + (x1 - x0 - .4 * s) * i / 12, bw = (x1 - x0 - .4 * s) / 12; ctx.beginPath(); ctx.moveTo(bx, y0 - 4.2 * s); ctx.lineTo(bx + bw, y0 - 4.2 * s); ctx.lineTo(bx + bw / 2, y0 - 3.6 * s); ctx.fill(); }
  }

  // Posts: two masts and a wire of pennants across, with the distance on the left one.
  for (let z = Math.floor(far / POST) * POST; z > near && z > 0; z -= POST) {
    if (z >= C.L) continue;
    const [xl, y0, s] = at(-edge, 0, z), xr = at(edge, 0, z)[0], top = y0 - 3.4 * s, a = clamp(1.4 - (z - cam.z) / SEE * 1.4, 0, 1);
    ctx.globalAlpha = a; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, .16 * s);
    ctx.beginPath(); ctx.moveTo(xl, cam.h + 40); ctx.lineTo(xl, top); ctx.moveTo(xr, cam.h + 40); ctx.lineTo(xr, top); ctx.stroke();
    ctx.lineWidth = Math.max(.6, .03 * s); ctx.beginPath(); ctx.moveTo(xl, top + .2 * s); ctx.quadraticCurveTo((xl + xr) / 2, top + .7 * s, xr, top + .2 * s); ctx.stroke();
    for (let i = 1; i < 8; i++) {
      const f = i / 8, px = xl + (xr - xl) * f, py = top + .2 * s + .5 * s * (1 - (2 * f - 1) ** 2), fl = clamp(wind * .35, -1, 1) + .08 * Math.sin(t * 6 + i);
      ctx.fillStyle = COLORS[i % 4]; ctx.beginPath(); ctx.moveTo(px - .14 * s, py); ctx.lineTo(px + .14 * s, py); ctx.lineTo(px + fl * .5 * s, py + .42 * s * (1 - Math.abs(fl) * .5)); ctx.fill();
    }
    if (s > 7) { ctx.font = `800 ${clamp(s * .5, 9, 22)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(z + ' m', xl, top - .25 * s); }
    ctx.globalAlpha = 1;
  }

  // The ropes. A slack stretch is striped and sways.
  for (let r = 0; r < ROPES; r++) {
    const x0 = ropeX(r), mine = r === view.me;
    for (let z = Math.max(near, -3), i = 0; z < far; i++) {
      const z2 = Math.min(far, z + (z - cam.z < 30 ? 1.5 : 5)), zs = slackFor(C, (z + z2) / 2);
      const sway = (q, zz) => q ? .28 * Math.sin(q.f * t + zz * .45) * Math.sin(Math.PI * (zz - q.d0) / (q.d1 - q.d0)) : 0;
      const a = at(x0 + sway(zs, z), 0, z), b = at(x0 + sway(zs, z2), 0, z2);
      ctx.strokeStyle = zs ? (Math.floor(z / 1.5) & 1 ? '#ff5d73' : '#fff3c4') : mine ? '#fff3c4' : 'rgba(255,243,196,.6)';
      ctx.lineWidth = Math.max(1, (zs ? .075 : .05) * (a[2] + b[2]) / 2);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      z = z2;
    }
  }
  // The platform everyone starts from.
  if (cam.z < 0) { const a = at(-edge, 0, 0), b = at(edge, 0, 0); ctx.fillStyle = '#4a3a5e'; ctx.fillRect(0, a[1], w, h - a[1]); ctx.fillStyle = '#f4e3b5'; ctx.fillRect(0, a[1] - 2, w, 4); }

  // Birds waiting ahead, then the walkers, farthest first.
  const things = [];
  walkers.forEach((p, r) => {
    for (const b of C.birds) if (b.d > p.d + .2 && b.d > near + 1 && b.d < far) things.push({ z: b.d, bird: b, r });
    if (p.d > near + .3) things.push({ z: p.d, p, r });
  });
  things.sort((a, b) => b.z - a.z);
  for (const o of things) {
    if (o.bird) { const [x, y, s] = at(ropeX(o.r) + o.bird.s * 1.5, 1.05 + .12 * Math.sin(t * 3 + o.z), o.z); ctx.globalAlpha = clamp(1.6 - (o.z - cam.z) / SEE * 1.8, 0, o.r === view.me ? 1 : .55); bird(ctx, x, y, s, t, false); ctx.globalAlpha = 1; }
    else { const zs = o.p.st === 'walk' ? slackFor(C, o.p.d) : null, sway = zs ? .28 * Math.sin(zs.f * t + o.p.d * .45) * Math.sin(Math.PI * (o.p.d - zs.d0) / (zs.d1 - zs.d0)) : 0, [x, y, s] = at(ropeX(o.r) + sway, 0, o.z); figure(ctx, x, y, s, o.p, o.r, o.r === view.me, t); }
  }

  // Wind: streaks while it blows, big arrows just before.
  const g = gustNear(C, t), rain = C.venue.id === 'storm';
  if (rain) { ctx.strokeStyle = 'rgba(190,205,255,.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); for (const d of drops) { d.y = (d.y + d.v * dt * 1.6) % 1; d.x = (d.x + wind * dt * .25 + 1) % 1; ctx.moveTo(d.x * w, d.y * h); ctx.lineTo(d.x * w - wind * 6, d.y * h - 16); } ctx.stroke(); }
  if (Math.abs(wind) > .05) {
    ctx.strokeStyle = `rgba(255,255,255,${clamp(Math.abs(wind) * .22, 0, .5)})`; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
    for (const s of streaks) { s.x = (s.x + wind * s.v * dt * .9 + 1) % 1; ctx.moveTo(s.x * w, s.y * h); ctx.lineTo((s.x - Math.sign(wind) * s.l) * w, s.y * h); }
    ctx.stroke();
  }
  if (g && t < g.t0 + g.dur * .5 && me.st === 'walk') {
    const coming = t < g.t0, a = coming ? .55 + .45 * Math.sin(t * 18) : .9 * (1 - (t - g.t0) / (g.dur * .5));
    ctx.globalAlpha = clamp(a, 0, 1); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    const y = cam.hor * .62, sz = Math.min(26, w * .06) * (g.str > 2 ? 1.25 : 1);
    for (let i = 0; i < 3; i++) { const x = w / 2 + g.dir * (i - 1) * sz * 1.5 + (coming ? 0 : g.dir * (t - g.t0) * 80); ctx.beginPath(); ctx.moveTo(x - g.dir * sz * .5, y - sz); ctx.lineTo(x + g.dir * sz * .5, y); ctx.lineTo(x - g.dir * sz * .5, y + sz); ctx.stroke(); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  // Close to falling, the edges of the screen redden on the side you are leaning to.
  const lean = me.st === 'walk' ? Math.abs(me.th) : 0;
  if (lean > .55) {
    const gr = ctx.createLinearGradient(me.th < 0 ? 0 : w, 0, me.th < 0 ? w * .45 : w * .55, 0);
    gr.addColorStop(0, `rgba(255,60,70,${clamp((lean - .55) * 1.6, 0, .6)})`); gr.addColorStop(1, 'rgba(255,60,70,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  }

  // Where your thumb is against where it went down.
  const p = view.ptr;
  if (p) {
    ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(p.x0 - p.R, p.y); ctx.lineTo(p.x0 + p.R, p.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x0, p.y - 10); ctx.lineTo(p.x0, p.y + 10); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x0 + p.u * p.R, p.y, 13, 0, 7); ctx.fill(); ctx.stroke();
  }
}
function slackFor(C, d) { for (const z of C.slack) { if (d < z.d0) return null; if (d < z.d1) return z; } return null; }
