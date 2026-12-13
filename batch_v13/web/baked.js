import {profileAt} from './elevation.js';
import {Preview} from './preview.js';
import {tileCache} from './tile-cache.js';
import {drawClosures} from './closures.js';
const CLIENT=crypto.randomUUID();
export class DistrictRenderer {
 constructor(scene){
  this.scene=scene;this.preview=new Preview(scene);this.records=new Map();this.failures=new Map();this.patches=new Map();this.cache=new Map();this.disposed=false;this.lastRequest=0;this.lastOrder='';this.visible=[];this.ready=this.preview.ready;this.controller=new AbortController();this.poll();
 }
 token(record){return this.scene.bake.content_identity+':'+record.x+','+record.y+':'+record.ground.sha256;}
 get decodedBytes(){return tileCache.decodedBytes;}
 get detailState(){return {ready:this.records.size,total:36,cached:this.cache.size,preview:this.visible.some(t=>t.visible&&!this.cache.has(`${t.x},${t.y}`)),failed:this.failures.size,error:this.error||this.job?.detail_error||[...this.failures.values()][0]||null};}
 async poll(){
  if(this.polling||this.disposed)return;this.polling=true;clearTimeout(this.timer);
  try{
   const response=await fetch('/api/tiles?id='+encodeURIComponent(this.scene.bake.region_id),{signal:this.controller.signal});if(!response.ok)throw Error('Tile status unavailable');
   const manifest=await response.json();if(this.disposed)return;
   if(manifest.content_identity&&manifest.content_identity!==this.scene.bake.content_identity)throw Error('Detail content identity changed');
   this.records=new Map(Object.entries(manifest.tiles));this.job=manifest.job;this.error=null;
  }catch(error){if(!this.disposed)this.error=error.message;}
  this.polling=false;if(!this.disposed)this.timer=setTimeout(()=>this.poll(),document.getElementById('baked-details')?.checked?1000:12000);
 }
 requestView(view,car,rank=0){
  const ordered=[];
  for(let y=0;y<6;y++)for(let x=0;x<6;x++){
   const x0=x*64-192,y0=y*64-192;
   if(x0>view.x1+32||x0+64<view.x0-32||y0>view.y1+32||y0+64<view.y0-32)continue;
   const visible=x0<=view.x1&&x0+64>=view.x0&&y0<=view.y1&&y0+64>=view.y0;
   ordered.push({x,y,visible,score:Math.hypot(x0+32-car.x/30-(car.vx||0)/30*2,y0+32-car.y/30-(car.vy||0)/30*2)});
  }
  ordered.sort((a,b)=>Number(b.visible)-Number(a.visible)||a.score-b.score);this.visible=ordered;
  const pins=ordered.filter(t=>t.visible).map(t=>this.records.get(`${t.x},${t.y}`)).filter(Boolean).map(r=>this.token(r));tileCache.pin(this,pins);
  if(performance.now()-this.lastRequest<1250)return;this.lastRequest=performance.now();
  const order=document.hidden?[]:ordered.map(t=>[t.x,t.y]);
  if(!document.getElementById('baked-details')?.checked)return;
  fetch('/api/tiles/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:this.scene.bake.region_id,tiles:order,client:CLIENT,rank})}).catch(()=>{});
  for(const point of ordered.filter(t=>t.visible).concat(ordered.filter(t=>!t.visible).slice(0,2))){
   const record=this.records.get(`${point.x},${point.y}`);if(!record)continue;const token=this.token(record);
   if(tileCache.get(token)||this.failures.has(token))continue;
   tileCache.load(token,record,this.scene.bake.tile_url).catch(error=>{if(!this.disposed)this.failures.set(token,error.message);});
  }
 }
 prefetch(view){
  if(!document.getElementById('baked-details')?.checked||document.hidden||performance.now()-(this.lastPrefetch||0)<1250)return;this.lastPrefetch=performance.now();
  const tiles=[];for(let y=0;y<6;y++)for(let x=0;x<6;x++){
   const x0=x*64-192,y0=y*64-192;if(x0<view.x1&&x0+64>view.x0&&y0<view.y1&&y0+64>view.y0)tiles.push([x,y]);
  }
  const cx=(view.x0+view.x1)/2,cy=(view.y0+view.y1)/2;tiles.sort((a,b)=>Math.hypot(a[0]*64-160-cx,a[1]*64-160-cy)-Math.hypot(b[0]*64-160-cx,b[1]*64-160-cy));
  fetch('/api/tiles/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:this.scene.bake.region_id,tiles,client:CLIENT+'-ahead',rank:2})}).catch(()=>{});
 }
 draw(ctx){
  this.preview.ground(ctx);this.patches.clear();this.cache.clear();
  for(const point of this.visible){
   const key=`${point.x},${point.y}`,record=this.records.get(key);if(!record)continue;const entry=tileCache.get(this.token(record));if(!entry)continue;
   const [x0,y0,x1,y1]=record.ground.bounds;ctx.drawImage(entry.images[0],x0,y0,x1-x0,y1-y0);this.cache.set(key,true);
   record.patches.forEach((patch,index)=>this.patches.set(patch.id,{...patch,clipBounds:record.bounds,image:entry.images[index+1]}));
  }
 }
 previewDecks(ctx,car,above){
  for(const point of this.visible){if(this.cache.has(`${point.x},${point.y}`))continue;
   ctx.save();ctx.beginPath();ctx.rect(point.x*64-192,point.y*64-192,64,64);ctx.clip();this.preview.decks(ctx,car,above);ctx.restore();
  }
 }
 async retry(){
  try{const response=await fetch('/api/tiles/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:this.scene.bake.region_id,tiles:this.visible.map(t=>[t.x,t.y]),retry:true})});
   if(!response.ok)throw Error((await response.json()).error||'Detail retry failed');
   this.failures.clear();this.lastOrder='';await this.poll();
  }catch(error){this.error=error.message;}
 }
 drawDecks(ctx,car,above){
  this.previewDecks(ctx,car,above);
  const height=p=>p.kind==='overhead'?p.zmax:profileAt(this.scene.surface_network.surfaces.find(s=>s.id===(p.surface_id||p.id)),car.x/30,car.y/30).z;
  const active=this.scene.surface_network.surfaces.find(s=>s.id===car.surfaceId);
  const supportedDecks=active?.kind==='deck'?[active]:(active?.connections||[]).map(id=>this.scene.surface_network.surfaces.find(s=>s.id===id)).filter(d=>d?.kind==='deck'&&d.nodes.some((node,i)=>active.nodes.includes(node)&&Math.hypot(car.x/30-d.points[i===0?0:d.points.length-1][0],car.y/30-d.points[i===0?0:d.points.length-1][1])<=Math.max(8,active.width,d.width)+4));
  for(const p of [...this.patches.values()].sort((a,b)=>height(a)-height(b))){
   const surface=this.scene.surface_network.surfaces.find(s=>s.id===(p.surface_id||p.id));
   const sameSlab=surface&&supportedDecks.some(d=>d.id===surface.id||(d.structural_owner&&surface.structural_owner===d.structural_owner));
   if((!sameSlab&&car.surfaceId!==(p.surface_id||p.id)&&height(p)>car.z+.15)!==above)continue;
   const [x0,y0,x1,y1]=p.bounds;ctx.save();if(p.clipBounds){const [a,b,c,d]=p.clipBounds;ctx.beginPath();ctx.rect(a,b,c-a,d-b);ctx.clip();}ctx.drawImage(p.image,x0,y0,x1-x0,y1-y0);ctx.restore();
  }
 }
 drawOverheads(ctx){for(const p of this.patches.values())if(p.kind==='overhead'){const [x0,y0,x1,y1]=p.bounds;ctx.drawImage(p.image,x0,y0,x1-x0,y1-y0);}}
 drawRails(ctx,car){
  for(const ob of this.scene.surface_network.obstacles){
   if(ob.kind!=='rail'||ob.surface_id!==car.surfaceId)continue;
   ctx.beginPath();ctx.moveTo(...ob.a);ctx.lineTo(...ob.b);ctx.lineWidth=.22;ctx.strokeStyle='#b3b3a5';ctx.stroke();
  }
 }
 dispose(){this.preview.dispose();this.disposed=true;clearTimeout(this.timer);this.controller.abort();tileCache.unpin(this);this.cache.clear();this.patches.clear();}
 drawClosures(ctx){drawClosures(ctx,this.scene);}
}
