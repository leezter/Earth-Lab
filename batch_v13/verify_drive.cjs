// Real HTTP with a bounded set of previously completed jobs. Keep every run.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const edition=(await(await fetch(url+'/api/health')).json()).renderer;
 const prefix=path.join(__dirname,'custom','drive-'+edition+'-'+Date.now());
 const report={edition,errors:[],drives:[],status:'failed'};
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  p.on('pageerror',err=>report.errors.push(err.message));
  const jobs=await require('./verify_sites.cjs').sitesFor(url,j=>j.geometry_ready&&!j.world_cell.frame.fixture&&j.world_cell.frame.origin.join()==='53.768121,-1.849015'&&!j.world_cell.y);
  const at=x=>jobs.find(j=>j.world_cell.x===x);
  assert(at(0)&&at(-1)&&at(-2),'Need three accepted Bradford regions');
  let offline=true;
  await p.route('**/api/world/generate',r=>{
   const c=r.request().postDataJSON();
   if(c.y!==0||!at(c.x))return r.fulfill({json:{status:'failed',error:'Outside bounded run'}});
   if(offline&&c.x===-1){offline=false;return r.fulfill({json:{status:'failed',retryable:true,error:'Controlled interruption'}});}
   return r.continue();
  });
  const ready=()=>p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.goto(url+'/?site='+at(0).id);await ready();
  await p.locator('#hide-menu').click();
  await p.locator('#world').click({position:{x:720,y:450}});
  for(const [x,y,angle,target]of [[-184.33739,-142.29878,2.85013586,-1],[-184,30,Math.PI,-2]]){
   await p.evaluate(({x,y,angle})=>{
    const c=earthLab.car;window.bodyBefore=c.physics.planckBody;
    Object.assign(c,{x:x*30,y:y*30,angle,speed:0,vx:0,vy:0,surfaceId:'terrain'});
    Object.assign(c.physics,{vx:0,vy:0,r:0});bodyBefore.setTransform(planck.Vec2(x,y),angle);
    bodyBefore.setLinearVelocity(planck.Vec2(0,0));bodyBefore.setAngularVelocity(0);
    earthLab.elevation.sample(c,30);c.safePose={x:c.x,y:c.y,angle,surfaceId:c.surfaceId,z:c.z};
   },{x,y,angle});
   await p.waitForFunction(x=>earthLab.stream.entries.get(x+',0')?.scene,target,{timeout:35000});
   await p.keyboard.down('w');
   await p.waitForFunction(x=>earthLab.scene.world_cell.x===x,target,{timeout:12000});
   await p.keyboard.up('w');await p.keyboard.press('p');
   const data=await p.evaluate(()=>({body:bodyBefore===earthLab.car.physics.planckBody,state:earthLab.state}));
   assert(data.body&&data.state.paused);assert.equal(data.state.recoveries,0);
   report.drives.push(data);await p.screenshot({path:prefix+target+'.png'});
   await p.keyboard.press('p');
  }
  assert(!offline);assert.equal(report.drives.at(-1).state.streaming.handoffs,2);
  await p.keyboard.press('r');assert(await p.evaluate(()=>bodyBefore!==earthLab.car.physics.planckBody));
  await p.reload();await ready();assert.equal(await p.evaluate(()=>earthLab.scene.world_cell.x),-2);
  assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(e){report.failure=e.message;throw e;}
 finally{await browser.close();fs.writeFileSync(prefix+'.json',JSON.stringify(report,null,2));console.log(prefix,report.status,report.errors);}
})().catch(err=>{console.error(err);process.exitCode=1;});
