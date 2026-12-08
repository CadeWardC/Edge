// Geography with no browser in it: distances, the map projection and the country shapes.

const RAD = Math.PI / 180;
export const EARTH_KM = 6371;
export const MAX_LAT = 84, MIN_LAT = -58;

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

// Mercator, with the whole world 1 unit wide: x runs 0..1 from 180°W to 180°E, y grows southward.
export const projX = lon => (lon + 180) / 360;
export const projY = lat => {
  const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
export const unprojX = x => x * 360 - 180;
export const unprojY = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;
export const WORLD_TOP = projY(MAX_LAT), WORLD_BOTTOM = projY(MIN_LAT);

// The country shapes arrive as TopoJSON-style arcs (see tools/build-data.mjs). This turns them into
// rings of projected points: [{ id, rings: [Float32Array of x,y pairs, ...] }, ...]
export function decodeWorld(world) {
  const [sx, sy] = world.transform.scale, [tx, ty] = world.transform.translate;
  const arcs = world.arcs.map(arc => {
    const pts = new Float32Array(arc.length * 2);
    let x = 0, y = 0;
    arc.forEach((p, i) => { x += p[0]; y += p[1]; pts[i * 2] = projX(x * sx + tx); pts[i * 2 + 1] = projY(y * sy + ty); });
    return pts;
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
