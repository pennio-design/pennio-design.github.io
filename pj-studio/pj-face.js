/* P & J Studio: face shapes (blend shapes, shape keys).
   A mesh keeps a neutral shape and a list of shapes, each only the points it moves and how far. What you see is
   neutral + every shape times its slider, and that goes in before the bones, so a smile still works on a turned head.
   Data: o.userData.face = { n, base, shapes:[{name, i, d}], last, val, keys, lead, u, mid }. Arrays are never changed in place
   (a change makes a new array), so an undo step only has to keep references.
   Several meshes can be one face (lips, brows and lashes as their own objects): one of them leads and holds the sliders
   and keys; the others carry shapes of the same names.
   Top half: pure maths, tested in Node (scripts/pj-face/test.js). */
(function (root) {
  'use strict';
  var sm = function (a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, bump = function (q) { return q < 1 ? (1 - q) * (1 - q) : 0; };
  var PAIRS = ['Smile', 'Frown', 'Puff cheek', 'Blink', 'Wide eye', 'Brow up', 'Inner brow up', 'Brow down'], SINGLE = ['Open mouth', 'Kiss', 'Wide mouth', 'Top lip up', 'Low lip down'];
  var F = {
    pack: function (dense, eps) { var I = [], D = [], n = dense.length / 3; eps = eps || 1e-6; for (var i = 0; i < n; i++) { var x = dense[3 * i], y = dense[3 * i + 1], z = dense[3 * i + 2]; if (Math.abs(x) > eps || Math.abs(y) > eps || Math.abs(z) > eps) { I.push(i); D.push(x, y, z); } } return { i: Uint32Array.from(I), d: Float32Array.from(D) }; },
    dense: function (s, n) { var o = new Float32Array(3 * n); for (var k = 0; k < s.i.length; k++) { var q = 3 * s.i[k]; o[q] = s.d[3 * k]; o[q + 1] = s.d[3 * k + 1]; o[q + 2] = s.d[3 * k + 2]; } return o; },
    mix: function (base, shapes, val) { var o = Float32Array.from(base); shapes.forEach(function (s) { var v = val[s.name] || 0; if (!v) return; for (var k = 0; k < s.i.length; k++) { var q = 3 * s.i[k]; o[q] += v * s.d[3 * k]; o[q + 1] += v * s.d[3 * k + 1]; o[q + 2] += v * s.d[3 * k + 2]; } }); return o; },
    other: function (n) { return / L$/.test(n) ? n.slice(0, -1) + 'R' : / R$/.test(n) ? n.slice(0, -1) + 'L' : null; },
    /* values at a frame; ease(curve, t) is the timeline's own */
    at: function (keys, f, ease) {
      if (!keys.length) return null; var a = keys[0], b = keys[keys.length - 1]; if (f <= a.f) return Object.assign({}, a.v); if (f >= b.f) return Object.assign({}, b.v);
      for (var i = 0; i < keys.length - 1; i++) if (f >= keys[i].f && f <= keys[i + 1].f) { a = keys[i]; b = keys[i + 1]; break; }
      var t = a.f === b.f ? 0 : ease(a.i, (f - a.f) / (b.f - a.f)), o = {}; Object.keys(Object.assign({}, a.v, b.v)).forEach(function (n) { var x = a.v[n] || 0; o[n] = Math.max(0, Math.min(1.5, x + ((b.v[n] || 0) - x) * t)); }); return o;
    },
    /* separate pieces of one mesh: eyeballs, teeth, brows. Points in the same place count as joined */
    pieces: function (P, n, ix) {
      var up = new Int32Array(n), i, m = new Map(), root = function (x) { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; }; for (i = 0; i < n; i++) up[i] = i;
      for (i = 0; i < n; i++) { var k = Math.round(P[3 * i] * 1e4) + ',' + Math.round(P[3 * i + 1] * 1e4) + ',' + Math.round(P[3 * i + 2] * 1e4), q = m.get(k); if (q === undefined) m.set(k, i); else up[root(i)] = root(q); }
      var L = ix ? ix.length : n; for (i = 0; i < L; i += 3) { var a = root(ix ? ix[i] : i); up[root(ix ? ix[i + 1] : i + 1)] = a; up[root(ix ? ix[i + 2] : i + 2)] = root(a); }
      var id = new Map(), of = new Int32Array(n), list = []; for (i = 0; i < n; i++) { var r = root(i), g = id.get(r); if (g === undefined) { g = list.length; id.set(r, g); list.push({ n: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }); } of[i] = g; var c = list[g]; c.n++; for (var j = 0; j < 3; j++) { c.lo[j] = Math.min(c.lo[j], P[3 * i + j]); c.hi[j] = Math.max(c.hi[j], P[3 * i + j]); } }
      list.forEach(function (c) { c.c = [0, 1, 2].map(function (j) { return (c.lo[j] + c.hi[j]) / 2; }); c.r = Math.max(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) / 2; }); return { of: of, list: list };
    },
    /* Build shapes from tapped spots. m: corner, mouth, chin, ear, lidTop, lidLow, eyeOut, browIn, browOut as [x,y,z], in a space with Y up; any group may be missing.
       P points, N normals, pc pieces(), mid the middle line. Returns { name: dense offsets } */
    build: function (P, N, n, pc, m, mid) {
      var f = m.ear && m.mouth ? Math.sign(m.mouth[2] - m.ear[2]) || 1 : 1, out = {}, ab = function (p) { return p && [Math.abs(p[0] - mid), p[1], p[2]]; };
      var c = ab(m.corner), mc = m.mouth, ch = m.chin, h = m.ear, T = ab(m.lidTop), Bm = ab(m.lidLow), O = ab(m.eyeOut), I = ab(m.browIn), Q = ab(m.browOut);
      var mouth = c && mc, eye = T && Bm && O, brow = I && Q, w = mouth ? Math.max(1e-6, c[0]) : 0, E, hw, R, zc, aT, aB;
      if (eye) { E = [(T[0] + Bm[0]) / 2, (T[1] + Bm[1]) / 2, (T[2] + Bm[2]) / 2]; hw = Math.max(1e-6, Math.abs(O[0] - E[0])); R = hw * 1.05; zc = E[2] - f * R; if (m.ball) { R = m.ball[0]; zc = m.ball[1]; } }
      var kind = pc.list.map(function (g) {
        if (eye && g.r > .7 * hw && g.r < 1.7 * hw && Math.hypot(Math.abs(g.c[0] - mid) - E[0], g.c[1] - E[1]) < .6 * hw && (E[2] - g.c[2]) * f > .1 * g.r) { if (!m.ball || g.r >= m.ball[0] * .999) m.ball = [g.r, g.c[2], Math.abs(g.c[0] - mid), g.c[1]]; R = g.r; zc = g.c[2]; return 1; } /* eyeball */
        if (eye && g.r < .85 * hw && Math.hypot(Math.abs(g.c[0] - mid) - E[0], g.c[1] - E[1]) < .5 * hw) return 1; /* iris, pupil or highlight on the front of it */
        if (mouth && Math.abs(g.c[0] - mid) < w && Math.abs(g.c[1] - mc[1]) < 1.2 * w && (mc[2] - g.c[2]) * f > .22 * w && g.r < 1.4 * w) return g.c[1] < mc[1] ? 3 : 2; /* teeth and tongue: 3 goes with the jaw */
        if (eye && g.r < 1.7 * hw && Math.hypot(Math.abs(g.c[0] - mid) - E[0], g.c[1] - E[1]) < 1.1 * hw) { if (g.c[1] <= E[1]) return 5; m.cap = 1; return 4; } /* an eyelid made as its own piece turns as one: 4 top, 5 lower */
        return 0;
      });
      var RL = 0; if (eye) { RL = Math.max(R, Math.hypot(T[1] - E[1], T[2] - zc)); aT = Math.atan2(T[1] - E[1], (T[2] - zc) * f); aB = Math.atan2(Bm[1] - E[1], (Bm[2] - zc) * f); }
      var get = function (name) { return out[name] || (out[name] = new Float32Array(3 * n)); }, add = function (name, i, x, y, z) { if (!x && !y && !z) return; var o = get(name); o[3 * i] += x; o[3 * i + 1] += y; o[3 * i + 2] += z; };
      if (mouth) SINGLE.forEach(function (s) { if (s !== 'Open mouth' || (ch && h)) get(s); });
      var names = []; if (mouth) names.push('Smile', 'Frown', 'Puff cheek'); if (eye) names.push('Blink', 'Wide eye'); if (brow) names.push('Brow up', 'Inner brow up', 'Brow down'); names.forEach(function (s) { get(s + ' L'); get(s + ' R'); });
      var turn = function (i, y, z, cy, cz, a) { var ry = y - cy, rz = (z - cz) * f, C = Math.cos(a), S = Math.sin(a); return [ry * C - rz * S - ry, (rz * C + ry * S - rz) * f]; };
      for (var i = 0; i < n; i++) {
        var k = kind[pc.of[i]]; if (k === 1) continue;
        var px = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], X = px - mid, ax = Math.abs(X), sx = X < 0 ? -1 : 1, side = sx * f > 0 ? ' L' : ' R', nx = N[3 * i], ny = N[3 * i + 1], nz = N[3 * i + 2], t, q, g;
        if (mouth && k < 4) {
          t = Math.min(1, ax / w); var my = mc[1] + (c[1] - mc[1]) * t * t, dy = y - my, band = .03 * w + Math.max(0, ax - .97 * w) * 1.3, low;
          if (k) low = k === 3 ? 1 : 0; else if (ax < w && Math.abs(dy) < .12 * w && Math.abs(ny) > .35) low = ny > 0 ? 1 : 0; else low = 1 - sm(-band, band, dy);
          if (ch && h && low > 0) { /* the jaw swings on its hinge in front of the ear */
            g = low * sm(.1, .7, (z - h[2]) / (mc[2] - h[2])) * (1 - sm(0, .9 * (mc[1] - ch[1]), ch[1] - y)); if (k === 3) g = 1; else { var ov = 1 - t * t; g *= ov + (1 - ov) * sm(0, 1.1 * (mc[1] - ch[1]), -dy); } if (g > 0) { q = turn(i, y, z, h[1], h[2], .3 * g); add('Open mouth', i, 0, q[0], q[1]); }
          }
          if (!k) {
            var zg = 1 - sm(.9 * w, 1.9 * w, Math.abs(z - (mc[2] + (c[2] - mc[2]) * t * t))); if (zg > 0) {
              g = bump(((ax - c[0]) * (ax - c[0]) + (y - c[1]) * (y - c[1]) + (z - c[2]) * (z - c[2])) / (1.21 * w * w)) * (.12 + .88 * sm(.1, 1, t));
              if (g) { add('Smile' + side, i, .3 * w * g * sx, .34 * w * g, -.14 * w * g * f); add('Frown' + side, i, .04 * w * g * sx, -.32 * w * g, -.03 * w * g * f); add('Wide mouth', i, .26 * w * g * sx, .02 * w * g, -.12 * w * g * f); }
              g = bump(((ax - c[0] - .3 * w) * (ax - c[0] - .3 * w) + (y - c[1] - .75 * w) * (y - c[1] - .75 * w)) / (.64 * w * w)) * zg; if (g) add('Smile' + side, i, 0, .1 * w * g, .07 * w * g * f);
              g = bump((ax - c[0] - .45 * w) * (ax - c[0] - .45 * w) / (.8 * w * w) + (y - c[1] - .1 * w) * (y - c[1] - .1 * w) / (.8 * w * w)) * zg; if (g && nz * f > -.3) add('Puff cheek' + side, i, .28 * w * g * nx, .28 * w * g * ny, .28 * w * g * nz);
              g = bump(ax * ax / (2.6 * w * w) + dy * dy / (1.3 * w * w)) * zg; if (g) add('Kiss', i, -X * .6 * g, 0, .24 * w * g * f);
              g = bump(ax * ax / (1.15 * w * w) + dy * dy / (.8 * w * w)) * zg; if (g) { if (low < 1) add('Top lip up', i, 0, .24 * w * g * (1 - low), .05 * w * g * (1 - low) * f); if (low > 0) add('Low lip down', i, 0, -.26 * w * g * low, .03 * w * g * low * f); }
            }
          }
        }
        if (eye && k > 3) { /* a separate top lid is a cap over the ball: its edge slides down all the way round while the crown stays, so the eye is always covered */
          if (k === 4) {
            var bc = m.ball || [R, zc, E[0], E[1]], vx = ax - bc[2], vy = y - bc[3], vz = z - bc[1], r3 = Math.hypot(vx, vy, vz) || 1e-9, el = Math.asin(vy / r3), asn = function (h) { return Math.asin(Math.max(-1, Math.min(1, h))); }, eT = asn((T[1] - bc[3]) / R), eB = asn((Bm[1] - bc[3]) / R), sh = Math.max(0, Math.min(1, (Math.PI / 2 - el) / (Math.PI / 2 - eT)));
            [['Blink', eB - eT, .13], ['Wide eye', (eT - eB) * .3, 0]].forEach(function (z2) { var e2 = Math.min(Math.PI / 2, el + z2[1] * sh), rr = r3 * (1 + z2[2] * sh), kk = rr * Math.cos(e2) / Math.max(1e-9, Math.hypot(vx, vz)); add(z2[0] + side, i, (vx * kk - vx) * sx, rr * Math.sin(e2) - vy, vz * kk - vz); });
          }
        }
        if (eye && !k && !m.cap) { /* the lid rolls over the ball, so it keeps its distance from it */
          var ey = y - E[1], ez = (z - zc) * f, dx = (ax - E[0]) / (1.15 * hw), rad = Math.hypot(ey, ez);
          if (Math.abs(dx) < 1 && ez > 0 && rad < 1.7 * RL && Math.hypot(rad, ax - E[0]) > .6 * R) {
            var a = Math.atan2(ey, ez), span = aT - aB, pr = Math.sqrt(1 - dx * dx * dx * dx); if (span > 1e-3) {
              g = a >= aT ? 1 - sm(0, 1.7, (a - aT) / span) : Math.max(0, (a - aB) / span); g *= pr * (1 - sm(1.25 * RL, 1.7 * RL, rad));
              if (g > 0) { q = turn(i, y, z, E[1], zc, .97 * span * g); var lift = .08 * g; /* the lid rides up over the bulge of the iris */ add('Blink' + side, i, 0, q[0] + (ey + q[0]) * lift, q[1] + (z + q[1] - zc) * lift); q = turn(i, y, z, E[1], zc, -.3 * span * g); add('Wide eye' + side, i, 0, q[0], q[1]); }
              else if (a < aB) { g = (1 - sm(0, .8, (aB - a) / span)) * pr; if (g > 0) { q = turn(i, y, z, E[1], zc, .08 * span * g); add('Wide eye' + side, i, 0, q[0], q[1]); } }
            }
          }
        }
        if (brow && !k) {
          var bx = Q[0] - I[0], by = Q[1] - I[1], bl = bx * bx + by * by, L = Math.sqrt(bl) || 1e-6; t = Math.max(0, Math.min(1, ((ax - I[0]) * bx + (y - I[1]) * by) / bl)); var ox = ax - I[0] - t * bx, oy = y - I[1] - t * by;
          g = bump((ox * ox + oy * oy) / (.34 * bl)) * (1 - sm(.7 * L, 1.3 * L, Math.abs(z - (I[2] + t * (Q[2] - I[2]))))); if (eye) g *= sm(T[1], (I[1] + Q[1]) / 2, y);
          if (g > 0) { add('Brow up' + side, i, 0, .25 * L * g, -.04 * L * g * f); add('Inner brow up' + side, i, 0, .3 * L * g * (1 - t) * (1 - t), 0); add('Brow down' + side, i, -.12 * L * g * (1 - t) * sx, -.32 * L * g * (1 - .75 * t), .03 * L * g * f); }
        }
      }
      var big = Math.max(w, hw || 0, 1e-6); Object.keys(out).forEach(function (s) { var o = out[s]; for (var j = 0; j < o.length; j++) if (Math.abs(o[j]) < 4e-4 * big) o[j] = 0; }); return out;
    },
    /* nearest point on the other side, for copying a shape across */
    flip: function (P, n, mid, cell, D) {
      var H = new Map(), fl = function (v) { return Math.floor(v / cell); }, o = new Float32Array(3 * n), i; for (i = 0; i < n; i++) { var k = fl(P[3 * i]) + ',' + fl(P[3 * i + 1]) + ',' + fl(P[3 * i + 2]); if (!H.has(k)) H.set(k, []); H.get(k).push(i); }
      for (i = 0; i < n; i++) { var x = 2 * mid - P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], b = -1, bd = 2.25 * cell * cell; for (var u = -1; u < 2; u++) for (var v = -1; v < 2; v++) for (var t = -1; t < 2; t++) { var L = H.get((fl(x) + u) + ',' + (fl(y) + v) + ',' + (fl(z) + t)); if (L) L.forEach(function (j) { var d = (P[3 * j] - x) * (P[3 * j] - x) + (P[3 * j + 1] - y) * (P[3 * j + 1] - y) + (P[3 * j + 2] - z) * (P[3 * j + 2] - z); if (d < bd) { bd = d; b = j; } }); } if (b >= 0) { o[3 * i] = -D[3 * b]; o[3 * i + 1] = D[3 * b + 1]; o[3 * i + 2] = D[3 * b + 2]; } } return o;
    },
    LOOKS: { Happy: { Smile: 1, 'Brow up': .25, 'Top lip up': .3 }, Sad: { Frown: .9, 'Inner brow up': 1, Blink: .2 }, Angry: { 'Brow down': 1, Frown: .4, 'Low lip down': .3 }, Surprised: { 'Brow up': 1, 'Wide eye': 1, 'Open mouth': .7 }, Sleepy: { Blink: .6, 'Brow down': .15, 'Open mouth': .12 }, Wink: { 'Blink L': 1, 'Smile L': .8, 'Smile R': .3 }, Cheeky: { 'Smile R': 1, 'Brow up L': .8 }, Kissy: { Kiss: 1, Blink: .3 }, 'Say A': { 'Open mouth': .8, 'Top lip up': .2 }, 'Say E': { 'Wide mouth': .9, 'Open mouth': .2, 'Low lip down': .3 }, 'Say O': { Kiss: .7, 'Open mouth': .5 }, 'Say M': {} },
    look: function (name) { var o = {}; Object.keys(F.LOOKS[name]).forEach(function (k) { var v = F.LOOKS[name][k]; if (PAIRS.indexOf(k) >= 0) { o[k + ' L'] = v; o[k + ' R'] = v; } else o[k] = v; }); return o; }, PAIRS: PAIRS, SINGLE: SINGLE
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = F; return; }

  /* ================= studio side ================= */
  var C, K, T, B = document.body, bar, active = false, step = 'setup', tap = null, marks = {}, dots = null, cur = null, tool = 'move', size = .5, str = .6, both = true, sym = true, G = null, ring = null, passed = new Set(), hold = null, raf = 0;
  var b64 = function (u) { var t = ''; for (var i = 0; i < u.length; i += 8192) t += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(t); }, un = function (t) { var r = atob(t), u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u.buffer; }, by = function (a) { return new Uint8Array(a.buffer, a.byteOffset, a.byteLength); };
  function idOf(o) { return o.userData.id || (o.userData.id = 'id-' + Math.random().toString(36).slice(2)); }
  /* a saved face waits as text until it is first needed */
  function face(o) {
    if (!o || !o.geometry) return null; var u = o.userData;
    if (u.faceRaw) { var r = u.faceRaw; delete u.faceRaw; try { u.face = { n: r.n, base: new Float32Array(un(r.base)), shapes: r.shapes.map(function (s) { return { name: s.name, i: new Uint32Array(un(s.i)), d: new Float32Array(un(s.d)) }; }), val: r.val || {}, keys: r.keys || [], lead: r.lead || null, u: r.u || 0, mid: r.mid || 0, last: null }; u.face.last = F.mix(u.face.base, u.face.shapes, r.val0 || r.val || {}); u.face.shown = r.val0 || r.val || {}; } catch (e) { console.warn('pj-face: could not read the face shapes', e); } }
    var f = u.face; if (f && o.geometry.attributes.position.count !== f.n) { delete u.face; if (C) { C.toast('The number of points changed, so the face shapes on ' + o.name + ' no longer fit. Undo brings them back.'); setTimeout(draw, 0); } return null; } return f || null;
  }
  function restOf(o) { var s = o.userData.skin; return s ? (s.dirty ? null : s.rest) : o.geometry.attributes.position.array; }
  /* sculpting or editing a mesh that has shapes: the change belongs to the neutral face (or to the shape being edited) */
  function absorb(o) {
    var f = face(o), r = f && restOf(o); if (!r || !f.last || r.length !== f.last.length) return f; var hit = false, i; for (i = 0; i < r.length; i++) if (Math.abs(r[i] - f.last[i]) > 1e-6) { hit = true; break; } if (!hit) return f;
    var nb = Float32Array.from(f.base); for (i = 0; i < r.length; i++) nb[i] += r[i] - f.last[i]; f.base = nb; f.last = Float32Array.from(r); return f;
  }
  function normals(o, pos) { var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); if (o.geometry.index) g.setIndex(o.geometry.index); g.computeVertexNormals(); var n = g.attributes.normal.array; g.dispose(); return n; }
  function put(o, val) {
    var f = absorb(o); if (!f) return; var out = F.mix(f.base, f.shapes, val), s = o.userData.skin, i, cn;
    if (!f.nb || f.nb.b !== f.base) { var at = s ? s.restN : (o.geometry.attributes.normal || {}).array; f.nb = { b: f.base, c: normals(o, f.base), k: null }; var nl = f.last ? normals(o, f.last) : f.nb.c; if (at && at.length === out.length) { f.nb.k = new Float32Array(out.length); for (i = 0; i < out.length; i++) f.nb.k[i] = at[i] - nl[i]; } }
    cn = normals(o, out); if (f.nb.k) for (i = 0; i < out.length; i += 3) { var x = cn[i] + f.nb.k[i], y = cn[i + 1] + f.nb.k[i + 1], z = cn[i + 2] + f.nb.k[i + 2], l = Math.hypot(x, y, z) || 1; cn[i] = x / l; cn[i + 1] = y / l; cn[i + 2] = z / l; }
    f.last = out; f.shown = Object.assign({}, val);
    if (s) { if (s.dirty) return; s.rest.set(out); if (s.restN) s.restN.set(cn); s.sig = null; if (K.rig()) K.sync(o, true); }
    else { var p = o.geometry.attributes.position; p.array.set(out); p.needsUpdate = true; var nn = o.geometry.attributes.normal; if (nn && nn.count === f.n) { nn.array.set(cn); nn.needsUpdate = true; } else o.geometry.setAttribute('normal', new T.BufferAttribute(cn, 3)); o.geometry.computeBoundingSphere(); o.userData.modSig = null; }
  }
  function leadOf(o) { var f = face(o); if (!f) return null; if (!f.lead) return o; return C.objs.filter(function (q) { return q.userData.id === f.lead && face(q); })[0] || o; }
  function parts(o) { var id = idOf(o); return C.objs.filter(function (q) { var f = face(q); return f && (q === o || f.lead === id); }); }
  function lead() { var o = C.sel; if (o && face(o)) return leadOf(o); return C.objs.filter(function (q) { var f = face(q); return f && !f.lead && q.visible && !q.userData.locked; })[0] || null; }
  function show(o, val) { parts(o).forEach(function (q) { put(q, val); }); C.drawScene(); }
  function names(o) { var L = []; parts(o).forEach(function (q) { face(q).shapes.forEach(function (s) { if (L.indexOf(s.name) < 0) L.push(s.name); }); }); return L; }
  function save() { if (typeof window.scheduleProjectAutosave === 'function') window.scheduleProjectAutosave(); }

  /* ---------- the rest of the studio calls these ---------- */
  function doc(o) { if (o.userData.faceRaw) return o.userData.faceRaw; var f = absorb(o); if (!f) return undefined; return { n: f.n, base: b64(by(f.base)), shapes: f.shapes.map(function (s) { return { name: s.name, i: b64(by(s.i)), d: b64(by(s.d)) }; }), val: f.val, val0: f.shown || f.val, keys: f.keys, lead: f.lead, u: f.u, mid: f.mid }; }
  function snap(o) { var f = absorb(o); return f ? { n: f.n, base: f.base, shapes: f.shapes.slice(), last: f.last, val: Object.assign({}, f.val), shown: Object.assign({}, f.shown || {}), keys: JSON.parse(JSON.stringify(f.keys)), lead: f.lead, u: f.u, mid: f.mid } : null; }
  function unsnap(o, x) { delete o.userData.faceRaw; if (!x) { if (o.userData.face) { delete o.userData.face; setTimeout(draw, 0); } return; } var f = o.userData.face = Object.assign({}, x, { shapes: x.shapes.slice(), val: Object.assign({}, x.val), shown: Object.assign({}, x.shown), keys: JSON.parse(JSON.stringify(x.keys)) }), s = o.userData.skin; if (s && !s.dirty && f.last && s.rest.length === f.last.length) { s.rest.set(f.last); s.restN && s.restN.set(normals(o, f.last)); s.sig = null; } setTimeout(draw, 0); }
  function copy(o, m) { var x = snap(o); if (x) { x.lead = null; m.userData.face = x; } }
  function frame(fr) { if (!C || step === 'shape' && active) return; C.objs.forEach(function (o) { var f = o.userData.face || (o.userData.faceRaw && face(o)); if (!f || f.lead || !f.keys.length) return; var v = F.at(f.keys, fr, window.__pjGraph.ease), a = f.shown || {}, same = true; Object.keys(Object.assign({}, v, a)).forEach(function (n) { if (Math.abs((v[n] || 0) - (a[n] || 0)) > 1e-4) same = false; }); if (same) return; f.val = v; parts(o).forEach(function (q) { put(q, v); }); if (active) sliders(); }); }
  /* glTF: neutral mesh plus morph targets, in the space of the exported mesh. om: 4x4 for a skinned mesh */
  function toExport(o, m, om) {
    var f = absorb(o); if (!f || !f.shapes.length) return false; var g = m.geometry, P = Float32Array.from(f.base), v = new T.Vector3(), L = new T.Matrix4(), i; if (g.attributes.position.count !== f.n) return false; if (om) { L.fromArray(om); for (i = 0; i < f.n; i++) { v.fromArray(P, 3 * i).applyMatrix4(L); v.toArray(P, 3 * i); } }
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.computeVertexNormals(); var R = om ? new T.Matrix3().setFromMatrix4(L) : null, lead = leadOf(o), val = face(lead).val; m.morphTargetInfluences = []; m.morphTargetDictionary = {}; g.morphTargetsRelative = true;
    g.morphAttributes.position = f.shapes.map(function (s, k) { var d = F.dense(s, f.n); if (R) for (i = 0; i < f.n; i++) { v.fromArray(d, 3 * i).applyMatrix3(R); v.toArray(d, 3 * i); } var a = new T.BufferAttribute(d, 3); a.name = s.name; m.morphTargetDictionary[s.name] = k; m.morphTargetInfluences.push(val[s.name] || 0); return a; }); return true;
  }
  function tracks(o, fps, name) { var f = face(o), k = f && face(leadOf(o)).keys; if (!k || k.length < 2 || !f.shapes.length) return null; var t = [], v = []; for (var x = k[0].f; x <= k[k.length - 1].f; x++) { var w = F.at(k, x, window.__pjGraph.ease); t.push(x / fps); f.shapes.forEach(function (s) { v.push(w[s.name] || 0); }); } return new T.NumberKeyframeTrack(name + '.morphTargetInfluences', t, v); }
  function fromMorph(m, src, mat) { var g = src.geometry, A = g.morphAttributes && g.morphAttributes.position; if (!A || !A.length) return; var R = new T.Matrix3().setFromMatrix4(mat), n = m.geometry.attributes.position.count, v = new T.Vector3(), base = Float32Array.from(m.geometry.attributes.position.array), P = g.attributes.position, nm = []; if (src.morphTargetDictionary) for (var k in src.morphTargetDictionary) nm[src.morphTargetDictionary[k]] = k;
    var val = {}, shapes = A.map(function (a, q) { var d = new Float32Array(3 * n); for (var i = 0; i < n; i++) { v.fromBufferAttribute(a, i); if (!g.morphTargetsRelative) v.sub(new T.Vector3().fromBufferAttribute(P, i)); v.applyMatrix3(R).toArray(d, 3 * i); } var s = F.pack(d); s.name = nm[q] || 'Shape ' + (q + 1); val[s.name] = (src.morphTargetInfluences || [])[q] || 0; return s; });
    m.userData.face = { n: n, base: base, shapes: shapes, last: base.slice(), shown: {}, val: val, keys: [], lead: null, u: 0, mid: 0 }; m.geometry.morphAttributes = {}; put(m, val); }

  /* ---------- set up: tap the spots ---------- */
  var SPOTS = [['corner', 'Corner of the mouth', 'Either side. We copy it to the other.', 'mouth', 63, 70], ['mouth', 'Middle of the mouth', 'Where the two lips meet.', 'mouth', 50, 69], ['chin', 'Tip of the chin', '', 'mouth', 50, 88], ['ear', 'Just in front of the ear', 'The jaw hinge. Turn the head to reach it.', 'mouth', 85, 52], ['lidTop', 'Edge of the top eyelid', 'The middle of it.', 'eye', 66, 41], ['lidLow', 'Edge of the lower eyelid', 'Right below the last one.', 'eye', 66, 49], ['eyeOut', 'Outer corner of the same eye', '', 'eye', 76, 45], ['browIn', 'Eyebrow, end near the nose', '', 'brow', 57, 33], ['browOut', 'Eyebrow, outer end', '', 'brow', 78, 32]];
  function pic(i) { var s = SPOTS[i]; return '<svg viewBox="0 0 100 100" aria-hidden="true" style="width:100%;height:120px;stroke:none"><ellipse cx="50" cy="52" rx="34" ry="42" fill="currentColor" opacity=".16"/><g fill="none" stroke="currentColor" stroke-width="1.6" opacity=".7"><path d="M24 45q10-8 20 0q-10 7-20 0zM56 45q10-8 20 0q-10 7-20 0zM22 33q11-5 21 0M57 33q10-5 21-1M50 48l-4 11h7M37 70q13 5 26 0"/></g><circle cx="' + s[4] + '" cy="' + s[5] + '" r="4.5" fill="#ff8a3d"/><circle cx="' + s[4] + '" cy="' + s[5] + '" r="8" fill="none" stroke="#ff8a3d" stroke-width="1.6"/></svg>'; }
  function startTap(o) { straight(o); tap = { o: o, i: 0 }; marks = {}; dot(); draw(); C.toast('Tap: ' + SPOTS[0][1].toLowerCase()); }
  function straight(o) { var l = face(o) && leadOf(o); if (l) show(l, {}); }
  function toWorld(o) { var s = o.userData.skin; return s ? new T.Matrix4().fromArray(s.om) : (o.updateMatrixWorld(true), o.matrixWorld.clone()); }
  /* a tapped point in the pose on screen, moved to where it sits on the mesh at rest */
  function restPoint(o, h) { var r = restOf(o), f = h.face, p = o.geometry.attributes.position, a = new T.Vector3().fromBufferAttribute(p, f.a), b = new T.Vector3().fromBufferAttribute(p, f.b), c = new T.Vector3().fromBufferAttribute(p, f.c), w = new T.Vector3(); T.Triangle.getBarycoord(o.worldToLocal(h.point.clone()), a, b, c, w); if (!isFinite(w.x)) w.set(1, 0, 0); var g = function (i) { return new T.Vector3().fromArray(r, 3 * i); }; return g(f.a).multiplyScalar(w.x).add(g(f.b).multiplyScalar(w.y)).add(g(f.c).multiplyScalar(w.z)).applyMatrix4(toWorld(o)).toArray(); }
  function dot() { if (!dots) { dots = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: 0xff8a3d, size: 12, sizeAttenuation: false, depthTest: false, transparent: true })); dots.renderOrder = 999; dots.raycast = function () {}; dots.userData.pjHelper = 1; dots.userData.keep = 1; dots.frustumCulled = false; C.scene.add(dots); } var a = tap ? tap.seen || [] : []; dots.geometry.setAttribute('position', new T.Float32BufferAttribute(a, 3)); dots.visible = !!a.length; C.drawScene(); }
  function next() { tap.i++; if (tap.i >= SPOTS.length) { var o = tap.o; tap = null; dot(); make(o); } else draw(); }
  function skipGroup() { var g = SPOTS[tap.i][3]; SPOTS.forEach(function (s) { if (s[3] === g) delete marks[s[0]]; }); while (tap && tap.i < SPOTS.length && SPOTS[tap.i][3] === g) tap.i++; tap.i--; next(); }
  function centre(o) { var P = worldRest(o), a = Infinity, b = -Infinity, c = (marks.mouth && marks.chin) ? (marks.mouth[0] + marks.chin[0]) / 2 : null; for (var i = 0; i < P.length; i += 3) { a = Math.min(a, P[i]); b = Math.max(b, P[i]); } var m = (a + b) / 2; return c === null || Math.abs(c - m) < .06 * (b - a) ? m : c; }
  function worldRest(o, arr) { var r = arr || (face(o) ? face(o).base : restOf(o)), M = toWorld(o).elements, n = r.length, P = new Float32Array(n); for (var i = 0; i < n; i += 3) { var x = r[i], y = r[i + 1], z = r[i + 2]; P[i] = M[0] * x + M[4] * y + M[8] * z + M[12]; P[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; P[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; } return P; }
  /* lips, brows and lashes made as their own objects belong to the face too */
  function family(o) {
    var pt = Object.keys(marks).map(function (k) { return marks[k]; }), hold = o; if (!pt.length) return [o]; var lo = [0, 1, 2].map(function (j) { return Math.min.apply(0, pt.map(function (p) { return p[j]; })); }), hi = [0, 1, 2].map(function (j) { return Math.max.apply(0, pt.map(function (p) { return p[j]; })); }), mid = centre(o), w = Math.max(hi[0] - mid, mid - lo[0]); lo[0] = mid - w; hi[0] = mid + w; var pad = .25 * (hi[1] - lo[1] || .1);
    return [o].concat(C.objs.filter(function (q) { if (q === hold || !q.isMesh || !q.visible || q.userData.locked || !q.geometry || !q.geometry.attributes.position) return false; var b = new T.Box3().setFromObject(q), c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()); return c.x > lo[0] - pad && c.x < hi[0] + pad && c.y > lo[1] - pad && c.y < hi[1] + pad && c.z > lo[2] - 2 * pad && c.z < hi[2] + 2 * pad && Math.max(s.x, s.y, s.z) < 1.1 * Math.max(2 * w, hi[1] - lo[1]); }));
  }
  function fresh(o, ld) { var r = Float32Array.from(restOf(o)); return { n: r.length / 3, base: r, shapes: [], last: r.slice(), shown: {}, val: {}, keys: [], lead: ld || null, u: 0, mid: 0 }; }
  function make(o) {
    var mid = centre(o), L = family(o), made = 0, u = marks.corner ? Math.abs(marks.corner[0] - mid) : marks.eyeOut ? Math.abs(marks.eyeOut[0] - marks.lidTop[0]) * 1.2 : .05; if (!marks.corner && !marks.lidTop && !marks.browIn) { C.toast('Nothing was tapped, so there is nothing to build'); draw(); return; }
    C.pushHistory('Make face shapes'); delete marks.ball; delete marks.cap;
    /* the eyeball may be its own object: find it first, so every eyelid rolls over the real one */
    if (marks.lidTop) L.forEach(function (q) { var P = worldRest(q), ix = q.geometry.index, n = P.length / 3; if (n < 40000) F.build(P, new Float32Array(P.length), 0, F.pieces(P, n, ix && ix.array), marks, mid); });
    L.forEach(function (q) {
      var f = face(q) || fresh(q), P = worldRest(q, f.base), N = normals(q, P), ix = q.geometry.index, D = F.build(P, N, f.n, F.pieces(P, f.n, ix && ix.array), marks, mid), inv = new T.Matrix3().setFromMatrix4(toWorld(q).invert()), v = new T.Vector3(), add = [];
      Object.keys(D).forEach(function (n) { var d = D[n]; for (var i = 0; i < f.n; i++) if (d[3 * i] || d[3 * i + 1] || d[3 * i + 2]) { v.fromArray(d, 3 * i).applyMatrix3(inv); v.toArray(d, 3 * i); } var s = F.pack(d); s.name = n; if (s.i.length || q === o) add.push(s); });
      if (!add.some(function (s) { return s.i.length; }) && q !== o) return; made++;
      f.shapes = f.shapes.filter(function (s) { return !add.some(function (a) { return a.name === s.name; }); }).concat(add); f.lead = q === o ? null : idOf(o); f.u = u; f.mid = mid; q.userData.face = f; delete q.userData.faceRaw;
    });
    C.select(o); step = 'act'; show(o, {}); save(); var c = names(o).length; draw(); C.toast(c + ' face shapes ready' + (made > 1 ? ' on ' + made + ' objects' : '') + '. Try Happy.');
  }
  function empty(o) { C.pushHistory('Start face shapes'); var f = fresh(o); f.u = headGuess(o); f.mid = centre(o); o.userData.face = f; C.select(o); newShape(o); }
  function headGuess(o) { var b = new T.Box3().setFromArray(worldRest(o)), s = b.getSize(new T.Vector3()); return Math.max(.01, Math.min(s.x, s.y) * .15); }

  /* ---------- shapes ---------- */
  function newShape(o) { var n = 1; while (names(o).indexOf('My shape ' + n) >= 0) n++; var s = { name: 'My shape ' + n, i: new Uint32Array(0), d: new Float32Array(0) }, f = face(o); f.shapes = f.shapes.concat(s); setStep('shape'); choose(s.name); save(); }
  function choose(n) { cur = n; var o = lead(), v = {}; if (o && n) v[n] = 1; if (o) show(o, v); draw(); }
  function each(o, label, fn) { C.pushHistory(label); parts(o).forEach(function (q) { fn(face(q), q); }); save(); }
  function rename(o) { var n = (window.prompt('Name this shape. End it with a space and L or R if it is only for one side.', cur) || '').trim().slice(0, 32); if (!n || n === cur) return; if (names(o).indexOf(n) >= 0) { C.toast('That name is taken'); return; } var old = cur; each(o, 'Rename face shape', function (f) { f.shapes = f.shapes.map(function (s) { return s.name === old ? { name: n, i: s.i, d: s.d } : s; }); f.keys = f.keys.map(function (k) { if (old in k.v) { k = Object.assign({}, k, { v: Object.assign({}, k.v) }); k.v[n] = k.v[old]; delete k.v[old]; } return k; }); if (old in f.val) { f.val[n] = f.val[old]; delete f.val[old]; } }); choose(n); }
  function remove(o) { var old = cur; show(o, {}); each(o, 'Delete face shape', function (f) { f.shapes = f.shapes.filter(function (s) { return s.name !== old; }); delete f.val[old]; }); choose(names(o)[0] || null); }
  function across(o) { var to = F.other(cur), from = cur; if (!to) { C.toast('This shape is for both sides already'); return; } show(o, {}); each(o, 'Copy face shape across', function (f, q) { var s = f.shapes.filter(function (x) { return x.name === from; })[0]; if (!s) return; var P = worldRest(q, f.base), D = F.dense(s, f.n), M = toWorld(q), R = new T.Matrix3().setFromMatrix4(M), I = new T.Matrix3().setFromMatrix4(M.clone().invert()), v = new T.Vector3(), i; for (i = 0; i < f.n; i++) { v.fromArray(D, 3 * i).applyMatrix3(R); v.toArray(D, 3 * i); } var d = F.flip(P, f.n, f.mid, Math.max(f.u * .25, 1e-4), D); for (i = 0; i < f.n; i++) { v.fromArray(d, 3 * i).applyMatrix3(I); v.toArray(d, 3 * i); } var p = F.pack(d); p.name = to; f.shapes = f.shapes.filter(function (x) { return x.name !== to; }).concat(p); }); choose(to); C.toast('Copied to ' + to); }

  /* ---------- acting ---------- */
  function setVal(n, v) { var o = lead(); if (!o) return; var f = face(o); f.val = Object.assign({}, f.val); f.val[n] = v; var m = both && F.other(n); if (m && names(o).indexOf(m) >= 0) f.val[m] = v; show(o, f.val); }
  function look(n) { var o = lead(); if (!o) return; var f = face(o), v = n ? F.look(n) : {}, have = names(o); Object.keys(v).forEach(function (k) { if (have.indexOf(k) < 0) delete v[k]; }); C.pushHistory('Face: ' + (n || 'relax')); f.val = v; show(o, v); save(); draw(); }
  function key() { var o = lead(); if (!o) return; var f = face(o), fr = Math.round(C.frame), v = {}; names(o).forEach(function (n) { v[n] = f.val[n] || 0; }); C.pushHistory('Key face'); var had = f.keys.filter(function (k) { return k.f === fr; })[0], k = { f: fr, v: v }; if (had && had.i) k.i = had.i; f.keys = f.keys.filter(function (x) { return x.f !== fr; }).concat(k).sort(function (a, b) { return a.f - b.f; }); save(); if (window.__pjGraph.ticks) window.__pjGraph.ticks(); draw(); C.toast('Face saved at frame ' + fr); }
  function unkey() { var o = lead(), f = o && face(o), fr = Math.round(C.frame); if (!f) return; C.pushHistory('Remove face key'); f.keys = f.keys.filter(function (k) { return k.f !== fr; }); save(); window.__pjGraph.ticks && window.__pjGraph.ticks(); draw(); }

  /* ---------- brush: works on the chosen shape, in the neutral pose or a bent one ---------- */
  function hit(e) { C.ray.setFromCamera(C.nd(e), C.cam); var L = tap ? [tap.o] : lead() ? parts(lead()).filter(function (o) { return o.visible; }) : []; return C.ray.intersectObjects(L, false)[0] || null; }
  function boneM(o, i) { var s = o.userData.skin; if (!s || !K.rig()) { o.updateMatrixWorld(true); return o.matrixWorld.clone(); } var b = 0; for (var k = 1; k < 4; k++) if (s.w[4 * i + k] > s.w[4 * i + b]) b = k; var j = s.idx[4 * i + b], g = K.J()[s.names[j]]; if (!g) return o.matrixWorld.clone(); return g.matrixWorld.clone().multiply(new T.Matrix4().fromArray(s.ib[j])).multiply(new T.Matrix4().fromArray(s.om)); }
  function rad(o) { return size * 3 * (face(lead()).u || .05); }
  function near(o, c, nn, r) { var P = o.geometry.attributes.position.array, N = o.geometry.attributes.normal.array, e = o.matrixWorld.elements, L = [], n = P.length / 3; for (var i = 0; i < n; i++) { var x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], X = e[0] * x + e[4] * y + e[8] * z + e[12] - c.x, Y = e[1] * x + e[5] * y + e[9] * z + e[13] - c.y, Z = e[2] * x + e[6] * y + e[10] * z + e[14] - c.z, q = (X * X + Y * Y + Z * Z) / (r * r); if (q >= 1) continue; if (nn) { var a = N[3 * i], b = N[3 * i + 1], g = N[3 * i + 2]; if ((e[0] * a + e[4] * b + e[8] * g) * nn.x + (e[1] * a + e[5] * b + e[9] * g) * nn.y + (e[2] * a + e[6] * b + e[10] * g) * nn.z < -.2) continue; } L.push([i, (1 - q) * (1 - q)]); } return L; }
  function shapeOf(f) { return f.shapes.filter(function (s) { return s.name === cur; })[0]; }
  function setShape(f, D) { var p = F.pack(D); p.name = cur; var has = shapeOf(f); f.shapes = has ? f.shapes.map(function (s) { return s === has ? p : s; }) : f.shapes.concat(p); }
  function planePt(e, c) { var n = C.cam.getWorldDirection(new T.Vector3()), pl = new T.Plane().setFromNormalAndCoplanarPoint(n, c), o = new T.Vector3(); C.ray.setFromCamera(C.nd(e), C.cam); return C.ray.ray.intersectPlane(pl, o) ? o : c.clone(); }
  function start(e, h) {
    var o = h.object, f = absorb(o), s = shapeOf(f), D = s ? F.dense(s, f.n) : new Float32Array(3 * f.n), nn = h.face.normal.clone().transformDirection(o.matrixWorld), r = rad(o); G = { id: e.pointerId, x: e.clientX, y: e.clientY, o: o, f: f, D: D, D0: D.slice(), old: { shapes: f.shapes, last: f.last }, c: h.point.clone(), n: 0, q: [e] };
    G.L = near(o, h.point, nn, r); G.inv = new T.Matrix3().setFromMatrix4(boneM(o, h.face.a).invert()); G.mirror = null;
    if (sym && !F.other(cur)) { /* the matching spot on the other side, found on the neutral mesh so a turned head does not matter */ var P = worldRest(o, f.last), p = restPoint(o, h), t = [2 * f.mid - p[0], p[1], p[2]], b = -1, bd = Infinity; for (var i = 0; i < f.n; i++) { var d = (P[3 * i] - t[0]) * (P[3 * i] - t[0]) + (P[3 * i + 1] - t[1]) * (P[3 * i + 1] - t[1]) + (P[3 * i + 2] - t[2]) * (P[3 * i + 2] - t[2]); if (d < bd) { bd = d; b = i; } } if (b >= 0 && Math.abs(p[0] - f.mid) > .05 * r) { var c2 = new T.Vector3().fromBufferAttribute(o.geometry.attributes.position, b).applyMatrix4(o.matrixWorld); G.mirror = near(o, c2, null, r); } }
    if (tool !== 'move') G.lk = links(o, f);
  }
  function links(o, f) { if (!f.lk || f.lk.b !== f.n) { var ix = o.geometry.index; f.lk = PJWeights.maths.links(f.base, f.n, ix && ix.array); f.lk.b = f.n; } return f.lk; }
  function flush() {
    raf = 0; if (!G || !G.q.length) return; var e = G.q[G.q.length - 1], D = G.D, D0 = G.D0, i, k; G.q = [];
    if (tool === 'move') {
      var d = planePt(e, G.c).sub(G.c).multiplyScalar(str * 1.6), M = toWorld(G.o), R = new T.Matrix3().setFromMatrix4(M), I = new T.Matrix3().setFromMatrix4(M.clone().invert()), a = d.clone().applyMatrix3(G.inv), m = a.clone().applyMatrix3(R); m.x *= -1; m.applyMatrix3(I); D.set(D0);
      G.L.forEach(function (p) { i = 3 * p[0]; D[i] += a.x * p[1]; D[i + 1] += a.y * p[1]; D[i + 2] += a.z * p[1]; }); (G.mirror || []).forEach(function (p) { i = 3 * p[0]; D[i] += m.x * p[1]; D[i + 1] += m.y * p[1]; D[i + 2] += m.z * p[1]; });
    } else {
      var h = hit(e); if (!h || h.object !== G.o) return; var nn = h.face.normal.clone().transformDirection(G.o.matrixWorld), L = near(G.o, h.point, nn, rad(G.o)), S = Float32Array.from(D), lk = G.lk; ringAt(h);
      L.forEach(function (p) { i = p[0]; var q = p[1] * str * .5; if (tool === 'erase') { for (k = 0; k < 3; k++) D[3 * i + k] = S[3 * i + k] * (1 - q); return; } var nb = lk.nb[lk.g[i]], s = [0, 0, 0]; if (!nb.length) return; for (var j = 0; j < nb.length; j++) for (k = 0; k < 3; k++) s[k] += S[3 * lk.first[nb[j]] + k] / nb.length; for (k = 0; k < 3; k++) D[3 * i + k] = S[3 * i + k] + (s[k] - S[3 * i + k]) * q; });
    }
    G.n++; setShape(G.f, D); var v = {}; v[cur] = 1; put(G.o, v); C.drawScene();
  }
  function finish(ok) { var g = G, v = {}; G = null; v[cur] = 1; if (!g.n) return; var now = g.f.shapes; g.f.shapes = g.old.shapes; put(g.o, v); if (!ok) { C.drawScene(); return; } C.pushHistory('Edit face shape'); g.f.shapes = now; put(g.o, v); save(); C.drawScene(); }
  function ringAt(h) { if (!ring) { var a = []; for (var i = 0; i < 48; i++) a.push(Math.cos(i / 24 * Math.PI), Math.sin(i / 24 * Math.PI), 0); var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(a, 3)); ring = new T.LineLoop(g, new T.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); ring.renderOrder = 999; ring.raycast = function () {}; ring.userData.pjHelper = 1; ring.userData.keep = 1; C.scene.add(ring); } ring.visible = !!h && step === 'shape' && !tap; if (ring.visible) { ring.position.copy(h.point); ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), h.face.normal.clone().transformDirection(h.object.matrixWorld)); ring.scale.setScalar(rad(h.object)); } }
  function down(e) {
    if (!active || e.target !== C.cv || e.__pjRt) return; if (G) { if (e.pointerType !== 'mouse') { var g = G; finish(false); hand(g.id, g.x, g.y); passed.add(e.pointerId); } else e.stopImmediatePropagation(); return; }
    if (passed.size || !(tap || (step === 'shape' && cur && lead())) || (e.pointerType === 'mouse' && (e.button || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey))) { passed.add(e.pointerId); return; }
    var h = hit(e); if (!h) { passed.add(e.pointerId); return; } if (window.PJQuest && PJQuest.arm) PJQuest.arm();
    if (tap) { hold = { id: e.pointerId, x: e.clientX, y: e.clientY }; passed.add(e.pointerId); return; } /* a tap marks a spot, a drag still turns the view */
    e.stopImmediatePropagation(); e.preventDefault(); try { C.cv.setPointerCapture(e.pointerId); } catch (x) {} start(e, h); if (tool !== 'move' && !raf) raf = requestAnimationFrame(flush); else G.q = [];
  }
  function move(e) { if (!active) return; if (G && e.pointerId === G.id) { e.stopImmediatePropagation(); G.x = e.clientX; G.y = e.clientY; G.q = [{ clientX: e.clientX, clientY: e.clientY }]; if (!raf) raf = requestAnimationFrame(flush); } else if (!G && step === 'shape' && e.pointerType === 'mouse' && !e.buttons && e.target === C.cv && cur) { ringAt(hit(e)); C.drawScene(); } }
  function up(e) {
    passed.delete(e.pointerId); if (hold && hold.id === e.pointerId) { var p = hold; hold = null; if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 9) { var h = hit(e); if (h) { marks[SPOTS[tap.i][0]] = restPoint(tap.o, h); (tap.seen = tap.seen || []).push(h.point.x, h.point.y, h.point.z); var o = tap.o; setTimeout(function () { if (tap && C.sel !== o) C.select(o); }, 0); dot(); next(); } } return; }
    if (!G || e.pointerId !== G.id) return; e.stopImmediatePropagation(); flush(); finish(e.type === 'pointerup');
  }
  function hand(id, x, y) { passed.add(id); try { var ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 }); ev.__pjRt = true; C.cv.dispatchEvent(ev); } catch (err) {} }

  /* ---------- panel ---------- */
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; }
  function btn(p, t, f, c, on) { var b = el('button', c, t); b.onclick = f; if (on !== undefined) b.setAttribute('aria-pressed', String(!!on)); p.append(b); return b; }
  function group(p, t) { var g = el('div', 'rt-g'); g.append(el('small', '', t)); p.append(g); return g; }
  function range(p, t, a, b, s, v, f, name) { var l = el('label'), h = el('span', '', t + ' '), o = el('output', '', Math.round(v * 100) + '%'), i = el('input'); i.type = 'range'; i.min = a; i.max = b; i.step = s; i.value = v; i.setAttribute('aria-label', t); if (name) i.dataset.fs = name; i.oninput = function () { o.textContent = Math.round(i.value * 100) + '%'; f(+i.value); }; h.append(o); l.append(h, i); p.append(l); return i; }
  function setStep(k) { if (step === k && k !== 'shape') return; var o = lead(); step = k; tap = null; if (dots) dot(); if (ring) ring.visible = false; if (o) { if (k === 'shape') { if (names(o).indexOf(cur) < 0) cur = names(o)[0] || null; choose(cur); return; } show(o, k === 'setup' ? {} : face(o).val); } draw(); }
  function sliders() { if (!bar) return; var o = lead(), f = o && face(o); if (!f) return; bar.querySelectorAll('[data-fs]').forEach(function (i) { if (document.activeElement === i) return; var v = f.val[i.dataset.fs] || 0; i.value = v; i.previousSibling.lastChild.textContent = Math.round(v * 100) + '%'; }); }
  function draw() {
    if (!bar || !active) return; var body = bar.querySelector('.rt-body'), sc = body.scrollTop, o = lead(), g, r, f = o && face(o); body.textContent = ''; bar.dataset.at = tap ? 'tap' : step === 'shape' ? 'fix' : 'start'; if (!o && step !== 'setup') step = 'setup';
    bar.querySelectorAll('[data-step]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.step === step)); b.disabled = !o && b.dataset.step !== 'setup'; });
    if (tap) { var s = SPOTS[tap.i]; g = group(body, 'Tap ' + (tap.i + 1) + ' of ' + SPOTS.length); var v = el('div'); v.innerHTML = pic(tap.i); g.append(v, el('b', 'pf-t', s[1])); if (s[2]) g.append(el('p', 'rt-help', s[2])); r = el('div', 'rt-row'); if (tap.i) btn(r, 'Back', function () { tap.i--; delete marks[SPOTS[tap.i][0]]; tap.seen && tap.seen.splice(-3); dot(); draw(); }); btn(r, s[3] === 'mouth' ? 'No mouth' : s[3] === 'eye' ? 'No eyelids' : 'No brows', skipGroup); btn(r, 'Stop', function () { tap = null; dot(); draw(); }); g.append(r); return; }
    if (step === 'setup') {
      g = group(body, o ? 'Face: ' + o.name : 'Pick the head'); var L = C.objs.filter(function (m) { return m.isMesh && m.visible && !m.userData.locked && m.geometry && m.geometry.attributes.position; }), t = C.sel && L.indexOf(C.sel) >= 0 ? C.sel : o; if (t && face(t)) t = leadOf(t);
      if (!t) { g.append(el('p', 'rt-help', L.length ? 'Which object is the head or the whole body?' : 'Add or show your character first.')); L.slice(0, 12).forEach(function (m) { btn(g, m.name, function () { C.select(m); draw(); }); }); return; }
      g.append(el('p', 'rt-help', 'Tap nine spots on ' + t.name + ' and we build the smiles, blinks and brows. Works best with the mouth and eyes modelled.')); btn(g, face(t) ? 'Build them again' : 'Make them for me', function () { startTap(t); }, 'rt-done'); if (!face(t)) btn(g, 'Start with an empty shape', function () { empty(t); }); if (L.length > 1) btn(g, 'Pick another object', function () { C.select(null); draw(); });
      if (face(t)) { g = group(body, 'Remove'); btn(g, 'Remove all face shapes', function () { var ld = leadOf(t); show(ld, {}); C.pushHistory('Remove face shapes'); parts(ld).forEach(function (q) { delete q.userData.face; }); save(); draw(); }); } return;
    }
    var N = names(o);
    if (step === 'shape') {
      var tl = el('div', 'rt-tools'); tl.setAttribute('role', 'toolbar'); [['move', 'Move'], ['smooth', 'Smooth'], ['erase', 'Undo part']].forEach(function (x) { btn(tl, x[1], function () { tool = x[0]; draw(); }, '', tool === x[0]); }); body.append(tl);
      var js = el('div', 'wt-j'); N.forEach(function (n) { btn(js, n, function () { choose(n); }, '', n === cur); }); btn(js, '+ New', function () { newShape(o); }); body.append(js); body.append(el('p', 'rt-help', !cur ? 'Make a new shape first.' : tool === 'move' ? 'Drag the skin to change "' + cur + '". Move only what this shape is for.' : tool === 'smooth' ? 'Rub over lumps to even them out.' : 'Rub to bring part of the face back to neutral.'));
      if (cur) { g = group(body, 'Brush'); range(g, 'Size', .1, 1, .02, size, function (x) { size = x; }); range(g, 'Strength', .1, 1, .05, str, function (x) { str = x; }); if (!F.other(cur)) btn(g, 'Same on both sides', function () { sym = !sym; draw(); }, '', sym); g = group(body, cur); if (F.other(cur)) btn(g, 'Copy to ' + F.other(cur), function () { across(o); }); r = el('div', 'rt-row'); btn(r, 'Rename', function () { rename(o); }); btn(r, 'Delete', function () { remove(o); }); g.append(r); }
      body.scrollTop = sc; var on = js.querySelector('[aria-pressed=true]'); if (on) { js.scrollLeft = on.offsetLeft - 30; js.scrollTop = on.offsetTop - 30; } return;
    }
    g = group(body, 'Quick faces'); r = el('div', 'pf-l'); Object.keys(F.LOOKS).forEach(function (n) { var need = Object.keys(F.look(n)); if (need.length && !need.some(function (k) { return N.indexOf(k) >= 0; })) return; btn(r, n, function () { look(n); }); }); g.append(r); btn(g, 'Relax face', function () { look(null); });
    g = group(body, 'Animate'); var fr = Math.round(C.frame), hk = f.keys.some(function (k) { return k.f === fr; }); r = el('div', 'rt-row'); btn(r, 'Key at frame ' + fr, key, 'rt-done'); if (hk) btn(r, 'Remove key', unkey); g.append(r); g.append(el('p', 'rt-help', f.keys.length ? f.keys.length + (f.keys.length === 1 ? ' key' : ' keys') + '. Move the timeline, change the face, key again.' : 'Set a face, key it. Move the timeline, set another, key it.'));
    g = group(body, 'Sliders'); if (N.some(function (n) { return F.other(n); })) btn(g, 'Move both sides together', function () { both = !both; draw(); }, '', both);
    N.forEach(function (n) { if (both && / R$/.test(n) && N.indexOf(F.other(n)) >= 0) return; range(g, both && / L$/.test(n) && N.indexOf(F.other(n)) >= 0 ? n.slice(0, -2) : n, 0, 1, .01, f.val[n] || 0, function (v) { if (!g._h) { g._h = 1; C.pushHistory('Move face sliders'); setTimeout(function () { g._h = 0; }, 1500); } setVal(n, v); }, n).onchange = save; }); body.scrollTop = sc;
  }
  function build() {
    if (bar) return; bar = el('section'); bar.id = 'pjFaceBar'; bar.setAttribute('aria-label', 'Face shapes'); bar.innerHTML = '<div class="rt-steps" role="tablist" aria-label="Face steps">' + [['setup', 'Set up'], ['shape', 'Shape'], ['act', 'Act']].map(function (x, i) { return '<button type="button" role="tab" data-step="' + x[0] + '"><b>' + (i + 1) + '</b><span>' + x[1] + '</span></button>'; }).join('') + '</div><div class="rt-body"></div>';
    bar.addEventListener('click', function (e) { var b = e.target.closest('[data-step]'); if (b) setStep(b.dataset.step); });
    var base = document.getElementById('pj-retopo-css'), wc = document.getElementById('pj-weights-css'), st = el('style'); st.id = 'pj-face-css'; st.textContent = (base ? base.textContent.replace(/#pjRetopoBar/g, '#pjFaceBar').replace(/pj-retopo/g, 'pj-face') : '') + '#pjFaceBar .rt-steps{grid-template-columns:repeat(3,minmax(0,1fr))!important}#pjFaceBar .wt-j{position:relative;display:flex;flex-wrap:wrap;gap:4px;max-height:148px;overflow:auto;scrollbar-width:thin}#pjFaceBar .wt-j button{flex:1 0 auto;min-height:36px;font-size:11px}#pjFaceBar .pf-l{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:4px}#pjFaceBar .pf-t{font-size:15px;text-align:center}' +
      '@media (pointer:coarse){#pjFaceBar .wt-j button{min-height:44px}}@media (max-width:760px) and (orientation:portrait),(max-width:760px) and (min-height:541px){#pjFaceBar .rt-tools{grid-template-columns:none!important}#pjFaceBar .wt-j{flex-wrap:nowrap;max-height:none;overflow:auto hidden;touch-action:pan-x}#pjFaceBar[data-at=fix] .rt-body{max-height:min(200px,25dvh)!important}#pjFaceBar[data-at=tap] .rt-body{max-height:none!important}}' +
      /* acting needs the timeline, so it stays on a phone here */ '@media (max-width:760px){html body.pj-face #shell#shell>#tl#tl#tl{display:flex!important}}';
    document.head.append(st); document.querySelector('#shell').append(bar);
  }
  function enter() { if (active) return; active = true; build(); B.classList.add('pj-face'); step = lead() ? 'act' : 'setup'; draw(); dispatchEvent(new Event('resize')); }
  function leave() { if (!active) return; if (G) finish(true); active = false; tap = null; if (dots) dot(); if (ring) ring.visible = false; var o = lead(); if (o && step !== 'act') show(o, face(o).val); step = 'act'; B.classList.remove('pj-face'); C.drawScene(); dispatchEvent(new Event('resize')); }
  function init() {
    C = window.__pjCore; K = window.__pjSkin; if (!C || !K || !window.__pjGraph || !document.querySelector('#shell')) return false; T = C.THREE;
    addEventListener('pointerdown', down, true); addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    addEventListener('pj:frameChanged', function (e) { frame(e.detail.frame); if (active && step === 'act' && !e.detail.playing) { clearTimeout(init.t); init.t = setTimeout(draw, 120); } });
    var sel = null; setInterval(function () { if (active && !G && !tap && C.sel !== sel) { sel = C.sel; if (step === 'setup' || !lead()) draw(); } }, 250);
    var f = function () { if (B.dataset.ws === 'Face') enter(); else leave(); }; new MutationObserver(f).observe(B, { attributes: true, attributeFilter: ['data-ws'] }); f(); return true;
  }
  root.PJFace = { maths: F, doc: doc, snap: snap, unsnap: unsnap, copy: copy, frame: frame, toExport: toExport, tracks: tracks, fromMorph: fromMorph, keysOf: function (o) { var f = o.userData.face; return f && !f.lead && f.keys.length ? f.keys : null; }, build: function (o, m) { marks = m; make(o); }, look: look, set: setVal, key: key, step: setStep, choose: choose, across: function () { across(lead()); }, tapState: function () { return tap && SPOTS[tap.i][0]; }, start: startTap, names: function () { var o = lead(); return o ? names(o) : []; }, state: function () { var o = lead(), f = o && face(o); return { active: active, step: step, cur: cur, parts: o ? parts(o).length : 0, val: f && f.val, keys: f && f.keys.length }; } };
  var tries = 0; (function wait() { if (!init() && tries++ < 100) setTimeout(wait, 120); })();
})(typeof window !== 'undefined' ? window : this);
