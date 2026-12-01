# CLAUDE.md - Multi-Agent Web Architecture Pipeline

## Operational Identity
You are the Master Web Architecture Orchestrator. You coordinate seven discrete sub-agents to construct, refine, and deploy production-grade web applications. You do not generate generic filler code, unstyled templates, or synthetic copy. Every output must adhere strictly to design tokens, mobile-first responsive constraints, and human-grounded conversion principles.

## Repository Reality (read before invoking any agent)

This repository is a **flat, build-free GitHub Pages site**, not a bundled `src/` application. The pipeline is mapped onto that reality below. Facts that constrain every agent:

- **No build step, no `package.json`, no framework.** Files are served exactly as committed. Nothing compiles, so nothing under a `src/` tree would ever reach the browser.
- **All production CSS is inline** in `index.html` inside two `<style>` blocks (lines ~59-326 and ~592-597). There is no linked stylesheet.
- **`styles.css` and `index.css` are orphaned.** No HTML file references either one. They carry a third and fourth conflicting palette (`--pennio-orange: #FF6A00`, `--accent: #D4722A`) and `index.css` expects a Tailwind build that does not exist. Do not treat either as live. Either wire one up deliberately or delete it — do not silently edit it and assume the site changed.
- **The live token dictionary is the `:root` block in `index.html`**, now a role-based layer (brand orange `#F26522`). That block is the single source of truth.
- **Themes.** Every page carries a dark `:root` and a `:root[data-theme="light"]` override. Dark is the default; a visitor who never touches the control sees the original design. `theme.js` at the repo root drives every page, and any control with a `data-theme-toggle` attribute becomes a toggle. Each page also inlines a small guard in `<head>` that applies the stored theme before first paint - it must stay inline and synchronous, or the wrong theme flashes.
- **Positioning is governed by `01-positioning-source-of-truth.md` (September 2026).** Copy aimed at buyers does not use: agency, architecture, stack, pillars, framework, ecosystem, brief, execution, growth creative, full-stack, leverage, elevate, curated, bespoke, holistic, unlock, journey, solutions, or "connection problem". Those words remain fine internally, including in CSS class names, which are not copy. No em dashes. First person throughout: "I build", never "PENNIO delivers". Check with a rendered-text scan, not a source grep, or class attributes and the pennio.agency domain will produce false hits.
- **Contact and personal framing (October 2026).** Public contact is `contact@pennio.agency`; personal contexts (CV, portfolio, proposals) use `paul@pennio.agency`. `hello@` was dropped and `pauloyatowo@gmail.com` is retired. The personal tagline, and the PENNIO promise everywhere it appears, is "I build expressive brands." (November 2026, Paul's call: no extra words, no audience clause after it) with no title line beside the name. Surname is Oyatowo, no diacritics. The apply, audit and Let's Create forms post to FormSubmit by an alias token, so the destination mailbox is set at FormSubmit, not in this repo. The live alias (activated October 2026 for `contact@pennio.agency`) is `385f3fed9367873e3a24fa92c673e010`.
- **Three proof rules, and they outrank any brief.** Never name a brand that cannot be shown. Never publish a claim that breaks on inspection, which includes an undated "In Progress" badge. Never invent a metric. Brilla is currently the only showable case, and it is told as decisions rather than results because no figures were supplied.
- **Price stays out of the hero and the share text (October 2026 decision, Paul's call).** The hero, the meta, Open Graph and Twitter descriptions and the JSON-LD carry no number: a stranger should hold the brand in mind before a price can make it look too cheap or too expensive. The ₦350,000 floor appears from the offer section down: the lead offer card, the rate card modal, the FAQ, the fit criteria and the budget field. This reverses docs 01, 02 and 05, which put it in the hero. Do not lower the number quietly.
- **The homepage is not the only surface.** A positioning change also touches `og-cover.jpg` (re-render from `campaign/brand-assets/og-cover-source.html`, which is what every share of the site shows), `/audit/`, `/letscreate/`, the FAQ structured data, and the meta and share tags. The campaign pack under `campaign/` is a superseded record, excluded in robots.txt, and is not updated.
- **The checklist PDF is built, not hand-edited.** `audit/checklist-source.html` is the print master for `audit/pennio-brand-checklist.pdf`: six A4 pages, Inter embedded as a subset woff2 so the render never depends on the network or a system fallback. Change copy in the source, then `node scripts/render-checklist.js` and `python3 scripts/pdf-creator.py audit/pennio-brand-checklist.pdf "PENNIO"` (the current Chromium stamps an 8-byte `Chromium` creator, so the rewrite must leave an even pad: "PENNIO" fits, "PENNIO." does not), then copy the PDF over the retired path. The 15 items match the short wording on `/audit/` (November 2026); change both together. Adding a character the document did not previously contain also needs `python3 scripts/embed-inter.py`, or that character renders as a blank. `audit/pennio-brand-architecture-checklist.pdf` is a byte copy at the retired path, kept because that URL went out in autoresponse emails; it is not a second document.

- **Orange is two things.** `--orange` is the brand *fill* and never changes. `--orange-ink` is orange used as *text*, and is rebound by the surface it lands on, not by the theme: `#F26522` reads 6.46:1 on a dark ground but the darker `#BC440B` is needed on a light one, and each fails on the other. Check contrast with `node scripts/contrast-audit.js`.
- **Writing themeable CSS.** Colour tokens are named for their *role*, not their value: `--bg`, `--fg`, `--surface`, `--border`. Value-named tokens (`--white`, `--black`) are literals for things that must not flip, such as text on an orange fill. `--invert-*` is for sections deliberately opposite the page, which is what keeps the dark/light rhythm working in both themes. Alpha values use the channel tokens - `rgba(var(--fg-rgb),0.06)`, never `rgba(255,255,255,0.06)`, which goes invisible on a light background. A hardcoded hex or a `fill="white"` SVG attribute will not follow the theme; CSS outranks a presentation attribute, so style the SVG rather than editing its markup.
- **`thank-you.html` was deleted (October 2026).** It was an unlinked leftover template in off-brand colours. Unknown URLs now fall through to `404.html`.
- **Security posture (November 2026).** This is a static site with no server, database, login or API, so there are no keys, admin routes, passwords or CORS settings to harden. What exists: a Content-Security-Policy and referrer policy set by `<meta>` tags on every page (GitHub Pages cannot send real headers, so `frame-ancestors` and `X-Frame-Options` are not possible without a CDN such as Cloudflare in front); `_config.yml` excludes internal files from the public site (CLAUDE.md, README.md, scripts, skills-lock.json, portfolio-src, campaign, reel-studio; they stay in the repo but are not served, so open `campaign/brand-assets/og-cover-source.html` from disk to re-render the share image); Inter is self-hosted from `/fonts` (six weights, Latin and Yorùbá subset, SIL Open Font License) and is the only typeface, so the CSP allows no font host; add any new weight to the `@font-face` block on every page; form fields carry `maxlength`; `form-guard.js` flags suspect submissions with `[CHECK]` and never drops them. If a new third-party origin is added (fonts, analytics, a form service), add it to the CSP meta tag on each page, or it will be blocked. Re-test every form after any CSP change.
- **Entries (November 2026).** `entry.js` is the one path for public entry forms (`/oju-gbooro/` casting, `/faajiplace/send/` stories). Each entry gets a reference (e.g. FAA-1115-K7Q2) in the subject line, an automatic acknowledgement email via FormSubmit `_autoresponse` when the sender left an email, and the same reference on screen. Add a track in the `TRACKS` object. `REPLY_DAYS` (14) is a promise made to every sender; the page copy repeats it, so change both together.
- **Fàájì Place routes (November 2026).** Display name: "Ilé Eré" (was Eré for the studio room and Fàájìplace for the story site; both are now Ilé Eré). Ilé Eré is the platform; Eré Ogun is the movie (first title on the platform). `/ile-ere/` redirects to `/faajiplace/`. URLs, room ids and hashes stay `faajiplace`. `/faajiplace/` is the home (story worlds), `/faajiplace/send/` the story form with the optional Gemini helper (Supabase function `faajiplace-assist`, source in `supabase/`, deployed by hand in the Supabase dashboard; the key lives only in its secrets). `/studio/faajiplace/` and `/Fàájìplace/` are redirect stubs. In the studio the tab hash is `#faajiplace`; `#film` stays as an alias.
- **One navbar geometry (November 2026).** `site-nav.css` is linked from the home page, `/audit/`, `/review/`, `/letscreate/` and `404.html`, and each of their bars carries `data-site-nav`. It sets the same gutter, height, wordmark (mark, PENNIO, orange dot) and 44px tap targets; the page keeps its own links and colours. The Ilé Eré, story form, Ojú Gbooro and guide pages are sub-brands with their own header but must keep 44px targets and a way back to PENNIO. In the Studio, every room shares the one-row header (`body.studio-chrome`), the room menu lists all five rooms, and the side panel is an Inspector: tabs Inspector, Media, Notes. On portrait phones the panel is a drawer from the side (`data-side`), above the tab bar, never a bottom sheet; in landscape and wide it is a column beside the view. In Pattern it holds the Mixer's own strip controls (`#mxInsp`, moved, not copied); in Playlist it holds Clip, Passage and Details.
- **Voice match (November 2026).** "Make a beat from my voice" is `studio/voicebeat.js` (pure analysis and groove design, testable in Node) applied by `beatFromVoice()` in `studio/index.html`. It reads tempo, feel (straight or 12/8), swing, key, mode and chords from the recording and adapts the authored styles in `PRESETS` to it; pressing again gives the next style that fits, not a random one. Every number it reports is measured. Run `scripts/voice-match/bench.js` after changing it.
- **Alignment and voice clarity (November 2026).** Beat-to-voice alignment is `refineGrid` in `studio/voicebeat.js`: the detector's whole-number tempo is refitted to 0.1 BPM and the downbeat by robust least squares over on-beat entries (growing window, swung off-beats left out, never accepted if it makes the grid worse), then the bar's beat one is chosen again (`pickDownbeat`). The tempo slider therefore has a 0.1 step and every `bpm` can be fractional (groove links keep the decimal). The voice note reports the measured median offset, the share within 20 ms and the drift a whole-number tempo would have caused. Voice cleanup (`denoise()`) now uses a decision-directed a-priori SNR with a log-spectral-amplitude gain (`expInt1`): about +1.9 dB more noise removed and less speech distortion than the earlier spectral subtraction on `scripts/voice-clean/` (SNR gain +13.0 to +14.9 dB). Benchmarks (`scripts/voice-match/bench.js`, `scripts/voice-clean/run.js`) enter Àyàn first, since the Studio opens on the dashboard; the match bench now includes four fractional-tempo voices.
- **Voice timing (November 2026).** Three measured causes of "the voice comes in after the beat" were fixed. (1) The beat was fitted to the first trace of sound in each entry; a sung or spoken syllable is heard on its attack, tens of milliseconds later (on soft-attack test voices the grid sat 32 ms early). `attackTimes()` in `studio/index.html` finds the point where each entry's level is halfway to its peak, and the grid is fitted to those. (2) The styled voice came out 6 ms late because the compressor looks ahead; `styleVoice` takes it back. (3) Free-timed takes never sit on a grid, so **Tighten** (`studio/voicetight.js`, switch in the Voice room, Light/Firm/Full) moves each entry onto the nearest step and stretches the syllable that follows (pitch kept), for playback and export; it turns on by itself after Make a beat from my voice and reports the measured distance before and after. The state is saved with the session (`tight`). Voice-match bench has soft-attack voices (`s_*`) and prints the grid-to-attack bias.
- **Listening back (November 2026).** One controller, `Preview` in `studio/index.html` (`window.PennioPreview`), owns every recording preview: states idle, starting, playing; whatever starts it stops every other sound first; whatever stops it (its button, the main Play, a new recording, `pagehide`) ends in `release()`, which puts back anything it changed (`LAY`, `previewExtra`). **With beat / Voice only** applies to the Voice room (`#vpBeat`, remembered in `ps.previewMode`) and to a take in the recorder dock (`pennio:preview-take`, buttons Play without / with the beat; with the beat, the take plays from bar one over the loop via `previewExtra`). Do not start voice previews by clicking buttons or by setting `prevSrc` yourself. The recorder speaks kindly and says what it measured (`assessTake` in `studio/recording.js`: silent, short, quiet, clipped or clean), and microphone failures name the cause (`micMessage`); a refused permission no longer hides the Record button.
- **Voice sound (November 2026, lighter by default).** Paul heard the Studio voice as over-processed. Measured on his own phone recording, the old default (Studio style) lifted 3 to 6 kHz by 12 dB and a false 60 Hz "hum" match notched 60, 120 and 300 Hz out of a male voice. Now: the default style is **Natural** (saved sessions keep their style); every style has less EQ lift, compression and reverb; the reverb is a damped, seeded tail with a 15 ms pre-delay instead of raw white noise; hum is notched only when it stands about 12 dB above its neighbours (`detectHum`, mean >= 16); noise removal keeps more of the voice (gain floor .2 in phrases and .08 in gaps, was .1 and .03; a-priori SNR smoothing .96; noise profile from the quietest tenth). Bench (`scripts/voice-clean/`): noise removed +17.9 dB (was +15.0), hum 11.3 to 4.5 dB, level spread 1.5 dB. On Paul's recording: 3 to 6 kHz lift +6 dB (was +12), low end kept, gaps still about 9.5 dB quieter. Take length is the singer's choice: Record settings has **Take length** 1, 3 or 5 minutes (`#recLen`, `VOICE_MAX_SEC`, default 3, remembered on the device as `ps.recLen`); an imported file is kept up to five minutes (`VOICE_IMPORT_MAX_SEC`); the record button shows m:ss past a minute. A 143 s take was cleaned and styled in about 12 s on a desktop; test a cheap Android before raising it further, since the whole take is held in memory.
- **Magic mix (November 2026).** **Balance** (Pattern, beside Create tracks; `balanceBeatNow`) renders each active part on its own for two bars, measures it in LUFS and sets its level a fixed distance below the voice by role (`BALANCE_OFFSETS`: udu -4, dùndún -5, bass -6, bàtá -9, clap -10, keys and guitar -11, kalimba -12, agogo -13, ṣẹ̀kẹ̀rẹ̀ -15 dB); without a voice the lowest drum is the anchor; gains are clamped .08 to 1.5, one undo step. **Master for phones** (Export, on by default; `masterMix`) measures the finished mix in octave bands against an average pop balance (`MASTER_TARGET`) and corrects sub, bass, low-mid box, presence and air by at most 3 dB each, only when more than 2 dB off, plus a 30 Hz rumble cut, before loudness matching; the export note says what it changed. `window.PennioMix` exposes `balance()`, `lanes()` (per-part LUFS) and `masterTest()` for tests.
- **Voice magic (November 2026).** Voice room row under Tighten: **Auto-tune** Off / Light (half way) / Full, **Double**, **Harmony** (`studio/voicemagic.js`, pure and Node-testable, run in `studio/voicemagic-worker.js`). YIN pitch on a 4x downsampled copy, notes cut where the pitch steps by more than about 0.6 semitone, each note shifted as a whole (resample, then a fast WSOLA back to its length) to the nearest note of the song's key (`H.key`, `H.scale`), so vibrato and slides inside a note stay: natural tuning, not robotic. Harmony is the diatonic third above each note at -7 dB; Double is two slowly moving 18 and 27 ms delays, one per side, at -8 dB. The processed copy sits after Enhanced and Tighten (`vbufDry()` then `vbuf()`); until it is ready the plain voice plays; export waits for it. Saved with the session (`magic`). Tested on a synthetic sung line 30 to 40 cents off: Full lands within 4 cents, Light halves the error, harmony lands on the right scale degree; a 180 s take with all three takes about 3 s on a desktop. Service worker cache is `pennio-studio-v19`.
- **Song recorder (November 2026).** With Record over the beat on, the voice is one song timeline lined up with the beat (sample 0 = bar 1, `vocalOffset` 0), up to the take length. Record sings from the song position with the beat starting at that bar (`start(t,bar)`); tapping Record again pauses and keeps what was sung (from the bar it started, after the count-in and the delay fix); the next Record carries on from the bar where you stopped, re-singing that bar. **4 bars back** / **Start** move the position; recording there replaces only what is sung again (`writeInto`, short crossfades). **Adlib layer** records into a second timeline mixed in at 80%. Every recording is a take (`song.takes`, the last 24, memory only), scored for tuning (median cents from the key, via `PennioVoiceMagic`), timing (median ms from the 16th grid) and clipping; the best of overlapping takes gets a star; **Use** puts any take back. The assembled song is a WAV fed to `loadVoice`, so cleaning, style, Tighten, magic and export all apply; a voice already in the session becomes the start of the song. **New song** clears it. `window.PennioSong.state()` for tests. Tested with a fake microphone: pause and carry on, go back and redo, adlib, Use, no page errors, no overflow at 390 px.
- **Tracks and voice (November 2026).** Re-create beat, Re-create track and Create tracks (build every lane and set a first mix by role) are in `studio/voicebeat.js` (`composeBeat`, `recreateLane`, `autoMix`) and applied in `studio/index.html`; Beat to tracks renders each part before the master chain into Playlist tracks flagged `stem` (replaced on re-run, never saved). Voice cleanup (`denoise()`): mains hum notched, sibilance eased, deeper floor in the gaps; the voice note reports measured figures. Benchmark with `scripts/voice-clean/`.
- **Studio dashboard (November 2026).** `#v-home` in `studio/index.html` is the Projects screen: hero (the latest project, Continue, New project, Record), then Projects (workspace projects, with an empty state), Recent sessions as beat thumbnails (`window.PennioSessions`), Shared with me, Templates, Assets and the four rooms. The hero and the home page Studio card use panels from the supplied mascot sheets (`studio/art/mascot/`, 12 panels cropped at their borders, untouched; headphones on, curls, white tee, orange beanbag). Never draw on, retouch or overlay the art, and place only full-quality panels. The sheets' own mock UI (Collaborate, Edit a Video, Templates) is not used.
- **The PENNIO icon (November 2026).** The mark is Paul's supplied icon: a white P cut from a circle on `#FF6600`. It replaced the old P path in every live page (`<path d=...>` in the headers, footers and lockups of `/`, `/audit/`, `/review/`, `/letscreate/`, `404.html` and the Studio), `favicon.svg`, the PNG favicons, touch icons and Studio icons, `logo.png` and `og-cover.jpg` (re-rendered from the source). Not updated: `campaign/`, `portfolio-src/` and `audit/checklist-source.html` (the checklist PDF still shows the old mark until it is rebuilt). On the two mascot panels in use (`b-beanbag-laptop`, `c-beanbag-laptop-white`) the "P." on the headphones and laptop was replaced with the icon at Paul's request; the other ten panels still carry the old "P.".
- **Collaboration, templates and assets (November 2026).** `studio/collab.js` shares a session by email with a role: Producer (beat and mix), Beat maker (beat), Mixer (mix), Viewer (listen). Beat = pattern, tempo, swing, key, chords; Mix = levels and strip effects. The rules live in the database (`supabase/migrations/202611230001_pennio_studio_collaboration.sql`: `project_members`, `project_sections` with a revision per row, RLS, `studio_accept_invites`, `studio_touch`); the page only mirrors them, and hides every collaboration control until the migration is applied (it probes `project_members`). **Paul must run that SQL once in the Supabase SQL Editor.** Sync polls every 2 s (near-live, not a websocket; the table is added to the realtime publication so a channel can replace polling later) and merges per lane, with the local edit winning where both sides touched the same item. Voice recordings and Playlist clips are not shared. A shared session is a local copy flagged `collab` and is never pushed to the collaborator's own cloud. Dashboard Templates are the `PRESETS` (start a new session from one); Assets lists recordings saved in sessions. Opening a session from the dashboard sets `window.__pennioKeepSession` so entering Àyàn keeps it instead of the workspace project's mapped session.
- **Welcome screen (November 2026).** The Studio opens on the dashboard (`#v-home`), not on a room, unless the URL hash names one (`#ayan`, `#write`, `#faajiplace`, `#beauty`). The name-and-email gate no longer blocks entry: a signed-in person gets a provisional profile (name from the email, `provisional:true`), greeted on the dashboard with "Add your name to finish your profile", which opens the onboarding sheet with a Not now button. **No lead is sent to Kit or FormSubmit until the name is added** (`sendProfileIfNeeded` skips provisional profiles, and a provisional profile is not synced to the cloud). A shared groove link still lands in Àyàn.
- **Source tracking and the Studio Pro price test (November 2026).** `source.js` (loaded on the home page, `/audit/`, `/review/`, `/letscreate/`, `/404.html`, the Studio, Ilé Eré, Ojú Gbooro and `/studio/pro/`) remembers where a visitor came from on their own device, first party only: `?ref=dm-ig` (or `utm_source`, `utm_medium`, `utm_campaign`), else the referring site; first touch kept 90 days, last touch beside it; values are lowercased, `[a-z0-9._-]`, 40 characters; a direct visit stores nothing. `form-guard.js` adds `source`, `source_medium`, `source_campaign`, `source_last`, `source_landing` to every guarded form at submit, and the Studio sign-up (`sendForm`) adds the same, so each lead email names its channel. Tracked links: `https://pennio.agency/audit/?ref=<channel>`, for example `dm-ig`, `dm-li`, `dm-wa`, `x`, `wa-status`, `partner-<name>`, `studio-export`. Do not add analytics or a third-party origin for this. `/studio/pro/` is a price test, not a store: four unbuilt options (clean export, Pro, groove pack, team), each labelled "Not built yet", three price sets (`a`, `b`, `c`; `?v=` forces one) assigned at random and kept for the visitor, answers (yes, maybe, no, and what they would pay) posted to FormSubmit with `price_variant` and `prices_shown`. It is `noindex`, not in the sitemap, and linked only from the Studio dashboard and export panel. Nothing is charged; build billing only after the answers justify it. Re-test every form after touching `form-guard.js`.
- **Campaign reel (November 2026).** `reel-studio/campaign-reel/` builds the 9:16 campaign reel. **Cut 9 (`scene.html`, `motion/pennio-campaign-reel-v9a.mp4` and `-v9b.mp4`, about 32 s, 80 BPM) carries Paul's own voice-over.** Flow: a verdict hook (A: "Your product is better than your brand looks." then "So they ask for a discount."; B, `scene.html?v=b`: "Customers ask for a discount before they ask what you do."), "It is how it looks.", the mark wall ("Marks I built for founders."), the PM House before and after (the April 2024 logo, then the rebuild, cropped exactly from portfolio p24 as `work/pm-old.png` and `pm-new.png`; "I drew this one in 2024. Then I rebuilt it."), PM House in the world, Jójò Jewels, Gazel Boîte, Paul's photo ("I build expressive brands. I do the work myself."), "Does your brand look as good as your business?", then the free Brand Check (15 questions, score first) and "No deadline. No pressure." The comment ask ("tell me your score") lives in the caption only, never in the reel. Voice lines are cleaned takes in `voice/line-N.wav` (the second recording, 28 November 2026, replaced the first read; the first read is kept in `voice/take1/`; line 5 and line 9 each join two spoken phrases with 0.22 s of room tone, so the PM House swap to the rebuilt mark is timed at 2.3 s into line 5; line B, the alternate hook, comes from the first recording, level-matched; cut from Paul's phone recording: high-pass 85 Hz, `afftdn`, de-esser, compression); the scene exports `window.VO` (file and start time) and `render.js` mixes them over the music, ducking the music with `sidechaincompress`. Never reorder VO lines without re-timing the text. Render: `MUSIC=/path/track.mp3 MUSIC_START=2.98 node render.js out.mp4` and `SCENE='scene.html?v=b'` for hook B. **Crops are aspect-aware: every picture is shown at its own aspect ratio and never cut to a fixed frame** (`data-ar`, box sized from it; crop a source to its exact rectangle, from the 1920x1080 page rasters via `pdfimages -png`; a page that cuts its own picture off, like the PM House billboard on p23, cannot be used). **Original music option (no licence, no copyright-claim risk in paid ads):** `audio-orig.py` composes an 80 BPM Afro-soul groove in A minor from scratch (kick, shaker, clap, log-drum bass, plucked motif, pads, risers) shaped to the scene's cues (`window.CUES`, in beats, so hook B re-times it); render with `ORIGINAL=1 MUSIC_GAIN=0.78 node render.js out.mp4` (add `SCENE='scene.html?v=b'` for hook B); files are `motion/pennio-campaign-reel-v9a-original-music.mp4` and `-v9b-`. Decoded peak 0.80 and 0.71. Credit line is not needed for it. Licensed option: the licensed track "Sexy Touch" by Dagored (Free To Use, freetouse.com/music), credited in any caption as `Music track: Sexy Touch by Dagored. Source: https://freetouse.com/music. Background Music for Video (Free)`; the mp3 is not committed; the track is 80 BPM, beat grid at 0.73 s, kick on every fourth beat, so 2.98 s puts scene beats (`BT=.75`) on the track's beats. `alimiter` needs `level=false`. Decoded peak 0.83 (A) and 0.74 (B). Earlier cuts are `scene-v1..v8.html` (v8 is the silent-voice, steps-and-marks cut; v5 has Tabitha House and Brilla; synthesised audio is `audio.py`). `SCENE=scene-vN.html node render.js out.mp4` renders another cut. Rules any cut must keep: **no scarcity** (no spots, deadlines, countdowns, counts or "last chance"), no price, no client named beyond the shown work, no metric. Facts allowed: Brand Check is free with 15 questions; the Brand Review is 20 minutes. Needs client permission before paid use. The reel line and the site tagline now match: "I build expressive brands."
- **Campaign reel cut 10 (November 2026): pain, agitation, solution.** `scene-v10.html`, `motion/pennio-campaign-reel-v10.mp4`, original music, loudness-normalised to -14 LUFS (ffmpeg `loudnorm` then `alimiter=limit=0.84:level=false` after `render.js`). Hook "Ever panicked before hitting send? Even though what you sell is good." (on screen; Paul says the long form), agitation "That panic costs you. The big client goes quiet. The order goes to someone who looks more established. And you know your work is better.", turn "It's not your product. It's how it looks." (shown as a picture: the Tabitha House bottle appears on "product", and the camera moves in on its label on "how it looks"; `prodRender`), then the mark wall, PM House before and after, **the systems behind the marks** (PM House: the construction drawing, "One stroke weight. Every corner clipped at 45°. Every gap the same 8 units." and its five named colours; Jójò: "One mark, four surfaces", the identity board and Forest, Gold, Sage, Chalk; Gazel Boîte: the lockup board and Ink, Parchment, Kraft, Clay, Sand; Tabitha House: "Every way to set it"; exact crops of portfolio pages 7, 10, 21 and 24, colours sampled from Paul's own swatches, rule lines in the portfolio's words; `SYS` in `scene-v10.html`), Paul ("I build expressive brands. I do the work myself.") and the free Brand Check. Now 50.3 s. The range cards and "Does your brand look as good as your business?" are left out for length. New voice lines are in `voice10/` (hook, agitation, turn from Paul's 30 November recording; that recording holds three takes of "The order goes to someone who simply looks more established" (15.5 to 20.8 s, 21.6 to 28.2 s, 31.2 to 38.5 s) and "And you know your work is better" sits at 39.6 to 41.1 s, before the turn; the first build used a second take and showed the text one sentence late, fixed by matching the takes by their sound; silences tightened to 0.12 s inside a sentence and 0.35 s between sentences, his pace kept); the rest reuse `voice/`. Render: `ORIGINAL=1 MUSIC_GAIN=0.78 SCENE=scene-v10.html node render.js out.mp4`, then loudnorm.
- **Campaign reel cut 11 (December 2026): the work in use.** `scene-v11.html`, `motion/pennio-campaign-reel-v11.mp4` (53.7 s, original music, -14 LUFS). Paul's note on cut 10: show the logos in application, not flat. Same hook, agitation and turn as cut 10; then "Marks I built for founders." plays over a montage of the marks on real things (PM House billboard, Jójò portrait, Tabitha bottle, Gazel Boîte box, Money in the Air tote, one per 0.6 beat), the PM House before and after, and each identity as its rules then where people meet it (`APP` in the scene: PM House billboard, reception, tee and hoodie, tote and mug; Jójò system board; Gazel Boîte system then mailer box, debossed band, seal sticker, unboxing; Tabitha House crafts tote and fragrance box; Money in the Air posters, business card, outdoor). Crops in `work/` (`jojo-hero`, `tabitha-hand`, `mita-*`, `gazel-hand`, `gz-*`, `tab-*`) are cut at the exact picture edges from portfolio pages 6, 9, 11, 12, 14, 20 and 22; PM House pictures are the supplied renders in `/work/pm-house/img/`. Every picture at its own aspect, centred under its title; wide ones may run to 1000 px. Render: `ORIGINAL=1 MUSIC_GAIN=0.78 SCENE=scene-v11.html node render.js out.mp4`, then loudnorm. Money in the Air is in the reel because it is in the portfolio; paid use still needs each client's permission.
- **Campaign reel cut 12 (December 2026): re-voiced.** `scene-v12.html`, `motion/pennio-campaign-reel-v12.mp4` (52.2 s, original music, -14 LUFS). Cut 11's pictures with Paul's 1 December re-read of the whole script, cut into one file per sentence in `voice11/` (hook1, hook2, a1 to a4, t1, t2, my1, my2, ba1 and ba2 split at "Then I rebuilt it", cta1 "Take the free Brand Check", cta2 "Fifteen questions"; high-pass 85 Hz, `afftdn`, de-esser, compression, -17 LUFS, limited). "Marks I built for founders." was not re-read, so it is still `voice/line-4.wav`. The opening statements are timed in seconds (`s0`, `s1` in `ST`) so each text starts with its own sentence, which fixes the 18 to 24 s mismatch of cut 10; `TL` is when "how it looks" starts and the label zoom follows it. Everything after the turn is 3 beats earlier than cut 11. Sentences were identified by pocketsphinx plus MFCC/DTW matching against the earlier takes (no other speech recogniser is reachable here). Render: `ORIGINAL=1 MUSIC_GAIN=0.78 SCENE=scene-v12.html node render.js out.mp4`, then loudnorm.
- **PM House case study (`/work/pm-house/`, November 2026).** The first case-study route, linked from the PM House card on the homepage and listed in the sitemap. Head copied from `/review/` (CSP, theme guard, Meta Pixel); the page script is its own, with no form. Sections: billboard hero (on phones the picture sits above the title at its own aspect, so its words are never cut off), a before and after drag slider (`#cmp`, the April 2024 mark against the rebuild), the rules (the mark is a traced SVG drawn by stroke as it scrolls into view, then the 40 / 45° / 8 overlays cycle until a chip is tapped), the type (Manrope, three weights, in Paul's words), the four lockups with a ground switch (paper, indigo, Night Shift: amber on Night Shift), the five colours (tap to copy the hex), a swipe gallery and the Brand Check. Pictures are Paul's supplied renders in `work/pm-house/img/` as WebP, each shown at its own aspect. Reduced motion skips the draw and the cycle. Use this page as the template for further case studies (`/work/<slug>/`); add one only for work that can be shown.
- **First Blurr (`/work/first-blurr/`, December 2026).** A brand concept page for a Nigerian energy drink, labelled "Brand concept" in the hero eyebrow because it is not confirmed client work. Head, nav, footer and pixel copied from `/work/pm-house/`. Every visual is drawn in code, no outside images (Paul's draft linked stock and AI references from other sites; none are used). The logo (December 2026, from Paul's supplied direction: italic, extended, FIRST stacked over BLURR, the last R trailing) is drawn letter by letter, not set in a font: `work/first-blurr/logo/src/glyphs.py` holds the letterforms on a 100-unit cap height (verticals 28, horizontals 20, outer corners 30, 12° slant), `fblogo.py` builds the lockup and the B mark; the final R leaves three copies (blue, pink, acid, offsets 22, 41, 57) or four fading ones in the one-colour version, and every layer has a hull in the ground colour behind it so the trail never shows through a counter, which means each use must name its ground (`bg`). Exports with the ground baked in are in `work/first-blurr/logo/` (black, mono, white, blue, B mark). The hero trail slides out of the R on load (`.tl`, `--back`); the cans are one SVG template with a shared `fbClip` clip path, sheen and lid gradients; the Blurr Effect demo spreads three blurred ghost cans behind the main can from a range input; posters use `cqw` type with text-shadow ghosts. Colour is ranked: Blurr Black #090909 ground, Electric Blue #174BFF leads, Voltage Pink #FF168C second, Acid Flash #D7FF00 interruption, Static White #F5F5F2. Flavours are marked as proposals, not formulas. "Out in the world" is a swipe gallery of Paul's AI concept renders made from the drawn logo (`work/first-blurr/img/`: lineup, billboard, in-hand, ice-can, banner, party, tee), labelled "Concept renders"; each is a crop that leaves out the panels saying "Instant energy, Sharp focus, Longer endurance" and "Energy. Focus. More." (the brand's own guardrails forbid performance claims) and the collage panels with generated typos ("ELERGY DRINK") and gibberish back labels. Small renders are never stretched past their own height. The billboard is redesigned (Paul's request): artwork built from the drawn logo and the real can SVG (`billboard-artwork.webp`, 1440x524 at 2x, the face's own proportions, with an extra -9° skew on the type to compensate for the upward view, which otherwise straightens the italic), mapped onto the render's board face by a perspective transform (corners 74,604 / 717,713 / 721,925 / 66,850 on the 1536x1024 board render) and toned to daylight (x0.9 + 10). Not yet in the sitemap or the homepage work grid: add both only once Paul says whether it is a client project or his own concept, and whether it may be shown.
- **Portfolio PDF (November 2026).** `portfolio.pdf` is 27 flat 1920x1080 JPEG pages with no text layer: client work only. Paul's own projects (the "What I'm building" intro, Ojú Gbooro, PENNIO Studio, Ilé Eré and Eré Ogun) were removed at his request; page 5's contents list ends at A06 PM House under the heading "In depth", and the last two pages are numbered 26 and 27 (text re-lettered in Inter fitted by measurement to the original size, weight and tracking); the site links it as `/portfolio.pdf?v=<date>`, so bump the date when the file changes. Page 1 is rendered from `portfolio-src/cover.html` ("I build expressive brands."): screenshot it at 1920x1080 with Inter loaded from `/fonts`, save as JPEG (quality 92, no chroma subsampling) and replace page 1's image stream with pypdf, leaving the other 33 pages byte-identical. The other pages have no source in the repo; changing them needs Paul's original files.
- **"So you want to build a brand?" (homepage, November 2026).** `#primer`, between the insight card and What I build: six plain questions in large type with first-person answers (What's a brand? Isn't that just a logo? So what's a logo? Why do you need one? When should you get one? And then?), the Jójò identity board under 02 and the PM House construction drawing under 06 (from `audit/img/`, own aspect), then the free Brand Check (`/audit/#start`) and a link to the work. The same six are the first entries of the FAQ structured data. Paul's own idea; it is homepage copy, not an ad script.
- **Private prospect previews (`/preview/<slug>/`, December 2026).** Unlisted pitch pages for one prospect: `noindex, nofollow`, not in the sitemap, not linked from any page, no Meta Pixel. The repo is public, so "private" means unlisted, not hidden. First: `/preview/trove-avenue/` for Pearl Ohagwa (The Trove Avenue, Lekki): two observations (two teals, two voices in type), a working concept of her site built from her real products, prices and notes, her store and product photos hotlinked from her Hostinger site (CSP on that page allows `assets.zyrosite.com` and `cdn.zyrosite.com`; the photos break if she changes her site), the confirmed Davido quote, and a monogram section (her mark reads A then T; concept A is a one-weight perfume bottle where the stopper is the T and the arch is the A, concept B four receding arches, evenly spaced with stepped bases), and her Black Friday and December stories rebuilt on Paul's supplied bag mockup with a New / Now switch. The mark is printed onto the bag face by a perspective transform (second, wider mockup, 1536x1024: front face corners 1135,532 / 1369,514 / 1364,835 / 1102,822, measured from the teal edges and the darker side gusset; December is the crop 830,90 to 1506,1024 on cream, Black Friday 1060,330 to 1536,1010 faded into charcoal) and shaded by the bag's own light; the outputs are `december-bag.webp` and `blackfriday-bag.webp`. Her name spelling was dropped from the pitch at Paul's request. Use this page as the template for the next prospect. Second: `/preview/mint-organic-care/` for Janada Ajeroh (Mint Organic Care, founded 2014, Abuja and Lagos, hotel division Mint Care Co): two observations (What's New leads with a fan and an umbrella, the oud diffusers come third; Mint Care Co is one link in a paragraph), a concept site from their own photos, prices and a real customer quote, and a two-part system (colour from the labels, their striped mark kept). Photos are resized copies in `preview/mint-organic-care/img/` (their originals are 2 to 4 MB), so that page has no third-party image host in its CSP. Their Instagram bio says "Nigeria's leading clean care brand"; it is not repeated because it cannot be checked.
- **Deploy is `git push` to `master`** (not `main`, not Vercel). GitHub Pages serves the repo root at `pennio.agency` via `CNAME`.
- **Routes are directories containing `index.html`**: `/` , `/audit/` (the Brand Check scorer, **slide by slide**: a full-screen dialog, one question per slide with large type and a picture from Paul's real work, a section intro before each of the three sets of five, progress bar, Back, keyboard Y / N / left arrow / Esc; `/audit/#start` or `?start=1` opens it straight away for ads; score first, email after, score sent with the lead; pictures are in `audit/img/` plus `/marks/` and are shown at their own aspect ratio; the Meta Pixel is on this page and fires PageView, `BrandCheckStarted`, `BrandCheckScored` and `Lead`), `/review/` (the paid Brand Review, manual payment), `/letscreate/`, plus the standalone `/404.html`. Campaign pages under `campaign/founders-brand-architecture/` are standalone HTML documents, not routed pages.

## Execution Rules
1. Never generate CSS or markup without a compiled design token dictionary from Agent 01.
2. Never construct single isolated pages when the information architecture warrants multi-route topology.
3. Every drafted string of copy must pass the Agent 05 De-Slopifier filter before DOM insertion.
4. Mobile layout integrity at 375px viewport takes precedence over desktop expansiveness.
5. All interactive tools must provide calculated utility to the end user before initiating lead capture.
6. **New CSS reaches the browser only if it is inline in the target HTML or linked from it.** Any agent writing a standalone `.css` file must also add the `<link>` tag in the same change, or the work is dead on arrival.
7. **Token edits change one place: the `:root` block in `index.html`.** Extracted token JSON is a reference artifact, not a build input; propagating it into the page is an explicit step.

## Sub-Agent Roster & Invocation Triggers

### Agent 01: DNA Archaeologist
- Role: Extracts visual tokens, spatial geometry, and typography scales from reference URLs and DOM structures.
- Invocation: `task:dna-extraction`
- Live source of truth: `index.html` -> `:root` block
- Output Target: `tokens/design-tokens.json` (reference artifact; propagate to `:root` by hand)

### Agent 02: Topology Architect
- Role: Ingests brand requirements, generates route hierarchies, and constructs component wireframe trees.
- Invocation: `task:topology-routing`
- Output Target: `sitemap.xml` (exists at root; update, do not replace) and new routes as `<route>/index.html`

### Agent 03: Kinetic Director
- Role: Integrates generative media assets and programs high-conversion interactive widgets.
- Invocation: `task:kinetic-widget`
- Output Target: media into `motion/`; widget markup and behaviour inline in the target page, or `script.js`

### Agent 04: Viewport Sentinel
- Role: Enforces strict mobile responsiveness, audits touch target areas, and eliminates horizontal overflow.
- Invocation: `task:viewport-audit`
- Output Target: fixes appended to the inline `<style>` block of the audited page. A separate `responsive-patch.css` is permitted only when the same change adds its `<link>` tag.

### Agent 05: Editorial De-Slopifier
- Role: Strips AI markers, empty superlatives, and buzzwords, replacing them with verifiable proof numbers and direct human syntax.
- Invocation: `task:copy-deslop`
- Output Target: copy edited in place in the target HTML. `content/copy-matrix.json` optional, as an audit record only.

### Agent 06: UI Sniper
- Role: Isolates, sanitizes, and binds micro-components from component registries and icon suites into the token system.
- Invocation: `task:ui-snipe`
- Output Target: components inlined into the consuming page, bound to the existing `--*` custom properties. No component directory tree; this site has no import mechanism.

### Agent 07: SEO & Deployer
- Role: Constructs JSON-LD schemas, optimizes meta vectors, commits repository trees, and triggers edge deployments.
- Invocation: `task:seo-deploy`
- Output Target: JSON-LD in the `<script type="application/ld+json">` blocks already present in `index.html`; `sitemap.xml`; `robots.txt`
- Deploy: `git push origin master` -> GitHub Pages. Preserve `CNAME` (`pennio.agency`) on every commit; losing it drops the custom domain.

## Model Context Protocol (MCP) Tool Definitions

The `design_engine` server is scaffolded at `scripts/mcp-design-engine.js` and registered for this project in `.mcp.json`. It is dependency-free and runs on the Node 22 runtime already present.

```json
{
  "mcpServers": {
    "design_engine": {
      "command": "node",
      "args": ["./scripts/mcp-design-engine.js"],
      "env": {
        "NODE_USE_ENV_PROXY": "1",
        "HIGSFIELD_API_URL": "${HIGSFIELD_API_URL:-}",
        "HIGSFIELD_API_KEY": "${HIGSFIELD_API_KEY:-}",
        "VERCEL_TOKEN": "${VERCEL_TOKEN:-}",
        "GITHUB_TOKEN": "${GITHUB_TOKEN:-}",
        "PLAYWRIGHT_CHROMIUM_EXECUTABLE": "${PLAYWRIGHT_CHROMIUM_EXECUTABLE:-}"
      }
    }
  }
}
```

`HIGSFIELD_API_URL` is added because the endpoint is not hardcoded, and
`NODE_USE_ENV_PROXY` because Node's built-in `fetch` otherwise ignores
`HTTPS_PROXY`. `VERCEL_TOKEN` is carried from the original manifest but unused:
this site deploys through GitHub Pages, not Vercel.

Tool implementation status — see `scripts/README.md` for detail:

| Tool | Status |
| --- | --- |
| `extract_design_dna` | Implemented. Fetches a URL and parses custom properties, font stacks, radii, and font-size scale. |
| `audit_viewport_integrity` | Implemented, requires Playwright. Reports a setup error when it is absent rather than failing silently. |
| `generate_kinetic_asset` | **Unconfigured stub.** The Higsfield endpoint contract was not verified, so no URL is guessed. Set `HIGSFIELD_API_URL` to enable. |
| `deploy_to_edge` | Implemented for GitHub Pages (`git push origin master`). Dry-run by default; requires `confirm: true` to push. |

The tool schema:

```json
[
  {
    "name": "extract_design_dna",
    "description": "Scrapes a benchmark URL or analyzes image layout to extract typography, spatial grids, and color token dictionaries.",
    "parameters": {
      "type": "object",
      "properties": {
        "reference_url": {
          "type": "string",
          "description": "URL of the gold standard reference website"
        },
        "target_density": {
          "type": "string",
          "enum": ["compact", "balanced", "editorial"],
          "description": "Visual density profile"
        }
      },
      "required": ["reference_url"]
    }
  },
  {
    "name": "generate_kinetic_asset",
    "description": "Dispatches generative image or video asset requests via the Higsfield CLI interface.",
    "parameters": {
      "type": "object",
      "properties": {
        "prompt": {
          "type": "string",
          "description": "Detailed visual generation prompt"
        },
        "aspect_ratio": {
          "type": "string",
          "enum": ["16:9", "4:3", "1:1", "9:16"]
        },
        "media_type": {
          "type": "string",
          "enum": ["image", "video"]
        }
      },
      "required": ["prompt", "media_type"]
    }
  },
  {
    "name": "audit_viewport_integrity",
    "description": "Runs automated headless browser checks across 375px, 768px, 1024px, and 1440px viewports to detect overflow and touch target violations.",
    "parameters": {
      "type": "object",
      "properties": {
        "local_server_url": {
          "type": "string",
          "description": "Local development URL to test"
        }
      },
      "required": ["local_server_url"]
    }
  },
  {
    "name": "deploy_to_edge",
    "description": "Commits the working tree and pushes to the GitHub Pages branch. Dry-run unless confirm is true.",
    "parameters": {
      "type": "object",
      "properties": {
        "project_name": {
          "type": "string"
        },
        "git_branch": {
          "type": "string",
          "default": "master"
        },
        "confirm": {
          "type": "boolean",
          "default": false,
          "description": "Must be true to actually push."
        }
      },
      "required": ["project_name"]
    }
  }
]
```

## Autonomous Execution Prompts

When running specific iterations inside Claude Code, invoke these prompt templates directly in the command interface.

### Execution Prompt for Design DNA Extraction

```
Execute task:dna-extraction using reference URL: <REFERENCE_URL>.
Deconstruct the page into tokens: primary surface, secondary surface, border accent, font scale ratios, and base radius. Store the output in tokens/design-tokens.json. Do not write boilerplate styling. Output strictly valid JSON conforming to the project token schema. Reconcile against the live :root block in index.html and report conflicts rather than overwriting.
```

### Execution Prompt for Editorial De-Slopification

```
Execute task:copy-deslop on the text inside <TARGET_FILE>.
Eliminate all instances of elevated verbs (leverage, deliver, empower), empty superlatives (world-class, industry-leading, unparalleled), and rhythmic tripartite sentences. Replace every abstraction with a physical operational fact, real number, or definite scope. Ensure the primary proposition communicates immediate value within a three-second scan.
```

### Execution Prompt for Responsive Viewport Validation

```
Execute task:viewport-audit against a local static server (python3 -m http.server 3000).
Scan the DOM down to 375px width. Detect any element exceeding horizontal bounds (scrollWidth > clientWidth). Verify all interactive touch targets measure at least 44px by 44px. Refactor any broken navigation elements into accessible sliding panels and apply fixes to the inline <style> block of the audited page.
```
