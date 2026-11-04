"""Re-ground an integrity-bound Blender cache without rebuilding its artwork.

Used only after unchanged bridge artifacts/building footprints were checked.
No old images are reused. New images still require complete package acceptance.
"""
from pathlib import Path
import sys,json,time,hashlib,importlib.util,math
import bpy
from mathutils import Vector
from functools import lru_cache
ROOT=Path(__file__).resolve().parent;sys.path.insert(0,str(ROOT))
from terrain import height_at
from incremental_render import run

def read(path):return json.loads(path.read_text())
def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()

args=sys.argv[sys.argv.index('--')+1:];folder=Path(args[args.index('--work-dir')+1]);started=time.monotonic()
record=read(folder/'blender-scene.json');scene_data=read(folder/'geometry.json')
for path,expected in [(folder/'blender-source-terrain.json',record['source_terrain_sha256']),
                      (folder/'blender-source-buildings.json',record['source_buildings_sha256']),
                      (Path(record['source_terrain_module']),record['source_terrain_module_sha256'])]:
    if digest(path)!=expected:raise ValueError('Cached reprojection input changed: '+str(path))
spec=importlib.util.spec_from_file_location('retained_source_terrain',record['source_terrain_module'])
legacy=importlib.util.module_from_spec(spec);spec.loader.exec_module(legacy)
old_terrain=read(folder/'blender-source-terrain.json');new_terrain=scene_data['terrain']
@lru_cache(maxsize=524288)
def delta(x,y):return height_at(new_terrain,x,y)-legacy.height_at(old_terrain,x,y)
previous_buildings=read(folder/'blender-source-buildings.json')
building_bases={}
for building in previous_buildings:
    points=[(x,y)for part in building['parts']for ring in part for x,y in ring]
    old_base=min(legacy.height_at(old_terrain,x,y)for x,y in points)
    new_base=min(height_at(new_terrain,x,y)for x,y in points)
    building_bases.setdefault(building['id'],[]).append((old_base,new_base))
bpy.context.view_layer.update();changed=0;maximum_delta=0;maximum_error=0
for ob in list(bpy.context.scene.objects):
    if ob.get('tile_surface_id')or ob.type not in {'MESH','CURVE','FONT'}or ob.name=='water':continue
    constant=ob.get('terrain_offset');anchor=ob.get('terrain_anchor')
    if constant is not None:
        candidates=[new for old,new in building_bases.get(ob.get('building_id'),[])if abs(old-constant)<1e-5]
        if not candidates or max(candidates)-min(candidates)>1e-5:raise ValueError('Ambiguous cached building anchor')
        shift=candidates[0]-constant;ob.location.z+=shift;ob['terrain_offset']=candidates[0]
        maximum_delta=max(maximum_delta,abs(shift));changed+=1;continue
    if anchor is not None:
        shift=delta(float(anchor[0]),float(anchor[1]));ob.location.z+=shift
        maximum_delta=max(maximum_delta,abs(shift));changed+=1;continue
    world=ob.matrix_world.copy();inverse=world.inverted()
    if ob.type=='MESH':
        for vertex in ob.data.vertices:
            p=world@vertex.co;shift=delta(float(p.x),float(-p.y));p.z+=shift
            vertex.co=inverse@p;actual=world@vertex.co
            maximum_error=max(maximum_error,abs(actual.z-p.z));maximum_delta=max(maximum_delta,abs(shift))
        ob.data.update()
    elif ob.type=='CURVE':
        for spline in ob.data.splines:
            for point in spline.points:
                p=world@Vector(point.co[:3]);shift=delta(float(p.x),float(-p.y));p.z+=shift
                local=inverse@p;point.co=(*local,1);actual=world@Vector(point.co[:3])
                maximum_error=max(maximum_error,abs(actual.z-p.z));maximum_delta=max(maximum_delta,abs(shift))
    else:ob.location.z+=delta(float(ob.location.x),float(-ob.location.y))
    changed+=1
if maximum_error>2e-5:raise ValueError('Blender reprojection exceeded ground-plane numeric tolerance')
bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(folder/'prepared-scene.blend'))
record.update(sha256=digest(folder/'prepared-scene.blend'),pending_ground_reprojection=False)
(folder/'blender-scene.json').write_text(json.dumps(record))
(folder/'blender-reprojection.json').write_text(json.dumps({'status':'passed','seconds':time.monotonic()-started,
    'objects':changed,'maximum_height_change_m':maximum_delta,'maximum_numeric_error_m':maximum_error,
    'image_reuse':False,'bridge_artifacts':'unchanged; checked before cache adoption'},indent=2))
if '--verify-reprojection-only'in args:
    print((folder/'blender-reprojection.json').read_text());sys.exit(0)
scene=bpy.context.scene;groups={}
for ob in scene.objects:
    if ob.get('tile_surface_id'):groups.setdefault(ob['tile_surface_id'],[]).append(ob)
try:
    prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
    for device in prefs.devices:device.use=device.type=='OPTIX'
    scene.cycles.device='GPU'if any(d.type=='OPTIX'for d in prefs.devices)else'CPU'
except Exception:scene.cycles.device='CPU'
run(scene_data,groups,scene,scene.camera,folder)
