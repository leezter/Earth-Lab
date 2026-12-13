const assert=require('node:assert/strict');
(async()=>{
 const {sun,condition,localEpoch}=await import('./web/environment.js');
 assert(sun(new Date('2026-03-20T12:00Z'),0,0)>85);
 assert(sun(new Date('2026-12-21T12:00Z'),80,0)<0);
 assert.equal(localEpoch('2026-07-12T12:00','Europe/Berlin'),Date.parse('2026-07-12T10:00Z'));
 assert.equal(localEpoch('2026-01-12T12:00','Asia/Kathmandu'),Date.parse('2026-01-12T06:15Z'));
 for(const [code,value]of [[0,'clear'],[95,'storm'],[71,'snow'],[45,'fog'],[65,'heavy-rain']])assert.equal(condition({weather_code:code}),value);
 console.log('Solar time, time zones and weather profiles passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
