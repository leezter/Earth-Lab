"""Persistent shared-region preparation and a separate serial GPU-render queue."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib,json,math,os,re,subprocess,sys,threading,time
ROOT=Path(__file__).resolve().parent
STORE=ROOT/'custom';STORE.mkdir(exist_ok=True)
LOCK=threading.RLock();PREPARING=set();RENDERING=set()
PREPARE_POOL=ThreadPoolExecutor(max_workers=1,thread_name_prefix='region-preparation')
RENDER_POOL=ThreadPoolExecutor(max_workers=1,thread_name_prefix='region-render')


def read(path):return json.loads(Path(path).read_text(encoding='utf-8'))


def save(path,data):
    path=Path(path);temporary=path.with_suffix('.tmp')
    temporary.write_text(json.dumps(data,indent=2),encoding='utf-8')
    for attempt in range(8):
        try:temporary.replace(path);return
        except PermissionError:
            if attempt==7:raise
            time.sleep(.02*(attempt+1))


def folder(identifier):
    if not re.fullmatch('region-[0-9a-f]{16}',identifier):raise ValueError('Invalid region ID')
    return STORE/identifier


def snapshot(identifier):
    path=folder(identifier);job=read(path/'job.json')
    ready=(path/'preparation-acceptance.json').exists()and job['status']not in {'failed','queued','preparing'}
    manifest=read(path/'tile-manifest.json')if(path/'tile-manifest.json').exists()else{'tiles':{},'version':0}
    render=read(path/'render-state.json')if(path/'render-state.json').exists()else{}
    status=job['status']
    if ready:status='built'if len(manifest['tiles'])==36 else'rendering'if identifier in RENDERING else'ready'
    return {**job,'status':status,'geometry_ready':ready,'ready_tiles':len(manifest['tiles']),
            'tile_count':36,'manifest_version':manifest['version'],'render_status':render.get('status'),
            'detail_error':render.get('error'),'first_tile_seconds':manifest.get('first_tile_seconds'),
            'completed_seconds':manifest.get('completed_seconds')}


def catalog():return [snapshot(p.parent.name)for p in STORE.glob('region-*/job.json')]


def submit(lat=None,lon=None,frame=None,x=0,y=0,fixture=None,retry=False,all_tiles=True):
    if type(x)is not int or type(y)is not int or max(abs(x),abs(y))>10000:raise ValueError('Invalid region coordinates')
    frames=STORE/'frames';frames.mkdir(exist_ok=True)
    if frame:
        if not re.fullmatch('[0-9a-f]{16}',frame):raise ValueError('Invalid world frame')
        world=read(frames/(frame+'.json'))
    else:
        lat,lon=float(lat),float(lon)
        if not math.isfinite(lat+lon)or abs(lat)>83 or abs(lon)>179:raise ValueError('Choose coordinates within supported latitudes and longitudes')
        if fixture not in {None,'grid','bridge'}:raise ValueError('Invalid fixture')
        world={'origin':[round(lat,6),round(lon,6)],'fixture':fixture,'projection':'fixed-local-tangent-v1'}
        world['id']=hashlib.sha256(json.dumps(world,sort_keys=True).encode()).hexdigest()[:16]
        save(frames/(world['id']+'.json'),world)
    freeze=read(ROOT/'freeze.json')
    descriptor={'frame':world,'x':x,'y':y,'metres':384,'tiles_per_side':6}
    recipe={'frame':world,'x':x,'y':y,'freeze':freeze['id'],'attempt':time.time_ns()if retry else 0}
    identifier='region-'+hashlib.sha256(json.dumps(recipe,sort_keys=True).encode()).hexdigest()[:16]
    path=folder(identifier)
    with LOCK:
        if(path/'job.json').exists():
            result=snapshot(identifier)
            if result['geometry_ready']:
                from region_integrity import prepared
                prepared(path)
            result['preparation_cache_hit']=result['geometry_ready'];return result
        if len(PREPARING)>=4:raise ValueError('Preparation queue is full; current driving remains available')
        import shutil
        if shutil.disk_usage(ROOT).free<3*1024**3:raise ValueError('At least 3 GB free disk space is required')
        path.mkdir(exist_ok=True)
        a,b=world['origin'];lat=a-y*384/111319.490793;lon=b+x*384/(111319.490793*math.cos(math.radians(a)))
        if abs(lat)>84 or abs(lon)>180:raise ValueError('Region lies outside supported coordinates')
        job={'id':identifier,'name':('Synthetic grid'if world['fixture']else f'{a:.5f}, {b:.5f}')+f' · area {x}, {y}',
             'status':'queued','renderer_freeze':freeze['id'],'world_cell':descriptor,'lat':lat,'lon':lon,
             'submitted_unix':time.time(),'requested_all_tiles':all_tiles}
        save(path/'job.json',job)
        order=sorted([(tx,ty)for ty in range(6)for tx in range(6)],key=lambda p:(p[0]-2.5)**2+(p[1]-2.5)**2)
        save(path/'tile-requests.json',{'version':1,'tiles':{f'{tx},{ty}':1000+i for i,(tx,ty)in enumerate(order if all_tiles else order[:9])}})
        PREPARING.add(identifier);PREPARE_POOL.submit(prepare,identifier)
        return snapshot(identifier)


def prepare(identifier):
    path=folder(identifier)
    try:
        env={**os.environ,'PYTHONUNBUFFERED':'1','OMP_NUM_THREADS':'2'}
        with(path/'preparation.log').open('w')as log:
            result=subprocess.run([sys.executable,str(ROOT/'region_prepare.py'),identifier],cwd=ROOT.parent,env=env,
                stdout=log,stderr=subprocess.STDOUT,timeout=1800,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0))
        if result.returncode:raise RuntimeError('Shared preparation failed; see preparation.log')
        ensure_render(identifier)
    except Exception as error:
        job=read(path/'job.json')
        if job['status']!='failed':job.update(status='failed',error=str(error));save(path/'job.json',job)
    finally:
        with LOCK:PREPARING.discard(identifier)


def ensure_render(identifier,retry=False):
    with LOCK:
        path=folder(identifier)
        if not snapshot(identifier)['geometry_ready']or identifier in RENDERING:return
        state=read(path/'render-state.json')if(path/'render-state.json').exists()else{}
        if state.get('status')=='failed'and not retry:return
        requests=read(path/'tile-requests.json')['tiles'];ready=read(path/'tile-manifest.json')['tiles']if(path/'tile-manifest.json').exists()else{}
        if not(set(requests)-set(ready)):return
        if snapshot(identifier)['renderer_freeze']!=read(ROOT/'freeze.json')['id']:
            save(path/'render-state.json',{'status':'failed','error':'Renderer version changed; generate this area with the current edition to add details'})
            return
        save(path/'render-state.json',{'status':'queued'})
        RENDERING.add(identifier);RENDER_POOL.submit(render,identifier)


def render(identifier):
    path=folder(identifier);attempt=str(time.time_ns())
    try:
        from region_integrity import prepared,digest
        prepared(path)
        blender=ROOT.parent/'tools/blender-4.5.14-windows-x64/blender.exe'
        command=[str(blender),'--background']
        if(path/'prepared-scene.blend').exists():
            record=read(path/'blender-scene.json')
            if digest(path/'prepared-scene.blend')!=record['sha256']or digest(path/'geometry.json')!=record['geometry_sha256']:raise ValueError('Cached Blender scene integrity mismatch')
            command.append(str(path/'prepared-scene.blend'));script='incremental_render.py'
        else:command.append('--factory-startup');script='bake.py'
        command+=['--threads','4','--python-exit-code','1','--python',str(ROOT/script),'--','--work-dir',str(path),'--earth-python',sys.executable,'--run-id',attempt]
        with(path/('render-'+attempt+'.log')).open('w')as log:
            result=subprocess.run(command,cwd=ROOT.parent,stdout=log,stderr=subprocess.STDOUT,timeout=2400,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0))
        if result.returncode:raise RuntimeError('Detail rendering failed; see render-'+attempt+'.log')
    except Exception as error:save(path/'render-state.json',{'status':'failed','error':str(error),'run':attempt})
    finally:
        with LOCK:RENDERING.discard(identifier)
        ensure_render(identifier)


def request_tiles(identifier,tiles,retry=False):
    from layout import tile_bounds
    from publication_lock import publication
    if not isinstance(tiles,list)or len(tiles)>36:raise ValueError('At most 36 tile demands per request')
    for point in tiles:
        if not isinstance(point,list)or len(point)!=2:raise ValueError('Invalid tile request')
        tile_bounds(*point)
    with LOCK:
        path=folder(identifier);requests=read(path/'tile-requests.json');requests['version']+=1
        if retry and snapshot(identifier)['renderer_freeze']!=read(ROOT/'freeze.json')['id']:
            raise ValueError('This cached area uses an older renderer; generate it with the current edition to repair details')
        if retry and(path/'tile-manifest.json').exists():
            from region_integrity import digest
            with publication(path):
                manifest=read(path/'tile-manifest.json');changed=False
                for point in tiles:
                    key=','.join(map(str,point));record=manifest['tiles'].get(key)
                    if not record:continue
                    images=[record['ground']]+record.get('patches',[])
                    if any(not(path/'baked/tiles'/image['name']).is_file()or digest(path/'baked/tiles'/image['name'])!=image['sha256']for image in images):
                        save(path/('invalidated-tile-'+key.replace(',','-')+'-'+str(time.time_ns())+'.json'),record)
                        del manifest['tiles'][key];changed=True
                if changed:manifest['version']+=1;save(path/'tile-manifest.json',manifest)
        for priority,(x,y)in enumerate(tiles):requests['tiles'][f'{x},{y}']=priority
        save(path/'tile-requests.json',requests)
        ensure_render(identifier,retry)
        return snapshot(identifier)
