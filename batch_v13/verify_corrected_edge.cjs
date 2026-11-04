const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const url='http://127.0.0.1:47855',first='region-69552d4b7510103c',second='region-6d48ff82da32ffc1',setup=JSON.parse(fs.readFileSync('batch_v13/custom/corrected-edge-setup-v13.10.json'));
 const report={renderer:'streaming-v13.10',scope:setup.scope,errors:[]};
 const next=await(await fetch(url+'/api/job?id='+second)).json();assert(next.geometry_ready);
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/api/world/generate',r=>{const cell=r.request().postDataJSON();return r.fulfill({json:cell.x===0&&cell.y===-3?next:{status:'failed',error:'Outside bounded corrected-edge check',retryable:false}});});
  await p.goto(url+'/?site='+first);await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.locator('#hide-menu').click();await p.locator('#world').click({position:{x:1100,y:650}});
  await p.evaluate(({x,y,angle})=>{const c=earthLab.car;c.x=x*30;c.y=y*30;c.angle=angle;c.speed=c.vx=c.vy=0;c.surfaceId='terrain';c.physics.vx=c.physics.vy=c.physics.r=0;const body=c.physics.planckBody;body.setTransform(planck.Vec2(x,y),angle);body.setLinearVelocity(planck.Vec2(0,0));body.setAngularVelocity(0);earthLab.elevation.sample(c,30);c.safePose={x:c.x,y:c.y,angle:c.angle,surfaceId:c.surfaceId,z:c.z};window.originalBody=body;},setup);
  await p.waitForFunction(()=>[...earthLab.stream.entries.values()].some(e=>e.scene?.world_cell.y===-3));
  await p.keyboard.down('w');await p.waitForFunction(()=>earthLab.scene.world_cell.y===-3,null,{timeout:15000});await p.keyboard.up('w');await p.keyboard.press('p');
  report.handoff=await p.evaluate(()=>({bodySame:originalBody===earthLab.car.physics.planckBody,state:earthLab.state,bounds:earthLab.stream.bounds()}));
  assert(report.handoff.bodySame);assert.equal(report.handoff.state.rendererFreeze,report.renderer);assert.equal(report.handoff.state.recoveries,0);assert.equal(report.handoff.state.streaming.handoffs,1);assert(report.handoff.bounds.y1>192);assert.deepEqual(report.errors,[]);
  await p.screenshot({path:'batch_v13/custom/corrected-edge-v13.10.png'});report.status='passed';
 }catch(e){report.failure=e.message;throw e;}finally{fs.writeFileSync('batch_v13/custom/corrected-edge-verification-v13.10.json',JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1});
