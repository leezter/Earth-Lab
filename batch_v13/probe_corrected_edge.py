"""Select a collision-clear ground corridor for the real shared-edge drive check."""
from pathlib import Path
import json
from shapely.affinity import translate
from shapely.geometry import box
from shapely.ops import unary_union
from surface_mesh import source_shape
ROOT=Path(__file__).resolve().parent
identifiers=['region-69552d4b7510103c','region-6d48ff82da32ffc1']
solids=[]
for identifier,oy in zip(identifiers,[0,-384]):
    s=json.loads((ROOT/'custom'/identifier/'district-data.json').read_text())['scene']
    parts=[p for b in s['buildings']for p in b.get('collision_parts',b['parts'])]
    parts+=s.get('boundary_solids',[])+s.get('water',[])
    parts += [p for car in s.get('parked_cars',[])for p in car['parts']]
    solids.append(translate(source_shape(parts),0,oy))
obstacles=unary_union(solids)
candidates=sorted(range(-175,176,5),key=abs)
x=next(x for x in candidates if not obstacles.intersects(box(x-2.5,-201,x+2.5,-178)))
result={'x':x,'y':-183,'angle':-1.5707963267948966,
        'scope':'Explicit initial offroad ground placement; no pose edits during crossing'}
(ROOT/'custom/corrected-edge-setup-v13.10.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
