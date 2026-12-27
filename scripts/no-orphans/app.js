/* node scripts/no-orphans/app.js : the same check inside Amọ̀Mesh (welcome, Learn, a lesson, quests, Drive), at two sizes, without text-wrap. Needs :3000. */
const { chromium } = require('playwright'), { measure } = require('./check.js');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let fail = 0;
  await Promise.all([[390, 844], [1280, 800]].map(async ([w, h]) => {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })).newPage();
    const see = async t => { await p.addStyleTag({ content: '*{text-wrap:wrap!important}' }); await p.waitForTimeout(600); const r = await p.evaluate(measure); fail += r.bad.length; console.log(w, t + ': ' + r.bad.length + ' of ' + r.n, r.bad.join(' | ')); };
    await p.goto('http://localhost:3000/amomesh/'); await p.waitForFunction(() => window.__pjCore && window.PJLearn && document.querySelector('#pjSplash')); await see('welcome');
    await p.goto('http://localhost:3000/amomesh/?test=1'); await p.waitForFunction(() => window.__pjCore && window.PJLearn); await p.waitForTimeout(1500);
    await p.evaluate(() => __pjCmd.tutorial()); await see('help'); await p.evaluate(() => PJGuide.start('points')); await see('a guide'); await p.evaluate(() => PJGuide.stop());
    await p.evaluate(() => PJLearn.open()); await p.waitForTimeout(800); await see('learn');
    await p.evaluate(() => document.querySelector('#pjLearn [data-quests]').click()); await see('quests');
    await p.evaluate(() => PJLearn.open()); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelector('#pjLearn [data-c]').click()); await p.waitForTimeout(800); await see('lesson');
  }));
  await b.close(); process.exit(fail ? 1 : 0);
})();
