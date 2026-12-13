const assert=require('node:assert/strict');(async()=>{const {terrainHeight}=await import('./web/elevation.js');for(const offset of [0,384,-384]){const terrain={origin:[-1000,-1000],step:2000,heights:[[0,0],[0,0]],embankments:[{points:[[offset,0],[offset+5,0]],width:2,profile:[[0,5],[5+1e-12,5]]}]};assert.equal(terrainHeight(terrain,offset+6.25,0),0);assert.equal(terrainHeight(terrain,offset+4,0),5);}
const road={id:'road',points:[[0,0],[20,0]],width:4,profile:[[0,6],[20,6]]};
const ramp={...road,source_ids:['road'],profile:[[0,8],[20,8]]};
const shared={origin:[-100,-100],step:200,heights:[[0,0],[0,0]],road_profiles:[road],road_profile_grid:{'0,0':[0]},embankments:[ramp]};
assert.equal(terrainHeight(shared,10,0),8);
assert.equal(terrainHeight(shared,10,5),4);
assert.equal(terrainHeight(shared,10,9),0);
console.log('Translated JS embankment endpoint regression passed');})().catch(e=>{console.error(e);process.exitCode=1});