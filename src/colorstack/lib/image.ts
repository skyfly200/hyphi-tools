import { type RGB, srgbToLinear, linearToSrgb } from './color.ts';
import type { Image } from './dither.ts';

/**
 * Box-filter an sRGBA buffer down to a cell grid in linear light. Transparent
 * pixels are laid over `background` (linear).
 */
export function rgbaToCells(rgba: Uint8Array | Uint8ClampedArray, srcW: number, srcH: number, cellsW: number, cellsH: number, background: RGB = [1, 1, 1]): Image {
  const lut = new Float32Array(256).map((_, i) => srgbToLinear(i));
  const data = new Float32Array(cellsW * cellsH * 3);
  for (let cy = 0; cy < cellsH; cy++) {
    const y0 = Math.floor((cy * srcH) / cellsH), y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * srcH) / cellsH));
    for (let cx = 0; cx < cellsW; cx++) {
      const x0 = Math.floor((cx * srcW) / cellsW), x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * srcW) / cellsW));
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * srcW + x) * 4;
        const a = rgba[p + 3] / 255;
        r += lut[rgba[p]] * a + background[0] * (1 - a);
        g += lut[rgba[p + 1]] * a + background[1] * (1 - a);
        b += lut[rgba[p + 2]] * a + background[2] * (1 - a);
        n++;
      }
      data.set([r / n, g / n, b / n], (cy * cellsW + cx) * 3);
    }
  }
  return { width: cellsW, height: cellsH, data };
}

/** Upscale a linear cell image to an sRGBA buffer, `scale` pixels per cell. */
export function cellsToRgba(img: Image, scale: number, exposure = 1): { data: Uint8ClampedArray; width: number; height: number } {
  const W = img.width * scale, H = img.height * scale;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (Math.floor(y / scale) * img.width + Math.floor(x / scale)) * 3;
    const p = (y * W + x) * 4;
    out[p] = linearToSrgb(img.data[s] * exposure);
    out[p + 1] = linearToSrgb(img.data[s + 1] * exposure);
    out[p + 2] = linearToSrgb(img.data[s + 2] * exposure);
    out[p + 3] = 255;
  }
  return { data: out, width: W, height: H };
}

/** Average over blocks: what the eye sees from viewing distance. */
export function blur(img: Image, radius: number): Image {
  const { width: w, height: h } = img;
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const p = (yy * w + xx) * 3; r += img.data[p]; g += img.data[p + 1]; b += img.data[p + 2]; n++;
    }
    out.set([r / n, g / n, b / n], (y * w + x) * 3);
  }
  return { width: w, height: h, data: out };
}
