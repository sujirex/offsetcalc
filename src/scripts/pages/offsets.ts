/** Offset table editor: particulars, stations, waterlines, half-breadths, deck; paste/import; live body plan. */
import type { Hull } from '../../lib/model';
import { stationLabel } from '../../lib/model';
import { grid } from '../../lib/geom';
import { bodyPlan } from '../../lib/draw/lines';
import { fairness, parseTable, tableToHull, offsetsCSV } from '../../lib/tools';
import { esc } from '../../lib/fmt';
import { $, $$, toast, openDrawer, formVals, download, slug } from '../ui';
import { active, upsert, head, bindHead, units, setUnits, problems } from '../store';

let h: Hull;
let showFair = true;
const k = () => (units() === 'mm' ? 1000 : 1);
const show = (v: number | null | undefined) => (v == null ? '' : units() === 'mm' ? String(Math.round(v * 1000)) : String(+v.toFixed(4)));
const read = (s: string): number | null | 'bad' => { const t = s.trim().replace(',', '.'); if (t === '' || t === '-') return null; const v = Number(t); return isFinite(v) ? v / k() : 'bad'; };

function particulars() {
  const f = (n: string, l: string, v: number, step = 0.01, unit = 'm') => `<label><span>${l}</span><input name="${n}" type="number" inputmode="decimal" step="${step}" value="${+v.toFixed(4)}" required /><small>${unit}</small></label>`;
  return `<form class="card" data-part novalidate><h2>Principal particulars</h2><div class="fgrid">
    <label class="wide"><span>Name</span><input name="name" type="text" value="${esc(h.name)}" maxlength="80" /></label>
    ${f('L', 'Length between perpendiculars L', h.L)}${f('B', 'Moulded beam B', h.B)}${f('D', 'Depth to deck at side D', h.D)}${f('T', 'Design draught T', h.T)}
    <label><span>Water density ρ</span><select name="rho">${[[1.025, 'Sea water 1.025'], [1.0, 'Fresh water 1.000'], [1.0125, 'Brackish 1.0125']].map(([v, l]) => `<option value="${v}"${Math.abs(h.rho - +v) < 1e-6 ? ' selected' : ''}>${l}</option>`).join('')}${[1.025, 1, 1.0125].some((v) => Math.abs(v - h.rho) < 1e-6) ? '' : `<option value="${h.rho}" selected>${h.rho}</option>`}</select><small>t/m³</small></label>
    <p class="fine wide" style="margin:0">Changing L does not move the stations. To place them from their numbers (x = n·L/N), use “Stations from numbers…” below the table.</p>
    <label class="wide"><span>Notes / source</span><input name="notes" type="text" value="${esc(h.notes)}" maxlength="400" /></label></div></form>`;
}

function table() {
  const fr = showFair ? new Map(fairness(h).map((c) => [`${c.i},${c.j}`, c])) : null;
  const tol = Math.max(0.002, h.B * 0.004);
  const cls = (i: number, j: number) => { const c = fr?.get(`${i},${j}`); if (!c || c.along == null) return ''; const a = Math.abs(c.along); return a > 4 * tol ? 'f2' : a > tol ? 'f1' : ''; };
  const tip = (i: number, j: number) => { const c = fr?.get(`${i},${j}`); return c?.along != null ? ` title="Fairness residual along the waterline ${(c.along * 1000).toFixed(0)} mm"` : ''; };
  return `<table class="otab" aria-label="Offset table: half-breadths in ${units()}">
    <thead><tr><th scope="col">Stn</th><th scope="col">x from AP</th>${h.z.map((z, j) => `<th scope="col"><input data-z="${j}" value="${show(z)}" aria-label="Waterline ${j + 1} height" inputmode="decimal" /><button type="button" class="x" data-del-z="${j}" aria-label="Remove waterline ${show(z)}">×</button></th>`).join('')}<th scope="col">Deck</th><th scope="col"><span class="sr-only">Remove</span></th></tr>
    <tr><td></td><th class="sub" scope="col">${units()}</th>${h.z.map(() => `<th class="sub" scope="col">WL ${units()}</th>`).join('')}<th class="sub">at side</th><td></td></tr></thead>
    <tbody>${h.x.map((x, i) => `<tr><th scope="row"><input class="lab" data-lab="${i}" value="${esc(h.labels[i])}" aria-label="Station ${i + 1} label" /></th>
      <td><input data-x="${i}" value="${show(x)}" aria-label="Station ${esc(h.labels[i])} x" inputmode="decimal" /></td>
      ${h.z.map((_, j) => `<td class="${cls(i, j)}${h.hb[i][j] == null ? ' emp' : ''}"${tip(i, j)}><input data-c="${i},${j}" value="${show(h.hb[i][j])}" placeholder="–" aria-label="Station ${esc(h.labels[i])}, WL ${show(h.z[j])}" inputmode="decimal" /></td>`).join('')}
      <td><input data-deck="${i}" value="${show(h.deck[i])}" placeholder="${show(h.D)}" aria-label="Deck at side, station ${esc(h.labels[i])}" inputmode="decimal" /></td>
      <td><button type="button" class="x" data-del-x="${i}" aria-label="Remove station ${esc(h.labels[i])}">×</button></td></tr>`).join('')}</tbody></table>`;
}

function preview() {
  const p = problems(h), el = $('[data-preview]');
  if (!el) return;
  if (p.length) { el.innerHTML = `<ul class="alerts">${p.map((m) => `<li class="warn"><a><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  try {
    const g = grid(h, 4, 160);
    el.innerHTML = bodyPlan(h, g, { wls: h.z, buttocks: [], T: h.T, dots: true }, 560);
  } catch (e) { el.textContent = String(e); }
}

let saveT = 0;
const commit = (full = false) => { clearTimeout(saveT); saveT = window.setTimeout(() => { upsert(h); preview(); if (full) renderTable(); }, 250); };
function renderTable() { const t = $('[data-table]'); if (t) { const sx = t.scrollLeft, sy = t.scrollTop; t.innerHTML = table(); t.scrollLeft = sx; t.scrollTop = sy; } }

function render() {
  h = structuredClone(active());
  const app = $('#app');
  app.innerHTML = `${head('Offset table', 'Half-breadths from the centreline at each station (x from the aft perpendicular) and waterline (height above base). Leave a cell empty where the section has no breadth yet; above the last value the side is taken as vertical up to the deck.', `
      <div class="seg-btns" role="group" aria-label="Units"><button type="button" class="btn sm" data-units="m" aria-pressed="${units() === 'm'}">m</button><button type="button" class="btn sm" data-units="mm" aria-pressed="${units() === 'mm'}">mm</button></div>
      <button type="button" class="btn" data-import>Import / paste</button><button type="button" class="btn" data-export>CSV</button>`)}
    <div class="grid g21">${particulars()}<div class="card"><h2>Body plan <small>live · dots are your offsets</small></h2><div data-preview></div></div></div>
    <div class="card"><h2>Offsets <small>${h.x.length} stations × ${h.z.length} waterlines · ${units()}</small></h2>
      <div class="legend-row" style="margin-bottom:8px"><label class="chk"><input type="checkbox" data-fair ${showFair ? 'checked' : ''}/> Highlight unfair offsets</label>
        <span><i style="background:color-mix(in srgb,var(--warn) 18%,transparent)"></i>residual > ${(Math.max(0.002, h.B * 0.004) * 1000).toFixed(0)} mm</span><span><i style="background:color-mix(in srgb,var(--fail) 24%,transparent)"></i>> ${(4 * Math.max(0.002, h.B * 0.004) * 1000).toFixed(0)} mm</span>
        <span class="grow"></span><button type="button" class="btn sm" data-add-x>+ Station</button><button type="button" class="btn sm" data-add-z>+ Waterline</button><button type="button" class="btn sm" data-respace>Stations from numbers…</button></div>
      <div class="tw otab-wrap" data-table data-label="Offset table">${table()}</div>
      <p class="fine">Tip: copy a block of cells from Excel or a PDF table and paste it into any cell — it fills right and down from there. Tab and Enter move between cells. Residuals compare each offset with a smooth curve through its neighbours along the waterline; see <a href="/fairness/">Fairness check</a>.</p></div>`;
  preview();
}

function onInput(e: Event) {
  const el = e.target as HTMLInputElement;
  const d = el.dataset;
  if (d.c) {
    const [i, j] = d.c.split(',').map(Number), v = read(el.value);
    if (v === 'bad') { el.setAttribute('aria-invalid', 'true'); return; }
    el.removeAttribute('aria-invalid'); h.hb[i][j] = v; el.parentElement?.classList.toggle('emp', v == null); commit();
  } else if (d.z) { const v = read(el.value); if (typeof v === 'number') { h.z[+d.z] = v; commit(); } }
  else if (d.x) { const v = read(el.value); if (typeof v === 'number') { h.x[+d.x] = v; commit(); } }
  else if (d.deck) { const v = read(el.value); if (v !== 'bad') { h.deck[+d.deck] = v; commit(); } }
  else if (d.lab) { h.labels[+d.lab] = el.value.slice(0, 8); commit(); }
}
function onPaste(e: ClipboardEvent) {
  const el = e.target as HTMLInputElement, d = el.dataset;
  const text = e.clipboardData?.getData('text') ?? '';
  if (!d.c || !/[\t\n]/.test(text)) return;
  e.preventDefault();
  const [i0, j0] = d.c.split(',').map(Number);
  const rows = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((r) => r.split('\t'));
  let n = 0;
  rows.forEach((r, a) => r.forEach((c, b) => { const i = i0 + a, j = j0 + b; if (i < h.x.length && j < h.z.length) { const v = read(c); if (v !== 'bad') { h.hb[i][j] = v; n++; } } }));
  toast(`${n} offsets pasted`); commit(true); renderTable();
}
function sortStations() {
  const o = h.x.map((_, i) => i).sort((a, b) => h.x[a] - h.x[b]);
  h.x = o.map((i) => h.x[i]); h.labels = o.map((i) => h.labels[i]); h.hb = o.map((i) => h.hb[i]); h.deck = o.map((i) => h.deck[i] ?? null);
  const oz = h.z.map((_, j) => j).sort((a, b) => h.z[a] - h.z[b]);
  h.z = oz.map((j) => h.z[j]); h.hb = h.hb.map((r) => oz.map((j) => r[j]));
}

function importDrawer() {
  openDrawer({
    title: 'Import offsets', saveLabel: 'Replace offsets',
    body: `<p class="fine">Paste a table (from Excel, CSV or a book): first row = waterline heights, first column = station. Empty cells or “-” mean no offset. Particulars (L, B, D, T) are kept.</p>
      <label><span>Table</span><textarea name="t" rows="10" spellcheck="false" placeholder="stn\t0\t0.5\t1.0\t1.5\n0\t0.40\t1.20\t1.80\t2.20\n1\t0.80\t1.90\t2.60\t3.00"></textarea></label>
      <label><span>Or open a .csv / .txt file</span><input type="file" name="file" accept=".csv,.txt,.tsv" /></label>
      <div class="fgrid"><label><span>First column is</span><select name="mode"><option value="stations">Station numbers (0 = AP … N = FP)</option><option value="metres">x in the length unit, from AP</option></select></label>
      <label><span>Station intervals N, AP to FP</span><input name="N" type="number" min="1" step="1" placeholder="largest station number" /><small>for station numbers only; x = n·L/N</small></label>
      <label><span>Values are in</span><select name="unit"><option value="1">metres</option><option value="0.001">millimetres</option><option value="0.3048">feet</option></select></label></div>`,
    onOpen: (dr) => { $('input[type=file]', dr).addEventListener('change', async (ev) => { const f = (ev.target as HTMLInputElement).files?.[0]; if (f) ($('textarea', dr) as HTMLTextAreaElement).value = await f.text(); }); },
    onSave: (form) => {
      const v = formVals(form);
      try {
        const t = parseTable(v.t);
        const nh = tableToHull(h, t, v.mode as 'stations' | 'metres', +v.unit, +v.N > 0 ? +v.N : undefined);
        const p = problems(nh); if (p.length) return p[0];
        h = nh; upsert(h); toast(`Imported ${t.xs.length} stations × ${t.z.length} waterlines`); render();
      } catch (e) { return (e as Error).message; }
    },
  });
}
function respaceDrawer() {
  openDrawer({
    title: 'Stations from numbers', saveLabel: 'Apply',
    body: `<p class="fine">Set x for every station from its station number: x = n × L ÷ N. Labels like 0, ½, 1, 9½, 10 are read as numbers.</p>
      <label><span>Number of station intervals N (AP to FP)</span><input name="N" type="number" min="1" step="1" value="${Math.max(...h.labels.map((l) => parseLab(l) ?? 0)) || 10}" /></label>`,
    onSave: (form) => {
      const N = +formVals(form).N; if (!(N > 0)) return 'N must be positive.';
      const ns = h.labels.map(parseLab); if (ns.some((n) => n == null)) return 'Every label must be a station number.';
      h.x = ns.map((n) => ((n as number) * h.L) / N); sortStations(); upsert(h); render();
    },
  });
}
const parseLab = (l: string): number | null => { const m = l.trim().match(/^(\d*)\s*([¼½¾])?$/); if (!m || (!m[1] && !m[2])) { const v = Number(l); return isFinite(v) ? v : null; } return (m[1] ? +m[1] : 0) + (m[2] === '¼' ? 0.25 : m[2] === '½' ? 0.5 : m[2] === '¾' ? 0.75 : 0); };

export function init() {
  const app = $('#app');
  render();
  bindHead(app, render);
  app.addEventListener('input', onInput);
  app.addEventListener('paste', onPaste as EventListener);
  app.addEventListener('focusout', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.x || el.dataset.z) { sortStations(); commit(true); }
  });
  app.addEventListener('keydown', (e) => {
    const el = e.target as HTMLInputElement;
    if (e.key === 'Enter' && el.dataset.c) { e.preventDefault(); const [i, j] = el.dataset.c.split(',').map(Number); ($(`[data-c="${i + (e.shiftKey ? -1 : 1)},${j}"]`) as HTMLInputElement | null)?.focus(); }
  });
  app.addEventListener('change', (e) => {
    const t = e.target as HTMLElement;
    const form = t.closest<HTMLFormElement>('[data-part]');
    if (form) {
      const v = formVals(form), num = (s: string) => Number(s);
      for (const key of ['L', 'B', 'D', 'T'] as const) if (num(v[key]) > 0) h[key] = num(v[key]);
      h.name = v.name || h.name; h.notes = v.notes; h.rho = num(v.rho) || 1.025;
      upsert(h); preview(); toast('Saved');
      const pick = $('[data-hull-pick] option:checked'); if (pick) pick.textContent = h.name;
    }
    if (t.matches('[data-fair]')) { showFair = (t as HTMLInputElement).checked; renderTable(); }
  });
  app.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (t.dataset.units) { setUnits(t.dataset.units as 'm' | 'mm'); render(); }
    else if (t.matches('[data-import]')) importDrawer();
    else if (t.matches('[data-respace]')) respaceDrawer();
    else if (t.matches('[data-export]')) download(`${slug(h.name)}-offsets.csv`, offsetsCSV(h), 'text/csv');
    else if (t.matches('[data-add-x]')) {
      const n = h.x.length, last = h.x[n - 1], step = n > 1 ? last - h.x[n - 2] : h.L / 10;
      h.x.push(last + step); h.labels.push(stationLabel((parseLab(h.labels[n - 1]) ?? n - 1) + 1)); h.hb.push(h.z.map(() => null)); h.deck.push(null);
      upsert(h); renderTable(); toast('Station added at the forward end — edit x to move it');
    } else if (t.matches('[data-add-z]')) {
      const n = h.z.length, step = n > 1 ? h.z[n - 1] - h.z[n - 2] : 1; h.z.push(+(h.z[n - 1] + step).toFixed(4)); h.hb.forEach((r) => r.push(null));
      upsert(h); renderTable(); toast('Waterline added at the top');
    } else if (t.dataset.delX != null) {
      if (h.x.length <= 3) return toast('Keep at least three stations');
      const i = +t.dataset.delX; h.x.splice(i, 1); h.labels.splice(i, 1); h.hb.splice(i, 1); h.deck.splice(i, 1); upsert(h); renderTable(); preview();
    } else if (t.dataset.delZ != null) {
      if (h.z.length <= 2) return toast('Keep at least two waterlines');
      const j = +t.dataset.delZ; h.z.splice(j, 1); h.hb.forEach((r) => r.splice(j, 1)); upsert(h); renderTable(); preview();
    }
  });
  void $$;
}
