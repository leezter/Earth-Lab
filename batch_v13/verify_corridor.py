"""Check all shared edges of the latest accepted jobs in one local frame."""
import json
from pathlib import Path
import statistics
import sys
import time
from urllib.request import urlopen


def call(route):
    with urlopen('http://127.0.0.1:47855/api/'+route, timeout=60) as response:
        return json.load(response)


def check(frame):
    cells = {}
    offset = 0
    while True:
        page = call('sites?offset='+str(offset))
        for job in page:
            cell = job['world_cell']
            if cell['frame']['id'] == frame and job['geometry_ready']:
                cells.setdefault((cell['x'], cell['y']), job)
        if len(page) < 80:
            break
        offset += len(page)
    if not cells:
        raise ValueError('No prepared cells in this frame')
    results = []
    for (x,y), a in cells.items():
        for key in [(x+1,y), (x,y+1)]:
            if key not in cells:
                continue
            b = cells[key]
            result = call('world/seam?a='+a['id']+'&b='+b['id'])
            results.append(dict(a=a['id'], b=b['id'], result=result))
    passed = sum(pair['result']['status']=='passed' for pair in results)
    mean = statistics.mean(j['preparation_seconds'] for j in cells.values())
    outfile = Path(__file__).parent/'custom'/('edges-'+frame+'-'+str(time.time_ns())+'.json')
    with outfile.open('x') as out:
        json.dump(dict(frame=frame, cells=len(cells), mean_seconds=mean, passed=passed, edges=results), out)
    print(outfile, len(cells), 'cells, mean', round(mean, 3), 'seconds,', passed, 'of', len(results), 'edges passed')
    if not passed or passed != len(results):
        raise SystemExit(1)


if __name__ == '__main__':
    check(sys.argv[1])
