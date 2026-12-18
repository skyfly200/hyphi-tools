// Minimal mesh readers: OBJ and STL (ASCII + binary). Output { positions: [[x,y,z]...], triangles: [[i,j,k]...] }, welded.
import { sub, cross, mul, len } from './vec.js';

function weldMesh(soup, tol = 1e-5) {
  const positions = [], map = new Map(), triangles = [];
  const id = p => { const k = p.map(v => Math.round(v / tol)).join(','); let i = map.get(k); if (i === undefined) { i = positions.length; positions.push(p); map.set(k, i); } return i; };
  for (const t of soup) { const tri = t.map(id); if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2]) triangles.push(tri); }
  return { positions, triangles };
}

export function parseOBJ(text) {
  const v = [], soup = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'v') v.push([+t[1], +t[2], +t[3]]);
    else if (t[0] === 'f') {
      const idx = t.slice(1).map(s => { const n = parseInt(s, 10); return n < 0 ? v.length + n : n - 1; });
      for (let i = 1; i + 1 < idx.length; i++) soup.push([v[idx[0]], v[idx[i]], v[idx[i + 1]]]);
    }
  }
  return weldMesh(soup);
}

export function parseSTL(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const soup = [];
  const nTri = bytes.byteLength >= 84 ? dv.getUint32(80, true) : -1;
  if (nTri >= 0 && 84 + nTri * 50 === bytes.byteLength) {
    for (let i = 0; i < nTri; i++) {
      const o = 84 + i * 50 + 12;
      soup.push([0, 1, 2].map(k => [0, 1, 2].map(c => dv.getFloat32(o + k * 12 + c * 4, true))));
    }
  } else {
    const text = new TextDecoder().decode(bytes), re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; let m, cur = [];
    while ((m = re.exec(text))) { cur.push([+m[1], +m[2], +m[3]]); if (cur.length === 3) { soup.push(cur); cur = []; } }
  }
  return weldMesh(soup);
}

/** Convert an @hyphi/polyhedra-style solid ({ vertices, faces }) into a triangle mesh. */
export function meshFromSolid(solid) {
  const triangles = [];
  for (const f of solid.faces) for (let i = 1; i + 1 < f.length; i++) triangles.push([f[0], f[i], f[i + 1]]);
  return { positions: solid.vertices.map(v => [...v]), triangles };
}

export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of positions) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], p[c]); max[c] = Math.max(max[c], p[c]); }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Make triangle winding consistent and outward (positive signed volume). Returns a new mesh. */
export function orientOutward(mesh) {
  const tris = mesh.triangles.map(t => t.slice()), key = (a, b) => `${a}>${b}`;
  const seen = new Array(tris.length).fill(false);
  const edgeMap = new Map();
  tris.forEach((t, i) => [0, 1, 2].forEach(k => { const a = t[k], b = t[(k + 1) % 3], kk = a < b ? `${a}|${b}` : `${b}|${a}`; if (!edgeMap.has(kk)) edgeMap.set(kk, []); edgeMap.get(kk).push(i); }));
  for (let s = 0; s < tris.length; s++) {
    if (seen[s]) continue;
    seen[s] = true; const stack = [s], comp = [s];
    while (stack.length) {
      const i = stack.pop(), t = tris[i], dirs = new Set([0, 1, 2].map(k => key(t[k], t[(k + 1) % 3])));
      for (let k = 0; k < 3; k++) {
        const a = t[k], b = t[(k + 1) % 3], kk = a < b ? `${a}|${b}` : `${b}|${a}`;
        for (const j of edgeMap.get(kk)) {
          if (seen[j]) continue;
          const u = tris[j], same = [0, 1, 2].some(m => u[m] === a && u[(m + 1) % 3] === b);
          if (same) [u[1], u[2]] = [u[2], u[1]];
          seen[j] = true; stack.push(j); comp.push(j);
        }
      }
      void dirs;
    }
    let vol = 0; for (const i of comp) { const [a, b, c] = tris[i].map(x => mesh.positions[x]); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
    if (vol < 0) for (const i of comp) [tris[i][1], tris[i][2]] = [tris[i][2], tris[i][1]];
  }
  return { positions: mesh.positions, triangles: tris };
}
void sub; void cross; void mul; void len;
