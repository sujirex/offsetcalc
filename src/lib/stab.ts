/**
 * Large-angle stability. Each grid section is closed to a polygon up to the deck edge (both sides,
 * flat deck at side), clipped by the heeled waterline z·cosφ − y·sinφ ≤ d(x), and integrated along
 * the length (Simpson). d is found by bisection for constant displacement at the fixed trim of the
 * loading condition. KN = yB·cosφ + zB·sinφ;  GZ = KN − (KG + FSC)·sinφ.
 * Not modelled: deck camber, sheer-line bulwarks, superstructures, openings (use downflooding angle).
 */
import type { Engine } from './hydro';
import { at } from './geom';

type P = [number, number];
function sections(e: Engine, step = 2): P[][] {
  const { g } = e;
  return g.xs.map((_, a) => {
    const top = g.deck[a];
    const right: P[] = [];
    for (let k = 0; k <= g.nz; k += step) {
      const z = g.zs[k];
      if (z >= top) break;
      right.push([at(g, a, k), z]);
    }
    const kk = Math.min(g.nz, top / g.dz), k0 = Math.floor(kk), t = kk - k0;
    const yTop = k0 >= g.nz ? at(g, a, g.nz) : at(g, a, k0) * (1 - t) + at(g, a, k0 + 1) * t;
    right.push([yTop, top]);
    const left = right.slice().reverse().map(([y, z]) => [-y, z] as P);
    return [...right, ...left];
  });
}
/** area and first moments of the part of polygon poly with c·z − s·y ≤ d */
function clipped(poly: P[], c: number, s: number, d: number) {
  let A = 0, My = 0, Mz = 0;
  const n = poly.length, out: P[] = [];
  const f = (p: P) => c * p[1] - s * p[0] - d;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n], fp = f(p), fq = f(q);
    if (fp <= 0) out.push(p);
    if ((fp <= 0) !== (fq <= 0)) { const t = fp / (fp - fq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  for (let i = 0, m = out.length; i < m; i++) {
    const [y0, z0] = out[i], [y1, z1] = out[(i + 1) % m], cr = y0 * z1 - y1 * z0;
    A += cr; My += (y0 + y1) * cr; Mz += (z0 + z1) * cr;
  }
  A /= 2;
  return { A: Math.abs(A), My: A ? My / 6 : 0, Mz: A ? Mz / 6 : 0, sgn: Math.sign(A) };
}
export interface KNPoint { deg: number; KN: number; yB: number; zB: number; d: number; deckImm: boolean }
export function makeKN(e: Engine) {
  const polys = sections(e);
  const { g, w, h } = e;
  return function KN(deg: number, vol: number, trim = 0): KNPoint {
    const phi = (deg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
    const eval_ = (d0: number) => {
      let V = 0, Y = 0, Z = 0;
      for (let a = 0; a < g.nx; a++) {
        if (!w[a]) continue;
        const d = d0 - (trim * g.xs[a] * c) / h.L;
        const r = clipped(polys[a], c, s, d);
        const sg = r.sgn || 1;
        V += w[a] * r.A; Y += w[a] * r.My * sg; Z += w[a] * r.Mz * sg;
      }
      return { V, Y, Z };
    };
    const span = Math.hypot(h.B, Math.max(h.D, ...g.deck)) * 1.2;
    let lo = -span, hi = span, r = eval_(0);
    for (let i = 0; i < 56; i++) { const m = (lo + hi) / 2; r = eval_(m); if (r.V < vol) lo = m; else hi = m; }
    const yB = r.V ? r.Y / r.V : 0, zB = r.V ? r.Z / r.V : 0, d = (lo + hi) / 2;
    // deck edge immersion at midships: low-side deck corner below the waterline
    const am = Math.round((g.nx - 1) / 2), poly = polys[am], top = poly[Math.floor(poly.length / 2) - 1];
    const deckImm = c * top[1] - s * top[0] < d - (trim * g.xs[am] * c) / h.L;
    return { deg, KN: yB * c + zB * s, yB, zB, d, deckImm };
  };
}

export interface Criterion { id: string; text: string; req: number; val: number; unit: string; pass: boolean }
export interface GZResult { pts: { deg: number; KN: number; GZ: number }[]; GM: number; GMcorr: number; maxGZ: number; angMax: number; vanish: number | null; deckEdge: number | null; crit: Criterion[] }
/** GZ curve and IMO 2008 IS Code Part A 2.2 general intact criteria */
export function gzCurve(knPts: KNPoint[], KG: number, FSC: number, GMt: number, downflood: number): GZResult {
  const KGf = KG + FSC;
  const pts = knPts.map((p) => ({ deg: p.deg, KN: p.KN, GZ: p.KN - KGf * Math.sin((p.deg * Math.PI) / 180) }));
  const gz = (deg: number) => {
    if (deg <= pts[0].deg) return pts[0].GZ;
    for (let i = 1; i < pts.length; i++) if (pts[i].deg >= deg) { const a = pts[i - 1], b = pts[i]; return a.GZ + ((b.GZ - a.GZ) * (deg - a.deg)) / (b.deg - a.deg); }
    return pts[pts.length - 1].GZ;
  };
  const area = (a: number, b: number) => { // m·rad, Simpson on 0.5° steps
    if (b <= a) return 0;
    const n = Math.max(2, Math.ceil((b - a) / 0.5) & ~1), hh = (b - a) / n;
    let s = gz(a) + gz(b);
    for (let i = 1; i < n; i++) s += gz(a + i * hh) * (i % 2 ? 4 : 2);
    return ((s * hh) / 3) * (Math.PI / 180);
  };
  let maxGZ = -Infinity, angMax = 0;
  for (let d = 0; d <= pts[pts.length - 1].deg; d += 0.25) { const v = gz(d); if (v > maxGZ) { maxGZ = v; angMax = d; } }
  let vanish: number | null = null;
  for (let i = 1; i < pts.length; i++) if (pts[i - 1].GZ > 0 && pts[i].GZ <= 0 && pts[i].deg > 5) { const a = pts[i - 1], b = pts[i]; vanish = a.deg + (a.GZ * (b.deg - a.deg)) / (a.GZ - b.GZ); break; }
  const deckIdx = knPts.findIndex((p) => p.deckImm);
  const GMcorr = GMt - FSC, df = Math.min(downflood || 90, 90), a40 = Math.min(40, df);
  const maxBeyond30 = Math.max(...pts.filter((p) => p.deg >= 30).map((p) => p.GZ), gz(30));
  const c = (id: string, text: string, req: number, val: number, unit: string): Criterion => ({ id, text, req, val, unit, pass: val >= req - 1e-9 });
  const crit = [
    c('a30', 'Area under GZ, 0° to 30°', 0.055, area(0, Math.min(30, df)), 'm·rad'),
    c('a40', `Area under GZ, 0° to ${a40 < 40 ? a40.toFixed(1) + '° (θf)' : '40°'}`, 0.09, area(0, a40), 'm·rad'),
    c('a3040', `Area under GZ, 30° to ${a40 < 40 ? a40.toFixed(1) + '° (θf)' : '40°'}`, 0.03, area(30, a40), 'm·rad'),
    c('gz30', 'GZ at an angle of 30° or more', 0.2, maxBeyond30, 'm'),
    c('angmax', 'Angle of maximum GZ', 25, angMax, '°'),
    c('gm0', 'Initial GM, corrected for free surface', 0.15, GMcorr, 'm'),
  ];
  return { pts, GM: GMt, GMcorr, maxGZ, angMax, vanish, deckEdge: deckIdx >= 0 ? knPts[deckIdx].deg : null, crit };
}
