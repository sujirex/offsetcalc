/** Fairness check: leave-one-out residuals as a heat map, worst offsets with a suggested value, waterline curvature. */
import type { Hull } from '../../lib/model';
import { fairness, inflexions } from '../../lib/tools';
import { surface } from '../../lib/geom';
import { xyChart } from '../../lib/draw/xy';
import { esc } from '../../lib/fmt';
import { $, toast } from '../ui';
import { active, head, bindHead, problems, upsert } from '../store';

let wlSel = -1;
function render() {
  const h = active(), app = $('#app'), p = problems(h);
  if (p.length) { app.innerHTML = head('Fairness check', '') + `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  const fc = fairness(h), tol = Math.max(0.002, h.B * 0.004);
  const byKey = new Map(fc.map((c) => [`${c.i},${c.j}`, c]));
  const worst = fc.filter((c) => c.along != null).sort((a, b) => b.score - a.score).slice(0, 12);
  const bad = fc.filter((c) => c.score > tol).length, inf = inflexions(h);
  if (wlSel < 0 || wlSel >= h.z.length) wlSel = h.z.reduce((b, z, j) => (Math.abs(z - h.T) < Math.abs(h.z[b] - h.T) ? j : b), 0);
  const col = (r: number | null) => { if (r == null) return 'background:var(--plate)'; const a = Math.min(1, Math.abs(r) / (5 * tol)); return `background:color-mix(in srgb, ${r > 0 ? 'var(--c2)' : 'var(--c1)'} ${Math.round(a * 85)}%, var(--card))`; };
  const heat = `<div class="heat" style="grid-template-columns:56px repeat(${h.x.length}, minmax(30px,1fr))" role="img" aria-label="Heat map of fairness residuals by station and waterline; the largest are listed in the table below">
    <div class="hh">WL \\ Stn</div>${h.labels.map((l) => `<div class="hh">${esc(l)}</div>`).join('')}
    ${h.z.slice().reverse().map((z, jr) => { const j = h.z.length - 1 - jr; return `<div class="hh">${z}</div>${h.x.map((_, i) => { const c = byKey.get(`${i},${j}`); const r = c?.along ?? null; return `<div class="hc" style="${col(r)}" data-tip="${esc(`Stn ${h.labels[i]}, WL ${z} m\n${c ? `offset ${h.hb[i][j]} m\nresidual along WL ${r == null ? '—' : (r * 1000).toFixed(0) + ' mm'}\nresidual up the station ${c.across == null ? '—' : (c.across * 1000).toFixed(0) + ' mm'}` : 'no offset'}`)}">${r == null ? '' : Math.abs(r * 1000) >= 1 ? Math.round(r * 1000) : '·'}</div>`; }).join('')}`; }).join('')}</div>`;
  // waterline curve and its curvature
  const f = surface(h), j = wlSel, z = h.z[j], xs = Array.from({ length: 241 }, (_, k) => h.x[0] + ((h.x[h.x.length - 1] - h.x[0]) * k) / 240);
  const ys = xs.map((x) => f(x, z)), dx = xs[1] - xs[0];
  const curv = xs.slice(1, -1).map((x, k) => [x, (ys[k + 2] - 2 * ys[k + 1] + ys[k]) / dx ** 2] as [number, number]);
  const pts = h.x.map((x, i) => ({ x, y: h.hb[i][j] })).filter((q) => q.y != null) as { x: number; y: number }[];
  app.innerHTML = `${head('Fairness check', 'A fair line has no bumps, flats or reverse curves that the designer did not intend. Each offset is compared with a cubic through its neighbours along the waterline; the difference (residual) shows where the table disagrees with itself — usually a misread or mistyped value.')}
    <div class="grid g4"><div class="kpi ${bad ? 'warn' : 'good'}"><span>Offsets over tolerance</span><strong>${bad}</strong><small>of ${fc.length} · tolerance ${(tol * 1000).toFixed(0)} mm (0.4 % of B)</small></div>
      <div class="kpi"><span>Worst residual</span><strong>${worst[0] ? (worst[0].score * 1000).toFixed(0) + ' mm' : '—'}</strong><small>${worst[0] ? `Stn ${esc(h.labels[worst[0].i])}, WL ${h.z[worst[0].j]}` : ''}</small></div>
      <div class="kpi"><span>Waterlines with &gt; 1 inflexion</span><strong>${inf.filter((q) => q.inflexions > 1).length}</strong><small>of ${inf.length}</small></div>
      <div class="kpi"><span>Grid</span><strong>${h.x.length} × ${h.z.length}</strong><small>stations × waterlines</small></div></div>
    <div class="card"><h2>Residual heat map <small>mm · blue = offset low, orange = offset high</small></h2><div class="tw scroll-x" data-label="Residual heat map"><div style="min-width:${Math.max(480, 60 + h.x.length * 34)}px">${heat}</div></div><p class="fine">End stations and the first and last offset of each waterline have no neighbour on one side and are not scored. A single strong cell in an otherwise pale row is the classic typing error; a band across several stations is more likely a real feature such as a knuckle or the end of parallel middle body.</p></div>
    <div class="grid g21"><div class="card"><h2>Largest residuals</h2><div class="tw"><table class="t"><thead><tr><th>Stn</th><th class="n">WL (m)</th><th class="n">Offset</th><th class="n">Smooth value</th><th class="n">Residual</th><th><span class="sr-only">Action</span></th></tr></thead><tbody>
      ${worst.map((c) => { const v = h.hb[c.i][c.j]!, s = v - c.along!; return `<tr${c.score > tol ? ' class="crit"' : ''}><td>${esc(h.labels[c.i])}</td><td class="n">${h.z[c.j]}</td><td class="n">${v.toFixed(3)}</td><td class="n">${s.toFixed(3)}</td><td class="n">${(c.along! * 1000).toFixed(0)} mm</td><td>${c.score > tol ? `<button type="button" class="btn sm" data-fix="${c.i},${c.j},${s.toFixed(4)}">Use ${s.toFixed(3)}</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="fine">“Use” replaces the offset with the smooth value. Check against the drawing first — a residual can also mean the shape really changes there.</p></div>
      <div class="card"><h2>Inflexions per waterline</h2><div class="tw"><table class="t"><thead><tr><th class="n">WL (m)</th><th class="n">Inflexions</th><th><span class="sr-only">Plot</span></th></tr></thead><tbody>${inf.map((q, k) => `<tr${k === wlSel ? ' class="sel"' : ''}><td class="n">${q.z}</td><td class="n">${q.inflexions}</td><td><button type="button" class="btn sm" data-wl="${k}">Plot</button></td></tr>`).join('')}</tbody></table></div><p class="fine">Count of curvature sign changes through the tabulated points. One is normal near a bulb or a hollow entrance; more usually means an unfair point.</p></div></div>
    <div class="card"><h2>Waterline ${z} m — half-breadth and curvature</h2>${xyChart([{ label: 'Spline waterline', cls: 's-a', pts: xs.map((x, k) => [x, ys[k]]) }], { label: `Half-breadth along waterline ${z} m`, xLabel: 'x from AP (m)', yLabel: 'half-breadth (m)', yMin: 0, h: 230, points: pts.map((q) => ({ x: q.x, y: q.y, label: '' })) })}
      ${xyChart([{ label: 'Curvature y″', cls: 's-b', pts: curv }], { label: `Curvature of waterline ${z} m`, xLabel: 'x from AP (m)', yLabel: 'y″ (1/m)', h: 200, hlines: [{ y: 0, label: '', cls: 'ref' }] })}
      <p class="fine">The spline passes through every offset. Steps or spikes in the curvature line show where the offsets force a sudden change of shape.</p></div>`;
}

export function init() {
  const app = $('#app');
  render(); bindHead(app, () => { wlSel = -1; render(); });
  app.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.wl) { wlSel = +b.dataset.wl; render(); }
    if (b.dataset.fix) { const [i, j, v] = b.dataset.fix.split(',').map(Number); const h: Hull = active(); const old = h.hb[i][j]; h.hb[i][j] = v; upsert(h); toast(`Stn ${h.labels[i]}, WL ${h.z[j]}: ${old} → ${v}`); render(); }
  });
}
