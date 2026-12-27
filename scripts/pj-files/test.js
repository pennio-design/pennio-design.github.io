/* node scripts/pj-files/test.js : saving gives a .amo file; .amo, .pjs, .pjstudio and .json projects all open. Needs the repo on :3000. */
const { chromium } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), d = fs.mkdtempSync(path.join(os.tmpdir(), 'amo-')); let bad = 0;
  const say = (ok, t) => { console.log(ok ? 'ok  ' : 'FAIL', t); if (!ok) bad++; };
  const open = async () => { const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage(); p.errs = []; p.on('pageerror', e => /createRadial/.test(e.message) || p.errs.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; }); await p.goto('http://localhost:3000/amomesh/?test=1'); await p.waitForFunction(() => window.__pjCore && window.PJGuide); await p.waitForTimeout(1200); return p; };
  const p = await open();
  await p.evaluate(() => { __pjCore.objs[0].name = 'Test pot'; __pjCore.objs[0].position.x = .37; });
  let file;
  for (const c of ['save', 'exportProject']) {
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.evaluate(c => { __pjCmd[c](); }, c)]);
    say(/\.amo$/.test(dl.suggestedFilename()), c + ' gives ' + dl.suggestedFilename()); file = path.join(d, 'first'); await dl.saveAs(file);
  }
  say(await p.evaluate(() => /\.amo/.test(document.querySelector('#sub').title)), 'header names it .amo');
  await Promise.all(['amo', 'pjs', 'pjstudio', 'json'].map(async x => { const f = path.join(d, 'x.' + x); fs.copyFileSync(file, f); const q = await open(); await q.setInputFiles('#projectPicker', f); await q.waitForTimeout(1500);
    say(await q.evaluate(() => __pjCore.objs.some(o => o.name === 'Test pot' && Math.abs(o.position.x - .37) < 1e-4)) && !q.errs.length, 'opens .' + x + ' ' + q.errs); }));
  say(!p.errs.length, 'no page errors ' + p.errs); await b.close(); fs.rmSync(d, { recursive: true }); process.exit(bad ? 1 : 0);
})();
