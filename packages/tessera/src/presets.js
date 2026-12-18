// Ready-made targets: VOX (the cube build), the Orb (geodesic Lattice with domed Facets) and an ornament.
import { meshFromSolid } from './mesh.js';
import { dist, centroid, newell } from './vec.js';
import { fitMesh } from './fit.js';

function icosphere(freq, radius = 1) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pos = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let tri = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = p => { const l = Math.hypot(...p); return p.map(v => v / l); };
  pos = pos.map(unit);
  for (let f = 1; f < freq; f++) {
    const cache = new Map(), mid = (a, b) => { const k = a < b ? `${a}|${b}` : `${b}|${a}`; if (!cache.has(k)) { cache.set(k, pos.length); pos.push(unit(pos[a].map((v, i) => (v + pos[b][i]) / 2))); } return cache.get(k); };
    const next = [];
    for (const [a, b, c] of tri) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    tri = next;
  }
  return { positions: pos.map(p => p.map(v => v * radius)), triangles: tri };
}
export { icosphere };

/** VOX: the cube build. A cube of side `sizeMm`, one flat Facet per face. */
export function voxCube(sizeMm = 80) {
  const s = sizeMm / 2, v = [[-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s], [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
  return fitMesh(meshFromSolid({ vertices: v, faces }), { flatDeg: 1 });
}

/** The Orb: a geodesic Lattice with domed Facets. Straight edges and flange match the flat Facets; only the face bulges. */
export function orb({ radiusMm = 100, freq = 1, standard } = {}) {
  const mesh = icosphere(freq, radiusMm);
  const domeHeight = pts => { const r = Math.max(...pts.map(p => dist(p, centroid(pts)))), R = radiusMm; return R - Math.sqrt(Math.max(0, R * R - r * r)); };
  return fitMesh(mesh, { flatDeg: 0.1, domeHeight, standard, segment: false });
}

/** Ornament: a small solid where every panel is a single-LED face. */
export function ornament(solid, { sizeMm = 60 } = {}) {
  return fitMesh(meshFromSolid(solid), { flatDeg: 1, sizeMm });
}
void newell;
