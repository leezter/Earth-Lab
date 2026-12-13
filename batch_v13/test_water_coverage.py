import unittest

import numpy as np
from shapely.geometry import Polygon, box

from landcover import water_coverage


class WaterCoverageTests(unittest.TestCase):
    def setUp(self):
        classes=np.zeros((32,32),dtype=int)
        classes[1:3,1:3]=80
        classes[10:16,10:16]=80
        axis=np.arange(32)*5+2.5
        self.raster=dict(classes=classes,xs=axis,ys=axis)

    def test_distant_water_does_not_change_fallback(self):
        other=box(120,0,140,130)
        a=water_coverage(Polygon(),self.raster,[])
        b=water_coverage(other,self.raster,[])
        self.assertTrue(a.equals(box(50,50,80,80)))
        self.assertTrue(b.equals(a.union(other)))
        self.assertTrue(a.disjoint(box(5,5,15,15)))

    def test_mapped_banks_and_roads_take_priority(self):
        bank=box(40,40,50,90)
        road=box(72,40,75,90)
        water=water_coverage(bank,self.raster,[road])
        self.assertTrue(water.covers(bank))
        self.assertTrue(water.disjoint(road))
        self.assertTrue(water.disjoint(box(51,50,69,80)))
        self.assertTrue(water.intersects(box(76,50,79,80)))
