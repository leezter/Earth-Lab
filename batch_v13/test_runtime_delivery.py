import unittest
from viewer_payload import compact
class RuntimeDeliveryTests(unittest.TestCase):
    def test_unbaked_scene_keeps_ground_material_layers(self):
        fields=['surfaces','path_surfaces','pavements','green','gardens','water','landcover']
        scene={key:{'retained':True} for key in fields}
        scene['private_source_evidence']={'large':'not delivered'}
        delivered=compact({'scene':scene})['scene']
        self.assertEqual(set(delivered),set(fields))
        for key in fields:self.assertEqual(delivered[key],scene[key])
