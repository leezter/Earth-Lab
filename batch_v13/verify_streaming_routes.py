"""Choose clear mapped ground crossings for controlled physical handoff checks."""
import json,math
from pathlib import Path
from shapely.geometry import Polygon,LineString
from shapely.ops import unary_union
from shapely.affinity import translate
root=Path(__file__).resolve().parent/'custom'
ids=json.loads((root/'streaming-v16-run.json').read_text());routes=[]
def shape(parts):return unary_union([Polygon(p[0],p[1:])for p in parts])
for ai,bi,direction in [(0,2,-1),(2,3,-1),(4,5,1)]:
 if not(root/ids[bi]/'district-data.json').exists():continue
 a=json.loads((root/ids[ai]/'district-data.json').read_text())['scene']
 b=json.loads((root/ids[bi]/'district-data.json').read_text())['scene']
 road=shape(a['roads']).intersection(translate(shape(b['roads']),direction*384,0))
 blocked=shape([p for c in a.get('road_closures',[])for p in c['parts']]+[p for c in a['buildings']for p in c.get('collision_parts',c['parts'])]).buffer(.8)
 road=road.difference(blocked);found=None
 for y in range(-175,176):
  for tilt in [0,.3,-.3,.6,-.6,1,-1]:
   dx=direction/math.sqrt(1+tilt*tilt);dy=tilt*abs(dx);x=direction*192
   start=[x-dx*8,y-dy*8];end=[x+dx*8,y+dy*8]
   if road.covers(LineString([start,end]).buffer(1.2)):
    found={'from':ids[ai],'to':ids[bi],'key':f"{b['world_cell']['x']},{b['world_cell']['y']}",'x':start[0],'y':start[1],'angle':math.atan2(dy,dx)};break
  if found:break
 if not found:raise RuntimeError('No clear crossing')
 routes.append(found)
(root/'streaming-v16-routes.json').write_text(json.dumps(routes,indent=2));print(routes)
