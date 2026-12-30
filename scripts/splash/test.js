/* Welcome screen: the name field, and that everything fits. Serve the repo on :3000 first.
   node scripts/splash/test.js [shots folder or -] [phone,small,land,laptop] */
const { chromium } = require('playwright'), shots = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : '';
const ALL = [['phone', 393, 852, 1], ['small', 360, 640, 1], ['land', 852, 393, 1], ['laptop', 1366, 650, 0]], SIZES = process.argv[3] ? ALL.filter(s => process.argv[3].split(',').includes(s[0])) : ALL;
const { measure } = require('../no-orphans/check.js'), U = 'http://localhost:3000/amomesh/';
let bad = 0;
async function run(b, [n, w, h, m]) {
  const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + ': ' + t + (x == null ? '' : '  ' + JSON.stringify(x))); if (!c) bad++; };
  const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: !!m, hasTouch: !!m, serviceWorkers: 'block' }), p = await c.newPage(); p.on('pageerror', e => /createRadialGradient/.test(e.message) || ok(false, 'page error ' + e.message));
  const tap = q => p.locator(q)[m ? 'tap' : 'click'](), txt = async q => (await p.innerText(q)).replace(/\u00a0/g, ' '), shot = t => shots && p.screenshot({ path: shots + '/' + n + '-' + t + '.png' });
  const ready = async u => { await p.goto(U + (u || '')); await p.waitForFunction(() => window.__pjEnt && window.PJLearn && document.querySelector('#undo')); await p.waitForTimeout(1500); };
  await ready(); await shot('first');
  const fit = await p.evaluate(() => { const s = document.querySelector('#pjSplash'), i = document.querySelector('#pjsName').getBoundingClientRect(), x = document.querySelector('.pjs-x').getBoundingClientRect(); return { scroll: s.scrollHeight - s.clientHeight, wide: s.scrollWidth - s.clientWidth, h: i.height, w: i.width, clear: i.right <= x.left || i.top >= x.bottom, focus: document.activeElement.id }; });
  ok(fit.wide <= 0 && fit.h >= 44 && fit.w >= 150 && fit.clear, 'the field is big enough and clear of Close', fit); if (n !== 'small') ok(fit.scroll <= 0, 'the whole welcome screen fits without scrolling'); ok(fit.focus !== 'pjsName', 'it does not grab the keyboard');
  const o = await p.evaluate(measure); ok(!o.bad.length, 'no word alone, nothing spills', o.bad);
  /* typed with a space and marks; the app behind must not react */
  await tap('#pjsName'); const st = () => p.evaluate(() => [__pjCore.objs.length, document.querySelector('#play') ? document.querySelector('#play').textContent : '']), s0 = await st(); await p.keyboard.type('  Adé  g ', { delay: 20 }); ok(await p.evaluate(() => localStorage.getItem('pj-name')) === 'Adé g' && JSON.stringify(await st()) === JSON.stringify(s0), 'saved as it is typed, and no shortcut runs behind it');
  await tap('[data-a=new]'); await p.waitForTimeout(500); ok(await p.locator('#pjSplash').count() === 0, 'one tap on New scene goes straight in');
  await p.evaluate(() => PJSplash.open()); await p.waitForTimeout(400); ok(/^Welcome back, Adé g/.test(await txt('.pjs-name')), 'next time it greets them', await txt('.pjs-name')); await shot('back');
  await tap('.pjs-name button'); await p.fill('#pjsName', '<img src=x onerror=alert(1)>'); await p.keyboard.press('Enter'); ok(await p.locator('.pjs-name img').count() === 0 && /^Hello, <img/.test(await txt('.pjs-name')), 'Change name works, and a name is only ever text');
  ok(await p.evaluate(() => { const b = document.querySelector('.pjs-name'), s = document.querySelector('#pjSplash'); return b.scrollWidth <= b.clientWidth + 1 && s.scrollWidth <= s.clientWidth; }), 'a long name is cut, not pushed off the screen');
  await tap('.pjs-name button'); await p.fill('#pjsName', 'Ada'); await tap('[data-a=learn]'); await p.waitForTimeout(900); ok(/^Ada, /.test(await txt('#pjLearn .l-who strong')), 'Learn uses it', await txt('#pjLearn .l-who strong'));
  await p.goto(U + 'classes/'); ok(await p.inputValue('#n') === 'Ada', 'the class form has it filled in');
  await ready(); await p.evaluate(() => PJSplash.open()); await p.waitForTimeout(300); await tap('.pjs-name button'); await p.fill('#pjsName', ' '); ok(await p.evaluate(() => localStorage.getItem('pj-name')) === null, 'emptying the field forgets it'); await c.close();
}
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); await Promise.all(SIZES.map(s => run(b, s).catch(e => { console.log('FAIL ' + s[0] + ' stopped: ' + e.message.split('\n')[0]); bad++; }))); await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0); })();
