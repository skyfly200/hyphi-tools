import { type RGB, srgbToLinear } from './color.ts';
import { K_ATTEN, type Filament } from './filament.ts';
import { emptyPlan, idx, type LayerPlan } from './plan.ts';

/**
 * Staircase test piece for one filament: `steps` pads, each one layer thicker
 * than the last. Print it in one filament (no swaps), hold it over a light,
 * photograph it with a bare-light reference next to it.
 */
export function staircasePlan(f: Filament, steps = 10, layerHeight = 0.08, padMm = 8, cellMm = 0.4): LayerPlan {
  const pad = Math.round(padMm / cellMm);
  const plan = emptyPlan(pad * steps, pad, cellMm, new Array(steps).fill(layerHeight), [f]);
  for (let s = 0; s < steps; s++) for (let y = 0; y < pad; y++) for (let x = s * pad; x < (s + 1) * pad; x++)
    for (let z = 0; z <= s; z++) plan.mask[idx(plan, x, y, z)] = 0;
  return plan;
}

export interface StepSample { thicknessMm: number; rgb: RGB } // sRGB 0-255 from the photo

/**
 * Fit per-channel TD from photo samples. -ln(T) = (K / TD) * t is a line through
 * zero, so the slope is sum(t * y) / sum(t * t). Samples that are near black or
 * near the reference are dropped because camera noise dominates there.
 */
export function fitTd(samples: StepSample[], reference: RGB): RGB {
  const ref = reference.map(srgbToLinear);
  return [0, 1, 2].map((c) => {
    let sty = 0, stt = 0;
    for (const s of samples) {
      const T = srgbToLinear(s.rgb[c]) / Math.max(ref[c], 1e-6);
      if (T <= 0.01 || T >= 0.98) continue;
      const y = -Math.log(T);
      sty += s.thicknessMm * y; stt += s.thicknessMm * s.thicknessMm;
    }
    if (stt === 0 || sty <= 0) return NaN;
    return K_ATTEN / (sty / stt);
  }) as RGB;
}
