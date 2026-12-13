import unittest
from unittest.mock import patch
import tempfile
from pathlib import Path
import earth_backend
import mapdata
import overture
import map_release
from network_runtime import SourceUnavailable


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        cache = tempfile.TemporaryDirectory()
        self.addCleanup(cache.cleanup)
        self.root = Path(cache.name)
        mock = patch.object(map_release, 'CATALOG', self.root/'catalog.json')
        mock.start()
        self.addCleanup(mock.stop)

    def test_expired_release_restarts_entire_extent(self):
        calls = []
        class MapData:
            def __init__(self, path, fetch, release):
                self.release = release
            def close(self):
                pass
            def cell(self, key, layers):
                calls.append((key, self.release))
                if key == 'b' and self.release == old:
                    raise overture.ReleaseGone('removed')
                return (key, self.release)
        old, new = '2026-01-01.0', '2026-02-01.0'
        with patch.object(mapdata, 'MapData', MapData), patch.object(overture, 'latest_release', side_effect=[old,new]):
            cells, release = map_release.acquire(self.root, None, ['a','b'], ['roads','water'])
            self.assertEqual(cells, [('a',new),('b',new)])
            self.assertEqual(release, new)
            self.assertEqual(calls, [('a',old),('b',old),('a',new),('b',new)])
            self.assertEqual(map_release.discover(None), new)

    def test_malformed_catalogue_never_becomes_a_path(self):
        with patch.object(overture, 'latest_release', return_value='../bogus'):
            with self.assertRaises(SourceUnavailable):
                map_release.discover(None)
        self.assertFalse(map_release.CATALOG.exists())

    def test_local_complete_release_skips_catalogue(self):
        version = '2026-04-04.1'
        (self.root/'mapdata'/('v'+str(mapdata.VERSION))/'overture'/version).mkdir(parents=True)
        with patch.object(mapdata.MapData,'has',return_value=True), patch.object(mapdata.MapData,'cell',return_value='warm'), patch.object(map_release,'discover',side_effect=AssertionError):
            self.assertEqual(map_release.acquire(self.root,None,['a'],['roads']), (['warm'],version))
