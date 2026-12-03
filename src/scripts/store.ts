/** Projects in this browser (localStorage). Seeds the reference hulls and imports the v1 hull once. */
import { type Db, type Hull, now, uid } from '../lib/model';
import { SAMPLES } from '../lib/samples';
import { fromV1 } from '../lib/tools';
import { engine, hydro, type Engine } from '../lib/hydro';
import { esc } from '../lib/fmt';
import { opt } from './ui';

const KEY = 'offsetcalc-v2', V1 = 'offsetcalc-hull';
let db: Db;
export function load(): Db {
  if (db) return db;
  try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (d?.version === 2 && Array.isArray(d.hulls)) db = d; } catch { /* */ }
  if (!db) db = { version: 2, hulls: SAMPLES.map((s) => s.make()), activeId: null, units: 'm' };
  if (!db.importedV1) {
    try { const raw = localStorage.getItem(V1); if (raw) { const h = fromV1(JSON.parse(raw)); db.hulls.unshift(h); db.activeId = h.id; } } catch { /* not a v1 hull */ }
    db.importedV1 = true;
  }
  if (!db.hulls.length) db.hulls = [SAMPLES[0].make()];
  if (!db.hulls.some((h) => h.id === db.activeId)) db.activeId = db.hulls[0].id;
  save();
  return db;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* full or private */ } }
export const active = (): Hull => { const d = load(); return d.hulls.find((h) => h.id === d.activeId) ?? d.hulls[0]; };
export function setActive(id: string) { load().activeId = id; save(); }
export function upsert(h: Hull) {
  const d = load(), i = d.hulls.findIndex((x) => x.id === h.id);
  h.updatedAt = now();
  if (i >= 0) d.hulls[i] = h; else d.hulls.push(h);
  save(); cache = null;
}
export function remove(id: string) { const d = load(); d.hulls = d.hulls.filter((h) => h.id !== id); if (d.activeId === id) d.activeId = d.hulls[0]?.id ?? null; save(); }
export const clone = (h: Hull, name?: string): Hull => ({ ...structuredClone(h), id: uid(), name: name ?? `${h.name} (copy)`, createdAt: now(), updatedAt: now() });

/* engine cache: one per active hull revision */
let cache: { key: string; e: Engine } | null = null;
export function eng(h = active()): Engine {
  const key = h.id + h.updatedAt;
  if (cache?.key !== key) cache = { key, e: engine(h) };
  return cache.e;
}
/** loading condition with displacement defaulting to the design draught */
export function loadCase(h = active()) {
  const e = eng(h), dDesign = hydro(e, h.T).disp;
  return { ...h.load, disp: h.load.disp > 0 ? h.load.disp : dDesign, dDesign };
}
/** validation problems that stop the calculation */
export function problems(h: Hull): string[] {
  const p: string[] = [];
  if (h.x.length < 3) p.push('At least three stations are needed.');
  if (h.z.length < 2) p.push('At least two waterlines are needed.');
  if (h.x.some((x, i) => i && x <= h.x[i - 1])) p.push('Stations must be in increasing x order without duplicates.');
  if (h.z.some((z, i) => i && z <= h.z[i - 1])) p.push('Waterlines must increase without duplicates.');
  if (h.hb.some((r) => r.some((v) => v != null && (v < 0 || !isFinite(v))))) p.push('Half-breadths must be zero or positive.');
  if (!(h.L > 0 && h.B > 0 && h.D > 0 && h.T > 0)) p.push('L, B, D and T must be positive.');
  if (h.hb.every((r) => r.every((v) => v == null || v === 0))) p.push('The offset table is empty.');
  return p;
}

/** page header with the hull picker */
export function head(title: string, sub: string, acts = '') {
  const d = load(), h = active();
  return `<div class="ph"><div><h1>${esc(title)}</h1><p>${sub}</p></div><div class="acts">
    <label class="hull-pick"><span class="sr-only">Hull</span><select data-hull-pick aria-label="Hull">${d.hulls.map((x) => opt(x.id, x.name, h.id)).join('')}</select></label>${acts}</div></div>`;
}
export function bindHead(root: HTMLElement, rerender: () => void) {
  root.addEventListener('change', (e) => {
    const s = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-hull-pick]');
    if (s) { setActive(s.value); rerender(); }
  });
}
export const units = () => load().units;
export function setUnits(u: 'm' | 'mm') { load().units = u; save(); }
