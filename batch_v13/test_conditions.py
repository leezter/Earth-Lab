import io
import json
import unittest
from unittest.mock import patch
import conditions


class WeatherChecks(unittest.TestCase):
    def setUp(self):
        isolated = patch.object(conditions, 'CACHE', conditions.OrderedDict())
        isolated.start()
        self.addCleanup(isolated.stop)

    def test_rounding_expiry_and_offline(self):
        sample = dict(timezone='Europe/Berlin', current=dict(time=100, weather_code=3))
        with patch.object(conditions.time, 'time', return_value=100) as now, \
                patch.object(conditions.urllib.request, 'urlopen') as fetch:
            fetch.return_value = io.BytesIO(json.dumps(sample).encode())
            self.assertEqual(conditions.current(52.5012, 13.3711)['timezone'], 'Europe/Berlin')
            self.assertIn('latitude=52.5&longitude=13.37&', fetch.call_args.args[0])
            self.assertEqual(conditions.current(52.502, 13.372)['current'], sample['current'])
            self.assertEqual(fetch.call_count, 1)
            fetch.side_effect = TimeoutError()
            now.return_value = 705
            for _ in range(2):
                with self.assertRaises(conditions.SourceUnavailable):
                    conditions.current(52.50, 13.37)
            self.assertEqual(fetch.call_count, 2)
            now.return_value = 770
            fetch.side_effect = None
            fetch.return_value = io.BytesIO(json.dumps(sample).encode())
            self.assertEqual(conditions.current(52.50, 13.37)['current'], sample['current'])
            self.assertEqual(fetch.call_count, 3)

    def test_invalid_location(self):
        for point in [(91, 13), (11, 181), (float('nan'), 0), (0, float('inf'))]:
            with self.assertRaises(ValueError):
                conditions.current(*point)
