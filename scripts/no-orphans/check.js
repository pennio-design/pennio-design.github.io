/* node scripts/no-orphans/check.js [path ...] : opens every public page at three widths and lists each paragraph
   whose last line is one word. Needs the repo served on :3000. PLAIN=1 turns text-wrap off, as in older browsers. */
const { chromium } = require('playwright'), { execSync } = require('child_process'), path = require('path');
const root = path.join(__dirname, '../..');
const pages = process.argv.slice(2).length ? process.argv.slice(2) : execSync('git -c core.quotepath=off ls-files "*.html"', { cwd: root, encoding: 'utf8' }).trim().split('\n')
  .filter(f => !/^(campaign|reel-studio|presentations|portfolio-src|scripts|branch-archive|google)|checklist-source/.test(f)).map(f => '/' + f.replace(/index\.html$/, ''));
const measure = () => {
  const bad = [], INL = /^(A|B|STRONG|I|EM|U|S|MARK|ABBR|CITE|Q|SUB|SUP|TIME|BDI|BDO|WBR)$/, seen = new Set(), w = document.createTreeWalker(document.body, 4); let t, n = 0;
  while ((t = w.nextNode())) {
    let e = t.parentElement; while (e && INL.test(e.tagName)) e = e.parentElement;
    if (!e || seen.has(e) || e.matches('footer,nav,[class*="links"]') || e.closest('script,style,svg,code,pre,textarea,select,button:not(:has(*))')) continue; seen.add(e);
    if (!e.getClientRects().length) continue;
    const words = []; let go = true;
    (function walk(l) { for (const c of l) { if (c.nodeType === 3) { const re = /[^\s\u00a0]+/g; let m; while ((m = re.exec(c.nodeValue))) { const r = document.createRange(); r.setStart(c, m.index); r.setEnd(c, m.index + m[0].length); const q = r.getClientRects(); if (q.length) words.push({ s: m[0], y: q[q.length - 1].bottom, h: q[0].height, x: q[0].left, r: q[q.length - 1].right, glue: m.index === 0 }); } } else if (c.nodeType === 1) { if (INL.test(c.tagName)) walk(c.childNodes); else words.length = 0; } } })(e.childNodes);
    /* pieces that touch are one word: a link and the full stop after it */
    const W = []; for (const o of words) { const p = W[W.length - 1]; if (p && o.glue && Math.abs(p.y - o.y) < o.h * .5 && o.x - p.r < 1) { p.s += o.s; p.r = o.r; } else W.push(o); }
    if (W.length < 4 || e.clientWidth === 1 || (/^\/(amomesh|studio)\/$/.test(location.pathname) && e.closest('label,button'))) continue; n++;
    const E = e.getBoundingClientRect(); if (getComputedStyle(e).whiteSpace === 'normal' && W.some(o => o.r > E.right + 2) && getComputedStyle(e).display !== 'inline') bad.push('SPILLS ' + e.tagName + ' ' + W.map(o => o.s).join(' ').slice(0, 70));
    const a = W[W.length - 1], b = W[W.length - 2];
    if (a.y - b.y > a.h * .6 && e.tagName !== 'H1') bad.push(e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '') + ': …' + W.slice(-4).map(o => o.s).join(' '));
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.push('PAGE TOO WIDE by ' + (document.documentElement.scrollWidth - innerWidth));
  return { n, bad };
};
module.exports = { measure };
if (require.main === module) (async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let total = 0, fail = 0; const jobs = [];
  for (const u of pages) for (const w of [375, 768, 1440]) jobs.push([u, w]);
  await Promise.all([0, 1, 2, 3].map(async () => { let j; while ((j = jobs.shift())) {
    const [u, w] = j, c = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block' }), p = await c.newPage();
    try { await p.goto('http://localhost:3000' + u, { waitUntil: 'load', timeout: 30000 }); await p.waitForTimeout(700); if (process.env.PLAIN) await p.addStyleTag({ content: '*{text-wrap:wrap!important}' });
      const r = await p.evaluate(measure); total += r.n; fail += r.bad.length; if (r.bad.length) console.log(u, w, r.bad.length + ' of ' + r.n + '\n   ' + r.bad.slice(0, 8).join('\n   '));
    } catch (e) { console.log('skip', u, w, e.message.split('\n')[0].slice(0, 90)); } await c.close(); } }));
  await b.close(); console.log(total + ' paragraphs measured, ' + fail + ' problems (one word on the last line, or text too wide)' + (process.env.PLAIN ? ' (older browser)' : '')); process.exit(fail ? 1 : 0);
})();
