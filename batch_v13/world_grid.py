"""Stable 64 m tiles / 384 m generation regions in a retained local metric frame.

The frame defines one tangent projection; it is not a worldwide height datum.
Neighbouring builds must pass seam acceptance before a driving handoff.
"""
from pathlib import Path
import hashlib,json,math,re,threading,time
from projection import Projection, MODEL, LIMIT
WORLD_LOCK=threading.Lock()

METRES_PER_DEGREE=111319.490793
CELL_METRES=384
TILE_METRES=64


def frame(lat,lon,fixture=None):
    lat,lon=float(lat),float(lon)
    if not math.isfinite(lat+lon)or abs(lat)>LIMIT or abs(lon)>180:
        raise ValueError('Connected areas support latitudes within 85.04 degrees and longitudes within 180 degrees')
    record={'origin':[round(lat,6),round(lon,6)],'projection':'fixed-local-tangent-v1' if fixture else MODEL,'fixture':fixture}
    record['id']=hashlib.sha256(json.dumps(record,sort_keys=True).encode()).hexdigest()[:16]
    return record


def wrap(lon):
    return lon if -180<=lon<180 else (lon+180)%360-180


def longitude_ranges(west,east):
    """Split an acquisition window at the antimeridian before querying providers."""
    if east>180:return [(west,180.),(-180.,east-360)]
    if west< -180:return [(west+360,180.),(-180.,east)]
    return [(west,east)]


def coordinates(frame,x,y):
    # Local positions stay within one cell. World addresses are signed integers.
    if type(x)is not int or type(y)is not int or max(abs(x),abs(y))>=2**53:
        raise ValueError('Invalid world cell')
    if frame.get('projection')==MODEL:
        if abs(y*CELL_METRES)>100000000:raise ValueError('Coordinates beyond projection precision')
        latitude,longitude=Projection(dict(frame=frame,x=x,y=y)).geo()
        if abs(latitude)>LIMIT+1e-9:raise ValueError('Source coverage ends at 85.04 degrees')
        return latitude,longitude
    lat,lon=frame['origin']
    latitude=lat-y*CELL_METRES/METRES_PER_DEGREE
    if abs(latitude)>LIMIT:raise ValueError('Polar source coverage ends at 85.04 degrees')
    scale=METRES_PER_DEGREE*math.cos(math.radians(lat))
    return latitude,wrap(lon+math.remainder(x*CELL_METRES,360*scale)/scale)


def descriptor(frame,x,y):
    coordinates(frame,x,y)
    return {'frame':frame,'x':x,'y':y,'metres':CELL_METRES,
            'tile_addresses':[[x*6+tx,y*6+ty]for ty in range(6)for tx in range(6)]}


def submit(lat=None,lon=None,frame_id=None,x=0,y=0,fixture=None,background=False,retry=False):
    import custom_places as jobs
    folder=jobs.STORE/'frames';folder.mkdir(exist_ok=True)
    if frame_id:
        if not re.fullmatch('[0-9a-f]{16}',frame_id):raise ValueError('Invalid world frame')
        record=jobs.read(folder/(frame_id+'.json'))
    else:
        if fixture not in {None,'flat','hills'}:raise ValueError('Unsupported connected fixture')
        record=frame(lat,lon,fixture)
        jobs.save(folder/(record['id']+'.json'),record)
    lat,lon=coordinates(record,x,y)
    with WORLD_LOCK:
        index_path=folder/(record['id']+'.index.json');index=jobs.read(index_path)if index_path.exists()else{}
        key=f'{x},{y}';previous=index.get(key)
        if previous:
            job=jobs.read(jobs.directory(previous)/'job.json')
            if job.get('renderer_freeze')==jobs.read(jobs.ROOT/'freeze.json')['id']and(job['status']!='failed'or not retry):return job
        job=jobs.submit_measured(lat,lon,f"Connected {'synthetic 'if record['fixture']else''}area {x}, {y}",
            fixture=record['fixture'],world_cell=descriptor(record,x,y),background=background and not retry,
            run='retry-'+str(time.time_ns())if retry else None)
        index[key]=job['id'];jobs.save(index_path,index);return job


def seam(first,second):
    """Compare actual shared ground planes, surface levels and mapped geometry."""
    from terrain import height_at,profile_at
    from surface_mesh import source_shape
    from shapely.geometry import box,LineString,Point
    from shapely.affinity import translate
    a,b=first['scene'],second['scene'];ca,cb=a.get('world_cell'),b.get('world_cell')
    if not ca or not cb or ca['frame']!=cb['frame']:raise ValueError('Areas do not share one world frame')
    dx,dy=cb['x']-ca['x'],cb['y']-ca['y']
    if abs(dx)+abs(dy)!=1:raise ValueError('Areas must share an edge')
    ox,oy=dx*CELL_METRES,dy*CELL_METRES
    refs=[s['terrain']['source'].get('absolute_reference_m',0)for s in (a,b)]
    points=[(dx*192,t)if dx else(t,dy*192)for t in range(-192,193,2)]
    height_errors=[abs(height_at(a['terrain'],x,y)+refs[0]-height_at(b['terrain'],x-ox,y-oy)-refs[1])for x,y in points]
    from terrain import gradient
    grade_errors=[math.dist(gradient(a['terrain'],x,y),gradient(b['terrain'],x-ox,y-oy))for x,y in points]
    # Compare a strip around the complete edge, including roads, water and solids.
    strip=box(dx*192-2,-192,dx*192+2,192)if dx else box(-192,dy*192-2,192,dy*192+2)
    geometry={}
    def cut(parts,x=0,y=0):
        left,top,right,bottom=strip.bounds
        def touches(part):
            if not part or not part[0]:return False
            xs,ys=zip(*part[0])
            return max(xs)>=left-x and min(xs)<=right-x and max(ys)>=top-y and min(ys)<=bottom-y
        g=source_shape([p for p in parts if touches(p)])
        return (translate(g,x,y)if x or y else g).intersection(strip)
    for key in ('roads','pavements','water'):
        left=cut(a.get(key,[]))
        right=cut(b.get(key,[]),ox,oy)
        geometry[key]=left.symmetric_difference(right).area
    for key,parts in [('buildings',lambda s:[p for building in s.get('buildings',[])for p in building.get('collision_parts',building['parts'])]),
                      ('boundaries',lambda s:s.get('boundary_solids',[])),
                      ('road_closures',lambda s:[p for c in s.get('road_closures',[])for p in c['parts']])]:
        left=cut(parts(a))
        right=cut(parts(b),ox,oy)
        geometry[key]=left.symmetric_difference(right).area
    levels=[]
    edge=LineString(points)
    for surface in a['surface_network']['surfaces']:
        if surface['kind']=='ground':continue
        crossing=source_shape(surface['parts']).intersection(edge)
        if crossing.is_empty:continue
        peers=[s for s in b['surface_network']['surfaces']if s['id']==surface['id']and s['kind']==surface['kind']]
        point=crossing.centroid
        errors=[abs(profile_at(surface,point.x,point.y)[0]+refs[0]-profile_at(p,point.x-ox,point.y-oy)[0]-refs[1])for p in peers]
        levels.append({'surface':surface['id'],'height_error_m':min(errors)if errors else None})
    good=max(height_errors)<.10 and max(grade_errors)<.025 and all(v<.10 for v in geometry.values())and all(r['height_error_m']is not None and r['height_error_m']<.10 for r in levels)
    vegetation={};plant_strip=strip.buffer(8)
    # Shared-context inferred plants must not move or disappear across the seam.
    for kind in ('trees','shrubs'):
        def plants(scene,offset):
            return {(round(p['x']+offset[0],2),round(p['y']+offset[1],2),round(p['r'],2),round(p['height'],2))
                    for p in scene.get(kind,[])if plant_strip.covers(Point(p['x']+offset[0],p['y']+offset[1]))}
        vegetation[kind]=len(plants(a,(0,0))^plants(b,(ox,oy)))
    if any(vegetation.values()):good=False
    providers=[s['terrain']['source'].get('providers')for s in (a,b)]
    if providers[0]!=providers[1]:good=False
    materials_match=a.get('context',{}).get('ground')==b.get('context',{}).get('ground')
    if not materials_match:good=False
    return {'status':'passed'if good else'rejected','max_ground_step_m':max(height_errors),
            'max_ground_grade_difference':max(grade_errors),'grade_tolerance':.025,
            'geometry_difference_m2':geometry,'elevated_crossings':levels,
            'vegetation_differences':vegetation,
            'base_materials_match':materials_match,
            'samples':len(points),'height_tolerance_m':.10,'geometry_tolerance_m2':.10,
            'scope':'Shared edge acceptance; inferred terrain and bridge profiles, not surveyed continuity'}
