/* PJ Studio MatCap gallery (December 2026).

   A visual picker for the MatCaps: each card shows the sphere and the selected mesh
   rendered with that MatCap (or a sphere when nothing is selected), numbered like the
   reference sheet. Choosing one switches the display to MatCap, because a preset does
   nothing in the lit displays. Thumbnails come from window.__pjMatcap (generated in the
   page); the mesh previews use one small offscreen renderer, made when the gallery opens
   and released when it closes, so a phone does not keep a second WebGL context around. */
(() => {
  'use strict';
  const C = window.__pjCore, M = window.__pjMatcap;
  if (!C || !M) { console.warn('pj-matcap-gallery: editor bridge missing'); return; }
  const THREE = C.THREE, $ = q => document.querySelector(q);
  const TH = 112; /* thumbnail canvas size in px (drawn at 2x for sharpness) */

  let pop = null, btn = null, job = 0, R = null;

  function display(m) { const s = $('#displayMode'); if (s && s.value !== m) { s.value = m; s.dispatchEvent(new Event('change', { bubbles: true })); } }
  function pick(name) {
    M.set(name);
    display('MatCap');
    const s = $('#matcapSelect'); if (s && s.value !== name) s.value = name;
    sync(); if (C.drawScene) C.drawScene();
  }

  /* ---------- sample mesh preview ---------- */
  function sampleMeshes() {
    const pickFrom = o => { const out = []; if (o) o.traverse(x => { if (x.isMesh && x.visible && x.geometry && x.geometry.attributes.position && !(x.userData && x.userData.mk)) out.push(x); }); return out; };
    let L = pickFrom(C.sel);
    if (!L.length) { const o = C.objs.find(o => o.visible && pickFrom(o).length); L = pickFrom(o); }
    return L;
  }
  function renderer() {
    if (R) return R;
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setSize(TH * 2, TH * 2, false); r.setClearColor(0x000000, 0);
      R = { r, scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(28, 1, .01, 1000), group: new THREE.Group() };
      R.scene.add(R.group);
    } catch (e) { R = { failed: true }; }
    return R;
  }
  function releaseRenderer() {
    if (!R || R.failed) { R = null; return; }
    R.group.children.forEach(m => { if (m.material) { if (m.material.matcap) m.material.matcap.dispose(); m.material.dispose(); } });
    R.r.dispose(); if (R.r.forceContextLoss) R.r.forceContextLoss(); R = null;
  }
  function frame(meshes) {
    const rr = renderer(); if (rr.failed) return false;
    rr.group.clear();
    const box = new THREE.Box3();
    meshes.forEach(src => {
      src.updateMatrixWorld(true);
      const m = new THREE.Mesh(src.geometry, new THREE.MeshMatcapMaterial({ side: THREE.DoubleSide }));
      m.matrixAutoUpdate = false; m.matrix.copy(src.matrixWorld); m.matrixWorldNeedsUpdate = true;
      rr.group.add(m); box.expandByObject(src);
    });
    if (box.isEmpty()) return false;
    /* a standing figure reads as a speck in a square: frame its head and shoulders, like the busts on the reference sheet */
    const sz = box.getSize(new THREE.Vector3());
    if (sz.y > 2.2 * Math.max(sz.x, sz.z)) box.min.y = box.max.y - Math.max(sz.x, sz.z) * 1.1;
    const sph = box.getBoundingSphere(new THREE.Sphere()), d = sph.radius / Math.sin(THREE.MathUtils.degToRad(14)) * 1.05;
    rr.cam.position.set(sph.center.x + d * .28, sph.center.y + d * .12, sph.center.z + d * .95);
    rr.cam.lookAt(sph.center); rr.cam.near = Math.max(.001, d - sph.radius * 2); rr.cam.far = d + sph.radius * 2; rr.cam.updateProjectionMatrix();
    return true;
  }
  function renderSample(name, ctx) {
    const rr = R; if (!rr || rr.failed) return;
    const tex = new THREE.CanvasTexture(M.canvas(name, 128));
    rr.group.children.forEach(m => { if (m.material.matcap) m.material.matcap.dispose(); m.material.matcap = tex; m.material.needsUpdate = true; });
    rr.r.render(rr.scene, rr.cam);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.drawImage(rr.r.domElement, 0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  function drawSphere(name, ctx) {
    const N = ctx.canvas.width, src = M.canvas(name, N);
    ctx.clearRect(0, 0, N, N); ctx.save(); ctx.beginPath(); ctx.arc(N / 2, N / 2, N / 2 - 1, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(src, 0, 0); ctx.restore();
  }

  /* ---------- gallery ---------- */
  function build() {
    pop = document.createElement('section'); pop.id = 'pjMcGallery'; pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'MatCap library');
    pop.innerHTML = '<div class="mcg-head"><div><strong>MatCap library</strong><small>Sculpting and look-dev viewport materials. Shown on your selected mesh.</small></div><button type="button" class="mcg-x" aria-label="Close">×</button></div><div class="mcg-grid" role="listbox" aria-label="MatCaps"></div>';
    const grid = pop.querySelector('.mcg-grid');
    M.order.forEach((name, i) => {
      const card = document.createElement('button'); card.type = 'button'; card.className = 'mcg-card'; card.dataset.mc = name; card.setAttribute('role', 'option');
      const a = document.createElement('canvas'), b = document.createElement('canvas');
      a.width = a.height = b.width = b.height = TH * 2; a.className = 'mcg-sphere'; b.className = 'mcg-sample';
      const lab = document.createElement('span'); lab.className = 'mcg-label'; lab.textContent = String(i + 1).padStart(2, '0') + '. ' + name.toUpperCase();
      const pics = document.createElement('span'); pics.className = 'mcg-pics'; pics.append(a, b);
      card.append(pics, lab); card.onclick = () => pick(name); grid.append(card);
    });
    pop.querySelector('.mcg-x').onclick = close;
    document.body.appendChild(pop);
    document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !(btn && btn.contains(e.target))) close(); }, true);
    addEventListener('keydown', e => { if (e.key === 'Escape' && pop && !pop.hidden) close(); });
  }
  /* cards fill in one per frame, so the panel opens at once even on a slow phone */
  function paint() {
    const my = ++job, cards = [...pop.querySelectorAll('.mcg-card')];
    const meshes = sampleMeshes(), has = meshes.length && frame(meshes);
    pop.classList.toggle('no-sample', !has);
    let i = 0;
    const step = () => {
      if (my !== job || pop.hidden) return;
      const c = cards[i]; if (!c) { return; }
      const name = c.dataset.mc;
      drawSphere(name, c.querySelector('.mcg-sphere').getContext('2d'));
      if (has) renderSample(name, c.querySelector('.mcg-sample').getContext('2d'));
      i++; requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function sync() {
    const cur = M.get();
    if (pop) pop.querySelectorAll('.mcg-card').forEach(c => { const on = c.dataset.mc === cur; c.classList.toggle('on', on); c.setAttribute('aria-selected', String(on)); });
    if (btn) { const sw = btn.querySelector('canvas'); if (sw) drawSphere(cur, sw.getContext('2d')); btn.querySelector('span').textContent = cur; }
  }
  function open() {
    if (!pop) build();
    if (!pop.hidden) { close(); return; }
    pop.hidden = false; sync(); paint(); btn && btn.setAttribute('aria-expanded', 'true');
    const cur = pop.querySelector('.mcg-card.on'); if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function close() { if (!pop || pop.hidden) return; pop.hidden = true; job++; releaseRenderer(); btn && btn.setAttribute('aria-expanded', 'false'); }

  function install() {
    if ($('#pjMcGalleryBtn')) return true;
    const sel = $('#matcapSelect'); if (!sel) return false;
    btn = document.createElement('button'); btn.type = 'button'; btn.id = 'pjMcGalleryBtn'; btn.title = 'MatCap library';
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    const sw = document.createElement('canvas'); sw.width = sw.height = 40; const t = document.createElement('span');
    btn.append(sw, t); btn.onclick = e => { e.stopPropagation(); open(); };
    sel.after(btn);
    /* the select stays (search, menus and saved state use it) but no longer greys out outside MatCap: choosing switches the display */
    sel.addEventListener('change', () => { display('MatCap'); sync(); });
    new MutationObserver(() => { if (sel.disabled) sel.disabled = false; }).observe(sel, { attributes: true, attributeFilter: ['disabled'] });
    sel.disabled = false;
    sync(); addEventListener('pj:redraw', sync); /* the phone emptied the little picture while the app was away */
    if (!$('#pj-mcg-css')) {
      const st = document.createElement('style'); st.id = 'pj-mcg-css';
      st.textContent = `
#pjMcGalleryBtn{display:inline-flex;align-items:center;gap:6px;flex:none;min-height:32px;padding:0 10px 0 4px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font-size:12px;font-weight:600;white-space:nowrap}
#pjMcGalleryBtn canvas{width:24px;height:24px;border-radius:50%}
#pjMcGalleryBtn[aria-expanded=true]{border-color:var(--acc)}
@media (pointer:coarse){#pjMcGalleryBtn{min-height:44px}}
@media (max-width:520px){#viewportLookControls #matcapSelect{display:none}}
#pjMcGallery{position:fixed;z-index:72;left:50%;transform:translateX(-50%);top:calc(var(--pj-top-h,52px) + 8px);width:min(980px,calc(100vw - 16px));max-height:min(78dvh,760px);display:flex;flex-direction:column;gap:10px;padding:12px;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:16px;box-shadow:0 18px 44px rgba(0,0,0,.45)}
#pjMcGallery[hidden]{display:none}
#pjMcGallery .mcg-head{display:flex;align-items:flex-start;gap:10px}
#pjMcGallery .mcg-head>div{flex:1;display:flex;flex-direction:column;gap:2px}
#pjMcGallery .mcg-head strong{font-size:15px;letter-spacing:.02em}
#pjMcGallery .mcg-head small{font-size:11px;color:var(--mut)}
#pjMcGallery .mcg-x{width:40px;height:40px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font-size:18px}
#pjMcGallery .mcg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(176px,1fr));gap:10px;overflow:auto;overscroll-behavior:contain;padding:2px}
#pjMcGallery .mcg-card{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--line);border-radius:12px;background:rgba(127,127,127,.06);color:var(--ink);text-align:left;cursor:pointer}
#pjMcGallery .mcg-card:hover{background:rgba(127,127,127,.14)}
#pjMcGallery .mcg-card.on{border-color:var(--acc);box-shadow:0 0 0 2px var(--acc) inset}
#pjMcGallery .mcg-pics{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#pjMcGallery .mcg-pics canvas{width:100%;aspect-ratio:1;height:auto;border-radius:8px;background:rgba(0,0,0,.18)}
#pjMcGallery.no-sample .mcg-pics{grid-template-columns:1fr}#pjMcGallery.no-sample .mcg-sample{display:none}
#pjMcGallery .mcg-label{font-size:12px;font-weight:800;letter-spacing:.03em}
@media (max-width:520px){#pjMcGallery .mcg-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#pjMcGallery .mcg-card{padding:6px}}
`;
      document.head.appendChild(st);
    }
    return true;
  }
  let tries = 0; const wait = () => { if (!install() && ++tries < 60) setTimeout(wait, 100); };
  if (document.readyState === 'complete') setTimeout(wait, 300); else addEventListener('load', () => setTimeout(wait, 300));

  window.PJMatcapGallery = Object.freeze({ open, close, pick, isOpen: () => !!pop && !pop.hidden });
})();
