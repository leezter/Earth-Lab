import {tileCache} from './tile-cache.js';
export class WorldStream {
 constructor({load,activate,message}){Object.assign(this,{load,activate,message});this.entries=new Map();this.pending=new Set();this.active=null;this.enabled=true;this.epoch=0;this.last=0;this.handoffs=0;this.evictions=0;this.errors=[];this.retries=new Set();this.attempts=new Map();this.interestSignature='';}
 key(cell){return `${cell.x},${cell.y}`;}
 linked(entry){return !!entry?.scene&&entry.edges?.has(this.key(this.active.scene.world_cell));}
 connected(entry){
  if(!entry?.scene||!this.active)return false;
  const seen=new Set([this.key(this.active.scene.world_cell)]),pending=[this.active];
  while(pending.length){const current=pending.pop();if(current===entry)return true;
   for(const key of current.edges||[]){const next=this.entries.get(key);if(next?.scene&&!seen.has(key)){seen.add(key);pending.push(next);}}
  }return false;
 }
 reset(entry){this.epoch++;for(const old of this.entries.values())if(old!==this.active){old.district?.dispose();old.parked?.dispose();}this.entries.clear();this.pending.clear();this.attempts.clear();this.retries.clear();this.active=entry;this.interestSignature='';if(entry){entry.edges=new Set();this.entries.set(this.key(entry.scene.world_cell),entry);}}
 get decodedBytes(){return tileCache.decodedBytes+[...this.entries.values()].reduce((n,e)=>n+(e.parked?.decodedBytes||0),0);}
 get state(){return {enabled:this.enabled,active:this.active?.scene.world_cell,loaded:[...this.entries.values()].filter(e=>e.scene).length,pending:this.pending.size,decodedBytes:this.decodedBytes,tileCacheBytes:tileCache.decodedBytes,tileCacheBudget:tileCache.budget,tileEvictions:tileCache.evictions,busy:this.pending.size>0,handoffs:this.handoffs,evictions:this.evictions,errors:this.errors.slice(-4)};}
 bounds(){
  const cell=this.active?.scene.world_cell,best={x0:-192,y0:-192,x1:192,y1:192};if(!cell)return best;
  const has=(x,y)=>this.connected(this.entries.get(`${cell.x+x},${cell.y+y}`));let area=1;
  for(let x0=-1;x0<=0;x0++)for(let x1=0;x1<=1;x1++)for(let y0=-1;y0<=0;y0++)for(let y1=0;y1<=1;y1++){
   let valid=true;for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)if(!has(x,y))valid=false;
   const size=(x1-x0+1)*(y1-y0+1);if(valid&&size>area){area=size;Object.assign(best,{x0:x0*384-192,x1:x1*384+192,y0:y0*384-192,y1:y1*384+192});}
  }return best;
 }
 async request(url,options){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{const r=await fetch(url,{...options,signal:controller.signal}),d=await r.json();if(!r.ok){const error=Error(d.error||r.statusText);error.retryable=!!d.retryable||r.status>=500;throw error;}return d;}
  catch(error){if(error.retryable===undefined)error.retryable=error instanceof TypeError||error.name==='AbortError';throw error;}
  finally{clearTimeout(timer);}
 }
 corridor(car){
  const cell=this.active.scene.world_cell;let vx=(car.vx||0)/30,vy=(car.vy||0)/30;
  if(Math.hypot(vx,vy)<1){vx=Math.cos(car.angle)*5;vy=Math.sin(car.angle)*5;}
  const primary=Math.abs(vx)>=Math.abs(vy)?[Math.sign(vx)||1,0]:[0,Math.sign(vy)||1];
  const depth=Math.max(3,Math.min(6,Math.ceil(Math.hypot(vx,vy)*90/384)));
  const cells=Array.from({length:depth},(_,i)=>i+1).map(distance=>({x:cell.x+primary[0]*distance,y:cell.y+primary[1]*distance,distance}));
  // A second axis matters when steering towards a corner or approaching its edge.
  const side=primary[0]?[0,Math.sign(vy)||Math.sign(car.y)]:[Math.sign(vx)||Math.sign(car.x),0];
  const lateral=primary[0]?Math.abs(car.y/30):Math.abs(car.x/30),ratio=primary[0]?Math.abs(vy/vx):Math.abs(vx/vy);
  if(side.some(Boolean)&&(ratio>.45||lateral>150))cells.splice(1,0,{x:cell.x+side[0],y:cell.y+side[1],distance:1});
  return cells.slice(0,7);
 }
 progress(){const ready=[...this.entries.values()].filter(e=>e.scene),failed=[...this.entries.values()].filter(e=>e.state==='failed'),tiles=ready.reduce((n,e)=>n+e.district.detailState.ready,0);this.message(`${ready.length} connected areas · ${tiles} detailed tiles · ${this.pending.size} areas preparing ahead${failed.length?' · '+failed.length+' blocked: '+failed[0].error+(failed[0].retryAt?' · retrying automatically':' · use Retry scenery / surroundings'):''}`);}
 boundaryStatus(x,y){const c=this.active.scene.world_cell,dx=Math.abs(x)>=186?Math.sign(x):0,dy=Math.abs(y)>=186?Math.sign(y):0,e=this.entries.get(`${c.x+dx},${c.y+(dx?0:dy)}`);return e?.state==='failed'?'Boundary blocked: '+e.error+(e.retryAt?' Retrying automatically.':' Use Retry scenery / surroundings.'):'Waiting at the area boundary for validated surrounding terrain.';}
 update(car,now){
  if(!this.active||!car)return false;const cell=this.active.scene.world_cell,dx=Math.abs(car.x/30)>192?Math.sign(car.x):0,dy=Math.abs(car.y/30)>192?Math.sign(car.y):0;
  if(dx||dy){const entry=this.entries.get(`${cell.x+dx},${cell.y+(dx?0:dy)}`);if(this.linked(entry)){
   const ox=(entry.scene.world_cell.x-cell.x)*384,oy=(entry.scene.world_cell.y-cell.y)*384;
   if(this.activate(entry,ox,oy)){this.active=entry;this.handoffs++;this.progress();return true;}
  }}
  if(!this.enabled||now-this.last<1000)return false;this.last=now;
  const cells=this.corridor(car),interest=[[cell.x,cell.y],...cells.map(c=>[c.x,c.y])],signature=JSON.stringify(interest);
  for(const target of cells){const entry=this.entries.get(this.key(target));if(!entry?.scene)continue;
   const dx=target.x-cell.x,dy=target.y-cell.y;
   const cx=dx? -Math.sign(dx)*112:Math.max(-112,Math.min(112,car.x/30));
   const cy=dy? -Math.sign(dy)*112:Math.max(-112,Math.min(112,car.y/30));
   entry.district.prefetch({x0:cx-80,x1:cx+80,y0:cy-60,y1:cy+60});
  }
  if(signature!==this.interestSignature){this.interestSignature=signature;this.request('/api/world/interest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({frame:cell.frame.id,cells:interest})}).catch(error=>this.message(error.message));}
  if(this.pending.size<3){const candidate=cells.find(c=>{const e=this.entries.get(this.key(c));return !e||e.state==='failed'&&e.retryAt&&Date.now()>=e.retryAt||e.state==='waiting for adjacent validation'&&[...this.entries.values()].some(n=>n.scene&&Math.abs(n.scene.world_cell.x-c.x)+Math.abs(n.scene.world_cell.y-c.y)===1);});if(candidate){if(this.entries.get(this.key(candidate))?.retryPreparation)this.retries.add(this.key(candidate));this.prepare(candidate,this.epoch);}}
  this.trim();this.progress();return false;
 }
 trim(){
  const cell=this.active?.scene.world_cell;if(!cell)return;
  while([...this.entries.values()].filter(e=>e.scene).length>6){
   const protectedEntries=new Set();for(const key of this.pending){const target=this.entries.get(key)?.cell;if(!target)continue;const reference=[...this.entries.values()].find(e=>e.scene&&Math.abs(e.scene.world_cell.x-target.x)+Math.abs(e.scene.world_cell.y-target.y)===1);if(reference)protectedEntries.add(reference);}
   const victims=[...this.entries.entries()].filter(([key,e])=>e!==this.active&&e.scene&&!protectedEntries.has(e));
   victims.sort((a,b)=>Math.abs(b[1].scene.world_cell.x-cell.x)+Math.abs(b[1].scene.world_cell.y-cell.y)-Math.abs(a[1].scene.world_cell.x-cell.x)-Math.abs(a[1].scene.world_cell.y-cell.y));
   if(!victims.length)break;const [key,victim]=victims[0];victim.district.dispose();victim.parked.dispose();this.entries.delete(key);this.evictions++;
  }
 }
 edgeReady(x,y){const c=this.active?.scene.world_cell;if(!c)return false;const dx=Math.abs(x)>186?Math.sign(x):0,dy=Math.abs(y)>186?Math.sign(y):0;if(!dx&&!dy)return true;return this.linked(this.entries.get(`${c.x+dx},${c.y+(dx?0:dy)}`));}
 async prepare(cell,epoch=this.epoch){
  const active=this.active,key=this.key(cell),entry={cell,state:'preparing',edges:new Set()};this.entries.set(key,entry);this.pending.add(key);
  try{
   let job=await this.request('/api/world/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({frame:active.scene.world_cell.frame.id,x:cell.x,y:cell.y,background:true,priority:10+(cell.distance||1),retry:this.retries.has(key)})});
   while(!job.geometry_ready&&job.status!=='failed'){if(epoch!==this.epoch)return;entry.state=job.status;await new Promise(r=>setTimeout(r,1500));if(epoch!==this.epoch)return;job=await this.request('/api/job?id='+job.id);}
    if(epoch!==this.epoch)return;if(job.status==='failed'){entry.retryPreparation=!!job.retryable;const error=Error(job.error||'Surrounding geometry unavailable');error.retryable=!!job.retryable;throw error;}entry.id=job.id;this.retries.delete(key);
   let references=[];
   for(let attempt=0;attempt<100;attempt++){
    references=[...this.entries.values()].filter(e=>e.scene&&Math.abs(e.scene.world_cell.x-cell.x)+Math.abs(e.scene.world_cell.y-cell.y)===1);
    if(references.length)break;if(epoch!==this.epoch)return;entry.state='waiting for adjacent validation';await new Promise(r=>setTimeout(r,200));
   }
   if(!references.length){entry.state='waiting for adjacent validation';return;}
   for(const reference of references){
    const seam=await this.request('/api/world/seam?a='+reference.id+'&b='+job.id);if(epoch!==this.epoch)return;
    if(seam.status!=='passed')throw Error(Object.values(seam.geometry_difference_m2||{}).some(v=>v>=seam.geometry_tolerance_m2)?'Neighbouring roads, pavements or solids do not align. This boundary stays closed; choose another route or generate a fresh area.':'Surrounding terrain or surface levels did not pass continuity checks. This boundary stays closed.');
    entry.edges.add(this.key(reference.scene.world_cell));reference.edges.add(key);entry.seam=seam;
   }
   const data=await this.request('/api/data?id='+job.id);if(epoch!==this.epoch)return;const loaded=await this.load(data.scene);
   if(epoch!==this.epoch){loaded.district.dispose();loaded.parked.dispose();return;}
   Object.assign(entry,loaded,{scene:data.scene,state:'ready'});this.attempts.delete(key);
  }catch(error){if(epoch===this.epoch){entry.state='failed';entry.error=error.message;const count=(this.attempts.get(key)||0)+1;this.attempts.set(key,count);if(error.retryable&&count<=3)entry.retryAt=Date.now()+5000*3**(count-1);this.errors.push(error.message);this.progress();}}
  finally{if(epoch===this.epoch){this.pending.delete(key);this.trim();}}
 }
 draw(ctx,method,car,...args){if(!this.active)return;const c=this.active.scene.world_cell;
  for(const entry of this.entries.values()){if(entry===this.active||!this.connected(entry))continue;
   const e=entry.scene.world_cell,ox=(e.x-c.x)*384,oy=(e.y-c.y)*384,ref=s=>s.terrain.source.absolute_reference_m||0;
   const local={...car,x:car.x-ox*30,y:car.y-oy*30,z:car.z+ref(this.active.scene)-ref(entry.scene)};
   if(method==='draw'&&args[0]){const v=args[0];entry.district.requestView({x0:v.x0-ox,x1:v.x1-ox,y0:v.y0-oy,y1:v.y1-oy},local,1);}
   ctx.save();ctx.translate(ox,oy);entry.district[method](ctx,local,...args);if(method==='draw')entry.parked.draw(ctx);ctx.restore();
  }
 }
 retry(){for(const [key,entry]of this.entries)if(entry.state==='failed'){this.entries.delete(key);this.attempts.delete(key);this.retries.add(key);}for(const e of this.entries.values())e.district?.retry();}
}
