import {profiles} from './driving.js?v=13.1';
import {paintVehicle} from './fleet.js';
import {lightState} from './signals.js';
import {projectLine,profileAt} from './elevation.js';
import {closureAt} from './closures.js';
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
// Limit hardware matches to the local road envelope before projecting.
function hardware(scene){
 const grid=new Map();
 for(const item of [...scene.traffic_hardware||[],...(scene.furniture||[]).filter(f=>f.kind==='bus_stop')]){
  const [x,y]=item.point,key=Math.floor(x/32)+','+Math.floor(y/32);
  if(!grid.has(key))grid.set(key,[]);
  grid.get(key).push(item);
 }
 return road=>{
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const [x,y] of road.points){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
  const margin=road.width/2+4,items=[];
  for(let i=Math.floor((x0-margin)/32);i<=Math.floor((x1+margin)/32);i++)
   for(let j=Math.floor((y0-margin)/32);j<=Math.floor((y1+margin)/32);j++){
    const found=grid.get(i+','+j);if(found)items.push(...found);
   }
  return items;
 };
}
export function blockedAt(scene,x,y){
 return !!closureAt(scene,x,y);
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
 const lanes=new Map(),starts=new Map(),nodes=new Map(),nearby=hardware(scene),incoming=new Map();
 for(const r of scene.surface_network.surfaces){
  const t=r.source_tags||{};
  if(r.points.length<2||r.nodes.length<2||r.width<2.6||/^(no|private)$/.test(t.motor_vehicle||t.vehicle||t.access))continue;
  const forward=/^(yes|true|1)$/.test(t.oneway)||(!t.oneway&&(t.junction==='roundabout'||t.highway==='motorway'));
  const back=t.oneway==='-1';
  const equipment=nearby(r);
  for(const sign of forward?[1]:back?[-1]:[1,-1]){
   const points=sign===1?r.points:[...r.points].reverse(),lengths=[0];
   for(let i=1;i<points.length;i++)lengths.push(lengths.at(-1)+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
   if(lengths.at(-1)<.25)continue;
   const one=forward||back,hand=(t.driving_side?t.driving_side==='left':left)?-1:1;
   const dir=sign>0?'forward':'backward';
   const total=Number(t.lanes)||1;
   const count=Number(t['lanes:'+dir])||(one?total:total%2===0?total/2:1);
   const usable=one?r.width:r.width/2;
   const n=Math.max(1,Math.min(5,Math.floor(count),Math.floor(usable/2.75)));
   const turns=String(t['turn:lanes:'+dir]||(one?t['turn:lanes']:'')||'').split('|');
   const start=r.nodes[sign===1?0:r.nodes.length-1],end=r.nodes[sign===1?r.nodes.length-1:0];
   const controls=[],stops=[];
   for(const c of equipment){
    const p=projectLine(points,...c.point);
    if(c.kind==='bus_stop'){
     if(p.distance<r.width/2+4&&hand*((c.point[1]-p.y)*p.tx-(c.point[0]-p.x)*p.ty)>0)stops.push(p.station);
    }else if(p.distance<r.width/2+2&&Math.cos(c.heading-Math.atan2(p.ty,p.tx))>=.35)controls.push({...c,at:p.station});
   }
   if(!incoming.has(end))incoming.set(end,new Set());
   incoming.get(end).add(r.id);
   for(let index=0;index<n;index++){
    const offset=n===1?(one||r.width<4.8?0:hand*Math.min(1.8,r.width/4)):
     (one?-usable/2:hand<0?-usable:0)+(index+.5)*usable/n;
    const lane={road:r,sign,index,count:n,id:r.id+'/'+sign+(index?'/'+index:''),points,lengths,length:lengths.at(-1),limit:limit(t),tags:t,
     offset,start,end,way:r.id.split('-')[1],controls,stops:index===(hand<0?0:n-1)?stops:[],
     turns:turns.length===n?turns[index].split(';'):[]};
    if(!starts.has(start))starts.set(start,[]);
    starts.get(start).push(lane);lanes.set(lane.id,lane);nodes.set(end,points.at(-1));
   }
  }
 }
 for(const lane of lanes.values()){
  const rules=(scene.turn_rules||[]).filter(rule=>rule.turn?.from===lane.way&&rule.turn.via===lane.end);
  lane.intersection=incoming.get(lane.end).size>2;
  const exitAngle=pointAt(lane,lane.length).angle;
  lane.next=(starts.get(lane.end)||[]).filter(other=>{
   if(other.road===lane.road||!lane.road.connections.includes(other.road.id))return false;
   const delta=wrap(pointAt(other,0).angle-exitAngle);
   const direction=Math.abs(delta)<.52?'through':delta<0?'left':'right';
   if(lane.turns.some(t=>/^(left|right|through)$/.test(t))&&!lane.turns.some(t=>t.endsWith(direction)))return false;
   // Continue in the matching lane. Pick a legal exit lane at splits.
   const index=Math.min(other.count-1,Math.floor((lane.index+.5)*other.count/lane.count));
   if(other.index!==index)return false;
   return rules.every(r=>r.tags.restriction?.startsWith('only_')?r.turn.to===other.way:r.turn.to!==other.way);
  });
 }
 return {lanes,nodes};
}
export function allowed(lane,p,localDriver=true){
 const t=lane.tags,model=p.model||{};
 // Keep through coaches and freight on suitable routes. Local buses may
 // serve mapped residential stops, subject to the same dimensional limits.
 if(localDriver&&p.visualLength>8&&t.highway==='residential'&&lane.road.width<8&&
    !(p.baseKind==='Bus'&&(lane.stops.length||/^(yes|designated)$/.test(t.bus)))&&t.hgv!=='designated')return false;
 return lane.road.width>p.visualWidth+.3&&(!parseFloat(t.maxwidth)||parseFloat(t.maxwidth)>p.visualWidth)&&(!parseFloat(t.maxlength)||parseFloat(t.maxlength)>p.visualLength)&&!(p.visualLength>7&&(/service|living_street/.test(t.highway)||t.hgv==='no'))&&
  (!parseFloat(t.maxheight)||parseFloat(t.maxheight)>model.height)&&(!parseFloat(t.maxweight)||parseFloat(t.maxweight)*1000>=model.mass);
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
    if(possible.index!==v.lane.index||possible.way!==v.lane.way||possible.sign!==v.lane.sign||possible.road.kind!==v.lane.road.kind)continue;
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
   if(!allowed(lane,profile)||!lane.next.some(next=>allowed(next,profile))||this.cars.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<15))continue;
   if([-1,0,1].some(sign=>{
    const q=pointAt(lane,station+sign*profile.visualLength/2);
    return blockedAt(this.scene,q.x,q.y);
   }))continue;
   if(this.scene.parked_cars?.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<10))continue;
   if(lane.road.kind==='ground'&&!this.scene.roads.some(part=>containsPart([p.x,p.y],part)))continue;
   const body=this.world.createDynamicBody({position:planck.Vec2(p.x,p.y),angle:p.angle,bullet:true});
   const w=profile.visualWidth,l=profile.visualLength;
   body.createFixture(planck.Box(l*.49,w*.48),{density:profile.model.mass/1000/(w*l),friction:.5,restitution:.1});
   const v={...p,profile,body,station,lane,id:++this.serial,speed:Math.min(6,lane.limit),factor:.82+this.random()*.2,z:profileAt(lane.road,p.x,p.y).z,waiting:0};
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
    const onward=choices.filter(q=>q.next.some(r=>allowed(r,v.profile)));
    const exits=onward.length?onward:choices;
    const straight=exits.filter(q=>Math.abs(wrap(pointAt(q,0).angle-pointAt(lane,lane.length).angle))<.42);
    const pool=straight.length&&this.random()<.66?straight:exits;
    v.next=pool[Math.floor(this.random()*pool.length)];
   }
   const next=v.next,look=clamp(l*.53+v.speed*.48,3.2,12);
   const goal=next&&remaining<look?pointAt(next,look-remaining):pointAt(lane,v.station+look);
   const turn=wrap(goal.angle-v.angle);
   let target=lane.limit*(v.profile.emergency?1.12:v.factor)*(1-.28*env.wet-.42*env.snow)*(env.type==='fog'?.6:1);
   if(Math.abs(turn)>.43)target=Math.min(target,5);
   let gap=next?Infinity:remaining-1-l/2;
   if(!stream.edgeReady(goal.x,goal.y)||blockedAt(this.scene,goal.x,goal.y))gap=0;
   for(const ctrl of lane.controls){
    const d=ctrl.at-v.station;
    if(d<0||d>48)continue;
    if(ctrl.kind==='signal'&&d>l*.4){
     const phase=lightState(ctrl,this.epoch);
     // Don't demand emergency braking from a vehicle committed on amber.
     if(phase==='red'||phase==='amber'&&d-l/2>v.speed*.45+v.speed*v.speed/7)gap=Math.min(gap,d-1-l/2);
    }
    if(ctrl.kind==='stop'&&v.served!==ctrl.id){
     if(d<l/2+2&&v.speed<.35&&v.waiting>1)v.served=ctrl.id;
     else gap=Math.min(gap,d-.7-l/2);
    }
   }
   if(v.profile.baseKind==='Bus')for(const at of lane.stops){
    const d=at-v.station;
    if(d<-.6||d>52||v.lastStop===lane.id+':'+at)continue;
    if(d<1&&v.waiting>3)v.lastStop=lane.id+':'+at;
    else gap=Math.min(gap,d);
   }
   const cs=Math.cos(v.angle),sn=Math.sin(v.angle);
   // Track actual forward motion after contact instead of applying the
   // cruising velocity again against a stopped vehicle or a wall.
   const velocity=v.body.getLinearVelocity();
   const forward=velocity.x*cs+velocity.y*sn;
   v.speed=Math.max(0,Math.min(v.speed,forward+.12));
   let rearClear=true,opposing=false,leading=false;
   for(const o of all){
    if(o===v||Math.abs(v.z-o.z)>2.8)continue;
    const dx=o.x-v.x,dy=o.y-v.y,d=dx*cs+dy*sn,side=Math.abs(dy*cs-dx*sn);
    const halfLength=(l+o.profile.visualLength)/2;
    if(d<0&&-d<halfLength+5&&side<(o.profile.visualWidth+v.profile.visualWidth)*.65)rearClear=false;
    if(d>0&&d<halfLength+3&&side<(o.profile.visualWidth+v.profile.visualWidth)*.64){
     if(Math.cos((o.lane?o.angle:car.angle)-v.angle)<-.3)opposing=true;
     else leading=true;
    }
    if(d>0&&d<Math.max(45,v.speed*3)&&side<(o.profile.visualWidth+v.profile.visualWidth)*.52){
     const space=d-(l+o.profile.visualLength)/2;
     gap=Math.min(gap,space-1.6);
     const along=o.lane?o.speed*Math.max(0,Math.cos(o.angle-v.angle)):Math.max(0,(car.vx*cs+car.vy*sn)/30);
     const headway=(l>7?1.8:1.35)+env.wet*.55+env.snow;
     const desired=1.6+headway*v.speed+Math.max(0,v.speed*(v.speed-along)/7);
     target=Math.min(target,Math.max(0,v.speed+(space-desired)/headway));
    }
    if(d<0&&d> -30&&side<4&&o.profile.emergency)target=Math.min(target,3);
   }
   if(v.waiting>2.5&&opposing&&!leading&&rearClear&&this.epoch>(v.yieldUntil||0)){
    // Back up only inside this lane, with a clear, supported escape.
    const back=pointAt(lane,v.station-l/2-3);
    if(v.station>l/2+3&&stream.edgeReady(back.x,back.y)&&!blockedAt(this.scene,back.x,back.y)){
     v.reverseUntil=this.epoch+1.6;v.yieldUntil=this.epoch+7;
    }
   }
   if(this.epoch<v.reverseUntil&&rearClear){
    v.body.setLinearVelocity(planck.Vec2(-cs*1.35,-sn*1.35));
    v.body.setAngularVelocity(0);v.brake=true;v.speed=0;continue;
   }
   if(!rearClear)v.reverseUntil=0;
   if(next&&remaining<Math.max(22,v.speed*v.speed/7+8)&&(lane.intersection||lane.next.length>1||lane.controls.some(c=>c.kind==='give_way')||next.tags.junction==='roundabout')){
    const yielding=lane.controls.some(c=>c.kind==='give_way')||next.tags.junction==='roundabout'&&lane.tags.junction!=='roundabout';
    // Keep an exit clear, and wait for conflicting vehicles before entering.
    const exit=pointAt(next,Math.min(next.length,l/2+3));
    const occupied=all.some(o=>o!==v&&Math.abs(v.z-o.z)<2.8&&
      (Math.hypot(o.x-exit.x,o.y-exit.y)<(l+o.profile.visualLength)*.45||
       yielding&&o.lane&&o.lane!==lane&&o.lane.end===lane.end&&o.speed>1&&
       (o.lane.length-o.station)/o.speed<3.2));
    if(!occupied&&next.road.width<5.4&&all.some(o=>o!==v&&o.lane?.road===next.road&&o.lane.sign!==next.sign&&Math.abs(o.z-v.z)<2.8))
     gap=Math.min(gap,remaining-l/2-2);
    if(occupied)gap=Math.min(gap,remaining-l/2-2);
    const lock=this.claims.get(lane.end);
    if(lock&&lock.id!==v.id)gap=Math.min(gap,remaining-l/2-2);
    else if(gap>remaining&&remaining<Math.max(9,v.speed*1.35))this.claims.set(lane.end,{id:v.id,until:this.epoch+Math.min(3,.8+l/Math.max(3,v.speed))});
   }
   target=Math.min(target,Math.sqrt(Math.max(0,gap)*6.5));
   v.brake=target<v.speed-.4;v.turn=Math.abs(turn)>.45?Math.sign(turn):0;
   v.speed=clamp(target,Math.max(0,v.speed-dt*6),v.speed+dt*(l>7?1.2:2.4));
   v.waiting=v.speed<.35?v.waiting+dt:0;
   const desired=Math.atan2(goal.y-v.y,goal.x-v.x);
   const rate=clamp(wrap(desired-v.angle)*4,-1.35,1.35);
   v.body.setAngularVelocity(clamp(rate,-v.speed*1.9/l,v.speed*1.9/l));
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
