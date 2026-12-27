/* Draws the Amọ̀Mesh "awake" logo (the letter a, the clay ball with a face, a cap) and everything cut from it.
   node scripts/amomesh-logo/build.js [folder for the profile pictures]
   Golden ratio, on a letter of radius 100: ball 61.80, gap to 76.39, line 23.61, cap crown at 123.61,
   cap span 137.5 degrees (the golden angle), tipped 8 degrees left, away from the tail. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const A = path.join(__dirname, '../../amomesh/'), out = process.argv[2], TIP = 8, H = 68.754;
const P = (r, a) => [100 + r * Math.sin(a * Math.PI / 180), 100 - r * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2)).join(' ');
const letter = `M${P(100, 45)}A100 100 0 0 1 200 100V200H176.39V164.53A100 100 0 0 1 0 100H23.61A76.39 76.39 0 0 0 176.39 100A76.39 76.39 0 0 0 ${P(76.39, 45)}Z`;
const x = 100 * Math.sin(H * Math.PI / 180), s = 123.61 - 100 * Math.cos(H * Math.PI / 180), R = ((x * x + s * s) / (2 * s)).toFixed(2);
const cap = `M${P(76.39, -H - TIP)}L${P(100, -H - TIP)}A${R} ${R} 0 0 1 ${P(100, H - TIP)}L${P(76.39, H - TIP)}A76.39 76.39 0 0 0 ${P(76.39, -H - TIP)}Z`;
const ball = '<circle cx="100" cy="100" r="61.80" fill="#DB7E50"/>';
const eyes = '<ellipse cx="76.39" cy="94.43" rx="7.75" ry="9.74" fill="#3a1719"/><circle cx="79.84" cy="90.98" r="3.44" fill="#fff"/><ellipse cx="123.61" cy="94.43" rx="7.75" ry="9.74" fill="#3a1719"/><circle cx="127.05" cy="90.98" r="3.44" fill="#fff"/><path d="M85.41 114.59A15.76 15.76 0 0 0 114.59 114.59" fill="none" stroke="#3a1719" stroke-width="5.57" stroke-linecap="round"/>';
const art = (l, c, face = true) => `<path fill="${l}" d="${letter}"/><path fill="${c}" d="${cap}"/>${ball}${face ? eyes : ''}`;
const LIGHT = ['#5E242B', '#8F3F43'], DARK = ['#FBE9DC', '#BD5254'], CREAM = '#F6EBDD', NIGHT = '#191B26';
const head = v => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v}" role="img" aria-label="Amọ̀Mesh">`;
/* tile: n pixels, the art at scale k, its middle at 105,92 */
const tile = (n, k, bg, g, rx = 0) => head(`0 0 ${n} ${n}`) + `<rect width="${n}" height="${n}" rx="${rx}" fill="${bg}"/><g transform="translate(${(n / 2 - 105 * k).toFixed(2)} ${(n / 2 - 92 * k).toFixed(2)}) scale(${k})">${g}</g></svg>`;
(async () => {
  fs.writeFileSync(A + 'logo/awake.svg', head('-12 -24 224 224') + art(...LIGHT) + '</svg>\n');
  fs.writeFileSync(A + 'logo/awake-on-dark.svg', head('-12 -24 224 224') + art(...DARK) + '</svg>\n');
  /* tabs are 16 to 32 px, where a face is only a smudge: same letter, ball and cap, no face */
  const tab = tile(512, 1.92, CREAM, art(...LIGHT, false), 96);
  fs.writeFileSync(A + 'icons/icon.svg', tab + '\n');
  const b = await chromium.launch(), p = await b.newPage();
  const png = async (svg, n, file) => { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>` + svg); await p.screenshot({ path: file, omitBackground: true }); };
  await png(tab, 32, A + 'icons/icon-32.png');
  await png(tile(512, 1.72, CREAM, art(...LIGHT)), 180, A + 'icons/icon-180.png');           /* iPhone rounds it itself */
  for (const n of [192, 512]) await png(tile(512, 1.72, CREAM, art(...LIGHT), 96), n, A + `icons/icon-${n}.png`);
  await png(tile(512, 1.4, CREAM, art(...LIGHT)), 512, A + 'icons/mask-512.png');            /* inside the 80 percent safe circle */
  if (out) { await png(tile(1080, 3.2, CREAM, art(...LIGHT)), 1080, out + '/amomesh-profile-cream.png'); await png(tile(1080, 3.2, NIGHT, art(...DARK)), 1080, out + '/amomesh-profile-dark.png'); }
  await b.close();
})();
