import { type RGB, srgbToLinear, linearToSrgb } from './color.ts';
import { K_ATTEN, type Filament } from './filament.ts';
import { emptyPlan, idx, type LayerPlan } from './plan.ts';

/**
 * Staircase test piece for one filament: `steps` pads, each one layer thicker
 * than the last. Print it in one filament (no swaps), hold it over a light,
 * photograph it with a bare-light reference next to it.
 */
export function staircasePlan(f: Filament, steps = 10, layerHeight = 0.08, padMm = 8, cellMm = 0.4, firstLayerMm = layerHeight): LayerPlan {
  const pad = Math.round(padMm / cellMm);
  const heights = new Array(steps).fill(layerHeight);
  heights[0] = firstLayerMm;
  const plan = emptyPlan(pad * steps, pad, cellMm, heights, [f]);
  for (let s = 0; s < steps; s++) for (let y = 0; y < pad; y++) for (let x = s * pad; x < (s + 1) * pad; x++)
    for (let z = 0; z <= s; z++) plan.mask[idx(plan, x, y, z)] = 0;
  return plan;
}

/** Thickness of each staircase step (mm), thinnest first. Step 1 is the first layer alone. */
export function stepThicknesses(steps: number, layerHeight: number, firstLayerMm = layerHeight): number[] {
  return Array.from({ length: steps }, (_, s) => +(firstLayerMm + s * layerHeight).toFixed(4));
}

/**
 * Read step colors from a photo of the lit staircase. p0 is the middle of the
 * thinnest step and p1 the middle of the thickest; the steps are taken as
 * evenly spaced between them. Each sample averages a square of `radius` pixels
 * around its point. Returns sRGB 0-255.
 */
export function sampleSteps(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number,
  p0: { x: number; y: number }, p1: { x: number; y: number }, steps: number, radius = 4): RGB[] {
  const out: RGB[] = [];
  for (let s = 0; s < steps; s++) {
    const t = steps === 1 ? 0 : s / (steps - 1);
    out.push(samplePoint(rgba, w, h, { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t }, radius));
  }
  return out;
}

/** Average sRGB color of a square around one point (averaged in linear light). */
export function samplePoint(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number, p: { x: number; y: number }, radius = 4): RGB {
  let r = 0, g = 0, b = 0, n = 0;
  const cx = Math.round(p.x), cy = Math.round(p.y);
  for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const q = (y * w + x) * 4;
    r += srgbToLinear(rgba[q]); g += srgbToLinear(rgba[q + 1]); b += srgbToLinear(rgba[q + 2]); n++;
  }
  if (n === 0) return [0, 0, 0];
  return [r / n, g / n, b / n].map((v) => Math.round(linearToSrgb(v))) as RGB;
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
