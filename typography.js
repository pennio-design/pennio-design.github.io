/**
 * Pennio typography pass, shared by every page (the site, Studio and Amọ̀Mesh).
 *
 * The rule: no paragraph ends on a single word alone. The last two words of any
 * run of four or more are joined with a no-break space, across links and bold
 * text too, and text added later is treated the same way. CSS `text-wrap: pretty`
 * does this in browsers that support it; this covers the ones that do not.
 * Measure every page with: node scripts/no-orphans/check.js
 */
(function () {
  'use strict';

  var style = document.createElement('style');
  style.textContent = 'p,li,figcaption,summary,dd,dt,blockquote,small,label,button,button span{text-wrap:pretty}h1,h2,h3,h4{text-wrap:balance}button,input,select,textarea{font-family:inherit}';
  document.head.appendChild(style);

  var SKIP = 'script,style,svg,code,pre,textarea,select,option,title,[contenteditable]';
  var INLINE = /^(A|B|STRONG|I|EM|U|S|MARK|ABBR|CITE|Q|SUB|SUP|TIME|BDI|BDO|WBR)$/;
  var NB = '\u00a0', LONG = 30;   /* a pair longer than this could spill out of a narrow box, so it is left to the browser */

  /* the apps find their own buttons and labels by the exact words on them, so those keep plain spaces and rely on text-wrap */
  var APP = /^\/(amomesh|studio)\/(index\.html)?$/.test(location.pathname);

  /* the smallest box that holds the whole sentence, not just the link inside it */
  function box(n) {
    var e = n.nodeType === 1 ? n : n.parentElement;
    while (e && INLINE.test(e.tagName)) e = e.parentElement;
    return e;
  }

  function fix(el) {
    if (!el || el === document.body || el.matches('nav,footer,[class*="links"]') || el.closest(SKIP) || (APP && el.closest('button,label,summary') && !el.closest('p,small'))) return;
    var nodes = [], n, k = el.childNodes;
    (function walk(list) {
      for (var i = 0; i < list.length; i++) {
        n = list[i];
        if (n.nodeType === 3) nodes.push(n);
        else if (n.nodeType === 1) { if (INLINE.test(n.tagName)) walk(n.childNodes); else nodes.length = 0; }   /* a break or a box: only the text after it is the last line */
      }
    })(k);
    var all = nodes.map(function (t) { return t.nodeValue; }).join('');
    if (all.trim().split(/\s+/).length < 4) return;
    var word = '', i, j, v, c;
    for (i = nodes.length - 1; i >= 0; i--) {
      v = nodes[i].nodeValue;
      for (j = v.length - 1; j >= 0; j--) {
        c = v[j];
        if (c === NB) { if (word) return; continue; }
        if (!/\s/.test(c)) { word = c + word; continue; }
        if (!word) continue;
        var head = nodes.slice(0, i).map(function (t) { return t.nodeValue; }).join('') + v.slice(0, j);
        var before = /(\S+)\s*$/.exec(head);
        if (!before || before[1].length + word.length > LONG) return;
        var s = j; while (s > 0 && /\s/.test(v[s - 1])) s--;
        var big = !APP || /^H[1-4]$/.test(el.tagName), was = big && el.scrollWidth;
        nodes[i].nodeValue = v.slice(0, s) + NB + v.slice(j + 1);
        if (big && el.scrollWidth > was + 1 && el.scrollWidth > el.clientWidth + 1) nodes[i].nodeValue = v;   /* big type in a small box: never wider than the box */
        return;
      }
    }
  }

  function scan(root) {
    if (root.nodeType === 3) { fix(box(root)); return; }
    if (root.nodeType !== 1 || root.closest(SKIP)) return;
    var w = document.createTreeWalker(root, 4), seen = new Set(), t, e;
    while ((t = w.nextNode())) {
      if (!t.nodeValue.trim()) continue;
      e = box(t);
      if (e && !seen.has(e)) { seen.add(e); fix(e); }
    }
  }

  function run() {
    scan(document.body);
    /* only added text is watched, and only once per frame, so a busy screen pays almost nothing */
    var wait = new Set(), due = false;
    new MutationObserver(function (list) {
      list.forEach(function (m) { m.addedNodes.forEach(function (a) { if (a.nodeType === 1 || (a.nodeType === 3 && a.nodeValue.length > 14)) wait.add(a); }); });
      if (due || !wait.size) return;
      due = true;
      requestAnimationFrame(function () { due = false; var l = wait; wait = new Set(); l.forEach(function (a) { if (a.isConnected) scan(a); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
