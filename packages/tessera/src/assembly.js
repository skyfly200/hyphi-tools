// Assembly: the common currency of all three modes. A welded vertex table plus panels that index into it.
//   { vertices: [[x,y,z]...], panels: [{ id, kind: 'flat'|'domed'|'segment', verts: [vertexIndex...], domeHeightMm? }] }
// Panel vertices wind counter-clockwise seen from outside (outward normal by the right-hand rule).
import { sub, cross, dot, len, norm, newell, centroid, dist, mul, add } from './vec.js';

/** Weld panels given as position loops into one vertex table. */
export function weld(loops, { tol = 1e-3 } = {}) {
  const vertices = [], grid = new Map();
  const key = (x, y, z) => `${Math.round(x / tol)},${Math.round(y / tol)},${Math.round(z / tol)}`;
  const find = p => {
    const [cx, cy, cz] = p.map(v => Math.round(v / tol));
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const hit = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
      if (hit !== undefined && dist(vertices[hit], p) <= tol) return hit;
    }
    const i = vertices.length; vertices.push(p.slice()); grid.set(key(...p), i); return i;
  };
  return { vertices, indexLoop: loop => loop.map(find) };
}

export function makeAssembly(panels, { tol = 1e-3 } = {}) {
  const w = weld(null, { tol });
  const out = panels.map((p, i) => ({ ...p, id: p.id ?? `P${i}`, verts: w.indexLoop(p.loop) }));
  for (const p of out) delete p.loop;
  return { vertices: w.vertices, panels: out };
}

/** Derived geometry for one panel. */
export function panelGeometry(asm, panel) {
  const pts = panel.verts.map(i => asm.vertices[i]);
  const { normal, area } = newell(pts);
  const edges = panel.verts.map((v, k) => {
    const w = panel.verts[(k + 1) % panel.verts.length];
    return { a: v, b: w, length: dist(asm.vertices[v], asm.vertices[w]) };
  });
  return { pts, normal, area, center: centroid(pts), edges };
}

/** Undirected edge key. */
export const ekey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** A regular n-gon of side `edge` lying in the XY plane, centred on the origin, facing +Z. */
export function regularPolygon(n, edge) {
  const R = edge / (2 * Math.sin(Math.PI / n));
  return Array.from({ length: n }, (_, k) => [R * Math.cos((2 * Math.PI * k) / n), R * Math.sin((2 * Math.PI * k) / n), 0]);
}

/**
 * Snap a new regular n-gon onto edge (p,q) of an existing panel, folded by `foldDeg` (0 = coplanar continuation,
 * 90 = cube corner, positive folds inward as a convex solid closes). Returns the new loop in world space,
 * wound so the shared edge runs q to p and the normal points outward. Used by generate and manual modes.
 */
export function snapPolygon(asm, panel, edgeIndex, sides, foldDeg, edgeLength) {
  const g = panelGeometry(asm, panel);
  const e = g.edges[edgeIndex];
  const p = asm.vertices[e.a], q = asm.vertices[e.b];
  const L = edgeLength ?? e.length;
  const ev = norm(sub(q, p)), m = mul(add(p, q), 0.5);
  let d = sub(g.center, m); d = norm(sub(d, mul(ev, dot(d, ev)))); // inward, perpendicular to the edge, in the panel plane
  const phi = (foldDeg * Math.PI) / 180;
  const dir = add(mul(mul(d, -1), Math.cos(phi)), mul(g.normal, -Math.sin(phi)));
  const x = mul(ev, -1), apothem = L / (2 * Math.tan(Math.PI / sides)), R = L / (2 * Math.sin(Math.PI / sides));
  const c = add(m, mul(dir, apothem));
  // vertex 0 sits at q, vertex 1 at p: angles -90deg -/+ 180/n about the centre, in the (x, dir) basis
  return Array.from({ length: sides }, (_, k) => {
    const a = -Math.PI / 2 - Math.PI / sides + (2 * Math.PI * k) / sides;
    // plane coords relative to the centre: x along -ev, y along dir; the edge is at y = -apothem
    return add(c, add(mul(x, R * Math.cos(a)), mul(dir, R * Math.sin(a) + 0)));
  });
}
