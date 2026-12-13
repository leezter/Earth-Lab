"""Coarse current conditions for the local viewer. Never runs in a preparation worker."""
from collections import OrderedDict
import json
import math
import threading
import time
import urllib.parse
import urllib.request
from network_runtime import SourceUnavailable

CACHE = OrderedDict()
LOCK = threading.Lock()
FIELDS = 'temperature_2m,precipitation,weather_code,snowfall,wind_speed_10m,cloud_cover,visibility'


def current(lat, lon):
    if not math.isfinite(lat+lon) or abs(lat)>90 or abs(lon)>180:
        raise ValueError('Invalid weather location')
    key = round(lat, 2), round(lon, 2)
    with LOCK:
        now = time.time()
        saved = CACHE.get(key)
        if saved and saved[0]>now:
            if saved[1] is None:raise SourceUnavailable('Open-Meteo')
            return saved[1]
        params = dict(latitude=key[0], longitude=key[1], current=FIELDS, timezone='auto', timeformat='unixtime')
        url = 'https://api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(params)
        try:
            with urllib.request.urlopen(url,timeout=6) as response:
                data = json.loads(response.read(65536))
            if not data['timezone'] or not math.isfinite(data['current']['time']):
                raise ValueError('Missing observation time')
            result = dict(timezone=data['timezone'], current=data['current'], source='Open-Meteo', location=key)
            CACHE[key] = (now+600,result)
            return result
        except (OSError,ValueError,TypeError,KeyError) as error:
            CACHE[key] = (now+60,None)
            raise SourceUnavailable('Open-Meteo',[str(error)]) from error
        finally:
            while len(CACHE)>96:CACHE.popitem(last=False)
