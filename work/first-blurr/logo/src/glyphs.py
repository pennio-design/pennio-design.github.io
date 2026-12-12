# First Blurr letterforms: drawn on a 100-unit cap height, verticals 28, horizontals 20.
s, h = 28, 20
def rr(x,y,w,H,tl=0,tr=0,br=0,bl=0):
    return (f"M{x+tl},{y} H{x+w-tr} " + (f"Q{x+w},{y} {x+w},{y+tr} " if tr else "") +
            f"V{y+H-br} " + (f"Q{x+w},{y+H} {x+w-br},{y+H} " if br else "") +
            f"H{x+bl} " + (f"Q{x},{y+H} {x},{y+H-bl} " if bl else "") +
            f"V{y+tl} " + (f"Q{x},{y} {x+tl},{y} " if tl else "") + "Z")
def poly(*p): return "M"+" L".join(f"{a},{b}" for a,b in p)+"Z"
R0=30  # outer corner radius
G={}
def F(W=98):  return [rr(0,0,s,100,tl=6),rr(0,0,W,h,tl=6,tr=4),rr(0,40,W*.84,h,tr=4)]
def I():      return [rr(0,0,s,100,tl=4,tr=4,br=4,bl=4)]
def R(W=116):
    bowl=rr(0,0,W,60,tl=6,tr=R0,br=R0)+" "+rr(s,h,W-2*s+2,h,tr=8,br=8)
    return [bowl,rr(0,40,s,60,bl=4),poly((W*.46,58),(W*.46+31,58),(W+4,100),(W-28,100))]
def Ss(W=116):
    return [rr(0,0,W,h,tl=R0,tr=4),rr(0,0,s,60,tl=R0,bl=18),rr(0,40,W,h,tr=18,bl=18),
            rr(W-s,40,s,60,tr=18,br=R0),rr(0,80,W,h,br=R0,bl=4)]
def T(W=112): return [rr(0,0,W,h,tl=4,tr=4),rr(W/2-s/2,0,s,100,br=4,bl=4)]
def B(W=120):
    return [rr(0,0,W,100,tl=6,tr=R0,br=R0,bl=6)+" "+rr(s,h,W-2*s+4,h,tr=8,br=8)+" "+rr(s,60,W-2*s+4,h,tr=8,br=8)]
def L(W=100): return [rr(0,0,s,100,tl=4,bl=6),rr(0,80,W,h,br=4,bl=6)]
def U(W=120): return [rr(0,0,s,100,tl=4,bl=R0),rr(W-s,0,s,100,tr=4,br=R0),rr(0,80,W,h,bl=R0,br=R0)]
W={'F':98,'I':28,'R':116,'S':116,'T':112,'B':120,'L':100,'U':120}
FN={'F':F,'I':I,'R':R,'S':Ss,'T':T,'B':B,'L':L,'U':U}
def word(txt,gap=12):
    out=[];x=0
    for ch in txt:
        out.append((x,ch,FN[ch]()));x+=W[ch]+gap
    return out,x-gap
def g(x,parts,fill,extra=''):
    return f'<g transform="translate({x:.1f},0)" {extra}>'+''.join(f'<path d="{p}" fill="{fill}" fill-rule="evenodd"/>' for p in parts)+'</g>'
# Hulls: the same glyph with its counters filled, laid in the ground colour behind each trail layer
def R_hull(W=116): return [rr(0,0,W,60,tl=6,tr=R0,br=R0),rr(0,40,s,60,bl=4),poly((W*.46,58),(W*.46+31,58),(W+4,100),(W-28,100))]
def B_hull(W=120): return [rr(0,0,W,100,tl=6,tr=R0,br=R0,bl=6)]
HULL={'R':R_hull,'B':B_hull}
