"""Pick one immutable Overture release per complete source extent.

Reuse a fully populated local release offline. Discover the current catalogue
only for missing inputs. Never change adapter globals or combine partial layers.
"""
import json
from pathlib import Path
import re
import time

from network_runtime import SourceUnavailable

CATALOG = Path(__file__).parent / 'custom' / 'overture-catalog.json'
RELEASE = re.compile(r'20[0-9]{2}-[0-9]{2}-[0-9]{2}\.[0-9]{1,3}')


def discover(fetcher, force=False):
    import overture
    import region_jobs
    try:
        info = region_jobs.read(CATALOG)
        if not RELEASE.fullmatch(info['release']):
            info = None
    except (OSError, KeyError, TypeError, ValueError):
        info = None
    if not force and info and 0 <= time.time()-info.get('checked', 0) < 21600:
        return info['release']
    try:
        release = overture.latest_release(fetcher)
        if not RELEASE.fullmatch(release):
            raise ValueError('Unrecognised Overture catalogue version')
        region_jobs.save(CATALOG, dict(release=release, checked=time.time()))
        return release
    except (OSError, ValueError, TypeError, KeyError) as error:
        if info and not force:
            return info['release']
        raise SourceUnavailable('Overture catalogue', [str(error)]) from error


def acquire(cache, fetcher, keys, layers):
    import mapdata
    import overture
    root = Path(cache) / 'mapdata' / ('v'+str(mapdata.VERSION)) / 'overture'
    local = sorted((p.name for p in root.glob('*') if RELEASE.fullmatch(p.name)), reverse=True)

    def reader(release):
        return mapdata.MapData(str(cache), fetcher, release=release)

    def load(md):
        try:
            return [md.cell(key, layers=layers) for key in keys], md.release
        finally:
            md.close()

    for release in local:
        md = reader(release)
        if all(md.has(key, layer) for key in keys for layer in layers):
            return load(md)
        md.close()
    release = discover(fetcher)
    try:
        try:
            return load(reader(release))
        except overture.ReleaseGone:
            replacement = discover(fetcher, force=True)
            if replacement == release:
                raise
            return load(reader(replacement))
    except OSError as error:
        raise SourceUnavailable('Overture map data', [str(error)]) from error
