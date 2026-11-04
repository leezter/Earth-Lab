"""Explicitly adopt a retained preparation after a scheduler-only revision.

This is input/mesh/Blender-scene reuse, never a fresh acquisition or construction
benchmark. It refuses changed geometry, materials, physics or validation code.
Accepted images are not copied: the new identity renders its own packages.
"""
from pathlib import Path
import hashlib,json,shutil,time
import region_jobs as jobs
from region_integrity import playable,prepared,geometry,digest,check_freeze


def reuse(identifier):
    source=jobs.folder(identifier);old_job=jobs.read(source/'job.json')
    old=jobs.read(jobs.ROOT/('development-'+old_job['renderer_freeze'])/'source-manifest.json')
    current=check_freeze(jobs.ROOT)
    allowed={'batch_v13/region_jobs.py','batch_v13/incremental_render.py',
             'batch_v13/web/baked.js','batch_v13/web/streaming.js',
             'batch_v13/reuse_preparation.py'}
    for name in set(old['source_hashes'])|set(current['source_hashes']):
        if name not in allowed and old['source_hashes'].get(name)!=current['source_hashes'].get(name):
            raise ValueError('Preparation reuse refused: input kernel changed: '+name)
    source_playable=playable(source);source_prepared=prepared(source)
    world=old_job['world_cell'];frame=world['frame']
    recipe={'frame':frame,'x':world['x'],'y':world['y'],'freeze':current['id'],'attempt':0}
    new_id='region-'+hashlib.sha256(json.dumps(recipe,sort_keys=True).encode()).hexdigest()[:16]
    target=jobs.folder(new_id)
    if target.exists():raise ValueError('Target identity already exists; preserve its existing attempt')
    target.mkdir();(jobs.STORE/'frames').mkdir(exist_ok=True)
    jobs.save(jobs.STORE/'frames'/(frame['id']+'.json'),frame)
    provenance={'policy':'scheduler-only-preparation-reuse-v1','source_region':identifier,
        'source_renderer':old['id'],'target_renderer':current['id'],
        'source_playable':source_playable,'source_prepared':source_prepared,
        'acquisition':'retained inputs; no fresh acquisition',
        'mesh_construction':'retained mesh; independent acceptance repeated',
        'image_reuse':False}
    content=hashlib.sha256(json.dumps(provenance,sort_keys=True).encode()).hexdigest()
    data=jobs.read(source/'district-data.json');g=jobs.read(source/'geometry.json')
    for s in (data['scene'],g):
        s['renderer_freeze']=current['id'];s['bake']['content_identity']=content
        s['bake']['tile_url']='/baked/'+new_id+'/'
    data.update(renderer_freeze=current['id'],content_identity=content)
    jobs.save(target/'district-data.json',data);jobs.save(target/'geometry.json',g)
    shutil.copy2(source/'pavement-inputs.json',target/'pavement-inputs.json')
    jobs.save(target/'playable-acceptance.json',{'status':'passed','content_identity':content,
        'files':{name:digest(target/name)for name in ('district-data.json','pavement-inputs.json')},
        'scope':source_playable['scope'],'reuse_provenance':'preparation-reuse.json'})
    started=time.monotonic();certificate=geometry(target);jobs.save(target/'preparation-acceptance.json',certificate)
    if(source/'prepared-scene.blend').exists():
        original=jobs.read(source/'blender-scene.json')
        if digest(source/'prepared-scene.blend')!=original['sha256']or digest(source/'geometry.json')!=original['geometry_sha256']:
            raise ValueError('Retained Blender scene differs from its bound mesh')
        shutil.copy2(source/'prepared-scene.blend',target/'prepared-scene.blend')
        jobs.save(target/'blender-scene.json',{'sha256':original['sha256'],
            'geometry_sha256':digest(target/'geometry.json'),'reuse_provenance':'preparation-reuse.json'})
    provenance['repeated_mesh_acceptance_seconds']=time.monotonic()-started
    jobs.save(target/'preparation-reuse.json',provenance)
    jobs.save(target/'job.json',{**old_job,'id':new_id,'status':'ready','geometry_ready':True,
        'renderer_freeze':current['id'],'content_identity':content,'submitted_unix':time.time(),
        'preparation_seconds':0,'preparation_runs':0,'preparation_cache_hit':True,
        'reuse_provenance':'preparation-reuse.json','requested_all_tiles':True})
    order=sorted([(x,y)for y in range(6)for x in range(6)],key=lambda p:(p[0]-2.5)**2+(p[1]-2.5)**2)
    jobs.save(target/'tile-requests.json',{'version':1,'tiles':{f'{x},{y}':1000+i for i,(x,y)in enumerate(order)}})
    return jobs.snapshot(new_id)


if __name__=='__main__':
    import sys
    print(json.dumps(reuse(sys.argv[1]),indent=2))
