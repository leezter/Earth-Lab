// Mock only transient job failures; retain a real, playable mapped scene.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const root=__dirname,browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true}),requests=[];
 try{
  const p=await browser.newPage();await p.goto('http://127.0.0.1:47853/?site=place-9b5be7fe11bbcdc3');await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  await p.evaluate(()=>{window.retainedBody=earthLab.car.physics.planckBody;});
  await p.route('**/api/world/generate',async route=>{const body=route.request().postDataJSON();requests.push(body);await route.fulfill({json:{id:'place-fffffffffffffff'+requests.length,status:'queued',name:'Synthetic transient failure check'}});});
  await p.route('**/api/job?id=place-fffffffffffffff*',route=>route.fulfill({json:{status:'failed',error:'Synthetic transient source failure',retryable:true}}));
  await p.locator('#connected-area').check();await p.locator('#query').fill('52.5, 13.4');await p.locator('#query').press('Enter');await p.locator('#generate').click();
  await p.waitForFunction(()=>document.querySelector('#generate').textContent==='Retry generation');await p.locator('#generate').click();
  await p.waitForFunction(()=>document.querySelector('#generate').textContent==='Retry generation');assert.equal(requests.length,2);assert.equal(requests[0].retry,false);assert.equal(requests[1].retry,true);
  assert(await p.evaluate(()=>earthLab.car.physics.planckBody===retainedBody&&!earthLab.state.loading));
  await p.locator('#query').fill('52.6, 13.5');await p.locator('#query').press('Enter');assert.equal(await p.evaluate(()=>sessionStorage.getItem('earth-world-pending')),null);
  fs.writeFileSync(path.join(root,'connected-retry-verification.json'),JSON.stringify({renderer:JSON.parse(fs.readFileSync(path.join(root,'freeze.json'))).id,scope:'Browser retry/stale-selection flow with mocked transient job failures over a real retained mapped scene',requests,bodyPreserved:true,stalePendingCleared:true},null,2));
  console.log('Explicit connected retry, retained driving body and stale-selection cleanup passed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
