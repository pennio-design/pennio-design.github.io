"""First Blurr speed burst: 9:16, 30 fps, 150 BPM, 32 beats = 12.8 s, loops. No text.
Cuts accelerate quarter -> eighth -> sixteenth, one held breath (ice render), a drop, and the end frame is the
logo the opening slams into, so the loop is seamless. Every cut is on the grid: 12 frames a beat.
Usage: python3 compose.py <assets dir from assets.js> [plan]   (writes cuts.txt, then reel-raw.mp4 with music.wav)"""
import numpy as np, subprocess, sys
from PIL import Image, ImageFilter
A = sys.argv[1].rstrip('/') + '/'; R = '/home/user/pennio-design.github.io/'
W, H = 1080, 1920; FPS = 30; BF = 12
MK = R + 'presentations/first-blurr/img/'; IM = R + 'work/first-blurr/img/'
def ld(p): return Image.open(p).convert('RGB')
cache = {}
def get(p):
    if p not in cache: cache[p] = Image.open(p).convert('RGBA') if p.endswith('.webp') else ld(p)
    return cache[p]
def ease(x): return 1 - (1 - min(1, max(0, x))) ** 3
def frame(src, z=1.0, cx=.5, cy=.5, ground=(9, 9, 9)):
    """cover-fit src into 1080x1920, zoomed by z around focus (cx, cy) in source fractions"""
    im = get(src); s = max(W / im.width, H / im.height) * z
    w, h = int(im.width * s), int(im.height * s)
    x = int(np.clip(W / 2 - cx * w, W - w, 0)); y = int(np.clip(H / 2 - cy * h, H - h, 0))
    r = im.resize((w, h), Image.BILINEAR if z > 1.3 else Image.LANCZOS)
    out = Image.new('RGB', (W, H), ground); out.paste(r, (x, y), r if r.mode == 'RGBA' else None); return out
def logo(k, z=1.0, cx=.5, cy=.5): return frame(A + k + '.png', z, cx, cy)
def can(f, ground, rot=0, s=1.0):
    c = get(IM + f'can-{f}.webp'); h = int(1150 * s); w = int(c.width * h / c.height); cc = c.resize((w, h), Image.LANCZOS)
    if rot: cc = cc.rotate(rot, expand=True, resample=Image.BICUBIC)
    out = Image.new('RGB', (W, H), ground)
    sh = Image.new('RGBA', cc.size, (0, 0, 0, 0)); sh.putalpha(cc.getchannel('A').filter(ImageFilter.GaussianBlur(26)).point(lambda v: int(v * .5)))
    x, y = (W - cc.width) // 2, (H - cc.height) // 2
    out.paste((0, 0, 0), (x + 26, y + 36), sh); out.paste(cc, (x, y), cc); return out
def smear(img, px, dx=1):
    """horizontal motion blur, px wide; the speed in 'speed burst'"""
    if px < 2: return img
    a = np.asarray(img).astype(np.float32); k = int(px)
    c = np.cumsum(np.pad(a, ((0, 0), (k, 0), (0, 0)), mode='edge'), axis=1)
    b = (c[:, k:] - c[:, :-k]) / k
    return Image.fromarray(np.roll(b, int(dx * k / 2), axis=1).clip(0, 255).astype('uint8'))
TINT = [(23, 75, 255), (255, 22, 140), (215, 255, 0)]
def ghost(img, k, n=4):
    """the Blurr cut: blue, pink and acid copies trailing left, fading over n frames"""
    if k >= n: return img
    a = np.asarray(img).astype(np.float32); out = a.copy(); f = 1 - k / n
    for dx, t in zip((60, 120, 180), TINT):
        s = np.roll(a, -int(dx * f), axis=1); lum = s.mean(2, keepdims=True) / 255
        out = np.maximum(out, out * (1 - .4 * f) + lum * np.array(t, np.float32) * .4 * f)
    return Image.fromarray(out.clip(0, 255).astype('uint8'))
def shake(img, i, amp):
    if amp <= 0: return img
    rng = np.random.default_rng(i * 7 + 3); dx, dy = rng.integers(-amp, amp + 1, 2)
    return Image.fromarray(np.roll(np.asarray(img), (int(dy), int(dx)), axis=(0, 1)))

shots = []  # (frames, render(i, n) -> img, fx)   fx: 'g' ghost, 's' smear-in, 'p' punch, 'k' shake, 'f' flash
def S(n, fn, fx=''): shots.append((n, fn, fx))
def punch(fn, z0=1.08):  # cut lands zoomed in and settles in 4 frames, then drifts
    return lambda i, n: fn(i, n, (z0 - 1) * (1 - ease(i / 4)) + .015 * i / n)

# 1 slam: the logo arrives out of a smear (beats 0-2)
S(BF * 2, lambda i, n: logo('L-dark', 1 + .55 * (1 - ease(i / 9)) + .02 * i / n), 'sg')
# 2 the B, eighths (2-4)
for k in ['B-color', 'B-blue', 'B-pink', 'B-acid']: S(6, punch(lambda i, n, z, k=k: logo(k, 1 + z)), 'g')
# 3 the wordmark on every ground, eighths (4-8)
for k in ['L-paper', 'L-ink', 'L-blue', 'L-pink', 'L-acid', 'L-cblue', 'L-paper', 'L-dark']: S(6, punch(lambda i, n, z, k=k: logo(k, 1 + z)), 'g')
# 4 cans, eighths, tilting left and right (8-12)
cs = [('electric-citrus', '#FF168C'), ('midnight-berry', '#174BFF'), ('overload-mango', '#090909'), ('static-apple', '#174BFF'),
      ('voltage-pineapple', '#090909'), ('electric-citrus', '#D7FF00'), ('midnight-berry', '#F5F5F2'), ('overload-mango', '#FF168C')]
for j, (f, g) in enumerate(cs): S(6, punch(lambda i, n, z, f=f, g=g, j=j: can(f, g, (-7, 7)[j % 2], 1 + z)), 's')
# 5 breath: the ice render, two beats, slow push (12-14)
S(BF * 2, lambda i, n: frame(IM + 'ice-splash.webp', 1.0 + .07 * i / n, .5, .55, (9, 9, 9)), 's')
# 6 where people meet it, quarters (14-18)
for p, cx, cy in [('billboard-3d', .5, .4), ('bus', .58, .55), ('dj', .5, .45), ('arch', .5, .4)]:
    S(BF, punch(lambda i, n, z, p=p, cx=cx, cy=cy: frame(MK + p + '.jpg', 1 + z + .03 * i / n, cx, cy), 1.1), 's')
# 7 eighths: wider set and close crops (18-22)
for p, z, cx, cy in [('tees', 1, .5, .5), ('four-pack', 1, .48, .5), ('cooler', 1, .5, .5), ('tees-2', 1, .5, .45),
                     ('billboard-3d', 1.7, .5, .32), ('bus', 1.8, .62, .55), ('dj', 1.9, .5, .3), ('arch', 1.7, .5, .3)]:
    S(6, punch(lambda i, n, zz, p=p, z=z, cx=cx, cy=cy: frame(MK + p + '.jpg', z + zz, cx, cy)), 's')
# 8 riser: can flipbook on sixteenths, grounds flipping (22-24)
gr = ['#090909', '#174BFF', '#FF168C', '#D7FF00']; fl = ['electric-citrus', 'midnight-berry', 'overload-mango', 'static-apple', 'voltage-pineapple']
for j in range(8):
    f = fl[j % 5]; g = gr[j % 4]
    S(3, lambda i, n, f=f, g=g, j=j: can(f, g, (-5, 0, 5, 0)[j % 4], 1 + .02 * j))
# 9 drop: the trailing R huge, then logo and world alternating on eighths, shaking (24-30)
drop = [lambda i, n, z: logo('L-dark', 3.2 + z, .78, .5),
        lambda i, n, z: frame(MK + 'billboard-3d.jpg', 1.25 + z, .5, .38),
        lambda i, n, z: logo('B-pink', 1 + z),
        lambda i, n, z: frame(MK + 'dj.jpg', 1.15 + z, .5, .42),
        lambda i, n, z: logo('L-acid', 1.9 + z, .62, .5),
        lambda i, n, z: frame(MK + 'four-pack.jpg', 1.2 + z, .5, .55),
        lambda i, n, z: logo('B-blue', 1 + z),
        lambda i, n, z: frame(MK + 'tees.jpg', 1.15 + z, .5, .4),
        lambda i, n, z: logo('L-cblue', 3.2 + z, .78, .5),
        lambda i, n, z: frame(MK + 'arch.jpg', 1.2 + z, .5, .35),
        lambda i, n, z: logo('B-acid', 1 + z),
        lambda i, n, z: frame(IM + 'ice-splash.webp', 1.1 + z, .5, .5)]
for j, fn in enumerate(drop): S(6, punch(fn, 1.14), ('f' if j == 0 else '') + 'gk')
# 10 land: the logo, still, two beats; the opening slams back into it (30-32)
S(BF * 2, lambda i, n: logo('L-dark', 1 + .02 * (1 - ease(i / 6))), 'g')

total = sum(s[0] for s in shots); print('frames', total, 'seconds', total / FPS)
assert total == 32 * BF, total
cuts = []; f0 = 0
for n, _, _ in shots: cuts.append(f0 / FPS); f0 += n
open('cuts.txt', 'w').write(repr(cuts[1:]))
if 'plan' in sys.argv: sys.exit()
p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                      '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', 'reel-video.mp4'], stdin=subprocess.PIPE)
fi = 0; sheet = []
for n, fn, fx in shots:
    for i in range(n):
        img = fn(i, n).convert('RGB')
        if 's' in fx and i < 3: img = smear(img, (180, 90, 30)[i], -1)
        if 'g' in fx: img = ghost(img, i, 3 if n <= 6 else 5)
        if fx.startswith('sg') and i < 6: img = smear(img, 260 * (1 - i / 6), -1)
        if 'k' in fx and i < 4: img = shake(img, fi, 14 - 3 * i)
        if 'f' in fx and i == 0: img = Image.new('RGB', (W, H), (215, 255, 0))
        if i == min(2, n - 1): sheet.append(img.resize((108, 192)))
        p.stdin.write(img.tobytes()); fi += 1
p.stdin.close(); p.wait()
c = Image.new('RGB', (12 * 112, ((len(sheet) + 11) // 12) * 196), '#444')
for k, im in enumerate(sheet): c.paste(im, ((k % 12) * 112 + 2, (k // 12) * 196 + 2))
c.save('sheet.png'); print('done', fi)
