const R = 6371;
const rad = Math.PI / 180;
export function km(aLon, aLat, bLon, bLat) {
  const dLat = (bLat - aLat) * rad,
    dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function prepare(feature) {
  const g = feature.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  for (const p of polys)
    for (const [x, y] of p[0]) {
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    }
  return { p: feature.properties, polys, bbox: [w, s, e, n] };
}
export function contains({ polys, bbox }, x, y) {
  if (x < bbox[0] || x > bbox[2] || y < bbox[1] || y > bbox[3]) return false;
  for (const poly of polys) {
    let inside = false;
    for (const ring of poly)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i],
          [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    if (inside) return true;
  }
  return false;
}
/** Distance in km from a point to the closest edge, using a local flat projection. */
export function edgeKm({ polys }, x, y) {
  const kx = 111.32 * Math.cos(y * rad),
    ky = 110.57;
  let best = Infinity;
  for (const poly of polys)
    for (const ring of poly)
      for (let i = 1; i < ring.length; i++) {
        let ax = ring[i - 1][0] - x,
          bx = ring[i][0] - x;
        if (ax > 180) ax -= 360;
        else if (ax < -180) ax += 360;
        if (bx > 180) bx -= 360;
        else if (bx < -180) bx += 360;
        ax *= kx;
        bx *= kx;
        const ay = (ring[i - 1][1] - y) * ky,
          by = (ring[i][1] - y) * ky;
        const dx = bx - ax,
          dy = by - ay,
          l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
  return best;
}
