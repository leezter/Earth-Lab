"""Actual reported Brooklyn job, terminal full-output verification."""
import json,time,urllib.request
from pathlib import Path
from region_integrity import playable,prepared,tile,check_freeze
ROOT=Path(__file__).resolve().parent
identifier='region-7246f215967673dd'
folder=ROOT/'custom'/identifier
last=None
for attempt in range(240):
    with urllib.request.urlopen('http://127.0.0.1:47855/api/job?id='+identifier)as response:job=json.load(response)
    status=(job['status'],job['ready_tiles'],job.get('mesh_status'))
    if status!=last:print(status,flush=True);last=status
    if job['status']=='failed' or job.get('detail_error'):raise RuntimeError(job.get('error')or job['detail_error'])
    if job['ready_tiles']==36:break
    time.sleep(5)
else:raise RuntimeError('Full output deadline exceeded')
check_freeze(ROOT);playable(folder);prepared(folder)
scene=json.loads((folder/'district-data.json').read_text())['scene']
manifest=json.loads((folder/'tile-manifest.json').read_text())
for record in manifest['tiles'].values():assert tile(folder,record,scene)['status']=='passed'
report={'renderer':'streaming-v13.13','job':job,'packages':36,'passes':sum(len(r['patches'])for r in manifest['tiles'].values()),'status':'passed','scope':'Fresh generation using cached downloaded map inputs, actual reported coordinates'}
(ROOT/'custom/outer-context-verification.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
