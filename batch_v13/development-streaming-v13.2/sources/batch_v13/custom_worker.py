"""Measured, serial generation. A completed build always passes output acceptance."""
from pathlib import Path
import sys
import os
import json
import hashlib
import subprocess
import time
import math
import traceback

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
sys.path.insert(1, str(ROOT.parent))
import custom_places as jobs
import performance

folder = jobs.directory(sys.argv[1])
path = folder/'job.json'
d = jobs.read(path)
os.environ['EARTH_PERFORMANCE_PROFILE'] = d.get('performance_profile', 'fast')
if d.get('world_cell'):
    os.environ['EARTH_WORLD_LAT'] = str(d['world_cell']['frame']['origin'][0])
    os.environ['EARTH_WORLD_CELL'] = json.dumps(d['world_cell'])
timings = performance.Timings(folder/'timings.json')
performance.ACTIVE = timings
start = time.monotonic()


def phase(state):
    d['status'] = state
    jobs.save(path, d)


def check_freeze(freeze):
    if jobs.read(ROOT/'freeze.json') != freeze:
        raise ValueError('Renderer identity changed during generation')
    for file, digest in freeze['source_hashes'].items():
        if hashlib.sha256((ROOT.parent/file).read_bytes()).hexdigest() != digest:
            raise ValueError('Frozen renderer input changed: '+file)


def step(command, name):
    phase(name)
    with timings.stage(name):
        with (folder/(name+'.log')).open('w') as log:
            result = subprocess.run(command, cwd=ROOT.parent, stdout=log,
                                    stderr=subprocess.STDOUT, timeout=1200)
        if result.returncode:
            raise RuntimeError(name+' failed; check '+name+'.log')


try:
    with timings.stage('imports'):
        import scene_builder
        from job_validation import validate_parking, validate_spatial
        from surface_network import validate, UnsupportedLayout
        from validation import outputs
        from shapely.geometry import LineString, Point
        from shapely.ops import nearest_points
        from bridge_sources import DRIVE
    freeze = jobs.read(ROOT/'freeze.json')
    with timings.stage('frozen input checks'):
        check_freeze(freeze)
        if d.get('renderer_freeze') != freeze['id']:
            raise ValueError('Renderer changed before this job started; resubmit')
    lat, lon = d['lat'], d['lon']
    if d.get('replay_source'):
        with timings.stage('retained input replay', fresh_source_acquisition=False):
            source = Path(d['replay_source'])
            data = jobs.read(source/'district-data.json')
            data['pavement_inputs'] = jobs.read(source/'pavement-inputs.json')
            lat, lon = data['scene']['origin']
            d.update(actual_lat=lat, actual_lon=lon, automatic_road_snap_metres=0)
    elif d.get('fixture'):
        with timings.stage('synthetic inputs'):
            from fixtures import scene
            if d.get('world_cell'):
                from fixtures import connected
                data = connected(d['fixture'], d['world_cell'], [lat, lon])
            else:
                data = scene(d['fixture'])
                lat, lon = data['scene']['origin']
            d.update(actual_lat=lat, actual_lon=lon, automatic_road_snap_metres=0)
    else:
        if not d.get('world_cell'):
            phase('finding road')
            with timings.stage('finding road'):
                raw = scene_builder.baseline.features(lat, lon)
                scale = 111319.490793*math.cos(math.radians(lat))
                best = None
                for road in raw['roads']:
                    if road['class'] not in DRIVE:
                        continue
                    for part in road['parts']:
                        for line in part:
                            if len(line) < 2:
                                continue
                            shape = LineString([((p[0]-lon)*scale, -(p[1]-lat)*111319.490793) for p in line])
                            point = nearest_points(Point(0, 0), shape)[1]
                            distance = point.distance(Point(0, 0))
                            if best is None or distance < best[0]:
                                best = distance, point.x, point.y
                if best is None or best[0] > 1500:
                    raise ValueError('No mapped driving road within 1.5 km')
                lat -= best[2]/111319.490793
                lon += best[1]/scale
                d['automatic_road_snap_metres'] = best[0]
        else:
            d['automatic_road_snap_metres'] = 0
        d.update(actual_lat=lat, actual_lon=lon)
        phase('fetching map and elevation')
        with timings.stage('map and scene generation'):
            data = scene_builder.scene(lat, lon)
    s = data['scene']
    with timings.stage('input validation and parked cars'):
        validate_parking(s)
        validate_spatial(s)
        validate(s['surface_network'], s['terrain'])
        from parked_cars import attach
        attach(s)
    with timings.stage('write generation inputs'):
        inputs = data.pop('pavement_inputs')
        content = {'freeze': freeze['id'], 'sources': inputs, 'terrain': s['terrain'],
                   'network': s['surface_network'], 'parked_cars': s['parked_cars'],
                   'performance': performance.policy(), 'world_cell': d.get('world_cell')}
        data['content_identity'] = hashlib.sha256(json.dumps(content, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        data['renderer_freeze'] = s['renderer_freeze'] = freeze['id']
        s['bake'] = {'tile_url': '/baked/'+d['id']+'/', 'origin': [lat, lon], 'patches': [],
                     'content_identity': data['content_identity']}
        s['world_cell'] = d.get('world_cell')
        (folder/'pavement-inputs.json').write_text(json.dumps(inputs, separators=(',', ':')), encoding='utf-8')
        for key in ('pavement_report', 'site_report', 'street_report', 'parking_report',
                    'geometry_report', 'mobility_report', 'access_report', 'furniture_report',
                    'bridge_report', 'bridge_checks', 'surface_network'):
            jobs.save(folder/(key.replace('_', '-')+'.json'), s[key])
        jobs.save(folder/'terrain-report.json', s['terrain']['source'])
        jobs.save(folder/'parked-cars-report.json', s['parked_cars_report'])
        jobs.save(folder/'district-data.json', data)
    step([sys.executable, str(ROOT/'prepare.py'), str(folder)], 'preparing geometry')
    step([str(ROOT.parent/'tools/blender-4.5.14-windows-x64/blender.exe'), '--background',
          '--factory-startup', '--threads', '4', '--python-exit-code', '1', '--python', str(ROOT/'bake.py'),
          '--', '--work-dir', str(folder)], 'rendering')
    step([sys.executable, str(ROOT/'tiles.py'), str(folder)], 'optimising tiles')
    with timings.stage('publish manifest and recheck frozen inputs'):
        manifest = jobs.read(folder/'baked/manifest.json')
        s['bake']['patches'] = manifest['patches']
        jobs.save(folder/'district-data.json', data)
        check_freeze(freeze)
    phase('validating completed outputs')
    with timings.stage('completed output acceptance'):
        audit = outputs(folder)
        jobs.save(folder/'acceptance.json', audit)
    d.update(total_seconds=time.monotonic()-start, content_identity=data['content_identity'],
             bridge_count=len(s['bridge_report']['records']), terrain_source=s['terrain']['source'],
             acceptance=audit, timing_report='timings.json')
    phase('built')
except Exception as error:
    d.update(error=str(error), retryable=not isinstance(error, globals().get('UnsupportedLayout', type(None))),
             total_seconds=time.monotonic()-start, timing_report='timings.json')
    phase('failed')
    (folder/'failure.txt').write_text(traceback.format_exc())
    raise
finally:
    timings.save()
