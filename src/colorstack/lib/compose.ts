import type { RGB } from './color.ts';
import { linearToOklab, hexToLinear } from './color.ts';
import type { Filament } from './filament.ts';
import { transmittance } from './filament.ts';
import { frontlitColor, backlitFromAmounts, type Segment } from './model.ts';
import { type LayerPlan, emptyPlan, idx } from './plan.ts';
import { buildRecipes, type Recipe } from './recipes.ts';
import { ditherToPalette, fitToGamut, type DitherMode, type Image } from './dither.ts';

export interface MixDitherOptions {
  layers: number;        // layers in the sheet (all the same height)
  layerHeight: number;   // mm
  cellMm: number;        // >= one 0.4 mm line
  light: RGB;            // backlight color, linear
  mix: boolean;          // vertical mixing (several filaments per column)
  dither: DitherMode;    // spread the error across neighbor cells
  minRun?: number;       // min layers per filament in a column
  order?: number[];      // filament order from bed up; default 0..n-1
  fitGamut?: boolean;
  /** Solid layers of one filament under the colour layers (strength, bed finish). */
  base?: { filament: number; layers: number; position?: 'bottom' | 'top' };
  /** First layer height (mm), to match the slicer's first layer. */
  firstLayerMm?: number;
  /**
   * How the part is seen when picking recipes. 'backlit' (default) uses light
   * through the part; 'room' uses room light on one face (set `face`), for
   * parts like keychains that are not lit from behind.
   */
  view?: 'backlit' | 'room' | 'bed-face';
  /** For view 'room': which face is seen. 'bed-face' is the same as room + 'bed'. */
  face?: 'bed' | 'top';
  /** Room light behind the part for 'bed-face' (linear). Default 0.8 grey. */
  room?: RGB;
  /** See ditherToPalette. Default 1. */
  chromaWeight?: number;
}

export interface MixDitherResult { plan: LayerPlan; recipes: Recipe[]; choice: Int32Array }

/**
 * Mixing + dithering. Each cell gets a recipe (layers per filament). Inside a
 * column the layers are grouped by a fixed filament order, which keeps AMS swaps
 * per layer low; for backlit parts the color is the same as interleaving.
 */
export function mixDither(img: Image, filaments: Filament[], o: MixDitherOptions): MixDitherResult {
  const baseN = o.base?.layers ?? 0;
  const baseTop = o.base?.position === 'top';
  const order = o.order ?? filaments.map((_, i) => i);
  const heights = new Array(o.layers + baseN).fill(o.layerHeight);
  if (o.firstLayerMm) heights[0] = o.firstLayerMm;
  const baseZ0 = baseTop ? o.layers : 0;
  const colorZ0 = baseTop ? 0 : baseN;
  const colorHeights = heights.slice(colorZ0, colorZ0 + o.layers);
  const baseMm = heights.slice(baseZ0, baseZ0 + baseN).reduce((a, b) => a + b, 0);
  // Backlit light crosses the base too (above or below, the product is the same).
  const baseT = o.base ? transmittance(filaments[o.base.filament], baseMm) : ([1, 1, 1] as RGB);
  const lightIn: RGB = [o.light[0] * baseT[0], o.light[1] * baseT[1], o.light[2] * baseT[2]];
  const recipes = buildRecipes(filaments, lightIn, { layers: o.layers, layerHeight: o.layerHeight, mix: o.mix, minRun: o.minRun });
  // Recompute each recipe's colour with the real layer heights (a thick first layer
  // adds to whichever filament sits at the bottom of the colour stack).
  if (colorHeights.some((h) => h !== o.layerHeight)) {
    for (const r of recipes) {
      const amounts = new Array(filaments.length).fill(0);
      let z = 0;
      for (const f of order) for (let n = 0; n < r.counts[f]; n++) amounts[f] += colorHeights[z++];
      r.color = backlitFromAmounts(amounts, filaments, lightIn);
    }
  }
  if (o.view === 'room' || o.view === 'bed-face') {
    // Room light on one face. Build the column from the bed up, base included,
    // then flip it when the top face is the one seen.
    const room = o.room ?? ([0.8, 0.8, 0.8] as RGB);
    const seenFrom = o.view === 'bed-face' ? 'bed' : (o.face ?? 'bed');
    for (const r of recipes) {
      const col: Segment[] = [];
      if (o.base && !baseTop) col.push({ filament: o.base.filament, thickness: baseMm });
      let z = 0;
      for (const f of order) for (let n = 0; n < r.counts[f]; n++) col.push({ filament: f, thickness: colorHeights[z++] });
      if (o.base && baseTop) col.push({ filament: o.base.filament, thickness: baseMm });
      r.color = frontlitColor(seenFrom === 'bed' ? col : col.reverse(), filaments, room);
    }
  }
  const palette = recipes.map((r) => r.color);
  const target = o.fitGamut === false ? img : fitToGamut(img, palette);
  const choice = ditherToPalette(target, palette, o.dither, o.chromaWeight ?? 1);
  const plan = emptyPlan(img.width, img.height, o.cellMm, heights, filaments);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const counts = recipes[choice[y * img.width + x]].counts;
      for (let n = 0; n < baseN; n++) plan.mask[idx(plan, x, y, baseZ0 + n)] = o.base!.filament;
      let z = colorZ0;
      for (const f of order) for (let n = 0; n < counts[f]; n++) plan.mask[idx(plan, x, y, z++)] = f;
    }
  }
  return { plan, recipes, choice };
}

export interface LayerStackOptions {
  minMm: number;         // thinnest point (brightest)
  maxMm: number;         // thickest point (darkest)
  layerHeight: number;
  cellMm: number;
  /** First layer height (mm), to match the slicer. Default: layerHeight. */
  firstLayerMm?: number;
  /** Filament order from the bed up, with the height (mm) where each one starts. */
  swaps: { filament: number; startMm: number }[];
}

/**
 * HueForge-style height-map stack: brightness sets each cell's thickness, and
 * filaments change at set heights for the whole print (one swap per change).
 */
export function layerStack(img: Image, filaments: Filament[], o: LayerStackOptions): LayerPlan {
  const first = o.firstLayerMm ?? o.layerHeight;
  const nLayers = Math.max(1, 1 + Math.round((o.maxMm - first) / o.layerHeight));
  const heights = new Array(nLayers).fill(o.layerHeight);
  heights[0] = first;
  const tops: number[] = [];
  heights.reduce((z, h) => { tops.push(z + h); return z + h; }, 0);
  const plan = emptyPlan(img.width, img.height, o.cellMm, heights, filaments);
  const swaps = [...o.swaps].sort((a, b) => a.startMm - b.startMm);
  const filAt = (zMid: number) => {
    let f = swaps[0].filament;
    for (const s of swaps) if (zMid >= s.startMm) f = s.filament;
    return f;
  };
  const layerFil = heights.map((h, z) => filAt(tops[z] - h / 2));
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const p = (y * img.width + x) * 3;
      const L = linearToOklab([img.data[p], img.data[p + 1], img.data[p + 2]])[0];
      const t = o.minMm + (1 - Math.min(1, Math.max(0, L))) * (o.maxMm - o.minMm);
      // Number of layers whose top is closest to the wanted thickness, at least one.
      let n = 1;
      while (n < nLayers && Math.abs(tops[n] - t) < Math.abs(tops[n - 1] - t)) n++;
      for (let z = 0; z < n; z++) plan.mask[idx(plan, x, y, z)] = layerFil[z];
    }
  }
  return plan;
}

/** Filament indices from darkest to lightest (OKLab lightness of the filament color). */
export function darkToLight(filaments: Filament[]): number[] {
  const L = filaments.map((f) => linearToOklab(hexToLinear(f.color))[0]);
  return filaments.map((_, i) => i).sort((a, b) => L[a] - L[b]);
}

/**
 * Predicted look in room light. face 'top' = last printed face; 'bottom' = the
 * bed (PEI) face, seen from below, so the image is mirrored back to read correctly.
 */
export function predictFrontlit(plan: LayerPlan, background: RGB = [0.8, 0.8, 0.8], face: 'top' | 'bottom' = 'top'): Image {
  const { width: w, height: h } = plan;
  const data = new Float32Array(w * h * 3);
  const nz = plan.layerHeights.length;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    const x = face === 'bottom' ? w - 1 - xx : xx;
    const col: Segment[] = [];
    for (let k = 0; k < nz; k++) {
      const z = face === 'top' ? nz - 1 - k : k;
      const f = plan.mask[idx(plan, x, y, z)];
      if (f >= 0) col.push({ filament: f, thickness: plan.layerHeights[z] });
    }
    data.set(col.length ? frontlitColor(col, plan.filaments, background) : background, (y * w + xx) * 3);
  }
  return { width: w, height: h, data };
}

/** Predicted backlit image of a plan, linear RGB per cell. */
export function predictBacklit(plan: LayerPlan, light: RGB): Image {
  const { width: w, height: h } = plan;
  const data = new Float32Array(w * h * 3);
  const tCache = new Map<string, RGB>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c: RGB = [light[0], light[1], light[2]];
    for (let z = 0; z < plan.layerHeights.length; z++) {
      const f = plan.mask[idx(plan, x, y, z)];
      if (f < 0) continue;
      const key = f + ':' + plan.layerHeights[z];
      let t = tCache.get(key);
      if (!t) { t = transmittance(plan.filaments[f], plan.layerHeights[z]); tCache.set(key, t); }
      c[0] *= t[0]; c[1] *= t[1]; c[2] *= t[2];
    }
    data.set(c, (y * w + x) * 3);
  }
  return { width: w, height: h, data };
}

/** Mirror an image left-right (to print a design that reads correctly from the bed face). */
export function mirrorX(img: Image): Image {
  const { width: w, height: h } = img;
  const data = new Float32Array(img.data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(img.data.subarray((y * w + x) * 3, (y * w + x) * 3 + 3), (y * w + (w - 1 - x)) * 3);
  return { width: w, height: h, data };
}
