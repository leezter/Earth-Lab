"""Blender-only persistent scene -> separately accepted, prioritised tile images."""
from pathlib import Path
import sys,json,time,hashlib,subprocess
ROOT=Path(__file__).resolve().parent;sys.path.insert(0,str(ROOT))
import bpy
from layout import tile_bounds,TILE_PIXELS,GUTTER_PIXELS,PIXELS_PER_METRE
from render_demand import priorities as live_priorities,choose


def read(path):return json.loads(path.read_text())


def save(path,data):
    temporary=path.with_suffix('.tmp');temporary.write_text(json.dumps(data,indent=2))
    for attempt in range(8):
        try:temporary.replace(path);return
        except PermissionError:
            if attempt==7:raise
            time.sleep(.02*(attempt+1))


def view(scene,camera,bounds,rgba=False):
    x0,y0,x1,y1=bounds;camera.location=((x0+x1)/2,-(y0+y1)/2,150)
    camera.data.sensor_fit='HORIZONTAL';camera.data.ortho_scale=x1-x0
    scene.render.resolution_x=round((x1-x0)*PIXELS_PER_METRE)
    scene.render.resolution_y=round((y1-y0)*PIXELS_PER_METRE)
    scene.render.film_transparent=rgba;scene.render.image_settings.color_mode='RGBA'if rgba else'RGB'


def run(s,groups,scene,camera,folder,construction_seconds=0):
    args=sys.argv[sys.argv.index('--')+1:];python=args[args.index('--earth-python')+1];run_id=args[args.index('--run-id')+1]
    maximum=int(args[args.index('--max-tiles')+1])if '--max-tiles'in args else 2
    plan=Path(args[args.index('--render-plan')+1])if '--render-plan'in args else None
    all_objects=list(scene.objects);surfaces={surface['id']:surface for surface in s['surface_network']['surfaces']}
    descriptors={d['id']:d for d in s['bridge_meshes']}
    descriptors.update({d['id']:d for d in s.get('bridge_overheads',[])})
    report={'run':run_id,'started_unix':time.time(),'device':scene.cycles.device,'samples':scene.cycles.samples,
            'core_pixels':2048,'gutter_pixels':2,'scene_construction_seconds':construction_seconds,'tiles':[]}
    (folder/'baked').mkdir(exist_ok=True)
    save(folder/'render-state.json',{'status':'rendering','run':run_id,'pid':__import__('os').getpid()})
    since_reconsideration=0
    while True:
        demands=read(folder/'tile-requests.json')['tiles']
        ready=read(folder/'tile-manifest.json')['tiles']if(folder/'tile-manifest.json').exists()else{}
        priorities=read(folder/'render-priorities.json')['tiles']if(folder/'render-priorities.json').exists()else demands
        pending=sorted(set(demands)-set(ready),key=lambda key:(priorities.get(key,demands[key]),key))
        if not pending:break
        key=pending[0];x,y=map(int,key.split(','));started=time.monotonic();bounds=tile_bounds(x,y,True)
        for ob in all_objects:
            ob.visible_camera=bool(ob.get('ground_camera_visible',True));ob.visible_shadow=True
        view(scene,camera,bounds)
        name=f'tile-{x}-{y}-{run_id}.png';scene.render.filepath=str(folder/'baked'/name)
        bpy.ops.render.render(write_still=True)
        record={'x':x,'y':y,'bounds':tile_bounds(x,y),'ground':{'name':name,'bounds':bounds,
                'width':TILE_PIXELS+GUTTER_PIXELS*2,'height':TILE_PIXELS+GUTTER_PIXELS*2},'patches':[]}
        for sid,objects in groups.items():
            descriptor=descriptors[sid]
            regions=[r for r in descriptor.get('image_regions',[])if r['suffix']==f'{x}-{y}']
            if not regions:continue
            visible=set(objects)
            for other,obs in groups.items():
                joined=other!=sid and other in surfaces and sid in surfaces and(bool(set(surfaces[sid]['nodes'])&set(surfaces[other]['nodes']))or(surfaces[sid].get('structural_owner')and surfaces[sid].get('structural_owner')==surfaces[other].get('structural_owner')))
                for ob in obs:ob.visible_shadow=not joined
            for ob in all_objects:
                if ob.type in {'MESH','CURVE','FONT'}:ob.visible_camera=ob in visible
            for region in regions:
                view(scene,camera,region['bounds'],True)
                patch_name=f'{sid}-{x}-{y}-{run_id}.png';scene.render.filepath=str(folder/'baked'/patch_name)
                bpy.ops.render.render(write_still=True)
                record['patches'].append({'id':f'{sid}-{x}-{y}','surface_id':sid,'name':patch_name,'bounds':region['bounds'],
                    'width':scene.render.resolution_x,'height':scene.render.resolution_y,
                    'kind':'overhead'if sid.startswith('overhead-')else'deck','zmax':descriptor.get('zmax')})
        record_path=folder/('tile-description-'+run_id+f'-{x}-{y}.json');save(record_path,record)
        result=subprocess.run([python,str(ROOT/'tile_publish.py'),str(folder),str(record_path)],cwd=ROOT.parent)
        if result.returncode:raise RuntimeError('Tile encoding/acceptance failed; previous accepted packages remain available')
        report['tiles'].append({'x':x,'y':y,'seconds':time.monotonic()-started})
        since_reconsideration+=1
        save(folder/('render-report-'+run_id+'.json'),report)
        schedule=read(plan)if plan and plan.exists()else{}
        target=schedule.get('region',folder.name)
        if since_reconsideration>=maximum:
            # A scene can stay resident when it still has the most urgent work.
            # Recompute after publication; the last server plan may predate it.
            candidates={}
            for identifier in schedule.get('eligible',[]):
                source=folder.parent/identifier
                wanted=read(source/'tile-requests.json')['tiles']
                completed=read(source/'tile-manifest.json')['tiles']if(source/'tile-manifest.json').exists()else{}
                views=read(source/'viewport-leases.json')if(source/'viewport-leases.json').exists()else{}
                pending_priority=live_priorities(wanted,completed,views)
                if pending_priority:candidates[identifier]=pending_priority
            served={**schedule.get('last_served',{}),folder.name:time.time()}
            target=choose(candidates,served)
            since_reconsideration=0;report['priority_reconsiderations']=report.get('priority_reconsiderations',0)+1
        if target not in (None,folder.name):
            report['yield_reason']='higher priority or equal-priority fairness in another region'
            break
    report['finished_unix']=time.time();save(folder/('render-report-'+run_id+'.json'),report)
    save(folder/'render-state.json',{'status':'idle','run':run_id,'finished_unix':time.time()})


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:];folder=Path(args[args.index('--work-dir')+1])
    scene=bpy.context.scene;groups={}
    for ob in scene.objects:
        if ob.get('tile_surface_id'):groups.setdefault(ob['tile_surface_id'],[]).append(ob)
    try:
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
        for device in prefs.devices:device.use=device.type=='OPTIX'
        scene.cycles.device='GPU'if any(d.type=='OPTIX'for d in prefs.devices)else'CPU'
    except Exception:scene.cycles.device='CPU'
    run(read(folder/'geometry.json'),groups,scene,scene.camera,folder)
