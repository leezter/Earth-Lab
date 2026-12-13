import {Preview,workerTextures} from './preview.js';
const ready=workerTextures();
self.onmessage=async({data:{id,scene}})=>{
 try{
  await ready;
  const surface=new OffscreenCanvas(3072,3072),ctx=surface.getContext('2d');
  ctx.scale(8,8);ctx.translate(192,192);
  new Preview(scene).paint(ctx);
  const image=surface.transferToImageBitmap();
  self.postMessage({id,image},[image]);
 }catch{self.postMessage({id});}
};
