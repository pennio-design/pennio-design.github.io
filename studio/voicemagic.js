/* Voice magic for the Studio: gentle auto-tune, a diatonic harmony line and a double, all from one mono take.
   Pure and dependency-free, so it runs in Node tests and in the page.

   How it works: the pitch is tracked with YIN on a 4x downsampled copy (fast enough for a three-minute take on a phone),
   the voiced stretches are cut into notes wherever the pitch steps by more than about half a semitone, and each note is
   shifted as a whole (resample, then stretch back to its own length), so vibrato and slides inside a note are kept.
   That is the natural kind of tuning, not the robotic kind: strength 1 puts each note's centre on the nearest note of the key.

   render(x, sr, {key, scale, tune, harmony, double}) -> {L, R, report}  (x is a Float32Array, mono) */
(function (root) {
  "use strict";
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11] };
  const median = a => { if (!a.length) return 0; const s = a.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  const hz2midi = f => 69 + 12 * Math.log2(f / 440);

  /* YIN on a downsampled copy: f0 in Hz per hop (0 where unvoiced) */
  function track(x, sr, hopSec) {
    const D = 4, dsr = sr / D, n = Math.floor(x.length / D), y = new Float32Array(n);
    let a = 0, b = 0; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < D; j++) { const v = x[i * D + j]; a += .45 * (v - a); b += .45 * (a - b); s += b; } y[i] = s / D; }
    const W = Math.round(dsr * .04), tmin = Math.floor(dsr / 800), tmax = Math.ceil(dsr / 70), hop = Math.max(1, Math.round(dsr * (hopSec || .015)));
    const frames = Math.max(0, Math.floor((n - W - tmax) / hop)), f0 = new Float32Array(frames), rms = new Float32Array(frames), d = new Float32Array(tmax + 1);
    for (let f = 0; f < frames; f++) {
      const st = f * hop; let e = 0; for (let i = 0; i < W; i++) e += y[st + i] * y[st + i]; rms[f] = Math.sqrt(e / W);
      for (let t = 1; t <= tmax; t++) { let s = 0; for (let i = 0; i < W; i++) { const v = y[st + i] - y[st + i + t]; s += v * v; } d[t] = s; }
      let run = 0, best = -1; for (let t = 1; t <= tmax; t++) { run += d[t]; d[t] = d[t] * t / (run || 1e-12); }
      for (let t = tmin + 1; t < tmax; t++) if (d[t] < .15 && d[t] <= d[t - 1] && d[t] <= d[t + 1]) { best = t; break; }
      if (best > 0) { const a0 = d[best - 1], a1 = d[best], a2 = d[best + 1], den = a0 - 2 * a1 + a2, sh = den ? .5 * (a0 - a2) / den : 0; f0[f] = dsr / (best + sh); }
    }
    const gate = (median(Array.from(rms).filter(v => v > 0)) || 0) * .25;
    for (let f = 0; f < frames; f++) if (rms[f] < gate) f0[f] = 0;
    return { f0, hop: hop * D, frames };
  }

  /* notes: voiced runs, cut wherever the pitch steps by more than ~0.6 semitone for two frames */
  function notes(an) {
    const { f0, hop } = an, out = []; let cur = null;
    const close = () => { if (cur && cur.m.length >= 4) out.push({ a: cur.a * hop, b: (cur.e + 1) * hop, midi: median(cur.m) }); cur = null; };
    for (let f = 0; f < f0.length; f++) {
      if (!f0[f]) { close(); continue; }
      const m = hz2midi(f0[f]);
      if (cur) { const ref = median(cur.m.slice(-6)); if (Math.abs(m - ref) > .6) { const nx = f0[f + 1] ? hz2midi(f0[f + 1]) : m; if (Math.abs(nx - ref) > .6) { close(); } } }
      if (!cur) cur = { a: f, e: f, m: [] };
      cur.e = f; cur.m.push(m);
    }
    close(); return out;
  }

  function nearestInKey(midi, key, scale) {
    const sc = SCALES[scale] || SCALES.minor; let best = null;
    for (let o = -1; o <= 10; o++) for (const s of sc) { const n = key + 12 * o + s; const d = Math.abs(n - midi); if (!best || d < best.d) best = { n, d }; }
    return best.n;
  }
  function stepInKey(note, key, scale, steps) {
    const sc = SCALES[scale] || SCALES.minor, rel = ((note - key) % 12 + 12) % 12, oct = Math.floor((note - key) / 12);
    let i = sc.indexOf(rel); if (i < 0) i = 0; const j = i + steps, o = oct + Math.floor(j / sc.length);
    return key + 12 * o + sc[((j % sc.length) + sc.length) % sc.length];
  }

  /* WSOLA, tuned for small pitch shifts: 24 ms frames, a +-4 ms search, and the match scored on every 4th sample.
     About 6x faster than the Tighten stretch, which needs finer matching because it moves syllables in time. */
  function stretch(x, len, sr) {
    const L = x.length, out = new Float32Array(len);
    if (L < 1200 || len < 1200) { for (let i = 0; i < len; i++) out[i] = x[Math.min(L - 1, Math.floor(i * L / len))]; return out; }
    const F = Math.max(512, Math.round(sr * .024) & ~3), H = F >> 1, S = Math.round(sr * .004), win = new Float32Array(F), wsum = new Float32Array(len + F);
    for (let i = 0; i < F; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * (i + .5) / F);
    const ratio = L / len; let nextIn = 0;
    for (let o = 0; o < len; o += H) {
      const nominal = Math.round(o * ratio); let best = Math.max(0, Math.min(L - F, nominal));
      if (o > 0) { let bs = -1e30; for (let d = -S; d <= S; d += 4) { const c = nominal + d; if (c < 0 || c + F > L) continue; let s = 0; for (let i = 0; i < F; i += 4) s += x[c + i] * x[nextIn + i]; if (s > bs) { bs = s; best = c; } } }
      for (let i = 0; i < F && o + i < len; i++) { const v = (best + i < L ? x[best + i] : 0) * win[i]; out[o + i] += v; wsum[o + i] += win[i]; }
      nextIn = Math.min(L - F, best + H);
    }
    for (let i = 0; i < len; i++) out[i] = wsum[i] > 1e-4 ? out[i] / wsum[i] : 0;
    return out;
  }

  /* shift one stretch of x by `semis`, keeping its length: resample, then WSOLA back */
  function shiftPiece(x, a, b, semis, sr) {
    const L = b - a, r = Math.pow(2, semis / 12), m = Math.max(2, Math.floor(L / r)), rs = new Float32Array(m);
    for (let i = 0; i < m; i++) { const p = a + i * r, k = Math.floor(p), t = p - k; rs[i] = (x[Math.min(b - 1, k)] || 0) * (1 - t) + (x[Math.min(b - 1, k + 1)] || 0) * t; }
    return stretch(rs, L, sr);
  }

  /* write each note's shifted copy over a copy of x, with short crossfades so the joins do not click */
  function shiftNotes(x, sr, list) {
    const out = Float32Array.from(x), X = Math.round(sr * .008);
    list.forEach(nt => {
      if (Math.abs(nt.semis) < .03) return;
      const a = Math.max(0, nt.a - X), b = Math.min(x.length, nt.b + X); if (b - a < 4 * X) return;
      const sh = shiftPiece(x, a, b, nt.semis, sr);
      for (let i = 0; i < b - a; i++) { const w = i < X ? i / X : (b - a - i < X ? (b - a - i) / X : 1); out[a + i] = out[a + i] * (1 - w) + sh[i] * w; }
    });
    return out;
  }

  /* a double: two slowly moving short delays, one per side, which is how a second take sits against the first */
  function doubleOf(x, sr) {
    const n = x.length, L = new Float32Array(n), R = new Float32Array(n);
    const tap = (out, base, depth, rate, ph) => { for (let i = 0; i < n; i++) { const dl = (base + depth * Math.sin(2 * Math.PI * rate * i / sr + ph)) * sr, p = i - dl, k = Math.floor(p), t = p - k; out[i] = k >= 0 && k + 1 < n ? x[k] * (1 - t) + x[k + 1] * t : 0; } };
    tap(L, .018, .0022, .31, 0); tap(R, .027, .0025, .47, 1.7); return [L, R];
  }

  function render(x, sr, o) {
    o = o || {}; const key = ((o.key | 0) % 12 + 12) % 12, scale = o.scale === "major" ? "major" : "minor", strength = Math.max(0, Math.min(1, +o.tune || 0));
    const an = track(x, sr), ns = notes(an), report = { notes: ns.length, tuned: 0, centsBefore: 0, centsAfter: 0, harmony: !!o.harmony, double: !!o.double };
    const off = ns.map(nt => { const t = nearestInKey(nt.midi, key, scale); return { nt, t, err: (nt.midi - t) * 100 }; });
    if (off.length) { report.centsBefore = Math.round(median(off.map(z => Math.abs(z.err)))); report.centsAfter = Math.round(report.centsBefore * (1 - strength)); }
    const main = strength > 0 ? shiftNotes(x, sr, off.map(z => ({ a: z.nt.a, b: z.nt.b, semis: (z.t - z.nt.midi) * strength }))) : Float32Array.from(x);
    report.tuned = strength > 0 ? off.filter(z => Math.abs(z.err) * strength >= 3).length : 0;
    const L = Float32Array.from(main), R = Float32Array.from(main);
    if (o.double) { const [dl, dr] = doubleOf(main, sr), g = Math.pow(10, -8 / 20); for (let i = 0; i < L.length; i++) { L[i] += dl[i] * g; R[i] += dr[i] * g; } }
    if (o.harmony) {
      const steps = o.harmonySteps || 2, hl = off.map(z => { const tn = strength > 0 ? z.t : z.nt.midi; const above = stepInKey(z.t, key, scale, steps); return { a: z.nt.a, b: z.nt.b, semis: above - z.t + (tn - z.nt.midi) }; });
      const h = shiftNotes(x, sr, hl), gate = new Float32Array(x.length), X = Math.round(sr * .01);
      ns.forEach(nt => { for (let i = Math.max(0, nt.a - X); i < Math.min(x.length, nt.b + X); i++) { const w = i < nt.a ? (i - nt.a + X) / X : (i >= nt.b ? (nt.b + X - i) / X : 1); gate[i] = Math.max(gate[i], w); } });
      const g = Math.pow(10, -7 / 20), dl = Math.round(sr * .006);
      for (let i = 0; i < L.length; i++) { const k = i - dl, v = k >= 0 ? h[k] * gate[k] * g : 0; L[i] += v * .8; R[i] += v; }
    }
    return { L, R, report };
  }

  const api = { render, track, notes, nearestInKey, stepInKey, shiftNotes, SCALES };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PennioVoiceMagic = api;
})(typeof self !== "undefined" ? self : this);
