import numpy as np, subprocess, sys
from PIL import Image, ImageFilter, ImageOps
A='a/'; W,H=1080,1920; FPS=30; BF=15   # frames per beat
fl=['electric-citrus','midnight-berry','overload-mango','static-apple','voltage-pineapple']
col={'electric-citrus':'#174BFF','midnight-berry':'#FF168C','overload-mango':'#FFC400','static-apple':'#D7FF00','voltage-pineapple':'#FF6A13'}
cans={f:Image.open(A+f'can-{f}.png').convert('RGBA') for f in fl}
def bg(c):  return Image.new('RGB',(W,H),c)
def canframe(f,ground,scale=1.0,dx=0,rot=0):
    im=bg(ground); c=cans[f]
    h=int(1620*scale); w=int(c.width*h/c.height); cc=c.resize((w,h),Image.LANCZOS)
    if rot: cc=cc.rotate(rot,expand=True,resample=Image.BICUBIC)
    sh=Image.new('RGBA',cc.size,(0,0,0,0)); a=cc.getchannel('A').filter(ImageFilter.GaussianBlur(30)); sh.putalpha(a.point(lambda v:int(v*.5)))
    x=(W-cc.width)//2+dx; y=(H-cc.height)//2
    im.paste((0,0,0),(x+30,y+40),sh); im.paste(cc,(x,y),cc); return im
def cover(path,z=1.0,ox=.5,oy=.5,ground='#07070a'):
    im=Image.open(path).convert('RGBA'); s=max(W/im.width,H/im.height)*z
    r=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    x=int((W-r.width)*ox); y=int((H-r.height)*oy); out=bg(ground); out.paste(r,(x,y),r); return out
def contain(path,z=1.0,ground='#07070a'):
    im=Image.open(path).convert('RGBA'); s=min(W/im.width,H/im.height)*z
    r=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    out=bg(ground); out.paste(r,((W-r.width)//2,(H-r.height)//2),r); return out
def glowbg():
    yy,xx=np.mgrid[0:H,0:W].astype(float)
    g=lambda cx,cy,rx,ry,c,s:np.exp(-(((xx-cx)/rx)**2+((yy-cy)/ry)**2))[...,None]*np.array(c)/255*s
    a=np.zeros((H,W,3))+np.array([7,7,10])/255+g(150,1200,600,800,(23,75,255),.7)+g(950,1350,560,760,(255,22,140),.6)
    return Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
GLOW=glowbg()
def ice(z):
    im=Image.open('/home/user/pennio-design.github.io/work/first-blurr/img/ice-splash.webp').convert('RGBA')
    s=W/im.width*1.05*z; r=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    out=GLOW.copy(); out.paste(r,((W-r.width)//2,(H-r.height)//2+60),r); return out
def zoom(img,z):
    if abs(z-1)<1e-3: return img
    w,h=int(W*z),int(H*z); r=img.resize((w,h),Image.LANCZOS); return r.crop(((w-W)//2,(h-H)//2,(w-W)//2+W,(h-H)//2+H))

from PIL import ImageDraw
def card(path,maxw=960,maxh=1500,rot=0,z=1.0):
    im=Image.open(path).convert('RGB')
    s=min(maxw/im.width,maxh/im.height)*z
    r=im.resize((int(im.width*s),int(im.height*s)),Image.LANCZOS)
    m=Image.new('L',r.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,r.width-1,r.height-1],radius=28,fill=255)
    rr=r.convert('RGBA'); rr.putalpha(m)
    if rot: rr=rr.rotate(rot,expand=True,resample=Image.BICUBIC)
    out=GLOW.copy()
    sh=Image.new('RGBA',rr.size,(0,0,0,0)); sh.putalpha(rr.getchannel('A').filter(ImageFilter.GaussianBlur(28)).point(lambda v:int(v*.6)))
    x=(W-rr.width)//2; y=(H-rr.height)//2
    out.paste((0,0,0),(x+24,y+36),sh); out.paste(rr,(x,y),rr); return out
TINT=[(23,75,255),(255,22,140),(215,255,0)]
def ghost(img,k):   # the Blurr cut: three tinted copies trailing to the left, fading over 4 frames
    if k>=4: return img
    a=np.asarray(img).astype(float); out=a.copy(); fade=1-k/4
    for i,(dx,t) in enumerate(zip((70,140,210),TINT)):
        s=np.roll(a,-int(dx*fade),axis=1); lum=s.mean(2,keepdims=True)/255
        tint=lum*np.array(t)
        out=np.maximum(out,out*(1-.45*fade)+tint*.45*fade) if True else out
    return Image.fromarray(out.clip(0,255).astype('uint8'))
shots=[]   # (frames, render(fi,n)->img, ghostcut)
def S(n,fn,g=False): shots.append((n,fn,g))
# 1 build: trail slides out of the R
S(BF*1,lambda i,n: Image.open(A+'build-0.png').convert('RGB'))
S(BF*2,lambda i,n: Image.open(A+f'build-{min(10,int(i/n*16))}.png').convert('RGB'))
S(BF*1,lambda i,n: zoom(Image.open(A+'build-10.png').convert('RGB'),1+0.03*i/n))
# 2 logo flips grounds, half beats
for g in ['blue','white','pink','acid','black','blue','white','acid']:
    S(BF//2+ (1 if len(shots)%2 else 0),lambda i,n,g=g: zoom(Image.open(A+f'L-{g}.png').convert('RGB'),1.04-0.04*i/n),True)
# 3 B mark flips
for g in ['black','blue','pink','acid','white','black','blue','pink']:
    S(BF//2+(1 if len(shots)%2 else 0),lambda i,n,g=g: zoom(Image.open(A+f'B-{g}.png').convert('RGB'),1+0.06*i/n),True)
# 4 each can on a contrasting ground, half beats; then a slow push on Electric Citrus
grounds={'electric-citrus':'#FF168C','midnight-berry':'#174BFF','overload-mango':'#090909','static-apple':'#174BFF','voltage-pineapple':'#090909'}
for f in fl: S(BF//2+(1 if len(shots)%2 else 0),lambda i,n,f=f: canframe(f,grounds[f],0.92+0.04*i/n),True)
S(52,lambda i,n: canframe('electric-citrus','#090909',0.9+0.1*i/n,rot=-8+4*i/n))
# 5 renders
S(BF*2,lambda i,n: ice(1+0.06*i/n),True)
S(BF,lambda i,n: cover('/home/user/pennio-design.github.io/work/first-blurr/img/lineup.webp',1.0+0.05*i/n,ox=.5-.15*i/n),True)
S(BF,lambda i,n: cover('/home/user/pennio-design.github.io/work/first-blurr/img/ice-can.webp',1.0+0.05*i/n),True)
# 6 mockups: every concept render, as framed cards on the lit set (8 beats)
S(BF*2,lambda i,n: card('/home/user/pennio-design.github.io/work/first-blurr/img/billboard.webp',1000,1500,0,1.35+0.35*i/n),True)
S(BF,lambda i,n: card('/home/user/pennio-design.github.io/work/first-blurr/img/billboard-artwork.webp',1000,1500,-3,1.2+0.05*i/n),True)
S(BF,lambda i,n: card('/home/user/pennio-design.github.io/work/first-blurr/img/banner.webp',1000,1500,3,1.15+0.06*i/n),True)
S(BF*2,lambda i,n: card('/home/user/pennio-design.github.io/work/first-blurr/img/in-hand.webp',760,1300,-2,1+0.05*i/n),True)
S(BF,lambda i,n: card('/home/user/pennio-design.github.io/work/first-blurr/img/party.webp',900,1300,2,1+0.04*i/n),True)
S(BF,lambda i,n: card('/home/user/pennio-design.github.io/work/first-blurr/img/tee.webp',800,1300,-2,1+0.04*i/n),True)
# 6 flipbook climax: cans on quarter beats, ground flipping with them
order=(fl*4)[:16]; gr=['#090909','#174BFF','#FF168C','#D7FF00']
for k,f in enumerate(order):
    S([4,4,4,3][k%4],lambda i,n,f=f,k=k: canframe(f,gr[k%4] if gr[k%4]!=col[f] else '#090909',0.95,rot=[-6,0,6,0][k%4]),k%4==0)
# 7 end: logo, then B mark
S(BF*3,lambda i,n: zoom(Image.open(A+'build-10.png').convert('RGB'),1.0+0.04*i/n),True)
S(BF*3,lambda i,n: (lambda im,f: Image.blend(Image.new('RGB',(W,H),(9,9,9)),im,f))(zoom(Image.open(A+'B-black.png').convert('RGB'),1+0.025*i/n), min(1,max(0,(n-i)/8))),True)
total=sum(s[0] for s in shots); print('frames',total,'seconds',total/FPS)
cuts=[];f0=0
for n,_,_ in shots: cuts.append(f0/FPS); f0+=n
open('cuts.txt','w').write(repr(cuts[1:]))
if len(sys.argv)>1 and sys.argv[1]=='plan': sys.exit()
p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i','music.wav','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','reel-raw.mp4'],stdin=subprocess.PIPE)
for n,fn,g in shots:
    for i in range(n):
        img=fn(i,n).convert('RGB')
        if g: img=ghost(img,i)
        p.stdin.write(img.tobytes())
p.stdin.close(); p.wait(); print('done')
