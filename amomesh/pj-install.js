/* Amọ̀Mesh on your device: install it, check that it really works without internet, keep lessons and characters for offline, and
   save every project in one file. File, Install on this device; also on the welcome screen.
   Nothing here pops up by itself. What it says about offline comes from the service worker (sw.js), which looks in its own cache. */
(function () {
  'use strict';
  var FILES = 'amomesh-files', ask = null, dlg = null, packs = null, busy = {}, done = false, HOME = 'https://pennio.agency/amomesh/';
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ask = e; if (dlg && dlg.open) paint(); });
  addEventListener('appinstalled', function () { ask = null; done = true; protect(); if (dlg && dlg.open) paint(); else say('Installed. Look for the Amọ̀Mesh icon.'); });
  function say(t) { var c = window.__pjCore; if (c && c.toast) c.toast(t); }
  function mm(q) { return !!window.matchMedia && matchMedia(q).matches; }
  function inApp() { return mm('(display-mode:standalone)') || mm('(display-mode:window-controls-overlay)') || navigator.standalone === true; }

  /* the words for this browser. Kept apart from the page so each case can be tested. */
  function how(ua, touchMac) {
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchMac), android = /Android/.test(ua);
    if (/Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Snapchat|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Twitter|; wv\)/i.test(ua)) return { id: 'inside', t: 'Open it in ' + (ios ? 'Safari' : 'Chrome') + ' first', li: ['You opened this inside another app, and it cannot install from there.', 'Copy the link below.', 'Open ' + (ios ? 'Safari' : 'Chrome') + ', paste the link, then come back to this page.'], copy: 1 };
    if (ios) return { id: 'ios', t: 'Three taps', li: ['Tap <b>Share</b>, the square with an arrow. In some browsers it is inside the menu.', 'Scroll down and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b>.'], note: 'On iPhone and iPad the installed app starts empty. Save your work first with the button below, then open it in the new app.' };
    if (android && /Firefox/.test(ua)) return { id: 'fxa', t: 'Two taps', li: ['Tap the browser menu, the three dots.', 'Tap <b>Install</b> or <b>Add to Home screen</b>.'] };
    if (android) return { id: 'android', t: 'Two taps', li: ['Tap the browser menu, the three dots at the top.', 'Tap <b>Install app</b> or <b>Add to Home screen</b>.'], note: 'If you cannot find it, open this page in Chrome.' };
    if (/Firefox/.test(ua)) return { id: 'ff', t: 'Use Chrome or Edge to install', li: ['Firefox on a computer may not offer it.', 'Save your work first: another browser does not have it.', 'Copy the link below and open it in Chrome or Edge.'], copy: 1 };
    if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return { id: 'mac', t: 'Two clicks', li: ['In the menu at the top of the screen, click <b>File</b>.', 'Click <b>Add to Dock</b>.'], note: 'The installed app may start empty. Save your work first with the button below. No Add to Dock? Your macOS is older, so use Chrome.' };
    if (/Edg\//.test(ua)) return { id: 'edge', t: 'From the Edge menu', li: ['Click the three dots at the top right.', 'Open <b>Apps</b>. It may be inside <b>More tools</b>.', 'Click <b>Install this site as an app</b>.'] };
    return { id: 'chrome', t: 'From the Chrome menu', li: ['Click the three dots at the top right.', 'Open <b>Cast, save and share</b>.', 'Click <b>Install page as app</b>.'] };
  }

  /* ---------- what is really on the device ---------- */
  function worker(q) {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return Promise.race([navigator.serviceWorker.ready, new Promise(function (ok) { setTimeout(ok, 3000); })]).then(function (r) {
      if (!r || !r.active) return null;
      return new Promise(function (ok) { var c = new MessageChannel(), t = setTimeout(function () { ok(null); }, q === 'repair' ? 60000 : 6000); c.port1.onmessage = function (e) { clearTimeout(t); ok(e.data); }; r.active.postMessage({ ask: q }, [c.port2]); });
    });
  }
  function kept() { return navigator.storage && navigator.storage.persisted ? navigator.storage.persisted().catch(function () { return false; }) : Promise.resolve(null); }
  function protect() { return navigator.storage && navigator.storage.persist ? navigator.storage.persist().catch(function () { return false; }) : Promise.resolve(false); }
  function list() { return packs ? Promise.resolve(packs) : fetch('./offline.json').then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); }).then(function (j) { return (packs = j.packs); }); }
  function left(p) {
    return caches.open(FILES).then(function (c) { return c.keys(); }).then(function (ks) { var h = {}; ks.forEach(function (k) { h[k.url] = 1; }); return p.files.filter(function (f) { return !h[new URL(f[0], location.href).href]; }); });
  }
  function size(b) { return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB'; }
  function sum(a) { return a.reduce(function (n, f) { return n + f[1]; }, 0); }
  function get(p, tick) {
    if (busy[p.id]) return busy[p.id]; protect();
    return (busy[p.id] = left(p).then(function (todo) {
      var n = todo.length, ok = 0, i = 0, err = null;
      return caches.open(FILES).then(function (c) {
        function next() {
          if (err || i >= n) return; var u = new URL(todo[i++][0], location.href).href;
          return fetch(u).then(function (r) { if (r.status !== 200) throw Error('http ' + r.status); return c.put(u, r); }).then(function () { tick(++ok, n); return next(); }, function (e) { err = e; });
        }
        return Promise.all([next(), next(), next()]);
      }).then(function () { if (err) throw err; });
    }).then(function () { delete busy[p.id]; }, function (e) { delete busy[p.id]; throw e; }));
  }

  /* ---------- every project in one zip (stored, not squeezed, so a phone does it quickly) ---------- */
  var T = null;
  function crc(u8) { if (!T) { T = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c; } } var x = -1; for (var i = 0; i < u8.length; i++) x = T[(x ^ u8[i]) & 255] ^ (x >>> 8); return (x ^ -1) >>> 0; }
  function zip(items) {
    var enc = new TextEncoder(), parts = [], dir = [], at = 0, dirSize = 0;
    items.forEach(function (f) {
      var nm = enc.encode(f.name), d = f.data, c = crc(d), t = new Date(f.time || Date.now());
      var tm = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, dt = (t.getFullYear() - 1980) << 9 | (t.getMonth() + 1) << 5 | t.getDate();
      function head(sig, extra) { var b = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = 4; b.setUint32(0, sig, true); if (extra) { b.setUint16(o, 20, true); o += 2; } [20, 0x800, 0, tm, dt].forEach(function (v) { b.setUint16(o, v, true); o += 2; }); [c, d.length, d.length].forEach(function (v) { b.setUint32(o, v, true); o += 4; }); b.setUint16(o, nm.length, true); if (extra) b.setUint32(42, at, true); return b.buffer; }
      dir.push(head(0x02014b50, true), nm); dirSize += 46 + nm.length; parts.push(head(0x04034b50), nm, d); at += 30 + nm.length + d.length;
    });
    var e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, items.length, true); e.setUint16(10, items.length, true); e.setUint32(12, dirSize, true); e.setUint32(16, at, true);
    return new Blob(parts.concat(dir, [e.buffer]), { type: 'application/zip' });
  }
  function backup() {
    return window.__pjEnt.allWork().then(function (all) {
      if (!all.length) { say('Nothing is saved on this device yet'); return 0; }
      var used = {}, enc = new TextEncoder(), items = all.map(function (r) {
        var b = (r.name || 'Untitled').replace(/[\\/:*?"<>|]/g, '').trim() || 'Untitled', n = b, i = 2; while (used[n.toLowerCase()]) n = b + ' ' + i++; used[n.toLowerCase()] = 1;
        return { name: n + '.amo', time: r.t, data: enc.encode(JSON.stringify(r.doc)) };
      });
      var d = new Date(), day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      return Promise.resolve(window.__pjEnt.outFile('AmoMesh work ' + day + '.zip', zip(items))).then(function () { return items.length; });
    });
  }

  /* ---------- the window ---------- */
  var CSS = '#pjInst{box-sizing:border-box;width:min(520px,calc(100vw - 20px));max-width:none;max-height:calc(100dvh - 20px);margin:auto;padding:0;border:0;border-radius:20px;background:#191b26;color:#eceefa;font:400 16px/1.5 Inter,system-ui,sans-serif;letter-spacing:0;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.55)}#pjInst[open]{display:flex;flex-direction:column}#pjInst::backdrop{background:rgba(8,9,16,.8)}#pjInst *{box-sizing:border-box}' +
    '#pjInst header{display:flex;align-items:center;gap:10px;padding:12px 12px 6px 22px;position:static;background:none;border:0;min-height:0}#pjInst h2{flex:1;margin:0;font:700 24px/1.15 Inter,system-ui,sans-serif;letter-spacing:-.02em;color:#fff;outline:0}#pjInst h3{margin:0 0 4px;font:700 17px/1.25 Inter,system-ui,sans-serif;color:#fff}' +
    '#pjInst .in{padding:4px 14px 16px;overflow:auto;display:grid;gap:10px}#pjInst p{margin:0;color:#c9cde2}#pjInst b{color:#fff;font-weight:600}#pjInst .lead{padding:0 8px 4px}#pjInst section{padding:16px;border-radius:16px;background:#232636}#pjInst section.hot{background:#3a2a26}' +
    '#pjInst ol{margin:8px 0 0;padding-left:22px}#pjInst li{margin:6px 0;padding-left:4px;color:#dcdff0}#pjInst .nt{margin-top:10px;font-size:15px}' +
    '#pjInst button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;margin:0;padding:8px 18px;border:0;border-radius:24px;background:#363b52;color:#fff;font:600 15px/1.25 Inter,system-ui,sans-serif;cursor:pointer}#pjInst button.pri{width:100%;min-height:56px;margin-top:12px;border-radius:28px;background:#ff7a45;color:#220d04;font-size:17px}#pjInst button:disabled{opacity:.6;cursor:default}#pjInst button:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '#pjInst .r{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-top:12px}#pjInst .r>div{flex:1 1 140px;min-width:0}#pjInst .r small{display:block;font:400 14px/1.4 Inter,system-ui,sans-serif;color:#b4bad4}#pjInst .r button{flex:none;min-width:104px}#pjInst .ok{color:#8fe3ad;font-weight:600}';
  function el(h) { var d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; }
  function btn(t, f, c) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (c) b.className = c; b.onclick = function () { f(b); }; return b; }
  function row(title, small, b) { var r = el('<div class="r"><div role="status"><b></b><small></small></div></div>'); r.querySelector('b').textContent = title; r.querySelector('small').textContent = small; if (b) r.append(b); return r; }
  function put(r, title, small, b) { r.querySelector('b').textContent = title; r.querySelector('small').textContent = small; var o = r.querySelector('button'); if (o) o.remove(); if (b) r.append(b); }
  function close() { if (dlg && dlg.open) dlg.close(); }

  function first(box) {
    var here = inApp(), s = el('<section class="hot"><h3></h3></section>'), h = s.firstChild; box.append(s);
    if (here) { h.textContent = 'It is on this device'; s.append(el('<p>You are using the installed app now. It opens without internet.</p>')); return; }
    if (done) { h.textContent = 'Installed'; s.append(el('<p>Look for the Amọ̀Mesh icon with your other apps. Your work is already in it.</p>')); return; }
    if (ask) { h.textContent = 'Ready to install'; s.append(el('<p>It gets its own icon, and your work comes with it.</p>'), btn('Install Amọ̀Mesh', function (b) { var a = ask; if (!a) return paint(); b.disabled = true; a.prompt(); a.userChoice.then(function (c) { ask = null; if (c.outcome !== 'accepted') say('Not installed. You can do it any time.'); paint(); }); }, 'pri')); return; }
    var w = how(navigator.userAgent, navigator.maxTouchPoints > 1); s.dataset.how = w.id; h.textContent = w.t; s.append(el('<ol>' + w.li.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol>')); if (w.note) s.append(el('<p class="nt">' + w.note + '</p>'));
    if (w.copy) s.append(btn('Copy the link', function (b) { var ok = function () { b.textContent = 'Copied'; }, no = function () { b.textContent = 'pennio.agency/amomesh'; }; try { navigator.clipboard.writeText(HOME).then(ok, no); } catch (e) { no(); } }, 'pri'));
  }
  /* asked once the app is theirs, and never needed: there is no account and nothing is held back */
  function hello(box) {
    if (!inApp() && !done) return; var s = el('<section><h3>Tell me who you are</h3><p>Your name, where you live and what you want to make. I use it to plan classes. You can skip it, and the app works the same.</p></section>');
    s.append(btn('Say hello', function () { window.open('./classes/?ref=app-install#join', '_blank', 'noopener'); }, 'pri')); box.append(s);
  }
  function core(r, d) {
    if (!d) return put(r, 'Not checked yet', 'Reload this page once with internet, then look here again.');
    if (!d.missing.length) { put(r, 'Works without internet', 'The whole app is on this device.'); r.querySelector('b').className = 'ok'; return; }
    put(r, d.missing.length === 1 ? 'One part is missing' : d.missing.length + ' parts are missing', 'Get them now while you have internet.', btn('Get them', function (b) { b.disabled = true; b.textContent = 'Getting'; worker('repair').then(function (x) { core(r, x || d); if (x && x.missing.length) say('Some parts did not arrive. Check your internet and try again.'); }); }));
  }
  function pack(r, p) {
    return left(p).then(function (todo) {
      if (!todo.length) { put(r, p.n, 'Kept on this device, ' + size(p.bytes)); r.querySelector('b').className = 'ok'; return; }
      var b = btn('Get ' + size(sum(todo)), function () { b.disabled = true; b.textContent = 'Getting'; run(); });
      function run() { get(p, function (n, all) { if (b.isConnected) b.textContent = n + ' of ' + all; }).then(function () { pack(r, p); }, function (e) { pack(r, p).then(function () { r.querySelector('small').textContent = /quota/i.test(e.name + e.message) ? 'There is no space left on this device.' : 'It stopped. Tap Get to carry on from there.'; }); }); }
      put(r, p.n, p.s, b); if (busy[p.id]) { b.disabled = true; b.textContent = 'Getting'; busy[p.id].then(function () { pack(r, p); }, function () { pack(r, p); }); }
    });
  }
  function paint() {
    var box = dlg.querySelector('.in'), at = box.scrollTop; box.textContent = '';
    if (!inApp()) box.append(el('<p class="lead">Keep Amọ̀Mesh on your phone or laptop. It is free, and it works when the network goes.</p>')); first(box); hello(box);
    var off = el('<section><h3>Without internet</h3></section>'), a = row('Checking', 'Looking at what is on this device'); off.append(a); box.append(off); worker('status').then(function (d) { core(a, d); });
    if ('caches' in window) list().then(function (ps) { ps.forEach(function (p) { var r = row(p.n, p.s); off.append(r); pack(r, p).catch(function () { r.remove(); }); }); }).catch(function () { /* offline before the list was kept */ });
    var w = el('<section><h3>Your work</h3><p>It lives on this device only. If you clear the browser data, it goes too, so save a copy.</p></section>'), k = row('Checking', ''), c = row('All your projects', 'One zip file with every project in it', btn('Save a copy', function (b) { b.disabled = true; backup().then(function (n) { b.disabled = false; if (n) say(n === 1 ? 'One project saved' : n + ' projects saved'); }, function (e) { b.disabled = false; if (e.name !== 'AbortError') say('That did not work. Use File, Save as for each project.'); }); })); w.append(c, k); box.append(w);
    function guard(on, asked) {
      if (on === null) return k.remove(); if (on) { put(k, 'Protected', 'The browser will not clear your work to make space.'); k.querySelector('b').className = 'ok'; return; }
      put(k, asked ? 'Your browser said no for now' : 'Not protected yet', asked ? 'Installing the app can change that. Until then, save copies.' : 'A full device may make the browser clear it.', asked ? null : btn('Protect it', function (b) { b.disabled = true; protect().then(function (y) { guard(!!y, true); }); }));
    }
    kept().then(function (y) { guard(y); }); box.scrollTop = at;
  }
  function open() {
    if (!dlg) { var st = document.createElement('style'); st.textContent = CSS; document.head.append(st); dlg = el('<dialog id="pjInst" aria-labelledby="pjInstT"><header><h2 id="pjInstT" tabindex="-1"></h2></header><div class="in"></div></dialog>'); dlg.firstChild.append(btn('Close', close)); document.body.append(dlg); dlg.addEventListener('keydown', function (e) { e.stopPropagation(); }); dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); }); }
    dlg.querySelector('h2').textContent = inApp() ? 'Amọ̀Mesh on this device' : 'Install Amọ̀Mesh'; if (!dlg.open) dlg.showModal(); paint(); dlg.querySelector('h2').focus({ preventScroll: true });
  }

  /* ---------- opened from the device: a .amo file tapped in the file list, or a shortcut on the icon ---------- */
  if (inApp()) addEventListener('load', function () { setTimeout(protect, 3000); });
  if (window.launchQueue) addEventListener('load', function () {
    launchQueue.setConsumer(function (p) {
      if (p.files && p.files.length) p.files[0].getFile().then(function (f) { if (window.PJSplash) PJSplash.close(); return window.__pjEnt.openFile(f); }).catch(function () { say('That file could not be opened. Try File, Open.'); });
      else if (running && p.targetURL) { var g = /[?&]guide=(\w+)/.exec(p.targetURL); if (g && window.PJGuide) { if (window.PJSplash) PJSplash.close(); PJGuide.start(g[1]); } else if (/[?&]learn=1/.test(p.targetURL)) window.PJLearn.open(); }
      running = true;
    });
  });
  var running = false; /* the first launch already went through the address */
  window.PJInstall = { open: open, close: close, installed: function () { return inApp() || done; }, how: how, status: function () { return worker('status'); }, backup: backup, zip: zip };
})();
