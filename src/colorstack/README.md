# ColorStack

Multicolor filament layering, mixing and dithering for backlit prints (flower
sheets, toppers, keychains), aimed at the Bambu Lab A1 Mini with the AMS lite.
Written from public physics and color math. No HueForge code and no AGPL code
(Kromacut, Lumina Layers, OrcaSlicer-FullSpectrum).

## Methods

| Method | What it does | AMS swaps |
| --- | --- | --- |
| Layer stack | Brightness sets thickness; filaments change at set heights (HueForge style) | One per change |
| Mix only | Each cell gets a column recipe: N layers split between filaments | A few per layer |
| Dither only | Each cell is one filament, chosen with error diffusion | Up to 3 per layer |
| Mix + dither | Column recipes chosen with error diffusion | A few per layer |

Backlit color uses Beer-Lambert per color channel, so it depends on how much
of each filament the light crosses, not on order. Each column's layers are
grouped by a fixed filament order: same backlit color as interleaving, fewer
swaps. Order does change the room-light look; for designs on the bed (PEI)
face the darkest filament prints first.

## Bed-face designs

For flower sheets and keychains the design faces the PEI plate. The tool
mirrors the image so it reads correctly from that side, prints the color
layers first and puts any white backing on top. The first layer height is
part of the color model, so slice with the same first layer (default 0.2 mm)
and layer height (default 0.08 mm).

## Filament data (TD)

Each filament has a transmission distance per channel (R, G, B): the
thickness where 5% of the light still passes. Defaults are guesses from the
filament's color. Calibrate each spool with the staircase in the Calibrate
panel.

## Purge

Mixing and dithering swap on most layers. The tool counts swaps the way a
slicer can order them and multiplies by your flush per swap (from Bambu
Studio's flush volume table, mm3 x 1.24 / 1000 = grams for PLA). On small
parts the purge can weigh more than the part.

## Known limits

- The 3MF holds one part per filament plus Bambu `model_settings.config` slot
  assignment. Not yet checked in Bambu Studio; if slots do not apply, set each
  part's filament by hand.
- Meshes are voxel surfaces, so files are large.
- One material per print: mixing works only within one material.
