/* Draws the Amọ̀Mesh mascot: half clay, half mesh, in a cap, cut like the icon and the wordmark.
   node scripts/amomesh-logo/mascot.js
   One solid head: the mesh half lies on a cream base that shows as its white edges on every ground, and the cap sits on the head behind the same white edge.
   mascot-small.svg has fewer, bigger pieces. */
const fs = require('fs'), path = require('path'), L = path.join(__dirname, '../../amomesh/logo/');
/* a polygon with every edge moved in by g, so neighbours leave a gap of 2g */
const inset = (P, g) => { const n = P.length, A = P.reduce((s, p, i) => s + p[0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * p[1], 0) > 0 ? 1 : -1;
  const E = P.map((p, i) => { const q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); return [p[0] - dy / l * g * A, p[1] + dx / l * g * A, dx, dy]; });
  return P.map((_, i) => { const a = E[(i + n - 1) % n], b = E[i], d = a[2] * b[3] - a[3] * b[2], t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d; return [a[0] + a[2] * t, a[1] + a[3] * t].map(v => +v.toFixed(1)); }); };
/* the face facet (j q r s) is one big piece, so no gap runs through the right eye or the smile */
const V = { a: [104, 48], b: [140, 48], c: [176, 52], g: [177, 91], d: [199, 86], e: [204, 135], f: [189, 171], h: [154, 197], i: [97, 205], j: [103, 96], q: [152, 92], r: [162, 143], s: [100, 174], n: [140, 177] };
const C = ['#F0A678', '#E58D5E', '#DB7E50', '#C8643C', '#B9572F', '#9A4428'];
const FULL = [['abj', 0], ['bqj', 1], ['bcq', 0], ['cgq', 2], ['jqrs', 1], ['gde', 2], ['qger', 3], ['ref', 4], ['srn', 3], ['rfn', 5], ['nfh', 4], ['sni', 4], ['nhi', 5]], SMALL = [['acqj', 0], ['jqrs', 1], ['cdeq', 2], ['qer', 3], ['refh', 4], ['srhi', 5]];
const mesh = (F, g) => F.map(([s, c]) => `<path fill="${C[c]}" d="M${inset([...s].map(k => V[k]), g).map(p => p.join(' ')).join('L')}Z"/>`).join('');
const EDGE = '#FBE9DC', base = `<path fill="${EDGE}" d="M${[...'acdefhi'].map(k => V[k].join(' ')).join('L')}L95 205L91 203L96 56Z"/>`;
const clay = '<path fill="#DB7E50" d="M2 88L14 74C40 58 70 50 102 48L101 96L98 174L95 205C41 205-1 172-1 126C-1 112 0 99 2 88Z"/>';
/* The cap: main piece, white edge, flap. The flap is cut w away from the main piece, so the edge between them is the cream
   behind it, never a line on top. w is the mesh edge width. The cream along the brim stays inside the head's outline. */
const headD = clay.match(/d="([^"]+)"/)[1] + base.match(/d="([^"]+)"/)[1];
const SEAM = [[130, 3], [151, 19], [162, 39], [166, 69]], TOP = [[130, 3], [175, 13], [208, 32], [208, 63]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], f = p => p.map(v => +v.toFixed(1)).join(' ');
const at = (c, t) => { while (c.length > 1) c = c.slice(1).map((q, k) => mix(c[k], q, t)); return c[0]; };
const rest = (c, t) => { const o = []; while (c.length) { o.unshift(c[c.length - 1]); c = c.slice(1).map((q, k) => mix(c[k], q, t)); } return o; };
const cap = w => {
  const off = (p, d) => { const l = Math.hypot(...d); return [p[0] + d[1] / l * w, p[1] - d[0] / l * w]; };
  const line = [...Array(101)].map((_, k) => at(SEAM, k / 100)); let u = 0;
  while (Math.min(...line.map(q => Math.hypot(q[0] - at(TOP, u)[0], q[1] - at(TOP, u)[1]))) < w) u += .002;
  const T = rest(TOP, u), [p0, p1, p2, p3] = SEAM, q1 = off(p1, [p2[0] - p0[0], p2[1] - p0[1]]), q2 = off(p2, [p3[0] - p1[0], p3[1] - p1[1]]), q3 = off(p3, [4, 30]);
  const low = `C208 86 197 100 185 97C175 94 ${f([q3[0] + 1.5, q3[1] + 12])} ${f(q3)}`;
  return `<clipPath id="amh"><path d="${headD}"/></clipPath><path clip-path="url(#amh)" fill="none" stroke="${EDGE}" stroke-width="${w * 2}" stroke-linejoin="round" d="M-12 96L2 88C54 60 117 55 166 69L${f(q3)}L208 63${low}"/>`
    + `<path fill="${EDGE}" d="M128 6L${f(p0)}L${f(T[0])}L165 22L184 60L${f(q3)}L${f(p3)}L150 40Z"/>`
    + `<path fill="#BD5254" d="M${f(T[0])}C${f(T[1])} ${f(T[2])} ${f(T[3])}${low}C${f(q2)} ${f(q1)} ${f(T[0])}Z"/>`
    + '<path fill="#8F3F43" d="M2 88C0 35 43 0 100 0C111 0 121 1 130 3C151 19 162 39 166 69C117 55 54 60 2 88Z"/>'; };
const face = k => `<g transform="translate(97 127) scale(${k})"><path fill="#3a1719" d="M-24-16C-19-16-15.5-12-15.5-5C-15.5 1-19 6-24 6C-29 6-32-1-31.5-6C-31-12-28.5-16-24-16ZM24-17C29-17 32-12 32-6C32 1 28.500 5.500 24 5.500C19 5.500 15.500 0 15.500-6C15.500-12 19-17 24-17Z"/><circle cx="-20.500" cy="-9.500" r="3.800" fill="#fff"/><circle cx="27.500" cy="-10" r="3.800" fill="#fff"/><path d="M-15.500 15C-11 25.500 10 26.500 15.500 14.500" fill="none" stroke="#3a1719" stroke-width="7" stroke-linecap="round"/></g>`;
const svg = g => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 212 208" role="img" aria-label="Amọ̀Mesh">${g}</svg>\n`;
fs.writeFileSync(L + 'mascot.svg', svg(base + clay + mesh(FULL, 2) + cap(4) + face(1.32)));
fs.writeFileSync(L + 'mascot-small.svg', svg(base + clay + mesh(SMALL, 2.6) + cap(5.2) + face(1.45)));
