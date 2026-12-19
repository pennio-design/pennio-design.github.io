/* PJ Studio: slider shortcuts.
   - Double-tap (touch) or double-click (mouse, pen) a value slider:
       signed slider (range crosses zero: offsets, rotations)  -> zero;
       any other slider (size, strength, opacity, focal length) -> its default,
       because zero is a poor value there; with no default known, its lowest value.
   - Backspace or Delete on a focused slider: its default (see below).
   - Mouse wheel over a slider: nudge it one step per notch. Shift is 10x
     coarser, Alt is 10x finer.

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

  function reset(el, toZero) {
    if (!isSlider(el)) return false;
    let d = defaultOf(el);
    if (toZero) {
      const mn = el.min === '' ? 0 : +el.min, mx = el.max === '' ? 100 : +el.max;
      if (mn < 0 && mx > 0) d = 0;            // signed: zero is the neutral value
      else if (d === null) d = mn;
    }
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
      setTimeout(() => reset(d.el, true), 0);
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

  /* Wheel: one step per notch (touchpads accumulate until they pass a notch). */
  let acc = 0, accEl = null;
  document.addEventListener('wheel', e => {
    const el = e.target;
    if (!isSlider(el) || e.ctrlKey) return;
    const mn = +el.min || 0, mx = el.max === '' ? 100 : +el.max, rng = mx - mn;
    let stp = el.step === 'any' ? 0 : (+el.step || 1);
    stp = Math.max(stp, rng / 200);
    const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    if (accEl !== el) { acc = 0; accEl = el; }
    acc += dy;
    e.preventDefault();
    if (Math.abs(acc) < 100) return;
    const n = Math.trunc(acc / 100); acc -= n * 100;
    const k = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    if (!first.has(el)) first.set(el, +el.value);
    const before = +el.value;
    let v = before - n * stp * k;                 // wheel up raises the value
    v = Math.min(mx, Math.max(mn, v));
    const dec = (String(stp * k).split('.')[1] || '').length;
    el.value = String(+v.toFixed(Math.min(6, dec + 1)));
    if (+el.value !== before) {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      clearTimeout(el._pjWheelT);
      el._pjWheelT = setTimeout(() => el.dispatchEvent(new Event('change', { bubbles: true })), 180);
    }
  }, { capture: true, passive: false });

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
