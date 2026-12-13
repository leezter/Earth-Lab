import {terrainHeight,profileAt,vehicleHeights,projectLine} from './elevation.js';

export function verticalOverlap(a0,a1,b0,b1){return a1>b0+.01&&b1>a0+.01;}
export function obstacleInterval(obstacle,x,y,terrain){
 if(obstacle.kind==='rail'){
  const p=projectLine([obstacle.a,obstacle.b],x,y),length=Math.hypot(obstacle.b[0]-obstacle.a[0],obstacle.b[1]-obstacle.a[1]);
  const t=p.station/Math.max(length,1e-9),base=obstacle.za+(obstacle.zb-obstacle.za)*t;return [base-.05,base+obstacle.height];
 }
 if(obstacle.kind==='ground'){
  const z=terrainHeight(terrain,x,y);return [z-.3,z+obstacle.height];
 }
 return [obstacle.zmin,obstacle.zmax];
}
// Index the exact edges once while preparing the neighbour. Activate only
// buckets within collision reach of a moving body, before the physics step.
const indices=new WeakMap(),bin=x=>Math.floor(x/20);
export function indexObstacles(elevation,buildings,boundarySolids,parkedCars=[]){
 if(indices.has(elevation))return indices.get(elevation);
 const grid=new Map();
 const obstacles=[...elevation.network.obstacles];
 for(const c of elevation.scene.road_closures||[])obstacles.push({kind:'closure',parts:c.parts,zmin:-1e9,zmax:1e9,reason:c.reason});
 for(const car of parkedCars)obstacles.push({kind:'parked-car',parts:car.parts,zmin:car.zmin,zmax:car.zmax});
 for(const b of buildings)obstacles.push({kind:'ground',parts:b.collision_parts||b.parts,height:Math.min(26,Math.max(5,b.height||12))});
 for(const b of boundarySolids)obstacles.push({kind:'ground',parts:b.parts,height:b.height||3.5});
 const edge=(a,b,obstacle)=>{
  if(Math.min(a[0],b[0])>198||Math.max(a[0],b[0])< -198||Math.min(a[1],b[1])>198||Math.max(a[1],b[1])< -198)return;
  if(Math.hypot(a[0]-b[0],a[1]-b[1])<.001)return;
  const record={a,b,obstacle};
  for(let i=bin(Math.max(-198,Math.min(a[0],b[0])));i<=bin(Math.min(198,Math.max(a[0],b[0])));i++)
   for(let j=bin(Math.max(-198,Math.min(a[1],b[1])));j<=bin(Math.min(198,Math.max(a[1],b[1])));j++){
    const key=i*64+j;
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(record);
   }
 };
 for(const obstacle of obstacles){
  if(obstacle.kind==='rail')edge(obstacle.a,obstacle.b,obstacle);
  else for(const part of obstacle.parts||[])for(const ring of part)for(let i=1;i<ring.length;i++)edge(ring[i-1],ring[i],obstacle);
 }
 indices.set(elevation,grid);return grid;
}
export function installCollision(car,elevation,buildings,boundarySolids,units=10,parkedCars=[]){
 const pl=window.planck,world=car.physics.planckBody.getWorld(),body=world.createBody({type:'static'});
 const grid=indexObstacles(elevation,buildings,boundarySolids,parkedCars);
 const fixtures=new Map(),active=new Set(),needed=new Set();
 function update(drivers){
  needed.clear();
  function include(x,y){
   const u=bin(x),v=bin(y);
   for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
    const key=i*64+j;
    if(grid.has(key))needed.add(key);
   }
  }
  include(car.x/units,car.y/units);
  for(const driver of drivers)include(driver.x,driver.y);
  for(const key of needed)if(!active.has(key)){
   active.add(key);
   for(const edge of grid.get(key)){
    const existing=fixtures.get(edge);
    if(existing){existing.refs++;continue;}
    const {a,b,obstacle}=edge;
    const fixture=body.createFixture(pl.Edge(pl.Vec2(a[0]*units/30,a[1]*units/30),pl.Vec2(b[0]*units/30,b[1]*units/30)),{friction:.5,restitution:.12});
    fixture.setUserData({earthObstacle:obstacle});fixtures.set(edge,{fixture,refs:1});
   }
  }
  for(const key of active)if(!needed.has(key)){
   active.delete(key);
   for(const edge of grid.get(key)){
    const entry=fixtures.get(edge);
    if(--entry.refs===0){body.destroyFixture(entry.fixture);fixtures.delete(edge);}
   }
  }
 }
 const filter=contact=>{
  const a=contact.getFixtureA(),b=contact.getFixtureB(),obstacle=a.getUserData()?.earthObstacle||b.getUserData()?.earthObstacle;
  if(!obstacle)return;
  const vehicleBody=a.getUserData()?.earthObstacle?b.getBody():a.getBody();
  const driver=vehicleBody.getUserData()?.driver;
  if(!driver&&vehicleBody!==car.physics.planckBody)return;
  const pos=vehicleBody.getPosition(),x=pos.x*30/units,y=pos.y*30/units;
  const support=elevation.resolve(x,y,driver?.lane.road.id||car.surfaceId);
  const z=Number.isFinite(support.z)?support.z:(driver?.z??car.z);
  const [lo,hi]=obstacleInterval(obstacle,x,y,elevation.terrain);
  if(!verticalOverlap(z,z+(driver?.profile.model.height||vehicleHeights[car.kind]),lo,hi))contact.setEnabled(false);
 };
 world.on('pre-solve',filter);
 car.physics.planckBody.setBullet(true);
 update([]);
 return {get fixtures(){return fixtures.size;},body,update,dispose(){world.off('pre-solve',filter);world.destroyBody(body);}};
}
