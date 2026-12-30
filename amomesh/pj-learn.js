/* Amọ̀Mesh: Learn. A home page (carry on, level, courses) and lessons as real text.
   Words come from scripts/learn/courses.js through learn/index.json, so they fit any screen and follow the theme.
   The slide pictures and PDFs are still built by scripts/learn/build.js, for Pin to Board and for saving.
   Place reached, finished courses and ticks are kept on this device (pj-learn-v1); pj-account.js also keeps them in the person's account, if they have one. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var BASE = new URL('./learn/', document.currentScript ? document.currentScript.src : location.href).href, KEY = 'pj-learn-v1';
  var MODE = { studio: ['model', 'Model'], modeling: ['model', 'Model'], sculpt: ['sculpt', 'Sculpt'], animation: ['animate', 'Animate'], film: ['render', 'Light & Render'] };
  /* every line here has a source a reader can open; keep the year with the number */
  var FACTS = [
    ['19', 'Half of the people in Africa are about 19 or younger. No other region is this young.', 'Pew Research, 2025', 'https://www.pewresearch.org/short-reads/2025/07/09/5-facts-about-how-the-worlds-population-is-expected-to-change-by-2100/'],
    ['5 million', 'People who work in film and TV across Africa. With more investment it could pass 20 million.', 'UNESCO, 2021', 'https://www.unesco.org/en/articles/new-unesco-publication-highlights-growth-potential-africas-film-industry'],
    ['Iw\u00e1j\u00fa', 'A series set in a future Lagos, made by Disney Animation with the African company Kugali.', 'Disney+, 2024', 'https://press.disneyplus.com/news/disney-plus-now-streaming-iwaju-world-premiere-in-lagos-nigeria'],
    ['YouTube', 'One of the main ways African animators train. Here, each lesson sits beside the tool it teaches.', 'UNESCO, 2021', 'https://www.unesco.org/creativity/sites/default/files/medias/fichiers/2023/01/379165eng.pdf'],
    ['42%', 'of people in Africa use the internet. Open Amọ̀Mesh once and you can keep working when the network goes.', 'ITU, 2026', 'https://www.itu.int/itu-d/reports/statistics/wp-content/uploads/sites/5/2026/11/ITUFactsAndFigures2026.pdf'],
    ['8 GB', 'The least memory Blender asks for. It is free and very good, so check your laptop before you install it.', 'Blender, 2026', 'https://www.blender.org/download/requirements/']
  ];
  var SELF = 'https://www.unesco.org/creativity/sites/default/files/medias/fichiers/2023/01/379165eng.pdf';
  var courses = null, cur = null, page = 0, win = null, S = {};
  try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
  function mine(c) { var o = S[c.id]; if (!o || typeof o !== 'object') o = S[c.id] = {}; o.at = Math.max(0, Math.min(c.pages - 1, o.at | 0)); o.far = Math.max(0, Math.min(c.pages, o.far | 0)); if (!o.tick || typeof o.tick !== 'object') o.tick = {}; return o; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* full or private: lessons still work */ } window.dispatchEvent(new Event('pj-saved')); }
  window.addEventListener('pj-progress', function () { try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; } });

  function load() { return courses ? Promise.resolve(courses) : fetch(BASE + 'index.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { courses = j; return j; }); }
  function toast(t) { var C = window.__pjCore; if (C && C.toast) C.toast(t); }
  function slideURL(c, i) { return BASE + c.id + '/' + String(i + 1).padStart(2, '0') + '.png'; }
  function short(c) { return c.title.replace(/ Crash Course$/, ''); }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function link(t, u) { return '<a href="' + u + '" target="_blank" rel="noopener">' + t + '</a>'; }

  var CSS = '#pjLearn{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1080px,96vw);height:min(760px,92dvh);min-width:300px;min-height:260px;max-width:100vw;max-height:100dvh;z-index:80;background:var(--panel);color:var(--ink);border-radius:22px;box-shadow:0 24px 90px rgba(0,0,0,.5);display:flex;flex-direction:column;overflow:hidden;resize:both;font:400 16px/1.5 Inter,system-ui,sans-serif;letter-spacing:0;outline:0}#pjLearn[hidden]{display:none}#pjLearn.full{inset:0;transform:none;width:100vw;height:100dvh;border-radius:0;resize:none}' +
    '#pjLearn *{box-sizing:border-box}#pjLearn [hidden]{display:none!important}#pjLearn h2,#pjLearn h3,#pjLearn p{margin:0}#pjLearn{--soft:color-mix(in srgb,var(--ink) 7%,transparent);--soft2:color-mix(in srgb,var(--ink) 13%,transparent)}' +
    '#pjLearn button,#pjLearn a.bt{display:inline-flex;align-items:center;justify-content:center;min-height:44px;min-width:44px;margin:0;padding:0 18px;border:0;border-radius:22px;background:var(--soft);color:inherit;font:600 14px/1.2 Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer;transition:background .12s,transform .12s ease-out}#pjLearn button:active,#pjLearn a.bt:active{transform:scale(.98)}#pjLearn .pri{background:var(--acc);color:var(--accink)}#pjLearn button:disabled{opacity:.35;cursor:default}' +
    '@media(hover:hover){#pjLearn button:not(.pri):not(:disabled):hover,#pjLearn a.bt:hover{background:var(--soft2)}}#pjLearn :focus-visible{outline:3px solid var(--acc);outline-offset:2px}' +
    '#pjLearn .lh{flex:none;display:flex;gap:8px;align-items:center;padding:12px 14px}#pjLearn .lh b{flex:1;min-width:0;padding-left:8px;font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '#pjLearn .lb{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:6px 22px 28px}#pjLearn .l-in{max-width:960px;margin:0 auto}' +
    /* home */
    '#pjLearn .l-hero{display:grid;grid-template-columns:1.55fr 1fr;gap:14px}#pjLearn .l-hero>div{border-radius:20px;padding:26px}#pjLearn .l-pal{float:right;width:clamp(64px,16%,104px);height:auto;margin:0 0 8px 14px}#pjLearn .l-say{background:var(--soft)}#pjLearn .l-say h2{font-size:clamp(28px,4.4vw,44px);line-height:1.04;letter-spacing:-.03em;font-weight:700;max-width:13ch}#pjLearn .l-say p{margin:12px 0 20px;max-width:44ch}#pjLearn .l-hero a:not(.bt),#pjLearn .l-fx a{color:inherit;text-decoration:underline;text-underline-offset:3px}' +
    '#pjLearn .l-lvl{background:color-mix(in srgb,var(--acc) 16%,var(--panel));display:flex;flex-direction:column;gap:14px}#pjLearn .l-who{display:flex;align-items:center;gap:14px}#pjLearn .l-who strong{display:block;font-size:19px;line-height:1.2}#pjLearn .l-who small,#pjLearn .l-mut{color:var(--mut);font-size:14px}' +
    '#pjLearn .l-ring{flex:none;width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--acc) calc(var(--p)*1%),var(--soft2) 0)}#pjLearn .l-ring i{display:grid;place-items:center;width:50px;height:50px;border-radius:50%;background:var(--panel);font:700 20px Inter,system-ui,sans-serif}#pjLearn .l-nx{margin-top:auto}#pjLearn .l-nx b{display:block;color:var(--ink);font-size:16px}#pjLearn .l-row{display:flex;flex-wrap:wrap;gap:8px}' +
    '#pjLearn .ht{margin:30px 0 12px!important;font-size:20px;font-weight:700;letter-spacing:-.015em}' +
    '#pjLearn .l-cs{display:grid;grid-template-columns:repeat(6,1fr);gap:14px}#pjLearn .l-cs button{grid-column:span 2;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:0;border-radius:20px;overflow:hidden;text-align:left;font-weight:400;line-height:1.4}#pjLearn .l-cs button:nth-child(-n+2){grid-column:span 3}' +
    '#pjLearn .l-cv{position:relative;display:block;aspect-ratio:16/9;background:var(--c) center/cover}#pjLearn .l-cv em{position:absolute;left:12px;top:12px;padding:5px 12px;border-radius:14px;background:var(--c);color:#10131c;font:600 13px Inter,system-ui,sans-serif}#pjLearn .l-cs button:nth-child(-n+2) .l-cv{aspect-ratio:2/1}' +
    '#pjLearn .l-ct{display:flex;flex-direction:column;flex:1;gap:4px;padding:16px 18px 18px}#pjLearn .l-ct b{font-size:18px;line-height:1.2;letter-spacing:-.01em}#pjLearn .l-ct span{font-size:14px;color:var(--mut)}#pjLearn .l-pg{display:block;height:6px;margin-top:auto;border-radius:3px;background:var(--soft2);overflow:hidden}#pjLearn .l-pg i{display:block;height:100%;border-radius:3px;background:var(--acc)}#pjLearn .l-ct .l-st{margin-top:10px;font-weight:600;color:var(--ink);font-size:13px}' +
    '#pjLearn .l-fx{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}#pjLearn .l-fx div{border-radius:20px;background:var(--soft);padding:20px}#pjLearn .l-fx strong{display:block;font-size:30px;line-height:1.1;letter-spacing:-.03em}#pjLearn .l-fx p{margin:8px 0;font-size:15px}#pjLearn .l-fx a{display:inline-flex;align-items:center;min-height:44px;font-size:14px;color:var(--mut)}' +
    /* lesson */
    '#pjLearn .l-seg{flex:none;display:flex;gap:4px;padding:0 22px 8px}#pjLearn .l-seg i{flex:1;height:5px;border-radius:3px;background:var(--soft2)}#pjLearn .l-seg i.on{background:var(--acc)}' +
    '#pjLearn .l-ls{max-width:760px;margin:0 auto;padding:14px 0 10px;outline:0}#pjLearn .l-ls h2{font-size:clamp(27px,4.4vw,42px);line-height:1.08;letter-spacing:-.028em;font-weight:700;margin-bottom:24px;text-wrap:balance}#pjLearn .l-ls .l-sub{font-size:19px;color:var(--mut);margin:-10px 0 20px}#pjLearn .l-ls .l-cv{border-radius:20px;aspect-ratio:21/9;margin-bottom:24px}' +
    '#pjLearn .l-ls ol,#pjLearn .l-ls ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}#pjLearn .l-ls li{display:flex;gap:16px;align-items:flex-start;border-radius:18px;background:var(--soft);padding:16px 18px;font-size:18px;line-height:1.45}#pjLearn .l-ls li>i{flex:none;display:grid;place-items:center;width:32px;height:32px;margin-top:-2px;border-radius:50%;background:var(--c);color:#10131c;font:700 16px Inter,system-ui,sans-serif}' +
    '#pjLearn .l-pt{display:grid;grid-template-columns:1fr 1fr;gap:12px}#pjLearn .l-pt div{border-radius:18px;background:var(--soft);padding:20px}#pjLearn .l-pt b{display:block;font-size:19px;letter-spacing:-.01em;margin-bottom:6px}#pjLearn .l-pt span{font-size:16px}#pjLearn .l-try{border-radius:22px;background:color-mix(in srgb,var(--c) 20%,var(--panel));padding:26px;font-size:21px;line-height:1.45;margin-bottom:18px!important}' +
    '#pjLearn .l-ls label{display:flex;gap:16px;align-items:center;min-height:60px;border-radius:18px;background:var(--soft);padding:14px 18px;font-size:18px;line-height:1.4;cursor:pointer}#pjLearn .l-ls input{-webkit-appearance:none;appearance:none;flex:none;width:28px!important;height:28px!important;min-width:0!important;min-height:0!important;margin:0;padding:0;border:2px solid var(--mut);border-radius:9px;background:none;cursor:pointer}#pjLearn .l-ls input:checked{border-color:var(--acc);background:var(--acc)}#pjLearn .l-ls input:checked:after{content:"";display:block;width:8px;height:14px;margin:2px auto 0;border:solid var(--accink);border-width:0 3px 3px 0;transform:rotate(45deg)}' +
    '#pjLearn .in2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 20px}#pjLearn .in2 button{justify-content:flex-start;gap:12px;min-height:52px;padding:8px 16px;border-radius:16px;text-align:left;font-size:15px}#pjLearn .in2 i{font-style:normal;color:var(--mut)}#pjLearn .l-end{margin-top:22px;border-radius:20px;background:color-mix(in srgb,var(--acc) 16%,var(--panel));padding:20px;display:flex;flex-wrap:wrap;gap:12px;align-items:center}#pjLearn .l-end b{flex:1 1 220px;font-size:17px}' +
    '#pjLearn .lf{flex:none;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}#pjLearn .lf[hidden],#pjLearn .l-seg[hidden]{display:none}#pjLearn .lf button{min-height:50px;min-width:108px;border-radius:25px;font-size:16px}#pjLearn .lf span{color:var(--mut);font-size:14px}' +
    '@media(prefers-reduced-motion:no-preference){#pjLearn .l-ls,#pjLearn .l-in{animation:pjlIn .2s cubic-bezier(.2,.7,.2,1)}@keyframes pjlIn{from{opacity:0;transform:translateY(8px)}}}@media(prefers-reduced-motion:reduce){#pjLearn *{transition:none!important}}' +
    '@media(max-width:700px),(max-height:480px){#pjLearn{inset:0;transform:none;width:100vw!important;height:100dvh!important;border-radius:0;resize:none}#pjLearn [data-full]{display:none}#pjLearn .lh{padding:8px 10px}#pjLearn .lf{padding:8px 12px calc(8px + env(safe-area-inset-bottom))}}' +
    '#pjLearn .l-ls:has(.l-two){max-width:1040px}#pjLearn .l-two{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:18px;align-items:start}#pjLearn .l-two li{font-size:16px;padding:14px 16px;gap:14px;transition:background .15s}#pjLearn .l-two li.go{cursor:pointer}#pjLearn .l-two li.on{background:color-mix(in srgb,var(--c) 24%,var(--panel))}' +
    '#pjLearn .l-clip{position:sticky;top:0;margin:0;border-radius:18px;overflow:hidden;background:#101728}#pjLearn .l-clip video{display:block;width:100%;height:auto;aspect-ratio:8/5}#pjLearn .l-clip button{position:absolute;right:10px;bottom:10px;background:rgba(10,14,28,.82);color:#fff}' +
    '@media(max-width:860px){#pjLearn .l-two{grid-template-columns:1fr}#pjLearn .l-clip{position:relative}}' +
    '@media(max-width:700px){#pjLearn .lb{padding:4px 14px 22px}#pjLearn .l-seg{padding:0 16px 8px}#pjLearn .l-hero,#pjLearn .l-fx,#pjLearn .l-pt,#pjLearn .in2{grid-template-columns:1fr}#pjLearn .l-hero>div{padding:20px}#pjLearn .l-cs{grid-template-columns:1fr}#pjLearn .l-cs button,#pjLearn .l-cs button:nth-child(-n+2){grid-column:auto}#pjLearn .l-ls .l-cv{aspect-ratio:2/1}#pjLearn .lf button{flex:1}#pjLearn .lf span{flex:none}}';

  function build() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    win = document.createElement('section'); win.id = 'pjLearn'; win.hidden = true; win.tabIndex = -1; win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Learn');
    win.innerHTML = '<div class="lh"><button type="button" data-home hidden>All lessons</button><b>Learn</b><button type="button" data-full>Full screen</button><button type="button" data-x>Close</button></div><div class="l-seg" hidden aria-hidden="true"></div><div class="lb"></div><div class="lf" hidden><button type="button" data-p>Back</button><span data-n aria-live="polite"></span><button type="button" data-nx class="pri">Next</button></div>';
    document.body.appendChild(win);
    win.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return; var d = b.dataset;
      if ('x' in d) close(); else if ('home' in d) home(); else if ('p' in d) go(page - 1); else if ('nx' in d) { if (page === cur.pages - 1) home(); else go(page + 1); }
      else if ('full' in d) { win.classList.toggle('full'); b.textContent = win.classList.contains('full') ? 'Smaller' : 'Full screen'; }
      else if (d.c) pick(d.c, d.at == null ? null : +d.at); else if ('pin' in d) pin();
      else if ('go' in d) { var m = MODE[cur.id]; close(); if (window.PJModes) PJModes.go(m[0]); toast('Learn keeps your place. Open it again when you are done.'); }
      else if ('guides' in d) { close(); window.__pjCmd.tutorial(); }
      else if ('quests' in d) { close(); if (window.PJQuest && PJQuest.open) PJQuest.open(); }
      else if (d.show) { close(); PJQuest.show(d.show); }
    });
    win.addEventListener('change', function (e) { if (e.target.dataset.t == null || !cur) return; var t = mine(cur).tick; if (e.target.checked) t[e.target.dataset.t] = 1; else delete t[e.target.dataset.t]; mine(cur).t = Date.now(); save(); });
    win.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { if (cur) home(); else close(); e.stopPropagation(); return; }
      if (cur && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { if (e.key === 'ArrowRight' || e.key === 'PageDown') { go(page + 1); e.preventDefault(); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { go(page - 1); e.preventDefault(); } }
      e.stopPropagation(); /* no tool shortcuts while reading */
    });
  }
  function view(html, inLesson) {
    var b = $('.lb', win); b.innerHTML = html; b.scrollTop = 0;
    $('[data-home]', win).hidden = $('.lf', win).hidden = $('.l-seg', win).hidden = !inLesson;
  }
  function cover(c, tag) { return '<span class="l-cv" style="--c:' + c.color + ';background-image:url(' + BASE + 'covers/' + c.id + '.webp)">' + (tag ? '<em>' + esc(c.tag) + '</em>' : '') + '</span>'; }

  /* the paid side, said plainly and only here and at the end of a lesson: the lessons themselves stay free */
  function room() {
    var o = window.PJOffers && PJOffers.now, c = o && o.state === 'open' ? o.cls : null;
    return '<div class="l-end"><b>' + (c ? esc(c.title) + ', a class with me' : 'Want me to teach you?') + '<small class="l-mut" style="display:block;font-weight:400;margin-top:4px">' + (c ? 'Paid. See the date, the price and what you will make.' : 'I am planning a paid class. Everything here stays free.') + '</small></b><a class="bt pri" href="./classes/?ref=app-learn" target="_blank" rel="noopener">' + (c ? 'See the class' : 'Join the list') + '</a></div>';
  }
  function home() {
    stopFilm();
    cur = null; win.setAttribute('aria-label', 'Learn'); $('.lh b', win).textContent = 'Learn';
    var last = courses.filter(function (c) { return mine(c).t && mine(c).far < c.pages; }).sort(function (a, b) { return mine(b).t - mine(a).t; })[0];
    var next = last || courses.filter(function (c) { return mine(c).far < c.pages; })[0] || courses[0];
    var Q = window.PJQuest && PJQuest.level ? PJQuest : null, L = Q && Q.level(), q = Q && Q.next && Q.next();
    var h = '<div class="l-in"><div class="l-hero"><div class="l-say"><img class="l-pal" src="./logo/mascot.svg" width="104" height="102" alt=""><h2>Learn 3D by making things.</h2><p>Most African animators taught themselves, because there are few places to study (' + link('UNESCO, 2021', SELF) + '). So I put the lessons and the studio in one place, free.</p><button type="button" class="pri" data-c="' + next.id + '">' + (last ? 'Carry on: ' + esc(short(last)) : mine(next).far >= next.pages ? 'Read it again' : 'Start the first lesson') + '</button></div>';
    if (L) h += '<div class="l-lvl"><div class="l-who"><span class="l-ring" style="--p:' + Math.round(L.pct * 100) + '"><i>' + L.level + '</i></span><div><strong>' + esc((window.PJSplash && PJSplash.who() ? PJSplash.who() + ', ' : '') + L.rank) + '</strong><small>Level ' + L.level + ', ' + (L.span - L.into) + ' XP to the next</small></div></div>' + (q ? '<div class="l-nx"><small class="l-mut">Next quest</small><b>' + esc(q.n) + '</b><span class="l-mut">' + esc(q.h) + '</span></div>' : '') + '<div class="l-row">' + (q && q.go ? '<button type="button" class="pri" data-show="' + q.id + '">Show me</button>' : '') + '<button type="button" data-quests>All quests</button></div></div>';
    h += '</div><h3 class="ht">Lessons</h3><div class="l-cs">' + courses.map(function (c) {
      var m = mine(c), done = m.far >= c.pages;
      return '<button type="button" data-c="' + c.id + '">' + cover(c, true) + '<span class="l-ct"><b>' + esc(short(c)) + '</b><span>' + esc(c.blurb) + '</span><span class="l-st">' + (done ? 'Finished' : m.far ? m.far + ' of ' + c.pages + ' pages read' : c.minutes + ' minutes, ' + c.pages + ' pages') + '</span><span class="l-pg"><i style="width:' + Math.round(m.far / c.pages * 100) + '%"></i></span></span></button>';
    }).join('') + '</div>' + room() + '<h3 class="ht">Why now, why Africa</h3><div class="l-fx">' + FACTS.map(function (f) { return '<div><strong>' + f[0] + '</strong><p>' + f[1] + '</p>' + link(f[2], f[3]) + '</div>'; }).join('') + '</div><h3 class="ht">More help</h3><div class="l-row"><button type="button" data-guides>Step by step guides</button><a class="bt" href="./docs/guide/" target="_blank" rel="noopener">Picture guide to every mode</a><a class="bt" href="./story/#why" target="_blank" rel="noopener">Why I built Amọ̀Mesh</a></div></div>';
    view(h, false);
  }

  /* A short recording of the real app on each "how to" page. It is fetched only when its page is open, and whole: that way the
     offline copy keeps it, and phones that ask for pieces of a video still play it. It does not start by itself when the person
     asked for less motion or less data: then it shows a still, and Play says how much it weighs. */
  var film = null;
  function quiet() { var n = navigator.connection || {}; return n.saveData || /(^|-)2g|3g/.test(n.effectiveType || '') || matchMedia('(prefers-reduced-motion:reduce)').matches; }
  function clipBox(c, s, i) {
    var f = BASE + 'clips/' + c.id + '-' + (i + 1);
    return '<figure class="l-clip" data-f="' + f + '"><video muted loop playsinline preload="none" width="720" height="450" poster="' + f + '.webp" aria-label="Short recording of the app, no sound: ' + esc(s.h) + '"></video><button type="button" data-play>Play</button></figure>';
  }
  function stopFilm() { if (!film) return; var f = film; film = null; f.dead = true; f.v.pause(); if (f.url) { f.v.removeAttribute('src'); f.v.load(); URL.revokeObjectURL(f.url); } }
  function startFilm(s) {
    stopFilm(); var box = $('.l-clip', win); if (!box || !s.clip) return;
    var v = $('video', box), b = $('button', box), li = [].slice.call(win.querySelectorAll('.l-two li')), f = film = { v: v, want: false }, mb = Math.max(.1, s.clip.kb / 1024).toFixed(1);
    v.muted = true;
    function word(t) { b.textContent = t; }
    function ready() { word(f.url ? 'Play' : 'Play, ' + mb + ' MB'); }
    function run() { var p = v.play(); if (p) p.catch(function () { if (!f.dead) ready(); }); }
    f.play = function () {
      f.want = true; if (f.url) return run(); if (f.busy) return; f.busy = true; word('Loading');
      fetch(box.dataset.f + '.mp4').then(function (r) { if (!r.ok) throw Error(r.status); return r.blob(); }).then(function (d) {
        f.busy = false; if (f.dead) return; f.url = URL.createObjectURL(new Blob([d], { type: 'video/mp4' })); v.src = f.url; if (f.want) run(); else ready();
      }).catch(function () { f.busy = false; if (!f.dead) word('No clip offline. Try again'); });
    };
    f.pause = function () { f.want = false; v.pause(); ready(); };
    b.onclick = function () { if (f.want && !v.paused) f.pause(); else f.play(); };
    v.onplaying = function () { if (!v.paused) word('Pause'); }; v.onpause = function () { if (!f.dead) ready(); };
    /* the step being shown lights up; tapping a step jumps the clip there */
    var last = -1; v.ontimeupdate = function () { var n = -1; s.clip.at.forEach(function (t, j) { if (t != null && v.currentTime >= t - .05) n = j; }); if (n === last) return; last = n; li.forEach(function (e, j) { e.classList.toggle('on', j === n); }); };
    li.forEach(function (e, j) { var t = s.clip.at[j]; if (t == null) return; e.classList.add('go'); e.onclick = function () { if (String(getSelection())) return; var go = function () { v.currentTime = t; f.play(); }; if (f.url) go(); else { v.addEventListener('loadedmetadata', go, { once: true }); f.play(); } }; });
    if (quiet()) ready(); else f.play();
  }
  document.addEventListener('visibilitychange', function () { if (!film || !film.url) return; if (document.hidden) film.v.pause(); else if (film.want) film.play(); });

  function slide(c, s, i) {
    var h = '<h2>' + esc(s.h) + '</h2>';
    if (s.k === 'title') return cover(c) + h.replace(/ Crash Course/, '') + '<p class="l-sub">' + esc(s.s) + '</p><div class="in2">' + c.slides.slice(1).map(function (x, j) { return '<button type="button" data-c="' + c.id + '" data-at="' + (j + 1) + '"><i>' + (j + 1) + '</i>' + esc(x.h) + '</button>'; }).join('') + '</div><div class="l-row"><a class="bt" href="' + BASE + c.pdf + '" download="' + c.pdf + '">Save as PDF</a><button type="button" data-pin>Pin to Board</button></div>';
    if (s.k === 'steps') return h + (s.clip ? '<div class="l-two">' + clipBox(c, s, i) : '') + '<ol>' + s.items.map(function (t, j) { return '<li data-s="' + j + '"><i aria-hidden="true">' + (j + 1) + '</i><span>' + esc(t) + '</span></li>'; }).join('') + '</ol>' + (s.clip ? '</div>' : '');
    if (s.k === 'points') return h + '<div class="l-pt">' + s.items.map(function (p) { return '<div><b>' + esc(p[0]) + '</b><span>' + esc(p[1]) + '</span></div>'; }).join('') + '</div>';
    if (s.k === 'try') return h + '<p class="l-try">' + esc(s.text) + '</p><button type="button" class="pri" data-go>Try it in ' + esc(MODE[c.id][1]) + ' mode</button>';
    var t = mine(c).tick, n = courses[courses.indexOf(c) + 1];
    return h + '<ul>' + s.items.map(function (x, j) { var k = i + '-' + j; return '<li style="padding:0;background:none"><label style="flex:1"><input type="checkbox" data-t="' + k + '"' + (t[k] ? ' checked' : '') + '><span>' + esc(x) + '</span></label></li>'; }).join('') + '</ul>' + (n ? '<div class="l-end"><b>Next lesson: ' + esc(short(n)) + '</b><button type="button" class="pri" data-c="' + n.id + '">Start it</button></div>' : '') + room();
  }
  function go(i) {
    if (!cur) return; page = Math.max(0, Math.min(cur.pages - 1, i));
    var m = mine(cur), last = page === cur.pages - 1; m.at = page; m.far = Math.max(m.far, page + 1); m.t = Date.now(); save();
    view('<article class="l-ls" tabindex="-1" style="--c:' + cur.color + '">' + slide(cur, cur.slides[page], page) + '</article>', true);
    startFilm(cur.slides[page]);
    var g = ''; for (var k = 0; k < cur.pages; k++) g += '<i' + (k <= page ? ' class="on"' : '') + '></i>'; $('.l-seg', win).innerHTML = g;
    $('[data-n]', win).textContent = (page + 1) + ' of ' + cur.pages; $('[data-p]', win).disabled = page === 0; $('[data-nx]', win).textContent = last ? 'Finish' : 'Next';
    $('.l-ls', win).focus({ preventScroll: true });
    try { window.dispatchEvent(new CustomEvent('pjlearn', { detail: { course: cur.id, page: page, last: last } })); } catch (e) { /* the game must never break the lesson */ }
  }
  function pick(id, at) {
    cur = courses.filter(function (x) { return x.id === id; })[0]; if (!cur) return home();
    var m = mine(cur); $('.lh b', win).textContent = short(cur); win.setAttribute('aria-label', 'Lesson: ' + short(cur));
    go(at != null ? at : m.far >= cur.pages ? 0 : m.at);
  }
  function pin() {
    var B = window.__pjBoardBridge; if (!cur) return toast('Pick a course first'); if (!B) return toast('The Board is not available');
    var c = cur, n = 0; toast('Pinning ' + c.pages + ' slides to the Board…');
    var chain = Promise.resolve();
    for (var i = 0; i < c.pages; i++) (function (i) {
      chain = chain.then(function () { return fetch(slideURL(c, i)).then(function (r) { return r.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (bm) {
        var cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; cv.getContext('2d').drawImage(bm, 0, 0);
        return B.put({ id: 'course-' + c.id + '-' + (i + 1), title: c.title + ' · ' + (i + 1), cat: 'Other', note: c.title + ', slide ' + (i + 1) + ' of ' + c.pages, src: '', t: Date.now() + i, img: cv.toDataURL('image/jpeg', .9), w: cv.width, h: cv.height });
      }).then(function () { n++; }); });
    })(i);
    chain.then(function () { toast(c.pages + ' slides pinned to the Board'); close(); return B.show(); }).catch(function (e) { toast('Could not pin: ' + (e && e.message || 'error')); });
  }
  if (/[?&]learn=1/.test(location.search)) addEventListener('load', function () { setTimeout(function () { open(); }, 700); }); /* the Learn shortcut on the app icon */
  function open(id) {
    if (window.PJOffers) PJOffers.read();
    if (!win) build();
    return load().then(function () { win.hidden = false; if (id) pick(id); else home(); win.focus({ preventScroll: true }); })
      .catch(function (e) { console.warn('learn', e); toast('Lessons could not load. Check your connection and try again.'); });
  }
  function close() { stopFilm(); if (win) win.hidden = true; }

  window.PJLearn = { open: open, close: close };
  if (window.__pjCmd) window.__pjCmd.learn = function () { open(); };
})();
