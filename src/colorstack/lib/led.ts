import type { RGB } from './color.ts';
import { hexToLinear } from './color.ts';

/**
 * LED colors for the lit preview. Approximate colors of an RGB LED at full
 * output, as linear light; real LEDs differ, so treat these as a guide.
 */
export const LED_PRESETS: { name: string; hex: string }[] = [
  { name: 'White', hex: '#ffffff' },
  { name: 'Warm white', hex: '#ffc58a' },
  { name: 'Red', hex: '#ff2a1a' },
  { name: 'Green', hex: '#2aff5a' },
  { name: 'Blue', hex: '#3a5cff' },
  { name: 'Purple', hex: '#b03aff' },
];

export const ledLight = (hex: string): RGB => hexToLinear(hex);
