// Tiny 3-vector helpers. Vectors are plain [x, y, z] arrays.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => len(sub(a, b));
export const norm = a => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
export const lerp = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
export const centroid = pts => mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length);
/** Newell normal and area of a (possibly non-planar) polygon: { normal (unit), area }. */
export function newell(pts) {
  let n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) n = add(n, cross(pts[i], pts[(i + 1) % pts.length]));
  const l = len(n);
  return { normal: l > 1e-12 ? mul(n, 1 / l) : [0, 0, 1], area: l / 2 };
}
export const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));
