/* Amọ̀Mesh accounts, the part in the app: sign in with Google, keep the name and learning progress on every device, sign out, download, delete.
   It is there only where the server is (cloud/). The build for that address writes AMO_ACCOUNTS = true into config.js; anywhere else nothing shows.
   The app never waits for this file: with no network, or with the server down, everything carries on and the progress is sent later.
   Under 18: a parent or guardian signs in with their own Google account. The age is asked first, so a child's email never reaches the server. */
(function (root, f) { var api = f(); if (typeof module === 'object' && module.exports) module.exports = api; else if (typeof AMO_ACCOUNTS !== 'undefined' && AMO_ACCOUNTS === true) api.boot(root); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEYS = { quest: 'pjQuest', learn: 'pj-learn-v1', guide: 'pj-guide' };

  /* ---------- two devices, one person: join what each has, lose nothing (pure, tested in cloud/test.js) ---------- */
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function num(v) { return Number.isFinite(v) ? v : 0; }
  function joined(a, b, pick) { var o = {}, k; a = obj(a); b = obj(b); for (k in a) o[k] = a[k]; for (k in b) o[k] = k in o ? pick(o[k], b[k]) : b[k]; return o; }
  function big(a, b) { return Math.max(num(a), num(b)); }
  function early(a, b) { return Math.min(num(a) || Infinity, num(b) || Infinity); }
  function quest(a, b) {
    a = obj(a); b = obj(b); if (num(a.r) !== num(b.r)) return num(a.r) > num(b.r) ? a : b;      /* the one that was reset last wins whole */
    if (!Array.isArray(a.days)) return b; if (!Array.isArray(b.days)) return a;
    var days = a.days.concat(b.days).filter(function (d, i, all) { return all.indexOf(d) === i; }).sort().slice(-60), la = a.days[a.days.length - 1] || '', lb = b.days[b.days.length - 1] || '';
    var n = la === lb ? (num(a.streak) >= num(b.streak) ? a : b) : la > lb ? a : b;             /* the streak of whoever practised last */
    var o = { v: 1, xp: big(a.xp, b.xp), done: joined(a.done, b.done, early), badges: joined(a.badges, b.badges, early), days: days, streak: num(n.streak), best: big(a.best, b.best), free: n.free === 0 ? 0 : 1, count: joined(a.count, b.count, big), courses: joined(a.courses, b.courses, big), practised: Math.max(big(a.practised, b.practised), days.length) };
    if (a.r) o.r = a.r; return o;
  }
  function learn(a, b) { return joined(a, b, function (x, y) { x = obj(x); y = obj(y); var n = num(x.t) >= num(y.t) ? x : y; return { at: num(n.at), far: big(x.far, y.far), tick: obj(n.tick), t: big(x.t, y.t) }; }); }
  function guide(a, b) { return { done: joined(obj(a).done, obj(b).done, big) }; }
  function merge(a, b) { a = obj(a); b = obj(b); var o = {}; if (a.quest || b.quest) o.quest = quest(a.quest, b.quest); if (a.learn || b.learn) o.learn = learn(a.learn, b.learn); if (a.guide || b.guide) o.guide = guide(a.guide, b.guide); return o; }
  function same(a, b) { return tidy(a) === tidy(b); }
  function tidy(v) { return JSON.stringify(v, function (k, x) { if (!x || typeof x !== 'object' || Array.isArray(x)) return x; var o = {}; Object.keys(x).sort().forEach(function (n) { o[n] = x[n]; }); return o; }); }

  /* ---------- in the browser ---------- */
  function boot(win) {
    var doc = win.document, OWNER = 'pj-acct', NAME = 'pj-name', me = null, state = 'asking', dlg = null, timer = 0, busy = null, again = false, gsi = null, note = '';
    function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private window */ } }
    function owner() { try { return JSON.parse(get(OWNER)) || {}; } catch (e) { return {}; } }
    function local() { var o = {}; Object.keys(KEYS).forEach(function (k) { try { var v = JSON.parse(get(KEYS[k])); if (v && typeof v === 'object') o[k] = v; } catch (e) { /* damaged: skip it */ } }); return o; }
    function bring(p) { Object.keys(KEYS).forEach(function (k) { put(KEYS[k], p[k] ? JSON.stringify(p[k]) : null); }); quiet = true; win.dispatchEvent(new Event('pj-progress')); quiet = false; }
    var quiet = false;
    function say(t) { var c = win.__pjCore; if (c && c.toast) c.toast(t); }
    function call(method, path, body) {
      return fetch('/api/' + path, { method: method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); });
    }

    /* the server's copy arrives: whose progress is on this device? */
    function arrive(p) {
      var o = owner(), mineToo = !o.id || o.id === p.id, all = mineToo ? merge(p.progress, local()) : p.progress;
      if (!same(all, local())) bring(all);
      if (!mineToo || !get(NAME) || o.name === undefined || get(NAME) === o.name) put(NAME, p.name);       /* a name changed here while offline is kept and sent */
      me = p; state = 'in'; put(OWNER, JSON.stringify({ id: p.id, name: p.name })); changed(); push(0);
    }
    function check() {
      return call('GET', 'me').then(function (r) { if (!r.ok) throw Error(r.status); if (r.j.person) arrive(r.j.person); else { me = null; state = 'out'; changed(); } })
        .catch(function () { state = 'offline'; changed(); });
    }
    /* send what changed, a moment after it changed; never twice at once */
    function push(wait) {
      if (!me) return; clearTimeout(timer); timer = setTimeout(function () { send(); }, wait);
    }
    function send() {
      if (!me) return Promise.resolve(false); if (busy) { again = true; return busy; } clearTimeout(timer);
      var b = {}, p = local(), n = get(NAME); if (!same(p, me.progress)) { b.progress = p; b.rev = me.rev; } if (n && n !== me.name) b.name = n;
      if (!Object.keys(b).length) { state = 'in'; return Promise.resolve(true); }
      busy = call('PUT', 'me', b).then(function (r) {
        busy = null;
        if (r.status === 401) { me = null; state = 'out'; changed(); return false; }
        if (r.status === 409) { me = r.j.person; var all = merge(me.progress, local()); if (!same(all, local())) bring(all); return send(); }   /* the other phone was first */
        if (!r.ok) throw Error(r.status);
        me = r.j.person; state = 'in'; put(OWNER, JSON.stringify({ id: me.id, name: me.name })); changed(); if (again) { again = false; push(0); } return true;
      }).catch(function () { busy = null; again = false; state = 'offline'; changed(); return false; });
      return busy;
    }
    win.addEventListener('pj-saved', function () { if (!quiet) push(2500); });
    win.addEventListener('online', function () { if (me) push(0); else if (state === 'offline') check(); });
    doc.addEventListener('visibilitychange', function () { if (doc.hidden && me) send(); });

    /* ---------- Google's own button ---------- */
    function inside() { return /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|Twitter|LinkedInApp|; wv\)/i.test(navigator.userAgent); }
    function google() {
      if (win.google && win.google.accounts && win.google.accounts.id) return Promise.resolve();
      return gsi || (gsi = new Promise(function (ok, no) { var s = doc.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = function () { gsi = null; s.remove(); no(Error('offline')); }; doc.head.append(s); }));
    }
    function signIn(box, extra) {
      box.textContent = ''; box.append(el('<p class="nt">Getting Google’s button…</p>'));
      Promise.all([google(), call('POST', 'nonce')]).then(function (a) {
        if (!a[1].ok) throw Error(a[1].status); if (!box.isConnected) return; box.textContent = ''; var hold = el('<div class="g"></div>'); box.append(hold);
        google_().initialize({ client_id: Google_client_ID, nonce: a[1].j.nonce, callback: function (c) { enter(c.credential, extra(), box); }, ux_mode: 'popup', auto_select: false, use_fedcm_for_button: true });
        google_().renderButton(hold, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: Math.min(340, Math.max(220, box.clientWidth)) });
      }).catch(function () { if (!box.isConnected) return; box.textContent = ''; box.append(el('<p class="bad">Google did not load. Check your internet.</p>'), btn('Try again', function () { signIn(box, extra); })); });
    }
    function google_() { return win.google.accounts.id; }
    function enter(pass, extra, box) {
      box.textContent = ''; box.append(el('<p class="nt" role="status">Signing you in…</p>'));
      call('POST', 'login', Object.assign({ credential: pass }, extra)).then(function (r) {
        if (r.j.need === 'agree') { note = 'There is no account for that Google email yet.'; return paint('new'); }
        if (!r.ok) throw Error(r.j.error || r.status);
        if (r.j.fresh && !owner().id && extra.name) put(NAME, r.j.person.name);
        note = r.j.fresh ? 'Your account is ready.' : ''; arrive(r.j.person); say((r.j.fresh ? 'Welcome, ' : 'Welcome back, ') + get(NAME)); paint();
      }).catch(function () { if (!box.isConnected) return; box.textContent = ''; box.append(el('<p class="bad">That did not work, and nothing was saved. Please try again.</p>'), btn('Try again', function () { signIn(box, function () { return extra; }); })); });
    }

    /* ---------- the panel ---------- */
    var CSS = '#pjAcct{box-sizing:border-box;width:min(480px,calc(100vw - 20px));max-width:none;max-height:calc(100dvh - 20px);margin:auto;padding:0;border:0;border-radius:20px;background:#191b26;color:#eceefa;font:400 16px/1.5 Inter,system-ui,sans-serif;letter-spacing:0;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.55)}#pjAcct[open]{display:flex;flex-direction:column}#pjAcct::backdrop{background:rgba(8,9,16,.8)}#pjAcct *{box-sizing:border-box}' +
      '#pjAcct header{display:flex;align-items:center;gap:10px;padding:14px 12px 8px 22px;position:static;background:none;border:0;min-height:0}#pjAcct h2{flex:1;min-width:0;margin:0;font:700 24px/1.15 Inter,system-ui,sans-serif;letter-spacing:-.02em;color:#fff;outline:0;overflow-wrap:anywhere}#pjAcct h3{margin:0 0 4px;font:700 17px/1.25 Inter,system-ui,sans-serif;color:#fff}' +
      '#pjAcct .in{padding:4px 14px 16px;overflow:auto;display:grid;gap:10px}#pjAcct p{margin:0;color:#c9cde2}#pjAcct b{color:#fff;font-weight:600;overflow-wrap:anywhere}#pjAcct .lead{padding:4px 8px}#pjAcct section{display:grid;gap:12px;padding:16px;border-radius:16px;background:#232636}#pjAcct a{color:#fff;font-weight:600;text-underline-offset:3px}#pjAcct .nt{font-size:15px}#pjAcct .ok{color:#8fe3ad}#pjAcct .bad{color:#ffb59a}' +
      '#pjAcct button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;margin:0;padding:8px 18px;border:0;border-radius:24px;background:#363b52;color:#fff;font:600 15px/1.25 Inter,system-ui,sans-serif;cursor:pointer}#pjAcct button.pri{min-height:56px;border-radius:28px;background:#ff7a45;color:#220d04;font-size:17px}#pjAcct button.txt{background:none;text-decoration:underline;text-underline-offset:3px}#pjAcct button.no{background:#7a2b2b}#pjAcct button:disabled{opacity:.6;cursor:default}#pjAcct button:focus-visible,#pjAcct input:focus-visible,#pjAcct a:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
      '#pjAcct label.f{display:grid;gap:6px;font-weight:600;color:#fff}#pjAcct input[type=text]{width:100%;min-height:48px;margin:0;padding:0 16px;border:1.5px solid #6b7294;border-radius:12px;background:#10121b;color:#fff;font:600 16px Inter,system-ui,sans-serif}#pjAcct label.t{display:flex;align-items:flex-start;gap:12px;min-height:44px;padding:8px 0;color:#dcdff0;cursor:pointer}#pjAcct input[type=checkbox]{-webkit-appearance:none;appearance:none;flex:none;width:26px!important;height:26px!important;min-width:0!important;min-height:0!important;margin:0;padding:0;border:2px solid #7d84a4;border-radius:8px;background:none;cursor:pointer}#pjAcct input[type=checkbox]:checked{border-color:#ff7a45;background:#ff7a45 url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%23220d04\' stroke-width=\'4\' stroke-linecap=\'round\' stroke-linejoin=\'round\'%3E%3Cpath d=\'M5 13l5 5L19 7\'/%3E%3C/svg%3E") center/18px no-repeat}' +
      '#pjAcct .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}#pjAcct .g{min-height:44px;color-scheme:light}@media(max-width:360px){#pjAcct .two{grid-template-columns:1fr}}';
    function el(h) { var d = doc.createElement('div'); d.innerHTML = h; return d.firstElementChild; }
    function btn(t, f, c) { var b = doc.createElement('button'); b.type = 'button'; b.textContent = t; if (c) b.className = c; b.onclick = function () { f(b); }; return b; }
    function sec(title, text) { var s = el('<section><div></div></section>'), d = s.firstChild; if (title) { var h = doc.createElement('h3'); h.textContent = title; d.append(h); } if (text) d.append(el('<p>' + text + '</p>')); return s; }
    function field(label, val) { var l = el('<label class="f"><span></span><input type="text" maxlength="30" autocapitalize="words" spellcheck="false"></label>'); l.firstChild.textContent = label; l.lastChild.value = val || ''; return l; }
    function tick(html, on) { var l = el('<label class="t"><input type="checkbox"><span>' + html + '</span></label>'); l.firstChild.checked = !!on; return l; }
    var RULES = '<a href="./terms/" target="_blank" rel="noopener">terms</a> and the <a href="./privacy/" target="_blank" rel="noopener">privacy policy</a>';

    function paint(view) {
      if (!dlg) return; var box = dlg.querySelector('.in'), h = dlg.querySelector('h2'); box.textContent = ''; view = view || (me ? 'me' : state === 'offline' ? 'offline' : 'out');
      function lead(t, c) { var p = el('<p class="lead' + (c ? ' ' + c : '') + '"></p>'); p.textContent = t; box.append(p); }
      if (note) { lead(note, view === 'me' ? 'ok' : ''); note = ''; }
      var views = { out: function () {
        h.textContent = 'Your account'; lead('Keep your name, lessons and badges on every device. The app is free with or without an account.');
        if (inside()) { var w = sec('Open it in your browser first', 'You opened this inside another app, and Google does not sign people in there. Copy the link and open it in Chrome or Safari.'); w.append(btn('Copy the link', function (b) { try { navigator.clipboard.writeText(location.origin + '/').then(function () { b.textContent = 'Copied'; }, function () { b.textContent = location.host; }); } catch (e) { b.textContent = location.host; } }, 'pri')); box.append(w); return; }
        var s = sec('Make a free account', 'How old are you?'), two = el('<div class="two"></div>'); two.append(btn('18 or older', function () { paint('adult'); }, 'pri'), btn('Under 18', function () { paint('young'); }, 'pri')); s.append(two); box.append(s);
        box.append(btn('I already have an account', function () { paint('back'); }));
      }, new: function () { views.out(); }, back: function () {
        h.textContent = 'Welcome back'; var s = sec('', 'Use the Google account you signed in with before.'), g = el('<div></div>'); s.append(g); box.append(s, btn('Go back', function () { paint('out'); }, 'txt')); signIn(g, function () { return {}; });
      }, adult: function () {
        h.textContent = 'Make your account'; var s = sec(), n = field('What should I call you?', get(NAME)), m = tick('Email me when a class opens'), g = el('<div></div>'); s.firstChild.remove();
        s.append(n, m, g, el('<p class="nt">By continuing you agree to the ' + RULES + '.</p>')); box.append(s, btn('Go back', function () { paint('out'); }, 'txt'));
        signIn(g, function () { return { agreed: 'adult', name: n.lastChild.value, mail: m.firstChild.checked }; });
      }, young: function () {
        h.textContent = 'Ask a parent or guardian'; lead('Hand them this device. An account keeps an email, so an adult signs in with their own Google account. You can still use the whole app without one.');
        var s = sec('For the parent or guardian'), n = field('The young person’s first name', get(NAME)), y = tick('I am the parent or guardian. I am 18 or older, and I agree to the ' + RULES + ' for this young person.'), m = tick('Email me when a class opens'), g = el('<div></div>'), up = false;
        s.append(n, y, m, g); box.append(s, btn('Go back', function () { paint('out'); }, 'txt'));
        function look() { var ok = y.firstChild.checked && n.lastChild.value.trim(); if (ok && !up) { up = true; signIn(g, function () { return { agreed: 'guardian', name: n.lastChild.value, mail: m.firstChild.checked }; }); } else if (!ok) { up = false; g.textContent = ''; g.append(el('<p class="nt">Fill in the name and tick the first box to continue.</p>')); } }
        y.firstChild.onchange = n.lastChild.oninput = look; look();
      }, offline: function () {
        h.textContent = 'Your account'; var o = owner(); lead(o.id ? 'You are working without the account right now. Keep going: your progress is on this device, and it is sent when the internet is back.' : 'I cannot reach the accounts right now. The app works as usual.'); box.append(btn('Try again', function (b) { b.disabled = true; check().then(function () { paint(); }); }, 'pri'));
      }, me: function () {
        h.textContent = get(NAME) || me.name; var s = sec(), n = field('Your name', get(NAME) || me.name), m = tick('Email me when a class opens', me.mail), who = el('<p><b></b><br><span></span></p>'); who.firstChild.textContent = me.email; who.lastChild.textContent = me.agreed === 'guardian' ? 'Your parent or guardian’s Google account' : 'Your Google account'; s.firstChild.replaceWith(who);
        n.lastChild.oninput = function () { var v = n.lastChild.value.replace(/\s+/g, ' ').trim(); if (v) { put(NAME, v); h.textContent = v; push(1200); } };
        m.firstChild.onchange = function () { var c = m.firstChild; c.disabled = true; call('PUT', 'me', { mail: c.checked }).then(function (r) { if (!r.ok) throw 0; me = r.j.person; c.checked = me.mail; c.disabled = false; }).catch(function () { c.checked = !c.checked; c.disabled = false; say('That was not saved. Check your internet and try again.'); }); };
        s.append(n, m); box.append(s);
        var w = sec('What is kept', 'Your name, email, lessons, quests and badges. Projects are not: they stay on this device, or in your own Google Drive if you save them there.'), two = el('<div class="two"></div>');
        two.append(btn('Download it', function () { call('GET', 'me').then(function (r) { if (!r.j.person) throw 0; return win.__pjEnt.outFile('AmoMesh account.json', new Blob([JSON.stringify(r.j.person, null, 2)], { type: 'application/json' })); }).catch(function () { say('It could not be fetched. Check your internet and try again.'); }); }), btn('Sign out', out)); w.append(two); box.append(w);
        box.append(btn('Delete my account', function () { paint('gone'); }, 'txt'));
      }, gone: function () {
        h.textContent = 'Delete your account?'; var s = sec('', 'Your name, email, lessons, quests and badges are removed from the server now, and I cannot bring them back. Projects on this device stay, and so does the progress on it.'); box.append(s);
        s.append(btn('Yes, delete it', function (b) { b.disabled = true; call('DELETE', 'me').then(function (r) { if (!r.ok) throw 0; me = null; state = 'out'; put(OWNER, null); changed(); note = 'Your account is deleted.'; paint(); }).catch(function () { b.disabled = false; say('It was not deleted. Check your internet and try again.'); }); }, 'no'), btn('Keep it', function () { paint(); }, 'pri'));
      } };
      views[view](); box.scrollTop = 0;
    }
    /* signing out clears this person off the device, so the next one on a shared phone or school computer starts clean */
    function out(b) {
      b.disabled = true;
      send().then(function (sent) { if (!sent) throw 0; return call('POST', 'logout'); }).then(function (r) { if (!r.ok) throw 0; if (win.google && win.google.accounts && win.google.accounts.id) google_().disableAutoSelect(); me = null; state = 'out'; put(OWNER, null); put(NAME, null); bring({}); changed(); note = 'Signed out. Your projects are still on this device.'; paint(); })
        .catch(function () { b.disabled = false; say('You are still signed in. Connect to the internet, then sign out.'); });
    }
    function close() { if (dlg && dlg.open) dlg.close(); }
    function open() {
      if (!dlg) {
        var st = doc.createElement('style'); st.textContent = CSS; doc.head.append(st); dlg = el('<dialog id="pjAcct" aria-labelledby="pjAcctT"><header><h2 id="pjAcctT" tabindex="-1"></h2></header><div class="in"></div></dialog>'); dlg.firstChild.append(btn('Close', close)); doc.body.append(dlg);
        dlg.addEventListener('keydown', function (e) { e.stopPropagation(); }); dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
      }
      if (!dlg.open) dlg.showModal(); paint(); dlg.querySelector('h2').focus({ preventScroll: true });
      if (state === 'asking' || state === 'offline') check().then(function () { if (dlg.open) paint(); });
    }
    function changed() { win.dispatchEvent(new Event('pj-account')); }
    win.PJAccount = { open: open, close: close, me: function () { return me || (state !== 'out' && owner().id ? { name: owner().name } : null); }, state: function () { return state; }, sync: send, check: check };
    if (doc.readyState === 'complete') setTimeout(check, 600); else win.addEventListener('load', function () { setTimeout(check, 600); });
  }
  return { merge: merge, same: same, boot: boot };
});
