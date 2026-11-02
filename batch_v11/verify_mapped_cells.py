"""Two real adjoining cells, retaining failures and strict seam diagnostics."""
from pathlib import Path
import json,time,urllib.request

ROOT=Path(__file__).resolve().parent
URL='http://127.0.0.1:47853'


def request(route,data=None):
    req=urllib.request.Request(URL+route,data=json.dumps(data).encode()if data else None,
                              headers={'Content-Type':'application/json'}if data else{})
    with urllib.request.urlopen(req,timeout=60)as response:return json.load(response)


def wait(job):
    previous=None
    while job['status']not in {'built','failed'}:
        if previous!=job['status']:print(job['id'],job['status'],flush=True);previous=job['status']
        time.sleep(2);job=request('/api/job?id='+job['id'])
    return job


report={'scope':'One real adjoining pair in Berlin; not worldwide coverage or a mapped driving traversal',
        'renderer':json.loads((ROOT/'freeze.json').read_text())['id'],'builds':[]}
first=wait(request('/api/world/generate',{'lat':52.5043666,'lon':13.467609}))
report['builds'].append(first)
if first['status']=='built':
    second=wait(request('/api/world/generate',{'frame':first['world_cell']['frame']['id'],'x':1,'y':0}))
    report['builds'].append(second)
    if second['status']=='built':report['seam']=request('/api/world/seam?a='+first['id']+'&b='+second['id'])
report['status']='passed'if report.get('seam',{}).get('status')=='passed'else'rejected'
(ROOT/'mapped-streaming-verification.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
