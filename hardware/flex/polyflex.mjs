// polyflex — flex-PCB layouts for Hyphi polyhedral LED ornaments.
//
// Runs PolyForge's own geometry (src/polyforge/lib: unfold, panels,
// bridges, bend check, bridge lanes) headless, then adds what a
// stem-fed flex needs and PolyForge doesn't draw yet:
//   - one LED + one 0402 bypass cap per panel
//   - back-side stiffeners on every panel, the anchor tab and the ZIF finger
//   - mounting holes on every panel corner and keyed holes on the anchor tab
//   - the stem tail: single wrap section, doubled run (strand B is a flap
//     hinged to strand A, folded on top of it), anchor tab, ZIF finger
//
// Usage: node hardware/flex/polyflex.mjs [config.json] [outDir]
// Writes <outDir>/<solid>/ with a layered DXF, per-layer SVGs, a preview
// SVG and placement.json (LED/cap/hole positions, chain order, stem
// interface) that the Build123d stem script reads.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '../../src/polyforge/lib');
const { POLYHEDRA } = await import(path.join(LIB, 'polyhedra.js'));
const { unfold } = await import(path.join(LIB, 'unfold.js'));
const { LEDS } = await import(path.join(LIB, 'leds.js'));
const L = await import(path.join(LIB, 'layout.js'));

const cfgPath = process.argv[2] || path.join(HERE, 'config.json');
const outRoot = process.argv[3] || path.join(HERE, 'out');
const CFG = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

// ---------- small 2D helpers (mm, y up) ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]);
const nrm = (a) => mul(a, 1 / (len(a) || 1));
const perp = (a) => [-a[1], a[0]];
const r3 = (v) => Math.round(v * 1000) / 1000;
const P = (p) => [r3(p[0]), r3(p[1])];
const rect = (o, u, v, a0, a1, b0, b1) => [
  add(add(o, mul(u, a0)), mul(v, b0)), add(add(o, mul(u, a1)), mul(v, b0)),
  add(add(o, mul(u, a1)), mul(v, b1)), add(add(o, mul(u, a0)), mul(v, b1)),
];
const circlePts = (c, r, n = 32) => Array.from({ length: n }, (_, i) =>
  [c[0] + r * Math.cos(2 * Math.PI * i / n), c[1] + r * Math.sin(2 * Math.PI * i / n)]);
const ring = (pts) => { const r = pts.map(P); r.push(r[0]); return r; };
function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polysOverlap(A, B) {
  try { return polygonClipping.intersection([ring(A)], [ring(B)]).length > 0; } catch { return true; }
}
// Perpendicular inset of a convex polygon (exact, unlike PolyForge's approximate vertex pull).
function insetConvex(poly, d) {
  const n = poly.length, lines = [];
  // orientation
  let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const t = nrm(sub(b, a)); const inN = mul(perp(t), s);
    lines.push([add(a, mul(inN, d)), t]);
  }
  return lines.map((l, i) => {
    const [p1, d1] = lines[(i + n - 1) % n], [p2, d2] = l;
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
    return add(p1, mul(d1, t));
  });
}

// ---------- DXF / SVG writers ----------
function dxf(layers) {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  for (const [layer, ents] of Object.entries(layers)) for (const e of ents) {
    if (e.circle) {
      o.push('0', 'CIRCLE', '8', layer, '10', e.circle[0].toFixed(4), '20', e.circle[1].toFixed(4), '30', '0', '40', e.r.toFixed(4));
    } else {
      o.push('0', 'LWPOLYLINE', '8', layer, '90', String(e.pts.length), '70', e.closed ? '1' : '0');
      for (const p of e.pts) o.push('10', p[0].toFixed(4), '20', p[1].toFixed(4));
    }
  }
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\n') + '\n';
}
const STYLE = {
  OUTLINE: 'fill:none;stroke:#111;stroke-width:0.12', STIFFENER: 'fill:#f2c14e55;stroke:#c99a1c;stroke-width:0.08',
  NPTH: 'fill:#fff;stroke:#1565c0;stroke-width:0.1', FOLD: 'fill:none;stroke:#ff9800;stroke-width:0.08;stroke-dasharray:0.6 0.4',
  LED: 'fill:#7b1fa2;stroke:none', CAP: 'fill:#2e7d32;stroke:none', LANES: 'fill:none;stroke:#e53935;stroke-width:0.08',
  ZIF: 'fill:#d4a017;stroke:none', NOTES: 'fill:none;stroke:#888;stroke-width:0.06;stroke-dasharray:0.3 0.3',
};
function svg(layers, bbox, only) {
  const [x0, y0, x1, y1] = bbox, pad = 3;
  const vb = `${(x0 - pad).toFixed(2)} ${(-y1 - pad).toFixed(2)} ${(x1 - x0 + 2 * pad).toFixed(2)} ${(y1 - y0 + 2 * pad).toFixed(2)}`;
  const body = Object.entries(layers).filter(([k]) => !only || only.includes(k)).map(([k, ents]) =>
    `<g id="${k}" style="${STYLE[k] || 'fill:none;stroke:#000;stroke-width:0.1'}">` + ents.map(e => e.circle
      ? `<circle cx="${e.circle[0].toFixed(3)}" cy="${(-e.circle[1]).toFixed(3)}" r="${e.r.toFixed(3)}"/>`
      : `<${e.closed ? 'polygon' : 'polyline'} points="${e.pts.map(p => `${p[0].toFixed(3)},${(-p[1]).toFixed(3)}`).join(' ')}"/>`).join('') + '</g>').join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${(x1 - x0 + 2 * pad).toFixed(2)}mm" height="${(y1 - y0 + 2 * pad).toFixed(2)}mm">\n${body}\n</svg>\n`;
}

// ---------- one solid ----------
function build(solidId, sc, G) {
  const poly = POLYHEDRA[solidId];
  const E = sc.edgeMm;
  const built = poly.build();
  const led = LEDS[G.led.id];
  const dr = G.designRules;
  const theta = Math.PI - poly.dihedralDeg * Math.PI / 180;

  // 1. pick the panel inset: smallest that passes the bend check for every bridge.
  const panelFor = (inset) => ({ shape: 'face', cornerRadiusMm: G.panel.cornerRadiusMm, insetMm: inset, scale: 1, rotationDeg: 0,
    bridge: { enabled: true, style: 'straight', curved: true, filletMm: G.bridge.filletMm, overlapMm: G.bridge.overlapMm, curveAmplitudeMm: 0 } });

  // 2. choose root face + tail face/edge so the straight tail clears every panel.
  const tailLen = G.tail.wrapExtraMm + G.tail.stemRunMm + G.tail.slackMm + G.anchor.lengthMm + G.zif.fingerLengthMm + G.zif.taperMm;
  let best = null;
  for (let root = 0; root < built.faces.length && !best; root++) {
    const net = unfold(built, root);
    let inset = null, stats = null;
    for (let k = G.panel.insetMinMm; k <= G.panel.insetMaxMm + 1e-9; k += 0.25) {
      const st = L.bridgeFoldStats({ net, panel: panelFor(k), wireCount: led.wireCount, designRules: dr, edgeLengthMm: E, dihedralDeg: poly.dihedralDeg });
      if (st.allPass) { inset = k; stats = st; break; }
    }
    if (inset == null) continue;
    const panel = panelFor(inset);
    const deg = new Map(); net.foldEdges.forEach(e => { deg.set(e.faceA, (deg.get(e.faceA) || 0) + 1); deg.set(e.faceB, (deg.get(e.faceB) || 0) + 1); });
    const shapes = net.faces.map(f => L.panelOutline(f.polygon2D, panel, E).points.map(p => mul(p, E)));
    const used = new Set(net.foldEdges.map(e => `${Math.min(e.v1, e.v2)}-${Math.max(e.v1, e.v2)}`));
    const faces = [...net.faces.keys()].sort((a, b) => (deg.get(a) || 0) - (deg.get(b) || 0));
    for (const fi of faces) {
      const f = net.faces[fi], vi = f.vertIdx, n = vi.length;
      for (let k = 0; k < n && !best; k++) {
        const key = `${Math.min(vi[k], vi[(k + 1) % n])}-${Math.max(vi[k], vi[(k + 1) % n])}`;
        if (used.has(key)) continue;
        const a = mul(f.polygon2D[k], E), b = mul(f.polygon2D[(k + 1) % n], E);
        const c = mul(L.centroid2D(f.polygon2D), E);
        const m = mul(add(a, b), 0.5);
        const out = nrm(sub(m, c));
        const W = Math.max(G.tail.strandWidthMm * 2 + G.tail.webMm, G.anchor.widthMm) + 2;
        const corridor = rect(m, out, perp(out), 0.5, tailLen + 2, -W / 2, W / 2);
        const hit = shapes.some((s, j) => j !== fi && polysOverlap(corridor, s));
        if (!hit) best = { net, root, inset, stats, panel, tailFace: fi, edgeIdx: k, a, b, m, out, shapes };
      }
      if (best) break;
    }
  }
  if (!best) throw new Error(`${solidId}: no root/tail combination clears the net`);
  const { net, panel, tailFace, m, out, shapes, inset, stats } = best;
  const across = perp(out);

  const layers = { OUTLINE: [], STIFFENER: [], NPTH: [], FOLD: [], LED: [], CAP: [], LANES: [], ZIF: [], NOTES: [] };
  const outlinePolys = [];
  const placement = { solid: solidId, label: poly.label, edgeMm: E, dihedralDeg: r3(poly.dihedralDeg), foldAngleDeg: r3(theta * 180 / Math.PI),
    panelInsetMm: inset, bridgeWidthMm: r3(stats.bridgeWidthMm), worstBendRadiusMm: r3(stats.worst.bendRadiusMm), minBendRadiusMm: dr.minBendRadiusMm,
    tailFace, chain: [], calyx: null, leds: [], caps: [], holes: [], stiffeners: [] };

  // 3. panels: outline, stiffener, LED + cap, corner holes
  const chain = L.chainOrderFromConnector(net, tailFace);
  placement.chain = chain;
  net.faces.forEach((f, fi) => {
    const shape = shapes[fi];
    outlinePolys.push(shape);
    const c = mul(L.centroid2D(f.polygon2D), E);
    const v0 = shape[0];
    const toV = nrm(sub(v0, c));
    // LED at the centroid; cap beside it, long axis tangential, on the vertex-0 side.
    const ledRot = Math.atan2(toV[1], toV[0]) * 180 / Math.PI;
    const capC = add(c, mul(toV, G.cap.offsetMm));
    const lw = led.body.w / 2, lh = led.body.h / 2;
    layers.LED.push({ pts: rect(c, toV, perp(toV), -lw, lw, -lh, lh), closed: true });
    layers.CAP.push({ pts: rect(capC, perp(toV), toV, -G.cap.lengthMm / 2, G.cap.lengthMm / 2, -G.cap.widthMm / 2, G.cap.widthMm / 2), closed: true });
    const idx = chain.indexOf(fi);
    placement.leds.push({ ref: `LED${idx + 1}`, face: fi, chainIndex: idx, x: r3(c[0]), y: r3(c[1]), rotDeg: r3(ledRot), part: led.label });
    placement.caps.push({ ref: `C${idx + 1}`, face: fi, x: r3(capC[0]), y: r3(capC[1]), rotDeg: r3(ledRot + 90), value: G.cap.value, package: G.cap.package });
    // corner mounting holes: on the corner bisector, ringMm of copper-free annulus inside the panel edge
    shape.forEach((v) => {
      const dir = nrm(sub(c, v));
      const hc = add(v, mul(dir, G.mount.cornerInsetMm));
      layers.NPTH.push({ circle: hc, r: G.mount.holeDiaMm / 2 });
      placement.holes.push({ kind: 'panel', face: fi, x: r3(hc[0]), y: r3(hc[1]), diaMm: G.mount.holeDiaMm });
    });
    const st = insetConvex(shape, G.stiffener.panelInsetMm);
    layers.STIFFENER.push({ pts: st, closed: true });
    placement.stiffeners.push({ kind: 'panel', face: fi, material: G.stiffener.panelMaterial, thicknessMm: G.stiffener.panelThicknessMm });
  });

  // 4. bridges + fold lines + lanes (PolyForge)
  const widthMm = stats.bridgeWidthMm;
  for (const br of L.bridgesForNet(net, panel, widthMm, E)) outlinePolys.push(br.points.map(p => mul(p, E)));
  for (const e of net.foldEdges) layers.FOLD.push({ pts: [mul(e.a0, E), mul(e.a1, E)], closed: false });
  const plan = L.planRouting({ net, connectorFaceIdx: tailFace, led, ledsPerFace: 1, connector: null, panel, wireCount: led.wireCount, designRules: dr, edgeLengthMm: E, mode: 'bridges' });
  for (const t of plan.traces) layers.LANES.push({ pts: t.points.map(p => [p[0], -p[1]]), closed: false });

  // 5. stem tail, measured along `out` from the panel edge midpoint m (s = 0)
  const T = G.tail, A = G.anchor, Z = G.zif;
  const Ws = T.strandWidthMm, web = T.webMm;
  // calyx section: from the bottom panel edge, a 90°-minus-cone-angle bend over the calyx lip,
  // then down the calyx wall to the stem axis (see stem.py).
  const inr = L.panelInradius(net.faces[tailFace].polygon2D, panel, E) * E;
  const C = G.calyx;
  const coneDeg = Math.atan2(inr - C.slotOffsetMm, C.heightMm) * 180 / Math.PI;
  const wrapLen = r3(Math.hypot(inr - C.slotOffsetMm, C.heightMm) + T.wrapRadiusMm * (Math.PI / 2) + T.wrapExtraMm);
  const sPanel = -G.bridge.overlapMm;               // bonded overlap into the panel
  const sDoubleStart = wrapLen;                       // strand B starts after the wrap under the bottom panel
  const sDoubleEnd = wrapLen + T.stemRunMm + T.slackMm;
  const sAnchor0 = sDoubleEnd, sAnchor1 = sAnchor0 + A.lengthMm;
  const sTaper1 = sAnchor1 + Z.taperMm, sFinger1 = sTaper1 + Z.fingerLengthMm;
  const fingerW = Z.fingerWidthMm ?? (Z.pins + 1) * Z.pitchMm;
  // strand A sits on the -across side; web and strand B on the +across side.
  const aC = -(web + Ws) / 2;               // strand A centre offset
  const bC = (web + Ws) / 2;                // strand B centre offset
  const pt = (s, w) => add(add(m, mul(out, s)), mul(across, w));
  outlinePolys.push([pt(sPanel, aC - Ws / 2), pt(sAnchor0 + 0.01, aC - Ws / 2), pt(sAnchor0 + 0.01, aC + Ws / 2), pt(sPanel, aC + Ws / 2)]);
  // web + strand B: hinged to A along the whole doubled run, free at both ends
  outlinePolys.push([pt(sDoubleStart, aC + Ws / 2 - 0.01), pt(sDoubleEnd - T.endGapMm, aC + Ws / 2 - 0.01), pt(sDoubleEnd - T.endGapMm, bC + Ws / 2), pt(sDoubleStart, bC + Ws / 2)]);
  // anchor tab (stiffened, keyed holes) and ZIF finger
  const anchorCW = 0;
  outlinePolys.push([pt(sAnchor0, -A.widthMm / 2), pt(sAnchor1, -A.widthMm / 2), pt(sAnchor1, A.widthMm / 2), pt(sAnchor0, A.widthMm / 2)]);
  outlinePolys.push([pt(sAnchor1 - 0.01, -A.widthMm / 2), pt(sTaper1, -fingerW / 2), pt(sFinger1, -fingerW / 2), pt(sFinger1, fingerW / 2), pt(sTaper1, fingerW / 2), pt(sAnchor1 - 0.01, A.widthMm / 2)]);
  // relief holes at both ends of the fold line, and the fold line itself (centre of the web)
  const foldW = aC + Ws / 2 + web / 2;
  for (const s of [sDoubleStart, sDoubleEnd - T.endGapMm]) layers.NPTH.push({ circle: pt(s, foldW), r: T.reliefHoleDiaMm / 2 });
  layers.FOLD.push({ pts: [pt(sDoubleStart, foldW), pt(sDoubleEnd - T.endGapMm, foldW)], closed: false });
  layers.FOLD.push({ pts: [pt(0, aC - Ws), pt(0, aC + Ws)], closed: false }); // wrap starts at the panel edge
  // keyed anchor holes: two different diameters, off-centre, so the tab only seats one way
  const kh = [[A.lengthMm * 0.5, -A.widthMm / 2 + A.holeEdgeMm, A.keyHoleDiaMm[0]], [A.lengthMm * 0.5, A.widthMm / 2 - A.holeEdgeMm, A.keyHoleDiaMm[1]]];
  kh.forEach(([s, w, d], i) => { const c = pt(sAnchor0 + s, w); layers.NPTH.push({ circle: c, r: d / 2 }); placement.holes.push({ kind: i ? 'anchor-key-large' : 'anchor-key-small', x: r3(c[0]), y: r3(c[1]), diaMm: d }); });
  // stiffeners: anchor (FR4) and finger (PI to ZIF thickness)
  layers.STIFFENER.push({ pts: [pt(sAnchor0 + 0.3, -A.widthMm / 2 + 0.3), pt(sAnchor1, -A.widthMm / 2 + 0.3), pt(sAnchor1, A.widthMm / 2 - 0.3), pt(sAnchor0 + 0.3, A.widthMm / 2 - 0.3)], closed: true });
  layers.STIFFENER.push({ pts: [pt(sAnchor1, -A.widthMm / 2 + 0.3), pt(sTaper1, -fingerW / 2 + 0.05), pt(sFinger1, -fingerW / 2 + 0.05), pt(sFinger1, fingerW / 2 - 0.05), pt(sTaper1, fingerW / 2 - 0.05), pt(sAnchor1, A.widthMm / 2 - 0.3)], closed: true });
  placement.stiffeners.push({ kind: 'anchor', material: A.stiffenerMaterial, thicknessMm: A.stiffenerThicknessMm });
  placement.stiffeners.push({ kind: 'zif-finger', material: Z.stiffenerMaterial, totalThicknessMm: Z.totalThicknessMm });
  // ZIF contacts
  for (let i = 0; i < Z.pins; i++) {
    const w = (i - (Z.pins - 1) / 2) * Z.pitchMm;
    layers.ZIF.push({ pts: [pt(sFinger1 - Z.contactLengthMm, w - Z.contactWidthMm / 2), pt(sFinger1, w - Z.contactWidthMm / 2), pt(sFinger1, w + Z.contactWidthMm / 2), pt(sFinger1 - Z.contactLengthMm, w + Z.contactWidthMm / 2)], closed: true });
  }
  // guide notes: section markers
  for (const [s, label] of [[0, 'panel edge / wrap start'], [sDoubleStart, 'doubled run start'], [sDoubleEnd, 'anchor'], [sAnchor1, 'finger taper']]) {
    layers.NOTES.push({ pts: [pt(s, -A.widthMm / 2 - 1.5), pt(s, A.widthMm / 2 + 1.5)], closed: false });
  }

  // 6. merge the outline
  const merged = polygonClipping.union(...outlinePolys.map(p => [ring(p)]));
  for (const pg of merged) for (const rg of pg) layers.OUTLINE.push({ pts: rg.slice(0, -1), closed: true });

  placement.tail = {
    edgeMidpoint: P(m), direction: P(out), strandWidthMm: Ws, webMm: web, wrapRadiusMm: T.wrapRadiusMm,
    sections: { wrap: [0, r3(wrapLen)], doubled: [r3(sDoubleStart), r3(sDoubleEnd - T.endGapMm)], anchor: [r3(sAnchor0), r3(sAnchor1)], finger: [r3(sTaper1), r3(sFinger1)] },
    totalLengthMm: r3(sFinger1), foldedStack: { widthMm: r3(Ws + T.foldInnerRadiusMm + G.designRules.flexThicknessMm), heightMm: r3(2 * T.foldInnerRadiusMm + 2 * G.designRules.flexThicknessMm), foldInnerRadiusMm: T.foldInnerRadiusMm },
  };
  placement.calyx = { heightMm: G.calyx.heightMm, panelInradiusMm: r3(inr), wallAngleFromAxisDeg: r3(coneDeg), lipBendDeg: r3(90 - coneDeg), lipRadiusMm: T.wrapRadiusMm };
  placement.anchor = { widthMm: A.widthMm, lengthMm: A.lengthMm, keyHoleDiaMm: A.keyHoleDiaMm, holeEdgeMm: A.holeEdgeMm };
  placement.zif = { ...Z, fingerWidthMm: r3(fingerW) };
  const bf = net.faces[tailFace].polygon2D.map(p => mul(p, E));
  const bc = mul(L.centroid2D(net.faces[tailFace].polygon2D), E);
  // bottom panel in its own frame: origin at centroid, +x toward the tail exit
  const ex = out, ey = perp(out);
  const loc = (p) => { const d = sub(p, bc); return P([d[0] * ex[0] + d[1] * ex[1], d[0] * ey[0] + d[1] * ey[1]]); };
  placement.bottomPanel = {
    face: bf.map(loc), panel: shapes[tailFace].map(loc),
    holes: placement.holes.filter(h => h.face === tailFace).map(h => loc([h.x, h.y])),
    tailExitX: loc(m)[0], led: loc(bc), cap: loc([placement.caps.find(c => c.face === tailFace).x, placement.caps.find(c => c.face === tailFace).y]),
  };
  const all = layers.OUTLINE.flatMap(e => e.pts);
  const bbox = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))];
  placement.flatSizeMm = [r3(bbox[2] - bbox[0]), r3(bbox[3] - bbox[1])];
  return { layers, bbox, placement };
}

fs.mkdirSync(outRoot, { recursive: true });
const summary = [];
for (const [id, sc] of Object.entries(CFG.solids)) {
  const { layers, bbox, placement } = build(id, sc, CFG);
  const dir = path.join(outRoot, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}-flex.dxf`), dxf(layers));
  fs.writeFileSync(path.join(dir, `${id}-preview.svg`), svg(layers, bbox));
  for (const k of Object.keys(layers)) if (layers[k].length) fs.writeFileSync(path.join(dir, `layer-${k.toLowerCase()}.svg`), svg(layers, bbox, [k]));
  fs.writeFileSync(path.join(dir, 'placement.json'), JSON.stringify(placement, null, 2));
  summary.push({ solid: id, faces: placement.leds.length, edgeMm: sc.edgeMm, insetMm: placement.panelInsetMm, worstBendR: placement.worstBendRadiusMm, flat: placement.flatSizeMm, tail: placement.tail.totalLengthMm });
}
console.table(summary);
fs.writeFileSync(path.join(outRoot, 'summary.json'), JSON.stringify(summary, null, 2));
