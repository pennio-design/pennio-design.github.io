/* PJ Studio multiple selection, box select and merge (December 2026).

   Selection
   - The editor keeps one active object (sel); this adds a selection set around it.
   - Shift or Ctrl / Cmd + click adds or removes an object. On touch, the Multi switch in
     the viewport row makes every tap add or remove.
   - Box: the Box switch (or B, one drag) draws a rectangle; every visible object whose
     on-screen bounds it touches is selected. Shift + drag adds to the selection.
   - A select all, Alt+A select none, Ctrl+I invert, X / Delete deletes the whole set.
   - Moving, rotating or scaling the active object moves the rest of the set with it, by
     the same world-space change, so the gizmo, the drag and the property sliders all work
     on a group. Changes only spread while a pointer is down or a slider is being dragged,
     so undo (which restores every object) never gets applied twice.

   Merge
   - Join selected (Ctrl+J): one mesh, every vertex and face kept, so quads and loops stay.
   - Fuse selected: voxel remesh of the set into one closed surface (the DynaMesh idea).
   - Merge as I sculpt (Join, Fuse or Off, default Join): with two or more objects selected,
     the first sculpt stroke merges them, so the brush works across all of them at once.
   Merging hides the originals in the same undo step, so one undo brings them back. */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C) { console.warn('pj-select: editor bridge missing'); return; }
  const THREE = C.THREE, $ = q => document.querySelector(q);
  const set = new Set();
  let multiTap = false, boxOn = false, boxOnce = false, adding = false;
  let mergeMode = (() => { try { const v = localStorage.getItem('pj-sculpt-merge'); return ['join', 'fuse', 'off'].includes(v) ? v : 'join'; } catch (e) { return 'join'; } })();

  const alive = o => o && C.objs.includes(o);
  function prune() { [...set].forEach(o => { if (!alive(o)) set.delete(o); }); }
  function list() { prune(); return [...set]; }

  /* ---------- helpers drawn for the rest of the set (the editor draws the active one) ---------- */
  const helpers = new Map();
  const HCOL = new THREE.Color(0xf5a524);
  function paintHelpers() {
    const sel = C.sel;
    helpers.forEach((h, o) => { if (!set.has(o) || o === sel || !alive(o)) { C.scene.remove(h); h.geometry.dispose(); h.material.dispose(); helpers.delete(o); } });
    set.forEach(o => {
      if (o === sel || !alive(o)) return;
      let h = helpers.get(o);
      if (!h) { h = new THREE.Box3Helper(new THREE.Box3(), HCOL); h.userData.mk = true; h.userData.pjHelper = true; h.renderOrder = 999; h.material.depthTest = false; h.material.transparent = true; h.material.opacity = .85; C.scene.add(h); helpers.set(o, h); }
      h.visible = o.visible; h.box.setFromObject(o);
    });
    updateChip();
  }

  /* ---------- the set follows the editor's own select() ---------- */
  function sync(m) {
    if (adding) return;
    set.clear(); if (m) set.add(m);
    paintHelpers();
  }
  function setActive(o) { adding = true; try { C.select(o); } finally { adding = false; } }
  function selectList(L, add) {
    if (!add) set.clear();
    L.forEach(o => set.add(o));
    const act = L.length ? L[L.length - 1] : (set.size ? [...set][set.size - 1] : null);
    setActive(act); paintHelpers(); C.drawScene();
    if (set.size > 1) C.toast(set.size + ' objects selected');
  }
  function toggle(o) {
    if (!o) return;
    if (set.has(o)) { set.delete(o); setActive(C.sel === o ? ([...set].pop() || null) : C.sel); }
    else { set.add(o); setActive(o); }
    paintHelpers(); C.drawScene();
    C.toast(set.size ? set.size + ' selected' : 'Nothing selected');
  }
  /* called by the editor's tap-to-select; returns true when it handled the tap */
  function onPick(o, e) {
    if (C.mode !== 'object') return false;
    const add = multiTap || (e && (e.shiftKey || e.ctrlKey || e.metaKey));
    if (!add) return false;
    if (o) toggle(o);
    return true;
  }
  function selectAll() { const L = C.objs.filter(o => o.visible && !o.userData.locked); selectList(L, false); }
  function drop(o) { if (set.delete(o)) paintHelpers(); }
  function selectNone() { set.clear(); setActive(null); paintHelpers(); }
  function invert() { const L = C.objs.filter(o => o.visible && !o.userData.locked && !set.has(o)); selectList(L, false); }

  /* ---------- group transform ---------- */
  let last = null, lastFor = null, live = false, liveT = 0;
  const Mold = new THREE.Matrix4(), D = new THREE.Matrix4(), tmp = new THREE.Matrix4(), pv = new THREE.Vector3(), qv = new THREE.Quaternion(), sv = new THREE.Vector3();
  addEventListener('pointerdown', () => { live = true; }, true);
  addEventListener('pointerup', () => { live = false; }, true);
  addEventListener('pointercancel', () => { live = false; }, true);
  addEventListener('input', e => { if (e.target && e.target.type === 'range') liveT = performance.now(); }, true);
  function follow() {
    const a = C.sel;
    if (a && alive(a)) {
      a.updateMatrixWorld(true);
      if (lastFor === a && last) {
        const changed = !a.matrixWorld.equals(last);
        const active = live || performance.now() - liveT < 250;
        if (changed && active && set.size > 1 && set.has(a)) {
          Mold.copy(last).invert(); D.multiplyMatrices(a.matrixWorld, Mold);
          set.forEach(o => {
            if (o === a || !alive(o)) return;
            o.updateMatrixWorld(true); tmp.multiplyMatrices(D, o.matrixWorld);
            if (o.parent && o.parent !== C.scene) tmp.premultiply(new THREE.Matrix4().copy(o.parent.matrixWorld).invert());
            tmp.decompose(pv, qv, sv); o.position.copy(pv); o.quaternion.copy(qv); o.scale.copy(sv);
          });
        }
        last.copy(a.matrixWorld);
      } else { last = a.matrixWorld.clone(); lastFor = a; }
    } else { last = null; lastFor = null; }
    if (set.size > 1 || helpers.size) paintHelpers();
    requestAnimationFrame(follow);
  }
  requestAnimationFrame(follow);

  /* ---------- box select ---------- */
  let drag = null, rectEl = null;
  function screenRect(o, r) {
    const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, front = 0;
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(C.cam);
      if (v.z < 1) front++;
      const x = (v.x + 1) / 2 * r.width, y = (1 - v.y) / 2 * r.height;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return front ? { x0, y0, x1, y1 } : null;
  }
  function boxDown(e) {
    if (!(boxOn || boxOnce) || C.mode !== 'object' || C.tool === 'sculpt' || e.button > 0) return;
    e.stopImmediatePropagation(); e.preventDefault();
    try { C.cv.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    const r = C.cv.getBoundingClientRect();
    drag = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top, r, add: e.shiftKey || e.ctrlKey || e.metaKey || multiTap };
    if (!rectEl) { rectEl = document.createElement('div'); rectEl.id = 'pjBoxRect'; document.body.appendChild(rectEl); }
    rectEl.hidden = false; place(drag.x, drag.y);
  }
  function place(x, y) {
    const d = drag, l = Math.min(d.x, x), t = Math.min(d.y, y);
    Object.assign(rectEl.style, { left: d.r.left + l + 'px', top: d.r.top + t + 'px', width: Math.abs(x - d.x) + 'px', height: Math.abs(y - d.y) + 'px' });
  }
  function boxMove(e) { if (!drag || e.pointerId !== drag.id) return; e.stopImmediatePropagation(); place(e.clientX - drag.r.left, e.clientY - drag.r.top); }
  function boxUp(e) {
    if (!drag || e.pointerId !== drag.id) return; e.stopImmediatePropagation();
    const d = drag; drag = null; rectEl.hidden = true;
    const x = e.clientX - d.r.left, y = e.clientY - d.r.top, R = { x0: Math.min(d.x, x), y0: Math.min(d.y, y), x1: Math.max(d.x, x), y1: Math.max(d.y, y) };
    boxOnce = false; syncButtons();
    if (R.x1 - R.x0 < 4 && R.y1 - R.y0 < 4) { if (!d.add) selectNone(); return; }
    C.cam.updateMatrixWorld();
    const hit = C.objs.filter(o => { if (!o.visible) return false; const s = screenRect(o, d.r); return s && s.x1 >= R.x0 && s.x0 <= R.x1 && s.y1 >= R.y0 && s.y0 <= R.y1; });
    if (!hit.length && !d.add) { selectNone(); C.toast('Nothing inside the box'); return; }
    selectList(hit, d.add);
    if (set.size === 1) C.toast('1 object selected');
  }
  C.cv.addEventListener('pointerdown', boxDown, true);
  C.cv.addEventListener('pointermove', boxMove, true);
  C.cv.addEventListener('pointerup', boxUp, true);
  C.cv.addEventListener('pointercancel', boxUp, true);

  /* ---------- delete / duplicate the set ---------- */
  function deleteSet() {
    const L = list(); if (!L.length) { C.toast('Nothing selected'); return; }
    C.pushHistory('Delete ' + L.length + ' objects');
    L.forEach(o => { C.scene.remove(o); const i = C.objs.indexOf(o); if (i >= 0) C.objs.splice(i, 1); });
    set.clear(); setActive(null); paintHelpers(); C.toast('Deleted ' + L.length + (L.length === 1 ? ' object' : ' objects'));
  }
  function duplicateSet() {
    const L = list(); if (!L.length) { C.toast('Nothing selected'); return; }
    const out = L.map(o => C.duplicate(o)).filter(Boolean);
    selectList(out, false); C.toast('Duplicated ' + out.length);
  }

  /* ---------- merge ---------- */
  function meshesOf(L) { return L.filter(o => o.isMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count); }
  function joinGeometry(L) {
    const parts = L.map(o => { o.updateMatrixWorld(true); let g = o.geometry.clone(); if (g.morphAttributes) g.morphAttributes = {}; g.applyMatrix4(o.matrixWorld); if (!g.index) { const n = g.attributes.position.count, I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; g.setIndex(new THREE.BufferAttribute(I, 1)); } return g; });
    const keep = ['position', 'uv', 'color'].filter(k => parts.every(g => g.attributes[k] && g.attributes[k].itemSize === parts[0].attributes[k].itemSize));
    let nv = 0, ni = 0; parts.forEach(g => { nv += g.attributes.position.count; ni += g.index.count; });
    const out = new THREE.BufferGeometry(), I = new Uint32Array(ni), A = {};
    keep.forEach(k => { A[k] = new Float32Array(nv * parts[0].attributes[k].itemSize); });
    let vo = 0, io = 0;
    parts.forEach(g => {
      const n = g.attributes.position.count;
      keep.forEach(k => { const a = g.attributes[k], sz = a.itemSize; for (let i = 0; i < n; i++) for (let c = 0; c < sz; c++) A[k][(vo + i) * sz + c] = a.getComponent ? a.getComponent(i, c) : a.array[i * sz + c]; });
      const gi = g.index; for (let i = 0; i < gi.count; i++) I[io + i] = gi.getX(i) + vo;
      vo += n; io += gi.count; g.dispose();
    });
    keep.forEach(k => out.setAttribute(k, new THREE.BufferAttribute(A[k], parts[0] ? parts[0].attributes[k] ? parts[0].attributes[k].itemSize : 3 : 3)));
    out.setIndex(new THREE.BufferAttribute(I, 1)); out.computeVertexNormals(); out.computeBoundingBox(); out.computeBoundingSphere();
    return out;
  }
  function finishMerge(geo, L, label) {
    const act = alive(C.sel) && L.includes(C.sel) ? C.sel : L[0];
    /* add() takes the undo snapshot before it adds; hiding the sources lands in the same step */
    const m = C.add('Import', { geo, name: label + ' (' + L.length + ')', p: [0, 0, 0], quiet: true });
    if (m && act && act.material && m.material) {
      try { const mt = act.material.clone(); if (mt.map && !geo.attributes.uv) mt.map = null; m.material.dispose(); m.material = mt; } catch (e) { /* keep the default material */ }
    }
    L.forEach(o => { o.visible = false; });
    set.clear(); setActive(m); paintHelpers();
    return m;
  }
  function join(L, quiet) {
    L = meshesOf(L || list());
    if (L.length < 2) { if (!quiet) C.toast('Select two or more objects to join (Shift + tap, Multi or Box)'); return null; }
    const geo = joinGeometry(L), m = finishMerge(geo, L, 'Joined');
    C.toast('Joined ' + L.length + ' objects: ' + geo.attributes.position.count.toLocaleString() + ' vertices, every edge kept');
    return m;
  }
  function fuse(L, level, quiet) {
    L = meshesOf(L || list());
    const SP = window.PJSculptPlus;
    if (L.length < 2) { if (!quiet) C.toast('Select two or more objects to fuse'); return null; }
    if (!SP || !SP.voxelRemesh || !SP.trianglesOf) { C.toast('Fuse needs the sculpt tools, which did not load'); return null; }
    const res = { Coarse: 48, Medium: 80, Fine: 112 }[level || 'Medium'] || 80;
    L.forEach(o => o.updateMatrixWorld(true));
    const t0 = performance.now();
    let geo = null;
    try { geo = SP.voxelRemesh(SP.trianglesOf(L.map(m => ({ m, mat: m.matrixWorld }))), res); } catch (err) { console.warn('pj-select fuse', err); }
    if (!geo) { C.toast('Fuse failed: the meshes need closed surfaces'); return null; }
    const m = finishMerge(geo, L, 'Fused');
    C.toast('Fused ' + L.length + ' objects into one surface in ' + Math.round(performance.now() - t0) + ' ms');
    return m;
  }
  function setMergeMode(v) {
    if (!['join', 'fuse', 'off'].includes(v)) return;
    mergeMode = v; try { localStorage.setItem('pj-sculpt-merge', v); } catch (e) { /* private mode */ }
    C.toast('Merge as I sculpt: ' + ({ join: 'Join (keeps every edge)', fuse: 'Fuse (one remeshed surface)', off: 'Off' })[v]);
    syncButtons();
  }
  /* the first stroke over a multi-selection merges it, then sculpts the result */
  C.wrap('sculptStart', orig => function (e) {
    if (C.mode !== 'edit' && C.tool === 'sculpt' && mergeMode !== 'off' && list().length > 1) {
      const L = meshesOf(list()).filter(o => o.visible);
      if (L.length > 1) { const m = mergeMode === 'fuse' ? fuse(L, 'Medium', true) : join(L, true); if (m) C.toast((mergeMode === 'fuse' ? 'Fused ' : 'Joined ') + L.length + ' objects so the brush works across them. Undo brings them back.'); }
    }
    return orig.apply(this, arguments);
  });

  /* ---------- keys ---------- */
  addEventListener('keydown', e => {
    const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (C.mode !== 'object' || C.tool === 'sculpt') return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (!mod && !e.altKey && k === 'a') { e.preventDefault(); e.stopImmediatePropagation(); selectAll(); }
    else if (e.altKey && !mod && (k === 'a' || e.code === 'KeyA')) { e.preventDefault(); e.stopImmediatePropagation(); selectNone(); }
    else if (mod && !e.shiftKey && k === 'i') { e.preventDefault(); e.stopImmediatePropagation(); invert(); }
    else if (mod && k === 'j') { e.preventDefault(); e.stopImmediatePropagation(); join(); }
    else if (!mod && !e.altKey && k === 'b') { e.preventDefault(); boxOnce = true; syncButtons(); C.toast('Box select: drag a rectangle'); }
    else if ((k === 'delete' || k === 'x' || k === 'backspace') && !mod && list().length > 1) { e.preventDefault(); e.stopImmediatePropagation(); deleteSet(); }
    else if (e.shiftKey && !mod && k === 'd' && list().length > 1) { e.preventDefault(); e.stopImmediatePropagation(); duplicateSet(); }
  }, true);

  /* ---------- UI ---------- */
  const ICON = {
    box: '<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><rect x="4" y="5" width="16" height="13" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2.4"/><path d="M14 13l6 6m-6-6v5m0-5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    multi: '<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><rect x="3" y="7" width="10" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="11" y="4" width="10" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 17v4m-2-2h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };
  let chip = null;
  function updateChip() {
    if (!chip) return; const n = set.size;
    chip.hidden = n < 2; chip.querySelector('b').textContent = n;
  }
  function syncButtons() {
    const bb = $('#pjBoxSel'), mb = $('#pjMultiSel');
    if (bb) bb.setAttribute('aria-pressed', String(boxOn || boxOnce));
    if (mb) mb.setAttribute('aria-pressed', String(multiTap));
    document.querySelectorAll('[data-pj-merge]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.pjMerge === mergeMode)));
  }
  function closeMenus() { document.querySelectorAll('.menu-pop').forEach(x => { x.hidden = true; }); document.querySelectorAll('[data-menu]').forEach(x => x.setAttribute('aria-expanded', 'false')); }
  function installUI() {
    const nav = $('#nav');
    if (nav && !$('#pjBoxSel')) {
      const cls = ([...nav.children].find(x => (x.textContent || '').trim() === 'Wire') || {}).className || '';
      const mk = (id, label, icon, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = cls; b.title = title; b.setAttribute('aria-pressed', 'false'); b.innerHTML = icon + '<span>' + label + '</span>'; b.onclick = fn; return b; };
      const box = mk('pjBoxSel', 'Box', ICON.box, 'Box select: drag a rectangle over objects (B). Shift adds.', () => { boxOn = !boxOn; boxOnce = false; if (boxOn && C.mode !== 'object') C.setMode('object'); syncButtons(); C.toast(boxOn ? 'Box select on: drag over objects. Tap Box again to orbit.' : 'Box select off'); });
      const multi = mk('pjMultiSel', 'Multi', ICON.multi, 'Multi-select: each tap adds or removes an object (Shift + click with a mouse)', () => { multiTap = !multiTap; syncButtons(); C.toast(multiTap ? 'Multi-select on: tap objects to add or remove them' : 'Multi-select off'); });
      const lead = nav.querySelector('#pjVpLead');
      const anchor = lead ? lead.nextSibling : nav.firstChild;
      nav.insertBefore(multi, anchor); nav.insertBefore(box, multi);
      chip = document.createElement('button'); chip.type = 'button'; chip.id = 'pjSelChip'; chip.className = cls; chip.hidden = true;
      chip.title = 'Selected objects: tap for actions'; chip.innerHTML = '<b>0</b><span>selected</span>';
      chip.onclick = e => { e.stopPropagation(); openActions(chip); };
      nav.insertBefore(chip, multi.nextSibling);
    }
    const om = $('#objectMenu');
    if (om && !om.querySelector('[data-pj-sel]')) {
      const item = (label, run, group, key, merge) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.pjSel = '1'; b.dataset.pjGroup = group; b.textContent = label; if (merge) { b.dataset.pjMerge = merge; b.setAttribute('role', 'menuitemradio'); } if (key) { const k = document.createElement('kbd'); k.textContent = key; b.append(' ', k); } b.onclick = () => { closeMenus(); run(); }; om.appendChild(b); };
      item('Select all', selectAll, 'Selection', 'A'); item('Select none', selectNone, 'Selection', 'Alt A'); item('Invert selection', invert, 'Selection', 'Ctrl I');
      item('Box select', () => { boxOnce = true; syncButtons(); C.toast('Box select: drag a rectangle'); }, 'Selection', 'B');
      item('Multi-select taps on/off', () => $('#pjMultiSel')?.click(), 'Selection');
      item('Duplicate selected', duplicateSet, 'Selection', 'Shift D'); item('Delete selected', deleteSet, 'Selection', 'X');
      item('Join selected (keeps every edge)', () => join(), 'Merge', 'Ctrl J'); item('Fuse selected (one remeshed surface)', () => fuse(), 'Merge');
      item('Merge as I sculpt: Join', () => setMergeMode('join'), 'Merge', '', 'join'); item('Merge as I sculpt: Fuse', () => setMergeMode('fuse'), 'Merge', '', 'fuse'); item('Merge as I sculpt: Off', () => setMergeMode('off'), 'Merge', '', 'off');
    }
    if (!$('#pj-select-css')) {
      const st = document.createElement('style'); st.id = 'pj-select-css';
      st.textContent = `
#pjBoxSel,#pjMultiSel,#pjSelChip{display:inline-flex;align-items:center;gap:5px;flex:none}
#pjBoxSel[aria-pressed=true],#pjMultiSel[aria-pressed=true]{background:var(--acc)!important;color:var(--accink)!important;border-color:transparent!important}
#pjSelChip{background:#f5a524!important;color:#111!important;border-color:transparent!important;font-weight:700}
#pjSelChip[hidden]{display:none!important}
#pjBoxRect{position:fixed;z-index:80;pointer-events:none;border:1.5px dashed var(--acc);background:color-mix(in srgb,var(--acc) 14%,transparent);border-radius:3px}
#pjBoxRect[hidden]{display:none}
#objectMenu [data-pj-merge][aria-checked=true]::after{content:" ✓";color:var(--acc);font-weight:700}
#pjSelActions{position:fixed;z-index:72;display:flex;flex-direction:column;gap:2px;min-width:230px;padding:6px;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.35)}
#pjSelActions[hidden]{display:none}
#pjSelActions button{min-height:44px;padding:0 10px;border:0;border-radius:8px;background:none;color:var(--ink);text-align:left;font-size:13px}
#pjSelActions button:hover{background:var(--bg)}
#pjSelActions small{padding:4px 10px 2px;color:var(--mut);font-size:11px}
`;
      document.head.appendChild(st);
    }
    syncButtons();
  }
  /* actions for the current set, from the orange "N selected" chip: the quick path on a phone */
  let acts = null;
  function openActions(anchor) {
    if (!acts) {
      acts = document.createElement('section'); acts.id = 'pjSelActions'; acts.hidden = true; document.body.appendChild(acts);
      document.addEventListener('pointerdown', e => { if (!acts.hidden && !acts.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) acts.hidden = true; }, true);
    }
    if (!acts.hidden) { acts.hidden = true; return; }
    acts.innerHTML = '';
    const b = (l, f) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = l; x.onclick = () => { acts.hidden = true; f(); }; acts.appendChild(x); };
    const n = list().length;
    const h = document.createElement('small'); h.textContent = n + ' objects selected'; acts.appendChild(h);
    b('Join into one mesh (keeps every edge)', () => join());
    b('Fuse into one surface (voxel remesh)', () => fuse());
    b('Sculpt across them', () => { C.setMode('sculpt'); C.toast('Sculpt mode: your first stroke ' + (mergeMode === 'off' ? 'stays on the active object (Merge as I sculpt is off)' : (mergeMode === 'fuse' ? 'fuses' : 'joins') + ' the selection')); });
    b('Duplicate', duplicateSet); b('Delete', deleteSet); b('Select none', selectNone);
    acts.hidden = false;
    const r = anchor.getBoundingClientRect(), w = acts.offsetWidth, hh = acts.offsetHeight;
    acts.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    acts.style.top = (r.bottom + 6 + hh < innerHeight ? r.bottom + 6 : Math.max(8, r.top - hh - 6)) + 'px';
  }
  const start = () => { installUI(); setTimeout(installUI, 600); };
  if (document.readyState === 'complete') setTimeout(start, 300); else addEventListener('load', () => setTimeout(start, 300));

  window.PJSelect = Object.freeze({
    onPick, sync, drop, list, selectList, selectAll, selectNone, invert, toggle, join, fuse, deleteSet, duplicateSet,
    setMergeMode, get mergeMode() { return mergeMode; },
    setBox: v => { boxOn = !!v; syncButtons(); }, setMulti: v => { multiTap = !!v; syncButtons(); }
  });
})();
