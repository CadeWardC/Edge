// Geography with no browser in it: distances, the map projection and the country shapes.

const RAD = Math.PI / 180;
export const EARTH_KM = 6371;

// Great-circle distance in kilometres.
export function distanceKm(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Points along the great circle between two places, as [lat, lon] pairs.
export function greatCircle(lat1, lon1, lat2, lon2, n = 48) {
  const p1 = lat1 * RAD, l1 = lon1 * RAD, p2 = lat2 * RAD, l2 = lon2 * RAD;
  const d = distanceKm(lat1, lon1, lat2, lon2) / EARTH_KM;
  if (d < 1e-6) return [[lat1, lon1], [lat2, lon2]];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, a = Math.sin((1 - f) * d) / Math.sin(d), b = Math.sin(f * d) / Math.sin(d);
    const x = a * Math.cos(p1) * Math.cos(l1) + b * Math.cos(p2) * Math.cos(l2);
    const y = a * Math.cos(p1) * Math.sin(l1) + b * Math.cos(p2) * Math.sin(l2);
    const z = a * Math.sin(p1) + b * Math.sin(p2);
    out.push([Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD]);
  }
  return out;
}

// ---- the globe ----
// A place as a point on a ball of radius 1: x to the east of 0°N 0°E, y to the north pole, z out through 0°N 0°E.
export const toVec = (lat, lon) => { const p = lat * RAD, l = lon * RAD, c = Math.cos(p); return [c * Math.sin(l), Math.sin(p), c * Math.cos(l)]; };
// The turn that brings (lat0, lon0) to face the viewer, north up: nine numbers, row by row. After it, x is
// right on the screen, y is up, and z comes out of it, so a place can be seen when its z is above 0.
export function turn(lat0, lon0) {
  const sp = Math.sin(lat0 * RAD), cp = Math.cos(lat0 * RAD), sl = Math.sin(lon0 * RAD), cl = Math.cos(lon0 * RAD);
  return [cl, 0, -sl, -sp * sl, cp, -sp * cl, cp * sl, sp, cp * cl];
}
export const turned = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
// The place seen at (x, y) on the face of the ball (each from -1 to 1), as [lat, lon]; null off the ball.
export function seenAt(m, x, y) {
  const d = x * x + y * y;
  if (d > 1) return null;
  const z = Math.sqrt(1 - d), wx = m[0] * x + m[3] * y + m[6] * z, wy = m[1] * x + m[4] * y + m[7] * z, wz = m[2] * x + m[5] * y + m[8] * z;
  return [Math.asin(Math.max(-1, Math.min(1, wy))) / RAD, Math.atan2(wx, wz) / RAD];
}

// The country shapes arrive as TopoJSON-style arcs (see tools/build-data.mjs). This turns them into rings of
// longitude and latitude: [{ id, rings: [Float32Array of lon,lat pairs, ...] }, ...]
// With a step above 1 only every step-th point of each arc is kept (and its two ends), for a coarser outline.
// Neighbouring countries share the arc along their border, so thinned this way they still meet exactly.
// Which country a place is in: the id of the shape that holds it, or null out at sea. A place just off the
// shore (a harbour city, a tap a hair wide of the coast) counts as the country beside it.
export function countryAt(shapes, lat, lon) {
  const inside = (r, x, y) => {
    if (!r.box) { let w = 999, e = -999, s = 999, n = -999; for (let i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); e = Math.max(e, r[i]); s = Math.min(s, r[i + 1]); n = Math.max(n, r[i + 1]); } r.box = [w, e, s, n]; }
    const b = r.box;
    if (x < b[0] || x > b[1] || y < b[2] || y > b[3]) return false;
    let odd = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
    }
    return odd;
  };
  const at = (x, y) => { for (const s of shapes) { let odd = false; for (const r of s.rings) if (inside(r, x, y)) odd = !odd; if (odd) return s.id; } return null; };
  const here = at(lon, lat);
  if (here != null) return here;
  const wide = 1 / Math.max(0.2, Math.cos(lat * Math.PI / 180));
  for (const d of [0.12, 0.3]) for (let a = 0; a < 8; a++) {
    const id = at(lon + d * wide * Math.cos(a * Math.PI / 4), lat + d * Math.sin(a * Math.PI / 4));
    if (id != null) return id;
  }
  return null;
}
export function decodeWorld(world, step = 1) {
  const [sx, sy] = world.transform.scale, [tx, ty] = world.transform.translate;
  const arcs = world.arcs.map(arc => {
    // A short arc keeps at least four of its points, so a small island is still an island.
    const pts = [], last = arc.length - 1, st = Math.max(1, Math.min(step, Math.floor(last / 3)));
    let x = 0, y = 0;
    arc.forEach((p, i) => { x += p[0]; y += p[1]; if (i % st === 0 || i === last) pts.push(x * sx + tx, y * sy + ty); });
    return Float32Array.from(pts);
  });
  const ring = idx => {
    let n = 0;
    for (const a of idx) n += arcs[a < 0 ? ~a : a].length / 2 - 1;
    const out = new Float32Array((n + 1) * 2);
    let o = 0;
    idx.forEach((a, k) => {
      const pts = arcs[a < 0 ? ~a : a], m = pts.length / 2;
      for (let i = k ? 1 : 0; i < m; i++) { const j = a < 0 ? m - 1 - i : i; out[o++] = pts[j * 2]; out[o++] = pts[j * 2 + 1]; }
    });
    return out.subarray(0, o);
  };
  return world.countries.map(g => ({ id: g.id, rings: (g.type === 'Polygon' ? [g.arcs] : g.arcs).flatMap(poly => poly.map(ring)) }));
}
