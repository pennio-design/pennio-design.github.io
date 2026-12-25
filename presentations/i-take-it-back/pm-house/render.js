/* Renders index.html to out/slide-NN.png (1080x1350) and out/pm-house-linkedin.pdf. Site served on :3000. Usage: node render.js
   Fails if any text block ends on a one-word line. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 1400 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => errs.push('failed ' + r.url()));
  await p.goto('http://localhost:3000/presentations/i-take-it-back/pm-house/', { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  const orphans = await p.evaluate(() => { const bad = [];
    for (const el of document.querySelectorAll('.txt *')) { const t = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()); if (!t.length) continue;
      const lines = new Map(); for (const n of t) { const re = /\S+/g; let m; while ((m = re.exec(n.textContent))) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const y = r.getClientRects()[0].top, k = [...lines.keys()].find(v => Math.abs(v - y) < 6) ?? y; lines.set(k, (lines.get(k) || 0) + 1); } }
      const tops = [...lines.keys()].sort((a, b) => a - b); if (tops.length > 1 && lines.get(tops[tops.length - 1]) === 1) bad.push(el.textContent.trim()); }
    return bad; });
  if (orphans.length) { console.error('ORPHAN: ' + orphans.join(' | ')); await b.close(); process.exit(1); }
  const slides = await p.$$('.slide');
  for (let i = 0; i < slides.length; i++) await slides[i].screenshot({ path: path.join(out, `slide-${String(i + 1).padStart(2, '0')}.png`) });
  const imgs = fs.readdirSync(out).filter(f => f.endsWith('.png')).sort().map(f => 'data:image/png;base64,' + fs.readFileSync(path.join(out, f)).toString('base64'));
  const q = await b.newPage();
  await q.setContent('<style>@page{size:1080px 1350px;margin:0}body{margin:0}img{display:block;width:1080px;height:1350px;page-break-after:always}</style>' + imgs.map(s => `<img src="${s}">`).join(''), { waitUntil: 'load' });
  await q.pdf({ path: path.join(out, 'pm-house-linkedin.pdf'), width: '1080px', height: '1350px', printBackground: true });
  /* Paul: always ship the PNGs zipped */
  const zip = path.join(out, 'pm-house-pngs.zip'); if (fs.existsSync(zip)) fs.unlinkSync(zip);
  execFileSync('zip', ['-qj', zip, ...fs.readdirSync(out).filter(f => f.endsWith('.png')).sort().map(f => path.join(out, f))]);
  await b.close(); console.log('slides', slides.length, errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors');
})();
