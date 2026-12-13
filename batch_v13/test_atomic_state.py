import json,tempfile,unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from region_jobs import save
class AtomicStateTests(unittest.TestCase):
    def test_concurrent_same_boundary_writes_are_independent(self):
        with tempfile.TemporaryDirectory()as directory:
            path=Path(directory)/'boundary.json'
            with ThreadPoolExecutor(max_workers=8)as pool:
                list(pool.map(lambda i:save(path,{'value':i}),range(40)))
            self.assertIn(json.loads(path.read_text())['value'],range(40))
            self.assertEqual(list(Path(directory).glob('*.tmp')),[])
