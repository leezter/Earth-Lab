// Isolate each driver's drivetrain on level asphalt in the browser. Run the
// actual engine with external fixtures removed. This is separate from route tests.
const {chromium,executablePath}=require('../tools/browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const url='http://127.0.0.1:47855';
(async()=>{
 const start=await require('./verify_sites.cjs').gridStart(url);
 const file=path.join(__dirname,'custom','handling-'+start.renderer_freeze+'-'+Date.now()+'.json');
 const browser=await chromium.launch({executablePath,headless:true});
 const report={status:'failed',errors:[],id:start.id};
 try{
  const p=await browser.newPage();
  p.on('pageerror',err=>report.errors.push(err.message));
  await p.route('**/api/world/generate',r=>r.fulfill({json:{status:'failed',error:'Bounded handling test'}}));
  await p.goto(url+'/?site='+start.id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.evaluate(()=>document.getElementById('pause').click());
  report.results=await p.evaluate(()=>{
   const menu=document.getElementById('vehicle'),P=window.RacerPhysics;
   const values=[...menu.options].map(o=>o.value);
   function probe(kind,weatherId,full){
    menu.value=kind;earthLab.spawn([-96,-96]);
    const c=earthLab.car,body=c.physics.planckBody,world=body.getWorld(),dt=1/75;
    for(let b=world.getBodyList();b;){const n=b.getNext();if(b!==body)world.destroyBody(b);b=n;}
    function step(brake){
     P.planckBeginStep(dt,[c]);P.updateCar(c,{throttle:1-brake,brake,steer:0},{onRoad:true,surfaceType:'tarmac-pro',weatherId},dt);P.planckStep();
    }
    for(let i=0;i<150;i++)step(0);
    const kph2=c.speed*.12;
    if(!full)return {kph2};
    for(let i=0;i<1600&&c.speed*.12<95;i++)step(0);
    const speed=c.speed*.12,x=c.x,y=c.y;
    for(let i=0;i<750&&c.speed*.12>.5;i++)step(1);
    return {kph2,speed,metres:Math.hypot(c.x-x,c.y-y)/30,final:c.speed*.12};
   }
   const street=new Set(window.EARTH_FLEET.filter(c=>c.mass).map(c=>c.kind));
   return Object.fromEntries(values.map(kind=>[kind,{dry:probe(kind,'dry',street.has(kind)),...(street.has(kind)?{rain:probe(kind,'heavy-rain',true),snow:probe(kind,'snow',true)}:{})}]));
  });
  const results=Object.values(report.results);
  report.stationary=Object.keys(report.results).filter(k=>!(report.results[k].dry.kph2>1));
  assert.deepEqual(report.stationary,[]);assert.deepEqual(report.errors,[]);
  assert(results.length>=167);
  assert(report.results.Sport.dry.kph2>report.results.Hatch.dry.kph2&&report.results.Hatch.dry.kph2>report.results.Bus.dry.kph2);
  report.status='passed';
 }catch(e){report.failure=e.message;throw e;}
 finally{await browser.close();fs.writeFileSync(file,JSON.stringify(report,null,2));console.log(file,report.status,report.results?.Hatch,report.stationary);}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
