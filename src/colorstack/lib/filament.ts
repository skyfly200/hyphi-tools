import { type RGB, hexToLinear, linearToOklab } from './color.ts';

export type Material = 'PLA' | 'PLA-HT' | 'PETG';

/**
 * One filament loaded in an AMS slot.
 * td: transmission distance per color channel (mm), linear-light R, G, B.
 * Defined here as the thickness where only OPAQUE_FRACTION of the light still passes.
 * Measure it with the staircase calibration; tdFromColor() gives a rough first guess.
 */
export interface Filament {
  id: string;
  name: string;
  material: Material;
  color: string; // hex, as the filament looks in room light
  td: RGB;
  slot: number; // AMS slot 1-4
}

export const OPAQUE_FRACTION = 0.05;
export const K_ATTEN = -Math.log(OPAQUE_FRACTION); // about 3.0

/** Rough, uncalibrated per-channel TD from the filament's look and one TD number. */
export function tdFromColor(hex: string, scalarTd: number): RGB {
  const lin = hexToLinear(hex);
  return lin.map((c) => scalarTd * (0.1 + 0.9 * c)) as RGB;
}

/** Fraction of light per channel that passes `thicknessMm` of this filament. */
export function transmittance(f: Filament, thicknessMm: number): RGB {
  return f.td.map((td) => Math.exp((-K_ATTEN * thicknessMm) / Math.max(td, 1e-6))) as RGB;
}

export function filamentLab(f: Filament): RGB {
  return linearToOklab(hexToLinear(f.color));
}

/** Demo PLA set for the Hyphi logo flower sheet. TDs are guesses until calibrated. */
export function demoPlaSet(): Filament[] {
  return [
    { id: 'white', name: 'PLA White', material: 'PLA', color: '#f4f2ee', td: tdFromColor('#f4f2ee', 2.4), slot: 1 },
    { id: 'magenta', name: 'PLA Magenta', material: 'PLA', color: '#d02ad0', td: tdFromColor('#d02ad0', 4.0), slot: 2 },
    { id: 'purple', name: 'PLA Purple', material: 'PLA', color: '#5a1a8c', td: tdFromColor('#5a1a8c', 2.5), slot: 3 },
    { id: 'black', name: 'PLA Black', material: 'PLA', color: '#141014', td: tdFromColor('#141014', 0.6), slot: 4 },
  ];
}
