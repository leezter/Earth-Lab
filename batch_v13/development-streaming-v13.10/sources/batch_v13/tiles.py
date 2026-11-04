"""Bounded concurrent encoding with unchanged WebP quality and effort."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
import hashlib,json,sys
from performance import policy,Timings

ROOT=Path(sys.argv[1]).resolve();Image.MAX_IMAGE_PIXELS=100000000
settings=policy();timings=Timings(ROOT/'encoding-timings.json')
out=ROOT/'baked/tiles';out.mkdir(exist_ok=True)
with timings.stage('decode ground atlas'):
 with Image.open(ROOT/'baked/street-6144.png') as source:im=source.convert('RGB')

def encode(task):
 record,box=task
 if box:image=im.crop(box)
 else:
  with Image.open(ROOT/'baked'/record['name']) as source:image=source.convert('RGBA')
 name=record['name'].rsplit('.',1)[0]+'.webp';target=out/name
 try:image.save(target,quality=95,lossless=not bool(box),method=settings['webp_method'])
 finally:image.close()
 return {**record,'name':name,'bytes':target.stat().st_size,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}

ground=[({'name':f'{x}_{y}.png'},(x*2048,y*2048,(x+1)*2048,(y+1)*2048))for y in range(3)for x in range(3)]
passes=[(record,None)for record in json.loads((ROOT/'baked/bridge-passes.json').read_text())]
with timings.stage('encode tiles and transparent passes',workers=settings['encoder_workers']):
 with ThreadPoolExecutor(max_workers=settings['encoder_workers'])as executor:encoded=list(executor.map(encode,ground+passes))
im.close();content=json.loads((ROOT/'district-data.json').read_text())['content_identity']
(ROOT/'baked/manifest.json').write_text(json.dumps({'metres':192,'pixels':6144,'pixels_per_metre':32,'tile_metres':64,'tile_pixels':2048,'extent':[-96,-96,96,96],'files':encoded[:9],'patches':encoded[9:],'content_identity':content},indent=2))
print('Baked tiles ready',sum(f['bytes']for f in encoded),'bytes')
