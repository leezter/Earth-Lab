// Weather is a separate, optional source. A forecast failure cannot block driving.
const D=Math.PI/180,clamp=x=>Math.min(1,Math.max(0,x));
export function sun(date,lat,lon){
 const d=date.getTime()/86400000-10957.5;
 const M=(357.5291+.98560028*d)*D;
 const L=M+D*(1.9148*Math.sin(M)+.02*Math.sin(2*M)+.0003*Math.sin(3*M)+282.9372);
 const dec=Math.asin(Math.sin(L)*Math.sin(23.439*D));
 const h=(280.16+360.9856235*d+lon)*D-Math.atan2(Math.sin(L)*Math.cos(23.439*D),Math.cos(L));
 return Math.asin(Math.sin(lat*D)*Math.sin(dec)+Math.cos(lat*D)*Math.cos(dec)*Math.cos(h))/D;
}
export function condition(v){
 const c=v.weather_code;
 if(c>=95)return 'storm';
 if(v.snowfall>0||c>=71&&c<=77||c===85||c===86)return 'snow';
 if(c===45||c===48||v.visibility<600)return 'fog';
 if(c>=51&&c<=57)return 'drizzle';
 if(v.precipitation>0||c>=61&&c<=82)return v.precipitation>=.8||[65,67,82].includes(c)?'heavy-rain':'rain';
 return v.cloud_cover>=65?'cloudy':'clear';
}
export function localEpoch(value,zone){
 const target=Date.parse(value+'Z');
 if(!zone)return target;
 let time=target;
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,dateStyle:'short',timeStyle:'medium',hourCycle:'h23'});
 for(let i=0;i<3;i++)time+=target-Date.parse(fmt.format(time).replace(' ','T')+'Z');
 return time;
}
const $=id=>document.getElementById(id);
export class Environment{
 constructor(){
  this.elapsed=0;this.next=0;this.manual=0;this.wet=0;this.snow=0;this.night=0;this.rain=0;this.type='clear';
  this.last='';this.zone=null;this.wind=0;this.weatherId='dry';
  this.seeds=Array.from({length:470},()=>[Math.random(),Math.random(),Math.random()]);
  this.lights=new WeakMap();
 }
 async refresh(point){
  if(this.busy||performance.now()<this.next)return;
  this.busy=true;const key=point.map(x=>+x.toFixed(2));
  try{
   const r=await fetch('/api/conditions?lat='+key[0]+'&lon='+key[1],{signal:AbortSignal.timeout(9000)});
   if(!r.ok)throw Error('Weather unavailable');
   const d=await r.json();
   if(!Number.isFinite(d.current.time))throw Error('Missing forecast');
   if(this.distant(key,this.point))return;
   this.source=d;this.zone=d.timezone;this.origin=key;
   this.next=performance.now()+600000;this.failed=false;
   this.fmt=new Intl.DateTimeFormat('en-GB',{timeZone:this.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  }catch{this.failed=true;this.next=performance.now()+60000;}
  finally{this.busy=false;}
 }
 distant(a,b){
  return Math.hypot(a[0]-b[0],((a[1]-b[1]+540)%360-180)*Math.cos(b[0]*D))>.045;
 }
 step(dt,paused,point){
  const live=$('time-mode').value==='live',weather=$('weather').value,scale=+$('time-scale').value;
  const [lat,lon]=point;
  if(this.point&&this.distant(this.point,point)){
   this.rain=0;this.wet=0;this.snow=0;this.next=0;this.failed=false;
  }
  this.point=point;
  if(this.origin&&this.distant(this.origin,point)){
   this.origin=null;this.source=null;this.zone=null;this.next=0;this.fmt=null;
  }
  if(live||weather==='live')this.refresh(point);
  if(!paused)this.elapsed+=dt;
  const input=$('local-date').value||'2026-06-21T14:00',signature=input+(this.zone||'')+live;
  if(signature!==this.last){
   this.manual=localEpoch(input,this.zone)-(this.zone?0:Math.round(lon/15)*3600000);
   this.last=signature;
  }
  if(!paused)this.manual+=1000*dt*scale;
  const stamp=live?Date.now():this.manual;
  const altitude=sun(new Date(stamp),lat,lon);
  this.night=clamp((6-altitude)/13);this.twilight=clamp(1-Math.abs(altitude-3)/10);
  const v=this.source?.current,age=v?(Date.now()/1000-v.time)/60:Infinity;
  this.type=weather==='live'?(age>=-20&&age<90?condition(v):'clear'):weather;
  const water={drizzle:.25,rain:.58,'heavy-rain':1,storm:1}[this.type]||0;
  this.wind=weather==='live'&&v&&age<90&&Number.isFinite(v.wind_speed_10m)?v.wind_speed_10m:14;
  if(!paused){
   this.rain+=(water-this.rain)*Math.min(1,dt*1.5);
   this.wet+=(water-this.wet)*Math.min(1,dt*(water>.1?.45:.035));
   this.snow=clamp(this.snow+dt*(this.type==='snow'?.1:-.033));
  }
  this.weatherId=this.snow>.18?'snow':this.wet>.68?'heavy-rain':this.wet>.12?'light-rain':'dry';
  if(!this.showAt||performance.now()>this.showAt){
   this.showAt=performance.now()+400;
   const fmt=this.fmt||new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'});
   const offset=this.zone?0:Math.round(lon/15)*3600000;
   const clock=fmt.format(stamp+offset);
   this.hour=Number(clock.slice(0,2));
   $('conditions').textContent=clock+(live&&!this.zone?' approx.':'')+' · '+this.type.replace('-',' ')+(weather==='live'&&v&&age<90?' · '+Math.round(v.temperature_2m)+'°C':'')+(weather==='live'&&age>30?' · '+(age<90?'stale':'fallback'):'');
   $('source').textContent=(this.zone||'Approximate solar time')+(weather==='live'?(v?' · Open-Meteo model '+fmt.format(v.time*1000)+' · '+Math.max(0,Math.round(age))+' min old':' · '+(this.failed?'Offline, clear fallback':'Updating weather…')):' · manual weather');
  }
 }
 shade(ctx,view){
  const {x0,y0,x1,y1}=view;
  const tint=c=>{ctx.fillStyle=c;ctx.fillRect(x0,y0,x1-x0,y1-y0);};
  if(this.snow)tint('rgba(245,248,255,'+this.snow*.52+')');
  if(this.wet||this.type==='cloudy')tint('rgba(38,59,80,'+(.12+this.wet*.2)+')');
  if(this.twilight)tint('rgba(247,141,69,'+this.twilight*.22+')');
  if(this.night)tint('rgba(4,13,39,'+this.night*.77+')');
 }
 illuminate(ctx,s,view){
  if(this.night<.02)return;
  if(!this.lights.has(s)){
   const lights=[];
   for(const f of s.furniture||[])if(/light|lamp/.test(f.kind))lights.push([...f.point,8,false]);
   for(const road of s.surface_network.surfaces){
    const t=road.source_tags||{};
    if(t.lit==='no'||road.kind!=='ground'||t.lit!=='yes'&&!/residential|primary|secondary|tertiary/.test(t.highway))continue;
    let station=0;
    for(let i=1;i<road.points.length;i++){
     const [a,b]=road.points[i-1],[x,y]=road.points[i],dx=x-a,dy=y-b,l=Math.hypot(dx,dy);
     if(!l)continue;
     for(let k=16+Math.ceil((station-16)/32)*32;k<station+l;k+=32){
      const offset=road.width/2+.5;
      lights.push([a+(dx*(k-station)-dy*offset)/l,b+(dy*(k-station)+dx*offset)/l,10,false]);
     }
     station+=l;
    }
   }
   for(const b of s.buildings||[]){
    if(b.seed%4===0)continue;
    const ring=b.parts[0][0],commercial=/commercial|retail|shop/.test(b.class)||!!b.name;
    for(let i=1;i<ring.length;i++){
     const [x,y]=ring[i-1],[X,Y]=ring[i],length=Math.hypot(X-x,Y-y);
     if(length<3)continue;
     for(let k=1.6;k<length;k+=4.5){
      if((b.seed+i+Math.floor(k))%3===0)continue;
      lights.push([x+(X-x)*k/length,y+(Y-y)*k/length,commercial?3:1.55,commercial?'shop':'window',Math.atan2(Y-y,X-x)]);
     }
    }
   }
   this.lights.set(s,lights);
  }
  ctx.save();ctx.globalAlpha=this.night;ctx.globalCompositeOperation='screen';
  for(const [x,y,r,kind,a]of this.lights.get(s)){
   if(x< -192||x>=192||y< -192||y>=192||x<view.x0-r||x>view.x1+r||y<view.y0-r||y>view.y1+r)continue;
   const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,kind==='shop'?'#69e7ff80':'#ffb34d73');g.addColorStop(1,'#ffa83e00');
   ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
   ctx.fillStyle=kind==='shop'?'#8bfbff':'#ffe6a1';ctx.save();ctx.translate(x,y);ctx.rotate(a||0);
   const length=kind==='shop'?2.4:kind?.87:.3;ctx.fillRect(-length/2,-.12,length,.24);ctx.restore();
  }
  ctx.restore();
 }
 precipitation(ctx,w,h){
  const snow=this.type==='snow',t=this.elapsed;
  ctx.save();ctx.setTransform(1,0,0,1,0,0);
  if(this.type==='fog'||this.rain>.7){
   const g=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.58);
   g.addColorStop(0,'#ccd5dd16');g.addColorStop(1,this.type==='fog'?'#dae1e6e6':'#b1bccb54');
   ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  }
  ctx.strokeStyle=snow?'#ffffffdd':'#bedfff66';ctx.lineWidth=snow?2.3:1;ctx.beginPath();
  for(let i=0;i<(snow?300:this.rain*390);i++){
   const [u,v,z]=this.seeds[i],x=(u+t*this.wind*(.4+z)/w)%1*w,y=(v+t*(.4+z)*(snow?.12:1.1))%1*h;
   ctx.moveTo(x,y);ctx.lineTo(x+(snow?.3:2),y+(snow?2:11+z*13));
  }
  ctx.stroke();ctx.restore();
 }
}
