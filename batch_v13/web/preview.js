import {profileAt} from './elevation.js';
function parts(ctx,polygons,color){
 ctx.fillStyle=color;
 for(const polygon of polygons||[]){ctx.beginPath();for(const ring of polygon){ring.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();}ctx.fill('evenodd');}
}
const colors={asphalt:'#44484a',concrete:'#99988d',sett:'#777970',cobble:'#777970',paving_blocks:'#9c9079',gravel:'#9b9788',earth:'#786447',grass:'#658052',sand:'#c0ad82'};
export class Preview {
 constructor(scene){this.scene=scene;this.overheadIds=new Set((scene.bridge_overheads||[]).map(r=>r.building_id));}
 ground(ctx){
  if(this.image){ctx.drawImage(this.image,-192,-192,384,384);return;}
  if(typeof document!=='undefined'){
   const image=document.createElement('canvas');image.width=image.height=1536;
   const paint=image.getContext('2d');paint.scale(4,4);paint.translate(192,192);
   this.paint(paint);this.image=image;ctx.drawImage(image,-192,-192,384,384);return;
  }
  this.paint(ctx);
 }
 dispose(){if(this.image){this.image.width=this.image.height=0;this.image=null;}}
 paint(ctx){
  ctx.save();ctx.beginPath();ctx.rect(-192,-192,384,384);ctx.clip();ctx.fillStyle='#8c8b76';ctx.fillRect(-192,-192,384,384);
  const cover={landcover_forest:'#4e6847',landcover_grass:'#758665',landcover_crop:'#9c956a',landcover_bare:'#a59b87',landcover_shrub:'#738067',landcover_wetland:'#617b70',landcover_snow:'#dddeda'};
  for(const [key,polygons]of Object.entries(this.scene.landcover||{}))parts(ctx,polygons,cover[key]||'#758665');
  parts(ctx,this.scene.green,'#66815b');parts(ctx,this.scene.water,'#39706f');parts(ctx,this.scene.pavements,'#b0ac99');
  for(const [family,polygons]of Object.entries(this.scene.surfaces||{}))parts(ctx,polygons,colors[family]||'#77796c');
  // Stable material grain, independent of baking; cell origins are multiples of 384 m.
  ctx.fillStyle='#0000000a';for(let y=-192;y<192;y+=2)for(let x=-192;x<192;x+=2)ctx.fillRect(x+(y%4?1:0),y,.35,.35);
  for(const building of this.scene.buildings||[])if(!this.overheadIds.has(building.id)){
   ctx.save();const h=Math.min(5,(building.height||10)*.15);ctx.translate(h,h);parts(ctx,building.parts,'#17211e55');ctx.restore();
   parts(ctx,building.parts,/^#[0-9a-f]{6}$/i.test(building.color||'')?building.color:'#88877c');
   ctx.strokeStyle='#353b36';ctx.lineWidth=.18;for(const polygon of building.parts||[])for(const ring of polygon){ctx.beginPath();ring.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.stroke();}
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
