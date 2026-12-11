// The map: a globe on a canvas that you can spin with a finger, pinch and wheel, that reports taps as
// latitude and longitude and draws the pin, the answer and the line between them. Zoomed in, the globe
// flattens into a flat map of the place it faces.
// The land's outline comes from the country shapes; its colours (green forest, tan desert, white ice) come
// from a picture of the Earth wrapped round the ball by a small WebGL program and shown only where there is land.
import { toVec, turn, turned, seenAt, greatCircle, EARTH_KM } from './geo.js';

const RAD = Math.PI / 180;
export const COL = { land: '#c9c08a', hint: '#ffcf5c', pin: '#ff5e3a', target: '#12a38f', ink: '#0d2136' };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export class MapView {
  // levels: the country shapes from finest to coarsest, each drawn with about half the points of the one before.
  constructor(canvas, levels, land) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    // Each ring as points on the ball, with the middle of it and how far it reaches, to skip those out of sight.
    this.levels = levels.map(shapes => shapes.map(s => ({ id: s.id, rings: s.rings.map(r => {
      const n = r.length / 2, xyz = new Float32Array(n * 3), c = [0, 0, 0];
      for (let i = 0; i < n; i++) { const v = toVec(r[i * 2 + 1], r[i * 2]); xyz.set(v, i * 3); c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; }
      const l = Math.hypot(...c) || 1; c[0] /= l; c[1] /= l; c[2] /= l;
      let cos = 1;
      for (let i = 0; i < n; i++) cos = Math.min(cos, xyz[i * 3] * c[0] + xyz[i * 3 + 1] * c[1] + xyz[i * 3 + 2] * c[2]);
      return { xyz, n, c, reach: Math.sqrt(Math.max(0, 1 - cos * cos)), wide: cos <= 0 };
    }) })));
    this.buf = new Float32Array(2 * Math.max(...this.levels[0].flatMap(s => s.rings.map(r => r.n))));
    this.lat0 = 20; this.lon0 = 10; this.R = 1; this.cy = 1; this.w = 1; this.h = 1; this.m = turn(this.lat0, this.lon0);
    this.locked = false;
    this.pin = null;        // { lat, lon } the guess being placed
    this.marks = [];        // answers shown: { lat, lon, tlat, tlon, label, t0 }
    this.highlight = null;  // a country's id, for the hint
    this.outlines = [];     // countries drawn round: { id, col }
    this.borders = false;   // every country's border drawn, for those who want them
    this.pad = { top: 0, bottom: 0 };
    this.onTap = null; this.onMove = null;
    this.anim = null; this.dirty = true;
    this.skin = land ? makeSkin(land, () => { this.dirty = true; }) : null;
    this.listen();
    const loop = now => { this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ---- the view: where the globe is turned to (lat0, lon0), its radius on screen (R) and its height on it (cy) ----
  get free() { return Math.max(120, this.h - this.pad.top - this.pad.bottom); }
  get mid() { return this.pad.top + this.free / 2; }
  get whole() { return 0.47 * Math.min(this.w, this.free); } // the radius that shows the whole globe
  get rMin() { return 0.3 * Math.min(this.w, this.h); }
  get rMax() { return EARTH_KM * 8; } // eight pixels to the kilometre
  get k() { return this.R; }
  // How flat the map is: 0 is the ball, 1 a flat map, changing over between 1.4 and 3.5 times the whole globe.
  // On the ball a place at angle c from the middle is drawn sin(c) radii out, which squeezes everything near
  // the rim; on the flat map it is drawn c radii out, so distance from the middle is true all the way.
  get flat() { const t = Math.max(0, Math.min(1, (this.R / this.whole - 1.4) / 2.1)); return t * t * (3 - 2 * t); }
  get rim() { const t = this.flat; return 1 - t + t * Math.PI / 2; } // where the far side begins, in radii
  set(v) {
    this.lat0 = Math.max(-85, Math.min(85, v.lat0)); this.lon0 = ((v.lon0 + 540) % 360) - 180;
    this.R = Math.max(this.rMin, Math.min(this.rMax, v.R)); this.cy = v.cy;
    this.m = turn(this.lat0, this.lon0); this.dirty = true;
  }
  resize() {
    const dpr = Math.min(3, window.devicePixelRatio || 1), r = this.canvas.getBoundingClientRect(), first = this.w === 1;
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.set({ lat0: this.lat0, lon0: this.lon0, R: first ? this.whole : this.R, cy: first ? this.mid : Math.min(this.cy, this.h) });
  }
  // [x, y, in sight] on the screen.
  toScreen(lat, lon) {
    const v = turned(this.m, toVec(lat, lon)), t = this.flat, rho = Math.hypot(v[0], v[1]);
    const k = this.R * (t > 0 && rho > 1e-9 ? ((1 - t) * rho + t * Math.atan2(rho, v[2])) / rho : 1);
    return [this.w / 2 + k * v[0], this.cy - k * v[1], v[2] > 0];
  }
  toGeo(x, y) {
    const px = (x - this.w / 2) / this.R, py = (this.cy - y) / this.R, t = this.flat, r = Math.hypot(px, py);
    if (t === 0 || r < 1e-9) return seenAt(this.m, px, py);
    if (r > this.rim) return null;
    // Which angle from the middle is drawn r radii out: a few steps of Newton's method find it.
    let c = Math.min(r, Math.PI / 2);
    for (let i = 0; i < 6; i++) c = Math.max(0, Math.min(Math.PI / 2, c - ((1 - t) * Math.sin(c) + t * c - r) / ((1 - t) * Math.cos(c) + t)));
    const k = Math.sin(c) / r;
    return seenAt(this.m, px * k, py * k);
  }
  // Drag the surface by this many pixels.
  drag(dx, dy) {
    this.set({ lat0: this.lat0 + dy / this.R / RAD, lon0: this.lon0 - dx / (this.R * Math.max(0.2, Math.cos(this.lat0 * RAD))) / RAD, R: this.R, cy: this.cy });
  }
  zoomAt(x, y, factor) {
    const under = this.toGeo(x, y);
    this.set({ lat0: this.lat0, lon0: this.lon0, R: this.R * factor, cy: this.cy });
    // Keep the place under the finger where it was.
    for (let i = 0; under && i < 3; i++) { const s = this.toScreen(under[0], under[1]); if (!s[2]) break; this.drag(x - s[0], y - s[1]); }
  }
  zoomBy(factor) { const t = this.target(); this.fly({ ...t, R: Math.max(this.whole * 0.9, Math.min(this.rMax, t.R * factor)) }, 220); }
  target() { return this.anim ? this.anim.to : { lat0: this.lat0, lon0: this.lon0, R: this.R, cy: this.cy }; }
  // Show a box of the world { w, e, s, n } in the part of the screen the cards leave free. The whole world
  // is the whole globe, left facing the way it was.
  fit(box, ms = 700) {
    if (box.e - box.w >= 359) return this.fly({ lat0: Math.max(-40, Math.min(40, this.target().lat0)), lon0: this.target().lon0, R: this.whole, cy: this.mid }, ms);
    const pts = [];
    for (const lat of [box.s, (box.s + box.n) / 2, box.n]) for (const lon of [box.w, (box.w + box.e) / 2, box.e]) pts.push([lat, lon]);
    this.fitPoints(pts, ms, 1.1);
  }
  fitPoints(pts, ms = 700, margin = 1.3) {
    const c = [0, 0, 0], vs = pts.map(p => toVec(p[0], p[1]));
    for (const v of vs) { c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; }
    const l = Math.hypot(...c);
    if (l < 1e-6) return this.fit({ w: -180, e: 180 }, ms);
    let cos = 1;
    for (const v of vs) cos = Math.min(cos, (v[0] * c[0] + v[1] * c[1] + v[2] * c[2]) / l);
    const ang = Math.min(Math.PI / 2, Math.max(0.05, Math.acos(Math.max(-1, cos)) * margin));
    const half = Math.min(this.w, this.free) / 2 - 20;
    this.fly({ lat0: Math.asin(c[1] / l) / RAD, lon0: Math.atan2(c[0], c[2]) / RAD, R: Math.max(this.whole, half / Math.sin(ang)), cy: this.mid }, ms);
  }
  fly(to, ms) {
    if (!ms) { this.anim = null; return this.set(to); }
    this.anim = { from: { lat0: this.lat0, lon0: this.lon0, R: this.R, cy: this.cy }, to, t0: performance.now(), ms };
  }

  // ---- fingers, mouse and wheel ----
  listen() {
    const c = this.canvas, pts = new Map();
    let moved = 0, pinch = null, downAt = 0;
    const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, pos(e)); this.anim = null;
      if (pts.size === 1) { moved = 0; downAt = performance.now(); }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = 99; }
    });
    c.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const p = pos(e), was = pts.get(e.pointerId);
      pts.set(e.pointerId, p);
      if (pts.size === 1) {
        moved += Math.hypot(p[0] - was[0], p[1] - was[1]);
        if (moved > 8) { this.drag(p[0] - was[0], p[1] - was[1]); if (this.onMove) this.onMove(); }
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        // The other finger stays put, so half this finger's movement moves the middle.
        this.drag((p[0] - was[0]) / 2, (p[1] - was[1]) / 2);
        if (pinch > 0) this.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
        pinch = d; if (this.onMove) this.onMove();
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId); pts.delete(e.pointerId);
      if (e.type === 'pointerup' && !pts.size && moved <= 8 && performance.now() - downAt < 700 && !this.locked && this.onTap) {
        const g = this.toGeo(p[0], p[1]);
        if (g) this.onTap(g[0], g[1]);
      }
      if (pts.size < 2) pinch = null;
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = pos(e); this.anim = null; this.zoomAt(x, y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))); if (this.onMove) this.onMove(); }, { passive: false });
    c.addEventListener('dblclick', e => { const [x, y] = pos(e); this.zoomAt(x, y, 2); });
    c.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---- drawing ----
  setPin(p) { this.pin = p; this.dirty = true; }
  setMarks(marks) { this.marks = marks.map(m => ({ t0: performance.now(), ...m })); this.dirty = true; }
  setBorders(on) { this.borders = !!on; this.dirty = true; }
  setOutlines(list) { this.outlines = list; this.dirty = true; }
  setHighlight(id) { this.highlight = id; this.hintAt = performance.now(); this.dirty = true; }
  frame(now) {
    if (this.anim) {
      const a = this.anim, t = Math.min(1, (now - a.t0) / a.ms), f = ease(t), mix = (x, y) => x + (y - x) * f;
      const turnBy = ((a.to.lon0 - a.from.lon0 + 540) % 360) - 180; // the short way round
      if (t >= 1) this.anim = null;
      this.set({ lat0: mix(a.from.lat0, a.to.lat0), lon0: a.from.lon0 + turnBy * f, R: Math.exp(mix(Math.log(a.from.R), Math.log(a.to.R))), cy: mix(a.from.cy, a.to.cy) });
    }
    const growing = this.marks.some(m => now - m.t0 < 900) || (this.highlight && now - this.hintAt < 1600);
    if (!this.dirty && !growing) return;
    this.dirty = false; this.draw(now);
  }
  // The outlines of these shapes as they face the viewer. A point round the back is pulled to the globe's
  // edge, which folds the hidden part of a shape flat against the rim.
  // Coarser outlines serve while the whole globe is in view: the finest has a point every few kilometres,
  // and a pixel is then tens of kilometres.
  get shapes() { const R = this.R, n = this.levels.length - 1; return this.levels[Math.min(n, R < 300 ? 3 : R < 700 ? 2 : R < 1600 ? 1 : 0)]; }
  outline(shapes) {
    const { m, R, w, h, buf } = this, cx = w / 2, cy = this.cy, path = new Path2D(), t = this.flat, rim = this.rim;
    for (const s of shapes) for (const r of s.rings) {
      const { xyz, n, c } = r;
      const cz = m[6] * c[0] + m[7] * c[1] + m[8] * c[2];
      if (cz < -r.reach && !r.wide) continue; // all of it is round the back
      if (R * r.reach < 0.6) continue; // an island smaller than a pixel
      if (!r.wide && cz > 0) { // or off the screen
        const mid = this.toScreen(Math.asin(c[1]) / RAD, Math.atan2(c[0], c[2]) / RAD), px = mid[0], py = mid[1], far = R * r.reach * (t > 0 ? 1.6 : 1) + 2;
        if (px + far < 0 || px - far > w || py + far < 0 || py - far > h) continue;
      }
      let seen = false, o = 0;
      for (let i = 0; i < n; i++) {
        const X = xyz[i * 3], Y = xyz[i * 3 + 1], Z = xyz[i * 3 + 2];
        let x = m[0] * X + m[1] * Y + m[2] * Z, y = m[3] * X + m[4] * Y + m[5] * Z;
        const z = m[6] * X + m[7] * Y + m[8] * Z, rho = Math.hypot(x, y) || 1;
        if (z > 0) { seen = true; if (t > 0) { const k = ((1 - t) * rho + t * Math.atan2(rho, z)) / rho; x *= k; y *= k; } }
        else { x *= rim / rho; y *= rim / rho; }
        buf[o++] = cx + R * x; buf[o++] = cy - R * y;
      }
      if (!seen) continue;
      path.moveTo(buf[0], buf[1]);
      for (let i = 2; i < o; i += 2) path.lineTo(buf[i], buf[i + 1]);
      path.closePath();
    }
    return path;
  }
  draw(now) {
    const { ctx, w, h, dpr } = this, cx = w / 2, cy = this.cy, ball = 1 - this.flat, R = this.R * this.rim; // R: the rim on screen
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    // Land, as one shape, so neighbours join without a seam or a border.
    const lands = this.outline(this.shapes);
    ctx.fillStyle = COL.land; ctx.fill(lands, 'nonzero');
    // Its colours: the picture of the Earth, kept only where land has just been drawn.
    if (this.skin && this.skin.ready) {
      this.skin.render(this.canvas.width, this.canvas.height, cx * dpr, (h - cy) * dpr, this.R * dpr, this.m, this.flat);
      ctx.globalCompositeOperation = 'source-in'; ctx.drawImage(this.skin.canvas, 0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
    // Borders, where they are switched on: a pale line with a dark edge, to show on forest and desert alike.
    // Shapes folded against the rim would draw a line along it, so the very edge of the disc is left out.
    if (this.borders) {
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, R - 2), 0, 7); ctx.clip(); ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(13, 33, 54, .4)'; ctx.lineWidth = 2.6; ctx.stroke(lands);
      ctx.strokeStyle = 'rgba(255, 255, 255, .85)'; ctx.lineWidth = 1.1; ctx.stroke(lands);
      ctx.restore();
    }
    if (this.highlight) {
      const s = this.shapes.find(s => s.id === this.highlight);
      if (s) {
        const path = this.outline([s]), pulse = 0.6 + 0.25 * Math.sin(Math.min(1600, now - this.hintAt) / 1600 * Math.PI * 5);
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
        ctx.fillStyle = COL.hint; ctx.globalAlpha = pulse; ctx.fill(path, 'nonzero'); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke(path); ctx.restore();
      }
    }
    // A line round the country the pin is in, and round the right one once it is shown.
    if (this.outlines.length) {
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip(); ctx.lineJoin = 'round';
      for (const o of this.outlines) {
        const s = this.shapes.find(s => s.id === o.id);
        if (!s) continue;
        const path = this.outline([s]);
        ctx.globalAlpha = 0.16; ctx.fillStyle = o.col; ctx.fill(path, 'nonzero'); ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, .9)'; ctx.lineWidth = 4.5; ctx.stroke(path);
        ctx.strokeStyle = o.col; ctx.lineWidth = 2.5; ctx.stroke(path);
      }
      ctx.restore();
    }
    // Behind the land: lines of latitude and longitude, the sea, and a glow round the globe.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.strokeStyle = 'rgba(255, 255, 255, .13)'; ctx.lineWidth = 1; ctx.beginPath();
    const line = at => { let pen = false; for (let i = 0; i <= 60; i++) { const p = at(i); const s = this.toScreen(p[0], p[1]); if (!s[2]) { pen = false; continue; } if (pen) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); pen = true; } };
    for (let lon = -180; lon < 180; lon += 30) line(i => [-84 + i * 2.8, lon]);
    for (let lat = -60; lat <= 60; lat += 30) line(i => [lat, -180 + i * 6]);
    ctx.stroke();
    if (this.skin && this.skin.sea) {
      // The sea in the picture's own colours: dark over the deeps, pale over the shelves.
      this.skin.render(this.canvas.width, this.canvas.height, cx * dpr, (h - cy) * dpr, this.R * dpr, this.m, this.flat, true);
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip(); ctx.drawImage(this.skin.canvas, 0, 0, w, h); ctx.restore();
    } else {
      const sea = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.05, cx, cy, R);
      sea.addColorStop(0, '#3d8fc4'); sea.addColorStop(0.6, '#236fa6'); sea.addColorStop(1, '#134a78');
      ctx.fillStyle = sea; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    }
    if (ball > 0) {
      const glow = ctx.createRadialGradient(cx, cy, R, cx, cy, R * 1.09);
      glow.addColorStop(0, 'rgba(120, 190, 255, ' + 0.45 * ball + ')'); glow.addColorStop(1, 'rgba(120, 190, 255, 0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.09, 0, 7); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Light from the upper left and shade toward the rim make the disc a ball.
    if (ball > 0) {
      ctx.globalAlpha = ball;
      const shade = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
      shade.addColorStop(0, 'rgba(255, 255, 255, .12)'); shade.addColorStop(0.55, 'rgba(255, 255, 255, 0)'); shade.addColorStop(0.8, 'rgba(4, 16, 36, .08)'); shade.addColorStop(1, 'rgba(4, 16, 36, .5)');
      ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    for (const m of this.marks) this.drawMark(m, now);
    if (this.pin) { const s = this.toScreen(this.pin.lat, this.pin.lon); if (s[2]) this.drawPin(s[0], s[1], COL.pin, this.pin.label); }
  }
  drawMark(m, now) {
    const t = m.only ? 1 : Math.min(1, (now - m.t0) / 650);
    if (!m.only) this.drawLine(m, t);
    if (t < 1 || m.plain) return;
    this.drawSpot(m, now);
  }
  drawLine(m, t) {
    const { ctx } = this;
    const line = greatCircle(m.lat, m.lon, m.tlat, m.tlon, 64), upto = Math.max(1, Math.floor(ease(t) * (line.length - 1)));
    ctx.lineCap = 'round'; ctx.setLineDash([2, 7]);
    for (const [col, width] of [['rgba(13, 33, 54, .55)', 5], ['#fff', 2.5]]) {
      ctx.strokeStyle = col; ctx.lineWidth = width; ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= upto; i++) {
        const p = this.toScreen(line[i][0], line[i][1]);
        if (!p[2]) { pen = false; continue; } // round the back of the globe
        if (pen) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
        pen = true;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const s = this.toScreen(m.lat, m.lon);
    if (s[2]) this.drawPin(s[0], s[1], m.col || COL.pin, m.who);
  }
  drawSpot(m, now) {
    const { ctx } = this;
    const pop = Math.min(1, Math.max(0, (now - m.t0 - 650) / 220)), [x, y, seen] = this.toScreen(m.tlat, m.tlon);
    if (!seen) return;
    ctx.beginPath(); ctx.arc(x, y, 6 + 10 * pop, 0, 7); ctx.fillStyle = 'rgba(18, 163, 143, ' + 0.28 * pop + ')'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fillStyle = COL.target; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
    if (m.label) {
      ctx.font = '700 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(m.label).width, left = x + 14 + tw + 10 > this.w, lx = left ? x - 14 - tw : x + 14;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255, 255, 255, .92)'; ctx.strokeText(m.label, lx, y); ctx.fillStyle = COL.ink; ctx.fillText(m.label, lx, y);
    }
  }
  drawPin(x, y, col, who) {
    const { ctx } = this;
    ctx.beginPath(); ctx.ellipse(x, y + 1, 7, 3, 0, 0, 7); ctx.fillStyle = 'rgba(0, 0, 0, .3)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 4, y - 12, x - 13, y - 16, x - 13, y - 27);
    ctx.arc(x, y - 27, 13, Math.PI, 0); ctx.bezierCurveTo(x + 13, y - 16, x + 4, y - 12, x, y); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - 27, 4.5, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
    if (who) {
      ctx.font = '800 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255, 255, 255, .92)'; ctx.strokeText(who, x, y - 50); ctx.fillStyle = COL.ink; ctx.fillText(who, x, y - 50);
      ctx.textAlign = 'left';
    }
  }
}

// The picture of the Earth wrapped round the ball. For each pixel of the globe's face the program works out
// which place is seen there and looks up its colour. The picture comes as a small one of the whole world,
// shown first and while the globe is small, and two large halves (west and east) for everything closer.
// Closer still than the picture has detail for, fine grain is added so the land does not go to a smooth blur.
// Without WebGL the land is one plain colour.
const HALF = 2700; // the width of each large half, in its own pixels
function makeSkin(urls, onready) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #define FINE 1
    #else
    precision mediump float;
    #endif
    uniform vec2 uC; uniform float uR; uniform float uF; uniform float uBig; uniform float uGrain; uniform float uSea; uniform mat3 uM;
    uniform sampler2D uS; uniform sampler2D uW; uniform sampler2D uE; uniform sampler2D uO;
    float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    void main() {
      vec2 p = (gl_FragCoord.xy - uC) / uR;
      float r = length(p);
      vec3 v;
      if (uF <= 0.0) v = vec3(p, sqrt(1.0 - min(1.0, r * r)));
      else {
        // The flattened map: find the angle from the middle that is drawn r radii out (see toGeo).
        float c = min(r, 1.5707963);
        for (int i = 0; i < 6; i++) c = clamp(c - ((1.0 - uF) * sin(c) + uF * c - r) / ((1.0 - uF) * cos(c) + uF), 0.0, 1.5707963);
        v = vec3(p * (sin(c) / max(r, 1e-6)), cos(c));
      }
      vec3 w = uM * v;
      vec2 uv = vec2(atan(w.x, w.z) / 6.2831853 + 0.5, 0.5 - asin(clamp(w.y, -1.0, 1.0)) / 3.14159265);
      vec3 col;
      if (uSea > 0.5) col = texture2D(uO, uv).rgb;
      else if (uBig < 0.5) col = texture2D(uS, uv).rgb;
      else {
        float x = uv.x * 2.0, e = 0.5 / ${HALF}.0;
        col = x < 1.0 ? texture2D(uW, vec2(clamp(x, e, 1.0 - e), uv.y)).rgb : texture2D(uE, vec2(clamp(x - 1.0, e, 1.0 - e), uv.y)).rgb;
      }
      #ifdef FINE
      if (uGrain > 0.0) {
        float n = 0.5 * noise(w * 2600.0) + 0.3 * noise(w * 6100.0) + 0.2 * noise(w * 14000.0);
        col *= 1.0 + uGrain * (n - 0.5);
      }
      #endif
      gl_FragColor = vec4(col, 1.0);
    }`));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const n of ['uC', 'uR', 'uF', 'uBig', 'uGrain', 'uM', 'uS', 'uW', 'uE', 'uO', 'uSea']) u[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(u.uS, 0); gl.uniform1i(u.uW, 1); gl.uniform1i(u.uE, 2); gl.uniform1i(u.uO, 3);
  let big = 0, lost = false;
  const skin = { canvas, ready: false, sea: false, render(w, h, cx, cy, r, m, flat, sea) {
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    // The nine numbers go in row by row and WebGL reads them column by column, which turns the matrix
    // over: just what is wanted, since the program goes from the screen back to the place.
    gl.uniform2f(u.uC, cx, cy); gl.uniform1f(u.uR, r); gl.uniform1f(u.uF, flat); gl.uniformMatrix3fv(u.uM, false, new Float32Array(m));
    // The large halves once they have arrived and the globe is big enough to show more than the small one holds.
    gl.uniform1f(u.uSea, sea ? 1 : 0);
    gl.uniform1f(u.uBig, big === 2 && r > 250 ? 1 : 0);
    // Grain comes in once a pixel of the picture covers more than two on the screen.
    const stretch = 2 * Math.PI * r / (2 * HALF);
    gl.uniform1f(u.uGrain, big === 2 && !sea ? 0.2 * Math.max(0, Math.min(1, (stretch - 2) / 6)) : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  } };
  const load = (url, unit, repeat, done) => {
    const img = new Image();
    img.onload = () => {
      if (lost || gl.isContextLost()) return;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      done(); onready();
    };
    img.src = url;
  };
  load(urls.small, 0, true, () => { skin.ready = true; });
  if (urls.sea) load(urls.sea, 3, true, () => { skin.sea = true; });
  // The halves are only worth their memory where the chip can hold them.
  if (gl.getParameter(gl.MAX_TEXTURE_SIZE) >= HALF) { load(urls.west, 1, false, () => { big++; }); load(urls.east, 2, false, () => { big++; }); }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; skin.ready = false; skin.sea = false; onready(); });
  return skin;
}
