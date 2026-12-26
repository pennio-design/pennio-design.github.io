/* Recording view tests. Serve the repo on :3000 first.  node scripts/pj-record/test.js [shots folder] */
const { chromium } = require('playwright'), shots = process.argv[2];
const SIZES = [['phone', 393, 852, 1], ['small', 360, 640, 1], ['land', 852, 393, 1], ['laptop', 1366, 650, 0]];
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
  await press('#pjRec button:text-is("Undo")'); await p.waitForTimeout(500); ok(n1 === n0 + 1 && await cnt() === n0, 'add a cone, then Undo', [n0, n1, await cnt()]);
  ok(!/Quest done/.test(await p.evaluate(() => document.querySelector('#toast').textContent)) && await p.evaluate(() => !!JSON.parse(localStorage.pjQuest || '{}').done.add), 'a quest counts without a pop-up');
  /* modes keep what they need */
  for (const [id, q] of [['sculpt', '#dock,#bench'], ['animate', '#tl,#play,#key']]) { await p.evaluate(i => PJModes.go(i), id); await p.waitForTimeout(700);
    const s = await seen(q), g = await box(); ok(s.length === q.split(',').length && !(await seen('header.pj-topbar,#vhead')).length, id + ' keeps ' + q, [s, g.share]); if (shots) await p.screenshot({ path: shots + '/rec-' + n + '-' + id + '.png' }); }
  await press('#pjRec button:text-is("Show tools")'); await p.waitForTimeout(600);
  ok((await seen('header.pj-topbar,#vhead')).length === 2 && !(await seen('#pjRec')).length && await p.evaluate(() => !document.fullscreenElement), 'Show tools brings everything back', await p.evaluate(() => [!!document.fullscreenElement, ...['header.pj-topbar', '#vhead', '#pjRec'].map(q => document.querySelector(q).getClientRects().length)]));
  await p.mouse.click(v.x + v.w / 2, v.y + v.h / 2); ok(await p.locator('.pj-tap').count() === 0, 'no rings in the normal view');
  ok(!errs.length, 'no page errors', errs.length ? errs : null); await c.close();
}
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const r = await Promise.allSettled(SIZES.map(s => run(b, s))); r.forEach((x, i) => { if (x.status === 'rejected') { bad++; console.log('FAIL ' + SIZES[i][0] + ': ' + x.reason.message.slice(0, 400)); } });
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0); })();
