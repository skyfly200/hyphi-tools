import { describe, it, expect } from 'vitest';
import {
  demoPlaSet, layerStack, swapList, swapListText, darkToLight, staircasePlan, stepThicknesses, sampleSteps,
  fitTd, transmittance, linearToSrgb, planVase, vaseColors, mixDither, ditherToPalette, hexToLinear,
  tdFromColor, LED_PRESETS, ledLight, predictBacklit, emptyPlan, idx, filamentMesh, isManifold, meshVolume, removeEdgeContacts,
  type Image, type RGB, type Filament,
} from '../lib/index.ts';

const fils = demoPlaSet();
const white: RGB = [1, 1, 1];
const flat = (w: number, h: number, c: RGB): Image => {
  const data = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) data.set(c, i * 3);
  return { width: w, height: h, data };
};
const ramp = (w: number): Image => {
  const data = new Float32Array(w * 3);
  for (let x = 0; x < w; x++) data.fill(x / (w - 1), x * 3, x * 3 + 3);
  return { width: w, height: 1, data };
};

describe('layer stack', () => {
  it('uses the slicer first layer and gives a swap list', () => {
    const p = layerStack(ramp(16), fils, {
      minMm: 0.2, maxMm: 1.2, layerHeight: 0.08, cellMm: 0.4, firstLayerMm: 0.2,
      swaps: [{ filament: 0, startMm: 0 }, { filament: 2, startMm: 0.5 }, { filament: 3, startMm: 0.9 }],
    });
    expect(p.layerHeights[0]).toBe(0.2);
    expect(p.layerHeights.slice(1).every((h) => h === 0.08)).toBe(true);
    const list = swapList(p)!;
    expect(list).not.toBeNull();
    expect(list[0]).toMatchObject({ layer: 1, slot: 1 });
    expect(list.map((e) => e.slot)).toEqual([1, 3, 4]);
    // Layer numbers are 1-based and the Z of a swap layer passes its start height.
    for (const e of list.slice(1)) expect(e.zMm).toBeGreaterThan(e.filament === 2 ? 0.5 : 0.9);
    expect(swapListText(list, fils.map((f) => f.name)).split('\n')).toHaveLength(3);
  });
  it('the darkest pixel reaches the full height, the brightest stays at the minimum', () => {
    const p = layerStack(ramp(8), fils, { minMm: 0.2, maxMm: 1.0, layerHeight: 0.08, cellMm: 0.4, firstLayerMm: 0.2, swaps: [{ filament: 0, startMm: 0 }] });
    const col = (x: number) => p.layerHeights.reduce((a, h, z) => a + (p.mask[z * p.width * p.height + x] >= 0 ? h : 0), 0);
    expect(col(0)).toBeCloseTo(1.0, 5);
    expect(col(7)).toBeCloseTo(0.2, 5);
  });
});

describe('swap list', () => {
  it('is null when a layer holds two filaments', () => {
    const img = flat(4, 1, [0.5, 0.2, 0.5]);
    img.data.set([0, 0, 0], 0);
    const p = mixDither(img, fils, { layers: 4, layerHeight: 0.08, cellMm: 0.4, light: white, mix: true, dither: 'none', fitGamut: false }).plan;
    expect(swapList(p)).toBeNull();
  });
});

describe('filament order', () => {
  it('sorts dark to light by color, not by slot', () => {
    const shuffled = [fils[2], fils[0], fils[3], fils[1]]; // purple, white, black, magenta
    expect(darkToLight(shuffled)).toEqual([2, 0, 3, 1]);
  });
});

describe('calibration', () => {
  it('staircase steps follow the slicer first layer', () => {
    const p = staircasePlan(fils[0], 5, 0.08, 8, 0.4, 0.2);
    expect(p.layerHeights).toEqual([0.2, 0.08, 0.08, 0.08, 0.08]);
    expect(stepThicknesses(5, 0.08, 0.2)).toEqual([0.2, 0.28, 0.36, 0.44, 0.52]);
  });
  it('reads steps from a photo and fits the TD back', () => {
    const f = fils[1];
    const th = stepThicknesses(8, 0.08, 0.2);
    // Fake photo: 8 squares in a row, each colored as the model predicts.
    const W = 8 * 20, H = 20;
    const rgba = new Uint8ClampedArray(W * H * 4);
    th.forEach((t, s) => {
      const tr = transmittance(f, t);
      for (let y = 0; y < H; y++) for (let x = s * 20; x < (s + 1) * 20; x++) {
        const q = (y * W + x) * 4;
        rgba[q] = linearToSrgb(tr[0]); rgba[q + 1] = linearToSrgb(tr[1]); rgba[q + 2] = linearToSrgb(tr[2]); rgba[q + 3] = 255;
      }
    });
    const rgb = sampleSteps(rgba, W, H, { x: 10, y: 10 }, { x: W - 10, y: 10 }, 8, 3);
    const td = fitTd(rgb.map((c, i) => ({ thicknessMm: th[i], rgb: c })), [255, 255, 255]);
    td.forEach((v, c) => { if (Number.isFinite(v)) expect(v).toBeCloseTo(f.td[c], 0); });
    expect(td.some((v) => Number.isFinite(v))).toBe(true);
  });
});

describe('vase mode', () => {
  const o = { heightMm: 40, layerHeight: 0.2, firstLayerMm: 0.2, stops: [{ fromMm: 0, filament: 0 }, { fromMm: 20, filament: 2 }] };
  it('hard change: one swap at the stop height', () => {
    const v = planVase({ ...o, blendMm: 0 });
    expect(v.layers).toHaveLength(200);
    expect(v.swaps).toHaveLength(2);
    expect(v.swaps[1].zMm).toBeGreaterThanOrEqual(20);
    expect(v.swaps[1].zMm).toBeLessThan(20.3);
  });
  it('blend zone: the new filament share rises across the zone', () => {
    const v = planVase({ ...o, blendMm: 4 });
    expect(v.swaps.length).toBeGreaterThan(2);
    const share = (a: number, b: number) => {
      const zs = v.layers.filter((_, z) => v.layerTops[z] > a && v.layerTops[z] <= b);
      return zs.filter((f) => f === 2).length / zs.length;
    };
    expect(share(16, 18)).toBeLessThan(share(18, 20));
    expect(share(0, 15)).toBe(0);
    expect(share(21, 40)).toBe(1);
    expect(vaseColors(v, fils, white)).toHaveLength(v.layers.length);
  });
});

describe('room light recipes', () => {
  const set: Filament[] = [
    { id: 'gray', name: 'Gray', material: 'PLA', color: '#8e9194', td: tdFromColor('#8e9194', 0.5), slot: 1 },
    { id: 'white', name: 'White', material: 'PLA', color: '#f2f1ec', td: tdFromColor('#f2f1ec', 4.5), slot: 2 },
    { id: 'purple', name: 'Purple', material: 'PLA', color: '#5b2a86', td: tdFromColor('#5b2a86', 0.8), slot: 3 },
  ];
  it('a purple target on the bed face picks purple at the bed in room light', () => {
    const img = flat(1, 1, hexToLinear('#5b2a86'));
    const r = mixDither(img, set, { layers: 4, layerHeight: 0.08, cellMm: 0.4, light: white, mix: true, dither: 'none', fitGamut: false, view: 'room', face: 'bed', order: [2, 0, 1] });
    expect(r.plan.mask[0]).toBe(2);
  });
  it('top face reverses the column', () => {
    const img = flat(1, 1, hexToLinear('#5b2a86'));
    const r = mixDither(img, set, { layers: 4, layerHeight: 0.08, cellMm: 0.4, light: white, mix: true, dither: 'none', fitGamut: false, view: 'room', face: 'top', order: [1, 0, 2] });
    expect(r.plan.mask[3]).toBe(2);
  });
});

describe('chroma weight', () => {
  it('prefers the right hue over the right lightness', () => {
    const palette: RGB[] = [hexToLinear('#9a9a9a'), hexToLinear('#5b2a86')];
    const img = flat(1, 1, hexToLinear('#a878c8')); // light, soft purple
    expect(ditherToPalette(img, palette, 'none', 1)[0]).toBe(0);
    expect(ditherToPalette(img, palette, 'none', 3)[0]).toBe(1);
  });
});

describe('LED preview', () => {
  it('a red LED makes a white sheet read red', () => {
    const p = mixDither(flat(2, 2, [1, 1, 1]), fils, { layers: 4, layerHeight: 0.08, cellMm: 0.4, light: white, mix: true, dither: 'none' }).plan;
    const red = LED_PRESETS.find((l) => l.name === 'Red')!;
    const c = predictBacklit(p, ledLight(red.hex)).data;
    expect(c[0]).toBeGreaterThan(c[1] * 5);
  });
});

describe('manifold meshes', () => {
  it('voxels that touch only along an edge or corner give a 2-manifold surface', () => {
    const p = emptyPlan(2, 2, 0.4, [0.08, 0.08], fils);
    p.mask[idx(p, 0, 0, 0)] = 0; p.mask[idx(p, 1, 1, 0)] = 0; // edge contact in one layer
    p.mask[idx(p, 1, 0, 1)] = 0;                              // edge contact one layer up
    p.mask[idx(p, 0, 1, 1)] = 0;                              // corner contact
    const m = filamentMesh(p, 0);
    expect(isManifold(m)).toBe(true);
    expect(meshVolume(m)).toBeCloseTo(4 * 0.4 * 0.4 * 0.08, 8);
  });
  it('edge contacts between layers are found and removed', () => {
    const p = emptyPlan(2, 1, 0.4, [0.08, 0.08], fils);
    p.mask[idx(p, 0, 0, 0)] = 0; p.mask[idx(p, 1, 0, 0)] = 1;
    p.mask[idx(p, 0, 0, 1)] = 1; p.mask[idx(p, 1, 0, 1)] = 0;
    expect(removeEdgeContacts(p)).toBeGreaterThan(0);
    for (let f = 0; f < 2; f++) { const m = filamentMesh(p, f); if (m.triangles.length) expect(isManifold(m)).toBe(true); }
  });
  it('a dithered, mixed sheet gives manifold parts for every filament', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const img: Image = { width: 24, height: 24, data: new Float32Array(24 * 24 * 3).map(() => rnd()) };
    const plan = mixDither(img, fils, { layers: 6, layerHeight: 0.08, cellMm: 0.4, light: white, mix: true, dither: 'floyd-steinberg', firstLayerMm: 0.2 }).plan;
    const before = plan.mask.filter((v) => v >= 0).length;
    const changed = removeEdgeContacts(plan);
    expect(changed).toBeLessThan(plan.mask.length * 0.1);
    expect(plan.mask.filter((v) => v >= 0).length).toBe(before); // outline kept
    for (let f = 0; f < fils.length; f++) {
      const m = filamentMesh(plan, f);
      if (m.triangles.length) expect(isManifold(m)).toBe(true);
    }
  });
});
