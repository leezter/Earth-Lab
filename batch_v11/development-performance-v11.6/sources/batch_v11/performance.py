"""Explicit, frozen performance policies and incremental phase measurements."""
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import json
import os
import time

PROFILES = {
    'baseline': dict(fast_mesh=False, direct_objects=False, persistent_data=False,
                     encoder_workers=1, webp_method=6),
    'fast': dict(fast_mesh=True, direct_objects=True, persistent_data=True,
                 encoder_workers=3, webp_method=6),
}


def policy(name=None):
    name = name or os.environ.get('EARTH_PERFORMANCE_PROFILE', 'fast')
    if name not in PROFILES:
        raise ValueError('Unknown performance profile')
    return {'name': name, **PROFILES[name]}


class Timings:
    def __init__(self, path=None):
        self.path = Path(path) if path else None
        self.start = time.perf_counter()
        self.data = {'schema': 1, 'started_utc': datetime.now(timezone.utc).isoformat(),
                     'profile': policy(), 'stages': []}

    def save(self):
        self.data['elapsed_seconds'] = time.perf_counter() - self.start
        if self.path:
            temporary = self.path.with_suffix('.tmp')
            temporary.write_text(json.dumps(self.data, indent=2), encoding='utf-8')
            # Windows scanners can briefly hold a just-written JSON file open.
            # Retain atomic publication and retry that transient sharing error.
            for attempt in range(8):
                try:
                    temporary.replace(self.path)
                    break
                except PermissionError:
                    if attempt==7:raise
                    time.sleep(.02*(attempt+1))

    @contextmanager
    def stage(self, name, **details):
        record = {'name': name, 'start_seconds': time.perf_counter() - self.start, **details}
        self.data['stages'].append(record)
        start, cpu = time.perf_counter(), time.process_time()
        try:
            yield record
            record['status'] = 'passed'
        except BaseException as error:
            record.update(status='failed', error=str(error))
            raise
        finally:
            record.update(seconds=time.perf_counter()-start, cpu_seconds=time.process_time()-cpu)
            self.save()


ACTIVE = None


def measured(name, function, *args, **kwargs):
    if ACTIVE is None:
        return function(*args, **kwargs)
    with ACTIVE.stage(name):
        return function(*args, **kwargs)
