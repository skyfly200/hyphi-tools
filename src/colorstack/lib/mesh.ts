import { type LayerPlan, idx } from './plan.ts';

export interface Mesh { vertices: Float32Array; triangles: Uint32Array }

/**
 * Closed surface around all voxels of one filament. Faces are emitted where the
 * neighbor holds another filament or nothing, so each part is watertight and
 * parts touch face to face. Vertices are shared on the integer grid.
 */
export function filamentMesh(plan: LayerPlan, filament: number): Mesh {
  const { width: w, height: h } = plan;
  const nz = plan.layerHeights.length;
  const zTop = [0];
  for (const lh of plan.layerHeights) zTop.push(zTop[zTop.length - 1] + lh);
  const verts: number[] = [];
  const tris: number[] = [];
  const vmap = new Map<number, number>();
  const W1 = w + 1, H1 = h + 1;
  const vid = (i: number, j: number, k: number) => {
    const key = (k * H1 + j) * W1 + i;
    let v = vmap.get(key);
    if (v === undefined) {
      v = verts.length / 3;
      // Flip Y so image row 0 is at the far edge, as seen from above.
      verts.push(i * plan.cellMm, (h - j) * plan.cellMm, zTop[k]);
      vmap.set(key, v);
    }
    return v;
  };
  const at = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= nz ? -1 : plan.mask[idx(plan, x, y, z)];
  // quad as two triangles, a-b-c-d counter-clockwise seen from outside
  const quad = (a: number, b: number, c: number, d: number) => { tris.push(a, b, c, a, c, d); };
  for (let z = 0; z < nz; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (at(x, y, z) !== filament) continue;
    // Grid: i = x, j = y (image rows, +j goes toward -Y in model space), k = z
    if (at(x, y, z + 1) !== filament) quad(vid(x, y + 1, z + 1), vid(x + 1, y + 1, z + 1), vid(x + 1, y, z + 1), vid(x, y, z + 1));
    if (at(x, y, z - 1) !== filament) quad(vid(x, y, z), vid(x + 1, y, z), vid(x + 1, y + 1, z), vid(x, y + 1, z));
    if (at(x - 1, y, z) !== filament) quad(vid(x, y, z), vid(x, y + 1, z), vid(x, y + 1, z + 1), vid(x, y, z + 1));
    if (at(x + 1, y, z) !== filament) quad(vid(x + 1, y + 1, z), vid(x + 1, y, z), vid(x + 1, y, z + 1), vid(x + 1, y + 1, z + 1));
    if (at(x, y - 1, z) !== filament) quad(vid(x + 1, y, z), vid(x, y, z), vid(x, y, z + 1), vid(x + 1, y, z + 1));
    if (at(x, y + 1, z) !== filament) quad(vid(x, y + 1, z), vid(x + 1, y + 1, z), vid(x + 1, y + 1, z + 1), vid(x, y + 1, z + 1));
  }
  return { vertices: new Float32Array(verts), triangles: new Uint32Array(tris) };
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
