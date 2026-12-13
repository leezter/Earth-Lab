import copy,unittest
from unittest.mock import patch
from shapely.geometry import LineString,box
from road_closures import supported_network,attach,record
from surface_network import compile_network,UnsupportedLayout
from surface_mesh import source_shape
from terrain_sources import flat
from test_bridges import source,way

class ClosureTests(unittest.TestCase):
    def test_unmatched_baseline_in_scene_is_closed_not_flattened(self):
        from bridge_sources import strip_elevated
        raw={'roads':[{'id':'unknown','class':'service','level':1,'width':5,'parts':[[[[-20,0],[20,0]]]]}]}
        result,closed=strip_elevated(raw,{'elements':[]},lambda p:p,allow_closures=True)
        self.assertEqual(result['roads'],[]);self.assertEqual(closed[0]['id'],'baseline:unknown');self.assertTrue(closed[0]['closed_all_levels'])
    def test_real_ambiguous_crossing_closes_both_decks(self):
        terrain=flat();terrain['source']['status']='available'
        osm={'elements':[way(1,[(-20,0),(20,0)],[1,2],{'bridge':'yes','layer':'1'}),
                         way(2,[(0,-20),(0,20)],[3,4],{'bridge':'yes','layer':'1'}),
                         way(3,[(80,0),(120,0)],[5,6])]}
        network,closed=supported_network(osm,lambda p:p,terrain,[])
        self.assertEqual({c['id']for c in closed},{'osm:1','osm:2'})
        self.assertFalse(any(s['kind']=='deck'for s in network['surfaces']))
    def test_supported_bridge_unchanged(self):
        a=flat();a['source']['status']='available';b=copy.deepcopy(a)
        expected=compile_network(source(),lambda p:p,a)
        actual,closed=supported_network(source(),lambda p:p,b,[])
        self.assertEqual(actual,expected);self.assertEqual(closed,[])
    def test_unresolved_layer_and_tunnel_are_closed_with_original_facts(self):
        osm={'elements':[way(1,[(-20,0),(20,0)],[1,2],{'layer':'-1'}),way(2,[(0,-20),(0,20)],[3,4],{'tunnel':'yes'}),way(3,[(50,0),(100,0)],[5,6])]}
        network,closed=supported_network(osm,lambda p:p,flat(),[])
        self.assertEqual({c['id']for c in closed},{'osm:1','osm:2'})
        self.assertEqual(closed[0]['source']['tags']['layer'],'-1')
        self.assertFalse(any(g['id'].startswith(('osm-1-','osm-2-'))for g in network['surfaces']))
        self.assertTrue(any(g['id'].startswith('osm-3-')for g in network['surfaces']))
    def test_known_failed_component_is_closed_but_unrelated_errors_propagate(self):
        original=compile_network;calls=[]
        def fail_once(osm,*args,**kwargs):
            calls.append(osm)
            if len(calls)==1:raise UnsupportedLayout('Bad ordering bridge-1-0')
            return original(osm,*args,**kwargs)
        with patch('surface_network.compile_network',side_effect=fail_once):
            _,closed=supported_network(source(),lambda p:p,flat(),[])
        self.assertIn('osm:1',{c['id']for c in closed})
        self.assertTrue(any(c['id'].startswith('approach:')for c in closed))
        with patch('surface_network.compile_network',side_effect=ValueError('Controlled programmer failure')):
            with self.assertRaisesRegex(ValueError,'programmer'):supported_network(source(),lambda p:p,flat(),[])
    def test_closure_removes_driveable_ownership(self):
        from surface_network import export
        parts=export(box(-50,-10,50,10));scene={'roads':parts,'surfaces':{'asphalt':parts},'surface_network':{'surfaces':[{'parts':parts}]},'notes':[]}
        closure=record('test','Unresolved',[LineString([(0,-20),(0,20)])],6,{'tags':{'layer':'-1'}})
        attach(scene,[closure]);self.assertLess(source_shape(scene['roads']).intersection(source_shape(closure['parts'])).area,1e-8)
