// Verify two adjacent Berlin crops. They share two water crossings as well
// as a drivable service road. Only the starting pose uses the spawn API.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const sites=await require('./verify_sites.cjs').sitesFor(url,j=>j.geometry_ready&&j.world_cell.frame.origin.join()==='52.495146,13.444906'&&!j.world_cell.y);
 const west=sites.find(s=>!s.world_cell.x),east=sites.find(s=>s.world_cell.x===1);
 assert(west&&east,'Prepare the Berlin canal origin and eastern neighbour');
 const seam=await (await fetch(url+'/api/world/seam?a='+east.id+'&b='+west.id)).json();
 const report={status:'failed',east:east.id,west:west.id,seam,errors:[]};
 const file=path.join(__dirname,'custom','canal-'+east.renderer_freeze+'-'+Date.now());
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  assert.equal(seam.status,'passed');
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.addInitScript(()=>localStorage.earthSettings=JSON.stringify({density:'0'}));
  await p.route('**/api/world/generate',r=>{
   const c=r.request().postDataJSON();
   return !c.y&&[0,1].includes(c.x)?r.continue():r.fulfill({json:{status:'failed',error:'Outside bounded test'}});
  });
  const ready=()=>p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.goto(url+'/?site='+east.id);await ready();
  await p.click('#hide-menu');
  report.start=await p.evaluate(()=>{
   earthLab.spawn([-178,140.4],'osm-732560413-0');
   const c=earthLab.car;
   window.startBody=c.physics.planckBody;
   return {x:c.x/30,y:c.y/30,position:earthLab.position,angle:c.angle};
  });
  assert(Math.cos(report.start.angle)<0);
  await p.waitForFunction(()=>earthLab.stream.entries.get('0,0')?.scene);
  await p.keyboard.down('w');
  await p.waitForFunction(()=>earthLab.scene.world_cell.x===0,null,{timeout:10000});
  await p.keyboard.up('w');await p.keyboard.press('p');
  report.end=await p.evaluate(()=>{
   const c=earthLab.car,s=earthLab.state;
   return {x:c.x/30,y:c.y/30,position:earthLab.position,body:c.physics.planckBody===startBody,fixtures:s.collisionFixtures,
    handoffs:s.streaming.handoffs,stops:s.streaming.stops,slowdowns:s.streaming.slowdowns,recoveries:s.recoveries};
  });
  const end=report.end;
  assert(end.body&&end.fixtures>0&&end.handoffs===1&&!end.recoveries&&!end.stops&&!end.slowdowns);
  await p.reload();await ready();
  assert.equal(await p.evaluate(()=>earthLab.scene.world_cell.x),0);
  assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(error){report.failure=error.message;throw error;}
 finally{
  await browser.contexts()[0]?.pages()[0]?.screenshot({path:file+'.png'}).catch(()=>{});
  await browser.close();fs.writeFileSync(file+'.json',JSON.stringify(report,null,2));
  console.log(file,report.status,report.start,report.end,report.errors);
 }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
