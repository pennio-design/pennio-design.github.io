const A=require('../../pj-studio/pj-areas.js');let bad=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)bad++;};
const overlap=(a,b)=>a&&b&&a.x<b.x+b.w-.01&&b.x<a.x+a.w-.01&&a.y<b.y+b.h-.01&&b.y<a.y+a.h-.01;
const cells=R=>[R.main,...R.views].filter(Boolean);
for(const [W,H] of [[1054,620],[800,300],[326,450],[390,260],[1400,900]]){
 for(const L of ['single','right','bottom','quad']){const e=A.effective(L,W,H);const R=A.layoutRects(e,W,H,A.DEF[e]);const cs=cells(R);
  let inside=cs.every(c=>c.x>=-.5&&c.y>=-.5&&c.x+c.w<=W+.5&&c.y+c.h<=H+.5);let noov=true;for(let i=0;i<cs.length;i++)for(let j=i+1;j<cs.length;j++)if(overlap(cs[i],cs[j]))noov=false;
  const big=cs.every(c=>e==='single'||(c.w>=A.MINW-1&&c.h>=A.MINH-1));
  ok(inside&&noov&&big,`${W}x${H} asked ${L} shows ${e}: ${cs.length} cells, inside, no overlap, none under the minimum`);}}
ok(A.effective('quad',1054,620)==='quad','a roomy window keeps four views');
ok(A.effective('quad',800,300)==='quad'&&A.effective('quad',800,190)==='right','four views fit at 800x300; a shorter strip drops to side by side');
ok(A.effective('quad',326,450)==='quad'&&A.effective('quad',390,200)==='right'&&A.effective('quad',390,90)==='single','a phone portrait keeps four; shorter drops to two; a sliver keeps one');
ok(A.effective('right',250,500)==='bottom','too narrow for side by side: stack instead');
// dragging
let r=A.dragRatio('right','v',10,0,1000,600,.7);ok(r>=A.MINW/1000-1e-9&&r<.2,'dragging far left stops at the minimum width ('+r.toFixed(3)+')');
r=A.dragRatio('right','v',999,0,1000,600,.7);ok(1000*(1-r)-A.GAP>=A.MINW-1,'dragging far right keeps the side pane at the minimum');
r=A.dragRatio('quad','v',600,50,1000,600,[.5,.5]);ok(Math.abs(r[0]-.6)<1e-9&&r[1]===.5,'quad: the vertical divider moves only across');
r=A.dragRatio('quad','c',300,200,1000,600,[.5,.5]);ok(Math.abs(r[0]-.3)<1e-9&&Math.abs(r[1]-1/3)<1e-9,'quad: the centre handle moves both');
ok(A.clampRatio('bottom',.5,1000,90).toFixed(2)==='0.50','impossible space falls back to an even split without NaN');
console.log(bad?'FAILED':'all passed');process.exit(bad?1:0);
