import unittest
from terrain import model_height

class EndpointRegression(unittest.TestCase):
 def test_roundoff_does_not_extend_an_embankment_past_its_end(self):
  for offset in (0,384,-384):
   terrain={'origin':[-1000,-1000],'step':2000,'heights':[[0,0],[0,0]],'embankments':[{'points':[[offset,0],[offset+5,0]],'width':2,'profile':[[0,5],[5+1e-12,5]]}]}
   self.assertEqual(model_height(terrain,offset+6.25,0),0)
   self.assertEqual(model_height(terrain,offset+4,0),5)

 def test_shared_approach_only_adds_its_change_to_the_bank(self):
  road=dict(id='road',points=[[0,0],[20,0]],width=4,profile=[[0,6],[20,6]])
  ramp=dict(road,source_ids=['road'],profile=[[0,8],[20,8]])
  terrain=dict(origin=[-100,-100],step=200,heights=[[0,0],[0,0]],
               road_profiles=[road],road_profile_grid={'0,0':[0]},embankments=[ramp])
  self.assertEqual(model_height(terrain,10,0),8)
  self.assertEqual(model_height(terrain,10,5),4)
  self.assertEqual(model_height(terrain,10,9),0)

if __name__=='__main__':unittest.main()
