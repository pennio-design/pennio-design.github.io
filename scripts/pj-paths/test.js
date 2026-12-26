/* Paths, arrays that follow them, shape sliders, typed amounts for picked points, and coming back to the app.
   node scripts/pj-paths/test.js [array,path,sizes,points,back,phone] [shots folder]   (repo served on :3000; each part is its own browser) */
const { chromium } = require('playwright');
const want = (process.argv[2] || 'array,path,sizes,points,back,phone').split(','), dir = process.argv[3]; let bad = 0;
const ok = (v, m, x) => { if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + m + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
const lib = () => {
  const C = __pjCore, V = C.THREE.Vector3; Element.prototype.setPointerCapture = Element.prototype.releasePointerCapture = () => {};
  window.T = {
    V, wait: ms => new Promise(r => setTimeout(r, ms)),
    clear() { C.objs.slice().forEach(o => { C.scene.remove(o); C.objs.splice(C.objs.indexOf(o), 1); }); C.select(null); },
    /* the copies on screen, each as the middle of its points in the world */
    copies(o, n) { const c = o.children.find(k => k.userData.modMesh), p = c.geometry.attributes.position, per = p.count / n, out = []; o.updateWorldMatrix(true, true); for (let j = 0; j < n; j++) { const s = new V(), v = new V(); for (let i = 0; i < per; i++) s.add(v.fromBufferAttribute(p, j * per + i)); out.push(s.divideScalar(per).applyMatrix4(o.matrixWorld)); } return out; },
    ev(t, el, x, y, id) { el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: id || 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y })); }
  };
};
async function open(o) {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext(Object.assign({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }, o))).newPage();
  p.on('pageerror', e => /createRadialGradient/.test(e.message) || ok(false, 'page error', e.message));
  await p.goto('http://localhost:3000/pj-studio/?test=1'); await p.waitForFunction(() => window.__pjCore && window.PJModes && window.PJPaths && window.PJTransform); await p.waitForTimeout(1200); await p.evaluate(lib);
  p.shot = n => dir ? p.screenshot({ path: dir + '/' + n + '.png' }) : null; return { b, p };
}
/* a talking drum: two rims lying flat, and one string at the edge */
const drum = async () => {
  const C = __pjCore; T.clear(); const rim = y => { const m = C.add('Torus', { p: [0, y, 0], r: [Math.PI / 2, 0, 0], name: 'Rim ' + y }); return m; }; const a = rim(.4), b = rim(1.6);
  const s = C.add('Cylinder', { p: [.5, 1, 0], s: [.04, 1, .04], name: 'String' }); C.select(s); return true;
};
const PART = {
  async array() {
    const { b, p } = await open(); await p.evaluate(drum);
    const r = await p.evaluate(async () => {
      const C = __pjCore, s = C.sel, o = {}, rim = C.objs[0]; const def = x => { s.userData.mods = [Object.assign({ t: 'array', on: 1, kd: 'line', n: 3, dx: 1.2, dy: 0, dz: 0, tg: '', tn: '', ax: -1, fa: 360, rr: 1, al: 1, st: 0 }, x)]; };
      const go = async (x, n) => { def(x); await T.wait(500); return T.copies(s, n || x.n); }, rad = L => L.map(v => Math.hypot(v.x, v.z));
      let L = await go({ kd: 'round', n: 24, tg: rim.uuid }); o.radius = [Math.min(...rad(L)), Math.max(...rad(L))]; o.y = [Math.min(...L.map(v => v.y)), Math.max(...L.map(v => v.y))];
      const A = L.map(v => Math.atan2(v.z, v.x)).sort((a, b) => a - b); o.gaps = A.slice(1).map((v, i) => v - A[i]).reduce((a, g) => [Math.min(a[0], g), Math.max(a[1], g)], [9, 0]);
      rim.scale.set(1.5, 1.5, 1); L = await go({ kd: 'path', n: 20, tg: rim.uuid }); o.path = [Math.min(...rad(L)), Math.max(...rad(L)), L[0].y]; rim.scale.set(1, 1, 1);
      L = await go({ kd: 'round', n: 8 }); o.open = L.map(v => Math.hypot(v.x - .5, v.z)); L = await go({ kd: 'round', n: 7, fa: 180, tg: rim.uuid }); o.half = [L[0].x, L[6].x];
      s.userData.mods = [{ t: 'array', on: 1, n: 3, dx: 1.2, dy: 0, dz: 0 }]; await T.wait(500); L = T.copies(s, 3); o.old = L.map(v => +v.x.toFixed(3));
      /* save and open again: names, not ids, carry the link */
      def({ kd: 'round', n: 24, tg: rim.uuid, tn: rim.name }); await T.wait(400); return o; });
    ok(r.radius[0] > .499 && r.radius[1] < .501, '24 strings all sit on the rim', r.radius); ok(r.y[1] - r.y[0] < 1e-3, 'none climbs or sinks'); ok(r.gaps[1] - r.gaps[0] < 1e-3, 'the gaps are equal', r.gaps);
    ok(Math.abs(r.path[0] - .75) < .004 && Math.abs(r.path[1] - .75) < .004 && Math.abs(r.path[2] - .4) < .001, 'copies follow a stretched torus as a path', r.path); ok(r.open.every(v => Math.abs(v - 1) < .001), 'with nothing picked, a ring in open space'); ok(Math.abs(r.half[0] - .5) < .001 && Math.abs(r.half[1] + .5) < .001, 'half way round stops half way', r.half);
    ok(JSON.stringify(r.old) === '[0.5,0.548,0.596]', 'arrays in old projects are unchanged', r.old);
    const f = await p.evaluate(async () => {
      const C = __pjCore, o = {}, doc = JSON.parse(JSON.stringify(await C.doc())); o.has = doc.objects.map(x => x.name); await C.openDoc(doc); await T.wait(900); const s = C.objs.find(x => x.name === 'String'), L = T.copies(s, 24); o.r = L.map(v => Math.hypot(v.x, v.z));
      C.select(s); __PJOpenPanel('sheet', 'mods'); await T.wait(300); const n = document.querySelector('.pjCount input'); n.value = 40; n.dispatchEvent(new Event('change')); await T.wait(600); o.forty = T.copies(s, 40).length && s.children.find(k => k.userData.modMesh).geometry.attributes.position.count;
      const one = o.forty / 40; o.one = one; n.value = 500; n.dispatchEvent(new Event('change')); const t = performance.now(); await T.wait(900); o.many = s.children.find(k => k.userData.modMesh).geometry.attributes.position.count / one;
      const big = C.add('Torus', { p: [3, 1, 0], name: 'Heavy' }); big.userData.mods = [{ t: 'array', on: 1, kd: 'round', n: 500, rr: 3, tg: '', tn: '', ax: -1, fa: 360, al: 1, st: 0 }]; await T.wait(1200); C.select(big); __PJOpenPanel('sheet', 'mods'); await T.wait(700); o.held = big.userData.mods[0].sh; o.say = document.querySelector('#mods .mcard .empty:last-child').textContent; return o; });
    ok(f.r.every(v => Math.abs(v - .5) < .001), 'the ring survives saving and opening', f.has); ok(f.forty / f.one === 40 && f.many === 500, 'more than 12: 40, then 500', [f.forty, f.many]); ok(f.held < 500 && /Showing/.test(f.say), 'a heavy shape is held back on screen, and says so', [f.held, f.say]);
    await b.close();
  },
  async path() {
    const { b, p } = await open(); const r = await p.evaluate(async () => {
      const C = __pjCore, o = {}; T.clear(); const c = PJPaths.circle(); await T.wait(400); const P = c.geometry.attributes.position; let lo = 9, hi = 0; for (let i = 0; i < P.count; i++) { const d = Math.hypot(Math.hypot(P.getX(i), P.getZ(i)), 0); lo = Math.min(lo, d); hi = Math.max(hi, d); } o.round = [lo, hi];
      const dot = i => document.querySelectorAll('#pjDots button:not([hidden])')[i], at = e => { const q = e.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; }; o.dots = document.querySelectorAll('#pjDots button:not([hidden])').length;
      C.orb.th = 0; C.orb.ph = .3; C.updCam(); await T.wait(300); const u = C.history.undo.length, d = dot(0), [x, y] = at(d), was = c.userData.curvePoints[0].slice(); T.ev('pointerdown', d, x, y); for (let i = 1; i < 9; i++) T.ev('pointermove', d, x + 8 * i, y); T.ev('pointerup', d, x + 64, y); await T.wait(300); o.now = c.userData.curvePoints[0].slice(); o.was = was; o.undo = C.history.undo.length - u; const e = at(dot(0)); o.under = Math.hypot(e[0] - x - 64, e[1] - y);
      o.sliders = !!PJShapes.read(c); document.querySelector('#undo').click(); await T.wait(300); o.back = C.objs[0].userData.curvePoints[0]; o.sliders2 = !!PJShapes.read(C.objs[0]);
      dot(2).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 3 })); T.ev('pointerup', dot(2), 0, 0, 3); PJPaths.addDot(); await T.wait(100); o.add = C.sel.userData.curvePoints.length; PJPaths.cutDot(); await T.wait(100); o.cut = C.sel.userData.curvePoints.length; PJPaths.join(); o.open = C.sel.userData.curveClosed;
      PJPaths.line(); PJModes.tool('@edit'); await T.wait(300); o.mode = C.mode; PJPaths.curve(); await T.wait(200); return o; });
    ok(r.round[0] > .97 && r.round[1] < 1.03, 'the circle path is round', r.round); ok(r.dots === 12, 'its dots show', r.dots); ok(r.now[0] > r.was[0] && Math.abs(r.now[1]) < 1e-6 && r.under < 2, 'a dot dragged from above follows the finger and stays flat', [r.now, r.under]);
    ok(r.undo === 1 && Math.abs(r.back[0] - r.was[0]) < 1e-6, 'one undo puts it back'); ok(!r.sliders && r.sliders2, 'size sliders leave once bent by hand, and return on undo'); ok(r.add === 13 && r.cut === 12 && r.open === false, 'add, remove, open', [r.add, r.cut, r.open]); ok(r.mode === 'object', 'Points and faces explains itself on a path');
    const d = await p.evaluate(async () => {
      const C = __pjCore, o = {}, R = C.cv.getBoundingClientRect(), cx = R.x + R.width / 2, cy = R.y + R.height / 2; T.clear(); C.orb.t.set(0, 0, 0); C.orb.ph = .25; C.orb.r = 9; C.updCam(); await T.wait(200);
      const go = async (f, n) => { PJPaths.draw(); const D = document.querySelector('#pjDraw'), n0 = C.objs.length; for (let i = 0; i <= n; i++) { const q = f(i / n); T.ev(i ? 'pointermove' : 'pointerdown', D, q[0], q[1]); } const q = f(1); T.ev('pointerup', D, q[0], q[1]); await T.wait(200); return C.objs.length > n0 ? C.sel : null; };
      let m = await go(t => [cx + 100 * Math.cos(t * 6.28), cy + 100 * Math.sin(t * 6.28)], 60); o.loop = m && m.userData.curveClosed; o.n = m && m.userData.curvePoints.length; o.flat = m && Math.max(...m.userData.curvePoints.map(v => Math.abs(v[1] + m.position.y)));
      T.clear(); const s = C.add('Sphere', { p: [0, 0, 0], s: [2, 2, 2] }); C.updCam(); await T.wait(200); m = await go(t => [cx - 60 + 120 * t, cy + 20 * Math.sin(t * 6)], 40); o.on = m.userData.curvePoints.map(v => m.localToWorld(new T.V(...v)).length()); o.open = !m.userData.curveClosed;
      const k = await go(t => [cx + t, cy], 1); o.short = k === null; PJPaths.stop(); return o; });
    ok(d.loop === true && d.n >= 5 && d.n <= 16 && d.flat < 1e-6, 'a loop drawn in the air lies on the floor, closed', [d.n, d.flat]); ok(d.on.every(v => v > 1.17 && v < 1.26) && d.open, 'a line drawn over a ball lies on the ball', d.on.map(v => +v.toFixed(2))); ok(d.short, 'a tap draws nothing');
    await p.shot('path'); await b.close();
  },
  async sizes() {
    const { b, p } = await open(); const r = await p.evaluate(async () => {
      const C = __pjCore, o = { k: {} }; for (const k of ['Cube', 'Sphere', 'UV Sphere', 'Icosphere', 'Cylinder', 'Cone', 'Torus', 'Plane']) { T.clear(); [...document.querySelectorAll('#add button')].find(b => b.textContent.trim() === k).click(); await T.wait(350); const v = PJShapes.read(C.sel); o.k[k] = !!v && !document.querySelector('#pjSizePill').hidden; }
      T.clear(); const t = C.add('Torus'); __PJOpenPanel('sheet', 'props'); await T.wait(200); const S = n => [...document.querySelectorAll('#props .fld')].find(f => f.firstChild.textContent === n).querySelector('input'), put = (n, v) => { const i = S(n); i.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); i.value = v; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); };
      const u = C.history.undo.length; put('Ring radius', 1); put('Tube radius', .04); put('Ring sides', 64); t.geometry.computeBoundingBox(); o.box = t.geometry.boundingBox.max.toArray(); o.undo = C.history.undo.length - u;
      const doc = JSON.parse(JSON.stringify(await C.doc())); await C.openDoc(doc); await T.wait(300); C.select(C.objs[0]); o.kept = (PJShapes.read(C.objs[0]) || {}).vals;
      const m = C.objs[0], a = m.geometry.attributes.position; a.setX(0, a.getX(0) + .1); a.needsUpdate = true; C.select(m); await T.wait(300); o.after = PJShapes.read(m); o.says = /shaped by hand/.test(document.querySelector('#props').textContent); o.pill = document.querySelector('#pjSizePill').hidden; return o; });
    ok(Object.values(r.k).every(Boolean), 'every plain shape can still be resized after adding', r.k); ok(Math.abs(r.box[0] - 1.04) < .01 && Math.abs(r.box[2] - .04) < .003, 'a torus takes a new ring and tube', r.box); ok(r.undo === 3, 'one undo step per slider', r.undo);
    ok(r.kept && r.kept.ts === 64 && r.kept.t === .04, 'the sliders are still there after opening the file', r.kept); ok(!r.after && r.says && r.pill, 'after a point moves by hand they step aside, and say why'); await b.close();
  },
  async points() {
    const { b, p } = await open(); const r = await p.evaluate(async () => {
      const C = __pjCore, o = {}, bar = () => document.querySelector('#pjXf'), tool = async t => { document.querySelector('[data-tool=' + t + ']').click(); await T.wait(350); }, tap = async t => { [...bar().querySelectorAll('button')].find(b => b.textContent === t).click(); await T.wait(60); };
      T.clear(); const m = C.add('Cube', { p: [0, 1, 0] }); C.setMode('edit'); await tool('scale'); o.empty = [bar().hidden, bar().textContent.includes('pick some points'), bar().querySelector('.go').offsetParent === null];
      const top = async () => { [...document.querySelectorAll('#e8 button')].find(b => b.textContent.trim() === 'None').click(); C.EXF.pick(v => v.y > .4); await T.wait(350); };
      const P = () => { const a = m.geometry.attributes.position.array, t = [], l = []; for (let i = 0; i < a.length; i += 3) (a[i + 1] > .3 ? t : l).push([a[i], a[i + 1], a[i + 2]].map(v => +v.toFixed(3))); return { t: Math.max(...t.map(v => v[0])), ty: Math.max(...t.map(v => v[1])), z: Math.max(...t.map(v => v[2])), low: Math.max(...l.map(v => v[0])) }; };
      await top(); o.label = bar().querySelector('.nm').textContent; const u = C.history.undo.length; await tap('0.5'); o.live = P(); o.quiet = C.history.undo.length - u; await tap('1.5'); o.again = P(); await tap('✕'); o.cancel = P(); await tap('0.5'); await tap('Apply'); o.done = P(); o.undo = C.history.undo.length - u;
      await tool('move'); await tap('Y'); await tap('+0.5'); o.move = P(); await tap('Apply'); await tool('rotate'); await tap('Y'); await tap('+45°'); o.rot = P(); await tool('move'); o.left = P();
      document.querySelector('#undo').click(); await T.wait(300); o.u1 = P(); C.setMode('object'); await tool('move'); o.obj = [bar().hidden, bar().querySelector('.nm').textContent]; return o; });
    ok(!r.empty[0] && r.empty[1] && r.empty[2], 'with nothing picked the bar says what to do'); ok(/4 points/.test(r.label), 'it counts the picked points', r.label); ok(r.live.t === .25 && r.live.low === .5, 'half scale moves only the picked face', r.live); ok(r.quiet === 0 && r.undo === 1, 'a preview costs no undo, Apply costs one'); ok(r.again.t === .75, 'a second number replaces the first', r.again); ok(r.cancel.t === .5, 'Cancel puts it back'); ok(r.done.t === .25, 'Apply keeps it');
    ok(r.move.ty === 1, 'move 0.5 on Y', r.move); ok(Math.abs(r.rot.t - .354) < .002, 'turn 45° about Y', r.rot); ok(r.left.t === .25 && r.left.ty === 1, 'leaving without Apply drops the preview', r.left); ok(r.u1.ty === .5, 'undo takes back the last Apply', r.u1); ok(!r.obj[0] && r.obj[1] === 'Move', 'whole shapes keep their bar', r.obj); await b.close();
  },
  async back() {
    const { b, p } = await open(); const r = await p.evaluate(async () => {
      const C = __pjCore, o = {}; T.clear(); __pjMatcap.set('Wet Grey Clay'); const m = C.add('Sphere', { p: [0, 1, 0], s: [2, 2, 2], color: '#777777' }); C.select(null); C.orb.t.set(0, 1, 0); C.updCam(); document.querySelector('#displayMode').value = 'MatCap'; document.querySelector('#displayMode').dispatchEvent(new Event('change', { bubbles: true }));
      const lum = async () => { await T.wait(700); C.renderer.render(C.scene, C.cam); const g = C.renderer.getContext(), a = new Uint8Array(4 * 400), w = g.drawingBufferWidth, h = g.drawingBufferHeight; g.readPixels(w / 2 + 40 | 0, h / 2 - 70 | 0, 20, 20, g.RGBA, g.UNSIGNED_BYTE, a); let s = 0; for (let i = 0; i < 1600; i += 4) s += a[i] + a[i + 1] + a[i + 2]; return +(s / 1200).toFixed(1); };
      o.before = await lum(); const real = HTMLCanvasElement.prototype.getContext; o.canvas = [__pjMatcap.make('Wet Grey Clay').image instanceof HTMLCanvasElement];
      /* what a phone does in the background: the 3D context goes, and ordinary canvases come back empty */
      const sw = document.querySelector('#pjMcGalleryBtn canvas'), sx = sw.getContext('2d'), sum = () => sx.getImageData(20, 20, 1, 1).data[3]; o.sw0 = sum(); __pjReturn.leave(); const x = C.renderer.getContext().getExtension('WEBGL_lose_context'); x.loseContext(); await T.wait(300); sx.clearRect(0, 0, 40, 40); x.restoreContext(); await T.wait(900); o.after = await lum(); o.sw1 = sum();
      C.select(m); __pjPaintOn(); await T.wait(100); const c = m.userData.paintCanvas, q = c.getContext('2d'); q.fillStyle = '#ff0000'; q.fillRect(0, 0, c.width, c.height); m.userData.paintTex.needsUpdate = true; o.soft = q.getContextAttributes().willReadFrequently; __pjReturn.leave(); q.clearRect(0, 0, c.width, c.height); __pjReturn.back(); o.paint = [...q.getImageData(9, 9, 1, 1).data]; return o; });
    ok(r.before > 60 && Math.abs(r.after - r.before) < 3, 'the shape has the same light after the 3D view was lost and came back', [r.before, r.after]); ok(!r.canvas[0], 'its light picture is not a canvas a phone can empty'); ok(r.sw0 === 255 && r.sw1 === 255, 'the little MatCap picture is drawn again'); ok(r.soft === true, 'paintings are kept in memory'); ok(r.paint.join() === '255,0,0,255', 'an emptied painting is put back', r.paint); await b.close();
  },
  async phone() {
    const { b, p } = await open({ viewport: { width: 393, height: 830 }, hasTouch: true, isMobile: true }); await p.evaluate(drum); const cd = await p.context().newCDPSession(p);
    const fit = n => p.evaluate(() => [...document.querySelectorAll('#pjBars button,#pjBars input')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [e.textContent || 'amount', r.width >= 44 && r.height >= 44, r.x >= 0 && r.right <= innerWidth, h === e || e.contains(h)]; }).filter(a => !a[1] || !a[2] || !a[3])).then(x => ok(!x.length, n + ': every button is 44 px, on screen and uncovered', x));
    await p.evaluate(() => { PJPaths.circle(); document.querySelector('[data-tool=move]').click(); }); await p.waitForTimeout(700); await fit('path and Move together'); await p.shot('phone-path');
    await p.evaluate(() => { const C = __pjCore; C.select(C.objs.find(o => o.name === 'String')); __PJOpenPanel('sheet', 'mods'); }); await p.waitForTimeout(400);
    await p.evaluate(() => [...document.querySelectorAll('#mods button')].find(b => b.textContent === '+ Array').click()); await p.evaluate(() => [...document.querySelectorAll('#mods button')].find(b => b.textContent === 'Around a circle').click()); await p.waitForTimeout(200);
    await p.evaluate(() => { const s = document.querySelector('#mods select'); s.value = [...s.options].find(o => /Rim/.test(o.textContent)).value; s.onchange(); }); await p.evaluate(() => [...document.querySelectorAll('#mods .pjCount button')].find(b => b.textContent === '24').click()); await p.waitForTimeout(900); await p.shot('phone-array');
    const wide = await p.evaluate(() => { const c = document.querySelector('#mods .mcard'); return [c.scrollWidth, c.clientWidth]; }); ok(wide[0] <= wide[1] + 1, 'the Array card fits the phone', wide);
    await p.evaluate(() => { document.querySelector('#close').click(); const C = __pjCore; C.select(null); C.orb.t.set(0, 1, 0); C.orb.r = 4.5; C.updCam(); }); await p.waitForTimeout(500); await p.shot('phone-drum');
    await cd.send('Emulation.setCPUThrottlingRate', { rate: 6 }); const t = await p.evaluate(async () => { const C = __pjCore, s = C.objs.find(o => o.name === 'String'), L = []; for (let i = 0; i < 6; i++) { s.position.x = .5 + i * .01; s.userData.modL = 0; const t = performance.now(); C.modsTick(); L.push(performance.now() - t); await T.wait(300); } const c = PJPaths.circle(), M = []; for (let i = 0; i < 8; i++) { const t = performance.now(); c.userData.curvePoints[0][0] += .01; C.updateCurve(c); M.push(performance.now() - t); } const md = a => a.sort((x, y) => x - y)[a.length >> 1]; return [+md(L).toFixed(1), +md(M).toFixed(1)]; });
    ok(t[0] < 60 && t[1] < 40, '6x slower: ms to rebuild 24 strings, ms to bend a path', t); await b.close();
  }
};
Promise.all(want.map(k => PART[k]().catch(e => ok(false, k + ' broke', e.message.slice(0, 400))))).then(() => { console.log(bad ? bad + ' FAILED' : 'all good'); process.exit(bad ? 1 : 0); });
