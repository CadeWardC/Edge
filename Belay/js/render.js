// Drawing. It draws a "view": the simulation itself on the device that runs it, or the same shape rebuilt
// from snapshots on the others.
import { W, ROW, CAMP_ROWS, G, T_CRUMBLE, T_ICE, T_SPRING, T_MOVE, SPRING, FLOW_MAX, P_RUBY, P_CHALK, P_FLARE, VENT_H, VENT_W, isCpu, holdX, mulberry, mix } from './sim.js';

export const COLORS = ['#ff8a3d', '#3ec5ff', '#b9e34b', '#ff7ab8'];
const INK = '#1a1420';

// The rock changes as the wall gets higher: sandstone, granite, blue ice, then the dark below the summit.
const ZONES = [
  { r: 0, wall: [184, 116, 78], dark: [120, 66, 48], hold: [240, 208, 164] },
  { r: 32, wall: [116, 124, 134], dark: [70, 78, 90], hold: [214, 222, 228] },
  { r: 72, wall: [78, 112, 148], dark: [44, 70, 104], hold: [222, 240, 250] },
  { r: 120, wall: [62, 54, 104], dark: [34, 28, 64], hold: [226, 216, 250] },
];
const mixc = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function zone(r) {
  let i = 0;
  while (i < ZONES.length - 2 && r >= ZONES[i + 1].r) i++;
  const a = ZONES[i], b = ZONES[i + 1], t = Math.max(0, Math.min(1, (r - a.r) / (b.r - a.r)));
  const e = t * t * (3 - 2 * t);
  return { wall: mixc(a.wall, b.wall, e), dark: mixc(a.dark, b.dark, e), hold: mixc(a.hold, b.hold, e) };
}

const deco = new Map();
function rowDeco(seed, r) {
  const key = seed + ':' + r;
  let d = deco.get(key);
  if (d) return d;
  const rnd = mulberry(mix(seed, r * 7 + 3));
  d = { blobs: [], cracks: [] };
  for (let i = 0; i < 2; i++) d.blobs.push([rnd() * W, r * ROW + rnd() * ROW, 60 + rnd() * 120, 14 + rnd() * 26, rnd() < .5]);
  if (rnd() < .7) {
    let x = rnd() * W, y = r * ROW + rnd() * ROW; const pts = [[x, y]];
    for (let i = 0; i < 4; i++) { x += (rnd() - .5) * 70; y -= 14 + rnd() * 26; pts.push([x, y]); }
    d.cracks.push(pts);
  }
  if (deco.size > 400) deco.clear();
  deco.set(key, d);
  return d;
}

const parts = [];
export function burst(x, y, color, n = 8, speed = 160) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (.3 + Math.random() * .7); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 60, life: .5 + Math.random() * .3, color, r: 2 + Math.random() * 3 }); }
}
const pops = [];
// Words that float up from a point on the wall; with `say`, in a speech bubble (what a computer climber calls out).
export function pop(x, y, text, color = '#fff', say = false) { pops.push({ x, y, text, color, say, life: say ? 1.8 : text.length > 8 ? 1.5 : .9 }); }
const snow = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), v: .15 + Math.random() * .3, s: 1 + Math.random() * 2 }));

export const cam = { y: 120, sc: 1, ox: 0, w: 0, h: 0 };
export function fit(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  cam.w = w; cam.h = h; cam.dpr = dpr;
  cam.sc = Math.min(w / W, h / 760);
  cam.ox = (w - W * cam.sc) / 2;
}
export const sx = x => cam.ox + x * cam.sc;
export const sy = y => cam.h * .6 - (y - cam.y) * cam.sc;

// ui: { aims: [{ i, dx, dy, power, air }], mine: [climber indexes], dt, quiet }
export function draw(ctx, v, world, ui) {
  const { w, h, sc, dpr } = cam, cs = v.climbers, dt = ui.dt;
  let mid = 0;
  for (const c of cs) mid += c.y;
  mid = cs.length ? mid / cs.length : cam.y;
  cam.y += (mid + 40 - cam.y) * Math.min(1, dt * 5);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const top = cam.y + (h * .6) / sc, bot = cam.y - (h * .4) / sc, z = zone(cam.y / ROW);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, rgb(zone(top / ROW).wall)); g.addColorStop(1, rgb(zone(bot / ROW).wall));
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

  const rA = Math.floor(bot / ROW) - 1, rB = Math.ceil(top / ROW) + 1;
  for (let r = rA; r <= rB; r++) {
    const d = rowDeco(world.seed, r);
    for (const [x, y, rx, ry, light] of d.blobs) {
      ctx.fillStyle = light ? 'rgba(255,255,255,.045)' : rgb(z.dark, .16);
      ctx.beginPath(); ctx.ellipse(sx(x), sy(y), rx * sc, ry * sc, 0, 0, 6.283); ctx.fill();
    }
    ctx.strokeStyle = rgb(z.dark, .45); ctx.lineWidth = Math.max(1, 2 * sc); ctx.lineJoin = 'round';
    for (const pts of d.cracks) { ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))); ctx.stroke(); }
  }
  // Beyond the wall's edges the rock falls away into shadow.
  if (cam.ox > 0) {
    for (const [x0, x1] of [[0, cam.ox], [w - cam.ox, w]]) {
      const e = ctx.createLinearGradient(x0 ? x0 : x1, 0, x0 ? x1 : x0, 0);
      e.addColorStop(0, 'rgba(8,6,16,.25)'); e.addColorStop(1, 'rgba(8,6,16,.85)');
      ctx.fillStyle = e; ctx.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), h);
    }
  }

  // Updrafts: a pale column with streaks of air rising through it.
  for (let r = rA - 4; r <= rB; r++) {
    const u = r >= 0 && world.row(r).vent;
    if (!u) continue;
    const x0 = sx(u.x - VENT_W / 2), ww = VENT_W * sc, yT = sy(u.y + VENT_H), hh = VENT_H * sc;
    const ug = ctx.createLinearGradient(0, yT, 0, yT + hh);
    ug.addColorStop(0, 'rgba(200,240,255,0)'); ug.addColorStop(.25, 'rgba(200,240,255,.2)'); ug.addColorStop(1, 'rgba(200,240,255,.3)');
    ctx.fillStyle = ug; ctx.fillRect(x0, yT, ww, hh);
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = Math.max(1.5, 2.5 * sc); ctx.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      const f = ((v.t * .9 + k * .37 + r * .11) % 1 + 1) % 1, px = u.x + (((k * 53 + r * 17) % 60) - 30) * 1.1, py = u.y + f * VENT_H;
      ctx.globalAlpha = Math.sin(f * Math.PI);
      ctx.beginPath(); ctx.moveTo(sx(px), sy(py)); ctx.lineTo(sx(px), sy(py + 26)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // chevrons at the foot, so it reads as "up" even in a still picture
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineJoin = 'round';
    for (let k = 0; k < 2; k++) { const cy = sy(u.y + 14 + k * 16); ctx.beginPath(); ctx.moveTo(sx(u.x - 14), cy + 8 * sc); ctx.lineTo(sx(u.x), cy); ctx.lineTo(sx(u.x + 14), cy + 8 * sc); ctx.stroke(); }
  }

  // Ledges and holds.
  for (let r = Math.max(0, rA); r <= rB; r++) {
    const hs = world.row(r);
    if (r % CAMP_ROWS === 0) {
      const y = sy(r * ROW), done = r / CAMP_ROWS <= v.campsDone;
      ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(sx(8), y + 4 * sc, (W - 16) * sc, 16 * sc);
      ctx.fillStyle = rgb(mixc(z.hold, [255, 240, 200], .3)); rr(ctx, sx(8), y - 6 * sc, (W - 16) * sc, 16 * sc, 6 * sc); ctx.fill();
      ctx.fillStyle = done ? 'rgba(255,255,255,.35)' : '#ffd166';
      ctx.font = `700 ${Math.round(13 * sc + 4)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      if (r) ctx.fillText(`CAMP ${r / CAMP_ROWS}  ·  ${r * ROW / 40} m`, sx(W / 2), y - 12 * sc);
      continue;
    }
    if (hs.gem && !v.taken.has(r)) {
      const k = hs.gem.k, x = sx(hs.gem.x), y = sy(hs.gem.y) + Math.sin(v.t * 3 + r) * 3 * sc, R = (k === P_RUBY ? 12 : 10) * sc, wd = R * (.55 + .45 * Math.abs(Math.cos(v.t * 2.2 + r)));
      const col = k === P_RUBY ? '#ff5d8f' : k === P_CHALK ? '#ffffff' : k === P_FLARE ? '#ff8a3d' : '#ffd166';
      ctx.fillStyle = col; ctx.globalAlpha = .22; ctx.beginPath(); ctx.arc(x, y, R * 2, 0, 6.283); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, 2 * sc);
      if (k === P_CHALK) {
        // a chalk ball: a white bag with a puff of dust
        ctx.beginPath(); ctx.arc(x, y, R, 0, 6.283); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        for (let j = 0; j < 3; j++) { const a = v.t * 2 + j * 2.1; ctx.beginPath(); ctx.arc(x + Math.cos(a) * R * 1.5, y - R * .4 + Math.sin(a) * R * .8, R * .28, 0, 6.283); ctx.fill(); }
        ctx.fillStyle = INK; ctx.fillRect(x - R * .5, y - R * .12, R, R * .24);
      } else if (k === P_FLARE) {
        // a flare: a stick with a flame that flickers
        ctx.fillStyle = '#e0483a'; rr(ctx, x - R * .35, y - R * .5, R * .7, R * 1.7, R * .2); ctx.fill(); ctx.stroke();
        const fl = 1 + .25 * Math.sin(v.t * 18 + r);
        ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(x - R * .5, y - R * .5); ctx.quadraticCurveTo(x, y - R * 2.4 * fl, x + R * .5, y - R * .5); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.moveTo(x, y - R * 1.25); ctx.lineTo(x + wd, y); ctx.lineTo(x, y + R * 1.25); ctx.lineTo(x - wd, y); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.moveTo(x, y - R * 1.25); ctx.lineTo(x + wd * .45, y - R * .2); ctx.lineTo(x - wd * .3, y - R * .1); ctx.closePath(); ctx.fill();
      }
    }
    for (const o of hs) {
      if (v.broken.has(o.id)) continue;
      const x = sx(holdX(o, v.t)), y = sy(o.y), R = 13 * sc, left = v.crumble.get(o.id);
      if (o.t === T_MOVE) {
        ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = Math.max(2, 5 * sc); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(sx(o.x - o.a), y); ctx.lineTo(sx(o.x + o.a), y); ctx.stroke();
      }
      const shake = left != null ? Math.sin(v.t * 60 + o.id) * 2 * sc : 0;
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + 2 * sc, y + 5 * sc, R * 1.15, R * .8, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = o.t === T_ICE ? '#6fdcff' : o.t === T_SPRING ? '#8be36b' : o.t === T_MOVE ? '#d9b8ff' : o.t === T_CRUMBLE ? rgb(mixc(z.hold, [196, 112, 82], .55)) : rgb(z.hold);
      ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, 2 * sc);
      ctx.beginPath();
      // Ice is a hard-edged shard, so it reads as different from rock by shape as well as colour.
      if (o.t === T_ICE) { ctx.moveTo(x - R * 1.3, y); ctx.lineTo(x - R * .2, y - R); ctx.lineTo(x + R * 1.3, y - R * .2); ctx.lineTo(x + R * .3, y + R); ctx.closePath(); }
      else ctx.ellipse(x + shake, y, R * 1.15, R * .82, ((o.id * 37) % 60 - 30) / 100, 0, 6.283);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(x + shake - R * .3, y - R * .28, R * .42, R * .2, -.3, 0, 6.283); ctx.fill();
      if (o.t === T_SPRING) {
        ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, 2 * sc);
        ctx.beginPath(); ctx.moveTo(x - R * .5, y + R * .15); ctx.lineTo(x, y - R * .4); ctx.lineTo(x + R * .5, y + R * .15); ctx.stroke();
      }
      if (o.t === T_MOVE) {
        ctx.fillStyle = INK;
        for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + d * R * .75, y); ctx.lineTo(x + d * R * .3, y - R * .35); ctx.lineTo(x + d * R * .3, y + R * .35); ctx.closePath(); ctx.fill(); }
      }
      if (o.t === T_CRUMBLE) {
        ctx.strokeStyle = 'rgba(40,16,10,.8)'; ctx.lineWidth = Math.max(1, 1.5 * sc);
        ctx.beginPath(); ctx.moveTo(x + shake - R * .6, y - R * .2); ctx.lineTo(x + shake - R * .1, y + R * .1); ctx.lineTo(x + shake + R * .1, y - R * .3); ctx.lineTo(x + shake + R * .6, y + R * .25); ctx.stroke();
      }
    }
  }

  // Reach rings for a climber in the air with the thumb down, so it is clear what would be caught.
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c.hold >= 0 || !c.reach) continue;
    ctx.strokeStyle = COLORS[c.col] + 'aa'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(sx(c.x), sy(c.y), v.reachR * sc, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
  }

  // Rope, then climbers. A climber on a hold hangs just below it.
  const body = c => [sx(c.x), sy(c.y) + (c.hold >= 0 ? 17 * sc : 0)];
  ctx.lineCap = 'round';
  for (let i = 0; i < cs.length - 1; i++) {
    const [ax, ay] = body(cs[i]), [bx, by] = body(cs[i + 1]), d = Math.hypot(bx - ax, by - ay) / sc;
    const sag = Math.sqrt(Math.max(0, v.L * v.L - d * d)) * .3 * sc, taut = d > v.L * .97;
    for (const [col, lw] of [[INK, 5.5], [taut ? '#fff3c4' : '#e9dcc0', 3]]) {
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, lw * sc);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag * 2, bx, by); ctx.stroke();
    }
  }
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], [x, y] = body(c), R = 15 * sc, col = COLORS[c.col], on = c.hold >= 0;
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2, 5 * sc);
    const hx = sx(c.x), hy = sy(c.y), sw = on ? 0 : Math.sin(v.t * 14 + i) * 5 * sc;
    // arms and legs
    ctx.beginPath();
    if (on) { ctx.moveTo(x - R * .6, y - R * .3); ctx.lineTo(hx - 3 * sc, hy); ctx.moveTo(x + R * .6, y - R * .3); ctx.lineTo(hx + 3 * sc, hy); }
    else { ctx.moveTo(x - R * .7, y - R * .2); ctx.lineTo(x - R * 1.5, y - R * 1.1 + sw); ctx.moveTo(x + R * .7, y - R * .2); ctx.lineTo(x + R * 1.5, y - R * 1.1 - sw); }
    ctx.moveTo(x - R * .4, y + R * .7); ctx.lineTo(x - R * .7, y + R * 1.6 - sw); ctx.moveTo(x + R * .4, y + R * .7); ctx.lineTo(x + R * .7, y + R * 1.6 + sw);
    ctx.stroke();
    ctx.fillStyle = col; ctx.lineWidth = Math.max(1.5, 2.5 * sc);
    ctx.beginPath(); ctx.arc(x, y, R, 0, 6.283); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.arc(x - R * .3, y - R * .35, R * .38, 0, 6.283); ctx.fill();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x - R * .32, y - R * .05, R * .15, 0, 6.283); ctx.arc(x + R * .32, y - R * .05, R * .15, 0, 6.283); ctx.fill();
    // strength, shown once it is being used up
    const f = c.st / v.stMax;
    if (f < .995) {
      const low = f < .3 && Math.sin(v.t * 16) > 0;
      ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = Math.max(2.5, 4.5 * sc);
      ctx.beginPath(); ctx.arc(x, y, R + 7 * sc, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = low ? '#fff' : f > .6 ? '#8be36b' : f > .3 ? '#ffd166' : '#ff5d5d'; ctx.lineWidth = Math.max(2, 3.2 * sc);
      ctx.beginPath(); ctx.arc(x, y, R + 7 * sc, -Math.PI / 2, -Math.PI / 2 + 6.283 * f); ctx.stroke();
    }
    // flow: one spark for each clean catch in a row
    for (let k = 0; k < (c.flow || 0); k++) {
      const a = -Math.PI / 2 + (k - (c.flow - 1) / 2) * .42, fr = R + 15 * sc;
      ctx.fillStyle = c.flow >= FLOW_MAX ? '#fff' : '#ffd166'; ctx.strokeStyle = INK; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * fr, y + Math.sin(a) * fr, Math.max(2, 3 * sc), 0, 6.283); ctx.fill(); ctx.stroke();
    }
    // A computer climber wears a headlamp, so it is plain which climbers are people.
    if (isCpu(c.owner)) {
      ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, 2.5 * sc);
      ctx.beginPath(); ctx.arc(x, y, R, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.fillStyle = '#fff6b0'; ctx.beginPath(); ctx.arc(x, y - R * .86, R * .26, 0, 6.283); ctx.fill(); ctx.stroke();
    }
    if (ui.labels && ui.labels[i]) {
      ctx.font = `800 ${Math.round(11 * sc + 5)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineJoin = 'round';
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeText(ui.labels[i], x, y - R - 22 * sc);
      ctx.fillStyle = '#fff'; ctx.fillText(ui.labels[i], x, y - R - 22 * sc);
    }
  }

  // Aim: where a jump would go if the rope were not in the way.
  for (const a of ui.aims) {
    const c = cs[a.i];
    if (!c || a.power <= 0) continue;
    const speed = (a.air ? 330 : v.jump * (1 + .03 * (c.flow || 0)) * (c.hold >= 0 && world.hold(c.hold).t === T_SPRING ? SPRING : 1)) * a.power, vx = a.dx * speed, vy = a.dy * speed;
    ctx.fillStyle = '#fff';
    for (let k = 1; k <= 9; k++) {
      const t = k * .055, px = c.x + vx * t, py = c.y + vy * t - (a.air ? 0 : G * t * t / 2);
      ctx.globalAlpha = 1 - k * .09; ctx.beginPath(); ctx.arc(sx(px), sy(py), Math.max(2, 3.4 * sc), 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  for (const o of v.rocks) {
    const x = sx(o.x), y = sy(o.y);
    if (y < -20) {
      ctx.fillStyle = '#ff5d5d'; ctx.beginPath(); ctx.moveTo(x, 54); ctx.lineTo(x - 13, 76); ctx.lineTo(x + 13, 76); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '800 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', x, 68);
      continue;
    }
    ctx.fillStyle = '#4a4350'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, 2.5 * sc);
    ctx.beginPath();
    for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + o.y * .01, R = (15 + (k % 3) * 3) * sc; k ? ctx.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R) : ctx.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy -= 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), p.r * sc, 0, 6.283); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; }
    p.y += (p.say ? 14 : 50) * dt;
    ctx.globalAlpha = Math.min(1, p.life * 2.5); ctx.font = `800 ${Math.round((p.say ? 10 : 13) * sc + 6)}px system-ui, sans-serif`;
    // Kept on the screen, however near the edge of the wall it started.
    const tw = ctx.measureText(p.text).width, px = Math.max(tw / 2 + 12, Math.min(w - tw / 2 - 12, sx(p.x))), py = sy(p.y);
    if (p.say) {
      const bh = 13 * sc + 16;
      ctx.fillStyle = '#fff6e6'; ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
      rr(ctx, px - tw / 2 - 9, py - bh / 2, tw + 18, bh, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.fillText(p.text, px, py + 1);
      continue;
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.strokeText(p.text, px, py); ctx.fillStyle = p.color; ctx.fillText(p.text, px, py);
  }
  ctx.globalAlpha = 1;

  // Wind: streaks across the wall, faint while it is only announced.
  if (v.wind && v.t > v.wind.t0 - 1 && v.t < v.wind.t0 + v.wind.dur) {
    const blowing = v.t >= v.wind.t0;
    ctx.strokeStyle = `rgba(255,255,255,${blowing ? .5 : .2})`; ctx.lineWidth = 2;
    for (let k = 0; k < 14; k++) {
      const yy = ((k * 97 + 31) % 100) / 100 * h, len = 50 + (k % 4) * 30;
      const xx = (((v.t * (blowing ? 900 : 200) * v.wind.dir + k * 173) % (w + 200)) + (w + 200)) % (w + 200) - 100;
      ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx + len * v.wind.dir, yy); ctx.stroke();
    }
  }

  // The storm: a white wall of cloud coming up from below.
  const fy = sy(v.stormY);
  if (fy < h + 80) {
    const f = ctx.createLinearGradient(0, fy - 90 * sc, 0, fy + 60 * sc);
    f.addColorStop(0, 'rgba(236,244,252,0)'); f.addColorStop(.6, 'rgba(236,244,252,.8)'); f.addColorStop(1, 'rgba(244,249,255,.98)');
    ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w + 24; x += 24) ctx.lineTo(x, fy - 90 * sc + Math.sin(x * .02 + v.t * 1.6) * 12 * sc + Math.sin(x * .053 - v.t * 2.3) * 7 * sc);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  }
  const near = Math.max(0, Math.min(1, 1 - (cam.y - v.stormY - 300) / 900));
  ctx.fillStyle = '#fff';
  for (let k = 0; k < snow.length * (.25 + .75 * near); k++) {
    const p = snow[k];
    p.y += p.v * dt; p.x += (.04 + (v.wind && v.t >= v.wind.t0 && v.t < v.wind.t0 + v.wind.dur ? v.wind.dir * .5 : 0)) * dt;
    if (p.y > 1) p.y -= 1; p.x = (p.x % 1 + 1) % 1;
    ctx.globalAlpha = .35 + near * .4; ctx.fillRect(p.x * w, p.y * h, p.s, p.s);
  }
  ctx.globalAlpha = 1;

  // Thumb zones for a player with two climbers.
  if (ui.mine.length === 2 && !ui.quiet) {
    for (let k = 0; k < 2; k++) {
      const c = cs[ui.mine[k]]; if (!c) continue;
      const gx = k ? w : 0, gr = ctx.createRadialGradient(gx, h, 0, gx, h, 150);
      gr.addColorStop(0, COLORS[c.col] + '55'); gr.addColorStop(1, COLORS[c.col] + '00');
      ctx.fillStyle = gr; ctx.fillRect(k ? w - 150 : 0, h - 150, 150, 150);
    }
  }
  for (const a of ui.aims) {
    if (a.x0 == null) continue;
    const c = cs[a.i]; if (!c) continue;
    ctx.strokeStyle = COLORS[c.col]; ctx.lineWidth = 3; ctx.globalAlpha = .8;
    ctx.beginPath(); ctx.arc(a.x0, a.y0, 22, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(a.x0, a.y0); ctx.lineTo(a.x, a.y); ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
