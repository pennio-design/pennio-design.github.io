/* P & J Studio: Quests. A learning path that rewards things you actually do in the editor.
   Every quest is checked against something the app can see (a history label, a mode, a sculpt stroke,
   a rig, a keyframe, a course page), never against a self-reported tick box. XP, levels, a forgiving
   streak and badges are stored on this device only (localStorage "pjQuest"). No network, no accounts.
   Cost: one passive observer on the Undo button, a sculpt-end hook, one click listener, and a 1.2 s
   state read while the tab is visible. The rules and numbers (top half) are pure and tested in Node;
   the panel and the observers (bottom half) only run in a browser. */
(function (root, f) { var api = f(); if (typeof module === 'object' && module.exports) module.exports = api; else { root.PJQuest = api; if (typeof document !== 'undefined') api.boot(root); } })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEY = 'pjQuest';

  /* ---------- the path ---------- */
  var TRACKS = [
    { id: 'build', n: 'Build', c: '#7cc4ff', course: 'modeling' },
    { id: 'sculpt', n: 'Sculpt', c: '#ffb38a', course: 'sculpt' },
    { id: 'rig', n: 'Rig and pose', c: '#9be28a', course: 'animation' },
    { id: 'animate', n: 'Animate', c: '#d9a8ff', course: 'animation' },
    { id: 'show', n: 'Look and share', c: '#ffd36a', course: 'film' }
  ];
  /* test keys: l = history label regex, m = mode entered, e = event (stroke, play, course, cmd:<name>), s = state predicate name, k = how many times */
  var QUESTS = [
    { id: 'add', t: 'build', n: 'Add a shape', h: 'Object menu, then Add cube or Add sphere.', xp: 20, l: /^Add /, go: 'cube' },
    { id: 'move', t: 'build', n: 'Move something', h: 'Select a shape and drag an arrow on the gizmo.', xp: 20, l: /^(Transform object|Move )/ },
    { id: 'rename', t: 'build', n: 'Name your work', h: 'Object menu, then Rename. Named objects survive export.', xp: 20, l: /^Rename/ },
    { id: 'edit', t: 'build', n: 'Enter Edit mode', h: 'Select a shape, then press Tab.', xp: 25, m: 'edit', go: 'edit' },
    { id: 'verts', t: 'build', n: 'Move some vertices', h: 'In Model mode, tap Points and faces, pick some points and drag the arrows.', xp: 30, l: /^Edit vertices/ },
    { id: 'mod', t: 'build', n: 'Add a modifier', h: 'Modifiers rebuild a shape without changing the original.', xp: 30, l: /^Add modifier/ },
    { id: 'mirror', t: 'build', n: 'Mirror a shape', h: 'Build one side, mirror the other.', xp: 30, l: /^Mirror (object|mesh|axis)/ },
    { id: 'health', t: 'build', n: 'Check mesh health', h: 'Model panel, then Check mesh, then fix what it finds.', xp: 40, l: /^Mesh health: / },
    { id: 'save', t: 'build', n: 'Save a project', h: 'File, then Save. Projects are .pjs files.', xp: 25, e: 'cmd:save|cmd:saveAs|cmd:exportProject' },

    { id: 'sc-on', t: 'sculpt', n: 'Enter Sculpt mode', h: 'Open the mode menu and pick Sculpt.', xp: 20, m: 'sculpt', go: 'sculpt' },
    { id: 'sc-1', t: 'sculpt', n: 'Make a stroke', h: 'Drag across a shape. It moves like clay.', xp: 25, e: 'stroke' },
    { id: 'sc-10', t: 'sculpt', n: 'Ten strokes in', h: 'Build form in many light passes, not one hard one.', xp: 35, e: 'stroke', k: 10 },
    { id: 'sc-smooth', t: 'sculpt', n: 'Smooth it out', h: 'Mesh smooth, or the Smooth brush.', xp: 30, l: /^Smooth mesh/ },
    { id: 'sc-mask', t: 'sculpt', n: 'Mask an area', h: 'Masked points stay put while you sculpt around them.', xp: 35, l: /^Mask: / },
    { id: 'sc-remesh', t: 'sculpt', n: 'Remesh or reduce', h: 'Voxel remesh makes the triangles even. Reduce uses fewer of them.', xp: 40, l: /^(Voxel remesh|Reduce mesh|Dyntopo)/ },
    { id: 'retopo', t: 'sculpt', n: 'Open Topology', h: 'Open Retopo mode. Draw neat four-sided faces over your sculpt.', xp: 30, m: 'retopo' },

    { id: 'rig-on', t: 'rig', n: 'Have a rig in the scene', h: 'Open Rig mode, then add a skeleton.', xp: 30, s: 'rig' },
    { id: 'pose-on', t: 'rig', n: 'Enter Pose mode', h: 'Rig mode lets you turn the joints once there is a skeleton.', xp: 20, m: 'pose', go: 'pose' },
    { id: 'pose-1', t: 'rig', n: 'Pose a joint', h: 'Pick a joint, then drag one of the rings.', xp: 25, l: /^Pose joint/ },
    { id: 'pose-m', t: 'rig', n: 'Mirror a pose', h: 'In Rig mode, tap Mirror pose or Left to right.', xp: 30, l: /^Mirror pose/ },
    { id: 'pose-lib', t: 'rig', n: 'Use a saved pose', h: 'Save a pose under My poses, then apply it.', xp: 30, l: /^Apply pose/ },
    { id: 'bind', t: 'rig', n: 'Bind a shape to the rig', h: 'Pick a shape, then join it to the skeleton so it moves with the bones.', xp: 40, s: 'bound' },

    { id: 'key-1', t: 'animate', n: 'Set your first key', h: 'In Rig mode, tap Key pose.', xp: 30, s: 'key1' },
    { id: 'key-2', t: 'animate', n: 'Two keys make motion', h: 'Move to another frame, change the pose, key it again.', xp: 35, s: 'key2' },
    { id: 'play', t: 'animate', n: 'Press Play', h: 'Watch it move. Animation is timing, so look at the timing.', xp: 20, e: 'play' },
    { id: 'graph', t: 'animate', n: 'Shape the timing', h: 'Animate mode, then Curves. Drag a point, or change how it moves.', xp: 40, l: /^(Graph edit|Curve edit|Curve type|Key interpolation)/ },
    { id: 'cam', t: 'animate', n: 'Key the camera', h: 'Light & Render mode, then Camera. Key a view, then move and key another.', xp: 40, l: /^Key camera/ },

    { id: 'mat', t: 'show', n: 'Give it a material', h: 'Set or create a material and change its colour.', xp: 25, l: /^(Set material|New material|Edit material)/ },
    { id: 'light', t: 'show', n: 'Open Lighting', h: 'Light decides what the eye reads first.', xp: 20, e: 'cmd:lighting' },
    { id: 'export', t: 'show', n: 'Export your model', h: 'File, then Export, for a GLB or another format.', xp: 35, e: 'cmd:exportGlb|cmd:exportGltf|cmd:exportObj|cmd:exportStl|cmd:exportPly' },
    { id: 'course-1', t: 'show', n: 'Read a crash course', h: 'Learn menu, then any crash course. Read to the last slide.', xp: 40, e: 'course-done' },
    { id: 'course-5', t: 'show', n: 'Read all five courses', h: 'Studio, modeling, sculpt, animation, film.', xp: 80, e: 'course-done', k: 5 }
  ];
  var RANKS = ['Newcomer', 'Blockout', 'Modeler', 'Sculptor', 'Rigger', 'Animator', 'Lookdev', 'Lighter', 'Director', 'Studio lead'];

  /* ---------- the rules (pure) ---------- */
  var xpAt = function (L) { return L <= 1 ? 0 : Math.round(40 * Math.pow(L - 1, 1.6)); };
  function levelInfo(xp) {
    xp = Math.max(0, xp | 0); var L = 1; while (xpAt(L + 1) <= xp && L < 99) L++;
    var lo = xpAt(L), hi = xpAt(L + 1);
    return { level: L, rank: RANKS[Math.min(RANKS.length - 1, L - 1)], into: xp - lo, span: hi - lo, next: hi, pct: (xp - lo) / (hi - lo) };
  }
  function fresh() { return { v: 1, xp: 0, done: {}, badges: {}, days: [], streak: 0, best: 0, free: 1, count: {}, courses: {}, practised: 0 }; }
  function clean(s) {
    var o = fresh(); if (!s || typeof s !== 'object') return o;
    var ids = {}; QUESTS.forEach(function (q) { ids[q.id] = 1; });
    if (s.done && typeof s.done === 'object') for (var k in s.done) if (ids[k] && Number.isFinite(s.done[k])) o.done[k] = s.done[k];
    if (s.badges && typeof s.badges === 'object') for (var b in s.badges) if (/^[a-z0-9-]{1,24}$/.test(b) && Number.isFinite(s.badges[b])) o.badges[b] = s.badges[b];
    if (Array.isArray(s.days)) o.days = s.days.filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).slice(-60);
    ['streak', 'best', 'practised'].forEach(function (k) { if (Number.isFinite(s[k]) && s[k] >= 0) o[k] = Math.min(9999, s[k] | 0); });
    o.free = s.free === 0 ? 0 : 1;
    if (s.count && typeof s.count === 'object') for (var c in s.count) if (/^[a-z0-9:-]{1,24}$/.test(c) && Number.isFinite(s.count[c])) o.count[c] = Math.min(1e6, s.count[c] | 0);
    if (s.courses && typeof s.courses === 'object') for (var cc in s.courses) if (/^[a-z]{1,16}$/.test(cc) && s.courses[cc] === 1) o.courses[cc] = 1;
    o.xp = Object.keys(o.done).reduce(function (a, id) { return a + xpOf(id); }, 0);   /* XP is always derived from what is done, so it cannot drift */
    return o;
  }
  function xpOf(id) { for (var i = 0; i < QUESTS.length; i++) if (QUESTS[i].id === id) return QUESTS[i].xp; return 0; }
  var dayNum = function (d) { var p = d.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); };
  /* A streak counts days you practised. One missed day is forgiven, and a new forgiveness is earned every 7 days.
     Missing longer simply starts again; your best stays on the board. Nothing is lost, nothing nags. */
  function streakStep(s, today) {
    var last = s.days.length ? s.days[s.days.length - 1] : null; if (last === today) return false;
    var gap = last ? dayNum(today) - dayNum(last) : 0;
    if (!last || gap > 2 || (gap === 2 && !s.free)) s.streak = 1;
    else { if (gap === 2) s.free = 0; s.streak++; if (s.streak % 7 === 0) s.free = 1; }
    s.days.push(today); if (s.days.length > 60) s.days.shift(); s.best = Math.max(s.best, s.streak); s.practised++; return true;
  }
  function badgesFor(s) {
    var n = Object.keys(s.done).length, out = [];
    if (n >= 1) out.push('first'); if (n >= 10) out.push('ten'); if (n >= 20) out.push('twenty');
    TRACKS.forEach(function (t) { if (QUESTS.filter(function (q) { return q.t === t.id; }).every(function (q) { return s.done[q.id]; })) out.push('t-' + t.id); });
    if (n === QUESTS.length) out.push('all');
    if (s.best >= 3) out.push('streak-3'); if (s.best >= 7) out.push('streak-7');
    if (levelInfo(s.xp).level >= 5) out.push('lv5');
    return out;
  }
  var BADGE = { first: 'First step', ten: 'Ten quests', twenty: 'Twenty quests', all: 'Every quest', 'streak-3': 'Three days running', 'streak-7': 'A week running', lv5: 'Level 5' };
  TRACKS.forEach(function (t) { BADGE['t-' + t.id] = t.n + ' complete'; });
  /* Mark a quest done. Returns what changed so the UI can celebrate exactly once. */
  function award(s, id, now) {
    var q = QUESTS.filter(function (x) { return x.id === id; })[0];
    if (!q || s.done[id]) return null;
    var before = levelInfo(s.xp).level; s.done[id] = now || Date.now(); s.xp += q.xp;
    var gotB = []; badgesFor(s).forEach(function (b) { if (!s.badges[b]) { s.badges[b] = now || Date.now(); gotB.push(b); } });
    var after = levelInfo(s.xp);
    return { quest: q, gained: q.xp, levelUp: after.level > before ? after : null, badges: gotB };
  }
  /* Feed one observation to every quest that listens for it. ev = {label,mode,e,state}. */
  function matches(q, ev, s) {
    if (q.l && ev.label != null && q.l.test(ev.label)) return true;
    if (q.m && ev.mode === q.m) return true;
    if (q.e && ev.e) {
      if (q.k) { return false; }                         /* counted quests are handled in count() */
      if (q.e.split('|').indexOf(ev.e) >= 0) return true;
    }
    if (q.s && ev.state && ev.state[q.s]) return true;
    return false;
  }
  function count(s, key, n) { s.count[key] = Math.min(1e6, (s.count[key] || 0) + (n || 1)); return s.count[key]; }
  function observe(s, ev, now) {
    var res = [];
    QUESTS.forEach(function (q) {
      if (s.done[q.id]) return;
      var hit = matches(q, ev, s);
      if (!hit && q.k && q.e && ev.e === q.e) hit = (s.count[q.e] || 0) >= q.k;
      if (hit) { var r = award(s, q.id, now); if (r) res.push(r); }
    });
    return res;
  }
  function progress(s) {
    var tr = TRACKS.map(function (t) { var qs = QUESTS.filter(function (q) { return q.t === t.id; }); return { id: t.id, n: t.n, c: t.c, total: qs.length, done: qs.filter(function (q) { return s.done[q.id]; }).length }; });
    return { tracks: tr, done: Object.keys(s.done).length, total: QUESTS.length };
  }

  /* ---------- the browser half ---------- */
  function boot(win) {
    var doc = win.document, S, panel, chip, live, armed = false, base = null, timer = 0, lastLabel = null, strokeHooked = false;
    var today = function () { return new Date().toLocaleDateString('en-CA'); };
    function load() { try { return clean(JSON.parse(win.localStorage.getItem(KEY) || 'null')); } catch (e) { return fresh(); } }
    function save() { try { win.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked: progress lasts this visit only */ } }
    S = load();
    var $ = function (s, r) { return (r || doc).querySelector(s); };
    var toast = function (t) { var C = win.__pjCore; if (C && C.toast) C.toast(t); };

    function feed(ev) {
      if (!armed) return;
      var res = observe(S, ev);
      if ((ev.label != null || ev.e) && streakStep(S, today())) { /* first action of a day */ var bs = []; badgesFor(S).forEach(function (b) { if (!S.badges[b]) { S.badges[b] = Date.now(); bs.push(b); } }); if (bs.length) res.push({ quest: null, gained: 0, levelUp: null, badges: bs }); res.dirty = true; }
      if (res.length || res.dirty) { save(); celebrate(res); paint(); }
    }
    function celebrate(res) {
      var lines = [], up = null;
      res.forEach(function (r) { if (r.quest) lines.push(r.quest.n + ' +' + r.gained + ' XP'); r.badges.forEach(function (b) { lines.push('Badge: ' + (BADGE[b] || b)); }); if (r.levelUp) up = r.levelUp; });
      if (live) live.textContent = lines.join('. ') + (up ? '. Level ' + up.level + ', ' + up.rank + '.' : '');
      if (lines.length) toast('Quest done: ' + lines[0] + (lines.length > 1 ? ' (+' + (lines.length - 1) + ' more)' : ''));
      if (up) banner(up);
    }
    function banner(up) {
      var b = doc.createElement('div'); b.setAttribute('aria-hidden', 'true');
      b.style.cssText = 'position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:95;background:#0b0f19;color:#eef1f7;padding:16px 26px;border-radius:18px;box-shadow:0 10px 50px rgba(0,0,0,.6);text-align:center;font:700 22px system-ui,sans-serif;pointer-events:none;border:2px solid #ffb38a';
      b.innerHTML = 'Level ' + up.level + '<small style="display:block;font:600 13px system-ui;opacity:.75;margin-top:2px">' + up.rank + '</small>';
      var calm = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!calm && b.animate) b.animate([{ transform: 'translate(-50%,14px) scale(.9)', opacity: 0 }, { transform: 'translate(-50%,0) scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
      doc.body.appendChild(b); setTimeout(function () { b.remove(); }, 2400);
    }

    /* ---- observers ---- */
    function snapshot() {
      var C = win.__pjCore; if (!C) return null;
      var o = {}, rig = C.rig, objs = C.objs || [];
      o.rig = !!rig; var keys = rig && rig.keys ? rig.keys.length : 0; o.key1 = keys >= 1; o.key2 = keys >= 2;
      o.bound = objs.some(function (x) { return x.userData && (x.userData.bind || x.userData.skin); });
      return o;
    }
    function poll() {
      if (doc.hidden) return;
      var m = win.__pjGetMode ? win.__pjGetMode() : null, st = snapshot();
      if (armed) { if (m) feed({ mode: m }); if (st) feed({ state: st }); }
    }
    function watchUndo() {
      var u = $('#undo'); if (!u || u._pjq) return; u._pjq = 1;
      new MutationObserver(function () {
        var t = u.title || ''; if (!/^Undo /.test(t)) return;
        if (!armed) return; feed({ label: t.slice(5) });
      }).observe(u, { attributes: true, attributeFilter: ['title'] });
    }
    function hookStrokes() {
      var C = win.__pjCore; if (strokeHooked || !C || !C.wrap) return; strokeHooked = true;
      try { C.wrap('sculptEnd', function (orig) { return function () { var was = C.sculpting && C.mode === 'sculpt'; var r = orig.apply(this, arguments); try { if (was && armed) { count(S, 'stroke'); save(); feed({ e: 'stroke' }); } } catch (e) { /* never let a game break sculpting */ } return r; }; }); } catch (e) { strokeHooked = false; }
    }
    function listen() {
      /* the first real input arms the system, so loading an old project awards nothing */
      var arm = function () { armed = true; doc.removeEventListener('pointerdown', arm, true); doc.removeEventListener('keydown', arm, true); };
      doc.addEventListener('pointerdown', arm, true); doc.addEventListener('keydown', arm, true);
      doc.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-command],#play') : null; if (!t) return;
        feed({ e: t.id === 'play' ? 'play' : 'cmd:' + t.dataset.command });
      }, true);
      win.addEventListener('pjlearn', function (e) {
        var d = e.detail || {}; if (!d.course || !d.last) return;
        if (!S.courses[d.course]) { S.courses[d.course] = 1; count(S, 'course-done'); save(); }
        armed = true; feed({ e: 'course-done' });
      });
      timer = win.setInterval(poll, 1200);
      doc.addEventListener('visibilitychange', function () { if (!doc.hidden) poll(); });
    }

    /* ---- panel ---- */
    function css() {
      var st = doc.createElement('style');
      st.textContent = '#pjQuestChip{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 12px;border:0;border-radius:99px;background:rgba(var(--fg-rgb,255,255,255),.08);color:inherit;font:700 12px system-ui,sans-serif;cursor:pointer;white-space:nowrap}' +
        '#pjQuestChip i{display:block;width:34px;height:6px;border-radius:9px;background:rgba(var(--fg-rgb,255,255,255),.18);overflow:hidden}#pjQuestChip i b{display:block;height:100%;background:#ffb38a;border-radius:9px}' +
        '#pjQuest{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,96vw);max-height:88dvh;z-index:80;background:#0b0f19;color:#eef1f7;border-radius:16px;box-shadow:0 14px 60px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden;font:13px system-ui,sans-serif}' +
        '#pjQuest[hidden]{display:none}#pjQuest .qh{display:flex;align-items:center;gap:8px;padding:10px 12px}#pjQuest .qh b{flex:1;font-size:15px}#pjQuest button{min-height:44px;min-width:44px;padding:0 14px;border-radius:99px;border:0;background:rgba(255,255,255,.1);color:inherit;font:inherit;cursor:pointer}' +
        '#pjQuest .qs{padding:0 14px 10px}#pjQuest .qr{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}#pjQuest .qr strong{font-size:20px}#pjQuest .bar{height:10px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden;margin:8px 0 4px}#pjQuest .bar b{display:block;height:100%;border-radius:9px;background:#ffb38a}' +
        '#pjQuest .qb{overflow:auto;padding:0 14px 14px;display:flex;flex-direction:column;gap:12px}#pjQuest .qt{background:rgba(255,255,255,.05);border-radius:14px;padding:10px 12px}#pjQuest .qt h3{margin:0 0 6px;font-size:13px;display:flex;gap:8px;align-items:center}#pjQuest .qt h3 span{margin-left:auto;opacity:.7;font-weight:500}' +
        '#pjQuest .q{display:flex;gap:10px;align-items:flex-start;padding:8px 0}#pjQuest .q+.q{margin-top:2px}#pjQuest .q .k{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.35);display:grid;place-items:center;font-size:13px;line-height:1}#pjQuest .q.d .k{background:var(--c);border-color:var(--c);color:#0b0f19;font-weight:800}' +
        '#pjQuest .q.d .qn{opacity:.6}#pjQuest .qn{flex:1;min-width:0}#pjQuest .qn b{display:block}#pjQuest .qn small{opacity:.7}#pjQuest .q em{font-style:normal;opacity:.75;font-size:12px;align-self:center}#pjQuest .bd{display:flex;gap:6px;flex-wrap:wrap}#pjQuest .bd span{padding:5px 10px;border-radius:99px;background:rgba(255,179,138,.18)}' +
        '#pjQuest .qf{display:flex;gap:8px;padding:8px 12px;align-items:center}#pjQuest .qf small{flex:1;opacity:.65}';
      doc.head.appendChild(st);
    }
    function ring() { var li = levelInfo(S.xp); return li; }
    function paint() {
      var li = ring();
      if (chip) { chip.querySelector('span').textContent = 'Lv ' + li.level; chip.querySelector('b').style.width = Math.round(li.pct * 100) + '%'; chip.title = li.rank + ', ' + S.xp + ' XP. Open quests.'; chip.setAttribute('aria-label', 'Quests. Level ' + li.level + ', ' + li.rank + ', ' + S.xp + ' XP'); }
      if (!panel || panel.hidden) return;
      var P = progress(S), tc = {}; TRACKS.forEach(function (t) { tc[t.id] = t; });
      $('.qs', panel).innerHTML = '<div class="qr"><strong>Level ' + li.level + '</strong><span>' + li.rank + '</span><span style="margin-left:auto;opacity:.75">' + S.xp + ' XP · ' + (li.next - S.xp) + ' to level ' + (li.level + 1) + '</span></div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(li.pct * 100) + '"><b style="width:' + Math.round(li.pct * 100) + '%"></b></div>' +
        '<small style="opacity:.75">' + P.done + ' of ' + P.total + ' quests · ' + S.streak + ' day' + (S.streak === 1 ? '' : 's') + ' in a row' + (S.best > S.streak ? ' (best ' + S.best + ')' : '') + (S.streak > 0 && S.free ? ' · one rest day banked' : '') + '</small>';
      var body = $('.qb', panel); body.innerHTML = '';
      P.tracks.forEach(function (t) {
        var d = doc.createElement('section'); d.className = 'qt'; d.style.setProperty('--c', t.c);
        d.innerHTML = '<h3>' + t.n + '<span>' + t.done + ' / ' + t.total + '</span></h3>';
        QUESTS.filter(function (q) { return q.t === t.id; }).forEach(function (q) {
          var r = doc.createElement('div'); r.className = 'q' + (S.done[q.id] ? ' d' : '');
          var cnt = q.k && !S.done[q.id] ? ' (' + Math.min(S.count[q.e] || 0, q.k) + '/' + q.k + ')' : '';
          r.innerHTML = '<span class="k" aria-hidden="true">' + (S.done[q.id] ? '\u2713' : '') + '</span><div class="qn"><b>' + q.n + cnt + '</b><small>' + q.h + '</small></div><em>' + (S.done[q.id] ? 'done' : '+' + q.xp + ' XP') + '</em>';
          if (S.done[q.id]) r.setAttribute('aria-label', q.n + ', done'); d.appendChild(r);
          if (q.go && !S.done[q.id]) { var g = doc.createElement('button'); g.type = 'button'; g.textContent = 'Show me'; g.onclick = function () { show(q); }; r.appendChild(g); }
        });
        body.appendChild(d);
      });
      var bd = Object.keys(S.badges); var bs = doc.createElement('section'); bs.className = 'qt'; bs.innerHTML = '<h3>Badges<span>' + bd.length + '</span></h3>';
      var row = doc.createElement('div'); row.className = 'bd'; if (!bd.length) row.innerHTML = '<span style="background:none;opacity:.6;padding:0">Finish a quest to earn the first one.</span>'; bd.forEach(function (b) { var s = doc.createElement('span'); s.textContent = BADGE[b] || b; row.appendChild(s); }); bs.appendChild(row); body.appendChild(bs);
    }
    function show(q) {
      close();
      if (q.go === 'cube') { toast('Object menu, then Add cube'); return; }
      if (q.go && win.__pjSetMode) { try { win.__pjSetMode(q.go); } catch (e) { /* mode not available here */ } }
    }
    function build() {
      panel = doc.createElement('section'); panel.id = 'pjQuest'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Quests'); panel.tabIndex = -1;
      panel.innerHTML = '<div class="qh"><b>Quests</b><button type="button" data-x aria-label="Close quests">\u2715</button></div><div class="qs"></div><div class="qb"></div><div class="qf"><small>Saved on this device only.</small><button type="button" data-reset>Reset</button></div>';
      doc.body.appendChild(panel);
      panel.querySelector('[data-x]').onclick = close;
      panel.querySelector('[data-reset]').onclick = function () { if (win.confirm('Reset all quest progress on this device?')) { S = fresh(); save(); paint(); } };
      panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    }
    function open() { if (!panel) build(); panel.hidden = false; paint(); panel.focus(); }
    function close() { if (panel) panel.hidden = true; if (chip) chip.focus && chip.focus(); }
    function mount() {
      css(); live = doc.createElement('div'); live.setAttribute('aria-live', 'polite'); live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)'; doc.body.appendChild(live);
      var bar = $('#menuBar'), sp = bar && $('.menu-spacer', bar);
      chip = doc.createElement('button'); chip.type = 'button'; chip.id = 'pjQuestChip'; chip.innerHTML = '<span></span><i><b></b></i>'; chip.onclick = open;
      if (bar && sp) sp.after(chip); else { chip.style.cssText += ';position:fixed;right:8px;bottom:8px;z-index:60'; doc.body.appendChild(chip); }
      paint();
    }
    function init() { mount(); watchUndo(); hookStrokes(); listen(); win.PJQuest.open = open; win.PJQuest.close = close; win.PJQuest.state = function () { return JSON.parse(JSON.stringify(S)); }; win.PJQuest.arm = function () { armed = true; }; win.PJQuest.feed = feed; win.PJQuest.level = function () { return levelInfo(S.xp); }; }
    var tries = 0; (function wait() { if (doc.body && $('#undo') && win.__pjCore) init(); else if (tries++ < 200) setTimeout(wait, 100); })();
  }

  return { QUESTS: QUESTS, TRACKS: TRACKS, RANKS: RANKS, BADGE: BADGE, levelInfo: levelInfo, xpAt: xpAt, fresh: fresh, clean: clean, streakStep: streakStep, badgesFor: badgesFor, award: award, observe: observe, count: count, progress: progress, boot: boot };
});
