/* PJ Studio 3D cursor: a point in the scene that new objects appear at and
   that selections, pivots and the view can be sent to.

   Place it: Shift + right-click on the viewport (mouse), or tap the Cursor
   button on the view row and then tap the viewport (touch and pen). It lands
   on the surface under the pointer; off every surface it lands on the floor
   (y = 0), and if the floor is out of reach, on the plane through the view
   centre facing the camera.

   It is drawn as a red and white ring with a crosshair, always the same size
   on screen and always on top. It is a helper, not an object: it is never
   saved, selected or exported, and it is skipped by ambient occlusion.

   While it sits at the world origin, new objects keep the old spread-out
   placement; once it has been moved, Add puts them at the cursor.
   Shift+C puts it back at the origin. Commands are in Search under
   "3D cursor" and in the Object menu. */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C || !C.THREE) return;
  const THREE = C.THREE, cv = C.cv;
  const pos = new THREE.Vector3();
  let armed = false, btn = null;

  /* ---------- the marker ---------- */
  const g = new THREE.Group(); g.name = '3D cursor';
  const mat = c => new THREE.LineBasicMaterial({ color: c, depthTest: false, depthWrite: false, transparent: true, opacity: .95 });
  const red = [], white = [], cross = [], S = 24;
  for (let i = 0; i < S; i++) {
    const a0 = i / S * Math.PI * 2, a1 = (i + 1) / S * Math.PI * 2, seg = [Math.cos(a0), Math.sin(a0), 0, Math.cos(a1), Math.sin(a1), 0];
    (i % 2 ? white : red).push(...seg);
  }
  cross.push(-1.6, 0, 0, -.45, 0, 0, .45, 0, 0, 1.6, 0, 0, 0, -1.6, 0, 0, -.45, 0, 0, .45, 0, 0, 1.6, 0);
  const lines = (arr, c) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return new THREE.LineSegments(geo, mat(c)); };
  [lines(red, 0xff4040), lines(white, 0xffffff), lines(cross, 0x111111)].forEach(l => { tag(l); g.add(l); });
  tag(g);
  C.scene.add(g);
  function tag(o) { o.userData.keep = 1; o.userData.pjHelper = 1; o.userData.aoSkip = 1; o.raycast = () => {}; o.frustumCulled = false; o.renderOrder = 999; o.castShadow = o.receiveShadow = false; return o; }

  /* same size on screen whatever the distance or lens */
  const PX = 11;
  (function tick() {
    requestAnimationFrame(tick);
    const cam = C.cam; if (!cam || !g.parent) return;
    if (g.parent !== C.scene) C.scene.add(g);
    const d = cam.position.distanceTo(pos), hgt = cv.clientHeight || 600;
    const wpp = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / hgt;
    g.position.copy(pos); g.quaternion.copy(cam.quaternion); g.scale.setScalar(Math.max(1e-6, wpp * PX));
  })();

  /* ---------- placing ---------- */
  function hitAt(cx, cy) {
    const r = cv.getBoundingClientRect(), ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, C.cam);
    const meshes = C.objs.filter(o => o.visible && o.isMesh && !o.userData.pjHelper);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) return hit.point.clone();
    const p = new THREE.Vector3();
    if (Math.abs(ray.ray.direction.y) > 1e-4 && ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) && p.distanceTo(C.cam.position) < C.orb.r * 8) return p;
    const n = new THREE.Vector3(); C.cam.getWorldDirection(n);
    return ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, C.orb.t), p) ? p : C.orb.t.clone();
  }
  function place(p, quiet) { pos.copy(p); syncBtn(); if (!quiet) C.toast('3D cursor at ' + fmt(pos)); }
  const fmt = v => [v.x, v.y, v.z].map(n => (Math.abs(n) < 5e-4 ? 0 : n).toFixed(2)).join(', ');
  function arm(on) { armed = on == null ? !armed : !!on; syncBtn(); if (armed) C.toast('Tap the viewport to place the 3D cursor'); }

  addEventListener('pointerdown', e => {
    if (e.target !== cv) return;
    const mouseShiftRight = e.pointerType === 'mouse' && e.button === 2 && e.shiftKey;
    const tapArmed = armed && (e.pointerType !== 'mouse' || e.button === 0);
    if (!mouseShiftRight && !tapArmed) return;
    e.preventDefault(); e.stopImmediatePropagation();
    place(hitAt(e.clientX, e.clientY));
    if (tapArmed) arm(false);
  }, true);
  /* the right-click menu must not open after a Shift + right-click */
  addEventListener('contextmenu', e => { if (e.target === cv && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) return;
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'c') { e.preventDefault(); e.stopImmediatePropagation(); toOrigin(); }
    else if (e.key === 'Escape' && armed) arm(false);
  }, true);

  /* ---------- commands ---------- */
  function toOrigin() { place(new THREE.Vector3(), true); C.toast('3D cursor at the world origin'); }
  function toSelected() {
    const s = C.sel; if (!s || !C.objs.includes(s)) { C.toast('Select an object first'); return; }
    place(s.getWorldPosition(new THREE.Vector3()));
  }
  function selectionToCursor() {
    const s = C.sel; if (!s || !C.objs.includes(s)) { C.toast('Select an object first'); return; }
    C.pushHistory('Selection to cursor');
    const p = pos.clone(); if (s.parent && s.parent !== C.scene) s.parent.worldToLocal(p);
    s.position.copy(p); C.select(s); C.toast(s.name + ' moved to the 3D cursor');
  }
  function viewCursor() { C.orb.t.copy(pos); C.updCam(); C.toast('Orbiting around the 3D cursor'); }
  function toggleShow() { g.visible = !g.visible; C.toast(g.visible ? '3D cursor shown' : '3D cursor hidden'); }

  /* new objects appear at the cursor once it has left the origin */
  C.wrap('newSpot', orig => kind => (pos.lengthSq() > 1e-8 ? [pos.x, kind === 'Plane' ? Math.max(pos.y, .01) : pos.y, pos.z] : orig(kind)));

  /* ---------- UI: a Cursor button on the view row, entries in the Object menu ---------- */
  function syncBtn() { if (btn) { btn.setAttribute('aria-pressed', String(armed)); btn.title = 'Place the 3D cursor: tap, then tap the viewport (mouse: Shift + right-click). Now at ' + fmt(pos); } }
  function buildUI() {
    const nav = document.getElementById('nav');
    if (nav && !btn) {
      btn = document.createElement('button'); btn.type = 'button'; btn.className = 'nv'; btn.textContent = 'Cursor'; btn.id = 'pjCursorBtn';
      btn.setAttribute('aria-pressed', 'false'); btn.onclick = () => arm();
      const pan = [...nav.children].find(b => b.textContent.trim() === 'Pan');
      if (pan) pan.after(btn); else nav.appendChild(btn);
      syncBtn();
    }
    const om = document.getElementById('objectMenu');
    if (om && !om.querySelector('[data-pj-cursor]')) {
      COMMANDS.forEach(([l, run]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.dataset.pjCursor = '1'; b.onclick = () => { om.hidden = true; run(); }; om.appendChild(b); });
    }
  }
  const COMMANDS = [
    ['Place 3D cursor', () => arm(true)],
    ['Cursor to selected', toSelected],
    ['Cursor to world origin', toOrigin],
    ['Selection to cursor', selectionToCursor],
    ['View around cursor', viewCursor],
    ['Show or hide 3D cursor', toggleShow]
  ];
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildUI); else buildUI();
  setTimeout(buildUI, 800);

  window.PJCursor = {
    get position() { return pos.toArray(); },
    set(x, y, z) { place(new THREE.Vector3(x, y, z), true); },
    placeAt: (cx, cy) => place(hitAt(cx, cy), true),
    arm, toOrigin, toSelected, selectionToCursor, viewCursor, toggleShow,
    get armed() { return armed; }, get visible() { return g.visible; },
    commands: () => COMMANDS.slice()
  };
})();
