import unittest
from rebuild_support import reuse_roofs

class RoofScopeRegression(unittest.TestCase):
 def test_full_source_context_does_not_require_unrendered_outer_roofs(self):
  inner={'id':'inner','parts':[[[[0,0],[1,0],[1,1],[0,0]]]],'height':10}
  outer={'id':'outer','parts':[[[[300,0],[301,0],[301,1],[300,0]]]],'height':10}
  retained={**inner,'mesh':{'vertices':[[0,0,10]],'faces':[]},'industrial_inferred':False}
  result=reuse_roofs([inner,outer],[retained]);self.assertEqual(len(result),1);self.assertEqual(result[0]['id'],'inner');self.assertEqual(result[0]['mesh'],retained['mesh'])
 def test_changed_roof_footprint_cannot_silently_reuse_a_mesh(self):
  with self.assertRaises(KeyError):reuse_roofs([], [{'id':'missing','parts':[]}])

if __name__=='__main__':unittest.main()
