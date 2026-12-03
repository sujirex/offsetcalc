import { type Hull, blankHull, stationLabel, uid, now } from './model';
import { stationCurves, surface, type Grid, at } from './geom';

/* ---------- fairness ---------- */
/** leave-one-out prediction: cubic (4-point Lagrange) through the nearest neighbours, excluding the point */
function predict(xs: number[], ys: number[], i: number): number | null {
  const idx: number[] = [];
  for (let d = 1; idx.length < 4 && d < xs.length; d++) {
    if (i - d >= 0) idx.push(i - d);
    if (idx.length < 4 && i + d < xs.length) idx.push(i + d);
  }
  if (idx.length < 3) return null;
  const xi = xs[i];
  let s = 0;
  for (const a of idx) { let l = 1; for (const b of idx) if (b !== a) l *= (xi - xs[b]) / (xs[a] - xs[b]); s += l * ys[a]; }
  return s;
}
export interface FairCell { i: number; j: number; along: number | null; across: number | null; score: number }
/**
 * Fairness residuals in metres, both directions: along the waterline (across stations) and along the
 * station (up the waterlines). An interior cell that disagrees with a smooth curve through its
 * neighbours shows up as a large residual; ends are only judged where there are neighbours both sides.
 * The score uses the waterline direction only: a station curve legitimately turns sharply at the bilge,
 * so its vertical residual is shown for information but does not rank the cell.
 */
export function fairness(h: Hull): FairCell[] {
  const out: FairCell[] = [];
  for (let i = 0; i < h.x.length; i++) for (let j = 0; j < h.z.length; j++) {
    const v = h.hb[i][j];
    if (v == null) continue;
    let along: number | null = null, across: number | null = null;
    // along the waterline j
    const pi: number[] = [], vi: number[] = []; let me = -1;
    h.x.forEach((x, k) => { const w = h.hb[k][j]; if (w != null) { if (k === i) me = pi.length; pi.push(x); vi.push(w); } });
    if (me > 0 && me < pi.length - 1) { const p = predict(pi, vi, me); if (p != null) along = v - p; }
    const pj: number[] = [], vj: number[] = []; me = -1;
    h.z.forEach((z, k) => { const w = h.hb[i][k]; if (w != null) { if (k === j) me = pj.length; pj.push(z); vj.push(w); } });
    if (me > 0 && me < pj.length - 1) { const p = predict(pj, vj, me); if (p != null) across = v - p; }
    out.push({ i, j, along, across, score: Math.abs(along ?? 0) });
  }
  return out;
}
/** curvature sign changes along each waterline (inflexions); more than one in a run is usually unfair */
export function inflexions(h: Hull) {
  return h.z.map((z, j) => {
    const pts = h.x.map((x, i) => [x, h.hb[i][j]] as [number, number | null]).filter((p) => p[1] != null) as [number, number][];
    let n = 0, prev = 0;
    for (let k = 1; k < pts.length - 1; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], [x2, y2] = pts[k + 1];
      const c = (y2 - y1) / (x2 - x1) - (y1 - y0) / (x1 - x0);
      const s = Math.abs(c) < 1e-4 ? 0 : Math.sign(c);
      if (s && prev && s !== prev) n++;
      if (s) prev = s;
    }
    return { z, inflexions: n };
  });
}

/* ---------- classical Simpson sheet ---------- */
/** composite Simpson weights for arbitrary spacing (pairs of intervals; a trailing odd interval uses the
 *  parabola through the last three points). Uniform spacing gives the textbook 1-4-2-…-4-1 × h/3. */
export function simpsonWeights(xs: number[]): number[] {
  const n = xs.length, w = new Array(n).fill(0);
  if (n < 2) return w;
  if (n === 2) { const hh = xs[1] - xs[0]; return [hh / 2, hh / 2]; }
  const pair = (i: number) => {
    const h0 = xs[i + 1] - xs[i], h1 = xs[i + 2] - xs[i + 1], H = h0 + h1;
    w[i] += (H / 6) * (2 - h1 / h0); w[i + 1] += (H ** 3 / (6 * h0 * h1)); w[i + 2] += (H / 6) * (2 - h0 / h1);
  };
  let i = 0;
  for (; i + 2 < n; i += 2) pair(i);
  if (i === n - 2) { // last single interval: ∫ of the parabola through n-3, n-2, n-1 over [n-2, n-1]
    const a = xs[n - 3], b = xs[n - 2], c = xs[n - 1], h0 = b - a, h1 = c - b;
    w[n - 1] += (h1 * (2 * h1 + 3 * h0)) / (6 * (h0 + h1)); w[n - 2] += (h1 * (h1 + 3 * h0)) / (6 * h0);
    w[n - 3] -= (h1 ** 3) / (6 * h0 * (h0 + h1));
  }
  return w;
}
export interface SheetRow { label: string; x: number; y: number; w: number; sm: number | null; fA: number; fM: number; fI: number; fIL: number }
/** waterplane at the offset waterline nearest T, by stations (the hand method) */
export function simpsonSheet(h: Hull, j: number) {
  const ok = h.x.map((_, i) => h.hb[i][j] != null);
  const xs = h.x.filter((_, i) => ok[i]), ys = h.hb.map((r) => r[j]).filter((v) => v != null) as number[];
  const labels = h.labels.filter((_, i) => ok[i]);
  const w = simpsonWeights(xs);
  const hh = xs.length > 1 ? xs[1] - xs[0] : 1;
  const uniform = xs.every((x, i) => i === 0 || Math.abs(x - xs[i - 1] - hh) < 1e-6) && xs.length % 2 === 1;
  const rows: SheetRow[] = xs.map((x, i) => ({ label: labels[i], x, y: ys[i], w: w[i], sm: uniform ? Math.round((w[i] * 3) / hh) : null, fA: ys[i] * w[i], fM: ys[i] * w[i] * x, fI: ys[i] ** 3 * w[i], fIL: ys[i] * w[i] * x * x }));
  const sA = rows.reduce((s, r) => s + r.fA, 0), sM = rows.reduce((s, r) => s + r.fM, 0), sI = rows.reduce((s, r) => s + r.fI, 0), sIL = rows.reduce((s, r) => s + r.fIL, 0);
  const Awp = 2 * sA, LCF = sA ? sM / sA : 0, IT = (2 / 3) * sI, IL = 2 * sIL - Awp * LCF * LCF;
  return { z: h.z[j], rows, uniform, h: hh, sA, sM, sI, Awp, LCF, IT, IL };
}
/** displacement volume by Simpson in both directions on the offsets only (no spline) */
export function simpsonVolume(h: Hull, j: number) {
  const zs = h.z.slice(0, j + 1), wz = simpsonWeights(zs);
  const A = h.x.map((_, i) => 2 * zs.reduce((s, _z, k) => s + (h.hb[i][k] ?? 0) * wz[k], 0));
  const wx = simpsonWeights(h.x), V = A.reduce((s, a, i) => s + a * wx[i], 0), M = A.reduce((s, a, i) => s + a * wx[i] * h.x[i], 0);
  return { A, V, LCB: V ? M / V : 0 };
}

/* ---------- import / export ---------- */
/** parse an offset table: first row = waterline heights, first column = station x (m from AP) or numbers */
export function parseTable(text: string) {
  const rows = text.trim().split(/\r?\n/).map((l) => l.split(/\t|;|,(?![^"]*")/).map((c) => c.trim().replace(/^"|"$/g, '')));
  if (rows.length < 3) throw new Error('Need a header row of waterlines and at least two station rows.');
  const z = rows[0].slice(1).map(Number);
  if (z.some((v) => !isFinite(v))) throw new Error('Header row must be waterline heights (first cell can be any label).');
  const labels: string[] = [], xs: number[] = [], hb: (number | null)[][] = [];
  for (const r of rows.slice(1)) {
    if (!r.length || r.every((c) => c === '')) continue;
    const x = Number(r[0]);
    if (!isFinite(x)) throw new Error(`Station "${r[0]}" is not a number.`);
    xs.push(x); labels.push(r[0]);
    hb.push(z.map((_, j) => { const c = r[j + 1]; if (c == null || c === '' || c === '-') return null; const v = Number(c); if (!isFinite(v)) throw new Error(`Bad value "${c}" at station ${r[0]}.`); return v; }));
  }
  return { z, xs, labels, hb };
}
export function tableToHull(base: Hull, t: ReturnType<typeof parseTable>, mode: 'metres' | 'stations', scale = 1, N?: number): Hull {
  const n = t.xs.length, maxSt = N ?? Math.max(...t.xs);
  const x = mode === 'stations' ? t.xs.map((s) => (s * base.L) / (maxSt || 1)) : t.xs.map((v) => v * scale);
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
  return { ...base, x: order.map((i) => x[i]), labels: order.map((i) => (mode === 'stations' ? stationLabel(t.xs[i]) : t.labels[i])), z: t.z.map((v) => v * scale), hb: order.map((i) => t.hb[i].map((v) => (v == null ? null : v * scale))), deck: new Array(n).fill(null), updatedAt: now() };
}
export function toCSV(rows: (string | number)[][]) { return rows.map((r) => r.map((c) => (typeof c === 'number' ? (Number.isFinite(c) ? +c.toFixed(6) : '') : /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n'); }
export function offsetsCSV(h: Hull) { return toCSV([['x_from_AP_m', ...h.z.map((z) => z)], ...h.x.map((x, i) => [x, ...h.hb[i].map((v) => (v == null ? '' : v))])]); }

/** v1 OffsetCalc (localStorage "offsetcalc-hull") → v2 hull */
export function fromV1(o: any): Hull {
  const v = o?.vessel ?? {};
  if (!Array.isArray(o?.halfBreadths) || !Array.isArray(o?.waterlines)) throw new Error('Not an OffsetCalc v1 hull.');
  const L = +v.lbp || 100, n = o.halfBreadths.length, st: number[] = Array.isArray(o.stations) && o.stations.length === n ? o.stations.map(Number) : o.halfBreadths.map((_: unknown, i: number) => i);
  const maxSt = Math.max(...st) || 1;
  const h = blankHull(v.name || 'Imported v1 hull');
  return { ...h, id: uid(), L, B: +v.beam || h.B, D: +v.depth || h.D, T: +v.draft || h.T, x: st.map((s) => (s * L) / maxSt), labels: st.map(stationLabel), z: o.waterlines.map(Number), hb: o.halfBreadths.map((r: unknown[]) => r.map((c) => (c == null || c === '' ? null : Number(c)))), deck: new Array(n).fill(null), notes: 'Imported from OffsetCalc v1.', load: { ...h.load, KG: 0.6 * (+v.depth || h.D), LCG: L / 2 } };
}

/* ---------- DXF (R12, ASCII) lines plan ---------- */
export function linesDXF(h: Hull, g: Grid, wls: number[], buttocks: number[]) {
  const S = stationCurves(h), f = surface(h);
  const out: string[] = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '5'];
  const layers: [string, number][] = [['STATIONS', 5], ['WATERLINES', 3], ['BUTTOCKS', 1], ['DECK', 2], ['GRID', 8]];
  for (const [n, c] of layers) out.push('0', 'LAYER', '2', n, '70', '0', '62', String(c), '6', 'CONTINUOUS');
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
  const poly = (layer: string, pts: [number, number][]) => {
    if (pts.length < 2) return;
    out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', '0');
    for (const [x, y] of pts) out.push('0', 'VERTEX', '8', layer, '10', x.toFixed(4), '20', y.toFixed(4), '30', '0');
    out.push('0', 'SEQEND');
  };
  const txt = (layer: string, x: number, y: number, s: string, ht: number) => out.push('0', 'TEXT', '8', layer, '10', x.toFixed(3), '20', y.toFixed(3), '40', ht.toFixed(3), '1', s);
  const top = Math.max(h.D, ...g.deck), ht = h.B / 40;
  // profile (origin 0,0): baseline, deck, stations as lines, waterlines
  const oy = 0, py = top + h.B; // half-breadth plan below the profile, offset py
  poly('GRID', [[h.x[0], oy], [h.x[h.x.length - 1], oy]]);
  h.x.forEach((x, i) => { poly('STATIONS', [[x, oy], [x, oy + top]]); txt('GRID', x, oy - 2 * ht, h.labels[i], ht); });
  wls.forEach((z) => poly('WATERLINES', [[h.x[0], oy + z], [h.x[h.x.length - 1], oy + z]]));
  poly('DECK', g.xs.map((x, a) => [x, oy + g.deck[a]]));
  buttocks.forEach((b) => {
    // buttock: lowest z where y(x,z) ≥ b, per grid column
    const pts: [number, number][] = [];
    g.xs.forEach((x, a) => { for (let k = 0; k <= g.nz; k++) if (at(g, a, k) >= b) { if (g.zs[k] <= g.deck[a]) pts.push([x, oy + g.zs[k]]); break; } });
    poly('BUTTOCKS', pts);
  });
  // half-breadth plan
  wls.forEach((z) => poly('WATERLINES', g.xs.map((x) => [x, -py + f(x, z)])));
  poly('DECK', g.xs.map((x, a) => [x, -py + f(x, g.deck[a])]));
  buttocks.forEach((b) => poly('BUTTOCKS', [[h.x[0], -py + b], [h.x[h.x.length - 1], -py + b]]));
  // body plan to the right of the profile, centred at cx: aft stations left, forward right
  const cx = h.x[h.x.length - 1] + h.B, mid = h.L / 2;
  h.x.forEach((x, i) => {
    const sgn = x < mid ? -1 : 1, top_i = g.deck[i * g.sub], pts: [number, number][] = [];
    for (let k = 0; k <= 80; k++) { const z = (top_i * k) / 80; pts.push([cx + sgn * S[i](z), z]); }
    poly('STATIONS', pts);
  });
  poly('GRID', [[cx, 0], [cx, top]]);
  wls.forEach((z) => poly('WATERLINES', [[cx - h.B / 2, z], [cx + h.B / 2, z]]));
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\r\n');
}

/* ---------- mesh (STL / OBJ) ---------- */
export function hullMesh(_h: Hull, g: Grid, nzMesh = 40) {
  const V: number[] = [], F: number[][] = [];
  const nx = g.nx;
  const idx = (a: number, k: number, side: number) => side * nx * (nzMesh + 1) + a * (nzMesh + 1) + k;
  for (const side of [1, -1]) for (let a = 0; a < nx; a++) for (let k = 0; k <= nzMesh; k++) {
    const z = (g.deck[a] * k) / nzMesh, f = z / g.dz, k0 = Math.min(g.nz - 1, Math.floor(f)), t = f - k0;
    const y = at(g, a, k0) * (1 - t) + at(g, a, k0 + 1) * t;
    V.push(g.xs[a], side * y, z);
  }
  for (let s = 0; s < 2; s++) for (let a = 0; a < nx - 1; a++) for (let k = 0; k < nzMesh; k++) {
    const p = idx(a, k, s), q = idx(a + 1, k, s), r = idx(a + 1, k + 1, s), u = idx(a, k + 1, s);
    if (s === 0) F.push([p, q, r], [p, r, u]); else F.push([p, r, q], [p, u, r]);
  }
  // deck and transom/end closures
  for (let a = 0; a < nx - 1; a++) { const p = idx(a, nzMesh, 0), q = idx(a + 1, nzMesh, 0), r = idx(a + 1, nzMesh, 1), u = idx(a, nzMesh, 1); F.push([p, q, r], [p, r, u]); }
  for (const a of [0, nx - 1]) for (let k = 0; k < nzMesh; k++) {
    const p = idx(a, k, 0), q = idx(a, k + 1, 0), r = idx(a, k + 1, 1), u = idx(a, k, 1);
    if (a === 0) F.push([p, r, q], [p, u, r]); else F.push([p, q, r], [p, r, u]);
  }
  return { V, F };
}
export function toSTL(name: string, m: { V: number[]; F: number[][] }) {
  const v = (i: number) => [m.V[3 * i], m.V[3 * i + 1], m.V[3 * i + 2]];
  const lines = [`solid ${name.replace(/\s+/g, '_')}`];
  for (const [a, b, c] of m.F) {
    const A = v(a), B = v(b), C = v(c), u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    if (l < 1e-12) continue;
    lines.push(`facet normal ${(n[0] / l).toFixed(6)} ${(n[1] / l).toFixed(6)} ${(n[2] / l).toFixed(6)}`, 'outer loop', ...[A, B, C].map((p) => `vertex ${p.map((q) => q.toFixed(5)).join(' ')}`), 'endloop', 'endfacet');
  }
  lines.push(`endsolid ${name.replace(/\s+/g, '_')}`);
  return lines.join('\n');
}
export function toOBJ(m: { V: number[]; F: number[][] }) {
  const out = ['# OffsetCalc hull mesh, metres; x forward from AP, y to port(−)/starboard(+), z up from base'];
  for (let i = 0; i < m.V.length; i += 3) out.push(`v ${m.V[i].toFixed(5)} ${m.V[i + 1].toFixed(5)} ${m.V[i + 2].toFixed(5)}`);
  for (const f of m.F) out.push(`f ${f.map((i) => i + 1).join(' ')}`);
  return out.join('\n');
}
