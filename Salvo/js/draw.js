// Salvo: drawing a game. The camera is { x, y, k }: the point of the world in the middle of the screen, and
// how many screen pixels a unit of the world takes.
import { W, H, COL, NC, MAPS, TANKS, groundAt, tankAt } from './sim.js';

const TAU = Math.PI * 2;
export const PAINT = ['#ff5a4f', '#4fb3ff', '#ffd23f', '#7be07b'];
const dark = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v * k)).join(',')})`; };

function tank(g, S, t, i, angle, now) {
  const L = TANKS[t.tank].look, [x, gy] = [t.x, groundAt(S, t.x)], col = t.alive ? PAINT[i % 4] : '#3a3a40';
  g.save(); g.translate(x, gy);
  g.fillStyle = '#17181c'; g.beginPath(); g.roundRect(-L.w / 2 - 3, -9, L.w + 6, 9, 4.5); g.fill(); // tracks
  g.fillStyle = '#5a5d66'; for (let k = -2; k <= 2; k++) { g.beginPath(); g.arc(k * (L.w / 5), -4.5, 2.6, 0, TAU); g.fill(); }
  if (t.alive) { g.save(); g.translate(0, -9 - L.h); g.rotate(angle); g.fillStyle = dark(col, .55); g.fillRect(0, -L.thick / 2, L.barrel, L.thick); g.fillRect(L.barrel - 4, -L.thick / 2 - 1.5, 4, L.thick + 3); g.restore(); }
  g.fillStyle = col; g.beginPath(); g.roundRect(-L.w / 2, -9 - L.h, L.w, L.h, 4); g.fill();
  g.fillStyle = dark(col, .75); g.beginPath(); g.arc(0, -9 - L.h, L.dome, Math.PI, TAU); g.fill();
  if (t.alive && t.rot) for (let k = 0; k < 4; k++) { const a = (now / 700 + k / 4) % 1; g.fillStyle = `rgba(123,224,123,${.9 * (1 - a)})`; g.beginPath(); g.arc(Math.sin(k * 5) * L.w * .4, -12 - a * 30, 2 + 2 * a, 0, TAU); g.fill(); }
  if (t.alive && t.jam) { g.strokeStyle = `rgba(79,216,255,${.5 + .4 * Math.sin(now / 80)})`; g.lineWidth = 2; g.setLineDash([4, 5]); g.beginPath(); g.arc(0, -14, L.w * .7, 0, TAU); g.stroke(); g.setLineDash([]); }
  if (t.brace) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, -14, L.w * .75, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); }
  if (!t.alive) for (let k = 0; k < 3; k++) { const a = (now / 900 + k / 3) % 1; g.fillStyle = `rgba(40,40,46,${.5 * (1 - a)})`; g.beginPath(); g.arc(Math.sin(k * 9 + a * 3) * 6, -24 - a * 46, 5 + a * 9, 0, TAU); g.fill(); }
  g.restore();
}

// fx: [{ k: 'boom' | 'num' | 'puff', x, y, age, ... }]. aim: { i, angle, power, pts } while a shot is being drawn back.
export function draw(g, vw, vh, S, cam, shot, fx, aim, barrels, now) {
  const map = MAPS[S.map], k = cam.k;
  const sky = g.createLinearGradient(0, 0, 0, vh); sky.addColorStop(0, map.sky[0]); sky.addColorStop(1, map.sky[1]);
  g.fillStyle = sky; g.fillRect(0, 0, vw, vh);
  g.save(); g.translate(vw / 2, vh / 2); g.scale(k, k); g.translate(-cam.x, -cam.y);
  const x0 = cam.x - vw / 2 / k - 20, x1 = cam.x + vw / 2 / k + 20, bottom = cam.y + vh / 2 / k + 20;
  if (map.id === 'moon') { g.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 70; i++) g.fillRect((i * 733) % W, (i * 397) % 520, 1.6, 1.6); }
  if (map.lava) { g.fillStyle = `rgb(255,${110 + Math.round(30 * Math.sin(now / 400))},30)`; g.fillRect(x0, map.lava, x1 - x0, bottom - map.lava); }
  // the ground
  const c0 = Math.max(0, Math.floor(x0 / COL)), c1 = Math.min(NC - 1, Math.ceil(x1 / COL));
  const edge = () => { g.beginPath(); g.moveTo(Math.min(x0, 0), S.ground[c0]); for (let c = c0; c <= c1; c++) g.lineTo(c * COL, S.ground[c]); g.lineTo(Math.max(x1, W), S.ground[c1]); };
  edge(); g.lineTo(Math.max(x1, W), bottom); g.lineTo(Math.min(x0, 0), bottom); g.closePath(); g.fillStyle = map.soil[1]; g.fill();
  edge(); g.strokeStyle = map.soil[0]; g.lineWidth = 7; g.lineJoin = 'round'; g.stroke();
  if (map.ice) { g.beginPath(); for (let c = Math.ceil(map.ice[0] / COL); c * COL <= map.ice[1]; c++) g.lineTo(c * COL, S.ground[c] - 1); g.strokeStyle = '#9fe0ff'; g.lineWidth = 5; g.stroke(); }
  for (const [bx, by, bw, bh] of map.blocks || []) {
    g.fillStyle = '#6f7682'; g.fillRect(bx, by, bw, bh); g.strokeStyle = '#3d424b'; g.lineWidth = 2.5; g.strokeRect(bx, by, bw, bh);
    g.fillStyle = '#3d424b'; for (let yy = by + 8; yy < by + bh - 3; yy += 22) for (let xx = bx + 7; xx < bx + bw - 3; xx += 22) { g.beginPath(); g.arc(xx, yy, 1.8, 0, TAU); g.fill(); }
  }
  for (const b of S.barrels) if (b.alive) { const y = groundAt(S, b.x); g.fillStyle = '#c63a2f'; g.beginPath(); g.roundRect(b.x - 8, y - 22, 16, 22, 3); g.fill(); g.fillStyle = '#ffd23f'; g.fillRect(b.x - 8, y - 14, 16, 4); }
  for (const f of S.fires) for (let x = f.x - f.r + 6; x < f.x + f.r; x += 11) { const y = groundAt(S, x), h = 14 + 9 * Math.sin(now / 90 + x); g.fillStyle = '#ff7a1a'; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x, y - h); g.lineTo(x + 6, y); g.fill(); g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x, y - h * .5); g.lineTo(x + 3, y); g.fill(); }
  S.tanks.forEach((t, i) => tank(g, S, t, i, barrels[i], now));
  if (aim && aim.pts) { g.fillStyle = 'rgba(255,255,255,.9)'; aim.pts.forEach((p, j) => { g.beginPath(); g.arc(p[0], p[1], Math.max(1.2, 3.2 - j * .04), 0, TAU); g.fill(); }); }
  if (shot) for (const p of shot.ps) if (p.delay <= 0) { g.fillStyle = p.rock ? '#ff8a2b' : (p.g && p.g.tint) || '#1b1c20'; g.beginPath(); g.arc(p.x, p.y, p.rock ? 9 : Math.max(3, Math.min(7, p.r / 9)), 0, TAU); g.fill(); g.strokeStyle = p.rock ? '#ffd23f' : '#fff'; g.lineWidth = 1.5; g.stroke(); }
  for (const e of fx) {
    const a = e.age / e.life;
    if (e.k === 'boom') { g.fillStyle = `rgba(255,${200 - 120 * a | 0},40,${1 - a})`; g.beginPath(); g.arc(e.x, e.y, e.r * (.35 + .75 * a), 0, TAU); g.fill(); g.strokeStyle = `rgba(255,255,255,${.8 * (1 - a)})`; g.lineWidth = 3; g.stroke(); }
    else if (e.k === 'puff') { g.fillStyle = `rgba(255,255,255,${.45 * (1 - a)})`; g.beginPath(); g.arc(e.x, e.y, 2 + 4 * a, 0, TAU); g.fill(); }
    else { g.font = `900 ${e.big ? 22 : 17}px system-ui, sans-serif`; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.65)'; g.globalAlpha = 1 - a * a; g.strokeText(e.text, e.x, e.y - 34 - a * 36); g.fillStyle = e.colour; g.fillText(e.text, e.x, e.y - 34 - a * 36); g.globalAlpha = 1; }
  }
  g.restore();
  // names over the tanks, and arrows at the edge for tanks out of view
  g.font = '800 12px system-ui, sans-serif'; g.textAlign = 'center';
  S.tanks.forEach((t, i) => {
    if (!t.alive) return;
    const [tx, ty] = tankAt(S, t), sx = (tx - cam.x) * k + vw / 2, sy = (ty - cam.y) * k + vh / 2;
    if (sx > -10 && sx < vw + 10) { g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(t.name, sx, sy - 44 * k - 6); g.fillStyle = '#fff'; g.fillText(t.name, sx, sy - 44 * k - 6); return; }
    const left = sx < 0, ex = left ? 16 : vw - 16, ey = Math.max(150, Math.min(vh - 150, sy));
    g.fillStyle = PAINT[i % 4]; g.beginPath(); g.moveTo(ex + (left ? -10 : 10), ey); g.lineTo(ex + (left ? 6 : -6), ey - 11); g.lineTo(ex + (left ? 6 : -6), ey + 11); g.fill();
    g.textAlign = left ? 'left' : 'right'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.6)'; const far = Math.round(Math.abs(tx - cam.x) / 10) + ' m';
    g.strokeText(far, ex + (left ? 12 : -12), ey + 4); g.fillStyle = '#fff'; g.fillText(far, ex + (left ? 12 : -12), ey + 4); g.textAlign = 'center';
  });
}
// The whole map in a strip: the lie of the land, who is where, and the shell in flight.
export function strip(g, x, y, w, h, S, cam, vw, shot) {
  const sx = w / W, sy = h / 560, Y = v => y + (v - 240) * sy;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 8); g.clip();
  g.fillStyle = 'rgba(10,12,18,.55)'; g.fillRect(x, y, w, h);
  g.beginPath(); g.moveTo(x, y + h); for (let c = 0; c < NC; c += 4) g.lineTo(x + c * COL * sx, Y(S.ground[c])); g.lineTo(x + w, y + h); g.fillStyle = 'rgba(255,255,255,.3)'; g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; for (const [bx, by, bw, bh] of MAPS[S.map].blocks || []) g.fillRect(x + bx * sx, Y(by), bw * sx, bh * sy);
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.strokeRect(x + (cam.x - vw / 2 / cam.k) * sx, y + 1, vw / cam.k * sx, h - 2);
  S.tanks.forEach((t, i) => { if (!t.alive) return; g.fillStyle = PAINT[i % 4]; g.beginPath(); g.arc(x + t.x * sx, Y(groundAt(S, t.x)) - 3, 4, 0, TAU); g.fill(); });
  if (shot) for (const p of shot.ps) if (p.delay <= 0) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + p.x * sx, Math.max(y + 2, Y(p.y)), 2, 0, TAU); g.fill(); }
  g.restore();
}
