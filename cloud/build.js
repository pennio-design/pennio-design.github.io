/* Makes cloud/dist: the same Amọ̀Mesh as pennio.agency/amomesh, for its own address, with accounts switched on.
   node build.js            (SITE=amomesh.com unless said otherwise)
   Nothing in ../amomesh is changed. Words that are true only here (the privacy page, mostly) are in WORDS, and the build stops if the page they belong to has moved on. */
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..'), OUT = join(HERE, 'dist'), SITE = process.env.SITE || 'amomesh.com';
const CLIENT = /"GOOGLE_CLIENT_ID":\s*"([^"]+)"/.exec(readFileSync(join(HERE, 'wrangler.jsonc'), 'utf8'))[1];

const P = 'privacy/index.html', T = 'terms/index.html';
const WORDS = [
  [P, 'I have no server that collects your work. It stays on your device, unless you choose to send it somewhere.', 'Your projects are never collected. They stay on your device, unless you choose to send them somewhere. If you make an account, I keep a few things about you, and they are all listed here.'],
  [P, '<p>I cannot see any of it. Amọ̀Mesh has no ads', '<p>I cannot see any of it, unless you make an account. Amọ̀Mesh has no ads'],
  [P, '<section><h2>If you join the class list</h2>', '<section><h2>If you make an account</h2><p>You never need one. If you make one, these are kept on a server:</p><ul><li>your email, and the number Google uses for your account</li><li>the name you type</li><li>which lessons, guides, quests and badges you have done, and the days you practised</li><li>whether you want an email when a class opens</li><li>whether an adult or a parent or guardian agreed, and when</li></ul><p>Google sends your name, email and picture address when you sign in. I do not keep the picture. I never see your Google password.</p><p>I use this to keep your progress on every device and to plan classes. I email you about classes only if you ticked that box, and you can untick it in the app. I do not sell or share it.</p><p>One cookie keeps you signed in. It stops working 90 days after your last visit, or when you sign out.</p><p>It is kept until you delete your account. In the app, open File, Your account. <b>Download it</b> gives you a copy, and <b>Delete my account</b> removes it from the server at once. Cloudflare keeps short-term backups, for up to 30 days, and then they are gone too.</p></section>\n<section><h2>If you join the class list</h2>'],
  [P, '<li>It does not ask Google for your name or email address.</li>', '<li>Saving to Drive does not give me your name or email address. Only signing in to an account does.</li>'],
  [P, '<li><b>GitHub</b> hosts the pages. Like any web host, it can log your IP address when you visit. See <a href="https://docs.github.com/site-policy/privacy-policies/github-privacy-statement" rel="noopener">GitHub’s privacy statement</a>.</li>', '<li><b>Cloudflare</b> hosts the pages and keeps the accounts, on computers that may be outside your country. Like any web host, it can log your IP address when you visit. See <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener">Cloudflare’s privacy policy</a>.</li>'],
  [P, 'handles sign-in and Drive, once you open Google Drive in the app.', 'handles sign-in and Drive, once you open either of them in the app.'],
  [P, '<p>Other pages on pennio.agency, outside Amọ̀Mesh, work differently: some have forms and use the Meta Pixel to measure ads.</p>', ''],
  [P, '<h2>How to remove everything</h2><ul>', '<h2>How to remove everything</h2><ul><li><b>Your account:</b> in Amọ̀Mesh choose File, Your account, Delete my account.</li>'],
  [P, '<h2>Young people</h2><p>', '<h2>Young people</h2><p>If you are under 18, an account needs your parent or guardian. They sign in with their own Google account, and I keep their email, not yours, with your first name and your progress. They can see it, download it or delete it at any time, in the app or by writing to me.</p><p>'],
  [P, 'use it without Drive, or ask a parent or guardian.', 'use the app without Drive and without an account, or ask a parent or guardian.'],
  [T, '<section><h2>Google Drive</h2>', '<section><h2>Accounts</h2><p>You can use the whole app without an account. An account is free, and it is for one person. You must be 18 or older to make one. If you are under 18, your parent or guardian makes it for you with their own Google account.</p><p>You can delete it at any time in the app. I may close an account that is used to break these rules.</p></section>\n<section><h2>Google Drive</h2>']
];

rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT);
cpSync(join(ROOT, 'amomesh'), OUT, { recursive: true });
cpSync(join(ROOT, 'fonts'), join(OUT, 'fonts'), { recursive: true });               /* Inter beside Grandstander */
for (const f of ['typography.js', 'source.js', 'entry.js']) cpSync(join(ROOT, f), join(OUT, f));
writeFileSync(join(OUT, 'config.js'), `const Google_client_ID = "${CLIENT}";\nvar AMO_ACCOUNTS = true;\n`);

const walk = d => readdirSync(d).flatMap(n => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : [f]; });
const once = (s, a, b, f) => { if (s.split(a).length !== 2) throw Error(`${f}: expected once, found ${s.split(a).length - 1} times: ${a.slice(0, 80)}`); return s.replace(a, () => b); };
for (const f of walk(OUT)) {
  if (!/\.(html|js|css|json|webmanifest)$/.test(f) || /[\\/]vendor[\\/]/.test(f)) continue; const name = relative(OUT, f).replace(/\\/g, '/'); let s = readFileSync(f, 'utf8'); const was = s;
  for (const [w, a, b] of WORDS) if (w === name) s = once(s, a, b, name);
  if (/\.html$/.test(f)) s = s.replace(/href="\/"/g, 'href="https://pennio.agency/"');  /* "PENNIO" in the page headers */
  s = s.replace(/https:\/\/pennio\.agency\/amomesh\//g, `https://${SITE}/`).replace(/pennio\.agency\/amomesh/g, SITE).replace(/\/amomesh\//g, '/')
    .replace(/clear the site data for pennio\.agency/g, `clear the site data for ${SITE}`).replace(/restricted to https:\/\/pennio\.agency/g, `restricted to https://${SITE}`);
  if (name === 'sw.js') s = once(s, "'./index.html', ", '', name);                    /* here /index.html is a redirect to /, and a kept redirect cannot open a page */
  if (s !== was) writeFileSync(f, s);
}
const left = walk(OUT).filter(f => /\.(html|js|css|json|webmanifest)$/.test(f) && /\/amomesh\/|pennio\.agency\/amomesh/.test(readFileSync(f, 'utf8'))); if (left.length) throw Error('Old address left in ' + left.join(', '));

const NOW = /VERSION = '([^']+)'/.exec(readFileSync(join(OUT, 'sw.js'), 'utf8'))[1];
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://${SITE}/sitemap.xml\n`);
writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['', 'story/', 'classes/', 'privacy/', 'terms/'].map(p => `\n<url><loc>https://${SITE}/${p}</loc></url>`).join('')}\n</urlset>\n`);
writeFileSync(join(OUT, '404.html'), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Page not found | Amọ̀Mesh</title><style>@font-face{font-family:Inter;font-weight:400;src:url(/fonts/inter-400.woff2) format("woff2")}@font-face{font-family:Inter;font-weight:700;src:url(/fonts/inter-700.woff2) format("woff2")}body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:16px;padding:24px;box-sizing:border-box;background:#191b26;color:#eceefa;font:400 18px/1.5 Inter,system-ui,sans-serif;text-align:center}h1{margin:0;font-size:32px;line-height:1.15}p{margin:0;color:#c9cde2}a{display:inline-flex;align-items:center;min-height:52px;padding:0 28px;border-radius:26px;background:#ff7a45;color:#220d04;font-weight:700;text-decoration:none}</style></head><body><img src="/logo/mascot.svg" width="120" height="118" alt=""><h1>This page is not here</h1><p>The link may be old, or typed&nbsp;wrongly.</p><a href="/">Open Amọ̀Mesh</a></body></html>\n`);
/* real headers, which GitHub Pages could not send */
writeFileSync(join(OUT, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Content-Security-Policy: frame-ancestors 'none'\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: geolocation=(), payment=()\n  Strict-Transport-Security: max-age=15552000\n`);
const all = walk(OUT), big = all.filter(f => statSync(f).size > 25 * 1048576); if (big.length || all.length > 20000) throw Error('Too big for the free plan: ' + big.join(', '));
console.log(`dist: ${all.length} files, ${(all.reduce((n, f) => n + statSync(f).size, 0) / 1048576).toFixed(1)} MB, ${NOW}, for ${SITE}`);
