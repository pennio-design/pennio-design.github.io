#!/usr/bin/env bash
# Cut 14: render scene-v14.html, lay the First Blurr concept film (3 shots, 90 frames) into its box, then normalise to -14 LUFS.
# Needs the site served on :3000 (python3 -m http.server 3000 from the repo root), Playwright and ffmpeg.
# Usage: ./render-v13.sh out.mp4
# work/first-blurr-film-v14.mp4 is three shots (pull-tab, drink, smile), 90 frames at 30 fps, 630x1120,
# cut from Paul's AI concept clips at windows where no generated label text is misspelled (two clips read
# "ELERTRIG CITRUS" and "ELECTRIC CIERUS" elsewhere). The box position and timing come from window.FB in the scene.
set -euo pipefail
cd "$(dirname "$0")"
OUT="$(realpath -m "${1:-pennio-campaign-reel-v14.mp4}")"
TMP="$(mktemp -d)"
ORIGINAL=1 MUSIC_GAIN=0.78 SCENE=scene-v14.html node render.js "$TMP/base.mp4"
# window.FB: x 225, y 450, w 630, h 1120, t0 = 52.5 beats x 0.75 s = 39.375 s
X=225; Y=450; T0=39.375
ffmpeg -y -loglevel error -i "$TMP/base.mp4" -i work/first-blurr-film-v14.mp4 -loop 1 -i work/first-blurr-film-mask.png -filter_complex \
 "[1:v]format=yuva420p,setpts=PTS-STARTPTS[f];[2:v]format=gray,trim=end_frame=90,setpts=PTS-STARTPTS[m];[f][m]alphamerge,fade=t=in:st=0:d=0.2:alpha=1,fade=t=out:st=2.9:d=0.1:alpha=1,setpts=PTS+${T0}/TB[fa];[0:v][fa]overlay=${X}:${Y}:eof_action=pass[v]" \
 -map "[v]" -map 0:a -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -profile:v high -movflags +faststart \
 -af "loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.84:level=false" -ar 44100 -c:a aac -b:a 224k "$OUT"
rm -rf "$TMP"
echo "wrote $OUT"
