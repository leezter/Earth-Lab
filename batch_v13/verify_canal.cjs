// Check mapped handoffs in Berlin and on Town Hall Street from controlled starts.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const town=process.argv.includes('--town-hall');
 const route=town?
  {origin:'53.709476,-1.907327',start:[-1,0],end:[-1,1],point:[60.3,178],road:'osm-22870066-1',name:'town-hall'}:
  {origin:'52.495146,13.444906',start:[1,0],end:[0,0],point:[-178,140.4],road:'osm-732560413-0',name:'canal'};
 const sites=await require('./verify_sites.cjs').sitesFor(url,j=>j.geometry_ready&&j.world_cell.frame.origin.join()===route.origin);
 const find=([x,y])=>sites.find(s=>s.world_cell.x===x&&s.world_cell.y===y);
 const start=find(route.start),endSite=find(route.end);
 assert(start&&endSite,'Prepare both areas for '+route.name);
 const seam=await (await fetch(url+'/api/world/seam?a='+start.id+'&b='+endSite.id)).json();
 const report={status:'failed',from:start.id,to:endSite.id,seam,errors:[]};
 const file=path.join(__dirname,'custom',route.name+'-'+start.renderer_freeze+'-'+Date.now());
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  assert.equal(seam.status,'passed');
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.addInitScript(()=>localStorage.earthSettings=JSON.stringify({density:'0'}));
  await p.route('**/api/world/generate',r=>{
   const c=r.request().postDataJSON();
   return [route.start,route.end].some(([x,y])=>c.x===x&&c.y===y)?r.continue():r.fulfill({json:{status:'failed',error:'Outside bounded test'}});
  });
  const ready=()=>p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.goto(url+'/?site='+start.id);await ready();
  await p.click('#hide-menu');
  report.start=await p.evaluate(({point,road})=>{
   earthLab.spawn(point,road);
   const c=earthLab.car;
   window.startBody=c.physics.planckBody;
   return {x:c.x/30,y:c.y/30,position:earthLab.position,angle:c.angle};
  },route);
  assert(town?Math.sin(report.start.angle)>0:Math.cos(report.start.angle)<0);
  await p.waitForFunction(key=>earthLab.stream.entries.get(key)?.scene,route.end.join());
  await p.keyboard.down('w');
  await p.waitForFunction(id=>earthLab.scene.bake.region_id===id,endSite.id,{timeout:10000});
  await p.keyboard.up('w');await p.keyboard.press('p');
  report.end=await p.evaluate(()=>{
   const c=earthLab.car,s=earthLab.state;
   return {x:c.x/30,y:c.y/30,position:earthLab.position,body:c.physics.planckBody===startBody,fixtures:s.collisionFixtures,
    handoffs:s.streaming.handoffs,stops:s.streaming.stops,slowdowns:s.streaming.slowdowns,recoveries:s.recoveries};
  });
  const end=report.end;
  assert(end.body&&end.fixtures>0&&end.handoffs===1&&!end.recoveries&&!end.stops&&!end.slowdowns);
  await p.reload();await ready();
  assert.equal(await p.evaluate(()=>earthLab.scene.bake.region_id),endSite.id);
  assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(error){report.failure=error.message;throw error;}
 finally{
  await browser.contexts()[0]?.pages()[0]?.screenshot({path:file+'.png'}).catch(()=>{});
  await browser.close();fs.writeFileSync(file+'.json',JSON.stringify(report,null,2));
  console.log(file,report.status,report.start,report.end,report.errors);
 }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
