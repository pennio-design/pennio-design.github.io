/* PJ Studio viewport ambient occlusion.

   A screen-space pass multiplied over the finished frame, so the existing
   shading, antialiasing and colour handling stay exactly as they were:
   1. the visible meshes are drawn once more, at reduced resolution, into a
      normal + depth target (only meshes flagged on a private layer, so
      helpers, lines, the mask overlay and transparent things stay out);
   2. occlusion is estimated from that depth with a normal-oriented spiral
      of samples (Alchemy/SAO style), radius tied to the view distance so it
      reads the same at any zoom;
   3. two depth- and normal-aware blur passes remove the sampling noise;
   4. the result is multiplied onto the canvas;
   5. unlit helpers (gizmo, grid, edit overlays, joint markers, brush ring,
      mask tint, onion skins, motion paths) are held back from the first
      draw and drawn after the multiply, so creases never dim them.

   On by default in every view and shading mode except Wireframe. The switch lives
   in View > Ambient occlusion, the AO button in the viewport bar, the
   Lighting panel and search, and is remembered on this device. Renders and
   saved images include it because they come from the same renderers. */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C) { console.warn('pj-viewport-ao: editor bridge missing'); return; }
  const THREE = C.THREE, LAYER = 29, OVL_BIT = 1 << 30, KEY = 'pj-ao', KEY_S = 'pj-ao-strength';
  const coarse = matchMedia('(pointer:coarse)').matches;
  const AO = {
    on: localStorage.getItem(KEY) !== '0',
    strength: Math.min(1.5, Math.max(0, parseFloat(localStorage.getItem(KEY_S) || '1') || 1)),
    radius: .065,            /* fraction of the visible height at the focus distance */
    intensity: 1.45,
    samples: coarse ? 8 : 12,
    scale: .5,               /* AO buffer size against the drawing buffer */
    maxPixels: coarse ? 6e5 : 1.3e6,
    failed: false,
    hold: false,             /* renders for other passes: no AO */
    only: false,             /* AO pass: output the occlusion alone on white */
    failed2: false,
    depth16: false           /* tests only: force a 16-bit depth buffer, as many phones give */
  };

  /* ---------- shaders ---------- */
  const VS = 'varying vec2 vUv;\nvoid main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const DEPTH = `
    uniform sampler2D tDepth; uniform mat4 uInvProj;
    vec3 viewPos(vec2 uv, float d){ vec4 p = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;
  const aoMat = n => new THREE.ShaderMaterial({
    defines: { NS: n, TURNS: n >= 12 ? '7.0' : '5.0' },
    uniforms: { tDepth: { value: null }, tNormal: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uProjY: { value: 1 }, uOrtho: { value: 0 },
      uAspect: { value: 1 }, uTexelY: { value: 1 }, uRadius: { value: .1 }, uIntensity: { value: .55 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tNormal; uniform float uProjY, uOrtho, uAspect, uTexelY, uRadius, uIntensity;
      ${DEPTH}
      void main(){
        float d = texture2D(tDepth, vUv).x;
        if (d >= .999999) { gl_FragColor = vec4(1.0); return; }
        vec3 P = viewPos(vUv, d);
        vec3 N = normalize(texture2D(tNormal, vUv).xyz * 2.0 - 1.0);
        float ssr = uRadius * uProjY * .5 / (uOrtho > .5 ? 1.0 : max(1e-4, -P.z));
        if (ssr < uTexelY * 1.5) { gl_FragColor = vec4(1.0); return; }
        ssr = min(ssr, .25);
        float ang = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        float r2 = uRadius * uRadius, occ = 0.0;
        for (int i = 0; i < NS; i++) {
          float f = (float(i) + .5) / float(NS), a = ang + f * TURNS * 6.2831853;
          vec2 uv = vUv + vec2(cos(a) * uAspect, sin(a)) * (f * ssr);
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
          float sd = texture2D(tDepth, uv).x;
          if (sd >= .999999) continue;
          vec3 v = viewPos(uv, sd) - P;
          float vv = dot(v, v), fall = max(0.0, 1.0 - vv / r2);
          occ += fall * max(0.0, dot(v, N) - .16 * sqrt(vv)) / (vv + .01 * r2);
        }
        float ao = clamp(1.0 - 2.0 * uIntensity * uRadius * occ / float(NS), 0.0, 1.0);
        gl_FragColor = vec4(ao, ao, ao, 1.0);
      }`
  });
  const blurMat = () => new THREE.ShaderMaterial({
    uniforms: { tAO: { value: null }, tDepth: { value: null }, tNormal: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uDir: { value: new THREE.Vector2() } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tAO, tNormal; uniform vec2 uDir;
      ${DEPTH}
      void main(){
        float d0 = texture2D(tDepth, vUv).x;
        if (d0 >= .999999) { gl_FragColor = vec4(1.0); return; }
        float z0 = -viewPos(vUv, d0).z; vec3 n0 = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
        float sum = 0.0, wsum = 0.0;
        for (int i = -4; i <= 4; i++) {
          vec2 uv = vUv + uDir * float(i);
          float d = texture2D(tDepth, uv).x;
          if (d >= .999999) continue;
          float z = -viewPos(uv, d).z; vec3 n = texture2D(tNormal, uv).xyz * 2.0 - 1.0;
          float w = exp(-float(i * i) / 12.0) * max(0.0, 1.0 - abs(z - z0) / max(z0, 1e-4) * 40.0) * pow(max(0.0, dot(n, n0)), 4.0);
          sum += texture2D(tAO, uv).x * w; wsum += w;
        }
        float ao = wsum > 1e-4 ? sum / wsum : texture2D(tAO, vUv).x;
        gl_FragColor = vec4(ao, ao, ao, 1.0);
      }`
  });
  const compMat = new THREE.ShaderMaterial({
    uniforms: { tAO: { value: null }, uStrength: { value: 1 } },
    vertexShader: VS, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tAO; uniform float uStrength;
      void main(){
        /* AO darkens light; the canvas holds display-encoded colour, so take the gamma root to match. */
        float ao = pow(texture2D(tAO, vUv).x, .4545);
        gl_FragColor = vec4(vec3(clamp(mix(1.0, ao, uStrength), 0.0, 1.0)), 1.0);
      }`
  });
  const normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat); quad.frustumCulled = false; quadScene.add(quad);

  /* ---------- per renderer targets ---------- */
  const states = new WeakMap();
  function stateFor(r) {
    let st = states.get(r); if (st) return st;
    const ok = r.capabilities.isWebGL2 || r.extensions.has('WEBGL_depth_texture');
    st = { ok, w: 0, h: 0, rtN: null, rtA: null, rtB: null, ao: aoMat(AO.samples), blur: blurMat() };
    states.set(r, st); return st;
  }
  function sizeTargets(st, w, h) {
    if (st.w === w && st.h === h && st.rtN && st.d16 === AO.depth16) return;
    [st.rtN, st.rtA, st.rtB].forEach(t => { if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } });
    const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false };
    st.rtN = new THREE.WebGLRenderTarget(w, h, nearest);
    st.rtN.depthTexture = new THREE.DepthTexture(w, h); st.rtN.depthTexture.type = AO.depth16 ? THREE.UnsignedShortType : THREE.UnsignedIntType; st.d16 = AO.depth16;
    const lin = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false };
    st.rtA = new THREE.WebGLRenderTarget(w, h, lin); st.rtB = new THREE.WebGLRenderTarget(w, h, lin);
    st.w = w; st.h = h;
  }

  /* ---------- which meshes cast and receive AO ---------- */
  function eligible(o) {
    if (!o.isMesh) return false;
    const u = o.userData || {}, m = o.material;
    if (u.mk || u.pjHelper || u.aoSkip) return false;
    if (!m) return false;
    const one = Array.isArray(m) ? m[0] : m;
    if (!one || one.visible === false) return false;
    if (one.isShadowMaterial) return true;              /* the shadow catcher: contact shading on the ground */
    if (u.keep) return false;
    if (one.isMeshBasicMaterial || one.isLineBasicMaterial || one.isPointsMaterial || one.isSpriteMaterial) return false;
    if (one.wireframe) return false;
    if (one.transparent && one.opacity < .98) return false;
    return true;
  }
  /* Unlit helpers are drawn after the multiply. Lit transparent meshes stay in the first draw, where the lights reach them. */
  function overlayOf(o) {
    if (o.isLine || o.isPoints || o.isSprite) return true;
    if (!o.isMesh) return false;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    return !!m && (m.isMeshBasicMaterial || (m.isShaderMaterial && !m.lights));
  }
  /* One walk per frame: flag the AO layer, and move overlays to their own layer (masks put back after the frame). */
  function classify(scene, moved) {
    scene.traverse(o => {
      if (eligible(o)) { o.layers.enable(LAYER); return; }
      o.layers.disable(LAYER);
      if (overlayOf(o)) { moved.push(o, o.layers.mask); o.layers.mask = OVL_BIT; }
    });
  }

  /* ---------- focus distance: how far the view is looking ---------- */
  const tmpBox = new THREE.Box3(), tmpV = new THREE.Vector3();
  function visibleHeight(cam, mainCam) {
    if (cam.isOrthographicCamera) return (cam.top - cam.bottom) / (cam.zoom || 1);
    let d;
    if (mainCam && C.orb && Number.isFinite(C.orb.r)) d = C.orb.r;
    else {
      tmpBox.makeEmpty(); C.objs.forEach(o => { if (o.visible) tmpBox.expandByObject(o); });
      d = tmpBox.isEmpty() ? 4 : cam.position.distanceTo(tmpBox.getCenter(tmpV));
    }
    return 2 * Math.max(.05, d) * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  }

  /* ---------- clip planes for the AO pass ----------
     The editor camera keeps near at 0.02 so close-up sculpting never clips. Depth precision
     goes with far/near, and phones often give a 16-bit depth buffer: at near 0.02 that is a
     step of about a centimetre at 4 m, and the steps show as rings of false occlusion on
     smooth surfaces. The AO pass only needs the visible meshes, so it borrows near and far
     planes fitted to them, which makes the steps about a hundred times finer. */
  const sph = new THREE.Sphere(), cBox = new THREE.Box3();
  function fitClip(cam) {
    if (!cam.isPerspectiveCamera) return null;
    cBox.makeEmpty();
    C.objs.forEach(o => { if (o.visible && !(o.userData && (o.userData.mk || o.userData.pjHelper))) cBox.expandByObject(o); });
    if (cBox.isEmpty()) return null;
    cBox.getBoundingSphere(sph);
    const d = cam.position.distanceTo(sph.center);
    const n = Math.max(cam.near, (d - sph.radius) * .85), f = Math.min(cam.far, Math.max((d + sph.radius) * 1.15, n * 4));
    return (n > cam.near * 1.5 || f < cam.far * .5) ? [n, f] : null;
  }

  /* ---------- the pass ---------- */
  const saveClear = new THREE.Color(), dbs = new THREE.Vector2();
  function aoPass(r, scene, cam, mainCam) {
    const st = stateFor(r); if (!st.ok) return;
    r.getDrawingBufferSize(dbs);
    let w = Math.round(dbs.x * AO.scale), h = Math.round(dbs.y * AO.scale);
    const px = w * h; if (px > AO.maxPixels) { const k = Math.sqrt(AO.maxPixels / px); w = Math.round(w * k); h = Math.round(h * k); }
    if (w < 8 || h < 8) return;
    sizeTargets(st, w, h);
    cam.updateMatrixWorld();
    const clip = AO.fitClip === false ? null : fitClip(cam), n0 = cam.near, f0 = cam.far;
    if (clip) { cam.near = clip[0]; cam.far = clip[1]; cam.updateProjectionMatrix(); }
    if (cam.projectionMatrixInverse) cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const prevRT = r.getRenderTarget(), prevAuto = r.autoClear, prevAlpha = r.getClearAlpha(), prevMask = cam.layers.mask, prevBg = scene.background, prevOver = scene.overrideMaterial;
    r.getClearColor(saveClear);
    try {
      /* 1. normals + depth (layers flagged by classify) */
      cam.layers.set(LAYER); scene.background = null; scene.overrideMaterial = normalMat;
      r.setClearColor(0x7f7fff, 1); r.autoClear = true; r.setRenderTarget(st.rtN); r.render(scene, cam);
      cam.layers.mask = prevMask; scene.background = prevBg; scene.overrideMaterial = prevOver;
      /* 2. occlusion */
      const vh = visibleHeight(cam, mainCam), R = Math.max(1e-4, AO.radius * vh), A = st.ao.uniforms;
      A.tDepth.value = st.rtN.depthTexture; A.tNormal.value = st.rtN.texture; A.uInvProj.value.copy(cam.projectionMatrix).invert();
      A.uProjY.value = cam.projectionMatrix.elements[5]; A.uOrtho.value = cam.isOrthographicCamera ? 1 : 0;
      A.uAspect.value = h / w; A.uTexelY.value = 1 / h; A.uRadius.value = R; A.uIntensity.value = AO.intensity;
      quad.material = st.ao; r.setRenderTarget(st.rtA); r.render(quadScene, quadCam);
      /* 3. blur, horizontal then vertical */
      const B = st.blur.uniforms; B.tDepth.value = st.rtN.depthTexture; B.tNormal.value = st.rtN.texture; B.uInvProj.value.copy(A.uInvProj.value);
      quad.material = st.blur;
      B.tAO.value = st.rtA.texture; B.uDir.value.set(1 / w, 0); r.setRenderTarget(st.rtB); r.render(quadScene, quadCam);
      B.tAO.value = st.rtB.texture; B.uDir.value.set(0, 1 / h); r.setRenderTarget(st.rtA); r.render(quadScene, quadCam);
      /* 4. multiply onto the frame */
      compMat.uniforms.tAO.value = st.rtA.texture; compMat.uniforms.uStrength.value = AO.strength;
      quad.material = compMat; r.setRenderTarget(prevRT); r.autoClear = false; r.render(quadScene, quadCam);
    } finally {
      cam.layers.mask = prevMask; scene.background = prevBg; scene.overrideMaterial = prevOver;
      if (clip) { cam.near = n0; cam.far = f0; cam.updateProjectionMatrix(); if (cam.projectionMatrixInverse) cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
      r.setRenderTarget(prevRT); r.autoClear = prevAuto; r.setClearColor(saveClear, prevAlpha);
    }
  }

  /* ---------- overlays, drawn on top of the shaded frame ---------- */
  function drawOverlays(r, orig, scene, cam) {
    const pm = cam.layers.mask, bg = scene.background, auto = r.autoClear, su = r.shadowMap.autoUpdate, au = scene.autoUpdate;
    try {
      /* depth from the first draw is still in the frame, so overlays keep their depth testing; no clear, no background, shadow maps reused */
      cam.layers.mask = OVL_BIT; scene.background = null; r.autoClear = false; r.shadowMap.autoUpdate = false; scene.autoUpdate = false;
      orig.call(r, scene, cam);
    } finally { cam.layers.mask = pm; scene.background = bg; r.autoClear = auto; r.shadowMap.autoUpdate = su; scene.autoUpdate = au; }
  }

  /* ---------- hook every renderer that draws the editor scene ---------- */
  let busy = false;
  function wanted(r, scene, modeOf) {
    if (AO.hold) return false;
    if (!AO.on || AO.failed || busy || scene !== C.scene || r.getRenderTarget() !== null) return false;
    let mode = 'Material'; try { mode = modeOf(); } catch (e) { /* keep default */ }
    return mode !== 'Wireframe' && mode !== 'Wire';
  }
  function patch(r, modeOf, isMain) {
    if (!r || r.__pjAO) return; r.__pjAO = true;
    const orig = r.render;
    r.render = function (scene, camera) {
      if (AO.only && !AO.failed && !busy && scene === C.scene && this.getRenderTarget() === null) {
        busy = true; const mv = [];
        try {
          classify(scene, mv); scene.updateMatrixWorld(true);
          const pc = new THREE.Color(), pa = this.getClearAlpha(); this.getClearColor(pc); this.setClearColor(0xffffff, 1); this.clear(true, true, true); this.setClearColor(pc, pa);
          const au = scene.autoUpdate; scene.autoUpdate = false;
          try { aoPass(this, scene, camera, isMain); } finally { scene.autoUpdate = au; }
        } finally { for (let i = 0; i < mv.length; i += 2) mv[i].layers.mask = mv[i + 1]; busy = false; }
        return;
      }
      if (!wanted(this, scene, modeOf)) return orig.call(this, scene, camera);
      busy = true;
      const moved = [];
      try {
        classify(scene, moved);
        orig.call(this, scene, camera);
        const au = scene.autoUpdate; scene.autoUpdate = false;   /* matrices were updated by the first draw */
        try { aoPass(this, scene, camera, isMain); }
        catch (err) { AO.failed = true; console.warn('Ambient occlusion turned off after an error', err); C.toast('Ambient occlusion is not available on this device'); syncUI(); }
        finally { scene.autoUpdate = au; }
        if (moved.length) drawOverlays(this, orig, scene, camera);
      } finally {
        for (let i = 0; i < moved.length; i += 2) moved[i].layers.mask = moved[i + 1];
        busy = false;
      }
    };
  }
  patch(C.renderer, () => C.mainView && C.mainView.mode, true);
  (C.views || []).forEach(v => patch(v.r, () => v.mode, false));

  /* ---------- switch ---------- */
  function setAO(on, quiet) {
    AO.on = !!on; if (on) AO.failed = false;
    localStorage.setItem(KEY, AO.on ? '1' : '0'); syncUI();
    if (!quiet) C.toast('Ambient occlusion ' + (AO.on ? 'on' : 'off'));
  }
  function setStrength(v) { AO.strength = Math.min(1.5, Math.max(0, +v || 0)); localStorage.setItem(KEY_S, String(AO.strength)); }
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><circle cx="11" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 18c2.6 2 9.4 2 12 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/></svg>';
  function syncUI() {
    const on = AO.on && !AO.failed;
    const vb = document.getElementById('pjAOToggle'); if (vb) vb.setAttribute('aria-pressed', String(on));
    const mi = document.getElementById('pjAOMenu'); if (mi) { mi.setAttribute('aria-checked', String(on)); mi.lastChild.textContent = on ? 'On' : 'Off'; }
    document.querySelectorAll('[data-pj-ao-panel]').forEach(b => b.classList.toggle('on', on));
  }
  function closeMenus() { document.querySelectorAll('.menu-pop').forEach(x => { x.hidden = true; }); document.querySelectorAll('[data-menu]').forEach(x => x.setAttribute('aria-expanded', 'false')); }
  function installUI() {
    const vc = document.getElementById('viewportControls');
    if (vc && !document.getElementById('pjAOToggle')) {
      const g = document.createElement('div'); g.className = 'vp-group'; g.setAttribute('aria-label', 'Shading');
      const b = document.createElement('button'); b.type = 'button'; b.id = 'pjAOToggle'; b.title = 'Ambient occlusion: soft shading in creases and contacts';
      b.setAttribute('aria-label', 'Ambient occlusion'); b.innerHTML = ICON + '<span>AO</span>';
      b.onclick = () => setAO(!(AO.on && !AO.failed));
      g.appendChild(b); vc.appendChild(g);
    }
    const vm = document.getElementById('viewMenu');
    if (vm && !document.getElementById('pjAOMenu')) {
      const b = document.createElement('button'); b.type = 'button'; b.id = 'pjAOMenu'; b.setAttribute('role', 'menuitemcheckbox');
      b.append('Ambient occlusion '); const k = document.createElement('kbd'); b.appendChild(k);
      b.onclick = () => { closeMenus(); setAO(!(AO.on && !AO.failed)); };
      vm.appendChild(b);
    }
    const lp = document.getElementById('lightPanel');
    if (lp && !lp.__pjAOObs) {
      lp.__pjAOObs = new MutationObserver(addPanelRow); lp.__pjAOObs.observe(lp, { childList: true, subtree: true }); addPanelRow();
    }
    if (!document.getElementById('pj-ao-css')) {
      const st = document.createElement('style'); st.id = 'pj-ao-css';
      st.textContent = '#pjAOToggle{display:inline-flex;align-items:center;gap:5px}#pjAOToggle svg{flex:none}#pjAOMenu kbd{font:inherit;font-size:10px;opacity:.65;margin-left:6px}' +
        '.pj-ao-strength{display:flex;align-items:center;gap:8px;font-size:11px}.pj-ao-strength input{flex:1;min-width:0}';
      document.head.appendChild(st);
    }
    syncUI();
  }
  function addPanelRow() {
    const lp = document.getElementById('lightPanel'); if (!lp) return;
    const row = [...lp.querySelectorAll('.row2')].find(r => [...r.children].some(b => b.textContent === 'Shadows'));
    if (!row || row.querySelector('[data-pj-ao-panel]')) return;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.pjAoPanel = '1'; b.textContent = 'Ambient occlusion';
    b.onclick = () => setAO(!(AO.on && !AO.failed)); row.appendChild(b);
    const s = document.createElement('label'); s.className = 'pj-ao-strength'; s.dataset.pjAoPanel = 'strength';
    const i = document.createElement('input'); i.type = 'range'; i.min = '0'; i.max = '1.5'; i.step = '.05'; i.value = String(AO.strength); i.dataset.def = '1';
    const out = document.createElement('span'); out.textContent = Math.round(AO.strength * 100) + '%';
    i.oninput = () => { setStrength(i.value); out.textContent = Math.round(AO.strength * 100) + '%'; };
    s.append('AO strength', i, out); row.after(s);
    syncUI();
  }
  const start = () => setTimeout(installUI, 200);
  if (document.readyState === 'complete') start(); else addEventListener('load', start);

  window.PJAO = Object.freeze({
    get on() { return AO.on && !AO.failed; }, set: setAO, toggle: () => setAO(!(AO.on && !AO.failed)),
    get strength() { return AO.strength; }, setStrength,
    settings: () => ({ on: AO.on, failed: AO.failed, strength: AO.strength, radius: AO.radius, intensity: AO.intensity, samples: AO.samples, scale: AO.scale }),
    /* for tests and tuning: radius, intensity, scale, maxPixels */
    tune: o => { ['radius', 'intensity', 'scale', 'maxPixels'].forEach(k => { if (o && Number.isFinite(o[k])) AO[k] = o[k]; }); ['depth16', 'fitClip'].forEach(k => { if (o && typeof o[k] === 'boolean') AO[k] = o[k]; }); },
    hold: v => { AO.hold = !!v; }, only: v => { AO.only = !!v; },
    eligible
  });
})();
