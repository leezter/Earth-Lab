"""Short-lived viewport demand shared by the server and render dispatcher.

The retained completion list is deliberately separate from current viewport
priority. Old camera positions must not remain urgent after the car has moved.
"""
import math
import time

LEASE_SECONDS = 8
BATCH_TILES = 2


def lease(client, tiles, rank, now=None):
    if not isinstance(client, str) or not 1 <= len(client) <= 80:
        raise ValueError('Invalid viewport client')
    if type(rank) is not int or rank not in (0, 1, 2):
        raise ValueError('Invalid viewport rank')
    now = time.time() if now is None else now
    return {'client': client, 'tiles': tiles, 'rank': rank,
            'expires_unix': now + LEASE_SECONDS}


def priorities(requests, ready, views, now=None):
    now = time.time() if now is None else now
    pending = {key: float(value) for key, value in requests.items() if key not in ready}
    for view in views.values():
        if view['expires_unix'] <= now:
            continue
        for index, (x, y) in enumerate(view['tiles']):
            key = f'{x},{y}'
            if key in pending:
                pending[key] = min(pending[key], view['rank'] * 10 + index / 100)
    if any(not math.isfinite(value) for value in pending.values()):
        raise ValueError('Nonfinite render priority')
    return pending


def choose(candidates, last_served):
    """Pick urgent scenery first, rotating equal-priority completion work."""
    if not candidates:
        return None
    return min(candidates, key=lambda identifier: (
        min(candidates[identifier].values()), last_served.get(identifier, 0), identifier))
