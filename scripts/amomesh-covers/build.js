// node scripts/amomesh-covers/build.js <out folder>   (site on :3000)
// X cover 1500x500 and 3000x1000, YouTube banner 2560x1440, and a copy of each with its safe areas drawn on
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2];
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all([['x', 1500, 500, 1], ['x', 1500, 500, 2], ['youtube', 2560, 1440, 1]].map(async ([k, w, h, d]) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d }); p.on('pageerror', e => console.log(k, e.message)); p.on('console', m => m.type() === 'error' && console.log(k, m.text().slice(0, 600)));
    for (const z of d === 1 ? ['', '1'] : ['']) { await p.goto(`http://localhost:3000/scripts/amomesh-covers/scene.html?k=${k}&z=${z}`); await p.waitForFunction('window.OK', null, { timeout: 90000 }); await p.waitForTimeout(200);
      await p.screenshot({ path: path.join(out, `amomesh-${k === 'x' ? 'x-cover' : 'youtube-banner'}-${w * d}x${h * d}${z ? '-safe-areas' : ''}.png`) }); } if (d === 1 && k === 'x') console.log((await p.evaluate('NAMES')).join(' ')); }));
  await b.close(); })();
