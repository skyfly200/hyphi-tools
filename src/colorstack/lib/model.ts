import type { RGB } from './color.ts';
import { type Filament, transmittance } from './filament.ts';
import { hexToLinear } from './color.ts';

export interface Segment { filament: number; thickness: number }

/**
 * Backlit color: light through the column. Beer-Lambert per channel, so the
 * result depends only on how much of each filament the light crosses, not on
 * the order. This is why grouping layers by filament costs no color accuracy
 * for backlit parts and saves AMS swaps.
 */
export function backlitColor(column: Segment[], filaments: Filament[], light: RGB): RGB {
  const out: RGB = [light[0], light[1], light[2]];
  for (const s of column) {
    const t = transmittance(filaments[s.filament], s.thickness);
    out[0] *= t[0]; out[1] *= t[1]; out[2] *= t[2];
  }
  return out;
}

/** Backlit color from per-filament total thickness. */
export function backlitFromAmounts(amountsMm: number[], filaments: Filament[], light: RGB): RGB {
  const out: RGB = [light[0], light[1], light[2]];
  amountsMm.forEach((mm, i) => {
    if (mm <= 0) return;
    const t = transmittance(filaments[i], mm);
    out[0] *= t[0]; out[1] *= t[1]; out[2] *= t[2];
  });
  return out;
}

/**
 * Front-lit (room light) approximation, top layer first. Each layer reflects
 * its own color in proportion to what it blocks, and passes the rest down and
 * back up. Order matters here: top layers dominate.
 */
export function frontlitColor(columnTopFirst: Segment[], filaments: Filament[], background: RGB): RGB {
  let below: RGB = [...background] as RGB;
  for (let i = columnTopFirst.length - 1; i >= 0; i--) {
    const s = columnTopFirst[i];
    const f = filaments[s.filament];
    const t = transmittance(f, s.thickness);
    const albedo = hexToLinear(f.color);
    below = [0, 1, 2].map((c) => albedo[c] * (1 - t[c]) + t[c] * t[c] * below[c]) as RGB;
  }
  return below;
}
