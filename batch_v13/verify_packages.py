"""Check complete packages directly from disk, including all transparent layers."""
import json
import sys
import time
from pathlib import Path
import region_jobs
import region_integrity as checks

root = Path(__file__).resolve().parent
folder = region_jobs.folder(sys.argv[1])
job = region_jobs.snapshot(folder.name)
assert job['status']=='built' and job['ready_tiles']==36,job
assert checks.check_freeze(root)['id']==job['renderer_freeze']
assert checks.playable(folder)['content_identity']==job['content_identity']
assert checks.prepared(folder)['content_identity']==job['content_identity']
scene = region_jobs.read(folder/'district-data.json')['scene']
manifest = region_jobs.read(folder/'tile-manifest.json')
assert manifest['content_identity']==job['content_identity']
assert set(manifest['tiles'])=={f'{x},{y}' for x in range(6) for y in range(6)}
results = {}
for key,record in manifest['tiles'].items():
    assert key==str(record['x'])+','+str(record['y'])
    results[key]=checks.tile(folder,record,scene)
    assert results[key]['status']=='passed'
passes=sum(len(r.get('patches',[])) for r in manifest['tiles'].values())
report={'status':'passed','job':job,'packages':results,'transparent_passes':passes}
region_jobs.save(folder/('verified-'+str(time.time_ns())+'.json'),report)
print(folder.name,job['status'],len(results),'ground packages,',passes,'transparent passes checked',job['completed_seconds'])
