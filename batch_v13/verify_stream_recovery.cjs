const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const report={scope:'Controlled temporary source failure, automatic retry into actual accepted v13.6 Berlin neighbour using current v13.10 viewer; explicit initial ground placement',attempts:0,errors:[]};
 try{
  const url='http://127.0.0.1:47855',next=await(await fetch(url+'/api/job?id=region-a3b95bce4ae9a0e1')).json();assert(next.geometry_ready);
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/api/world/generate',r=>{const cell=r.request().postDataJSON();if(cell.x===1&&cell.y===0){report.attempts++;report.lastRetry=cell.retry;return r.fulfill({json:report.attempts===1?{status:'failed',error:'Controlled temporary map-source outage',retryable:true}:next});}return r.fulfill({json:{status:'failed',error:'Outside controlled recovery route',retryable:false}});});
  await p.goto(url+'/?site=region-e70fbdb8ff5a51bc');await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.locator('#hide-menu').click();await p.locator('#world').click({position:{x:1100,y:650}});
  await p.evaluate(()=>{const c=earthLab.car;c.x=183*30;c.y=0;c.angle=0;c.speed=c.vx=c.vy=0;c.surfaceId='terrain';c.physics.vx=c.physics.vy=c.physics.r=0;const body=c.physics.planckBody;body.setTransform(planck.Vec2(183,0),0);body.setLinearVelocity(planck.Vec2(0,0));body.setAngularVelocity(0);earthLab.elevation.sample(c,30);c.safePose={x:c.x,y:c.y,angle:c.angle,surfaceId:c.surfaceId,z:c.z};window.originalBody=body;});
  await p.keyboard.down('w');await p.waitForFunction(()=>document.querySelector('#stream-status').textContent.includes('Boundary blocked: Controlled temporary'),null,{timeout:5000});
  report.blockedMessage=await p.locator('#stream-status').innerText();
  await p.waitForFunction(()=>earthLab.scene.world_cell.x===1,null,{timeout:20000});await p.keyboard.up('w');await p.keyboard.press('p');
  report.recovered=await p.evaluate(()=>({bodySame:originalBody===earthLab.car.physics.planckBody,state:earthLab.state}));
  assert.equal(report.attempts,2);assert.equal(report.lastRetry,true);assert(report.recovered.bodySame);assert.equal(report.recovered.state.streaming.handoffs,1);assert.equal(report.recovered.state.recoveries,0);assert.deepEqual(report.errors,[]);
  await p.screenshot({path:'batch_v13/custom/stream-recovery-v13.10.png'});report.status='passed';
 }catch(e){report.failure=e.message;throw e;}finally{fs.writeFileSync('batch_v13/custom/stream-recovery-v13.10.json',JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1});
