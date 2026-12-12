"""Original soundtrack for cut 9, synthesised from scratch (no samples, no licensed music): an Afro-soul groove at 80 BPM in A minor, shaped to the scene's cues.
Run: python3 audio-orig.py out.wav WALL BA PM PA CTA PILL END   (all in beats; the scene exports them as window.CUES). Needs numpy."""
import sys, wave, numpy as np
SR=44100; BPM=80; BEAT=60/BPM; STEP=BEAT/4
wall,ba,pm,pa,cta,pill,end=[float(v) for v in sys.argv[2:9]] if len(sys.argv)>=9 else (9,15,20.5,26.5,31.5,35.5,42.5)
DUR=end*BEAT; N=int(SR*(DUR+1.5)); rng=np.random.default_rng(11); mix=np.zeros(N)
def add(sig,t,g=1.0):
    i=int(t*SR)
    if i<0 or i>=N: return
    j=min(N,i+len(sig)); mix[i:j]+=sig[:j-i]*g
def tt(n): return np.arange(n)/SR
def kick(): n=int(.32*SR);t=tt(n);ph=2*np.pi*np.cumsum(46+110*np.exp(-t/.035))/SR;return np.sin(ph)*np.exp(-t/.13)*1.0
def clap():
    n=int(.2*SR);t=tt(n);x=rng.normal(0,1,n);hp=x-np.convolve(x,np.ones(30)/30,'same');return hp*(np.exp(-t/.05)+.5*np.exp(-np.maximum(0,t-.015)/.06))*.35
def shk(a):
    n=int(.06*SR);t=tt(n);x=rng.normal(0,1,n);hp=x-np.convolve(x,np.ones(6)/6,'same');return hp*np.exp(-t/.016)*(.2 if a else .1)
def logdrum(f,d=.42):
    n=int(d*SR);t=tt(n);fr=f*(1+.5*np.exp(-t/.05));ph=2*np.pi*np.cumsum(fr)/SR;y=np.sin(ph)+.25*np.sin(2*ph);y=np.tanh(1.6*y)
    return y*np.exp(-t/.22)*np.minimum(1,t/.004)*.55
def pluck(f,d=.9):
    n=int(d*SR);t=tt(n);y=sum(np.sin(2*np.pi*f*h*t)*np.exp(-t/(.35/h**.7))/h**1.1 for h in (1,2,3,4,5,6))
    return y*np.minimum(1,t/.003)*.22
def pad(f,d):
    n=int(d*SR);t=tt(n);y=np.zeros(n)
    for det in (-.004,0,.004):
        for h,a in ((1,1),(2,.5),(3,.25)): y+=a*np.sin(2*np.pi*f*h*(1+det)*t+rng.uniform(0,6))
    env=np.minimum(1,t/.5)*np.minimum(1,(d-t)/.5);return y*env*.05
def riser(d):
    n=int(d*SR);x=rng.normal(0,1,n);sm=x-np.convolve(x,np.ones(40)/40,'same');k=np.linspace(0,1,n)**2.2;return sm*k*.32
def crash():
    n=int(1.4*SR);x=rng.normal(0,1,n);hp=x-np.convolve(x,np.ones(10)/10,'same');return hp*np.exp(-tt(n)/.45)*.3
A=55.0
def hz(semi): return A*2**(semi/12)
chords=[(0,[12,15,19]),(-4,[8,12,15]),(3,[15,19,22]),(-2,[10,14,17])]  # Am, F, C, G
mel=[(0,19),(3,22),(6,24),(8,22),(10,19),(12,17),(14,19)]                # pentatonic motif, semitones above A1 on a 16-step bar
bass=[(0,0),(3,0),(6,-2),(10,3),(12,-2)]
B=lambda b:b*BEAT
bars=int(np.ceil(end/4))
for bar in range(bars):
    b0=bar*4; t0=B(b0)
    ch=chords[bar%4]
    if b0<end: add(pad(hz(ch[0]+0),min(4*BEAT,DUR-t0)+.2),t0,1.0); [add(pad(hz(s),min(4*BEAT,DUR-t0)+.2),t0,.8) for s in ch[1]]
    for s in range(16):
        b=b0+s/4; t=t0+s*STEP+(STEP*.14 if s%2 else 0)
        if b>=end: break
        full=(wall<=b<pa) or (cta<=b)
        soft=(b<wall) or (pa<=b<cta)
        if s%4==0:
            if full: add(kick(),t,.9)
            elif soft and (b>=wall-4 or s==0): add(kick(),t,.45 if b<wall else .35)
        if s in (6,14) and full and b>=ba: add(kick(),t,.45)
        if full and s%2==0 and not(b<wall): add(shk(s%4==2),t)
        if (full or (b>=wall-4 and b<wall)) and s%2==0: add(shk(s%4==2),t,.8)
        if full and s in (4,12): add(clap(),t,.7)
        if full and b>=wall:
            for st,semi in bass:
                if s==st: add(logdrum(hz(semi+12 if semi>-3 else semi+12)),t,.9)
        if b>=ba and b<end-1.5 and ((wall<=b<pa) or b>=cta or (pa<=b<cta and s in (0,8))):
            for st,semi in mel:
                if s==st: add(pluck(hz(semi)),t,.9 if (wall<=b<pa or b>=pill) else .6)
add(riser(B(2)),B(wall-2),.9); add(crash(),B(wall),.9)
add(riser(B(2)),B(cta-2),.7); add(crash(),B(cta),.6); add(crash(),B(pill),.8)
# last note rings out
add(pluck(hz(19),2.2),B(end-3),.9); add(pad(hz(12),2.6),B(end-3),1.2)
fade=np.ones(N); L=int(2.0*SR); e=int(DUR*SR); fade[e-L:e]=np.linspace(1,0,L); fade[e:]=0; mix*=fade
mix=np.tanh(mix*1.2)/np.tanh(1.2); mix=mix/np.max(np.abs(mix))*.85
pcm=(np.stack([mix,mix],1)[:int(DUR*SR)]*32767).astype('<i2')
with wave.open(sys.argv[1],'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('wrote',len(pcm)/SR,'s')
