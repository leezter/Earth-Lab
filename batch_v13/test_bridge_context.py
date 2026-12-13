import unittest
from bridge_sources import strip_elevated

class BridgeContextTests(unittest.TestCase):
    def road(self,points,width=12):
        return {'id':'outside','class':'motorway','level':1,'width':width,'parts':[[points]]}

    def test_unmatched_outer_context_is_omitted_not_flattened(self):
        result,report=strip_elevated({'roads':[self.road([(300,-550),(400,-600)])]}, {'elements':[]},lambda p:p)
        self.assertEqual(result['roads'],[])
        self.assertIn('outside mesh',report[0]['reason'])

    def test_crossing_segment_still_requires_evidence(self):
        with self.assertRaisesRegex(ValueError,'lacks matched OSM evidence'):
            strip_elevated({'roads':[self.road([(-600,0),(600,0)])]},{'elements':[]},lambda p:p)

    def test_width_can_reach_required_domain(self):
        with self.assertRaisesRegex(ValueError,'lacks matched OSM evidence'):
            strip_elevated({'roads':[self.road([(270,-50),(270,50)],width=40)]},{'elements':[]},lambda p:p)
