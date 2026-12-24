const P=require('../../pj-studio/pj-pose.js');let bad=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)bad++;};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<e;const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
// mirror
const j={shoulderL:[.1,.2,.3],shoulderR:[.4,-.5,.6],head:[.1,.2,.3]};const m=P.mirrorPose(j);
ok(m.shoulderL.join()===[.4,.5,-.6].join()&&m.shoulderR.join()===[.1,-.2,-.3].join(),'left and right swap and reflect');
ok(m.head.join()===[.1,-.2,-.3].join(),'centre joint reflects in place');
ok(JSON.stringify(P.mirrorPose(P.mirrorPose(j)))===JSON.stringify(j),'mirroring twice returns the pose');
const c=P.copySide(j,'L');ok(c.shoulderR.join()===[.1,-.2,-.3].join()&&c.shoulderL.join()===j.shoulderL.join(),'copy left onto right');
// IK
const A=[0,1.36,0],B=[0,1.01,0],C=[0,.70,0],l1=.35,l2=.31;
let r=P.twoBone(A,B,C,[.2,.9,.15],[0,1,-1]);
ok(near(dist(A,r.B),l1)&&near(dist(r.B,r.C),l2),'bone lengths kept');ok(dist(r.C,[.2,.9,.15])<1e-5&&r.reached,'tip lands on a reachable target');
r=P.twoBone(A,B,C,[0,-5,0],[0,1,-1]);ok(near(dist(A,r.C),l1+l2,1e-4)&&!r.reached,'out of reach: straight chain toward the target');
r=P.twoBone(A,B,C,[.2,.9,.15],[0,1.01,-5]);ok(r.B[2]<0,'bend leans toward the pole (back)');
r=P.twoBone(A,B,C,[.2,.9,.15],[0,1.01,5]);ok(r.B[2]>0,'bend flips with the pole (front)');
r=P.twoBone(A,B,C,A,[0,1,-1]);ok(near(dist(A,r.B),l1)&&near(dist(r.B,r.C),l2)&&r.C.every(Number.isFinite),'target on the root stays finite');
r=P.twoBone(A,B,C,C,null);ok(dist(r.C,C)<1e-5&&dist(r.B,B)<2e-3,'target at the tip leaves a straight chain alone');
// library
let L=[];for(let i=0;i<45;i++)L=P.save(L,'p'+i,{head:[0,0,0]},0);ok(L.length===40&&L[0].n==='p44','keeps the newest 40');
L=P.save(L,'p44',{head:[1,0,0]},.1);ok(L.length===40&&L[0].j.head[0]===1,'same name replaces');
ok(P.remove(L,'p44').length===39,'remove');
ok(P.clean([{n:'x',j:{a:[1,2,NaN]}},{n:5},null,{n:'ok',j:{a:[1,2,3]}}]).length===1,'bad entries dropped');
console.log(bad?'FAILED':'all passed');process.exit(bad?1:0);
