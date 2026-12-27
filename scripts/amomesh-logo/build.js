/* Draws the Amọ̀Mesh "awake" logo (the letter a, the clay ball with a face, a cap) and everything cut from it.
   node scripts/amomesh-logo/build.js [folder for the profile pictures]
   Golden ratio, on a letter of radius 100: ball 61.80, gap 14.59, line 23.61, cap 38.20 thick at the crown (line x 1.618).
   One gap everywhere: ball to letter, and cap to letter on both sides. The cap is level and mirror-even about the face. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const A = path.join(__dirname, '../../amomesh/'), out = process.argv[2], GAP = 14.59, INNER = 76.39, Y = 100 - GAP;
const letter = 'M200 100V200H176.39V164.53A100 100 0 0 1 0 100H23.61A76.39 76.39 0 0 0 176.39 100Z';
const xo = Math.sqrt(1e4 - GAP * GAP), xi = Math.sqrt(INNER * INNER - GAP * GAP), s = 100, R = ((xo * xo + s * s) / (2 * s)).toFixed(2), f = v => v.toFixed(2);
const cap = `M${f(100 - xi)} ${Y}H${f(100 - xo)}A${R} ${R} 0 ${s > R ? 1 : 0} 1 ${f(100 + xo)} ${Y}H${f(100 + xi)}A${INNER} ${INNER} 0 0 0 ${f(100 - xi)} ${Y}Z`;
const ball = '<circle cx="100" cy="100" r="61.80" fill="#DB7E50"/>';
const eyes = '<ellipse cx="76.39" cy="94.43" rx="7.75" ry="9.74" fill="#3a1719"/><circle cx="79.84" cy="90.98" r="3.44" fill="#fff"/><ellipse cx="123.61" cy="94.43" rx="7.75" ry="9.74" fill="#3a1719"/><circle cx="127.05" cy="90.98" r="3.44" fill="#fff"/><path d="M85.41 114.59A15.76 15.76 0 0 0 114.59 114.59" fill="none" stroke="#3a1719" stroke-width="5.57" stroke-linecap="round"/>';
const art = (l, c, face = true) => `<path fill="${l}" d="${letter}"/><path fill="${c}" d="${cap}"/>${ball}${face ? eyes : ''}`;
const LIGHT = ['#5E242B', '#8F3F43'], DARK = ['#FBE9DC', '#BD5254'], CREAM = '#F6EBDD', NIGHT = '#191B26';
const head = v => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v}" role="img" aria-label="Amọ̀Mesh">`;
/* tile: n pixels, the art at scale k, its middle at 102,95, between the face and the centre of mass */
const tile = (n, k, bg, g, rx = 0) => head(`0 0 ${n} ${n}`) + `<rect width="${n}" height="${n}" rx="${rx}" fill="${bg}"/><g transform="translate(${(n / 2 - 102 * k).toFixed(2)} ${(n / 2 - 95 * k).toFixed(2)}) scale(${k})">${g}</g></svg>`;
(async () => {
  fs.writeFileSync(A + 'logo/awake.svg', head('-10 -17 224 224') + art(...LIGHT) + '</svg>\n');
  fs.writeFileSync(A + 'logo/awake-on-dark.svg', head('-10 -17 224 224') + art(...DARK) + '</svg>\n');
  /* one colour, for print and stamps */
  const V = '0 -14.59 200 214.59', mono = c => head(V) + `<g fill="${c}"><path d="${letter}"/><path d="${cap}"/><circle cx="100" cy="100" r="61.80"/></g></svg>\n`;
  fs.writeFileSync(A + 'logo/mark.svg', mono('#8F3F43')); fs.writeFileSync(A + 'logo/mark-white.svg', mono('#fff'));
  /* the header, 22 to 36 px: cap and ball in colour, no face. Written into the pages between their own quotes */
  const uri = c => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${V}">${art(...c, false)}</svg>`).toString('base64');
  const swap = (file, re, to) => { const t = fs.readFileSync(A + file, 'utf8'); if ((t.match(new RegExp(re.source, 'g')) || []).length !== 1) throw Error(file + ': ' + re); fs.writeFileSync(A + file, t.replace(re, () => to)); };
  swap('index.html', /<img class="studio-mark" src="[^"]*" alt="[^"]*"/, `<img class="studio-mark" src="${uri(LIGHT)}" alt="Amọ̀Mesh"`);
  swap('index.html', /body\.darkskin header \.studio-mark\{[^}]*\}/, `body.darkskin header .studio-mark{content:url(${uri(DARK)})}`);
  swap('index.html', /'Export logo SVG',\(\)=>\{const svg='[^']*'/, `'Export logo SVG',()=>{const svg='${mono('#8F3F43').trim()}'`);
  for (const f of ['story', 'privacy', 'terms']) swap(f + '/index.html', /<b class="logo"><svg.*?<\/svg>/, `<b class="logo"><svg viewBox="${V}" aria-hidden="true">${art('currentColor', '#BD5254', false)}</svg>`);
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
