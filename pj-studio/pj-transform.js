/* PJ Studio: numeric transform, as in Blender. With Move, Rotate or Scale active and an object selected, a bar sits over the viewport:
   tap the axis (X, Y, Z, or All for scale), type or pick the amount (distance, degrees or a factor), and it previews live.
   Apply commits it as one undo step; Cancel puts the object back. Move and Rotate work on the global axes, Scale on the object's own axes. */
(function () {
  'use strict';
  var C = window.__pjCore; if (!C) return;
  var T = C.THREE, $ = function (s) { return document.querySelector(s); };
  var AX = { X: new T.Vector3(1, 0, 0), Y: new T.Vector3(0, 1, 0), Z: new T.Vector3(0, 0, 1) };
  var COL = { X: '#e8506a', Y: '#6cc24a', Z: '#4a90e8' };
  var INFO = {
    move: { name: 'Move', unit: 'm', def: 1, presets: [-1, -.5, .5, 1], hint: 'distance' },
    rotate: { name: 'Rotate', unit: '°', def: 90, presets: [-90, -45, 45, 90], hint: 'degrees' },
    scale: { name: 'Scale', unit: '×', def: 2, presets: [.5, .75, 1.5, 2], hint: 'factor' }
  };
  var bar = null, axes = {}, val = '', base = null, target = null, kind = null, dirty = false, inEdit = false;

  function parse(t) {
    t = String(t).trim().replace(/,/g, '.').replace(/×|x(?=\d)/gi, '*');
    if (!t || !/^[-+*/().\d\s]+$/.test(t)) return null;
    try { var v = Function('"use strict";return (' + t + ')')(); return isFinite(v) ? v : null; } catch (e) { return null; }
  }
  /* Points and faces: the same bar works on the picked points, through C.EXF. `target` is then the mesh and `base` a snapshot of its points. */
  function pts() { return C.mode === 'edit' && C.EXF.m; }
  function snap(m) { if (inEdit) return C.EXF.snap(); return snapObj(m); }
  function show() { if (!inEdit && C.sel === target) C.select(target); }
  function snapObj(m) { return { p: m.position.clone(), q: m.quaternion.clone(), s: m.scale.clone() }; }
  function restore() { if (inEdit) { if (base && dirty) C.EXF.restore(base); return; } if (target && base && dirty) { target.position.copy(base.p); target.quaternion.copy(base.q); target.scale.copy(base.s); } }
  function chosen() { return Object.keys(axes).filter(function (k) { return axes[k]; }); }
  /* Scale with no axis chosen means all three (uniform): a typed factor or preset should never do nothing silently. */
  function eff() { var a = chosen(); return (!a.length && kind === 'scale') ? ['X', 'Y', 'Z'] : a; }
  function put(m, k, v, ax) {
    var i;
    if (inEdit) { C.EXF.put(base, k, ax, v); return; }
    if (k === 'move') { for (i = 0; i < ax.length; i++) m.position.addScaledVector(AX[ax[i]], v); }
    else if (k === 'rotate') { var q = new T.Quaternion().setFromAxisAngle(AX[ax[0]], v * Math.PI / 180); m.quaternion.premultiply(q); }
    else { for (i = 0; i < ax.length; i++) { var c = ax[i].toLowerCase(); m.scale[c] = base.s[c] * v; } }
  }
  function preview() {
    var v = parse(val), ax = eff();
    if (!dirty && target) base = snap(target); /* gizmo drags since the last snapshot are real edits, keep them */
    restore();
    if (v == null || !ax.length) { dirty = false; return; }
    put(target, kind, v, ax); dirty = true;
    show();
  }
  function begin() { inEdit = !!pts(); target = inEdit ? C.EXF.m : C.sel; kind = C.tool; base = snap(target); dirty = false; }
  function end(keep) {
    if (!target) return;
    if (!keep) { restore(); show(); }
    target = null; base = null; dirty = false;
  }
  function apply() {
    var v = parse(val), ax = eff();
    if (!target || v == null || !ax.length) { C.toast(ax.length ? 'Type a number first' : 'Tap X, Y or Z first'); return; }
    if (!dirty && target) base = snap(target);
    restore();
    C.pushHistory(INFO[kind].name + ' ' + ax.join('') + ' ' + v);
    put(target, kind, v, ax);
    show();
    base = snap(target); dirty = false; val = ''; sync();
    C.toast(INFO[kind].name + ' ' + ax.join('+') + ' ' + v + INFO[kind].unit);
  }
  function active() {
    var k = C.tool, m = C.sel;
    if (k !== 'move' && k !== 'rotate' && k !== 'scale' || C.sculpting && !dirty) return false;
    return !!pts() || C.mode === 'object' && !!m && C.objs.indexOf(m) >= 0;
  }
  function build() {
    var st = document.createElement('style');
    st.textContent = '#pjXf{position:absolute;z-index:30;left:6px;right:6px;bottom:6px;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px;border-radius:14px;background:color-mix(in srgb,var(--panel,#262850) 94%,transparent);color:var(--ink,#eee);box-shadow:0 6px 24px rgba(0,0,0,.35);font:13px Inter,system-ui,sans-serif;touch-action:manipulation}' +
      '#pjXf[hidden]{display:none}#pjXf.none>:not(.nm){display:none}#pjXf.none .nm{padding:12px 8px}#pjXf b{font-size:12px;padding:0 4px}#pjXf button,#pjXf input{min-height:44px;border-radius:10px;border:0;background:rgba(127,127,170,.2);color:inherit;font:inherit}' +
      '#pjXf button{min-width:44px;padding:0 10px}#pjXf .ax{font-weight:800}#pjXf .ax[aria-pressed=true]{color:#111}' +
      '#pjXf input{width:96px;padding:0 10px;text-align:right;font-variant-numeric:tabular-nums}#pjXf .u{opacity:.7;min-width:14px}' +
      '#pjXf .prs{display:flex;gap:6px;flex:1 1 100%;order:9}#pjXf .pr{min-width:48px;flex:1;font-size:12px}#pjXf .axs{display:flex;gap:6px}#pjXf{padding:5px;gap:5px}#pjXf .go{background:var(--acc,#E2693A);color:var(--accink,#fff);font-weight:700}';
    document.head.appendChild(st);
    bar = document.createElement('div'); bar.id = 'pjXf'; bar.hidden = true; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Numeric transform');
    bar.innerHTML = '<b class="nm"></b><span class="axs"></span><input class="num" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="Amount" placeholder="amount"><span class="u"></span><button type="button" class="sg" aria-label="Flip sign" title="Flip sign">±</button><span class="prs"></span><button type="button" class="go">Apply</button><button type="button" class="no" aria-label="Cancel" title="Cancel">✕</button>';
    (window.PJPaths ? window.PJPaths.bars : $('#main') || document.body).appendChild(bar);
    bar.querySelector('.num').addEventListener('input', function (e) { val = e.target.value; preview(); });
    bar.querySelector('.num').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); apply(); } else if (e.key === 'Escape') { val = ''; preview(); sync(); } e.stopPropagation(); });
    ['pointerdown', 'pointerup', 'pointermove'].forEach(function (t) { bar.addEventListener(t, function (e) { e.stopPropagation(); }); });
    bar.querySelector('.sg').onclick = function () { var v = parse(val); if (v == null) { val = '-'; } else val = String(-v); sync(); preview(); };
    bar.querySelector('.go').onclick = apply;
    bar.querySelector('.no').onclick = function () { val = ''; restore(); dirty = false; if (target) show(); sync(); };
  }
  function sync() {
    if (!bar) return;
    var I = INFO[kind] || INFO.move, A = bar.querySelector('.axs');
    bar.querySelector('.nm').textContent = I.name;
    bar.querySelector('.u').textContent = I.unit;
    var num = bar.querySelector('.num'); if (num.value !== val) num.value = val; num.placeholder = I.hint;
    var names = kind === 'scale' ? ['X', 'Y', 'Z', 'All'] : ['X', 'Y', 'Z'];
    A.innerHTML = '';
    names.forEach(function (n) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'ax'; b.textContent = n;
      var on = n === 'All' ? (axes.X && axes.Y && axes.Z) : !!axes[n];
      b.setAttribute('aria-pressed', String(on)); if (on) b.style.background = n === 'All' ? 'var(--acc,#E2693A)' : COL[n];
      else if (n !== 'All') b.style.color = COL[n];
      b.onclick = function () {
        if (n === 'All') { var all = axes.X && axes.Y && axes.Z; axes = all ? {} : { X: 1, Y: 1, Z: 1 }; }
        else if (kind === 'rotate') axes = axes[n] ? {} : (function () { var o = {}; o[n] = 1; return o; })();
        else axes[n] = axes[n] ? 0 : 1;
        sync(); preview();
      };
      A.appendChild(b);
    });
    var P = bar.querySelector('.prs'); P.innerHTML = '';
    I.presets.forEach(function (p) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pr'; b.textContent = (p > 0 && kind !== 'scale' ? '+' : '') + p + (kind === 'rotate' ? '°' : '');
      b.onclick = function () { val = String(p); sync(); preview(); if (!eff().length) C.toast('Now tap X, Y or Z'); }; P.appendChild(b);
    });
    var none = !!pts() && !C.EXF.n; bar.classList.toggle('none', none);
    bar.querySelector('.nm').textContent = none ? I.name + ': pick some points, edges or faces first' : pts() ? I.name + ' ' + C.EXF.n + (C.EXF.n === 1 ? ' point' : ' points') : I.name;
  }
  var lastKey = '';
  function tick() {
    if (!bar) build();
    var on = active(), key = on ? C.tool + '|' + (pts() ? C.EXF.key() : C.sel.uuid) : '';
    if (key !== lastKey) {
      end(false); lastKey = key; val = ''; axes = {};
      if (on && !(pts() && !C.EXF.n)) begin(); else if (on) { kind = C.tool; inEdit = true; }
      bar.hidden = !on; if (on) sync();
    }
  }
  /* The arrows were grabbed while a typed amount was still on show: keep that amount as its own undo step, then let the drag start from there. */
  function keep() {
    if (!dirty || !target) return; var v = parse(val), ax = eff(); restore(); C.pushHistory(INFO[kind].name + ' ' + ax.join('') + ' ' + v); put(target, kind, v, ax); show(); base = snap(target); dirty = false; val = ''; sync();
  }
  setInterval(tick, 200);
  window.PJTransform = { state: function () { return { kind: kind, axes: chosen(), val: val, active: !!(bar && !bar.hidden) }; }, tick: tick, keep: keep };
})();
