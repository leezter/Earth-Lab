import os,unittest
from unittest.mock import patch
from shapely.geometry import box,Polygon
from surface_network import export
from surface_mesh import coverage
from bridge_geometry import refined_mesh
from performance import Timings,policy
from world_grid import frame,coordinates,descriptor,seam


class PerformanceTests(unittest.TestCase):
    def test_spatial_distance_query_preserves_original_selection(self):
        import random
        from performance_vegetation import close
        points=[(random.Random(i).uniform(-40,40),random.Random(i+10000).uniform(-40,40))for i in range(1200)]
        for spacing in (4.8,6):
            old=[];new=[];index={}
            for x,y in points:
                if not any((x-p['x'])**2+(y-p['y'])**2<spacing**2 for p in old):old.append({'x':round(x,2),'y':round(y,2)})
                if not close(new,x,y,spacing,index):new.append({'x':round(x,2),'y':round(y,2)})
            self.assertEqual(old,new)

    def test_world_plant_candidates_match_in_overlapping_context(self):
        from performance_vegetation import candidates
        f=frame(52.5,13.4)
        def overlap(cell):
            ox=cell['x']*384
            return {(round(x+ox,2),round(y,2),seed)for x,y,seed in candidates(cell,'tree')if 140<x+ox<240}
        self.assertEqual(overlap(descriptor(f,0,0)),overlap(descriptor(f,1,0)))

    def test_timing_publication_retries_transient_windows_file_lock(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        import json
        original=Path.replace;attempts=[]
        def replace(path,target):
            attempts.append(path)
            if len(attempts)<3:raise PermissionError('temporary scanner lock')
            return original(path,target)
        with TemporaryDirectory()as folder:
            target=Path(folder)/'timings.json'
            with patch.object(Path,'replace',new=replace),patch('performance.time.sleep'):
                Timings(target).save()
            self.assertEqual(len(attempts),3)
            self.assertIn('elapsed_seconds',json.loads(target.read_text()))

    def test_fast_mesh_retains_holes_boundaries_and_canonical_planes(self):
        domain=box(-10,-10,10,10).difference(box(-3,-2,4,5)).union(Polygon([(10,-2),(13.3,1),(10,3)]))
        for profile in ('baseline','fast'):
            with patch.dict(os.environ,EARTH_PERFORMANCE_PROFILE=profile):
                mesh=refined_mesh(export(domain),box(-12,-12,12,12))
            result=coverage(domain,mesh,box(-12,-12,12,12))
            self.assertLess(result['missing_m2'],1e-6)
            for face in mesh['faces']:
                points=[mesh['vertices'][i]for i in face]
                # A face cannot cross an entire canonical two-metre cell.
                self.assertLessEqual(max(p[0]for p in points)-min(p[0]for p in points),2.000001)

    def test_failed_stage_retains_elapsed_and_error(self):
        timings=Timings()
        with self.assertRaises(ValueError):
            with timings.stage('failure'):raise ValueError('retained diagnostic')
        self.assertEqual(timings.data['stages'][0]['status'],'failed')
        self.assertGreaterEqual(timings.data['stages'][0]['seconds'],0)

    def test_grid_is_stable_and_has_no_tile_overlap(self):
        f=frame(52.5,13.4)
        self.assertEqual(f,frame(52.5,13.4))
        a=descriptor(f,0,0);b=descriptor(f,1,0)
        self.assertFalse(set(map(tuple,a['tile_addresses']))&set(map(tuple,b['tile_addresses'])))
        self.assertGreater(coordinates(f,1,0)[1],coordinates(f,0,0)[1])
        with self.assertRaises(ValueError):coordinates(f,1.5,0)

    def test_seam_accepts_shared_slope_and_rejects_changed_ground(self):
        from fixtures import connected
        f=frame(0,0,'hills')
        a=connected('hills',descriptor(f,0,0),coordinates(f,0,0))
        b=connected('hills',descriptor(f,1,0),coordinates(f,1,0))
        self.assertEqual(seam(a,b)['status'],'passed')
        b['scene']['terrain']['source']['absolute_reference_m']+=1
        self.assertEqual(seam(a,b)['status'],'rejected')


if __name__=='__main__':unittest.main()
