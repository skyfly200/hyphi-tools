import { type LayerPlan, idx } from './plan.ts';

export interface Mesh { vertices: Float32Array; triangles: Uint32Array }

/**
 * Closed surface around all voxels of one filament. Faces are emitted where the
 * neighbor holds another filament or nothing, so each part is watertight and
 * parts touch face to face.
 *
 * Vertices are shared on the integer grid, except where voxels of the same
 * filament touch only along an edge or at a corner: there each touching voxel
 * gets its own copy of the vertex. That keeps every edge on exactly two faces
 * (a 2-manifold surface), which slicers accept without repair.
 */
export function filamentMesh(plan: LayerPlan, filament: number): Mesh {
  const { width: w, height: h } = plan;
  const nz = plan.layerHeights.length;
  const zTop = [0];
  for (const lh of plan.layerHeights) zTop.push(zTop[zTop.length - 1] + lh);
  const verts: number[] = [];
  const tris: number[] = [];
  const vmap = new Map<number, number>();
  const gmap = new Map<number, Int8Array>();
  const W1 = w + 1, H1 = h + 1;
  const at = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= nz ? -1 : plan.mask[idx(plan, x, y, z)];
  // For a grid corner, split the 8 cells around it into groups that are joined
  // face to face. Octant bits: 1 = +x, 2 = +y, 4 = +z.
  const groups = (key: number, i: number, j: number, k: number) => {
    let g = gmap.get(key);
    if (g) return g;
    g = new Int8Array(8).fill(-1);
    const occ = (o: number) => at(i - 1 + (o & 1), j - 1 + ((o >> 1) & 1), k - 1 + ((o >> 2) & 1)) === filament;
    for (let o = 0; o < 8; o++) {
      if (!occ(o) || g[o] >= 0) continue;
      const stack = [o];
      g[o] = o;
      while (stack.length) {
        const a = stack.pop()!;
        for (const bit of [1, 2, 4]) {
          const b = a ^ bit;
          if (g[b] < 0 && occ(b)) { g[b] = o; stack.push(b); }
        }
      }
    }
    gmap.set(key, g);
    return g;
  };
  const vid = (i: number, j: number, k: number, x: number, y: number, z: number) => {
    const corner = (k * H1 + j) * W1 + i;
    const o = (x - (i - 1)) | ((y - (j - 1)) << 1) | ((z - (k - 1)) << 2);
    const key = corner * 8 + groups(corner, i, j, k)[o];
    let v = vmap.get(key);
    if (v === undefined) {
      v = verts.length / 3;
      // Flip Y so image row 0 is at the far edge, as seen from above.
      verts.push(i * plan.cellMm, (h - j) * plan.cellMm, zTop[k]);
      vmap.set(key, v);
    }
    return v;
  };
  // quad as two triangles, a-b-c-d counter-clockwise seen from outside
  const quad = (a: number, b: number, c: number, d: number) => { tris.push(a, b, c, a, c, d); };
  for (let z = 0; z < nz; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (at(x, y, z) !== filament) continue;
    const V = (i: number, j: number, k: number) => vid(i, j, k, x, y, z);
    // Grid: i = x, j = y (image rows, +j goes toward -Y in model space), k = z
    if (at(x, y, z + 1) !== filament) quad(V(x, y + 1, z + 1), V(x + 1, y + 1, z + 1), V(x + 1, y, z + 1), V(x, y, z + 1));
    if (at(x, y, z - 1) !== filament) quad(V(x, y, z), V(x + 1, y, z), V(x + 1, y + 1, z), V(x, y + 1, z));
    if (at(x - 1, y, z) !== filament) quad(V(x, y, z), V(x, y + 1, z), V(x, y + 1, z + 1), V(x, y, z + 1));
    if (at(x + 1, y, z) !== filament) quad(V(x + 1, y + 1, z), V(x + 1, y, z), V(x + 1, y, z + 1), V(x + 1, y + 1, z + 1));
    if (at(x, y - 1, z) !== filament) quad(V(x + 1, y, z), V(x, y, z), V(x, y, z + 1), V(x + 1, y, z + 1));
    if (at(x, y + 1, z) !== filament) quad(V(x, y + 1, z), V(x + 1, y + 1, z), V(x + 1, y + 1, z + 1), V(x, y + 1, z + 1));
  }
  return { vertices: new Float32Array(verts), triangles: new Uint32Array(tris) };
}

/** True when every edge is on exactly two triangles, used once in each direction. */
export function isManifold(m: Mesh): boolean {
  const edges = new Map<string, number>();
  for (let t = 0; t < m.triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = m.triangles[t + e], b = m.triangles[t + ((e + 1) % 3)];
      const k = a + '>' + b;
      if (edges.has(k)) return false;
      edges.set(k, 1);
    }
  }
  for (const k of edges.keys()) {
    const [a, b] = k.split('>');
    if (!edges.has(b + '>' + a)) return false;
  }
  return true;
}

/** Signed volume (mm3); positive when triangles face outward. */
export function meshVolume(m: Mesh): number {
  let v = 0;
  const p = m.vertices;
  for (let t = 0; t < m.triangles.length; t += 3) {
    const a = m.triangles[t] * 3, b = m.triangles[t + 1] * 3, c = m.triangles[t + 2] * 3;
    v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
  }
  return v;
}

/**
 * True when the surface has no holes: every directed edge is matched by the
 * same number of opposite edges. Two voxels that touch only along an edge
 * share that edge four times; slicers handle this, so it counts as closed.
 */
export function isClosed(m: Mesh): boolean {
  const edges = new Map<string, number>();
  for (let t = 0; t < m.triangles.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = m.triangles[t + e], b = m.triangles[t + ((e + 1) % 3)];
      edges.set(a + '>' + b, (edges.get(a + '>' + b) ?? 0) + 1);
    }
  }
  for (const [k, n] of edges) {
    const [a, b] = k.split('>');
    if (edges.get(b + '>' + a) !== n) return false;
  }
  return true;
}
