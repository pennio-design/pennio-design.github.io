/* Menu bar tests. Serve the repo on :3000 first.  node scripts/pj-menus/test.js [items|mouse|sizes|sizes1|sizes2|update] [shots folder] */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const part = process.argv[2] || 'all', shots = process.argv[3], URL0 = 'http://localhost:3000/pj-studio/?test=1';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x == null ? '' : '  ' + JSON.stringify(x))); if (!c) bad++; };
const launch = () => chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errsOf = p => { const e = []; p.on('pageerror', x => /createRadialGradient/.test(x.message) || e.push(x.message)); p.on('console', m => /^\[menu\]/.test(m.text()) && e.push(m.text())); return e; };
const newPage = async (b, o, u) => { const c = await b.newContext(Object.assign({ viewport: { width: 1366, height: 600 }, serviceWorkers: 'block' }, o)), p = await c.newPage(); p.errs = errsOf(p); await p.goto(u || URL0); await p.waitForFunction(() => window.PJMenus && window.PJModes && window.PJSelect); await p.waitForTimeout(2500); return p; };
const names = p => p.evaluate(() => [...document.querySelectorAll('.pjm')].map(m => m.getAttribute('aria-label')));

/* every entry in every menu runs without an error, and the button or function behind it exists */
async function items(b) {
  const p = await newPage(b); await p.evaluate(() => { window.open = u => { (window.__opened = window.__opened || []).push(u); return null; }; });
  p.on('dialog', d => d.dismiss()); p.on('download', d => d.cancel().catch(() => {}));
  const list = await p.evaluate(() => PJMenus.commands().map(c => c[0] + ' › ' + c[1])); ok(list.length > 100, list.length + ' commands');
  const dup = list.filter((x, i) => list.indexOf(x) !== i); ok(!dup.length, 'no name twice in one menu', dup);
  const empty = await p.evaluate(() => { const o = []; for (const t of document.querySelectorAll('#menuBar>[data-pjm]')) { PJMenus.open(t.textContent); document.querySelectorAll('.pjm-i').forEach(b => { if (b._d.sub && !b._d.sub.length && !b.title) o.push(b._d.l); }); } PJMenus.close(); return o; }); ok(!empty.length, 'no empty submenu', empty);
  /* buttons the menus press must be on the page */
  const miss = await p.evaluate(async () => {
    const out = [], q = Document.prototype.querySelector, all = Document.prototype.querySelectorAll; const src = await (await fetch('./pj-menus.js')).text();
    for (const m of src.matchAll(/tap\('([^']+)'\)/g)) if (!document.querySelector(m[1])) out.push('tap ' + m[1]);
    for (const m of src.matchAll(/press\('([^']+)', '([^']+)'\)/g)) if (![...document.querySelectorAll(m[1] + ' button')].some(b => b.textContent.trim() === m[2] || b.getAttribute('aria-label') === m[2])) out.push(m[1] + ' ' + m[2]);
    for (const m of src.matchAll(/cmd\('([^']+)'\)/g)) if (!window.__pjCmd[m[1]]) out.push('cmd ' + m[1]);
    for (const n of ['Cube', 'Beveled Cube', 'Sphere', 'UV Sphere', 'Icosphere', 'Hemisphere', 'Cylinder', 'Cone', 'Capsule', 'Torus', 'Plane', 'Pyramid', 'Wedge', 'Hex Prism', 'Pipe', 'Torus Knot', 'Stairs', 'Arch', 'JP Mark', 'JP vector mark', 'Clay', 'Clay block', 'Point light', 'Sun light', 'Spot light', 'Path', 'Circle path', 'Line path', 'Draw a path', 'Camera']) if (![...document.querySelectorAll('#add button')].some(b => b.textContent.trim() === n || b.getAttribute('aria-label') === n)) out.push('add ' + n);
    await PJModes.tool('@edit'); await new Promise(r => setTimeout(r, 500));
    for (const m of src.matchAll(/pt\('([^']+)'(?:, '([^']+)')?/g)) { const n = m[2] || m[1]; if (/Mirror |Across /.test(n)) continue; if (![...document.querySelectorAll('#e8 button')].some(b => b.textContent.trim() === n)) out.push('edit ' + n); }
    PJModes.tool('@object'); return out;
  }); ok(!miss.length, 'every button behind a menu entry exists', miss);
  /* run the safe ones (nothing that opens a file box, leaves the page or starts a long render) */
  const skip = /New project|Open…|Open recent|Save as|3D model|Export › |Send the project|Google Drive|Picture|Video|Rebuild|one skin|Fuse|into one/;
  const adds = await p.evaluate(async s => { const re = new RegExp(s), out = []; let n = 0;
    for (const m of ['Add']) for (const c of PJMenus.commands().filter(c => c[0] === m)) { if (re.test(c[1]) || /Custom|Scene|Draw one/.test(c[1])) continue; const a = __pjCore.objs.length; c[2](); await new Promise(r => setTimeout(r, 60)); n++; if (__pjCore.objs.length <= a && !/Light|Camera/.test(c[1])) out.push(c[1]); } return { n, out }; }, skip.source);
  ok(!adds.out.length, adds.n + ' Add entries each add something', adds.out);
  const ran = await p.evaluate(async s => { const re = new RegExp(s), out = []; let n = 0;
    for (const c of PJMenus.commands()) { if (c[0] === 'Add' || c[0] === 'Mesh' || re.test(c[1]) || c[1] === 'Delete' || /Classic/.test(c[1])) continue; try { c[2](); n++; } catch (e) { out.push(c[0] + ' ' + c[1] + ': ' + e.message); } await new Promise(r => setTimeout(r, 40)); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } return { n, out }; }, skip.source);
  ok(!ran.out.length, ran.n + ' other entries run', ran.out); ok(!p.errs.length, 'no page errors', p.errs);
}

/* mouse, keyboard and what is ticked or greyed */
async function mouse(b) {
  const p = await newPage(b), at = async t => { const r = await p.evaluate(t => { const e = [...document.querySelectorAll('.pjm-i,[data-pjm]')].filter(x => (x._d ? x._d.l : x.textContent) === t).pop(), r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, t); await p.mouse.move(r[0], r[1], { steps: 6 }); return r; };
  const click = async t => { const r = await at(t); await p.mouse.click(r[0], r[1]); await p.waitForTimeout(120); };
  await click('File'); ok((await names(p)).join() === 'File', 'press opens File', await names(p));
  await at('View'); await p.waitForTimeout(100); ok((await names(p)).join() === 'View', 'sliding along the bar switches menus');
  await at('Look from'); await p.waitForTimeout(250); ok((await names(p)).join() === 'View,Look from', 'resting on an entry opens its submenu', await names(p));
  if (shots) await p.screenshot({ path: shots + '/menu-view.png' });
  await at('Top'); await p.waitForTimeout(350); ok((await names(p)).join() === 'View,Look from', 'submenu stays open on the way to it');
  await click('Top'); await p.waitForTimeout(200); ok(!(await names(p)).length, 'choosing closes everything');
  await click('File'); await at('Import'); await p.waitForTimeout(250); ok((await names(p)).join() === 'File,Import', 'Import opens beside it', await names(p));
  if (shots) await p.screenshot({ path: shots + '/menu-file.png' });
  await p.mouse.click(700, 420); await p.waitForTimeout(100); ok(!(await names(p)).length, 'press outside closes');
  await click('File'); await click('File'); ok(!(await names(p)).length, 'press the name again closes');
  /* keyboard */
  const sel = () => p.evaluate(() => document.activeElement._d ? document.activeElement._d.l : document.activeElement.textContent.trim());
  const n0 = await p.evaluate(() => [__pjCore.objs.length, __pjCore.mode, __pjCore.tool].join());
  await p.evaluate(() => document.querySelector('[data-pjm=Edit]').focus()); await p.keyboard.press('Enter'); ok((await names(p)).join() === 'Edit' && await sel() === 'Undo', 'Enter opens with the first entry ready', await sel());
  await p.keyboard.press('s'); ok(await sel() === 'Select', 'a letter jumps to its entry', await sel()); await p.keyboard.press('ArrowRight'); ok(await sel() === 'All', 'right arrow goes in', await sel());
  await p.keyboard.press('ArrowLeft'); ok(await sel() === 'Select' && (await names(p)).length === 1, 'left arrow comes back'); await p.keyboard.press('ArrowLeft'); ok((await names(p)).join() === 'File', 'left arrow goes to the next menu', await names(p));
  await p.keyboard.press('x'); await p.keyboard.press('Escape'); ok(!(await names(p)).length, 'Escape closes'); ok(await p.evaluate(() => [__pjCore.objs.length, __pjCore.mode, __pjCore.tool].join()) === n0, 'keys in a menu do not reach the tools');
  /* ticks, greys, mode name */
  const info = (m, l) => p.evaluate(([m, l]) => { PJMenus.open(m); const b = [...document.querySelectorAll('.pjm-i')].find(x => x._d.l === l), r = [b.getAttribute('aria-checked'), b.getAttribute('aria-disabled'), b.title]; PJMenus.close(); return r; }, [m, l]);
  await p.evaluate(() => PJSelect.selectNone()); ok((await info('Object', 'Rename…'))[2] === 'Pick a shape first', 'Rename is grey with nothing picked');
  await click('Object'); await click('Rename…'); ok((await names(p)).length === 1, 'a grey entry does nothing but say why'); await p.keyboard.press('Escape');
  await p.evaluate(() => PJSelect.selectAll()); ok(!(await info('Object', 'Rename…'))[1], 'and wakes up when a shape is picked');
  const a = await p.evaluate(() => PJAO.on); await click('View'); await at('Show'); await p.waitForTimeout(250); await click('Soft shadows in corners'); await p.waitForTimeout(300); ok(await p.evaluate(() => PJAO.on) !== a, 'a tick entry switches');
  await p.evaluate(() => PJModes.tool('@edit')); await p.waitForTimeout(500); ok(await p.evaluate(() => document.querySelector('[data-pjm=Object]').textContent) === 'Mesh', 'Object becomes Mesh in Points and faces');
  if (shots) { await click('Mesh'); await at('Pick'); await p.waitForTimeout(250); await p.screenshot({ path: shots + '/menu-mesh.png' }); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); }
  await p.evaluate(() => PJModes.go('sculpt')); await p.waitForTimeout(700); ok(await p.evaluate(() => document.querySelector('[data-pjm=Object]').textContent) === 'Sculpt', 'and Sculpt while sculpting');
  await p.evaluate(() => PJModes.go('model')); await p.waitForTimeout(700); ok(await p.evaluate(() => document.querySelector('[data-pjm=Object]').textContent) === 'Object', 'and Object again');
  await p.keyboard.press('F3'); await p.waitForTimeout(400); await p.keyboard.type('stairs'); await p.waitForTimeout(300); ok(await p.evaluate(() => /Stairs/.test(document.body.innerText)), 'search finds menu entries');
  const lost = await p.evaluate(async () => { const i = document.querySelector('#pjSearch input'), out = [];
    for (const w of ['remesh', 'voxel', 'filter inflate', 'clear mask', 'invert mask', 'ambient occlusion', 'onion', 'outliner', 'wireframe', 'orthographic', 'frame selected', 'duplicate', 'join', 'separate', 'copy faces', 'rename', 'quad', 'deselect', 'flip normals', 'remove doubles', 'dope', 'export glb', 'stl', 'import', 'drive', 'preferences', '3d cursor', 'spot light', 'box select', 'lighting', 'matcap', 'splash', 'welcome', 'symmetry', 'python', 'save as', 'undo']) { i.value = w; i.dispatchEvent(new Event('input', { bubbles: true })); if (/No match/.test(document.querySelector('#pjSearchList').textContent)) out.push(w); } return out; });
  ok(!lost.length, 'search knows the usual 3D words', lost);
  ok(/Rebuild the clay/.test(await p.evaluate(() => { const i = document.querySelector('#pjSearch input'); i.value = 'remesh'; i.dispatchEvent(new Event('input', { bubbles: true })); return document.querySelector('#pjSearchList li').textContent; })), 'remesh finds Rebuild the clay first');
  ok(!p.errs.length, 'no page errors', p.errs);
}

/* every menu and submenu on every screen, in both themes: on screen, nothing cut, big enough to tap */
async function sizes(b, half) {
  const L = [[1366, 600, 0], [1024, 768, 1], [800, 380, 1], [820, 1590, 1], [600, 1100, 1], [390, 844, 1], [360, 740, 1], [340, 640, 1]];
  for (const [w, h, touch] of L.filter((x, i) => half == null || i % 2 === half)) {
    const p = await newPage(b, { viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch, colorScheme: w % 4 ? 'light' : 'dark' });
    const r = await p.evaluate(async touch => { const out = [], names = [...document.querySelectorAll('#menuBar>[data-pjm]')];
      const chk = l => document.querySelectorAll('.pjm').forEach(m => { const r = m.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1) out.push(l + ' off screen'); if (m.scrollWidth > m.clientWidth + 1) out.push(l + ' too wide'); m.querySelectorAll('.pjm-i').forEach(b => { if (touch && b.offsetHeight < 44) out.push(l + ' small ' + b._d.l); if (b.scrollWidth > b.clientWidth + 1) out.push(l + ' cut ' + b._d.l); }); });
      for (const t of names) { PJMenus.open(t.textContent); chk(t.textContent); const walk = async d => { for (const b of [...document.querySelectorAll('.pjm-i[aria-haspopup]')].filter(x => x._depth === d)) { if (b.getAttribute('aria-disabled')) continue; if (b.isConnected && b.getAttribute('aria-expanded') !== 'true') b.click(); chk(t.textContent + ' › ' + b._d.l); await walk(d + 1); } }; await walk(0); PJMenus.close(); }
      return out; }, touch);
    ok(!r.length, w + 'x' + h + ' all menus fit', r.slice(0, 6));
    if (touch) { /* a real tap on the first and last name */ for (const n of ['File', 'Learn']) { const box = await p.evaluate(n => { const b = document.querySelector('[data-pjm=' + n + ']'); b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; }, n); await p.touchscreen.tap(box[0], box[1]); await p.waitForTimeout(250); ok((await names(p)).join() === n, w + ' tap opens ' + n, [await names(p), box]);
      if (n === 'File' && w < 640) { const e = await p.evaluate(() => { const b = [...document.querySelectorAll('.pjm-i')].find(x => x._d.l === 'Export'), r = b.getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; }); await p.touchscreen.tap(...e); await p.waitForTimeout(200); ok(await p.evaluate(() => !!document.querySelector('.pjm-in')), w + ' submenu opens underneath'); if (shots) await p.screenshot({ path: shots + '/menu-' + w + '.png' }); }
      await p.touchscreen.tap(box[0], box[1]); await p.waitForTimeout(200); ok(!(await names(p)).length, w + ' tap again closes ' + n, await names(p)); } }
    /* the bars: tools in one row at the bottom when the screen is tall, nothing hanging out of the header, every tool in view in every mode */
    const bars = await p.evaluate(async () => { const out = [], R = q => { const e = typeof q === 'string' ? document.querySelector(q) : q; return e && e.offsetWidth ? e.getBoundingClientRect() : null; }, h = document.querySelector('header.pj-topbar');
      for (const e of h.children) { const r = R(e), H = h.getBoundingClientRect(); if (r && (r.bottom > H.bottom + 1 || r.right > innerWidth + 1)) out.push('header: ' + (e.id || e.textContent.trim())); }
      const d = R('#dock'); if (innerHeight > innerWidth && (d.height > 70 || d.bottom < innerHeight - 20)) out.push('tools bar ' + d.height);
      const L = [...document.querySelectorAll('#viewportLookControls>*')].map(R).filter(Boolean); L.forEach((a, i) => L.slice(i + 1).forEach(b => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) out.push('display row overlaps'); }));
      for (const m of ['model', 'paint', 'render']) { PJModes.go(m); await new Promise(r => setTimeout(r, 900)); const k = R('#dock'); if (k) document.querySelectorAll('#dock>button').forEach(b => { const r = R(b); if (r && (r.right > k.right + 1 || (innerWidth > 560 && innerHeight > 541 && r.bottom > k.bottom + 1) || r.width > 200 || r.height > 90)) out.push(m + ' tool ' + b.textContent.trim()); }); } return out; });
    ok(!bars.length, w + 'x' + h + ' bars fit', bars);
    ok(!p.errs.length, w + ' no page errors', p.errs); await p.context().close();
  }
}

/* an old copy left open hears about a new one, and Update now brings it, with the service worker running */
async function update(b) {
  const root = path.join(__dirname, '../..'), types = { js: 'text/javascript', html: 'text/html', css: 'text/css', webmanifest: 'application/manifest+json', svg: 'image/svg+xml' }; let ver = 'pjstudio-vA';
  const s = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split('?')[0]); if (f === '/pj-studio') { r.writeHead(301, { Location: '/pj-studio/' }); return r.end(); } if (f === '/pj-studio/story') { r.writeHead(301, { Location: '/pj-studio/story/' }); return r.end(); } if (f.endsWith('/')) f += 'index.html'; f = path.join(root, f); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    let d = fs.readFileSync(f); if (/pj-studio\/(sw\.js|index\.html)$/.test(f)) d = Buffer.from(String(d).replace(/pjstudio-v\d+/g, ver)); r.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'max-age=600' }); r.end(d); }).listen(0);
  const base = 'http://localhost:' + s.address().port + '/pj-studio/', c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), errs = errsOf(p);
  await p.goto(base + '?test=1'); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(3000); ok(!await p.$('#pjNew'), 'no notice when it is up to date');
  ver = 'pjstudio-vB'; await p.reload(); await p.waitForTimeout(3000); ok(await p.evaluate(() => PJ_BUILD) === 'pjstudio-vB', 'a normal reload already gets the new copy, even inside the 10 minutes the host lets browsers keep files');
  ver = 'pjstudio-vC'; await p.evaluate(() => { const d = Date.now; Date.now = () => d() + 7e5; document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForSelector('#pjNew', { timeout: 5000 }).catch(() => {}); ok(!!await p.$('#pjNew'), 'an open tab hears about a new one when you come back to it');
  if (shots) await p.screenshot({ path: shots + '/menu-update.png' });
  await p.evaluate(() => { __pjCmd.cube(); window.__idb = IDBFactory.prototype.open; IDBFactory.prototype.open = () => { throw new Error('full'); }; }); await p.waitForTimeout(500); await p.click('#pjNew button'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => PJ_BUILD === 'pjstudio-vB' && /could not be saved/.test(document.querySelector('#pjNew').textContent)), 'if the work cannot be saved it says so and does not reload'); await p.evaluate(() => { IDBFactory.prototype.open = window.__idb; });
  const objs = await p.evaluate(() => { __pjCmd.cube(); __pjCmd.cube(); return __pjCore.objs.length; });
  await Promise.all([p.waitForNavigation({ timeout: 15000 }), p.click('#pjNew button')]); await p.waitForFunction(() => typeof PJ_BUILD !== 'undefined', null, { timeout: 20000 }).catch(() => {}); ok(await p.evaluate(() => typeof PJ_BUILD === 'undefined' ? document.title + ' ' + document.documentElement.innerHTML.length : PJ_BUILD) === 'pjstudio-vC', 'Update now brings it');
  const kept = await p.evaluate(() => new Promise((y, n) => { indexedDB.databases().then(async l => { for (const d of l) { const db = await new Promise(r => { const q = indexedDB.open(d.name); q.onsuccess = () => r(q.result); }); for (const st of db.objectStoreNames) { const v = await new Promise(r => { const q = db.transaction(st).objectStore(st).get('autosave'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); if (v) return y(v.document.objects.length); } } y(0); }, n); }));
  ok(kept === objs, 'and the work, just changed, was saved first', [kept, objs]);
  await p.goto(base + 'story'); ok(/story\/$/.test(p.url()) && !!await p.$('h1'), 'an address without its last slash still opens', p.url()); ok(!errs.length, 'no page errors', errs); s.close();
}
(async () => { const b = await launch(); for (const [n, f] of Object.entries({ items, mouse, sizes, update, sizes1: b => sizes(b, 0), sizes2: b => sizes(b, 1) })) if (part === n || (part === 'all' && !/\d/.test(n))) { console.log('== ' + n); try { await f(b); } catch (e) { ok(false, n + ' stopped: ' + e.message.split('\n')[0]); } } await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0); })();
