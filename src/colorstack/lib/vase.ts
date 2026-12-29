import type { RGB } from './color.ts';
import type { Filament } from './filament.ts';
import { transmittance } from './filament.ts';

export interface VaseStop {
  fromMm: number;   // this filament starts at this height
  filament: number; // index into filaments
}

export interface VaseOptions {
  heightMm: number;
  layerHeight: number;
  firstLayerMm: number;
  stops: VaseStop[];
  /** Height of each blend zone (mm) where two filaments alternate by layer. 0 = hard change. */
  blendMm: number;
}

export interface VasePlan {
  layers: number[];      // filament index per layer, bottom first
  layerTops: number[];   // mm
  swaps: { layer: number; zMm: number; filament: number }[]; // 1-based layer numbers
}

/**
 * Color by height for a vase-mode (single wall) print. Each filament starts at
 * its stop. With blendMm > 0 the change is spread over that height: layers
 * alternate between the two filaments, and the share of the new one rises
 * evenly (error diffusion along Z), so the wall fades instead of banding.
 * Every alternation is an AMS swap, so blend zones cost purge.
 */
export function planVase(o: VaseOptions): VasePlan {
  const stops = [...o.stops].sort((a, b) => a.fromMm - b.fromMm);
  const n = Math.max(1, 1 + Math.round((o.heightMm - o.firstLayerMm) / o.layerHeight));
  const tops: number[] = [];
  for (let z = 0; z < n; z++) tops.push(o.firstLayerMm + z * o.layerHeight);
  const layers: number[] = [];
  let err = 0;
  for (let z = 0; z < n; z++) {
    const mid = tops[z] - (z === 0 ? o.firstLayerMm : o.layerHeight) / 2;
    // Which stop are we in, and are we inside the blend zone before the next one?
    let k = 0;
    for (let i = 0; i < stops.length; i++) if (mid >= stops[i].fromMm) k = i;
    let f = stops[k].filament;
    const next = stops[k + 1];
    if (o.blendMm > 0 && next && mid > next.fromMm - o.blendMm) {
      const share = (mid - (next.fromMm - o.blendMm)) / o.blendMm; // 0 -> 1
      err += share;
      if (err >= 0.5) { f = next.filament; err -= 1; }
    } else err = 0;
    layers.push(f);
  }
  const swaps: VasePlan['swaps'] = [];
  layers.forEach((f, z) => { if (z === 0 || f !== layers[z - 1]) swaps.push({ layer: z + 1, zMm: +tops[z].toFixed(3), filament: f }); });
  return { layers, layerTops: tops, swaps };
}

/**
 * Backlit color of the wall at each layer: light through one wall of
 * `wallMm` (about one line width in vase mode).
 */
export function vaseColors(plan: VasePlan, filaments: Filament[], light: RGB, wallMm = 0.45): RGB[] {
  return plan.layers.map((f) => {
    const t = transmittance(filaments[f], wallMm);
    return [light[0] * t[0], light[1] * t[1], light[2] * t[2]] as RGB;
  });
}
