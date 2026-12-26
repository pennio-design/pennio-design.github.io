/* Does the clay behave like clay? Real pointer strokes on a ball, and the ridge they leave is measured.
   node scripts/pj-clay/test.js [stroke,brushes,mesh,phone]   (repo served on :3000; each part is its own browser) */
const { chromium } = require('playwright');
const want = (process.argv[2] || 'stroke,brushes,mesh,phone').split(','); let bad = 0;
const ok = (v, m, x) => { if (!v) bad++; console.log((v ? 'ok   ' : 'FAIL ') + m + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
const lib = () => {
  const C = __pjCore, V = C.THREE.Vector3; Element.prototype.setPointerCapture = Element.prototype.releasePointerCapture = () => {};
  window.T = {
    ball(n) { const m = C.sel || C.objs[0]; m.geometry.dispose(); m.geometry = __pjQuadSphere(.6, n || 40); delete m.userData.sc; C.select(m); T.m = m; C.orb.th = 0; C.orb.ph = Math.PI / 2; C.orb.t.copy(m.position); C.orb.r = T.far = T.far || C.orb.r; C.updCam(); C.drawScene(); C.cam.updateMatrixWorld(true); m.updateMatrixWorld(true); C.brush.sym = false; C.brush.r = .18; return m; },
    zoom(k) { C.orb.r = T.far * k; C.updCam(); C.drawScene(); C.cam.updateMatrixWorld(true); },
    at(x, y) { const R = C.cv.getBoundingClientRect(), v = new V(x, y, Math.sqrt(Math.max(0, .36 - x * x - y * y))).add(T.m.position).project(C.cam); return [R.x + (v.x + 1) / 2 * R.width, R.y + (1 - v.y) / 2 * R.height]; },
    ev(t, q, type) { C.cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: type || 'mouse', isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: q[0], clientY: q[1] })); },
    stroke(n, y, o) { o = o || {}; const p = t => T.at(-.3 + .6 * t, y || 0), t0 = performance.now(); T.ev('pointerdown', p(0), o.type); for (let i = 1; i <= n; i++) T.ev('pointermove', p(i / n), o.type); T.ev('pointerup', p(1), o.type); return performance.now() - t0; },
    /* height over the ball along the stroke: mean, spread and ripple, all as a share of the brush size */
    ridge(y) { y = y || 0; const P = T.m.geometry.attributes.position.array, h = []; for (let k = 0; k <= 24; k++) { const x = -.2 + .4 * k / 24; let w = 0, s = 0; for (let i = 0; i < P.length; i += 3) { if (P[i + 2] < 0) continue; const d = (P[i] - x) ** 2 + (P[i + 1] - y) ** 2; if (d < .0016) { const q = Math.exp(-d / .0003); w += q; s += q * (Math.hypot(P[i], P[i + 1], P[i + 2]) - .6); } } h.push(s / w); }
      const m = h.reduce((a, b) => a + b) / h.length, r = Math.sqrt(h.slice(1, -1).reduce((a, v, i) => a + (h[i] - 2 * v + h[i + 2]) ** 2, 0) / 23); return { h: +(m / C.brush.r).toFixed(3), ripple: +(r / C.brush.r).toFixed(4) }; },
    most() { const P = T.m.geometry.attributes.position.array; let a = 0; for (let i = 0; i < P.length; i += 3) a = Math.max(a, Math.abs(Math.hypot(P[i], P[i + 1], P[i + 2]) - .6)); return +(a / C.brush.r).toFixed(3); }
  };
};
async function open(o) {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext(Object.assign({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' }, o))).newPage();
  p.on('pageerror', e => /createRadialGradient/.test(e.message) || ok(false, 'page error', e.message)); p.on('console', m => /sculptStart|strokeFinish|sculptEnd/.test(m.text()) && ok(false, 'console', m.text()));
  await p.goto('http://localhost:3000/pj-studio/?test=1'); await p.waitForFunction(() => window.__pjCore && window.PJModes && window.__pjBrushShelf); await p.waitForTimeout(1200); await p.evaluate(() => PJModes.go('sculpt')); await p.waitForTimeout(700); await p.evaluate(lib); return { b, p };
}
const PART = {
  async stroke() {
    const { b, p } = await open(); const r = await p.evaluate(() => {
      const B = __pjCore.brush, o = {}, go = (k, f) => { T.ball(); B.k = 'Draw'; B.s = .5; B.sp = .1; T.zoom(1); f(); o[k] = T.ridge(); };
      go('slow', () => T.stroke(120)); go('fast', () => T.stroke(6)); go('near', () => { T.zoom(.6); T.stroke(30); }); go('far', () => { T.zoom(1.8); T.stroke(30); });
      go('spacing 5%', () => { B.sp = .05; T.stroke(30); }); go('spacing 25%', () => { B.sp = .25; T.stroke(30); }); go('gentle', () => { B.s = .25; T.stroke(30); }); go('strong', () => { B.s = 1; T.stroke(30); }); go('twice', () => { T.stroke(30); T.stroke(30); });
      T.ball(); B.s = .5; const q = T.at(0, 0); T.ev('pointerdown', q); T.ev('pointerup', q); o.tap = T.most(); return o; });
    console.log(JSON.stringify(r)); const s = r.slow.h, near = (a, t) => Math.abs(a / s - 1) < t;
    ok(s > .2 && s < .32, 'a Draw stroke at 50% raises about a quarter of the brush size', s);
    ok(near(r.fast.h, .06), 'a fast stroke raises the same as a slow one'); ok(near(r.near.h, .06) && near(r.far.h, .06), 'so does a stroke zoomed in or out'); ok(near(r['spacing 5%'].h, .12) && near(r['spacing 25%'].h, .12), 'Spacing changes texture, not height');
    ok(['slow', 'fast', 'near', 'far'].every(k => r[k].ripple < .004), 'no bumps along the stroke'); ok(r.gentle.h < s * .62 && r.strong.h > s * 1.7, '25% is gentler and 100% stronger', [r.gentle.h, r.strong.h]); ok(r.twice.h > s * 1.6, 'a second pass builds up'); ok(r.tap > .02 && r.tap < .2, 'a tap leaves a print', r.tap); await b.close();
  },
  async brushes() {
    const { b, p } = await open(); const r0 = await p.evaluate(() => { const C = __pjCore, B = C.brush, o = []; const L = ['Draw', 'Draw Sharp', 'Clay', 'Clay Strips', 'Inflate', 'Blob', 'Layer', 'Pinch', 'Crease', 'Flatten', 'Scrape', 'Fill', 'Thumb', 'Smooth', 'Relax', 'Snake Hook', 'Grab', 'Elastic', 'Nudge', 'Twist', 'Planes', 'Mask'];
      for (const k of L) { const m = T.ball(24); B.k = 'Draw'; T.stroke(12, .12); const P0 = m.geometry.attributes.position.array.slice(); B.k = k; const s = B.s; T.stroke(12); const P = m.geometry.attributes.position.array; let mv = 0, nan = 0; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - P0[i], P[i + 1] - P0[i + 1], P[i + 2] - P0[i + 2]); if (!Number.isFinite(P[i] + P[i + 1] + P[i + 2])) nan++; else if (d < 9) mv = Math.max(mv, d); } o.push([k, s, +(mv / B.r).toFixed(3), nan]); } { T.ball(40); B.k = 'Draw'; B.s = 1; T.stroke(12); const a = T.ridge().h; B.s = .5; const h = [a]; for (const k of ['Smooth', 'Flatten', 'Scrape']) { B.k = k; const m = T.m.geometry.attributes.position, P = m.array.slice(); for (let i = 0; i < 3; i++) T.stroke(12); h.push([k, T.ridge().h]); m.array.set(P); C.renorm(T.m, C.prep(T.m)); } o.calm = h; } T.ball(40); B.k = 'Mask'; for (let i = 0; i < 4; i++) T.stroke(12); { const A = T.m.geometry.attributes.pjMask.array; let full = 0, soft = 0; for (const v of A) { if (v > .95) full++; else if (v > .05) soft++; } o.mask = [full, soft]; T.m.geometry.deleteAttribute('pjMask'); } B.k = 'Draw'; return { o, calm: o.calm, mask: o.mask }; });
    const calm = r0.calm, r = r0.o; console.log('     a lump and what three passes leave of it', JSON.stringify(calm)); ok(calm[1][1] < calm[0] * .75, 'Smooth calms a lump in three passes', [calm[0], calm[1][1]]);
    ok(r0.mask[0] > 100 && r0.mask[1] > r0.mask[0] * .25, 'a mask holds fully in the middle and keeps a soft edge after four passes', r0.mask);
    r.forEach(x => console.log('     ' + x[0].padEnd(12), 'opens at', Math.round(x[1] * 100) + '%', 'moves', x[2], 'of the brush size'));
    ok(r.every(x => !x[3]), 'no broken points'); ok(r.every(x => x[1] === (['Grab', 'Elastic', 'Snake Hook'].includes(x[0]) ? 1 : .5)), 'every brush opens at 50%, the pulling ones at 100%');
    const v = r.filter(x => !['Grab', 'Elastic', 'Snake Hook', 'Nudge', 'Mask', 'Smooth', 'Relax'].includes(x[0])); ok(v.every(x => x[2] > .03 && x[2] < .6), 'one stroke is always visible and never wild', v.filter(x => !(x[2] > .03 && x[2] < .6))); await b.close();
  },
  async mesh() {
    const { b, p } = await open(); const r = await p.evaluate(async () => { const C = __pjCore, B = C.brush, o = {}, w = t => new Promise(r => setTimeout(r, t)), n = () => C.prep(C.sel).reps.length;
      T.ball(8); o.coarse = n(); T.stroke(20); o.fine = n(); o.ridge = T.ridge(); { const P = T.m.geometry.attributes.position.array; let e = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 2] < -.1) e = Math.max(e, Math.abs(Math.hypot(P[i], P[i + 1], P[i + 2]) - .6)); o.round = +e.toFixed(4); }
      const N = T.m.geometry.attributes.normal.array.slice(); C.renorm(T.m, C.prep(T.m)); const M = T.m.geometry.attributes.normal.array; let d = 0; for (let i = 0; i < M.length; i += 3) d = Math.max(d, 1 - (M[i] * N[i] + M[i + 1] * N[i + 1] + M[i + 2] * N[i + 2])); o.normals = +d.toFixed(5);
      T.ball(40); T.stroke(20); o.kept = n(); document.querySelector('#undo').click(); await w(200); T.m = C.sel; o.undo = T.most();
      C.sel.geometry = new C.THREE.BoxGeometry(1.2, 1.2, 1.2); delete C.sel.userData.sc; T.m = C.sel; B.r = .2; T.ev('pointerdown', T.at(0, 0)); T.ev('pointerup', T.at(0, 0)); { C.sel.geometry.computeBoundingBox(); const P = C.sel.geometry.attributes.position.array; let f = 0; for (let i = 0; i < P.length; i += 3) if (P[i + 2] < .5) f = Math.max(f, Math.abs(Math.max(Math.abs(P[i]), Math.abs(P[i + 1]), Math.abs(P[i + 2])) - .6)); o.box = [n(), +f.toFixed(4)]; }
      T.ball(8); { const c = T.m.geometry.attributes.position; T.m.userData.skin = { names: ['x'], idx: [], w: [], rest: c.array.slice(), restN: c.array.slice(), n: c.count, om: [], ib: [] }; } T.stroke(10); o.skin = n(); delete T.m.userData.skin; return o; });
    console.log(JSON.stringify(r)); ok(r.coarse < 500 && r.fine >= 2500 && r.fine < 9000, 'a coarse ball is made fine enough for clay', [r.coarse, r.fine]); ok(r.round < .006, 'and stays round where nobody touched it', r.round); ok(r.normals < .001, 'the quick shading equals the full one', r.normals); ok(r.kept < 9700 && r.kept > 9500, 'a fine ball is left alone', r.kept); ok(r.undo < .01, 'undo brings the ball back', r.undo); ok(r.box[0] >= 1500 && r.box[1] < .003, 'a box keeps flat sides', r.box); ok(r.skin < 500, 'a skinned character keeps its points', r.skin); await b.close();
  },
  async phone() {
    const { b, p } = await open({ viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const r = await p.evaluate(async () => { const C = __pjCore, B = C.brush, o = {}, w = t => new Promise(r => setTimeout(r, t)); T.ball(8); B.k = 'Draw'; const t0 = performance.now(); T.ev('pointerdown', T.at(-.3, 0), 'touch'); await w(120); o.first = Math.round(performance.now() - t0 - 120); const L = []; for (let i = 1; i <= 24; i++) { const t = performance.now(); T.ev('pointermove', T.at(-.3 + .6 * i / 24, 0), 'touch'); L.push(performance.now() - t); await new Promise(requestAnimationFrame); } T.ev('pointerup', T.at(.3, 0), 'touch'); L.sort((a, b) => a - b); o.mid = +L[12].toFixed(1); o.worst = +L[23].toFixed(1); o.ridge = T.ridge().h; B.k = 'Smooth'; const M = []; T.ev('pointerdown', T.at(-.3, 0), 'touch'); await w(120); for (let i = 1; i <= 24; i++) { const t = performance.now(); T.ev('pointermove', T.at(-.3 + .6 * i / 24, 0), 'touch'); M.push(performance.now() - t); await new Promise(requestAnimationFrame); } T.ev('pointerup', T.at(.3, 0), 'touch'); M.sort((a, b) => a - b); o.smooth = +M[12].toFixed(1); o.after = T.ridge().h; B.k = 'Draw'; return o; });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const s = await p.evaluate(async () => { const w = t => new Promise(r => setTimeout(r, t)); const C = __pjCore; document.querySelector('#brushToggle').click(); await w(300); const bb = document.querySelector('#brush'), L = [...bb.querySelectorAll('label')].map(e => e.innerText.trim().split('\n')[0]); return { L, over: bb.scrollWidth - bb.clientWidth }; });
    console.log(JSON.stringify(r)); console.log(JSON.stringify(s)); ok(r.ridge > .2 && r.ridge < .32, 'a finger raises the same ridge', r.ridge); ok(r.mid < 34, 'CPU slowed 6 times: each finger report in ms (middle, worst; first touch)', [r.mid, r.worst, r.first]); ok(r.smooth < 34 && r.after < r.ridge * .8, 'Smooth keeps up too (ms) and calms the ridge', [r.smooth, r.ridge, r.after]);
    ok(['Size', 'Strength', 'Spacing'].every(k => s.L.some(l => l.startsWith(k))) && s.over <= 0, 'Size, Strength and Spacing are in the settings and fit', s.over); await b.close();
  }
};
Promise.all(want.map(k => PART[k]().catch(e => ok(false, k, e.message)))).then(() => { console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0); });
