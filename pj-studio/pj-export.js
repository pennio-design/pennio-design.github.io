/* PJ Studio: animation export.
   Renders the timeline frame by frame with the Render settings, then writes either
   - an MP4 (H.264, no audio), encoded in the browser with WebCodecs and wrapped by the small muxer below, or
   - a PNG sequence, in ZIP files (stored, not compressed: PNG is already compressed), split into parts so a long
     sequence does not have to sit in memory at once.
   Nothing leaves the device. MP4 needs a browser whose VideoEncoder supports H.264 (Chrome, Edge, Safari 16.4+,
   Android Chrome). Where it does not, the PNG sequence still works. */
(function () {
  "use strict";
  const B = () => window.__pjExportBridge;
  const enc = new TextEncoder();

  /* ---------- ZIP (store) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zipBlob(files) { /* files: [{name, data: Uint8Array}] */
    const parts = [], central = []; let off = 0;
    const dt = new Date(), dosT = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1), dosD = ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
    files.forEach(f => {
      const nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosT, true); h.setUint16(12, dosD, true);
      h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
      parts.push(h.buffer, nm, f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dosT, true); c.setUint16(14, dosD, true);
      c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
      central.push(c.buffer, nm);
      off += 30 + nm.length + f.data.length;
    });
    let csz = 0; central.forEach(x => csz += x.byteLength !== undefined ? x.byteLength : x.length);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }

  /* ---------- MP4 muxer (one H.264 track, no B-frames) ---------- */
  function mp4(samples, avcC, W, H, fps) {
    const TS = 90000, dur = Math.round(TS / fps), N = samples.length;
    const u32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], u16 = v => [(v >> 8) & 255, v & 255];
    const cat = a => { let n = 0; a.forEach(x => n += x.length); const o = new Uint8Array(n); let p = 0; a.forEach(x => { o.set(x, p); p += x.length; }); return o; };
    const box = (t, ...c) => { const b = cat(c.map(x => x instanceof Uint8Array ? x : Uint8Array.from(x))); return cat([Uint8Array.from([...u32(b.length + 8), ...[...t].map(ch => ch.charCodeAt(0))]), b]); };
    const full = (t, ver, fl, ...c) => box(t, [ver, (fl >> 16) & 255, (fl >> 8) & 255, fl & 255], ...c);
    const zeros = n => new Uint8Array(n);
    const matrix = [...u32(0x10000), 0, 0, 0, 0, 0, 0, ...u32(0x10000), 0, 0, 0, 0, 0, 0, ...u32(0x40000000)].slice(0);
    const mat = Uint8Array.from([...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)]);
    const total = N * dur;
    const sync = []; samples.forEach((s, i) => { if (s.key) sync.push(i + 1); });
    const stsd = full('stsd', 0, 0, u32(1), box('avc1', zeros(6), u16(1), zeros(16), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(0x18), u16(0xFFFF), box('avcC', avcC)));
    const sizes = new Uint8Array(N * 4); const dv = new DataView(sizes.buffer); samples.forEach((s, i) => dv.setUint32(i * 4, s.data.length));
    const syncB = new Uint8Array(sync.length * 4); const sv = new DataView(syncB.buffer); sync.forEach((v, i) => sv.setUint32(i * 4, v));
    const stblNoCo = (co) => box('stbl', stsd, full('stts', 0, 0, u32(1), u32(N), u32(dur)), full('stss', 0, 0, u32(sync.length), syncB), full('stsc', 0, 0, u32(1), u32(1), u32(N), u32(1)), full('stsz', 0, 0, u32(0), u32(N), sizes), full('stco', 0, 0, u32(1), u32(co)));
    const moov = co => box('moov', full('mvhd', 0, 0, u32(0), u32(0), u32(TS), u32(total), u32(0x10000), u16(0x100), zeros(10), mat, zeros(24), u32(2)),
      box('trak', full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(total), zeros(8), u16(0), u16(0), u16(0), u16(0), mat, u32(W * 65536), u32(H * 65536)),
        box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(TS), u32(total), u16(0x55C4), u16(0)), full('hdlr', 0, 0, u32(0), [...'vide'].map(c => c.charCodeAt(0)), zeros(12), [...'PJ Studio\0'].map(c => c.charCodeAt(0))),
          box('minf', full('vmhd', 0, 1, zeros(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stblNoCo(co)))));
    const ftyp = box('ftyp', [...'isom'].map(c => c.charCodeAt(0)), u32(512), [...'isomiso2avc1mp41'].map(c => c.charCodeAt(0)));
    const m0 = moov(0), off = ftyp.length + m0.length + 8, mv = moov(off);
    let dsz = 0; samples.forEach(s => dsz += s.data.length);
    const mh = Uint8Array.from([...u32(dsz + 8), ...[...'mdat'].map(c => c.charCodeAt(0))]);
    return new Blob([ftyp, mv, mh, ...samples.map(s => s.data)], { type: 'video/mp4' });
  }

  /* ---------- helpers ---------- */
  function save(blob, name) { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(u); }, 4000); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pad = (n, w) => String(n).padStart(w, '0');
  const safe = s => String(s || 'PJ-Studio').replace(/[^\w.-]+/g, '_');
  const toBlob = c => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('image too large for this device')), 'image/png'));

  async function pickCodec(W, H, fps, bitrate) {
    if (typeof VideoEncoder === 'undefined') return null;
    const list = W * H > 2100000 ? ['avc1.640033', 'avc1.640032', 'avc1.64002A'] : ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
    for (const codec of list) { try { const r = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate, framerate: fps, avc: { format: 'avc' } }); if (r.supported) return codec; } catch (e) {} }
    return null;
  }

  let running = false;
  async function run(kind) {
    const br = B(); if (!br) return;
    if (running || br.busy()) { br.toast('A render is already running.'); return; }
    const SO = br.SO(), fps = SO.fps || 24, a = Math.min(SO.fa == null ? 0 : SO.fa, SO.fb == null ? 120 : SO.fb), b = Math.max(SO.fa == null ? 0 : SO.fa, SO.fb == null ? 120 : SO.fb), n = b - a + 1;
    const preset = SO.preset || 'Standard';
    running = true; br.stopPlay();
    const was = br.getFrame(), X = { stop: null };
    br.rpShow();
    const el = br.RP.el; if (!el) { running = false; return; }
    el.querySelector('#rpK').textContent = 'Finish now'; el.querySelector('#rpK').onclick = () => { X.stop = 'keep'; br.RP.stop = 'cancel'; };
    el.querySelector('#rpC').onclick = () => { X.stop = 'cancel'; br.RP.stop = 'cancel'; };
    const say = t => { const s = el.querySelector('#rpS'); if (s) s.textContent = t; };
    const t0 = performance.now(), name = safe(br.name());
    let enc_ = null, samples = [], avcC = null, W = 0, H = 0, encErr = null, zipFiles = [], zipBytes = 0, part = 1, lastF = a - 1, firstOut = null;
    try {
      for (let f = a; f <= b; f++) {
        if (X.stop) break;
        br.setFrame(f); await sleep(0);
        const r = await br.render({}); if (!r) break;
        const c = r.canvas, i = f - a;
        if (i === 0) {
          W = c.width & ~1; H = c.height & ~1; firstOut = { W, H };
          if (kind === 'mp4') {
            const px = W * H, bitrate = Math.round(Math.min(80e6, Math.max(4e6, 18e6 * (px / 2073600) * (fps / 24) ** 0.6 * (preset === 'Draft' ? .6 : preset === 'Ultra' ? 1.6 : 1))));
            const codec = await pickCodec(W, H, fps, bitrate);
            if (!codec) throw new Error('This browser cannot encode H.264 video. Export the PNG sequence instead.');
            enc_ = new VideoEncoder({ output: (ch, meta) => { const d = new Uint8Array(ch.byteLength); ch.copyTo(d); if (meta && meta.decoderConfig && meta.decoderConfig.description) avcC = new Uint8Array(meta.decoderConfig.description); samples.push({ data: d, key: ch.type === 'key' }); }, error: e => { encErr = e; } });
            enc_.configure({ codec, width: W, height: H, bitrate, framerate: fps, latencyMode: 'quality', avc: { format: 'avc' } });
          }
        }
        if (kind === 'mp4') {
          while (enc_.encodeQueueSize > 4) await sleep(10);
          const vf = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps), visibleRect: { x: 0, y: 0, width: W, height: H } });
          enc_.encode(vf, { keyFrame: i % Math.max(1, Math.round(fps)) === 0 }); vf.close();
          if (encErr) throw encErr;
        } else {
          const blob = await toBlob(c), u8 = new Uint8Array(await blob.arrayBuffer());
          zipFiles.push({ name: name + '_' + pad(f, 4) + '.png', data: u8 }); zipBytes += u8.length;
          if (zipBytes > 120 * 1048576) { save(zipBlob(zipFiles), name + '_png_part' + part + '.zip'); part++; zipFiles = []; zipBytes = 0; await sleep(400); }
        }
        lastF = f;
        br.rpSet(i + 1, n, t0); const T = el.querySelector('#rpT'); if (T) T.textContent = 'Frame ' + (i + 1) + ' of ' + n + ' (' + W + ' \u00d7 ' + H + ')';
        await sleep(0);
      }
      const done = lastF - a + 1;
      if (X.stop === 'cancel' || done <= 0) { br.toast('Export cancelled. Nothing was saved.'); return; }
      say('Writing the file\u2026');
      if (kind === 'mp4') {
        await enc_.flush(); enc_.close(); if (encErr) throw encErr;
        if (!avcC || !samples.length) throw new Error('The encoder returned no video.');
        const blob = mp4(samples, avcC, W, H, fps); save(blob, name + '_' + W + 'x' + H + '_' + fps + 'fps.mp4');
        br.toast('MP4 saved: ' + done + ' frames, ' + (done / fps).toFixed(1) + ' s, ' + (blob.size / 1048576).toFixed(1) + ' MB. No audio.');
      } else {
        if (zipFiles.length) save(zipBlob(zipFiles), name + '_png_' + (part > 1 ? 'part' + part : 'sequence') + '.zip');
        br.toast('PNG sequence saved: ' + done + ' frames in ' + part + ' ZIP file' + (part > 1 ? 's' : '') + '. If the browser asked, allow multiple downloads.');
      }
    } catch (e) {
      console.warn(e); br.toast('Export stopped: ' + (e && e.message || e));
      try { if (enc_ && enc_.state !== 'closed') enc_.close(); } catch (x) {}
    } finally {
      br.rpHide(); running = false; br.setFrame(was);
    }
  }
  window.PJExport = { run, _mp4: mp4, _zip: zipBlob };
})();
