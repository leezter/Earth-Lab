import unittest
from terrain import model_height

class EndpointRegression(unittest.TestCase):
 def test_roundoff_does_not_extend_an_embankment_past_its_end(self):
  for offset in (0,384,-384):
   terrain={'origin':[-1000,-1000],'step':2000,'heights':[[0,0],[0,0]],'embankments':[{'points':[[offset,0],[offset+5,0]],'width':2,'profile':[[0,5],[5+1e-12,5]]}]}
   self.assertEqual(model_height(terrain,offset+6.25,0),0)
   self.assertEqual(model_height(terrain,offset+4,0),5)

if __name__=='__main__':unittest.main()
