/** Lines plan: body plan, profile and half-breadth plan from the faired surface; DXF and SVG export. */
import { bodyPlan, planProfile } from '../../lib/draw/lines';
import { linesDXF } from '../../lib/tools';
import { esc } from '../../lib/fmt';
import { $, download, slug } from '../ui';
import { active, eng, head, bindHead, problems } from '../store';

const st = { wl: 'offsets' as 'offsets' | 'even', nWl: 8, nBt: 3, dots: true, diag: false };

function opts(h: ReturnType<typeof active>) {
  const top = Math.max(...eng(h).g.deck);
  const wls = st.wl === 'offsets' ? h.z.filter((z) => z > 0) : Array.from({ length: st.nWl }, (_, i) => +((top * (i + 1)) / (st.nWl + 1)).toFixed(3));
  const bts = Array.from({ length: st.nBt }, (_, i) => +(((h.B / 2) * (i + 1)) / (st.nBt + 1)).toFixed(3));
  return { wls, buttocks: bts, T: h.T, dots: st.dots, diagonals: st.diag };
}
function render() {
  const h = active(), app = $('#app'), p = problems(h);
  if (p.length) { app.innerHTML = head('Lines plan', '') + `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  const e = eng(h), o = opts(h);
  app.innerHTML = `${head('Lines plan', 'The three orthographic views of the faired hull. Every line is cut from the same spline surface, so the views agree with each other — the check a loftsman makes by hand.', '<button type="button" class="btn" data-dxf>DXF</button><button type="button" class="btn" data-svg>SVG</button>')}
    <form class="card" data-opts novalidate><div class="fgrid">
      <label><span>Waterlines drawn</span><select name="wl"><option value="offsets"${st.wl === 'offsets' ? ' selected' : ''}>Offset waterlines</option><option value="even"${st.wl === 'even' ? ' selected' : ''}>Evenly spaced</option></select></label>
      <label><span>Number (evenly spaced)</span><input name="nWl" type="number" min="2" max="30" value="${st.nWl}" ${st.wl === 'offsets' ? 'disabled' : ''} /></label>
      <label><span>Buttocks each side</span><input name="nBt" type="number" min="0" max="10" value="${st.nBt}" /></label>
      <label class="chk"><input type="checkbox" name="dots" ${st.dots ? 'checked' : ''} /> Show offset points</label>
      <label class="chk"><input type="checkbox" name="diag" ${st.diag ? 'checked' : ''} /> Show a diagonal</label></div></form>
    <div class="legend"><span class="lg"><i class="sw stn"></i>stations</span><span class="lg"><i class="sw ln-wl"></i>waterlines</span><span class="lg"><i class="sw ln-bt"></i>buttocks (${o.buttocks.map((b) => b.toFixed(2)).join(', ') || 'none'} m)</span><span class="lg"><i class="sw dwl"></i>design waterline</span></div>
    <div class="grid g21"><div class="card"><h2>Body plan</h2><div data-body>${bodyPlan(h, e.g, o)}</div></div>
      <div class="card"><h2>Reading the lines</h2><div class="prose"><p><b>Body plan</b> — sections at each station: aft half on the left, forward half on the right, midship section drawn on both.</p><p><b>Profile</b> — side view: the buttocks (vertical longitudinal cuts) appear as curves, waterlines as straight lines.</p><p><b>Half-breadth plan</b> — plan view: waterlines appear as curves, buttocks as straight lines.</p><p>A line that is straight in one view is a curve in the other two, and every crossing must agree. Kinks or bumps in a waterline or buttock point to an offset that needs fairing — see the <a href="/fairness/">fairness check</a>.</p></div></div></div>
    <div class="card"><h2>Profile and half-breadth plan</h2><div class="tw scroll-x" data-label="Profile and half-breadth plan"><div style="min-width:720px">${planProfile(h, e.g, o)}</div></div></div>`;
}

export function init() {
  const app = $('#app');
  render(); bindHead(app, render);
  app.addEventListener('change', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('[data-opts]'); if (!f) return;
    const el = (n: string) => f.elements.namedItem(n) as HTMLInputElement;
    st.wl = el('wl').value as 'offsets' | 'even'; st.nWl = Math.min(30, Math.max(2, +el('nWl').value || 8)); st.nBt = Math.min(10, Math.max(0, +el('nBt').value || 0));
    st.dots = el('dots').checked; st.diag = el('diag').checked; render();
  });
  app.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    const h = active();
    if (b.matches('[data-dxf]')) { const o = opts(h); download(`${slug(h.name)}-lines.dxf`, linesDXF(h, eng(h).g, o.wls, o.buttocks), 'application/dxf'); }
    if (b.matches('[data-svg]')) {
      const css = `<style>svg{font-family:Arial,sans-serif;background:#fff}.gl{fill:none;stroke-width:1}.wl{stroke:#9ad}.bt{stroke:#e9b;stroke-dasharray:4 4}.st{stroke:#cde}.stn{fill:none;stroke:#1d5fbf;stroke-width:1.6}.ln-wl{fill:none;stroke:#0a8a6a;stroke-width:1.6}.ln-bt{fill:none;stroke:#d0601a;stroke-width:1.6}.ln-dk{fill:none;stroke:#111;stroke-width:2}.outline{fill:none;stroke:#111;stroke-width:2}.dwl{stroke:#2563eb;stroke-width:1.5;fill:none}.cl{stroke:#888;stroke-dasharray:10 3 2 3}.axis,.pp{stroke:#888}.tick,.cap{font-size:11px;fill:#555}.mid{text-anchor:middle}.end{text-anchor:end}.dot{fill:#d0601a}.hit{fill:none}</style>`;
      const svgs = [...app.querySelectorAll('svg.lines')].map((s) => s.outerHTML.replace(/data-tip="[^"]*"/g, ''));
      download(`${slug(h.name)}-lines.svg`, `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="960" height="1400">${css}<g>${svgs[1]?.replace('<svg', '<svg x="0" y="0" width="960"') ?? ''}</g><g>${svgs[0]?.replace('<svg', '<svg x="120" y="560" width="720"') ?? ''}</g></svg>`, 'image/svg+xml');
    }
  });
}
