/* PJ Studio splash: Blender-style start card. Art is drawn in code (no images). */
(function(){
 'use strict';
 var KEY='pj-splash-off';
 try{if(localStorage.getItem(KEY)==='1'||sessionStorage.getItem('pj-splash-seen'))return;}catch(e){}
 if(/[?&](test|nosplash)=1/.test(location.search))return;
 var css=document.createElement('style');
 css.textContent='#pjSplash{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(8,9,14,.72);backdrop-filter:blur(6px);font-family:Inter,system-ui,sans-serif;opacity:0;transition:opacity .35s}'+
 '#pjSplash.on{opacity:1}#pjSplash.off{opacity:0;pointer-events:none}'+
 '.pjs-card{width:min(720px,94vw);background:#1b1c22;border-radius:14px;overflow:hidden;box-shadow:0 30px 90px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.07);transform:translateY(10px) scale(.985);transition:transform .45s cubic-bezier(.2,.8,.2,1)}'+
 '#pjSplash.on .pjs-card{transform:none}'+
 '.pjs-art{position:relative;aspect-ratio:16/8.2;background:#10131f}.pjs-art canvas{position:absolute;inset:0;width:100%;height:100%;display:block}'+
 '.pjs-art:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(16,19,31,0) 55%,#1b1c22)}'+
 '.pjs-logo{position:absolute;left:22px;bottom:14px;z-index:2;display:flex;align-items:baseline;gap:10px;color:#fff}'+
 '.pjs-logo b{font-size:34px;font-weight:800;letter-spacing:-.03em}.pjs-logo b i{font-style:normal;color:#ff7a3d}.pjs-logo span{font-size:13px;font-weight:600;color:#aeb4d0}'+
 '.pjs-credit{position:absolute;right:16px;top:12px;z-index:2;font-size:10px;color:rgba(255,255,255,.7);background:rgba(0,0,0,.28);padding:3px 8px;border-radius:20px}'+
 '.pjs-body{display:grid;grid-template-columns:1fr 1fr;gap:18px;padding:14px 22px 18px}'+
 '.pjs-col h4{margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#7f86a6}'+
 '.pjs-btn{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0 12px;margin-bottom:6px;border:0;border-radius:8px;background:#2a2c36;color:#e8eaf5;font:600 13px Inter,system-ui,sans-serif;text-align:left;cursor:pointer}'+
 '.pjs-btn:hover,.pjs-btn:focus-visible{background:#363949;outline:none}.pjs-btn.pri{background:#ff6a3d;color:#fff}.pjs-btn.pri:hover{background:#ff8056}'+
 '.pjs-btn small{margin-left:auto;font-weight:500;color:#8b92b0;font-size:11px}.pjs-btn.pri small{color:#ffe3d8}'+
 '#pjsRecent .pjs-btn{min-height:38px;font-weight:500;font-size:12.5px}#pjsRecent .none{font-size:12px;color:#8b92b0;padding:8px 2px}'+
 '.pjs-foot{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:12px;color:#8b92b0;min-height:32px}'+
 '.pjs-foot label{display:flex;align-items:center;gap:8px;cursor:pointer;min-height:32px}'+
 '@media(max-width:560px){.pjs-body{grid-template-columns:1fr}.pjs-logo b{font-size:26px}.pjs-art{aspect-ratio:16/9}}'+
 '@media(prefers-reduced-motion:reduce){#pjSplash,.pjs-card{transition:none}}';
 document.head.appendChild(css);
 var el=document.createElement('div');el.id='pjSplash';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Welcome to PJ Studio');
 el.innerHTML='<div class="pjs-card"><div class="pjs-art"><canvas></canvas><div class="pjs-logo"><b>PJ<i>.</i> Studio</b><span>3D sculpt, rig, light, render</span></div></div>'+
 '<div class="pjs-body"><div class="pjs-col"><h4>Start</h4>'+
 '<button class="pjs-btn pri" data-a="new">New scene<small>Enter</small></button>'+
 '<button class="pjs-btn" data-a="open">Open&hellip;<small>.pjstudio file</small></button>'+
 '<button class="pjs-btn" data-a="village">Meadow village<small>script preset</small></button>'+
 '<button class="pjs-btn" data-a="stylize">Stylized look on<small>low-poly engine</small></button></div>'+
 '<div class="pjs-col"><h4>Recent files</h4><div id="pjsRecent"></div><h4 style="margin-top:12px">Tips</h4><p style="margin:0;font-size:12px;line-height:1.5;color:#aeb4d0">F3 searches every command. Tap the character, a light or the camera to select it like any object.</p></div>'+
 '<div class="pjs-foot"><label><input type="checkbox" id="pjsOff"> Do not show again</label><span>Esc to close</span></div></div></div>';
 var cv=null,raf=0,mx=0,my=0,t0=0;
 function rnd(s){return function(){s=(s*16807)%2147483647;return(s-1)/2147483646;};}
 function draw(t){
  var c=cv,w=c.width,h=c.height,x=c.getContext('2d'),dpr=w/c.clientWidth;
  var g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#27325f');g.addColorStop(.45,'#d9688a');g.addColorStop(.75,'#ffb27a');g.addColorStop(1,'#ffd9a0');x.fillStyle=g;x.fillRect(0,0,w,h);
  var sx=w*.7+mx*8*dpr,sy=h*.5+my*4*dpr;var sg=x.createRadialGradient(sx,sy,0,sx,sy,h*.5);sg.addColorStop(0,'rgba(255,245,200,.95)');sg.addColorStop(.18,'rgba(255,214,150,.55)');sg.addColorStop(1,'rgba(255,170,120,0)');x.fillStyle=sg;x.fillRect(0,0,w,h);
  var r=rnd(7);for(var i=0;i<40;i++){var px=r()*w,py=r()*h*.35,a=.25+.5*Math.abs(Math.sin(t/900+i));x.fillStyle='rgba(255,255,255,'+(a*.6)+')';x.fillRect(px,py,1.5*dpr,1.5*dpr);}
  var layers=[{y:.62,a:.10,c:['#5a4c8f','#6a5a9c'],s:11,k:.4},{y:.72,a:.2,c:['#8f4b7e','#a35a86'],s:17,k:.7},{y:.82,a:.34,c:['#3f6b5a','#4b7d62'],s:23,k:1}];
  layers.forEach(function(L,li){
   var rr=rnd(L.s*13+3),pts=[],n=14,ox=-mx*L.a*30*dpr;
   for(var i=0;i<=n;i++)pts.push([i/n*w*1.2-w*.1+ox,h*L.y-(rr()*.14+.04*Math.sin(i*.9+li))*h*L.k]);
   for(var i=0;i<n;i++){var p=pts[i],q=pts[i+1];
    x.beginPath();x.moveTo(p[0],h);x.lineTo(p[0],p[1]);x.lineTo(q[0],q[1]);x.lineTo(q[0],h);x.closePath();x.fillStyle=L.c[i%2];x.fill();
    x.beginPath();x.moveTo(p[0],p[1]);x.lineTo(q[0],q[1]);x.lineTo((p[0]+q[0])/2,(p[1]+q[1])/2+h*.05);x.closePath();x.fillStyle='rgba(255,255,255,.07)';x.fill();}
  });
  // huts
  var hr=rnd(31),huts=[[.16,.86,1],[.34,.9,1.25],[.55,.84,.8],[.78,.92,1.5]];
  huts.forEach(function(H,i){var cx=H[0]*w-mx*(8+i*5)*dpr,by=H[1]*h,s=H[2]*h*.09;
   x.fillStyle='#e8d6b0';x.fillRect(cx-s,by-s*1.1,s*2,s*1.1);x.fillStyle='rgba(120,80,50,.28)';x.fillRect(cx,by-s*1.1,s,s*1.1);
   x.fillStyle='#d8582c';x.beginPath();x.moveTo(cx-s*1.25,by-s*1.1);x.lineTo(cx,by-s*2.5);x.lineTo(cx+s*1.25,by-s*1.1);x.closePath();x.fill();
   x.fillStyle='#b8431f';x.beginPath();x.moveTo(cx,by-s*2.5);x.lineTo(cx+s*1.25,by-s*1.1);x.lineTo(cx+s*.3,by-s*1.1);x.closePath();x.fill();
   x.fillStyle='#3a2a1e';x.fillRect(cx-s*.25,by-s*.65,s*.5,s*.65);
   if(i===1){var fl=.6+.4*Math.sin(t/160);x.fillStyle='rgba(255,200,110,'+fl*.9+')';x.fillRect(cx-s*.2,by-s*.6,s*.4,s*.6);}
  });
  // figure
  var fx=w*.46-mx*14*dpr,fy=h*.93,u=h*.012;x.fillStyle='#14100e';x.beginPath();x.arc(fx,fy-u*9.2,u*1.5,0,6.3);x.fill();x.fillStyle='#e8662a';x.fillRect(fx-u*1.1,fy-u*7.4,u*2.2,u*4.2);x.fillStyle='#14100e';x.fillRect(fx-u*.9,fy-u*3.2,u*.7,u*3.2);x.fillRect(fx+u*.2,fy-u*3.2,u*.7,u*3.2);
 }
 function loop(t){draw(t);raf=requestAnimationFrame(loop);}
 function size(){var r=cv.parentNode.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);cv.width=Math.round(r.width*d);cv.height=Math.round(r.height*d);}
 function close(){if(!el.parentNode)return;cancelAnimationFrame(raf);el.classList.remove('on');el.classList.add('off');document.removeEventListener('keydown',key,true);window.removeEventListener('resize',size);
  try{sessionStorage.setItem('pj-splash-seen','1');if(el.querySelector('#pjsOff').checked)localStorage.setItem(KEY,'1');}catch(e){}
  setTimeout(function(){el.remove();},400);}
 function key(e){if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();e.stopPropagation();close();}}
 function run(a){close();
  setTimeout(function(){try{
   if(a==='village'){var sel=document.getElementById('pj-script-preset'),go=document.getElementById('pj-script-loadrun');if(sel&&go){sel.value='arch-village';sel.dispatchEvent(new Event('change',{bubbles:true}));go.click();}}
   if(a==='stylize'&&window.PJStyle){PJStyle.engine(true);}
   if(a==='open'&&window.__pjEnt)__pjEnt.openProject();
  }catch(e){}},450);}
 el.addEventListener('click',function(e){var rb=e.target.closest('[data-rid]');if(rb){var id=rb.dataset.rid;close();setTimeout(function(){window.__pjEnt.openRecent(id);},450);return;}var b=e.target.closest('[data-a]');if(b){run(b.dataset.a);return;}if(e.target===el)close();});
 el.addEventListener('pointermove',function(e){var r=el.getBoundingClientRect();mx=(e.clientX/r.width-.5)*2;my=(e.clientY/r.height-.5)*2;});
 function ago(t){var m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago';}
 function fillRecent(){var box=el.querySelector('#pjsRecent'),B=window.__pjEnt,l=B&&B.recentList?B.recentList():[];
  if(!l.length){box.innerHTML='<div class="none">Nothing yet. Files you save or open appear here.</div>';return;}
  l.slice(0,4).forEach(function(r){var b=document.createElement('button');b.className='pjs-btn';b.dataset.rid=r.id;var n=document.createElement('span');n.textContent=r.name;var s=document.createElement('small');s.textContent=ago(r.t);b.append(n,s);box.appendChild(b);});}
 function show(){document.body.appendChild(el);cv=el.querySelector('canvas');size();window.addEventListener('resize',size);document.addEventListener('keydown',key,true);
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)draw(0);else raf=requestAnimationFrame(loop);
  fillRecent();
  requestAnimationFrame(function(){el.classList.add('on');var p=el.querySelector('.pri');if(p)p.focus();});}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show);else show();
})();
