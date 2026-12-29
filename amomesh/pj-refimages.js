/* Amọ̀Mesh reference images (December 2026).

   Model over turnaround sheets with a phone or a mouse.

   - Images: photos, renders or a whole turnaround sheet. Each is cut out from
     its background (border colour or transparency), cleaned of grid lines and
     captions, and split when one image holds several views (figures side by
     side). Views are guessed from the outlines (the two widest are front and
     back, the narrowest is the side, and the way the feet point says which
     side), then scaled so the top of the figure sits at the height you give
     and the soles at the floor.
   - In the scene each view stands up as an image plane facing its own camera.
     With Fade on it shows only when the view lines up with it, so tapping
     Front, Side or Back gives a clean orthographic view to draw over.
   - Body from images: a proxy surface for Topology to snap to. A point is
     inside when it falls inside every outline (a visual hull), and where the
     front and side outlines meet the cross-section is rounded to an ellipse
     instead of the hull's box. A limb next to the body in the front view gets
     a round section of its own width, because the side view cannot see how
     deep it is. It is something to draw on, not the final shape.
   - Match: the topology mesh is drawn flat in each view and compared with the
     outline (intersection over union). Show difference paints where the mesh
     is wider (red) or narrower (blue) than the art.

   Nothing leaves the device: images, outlines and settings stay in IndexedDB
   ("pj-refimg") and localStorage ("pjRefImg"). */
(() => {
  'use strict';
  const C = window.__pjCore, E = window.__pjEnt;
  if (!C || !E) { console.warn('pj-refimages: editor bridge missing'); return; }
  const THREE = C.THREE, V3 = THREE.Vector3;
  const B = document.body, $ = s => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const toast = t => { try { C.toast(t); } catch (e) { /* no toast */ } };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PI = Math.PI;

  /* ---------- views ---------- */
  const KINDS = {
    front: ['Front', 0, 'F'], right: ['Right side', -PI / 2, 'R'], back: ['Back', PI, 'B'], left: ['Left side', PI / 2, 'L'],
    q34: ['Three-quarter', -PI / 4, '¾'], other: ['Other angle', PI / 6, '∠']
  };
  const AXIS = k => k === 'front' || k === 'back' || k === 'right' || k === 'left';

  /* ---------- settings ---------- */
  const SKEY = 'pjRefImg';
  const ST = { height: 1.7, place: 'over', style: 'photo', outline: true, fade: true, diff: false, detail: 1, round: true, live: true, paper: false };
  try { const o = JSON.parse(localStorage.getItem(SKEY) || '{}'); Object.keys(ST).forEach(k => { if (typeof o[k] === typeof ST[k]) ST[k] = o[k]; }); } catch (e) { /* defaults */ }
  ST.height = clamp(ST.height, .05, 100); ST.detail = clamp(ST.detail | 0, 0, 2);
  const saveS = () => { try { localStorage.setItem(SKEY, JSON.stringify(ST)); } catch (e) { /* private mode */ } };

  /* ---------- storage ---------- */
  const DBN = 'pj-refimg', STO = 'v';
  let dbp = null, dbWarned = false;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(STO, { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }
      catch (e) { rej(e); }
    });
    return dbp;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => { const t = d.transaction(STO, mode), q = fn(t.objectStore(STO)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  }
  const warnDB = e => { console.warn('pj-refimages storage', e); if (!dbWarned) { dbWarned = true; toast('Images work, but this browser will not keep them after a reload'); } };
  const dbPut = rec => idb('readwrite', s => s.put(rec)).catch(warnDB);
  const dbDel = id => idb('readwrite', s => s.delete(id)).catch(warnDB);
  const dbAll = () => idb('readonly', s => s.getAll()).catch(e => { warnDB(e); return []; });

  const K = window.PJRefCore;
  if (!K) { console.warn('pj-refimages: pj-refimg-core.js missing'); return; }
  const { segment, figures, groupMask, fillHoles, sdfOf, rowRuns, bbox, meanX, torsoWidth, facesRight, blur3, surfaceNets, taubin } = K;

  /* ---------- runtime views ---------- */
  const views = [];                 /* { rec, img, ps, mw, mh, data, mask, sdf, runs, bb, plane, tex, canvas, match, ready } */
  let grp = null, seq = 0;
  const uid = () => 'r' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
  function blobImage(blob) {
    return new Promise((res, rej) => {
      const u = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('That image could not be read')); };
      im.src = u;
    });
  }
  const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); c.getContext('2d', { willReadFrequently: true }); /* kept in memory: a phone empties the other kind while the app is away */ return c; };
  const toBlob = (cv, type, q) => new Promise(res => { try { cv.toBlob(b => res(b), type, q); } catch (e) { res(null); } });
  function pixels(src, w, h) { const c = canvasOf(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, w, h); return x.getImageData(0, 0, w, h); }
  const defaultMP = () => ({ tol: 34, clean: 2, holes: .004, line: 90, close: 3, sketch: 'auto' });

  /* outline of one view at its processing size, the biggest figure only */
  function cutOut(R) {
    const w = R.mw, h = R.mh, mp = R.rec.mp || defaultMP();
    let m = segment(R.data.data, w, h, mp);
    const f = figures(m, w, h);
    if (f.groups.length) { const g = f.groups.reduce((a, b) => (b.area > a.area ? b : a)); m = groupMask(f.lab, w, h, g.ids); }
    const bb = bbox(m, w, h), area = bb ? (bb.x1 - bb.x0 + 1) * (bb.y1 - bb.y0 + 1) : w * h;
    return fillHoles(m, w, h, mp.holes >= .999 ? w * h : Math.round(mp.holes * area));
  }
  function autoCalib(R) {
    const b = R.bb; if (!b) return { top: 0, floor: R.rec.h, cx: R.rec.w / 2 };
    const H = b.y1 - b.y0 + 1, hx = meanX(R.mask, R.mw, b.y0, b.y0 + Math.max(2, H * .07));
    return { top: b.y0 / R.ps, floor: (b.y1 + 1) / R.ps, cx: (Number.isFinite(hx) ? hx + .5 : (b.x0 + b.x1 + 1) / 2) / R.ps };
  }
  async function decodeMask(R, blob) {
    try {
      const im = await blobImage(blob), d = pixels(im, R.mw, R.mh).data, m = new Uint8Array(R.mw * R.mh);
      for (let i = 0; i < m.length; i++) m[i] = d[4 * i + 3] > 127 ? 1 : 0;
      return m;
    } catch (e) { return null; }
  }
  async function encodeMask(R) {
    const c = canvasOf(R.mw, R.mh), x = c.getContext('2d'), im = x.createImageData(R.mw, R.mh);
    for (let i = 0; i < R.mask.length; i++) if (R.mask[i]) { const o = 4 * i; im.data[o] = im.data[o + 1] = im.data[o + 2] = im.data[o + 3] = 255; }
    x.putImageData(im, 0, 0); return toBlob(c, 'image/png');
  }
  /* derived data: distance field, runs, bounds; then the plane */
  function derive(R) {
    R.sdf = sdfOf(R.mask, R.mw, R.mh); R.runs = rowRuns(R.mask, R.mw, R.mh); R.bb = bbox(R.mask, R.mw, R.mh);
    R.ready = !!R.bb;
  }
  async function prepare(R, opts) {
    opts = opts || {};
    const rec = R.rec;
    if (!R.img) R.img = await blobImage(rec.blob);
    R.ps = Math.min(1, 900 / rec.h); R.mw = Math.max(8, Math.round(rec.w * R.ps)); R.mh = Math.max(8, Math.round(rec.h * R.ps));
    if (!R.data) R.data = pixels(R.img, R.mw, R.mh);
    let m = null;
    if (rec.mask && !opts.recut) m = await decodeMask(R, rec.mask);
    R.mask = m || cutOut(R);
    { const bgc = K.bgColour(R.data.data, R.mw, R.mh); R.bgLum = bgc ? bgc[0] * .299 + bgc[1] * .587 + bgc[2] * .114 : 235; }
    derive(R);
    if (!rec.calib || opts.recalib) rec.calib = autoCalib(R);
    ensurePlane(R); paintTexture(R); placePlane(R);
    return R;
  }
  const mppOf = R => ST.height / Math.max(1e-6, R.rec.calib.floor - R.rec.calib.top);
  const save = R => dbPut(R.rec);

  /* ---------- adding images ---------- */
  async function fileCanvas(file) {
    const im = await blobImage(file), s = Math.min(1, 2400 / Math.max(im.naturalWidth || im.width, im.naturalHeight || im.height));
    const w = Math.max(1, Math.round((im.naturalWidth || im.width) * s)), h = Math.max(1, Math.round((im.naturalHeight || im.height) * s));
    const c = canvasOf(w, h); c.getContext('2d').drawImage(im, 0, 0, w, h); return c;
  }
  function guessKinds(list) {
    const n = list.length, order = list.map((v, i) => i).sort((a, b) => list[b].tw - list[a].tw);
    const side = i => (list[i].right ? 'right' : 'left');
    const out = new Array(n).fill('other');
    if (n === 1) out[0] = 'front';
    else if (n === 2) { const [a, b] = order; if (list[b].tw > list[a].tw * .82) { out[Math.min(a, b)] = 'front'; out[Math.max(a, b)] = 'back'; } else { out[a] = 'front'; out[b] = side(b); } }
    else {
      const [a, b] = order, narrow = order[n - 1];
      out[Math.min(a, b)] = 'front'; out[Math.max(a, b)] = 'back'; out[narrow] = side(narrow);
      order.slice(2, n - 1).forEach(i => { out[i] = 'q34'; });
    }
    return out;
  }
  async function addImage(srcCanvas, name, one) {
    const W = srcCanvas.width, H = srcCanvas.height, sps = Math.min(1, 1600 / Math.max(W, H)), sw = Math.max(8, Math.round(W * sps)), sh = Math.max(8, Math.round(H * sps));
    const d = pixels(srcCanvas, sw, sh), m = segment(d.data, sw, sh, defaultMP()), f = figures(m, sw, sh);
    let rects = [];
    /* one drawing of one thing: loose marks beside it do not make it a sheet of views */
    if (one && f.groups.length > 1) f.groups = [f.groups.reduce((a, b) => (b.area > a.area ? b : a))];
    if (f.groups.length >= 2) {
      const gs = f.groups.slice().sort((a, b) => a.x0 - b.x0);
      rects = gs.map((g, i) => {
        const gh = g.y1 - g.y0 + 1, mg = gh * .07, lo = i ? (gs[i - 1].x1 + g.x0) / 2 : 0, hi = i < gs.length - 1 ? (g.x1 + gs[i + 1].x0) / 2 : sw;
        const x0 = Math.max(lo, g.x0 - mg), x1 = Math.min(hi, g.x1 + 1 + mg), y0 = Math.max(0, g.y0 - mg), y1 = Math.min(sh, g.y1 + 1 + mg);
        return { x0: x0 / sps, y0: y0 / sps, x1: x1 / sps, y1: y1 / sps };
      });
    } else if (f.groups.length === 1) {
      const g = f.groups[0], gh = g.y1 - g.y0 + 1, mg = gh * .08;
      rects = [{ x0: Math.max(0, g.x0 - mg) / sps, y0: Math.max(0, g.y0 - mg) / sps, x1: Math.min(sw, g.x1 + 1 + mg) / sps, y1: Math.min(sh, g.y1 + 1 + mg) / sps }];
    } else rects = [{ x0: 0, y0: 0, x1: W, y1: H }];
    const made = [];
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i], cw = Math.max(8, Math.round(r.x1 - r.x0)), ch = Math.max(8, Math.round(r.y1 - r.y0));
      const c = canvasOf(cw, ch); c.getContext('2d').drawImage(srcCanvas, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 0, 0, cw, ch);
      const blob = await toBlob(c, 'image/jpeg', .9);
      if (!blob) continue;
      const rec = { id: uid(), name: rects.length > 1 ? name + ' ' + (i + 1) : name, kind: 'front', th: 0, blob, w: cw, h: ch, calib: null, mask: null, mp: defaultMP(), opacity: .6, show: true, hull: true, flip: false, order: Date.now() + i, t: Date.now() };
      const R = { rec, img: c };
      await prepare(R);
      R.tw = R.bb ? torsoWidth(R.mask, R.mw, R.mh, R.bb) : 0; R.right = R.bb ? facesRight(R.mask, R.mw, R.mh, R.bb) : true;
      made.push(R);
    }
    const kinds = guessKinds(made);
    made.forEach((R, i) => {
      let k = kinds[i];
      if (made.length === 1 && views.length) { const have = new Set(views.map(v => v.rec.kind)); if (have.has('front')) k = !have.has('right') && !have.has('left') && R.tw < .3 ? (R.right ? 'right' : 'left') : !have.has('back') ? 'back' : 'q34'; }
      setKind(R, k, true);
      if (k === 'q34') R.rec.th = R.right ? -PI / 4 : PI / 4;
      R.rec.hull = AXIS(k);
      views.push(R); placePlane(R); save(R);
    });
    return made;
  }
  /* ---------- study presets ---------- */
  /* Hand-checked layouts of the supplied turnaround sheets. Rectangles are the figures' outlines on a 1600 x 900 frame of the sheet. Heights are the
     design heights of the box-model characters of the same names (top of head or hair to the floor). The expression heads on the sheets are not used. */
  const PRESETS = [
    { id: 'ada', name: 'Ada', tag: 'Slender, long straight hair', src: './refs/ada-turnaround.jpg', height: 1.66, grid: [1600, 900],
      views: [['front', [196, 73, 569, 838]], ['right', [683, 74, 821, 836]], ['back', [944, 73, 1315, 837]]],
      note: 'A-pose, long straight hair, narrow waist. The hair hides the neck and shoulders from behind, so model the body first and the hair as a separate shell.' },
    { id: 'bola', name: 'Bola', tag: 'Braids, athletic', src: './refs/bola-turnaround.jpg', height: 1.68, grid: [1600, 900],
      views: [['front', [233, 82, 574, 838]], ['back', [630, 83, 969, 836]], ['right', [1059, 82, 1189, 836]]],
      note: 'Cornrows into a low bun, a straighter side profile than Ada. The braids are a pattern on the head shape, so block the skull first.' },
    { id: 'tunde', name: 'Tunde', tag: 'Male, defined build', src: './refs/tunde-turnaround.jpg', height: 1.775, grid: [1600, 900],
      views: [['front', [86, 86, 472, 838]], ['back', [514, 86, 901, 836]], ['right', [964, 85, 1086, 837]]],
      note: 'Fitted shorts, clear muscle groups, flat feet. The best sheet for learning where the loops of the shoulder, chest and knee go.' },
    { id: 'artist', name: 'Kemi (artist)', tag: 'Wide trousers, braided updo, tote', src: './refs/artist-turnaround.jpg', height: 1.68, grid: [1600, 900],
      views: [['front', [115, 147, 463, 806]], ['right', [492, 148, 729, 803]], ['back', [735, 146, 1099, 805]]],
      note: '3D sheet. Very wide trouser legs hide the knees, so model the legs as two tubes first and the trousers as a shell. Long arms and small hands are stylised; keep the shoulder and elbow loops where a normal arm would have them. Height is an assumption, not measured from the sheet.' },
    { id: 'courier', name: 'Dayo (courier)', tag: 'Padded jacket, cargo shorts', src: './refs/courier-turnaround.jpg', height: 1.78, grid: [1600, 900],
      views: [['front', [141, 171, 462, 806]], ['right', [521, 172, 691, 805]], ['back', [762, 171, 1083, 807]]],
      note: '3D sheet. Bare legs and a jacket: the cleanest sheet for knee, shoulder and cuff loops. The messenger bag is a separate object. Height is an assumption, not measured from the sheet.' },
    { id: 'elder', name: 'Mama Nkechi (elder)', tag: 'Gele, wrapper, broad build', src: './refs/elder-turnaround.jpg', height: 1.60, grid: [1600, 900],
      views: [['front', [140, 146, 463, 811]], ['right', [519, 148, 708, 810]], ['back', [761, 146, 1084, 810]]],
      note: '3D sheet. Heavy wrapper and gele: build the body under them, then the cloth as shells. The head wrap adds about 12 cm above the skull. Height is an assumption, not measured from the sheet.' },
    { id: 'student', name: 'Tobi (student)', tag: 'Cap, backpack, long shorts', src: './refs/student-turnaround.jpg', height: 1.50, grid: [1600, 900],
      views: [['front', [141, 171, 463, 803]], ['right', [492, 171, 690, 803]], ['back', [762, 170, 1083, 803]]],
      note: '3D sheet. Height includes the cap. The backpack hides the back view of the shoulders; use front and side for the torso. Height is an assumption, not measured from the sheet.' },
    { id: 'skater', name: 'Zainab (skater)', tag: 'Puff buns, patterned trousers', src: './refs/skater-turnaround.jpg', height: 1.55, grid: [1600, 900],
      views: [['front', [100, 153, 464, 804]], ['right', [501, 152, 718, 804]], ['back', [735, 153, 1083, 804]]],
      note: 'Flat 2D sheet with shading marks only. The skateboard sits beside the figure in each view; ignore it when tracing. Height is an assumption, not measured from the sheet.' },
    { id: 'fruitseller', name: 'Ngozi (fruit seller)', tag: 'Basket on the head, wrap skirt', src: './refs/fruitseller-turnaround.jpg', height: 1.76, grid: [1600, 900],
      views: [['front', [140, 130, 479, 804]], ['right', [485, 130, 690, 804]], ['back', [761, 130, 1084, 804]]],
      note: 'Flat 2D sheet. The top of the outline is the basket, not the head: the head top sits about 0.14 m lower, so the real standing height is nearer 1.62 m. Keep that in mind when you check the match. Height is an assumption, not measured from the sheet.' },
    { id: 'chief', name: 'Baba Eko (chief)', tag: 'Agbada, cap, staff', src: './refs/chief-turnaround.jpg', height: 1.70, grid: [1600, 900],
      views: [['front', [119, 167, 464, 803]], ['right', [503, 168, 719, 804]], ['back', [761, 169, 1098, 804]]],
      note: 'Flat 2D sheet. The robe covers the whole body from the side; model the figure under it. The staff is a separate object. Height is an assumption, not measured from the sheet.' },
    { id: 'fisherman', name: 'Ade (fisherman)', tag: 'Straw hat, vest, rolled trousers', src: './refs/fisherman-turnaround.jpg', height: 1.72, grid: [1600, 900],
      views: [['front', [140, 164, 479, 803]], ['right', [485, 164, 690, 803]], ['back', [761, 163, 1084, 804]]],
      note: 'Flat 2D sheet. Height includes the hat brim. Rolled trousers show the calf and ankle, which makes it a good lower-leg study. Height is an assumption, not measured from the sheet.' },
    { id: 'ayodele', name: 'Ayodele (engineer)', tag: 'Cropped vest, tool belt, wide cargo shorts', src: './refs/ayodele-turnaround.jpg', height: 1.72, grid: [1600, 900],
      views: [['front', [107, 186, 447, 791]], ['right', [545, 188, 697, 791]], ['back', [774, 187, 1111, 791]]],
      note: '3D A-pose sheet with normal arm and hand proportions. The hair adds about 6 cm. The cargo shorts hide the knees, so block the legs as tubes first. Height is an assumption, not measured from the sheet.' },
    { id: 'taiwo', name: 'Taiwo (harvester)', tag: 'Twin buns, sash, wide trousers, sandals', src: './refs/taiwo-turnaround.jpg', height: 1.62, grid: [1600, 900],
      views: [['front', [107, 187, 446, 791]], ['right', [543, 188, 697, 791]], ['back', [777, 186, 1107, 791]]],
      note: '3D A-pose sheet. Bare shoulders and feet make it a good torso and foot study. The trousers hide the legs to the ankle. The buns add about 8 cm above the skull. Height is an assumption, not measured from the sheet.' },
    { id: 'skyrunner', name: 'Sky runner', tag: 'Slim, shoulder armour, cape', src: './refs/skyrunner-turnaround.jpg', height: 1.74, grid: [1600, 900],
      views: [['front', [107, 187, 447, 791]], ['right', [456, 188, 697, 791]], ['back', [774, 187, 1111, 791]]],
      note: '3D A-pose sheet. The cape covers the arm and back from the side and behind, so use the front view for the shoulders. The armour is a separate shell over the body. Height is an assumption, not measured from the sheet.' },
    { id: 'matriarch', name: 'Tech-matriarch', tag: 'Gele, layered wrapper, broad build', src: './refs/matriarch-turnaround.jpg', height: 1.58, grid: [1600, 900],
      views: [['front', [107, 185, 447, 791]], ['right', [506, 187, 697, 791]], ['back', [774, 185, 1111, 791]]],
      note: '3D A-pose sheet. The gele adds about 12 cm above the skull. The wrapper hides the hips and thighs, so build the body under it and the cloth as a shell. Height is an assumption, not measured from the sheet.' },
    { id: 'kente', name: 'Kwesi (kente shirt)', tag: 'Slim adult, flat 2D, near-real proportions', src: './refs/kente-turnaround.jpg', height: 1.82, grid: [1600, 900],
      views: [['front', [144, 185, 411, 791]], ['right', [555, 186, 687, 791]], ['back', [802, 191, 1083, 791]]],
      note: 'Flat 2D, the closest to real adult proportions of all the sheets: use it for hip, knee and shoulder placement. The source gave three separate pages, so I placed them side by side on one sheet at the same scale. The front is the supplied three-quarter page, whose body faces forward with the head turned slightly, so check the nose and chin against the side view. Height is an assumption, not measured from the sheet.' },
    { id: 'girl', name: 'Amaka (girl)', tag: 'Puff buns, patterned dress', src: './refs/girl-turnaround.jpg', height: 1.40, grid: [1600, 900],
      views: [['front', [140, 152, 464, 803]], ['right', [516, 154, 690, 804]], ['back', [761, 151, 1084, 804]]],
      note: 'Flat 2D sheet of a child. Larger head in proportion, shorter limbs. Use it for age-appropriate characters, and do not stretch an adult hull onto it. Height is an assumption, not measured from the sheet.' }
  ];
  const presetBusy = { on: false };
  async function loadPreset(id) {
    const P = PRESETS.find(x => x.id === id); if (!P) return [];
    if (presetBusy.on) return [];
    presetBusy.on = true; toast('Loading ' + P.name + '…');
    try {
      const res = await fetch(P.src); if (!res.ok) throw new Error('The ' + P.name + ' sheet could not be loaded');
      const im = await blobImage(await res.blob()), W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, k = W / P.grid[0];
      const src = canvasOf(W, H); src.getContext('2d').drawImage(im, 0, 0);
      for (const R of views.filter(v => v.rec.preset).slice()) await removeView(R);
      const out = [];
      for (let i = 0; i < P.views.length; i++) {
        const [kind, r] = P.views[i], pad = (r[3] - r[1]) * .04;
        const x0 = Math.max(0, (r[0] - pad) * k), x1 = Math.min(W, (r[2] + 1 + pad) * k), y0 = Math.max(0, (r[1] - pad) * k), y1 = Math.min(H, (r[3] + 1 + pad) * k);
        const cw = Math.round(x1 - x0), ch = Math.round(y1 - y0), c = canvasOf(cw, ch); c.getContext('2d').drawImage(src, x0, y0, cw, ch, 0, 0, cw, ch);
        const blob = await toBlob(c, 'image/jpeg', .92); if (!blob) continue;
        const rec = { id: uid(), name: P.name + ' ' + KINDS[kind][0].toLowerCase(), kind, th: KINDS[kind][1], blob, w: cw, h: ch, calib: null, mask: null, mp: defaultMP(), opacity: .6, show: true, hull: true, flip: false, preset: P.id, order: Date.now() + i, t: Date.now() };
        const R = { rec, img: c }; await prepare(R); views.push(R); placePlane(R); save(R); out.push(R);
      }
      ST.height = P.height; saveS(); views.forEach(placePlane);
      paint(); scheduleMatch();
      const f = out.find(R => R.rec.kind === 'front'); if (f) look(f);
      toast(P.name + ' loaded at ' + P.height.toFixed(2) + ' m. Front view: draw over it, or build a body to draw on.');
      return out;
    } catch (e) { console.warn('pj-refimages preset', e); toast(e && e.message ? e.message : 'That preset could not be loaded'); return []; }
    finally { presetBusy.on = false; }
  }

  async function addFiles(files) {
    const list = [...(files || [])].filter(f => f && (!f.type || /^image\//.test(f.type)));
    if (!list.length) { toast('Choose an image file'); return []; }
    toast(list.length > 1 ? 'Reading ' + list.length + ' images…' : 'Reading the image…');
    const out = [];
    for (const f of list) {
      try { const c = await fileCanvas(f), name = (f.name || 'Image').replace(/\.[a-z0-9]+$/i, '').slice(0, 40); out.push(...await addImage(c, name)); }
      catch (e) { console.warn('pj-refimages', e); toast(e && e.message ? e.message : 'That image could not be read'); }
    }
    if (out.length) {
      const k = out.map(R => KINDS[R.rec.kind][0]).join(', ');
      toast(out.length === 1 ? 'Added as ' + k + '. Set the height, then tap ' + KINDS[out[0].rec.kind][0] + ' to look.' : 'Found ' + out.length + ' views: ' + k + '. Check each one, then set the height.');
      paint(); scheduleMatch();
    }
    return out;
  }

  /* ---------- one drawing to sculpt over (Add, My drawing) ---------- */
  let drawing = null, drawings = 0, drawIn = null;
  async function addDrawing(file) {
    if (!file || (file.type && !/^image\//.test(file.type))) { toast('Choose a picture'); return null; }
    toast('Reading your drawing…');
    try {
      const made = await addImage(await fileCanvas(file), (file.name || 'My drawing').replace(/\.[a-z0-9]+$/i, '').slice(0, 40), true), R = made[0];
      if (!R) throw new Error('That picture could not be read');
      /* it is the front now: an earlier front picture is hidden, not removed */
      views.forEach(v => { if (v !== R && v.rec.kind === 'front' && v.rec.show) { v.rec.show = false; save(v); } });
      setKind(R, 'front'); R.rec.over = true; R.rec.opacity = 1; /* lines in one colour that reads on the pale ball and on the dark view */ paintTexture(R); save(R); drawing = R; drawings++; paint(); scheduleMatch(); look(R);
      toast(R.ready ? 'Your drawing is in. It stays on this device.' : 'Your drawing is in, but I could not find its outline. A plain background helps.'); return R;
    } catch (e) { console.warn('pj-refimages drawing', e); toast(e && e.message ? e.message : 'That picture could not be read'); return null; }
  }
  function pickDrawing() {
    if (!drawIn) { drawIn = document.createElement('input'); drawIn.type = 'file'; drawIn.accept = 'image/*'; drawIn.id = 'pjDrawingFile'; drawIn.hidden = true; drawIn.onchange = () => { const f = drawIn.files[0]; drawIn.value = ''; if (f) addDrawing(f); }; document.body.append(drawIn); }
    drawIn.click();
  }
  /* a face to practise on, drawn here in code: eyes half way down the head, ears from brow to nose */
  function sampleDrawing() {
    const c = canvasOf(900, 1080), x = c.getContext('2d'); x.fillStyle = '#f6f1e6'; x.fillRect(0, 0, 900, 1080);
    x.strokeStyle = '#33303a'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = 9;
    const p = (fill, f) => { x.beginPath(); f(); if (fill) { x.fillStyle = fill; x.fill(); } x.stroke(); };
    [-1, 1].forEach(s => p('#ece3d2', () => { x.moveTo(450 + s * 318, 500); x.bezierCurveTo(450 + s * 392, 455, 450 + s * 400, 560, 450 + s * 372, 625); x.bezierCurveTo(450 + s * 352, 672, 450 + s * 318, 668, 450 + s * 300, 640); }));
    p('#ece3d2', () => { x.moveTo(450, 100); x.bezierCurveTo(660, 100, 775, 270, 770, 500); x.bezierCurveTo(766, 740, 610, 960, 450, 960); x.bezierCurveTo(290, 960, 134, 740, 130, 500); x.bezierCurveTo(125, 270, 240, 100, 450, 100); });
    [-1, 1].forEach(s => { const X = 450 + s * 140;
      p('#fffdf8', () => { x.moveTo(X - 62, 545); x.quadraticCurveTo(X, 480, X + 62, 545); x.quadraticCurveTo(X, 590, X - 62, 545); });
      x.fillStyle = '#33303a'; x.beginPath(); x.arc(X, 538, 24, 0, 2 * PI); x.fill();
      p(null, () => { x.moveTo(X - 72, 452 - s * 6); x.quadraticCurveTo(X, 412, X + 72, 452 + s * 6); }); });
    p(null, () => { x.moveTo(394, 672); x.quadraticCurveTo(384, 712, 424, 710); x.quadraticCurveTo(450, 730, 476, 710); x.quadraticCurveTo(516, 712, 506, 672); });
    p(null, () => { x.moveTo(352, 806); x.quadraticCurveTo(450, 872, 548, 806); }); p(null, () => { x.moveTo(400, 806); x.quadraticCurveTo(450, 790, 500, 806); });
    return c;
  }
  async function addSample() { const b = await toBlob(sampleDrawing(), 'image/png'); return addDrawing(new File([b], 'Practice face.png', { type: 'image/png' })); }
  const theDrawing = () => (drawing && views.includes(drawing) ? drawing : views.filter(v => v.rec.kind === 'front' && v.rec.show).pop()) || null;
  /* where the drawing stands in the scene, in metres; lined = the view is looking straight at it */
  function drawingInfo() {
    const R = theDrawing(); if (!R || !R.bb || !R.rec.calib) return null;
    const c = R.rec.calib, k = mppOf(R), b = R.bb, X = v => (v / R.ps - c.cx) * k, Y = v => (c.floor - v / R.ps) * k;
    /* width of the head itself: ears and hair stick out on a few levels only, so the middle value of all levels leaves them out (an oval's middle value is .866 of its width) */
    if (!R.wide || R.wideOf !== R.runs) { const L = []; for (let y = b.y0; y <= b.y1; y++) { const a = R.runs.st[y], z = R.runs.st[y + 1] - 1; if (z >= a) L.push(R.runs.xs[2 * z + 1] + 1 - R.runs.xs[2 * a]); } L.sort((p, q) => p - q); R.wide = Math.min((L[L.length >> 1] || 1) / .866, b.x1 + 1 - b.x0); R.wideOf = R.runs; }
    return { n: drawings, w: R.wide / R.ps * k, x0: X(b.x0), x1: X(b.x1 + 1), y0: Y(b.y1 + 1), y1: Y(b.y0), lined: Math.abs(C.orb.ph - PI / 2) < .03 && Math.abs(Math.sin((C.orb.th - R.rec.th) / 2)) < .015 };
  }
  /* fit a round shape to the outline of the drawing: each level of the ball takes the width the drawing has there */
  function fitToDrawing(m) {
    const R = theDrawing(), d = drawingInfo(); if (!R || !d || !m || !m.isMesh) return false;
    const g = m.geometry, P = g.attributes.position, N = 64, half = [], mid = [], c = R.rec.calib, k = mppOf(R);
    for (let j = 0; j <= N; j++) {
      const y = clamp(Math.round(R.bb.y0 + j / N * (R.bb.y1 - R.bb.y0)), R.bb.y0, R.bb.y1), a = R.runs.st[y], z = R.runs.st[y + 1] - 1;
      const x0 = z >= a ? R.runs.xs[2 * a] : c.cx * R.ps, x1 = z >= a ? R.runs.xs[2 * z + 1] + 1 : c.cx * R.ps;
      const w = (x1 - x0) / 2 / R.ps * k, top = d.w / 2 * 1.02, out = w > top; /* ears stick out past the head: they are added later, not smeared round it */
      half.push(out ? top : w); mid.push(out ? 0 : ((x0 + x1) / 2 / R.ps - c.cx) * k);
    }
    /* even out the step where an ear begins and ends; the crown and the chin keep their place */
    for (let q = 0; q < 24; q++) [half, mid].forEach(L => { let last = L[0]; for (let j = 1; j < N; j++) { const v = (last + 2 * L[j] + L[j + 1]) / 4; last = L[j]; L[j] = v; } });
    /* the depth of a head changes slowly from top to bottom, so ears and hair do not become a shelf at the back */
    const sorted = half.slice().sort((a, b) => a - b), deep = Math.min(sorted[N >> 1], (d.y1 - d.y0) / 2) * 1.05;
    C.pushHistory('Fit to drawing'); g.computeBoundingBox();
    const b = g.boundingBox, cy = (b.max.y + b.min.y) / 2, hy = (b.max.y - b.min.y) / 2 || 1, hx = (b.max.x - b.min.x) / 2 || 1, hz = (b.max.z - b.min.z) / 2 || 1, cx = (b.max.x + b.min.x) / 2, cz = (b.max.z + b.min.z) / 2;
    m.rotation.set(0, 0, 0); m.position.set(0, (d.y0 + d.y1) / 2, 0); m.scale.set(1, 1, 1);
    for (let i = 0; i < P.count; i++) {
      const y = clamp((P.getY(i) - cy) / hy, -1, 1), x = (P.getX(i) - cx) / hx, z = (P.getZ(i) - cz) / hz, r = Math.sqrt(Math.max(0, 1 - y * y)), t = (1 - y) / 2 * N, a = Math.min(N - 1, Math.floor(t)), f = t - a;
      const w = half[a] * (1 - f) + half[a + 1] * f, o = mid[a] * (1 - f) + mid[a + 1] * f, u = r > 1e-3 ? 1 / r : 0;
      P.setXYZ(i, o + x * u * w, y * (d.y1 - d.y0) / 2, z * deep);
    }
    P.needsUpdate = true; delete m.userData.sc; g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); C.select(m); C.drawScene(); return true;
  }
  function addDrawingButton() {
    const add = $('#add'); if (!add || add.querySelector('[data-pj-drawing]')) return;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.pjDrawing = '1'; b.className = 'th'; b.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin:auto"><path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3M12 20h8"/></svg><span>My drawing</span>'; b.setAttribute('aria-label', 'My drawing'); b.title = 'A photo of your drawing, to sculpt over'; b.style.cssText = 'grid-column:1/-1;order:-1';
    b.onclick = () => { add.classList.remove('on'); const a = $('#addb'); if (a) a.setAttribute('aria-expanded', 'false'); pickDrawing(); }; add.insertBefore(b, add.firstChild);
  }
  addDrawingButton(); addEventListener('load', () => setTimeout(addDrawingButton, 300));
  function setKind(R, k, quiet) {
    if (!KINDS[k]) return;
    R.rec.kind = k; if (k !== 'q34' && k !== 'other') R.rec.th = KINDS[k][1]; else if (!quiet && !Number.isFinite(R.rec.th)) R.rec.th = KINDS[k][1];
    if (!quiet) { R.rec.hull = AXIS(k) ? R.rec.hull !== false : false; placePlane(R); save(R); }
  }
  async function removeView(R) {
    const i = views.indexOf(R); if (i < 0) return;
    views.splice(i, 1);
    if (R.plane) { grp.remove(R.plane); R.plane.geometry.dispose(); R.plane.material.dispose(); if (R.tex) R.tex.dispose(); }
    await dbDel(R.rec.id); paint(); scheduleMatch();
  }

  /* ---------- planes ---------- */
  function ensureGroup() {
    if (grp) { if (grp.parent !== C.scene) C.scene.add(grp); return grp; }
    grp = new THREE.Group(); grp.name = 'PJ reference images';
    grp.userData = { pjHelper: 1, keep: 1, aoSkip: 1 }; grp.raycast = () => {};
    C.scene.add(grp); wrapRender(); return grp;
  }
  /* The planes belong to the editor view only: not in a matte, depth or normal pass (override material), not in the Render workspace. */
  let wrapped = false;
  function wrapRender() {
    if (wrapped) return; wrapped = true;
    const r = C.renderer, orig = r.render;
    r.render = function (scene, camera) {
      if (grp && scene === C.scene) {
        const hide = !!scene.overrideMaterial || B.dataset.ws === 'Render' || this.getRenderTarget() !== null, was = grp.visible;
        grp.visible = !hide && !!views.length;
        try { return orig.call(this, scene, camera); } finally { grp.visible = was; }
      }
      return orig.call(this, scene, camera);
    };
  }
  function ensurePlane(R) {
    ensureGroup();
    if (R.plane) return R.plane;
    R.canvas = canvasOf(8, 8);
    R.tex = new THREE.CanvasTexture(R.canvas); R.tex.encoding = THREE.sRGBEncoding; R.tex.minFilter = THREE.LinearFilter; R.tex.generateMipmaps = false;
    /* Lambert with a black base and the picture as emission: not an "overlay" to the AO pass, so it is drawn in the first pass and
       Behind really is behind. The alpha of the picture is passed through. Not "transparent": it stays in the opaque list, where
       renderOrder alone decides when it is drawn, and CustomBlending still blends it. */
    const mat = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: R.tex, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.FrontSide });
    mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_EMISSIVEMAP\n diffuseColor.a *= emissiveColor.a;\n#endif'); };
    mat.customProgramCacheKey = () => 'pjRefPlane';
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    p.name = 'Reference image'; p.userData = { pjHelper: 1, keep: 1, aoSkip: 1 }; p.raycast = () => {}; p.frustumCulled = false; p.castShadow = p.receiveShadow = false;
    const back = new V3();
    p.onBeforeRender = (r, sc, cam) => {
      let a = R.rec.show ? R.rec.opacity : 0;
      if (a > 0 && ST.fade) { back.setFromMatrixColumn(cam.matrixWorld, 2).normalize(); a *= smooth(.866, .985, back.dot(R.n)); }
      mat.opacity = a;
    };
    grp.add(p); R.plane = p; R.n = new V3(0, 0, 1);
    return p;
  }
  function placePlane(R) {
    const p = R.plane; if (!p || !R.rec.calib) return;
    const c = R.rec.calib, mpp = mppOf(R), th = R.rec.th, fs = R.rec.flip ? -1 : 1;
    const r = new V3(Math.cos(th), 0, -Math.sin(th)), n = new V3(Math.sin(th), 0, Math.cos(th)), up = new V3(0, 1, 0);
    const uc = (R.rec.w / 2 - c.cx) * mpp * fs, vc = (c.floor - R.rec.h / 2) * mpp;
    p.position.copy(r).multiplyScalar(uc).addScaledVector(up, vc);
    p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, up, n));
    p.scale.set(R.rec.w * mpp * fs, R.rec.h * mpp, 1);
    p.renderOrder = ST.place === 'behind' ? -1000 : 9;
    R.n.copy(n); p.updateMatrixWorld(true);
  }
  const ACC = [255, 145, 82], EXC = [255, 77, 109], MIS = [58, 209, 255];
  function paintTexture(R) {
    if (!R.canvas || !R.img) return;
    const w = R.rec.w, h = R.rec.h, tc = Math.min(1, 2048 / Math.max(w, h)), cw = Math.max(1, Math.round(w * tc)), ch = Math.max(1, Math.round(h * tc));
    if (R.canvas.width !== cw || R.canvas.height !== ch) { R.canvas.width = cw; R.canvas.height = ch; if (R.tex) { R.tex.dispose(); R.tex.image = R.canvas; } }
    const x = R.canvas.getContext('2d'); x.clearRect(0, 0, cw, ch);
    if (ST.style === 'photo') { if (R.rec.mp && R.rec.mp.sketched && !ST.paper) drawInk(R, x, cw, ch); else x.drawImage(R.img, 0, 0, cw, ch); }
    const ov = canvasOf(R.mw, R.mh), ox = ov.getContext('2d'), im = ox.createImageData(R.mw, R.mh), D = im.data, m = R.mask, W = R.mw, H = R.mh;
    const put = (i, c, a) => { const o = 4 * i; D[o] = c[0]; D[o + 1] = c[1]; D[o + 2] = c[2]; D[o + 3] = Math.max(D[o + 3], a); };
    if (m) {
      if (ST.style === 'shape') for (let i = 0; i < W * H; i++) if (m[i]) put(i, [90, 168, 255], 150);
      if (ST.outline || ST.style === 'outline') {
        const t = Math.max(1, Math.round(H / 500));
        for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
          const i = y * W + xx; if (!m[i]) continue;
          if ((xx > 0 && !m[i - 1]) || (xx < W - 1 && !m[i + 1]) || (y > 0 && !m[i - W]) || (y < H - 1 && !m[i + W]) || !xx || !y || xx === W - 1 || y === H - 1)
            for (let dy = -t + 1; dy < t; dy++) for (let dx = -t + 1; dx < t; dx++) { const X = xx + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) put(Y * W + X, ACC, 255); }
        }
      }
    }
    ox.putImageData(im, 0, 0); x.imageSmoothingEnabled = true; x.drawImage(ov, 0, 0, cw, ch);
    if (ST.diff && R.match && R.match.D) {
      const M = R.match, dc = canvasOf(M.W, M.H), dx = dc.getContext('2d'), di = dx.createImageData(M.W, M.H);
      for (let i = 0; i < M.W * M.H; i++) { const k = M.D[i]; if (!k) continue; const c = k === 1 ? EXC : MIS, o = 4 * i; di.data[o] = c[0]; di.data[o + 1] = c[1]; di.data[o + 2] = c[2]; di.data[o + 3] = 170; }
      dx.putImageData(di, 0, 0); x.drawImage(dc, 0, 0, cw, ch);
    }
    if (R.tex) R.tex.needsUpdate = true;
  }
  /* a pencil sketch without its paper: the strokes in a colour that reads on the viewport, the paper clear */
  const lightViewport = () => {
    try { const c = C.scene.background; if (c && c.isColor) return (c.r * .2126 + c.g * .7152 + c.b * .0722) > .45; } catch (e) { /* fall through */ }
    return document.documentElement.dataset.theme === 'light';
  };
  let inkTheme = null;
  function drawInk(R, x, cw, ch) {
    const t = canvasOf(cw, ch), tx = t.getContext('2d', { willReadFrequently: true }); tx.drawImage(R.img, 0, 0, cw, ch);
    const im = tx.getImageData(0, 0, cw, ch), d = im.data, bg = R.bgLum || 235, light = lightViewport(), ink = R.rec.over ? [226, 78, 24] : light ? [38, 36, 70] : [232, 238, 255], k = 1 / (bg * .6);
    inkTheme = light;
    for (let i = 0; i < d.length; i += 4) {
      const L = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114, a = clamp((bg - L) * k, 0, 1);
      d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2]; d[i + 3] = Math.round(255 * Math.pow(a, 1.15));
    }
    tx.putImageData(im, 0, 0); x.drawImage(t, 0, 0);
  }
  const repaintAll = () => views.forEach(R => { paintTexture(R); placePlane(R); });

  /* ---------- looking down a view ---------- */
  function orthoOn(on) {
    const b = document.querySelector('[data-vportho]'); if (!b) return;
    if ((b.getAttribute('aria-pressed') === 'true') !== on) b.click();
  }
  function look(R) {
    if (!R) return;
    orthoOn(true);
    const H = ST.height, fov = C.cam.fov || 27, aspect = Math.max(.3, (C.cv.clientWidth || 1) / (C.cv.clientHeight || 1));
    const half = Math.max(H * .58, H * .58 / Math.min(1, aspect * 1.6)), r = half / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const v = { t: new V3(0, H * .45, 0), r: r * 1.06, th: R.rec.th, ph: PI / 2, roll: 0 };
    if (E.viewTo) E.viewTo(v); else { const o = C.orb; o.th = v.th; o.ph = v.ph; o.roll = 0; o.t.copy(v.t); o.r = r; C.updCam(); }
    toast(KINDS[R.rec.kind][0] + ' view');
    paintStrip();
  }
  function lookFree() {
    orthoOn(false);
    const o = C.orb, H = ST.height, half = THREE.MathUtils.degToRad(C.cam.fov || 27) / 2, side = Math.atan(Math.tan(half) * Math.min(1, C.cam.aspect || 1)), v = { t: new V3(0, H / 2, 0), th: o.th + .55, ph: 1.25, roll: 0, r: Math.max(H * 2.6, H * .68 / Math.sin(side)) }; /* the narrower side of the view decides, so it fits an upright phone too */
    if (E.viewTo) E.viewTo(v); else { o.th = v.th; o.ph = v.ph; C.updCam(); }
    paintStrip();
  }

  /* ---------- body from images ---------- */
  const isHull = o => !!(o && o.userData && o.userData.pjRefHull);
  function hullObj() { return C.objs.filter(isHull).pop() || null; }
  function buildHull() {
    const vs = views.filter(R => R.ready && R.rec.hull && R.rec.calib);
    if (!vs.length) { toast(views.length ? 'Turn on Body for at least one view (front, side or back)' : 'Add a front or side image first'); return null; }
    const t0 = performance.now(), H = ST.height;
    vs.forEach(R => { R.mpp = mppOf(R); R.fs = R.rec.flip ? -1 : 1; R.cr = Math.cos(R.rec.th); R.sr = Math.sin(R.rec.th); });
    const frontV = vs.find(R => Math.abs(R.sr) < .02), sideV = vs.find(R => Math.abs(R.cr) < .02);
    const uRange = R => { const b = R.bb, a = (b.x0 / R.ps - R.rec.calib.cx) * R.mpp * R.fs, c = ((b.x1 + 1) / R.ps - R.rec.calib.cx) * R.mpp * R.fs; return [Math.min(a, c), Math.max(a, c)]; };
    let X = null, Z = null;
    vs.forEach(R => {
      const [a, b] = uRange(R);
      if (Math.abs(R.sr) < .02) { const s = R.cr; const r = s > 0 ? [a, b] : [-b, -a]; X = X ? [Math.min(X[0], r[0]), Math.max(X[1], r[1])] : r; }
      else if (Math.abs(R.cr) < .02) { const s = -R.sr; const r = s > 0 ? [a, b] : [-b, -a]; Z = Z ? [Math.min(Z[0], r[0]), Math.max(Z[1], r[1])] : r; }
    });
    if (!X && !Z) { const [a, b] = uRange(vs[0]), m = Math.max(Math.abs(a), Math.abs(b)); X = [-m, m]; Z = [-m, m]; }
    if (!X) { const m = Math.max(Math.abs(Z[0]), Math.abs(Z[1])); X = [-m, m]; }
    if (!Z) { const m = Math.max(Math.abs(X[0]), Math.abs(X[1])) * .75; Z = [-m, m]; }
    let res = [96, 144, 200][ST.detail], hv = H / res;
    const pad = () => 3 * hv;
    let nx, ny, nz;
    const dims = () => { nx = Math.ceil((X[1] - X[0] + 2 * pad()) / hv) + 1; ny = Math.ceil((H + 2 * pad()) / hv) + 1; nz = Math.ceil((Z[1] - Z[0] + 2 * pad()) / hv) + 1; };
    dims(); while (nx * ny * nz > 4.5e6) { hv *= 1.15; dims(); }
    const x0 = X[0] - pad(), y0 = -pad(), z0 = Z[0] - pad(), F = new Float32Array(nx * ny * nz);
    /* per view, per row: the distance field along the row, in metres */
    const rowField = (R, y) => {
      const c = R.rec.calib, pr = (c.floor - y / R.mpp) * R.ps - .5, W = R.mw, Hm = R.mh, out = R.rowF || (R.rowF = new Float32Array(W));
      const r0 = clamp(Math.floor(pr), 0, Hm - 1), r1 = clamp(r0 + 1, 0, Hm - 1), f = clamp(pr - r0, 0, 1), k = R.mpp / R.ps;
      const off = pr < 0 ? -pr : pr > Hm - 1 ? pr - (Hm - 1) : 0;
      for (let x = 0; x < W; x++) out[x] = ((1 - f) * R.sdf[r0 * W + x] + f * R.sdf[r1 * W + x] - off) * k;
      return out;
    };
    const sample = (R, row, u) => {
      const c = (R.rec.calib.cx + R.fs * u / R.mpp) * R.ps - .5, W = R.mw;
      if (c <= 0) return row[0] - (-c) * R.mpp / R.ps; if (c >= W - 1) return row[W - 1] - (c - W + 1) * R.mpp / R.ps;
      const i = c | 0, f = c - i; return row[i] * (1 - f) + row[i + 1] * f;
    };
    /* the run of the outline that holds column col on the row nearest to y */
    const runAt = (R, y, u) => {
      const c = R.rec.calib, pr = Math.round((c.floor - y / R.mpp) * R.ps - .5); if (pr < 0 || pr >= R.mh) return null;
      const col = (c.cx + R.fs * u / R.mpp) * R.ps - .5, st = R.runs.st, xs = R.runs.xs; let hit = null, widest = 0, n = 0;
      for (let q = st[pr]; q < st[pr + 1]; q++) { const a = xs[2 * q], b = xs[2 * q + 1]; n++; widest = Math.max(widest, b - a + 1); if (col >= a - .5 && col <= b + .5) hit = [a, b]; }
      if (!hit) return null;
      const cen = ((hit[0] + hit[1] + 1) / 2 / R.ps - c.cx) * R.mpp * R.fs, rad = (hit[1] - hit[0] + 1) / 2 / R.ps * R.mpp;
      return { cen, rad, limb: n > 1 && (hit[1] - hit[0] + 1) < widest * .5 };
    };
    const xs = new Float32Array(nx), zs = new Float32Array(nz); for (let i = 0; i < nx; i++) xs[i] = x0 + i * hv; for (let k = 0; k < nz; k++) zs[k] = z0 + k * hv;
    const fR = new Array(nx), sR = new Array(nz);
    for (let j = 0; j < ny; j++) {
      const y = y0 + j * hv, rows = vs.map(R => rowField(R, y).slice());
      if (ST.round) {
        for (let i = 0; i < nx; i++) fR[i] = frontV ? runAt(frontV, y, frontV.cr > 0 ? xs[i] : -xs[i]) : null;
        for (let k = 0; k < nz; k++) sR[k] = sideV ? runAt(sideV, y, -sideV.sr > 0 ? zs[k] : -zs[k]) : null;
      }
      for (let i = 0; i < nx; i++) {
        const x = xs[i], fr = fR[i];
        for (let k = 0; k < nz; k++) {
          const z = zs[k]; let f = 1e9;
          for (let q = 0; q < vs.length; q++) { const R = vs[q], v = sample(R, rows[q], x * R.cr - z * R.sr); if (v < f) f = v; }
          if (ST.round && f > 0) {
            let rx, cx, rz, cz; const sr = sR[k];
            if (frontV) { if (!fr) { f = Math.min(f, -hv); } else { rx = fr.rad; cx = frontV.cr > 0 ? fr.cen : -fr.cen; } }
            if (sideV) { if (!sr) { f = Math.min(f, -hv); } else { rz = sr.rad; cz = -sideV.sr > 0 ? sr.cen : -sr.cen; } }
            if (f > 0) {
              if (rx === undefined) { rx = rz * .8; cx = 0; }
              if (rz === undefined) { rz = rx * (fr && fr.limb ? 1 : .75); cz = 0; }
              else if (fr && fr.limb) rz = Math.min(rz, rx * 1.2);
              const ex = (x - cx) / rx, ez = (z - cz) / rz, fe = (1 - Math.sqrt(ex * ex + ez * ez)) * Math.min(rx, rz);
              if (fe < f) f = fe;
            }
          }
          F[(k * ny + j) * nx + i] = f;
        }
      }
    }
    blur3(F, nx, ny, nz); blur3(F, nx, ny, nz);
    const mesh = surfaceNets(F, nx, ny, nz, hv, x0, y0, z0);
    if (!mesh.Q.length) { toast('No body came out. Check that each view has an outline and the same height.'); return null; }
    taubin(mesh.P, mesh.Q, 16);
    const geo = quadGeometry(mesh.P, mesh.Q);
    let o = hullObj();
    if (o) { C.pushHistory('Rebuild body from images'); const old = o.geometry; o.geometry = geo; if (old) old.dispose(); delete o.userData.sc; o.userData.modSig = null; o.visible = true; C.drawScene(); }
    else { o = C.add('Import', { geo, name: 'Body from images', p: [0, 0, 0], quiet: true, color: '#9db7d6' }); o.userData.pjRefHull = 1; C.drawScene(); }
    try { if (window.PJRetopo && window.PJRetopo.isActive() && window.PJRetopo.useRef) window.PJRetopo.useRef(o); } catch (e) { /* topology optional */ }
    const ms = Math.round(performance.now() - t0);
    lastHull = { quads: mesh.Q.length / 4, ms, views: vs.length, voxel: hv };
    toast('Body from ' + vs.length + (vs.length === 1 ? ' view' : ' views') + ': ' + (mesh.Q.length / 4).toLocaleString() + ' quads in ' + ms + ' ms. Draw your topology on it.');
    paint();
    return o;
  }
  let lastHull = null;
  function quadGeometry(P, Q) {
    const I = new Uint32Array(Q.length / 4 * 6), d2 = (a, b) => (P[3 * a] - P[3 * b]) ** 2 + (P[3 * a + 1] - P[3 * b + 1]) ** 2 + (P[3 * a + 2] - P[3 * b + 2]) ** 2;
    for (let q = 0, o = 0; q < Q.length; q += 4, o += 6) {
      const a = Q[q], b = Q[q + 1], c = Q[q + 2], d = Q[q + 3];
      if (d2(a, c) <= d2(b, d)) I.set([a, b, c, a, c, d], o); else I.set([b, c, d, b, d, a], o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  /* ---------- silhouette match ---------- */
  function topoMesh() {
    const O = C.objs.filter(o => o.geometry && o.geometry.userData && o.geometry.userData.pjRetopo);
    let st = null; try { st = window.PJRetopo && window.PJRetopo.state(); } catch (e) { /* none */ }
    return (st && st.target && O.find(o => o.name === st.target)) || O[O.length - 1] || null;
  }
  function worldTris(o) {
    const g = o.geometry, p = g.attributes.position, idx = g.index ? g.index.array : null, cnt = idx ? g.index.count : p.count, T = new Float32Array(Math.floor(cnt / 3) * 9), v = new V3();
    o.updateMatrixWorld(true);
    for (let t = 0, k = 0; t + 2 < cnt; t += 3) for (let q = 0; q < 3; q++) { v.fromBufferAttribute(p, idx ? idx[t + q] : t + q).applyMatrix4(o.matrixWorld); T[k++] = v.x; T[k++] = v.y; T[k++] = v.z; }
    return T;
  }
  let mcv = null;
  function matchView(R, T) {
    const k = Math.min(1, 360 / R.mh), W = Math.max(8, Math.round(R.mw * k)), H = Math.max(8, Math.round(R.mh * k));
    if (!mcv) mcv = canvasOf(W, H); if (mcv.width !== W || mcv.height !== H) { mcv.width = W; mcv.height = H; }
    const x = mcv.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, W, H); x.fillStyle = '#fff';
    const c = R.rec.calib, mpp = mppOf(R), fs = R.rec.flip ? -1 : 1, cr = Math.cos(R.rec.th), sr = Math.sin(R.rec.th), s = R.ps * k;
    const px = (i) => (c.cx + fs * (T[i] * cr - T[i + 2] * sr) / mpp) * s, py = i => (c.floor - T[i + 1] / mpp) * s;
    x.beginPath(); let n = 0;
    for (let b = 0; b < T.length; b += 9) {
      const ax = px(b), ay = py(b), bx = px(b + 3), by = py(b + 3), cx = px(b + 6), cy = py(b + 6);
      const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(cross) < 1e-9) continue;
      x.moveTo(ax, ay); if (cross > 0) { x.lineTo(bx, by); x.lineTo(cx, cy); } else { x.lineTo(cx, cy); x.lineTo(bx, by); } x.closePath();
      if (++n % 3000 === 0) { x.fill(); x.beginPath(); }
    }
    x.fill();
    const im = x.getImageData(0, 0, W, H).data, D = new Uint8Array(W * H); let inter = 0, uni = 0, exc = 0, mis = 0;
    for (let yy = 0; yy < H; yy++) {
      const my = Math.min(R.mh - 1, Math.floor((yy + .5) / k)) * R.mw;
      for (let xx = 0; xx < W; xx++) {
        const a = im[4 * (yy * W + xx) + 3] > 127, b = R.mask[my + Math.min(R.mw - 1, Math.floor((xx + .5) / k))] === 1;
        if (a && b) inter++; if (a || b) uni++;
        if (a && !b) { exc++; D[yy * W + xx] = 1; } else if (b && !a) { mis++; D[yy * W + xx] = 2; }
      }
    }
    return { iou: uni ? inter / uni : 0, W, H, D, exc: exc / Math.max(1, uni), mis: mis / Math.max(1, uni) };
  }
  let lastMatch = null;
  function matchAll() {
    const o = topoMesh();
    if (!o || !views.some(R => R.ready)) { views.forEach(R => { R.match = null; }); lastMatch = null; if (ST.diff) repaintAll(); paint(); return null; }
    const T = worldTris(o), out = {};
    views.forEach(R => { if (R.ready && R.rec.calib) { R.match = matchView(R, T); out[R.rec.id] = { kind: R.rec.kind, iou: R.match.iou, wider: R.match.exc, narrower: R.match.mis }; } });
    lastMatch = { mesh: o.name, views: out };
    if (ST.diff) views.forEach(paintTexture);
    paint();
    return lastMatch;
  }
  /* for tests and scripts: the match of any mesh object against every outline, without touching the panel */
  function matchObject(o) {
    const T = worldTris(o), out = {};
    views.forEach(R => { if (R.ready && R.rec.calib) { const m = matchView(R, T); out[R.rec.kind + ':' + R.rec.id.slice(-4)] = { iou: +m.iou.toFixed(4), wider: +m.exc.toFixed(4), narrower: +m.mis.toFixed(4) }; } });
    return out;
  }
  let mT = 0;
  function scheduleMatch() { clearTimeout(mT); mT = setTimeout(() => { try { if (ST.live) matchAll(); } catch (e) { console.warn('pj-refimages match', e); } }, 250); }
  addEventListener('pjretopo:change', scheduleMatch);

  /* ---------- panel ---------- */
  let panel = null, strip = null, picker = null;
  const ICON = {
    img: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5.5-5.5 4 4 2.5-2.5 4 4"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    look: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/><circle cx="12" cy="12" r="2.5"/>',
    edit: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
    del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    body: '<circle cx="12" cy="5" r="2.3"/><path d="M8 21l1-8-3-4 3-1.5h6L18 9l-3 4 1 8"/>'
  };
  const ic = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>';
  function buildPanel() {
    if (panel) return panel;
    panel = document.createElement('section'); panel.id = 'pjRefImg'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Reference images');
    const seg = (k, opts) => '<div class="ri-seg" role="group" data-ri-seg="' + k + '">' + opts.map(([v, l]) => '<button type="button" data-v="' + v + '">' + l + '</button>').join('') + '</div>';
    panel.innerHTML =
      '<header class="ri-head"><b>Reference images</b><button type="button" class="ri-x" aria-label="Close reference images">×</button></header>' +
      '<div class="ri-body">' +
      '<div class="ri-g ri-presets" data-g="presets"><small>Study presets</small><div class="ri-pcards">' + PRESETS.map(P => '<button type="button" class="ri-pcard" data-preset="' + P.id + '" aria-label="Use the ' + P.name + ' preset"><img src="' + P.src + '" alt="" loading="lazy" decoding="async"><b>' + P.name + '</b><span>' + P.tag + '</span></button>').join('') + '</div>' +
      '<p class="ri-note">Front, side and back sheets to model from. Each loads at its design height with the outlines cut out. <a href="./docs/references/" target="_blank" rel="noopener">How to model from references</a> · <a href="./docs/topology/" target="_blank" rel="noopener">Topology guide</a></p></div>' +
      '<div class="ri-add"><label class="ri-btn ri-pri"><input type="file" accept="image/*" multiple>' + ic('img') + '<span>Add images</span></label><button type="button" class="ri-btn" data-ri="board">From board</button></div>' +
      '<div class="ri-pick" hidden></div>' +
      '<p class="ri-empty">Add a front, side and back picture, or one turnaround sheet. Each is cut out, split into views and stood up in the scene. Then build a body from them and draw your topology on it.</p>' +
      '<label class="ri-height"><span>Height of the figure</span><span class="ri-hin"><input type="number" inputmode="decimal" min="0.05" max="100" step="0.01" data-ri="height" aria-label="Height in metres"> m</span></label>' +
      '<div class="ri-views"></div>' +
      '<div class="ri-g" data-g="look"><small>Look</small><div class="ri-looks"></div></div>' +
      '<div class="ri-g" data-g="show"><small>Show</small>' + seg('place', [['behind', 'Behind'], ['over', 'Over']]) + seg('style', [['photo', 'Photo'], ['shape', 'Shape'], ['outline', 'Outline']]) +
      '<div class="ri-row"><button type="button" data-ri="outline">Outline</button><button type="button" data-ri="fade" title="Show each picture only when the view lines up with it">Fade</button><button type="button" data-ri="paper" title="Show the paper of a pencil sketch (off: only the strokes)">Paper</button></div></div>' +
      '<div class="ri-g" data-g="body"><small>Body from images</small>' + seg('detail', [['0', 'Light'], ['1', 'Medium'], ['2', 'Fine']]) +
      '<div class="ri-row"><button type="button" data-ri="round" title="Round cross-sections where front and side meet">Round</button><button type="button" class="ri-pri" data-ri="hull">' + ic('body') + '<span>Build body</span></button></div><p class="ri-note" data-ri-o="hull"></p></div>' +
      '<div class="ri-g" data-g="match"><small>Match</small><div class="ri-chips"></div><div class="ri-row"><button type="button" data-ri="diff">Show difference</button><button type="button" data-ri="match">Check now</button></div><p class="ri-note" data-ri-o="match"></p></div>' +
      '</div>';
    panel.querySelector('.ri-x').onclick = close;
    panel.querySelector('input[type=file]').addEventListener('change', e => { const f = e.target.files; addFiles(f).finally(() => { e.target.value = ''; }); });
    panel.addEventListener('click', onPanelClick);
    panel.addEventListener('input', onPanelInput);
    panel.addEventListener('change', onPanelChange);
    const host = $('#main') || document.body; host.append(panel);
    return panel;
  }
  function onPanelClick(e) {
    const b = e.target.closest('button'); if (!b || !panel.contains(b)) return;
    const segEl = b.closest('[data-ri-seg]');
    if (segEl) {
      const k = segEl.dataset.riSeg, v = b.dataset.v;
      if (k === 'detail') ST.detail = +v; else ST[k] = v;
      saveS(); if (k !== 'detail') repaintAll(); paint(); return;
    }
    if (b.dataset.preset) { loadPreset(b.dataset.preset); return; }
    const card = b.closest('.ri-card'), R = card && views.find(x => x.rec.id === card.dataset.id), a = b.dataset.ri, v = b.dataset.riV;
    if (R && v) {
      if (v === 'show') { R.rec.show = !R.rec.show; save(R); }
      else if (v === 'look') look(R);
      else if (v === 'edit') openEditor(R);
      else if (v === 'del') { removeView(R); toast('Image removed'); return; }
      else if (v === 'body') { R.rec.hull = !R.rec.hull; save(R); }
      paint(); return;
    }
    if (a === 'board') { togglePicker(); return; }
    if (a === 'outline' || a === 'fade' || a === 'round' || a === 'diff' || a === 'paper') { ST[a] = !ST[a]; saveS(); if (a === 'outline' || a === 'diff' || a === 'paper') { if (a === 'diff' && ST.diff) matchAll(); repaintAll(); } paint(); return; }
    if (a === 'hull') { b.disabled = true; setTimeout(() => { try { buildHull(); } finally { b.disabled = false; paint(); } }, 30); return; }
    if (a === 'match') { const r = matchAll(); if (!r) toast(topoMesh() ? 'Add an image first' : 'Draw some topology first: the match compares it with the outlines'); return; }
    const lk = b.dataset.look;
    if (lk === 'free') lookFree(); else if (lk) look(views.find(x => x.rec.id === lk));
  }
  function onPanelInput(e) {
    const t = e.target, card = t.closest('.ri-card'), R = card && views.find(x => x.rec.id === card.dataset.id);
    if (R && t.dataset.riV === 'op') { R.rec.opacity = clamp(+t.value, 0, 1); }
    else if (R && t.dataset.riV === 'ang') { R.rec.th = clamp(+t.value, -180, 180) * PI / 180; placePlane(R); const o = card.querySelector('[data-ri-o=ang]'); if (o) o.textContent = Math.round(+t.value) + '°'; }
    else if (t.dataset.ri === 'height') { const v = parseFloat(t.value); if (Number.isFinite(v) && v >= .05 && v <= 100) { ST.height = v; saveS(); views.forEach(placePlane); } }
  }
  function onPanelChange(e) {
    const t = e.target, card = t.closest('.ri-card'), R = card && views.find(x => x.rec.id === card.dataset.id);
    if (R && t.dataset.riV === 'kind') { setKind(R, t.value); paint(); scheduleMatch(); return; }
    if (R && (t.dataset.riV === 'op' || t.dataset.riV === 'ang')) { save(R); scheduleMatch(); return; }
    if (t.dataset.ri === 'height') { paint(); scheduleMatch(); toast('Height ' + ST.height.toFixed(2) + ' m: every view is scaled to it'); }
  }
  function thumb(R, cv) {
    const x = cv.getContext('2d'), W = cv.width, H = cv.height; x.clearRect(0, 0, W, H);
    if (!R.img) return;
    const s = Math.min(W / R.rec.w, H / R.rec.h), w = R.rec.w * s, h = R.rec.h * s; x.drawImage(R.img, (W - w) / 2, (H - h) / 2, w, h);
    const c = R.rec.calib; if (!c) return;
    x.lineWidth = 1.5; x.strokeStyle = '#ff9152'; x.beginPath(); x.moveTo(0, (H - h) / 2 + c.top * s); x.lineTo(W, (H - h) / 2 + c.top * s); x.stroke();
    x.strokeStyle = '#5aa8ff'; x.beginPath(); x.moveTo(0, (H - h) / 2 + c.floor * s); x.lineTo(W, (H - h) / 2 + c.floor * s); x.stroke();
  }
  function paint() {
    paintStrip();
    if (!panel || panel.hidden) return;
    const has = views.length > 0;
    panel.querySelector('.ri-empty').hidden = has;
    ['look', 'show', 'body', 'match'].forEach(g => { panel.querySelector('[data-g=' + g + ']').hidden = !has; });
    panel.querySelector('.ri-height').hidden = !has;
    const hin = panel.querySelector('[data-ri=height]'); if (document.activeElement !== hin) hin.value = ST.height.toFixed(2);
    const list = panel.querySelector('.ri-views'), keep = new Map([...list.children].map(c => [c.dataset.id, c]));
    views.forEach(R => {
      let c = keep.get(R.rec.id);
      if (!c) {
        c = document.createElement('div'); c.className = 'ri-card'; c.dataset.id = R.rec.id;
        c.innerHTML = '<canvas class="ri-thumb" width="72" height="104" aria-hidden="true"></canvas><div class="ri-meta">' +
          '<div class="ri-top"><select data-ri-v="kind" aria-label="Which view">' + Object.entries(KINDS).map(([k, v]) => '<option value="' + k + '">' + v[0] + '</option>').join('') + '</select><span class="ri-name"></span></div>' +
          '<label class="ri-ang"><span>Angle <output data-ri-o="ang"></output></span><input type="range" min="-180" max="180" step="1" data-ri-v="ang" aria-label="View angle"></label>' +
          '<label><span>Opacity</span><input type="range" min="0" max="1" step="0.05" data-ri-v="op" aria-label="Opacity"></label>' +
          '<div class="ri-acts"><button type="button" data-ri-v="show" title="Show or hide">' + ic('eye') + '</button><button type="button" data-ri-v="look" title="Look down this view">' + ic('look') + '</button><button type="button" data-ri-v="edit" title="Height lines and outline">' + ic('edit') + '</button><button type="button" data-ri-v="body" title="Use this outline for the body">' + ic('body') + '</button><button type="button" data-ri-v="del" title="Remove">' + ic('del') + '</button></div>' +
          '<small class="ri-info"></small></div>';
      }
      list.append(c); keep.delete(R.rec.id);
      c.querySelector('[data-ri-v=kind]').value = R.rec.kind; c.querySelector('.ri-name').textContent = R.rec.name;
      const ang = c.querySelector('.ri-ang'); ang.hidden = AXIS(R.rec.kind);
      const deg = Math.round(R.rec.th * 180 / PI); ang.querySelector('input').value = deg; ang.querySelector('output').textContent = deg + '°';
      const op = c.querySelector('[data-ri-v=op]'); if (document.activeElement !== op) op.value = R.rec.opacity;
      c.querySelector('[data-ri-v=show]').setAttribute('aria-pressed', String(!!R.rec.show));
      c.querySelector('[data-ri-v=body]').setAttribute('aria-pressed', String(!!R.rec.hull));
      const mm = R.match ? ' · match ' + Math.round(R.match.iou * 100) + '%' : '', mpp = R.rec.calib ? mppOf(R) : 0;
      c.querySelector('.ri-info').textContent = R.ready ? (R.rec.calib.floor - R.rec.calib.top).toFixed(0) + ' px = ' + ST.height.toFixed(2) + ' m (' + (mpp * 1000).toFixed(2) + ' mm/px)' + mm : 'No outline found: tap Edit';
      thumb(R, c.querySelector('canvas'));
    });
    keep.forEach(c => c.remove());
    const looks = panel.querySelector('.ri-looks');
    looks.innerHTML = views.map(R => '<button type="button" data-look="' + R.rec.id + '">' + esc(KINDS[R.rec.kind][0]) + '</button>').join('') + '<button type="button" data-look="free">Free</button>';
    panel.querySelectorAll('[data-ri-seg]').forEach(s => { const k = s.dataset.riSeg, cur = String(ST[k]); s.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === cur))); });
    ['outline', 'fade', 'round', 'diff', 'paper'].forEach(k => panel.querySelector('[data-ri=' + k + ']').setAttribute('aria-pressed', String(!!ST[k])));
    const h = hullObj(), hn = panel.querySelector('[data-ri-o=hull]');
    hn.textContent = lastHull ? lastHull.quads.toLocaleString() + ' quads from ' + lastHull.views + (lastHull.views === 1 ? ' view' : ' views') + ', ' + (lastHull.voxel * 100).toFixed(1) + ' cm voxels, ' + lastHull.ms + ' ms. Rebuild after changing a view.' : h ? 'A body is in the scene. Rebuild after changing a view.' : 'Builds a body to draw on from the outlines marked Body. A guess between views, not the final shape.';
    const chips = panel.querySelector('.ri-chips'), mn = panel.querySelector('[data-ri-o=match]');
    chips.innerHTML = views.filter(R => R.match).map(R => { const p = Math.round(R.match.iou * 100); return '<span class="ri-chip' + (p >= 95 ? ' ok' : p >= 88 ? ' mid' : ' low') + '">' + esc(KINDS[R.rec.kind][2]) + ' ' + p + '%</span>'; }).join('');
    mn.textContent = lastMatch ? 'Your topology mesh against each outline (100% is a perfect fit). Red: wider than the art. Blue: narrower.' : 'Compares your topology mesh with each outline as you draw.';
  }
  async function togglePicker() {
    const pk = panel.querySelector('.ri-pick');
    if (!pk.hidden) { pk.hidden = true; pk.innerHTML = ''; return; }
    let list = [];
    try {
      list = await new Promise((res, rej) => {
        const r = indexedDB.open('pj-refs'); r.onerror = () => rej(r.error);
        r.onupgradeneeded = () => { try { r.transaction.abort(); } catch (e) { /* none */ } res([]); };
        r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('r')) { d.close(); res([]); return; } const q = d.transaction('r', 'readonly').objectStore('r').getAll(); q.onsuccess = () => { d.close(); res(q.result || []); }; q.onerror = () => { d.close(); rej(q.error); }; };
      });
    } catch (e) { list = []; }
    list = list.filter(r => r && typeof r.img === 'string' && r.img.startsWith('data:image')).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 40);
    if (!list.length) { toast('The Reference Board is empty. Add images there, or use Add images.'); return; }
    pk.hidden = false; pk.innerHTML = '<small>Tap a board image to use it</small><div class="ri-pgrid"></div>';
    const gridEl = pk.querySelector('.ri-pgrid');
    list.forEach(r => {
      const b = document.createElement('button'); b.type = 'button'; b.title = r.title || 'Board image';
      const im = new Image(); im.alt = ''; im.src = r.img; b.append(im);
      b.onclick = async () => { pk.hidden = true; pk.innerHTML = ''; try { const blob = await (await fetch(r.img)).blob(); const f = new File([blob], (r.title || 'Board image') + '.jpg', { type: blob.type || 'image/jpeg' }); addFiles([f]); } catch (e) { toast('That board image could not be read'); } };
      gridEl.append(b);
    });
  }
  function open() { buildPanel(); panel.hidden = false; B.classList.add('pj-refimg-open'); const c = $('[data-vpref]'); if (c) c.setAttribute('aria-pressed', 'true'); paint(); }
  function close() { if (panel) panel.hidden = true; B.classList.remove('pj-refimg-open'); const c = $('[data-vpref]'); if (c) c.setAttribute('aria-pressed', 'false'); paintStrip(); }
  const toggle = () => (panel && !panel.hidden ? close() : open());

  /* the strip of view buttons on the viewport, in Topology */
  function paintStrip() {
    const want = views.length > 0 && B.dataset.ws !== 'Render' && !B.classList.contains('pj-refedit-open');
    if (!strip && !want) return;
    if (!strip) {
      strip = document.createElement('div'); strip.id = 'pjRefStrip'; strip.setAttribute('role', 'toolbar'); strip.setAttribute('aria-label', 'Reference views');
      strip.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.look === 'free') lookFree(); else if (b.dataset.look === 'panel') toggle(); else look(views.find(x => x.rec.id === b.dataset.look)); });
      ($('#main') || document.body).append(strip);
    }
    strip.hidden = !want; if (!want) return;
    const th = C.orb.th, ph = C.orb.ph, sh = (a, b) => Math.abs(((b - a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI);
    const sig = views.map(R => R.rec.id + R.rec.kind).join('|');
    if (strip.dataset.sig !== sig) {
      strip.dataset.sig = sig;
      strip.innerHTML = views.map(R => '<button type="button" data-look="' + R.rec.id + '" title="' + esc(KINDS[R.rec.kind][0]) + ' view">' + esc(KINDS[R.rec.kind][0]) + '</button>').join('') + '<button type="button" data-look="free" title="Free view">3D view</button><button type="button" data-look="panel" title="Reference images" aria-label="Pictures: open reference images">' + ic('img') + '<span>Pictures</span></button>';
    }
    strip.querySelectorAll('[data-look]').forEach(b => { const R = views.find(x => x.rec.id === b.dataset.look); b.setAttribute('aria-pressed', String(!!R && Math.abs(ph - PI / 2) < .05 && sh(th, R.rec.th) < .05)); });
  }
  setInterval(() => { if (views.length || (strip && !strip.hidden)) paintStrip(); if (views.length && inkTheme !== null && inkTheme !== lightViewport()) repaintAll(); }, 500);
  new MutationObserver(paintStrip).observe(B, { attributes: true, attributeFilter: ['class', 'data-ws'] });

  /* a "Refs" button in the viewport bar, in every workspace: box modelling over references in Edit mode needs them as much as Topology does */
  function addChip() {
    const bar = $('#viewportControls'); if (!bar || bar.querySelector('[data-vpref]')) return;
    const g = document.createElement('div'); g.className = 'vp-group'; g.setAttribute('aria-label', 'References');
    g.innerHTML = '<button type="button" data-vpref aria-pressed="false" title="Reference images: presets, your own pictures, body from images">Refs</button>';
    g.firstChild.addEventListener('click', toggle); bar.append(g);
  }
  addChip(); addEventListener('load', () => setTimeout(addChip, 700));

  /* ---------- editor: height lines, middle, outline ---------- */
  let ED = null, edEl = null;
  function buildEditor() {
    if (edEl) return edEl;
    edEl = document.createElement('div'); edEl.id = 'pjRefEdit'; edEl.hidden = true; edEl.setAttribute('role', 'dialog'); edEl.setAttribute('aria-label', 'Edit reference image');
    edEl.innerHTML = '<canvas aria-label="Reference image with height lines"></canvas>' +
      '<div class="re-tip">Drag the orange line to the top of the figure, the blue line to the soles, the green line through the middle. Pinch or scroll to zoom.</div>' +
      '<div class="re-bar">' +
      '<div class="ri-seg" data-re-seg="mode"><button type="button" data-v="lines">Lines</button><button type="button" data-v="add">Paint in</button><button type="button" data-v="erase">Paint out</button></div>' +
      '<label><span>Brush <output data-re-o="brush"></output></span><input type="range" min="2" max="80" step="1" data-re="brush"></label>' +
      '<div class="ri-seg" data-re-seg="cut"><button type="button" data-v="auto">Auto cut</button><button type="button" data-v="photo">Photo</button><button type="button" data-v="sketch">Sketch</button></div>' +
      '<label><span>Background <output data-re-o="tol"></output></span><input type="range" min="4" max="140" step="1" data-re="tol"></label>' +
      '<label><span>Line darkness <output data-re-o="line"></output></span><input type="range" min="30" max="200" step="1" data-re="line"></label>' +
      '<label><span>Clean <output data-re-o="clean"></output></span><input type="range" min="0" max="6" step="1" data-re="clean"></label>' +
      '<label><span>Fill holes <output data-re-o="holes"></output></span><input type="range" min="0" max="1" step="0.002" data-re="holes"></label>' +
      '<div class="re-row"><button type="button" data-re="recut">Cut again</button><button type="button" data-re="auto">Auto lines</button><button type="button" data-re="flip">Flip</button></div>' +
      '<div class="re-row"><button type="button" data-re="cancel">Cancel</button><button type="button" class="ri-pri" data-re="done">Done</button></div>' +
      '</div>';
    document.body.append(edEl);
    const cv = edEl.querySelector('canvas');
    edEl.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !ED) return;
      const sg = b.closest('[data-re-seg]'); if (sg) { if (sg.dataset.reSeg === 'cut') { ED.mp.sketch = b.dataset.v === 'auto' ? 'auto' : b.dataset.v === 'sketch'; edRecut(); edPaintUI(); } else { ED.mode = b.dataset.v; edPaintUI(); } return; }
      const a = b.dataset.re;
      if (a === 'recut') { edRecut(); }
      else if (a === 'auto') { const R = ED.R, keep = R.mask; R.mask = ED.mask; R.bb = bbox(ED.mask, R.mw, R.mh); ED.calib = autoCalib(R); R.mask = keep; R.bb = bbox(keep, R.mw, R.mh); edDraw(); }
      else if (a === 'flip') { ED.flip = !ED.flip; edPaintUI(); toast(ED.flip ? 'Flipped: the picture is mirrored in 3D' : 'Not flipped'); }
      else if (a === 'cancel') closeEditor(false);
      else if (a === 'done') closeEditor(true);
    });
    edEl.addEventListener('input', e => {
      const t = e.target, k = t.dataset.re; if (!k || !ED) return;
      const v = parseFloat(t.value); if (!Number.isFinite(v)) return;
      if (k === 'brush') ED.brush = v; else { ED.mp[k] = v; clearTimeout(ED.rt); ED.rt = setTimeout(edRecut, 180); }
      edPaintUI();
    });
    cv.addEventListener('pointerdown', edDown); cv.addEventListener('pointermove', edMove); cv.addEventListener('pointerup', edUp); cv.addEventListener('pointercancel', edUp);
    cv.addEventListener('wheel', e => { if (!ED) return; e.preventDefault(); edZoom(e.offsetX * ED.dpr, e.offsetY * ED.dpr, Math.exp(-e.deltaY * .0015)); }, { passive: false });
    addEventListener('resize', () => { if (ED) { edFit(false); edDraw(); } });
    addEventListener('keydown', e => { if (!ED) return; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeEditor(false); } }, true);
    return edEl;
  }
  function openEditor(R) {
    if (!R || !R.img) return;
    buildEditor();
    ED = { R, calib: Object.assign({}, R.rec.calib || autoCalib(R)), mask: R.mask.slice(), mp: Object.assign(defaultMP(), R.rec.mp || {}), flip: !!R.rec.flip, mode: 'lines', brush: 18, painted: false, recut: false, ptr: new Map(), drag: null, s: 1, tx: 0, ty: 0, dpr: Math.min(2, devicePixelRatio || 1) };
    edEl.hidden = false; B.classList.add('pj-refedit-open');
    edMaskCanvas(); edFit(true); edPaintUI(); edDraw();
  }
  function closeEditor(apply) {
    if (!ED) return;
    const R = ED.R, e = ED; ED = null; edEl.hidden = true; B.classList.remove('pj-refedit-open');
    if (!apply) return;
    R.rec.calib = e.calib; R.rec.mp = e.mp; R.rec.flip = e.flip; R.mask = e.mask; R.bgLum = R.bgLum || 235;
    derive(R);
    const done = blob => { R.rec.mask = blob || null; save(R); };
    if (e.painted) encodeMask(R).then(done); else { R.rec.mask = null; save(R); }
    paintTexture(R); placePlane(R); paint(); scheduleMatch();
    toast(hullObj() ? 'Saved. Rebuild the body to use the new outline.' : 'Saved');
  }
  function edMaskCanvas() {
    const R = ED.R; ED.mc = ED.mc || canvasOf(R.mw, R.mh); if (ED.mc.width !== R.mw || ED.mc.height !== R.mh) { ED.mc.width = R.mw; ED.mc.height = R.mh; }
    const x = ED.mc.getContext('2d'), im = x.createImageData(R.mw, R.mh);
    for (let i = 0; i < ED.mask.length; i++) if (ED.mask[i]) { const o = 4 * i; im.data[o] = 90; im.data[o + 1] = 168; im.data[o + 2] = 255; im.data[o + 3] = 110; }
    x.putImageData(im, 0, 0);
  }
  function edRecut() {
    if (!ED) return;
    const R = ED.R, keep = R.rec.mp; R.rec.mp = ED.mp; ED.mask = cutOut(R); R.rec.mp = keep; ED.painted = false; ED.recut = true; edPaintUI();
    edMaskCanvas(); edDraw();
  }
  function edFit(reset) {
    const cv = edEl.querySelector('canvas'), r = cv.getBoundingClientRect(), d = ED.dpr; cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d));
    if (!reset) return;
    const R = ED.R, s = Math.min(cv.width / R.rec.w, cv.height / R.rec.h) * .92; ED.s = s; ED.tx = (cv.width - R.rec.w * s) / 2; ED.ty = (cv.height - R.rec.h * s) / 2;
  }
  function edZoom(px, py, f) { const s1 = clamp(ED.s * f, .02, 40); f = s1 / ED.s; ED.tx = px - (px - ED.tx) * f; ED.ty = py - (py - ED.ty) * f; ED.s = s1; edDraw(); }
  function edPaintUI() {
    if (!ED) return;
    edEl.querySelectorAll('[data-re-seg=mode] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === ED.mode)));
    const cutNow = ED.mp.sketch === 'auto' || ED.mp.sketch === undefined ? 'auto' : ED.mp.sketch ? 'sketch' : 'photo';
    edEl.querySelectorAll('[data-re-seg=cut] button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === cutNow)));
    const set = (k, v, txt) => { const i = edEl.querySelector('[data-re=' + k + ']'); if (i && document.activeElement !== i) i.value = v; const o = edEl.querySelector('[data-re-o=' + k + ']'); if (o) o.textContent = txt; };
    set('brush', ED.brush, ED.brush + ' px'); set('tol', ED.mp.tol, String(ED.mp.tol)); set('line', ED.mp.line, String(ED.mp.line)); set('clean', ED.mp.clean, String(ED.mp.clean)); set('holes', ED.mp.holes, ED.mp.holes >= .999 ? 'all' : Math.round(ED.mp.holes * 1000) / 10 + '%');
    edEl.querySelector('[data-re=flip]').setAttribute('aria-pressed', String(ED.flip));
    edEl.querySelector('.re-tip').textContent = ED.mode === 'lines' ? 'Drag the orange line to the top of the figure, the blue line to the soles, the green line through the middle. Pinch or scroll to zoom.' : (ED.mode === 'add' ? 'Paint over parts the cut missed. ' : 'Paint over background the cut kept. ') + 'Two fingers move and zoom.';
  }
  function edDraw() {
    if (!ED) return;
    const cv = edEl.querySelector('canvas'), x = cv.getContext('2d'), R = ED.R, s = ED.s, c = ED.calib, d = ED.dpr;
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#121225'; x.fillRect(0, 0, cv.width, cv.height);
    x.setTransform(s, 0, 0, s, ED.tx, ED.ty);
    if (ED.flip) { x.translate(R.rec.w, 0); x.scale(-1, 1); }
    x.drawImage(R.img, 0, 0, R.rec.w, R.rec.h);
    x.imageSmoothingEnabled = false; x.drawImage(ED.mc, 0, 0, R.rec.w, R.rec.h); x.imageSmoothingEnabled = true;
    x.setTransform(1, 0, 0, 1, 0, 0);
    const Y = v => ED.ty + v * s, X = v => ED.tx + (ED.flip ? R.rec.w - v : v) * s;
    const hl = (y, col, txt) => { x.strokeStyle = col; x.lineWidth = 2 * d; x.beginPath(); x.moveTo(0, y); x.lineTo(cv.width, y); x.stroke(); x.fillStyle = col; x.beginPath(); x.arc(cv.width - 26 * d, y, 11 * d, 0, 7); x.fill(); x.font = (600 * 1) + ' ' + 12 * d + 'px system-ui,sans-serif'; x.textBaseline = 'bottom'; x.fillText(txt, 10 * d, y - 4 * d); };
    hl(Y(c.top), '#ff9152', 'Top'); hl(Y(c.floor), '#5aa8ff', 'Floor · ' + ST.height.toFixed(2) + ' m below Top');
    x.strokeStyle = '#3ad18a'; x.setLineDash([6 * d, 5 * d]); x.lineWidth = 2 * d; x.beginPath(); x.moveTo(X(c.cx), 0); x.lineTo(X(c.cx), cv.height); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#3ad18a'; x.beginPath(); x.arc(X(c.cx), cv.height - 26 * d, 11 * d, 0, 7); x.fill();
  }
  function edToImg(px, py) { const R = ED.R; let u = (px - ED.tx) / ED.s; if (ED.flip) u = R.rec.w - u; return [u, (py - ED.ty) / ED.s]; }
  function edDown(e) {
    if (!ED) return; e.preventDefault();
    const cv = e.currentTarget; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
    const d = ED.dpr, px = e.offsetX * d, py = e.offsetY * d;
    ED.ptr.set(e.pointerId, { x: px, y: py });
    if (ED.ptr.size === 2) { ED.drag = { kind: 'pinch', ...pinchOf() }; return; }
    if (ED.ptr.size > 2) return;
    if (e.pointerType === 'mouse' && e.button !== 0) { ED.drag = { kind: 'pan', x: px, y: py }; return; }
    if (ED.mode === 'lines') {
      const tol = (e.pointerType === 'mouse' ? 9 : 20) * d, c = ED.calib, R = ED.R, Y = v => ED.ty + v * ED.s, X = v => ED.tx + (ED.flip ? R.rec.w - v : v) * ED.s;
      const cand = [['top', Math.abs(py - Y(c.top))], ['floor', Math.abs(py - Y(c.floor))], ['cx', Math.abs(px - X(c.cx))]].filter(a => a[1] <= tol).sort((a, b) => a[1] - b[1]);
      ED.drag = cand.length ? { kind: cand[0][0] } : { kind: 'pan', x: px, y: py };
    } else { ED.drag = { kind: 'paint' }; edPaint(px, py); }
  }
  function pinchOf() { const [a, b] = [...ED.ptr.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; }
  function edMove(e) {
    if (!ED || !ED.ptr.has(e.pointerId)) return; e.preventDefault();
    const d = ED.dpr, px = e.offsetX * d, py = e.offsetY * d; ED.ptr.set(e.pointerId, { x: px, y: py });
    const g = ED.drag; if (!g) return;
    if (g.kind === 'pinch' && ED.ptr.size === 2) { const p = pinchOf(); ED.tx += p.cx - g.cx; ED.ty += p.cy - g.cy; edZoom(p.cx, p.cy, p.d / g.d); Object.assign(g, p); return; }
    if (g.kind === 'pan') { ED.tx += px - g.x; ED.ty += py - g.y; g.x = px; g.y = py; edDraw(); return; }
    const [u, v] = edToImg(px, py), R = ED.R, c = ED.calib;
    if (g.kind === 'top') c.top = clamp(v, 0, c.floor - 4); else if (g.kind === 'floor') c.floor = clamp(v, c.top + 4, R.rec.h * 1.5); else if (g.kind === 'cx') c.cx = clamp(u, -R.rec.w, R.rec.w * 2);
    else if (g.kind === 'paint') edPaint(px, py);
    edDraw();
  }
  function edUp(e) { if (!ED) return; ED.ptr.delete(e.pointerId); if (ED.ptr.size === 0) ED.drag = null; else if (ED.drag && ED.drag.kind === 'pinch') ED.drag = { kind: 'pan', ...[...ED.ptr.values()][0] }; }
  function edPaint(px, py) {
    const R = ED.R, [u, v] = edToImg(px, py), cx = u * R.ps, cy = v * R.ps, rad = Math.max(1, ED.brush * ED.dpr / ED.s * R.ps), val = ED.mode === 'add' ? 1 : 0;
    const x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(R.mw - 1, Math.ceil(cx + rad)), y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(R.mh - 1, Math.ceil(cy + rad));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= rad * rad) ED.mask[y * R.mw + x] = val;
    ED.painted = true; edMaskCanvas();
  }

  /* ---------- styles ---------- */
  if (!document.getElementById('pj-refimg-css')) {
    const st = document.createElement('style'); st.id = 'pj-refimg-css';
    st.textContent = [
      '#pjRefImg{position:absolute;right:56px;top:8px;z-index:8;width:min(330px,calc(100% - 72px));max-height:calc(100% - 16px);display:flex;flex-direction:column;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--ink);font-size:12px;box-shadow:0 10px 34px #0006;overflow:hidden}',
      '#pjRefImg[hidden],#pjRefStrip[hidden],#pjRefEdit[hidden]{display:none!important}',
      '#pjRefImg .ri-head{display:flex;align-items:center;gap:8px;padding:8px 8px 6px 12px;border-bottom:1px solid var(--line)}',
      '#pjRefImg .ri-head b{flex:1;font-size:13px}',
      '#pjRefImg .ri-x{width:40px;height:40px;border:0;border-radius:10px;background:transparent;color:var(--ink);font-size:22px;line-height:1;cursor:pointer}',
      '#pjRefImg .ri-body{display:flex;flex-direction:column;gap:8px;padding:8px;overflow:auto;overscroll-behavior:contain}',
      '#pjRefImg button,#pjRefEdit button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:38px;padding:0 10px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}',
      '#pjRefImg button[aria-pressed=true],#pjRefImg .ri-pri,#pjRefEdit button[aria-pressed=true],#pjRefEdit .ri-pri{background:var(--acc);color:var(--accink);border-color:transparent}',
      '#pjRefImg button:disabled{opacity:.5}',
      '#pjRefImg svg,#pjRefStrip svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}',
      '#pjRefImg .ri-pcards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
      '#pjRefImg .ri-pcard{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:2px;padding:4px;min-height:0;height:auto;text-align:left;white-space:normal}',
      '#pjRefImg .ri-pcard img{width:100%;aspect-ratio:16/10;object-fit:cover;object-position:50% 40%;border-radius:6px;background:#0002}',
      '#pjRefImg .ri-pcard b{font-size:12px}#pjRefImg .ri-pcard span{font-size:10px;font-weight:500;color:var(--mut);line-height:1.2}',
      '#pjRefImg .ri-note a{color:var(--acc)}',
      '#pjRefImg .ri-add{display:grid;grid-template-columns:1fr 1fr;gap:6px}',
      '#pjRefImg .ri-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font-weight:700;cursor:pointer;overflow:hidden}',
      '#pjRefImg .ri-btn.ri-pri{background:var(--acc);color:var(--accink);border-color:transparent}',
      '#pjRefImg .ri-btn>span{display:inline;color:inherit}',
      '#pjRefImg .ri-btn input{position:absolute;inset:0;opacity:0;cursor:pointer;font-size:0}',
      '#pjRefImg .ri-empty,#pjRefImg .ri-note{margin:0;color:var(--mut);line-height:1.4}',
      '#pjRefImg .ri-height{flex-direction:row;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:10px;background:color-mix(in srgb,var(--ink) 5%,transparent)}',
      '#pjRefImg .ri-hin{display:flex;align-items:center;gap:4px;font-weight:700}',
      '#pjRefImg .ri-hin input{width:78px;min-height:38px;padding:0 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit;font-size:14px;font-weight:700;text-align:right}',
      '#pjRefImg .ri-views{display:flex;flex-direction:column;gap:6px}',
      '#pjRefImg .ri-card{display:grid;grid-template-columns:72px minmax(0,1fr);gap:8px;padding:6px;border-radius:10px;background:color-mix(in srgb,var(--ink) 5%,transparent)}',
      '#pjRefImg .ri-thumb{width:72px;height:104px;border-radius:8px;background:#0003}',
      '#pjRefImg .ri-meta{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '#pjRefImg .ri-top{display:flex;align-items:center;gap:6px;min-width:0}',
      '#pjRefImg select{min-height:36px;max-width:140px;padding:0 6px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit;font-weight:700}',
      '#pjRefImg .ri-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mut)}',
      '#pjRefImg label{display:flex;flex-direction:column;gap:1px;min-width:0}',
      '#pjRefImg label>span{display:flex;justify-content:space-between;color:var(--mut)}',
      '#pjRefImg input[type=range],#pjRefEdit input[type=range]{width:100%;min-width:0;height:26px;margin:0;accent-color:var(--acc)}',
      '#pjRefImg .ri-acts{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}',
      '#pjRefImg .ri-acts button{min-height:40px;padding:0}',
      '#pjRefImg .ri-info{color:var(--mut);font-variant-numeric:tabular-nums;line-height:1.3}',
      '#pjRefImg .ri-g{display:flex;flex-direction:column;gap:6px;padding:8px;border-radius:10px;background:color-mix(in srgb,var(--ink) 5%,transparent)}',
      '#pjRefImg .ri-g[hidden],#pjRefImg .ri-height[hidden],#pjRefImg .ri-empty[hidden],#pjRefImg .ri-ang[hidden],#pjRefImg .ri-pick[hidden]{display:none}',
      '#pjRefImg .ri-g>small,#pjRefImg .ri-pick>small{font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mut)}',
      '#pjRefImg .ri-seg,#pjRefEdit .ri-seg{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}',
      '#pjRefImg .ri-row,#pjRefEdit .re-row{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}',
      '#pjRefImg .ri-looks{display:flex;flex-wrap:wrap;gap:4px}',
      '#pjRefImg .ri-chips{display:flex;flex-wrap:wrap;gap:4px}',
      '#pjRefImg .ri-chip{padding:5px 9px;border-radius:99px;font-weight:700;font-variant-numeric:tabular-nums;background:color-mix(in srgb,var(--ink) 9%,transparent)}',
      '#pjRefImg .ri-chip.ok{background:#17896c;color:#fff}#pjRefImg .ri-chip.mid{background:#c08a1e;color:#fff}#pjRefImg .ri-chip.low{background:#c2414f;color:#fff}',
      '#pjRefImg .ri-pick{display:flex;flex-direction:column;gap:6px}',
      '#pjRefImg .ri-pgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}',
      '#pjRefImg .ri-pgrid button{padding:0;min-height:64px;overflow:hidden}#pjRefImg .ri-pgrid img{width:100%;height:64px;object-fit:cover}',
      '#pjRefStrip{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);z-index:6;display:flex;gap:4px;padding:4px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--panel) 92%,transparent);box-shadow:0 6px 20px #0004;max-width:calc(100% - 20px);overflow-x:auto;touch-action:pan-x}',
      '#pjRefStrip button{min-width:44px;min-height:44px;padding:0 8px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font:inherit;font-size:13px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}',
      '#pjRefStrip button[aria-pressed=true]{background:var(--acc);color:var(--accink);border-color:transparent}',
      '#pjRefEdit{position:fixed;inset:0;z-index:1000;display:grid;grid-template-rows:minmax(0,1fr) auto;background:#121225;color:#f0eefa;font:12px system-ui,sans-serif}',
      '#pjRefEdit canvas{width:100%;height:100%;touch-action:none;display:block}',
      '#pjRefEdit .re-tip{position:absolute;left:10px;right:10px;top:10px;padding:8px 10px;border-radius:10px;background:#0009;line-height:1.35;pointer-events:none}',
      '#pjRefEdit .re-bar{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;padding:10px;padding-bottom:max(10px,env(safe-area-inset-bottom));background:#1d1c36;border-top:1px solid #37345a;max-height:46vh;overflow:auto}',
      '#pjRefEdit button{--line:#37345a;--bg:#26244a;--ink:#f0eefa;--acc:#ff9152;--accink:#24110a}',
      '#pjRefEdit label{display:flex;flex-direction:column;gap:2px}#pjRefEdit label>span{display:flex;justify-content:space-between;color:#a3a0c2}',
      '@media (max-width:760px){',
      ' #pjRefImg{position:fixed;left:0;right:0;top:auto;bottom:0;width:auto;max-height:64dvh;border-radius:16px 16px 0 0;z-index:60;padding-bottom:env(safe-area-inset-bottom)}',
      ' #pjRefStrip{bottom:8px}',
      ' #pjRefEdit .re-bar{grid-template-columns:repeat(2,minmax(0,1fr))}',
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- start: restore saved views ---------- */
  const ready = (async () => {
    const recs = (await dbAll()).filter(r => r && r.blob && r.w && r.h).sort((a, b) => (a.order || 0) - (b.order || 0));
    for (const rec of recs) {
      try { if (!KINDS[rec.kind]) rec.kind = 'other'; const R = { rec }; await prepare(R); views.push(R); }
      catch (e) { console.warn('pj-refimages restore', e); }
    }
    paint();
  })();

  function commands() {
    const topo = f => () => { try { if (window.PJRetopo && !window.PJRetopo.isActive()) window.PJRetopo.enter(); } catch (e) { /* stay */ } setTimeout(f, 0); };
    return [
      ['Reference images…', topo(open)], ['Build body from images', topo(buildHull)], ['Check match with images', () => { const r = matchAll(); if (!r) toast('Draw some topology and add images first'); }],
      ['Free 3D view', lookFree]
    ].concat(views.map(R => ['Look: ' + KINDS[R.rec.kind][0], () => look(R)]));
  }

  window.PJRefImages = Object.freeze({
    open, close, toggle, addFiles, addDrawing, pickDrawing, addSample, drawing: drawingInfo, lookDrawing: () => look(theDrawing()), fitToDrawing, preset: loadPreset, presets: () => PRESETS.map(P => ({ id: P.id, name: P.name, height: P.height })), buildHull, matchAll, look: k => look(typeof k === 'string' ? views.find(R => R.rec.kind === k || R.rec.id === k) : k), lookFree, commands,
    ready: () => ready,
    count: () => views.length,
    settings: () => Object.assign({}, ST),
    set(k, v) { if (!(k in ST)) return false; ST[k] = typeof ST[k] === 'number' ? +v : typeof ST[k] === 'boolean' ? !!v : String(v); saveS(); repaintAll(); paint(); return true; },
    views: () => views.map(R => ({ id: R.rec.id, name: R.rec.name, kind: R.rec.kind, th: R.rec.th, w: R.rec.w, h: R.rec.h, mw: R.mw, mh: R.mh, calib: Object.assign({}, R.rec.calib), ready: !!R.ready, hull: !!R.rec.hull, show: !!R.rec.show, flip: !!R.rec.flip, bb: R.bb ? Object.assign({}, R.bb) : null, tw: R.bb ? torsoWidth(R.mask, R.mw, R.mh, R.bb) : 0, match: R.match ? R.match.iou : null })),
    setView(id, o) { const R = views.find(x => x.rec.id === id); if (!R) return false; if (o.kind) setKind(R, o.kind); if (Number.isFinite(o.th)) R.rec.th = o.th; ['show', 'hull', 'flip'].forEach(k => { if (k in o) R.rec[k] = !!o[k]; }); if (Number.isFinite(o.opacity)) R.rec.opacity = clamp(o.opacity, 0, 1); if (o.calib) Object.assign(R.rec.calib, o.calib); placePlane(R); paintTexture(R); save(R); paint(); return true; },
    remove: id => { const R = views.find(x => x.rec.id === id); return R ? removeView(R) : Promise.resolve(); },
    clear: async () => { for (const R of views.slice()) await removeView(R); },
    hull: () => hullObj(), lastHull: () => lastHull, lastMatch: () => lastMatch, matchObject,
    edit: id => openEditor(views.find(x => x.rec.id === id) || views[0]), closeEditor: ok => closeEditor(!!ok),
    /* plain functions for tests */
    _core: K
  });
})();
