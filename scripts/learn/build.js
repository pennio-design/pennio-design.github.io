/* node build.js : renders every course to amomesh/learn/<id>/NN.png and amomesh/learn/<id>.pdf, and writes learn/index.json */
const {chromium}=require('playwright');const fs=require('fs'),path=require('path');
const courses=require('./courses.js');const root=path.resolve(__dirname,'../../');const out=path.join(root,'amomesh/learn');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
function html(c,sl,i,n){
 const acc=c.color;let body='';
 if(sl.k==='title')body=`<div class="tag">${esc(c.tag)} · ${c.minutes} min</div><h1>${esc(sl.h)}</h1><p class="sub">${esc(sl.s)}</p><div class="brand">Amọ̀Mesh</div>`;
 else if(sl.k==='steps')body=`<h2>${esc(sl.h)}</h2><ol>${sl.items.map((t,j)=>`<li><span class="n">${j+1}</span><span>${esc(t)}</span></li>`).join('')}</ol>`;
 else if(sl.k==='points')body=`<h2>${esc(sl.h)}</h2><div class="g g${sl.items.length}">${sl.items.map(([a,b])=>`<div class="c"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div>`;
 else if(sl.k==='try')body=`<div class="tag">Exercise</div><h2>${esc(sl.h)}</h2><div class="try">${esc(sl.text)}</div>`;
 else body=`<h2>${esc(sl.h)}</h2><ul class="dn">${sl.items.map(t=>`<li><span class="ck">✓</span><span>${esc(t)}</span></li>`).join('')}</ul>`;
 return `<!doctype html><meta charset=utf-8><style>
@font-face{font-family:Inter;font-weight:400;src:url(file://${root}/fonts/inter-400.woff2)}@font-face{font-family:Inter;font-weight:600;src:url(file://${root}/fonts/inter-600.woff2)}@font-face{font-family:Inter;font-weight:800;src:url(file://${root}/fonts/inter-800.woff2)}
*{box-sizing:border-box;margin:0}html,body{width:1600px;height:900px}body{background:#0f1420;color:#eef1f7;font:400 34px/1.35 Inter,sans-serif;padding:84px 110px;position:relative;overflow:hidden}
body:before{content:"";position:absolute;right:-220px;top:-220px;width:640px;height:640px;border-radius:50%;background:${acc};opacity:.16}
h1{font:800 96px/1.05 Inter;max-width:1200px;margin:24px 0}h2{font:800 62px/1.1 Inter;margin-bottom:48px}.sub{font-size:40px;opacity:.75;max-width:1000px}
.tag{display:inline-block;padding:8px 22px;border-radius:99px;background:${acc};color:#0f1420;font:600 26px Inter;margin-bottom:12px}.brand{position:absolute;left:110px;bottom:70px;font:600 28px Inter;opacity:.6}
ol,ul{list-style:none;padding:0}li{display:flex;gap:28px;align-items:flex-start;background:rgba(255,255,255,.06);border-radius:24px;padding:22px 30px;margin-bottom:18px;font-size:34px}
.n{flex:none;width:56px;height:56px;border-radius:50%;background:${acc};color:#0f1420;font:800 32px/56px Inter;text-align:center}.ck{flex:none;color:${acc};font-weight:800}
.g{display:grid;gap:22px;grid-template-columns:1fr 1fr}.g3{grid-template-columns:1fr 1fr 1fr}.c{background:rgba(255,255,255,.06);border-radius:24px;padding:28px 32px}.c b{display:block;font:800 36px Inter;color:${acc};margin-bottom:10px}.c span{font-size:29px;opacity:.9}
.try{background:rgba(255,255,255,.07);border-radius:28px;padding:48px 56px;font-size:44px;line-height:1.35;max-width:1250px}
.foot{position:absolute;right:110px;bottom:70px;font:600 26px Inter;opacity:.55}</style><body>${body}<div class="foot">${esc(c.title)} · ${i+1} / ${n}</div></body>`;
}
/* clips.json: the second each step starts at, written by clips/record.js */
const cf=path.join(__dirname,'clips/clips.json'),clips=fs.existsSync(cf)?JSON.parse(fs.readFileSync(cf)):{};
const info=c=>({id:c.id,title:c.title,tag:c.tag,minutes:c.minutes,color:c.color,blurb:c.blurb,pages:c.slides.length,pdf:c.id+'.pdf',slides:c.slides.map((s,i)=>{const k=c.id+'-'+(i+1),f=path.join(out,'clips',k+'.mp4');return clips[k]&&fs.existsSync(f)?{...s,clip:{at:clips[k],kb:Math.round(fs.statSync(f).size/1024)}}:s})});
const write=()=>fs.writeFileSync(path.join(out,'index.json'),JSON.stringify(courses.map(info)));
if(process.argv[2]==='words'){write();console.log('words written, pictures left alone');process.exit(0);} /* the app shows the words; pictures are for the Board and the PDFs */
(async()=>{const b=await chromium.launch();let made=0;
for(const c of courses){const dir=path.join(out,c.id);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
 const p=await b.newPage({viewport:{width:1600,height:900}});const pages=[];
 for(let i=0;i<c.slides.length;i++){const h=html(c,c.slides[i],i,c.slides.length);await p.setContent(h,{waitUntil:'load'});await p.addScriptTag({path:path.join(root,'typography.js')});await p.evaluate(()=>document.fonts.ready);
  const over=await p.evaluate(()=>document.documentElement.scrollHeight>900||document.body.scrollHeight>900||[...document.querySelectorAll('li,.c,.try')].some(e=>e.getBoundingClientRect().bottom>830));
  if(over)console.log('OVERFLOW',c.id,i+1);
  await p.screenshot({path:path.join(dir,String(i+1).padStart(2,'0')+'.png')});pages.push(h);}
 const all=pages.map(h=>h.replace(/<!doctype html><meta charset=utf-8>/,'')).map(h=>h.replace(/<style>[\s\S]*?<\/style>/,'')).map(h=>`<section>${h.replace(/<body>/,'').replace(/<\/body>/,'')}</section>`);
 const style=pages[0].match(/<style>[\s\S]*?<\/style>/)[0].replace(/html,body\{width:1600px;height:900px\}body\{/,'@page{size:1600px 900px;margin:0}html,body{margin:0}section:not(:last-child){break-after:page}section{width:1600px;height:897px;break-inside:avoid;position:relative;overflow:hidden;background:#0f1420;color:#eef1f7;font:400 34px/1.35 Inter,sans-serif;padding:84px 110px}section:before{content:"";position:absolute;right:-220px;top:-220px;width:640px;height:640px;border-radius:50%;background:'+c.color+';opacity:.16}body{').replace('body:before{','x:before{');
 await p.setContent('<!doctype html><meta charset=utf-8>'+style+'<body>'+all.join('')+'</body>',{waitUntil:'load'});await p.addScriptTag({path:path.join(root,'typography.js')});await p.evaluate(()=>document.fonts.ready);
 await p.pdf({path:path.join(out,c.id+'.pdf'),preferCSSPageSize:true,printBackground:true});
 {const {execFileSync}=require('child_process');const f=path.join(out,c.id+'.pdf');execFileSync('python3',['-c',`
import sys,subprocess,glob,os,tempfile
from pypdf import PdfReader,PdfWriter
from PIL import Image,ImageStat
f=sys.argv[1];n=int(sys.argv[2]);r=PdfReader(f)
if len(r.pages)>n:
    d=tempfile.mkdtemp();subprocess.run(['pdftoppm','-png','-r','6',f,d+'/p'],stderr=subprocess.DEVNULL)
    fs=sorted(glob.glob(d+'/p-*.png'));keep=[]
    for i,p in enumerate(fs):
        im=Image.open(p).convert('L');st=ImageStat.Stat(im)
        # a real slide has text, so its variance is higher than a page of flat background and one corner circle
        keep.append((i,st.stddev[0]))
    keep.sort(key=lambda t:-t[1]);ok=sorted(i for i,_ in keep[:n])
    w=PdfWriter();[w.add_page(r.pages[i]) for i in ok];w.write(f)
`,f,String(c.slides.length)]);}
 made++;await p.close();}
write();await b.close();console.log('built',made);})();
