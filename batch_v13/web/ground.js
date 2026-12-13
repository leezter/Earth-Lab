// Geometry arrays belong to immutable accepted scenes. Only edges that
// straddle the query latitude can change the even/odd crossing count.
const bands=new WeakMap();
function inside([x,y],ring){
 let row=null;
 if(ring.length>48){
  let index=bands.get(ring);
  if(!index){
   index=new Map();
   for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i][1],b=ring[j][1];
    if(a===b)continue;
    for(let k=Math.floor(Math.min(a,b)/12);k<=Math.floor(Math.max(a,b)/12);k++){
     if(!index.has(k))index.set(k,[]);
     index.get(k).push(i);
    }
   }
   bands.set(ring,index);
  }
  row=index.get(Math.floor(y/12));if(!row)return false;
 }
 let v=false;
 for(let k=0;k<(row||ring).length;k++){
  const i=row?row[k]:k,a=ring[i],b=ring[i?i-1:ring.length-1];
  if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])v=!v;
 }
 return v;
}
export function containsPart(point,part){
 if(!inside(point,part[0]))return false;
 for(let i=1;i<part.length;i++)if(inside(point,part[i]))return false;
 return true;
}
export function siteGroundAt(scene,x,y){
 for(const [key,parts]of Object.entries(scene?.site_surfaces||{})){
  if(!parts.some(part=>containsPart([x,y],part)))continue;
  const family=scene.site_report.materials[key].family;
  const grip=['compacted','gravel'].includes(family)?'gravel':['earth','sand','grass'].includes(family)?'dirt':family==='asphalt'?'asphalt':'concrete';
  return {family,grip};
 }
 return null;
}
