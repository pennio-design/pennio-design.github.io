# Amọ̀Mesh on its own address, with accounts

Same app as `amomesh/`, built for its own domain and served by Cloudflare. Nothing here is served from pennio.agency.

| File | What it does |
| --- | --- |
| `build.js` | Copies `../amomesh` into `dist/`, fixes the addresses, switches accounts on, and puts in the words that are true only there (privacy, terms). It stops if a page it edits has changed. |
| `src/worker.js` | The accounts server, `/api/*` only. Everything else is a plain file. |
| `wrangler.jsonc` | The hosting settings. No secret belongs in it, and none is needed. |
| `test.js` | `node test.js api` and `node test.js app`, on Cloudflare's own runtime with a stand-in for Google. |
| `../amomesh/pj-account.js` | The account panel in the app. It stays hidden wherever `AMO_ACCOUNTS` is not set. |

## Going live, in this order

1. **Namecheap.** Buy `amomesh.com` and nothing else: no hosting, no SSL, no email. Cloudflare gives the hosting and the certificate.
2. **Cloudflare.** Make a free account and turn on two-step sign-in. Add `amomesh.com` on the Free plan. It shows two nameservers.
3. **Namecheap again.** Domain List, Manage, Nameservers, Custom DNS. Paste the two nameservers and save with the green tick. It can take a few minutes, or up to 48 hours.
4. **Cloudflare, the app.** Workers & Pages, create, import a Git repository. Give it only `pennio-design.github.io`. Then:
   - Name `amomesh` (it must match `wrangler.jsonc`)
   - Branch `master`. Turn builds for other branches off: they would share the real accounts.
   - Root directory `cloud`
   - Build command `node build.js`
   - Deploy command `npx wrangler deploy`
   - Build watch paths: `cloud/*`, `amomesh/*`, `fonts/*`, `entry.js`, `source.js`, `typography.js`
   The first deploy makes the database. Check the `workers.dev` address it gives: the app must open. Google sign-in will not work there yet.
5. **Cloudflare, the address.** In the Worker: Settings, Domains & Routes, add the custom domain `amomesh.com`. Add a redirect rule from `www.amomesh.com`.
6. **Google Cloud**, the project that already has the client ID.
   - Clients, the web client, Authorized JavaScript origins: add `https://amomesh.com` (no slash). Keep `https://pennio.agency`.
   - Branding: home page `https://amomesh.com/`, privacy `https://amomesh.com/privacy/`, terms `https://amomesh.com/terms/`, authorized domains `amomesh.com` and `pennio.agency`. Google may ask you to prove the domain in Search Console, and it checks the change before showing it.
7. **Test on a real phone:** make an account, sign in on a laptop, sign out, delete it. Send the class form once and see that the email arrives.
8. **Then the old address.** `pennio.agency/amomesh/` must not simply redirect: work saved there belongs to that address, and people need a way to take it with them (File, Save a copy of all my work).

## Who wants class emails

Cloudflare, Storage & Databases, D1, `amomesh`, Console:

```sql
SELECT name, email, agreed FROM people WHERE mail = 1 ORDER BY made DESC;
```

Write only to the people this returns. `guardian` means the email belongs to a parent.

## Rules

- A new thing stored about a person goes in `build.js` (privacy page) in the same change.
- Never store a child's own email. Under 18, the parent or guardian signs in.
- The app must keep working when this server is down. `test.js app` checks it.
- Free plan: 100,000 account requests a day, 500 MB in one database. Pages and app files are not counted. Past the limit only accounts pause until midnight UTC.
- A database is kept for 7 days of rewind on the free plan (Time Travel), 30 on the paid one.
