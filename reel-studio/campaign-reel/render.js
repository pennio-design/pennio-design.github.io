/* Renders scene.html (or SCENE=scene-v1.html) to an MP4: node render.js out.mp4
   Needs Playwright, ffmpeg, and the site served on :3000 (python3 -m http.server 3000 from the repo root).
   Steps scene.html's render(t) frame by frame at 30 fps, pipes the frames to ffmpeg, and muxes the soundtrack made by audio.py. */
const { chromium } = require('playwright'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const out = path.resolve(process.argv[2] || 'pennio-campaign-reel.mp4'), base = process.env.BASE || 'http://localhost:3000';
const FPS = 30, tmpWav = path.join(os.tmpdir(), 'pennio-reel.wav');
/* MUSIC=/path/track.mp3 (optional MUSIC_START seconds, MUSIC_DUR seconds) uses a licensed track instead of audio.py; the mp3 is never committed. */
if (process.env.MUSIC) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', process.env.MUSIC_START || '0', '-t', process.env.MUSIC_DUR || '60', '-i', process.env.MUSIC, '-af', 'afade=t=out:st=' + (Number(process.env.MUSIC_DUR || 60) - 2) + ':d=2,alimiter=limit=0.7:level=false', '-ac', '2', '-ar', '44100', tmpWav], { stdio: 'inherit' });
else execFileSync('python3', [path.join(__dirname, 'audio.py'), tmpWav], { stdio: 'inherit' });
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await p.goto(base + '/reel-studio/campaign-reel/' + (process.env.SCENE || 'scene.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600);
  const dur = await p.evaluate(() => window.DURATION), frames = Math.round(dur * FPS);
  /* voice-over: a scene may export window.VO = [{f:'voice/line-1.wav', t:seconds}]; with MUSIC the lines are mixed over the track, which ducks under the voice */
  const vo = await p.evaluate(() => window.VO || null);
  /* ORIGINAL=1: compose the original soundtrack (audio-orig.py) from the scene's cues instead of using a licensed MUSIC file */
  let musicFile = process.env.MUSIC, musicStart = process.env.MUSIC_START || '0';
  if (process.env.ORIGINAL) {
    const cues = await p.evaluate(() => window.CUES), orig = path.join(os.tmpdir(), 'pennio-orig.wav');
    execFileSync('python3', [path.join(__dirname, 'audio-orig.py'), orig, ...cues.map(String)], { stdio: 'inherit' }); musicFile = orig; musicStart = '0';
  }
  if (musicFile && vo && vo.length) {
    const args = ['-y', '-loglevel', 'error', '-ss', musicStart, '-t', String(dur), '-i', musicFile];
    vo.forEach(v => args.push('-i', path.join(__dirname, v.f)));
    const parts = vo.map((v, i) => `[${i + 1}:a]adelay=${Math.round(v.t * 1000)}|${Math.round(v.t * 1000)},aformat=channel_layouts=stereo[v${i}]`);
    parts.push(vo.map((v, i) => `[v${i}]`).join('') + `amix=inputs=${vo.length}:normalize=0:dropout_transition=0,apad=whole_dur=${dur}[vo]`, '[vo]asplit[vo1][vo2]',
      `[0:a]aformat=channel_layouts=stereo,volume=${process.env.MUSIC_GAIN || '0.75'},afade=t=out:st=${dur - 2}:d=2[m]`,
      '[m][vo2]sidechaincompress=threshold=0.015:ratio=9:attack=15:release=450[md]', '[md][vo1]amix=inputs=2:normalize=0:duration=first[mx]');
    args.push('-filter_complex', parts.join(';'), '-map', '[mx]', '-ac', '2', '-ar', '44100', tmpWav);
    execFileSync('ffmpeg', args, { stdio: 'inherit' });
  }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', tmpWav,
    '-t', String(dur), '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-af', ((process.env.MUSIC || process.env.ORIGINAL) ? 'volume=0.85,alimiter=limit=0.9:level=false' : 'lowpass=f=14000,volume=0.62'), '-c:a', 'aac', '-b:a', '224k', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < frames; i++) {
    await p.evaluate(t => window.render(t), i / FPS);
    const buf = await p.screenshot({ type: 'jpeg', quality: 94 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close();
  console.log('wrote', out, (fs.statSync(out).size / 1048576).toFixed(1) + ' MB');
})();
