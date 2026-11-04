import json,tempfile,unittest
from pathlib import Path
from PIL import Image
from layout import tile_bounds
from region_integrity import tile,prepared,digest
from surface_network import export
from shapely.geometry import box

class IncrementalAcceptanceTests(unittest.TestCase):
 def test_tile_grid_has_full_384m_coverage_and_sampling_gutters(self):
  from shapely.ops import unary_union
  tiles=[box(*tile_bounds(x,y))for y in range(6)for x in range(6)]
  self.assertEqual(unary_union(tiles).area,384**2)
  self.assertEqual(sum(t.area for t in tiles),384**2)
  self.assertEqual(tile_bounds(0,0,True),[-192.0625,-192.0625,-127.9375,-127.9375])
  with self.assertRaises(ValueError):tile_bounds(-1,0)
  with self.assertRaises(ValueError):tile_bounds(True,0)

 def test_prepared_cache_rejects_modified_inputs(self):
  with tempfile.TemporaryDirectory()as directory:
   folder=Path(directory);source=folder/'geometry.json';source.write_text('{}')
   certificate={'status':'passed','files':{'geometry.json':digest(source)}}
   (folder/'preparation-acceptance.json').write_text(json.dumps(certificate))
   self.assertEqual(prepared(folder),certificate)
   source.write_text('{"changed":true}')
   with self.assertRaisesRegex(ValueError,'Cached preparation changed'):prepared(folder)

 def test_complete_pass_package_required_and_hash_checked(self):
  with tempfile.TemporaryDirectory()as directory:
   folder=Path(directory);images=folder/'baked/tiles';images.mkdir(parents=True)
   ground=images/'ground.webp';Image.new('RGB',(2052,2052)).save(ground)
   patch=images/'deck.webp';Image.new('RGBA',(128,128),(10,20,30,128)).save(patch,lossless=True)
   scene={'surface_network':{'surfaces':[{'id':'deck','kind':'deck','parts':export(box(-190,-190,-189,-189))}]}}
   record={'x':0,'y':0,'ground':{'name':ground.name,'width':2052,'height':2052,'sha256':digest(ground)},'patches':[]}
   with self.assertRaisesRegex(ValueError,'missing or unexpected'):tile(folder,record,scene)
   record['patches']=[{'surface_id':'deck','name':patch.name,'width':128,'height':128,'sha256':digest(patch),'bounds':[-191,-191,-188,-188]}]
   self.assertEqual(tile(folder,record,scene)['required_surfaces'],['deck'])
   patch.write_bytes(b'damaged')
   with self.assertRaisesRegex(ValueError,'hash mismatch'):tile(folder,record,scene)

 def test_publication_lock_serializes_process_updates(self):
  import subprocess,sys
  with tempfile.TemporaryDirectory()as directory:
   folder=Path(directory);counter=folder/'counter.json';counter.write_text('0')
   code="import sys,json,time;from pathlib import Path;sys.path.insert(0,sys.argv[1]);from publication_lock import publication;folder=Path(sys.argv[2]);counter=folder/'counter.json'\nfor i in range(10):\n with publication(folder):\n  n=json.loads(counter.read_text());time.sleep(.002);counter.write_text(json.dumps(n+1))"
   commands=[[sys.executable,'-c',code,str(Path(__file__).resolve().parent),directory]for _ in range(2)]
   children=[subprocess.Popen(command,stdout=subprocess.PIPE,stderr=subprocess.PIPE)for command in commands]
   for child in children:
    out,error=child.communicate(timeout=15);self.assertEqual(child.returncode,0,error.decode())
   self.assertEqual(json.loads(counter.read_text()),20)

 def test_playable_certificate_rejects_changed_physics_inputs(self):
  from region_integrity import playable
  with tempfile.TemporaryDirectory()as directory:
   folder=Path(directory);source=folder/'district-data.json';source.write_text('{}')
   certificate={'status':'passed','files':{'district-data.json':digest(source)}}
   (folder/'playable-acceptance.json').write_text(json.dumps(certificate))
   self.assertEqual(playable(folder),certificate)
   source.write_text('{"changed":true}')
   with self.assertRaisesRegex(ValueError,'Playable geometry changed'):playable(folder)

if __name__=='__main__':unittest.main()
