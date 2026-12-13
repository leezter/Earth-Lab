const assert=require('node:assert/strict');
(async()=>{
 const {network,pointAt}=await import('./web/traffic.js');
 const lane=(n,x,t={})=>({id:'osm-'+n+'-0',points:[[x,0],[x+40,0]],nodes:[String(n),String(n+1)],width:7,source_tags:t,connections:['osm-1-0','osm-2-0']});
 const scene={driving_left:true,surface_network:{surfaces:[lane(1,0),lane(2,40,{oneway:'yes'}),lane(3,80,{access:'private'})]}};
 let g=network(scene);assert.equal(g.lanes.size,3);
 const a=g.lanes.get('osm-1-0/1');assert.equal(a.next.length,1);assert(pointAt(a,10).y<0);
 scene.driving_left=false;scene.turn_rules=[{turn:{from:'1',to:'2',via:'2'},tags:{restriction:'no_straight_on'}}];
 g=network(scene);assert.equal(g.lanes.get(a.id).next.length,0);assert(pointAt(g.lanes.get(a.id),10).y>0);
 console.log('Traffic direction, access, lane offsets and prohibited turns passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
