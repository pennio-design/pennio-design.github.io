/* Renders the logo frames the speed burst reads: each logo-family SVG centred on a 1080x1920 frame of its own ground.
   Needs the site on :3000. Usage: node assets.js <outdir> */
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const out = process.argv[2] || 'a'; fs.mkdirSync(out, { recursive: true });
const F = '/work/first-blurr/logo/family/';
const L = { // name: [svg, ground, width]
  'L-dark': ['color/first-blurr-color-on-dark.svg', '#090909', 980],
  'L-cblue': ['color/first-blurr-color-on-blue.svg', '#174BFF', 980],
  'L-paper': ['mono/first-blurr-primary-black-on-paper.svg', '#F5F5F2', 980],
  'L-ink': ['mono/first-blurr-primary-white-on-ink.svg', '#090909', 980],
  'L-blue': ['mono/first-blurr-primary-white-on-blue.svg', '#174BFF', 980],
  'L-pink': ['mono/first-blurr-primary-black-on-pink.svg', '#FF168C', 980],
  'L-acid': ['mono/first-blurr-primary-black-on-acid.svg', '#D7FF00', 980],
  'B-color': ['color/first-blurr-avatar-color.svg', '#090909', 760],
  'B-blue': ['mono/first-blurr-avatar-white-on-blue-square.svg', '#174BFF', 1080],
  'B-pink': ['mono/first-blurr-avatar-black-on-pink-square.svg', '#FF168C', 1080],
  'B-acid': ['mono/first-blurr-avatar-black-on-acid-square.svg', '#D7FF00', 1080],
  'B-paper': ['mono/first-blurr-avatar-black-on-paper-square.svg', '#F5F5F2', 1080],
  'B-ink': ['mono/first-blurr-avatar-white-on-ink-square.svg', '#090909', 1080],
};
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const [k, [svg, bg, w]] of Object.entries(L)) {
    await p.goto('http://localhost:3000/404.html');
    await p.setContent(`<body style="margin:0;width:1080px;height:1920px;background:${bg};display:grid;place-items:center"><img src="http://localhost:3000${F}${svg}" style="width:${w}px;display:block"></body>`, { waitUntil: 'networkidle' });
    await p.screenshot({ path: path.join(out, k + '.png') });
  }
  await b.close(); console.log('assets', Object.keys(L).length);
})();
