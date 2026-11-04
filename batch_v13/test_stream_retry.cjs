const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const code=fs.readFileSync('batch_v13/web/streaming.js','utf8').replace("import {tileCache} from './tile-cache.js';","const tileCache={decodedBytes:0};");
 const {WorldStream}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const district=()=>({detailState:{ready:0},prefetch(){},retry(){},dispose(){}});
 const scene=x=>({world_cell:{x,y:0,frame:{id:'test'}}});
 const make=()=>{const stream=new WorldStream({load:async()=>({district:district(),parked:{decodedBytes:0}}),activate:()=>true,message:text=>{stream.messageText=text;}});stream.reset({id:'root',scene:scene(0),district:district(),parked:{decodedBytes:0}});return stream;};
 const car={x:0,y:0,vx:1,vy:0,angle:0};
 const stream=make(),requests=[];let unavailable=true;
 stream.request=async(url,options)=>{
  if(url==='/api/world/generate'){requests.push(JSON.parse(options.body));return unavailable?{status:'failed',error:'Controlled map-source outage',retryable:true}:{id:'next',geometry_ready:true,status:'ready'};}
  if(url.startsWith('/api/world/seam'))return {status:'passed'};
  if(url.startsWith('/api/data'))return {scene:scene(1)};
  return {};
 };
 await stream.prepare({x:1,y:0});assert(stream.entries.get('1,0').retryAt);assert.match(stream.messageText,/blocked.*outage/);
 stream.entries.get('1,0').retryAt=Date.now()-1;unavailable=false;stream.update(car,2000);
 for(let i=0;i<10;i++)await Promise.resolve();
 assert.equal(stream.entries.get('1,0').state,'ready');assert.equal(requests[1].retry,true);assert(stream.linked(stream.entries.get('1,0')));
 const bounded=make();bounded.request=async()=>({status:'failed',error:'Controlled outage',retryable:true});
 for(let i=0;i<4;i++)await bounded.prepare({x:1,y:0});
 assert(!bounded.entries.get('1,0').retryAt);assert.match(bounded.boundaryStatus(186,0),/Retry scenery/);
 const permanent=make();permanent.request=async()=>({status:'failed',error:'Unsupported mapped ordering',retryable:false});
 await permanent.prepare({x:1,y:0});assert(!permanent.entries.get('1,0').retryAt);assert.match(permanent.messageText,/Unsupported mapped ordering/);
 const mismatch=make();mismatch.request=async url=>url==='/api/world/generate'?{id:'mismatch',status:'ready',geometry_ready:true}:{status:'rejected',geometry_difference_m2:{roads:.4},geometry_tolerance_m2:.1};
 await mismatch.prepare({x:1,y:0});assert.match(mismatch.boundaryStatus(186,0),/do not align/);assert(!mismatch.entries.get('1,0').retryAt);assert(!mismatch.linked(mismatch.entries.get('1,0')));
 console.log('Temporary-source recovery, bounded backoff, and permanent-boundary diagnostics passed');
})().catch(e=>{console.error(e);process.exitCode=1});
