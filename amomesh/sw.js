/* Amọ̀Mesh service worker: the app runs offline once it has been opened.
   Bump VERSION, and PJ_BUILD in index.html with it, when a file changes, or old copies stay until the cache is cleared.
   Pages and scripts: network first (so a fix arrives at once), the kept copy when offline or when the network is too slow.
   Lesson clips, characters and drawings: cache first, in a cache of their own (FILES) that an update does not empty. offline.json
   (node scripts/amomesh-offline/build.js) lists them with a fingerprint, so only a file that really changed is fetched again.
   pj-install.js asks this worker what is truly kept on the device (message 'status') and to fetch what is missing ('repair'). */
const VERSION = 'amomesh-v79', FILES = 'amomesh-files';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg', './logo/mascot.svg', './fonts/grandstander-800.woff2', './logo/mascot-small.svg', './icons/icon-192.png', './pj-autoretopo.js', './pj-account.js','./pj-health.js','./pj-pose.js','./pj-fit.js','./pj-quest.js','./pj-guide.js','./pj-areas.js','./pj-graph.js','./pj-weights.js','./pj-face.js','./pj-modes.js', './pj-menus.js', './pj-install.js', './classes/offers.js', './classes/config.json', './offline.json', './privacy/', './terms/', './icons/icon-32.png', './icons/icon-180.png', './icons/icon-512.png', './pj-paths.js', './pj-record.js', './pj-nerd.js', './pj-learn.js', './pj-look.css', './learn/index.json', './learn/covers/studio.webp', './learn/covers/modeling.webp', './learn/covers/sculpt.webp', './learn/covers/animation.webp', './learn/covers/film.webp',  './pj-box-model.js', './pj-cast-fit.js', './pj-cast-scans.js', './pj-cursor.js', './pj-entities.js', './pj-export.js', './pj-geometry-kernel.js', './pj-guard.js', './pj-hscroll.js', './pj-icons.js', './pj-words.js', '../config.js', '../typography.js', './pj-drive.js', './pj-matcap-gallery.js', './pj-primitives.js', './pj-refimages.js', './pj-refimg-core.js', './pj-retopo.js', './pj-script-presets.js', './pj-script-runner.js', './pj-script-worker.js', './pj-sculpt-plus.js', './pj-select.js', './pj-slider-reset.js', './pj-splash.js', './pj-splitters.js', './pj-transform.js', './pj-stylize.js', './pj-viewport-ao.js', './pj-wiring.js', './vendor/GLTFExporter.js', './vendor/GLTFLoader.js', './vendor/OBJExporter.js', './vendor/OBJLoader.js', './vendor/STLLoader.js', './vendor/PLYLoader.js', './vendor/PLYExporter.js', './vendor/STLExporter.js', './vendor/three.min.js', './art/splash-ajoke.webp',
  '../fonts/inter-400.woff2', '../fonts/inter-600.woff2', '../fonts/inter-700.woff2'];
const here = u => new URL(u, self.location).href, LIST = here('./offline.json'), OLD = here('./_kept-list');
/* no-cache asks "has it changed?" first: an unchanged file costs a few bytes, not its whole size again */
const fetchCore = (c, list) => Promise.all(list.map(u => c.add(new Request(u, { cache: 'no-cache' })).then(() => 0, () => 1)));
const missing = async c => { const m = []; for (const u of CORE) if (!(await c.match(here(u), { ignoreSearch: true }))) m.push(u); return m; };

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => { await fetchCore(c, CORE); const m = await missing(c); if (m.length) await fetchCore(c, m); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (/^(amomesh|pjstudio)-v/.test(k) && k !== VERSION) await caches.delete(k);
    try { await tidy(); } catch (err) { /* the kept files still work */ }
    await self.clients.claim();
  })());
});
/* files that changed since the last version, or left the list, are dropped; the rest stay */
async function tidy() {
  const f = await caches.open(FILES), now = await caches.match(LIST); if (!now) return;
  const flat = j => { const o = {}; j.packs.forEach(p => p.files.forEach(x => { o[here(x[0])] = x[2]; })); return o; };
  const a = flat(await now.clone().json()), was = await f.match(OLD), b = was ? flat(await was.json()) : {};
  for (const r of await f.keys()) if (r.url !== OLD && (!a[r.url] || (b[r.url] && a[r.url] !== b[r.url]))) await f.delete(r);
  await f.put(OLD, now);
}
self.addEventListener('message', e => {
  const port = e.ports[0], ask = e.data && e.data.ask; if (!port || !/^(status|repair)$/.test(ask)) return;
  e.waitUntil((async () => {
    const c = await caches.open(VERSION); let m = await missing(c);
    if (ask === 'repair' && m.length) { await fetchCore(c, m); m = await missing(c); }
    port.postMessage({ version: VERSION, all: CORE.length, missing: m });
  })());
});

const ROOT = new URL('./', self.location).pathname;
let slow = 0;                                                       /* until when the network counts as too slow */
const NO = { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } };
const offlinePage = () => new Response('<!DOCTYPE html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | Amọ̀Mesh</title><body style="margin:0;display:grid;place-content:center;min-height:100vh;padding:24px;box-sizing:border-box;background:#191b26;color:#eceefa;font:400 18px/1.5 system-ui,sans-serif"><h1 style="margin:0 0 8px;font-size:28px">This page needs internet</h1><p style="margin:0 0 20px">The app itself works without it, and your work is\u00a0safe.</p><p style="margin:0"><a href="' + ROOT + '" style="display:inline-block;padding:14px 24px;border-radius:26px;background:#ff7a45;color:#220d04;font-weight:700;text-decoration:none">Open Amọ̀Mesh</a></p>', NO);
function kept(r) { return caches.match(r, { ignoreSearch: true }); }
async function netFirst(r) {
  const nav = r.mode === 'navigate', copy = await kept(r);
  /* by address, not by request: a tab the browser reopens asks for its old copy, and passing that on kept people on old versions */
  const go = fetch(r.url, { cache: 'no-cache', credentials: 'same-origin', redirect: nav ? 'manual' : 'follow' }).then(async res => {
    if (res.ok) { const c = res.clone(), u = new URL(r.url); u.search = ''; caches.open(VERSION).then(k => k.put(u.href, c)).catch(() => {}); } return res;
  });
  if (!copy) return go.catch(() => nav ? offlinePage() : Response.error());
  if (Date.now() < slow) { go.catch(() => {}); return copy; }
  let t; const late = new Promise(ok => { t = setTimeout(() => { slow = Date.now() + 3e4; ok(copy); }, nav ? 4000 : 6000); });
  return Promise.race([go.catch(() => copy), late]).finally(() => clearTimeout(t));
}
async function cacheFirst(r) {
  const m = await kept(r); if (m) return m;
  const res = await fetch(r);
  if (res.status === 200) { const c = res.clone(); caches.open(FILES).then(k => k.put(r.url, c)).catch(() => {}); }   /* a full device must not break the picture */
  return res;
}
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;                       /* Google sign-in, Drive and fonts: never cached here */
  if (!u.pathname.startsWith(ROOT) && !u.pathname.startsWith('/fonts/') && !/^\/(config|typography|entry|source)\.js$/.test(u.pathname) && !/\/(android-chrome|apple-touch)/.test(u.pathname)) return;
  if (u.pathname.startsWith('/api/')) return;                      /* accounts: one person's answer must never be kept for the next */
  if (u.pathname.endsWith('/sw.js')) return;                       /* the version check must reach the site */
  const net = r.mode === 'navigate' || /\.(js|css|json|html|webmanifest)$/.test(u.pathname) || u.pathname.endsWith('/');
  e.respondWith(net ? netFirst(r) : cacheFirst(r));
});
