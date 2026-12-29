import { reactive, shallowRef } from 'vue';
import { solve, fitMesh, generate, RULES, createManual, voxCube, orb, ornament, parseOBJ, parseSTL, TESSERA_STANDARD } from '@hyphi/tessera';
import { POLYHEDRA } from '@hyphi/polyhedra';

export const state = reactive({
  mode: 'fit',
  source: 'VOX cube',
  fit: { sizeMm: 100, flatDeg: 4, domeDeg: 0, maxEdgeMm: TESSERA_STANDARD.edgeMaxMm },
  rulesText: JSON.stringify(RULES.dodecahedron, null, 2),
  rulePreset: 'dodecahedron',
  manual: { edgeMm: 40, onId: '', edge: 0, sides: 4, fold: 90, kind: 'flat' },
  manualNodes: [],
  layers: { data: true, power: true, open: true, nodes: true },
  notes: [], error: '', version: 0
});
export const raw = { assembly: shallowRef(null), result: shallowRef(null), mesh: null };
let manual = createManual({ edgeMm: state.manual.edgeMm });

function publish(assembly, notes = []) {
  const result = solve(assembly, { standard: { edgeMaxMm: state.fit.maxEdgeMm } });
  raw.assembly.value = assembly; raw.result.value = result;
  state.notes = notes; state.error = ''; state.version++;
}
const guard = fn => { try { fn(); } catch (e) { state.error = String(e.message || e); } };

export function loadPreset(name) {
  guard(() => {
    state.source = name;
    const std = { edgeMaxMm: state.fit.maxEdgeMm };
    if (name === 'VOX cube') { const r = voxCube(state.fit.sizeMm); return publish(r.assembly, ['VOX: one flat Facet per cube face']); }
    if (name === 'Orb') { const r = orb({ radiusMm: state.fit.sizeMm / 2, freq: 1, standard: std }); return publish(r.assembly, ['Orb: geodesic Lattice, domed Facets with the same straight edges and flange as flat ones']); }
    const id = { 'Ornament: dodecahedron': 'dodeca', 'Ornament: icosahedron': 'icosa', 'Ornament: octahedron': 'octa' }[name];
    const r = ornament(POLYHEDRA[id].build(), { sizeMm: state.fit.sizeMm * 0.6 });
    publish(r.assembly, ['Ornament: every panel is one single-LED face']);
  });
}
export function loadFile(file) {
  const rd = new FileReader();
  const isStl = /\.stl$/i.test(file.name);
  rd.onload = () => guard(() => { raw.mesh = isStl ? parseSTL(rd.result) : parseOBJ(rd.result); state.source = file.name; refit(); });
  isStl ? rd.readAsArrayBuffer(file) : rd.readAsText(file);
}
export function refit() {
  guard(() => {
    if (!raw.mesh) return loadPreset(state.source in { 'VOX cube': 1, Orb: 1 } || state.source.startsWith('Ornament') ? state.source : 'VOX cube');
    const r = fitMesh(raw.mesh, { sizeMm: state.fit.sizeMm, flatDeg: state.fit.flatDeg, domeDeg: state.fit.domeDeg, standard: { edgeMaxMm: state.fit.maxEdgeMm } });
    publish(r.assembly, [`${r.stats.triangles} triangles → ${r.stats.flat} flat, ${r.stats.domed} domed, ${r.stats.segment} segment Facets`, ...r.notes]);
  });
}
export function pickRules(name) { state.rulePreset = name; state.rulesText = JSON.stringify(RULES[name], null, 2); runGenerate(); }
export function runGenerate() {
  guard(() => {
    const g = generate(JSON.parse(state.rulesText));
    state.source = 'rule set';
    publish(g.assembly, [`${g.assembly.panels.length} panels grown from the rule set`, ...(g.rejected.length ? [`${g.rejected.length} snaps landed on an existing panel and were shared`] : [])]);
  });
}
function syncManual() { state.manualNodes = manual.nodes; publish(manual.assembly(), [`${manual.nodes.length} panels snapped by hand`]); }
export function manualReset() { manual = createManual({ edgeMm: state.manual.edgeMm }); state.manualNodes = []; raw.assembly.value = null; raw.result.value = null; state.version++; }
export function manualPlace() { guard(() => { manualReset(); const id = manual.place({ sides: +state.manual.sides, kind: state.manual.kind, edge: +state.manual.edgeMm }); state.manual.onId = id; state.source = 'manual'; syncManual(); }); }
export function manualSnap() { guard(() => { const id = manual.snap(state.manual.onId, +state.manual.edge, { sides: +state.manual.sides, fold: +state.manual.fold, kind: state.manual.kind }); state.manual.onId = id; syncManual(); }); }
export function manualRemove(id) { guard(() => { manual.remove(id); state.manualNodes = manual.nodes; if (!manual.nodes.find(n => n.id === state.manual.onId)) state.manual.onId = manual.nodes[0]?.id || ''; if (manual.nodes.length) syncManual(); else manualReset(); }); }
export function exportJson() {
  const blob = new Blob([JSON.stringify({ assembly: raw.assembly.value, solution: raw.result.value }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'tessera-build.json'; a.click(); URL.revokeObjectURL(a.href);
}
