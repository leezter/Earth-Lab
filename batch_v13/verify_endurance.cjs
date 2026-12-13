// Straight, synthetic, flat road. A throughput check, not a mapped route.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const sites=await (await fetch(url+'/api/sites')).json();
 const start=sites.find(s=>s.world_cell.frame.fixture==='grid'&&!s.world_cell.x&&!s.world_cell.y&&s.geometry_ready);
 assert(start);
 const file=path.join(__dirname,'custom','endurance-'+start.renderer_freeze+'-'+Date.now()+'.json');
 const browser=await chromium.launch({executablePath,headless:true});
 const report={status:'running',file,origin:start.id,scope:'Synthetic straight road, normal keyboard acceleration, no traffic',samples:[],errors:[]};
 console.log(file);
 try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  p.on('pageerror',e=>{if(report.errors.length<5)report.errors.push(e.message);});
  await p.addInitScript(()=>{localStorage.earthVehicle='Sport';localStorage.earthSettings=JSON.stringify({density:'0'});});
  await p.goto(url+'/?site='+start.id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.click('#hide-menu');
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
     fps:s.fps,time:performance.now(),cache:v.tileCacheBytes,heap:performance.memory?.usedJSHeapSize};
   });
   report.samples.push(item);report.distance=item.x-begin.x;
   fs.writeFileSync(file,JSON.stringify(report));
   assert(item.same&&item.loaded<=6&&!item.recoveries&&!item.stops&&!report.errors.length,JSON.stringify(item));
   if(report.distance>=20000)break;
   if(i>3)assert(item.x-report.samples[i-3].x>5,'Drive stalled');
  }
  await p.keyboard.up('w');assert(report.distance>=20000);report.status='passed';
 }catch(e){report.failure=e.message;report.status='failed';throw e;}
 finally{await browser.close();fs.writeFileSync(file,JSON.stringify(report,null,2));console.log(report.status,report.distance,report.samples.at(-1));}
})().catch(err=>{console.error(err);process.exitCode=1;});
