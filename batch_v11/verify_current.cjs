const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.EARTH_PLAYWRIGHT||'C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
const root=__dirname,url='http://127.0.0.1:47853';
(async()=>{
 const sites=await(await fetch(url+'/api/sites')).json(),identity=JSON.parse(fs.readFileSync(path.join(root,'freeze.json'))).id;
 const site=sites.find(s=>s.status==='built'&&!s.fixture&&s.renderer_freeze===identity)||sites.find(s=>s.status==='built'&&!s.fixture);assert(site);
 const report={renderer:identity,site:site.id,scope:'Real-time desktop Edge, actual generated mapped images; keyboard driving and lifecycle',errors:[],vehicles:[]};
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',error=>report.errors.push(error.message));
  const start=performance.now();await page.goto(url+'/?site='+site.id);await page.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  report.sceneLoadMs=performance.now()-start;
  for(const kind of ['GT','F1','Bubble','Truck']){
   await page.locator('#vehicle').selectOption(kind);await page.locator('#world').click({position:{x:1100,y:650}});
   const before=await page.evaluate(()=>{window.driveBody=earthLab.car.physics.planckBody;return {x:earthLab.car.x/30,y:earthLab.car.y/30};});
   await page.keyboard.down('KeyW');await page.waitForTimeout(1600);await page.keyboard.up('KeyW');
   const after=await page.evaluate(()=>({x:earthLab.car.x/30,y:earthLab.car.y/30,bodyPreserved:driveBody===earthLab.car.physics.planckBody,state:earthLab.state}));
   assert(Math.hypot(after.x-before.x,after.y-before.y)>.1,JSON.stringify({kind,before,after}));assert(after.bodyPreserved);report.vehicles.push({kind,before,after});
   await page.locator('#recover').click();
  }
  await page.locator('#pause').click();const stopped=await page.evaluate(()=>[earthLab.car.x,earthLab.car.y]);await page.waitForTimeout(400);assert.deepEqual(await page.evaluate(()=>[earthLab.car.x,earthLab.car.y]),stopped);await page.locator('#pause').click();
  await page.locator('#hide-menu').click();
  await page.evaluate(()=>{window.intervals=[];let previous=performance.now();window.collectFrames=true;const sample=now=>{if(!collectFrames)return;intervals.push(now-previous);previous=now;requestAnimationFrame(sample);};requestAnimationFrame(sample);});
  await page.keyboard.down('KeyW');await page.waitForTimeout(2200);await page.keyboard.up('KeyW');
  report.frames=await page.evaluate(()=>{collectFrames=false;const a=intervals.filter(v=>v>0).sort((a,b)=>a-b);return {count:a.length,meanFps:a.length/a.reduce((x,y)=>x+y,0)*1000,p99Ms:a[Math.floor(a.length*.99)],maxMs:a.at(-1)};});
  fs.mkdirSync(path.join(root,'web/reviews'),{recursive:true});await page.screenshot({path:path.join(root,'web/reviews/performance-mapped.png')});
  // Failed image loading must retain the previous scene and the moving body.
  await page.evaluate(()=>{window.retainedBody=earthLab.car.physics.planckBody;});
  const broken='**/baked/'+site.id+'/0_0.webp';await page.route(broken,route=>route.abort('failed'));
  await page.evaluate(()=>earthLab.open(earthLab.scene.origin[0],earthLab.scene.origin[1],'Image retry check'));
  assert(await page.evaluate(()=>retainedBody===earthLab.car.physics.planckBody&&!earthLab.state.loading));
  assert((await page.locator('#status').textContent()).includes('Area unavailable'));
  await page.unroute(broken);await page.evaluate(()=>earthLab.open(earthLab.scene.origin[0],earthLab.scene.origin[1],'Restored image load'));
  assert(await page.evaluate(()=>!!earthLab.car&&!earthLab.state.loading));
  await page.reload();await page.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);report.reload=await page.evaluate(()=>earthLab.state);
  assert.deepEqual(report.errors,[]);report.finished_utc=new Date().toISOString();
 }finally{await browser.close();fs.writeFileSync(path.join(root,'browser-verification.json'),JSON.stringify(report,null,2));}
 console.log(JSON.stringify(report,null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
