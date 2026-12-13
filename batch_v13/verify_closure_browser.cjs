const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium,executablePath}=require('../tools/browser.cjs');
(async()=>{const id=process.argv[2]||'region-551822affcf47ab8',browser=await chromium.launch({executablePath,headless:true}),report={id,errors:[]};
try{const full=process.argv[3]==='full',p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
await p.route('**/api/world/generate',r=>r.fulfill({json:{status:'failed',error:'Outside bounded closure check',retryable:false}}));
await p.goto('http://127.0.0.1:47855/?site='+id);await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
assert.match(await p.locator('#road-closures-status').innerText(),/closed road section/);
report.probe=await p.evaluate(()=>{const c=earthLab.scene.road_closures.find(c=>c.id==='osm:1375681154'),ring=c.parts[0][0],point=ring.reduce((a,p)=>[a[0]+p[0]/ring.length,a[1]+p[1]/ring.length],[0,0]);
let fixtures=0;for(let body=earthLab.car.physics.planckBody.getWorld().getBodyList();body;body=body.getNext())for(let f=body.getFixtureList();f;f=f.getNext())if(f.getUserData()?.earthObstacle?.kind==='closure')fixtures++;
window.originalBody=earthLab.car.physics.planckBody;window.closureDraws=0;const d=earthLab.stream.active.district,draw=d.drawClosures.bind(d);d.drawClosures=(...args)=>{closureDraws++;return draw(...args);};
return {id:c.id,reason:c.reason,source:c.source,blocked:!earthLab.elevation.resolve(...point,'terrain').supported,footprintBlocked:!earthLab.elevation.supportFootprint({...earthLab.car,x:point[0]*30,y:point[1]*30},30),fixtures};});
assert(report.probe.blocked&&report.probe.footprintBlocked&&report.probe.fixtures>0);
await p.locator('#hide-menu').click();await p.locator('#world').evaluate(el=>{el.tabIndex=0;el.focus();});
const before=await p.evaluate(()=>[earthLab.car.x,earthLab.car.y]);await p.keyboard.down('s');await p.waitForTimeout(1800);await p.keyboard.up('s');await p.keyboard.press('p');
report.drive=await p.evaluate(()=>({x:earthLab.car.x,y:earthLab.car.y,bodySame:originalBody===earthLab.car.physics.planckBody,state:earthLab.state,closureDraws}));assert(report.drive.bodySame);assert(Math.hypot(report.drive.x-before[0],report.drive.y-before[1])>1);assert(report.drive.closureDraws>0);
// Explicit initial nearest-road recovery placement for the closure screenshot.
await p.evaluate(()=>{const c=earthLab.car;c.x=160*30;c.y=-150*30;c.surfaceId='terrain';});await p.keyboard.press('r');await p.waitForTimeout(1500);
if(full){await p.waitForFunction(()=>earthLab.state.details.ready===36&&!earthLab.state.details.preview,null,{timeout:30000});await p.waitForTimeout(600);}
report.display=await p.evaluate(()=>earthLab.state);await p.screenshot({path:'batch_v13/custom/road-closures.png'});
await p.reload();await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);if(full)await p.waitForFunction(()=>earthLab.state.details.ready===36&&!earthLab.state.details.preview,null,{timeout:30000});assert.match(await p.locator('#road-closures-status').innerText(),/closed road section/);assert.deepEqual(report.errors,[]);report.status='passed';
}catch(e){report.failure=e.message;throw e;}finally{fs.writeFileSync('batch_v13/custom/closure-browser-verification.json',JSON.stringify(report,null,2));await browser.close();}console.log(JSON.stringify({status:report.status,fps:report.display.fps,probe:report.probe.blocked}));})().catch(e=>{console.error(e);process.exitCode=1});
