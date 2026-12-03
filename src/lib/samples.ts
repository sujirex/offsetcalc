import { type Hull, uid, now, stationLabel } from './model';

const mk = (p: Omit<Hull, 'id' | 'createdAt' | 'updatedAt' | 'notes' | 'deck'> & { notes?: string; deck?: (number | null)[] }): Hull =>
  ({ notes: '', deck: [], ...p, id: uid(), createdAt: now(), updatedAt: now() });
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Series 60, Cb 0.60 parent (Todd, DTMB Report 1712, 1963), Table 3 offsets.
 * Half-breadths are fractions of the maximum half-breadth at each waterline; maximum half-breadths
 * are [0.710 0.866 0.985 1 1 1]·B/2 at WL [0 0.075 0.25 0.5 0.75 1.0]·T. Rows FP → AP.
 * The ship is scaled to the 400-ft (121.92 m) form used in Todd's tables: B 16.26 m, T 6.50 m.
 */
const S60_XS = [0, 0.025, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.925, 0.95, 0.975, 1];
const S60_T3 = [
  [0, 0, 0, 0, 0, 0, 0],
  [0.009, 0.032, 0.042, 0.041, 0.043, 0.051, 0.042],
  [0.013, 0.064, 0.082, 0.087, 0.09, 0.102, 0.085],
  [0.019, 0.095, 0.126, 0.141, 0.148, 0.16, 0.135],
  [0.024, 0.127, 0.178, 0.204, 0.213, 0.228, 0.192],
  [0.055, 0.196, 0.294, 0.346, 0.368, 0.391, 0.323],
  [0.134, 0.314, 0.436, 0.502, 0.535, 0.562, 0.475],
  [0.275, 0.466, 0.589, 0.66, 0.691, 0.718, 0.63],
  [0.469, 0.63, 0.733, 0.802, 0.824, 0.841, 0.771],
  [0.666, 0.779, 0.854, 0.906, 0.917, 0.926, 0.88],
  [0.81, 0.898, 0.935, 0.971, 0.977, 0.979, 0.955],
  [0.945, 0.964, 0.979, 0.996, 1, 1, 0.99],
  [1, 1, 1, 1, 1, 1, 1],
  [0.965, 0.982, 0.99, 1, 1, 1, 0.996],
  [0.882, 0.922, 0.958, 0.994, 1, 1, 0.977],
  [0.767, 0.826, 0.892, 0.962, 0.987, 0.994, 0.938],
  [0.622, 0.701, 0.781, 0.884, 0.943, 0.975, 0.863],
  [0.463, 0.56, 0.639, 0.754, 0.857, 0.937, 0.75],
  [0.309, 0.413, 0.483, 0.592, 0.728, 0.857, 0.609],
  [0.168, 0.267, 0.33, 0.413, 0.541, 0.725, 0.445],
  [0.065, 0.152, 0.193, 0.236, 0.321, 0.536, 0.268],
  [0.032, 0.102, 0.13, 0.156, 0.216, 0.425, 0.187],
  [0.014, 0.058, 0.076, 0.085, 0.116, 0.308, 0.109],
  [0.01, 0.02, 0.02, 0.022, 0.033, 0.193, 0.04],
  [0, 0, 0, 0, 0, 0.082, 0.004],
];
/** Todd's tabulated sectional-area ratio A/Am (7th column), stations FP → AP — used for validation */
export const S60_AREA_RATIO = S60_T3.map((r) => r[6]);
export const S60_XS_FP = S60_XS;

export function series60(): Hull {
  const L = 121.92, B = 16.26, T = 6.5, D = 9.75;
  const zr = [0, 0.075, 0.25, 0.5, 0.75, 1], mx = [0.71, 0.866, 0.985, 1, 1, 1];
  const rows = S60_T3.map((r, i) => ({ x: (1 - S60_XS[i]) * L, st: 20 * (1 - S60_XS[i]), hb: zr.map((_, j) => r3(r[j] * mx[j] * (B / 2))) })).reverse();
  return mk({
    name: 'Series 60 · Cb 0.60', source: 'Todd, F.H. (1963) Series 60 — Methodical experiments with models of single-screw merchant ships, DTMB Report 1712, Table 3',
    notes: 'Parent form of the Series 60 methodical series (Cb 0.60). Published hydrostatics: Cb 0.600, Cx 0.977, Cp 0.614, LCB 1.5 % L aft of midships. Depth is not part of the series; 9.75 m is assumed here so that stability can be illustrated.',
    L, B, D, T, rho: 1.025, x: rows.map((r) => r3(r.x)), labels: rows.map((r) => stationLabel(r.st)), z: zr.map((v) => r3(v * T)), hb: rows.map((r) => r.hb),
    load: { disp: 0, KG: 5.9, LCG: L / 2 - 0.015 * L, FSC: 0.05, downflood: 50 },
  });
}

/** Wigley parabolic hull, y = B/2·(1 − ξ²)(1 − ζ²), ξ = 2x/L − 1, ζ = (T − z)/T; wall-sided above T */
export function wigley(): Hull {
  const L = 100, B = 10, T = 6.25, D = 10, n = 21, m = 11;
  const x = Array.from({ length: n }, (_, i) => (i * L) / (n - 1)), z = Array.from({ length: m }, (_, j) => (j * T) / (m - 1));
  const hb = x.map((xi) => z.map((zj) => r3((B / 2) * (1 - (2 * xi / L - 1) ** 2) * (1 - ((T - zj) / T) ** 2))));
  return mk({
    name: 'Wigley hull (analytic)', source: 'Wigley, W.C.S. (1934); ITTC benchmark form',
    notes: 'Analytic test form. Exact values at T: Cb = 4/9, Cw = Cm = 2/3, KB = 5T/8, BMt = 3B²/(35T). Use it to see how close the spline engine gets to closed-form results.',
    L, B, D, T, rho: 1.025, x, labels: x.map((_, i) => stationLabel(i / 2)), z, hb,
    load: { disp: 0, KG: 4.5, LCG: L / 2, FSC: 0, downflood: 60 },
  });
}

/** rectangular box: every hydrostatic quantity has a closed form */
export function box(): Hull {
  const L = 60, B = 12, D = 6, T = 3, n = 11;
  const x = Array.from({ length: n }, (_, i) => (i * L) / (n - 1)), z = [0, 1, 2, 3, 4, 5, 6];
  return mk({
    name: 'Box barge 60 × 12 (exact)', source: 'Closed form', notes: 'Exact results: ∇ = LBT, KB = T/2, BMt = B²/12T, BML = L²/12T, Cb = Cw = Cm = 1. GZ (wall-sided, before deck edge) = sinφ·(GM + ½·BMt·tan²φ).',
    L, B, D, T, rho: 1.025, x, labels: x.map((_, i) => String(i)), z, hb: x.map(() => z.map(() => B / 2)),
    load: { disp: 0, KG: 3.5, LCG: L / 2, FSC: 0, downflood: 90 },
  });
}

const old = (name: string, L: number, B: number, D: number, T: number, z: number[], hb: number[][], KG: number, notes: string) => {
  const x = hb.map((_, i) => (i * L) / (hb.length - 1));
  return mk({ name, notes, L, B, D, T, rho: 1.025, x, labels: x.map((_, i) => String(i)), z, hb, load: { disp: 0, KG, LCG: L / 2, FSC: 0, downflood: 50 } });
};
export const patrol = () => old('Patrol Craft 40', 40, 7.2, 3.4, 2.0, [0, 0.5, 1, 1.5, 2, 2.5], [
  [0.4, 1.2, 1.8, 2.2, 2.5, 2.65], [0.8, 1.9, 2.6, 3, 3.25, 3.4], [1.3, 2.5, 3.1, 3.45, 3.55, 3.6], [1.7, 2.95, 3.45, 3.55, 3.6, 3.6],
  [1.95, 3.2, 3.55, 3.6, 3.6, 3.6], [2.1, 3.35, 3.58, 3.6, 3.6, 3.6], [2.05, 3.3, 3.55, 3.58, 3.6, 3.6], [1.8, 3.05, 3.4, 3.5, 3.55, 3.58],
  [1.35, 2.6, 3.05, 3.25, 3.38, 3.45], [0.65, 1.7, 2.25, 2.6, 2.8, 2.95], [0.05, 0.35, 0.7, 1.05, 1.35, 1.6]], 2.1, 'Round-bilge patrol craft with a transom stern (illustrative offsets from OffsetCalc v1).');
export const iwt = () => old('IWT River Barge', 55, 10.5, 2.8, 1.8, [0, 0.4, 0.8, 1.2, 1.6, 2], [
  [1.5, 3.2, 4.4, 4.9, 5.1, 5.2], [3.5, 4.6, 5, 5.15, 5.2, 5.22], [4.6, 5, 5.15, 5.2, 5.22, 5.25], [5, 5.15, 5.2, 5.24, 5.25, 5.25],
  [5.15, 5.22, 5.24, 5.25, 5.25, 5.25], [5.25, 5.25, 5.25, 5.25, 5.25, 5.25], [5.15, 5.22, 5.24, 5.25, 5.25, 5.25], [4.9, 5.1, 5.18, 5.22, 5.24, 5.25],
  [4.2, 4.8, 5, 5.1, 5.15, 5.18], [2.8, 3.8, 4.3, 4.65, 4.8, 4.9], [0.3, 0.9, 1.8, 2.6, 3.2, 3.7]], 1.9, 'Flat-bottomed inland-waterway barge with raked bow (illustrative offsets from OffsetCalc v1).');
export const barge30 = () => old('Box Barge 30', 30, 8, 2.5, 1.5, [0, 0.5, 1, 1.5, 2, 2.5], [
  [1, 2.8, 3.6, 3.9, 3.95, 4], [2.5, 3.5, 3.85, 3.95, 3.98, 4], [3.5, 3.9, 3.95, 3.98, 4, 4], [3.9, 3.95, 3.98, 4, 4, 4],
  [3.98, 3.99, 4, 4, 4, 4], [4, 4, 4, 4, 4, 4], [3.98, 3.99, 4, 4, 4, 4], [3.9, 3.95, 3.98, 4, 4, 4],
  [3.5, 3.9, 3.95, 3.98, 4, 4], [2.5, 3.5, 3.85, 3.95, 3.98, 4], [1, 2.8, 3.6, 3.9, 3.95, 4]], 1.4, 'Barge with rounded ends (illustrative offsets from OffsetCalc v1).');

export const SAMPLES: { key: string; title: string; make: () => Hull }[] = [
  { key: 's60', title: 'Series 60 · Cb 0.60 (Todd 1963)', make: series60 },
  { key: 'wigley', title: 'Wigley hull (analytic)', make: wigley },
  { key: 'box', title: 'Box barge (exact)', make: box },
  { key: 'patrol', title: 'Patrol Craft 40', make: patrol },
  { key: 'iwt', title: 'IWT River Barge', make: iwt },
  { key: 'barge30', title: 'Box Barge 30', make: barge30 },
];
