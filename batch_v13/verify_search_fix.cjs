const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const report={renderer:'streaming-v13.10',scope:'Live Photon search plus controlled timeout/outage; retained v13.6 driving scene',errors:[]};
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.route('**/api/world/generate',r=>r.fulfill({json:{status:'failed',error:'Background preparation disabled in search check',retryable:false}}));
  await p.goto('http://127.0.0.1:47855/?site=region-e70fbdb8ff5a51bc');await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  const q=p.locator('#query');await q.fill('');await q.pressSequentially('North Bridge Halifax West Yorkshire',{delay:8});report.keyboardTyping='passed';await q.press('Enter');await p.waitForFunction(()=>document.querySelectorAll('#results button').length>0);
  report.results=await p.locator('#results').innerText();assert.match(report.results,/North Bridge/);assert.equal(await q.inputValue(),'North Bridge Halifax West Yorkshire');
  await p.screenshot({path:'batch_v13/custom/search-fixed-v13.10.png'});
  await p.route('**/api/search?q=controlled-outage',r=>r.fulfill({status:503,json:{error:'Location search temporarily unavailable',retryable:true}}));
  await q.fill('controlled-outage');await q.press('Enter');await p.waitForFunction(()=>document.querySelector('#generation').textContent.includes('Search unavailable:'));
  report.outage=await p.locator('#generation').innerText();
  let release;
  await p.route('**/api/search?q=controlled-hang',r=>new Promise(resolve=>{release=()=>r.abort().catch(()=>{}).finally(resolve);}));
  await q.fill('controlled-hang');await q.press('Enter');await p.waitForFunction(()=>document.querySelector('#generation').textContent.includes('Search timed out.'),null,{timeout:18000});
  report.timeout=await p.locator('#generation').innerText();await release();
  await q.fill('controlled-hang');await q.press('Enter');await p.waitForTimeout(100);await q.fill('North Bridge Halifax West Yorkshire');await release();await q.press('Enter');
  await p.waitForFunction(()=>document.querySelectorAll('#results button').length>0);assert.match(await p.locator('#results').innerText(),/North Bridge/);
  await p.locator('#results button').first().click();assert.match(await p.locator('#generation').innerText(),/Selected: North Bridge/);assert(await p.locator('#generate').isEnabled());
  report.editingAndSelection='passed';assert.deepEqual(report.errors,[]);report.status='passed';
 }catch(e){report.failure=e.message;throw e;}finally{fs.writeFileSync('batch_v13/custom/search-verification-v13.10.json',JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify(report));
})().catch(e=>{console.error(e);process.exitCode=1});
