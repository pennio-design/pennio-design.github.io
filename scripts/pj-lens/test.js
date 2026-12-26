/* node scripts/pj-lens/test.js : zoom, lens, depth and mode changes must keep the shape's size on screen (repo on :3000). */
const { chromium } = require('playwright'); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : '  ' + JSON.stringify(x))); if (!c) bad++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all([['zoomed out', 900, 1280, 800], ['zoomed in', -300, 390, 844]].map(async ([n, dz, w, h]) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })).newPage(); const errs = []; p.on('pageerror', e => /createRadial/.test(e.message) || errs.push(e.message));
    await p.goto('http://localhost:3000/pj-studio/?test=1'); await p.waitForFunction(() => window.__pjCore && window.PJModes && document.querySelector('#pj-lens')); await p.waitForTimeout(1500);
    const size = () => p.evaluate(() => 1 / (__pjCore.orb.r * Math.tan(__pjCore.cam.fov * Math.PI / 360))), same = (a, b) => Math.abs(a / b - 1) < .01;
    const slide = async (id, v) => { await p.evaluate(async ([id, v]) => { const l = document.querySelector(id), a = +l.value; for (let i = 1; i <= 6; i++) { l.value = a + (v - a) * i / 6; l.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(q => setTimeout(q, 15)); } l.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]); await p.waitForTimeout(300); };
    const wheel = async d => { await p.mouse.move(w / 2, h * .4); await p.mouse.wheel(0, d); await p.waitForTimeout(800); };
    const s0 = await size(); await wheel(dz); let s = await size(), t; ok(!same(s, s0), n + ': the wheel zooms', [s0, s]);
    for (const v of [24, 85, 135, 50]) { await slide('#pj-lens', v); t = await size(); ok(same(s, t), n + ': ' + v + ' mm keeps the zoom', [s, t]); }
    await wheel(-dz / 3); s = await size(); await slide('#pj-lens', 70); t = await size(); ok(same(s, t), n + ': a second zoom is kept too', [s, t]);
    await slide('#pj-depth', 1.5); t = await size(); ok(same(s / 1.5, t), n + ': depth 1.5 stands 1.5 times further back', [s, t]); s = t;
    for (const m of ['sculpt', 'animate', 'rig', 'render', 'model']) { await p.evaluate(m => PJModes.go(m), m); await p.waitForTimeout(700); t = await size(); const now = await p.evaluate(() => PJModes.current() + ' ' + document.querySelector('#pj-lens').value); ok(now.startsWith(m) && same(s, t), n + ': ' + now + ' mm keeps the size with depth set', [now, s, t]); }
    await slide('#pj-depth', 1); t = await size(); ok(same(s * 1.5, t), n + ': depth back to 1 comes back to the same size', [s, t]); ok(!errs.length, n + ': no page errors', errs); await p.context().close();
  })); await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
