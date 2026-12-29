<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue';
import {
  demoPlaSet, tdFromColor, hexToLinear, rgbaToCells, mixDither, layerStack, predictBacklit, blur,
  estimatePurge, filamentMesh, to3mf, toStl, staircasePlan, fitTd, cellsToRgba,
  predictFrontlit, mirrorX, keychainDisk, applyOutline, darkToLight, swapList, swapListText, removeEdgeContacts,
  LED_PRESETS, ledLight, stepThicknesses, sampleSteps, samplePoint, rgb255ToHex, planVase, vaseColors, linearToSrgb,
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
  view: 'backlit' as 'backlit' | 'room', // how the part is seen: lit from behind, or in room light
  chroma: 1,                       // >1 keeps hue over brightness when the filaments can't reach the art
  background: '#ffffff',           // what transparent pixels in the image become
});
const source = ref<{ data: Uint8ClampedArray; width: number; height: number } | null>(null);
const plan = ref<LayerPlan | null>(null);
const target = ref<Image | null>(null);
const busy = ref(false);
const cTarget = ref<HTMLCanvasElement>();
const cPreview = ref<HTMLCanvasElement>();
const cRoom = ref<HTMLCanvasElement>();
const cView = ref<HTMLCanvasElement>();
const ledCanvases: HTMLCanvasElement[] = [];
const setLed = (i: number) => (el: unknown) => { if (el) ledCanvases[i] = el as HTMLCanvasElement; };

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

// Decode an image file. SVG (like the logo files) can't go through
// createImageBitmap in every browser, so it is drawn through an <img> at a
// size large enough for the cell grid.
async function decodeImage(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
  if (!isSvg) return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const aspect = (img.naturalHeight || 1) / (img.naturalWidth || 1);
    const w = 1200, h = Math.round(1200 * aspect);
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return c.transferToImageBitmap();
  } finally { URL.revokeObjectURL(url); }
}

async function loadFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const bmp = await decodeImage(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = new OffscreenCanvas(side, side);
  const g = c.getContext('2d')!;
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, side, side);
  const id = g.getImageData(0, 0, side, side);
  source.value = { data: id.data, width: side, height: side };
  await nextTick(); // let the LED preview canvases mount first
  run();
}

function syncTd(f: Filament & { scalarTd: number }) { f.td = tdFromColor(f.color, f.scalarTd); }

function run() {
  if (!source.value) return;
  busy.value = true;
  const src = source.value;
  const bg = hexToLinear(s.background);
  let img: Image;
  if (s.shape === 'keychain') {
    // Fit the image inside the disk (80% of the size, below the tab) with a small rim.
    const n = cells.value;
    const d = s.sheetMm * 0.8, rim = Math.max(1, d * 0.05);
    const art = Math.max(1, Math.round((d - 2 * rim) / s.cellMm));
    const logo = rgbaToCells(src.data, src.width, src.height, art, art, bg);
    img = { width: n, height: n, data: new Float32Array(n * n * 3) };
    for (let i = 0; i < n * n; i++) img.data.set(bg, i * 3);
    const cx = Math.round((s.sheetMm / 2) / s.cellMm - art / 2), cy = Math.round((s.sheetMm * 0.2 + d / 2) / s.cellMm - art / 2);
    for (let y = 0; y < art; y++) for (let x = 0; x < art; x++) {
      const X = x + cx, Y = y + cy;
      if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
      img.data.set(logo.data.subarray((y * art + x) * 3, (y * art + x) * 3 + 3), (Y * n + X) * 3);
    }
  } else img = rgbaToCells(src.data, src.width, src.height, cells.value, cells.value, bg);
  target.value = img;
  // A design on the bed face reads mirrored from that side, so plan the mirror image.
  const planImg = s.face === 'bed' ? mirrorX(img) : img;
  const light = hexToLinear(s.backlight);
  const fils = filaments.map((f) => ({ ...f }));
  const dl = darkToLight(fils);
  const lightest = dl[dl.length - 1];
  if (s.mode === 'stack') {
    // Lightest filament at the bottom, darkest at the top of the stack.
    const order = [...dl].reverse();
    plan.value = layerStack(planImg, fils, {
      minMm: s.stackMinMm, maxMm: s.stackMaxMm, layerHeight: s.layerHeight, cellMm: s.cellMm, firstLayerMm: s.firstLayerMm,
      swaps: order.map((f, i) => ({ filament: f, startMm: (i * s.stackMaxMm) / order.length })),
    });
  } else {
    // The face that shows the design gets the darkest filament next to it, so
    // dark detail is not washed out by light layers in front of it. Decided by
    // each filament's color, not its slot.
    const order = s.face === 'bed' ? dl : [...dl].reverse();
    plan.value = mixDither(planImg, fils, {
      layers: s.layers, layerHeight: s.layerHeight, cellMm: s.cellMm, light,
      mix: s.mode !== 'dither', dither: s.mode === 'mix' ? 'none' : 'floyd-steinberg', minRun: s.minRun,
      firstLayerMm: s.firstLayerMm, order,
      base: s.backingLayers > 0 ? { filament: lightest, layers: s.backingLayers, position: s.face === 'bed' ? 'top' : 'bottom' } : undefined,
      view: s.view, face: s.face,
      // In room light the art's white is the lit white filament, so don't stretch the image.
      fitGamut: s.view === 'backlit',
      chromaWeight: s.chroma,
    }).plan;
  }
  if (s.shape === 'keychain') {
    // Disk 80% of the size, with a tab and key ring hole in the top 20%.
    const d = s.sheetMm * 0.8;
    const k = keychainDisk(d, d / 4, s.sheetMm * 0.2, Math.max(4, d / 9));
    const dx = (s.sheetMm - d) / 2;
    applyOutline(plan.value, (x, y) => k.outline(x - dx, y));
  }
  // Cells of one filament that touch only along an edge make meshes slicers must repair.
  removeEdgeContacts(plan.value);
  const seen = (im: Image) => (s.face === 'bed' ? mirrorX(im) : im);
  const pred = seen(predictBacklit(plan.value, light));
  draw(cTarget.value, img);
  draw(cPreview.value, pred);
  draw(cView.value, blur(pred, 2));
  draw(cRoom.value, predictFrontlit(plan.value, [0.8, 0.8, 0.8], s.face === 'bed' ? 'bottom' : 'top'));
  LED_PRESETS.forEach((l, i) => drawSmall(ledCanvases[i], blur(seen(predictBacklit(plan.value!, ledLight(l.hex))), 1)));
  busy.value = false;
}

function drawSmall(canvas: HTMLCanvasElement | undefined, img: Image) {
  if (!canvas) return;
  const scale = Math.max(1, Math.floor(160 / img.width));
  const r = cellsToRgba(img, scale);
  canvas.width = r.width; canvas.height = r.height;
  canvas.getContext('2d')!.putImageData(new ImageData(r.data as unknown as Uint8ClampedArray<ArrayBuffer>, r.width, r.height), 0, 0);
}

// Layer stacks change filament between layers only, so a swap list works with a plain STL.
const swaps = computed(() => (plan.value && s.mode === 'stack' ? swapList(plan.value) : null));
const swapText = computed(() => (swaps.value ? swapListText(swaps.value, filaments.map((f) => f.name)) : ''));
function exportSwapList() {
  if (!swapText.value) return;
  const head = `ColorStack swap list. Slice with first layer ${s.firstLayerMm} mm and layer height ${s.layerHeight} mm.\n`;
  download(new TextEncoder().encode(head + swapText.value + '\n'), 'colorstack-swaps.txt', 'text/plain');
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
  const p = staircasePlan(f, cal.steps, s.layerHeight, 8, 0.4, s.firstLayerMm);
  download(toStl(filamentMesh(p, 0), f.name), `staircase-${f.id}.stl`, 'model/stl');
}
const calResult = ref<RGB | null>(null);
function fitCalibration() {
  // one hex color per line, thinnest step first
  const hexes = cal.samples.split(/\s+/).filter(Boolean);
  const toRgb = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as RGB; };
  const th = stepThicknesses(hexes.length, s.layerHeight, s.firstLayerMm);
  const samples = hexes.map((h, i) => ({ thicknessMm: th[i], rgb: toRgb(h) }));
  calResult.value = fitTd(samples, toRgb(cal.reference));
}
function applyCalibration() {
  if (calResult.value && calResult.value.every((v) => Number.isFinite(v))) { filaments[cal.filament].td = [...calResult.value] as RGB; run(); }
}

// Read the step colors from a photo: click the thinnest step, the thickest step, then bare light.
const cPhoto = ref<HTMLCanvasElement>();
const photo = ref<{ data: Uint8ClampedArray; width: number; height: number } | null>(null);
const picks = ref<{ x: number; y: number }[]>([]);
const pickPrompt = computed(() => ['Click the middle of the thinnest step', 'Click the middle of the thickest step', 'Click the bare light next to it', 'Done: check the colors, then Fit TD'][Math.min(picks.value.length, 3)]);
async function loadPhoto(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const bmp = await decodeImage(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0, w, h);
  photo.value = { data: g.getImageData(0, 0, w, h).data, width: w, height: h };
  picks.value = [];
  requestAnimationFrame(drawPhoto);
}
function drawPhoto() {
  const cv = cPhoto.value, ph = photo.value;
  if (!cv || !ph) return;
  cv.width = ph.width; cv.height = ph.height;
  const g = cv.getContext('2d')!;
  g.putImageData(new ImageData(new Uint8ClampedArray(ph.data), ph.width, ph.height), 0, 0);
  g.strokeStyle = '#c040ff'; g.lineWidth = Math.max(2, ph.width / 300);
  for (const p of picks.value) { g.beginPath(); g.arc(p.x, p.y, ph.width / 80, 0, Math.PI * 2); g.stroke(); }
}
function pickPhoto(e: MouseEvent) {
  const cv = cPhoto.value, ph = photo.value;
  if (!cv || !ph || picks.value.length >= 3) return;
  const r = cv.getBoundingClientRect();
  picks.value.push({ x: ((e.clientX - r.left) / r.width) * ph.width, y: ((e.clientY - r.top) / r.height) * ph.height });
  drawPhoto();
  if (picks.value.length === 3) {
    const rad = Math.max(2, Math.round(ph.width / 200));
    const steps = sampleSteps(ph.data, ph.width, ph.height, picks.value[0], picks.value[1], cal.steps, rad);
    cal.samples = steps.map(rgb255ToHex).join('\n');
    cal.reference = rgb255ToHex(samplePoint(ph.data, ph.width, ph.height, picks.value[2], rad));
  }
}
function resetPicks() { picks.value = []; drawPhoto(); }

// Vase-mode flowers colored by height: a swap list for your own vase STL.
const vase = reactive({ heightMm: 60, layerHeight: 0.2, firstLayerMm: 0.2, blendMm: 4, wallMm: 0.45,
  stops: [{ fromMm: 0, filament: 0 }, { fromMm: 30, filament: 2 }] as { fromMm: number; filament: number }[] });
const cVase = ref<HTMLCanvasElement>();
const vasePlan = computed(() => planVase({ heightMm: vase.heightMm, layerHeight: vase.layerHeight, firstLayerMm: vase.firstLayerMm, blendMm: vase.blendMm, stops: vase.stops }));
const vaseText = computed(() => vasePlan.value.swaps.map((e, i) => (i === 0
  ? `Start with slot ${filaments[e.filament].slot} (${filaments[e.filament].name})`
  : `Layer ${e.layer} (Z ${e.zMm.toFixed(2)} mm): change to slot ${filaments[e.filament].slot} (${filaments[e.filament].name})`)).join('\n'));
function addStop() {
  const last = vase.stops[vase.stops.length - 1];
  vase.stops.push({ fromMm: Math.min(vase.heightMm, (last?.fromMm ?? 0) + 10), filament: (last ? last.filament + 1 : 0) % filaments.length });
}
function drawVase() {
  const cv = cVase.value;
  if (!cv) return;
  const cols = vaseColors(vasePlan.value, filaments, hexToLinear(s.backlight), vase.wallMm);
  const H = Math.min(cols.length, 300), W = 60;
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const im = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    // Top of the canvas is the top of the flower.
    const c = cols[Math.floor(((H - 1 - y) / H) * cols.length)];
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 4;
      im.data[q] = linearToSrgb(c[0]); im.data[q + 1] = linearToSrgb(c[1]); im.data[q + 2] = linearToSrgb(c[2]); im.data[q + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
}
function exportVaseList() {
  const head = `ColorStack vase swap list. Slice in vase mode with first layer ${vase.firstLayerMm} mm and layer height ${vase.layerHeight} mm.\n`;
  download(new TextEncoder().encode(head + vaseText.value + '\n'), 'colorstack-vase-swaps.txt', 'text/plain');
}
watch(() => [vasePlan.value, s.backlight, vase.wallMm, filaments.map((f) => f.td.join())], drawVase, { deep: true });

watch(() => [s.mode, s.sheetMm, s.layers, s.layerHeight, s.cellMm, s.minRun, s.backlight, s.stackMinMm, s.stackMaxMm, s.face, s.firstLayerMm, s.backingLayers, s.shape, s.view, s.chroma, s.background], run);
watch(() => filaments.map((f) => [f.color, f.td.join()]), run, { deep: true });
onMounted(() => { run(); drawVase(); });
const materials: Material[] = ['PLA', 'PLA-HT', 'PETG'];
</script>

<template>
  <main>
    <div>
      <section>
        <a href="/" class="brand">Hyphi Tools</a>
        <h1>ColorStack</h1>
        <p class="muted">Multicolor layering, mixing and dithering for prints on the A1 Mini with AMS lite.</p>
        <label>Image <input type="file" accept="image/*" @change="loadFile" /></label>
        <label>Transparent parts become <input type="color" v-model="s.background" /></label>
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
        <label>Backing layers (lightest filament) <input type="number" min="0" v-model.number="s.backingLayers" /></label>
        <label>Shape
          <select v-model="s.shape"><option value="square">Square sheet</option><option value="keychain">Keychain disk</option></select>
        </label>
        <label>Seen with
          <select v-model="s.view"><option value="backlit">Light behind it (toppers, sheets)</option><option value="room">Room light (keychains, signs)</option></select>
        </label>
        <label v-if="s.view === 'backlit'">Backlight <input type="color" v-model="s.backlight" /></label>
        <label v-if="s.mode !== 'stack'">Keep color over brightness
          <input type="range" min="1" max="3" step="0.25" v-model.number="s.chroma" /></label>
        <p class="muted">Slice with the same first layer and layer height so color layers line up. Raise "keep color" when your filaments can't reach the art's colors and the result looks grey.</p>
      </section>
      <section>
        <h2>Calibrate a spool</h2>
        <label>Filament
          <select v-model.number="cal.filament"><option v-for="(f, i) in filaments" :key="f.id" :value="i">{{ f.name }}</option></select>
        </label>
        <label>Steps <input type="number" v-model.number="cal.steps" /></label>
        <button @click="exportStaircase">Download staircase STL</button>
        <p class="muted">Print it with the first layer and layer height set above, hold it over a light, and take a photo with some bare light beside it.</p>
        <label>Photo <input type="file" accept="image/*" @change="loadPhoto" /></label>
        <template v-if="photo">
          <p class="muted">{{ pickPrompt }} <button v-if="picks.length" @click="resetPicks">Start over</button></p>
          <canvas ref="cPhoto" class="photo" role="img" aria-label="Staircase photo: click to pick points" @click="pickPhoto"></canvas>
        </template>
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
        <div v-show="source && s.view === 'backlit'">
          <h2 style="margin-top:12px">Under Hyphi LED colors</h2>
          <div class="previews small">
            <figure v-for="(l, i) in LED_PRESETS" :key="l.name"><canvas :ref="setLed(i)"></canvas><figcaption>{{ l.name }}</figcaption></figure>
          </div>
          <p class="muted">LED colors are approximate; check one print under your own lights.</p>
        </div>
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
        <template v-if="s.mode === 'stack'">
          <h2 style="margin-top:12px">Swap list</h2>
          <pre v-if="swapText" class="list">{{ swapText }}</pre>
          <button v-if="swapText" @click="exportSwapList">Download swap list</button>
          <p class="muted">For a plain STL: add each change on Bambu Studio's layer slider. The 3MF already holds the colors.</p>
        </template>
      </section>
      <section>
        <h2>Vase-mode flower by height</h2>
        <p class="muted">Color a vase-mode print (your own STL) from stem to tip. A blend zone alternates two filaments layer by layer so the colors fade into each other; each alternation is one AMS swap.</p>
        <div class="vase">
          <div>
            <label>Height (mm) <input type="number" v-model.number="vase.heightMm" /></label>
            <label>Layer height (mm) <input type="number" step="0.04" v-model.number="vase.layerHeight" /></label>
            <label>First layer (mm) <input type="number" step="0.04" v-model.number="vase.firstLayerMm" /></label>
            <label>Blend zone (mm) <input type="number" min="0" v-model.number="vase.blendMm" /></label>
            <label>Wall (mm) <input type="number" step="0.05" v-model.number="vase.wallMm" /></label>
            <div class="stop" v-for="(st, i) in vase.stops" :key="i">
              <span>From</span><input type="number" v-model.number="st.fromMm" /><span>mm</span>
              <select v-model.number="st.filament"><option v-for="(f, j) in filaments" :key="f.id" :value="j">{{ f.slot }}: {{ f.name }}</option></select>
              <button v-if="vase.stops.length > 1" @click="vase.stops.splice(i, 1)" title="Remove">×</button>
            </div>
            <button v-if="vase.stops.length < 8" @click="addStop">Add a color</button>
            <table style="margin-top:8px">
              <tr><td>AMS swaps</td><td>{{ vasePlan.swaps.length - 1 }}</td></tr>
              <tr><td>Purge</td><td>{{ ((vasePlan.swaps.length - 1) * s.flushGrams).toFixed(1) }} g</td></tr>
            </table>
            <button @click="exportVaseList">Download swap list</button>
          </div>
          <figure><canvas ref="cVase" class="tall"></canvas><figcaption>Wall, backlit</figcaption></figure>
        </div>
      </section>
    </div>
  </main>
</template>
