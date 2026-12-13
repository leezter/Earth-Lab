"""Retire just the outgoing trip after a successful map teleport."""
import gzip
import logging
import shutil
import re
import threading
import uuid
import region_jobs as jobs
from region_integrity import playable

# Keep failure evidence, logs, manifests and unknown files. No directory tree
# is recursively removed. The installed map providers' caches are out of scope.
PAYLOAD = ('district-data.json', 'geometry.json', 'prepared-scene.blend',
           'pavement-inputs.json', 'prepared-scene.blend1')
wake = threading.Event()


def safe(path):
    if jobs.STORE.resolve() != jobs.STORE.absolute() or path.resolve() != path.absolute():
        raise ValueError('Refusing linked location storage')
    path.absolute().relative_to(jobs.STORE.absolute())
    return path


def location(identifier):
    path = safe(jobs.folder(identifier))
    job = jobs.read(path/'job.json')
    if job['id'] != identifier or job['world_cell']['frame'].get('fixture'):
        raise ValueError('Expected a mapped drive')
    return job


def switch(source, destination):
    with jobs.LOCK:
        if destination in jobs.RETIRING or source in jobs.RETIRING:
            raise ValueError('This trip is already being released')
        old, new = location(source), location(destination)
        current = jobs.read(jobs.ROOT/'freeze.json')['id']
        for job in (old, new):
            if job['renderer_freeze'] != current or not jobs.snapshot(job['id'])['geometry_ready']:
                raise ValueError('Both drives must be playable in this build')
        frame = old['world_cell']['frame']
        if frame['id'] == new['world_cell']['frame']['id']:
            return {'retired': []}
        if new['world_cell']['x'] or new['world_cell']['y']:
            raise ValueError('Expected a map destination')
        playable(jobs.folder(destination))
        records = {}
        for file in jobs.STORE.glob('region-*/job.json'):
            if not re.fullmatch('region-[0-9a-f]{16}', file.parent.name):
                continue
            row = jobs.read(file)
            if (row.get('renderer_freeze') == current and row['world_cell']['frame'] == frame
                    and row['status'] != 'failed' and row['id'] == file.parent.name):
                safe(file.parent)
                records[row['id']] = row['submitted_unix']
        # A persisted list of exact instances prevents a retry deleting a later
        # visit to the same coordinates (region identifiers are deterministic).
        ticket = jobs.STORE/('departure-'+uuid.uuid4().hex+'.json')
        jobs.save(ticket, dict(frame=frame, version=current, records=records))
        jobs.RETIRING.update(records)
        for key in records:
            jobs.PREPARING.discard(key)
            jobs.MESHING.discard(key)
            jobs.RENDERING.discard(key)
        if jobs.SERVER_ACTIVE:
            wake.set()
        return {'retired': list(records)}


def release(path):
    # Preserve the original diagnostics for any failed build.
    for name in ('job.json', 'render-state.json', 'mesh-status.json'):
        file = path/name
        if file.exists() and jobs.read(file).get('status') == 'failed':
            return
    files = [path/name for name in PAYLOAD]
    tiles = safe(path/'baked'/'tiles')
    if tiles.is_dir():
        files.extend(tiles.glob('*.webp'))
    for file in files:
        if file.is_file():
            safe(file).unlink()
    # Blender progress logs can be larger than the playable scene. Keep a
    # lossless copy of those diagnostics without retaining the uncompressed log.
    for log in path.glob('render-*.log'):
        if not re.fullmatch(r'render-[0-9]+\.log', log.name) or log.stat().st_size < 1048576:
            continue
        target = safe(log.with_suffix('.log.gz'))
        if target.exists():
            continue
        temp = log.with_name(uuid.uuid4().hex+'.tmp')
        try:
            with safe(log).open('rb') as src, gzip.open(temp, 'xb', compresslevel=1) as dst:
                shutil.copyfileobj(src, dst)
            temp.rename(target)
            log.unlink()
        finally:
            temp.unlink(missing_ok=True)


def collect(ticket):
    info = jobs.read(ticket)
    complete = True
    for key, stamp in info['records'].items():
        with jobs.LOCK:
            source = safe(jobs.folder(key))
            archive = safe(jobs.STORE/'retired'/ticket.stem/key)
            if not archive.exists() and (source/'job.json').exists():
                job = location(key)
                if (job['submitted_unix'] != stamp or job['renderer_freeze'] != info['version']
                        or job['world_cell']['frame'] != info['frame']):
                    continue
                if key in (jobs.PREPARE_ACTIVE, jobs.MESH_ACTIVE, jobs.RENDER_ACTIVE):
                    complete = False
                    continue
                archive.parent.mkdir(parents=True, exist_ok=True)
                source.rename(archive)
            jobs.RETIRING.discard(key)
        if archive.exists():
            release(archive)
    if complete:
        ticket.unlink()


def sweep():
    for ticket in jobs.STORE.glob('departure-*.json'):
        if not re.fullmatch('departure-[0-9a-f]{32}\\.json', ticket.name):
            continue
        try:
            safe(ticket)
            collect(ticket)
        except (OSError, ValueError, KeyError):
            logging.exception('Deferred journey cleanup %s', ticket)


def start():
    sweep()
    def worker():
        while True:
            wake.wait(10)
            wake.clear()
            sweep()
    threading.Thread(target=worker, name='journey-storage', daemon=True).start()
