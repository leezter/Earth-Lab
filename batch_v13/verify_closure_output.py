"""Fresh reported-location generation: terminal output and closure acceptance."""
import json,time,urllib.request
from pathlib import Path
from region_integrity import playable,prepared,tile,check_freeze
from road_closures import validate_closures
ROOT=Path(__file__).resolve().parent
identifier='region-551822affcf47ab8';folder=ROOT/'custom'/identifier
last=None
for attempt in range(360):
    with urllib.request.urlopen('http://127.0.0.1:47855/api/job?id='+identifier)as response:job=json.load(response)
    status=(job['status'],job['ready_tiles'],job.get('mesh_status'))
    if status!=last:print(status,flush=True);last=status
    if job['status']=='failed'or job.get('detail_error'):raise RuntimeError(job.get('error')or job['detail_error'])
    if job['ready_tiles']==36:break
    time.sleep(5)
else:raise RuntimeError('Full output deadline exceeded')
freeze=check_freeze(ROOT);playable(folder);prepared(folder)
scene=json.loads((folder/'district-data.json').read_text())['scene'];validate_closures(scene)
assert any(c['id']=='osm:1375681154'for c in scene['road_closures'])
manifest=json.loads((folder/'tile-manifest.json').read_text())
for record in manifest['tiles'].values():assert tile(folder,record,scene)['status']=='passed'
report={'renderer':freeze['id'],'job':job,'packages':36,'passes':sum(len(r['patches'])for r in manifest['tiles'].values()),
    'closures':scene['road_closures'],'status':'passed','scope':'Fresh models, meshes, Blender and images from cached downloaded map inputs; explicit closed roads'}
(ROOT/'custom/closure-output-verification-v13.14.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:v for k,v in report.items()if k not in ('closures','job')}),flush=True)
