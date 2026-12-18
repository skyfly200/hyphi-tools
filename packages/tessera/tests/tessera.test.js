import test from 'node:test';
import assert from 'node:assert/strict';
import { voxCube, orb, ornament, generate, RULES, createManual, solve, fitMesh, meshFromSolid, parseOBJ, makeAssembly, regularPolygon, icosphere } from '../src/index.js';
import { POLYHEDRA } from '../../polyhedra/src/index.js';

test('fit: a cube mesh of 12 triangles becomes 6 flat Facets that close', () => {
  const { assembly, stats } = voxCube(80);
  assert.equal(stats.flat, 6); assert.equal(stats.triangles, 12);
  const r = solve(assembly);
  assert.equal(r.summary.closed, true);
  assert.equal(r.summary.sharedEdges, 12);
  assert.equal(r.summary.nodes, 8);
  r.lattice.struts.forEach(s => assert.ok(Math.abs(s.foldDeg - 90) < 1e-6));
  assert.equal(r.summary.errors, 0);
});

test('solver: data chain reaches every panel from a central controller and chains cover all panels once', () => {
  const r = solve(voxCube(80).assembly);
  const all = r.data.chains.flatMap(c => c.panels);
  assert.equal(all.length, 6); assert.equal(new Set(all).size, 6);
  assert.equal(r.data.unreached.length, 0);
  assert.ok(r.controller);
  assert.equal(r.data.links.length, 5); // a spanning tree over 6 panels
});

test('Orb: freq-1 geodesic gives 20 domed triangular Facets with matching straight edges', () => {
  const { assembly, stats } = orb({ radiusMm: 100 });
  assert.equal(stats.domed, 20);
  const r = solve(assembly);
  assert.equal(r.summary.closed, true);
  assert.equal(r.summary.kinds.domed, 20);
  assert.equal(r.summary.struts, 30); assert.equal(r.summary.nodes, 12);
  assert.ok(assembly.panels.every(p => p.domeHeightMm > 0));
  // edge lengths agree across shared edges
  assert.equal(r.issues.filter(i => i.code === 'edge-mismatch').length, 0);
});

test('fit: a noisy-flat sphere merges into fewer, domed Facets when domeDeg allows it', () => {
  const m = icosphere(3, 100);
  const flat = fitMesh(m, { flatDeg: 0.1, domeDeg: 0, segment: false });
  const domed = fitMesh(m, { flatDeg: 0.1, domeDeg: 25, maxDomeTriangles: 9, segment: false });
  assert.ok(domed.assembly.panels.length < flat.assembly.panels.length);
  assert.ok(domed.stats.domed > 0);
});

test('oversized flat panels are fanned into segments', () => {
  const { assembly, stats } = voxCube(300);
  assert.equal(stats.segment, 24); // 6 faces x 4 fan triangles
  assert.ok(assembly.panels.every(p => p.kind === 'segment'));
});

test('generate: rule sets close into the regular solids and match the solver', () => {
  for (const [name, n, folds] of [['cube', 6, 90], ['octahedron', 8, 70.5288], ['icosahedron', 20, 41.8103], ['dodecahedron', 12, 63.4349]]) {
    const { assembly } = generate(RULES[name]);
    assert.equal(assembly.panels.length, n, name);
    const r = solve(assembly);
    assert.equal(r.summary.closed, true, `${name} closed`);
    r.lattice.struts.forEach(s => assert.ok(Math.abs(s.foldDeg - folds) < 0.01, `${name} fold ${s.foldDeg}`));
    assert.equal(r.summary.errors, 0, `${name} ${JSON.stringify(r.issues)}`);
  }
});

test('generate is deterministic per seed and honours maxPanels', () => {
  const rules = { edgeMm: 40, seed: 7, maxPanels: 9, maxDepth: 4, start: { sides: 4 }, rules: [{ when: { depth: [0, 3] }, add: [{ edge: 'random', sides: 4, fold: 0 }, { edge: 'random', sides: 3, fold: 30 }] }] };
  const a = generate(rules), b = generate(rules);
  assert.deepEqual(a.assembly, b.assembly);
  assert.ok(a.assembly.panels.length <= 9);
  assert.notDeepEqual(generate({ ...rules, seed: 8 }).assembly, a.assembly);
});

test('manual: snapping squares at 90 degrees builds a cube; removal cascades', () => {
  const m = createManual({ edgeMm: 40 });
  const base = m.place({ sides: 4 });
  const sides = [0, 1, 2, 3].map(k => m.snap(base, k, { sides: 4, fold: 90 }));
  const top = m.snap(sides[0], 2, { sides: 4, fold: 90 });
  const r = m.solve();
  assert.equal(r.summary.panels, 6); assert.equal(r.summary.closed, true);
  assert.equal(m.remove(sides[0]).length, 2); // the side and the top hanging off it
  assert.equal(m.solve().summary.panels, 4);
  void top;
});

test('solver flags open edges, mismatched edges and over-sharp folds', () => {
  const m = createManual({ edgeMm: 40 });
  const a = m.place({ sides: 4 });
  m.snap(a, 0, { sides: 4, fold: 150 });
  const r = m.solve();
  assert.equal(r.summary.closed, false);
  assert.ok(r.issues.some(i => i.code === 'fold-too-sharp'));
  const asm = makeAssembly([{ kind: 'flat', loop: regularPolygon(4, 40) }, { kind: 'flat', loop: regularPolygon(4, 40).map(p => [p[0] + 56.5685, p[1], p[2]]) }]);
  assert.equal(solve(asm).summary.sharedEdges, 0);
});

test('T-junctions (edges that do not match in length) are errors', () => {
  const asm = { vertices: [[0, 0, 0], [80, 0, 0], [80, 40, 0], [0, 40, 0], [40, 0, 0], [40, -40, 0], [0, -40, 0], [80, -40, 0]], panels: [
    { id: 'A', kind: 'flat', verts: [0, 1, 2, 3] }, { id: 'B', kind: 'flat', verts: [6, 5, 4, 0] }, { id: 'C', kind: 'flat', verts: [5, 7, 1, 4] }] };
  const r = solve(asm);
  assert.ok(r.issues.some(i => i.code === 't-junction' && i.panel === 'A'));
  assert.equal(r.summary.printable, false);
});

test('disconnected assemblies are reported', () => {
  const asm = makeAssembly([{ kind: 'flat', loop: regularPolygon(4, 40) }, { kind: 'flat', loop: regularPolygon(4, 40).map(p => [p[0] + 200, p[1], p[2]]) }]);
  const r = solve(asm);
  assert.ok(r.issues.some(i => i.code === 'disconnected'));
  assert.equal(r.summary.printable, false);
});

test('power: injections are added when a chain exceeds the supply budget', () => {
  const { assembly } = generate(RULES.icosahedron);
  const r = solve(assembly, { standard: { supplyMA: 300 } }); // 5 LEDs worth
  assert.ok(r.power.injections.length > 1);
  assert.equal(r.power.totalMA, 20 * 60);
});

test('ornament: a dodecahedron from @hyphi/polyhedra becomes 12 single-LED Facets', () => {
  const solid = POLYHEDRA.dodeca.build();
  assert.ok(solid);
  const { assembly } = ornament(solid, { sizeMm: 70 });
  const r = solve(assembly, { standard: { edgeMinMm: 10 } });
  assert.equal(r.summary.panels, 12); assert.equal(r.summary.closed, true);
});

test('OBJ import: quads are triangulated and welded', () => {
  const obj = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n';
  const m = parseOBJ(obj);
  assert.equal(m.positions.length, 4); assert.equal(m.triangles.length, 2);
});
