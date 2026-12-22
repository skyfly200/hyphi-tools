import { type LayerPlan, idx } from './plan.ts';

/** Inside test in mm, origin at the image's top-left corner, y down. */
export type Outline = (xMm: number, yMm: number) => boolean;

/**
 * Keychain: a round disk with a tab on top and a hole through the tab.
 * The canvas is (diameter) wide and (diameter + tabLength) tall: the tab sits
 * above the disk.
 */
export function keychainDisk(diameterMm: number, tabWidthMm: number, tabLengthMm: number, holeMm: number): { outline: Outline; widthMm: number; heightMm: number; diskCenterY: number } {
  const r = diameterMm / 2;
  const cx = r, cy = tabLengthMm + r;
  const holeY = tabLengthMm * 0.5 + 1.0;
  const tabR = tabWidthMm / 2;
  const outline: Outline = (x, y) => {
    const inDisk = Math.hypot(x - cx, y - cy) <= r;
    // Tab: a rounded bar from the hole centre down into the disk.
    const inTab = (Math.abs(x - cx) <= tabR && y >= holeY && y <= cy) || Math.hypot(x - cx, y - holeY) <= tabR;
    const inHole = Math.hypot(x - cx, y - holeY) <= holeMm / 2;
    return (inDisk || inTab) && !inHole;
  };
  return { outline, widthMm: diameterMm, heightMm: diameterMm + tabLengthMm, diskCenterY: cy };
}

/** Clear every cell whose centre falls outside the outline, on all layers. */
export function applyOutline(plan: LayerPlan, inside: Outline): void {
  for (let y = 0; y < plan.height; y++) for (let x = 0; x < plan.width; x++) {
    if (inside((x + 0.5) * plan.cellMm, (y + 0.5) * plan.cellMm)) continue;
    for (let z = 0; z < plan.layerHeights.length; z++) plan.mask[idx(plan, x, y, z)] = -1;
  }
}
