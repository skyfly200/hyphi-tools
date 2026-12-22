<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue';
import {
  demoPlaSet, tdFromColor, hexToLinear, rgbaToCells, mixDither, layerStack, predictBacklit, blur,
  estimatePurge, filamentMesh, to3mf, toStl, staircasePlan, fitTd, cellsToRgba,
  predictFrontlit, mirrorX, keychainDisk, applyOutline,
  type Filament, type Image, type LayerPlan, type RGB, type Material,
} from './lib/index.ts';

type Mode = 'mix-dither' | 'dither' | 'mix' | 'stack';

// The TD box shows the single number tdFromColor() was given, so editing the
// color or the number rebuilds the per-channel guess consistently.
const scalarFor = (f: Filament) => {
  const maxLin = Math.max(...hexToLinear(f.color));
  return +(Math.max(...f.td) / (0.1 + 0.9 * maxLin)).toFixed(2);
};
const filaments = reactive<(Filament & { scalarTd: number })[]>(
  demoPlaSet().map((f) => ({ ...f, scalarTd: scalarFor(f) })),
);
const s = reactive({
  mode: 'mix-dither' as Mode,
  sheetMm: 40,
  layers: 8,
  layerHeight: 0.08,
  cellMm: 0.4,
  minRun: 1,
  backlight: '#ffffff',
  flushGrams: 0.5,
  stackMinMm: 0.24,
  stackMaxMm: 1.6,
  face: 'bed' as 'bed' | 'top',   // which face shows the design
  firstLayerMm: 0.2,
  backingLayers: 0,                // white backing on top (keychains, toppers)
  shape: 'square' as 'square' | 'keychain',
});
const source = ref<{ data: Uint8ClampedArray; width: number; height: number } | null>(null);
const plan = ref<LayerPlan | null>(null);
const target = ref<Image | null>(null);
const busy = ref(false);
const cTarget = ref<HTMLCanvasElement>();
const cPreview = ref<HTMLCanvasElement>();
const cRoom = ref<HTMLCanvasElement>();
const cView = ref<HTMLCanvasElement>();

const cells = computed(() => Math.round(s.sheetMm / s.cellMm));
const purge = computed(() => (plan.value ? estimatePurge(plan.value, s.flushGrams) : null));
const mixedMaterials = computed(() => new Set(filaments.map((f) => f.material.replace('-HT', ''))).size > 1);

function draw(canvas: HTMLCanvasElement | undefined, img: Image) {
  if (!canvas) return;
  const scale = Math.max(1, Math.floor(400 / img.width));
  const r = cellsToRgba(img, scale);
  canvas.width = r.width; canvas.height = r.height;
  canvas.getContext('2d')!.putImageData(new ImageData(r.data as unknown as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
}

async function loadFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = new OffscreenCanvas(side, side);
  const g = c.getContext('2d')!;
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, side, side);
  const id = g.getImageData(0, 0, side, side);
  source.value = { data: id.data, width: side, height: side };
  run();
}

function syncTd(f: Filament & { scalarTd: number }) { f.td = tdFromColor(f.color, f.scalarTd); }

function run() {
  if (!source.value) return;
  busy.value = true;
  const src = source.value;
  const img = rgbaToCells(src.data, src.width, src.height, cells.value, cells.value);
  target.value = img;
  // A design on the bed face reads mirrored from that side, so plan the mirror image.
  const planImg = s.face === 'bed' ? mirrorX(img) : img;
  const light = hexToLinear(s.backlight);
  const fils = filaments.map((f) => ({ ...f }));
  if (s.mode === 'stack') {
    const n = fils.length;
    plan.value = layerStack(planImg, fils, {
      minMm: s.stackMinMm, maxMm: s.stackMaxMm, layerHeight: s.layerHeight, cellMm: s.cellMm,
      swaps: fils.map((_, i) => ({ filament: i, startMm: (i * s.stackMaxMm) / n })),
    });
  } else {
    plan.value = mixDither(planImg, fils, {
      layers: s.layers, layerHeight: s.layerHeight, cellMm: s.cellMm, light,
      mix: s.mode !== 'dither', dither: s.mode === 'mix' ? 'none' : 'floyd-steinberg', minRun: s.minRun,
      firstLayerMm: s.firstLayerMm,
      // Bed face: darkest filament prints first so it shows on the PEI side.
      order: s.face === 'bed' ? fils.map((_, i) => fils.length - 1 - i) : undefined,
      base: s.backingLayers > 0 ? { filament: 0, layers: s.backingLayers, position: s.face === 'bed' ? 'top' : 'bottom' } : undefined,
    }).plan;
  }
  if (s.shape === 'keychain') {
    // Disk 80% of the size, with a tab and key ring hole in the top 20%.
    const d = s.sheetMm * 0.8;
    const k = keychainDisk(d, d / 4, s.sheetMm * 0.2, Math.max(4, d / 9));
    const dx = (s.sheetMm - d) / 2;
    applyOutline(plan.value, (x, y) => k.outline(x - dx, y));
  }
  const seen = (im: Image) => (s.face === 'bed' ? mirrorX(im) : im);
  const pred = seen(predictBacklit(plan.value, light));
  draw(cTarget.value, img);
  draw(cPreview.value, pred);
  draw(cView.value, blur(pred, 2));
  draw(cRoom.value, predictFrontlit(plan.value, [0.8, 0.8, 0.8], s.face === 'bed' ? 'bottom' : 'top'));
  busy.value = false;
}

function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parts(p: LayerPlan) {
  return p.filaments.map((f, i) => ({ name: `${f.name} (slot ${f.slot})`, mesh: filamentMesh(p, i), filament: f }))
    .filter((x) => x.mesh.triangles.length > 0);
}
function export3mf() { if (plan.value) download(to3mf(parts(plan.value), 'ColorStack print'), 'colorstack.3mf', 'model/3mf'); }
function exportStls() { if (plan.value) for (const p of parts(plan.value)) download(toStl(p.mesh, p.name), `slot${p.filament.slot}-${p.filament.id}.stl`, 'model/stl'); }

// Calibration
const cal = reactive({ filament: 0, steps: 10, reference: '#f0f0f0', samples: '' });
function exportStaircase() {
  const f = filaments[cal.filament];
  const p = staircasePlan(f, cal.steps, s.layerHeight);
  download(toStl(filamentMesh(p, 0), f.name), `staircase-${f.id}.stl`, 'model/stl');
}
const calResult = ref<RGB | null>(null);
function fitCalibration() {
  // one hex color per line, thinnest step first
  const hexes = cal.samples.split(/\s+/).filter(Boolean);
  const toRgb = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as RGB; };
  const samples = hexes.map((h, i) => ({ thicknessMm: (i + 1) * s.layerHeight, rgb: toRgb(h) }));
  calResult.value = fitTd(samples, toRgb(cal.reference));
}
function applyCalibration() {
  if (calResult.value && calResult.value.every((v) => Number.isFinite(v))) { filaments[cal.filament].td = [...calResult.value] as RGB; run(); }
}

watch(() => [s.mode, s.sheetMm, s.layers, s.layerHeight, s.cellMm, s.minRun, s.backlight, s.stackMinMm, s.stackMaxMm, s.face, s.firstLayerMm, s.backingLayers, s.shape], run);
watch(() => filaments.map((f) => [f.color, f.td.join()]), run, { deep: true });
onMounted(run);
const materials: Material[] = ['PLA', 'PLA-HT', 'PETG'];
</script>

<template>
  <main>
    <div>
      <section>
        <h1>Hyphi ColorStack</h1>
        <p class="muted">Multicolor layering, mixing and dithering for backlit prints on the A1 Mini with AMS lite.</p>
        <label>Image <input type="file" accept="image/*" @change="loadFile" /></label>
      </section>
      <section>
        <h2>AMS filaments</h2>
        <div class="slot" v-for="f in filaments" :key="f.id">
          <span>{{ f.slot }}</span>
          <input type="text" v-model="f.name" />
          <input type="color" v-model="f.color" @change="syncTd(f)" />
          <input type="number" step="0.1" min="0.1" v-model.number="f.scalarTd" title="TD guess (mm)" @change="syncTd(f)" />
        </div>
        <label>Material
          <select v-model="filaments[0].material" @change="filaments.forEach((f) => (f.material = filaments[0].material))">
            <option v-for="m in materials" :key="m">{{ m }}</option>
          </select>
        </label>
        <p class="warn" v-if="mixedMaterials">Mixing works only with one material per print.</p>
        <p class="muted">TD values are guesses until you calibrate each spool below.</p>
      </section>
      <section>
        <h2>Print</h2>
        <label>Method
          <select v-model="s.mode">
            <option value="mix-dither">Mix + dither</option>
            <option value="dither">Dither only</option>
            <option value="mix">Mix only</option>
            <option value="stack">Layer stack (height map)</option>
          </select>
        </label>
        <label>Size (mm) <input type="number" v-model.number="s.sheetMm" /></label>
        <label>Cell (mm) <input type="number" step="0.05" min="0.4" v-model.number="s.cellMm" /></label>
        <label>Layer height (mm) <input type="number" step="0.02" v-model.number="s.layerHeight" /></label>
        <template v-if="s.mode !== 'stack'">
          <label>Layers <input type="number" min="2" max="16" v-model.number="s.layers" /></label>
          <label>Min layers per filament <input type="number" min="1" v-model.number="s.minRun" /></label>
        </template>
        <template v-else>
          <label>Thinnest (mm) <input type="number" step="0.08" v-model.number="s.stackMinMm" /></label>
          <label>Thickest (mm) <input type="number" step="0.08" v-model.number="s.stackMaxMm" /></label>
        </template>
        <label>Design shows on
          <select v-model="s.face"><option value="bed">Bed face (PEI)</option><option value="top">Top face</option></select>
        </label>
        <label>First layer (mm) <input type="number" step="0.04" v-model.number="s.firstLayerMm" /></label>
        <label>White backing layers <input type="number" min="0" v-model.number="s.backingLayers" /></label>
        <label>Shape
          <select v-model="s.shape"><option value="square">Square sheet</option><option value="keychain">Keychain disk</option></select>
        </label>
        <label>Backlight <input type="color" v-model="s.backlight" /></label>
        <p class="muted">Slice with the same first layer and layer height so color layers line up.</p>
      </section>
      <section>
        <h2>Calibrate a spool</h2>
        <label>Filament
          <select v-model.number="cal.filament"><option v-for="(f, i) in filaments" :key="f.id" :value="i">{{ f.name }}</option></select>
        </label>
        <label>Steps <input type="number" v-model.number="cal.steps" /></label>
        <button @click="exportStaircase">Download staircase STL</button>
        <p class="muted">Print it, hold it over a light, and read each step's color from a photo (thinnest first), plus the bare light.</p>
        <label>Bare light <input type="text" v-model="cal.reference" /></label>
        <textarea v-model="cal.samples" rows="4" style="width:100%" placeholder="#e8d0ea #d9b4dc ..."></textarea>
        <button @click="fitCalibration">Fit TD</button>
        <p v-if="calResult">TD R {{ calResult[0].toFixed(2) }} · G {{ calResult[1].toFixed(2) }} · B {{ calResult[2].toFixed(2) }} mm
          <button @click="applyCalibration">Use</button></p>
      </section>
    </div>
    <div>
      <section>
        <h2>Preview</h2>
        <div class="previews">
          <figure><canvas ref="cTarget"></canvas><figcaption>Image</figcaption></figure>
          <figure><canvas ref="cPreview"></canvas><figcaption>Predicted, up close</figcaption></figure>
          <figure><canvas ref="cView"></canvas><figcaption>Predicted, at arm's length</figcaption></figure>
          <figure><canvas ref="cRoom"></canvas><figcaption>Room light, design face</figcaption></figure>
        </div>
        <p v-if="!source" class="muted">Load an image to start.</p>
        <p v-if="busy" class="muted">Working…</p>
      </section>
      <section v-if="purge">
        <h2>Filament and purge estimate</h2>
        <table>
          <tr><td>Part</td><td>{{ purge.partGrams.toFixed(1) }} g</td></tr>
          <tr><td>AMS swaps</td><td>{{ purge.swaps }} (on {{ purge.layersWithSwaps }} layers)</td></tr>
          <tr><td>Purge</td><td>{{ purge.purgeGrams.toFixed(1) }} g ({{ (purge.purgeRatio * 100).toFixed(0) }}% of the part)</td></tr>
        </table>
        <label>Flush per swap (g) <input type="number" step="0.1" v-model.number="s.flushGrams" /></label>
        <p class="muted">Set flush per swap from Bambu Studio's flush volume table (mm³ × 1.24 / 1000 for PLA).</p>
        <button class="primary" @click="export3mf">Download 3MF</button>
        <button @click="exportStls">Download STLs</button>
      </section>
    </div>
  </main>
</template>
