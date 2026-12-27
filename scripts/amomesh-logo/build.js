/* Draws the Amọ̀Mesh "awake" logo (the letter a, the clay ball with a face, a cap) and everything cut from it.
   node scripts/amomesh-logo/build.js [folder for the profile pictures]
   Cut by hand to sit beside the Grandstander wordmark: the stem flares, ends are slanted and gently curved, rounds are a
   little off circle. Golden steps on a letter 200 high: line 34, cap 55 thick at the crown, ball 55 in radius.
   The cap sits level, and one gap (about 11) runs round the ball and between cap and letter. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const A = path.join(__dirname, '../../amomesh/'), out = process.argv[2];
const letter = 'M-3 100Q15 95 32 101C34 138 59 167 97 167.5C134 168 162 141 166 101Q185 95 203 98C202 132 202 168 207 203Q187 208 166 203C165 198 164.5 194 164 189C148 200 124 205 97 204C38 202-2 162-3 100Z';
const cap = 'M0 87Q17 92 34 87C39 53 65 32 100 32C134 32 161 54 166 88Q184 91 202 83C199 23 157-23 99-23C41-22 1 27 0 87Z';
const round = 'M98 43C131 42 155 65 155 98C155 131 131 155 99 155C67 155 43 131 43 99C43 67 66 44 98 43Z', ball = `<path fill="#DB7E50" d="${round}"/>`;
const eyes = '<g transform="translate(99 99)"><path fill="#3a1719" d="M-24-16C-19-17-15.5-12-15.5-5C-15.5 1-19 6-24 6C-29 6-32-1-31.5-6C-31-12-28.5-16-24-16ZM24-17C29-17 32-12 32-6C32 1 28.5 5.5 24 5.5C19 5.5 15.5 0 15.5-6C15.5-12 19-17 24-17Z"/><circle cx="-20.5" cy="-9.5" r="3.8" fill="#fff"/><circle cx="27.5" cy="-10" r="3.8" fill="#fff"/><path d="M-15.5 15C-11 25.5 10 26.5 15.5 14.5" fill="none" stroke="#3a1719" stroke-width="7" stroke-linecap="round"/></g>';
const art = (l, c, face = true) => `<path fill="${l}" d="${letter}"/><path fill="${c}" d="${cap}"/>${ball}${face ? eyes : ''}`;
const LIGHT = ['#5E242B', '#8F3F43'], DARK = ['#FBE9DC', '#BD5254'], CREAM = '#F6EBDD', NIGHT = '#191B26';
const head = v => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v}" role="img" aria-label="Amọ̀Mesh">`;
/* tile: n pixels, the art at scale k, its middle at 102,93, between the face and the centre of mass */
const tile = (n, k, bg, g, rx = 0) => head(`0 0 ${n} ${n}`) + `<rect width="${n}" height="${n}" rx="${rx}" fill="${bg}"/><g transform="translate(${(n / 2 - 102 * k).toFixed(2)} ${(n / 2 - 93 * k).toFixed(2)}) scale(${k})">${g}</g></svg>`;
(async () => {
  fs.writeFileSync(A + 'logo/awake.svg', head('-12 -23 228 228') + art(...LIGHT) + '</svg>\n');
  fs.writeFileSync(A + 'logo/awake-on-dark.svg', head('-12 -23 228 228') + art(...DARK) + '</svg>\n');
  /* the logo beside the name; the name's letters live in wordmark*.svg, outlined from Grandstander 800 */
  for (const [n, c] of [['', LIGHT], ['-on-dark', DARK]]) {
    const w = fs.readFileSync(A + `logo/wordmark${n}.svg`, 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, ''), k = .088;
    const svg = head(`-14 -34 ${Math.round(236 + 8897 * k + 8)} 250`) + art(...c) + `<g transform="translate(236 ${(100 - 972.6 * k).toFixed(1)}) scale(${k})">${w}</g></svg>\n`;
    fs.writeFileSync(A + `logo/lockup${n}.svg`, svg);
  }
  /* one colour, for print and stamps */
  const V = '-4 -23 212 229', mono = c => head(V) + `<g fill="${c}"><path d="${letter}"/><path d="${cap}"/><path d="${round}"/></g></svg>\n`;
  fs.writeFileSync(A + 'logo/mark.svg', mono('#8F3F43')); fs.writeFileSync(A + 'logo/mark-white.svg', mono('#fff'));
  /* the header, 22 to 36 px: cap and ball in colour, no face. Written into the pages between their own quotes */
  const uri = c => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${V}">${art(...c, false)}</svg>`).toString('base64');
  const swap = (file, re, to) => { const t = fs.readFileSync(A + file, 'utf8'); if ((t.match(new RegExp(re.source, 'g')) || []).length !== 1) throw Error(file + ': ' + re); fs.writeFileSync(A + file, t.replace(re, () => to)); };
  swap('index.html', /<img class="studio-mark" src="[^"]*" alt="[^"]*"/, `<img class="studio-mark" src="${uri(LIGHT)}" alt="Amọ̀Mesh"`);
  swap('index.html', /body\.darkskin header \.studio-mark\{[^}]*\}/, `body.darkskin header .studio-mark{content:url(${uri(DARK)})}`);
  swap('index.html', /'Export logo SVG',\(\)=>\{const svg='[^']*'/, `'Export logo SVG',()=>{const svg='${mono('#8F3F43').trim()}'`);
  for (const f of ['story', 'privacy', 'terms']) swap(f + '/index.html', /<b class="logo"><svg.*?<\/svg>/, `<b class="logo"><svg viewBox="${V}" aria-hidden="true">${art('currentColor', '#BD5254', false)}</svg>`);
  /* tabs are 16 to 32 px, where a face is only a smudge: same letter, ball and cap, no face */
  const tab = tile(512, 1.88, CREAM, art(...LIGHT, false), 96);
  fs.writeFileSync(A + 'icons/icon.svg', tab + '\n');
  const b = await chromium.launch(), p = await b.newPage();
  const png = async (svg, n, file) => { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>` + svg); await p.screenshot({ path: file, omitBackground: true }); };
  await png(tab, 32, A + 'icons/icon-32.png');
  await png(tile(512, 1.66, CREAM, art(...LIGHT)), 180, A + 'icons/icon-180.png');           /* iPhone rounds it itself */
  for (const n of [192, 512]) await png(tile(512, 1.66, CREAM, art(...LIGHT), 96), n, A + `icons/icon-${n}.png`);
  await png(tile(512, 1.33, CREAM, art(...LIGHT)), 512, A + 'icons/mask-512.png');            /* inside the 80 percent safe circle */
  if (out) { await png(tile(1080, 3.05, CREAM, art(...LIGHT)), 1080, out + '/amomesh-profile-cream.png'); await png(tile(1080, 3.05, NIGHT, art(...DARK)), 1080, out + '/amomesh-profile-dark.png'); }
  await b.close();
})();
