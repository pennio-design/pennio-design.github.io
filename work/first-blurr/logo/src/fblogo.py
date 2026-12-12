import sys; sys.path.insert(0,__import__('os').path.dirname(__file__))
from glyphs import *
SK=-12; GAP=9
def G(x,parts,fill,extra=''):
    return f'<g transform="translate({x:.1f},0)" style="fill:{fill}"{extra}>'+''.join(f'<path d="{p}" fill-rule="evenodd"/>' for p in parts)+'</g>'
def layer(x,ch,parts,fill,bg,knock,op=1,cls='',back=0):
    hull=G(x,HULL[ch](),bg,f' stroke-width="{knock}" stroke-linejoin="round" style="stroke:{bg}"'.replace(' style="stroke','; stroke') if False else '')
    hull=f'<g transform="translate({x:.1f},0)" style="fill:{bg};stroke:{bg}" stroke-width="{knock}" stroke-linejoin="round">'+''.join(f'<path d="{p}"/>' for p in HULL[ch]())+'</g>'
    a=f' class="{cls}" style="--back:{back}px"' if cls else ''
    o=f' opacity="{op}"' if op<1 else ''
    return f'<g{a}{o}>{hull}{G(x,parts,fill)}</g>'
def trail(x,ch,parts,main,bg,mode,echo,offs,knock):
    out=''
    for i in reversed(range(len(offs))):
        f=echo[i] if mode=='color' else main
        op=1 if mode=='color' else [.6,.38,.22,.12][i]
        out+=layer(x+offs[i],ch,parts,f,bg,knock,op,'tl',-offs[i])
    return out+layer(x,ch,parts,main,bg,knock)
def logo(main='#F5F5F2',echo=('#174BFF','#FF168C','#D7FF00'),bg='#090909',mode='color',fs=.6,knock=6,cls='wm',label='First Blurr'):
    offs=(22,41,57) if mode=='color' else (20,37,51,62)
    top,tw=word('FIRST',GAP); bot,bw=word('BLURR',GAP)
    lx,_,rp=bot[-1]
    body=''.join(G(x,p,main) for x,c,p in bot[:-1])+trail(lx,'R',rp,main,bg,mode,echo,offs,knock)
    firstg=f'<g transform="translate(0,{-100*fs-14:.1f}) scale({fs})">'+''.join(G(x,p,main) for x,c,p in top)+'</g>'
    H=100+100*fs+14; W=bw+offs[-1]+H*0.22+36
    inner=f'<g transform="translate({14+H*0.22:.1f},{100*fs+18:.1f}) skewX({SK})">{firstg}{body}</g>'
    return f'<svg class="{cls}" viewBox="0 0 {W:.0f} {H+10:.0f}" role="img" aria-label="{label}">{inner}</svg>', W, H+10, inner
def mark(main='#F5F5F2',echo=('#174BFF','#FF168C','#D7FF00'),bg='#090909',mode='color',knock=6,cls='bm'):
    offs=(24,44,60) if mode=='color' else (22,40,55,66)
    inner=trail(0,'B',B(),main,bg,mode,echo,offs,knock)
    W=120+offs[-1]+22+30
    return f'<svg class="{cls}" viewBox="0 0 {W:.0f} 116" role="img" aria-label="First Blurr B mark"><g transform="translate(36,8) skewX({SK})">{inner}</g></svg>', W, 116
