// Bounded per-scene sprites. Load under the existing scene loading state;
// no image decoding, cropping or canvas creation in the live frame loop.
const images=new Map();
export class ParkedCars {
 constructor(scene){
  this.cars=scene.parked_cars||[];this.images=new Map();this.disposed=false;this.decodedBytes=0;
  this.ready=Promise.all([...new Set(this.cars.map(c=>c.asset))].map(async asset=>{
   if(!images.has(asset)){
    const image=new Image();image.src=asset;
    images.set(asset,image.decode().then(()=>image).catch(()=>{images.delete(asset);return null;}));
   }
   const image=await images.get(asset);
   if(this.disposed||!image)return;
   this.images.set(asset,image);this.decodedBytes+=image.naturalWidth*image.naturalHeight*4;
  }));
 }
 draw(ctx){
  for(const car of this.cars){
   const image=this.images.get(car.asset);
   ctx.save();ctx.translate(car.x,car.y);ctx.rotate(car.angle+Math.PI/2);
   ctx.fillStyle='#426578';if(!image)ctx.fillRect(-car.width/2,-car.length/2,car.width,car.length);
   else {
    const scale=car.asset.startsWith('fleet/')?Math.max(car.length*1.03,car.width*2.15):0;
    const w=scale?scale/2:car.width,l=scale||car.length;
    ctx.drawImage(image,-w/2,-l/2,w,l);
   }ctx.restore();
  }
 }
 dispose(){this.disposed=true;for(const key of this.images.keys())images.delete(key);this.images.clear();this.decodedBytes=0;}
}
