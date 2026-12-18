/* PJ Studio icons: a picture for every control that was only a word.

   Each matching button gets an inline SVG before its label. The label stays
   (wrapped in span.pj-lbl, so textContent is unchanged and code that finds
   buttons by their text keeps working); where a row is tight on phones the
   label is hidden and becomes the button's accessible name. Scripts that
   rewrite a button's text (Play / Stop, the lens readout) wipe the icon; a
   MutationObserver puts it back.

   Menus, workspace tabs, scene tabs and the mode button stay text; Play and
   Set key already draw their own icons in CSS. */
(() => {
  'use strict';
  const P = {
    /* view */
    views: '<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1"/>',
    home: '<path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><rect x="8.5" y="8.5" width="7" height="7" rx="1"/>',
    pan: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    front: '<path d="M8 4h12v12"/><path d="M4 8l4-4M16 20l4-4M20 4l-4 4"/><rect x="4" y="8" width="12" height="12" fill="currentColor" fill-opacity=".35"/>',
    right: '<rect x="4" y="8" width="12" height="12"/><path d="M4 8l4-4h12l-4 4"/><path d="M16 8l4-4v12l-4 4z" fill="currentColor" fill-opacity=".35"/>',
    top: '<rect x="4" y="8" width="12" height="12"/><path d="M4 8l4-4h12l-4 4z" fill="currentColor" fill-opacity=".35"/><path d="M16 8l4-4v12l-4 4"/>',
    left: '<rect x="8" y="8" width="12" height="12"/><path d="M20 8l-4-4H4l4 4"/><path d="M8 8L4 4v12l4 4z" fill="currentColor" fill-opacity=".35"/>',
    back: '<rect x="4" y="8" width="12" height="12"/><path d="M4 8l4-4h12v12l-4 4M16 8l4-4"/><rect x="8" y="4" width="12" height="12" fill="currentColor" fill-opacity=".35" stroke-dasharray="2 2"/>',
    ortho: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    persp: '<path d="M3 6l18-3v18L3 18z"/><path d="M3 12h18M9 5v14M15 4v16"/>',
    snap: '<path d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z"/><path d="M6 7h4M14 7h4"/>',
    global: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>',
    local: '<path d="M5 19V5M5 19h14"/><path d="M5 19l9-9"/><circle cx="5" cy="19" r="1.6" fill="currentColor"/>',
    wire: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9M4 16.5l8-4.5 8 4.5M12 3v9" stroke-dasharray="2 1.6"/>',
    orbit: '<circle cx="12" cy="12" r="2.5"/><path d="M19.5 9A8 8 0 0 0 5 7.5M4.5 15A8 8 0 0 0 19 16.5"/><path d="M5 3.5v4h4M19 20.5v-4h-4"/>',
    single: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/>',
    splith: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M12 5v14"/>',
    splitv: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 12h17"/>',
    quad: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M12 5v14M3.5 12h17"/>',
    lens: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 3.5L15 8M20.5 12l-4.5 1M12 20.5L9 16M3.5 12l4.5-1"/>',
    /* window, outliner, inspector, timeline */
    float: '<rect x="3.5" y="7.5" width="12" height="12" rx="1.5"/><path d="M12 3.5h8.5V12M20.5 3.5L12 12"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" opacity=".45"/><path d="M4 20L20 4"/>',
    wireframe: '<rect x="4" y="4" width="16" height="16"/><path d="M4 12h16M12 4v16M4 4l16 16" stroke-dasharray="2 1.6"/>',
    duplicate: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    play: '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    key: '<path d="M12 3l7 9-7 9-7-9z" fill="currentColor" fill-opacity=".35"/>',
    dope: '<path d="M3 6h18M3 12h18M3 18h18" opacity=".45"/><path d="M7 4l2 2-2 2-2-2zM15 4l2 2-2 2-2-2zM11 10l2 2-2 2-2-2zM17 16l2 2-2 2-2-2zM7 16l2 2-2 2-2-2z" fill="currentColor"/>',
    board: '<rect x="3" y="5" width="8" height="6" rx="1"/><rect x="13" y="5" width="8" height="6" rx="1"/><rect x="3" y="13" width="8" height="6" rx="1"/><rect x="13" y="13" width="8" height="6" rx="1"/>',
    /* edit mode */
    vert: '<path d="M5 18L12 5l7 13z" opacity=".45"/><circle cx="12" cy="5" r="2.6" fill="currentColor"/><circle cx="5" cy="18" r="1.6"/><circle cx="19" cy="18" r="1.6"/>',
    edge: '<path d="M5 18L12 5l7 13z" opacity=".45"/><path d="M5 18L12 5" stroke-width="3"/>',
    face: '<path d="M5 18L12 5l7 13z" fill="currentColor" fill-opacity=".45"/>',
    tap: '<path d="M10 11V5a1.5 1.5 0 0 1 3 0v5l4.5.8a2 2 0 0 1 1.6 2.3L18 20h-7l-4-5a1.5 1.5 0 0 1 2.2-2z"/>',
    box: '<rect x="4" y="4" width="16" height="16" stroke-dasharray="3 2"/><path d="M14 14l6 6"/>',
    lasso: '<path d="M6 14c-3-3 0-9 7-9s8 5 5 8-9 3-11 1"/><path d="M7 14c0 2 1 3 0 6"/>',
    brush: '<path d="M14 4l6 6-8 8H6v-6z"/><path d="M11 7l6 6"/>',
    new: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12h8"/>',
    add: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/>',
    sub: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12h8" stroke-width="2.4"/>',
    grow: '<rect x="9" y="9" width="6" height="6" fill="currentColor" fill-opacity=".45"/><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    shrink: '<rect x="4" y="4" width="16" height="16" stroke-dasharray="2 2"/><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
    linked: '<path d="M10 14l4-4"/><path d="M8.5 11.5l-2 2a3 3 0 0 0 4 4l2-2M15.5 12.5l2-2a3 3 0 0 0-4-4l-2 2"/>',
    loop: '<ellipse cx="12" cy="12" rx="8.5" ry="4.5"/><path d="M12 3v18" opacity=".45"/>',
    all: '<rect x="4" y="4" width="16" height="16" fill="currentColor" fill-opacity=".45"/>',
    none: '<rect x="4" y="4" width="16" height="16" stroke-dasharray="3 2"/>',
    invert: '<rect x="4" y="4" width="16" height="16"/><path d="M4 4l16 16v-16z" fill="currentColor" fill-opacity=".45"/>',
    extrude: '<path d="M4 20h16" /><rect x="7" y="11" width="10" height="9" fill="currentColor" fill-opacity=".3"/><path d="M12 9V3M9 6l3-3 3 3"/>',
    inset: '<rect x="4" y="4" width="16" height="16"/><rect x="8.5" y="8.5" width="7" height="7" fill="currentColor" fill-opacity=".45"/><path d="M4 4l4.5 4.5M20 4l-4.5 4.5M4 20l4.5-4.5M20 20l-4.5-4.5"/>',
    poke: '<rect x="4" y="4" width="16" height="16"/><path d="M4 4l16 16M20 4L4 20"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>',
    loopcut: '<rect x="4" y="4" width="16" height="16"/><path d="M12 2v20" stroke-dasharray="2.4 2"/>',
    bevel: '<path d="M4 20V10l6-6h10" /><path d="M4 10l6-6" stroke-width="3" opacity=".6"/>',
    merge: '<path d="M5 5l7 7 7-7M12 12v8"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>',
    weld: '<circle cx="7" cy="12" r="2.5"/><circle cx="17" cy="12" r="2.5"/><path d="M9.5 12h5"/><path d="M12 6v3M12 15v3"/>',
    flip: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L4 12l5 5zM15 7l5 5-5 5"/>',
    smooth: '<path d="M3 15c3-6 6-6 9 0s6 6 9 0" />',
    flatten: '<path d="M3 15h18"/><path d="M3 10c3-4 6-4 9 0s6 4 9 0" opacity=".45"/><path d="M12 6v6M10 10l2 2 2-2"/>',
    sphere: '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3"/>',
    soft: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="2 2"/><circle cx="12" cy="12" r="4.5" opacity=".6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
    cursor: '<circle cx="12" cy="12" r="5.5" stroke-dasharray="2.9 2.9"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
    undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a6 6 0 0 1 0 12h-4"/>',
    modifiers: '<path d="M14.5 4.5l5 5-10 10h-5v-5z"/><path d="M12 7l5 5"/><path d="M4 4l3 3"/>',
    undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>',
    redo: '<path d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6"/>',
    /* sculpt options */
    mirror: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L4 12l5 5zM15 7l5 5-5 5z"/>',
    dyntopo: '<path d="M4 18L12 4l8 14z"/><path d="M8 11h8M6 14.5h12M12 4v14M10 7.5l6 10.5M14 7.5L8 18" opacity=".55"/>'
  };
  /* label (lower case, without arrows and readouts) to icon, per container */
  const MAP = [
    ['#nav', { views: 'views', home: 'home', fit: 'fit', pan: 'pan', front: 'front', right: 'right', top: 'top', left: 'left', back: 'back', ortho: 'ortho', persp: 'persp', perspective: 'persp', snap: 'snap', global: 'global', local: 'local', wire: 'wire', orbit: 'orbit', cursor: 'cursor' }],
    ['#viewportControls', { ortho: 'ortho', single: 'single', 'split ↔': 'splith', 'split ↕': 'splitv', quad: 'quad', persp: 'persp', front: 'front', right: 'right', top: 'top', left: 'left', back: 'back' }],
    ['#pj-optics-toggle', { '*': 'lens' }],
    ['#rpanel', { float: 'float', dock: 'float' }],
    ['#outl', { '●': 'eye', '○': 'eyeoff', '◌': 'eyeoff' }],
    ['#props, #rpanel', { wireframe: 'wireframe', duplicate: 'duplicate', delete: 'delete' }],
    ['#dopeBtn', { '*': 'dope' }],
    ['#rbOpen', { '*': 'board' }],
    ['#e8', { vert: 'vert', vertex: 'vert', edge: 'edge', face: 'face', tap: 'tap', box: 'box', lasso: 'lasso', brush: 'brush', new: 'new', add: 'add', sub: 'sub', grow: 'grow', shrink: 'shrink', linked: 'linked', loop: 'loop', all: 'all', none: 'none', invert: 'invert', extrude: 'extrude', inset: 'inset', poke: 'poke', duplicate: 'duplicate', delete: 'delete', 'loop cut': 'loopcut', bevel: 'bevel', merge: 'merge', weld: 'weld', flip: 'flip', smooth: 'smooth', flatten: 'flatten', sphere: 'sphere', soft: 'soft', undo: 'undo', modifiers: 'modifiers' }],
    ['#bopts', { mirror: 'mirror', invert: 'invert', dyntopo: 'dyntopo' }],
    /* Undo and Redo are always a picture, never the word (the word stays as the accessible name) */
    ['#brush, #ebar, #bset, #pjRetopoBar, #e8, #dock', { undo: 'undo', redo: 'redo' }],
    /* every remaining worded undo is an icon too, like redo (December 2026) */
    ['#productionDeck, #pjSelActions', { 'undo stroke': 'undo', undo: 'undo', redo: 'redo' }]
  ];
  /* glyph-only buttons: the glyph is hidden once the icon is in */
  const GLYPH = /^[●○◌]$/;
  const norm = t => t.replace(/\s+/g, ' ').trim().toLowerCase();
  function iconFor(b) {
    const t = norm(b.textContent);
    if (!t) return null;
    for (const [sel, m] of MAP) {
      if (!b.closest(sel)) continue;
      if (m['*'] && (b.matches(sel) || b.closest(sel) === b)) return m['*'];
      if (m['*']) return m['*'];
      if (m[t]) return m[t];
      const first = t.split(' ')[0];
      if (m[first]) return m[first];
    }
    return null;
  }
  function decorate(b) {
    const k = iconFor(b), cur = b.querySelector(':scope > svg.pj-ic');
    if (!k) { if (cur) cur.remove(); return; }
    if (cur && cur.dataset.ic === k && b.querySelector(':scope > .pj-lbl')) return;
    if (b.querySelector(':scope > svg:not(.pj-ic), :scope > img')) return;   /* it has a picture of its own */
    if (cur) cur.remove();
    /* wrap loose text in a label span (textContent stays the same) */
    let lbl = b.querySelector(':scope > .pj-lbl');
    if (!lbl) {
      lbl = document.createElement('span'); lbl.className = 'pj-lbl';
      [...b.childNodes].forEach(n => { if (n.nodeType === 3 || (n.nodeType === 1 && !n.matches('svg,kbd'))) lbl.append(n); });
      b.prepend(lbl);
    }
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'pj-ic'); s.dataset.ic = k;
    s.innerHTML = P[k];
    b.prepend(s);
    b.classList.add('pj-has-ic');
    b.classList.toggle('pj-iconly', k === 'undo' || k === 'redo');
    const label = b.textContent.replace(/\s+/g, ' ').trim();
    b.classList.toggle('pj-glyph', GLYPH.test(label));
    if (!b.hasAttribute('aria-label') || b.dataset.pjIcAria) { b.setAttribute('aria-label', GLYPH.test(label) ? (b.title || 'Show or hide') : label); b.dataset.pjIcAria = '1'; }
    if (!b.title) b.title = GLYPH.test(label) ? 'Show or hide' : label;
  }
  const SEL = MAP.map(m => m[0].split(',').map(s => s.trim() + ' button, button' + s.trim()).join(',')).join(',');
  let queued = false;
  function run() {
    queued = false;
    document.querySelectorAll(SEL).forEach(b => { try { decorate(b); } catch (e) { /* leave it as text */ } });
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(muts => {
    for (const m of muts) {
      /* ignore our own insertions */
      if (m.type === 'childList' && [...m.addedNodes].every(n => n.nodeType === 1 && (n.classList.contains('pj-ic') || n.classList.contains('pj-lbl')))) continue;
      queue(); return;
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  setTimeout(run, 600); setTimeout(run, 2000);

  const st = document.createElement('style'); st.id = 'pj-icons-css';
  st.textContent = [
    'svg.pj-ic{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;pointer-events:none}',
    'button.pj-has-ic{display:inline-flex;align-items:center;justify-content:center;gap:5px}',
    'button.pj-has-ic>.pj-lbl{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    'button.pj-glyph>.pj-lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    'button.pj-glyph{position:relative}',
    'button.pj-iconly>.pj-lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    'button.pj-iconly{position:relative;min-width:40px}',
    /* a hidden label is absolutely placed: its button must be its containing block, or the label escapes every scroller and widens the page */
    '#vhead #nav>button.pj-has-ic,html body #nav button.pj-has-ic,html body #viewportControls button.pj-has-ic,html body button.pj-iconly,html body button.pj-glyph{position:relative!important}',
    'button.pj-iconly svg.pj-ic{width:18px;height:18px}',
    '#e8 button.pj-has-ic{flex-direction:column;gap:2px;line-height:1.05}',
    '#e8 svg.pj-ic{width:18px;height:18px}',
    '#outl svg.pj-ic{width:15px;height:15px}',
    '@media (max-width:760px){',
    ' #nav button.pj-has-ic>.pj-lbl,#viewportControls button.pj-has-ic>.pj-lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
    ' #nav button.pj-has-ic,#viewportControls button.pj-has-ic{position:relative;min-width:40px}',
    ' #nav svg.pj-ic,#viewportControls svg.pj-ic{width:19px;height:19px}',
    '}'
  ].join('\n');
  document.head.appendChild(st);
  window.PJIcons = { refresh: run, names: () => Object.keys(P) };
})();
