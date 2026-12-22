import type { Filament } from './filament.ts';

/**
 * A voxel plan for a flat print. mask[z * w * h + y * w + x] holds the filament
 * index for that cell and layer, or -1 for empty. Layer 0 is on the bed.
 */
export interface LayerPlan {
  width: number;          // cells in X
  height: number;         // cells in Y
  cellMm: number;         // cell size in X and Y (>= one extrusion line)
  layerHeights: number[]; // mm, bottom first
  mask: Int8Array;
  filaments: Filament[];
}

export function emptyPlan(width: number, height: number, cellMm: number, layerHeights: number[], filaments: Filament[]): LayerPlan {
  const mask = new Int8Array(width * height * layerHeights.length).fill(-1);
  return { width, height, cellMm, layerHeights, mask, filaments };
}

export const idx = (p: LayerPlan, x: number, y: number, z: number) => z * p.width * p.height + y * p.width + x;

/** Total thickness of each filament in one cell's column, in mm. */
export function columnAmounts(p: LayerPlan, x: number, y: number): number[] {
  const amounts = new Array(p.filaments.length).fill(0);
  for (let z = 0; z < p.layerHeights.length; z++) {
    const f = p.mask[idx(p, x, y, z)];
    if (f >= 0) amounts[f] += p.layerHeights[z];
  }
  return amounts;
}
