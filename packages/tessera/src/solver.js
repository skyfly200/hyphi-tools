// The shared solver: Assembly in, Lattice + connector placement + power/data chains + issues out.
// Pure functions over plain data, no DOM, no three.js, so it can be lifted into Bramble unchanged.
import { sub, dot, cross, norm, len, mul, add, lerp, dist, angleBetween } from './vec.js';
import { panelGeometry, ekey } from './assembly.js';
import { withStandard } from './standard.js';

const deg = r => (r * 180) / Math.PI;

/** Adjacency: which panels share which edges, plus the open (boundary) and non-manifold edges. */
export function buildGraph(asm) {
  const edges = new Map(); // ekey -> [{panel, k, a, b}]
  asm.panels.forEach((p, pi) => p.verts.forEach((v, k) => {
    const w = p.verts[(k + 1) % p.verts.length], key = ekey(v, w);
    if (!edges.has(key)) edges.set(key, []);
    edges.get(key).push({ panel: pi, k, a: v, b: w });
  }));
  const shared = [], open = [], nonManifold = [];
  for (const [key, uses] of edges) {
    if (uses.length === 2) shared.push({ key, a: uses[0], b: uses[1] });
    else if (uses.length === 1) open.push({ key, use: uses[0] });
    else nonManifold.push({ key, uses });
  }
  const adj = asm.panels.map(() => []);
  for (const s of shared) { adj[s.a.panel].push({ to: s.b.panel, key: s.key }); adj[s.b.panel].push({ to: s.a.panel, key: s.key }); }
  return { edges, shared, open, nonManifold, adj };
}

/**
 * Exterior fold across a shared edge, degrees. 0 = coplanar, 90 = cube corner, >0 convex, <0 concave.
 */
export function foldAcross(asm, geoms, s) {
  const A = geoms[s.a.panel], B = geoms[s.b.panel];
  const p = asm.vertices[s.a.a], q = asm.vertices[s.a.b], ev = norm(sub(q, p));
  const ang = angleBetween(A.normal, B.normal);
  // convex if B's centre lies below A's plane
  const below = dot(sub(B.center, A.center), A.normal) < 0;
  void ev;
  return below ? deg(ang) : -deg(ang);
}

/** Centre panel by graph eccentricity (where the controller goes: shortest worst-case chain). */
function graphCentre(adj) {
  let best = 0, bestEcc = Infinity;
  for (let s = 0; s < adj.length; s++) {
    const d = bfs(adj, s), ecc = Math.max(...d.filter(x => x >= 0));
    if (ecc < bestEcc) { bestEcc = ecc; best = s; }
  }
  return best;
}
function bfs(adj, s) {
  const d = new Array(adj.length).fill(-1); d[s] = 0; const q = [s];
  for (let i = 0; i < q.length; i++) for (const { to } of adj[q[i]]) if (d[to] < 0) { d[to] = d[q[i]] + 1; q.push(to); }
  return d;
}

/**
 * Data chain. Starts at the controller and walks panel to panel across shared connectors. Prefers the neighbour with the
 * fewest unvisited neighbours (Warnsdorff) so long snakes form; when stuck it starts a new branch from the nearest
 * already-chained panel that still has an unvisited neighbour. Result: ordered chains, each hanging off a panel.
 */
export function routeChain(adj, start) {
  const n = adj.length, seen = new Array(n).fill(false), parent = new Array(n).fill(-1), via = new Array(n).fill(null);
  const order = [], chains = [];
  seen[start] = true; order.push(start);
  const free = v => adj[v].filter(e => !seen[e.to]).length;
  let chain = [start], head = start;
  chains.push({ from: null, panels: chain });
  for (;;) {
    const next = adj[head].filter(e => !seen[e.to]).sort((x, y) => free(x.to) - free(y.to) || x.to - y.to)[0];
    if (next) { seen[next.to] = true; parent[next.to] = head; via[next.to] = next.key; chain.push(next.to); order.push(next.to); head = next.to; continue; }
    // branch: the already-chained panel nearest the controller with an unvisited neighbour
    let br = -1;
    for (const v of order) if (free(v) > 0) { br = v; break; }
    if (br < 0) break;
    const e = adj[br].filter(x => !seen[x.to]).sort((x, y) => free(x.to) - free(y.to) || x.to - y.to)[0];
    seen[e.to] = true; parent[e.to] = br; via[e.to] = e.key; order.push(e.to);
    chain = [e.to]; head = e.to; chains.push({ from: br, panels: chain });
  }
  const unreached = [];
  for (let i = 0; i < n; i++) if (!seen[i]) unreached.push(i);
  return { chains, parent, via, order, unreached };
}

/**
 * Solve an assembly. Returns:
 *  lattice   - nodes (welded vertices that carry struts) and struts (one per panel edge; shared or open), with fold angle
 *  connectors- one mated pair per shared edge (position, along-edge offset, both panels), open sockets on boundary edges
 *  controller- panel index chosen as the hub
 *  data      - chains, per-panel depth/parent, longest chain
 *  power     - injection points so no chain segment exceeds the supply budget
 *  issues    - everything that would stop it printing or snapping together
 */
export function solve(asm, options = {}) {
  const std = withStandard(options.standard), issues = [], add_ = (level, code, msg, extra) => issues.push({ level, code, msg, ...extra });
  const geoms = asm.panels.map(p => panelGeometry(asm, p));
  const g = buildGraph(asm);
  const idOf = i => asm.panels[i].id;

  // ---- per-panel checks -------------------------------------------------------------------------------------------
  asm.panels.forEach((p, i) => {
    if (p.verts.length > std.maxSides) add_('error', 'too-many-sides', `${p.id} has ${p.verts.length} sides, the standard allows ${std.maxSides}`, { panel: p.id });
    if (p.verts.length < 3) add_('error', 'degenerate', `${p.id} has fewer than 3 vertices`, { panel: p.id });
    for (const e of geoms[i].edges) {
      if (e.length < std.edgeMinMm - 1e-6) add_('warn', 'edge-short', `${p.id} has a ${e.length.toFixed(1)} mm edge, below the ${std.edgeMinMm} mm connector minimum`, { panel: p.id });
      if (e.length > std.edgeMaxMm + 1e-6) add_('warn', 'edge-long', `${p.id} has a ${e.length.toFixed(1)} mm edge, above the ${std.edgeMaxMm} mm limit: split it into segments`, { panel: p.id });
    }
    if (p.kind === 'domed' && !(p.domeHeightMm > 0)) add_('warn', 'dome-height', `${p.id} is domed but has no dome height`, { panel: p.id });
  });

  // ---- lattice ----------------------------------------------------------------------------------------------------
  const struts = [], nodeUse = new Map();
  const connectors = [];
  for (const s of g.shared) {
    const a = asm.vertices[s.a.a], b = asm.vertices[s.a.b], length = dist(a, b);
    const fold = foldAcross(asm, geoms, s);
    const strut = { id: `S${struts.length}`, key: s.key, a: s.a.a, b: s.a.b, length, foldDeg: fold, panels: [idOf(s.a.panel), idOf(s.b.panel)], open: false };
    struts.push(strut);
    if (fold > std.maxFoldDeg) add_('error', 'fold-too-sharp', `${strut.panels.join(' / ')} fold ${fold.toFixed(0)}°, the snap joint tolerates ${std.maxFoldDeg}°`, { strut: strut.id });
    const n = Math.max(std.connectorsPerEdge, Math.ceil(length / std.connectorPitchMm));
    for (let c = 0; c < n; c++) {
      const t = (c + 0.5) / n;
      connectors.push({ id: `C${connectors.length}`, strut: strut.id, t, position: lerp(a, b, t), between: strut.panels, open: false });
    }
  }
  for (const o of g.open) {
    const a = asm.vertices[o.use.a], b = asm.vertices[o.use.b], length = dist(a, b);
    const strut = { id: `S${struts.length}`, key: o.key, a: o.use.a, b: o.use.b, length, foldDeg: null, panels: [idOf(o.use.panel)], open: true };
    struts.push(strut);
    connectors.push({ id: `C${connectors.length}`, strut: strut.id, t: 0.5, position: lerp(a, b, 0.5), between: strut.panels, open: true });
  }
  // T-junctions: a vertex of one open edge lying along the interior of another means two panels meet along edges of different
  // length, so the straight-edge connectors cannot mate. The shorter run must be merged or the long edge split.
  const openVerts = new Set(g.open.flatMap(o => [o.use.a, o.use.b]));
  for (const o of g.open) {
    const A = asm.vertices[o.use.a], B = asm.vertices[o.use.b], ab = sub(B, A), l2 = dot(ab, ab);
    for (const v of openVerts) {
      if (v === o.use.a || v === o.use.b) continue;
      const P = asm.vertices[v], t = dot(sub(P, A), ab) / l2;
      if (t > 1e-3 && t < 1 - 1e-3 && len(sub(P, add(A, mul(ab, t)))) < std.edgeToleranceMm / 4) {
        add_('error', 't-junction', `${idOf(o.use.panel)} has an edge that other panels meet part-way along: edges must match in length to mate`, { panel: idOf(o.use.panel) }); break;
      }
    }
  }
  for (const nm of g.nonManifold) add_('error', 'non-manifold', `edge shared by ${nm.uses.length} panels`, { key: nm.key });
  for (const st of struts) for (const v of [st.a, st.b]) { if (!nodeUse.has(v)) nodeUse.set(v, []); nodeUse.get(v).push(st.id); }
  const nodes = [...nodeUse].map(([v, ids]) => ({ vertex: v, position: asm.vertices[v], valence: ids.length, struts: ids })).sort((x, y) => x.vertex - y.vertex);

  // ---- data chain + power -----------------------------------------------------------------------------------------
  const nPanels = asm.panels.length;
  let controller = -1, data = { chains: [], parent: [], depth: [], longest: 0, unreached: [] }, power = { injections: [], totalMA: 0 };
  if (nPanels) {
    controller = options.controller != null ? options.controller : graphCentre(g.adj);
    const r = routeChain(g.adj, controller);
    const depth = new Array(nPanels).fill(-1); depth[controller] = 0;
    for (const v of r.order) if (r.parent[v] >= 0) depth[v] = depth[r.parent[v]] + 1;
    const longest = Math.max(0, ...r.chains.map(c => c.panels.length));
    data = {
      chains: r.chains.map((c, i) => ({ id: `D${i}`, from: c.from == null ? 'controller' : idOf(c.from), panels: c.panels.map(idOf) })),
      parent: r.parent.map(p => (p < 0 ? null : idOf(p))), depth, longest, unreached: r.unreached.map(idOf),
      links: r.order.filter(v => r.parent[v] >= 0).map(v => ({ from: idOf(r.parent[v]), to: idOf(v), strut: struts.find(s => s.key === r.via[v]).id }))
    };
    if (r.unreached.length) add_('error', 'disconnected', `${r.unreached.length} panel(s) are not connected to the controller: ${r.unreached.map(idOf).join(', ')}`);
    if (longest > std.maxChainLength) add_('warn', 'chain-long', `longest data chain is ${longest} panels (limit ${std.maxChainLength}): add a re-driver or second controller`);
    // power: walk each chain and inject whenever the cumulative draw would pass the supply
    const mA = p => (std.ledsPerFacet[p.kind] ?? 1) * std.mAPerLed;
    const injections = [{ at: idOf(controller), why: 'controller' }];
    let total = 0;
    for (const c of r.chains) {
      let acc = c.from == null ? 0 : 0;
      for (const v of c.panels) {
        const draw = mA(asm.panels[v]); total += draw;
        if (acc + draw > std.supplyMA) { injections.push({ at: idOf(v), why: 'supply budget' }); acc = 0; }
        acc += draw;
      }
    }
    power = { injections, totalMA: total, supplyMA: std.supplyMA };
  }

  // ---- closed-ness, summary ---------------------------------------------------------------------------------------
  const closed = g.open.length === 0 && g.nonManifold.length === 0 && nPanels > 0;
  const kinds = {}; for (const p of asm.panels) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
  const summary = {
    panels: nPanels, kinds, struts: struts.length, sharedEdges: g.shared.length, openEdges: g.open.length, nodes: nodes.length,
    closed, connectors: connectors.filter(c => !c.open).length, openSockets: connectors.filter(c => c.open).length,
    controller: controller >= 0 ? idOf(controller) : null, longestChain: data.longest, chains: data.chains.length,
    totalMA: power.totalMA, injections: power.injections.length, errors: issues.filter(i => i.level === 'error').length, warnings: issues.filter(i => i.level === 'warn').length,
    printable: issues.every(i => i.level !== 'error') && nPanels > 0
  };
  return { std, lattice: { nodes, struts }, connectors, controller: controller >= 0 ? idOf(controller) : null, data, power, issues, summary };
}
