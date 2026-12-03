/** Projects: every hull in this browser; new, duplicate, delete, JSON backup and restore, reference hulls. */
import type { Hull } from '../../lib/model';
import { blankHull, uid, now } from '../../lib/model';
import { SAMPLES } from '../../lib/samples';
import { fromV1 } from '../../lib/tools';
import { esc, date } from '../../lib/fmt';
import { $, toast, download, slug, opt } from '../ui';
import { load, save, setActive, upsert, remove, clone } from '../store';

function valid(o: any): o is Hull {
  return o && typeof o.name === 'string' && Array.isArray(o.x) && Array.isArray(o.z) && Array.isArray(o.hb) && o.hb.length === o.x.length && typeof o.L === 'number';
}
function render() {
  const d = load(), app = $('#app');
  app.innerHTML = `<div class="ph"><div><h1>Projects & import</h1><p>Hulls are kept in this browser only. Back them up as JSON to move them to another device or keep a copy.</p></div><div class="acts">
      <button type="button" class="btn primary" data-new>New hull</button><button type="button" class="btn" data-backup>Back up all</button>
      <label class="btn"><input type="file" accept=".json,application/json" data-restore hidden />Restore / import JSON</label></div></div>
    <div class="card"><h2>Hulls <small>${d.hulls.length}</small></h2><div class="tw"><table class="t"><thead><tr><th>Name</th><th class="n">L × B × T (m)</th><th class="n">Offsets</th><th>Updated</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${d.hulls.map((h) => `<tr${h.id === d.activeId ? ' class="sel"' : ''}><td><span class="nm">${esc(h.name)}</span>${h.source ? `<span class="sub">${esc(h.source)}</span>` : h.notes ? `<span class="sub">${esc(h.notes.slice(0, 110))}</span>` : ''}</td>
        <td class="n">${h.L} × ${h.B} × ${h.T}</td><td class="n">${h.x.length} × ${h.z.length}</td><td>${date(h.updatedAt)}</td>
        <td><div class="toggles"><button type="button" class="btn sm" data-open="${h.id}">Open</button><button type="button" class="btn sm" data-dup="${h.id}">Duplicate</button><button type="button" class="btn sm" data-json="${h.id}">JSON</button><button type="button" class="btn sm danger" data-del="${h.id}" aria-label="Delete ${esc(h.name)}">Delete</button></div></td></tr>`).join('')}</tbody></table></div></div>
    <div class="grid g2"><div class="card"><h2>Add a reference hull</h2><p class="fine">Published or closed-form hulls — useful for checking the calculations and for learning.</p>
      <div class="toggles"><select data-sample aria-label="Reference hull">${SAMPLES.map((s) => opt(s.key, s.title, '')).join('')}</select><button type="button" class="btn" data-add-sample>Add</button></div></div>
      <div class="card"><h2>From OffsetCalc v1</h2><p class="fine">A hull saved by the earlier version of OffsetCalc on this device is imported automatically the first time. You can also import a v1 JSON export with the Restore button.</p>
      ${localStorage.getItem('offsetcalc-hull') ? '<button type="button" class="btn" data-v1>Import the v1 hull again</button>' : '<p class="fine">No v1 hull found in this browser.</p>'}</div></div>`;
}

export function init() {
  const app = $('#app');
  render();
  app.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const d = load(), find = (id: string) => d.hulls.find((h) => h.id === id)!;
    if (b.matches('[data-new]')) { const h = blankHull(`Hull ${d.hulls.length + 1}`); upsert(h); setActive(h.id); location.href = '/offsets/'; }
    if (b.dataset.open) { setActive(b.dataset.open); location.href = '/offsets/'; }
    if (b.dataset.dup) { const h = clone(find(b.dataset.dup)); upsert(h); toast('Duplicated'); render(); }
    if (b.dataset.json) { const h = find(b.dataset.json); download(`${slug(h.name)}.offsetcalc.json`, JSON.stringify({ app: 'OffsetCalc', version: 2, hulls: [h] }, null, 1)); }
    if (b.dataset.del) { const h = find(b.dataset.del); if (d.hulls.length === 1) return toast('Keep at least one hull'); if (confirm(`Delete “${h.name}”? This cannot be undone unless you have a backup.`)) { remove(h.id); render(); } }
    if (b.matches('[data-backup]')) download(`offsetcalc-backup-${now().slice(0, 10)}.json`, JSON.stringify({ app: 'OffsetCalc', version: 2, hulls: d.hulls }, null, 1));
    if (b.matches('[data-add-sample]')) { const k = ($('[data-sample]') as HTMLSelectElement).value, s = SAMPLES.find((x) => x.key === k)!; const h = s.make(); upsert(h); setActive(h.id); toast(`Added ${h.name}`); render(); }
    if (b.matches('[data-v1]')) { try { const h = fromV1(JSON.parse(localStorage.getItem('offsetcalc-hull')!)); upsert(h); setActive(h.id); toast('Imported'); render(); } catch (err) { toast((err as Error).message); } }
  });
  app.addEventListener('change', async (e) => {
    const t = e.target as HTMLInputElement; if (!t.matches('[data-restore]') || !t.files?.[0]) return;
    try {
      const o = JSON.parse(await t.files[0].text());
      const list: unknown[] = Array.isArray(o?.hulls) ? o.hulls : o?.halfBreadths ? [fromV1(o)] : valid(o) ? [o] : [];
      const ok = list.filter(valid) as Hull[];
      if (!ok.length) throw new Error('No hulls found in that file.');
      const d = load();
      for (const h of ok) { const ex = d.hulls.find((x) => x.id === h.id); const nh = { ...blankHull(h.name), ...h, id: ex ? uid() : h.id || uid(), deck: h.deck ?? [], load: { ...blankHull().load, ...h.load } }; d.hulls.push(nh); }
      save(); toast(`Imported ${ok.length} hull${ok.length > 1 ? 's' : ''}`); render();
    } catch (err) { toast((err as Error).message); }
    t.value = '';
  });
}
