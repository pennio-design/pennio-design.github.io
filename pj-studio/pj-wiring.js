/* PJ Studio wiring pass (December 2026).

   Controls that existed but did nothing on the current layout:
   1. Workspace panels (UV Editing, Texture, Surface, Camera, Render, Keyframes, Collections)
      were built inside #stage, which the rail layout hides, so they opened invisibly.
      The panel now floats over the viewport whenever its old home is not on screen.
   2. Lights only reach the Material and Rendered displays. MatCap, Solid, Random and
      Wire ignore them by design, so touching a light there looked broken. Any change in
      the Lighting panel now switches the display to Material once and says so.
   3. Ambient occlusion gets a real control: a popover (on / off, strength, radius) from
      the AO buttons, one of them in the top viewport row where it is always reachable.
   Everything goes through the editor's own controls (the Display select, PJAO), so the
   rest of the app stays in step. */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C) { console.warn('pj-wiring: editor bridge missing'); return; }
  const $ = q => document.querySelector(q);
  const LIT = ['Material', 'Rendered'];

  /* ---------- 2. lit display ---------- */
  function displayMode() { const s = $('#displayMode'); return s ? s.value : 'Material'; }
  function ensureLit(why) {
    const s = $('#displayMode');
    if (!s || LIT.includes(s.value)) return false;
    const from = s.value;
    s.value = 'Material'; s.dispatchEvent(new Event('change', { bubbles: true }));
    C.toast((why || 'Lights') + ' show in Material and Rendered display. Switched from ' + from + ' to Material.');
    return true;
  }
  function watchLightPanel() {
    const lp = $('#lightPanel'); if (!lp || lp.__pjWired) return; lp.__pjWired = true;
    const touch = e => {
      const t = e.target;
      if (!t || !t.closest) return;
      /* the panel's own window chrome (Float, minimise, close) is not a light change */
      if (t.closest('.win-head,.panel-head,[data-win],.pj-win-btn') || /^(Float|Dock|×|–|−|□)$/.test((t.textContent || '').trim())) return;
      if (t.closest('input,select,button')) ensureLit('Lights');
    };
    lp.addEventListener('input', touch, true);
    lp.addEventListener('change', touch, true);
    lp.addEventListener('click', touch, true);
  }

  /* ---------- 1. floating workspace panel ---------- */
  function hostVisible(el) { const p = el.parentElement; return !!p && p !== document.body && p.offsetParent !== null && p.getClientRects().length > 0; }
  function placeDeck(deck) {
    if (deck.hidden) return;
    if (deck.classList.contains('pj-float-deck')) return;
    if (hostVisible(deck)) return;
    deck.classList.add('pj-float-deck'); document.body.appendChild(deck);
  }
  function watchDecks() {
    ['productionDeck', 'projectAssetLibrary'].forEach(id => {
      const d = document.getElementById(id); if (!d || d.__pjWired) return; d.__pjWired = true;
      /* only when a workspace opens it: at load the panel is unhidden but empty inside a hidden host */
      new MutationObserver(() => placeDeck(d)).observe(d, { attributes: true, attributeFilter: ['hidden'] });
    });
  }

  /* ---------- 3. AO popover ---------- */
  const AO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><circle cx="11" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 18c2.6 2 9.4 2 12 0" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/></svg>';
  let pop = null, popFor = null;
  function buildPop() {
    pop = document.createElement('section'); pop.id = 'pjAOPop'; pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Ambient occlusion');
    pop.innerHTML = '<div class="ao-head"><strong>Ambient occlusion</strong><button type="button" class="ao-x" aria-label="Close">×</button></div>' +
      '<button type="button" class="ao-on" role="switch"></button>' +
      '<label class="ao-row"><span>Strength</span><input type="range" min="0" max="1.5" step=".05" data-k="strength" data-def="1"><output></output></label>' +
      '<label class="ao-row"><span>Radius</span><input type="range" min=".02" max=".2" step=".005" data-k="radius" data-def=".065"><output></output></label>' +
      '<p class="ao-note">Soft shading where surfaces meet. Off in Wire display. Remembered on this device.</p>';
    document.body.appendChild(pop);
    pop.querySelector('.ao-x').onclick = closePop;
    pop.querySelector('.ao-on').onclick = () => { window.PJAO.toggle(); syncPop(); };
    pop.querySelectorAll('input[type=range]').forEach(i => i.addEventListener('input', () => {
      if (i.dataset.k === 'strength') window.PJAO.setStrength(+i.value);
      else { window.PJAO.tune({ radius: +i.value }); try { localStorage.setItem('pj-ao-radius', i.value); } catch (e) { /* private mode */ } }
      if (!window.PJAO.on && +i.value > 0) window.PJAO.set(true, true);
      syncPop(); C.drawScene && C.drawScene();
    }));
    document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !(popFor && popFor.contains(e.target))) closePop(); }, true);
    addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) closePop(); });
  }
  function syncPop() {
    if (!pop || !window.PJAO) return;
    const s = window.PJAO.settings(), on = window.PJAO.on;
    const b = pop.querySelector('.ao-on'); b.setAttribute('aria-checked', String(on)); b.textContent = on ? 'On' : 'Off'; b.classList.toggle('pri', on);
    const st = pop.querySelector('[data-k=strength]'), ra = pop.querySelector('[data-k=radius]');
    st.value = s.strength; st.nextElementSibling.textContent = Math.round(s.strength * 100) + '%';
    ra.value = s.radius; ra.nextElementSibling.textContent = Math.round(s.radius / .065 * 100) + '%';
    /* set only on change: the mirror observer below would otherwise loop */
    document.querySelectorAll('#pjAOToggle,#pjAOTop').forEach(x => { if (x.getAttribute('aria-pressed') !== String(on)) x.setAttribute('aria-pressed', String(on)); });
  }
  function openPop(btn) {
    if (!pop) buildPop();
    if (!pop.hidden && popFor === btn) { closePop(); return; }
    popFor = btn; pop.hidden = false; syncPop();
    const r = btn.getBoundingClientRect(), w = Math.min(300, innerWidth - 16);
    pop.style.width = w + 'px';
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    const h = pop.offsetHeight, below = r.bottom + 6;
    pop.style.top = (below + h < innerHeight - 8 ? below : Math.max(8, r.top - h - 6)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
  }
  function closePop() { if (!pop) return; pop.hidden = true; if (popFor) popFor.setAttribute('aria-expanded', 'false'); popFor = null; }
  function wireAO() {
    if (!window.PJAO) return;
    const r = parseFloat(localStorage.getItem('pj-ao-radius') || '');
    if (Number.isFinite(r) && r >= .02 && r <= .2) window.PJAO.tune({ radius: r });
    /* a second AO button in the top viewport row (Home, Fit, Pan, ... Wire), which fits on screen at every width */
    const nav = $('#nav');
    if (nav && !$('#pjAOTop')) {
      const b = document.createElement('button'); b.type = 'button'; b.id = 'pjAOTop'; { const w = [...nav.children].find(x => (x.textContent || '').trim() === 'Wire'); if (w && w.className) b.className = w.className; } b.title = 'Ambient occlusion settings';
      b.setAttribute('aria-label', 'Ambient occlusion'); b.setAttribute('aria-haspopup', 'dialog'); b.innerHTML = AO_ICON + '<span>AO</span>';
      b.onclick = e => { e.stopPropagation(); openPop(b); };
      const wire = [...nav.children].find(x => (x.textContent || '').trim() === 'Wire');
      if (wire) wire.after(b); else nav.appendChild(b);
    }
    const vb = $('#pjAOToggle');
    if (vb && !vb.__pjWired) {
      vb.__pjWired = true; vb.setAttribute('aria-haspopup', 'dialog');
      vb.onclick = e => { e.stopPropagation(); openPop(vb); };
    }
    const src = $('#pjAOToggle'), top = $('#pjAOTop');
    if (src && top && !src.__pjMirror) { src.__pjMirror = true; new MutationObserver(() => { const v = src.getAttribute('aria-pressed') || 'false'; if (top.getAttribute('aria-pressed') !== v) top.setAttribute('aria-pressed', v); if (pop && !pop.hidden) syncPop(); }).observe(src, { attributes: true, attributeFilter: ['aria-pressed'] }); }
    syncPop();
  }

  /* ---------- styles ---------- */
  function css() {
    if ($('#pj-wiring-css')) return;
    const st = document.createElement('style'); st.id = 'pj-wiring-css';
    st.textContent = `
#productionDeck.pj-float-deck,#projectAssetLibrary.pj-float-deck{position:fixed!important;z-index:45;right:8px;top:calc(var(--pj-top-h,52px) + 8px);width:min(380px,calc(100vw - 16px));max-height:min(62dvh,560px)!important;overflow:auto;box-shadow:0 14px 36px rgba(0,0,0,.38)}
@media (max-width:600px){#productionDeck.pj-float-deck,#projectAssetLibrary.pj-float-deck{left:8px;right:8px;width:auto;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 128px);max-height:48dvh!important}}
@media (pointer:coarse){#productionDeck .pill,#productionDeckHead button{min-height:44px}}
#pjAOTop{display:inline-flex;align-items:center;gap:5px}
#pjAOTop[aria-pressed=true],#pjAOToggle[aria-pressed=true]{color:var(--acc)}
#pjAOPop{position:fixed;z-index:70;display:flex;flex-direction:column;gap:10px;padding:12px;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:14px;box-shadow:0 14px 36px rgba(0,0,0,.4)}
#pjAOPop[hidden]{display:none}
#pjAOPop .ao-head{display:flex;align-items:center;gap:8px}#pjAOPop .ao-head strong{flex:1;font-size:13px}
#pjAOPop .ao-x{width:36px;height:36px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink)}
#pjAOPop .ao-on{min-height:44px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font-weight:700}
#pjAOPop .ao-on.pri{background:var(--acc);color:var(--accink);border-color:transparent}
#pjAOPop .ao-row{display:grid;grid-template-columns:70px 1fr 44px;align-items:center;gap:8px;font-size:12px;min-height:36px}
#pjAOPop .ao-row input{width:100%;min-width:0}#pjAOPop output{text-align:right;color:var(--mut)}
#pjAOPop .ao-note{margin:0;font-size:11px;color:var(--mut)}
/* the tool rail packs at the top instead of stretching its buttons over a tall screen */
html body:not(.classic) #shell>#dock{justify-content:flex-start!important}
html body:not(.classic) #shell>#dock>button{flex:0 0 auto!important;height:auto!important}
`;
    document.head.appendChild(st);
  }

  function install() { css(); watchDecks(); watchLightPanel(); wireAO(); }
  const start = () => { install(); setTimeout(install, 400); setTimeout(install, 1500); };
  if (document.readyState === 'complete') setTimeout(start, 250); else addEventListener('load', () => setTimeout(start, 250));
  /* the light panel is rebuilt by its own code; re-attach when it appears */
  new MutationObserver(() => { const lp = $('#lightPanel'); if (lp && !lp.__pjWired) watchLightPanel(); }).observe(document.body, { childList: true });

  window.PJWiring = Object.freeze({ ensureLit, displayMode, openAO: () => openPop($('#pjAOTop') || $('#pjAOToggle')), closeAO: closePop });
})();
