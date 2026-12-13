// Starve an actual keyboard-driven player of the next cell, then open
// the gate. No pose edits, physics replacement or unverified road access.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium,executablePath}=require('../tools/browser.cjs');
const url='http://127.0.0.1:47855';
(async()=>{
 const start=await require('./verify_sites.cjs').gridStart(url);
 const file=path.join(__dirname,'custom','resume-'+start.renderer_freeze+'-'+Date.now()+'.json');
 const report={status:'failed',start:start.id,errors:[]};
 const browser=await chromium.launch({executablePath,headless:true});
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:720}});
  p.on('pageerror',err=>report.errors.push(err.message));
  await p.addInitScript(()=>{localStorage.earthVehicle='Sport';localStorage.earthSettings=JSON.stringify({density:'0'});});
  await p.route('**/api/world/generate',async req=>{
   const cell=req.request().postDataJSON();
   if(cell.x===1&&!cell.y){
    await gate;
    return req.continue().catch(()=>{});
   }
   await req.fulfill({json:{status:'failed',error:'Outside bounded test'}});
  });
  await p.goto(url+'/?site='+start.id,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.click('#hide-menu');
  await p.evaluate(()=>{window.before=earthLab.car.physics.planckBody;});
  const read=()=>p.evaluate(()=>{
   const c=earthLab.car,s=earthLab.state,v=s.streaming;
   return {x:v.active.x*384+c.x/30,handoffs:v.handoffs,stops:v.stops,slowdowns:v.slowdowns,speed:c.speed*.12,
    time:performance.now(),same:before===c.physics.planckBody,recoveries:s.recoveries};
  });
  await p.keyboard.down('w');
  await p.waitForFunction(()=>earthLab.stream.blocked,null,{timeout:24000});
  await p.waitForTimeout(600);
  report.held=await read();
  assert(report.held.x<192&&report.held.stops>0&&!report.held.handoffs);
  release();
  await p.waitForFunction(()=>earthLab.stream.handoffs===1,null,{timeout:30000});
  await p.waitForTimeout(1200);
  report.after=await read();
  await p.keyboard.up('w');
  assert(report.after.x>192&&report.after.speed>0&&report.after.same&&!report.after.recoveries);
  assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(error){report.failure=error.message;throw error;}
 finally{release();await browser.close();fs.writeFileSync(file,JSON.stringify(report,null,2));console.log(file,report);}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
