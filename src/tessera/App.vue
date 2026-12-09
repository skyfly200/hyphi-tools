<script setup>
import { computed } from 'vue';
import Viewport from './Viewport.vue';
import { RULES } from '@hyphi/tessera';
import { state, raw, loadPreset, loadFile, refit, pickRules, runGenerate, manualPlace, manualSnap, manualRemove, exportJson } from './store.js';

const res = computed(() => { void state.version; return raw.result.value; });
const issues = computed(() => res.value?.issues || []);
const PRESETS = ['VOX cube', 'Orb', 'Ornament: dodecahedron', 'Ornament: icosahedron', 'Ornament: octahedron'];
const onFile = e => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; };
</script>

<template>
  <div class="app">
    <header class="top"><b>Tessera</b><span class="sub">Lattice · Facets · one shared connector</span>
      <span class="sp"></span>
      <button @click="exportJson" :disabled="!res">Export JSON</button>
      <a href="/">Hyphi Tools</a></header>
    <div class="body">
      <aside class="side">
        <div class="tabs"><button v-for="m in ['fit', 'generate', 'manual']" :key="m" :class="{ on: state.mode === m }" @click="state.mode = m">{{ m }}</button></div>

        <section v-if="state.mode === 'fit'">
          <h4>Fit a target shape</h4>
          <div class="chips"><button v-for="p in PRESETS" :key="p" :class="{ on: state.source === p }" @click="loadPreset(p)">{{ p }}</button></div>
          <label class="file">Import OBJ / STL<input type="file" accept=".obj,.stl" @change="onFile" /></label>
          <div class="row"><label>Size mm<input type="number" v-model.number="state.fit.sizeMm" min="20" @change="refit" /></label>
            <label>Flat tol °<input type="number" v-model.number="state.fit.flatDeg" step="0.5" min="0" @change="refit" /></label></div>
          <div class="row"><label>Dome tol °<input type="number" v-model.number="state.fit.domeDeg" step="1" min="0" @change="refit" /></label>
            <label>Max edge mm<input type="number" v-model.number="state.fit.maxEdgeMm" min="30" @change="refit" /></label></div>
          <p class="hint">Triangles merge into flat Facets; curving regions become domed Facets with straight edges; oversize flats fan into segments.</p>
        </section>

        <section v-if="state.mode === 'generate'">
          <h4>Rule set</h4>
          <div class="chips"><button v-for="(r, k) in RULES" :key="k" :class="{ on: state.rulePreset === k }" @click="pickRules(k)">{{ k }}</button></div>
          <textarea v-model="state.rulesText" spellcheck="false" rows="16"></textarea>
          <button class="go" @click="runGenerate">Grow</button>
        </section>

        <section v-if="state.mode === 'manual'">
          <h4>Snap panels</h4>
          <div class="row"><label>Sides<input type="number" v-model.number="state.manual.sides" min="3" max="8" /></label>
            <label>Kind<select v-model="state.manual.kind"><option>flat</option><option>domed</option><option>segment</option></select></label></div>
          <div class="row"><label>Edge mm<input type="number" v-model.number="state.manual.edgeMm" min="20" /></label><button class="go" @click="manualPlace">Place root</button></div>
          <div class="row"><label>Onto panel<select v-model="state.manual.onId"><option v-for="n in state.manualNodes" :key="n.id">{{ n.id }}</option></select></label>
            <label>Edge #<input type="number" v-model.number="state.manual.edge" min="0" max="7" /></label></div>
          <div class="row"><label>Fold °<input type="number" v-model.number="state.manual.fold" step="1" /></label><button class="go" :disabled="!state.manualNodes.length" @click="manualSnap">Snap</button></div>
          <ul class="nodes"><li v-for="n in state.manualNodes" :key="n.id">{{ n.id }} · {{ n.kind }} {{ n.sides }}-gon <small v-if="n.parent">on {{ n.parent }}[{{ n.parentEdge }}] {{ n.fold }}°</small><button @click="manualRemove(n.id)">×</button></li></ul>
          <p class="hint">Fold 0 continues flat, 90 turns a cube corner. New panels snap onto edge # of the chosen panel.</p>
        </section>

        <h4>Layers</h4>
        <div class="chips"><label v-for="(_, k) in state.layers" :key="k"><input type="checkbox" v-model="state.layers[k]" /> {{ k }}</label></div>
        <p v-if="state.error" class="err">{{ state.error }}</p>
      </aside>
      <main class="view"><Viewport />
        <div class="legend"><i style="background:#7b5cfa"></i>flat <i style="background:#ff6b35"></i>domed <i style="background:#3fbf7f"></i>segment <i style="background:#fff"></i>controller <i style="background:#f5d76e"></i>power inject</div></main>
      <aside class="side right" v-if="res">
        <h4>Solution <span :class="res.summary.printable ? 'ok' : 'bad'">{{ res.summary.printable ? 'buildable' : 'needs fixes' }}</span></h4>
        <table>
          <tr><td>Facets</td><td>{{ res.summary.panels }} ({{ Object.entries(res.summary.kinds).map(([k, v]) => v + ' ' + k).join(', ') }})</td></tr>
          <tr><td>Lattice</td><td>{{ res.summary.struts }} struts, {{ res.summary.nodes }} nodes <span v-if="res.summary.closed">· closed</span><span v-else>· {{ res.summary.openEdges }} open edges</span></td></tr>
          <tr><td>Connectors</td><td>{{ res.summary.connectors }} mated, {{ res.summary.openSockets }} open</td></tr>
          <tr><td>Controller</td><td>{{ res.summary.controller }}</td></tr>
          <tr><td>Data chains</td><td>{{ res.summary.chains }} (longest {{ res.summary.longestChain }})</td></tr>
          <tr><td>Power</td><td>{{ (res.summary.totalMA / 1000).toFixed(2) }} A, {{ res.summary.injections }} injection point(s)</td></tr>
        </table>
        <h4>Issues <small>{{ res.summary.errors }} errors · {{ res.summary.warnings }} warnings</small></h4>
        <ul class="issues"><li v-if="!issues.length" class="ok">None</li><li v-for="(i, k) in issues.slice(0, 40)" :key="k" :class="i.level">{{ i.msg }}</li></ul>
        <h4>Data chains</h4>
        <ol class="chains"><li v-for="c in res.data.chains" :key="c.id"><b>{{ c.id }}</b> from {{ c.from }}: {{ c.panels.join(' → ') }}</li></ol>
        <ul class="notes"><li v-for="n in state.notes" :key="n">{{ n }}</li></ul>
      </aside>
    </div>
  </div>
</template>

<style>
.tessera-root, .tessera-root * { box-sizing: border-box; }
.tessera-root { --bg:#0a0a0f; --s:#111118; --bd:#2a2a3a; --t:#e8e8f0; --sub:#7a7a9a; --ac:#ff6b35; --ac2:#7b5cfa; --ok:#4caf50; --warn:#f5a623; --bad:#ff5252;
  font-family:'DM Sans',sans-serif; background:var(--bg); color:var(--t); position:fixed; inset:0; font-size:13px; }
.tessera-root .app { display:flex; flex-direction:column; height:100%; }
.tessera-root .top { display:flex; align-items:center; gap:12px; padding:8px 14px; background:var(--s); border-bottom:1px solid var(--bd); }
.tessera-root .top b { font-size:15px; letter-spacing:.04em; } .tessera-root .sub { color:var(--sub); } .tessera-root .sp { flex:1; }
.tessera-root a { color:var(--sub); text-decoration:none; }
.tessera-root .body { flex:1; display:flex; min-height:0; }
.tessera-root .side { width:290px; overflow:auto; padding:12px; background:var(--s); border-right:1px solid var(--bd); }
.tessera-root .side.right { border-right:0; border-left:1px solid var(--bd); width:320px; }
.tessera-root .view { flex:1; position:relative; background:#14141c; }
.tessera-root h4 { margin:14px 0 6px; font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:var(--sub); }
.tessera-root button, .tessera-root select, .tessera-root input, .tessera-root textarea { font:inherit; color:var(--t); background:#1b1b26; border:1px solid var(--bd); border-radius:6px; padding:5px 8px; }
.tessera-root button { cursor:pointer; } .tessera-root button:hover { border-color:var(--ac2); } .tessera-root button:disabled { opacity:.4; cursor:default; }
.tessera-root button.on { background:var(--ac2); border-color:var(--ac2); } .tessera-root .go { background:var(--ac); border-color:var(--ac); color:#111; font-weight:600; }
.tessera-root .tabs { display:flex; gap:4px; } .tessera-root .tabs button { flex:1; text-transform:capitalize; }
.tessera-root .chips { display:flex; flex-wrap:wrap; gap:6px; align-items:center; } .tessera-root .chips label { color:var(--sub); }
.tessera-root .row { display:flex; gap:8px; margin:6px 0; align-items:flex-end; } .tessera-root .row label { flex:1; display:flex; flex-direction:column; gap:2px; color:var(--sub); font-size:11px; }
.tessera-root .row input, .tessera-root .row select { width:100%; }
.tessera-root textarea { width:100%; margin:8px 0; font-family:ui-monospace,monospace; font-size:11px; }
.tessera-root .file { display:block; margin:10px 0; color:var(--sub); } .tessera-root .file input { display:block; margin-top:4px; width:100%; }
.tessera-root .hint { color:var(--sub); font-size:11px; line-height:1.4; } .tessera-root .err { color:var(--bad); }
.tessera-root table { width:100%; border-collapse:collapse; } .tessera-root td { padding:3px 0; vertical-align:top; } .tessera-root td:first-child { color:var(--sub); width:90px; }
.tessera-root ul, .tessera-root ol { margin:0; padding-left:16px; } .tessera-root li { margin:2px 0; }
.tessera-root .nodes { list-style:none; padding:0; } .tessera-root .nodes li { display:flex; justify-content:space-between; align-items:center; }
.tessera-root .issues li.error { color:var(--bad); } .tessera-root .issues li.warn { color:var(--warn); } .tessera-root .ok { color:var(--ok); } .tessera-root .bad { color:var(--bad); }
.tessera-root .chains { font-size:11px; color:var(--sub); } .tessera-root .notes { color:var(--sub); font-size:11px; margin-top:10px; }
.tessera-root .legend { position:absolute; left:10px; bottom:10px; background:rgba(10,10,15,.7); padding:6px 10px; border-radius:8px; font-size:11px; color:var(--sub); }
.tessera-root .legend i { display:inline-block; width:9px; height:9px; border-radius:2px; margin:0 4px 0 10px; } .tessera-root .legend i:first-child { margin-left:0; }
@media (max-width:900px) { .tessera-root .body { flex-direction:column; overflow:auto; } .tessera-root .side, .tessera-root .side.right { width:100%; } .tessera-root .view { min-height:60vh; flex:none; } }
</style>
