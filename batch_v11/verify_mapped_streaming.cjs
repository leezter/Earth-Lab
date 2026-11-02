// Actual mapped seam, initial spawn only, ordinary keyboard controls thereafter.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('C:/Users/leezt/AppData/Local/npm-cache/_npx/420ff84f11983ee5/node_modules/playwright');
(async()=>{
 const root=__dirname,source=JSON.parse(fs.readFileSync(path.join(root,'mapped-streaming-verification.json')));assert.equal(source.status,'passed','Mapped seam must pass before a driving test');
 const first=source.builds[0],scene=JSON.parse(fs.readFileSync(path.join(root,'custom',first.id,'district-data.json'))).scene;
 let corridor;
 for(const road of scene.surface_network.surfaces.filter(s=>s.kind==='ground'&&s.width>=6))for(let i=1;i<road.points.length;i++){
  let a=road.points[i-1],b=road.points[i];if(a[0]>b[0])[a,b]=[b,a];
  if(a[0]>86||b[0]<98||b[0]-a[0]<1)continue;
  const y=a[1]+(96-a[0])/(b[0]-a[0])*(b[1]-a[1]);if(Math.abs(y)>70)continue;
  corridor={id:road.id,name:road.name,a,b,start:[86,a[1]+(86-a[0])/(b[0]-a[0])*(b[1]-a[1])]};break;
 }
 assert(corridor,'A mapped ground route crossing the common edge is required');
 const report={renderer:source.renderer,scope:'One actual mapped Berlin edge, all four vehicles; initial pose and cached-neighbour preload only, keyboard controls thereafter',corridor,vehicles:[],errors:[]};
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1000}});p.on('pageerror',e=>report.errors.push(e.message));
  await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const c=document.querySelector('#background-generation');c.checked=false;c.dispatchEvent(new Event('change'));}));
  await p.goto('http://127.0.0.1:47853/?site='+first.id);await p.waitForFunction(()=>window.earthLab?.car&&!earthLab.state.loading);
  for(const kind of ['GT','F1','Bubble','Truck']){
   await p.evaluate(async({job,corridor,kind})=>{
    await earthLab.addSite(job);await earthLab.stream.prepare({x:1,y:0},earthLab.stream.generation);
    document.querySelector('#vehicle').value=kind;earthLab.spawn(corridor.start,corridor.id);
    const c=earthLab.car;c.angle=Math.atan2(corridor.b[1]-corridor.a[1],corridor.b[0]-corridor.a[0]);c.physics.planckBody.setTransform(planck.Vec2(c.x/30,c.y/30),c.angle);c.safePose.angle=c.angle;
   },{job:first,corridor,kind});
   const result=await p.evaluate(async corridor=>{
    const car=earthLab.car,body=car.physics.planckBody,[a,b]=[corridor.a,corridor.b],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),tx=dx/length,ty=dy/length;
    const key=(code,on)=>dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true}));
    let frames=0,recoveries=0,previousRecoveries=earthLab.state.recoveries;
    while(earthLab.scene.world_cell.x===0&&frames++<1800){
     const cell=earthLab.scene.world_cell,x=car.x/30+cell.x*192,y=car.y/30+cell.y*192;
     const cross=-(x-a[0])*ty+(y-a[1])*tx,desired=Math.atan2(ty,tx)-Math.atan(cross*.25),error=Math.atan2(Math.sin(desired-car.angle),Math.cos(desired-car.angle));
     const speed=Math.hypot(car.vx||0,car.vy||0)/30;key('KeyW',speed<5.5);key('KeyS',speed>7);key('KeyD',error>.015);key('KeyA',error<-.015);
     await new Promise(requestAnimationFrame);
     const current=earthLab.state.recoveries;recoveries+=current>=previousRecoveries?current-previousRecoveries:current;previousRecoveries=current;
    }
    for(const code of ['KeyW','KeyS','KeyD','KeyA'])key(code,false);
    return {frames,recoveries,bodyPreserved:body===earthLab.car.physics.planckBody,cell:earthLab.scene.world_cell,position:[car.x/30,car.y/30],state:earthLab.state};
   },corridor);
   report.vehicles.push({kind,...result});assert.equal(result.cell.x,1,JSON.stringify(result));assert(result.bodyPreserved);assert.equal(result.recoveries,0);
  }
  await p.locator('#hide-menu').click();await p.screenshot({path:path.join(root,'web/reviews/mapped-streaming.png')});
  assert.deepEqual(report.errors,[]);report.finished_utc=new Date().toISOString();
 }finally{await browser.close();fs.writeFileSync(path.join(root,'mapped-streaming-driving.json'),JSON.stringify(report,null,2));}
 console.log(report.vehicles.map(v=>({kind:v.kind,frames:v.frames,bodyPreserved:v.bodyPreserved,recoveries:v.recoveries})));
})().catch(error=>{console.error(error);process.exitCode=1;});
