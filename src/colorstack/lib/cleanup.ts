import { type LayerPlan, idx } from './plan.ts';

/**
 * Remove places where cells of one filament touch only along an edge. A mesh
 * cannot be a clean (2-manifold) surface there: four faces meet on one edge,
 * and slicers have to repair it. For each such pair, one of the two cells
 * between them takes the pair's filament (a filled cell is preferred over an
 * empty one, so the part's outline stays the same). Recoloring can create new
 * pairs, so it repeats until none are left.
 *
 * Changes the plan in place; returns how many cells changed.
 */
export function removeEdgeContacts(plan: LayerPlan, maxPasses = 30): number {
  const { width: w, height: h } = plan;
  const nz = plan.layerHeights.length;
  const at = (x: number, y: number, z: number) => plan.mask[idx(plan, x, y, z)];
  const set = (x: number, y: number, z: number, f: number) => { plan.mask[idx(plan, x, y, z)] = f; };
  // The three planes: (x,y) inside a layer, (x,z) and (y,z) across layers.
  const planes: [number, number, number, number, number, number][] = [
    [1, 0, 0, 0, 1, 0],
    [1, 0, 0, 0, 0, 1],
    [0, 1, 0, 0, 0, 1],
  ];
  let changed = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    let n = 0;
    for (const [ux, uy, uz, vx, vy, vz] of planes) {
      for (let z = 0; z + uz + vz < nz; z++) for (let y = 0; y + uy + vy < h; y++) for (let x = 0; x + ux + vx < w; x++) {
        const a = at(x, y, z), b = at(x + ux + vx, y + uy + vy, z + uz + vz);
        const c = at(x + ux, y + uy, z + uz), d = at(x + vx, y + vy, z + vz);
        // Diagonal a-b of one filament with neither cell between them that filament.
        if (a >= 0 && a === b && c !== a && d !== a) {
          if (c >= 0 || d < 0) set(x + ux, y + uy, z + uz, a); else set(x + vx, y + vy, z + vz, a);
          n++;
        } else if (c >= 0 && c === d && a !== c && b !== c) {
          if (a >= 0 || b < 0) set(x, y, z, c); else set(x + ux + vx, y + uy + vy, z + uz + vz, c);
          n++;
        }
      }
    }
    changed += n;
    if (n === 0) break;
  }
  return changed;
}
