import {projectLine} from './elevation.js';
import {pointAt} from './traffic.js';

// Search only the directed roads currently known to the player. A distant pin
// stays a compass bearing until a connected route can be verified.
export function routeTo(lab,pin){
 if(!lab?.car||!pin)return null;
 const {car,scene,stream,traffic}=lab;
 const unit=111319.490793,scale=unit*Math.cos(scene.world_cell.frame.origin[0]*Math.PI/180);
 const x=((pin.lon-scene.origin[1]+540)%360-180)*scale,y=(scene.origin[0]-pin.lat)*unit;
 if(Math.max(Math.abs(x),Math.abs(y))>190)return null;
 const lanes=[...traffic.graph.lanes.values()].filter(l=>l.road.width>car.visualWidth+.3);
 function nearest(x,y){
  let best=20,found=[];
  for(const l of lanes){
   const p=projectLine(l.points,x,y);
   if(p.distance>best+.01)continue;
   if(p.distance<best-.01){best=p.distance;found=[];}
   found.push({l,p});
  }
  return found;
 }
 const source=nearest(car.x/30,car.y/30),goal=new Map(nearest(x,y).map(({l,p})=>[l,p]));
 if(!goal.size)return null;
 const pending=source.map(({l,p})=>({l,d:0,station:p.station,via:[]}));
 const seen=new Set(),usable=new Set(lanes);
 while(pending.length){
  pending.sort((a,b)=>b.d-a.d);
  const {l,d,station,via}=pending.pop();
  if(seen.has(l))continue;
  seen.add(l);
  const finish=goal.get(l),last=finish&&finish.station>=station;
  const end=last?finish.station:l.length,points=[];
  for(let m=station;m<end+3;m+=3){
   const p=pointAt(l,Math.min(m,end));
   if(Math.max(Math.abs(p.x),Math.abs(p.y))>192||!stream.edgeReady(p.x,p.y)){points.length=0;break;}
   points.push([p.x,p.y]);
  }
  if(!points.length)continue;
  const step={lane:l,points,metres:end-station};
  if(last){
   const steps=[...via,step];
   return {metres:d+step.metres,steps,geo:steps.flatMap(s=>s.points.map(([x,y])=>[scene.origin[0]-y/unit,scene.origin[1]+x/scale]))};
  }
  for(const next of l.next)if(!seen.has(next)&&usable.has(next))pending.push({l:next,station:0,d:d+step.metres,via:[...via,step]});
 }
 return null;
}
