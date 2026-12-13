const assert=require('node:assert/strict');
(async()=>{
 const {WorldStream}=await import('./web/streaming.js');
 const scene=(x,y)=>({world_cell:{x,y,frame:{id:'probe'}}});
 const load=()=>({district:{detailState:{ready:0},prefetch(){},dispose(){}},parked:{dispose(){}}});
 function simulation(){
  const s=new WorldStream({load,message(){},activate(){return true;}});
  s.reset({scene:scene(0,0),...load(),id:'0,0'});
  s.requests=[];
  s.request=async(url,opt)=>{
   if(url.includes('generate')){
    const {x,y}=JSON.parse(opt.body);s.requests.push([x,y]);
    return s.offline?{status:'failed',error:'temporary',retryable:true}:{geometry_ready:true,id:[x,y].join(',')};
   }
   if(url.includes('seam'))return {status:'passed'};
   if(url.includes('data'))return {scene:scene(...url.split('=')[1].split(',').map(Number))};
   return {};
  };
  return s;
 }
 const tick=async(s,x,v,i)=>{s.update({x:x*30,y:0,vx:v*30,vy:0,angle:0},i*1000);await new Promise(r=>setImmediate(r));};
 const s=simulation();
 for(let i=1;i<=12;i++)await tick(s,-180+i*25,25,i);
 assert.equal(s.requests.filter(([x])=>x===5).length,1);
 assert(s.state.loaded<=6);
 const reverse=simulation();reverse.offline=true;
 await tick(reverse,-181,-5,1);
 reverse.entries.get('-1,0').retryAt=Date.now()-1;
 reverse.offline=false;await tick(reverse,-186,0,8);
 assert.deepEqual(reverse.requests.at(-1),[-1,0]);assert(reverse.edgeReady(-187,0));
 assert(!reverse.edgeReady(-187,-187));
 const corner=simulation().corridor({x:175*30,y:175*30,vx:600,vy:600,angle:0});
 assert.deepEqual(corner.slice(0,3).map(c=>[c.x,c.y]),[[1,0],[0,1],[1,1]]);
 console.log('Reverse retry, diagonal corner and bounded lookahead passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
