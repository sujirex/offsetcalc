/** Hydrostatics at any draught and trim, free-trim equilibrium, and the hand Simpson sheet compared with the spline result. */
import { hydro, equilibrium, sac, type Hydro } from '../../lib/hydro';
import { simpsonSheet, simpsonVolume, toCSV } from '../../lib/tools';
import { particularsSchematic, simpsonPicture } from '../../lib/draw/lines';
import { xyChart } from '../../lib/draw/xy';
import { esc } from '../../lib/fmt';
import { $, download, slug, toast } from '../ui';
import { active, eng, head, bindHead, problems, loadCase } from '../store';

const st = { mode: 'draft' as 'draft' | 'load', Ta: NaN, Tf: NaN, disp: NaN, LCG: NaN };
const n3 = (v: number) => v.toFixed(3), n2 = (v: number) => v.toFixed(2), n4 = (v: number) => v.toFixed(4);
const t0 = (v: number) => Math.round(v).toLocaleString('en-US');

export function rowsOf(r: Hydro, L: number, KG?: number): [string, string, string, string?][] {
  const mid = L / 2, fa = (x: number) => `${n3(x)} m from AP · ${x >= mid ? n3(x - mid) + ' fwd' : n3(mid - x) + ' aft'} of ⊗`;
  const rows: [string, string, string, string?][] = [
    ['Draught aft Ta / forward Tf', `${n3(r.Ta)} / ${n3(r.Tf)} m`, 'at the perpendiculars'],
    ['Mean draught Tm · trim', `${n3(r.Tm)} m · ${r.trim >= 0 ? '' : '−'}${n3(Math.abs(r.trim))} m ${r.trim > 1e-6 ? 'by the stern' : r.trim < -1e-6 ? 'by the head' : 'level'}`, 'trim = Ta − Tf'],
    ['Volume of displacement ∇', `${r.vol >= 1000 ? t0(r.vol) : r.vol.toFixed(2)} m³`, 'moulded, no shell or appendages'],
    ['Displacement Δ', `${r.disp >= 1000 ? t0(r.disp) : r.disp.toFixed(2)} t`, 'Δ = ρ ∇'],
    ['LCB', fa(r.LCB), 'centroid of ∇'],
    ['KB', `${n3(r.KB)} m`, 'vertical centre of buoyancy'],
    ['Waterplane area Awp', `${n2(r.Awp)} m²`, ''],
    ['LCF', fa(r.LCF), 'centroid of the waterplane'],
    ['Transverse BMt = I_T / ∇', `${n3(r.BMt)} m`, `I_T ${t0(r.IT)} m⁴`],
    ['Longitudinal BML = I_L / ∇', `${n2(r.BML)} m`, `I_L ${t0(r.IL)} m⁴ about F`],
    ['KMt · KML', `${n3(r.KMt)} · ${n2(r.KML)} m`, 'KM = KB + BM'],
    ['TPC', `${n3(r.TPC)} t/cm`, 'tonnes per cm immersion = ρ Awp / 100'],
    ['MCT 1 cm', `${n2(r.MCT)} t·m/cm`, 'moment to change trim 1 cm ≈ Δ·BML / 100L'],
    ['Wetted surface S', `${n2(r.WSA)} m²`, 'surface integral, bare hull'],
    ['Cb · Cm · Cp', `${n4(r.Cb)} · ${n4(r.Cm)} · ${n4(r.Cp)}`, 'on L, B and Tm'],
    ['Cw · Cvp', `${n4(r.Cw)} · ${n4(r.Cvp)}`, 'Cvp = Cb / Cw'],
    ['Midship area Am', `${n3(r.Am)} m²`, ''],
    ['Lwl · Bwl', `${n2(r.Lwl)} · ${n3(r.Bwl)} m`, 'at this waterline'],
  ];
  if (KG != null) rows.push(['GMt (solid, before free surface)', `${n3(r.KMt - KG)} m`, `KG ${n3(KG)} m`]);
  return rows;
}

function render() {
  const h = active(), app = $('#app'), p = problems(h);
  if (p.length) { app.innerHTML = head('Hydrostatics', '') + `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  const e = eng(h), lc = loadCase(h);
  if (!isFinite(st.Ta)) { st.Ta = h.T; st.Tf = h.T; }
  if (!isFinite(st.disp)) { st.disp = lc.disp; st.LCG = lc.LCG; }
  let r: Hydro, eqNote = '';
  const dMax = hydro(e, Math.min(...e.g.deck) * 0.97).disp;
  if (st.mode === 'load' && st.disp >= dMax) { st.disp = lc.disp; toast(`Displacement must stay below about ${t0(dMax)} t, where the deck goes under`); }
  if (st.mode === 'load') { const q = equilibrium(e, st.disp, st.LCG); r = q; eqNote = q.converged ? `Equilibrium found in ${q.iterations} trim iterations: LCB = LCG to ${(Math.abs(q.LCB - st.LCG) * 1000).toFixed(1)} mm.` : 'Did not converge — check that the displacement fits within the depth.'; st.Ta = r.Ta; st.Tf = r.Tf; }
  else r = hydro(e, st.Ta, st.Tf);
  // hand method at the offset waterline nearest the mean draught
  const j = h.z.reduce((b, z, i) => (Math.abs(z - r.Tm) < Math.abs(h.z[b] - r.Tm) ? i : b), 0);
  const sh = simpsonSheet(h, j), sv = simpsonVolume(h, j), rz = hydro(e, h.z[j]);
  const dev = (a: number, b: number) => `${(((a - b) / b) * 100).toFixed(2)} %`;
  const curve = sac(e, r.Ta, r.Tf);
  const sacChart = xyChart([{ label: 'Sectional area', cls: 's-a', pts: curve }], { label: 'Sectional area curve at this waterline', xLabel: 'x from AP (m)', yLabel: 'area (m²)', yMin: 0, h: 240,
    vlines: [{ x: r.LCB, label: 'LCB', cls: 'ref' }, { x: h.L / 2, label: '', cls: 'ref' }], tip: (x) => { const c = curve.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a)); return `x ${c[0].toFixed(2)} m\nA ${c[1].toFixed(3)} m²\nA/Am ${(c[1] / (r.Am || 1)).toFixed(3)}`; } });
  const rows = rowsOf(r, h.L, h.load.KG);
  app.innerHTML = `${head('Hydrostatics', 'All particulars at any waterline — level, trimmed, or found from a displacement and LCG (free trim). The hull is a monotone spline surface through your offsets; integration is Simpson’s rule on eight sub-intervals per station.', '<button type="button" class="btn" data-csv>CSV</button>')}
    <form class="card" data-cond novalidate><h2>Condition</h2>
      <div class="seg-btns" role="group" aria-label="Condition from"><button type="button" class="btn sm" data-mode="draft" aria-pressed="${st.mode === 'draft'}">Draughts</button><button type="button" class="btn sm" data-mode="load" aria-pressed="${st.mode === 'load'}">Displacement + LCG</button></div>
      <div class="fgrid" style="margin-top:10px">${st.mode === 'draft'
        ? `<label><span>Draught aft Ta</span><input name="Ta" type="number" step="0.01" value="${+st.Ta.toFixed(4)}" /><small>m at AP</small></label><label><span>Draught forward Tf</span><input name="Tf" type="number" step="0.01" value="${+st.Tf.toFixed(4)}" /><small>m at FP</small></label>`
        : `<label><span>Displacement Δ</span><input name="disp" type="number" step="1" value="${+st.disp.toFixed(2)}" /><small>t (design: ${t0(lc.dDesign)})</small></label><label><span>LCG from AP</span><input name="LCG" type="number" step="0.01" value="${+st.LCG.toFixed(3)}" /><small>m (⊗ = ${n3(h.L / 2)})</small></label>`}</div>
      ${eqNote ? `<p class="fine">${esc(eqNote)}</p>` : ''}
      <div class="grid g4" style="margin-top:10px"><div class="kpi"><span>Displacement</span><strong>${t0(r.disp)} t</strong><small>∇ ${t0(r.vol)} m³ · ρ ${h.rho}</small></div><div class="kpi"><span>KMt</span><strong>${n3(r.KMt)} m</strong><small>KB ${n3(r.KB)} + BMt ${n3(r.BMt)}</small></div>
      <div class="kpi"><span>TPC · MCT</span><strong>${r.TPC.toFixed(2)}</strong><small>t/cm · MCT ${n2(r.MCT)} t·m/cm</small></div><div class="kpi"><span>Cb</span><strong>${r.Cb.toFixed(4)}</strong><small>Cp ${r.Cp.toFixed(4)} · Cw ${r.Cw.toFixed(4)}</small></div></div></form>
      <div class="card"><h2>Particulars on the profile</h2>${particularsSchematic(h, e.g, r, h.load.KG, 960)}<p class="fine">B centre of buoyancy, Mt transverse metacentre, F centre of flotation, G centre of gravity from the stability loading.</p></div>
    <div class="card"><h2>Hydrostatic particulars</h2><div class="tw"><table class="t"><thead><tr><th scope="col">Quantity</th><th scope="col" class="n">Value</th><th scope="col">Note</th></tr></thead><tbody>${rows.map(([a, b, c]) => `<tr><td>${a}</td><td class="n">${b}</td><td class="muted">${c}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>Sectional area curve</h2>${sacChart}</div>
    <div class="card"><h2>Hand check: Simpson’s rules on the offsets <small>WL ${h.z[j]} m, the offset waterline nearest Tm</small></h2>
      ${simpsonPicture(sh.rows.map((x) => x.x), sh.rows.map((x) => x.y), sh.rows.map((x) => x.sm), `half-breadths at WL ${h.z[j]} m`)}
      <div class="tw"><table class="t"><thead><tr><th>Stn</th><th class="n">x (m)</th><th class="n">y (m)</th><th class="n">${sh.uniform ? 'SM' : 'weight w (m)'}</th><th class="n">f(A) = y·SM</th><th class="n">lever x</th><th class="n">f(M) = f(A)·x</th><th class="n">y³·SM</th></tr></thead>
      <tbody>${sh.rows.map((x) => { const f = sh.uniform ? x.sm! : x.w; return `<tr><td>${esc(x.label)}</td><td class="n">${n3(x.x)}</td><td class="n">${n3(x.y)}</td><td class="n">${sh.uniform ? x.sm : n3(x.w)}</td><td class="n">${n3(x.y * f)}</td><td class="n">${n3(x.x)}</td><td class="n">${n2(x.y * f * x.x)}</td><td class="n">${n2(x.y ** 3 * f)}</td></tr>`; }).join('')}
      <tr><td colspan="4"><b>Σ</b>${sh.uniform ? ` · h = ${n3(sh.h)} m, multiply by h/3` : ''}</td><td class="n"><b>${n3(sh.uniform ? (sh.sA * 3) / sh.h : sh.sA)}</b></td><td></td><td class="n"><b>${n2(sh.uniform ? (sh.sM * 3) / sh.h : sh.sM)}</b></td><td class="n"><b>${n2(sh.uniform ? (sh.sI * 3) / sh.h : sh.sI)}</b></td></tr></tbody></table></div>
      <div class="tw" style="margin-top:10px"><table class="t"><thead><tr><th>Result at WL ${h.z[j]} m</th><th class="n">Simpson on offsets</th><th class="n">Spline engine</th><th class="n">Difference</th></tr></thead><tbody>
        <tr><td>Awp = 2 · Σ f(A) · h/3</td><td class="n">${n2(sh.Awp)} m²</td><td class="n">${n2(rz.Awp)} m²</td><td class="n">${dev(sh.Awp, rz.Awp)}</td></tr>
        <tr><td>LCF = Σ f(M) / Σ f(A)</td><td class="n">${n3(sh.LCF)} m</td><td class="n">${n3(rz.LCF)} m</td><td class="n">${n3(sh.LCF - rz.LCF)} m</td></tr>
        <tr><td>I_T = ⅔ · Σ y³·SM · h/3</td><td class="n">${t0(sh.IT)} m⁴</td><td class="n">${t0(rz.IT)} m⁴</td><td class="n">${dev(sh.IT, rz.IT)}</td></tr>
        <tr><td>∇ (sections by Simpson up the WLs, then along)</td><td class="n">${n2(sv.V)} m³</td><td class="n">${n2(rz.vol)} m³</td><td class="n">${dev(sv.V, rz.vol)}</td></tr>
        <tr><td>LCB</td><td class="n">${n3(sv.LCB)} m</td><td class="n">${n3(rz.LCB)} m</td><td class="n">${n3(sv.LCB - rz.LCB)} m</td></tr></tbody></table></div>
      <p class="fine">${sh.uniform ? 'Equal spacing with an odd number of ordinates: the textbook multipliers 1-4-2-4-…-4-1 apply.' : 'Spacing is uneven or the count is even, so each pair of intervals uses the general parabolic weights (shown in metres); a final odd interval uses the parabola through the last three points.'} The hand method uses only the tabulated points; the engine integrates the faired surface between them, which matters most at the ends and the bilge.</p></div>`;
  (app as HTMLElement & { _r?: Hydro })._r = r;
}

export function init() {
  const app = $('#app');
  render(); bindHead(app, () => { st.Ta = NaN; st.disp = NaN; render(); });
  app.addEventListener('change', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('[data-cond]'); if (!f) return;
    const v = (n: string) => Number((f.elements.namedItem(n) as HTMLInputElement | null)?.value);
    if (st.mode === 'draft') { const a = v('Ta'), b = v('Tf'); if (a > 0 && b > 0) { st.Ta = a; st.Tf = b; } else toast('Draughts must be positive'); }
    else { const d = v('disp'), l = v('LCG'); if (d > 0 && isFinite(l)) { st.disp = d; st.LCG = l; } else toast('Enter a positive displacement'); }
    render();
  });
  app.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.mode) { st.mode = b.dataset.mode as 'draft' | 'load'; render(); }
    if (b.matches('[data-csv]')) { const h = active(), r = (app as HTMLElement & { _r?: Hydro })._r!; download(`${slug(h.name)}-hydrostatics.csv`, toCSV([['quantity', 'value', 'note'], ...rowsOf(r, h.L, h.load.KG).map(([a, b, c]) => [a, b, c])]), 'text/csv'); }
  });
}
