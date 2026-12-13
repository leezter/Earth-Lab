"""Check current renderer, materials and static browser dependencies without a build."""
from pathlib import Path
import hashlib
import json
import re
import sys
from urllib.parse import urlsplit

REPO = Path(__file__).resolve().parent.parent
EDITION = REPO / 'batch_v13'
sys.path.insert(0, str(EDITION))
from region_integrity import check_freeze


def browser_path(url, source=None):
    path = urlsplit(url).path
    if path.startswith('./'):
        path = path[2:]
    if path.startswith('/rv/'):
        relative = path[4:]
        local = EDITION / 'runtime' / relative
        return local if local.is_file() else REPO / 'web/rv' / relative
    if path.startswith('/'):
        return EDITION / 'web' / path[1:]
    if source and source.is_relative_to(EDITION / 'runtime'):
        return source.parent / path
    if path.startswith('rv/'):
        return browser_path('/' + path)
    return (source.parent if source else EDITION / 'web') / path


def check():
    freeze = check_freeze(EDITION)
    material_files = 0
    for material in json.loads((REPO / 'assets/materials/batch-manifest.json').read_text(encoding='utf-8-sig')):
        for item in material['files']:
            path = REPO / item['path']
            if hashlib.md5(path.read_bytes()).hexdigest() != item['md5']:
                raise ValueError('Material checksum mismatch: ' + item['path'])
            material_files += 1

    checked = set()
    pending = [EDITION / 'web/index.html', EDITION / 'web/gallery.html']
    while pending:
        path = pending.pop().resolve()
        if path in checked:
            continue
        if not path.is_file():
            raise ValueError('Missing browser dependency: ' + str(path.relative_to(REPO)))
        checked.add(path)
        if path.suffix not in {'.html', '.js', '.css'} or 'vendor' in path.parts:
            continue
        content = path.read_text(encoding='utf-8')
        if path.suffix == '.html':
            urls = re.findall(r'(?:src|href)=[\'"]([^\'"]+)', content)
        else:
            urls = re.findall(r'(?:import\s+(?:[^;\n]*?\s+from\s+)?|export\s+[^;\n]*?\s+from\s+)[\'"]([^\'"]+)', content)
        for url in urls:
            if url.startswith(('http:', 'https:', 'data:', '#', '/api/')) or url == '/config.js' or url == '/':
                continue
            pending.append(browser_path(url, path))

    print(json.dumps({'renderer': freeze['id'], 'frozen_inputs': len(freeze['source_hashes']),
                      'material_files': material_files, 'browser_dependencies': len(checked), 'status': 'passed'}))


if __name__ == '__main__':
    check()
