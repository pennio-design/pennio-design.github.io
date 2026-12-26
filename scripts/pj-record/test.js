/* Recording view tests. Serve the repo on :3000 first.  node scripts/pj-record/test.js [shots folder] [phone,small,land,laptop] */
const { chromium } = require('playwright'), shots = process.argv[2];
const ALL = [['phone', 393, 852, 1], ['small', 360, 640, 1], ['land', 852, 393, 1], ['laptop', 1366, 650, 0]];
const SIZES = process.argv[3] ? ALL.filter(s => process.argv[3].split(',').includes(s[0])) : ALL;
let bad = 0;
async function run(b, [n, w, h, m]) {
  const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + ': ' + t + (x == null ? '' : '  ' + JSON.stringify(x))); if (!c) bad++; };
  const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: !!m, hasTouch: !!m, serviceWorkers: 'block' }), p = await c.newPage(), errs = [];
  p.on('pageerror', e => /createRadialGradient/.test(e.message) || errs.push(e.message));
  await p.goto('http://localhost:3000/pj-studio/?test=1'); await p.waitForFunction(() => window.PJRecord && window.PJMenus && document.querySelector('#undo'));
  await p.waitForTimeout(2500); const nw = p.getByText('Start with one simple shape'); if (await nw.isVisible().catch(() => false)) await nw.click(); await p.waitForTimeout(700);
  const box = () => p.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, share: +(r.width * r.height / innerWidth / innerHeight).toFixed(2) }; });
  const seen = q => p.evaluate(q => q.split(',').filter(s => { const e = document.querySelector(s); return e && e.getClientRects().length > 0 && e.getBoundingClientRect().height > 0; }), q);
  const a = await box();
  /* the real way in: the View menu */
  const press = l => p.locator(l).last()[m ? 'tap' : 'click']();
  await press('#menuBar>button:text-is("View")'); await p.waitForTimeout(300); await press('.pjm-i:has-text("Recording view")'); await p.waitForTimeout(700);
  const v = await box(); ok(v.share > a.share + .08, 'the 3D view grows', [a.share, v.share]);
  ok(!(await seen('header.pj-topbar,#vhead,#extra,#tl')).length, 'bars are hidden', await seen('header.pj-topbar,#vhead,#extra,#tl'));
  ok((await seen('#dock,#pjRec')).length === 2, 'dock and the small bar show');
  const cov = await p.evaluate(() => [...document.querySelectorAll('#pjRec button,#dock>button')].filter(b => b.offsetParent || b.closest('#pjRec')).map(b => { const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return [b.textContent.trim(), b.contains(t), Math.round(r.width), Math.round(r.height)]; }));
  ok(cov.every(x => x[1] && (!m || x[2] >= 44 && x[3] >= 44)), 'every button can be reached and is big enough', cov.filter(x => !x[1] || x[2] < 44 || x[3] < 44));
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing wider than the screen');
  if (shots) await p.screenshot({ path: shots + '/rec-' + n + '.png' });
  /* rings follow a finger and go away */
  await p.mouse.move(v.x + v.w / 2, v.y + v.h / 2); await p.mouse.down(); await p.mouse.move(v.x + v.w / 2 + 40, v.y + v.h / 2 + 20, { steps: 3 });
  const ring = await p.evaluate(() => { const r = document.querySelector('.pj-tap:not(.up)').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  ok(Math.abs(ring[0] - (v.x + v.w / 2 + 40)) < 1.5 && Math.abs(ring[1] - (v.y + v.h / 2 + 20)) < 1.5, 'the ring sits under the finger');
  await p.mouse.up(); await p.waitForTimeout(600); ok(await p.locator('.pj-tap').count() === 0, 'the ring goes when the finger lifts');
  /* add a shape from the dock, then undo it from the small bar */
  const cnt = () => p.evaluate(() => __pjCore.objs.length), n0 = await cnt();
  await press('#dock #addb'); await p.waitForTimeout(500); if (shots) await p.screenshot({ path: shots + '/rec-' + n + '-add.png' });
  await press('#add button:has-text("Cone")'); await p.waitForTimeout(500); const n1 = await cnt();
  if (shots) await p.screenshot({ path: shots + '/rec-' + n + '-cone.png' });
  await press('#pjRec button:has-text("Undo")'); await p.waitForTimeout(500); ok(n1 === n0 + 1 && await cnt() === n0, 'add a cone, then Undo', [n0, n1, await cnt()]);
  ok(!/Quest done/.test(await p.evaluate(() => document.querySelector('#toast').textContent)) && await p.evaluate(() => !!JSON.parse(localStorage.pjQuest || '{}').done.add), 'a quest counts without a pop-up');
  /* the round Tools button opens and closes the panel; nothing in it needs a swipe */
  const tools = () => press('#pjRec button:nth-child(2)'), P = '#pjRecP ', B = t => press(P + 'button:text-is("' + t + '")');
  const fits = t => p.evaluate(() => { const e = document.querySelector('#pjRecP'), r = e.getBoundingClientRect(), bar = document.querySelector('#pjRec').getBoundingClientRect(); return { scroll: e.scrollHeight - e.clientHeight, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, clear: r.top >= bar.bottom || r.right <= bar.left, small: [...e.querySelectorAll('button,select,input')].filter(b => { const q = b.getBoundingClientRect(); return q.height < 44 || q.width < 44 && b.type !== 'range'; }).length, cut: [...e.querySelectorAll('button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent) }; }).then(f => ok(!f.scroll && f.in && f.clear && !f.small && !f.cut.length, t + ': all on screen, big enough, no words cut', f));
  const rb = await p.evaluate(() => { const r = document.querySelector('#pjRec button:nth-child(2)').getBoundingClientRect(); return [r.width, r.height, getComputedStyle(document.querySelector('#pjRec button:nth-child(2)')).borderRadius]; }); ok(rb[0] === 56 && rb[1] === 56 && rb[2] === '50%', 'Tools is a round button', rb);
  await tools(); await fits('panel in Model');
  const size = () => p.evaluate(() => { const C = __pjCore, o = C.sel; o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere.radius / (C.orb.r * Math.tan(C.cam.fov * Math.PI / 360)); }), z0 = await size();
  await p.locator(P + 'select').selectOption('sculpt'); await p.waitForTimeout(900); const z1 = await size();
  ok(!(await seen('header.pj-topbar,#vhead,#dock,#bench,#extra,#tl')).length, 'Sculpt: only the 3D view and the round buttons'); ok(Math.abs(z1 / z0 - 1) < .05, 'changing mode keeps the shape the same size', [z0.toFixed(2), z1.toFixed(2)]);
  const g = await box(); ok(g.share > .7, 'the clay fills the screen', g.share); await fits('panel in Sculpt'); if (shots) await p.screenshot({ path: shots + '/rec-' + n + '-sculpt.png' });
  const br = () => p.evaluate(() => { const b = __pjCore.brush; return { k: b.k, r: b.r, s: b.s, inv: b.inv, sym: b.sym }; }); let b0 = await br();
  await press(P + '[aria-label="Size up"]'); await press(P + '[aria-label="Strength down"]'); await press(P + 'button:text-is("Mirror")'); await press(P + 'button:text-is("Building up")'); let b1 = await br();
  ok(b1.r > b0.r && b1.s < b0.s && b1.sym !== b0.sym && b1.inv !== b0.inv, 'size, strength, mirror and carve change the brush', b1); await B('Carving in'); await B('Mirror');
  await B('More'); await fits('all brushes'); if (shots) await p.screenshot({ path: shots + '/rec-' + n + '-all.png' }); await B('Pinch'); ok((await br()).k === 'Pinch' && await p.locator(P + 'button[aria-pressed=true]:text-is("Pinch")').count() === 1, 'a brush from More is picked and stays in the short list');
  await B('Turn view'); ok(await p.locator('#nav button[aria-label^="Toggle sculpt viewport"]').getAttribute('aria-pressed') === 'true', 'Turn view lets one finger turn the shape'); await B('Turn view');
  await B('Fit'); await p.waitForTimeout(900); const across = await p.evaluate(() => { const C = __pjCore, o = C.sel; return o.geometry.boundingSphere.radius / Math.sqrt(C.orb.r ** 2 - o.geometry.boundingSphere.radius ** 2) / (Math.tan(C.cam.fov * Math.PI / 360) * Math.min(1, C.cam.aspect)); }); ok(across > .4 && across < .95, 'Fit leaves the whole shape in view', +across.toFixed(2));
  await tools(); ok(!(await seen('#pjRecP')).length, 'the same button closes it');
  /* a real stroke on the clay */
  const vb = await box(), hist = () => p.evaluate(() => !document.querySelector('#undo').disabled); const h0 = await hist(); await p.mouse.move(vb.x + vb.w / 2, vb.y + vb.h / 2); await p.mouse.down(); await p.mouse.move(vb.x + vb.w / 2 + 50, vb.y + vb.h / 2 + 10, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400); ok(!h0 && await hist(), 'a stroke sculpts');
  await tools(); await p.locator(P + 'select').selectOption('animate'); await p.waitForTimeout(800); await fits('panel in Animate'); ok((await seen('#tl,#play,#key')).length === 3 && !(await seen('header.pj-topbar,#vhead')).length, 'Animate keeps the timeline'); if (shots) await p.screenshot({ path: shots + '/rec-' + n + '-animate.png' });
  for (const id of ['paint', 'rig', 'retopo', 'render', 'model']) { await p.locator(P + 'select').selectOption(id); await p.waitForTimeout(350); if (await p.evaluate(() => PJModes.current()) !== id || (await seen('header.pj-topbar,#vhead')).length) ok(false, 'mode ' + id); } ok(true, 'every mode opens from the panel');
  /* leaving and coming back with a side panel open (Rig) */
  await p.locator(P + 'select').selectOption('rig'); await p.waitForTimeout(500); await p.evaluate(() => PJRecord.set(false)); await p.waitForTimeout(500); const r0 = await seen('#vhead'); await p.evaluate(() => PJRecord.set(true)); await p.waitForTimeout(500); ok(r0.length === 1 && !(await seen('#vhead')).length, 'with a side panel open the mode row leaves and returns', r0); await p.evaluate(() => PJModes.go('model')); await p.waitForTimeout(400); await tools();
  await press(P + 'button:text-is("Exit")'); await p.waitForTimeout(700);
  ok((await seen('header.pj-topbar,#vhead,#dock')).length === 3 && !(await seen('#pjRec,#pjRecP')).length && await p.evaluate(() => !document.fullscreenElement), 'Exit view brings everything back');
  await p.mouse.click(v.x + v.w / 2, v.y + v.h / 2); ok(await p.locator('.pj-tap').count() === 0, 'no rings in the normal view');
  ok(!errs.length, 'no page errors', errs.length ? errs : null); await c.close();
}
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const r = await Promise.allSettled(SIZES.map(s => run(b, s))); r.forEach((x, i) => { if (x.status === 'rejected') { bad++; console.log('FAIL ' + SIZES[i][0] + ': ' + x.reason.message.slice(0, 400)); } });
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0); })();
