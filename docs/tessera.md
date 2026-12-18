# Tessera builder

Tessera is Hyphi's snap-in light system. The **Lattice** is the frame, **Facets** are the panels (flat, domed, or segments of a larger face), all on **one shared connector**, with one controller in the middle. VOX is the cube build. The Orb is a frequency-1 geodesic Lattice (20 Facets; raise `freq` for more) with domed Facets whose straight edges and flange match the flat Facets.

The builder lives at `/tessera` and is its own tool. The solver is a separate package, `@hyphi/tessera`, with no DOM or three.js, so it can be lifted into Bramble as the design solver core.

## Three modes, one solver

| Mode | In | Out |
| --- | --- | --- |
| Fit | OBJ / STL mesh (or a preset) | Flat, domed and segment Facets filling the shape |
| Generate | JSON rule set + seed | An assembly grown from a seed panel |
| Manual | Snap clicks (`place`, `snap`, `remove`) | The same assembly type |

All three produce an **Assembly** (`{ vertices, panels }`, panels index into a welded vertex table, wound outward). `solve(assembly, { standard })` then returns:

- **lattice**: nodes (shared vertices) and struts (one per panel edge, with fold angle; open edges flagged)
- **connectors**: one mated pair per shared edge (more on long edges, by pitch), open sockets on boundary edges
- **controller**: the panel with least graph eccentricity (shortest worst-case chain)
- **data**: chains from the controller across shared connectors (Warnsdorff walk, branching when stuck), links, depth
- **power**: injection points so no run exceeds the supply budget, total current
- **issues**: too many sides, edges outside the connector range, folds beyond the snap joint, T-junctions (edges that do not match in length), non-manifold edges, disconnected panels, long chains

## Fit mode

Triangles are clustered by region growing: near-coplanar triangles (`flatDeg`) merge into one flat Facet; with `domeDeg` set, gently curving regions merge into **domed** Facets whose outline is a straight-edged polygon (so it mates with flat Facets) and whose bulge becomes `domeHeightMm`; a flat polygon with an edge over the standard's maximum is fanned into triangular **segments**. Boundary vertices are never merged away, so neighbours always share exact edges. Pass `domeHeight(pts)` to override the dome height from a known surface (the Orb preset uses the sphere sagitta).

## Generate mode

A rule set grows panels from a seed polygon:

```json
{ "edgeMm": 40, "seed": 1, "maxPanels": 80, "maxDepth": 6, "start": { "sides": 5 },
  "rules": [ { "when": { "depth": [0, 3], "sides": 5 },
               "add": [ { "edge": "all", "sides": 5, "fold": 63.4349, "kind": "flat" } ] } ] }
```

`edge` is `all`, `opposite`, `random` or an index; `fold` is the exterior fold in degrees (0 coplanar, 90 cube corner); `p` makes a snap probabilistic. Snaps landing on an existing panel are shared rather than duplicated, which is how the rule sets close into the regular solids (`RULES` has the cube, octahedron, dodecahedron, icosahedron).

## The shared connector standard

`TESSERA_STANDARD` in `src/standard.js` holds edge range, flange, connector pitch, fold limit, LED count per Facet, current budget. **The numbers are placeholders**, not Tessera's real dimensions: replace them and every check follows. Any value can be overridden per call with `solve(asm, { standard: {...} })`.

## Not in this slice

- Regular polygons only in generate/manual (fit takes any polygon)
- Fit does not yet re-tile to hit a target panel size or standardise edge lengths; it reports what does not mate
- No physical Lattice geometry (strut and node hub solids), no PCB/connector export, no print layout; the Lattice is topology plus angles and lengths
- Routing is one data chain per branch from one controller; no multi-controller or re-driver placement
- No Bramble integration yet; the solver contract is `solve(assembly, options) -> solution`
