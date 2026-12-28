import { type RGB, linearToOklab, dist2 } from './color.ts';

export type DitherMode = 'none' | 'floyd-steinberg';

export interface Image { width: number; height: number; data: Float32Array } // linear RGB, 3 per px

/**
 * Pick a palette entry (recipe) for every cell. Error diffusion runs in linear
 * light, because the eye averages neighboring cells as light, not as perceived
 * lightness. The nearest entry is chosen by OKLab distance.
 */
const clampE = (v: number) => Math.min(1.25, Math.max(-0.1, v));

/**
 * chromaWeight > 1 makes hue and saturation count more than lightness when a
 * recipe is picked: useful when the palette cannot reach the art's colors and
 * a matching lightness in the wrong hue reads worse than a darker right hue.
 */
export function ditherToPalette(img: Image, palette: RGB[], mode: DitherMode, chromaWeight = 1): Int32Array {
  const { width: w, height: h } = img;
  const buf = new Float32Array(img.data);
  const pal = palette.map(linearToOklab);
  const out = new Int32Array(w * h);
  const nearest = (c: RGB) => {
    let best = 0, bd = Infinity;
    for (let k = 0; k < pal.length; k++) {
      const q = pal[k];
      const d = chromaWeight === 1 ? dist2(c, q)
        : (c[0] - q[0]) ** 2 + chromaWeight * chromaWeight * ((c[1] - q[1]) ** 2 + (c[2] - q[2]) ** 2);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  for (let y = 0; y < h; y++) {
    const ltr = y % 2 === 0; // serpentine scan cuts directional streaks
    for (let i = 0; i < w; i++) {
      const x = ltr ? i : w - 1 - i;
      const p = (y * w + x) * 3;
      const c: RGB = [Math.max(0, buf[p]), Math.max(0, buf[p + 1]), Math.max(0, buf[p + 2])];
      const k = nearest(linearToOklab(c));
      out[y * w + x] = k;
      if (mode === 'none') continue;
      const e = [buf[p] - palette[k][0], buf[p + 1] - palette[k][1], buf[p + 2] - palette[k][2]];
      const dx = ltr ? 1 : -1;
      const push = (xx: number, yy: number, f: number) => {
        if (xx < 0 || xx >= w || yy >= h) return;
        const q = (yy * w + xx) * 3;
        // Clamp so error cannot pile up where no recipe can follow (dark grounds).
        buf[q] = clampE(buf[q] + e[0] * f); buf[q + 1] = clampE(buf[q + 1] + e[1] * f); buf[q + 2] = clampE(buf[q + 2] + e[2] * f);
      };
      push(x + dx, y, 7 / 16);
      push(x - dx, y + 1, 3 / 16);
      push(x, y + 1, 5 / 16);
      push(x + dx, y + 1, 1 / 16);
    }
  }
  return out;
}

/**
 * Compress the image's lightness into what the palette can reach, keeping hue.
 * Uses the 1st and 99th percentiles so thin bright lines do not set the range,
 * and leaves the image alone when it already fits.
 */
export function fitToGamut(img: Image, palette: RGB[]): Image {
  const pl = palette.map((c) => linearToOklab(c)[0]);
  const pMin = Math.min(...pl), pMax = Math.max(...pl);
  const n = img.width * img.height;
  const labs: RGB[] = [];
  for (let i = 0; i < n; i++) labs.push(linearToOklab([img.data[i * 3], img.data[i * 3 + 1], img.data[i * 3 + 2]]));
  const Ls = labs.map((l) => l[0]).sort((a, b) => a - b);
  const iMin = Ls[Math.floor(n * 0.01)], iMax = Ls[Math.min(n - 1, Math.floor(n * 0.99))];
  if (iMin >= pMin && iMax <= pMax) return img;
  const lo = Math.max(iMin, pMin) === iMin ? iMin : iMin;
  const scale = iMax > lo ? Math.min(1, (pMax - pMin) / (iMax - lo)) : 1;
  const offset = iMin < pMin || iMax > pMax ? pMin - lo * scale : 0;
  const out = new Float32Array(n * 3);
  labs.forEach((L, i) => {
    const nl = Math.min(pMax, Math.max(pMin, L[0] * scale + offset));
    const k = L[0] > 1e-4 ? nl / L[0] : 1;
    out.set(oklabToLinearSafe([nl, L[1] * Math.min(1, k), L[2] * Math.min(1, k)]), i * 3);
  });
  return { width: img.width, height: img.height, data: out };
}

import { oklabToLinear } from './color.ts';
function oklabToLinearSafe(c: RGB): RGB {
  return oklabToLinear(c).map((v) => Math.max(0, v)) as RGB;
}
