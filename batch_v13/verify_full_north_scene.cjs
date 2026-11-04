const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const report={renderer:'streaming-v13.10',errors:[]};
 try{
  const p=await b.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/api/world/generate',r=>r.fulfill({json:{status:'failed',error:'Bounded visual/reload check',retryable:false}}));
  await p.goto('http://127.0.0.1:47855/?site=region-42456827fbabf68e');
  async function ready(){await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);await p.locator('#start-route').selectOption('bridge-22817576-0');await p.waitForFunction(()=>earthLab.state.details.ready===36&&!earthLab.state.details.preview&&earthLab.state.bridgePatches>0,null,{timeout:30000});}
  await ready();report.initial=await p.evaluate(()=>earthLab.state);
  await p.reload();await ready();await p.locator('#hide-menu').click();await p.locator('#world').evaluate(el=>{el.tabIndex=0;el.focus();});
  if(!await p.evaluate(()=>earthLab.state.paused))await p.keyboard.press('p');
  await p.waitForFunction(()=>earthLab.state.paused&&!earthLab.state.details.preview,null,{timeout:30000});await p.waitForTimeout(600);
  report.reload=await p.evaluate(()=>earthLab.state);assert.equal(report.reload.rendererFreeze,report.renderer);assert.equal(report.reload.recoveries,0);assert.equal(report.reload.activeSurface,'bridge-22817576-0');assert.deepEqual(report.errors,[]);
  await p.screenshot({path:'batch_v13/custom/north-bridge-complete-v13.10.png'});report.status='passed';
 }catch(e){report.failure=e.message;throw e;}finally{fs.writeFileSync('batch_v13/custom/north-bridge-reload-v13.10.json',JSON.stringify(report,null,2));await b.close();}
 console.log(JSON.stringify({status:report.status,renderer:report.renderer,tiles:report.reload.details.ready,patches:report.reload.bridgePatches}));
})().catch(e=>{console.error(e);process.exitCode=1});
