/* PJ Studio: double-tap (touch) or double-click (mouse, pen) a value slider
   to put it back to its default. Backspace or Delete does the same on a
   focused slider.

   The default comes from, in order:
     1. data-def, set where the slider is built (the real default of the
        setting, or of the active preset for lighting and render settings);
     2. the value attribute written in the markup;
     3. the value the slider had when it was first touched.
   A slider marked data-noreset (the timeline frame scrubber) is left alone.

   The reset goes through the slider's own input and change handlers, so it
   is applied, saved and undone exactly like a drag of that slider. */
(function () {
  'use strict';
  if (window.PJSliderReset) return;

  const TAP_MS = 320;   // a press longer than this is not a tap
  const GAP_MS = 380;   // most time between the first release and the second press
  const SLOP = 10;      // px a tap may wander
  const NEAR = 30;      // px between the two taps

  const first = new WeakMap();
  let down = null, last = null;

  const isSlider = el => !!el && el.tagName === 'INPUT' && el.type === 'range' &&
    !el.disabled && !el.hasAttribute('data-noreset');

  const num = v => (v === undefined || v === null || v === '' || !isFinite(+v)) ? null : +v;

  function defaultOf(el) {
    const d = num(el.dataset.def);
    if (d !== null) return d;
    const a = num(el.getAttribute('value'));
    if (a !== null) return a;
    return first.has(el) ? first.get(el) : null;
  }

  function flash(el) {
    el.classList.remove('pj-reset-flash');
    void el.offsetWidth;
    el.classList.add('pj-reset-flash');
    clearTimeout(el._pjResetT);
    el._pjResetT = setTimeout(() => el.classList.remove('pj-reset-flash'), 600);
  }

  function reset(el) {
    if (!isSlider(el)) return false;
    const d = defaultOf(el);
    if (d === null) return false;
    const before = el.value;
    el.value = String(d);
    if (el.value !== before) {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    flash(el);
    return true;
  }

  document.addEventListener('pointerdown', e => {
    const el = e.target;
    if (!isSlider(el)) { down = null; return; }
    if (!first.has(el)) first.set(el, +el.value);
    down = { el, id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false };
  }, true);

  document.addEventListener('pointermove', e => {
    if (down && e.pointerId === down.id && !down.moved &&
        Math.hypot(e.clientX - down.x, e.clientY - down.y) > SLOP) down.moved = true;
  }, true);

  document.addEventListener('pointerup', e => {
    if (!down || e.pointerId !== down.id) return;
    const d = down; down = null;
    if (d.moved || e.timeStamp - d.t > TAP_MS) { last = null; return; }
    if (last && last.el === d.el && d.t - last.t < GAP_MS &&
        Math.hypot(d.x - last.x, d.y - last.y) < NEAR) {
      last = null;
      // After the browser has finished with this release, so its own slider
      // handling cannot put the tapped value back.
      setTimeout(() => reset(d.el), 0);
      return;
    }
    last = { el: d.el, t: e.timeStamp, x: d.x, y: d.y };
  }, true);

  document.addEventListener('pointercancel', e => {
    if (down && e.pointerId === down.id) down = null;
  }, true);

  window.addEventListener('keydown', e => {
    if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (!isSlider(el) || el !== document.activeElement) return;
    if (!first.has(el)) first.set(el, +el.value);
    if (reset(el)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  const st = document.createElement('style');
  st.id = 'pj-slider-reset-css';
  st.textContent =
    // Any touch-action but auto turns off double-tap zoom on the slider;
    // pan-y keeps horizontal drags on the thumb and vertical swipes scrolling the panel.
    'input[type=range]{touch-action:pan-y}' +
    'input[type=range].pj-reset-flash{animation:pjResetFlash .6s ease-out}' +
    '@keyframes pjResetFlash{0%{filter:none}25%{filter:drop-shadow(0 0 5px var(--acc,#7c8cff)) brightness(1.25)}100%{filter:none}}' +
    '@media (prefers-reduced-motion:reduce){input[type=range].pj-reset-flash{animation:none;outline:2px solid var(--acc,#7c8cff);outline-offset:2px}}';
  document.head.appendChild(st);

  window.PJSliderReset = { reset, defaultOf };
})();
