const $=id=>document.getElementById(id);
export function initControls(){
 const ids=['time-mode','time-scale','weather','local-date','zoom','density','side','traffic-sound','weather-sound','engine','road-sound','ambience','reduce','signals'];
 const prefs=JSON.parse(localStorage.earthSettings||'{}');
 const refresh=()=>{
  $('manual-time').hidden=$('time-mode').value==='live';
  for(const id of ids){const el=$(id);prefs[id]=el.type==='checkbox'?el.checked:el.value;}
  localStorage.earthSettings=JSON.stringify(prefs);
 };
 for(const id of ids){
  const el=$(id);
  if(id in prefs){if(el.type==='checkbox')el.checked=prefs[id];else el.value=prefs[id];}
  el.addEventListener('change',refresh);
 }
 refresh();
 const actions={KeyW:'Drive',KeyS:'Brake',KeyA:'Left',KeyD:'Right',KeyP:'Pause',KeyR:'Recover'};
 const bindings=JSON.parse(localStorage.earthBindings||'{}');
 for(const [code,label]of Object.entries(actions)){
  const b=document.createElement('button');
  const update=()=>b.textContent=label+' · '+(bindings[code]||code).replace('Key','');
  b.onclick=()=>{
   b.textContent='Press a key';
   const bind=e=>{
    e.preventDefault();e.stopImmediatePropagation();
    if(e.code!=='KeyM'&&e.code!=='KeyL'&&/^Key[A-Z]$/.test(e.code)){
     if(Object.keys(actions).every(k=>k===code||(bindings[k]||k)!==e.code))bindings[code]=e.code;
    }
    localStorage.earthBindings=JSON.stringify(bindings);update();
   };
   window.addEventListener('keydown',bind,{capture:true,once:true});
  };
  update();$('bindings').append(b);
 }
 return code=>Object.keys(actions).find(k=>(bindings[k]||k)===code)||(actions[code]?null:code);
}

export class Sound{
 constructor(){
  const init=()=>{
   if(this.ctx||!window.AudioContext)return;
   const a=this.ctx=new AudioContext();
   const tone=this.tone=a.createOscillator();tone.type='triangle';
   const gain=this.gain=a.createGain();gain.gain.value=0;tone.connect(gain);gain.connect(a.destination);tone.start();
   const buffer=a.createBuffer(1,a.sampleRate*2,a.sampleRate),data=buffer.getChannelData(0);
   for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
   this.noise=[650,2800,160,420].map(freq=>{
    const src=a.createBufferSource(),filter=a.createBiquadFilter(),volume=a.createGain();
    src.buffer=buffer;src.loop=true;filter.type='lowpass';filter.frequency.value=freq;volume.gain.value=0;
    src.connect(filter);filter.connect(volume);volume.connect(a.destination);src.start();return volume;
   });
  };
  window.addEventListener('keydown',init,{once:true});window.addEventListener('pointerdown',init,{once:true});
  document.addEventListener('visibilitychange',()=>{if(this.ctx)document.hidden?this.ctx.suspend():this.ctx.resume();});
 }
 step(car,env,paused,drivers){
  if(!this.ctx)return;
  const speed=car?Math.hypot(car.vx,car.vy)/30:0,t=this.ctx.currentTime;
  const level=paused||!car?0:1;
  this.tone.frequency.setTargetAtTime((car?.visualLength>6?32:55)+Math.min(190,(car?.gearbox?.state?.rpm||speed*125)/35),t,.08);
  this.gain.gain.setTargetAtTime(level*+$('engine').value*.0012*(.3+Math.min(1,speed/10)),t,.09);
  this.noise[0].gain.setTargetAtTime(level*+$('road-sound').value*.002*Math.min(1,speed/28),t,.08);
  this.noise[1].gain.setTargetAtTime(level*+$('weather-sound').value*.002*env.rain,t,.2);
  let passing=0;
  if(car)for(const d of drivers){
   const distance=Math.hypot(d.x-car.x/30,d.y-car.y/30);
   passing+=Math.max(0,1-distance/45)**2*(.25+d.speed/12);
  }
  this.noise[2].gain.setTargetAtTime(level*+$('traffic-sound').value*.005*Math.min(2,passing),t,.12);
  this.noise[3].gain.setTargetAtTime(level*+$('ambience').value*.0003*Math.min(2,env.wind/14),t,.3);
 }
}
