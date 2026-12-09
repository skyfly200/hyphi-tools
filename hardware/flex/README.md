# polyflex: flex PCBs for polyhedral LED ornaments

Flex-PCB layouts and stem hardware for Hyphi ornaments built on the five
Platonic solids (tetrahedron, cube, octahedron, dodecahedron, icosahedron).
First target: Smart Sprout V2 (dodecahedron, 12 LEDs on the flex; LED1/LED2
stay on the main board).

The flat layout uses **PolyForge's own geometry**, `src/polyforge/lib`
(unfold, panels, bridges, bend check, bridge lanes), run headless. Then it
adds what a stem-fed flex needs that PolyForge doesn't draw yet.

## Run

```sh
npm install                                    # once, for polygon-clipping
node hardware/flex/polyflex.mjs hardware/flex/config.json hardware/flex/out
pip install build123d
python3 hardware/flex/stem.py hardware/flex/out hardware/flex/config.json
```

`out/` is git-ignored. The generated set for review lives in the project files
under `hardware/smart-sprout/v2-flex/all-solids/`.

## What the flex has

| Feature | Where | Notes |
|---|---|---|
| Panels | every face | Panels are inset from the face. The inset is the smallest that keeps every bridge's bend radius at or above `minBendRadiusMm` at that solid's fold angle. |
| Bridges | every fold of the net | These are PolyForge bridges, sized for 4 lanes (VDD, DIN, DOUT, GND). |
| LED + bypass cap | every panel | The LED sits at the centroid. A 100 nF 0402 cap sits 2 mm toward the first corner. |
| Stiffeners (back) | every panel, the anchor tab and the ZIF finger | Panels: FR4 0.2 mm. Anchor: FR4 0.4 mm. Finger: PI to a total of 0.3 mm. |
| Mounting holes | every panel corner | 1.1 mm holes for 1.0 mm heat-stake pins on an inner frame or the calyx. |
| Stem tail | from a free edge of one panel (the bottom panel) | A single strand bends over the calyx rim and runs down its wall. Then comes a **doubled run**: strand B is a flap hinged to strand A along a copper-free web, folded on top of A for the stem length. It ends in relief holes at both ends. |
| Anchor tab | after the doubled run | Stiffened, with **keyed holes** (1.0 and 1.4 mm, off the centre line), so it only seats one way on the strain relief. |
| ZIF finger | end of the tail | **Placeholder:** 6 pins at 0.5 mm pitch (VDD, VDD, DIN, GND, GND, NC). |

Outputs per solid (`out/<solid>/`):

- `<solid>-flex.dxf`: one DXF with layers OUTLINE, STIFFENER, NPTH, FOLD, LED, CAP, LANES, ZIF and NOTES. Import each layer onto the matching EasyEDA layer.
- `layer-*.svg` (one SVG per layer) and `<solid>-preview.svg`.
- `placement.json`: LED and cap positions and rotations in chain order (LED1 is the panel the tail enters), holes, stiffeners, tail sections, and the bottom-panel interface for the calyx.

## Stem hardware (`stem.py`, Build123d)

- **stem**: a rigid D-profile tube. The flat keys it to the calyx and the strain relief, so the flex can't spin.
- **guide**: a TPU liner pressed into the stem, keyed by its own flat. It has a rectangular slot sized to the folded two-strand stack, with flared ends.
- **strain_relief**: a block on the main board next to J1. It has a D socket for the stem, turns the flex 90° into the board plane, and holds the anchor tab in an underside pocket on two different-size pins.
- **calyx** (one per solid): a hollow cone from the bottom panel down to the stem. Its rim has heat-stake pins for the bottom panel's corner holes, and a notch where the tail leaves the panel edge. The bottom LED lights the hollow.

## Placeholders (TBD)

Edge lengths give an ornament about 40 mm across for every solid. These values are all marked in `config.json` and need confirming:

- the ZIF part, its pinout and contact side
- the SK6805 package
- stem length (60 mm) and OD (9 mm)
- stiffener materials
- where J1 sits on the 14 × 50 mm main board
