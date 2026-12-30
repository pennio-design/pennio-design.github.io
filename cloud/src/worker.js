/* Amọ̀Mesh accounts. The pages and the app are plain files that Cloudflare serves by itself; only /api/* runs this code.

   What an account holds: the Google account's id, email, a name, the "email me about classes" choice, who agreed (an adult, or a
   parent or guardian), and learning progress. Never a project, a password or a payment. Anything added here must be on the privacy page first.

   DB               D1 database. The tables make themselves on first use.
   GOOGLE_CLIENT_ID public by design. There is no client secret anywhere: Google signs the pass, and this code checks the signature. */
const DAY = 864e5, STAY = 90 * DAY, COOKIE = '__Host-amo', NONCE = '__Host-amo-n', MAX = 65536, TERMS = '2026-12-30';
const TABLES = [
  `CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, mail INTEGER NOT NULL DEFAULT 0,
    agreed TEXT NOT NULL CHECK (agreed IN ('adult','guardian')), terms TEXT NOT NULL, made INTEGER NOT NULL, seen INTEGER NOT NULL, progress TEXT NOT NULL DEFAULT '{}', rev INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, until INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_person ON sessions(person)`, `CREATE INDEX IF NOT EXISTS sessions_until ON sessions(until)`
];

const enc = new TextEncoder();
const b64u = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const random = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const cookie = (r, k) => { const m = (r.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(k + '=')); return m ? m.slice(k.length + 1) : ''; };
const set = (k, v, sec) => `${k}=${v}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${sec}`;
class Stop extends Error { constructor(status, code) { super(code); this.status = status; } }
function json(body, status = 200, cookies = []) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  cookies.forEach(c => h.append('Set-Cookie', c)); return new Response(JSON.stringify(body), { status, headers: h });
}

/* ---------- is this pass really from Google, for this app, for this visit? ---------- */
let keys = { got: 0, list: [] };
async function googleKey(kid, env) {
  const find = () => keys.list.find(k => k.kid === kid), age = Date.now() - keys.got;
  if (age > 36e5 || (!find() && age > 6e4)) { /* fresh every hour; an unknown key may ask again, but only once a minute */
    const r = await fetch(env.GOOGLE_CERTS || 'https://www.googleapis.com/oauth2/v3/certs'); if (!r.ok) throw new Stop(503, 'google_down');
    keys = { got: Date.now(), list: (await r.json()).keys || [] };
  }
  return find();
}
async function checkPass(jwt, nonce, env) {
  const p = String(jwt || '').split('.'); if (p.length !== 3 || jwt.length > 8192) throw new Stop(401, 'bad_pass');
  let head, body, sig; try { head = JSON.parse(new TextDecoder().decode(unb(p[0]))); body = JSON.parse(new TextDecoder().decode(unb(p[1]))); sig = unb(p[2]); } catch { throw new Stop(401, 'bad_pass'); }
  if (head.alg !== 'RS256') throw new Stop(401, 'bad_pass');
  const jwk = await googleKey(head.kid, env); if (!jwk) throw new Stop(401, 'bad_pass');
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, enc.encode(p[0] + '.' + p[1]))) throw new Stop(401, 'bad_pass');
  const now = Date.now() / 1000;
  if (body.aud !== env.GOOGLE_CLIENT_ID || !/^(https:\/\/)?accounts\.google\.com$/.test(body.iss) || !(body.exp > now) || body.iat > now + 300) throw new Stop(401, 'bad_pass');
  if (!nonce || body.nonce !== await sha(nonce)) throw new Stop(401, 'stale_pass');
  if (!body.sub || !body.email || body.email_verified !== true) throw new Stop(401, 'no_email');
  return body;
}

/* ---------- what may be stored ---------- */
const cleanName = v => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
function cleanProgress(v) {
  const o = {}; if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Stop(400, 'bad_progress');
  for (const k of ['quest', 'learn', 'guide']) if (v[k] !== undefined) { if (!v[k] || typeof v[k] !== 'object' || Array.isArray(v[k])) throw new Stop(400, 'bad_progress'); o[k] = v[k]; }
  return o;
}
async function read(r) {
  if (!/^application\/json/.test(r.headers.get('Content-Type') || '')) throw new Stop(415, 'json_only');
  if (+r.headers.get('Content-Length') > MAX) throw new Stop(413, 'too_big');
  const t = await r.text(); if (t.length > MAX) throw new Stop(413, 'too_big');
  try { const j = JSON.parse(t); if (j && typeof j === 'object') return j; } catch { /* below */ } throw new Stop(400, 'bad_json');
}
const show = p => ({ id: p.id, name: p.name, email: p.email, mail: !!p.mail, agreed: p.agreed, made: p.made, progress: JSON.parse(p.progress), rev: p.rev });

async function whoIs(r, env) {
  const t = cookie(r, COOKIE); if (!t) return null; const hash = await sha(t), now = Date.now();
  const p = await env.DB.prepare('SELECT p.*, s.until AS until FROM sessions s JOIN people p ON p.id = s.person WHERE s.hash = ? AND s.until > ?').bind(hash, now).first();
  if (!p) return null; p.hash = hash; p.token = t; return p;
}

async function api(r, env, path) {
  const now = Date.now(), m = r.method;
  /* a page on another site can send a request with this person's cookie, but it cannot fake where it came from */
  if (m !== 'GET' && r.headers.get('Origin') !== new URL(r.url).origin) throw new Stop(403, 'other_site');

  if (path === '/api/me' && m === 'GET') {
    const p = await whoIs(r, env); if (!p) return json({ person: null });
    const c = []; if (p.until < now + STAY - DAY) { await env.DB.batch([env.DB.prepare('UPDATE sessions SET until = ? WHERE hash = ?').bind(now + STAY, p.hash), env.DB.prepare('UPDATE people SET seen = ? WHERE id = ?').bind(now, p.id)]); c.push(set(COOKIE, p.token, STAY / 1000)); }
    return json({ person: show(p) }, 200, c);
  }
  if (path === '/api/nonce' && m === 'POST') { const n = random(); return json({ nonce: await sha(n) }, 200, [set(NONCE, n, 3600)]); }

  if (path === '/api/login' && m === 'POST') {
    const b = await read(r), g = await checkPass(b.credential, cookie(r, NONCE), env);
    let p = await env.DB.prepare('SELECT * FROM people WHERE sub = ?').bind(g.sub).first(), fresh = false;
    if (!p) {
      if (b.agreed !== 'adult' && b.agreed !== 'guardian') return json({ need: 'agree', email: g.email, name: cleanName(g.given_name || g.name) }); /* nothing is stored until they say yes */
      /* a parent's own name is not the child's: use only what was typed */
      const name = cleanName(b.name) || (b.agreed === 'adult' ? cleanName(g.given_name || g.name) : '') || 'Artist'; fresh = true;
      await env.DB.prepare('INSERT INTO people (id, sub, email, name, mail, agreed, terms, made, seen) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(sub) DO NOTHING').bind(crypto.randomUUID(), g.sub, g.email, name, b.mail === true ? 1 : 0, b.agreed, TERMS, now, now).run();
      p = await env.DB.prepare('SELECT * FROM people WHERE sub = ?').bind(g.sub).first();
    } else await env.DB.prepare('UPDATE people SET email = ?, seen = ? WHERE id = ?').bind(p.email = g.email, now, p.id).run();
    const t = random(), old = cookie(r, COOKIE);
    await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE until < ? OR hash = ?').bind(now, old ? await sha(old) : ''), env.DB.prepare('INSERT INTO sessions (hash, person, until) VALUES (?,?,?)').bind(await sha(t), p.id, now + STAY)]);
    return json({ person: show(p), fresh }, 200, [set(COOKIE, t, STAY / 1000), set(NONCE, '', 0)]);
  }
  if (path === '/api/logout' && m === 'POST') { const t = cookie(r, COOKIE); if (t) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha(t)).run(); return json({ ok: true }, 200, [set(COOKIE, '', 0)]); }

  if (path === '/api/me' && (m === 'PUT' || m === 'DELETE')) {
    const p = await whoIs(r, env); if (!p) throw new Stop(401, 'signed_out');
    if (m === 'DELETE') { await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE person = ?').bind(p.id), env.DB.prepare('DELETE FROM people WHERE id = ?').bind(p.id)]); return json({ ok: true }, 200, [set(COOKIE, '', 0)]); }
    const b = await read(r);
    const progress = b.progress === undefined ? null : JSON.stringify(cleanProgress(b.progress)); /* the whole request is checked before any of it is kept */
    if (b.name !== undefined) p.name = cleanName(b.name) || p.name;
    if (b.mail !== undefined) p.mail = b.mail === true ? 1 : 0;
    await env.DB.prepare('UPDATE people SET name = ?, mail = ?, seen = ? WHERE id = ?').bind(p.name, p.mail, now, p.id).run();
    if (progress) {
      /* two phones at once: the second one is told, joins both, and sends again */
      const x = await env.DB.prepare('UPDATE people SET progress = ?, rev = rev + 1 WHERE id = ? AND rev = ?').bind(progress, p.id, b.rev | 0).run();
      const q = await env.DB.prepare('SELECT * FROM people WHERE id = ?').bind(p.id).first(); return json({ person: show(q) }, x.meta.changes ? 200 : 409);
    }
    return json({ person: show(p) });
  }
  throw new Stop(404, 'not_found');
}

let made = null;
export default {
  async fetch(r, env) {
    const u = new URL(r.url); if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(r);
    try {
      if (!made) made = env.DB.batch(TABLES.map(t => env.DB.prepare(t))).catch(e => { made = null; throw e; }); await made;
      return await api(r, env, u.pathname);
    } catch (e) {
      if (e instanceof Stop) return json({ error: e.message }, e.status);
      console.error(u.pathname, e && e.message); return json({ error: 'server' }, 500); /* never what went wrong inside */
    }
  }
};
