import bpy,sys,json
from pathlib import Path
root=Path('batch_v12').resolve();sys.path.insert(0,str(root));import boundary_assets
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
def basic(name,color,rough=.8,metal=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);return m
report=boundary_assets.build({'boundaries':[{'id':'outer-region-proof','points':[(180,-10),(180,10)],'kind':'wall','width':.4,'height':2,'material':'concrete'}],'gates':[]},None,None,basic)
vertices=[(ob.matrix_world@v.co)[:]for ob in bpy.context.scene.objects if ob.type=='MESH'for v in ob.data.vertices];assert report['rendered_parts']['wall']==1;assert vertices and all(179<x<181 for x,y,z in vertices)
report.update(checked_renderer=json.loads((root/'freeze.json').read_text())['id'],outer_wall_x=180,vertices=len(vertices),minimum_x=min(x for x,y,z in vertices),maximum_x=max(x for x,y,z in vertices))
(root/'custom/outer-boundary-blender.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
