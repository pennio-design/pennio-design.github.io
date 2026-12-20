// Import ajoke.glb into PJ Studio the way a person does (the GLB file picker,
// which calls importGLB) and check what arrives.
//
//   THREE_DIR=<three@0.128.0 package dir> node import_test.js <ajoke.glb> <outdir>
//
// The page is served from this repository's files through Playwright routing, and
// the three.js CDN URLs are answered from THREE_DIR (the same r128 build the page
// asks for), so the test needs no network. Other outside requests (web fonts) get
// an empty answer and are listed in the report.
// Pass: the expected mesh names, a height of 1.580 m +/- 3 mm with the soles on the
// floor, and no page errors. Writes report-import.json, pj-front.png, pj-side.png.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const [glb, outdir] = process.argv.slice(2);
const REPO = path.resolve(__dirname, '../../..');
const THREE_DIR = process.env.THREE_DIR;
if (!glb || !outdir || !THREE_DIR) {
  console.error('usage: THREE_DIR=<dir> node import_test.js <ajoke.glb> <outdir>');
  process.exit(2);
}
fs.mkdirSync(outdir, { recursive: true });

const EXPECTED = ['Ajoke_Body', 'Ajoke_Eyes', 'Ajoke_Irises', 'Ajoke_Lids', 'Ajoke_Brows', 'Ajoke_Lips',
  'Ajoke_Gele', 'Ajoke_GeleFolds', 'Ajoke_Buba', 'Ajoke_Sash', 'Ajoke_Iro', 'Ajoke_Underskirt',
  'Ajoke_Iborun', 'Ajoke_Coral', 'Ajoke_GoldChain', 'Ajoke_Earring_L', 'Ajoke_Earring_R',
  'Ajoke_Bangles_L', 'Ajoke_Bangles_R', 'Ajoke_Sandal_L', 'Ajoke_Sandal_R'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webp': 'image/webp' };

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  const errors = [], stubbed = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'pj.test') {
      const f = path.join(REPO, decodeURIComponent(u.pathname));
      if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
    }
    const m = u.href.match(/three(?:\.js\/r128|@0\.128\.0)\/(.*)$/);
    if (m) {
      const rel = m[1] === 'three.min.js' ? 'build/three.min.js' : m[1];
      const f = path.join(THREE_DIR, rel);
      if (fs.existsSync(f)) return route.fulfill({ body: fs.readFileSync(f), contentType: 'text/javascript' });
    }
    stubbed.push(u.href.slice(0, 100));  // outside request (web fonts): answered empty, no network
    return route.fulfill({ status: 200, body: '', contentType: u.hostname.includes('fonts') ? 'text/css' : 'text/plain' });
  });
  await page.goto('http://pj.test/pj-studio/index.html?nosplash=1', { waitUntil: 'load' });
  // the editor keeps its state inside a closure; window.__pjEnt is its bridge for add-on modules
  await page.waitForFunction(() => window.__pjEnt && Array.isArray(window.__pjEnt.objs), null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const before = await page.evaluate(() => window.__pjEnt.objs.length);
  await page.setInputFiles('#glbPicker', glb);
  await page.waitForFunction(n => window.__pjEnt.objs.length > n, before, { timeout: 60000 });
  await page.waitForTimeout(1500);

  const info = await page.evaluate(n => {
    const THREE = window.__pjEnt.THREE, added = window.__pjEnt.objs.slice(n);
    const box = new THREE.Box3();
    added.forEach(o => box.expandByObject(o));
    const tris = added.reduce((s, o) => s + (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3, 0);
    return {
      count: added.length,
      names: added.map(o => o.name),
      min: box.min.toArray(), max: box.max.toArray(),
      triangles: tris,
      uv: added.filter(o => o.geometry.attributes.uv).length,
      materials: added.map(o => ({ name: o.name, color: '#' + o.material.color.getHexString(),
        roughness: o.material.roughness, metalness: o.material.metalness })),
      toast: (document.querySelector('.toast, #toast') || {}).textContent || '',
    };
  }, before);

  // a new scene starts with a default sphere; hide what was there before so it cannot cover her
  await page.evaluate(n => window.__pjEnt.objs.slice(0, n).forEach(o => { o.visible = false; }), before);
  const shot = async (th, file) => {
    await page.evaluate(t => { const E = window.__pjEnt; E.select(null); E.orb.th = t; E.orb.ph = Math.PI / 2; E.frameSel(); }, th);
    await page.waitForTimeout(2500);
    await page.locator('#cv').screenshot({ path: path.join(outdir, file) });
  };
  await shot(0, 'pj-front.png');          // camera on +Z: she faces it
  await shot(-Math.PI / 2, 'pj-side.png'); // camera on -X: her right profile
  await shot(0.45, 'pj-34.png');

  const height = info.max[1] - info.min[1];
  const missing = EXPECTED.filter(n => !info.names.includes(n));
  const extra = info.names.filter(n => !EXPECTED.includes(n));
  const pass = missing.length === 0 && extra.length === 0 && Math.abs(height - 1.58) <= 0.003
    && Math.abs(info.min[1]) <= 0.002 && errors.length === 0;
  const report = { pass, height, floor: info.min[1], missing, extra, errors, stubbed, ...info };
  fs.writeFileSync(path.join(outdir, 'report-import.json'), JSON.stringify(report, null, 1));
  console.log(`import: ${info.count} meshes, height ${height.toFixed(4)} m, floor ${info.min[1].toFixed(4)}, ` +
    `${info.triangles} triangles, uv on ${info.uv}, missing [${missing}], extra [${extra}], errors ${errors.length} -> ${pass ? 'PASS' : 'FAIL'}`);
  errors.slice(0, 10).forEach(e => console.log('  ' + e));
  await browser.close();
  process.exit(pass ? 0 : 1);
})();
