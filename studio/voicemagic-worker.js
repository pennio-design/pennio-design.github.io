/* Runs the voice magic (auto-tune, harmony, double) off the page, so a long take never freezes the Studio. */
importScripts("/studio/voicemagic.js");
self.onmessage = e => {
  const { id, x, sr, opts } = e.data || {};
  try { const r = self.PennioVoiceMagic.render(x, sr, opts); self.postMessage({ id, L: r.L, R: r.R, report: r.report }, [r.L.buffer, r.R.buffer]); }
  catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
