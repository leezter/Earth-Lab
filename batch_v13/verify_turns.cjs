// Start on Ashbourne Crescent and use keyboard input along a mapped route.
// No body or pose edits. Pass --stream to allow real surrounding generation.
const {chromium,executablePath}=require('../tools/browser.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const url='http://127.0.0.1:47855';
(async()=>{
 const sites=await (await fetch(url+'/api/sites?places=1')).json();
 const start=sites.find(s=>!s.world_cell.frame.fixture&&s.world_cell.frame.origin.join()==='53.768121,-1.849015'&&!s.world_cell.x&&!s.world_cell.y&&s.geometry_ready);
 const file=path.join(__dirname,'custom','turns-'+start.renderer_freeze+'-'+Date.now());
 console.log(file);
 const density=process.argv.includes('--traffic')?'24':'0';
 const report={status:'failed',errors:[],samples:[],start:start.id,density,stream:process.argv.includes('--stream')};
 const map=[[227,-131],[204,-140],[200,-140],[195,-139],[167,-130],[162,-136],[110,-101],[58,-66],[26,-44],[8,-71],[-10,-98],[-49,-75],[-88,-52],[-99,-49],[-96,-29],[-90,8],[-82,30],[-95,32],[-119,32],[-145,32],[-175,32],[-202,32]];
 const browser=await chromium.launch({executablePath,headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1920,height:1080}});
  p.on('pageerror',e=>report.errors.push(e.message));
  await p.addInitScript(density=>{localStorage.earthVehicle='Hatch';localStorage.earthSettings=JSON.stringify({density,weather:'rain','local-date':'2026-01-21T18:30',zoom:'11'});},density);
  if(!report.stream)await p.route('**/api/world/generate',r=>{
   const c=r.request().postDataJSON();
   return c.x<=0&&c.x>=-2&&!c.y?r.continue():r.fulfill({json:{status:'failed',error:'Outside bounded test'}});
  });
  await p.goto(url+'/?site='+start.id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.click('#hide-menu');
  const angle=await p.evaluate(()=>{
   const r=earthLab.scene.surface_network.surfaces.find(s=>s.name==='Ashbourne Crescent'&&s.points.some(a=>Math.abs(a[0]+180)<2&&Math.abs(a[1]+140)<3));
   earthLab.spawn([-158,-131],r.id);
   window.bodyStart=earthLab.car.physics.planckBody;
   return earthLab.car.angle;
  });
  assert(Math.cos(angle)<0,'Need west-facing start');
  await p.waitForFunction(()=>earthLab.stream.entries.get('-1,0')?.scene);
  const keys=new Set();
  const press=async(k,yes)=>{if(!!yes===keys.has(k))return;if(yes){keys.add(k);await p.keyboard.down(k);}else{keys.delete(k);await p.keyboard.up(k);}};
  let position=0,stuck=0,reversals=0;
  await p.evaluate(()=>{
   window.slowFrames=[];
   if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
    new PerformanceObserver(entries=>{
     for(const frame of entries.getEntries())if(slowFrames.length<50)slowFrames.push({
      time:frame.startTime,ms:frame.duration,blocking:frame.blockingDuration,
      scripts:frame.scripts.map(s=>[s.sourceURL.split('/').pop(),s.sourceFunctionName,s.duration,s.invoker])
     });
    }).observe({type:'long-animation-frame'});
   }
   window.framesMs=[];let last;function frame(t){if(last)framesMs.push(t-last);last=t;requestAnimationFrame(frame);}requestAnimationFrame(frame);});
  for(let i=0;i<3200;i++){
   const v=await p.evaluate(()=>{
    const c=earthLab.car,s=earthLab.state;
    return {x:c.x/30+(s.streaming.active.x+1)*384,y:c.y/30,a:c.angle,speed:c.speed/30,road:document.getElementById('surface').textContent,hand:s.streaming.handoffs,drivers:s.drivers,missed:s.missedSteps,
      same:c.physics.planckBody===bodyStart,rec:s.recoveries,stops:s.streaming.stops,slow:s.streaming.slowdowns,time:performance.now()};
   });
   assert(v.same&&!v.rec&&!v.stops,JSON.stringify(v));
   if(i%8===0)report.samples.push({...v,position});
   let best=1e6;
   for(let j=Math.floor(position);j<Math.min(map.length-1,Math.floor(position)+4);j++){
    const [x,y]=map[j],dx=map[j+1][0]-x,dy=map[j+1][1]-y;
    const t=Math.max(0,Math.min(1,((v.x-x)*dx+(v.y-y)*dy)/(dx*dx+dy*dy)));
    const dist=Math.hypot(v.x-x-dx*t,v.y-y-dy*t);
    if(dist<best){best=dist;position=Math.max(position,j+t);}
   }
   if(v.hand===2&&v.x< -198){report.end=v;break;}
   if(i>10&&v.speed<.35)stuck++;else stuck=0;
   if(stuck>30&&density!=='0'&&reversals<3){
    // Back out of a blocked manoeuvre using only the ordinary driving keys.
    await press('w',false);await press('a',false);await press('d',false);
    await press('s',true);await p.waitForTimeout(960);await press('s',false);
    position=Math.max(0,position-.7);report.reversals=++reversals;stuck=0;continue;
   }
   if(best>11||stuck>64)throw Error('Driver left route or stuck '+JSON.stringify([v,position,best]));
   function look(distance){
    for(let n=Math.floor(position);n<map.length-1;n++){
     const [a,b]=map[n],[x,y]=map[n+1],len=Math.hypot(x-a,y-b);
     const t=Math.max(0,position-n)+distance/len;
     // The survey line is the road centre. Keep to the left on this UK route.
     const side=density==='0'?0:1.66;
     if(t<=1)return [a+t*(x-a)+side*(y-b)/len,b+t*(y-b)-side*(x-a)/len];
     distance=(t-1)*len;
    }
    return map.at(-1);
   }
   const [x,y]=look(4.5+Math.max(0,v.speed)*.4),[X,Y]=look(15);
   const target=Math.atan2(y-v.y,x-v.x);
   const turn=Math.atan2(Math.sin(target-v.a),Math.cos(target-v.a));
   const bend=Math.abs(Math.atan2(Math.sin(Math.atan2(Y-y,X-x)-target),Math.cos(Math.atan2(Y-y,X-x)-target)));
   const speed=Math.max(3,(density==='0'?10:8)-8*bend-5*Math.abs(turn));
   await press('w',v.speed<speed);await press('s',v.speed>speed+1.5);
   await press('a',turn<-.075);await press('d',turn>.075);
   await p.waitForTimeout(44);
  }
  assert(report.end);assert.deepEqual(report.errors,[]);
  report.slowFrames=await p.evaluate(()=>slowFrames);
  report.streaming=await p.evaluate(()=>earthLab.state.streaming);
  report.frames=await p.evaluate(()=>{
   const d=framesMs.sort((a,b)=>a-b);
   return {count:d.length,p95:d[Math.floor(.95*d.length)],p99:d[Math.floor(.99*d.length)],worst:d.at(-1),over33:d.filter(t=>t>33).length};
  });
  report.status='passed';
 }catch(e){report.failure=e.message;throw e;}
 finally{
  await browser.contexts()[0]?.pages()[0]?.screenshot({path:file+'.png'}).catch(()=>{});
  await browser.close();fs.writeFileSync(file+'.json',JSON.stringify(report,null,2));console.log(report.status,report.end||report.failure);
 }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
