const assert=require('node:assert/strict'),path=require('node:path'),cp=require('node:child_process'),{pathToFileURL}=require('node:url');
(async()=>{
 const python=path.join(process.env.LOCALAPPDATA,'Programs/BeamNG.Earth.Berlin.Realism/.venv/Scripts/python.exe');
 const scene=JSON.parse(cp.execFileSync(python,['-c',"import sys,json;sys.path.insert(0,'batch_v13');from fixtures import scene;print(json.dumps(scene('flat')['scene']))"],{cwd:path.dirname(__dirname),encoding:'utf8'}));
 const closure={id:'osm:test',reason:'Unsupported layered road',visible_in_cell:true,parts:[[[[-2,-40],[2,-40],[2,40],[-2,40],[-2,-40]]]]};scene.road_closures=[closure];
 const {ElevationSystem}=await import(pathToFileURL(path.join(__dirname,'web/elevation.js')));
 const {drawClosures,closureSummary}=await import(pathToFileURL(path.join(__dirname,'web/closures.js')));
 const e=new ElevationSystem(scene);assert(!e.resolve(0,0,'terrain').supported);assert(e.resolve(10,0,'terrain').supported);
 global.window={planck:{Vec2:(x,y)=>({x,y})}};
 const body={setTransform(){},setLinearVelocity(){},setAngularVelocity(){}};
 const car={x:10*30,y:0,z:0,angle:0,length:120,width:60,surfaceId:'terrain',safePose:{x:-10*30,y:0,z:0,angle:0,surfaceId:'terrain'},physics:{planckBody:body}};
 assert(!e.afterStep(car,car.safePose,30),'A high-speed sweep must not tunnel through closure');assert.equal(car.x,-300);assert.equal(car.physics.planckBody,body);assert(e.lastClosure);
 assert(!e.supportFootprint({...car,x:-3*30},30),'Car corners cannot enter a closure');
 global.Path2D=class{constructor(){this.lines=0;}moveTo(){}lineTo(){this.lines++;}closePath(){}};
 let fills=0,strokes=0,hatches=0;const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},moveTo(){},lineTo(){},closePath(){},fill(){fills++;},stroke(path){strokes++;hatches=path.lines;}};
 drawClosures(ctx,scene);assert(fills>0&&strokes===2&&hatches>20&&hatches<40);assert.match(closureSummary(scene),/closed road/);
 console.log('Closure support rejection, swept blocking, same-body recovery, footprint and visible hatching passed');
})().catch(e=>{console.error(e);process.exitCode=1});
