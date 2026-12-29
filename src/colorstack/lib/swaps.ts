import { type LayerPlan, idx } from './plan.ts';

export interface SwapEntry {
  layer: number;   // 1-based layer number, as on Bambu Studio's layer slider
  zMm: number;     // height of the top of that layer
  slot: number;    // AMS slot to switch to
  filament: number; // index into plan.filaments
}

/**
 * Swap list for a plan where every layer uses one filament (a layer stack).
 * Returns null when some layer holds more than one filament: such plans need
 * the 3MF, because the swaps happen inside layers.
 */
export function swapList(plan: LayerPlan): SwapEntry[] | null {
  const { width: w, height: h } = plan;
  const out: SwapEntry[] = [];
  let z0 = 0, last = -1;
  for (let z = 0; z < plan.layerHeights.length; z++) {
    z0 += plan.layerHeights[z];
    let only = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const f = plan.mask[idx(plan, x, y, z)];
      if (f < 0) continue;
      if (only === -1) only = f;
      else if (f !== only) return null;
    }
    if (only < 0) continue;
    if (only !== last) out.push({ layer: z + 1, zMm: +z0.toFixed(3), slot: plan.filaments[only].slot, filament: only });
    last = only;
  }
  return out;
}

/** Plain-text swap list: the first entry is the starting filament. */
export function swapListText(entries: SwapEntry[], names: string[]): string {
  return entries.map((e, i) => (i === 0
    ? `Start with slot ${e.slot} (${names[e.filament]})`
    : `Layer ${e.layer} (Z ${e.zMm.toFixed(2)} mm): change to slot ${e.slot} (${names[e.filament]})`)).join('\n');
}
