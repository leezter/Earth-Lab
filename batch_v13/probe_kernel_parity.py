from pathlib import Path
import json,sys,time,importlib.util,math,copy
ROOT=Path(__file__).resolve().parent;sys.path.insert(0,str(ROOT));sys.path.insert(1,str(ROOT.parent))
from surface_mesh import source_shape
from shapely.geometry import Point
from shapely.ops import unary_union
import v9_furniture,v9_access,bridge_sources,road_geometry
source=ROOT.parent/'batch_v11/custom/place-8fa48063c7dde887'
data=json.loads((source/'district-data.json').read_text());s=data['scene'];inputs=json.loads((source/'pavement-inputs.json').read_text());osm=inputs['osm']
lat,lon=s['origin'];scale=111319.490793*math.cos(math.radians(lat));xy=lambda p:[(p[0]-lon)*scale,-(p[1]-lat)*111319.490793]
from v9_common import road_contexts
roads=road_contexts(osm,data,xy);driving=source_shape(s['roads']);pedestrian=source_shape(s['pavements'])
solid=unary_union([source_shape(b['parts'])for b in s['buildings']])
report={'input':'Retained actual San Francisco v11 inputs; kernel replay, not cold acquisition','kernels':{}}
for name,args in [('v9_furniture',(osm,xy,roads,driving,solid,pedestrian,s['ramps'],source_shape(s['tactile']))),('v9_access',(osm,xy,roads,driving,solid,pedestrian,source_shape(s['tree_pits']))),('bridge_sources',(data,osm,xy)),('road_geometry',(data,osm,xy))]:
 spec=importlib.util.spec_from_file_location('baseline_'+name,ROOT.parent/'batch_v12'/(name+'.py'));old=importlib.util.module_from_spec(spec);spec.loader.exec_module(old)
 new=globals()[name];function={'v9_furniture':'compile_furniture','v9_access':'compile_access','bridge_sources':'strip_elevated','road_geometry':'apply_widths'}[name]
 results=[];times=[]
 for module in [old,new]:
  actual=copy.deepcopy(args)if name in ['bridge_sources','road_geometry']else args
  started=time.monotonic();result=getattr(module,function)(*actual);times.append(time.monotonic()-started)
  results.append((result,actual[0])if name=='road_geometry'else result)
 def equal(a,b):
  if hasattr(a,'geom_type'):return a.equals(b)or a.symmetric_difference(b).area<1e-7
  if isinstance(a,dict):return a.keys()==b.keys()and all(equal(a[k],b[k])for k in a)
  if isinstance(a,(tuple,list)):return len(a)==len(b)and all(equal(x,y)for x,y in zip(a,b))
  return a==b
 assert equal(*results),name+' changed mapped/inferred output'
 report['kernels'][name]={'equivalent':True,'baseline_seconds':times[0],'optimized_seconds':times[1]};print(name,times,flush=True)
(ROOT/'custom/kernel-parity.json').write_text(json.dumps(report,indent=2))
