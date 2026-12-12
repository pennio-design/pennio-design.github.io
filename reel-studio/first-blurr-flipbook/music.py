import numpy as np, wave
SR=44100; BPM=120; BT=60/BPM; BEATS=39
N=int((BEATS*BT+2.5)*SR); out=np.zeros(N)
rng=np.random.default_rng(1)
def put(sig,t,g=1.0):
    i=int(t*SR); j=min(N,i+len(sig)); out[i:j]+=sig[:j-i]*g
def kick():
    t=np.arange(int(.35*SR))/SR; f=45+75*np.exp(-t*28); ph=2*np.pi*np.cumsum(f)/SR
    return np.sin(ph)*np.exp(-t*7)*1.0
def clap():
    t=np.arange(int(.2*SR))/SR; n=rng.normal(0,1,len(t))
    env=np.exp(-t*22)+0.6*np.exp(-np.maximum(t-0.012,0)*30)*(t>0.012)
    from numpy.fft import rfft,irfft
    s=n*env; S_=rfft(s); fr=np.fft.rfftfreq(len(s),1/SR); S_[(fr<900)|(fr>5000)]=0; return irfft(S_,len(s))*1.6
def hat(d=.05):
    t=np.arange(int(d*SR))/SR; n=rng.normal(0,1,len(t)); n=np.diff(np.concatenate([[0],n])); return n*np.exp(-t*90)*0.35
def tick():
    t=np.arange(int(.03*SR))/SR; n=rng.normal(0,1,len(t)); n=np.diff(np.concatenate([[0],n])); return n*np.exp(-t*220)*0.5
def bass(f,d):
    t=np.arange(int(d*SR))/SR; s=np.sin(2*np.pi*f*t)+0.25*np.sin(4*np.pi*f*t); return s*np.minimum(1,t*80)*np.exp(-t*2.5)*0.55
def stab(fs,d=.22):
    t=np.arange(int(d*SR))/SR; s=sum(((2*((f*t)%1))-1) for f in fs)/len(fs)
    slow=d>1
    from numpy.fft import rfft,irfft
    S_=rfft(s); fr=np.fft.rfftfreq(len(s),1/SR); S_[fr>2600]*=0.08; s=irfft(S_,len(s))
    return s*np.exp(-t*(1.6 if slow else 12))*0.32
prog=[(55,[220,261.6,329.6]),(43.65,[174.6,220,261.6]),(65.4,[196,261.6,329.6]),(49,[196,246.9,293.7])]
# intro riser 0-4 beats
t=np.arange(int(4*BT*SR))/SR; n=rng.normal(0,1,len(t)); env=(t/t[-1])**2
put(n*env*0.18,0); put(np.sin(2*np.pi*np.cumsum(200+1800*env)/SR)*env*0.08,0)
for b in range(4,BEATS):
    tb=b*BT; bar=(b-4)//4; root,ch=prog[bar%4]
    last = b>=BEATS-2
    if not last:
        put(kick(),tb)
        if b%2==1: put(clap(),tb)
        for k in range(2): put(hat(),tb+k*BT/2,0.8 if k else 0.5)
        if 30<=b<34:
            for k in range(4): put(hat(.03),tb+k*BT/4,0.6)
        if b%4==0: put(bass(root,BT*3.6),tb)
        put(stab(ch),tb+BT/2)
    else:
        if b==BEATS-2:
            put(kick(),tb,1.2); put(bass(55,3.4),tb)
            for k,(dt,g) in enumerate([(0,1.4),(.375,.55),(.75,.32),(1.125,.18),(1.5,.1)]): put(stab(prog[0][1],2.6),tb+dt,g)
for t0 in eval(open('cuts.txt').read()): put(tick(),t0,0.9)
# seamless loop: 40 beats exactly; whatever rings past the end is mixed back into the start
LOOP=int(round(40*BT*SR))
tail=out[LOOP:].copy(); out=out[:LOOP]; out[:len(tail)]+=tail
out/=np.max(np.abs(out))*1.15
w=wave.open('music.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out*32767).astype(np.int16).tobytes()); w.close()
