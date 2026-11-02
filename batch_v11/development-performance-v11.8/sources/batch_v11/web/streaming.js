// One background request, one decoded neighbour, and an immutable disk cache.
// A rejected seam never becomes a traversable connection.
export class WorldStream {
 constructor({load,activate,message,budget=512*1024**2}){
  Object.assign(this,{load,activate,message,budget});this.entries=new Map();this.retries=new Set();this.generation=0;this.busy=false;this.enabled=true;this.last=0;this.handoffs=0;this.evictions=0;this.errors=[];
 }
 key(cell){return `${cell.x},${cell.y}`;}
 reset(entry){
  this.generation++;this.busy=false;
  for(const old of this.entries.values())if(old!==this.active){old.district?.dispose();old.parked?.dispose();}
  this.entries.clear();this.retries.clear();this.active=entry;
  if(entry?.scene.world_cell)this.entries.set(this.key(entry.scene.world_cell),entry);
 }
 get decodedBytes(){return [...this.entries.values()].reduce((sum,e)=>sum+(e.district?.decodedBytes||0)+(e.parked?.decodedBytes||0),0);}
 bounds(){
  const bounds={x0:-96,y0:-96,x1:96,y1:96},cell=this.active?.scene.world_cell;
  if(!cell)return bounds;
  for(const entry of this.entries.values()){
   if(!entry.district?.decodedBytes||entry===this.active||entry.seam?.status!=='passed')continue;
   const other=entry.scene.world_cell,x=(other.x-cell.x)*192,y=(other.y-cell.y)*192;
   bounds.x0=Math.min(bounds.x0,x-96);bounds.y0=Math.min(bounds.y0,y-96);
   bounds.x1=Math.max(bounds.x1,x+96);bounds.y1=Math.max(bounds.y1,y+96);
  }
  return bounds;
 }
 get state(){return {enabled:this.enabled,active:this.active?.scene.world_cell,loaded:[...this.entries.values()].filter(e=>e.district).length,decodedBytes:this.decodedBytes,busy:this.busy,handoffs:this.handoffs,evictions:this.evictions,errors:this.errors.slice(-4)};}
 async request(url,options){const response=await fetch(url,options);const data=await response.json();if(!response.ok)throw Error(data.error||response.statusText);return data;}
 neighbours(car){
  const cell=this.active.scene.world_cell,x=car.x/30,y=car.y/30;
  let vx=(car.vx||0)/30,vy=(car.vy||0)/30;
  if(Math.hypot(vx,vy)<1){vx=Math.cos(car.angle)*5;vy=Math.sin(car.angle)*5;}
  const prediction=192/Math.max(1,Math.hypot(vx,vy));
  return [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>({x:cell.x+dx,y:cell.y+dy,dx,dy,
   score:dx*(x*.25+vx*prediction)+dy*(y*.25+vy*prediction)})).sort((a,b)=>b.score-a.score);
 }
 update(car,now){
  if(!this.active?.scene.world_cell||!car)return false;
  const cell=this.active.scene.world_cell,dx=Math.abs(car.x/30)>96?Math.sign(car.x):0,dy=Math.abs(car.y/30)>96?Math.sign(car.y):0;
  if(dx||dy){
   const target=this.entries.get(`${cell.x+dx},${cell.y+(dx?0:dy)}`);
   if(target?.district&&target.seam?.status==='passed'){
    const ox=(target.scene.world_cell.x-cell.x)*192,oy=(target.scene.world_cell.y-cell.y)*192;
    if(this.activate(target,ox,oy)){this.active.seam=target.seam;this.active.seamFor=[target.id];this.active=target;this.handoffs++;this.message('Connected area loaded · surrounding terrain generates in the background.');return true;}
   }
  }
  if(!this.enabled||now-this.last<750||this.busy)return false;
  this.last=now;
  const generation=this.generation;
  const neighbours=this.neighbours(car),ahead=neighbours[0];
  // Reuse decoded areas when turning back; validate each new edge explicitly.
  const existing=this.entries.get(`${ahead.x},${ahead.y}`);
  if(existing?.state==='cached'&&!existing.district&&existing.seam?.status!=='rejected'){
   this.busy=true;this.prepare(ahead,generation).finally(()=>{if(generation===this.generation)this.busy=false;});return false;
  }
  if(existing?.district&&existing!==this.active&&!existing.seamFor?.includes(this.active.id)){
   this.busy=true;this.validate(existing,generation).finally(()=>{if(generation===this.generation)this.busy=false;});return false;
  }
  const candidate=existing?null:ahead;
  if(candidate){this.busy=true;this.prepare(candidate,generation).finally(()=>{if(generation===this.generation)this.busy=false;});}
  return false;
 }
 edgeReady(x,y){
  const cell=this.active?.scene.world_cell;if(!cell)return false;
  const dx=Math.abs(x)>90?Math.sign(x):0,dy=Math.abs(y)>90?Math.sign(y):0;
  if(!dx&&!dy)return true;
  const target=this.entries.get(`${cell.x+dx},${cell.y+(dx?0:dy)}`);
  return !!target?.district&&target.seam?.status==='passed';
 }
 async validate(entry,generation){
  const active=this.active;
  try{
   const result=await this.request(`/api/world/seam?a=${encodeURIComponent(active.id)}&b=${encodeURIComponent(entry.id)}`);
   if(generation!==this.generation||active!==this.active)return;
   entry.seam=result;entry.seamFor=[active.id];
  }catch(error){if(generation===this.generation)this.errors.push(error.message);}
 }
 async prepare(cell,generation){
  const active=this.active,frame=active.scene.world_cell.frame.id,key=`${cell.x},${cell.y}`;
  let entry={cell,state:'queued'};this.entries.set(key,entry);
  try{
   let job=await this.request('/api/world/generate',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({frame,x:cell.x,y:cell.y,background:true,retry:this.retries.delete(key)})});
   while(!['built','failed'].includes(job.status)){
    if(generation!==this.generation)return;
    this.message(`Surrounding area ${cell.x}, ${cell.y}: ${job.status}. Keep driving.`);
    await new Promise(resolve=>setTimeout(resolve,2000));
    if(generation!==this.generation)return;
    job=await this.request('/api/job?id='+encodeURIComponent(job.id));
   }
   if(generation!==this.generation)return;
   if(job.status==='failed')throw Error(job.error||'Surrounding area unavailable');
   entry.id=job.id;entry.state='cached';
   // Decode only the requested neighbour; other completed cells stay on disk.
   if(active!==this.active)return;
   await this.validate(entry,generation);
   if(generation!==this.generation||entry.seam?.status!=='passed'){
    if(generation===this.generation)this.message('Surrounding area cached; its boundary did not pass continuity checks.');
    return;
   }
   const jobBytes=job.acceptance.decoded_image_bytes;
   for(const [oldKey,old]of this.entries){
    if(old===this.active||old===entry)continue;
    old.district?.dispose();old.parked?.dispose();this.entries.delete(oldKey);this.evictions++;
   }
   if(this.decodedBytes+jobBytes+32*1024**2>this.budget)throw Error('Surrounding area exceeds the image-memory budget');
   const data=await this.request('/api/data?id='+encodeURIComponent(job.id));
   if(generation!==this.generation)return;
   const loaded=await this.load(data.scene);
   if(generation!==this.generation){loaded.district.dispose();loaded.parked.dispose();return;}
   Object.assign(entry,{...loaded,scene:data.scene});
   if(this.decodedBytes>this.budget){entry.district.dispose();entry.parked.dispose();throw Error('Decoded images exceeded the streaming budget');}
   this.message('Next area is ready · drive across its shared boundary.');
  }catch(error){
   if(generation===this.generation){entry.state='failed';this.errors.push(error.message);this.message('Surrounding area unavailable: '+error.message+'. Your current area remains playable.');}
  }
 }
 draw(ctx,method,car,...args){
  if(!this.active?.scene.world_cell)return;
  const cell=this.active.scene.world_cell;
  for(const entry of this.entries.values()){
   if(entry===this.active||!entry.district||entry.seam?.status!=='passed')continue;
   const other=entry.scene.world_cell,ox=(other.x-cell.x)*192,oy=(other.y-cell.y)*192;
   ctx.save();ctx.translate(ox,oy);
   const reference=s=>s.terrain.source.absolute_reference_m||0;
   const local={...car,x:car.x-ox*30,y:car.y-oy*30,z:car.z+reference(this.active.scene)-reference(entry.scene)};
   entry.district[method](ctx,local,...args);if(method==='draw')entry.parked.draw(ctx);
   ctx.restore();
  }
 }
 retry(){for(const [key,e]of this.entries)if(e.state==='failed'||e.seam?.status==='rejected'){this.retries.add(key);this.entries.delete(key);}}
}
