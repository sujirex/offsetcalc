/** Intact stability: free-trim equilibrium, KN/GZ by direct integration of the heeled hull, IMO IS Code 2008 criteria, cross curves. */
import { hydro, type Hydro } from '../../lib/hydro';
import { gzCurve, makeKN, type KNPoint, type GZResult } from '../../lib/stab';
import { heelSchematic } from '../../lib/draw/lines';
import { xyChart } from '../../lib/draw/xy';
import { toCSV } from '../../lib/tools';
import { esc } from '../../lib/fmt';
import { $, download, slug, toast } from '../ui';
import { active, eng, head, bindHead, problems, loadCase, upsert } from '../store';

const ANG = Array.from({ length: 33 }, (_, i) => i * 2.5), CROSS_ANG = [10, 20, 30, 40, 50, 60, 70, 80];
let res: { eq: Hydro & { iterations: number; converged: boolean }; kn: KNPoint[]; cc: { disp: number; T: number; KN: number[] }[] } | null = null;
let worker: Worker | null = null, heel = 30, runId = 0;
const n3 = (v: number) => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3), t0 = (v: number) => Math.round(v).toLocaleString('en-US');

function inputs() {
  const h = active(), lc = loadCase(h);
  const f = (n: string, l: string, v: number, unit: string, step = 0.01) => `<label><span>${l}</span><input name="${n}" type="number" step="${step}" value="${+v.toFixed(4)}" /><small>${unit}</small></label>`;
  return `<form class="card" data-load novalidate><h2>Loading condition</h2><div class="fgrid">
    ${f('disp', 'Displacement Δ', Math.round(lc.disp * 10) / 10, `t · design ${t0(lc.dDesign)}`, 1)}${f('KG', 'KG (solid)', lc.KG, 'm above base')}${f('LCG', 'LCG from AP', lc.LCG, `m · ⊗ ${n3(h.L / 2)}`)}
    ${f('FSC', 'Free-surface correction', lc.FSC, 'm (ΣFSM ÷ Δ)', 0.001)}${f('downflood', 'Downflooding angle θf', lc.downflood, '° (90 = none)', 0.5)}</div>
    <p class="fine">Saved with the hull. Free-surface correction raises G to the fluid KG = KG + FSC.</p></form>`;
}

function run() {
  const h = active(), lc = loadCase(h), id = ++runId;
  worker?.terminate(); worker = null;
  const e = eng(h), dMax = hydro(e, Math.min(...e.g.deck) * 0.97).disp;
  if (lc.disp >= dMax) { $('[data-out]').innerHTML = `<ul class="alerts"><li class="bad"><a><span>Displacement ${t0(lc.disp)} t puts the deck under water (about ${t0(dMax)} t reaches the lowest deck point). Reduce it or check D and the deck heights.</span></a></li></ul>`; return; }
  const dd = lc.dDesign, cross = [0.4, 0.6, 0.8, 1, 1.2].map((f) => +(dd * f).toFixed(1)).filter((d) => d < dMax);
  worker = new Worker(new URL('../stab.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (ev) => {
    if (id !== runId) return;
    const m = ev.data;
    const bar = $('[data-prog]'); if (m.progress != null && bar) bar.style.width = `${Math.round(m.progress * 100)}%`;
    if (m.error) { $('[data-out]').innerHTML = `<ul class="alerts"><li class="bad"><a><span>${esc(m.error)}</span></a></li></ul>`; }
    if (m.done) { res = m; worker?.terminate(); worker = null; out(); }
  };
  worker.postMessage({ h, disp: lc.disp, LCG: lc.LCG, angles: ANG, cross, crossAngles: CROSS_ANG });
  $('[data-out]').innerHTML = `<div class="card"><h2>Integrating the heeled hull…</h2><div class="prog"><i data-prog style="width:0%"></i></div><p class="fine">${ANG.length} heel angles at this condition and ${cross.length * CROSS_ANG.length} for the cross curves, each solved for equal displacement. Runs in a background thread.</p></div>`;
}

function out() {
  if (!res) return;
  const h = active(), lc = loadCase(h), { eq, kn, cc } = res;
  const GMt = eq.KMt - lc.KG, gz: GZResult = gzCurve(kn, lc.KG, lc.FSC, GMt, lc.downflood);
  const allPass = gz.crit.every((c) => c.pass);
  const tang = gz.GMcorr > 0 ? [{ label: `GM ${n3(gz.GMcorr)} m at 57.3°`, cls: 's-h', pts: [[0, 0], [57.3, gz.GMcorr]] as [number, number][], dash: true }] : [];
  const vl = [{ x: 30, label: '30°', cls: 'ref' }, { x: 40, label: '40°', cls: 'ref' }];
  if (lc.downflood < 90) vl.push({ x: lc.downflood, label: `θf ${lc.downflood}°`, cls: 'lim' });
  if (gz.deckEdge != null) vl.push({ x: gz.deckEdge, label: 'deck edge', cls: 'ref' });
  const gzChart = xyChart([{ label: 'GZ', cls: 's-a', pts: gz.pts.map((p) => [p.deg, p.GZ]) }, ...tang], {
    label: 'Righting lever curve GZ', xLabel: 'heel angle φ (°)', yLabel: 'GZ (m)', h: 320, xMin: 0, xMax: 80, vlines: vl,
    hlines: [{ y: 0.2, label: '0.20 m', cls: 'lim' }], points: [{ x: gz.angMax, y: gz.maxGZ, label: `max ${n3(gz.maxGZ)} m at ${gz.angMax.toFixed(1)}°` }],
    tip: (x) => { const p = gz.pts.reduce((a, b) => (Math.abs(b.deg - x) < Math.abs(a.deg - x) ? b : a)); return `φ ${p.deg}°\nKN ${n3(p.KN)} m\nGZ ${n3(p.GZ)} m`; },
  });
  const ccChart = xyChart(CROSS_ANG.map((a, i) => ({ label: `${a}°`, cls: ['s-a', 's-b', 's-c', 's-d', 's-e', 's-f', 's-g', 's-h'][i], pts: cc.map((c) => [c.disp, c.KN[i]] as [number, number]) })), {
    label: 'Cross curves of stability KN', xLabel: 'displacement (t)', yLabel: 'KN (m)', h: 300, fmtX: t0, vlines: [{ x: eq.disp, label: 'this condition', cls: 'ref' }],
  });
  const kp = kn.find((k) => k.deg === heel) ?? kn[12];
  $('[data-out]').innerHTML = `<div class="grid g4">
      <div class="kpi ${eq.converged ? '' : 'bad'}"><span>Equilibrium</span><strong>${n3(eq.Tm)} m</strong><small>Ta ${n3(eq.Ta)} · Tf ${n3(eq.Tf)} · trim ${n3(eq.trim)} m ${eq.trim > 0.0005 ? 'stern' : eq.trim < -0.0005 ? 'head' : ''}</small></div>
      <div class="kpi ${gz.GMcorr < 0.15 ? 'bad' : ''}"><span>GM (fluid)</span><strong>${n3(gz.GMcorr)} m</strong><small>KMt ${n3(eq.KMt)} − KG ${n3(lc.KG)} − FSC ${n3(lc.FSC)}</small></div>
      <div class="kpi"><span>Max GZ</span><strong>${n3(gz.maxGZ)} m</strong><small>at ${gz.angMax.toFixed(1)}° · vanishes ${gz.vanish != null ? gz.vanish.toFixed(1) + '°' : '> 80°'}</small></div>
      <div class="kpi ${allPass ? 'good' : 'bad'}"><span>IS Code 2.2</span><strong>${allPass ? 'PASS' : 'FAIL'}</strong><small>${gz.crit.filter((c) => c.pass).length} of ${gz.crit.length} general criteria</small></div></div>
    <div class="card"><h2>GZ curve</h2>${gzChart}<p class="fine">KN by direct integration of the heeled, trimmed hull up to the deck at side for each angle (equal displacement, trim held at the equilibrium value). GZ = KN − (KG + FSC)·sin φ. The dashed tangent through GM at one radian checks the initial slope.</p></div>
    <div class="grid g21"><div class="card"><h2>IMO 2008 IS Code, Part A 2.2 — general criteria</h2><ul class="crit">${gz.crit.map((c) => `<li class="${c.pass ? 'pass' : 'fail'}"><span class="ic" aria-hidden="true">${c.pass ? '✓' : '×'}</span><span>${esc(c.text)}<small>required ≥ ${c.req} ${c.unit}</small></span><b>${c.unit === '°' ? c.val.toFixed(1) : c.val.toFixed(3)} ${c.unit} <span class="sr-only">${c.pass ? 'pass' : 'fail'}</span></b></li>`).join('')}</ul>
      <p class="fine">Areas by Simpson’s rule on 0.5° steps, limited by θf where smaller. Not covered here: the severe wind and rolling (weather) criterion 2.3, which needs windage area and lever, and any ship-type rules — check those in your loading software.</p></div>
      <div class="card"><h2>Heeled midship section</h2><label class="rng"><span>Heel ${heel}°</span><input type="range" min="0" max="80" step="2.5" value="${heel}" data-heel aria-label="Heel angle" /></label>
        <div data-schem>${heelSchematic(h, eng(h).g, kp.deg, lc.KG + lc.FSC, eq.KB, eq.KMt, kp.yB, kp.zB, kp.d)}</div><p class="fine">B moves to the low side; the vertical through B and the horizontal from G meet at Z. GZ is the righting lever. Midship section shown; the calculation uses every section.</p></div></div>
    <div class="card"><h2>KN and GZ table</h2><div class="tw"><table class="t"><thead><tr><th class="n">φ (°)</th><th class="n">KN (m)</th><th class="n">(KG+FSC)·sin φ</th><th class="n">GZ (m)</th><th class="n">yB (m)</th><th class="n">zB (m)</th><th>deck edge</th></tr></thead><tbody>
      ${kn.filter((_, i) => i % 2 === 0).map((k) => { const s = (lc.KG + lc.FSC) * Math.sin((k.deg * Math.PI) / 180); return `<tr><td class="n">${k.deg}</td><td class="n">${n3(k.KN)}</td><td class="n">${n3(s)}</td><td class="n">${n3(k.KN - s)}</td><td class="n">${n3(k.yB)}</td><td class="n">${n3(k.zB)}</td><td>${k.deckImm ? 'immersed' : ''}</td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="card"><h2>Cross curves of stability</h2>${ccChart}<div class="tw" style="margin-top:8px"><table class="t"><thead><tr><th class="n">Δ (t)</th><th class="n">T (m)</th>${CROSS_ANG.map((a) => `<th class="n">KN ${a}°</th>`).join('')}</tr></thead><tbody>${cc.map((c) => `<tr><td class="n">${t0(c.disp)}</td><td class="n">${n3(c.T)}</td>${c.KN.map((v) => `<td class="n">${n3(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="fine">Level trim, measured from K at the centreline on the base line. Read KN at any displacement, then GZ = KN − KG·sin φ.</p></div>`;
  (window as unknown as { _gz?: GZResult })._gz = gz;
}

function render() {
  const h = active(), app = $('#app'), p = problems(h);
  if (p.length) { app.innerHTML = head('Intact stability', '') + `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  app.innerHTML = `${head('Intact stability', 'Righting levers from the hull itself: every section is closed to the deck, heeled, cut by the waterline that keeps the displacement, and integrated along the length. Checked against the IMO 2008 Intact Stability Code general criteria.', '<button type="button" class="btn" data-csv>CSV</button>')}${inputs()}<div data-out></div>`;
  run();
}

export function init() {
  const app = $('#app');
  render(); bindHead(app, render);
  app.addEventListener('change', (e) => {
    const t = e.target as HTMLElement, f = t.closest<HTMLFormElement>('[data-load]');
    if (f) {
      const h = active(), v = (n: string) => Number((f.elements.namedItem(n) as HTMLInputElement).value);
      const disp = v('disp'), KG = v('KG'), LCG = v('LCG'), FSC = v('FSC'), df = v('downflood');
      if (!(disp > 0) || !(KG > 0) || !isFinite(LCG) || !(FSC >= 0) || !(df > 0 && df <= 90)) { toast('Check the loading values'); return; }
      h.load = { disp: Math.abs(disp - loadCase(h).dDesign) < 0.05 && h.load.disp <= 0 ? 0 : disp, KG, LCG, FSC, downflood: df };
      upsert(h); run();
    }
  });
  app.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (!t.matches('[data-heel]') || !res) return;
    heel = +t.value; const h = active(), lc = loadCase(h), e_ = eng(h);
    const k = res.kn.find((x) => x.deg === heel) ?? makeKN(e_)(heel, res.eq.vol, res.eq.trim);
    $('[data-schem]').innerHTML = heelSchematic(h, e_.g, heel, lc.KG + lc.FSC, res.eq.KB, res.eq.KMt, k.yB, k.zB, k.d);
    const lab = t.previousElementSibling; if (lab) lab.textContent = `Heel ${heel}°`;
  });
  app.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('[data-csv]') || !res) return;
    const h = active(), lc = loadCase(h);
    download(`${slug(h.name)}-stability.csv`, toCSV([['heel_deg', 'KN_m', 'GZ_m', 'yB_m', 'zB_m'], ...res.kn.map((k) => [k.deg, k.KN, k.KN - (lc.KG + lc.FSC) * Math.sin((k.deg * Math.PI) / 180), k.yB, k.zB])]), 'text/csv');
  });
}
