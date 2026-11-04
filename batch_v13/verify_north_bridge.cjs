const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const url='http://127.0.0.1:47855',id='region-42456827fbabf68e';
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});let timer;
 const report={renderer:'streaming-v13.10',scope:'Actual North Bridge region; fresh preparation/mesh/Blender/images, cached downloaded map inputs; bounded driving check with surrounding requests disabled',errors:[]};
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/api/world/generate',r=>r.fulfill({json:{status:'failed',error:'Surroundings disabled for bounded bridge acceptance',retryable:false}}));
  await p.goto(url+'/?site='+id);await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.locator('#start-route').selectOption('bridge-22817576-0');await p.waitForFunction(()=>earthLab.car.surfaceId==='bridge-22817576-0');
  report.before=await p.evaluate(()=>{window.bridgeBody=earthLab.car.physics.planckBody;return {state:earthLab.state,x:earthLab.car.x/30,y:earthLab.car.y/30};});
  await p.locator('#hide-menu').click();await p.locator('#world').click({position:{x:1100,y:650}});await p.keyboard.down('s');await p.waitForTimeout(2500);await p.keyboard.up('s');await p.keyboard.press('p');
  report.after=await p.evaluate(()=>({bodySame:bridgeBody===earthLab.car.physics.planckBody,state:earthLab.state,x:earthLab.car.x/30,y:earthLab.car.y/30}));
  assert(report.after.bodySame);assert.equal(report.after.state.recoveries,0);assert.equal(report.after.state.activeSurface,'bridge-22817576-0');assert(Math.hypot(report.after.x-report.before.x,report.after.y-report.before.y)>2);
  await p.waitForFunction(()=>earthLab.state.bridgePatches>0,null,{timeout:120000});await p.screenshot({path:'batch_v13/custom/north-bridge-v13.10.png'});await p.close();
  // Explicit complete-output verification demand; this is not a natural-camera latency benchmark.
  const demand=async()=>{const r=await fetch(url+'/api/tiles/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,tiles:Array.from({length:36},(_,i)=>[i%6,Math.floor(i/6)]),client:'north-bridge-full-output-check',rank:1})});assert(r.ok,await r.text());};
  await demand();timer=setInterval(()=>demand().catch(e=>report.errors.push(e.message)),5000);
  const deadline=Date.now()+900000;while(Date.now()<deadline){report.job=await(await fetch(url+'/api/job?id='+id)).json();if(report.job.ready_tiles===36||report.job.detail_error)break;await new Promise(r=>setTimeout(r,3000));}
  assert.equal(report.job.ready_tiles,36);assert.equal(report.job.detail_error,null);assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(e){report.failure=e.message;throw e;}finally{clearInterval(timer);fs.writeFileSync('batch_v13/custom/north-bridge-verification-v13.10.json',JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1});
