// node scripts/amomesh-covers/build.js <out folder> [x,youtube,facebook,linkedin-page,linkedin-profile]   (site on :3000)
// X 1500x500 and 3000x1000, YouTube 2560x1440, Facebook 1640x924, LinkedIn page 4200x700, LinkedIn profile 3168x792, and a copy of each with its safe areas drawn on
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2], only = process.argv[3];
(async () => { const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all([['x', 1500, 500, 1], ['x', 1500, 500, 2], ['youtube', 2560, 1440, 1], ['facebook', 1640, 924, 1], ['linkedin-page', 4200, 700, 1], ['linkedin-profile', 1584, 396, 2]].filter(a => !only || only.split(',').includes(a[0])).map(async ([k, w, h, d]) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d }); p.on('pageerror', e => console.log(k, e.message)); p.on('console', m => m.type() === 'error' && console.log(k, m.text().slice(0, 600)));
    for (const z of d === 1 ? ['', '1'] : ['']) { await p.goto(`http://localhost:3000/scripts/amomesh-covers/scene.html?k=${k}&z=${z}`); await p.waitForFunction('window.OK', null, { timeout: 90000 }); await p.waitForTimeout(200);
      await p.screenshot({ path: path.join(out, `amomesh-${k === 'youtube' ? 'youtube-banner' : k + '-cover'}-${w * d}x${h * d}${z ? '-safe-areas' : ''}.png`) }); } if (d === 1 && k === 'x') console.log((await p.evaluate('NAMES')).join(' ')); }));
  await b.close(); })();
