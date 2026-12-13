import {geo,local as locationIn} from './projection.js';
import {projectLine} from './elevation.js';
import {pointAt,preparedGraph,allowed,blockedAt} from './traffic.js';

// Search only the directed roads currently known to the player. A distant pin
// stays a compass bearing until a connected route can be verified.
export function routeTo(lab,pin){
 if(!lab?.car||!pin)return null;
 const {car,scene,stream,traffic}=lab;
 const [x,y]=locationIn(scene,pin.lat,pin.lon);
 const here=scene.world_cell;
 const cellAt=(x,y)=>[Math.floor((x+192)/384),Math.floor((y+192)/384)];
 const regions=new Map();
 function region(dx,dy){
  const key=dx+','+dy;
  if(regions.has(key))return regions.get(key);
  const local=!dx&&!dy;
  const entry=local?stream.active:stream.entries?.get([here.x+dx,here.y+dy].join(','));
  if(!local&&(!entry?.scene||!stream.connected(entry)))return null;
  const graph=local?traffic.graph:preparedGraph(entry.scene,traffic.side);
  const lanes=[...graph.lanes.values()].filter(l=>allowed(l,car,false));
  const r={dx,dy,ox:dx*384,oy:dy*384,lanes,entry};
  regions.set(key,r);return r;
 }
 const start=region(0,0),target=region(...cellAt(x,y));
 if(!target)return null;
 function nearest(x,y,r){
  x-=r.ox;y-=r.oy;
  let best=20,found=[];
  for(const l of r.lanes){
   const p=projectLine(l.points,x,y);
   if(p.distance>best+.01)continue;
   if(p.distance<best-.01){best=p.distance;found=[];}
   found.push({l,p});
  }
  return found;
 }
 const source=nearest(car.x/30,car.y/30,start);
 const goal=new Map(nearest(x,y,target).map(({l,p})=>[l,p]));
 if(!goal.size)return null;
 const pending=source.map(({l,p})=>({l,d:0,station:p.station,via:[],r:start}));
 const seen=new Set();
 while(pending.length){
  pending.sort((a,b)=>b.d-a.d);
  const {l,d,station,via,r}=pending.pop();
  if(seen.has(l))continue;
  seen.add(l);
  const finish=goal.get(l),last=finish&&finish.station>=station;
  const end=last?finish.station:l.length,points=[];
  let crossing;
  for(let m=station;m<end+3;m+=3){
   const p=pointAt(l,Math.min(m,end)),px=p.x+r.ox,py=p.y+r.oy;
   if(blockedAt(r.entry?.scene||scene,p.x,p.y)){points.length=0;break;}
   if(Math.max(Math.abs(p.x),Math.abs(p.y))>192){
    const dest=region(...cellAt(px,py)),key=dest?.entry&&stream.key(dest.entry.scene.world_cell);
    if(!dest||!r.entry?.edges.has(key)){points.length=0;break;}
    const candidates=dest.lanes.filter(other=>other.index===l.index&&other.way===l.way&&other.sign===l.sign&&other.road.kind===l.road.kind);
    let best=3;
    for(const other of candidates){
     const q=projectLine(other.points,px-dest.ox,py-dest.oy);
     if(q.distance<best&&Math.cos(p.angle)*q.tx+Math.sin(p.angle)*q.ty>.75){
      best=q.distance;crossing={l:other,station:q.station,r:dest,at:Math.min(m,end)};
     }
    }
    if(!crossing){points.length=0;break;}
    points.push([px,py]);break;
   }
   if(r===start&&!stream.edgeReady(p.x,p.y)){points.length=0;break;}
   points.push([px,py]);
  }
  if(!points.length)continue;
  const step={lane:l,points,metres:(crossing?.at??end)-station};
  const onward={via:[...via,step],d:d+step.metres};
  if(crossing){pending.push({...onward,...crossing});continue;}
  if(last){
   const steps=onward.via;
   return {metres:onward.d,steps,geo:steps.flatMap(s=>s.points.map(([x,y])=>{const [lat,lon]=geo(scene,x,y);return [lat,lon+360*Math.round((scene.origin[1]-lon)/360)];}))};
  }
  for(const next of l.next)if(!seen.has(next)&&allowed(next,car,false))pending.push({...onward,l:next,station:0,r});
 }
 return null;
}
