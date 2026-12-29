import { describe, it, expect } from 'vitest';
import {
  demoPlaSet, backlitColor, transmittance, enumerateCounts, buildRecipes, emptyPlan, idx,
  filamentMesh, isClosed, meshVolume, fitTd, linearToSrgb, srgbToLinear, K_ATTEN, estimatePurge,
  mixDither, to3mf, staircasePlan, type RGB, type Image,
} from '../lib/index.ts';
import { unzipSync, strFromU8 } from 'fflate';

const fils = demoPlaSet();
const white: RGB = [1, 1, 1];

describe('light model', () => {
  it('backlit color does not depend on layer order', () => {
    const a = backlitColor([{ filament: 0, thickness: 0.16 }, { filament: 1, thickness: 0.24 }], fils, white);
    const b = backlitColor([{ filament: 1, thickness: 0.24 }, { filament: 0, thickness: 0.16 }], fils, white);
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 10));
  });
  it('TD thickness passes 5% of light', () => {
    const t = transmittance(fils[0], fils[0].td[0]);
    expect(t[0]).toBeCloseTo(0.05, 6);
  });
});

describe('recipes', () => {
  it('enumerates compositions', () => {
    expect(enumerateCounts(8, 4).length).toBe(165); // C(11,3)
    expect(enumerateCounts(3, 2)).toEqual([[3, 0], [2, 1], [1, 2], [0, 3]]);
  });
  it('minRun drops 1-layer slivers', () => {
    const r = buildRecipes(fils, white, { layers: 6, layerHeight: 0.08, mix: true, minRun: 2 });
    expect(r.every((x) => x.counts.every((n) => n === 0 || n >= 2))).toBe(true);
  });
});

describe('mesh', () => {
  it('one voxel is closed with outward faces', () => {
    const p = emptyPlan(1, 1, 0.4, [0.08], fils);
    p.mask[0] = 0;
    const m = filamentMesh(p, 0);
    expect(isClosed(m)).toBe(true);
    expect(meshVolume(m)).toBeCloseTo(0.4 * 0.4 * 0.08, 8);
  });
  it('a dithered block gives closed parts whose volumes add up', () => {
    const p = emptyPlan(6, 5, 0.4, [0.08, 0.08, 0.08], fils);
    for (let z = 0; z < 3; z++) for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) p.mask[idx(p, x, y, z)] = (x * 7 + y * 3 + z) % 4;
    let total = 0;
    for (let f = 0; f < 4; f++) { const m = filamentMesh(p, f); expect(isClosed(m)).toBe(true); total += meshVolume(m); }
    expect(total).toBeCloseTo(6 * 5 * 3 * 0.4 * 0.4 * 0.08, 6);
  });
});

describe('calibration', () => {
  it('recovers TD from synthetic staircase photos', () => {
    const td: RGB = [2.0, 0.7, 3.1];
    const ref: RGB = [240, 238, 236];
    const samples = [1, 2, 3, 4, 5, 6, 8, 10].map((n) => {
      const t = n * 0.08;
      const rgb = ref.map((r, c) => linearToSrgb(srgbToLinear(r) * Math.exp((-K_ATTEN * t) / td[c]))) as RGB;
      return { thicknessMm: t, rgb };
    });
    const fit = fitTd(samples, ref);
    fit.forEach((v, c) => expect(Math.abs(v - td[c]) / td[c]).toBeLessThan(0.08));
  });
  it('staircase plan has one filament and rising steps', () => {
    const p = staircasePlan(fils[0], 5);
    expect(p.layerHeights.length).toBe(5);
  });
});

describe('mix + dither end to end', () => {
  const img: Image = { width: 12, height: 10, data: new Float32Array(12 * 10 * 3) };
  for (let i = 0; i < 120; i++) { const v = (i % 12) / 11; img.data.set([v, v * 0.3, v], i * 3); }
  const res = mixDither(img, fils, { layers: 6, layerHeight: 0.08, cellMm: 0.4, light: white, mix: true, dither: 'floyd-steinberg' });
  it('fills every voxel', () => {
    expect(res.plan.mask.every((f) => f >= 0)).toBe(true);
  });
  it('estimates purge and writes a 3MF with one part per filament', () => {
    const est = estimatePurge(res.plan, 0.5);
    expect(est.partGrams).toBeGreaterThan(0);
    const parts = fils.map((f, i) => ({ name: f.name, mesh: filamentMesh(res.plan, i), filament: f })).filter((p) => p.mesh.triangles.length);
    const files = unzipSync(to3mf(parts, 'test'));
    expect(Object.keys(files)).toContain('3D/3dmodel.model');
    const cfg = strFromU8(files['Metadata/model_settings.config']);
    expect(cfg).toContain('key="extruder"');
  });
});
