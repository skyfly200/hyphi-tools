"""Stem, TPU flex guide, keyed strain relief and calyx for a polyflex ornament.

Reads the placement.json files written by polyflex.mjs and writes STEP + STL:

  stem.step            rigid D-profile tube (PETG/PLA). The flat keys it to
                       the calyx and the strain relief so nothing can spin.
  guide.step           TPU liner pressed into the stem. A keyed rectangular
                       slot holds the folded two-strand flex flat and centred,
                       with flared entries at both ends.
  strain_relief.step   block that sits on the main board beside ZIF J1. It
                       takes the stem's D-flat end, turns the flex 90° over
                       a radius into the board plane, and pins the anchor tab
                       on two different-size pins so it only seats one way.
  <solid>/calyx.step   hollow cone from the bottom panel down to the stem.
                       Its rim carries heat-stake pins for the bottom panel's
                       corner holes. The single flex strand bends over the rim
                       notch at the tail exit, runs down the inside wall and
                       drops into the stem slot. The hollow is lit by the
                       bottom panel's LED.

Usage: python3 hardware/flex/stem.py <polyflex out dir> [config.json]
All dimensions in mm. Values marked TBD in config.json are placeholders.
"""
import json
import math
import sys
from pathlib import Path

from build123d import (Align, Axis, Box, BuildLine, BuildPart, BuildSketch, Circle, Cylinder, Locations, Mode,
                       Plane, Polyline, Pos, Rectangle, Rot, chamfer, export_step, export_stl, extrude, fillet,
                       loft, make_face, offset)

HERE = Path(__file__).parent
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else HERE / "out")
CFG = json.loads(Path(sys.argv[2] if len(sys.argv) > 2 else HERE / "config.json").read_text())
S = CFG.get("stem", {})

STEM_L = CFG["tail"]["stemRunMm"]            # TBD
STEM_R = S.get("outerRadiusMm", 4.5)           # 9 mm OD, TBD
FLAT = S.get("flatFromAxisMm", 3.6)            # D-flat key
BORE_R = S.get("boreRadiusMm", 3.2)            # guide liner OD 6.4
WALL_FIT = S.get("socketClearanceMm", 0.15)
SOCKET_D = S.get("socketDepthMm", 6.0)

some = json.loads(next(OUT.glob("*/placement.json")).read_text())
stack = some["tail"]["foldedStack"]
SLOT_W = stack["widthMm"] + 0.35               # folded two-strand stack + clearance
SLOT_H = stack["heightMm"] + 0.35
ANCH = some["anchor"]
FLEX_T = CFG["designRules"]["flexThicknessMm"]


def d_profile(r, flat, clearance=0.0):
    """D-shaped section: circle of radius r with a flat at +Y `flat` from the axis."""
    with BuildSketch() as sk:
        Circle(r + clearance)
        with Locations((0, flat + clearance + r)):
            Rectangle(4 * r, 2 * r, mode=Mode.SUBTRACT)
    return sk.sketch


def stem():
    with BuildPart() as p:
        extrude(d_profile(STEM_R, FLAT), amount=STEM_L)
        # liner bore, keyed with a smaller flat so the TPU guide can't turn
        extrude(d_profile(BORE_R, BORE_R - 0.6), amount=STEM_L, mode=Mode.SUBTRACT)
    return p.part


def guide():
    with BuildPart() as p:
        extrude(d_profile(BORE_R - 0.05, BORE_R - 0.65), amount=STEM_L)
        with BuildSketch():
            Rectangle(SLOT_W, SLOT_H)
        extrude(amount=STEM_L, mode=Mode.SUBTRACT)
        # flared entries so the flex can't catch on the slot ends
        for z, d in ((0, 1), (STEM_L, -1)):
            with BuildSketch(Plane.XY.offset(z)):
                Rectangle(SLOT_W + 2.0, SLOT_H + 1.6)
            with BuildSketch(Plane.XY.offset(z + d * 1.2)):
                Rectangle(SLOT_W, SLOT_H)
            loft(mode=Mode.SUBTRACT)
    return p.part


def strain_relief():
    """Block on the main board. Board plane is z=0; the stem axis is vertical at x=0.

    The flex comes down the stem, turns 90° (inner radius `bend_r`) toward +X and
    leaves the block in the board plane with its anchor tab pinned in a pocket on
    the underside, finger pointing at J1.
    """
    bend_r = S.get("reliefBendRadiusMm", 2.0)
    w = S.get("reliefWidthMm", 12.0)              # main board is 14 mm wide (TBD clearance to edges)
    L = S.get("reliefLengthMm", 16.0)
    H = SOCKET_D + bend_r + 4.0
    a_len, a_w = ANCH["lengthMm"], ANCH["widthMm"]
    small, large = ANCH["keyHoleDiaMm"]
    hole_edge = ANCH["holeEdgeMm"]
    with BuildPart() as p:
        with Locations((L / 2 - 4.5, 0, 0)):
            Box(L, w, H, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # keyed socket for the stem's D-flat end
        extrude(d_profile(STEM_R, FLAT, WALL_FIT).moved(Pos(0, 0, H - SOCKET_D)), amount=SOCKET_D, mode=Mode.SUBTRACT)
        # vertical slot from the socket down to the bend
        with Locations((0, 0, 0)):
            Box(SLOT_H, SLOT_W, H, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=Mode.SUBTRACT)
        # the 90° turn: a quarter-torus-like sweep approximated by a rounded corner channel
        with Locations((L / 2, 0, 0)):
            Box(L, SLOT_W, SLOT_H + 0.3, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=Mode.SUBTRACT)
        # anchor-tab pocket on the underside (tab + stiffener thickness)
        pocket_t = FLEX_T + ANCH.get("stiffenerThicknessMm", 0.4) + 0.1
        ax0 = L - 4.5 - a_len - 1.0
        with Locations((ax0 + a_len / 2, 0, 0)):
            Box(a_len + 0.2, a_w + 0.2, pocket_t, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=Mode.SUBTRACT)
        # two pins of different size, off the centre line: the tab only fits one way round
        for y, d in ((-a_w / 2 + hole_edge, small), (a_w / 2 - hole_edge, large)):
            with Locations((ax0 + a_len / 2, y, 0)):
                Cylinder(d / 2 - 0.05, pocket_t, align=(Align.CENTER, Align.CENTER, Align.MIN))
    part = p.part
    # round the inside corner of the turn to the bend radius
    try:
        edges = part.edges().filter_by(Axis.Y).filter_by_position(Axis.Z, SLOT_H, SLOT_H + 0.5).filter_by_position(Axis.X, -SLOT_H, SLOT_H)
        part = fillet(edges, radius=min(bend_r, SLOT_H))
    except Exception:
        pass
    return part


def calyx(pl):
    """Hollow cone. z=0 is the bottom panel's back (stiffener) face; the stem socket hangs below."""
    bp = pl["bottomPanel"]
    cx = pl["calyx"]
    H = cx["heightMm"]
    rim = 1.6                                   # rim wall width under the panel stiffener
    poly = [tuple(p) for p in bp["panel"]]
    with BuildPart() as p:
        # outer shell: loft from panel outline down to the stem socket boss
        with BuildSketch(Plane.XY):
            with BuildLine():
                Polyline(*poly, poly[0])
            make_face()
        with BuildSketch(Plane.XY.offset(-H)):
            Circle(STEM_R + 1.6)
        loft()
        # hollow it: inner loft leaves `rim` under the panel and 1.2 mm at the bottom
        with BuildSketch(Plane.XY):
            with BuildLine():
                Polyline(*poly, poly[0])
            make_face()
            offset(amount=-rim, mode=Mode.REPLACE)
        with BuildSketch(Plane.XY.offset(-H + 1.2)):
            Circle(STEM_R - 0.6)
        loft(mode=Mode.SUBTRACT)
        # stem socket below
        with Locations((0, 0, -H)):
            Cylinder(STEM_R + 1.6, SOCKET_D, align=(Align.CENTER, Align.CENTER, Align.MAX))
        sock = d_profile(STEM_R, FLAT, WALL_FIT).moved(Pos(0, 0, -H - SOCKET_D))
        extrude(sock, amount=SOCKET_D, mode=Mode.SUBTRACT)
        # through slot for the flex into the stem
        with Locations((0, 0, -H - SOCKET_D)):
            Box(SLOT_W, SLOT_H, SOCKET_D + 2, align=(Align.CENTER, Align.CENTER, Align.MIN), mode=Mode.SUBTRACT)
        # heat-stake pins for the bottom panel corner holes (those inside the rim)
        for (x, y) in bp["holes"]:
            with Locations((x, y, 0)):
                Cylinder(0.5, 1.2, align=(Align.CENTER, Align.CENTER, Align.MIN))
        # notch in the rim where the tail leaves the panel edge (+X), lip rounded to the wrap radius
        with Locations((bp["tailExitX"], 0, 0)):
            Box(rim * 3, CFG["tail"]["strandWidthMm"] + 0.6, 2.0, align=(Align.CENTER, Align.CENTER, Align.MAX), mode=Mode.SUBTRACT)
    return p.part


def main():
    parts = {"stem": stem(), "guide": guide(), "strain_relief": strain_relief()}
    for name, part in parts.items():
        export_step(part, str(OUT / f"{name}.step"))
        export_stl(part, str(OUT / f"{name}.stl"))
        print(f"{name}: volume {part.volume:.1f} mm^3")
    for pj in sorted(OUT.glob("*/placement.json")):
        pl = json.loads(pj.read_text())
        part = calyx(pl)
        export_step(part, str(pj.parent / "calyx.step"))
        export_stl(part, str(pj.parent / "calyx.stl"))
        print(f"{pl['solid']} calyx: volume {part.volume:.1f} mm^3")


if __name__ == "__main__":
    main()
