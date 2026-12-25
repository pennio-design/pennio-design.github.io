// node scripts/pj-weights/test.js
const W=require('../../pj-studio/pj-weights.js');let n=0;const ok=(c,m)=>{n++;if(!c){console.error('FAIL',m);process.exitCode=1;}};
const mk=(rows,nJ)=>{const s={nJ,idx:new Uint8Array(4*rows.length),w:new Uint8Array(4*rows.length)};rows.forEach((r,i)=>W.put(s,i,Float32Array.from(r)));return s;};
const sum=(s,i)=>s.w[4*i]+s.w[4*i+1]+s.w[4*i+2]+s.w[4*i+3],d=new Float32Array(6),near=(a,b,t=.006)=>Math.abs(a-b)<t;
let s=mk([[1,0,0],[.5,.5,0]],3);
W.add(s,0,1,.3,null,-1,d.subarray(0,3));ok(near(W.of(s,0,1),.3)&&near(W.of(s,0,0),.7),'add takes from the others');ok(sum(s,0)===255,'adds up');
s=mk([[1,0,0]],3);ok(W.add(s,0,0,-.4,null,2,d.subarray(0,3))&&near(W.of(s,0,2),.4),'take away on a single-bone point goes to the heir');
s=mk([[1,0,0]],3);ok(W.add(s,0,0,-.4,null,-1,d.subarray(0,3))===false&&W.of(s,0,0)===1,'no heir: left alone');
s=mk([[.5,.3,.2]],3);W.add(s,0,0,.4,[false,false,true],-1,d.subarray(0,3));ok(near(W.of(s,0,2),.2),'a locked bone keeps its share');ok(near(W.of(s,0,0),.8),'cannot take the locked share');ok(W.add(s,0,2,.2,[false,false,true],-1,d.subarray(0,3))===false,'cannot paint a locked bone');
// random soak: always 255, never negative
s=mk(Array.from({length:50},()=>[1,0,0,0,0,0]),6);for(let k=0;k<20000;k++)W.add(s,k%50,(k*7)%6,(Math.sin(k)*.5),[0,0,k%3===0,0,0,0],(k*5)%6,d);let bad=0;for(let i=0;i<50;i++)if(sum(s,i)!==255)bad++;ok(!bad,'20,000 strokes still add up');
// strip of 6 quads as triangles, with a duplicated seam point
const rest=[],ix=[];for(let i=0;i<=6;i++)rest.push(i,0,0,i,1,0);for(let i=0;i<6;i++){const a=2*i;ix.push(a,a+1,a+2,a+1,a+3,a+2);}rest.push(3,0,0);const N=rest.length/3;ix[ix.indexOf(6)]=N-1;
const lk=W.links(rest,N,ix);ok(lk.n===14&&lk.g[6]===lk.g[N-1],'seam points are one');
s=mk(Array.from({length:N},(_,i)=>rest[3*i]<3?[1,0]:[0,1]),2);const step0=Math.abs(W.of(s,4,1)-W.of(s,6,1));for(let k=0;k<4;k++)W.smooth(s,Array.from({length:N},(_,i)=>[i,.6]),lk,null);
ok(Math.abs(W.of(s,4,1)-W.of(s,6,1))<step0*.6,'smooth softens the jump');ok(W.of(s,6,1)===W.of(s,N-1,1),'seam does not crack');for(let i=0,b=0;i<N;i++){if(sum(s,i)!==255)b++;if(i===N-1)ok(!b,'smooth adds up');}
// mirror
const P=[-1,0,0, 1,0,0, -.5,1,0, .5,1,0, 0,2,0];s=mk([[0,1,0],[0,0,1],[.5,.5,0],[1,0,0],[1,0,0]],3);const r=W.mirror(s,P,5,0,-1,[0,2,1],.2);
ok(r.done===2&&r.far===0,'mirror finds partners');ok(near(W.of(s,1,2),1)&&near(W.of(s,3,2),.5),'left arm bone becomes right arm bone');ok(near(W.of(s,4,0),1),'middle untouched');
// strays
s=mk([[1,0],[.6,.4]],2);ok(W.strays(s,[0,0,0, 0,.1,0],2,[[[[0,0,0],[0,1,0]]],[[[5,0,0],[5,1,0]]]],1).length===1,'far bone found');
ok(W.plain('shoulderL')==='Left shoulder'&&W.plain('chest')==='Chest'&&W.plain('Bone1')==='Bone 1','plain names');console.log(n+' checks');
