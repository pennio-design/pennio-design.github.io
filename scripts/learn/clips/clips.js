/* What happens in each clip. The key is <lesson>-<page>. r.step(n) marks where step n (from 0) of that page starts.
   `bare` starts from the plain scene; otherwise Ajoke and a ball are in it. `steps` is how many steps the page lists. */
/* a point on the red Move arrow, and one further along it */
const arrow=r=>r.js("const o=C.sel.position,a=H.scr(o.x,o.y,o.z),b=H.scr(o.x+1,o.y,o.z),l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=[(b[0]-a[0])/l,(b[1]-a[1])/l];return[[a[0]+u[0]*62,a[1]+u[1]*62],[a[0]+u[0]*(62+l*.9),a[1]+u[1]*(62+l*.9)]]");
module.exports={
'studio-3':{steps:4,bare:1,still:4.5,setup:"C.select(C.objs[0]);H.run('Delete');H.view(.6,5,.6,1.25)",async run(r){
  r.step(0);await r.tap('#addb');await r.tap('Sphere',{away:900,after:1});
  r.step(1);await r.tap('Move',{away:900,after:.4});await r.js('H.view(.6,5,.35,1.25)');const c=await arrow(r);await r.drag(c[0],c[1],{after:.8});
  r.step(2);await r.tap('Scale',{after:.3});await r.tap("document.querySelector('[aria-label=Amount]')",{after:.1});await r.type('1.5');await r.tap('Apply',{away:900,after:1.1});
  r.step(3);await r.tap('Edit',{after:.2});await r.tap('Undo',{after:.8,away:1000});await r.tap('Edit',{after:.2});await r.tap('Redo',{away:1000,after:1.2});}},
'studio-5':{steps:4,still:2.5,setup:"C.select(H.obj('Buba'));H.view(.8,3,.35,1.45);document.querySelector('#pjAOToggle[aria-pressed=true]')?.click()",async run(r){
  r.step(0);await r.aim('#displayMode',760);await r.pick('#displayMode','Wireframe');await r.pick('#displayMode','Solid');await r.pick('#displayMode','MatCap');await r.pick('#displayMode','Material');
  r.step(1);r.wide();await r.tap('#pjAOToggle',{away:760,at:[560,380],after:1.4});
  r.step(2);await r.tap('Split ↔',{away:1280,after:1});await r.tap('Quad',{away:1280,after:1.2});await r.tap('Single',{away:1280,after:.6});
  r.step(3);await r.tap('View',{after:.2});await r.tap('Panels',{after:.3});await r.tap('Nerd monitor',{away:1000,after:1.6,wait:900});}},
'studio-6':{steps:4,bare:1,still:4,setup:"C.select(C.objs[0]);H.run('Delete');H.view(.8,3.4,.35,1.4)",async run(r){
  r.p.on('filechooser',f=>f.setFiles(require('path').resolve(__dirname,'../../../pj-studio/characters/ajoke/ajoke.glb')));
  r.step(0);await r.tap('File',{after:.3});await r.tap('Import',{after:.5});await r.tap('3D model',{away:1100,wait:3500,after:.3});await r.js("H.view(.8,3.4,.35,1.4)");await r.see(1.4);
  r.step(1);await r.tap('File',{after:.3});await r.tap('Export',{after:1.8});}},
'modeling-3':{steps:4,bare:1,still:6,setup:"C.select(C.objs[0]);H.run('Delete');H.view(.8,4.2,.1,1.45)",async run(r){
  r.step(0);await r.tap('Board',{away:1100,after:.8});await r.tap("H.text('Close')",{after:.2});
  await r.tap("H.q('[data-vpref]')",{after:.8});
  r.step(1);await r.tap('Kemi',{wait:1800,away:1280,after:1.4});await r.tap("H.q('.ri-x')",{away:1100,after:.4});
  r.step(2);for(const l of ['Front','Right side','Back'])await r.tap("[...document.querySelectorAll('[data-look]')].find(b=>b.offsetHeight&&b.innerText.trim()==="+JSON.stringify(l)+")",{w:900,after:1});}},
'modeling-4':{steps:4,bare:1,still:6,setup:"C.select(C.objs[0]);H.run('Delete');H.view(.7,5,.5,1.2);C.orb.t.x=.1;C.updCam()",async run(r){
  r.step(0);await r.tap('#addb');await r.tap('Custom shape',{away:900,at:[840,330],after:.5});await r.js("const s=[...document.querySelectorAll('select')].find(s=>/Torus/.test(s.innerText)&&/Cylinder/.test(s.innerText)&&s.offsetHeight);s.id='cs'");await r.aim('#cs',1040);await r.pick('#cs','Cylinder',.7);
  r.step(1);await r.slide('Top radius',.04,{w:1040});await r.slide('Height',.35,{w:1040});
  r.step(2);await r.slide('Sides',.04,{w:1040,after:1.2});
  r.step(3);await r.tap('Done',{away:900,after:1});}},
'modeling-6':{steps:4,bare:1,still:5,setup:"C.select(C.objs[0]);H.view(.2,9,.15,1.2);C.orb.t.x=1.2;C.updCam()",async run(r){
  r.step(0);await r.tap('Move',{away:900,after:.5});
  r.step(1);await r.tap("H.near('X')",{after:.4});
  r.step(2);await r.tap("document.querySelector('[aria-label=Amount]')",{after:.1});await r.type('2*1.5',.6);
  r.step(3);await r.tap('Apply',{away:1100,after:1.6});}},
'modeling-7':{steps:4,n:14,crf:34,bare:'ball',still:4,setup:"H.ball();PJModes.tool('Sculpt');await H.wait(400);H.q('#brushToggle').click();H.ball();C.orb.r=1.0;C.updCam();await H.wait(300);H.q('#displayMode').value;[...document.querySelectorAll('#nav button')].find(b=>b.innerText.trim()==='Wire')?.click();await H.tap('Dyntopo OFF');for(let i=0;i<1;i++){[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Flood fill')?.click()}PJNerd.toggle()",async run(r){
  await r.see(.8);r.step(0);await r.tap('75%',{w:760,away:1280,after:1});await r.tap('50%',{w:760,away:1280,after:1.2});await r.tap('25%',{w:760,away:1280,after:1.4});
  r.step(2);const q=await r.js("const b=document.querySelector('#pjNerd').getBoundingClientRect();return[b.x+b.width/2,b.y+90]");await r.aim(q,560);await r.hold(1.6);}},
'modeling-8':{steps:4,bare:1,still:5,setup:"C.objs[0].visible=false;const T=(n,k,y,s,r,c,x)=>{const m=C.add(k,{name:n,p:[x||0,y,0],r:r||[0,0,0],s});m.material=m.material.clone();m.userData.baseColor=c;m.material.color.set(c);return m};const q=[Math.PI/2,0,0];T('Bottom rim','Torus',.12,[1,1,.55],q,'#8a4b2a');T('Top rim','Torus',1.28,[1,1,.55],q,'#8a4b2a');T('Drum top','Cone',.98,[.75,.5,.75],[Math.PI,0,0],'#c98a4b');T('Drum bottom','Cone',.42,[.75,.5,.75],null,'#c98a4b');const m=T('String','Cylinder',.7,[.035,.95,.035],null,'#f0d9a8',.5);H.view(.45,4.6,.7,1.15);C.select(m);C.updCam()",async run(r){
  r.step(0);await r.aim("H.at(H.obj('String'))",700);await r.hold(1);
  r.step(1);await r.js("H.run('Panels \u203a Modifiers')");await r.see(.5,600);await r.tap("[...document.querySelectorAll('#mods button')].find(b=>b.textContent==='+ Array')",{after:.7});
  r.step(2);await r.tap("[...document.querySelectorAll('#mods button')].find(b=>b.textContent==='Around a circle')",{after:.5});await r.pick('#mods select','Bottom rim',1);
  r.step(3);await r.tap("[...document.querySelectorAll('#mods .pjCount button')].find(b=>b.textContent==='24')",{wait:900,away:1100,after:1.4});await r.film("H.obj('String').position.x=.5-.06*Math.sin(a*Math.PI);H.obj('String').userData.modL=0;C.modsTick()",12,2);await r.hold(1);}},
'sculpt-3':{steps:4,bare:'ball',still:7,setup:"__pjCore.brush.r=.45;const D=document.querySelector('#displayMode');D.value=[...D.options].find(o=>o.text==='MatCap').value;D.dispatchEvent(new Event('change',{bubbles:true}));H.ball();C.orb.t.y=.22;C.orb.th=0;C.orb.ph=1.35;C.updCam()",async run(r){
  r.step(0);await r.mode('Sculpt');await r.js("H.ball();C.orb.th=0;C.orb.ph=1.35;C.orb.r=1;C.updCam()");await r.see(.3);
  r.step(1);await r.js("const b=H.text('Mirror');if(b&&b.getAttribute('aria-pressed')==='true')b.click()");await r.tap("H.text('Mirror')",{after:.6});
  r.step(2);await r.slide('Size',.08,{w:700,n:6});await r.slide('Strength',.7,{w:700,n:6});
  /* a bump that faces you cannot be seen, so the view turns after each stroke */
  const turn=(a,b)=>r.film("C.orb.th="+a+"+("+(b-a)+")*(a<.5?2*a*a:1-2*(1-a)*(1-a));C.updCam()",16,1);
  const at=await r.js("return H.at(H.obj('Ball'))");await r.drag([at[0]+55,at[1]-60],[at[0]+80,at[1]+30],{w:820,n:14,after:.1});await turn(0,.95);await r.hold(.6);await turn(.95,0);
  r.step(3);await r.tap("H.text('Subtract')",{after:.4});await r.drag([at[0]+20,at[1]-60],[at[0]+20,at[1]+20],{w:820,n:14,after:.1});await turn(0,.95);await r.hold(1);}},
'sculpt-5':{steps:4,n:14,crf:34,bare:'ball',still:4,setup:"__pjCore.brush.r=.1;const D=document.querySelector('#displayMode');H.ball();PJModes.tool('Sculpt');await H.wait(400);H.ball();C.orb.r=1;C.updCam();[...document.querySelectorAll('#nav button')].find(b=>b.innerText.trim()==='Wire')?.click()",async run(r){
  r.step(0);await r.tap("[...document.querySelectorAll('#shelf button')].find(b=>/Reduce/.test(b.innerText))",{after:.4});await r.js("C.brush.r=.09;C.brush.radius=.09");const at=await r.js("return H.at(H.obj('Ball'))");await r.drag([at[0]-60,at[1]-50],[at[0]+60,at[1]+30],{w:760,n:16,after:.8});
  r.step(1);await r.tap('#brushToggle',{after:.3});await r.js("const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Dyntopo OFF');b&&b.click()");await r.tap('50%',{w:760,away:1280,after:1.2});
  r.step(3);await r.tap("H.text('Undo')",{w:760,away:1280,after:1.2});}},
'sculpt-6':{steps:4,bare:'ball',still:5,setup:"__pjCore.brush.r=.1;const D=document.querySelector('#displayMode');D.value=[...D.options].find(o=>o.text==='MatCap').value;D.dispatchEvent(new Event('change',{bubbles:true}));H.ball();PJModes.tool('Sculpt');await H.wait(400);H.ball();C.orb.r=1;C.orb.th=0;C.updCam();H.text('Mirror')?.getAttribute('aria-pressed')==='true'&&H.text('Mirror').click()",async run(r){
  r.step(0);await r.tap("[...document.querySelectorAll('#shelf button')].find(b=>b.innerText.trim()==='Mask')",{after:.4});await r.js('C.brush.r=.07');const at=await r.js("return H.at(H.obj('Ball'))");
  for(const d of [-10,25,60])await r.drag([at[0]+d,at[1]-70],[at[0]+d,at[1]+70],{w:1040,n:8,slow:1,after:.1});await r.see(.6);
  r.step(1);await r.tap("[...document.querySelectorAll('#shelf button')].find(b=>b.innerText.trim()==='Clay')",{after:.3});await r.js('C.brush.r=.12;C.brush.s=.9');await r.drag([at[0]-90,at[1]],[at[0]+90,at[1]],{w:760,n:14,after:.1});await r.drag([at[0]-90,at[1]-15],[at[0]+90,at[1]-15],{w:760,n:10,after:1});
  r.step(2);await r.aim("[...document.querySelectorAll('#shelf button')].find(b=>b.innerText.trim()==='Twist')",600);await r.hold(.8);}},
'sculpt-7':{steps:4,bare:'ball',still:5,setup:"H.ball()",async run(r){
  r.step(0);await r.mode('Retopo');await r.tap('Make a first version',{wait:2500,away:1000,after:1});
  r.step(1);await r.tap("H.q('#pjRetopoBar [data-step=build]')",{w:760,after:.9});
  r.step(2);await r.tap("H.q('#pjRetopoBar [data-step=fix]')",{w:760,after:.9});
  r.step(3);await r.tap("H.q('#pjRetopoBar [data-step=check]')",{w:760,after:1.4});}},
'animation-3':{steps:4,still:6,setup:"H.wide();C.select(H.obj('Body'));H.view(.8,3.4,.35,1.45)",async run(r){
  r.step(0);await r.mode('Rig');
  r.step(1);await r.tap('Human skeleton',{wait:900,away:1000,at:[500,430],after:1.2});
  r.step(2);await r.tap('Skin weights',{wait:900,after:.4});await r.js("PJWeights.bind(H.obj('Body'));for(const o of C.objs.filter(o=>/^Ajoke_/.test(o.name)&&!o.userData.skin))__pjSkin.bind(o);await H.wait(600);PJWeights.joint('elbowL');H.view(.95,2.6,.2,1.45)");await r.see(.9);
  r.step(3);r.look(900,600,400);await r.film("const j=__pjSkin.J().elbowL;j.rotation.x=-1.5*Math.sin(a*Math.PI);C.objs.forEach(o=>o.userData.skin&&__pjSkin.sync(o));C.drawScene()",16,2);await r.hold(.6);}},
'animation-4':{steps:4,still:7,setup:"H.wide();C.select(H.obj('Body'));PJModes.tool('Rig');await H.wait(300);await H.tap('Human skeleton');for(let i=0;i<60&&!Object.keys(__pjSkin.J()||{}).length;i++)await H.wait(100);await H.wait(200);PJWeights.bind(H.obj('Body'));for(const o of C.objs.filter(o=>/^Ajoke_/.test(o.name)&&!o.userData.skin))__pjSkin.bind(o);await H.wait(600);H.esc();PJModes.tool('@object');C.select(null);H.view(.8,3.4,.3,1.45)",async run(r){
  r.step(0);await r.mode('Rig');await r.tap('Bones and pose',{wait:700,after:.2});await r.js("H.view(.85,3.1,.35,1.45);C.orb.t.x=.35;C.updCam()");await r.see(.3);
  r.step(1);await r.tap("H.text('L elbow')",{w:760,after:.3});await r.slide('x°',.24,{w:1240,n:12,after:1});
  r.step(3);await r.tap("H.text('Relaxed')",{w:1000,after:1.1});await r.tap("H.text('Reset')",{w:1000,after:.8});}},
'animation-5':{steps:4,still:6,setup:"H.face();C.select(H.obj('Body'));PJModes.tool('Rig');await H.wait(300);H.face()",async run(r){
  r.step(0);await r.tap('Face shapes',{wait:700,after:.3});await r.js('H.face()');await r.tap('Make them for me',{after:.4});
  r.step(1);const M=await r.js("const m=H.marks;return Object.values(m).map(p=>H.scr(...p))");for(const m of M)await r.tap(m,{w:560,after:0,wait:120});await r.see(.5,900);
  r.step(2);for(const l of ['Happy','Sad','Wink'])await r.tap(l,{w:900,after:.9});}},
'animation-6':{steps:4,bare:'ball',still:4,setup:"H.ball();PJModes.tool('@object');C.orb.t.y=.45;C.orb.r=1.7;C.updCam()",async run(r){
  r.step(0);await r.mode('Animate');await r.js("H.ball();C.orb.t.y=.45;C.orb.r=1.9;C.updCam();__pjGraph.setFrame(0)");
  r.step(1);await r.tap('#key',{w:800,after:.4});
  r.step(2);for(const [f,y] of [[12,.85],[24,.22]]){const q=await r.js("const i=document.querySelector('#fr'),b=i.getBoundingClientRect(),X=v=>b.x+8+(b.width-16)*(v-i.min)/(i.max-i.min);return[X(i.value),b.y+b.height/2,X(a)]",f);await r.drag([q[0],q[1]],[q[2],q[1]],{w:900,n:6,after:.1});await r.js("__pjGraph.setFrame(a[0]);H.obj('Ball').position.y=a[1];H.obj('Ball').updateMatrixWorld(true);C.select(H.obj('Ball'))",[f,y]);await r.see(.4,100);await r.tap('#key',{w:900,after:.3})}
  r.step(3);await r.aim('#play',900);r.look(1000,560,440);await r.film("__pjGraph.setFrame(Math.round(24*((a*2)%1)))",30,1);await r.hold(.4);}},
'animation-8':{steps:4,bare:'ball',still:4,setup:"H.keys();PJModes.tool('Animate');C.select(H.obj('Ball'));H.obj('Ball');C.orb.t.y=.45;C.orb.r=2;C.updCam()",async run(r){
  r.step(0);await r.tap('#dopeBtn',{w:700,away:1000,at:[640,560],after:1.4});await r.js("if(document.querySelector('#dope.on'))document.querySelector('#dopeBtn').click()");
  r.step(1);await r.tap("H.text('Curves')||H.near('Curves')",{wait:900,away:1280,after:1.4});
  r.step(2);await r.film("__pjGraph.setFrame(Math.round(48*a))",26,2);await r.hold(.4);}},
'film-4':{steps:4,still:5,setup:"C.select(null);H.view(1.1,2.6,.35,1.45)",async run(r){
  r.step(0);await r.mode('Light & Render');await r.tap("H.near('Camera')||H.text('Camera')",{wait:700,after:.3});await r.js('H.view(1.2,2.4,.35,1.45)');await r.tap('#pj-optics-toggle',{after:.4});
  r.step(1);const q=await r.js("const i=document.querySelector('#pj-lens'),b=i.getBoundingClientRect(),X=v=>b.x+8+(b.width-16)*(v-i.min)/(i.max-i.min);return[X(i.value),b.y+b.height/2,X(35),X(85)]");await r.drag([q[0],q[1]],[q[2],q[1]],{w:1000,n:7,after:.8});await r.drag([q[2],q[1]],[q[3],q[1]],{w:1000,n:12,after:1.2});}},
'film-5':{steps:4,still:4,setup:"C.select(null);H.view(1.15,1.9,.35,1.45);window.L=k=>{const s=C.scene;}",async run(r){
  r.step(0);await r.mode('Light & Render');await r.tap("H.near('Lights')||H.text('Lights')",{wait:700,after:.2});await r.js('H.view(1.15,2.4,.35,1.45);C.orb.t.x=.35;C.updCam()');await r.see(.3);for(const l of ['Stylized day','Studio','Rim drama'])await r.tap("H.text("+JSON.stringify(l)+")",{w:1000,after:.9});}},
'film-7':{steps:4,still:4,setup:"C.select(null);H.view(.85,2.7,.35,1.45);PJModes.tool('Lighting');await H.tap('Stylized day');H.esc()",async run(r){
  r.step(0);await r.tap("H.near('Render')||H.text('Render')",{wait:800,after:.4});await r.js('H.view(1,2.1,.35,1.45)');await r.see(.5);await r.tap('Render still',{wait:900,away:1280,after:.8});await r.p.waitForFunction(()=>!H.text('Finish now'),null,{timeout:60000});await r.see(.8,3500);
  /* the finished picture opens the Board by itself */
  r.step(3);const b=await r.js("const e=[...document.querySelectorAll('canvas,img,div,figure')].filter(e=>/^Render: /.test((e.innerText||'').trim())||/^Render: /.test(e.title||'')).pop()||document.querySelector('#refBoard,.rb')||document.body,q=e.getBoundingClientRect();return[q.x+q.width/2,q.y+q.height/2]");await r.aim(b[1]>500?b:[535,1195*.98/1.5],620);await r.hold(2);}}
};
