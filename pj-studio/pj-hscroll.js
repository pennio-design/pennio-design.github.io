/* PJ Studio: horizontal scrolling for every bar and panel that scrolls sideways.

   Mouse wheel: over a row that scrolls only sideways (top bar, workspace tabs,
   view bar, tool rows, option strips), the up/down wheel scrolls it left/right.
   A row that can also scroll up and down keeps its normal wheel.
   Drag: press and drag such a row with the mouse or pen to scroll it. A press
   that moves less than 6 px is still a click; after a real drag the click that
   would follow is swallowed, so dragging across a button never presses it.
   Touch already scrolls natively and is left alone.

   Applies to any element whose overflow-x is auto or scroll and whose content
   is wider than it, found by walking up from the pointer, so rows added later
   (Retopology, Sculpt options, scene tabs) are covered without registering. */
(() => {
  'use strict';
  /* editors with their own drag (dope sheet keys, graph, node bench) keep it */
  const SKIP = '#dope,#graph,#bench,input,textarea,select,canvas,[contenteditable=""],[contenteditable=true],.no-hscroll';
  function scroller(t) {
    for (let e = t && t.nodeType === 1 ? t : t && t.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (e.scrollWidth <= e.clientWidth + 1) continue;
      const ox = getComputedStyle(e).overflowX;
      if (ox === 'auto' || ox === 'scroll') return e;
    }
    return null;
  }
  const canScrollY = e => { if (e.scrollHeight <= e.clientHeight + 1) return false; const oy = getComputedStyle(e).overflowY; return oy === 'auto' || oy === 'scroll'; };

  addEventListener('wheel', ev => {
    if (ev.ctrlKey || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;   // pinch-zoom and real sideways wheels pass through
    if (ev.target.closest && ev.target.closest(SKIP)) return;
    const el = scroller(ev.target);
    if (!el || canScrollY(el)) return;
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? el.clientWidth : 1;
    const before = el.scrollLeft;
    el.scrollLeft += ev.deltaY * unit;
    if (el.scrollLeft !== before) ev.preventDefault();
  }, { passive: false, capture: true });

  let drag = null, swallow = false;
  addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'touch' || ev.button !== 0) return;
    if (ev.target.closest && ev.target.closest(SKIP)) return;
    const el = scroller(ev.target);
    if (!el) return;
    drag = { el, id: ev.pointerId, x: ev.clientX, left: el.scrollLeft, moved: false };
  }, true);
  addEventListener('pointermove', ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) { drag.moved = true; drag.el.classList.add('pj-hdrag'); try { drag.el.setPointerCapture(ev.pointerId); } catch (e) { /* not capturable */ } }
    drag.el.scrollLeft = drag.left - dx;
    ev.preventDefault();
  }, true);
  const end = ev => {
    if (!drag || (ev && ev.pointerId !== drag.id)) return;
    if (drag.moved) { swallow = true; setTimeout(() => { swallow = false; }, 0); drag.el.classList.remove('pj-hdrag'); try { drag.el.releasePointerCapture(drag.id); } catch (e) { /* already released */ } }
    drag = null;
  };
  addEventListener('pointerup', end, true);
  addEventListener('pointercancel', end, true);
  addEventListener('click', ev => { if (swallow) { swallow = false; ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);

  const st = document.createElement('style');
  st.textContent = '.pj-hdrag{cursor:grabbing!important;user-select:none;-webkit-user-select:none}.pj-hdrag *{cursor:grabbing!important}';
  document.head.appendChild(st);
  window.PJHScroll = { scroller };
})();
