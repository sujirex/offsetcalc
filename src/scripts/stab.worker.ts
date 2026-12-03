/** Large-angle stability off the main thread: equilibrium, KN at the condition, and cross curves. */
import type { Hull } from '../lib/model';
import { engine, equilibrium, draftFor } from '../lib/hydro';
import { makeKN } from '../lib/stab';

export interface StabReq { h: Hull; disp: number; LCG: number; angles: number[]; cross: number[]; crossAngles: number[] }
const ctx = self as unknown as { postMessage: (m: unknown) => void; onmessage: ((ev: MessageEvent<StabReq>) => void) | null };
ctx.onmessage = (ev: MessageEvent<StabReq>) => {
  const { h, disp, LCG, angles, cross, crossAngles } = ev.data;
  try {
    const e = engine(h), eq = equilibrium(e, disp, LCG), KN = makeKN(e);
    const kn = angles.map((a, i) => { const p = KN(a, eq.vol, eq.trim); if (i % 4 === 0) ctx.postMessage({ progress: (i / angles.length) * 0.6 }); return p; });
    const cc = cross.map((d, i) => {
      const r = draftFor(e, d, 0);
      ctx.postMessage({ progress: 0.6 + (i / cross.length) * 0.4 });
      return { disp: d, T: r.Tm, KN: crossAngles.map((a) => KN(a, r.vol, 0).KN) };
    });
    ctx.postMessage({ done: true, eq, kn, cc });
  } catch (err) { ctx.postMessage({ error: String(err) }); }
};
