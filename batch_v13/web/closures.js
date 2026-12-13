import {containsPart} from './ground.js';
const indices=new WeakMap();
function index(scene){
 if(indices.has(scene))return indices.get(scene);
 const grid=new Map(),visible=[];
 for(const closure of scene.road_closures||[]){
  for(const part of closure.parts){
   let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
   for(const [x,y] of part[0]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
   const item={closure,part,l,r,t,b};
   for(let i=Math.floor(Math.max(-300,l)/32);i<=Math.floor(Math.min(300,r)/32);i++)
    for(let j=Math.floor(Math.max(-300,t)/32);j<=Math.floor(Math.min(300,b)/32);j++){
     const k=i*64+j;
     if(!grid.has(k))grid.set(k,[]);
     grid.get(k).push(item);
    }
   if(l<=192&&r>=-192&&t<=192&&b>=-192)visible.push(item);
  }
 }
 const result={grid,visible};indices.set(scene,result);return result;
}
export function closureAt(scene,x,y){
 if(!scene.road_closures?.length)return;
 if(Math.max(Math.abs(x),Math.abs(y))>300)return scene.road_closures.find(c=>c.parts.some(p=>containsPart([x,y],p)));
 const items=index(scene).grid.get(Math.floor(x/32)*64+Math.floor(y/32));
 if(items)for(const {closure,part,l,r,t,b} of items)
  if(x>=l&&x<=r&&y>=t&&y<=b&&containsPart([x,y],part))return closure;
}
export function drawClosures(ctx,scene){
 ctx.save();ctx.beginPath();ctx.rect(-192,-192,384,384);ctx.clip();
 for(const item of index(scene).visible){
  if(!item.path){
   const {l,r,t,b,part}=item;
   const path=item.path=new Path2D(),hatch=item.hatch=new Path2D();
   for(const ring of part){ring.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();}
   const top=Math.max(-192,t),bottom=Math.min(192,b);
   for(let d=Math.floor((Math.max(-192,l)-bottom)/3)*3;d<=Math.min(192,r)-top;d+=3){
    hatch.moveTo(d+top,top);hatch.lineTo(d+bottom,bottom);
   }
  }
  ctx.save();ctx.fillStyle='rgba(225,55,45,.38)';ctx.fill(item.path,'evenodd');
  ctx.strokeStyle='#ffca61';ctx.lineWidth=.22;ctx.stroke(item.path);ctx.clip(item.path,'evenodd');
  ctx.strokeStyle='rgba(255,235,180,.85)';ctx.lineWidth=.3;ctx.stroke(item.hatch);ctx.restore();
 }ctx.restore();
}
export function closureSummary(scene){
 const local=(scene.road_closures||[]).filter(c=>c.visible_in_cell);
 return local.length?`${local.length} closed road section(s). Red/yellow hatching marks unavailable routes; these are generation limits, not mapped barriers. `+[...new Set(local.map(c=>c.reason))].join('; '):'';
}
