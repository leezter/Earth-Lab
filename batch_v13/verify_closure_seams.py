"""Closure masks participate in shared-edge acceptance, including after translation."""
import copy,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from surface_network import export
from shapely.geometry import box
from fixtures import scene
from world_grid import seam

root=Path(__file__).resolve().parent
a=scene('flat');a['scene']['world_cell']={'frame':{'id':'closure-test'},'x':0,'y':0}
b=copy.deepcopy(a);b['scene']['world_cell']['x']=1
# Empty all ordinary geometry so only the closure edge is under test.
for data in (a,b):
    s=data['scene']
    for name in ('roads','pavements','water','buildings','boundary_solids','trees','shrubs'):s[name]=[]
    s['surface_network']['surfaces']=[]
a['scene']['road_closures']=[{'parts':export(box(188,-10,196,10))}]
b['scene']['road_closures']=[{'parts':export(box(-196,-10,-188,10))}]
assert seam(a,b)['status']=='passed'
b['scene']['road_closures']=[]
assert seam(a,b)['status']=='rejected'
print('Matching translated closures pass; mismatched closure boundaries reject handoff')
