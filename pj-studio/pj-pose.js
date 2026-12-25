/* PJ Pose: the maths behind mirrored poses, two-bone IK and the saved-pose list.
   Pure numbers: no THREE, no DOM, so it runs in Node tests and costs a phone nothing.
   Rotations are Euler XYZ in radians, as the rig stores them. */
(function(root,f){if(typeof module==='object'&&module.exports)module.exports=f();else root.PJPose=f();})(typeof self!=='undefined'?self:this,function(){
'use strict';
const mirrorName=n=>/[LR]$/.test(n)?n.slice(0,-1)+(n.slice(-1)==='L'?'R':'L'):null;
/* The rig's joints share one orientation on both sides (only their positions are mirrored),
   so reflecting a pose across the body's centre plane keeps x and flips y and z. */
const mirrorRot=r=>[r[0],-r[1],-r[2]];
/* Whole-pose flip: left and right swap places, centre joints reflect in place. */
function mirrorPose(j){const o={};for(const n in j){const m=mirrorName(n),t=m&&(m in j)?m:n;o[t]=mirrorRot(j[n]);}return o;}
/* Copy one side onto the other, mirrored. side is 'L' or 'R': the side that is kept. */
function copySide(j,side){const o={};for(const n in j)o[n]=j[n].slice();for(const n in j){if(n.slice(-1)!==side||!/[LR]$/.test(n))continue;const m=mirrorName(n);if(m&&(m in j))o[m]=mirrorRot(j[n]);}return o;}

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len=a=>Math.sqrt(dot(a,a));
const norm=a=>{const l=len(a);return l>1e-9?mul(a,1/l):[0,0,0];};
/* Two-bone IK. A root, B middle, C tip (world positions), T target, pole = a point the middle joint
   should lean toward. Returns the new middle and tip positions; bone lengths are kept exactly, and
   a target out of reach gives a straight chain pointing at it. */
function twoBone(A,B,C,T,pole){
 const l1=len(sub(B,A)),l2=len(sub(C,B));if(l1<1e-9||l2<1e-9)return{B:B.slice(),C:C.slice(),reached:false};
 let at=sub(T,A),dist=len(at);const u=dist>1e-9?mul(at,1/dist):norm(sub(C,A));
 const lo=Math.abs(l1-l2)+1e-6,hi=l1+l2-1e-6,d=Math.min(hi,Math.max(lo,dist));
 const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a));
 let p=sub(pole||B,A);p=sub(p,mul(u,dot(p,u)));
 if(len(p)<1e-6){p=sub(B,A);p=sub(p,mul(u,dot(p,u)));}
 if(len(p)<1e-6){p=Math.abs(u[1])<.9?[0,1,0]:[1,0,0];p=sub(p,mul(u,dot(p,u)));}
 p=norm(p);
 return{B:add(add(A,mul(u,a)),mul(p,h)),C:add(A,mul(u,d)),reached:dist<=hi+1e-9&&dist>=lo-1e-9};}

/* Saved poses: [{n:name,j:{joint:[x,y,z]},h:hipsHeight}], newest first, 40 at most. */
const MAX=40;
function clean(list){if(!Array.isArray(list))return[];const out=[];for(const e of list){if(!e||typeof e.n!=='string'||!e.j||typeof e.j!=='object')continue;const j={};let ok=true;for(const k in e.j){const r=e.j[k];if(!Array.isArray(r)||r.length!==3||r.some(v=>!Number.isFinite(v))){ok=false;break;}j[String(k).slice(0,32)]=r.map(v=>Math.round(v*1e5)/1e5);}if(!ok)continue;out.push({n:e.n.slice(0,40),j,h:Number.isFinite(e.h)?Math.round(e.h*1e4)/1e4:0});if(out.length>=MAX)break;}return out;}
function save(list,name,j,h){const n=(name||'Pose').trim().slice(0,40)||'Pose';const rest=clean(list).filter(e=>e.n!==n);return clean([{n,j,h}].concat(rest));}
function remove(list,name){return clean(list).filter(e=>e.n!==name);}
return{mirrorName,mirrorRot,mirrorPose,copySide,twoBone,clean,save,remove,MAX};});
