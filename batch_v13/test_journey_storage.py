import gzip
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import region_jobs as jobs
import journey_storage as storage


class JourneyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        for name, value in dict(ROOT=root, STORE=root/'custom', PREPARING=set(),
                MESHING=set(), RENDERING=set(), RETIRING=set(), PREPARE_ACTIVE=None,
                MESH_ACTIVE=None, RENDER_ACTIVE=None).items():
            swap = patch.object(jobs, name, value)
            swap.start()
            self.addCleanup(swap.stop)
        jobs.save(root/'freeze.json', {'id':'current'})
        self.start = self.make(1, 'Bradford')
        self.end = self.make(2, 'Bradford', y=700)
        self.new = self.make(3, 'London')

    def make(self, n, frame, y=0, status='ready', version='current', stamp=1):
        key = 'region-%016x' % n
        folder = jobs.folder(key)
        folder.mkdir(parents=True)
        jobs.save(folder/'job.json', dict(id=key, submitted_unix=stamp, status=status,
            renderer_freeze=version, world_cell=dict(frame=dict(id=frame, fixture=None),x=0,y=y)))
        jobs.save(folder/'playable-acceptance.json', dict(status='passed', files={}))
        (folder/'district-data.json').write_text('data')
        return key

    def test_departure_is_scoped_and_releases_large_files(self):
        failed = self.make(4, 'Bradford', status='failed')
        historical = self.make(5, 'Bradford', version='old')
        other = self.make(6, 'unrelated')
        start = jobs.folder(self.start)
        (start/'baked/tiles').mkdir(parents=True)
        (start/'baked/tiles/tile-0-0-1.webp').write_bytes(b'tile')
        (start/'prepared-scene.blend').write_bytes(b'scene')
        (start/'render-1.log').write_bytes(b'x'*1100000)
        self.assertEqual(storage.switch(self.end,self.start)['retired'],[])
        self.assertFalse(jobs.RETIRING)
        self.assertEqual(set(storage.switch(self.end,self.new)['retired']),{self.end,self.start})
        storage.sweep()
        self.assertFalse(jobs.RETIRING)
        for key in [self.start,self.end]:
            self.assertFalse(jobs.folder(key).exists())
        for key in [self.new,failed,historical,other]:
            self.assertTrue((jobs.folder(key)/'district-data.json').exists())
        archive = jobs.STORE/'retired'
        for ext in ['*.blend','*.webp','district-data.json']:
            self.assertFalse(list(archive.rglob(ext)))
        self.assertEqual(gzip.decompress(next(archive.rglob('*.gz')).read_bytes()),b'x'*1100000)

    def test_active_worker_and_later_return(self):
        jobs.PREPARE_ACTIVE=self.end
        jobs.PREPARING.add(self.end)
        storage.switch(self.start,self.new)
        storage.sweep()
        self.assertTrue(jobs.folder(self.end).exists())
        self.make(1,'Bradford',stamp=2)
        jobs.PREPARE_ACTIVE=None
        storage.sweep()
        self.assertTrue((jobs.folder(self.start)/'district-data.json').exists())
        self.assertFalse(jobs.folder(self.end).exists())

    def test_reject_failed_tampered_or_non_origin_destination(self):
        for key in [self.make(4,'Paris',status='failed'),self.make(5,'Paris',y=3),'../not-a-region']:
            with self.assertRaises(ValueError):
                storage.switch(self.start,key)
        jobs.save(jobs.folder(self.new)/'playable-acceptance.json',dict(status='failed'))
        with self.assertRaises(ValueError):
            storage.switch(self.end,self.new)
        storage.sweep()
        self.assertFalse(jobs.RETIRING)
        self.assertTrue(jobs.folder(self.start).exists())
