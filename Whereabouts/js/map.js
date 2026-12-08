// The map: a canvas you can drag, pinch and wheel around, that reports taps as latitude and longitude
// and draws the pin, the answer and the line between them.
import { projX, projY, unprojX, unprojY, greatCircle, WORLD_TOP, WORLD_BOTTOM } from './geo.js';

const COL = { land: '#ead9b5', landEdge: '#b79f72', shore: '#7fb6c9', grid: 'rgba(160, 205, 225, .13)', hint: '#ffcf5c', pin: '#ff5e3a', target: '#12a38f', ink: '#0d2136' };
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export class MapView {
  constructor(canvas, shapes) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.shapes = shapes.map(s => {
      const path = new Path2D();
      // A shape that crosses the date line jumps from one edge of the map to the other: each side is its own piece.
      for (const r of s.rings) {
        let wraps = false;
        path.moveTo(r[0], r[1]);
        for (let i = 2; i < r.length; i += 2) { if (Math.abs(r[i] - r[i - 2]) > 0.5) { wraps = true; path.moveTo(r[i], r[i + 1]); } else path.lineTo(r[i], r[i + 1]); }
        if (!wraps) path.closePath();
      }
      return { id: s.id, path };
    });
    this.cx = 0.5; this.cy = 0.4; this.k = 1; this.w = 1; this.h = 1;
    this.borders = true; this.locked = false;
    this.pin = null;        // { lat, lon } the guess being placed
    this.marks = [];        // answers shown: { lat, lon, tlat, tlon, label, t0 }
    this.highlight = null;  // a country's id, for the hint
    this.pad = { top: 0, bottom: 0 };
    this.onTap = null; this.onMove = null;
    this.anim = null; this.dirty = true;
    this.listen();
    const loop = now => { this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ---- the view ----
  get kMin() { return Math.max(this.w, Math.min(this.h / (WORLD_BOTTOM - WORLD_TOP), this.w * 1.6)); }
  get kMax() { return 40075 * 8; } // eight pixels to the kilometre
  clamp() {
    this.k = Math.max(this.kMin, Math.min(this.kMax, this.k));
    const hw = this.w / 2 / this.k;
    this.cx = hw >= 0.5 ? 0.5 : Math.max(hw, Math.min(1 - hw, this.cx));
    // Up and down, the map may slide until its edge clears the cards that cover the top and bottom of the screen.
    const lo = WORLD_TOP + (this.h / 2 - this.pad.top) / this.k, hi = WORLD_BOTTOM - (this.h / 2 - this.pad.bottom) / this.k;
    this.cy = lo > hi ? (WORLD_TOP + WORLD_BOTTOM) / 2 + (this.pad.bottom - this.pad.top) / 2 / this.k : Math.max(lo, Math.min(hi, this.cy));
  }
  resize() {
    const dpr = Math.min(3, window.devicePixelRatio || 1), r = this.canvas.getBoundingClientRect();
    const first = this.w === 1;
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    if (first) this.k = this.kMin;
    this.clamp(); this.dirty = true;
  }
  toScreen(lat, lon) { return [(projX(lon) - this.cx) * this.k + this.w / 2, (projY(lat) - this.cy) * this.k + this.h / 2]; }
  toGeo(x, y) { return [unprojY((y - this.h / 2) / this.k + this.cy), unprojX((x - this.w / 2) / this.k + this.cx)]; }
  zoomAt(x, y, factor) {
    const wx = (x - this.w / 2) / this.k + this.cx, wy = (y - this.h / 2) / this.k + this.cy;
    this.k = Math.max(this.kMin, Math.min(this.kMax, this.k * factor));
    this.cx = wx - (x - this.w / 2) / this.k; this.cy = wy - (y - this.h / 2) / this.k;
    this.clamp(); this.dirty = true;
  }
  zoomBy(factor) { const s = this.target(); this.fly({ cx: s.cx, cy: s.cy, k: Math.max(this.kMin, Math.min(this.kMax, s.k * factor)) }, 220); }
  target() { return this.anim ? this.anim.to : { cx: this.cx, cy: this.cy, k: this.k }; }
  // Show a box of the world { w, e, s, n } in the part of the screen the cards leave free.
  fit(box, ms = 700, maxK = Infinity) {
    const x0 = projX(box.w), x1 = projX(box.e), y0 = projY(box.n), y1 = projY(box.s);
    const fw = this.w - 48, fh = Math.max(80, this.h - this.pad.top - this.pad.bottom - 48);
    const k = Math.max(this.kMin, Math.min(this.kMax, maxK, fw / Math.max(1e-6, x1 - x0), fh / Math.max(1e-6, y1 - y0)));
    this.fly({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 + (this.pad.bottom - this.pad.top) / 2 / k, k }, ms);
  }
  fitPoints(pts, ms = 700) {
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (const [lat, lon] of pts) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
    const mx = Math.max(1.5, (e - w) * 0.25), my = Math.max(1, (n - s) * 0.25);
    this.fit({ w: Math.max(-180, w - mx), e: Math.min(180, e + mx), s: Math.max(-58, s - my), n: Math.min(84, n + my) }, ms);
  }
  fly(to, ms) {
    if (!ms) { Object.assign(this, to); this.anim = null; this.clamp(); this.dirty = true; return; }
    this.anim = { from: { cx: this.cx, cy: this.cy, k: this.k }, to, t0: performance.now(), ms };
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
        if (moved > 8) { this.cx -= (p[0] - was[0]) / this.k; this.cy -= (p[1] - was[1]) / this.k; this.clamp(); this.dirty = true; if (this.onMove) this.onMove(); }
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        // The other finger stays put, so half this finger's movement moves the middle.
        this.cx -= (p[0] - was[0]) / 2 / this.k; this.cy -= (p[1] - was[1]) / 2 / this.k;
        if (pinch > 0) this.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
        pinch = d; if (this.onMove) this.onMove();
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId); pts.delete(e.pointerId);
      if (e.type === 'pointerup' && !pts.size && moved <= 8 && performance.now() - downAt < 700 && !this.locked && this.onTap) {
        const [lat, lon] = this.toGeo(p[0], p[1]);
        if (lat <= 84 && lat >= -58 && lon >= -180 && lon <= 180) this.onTap(lat, lon);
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
  setHighlight(id) { this.highlight = id; this.hintAt = performance.now(); this.dirty = true; }
  frame(now) {
    if (this.anim) {
      const a = this.anim, t = Math.min(1, (now - a.t0) / a.ms), f = ease(t);
      this.cx = a.from.cx + (a.to.cx - a.from.cx) * f; this.cy = a.from.cy + (a.to.cy - a.from.cy) * f;
      this.k = Math.exp(Math.log(a.from.k) + (Math.log(a.to.k) - Math.log(a.from.k)) * f);
      if (t >= 1) this.anim = null;
      this.clamp(); this.dirty = true;
    }
    const growing = this.marks.some(m => now - m.t0 < 900) || (this.highlight && now - this.hintAt < 1600);
    if (!this.dirty && !growing) return;
    this.dirty = false; this.draw(now);
  }
  draw(now) {
    const { ctx, w, h, k, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const ox = w / 2 - this.cx * k, oy = h / 2 - this.cy * k;
    // Lines of latitude and longitude every 30 degrees.
    ctx.strokeStyle = COL.grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 30) { const x = Math.round(ox + projX(lon) * k) + 0.5; ctx.moveTo(x, oy + WORLD_TOP * k); ctx.lineTo(x, oy + WORLD_BOTTOM * k); }
    for (let lat = -30; lat <= 60; lat += 30) { const y = Math.round(oy + projY(lat) * k) + 0.5; ctx.moveTo(ox, y); ctx.lineTo(ox + k, y); }
    ctx.stroke();
    // Land. The shapes are in world units, so the canvas does the projection to the screen.
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * ox, dpr * oy);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = COL.shore; ctx.lineWidth = 3.5 / k;
    for (const s of this.shapes) ctx.stroke(s.path);
    ctx.fillStyle = COL.land;
    for (const s of this.shapes) ctx.fill(s.path, 'evenodd');
    // With borders off, the same stroke in the land's colour closes the hairline gaps between neighbours.
    ctx.strokeStyle = this.borders ? COL.landEdge : COL.land; ctx.lineWidth = (this.borders ? 0.8 : 0.6) / k;
    for (const s of this.shapes) ctx.stroke(s.path);
    if (this.highlight) {
      const s = this.shapes.find(s => s.id === this.highlight);
      if (s) {
        const pulse = 0.55 + 0.25 * Math.sin(Math.min(1600, now - this.hintAt) / 1600 * Math.PI * 5);
        ctx.fillStyle = COL.hint; ctx.globalAlpha = pulse; ctx.fill(s.path, 'evenodd'); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#c98a00'; ctx.lineWidth = 1.5 / k; ctx.stroke(s.path);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const m of this.marks) this.drawMark(m, now);
    if (this.pin) this.drawPin(...this.toScreen(this.pin.lat, this.pin.lon), COL.pin);
  }
  drawMark(m, now) {
    const { ctx } = this, t = m.only ? 1 : Math.min(1, (now - m.t0) / 650);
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
      let prev = null;
      for (let i = 0; i <= upto; i++) {
        const p = this.toScreen(line[i][0], line[i][1]);
        // A line that leaves one edge of the map and comes back on the other is not joined across it.
        if (!prev || Math.abs(line[i][1] - line[i - 1][1]) > 180) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        prev = p;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    this.drawPin(...this.toScreen(m.lat, m.lon), m.col || COL.pin, m.who);
  }
  drawSpot(m, now) {
    const { ctx } = this;
    const pop = Math.min(1, Math.max(0, (now - m.t0 - 650) / 220)), [x, y] = this.toScreen(m.tlat, m.tlon);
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
