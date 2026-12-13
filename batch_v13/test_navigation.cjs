const assert=require('node:assert/strict');
(async()=>{
 const {network}=await import('./web/traffic.js');
 const {routeTo}=await import('./web/navigation.js');
 const lane=(n,x)=>({id:'osm-'+n+'-0',points:[[x,0],[x+40,0]],nodes:[String(n),String(n+1)],width:7,source_tags:{oneway:'yes'},connections:['osm-1-0','osm-2-0']});
 const origin=[0,179.9998];
 const scene={world_cell:{frame:{origin}},origin,surface_network:{surfaces:[lane(1,0),lane(2,40)]}};
 const car={x:150,y:0,visualWidth:2},stream={edgeReady:()=>true};
 const lab={scene,car,stream,traffic:{graph:network(scene)}};
 const pin={lat:0,lon:origin[1]+70/111319.490793-360};
 const route=routeTo(lab,pin);
 assert.equal(route.steps.length,2);
 assert(Math.abs(route.metres-65)<1e-4);
 assert.equal(routeTo(lab,{lat:0,lon:origin[1]}),null);
 assert.equal(routeTo(lab,{lat:1,lon:origin[1]}),null);
 stream.edgeReady=x=>x<55;
 assert.equal(routeTo(lab,pin),null);
 console.log('Navigation respects one-way roads, the date line and closed edges');
})().catch(err=>{console.error(err);process.exitCode=1;});
