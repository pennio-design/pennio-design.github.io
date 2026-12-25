// Compare an exported GLB against Ajoke's four reference sheets.
//
//   THREE_DIR=/path/to/three/package node check_glb.js <model.glb> <refdir> <outdir>
//
// <refdir> holds front|side|back|q34.jpg (the sheets), the masks written by
// measure_refs.py (<view>-mask.png) and ref_profiles.json. THREE_DIR is a three
// r128 package (build/three.min.js, examples/js/loaders/GLTFLoader.js), the same
// version PJ Studio loads. Rendering is at half the sheet resolution.
//
// For front, side and back the model is rendered orthographically at the sheet's
// own scale (px per metre, floor row, centre column), so a pixel of the model sits
// on the pixel of the sheet it should match. Writes <view>.jpg (sheet | model |
// overlay: red = model only, blue = sheet only) and report.json (IoU, per-cm
// extent errors). The 3/4 sheet's lens is unknown: its yaw is searched and its
// score is for information only.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const [glbPath, refDir, outDir] = process.argv.slice(2);
const THREE_DIR = process.env.THREE_DIR;
if (!glbPath || !refDir || !outDir || !THREE_DIR) {
  console.error('usage: THREE_DIR=<three package> node check_glb.js <model.glb> <refdir> <outdir>');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });
const prof = JSON.parse(fs.readFileSync(path.join(refDir, 'ref_profiles.json'), 'utf8'));
const b64 = (f) => fs.readFileSync(f).toString('base64');

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setContent('<body style="margin:0"></body>');
  await page.addScriptTag({ path: path.join(THREE_DIR, 'build/three.min.js') });
  await page.addScriptTag({ path: path.join(THREE_DIR, 'examples/js/loaders/GLTFLoader.js') });
  const views = {};
  for (const v of ['front', 'side', 'back', 'q34']) {
    views[v] = {
      sheet: 'data:image/jpeg;base64,' + b64(path.join(refDir, v + '.jpg')),
      mask: 'data:image/png;base64,' + b64(path.join(refDir, v + '-mask.png')),
      floor: prof.views[v].floor_px, centre: prof.views[v].centre_px, ppm: prof.views[v].px_per_m,
    };
  }
  const res = await page.evaluate(async ({ glb, views }) => {
    const S = 0.5, W = 864, H = 1152;
    const loadImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const bin = Uint8Array.from(atob(glb), (c) => c.charCodeAt(0)).buffer;
    const gltf = await new Promise((ok, no) => new THREE.GLTFLoader().parse(bin, '', ok, no));
    const scene = new THREE.Scene();
    scene.add(gltf.scene);
    const meshes = [];
    gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const own = meshes.map((m) => m.material);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const hemi = new THREE.HemisphereLight(0xfff4e6, 0x6b5a4a, 0.85);
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    scene.add(hemi, key, key.target);
    const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(W, H);
    r.outputEncoding = THREE.sRGBEncoding;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const grab = () => { g.clearRect(0, 0, W, H); g.drawImage(r.domElement, 0, 0); return g.getImageData(0, 0, W, H); };
    const camFor = (v, dir, shiftPx) => {
      const ppm = v.ppm * S, cx = v.centre * S + (shiftPx || 0), fl = v.floor * S;
      const cam = new THREE.OrthographicCamera(-cx / ppm, (W - cx) / ppm, fl / ppm, (fl - H) / ppm, 0.01, 50);
      cam.position.set(dir[0] * 10, 0, dir[2] * 10); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0);
      return cam;
    };
    const renderMask = (cam) => {
      meshes.forEach((m) => { m.material = white; });
      hemi.visible = key.visible = false;
      r.setClearColor(0x000000, 1); r.render(scene, cam);
      const d = grab(); const m = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) m[i] = d.data[i * 4] > 127 ? 1 : 0;
      return m;
    };
    const renderShaded = (cam, dir) => {
      meshes.forEach((m, i) => { m.material = own[i]; });
      hemi.visible = key.visible = true;
      key.position.set(dir[0] * 3 + 1.5, 3, dir[2] * 3 + 1.5);
      r.setClearColor(0xf4eee2, 1); r.render(scene, cam);
      return grab();
    };
    const refMask = async (src) => {
      const im = await loadImg(src); g.clearRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data; const m = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) m[i] = d[i * 4] > 127 ? 1 : 0;
      return m;
    };
    const iou = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { i += a[k] & b[k]; u += a[k] | b[k]; } return i / u; };
    const extents = (m, v, shiftPx) => {
      const out = []; const ppm = v.ppm * S, cx = v.centre * S + (shiftPx || 0), fl = v.floor * S;
      for (let cm = 0; cm <= 160; cm++) {
        const y = Math.round(fl - (cm / 100) * ppm); if (y < 0 || y >= H) { out.push(null); continue; }
        let lo = -1, hi = -1; for (let x = 0; x < W; x++) if (m[y * W + x]) { if (lo < 0) lo = x; hi = x; }
        out.push(lo < 0 ? null : [(lo - cx) / ppm, (hi + 1 - cx) / ppm]);
      }
      return out;
    };
    const midline = (m, v) => { // centre of the widest run in 0.20..0.30 m, as measure_refs.py does
      const ppm = v.ppm * S, fl = v.floor * S; const cs = [];
      for (let h = 0.20; h < 0.30; h += 0.01) {
        const y = Math.round(fl - h * ppm); let best = null, s = -1;
        for (let x = 0; x <= W; x++) { const on = x < W && m[y * W + x]; if (on && s < 0) s = x; if (!on && s >= 0) { if (!best || x - s > best[1] - best[0]) best = [s, x]; s = -1; } }
        if (best) cs.push((best[0] + best[1]) / 2);
      }
      return cs.reduce((a, b) => a + b, 0) / Math.max(cs.length, 1);
    };
    const compose = async (v, shaded, mm, rm) => {
      const out = document.createElement('canvas'); out.width = W * 3; out.height = H;
      const o = out.getContext('2d'); const sheet = await loadImg(v.sheet);
      o.drawImage(sheet, 0, 0, W, H);
      const sc = document.createElement('canvas'); sc.width = W; sc.height = H; sc.getContext('2d').putImageData(shaded, 0, 0);
      o.drawImage(sc, W, 0);
      o.drawImage(sheet, 2 * W, 0, W, H);
      const ov = o.getImageData(2 * W, 0, W, H);
      for (let i = 0; i < W * H; i++) {
        const p = i * 4; const a = mm[i], b = rm[i];
        // fade the sheet, then mark disagreement
        for (let c = 0; c < 3; c++) ov.data[p + c] = 255 - (255 - ov.data[p + c]) * 0.45;
        if (a && !b) { ov.data[p] = 225; ov.data[p + 1] = 40; ov.data[p + 2] = 40; }
        if (b && !a) { ov.data[p] = 40; ov.data[p + 1] = 90; ov.data[p + 2] = 230; }
      }
      o.putImageData(ov, 2 * W, 0);
      return out.toDataURL('image/jpeg', 0.86);
    };
    const DIR = { front: [0, 0, 1], back: [0, 0, -1], side: [-1, 0, 0] };
    const report = {}, images = {};
    for (const name of ['front', 'side', 'back']) {
      const v = views[name]; const cam = camFor(v, DIR[name]);
      const mm = renderMask(cam); const rm = await refMask(v.mask);
      const em = extents(mm, v), er = extents(rm, v);
      const rows = [];
      for (let cm = 0; cm <= 160; cm++) {
        const a = em[cm], b = er[cm];
        rows.push(a && b ? [cm, +(a[0] - b[0]).toFixed(4), +(a[1] - b[1]).toFixed(4)] : [cm, a ? 'model' : null, b ? 'ref' : null]);
      }
      report[name] = { iou: +iou(mm, rm).toFixed(4), rows, model: em, ref: er };
      images[name] = await compose(v, renderShaded(cam, DIR[name]), mm, rm);
    }
    // 3/4: search yaw (camera swung from the front toward her left, +X), align midlines
    const v = views.q34; const rm = await refMask(v.mask); const refMid = midline(rm, v);
    let best = null;
    for (let yaw = 10; yaw <= 60; yaw += 2.5) {
      const a = yaw * Math.PI / 180; const dir = [Math.sin(a), 0, Math.cos(a)];
      let mm = renderMask(camFor(v, dir)); const shift = refMid - midline(mm, v);
      mm = renderMask(camFor(v, dir, -shift));
      const s = iou(mm, rm); if (!best || s > best.iou) best = { yaw, iou: s, dir, shift, mm };
    }
    const cam = camFor(v, best.dir, -best.shift);
    report.q34 = { iou: +best.iou.toFixed(4), yaw: best.yaw, note: 'orthographic stand-in for an unknown lens; information only' };
    images.q34 = await compose(v, renderShaded(cam, best.dir), best.mm, rm);
    return { report, images };
  }, { glb: b64(glbPath), views });
  for (const [k, d] of Object.entries(res.images)) fs.writeFileSync(path.join(outDir, k + '.jpg'), Buffer.from(d.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(res.report));
  for (const k of ['front', 'side', 'back', 'q34']) console.log(k.padEnd(6), 'IoU', res.report[k].iou, res.report[k].yaw ? 'yaw ' + res.report[k].yaw : '');
  if (errors.length) { console.log('page errors:', errors); process.exitCode = 1; }
  await browser.close();
})();
