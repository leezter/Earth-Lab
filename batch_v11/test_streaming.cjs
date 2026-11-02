const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const {WorldStream}=await import(pathToFileURL(path.join(__dirname,'web/streaming.js')));
 const MiB=1024**2,frame={id:'authored-fixture',origin:[0,0]};
 const scene=(x=0,y=0)=>({world_cell:{frame,x,y},terrain:{source:{absolute_reference_m:0}}});
 let disposed=0,loads=0,requests=0;
 const entry=(id,x=0,y=0)=>({id,scene:scene(x,y),district:{decodedBytes:144*MiB,dispose(){disposed++;}},parked:{decodedBytes:0,dispose(){}}});
 const make=()=>new WorldStream({message(){},activate(){return true;},async load(){loads++;return {district:{decodedBytes:144*MiB,dispose(){disposed++;}},parked:{decodedBytes:0,dispose(){}}};}});
 const mock=(stream,jobBytes=144*MiB)=>{stream.request=async(url,options)=>{
  requests++;
  if(url==='/api/world/generate')return {id:'east',status:'built',acceptance:{decoded_image_bytes:jobBytes}};
  if(url.startsWith('/api/world/seam'))return {status:'passed'};
  if(url.startsWith('/api/data'))return {scene:scene(1,0)};
  throw Error(url);
 };};
 const stream=make();stream.reset(entry('centre'));mock(stream);
 assert.equal(stream.neighbours({x:-95*30,y:0,vx:5*30,vy:0,angle:0})[0].x,1,'Entering a cell must still prioritise terrain ahead');
 await stream.prepare({x:1,y:0},stream.generation);
 assert.equal(stream.entries.size,2);assert.equal(stream.decodedBytes,288*MiB);assert.equal(stream.edgeReady(91,0),true);
 assert.deepEqual(stream.bounds(),{x0:-96,y0:-96,x1:288,y1:96},'The camera may use only actually decoded neighbours');
 const before=stream.active;stream.update({x:97*30,y:0,angle:0,z:0},1000);
 assert.equal(stream.active.id,'east');assert.equal(stream.handoffs,1);assert.equal(stream.entries.get('0,0'),before);
 assert.equal(disposed,0,'A handoff must not release the newly active region');
 // Decode-budget refusal happens before images are allocated and retains playability.
 const bounded=make();bounded.reset(entry('centre'));mock(bounded,500*MiB);const previousLoads=loads;
 await bounded.prepare({x:1,y:0},bounded.generation);
 assert.equal(loads,previousLoads);assert.equal(bounded.active.id,'centre');assert.equal(bounded.edgeReady(91,0),false);
 // A scene switch while images are decoding releases the late images.
 const stale=make();stale.reset(entry('old'));mock(stale);let release;
 stale.load=()=>new Promise(resolve=>{release=resolve;});
 const pending=stale.prepare({x:1,y:0},stale.generation);
 while(!release)await new Promise(resolve=>setImmediate(resolve));
 stale.reset(entry('new'));const beforeDispose=disposed;
 release({district:{decodedBytes:144*MiB,dispose(){disposed++;}},parked:{dispose(){}}});await pending;
 assert.equal(stale.active.id,'new');assert.equal(stale.entries.size,1);assert.equal(disposed,beforeDispose+1);
 // Failed generation is not automatically retried on every render frame.
 const failed=make();failed.reset(entry('centre'));let failedCalls=0,retryFlag=false;
 failed.request=async(url,options)=>{failedCalls++;retryFlag=JSON.parse(options.body).retry;return {id:'bad',status:'failed',error:'retained unsupported geometry'};};
 await failed.prepare({x:1,y:0},failed.generation);
 failed.update({x:0,y:0,angle:0},2000);failed.update({x:0,y:0,angle:0},4000);
 assert.equal(failedCalls,1);failed.retry();await failed.prepare({x:1,y:0},failed.generation);
 assert.equal(failedCalls,2);assert.equal(retryFlag,true);
 console.log('Streaming handoff, decode budget, late-image disposal and explicit failure retry passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
