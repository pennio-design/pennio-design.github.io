/* Amọ̀Mesh welcome screen.
   The name is written once, here. The picture is Ajoke, a real model from the studio (scripts/splash/render.js), over a sky drawn once in code: nothing runs while you read.
   It also asks the "carry on with your last work?" question, which used to open unseen behind this screen. */
(function () {
  'use strict';
  var NAME = 'Amọ̀Mesh', KEY = 'pj-splash-off', WHO = 'pj-name', el = null, asked = null, again = false, css = null;
  var touch = window.matchMedia && matchMedia('(pointer:coarse)').matches;
  function skip() { try { if (localStorage.getItem(KEY) === '1' || sessionStorage.getItem('pj-splash-seen')) return true; } catch (e) { } return /[?&](test|nosplash)=1|[?&]drive=[\w-]{10}|[?&](guide|open|learn)=\w/.test(location.search); /* a shared project opens straight away */ }
  /* a phone browser set to "Desktop site" pretends to be about 980 wide, and everything comes out tiny */
  function faked() { var w = innerWidth, h = innerHeight, s = Math.min(screen.width, screen.height); return (touch || navigator.maxTouchPoints > 0) && w >= 900 && (h / w > 1.6 || (s < 600 && w > 1.9 * Math.max(s, w > h ? screen.width : s))); }

  var CSS = '@font-face{font-family:Grandstander;font-weight:800;font-display:swap;src:url(./fonts/grandstander-800.woff2) format("woff2")}' +
    '#pjSplash{position:fixed;inset:0;z-index:99999;display:flex;padding:12px;overflow:auto;background:rgba(8,9,16,.86);font-family:Inter,system-ui,sans-serif;color:#eceefa;opacity:0;transition:opacity .2s ease-out}' +
    '#pjSplash.on{opacity:1}#pjSplash.off{opacity:0;pointer-events:none}' +
    '#pjSplash *{box-sizing:border-box}' +
    '.pjs-card{position:relative;width:100%;max-width:760px;margin:auto;background:#191b26;border-radius:20px;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.55)}' +
    '.pjs-art{position:relative;height:290px;overflow:hidden;background:#d9688a}.pjs-art canvas,.pjs-sun{position:absolute;inset:0;width:100%;height:100%}' +
    '.pjs-sun{background:radial-gradient(circle at 74% 46%,#fff4cf 0,#ffe0a0 11%,rgba(255,196,128,.55) 24%,rgba(255,170,120,0) 52%)}' +
    '.pjs-her{position:absolute;right:7%;top:14px;height:150%;width:auto;pointer-events:none;-webkit-user-select:none;user-select:none}' +
    '.pjs-logo{position:absolute;left:28px;top:50%;transform:translateY(-50%);max-width:54%}' +
    '.pjs-logo h2{margin:0;font-family:Grandstander,Inter,system-ui,sans-serif;font-size:58px;line-height:1.1;font-weight:800;letter-spacing:-.02em;color:#fff}.pjs-logo h2{white-space:nowrap}' +
    '.pjs-logo p{margin:12px 0 0;font-size:16px;line-height:1.4;font-weight:600;color:#fff;max-width:21em}' +
    '.pjs-x{position:absolute;right:10px;top:10px;width:44px;height:44px;border:0;border-radius:50%;background:rgba(20,14,34,.55);color:#fff;font:600 20px/1 Inter,system-ui,sans-serif;cursor:pointer;z-index:2}' +
    '.pjs-body{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:20px 22px 12px}' +
    '.pjs-btn{display:flex;flex-direction:column;justify-content:center;gap:2px;width:100%;min-height:58px;margin:0;padding:9px 16px;border:0;border-radius:12px;background:#272a3a;color:#eceefa;font:600 15px/1.25 Inter,system-ui,sans-serif;text-align:left;cursor:pointer;transition:transform .12s ease-out,background .12s}' +
    '.pjs-btn small{font:500 13px/1.3 Inter,system-ui,sans-serif;color:#aab0cc;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}' +
    '.pjs-btn:active{transform:scale(.98)}.pjs-btn.pri{grid-column:1/-1;background:#ff7a45;color:#220d04;font-size:17px;min-height:64px}.pjs-btn.pri small{color:#4a1d0b}' +
    '#pjSplash button:focus-visible,#pjSplash input:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '@media(hover:hover){.pjs-btn:hover{background:#343850}.pjs-btn.pri:hover{background:#ff8d5e}}' +
    '.pjs-rec{grid-column:1/-1;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;font-size:13px;color:#aab0cc}.pjs-rec button{min-height:44px;max-width:220px;padding:0 14px;border:0;border-radius:22px;background:#272a3a;color:#eceefa;font:600 13px Inter,system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}' +
    '.pjs-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 22px 14px;font-size:13px;color:#aab0cc}.pjs-foot label{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}' +
    '#pjSplash #pjsOff{-webkit-appearance:none;appearance:none;flex:none;width:22px;height:22px;min-width:0;min-height:0;margin:0;padding:0;border:2px solid #7d84a4;border-radius:7px;background:none;cursor:pointer}#pjSplash #pjsOff:checked{border-color:#ff7a45;background:#ff7a45 url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 16 16\'%3E%3Cpath d=\'M3 8.5l3.2 3L13 5\' fill=\'none\' stroke=\'%23220d04\' stroke-width=\'2.4\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E") center/16px no-repeat}' +
    '.pjs-foot{flex-wrap:wrap;gap:4px 8px}.pjs-foot label{margin-right:auto}.pjs-link{display:inline-flex;align-items:center;text-decoration:none;min-height:44px;padding:0 14px;border:0;border-radius:22px;background:#272a3a;color:#eceefa;font:600 13px Inter,system-ui,sans-serif;white-space:nowrap;cursor:pointer}' +
    '.pjs-why img{float:left;margin:2px 12px 4px 0}#pjSplash .pjs-why{margin:0 22px 10px;font-size:14px;line-height:1.5;color:#c3c8e0}.pjs-why a{color:#fff;font-weight:600;text-underline-offset:3px;display:inline-block;padding:4px 0}.small .pjs-why{margin:4px 16px 8px}.side .pjs-why{display:none}' +
    '.pjs-warn{margin:14px 22px 0;padding:11px 14px;border-radius:12px;background:#3a2f1d;color:#ffe2ad;font-size:14px;line-height:1.45}' +
    '.small .pjs-art{height:228px}.small .pjs-logo{left:20px;max-width:60%}.small .pjs-logo h2{font-size:min(42px,10.5vw)}.small .pjs-logo p{font-size:14px;margin-top:10px;max-width:10.6em}.small .pjs-her{right:-7%;height:138%;top:40px}.small .pjs-sun{background-position:0 0}.small .pjs-body{padding:14px 14px 6px;gap:8px}.small .pjs-foot{padding:0 16px 8px}.small:not(.side) .pjs-foot label{flex:1 0 100%}.small:not(.side) .pjs-link{flex:1;justify-content:center}.small .pjs-warn{margin:12px 14px 0}' +
    '.side .pjs-card{display:grid;grid-template-columns:38% 1fr;max-width:900px}.side .pjs-art{height:auto;grid-row:1/9;min-height:300px}.side .pjs-logo{top:auto;bottom:16px;left:18px;transform:none;max-width:none}.side .pjs-logo h2{font-size:34px}.side .pjs-logo p{display:none}.side .pjs-her{right:2%;height:112%;top:12px}.side .pjs-x{background:#272a3a}.side .pjs-body{padding:14px 62px 4px 14px;gap:8px;align-content:center}.side .pjs-btn{min-height:50px;padding:6px 14px}.side .pjs-foot{padding:0 14px 6px}' +
    '.pjs-name{display:flex;align-items:center;gap:14px;min-height:52px;margin:16px 22px -8px;color:#fff;font-weight:600;font-size:16px}.pjs-name label{flex:none;line-height:1.25}.pjs-name small{display:block;font:400 13px/1.35 Inter,system-ui,sans-serif;color:#aab0cc}.pjs-name b{flex:1;min-width:0;font-size:18px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#pjSplash #pjsName{flex:1;min-width:0;width:100%;min-height:48px;margin:0;padding:0 16px;border:1.5px solid #6b7294;border-radius:12px;background:#10121b;color:#fff;font:600 16px Inter,system-ui,sans-serif}.pjs-name button{flex:none;min-height:44px;padding:0 16px;border:0;border-radius:22px;background:#272a3a;color:#eceefa;font:600 13px Inter,system-ui,sans-serif;cursor:pointer}' +
    '.small .pjs-name{margin:12px 16px -4px}.side .pjs-name{margin:10px 62px -4px 14px;min-height:48px}@media(max-height:760px){.pjs-art{height:212px}.small .pjs-art{height:178px}.small .pjs-her{top:50px}.side .pjs-her{top:12px}.side .pjs-art{height:auto}}' +
    '.pjs-shade{display:none}.side .pjs-shade{display:block;position:absolute;left:0;right:0;bottom:0;height:46%;background:linear-gradient(rgba(25,14,36,0),rgba(25,14,36,.82))}' +
    '@media(prefers-reduced-motion:no-preference){.pjs-sun{animation:pjsSun .9s cubic-bezier(.22,.8,.3,1) both}.pjs-her{animation:pjsHer .5s .08s cubic-bezier(.22,.8,.3,1) both}@keyframes pjsSun{from{transform:translateY(26%);opacity:.3}}@keyframes pjsHer{from{transform:translateY(16px);opacity:0}}}' +
    '@media(prefers-reduced-motion:reduce){#pjSplash,.pjs-btn{transition:none}}';

  function sky(cv) {
    var b = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = cv.width = Math.max(2, Math.round(cv.clientWidth * d)), h = cv.height = Math.max(2, Math.round(cv.clientHeight * d)), x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3a3578'); g.addColorStop(.42, '#b04d86'); g.addColorStop(.72, '#ee7f6c'); g.addColorStop(1, '#ffc58a'); x.fillStyle = g; x.fillRect(0, 0, w, h); return b;
  }
  function hills(cv) {
    var d = Math.min(2, devicePixelRatio || 1), w = cv.width = Math.max(2, Math.round(cv.clientWidth * d)), h = cv.height = Math.max(2, Math.round(cv.clientHeight * d)), x = cv.getContext('2d');
    function rnd(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
    [[.72, '#7a4487', '#8a4f8f', 5], [.84, '#5a3576', '#683e80', 9], [.95, '#3b2560', '#462c6b', 14]].forEach(function (L) { var r = rnd(L[3] * 31), n = Math.max(6, Math.round(w / h * 5)), p = [], i; for (i = 0; i <= n; i++) p.push([(i / n * 1.1 - .05) * w, h * (L[0] - .13 * r())]);
      for (i = 0; i < n; i++) { x.fillStyle = x.strokeStyle = L[1 + i % 2]; x.beginPath(); x.moveTo(p[i][0], h); x.lineTo(p[i][0], p[i][1]); x.lineTo(p[i + 1][0], p[i + 1][1]); x.lineTo(p[i + 1][0], h); x.closePath(); x.fill(); x.stroke(); } });
  }
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return !isFinite(m) ? '' : m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : m < 2880 ? 'yesterday' : Math.round(m / 1440) + ' days ago'; }
  function btn(a, title, small, cls) { var b = document.createElement('button'); b.type = 'button'; b.className = 'pjs-btn' + (cls ? ' ' + cls : ''); b.dataset.a = a; b.append(title); if (small) { var s = document.createElement('small'); s.textContent = small; b.append(s); } return b; }

  /* what to call the person: optional, typed once, kept on this device. The class form fills it in, and nothing sends it but that form */
  function who(v) {
    try { if (v !== undefined) { v = String(v).replace(/\s+/g, ' ').trim().slice(0, 30); if (v) localStorage.setItem(WHO, v); else localStorage.removeItem(WHO); window.dispatchEvent(new Event('pj-saved')); } return localStorage.getItem(WHO) || ''; } catch (e) { return ''; }
  }
  function greet(hello, edit) {
    var box = el.querySelector('.pjs-name'), n = who(); box.textContent = '';
    if (n && !edit) { var t = document.createElement('b'), c = document.createElement('button'); t.textContent = hello + ', ' + n; c.type = 'button'; c.textContent = 'Change name'; c.onclick = function () { greet(hello, true); box.querySelector('input').focus(); }; box.append(t, c); return; }
    box.innerHTML = '<label for="pjsName">Your name<small>' + (window.PJAccount && PJAccount.me() ? 'Saved in your account' : 'Stays on this device') + '</small></label><input id="pjsName" type="text" maxlength="30" autocomplete="given-name" autocapitalize="words" spellcheck="false" enterkeyhint="done">';
    var i = box.querySelector('input'); i.value = n;
    i.oninput = function () { who(i.value); }; /* saved as it is typed, and nothing moves: the next tap may already be on its way to a button */
    i.onkeydown = function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); i.blur(); greet('Hello'); var p = el.querySelector('.pri'); if (p && !touch) p.focus({ preventScroll: true }); } };
  }

  function fill() {
    if (!el) return; var box = el.querySelector('.pjs-body'), B = window.__pjEnt, L = (B && B.recentList ? B.recentList() : []).slice(0, 3); box.textContent = '';
    if (asked) { var d = asked.doc, n = (d.objects || []).length; box.append(btn('carry', 'Carry on: ' + (d.name || 'Untitled'), [n ? n + (n === 1 ? ' object' : ' objects') : '', ago(Date.parse(d.updatedAt))].filter(Boolean).join(', '), 'pri'), btn('new', 'New scene', 'Keeps your last work')); }
    else box.append(btn('new', 'New scene', 'Start with one simple shape', 'pri'));
    box.append(btn('open', 'Open a file', 'A .amo file'), btn('learn', 'Learn', 'Short lessons'), btn('village', 'See a sample', asked ? 'A small village' : 'A small village, ready to explore'));
    if (asked) { /* four small ones make two neat rows */ } else box.lastChild.style.gridColumn = '1/-1';
    if (L.length) { var r = document.createElement('div'); r.className = 'pjs-rec'; r.append('Recent'); L.forEach(function (f) { var b = document.createElement('button'); b.type = 'button'; b.dataset.rid = f.id; b.textContent = f.name; b.title = f.name + ', ' + ago(f.t); r.append(b); }); box.append(r); }
    var p = box.querySelector('.pri'); if (p && !touch) p.focus({ preventScroll: true });
  }
  function fit() {
    if (!el) return; var card = el.querySelector('.pjs-card'), z = faked() ? Math.max(1, innerWidth / 412) : 1, w = innerWidth / z, h = innerHeight / z; card.style.zoom = z;
    el.classList.toggle('side', w > h && h < 520 && w > 560); el.classList.toggle('small', w <= 600); el.querySelector('.pjs-warn').hidden = z === 1; sky(el.querySelector('.pjs-sky')); hills(el.querySelector('.pjs-hills'));
  }
  function open(second) {
    if (el) return; again = !!second; if (!css) { css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css); }
    el = document.createElement('div'); el.id = 'pjSplash'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Welcome to ' + NAME);
    el.innerHTML = '<div class="pjs-card"><div class="pjs-art"><canvas class="pjs-sky"></canvas><div class="pjs-sun"></div><canvas class="pjs-hills"></canvas><img class="pjs-her" src="./art/splash-ajoke.webp" width="660" height="1000" alt="Ajoke, a character made in the studio"><div class="pjs-shade"></div><div class="pjs-logo"><h2></h2><p>Make 3D characters and films, right in your browser.</p></div></div>' +
      '<button type="button" class="pjs-x" data-a="close" aria-label="Close">&times;</button><p class="pjs-warn" hidden>Things look small because your browser is showing the computer version. Open the browser menu and turn off <b>Desktop site</b>.</p><div class="pjs-name"></div><div class="pjs-body"></div><p class="pjs-why"><img src="./logo/mascot-small.svg" width="52" height="51" alt="">Most African animators taught themselves (UNESCO, 2021). I built a free place to learn and make films. <a href="./story/#why" target="_blank" rel="noopener">Read why</a></p><div class="pjs-foot"><label><input type="checkbox" id="pjsOff"> Do not show this again</label><button type="button" class="pjs-link" data-a="install">Install</button><button type="button" class="pjs-link" data-a="drive">Google Drive</button><a class="pjs-link" href="./story/" target="_blank" rel="noopener">My story</a></div></div>';
    if (!window.PJInstall || PJInstall.installed()) el.querySelector('[data-a=install]').remove();
    if (window.PJAccount) { var ac = el.querySelector('[data-a=drive]'); ac.dataset.a = 'account'; ac.textContent = PJAccount.me() ? 'Your account' : 'Sign in'; } /* Drive keeps its own button in the bar at the top */
    el.querySelector('h2').textContent = NAME; /* one word, one line */
    var off = el.querySelector('#pjsOff'); try { off.checked = localStorage.getItem(KEY) === '1'; } catch (e) { }
    Array.prototype.forEach.call(document.body.children, function (n) { if (!n.inert && !/^(SCRIPT|STYLE)$/.test(n.tagName)) { n.inert = true; n.dataset.pjsInert = '1'; } });
    document.body.appendChild(el); greet('Welcome back'); fit(); fill(); addEventListener('resize', fit); document.addEventListener('keydown', key, true);
    el.addEventListener('click', function (e) { var r = e.target.closest('[data-rid]'), b = e.target.closest('[data-a]'); if (r) { answer(false); close(); later(function () { window.__pjEnt.openRecent(r.dataset.rid); }); } else if (b) run(b.dataset.a); else if (e.target === el) run('close'); });
    requestAnimationFrame(function () { if (el) el.classList.add('on'); });
  }
  function later(f) { setTimeout(function () { try { f(); } catch (e) { console.warn('welcome', e); } }, 260); }
  function answer(yes) { var a = asked; asked = null; if (a) a.done(yes); }
  function close() {
    if (!el) return; var old = el; el = null; old.classList.remove('on'); old.classList.add('off'); removeEventListener('resize', fit); document.removeEventListener('keydown', key, true);
    document.querySelectorAll('[data-pjs-inert]').forEach(function (n) { n.inert = false; delete n.dataset.pjsInert; });
    try { sessionStorage.setItem('pj-splash-seen', '1'); if (old.querySelector('#pjsOff').checked) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { }
    setTimeout(function () { old.remove(); }, 220);
  }
  function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); run('close'); } else if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopPropagation(); /* no app shortcuts behind this screen */ }
  function run(a) {
    var fresh = !!asked || again; answer(a === 'carry' || a === 'close' || a === 'learn' || a === 'drive' || a === 'account' || a === 'install'); close(); /* closing never throws work away */
    later(function () {
      if (a === 'new' && fresh) __pjEnt.newProject();
      if (a === 'open') __pjEnt.openProject();
      if (a === 'install') PJInstall.open();
      if (a === 'account') PJAccount.open();
      if (a === 'drive') PJDrive.ready() ? PJDrive.home() : PJDrive.setup();
      if (a === 'learn' && window.PJLearn) PJLearn.open();
      if (a === 'village') { var s = document.getElementById('pj-script-preset'), go = document.getElementById('pj-script-loadrun'); if (s && go) { s.value = 'arch-village'; s.dispatchEvent(new Event('change', { bubbles: true })); go.click(); } }
    });
  }
  window.PJSplash = { name: NAME, who: who, open: function () { open(true); }, close: close,
    /* the app asks here whether to bring back unsaved work; null = this screen is not up, ask the usual way */
    ask: function (doc) { if (!el) return null; return new Promise(function (ok) { asked = { doc: doc, done: ok }; fill(); }); } };
  addEventListener('pj-account', function () { if (!el) return; var b = el.querySelector('[data-a=account]'), i = el.querySelector('#pjsName'); if (b) b.textContent = PJAccount.me() ? 'Your account' : 'Sign in'; if (i !== document.activeElement || !i) greet('Welcome back'); });
  if (skip()) return;
  if (document.body) open(); else document.addEventListener('DOMContentLoaded', function () { open(); });
})();
