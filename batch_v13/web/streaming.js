import {tileCache} from './tile-cache.js';
export class WorldStream {
 constructor({load,activate,message}){Object.assign(this,{load,activate,message});this.entries=new Map();this.pending=new Set();this.active=null;this.enabled=true;this.epoch=0;this.last=0;this.handoffs=0;this.evictions=0;this.errors=[];this.retries=new Set();this.attempts=new Map();this.interestSignature='';this.wanted=new Set();this.resident=new Set();this.trace=[];this.stops=0;this.slowdowns=0;this.meanSeconds=10;}
 key(cell){return `${cell.x},${cell.y}`;}
 linked(entry){return !!entry?.scene&&entry.edges?.has(this.key(this.active.scene.world_cell));}
 connected(entry){
  if(!entry?.scene||!this.active)return false;
  const seen=new Set([this.key(this.active.scene.world_cell)]),pending=[this.active];
  while(pending.length){const current=pending.pop();if(current===entry)return true;
   for(const key of current.edges||[]){const next=this.entries.get(key);if(next?.scene&&!seen.has(key)){seen.add(key);pending.push(next);}}
  }return false;
 }
 reset(entry){this.epoch++;this.motion=null;this.previousKey=null;this.wanted.clear();this.resident.clear();this.blocked=false;this.limiting=false;this.last=-Infinity;for(const old of this.entries.values())if(old!==this.active){old.district?.dispose();old.parked?.dispose();}this.entries.clear();this.pending.clear();this.attempts.clear();this.retries.clear();this.active=entry;this.interestSignature='';if(entry){entry.edges=new Set();this.entries.set(this.key(entry.scene.world_cell),entry);}}
 get decodedBytes(){return tileCache.decodedBytes+[...this.entries.values()].reduce((n,e)=>n+(e.parked?.decodedBytes||0),0);}
 get state(){return {stops:this.stops,slowdowns:this.slowdowns,events:this.trace.slice(-15),enabled:this.enabled,active:this.active?.scene.world_cell,loaded:[...this.entries.values()].filter(e=>e.scene).length,pending:this.pending.size,decodedBytes:this.decodedBytes,tileCacheBytes:tileCache.decodedBytes,tileCacheBudget:tileCache.budget,tileEvictions:tileCache.evictions,busy:this.pending.size>0,handoffs:this.handoffs,evictions:this.evictions,errors:this.errors.slice(-4)};}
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
  try{const r=await fetch(url,{...options,signal:controller.signal}),d=await r.json();if(!r.ok){const error=Error(d.error||r.statusText);error.retryable=!!d.retryable||r.status===429||r.status>=500;throw error;}return d;}
  catch(error){if(error.retryable===undefined)error.retryable=error instanceof TypeError||error.name==='AbortError';throw error;}
  finally{clearTimeout(timer);}
 }
 record(type,key,extra={}){
  this.trace.push({type,key,time:performance.now(),...extra});
  if(this.trace.length>200)this.trace.shift();
 }
 corridor(car){
  const cell=this.active.scene.world_cell,x=car.x/30,y=car.y/30;
  let vx=(car.vx||0)/30,vy=(car.vy||0)/30;
  const speed=Math.hypot(vx,vy);
  if(speed>=.6)this.motion=[vx,vy];
  else if(this.motion)[vx,vy]=this.motion;
  else{vx=Math.cos(car.angle||0)*5;vy=Math.sin(car.angle||0)*5;}
  const sx=Math.sign(vx),sy=Math.sign(vy);
  const reach=axis=>axis?384/Math.abs(axis):Infinity;
  let tx=sx?Math.max(0,192-sx*x)/Math.abs(vx):Infinity;
  let ty=sy?Math.max(0,192-sy*y)/Math.abs(vy):Infinity;
  const list=[],seen=new Set();
  const add=(a,b,t)=>{
   const target={x:cell.x+a,y:cell.y+b,distance:list.length+1,eta:t};
   const key=this.key(target);
   if(!seen.has(key)){list.push(target);seen.add(key);}
  };
  // Walk the projected path in crossing order, including both ways around corners.
  const horizon=Math.max(3,Math.min(7,Math.ceil(speed*Math.max(65,this.meanSeconds*5)/384)+1));
  let a=0,b=0;
  while(list.length<horizon){
   const corner=Math.abs(tx-ty)<Math.max(4,this.meanSeconds);
   if(tx<=ty){
    add(a+sx,b,tx);if(corner)add(a,b+sy,ty);
    a+=sx;tx+=reach(vx);
   }else{
    add(a,b+sy,ty);if(corner)add(a+sx,b,tx);
    b+=sy;ty+=reach(vy);
   }
  }
  // Also cover an imminent turn beside the car, even before lateral velocity builds.
  const protect=(a,b)=>{
   const i=list.findIndex(t=>t.x===cell.x+a&&t.y===cell.y+b);
   if(i===0)return;
   if(i>0)list.splice(i,1);
   list.splice(1,0,{x:cell.x+a,y:cell.y+b,distance:2,eta:0});
  };
  if(Math.abs(x)>145&&vx*x>=0)protect(Math.sign(x),0);
  if(Math.abs(y)>145&&vy*y>=0)protect(0,Math.sign(y));
  if(car.indicator&&speed>3){
   // A turn near a junction can change the next edge before lateral velocity builds.
   const dir=car.indicator*Math.sign(car.speed||1);
   if(Math.abs(vx)>Math.abs(vy)&&Math.abs(y)>55)protect(0,Math.sign(vx)*dir);
   else if(Math.abs(vy)>Math.abs(vx)&&Math.abs(x)>55)protect(-Math.sign(vy)*dir,0);
  }
  // A slow turn should not occupy the whole preparation queue with a
  // kilometre of guessed roads. Include nearby side streets in the reserve.
  if(speed<13&&this.motion){
   const sides=[[1,0],[-1,0],[0,1],[0,-1]].sort(([a,b],[c,d])=>(c-a)*x+(d-b)*y);
   for(const [a,b] of sides)add(a,b,Infinity);
   if(speed<7&&list.length>4){
    const first=list.shift();
    list.sort((a,b)=>Math.hypot(a.x-cell.x-x/384,a.y-cell.y-y/384)-Math.hypot(b.x-cell.x-x/384,b.y-cell.y-y/384));
    list.unshift(first);
   }
  }
  // Don't queue a side trip while accelerating straight through the first
  // few metres. The next two forward cells have the earliest deadlines.
  if(speed>=.6&&speed<13&&!car.indicator&&Math.max(Math.abs(x),Math.abs(y))<135&&
     Math.min(Math.abs(vx),Math.abs(vy))<.1*speed){
   const ahead=list.findIndex(c=>c.x===cell.x+2*Math.round(vx/speed)&&c.y===cell.y+2*Math.round(vy/speed));
   if(ahead>1)list.splice(1,0,...list.splice(ahead,1));
  }
  return list.slice(0,!this.motion?1:speed<13?4:7).map((c,i)=>({...c,distance:i+1}));
 }
 progress(){const ready=[...this.entries.values()].filter(e=>e.scene),failed=[...this.entries.values()].filter(e=>e.state==='failed'),tiles=ready.reduce((n,e)=>n+e.district.detailState.ready,0);this.message(`${ready.length} connected areas · ${tiles} detailed tiles · ${this.pending.size} areas preparing ahead${failed.length?' · '+failed.length+' blocked: '+failed[0].error+(failed[0].retryAt?' · retrying automatically':' · use Retry scenery / surroundings'):''}`);}
 boundaryStatus(x,y){const c=this.active.scene.world_cell,dx=Math.abs(x)>=186?Math.sign(x):0,dy=Math.abs(y)>=186?Math.sign(y):0,e=this.entries.get(`${c.x+dx},${c.y+(dx?0:dy)}`);return e?.state==='failed'?'Boundary blocked: '+e.error+(e.retryAt?' Retrying automatically.':' Use Retry scenery / surroundings.'):'Waiting at the area boundary for validated surrounding terrain.';}
 update(car,now){
  if(!this.active||!car)return false;const cell=this.active.scene.world_cell,dx=Math.abs(car.x/30)>192?Math.sign(car.x):0,dy=Math.abs(car.y/30)>192?Math.sign(car.y):0;
  if(dx||dy){const entry=this.entries.get(`${cell.x+dx},${cell.y+(dx?0:dy)}`);if(this.linked(entry)){
   const ox=(entry.scene.world_cell.x-cell.x)*384,oy=(entry.scene.world_cell.y-cell.y)*384;
   if(this.activate(entry,ox,oy)){this.previousKey=this.key(cell);this.active=entry;this.handoffs++;this.last=-Infinity;this.record('cross',this.key(entry.scene.world_cell),{margin:(performance.now()-entry.readyAt)/1000});this.progress();return true;}
  }}
  if(!this.enabled||now-this.last<250)return false;this.last=now;
  const cells=this.corridor(car),interest=[[cell.x,cell.y],...cells.map(c=>[c.x,c.y])],signature=JSON.stringify(interest);
  this.wanted=new Set(cells.map(c=>this.key(c)));
  this.resident=new Set(cells.slice(0,4).map(c=>this.key(c)));
  if(this.previousKey)this.resident.add(this.previousKey);
  for(const k of this.retries)if(!this.wanted.has(k))this.retries.delete(k);
  for(const target of cells){const entry=this.entries.get(this.key(target));if(!entry?.scene)continue;
   const dx=target.x-cell.x,dy=target.y-cell.y;
   const cx=dx? -Math.sign(dx)*112:Math.max(-112,Math.min(112,car.x/30));
   const cy=dy? -Math.sign(dy)*112:Math.max(-112,Math.min(112,car.y/30));
   entry.district.prefetch({x0:cx-80,x1:cx+80,y0:cy-60,y1:cy+60});
  }
  if(signature!==this.interestSignature){this.interestSignature=signature;this.request('/api/world/interest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({frame:cell.frame.id,cells:interest})}).then(r=>{this.freeBytes=r.free_bytes;}).catch(error=>this.message(error.message));}
  // Three outstanding jobs, with one extra urgent slot after an abrupt turn.
  const candidate=cells.find(c=>{
   const k=this.key(c),e=this.entries.get(k);
   if(this.pending.has(k))return false;
   if(!e)return true;
   if(e.state==='failed')return (e.retryAt&&Date.now()>=e.retryAt)||(c===cells[0]&&e.checkAfter&&Date.now()>=e.checkAfter);
   return e.state==='prepared'&&this.resident.has(k)&&this.references(c).length;
  });
  if(candidate&&this.pending.size<(candidate===cells[0]?4:3)){
   const k=this.key(candidate);
   if(this.entries.get(k)?.retryPreparation)this.retries.add(k);
   this.prepare(candidate,this.epoch);
  }
  this.trim();this.progress();return false;
 }
 references(c){
  return [...this.entries.values()].filter(e=>e.scene&&Math.abs(e.scene.world_cell.x-c.x)+Math.abs(e.scene.world_cell.y-c.y)===1);
 }
 trim(){
  if(!this.active)return;
  for(const [k,e]of this.entries){
   if(!this.wanted.size||e.scene||this.pending.has(k)||this.wanted.has(k))continue;
   this.entries.delete(k);this.attempts.delete(k);this.retries.delete(k);
  }
  const scenes=[...this.entries].filter(([,e])=>e.scene);
  const cell=this.active.scene.world_cell;
  const score=([k,e])=>(this.resident.has(k)?0:100)+Math.abs(e.scene.world_cell.x-cell.x)+Math.abs(e.scene.world_cell.y-cell.y);
  for(const [k,v]of scenes.filter(([,e])=>e!==this.active).sort((a,b)=>score(b)-score(a)).slice(0,Math.max(0,scenes.length-6))){
   for(const other of this.entries.values())other.edges?.delete(k);
   v.district.dispose();v.parked.dispose();this.evictions++;
   this.entries.set(k,{id:v.id,cell:v.scene.world_cell,state:'prepared'});
  }
 }
 edgeReady(x,y){
  const c=this.active?.scene.world_cell;if(!c)return false;
  const dx=Math.abs(x)>186?Math.sign(x):0,dy=Math.abs(y)>186?Math.sign(y):0;
  return (!dx||this.linked(this.entries.get([c.x+dx,c.y].join(','))))&&
         (!dy||this.linked(this.entries.get([c.x,c.y+dy].join(','))));
 }
 async prepare(cell,epoch=this.epoch){
  const active=this.active,key=this.key(cell),prior=this.entries.get(key),started=performance.now();
  const entry={cell,state:'preparing',edges:new Set()};this.entries.set(key,entry);this.pending.add(key);
  this.record('request',key,{eta:cell.eta});
  let loaded;
  try{
   let job=prior?.state==='prepared'?{id:prior.id,geometry_ready:true}:await this.request('/api/world/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fromRegion:active.id,frame:active.scene.world_cell.frame.id,x:cell.x,y:cell.y,background:true,priority:10+(cell.distance||1),retry:this.retries.has(key)})});
   while(!job.geometry_ready&&job.status!=='failed'){
    if(epoch!==this.epoch)return;
    if(this.wanted.size&&!this.wanted.has(key)){this.entries.delete(key);return;}
    if(job.status==='deferred'){this.entries.delete(key);this.record('deferred',key);return;}
    if(performance.now()-started>180000)throw Object.assign(Error('Preparation stalled, checking again'),{retryable:true});
    entry.state=job.status;await new Promise(r=>setTimeout(r,cell.distance===1?220:600));
    if(epoch!==this.epoch)return;
    job=await this.request('/api/job?id='+job.id);
   }
   if(epoch!==this.epoch)return;
   if(job.status==='failed'){
    entry.retryPreparation=!!job.retryable;throw Object.assign(Error(job.error||'Surrounding geometry unavailable'),{retryable:!!job.retryable});
   }
   entry.id=job.id;this.retries.delete(key);
   if(job.preparation_seconds)this.meanSeconds=.8*this.meanSeconds+.2*job.preparation_seconds;
   if((this.wanted.size&&!this.resident.has(key))||!this.references(cell).length){entry.state='prepared';return;}
   const checked=new Set(),passed=new Set();
   let rejected;
   // Neighbours can finish concurrently. Validate new peers too before linking.
   while(epoch===this.epoch){
    const peers=this.references(cell);
    if(!peers.length){entry.state='prepared';return;}
    const reference=peers.find(r=>!checked.has(r));
    if(reference){
     const seam=await this.request('/api/world/seam?a='+reference.id+'&b='+job.id);
     if(seam.status!=='passed'){checked.add(reference);rejected=Error(Object.values(seam.geometry_difference_m2||{}).some(v=>v>=seam.geometry_tolerance_m2)?'Neighbouring roads, pavements or solids do not align. This boundary stays closed.':'Surrounding terrain or surface levels did not pass continuity checks. This boundary stays closed.');continue;}
     entry.seam=seam;passed.add(reference);checked.add(reference);continue;
    }
    if(!peers.some(r=>passed.has(r)))throw rejected||Error('No verified connection');
    if(!loaded){
     const data=await this.request('/api/data?id='+job.id);if(epoch!==this.epoch)return;
     loaded={...await this.load(data.scene),scene:data.scene};continue;
    }
    for(const peer of peers)if(passed.has(peer)){entry.edges.add(this.key(peer.scene.world_cell));peer.edges.add(key);}
    Object.assign(entry,loaded,{state:'ready',readyAt:performance.now()});loaded=null;
    this.attempts.delete(key);this.record('ready',key,{seconds:(entry.readyAt-started)/1000});break;
   }
  }catch(error){if(epoch===this.epoch){entry.state='failed';entry.error=error.message;const count=(this.attempts.get(key)||0)+1;this.attempts.set(key,count);if(error.retryable&&count<=3)entry.retryAt=Date.now()+5000*3**(count-1);else if(error.retryable)entry.checkAfter=Date.now()+180000;this.record('failed',key,{reason:error.message});this.errors.push(error.message);this.errors=this.errors.slice(-8);this.progress();}}
  finally{loaded?.district.dispose();loaded?.parked.dispose();if(epoch===this.epoch){this.pending.delete(key);this.trim();}}
 }
 draw(ctx,method,car,...args){if(!this.active)return;const c=this.active.scene.world_cell;
  for(const entry of this.entries.values()){if(entry===this.active||!this.connected(entry))continue;
   const e=entry.scene.world_cell,ox=(e.x-c.x)*384,oy=(e.y-c.y)*384,ref=s=>s.terrain.source.absolute_reference_m||0;
   if(method==='draw'&&args[0]){
    const v=args[0];entry.inView=v.x1>=ox-192&&v.x0<=ox+192&&v.y1>=oy-192&&v.y0<=oy+192;
    if(!entry.inView)tileCache.unpin?.(entry.district);
   }
   if(entry.inView===false)continue;
   const local={...car,x:car.x-ox*30,y:car.y-oy*30,z:car.z+ref(this.active.scene)-ref(entry.scene)};
   if(method==='draw'&&args[0]){const v=args[0];entry.district.requestView({x0:v.x0-ox,x1:v.x1-ox,y0:v.y0-oy,y1:v.y1-oy},local,1);}
   ctx.save();ctx.translate(ox,oy);entry.district[method](ctx,local,...args);if(method==='draw')entry.parked.draw(ctx);ctx.restore();
  }
 }
 retry(){for(const [key,entry]of this.entries)if(entry.state==='failed'){this.entries.delete(key);this.attempts.delete(key);this.retries.add(key);}for(const e of this.entries.values())e.district?.retry();}
}
