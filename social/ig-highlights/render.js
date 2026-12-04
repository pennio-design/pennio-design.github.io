const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const dir=__dirname;
const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:1200,height:2000}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('requestfailed',r=>errs.push('fail '+r.url()));
await p.goto('file://'+dir+'/frames.html');await p.evaluate(()=>document.body.classList.add('export'));await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
fs.mkdirSync(dir+'/png',{recursive:true});
const ids=await p.$$eval('.f',e=>e.map(x=>x.dataset.id));
const ov=await p.$$eval('.f',e=>e.map(x=>{const r=x.getBoundingClientRect();const bad=[...x.querySelectorAll('.bd > *')].filter(c=>{const q=c.getBoundingClientRect();return q.bottom>r.bottom-300||q.top<r.top+330});return x.dataset.id+':'+bad.length}).filter(s=>!s.endsWith(':0')));
for(const id of ids){await (await p.$('[data-id="'+id+'"]')).screenshot({path:dir+'/png/'+id+'.png'})}
console.log(ids.length,'frames; errors',errs,'overflow',ov);await b.close()})();
