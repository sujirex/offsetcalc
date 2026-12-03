/** 3D hull (three.js / WebGL): shaded surface with underwater colouring, waterplane, stations and waterlines; heel and trim; STL/OBJ/PNG export. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { hullMesh, toSTL, toOBJ } from '../../lib/tools';
import { stationCurves, surface } from '../../lib/geom';
import { hydro } from '../../lib/hydro';
import { esc } from '../../lib/fmt';
import { $, download, slug, onTheme } from '../ui';
import { active, eng, head, bindHead, problems } from '../store';

const show = { hull: true, wire: false, water: true, stations: true, wls: false, colour: true };
/* underwater colour marks the hull below the design waterline (body axes) */
let heelDeg = 0, trimM = 0;
let renderer: THREE.WebGLRenderer | null = null, ro: ResizeObserver | null = null, raf = 0;

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';

function build(host: HTMLElement) {
  cancelAnimationFrame(raf); ro?.disconnect(); renderer?.dispose();
  const h = active(), e = eng(h), g = e.g, L = h.L;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, L * 20);
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); }
  catch { host.innerHTML = '<p class="fine" style="padding:16px">WebGL is not available in this browser, so the 3D view cannot be shown. The lines plan has the same information in 2D.</p>'; return; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  host.querySelector('canvas')?.remove(); host.prepend(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', `3D view of ${h.name}. Drag to rotate, scroll or pinch to zoom.`); renderer.domElement.setAttribute('role', 'img');

  // hull group (heeled and trimmed about midships at the waterline)
  const ship = new THREE.Group(), pivot = new THREE.Group();
  pivot.position.set(0, h.T, 0); ship.position.set(0, -h.T, 0); pivot.add(ship); scene.add(pivot);
  const m = hullMesh(h, g, 48);
  const pos = new Float32Array(m.V.length), col = new Float32Array(m.V.length);
  const cAbove = new THREE.Color(css('--c1')), cBelow = new THREE.Color(css('--c2')), cHull = new THREE.Color(css('--ink-2'));
  for (let i = 0; i < m.V.length; i += 3) {
    pos[i] = m.V[i] - L / 2; pos[i + 1] = m.V[i + 2]; pos[i + 2] = m.V[i + 1];
    const c = show.colour ? (m.V[i + 2] <= h.T ? cBelow : cAbove) : cHull;
    col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(m.F.flat()); geo.computeVertexNormals();
  if (show.hull) ship.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide, flatShading: false })));
  if (show.wire) ship.add(new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: css('--muted'), transparent: true, opacity: 0.35 })));
  const lineMat = (c: string) => new THREE.LineBasicMaterial({ color: c });
  if (show.stations) {
    const S = stationCurves(h);
    h.x.forEach((x, i) => {
      const deck = g.deck[i * g.sub], pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 60; k++) { const z = (deck * k) / 60; pts.push(new THREE.Vector3(x - L / 2, z, S[i](z) + 0.002 * h.B)); }
      for (let k = 60; k >= 0; k--) { const z = (deck * k) / 60; pts.push(new THREE.Vector3(x - L / 2, z, -S[i](z) - 0.002 * h.B)); }
      ship.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat(css('--ink'))));
    });
  }
  if (show.wls) {
    const f = surface(h);
    h.z.forEach((z) => {
      for (const s of [1, -1]) {
        const pts = g.xs.filter((_, a) => z <= g.deck[a]).map((x) => new THREE.Vector3(x - L / 2, z, s * (f(x, z) + 0.002 * h.B)));
        if (pts.length > 1) ship.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat(css('--c3'))));
      }
    });
  }
  pivot.rotation.x = (heelDeg * Math.PI) / 180; // starboard (+z) down
  pivot.rotation.z = Math.atan2(trimM, L);      // + by the stern: bow (+x) up
  if (show.water) {
    const wp = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.6, Math.max(h.B * 3, L * 0.45)), new THREE.MeshStandardMaterial({ color: css('--c1'), transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    wp.rotation.x = -Math.PI / 2; wp.position.y = h.T; scene.add(wp);
  }
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(L, L * 0.8, L * 0.6); scene.add(sun);
  const back = new THREE.DirectionalLight(0xffffff, 0.5); back.position.set(-L, L * 0.3, -L); scene.add(back);
  const grid = new THREE.GridHelper(L * 1.6, 16, css('--border-2'), css('--border')); grid.position.y = -0.002; scene.add(grid);

  const controls = new OrbitControls(cam, renderer.domElement);
  controls.target.set(0, h.D * 0.4, 0); controls.enableDamping = true;
  const view = (v: string) => {
    const d = L * 1.15;
    const p = v === 'side' ? [0, h.D * 0.4, d] : v === 'front' ? [d * 0.9, h.D * 0.4, 0] : v === 'plan' ? [0, d * 1.2, 0.001] : v === 'under' ? [d * 0.3, -d * 0.5, d * 0.6] : [d * 0.7, d * 0.45, d * 0.75];
    cam.position.set(p[0], p[1], p[2]); controls.target.set(0, v === 'plan' ? 0 : h.D * 0.4, 0); controls.update();
  };
  view('iso');
  (host as HTMLElement & { _view?: (v: string) => void })._view = view;
  (host as HTMLElement & { _pose?: () => void })._pose = () => { pivot.rotation.x = (heelDeg * Math.PI) / 180; pivot.rotation.z = Math.atan2(trimM, L); };
  const size = () => { const w = host.clientWidth, hh = host.clientHeight; renderer!.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); };
  ro = new ResizeObserver(size); ro.observe(host); size();
  const loop = () => { controls.update(); renderer!.render(scene, cam); raf = requestAnimationFrame(loop); };
  loop();
}

function render() {
  const h = active(), app = $('#app'), p = problems(h);
  if (p.length) { app.innerHTML = head('3D hull', '') + `<ul class="alerts">${p.map((m) => `<li class="bad"><a href="/offsets/"><span>${esc(m)}</span></a></li>`).join('')}</ul>`; return; }
  const r = hydro(eng(h), h.T);
  const tg = (k: keyof typeof show, l: string) => `<button type="button" class="btn sm" data-tg="${k}" aria-pressed="${show[k]}">${l}</button>`;
  app.innerHTML = `${head('3D hull', 'The faired surface in three dimensions — the same spline surface the calculations integrate. Drag to rotate, scroll or pinch to zoom, right-drag or two fingers to pan.', '<button type="button" class="btn" data-stl>STL</button><button type="button" class="btn" data-obj>OBJ</button><button type="button" class="btn" data-png>PNG</button>')}
    <div class="card"><div class="toggles">${tg('hull', 'Surface')}${tg('colour', 'Underwater colour')}${tg('wire', 'Mesh')}${tg('water', 'Waterplane')}${tg('stations', 'Stations')}${tg('wls', 'Waterlines')}
      <span class="grow"></span>${['iso', 'side', 'front', 'plan', 'under'].map((v) => `<button type="button" class="btn sm" data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</div>
      <div class="fgrid" style="margin-top:10px"><label class="rng"><span>Heel ${heelDeg}°</span><input type="range" min="-45" max="45" step="1" value="${heelDeg}" data-heel aria-label="Heel angle for viewing" /></label>
      <label class="rng"><span>Trim ${trimM.toFixed(2)} m</span><input type="range" min="${-(h.T * 0.5).toFixed(2)}" max="${(h.T * 0.5).toFixed(2)}" step="0.01" value="${trimM}" data-trim aria-label="Trim for viewing" /></label></div></div>
    <div class="scene" data-scene><span class="hud">L ${h.L} m · B ${h.B} m · T ${h.T} m · Δ ${Math.round(r.disp).toLocaleString('en-US')} t · S ${r.WSA.toFixed(0)} m²</span></div>
    <p class="fine">Heel and trim here only turn the model for viewing about the design waterplane; hydrostatics for a heeled or trimmed hull are on the <a href="/stability/">stability</a> and <a href="/hydrostatics/">hydrostatics</a> pages. STL and OBJ are closed meshes in metres (x forward from AP, y starboard, z up) for CFD pre-processing, rendering or 3D printing.</p>`;
  build($('[data-scene]'));
}

export function init() {
  const app = $('#app');
  render(); bindHead(app, render); onTheme(() => build($('[data-scene]')));
  app.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches('[data-heel]')) { heelDeg = +t.value; t.previousElementSibling!.textContent = `Heel ${heelDeg}°`; ($('[data-scene]') as HTMLElement & { _pose?: () => void })._pose?.(); }
    if (t.matches('[data-trim]')) { trimM = +t.value; t.previousElementSibling!.textContent = `Trim ${trimM.toFixed(2)} m`; ($('[data-scene]') as HTMLElement & { _pose?: () => void })._pose?.(); }
  });
  app.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const h = active();
    if (b.dataset.tg) { const k = b.dataset.tg as keyof typeof show; show[k] = !show[k]; b.setAttribute('aria-pressed', String(show[k])); build($('[data-scene]')); }
    if (b.dataset.view) ($('[data-scene]') as HTMLElement & { _view?: (v: string) => void })._view?.(b.dataset.view);
    if (b.matches('[data-stl]')) download(`${slug(h.name)}.stl`, toSTL(h.name, hullMesh(h, eng(h).g, 48)), 'model/stl');
    if (b.matches('[data-obj]')) download(`${slug(h.name)}.obj`, toOBJ(hullMesh(h, eng(h).g, 48)), 'model/obj');
    if (b.matches('[data-png]') && renderer) { const a = document.createElement('a'); a.href = renderer.domElement.toDataURL('image/png'); a.download = `${slug(h.name)}-3d.png`; a.click(); }
  });
}
