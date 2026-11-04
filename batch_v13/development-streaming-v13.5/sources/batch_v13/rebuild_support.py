"""Replay retained map/DEM facts through the corrected supporting-surface model.

Reuse only XY tessellations after independent coverage/plane acceptance. Images
are never reused. A cached Blender scene can be re-grounded only when its bridge
and overhead artifacts and building footprints are unchanged.
"""
import copy,hashlib,json,math,shutil,time
from pathlib import Path
import sys
sys.path.insert(1,str(Path(__file__).resolve().parent.parent))
import region_jobs as jobs
from region_integrity import playable,prepared,geometry,digest,check_freeze


def bridge_signature(scene):
    network=scene['surface_network']
    return {'decks':[s for s in network['surfaces']if s['kind']=='deck'],
            'obstacles':network['obstacles'],'overheads':scene.get('bridge_overheads',[])}


def reuse_roofs(buildings,retained):
    # Source context extends beyond the render crop. Reuse precisely the roofs
    # retained by the original crop, while keeping full context in playable data.
    current={(b['id'],json.dumps(b['parts'])):b for b in buildings}
    result=[]
    for previous in retained:
        building=current[(previous['id'],json.dumps(previous['parts']))]
        result.append({**building,'height':previous['height'],'mesh':previous['mesh'],
                       'industrial_inferred':previous.get('industrial_inferred')})
    return result


def rebuild(identifier):
    root=jobs.ROOT;source=jobs.folder(identifier);old_job=jobs.read(source/'job.json')
    snapshot=root/('development-'+old_job['renderer_freeze']);old=jobs.read(snapshot/'source-manifest.json')
    current=check_freeze(root)
    allowed={'batch_v13/terrain.py','batch_v13/bridge_system.py','batch_v13/region_jobs.py',
             'batch_v13/web/elevation.js','batch_v13/web/app.js','batch_v13/web/streaming.js',
             'batch_v13/rebuild_support.py','batch_v13/reproject_blender.py'}
    for name in set(old['source_hashes'])|set(current['source_hashes']):
        if name not in allowed and old['source_hashes'].get(name)!=current['source_hashes'].get(name):
            raise ValueError('Retained tessellation reuse refused: '+name)
    old_playable=playable(source);old_prepared=prepared(source)
    data=jobs.read(source/'district-data.json');old_scene=copy.deepcopy(data['scene']);old_mesh=jobs.read(source/'geometry.json')
    if old_scene['world_cell']['frame'].get('fixture'):raise ValueError('Use fresh fixture generation for authored scenes')
    terrain_input=copy.deepcopy(old_scene['terrain'])
    for key in ('surface_grid','road_profiles','road_profile_grid','roadbed_policy','roadbed_projection'):terrain_input.pop(key,None)
    terrain_input['embankments']=[]
    lat,lon=old_scene['origin'];anchor=old_scene['world_cell']['frame']['origin'][0]
    scale=111319.490793*math.cos(math.radians(anchor))
    xy=lambda p:[(p[0]-lon)*scale,-(p[1]-lat)*111319.490793]
    from bridge_system import enrich
    inputs=jobs.read(source/'pavement-inputs.json');enrich(data,inputs['osm'],xy,terrain_input=terrain_input)
    scene=data['scene']
    if 'baseline_matches'in old_scene['bridge_report']:scene['bridge_report']['baseline_matches']=old_scene['bridge_report']['baseline_matches']
    from parked_cars import attach,validate_cars
    from job_validation import validate_spatial,validate_parking
    from surface_network import validate
    validate_parking(scene);validate_spatial(scene);attach(scene);validate_cars(scene);validate(scene['surface_network'],scene['terrain'])
    world=scene['world_cell'];recipe={'frame':world['frame'],'x':world['x'],'y':world['y'],'freeze':current['id'],'attempt':0}
    identifier='region-'+hashlib.sha256(json.dumps(recipe,sort_keys=True).encode()).hexdigest()[:16]
    target=jobs.folder(identifier)
    if target.exists():raise ValueError('Target attempt exists; retain it')
    target.mkdir();(jobs.STORE/'frames').mkdir(exist_ok=True);jobs.save(jobs.STORE/'frames'/(world['frame']['id']+'.json'),world['frame'])
    provenance={'policy':'retained-facts-support-rebuild-v1','source_region':source.name,
        'source_renderer':old['id'],'renderer':current['id'],'source_playable':old_playable,'source_mesh':old_prepared,
        'acquisition':'retained map and DEM facts; no fresh acquisition',
        'support_model':'fresh supporting network, corrected terrain and parking acceptance',
        'mesh':'retained XY tessellations; fresh bridge meshes and repeated independent acceptance','image_reuse':False}
    content=hashlib.sha256(json.dumps(provenance,sort_keys=True).encode()).hexdigest()
    scene['renderer_freeze']=current['id'];scene['bake'].update(tile_url='/baked/'+identifier+'/',content_identity=content)
    data.update(renderer_freeze=current['id'],content_identity=content)
    mesh=copy.deepcopy(scene);mesh['flat']=old_mesh['flat']
    mesh['buildings']=reuse_roofs(scene['buildings'],old_mesh['buildings'])
    from bridge_geometry import prepare
    prepare(mesh)
    jobs.save(target/'district-data.json',data);jobs.save(target/'geometry.json',mesh)
    shutil.copy2(source/'pavement-inputs.json',target/'pavement-inputs.json')
    jobs.save(target/'playable-acceptance.json',{'status':'passed','content_identity':content,
        'files':{name:digest(target/name)for name in ('district-data.json','pavement-inputs.json')},
        'scope':'Fresh support/terrain, spatial and parking validation from retained facts'})
    jobs.save(target/'preparation-acceptance.json',geometry(target))
    can_reground=bridge_signature(old_scene)==bridge_signature(scene)and(source/'prepared-scene.blend').exists()
    if can_reground:
        record=jobs.read(source/'blender-scene.json')
        if digest(source/'prepared-scene.blend')!=record['sha256']or digest(source/'geometry.json')!=record['geometry_sha256']:
            raise ValueError('Cached Blender scene failed its original binding')
        shutil.copy2(source/'prepared-scene.blend',target/'prepared-scene.blend')
        old_terrain_path=target/'blender-source-terrain.json';jobs.save(old_terrain_path,old_scene['terrain'])
        jobs.save(target/'blender-source-buildings.json',old_mesh['buildings'])
        jobs.save(target/'blender-scene.json',{'sha256':record['sha256'],'geometry_sha256':digest(target/'geometry.json'),
            'pending_ground_reprojection':True,'source_terrain_sha256':digest(old_terrain_path),
            'source_buildings_sha256':digest(target/'blender-source-buildings.json'),
            'source_terrain_module':str(snapshot/'sources/batch_v13/terrain.py'),
            'source_terrain_module_sha256':old['source_hashes']['batch_v13/terrain.py']})
    provenance['cached_blender_reprojection']=can_reground;jobs.save(target/'support-rebuild.json',provenance)
    job={**old_job,'id':identifier,'status':'ready','renderer_freeze':current['id'],'content_identity':content,
         'submitted_unix':time.time(),'preparation_seconds':0,'preparation_runs':0,'preparation_cache_hit':True,
         'reuse_provenance':'support-rebuild.json'}
    job.pop('worker_pid',None);jobs.save(target/'job.json',job)
    order=sorted([(x,y)for y in range(6)for x in range(6)],key=lambda p:(p[0]-2.5)**2+(p[1]-2.5)**2)
    jobs.save(target/'tile-requests.json',{'version':1,'tiles':{f'{x},{y}':1000+i for i,(x,y)in enumerate(order if job['requested_all_tiles']else order[:9])}})
    return jobs.snapshot(identifier)


if __name__=='__main__':
    import sys
    print(json.dumps(rebuild(sys.argv[1]),indent=2))
