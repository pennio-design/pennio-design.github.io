"""Original track for the speed burst: 150 BPM, 32 beats (12.8 s), stereo, written from scratch (no licence).
Sections follow compose.py: slam (0-2), groove (2-12), breath (12-14, kick out, pad swells), groove (14-22),
snare roll and riser (22-24), drop with an impact (24-30), final hit ringing out (30-32). Whatever rings past
beat 32 is mixed back into the start, so the loop is seamless. A tick sits on every cut (cuts.txt)."""
import numpy as np, wave
from numpy.fft import rfft, irfft, rfftfreq
SR = 44100; BT = 60 / 150; BEATS = 32
N = int((BEATS * BT + 3) * SR); L = np.zeros(N); Rr = np.zeros(N)
rng = np.random.default_rng(7)
def put(sig, t, g=1.0, pan=0.0):
    i = int(round(t * SR)); j = min(N, i + len(sig)); s = sig[:j - i] * g
    L[i:j] += s * np.sqrt((1 - pan) / 2) * 1.414; Rr[i:j] += s * np.sqrt((1 + pan) / 2) * 1.414
def band(s, lo, hi):
    S_ = rfft(s); f = rfftfreq(len(s), 1 / SR); S_[(f < lo) | (f > hi)] = 0; return irfft(S_, len(s))
def tt(d): return np.arange(int(d * SR)) / SR
def kick(hard=1.0):
    t = tt(.3); f = 48 + 110 * np.exp(-t * 35); ph = 2 * np.pi * np.cumsum(f) / SR
    click = rng.normal(0, 1, len(t)) * np.exp(-t * 400) * .25
    return (np.sin(ph) * np.exp(-t * 9) + click) * hard
def clap():
    t = tt(.22); n = rng.normal(0, 1, len(t))
    env = sum(np.exp(-np.maximum(t - d, 0) * 35) * (t >= d) for d in (0, .009, .018)) / 2 + np.exp(-t * 14) * .5
    return band(n * env, 900, 6000) * 1.5
def snare():
    t = tt(.15); n = band(rng.normal(0, 1, len(t)), 1500, 9000) * np.exp(-t * 30)
    return n + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 40) * .5
def hat(d=.04, g=.3):
    t = tt(d); n = np.diff(np.concatenate([[0], rng.normal(0, 1, len(t))])); return band(n, 6000, 16000) * np.exp(-t * 110) * g
def bass(f, d):
    t = tt(d); s = np.tanh(2.2 * (np.sin(2 * np.pi * f * t) + .3 * np.sin(4 * np.pi * f * t)))
    return s * np.minimum(1, t * 200) * np.exp(-t * 6) * .45
def saw(fs, t): return sum(2 * ((f * t + k * .13) % 1) - 1 for k, f in enumerate(fs)) / len(fs)
def stab(fs, d=.16):
    t = tt(d); s = band(saw(fs, t), 80, 3200); return s * np.exp(-t * 16) * .3
def pad(fs, d):
    t = tt(d); s = band(saw(fs + [f * 1.004 for f in fs], t), 100, 1800)
    return s * np.minimum(1, t / (d * .8)) * .22
def riser(d, f0=300, f1=3000):
    t = tt(d); e = (t / d) ** 2; n = band(rng.normal(0, 1, len(t)), 2000, 12000) * e * .25
    return n + np.sin(2 * np.pi * np.cumsum(f0 + (f1 - f0) * e) / SR) * e * .06
def whoosh(d=.35):
    t = tt(d); e = np.sin(np.pi * t / d) ** 2; return band(rng.normal(0, 1, len(t)), 400, 5000) * e * .3
def impact():
    t = tt(1.6); f = 35 + 80 * np.exp(-t * 6); sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2)
    return sub + band(rng.normal(0, 1, len(t)), 200, 9000) * np.exp(-t * 7) * .5
def tick(): t = tt(.02); return band(rng.normal(0, 1, len(t)), 3000, 12000) * np.exp(-t * 300) * .35
# A minor, driving: Am F C G, a chord a bar
prog = [(55.0, [220, 261.6, 329.6]), (43.65, [174.6, 220, 261.6]), (65.4, [196, 261.6, 329.6]), (49.0, [196, 246.9, 293.7])]
for b in range(BEATS):
    tb = b * BT; root, ch = prog[(b // 4) % 4]
    breath = 12 <= b < 14; roll = 22 <= b < 24; drop = 24 <= b < 30; end = b >= 30
    if end:
        if b == 30:
            put(impact(), tb, 1.0); put(kick(1.3), tb); put(bass(55, 2.4), tb, 1.2)
            for k, (dt, g) in enumerate([(0, 1.3), (.3, .5), (.6, .28), (.9, .15), (1.2, .08)]):
                put(stab(prog[0][1], .9), tb + dt, g, (-.5, .5)[k % 2])
        continue
    if breath:
        if b == 12: put(pad(ch, 2 * BT), tb, 1.0); put(riser(2 * BT, 200, 1200), tb, .7)
        for k in range(4): put(hat(.03, .22), tb + k * BT / 4, 1, (-.4, .4)[k % 2])
        continue
    put(kick(1.15 if drop else 1.0), tb)
    if b % 2 == 1 and not roll: put(clap(), tb, 1.1 if drop else .9)
    for k in range(4 if (drop or b >= 14) else 2):
        sub = 4 if (drop or b >= 14) else 2
        put(hat(.035, .3 if k % 2 else .2), tb + k * BT / sub, 1, (-.35, .35)[k % 2])
    for k in (1, 3): put(bass(root * (2 if (drop and k == 3) else 1), BT / 2.2), tb + k * BT / 4, 1.15 if drop else 1)
    if not roll: put(stab(ch), tb + BT / 2, .9, (-.3, .3)[b % 2]); put(stab(ch), tb + BT * .75, .5 if drop else .35, (.3, -.3)[b % 2])
    if roll:
        n = 4 if b == 22 else 8
        for k in range(n): put(snare(), tb + k * BT / n, .35 + .5 * ((b - 22) * n + k) / (8 + n), 0)
        if b == 22: put(riser(2 * BT), tb, 1.0)
for t0 in (0.0, 14 * BT, 24 * BT): put(impact() * .5 if t0 == 24 * BT else whoosh(), max(0, t0 - (0 if t0 == 24 * BT else .3)))
put(impact() * .7, 0)
for t0 in eval(open('cuts.txt').read()): put(tick(), t0, .8, rng.uniform(-.3, .3))
LOOP = int(round(BEATS * BT * SR))
st = np.stack([L, Rr], 1); tail = st[LOOP:].copy(); st = st[:LOOP]; st[:len(tail)] += tail
st = np.tanh(st / np.max(np.abs(st)) * 1.6) / np.tanh(1.6) * .9
w = wave.open('music.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((st * 32767).astype(np.int16).tobytes()); w.close(); print('music', LOOP / SR, 's')
