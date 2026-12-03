/** Lines plan drawings (SVG strings): body plan, half-breadth plan, profile, plus engineering schematics. */
import type { Hull } from '../model';
import { stationCurves, surface, type Grid, at, yAt } from '../geom';
import { esc } from '../fmt';

const f2 = (v: number) => v.toFixed(2);
const path = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${f2(p[0])},${f2(p[1])}`).join('');

export interface LinesOpts { wls: number[]; buttocks: number[]; T: number; Ta?: number; Tf?: number; dots?: boolean; diagonals?: boolean }

/** body plan: aft half on the left, forward half on the right, equal scales */
export function bodyPlan(h: Hull, g: Grid, o: LinesOpts, W = 720) {
  const S = stationCurves(h), top = Math.max(...g.deck), half = Math.max(h.B / 2, ...h.hb.flat().map((v) => v ?? 0)) * 1.06;
  const pad = 34, sc = Math.min((W - 2 * pad) / (2 * half), 420 / top), H = top * sc + 2 * pad + 10;
  const cx = W / 2, X = (y: number) => cx + y * sc, Y = (z: number) => pad + (top - z) * sc;
  const mid = h.L / 2, out: string[] = [];
  // grid: waterlines, buttocks, centreline, base
  for (const z of o.wls) out.push(`<line x1="${X(-half)}" x2="${X(half)}" y1="${Y(z)}" y2="${Y(z)}" class="gl wl" /><text x="${X(-half) - 4}" y="${Y(z) + 4}" class="tick end">${+z.toFixed(2)}</text>`);
  for (const b of o.buttocks) for (const s of [-1, 1]) out.push(`<line x1="${X(s * b)}" x2="${X(s * b)}" y1="${Y(0)}" y2="${Y(top)}" class="gl bt" />`);
  out.push(`<line x1="${X(-half)}" x2="${X(half)}" y1="${Y(0)}" y2="${Y(0)}" class="axis" /><line x1="${cx}" x2="${cx}" y1="${Y(0)}" y2="${Y(top) - 8}" class="cl" />`);
  if (o.diagonals) { const d = top * 0.55; out.push(`<line x1="${X(0)}" y1="${Y(d)}" x2="${X(half)}" y2="${Y(0)}" class="gl dg" /><line x1="${X(0)}" y1="${Y(d)}" x2="${X(-half)}" y2="${Y(0)}" class="gl dg" />`); }
  const Ta = o.Ta ?? o.T, Tf = o.Tf ?? o.T;
  out.push(`<line x1="${X(-half)}" x2="${X(half)}" y1="${Y((Ta + Tf) / 2)}" y2="${Y((Ta + Tf) / 2)}" class="dwl" /><text x="${X(half)}" y="${Y((Ta + Tf) / 2) - 5}" class="tick end lbl">DWL ${f2((Ta + Tf) / 2)}</text>`);
  h.x.forEach((x, i) => {
    const s = x < mid - 1e-9 ? -1 : 1, deck = g.deck[i * g.sub], pts: [number, number][] = [];
    for (let k = 0; k <= 120; k++) { const z = (deck * k) / 120; pts.push([X(s * S[i](z)), Y(z)]); }
    out.push(`<path d="${path(pts)}" class="stn${Math.abs(x - mid) < 1e-6 ? ' mid' : ''}" data-tip="${esc(`Station ${h.labels[i]} · x ${x.toFixed(2)} m from AP`)}" />`);
    if (o.dots) h.z.forEach((z, j) => { const v = h.hb[i][j]; if (v != null) out.push(`<circle cx="${X(s * v)}" cy="${Y(z)}" r="2.4" class="dot" />`); });
    if (Math.abs(x - mid) < 1e-6) { pts.length = 0; for (let k = 0; k <= 120; k++) { const z = (deck * k) / 120; pts.push([X(-S[i](z)), Y(z)]); } out.push(`<path d="${path(pts)}" class="stn mid" />`); }
  });
  out.push(`<text x="${X(-half / 2)}" y="${H - 6}" class="cap mid">AFT BODY</text><text x="${X(half / 2)}" y="${H - 6}" class="cap mid">FORE BODY</text>`);
  return `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" class="chart lines" role="img" aria-label="Body plan of ${esc(h.name)}">${out.join('')}</svg>`;
}

/** profile and half-breadth plan stacked, same x scale */
export function planProfile(h: Hull, g: Grid, o: LinesOpts, W = 960) {
  const f = surface(h), top = Math.max(...g.deck), half = Math.max(h.B / 2, ...h.hb.flat().map((v) => v ?? 0)) * 1.04;
  const x0 = Math.min(h.x[0], 0), x1 = Math.max(h.x[h.x.length - 1], h.L), padL = 40, padR = 20;
  const sc = (W - padL - padR) / (x1 - x0), gap = 34;
  const Hp = top * sc, Hh = half * sc, H = 24 + Hp + gap + Hh + 30;
  const X = (x: number) => padL + (x - x0) * sc, Yp = (z: number) => 24 + (top - z) * sc, Yh = (y: number) => 24 + Hp + gap + y * sc;
  const out: string[] = [];
  out.push(`<text x="${W / 2}" y="14" class="cap mid">PROFILE</text><text x="${W / 2}" y="${24 + Hp + gap - 8}" class="cap mid">HALF-BREADTH PLAN</text>`);
  // stations
  h.x.forEach((x, i) => {
    out.push(`<line x1="${X(x)}" x2="${X(x)}" y1="${Yp(0)}" y2="${Yp(g.deck[i * g.sub])}" class="gl st" /><line x1="${X(x)}" x2="${X(x)}" y1="${Yh(0)}" y2="${Yh(half)}" class="gl st" />`);
    out.push(`<text x="${X(x)}" y="${H - 8}" class="tick mid">${esc(h.labels[i])}</text>`);
  });
  // profile: waterlines, buttocks (as curves), deck, keel/stem outline
  for (const z of o.wls) out.push(`<line x1="${X(x0)}" x2="${X(x1)}" y1="${Yp(z)}" y2="${Yp(z)}" class="gl wl" />`);
  for (const b of o.buttocks) {
    const pts: [number, number][] = [];
    g.xs.forEach((x, a) => { for (let k = 0; k <= g.nz; k++) if (at(g, a, k) >= b) { if (g.zs[k] <= g.deck[a]) pts.push([X(x), Yp(g.zs[k])]); break; } });
    if (pts.length > 1) out.push(`<path d="${path(pts)}" class="ln-bt" data-tip="${esc(`Buttock ${b.toFixed(2)} m off centreline`)}" />`);
  }
  // outline: bottom = lowest z with breadth, top = deck; ends closed
  const bottom: [number, number][] = [], deck: [number, number][] = [];
  g.xs.forEach((x, a) => { let zb = g.deck[a]; for (let k = 0; k <= g.nz; k++) if (at(g, a, k) > 1e-4) { zb = g.zs[k]; break; } bottom.push([X(x), Yp(Math.min(zb, g.deck[a]))]); deck.push([X(x), Yp(g.deck[a])]); });
  out.push(`<path d="${path([...bottom, ...deck.slice().reverse()])}Z" class="outline" />`);
  const Ta = o.Ta ?? o.T, Tf = o.Tf ?? o.T;
  out.push(`<line x1="${X(0)}" x2="${X(h.L)}" y1="${Yp(Ta)}" y2="${Yp(Tf)}" class="dwl" /><text x="${X(h.L)}" y="${Yp(Tf) - 5}" class="tick end lbl">DWL</text>`);
  out.push(`<line x1="${X(0)}" x2="${X(0)}" y1="${Yp(top) - 6}" y2="${Yp(0) + 6}" class="pp" /><line x1="${X(h.L)}" x2="${X(h.L)}" y1="${Yp(top) - 6}" y2="${Yp(0) + 6}" class="pp" /><text x="${X(0) + 3}" y="${Yp(top) - 8}" class="tick lbl">AP</text><text x="${X(h.L) - 3}" y="${Yp(top) - 8}" class="tick end lbl">FP</text>`);
  // half-breadth: waterline curves and deck line, buttocks straight
  for (const b of o.buttocks) out.push(`<line x1="${X(x0)}" x2="${X(x1)}" y1="${Yh(b)}" y2="${Yh(b)}" class="gl bt" />`);
  out.push(`<line x1="${X(x0)}" x2="${X(x1)}" y1="${Yh(0)}" y2="${Yh(0)}" class="cl" />`);
  for (const z of o.wls) {
    const pts = g.xs.map((x, a) => [X(x), Yh(z <= g.deck[a] ? yAt(g, a, z) : 0)] as [number, number]);
    out.push(`<path d="${path(pts)}" class="ln-wl${Math.abs(z - (Ta + Tf) / 2) < 1e-6 ? ' dwl-c' : ''}" data-tip="${esc(`Waterline ${z.toFixed(2)} m`)}" />`);
  }
  out.push(`<path d="${path(g.xs.map((x, a) => [X(x), Yh(f(x, g.deck[a]))]))}" class="ln-dk" data-tip="Deck at side" />`);
  return `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" class="chart lines" role="img" aria-label="Profile and half-breadth plan of ${esc(h.name)}">${out.join('')}</svg>`;
}

/** midship section, heeled, with K, B, G, M, Z — the righting-lever schematic */
export function heelSchematic(h: Hull, g: Grid, deg: number, KG: number, KB0: number, KM: number, yB: number, zB: number, d: number, W = 420) {
  const a = Math.round((g.nx - 1) / 2), deck = g.deck[a], half = h.B / 2;
  const R = Math.hypot(half, deck) * 1.15, sc = (W - 40) / (2 * R), Hh = W * 0.86;
  const cx = W / 2, cy = Hh * 0.72;
  const phi = (deg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  // body → screen: rotate by φ (starboard down), K at (cx, cy)
  const P = (y: number, z: number): [number, number] => [cx + (y * c + z * s) * sc, cy - (-y * s + z * c) * sc];
  const sec: [number, number][] = [];
  for (let k = 0; k <= g.nz; k += 2) { if (g.zs[k] > deck) break; sec.push([at(g, a, k), g.zs[k]]); }
  sec.push([yAt(g, a, deck), deck]);
  const outline = [...sec, ...sec.slice().reverse().map(([y, z]) => [-y, z] as [number, number])].map(([y, z]) => P(y, z));
  const out: string[] = [];
  const wlY = cy - d * sc; // waterline is horizontal in earth frame: z_e = d
  out.push(`<rect x="0" y="${wlY}" width="${W}" height="${Hh - wlY}" class="sea" />`);
  out.push(`<path d="${path(outline)}Z" class="hullsec" />`);
  out.push(`<line x1="0" x2="${W}" y1="${wlY}" y2="${wlY}" class="dwl" /><text x="${W - 6}" y="${wlY - 5}" class="tick end lbl">WL</text>`);
  const [kx, ky] = P(0, 0), [gx, gy] = P(0, KG), [mx, my] = P(0, KM), bx = cx + (yB * c + zB * s) * sc, by = cy - (-yB * s + zB * c) * sc;
  out.push(`<line x1="${kx}" y1="${ky}" x2="${mx}" y2="${my}" class="cl" />`);
  // vertical through B (buoyancy) and Z = foot of the perpendicular from G
  out.push(`<line x1="${bx}" y1="${by + 40}" x2="${bx}" y2="${Math.min(gy, my) - 30}" class="ref" /><line x1="${gx}" y1="${gy}" x2="${bx}" y2="${gy}" class="gz" />`);
  const lab = (x: number, y: number, t: string, cls = '') => `<circle cx="${x}" cy="${y}" r="4" class="pt ${cls}" /><text x="${x + 8}" y="${y - 6}" class="tick lbl">${t}</text>`;
  out.push(lab(kx, ky, 'K'), lab(gx, gy, 'G', 'g'), lab(bx, by, 'B', 'b'), lab(bx, gy, 'Z'));
  if (deg < 20) out.push(lab(mx, my, 'M', 'm'));
  out.push(`<text x="10" y="18" class="cap">φ = ${deg}°  ·  GZ = ${((bx - gx) / sc).toFixed(3)} m</text>`);
  void KB0;
  return `<svg viewBox="0 0 ${W} ${Hh.toFixed(0)}" class="chart schem" role="img" aria-label="Midship section heeled ${deg} degrees showing K, B, G, Z">${out.join('')}</svg>`;
}

/** profile schematic with K, B, G, M, LCB, LCF, draughts — the hydrostatic particulars on one picture */
export function particularsSchematic(h: Hull, g: Grid, r: { Ta: number; Tf: number; KB: number; KMt: number; LCB: number; LCF: number }, KG: number | null, W = 720) {
  const top = Math.max(...g.deck, r.KMt * 1.05, KG ?? 0), pad = 30, sx = (W - 2 * pad) / h.L, sz = Math.max(sx, Math.min(200 / top, sx * 6)), H = top * sz + 2 * pad + 20;
  const X = (x: number) => pad + x * sx, Y = (z: number) => pad + (top - z) * sz, out: string[] = [];
  if (sz / sx > 1.05) out.push(`<text x="${W - pad}" y="14" class="tick end">vertical scale ×${(sz / sx).toFixed(1)}</text>`);
  const bottom: [number, number][] = [], deck: [number, number][] = [];
  g.xs.forEach((x, a) => { let zb = g.deck[a]; for (let k = 0; k <= g.nz; k++) if (at(g, a, k) > 1e-4) { zb = g.zs[k]; break; } bottom.push([X(x), Y(Math.min(zb, g.deck[a]))]); deck.push([X(x), Y(g.deck[a])]); });
  out.push(`<path d="${path([...bottom, ...deck.slice().reverse()])}Z" class="outline soft" />`);
  out.push(`<line x1="${X(-2)}" x2="${X(h.L + 2)}" y1="${Y(r.Ta + ((r.Tf - r.Ta) * -2) / h.L)}" y2="${Y(r.Ta + ((r.Tf - r.Ta) * (h.L + 2)) / h.L)}" class="dwl" />`);
  out.push(`<line x1="${X(0)}" x2="${X(h.L)}" y1="${Y(0)}" y2="${Y(0)}" class="axis" />`);
  const mk = (x: number, z: number, t: string, cls: string, below = false) => `<circle cx="${X(x)}" cy="${Y(z)}" r="4.5" class="pt ${cls}" /><text x="${X(x) + 8}" y="${Y(z) + (below ? 14 : -6)}" class="tick lbl">${t}</text>`;
  out.push(`<line x1="${X(r.LCB)}" x2="${X(r.LCB)}" y1="${Y(0)}" y2="${Y(r.KMt)}" class="ref" />`);
  out.push(mk(r.LCB, r.KB, `B  (KB ${r.KB.toFixed(3)})`, 'b'), mk(r.LCB, r.KMt, `Mt (KMt ${r.KMt.toFixed(3)})`, 'm'));
  if (KG != null) out.push(mk(r.LCB, KG, `G (KG ${KG.toFixed(2)})`, 'g', true));
  out.push(mk(r.LCF, r.Ta + ((r.Tf - r.Ta) * r.LCF) / h.L, 'F', 'f', true));
  out.push(`<text x="${X(0)}" y="${H - 6}" class="tick">AP · Ta ${r.Ta.toFixed(3)} m</text><text x="${X(h.L)}" y="${H - 6}" class="tick end">Tf ${r.Tf.toFixed(3)} m · FP</text><text x="${X(h.L / 2)}" y="${H - 6}" class="tick mid">⊗ midships</text>`);
  out.push(`<line x1="${X(h.L / 2)}" x2="${X(h.L / 2)}" y1="${Y(0) + 4}" y2="${Y(0) + 12}" class="axis" />`);
  return `<svg viewBox="0 0 ${W} ${H.toFixed(0)}" class="chart schem" role="img" aria-label="Hydrostatic particulars on the profile: centres of buoyancy and flotation, metacentre, draughts">${out.join('')}</svg>`;
}

/** Simpson's rule picture: ordinates and multipliers under a curve */
export function simpsonPicture(xs: number[], ys: number[], sm: (number | null)[], label: string, W = 720) {
  const H = 210, pad = 30, x0 = xs[0], x1 = xs[xs.length - 1], ymax = Math.max(...ys) * 1.15 || 1;
  const X = (x: number) => pad + ((x - x0) / (x1 - x0)) * (W - 2 * pad), Y = (y: number) => H - 34 - (y / ymax) * (H - 60);
  const out: string[] = [`<line x1="${X(x0)}" x2="${X(x1)}" y1="${Y(0)}" y2="${Y(0)}" class="axis" />`];
  const fill = `M${X(x0)},${Y(0)}` + xs.map((x, i) => `L${f2(X(x))},${f2(Y(ys[i]))}`).join('') + `L${X(x1)},${Y(0)}Z`;
  out.push(`<path d="${fill}" class="area" />`);
  xs.forEach((x, i) => out.push(`<line x1="${X(x)}" x2="${X(x)}" y1="${Y(0)}" y2="${Y(ys[i])}" class="ord" /><text x="${X(x)}" y="${H - 18}" class="tick mid">${sm[i] ?? ''}</text>`));
  out.push(`<text x="${pad}" y="${H - 4}" class="cap">Simpson multipliers under each ordinate · ${esc(label)}</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart schem" role="img" aria-label="${esc(label)}">${out.join('')}</svg>`;
}
