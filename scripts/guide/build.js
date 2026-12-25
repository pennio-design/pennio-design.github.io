/* node scripts/guide/build.js [stage ids] : takes the guide pictures from the live app, marks the controls, writes docs/guide and the PDF.
   Needs a server at the repo root on :3000 and Playwright. SHOTS=0 rebuilds words and PDF only. */
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'../..'),dir=path.join(root,'pj-studio/docs/guide'),S=require('./stages.js');
const rf=path.join(__dirname,'rects.json'),R=fs.existsSync(rf)?JSON.parse(fs.readFileSync(rf)):{};
const base='http://localhost:3000/pj-studio/';
function helpers(){
 const C=__pjCore,vis=e=>{if(!e)return false;const r=e.getBoundingClientRect();return r.width>3&&r.height>3&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0};
 window.C=C;
 window.H={q:s=>[...document.querySelectorAll(s)].find(vis)||document.querySelector(s),
  text:t=>{const n=b=>b.innerText.trim().replace(/\s+/g,' '),A=[...document.querySelectorAll('button,summary')].filter(b=>b.offsetHeight),B=A.filter(vis);return B.find(b=>n(b)===t)||A.find(b=>n(b)===t)||B.find(b=>n(b).startsWith(t))},
  near:t=>{const e=[...document.querySelectorAll('button,label,span,b')].filter(vis).find(e=>e.innerText.trim()===t);return e&&(e.closest('button,label')||e.parentElement)},
  tap:async t=>{for(let i=0;i<100;i++){const b=H.text(t);if(b){b.click();return b}await H.wait(150)}throw Error('no button '+t)},
  obj:n=>C.objs.find(o=>o.name==='Ajoke_'+n||o.name===n||o.name.startsWith('Ajoke_'+n)),wait:m=>new Promise(r=>setTimeout(r,m)),
  esc:()=>{['keydown','keyup'].forEach(k=>document.body.dispatchEvent(new KeyboardEvent(k,{key:'Escape',bubbles:true})));window.PJMenus&&PJMenus.close();if(vis(document.querySelector('#pjModeList')))document.querySelector('#pjModeSel').click();if(document.querySelector('#dope.on'))document.querySelector('#dopeBtn').click();const d=[...document.querySelectorAll('button')].find(b=>vis(b)&&b.innerText.trim()==='Done');d&&d.click()},
  view:(y,r,th,ph)=>{C.orb.t.set(0,y,0);C.orb.r=r;C.orb.th=th;C.orb.ph=ph;C.updCam()},
  ball:()=>{C.select(H.obj('Ball'));C.orb.t.copy(H.obj('Ball').position);C.orb.r=1.1;C.orb.th=.4;C.orb.ph=1.2;C.updCam()},
  wide:()=>H.view(.8,3.6,.35,1.45),face:()=>H.view(1.33,1.15,.15,1.5),
  type:t=>{const i=document.activeElement;i.value=t;i.dispatchEvent(new Event('input',{bubbles:true}))},
  lock:n=>{const B=[...document.querySelectorAll('#outl button')],i=B.findIndex(b=>b.textContent.includes(n));return B.slice(i+1,i+3).find(b=>/lock/i.test(b.title+b.getAttribute('aria-label')+b.className))||B[i+1]},
  keys:()=>{const o=H.obj('Ball');C.select(o);[[0,.2],[12,.9],[24,.2],[36,.7],[48,.2]].forEach(([f,y])=>{__pjGraph.setFrame(f);o.position.y=y;document.querySelector('#key').click()});__pjGraph.setFrame(18)},
  marks:{corner:[.044,1.281,.099],mouth:[0,1.277,.112],chin:[0,1.238,.095],ear:[.1,1.31,-.02],lidTop:[.046,1.367,.083],lidLow:[.046,1.349,.083],eyeOut:[.064,1.357,.076],browIn:[.028,1.392,.09],browOut:[.083,1.383,.055]}};
}
const cast=async()=>{document.getElementById('pjSplash')?.remove();const T=C.THREE,first=C.objs[0];
  const g=await(await fetch('/pj-studio/characters/ajoke/ajoke.glb')).arrayBuffer();
  await new Promise((ok,no)=>new T.GLTFLoader().parse(g,'',G=>{G.scene.updateMatrixWorld(true);G.scene.traverse(c=>{if(c.isMesh)C.add('Import',{geo:c.geometry.clone().applyMatrix4(c.matrixWorld),name:c.name,p:[0,0,0],quiet:true,color:'#'+c.material.color.getHexString()})});ok()},no));
  first.name='Ball';first.scale.setScalar(.22);first.position.set(.75,.22,.1);first.material=first.material.clone();first.updateMatrixWorld(true);H.wide()};
async function open(b){
 const p=await(await b.newContext({viewport:{width:1280,height:800},serviceWorkers:'block'})).newPage();p.on('pageerror',e=>{if(!/createRadial/.test(e.message))console.log('page error',e.message)});
 await p.goto(base+'?test=1');await p.waitForTimeout(3000);await p.evaluate(helpers);
 await p.evaluate(cast);
 return p;
}
if(require.main===module)(async()=>{
 const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}),only=process.argv.slice(2);let bad=0;
 if(process.env.SHOTS!=='0')await Promise.all([0,1,2].map(async k=>{ /* three pages side by side */
  const L=S.filter(s=>!only.length||only.includes(s.id)).filter((s,i)=>i%3===k);
  for(const st of L){const p=await open(b);for(const s of st.steps){try{
    await p.evaluate(c=>new Function('return (async()=>{'+c+'})()')(),s.go);await p.waitForTimeout(700);
    if(s.after){await p.evaluate(c=>new Function(c)(),s.after);await p.waitForTimeout(250);}
    await p.evaluate(()=>[...document.body.querySelectorAll('.toast,#toast,[class*=pjq-],[id*=pjQuest]')].concat([...document.body.querySelectorAll('div,p')].filter(e=>/^(Quest done|Level \d)/.test(e.textContent)&&e.textContent.length<90)).forEach(t=>{if(t.id!=='pjQuestChip'&&!t.querySelector('canvas')&&t.id!=='pjQuest'&&!t.closest('header'))t.style.visibility='hidden'}));
    const r=await p.evaluate(c=>{const e=new Function('return '+c)();if(!e)return null;e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)},s.pin);
    if(!r||r[2]<4||r[0]<0||r[1]<0||r[0]+r[2]>1281||r[1]+r[3]>801){console.log('PIN',s.id,r+'');bad++}
    R[s.id]=r;await p.screenshot({path:path.join(dir,'shots',s.id+'.jpg'),type:'jpeg',quality:80});}catch(e){console.log('FAIL',s.id,e.message.slice(0,200));bad++}}
   await p.context().close();}}));
 fs.writeFileSync(rf,JSON.stringify(R));
 const D=S.map((s,i)=>({...s,n:i+1,steps:s.steps.map(({go,pin,after,...x})=>({...x,stage:s.id,rect:R[x.id]||null}))}));
 const f=path.join(dir,'index.html');let h=fs.readFileSync(f,'utf8');
 h=h.replace(/const D=\[.*\];\n/,()=>'const D='+JSON.stringify(D)+';\n');fs.writeFileSync(f,h);
 const keep=new Set(S.flatMap(s=>s.steps.map(x=>x.id+'.jpg')));for(const x of fs.readdirSync(path.join(dir,'shots')))if(!keep.has(x))console.log('unused picture',x);
 const p=await b.newPage({viewport:{width:1100,height:900}});await p.goto(base+'docs/guide/');await p.waitForTimeout(500);
 await p.evaluate(()=>Promise.all([...document.querySelectorAll('.print img')].map(i=>i.decode().catch(()=>{}))));
 await p.pdf({path:path.join(root,'pj-studio/docs/PJ-Studio-Workflow-Guide.pdf'),format:'A4',printBackground:true,margin:{top:'12mm',bottom:'12mm',left:'14mm',right:'14mm'}});
 await b.close();console.log(D.length+' stages, '+D.reduce((a,s)=>a+s.steps.length,0)+' steps, '+bad+' problems');process.exit(bad?1:0);
})();
module.exports={helpers,open,cast};
