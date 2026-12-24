// node scripts/pj-graph/test.js
const M=require('../../pj-studio/pj-graph.js');let n=0;const ok=(c,m)=>{n++;if(!c){console.error('FAIL',m);process.exitCode=1;}};const near=(a,b)=>Math.abs(a-b)<1e-9;
const v={f0:0,f1:100,v0:-2,v1:3};
ok(near(M.F(v,640,M.X(v,640,37)),37),'frame round trip');ok(near(M.V(v,200,M.Y(v,200,1.25)),1.25),'value round trip');ok(near(M.Y(v,200,3),M.RULER),'top value sits under the ruler');
const K=[{f:10,p:[0,5,0]},{f:50,p:[1,9,0]}],g=k=>k.p;
let f=M.fit(K,g,120,[1,1,1]);ok(f.f0<10&&f.f1>50&&f.v0<0&&f.v1>9,'fit holds all keys');f=M.fit(K,g,120,[1,0,1]);ok(f.v1<2,'fit skips hidden channels');
f=M.fit([],g,120);ok(f.f0===0&&f.f1===120,'empty fit');f=M.fit([K[0]],g,120,[1,0,0]);ok(f.v1>f.v0&&f.f1>100,'one key has room');
const z=M.zoom(v,40,1,.5,.5);ok(near(M.X(z,640,40),M.X(v,640,40)),'zoom keeps the point under the finger');ok(near(z.f1-z.f0,50),'zoom halves the span');
const lim=M.zoom({f0:0,f1:4,v0:0,v1:1},2,0,.1,1);ok(near(lim.f1-lim.f0,4),'zoom stops at the smallest span');
ok(M.step(100,5)===20,'round grid step');
ok(M.clampH(5000,400)===400&&M.clampH(10,400)===60,'height clamps');console.log(n+' checks');
