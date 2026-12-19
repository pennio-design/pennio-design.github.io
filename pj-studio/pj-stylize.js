/* PJ Studio: stylized low-poly render engine, procedural PBR shaders and preset system.
   - Eight procedural looks (no image textures): flat facets with per-plane tone, banded light,
     a paper grain, a height gradient, rim light and a tinted shadow band. They are
     MeshStandardMaterial underneath, so lights, shadows, AO, environment and glTF export still work.
   - One engine switch (SO.sty): no filmic curve, and the shader decodes palette hexes so a colour lit by a white light displays as written.
   - Character and environment presets assign a look and a colour to each ROLE (skin, cloth, ground,
     foliage...), plus lighting, background and fog. Presets can be saved from the current scene.
   Global sliders (bands, amount, softness) are shared uniforms: they change every stylized
   material live, without recompiling. */
(function () {
  'use strict';
  const T = window.THREE, R = window.__pjLookReg;
  if (!T || !R) return;

  /* ---------- procedural shaders ---------- */
  const G = new T.Vector3(0, 1, 1);               /* x bands offset, y amount, z softness multiplier */
  const LOOKS = {
    'Low-poly clay':  { r: .9,  flat: 1, bands: 0, soft: 0,   grain: .04, facet: .10 },
    'Faceted toon':   { r: .8,  flat: 1, bands: 3, soft: .06, grain: .02, facet: .06, shadow: [.78, .74, .95], rim: .25, rimC: '#bfe3ff' },
    'Gouache':        { r: .85, flat: 0, bands: 4, soft: .28, grain: .09, facet: 0,   shadow: [.80, .72, .90] },
    'Paper cut':      { r: 1,   flat: 1, bands: 2, soft: .04, grain: .12, facet: .04, shadow: [.70, .68, .82] },
    'Foliage':        { r: .9,  flat: 1, bands: 3, soft: .10, grain: .05, facet: .14, grad: .35, gradBase: 0, gradSpan: 2.5, shadow: [.60, .78, .70] },
    'Ground patches': { r: 1,   flat: 0, bands: 2, soft: .15, grain: .10, facet: 0,   patchS: .35, patchA: .35, shadow: [.78, .78, .9] },
    'Crystal':        { r: .12, m: .1, flat: 1, bands: 0, soft: 0, grain: 0, facet: .14, rim: .6, rimC: '#ffffff' },
    'Wax print':      { r: .85, flat: 0, bands: 3, soft: .2,  grain: .05, facet: 0, shadow: [.80, .72, .85], wax: 1, c2: '#f2c14e', c3: '#1d2a3a' },
    'Stylized skin':  { r: .65, flat: 0, bands: 4, soft: .30, grain: .03, facet: 0,   shadow: [.95, .70, .65], rim: .15, rimC: '#ffd0b8' }
  };

  const HEAD_V = 'varying vec3 vSP;\n';
  const HEAD_F = [
    'varying vec3 vSP;uniform vec4 spA;uniform vec4 spB;uniform vec3 spS;uniform vec3 spR;uniform vec2 spP;uniform vec3 gS;uniform vec4 spW;uniform vec3 spC2;uniform vec3 spC3;',
    'float spH(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}',
    'float spN(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
    ' return mix(mix(mix(spH(i),spH(i+vec3(1,0,0)),f.x),mix(spH(i+vec3(0,1,0)),spH(i+vec3(1,1,0)),f.x),f.y),',
    '            mix(mix(spH(i+vec3(0,0,1)),spH(i+vec3(1,0,1)),f.x),mix(spH(i+vec3(0,1,1)),spH(i+vec3(1,1,1)),f.x),f.y),f.z);}',
    ''
  ].join('\n');
  const COLOR_PATCH = [
    '#include <color_fragment>',
    '/* palette hexes are display colours: decode them so the lit result encodes back to the same hex */',
    'diffuseColor.rgb=pow(max(diffuseColor.rgb,vec3(0.0)),vec3(2.2));',
    'if(spW.x>0.5){ vec3 wn=abs(normalize(cross(dFdx(vSP),dFdy(vSP)))); vec2 wuv=(wn.y>=wn.x&&wn.y>=wn.z?vSP.xz:(wn.x>=wn.z?vSP.zy:vSP.xy))*5.0; vec2 wc=fract(wuv)-0.5; float wr=length(wc);',
    '  float ring=(1.0-smoothstep(0.34,0.37,wr))-(1.0-smoothstep(0.24,0.27,wr)); float wdot=1.0-smoothstep(0.10,0.13,wr);',
    '  vec2 wc2=fract(wuv+0.5)-0.5; float wd=1.0-smoothstep(0.04,0.07,abs(length(wc2)-0.43));',
    '  diffuseColor.rgb=mix(diffuseColor.rgb,spC2,clamp(ring+wd,0.0,1.0)); diffuseColor.rgb=mix(diffuseColor.rgb,spC3,wdot); }',
    'float spAmt=gS.y;',
    'vec3 spNrm=normalize(cross(dFdx(vSP),dFdy(vSP)));',
    'float spF=spH(floor(spNrm*5.0+0.5)+floor(dot(spNrm,vSP)*2.5));',
    'diffuseColor.rgb*=1.0+(spF-0.5)*spA.w*spAmt;',
    'diffuseColor.rgb*=1.0+(spN(vSP*22.0)-0.5)*spA.z*spAmt;',
    'diffuseColor.rgb*=1.0+(spN(vSP*spP.x)-0.5)*spP.y*spAmt;',
    'float spG=clamp((vSP.y-spB.y)/max(spB.z,0.01),0.0,1.0);',
    'diffuseColor.rgb*=mix(1.0-spB.x,1.0+spB.x*0.3,spG);'
  ].join('\n');
  const OUT_FROM = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );';
  const OUT_TO = [
    '{ if(spA.x>0.5){ float nb=max(1.5,spA.x+gS.x);',
    '   float lum=dot(outgoingLight,vec3(0.2126,0.7152,0.0722));',
    '   float al=max(dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722)),0.02);',
    '   float lt=lum/al*0.85;',
    '   float sl=min(lt,1.0)*nb; float fl=floor(sl); float w=max(0.001,spA.y*gS.z);',
    '   float fr=smoothstep(0.5-w,0.5+w,fract(sl));',
    '   float q=0.26+0.74*((fl+fr)/nb);',
    '   vec3 spTint=mix(vec3(1.0),spS,(1.0-smoothstep(0.0,0.6,q))*min(1.0,gS.y));',
    '   outgoingLight=diffuseColor.rgb*q*spTint; } else { outgoingLight*=0.85; }',
    '  float rm=1.0-clamp(abs(dot(normalize(normal),normalize(vViewPosition))),0.0,1.0);',
    '  outgoingLight+=spR*pow(rm,2.5)*spB.w*gS.y; }',
    'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'
  ].join('\n');

  function make(name, d, col, vc, base) {
    const m = new T.MeshStandardMaterial(Object.assign({}, base, {
      color: vc ? 0xffffff : col, vertexColors: vc, roughness: d.r, metalness: d.m || 0, flatShading: !!d.flat
    }));
    m.extensions = { derivatives: true };
    m.onBeforeCompile = sh => {
      sh.uniforms.spA = { value: new T.Vector4(d.bands || 0, d.soft || 0, d.grain || 0, d.facet || 0) };
      sh.uniforms.spB = { value: new T.Vector4(d.grad || 0, d.gradBase || 0, d.gradSpan || 2, d.rim || 0) };
      sh.uniforms.spS = { value: new T.Vector3(...(d.shadow || [1, 1, 1])) };
      const rc = new T.Color(d.rimC || '#ffffff');
      sh.uniforms.spR = { value: new T.Vector3(rc.r, rc.g, rc.b) };
      sh.uniforms.spP = { value: new T.Vector2(d.patchS || 1, d.patchA || 0) };
      sh.uniforms.gS = { value: G };
      const lin = hex => { const c = new T.Color(hex); return new T.Vector3(Math.pow(c.r, 2.2), Math.pow(c.g, 2.2), Math.pow(c.b, 2.2)); };
      sh.uniforms.spW = { value: new T.Vector4(d.wax ? 1 : 0, 0, 0, 0) };
      sh.uniforms.spC2 = { value: lin(d.c2 || '#ffffff') };
      sh.uniforms.spC3 = { value: lin(d.c3 || '#000000') };
      sh.vertexShader = HEAD_V + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvSP=(modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = HEAD_F + sh.fragmentShader
        .replace('#include <color_fragment>', COLOR_PATCH)
        .replace(OUT_FROM, OUT_TO);
    };
    m.customProgramCacheKey = () => 'pjsty:' + name;
    return m;
  }

  Object.keys(LOOKS).forEach(n => {
    const d = LOOKS[n];
    R.defs[n] = { r: d.r, sh: 'stylized', mk: (col, vc, base) => make(n, d, col, vc, base) };
  });
  R.groups['Stylized'] = Object.keys(LOOKS);

  /* ---------- roles ---------- */
  const NAME_ROLE = [
    [/tree|bush|shrub|leaf|foliage|palm|grass|hedge|plant|canopy/i, 'foliage'],
    [/water|river|lake|pool|pond|sea/i, 'water'],
    [/roof|thatch/i, 'roof'],
    [/hut|house|wall|tower|arch|build|brick|door|window|compound|gate|temple|market|shop|shed/i, 'building'],
    [/ground|floor|terrain|field|path|road|plaza|sand/i, 'ground']
  ];
  function roleOf(o) {
    const n = (o.name || '') + ' ' + (o.userData.kind || '');
    for (const [re, r] of NAME_ROLE) if (re.test(n)) return r;
    if (o.userData.kind === 'Plane') return 'ground';
    if (o.userData.kind === 'Cone') return 'roof';
    return 'prop';
  }
  function rigRoles() {
    const out = [];
    if (!R.rig) return out;
    R.rig.root.traverse(o => {
      if (!o.isMesh || o.userData.mk || o.userData.pjHair) return;
      const mt = o.material;
      if (!o.userData.pjRole) o.userData.pjRole = mt === R.mats.skin ? 'skin' : mt === R.mats.cloth ? 'cloth' : mt === R.mats.eye ? 'eye' : 'accent'; /* remembered: the base material is replaced by the first preset */
      const role = o.userData.pjRole;
      out.push([o, role]);
    });
    return out;
  }

  /* ---------- presets ---------- */
  /* Lighting: key, fill and rim as [colour, intensity, azimuth, elevation], plus ambient. */
  R.LPRE['Stylized day']   = { k: ['#fff3dc', .95, 40, 48], f: ['#cfe0ff', .22, -60, 20], r: ['#ffffff', .25, 190, 30], amb: .32 };
  R.LPRE['Stylized dusk']  = { k: ['#ff9d6e', 1.0, 70, 18],  f: ['#8f86d8', .28, -60, 18], r: ['#ff8fb1', .45, 205, 28], amb: .3 };
  R.LPRE['Stylized night'] = { k: ['#7f9bff', .7, 40, 35],   f: ['#2b3a67', .25, -50, 15], r: ['#ff6f91', .6, 190, 30],  amb: .22 };

  /* Skin tones run from ebony to golden brown. Hair is a solid faceted shape (Afro, Crop, Twin puffs),
     because the rig's own hair is thin line strands that cannot read as coily or dense. */
  const CHAR_PRESETS = {
    'Wax-print hero':  { skin: ['Stylized skin', '#5a3825'], cloth: ['Wax print', '#d9541e'], accent: ['Faceted toon', '#1d2a3a'], eye: ['Faceted toon', '#fbf6ee'], hair: ['Afro', '#14100e'] },
    'Toon hero':       { skin: ['Faceted toon', '#7a4b2f'], cloth: ['Faceted toon', '#2f6fd6'], accent: ['Faceted toon', '#27304a'], eye: ['Faceted toon', '#fbf6ee'], hair: ['Crop', '#14100e'] },
    'Twin puffs':      { skin: ['Stylized skin', '#6b4128'], cloth: ['Wax print', '#2a6fb5'], accent: ['Faceted toon', '#f2c14e'], eye: ['Faceted toon', '#fbf6ee'], hair: ['Twin puffs', '#1a120d'] },
    'Elder, gouache':  { skin: ['Stylized skin', '#3b2219'], cloth: ['Gouache', '#2f7a6a'], accent: ['Gouache', '#3a2a3a'], eye: ['Gouache', '#fbf6ee'], hair: ['Crop', '#d9d6d0'] },
    'Clay model':      { skin: ['Low-poly clay', '#d8d2c8'], cloth: ['Low-poly clay', '#d8d2c8'], accent: ['Low-poly clay', '#c9c2b6'], eye: ['Low-poly clay', '#f3efe8'], hair: ['Afro', '#c9c2b6'] }
  };
  const ENV_PRESETS = {
    'Meadow day': {
      light: 'Stylized day', bg: '#bfe3f5', fog: ['#cfe8f2', .012], expo: 1,
      roles: { ground: ['Ground patches', '#7fb56a'], foliage: ['Foliage', '#3f8f4e'], building: ['Faceted toon', '#e9d9b8'], roof: ['Faceted toon', '#c4623a'], water: ['Gouache', '#4aa3d8'], prop: ['Faceted toon', '#d8c7a4'] } },
    'Dusk village': {
      light: 'Stylized dusk', bg: '#f0a98a', fog: ['#e8a089', .02], expo: 1.05,
      roles: { ground: ['Ground patches', '#b9825a'], foliage: ['Foliage', '#4d6f4a'], building: ['Paper cut', '#f1c9a0'], roof: ['Paper cut', '#7a3b34'], water: ['Gouache', '#6a7fc2'], prop: ['Paper cut', '#d9a77f'] } },
    'Desert noon': {
      light: 'Stylized day', bg: '#f6dfae', fog: ['#f3d9a8', .018], expo: 1.1,
      roles: { ground: ['Ground patches', '#e0b46c'], foliage: ['Foliage', '#7e9b4a'], building: ['Low-poly clay', '#e8c590'], roof: ['Low-poly clay', '#b86a3c'], water: ['Gouache', '#58b3c9'], prop: ['Low-poly clay', '#d6aa72'] } },
    'Night village': {
      light: 'Stylized night', bg: '#0f1530', fog: ['#10173a', .03], expo: 1.2,
      roles: { ground: ['Ground patches', '#2b3a5c'], foliage: ['Foliage', '#1f4a4a'], building: ['Faceted toon', '#52608a'], roof: ['Faceted toon', '#2c2a52'], water: ['Gouache', '#27508f'], prop: ['Faceted toon', '#4a5578'] } },
    'Clay studio': {
      light: 'Stylized day', bg: '#d9d6d0', fog: null, expo: 1,
      roles: { ground: ['Low-poly clay', '#c9c5bd'], foliage: ['Low-poly clay', '#c9c5bd'], building: ['Low-poly clay', '#d6d2ca'], roof: ['Low-poly clay', '#c2bdb4'], water: ['Low-poly clay', '#c9c5bd'], prop: ['Low-poly clay', '#d6d2ca'] } }
  };

  let custom = [];
  try { custom = JSON.parse(localStorage.getItem('pj-style-presets') || '[]'); } catch (e) { custom = []; }
  const saveCustom = () => { try { localStorage.setItem('pj-style-presets', JSON.stringify(custom)); } catch (e) { /* storage full or blocked */ } };

  function apply(o, spec) { if (spec) R.setLook(o, spec[0], spec[1]); }
  function styleHair(style, hex) {
    const rig = R.rig; if (!rig || !rig.hd) return;
    const old = []; rig.root.traverse(o => { if (o.userData.pjHair && o.isGroup) old.push(o); });
    old.forEach(o => o.parent && o.parent.remove(o));
    R.hairState.on = false; R.buildHair();                 /* switch the line strands off */
    if (!style || style === 'None') return;
    const { rx, ry, rz, cy } = rig.hd, grp = new T.Group(); grp.userData.pjHair = 1;
    const shell = (kx, ky, kz, oy, oz) => {
      const g = new T.IcosahedronGeometry(1, 2), P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        let x = P.getX(i) * rx * kx, y = cy + ry * oy + P.getY(i) * ry * ky, z = P.getZ(i) * rz * kz + rz * oz;
        if (z > rz * .25 && y < cy + ry * .42) z = rz * .25;   /* open the face: the hairline sits above the forehead */
        if (y < cy - ry * .15) y = cy - ry * .15;               /* no hair below the ears */
        P.setXYZ(i, x, y, z);
      }
      g.computeVertexNormals(); return g;
    };
    const part = (geo, name) => { const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: hex, side: T.DoubleSide, flatShading: true })); m.name = name; m.userData.pjHair = 1; m.castShadow = m.receiveShadow = true; grp.add(m); R.setLook(m, 'Faceted toon', hex); };
    if (style === 'Afro') part(shell(1.5, 1.38, 1.42, .26, -.12), 'Hair afro');
    else if (style === 'Crop') part(shell(1.07, 1.08, 1.08, .03, -.02), 'Hair crop');
    else if (style === 'Twin puffs') {
      part(shell(1.07, 1.08, 1.08, .03, -.02), 'Hair cap');
      [-1, 1].forEach(sd => { const g = new T.IcosahedronGeometry(1, 1); g.scale(rx * .52, ry * .5, rz * .52); g.translate(sd * rx * .95, cy + ry * .78, -rz * .1); part(g, 'Hair puff'); });
    }
    else if (style === 'Locs') {
      part(shell(1.07, 1.08, 1.08, .03, -.02), 'Hair cap');
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, L = ry * (1.0 + .5 * Math.abs(Math.sin(i * 2.3))); if (Math.cos(a) > .55) continue;
        const g = new T.CylinderGeometry(rx * .09, rx * .06, L, 6, 1); g.translate(0, -L / 2, 0); g.translate(Math.sin(a) * rx * 1.02, cy + ry * .15, Math.cos(a) * rz * 1.0 - rz * .05); part(g, 'Hair loc'); }
    } else if (style === 'Waves') {
      part(shell(1.1, 1.12, 1.1, .05, -.04), 'Hair waves');
      [-1, 1].forEach(sd => { for (let k = 0; k < 3; k++) { const g = new T.IcosahedronGeometry(1, 1); g.scale(rx * .22, ry * (.5 - k * .07), rz * .3); g.translate(sd * rx * (1.02 + k * .04 * (k % 2 ? -1 : 1)), cy - ry * (.25 + k * .38), -rz * .1); part(g, 'Hair wave'); } });
    } else if (style === 'Braids') {
      part(shell(1.07, 1.08, 1.08, .03, -.02), 'Hair cap');
      for (let i = 0; i < 9; i++) { const a = (i / 8 - .5) * Math.PI * 1.45 + Math.PI, L = ry * (1.5 + .15 * (i % 3));
        for (let k = 0; k < 5; k++) { const g = new T.IcosahedronGeometry(1, 0); g.scale(rx * .1, L / 10, rx * .1); g.translate(Math.sin(a) * rx * 1.08, cy + ry * .1 - k * L / 5.2, Math.cos(a) * rz * 1.04 - rz * .08); part(g, 'Hair braid'); } }
    }
    rig.root.add(grp);
    const head = R.J && R.J.head; if (head) { rig.root.remove(grp); head.add(grp); }
  }
  function applyCharacter(spec) {
    const list = rigRoles();
    if (!list.length) return 0;
    /* rig meshes get their look material directly: the viewport's matcap swap does not reach them */
    list.forEach(([o, role]) => { apply(o, spec[role] || spec.accent); const L = R.lookFor(o); if (L) o.material = L; });
    if (spec.hair) styleHair(spec.hair[0], spec.hair[1]);
    R.matsDirty();
    return list.length;
  }
  function applyLighting(name, expo) {
    const L = R.LPRE[name]; if (!L) return;
    R.LS.name = name; Object.assign(R.LS, JSON.parse(JSON.stringify(L)));
    R.LS.expo = expo || 1; R.LS.init = true; R.LS.aces = false;
    R.applyLights(); R.setTone();
  }
  function applyEnvironment(spec) {
    const rigMeshes = new Set(rigRoles().map(x => x[0]));
    let n = 0;
    R.objs.forEach(o => { if (rigMeshes.has(o)) return; if (o.userData.kind === 'Curve') return; apply(o, spec.roles[roleOf(o)] || spec.roles.prop); n++; });
    applyLighting(spec.light, spec.expo);
    const so = R.SO;
    so.bg = 'color'; so.bgc = spec.bg;
    so.fog = spec.fog ? 1 : 0; if (spec.fog) so.fogd = spec.fog[1];
    so.expo = spec.expo || 1;
    R.applySO(); R.matsDirty();
    return n;
  }

  /* ---------- the engine ---------- */
  let prevAO = null;
  function engine(on) {
    const so = R.SO;
    so.sty = on ? 1 : 0;
    if (window.PJAO) {
      if (on) { if (prevAO == null) prevAO = window.PJAO.strength; window.PJAO.setStrength(Math.min(prevAO, .55)); }
      else if (prevAO != null) { window.PJAO.setStrength(prevAO); prevAO = null; }
    }
    R.LS.aces = false;
    R.applySO(); R.setTone(); R.matsDirty();
  }

  function capture(kind) {
    if (kind === 'char') {
      const spec = {};
      rigRoles().forEach(([o, role]) => { if (!spec[role] && o.userData.look) spec[role] = [o.userData.look, o.userData.baseColor || '#ffffff']; });
      return Object.keys(spec).length ? spec : null;
    }
    const roles = {}, rigMeshes = new Set(rigRoles().map(x => x[0]));
    R.objs.forEach(o => { if (rigMeshes.has(o)) return; const r = roleOf(o); if (!roles[r] && o.userData.look) roles[r] = [o.userData.look, o.userData.baseColor || '#ffffff']; });
    if (!Object.keys(roles).length) return null;
    roles.prop = roles.prop || Object.values(roles)[0];
    const so = R.SO;
    return { light: R.LS.name in R.LPRE ? R.LS.name : 'Stylized day', bg: so.bg === 'color' ? so.bgc : '#bfe3f5', fog: so.fog ? ['#cfe8f2', so.fogd] : null, expo: so.expo || 1, roles };
  }

  /* ---------- UI in the World panel ---------- */
  const css = document.createElement('style');
  css.textContent = '#pjSty .grp{margin-top:10px}#pjSty .chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}#pjSty .chips button{min-height:40px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);font-size:12px;color:var(--ink)}#pjSty .chips button.on{background:var(--acc);color:var(--accink);border-color:transparent}#pjSty .fld{display:grid;grid-template-columns:84px minmax(70px,1fr) 44px;gap:6px;align-items:center;font-size:12px;margin:4px 0}#pjSty .fld output{text-align:right}#pjSty .note{font-size:12px;color:var(--mut);margin:6px 0}';
  document.head.appendChild(css);

  const toast = t => { try { window.__pjCore ? window.__pjCore.toast(t) : 0; } catch (e) { /* no toast */ } };
  function chips(host, label, items, onPick, onDel) {
    const h = document.createElement('div'); h.className = 'grp'; h.textContent = label; host.appendChild(h);
    const row = document.createElement('div'); row.className = 'chips';
    items.forEach(([n, del]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => onPick(n);
      if (del) b.oncontextmenu = e => { e.preventDefault(); onDel(n); };
      row.appendChild(b);
    });
    host.appendChild(row); return row;
  }
  function slider(host, label, mn, mx, st, get, set, def) {
    const w = document.createElement('label'); w.className = 'fld';
    const a = document.createElement('span'); a.textContent = label;
    const i = document.createElement('input'); i.type = 'range'; i.min = mn; i.max = mx; i.step = st; i.value = get(); i.dataset.def = def;
    const o = document.createElement('output'); const u = () => o.textContent = (+i.value).toFixed(2);
    u(); i.oninput = () => { set(+i.value); u(); }; w.append(a, i, o); host.appendChild(w);
  }
  function build(host) {
    host.id = 'pjSty';
    const h = document.createElement('div'); h.className = 'grp'; h.textContent = 'Stylized low-poly'; host.appendChild(h);
    const on = !!R.SO.sty;
    const eng = document.createElement('div'); eng.className = 'chips';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = on ? 'Stylized engine: on' : 'Stylized engine: off'; b.className = on ? 'on' : '';
    b.onclick = () => { engine(!R.SO.sty); R.drawWorld(); toast(R.SO.sty ? 'Stylized engine on: flat colour, no filmic curve' : 'Stylized engine off'); };
    eng.appendChild(b); host.appendChild(eng);
    slider(host, 'Light bands', -1, 3, 1, () => G.x, v => { G.x = v; R.matsDirty(); }, 0);
    slider(host, 'Amount', 0, 1.5, .05, () => G.y, v => { G.y = v; }, 1);
    slider(host, 'Softness', .2, 3, .05, () => G.z, v => { G.z = v; }, 1);
    chips(host, 'Character presets', Object.keys(CHAR_PRESETS).map(n => [n]).concat(custom.filter(c => c.kind === 'char').map(c => [c.name, 1])),
      n => { const spec = CHAR_PRESETS[n] || (custom.find(c => c.kind === 'char' && c.name === n) || {}).spec; const k = spec ? applyCharacter(spec) : 0; toast(k ? n + ' on ' + k + ' parts' : 'Build a character first (Character tab)'); if (k) R.setMode('Rendered'); },
      n => { custom = custom.filter(c => !(c.kind === 'char' && c.name === n)); saveCustom(); R.drawWorld(); });
    chips(host, 'Environment presets', Object.keys(ENV_PRESETS).map(n => [n]).concat(custom.filter(c => c.kind === 'env').map(c => [c.name, 1])),
      n => { const spec = ENV_PRESETS[n] || (custom.find(c => c.kind === 'env' && c.name === n) || {}).spec; if (!spec) return; if (!R.SO.sty) engine(true); const k = applyEnvironment(spec); toast(n + ' on ' + k + ' objects'); R.setMode('Rendered'); R.drawWorld(); },
      n => { custom = custom.filter(c => !(c.kind === 'env' && c.name === n)); saveCustom(); R.drawWorld(); });
    const sv = document.createElement('div'); sv.className = 'chips';
    [['Save character preset', 'char'], ['Save environment preset', 'env']].forEach(([l, kind]) => {
      const x = document.createElement('button'); x.type = 'button'; x.textContent = l;
      x.onclick = () => { const spec = capture(kind); if (!spec) return toast('Give the ' + (kind === 'char' ? 'character' : 'scene') + ' a stylized look first'); const name = (kind === 'char' ? 'Character ' : 'Scene ') + (custom.filter(c => c.kind === kind).length + 1); custom.push({ kind, name, spec }); saveCustom(); R.drawWorld(); toast('Saved as ' + name); };
      sv.appendChild(x);
    });
    host.appendChild(sv);
    const n = document.createElement('p'); n.className = 'note'; n.textContent = 'Presets give each role (skin, cloth, ground, foliage, buildings, roofs, water) a look and a colour, then set the lighting, sky and fog. Roles come from object names and shape. Right-click a saved preset to delete it. Single objects: Materials, Stylized.';
    host.appendChild(n);
  }
  const world = document.getElementById('world');
  if (world) {
    const ensure = () => { if (world.children.length && !world.querySelector('#pjSty')) { const s = document.createElement('div'); build(s); world.appendChild(s); } };
    const mo = new MutationObserver(() => { mo.disconnect(); ensure(); mo.observe(world, { childList: true }); });
    mo.observe(world, { childList: true });
    ensure();
  }

  window.PJStyle = Object.freeze({ looks: () => Object.keys(LOOKS), characters: () => Object.keys(CHAR_PRESETS), environments: () => Object.keys(ENV_PRESETS),
    engine, styleHair, applyCharacter: n => applyCharacter(CHAR_PRESETS[n]), applyEnvironment: n => applyEnvironment(ENV_PRESETS[n]), roleOf, global: G, capture });
})();
