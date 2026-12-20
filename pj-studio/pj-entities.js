/* PJ Studio scene entities: the character, lights and the shot camera behave like objects.
   Tap to select, move/rotate with the gizmo, edit in Properties, list in the outliner, save with the project.
   Icons are viewport helpers (pjHelper): they never appear in a render. */
(function () {
  'use strict';
  var B = window.__pjEnt;
  if (!B) return;
  var T = B.THREE, scene = B.scene;
  var lights = [];            // light groups
  var camEnt = null;          // group that mirrors CV.shot
  var camKey = '', camMat = new T.Matrix4();
  var rawRay = T.Mesh.prototype.raycast;

  function $(s) { return document.querySelector(s); }
  function tag(o, root) {
    o.userData.pjHelper = 1; o.userData.aoSkip = 1; o.userData.keep = 1; o.userData.entRoot = root;
    o.castShadow = o.receiveShadow = false; o.frustumCulled = false; o.renderOrder = 998; return o;
  }
  function lineMat(col) { return new T.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: .95 }); }
  function segs(pts, col, root) {
    var g = new T.BufferGeometry().setFromPoints(pts); var l = new T.LineSegments(g, lineMat(col)); l.raycast = function () {}; return tag(l, root);
  }
  function circle(r, n, z) {
    var p = []; for (var i = 0; i < n; i++) { var a = i / n * 6.2832, b = (i + 1) / n * 6.2832; p.push(new T.Vector3(Math.cos(a) * r, Math.sin(a) * r, z || 0), new T.Vector3(Math.cos(b) * r, Math.sin(b) * r, z || 0)); }
    return p;
  }
  function pickBall(root, r) {
    var m = new T.Mesh(new T.SphereGeometry(r, 8, 6), new T.MeshBasicMaterial({ visible: false }));
    m.userData.entPick = root; tag(m, root); m.raycast = rawRay; m.name = 'pick'; return m;
  }

  /* ---------- lights ---------- */
  var DEFAULTS = { point: { i: 1.0, name: 'Point light' }, sun: { i: 0.8, name: 'Sun light' }, spot: { i: 1.3, name: 'Spot light' } };
  function makeLight(d) {
    var type = d.type || 'point', g = new T.Group();
    g.name = d.name || DEFAULTS[type].name;
    var e = g.userData.ent = { kind: 'Light', type: type, color: d.color || '#ffffff', i: d.i != null ? d.i : DEFAULTS[type].i, angle: d.angle || 35, pen: d.pen != null ? d.pen : .35, dist: d.dist || 0, shadow: d.shadow !== false };
    var L;
    if (type === 'point') L = new T.PointLight(e.color, e.i, e.dist, 1);
    else if (type === 'sun') L = new T.DirectionalLight(e.color, e.i);
    else L = new T.SpotLight(e.color, e.i, e.dist, e.angle * Math.PI / 180, e.pen, 1);
    L.userData.entLight = 1; g.add(L);
    if (type !== 'point') { L.target.position.set(0, 0, -1); g.add(L.target); }
    g.userData.light = L; g.userData.keys = [];
    var col = new T.Color(e.color).getHex(), pts;
    if (type === 'point') { pts = circle(.16, 16).concat(circle(.16, 16).map(function (v) { return new T.Vector3(v.x, 0, v.y); }), circle(.16, 16).map(function (v) { return new T.Vector3(0, v.x, v.y); })); g.add(segs(pts, col, g)); }
    else if (type === 'sun') {
      pts = circle(.16, 16); for (var k = 0; k < 8; k++) { var a = k / 8 * 6.2832; pts.push(new T.Vector3(Math.cos(a) * .22, Math.sin(a) * .22, 0), new T.Vector3(Math.cos(a) * .36, Math.sin(a) * .36, 0)); }
      pts.push(new T.Vector3(0, 0, 0), new T.Vector3(0, 0, -1.6), new T.Vector3(0, 0, -1.6), new T.Vector3(.07, 0, -1.4), new T.Vector3(0, 0, -1.6), new T.Vector3(-.07, 0, -1.4));
      g.add(segs(pts, col, g));
    } else {
      pts = []; var r = Math.tan(e.angle * Math.PI / 180) * .6; pts = circle(r, 20, -.6);
      for (var q = 0; q < 4; q++) { var b = q / 4 * 6.2832; pts.push(new T.Vector3(0, 0, 0), new T.Vector3(Math.cos(b) * r, Math.sin(b) * r, -.6)); }
      g.add(segs(pts, col, g)); g.userData.spotIcon = g.children[g.children.length - 1];
    }
    g.add(pickBall(g, .28));
    applyLight(g);
    var p = d.p || [0, 3, 0]; g.position.set(p[0], p[1], p[2]);
    if (d.q) g.quaternion.set(d.q[0], d.q[1], d.q[2], d.q[3]);
    scene.add(g); lights.push(g); return g;
  }
  function applyLight(g) {
    var e = g.userData.ent, L = g.userData.light;
    L.color.set(e.color); L.intensity = e.i;
    if (e.type !== 'point') { L.castShadow = !!e.shadow; if (L.castShadow) { L.shadow.mapSize.set(1024, 1024); L.shadow.bias = -.0004; if (e.type === 'sun') Object.assign(L.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: .5, far: 40 }); } }
    if (e.type === 'point') { L.distance = e.dist; }
    if (e.type === 'spot') { L.angle = e.angle * Math.PI / 180; L.penumbra = e.pen; L.distance = e.dist; }
    g.traverse(function (o) { if (o.isLineSegments && o.userData.entRoot === g) o.material.color.set(e.color); });
    if (e.type === 'spot' && g.userData.spotIcon) {
      var r = Math.tan(Math.max(.05, e.angle) * Math.PI / 180) * .6, pts = circle(r, 20, -.6);
      for (var q = 0; q < 4; q++) { var b = q / 4 * 6.2832; pts.push(new T.Vector3(0, 0, 0), new T.Vector3(Math.cos(b) * r, Math.sin(b) * r, -.6)); }
      g.userData.spotIcon.geometry.setFromPoints(pts);
    }
    g.userData.light.shadow && (g.userData.light.shadow.needsUpdate = true);
  }
  function aimAt(g, target) {
    var o = new T.Object3D(); o.position.copy(g.position); o.up.set(0, 1, 0); o.lookAt(target); g.quaternion.copy(o.quaternion);
  }
  function addLight(type) {
    var t = B.orb.t, g = makeLight({ type: type, p: [t.x + 1.6, t.y + 2.6, t.z + 1.6] });
    if (type !== 'point') aimAt(g, t);
    B.select(g); B.drawScene(); B.toast(g.name + ' added. Move it with the gizmo, edit it in Properties.');
    return g;
  }
  function removeLight(g) {
    var i = lights.indexOf(g); if (i < 0) return; lights.splice(i, 1); scene.remove(g);
    g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose(); });
    if (B.sel === g) B.select(null); else B.drawScene();
  }

  /* ---------- shot camera as an object ---------- */
  function shotPos(c) {
    return new T.Vector3(c.t[0] + c.r * Math.sin(c.ph) * Math.sin(c.th), c.t[1] + c.r * Math.cos(c.ph), c.t[2] + c.r * Math.sin(c.ph) * Math.cos(c.th));
  }
  function makeCamEnt() {
    var g = new T.Group(); g.name = 'Camera'; g.userData.ent = { kind: 'Camera' }; g.userData.keys = [];
    var c = 0xff9a3c, s = .22, p = [];
    var box = [[-s, -s * .7, -s * .5], [s, -s * .7, -s * .5], [s, s * .7, -s * .5], [-s, s * .7, -s * .5], [-s, -s * .7, s * .5], [s, -s * .7, s * .5], [s, s * .7, s * .5], [-s, s * .7, s * .5]].map(function (a) { return new T.Vector3(a[0], a[1], a[2]); });
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(function (e) { p.push(box[e[0]], box[e[1]]); });
    var f = [[-.14, -.1, -.5 - .3], [.14, -.1, -.5 - .3], [.14, .1, -.5 - .3], [-.14, .1, -.5 - .3]].map(function (a) { return new T.Vector3(a[0], a[1], a[2]); });
    for (var i = 0; i < 4; i++) { p.push(new T.Vector3(0, 0, -.5 * s * 2 * 0 - s * .5), f[i], f[i], f[(i + 1) % 4]); }
    g.add(segs(p, c, g)); g.add(pickBall(g, .34)); scene.add(g); return g;
  }
  function shotToEnt() {
    var c = B.CV.shot; if (!c || !camEnt) return;
    var P = shotPos(c), o = new T.Object3D(); o.position.copy(P); o.up.set(0, 1, 0); o.lookAt(new T.Vector3(c.t[0], c.t[1], c.t[2])); if (c.roll) o.rotateZ(c.roll);
    camEnt.position.copy(P); camEnt.quaternion.copy(o.quaternion); camEnt.scale.set(1, 1, 1); camEnt.updateMatrixWorld(true);
  }
  function entToShot() {
    var c = B.CV.shot; if (!c || !camEnt) return;
    var P = camEnt.position.clone(), q = camEnt.quaternion.clone(), r = c.r || 5;
    var fwd = new T.Vector3(0, 0, -1).applyQuaternion(q), Tn = P.clone().addScaledVector(fwd, r), d = P.clone().sub(Tn);
    var ref = new T.Object3D(); ref.position.copy(P); ref.up.set(0, 1, 0); ref.lookAt(Tn);
    var rel = ref.quaternion.clone().invert().multiply(q), roll = 2 * Math.atan2(rel.z, rel.w); if (roll > Math.PI) roll -= 2 * Math.PI; if (roll < -Math.PI) roll += 2 * Math.PI;
    c.t = [Tn.x, Tn.y, Tn.z]; c.th = Math.atan2(d.x, d.z); c.ph = Math.acos(Math.max(-1, Math.min(1, d.y / r))); c.roll = roll;
  }
  function addCamera() {
    var CV = B.CV;
    if (!CV.shot) { var s = B.cvSnap(); s.th += .8; CV.shot = s; }
    ensureCam(); B.select(camEnt); B.drawScene(); B.toast('Camera is an object now. Move it with the gizmo; Look through to see its frame.');
  }
  function ensureCam() { if (!camEnt) { camEnt = makeCamEnt(); camKey = ''; } shotToEnt(); camKey = JSON.stringify(B.CV.shot); camMat.copy(camEnt.matrix); }
  function syncCam() {
    var CV = B.CV;
    if (!CV.shot) { if (camEnt) { if (B.sel === camEnt) B.select(null); scene.remove(camEnt); camEnt = null; B.drawScene(); } return; }
    if (!camEnt) { camEnt = makeCamEnt(); camKey = ''; B.drawScene(); }
    camEnt.visible = !CV.look && CV.show;
    var key = JSON.stringify(CV.shot);
    camEnt.updateMatrix();
    if (key !== camKey) { shotToEnt(); camKey = key; camMat.copy(camEnt.matrix); }
    else if (!camEnt.matrix.equals(camMat) && !CV.look) { entToShot(); camKey = JSON.stringify(CV.shot); camMat.copy(camEnt.matrix); }
    camEnt.scale.set(1, 1, 1);
  }

  /* ---------- selection ---------- */
  function charRoot() { return B.rig && B.rig.root; }
  function is(o) { var y = !!o && (lights.indexOf(o) >= 0 || o === camEnt || o === charRoot()); if (y && !o.userData.keys) o.userData.keys = []; return y; }
  function allPickers() {
    var a = []; lights.forEach(function (g) { if (g.visible) g.children.forEach(function (c) { if (c.userData.entPick) a.push(c); }); });
    if (camEnt && camEnt.visible) camEnt.children.forEach(function (c) { if (c.userData.entPick) a.push(c); });
    return a;
  }
  function onPick(ray, h, e) {
    if (B.mode !== 'object' || B.tool === 'sculpt') return false;
    var best = h ? h.distance : Infinity, win = null;
    var ph = ray.intersectObjects(allPickers(), false)[0];
    if (ph && ph.distance < best) { best = ph.distance; win = ph.object.userData.entPick; }
    var rr = charRoot();
    if (rr && rr.visible) {
      var ch = ray.intersectObject(rr, true).filter(function (x) { return x.object.isMesh && x.object.visible && !x.object.userData.mk && !x.object.userData.pjHelper; })[0];
      if (ch && ch.distance < best) { best = ch.distance; win = rr; }
    }
    if (!win) return false;
    if (win && !win.userData.keys) win.userData.keys = [];
    if (win === rr) { rr.userData.kind = 'Character'; if (!rr.name) rr.name = 'Character'; }
    B.select(win); return true;
  }

  /* ---------- outliner + properties ---------- */
  function rows(p) {
    var list = [];
    var rr = charRoot(); if (rr) { if (!rr.name) rr.name = 'Character'; list.push([rr, '#e8662a', 'Character']); }
    if (camEnt) list.push([camEnt, '#ff9a3c', 'Camera']);
    lights.forEach(function (g) { list.push([g, g.userData.ent.color, g.name]); });
    if (!list.length) return;
    var h = document.createElement('div'); h.className = 'grp'; h.textContent = 'Character, camera, lights'; p.appendChild(h);
    list.forEach(function (it) {
      var o = it[0], r = document.createElement('div'); r.className = 'row' + (o === B.sel ? ' sel' : '');
      var n = document.createElement('button'); n.className = 'nm'; n.innerHTML = '<span class="sw" style="background:' + it[1] + '"></span>'; n.append(o.name || it[2]);
      n.onclick = function () { B.select(o); B.setTab('props'); };
      var v = document.createElement('button'); v.className = 'eye' + (o.visible ? '' : ' off'); v.textContent = o.visible ? 'Hide' : 'Show';
      v.onclick = function () { o.visible = !o.visible; B.drawScene(); };
      r.append(n, v); p.appendChild(r);
    });
  }
  function listAll() {
    var list = [], rr = charRoot();
    if (rr) { if (!rr.name) rr.name = 'Character'; list.push(rr); }
    if (camEnt) list.push(camEnt);
    lights.forEach(function (g) { list.push(g); });
    return list;
  }
  function sig() { return listAll().map(function (o) { return o.uuid + o.name + o.visible; }).join(); }
  function mini(out, el) {
    listAll().forEach(function (o) {
      var row = el('div'), n = el('button'), v = el('button'); n.type = v.type = 'button'; n.textContent = o.name; n.className = o === B.sel ? 'on' : '';
      n.onclick = function () { B.select(o); }; v.textContent = o.visible ? '\u25cf' : '\u25cb'; v.setAttribute('aria-label', (o.visible ? 'Hide ' : 'Show ') + o.name);
      v.onclick = function () { o.visible = !o.visible; }; row.append(n, v); out.append(row);
    });
  }
  function fld(p, label, mn, mx, st, get, set, def) {
    var f = document.createElement('label'); f.className = 'fld'; var s = document.createElement('span'); s.textContent = label;
    var i = document.createElement('input'); i.type = 'range'; i.min = mn; i.max = mx; i.step = st; i.value = get(); i.dataset.def = def != null ? def : get();
    var out = document.createElement('output'); out.textContent = (+i.value).toFixed(st < 1 ? 2 : 0);
    i.oninput = function () { set(+i.value); out.textContent = (+i.value).toFixed(st < 1 ? 2 : 0); };
    f.append(s, i, out); p.appendChild(f); return i;
  }
  function head(p, t) { var d = document.createElement('div'); d.className = 'grp'; d.textContent = t; p.appendChild(d); }
  function btns(p, list) { var d = document.createElement('div'); d.className = 'btns'; list.forEach(function (x) { var b = document.createElement('button'); b.className = 'pill' + (x[2] ? ' ' + x[2] : ''); b.textContent = x[0]; b.onclick = x[1]; d.appendChild(b); }); p.appendChild(d); }
  function nameField(p, o) {
    var nm = document.createElement('input'); nm.type = 'text'; nm.value = o.name; nm.setAttribute('aria-label', 'Name'); nm.oninput = function () { o.name = nm.value; }; nm.onchange = B.drawScene; p.appendChild(nm);
  }
  function xyz(p, o) {
    head(p, 'Position');
    ['x', 'y', 'z'].forEach(function (a) { fld(p, a, -20, 20, .05, function () { return o.position[a]; }, function (v) { o.position[a] = v; }, 0); });
    head(p, 'Rotation (degrees)');
    var e = new T.Euler().setFromQuaternion(o.quaternion, 'YXZ');
    var st = { x: e.x, y: e.y, z: e.z };
    ['x', 'y', 'z'].forEach(function (a) { fld(p, a + ' deg', -180, 180, 1, function () { return Math.round(st[a] * 57.29578); }, function (v) { st[a] = v / 57.29578; o.quaternion.setFromEuler(new T.Euler(st.x, st.y, st.z, 'YXZ')); }, 0); });
  }
  function props(p, o) {
    if (!is(o)) return false;
    nameField(p, o);
    var rr = charRoot();
    if (o === rr) {
      head(p, 'Character');
      fld(p, 'x', -20, 20, .05, function () { return o.position.x; }, function (v) { o.position.x = v; }, 0);
      fld(p, 'z', -20, 20, .05, function () { return o.position.z; }, function (v) { o.position.z = v; }, 0);
      fld(p, 'Turn (deg)', -180, 180, 1, function () { return Math.round(o.rotation.y * 57.29578); }, function (v) { o.rotation.y = v / 57.29578; }, 0);
      fld(p, 'Size', .2, 3, .01, function () { return o.scale.x; }, function (v) { o.scale.setScalar(v); }, o.scale.x);
      btns(p, [['Pose joints', function () { B.setTab('char'); }, 'pri'], ['Ears and hair', function () { B.setTab('char'); }], ['Frame', function () { B.orb.t.copy(o.position).setY(o.position.y + .9); B.orb.r = 4.5; B.updCam(); }]]);
      var d = document.createElement('div'); d.className = 'empty'; d.textContent = 'Tap the body in the viewport to select the whole character. Use the Character tab to pose joints, change ears, hair and looks.'; p.appendChild(d);
      return true;
    }
    if (o === camEnt) {
      var CV = B.CV;
      head(p, 'Shot camera');
      fld(p, 'Lens (mm)', 14, 200, 1, function () { var f = (CV.shot && CV.shot.fov) || B.cam.fov; return Math.round(24 / (2 * Math.tan(f * Math.PI / 360))); }, function (v) { if (CV.shot) { CV.shot.fov = 2 * Math.atan(24 / (2 * v)) * 180 / Math.PI; } }, 35);
      fld(p, 'Focus distance', .5, 60, .1, function () { return CV.shot ? CV.shot.r : 5; }, function (v) { if (CV.shot) { CV.shot.r = v; } }, 5);
      btns(p, [['Look through', function () { B.cvLook(true); }, 'pri'], ['Set to my view', function () { CV.shot = B.cvSnap(); }], ['Delete', function () { if (CV.look) B.cvLook(false); CV.shot = null; CV.lockCam = false; CV.lockView = false; syncCam(); B.toast('Camera removed'); }]]);
      var d2 = document.createElement('div'); d2.className = 'empty'; d2.textContent = 'Move and rotate the camera with the gizmo. The frame and lens show in the viewport; the render uses this camera.'; p.appendChild(d2);
      return true;
    }
    var e = o.userData.ent; head(p, e.type === 'sun' ? 'Sun light' : e.type === 'spot' ? 'Spot light' : 'Point light');
    var c = document.createElement('div'); c.className = 'fld'; c.innerHTML = '<span>Color</span>'; var ci = document.createElement('input'); ci.type = 'color'; ci.value = e.color; ci.oninput = function () { e.color = ci.value; applyLight(o); }; c.appendChild(ci); p.appendChild(c);
    fld(p, 'Intensity', 0, 4, .05, function () { return e.i; }, function (v) { e.i = v; applyLight(o); }, DEFAULTS[e.type].i);
    if (e.type === 'spot') { fld(p, 'Cone (deg)', 5, 80, 1, function () { return e.angle; }, function (v) { e.angle = v; applyLight(o); }, 35); fld(p, 'Softness', 0, 1, .01, function () { return e.pen; }, function (v) { e.pen = v; applyLight(o); }, .35); }
    if (e.type !== 'sun') fld(p, 'Range (0 = far)', 0, 60, .5, function () { return e.dist; }, function (v) { e.dist = v; applyLight(o); }, 0);
    if (e.type !== 'point') btns(p, [[e.shadow ? 'Shadows: on' : 'Shadows: off', function () { e.shadow = !e.shadow; applyLight(o); B.drawProps(); }]]);
    xyz(p, o);
    btns(p, [['Aim at selection center', function () { aimAt(o, B.orb.t); }], ['Duplicate', function () { var d = makeLight({ type: e.type, color: e.color, i: e.i, angle: e.angle, pen: e.pen, dist: e.dist, shadow: e.shadow, p: [o.position.x + .8, o.position.y, o.position.z], q: o.quaternion.toArray(), name: o.name + ' copy' }); B.select(d); B.drawScene(); }], ['Delete', function () { removeLight(o); B.toast('Light deleted'); }]]);
    return true;
  }

  /* ---------- save / load ---------- */
  function save() {
    return lights.map(function (g) { var e = g.userData.ent; return { kind: 'Light', type: e.type, name: g.name, color: e.color, i: e.i, angle: e.angle, pen: e.pen, dist: e.dist, shadow: e.shadow, p: g.position.toArray(), q: g.quaternion.toArray(), vis: g.visible }; });
  }
  function load(arr) {
    lights.slice().forEach(function (g) { scene.remove(g); g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }); lights.length = 0;
    (arr || []).forEach(function (d) { if (d && d.kind === 'Light') { var g = makeLight(d); g.visible = d.vis !== false; } });
  }

  /* ---------- Add menu, keys, loop ---------- */
  var addm = $('#add');
  if (addm) {
    [['Point light', function () { addLight('point'); }], ['Sun light', function () { addLight('sun'); }], ['Spot light', function () { addLight('spot'); }], ['Camera', addCamera]].forEach(function (x) {
      var b = document.createElement('button'); b.textContent = x[0]; b.dataset.ent = x[0]; b.onclick = function () { x[1](); addm.classList.remove('on'); var ab = $('#addb'); ab && ab.setAttribute('aria-expanded', 'false'); }; addm.appendChild(b);
    });
  }
  addEventListener('keydown', function (e) {
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
    var s = B.sel; if (!s) return;
    if (lights.indexOf(s) >= 0) { e.preventDefault(); e.stopPropagation(); removeLight(s); B.toast('Light deleted'); }
    else if (s === camEnt) { e.preventDefault(); e.stopPropagation(); var CV = B.CV; if (CV.look) B.cvLook(false); CV.shot = null; syncCam(); B.toast('Camera removed'); }
  }, true);
  function loop() { try { syncCam(); } catch (err) { /* keep the editor alive */ } requestAnimationFrame(loop); }
  requestAnimationFrame(loop);

  window.PJEnt = { sig: sig, mini: mini, is: is, onPick: onPick, rows: rows, props: props, save: save, load: load, addLight: addLight, addCamera: addCamera, removeLight: removeLight,
    get lights() { return lights; }, get camera() { return camEnt; } };
})();
