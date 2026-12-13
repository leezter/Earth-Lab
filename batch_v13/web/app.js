import {geo,direct} from './projection.js';
import {profiles,sampleContact} from './driving.js?v=13.1';
import {clearSpawn} from './spawn.js';
import {containsPart,siteGroundAt} from './ground.js';
import {SignalLayer} from './signals.js';
import {DistrictRenderer} from './baked.js';
import {ElevationSystem,profileAt,projectLine,vehicleHeights} from './elevation.js';
import {indexObstacles,installCollision,obstacleInterval,verticalOverlap} from './bridge-collision.js';
import {ParkedCars} from './parked-cars.js';
import {WorldStream} from './streaming.js';
import {closureSummary} from './closures.js';
import './rv/physics.js';
import {garage,fitBody,paintVehicle} from './fleet.js';
import {routeTo} from './navigation.js';
import {Traffic,preparedGraph} from './traffic.js';
import {Environment} from './environment.js';
import {initControls,Sound} from './controls.js';

const $=id=>document.getElementById(id),P=window.RacerPhysics,C=$('world'),ctx=C.getContext('2d'),U=30;
const tick=1/75;
let missedSteps=0;
const rad=Math.PI/180,R=6378137,sites=window.EARTH_BATCH_SITES;
let car=null,scene=null,elevation=null,district=null,signals=null,collisions=null,origin=null,parked=null,activeId=null,cameraPose=null;
let paused=false,loading=false,epoch=0,aborter=null,previous=null,acc=0,last=performance.now(),clock=last,frames=0,fps=0;
let surface={onRoad:false,surfaceType:'gravel-rally'},keys=new Set(),zoom=9,autoPaused=false;
const env=new Environment(),traffic=new Traffic(),sound=new Sound(),binding=initControls();
$('side').onchange=()=>{if(car)traffic.attach(scene,car);};
garage($('vehicle'),window.EARTH_FLEET);
function modelPreview(){$('model').src=profiles[$('vehicle').value].asset;}
modelPreview();
function position(){
 if(!car||!origin)return null;
 const [lat,lon]=geo(scene,car.x/U,car.y/U);
 return [lat,(lon+540)%360-180];
}
const status=t=>$('status').textContent=t;
const stream=new WorldStream({
 message:text=>$('stream-status').textContent=text,
 async load(nextScene){
  const district=new DistrictRenderer(nextScene),parked=new ParkedCars(nextScene);
  try{
   await Promise.all([district.ready,parked.ready]);
   const yieldFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
   await yieldFrame();
   const elevation=new ElevationSystem(nextScene);
   indexObstacles(elevation,nextScene.buildings||[],(nextScene.boundary_solids||[]).map(part=>({parts:[part]})),nextScene.parked_cars||[]);
   await yieldFrame();
   preparedGraph(nextScene,$('side').value);
   return {district,parked,elevation};
  }
  catch(error){district.dispose();parked.dispose();throw error;}
 },
 activate:activateNeighbour
});
$('background-generation').onchange=()=>{stream.enabled=$('background-generation').checked;};
$('retry-surroundings').onclick=()=>stream.retry();
function activateNeighbour(entry,ox,oy){
 const nextElevation=entry.elevation||new ElevationSystem(entry.scene),oldSurface=elevation.surfaces.get(car.surfaceId);
 if(oldSurface&&oldSurface.kind!=='ground'&&!nextElevation.surfaces.has(oldSurface.id))return false;
 const probe={...car,x:car.x-ox*U,y:car.y-oy*U};
 if(!nextElevation.supportFootprint(probe,U))return false;
 const nextCollisions=installCollision(car,nextElevation,entry.scene.buildings||[],(entry.scene.boundary_solids||[]).map(part=>({parts:[part]})),U,entry.scene.parked_cars||[]);
 collisions?.dispose();collisions=nextCollisions;
 car.x=probe.x;car.y=probe.y;
 if(cameraPose){cameraPose.x-=ox;cameraPose.y-=oy;}
 car.physics.planckBody.setTransform(window.planck.Vec2(car.x/30,car.y/30),car.angle);
 scene=entry.scene;elevation=nextElevation;district=entry.district;parked=entry.parked;origin=scene.origin;activeId=entry.id;
 signals=new SignalLayer(scene.traffic_hardware||[]);traffic.attach(scene,car,ox,oy);collisions.update(traffic.cars);elevation.sample(car,U);
 car.safePose={x:car.x,y:car.y,angle:car.angle,surfaceId:car.surfaceId,z:car.z};previous={...car.safePose};
 routeOptions();history.replaceState(null,'','?site='+encodeURIComponent(entry.id));return true;
}
const route=document.createElement('select');route.id='start-route';route.setAttribute('aria-label','Start on bridge or road below');route.hidden=true;
$('vehicle').after(route);
function routeOptions(){
 let notice=$('road-closures-status');if(!notice){notice=document.createElement('p');notice.id='road-closures-status';notice.setAttribute('aria-live','polite');$('status').after(notice);}notice.textContent=closureSummary(scene);notice.hidden=!notice.textContent;
 route.replaceChildren();const seen=new Set();
 for(const record of scene.bridge_report.records){
  for(const [id,label]of [[record.id,'Bridge'],...(record.crossings||[]).map(c=>[c.surface_id,'Road below'])]){
   if(seen.has(id))continue;seen.add(id);const s=elevation.surfaces.get(id);if(!s)continue;
   const p=projectLine(s.points,0,0);if(Math.abs(p.x)>180||Math.abs(p.y)>180)continue;
   const o=document.createElement('option');o.value=id;o.textContent=label+' · '+s.name;route.append(o);
  }
 }
 route.hidden=route.options.length<2;
 if([...route.options].some(o=>o.value===car?.surfaceId))route.value=car.surfaceId;
}
route.onchange=()=>{const s=elevation.surfaces.get(route.value),p=projectLine(s.points,0,0);try{spawn([p.x,p.y],s.id);}catch(e){status(e.message);}};
function material(s){return /gravel|compacted/.test(s)?'gravel':/earth|dirt|sand|grass/.test(s)?'dirt':/concrete|sett|cobble|paving/.test(s)?'concrete':'asphalt';}
function nearest(x,y){
 let best=null;for(const s of elevation?.nearby(x,y)||[]){const p=projectLine(s.points,x,y);if(!best||p.distance<best.d)best={...p,d:p.distance,road:s};}return best;
}
function spawn(at=null,requestedSurface=null){
 if(!elevation)return;
 const kind=$('vehicle').value,profile=profiles[kind],x=at?at[0]:car?car.x/U:scene.spawn?.x||0,y=at?at[1]:car?car.y/U:scene.spawn?.y||0;
 const wanted=requestedSurface||(at?null:car?.surfaceId)||scene.spawn?.surface_id;
 const current=elevation.surfaces.get(wanted),all=[...elevation.surfaces.values()];
 const fresh=!at&&!car&&!scene.world_cell?.frame.fixture;
 const groups=current?[[current],all.filter(s=>current.connections.includes(s.id))]:[all.filter(s=>s.kind!=='deck'),all.filter(s=>s.kind==='deck')];
 if(fresh&&current)groups.push(all.filter(s=>s.kind==='ground'));
 let n=null;
 for(const group of groups){
  const roads=group.filter(s=>s.parts?.length).map(s=>({drive:true,width:s.width,lines:[s.points],surfaceId:s.id,oneway:s.source_tags?.oneway}));
  const solids=(scene.road_closures||[]).map(c=>({parts:c.parts}));
  if(fresh&&group.every(s=>s.kind==='ground'))solids.push({parts:scene.water||[]});
  for(const b of scene.buildings||[]){
   const p=b.parts[0][0][0],base=elevation.ground(...p).z;
   const target=current?profileAt(current,x,y).z:elevation.ground(x,y).z;
   if(verticalOverlap(target,target+vehicleHeights[kind],base-.3,base+Math.min(26,Math.max(5,b.height))))solids.push({...b,parts:b.collision_parts||b.parts});
  }
  for(const part of scene.boundary_solids||[]){
   const target=current?profileAt(current,x,y).z:elevation.ground(x,y).z,base=elevation.ground(...part[0][0]).z;
   if(verticalOverlap(target,target+vehicleHeights[kind],base-.3,base+3.5))solids.push({parts:[part]});
  }
  for(const obstacle of elevation.network.obstacles){
   if(!obstacle.parts)continue;
   const z=current?profileAt(current,x,y).z:elevation.ground(x,y).z,[lo,hi]=obstacleInterval(obstacle,x,y,elevation.terrain);
   if(verticalOverlap(z,z+vehicleHeights[kind],lo,hi))solids.push({parts:obstacle.parts});
  }
  for(const obstacle of scene.parked_cars||[]){
   const z=current?profileAt(current,x,y).z:elevation.ground(x,y).z;
   if(verticalOverlap(z,z+vehicleHeights[kind],obstacle.zmin,obstacle.zmax))solids.push({parts:obstacle.parts});
  }
  const candidate=clearSpawn(roads,solids,x,y,profile.visualLength,profile.visualWidth,candidate=>{
   const probe={...profile,colliderLength:profile.visualLength*U,colliderWidth:profile.visualWidth*U,x:candidate.x*U,y:candidate.y*U,angle:candidate.angle,surfaceId:candidate.road.surfaceId};
   if(!elevation.supportFootprint(probe,U))return false;
   if(candidate.clearance&&elevation.surfaces.get(candidate.road.surfaceId)?.kind==='ground'){
    for(let d=0;d<=candidate.clearance;d+=3){
     const point=[candidate.x+d*Math.cos(candidate.angle),candidate.y+d*Math.sin(candidate.angle)];
     if(!scene.roads.some(part=>containsPart(point,part))||scene.water.some(part=>containsPart(point,part)))return false;
    }
   }
   return true;
  },fresh&&!current?15:0,fresh?Infinity:70);
  if(!candidate)continue;
  const probe={...profile,colliderLength:profile.visualLength*U,colliderWidth:profile.visualWidth*U,x:candidate.x*U,y:candidate.y*U,angle:candidate.angle,surfaceId:candidate.road.surfaceId};
  if(elevation.supportFootprint(probe,U)){n=candidate;break;}
 }
 if(!n)throw Error('No clear road on this level fits the vehicle. Choose a different vehicle or use M to pick another road.');
 car={kind,steeringMode:'touch',...profile,x:n.x*U,y:n.y*U,angle:n.angle,speed:0,vx:0,vy:0,surfaceId:n.road.surfaceId};
 fitBody(car);
 P.configureTrackCollision([],{ppm:30});P.configureDecorCollision([],[]);P.rebuildPlanckWorld({cars:[car]});
 collisions=installCollision(car,elevation,scene.buildings||[],(scene.boundary_solids||[]).map(part=>({parts:[part]})),U,scene.parked_cars||[]);
 elevation.sample(car,U);car.safePose={x:car.x,y:car.y,angle:car.angle,surfaceId:car.surfaceId,z:car.z};
 traffic.attach(scene,car);previous={...car.safePose};sample();acc=0;last=performance.now();
 localStorage.earthVehicle=kind;modelPreview();
}
async function json(url,signal){const r=await fetch(url,{signal});const d=await r.json();if(!r.ok)throw Error(d.error||r.statusText);return d;}
async function open(lat,lon,label){
 cameraPose=null;
 aborter?.abort();aborter=new AbortController();const mine=++epoch;loading=true;keys.clear();status('Loading '+(label||'area')+'…');
 let next=null,nextParked=null;
 try{
  const data=await json('/api/data?id='+encodeURIComponent($('presets').value),aborter.signal);
  if(mine!==epoch)return;
  next=new DistrictRenderer(data.scene);nextParked=new ParkedCars(data.scene);await Promise.all([next.ready,nextParked.ready]);
  if(mine!==epoch){next.dispose();nextParked.dispose();return;}
  const old={scene,elevation,district,signals,car,origin,parked};
  scene=data.scene;elevation=new ElevationSystem(scene);signals=new SignalLayer(scene.traffic_hardware||[]);district=next;origin=scene.origin;car=null;
  try{spawn();}catch(e){scene=old.scene;elevation=old.elevation;district=old.district;signals=old.signals;car=old.car;origin=old.origin;next.dispose();throw e;}
  stream.reset(null);parked=nextParked;old.parked?.dispose();old.district?.dispose();loading=false;routeOptions();activeId=$('presets').value;
  stream.reset({id:activeId,scene,district,parked,elevation});
  const startDistance=Math.round(Math.hypot(car.x/U,car.y/U));
  const count=scene.surface_network.surfaces.filter(s=>s.kind==='deck').length;
  status(`${label||'Area'}${startDistance>70?' · Nearest clear start '+startDistance+' m from centre':''} · 384 m · ${count} fixed bridge${count===1?'':'s'} · ${scene.terrain.source.status==='available'?'relative terrain heights':'flat terrain fallback'}`);
  const underground=scene.bridge_report.omitted.filter(o=>o.surface_only_omission).length;
  $('pavement-source').textContent=`Mapped parking · ${scene.parked_cars?.length||0} parked cars with inferred occupancy. Bridge heights and signal phases are illustrative.`+(underground?` ${underground} underground road section(s) omitted; surface driving only.`:'');
  $('credit').textContent='Map: Overture / OSM · Terrain: Mapterhorn / upstream providers · Materials: Poly Haven';
  history.replaceState(null,'','?site='+encodeURIComponent($('presets').value));
 }catch(e){
  next?.dispose();nextParked?.dispose();if(mine!==epoch)return;loading=false;
  status('Area unavailable: '+e.message+' — press Explore to retry.');
  // The selection stays on the failed destination so Explore retries it.
 }
}
function groundAt(x,y){
 const c=elevation.resolve(x,y,car.surfaceId),s=c.surface;
 const road=c.supported&&((s&&s.kind!=='ground')||scene.roads.some(p=>containsPart([x,y],p))),site=road?null:siteGroundAt(scene,x,y);
 const mat=material(s?.surface||site?.grip||'gravel');
 return {onRoad:!!road||!!site,surfaceType:{asphalt:'tarmac-pro',concrete:'concrete-oval',gravel:'gravel-rally',dirt:'dirt-oval'}[mat],
  label:s?`${s.kind==='deck'?'Bridge':s.kind==='approach'?'Approach':'Road'} · ${s.name}`:'Off road · terrain'};
}
function sample(hud=false){
 if(!car||!elevation)return;
 const contact=sampleContact(car,U,groundAt);surface={onRoad:contact.onRoad,surfaceType:contact.surfaceType,weatherId:env.weatherId};
 if(hud)$('surface').textContent=contact.label+` · ${car.z.toFixed(1)} m local · ${Math.round((car.grade||0)*100)}% grade`;
}
function drawCar(pose){
 ctx.save();ctx.translate(pose.x/U,pose.y/U);ctx.rotate(pose.angle+Math.PI/2);
 paintVehicle(ctx,car,car.braking,car.physics.dir<0,env.elapsed*1000,env.night,car.indicator,env.wet*Math.min(1,Math.abs(car.speed)/550));
 ctx.restore();
}
function illuminate(view){
 const cell=scene.world_cell;
 for(const e of stream.entries.values()){
  if(!e.scene||!stream.connected(e))continue;
  const ox=(e.scene.world_cell.x-cell.x)*384,oy=(e.scene.world_cell.y-cell.y)*384;
  if(ox-192>view.x1||ox+192<view.x0||oy-192>view.y1||oy+192<view.y0)continue;
  ctx.save();ctx.translate(ox,oy);
  env.illuminate(ctx,e.scene,{x0:view.x0-ox,x1:view.x1-ox,y0:view.y0-oy,y1:view.y1-oy});
  if($('signals').checked){
   e.lamps??=new SignalLayer(e.scene.traffic_hardware);
   e.lamps.seconds=traffic.epoch;e.lamps.draw(ctx);
  }
  ctx.restore();
 }
}
function render(now){
 requestAnimationFrame(render);const delta=(now-last)/1000,elapsed=Math.max(0,Math.min(.1,delta));last=now;
 if(car&&!paused&&!loading&&delta>.1)missedSteps+=Math.floor((delta-.1)/tick);
 if(car)env.step(elapsed,paused||loading,position());
 sound.step(car,env,paused||loading,traffic.cars);acc+=paused||loading?0:elapsed;let steps=0;
 while(car&&!paused&&!loading&&acc>=tick&&steps<7){
  steps++;
  previous={x:car.x,y:car.y,angle:car.angle,surfaceId:car.surfaceId,z:car.z};
  const input={throttle:keys.has('KeyW')||keys.has('ArrowUp')?1:0,brake:keys.has('KeyS')||keys.has('ArrowDown')||keys.has('Space')?1:0,
   steer:(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)};
  const distance=186-Math.max(Math.abs(car.x/U),Math.abs(car.y/U));
  const v=Math.hypot(car.vx,car.vy)/U;
  if(v>3&&distance<Math.min(90,v*v/13)&&!stream.edgeReady(car.x/U+car.vx/U*v/13,car.y/U+car.vy/U*v/13)){
   if(!stream.limiting){stream.slowdowns++;stream.record('slowdown',activeId,{distance,speed:v});stream.limiting=true;}
   input.throttle=0;input.brake=1;
  }else if(stream.limiting){
   const ahead=Math.max(2,v/10);
   if(distance>95||stream.edgeReady(car.x/U+car.vx/U*ahead,car.y/U+car.vy/U*ahead))stream.limiting=false;
   else if(v>3)input.throttle=0;
  }
  car.braking=!!input.brake;car.indicator=input.steer;
  elevation.sample(car,U);sample();traffic.step(car,stream,tick,env,+$('density').value);collisions.update(traffic.cars);P.planckBeginStep(tick,[car]);P.updateCar(car,input,surface,tick);elevation.applyGrade(car,U);P.planckStep();
  if(!elevation.afterStep(car,previous,U)){previous={...car.safePose};status('Unsupported edge — returned to the last safe position on this level.');}
  acc-=tick;
 }
 if(acc>=tick){missedSteps+=Math.floor(acc/tick);acc%=tick;}
 if(car&&!loading)stream.update(car,now);
 if(car&&scene?.world_cell&&Math.max(Math.abs(car.x/U),Math.abs(car.y/U))<185)stream.blocked=false;
 if(car&&!paused&&!loading&&scene.world_cell&&(Math.abs(car.x/U)>186||Math.abs(car.y/U)>186)&&!stream.edgeReady(car.x/U,car.y/U)){
  if(!stream.blocked){stream.blocked=true;stream.stops++;stream.record('boundary',activeId,{x:car.x/U,y:car.y/U});}
  car.x=Math.max(-186*U,Math.min(186*U,car.x));car.y=Math.max(-186*U,Math.min(186*U,car.y));
  car.vx=car.vy=car.speed=0;car.physics.vx=car.physics.vy=car.physics.r=0;
  const body=car.physics.planckBody;body.setTransform(window.planck.Vec2(car.x/30,car.y/30),car.angle);body.setLinearVelocity(window.planck.Vec2(0,0));body.setAngularVelocity(0);
  elevation.sample(car,U);car.safePose={x:car.x,y:car.y,angle:car.angle,surfaceId:car.surfaceId,z:car.z};previous={...car.safePose};
  $('stream-status').textContent=stream.boundaryStatus(car.x/U,car.y/U);
 }
 if(car&&!paused&&!loading&&!scene.world_cell&&(Math.abs(car.x/U)>85||Math.abs(car.y/U)>85)){
  try{spawn([Math.max(-78,Math.min(78,car.x/U)),Math.max(-78,Math.min(78,car.y/U))],car.surfaceId);status('Scene edge — returned to a safe position on this connected road.');}catch(e){status(e.message);if(!paused)togglePause();}
 }
 const dpr=Math.min(devicePixelRatio,2);
 if(C.width!==Math.round(innerWidth*dpr)||C.height!==Math.round(innerHeight*dpr)){C.width=Math.round(innerWidth*dpr);C.height=Math.round(innerHeight*dpr);}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#23333b';ctx.fillRect(0,0,innerWidth,innerHeight);
 const alpha=Math.min(1,acc/tick),pose=car&&previous?{x:previous.x+(car.x-previous.x)*alpha,y:previous.y+(car.y-previous.y)*alpha,
  angle:previous.angle+Math.atan2(Math.sin(car.angle-previous.angle),Math.cos(car.angle-previous.angle))*alpha}:car;
 zoom=Math.max(zoom+(+$('zoom').value-zoom)*(1-Math.exp(-elapsed/.13)),innerWidth/180,innerHeight/180);
 let cx=pose?pose.x/U:0,cy=pose?pose.y/U:0;
 if(scene?.world_cell){
  const bounds=stream.bounds(),halfWidth=innerWidth/zoom/2,halfHeight=innerHeight/zoom/2;
  const clampX=x=>Math.max(bounds.x0+halfWidth,Math.min(bounds.x1-halfWidth,x));
  const clampY=y=>Math.max(bounds.y0+halfHeight,Math.min(bounds.y1-halfHeight,y));
  const target={x:clampX(cx),y:clampY(cy)};
  if(!cameraPose)cameraPose=target;
  const blend=1-Math.exp(-elapsed/.15);
  cameraPose={x:clampX(cameraPose.x+(target.x-cameraPose.x)*blend),y:clampY(cameraPose.y+(target.y-cameraPose.y)*blend)};
  cx=cameraPose.x;cy=cameraPose.y;
 }else{cx=Math.max(-96+innerWidth/zoom/2,Math.min(96-innerWidth/zoom/2,cx));cy=Math.max(-96+innerHeight/zoom/2,Math.min(96-innerHeight/zoom/2,cy));}
 ctx.translate(innerWidth/2,innerHeight/2);ctx.scale(zoom,zoom);ctx.translate(-cx,-cy);
 const view={x0:cx-innerWidth/zoom/2,x1:cx+innerWidth/zoom/2,y0:cy-innerHeight/zoom/2,y1:cy+innerHeight/zoom/2};
 if(car)district?.requestView(view,car);district?.draw(ctx);if(car)stream.draw(ctx,'draw',car,view);parked?.draw(ctx);
 if(pose){
  env.shade(ctx,view);illuminate(view);traffic.draw(ctx,env,false);
  district.drawDecks(ctx,car,false);stream.draw(ctx,'drawDecks',car,false);
  if(elevation.surfaces.get(car.surfaceId)?.kind==='deck')traffic.draw(ctx,env,true);
  drawCar(pose);district.drawRails(ctx,car);stream.draw(ctx,'drawRails',car);
  district.drawDecks(ctx,car,true);stream.draw(ctx,'drawDecks',car,true);
  if(elevation.surfaces.get(car.surfaceId)?.kind!=='deck')traffic.draw(ctx,env,true);
  env.precipitation(ctx,C.width,C.height);
 }
 frames++;
 if(now-clock>500){
  fps=frames*1000/(now-clock);frames=0;clock=now;
  if(car){
   sample(true);const c=elevation.resolve(car.x/U,car.y/U,car.surfaceId),vz=(car.vx||0)*(c.gx||0)+(car.vy||0)*(c.gy||0);
   $('speed').textContent=Math.round(Math.hypot(car.vx||0,car.vy||0,vz)/U*3.6);
   $('position').textContent=position().map(n=>n.toFixed(5)).join(', ');
   $('gear').textContent=car.physics.dir<0?'R':Math.abs(car.speed)<10?'N':'D'+(car.gearbox?.state?.gear||1);
   const pin=window.earthLab.waypoint;
   if(pin){
    const {metres,bearing}=direct(position(),pin);
    const path=routeTo(window.earthLab,pin);
    $('navigation').textContent=path?(path.steps.length===1?'Destination · '+Math.round(path.metres)+' m':Math.round(path.steps[0].metres)+' m · '+path.steps[1].lane.road.name):'◆ '+(metres/1000).toFixed(2)+' km · '+bearing+'° direct';
   }else $('navigation').textContent='';
   $('notice').textContent=paused?'Paused · P to resume':stream.blocked?stream.boundaryStatus(car.x/U,car.y/U):stream.limiting?'Slowing for unverified road ahead':'';
   const free=stream.freeBytes;
   $('storage').textContent=free===undefined?'':(free/2**30).toFixed(1)+' GiB available'+(free<6*2**30?' · Low space. New areas need at least 3 GiB.':'');
   if(free<6*2**30&&!$('notice').textContent)$('notice').textContent='Low disk space · '+$('storage').textContent;
   $('perf').textContent=`${Math.round(fps)} fps · ${district.cache.size} tiles · ${paused?'paused':'free drive'} · scenery ${district.detailState.ready}/36${district.detailState.preview?' (map preview)':''}${district.detailState.error?' · details paused; Retry scenery in menu':''}`;
  }
 }
}
function togglePause(){paused=!paused;$('pause').textContent=paused?'Resume':'Pause';keys.clear();acc=0;previous=car?{x:car.x,y:car.y,angle:car.angle,surfaceId:car.surfaceId,z:car.z}:null;}
function recover(){try{spawn();}catch(e){status(e.message);}}
addEventListener('keydown',e=>{
 if(['INPUT','SELECT','BUTTON','TEXTAREA'].includes(e.target.tagName)||e.target.closest?.('.leaflet-container')||document.body.classList.contains('atlas'))return;
 if(e.code==='KeyL'&&!e.repeat&&['Police','Ambulance'].includes(car?.baseKind))car.emergency=!car.emergency;
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();keys.add(binding(e.code));
 if(!e.repeat&&binding(e.code)==='KeyR')recover();if(!e.repeat&&binding(e.code)==='KeyP')togglePause();
});
addEventListener('keyup',e=>keys.delete(binding(e.code)));addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>{keys.clear();if(document.hidden&&!paused){togglePause();autoPaused=true;}else if(!document.hidden&&autoPaused){togglePause();autoPaused=false;}last=performance.now();acc=0;});
for(const b of document.querySelectorAll('[data-key]')){b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);};b.onpointerup=b.onpointercancel=()=>keys.delete(b.dataset.key);}
$('pause').onclick=togglePause;$('recover').onclick=recover;$('vehicle').onchange=()=>{modelPreview();recover();if(car&&car.kind!==$('vehicle').value){$('vehicle').value=car.kind;modelPreview();}};
$('save').onclick=()=>{
 if(!car||loading)return;
 localStorage.earthDrive=JSON.stringify({id:activeId,frame:scene.world_cell.frame.id,x:car.x/U,y:car.y/U,surface:car.surfaceId,kind:car.kind,angle:car.angle});
 $('continue').disabled=false;status('Drive saved on this device.');
};
$('continue').disabled=!localStorage.earthDrive;
$('continue').onclick=async()=>{
 const saved=JSON.parse(localStorage.earthDrive||'null');if(!saved)return;
 try{
  let job=await json('/api/job?id='+encodeURIComponent(saved.id));
  if(!job.geometry_ready)throw Error('Saved area unavailable.');
  const current=(await json('/api/health')).renderer;
  if(job.renderer_freeze!==current){
   // Rebuild a fresh region from the old GPS position. Never attach a
   // previous renderer's tiles or replay a pose in another coordinate basis.
   const cell=job.world_cell;
   const compatible=cell.frame.projection==='oblique-mercator-sphere-v1'||cell.frame.fixture;
   const [lat,lon]=geo({world_cell:cell,origin:[job.lat,job.lon]},saved.x,saved.y);
   const request=compatible?{frame:cell.frame.id,x:cell.x,y:cell.y}:{lat,lon:(lon+540)%360-180};
   const epochAtStart=epoch;
   $('continue').disabled=true;
   try{
    status('Updating the saved area for this version…');
    job=await stream.request('/api/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
    const start=performance.now();
    while(!job.geometry_ready){
     if(job.status==='failed')throw Error(job.error||'Unable to rebuild saved area.');
     if(performance.now()-start>180000)throw Error('Saved area still preparing. Try Continue again shortly.');
     await new Promise(resolve=>setTimeout(resolve,750));
     if(epoch!==epochAtStart)return;
     job=await json('/api/job?id='+job.id);
    }
    if(epoch!==epochAtStart)return;
    saved.id=job.id;
    if(!compatible){saved.x=0;saved.y=0;saved.surface=null;}
   }finally{$('continue').disabled=false;}
  }
  $('vehicle').value=saved.kind;
  await window.earthLab.addSite(job);
  if(activeId!==saved.id)throw Error('Could not restore the drive.');
  spawn([saved.x,saved.y],saved.surface);if(Math.cos(saved.angle-car.angle)<0){car.angle+=Math.PI;car.physics.planckBody.setTransform(car.physics.planckBody.getPosition(),car.angle);previous.angle=car.angle;}if(paused)togglePause();$('hide-menu').click();
 }catch(e){status(e.message);}
};
$('visit').onclick=()=>{const s=sites.find(s=>s.id===$('presets').value);if(s)open(s.actual_lat,s.actual_lon,s.name);};
function addOption(s){let o=[...$('presets').options].find(o=>o.value===s.id);if(!o){o=document.createElement('option');o.value=s.id;$('presets').append(o);}o.textContent=s.name+(s.geometry_ready?'':' — '+s.status);o.disabled=!s.geometry_ready;}
$('presets').replaceChildren();sites.forEach(addOption);
let offset=sites.length;
$('older').hidden=offset<80;
$('older').onclick=async()=>{
 try{
  const next=await json('/api/sites?places=1&offset='+offset);
  for(const s of next)if(!sites.some(a=>a.id===s.id)){sites.push(s);addOption(s);}
  offset+=next.length;$('older').hidden=next.length<80;
 }catch(e){status(e.message);}
};
window.earthLab={get position(){return position();},env,traffic,get car(){return car;},get elevation(){return elevation;},get scene(){return scene;},get district(){return district;},get stream(){return stream;},spawn,nearest,open,
 forgetTrip(ids,frame){
  const retired=new Set(ids);
  for(let i=sites.length-1;i>=0;i--)if(retired.has(sites[i].id))sites.splice(i,1);
  for(const opt of [...$('presets').options])if(retired.has(opt.value))opt.remove();
  offset=0;
  const saved=JSON.parse(localStorage.earthDrive||'null');
  if(retired.has(saved?.id)||saved?.frame===frame){localStorage.removeItem('earthDrive');$('continue').disabled=true;}
 },
 async addSite(s){const old=sites.findIndex(d=>d.id===s.id);if(old<0)sites.push(s);else sites[old]=s;addOption(s);$('presets').value=s.id;await open(s.actual_lat,s.actual_lon,s.name);},
 get boundarySolids(){return scene?.boundary_solids||[];},
 get state(){return {loading,paused,fps,missedSteps,epoch,surface,drivers:traffic.cars.length,conditions:env.type,details:district?.detailState,streaming:stream.state,rendererFreeze:scene?.renderer_freeze,renderedTiles:district?.cache.size||0,
  parkedCars:parked?.cars.length||0,parkedDecodedBytes:parked?.decodedBytes||0,
  bridgePatches:district?.patches.size||0,decodedBytes:district?.decodedBytes||0,bridgeCount:scene?scene.surface_network.surfaces.filter(s=>s.kind==='deck').length:0,
  collisionFixtures:collisions?.fixtures||0,recoveries:elevation?.recoveries||0,activeSurface:car?.surfaceId,height:car?.z,grade:car?.grade,origin};}};
const preferred=new URLSearchParams(location.search).get('site'),first=sites.find(s=>s.id===preferred&&s.geometry_ready)||sites.find(s=>s.geometry_ready&&!s.world_cell?.frame.fixture&&!s.world_cell.x&&!s.world_cell.y)||sites.find(s=>s.geometry_ready&&!s.world_cell?.frame.fixture)||sites.find(s=>s.geometry_ready);
requestAnimationFrame(render);
if(preferred&&!sites.some(s=>s.id===preferred)){
 json('/api/job?id='+encodeURIComponent(preferred)).then(async entry=>{
  if(!entry.geometry_ready)throw Error('Saved area is not ready');
  if(first&&first.renderer_freeze!==entry.renderer_freeze){
   await window.earthLab.addSite(sites.find(s=>s.geometry_ready&&s.world_cell.frame.origin.join()===entry.world_cell.frame.origin.join())||first);
   status('Previous trip belongs to an older build. Opened an available area in this build.');return;
  }
  await window.earthLab.addSite(entry);
 }).catch(error=>status('Saved area unavailable: '+error.message+' — select another generated area.'));
}else if(first){$('presets').value=first.id;$('visit').click();}
else status('Search or select a map location to generate a bridge-aware scene.');
