"""compose.py <folder of pictures + t.json> <out path without ending> : view moves, finger, mp4 and still. Used by record.js."""
import sys, json, subprocess, os, math
from PIL import Image, ImageDraw
d, out = sys.argv[1:3]; J = json.load(open(d + '/t.json')); F = J['frames']; fps = J['fps']
W, H, K, SS = 720, 450, 1.25, 3                      # clip size, pictures are 1.25 times the page
cache = {}
def pic(n):
    if n not in cache:
        if len(cache) > 2: cache.pop(next(iter(cache)))
        cache[n] = Image.open(f'{d}/{n}.jpg').convert('RGB')
    return cache[n]
def finger(im, x, y, r, ring):
    R = 40; t = Image.new('RGBA', (R * 2 * SS,) * 2); g = ImageDraw.Draw(t); c = R * SS
    if ring: q = ring * SS; g.ellipse((c - q, c - q, c + q, c + q), outline=(255, 255, 255, int(230 * (1 - ring / 40))), width=3 * SS)
    q = r * SS; g.ellipse((c - q, c - q, c + q, c + q), fill=(255, 122, 69, 130), outline=(255, 255, 255, 240), width=3 * SS)   # see-through, so the word under it can be read
    t = t.resize((R * 2, R * 2), Image.LANCZOS); im.paste(t, (round(x - R), round(y - R)), t)
def clampcam(w, x, y):
    h = w * H / W; return [w, min(1280 - w / 2, max(w / 2, x)), min(800 - h / 2, max(h / 2, y))]
v = None; ims = []; since = 99
for n, cx, cy, down, w, x, y in F:
    t = clampcam(w, x, y); v = t if v is None else [a + (b - a) * .17 for a, b in zip(v, t)]
    w, x, y = clampcam(*v); h = w * H / W
    im = pic(n).resize((W, H), Image.LANCZOS, box=((x - w / 2) * K, (y - h / 2) * K, (x + w / 2) * K, (y + h / 2) * K))
    since = 0 if down == 2 and since > 3 else since + 1
    finger(im, (cx - x + w / 2) * W / w, (cy - y + h / 2) * W / w, 9 if down == 1 else 12, 14 + since * 6 if since < 4 else 0); ims.append(im)
for i in range(6): ims.append(Image.blend(ims[len(F) - 1], ims[0], (i + 1) / 7))   # soft join, so the loop does not jump
os.makedirs(os.path.dirname(out), exist_ok=True)
p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-crf', str(J['crf']), '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', out + '.mp4'], stdin=subprocess.PIPE)
for im in ims: p.stdin.write(im.tobytes())
p.stdin.close(); assert p.wait() == 0
ims[min(len(ims) - 1, int(J['still'] * fps))].save(out + '.webp', quality=72, method=6)
print(round(os.path.getsize(out + '.mp4') / 1024), 'KB,', round(os.path.getsize(out + '.webp') / 1024), 'KB still')
