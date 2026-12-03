/**
 * OffsetCalc data model (v2). A project is a hull defined by a table of offsets:
 * half-breadths y (m from centreline) at stations x (m forward of the aft perpendicular)
 * and waterlines z (m above baseline). Spacing may be uneven; a cell may be empty (null).
 */
export interface Hull {
  id: string; name: string; notes: string; source?: string;
  /** length between perpendiculars, moulded beam, depth to deck at side, design draught (m) */
  L: number; B: number; D: number; T: number;
  /** water density t/m³ (1.025 sea, 1.000 fresh) */
  rho: number;
  /** station positions, m from AP (ascending), and their labels (e.g. "0", "½", "1") */
  x: number[]; labels: string[];
  /** waterline heights above baseline (ascending) */
  z: number[];
  /** hb[station][waterline] half-breadth in m, null = no offset */
  hb: (number | null)[][];
  /** deck at side height per station (m); empty = depth D everywhere */
  deck: (number | null)[];
  /** loading for stability */
  load: { disp: number; KG: number; LCG: number; FSC: number; downflood: number };
  createdAt: string; updatedAt: string;
}
export interface Db { version: 2; hulls: Hull[]; activeId: string | null; units: 'm' | 'mm'; importedV1?: boolean }

export const uid = (p = 'h') => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const now = () => new Date().toISOString();

/** fraction labels for station numbers: 0.5 → "½", 1.25 → "1¼" */
export function stationLabel(n: number) {
  const w = Math.floor(n + 1e-9), f = n - w;
  const fr = Math.abs(f - 0.25) < 1e-6 ? '¼' : Math.abs(f - 0.5) < 1e-6 ? '½' : Math.abs(f - 0.75) < 1e-6 ? '¾' : f > 1e-6 ? n.toFixed(2).replace(/0+$/, '') : '';
  return fr && !/^\d/.test(fr) ? (w ? `${w}${fr}` : fr) : fr || String(w);
}

export function blankHull(name = 'New hull'): Hull {
  const L = 100, B = 16, D = 9, T = 6, n = 11;
  const x = Array.from({ length: n }, (_, i) => (i * L) / (n - 1));
  const z = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  return { id: uid(), name, notes: '', L, B, D, T, rho: 1.025, x, labels: x.map((_, i) => String(i)), z, hb: x.map(() => z.map(() => null)), deck: [], load: { disp: 0, KG: 0.6 * D, LCG: L / 2, FSC: 0, downflood: 50 }, createdAt: now(), updatedAt: now() };
}
