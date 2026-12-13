import {profiles} from './driving.js?v=13.1';
import {paintVehicle} from './fleet.js';
import {lightState} from './signals.js';
import {projectLine,profileAt} from './elevation.js';
import {containsPart} from './ground.js';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const models=['Hatch','Sedan','Compact','Estate','Executive','Sport','SUV','Taxi','Pickup','Van','Delivery','Hatch','Sedan','Compact','Hatch','Bus','Box','Coach','Police','Ambulance'];
function limit(tags){
 const value=parseFloat(tags.maxspeed);
 if(value>0)return clamp(value*(/mph/i.test(tags.maxspeed)?1.60934:1)/3.6,3,39);
 return ({motorway:29,trunk:21,primary:15,secondary:13,service:5,living_street:4})[tags.highway]||9;
}
export function pointAt(lane,station){
 let i=1;
 while(i<lane.lengths.length-1&&station>lane.lengths[i])i++;
 const a=lane.points[i-1],b=lane.points[i],d=Math.max(.0001,lane.lengths[i]-lane.lengths[i-1]);
 const x=(b[0]-a[0])/d,y=(b[1]-a[1])/d,u=clamp(station-lane.lengths[i-1],0,d);
 return {x:a[0]+x*u-y*lane.offset,y:a[1]+y*u+x*lane.offset,angle:Math.atan2(y,x)};
}
const graphs=new WeakMap();
export function preparedGraph(scene,side='auto'){
 const saved=graphs.get(scene);
 if(saved?.side===side)return saved.graph;
 const graph=network(scene,side);
 graphs.set(scene,{side,graph});
 return graph;
}
export function network(scene,side='auto'){
 const left=side==='auto'?scene.driving_left:side==='left';
 const lanes=new Map(),starts=new Map(),nodes=new Map();
 for(const r of scene.surface_network.surfaces){
  const t=r.source_tags||{};
  if(r.points.length<2||r.nodes.length<2||r.width<2.6||/^(no|private)$/.test(t.motor_vehicle||t.vehicle||t.access))continue;
  const forward=/^(yes|true|1)$/.test(t.oneway)||(!t.oneway&&(t.junction==='roundabout'||t.highway==='motorway'));
  const back=t.oneway==='-1';
  for(const sign of forward?[1]:back?[-1]:[1,-1]){
   const points=sign===1?r.points:[...r.points].reverse(),lengths=[0];
   for(let i=1;i<points.length;i++)lengths.push(lengths.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
   if(lengths.at(-1)<.25)continue;
   const lane={road:r,sign,id:r.id+'/'+sign,points,lengths,length:lengths.at(-1),limit:limit(t),tags:t,
    offset:forward||back||r.width<4.8?0:((t.driving_side?t.driving_side==='left':left)?-1:1)*Math.min(1.8,r.width/4),
    start:r.nodes[sign===1?0:r.nodes.length-1],end:r.nodes[sign===1?r.nodes.length-1:0],
    way:r.id.split('-')[1],controls:[]};
   if(!starts.has(lane.start))starts.set(lane.start,[]);
   starts.get(lane.start).push(lane);lanes.set(lane.id,lane);
   nodes.set(lane.end,points.at(-1));
   for(const c of scene.traffic_hardware||[]){
    if(Math.cos(c.heading-pointAt(lane,lane.length).angle)<.35)continue;
    const p=projectLine(points,...c.point);
    if(p.distance<r.width/2+2)lane.controls.push({...c,at:p.station});
   }
   if((scene.furniture||[]).some(f=>f.kind==='bus_stop'&&projectLine(points,...f.point).distance<r.width/2+4))lane.busStop=true;
  }
 }
 for(const lane of lanes.values()){
  const rules=(scene.turn_rules||[]).filter(rule=>rule.turn?.from===lane.way&&rule.turn.via===lane.end);
  lane.next=(starts.get(lane.end)||[]).filter(other=>{
   if(other.road===lane.road||!lane.road.connections.includes(other.road.id))return false;
   return rules.every(r=>r.tags.restriction?.startsWith('only_')?r.turn.to===other.way:r.turn.to!==other.way);
  });
 }
 return {lanes,nodes};
}
function allowed(lane,p){
 const t=lane.tags;
 return lane.road.width>p.visualWidth+.3&&!(p.visualLength>7&&(/service|living_street/.test(t.highway)||t.hgv==='no'))&&
  (!parseFloat(t.maxheight)||parseFloat(t.maxheight)>p.model.height)&&(!parseFloat(t.maxweight)||parseFloat(t.maxweight)*1000>=p.model.mass);
}
export class Traffic{
 constructor(){this.cars=[];this.serial=0;this.epoch=0;this.claims=new Map();this.seed=17421;this.spawnIn=0;}
 random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
 remove(v){this.world.destroyBody(v.body);this.cars.splice(this.cars.indexOf(v),1);}
 attach(scene,car,ox=0,oy=0){
  const world=car.physics.planckBody.getWorld();
  if(this.world!==world){
   this.world=world;this.cars=[];this.spawnIn=0;this.initial=true;this.claims.clear();
   world.on('pre-solve',contact=>{
    const a=contact.getFixtureA().getBody(),b=contact.getFixtureB().getBody();
    const A=a.getUserData()?.driver,B=b.getUserData()?.driver;
    if(!A&&!B)return;
    const v=A||B,other=A?b:a;
    if(other===car.physics.planckBody&&Math.abs(v.z-car.z)>Math.max(v.profile.model.height,car.model?.height||2))contact.setEnabled(false);
    if(A&&B&&Math.abs(A.z-B.z)>Math.max(A.profile.model.height,B.profile.model.height))contact.setEnabled(false);
   });
  }
  const choice=typeof document==='undefined'?'auto':document.getElementById('side').value;
  if(this.side!==choice){while(this.cars.length)this.remove(this.cars[0]);this.initial=true;this.spawnIn=0;}
  this.side=choice;
  this.scene=scene;this.graph=preparedGraph(scene,choice);
  this.pool=[...this.graph.lanes.values()].filter(l=>l.length>15);
  for(const v of [...this.cars]){
   v.x-=ox;v.y-=oy;
   // Context clipping can renumber a way. Match on the mapped way, level,
   // direction and nearest point instead of reusing its segment ordinal.
   let lane,best=8;
   for(const possible of this.graph.lanes.values()){
    if(possible.way!==v.lane.way||possible.sign!==v.lane.sign||possible.road.kind!==v.lane.road.kind)continue;
    const p=projectLine(possible.points,v.x,v.y);
    if(p.distance<best&&p.tx*Math.cos(v.angle)+p.ty*Math.sin(v.angle)>.25){best=p.distance;lane=possible;}
   }
   if(!lane){this.remove(v);continue;}
   v.lane=lane;v.next=null;
   v.body.setTransform(planck.Vec2(v.x,v.y),v.angle);
  }
 }
 spawn(car,stream,target){
  const x=car.x/30,y=car.y/30;
  if(!this.pool.length)return;
  for(let i=0;i<80&&this.cars.length<target;i++){
   const lane=this.pool[Math.floor(this.random()*this.pool.length)];
   const station=6+this.random()*(lane.length-12);
   const p=pointAt(lane,station),dist=Math.hypot(p.x-x,p.y-y);
   if(dist<(this.initial?14:105)||dist>172||!stream.edgeReady(p.x,p.y))continue;
   if(!lane.next.length&&lane.length-station<40)continue;
   const profile={...profiles[models[Math.floor(this.random()*models.length)]]};
   profile.emergency=['Police','Ambulance'].includes(profile.baseKind)&&this.random()<.35;
   if(!allowed(lane,profile)||this.cars.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<15))continue;
   if(this.scene.road_closures?.some(c=>c.parts.some(part=>containsPart([p.x,p.y],part))))continue;
   if(this.scene.parked_cars?.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<10))continue;
   if(lane.road.kind==='ground'&&!this.scene.roads.some(part=>containsPart([p.x,p.y],part)))continue;
   const body=this.world.createDynamicBody({position:planck.Vec2(p.x,p.y),angle:p.angle,bullet:true});
   const w=profile.visualWidth,l=profile.visualLength;
   body.createFixture(planck.Box(l*.49,w*.48),{density:profile.model.mass/1000/(w*l),friction:.5,restitution:.1});
   const v={...p,profile,body,station,lane,id:++this.serial,speed:Math.min(6,lane.limit),factor:.82+this.random()*.2,z:0,waiting:0};
   body.setUserData({driver:v});this.cars.push(v);
  }
  this.initial=false;
 }
 step(car,stream,dt,env,density){
  if(!this.world)return;
  this.epoch+=dt;
  if(!density){while(this.cars.length)this.remove(this.cars[0]);this.initial=true;return;}
  if(env.hour<5||env.hour>=23)density=Math.ceil(density*.55);
  else if(env.hour<7||env.hour>=20)density=Math.ceil(density*.78);
  this.spawnIn-=dt;
  if(this.spawnIn<=0){this.spawn(car,stream,density);this.spawnIn=.65;}
  for(const [key,c]of this.claims)if(c.until<this.epoch)this.claims.delete(key);
  const player={x:car.x/30,y:car.y/30,z:car.z,speed:Math.hypot(car.vx,car.vy)/30,profile:car};
  const all=[...this.cars,player];
  for(const v of [...this.cars]){
   const pos=v.body.getPosition();v.x=pos.x;v.y=pos.y;v.angle=v.body.getAngle();
   const distance=Math.hypot(v.x-player.x,v.y-player.y);
   if(distance>190||(distance>108&&(this.cars.length>density||v.waiting>5))){this.remove(v);continue;}
   const l=v.profile.visualLength;
   let lane=v.lane;
   const where=projectLine(lane.points,v.x,v.y);
   v.station=where.station;v.z=profileAt(lane.road,v.x,v.y).z;
   let remaining=lane.length-v.station;
   if(!v.next){
    const choices=lane.next.filter(q=>allowed(q,v.profile));
    v.next=choices[Math.floor(this.random()*choices.length)];
   }
   const next=v.next,look=clamp(2+v.speed*.43,3,11);
   const goal=next&&remaining<look?pointAt(next,look-remaining):pointAt(lane,v.station+look);
   const turn=wrap(goal.angle-v.angle);
   let target=lane.limit*(v.profile.emergency?1.12:v.factor)*(1-.28*env.wet-.42*env.snow)*(env.type==='fog'?.6:1);
   if(Math.abs(turn)>.43)target=Math.min(target,5);
   let gap=next?Infinity:remaining-1-l/2;
   if(!stream.edgeReady(goal.x,goal.y)||this.scene.road_closures?.some(c=>c.parts.some(part=>containsPart([goal.x,goal.y],part))))gap=0;
   for(const ctrl of lane.controls){
    const d=ctrl.at-v.station;
    if(d<0||d>48)continue;
    if(ctrl.kind==='signal'&&lightState(ctrl,this.epoch)!=='green'&&d>l*.4)gap=Math.min(gap,d-1-l/2);
    if(ctrl.kind==='stop'&&v.served!==ctrl.id){
     if(d<l/2+2&&v.speed<.35&&v.waiting>1)v.served=ctrl.id;
     else gap=Math.min(gap,d-.7-l/2);
    }
   }
   if(lane.busStop&&v.profile.baseKind==='Bus'&&v.served!==lane.id&&remaining>lane.length*.4){
    gap=Math.min(gap,remaining-lane.length*.5);
    if(v.waiting>3)v.served=lane.id;
   }
   const cs=Math.cos(v.angle),sn=Math.sin(v.angle);
   for(const o of all){
    if(o===v||Math.abs(v.z-o.z)>2.8)continue;
    const dx=o.x-v.x,dy=o.y-v.y,d=dx*cs+dy*sn,side=Math.abs(dy*cs-dx*sn);
    if(d>0&&d<45&&side<(o.profile.visualWidth+v.profile.visualWidth)*.52){
     const space=d-(l+o.profile.visualLength)/2;
     gap=Math.min(gap,space-1.6);
     target=Math.min(target,Math.max(0,(space-1.5)/1.4+o.speed*.4));
    }
    if(d<0&&d> -30&&side<4&&o.profile.emergency)target=Math.min(target,3);
   }
   if(next&&remaining<22&&(lane.next.length>1||lane.controls.some(c=>c.kind==='give_way')||next.tags.junction==='roundabout')){
    const yielding=lane.controls.some(c=>c.kind==='give_way')||next.tags.junction==='roundabout'&&lane.tags.junction!=='roundabout';
    // Keep an exit clear, and wait for conflicting vehicles before entering.
    const exit=pointAt(next,Math.min(next.length,l/2+3));
    const occupied=all.some(o=>o!==v&&Math.abs(v.z-o.z)<2.8&&
      (Math.hypot(o.x-exit.x,o.y-exit.y)<(l+o.profile.visualLength)*.45||
       yielding&&o.lane&&o.lane!==lane&&o.lane.end===lane.end&&o.speed>1&&
       (o.lane.length-o.station)/o.speed<3.2));
    if(occupied)gap=Math.min(gap,remaining-l/2-2);
    const lock=this.claims.get(lane.end);
    if(lock&&lock.id!==v.id)gap=Math.min(gap,remaining-l/2-2);
    else if(gap>remaining&&remaining<9)this.claims.set(lane.end,{id:v.id,until:this.epoch+Math.min(3,.8+l/Math.max(3,v.speed))});
   }
   target=Math.min(target,Math.sqrt(Math.max(0,gap)*6.5));
   v.brake=target<v.speed-.4;v.turn=Math.abs(turn)>.45?Math.sign(turn):0;
   v.speed=clamp(target,Math.max(0,v.speed-dt*6),v.speed+dt*(l>7?1.2:2.4));
   v.waiting=v.speed<.35?v.waiting+dt:0;
   const desired=Math.atan2(goal.y-v.y,goal.x-v.x);
   const rate=clamp(wrap(desired-v.angle)*4,-1.35,1.35);
   v.body.setAngularVelocity(rate);
   v.body.setLinearVelocity(planck.Vec2(cs*v.speed,sn*v.speed));
   if(next&&remaining<Math.max(1.4,Math.abs(lane.offset)+.7)){v.lane=next;v.next=null;v.served=null;}
  }
 }
 draw(ctx,env,deck){
  for(const v of this.cars){
   if((v.lane.road.kind==='deck')!==deck)continue;
   ctx.save();ctx.translate(v.x,v.y);ctx.rotate(v.angle+Math.PI/2);
   paintVehicle(ctx,v.profile,v.brake,false,env.elapsed*1000,env.night,v.turn,env.wet*Math.min(1,v.speed/18));ctx.restore();
  }
 }
}
