/** Dashboard: active hull at design draught, body plan, quick links, live validation against closed-form and published hulls. */
import { hydro, engine } from '../../lib/hydro';
import { makeKN } from '../../lib/stab';
import { bodyPlan } from '../../lib/draw/lines';
import { wigley, box, series60 } from '../../lib/samples';
import { esc } from '../../lib/fmt';
import { $ } from '../ui';
import { active, eng, head, bindHead, problems } from '../store';

const n3 = (v: number) => v.toFixed(3), t0 = (v: number) => Math.round(v).toLocaleString('en-US');

function validation() {
  const rows: [string, string, number, number, number][] = [];
  const w = wigley(), rw = hydro(engine(w), w.T);
  rows.push(['Wigley', 'Cb', rw.Cb, 4 / 9, 4], ['Wigley', 'Cw', rw.Cw, 2 / 3, 4], ['Wigley', 'KB (m)', rw.KB, (5 * w.T) / 8, 4], ['Wigley', 'BMt (m)', rw.BMt, (3 * w.B ** 2) / (35 * w.T), 4]);
  const b = box(), eb = engine(b), rb = hydro(eb, b.T), kn = makeKN(eb)(20, rb.vol).KN, p = (20 * Math.PI) / 180;
  rows.push(['Box barge', 'BMt (m)', rb.BMt, b.B ** 2 / (12 * b.T), 4], ['Box barge', 'BML (m)', rb.BML, b.L ** 2 / (12 * b.T), 3], ['Box barge', 'KN at 20° (m)', kn, Math.sin(p) * (rb.KMt + 0.5 * rb.BMt * Math.tan(p) ** 2), 4]);
  const s = series60(), rs = hydro(engine(s), s.T);
  rows.push(['Series 60 Cb 0.60', 'Cb', rs.Cb, 0.6, 3], ['Series 60 Cb 0.60', 'Cp', rs.Cp, 0.614, 3], ['Series 60 Cb 0.60', 'Cm', rs.Cm, 0.977, 3], ['Series 60 Cb 0.60', 'LCB (% L, + fwd of ⊗)', ((rs.LCB - s.L / 2) / s.L) * 100, -1.5, 2]);
  return `<div class="tw"><table class="t valid"><thead><tr><th>Hull</th><th>Quantity</th><th class="n">OffsetCalc</th><th class="n">Reference</th><th class="n">Difference</th></tr></thead><tbody>${rows.map(([h, q, v, r, d]) => {
    const pctL = q.startsWith('LCB'), rel = pctL ? Math.abs(v - r) : Math.abs((v - r) / r) * 100; return `<tr><td>${h}</td><td>${q}</td><td class="n">${v.toFixed(d)}</td><td class="n">${r.toFixed(d)}</td><td class="n ${rel < 0.5 ? 'ok' : 'off'}">${rel < 0.005 ? '< 0.01 %' : rel.toFixed(2) + (pctL ? ' % L' : ' %')}</td></tr>`; }).join('')}</tbody></table></div>`;
}

function render() {
  const h = active(), app = $('#app'), p = problems(h);
  const card = (href: string, t: string, s: string) => `<a href="${href}"><b>${t}</b><span>${s}</span></a>`;
  let top = '';
  if (p.length) top = `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`;
  else {
    const e = eng(h), r = hydro(e, h.T), GM = r.KMt - h.load.KG;
    top = `<div class="grid g4">
      <div class="kpi"><span>Displacement at T ${h.T} m</span><strong>${t0(r.disp)} t</strong><small>∇ ${t0(r.vol)} m³ · ρ ${h.rho}</small></div>
      <div class="kpi"><span>Block coefficient</span><strong>${r.Cb.toFixed(4)}</strong><small>Cp ${r.Cp.toFixed(3)} · Cm ${r.Cm.toFixed(3)} · Cw ${r.Cw.toFixed(3)}</small></div>
      <div class="kpi"><span>KMt</span><strong>${n3(r.KMt)} m</strong><small>KB ${n3(r.KB)} · BMt ${n3(r.BMt)} · GM ${n3(GM)} at KG ${h.load.KG}</small></div>
      <div class="kpi"><span>TPC · MCT</span><strong>${r.TPC.toFixed(2)}</strong><small>t/cm · MCT ${r.MCT.toFixed(1)} t·m/cm · LCB ${(r.LCB - h.L / 2 >= 0 ? '+' : '') + (r.LCB - h.L / 2).toFixed(2)} m</small></div></div>
      <div class="grid g21"><div class="card"><h2>${esc(h.name)} <small>${h.L} × ${h.B} × ${h.D} m · ${h.x.length} stations × ${h.z.length} waterlines</small></h2>${bodyPlan(h, e.g, { wls: h.z, buttocks: [], T: h.T, dots: true })}</div>
      <div class="card"><h2>Work on this hull</h2><div class="feat" style="grid-template-columns:1fr">${card('/offsets/', 'Offset table', 'Edit, paste from Excel, import CSV, mm or m')}${card('/hydrostatics/', 'Hydrostatics', 'Any draught and trim · free-trim equilibrium · Simpson sheet')}${card('/stability/', 'Intact stability', 'GZ, cross curves, IMO 2008 IS Code criteria')}${card('/lines/', 'Lines plan', 'Body plan, profile, half-breadth · DXF')}${card('/3d/', '3D hull', 'WebGL view · STL and OBJ export')}</div></div></div>`;
  }
  app.innerHTML = `${head('OffsetCalc', 'From a table of offsets to hydrostatics, curves of form, Bonjean curves, large-angle stability with IMO criteria, a faired lines plan and a 3D hull — calculated in your browser, with every method shown and checked.')}
    ${top}
    <div class="card"><h2>How a table of numbers becomes a ship</h2><div data-flow></div></div>
    <div class="card"><h2>Validation, computed live</h2><p class="fine">The same engine run on hulls whose answers are known: two closed-form shapes and the Series 60 parent from the published offsets (Todd 1963). Series 60 differences come from the published table itself — its offsets reproduce the stated coefficients to within the rounding of three-figure data.</p>${validation()}</div>
    <div class="card"><h2>Everything in OffsetCalc</h2><div class="feat">
      ${card('/offsets/', 'Offset table editor', 'Uneven stations, half stations, empty cells, deck heights, paste blocks, CSV import and export')}
      ${card('/fairness/', 'Fairness check', 'Residual heat map, suggested values, inflexion count and curvature plots')}
      ${card('/hydrostatics/', 'Hydrostatics', 'Δ, ∇, LCB, KB, LCF, BMt, BML, KM, TPC, MCT, wetted surface, coefficients — level or trimmed')}
      ${card('/curves/', 'Curves of form', 'Table and charts over a draught range, Bonjean curves on the profile, sectional-area curves')}
      ${card('/stability/', 'Stability', 'KN by direct integration, GZ curve, free surface, downflooding, cross curves, IS Code 2.2')}
      ${card('/lines/', 'Lines plan', 'Three views from one faired surface, buttocks and diagonals, DXF R12 for CAD')}
      ${card('/3d/', '3D', 'Shaded hull, underwater colour, stations, waterlines, STL/OBJ/PNG')}
      ${card('/projects/', 'Projects', 'Several hulls, reference hulls, JSON backup and restore, v1 import')}
      ${card('/guide/', 'Guide', 'Methods, formulas, sign conventions, validation and references')}</div></div>`;
  const flow = $('[data-flow]');
  if (flow) flow.innerHTML = FLOW;
}
const FLOW = `<svg viewBox="0 0 960 170" class="chart flow" role="img" aria-label="Offsets, then spline surface, then integration, then results">
  <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah" /></marker></defs>
  ${[['Offset table', 'y at (x, z), gaps allowed', 10], ['Fairing spline', 'monotone PCHIP, both ways', 200], ['Dense grid', '8 parts per interval', 390], ['Integration', 'Simpson + exact strips', 580], ['Results', 'hydrostatics · GZ · lines · 3D', 770]]
    .map(([t, s, x], i) => `<rect x="${x}" y="40" width="180" height="76" rx="12" class="bx${i === 4 ? ' k' : ''}" /><text x="${+x + 90}" y="72" text-anchor="middle">${t}</text><text x="${+x + 90}" y="94" text-anchor="middle" class="sm">${s}</text>${i < 4 ? `<path d="M${+x + 182},78 H${+x + 198}" class="ar" />` : ''}`).join('')}
  <text x="480" y="150" text-anchor="middle" class="sm">The spline passes through every offset and never overshoots, so breadths stay positive and flat sides stay flat.</text></svg>`;

export function init() { const app = $('#app'); render(); bindHead(app, render); }
