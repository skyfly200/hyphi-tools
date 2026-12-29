import { type LayerPlan, idx } from './plan.ts';

export interface PurgeEstimate {
  swaps: number;
  layersWithSwaps: number;
  partGrams: number;
  purgeGrams: number;
  purgeRatio: number; // purge / part
  perFilamentGrams: number[];
}

export const PLA_DENSITY = 1.24; // g/cm3
export const PETG_DENSITY = 1.27;

/**
 * Count AMS swaps the way a slicer can order them: inside a layer each filament
 * prints once; the next layer starts with the filament the last one ended on
 * (snake order). flushGramsPerSwap is your setting: read it off Bambu Studio's
 * flush volume table for your colors (mm3 x density / 1000).
 */
export function estimatePurge(plan: LayerPlan, flushGramsPerSwap: number): PurgeEstimate {
  const { width: w, height: h } = plan;
  const nF = plan.filaments.length;
  const vol = new Array(nF).fill(0);
  let swaps = 0, layersWithSwaps = 0;
  let last = -1;
  for (let z = 0; z < plan.layerHeights.length; z++) {
    const present = new Set<number>();
    const cellVol = plan.cellMm * plan.cellMm * plan.layerHeights[z];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const f = plan.mask[idx(plan, x, y, z)];
      if (f >= 0) { present.add(f); vol[f] += cellVol; }
    }
    if (present.size === 0) continue;
    let seq = [...present].sort((a, b) => a - b);
    if (last >= 0 && present.has(last)) seq = [last, ...seq.filter((f) => f !== last)];
    else if (last >= 0 && seq[seq.length - 1] === last) seq.reverse();
    let layerSwaps = 0;
    for (const f of seq) { if (last >= 0 && f !== last) layerSwaps++; last = f; }
    swaps += layerSwaps;
    if (layerSwaps > 0) layersWithSwaps++;
  }
  const dens = (i: number) => (plan.filaments[i].material === 'PETG' ? PETG_DENSITY : PLA_DENSITY);
  const perFilamentGrams = vol.map((mm3, i) => (mm3 / 1000) * dens(i));
  const partGrams = perFilamentGrams.reduce((a, b) => a + b, 0);
  const purgeGrams = swaps * flushGramsPerSwap;
  return { swaps, layersWithSwaps, partGrams, purgeGrams, purgeRatio: partGrams > 0 ? purgeGrams / partGrams : 0, perFilamentGrams };
}
