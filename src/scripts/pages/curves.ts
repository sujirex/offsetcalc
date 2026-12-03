/** Curves of form, Bonjean curves and sectional-area curves. */
import { curvesOfForm, bonjean, sac, type Hydro } from '../../lib/hydro';
import { at } from '../../lib/geom';
import { toCSV } from '../../lib/tools';
import { xyChart, type Series } from '../../lib/draw/xy';
import { esc } from '../../lib/fmt';
import { $, download, slug } from '../ui';
import { active, eng, head, bindHead, problems } from '../store';

const st = { n: 24, top: 0 };
const t0 = (v: number) => Math.round(v).toLocaleString('en-US');

function drafts(h: ReturnType<typeof active>) {
  const top = st.top > 0 ? st.top : Math.min(Math.max(...eng(h).g.deck) * 0.98, h.T * 1.3);
  const lo = top / st.n;
  return Array.from({ length: st.n }, (_, i) => +(lo + ((top - lo) * i) / (st.n - 1)).toFixed(4));
}
/** one quantity per chart, draught on the vertical axis as on a drawn sheet of curves of form */
const cf = (rs: Hydro[], series: [string, string, (r: Hydro) => number][], xLabel: string, T: number, fmtX?: (v: number) => string, xMax?: number) =>
  xyChart(series.map(([label, cls, f]) => ({ label, cls, pts: rs.map((r) => [f(r), r.Tm] as [number, number]).filter((p) => xMax == null || p[0] <= xMax) })), {
    label: `${series.map((s) => s[0]).join(', ')} against draught`, xLabel, yLabel: 'draught (m)', yMin: 0, h: 260, w: 520, fmtX, xMax,
    hlines: [{ y: T, label: `T ${T}`, cls: 'ref' }],
  });

function bonjeanDrawing(h: ReturnType<typeof active>) {
  const e = eng(h), top = Math.max(...e.g.deck), levels = Array.from({ length: 61 }, (_, i) => (top * i) / 60), bj = bonjean(e, levels);
  const W = 960, pad = 40, x0 = h.x[0], x1 = h.x[h.x.length - 1], sc = (W - 2 * pad) / (x1 - x0), Hd = Math.min(380, Math.max(220, top * sc * 3)), vz = (Hd - 40) / top;
  const Amax = Math.max(...bj.map((b) => b.A[b.A.length - 1])), sp = h.x.slice(1).map((x, i) => x - h.x[i]).sort((a, b) => a - b), spacing = sp[sp.length >> 1] * 1.6, ka = (spacing * sc) / Amax;
  const X = (x: number) => pad + (x - x0) * sc, Y = (z: number) => 14 + (top - z) * vz, out: string[] = [];
  // profile outline under the curves
  const g = e.g, bottom: string[] = [], deck: string[] = [];
  g.xs.forEach((x, a) => { let zb = g.deck[a]; for (let k = 0; k <= g.nz; k++) if (at(g, a, k) > 1e-4) { zb = g.zs[k]; break; } bottom.push(`${X(x).toFixed(1)},${Y(Math.min(zb, g.deck[a])).toFixed(1)}`); deck.push(`${X(x).toFixed(1)},${Y(g.deck[a]).toFixed(1)}`); });
  out.push(`<path d="M${bottom.join('L')}L${deck.reverse().join('L')}Z" class="outline soft" />`);
  out.push(`<line x1="${X(0)}" x2="${X(h.L)}" y1="${Y(h.T)}" y2="${Y(h.T)}" class="dwl" /><text x="${X(h.L)}" y="${Y(h.T) - 4}" class="tick end lbl">DWL</text>`);
  bj.forEach((b, i) => {
    const pts = levels.map((z, k) => `${(X(b.x) + b.A[k] * ka).toFixed(1)},${Y(z).toFixed(1)}`);
    out.push(`<line x1="${X(b.x)}" x2="${X(b.x)}" y1="${Y(0)}" y2="${Y(top)}" class="ref" /><path d="M${pts.join('L')}" class="ln s-a" data-tip="${esc(`Station ${b.label}: A(T) ${b.A[Math.round((h.T / top) * 60)].toFixed(2)} m², A(deck) ${b.A[60].toFixed(2)} m²`)}" />`);
    if (i % Math.ceil(bj.length / 14) === 0 || i === bj.length - 1) out.push(`<text x="${X(b.x)}" y="${Hd - 8}" class="tick mid">${esc(b.label)}</text>`);
  });
  const note = `Area scale: ${(spacing / 1.6).toFixed(2)} m along the length = ${((spacing / 1.6) * sc / ka).toFixed(1)} m² · heights ×${(vz / sc).toFixed(1)}`;
  return `<p class="fine">${note}</p><svg viewBox="0 0 ${W} ${Hd.toFixed(0)}" class="chart lines" role="img" aria-label="Bonjean curves drawn on the profile">${out.join('')}</svg>`;
}

function render() {
  const h = active(), app = $('#app'), p = problems(h);
  if (p.length) { app.innerHTML = head('Curves of form', '') + `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  const e = eng(h), ds = drafts(h), rs = curvesOfForm(e, ds), mid = h.L / 2;
  const sacs: Series[] = [0.5, 0.75, 1].map((f, i) => ({ label: `T × ${f} = ${(h.T * f).toFixed(2)} m`, cls: ['s-c', 's-b', 's-a'][i], pts: sac(e, h.T * f), dash: i < 2 }));
  app.innerHTML = `${head('Curves of form & Bonjean', 'Hydrostatic particulars on level keel for a range of draughts, with the Bonjean curves (area of every section up to any height) and the sectional-area curve.', '<button type="button" class="btn" data-csv>CSV</button>')}
    <form class="card" data-range novalidate><div class="fgrid"><label><span>Number of draughts</span><input name="n" type="number" min="6" max="80" step="1" value="${st.n}" /></label><label><span>Highest draught</span><input name="top" type="number" step="0.1" min="0" value="${+ds[ds.length - 1].toFixed(3)}" /><small>m (≤ depth)</small></label></div></form>
    <div class="grid g2">
      <div class="card"><h2>Displacement</h2>${cf(rs, [['Δ (t)', 's-a', (r) => r.disp]], 'displacement (t)', h.T, t0)}</div>
      <div class="card"><h2>Vertical centres</h2>${cf(rs, [['KB', 's-a', (r) => r.KB], ['KMt', 's-b', (r) => r.KMt]], 'height above base (m)', h.T, undefined, Math.max(...rs.filter((r) => r.Tm >= h.T * 0.4).map((r) => r.KMt)) * 1.4)}<p class="fine">KMt rises steeply at very light draughts; the chart is cut off above ${(Math.max(...rs.filter((r) => r.Tm >= h.T * 0.4).map((r) => r.KMt)) * 1.4).toFixed(1)} m — see the table.</p></div>
      <div class="card"><h2>Longitudinal centres</h2>${cf(rs, [['LCB', 's-a', (r) => r.LCB - mid], ['LCF', 's-b', (r) => r.LCF - mid]], 'from midships, + forward (m)', h.T)}</div>
      <div class="card"><h2>TPC and MCT 1 cm</h2>${cf(rs, [['TPC (t/cm)', 's-a', (r) => r.TPC], ['MCT (t·m/cm)', 's-b', (r) => r.MCT]], 't/cm · t·m/cm', h.T)}</div>
      <div class="card"><h2>Form coefficients</h2>${cf(rs, [['Cb', 's-a', (r) => r.Cb], ['Cm', 's-b', (r) => r.Cm], ['Cp', 's-c', (r) => r.Cp], ['Cw', 's-d', (r) => r.Cw]], 'coefficient', h.T, (v) => v.toFixed(2))}</div>
      <div class="card"><h2>Areas</h2>${cf(rs, [['Waterplane Awp', 's-a', (r) => r.Awp], ['Wetted surface S', 's-b', (r) => r.WSA]], 'area (m²)', h.T, t0)}</div></div>
    <div class="card"><h2>Table <small>level keel, ρ ${h.rho} t/m³</small></h2><div class="tw" data-label="Curves of form table"><table class="t"><thead><tr><th class="n">T (m)</th><th class="n">∇ (m³)</th><th class="n">Δ (t)</th><th class="n">LCB ⊗ (m)</th><th class="n">KB</th><th class="n">LCF ⊗</th><th class="n">Awp (m²)</th><th class="n">BMt</th><th class="n">KMt</th><th class="n">BML</th><th class="n">TPC</th><th class="n">MCT</th><th class="n">Cb</th><th class="n">Cm</th><th class="n">Cp</th><th class="n">Cw</th><th class="n">S (m²)</th></tr></thead>
      <tbody>${rs.map((r) => `<tr${Math.abs(r.Tm - h.T) < 1e-6 ? ' class="sel"' : ''}><td class="n">${r.Tm.toFixed(3)}</td><td class="n">${t0(r.vol)}</td><td class="n">${t0(r.disp)}</td><td class="n">${(r.LCB - mid).toFixed(3)}</td><td class="n">${r.KB.toFixed(3)}</td><td class="n">${(r.LCF - mid).toFixed(3)}</td><td class="n">${r.Awp.toFixed(1)}</td><td class="n">${r.BMt.toFixed(3)}</td><td class="n">${r.KMt.toFixed(3)}</td><td class="n">${r.BML.toFixed(1)}</td><td class="n">${r.TPC.toFixed(3)}</td><td class="n">${r.MCT.toFixed(2)}</td><td class="n">${r.Cb.toFixed(4)}</td><td class="n">${r.Cm.toFixed(4)}</td><td class="n">${r.Cp.toFixed(4)}</td><td class="n">${r.Cw.toFixed(4)}</td><td class="n">${r.WSA.toFixed(1)}</td></tr>`).join('')}</tbody></table></div><p class="fine">LCB and LCF from midships, positive forward. Coefficients use L and the moulded B; Cm uses the section at midships (L/2).</p></div>
    <div class="card"><h2>Bonjean curves</h2>${bonjeanDrawing(h)}<p class="fine">Each curve gives the immersed area of that section up to any height; read across at a trimmed or hogged waterline to get the true displacement. Hover a curve for its values.</p></div>
    <div class="card"><h2>Sectional-area curve</h2>${xyChart(sacs, { label: 'Sectional area curves at three draughts', xLabel: 'x from AP (m)', yLabel: 'section area (m²)', yMin: 0, h: 260, vlines: [{ x: mid, label: '⊗', cls: 'ref' }] })}<p class="fine">The area under the curve is the volume; its centroid is the LCB. A long flat middle means parallel middle body; the shape of the ends drives wave resistance.</p></div>`;
  (app as HTMLElement & { _rs?: Hydro[] })._rs = rs;
}

export function init() {
  const app = $('#app');
  render(); bindHead(app, () => { st.top = 0; render(); });
  app.addEventListener('change', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('[data-range]'); if (!f) return;
    const n = Number((f.elements.namedItem('n') as HTMLInputElement).value), top = Number((f.elements.namedItem('top') as HTMLInputElement).value);
    st.n = Math.min(80, Math.max(6, Math.round(n) || 24)); st.top = top > 0 ? Math.min(top, Math.max(...eng().g.deck)) : 0; render();
  });
  app.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('[data-csv]')) return;
    const h = active(), rs = (app as HTMLElement & { _rs?: Hydro[] })._rs!, mid = h.L / 2;
    download(`${slug(h.name)}-curves-of-form.csv`, toCSV([['T_m', 'vol_m3', 'disp_t', 'LCB_from_mid_m', 'KB_m', 'LCF_from_mid_m', 'Awp_m2', 'BMt_m', 'KMt_m', 'BML_m', 'KML_m', 'TPC_t_cm', 'MCT_tm_cm', 'Cb', 'Cm', 'Cp', 'Cw', 'WSA_m2'],
      ...rs.map((r) => [r.Tm, r.vol, r.disp, r.LCB - mid, r.KB, r.LCF - mid, r.Awp, r.BMt, r.KMt, r.BML, r.KML, r.TPC, r.MCT, r.Cb, r.Cm, r.Cp, r.Cw, r.WSA])]), 'text/csv');
  });
}
