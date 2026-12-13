const fs=require('node:fs'),{chromium,executablePath}=require('../tools/browser.cjs');
(async()=>{
 const url='http://127.0.0.1:47855';
 const start=await require('./verify_sites.cjs').gridStart(url);
 const prefix=__dirname+'/custom/return-'+start.renderer_freeze+'-'+Date.now();console.log(prefix);
 const b=await chromium.launch({executablePath,headless:true}),r={status:'failed',errors:[],samples:[]};
 try{
  const p=await b.newPage({viewport:{width:1280,height:720}});
  p.on('pageerror',e=>r.errors.push(e.message));
  await p.addInitScript(()=>{localStorage.earthVehicle='Sport';localStorage.earthSettings=JSON.stringify({density:'0'});});
  await p.route('**/api/world/generate',r=>{const c=r.request().postDataJSON();return c.x>=0&&c.x<=7&&c.y===0?r.continue():r.fulfill({json:{status:'failed',error:'Outside return route'}});});
  await p.goto(url+'/?site='+start.id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.click('#hide-menu');
  await p.evaluate(()=>{window.bodyStart=earthLab.car.physics.planckBody;});
  let reverse=false;await p.keyboard.down('w');
  for(let i=0;i<230;i++){
   await p.waitForTimeout(1000);
   const v=await p.evaluate(()=>{const s=earthLab.state,c=earthLab.car;return {x:s.streaming.active.x*384+c.x/30,same:c.physics.planckBody===bodyStart,speed:c.speed*.12,loaded:s.streaming.loaded,evictions:s.streaming.evictions,resident:!!earthLab.stream.entries.get('0,0')?.scene,hand:s.streaming.handoffs,stops:s.streaming.stops,slow:s.streaming.slowdowns,time:performance.now()};});
   r.samples.push(v);
   if(!v.same||v.stops||v.loaded>6||r.errors.length)throw Error('Return interrupted');
   if(!reverse&&v.x>=615&&!v.resident){await p.keyboard.up('w');await p.keyboard.down('s');reverse=true;r.turn=v;}
   if(reverse&&v.hand>=4&&v.x<180&&v.resident){r.status='passed';break;}
  }
  console.log(r.status,r.turn,r.samples.at(-1));if(r.status!=='passed')process.exitCode=1;
 }finally{await b.close();fs.writeFileSync(prefix+'.json',JSON.stringify(r));}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
