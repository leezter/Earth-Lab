"""Content-bound acceptance of shared preparation and independently ready tiles."""
from pathlib import Path
from functools import lru_cache
import json,hashlib
from PIL import Image
from shapely.geometry import box
from shapely.ops import unary_union
from surface_mesh import coverage,source_shape,flat_sources
from surface_network import validate
from terrain import height_at
from layout import tile_bounds,MESH_HALF,TILE_PIXELS,GUTTER_PIXELS


def digest(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def check_freeze(root):
    root=Path(root);freeze=json.loads((root/'freeze.json').read_text())
    for name,value in freeze['source_hashes'].items():
        if digest(root.parent/name)!=value:raise ValueError('Frozen input changed: '+name)
    return freeze


def playable(folder):
    folder=Path(folder);certificate=json.loads((folder/'playable-acceptance.json').read_text())
    if certificate['status']!='passed':raise ValueError('Playable geometry was not accepted')
    for name,value in certificate['files'].items():
        if digest(folder/name)!=value:raise ValueError('Playable geometry changed: '+name)
    return certificate


def geometry(folder):
    folder=Path(folder);s=json.loads((folder/'district-data.json').read_text())['scene'];g=json.loads((folder/'geometry.json').read_text())
    from parked_cars import validate_cars
    validate_cars(s);validate(s['surface_network'],s['terrain'])
    from road_closures import validate_closures
    validate_closures(s)
    clip=box(-MESH_HALF,-MESH_HALF,MESH_HALF,MESH_HALF);maximum=0
    @lru_cache(maxsize=524288)
    def ground(x,y):return height_at(s['terrain'],x,y)
    for name,parts in flat_sources(g).items():
        mesh=g['flat'][name];coverage(source_shape(parts,clip),mesh)
        if name=='water':continue
        for face in mesh['faces']:
            points=[mesh['vertices'][i][:2]for i in face];x=sum(p[0]for p in points)/3;y=sum(p[1]for p in points)/3
            error=abs(sum(ground(*p)for p in points)/3-ground(x,y));maximum=max(maximum,error)
            if error>.00002:raise ValueError('Ground layers do not share canonical planes: '+name)
    for building in g['buildings']:coverage(source_shape(building['parts']),building['mesh'])
    for deck in g['bridge_meshes']:
        coverage(source_shape(deck['parts'],clip),deck['mesh'])
        if deck.get('structure_mesh'):
            surface=next(r for r in s['surface_network']['surfaces']if r['id']==deck['id'])
            coverage(source_shape(surface['structure_parts'],clip),deck['structure_mesh'])
    files={name:digest(folder/name)for name in ('district-data.json','geometry.json','pavement-inputs.json')}
    return {'status':'passed','files':files,'content_identity':json.loads((folder/'district-data.json').read_text())['content_identity'],
            'max_ground_plane_error_m':maximum,'region_metres':384,'quadrants':4}


def prepared(folder):
    folder=Path(folder);certificate=json.loads((folder/'preparation-acceptance.json').read_text())
    if certificate['status']!='passed':raise ValueError('Preparation was not accepted')
    for name,value in certificate['files'].items():
        if digest(folder/name)!=value:raise ValueError('Cached preparation changed: '+name)
    return certificate


def tile(folder,record,scene):
    folder=Path(folder);x,y=record['x'],record['y'];core=box(*tile_bounds(x,y));required={}
    for s in scene['surface_network']['surfaces']:
        if s['kind']!='deck':continue
        shape=source_shape(s['parts']).union(source_shape(s.get('structure_parts',[]))).intersection(core)
        if shape.area>.001:required[s['id']]=shape
    for roof in scene.get('bridge_overheads',[]):
        shape=source_shape(roof['parts']).intersection(core)
        if shape.area>.001:required[roof['id']]=shape
    passes=record.get('patches',[])
    if set(p['surface_id']for p in passes)!=set(required):raise ValueError('Tile has missing or unexpected overhead passes')
    decoded=0
    for item in [record['ground']]+passes:
        path=(folder/'baked/tiles'/item['name']).resolve()
        if path.parent!=(folder/'baked/tiles').resolve():raise ValueError('Unsafe tile image name')
        if digest(path)!=item['sha256']:raise ValueError('Tile image hash mismatch')
        with Image.open(path)as im:
            if im.size!=(item['width'],item['height']):raise ValueError('Tile dimensions mismatch')
            im.load();decoded+=im.width*im.height*4
            if item is record['ground']:
                if im.size!=(TILE_PIXELS+2*GUTTER_PIXELS,)*2:raise ValueError('Incorrect core/gutter resolution')
            elif 'A'not in im.getbands():raise ValueError('Overhead pass lacks alpha')
    for sid,shape in required.items():
        images=unary_union([box(*p['bounds'])for p in passes if p['surface_id']==sid])
        if shape.difference(images.buffer(.001)).area>.01:raise ValueError('Tile pass coverage gap')
    if decoded>96*1024**2:raise ValueError('One tile package exceeds the decoded-image limit')
    return {'status':'passed','decoded_bytes':decoded,'required_surfaces':sorted(required)}
