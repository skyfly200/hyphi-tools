// Manual mode: snap panels together by hand. The same snap primitive generate mode uses, with a small editable model so a
// UI can add, snap and remove panels and re-solve. Removing a panel also removes everything snapped onto it.
import { makeAssembly, regularPolygon, snapPolygon } from './assembly.js';
import { solve } from './solver.js';

export function createManual({ edgeMm = 40 } = {}) {
  let nodes = [], counter = 0;
  const byId = id => nodes.find(n => n.id === id);
  const assembly = () => makeAssembly(nodes.map(n => ({ id: n.id, kind: n.kind, loop: n.loop, ...(n.domeHeightMm ? { domeHeightMm: n.domeHeightMm } : {}) })));
  return {
    get nodes() { return nodes.map(n => ({ id: n.id, kind: n.kind, sides: n.loop.length, parent: n.parent, parentEdge: n.parentEdge, fold: n.fold })); },
    /** Place the first panel (or a free-standing one) at the origin. */
    place({ sides = 4, kind = 'flat', edge = edgeMm, domeHeightMm } = {}) {
      if (nodes.length) throw new Error('a root panel already exists; use snap()');
      const n = { id: `M${++counter}`, kind, loop: regularPolygon(sides, edge), parent: null, domeHeightMm };
      nodes.push(n); return n.id;
    },
    /** Snap a new panel onto edge `edge` of panel `onId`. fold: 0 = coplanar, 90 = cube corner. */
    snap(onId, edge, { sides = 4, kind = 'flat', fold = 0, edgeLength, domeHeightMm } = {}) {
      const base = byId(onId); if (!base) throw new Error(`no panel ${onId}`);
      const asm = assembly(), idx = nodes.indexOf(base);
      if (edge < 0 || edge >= base.loop.length) throw new Error(`panel ${onId} has no edge ${edge}`);
      const loop = snapPolygon(asm, asm.panels[idx], edge, sides, fold, edgeLength);
      const n = { id: `M${++counter}`, kind, loop, parent: onId, parentEdge: edge, fold, domeHeightMm, sides };
      nodes.push(n); return n.id;
    },
    remove(id) {
      const doomed = new Set([id]); let grew = true;
      while (grew) { grew = false; for (const n of nodes) if (n.parent && doomed.has(n.parent) && !doomed.has(n.id)) { doomed.add(n.id); grew = true; } }
      nodes = nodes.filter(n => !doomed.has(n.id)); return [...doomed];
    },
    assembly,
    solve: opts => solve(assembly(), opts),
    toJSON() { return nodes.map(({ id, kind, loop, parent, parentEdge, fold, domeHeightMm }) => ({ id, kind, loop, parent, parentEdge, fold, domeHeightMm })); }
  };
}
