import {profileAt} from './elevation.js';
function parts(ctx,polygons,color){
 ctx.fillStyle=color;
 for(const polygon of polygons||[]){ctx.beginPath();for(const ring of polygon){ring.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();}ctx.fill('evenodd');}
}
const colors={asphalt:'#44484a',concrete:'#99988d',sett:'#777970',cobble:'#777970',paving_blocks:'#9c9079',gravel:'#9b9788',earth:'#786447',grass:'#658052',sand:'#c0ad82'};
const cover={landcover_forest:'#4e6847',landcover_grass:'#758665',landcover_crop:'#9c956a',landcover_bare:'#a59b87',landcover_shrub:'#738067',landcover_wetland:'#617b70',landcover_snow:'#dddeda'};
const textures=new Map();
const materials=['asphalt_02','roof_slates_02','clay_roof_tiles_02','concrete_pavement','cobblestone_floor_03','aerial_grass_rock','brown_mud_dry','forest_floor','gravel_floor','corrugated_iron','dry_ground_rocks'];
let revision=0;
if(typeof Image!=='undefined')for(const name of materials){
 const im=new Image();im.onload=()=>{textures.set(name,im);revision++;};im.src='fleet/'+name+'.jpg';
}
function texture(ctx,polys,name,scale,opacity){
 const image=textures.get(name);if(!image||!polys?.length)return;
 const pattern=ctx.createPattern(image,'repeat');
 pattern.setTransform(new DOMMatrix().scale(scale/256));
 ctx.save();ctx.globalAlpha=opacity;parts(ctx,polys,pattern);ctx.restore();
}
function strokes(ctx,lines,tint,width){
 ctx.strokeStyle=tint;ctx.lineWidth=width;ctx.beginPath();
 for(const line of lines||[]){if(!line.length)continue;ctx.moveTo(...line[0]);for(let i=1;i<line.length;i++)ctx.lineTo(...line[i]);}
 ctx.stroke();
}
let painter,sequence=0;
const scheduled=new Map();
// Draw a new scene once, away from the driving thread. The synchronous path
// below remains usable when module workers or transferable bitmaps fail.
function prepare(view){
 if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||typeof document==='undefined')return Promise.resolve();
 return new Promise(resolve=>{
  const id=++sequence;
  const finish=image=>{
   clearTimeout(timer);scheduled.delete(id);
   if(view.disposed)image?.close();
   else if(image){view.image=image;view.transferred=true;}
   resolve();
  };
  const timer=setTimeout(()=>finish(null),6000);
  scheduled.set(id,finish);
  try{
   if(!painter){
    painter=new Worker(new URL('./scenery-worker.js',import.meta.url),{type:'module'});
    painter.onmessage=({data})=>{
     const done=scheduled.get(data.id);
     if(done)done(data.image);else data.image?.close();
    };
    painter.onerror=()=>{
     painter.terminate();painter=null;
     for(const done of scheduled.values())done(null);
    };
   }
   const scene={...view.scene};
   // Ground drawing has no need for the collision and height graphs.
   for(const k of ['surface_network','terrain','bridge_report','parked_cars','traffic_hardware','road_closures'])delete scene[k];
   painter.postMessage({id,scene});
  }catch{finish(null);}
 });
}
export async function workerTextures(){
 await Promise.allSettled(materials.map(async name=>{
  const response=await fetch(new URL('./fleet/'+name+'.jpg',import.meta.url));
  if(response.ok)textures.set(name,await createImageBitmap(await response.blob()));
 }));
}
export class Preview {
 constructor(scene){this.scene=scene;this.overheadIds=new Set((scene.bridge_overheads||[]).map(r=>r.building_id));this.ready=prepare(this);}
 ground(ctx){
  if(this.image&&!this.transferred&&revision!==this.revision)this.release();
  if(this.image){ctx.drawImage(this.image,-192,-192,384,384);return;}
  if(typeof document!=='undefined'){
   const image=document.createElement('canvas');image.width=image.height=3072;
   const paint=image.getContext('2d');paint.scale(8,8);paint.translate(192,192);
   this.paint(paint);this.revision=revision;this.image=image;ctx.drawImage(image,-192,-192,384,384);return;
  }
  this.paint(ctx);
 }
 release(){
  if(!this.image)return;
  if(this.transferred)this.image.close();else this.image.width=this.image.height=0;
  this.image=null;
 }
 dispose(){this.disposed=true;this.release();}
 paint(ctx){
  const s=this.scene;
  ctx.save();ctx.beginPath();ctx.rect(-192,-192,384,384);ctx.clip();
  const floor=[[[[-192,-192],[192,-192],[192,192],[-192,192]]]];
  parts(ctx,floor,'#99967d');texture(ctx,floor,'brown_mud_dry',24,.38);
  for(const [k,p]of Object.entries(s.landcover||{})){
   parts(ctx,p,cover[k]||'#7c8b69');
   texture(ctx,p,k.includes('forest')?'forest_floor':'aerial_grass_rock',16,.48);
  }
  for(const p of [s.green,s.gardens]){parts(ctx,p,'#758856');texture(ctx,p,'aerial_grass_rock',12,.6);}
  parts(ctx,s.water,'#386e7b');parts(ctx,s.pavements,'#bdb8a8');
  texture(ctx,s.pavements,'concrete_pavement',4,.53);
  for(const p of [s.site_surfaces,s.parking_surfaces,s.surfaces]){
   for(const [family,polys]of Object.entries(p||{})){
    parts(ctx,polys,colors[family]||'#929189');
    texture(ctx,polys,family==='asphalt'?'asphalt_02':/sett|cobble/.test(family)?'cobblestone_floor_03':family==='gravel'?'gravel_floor':'concrete_pavement',family==='asphalt'?8:4,.53);
   }
  }
  strokes(ctx,s.kerbs,'#27272aba',.32);strokes(ctx,s.kerbs,'#dedace',.135);
  for(const [family,p]of Object.entries(s.road_paint||{}))parts(ctx,p,family==='yellow'?'#ffcd58':'#f1efe3');
  parts(ctx,s.parking_paint,'#e1decb');parts(ctx,s.mobility_paint,'#eee8d1');
  for(const b of s.boundaries||[])strokes(ctx,[b.points],b.kind==='hedge'?'#415934':'#61574c',Math.max(.25,b.width));
  for(const f of s.furniture||[]){ctx.fillStyle='#484441';ctx.fillRect(f.point[0]-.2,f.point[1]-.2,.4,.4);}
  for(const b of s.buildings||[])if(!this.overheadIds.has(b.id)){
   const h=Math.min(2,(b.height||10)*.09);ctx.save();ctx.translate(h,h);parts(ctx,b.parts,'#14212466');ctx.restore();
  }
  for(const b of s.buildings||[])if(!this.overheadIds.has(b.id)){
   const seed=b.seed||0,bounds=b.bounds||[0,0,0,0];
   const large=(bounds[2]-bounds[0])*(bounds[3]-bounds[1])>950;
   const roof=large||b.roof==='flat'?'corrugated_iron':/tile|clay/.test(b.material)||seed%6===0?'clay_roof_tiles_02':'roof_slates_02';
   const tone=roof==='corrugated_iron'?'#b4b1a6':roof==='clay_roof_tiles_02'?'#9f634c':['#524e51','#575c61','#777571','#686b68'][seed%4];
   parts(ctx,b.parts,/^#[0-9a-f]{6}$/i.test(b.color||'')?b.color:tone);
   texture(ctx,b.parts,roof,roof==='corrugated_iron'?8:4,.46);
   for(const poly of b.parts){
    strokes(ctx,poly,'#25272a9c',.23);
    if(b.roof!=='flat'&&!large){
     ctx.save();ctx.beginPath();for(const ring of poly){ctx.moveTo(...ring[0]);for(const p of ring.slice(1))ctx.lineTo(...p);}
     ctx.clip('evenodd');
     const [x,y,X,Y]=bounds;
     const ring=poly[0];let angle=0,longest=0;
     for(let i=1;i<ring.length;i++){
      const dx=ring[i][0]-ring[i-1][0],dy=ring[i][1]-ring[i-1][1],l=Math.hypot(dx,dy);
      if(l>longest){angle=Math.atan2(dy,dx);longest=l;}
     }
     if(Math.cos(angle)<0)angle+=Math.PI;
     ctx.translate((x+X)/2,(y+Y)/2);ctx.rotate(angle);
     ctx.fillStyle='#201c2250';ctx.fillRect(-60,0,120,60);
     ctx.fillStyle='#eee5cd66';ctx.fillRect(-60,-.12,120,.2);
     if(longest>5){
      for(const u of [-.3,.24]){
       const px=u*longest,sy=seed%2?1.2:-1.7;
       ctx.fillStyle='#0f161c70';ctx.fillRect(px+.22,sy+.28,1.1,.69);
       ctx.fillStyle='#c2b9a2';ctx.fillRect(px,sy,1.05,.68);
       ctx.fillStyle=seed%3?'#3d515e':'#614a36';ctx.fillRect(px+.09,sy+.1,.87,.49);
       ctx.fillStyle='#faecd696';ctx.fillRect(px+.48,sy,.06,.65);
      }
     }
     ctx.restore();
    }
   }
  }
  for(const plant of [...s.trees||[],...s.shrubs||[]]){
   const {x,y,r}=plant;
   if(Math.max(Math.abs(x),Math.abs(y))>204)continue;
   ctx.fillStyle='#151f1e44';ctx.beginPath();ctx.arc(x+r*.48,y+r*.48,r,0,7);ctx.fill();
   const g=ctx.createRadialGradient(x-.35*r,y-.38*r,0,x,y,r);
   g.addColorStop(0,plant.seed%3?'#98ac5b':'#90a56a');g.addColorStop(.63,'#526e3e');g.addColorStop(1,'#2c4935');
   ctx.fillStyle=g;ctx.beginPath();
   for(let i=0;i<24;i++){const a=i*Math.PI/12,d=r*(.94+.08*Math.sin(plant.seed+i*2));ctx.lineTo(x+d*Math.cos(a),y+d*Math.sin(a));}
   ctx.closePath();ctx.fill();
  }
  ctx.restore();
 }
 decks(ctx,car,above){
  const active=this.scene.surface_network.surfaces.find(s=>s.id===car.surfaceId),list=[];
  for(const surface of this.scene.surface_network.surfaces)if(surface.kind==='deck'){
   const sameSlab=active?.kind==='deck'&&(active.id===surface.id||active.structural_owner&&active.structural_owner===surface.structural_owner);
   const height=profileAt(surface,car.x/30,car.y/30).z;
   if((!sameSlab&&height>car.z+.15)===above)list.push({z:height,parts:surface.structure_parts?.length?surface.structure_parts:surface.parts,color:'#646867'});
  }
  for(const roof of this.scene.bridge_overheads||[])if((roof.zmax>car.z+.15)===above)list.push({z:roof.zmax,parts:roof.parts,color:'#797b78'});
  for(const item of list.sort((a,b)=>a.z-b.z))parts(ctx,item.parts,item.color);
 }
}
