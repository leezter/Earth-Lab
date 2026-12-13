import json,unittest
from pathlib import Path
from shapely.geometry import Polygon
from shapely.ops import unary_union
from material_partition import partition
from surface_mesh import source_shape


class MaterialPartitionTests(unittest.TestCase):
    def test_small_finishes_survive_only_inside_retained_footprints(self):
        from shapely.geometry import box
        from material_partition import export_owners
        # A small Manhattan island can span several sub-threshold finishes.
        left, right = box(0,0,.1,.2), box(.1,0,.2,.2)
        small, large = box(1,0,1.1,.1), box(2,0,3,1)
        domain = unary_union([left, right, small, large])
        groups = {'a': unary_union([left, small, large]), 'b': right}
        result = export_owners(domain, groups, lambda p:p)
        self.assertTrue(unary_union(result['a']).equals(left.union(large)))
        self.assertTrue(unary_union(result['b']).equals(right))
        self.assertFalse(export_owners(domain, {'a':small}, lambda p:p)['a'])

    def test_real_materials_remain_disjoint_after_export_rounding(self):
        case=json.loads((Path(__file__).parent/'testdata/material_partition_regression.json').read_text())
        source=source_shape(case['roads'])
        groups={name:[source_shape(parts)]for name,parts in case['surfaces'].items()}
        domain,result=partition(source,groups)
        def exported(shape):
            polygons=[shape]if shape.geom_type=='Polygon'else list(shape.geoms)
            return unary_union([Polygon([(round(x,3),round(y,3))for x,y in p.exterior.coords],
                    [[(round(x,3),round(y,3))for x,y in ring.coords]for ring in p.interiors])for p in polygons if not p.is_empty])
        shapes=[exported(g)for g in result.values()];joined=unary_union(shapes)
        self.assertLess(sum(g.area for g in shapes)-joined.area,1e-7)
        gap=domain.difference(joined.buffer(.002))
        pieces=[gap]if gap.geom_type=='Polygon'else list(getattr(gap,'geoms',[]))
        self.assertTrue(all(p.area<=.03+.002*p.length for p in pieces))
        self.assertLess(joined.difference(domain.buffer(.002)).area,1e-7)

if __name__=='__main__':unittest.main()
