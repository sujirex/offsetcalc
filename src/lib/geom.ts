/**
 * Hull surface from offsets. Each station is a monotone cubic (PCHIP, Fritsch–Carlson) curve in z;
 * across stations the half-breadth at a given height is again PCHIP in x. PCHIP passes through every
 * offset, never overshoots (no wiggles or negative breadths), and keeps flat-of-side and flat-of-bottom
 * regions flat — the properties a lines fairing spline needs for hydrostatics.
 * Empty cells: below the lowest offset of a station the breadth is zero (keel rise, cut-up);
 * above the highest it stays constant up to the deck (wall-sided).
 */
import type { Hull } from './model';

export type Fn = (t: number) => number;
/** PCHIP interpolant through (xs, ys); constant outside the data range */
export function pchip(xs: number[], ys: number[]): Fn {
  const n = xs.length;
  if (n === 0) return () => 0;
  if (n === 1) return () => ys[0];
  const h: number[] = [], d: number[] = [];
  for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
  const m: number[] = new Array(n).fill(0);
  if (n === 2) { m[0] = m[1] = d[0]; }
  else {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) m[i] = 0;
      else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
    }
    const end = (h0: number, h1: number, d0: number, d1: number) => {
      let mm = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
      if (Math.sign(mm) !== Math.sign(d0)) mm = 0;
      else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(mm) > Math.abs(3 * d0)) mm = 3 * d0;
      return mm;
    };
    m[0] = end(h[0], h[1], d[0], d[1]);
    m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  }
  return (t: number) => {
    if (t <= xs[0]) return ys[0];
    if (t >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= t) lo = mid; else hi = mid; }
    const hh = h[lo], s = (t - xs[lo]) / hh, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * ys[lo] + (s3 - 2 * s2 + s) * hh * m[lo] + (-2 * s3 + 3 * s2) * ys[lo + 1] + (s3 - s2) * hh * m[lo + 1];
  };
}

/** station curves y_i(z) with the empty-cell rules applied */
export function stationCurves(h: Hull): Fn[] {
  return h.x.map((_, i) => {
    const row = h.hb[i] ?? [];
    const pts: [number, number][] = [];
    let first = -1;
    h.z.forEach((z, j) => { const v = row[j]; if (v != null && isFinite(v)) { if (first < 0) first = j; pts.push([z, Math.max(0, v)]); } });
    if (!pts.length) return () => 0;
    // keel rise: zero breadth just below the lowest offset, unless the lowest offset is at the baseline
    if (first > 0) pts.unshift([h.z[first - 1], 0]);
    const f = pchip(pts.map((p) => p[0]), pts.map((p) => p[1]));
    const z0 = pts[0][0];
    return (z: number) => (z < z0 ? 0 : Math.max(0, f(z)));
  });
}
export const deckAt = (h: Hull): Fn => {
  const pts = h.x.map((x, i) => [x, h.deck[i]] as [number, number | null]).filter((p) => p[1] != null && isFinite(p[1] as number)) as [number, number][];
  if (!pts.length) return () => h.D;
  return pchip(pts.map((p) => p[0]), pts.map((p) => p[1]));
};

/** Dense grid: every station interval split into `sub` equal parts (Simpson-ready), z uniform 0…zTop */
export interface Grid { xs: number[]; zs: number[]; dz: number; Y: Float64Array; nx: number; nz: number; sub: number; deck: number[]; xStation: number[] }
export function grid(h: Hull, sub = 8, nz = 240): Grid {
  const S = stationCurves(h), dk = deckAt(h);
  const zTop = Math.max(h.D, ...h.deck.filter((v): v is number => v != null), h.z[h.z.length - 1] ?? h.D) * 1.0001;
  const xs: number[] = [];
  for (let i = 0; i < h.x.length - 1; i++) for (let k = 0; k < sub; k++) xs.push(h.x[i] + ((h.x[i + 1] - h.x[i]) * k) / sub);
  xs.push(h.x[h.x.length - 1]);
  const dz = zTop / nz, zs = Array.from({ length: nz + 1 }, (_, k) => k * dz);
  const Y = new Float64Array(xs.length * (nz + 1));
  for (let k = 0; k <= nz; k++) {
    const yi = S.map((f) => f(zs[k]));
    const f = pchip(h.x, yi);
    for (let a = 0; a < xs.length; a++) Y[a * (nz + 1) + k] = Math.max(0, f(xs[a]));
  }
  return { xs, zs, dz, Y, nx: xs.length, nz, sub, deck: xs.map(dk), xStation: h.x };
}
export const at = (g: Grid, a: number, k: number) => g.Y[a * (g.nz + 1) + k];
/** half-breadth at grid column a and arbitrary height z (linear between grid levels) */
export function yAt(g: Grid, a: number, z: number) {
  if (z <= 0) return at(g, a, 0);
  const f = z / g.dz, k = Math.min(g.nz - 1, Math.floor(f)), t = f - k;
  return at(g, a, k) * (1 - t) + at(g, a, k + 1) * t;
}
/** half-breadth anywhere (spline quality, for drawings) */
export function surface(h: Hull) {
  const S = stationCurves(h);
  return (x: number, z: number) => Math.max(0, pchip(h.x, S.map((f) => f(z)))(x));
}

/** Simpson weights for a run of points: uniform pieces of `sub` intervals (sub even) */
export function longWeights(g: Grid): number[] {
  const w = new Array(g.nx).fill(0), s = g.sub;
  for (let i = 0; i < g.xStation.length - 1; i++) {
    const hgt = (g.xStation[i + 1] - g.xStation[i]) / s, base = i * s;
    for (let k = 0; k <= s; k++) w[base + k] += (hgt / 3) * (k === 0 || k === s ? 1 : k % 2 ? 4 : 2);
  }
  return w;
}
