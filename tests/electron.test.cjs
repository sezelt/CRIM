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
 near(t.seGenerated,t.seEscaped+t.seAbsorbed);
 near(t.seGenerated,t.seSource+t.seCascade);
 assert.ok(t.seFastToSlow<=t.seFastTracks&&t.sePairCollisions<=t.seCascade);
 near(t.seEscaped,t.seFront+t.seBack+t.seFastFront+t.seFastBack);
 assert.equal(t.nA+t.nB+t.nT,r.n);
 for(const value of Object.values(t))assert.ok(Number.isFinite(value)&&value>=0);
}
test('energy and electron accounting in bulk, ultrathin, tilted and stopping films',()=>{
 for(const p of [{thick:0},{thick:1e-9},{thick:1e-7,tilt:70},{thick:1e-3},{E0:.1},{E0:28,n:20,thick:1e-6},{mat:{rho:19.32,I:790,comp:{Au:1}}}]) balance(simulate({...base,...p}));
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
test('cascade paths stay inside the film and escaped electrons end on their named surface',()=>{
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
 for(const bad of [{creationEV:50},{energyScaleEV:4},{lossLengthNm:3},{elasticNm:1},{barrierEV:4.5},{resolution:0},{resolution:NaN}])assert.throws(()=>secondaryConfig({...bad,enabled:true},base.mat));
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
 const r=implicit.result();assert.equal(r.params.tilt,35);assert.equal(r.params.Ecut,.01);
 const explicit=createSweep({...base,tilt:35,n:20,thicknesses:[1e-6]});while(!explicit.step(10)){}
 assert.deepEqual(r.rows,explicit.result().rows);
 const normal=createSweep({...base,tilt:0,n:20,thicknesses:[1e-6]});while(!normal.step(10)){}
 assert.equal(normal.result().params.tilt,0);assert.notDeepEqual(r.rows,normal.result().rows);
 assert.throws(()=>createSweep({...base,tilt:81,thicknesses:[1e-6]}));
});

const {ljFreeDCS,ljCoreDCS,ljIMFP,ljEscape,siliconELF,siliconDIIMFP,buildSecondaryModel,LJ_DATA}=context.module.exports;
test('Luo–Joy equation reference values use eV and nm, with physical thresholds',()=>{
 near(ljFreeDCS(1000,10),0.00006514085768293154,1e-15);
 near(ljCoreDCS(1000,150,75),5.462253172391696e-7,1e-15);
 near(ljIMFP(20,.25),.5654469676937284,1e-13);
 near(ljEscape(25,9),.4);assert.equal(ljEscape(9,9),0);assert.equal(ljEscape(8,9),0);
 assert.equal(ljFreeDCS(10,11),0);assert.equal(ljCoreDCS(1000,74,75),0);
 assert.equal(ljCoreDCS(1000,1001,75),0);
});
test('free/d source quadrature agrees with the analytic integral of Eq.4 without a fitted yield scale',()=>{
 const mat={rho:8.96,I:322,comp:{Cu:1}},se=secondaryConfig({enabled:true},mat),m=buildSecondaryModel(se,mat,5);
 const row=m.rows.at(-1),free=row.bins.filter(b=>b.kind==='free'),density=8.96*6.02214076e23/63.546/1e21;
 const coeff=density*11*Math.PI*1.439964548**2/row.energy;
 const lo=LJ_DATA.Cu.workFunctionEV+LJ_DATA.Cu.fermiEV,hi=row.energy/2;
 near(free.reduce((sum,b)=>sum+b.rate,0),coeff*(1/lo-1/hi),1e-12);
 const exactMoment=coeff*Math.log(hi/lo),sampleMoment=free.reduce((sum,b)=>sum+b.rate*b.meanLoss,0);
 near(sampleMoment,exactMoment,1e-12);
});
test('silicon loss function has the published optical plasmon peak, a bandgap and convergent q integration',()=>{
 const d=LJ_DATA.Si;
 assert.equal(siliconELF(d.gapEV/2,0,d),0);
 near(siliconELF(d.plasmonEV,0,d),d.oscillatorEV2/(d.dampingEV*d.plasmonEV),1e-12);
 assert.equal(siliconDIIMFP(100,.5,d,32),0);assert.equal(siliconDIIMFP(10,11,d,32),0);
 const coarse=siliconDIIMFP(100,16.8,d,32),fine=siliconDIIMFP(100,16.8,d,256);
 assert.ok(coarse>0&&Math.abs(coarse/fine-1)<.0001);
});
test('material provenance and electron occupancies are complete; unsupported targets cannot silently reuse silicon',()=>{
 for(const [element,z] of [['Cu',29],['Ag',47],['Au',79]])assert.equal(LJ_DATA[element].core.reduce((n,s)=>n+s[1],0)+11,z);
 assert.equal(LJ_DATA.Si.core.reduce((n,s)=>n+s[1],0)+4,14);
 const se=secondaryConfig({enabled:true},base.mat);assert.match(se.model,/Si/);assert.match(se.parameterSources,/Cushing/);
 assert.equal(se.materialParameters.gapEV,1.12);assert.equal(se.materialParameters.affinityEV,4.05);
 assert.throws(()=>secondaryConfig({enabled:true},{rho:7.874,comp:{Fe:1}}),/available/);
 assert.throws(()=>secondaryConfig({enabled:true},{rho:1,comp:{H:.1,O:.9}}),/available/);
 assert.throws(()=>simulate({...base,E0:200}),/restricted/);
});
test('all metal channels conserve energy and count true and fast secondary exits separately',()=>{
 for(const [el,rho,I] of [['Cu',8.96,322],['Ag',10.49,470],['Au',19.32,790]]){
  const r=simulate({...base,mat:{rho,I,comp:{[el]:1}},E0:20,n:100,thick:1e-6});balance(r);
  assert.ok(r.tally.seCoreSource>0&&r.tally.seValenceSource>0&&r.tally.seCascade>0);
  assert.equal(r.se.sourceCapEV,null);assert.match(r.se.model,/Luo/);
  assert.ok(r.tally.seFastTracks>0 && r.tally.sePairCollisions>0);
 }
});
test('sweep exports binary source limits, cascade version and full sourced parameters',()=>{
 const s=createSweep({...base,mat:{rho:19.32,I:790,comp:{Au:1}},E0:5,n:1,thicknesses:[1e-6]});while(!s.step(10)){}
 assert.equal(s.result().se.sourceCapEV,null);assert.equal(s.result().se.materialParameters.workFunctionEV,5.1);
 assert.equal(s.result().se.version,'CRIM-SE-4');assert.match(s.result().se.sourceLimit,/kinematics/);
});
test('worker reports unsupported-target errors instead of leaving controls waiting for results',()=>{
 const messages=[];const worker={self:{postMessage:m=>messages.push(m)},setTimeout:()=>{}};vm.runInNewContext(source,worker);
 worker.self.onmessage({data:{cmd:'sweep',p:{...base,mat:{rho:7.874,comp:{Fe:1}},thicknesses:[1e-6]}}});
 assert.equal(messages[0].type,'error');assert.match(messages[0].message,/available/);
});

test('primary elastic and stopping tables are unchanged from the audited engine',()=>{
 const old={module:{exports:{}}};
 vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../benchmarks/luo-joy-table1/engine.snapshot.js'),'utf8'),old);
 for(const [el,rho,I] of [['Si',2.329,173],['Cu',8.96,322],['Ag',10.49,470],['Au',19.32,790]])for(const E0 of [.1,1,10,28,300]){
  const mat={rho,I,comp:{[el]:1}},a=context.module.exports.buildModel(mat,E0,.01),b=old.module.exports.buildModel(mat,E0,.01);
  for(const key of ['R','S0col','S0rad','lam0'])assert.equal(a[key],b[key]);
  for(const key of ['lam','Sc','Sr','cum'])assert.deepEqual(Array.from(a[key]),Array.from(b[key]));
 }
});
test('resolved ionizations respect the original stopping budget, including incompatible raw source rates',()=>{
 const {restrictSource,buildModel}=context.module.exports;let limited=0;
 for(const [el,rho,I] of [['Si',2.329,173],['Cu',8.96,322],['Ag',10.49,470],['Au',19.32,790]]){
  const mat={rho,I,comp:{[el]:1}},m=buildSecondaryModel(secondaryConfig({enabled:true},mat),mat,28);
  for(const energy of [.02,.1,1,10,28]){
   const row=m.at(energy*1000),stopping=buildModel(mat,energy,.01).S0col/1e4,r=restrictSource(row,stopping);
   assert.ok(r.scale>=0&&r.scale<=1&&r.soft>=0);near(r.soft+row.hardStopping*r.scale,stopping,1e-12);
   if(r.scale<1){limited++;assert.ok(row.hardStopping>stopping);}
  }
 }
 assert.ok(limited>0);
});
test('low-energy metal collisions retain two outgoing electrons within the available excitation energy',()=>{
 const {splitMetalCascade}=context.module.exports;
 for(const energy of [5,20,50,100])for(const fraction of [0,.001,.25,.5,.999,1]){
  const r=splitMetalCascade(energy,fraction);assert.ok(r.parent>=0&&r.child>=0);near(r.parent+r.child,energy);
 }
 const r=splitMetalCascade(80,.25);assert.ok(r.parent>5&&r.child>5);
});
test('quantum surface escape requires sufficient normal energy and approaches unity at high energy',()=>{
 const {surfaceTransmission}=context.module.exports;
 assert.equal(surfaceTransmission(25,9,.59),0);assert.equal(surfaceTransmission(9,9,1),0);
 near(surfaceTransmission(25,9,1),80/81);
 assert.ok(surfaceTransmission(1e6,9,1)>.99999);
 let mean=0;for(let i=0;i<10000;i++)mean+=surfaceTransmission(25,9,(i+.5)/10000)/10000;
 assert.ok(mean>0&&mean<ljEscape(25,9));
});
test('source kinematics resolve fast children without a discontinuity at 5 keV',()=>{
 const mat={rho:19.32,I:790,comp:{Au:1}},config=secondaryConfig({enabled:true},mat);
 const a=buildSecondaryModel(config,mat,5),b=buildSecondaryModel(config,mat,5.000001);
 assert.equal(a.capEV,null);assert.equal(b.capEV,null);
 assert.ok(a.rows.at(-1).bins.some(bin=>bin.child>2000));
 assert.ok(Math.abs(a.rows.at(-1).hardRate/b.rows.at(-1).hardRate-1)<1e-5);
 for(const row of a.rows)for(const bin of row.bins)assert.ok(bin.child<=row.energy-bin.loss);
});
test('fast-secondary launch directions are unit vectors with the sourced energy-dependent polar angle',()=>{
 const {secondaryDirection}=context.module.exports;
 for(const dir of [[0,0,1],[0,0,-1],[.6,0,.8],[0,1,0]]){
  const d=secondaryDirection(...dir,10000,1000,()=>.37),dot=d.u*dir[0]+d.v*dir[1]+d.w*dir[2];
  near(d.u*d.u+d.v*d.v+d.w*d.w,1);assert.ok(dot>0&&dot<1);
  near(dot*dot,.1*(2+10/510.99895)/(2+.1*10/510.99895));
 }
});
test('continuous source sampling reproduces the free-electron spectrum and truncates partial bins',()=>{
 const mat={rho:8.96,I:322,comp:{Cu:1}},model=buildSecondaryModel(secondaryConfig({enabled:true},mat),mat,10);
 const row={bins:[{kind:'free',lower:10,upper:20,binding:0,loss:Math.sqrt(200),child:Math.sqrt(200),rate:1,cum:1,hardCum:1}],rate:1,hardRate:1};
 let mean=0;
 for(let i=0;i<2000;i++){
  let call=0;const u=(i+.5)/2000,random=()=>++call===1?.3:u;
  const bin=model.sample(row,random,true);assert.ok(bin.loss>=10&&bin.loss<=20);mean+=bin.loss/2000;
 }
 near(mean,200*Math.log(2)/10,1e-7);
 const truncated=model.sample(row,()=>.5,true,25);
 assert.ok(truncated.child<=25-truncated.loss);near(truncated.loss,1/(.1-.5*(.1-1/12.5)));
 assert.equal(model.sample(row,()=>.5,true,19),null);
});
test('seed state remains correct beyond JavaScript exact-integer overflow in long runs',()=>{
 const {seededRandom}=context.module.exports,seed=12853000,draws=6000000,rng=seededRandom(seed);
 let actual;for(let i=0;i<=draws;i++)actual=rng();
 // Exact integer jump to the state before draw 6,000,001, independent of
 // floating-point accumulation in the implementation under test.
 const jumped=Number((BigInt(seed)+BigInt(draws)*0x6D2B79F5n)&0xffffffffn);
 assert.equal(actual,seededRandom(jumped)());
});
test('Si dielectric source retains collective losses above the binary half-energy limit',()=>{
 const config=secondaryConfig({enabled:true,resolution:64},base.mat),m=buildSecondaryModel(config,base.mat,5),row=m.at(30);
 assert.equal(config.version,'CRIM-SE-3.2-Si');assert.match(config.sourceLimit,/dielectric/);
 const bins=row.bins.filter(b=>b.kind==='dielectric');
 assert.ok(bins.some(b=>b.lower<20&&b.upper>18&&b.rate>0));
 assert.ok(bins.some(b=>b.child>row.energy-b.loss));
 for(const b of bins)assert.ok(b.upper<=row.energy*(1+1e-12));
 // A collective excitation may leave the newly excited electron faster.
 const single={bins:[{kind:'dielectric',lower:17,upper:19,binding:1.12,loss:18,child:16.88,rate:1,cum:1,hardCum:1}],rate:1,hardRate:1};
 const b=m.sample(single,()=>.5,true,20);
 assert.ok(b&&b.child>20-b.loss);near(b.child+1.12+20-b.loss,20);
 assert.equal(m.sample(single,()=>.5,true,16),null);
});
test('historical Si loss fix preserved primary-only histories and all metal histories exactly',()=>{
 const old={module:{exports:{}}};vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../benchmarks/luo-joy-table1/engine-se3.snapshot.js'),'utf8'),old);
 const si31={module:{exports:{}}};vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../benchmarks/si-conlan/engine-si31-final.snapshot.js'),'utf8'),si31);
 for(const p of [{...base,se:{enabled:false}},{...base,E0:20,tilt:38,se:{enabled:false}},
  ...[['Cu',8.96,322],['Ag',10.49,470],['Au',19.32,790]].map(([el,rho,I])=>({...base,mat:{rho,I,comp:{[el]:1}},n:100,E0:20}))]){
  const a=si31.module.exports.simulate(p),b=old.module.exports.simulate(p);
  assert.deepEqual(JSON.parse(JSON.stringify(a.tally)),JSON.parse(JSON.stringify(b.tally)));
  assert.deepEqual(Array.from(a.map),Array.from(b.map));
 }
});
test('analytic Si momentum integral resolves narrow dispersive loss resonances',()=>{
 const d=LJ_DATA.Si,nq=131072;
 // Independent dense log-q integration of the published ELF, not the analytic
 // primitive. The old 32/64-point grid could miss a resonance by >10x.
 for(const [K,w] of [[20,5],[100,16.8],[100,50],[5000,30],[5000,200],[5000,1000],[28000,5000]]){
  const root=Math.sqrt(K),f=Math.sqrt(K-w),qlo=w/(root+f)/Math.sqrt(.0380998211615),qhi=(root+f)/Math.sqrt(.0380998211615);
  const lo=Math.log(qlo),dx=(Math.log(qhi)-lo)/nq;let sum=0;
  for(let i=0;i<nq;i++)sum+=siliconELF(w,Math.exp(lo+(i+.5)*dx),d);
  const reference=sum*dx/(Math.PI*.0529177210544*K),actual=siliconDIIMFP(K,w,d,32);
  assert.ok(Math.abs(actual/reference-1)<1e-7,`${K} eV / ${w} eV loss: ${actual} vs ${reference}`);
 }
});
