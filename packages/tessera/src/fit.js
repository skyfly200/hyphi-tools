// Fit mode: a target 3D shape in, Facets out. Triangles are clustered into panels:
//   flat   - near-coplanar triangles merge into one polygon (angle <= flatDeg)
//   domed  - gently curving regions merge while their normals stay within domeDeg of the seed; the boundary is a straight-edged polygon
//            (so it mates with flat Facets) and the bulge becomes a dome height
//   segment- a flat polygon whose edges exceed the standard's maximum is fanned into triangular segments
// Boundary vertices are kept (never merged away) so neighbouring panels always share exact edges.
import { sub, cross, dot, norm, len, newell, centroid, dist, mul, add } from './vec.js';
import { bounds, orientOutward } from './mesh.js';
import { withStandard } from './standard.js';

function triNormal(m, t) { const [a, b, c] = t.map(i => m.positions[i]); return norm(cross(sub(b, a), sub(c, a))); }

function boundaryLoop(m, tris) {
  const next = new Map(), dup = new Set();
  const used = new Set(); for (const ti of tris) { const t = m.triangles[ti]; for (let k = 0; k < 3; k++) used.add(`${t[k]}>${t[(k + 1) % 3]}`); }
  for (const ti of tris) {
    const t = m.triangles[ti];
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      if (used.has(`${b}>${a}`)) continue;
      if (next.has(a)) dup.add(a); // pinch point: more than one outgoing boundary edge
      next.set(a, b);
    }
  }
  if (!next.size || dup.size) return null;
  const start = next.keys().next().value, loop = [start];
  for (let v = next.get(start); v !== start; v = next.get(v)) { if (v === undefined || loop.length > next.size) return null; loop.push(v); }
  return loop.length === next.size ? loop : null; // single simple loop only
}

export function fitMesh(meshIn, options = {}) {
  const std = withStandard(options.standard);
  const flatDeg = options.flatDeg ?? 4, domeDeg = options.domeDeg ?? 0, minDomeHeight = options.minDomeHeightMm ?? 0.5;
  let mesh = orientOutward(meshIn);
  if (options.sizeMm) { // scale the longest dimension to sizeMm
    const b = bounds(mesh.positions), s = options.sizeMm / Math.max(...b.size), c = b.min.map((v, i) => (v + b.max[i]) / 2);
    mesh = { ...mesh, positions: mesh.positions.map(p => p.map((v, i) => (v - c[i]) * s)) };
  }
  const nT = mesh.triangles.length, normals = mesh.triangles.map(t => triNormal(mesh, t));
  const edgeTris = new Map();
  mesh.triangles.forEach((t, i) => [0, 1, 2].forEach(k => { const a = t[k], b = t[(k + 1) % 3], kk = a < b ? `${a}|${b}` : `${b}|${a}`; if (!edgeTris.has(kk)) edgeTris.set(kk, []); edgeTris.get(kk).push(i); }));
  const neighbours = i => { const t = mesh.triangles[i], out = []; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; for (const j of edgeTris.get(a < b ? `${a}|${b}` : `${b}|${a}`)) if (j !== i) out.push(j); } return out; };
  const cosFlat = Math.cos((flatDeg * Math.PI) / 180), cosDome = Math.cos((domeDeg * Math.PI) / 180);
  const cluster = new Array(nT).fill(-1), clusters = [], notes = [];
  const edgeLen = (a, b) => dist(mesh.positions[a], mesh.positions[b]);

  // greedy region growing, largest triangles first so seeds are stable
  const area = i => { const [a, b, c] = mesh.triangles[i].map(x => mesh.positions[x]); return len(cross(sub(b, a), sub(c, a))) / 2; };
  const seeds = [...Array(nT).keys()].sort((a, b) => area(b) - area(a) || a - b);
  for (const s of seeds) {
    if (cluster[s] >= 0) continue;
    const id = clusters.length, members = [s]; cluster[s] = id;
    const grow = (cosLimit, relaxed) => {
      for (let q = 0; q < members.length; q++) for (const j of neighbours(members[q])) {
        if (cluster[j] >= 0 || dot(normals[s], normals[j]) < cosLimit) continue;
        if (relaxed) { // keep domes tight: also bound the cluster's size and require the outline to stay a single loop
          if (members.length >= (options.maxDomeTriangles ?? 64)) continue;
          members.push(j); cluster[j] = id;
          if (!boundaryLoop(mesh, members)) { members.pop(); cluster[j] = -1; }
        } else { members.push(j); cluster[j] = id; }
      }
    };
    grow(cosFlat, false);
    if (domeDeg > flatDeg) grow(cosDome, true);
    clusters.push(members);
  }

  const vertexLoops = [], domeHeights = [];
  const panels = [];
  clusters.forEach((members, ci) => {
    const loop = members.length === 1 ? mesh.triangles[members[0]].slice() : boundaryLoop(mesh, members);
    if (!loop) { // non-simple outline: fall back to the individual triangles as flat panels
      for (const ti of members) panels.push({ kind: 'flat', ring: mesh.triangles[ti].slice(), src: [ti] });
      notes.push(`cluster ${ci}: outline not a single loop, fell back to ${members.length} triangle panel(s)`);
      return;
    }
    const pts = loop.map(i => mesh.positions[i]), { normal } = newell(pts);
    const c = centroid(pts);
    const dev = options.domeHeight ? options.domeHeight(pts, normal) : Math.max(...members.flatMap(ti => mesh.triangles[ti]).map(i => Math.abs(dot(sub(mesh.positions[i], c), normal))));
    panels.push({ kind: dev >= minDomeHeight ? 'domed' : 'flat', ring: loop, domeHeightMm: dev >= minDomeHeight ? dev : undefined, src: members });
  });

  // fan oversized flat panels into segments
  const out = [];
  const positions = mesh.positions.map(p => p.slice());
  for (const p of panels) {
    const tooLong = p.kind === 'flat' && p.ring.length > 3 && Math.max(...p.ring.map((v, k) => edgeLen(v, p.ring[(k + 1) % p.ring.length]))) > std.edgeMaxMm && options.segment !== false;
    if (!tooLong) { out.push({ kind: p.kind, verts: p.ring, domeHeightMm: p.domeHeightMm }); continue; }
    const c = centroid(p.ring.map(i => positions[i])), ci = positions.length; positions.push(c);
    p.ring.forEach((v, k) => out.push({ kind: 'segment', verts: [v, p.ring[(k + 1) % p.ring.length], ci] }));
  }
  out.forEach((p, i) => { p.id = `F${i + 1}`; });
  return { assembly: { vertices: positions, panels: out }, notes, stats: { triangles: nT, clusters: clusters.length, flat: out.filter(p => p.kind === 'flat').length, domed: out.filter(p => p.kind === 'domed').length, segment: out.filter(p => p.kind === 'segment').length } };
}
void mul; void add;
