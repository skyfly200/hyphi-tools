// Generative mode: grow an Assembly from a seed panel by rules. Each rule says which panels it applies to (by depth, sides,
// kind) and which neighbours to snap on (which edge, how many sides, what fold). Deterministic for a given seed.
import { makeAssembly, regularPolygon, snapPolygon, panelGeometry } from './assembly.js';
import { dist } from './vec.js';

function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

/**
 * ruleSet = {
 *   edgeMm: 40, seed: 1, maxPanels: 80, maxDepth: 6,
 *   start: { sides: 4, kind: 'flat' },
 *   rules: [ { when: { depth: [0,0], sides: 4, kind: 'flat' }, add: [ { edge: 'all'|'opposite'|'random'|n, sides: 4, fold: 90, kind: 'flat', p: 1 } ] } ]
 * }
 */
export function generate(ruleSet) {
  const rs = { edgeMm: 40, seed: 1, maxPanels: 80, maxDepth: 6, start: { sides: 4, kind: 'flat' }, rules: [], ...ruleSet };
  const rand = rng(rs.seed), panels = [], rejected = [];
  const add = (loop, kind, depth, parent, attachEdge, extra = {}) => { panels.push({ id: `G${panels.length + 1}`, kind, loop, depth, parent, attachEdge, sides: loop.length, ...extra }); return panels.length - 1; };
  const current = () => makeAssembly(panels.map(p => ({ id: p.id, kind: p.kind, loop: p.loop })));
  add(regularPolygon(rs.start.sides, rs.edgeMm), rs.start.kind || 'flat', 0, null, null);
  const matches = (rule, p) => {
    const w = rule.when || {}, [lo, hi] = Array.isArray(w.depth) ? w.depth : w.depth != null ? [w.depth, w.depth] : [0, Infinity];
    return p.depth >= lo && p.depth <= hi && (w.sides == null || w.sides === p.sides) && (w.kind == null || w.kind === p.kind);
  };
  const exists = loop => {
    const c = loop.reduce((s, v) => [s[0] + v[0] / loop.length, s[1] + v[1] / loop.length, s[2] + v[2] / loop.length], [0, 0, 0]);
    return panels.some(q => { const qc = q.loop.reduce((s, v) => [s[0] + v[0] / q.loop.length, s[1] + v[1] / q.loop.length, s[2] + v[2] / q.loop.length], [0, 0, 0]); return dist(qc, c) < rs.edgeMm * 0.2; });
  };
  for (let qi = 0; qi < panels.length && panels.length < rs.maxPanels; qi++) {
    const p = panels[qi]; if (p.depth >= rs.maxDepth) continue;
    const rule = rs.rules.find(r => matches(r, p)); if (!rule) continue;
    for (const spec of rule.add) {
      const asm = current(), me = asm.panels[qi], n = me.verts.length;
      const free = [...Array(n).keys()].filter(k => k !== p.attachEdge);
      let edges;
      if (spec.edge === 'all' || spec.edge == null) edges = free;
      else if (spec.edge === 'opposite') edges = p.attachEdge == null ? [Math.floor(n / 2)] : [(p.attachEdge + Math.floor(n / 2)) % n];
      else if (spec.edge === 'random') edges = [free[Math.floor(rand() * free.length)]];
      else edges = [spec.edge % n];
      for (const k of edges) {
        if (panels.length >= rs.maxPanels) break;
        if (spec.p != null && rand() > spec.p) continue;
        const a2 = current();
        const loop = snapPolygon(a2, a2.panels[qi], k, spec.sides, spec.fold ?? 0, spec.edgeMm ?? rs.edgeMm);
        if (exists(loop)) { rejected.push({ parent: p.id, edge: k, reason: 'overlaps an existing panel (kept as shared neighbour)' }); continue; }
        // the shared edge on the child runs q->p, so it is edge index sides-1... vertex0 = q, vertex1 = p: that is edge 0
        add(loop, spec.kind || 'flat', p.depth + 1, p.id, 0, spec.domeHeightMm ? { domeHeightMm: spec.domeHeightMm } : {});
      }
    }
  }
  const assembly = current();
  panels.forEach((p, i) => { if (p.domeHeightMm) assembly.panels[i].domeHeightMm = p.domeHeightMm; });
  return { assembly, rejected, depths: panels.map(p => p.depth) };
}

/** Rule sets that close into the regular solids; handy as presets and as tests of the snap geometry. */
export const RULES = {
  cube: { edgeMm: 40, start: { sides: 4 }, maxDepth: 3, rules: [{ when: { depth: 0 }, add: [{ edge: 'all', sides: 4, fold: 90 }] }, { when: { depth: 1 }, add: [{ edge: 'opposite', sides: 4, fold: 90 }] }] },
  dodecahedron: { edgeMm: 40, start: { sides: 5 }, maxDepth: 4, rules: [{ when: { depth: [0, 3] }, add: [{ edge: 'all', sides: 5, fold: 63.4349 }] }] },
  icosahedron: { edgeMm: 40, start: { sides: 3 }, maxDepth: 6, maxPanels: 40, rules: [{ when: { depth: [0, 5] }, add: [{ edge: 'all', sides: 3, fold: 41.8103 }] }] },
  octahedron: { edgeMm: 40, start: { sides: 3 }, maxDepth: 4, rules: [{ when: { depth: [0, 3] }, add: [{ edge: 'all', sides: 3, fold: 70.5288 }] }] }
};
