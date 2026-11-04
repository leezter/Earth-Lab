import {tileCache} from './tile-cache.js';
export class WorldStream {
 constructor({load,activate,message}){Object.assign(this,{load,activate,message});this.entries=new Map();this.active=null;this.enabled=true;this.busy=false;this.epoch=0;this.last=0;this.handoffs=0;this.evictions=0;this.errors=[];this.retries=new Set();}
 key(cell){return `${cell.x},${cell.y}`;}
 reset(entry){this.epoch++;this.busy=false;for(const old of this.entries.values())if(old!==this.active){old.district?.dispose();old.parked?.dispose();}this.entries.clear();this.active=entry;if(entry)this.entries.set(this.key(entry.scene.world_cell),entry);}
 get decodedBytes(){return tileCache.decodedBytes+[...this.entries.values()].reduce((n,e)=>n+(e.parked?.decodedBytes||0),0);}
 get state(){return {enabled:this.enabled,active:this.active?.scene.world_cell,loaded:[...this.entries.values()].filter(e=>e.scene).length,decodedBytes:this.decodedBytes,tileCacheBytes:tileCache.decodedBytes,tileCacheBudget:tileCache.budget,tileEvictions:tileCache.evictions,busy:this.busy,handoffs:this.handoffs,evictions:this.evictions,errors:this.errors.slice(-4)};}
 bounds(){
  const cell=this.active?.scene.world_cell,best={x0:-192,y0:-192,x1:192,y1:192};if(!cell)return best;
  const has=(x,y)=>{const e=this.entries.get(`${cell.x+x},${cell.y+y}`);return e===this.active||!!e?.scene&&e.seam?.status==='passed';};let area=1;
  for(let x0=-1;x0<=0;x0++)for(let x1=0;x1<=1;x1++)for(let y0=-1;y0<=0;y0++)for(let y1=0;y1<=1;y1++){
   let valid=true;for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)if(!has(x,y))valid=false;
   const size=(x1-x0+1)*(y1-y0+1);if(valid&&size>area){area=size;Object.assign(best,{x0:x0*384-192,x1:x1*384+192,y0:y0*384-192,y1:y1*384+192});}
  }return best;
 }
 async request(url,options){const r=await fetch(url,options),d=await r.json();if(!r.ok)throw Error(d.error||r.statusText);return d;}
 neighbours(car){const cell=this.active.scene.world_cell;let vx=(car.vx||0)/30,vy=(car.vy||0)/30;if(Math.hypot(vx,vy)<1){vx=Math.cos(car.angle)*5;vy=Math.sin(car.angle)*5;}const scale=384/Math.max(1,Math.hypot(vx,vy));
  return [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]].map(([dx,dy])=>({x:cell.x+dx,y:cell.y+dy,dx,dy,score:(dx*(car.x/30*.4+vx*scale)+dy*(car.y/30*.4+vy*scale))/Math.hypot(dx,dy)})).sort((a,b)=>b.score-a.score);
 }
 update(car,now){
  if(!this.active||!car)return false;const cell=this.active.scene.world_cell,dx=Math.abs(car.x/30)>192?Math.sign(car.x):0,dy=Math.abs(car.y/30)>192?Math.sign(car.y):0;
  if(dx||dy){const entry=this.entries.get(`${cell.x+dx},${cell.y+(dx?0:dy)}`);if(entry?.scene&&entry.seam?.status==='passed'){
   const ox=(entry.scene.world_cell.x-cell.x)*384,oy=(entry.scene.world_cell.y-cell.y)*384;
   if(this.activate(entry,ox,oy)){this.active.seam=entry.seam;this.active=entry;this.handoffs++;this.message('Shared area connected; detailed scenery continues in the background.');return true;}
  }}
  if(!this.enabled||this.busy||now-this.last<1500)return false;this.last=now;
  const candidate=this.neighbours(car).slice(0,3).find(n=>!this.entries.has(`${n.x},${n.y}`));
  if(candidate){const epoch=this.epoch;this.busy=true;this.prepare(candidate,epoch).finally(()=>{if(epoch===this.epoch)this.busy=false;});}return false;
 }
 edgeReady(x,y){const c=this.active?.scene.world_cell;if(!c)return false;const dx=Math.abs(x)>186?Math.sign(x):0,dy=Math.abs(y)>186?Math.sign(y):0;if(!dx&&!dy)return true;const e=this.entries.get(`${c.x+dx},${c.y+(dx?0:dy)}`);return !!e?.scene&&e.seam?.status==='passed';}
 async prepare(cell,epoch=this.epoch){
  const active=this.active,key=this.key(cell),entry={cell,state:'preparing'};this.entries.set(key,entry);
  try{
   let job=await this.request('/api/world/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({frame:active.scene.world_cell.frame.id,x:cell.x,y:cell.y,background:true,retry:this.retries.has(key)})});
   while(!job.geometry_ready&&job.status!=='failed'){if(epoch!==this.epoch)return;this.message(`Preparing surrounding map: ${job.status}. Detailed scenery is separate.`);await new Promise(r=>setTimeout(r,2000));if(epoch!==this.epoch)return;job=await this.request('/api/job?id='+job.id);}
   if(epoch!==this.epoch)return;if(job.status==='failed')throw Error(job.error||'Surrounding geometry unavailable');entry.id=job.id;this.retries.delete(key);
   const reference=[...this.entries.values()].find(e=>e.scene&&Math.abs(e.scene.world_cell.x-cell.x)+Math.abs(e.scene.world_cell.y-cell.y)===1);
   if(!reference)throw Error('A cardinal neighbour must be validated before this diagonal area');
   const seam=await this.request('/api/world/seam?a='+reference.id+'&b='+job.id);if(epoch!==this.epoch)return;entry.seam=seam;
   if(seam.status!=='passed')throw Error('Surrounding map boundary did not pass continuity checks');
   const data=await this.request('/api/data?id='+job.id);if(epoch!==this.epoch)return;const loaded=await this.load(data.scene);
   if(epoch!==this.epoch){loaded.district.dispose();loaded.parked.dispose();return;}
   Object.assign(entry,loaded,{scene:data.scene,state:'ready'});
   while([...this.entries.values()].filter(e=>e.scene).length>4){const victim=[...this.entries.entries()].find(([k,e])=>e!==this.active&&e!==entry&&e.scene);if(!victim)break;victim[1].district.dispose();victim[1].parked.dispose();this.entries.delete(victim[0]);this.evictions++;}
   this.message('Surrounding map ready; individual detailed tiles are still being generated.');
  }catch(error){if(epoch===this.epoch){entry.state='failed';this.errors.push(error.message);this.message('Surrounding map unavailable: '+error.message);}}
 }
 draw(ctx,method,car,...args){if(!this.active)return;const c=this.active.scene.world_cell;
  for(const entry of this.entries.values()){if(entry===this.active||!entry.scene||entry.seam?.status!=='passed')continue;
   const e=entry.scene.world_cell,ox=(e.x-c.x)*384,oy=(e.y-c.y)*384,ref=s=>s.terrain.source.absolute_reference_m||0;
   const local={...car,x:car.x-ox*30,y:car.y-oy*30,z:car.z+ref(this.active.scene)-ref(entry.scene)};
   if(method==='draw'&&args[0]){const v=args[0];entry.district.requestView({x0:v.x0-ox,x1:v.x1-ox,y0:v.y0-oy,y1:v.y1-oy},local);}
   ctx.save();ctx.translate(ox,oy);entry.district[method](ctx,local,...args);if(method==='draw')entry.parked.draw(ctx);ctx.restore();
  }
 }
 retry(){for(const [key,entry]of this.entries)if(entry.state==='failed'){this.entries.delete(key);this.retries.add(key);};for(const e of this.entries.values())e.district?.retry();}
}
