/* node scripts/amomesh-offline/build.js [--check]
   Writes amomesh/offline.json: the lesson clips, characters and drawings a person can keep on their device, with size and
   fingerprint. Also checks that every file the app loads at start is in CORE in sw.js, and that every CORE file exists. */
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const root = path.join(__dirname, '../../amomesh'), at = f => path.join(root, f);
const ls = (d, re) => fs.readdirSync(at(d)).filter(f => re.test(f)).sort().map(f => d + '/' + f);
const row = f => { const b = fs.readFileSync(at(f)); return ['./' + f, b.length, createHash('sha256').update(b).digest('hex').slice(0, 10)]; };
const packs = [
  { id: 'lessons', n: 'Lesson clips', s: 'Every short clip in the lessons', files: ls('learn/clips', /\.(mp4|webp)$/) },
  { id: 'people', n: 'Characters and drawings', s: 'The ready-made people and the drawings to trace', files: [...ls('cast', /\.glb$/), ...ls('refs', /\.jpg$/), ...ls('art/box', /\.jpg$/)] }
].map(p => ({ ...p, files: p.files.map(row) })).map(p => ({ id: p.id, n: p.n, s: p.s, bytes: p.files.reduce((a, f) => a + f[1], 0), files: p.files }));
const out = JSON.stringify({ packs }) + '\n', file = at('offline.json');
let bad = 0; const no = t => { console.log('FAIL ' + t); bad++; };
if (process.argv.includes('--check')) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== out) no('offline.json is out of date: run this script without --check'); } else fs.writeFileSync(file, out);
const sw = fs.readFileSync(at('sw.js'), 'utf8'), core = [...sw.slice(sw.indexOf('const CORE'), sw.indexOf('];')).matchAll(/'(\.\.?\/[^']*)'/g)].map(m => m[1]);
core.forEach(f => { let p = at(f); if (f.endsWith('/')) p = path.join(p, 'index.html'); if (!fs.existsSync(p)) no('in CORE but not on disk: ' + f); });
const html = fs.readFileSync(at('index.html'), 'utf8');
[...html.matchAll(/<(?:script|link)[^>]*(?:src|href)="([^"#?]+)"/g)].map(m => m[1]).filter(u => !/^https?:/.test(u)).map(u => u.replace(/^\//, '../')).forEach(u => { if (!core.includes(u)) no('loaded by the app but not in CORE: ' + u); });
const v = /VERSION = '([^']+)'/.exec(sw)[1], b = /PJ_BUILD='([^']+)'/.exec(html)[1]; if (v !== b) no('VERSION ' + v + ' is not PJ_BUILD ' + b);
const kb = core.filter(f => !f.endsWith('./')).reduce((a, f) => a + fs.statSync(f.endsWith('/') ? at(f + 'index.html') : at(f)).size, 0);
packs.forEach(p => console.log(p.id, p.files.length + ' files', (p.bytes / 1048576).toFixed(1) + ' MB')); console.log('core', core.length + ' files', (kb / 1048576).toFixed(1) + ' MB before compression', v);
process.exit(bad ? 1 : 0);
