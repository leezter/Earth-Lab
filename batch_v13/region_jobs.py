"""Persistent shared-region preparation and a separate serial GPU-render queue."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib,json,math,os,re,subprocess,sys,threading,time,uuid
ROOT=Path(__file__).resolve().parent
STORE=ROOT/'custom';STORE.mkdir(exist_ok=True)
LOCK=threading.RLock();PREPARING=set();RENDERING=set();RETIRING=set()
PREPARE_ACTIVE=None;RENDER_ACTIVE=None;RENDER_DISPATCHING=False
MESHING=set();MESH_ACTIVE=None
SERVER_ACTIVE=False
LAST_SERVED={}
PREPARE_POOL=ThreadPoolExecutor(max_workers=1,thread_name_prefix='region-preparation')
RENDER_POOL=ThreadPoolExecutor(max_workers=1,thread_name_prefix='region-render')
MESH_POOL=ThreadPoolExecutor(max_workers=1,thread_name_prefix='region-mesh')


def read(path):
    for delay in (.01,.02,.04,.08,.16,None):
        try:return json.loads(Path(path).read_bytes())
        except PermissionError:
            if delay is None:raise
            time.sleep(delay)


def save(path,data):
    path=Path(path)
    temporary=path.with_name(path.name+'.'+uuid.uuid4().hex+'.tmp')
    try:
        temporary.write_text(json.dumps(data,separators=(',',':'),allow_nan=False),encoding='utf-8')
        for attempt in range(8):
            try:temporary.replace(path);return
            except PermissionError:
                if attempt==7:raise
                time.sleep(.02*(attempt+1))
    finally:temporary.unlink(missing_ok=True)


def folder(identifier):
    if not re.fullmatch('region-[0-9a-f]{16}',identifier):raise ValueError('Invalid region ID')
    return STORE/identifier


def snapshot(identifier):
    path=folder(identifier);job=read(path/'job.json')
    ready=(path/'playable-acceptance.json').exists()and job['status']not in {'failed','queued','preparing'}
    if job['status'] in {'queued','preparing'} and identifier not in PREPARING and __name__=='region_jobs' and SERVER_ACTIVE:
        job={**job,'status':'failed','retryable':True,'error':'Previous preparation was interrupted. Retry to start a new attempt.'}
    manifest={'tiles':{},'version':0}
    try:
        if (path/'tile-manifest.json').exists():manifest=read(path/'tile-manifest.json')
        render=read(path/'render-state.json')if(path/'render-state.json').exists()else{}
    except PermissionError:
        render={'status':'busy','error':'Detail files are temporarily busy'}
    status=job['status']
    if ready:status='built'if len(manifest['tiles'])==36 else'rendering'if identifier==RENDER_ACTIVE else'ready'
    return {**job,'status':status,'geometry_ready':ready,'ready_tiles':len(manifest['tiles']),
            'tile_count':36,'manifest_version':manifest['version'],'render_status':('built' if status=='built' and not render.get('error') else render.get('status')),
            'detail_error':render.get('error'),'first_tile_seconds':manifest.get('first_tile_seconds'),
            'completed_seconds':manifest.get('completed_seconds'),
            'render_geometry_ready':(path/'preparation-acceptance.json').exists(),
            'mesh_status':'meshing'if identifier==MESH_ACTIVE else'queued'if identifier in MESHING else'ready'if(path/'preparation-acceptance.json').exists()else None}


def catalog(offset=0,places=False):
    with LOCK:return _catalog(offset,places)


def _catalog(offset,places):
    current=read(ROOT/'freeze.json')['id']
    recent=sorted(STORE.glob('region-*/job.json'),key=lambda p:p.stat().st_mtime_ns,reverse=True)
    results=[]
    for p in recent:
        if p.parent.name in RETIRING:continue
        job=read(p)
        if job['renderer_freeze']==current:
            cell=job['world_cell']
            if places and (cell['x'] or cell['y'] or cell['frame']['fixture']):continue
            if offset>0:
                offset-=1
                continue
            results.append(snapshot(p.parent.name))
            if len(results)>=80:break
    return results


def make_room(priority):
    """Only undemanded or lower ranked background work may yield a queue slot."""
    if len(PREPARING)<6:return
    candidates=[]
    for key in PREPARING:
        if key==PREPARE_ACTIVE:continue
        row=read(folder(key)/'job.json')
        rank=row.get('queue_priority',0)
        if rank>priority and row['status']=='queued' and not row.get('requested_all_tiles'):
            candidates.append((rank,key,row))
    if not candidates:raise ValueError('Preparation queue is full; current driving remains available')
    _,key,row=max(candidates)
    row['status']='deferred'
    save(folder(key)/'job.json',row)
    PREPARING.remove(key)


def submit(lat=None,lon=None,frame=None,x=0,y=0,fixture=None,retry=False,all_tiles=False,priority=0):
    from world_grid import coordinates
    frames=STORE/'frames';frames.mkdir(exist_ok=True)
    if frame:
        if not re.fullmatch('[0-9a-f]{16}',frame):raise ValueError('Invalid world frame')
        world=read(frames/(frame+'.json'))
        from projection import MODEL
        if not world.get('fixture') and world.get('projection')!=MODEL:
            raise ValueError('This trip uses an older projection. Refresh the game and start a new region.')
    else:
        from world_grid import frame as new_frame
        if fixture not in {None,'grid','bridge'}:raise ValueError('Invalid fixture')
        world=new_frame(lat,lon,fixture)
        save(frames/(world['id']+'.json'),world)
    lat,lon=coordinates(world,x,y)
    freeze=read(ROOT/'freeze.json')
    descriptor={'frame':world,'x':x,'y':y,'metres':384,'tiles_per_side':6}
    recipe={'frame':world,'x':x,'y':y,'freeze':freeze['id'],'attempt':time.time_ns()if retry else 0}
    identifier='region-'+hashlib.sha256(json.dumps(recipe,sort_keys=True).encode()).hexdigest()[:16]
    # Resolve a successful retry on later visits without modifying the original evidence.
    canonical={**recipe,'attempt':0}
    key=hashlib.sha256(json.dumps(canonical,sort_keys=True).encode()).hexdigest()[:16]
    pointer=frames/(key+'.attempt.json')
    with LOCK:
        if not retry and pointer.exists():
            candidate=read(pointer)['id']
            if (folder(candidate)/'job.json').exists():identifier=candidate
        if identifier in RETIRING:raise PermissionError('Previous trip is being released')
        path=folder(identifier)
        if(path/'job.json').exists():
            result=snapshot(identifier)
            if result['status'] in {'deferred','queued'} and identifier!=PREPARE_ACTIVE:
                row=read(path/'job.json')
                if result['status']=='deferred':
                    make_room(int(priority))
                    row.update(status='queued',queue_priority=int(priority))
                else:row['queue_priority']=min(row.get('queue_priority',0),int(priority))
                if all_tiles:
                    row['requested_all_tiles']=True
                    requests=read(path/'tile-requests.json')
                    for i in range(36):requests['tiles'].setdefault(f'{i%6},{i//6}',1000+i)
                    requests['version']+=1;save(path/'tile-requests.json',requests)
                save(path/'job.json',row)
                PREPARING.add(identifier);dispatch_prepare()
                return snapshot(identifier)
            if result['geometry_ready']:
                from region_integrity import playable
                playable(path)
            if all_tiles and result['geometry_ready']:
                requests=read(path/'tile-requests.json')
                for ty in range(6):
                    for tx in range(6):requests['tiles'].setdefault(f'{tx},{ty}',1000+ty*6+tx)
                requests['version']+=1;save(path/'tile-requests.json',requests);ensure_render(identifier)
            result['preparation_cache_hit']=result['geometry_ready'];return result
        import shutil
        if shutil.disk_usage(ROOT).free<3*1024**3:raise ValueError('At least 3 GB free disk space is required')
        make_room(int(priority))
        path.mkdir(exist_ok=True)
        a,b=world['origin']
        job={'id':identifier,'name':('Synthetic grid'if world['fixture']else f'{a:.5f}, {b:.5f}')+f' · area {x}, {y}',
             'status':'queued','renderer_freeze':freeze['id'],'world_cell':descriptor,'lat':lat,'lon':lon,
             'submitted_unix':time.time(),'requested_all_tiles':all_tiles,'queue_priority':int(priority)}
        save(path/'job.json',job)
        order=sorted([(tx,ty)for ty in range(6)for tx in range(6)],key=lambda p:(p[0]-2.5)**2+(p[1]-2.5)**2)
        save(path/'tile-requests.json',{'version':1,'tiles':{f'{tx},{ty}':1000+i for i,(tx,ty)in enumerate(order if all_tiles else [])}})
        if retry:save(pointer,{'id':identifier})
        PREPARING.add(identifier);dispatch_prepare()
        return snapshot(identifier)


def dispatch_prepare():
    global PREPARE_ACTIVE
    with LOCK:
        if PREPARE_ACTIVE or not PREPARING:return
        identifier=min(PREPARING,key=lambda key:(read(folder(key)/'job.json').get('queue_priority',100),key))
        PREPARE_ACTIVE=identifier;PREPARE_POOL.submit(prepare,identifier)


def interest(frame,cells):
    if not isinstance(cells,list)or len(cells)>8:raise ValueError('Invalid preparation corridor')
    rank={}
    for i,cell in enumerate(cells):
        if not isinstance(cell,list)or len(cell)!=2 or any(type(v)is not int for v in cell):raise ValueError('Invalid corridor cell')
        rank[tuple(cell)]=i
    with LOCK:
        for identifier in PREPARING:
            if identifier==PREPARE_ACTIVE:continue
            path=folder(identifier)/'job.json';job=read(path);cell=job['world_cell']
            if not job.get('queue_priority') or job.get('requested_all_tiles'):continue
            previous=job['queue_priority']
            job['queue_priority']=10+rank.get((cell['x'],cell['y']),100) if cell['frame']['id']==frame else 1000
            if previous!=job['queue_priority']:save(path,job)
    import shutil
    return {'queued':len(PREPARING),'active':PREPARE_ACTIVE,'free_bytes':shutil.disk_usage(ROOT).free}


def prepare(identifier):
    global PREPARE_ACTIVE
    path=folder(identifier)
    try:
        env={**os.environ,'PYTHONUNBUFFERED':'1','OMP_NUM_THREADS':'2'}
        with(path/'preparation.log').open('w')as log:
            result=subprocess.run([sys.executable,str(ROOT/'region_prepare.py'),identifier],cwd=ROOT.parent,env=env,
                stdout=log,stderr=subprocess.STDOUT,timeout=1800,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0))
        if result.returncode:raise RuntimeError('Shared preparation failed; see preparation.log')
        try:ensure_render(identifier)
        except Exception as error:
            save(path/'render-state.json',{'status':'failed','error':str(error)})
    except Exception as error:
        job=read(path/'job.json')
        if job['status']!='failed':job.update(status='failed',error=str(error));save(path/'job.json',job)
    finally:
        with LOCK:PREPARING.discard(identifier);PREPARE_ACTIVE=None
        dispatch_prepare()


def ensure_render(identifier,retry=False):
    global RENDER_DISPATCHING
    with LOCK:
        path=folder(identifier)
        if identifier in RETIRING or not snapshot(identifier)['geometry_ready']:return
        state=read(path/'render-state.json')if(path/'render-state.json').exists()else{}
        if state.get('status')=='failed'and not retry:return
        requests=read(path/'tile-requests.json')['tiles'];ready=read(path/'tile-manifest.json')['tiles']if(path/'tile-manifest.json').exists()else{}
        if not(set(requests)-set(ready)):return
        if snapshot(identifier)['renderer_freeze']!=read(ROOT/'freeze.json')['id']:
            save(path/'render-state.json',{'status':'failed','error':'Renderer version changed; generate this area with the current edition to add details'})
            return
        if not(path/'preparation-acceptance.json').exists():
            if retry:save(path/'render-state.json',{'status':'waiting for meshes'})
            MESHING.add(identifier);dispatch_mesh();return
        if identifier!=RENDER_ACTIVE:save(path/'render-state.json',{'status':'queued'})
        RENDERING.add(identifier);update_plan()
        if not RENDER_DISPATCHING:
            RENDER_DISPATCHING=True;RENDER_POOL.submit(render_loop)


def dispatch_mesh():
    global MESH_ACTIVE
    with LOCK:
        if MESH_ACTIVE or not MESHING:return
        from render_demand import priorities
        def score(identifier):
            path=folder(identifier)
            views=read(path/'viewport-leases.json')if(path/'viewport-leases.json').exists()else{}
            pending=priorities(read(path/'tile-requests.json')['tiles'],{},views)
            return min(pending.values(),default=10000)
        MESH_ACTIVE=min(MESHING,key=lambda key:(score(key),key));MESH_POOL.submit(mesh,MESH_ACTIVE)


def mesh(identifier):
    global MESH_ACTIVE
    path=folder(identifier);started=time.monotonic();attempt=str(time.time_ns())
    try:
        with(path/('mesh-'+attempt+'.log')).open('w')as log:
            result=subprocess.run([sys.executable,str(ROOT/'region_mesh.py'),identifier],cwd=ROOT.parent,
                stdout=log,stderr=subprocess.STDOUT,timeout=1500,
                env={**os.environ,'OMP_NUM_THREADS':'2','PYTHONUNBUFFERED':'1'},
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0))
        if result.returncode:raise RuntimeError('Detailed mesh acceptance failed; see mesh-'+attempt+'.log')
        save(path/'mesh-status.json',{'status':'passed','seconds':time.monotonic()-started})
        try:ensure_render(identifier)
        except Exception as error:
            save(path/'render-state.json',{'status':'failed','error':str(error)})
    except Exception as error:save(path/'render-state.json',{'status':'failed','error':str(error)})
    finally:
        with LOCK:MESHING.discard(identifier);MESH_ACTIVE=None
        dispatch_mesh()


def update_plan():
    from render_demand import priorities,choose
    candidates={}
    for identifier in list(RENDERING):
        path=folder(identifier);state=read(path/'render-state.json')if(path/'render-state.json').exists()else{}
        if state.get('status')=='failed':RENDERING.discard(identifier);continue
        requests=read(path/'tile-requests.json')['tiles']
        ready=read(path/'tile-manifest.json')['tiles']if(path/'tile-manifest.json').exists()else{}
        views=read(path/'viewport-leases.json')if(path/'viewport-leases.json').exists()else{}
        pending=priorities(requests,ready,views)
        if pending:
            candidates[identifier]=pending;save(path/'render-priorities.json',{'tiles':pending})
        else:RENDERING.discard(identifier)
    selected=choose(candidates,LAST_SERVED)
    save(STORE/'render-plan.json',{'region':selected,'updated_unix':time.time(),
                                 'priority':min(candidates[selected].values())if selected else None,
                                 'eligible':list(candidates),'last_served':LAST_SERVED})
    return selected


def awaiting_urgent_mesh(identifier):
    """Don't start a long offscreen scene build ahead of a focused mesh job."""
    from render_demand import priorities
    path=folder(identifier)
    own=priorities(read(path/'tile-requests.json')['tiles'],
        read(path/'tile-manifest.json')['tiles']if(path/'tile-manifest.json').exists()else{},
        read(path/'viewport-leases.json')if(path/'viewport-leases.json').exists()else{})
    score=min(own.values(),default=10000)
    for other in MESHING:
        source=folder(other)
        pending=priorities(read(source/'tile-requests.json')['tiles'],{},
            read(source/'viewport-leases.json')if(source/'viewport-leases.json').exists()else{})
        if min(pending.values(),default=10000)<min(score,100):return True
    return False


def render_loop():
    global RENDER_ACTIVE,RENDER_DISPATCHING
    try:
        while True:
            with LOCK:
                identifier=update_plan()
                if not identifier:return
                wait=awaiting_urgent_mesh(identifier)
                if not wait:RENDER_ACTIVE=identifier;LAST_SERVED[identifier]=time.time()
            if wait:
                time.sleep(.25);continue
            render(identifier)
            with LOCK:
                RENDER_ACTIVE=None
                state=read(folder(identifier)/'render-state.json')
                if state.get('status')=='failed':RENDERING.discard(identifier)
                elif identifier in RENDERING:
                    path=folder(identifier)
                    if snapshot(identifier)['ready_tiles']==36:
                        RENDERING.discard(identifier)
                        save(path/'render-state.json',{**state,'status':'built'})
                    else:save(path/'render-state.json',{**state,'status':'queued'})
    finally:
        with LOCK:
            RENDER_ACTIVE=None;RENDER_DISPATCHING=False
            # A request can arrive at the empty-queue / dispatcher-exit boundary.
            if update_plan():
                RENDER_DISPATCHING=True;RENDER_POOL.submit(render_loop)


def queue_state():
    with LOCK:return {'preparing':PREPARE_ACTIVE,'preparation_queue':len(PREPARING),
                      'meshing':MESH_ACTIVE,'mesh_queue':len(MESHING),
                      'rendering':RENDER_ACTIVE,'render_queue':len(RENDERING),'batch_tiles':2}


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
            command.append(str(path/'prepared-scene.blend'));script='reproject_blender.py'if record.get('pending_ground_reprojection')else'incremental_render.py'
        else:command.append('--factory-startup');script='bake.py'
        command+=['--threads','4','--python-exit-code','1','--python',str(ROOT/script),'--','--work-dir',str(path),'--earth-python',sys.executable,'--run-id',attempt,'--max-tiles','2','--render-plan',str(STORE/'render-plan.json')]
        with(path/('render-'+attempt+'.log')).open('w')as log:
            result=subprocess.run(command,cwd=ROOT.parent,stdout=log,stderr=subprocess.STDOUT,timeout=2400,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0))
        if result.returncode:raise RuntimeError('Detail rendering failed; see render-'+attempt+'.log')
    except Exception as error:save(path/'render-state.json',{'status':'failed','error':str(error),'run':attempt})


def request_tiles(identifier,tiles,retry=False,client=None,rank=0):
    from layout import tile_bounds
    from publication_lock import publication
    if not isinstance(tiles,list)or len(tiles)>36:raise ValueError('At most 36 tile demands per request')
    for point in tiles:
        if not isinstance(point,list)or len(point)!=2:raise ValueError('Invalid tile request')
        tile_bounds(*point)
    with LOCK:
        if identifier in RETIRING:raise ValueError('This journey has ended')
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
        if client is not None:
            from render_demand import lease
            view=lease(client,tiles,rank);views=read(path/'viewport-leases.json')if(path/'viewport-leases.json').exists()else{}
            views={key:value for key,value in views.items()if value['expires_unix']>time.time()};views[client]=view
            save(path/'viewport-leases.json',views)
        for priority,(x,y)in enumerate(tiles):requests['tiles'].setdefault(f'{x},{y}',1000+priority)
        save(path/'tile-requests.json',requests)
        ensure_render(identifier,retry)
        update_plan()
        return snapshot(identifier)
