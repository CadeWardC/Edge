// Overrun: how a chapter's ground is made. A chapter is a chain of parts (a street, a hospital wing, a cave,
// a bridge...), each made by one of the makers below inside its own rectangle, joined by a gateway to the next.
// Everything comes from the chapter's seed, so every phone builds the same ground. No DOM here.
export const FLOOR = 0, WALL = 1, LOW = 2, WATER = 3, DOOR = 4, GATE = 5;
// What a tile looks like is its kind (above) and a variant:
//   floor: 0 bare ground, 1 paved, 2 indoors, 3 planks, 4 grass, 5 rails, 6 dirt path, 7 steel
//   wall:  0 building, 1 rock, 2 trees, 3 containers or racks, 4 hedge, 5 hull, 9 nothing (outside every part)
//   low:   0 crate, 1 car, 2 tree, 3 rock, 4 fence, 5 a drop (open air or deep water), 6 furniture, 8 sandbags
// (m.f remembers the floor under whatever stands on a tile.)
export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const I = (m, x, y) => y * m.w + x;
const inR = (R, x, y, pad = 0) => x >= R.x + pad && y >= R.y + pad && x < R.x + R.w - pad && y < R.y + R.h - pad;
// Makers never touch the outer ring of their rectangle: that is where the gateways are cut afterwards.
function put(m, R, x, y, t, v) { if (inR(R, x, y, 1)) { const i = I(m, x, y); m.t[i] = t; if (v != null) { m.v[i] = v; if (t === FLOOR) m.f[i] = v; } } }
function box(m, R, x, y, w, h, t, v) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(m, R, i, j, t, v); }
function fill(m, R, t, v, edgeT = WALL, edgeV = v) {
  for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) {
    const i = I(m, x, y), edge = !inR(R, x, y, 1);
    m.t[i] = edge ? edgeT : t; m.v[i] = edge ? edgeV : v; m.f[i] = v; m.part[i] = R.i;
  }
}
const at = (m, x, y) => x < 0 || y < 0 || x >= m.w || y >= m.h ? WALL : m.t[I(m, x, y)];
// A lane from p to q, w wide: along one axis first, then the other.
function lane(m, R, p, q, w, v, hFirst = true, keep = false) {
  const o = w >> 1, seg = (x0, y0, x1, y1) => {
    for (let y = Math.min(y0, y1) - o; y < Math.max(y0, y1) - o + w; y++) for (let x = Math.min(x0, x1) - o; x < Math.max(x0, x1) - o + w; x++) {
      put(m, R, x, y, FLOOR, v); if (keep && inR(R, x, y, 1)) m.keep[I(m, x, y)] = 1;
    }
  };
  if (hFirst) { seg(p[0], p[1], q[0], p[1]); seg(q[0], p[1], q[0], q[1]); } else { seg(p[0], p[1], p[0], q[1]); seg(p[0], q[1], q[0], q[1]); }
}
// A wandering tunnel from p to q.
function burrow(m, R, p, q, rnd, w, v) {
  let [x, y] = p;
  for (let n = 0; n < 4000 && (x !== q[0] || y !== q[1]); n++) {
    box(m, R, x - (w >> 1), y - (w >> 1), w, w, FLOOR, v);
    const dx = q[0] - x, dy = q[1] - y;
    if (rnd() < .68) { if (Math.abs(dx) > Math.abs(dy) || (dx && rnd() < .3)) x += Math.sign(dx); else y += Math.sign(dy); }
    else if (rnd() < .5) x += rnd() < .5 ? 1 : -1; else y += rnd() < .5 ? 1 : -1;
    x = Math.max(R.x + 1 + (w >> 1), Math.min(R.x + R.w - 2 - (w >> 1), x)); y = Math.max(R.y + 1 + (w >> 1), Math.min(R.y + R.h - 2 - (w >> 1), y));
  }
  box(m, R, q[0] - (w >> 1), q[1] - (w >> 1), w, w, FLOOR, v);
}
// Is this rectangle, and the ring around it, clear floor that nothing asked to be kept free? Anything put on
// such a spot can always be walked round, so scenery placed this way never cuts a chapter in two.
function free(m, R, x, y, w, h) {
  for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) {
    if (!inR(R, i, j, 1) || m.t[I(m, i, j)] !== FLOOR) return false;
    if (i >= x && i < x + w && j >= y && j < y + h && m.keep[I(m, i, j)]) return false;
  }
  return true;
}
function prop(m, R, x, y, w, h, k, v, more) {
  if (!free(m, R, x, y, w, h)) return false;
  box(m, R, x, y, w, h, LOW, v); m.props.push({ k, x, y, w, h, ...more }); return true;
}
function scatter(m, R, rnd, n, k, v, w = 1, h = 1, more) {
  for (let i = 0; i < n; i++) {
    const flip = w !== h && rnd() < .5, x = R.x + 2 + Math.floor(rnd() * (R.w - 4)), y = R.y + 2 + Math.floor(rnd() * (R.h - 4));
    prop(m, R, x, y, flip ? h : w, flip ? w : h, k, v, more ? more(rnd) : null);
  }
}
function blob(m, R, cx, cy, r, rnd, fn) {
  const ph = rnd() * 6.3, lobes = 2 + Math.floor(rnd() * 3);
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
    const a = Math.atan2(y - cy, x - cx), d = Math.hypot(x - cx, y - cy);
    if (d <= r * (.8 + .22 * Math.sin(a * lobes + ph)) && inR(R, x, y, 1)) fn(x, y);
  }
}
const point = (m, x, y, k) => m.pts.push({ x: x + .5, y: y + .5, k: k || 'room' });
const keepClear = (m, x, y, r = 1) => { for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) if (i >= 0 && j >= 0 && i < m.w && j < m.h) m.keep[I(m, i, j)] = 1; };
// A small building standing on open ground: walls, a door or two, perhaps a wall across the middle.
function hut(m, R, x, y, w, h, rnd, doors = 1, split = false) {
  box(m, R, x, y, w, h, WALL, 0); box(m, R, x + 1, y + 1, w - 2, h - 2, FLOOR, 2);
  const sides = [0, 1, 2, 3].sort(() => rnd() - .5).slice(0, doors);
  for (const s of sides) {
    const dx = s < 2 ? x + 1 + Math.floor(rnd() * (w - 2)) : s === 2 ? x : x + w - 1, dy = s >= 2 ? y + 1 + Math.floor(rnd() * (h - 2)) : s === 0 ? y : y + h - 1;
    put(m, R, dx, dy, DOOR, 2); keepClear(m, dx, dy, 1);
  }
  if (split && w >= 8) { const sx = x + 3 + Math.floor(rnd() * (w - 6)), gap = y + 1 + Math.floor(rnd() * (h - 2)); for (let j = y + 1; j < y + h - 1; j++) if (j !== gap) put(m, R, sx, j, WALL, 0); }
  point(m, x + (w >> 1), y + (h >> 1));
  for (let k = 0; k < 2; k++) prop(m, R, x + 2 + Math.floor(rnd() * (w - 4)), y + 2 + Math.floor(rnd() * (h - 4)), 1, 1, 'desk', 6);
}
// Is the ground under a rectangle (and `pad` around it) open floor with nothing to keep clear?
function openGround(m, R, x, y, w, h, pad) {
  for (let j = y - pad; j < y + h + pad; j++) for (let i = x - pad; i < x + w + pad; i++) if (!inR(R, i, j, 1) || m.t[I(m, i, j)] !== FLOOR || m.keep[I(m, i, j)]) return false;
  return true;
}

const MAKE = {
  // A room with one way in: where a chapter starts and where it ends.
  safe(m, R) { fill(m, R, FLOOR, 2, WALL, 0); },

  // A road winding between buildings, with rooms to duck into, alleys and wrecked cars.
  street(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), W = o.w || 6, a = R.in, b = R.out;
    fill(m, R, WALL, 0);
    const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]), n = o.bends ?? 2, way = [a];
    for (let k = 1; k <= n; k++) { const f = k / (n + 1); way.push(horiz ? [Math.round(a[0] + (b[0] - a[0]) * f), ri(R.y + 5, R.y + R.h - 6)] : [ri(R.x + 5, R.x + R.w - 6), Math.round(a[1] + (b[1] - a[1]) * f)]); }
    way.push(b);
    for (let k = 0; k < way.length - 1; k++) lane(m, R, way[k], way[k + 1], W, 1, horiz);
    for (let k = 0; k < (o.alleys ?? 2); k++) lane(m, R, way[ri(0, way.length - 1)], [ri(R.x + 4, R.x + R.w - 5), ri(R.y + 4, R.y + R.h - 5)], 2, 0, rnd() < .5);
    // rooms behind the walls that face the road
    const edges = [];
    for (let y = R.y + 2; y < R.y + R.h - 2; y++) for (let x = R.x + 2; x < R.x + R.w - 2; x++) {
      if (m.t[I(m, x, y)] !== WALL) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(m, x - dx, y - dy) === FLOOR && at(m, x + dx, y + dy) === WALL) edges.push([x, y, dx, dy]);
    }
    let made = 0;
    for (let tries = 0; tries < 400 && made < (o.rooms ?? Math.round(R.w * R.h / 120)) && edges.length; tries++) {
      const [x, y, dx, dy] = edges[ri(0, edges.length - 1)], rw = ri(4, 8), rh = ri(4, 7), off = ri(0, (dx ? rh : rw) - 1);
      const x0 = dx > 0 ? x + 1 : dx < 0 ? x - rw : x - off, y0 = dy > 0 ? y + 1 : dy < 0 ? y - rh : y - off;
      let ok = true;
      for (let j = y0 - 1; j <= y0 + rh && ok; j++) for (let i = x0 - 1; i <= x0 + rw && ok; i++) if (!inR(R, i, j, 1) || m.t[I(m, i, j)] !== WALL) ok = false;
      if (!ok) continue;
      box(m, R, x0, y0, rw, rh, FLOOR, 2); put(m, R, x, y, rnd() < .6 ? DOOR : FLOOR, 2);
      keepClear(m, x + dx, y + dy, 0); point(m, x0 + (rw >> 1), y0 + (rh >> 1)); made++;
      for (let k = 0; k < 2; k++) prop(m, R, x0 + ri(1, rw - 2), y0 + ri(1, rh - 2), 1, 1, 'desk', 6);
    }
    scatter(m, R, rnd, o.cars ?? Math.round(R.w * R.h / 130), 'car', 1, 3, 2, r => ({ alarm: r() < (o.alarm ?? .12), c: Math.floor(r() * 6) }));
    scatter(m, R, rnd, Math.round(R.w * R.h / 160), 'crate', 0);
    for (const p of way) m.lights.push({ x: p[0] + .5, y: p[1] + .5, r: 7 });
  },

  // Corridors and rooms: a hospital, an office, a bunker, a lab.
  complex(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), cw = o.cw || 2;
    fill(m, R, WALL, 0);
    const lines = (from, to, lo, hi) => { const out = [from]; let p = from; while (p + cw + hi + 4 < to) { p += cw + ri(lo, hi); out.push(p); } out.push(to - cw + 1); return out; };
    const xs = lines(R.x + 1, R.x + R.w - 2, o.bw || 9, (o.bw || 9) + 5), ys = lines(R.y + 1, R.y + R.h - 2, o.bh || 8, (o.bh || 8) + 3);
    for (const x of xs) box(m, R, x, R.y + 1, cw, R.h - 2, FLOOR, 2);
    for (const y of ys) box(m, R, R.x + 1, y, R.w - 2, cw, FLOOR, 2);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const x0 = xs[i] + cw, x1 = xs[i + 1] - 1, y0 = ys[j] + cw, y1 = ys[j + 1] - 1, w = x1 - x0 + 1, h = y1 - y0 + 1, r = rnd();
      if (w < 5 || h < 4 || r < (o.solid ?? .08)) continue;
      if (r < (o.halls ?? .25)) { // one big room, open on every side
        box(m, R, x0 + 1, y0 + 1, w - 2, h - 2, FLOOR, 2);
        for (const [dx, dy] of [[x0 + (w >> 1), y0], [x0 + (w >> 1), y1], [x0, y0 + (h >> 1)], [x1, y0 + (h >> 1)]]) { put(m, R, dx, dy, FLOOR, 2); keepClear(m, dx, dy, 1); }
        point(m, x0 + (w >> 1), y0 + (h >> 1), 'hall');
        for (let k = 0; k < 5; k++) prop(m, R, ri(x0 + 2, x1 - 2), ri(y0 + 2, y1 - 2), 1, 1, 'crate', 0);
        continue;
      }
      const rows = h >= 9 ? [[y0 + 1, y0 + (h >> 1) - 1, y0], [y0 + (h >> 1) + 1, y1 - 1, y1]] : [[y0 + 1, y1 - 1, rnd() < .5 ? y0 : y1]];
      for (const [ry0, ry1, doorY] of rows) {
        let x = x0 + 1;
        while (x <= x1 - 1) {
          let rw = ri(4, 8); if (x + rw + 3 > x1 - 1) rw = x1 - x; // the last room takes what is left
          box(m, R, x, ry0, rw, ry1 - ry0 + 1, FLOOR, 2);
          const dx = x + ri(0, rw - 1); put(m, R, dx, doorY, rnd() < (o.doors ?? .55) ? DOOR : FLOOR, 2); keepClear(m, dx, doorY, 1);
          if (x + rw < x1 - 1 && rnd() < .35) put(m, R, x + rw, ri(ry0, ry1), FLOOR, 2);
          if (rnd() < .75) point(m, x + (rw >> 1), (ry0 + ry1) >> 1);
          for (let k = 0; k < 3; k++) prop(m, R, x + ri(0, rw - 1), ri(ry0, ry1), 1, 1, o.bed ? 'bed' : 'desk', 6);
          x += rw + 1;
        }
      }
    }
    scatter(m, R, rnd, Math.round(R.w * R.h / 220), 'crate', 0);
    for (const x of xs) for (const y of ys) if (rnd() < .5) m.lights.push({ x: x + 1, y: y + 1, r: 6 });
  },

  // Rock hollowed out by water: no straight lines, chambers and squeezes.
  cave(m, R, o, rnd) {
    const w = R.w, h = R.h; let g = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = x < 2 || y < 2 || x >= w - 2 || y >= h - 2 || rnd() < (o.fill || .45) ? 1 : 0;
    for (let it = 0; it < 5; it++) {
      const n = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let c = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h || g[Y * w + X]) c++; }
        n[y * w + x] = c >= 5 ? 1 : 0;
      }
      g = n;
    }
    fill(m, R, WALL, 1);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (!g[y * w + x]) put(m, R, R.x + x, R.y + y, FLOOR, o.floor ?? 0);
    for (const p of R.ports) if (p !== R.in) burrow(m, R, R.in, p, rnd, 2, o.floor ?? 0);
    for (let k = 0; k < (o.water || 0); k++) blob(m, R, R.x + 4 + rnd() * (w - 8), R.y + 4 + rnd() * (h - 8), 2 + rnd() * 3, rnd, (x, y) => { if (m.t[I(m, x, y)] === FLOOR) m.t[I(m, x, y)] = WATER; });
    for (let y = R.y + 4; y < R.y + h - 4; y += 7) for (let x = R.x + 4; x < R.x + w - 4; x += 7) {
      const px = x + Math.floor(rnd() * 5) - 2, py = y + Math.floor(rnd() * 5) - 2;
      if (free(m, R, px, py, 1, 1)) point(m, px, py, 'nook');
    }
    scatter(m, R, rnd, Math.round(w * h * (o.rocks ?? .02)), 'rock', 3);
  },

  // Open country: trees in clumps, rocks, a path, perhaps a creek and a cabin or two.
  wild(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), fv = o.floor ?? 4;
    fill(m, R, FLOOR, fv, WALL, o.wall ?? 2);
    for (let k = 0; k < (R.w + R.h) / 5; k++) { // a ragged edge
      const side = ri(0, 3), x = side < 2 ? ri(R.x, R.x + R.w) : side === 2 ? R.x : R.x + R.w - 1, y = side >= 2 ? ri(R.y, R.y + R.h) : side === 0 ? R.y : R.y + R.h - 1;
      if (R.ports.every(p => Math.hypot(p[0] - x, p[1] - y) > 9)) blob(m, R, x, y, 2 + rnd() * 3, rnd, (i, j) => { m.t[I(m, i, j)] = WALL; m.v[I(m, i, j)] = o.wall ?? 2; });
    }
    const mid = [ri(R.x + 6, R.x + R.w - 7), ri(R.y + 6, R.y + R.h - 7)];
    lane(m, R, R.in, mid, 2, 6, rnd() < .5, true); for (const p of R.ports) if (p !== R.in) lane(m, R, mid, p, 2, 6, rnd() < .5, true);
    if (o.creek) { // a creek to wade
      const across = Math.abs(R.out[0] - R.in[0]) >= Math.abs(R.out[1] - R.in[1]); let c = across ? ri(R.x + 8, R.x + R.w - 9) : ri(R.y + 8, R.y + R.h - 9);
      for (let s = 1; s < (across ? R.h : R.w) - 1; s++) { if (rnd() < .4) c += rnd() < .5 ? 1 : -1; for (let k = 0; k < 3; k++) { const x = across ? c + k : R.x + s, y = across ? R.y + s : c + k; if (inR(R, x, y, 1) && m.t[I(m, x, y)] === FLOOR) m.t[I(m, x, y)] = WATER; } }
    }
    for (let k = 0, made = 0; k < 60 && made < (o.cabins ?? 2); k++) {
      const w = ri(6, 9), h = ri(5, 7), x = ri(R.x + 3, R.x + R.w - w - 3), y = ri(R.y + 3, R.y + R.h - h - 3);
      if (openGround(m, R, x, y, w, h, 2)) { hut(m, R, x, y, w, h, rnd, 1 + (rnd() < .4), true); made++; }
    }
    const cell = 6, hash = new Map(), nz = (cx, cy) => { const k = cx * 9973 + cy; if (!hash.has(k)) hash.set(k, rnd()); return hash.get(k); };
    for (let y = R.y + 2; y < R.y + R.h - 2; y++) for (let x = R.x + 2; x < R.x + R.w - 2; x++) {
      if (rnd() < (o.trees ?? .09) * (.2 + 2.2 * nz(Math.floor(x / cell), Math.floor(y / cell)))) prop(m, R, x, y, 1, 1, 'tree', 2);
    }
    scatter(m, R, rnd, Math.round(R.w * R.h * (o.rocks ?? .008)), 'rock', 3);
    for (let k = 0; k < R.w * R.h / 260; k++) { const x = ri(R.x + 3, R.x + R.w - 4), y = ri(R.y + 3, R.y + R.h - 4); if (free(m, R, x, y, 1, 1)) point(m, x, y, 'glade'); }
  },

  // A long narrow way with a drop on both sides: a bridge, a train, a ship's deck, a pier.
  strip(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), W = o.w || 7, style = o.style || 'bridge', a = R.in, b = R.out;
    const closed = style === 'train' || style === 'ship', fv = o.floor ?? (style === 'pier' ? 3 : closed ? 7 : 1);
    fill(m, R, LOW, 5, LOW, 5);
    const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
    if (closed) lane(m, R, a, b, W + 2, 0, horiz), box2(m, R, WALL, 5);
    lane(m, R, a, b, W, fv, horiz, false);
    function box2(mm, RR, t, v) { for (let y = RR.y + 1; y < RR.y + RR.h - 1; y++) for (let x = RR.x + 1; x < RR.x + RR.w - 1; x++) if (mm.t[I(mm, x, y)] === FLOOR) { mm.t[I(mm, x, y)] = t; mm.v[I(mm, x, y)] = v; } }
    // walk the deck's long leg and dress it, a stretch at a time
    const len = horiz ? Math.abs(b[0] - a[0]) : Math.abs(b[1] - a[1]), dir = horiz ? Math.sign(b[0] - a[0]) : Math.sign(b[1] - a[1]), c0 = horiz ? a[1] : a[0], lo = c0 - (W >> 1);
    const T = (s, l) => horiz ? [a[0] + dir * s, lo + l] : [lo + l, a[1] + dir * s]; // along, across -> tile
    const seg = o.seg || 12;
    for (let s = seg; s < len - 4; s += seg) {
      if (style === 'train') { // the end of a carriage: a door, a coupling, a door
        const d = 1 + ri(0, W - 3);
        for (let l = -1; l <= W; l++) { for (const k of [0, 3]) { const [x, y] = T(s + k, l); put(m, R, x, y, l === d || l === d + 1 ? (rnd() < .5 ? DOOR : FLOOR) : WALL, l === d || l === d + 1 ? fv : 5); } for (const k of [1, 2]) { const [x, y] = T(s + k, l); if (l !== d && l !== d + 1) put(m, R, x, y, LOW, 5); } }
      } else if (style === 'ship') { // a bulkhead with a hatch, and a cabin off to one side
        const d = ri(0, W - 2);
        for (let l = 0; l < W; l++) { const [x, y] = T(s, l); if (l !== d && l !== d + 1) put(m, R, x, y, WALL, 5); }
        const side = rnd() < .5 ? -1 : 1, [cx, cy] = T(s - (seg >> 1), side < 0 ? -5 : W + 1), cw = horiz ? 6 : 4, ch = horiz ? 4 : 6;
        if (inR(R, cx, cy, 2) && inR(R, cx + cw, cy + ch, 2)) { box(m, R, cx - 1, cy - 1, cw + 2, ch + 2, WALL, 5); box(m, R, cx, cy, cw, ch, FLOOR, 2); const [dx, dy] = T(s - (seg >> 1) + 2, side < 0 ? -1 : W); put(m, R, dx, dy, DOOR, 2); point(m, cx + (cw >> 1), cy + (ch >> 1)); }
      } else if (style === 'bridge') { // a pile-up, a hole in the deck, a gantry round the side
        const r = rnd();
        if (r < .4) { const gap = ri(0, W - 2); for (let l = 0; l < W; l++) if (l !== gap && l !== gap + 1) { const [x, y] = T(s, l); put(m, R, x, y, LOW, 1); m.props.push({ k: 'wreck', x, y, w: 1, h: 1, c: ri(0, 5) }); } }
        else if (r < .7) { const from = rnd() < .5; for (let k = 0; k < 4; k++) for (let l = 0; l < W - 3; l++) { const [x, y] = T(s + k, from ? l : W - 1 - l); put(m, R, x, y, LOW, 5); } }
        else { const side = rnd() < .5 ? -4 : W + 2; for (let k = 0; k <= 8; k++) for (const l of [side, side + 1]) { const [x, y] = T(s + k, l); put(m, R, x, y, FLOOR, 7); } for (const k of [0, 8]) for (let l = Math.min(side, 0); l <= Math.max(side + 1, W - 1); l++) { const [x, y] = T(s + k, l); put(m, R, x, y, FLOOR, 7); } const [px, py] = T(s + 4, side); if (inR(R, px, py, 1)) point(m, px, py, 'nook'); }
      } else { // a jetty off the side of the pier
        const side = rnd() < .5 ? -1 : 1, L = ri(4, 8);
        for (let k = 1; k <= L; k++) for (const j of [0, 1]) { const [x, y] = T(s + j, side < 0 ? -k : W - 1 + k); put(m, R, x, y, FLOOR, fv); }
        const [px, py] = T(s, side < 0 ? -L : W - 1 + L); if (inR(R, px, py, 1)) point(m, px, py, 'nook');
      }
    }
    if (style === 'train') for (let s = 1; s < len - 1; s++) if (s % seg > 4 && s % 3 === 0) for (const l of [0, W - 1]) { const [x, y] = T(s, l); if (inR(R, x, y, 1) && m.t[I(m, x, y)] === FLOOR) { m.t[I(m, x, y)] = LOW; m.v[I(m, x, y)] = 6; m.props.push({ k: 'seat', x, y, w: 1, h: 1 }); } }
    scatter(m, R, rnd, Math.round(len * W / (style === 'bridge' ? 22 : 40)), style === 'bridge' ? 'car' : 'crate', style === 'bridge' ? 1 : 0, style === 'bridge' ? 3 : 1, style === 'bridge' ? 2 : 1, r => ({ alarm: r() < (o.alarm ?? .1), c: Math.floor(r() * 6) }));
    for (let s = 6; s < len; s += 14) { const [x, y] = T(s, W >> 1); m.lights.push({ x: x + .5, y: y + .5, r: 6 }); }
  },

  // A building to hold, on open ground, with a fence round it.
  compound(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    fill(m, R, FLOOR, o.floor ?? 0, WALL, o.wall ?? 0);
    const bw = Math.round(R.w * (o.size || .4)), bh = Math.round(R.h * (o.size || .42)), bx = R.x + ((R.w - bw) >> 1), by = R.y + ((R.h - bh) >> 1), cx = bx + (bw >> 1), cy = by + (bh >> 1);
    box(m, R, bx, by, bw, bh, WALL, 0); box(m, R, bx + 1, by + 1, bw - 2, bh - 2, FLOOR, 2);
    const doors = [[cx, by], [cx, by + bh - 1], [bx, cy], [bx + bw - 1, cy]];
    for (const [dx, dy] of doors) { put(m, R, dx, dy, DOOR, 2); keepClear(m, dx, dy, 2); }
    for (let k = 0; k < (o.doors ?? 2); k++) { const s = ri(0, 1), dx = s ? (rnd() < .5 ? bx : bx + bw - 1) : ri(bx + 2, bx + bw - 3), dy = s ? ri(by + 2, by + bh - 3) : (rnd() < .5 ? by : by + bh - 1); put(m, R, dx, dy, DOOR, 2); keepClear(m, dx, dy, 1); }
    if (bw >= 14) { const sx = bx + 4 + ri(0, 1), gy = ri(by + 2, by + bh - 3); for (let y = by + 1; y < by + bh - 1; y++) if (Math.abs(y - gy) > 1) put(m, R, sx, y, WALL, 0); point(m, bx + 2, cy); }
    keepClear(m, cx, cy, 2); m.marks[R.name + '.core'] = [cx + .5, cy + .5];
    m.marks[R.name + '.mg1'] = [cx + .5, by - 1.5]; m.marks[R.name + '.mg2'] = [cx + .5, by + bh + 1.5];
    const fx = bx - 5, fy = by - 5, fw = bw + 10, fh = bh + 10; // the fence, with a gap in the middle of each side and at the corners
    for (let x = fx + 2; x < fx + fw - 2; x++) if (Math.abs(x - cx) > 2) { put(m, R, x, fy, LOW, 4); put(m, R, x, fy + fh - 1, LOW, 4); }
    for (let y = fy + 2; y < fy + fh - 2; y++) if (Math.abs(y - cy) > 2) { put(m, R, fx, y, LOW, 4); put(m, R, fx + fw - 1, y, LOW, 4); }
    for (const [x, y] of [[fx - 3, fy - 3], [fx + fw + 2, fy - 3], [fx - 3, fy + fh + 2], [fx + fw + 2, fy + fh + 2]]) if (inR(R, x, y, 2) && m.t[I(m, x, y)] === FLOOR) point(m, x, y, 'glade');
    point(m, cx + 3, cy + 2, 'hall');
    for (const p of R.ports) keepClear(m, p[0], p[1], 2);
    scatter(m, R, rnd, Math.round(R.w * R.h / 90), o.trees ? 'tree' : 'crate', o.trees ? 2 : 0);
    scatter(m, R, rnd, Math.round(R.w * R.h / 300), 'sandbag', 8, 3, 1);
    scatter(m, R, rnd, o.cars ?? 3, 'car', 1, 3, 2, r => ({ alarm: false, c: Math.floor(r() * 6) }));
    m.lights.push({ x: cx + .5, y: cy + .5, r: 9 });
  },

  // Walls you cannot see over, and more than one way through.
  maze(m, R, o, rnd) {
    const c = o.cell || 3, st = c + 1, fv = o.floor ?? 0;
    fill(m, R, WALL, o.wall ?? 4);
    const cols = Math.floor((R.w - 3) / st), rows = Math.floor((R.h - 3) / st), ox = R.x + 1 + ((R.w - 1 - cols * st) >> 1), oy = R.y + 1 + ((R.h - 1 - rows * st) >> 1);
    const seen = new Uint8Array(cols * rows), deg = new Uint8Array(cols * rows), cellAt = (i, j) => [ox + i * st, oy + j * st];
    const open = (i, j, d) => { const [x, y] = cellAt(i, j); if (d === 0) box(m, R, x + c, y, 1, c, FLOOR, fv); else box(m, R, x, y + c, c, 1, FLOOR, fv); deg[j * cols + i]++; deg[(j + (d ? 1 : 0)) * cols + i + (d ? 0 : 1)]++; };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const [x, y] = cellAt(i, j); box(m, R, x, y, c, c, FLOOR, fv); }
    const stack = [[0, 0]]; seen[0] = 1;
    while (stack.length) {
      const [i, j] = stack[stack.length - 1], nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => i + dx >= 0 && j + dy >= 0 && i + dx < cols && j + dy < rows && !seen[(j + dy) * cols + i + dx]);
      if (!nb.length) { stack.pop(); continue; }
      const [dx, dy] = nb[Math.floor(rnd() * nb.length)]; seen[(j + dy) * cols + i + dx] = 1;
      open(Math.min(i, i + dx), Math.min(j, j + dy), dy ? 1 : 0); stack.push([i + dx, j + dy]);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { if (i < cols - 1 && rnd() < (o.loops ?? .2)) open(i, j, 0); if (j < rows - 1 && rnd() < (o.loops ?? .2)) open(i, j, 1); }
    for (const p of R.ports) { const i = Math.max(0, Math.min(cols - 1, Math.round((p[0] - ox - 1) / st))), j = Math.max(0, Math.min(rows - 1, Math.round((p[1] - oy - 1) / st))), [x, y] = cellAt(i, j); lane(m, R, p, [x + 1, y + 1], 2, fv, rnd() < .5); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (deg[j * cols + i] === 1 || rnd() < .12) { const [x, y] = cellAt(i, j); point(m, x + (c >> 1), y + (c >> 1), 'nook'); }
  },

  // Water to wade, islands, and boardwalks between them.
  swamp(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    fill(m, R, WATER, 0, WALL, 2);
    for (let k = 0; k < (o.deep ?? R.w * R.h / 250); k++) blob(m, R, ri(R.x + 3, R.x + R.w - 4), ri(R.y + 3, R.y + R.h - 4), 1.5 + rnd() * 2.5, rnd, (x, y) => { m.t[I(m, x, y)] = LOW; m.v[I(m, x, y)] = 5; });
    const isl = R.ports.map(p => ({ x: p[0], y: p[1], r: 3 }));
    for (let k = 0; k < (o.islands ?? Math.round(R.w * R.h / 240)); k++) isl.push({ x: ri(R.x + 6, R.x + R.w - 7), y: ri(R.y + 6, R.y + R.h - 7), r: ri(3, 6) });
    const ax = Math.abs(R.out[0] - R.in[0]) >= Math.abs(R.out[1] - R.in[1]) ? 'x' : 'y', sgn = Math.sign(R.out[ax === 'x' ? 0 : 1] - R.in[ax === 'x' ? 0 : 1]) || 1;
    const rest = isl.slice(R.ports.length).sort((p, q) => (p[ax] - q[ax]) * sgn), chain = [isl[0], ...rest, ...isl.slice(1, R.ports.length)];
    for (const s of isl) blob(m, R, s.x, s.y, s.r, rnd, (x, y) => { m.t[I(m, x, y)] = FLOOR; m.v[I(m, x, y)] = m.f[I(m, x, y)] = 4; });
    for (let k = 0; k < chain.length - 1; k++) lane(m, R, [chain[k].x, chain[k].y], [chain[k + 1].x, chain[k + 1].y], 2, 3, rnd() < .5, true);
    for (let k = 0; k < 2; k++) { const p = isl[ri(0, isl.length - 1)], q = isl[ri(0, isl.length - 1)]; lane(m, R, [p.x, p.y], [q.x, q.y], 2, 3, rnd() < .5, true); }
    for (const s of rest) { if (s.r >= 5 && openGround(m, R, s.x - 3, s.y - 2, 6, 5, 1)) hut(m, R, s.x - 3, s.y - 2, 6, 5, rnd, 1); else if (m.t[I(m, s.x, s.y)] === FLOOR) point(m, s.x, s.y, 'glade'); }
    scatter(m, R, rnd, Math.round(R.w * R.h / 60), 'tree', 2);
  },

  // A grid of streets: buildings you can cut through, parks, car parks.
  blocks(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), sw = o.street || 4;
    fill(m, R, FLOOR, 1, WALL, 0);
    for (let y = R.y + 1 + sw; y + 7 < R.y + R.h - 1 - sw;) {
      const bh = Math.min(ri(8, 12), R.y + R.h - 1 - sw - y);
      for (let x = R.x + 1 + sw; x + 7 < R.x + R.w - 1 - sw;) {
        const bw = Math.min(ri(9, 14), R.x + R.w - 1 - sw - x), r = rnd();
        if (r < (o.solid ?? .25)) box(m, R, x, y, bw, bh, WALL, 0);
        else if (r < .72) {
          box(m, R, x, y, bw, bh, WALL, 0); box(m, R, x + 1, y + 1, bw - 2, bh - 2, FLOOR, 2);
          const sx = x + ri(3, bw - 4), gy = ri(y + 1, y + bh - 2);
          for (let j = y + 1; j < y + bh - 1; j++) if (j !== gy) put(m, R, sx, j, WALL, 0);
          for (const [dx, dy] of [[ri(x + 1, sx - 1), y], [ri(sx + 1, x + bw - 2), y + bh - 1], [x, ri(y + 1, y + bh - 2)], [x + bw - 1, ri(y + 1, y + bh - 2)]]) if (rnd() < .7) put(m, R, dx, dy, rnd() < .5 ? DOOR : FLOOR, 2);
          put(m, R, ri(x + 1, sx - 1), y + bh - 1, DOOR, 2); put(m, R, ri(sx + 1, x + bw - 2), y, DOOR, 2);
          point(m, (x + sx) >> 1, y + (bh >> 1)); point(m, (sx + x + bw) >> 1, y + (bh >> 1));
          for (let k = 0; k < 4; k++) prop(m, R, ri(x + 2, x + bw - 3), ri(y + 2, y + bh - 3), 1, 1, 'desk', 6);
        } else if (r < .87) { box(m, R, x, y, bw, bh, FLOOR, 4); for (let k = 0; k < bw * bh / 9; k++) prop(m, R, ri(x, x + bw - 1), ri(y, y + bh - 1), 1, 1, 'tree', 2); point(m, x + (bw >> 1), y + (bh >> 1), 'glade'); }
        else { box(m, R, x, y, bw, bh, FLOOR, 0); for (let i = x + 1; i + 2 < x + bw; i += 3) for (const j of [y + 1, y + bh - 4]) if (rnd() < .6) prop(m, R, i, j, 2, 3, 'car', 1, { alarm: rnd() < (o.alarm ?? .15), c: ri(0, 5) }); point(m, x + (bw >> 1), y + (bh >> 1), 'glade'); }
        x += bw + sw;
      }
      y += bh + sw;
    }
    scatter(m, R, rnd, o.cars ?? Math.round(R.w * R.h / 200), 'car', 1, 3, 2, r => ({ alarm: r() < (o.alarm ?? .12), c: Math.floor(r() * 6) }));
    for (let y = R.y + 3; y < R.y + R.h; y += 14) for (let x = R.x + 3; x < R.x + R.w; x += 16) m.lights.push({ x, y, r: 7 });
  },

  // A loop round an arena, with ways in from four sides.
  ring(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), cw = o.cw || 6, gap = o.gap ?? 5, fv = o.floor ?? 2;
    fill(m, R, WALL, o.wall ?? 0);
    box(m, R, R.x + 1, R.y + 1, R.w - 2, cw, FLOOR, fv); box(m, R, R.x + 1, R.y + R.h - 1 - cw, R.w - 2, cw, FLOOR, fv);
    box(m, R, R.x + 1, R.y + 1, cw, R.h - 2, FLOOR, fv); box(m, R, R.x + R.w - 1 - cw, R.y + 1, cw, R.h - 2, FLOOR, fv);
    const ax = R.x + 1 + cw + gap, ay = R.y + 1 + cw + gap, aw = R.w - 2 * (1 + cw + gap), ah = R.h - 2 * (1 + cw + gap), cx = R.x + (R.w >> 1), cy = R.y + (R.h >> 1);
    box(m, R, ax, ay, aw, ah, FLOOR, o.arena ?? 4);
    box(m, R, cx - 1, R.y + 1, 3, R.h - 2, FLOOR, fv); box(m, R, R.x + 1, cy - 1, R.w - 2, 3, FLOOR, fv);
    box(m, R, ax, ay, aw, ah, FLOOR, o.arena ?? 4);
    for (let x = R.x + 2 + cw; x + 5 < R.x + R.w - cw - 2; x += 6) for (const top of [true, false]) { // kiosks facing the loop
      if (Math.abs(x + 2 - cx) < 5 || gap < 5 || rnd() < .3) continue;
      const y = top ? R.y + 1 + cw + 1 : R.y + R.h - 1 - cw - gap + 1;
      box(m, R, x, y, 4, gap - 2, FLOOR, 2); put(m, R, x + ri(0, 3), top ? y - 1 : y + gap - 2, rnd() < .5 ? DOOR : FLOOR, 2); point(m, x + 2, y + 1);
    }
    keepClear(m, cx, cy, 2); m.marks[R.name + '.core'] = [cx + .5, cy + .5];
    scatter(m, R, rnd, Math.round(R.w * R.h / 110), 'crate', 0);
    for (const [x, y] of [[R.x + 3, R.y + 3], [R.x + R.w - 4, R.y + 3], [R.x + 3, R.y + R.h - 4], [R.x + R.w - 4, R.y + R.h - 4]]) { if (free(m, R, x, y, 1, 1)) point(m, x, y, 'nook'); m.lights.push({ x, y, r: 7 }); }
    m.lights.push({ x: cx, y: cy, r: 10 });
  },

  // Houses on open ground round a square, with fences, a pond and trees.
  village(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), cx = R.x + (R.w >> 1), cy = R.y + (R.h >> 1);
    fill(m, R, FLOOR, o.floor ?? 4, WALL, o.wall ?? 2);
    box(m, R, cx - 4, cy - 3, 9, 7, FLOOR, 6); keepClear(m, cx, cy, 4); m.marks[R.name + '.core'] = [cx + .5, cy + .5];
    lane(m, R, R.in, [cx, cy], 2, 6, rnd() < .5, true); for (const p of R.ports) if (p !== R.in) lane(m, R, [cx, cy], p, 2, 6, rnd() < .5, true);
    for (let k = 0, made = 0; k < 200 && made < (o.houses ?? Math.round(R.w * R.h / 330)); k++) {
      const w = ri(7, 11), h = ri(6, 8), x = ri(R.x + 3, R.x + R.w - w - 3), y = ri(R.y + 3, R.y + R.h - h - 3);
      if (openGround(m, R, x, y, w, h, 2)) { hut(m, R, x, y, w, h, rnd, 2, true); made++; }
    }
    if (o.pond !== false) blob(m, R, ri(R.x + 8, R.x + R.w - 9), ri(R.y + 8, R.y + R.h - 9), 3 + rnd() * 2, rnd, (x, y) => { const i = I(m, x, y); if (m.t[i] === FLOOR && !m.keep[i] && m.v[i] !== 2) m.t[i] = WATER; });
    scatter(m, R, rnd, Math.round(R.w * R.h / 120), 'fence', 4, 4, 1);
    scatter(m, R, rnd, Math.round(R.w * R.h * (o.trees ?? .03)), 'tree', 2);
    scatter(m, R, rnd, Math.round(R.w * R.h / 260), 'crate', 0);
    scatter(m, R, rnd, o.cars ?? 2, 'car', 1, 3, 2, r => ({ alarm: r() < .2, c: Math.floor(r() * 6) }));
    m.lights.push({ x: cx, y: cy, r: 8 });
  },

  // One huge room: racks in rows, aisles between them, a clear floor in the middle.
  hall(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), gap = o.gap || 3, cx = R.x + (R.w >> 1), cy = R.y + (R.h >> 1);
    fill(m, R, FLOOR, o.floor ?? 2, WALL, 0);
    for (let y = R.y + 4; y < R.y + R.h - 4; y += gap + 1) for (let x = R.x + 4; x < R.x + R.w - 5;) {
      const len = ri(3, 8);
      for (let i = x; i < Math.min(x + len, R.x + R.w - 4); i++) if (Math.abs(i - cx) > 5 || Math.abs(y - cy) > 4) { if (R.ports.every(p => Math.hypot(p[0] - i, p[1] - y) > 4)) put(m, R, i, y, o.low ? LOW : WALL, o.low ? 0 : 3); }
      x += len + ri(2, 3);
    }
    keepClear(m, cx, cy, 2); m.marks[R.name + '.core'] = [cx + .5, cy + .5];
    for (let x = R.x + 4; x + 6 < R.x + R.w - 4; x += 7) if (rnd() < .6 && Math.abs(x + 3 - R.in[0]) > 6) { // offices along the top wall
      for (let i = x; i < x + 6; i++) put(m, R, i, R.y + 4, WALL, 0);
      for (let j = R.y + 1; j <= R.y + 4; j++) { put(m, R, x, j, WALL, 0); put(m, R, x + 5, j, WALL, 0); }
      box(m, R, x + 1, R.y + 1, 4, 3, FLOOR, 2); put(m, R, x + ri(1, 4), R.y + 4, DOOR, 2); point(m, x + 2, R.y + 2);
    }
    for (let y = R.y + 6; y < R.y + R.h - 4; y += 2 * (gap + 1)) for (const x of [R.x + 2, R.x + R.w - 3]) if (rnd() < .6 && free(m, R, x, y, 1, 1)) point(m, x, y, 'nook');
    scatter(m, R, rnd, Math.round(R.w * R.h / 140), 'crate', 0);
    for (let y = R.y + 5; y < R.y + R.h; y += 12) for (let x = R.x + 5; x < R.x + R.w; x += 14) m.lights.push({ x, y, r: 7 });
  },

  // Narrow passages that branch and meet again: sewers, a mine, a metro line with its service tunnels.
  tunnels(m, R, o, rnd) {
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), W = o.w || 3, sp = o.sp || 11, fv = o.floor ?? 0;
    fill(m, R, WALL, o.wall ?? 1);
    const nx = Math.max(2, Math.floor((R.w - 6) / sp)), ny = Math.max(2, Math.floor((R.h - 6) / sp)), node = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) node.push([R.x + 4 + Math.round(i * (R.w - 9) / (nx - 1)) + ri(-1, 1), R.y + 4 + Math.round(j * (R.h - 9) / (ny - 1)) + ri(-1, 1)]);
    const seen = new Uint8Array(nx * ny), deg = new Uint8Array(nx * ny), join = (a, b) => { lane(m, R, node[a], node[b], W, fv, rnd() < .5); deg[a]++; deg[b]++; };
    const stack = [0]; seen[0] = 1;
    while (stack.length) {
      const c = stack[stack.length - 1], i = c % nx, j = (c / nx) | 0, nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => i + dx >= 0 && j + dy >= 0 && i + dx < nx && j + dy < ny && !seen[(j + dy) * nx + i + dx]);
      if (!nb.length) { stack.pop(); continue; }
      const [dx, dy] = nb[Math.floor(rnd() * nb.length)], n = (j + dy) * nx + i + dx; seen[n] = 1; join(c, n); stack.push(n);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (i < nx - 1 && rnd() < (o.loops ?? .3)) join(j * nx + i, j * nx + i + 1); if (j < ny - 1 && rnd() < (o.loops ?? .3)) join(j * nx + i, (j + 1) * nx + i); }
    for (const p of R.ports) { let best = 0; for (let k = 1; k < node.length; k++) if (Math.hypot(node[k][0] - p[0], node[k][1] - p[1]) < Math.hypot(node[best][0] - p[0], node[best][1] - p[1])) best = k; lane(m, R, p, node[best], W, fv, Math.abs(p[0] - node[best][0]) > Math.abs(p[1] - node[best][1])); }
    if (o.track) { // the line itself, straight through the middle
      const yc = R.y + (R.h >> 1);
      box(m, R, R.x + 1, yc - 2, R.w - 2, 4, FLOOR, 5);
      for (let x = R.x + 6; x + 12 < R.x + R.w - 6; x += 26) box(m, R, x, yc - 5, 12, 3, FLOOR, 1); // platforms
      m.marks[R.name + '.track'] = { y0: yc - 2, y1: yc + 2, x0: R.x + 1, x1: R.x + R.w - 1 };
    }
    for (let k = 0; k < node.length; k++) if (deg[k] === 1 || rnd() < (o.rooms ?? .35)) { const [x, y] = node[k]; box(m, R, x - 2, y - 2, 5, 5, FLOOR, fv); if (!o.track || Math.abs(y - (R.y + (R.h >> 1))) > 5) point(m, x, y, 'nook'); m.lights.push({ x: x + .5, y: y + .5, r: 5 }); }
    if (o.water) for (let y = R.y + 2; y < R.y + R.h - 2; y++) for (let x = R.x + 2; x < R.x + R.w - 2; x++) { // water down the middle of every passage
      let all = m.t[I(m, x, y)] === FLOOR;
      for (let j = -1; j <= 1 && all; j++) for (let i = -1; i <= 1 && all; i++) { const t = m.t[I(m, x + i, y + j)]; if (t !== FLOOR && t !== WATER) all = false; }
      if (all && rnd() < .85) m.t[I(m, x, y)] = WATER;
    }
    scatter(m, R, rnd, Math.round(R.w * R.h / 300), 'crate', 0);
  },
};
export const MAKERS = Object.keys(MAKE);

// Breadth-first distances over the tiles a person can walk (doors and gates count as open).
export const walkable = t => t === FLOOR || t === WATER || t === DOOR || t === GATE;
export function flood(m, sources, pass = walkable, max = 1e9) {
  const d = new Int32Array(m.w * m.h).fill(-1), q = new Int32Array(m.w * m.h); let head = 0, tail = 0;
  for (const s of sources) if (d[s] < 0) { d[s] = 0; q[tail++] = s; }
  const w = m.w, t = m.t;
  while (head < tail) {
    const c = q[head++], dc = d[c]; if (dc >= max) continue;
    const x = c % w;
    if (x > 0 && d[c - 1] < 0 && pass(t[c - 1])) { d[c - 1] = dc + 1; q[tail++] = c - 1; }
    if (x < w - 1 && d[c + 1] < 0 && pass(t[c + 1])) { d[c + 1] = dc + 1; q[tail++] = c + 1; }
    if (c >= w && d[c - w] < 0 && pass(t[c - w])) { d[c - w] = dc + 1; q[tail++] = c - w; }
    if (c + w < t.length && d[c + w] < 0 && pass(t[c + w])) { d[c + w] = dc + 1; q[tail++] = c + w; }
  }
  return d;
}

// Build a chapter's ground from its definition:
//   { seed, from: 'W', to: 'E', parts: [[name, maker, x, y, w, h, options, theme], ...] }
// A safe room is added before the first part (on its `from` side) and after the last (on its `to` side).
// Each part must share a wall with the next; the gateway between part k and part k+1 is gate k (gate 0 is
// the first safe room's door, and the last gate is the way into the last safe room).
export function build(def) {
  const rnd = mulberry(def.seed || 1), SR = 7;
  const stick = (P, side, f) => { // a safe room against one side of a part
    const along = side === 'W' || side === 'E' ? P.y + Math.round((P.h - SR) * f) : P.x + Math.round((P.w - SR) * f);
    return side === 'W' ? [P.x - SR, along] : side === 'E' ? [P.x + P.w, along] : side === 'N' ? [along, P.y - SR] : [along, P.y + P.h];
  };
  const parts = def.parts.map(([name, gen, x, y, w, h, o, th]) => ({ name, gen, x, y, w, h, o: o || {}, th: th || def.th || 'city' }));
  const first = parts[0], last = parts[parts.length - 1];
  const [sx, sy] = stick(first, def.from || 'W', def.fromAt ?? .5), [ex, ey] = stick(last, def.to || 'E', def.toAt ?? .5);
  parts.unshift({ name: 'start', gen: 'safe', x: sx, y: sy, w: SR, h: SR, o: {}, th: first.th });
  parts.push({ name: 'end', gen: 'safe', x: ex, y: ey, w: SR, h: SR, o: {}, th: last.th });
  const minX = Math.min(...parts.map(p => p.x)) - 1, minY = Math.min(...parts.map(p => p.y)) - 1;
  for (const p of parts) { p.x -= minX; p.y -= minY; p.ports = []; }
  const w = Math.max(...parts.map(p => p.x + p.w)) + 1, h = Math.max(...parts.map(p => p.y + p.h)) + 1;
  const m = { w, h, t: new Uint8Array(w * h).fill(WALL), v: new Uint8Array(w * h).fill(9), f: new Uint8Array(w * h), part: new Uint8Array(w * h), keep: new Uint8Array(w * h), props: [], pts: [], marks: {}, lights: [], gates: [], parts, name: def.n };
  // where each part meets the next
  const links = parts.slice(0, -1).map((_, k) => [k, k + 1]).concat((def.links || []).map(([a, b]) => [a + 1, b + 1]));
  const cuts = [];
  for (const [ia, ib] of links) {
    const A = parts[ia], B = parts[ib]; let cut = null;
    for (const [P, Q, flip] of [[A, B, false], [B, A, true]]) {
      if (P.x + P.w === Q.x) { const lo = Math.max(P.y, Q.y) + 2, hi = Math.min(P.y + P.h, Q.y + Q.h) - 3; if (hi - lo >= 2) { const c = (lo + hi) >> 1; cut = { tiles: [-1, 0, 1].flatMap(k => [[P.x + P.w - 1, c + k], [Q.x, c + k]]), p: [P.x + P.w - 2, c], q: [Q.x + 1, c], flip }; } }
      if (P.y + P.h === Q.y) { const lo = Math.max(P.x, Q.x) + 2, hi = Math.min(P.x + P.w, Q.x + Q.w) - 3; if (hi - lo >= 2) { const c = (lo + hi) >> 1; cut = { tiles: [-1, 0, 1].flatMap(k => [[c + k, P.y + P.h - 1], [c + k, Q.y]]), p: [c, P.y + P.h - 2], q: [c, Q.y + 1], flip }; } }
      if (cut) break;
    }
    if (!cut) throw new Error(`${def.n}: part "${A.name}" does not share a wall with "${B.name}"`);
    const pa = cut.flip ? cut.q : cut.p, pb = cut.flip ? cut.p : cut.q;
    A.ports.push(pa); B.ports.push(pb);
    if (ib === ia + 1) { A.out = pa; B.in = pb; }
    cuts.push({ ...cut, pa, pb, main: ib === ia + 1, ia });
  }
  parts[0].in = parts[0].out; last.out = last.out || last.in;
  for (const [i, P] of parts.entries()) { P.i = i; if (!P.in) P.in = P.ports[0]; if (!P.out) P.out = P.ports[P.ports.length - 1]; }
  for (const P of parts) {
    for (const p of P.ports) keepClear(m, p[0], p[1], 1);
    MAKE[P.gen](m, P, P.o, mulberry(Math.floor(rnd() * 2 ** 31)));
    for (const p of P.ports) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const k = I(m, p[0] + i, p[1] + j); if (inR(P, p[0] + i, p[1] + j, 1) && m.t[k] !== FLOOR && m.t[k] !== WATER) { m.t[k] = FLOOR; m.v[k] = m.v[I(m, p[0], p[1])]; } }
    // every gateway of a part must be reachable from its first: if the maker left one cut off, dig to it
    const d = flood({ w, h, t: m.t }, [I(m, P.in[0], P.in[1])], t => walkable(t));
    for (const p of P.ports) if (d[I(m, p[0], p[1])] < 0) { m.dug = (m.dug || 0) + 1; lane(m, P, P.in, p, 2, m.v[I(m, P.in[0], P.in[1])], rnd() < .5); }
  }
  for (const c of cuts) {
    const fv = m.v[I(m, c.pa[0], c.pa[1])];
    for (const [x, y] of c.tiles) { m.t[I(m, x, y)] = FLOOR; m.v[I(m, x, y)] = fv; }
    if (c.main) m.gates[c.ia] = { tiles: c.tiles.filter((_, k) => k % 2 === (c.flip ? 1 : 0)).map(([x, y]) => I(m, x, y)), x: c.pa[0] + .5, y: c.pa[1] + .5, bx: c.pb[0] + .5, by: c.pb[1] + .5 };
  }
  for (const k of [0, m.gates.length - 1]) for (const i of m.gates[k].tiles) m.t[i] = DOOR; // the safe rooms' doors
  // distances from the start and from the end, the way through, and how far along it everything is
  const S = parts[0], E = parts[parts.length - 1];
  m.start = [S.x + 3.5, S.y + 3.5]; m.end = [E.x + 3.5, E.y + 3.5];
  m.dStart = flood(m, [I(m, S.x + 3, S.y + 3)]); m.dEnd = flood(m, [I(m, E.x + 3, E.y + 3)]);
  m.len = m.dStart[I(m, E.x + 3, E.y + 3)];
  for (let i = 0; i < m.t.length; i++) if (m.dStart[i] < 0 && (m.t[i] === FLOOR || m.t[i] === WATER || m.t[i] === DOOR)) { m.t[i] = WALL; m.v[i] = 0; } // a pocket nobody can reach is solid
  if (m.len < 0) throw new Error(`${def.n}: there is no way from the start to the end`);
  m.path = [];
  for (let c = I(m, E.x + 3, E.y + 3); ;) {
    m.path.push(c); if (!m.dStart[c]) break;
    c = [c - 1, c + 1, c - w, c + w].find(n => m.dStart[n] === m.dStart[c] - 1);
  }
  m.path.reverse();
  m.dPath = flood(m, m.path);
  m.pts = m.pts.filter(p => m.dStart[I(m, p.x | 0, p.y | 0)] > 0 && walkable(m.t[I(m, p.x | 0, p.y | 0)])).map(p => { const i = I(m, p.x | 0, p.y | 0); return { ...p, i, prog: Math.min(1, m.dStart[i] / m.len), off: m.dPath[i], part: m.part[i] }; }).sort((a, b) => a.prog - b.prog);
  delete m.keep;
  return m;
}
// The ground as text, for looking at a chapter without a screen.
export function ascii(m) {
  const ch = ['.', '#', 'o', '~', '+', '='], rows = [], onPath = new Set(m.path), pt = new Set(m.pts.map(p => p.i));
  for (let y = 0; y < m.h; y++) { let s = ''; for (let x = 0; x < m.w; x++) { const i = y * m.w + x; s += m.t[i] === WALL && m.v[i] === 9 ? ' ' : pt.has(i) ? 'x' : onPath.has(i) && m.t[i] === FLOOR ? '*' : ch[m.t[i]]; } rows.push(s); }
  return rows.join('\n');
}
