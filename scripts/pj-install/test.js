/* Install, offline, updates, slow network, backup and the class page.  node scripts/pj-install/test.js [part ...]
   Parts: offline update slow panel classes.  Runs its own server, so the network can be cut, slowed or given a new version. */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary' };
let bad = 0;
async function site() {
  const s = { delay: 0, down: false, swap: {}, hits: [] };
  const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); s.hits.push(u);
    if (s.down) return q.socket.destroy();
    setTimeout(() => { let f = path.join(root, u); if (u.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
      let b = fs.readFileSync(f); if (s.swap[u]) b = Buffer.from(s.swap[u](b.toString())); const tag = '"' + b.length + '-' + fs.statSync(f).mtimeMs + (s.swap[u] ? 'x' : '') + '"';
      if (q.headers['if-none-match'] === tag) { s.hits.push('304 ' + u); r.writeHead(304, { ETag: tag }); return r.end(); }
      r.writeHead(200, { 'Content-Type': TYPE[path.extname(f)] || 'text/plain', ETag: tag, 'Cache-Control': 'max-age=600' }); r.end(b); }, s.delay); });
  await new Promise(ok => srv.listen(0, ok)); s.url = 'http://localhost:' + srv.address().port; s.close = () => { srv.closeAllConnections(); srv.close(); }; return s;
}
const PARTS = {
  async offline(ok, c, p, s) {
    await ready(p, s); const st = await p.evaluate(() => PJInstall.status()); ok(st && st.missing.length === 0, 'every core file is on the device', st);
    await p.evaluate(() => PJInstall.open()); await p.waitForTimeout(800); ok(/Works without internet/.test(await p.innerText('#pjInst')), 'the panel says so');
    await p.click('#pjInst button:has-text("Get 9")'); await p.waitForFunction(() => /Kept on this device, 9/.test(document.querySelector('#pjInst').innerText), null, { timeout: 20000 }); ok(true, 'lesson clips kept');
    /* a missing part is found, reported and fetched again */
    await p.evaluate(async () => { const k = (await caches.keys()).find(x => /-v/.test(x)); await (await caches.open(k)).delete(new URL('./pj-face.js', location.href).href); }); const m = await p.evaluate(() => PJInstall.status()); ok(m.missing.join() === './pj-face.js', 'a missing part is reported', m.missing);
    await p.evaluate(() => { PJInstall.close(); PJInstall.open(); }); await p.click('#pjInst button:has-text("Get them")'); await p.waitForTimeout(1200); ok((await p.evaluate(() => PJInstall.status())).missing.length === 0, 'and fetched again');
    s.down = true; await p.reload(); await p.waitForFunction(() => window.PJLearn && window.PJInstall && window.__pjEnt); await p.waitForTimeout(1500); ok(true, 'the app opens with the network off');
    const n = await p.evaluate(() => { const a = __pjCore.objs.length; document.querySelector('#pjSplash') && PJSplash.close(); [...document.querySelectorAll('#add button')].find(b => b.textContent.trim() === 'Cone').click(); return [a, __pjCore.objs.length]; }); ok(n[1] === n[0] + 1, 'and still makes shapes', n);
    ok(await p.evaluate(async () => (await (await fetch('./learn/clips/studio-3.mp4')).blob()).size > 1e5), 'a lesson clip plays from the device');
    const q = await c.newPage(); await q.goto(s.url + '/amomesh/privacy/'); ok(/Privacy/.test(await q.title()), 'privacy page opens offline'); await q.goto(s.url + '/amomesh/story/').catch(() => {}); ok(/needs internet/.test(await q.innerText('body')), 'a page never opened says it needs internet, not a broken app');
  },
  async update(ok, c, p, s) {
    await ready(p, s); await p.evaluate(async () => { for (const f of ['studio-3', 'studio-5']) await fetch('./learn/clips/' + f + '.mp4'); }); await p.waitForTimeout(600); const v = await p.evaluate(() => PJInstall.status().then(x => x.version));
    /* a new release in which one clip changed */
    s.swap['/amomesh/sw.js'] = t => t.replace(/VERSION = '[^']+'/, "VERSION = 'amomesh-v999'"); s.swap['/amomesh/index.html'] = t => t.replace(/PJ_BUILD='[^']+'/, "PJ_BUILD='amomesh-v999'");
    s.swap['/amomesh/offline.json'] = t => { const j = JSON.parse(t); j.packs[0].files.find(f => /studio-5\.mp4/.test(f[0]))[2] = 'changed'; return JSON.stringify(j); };
    s.hits.length = 0; await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update())); await p.waitForFunction(() => PJInstall.status().then(x => x && x.version === 'amomesh-v999'), null, { timeout: 20000, polling: 500 }); await p.waitForTimeout(4000);
    const k = await p.evaluate(async () => ({ all: await caches.keys(), f: (await (await caches.open('amomesh-files')).keys()).map(r => r.url.split('/').pop()) })); ok(!k.all.includes(v), 'the old version is cleared', k.all);
    ok(k.f.includes('studio-3.mp4'), 'an unchanged clip survives the update'); ok(!k.f.includes('studio-5.mp4'), 'a changed clip is dropped');
    const same = s.hits.filter(h => h.startsWith('304')).length, full = s.hits.filter(h => !h.startsWith('304')).length - same; ok(same > 60 && full < 12, 'unchanged files are not downloaded again', { unchanged: same, downloaded: full });
  },
  async slow(ok, c, p, s) {
    await ready(p, s); s.delay = 30000; const t = Date.now(); await p.reload({ waitUntil: 'commit' }); await p.waitForFunction(() => window.PJInstall && window.__pjEnt, null, { timeout: 25000 }); const d = (Date.now() - t) / 1000; ok(d < 9, 'a dead slow network: the app opens from the device', d.toFixed(1) + ' s');
  },
  async panel(ok, c, p, s) {
    await ready(p, s); const how = (u, m) => p.evaluate(a => PJInstall.how(a[0], a[1]).id, [u, m]);
    for (const [id, u, m] of [['ios', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1'], ['ios', 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Version/18.0 Safari/605', true], ['android', 'Mozilla/5.0 (Linux; Android 15; TECNO KL6) Chrome/131.0 Mobile Safari/537.36'], ['inside', 'Mozilla/5.0 (Linux; Android 15; TECNO; wv) Chrome/131.0 Mobile Instagram 300'], ['mac', 'Mozilla/5.0 (Macintosh) Version/18.0 Safari/605'], ['edge', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537 Edg/131'], ['ff', 'Mozilla/5.0 (Windows NT 10.0; rv:130) Firefox/130'], ['chrome', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537']]) { const g = await how(u, !!m); ok(g === id, 'steps for ' + id, g); }
    /* the browser's own prompt */
    await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked = 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); PJInstall.open(); }); await p.click('#pjInst .pri:has-text("Install Amọ̀Mesh")'); ok(await p.evaluate(() => window.asked === 1), 'Install opens the browser prompt'); await p.evaluate(() => dispatchEvent(new Event('appinstalled'))); await p.waitForTimeout(200); ok(/Installed/.test(await p.innerText('#pjInst .hot')), 'then says Installed'); ok(await p.locator('#pjInst button:has-text("Say hello")').count() === 1, 'and invites them to say who they are');
    ok(await p.evaluate(() => { const d = document.querySelector('#pjInst'); return d.querySelector('.in').scrollWidth <= d.clientWidth && [...d.querySelectorAll('button')].every(b => b.getBoundingClientRect().height >= 44); }), 'nothing too wide or too small to tap');
    await p.evaluate(() => PJInstall.close());
    /* open a file, then everything in one zip */
    const names = await p.evaluate(async () => { const all0 = await __pjEnt.allWork(), d = JSON.parse(JSON.stringify(all0[0] ? all0[0].doc : { format: 'PJS1', objects: [] })); d.name = 'Àdùkẹ́ test'; d.updatedAt = new Date().toISOString(); await __pjEnt.openFile(new File([JSON.stringify(d)], 'a.amo')); await new Promise(r => setTimeout(r, 1500)); const a = await __pjEnt.allWork(); return a.map(x => x.name); }); ok(names.some(n => /Àdùkẹ́/.test(n)), 'a file opened from the device is kept', names);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => PJInstall.backup())]), f = await dl.path(), z = require('child_process').execFileSync('python3', ['-c', 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps([[n,json.loads(z.read(n))["format"]] for n in z.namelist()]))', f], { encoding: 'utf8' }), l = JSON.parse(z); ok(l.length === names.length && l.every(x => /\.amo$/.test(x[0])), 'one zip holds every project and each opens', [dl.suggestedFilename(), l]);
    await p.goto(s.url + '/amomesh/?learn=1'); await p.waitForSelector('#pjLearn:not([hidden])', { timeout: 15000 }); ok(await p.locator('#pjSplash').count() === 0, 'the Lessons shortcut goes straight there');
    await p.click('#pjLearn [data-x]'); await p.locator('#menuBar>button:text-is("File")').click(); ok(await p.locator('.pjm-i:has-text("this device")').count() === 1, 'it is in the File menu');
  },
  async classes(ok, c, p, s) {
    const sent = []; await c.route('https://formsubmit.co/**', r => { sent.push(r.request().postDataJSON()); r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":"true"}' }); });
    const go = async conf => { s.swap['/amomesh/classes/config.json'] = () => JSON.stringify(conf); await p.goto(s.url + '/amomesh/classes/?ref=yt-draw'); await p.waitForTimeout(400); return p.evaluate(() => ({ pay: document.querySelector('#open').hidden ? '' : document.querySelector('#pay').href, give: document.querySelector('#support').hidden ? '' : document.querySelector('#give').href, text: document.querySelector('main').innerText })); };
    const full = { title: 'Test class', make: 'A head.', starts: '2099-02-06T16:00:00+01:00', length: 'Two hours', price: '₦1', refund: 'All of it.', pay: 'https://paystack.shop/pay/test' };
    let a = await go(JSON.parse(fs.readFileSync(root + '/amomesh/classes/config.json'))); console.log('     live now: pay "' + a.pay + '" support "' + a.give + '"');
    for (const k of Object.keys(full)) { a = await go({ class: { ...full, [k]: '' } }); if (a.pay) ok(false, 'no Pay button without ' + k); } ok(true, 'no Pay button while anything is missing');
    ok(!(await go({ class: { ...full, pay: 'https://paystack.com.evil.example/pay/x' }, support: 'javascript:alert(1)' })).pay, 'a link that is not Paystack is refused'); ok(!(await go({ class: { ...full, starts: '2020-01-01T10:00:00+01:00' } })).pay, 'a class that has started closes itself'); ok(!(await go({ class: { ...full, full: true } })).pay, 'a full class closes');
    a = await go({ class: full, support: 'https://paystack.shop/pay/give' }); ok(a.pay === full.pay && a.give && /6 February 2099/.test(a.text) && /4:00/.test(a.text), 'a complete class shows its date, price and Pay', a.text.match(/.*2099.*/)[0]);
    await go({}); const send = () => p.click('#f button'), err = async () => (await p.innerText('#er')).replace(/\u00a0/g, ' '); await send(); ok(/your name/.test(await err()), 'asks for what is missing'); await p.fill('#n', 'Ada'); await p.check('[value="Under 18"]'); ok(/parent or guardian/i.test(await p.innerText('#el')) && /first name only/.test((await p.innerText('#nl')).replace(/\u00a0/g, ' ')) && /parent or guardian agrees/.test(await p.innerText('#okt')), 'under 18 asks for a parent or guardian');
    await p.fill('#e', 'parent@example.com'); await p.fill('#ph', '+234 800 000 0000'); await p.fill('#ci', 'Ibadan, Nigeria'); await p.fill('#w', 'my own cartoon'); await p.selectOption('#as', 'My school, hub or club'); await p.fill('#sc', 'Test school'); await p.selectOption('#on', 'A phone'); await send(); ok(/Tick/.test(await err()) && !sent.length, 'nothing is sent without the tick'); await p.check('#ok'); await send(); await p.waitForSelector('#done:not([hidden])');
    const b = sent[0]; ok(b.age === 'Under 18' && b.name === 'Ada' && b.lives_in === 'Ibadan, Nigeria' && b.school === 'Test school' && b.whatsapp && /yt-draw/.test(JSON.stringify(b)) && /^AMO-/.test(b.reference) && /parent or guardian/.test(b._autoresponse), 'the lead carries name, place, school, number, age group, channel and reference', { ref: b.reference, source: b.source }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing wider than the screen');
  }
};
async function ready(p, s) { await p.goto(s.url + '/amomesh/?test=1'); await p.waitForFunction(() => window.PJInstall && window.__pjEnt && navigator.serviceWorker.controller, null, { timeout: 30000 }); await p.waitForTimeout(800); }
(async () => {
  const want = process.argv.slice(2).filter(x => PARTS[x]), b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all((want.length ? want : Object.keys(PARTS)).map(async n => { const s = await site(), c = await b.newContext({ viewport: { width: 393, height: 852 } }), p = await c.newPage(); p.on('pageerror', e => { if (!/createRadialGradient/.test(e.message)) { console.log('FAIL ' + n + ' page error ' + e.message); bad++; } });
    try { await PARTS[n]((y, t, x) => { console.log((y ? 'ok   ' : 'FAIL ') + n + ': ' + t + (x == null ? '' : '  ' + JSON.stringify(x))); if (!y) bad++; }, c, p, s); } catch (e) { console.log('FAIL ' + n + ' stopped: ' + e.message.split('\n').slice(0, 3).join(' | ')); bad++; } await c.close(); s.close(); }));
  await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
})();
