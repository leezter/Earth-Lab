from pathlib import Path
import json
from shapely.geometry import box,LineString
from shapely.affinity import translate
from surface_mesh import source_shape

ROOT=Path(__file__).resolve().parent
a=json.loads((ROOT/'custom/region-b85fde5bca1b5018/district-data.json').read_text())['scene']
b=json.loads((ROOT/'custom/region-433afcaac8d1c97a/district-data.json').read_text())['scene']
strip=box(-192,-194,192,-190);report={}
for kind in ('roads','pavements'):
    difference=source_shape(a[kind]).intersection(strip).symmetric_difference(translate(source_shape(b[kind]),0,-384).intersection(strip))
    records=[]
    for part in sorted(getattr(difference,'geoms',[difference]),key=lambda g:-g.area):
        if part.area<.001:continue
        nearest=[]
        for s,oy in ((a,0),(b,-384)):
            streets=sorted(s['streets'],key=lambda row:translate(LineString(row['points']),0,oy).distance(part.centroid))[:3]
            nearest.append([{k:r.get(k)for k in ('name','width','surface_family','class')}for r in streets])
        records.append({'area':part.area,'bounds':list(part.bounds),'streets':nearest})
    report[kind]=records
(ROOT/'custom/blocked-seam-diagnostic-v13.7.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report))
