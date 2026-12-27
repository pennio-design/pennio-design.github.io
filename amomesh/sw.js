/* Amọ̀Mesh service worker: the app runs offline once it has been opened.
   Bump VERSION, and PJ_BUILD in index.html with it, when a file changes, or old copies stay until the cache is cleared.
   Pages and scripts: network first (so a fix arrives at once), cache when offline. Fonts, images and models: cache first. */
const VERSION = 'amomesh-v73';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg', './logo/mascot.svg', './fonts/grandstander-800.woff2', './logo/mascot-small.svg', './icons/icon-192.png', './pj-autoretopo.js', './pj-health.js','./pj-pose.js','./pj-fit.js','./pj-quest.js','./pj-guide.js','./pj-areas.js','./pj-graph.js','./pj-weights.js','./pj-face.js','./pj-modes.js', './pj-menus.js', './pj-paths.js', './pj-record.js', './pj-nerd.js', './pj-learn.js', './pj-look.css', './learn/index.json', './learn/covers/studio.webp', './learn/covers/modeling.webp', './learn/covers/sculpt.webp', './learn/covers/animation.webp', './learn/covers/film.webp',  './pj-box-model.js', './pj-cast-fit.js', './pj-cast-scans.js', './pj-cursor.js', './pj-entities.js', './pj-export.js', './pj-geometry-kernel.js', './pj-guard.js', './pj-hscroll.js', './pj-icons.js', './pj-words.js', '../config.js', '../typography.js', './pj-drive.js', './pj-matcap-gallery.js', './pj-primitives.js', './pj-refimages.js', './pj-refimg-core.js', './pj-retopo.js', './pj-script-presets.js', './pj-script-runner.js', './pj-script-worker.js', './pj-sculpt-plus.js', './pj-select.js', './pj-slider-reset.js', './pj-splash.js', './pj-splitters.js', './pj-transform.js', './pj-stylize.js', './pj-viewport-ao.js', './pj-wiring.js', './vendor/GLTFExporter.js', './vendor/GLTFLoader.js', './vendor/OBJExporter.js', './vendor/OBJLoader.js', './vendor/STLLoader.js', './vendor/PLYLoader.js', './vendor/PLYExporter.js', './vendor/STLExporter.js', './vendor/three.min.js', './art/splash-ajoke.webp',
  '../fonts/inter-400.woff2', '../fonts/inter-600.woff2', '../fonts/inter-700.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(CORE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^(amomesh|pjstudio)-v/.test(k) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;                       /* Google sign-in, Drive and fonts: never cached here */
  if (!u.pathname.startsWith(new URL('./', self.location).pathname) && !u.pathname.startsWith('/fonts/') && u.pathname !== '/config.js' && u.pathname !== '/typography.js' && !/\/(android-chrome|apple-touch)/.test(u.pathname)) return;
  if (u.pathname.endsWith('/sw.js')) return;                       /* the version check must reach the site */
  const net = r.mode === 'navigate' || /\.(js|css|json|html|webmanifest)$/.test(u.pathname) || u.pathname.endsWith('/');
  e.respondWith(net
    /* by address, not by request: a tab the browser reopens asks for its old copy, and passing that on kept people on old versions */
    ? fetch(r.url, { cache: 'no-cache', credentials: 'same-origin', redirect: r.mode === 'navigate' ? 'manual' : 'follow' }).then(res => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then(k => k.put(r, c)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('./index.html')))
    : caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then(k => k.put(r, c)); } return res; })));
});
