import unittest
from unittest.mock import patch
from types import SimpleNamespace
import numpy as np
from shapely.geometry import box
from surface_mesh import source_shape
from performance_world_sources import Reader,CACHE


class WorldSourceTests(unittest.TestCase):
    def test_all_covering_cells_are_read_and_split_polygons_are_merged(self):
        calls=[]
        class Empty:
            ids=[];kind=[];attrs={}
        class Part:
            ids=['one-mapped-area'];kind=[3];attrs={'class':['park']}
            def __init__(self,geometry):self.geometry=geometry
            def parts(self,index):return [[np.asarray(self.geometry.exterior.coords)]]
        class MapData:
            def __init__(self,*args,release):self.release=release
            def has(self,key,layer):return False
            def close(self):pass
            def cell(self,key,layers):
                calls.append(key)
                polygon=box(-.001,-.001,0,.001)if key=='source-a'else box(0,-.001,.001,.001)
                return SimpleNamespace(layers={'roads':Empty(),'buildings':Empty(),'land_use':Part(polygon),'water':Empty()},
                                       provenance=[],credit_line=lambda:'Authored source-cell test')
        CACHE.clear()
        with patch('map_release.discover',return_value='2026-01-01.0'),patch('performance_world_sources.mapcells.cells_for_bbox',return_value=['source-a','source-b']),patch('performance_world_sources.mapdata.MapData',MapData):
            reader=Reader();data=reader.cell_at(0,0);reader.close()
        self.assertEqual(calls,['source-a','source-b'])
        self.assertEqual(data.layers['land_use'].ids,['one-mapped-area'])
        self.assertAlmostEqual(source_shape(data.layers['land_use'].parts(0)).area,.002*.002)
        self.assertEqual(data.world_sources['merged_duplicate_features']['land_use'],1)
        CACHE.clear()

    def test_landcover_lookup_uses_the_actual_aligned_grid_origin(self):
        import landcover
        raster={'xs':np.array([-159.5,-154.5]),'ys':np.array([-157.5,-152.5]),
                'classes':np.array([[10,30],[20,40]]),'height':np.array([[1,2],[3,4]])}
        self.assertEqual(landcover.at(raster,-154.5,-152.5),(40,4))
        self.assertEqual(landcover.at(raster,-159.5,-157.5),(10,1))


if __name__=='__main__':unittest.main()
