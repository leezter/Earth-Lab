// Actual generated cells, actual images, ordinary keyboard driving after spawn.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.EARTH_PLAYWRIGHT||'C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root=__dirname,url='http://127.0.0.1:47853';
async function request(route,body){const r=await fetch(url+route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const d=await r.json();if(!r.ok)throw Error(d.error);return d;}
async function wait(job){while(!['built','failed'].includes(job.status)){await new Promise(r=>setTimeout(r,1500));job=await request('/api/job?id='+job.id);}assert.equal(job.status,'built',JSON.stringify(job));return job;}
(async()=>{
 const report={started_utc:new Date().toISOString(),scope:'Actual fresh/cached synthetic connected-area builds; no mapped or worldwide visual acceptance',builds:[],errors:[]};
 const first=await wait(await request('/api/world/generate',{lat:0,lon:0,fixture:'flat'}));report.builds.push(first);
 const frame=first.world_cell.frame.id;
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(url+'/?site='+first.id);await page.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await page.locator('#hide-menu').click();await page.locator('#world').click({position:{x:1100,y:650}});
  await page.evaluate(()=>{window.initialBody=earthLab.car.physics.planckBody;window.frameIntervals=[];let last=performance.now();const sample=now=>{frameIntervals.push(now-last);last=now;requestAnimationFrame(sample);};requestAnimationFrame(sample);});
  // Driving continues while the next cell genuinely generates.
  await page.keyboard.down('KeyW');await page.waitForTimeout(2500);await page.keyboard.up('KeyW');
  report.duringGeneration=await page.evaluate(()=>({x:earthLab.car.x/30,bodyPreserved:initialBody===earthLab.car.physics.planckBody,state:earthLab.state}));
  assert(report.duringGeneration.x>1);assert(report.duringGeneration.bodyPreserved);
  await page.waitForFunction(()=>[...earthLab.stream.entries.values()].some(e=>e.scene?.world_cell.x===1&&e.district),{},{timeout:600000});
  const second=[...(await request('/api/sites'))].find(s=>s.world_cell?.frame.id===frame&&s.world_cell.x===1&&s.world_cell.y===0);assert(second);report.builds.push(second);
  report.seam=await request(`/api/world/seam?a=${first.id}&b=${second.id}`);assert.equal(report.seam.status,'passed');
  await page.keyboard.down('KeyW');await page.waitForFunction(()=>earthLab.scene.world_cell.x===1,{},{timeout:60000});await page.keyboard.up('KeyW');
  report.firstHandoff=await page.evaluate(()=>({bodyPreserved:initialBody===earthLab.car.physics.planckBody,state:earthLab.state,position:[earthLab.car.x/30,earthLab.car.y/30]}));
  assert(report.firstHandoff.bodyPreserved);assert.equal(report.firstHandoff.state.streaming.handoffs,1);
  // The next forward cell is now generated, evicting the region behind us.
  await page.waitForFunction(()=>[...earthLab.stream.entries.values()].some(e=>e.scene?.world_cell.x===2&&e.district),{},{timeout:600000});
  await page.locator('#reopen-menu').click();await page.locator('#background-generation').uncheck();await page.locator('#hide-menu').click();await page.locator('#world').click({position:{x:1100,y:650}});
  await page.keyboard.down('KeyW');await page.waitForFunction(()=>earthLab.scene.world_cell.x===2,{},{timeout:60000});await page.keyboard.up('KeyW');
  report.secondHandoff=await page.evaluate(()=>({bodyPreserved:initialBody===earthLab.car.physics.planckBody,state:earthLab.state}));
  assert(report.secondHandoff.bodyPreserved);assert(report.secondHandoff.state.streaming.evictions>=1);
  assert(report.secondHandoff.state.streaming.decodedBytes<=512*1024**2);
  await page.locator('#reopen-menu').click();await page.locator('#background-generation').uncheck();await page.locator('#pause').click();
  const paused=await page.evaluate(()=>[earthLab.car.x,earthLab.car.y]);await page.waitForTimeout(500);assert.deepEqual(await page.evaluate(()=>[earthLab.car.x,earthLab.car.y]),paused);
  await page.locator('#recover').click();assert(await page.evaluate(()=>!!earthLab.car));
  await page.locator('#pause').click();await page.locator('#hide-menu').click();
  fs.mkdirSync(path.join(root,'web/reviews'),{recursive:true});await page.screenshot({path:path.join(root,'web/reviews/streaming.png')});
  const intervals=await page.evaluate(()=>frameIntervals.filter(x=>x>0).sort((a,b)=>a-b));report.frames={count:intervals.length,p99Ms:intervals[Math.floor(intervals.length*.99)],maxMs:intervals.at(-1)};
  // Keep generation disabled during the reload check; exercise actual cached images.
  await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const c=document.querySelector('#background-generation');c.checked=false;c.dispatchEvent(new Event('change'));}));
  await page.reload();await page.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);report.reload=await page.evaluate(()=>earthLab.state);
  assert.equal(report.reload.streaming.active.x,2);assert.equal(report.reload.streaming.active.frame.id,frame);
  assert.deepEqual(report.errors,[]);report.finished_utc=new Date().toISOString();
 }finally{await browser.close();fs.writeFileSync(path.join(root,'streaming-verification.json'),JSON.stringify(report,null,2));}
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
