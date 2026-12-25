/* Looping clips for the "how to" pages of the lessons, recorded from the real app.
   node scripts/learn/clips/record.js [clip ids, such as studio-3]     (repo served on :3000, needs Playwright and ffmpeg)
   Each clip in clips.js drives the app with a real mouse. Here every change on screen is photographed once; compose.py then
   moves the view, draws the finger and writes pj-studio/learn/clips/<id>.mp4 and .webp (the still), and clips.json gets the
   second at which each step of the page starts. */
const {chromium}=require('playwright'),fs=require('fs'),os=require('os'),path=require('path'),{execFile}=require('child_process');
const G=require('../../guide/build.js'),CLIPS=require('./clips.js'),root=path.resolve(__dirname,'../../..'),out=path.join(root,'pj-studio/learn/clips'),FPS=15;
const ids=Object.keys(CLIPS).filter(k=>process.argv.length<3||process.argv.slice(2).some(a=>k===a||k.startsWith(a+'-')));
/* saved after every clip, so a stopped run keeps what it finished */
function save(id,t){const f=path.join(__dirname,'clips.json'),J=fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):{};J[id]=t;fs.writeFileSync(f,JSON.stringify(Object.fromEntries(Object.keys(CLIPS).filter(k=>J[k]).map(k=>[k,J[k]])),null,1))}
async function record(b,id){
 const c=CLIPS[id],tmp=fs.mkdtempSync(path.join(os.tmpdir(),'clip-'));
 const p=await(await b.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1.25,serviceWorkers:'block'})).newPage();p.setDefaultTimeout(30000);
 p.on('pageerror',e=>/createRadial/.test(e.message)||console.log(id,'page error',e.message));
 await p.goto('http://localhost:3000/pj-studio/?test=1');await p.waitForFunction(()=>window.PJModes&&window.PJQuest&&PJQuest.open&&window.PJLearn);await p.waitForTimeout(1500);
 await p.evaluate(G.helpers);if(!c.bare)await p.evaluate(G.cast);
 if(c.bare==='ball')await p.evaluate(n=>{const o=C.objs[0];o.name='Ball';const old=new C.THREE.Box3().setFromObject(o).getSize(new C.THREE.Vector3()).y/2/o.scale.y;o.geometry=__pjQuadSphere(old,n);delete o.userData.sc;o.scale.setScalar(.22);o.position.set(.75,.22,.1);o.updateMatrixWorld(true)},c.n||24); /* the ball alone: much quicker to draw here than the full character */
 await p.evaluate(()=>{/* nothing pops up over the lesson, and the frame rate of the recording computer is not shown as if it were the learner's */
  const s=document.createElement('style');s.textContent='body>div[style*="z-index: 95"]{display:none!important}#pjNerd .ng>:first-child{display:none!important}.toast,#toast,[class*=pjq-]{display:none!important}#pjLevelUp,.pjq-lv{display:none!important}*{transition:none!important;animation-duration:.001s!important}';document.head.append(s);
  H.run=t=>{const c=PJMenus.commands().find(c=>c[1]===t);if(!c)throw Error('no command '+t);c[2]()};
  H.scr=(x,y,z)=>{const r=C.renderer.domElement.getBoundingClientRect(),v=new C.THREE.Vector3(x,y,z).project(C.cam);return[r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]};
  H.at=o=>{const v=new C.THREE.Vector3();new C.THREE.Box3().setFromObject(o).getCenter(v);return H.scr(v.x,v.y,v.z)};
  H.item=t=>{const A=[...document.querySelectorAll('.pjm-i')].filter(b=>b._d);return A.filter(b=>b._d.l===t).pop()||A.filter(b=>b._d.l.startsWith(t)).pop()}});
 const js=(c,a)=>p.evaluate(([c,a])=>new Function('a','return (async()=>{'+c+'})()')(a),[c,a]);
 const T=[],marks=[];let n=-1,cur=[700,430],cam=[1280,640,400];
 const shoot=async()=>{n++;await p.screenshot({path:`${tmp}/${n}.jpg`,type:'jpeg',quality:93})};
 const fr=(k=1,down=0)=>{for(let i=0;i<k;i++)T.push([n,cur[0],cur[1],down,...cam])};
 const point=async t=>{if(Array.isArray(t))return t;const r=await p.evaluate(c=>{const e=new Function('return '+c)();if(!e)return null;if(Array.isArray(e))return e;e.scrollIntoView&&e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();return[e.matches('.pjm-i')?r.x+38:r.x+r.width/2,r.y+r.height/2]},/^((H|C|document)\b|\[)/.test(t)?t:t[0]==='#'?`H.q(${JSON.stringify(t)})`:`H.item(${JSON.stringify(t)})||H.text(${JSON.stringify(t)})`);if(!r)throw Error('nothing to tap: '+t);return r};
 const glide=async(q,k=9)=>{const a=cur;for(let i=1;i<=k;i++){const u=i/k,e=u<.5?2*u*u:1-2*(1-u)*(1-u);cur=[a[0]+(q[0]-a[0])*e,a[1]+(q[1]-a[1])*e];fr()}await p.mouse.move(q[0],q[1],{steps:4})};
 const r={p,js,
  step:i=>{marks[i]=T.length/FPS},
  look:(w,x,y)=>{cam=[w,x,y]},wide:()=>{cam=[1280,640,400]},
  hold:async(s=1)=>{fr(Math.round(s*FPS))},
  see:async(s=1,wait=300)=>{await p.waitForTimeout(wait);await shoot();fr(Math.round(s*FPS))},
  aim:async(t,w=620)=>{const q=await point(t);if(w)cam=[w,q[0],q[1]];await shoot();await glide(q)},
  tap:async(t,o={})=>{await r.aim(t,o.w===undefined?620:o.w);fr(3,1);await p.mouse.down();await p.mouse.up();await p.waitForTimeout(o.wait||350);await shoot();fr(4,2);if(o.away)cam=[o.away,...(o.at||[560,400])];fr(Math.round((o.after==null?.6:o.after)*FPS))},
  drag:async(a,b,o={})=>{a=await point(a);b=await point(b);if(o.w)cam=[o.w,(a[0]+b[0])/2,(a[1]+b[1])/2];await glide(a);await p.mouse.down();fr(2,1);const k=o.n||12;for(let i=1;i<=k;i++){const u=i/k;cur=[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u+(o.arc||0)*Math.sin(Math.PI*u)];await p.mouse.move(...cur,{steps:2});await p.waitForTimeout(30);await shoot();fr(o.slow||2,1)}await p.mouse.up();await p.waitForTimeout(150);await shoot();fr(Math.round((o.after==null?.6:o.after)*FPS))},
  mode:async(name,o={})=>{await r.tap('#pjModeSel');await r.tap("[...document.querySelectorAll('#pjModeList button')].find(b=>b.innerText.trim().startsWith("+JSON.stringify(name)+"))",{wait:900,after:.4,...o})},
  /* drag a slider, found by its words, to a share of its length */
  slide:async(label,u,o={})=>{const q=await js("const i=[...document.querySelectorAll('input[type=range]')].filter(i=>i.offsetHeight).find(i=>((i.getAttribute('aria-label')||'')===a)||(i.closest('label')||i.parentElement).innerText.trim().startsWith(a));i.scrollIntoView({block:'nearest'});const b=i.getBoundingClientRect(),u=(i.value-i.min)/(i.max-i.min);return[b.x+8+(b.width-16)*u,b.y+b.height/2,b.x+8,b.width-16]",label);await r.drag([q[0],q[1]],[q[2]+q[3]*u,q[1]],{w:760,n:8,after:.4,...o})},
  type:async(t,s=.7)=>{await p.keyboard.press('Control+a');for(const ch of t){await p.keyboard.type(ch);await shoot();fr(4)}fr(Math.round(s*FPS))},
  pick:async(sel,v,s=.9)=>{await p.selectOption(sel,{label:v});await p.waitForTimeout(350);await shoot();fr(3,2);fr(Math.round(s*FPS))},
  film:async(code,k,slow=1)=>{for(let i=0;i<k;i++){await js(code,i/(k-1));await p.waitForTimeout(30);await shoot();fr(slow)}}};
 try{if(c.setup)await js(c.setup);await p.waitForTimeout(700);await shoot();fr(6);await c.run(r);}catch(e){console.log('FAIL',id,e.message.slice(0,300));await p.screenshot({path:path.join(os.tmpdir(),'fail-'+id+'.png')});process.exitCode=1;await p.context().close();return}
 await p.context().close();fs.writeFileSync(tmp+'/t.json',JSON.stringify({fps:FPS,frames:T,still:c.still||0,crf:c.crf||30}));
 const t=[...Array(c.steps)].map((_,i)=>marks[i]==null?null:+marks[i].toFixed(2));
 const log=await new Promise((ok,no)=>execFile('python3',[path.join(__dirname,'compose.py'),tmp,path.join(out,id)],(e,o,x)=>e?no(Error(x)):ok(o)));
 fs.rmSync(tmp,{recursive:true,force:true});console.log(id,(T.length/FPS).toFixed(1)+' s',log.trim(),JSON.stringify(t));save(id,t);return[id,t];
}
(async()=>{fs.mkdirSync(out,{recursive:true});const q=ids.slice(),done=[];
 /* one browser each: software drawing has a single thread per browser */
 await Promise.all([0,1,2].map(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});while(q.length){const x=await record(b,q.shift()).catch(e=>{console.log('FAIL',e.message.slice(0,200))});if(x)done.push(x)}await b.close()}));
 console.log(done.length+' of '+ids.length+' clips. Now run: node scripts/learn/build.js words');})();
