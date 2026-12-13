import {profiles} from './driving.js?v=13.1';
import {vehicleHeights} from './elevation.js';

const images=new Map();
export function artwork(profile){
 const url=profile.asset;
 if(!images.has(url)){const im=new Image();im.src=url;images.set(url,im);}
 return images.get(url);
}
export function garage(select,catalog){
 const road=document.createElement('optgroup'),race=document.createElement('optgroup');
 road.label='Street & service';race.label='Motorsport & special editions';select.replaceChildren(road,race);
 const original=Object.fromEntries(Object.entries(profiles).map(([k,p])=>[p.asset,k]));
 const seen=new Set(Object.keys(profiles));
 for(const item of catalog){
  const k=item.kind,street=!!item.mass;
  let key=original[item.asset]||(!seen.has(k)?k:k+'-'+item.variant);
  seen.add(k);
  const old=profiles[k]||profiles.GT;
  profiles[key]={...old,baseKind:k,vehicleVariant:item.variant,visualWidth:item.width,
    visualLength:item.length,asset:item.asset,model:item};
  vehicleHeights[key]=item.height;
  const name=street?item.name:k+' · '+item.variant.replaceAll('_',' ');
  (street?road:race).append(new Option(name,key));
  if(street)artwork(profiles[key]);
 }
 select.value=profiles[localStorage.earthVehicle]?localStorage.earthVehicle:'Hatch';
}
export function fitBody(car){
 const p=car.model,U=30,l=car.visualLength*U,w=car.visualWidth*U;
 const collider=window.RacingVibesVehicleColliders;
 if(!p?.mass&&collider?.get(car.baseKind)){
  const original=car.kind;car.kind=car.baseKind;collider.apply(car);car.kind=original;
  const hull=collider.get(car.baseKind);
  car.colliderPolygons=car.colliderPolygons.map(poly=>poly.map(v=>({
   x:v.x*l/(hull.length*car.length/hull.baseLength),y:v.y*w/(hull.width*car.length/hull.baseLength)
  })));
 }else{
  car.colliderPolygons=[[[-.5,-.4],[-.44,-.5],[.42,-.5],[.5,-.37],[.5,.37],[.42,.5],[-.44,.5],[-.5,.4]].map(([x,y])=>({x:x*l,y:y*w}))];
 }
 car.colliderLength=l;car.colliderWidth=w;
 window.RacerPhysics.initCar(car,p?.mass?'GT':car.baseKind);
}
export function paintVehicle(ctx,p,brake,reverse,now,night,turn=0,spray=0){
 const l=p.visualLength,w=p.visualWidth,im=artwork(p);
 if(spray>.05)for(const side of [-1,1]){
  const x=side*w*.4;
  ctx.save();ctx.translate(x,l*.45);ctx.rotate(-side*.1);ctx.scale(.56,1+3*spray);
  const g=ctx.createRadialGradient(0,.15,0,0,.7,1);
  g.addColorStop(0,'rgba(189,211,218,'+Math.min(.6,spray*.48)+')');g.addColorStop(1,'#93b7c600');
  ctx.fillStyle=g;ctx.fillRect(-1,0,2,2);ctx.restore();
 }
 ctx.fillStyle='#06172555';ctx.beginPath();ctx.roundRect(-w/2+.11,-l/2+.16,w,l,.26);ctx.fill();
 if(im.complete&&im.naturalWidth){
  const h=p.model?.scale||l,b=p.model?.scale?h/2:w;
  ctx.drawImage(im,-b/2,-h/2,b,h);
 }else{ctx.fillStyle='#7390a0';ctx.fillRect(-w/2,-l/2,w,l);}
 for(const sign of [-1,1]){
  const x=sign*w*.32;
  if(night>.09){
   ctx.save();ctx.translate(x,-l/2);ctx.scale(4.7,20);
   const beam=ctx.createRadialGradient(0,-.17,.02,0,-.24,.81);
   beam.addColorStop(0,'rgba(255,244,198,'+night*.44+')');beam.addColorStop(.58,'rgba(255,228,154,'+night*.14+')');beam.addColorStop(1,'#fffae000');
   ctx.fillStyle=beam;ctx.beginPath();ctx.moveTo(-.12,0);ctx.lineTo(-1.3,-1.1);ctx.lineTo(1.3,-1.1);ctx.lineTo(.12,0);ctx.fill();ctx.restore();
  }
  ctx.fillStyle=night>.09?'#fffecc':'#dae2e3';ctx.fillRect(x-.17,-l*.47,.34,.11);
  ctx.fillStyle=sign===turn&&now%850<400?'#ffac21':reverse?'#fff':brake?'#ff3217':'#aa2a26';
  ctx.fillRect(x-.18,l*.45,.36,brake?.2:.12);
  if(p.emergency&&!document.getElementById('reduce').checked){
   ctx.fillStyle=(now%500<250)===(sign>0)?'#56bfff':'#ff4132';
   ctx.fillRect(sign*w*.18-.25,p.baseKind==='Ambulance'?-l*.3:-.2,.5,.21);
  }
 }
}
