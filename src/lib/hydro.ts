/**
 * Hydrostatics on the dense spline grid. x from AP (forward +), z from base line, y half-breadth.
 * Waterline at x: z = Ta + (Tf − Ta)·x/L  (Ta at AP, Tf at FP; trim = Ta − Tf, + by the stern).
 * Vertical integrals: cumulative trapezoid on the fine z grid (≈ D/240), interpolated to the waterline.
 * Longitudinal integrals: Simpson's first rule on 8 sub-intervals per station interval.
 */
import type { Hull } from './model';
import { grid, at, yAt, longWeights, type Grid } from './geom';

/** A: half-area, M: its moment about base, G: wetted surface per unit length (half), cumulative up the section */
export interface Cum { A: Float64Array; M: Float64Array; G: Float64Array }
export interface Engine { h: Hull; g: Grid; w: number[]; cum: Cum[] }

export function engine(h: Hull, sub = 8, nz = 240): Engine {
  const g = grid(h, sub, nz);
  const cum: Cum[] = [];
  const yx = (a: number, k: number) => { // ∂y/∂x by differences on the grid
    const a0 = Math.max(0, a - 1), a1 = Math.min(g.nx - 1, a + 1);
    return (at(g, a1, k) - at(g, a0, k)) / (g.xs[a1] - g.xs[a0]);
  };
  for (let a = 0; a < g.nx; a++) {
    const A = new Float64Array(g.nz + 1), M = new Float64Array(g.nz + 1), G = new Float64Array(g.nz + 1);
    G[0] = at(g, a, 0); // flat of bottom out from the centreline
    for (let k = 1; k <= g.nz; k++) {
      const y0 = at(g, a, k - 1), y1 = at(g, a, k), z0 = g.zs[k - 1], z1 = g.zs[k];
      A[k] = A[k - 1] + 0.5 * (y0 + y1) * g.dz;
      // exact moment of the trapezoid strip about the base
      M[k] = M[k - 1] + (g.dz / 6) * (y0 * (2 * z0 + z1) + y1 * (z0 + 2 * z1));
      // surface element per unit length: dS/dx = √(dy² + dz² + (y_x·dz)²)  (exact for a surface y(x, z))
      const sx = 0.5 * (yx(a, k - 1) + yx(a, k));
      G[k] = G[k - 1] + (y0 > 0 || y1 > 0 ? Math.sqrt((y1 - y0) ** 2 + g.dz ** 2 + (sx * g.dz) ** 2) : 0);
    }
    cum.push({ A, M, G });
  }
  return { h, g, w: longWeights(g), cum };
}
function cumAt(arr: Float64Array, g: Grid, z: number) {
  if (z <= 0) return 0;
  const f = Math.min(g.nz, z / g.dz), k = Math.min(g.nz - 1, Math.floor(f)), t = f - k;
  return arr[k] * (1 - t) + arr[k + 1] * t;
}
/** half-section area, first moment about base, half-girth up to height z at grid column a */
export const secArea = (e: Engine, a: number, z: number) => cumAt(e.cum[a].A, e.g, z);

export interface Hydro {
  Ta: number; Tf: number; Tm: number; trim: number;
  vol: number; disp: number; LCB: number; KB: number; TCB: number;
  Awp: number; LCF: number; IT: number; IL: number; BMt: number; BML: number; KMt: number; KML: number;
  TPC: number; MCT: number; Cb: number; Cm: number; Cp: number; Cw: number; Cvp: number; WSA: number;
  Am: number; Bwl: number; Lwl: number; xAft: number; xFwd: number;
}
export function hydro(e: Engine, Ta: number, Tf?: number): Hydro {
  const { h, g, w } = e, L = h.L, tf = Tf ?? Ta;
  let V = 0, Mx = 0, Mz = 0, Aw = 0, Mw = 0, I3 = 0, I2 = 0, S = 0, Bwl = 0, xA = Infinity, xF = -Infinity;
  for (let a = 0; a < g.nx; a++) {
    const x = g.xs[a], zw = Ta + ((tf - Ta) * x) / L;
    const A = 2 * cumAt(e.cum[a].A, g, zw), Mz_ = 2 * cumAt(e.cum[a].M, g, zw), y = yAt(g, a, zw);
    V += w[a] * A; Mx += w[a] * A * x; Mz += w[a] * Mz_;
    Aw += w[a] * 2 * y; Mw += w[a] * 2 * y * x; I3 += w[a] * (2 / 3) * y ** 3; I2 += w[a] * 2 * y * x * x;
    S += w[a] * 2 * cumAt(e.cum[a].G, g, zw);
    if (y > Bwl) Bwl = y;
    if (A > 1e-9) { xA = Math.min(xA, x); xF = Math.max(xF, x); }
  }
  const Tm = (Ta + tf) / 2, LCB = V > 0 ? Mx / V : L / 2, LCF = Aw > 0 ? Mw / Aw : L / 2;
  const IL = I2 - Aw * LCF * LCF, BMt = V > 0 ? I3 / V : 0, BML = V > 0 ? IL / V : 0, KB = V > 0 ? Mz / V : 0;
  // midship section (x = L/2), interpolated from the grid
  const am = midArea(e, Ta + (tf - Ta) / 2);
  const disp = V * h.rho, B = h.B;
  const Cb = V / (L * B * Tm), Cm = am / (B * Tm), Cw = Aw / (L * B);
  return {
    Ta, Tf: tf, Tm, trim: Ta - tf, vol: V, disp, LCB, KB, TCB: 0, Awp: Aw, LCF, IT: I3, IL, BMt, BML,
    KMt: KB + BMt, KML: KB + BML, TPC: (Aw * h.rho) / 100, MCT: (disp * BML) / (100 * L),
    Cb, Cm, Cp: Cm > 0 ? Cb / Cm : 0, Cw, Cvp: Cw > 0 ? Cb / Cw : 0, WSA: S, Am: am, Bwl: 2 * Bwl,
    Lwl: isFinite(xF - xA) ? xF - xA : 0, xAft: xA, xFwd: xF,
  };
}
function midArea(e: Engine, z: number) {
  const { g, h } = e, xm = h.L / 2;
  let a = 0;
  while (a < g.nx - 2 && g.xs[a + 1] < xm) a++;
  const t = (xm - g.xs[a]) / (g.xs[a + 1] - g.xs[a]);
  return 2 * (secArea(e, a, z) * (1 - t) + secArea(e, a + 1, z) * t);
}
/** sectional area curve at a waterline: [x, A] for every grid column */
export function sac(e: Engine, Ta: number, Tf = Ta): [number, number][] {
  return e.g.xs.map((x, a) => [x, 2 * secArea(e, a, Ta + ((Tf - Ta) * x) / e.h.L)]);
}
/** Bonjean: area of each station section up to every height */
export function bonjean(e: Engine, levels: number[]) {
  const { g } = e;
  return e.h.x.map((x, i) => ({ x, label: e.h.labels[i], A: levels.map((z) => 2 * secArea(e, i * g.sub, z)) }));
}
export function curvesOfForm(e: Engine, drafts: number[]) { return drafts.map((T) => hydro(e, T)); }

/** draft for a displacement at a fixed trim (bisection; volume is monotone in mean draft) */
export function draftFor(e: Engine, disp: number, trim = 0) {
  let lo = 1e-4, hi = Math.max(e.h.D, ...e.g.deck) * 1.5;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (hydro(e, m + trim / 2, m - trim / 2).disp < disp) lo = m; else hi = m;
  }
  const Tm = (lo + hi) / 2;
  return hydro(e, Tm + trim / 2, Tm - trim / 2);
}
/** free-trim equilibrium: displacement and LCG (from AP) → drafts with LCB = LCG */
export function equilibrium(e: Engine, disp: number, LCG: number) {
  let trim = 0, r = draftFor(e, disp, 0), it = 0;
  for (; it < 40; it++) {
    const err = r.LCB - LCG;
    if (Math.abs(err) < 1e-5 * e.h.L) break;
    trim += (disp * err) / (r.MCT * 100); // MCT per cm → trim in m (+ by stern when G aft of B)
    r = draftFor(e, disp, trim);
  }
  return { ...r, iterations: it, converged: Math.abs(r.LCB - LCG) < 1e-3 * e.h.L };
}
