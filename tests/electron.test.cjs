// Run with: node --test tests/electron.test.cjs (no packages required).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../electron.html'),'utf8');
const source=html.match(/id="engineSrc">([\s\S]*?)<\/script>/)[1];
const context={module:{exports:{}}};
vm.runInNewContext(source,context);
const {simulate,createSim,createSweep,secondarySummary,secondaryConfig}=context.module.exports;
const base={mat:{rho:2.329,I:173,comp:{Si:1}},E0:5,Ecut:.05,n:300,nTraj:3,tilt:0,thick:1e-5,seed:12852,se:{enabled:true}};
const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);
function balance(r){
 const t=r.tally;near(t.Edep+t.Erad+t.Eback+t.Etrans+t.Ese,r.n*r.E0);
 near(t.seGenerated,t.seFront+t.seBack+t.seAbsorbed);
 assert.equal(t.nA+t.nB+t.nT,r.n);assert.equal(t.seLimited,0);
 for(const value of Object.values(t))assert.ok(Number.isFinite(value)&&value>=0);
}
test('energy and weighted SE conservation in bulk, ultrathin, tilted and stopping films',()=>{
 for(const p of [{thick:0},{thick:1e-9},{thick:1e-7,tilt:70},{thick:1e-3},{E0:.1},{E0:1000,n:20,thick:1e-6},{mat:{rho:19.32,I:790,comp:{Au:1}}}]) balance(simulate({...base,...p}));
});
test('bulk and an unreachable back surface have zero back SE emission',()=>{
 for(const thick of [0,.1]){const r=simulate({...base,thick});assert.equal(r.tally.seBack,0);assert.ok(r.tally.seFront>0);}
});
test('ultrathin front and back yields agree within history-level sampling error',()=>{
 const r=simulate({...base,n:3000,thick:1e-9});const difference=secondarySummary(r,1,-1);
 assert.ok(Math.abs(difference.yield)<5*difference.sem);assert.ok(r.tally.seBack>0);
});
test('disabled SE retains primary accounting and does not generate packets',()=>{
 const r=simulate({...base,se:{enabled:false}});balance(r);
 assert.equal(r.tally.nB,45);assert.equal(r.tally.nT,239);assert.equal(r.tally.nA,16);near(r.tally.Edep,416.943050673866);assert.equal(r.tally.seGenerated,0);assert.equal(r.seTrajs.length,0);
});
test('seeded runs are deterministic and time slicing does not change the result',()=>{
 const p={...base,n:60};const a=simulate(p),s=createSim(p);while(!s.step(1)){}const b=s.result();
 assert.deepEqual(a.tally,b.tally);assert.deepEqual(a.map,b.map);assert.deepEqual(a.seTrajs,b.seTrajs);
 assert.notDeepEqual(a.tally,simulate({...p,seed:p.seed+1}).tally);
});
test('packet paths stay inside the film and escaped packets end on their named surface',()=>{
 const r=simulate({...base,nTraj:100});assert.ok(r.seTrajs.length>0);
 for(const tr of r.seTrajs){for(let i=1;i<tr.p.length;i+=3)assert.ok(tr.p[i]>=-1e-12&&tr.p[i]<=r.thick+1e-12);if(tr.f)near(tr.p[tr.p.length-2],tr.f===1?0:r.thick);}
});
test('mean and standard error include covariance between surfaces',()=>{
 // Histories (front,back) = (1,3), (3,1): total is identically 4.
 const r={n:2,tally:{seFront:4,seBack:4,seFF:10,seBB:10,seFB:6}};
 near(secondarySummary(r,1,0).yield,2);near(secondarySummary(r,1,0).sem,1);
 near(secondarySummary(r,1,1).yield,4);near(secondarySummary(r,1,1).sem,0);
 near(secondarySummary(r,.5,.5).yield,2);assert.equal(secondarySummary({...r,n:1},1,0).sem,null);
});
test('sweep runs the shared transport, forces SE, captures metadata and supports partial results',()=>{
 const p={...base,tilt:35,n:25,thicknesses:[1e-7,1e-6,1e-5],se:{enabled:false}};
 const s=createSweep(p);while(!s.step(2)){}const r=s.result();assert.equal(r.rows.length,3);assert.equal(r.partial,null);assert.equal(s.done(),75);assert.equal(r.se.enabled,true);
 r.rows.forEach((row,i)=>{assert.equal(row.thickness,p.thicknesses[i]);balance({...row,E0:p.E0});const direct=simulate({...p,thick:row.thickness,fov:row.thickness,nTraj:0,se:{enabled:true},seed:p.seed+i});assert.deepEqual(row.tally,direct.tally);});
 const slow=createSweep({...p,n:100000});slow.step(1);const partial=slow.result();assert.equal(partial.rows.length,0);assert.ok(partial.partial.n>0&&partial.partial.n<100000);balance({...partial.partial,E0:p.E0});
});
test('rejects nonphysical SE parameters and invalid sweep thicknesses',()=>{
 for(const bad of [{creationEV:49},{energyScaleEV:0},{energyScaleEV:51},{lossLengthNm:-1},{elasticNm:NaN},{barrierEV:50},{barrierEV:-1}])assert.throws(()=>secondaryConfig(bad));
 for(const thicknesses of [[],[0],[-1],[Infinity]])assert.throws(()=>createSweep({...base,thicknesses}));
});
test('worker protocol reports progress, completes sweeps and retains partial results on stop',()=>{
 const messages=[],callbacks=[];const worker={self:{postMessage:m=>messages.push(m)},setTimeout:fn=>callbacks.push(fn)};vm.runInNewContext(source,worker);
 worker.self.onmessage({data:{cmd:'sweep',p:{...base,n:10,thicknesses:[1e-7,1e-6]}}});while(callbacks.length)callbacks.shift()();
 assert.equal(messages.at(-1).type,'done');assert.equal(messages.at(-1).res.rows.length,2);assert.ok(messages.some(m=>m.type==='progress'&&m.total===20));
 messages.length=0;worker.self.onmessage({data:{cmd:'sweep',p:{...base,n:100000,thicknesses:[1e-5,2e-5]}}});worker.self.onmessage({data:{cmd:'stop'}});while(callbacks.length)callbacks.shift()();assert.equal(messages.at(-1).type,'done');assert.ok(messages.at(-1).res.partial.n>0);
});

test('sweep defaults to 35 degrees, honors an explicit beam direction and fixes the primary cutoff',()=>{
 const {tilt,...withoutTilt}=base;
 const implicit=createSweep({...withoutTilt,n:20,Ecut:1,thicknesses:[1e-6]});while(!implicit.step(10)){}
 const r=implicit.result();assert.equal(r.params.tilt,35);assert.equal(r.params.Ecut,.05);
 const explicit=createSweep({...base,tilt:35,n:20,thicknesses:[1e-6]});while(!explicit.step(10)){}
 assert.deepEqual(r.rows,explicit.result().rows);
 const normal=createSweep({...base,tilt:0,n:20,thicknesses:[1e-6]});while(!normal.step(10)){}
 assert.equal(normal.result().params.tilt,0);assert.notDeepEqual(r.rows,normal.result().rows);
 assert.throws(()=>createSweep({...base,tilt:81,thicknesses:[1e-6]}));
});
