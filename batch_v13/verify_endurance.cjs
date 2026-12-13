// Straight, synthetic, flat road. A throughput check, not a mapped route.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const start=await require('./verify_sites.cjs').gridStart(url);
 const file=path.join(__dirname,'custom','endurance-'+start.renderer_freeze+'-'+Date.now()+'.json');
 const browser=await chromium.launch({executablePath,headless:true});
 const report={status:'running',file,origin:start.id,scope:'Synthetic straight road, normal keyboard acceleration, no traffic',samples:[],errors:[],crossings:[]};
 console.log(file);
 try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  p.on('pageerror',e=>{if(report.errors.length<5)report.errors.push(e.message);});
  await p.addInitScript(()=>{localStorage.earthVehicle='Sport';localStorage.earthSettings=JSON.stringify({density:'0'});});
  await p.goto(url+'/?site='+start.id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.click('#hide-menu');
  await p.evaluate(()=>{
   window.frameTimes=[];let last;
   function sample(t){if(last)frameTimes.push(t-last);last=t;requestAnimationFrame(sample);}
   requestAnimationFrame(sample);
  });
  const begin=await p.evaluate(()=>{
   const c=earthLab.car;window.initial=c.physics.planckBody;
   return {x:c.x/30,y:c.y/30,angle:c.angle};
  });
  assert(Math.abs(begin.angle)<.01,JSON.stringify(begin));
  await p.keyboard.down('w');
  for(let i=0;i<220;i++){
   await p.waitForTimeout(5000);
   const item=await p.evaluate(()=>{
    const s=earthLab.state,c=earthLab.car,v=s.streaming;
    return {x:v.active.x*384+c.x/30,y:v.active.y*384+c.y/30,same:c.physics.planckBody===initial,
     position:earthLab.position,handoffs:v.handoffs,stops:v.stops,errors:v.errors,
     loaded:v.loaded,pending:v.pending,recoveries:s.recoveries,speed:c.speed*.12,
     crossings:earthLab.stream.trace.filter(e=>e.type==='cross'&&e.time>(window.lastCross||0)),slowdowns:v.slowdowns,missed:s.missedSteps,
     fps:s.fps,time:performance.now(),cache:v.tileCacheBytes,heap:performance.memory?.usedJSHeapSize};
   });
   if(item.crossings.length){
    report.crossings.push(...item.crossings);
    await p.evaluate(t=>{window.lastCross=t;},item.crossings.at(-1).time);
   }
   delete item.crossings;
   report.samples.push(item);report.distance=item.x-begin.x;
   fs.writeFileSync(file,JSON.stringify(report));
   assert(item.same&&item.loaded<=6&&!item.recoveries&&!item.stops&&!item.slowdowns&&!report.errors.length,JSON.stringify(item));
   if(report.distance>=20000)break;
   if(i>3)assert(item.x-report.samples[i-3].x>5,'Drive stalled');
  }
  await p.keyboard.up('w');assert(report.distance>=20000);
  const a=report.samples.at(-5),b=report.samples.at(-1);
  report.actualKph=3600*(b.x-a.x)/(b.time-a.time);
  report.frames=await p.evaluate(()=>{
   const d=frameTimes.sort((a,b)=>a-b);
   return {count:d.length,p95:d[Math.floor(.95*d.length)],p99:d[Math.floor(.99*d.length)],worst:d.at(-1),over33:d.filter(t=>t>33).length};
  });
  assert.equal(report.crossings.length,b.handoffs);
  assert(Math.abs(report.actualKph-b.speed)<3);
  report.status='passed';
 }catch(e){report.failure=e.message;report.status='failed';throw e;}
 finally{await browser.close();fs.writeFileSync(file,JSON.stringify(report,null,2));console.log(report.status,report.distance,report.samples.at(-1));}
})().catch(err=>{console.error(err);process.exitCode=1;});
