import unittest
from world_grid import frame, coordinates, longitude_ranges
from pathlib import Path
from unittest.mock import patch
import region_jobs


class LongTrips(unittest.TestCase):
    def test_longitude_wrap_and_return(self):
        f=frame(0,179.999)
        self.assertAlmostEqual(coordinates(f,1,0)[1],-179.99755047,places=6)
        self.assertLess(coordinates(f,10001,0)[1],0)
        self.assertAlmostEqual(coordinates(f,0,0)[1],179.999)
        self.assertEqual(len(longitude_ranges(179,181)),2)
        self.assertEqual(len(longitude_ranges(-181,-179)),2)
        self.assertRaises(ValueError,coordinates,f,0,999999)
        self.assertRaises(ValueError,coordinates,f,True,0)

    def test_file_contention(self):
        with patch.object(Path,'read_bytes',side_effect=[PermissionError(),PermissionError(),b'{}']),patch('region_jobs.time.sleep'):
            self.assertEqual(region_jobs.read('test'),{})
