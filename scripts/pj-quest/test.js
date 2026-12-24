const Q=require('../../pj-studio/pj-quest.js');let bad=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)bad++;};
// content sanity
const ids=Q.QUESTS.map(q=>q.id);ok(new Set(ids).size===ids.length,'quest ids are unique ('+ids.length+')');
ok(Q.QUESTS.every(q=>Q.TRACKS.some(t=>t.id===q.t)&&q.xp>0&&q.n&&q.h),'every quest has a track, XP, name and hint');
ok(Q.QUESTS.every(q=>q.l||q.m||q.e||q.s),'every quest can be detected');
const total=Q.QUESTS.reduce((a,q)=>a+q.xp,0);const top=Q.levelInfo(total);ok(top.level>=8&&top.level<=12,'finishing everything lands at level '+top.level+' ('+total+' XP)');
ok(Q.levelInfo(0).level===1&&Q.levelInfo(0).rank==='Newcomer','starts at level 1');
let prev=0,mono=true;for(let L=2;L<=30;L++){const x=Q.xpAt(L);if(x<=prev)mono=false;prev=x;}ok(mono,'level thresholds rise strictly');
ok(Q.levelInfo(Q.xpAt(4)-1).level===3&&Q.levelInfo(Q.xpAt(4)).level===4,'level boundary is exact');
// no em dashes or banned words in copy
const copy=JSON.stringify(Q.QUESTS.map(q=>[q.n,q.h]))+JSON.stringify(Q.BADGE)+JSON.stringify(Q.TRACKS.map(t=>t.n));
ok(!/\u2014/.test(copy),'no em dashes in copy');
// events
let s=Q.fresh();
let r=Q.observe(s,{label:'Add cube'});ok(r.length===1&&r[0].quest.id==='add'&&s.xp===20,'history label awards a quest once');
r=Q.observe(s,{label:'Add sphere'});ok(r.length===0&&s.xp===20,'same quest never pays twice');
r=Q.observe(s,{mode:'edit'});ok(r.length===1&&r[0].quest.id==='edit','entering a mode awards');
r=Q.observe(s,{state:{rig:true}});ok(r.some(x=>x.quest.id==='rig-on'),'state predicate awards');
r=Q.observe(s,{state:{rig:false,key1:false}});ok(r.length===0,'false state awards nothing');
// counted
s=Q.fresh();Q.count(s,'stroke');r=Q.observe(s,{e:'stroke'});ok(r.some(x=>x.quest.id==='sc-1')&&!r.some(x=>x.quest.id==='sc-10'),'first stroke only');
for(let i=0;i<9;i++)Q.count(s,'stroke');r=Q.observe(s,{e:'stroke'});ok(r.some(x=>x.quest.id==='sc-10'),'ten strokes');
s=Q.fresh();for(let i=0;i<5;i++){Q.count(s,'course-done');}r=Q.observe(s,{e:'course-done'});ok(r.some(x=>x.quest.id==='course-1')&&r.some(x=>x.quest.id==='course-5'),'five courses');
s=Q.fresh();r=Q.observe(s,{e:'cmd:exportGlb'});ok(r.some(x=>x.quest.id==='export'),'export command');
// level up and badges
s=Q.fresh();s.xp=Q.xpAt(2)-10;r=Q.award(s,'add');ok(r.levelUp&&r.levelUp.level===2,'level-up reported once');ok(r.badges.includes('first'),'first badge');
r=Q.award(s,'move');ok(r.levelUp===null,'no repeat level-up');
s=Q.fresh();Q.QUESTS.filter(q=>q.t==='sculpt').forEach(q=>Q.award(s,q.id));ok(s.badges['t-sculpt'],'track badge when a track is finished');
s=Q.fresh();Q.QUESTS.forEach(q=>Q.award(s,q.id));ok(s.badges.all&&Q.progress(s).done===Q.QUESTS.length,'every quest badge');
// streak
s=Q.fresh();Q.streakStep(s,'2026-12-01');Q.streakStep(s,'2026-12-02');Q.streakStep(s,'2026-12-03');ok(s.streak===3&&s.best===3,'three days in a row');
Q.streakStep(s,'2026-12-03');ok(s.streak===3&&s.practised===3,'same day counts once');
Q.streakStep(s,'2026-12-05');ok(s.streak===4&&s.free===0,'one missed day is forgiven');
Q.streakStep(s,'2026-12-07');ok(s.streak===1&&s.best===4,'a second miss restarts, best is kept');
s=Q.fresh();for(let d=1;d<=7;d++)Q.streakStep(s,'2026-12-0'+d);ok(s.streak===7&&s.free===1,'a week earns a rest day');
s=Q.fresh();Q.streakStep(s,'2026-12-01');Q.streakStep(s,'2027-01-20');ok(s.streak===1,'a long gap restarts quietly');
Q.streakStep(s,'2027-01-21');ok(s.streak===2,'and builds again');
// storage hygiene
s=Q.clean({xp:99999,done:{add:1,bogus:5,move:'x'},badges:{'<x>':1,first:2},days:['nope','2026-12-01'],streak:-3,count:{stroke:4,'a b':1},courses:{studio:1,'Bad!':1}});
ok(s.xp===20&&Object.keys(s.done).join()==='add','XP is re-derived from quests done; bogus ids dropped');
ok(!s.badges['<x>']&&s.badges.first===2&&s.days.length===1&&s.streak===0&&s.count.stroke===4&&!s.count['a b']&&s.courses.studio===1&&!s.courses['Bad!'],'bad storage fields dropped');
ok(JSON.stringify(Q.clean(null))===JSON.stringify(Q.fresh())&&Q.clean('x').xp===0,'garbage storage gives a fresh start');
console.log(bad?'FAILED':'all passed');process.exit(bad?1:0);
