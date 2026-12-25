/* PJ Studio: keep an accidental Back from taking the page away mid-sculpt.
   The page never navigates by itself (nothing in it calls history.back or sets
   location), so a jump to the previous page is the browser's Back: the Android
   edge swipe, a Back-button tap, or Chrome's overscroll-to-go-back. The edge
   swipe cannot be switched off from a web page, so the first Back is absorbed
   with a message and a second one within three seconds leaves as usual.
   Chrome ignores history entries made before the first tap, so the guard entry
   is added on the first pointer press. Work is also saved when the page hides. */
(() => {
  'use strict';
  const st = document.createElement('style');
  st.textContent = 'html,body{overscroll-behavior:none}';
  document.head.append(st);
  const WINDOW_MS = 3000;
  let armed = false, last = 0, leaving = false;
  const push = () => { try { history.pushState({ pjGuard: 1 }, '', location.href); } catch (e) { /* sandboxed frame */ } };
  const say = m => { try { window.__pjCore ? window.__pjCore.toast(m) : null; } catch (e) { /* no toast yet */ } };
  addEventListener('pointerdown', () => { if (!armed) { armed = true; push(); } }, true);
  addEventListener('keydown', () => { if (!armed) { armed = true; push(); } }, true);
  addEventListener('popstate', () => {
    if (!armed || leaving) return;
    const now = Date.now();
    if (now - last < WINDOW_MS) { leaving = true; history.back(); return; }
    last = now;
    push();
    say('Back ignored so you do not lose your work. Go back again within 3 seconds to leave.');
  });
  window.PJGuard = Object.freeze({ get armed() { return armed; } });
})();
