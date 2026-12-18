/* PJ Studio cast scans: Tunde, Bola and Ada as their image-to-3D scans (made with Meshy,
   meshy.ai), ready to use as they are or to retopologize over in Retopo mode.

   The files in ./cast/ are cleaned copies of the Meshy exports: the four lights Meshy
   adds are taken out, the material is non-metallic, the texture is a JPEG, and each
   scan is scaled to the character's height with its feet on the floor and its torso
   lined up with the cast presets, so a scan and its quad mesh sit in the same place.
   They are triangle meshes (about 3,400 to 4,400 triangles) with the face painted on
   the texture.

   Adds File > Add cast scans and one entry per character, and the same in Search
   (window.PJCastScans.commands()). */
(() => {
  'use strict';
  const C = window.__pjCore;
  if (!C || !C.THREE || !C.THREE.GLTFLoader) { console.warn('pj-cast-scans: editor bridge or GLTFLoader missing'); return; }
  const THREE = C.THREE;
  // same x as the cast lineup preset (SPACING 1.6), so scans and quad meshes overlap
  const CAST = [['Tunde', 'tunde', -1.6], ['Bola', 'bola', 0], ['Ada', 'ada', 1.6]];
  const cache = new Map();
  const load = file => {
    if (!cache.has(file)) cache.set(file, new Promise((ok, no) => new THREE.GLTFLoader().load('./cast/' + file + '.glb', ok, undefined, no)));
    return cache.get(file);
  };
  async function addScan(name, file, x) {
    const gl = await load(file);
    gl.scene.updateMatrixWorld(true);
    let made = null;
    gl.scene.traverse(c => {
      if (!c.isMesh || made) return;
      const geo = c.geometry.clone(); geo.applyMatrix4(c.matrixWorld);
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const m = C.add('Import', { geo, name: name + ' scan', p: [x, 0, 0], quiet: true, color: '#ffffff' });
      const mt = c.material;
      if (mt && mt.map) { m.material.map = mt.map; m.material.needsUpdate = true; }
      if ('roughness' in m.material) m.material.roughness = .8;
      if ('metalness' in m.material) m.material.metalness = 0;
      m.userData.castScan = name;
      made = m;
    });
    return made;
  }
  async function run(list) {
    try {
      const out = [];
      for (const [name, file, x] of list) out.push(await addScan(name, file, list.length > 1 ? x : 0));
      C.select(out[out.length - 1] || null);
      C.toast(list.length > 1 ? 'Added the cast scans: Tunde, Bola, Ada' : 'Added ' + list[0][0] + "'s scan");
    } catch (e) { console.warn(e); C.toast('The scan could not be loaded'); }
  }
  const commands = () => [['Add cast scans (Tunde, Bola, Ada)', () => run(CAST)]].concat(CAST.map(c => ['Add ' + c[0] + ' scan', () => run([c])]));

  // File menu: after Import 3D model
  const imp = document.querySelector('#fileMenu [data-command="importGlb"]');
  if (imp) {
    let after = imp;
    commands().forEach(([label, fn]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
      b.addEventListener('click', () => { const pop = b.closest('.menu-pop'); if (pop) pop.hidden = true; fn(); });
      after.after(b); after = b;
    });
  }
  window.PJCastScans = Object.freeze({ commands, add: name => { const c = CAST.find(x => x[0].toLowerCase() === String(name).toLowerCase()); return c ? run([c]) : run(CAST); } });
})();
