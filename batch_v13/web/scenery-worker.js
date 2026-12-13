import {Preview,workerTextures} from './preview.js';
const ready=workerTextures();
self.onmessage=async({data:{id,scene}})=>{
 try{
  await ready;
  // Rasterize the large static preview on the worker's CPU canvas so
  // thousands of path fills don't queue in front of the driving canvas.
  const surface=new OffscreenCanvas(3072,3072),ctx=surface.getContext('2d',{willReadFrequently:true});
  ctx.scale(8,8);ctx.translate(192,192);
  new Preview(scene).paint(ctx);
  const image=surface.transferToImageBitmap();
  self.postMessage({id,image},[image]);
 }catch{self.postMessage({id});}
};
