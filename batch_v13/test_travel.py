import math, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from projection import Projection, LIMIT
from world_grid import frame, coordinates
import region_jobs as jobs
from road_closures import supported_network
from surface_network import validate
from terrain import finalize
from test_bridges import way, source, terrain


class Travel(unittest.TestCase):
    def test_baseline_bridge_clipping_preserves_real_road_coordinates(self):
        from bridge_sources import strip_elevated
        a=Projection(dict(frame=frame(53.726298,-1.859909),x=0,y=0))
        points=[a.geo(x,5)[::-1] for x in (-100,100)]
        raw={'roads':[{'parts':[[points]],'id':'street','width':7,'class':'residential'}]}
        bridge=way(1,[a.geo(x,5)[::-1] for x in (-10,10)],[1,2],{'bridge':'yes'})
        out,_=strip_elevated(raw,{'elements':[bridge]},a.point,inverse=a.geo)
        pieces=out['roads'][0]['parts']
        self.assertEqual(len(pieces),2)
        for part,expected in zip(pieces,[[-100,-10],[10,100]]):
            for point,x in zip(part[0],expected):
                np.testing.assert_allclose(a.point(point),[x,5],atol=1e-5)

    def test_split_topology_only_for_size_errors(self):
        from pavement_sources import osm_box
        failed=({'elements':[]},{'status':'unavailable','too_large':True})
        data=({'elements':[{'type':'way','id':1}]},{'status':'available','cache_reused':True})
        with patch('pavement_sources.read_box',side_effect=[failed,data,data]) as read:
            result,meta=osm_box([0,1,2,3])
            self.assertEqual(read.call_count,3)
            self.assertEqual(len(result['elements']),1)
            self.assertEqual(len(meta['parts']),2)
        with patch('pavement_sources.read_box',return_value=({},dict(status='unavailable'))) as read:
            self.assertEqual(osm_box([0,1,2,3])[1]['status'],'unavailable')
            self.assertEqual(read.call_count,1)

    def test_shared_water_uses_local_neighbourhood_even_with_different_crops(self):
        from bridge_system import fit_water
        from shapely.geometry import box
        from terrain import raster_height
        def canal(shift,datum):
            # A sloping canal crosses two scenes. Their medians and local
            # zero points differ. Only shared samples may affect the seam.
            yy,xx=np.indices((101,101))
            grid=(xx*6-300+shift)*.01+np.sin(yy/5)-datum
            t={'step':6,'origin':[-300,-300],'heights':grid.tolist()}
            fit_water(t,box(-284,-46,284,46),shared=True)
            self.assertTrue(t['water_surface']['inferred'])
            self.assertEqual(t['heights'][5],grid[5].tolist())
            return t
        a,b=canal(0,23),canal(384,27)
        for x in range(182,203):
            for y in range(-48,49,2):
                self.assertAlmostEqual(raster_height(a,x,y)+23,raster_height(b,x-384,y)+27,places=7)

    def test_roadbed_fit_keeps_the_sampled_grade_within_policy(self):
        from terrain import fit_shared_grid, height_at
        from terrain_surface import canonical_grid
        t={'surface_grid':canonical_grid(lambda x,y:0,half=4)}
        # Overlapping fits pull a shared vertex toward incompatible heights.
        roads=[{'kind':'ground','points':[[0,0],[2,0]],'profile':[[0,0],[2,0]]},
               {'kind':'ground','points':[[0,0],[0,2]],'profile':[[0,1.5],[2,1.5]]}]
        fit_shared_grid(t,{'policy':{'max_grade':.18},'surfaces':roads})
        self.assertGreater(t['roadbed_projection']['grade_adjustments'],0)
        for p in ((2,0),(0,2)):
            self.assertLessEqual(abs(height_at(t,0,0)-height_at(t,*p))/2,.18)

    def test_round_trip_shared_edge_and_longitudinal_wrap(self):
        for lat,lon,x,y in [(52.5,13.4,1100,-2000),(84.6,179.99,1,1),
                            (-84.8,-179.98,-1,1),(0,179.999,104362,0)]:
            f=frame(lat,lon)
            a,b=[Projection(dict(frame=f,x=i,y=y)) for i in [x,x+1]]
            for v in [-192,0,192]:
                p=a.geo(192,v)[::-1]
                np.testing.assert_allclose(a.point(p),[192,v],atol=1e-6)
                np.testing.assert_allclose(b.point(p),[-192,v],atol=1e-6)
                self.assertAlmostEqual(a.geo(192,v)[0],b.geo(-192,v)[0],places=9)
                ys,xs=a.samples(np.array([192]),np.array([v]))
                self.assertAlmostEqual(ys[0],p[1],places=9)
                self.assertAlmostEqual(math.remainder(xs[0]-p[0],360),0,places=9)

    def test_1000km_high_latitude_scale_and_polar_guard(self):
        f=frame(72,10)
        a=Projection(dict(frame=f,x=0,y=-2604))
        lat,lon=a.geo()
        dx,dy=a.point((lon+1/(111319.490793*math.cos(math.radians(lat))),lat))
        self.assertLess(abs(math.hypot(dx,dy)-1),.013)
        for sign in (-1,1):
            f=frame(LIMIT*sign,0)
            self.assertAlmostEqual(coordinates(f,0,0)[0],sign*LIMIT)
            with self.assertRaises(ValueError):coordinates(f,0,-sign)

    def test_urgent_preparation_displaces_only_background_and_can_resume(self):
        with tempfile.TemporaryDirectory() as root, patch.object(jobs,'STORE',Path(root)), \
             patch.object(jobs,'PREPARING',set()),patch.object(jobs,'PREPARE_ACTIVE',None), \
             patch.object(jobs,'dispatch_prepare'):
            first=jobs.submit(1,2)
            f=first['world_cell']['frame']['id']
            others=[jobs.submit(frame=f,x=x,priority=10+x) for x in range(1,6)]
            jobs.PREPARE_ACTIVE=others[0]['id']
            jobs.interest(f,[[0,0],[1,0],[2,0],[3,0],[4,0]])
            urgent=jobs.submit(frame=f,x=-1,priority=11)
            self.assertIn(first['id'],jobs.PREPARING)
            self.assertIn(others[0]['id'],jobs.PREPARING)
            self.assertIn(urgent['id'],jobs.PREPARING)
            self.assertEqual(jobs.snapshot(others[-1]['id'])['status'],'deferred')
            resumed=jobs.submit(frame=f,x=5,priority=11)
            self.assertEqual(resumed['id'],others[-1]['id'])
            self.assertEqual(resumed['status'],'queued')
            self.assertEqual(len(jobs.PREPARING),6)

    def test_ordinary_road_grading_is_not_a_bridge_approach(self):
        # Two independent centre lines touch in plan. A trough at the
        # crossing is smoothed along the east-west road only.
        t=terrain()
        for row in t['heights']:
            row[len(row)//2]=-2
        osm=source()
        osm['elements'].extend([way(10,[(0,170),(0,190)],[10,11]),
                                way(11,[(-60,180),(60,180)],[12,13])])
        from surface_network import compile_network
        network=compile_network(osm,lambda p:p,t,branched=True)
        road=next(s for s in network['surfaces'] if s['id']=='osm-11-0')
        self.assertEqual(road['kind'],'ground')
        self.assertNotIn(road['id'],[r['id'] for r in t['embankments']])

    def test_branching_bridge_endpoint(self):
        osm=source()
        osm['elements'].append(way(5,[(-20,0),(-100,90)],[1,7]))
        t=terrain()
        network,closed=supported_network(osm,lambda p:p,t,[])
        finalize(t,network);validate(network,t)
        self.assertFalse(closed)
        deck=next(s for s in network['surfaces'] if s['kind']=='deck')
        self.assertGreaterEqual(len(deck['connections']),3)

    def test_ambiguous_pair_does_not_close_independent_parallel_bridge(self):
        osm={'elements':[way(1,[(-40,0),(40,0)],[1,2],{'bridge':'yes','layer':'1'}),
                         way(2,[(0,-8),(0,5)],[3,4],{'bridge':'yes','layer':'1'}),
                         way(3,[(-40,19),(40,19)],[5,6],{'bridge':'yes','layer':'1'}),
                         way(4,[(-150,19),(-40,19)],[7,5]),way(5,[(40,19),(150,19)],[6,8])]}
        t=terrain()
        network,closed=supported_network(osm,lambda p:p,t,[])
        finalize(t,network);validate(network,t)
        self.assertEqual({'osm:1','osm:2'},{c['id'] for c in closed})
        self.assertTrue(any(s['kind']=='deck' for s in network['surfaces']))
