/* Amọ̀Mesh and Google Drive: sign-in, the one-time setup guide, and plain help for Google's error pages.

   OWNER: the site's Google client ID lives in /config.js (Google_client_ID). While it is there nobody sees the setup
   guide, they only tap "Continue with Google". A client ID is public by design. Never put a client secret there. */
var PJ_GOOGLE_CLIENT = typeof Google_client_ID === 'string' ? Google_client_ID.trim() : '';

(function () {
  'use strict';
  var SAVED = 'pj-gcid', STEP = 'pj-gstep', SCOPE = 'https://www.googleapis.com/auth/drive.file', ID = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/i;
  var PICKER = '/apis/library/picker.googleapis.com', ORIGIN = location.origin, CONSOLE = 'https://console.cloud.google.com', dlg = null, wait = null, cl = null, clFor = '', ready = false, loading = null;
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } }
  function id() { var v = (PJ_GOOGLE_CLIENT || get(SAVED) || '').trim(); return ID.test(v) ? v : ''; }
  /* what was pasted, in words; '' = good */
  function check(v) {
    v = (v || '').trim(); if (!v) return 'Paste the Client ID here.';
    if (/^GOCSPX-/.test(v)) return 'That is the Client secret. Do not share it. The one we need is the Client ID, just above it.';
    if (/^AIza/.test(v)) return 'That is an API key. We need the Client ID. It ends with .apps.googleusercontent.com';
    if (/^https?:|@/.test(v) && !ID.test(v)) return 'That is not a Client ID. It ends with .apps.googleusercontent.com';
    if (/^\d+-[a-z0-9]+(\.apps?.*)?$/i.test(v) && !ID.test(v)) return 'Part of it is missing. It must end with .apps.googleusercontent.com';
    return ID.test(v) ? '' : 'That is not a Client ID. It looks like 1234567890-abc123.apps.googleusercontent.com';
  }
  /* apps such as Instagram open pages in their own small browser, where Google refuses to sign anyone in */
  function inApp() { return /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|Twitter|; wv\)/i.test(navigator.userAgent); }

  function load() {
    if (window.google && google.accounts && google.accounts.oauth2) { ready = true; return Promise.resolve(); }
    return loading || (loading = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = function () { ready = true; ok(); }; s.onerror = function () { loading = null; s.remove(); no(new Error('offline')); }; document.head.append(s); }));
  }

  /* ---------- the one-time setup, one screen per step ---------- */
  var STEPS = [
    { t: 'Make a project', open: '/projectcreate', go: 'Open Google Cloud', copy: [['Project name', 'Amọ̀Mesh']], li: ['Sign in with the Google account that will own this.', 'Paste the name, then tap <b>Create</b>.', 'Wait for Google to say it is ready. Then come back to this tab.'] },
    { t: 'Turn on Google Drive', open: '/apis/library/drive.googleapis.com', go: 'Open the Drive page', open2: ['Open the Picker page', PICKER], li: ['Look at the top of the page. It must say <b>Amọ̀Mesh</b>. If not, tap the name there and pick it.', 'Tap <b>Enable</b>.', 'Do the same on the Picker page. People need it to open a project someone shared with them.'] },
    { t: 'Say who the app is', open: '/auth/overview', go: 'Open the app page', copy: [['App name', 'Amọ̀Mesh']], li: ['Tap <b>Get started</b>.', 'Paste the app name and choose your email.', 'For Audience choose <b>External</b>. Internal only works inside one company.', 'Type your email again, agree, then tap <b>Create</b>.'] },
    { t: 'Make the Client ID', open: '/auth/clients/create', go: 'Open the Client page', copy: [['This site', ORIGIN]], li: ['For Application type choose <b>Web application</b>.', 'Under <b>Authorized JavaScript origins</b> tap <b>Add URI</b> and paste this site.', 'Leave <b>redirect URIs</b> empty. Amọ̀Mesh does not use them.', 'Tap <b>Create</b>. Copy the <b>Client ID</b>. You do not need the secret.'] },
    { t: 'Paste the Client ID', paste: true, li: [] },
    { t: 'Let people in', open: '/auth/audience', go: 'Open the Audience page', li: ['Tap <b>Publish app</b>, then <b>Confirm</b>. Now anyone can sign in.', 'If you skip this, only people listed under <b>Test users</b> can sign in. Everyone else is blocked.', 'Do not add more permissions. Amọ̀Mesh only asks for the files it makes, and that keeps the warning page away.'] }
  ];

  /* ---------- what Google's page said, and what to do ---------- */
  var HELP = {
    testing: { q: '“Access blocked” or “Error 403: access_denied”', li: ['The app is still in testing, so only listed people can enter.', 'Ask the owner to add your email under <b>Test users</b>, or to tap <b>Publish app</b>.', 'Then try again with the same email.'], own: 'Open Audience. Tap Publish app, or add the email under Test users.', open: '/auth/audience' },
    origin: { q: '“Error 400: origin_mismatch”', li: ['Open your Client ID in Google Cloud.', 'Under <b>Authorized JavaScript origins</b>, add this site exactly as written here. No slash at the end.', 'Tap <b>Save</b>. Wait a few minutes. Google can be slow to notice.'], copy: [['This site', ORIGIN]], open: '/auth/clients' },
    client: { q: '“Error 401: invalid_client”', li: ['Google does not know this Client ID. It was copied wrongly, or deleted.', 'Copy it again from Google Cloud and paste it here.'], open: '/auth/clients', step: 4 },
    org: { q: '“org_internal” or “admin policy”', li: ['Your school or work account does not allow this app.', 'Try again with your own Gmail account.'], own: 'If your own Gmail is blocked too, open Audience and change Internal to External.', open: '/auth/audience' },
    inapp: { q: '“disallowed_useragent”', li: ['You are inside another app’s small browser. Google does not allow sign-in there.', 'Copy the address, open <b>Chrome</b> or <b>Safari</b>, and paste it.'], copy: [['Address', location.href.split('#')[0]]] },
    unverified: { q: '“Google hasn’t verified this app”', li: ['First check that you opened Amọ̀Mesh yourself, at <b>' + location.host + '</b>. If a stranger sent you here, tap <b>Back to safety</b>.', 'Tap <b>Advanced</b>. It is small, near the bottom left.', 'Tap <b>Go to Amọ̀Mesh (unsafe)</b>.', 'Tap <b>Continue</b>.'], why: 'You should not normally see this page, because Amọ̀Mesh only asks for a permission Google calls non-sensitive. “Unsafe” is its word for every app it has not checked. Amọ̀Mesh can only see files it makes and files you pick, not the rest of your Drive. Some accounts only show <b>Continue</b>: tap that.', own: 'This page means a setting is off. Open Audience and tap Publish app. Under Data access, remove any extra permission.', open: '/auth/audience' },
    picker: { q: '“API developer key is invalid”, or an empty box', li: ['Google’s file list is not turned on for this app yet.', 'The owner has to turn on <b>Google Picker</b>.', 'Until then, ask for the .amo file itself and use File, <b>Open</b>.'], own: 'Open the page below, check that the top says Amọ̀Mesh, and tap Enable. Wait a few minutes.', open: PICKER },
    popup: { q: 'The Google window did not open', li: ['Your browser stopped it.', 'Look for a small “pop-up blocked” note near the address bar and choose <b>Allow</b>.', 'On iPhone: Settings, Safari, turn off <b>Block Pop-ups</b>.', 'Then tap Try again.'] }
  };
  /* problems the app can see for itself */
  var SEEN = {
    offline: { t: 'Could not reach Google', li: ['Check your data or Wi-Fi.', 'If you use an ad blocker, turn it off for this site.', 'Your work is still saved on this device.'] },
    denied: { t: 'You did not give permission', li: ['Nothing was saved to Drive.', 'Tap Try again, then <b>Continue</b> or <b>Allow</b>. Amọ̀Mesh only sees the files it makes and the files you pick.'] },
    scope: { t: 'One box was left empty', li: ['Google asked if Amọ̀Mesh may keep files in your Drive.', 'Tap Try again and tick that box. Then tap <b>Continue</b>.'] },
    api: { t: 'Google Drive is not turned on', li: ['The owner still has to turn on Drive for this app.', 'Open the page below, check the project name at the top, and tap <b>Enable</b>.', 'Wait a few minutes, then try again.'], open: '/apis/library/drive.googleapis.com' },
    full: { t: 'Your Google Drive is full', li: ['Delete some files, then empty the Bin in Google Drive.', 'Or use File, Save to keep the project on this device.'] }
  };

  var CSS = '#pjPickBar{position:fixed;z-index:100002;top:0;left:0;right:0;display:flex;align-items:center;gap:12px;min-height:56px;padding:6px 8px 6px 16px;background:#191b26;color:#fff;font:600 15px/1.3 Inter,system-ui,sans-serif}#pjPickBar b{flex:1}#pjPickBar button{min-height:44px;padding:0 16px;border:0;border-radius:12px;background:#ff7a45;color:#220d04;font:600 15px Inter,system-ui,sans-serif}' +
    '.picker-dialog-bg{z-index:100000!important}.picker-dialog{z-index:100001!important}@media(max-width:620px),(max-height:480px){.picker-dialog{top:56px!important;left:0!important;width:100%!important;height:calc(100dvh - 56px)!important;box-sizing:border-box}.picker-dialog-content{width:100%!important;height:100%!important}}' +
    '#pjDrive{box-sizing:border-box;width:min(480px,calc(100vw - 20px));max-width:none;max-height:calc(100dvh - 20px);margin:auto;padding:0;border:0;border-radius:20px;background:#191b26;color:#eceefa;font:400 15px/1.5 Inter,system-ui,sans-serif;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.55)}#pjDrive[open]{display:flex;flex-direction:column}#pjDrive::backdrop{background:rgba(8,9,16,.8)}#pjDrive *{box-sizing:border-box}' +
    '#pjDrive header{display:flex;align-items:center;gap:10px;padding:12px 12px 4px 20px;position:static;background:none;border:0;min-height:0}#pjDrive h2{flex:1;margin:0;font:700 21px/1.2 Inter,system-ui,sans-serif;letter-spacing:-.02em;color:#fff}' +
    '#pjDrive .in{padding:4px 20px 16px;overflow:auto}#pjDrive p{margin:6px 0 12px;color:#c9cde2}#pjDrive b{color:#fff;font-weight:600}#pjDrive ol,#pjDrive ul{margin:8px 0 14px;padding-left:24px}#pjDrive li{margin:7px 0;padding-left:4px;color:#dcdff0}' +
    '#pjDrive button,#pjDrive a.b{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:48px;margin:0 0 8px;padding:8px 16px;border:0;border-radius:12px;background:#272a3a;color:#eceefa;font:600 15px/1.25 Inter,system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer}' +
    '#pjDrive button.pri,#pjDrive a.pri{background:#ff7a45;color:#220d04}#pjDrive button:disabled{opacity:.55;cursor:default}#pjDrive .row{display:flex;gap:8px;margin:0;padding:0;border:0;background:none}#pjDrive h2:focus{outline:none}#pjDrive .row>*{flex:1}#pjDrive .q{justify-content:flex-start;text-align:left}#pjDrive .x{width:auto;min-height:44px;margin:0;padding:0 14px;font-size:14px}' +
    '#pjDrive .legal{display:flex;gap:24px;justify-content:center;margin:4px 0 0}#pjDrive .legal a{display:inline-flex;align-items:center;min-height:44px;color:#c9cde2;font-size:14px;text-decoration:underline}#pjDrive button:focus-visible,#pjDrive a:focus-visible,#pjDrive input:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '#pjDrive .cp{display:flex;align-items:center;gap:10px;margin:0 0 8px;padding:8px 8px 8px 14px;border-radius:12px;background:#10121b}#pjDrive .cp span{flex:1;min-width:0;font-weight:600;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}#pjDrive .cp small,#pjDrive label small{display:block;font:500 13px/1.4 Inter,system-ui,sans-serif;color:#aab0cc}#pjDrive .cp button{width:auto;min-width:76px;min-height:44px;margin:0}' +
    '#pjDrive input{width:100%;min-height:48px;margin:4px 0 0;padding:0 14px;border:1.5px solid #6b7294;border-radius:12px;background:#10121b;color:#fff;font:500 16px Inter,system-ui,sans-serif}#pjDrive .msg{min-height:44px;margin:8px 0;font-size:14px}#pjDrive .bad{color:#ffb59a}#pjDrive .good{color:#8fe3ad}' +
    '#pjDrive .bar{height:6px;margin:4px 0 12px;border-radius:3px;background:#2d3146;overflow:hidden}#pjDrive .bar i{display:block;height:100%;border-radius:3px;background:#ff7a45}#pjDrive .note{padding:11px 14px;border-radius:12px;background:#262a3b;font-size:14px}';

  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
  function list(a, tag) { return el('<' + tag + '>' + a.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</' + tag + '>'); }
  function btn(text, fn, cls) { var b = el('<button type="button"></button>'); b.textContent = text; if (cls) b.className = cls; b.onclick = fn; return b; }
  function link(text, path, cls) { var a = el('<a class="b" target="_blank" rel="noopener"></a>'); a.textContent = text; a.href = CONSOLE + path; if (cls) a.className += ' ' + cls; return a; }
  function row() { var r = el('<div class="row"></div>'); r.append.apply(r, arguments); return r; }
  function copyBox(c) {
    var r = el('<div class="cp"><span><small></small></span></div>'), s = r.firstChild; s.firstChild.textContent = c[0]; var v = document.createElement('b'); v.textContent = c[1]; s.append(v);
    r.append(btn('Copy', function () { var b = this, ok = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1600); }, hand = function () { getSelection().selectAllChildren(v); b.textContent = 'Hold to copy'; }; try { navigator.clipboard.writeText(c[1]).then(ok, hand); } catch (e) { hand(); } })); return r;
  }
  function view(title, parts) {
    if (!dlg) { var st = document.createElement('style'); st.textContent = CSS; document.head.append(st); dlg = el('<dialog id="pjDrive" aria-labelledby="pjDriveT"><header><h2 id="pjDriveT" tabindex="-1"></h2></header><div class="in"></div></dialog>'); dlg.firstChild.append(btn('Close', close, 'x')); document.body.append(dlg);
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); }); dlg.addEventListener('keydown', function (e) { e.stopPropagation(); }); }
    dlg.inert = false; dlg.querySelector('h2').textContent = title; var box = dlg.querySelector('.in'); box.textContent = ''; parts.forEach(function (p) { if (p) box.append(typeof p === 'string' ? el('<p>' + p + '</p>') : p); }); box.scrollTop = 0;
    if (!dlg.open) dlg.showModal(); dlg.querySelector('h2').focus({ preventScroll: true });
  }
  function close() { if (dlg && dlg.open) dlg.close(); if (wait) { var w = wait; wait = null; w.no(new Error('cancelled')); } }
  function device() { close(); if (window.__pjCmd && __pjCmd.save) __pjCmd.save(); }

  /* ---------- screens ---------- */
  function home() {
    if (!id()) return view('Google Drive is not set up yet', ['The owner of this app has to connect it to Google once. After that, anyone signs in with one tap.', btn('Save on this device instead', device, 'pri'), btn('I am the owner: set it up', function () { step(+get(STEP) || 0); })]);
    if (inApp()) return trouble('inapp');
    var go = btn(ready ? 'Continue with Google' : 'Getting ready…', ask, 'pri'); go.disabled = !ready;
    view(wait && wait.why === 'open' ? 'Sign in to open it' : wait && wait.why === 'other' ? 'Choose another account' : 'Save to your Google Drive', ['Google opens a small window. Pick your account, then tap <b>Continue</b>.', list(['Amọ̀Mesh only sees the files it makes and the files you pick.', 'It cannot read your other files, photos or email.'], 'ul'), go, btn('Google showed an error', help), el('<p class="legal"><a href="./privacy/" target="_blank" rel="noopener">Privacy policy</a><a href="./terms/" target="_blank" rel="noopener">Terms</a></p>'), PJ_GOOGLE_CLIENT ? null : btn('Setup', function () { step(4); })]);
    /* loaded before the tap: a window opened later than the tap gets blocked */
    if (!ready) load().then(function () { go.disabled = false; go.textContent = 'Continue with Google'; }, function () { if (go.isConnected) seen('offline'); });
  }
  function ask() {
    var c = id(); if (!c) return home(); if (!ready) return home();
    if (!cl || clFor !== c) { clFor = c; cl = google.accounts.oauth2.initTokenClient({ client_id: c, scope: SCOPE,
      callback: function (r) {
        if (r.error) return r.error === 'access_denied' ? seen('denied') : /client/.test(r.error) ? trouble('client') : help();
        if (r.scope && r.scope.split(' ').indexOf(SCOPE) < 0) return seen('scope');
        var t = { token: r.access_token, until: Date.now() + (r.expires_in || 3600) * 1000 }, w = wait; wait = null; put(STEP, null);
        if (w) { close(); w.ok(t); } else done();
      },
      error_callback: function (e) { if (e && e.type === 'popup_failed_to_open') trouble('popup'); else help(true); } }); }
    cl.requestAccessToken({ prompt: wait && wait.why === 'other' ? 'select_account' : '' });
  }
  function done() {
    var L = location.href.split('#')[0].split('?')[0] + '#google=' + id();
    view('Google Drive works', ['Use File, <b>Save to Google Drive</b> from now on.', PJ_GOOGLE_CLIENT ? null : 'On another phone or computer, open this link and the setup is already filled in:', PJ_GOOGLE_CLIENT ? null : copyBox(['Setup link', L]), btn('Start creating', close, 'pri')]);
  }
  function step(i) {
    i = Math.max(0, Math.min(STEPS.length - 1, i)); put(STEP, i); var s = STEPS[i], parts = [], last = i === STEPS.length - 1, next = btn(last ? 'Try it now' : 'Done, next', function () { if (last) home(); else step(i + 1); }, s.open ? '' : 'pri');
    var bar = el('<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + STEPS.length + '" aria-valuenow="' + (i + 1) + '" aria-label="Setup progress"><i></i></div>'); bar.firstChild.style.width = (i + 1) / STEPS.length * 100 + '%';
    parts.push(bar, el('<p>Step ' + (i + 1) + ' of ' + STEPS.length + (i ? '' : '. It is free, and you do it once.') + '</p>')); if (s.open) parts.push(link(s.go, s.open, 'pri')); if (s.open2) parts.push(link(s.open2[0], s.open2[1], 'pri')); if (s.li.length) parts.push(list(s.li, 'ol')); else parts.push('It ends with <b>.apps.googleusercontent.com</b>'); (s.copy || []).forEach(function (c) { parts.push(copyBox(c)); });
    if (s.paste) {
      var lab = el('<label><small>Client ID</small><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url"></label>'), inp = lab.querySelector('input'), m = el('<p class="msg" role="status"></p>'); inp.value = get(SAVED) || '';
      var test = function () { var bad = check(inp.value); m.textContent = bad || 'That is a Client ID. Saved on this device.'; m.className = 'msg ' + (bad ? inp.value ? 'bad' : '' : 'good'); next.disabled = !!bad; if (!bad) put(SAVED, inp.value.trim()); };
      inp.oninput = test; test(); parts.push(lab, m);
    }
    parts.push(row(btn('Back', function () { if (i) step(i - 1); else home(); }), next)); if (s.open) parts.push(el('<p class="note">Google sometimes changes its words. If a button has another name, look for the closest one.</p>'));
    view(s.t, parts);
  }
  function help(closed) {
    view(closed === true ? 'Google’s window closed' : 'What did Google say?', [closed === true ? 'If you closed it yourself, just try again. If it showed an error, tap what it said:' : 'Tap the words you saw on Google’s page.'].concat(Object.keys(HELP).map(function (k) { return btn(HELP[k].q, function () { trouble(k); }, 'q'); }), [btn('Try again', again, 'pri')]));
  }
  function again() { if (wait && wait.again) wait.again(); else home(); }
  function trouble(k) { var h = HELP[k]; show(h.q.replace(/[“”]/g, ''), h, true); }
  function seen(k) { show(SEEN[k].t, SEEN[k]); }
  function show(t, h, back) {
    var own = !PJ_GOOGLE_CLIENT && id() || h.own; view(t, [list(h.li, 'ol')].concat((h.copy || []).map(copyBox), [h.why ? el('<p class="note">' + h.why + '</p>') : null, h.own ? '<b>Are you the owner?</b> ' + h.own : null, h.step != null && !PJ_GOOGLE_CLIENT ? btn('Paste it again', function () { step(h.step); }) : null, h.open && own ? link('Open it in Google Cloud', h.open) : null,
      row(btn('Back', back ? help : home), btn('Try again', again, 'pri'))]));
  }
  function shared(v) {
    view('Use this Google setup?', ['The link you opened has a Google setup inside it.', 'Say yes only if you know who sent it. You still choose your own Google account, and it will not see your password.', btn('Yes, use it', function () { put(SAVED, v); home(); }, 'pri'), btn('No', close)]);
  }

  /* ---------- sharing ---------- */
  function hide() { if (dlg && dlg.open) dlg.close(); }
  /* a screen that ends in an answer; closing it counts as 'cancelled' */
  function hold(draw) { if (wait) { wait.no(new Error('cancelled')); wait = null; } return new Promise(function (ok, no) { var me = wait = { ok: ok, no: no }; draw(function (v) { if (wait !== me) return; wait = null; hide(); ok(v); }, me); }); }
  function invite() {
    return hold(function (done) { view('Someone shared a project with you', ['It opens here, in Amọ̀Mesh.', 'The work you have open now is safe. To get it back, tap Learn, <b>Welcome screen</b>. It is under Recent.', btn('Open it', function () { done(true); }, 'pri'), btn('Not now', function () { done(false); })]); }).catch(function () { return false; });
  }
  function loadPicker() {
    if (window.google && google.picker) return Promise.resolve();
    return new Promise(function (ok, no) { var fail = function () { no(new Error('offline')); }, go = function () { gapi.load('picker', { callback: ok, onerror: fail }); }; if (window.gapi) return go(); var s = document.createElement('script'); s.src = 'https://apis.google.com/js/api.js'; s.onload = go; s.onerror = function () { s.remove(); fail(); }; document.head.append(s); });
  }
  /* Google's own file list. Amọ̀Mesh gets the one file the person picks and nothing else. */
  function picker(fid, token, end) {
    var P = google.picker, v = new P.DocsView(), box, over = false, bar = el('<div id="pjPickBar"><b>Tap the project, then Select</b></div>');
    function stop(r) { if (over) return; over = true; try { box.setVisible(false); if (box.dispose) box.dispose(); } catch (e) { } bar.remove(); end(r); }
    if (fid && v.setFileIds) v.setFileIds(fid); else if (v.setOwnedByMe) v.setOwnedByMe(false);
    if (v.setMode && P.DocsViewMode) v.setMode(P.DocsViewMode.LIST);
    box = new P.PickerBuilder().setAppId(id().split('-')[0]).setOAuthToken(token).setOrigin(ORIGIN).addView(v).setCallback(function (r) {
      if (r.action === P.Action.PICKED) stop(r.docs && r.docs[0] && r.docs[0].id); else if (r.action === P.Action.CANCEL || r.action === 'error') stop(null); }).build();
    bar.append(btn('Go back', function () { stop(null); })); document.body.append(bar); box.setVisible(true);
  }
  /* gives { id } once the person has picked, or { other: true } to sign in as someone else */
  function find(fid, token, tried) {
    return hold(function (done, me) {
      function open() { hide(); picker(fid, token, function (got) { if (wait !== me) return; if (got) done({ id: got }); else none(); }); }
      function intro() {
        var go = btn('Getting ready…', open, 'pri'); go.disabled = true;
        view('Point at the file', ['Amọ̀Mesh cannot look around in your Drive. So Google asks you to point at the project, one time.', list(['Tap the button. Google shows a list.', fid ? 'Tap the project in it.' : 'Find the project. Its name ends with <b>.amo</b>, or <b>.pjs</b> if it is older', 'Tap <b>Select</b>.'], 'ol'), go, btn('Google showed an error', function () { trouble('picker'); })]);
        loadPicker().then(function () { go.disabled = false; go.textContent = 'Show me the list'; }, function () { if (go.isConnected) seen('offline'); });
      }
      function none() {
        view('The project did not open', [list(['Was the list empty? You may be signed in with the wrong email. Use the one the project was sent to.', 'Ask the person to open the project, tap File, <b>Share via Google Drive</b>, and add your email.', 'Or ask for the .amo file itself, and use File, <b>Open</b>.'], 'ul'), btn('Try again', intro, 'pri'), btn('Use another account', function () { done({ other: true }); }), btn('Google showed an error', function () { trouble('picker'); })]);
      }
      me.again = intro; if (tried) none(); else intro();
    });
  }
  function share() {
    return hold(function (done) {
      var lab = el('<label><small>Their email</small><input type="email" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="name@gmail.com"></label>'), inp = lab.querySelector('input'), m = el('<p class="msg bad" role="status"></p>');
      function send(edit) { var e = inp.value.trim(); if (!/^\S+@\S+\.\S+$/.test(e)) { m.textContent = 'Type their email first.'; inp.focus(); return; } done({ email: e, edit: edit }); }
      view('Share this project', [lab, m, btn('They can change it', function () { send(true); }, 'pri'), btn('They can only look', function () { send(false); }), el('<p class="note">“Only look” gives them a copy. Your project stays the same.</p>'), btn('Make a link anyone can open', function () { done({ email: '', edit: false }); })]);
    });
  }
  function shareDone(url, s, name) {
    var b = navigator.share ? btn('Send the link', function () { navigator.share({ title: name || 'Amọ̀Mesh project', text: 'Open my Amọ̀Mesh project', url: url }).catch(function () { }); }, 'pri') : null;
    var p = el('<p></p>'); p.textContent = s.email ? 'Google is sending an email to ' + s.email + '. You can send this link too. It only works for that email.' : 'Anyone with this link can open a copy. They cannot change yours.';
    view('Shared', [p, copyBox(['Link', url]), b, btn('Done', close)]);
  }

  window.PJDrive = { ready: function () { return !!id(); }, check: check, home: home, help: function () { help(); }, setup: function () { if (PJ_GOOGLE_CLIENT) home(); else step(id() ? 4 : +get(STEP) || 0); }, trouble: trouble, seen: seen,
    signIn: function (why) { if (wait) { wait.no(new Error('cancelled')); wait = null; } return new Promise(function (ok, no) { wait = { ok: ok, no: no, why: why || '' }; home(); }); },
    invite: invite, find: find, share: share, shareDone: shareDone,
    /* an error from Drive itself: true when a help screen took over */
    explain: function (e) { var m = e.message || ''; if (/has not been used in project|is disabled|accessNotConfigured/i.test(m)) seen('api'); else if (/quota/i.test(m) && /storage|exceeded/i.test(m)) seen('full'); else if (/insufficient.*scope/i.test(m)) seen('scope'); else if (e instanceof TypeError) seen('offline'); else return false; return true; } };
  var m = /[#&]google=([^&]+)/.exec(location.hash);
  if (m) { var v = decodeURIComponent(m[1]); history.replaceState(null, '', location.pathname + location.search); if (ID.test(v) && !PJ_GOOGLE_CLIENT && v !== get(SAVED)) setTimeout(function () { shared(v); }, 600); }
})();
