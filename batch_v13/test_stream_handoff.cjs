const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const source=fs.readFileSync('batch_v13/web/streaming.js','utf8').replace("import {tileCache} from './tile-cache.js';","const tileCache={decodedBytes:0};");
 const {WorldStream}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const stream=new WorldStream({}),drawn=[],requested=[];
 const entry=x=>({id:String(x),scene:{world_cell:{x,y:0},terrain:{source:{absolute_reference_m:0}}},edges:new Set(),
  district:{requestView:v=>requested.push([x,v]),draw:()=>drawn.push(x)},parked:{draw(){}}});
 const a=entry(0),b=entry(1),c=entry(2);a.edges.add('1,0');b.edges.add('0,0');
 b.seam={status:'passed'};c.seam={status:'passed'};
 stream.entries=new Map([['0,0',a],['1,0',b],['2,0',c]]);stream.active=a;
 assert.deepEqual(stream.bounds(),{x0:-192,x1:576,y0:-192,y1:192});
 stream.active=b;
 assert(stream.connected(a),'Initial cell must stay visible after handoff despite having no incoming seam record');
 assert(!stream.connected(c),'An isolated or evicted chain must not become visible from a stale certificate');
 assert.deepEqual(stream.bounds(),{x0:-576,x1:192,y0:-192,y1:192});
 stream.draw({save(){},translate(){},restore(){}},'draw',{x:-191*30,y:0,z:0},{x0:-220,x1:-160,y0:-20,y1:20});
 assert.deepEqual(drawn,[0]);assert.deepEqual(requested[0],[0,{x0:164,x1:224,y0:-20,y1:20}]);
 b.edges.add('2,0');c.edges.add('1,0');assert(stream.connected(c));
 stream.entries.delete('1,0');stream.active=a;assert(!stream.connected(c));
 console.log('Reciprocal handoff bounds, initial-cell drawing, and evicted-chain exclusion passed');
})().catch(e=>{console.error(e);process.exitCode=1});
