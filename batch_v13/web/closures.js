import {containsPart} from './ground.js';
const indices=new WeakMap();
function index(scene){
 if(indices.has(scene))return indices.get(scene);
 const grid=new Map();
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
  }
 }
 const result={grid};indices.set(scene,result);return result;
}
export function closureAt(scene,x,y){
 if(!scene.road_closures?.length)return;
 if(Math.max(Math.abs(x),Math.abs(y))>300)return scene.road_closures.find(c=>c.parts.some(p=>containsPart([x,y],p)));
 const items=index(scene).grid.get(Math.floor(x/32)*64+Math.floor(y/32));
 if(items)for(const {closure,part,l,r,t,b} of items)
  if(x>=l&&x<=r&&y>=t&&y<=b&&containsPart([x,y],part))return closure;
}
export function closureSummary(scene){
 const local=(scene.road_closures||[]).filter(c=>c.visible_in_cell);
 return local.length?`${local.length} road section(s) omitted from traffic. Free drive follows the available terrain. `+[...new Set(local.map(c=>c.reason))].join('; '):'';
}
