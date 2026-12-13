"""Check authored vehicle scale, transparency and the garage manifest."""
import hashlib
import json
from pathlib import Path
import unittest

from PIL import Image

WEB = Path(__file__).parent / 'web'


class FleetTests(unittest.TestCase):
    def test_blender_fleet(self):
        vehicles = json.loads((WEB / 'fleet/catalog.json').read_bytes())
        kinds = {v['kind'] for v in vehicles}
        self.assertEqual(len(kinds), len(vehicles))
        self.assertTrue({'Bus', 'Box', 'Ambulance', 'Police', 'Sport', 'Hatch'} <= kinds)
        artwork = set()
        for v in vehicles:
            with self.subTest(model=v['kind']):
                self.assertLess(v['wheelbase'], v['length'])
                self.assertGreater(v['mass'], 500)
                with Image.open(WEB / v['asset']) as image:
                    self.assertEqual(image.size, (192, 384))
                    alpha = image.getchannel('A')
                    self.assertEqual(alpha.getextrema(), (0, 255))
                    left, top, right, bottom = alpha.getbbox()
                    self.assertGreater(min(left, top, 192-right, 384-bottom), 0)
                    self.assertAlmostEqual((bottom-top)*v['scale']/384, v['length'], delta=.08)
                    artwork.add(hashlib.sha256(image.tobytes()).digest())
        self.assertEqual(len(artwork), len(vehicles))
