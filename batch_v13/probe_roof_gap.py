from pathlib import Path
import json,numpy as np
from shapely.geometry import Polygon,Point
from surface_mesh import roof_surface,coverage
ROOT=Path(__file__).resolve().parent
s=json.loads((ROOT/'custom/region-433afcaac8d1c97a/district-data.json').read_text())['scene']
b=next(b for b in s['buildings']if b['id']=='434c9294-3f7b-44e8-b231-6394b8ba0150')
p=Polygon(b['parts'][0][0],b['parts'][0][1:]);points=[]
for ring in [p.exterior,*p.interiors]:
    points.extend(list(ring.coords)[:-1]);points.extend([[ring.interpolate(t).x,ring.interpolate(t).y]for t in np.arange(0,ring.length,1.2)])
x0,y0,x1,y1=p.bounds
for x in np.arange(x0+1,x1,1.8):
    for y in np.arange(y0+1,y1,1.8):
        if p.contains(Point(x,y)):points.append([x,y])
xy=np.unique(np.asarray(points),axis=0).tolist()
case={'id':b['id'],'parts':b['parts'],'points':xy}
(ROOT/'testdata/roof_gap_regression.json').write_text(json.dumps(case,separators=(',',':')))
mesh=roof_surface(p,xy,lambda x,y:10+min(p.boundary.distance(Point(x,y)),8)*.65)
print('Source valid:',p.is_valid,'points:',len(xy),'faces:',len(mesh['faces']))
print(coverage(p,mesh))
