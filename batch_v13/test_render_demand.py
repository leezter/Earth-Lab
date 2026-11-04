import unittest
from render_demand import lease,priorities,choose

class DemandTests(unittest.TestCase):
 def test_foreground_neighbour_preempts_invisible_completion(self):
  main=priorities({'0,0':1000,'1,0':1001},{},{},100)
  view=lease('driver',[[0,0]],1,100)
  neighbour=priorities({'0,0':2000},{},{'driver':view},101)
  self.assertEqual(choose({'main':main,'neighbour':neighbour},{}),'neighbour')
 def test_expired_camera_does_not_leave_sticky_priority(self):
  view=lease('driver',[[1,0]],0,100)
  self.assertEqual(priorities({'1,0':1000},{},{'driver':view},101)['1,0'],0)
  self.assertEqual(priorities({'1,0':1000},{},{'driver':view},109)['1,0'],1000)
 def test_atomic_package_readiness_and_fair_equal_priority_work(self):
  requests={'0,0':1000,'1,0':1000}
  pending=priorities(requests,{'0,0':{'status':'ready'}},{},100)
  self.assertEqual(set(pending),{'1,0'})
  self.assertEqual(choose({'first':pending,'second':pending},{'first':10,'second':5}),'second')
 def test_invalid_scope_and_client_rejected(self):
  with self.assertRaises(ValueError):lease('',[],0)
  with self.assertRaises(ValueError):lease('client',[],3)

 def test_offscreen_scene_waits_for_urgent_mesh_but_not_stale_interest(self):
  from tempfile import TemporaryDirectory
  from pathlib import Path
  from unittest.mock import patch
  import time,region_jobs as jobs
  a='region-1111111111111111';b='region-2222222222222222'
  with TemporaryDirectory()as directory:
   store=Path(directory)
   for key in [a,b]:
    path=store/key;path.mkdir();jobs.save(path/'tile-requests.json',{'tiles':{'0,0':1000}})
   view=lease('driver',[[0,0]],0)
   jobs.save(store/b/'viewport-leases.json',{'driver':view})
   with patch.object(jobs,'STORE',store),patch.object(jobs,'MESHING',{b}):
    self.assertTrue(jobs.awaiting_urgent_mesh(a))
    view['expires_unix']=time.time()-1;jobs.save(store/b/'viewport-leases.json',{'driver':view})
    self.assertFalse(jobs.awaiting_urgent_mesh(a))

if __name__=='__main__':unittest.main()
