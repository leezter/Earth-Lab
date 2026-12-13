// Exercise the real page, restricting generation to the supplied prepared scenes.
// Usage: node batch_v13/verify_features.cjs BRADFORD_JOB ANOTHER_JOB [BAKED_BRIDGE_JOB]
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const [home,other,bridge]=process.argv.slice(2);
 assert(home&&other);
 const edition=(await(await fetch(url+'/api/health')).json()).renderer;
 const prefix=path.join(__dirname,'custom','features-'+edition+'-'+Date.now());
 console.log(prefix);
 const report={edition,home,other,bridge,errors:[],status:'failed'};
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1920,height:1080}});
  p.setDefaultTimeout(18000);
  p.on('pageerror',err=>report.errors.push(err.stack));
  await p.route('**/api/world/generate',r=>r.fulfill({json:{status:'failed',error:'Outside bounded run'}}));
  const ready=()=>p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  const load=async id=>{await p.goto(url+'/?site='+id,{waitUntil:'domcontentloaded'});await ready();};
  const click=id=>p.evaluate(id=>document.getElementById(id).click(),id);
  const snap=id=>p.screenshot({path:prefix+'-'+id+'.png'});
  await load(home);
  await p.waitForFunction(()=>earthLab.state.drivers>=10);
  report.fleet=await p.evaluate(()=>{
   const menu=document.getElementById('vehicle'),failed=[],types=new Set();
   const ids=[...menu.options].map(o=>o.value);
   for(const id of ids){
    menu.value=id;menu.dispatchEvent(new Event('change'));
    if(earthLab.car.kind!==id||!earthLab.car.physics.planckBody)failed.push(id);
    types.add(earthLab.car.baseKind);
   }
   return {count:ids.length,distinct:new Set(ids).size,types:[...types],failed};
  });
  assert.equal(report.fleet.count,report.fleet.distinct);
  assert.deepEqual(report.fleet.failed,[]);
  await p.selectOption('#vehicle','Ambulance');await click('save');
  await p.selectOption('#time-mode','live');await p.selectOption('#weather','live');
  await p.waitForFunction(()=>earthLab.env.source||earthLab.env.failed);
  report.live=await p.evaluate(()=>({zone:earthLab.env.zone,reading:earthLab.env.source?.current,failed:earthLab.env.failed}));
  await p.selectOption('#time-mode','custom');await p.selectOption('#time-scale','0');
  await p.selectOption('#weather','heavy-rain');
  await p.fill('#local-date','2026-01-03T23:10');
  await click('hide-menu');await p.keyboard.press('l');
  await p.waitForFunction(()=>earthLab.env.weatherId==='heavy-rain'&&earthLab.env.night>.97);
  assert(await p.evaluate(()=>earthLab.car.emergency));
  await snap('night');
  report.frames=await p.evaluate(async()=>{
   const before=earthLab.traffic.cars.map(c=>[c.id,c.x,c.y]);
   const d=[],tick=()=>new Promise(requestAnimationFrame);let start=await tick(),last=start;
   while(last-start<10000){const t=await tick();d.push(t-last);last=t;}
   const moved=earthLab.traffic.cars.filter(c=>before.some(([id,x,y])=>id===c.id&&Math.hypot(c.x-x,c.y-y)>1)).length;
   d.sort((a,b)=>a-b);
   return {resolution:[innerWidth,innerHeight],count:d.length,fps:1000*d.length/(last-start),p95:d[Math.floor(.95*d.length)],p99:d[Math.floor(.99*d.length)],worst:d.at(-1),drivers:earthLab.state.drivers,moved};
  });
  assert(report.frames.moved>0);
  await p.keyboard.press('m');
  await p.waitForFunction(()=>document.body.classList.contains('atlas')&&earthLab.state.paused);
  const paused=await p.evaluate(()=>earthLab.traffic.epoch);
  const waitImage=domain=>p.waitForFunction(domain=>[...document.querySelectorAll('#location-map img.leaflet-tile-loaded')].some(i=>i.src.includes(domain)&&i.naturalWidth),domain);
  await waitImage('openstreetmap.org');await p.waitForTimeout(650);await snap('map');
  await p.locator('.leaflet-control-layers-base').getByText('Satellite').click();
  await click('centre-car');await waitImage('maps.eox.at');await p.waitForTimeout(1300);
  await snap('satellite');
  await click('map-centre');await click('pin');await click('save-place');
  assert(await p.evaluate(()=>!!earthLab.waypoint&&document.getElementById('bookmarks').options.length===2));
  assert.equal(await p.evaluate(()=>earthLab.traffic.epoch),paused);
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>!earthLab.state.paused);
  report.atlas=true;
  const job=await (await fetch(url+'/api/job?id='+other)).json();
  await p.evaluate(()=>{window.oldCar={body:earthLab.car.physics.planckBody};});
  const route='**/api/data?id='+other;
  await p.route(route,r=>r.fulfill({status:503,json:{error:'Injected switch failure'}}));
  await p.evaluate(job=>earthLab.addSite(job),job);
  assert(await p.evaluate(()=>oldCar.body===earthLab.car.physics.planckBody&&!earthLab.state.loading));
  await p.unroute(route);await p.evaluate(job=>earthLab.addSite(job),job);
  assert(await p.evaluate(id=>oldCar.body!==earthLab.car.physics.planckBody&&location.search==='?site='+id,other));
  report.switchRecovery=true;
  await p.reload({waitUntil:'domcontentloaded'});await ready();await click('continue');
  await p.waitForFunction(id=>location.search==='?site='+id&&!earthLab.state.loading&&earthLab.car.kind==='Ambulance',home);
  assert(await p.evaluate(()=>!!earthLab.waypoint&&localStorage.earthBasemap==='Satellite'));
  report.restore=true;
  if(bridge){
   await load(bridge);
   await p.selectOption('#weather','clear');await p.fill('#local-date','2026-06-21T14:00');
   await p.selectOption('#vehicle','Hatch');
   await p.evaluate(()=>{const b=document.getElementById('baked-details');if(!b.checked)b.click();});
   await click('hide-menu');
   await p.waitForFunction(()=>earthLab.state.renderedTiles>0&&!earthLab.state.details.preview&&earthLab.state.details.ready===36,null,{timeout:45000});
   await p.waitForTimeout(800);
   report.detailed=await p.evaluate(()=>earthLab.state);
   assert(report.detailed.bridgeCount>0&&!report.detailed.details.error);
   await snap('bridge');
  }
  assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(e){report.failure=e.stack;throw e;}
 finally{await browser.close();fs.writeFileSync(prefix+'.json',JSON.stringify(report,null,2));console.log(report.status,report.frames,report.live?.zone,report.errors.slice(0,1));}
})().catch(err=>{console.error(err);process.exitCode=1;});
