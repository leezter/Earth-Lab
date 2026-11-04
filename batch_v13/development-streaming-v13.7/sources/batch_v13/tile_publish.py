"""Encode and independently accept one complete ground/overhead tile package."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json,sys,time
from PIL import Image
from region_integrity import prepared,tile,digest,check_freeze
from region_jobs import save,read
from publication_lock import publication


def publish(folder,descriptor):
    folder=Path(folder);root=Path(__file__).resolve().parent
    certificate=prepared(folder);check_freeze(root)
    scene=read(folder/'district-data.json')['scene'];record=read(descriptor)
    def encode(item):
        source=folder/'baked'/item['name'];target=folder/'baked/tiles'/(source.stem+'.webp')
        with Image.open(source)as im:
            image=im.convert('RGBA'if item.get('surface_id')else'RGB')
            image.save(target,quality=95,method=6,lossless=bool(item.get('surface_id')))
        return {**item,'name':target.name,'sha256':digest(target),'bytes':target.stat().st_size}
    (folder/'baked/tiles').mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=3)as executor:images=list(executor.map(encode,[record['ground']]+record['patches']))
    record.update(ground=images[0],patches=images[1:],content_identity=certificate['content_identity'])
    record['acceptance']=tile(folder,record,scene);record['status']='ready';record['published_unix']=time.time()
    with publication(folder):
        manifest=read(folder/'tile-manifest.json')if(folder/'tile-manifest.json').exists()else{
            'schema':1,'version':0,'tiles':{},'region_metres':384,'tiles_per_side':6,
            'tile_metres':64,'core_pixels':2048,'gutter_pixels':2,'content_identity':certificate['content_identity']}
        manifest['tiles'][f"{record['x']},{record['y']}"]=record;manifest['version']+=1
        job=read(folder/'job.json')
        manifest.setdefault('first_tile_seconds',time.time()-job['submitted_unix'])
        if len(manifest['tiles'])==36:manifest.setdefault('completed_seconds',time.time()-job['submitted_unix'])
        # Only this one renderer writes manifests. Clients see a complete package.
        save(folder/'tile-manifest.json',manifest)
    print(json.dumps({'tile':[record['x'],record['y']],'status':'ready','count':len(manifest['tiles'])}),flush=True)


if __name__=='__main__':publish(Path(sys.argv[1]),Path(sys.argv[2]))
