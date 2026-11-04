// Shared decoded-package LRU. Metadata and retained disk output have separate lifetimes.
export class TileCache {
 constructor(budget=384*1024**2){this.budget=budget;this.entries=new Map();this.pending=new Map();this.pins=new Map();this.reserved=0;this.evictions=0;this.tail=Promise.resolve();}
 get decodedBytes(){return [...this.entries.values()].reduce((sum,e)=>sum+e.bytes,0);}
 get(key){const entry=this.entries.get(key);if(entry){this.entries.delete(key);this.entries.set(key,entry);}return entry;}
 pin(owner,keys){this.pins.set(owner,new Set(keys));}
 unpin(owner){this.pins.delete(owner);}
 protected(key){return [...this.pins.values()].some(set=>set.has(key));}
 reserve(bytes){
  if(bytes>this.budget)throw Error('One detailed tile exceeds the image budget');
  for(const [key,entry]of this.entries){
   if(this.decodedBytes+this.reserved+bytes<=this.budget)break;
   if(this.protected(key))continue;
   this.entries.delete(key);for(const image of entry.images)image.close();this.evictions++;
  }
  if(this.decodedBytes+this.reserved+bytes>this.budget)throw Error('Visible detail exceeds the image budget; map preview retained');
  this.reserved+=bytes;
 }
 load(key,record,url){
  if(this.entries.has(key))return Promise.resolve(this.get(key));
  if(this.pending.has(key))return this.pending.get(key);
  const promise=this.tail.catch(()=>{}).then(async()=>{
   const bytes=record.acceptance.decoded_bytes;let reserved=false;const images=[];
   try{
    this.reserve(bytes);reserved=true;
    for(const item of [record.ground,...record.patches]){
     const response=await fetch(url+item.name);if(!response.ok)throw Error('Detailed tile image unavailable');
     const bytes=await response.arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
     if(hash!==item.sha256)throw Error('Detailed tile image is damaged; retry its details');
     const image=await createImageBitmap(new Blob([bytes]));images.push(image);
     if(image.width!==item.width||image.height!==item.height)throw Error('Detailed tile image dimensions differ');
    }
    const entry={record,images,bytes};this.entries.set(key,entry);return entry;
   }catch(error){for(const image of images)image.close();throw error;}
   finally{if(reserved)this.reserved-=bytes;this.pending.delete(key);}
  });
  this.pending.set(key,promise);this.tail=promise;return promise;
 }
}
export const tileCache=new TileCache();
