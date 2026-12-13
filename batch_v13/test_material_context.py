import unittest
from job_validation import validate_spatial

class MaterialContextTests(unittest.TestCase):
    def scene(self,x):
        p=[[[x,0],[x+1,0],[x+1,1],[x,1],[x,0]]]
        return dict(pavements=[p],roads=[],tree_pits=[],buildings=[],pavement_surfaces={},surfaces={},reserved_lanes=[],mobility_paint=[],refuges=[],tactile=[],ramps=[],furniture=[])
    def test_outside_unrendered_context_does_not_require_material(self):
        validate_spatial(self.scene(550))
    def test_ground_halo_still_requires_material(self):
        for x in (0,251,260):
            with self.subTest(x=x),self.assertRaisesRegex(ValueError,'material coverage gap'):
                validate_spatial(self.scene(x))
