const assert=require('node:assert/strict');
(async()=>{
 const {geo,local,direct}=await import('./web/projection.js');
 const {network,allowed}=await import('./web/traffic.js');
 const {closureAt}=await import('./web/closures.js');
 const {clearSpawn}=await import('./web/spawn.js');
 const frame={origin:[72,179.999],projection:'oblique-mercator-sphere-v1'};
 for(const x of [1,2604,104362]){
  const scene={world_cell:{frame,x,y:-100}};
  const [lat,lon]=geo(scene,182,155);
  const [u,v]=local(scene,lat,(lon+540)%360-180);
  assert(Math.hypot(u-182,v-155)<1e-5);
 }
 const route=direct([60,179.99],{lat:60,lon:-179.99});
 assert.equal(route.bearing,90);assert(Math.abs(route.metres-1113.2)<.1);
 const way=(n,a,b,more={})=>({id:'osm-'+n+'-0',points:[a,b],width:7,nodes:[String(n===1?1:2),String(n+1)],
  connections:['osm-1-0','osm-2-0','osm-3-0'],source_tags:{oneway:'yes',lanes:'2',...more}});
 const scene={surface_network:{surfaces:[way(1,[0,0],[50,0],{'turn:lanes':'left|through'}),
  way(2,[50,0],[50,-50]),way(3,[50,0],[100,0],{maxheight:'2.8'})]}};
 const graph=network(scene),left=graph.lanes.get('osm-1-0/1'),right=graph.lanes.get('osm-1-0/1/1');
 assert.equal(graph.lanes.size,6);assert(left.offset<right.offset);
 assert.deepEqual(left.next.map(l=>l.way),['2']);assert.deepEqual(right.next.map(l=>l.way),['3']);
 assert(!allowed(right.next[0],{model:{height:3},visualWidth:2,visualLength:6}));
 const sideStreet={road:{width:7},tags:{highway:'residential'},stops:[]};
 const large={model:{height:3.3},baseKind:'Coach',visualWidth:2.4,visualLength:11};
 assert(!allowed(sideStreet,large));
 assert(allowed({...sideStreet,stops:[20]},{...large,baseKind:'Bus'}));
 const closure={parts:[[[[4,-3],[6,-3],[6,3],[4,3],[4,-3]]]]};
 scene.road_closures=[closure];assert(closureAt(scene,5,0));assert(!closureAt(scene,3,0));
 const road={drive:true,width:7,lines:[[[-30,0],[30,0]]]};
 const spawn=clearSpawn([road],[closure],0,0,4,2,()=>true,9);
 assert(Math.cos(spawn.angle)<0);
 const remote={...road,lines:[[[90,-100],[90,100]]]};
 assert(!clearSpawn([remote],[],0,0,4,2));
 assert.equal(clearSpawn([remote],[],0,0,4,2,()=>true,15,Infinity).x,90);
 const {containsPart}=await import('./web/ground.js');
 const ring=r=>Array.from({length:101},(_,i)=>[r*Math.cos(i*Math.PI/50),r*Math.sin(i*Math.PI/50)]);
 const island=[ring(90),ring(32)];
 for(let y=-103;y<=103;y+=2)for(let x=-103;x<=103;x+=2){
  const r=Math.hypot(x,y);
  if(Math.abs(r-90)>.05&&Math.abs(r-32)>.05)assert.equal(containsPart([x,y],island),r<90&&r>32);
 }
 console.log('Long-trip map, turn lanes, clearance, closure indexing and spawn passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
