"""One validated, content-hashed model and mesh preparation for all 36 tiles."""
from pathlib import Path
import sys,os,json,time,hashlib,subprocess,traceback
ROOT=Path(__file__).resolve().parent;sys.path.insert(0,str(ROOT));sys.path.insert(1,str(ROOT.parent))
from network_runtime import configure,SourceUnavailable
configure()
import region_jobs as jobs
from performance import Timings
import performance
from region_integrity import check_freeze,digest

folder=jobs.folder(sys.argv[1]);job=jobs.read(folder/'job.json');started=time.monotonic()
os.environ['EARTH_PERFORMANCE_PROFILE']='fast'
os.environ['EARTH_WORLD_LAT']=str(job['world_cell']['frame']['origin'][0])
os.environ['EARTH_WORLD_CELL']=json.dumps(job['world_cell'])
timings=Timings(folder/'preparation-timings.json');performance.ACTIVE=timings
try:
    job.update(status='preparing',worker_pid=os.getpid());jobs.save(folder/'job.json',job)
    freeze=check_freeze(ROOT)
    if job['renderer_freeze']!=freeze['id']:raise ValueError('Renderer changed; generate a fresh area')
    with timings.stage('shared source and surface preparation'):
        if job['world_cell']['frame']['fixture']:
            from region_fixture import scene
            data=scene(job['world_cell']['frame']['fixture'],job['world_cell'],[job['lat'],job['lon']])
        else:
            import scene_builder
            data=scene_builder.scene(job['lat'],job['lon'])
    s=data['scene'];s['world_cell']=job['world_cell']
    with timings.stage('shared spatial and parked acceptance'):
        from job_validation import validate_parking,validate_spatial
        from parked_cars import attach
        validate_parking(s);validate_spatial(s);attach(s)
    inputs=data.pop('pavement_inputs');jobs.save(folder/'pavement-inputs.json',inputs)
    content={'freeze':freeze['id'],'inputs':inputs,'scene':s,'world':job['world_cell']}
    identity=hashlib.sha256(json.dumps(content,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    data['content_identity']=identity;data['renderer_freeze']=s['renderer_freeze']=freeze['id']
    s['bake']={'tile_url':'/baked/'+job['id']+'/','patches':[],'extent':[-192,-192,192,192],
               'tiles_per_side':6,'tile_metres':64,'tile_pixels':2048,'content_identity':identity,'incremental':True}
    jobs.save(folder/'district-data.json',data)
    with timings.stage('playable physics geometry acceptance'):
        from surface_network import validate
        from parked_cars import validate_cars
        validate(s['surface_network'],s['terrain']);validate_cars(s)
        from road_closures import validate_closures
        validate_closures(s)
        if check_freeze(ROOT)!=freeze:raise ValueError('Renderer changed during preparation')
        jobs.save(folder/'playable-acceptance.json',{'status':'passed','content_identity':identity,
            'files':{name:digest(folder/name)for name in ('district-data.json','pavement-inputs.json')},
            'scope':'Validated source geometry, terrain, support, spatial and parking checks; detailed meshes remain pending'})
    job.update(status='ready',content_identity=identity,preparation_seconds=time.monotonic()-started,
               prepared_unix=time.time(),preparation_runs=1,geometry_ready=True)
    job['road_closure_count']=sum(bool(c.get('visible_in_cell'))for c in s.get('road_closures',[]))
    jobs.save(folder/'job.json',job)
except Exception as error:
    job.update(status='failed',error=str(error),retryable=isinstance(error,SourceUnavailable))
    if isinstance(error,SourceUnavailable):
        job['error_kind']='source_unavailable';job['source']=error.source
        jobs.save(folder/'source-failure.json',{'source':error.source,'details':error.details})
    jobs.save(folder/'job.json',job)
    (folder/'preparation-failure.txt').write_text(traceback.format_exc());raise
finally:timings.save()
