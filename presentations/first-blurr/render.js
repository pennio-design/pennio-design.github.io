/* Renders index.html into out/: instagram/slide-NN.png (1080x1440), first-blurr-linkedin.pdf (one slide per page),
   behance/NN-name.png or .jpg for the photo modules (1400 wide) and behance/cover.png (808x632).
   Needs the site served on :3000 (python3 -m http.server 3000 from the repo root). Usage: node render.js */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'out'), base = process.env.BASE || 'http://localhost:3000';
['instagram', 'behance'].forEach(d => fs.mkdirSync(path.join(out, d), { recursive: true }));
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 1600 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => errs.push('failed ' + r.url()));
  await p.goto(base + '/presentations/first-blurr/', { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  const slides = await p.$$('.slide');
  for (let i = 0; i < slides.length; i++) await slides[i].screenshot({ path: path.join(out, 'instagram', `slide-${String(i + 1).padStart(2, '0')}.png`) });
  for (const m of await p.$$('.bh')) { const n = await m.getAttribute('data-bh'); const photo = /^(0[5-9]|1[01])-/.test(n); await m.screenshot(photo ? { path: path.join(out, 'behance', n + '.jpg'), type: 'jpeg', quality: 92 } : { path: path.join(out, 'behance', n + '.png') }); }
  /* LinkedIn document: the slide PNGs, one per page, so the PDF matches the carousel exactly */
  const dir = path.join(out, 'instagram');
  const imgs = fs.readdirSync(dir).sort().map(f => 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64'));
  const q = await b.newPage();
  await q.setContent('<style>@page{size:1080px 1440px;margin:0}body{margin:0}img{display:block;width:1080px;height:1440px;page-break-after:always}</style>' + imgs.map(s => `<img src="${s}">`).join(''), { waitUntil: 'load' });
  await q.pdf({ path: path.join(out, 'first-blurr-linkedin.pdf'), width: '1080px', height: '1440px', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await b.close(); console.log('slides', slides.length, errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors');
})();
