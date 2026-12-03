import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine, hydro, equilibrium, sac, draftFor } from '../src/lib/hydro';
import { makeKN } from '../src/lib/stab';
import { series60, wigley, box, S60_AREA_RATIO, S60_XS_FP } from '../src/lib/samples';
import { pchip } from '../src/lib/geom';

const near = (a: number, b: number, rel: number, msg: string) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);

test('PCHIP interpolates and does not overshoot', () => {
  const f = pchip([0, 1, 2, 3], [0, 1, 1, 0]);
  assert.equal(f(1), 1);
  for (let t = 0; t <= 3; t += 0.01) assert.ok(f(t) <= 1 + 1e-12 && f(t) >= -1e-12);
});
test('box barge: exact hydrostatics and wall-sided GZ', () => {
  const h = box(), e = engine(h), r = hydro(e, h.T);
  near(r.vol, h.L * h.B * h.T, 1e-5, 'volume'); near(r.KB, h.T / 2, 1e-5, 'KB');
  near(r.BMt, h.B ** 2 / (12 * h.T), 1e-6, 'BMt'); near(r.BML, h.L ** 2 / (12 * h.T), 1e-6, 'BML');
  const KN = makeKN(e);
  for (const d of [5, 10, 15, 20]) {
    const p = (d * Math.PI) / 180, ex = Math.sin(p) * (r.KB + r.BMt + 0.5 * r.BMt * Math.tan(p) ** 2);
    near(KN(d, r.vol).KN, ex, 1e-4, `KN ${d}°`);
  }
});
test('Wigley hull: closed-form coefficients', () => {
  const h = wigley(), r = hydro(engine(h), h.T);
  near(r.Cb, 4 / 9, 0.002, 'Cb'); near(r.Cw, 2 / 3, 0.002, 'Cw'); near(r.Cm, 2 / 3, 0.002, 'Cm');
  near(r.KB, (5 * h.T) / 8, 0.002, 'KB'); near(r.BMt, (3 * h.B ** 2) / (35 * h.T), 0.003, 'BMt');
});
test('Series 60 Cb 0.60 parent against Todd (1963)', () => {
  const h = series60(), e = engine(h), r = hydro(e, h.T);
  near(r.Cb, 0.6, 0.01, 'Cb'); near(r.Cp, 0.614, 0.005, 'Cp'); near(r.Cm, 0.977, 0.006, 'Cm');
  near((r.LCB - h.L / 2) / h.L, -0.015, 0.05, 'LCB %L');
  const s = sac(e, h.T);
  S60_XS_FP.forEach((xs, i) => {
    const x = (1 - xs) * h.L, p = s.reduce((a, c) => (Math.abs(c[0] - x) < Math.abs(a[0] - x) ? c : a));
    assert.ok(Math.abs(p[1] / r.Am - S60_AREA_RATIO[i]) < 0.006, `A/Am at ${xs}`);
  });
});
test('free-trim equilibrium puts B under G', () => {
  const h = series60(), e = engine(h);
  const r = equilibrium(e, 7000, h.L / 2 - 2);
  assert.ok(r.converged); near(r.disp, 7000, 1e-4, 'disp'); assert.ok(Math.abs(r.LCB - (h.L / 2 - 2)) < 0.01);
  assert.ok(r.trim > 0, 'G aft of LCB at level trim → trims by the stern');
  near(draftFor(e, r.disp, r.trim).Tm, r.Tm, 1e-6, 'draft');
});
import { simpsonWeights, simpsonSheet, simpsonVolume, fairness, parseTable, tableToHull, fromV1, hullMesh, linesDXF } from '../src/lib/tools';
import { patrol } from '../src/lib/samples';
import { grid } from '../src/lib/geom';
test('Simpson weights integrate cubics exactly on uneven spacing', () => {
  for (const xs of [[0, 1, 2, 3, 4], [0, 0.5, 1, 2, 3, 4, 4.5, 5], [0, 1, 3, 4]]) {
    const w = simpsonWeights(xs), ex = xs[xs.length - 1] ** 3 / 3;
    near(w.reduce((s, wi, i) => s + wi * xs[i] ** 2, 0), ex, 1e-12, `x² on ${xs}`);
  }
});
test('hand Simpson sheet agrees with the spline engine (Series 60)', () => {
  const h = series60(), r = hydro(engine(h), h.T), j = h.z.length - 1, s = simpsonSheet(h, j), v = simpsonVolume(h, j);
  near(s.Awp, r.Awp, 0.01, 'Awp'); near(v.V, r.vol, 0.02, 'volume');
});
test('fairness flags a disturbed offset', () => {
  const h = patrol(); h.hb[5][3] = (h.hb[5][3] as number) + 0.25;
  const top = fairness(h).sort((a, b) => b.score - a.score)[0];
  assert.deepEqual([top.i, top.j], [5, 3]);
});
test('table parse, v1 import, mesh and DXF', () => {
  const t = parseTable('st,0,1,2\n0,0.5,1,1.2\n5,1,2,2.2\n10,0.2,0.6,0.9');
  const h = tableToHull(box(), t, 'stations'); assert.deepEqual(h.x, [0, 30, 60]);
  const v1 = fromV1({ vessel: { name: 'x', lbp: 40, beam: 7, depth: 3, draft: 2 }, stations: [0, 5, 10], waterlines: [0, 1, 2], halfBreadths: [[1, 2, 3], [2, 3, 3.5], [0, 1, 2]] });
  assert.deepEqual(v1.x, [0, 20, 40]);
  const g = grid(patrol()); const m = hullMesh(patrol(), g); assert.ok(m.F.length > 1000);
  const d = linesDXF(patrol(), g, [0.5, 1, 1.5, 2], [1, 2]); assert.ok(d.startsWith('0\r\nSECTION') && d.endsWith('EOF'));
});
