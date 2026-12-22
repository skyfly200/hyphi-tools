import type { RGB } from './color.ts';
import type { Filament } from './filament.ts';
import { backlitFromAmounts } from './model.ts';

/** A vertical mix: how many layers of each filament one column holds. */
export interface Recipe {
  counts: number[];
  color: RGB; // predicted backlit color, linear
}

/** Every way to split `layers` layers between the filaments (compositions). */
export function enumerateCounts(layers: number, filaments: number): number[][] {
  const out: number[][] = [];
  const cur = new Array(filaments).fill(0);
  const rec = (i: number, left: number) => {
    if (i === filaments - 1) { cur[i] = left; out.push([...cur]); return; }
    for (let n = left; n >= 0; n--) { cur[i] = n; rec(i + 1, left - n); }
  };
  rec(0, layers);
  return out;
}

export interface RecipeOptions {
  layers: number;
  layerHeight: number;
  /** Allow layers of more than one filament in a column (vertical mixing). */
  mix: boolean;
  /** Minimum layers of a filament once it is used in a column (avoids 1-layer slivers). */
  minRun?: number;
}

export function buildRecipes(filaments: Filament[], light: RGB, opt: RecipeOptions): Recipe[] {
  const all = opt.mix
    ? enumerateCounts(opt.layers, filaments.length)
    : filaments.map((_, i) => filaments.map((__, j) => (i === j ? opt.layers : 0)));
  const minRun = opt.minRun ?? 1;
  return all
    .filter((c) => c.every((n) => n === 0 || n >= minRun))
    .map((counts) => ({
      counts,
      color: backlitFromAmounts(counts.map((n) => n * opt.layerHeight), filaments, light),
    }));
}
