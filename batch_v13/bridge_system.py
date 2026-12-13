"""Attach terrain, independent road surfaces and height-aware obstacles to v10."""
from shapely.geometry import Point,Polygon,LineString
from shapely.ops import unary_union
import numpy as np
import copy,os

import terrain_sources
from surface_network import compile_network,validate
from bridge_geometry import obstacles
from surface_network import export
from terrain import height_at,finalize


def fit_water(terrain,water,shared):
    """Use the same DEM neighbourhood on both sides of any shared bank."""
    from shapely import intersects_xy
    z=np.asarray(terrain['heights'],dtype=float)
    y,x=np.indices(z.shape)
    step=terrain['step']
    mask=intersects_xy(water,terrain['origin'][0]+step*x,terrain['origin'][1]+step*y)
    if not mask.any():return
    if not shared:
        level=float(np.percentile(z[mask],25))
        z[mask]=level
        terrain['water_level_local_m']=level
    else:
        # A percentile for the whole region varies by crop. Each DEM post
        # instead uses nearby mapped water only. The radius and smoothing
        # footprint fit inside the shared context, even at a four-way corner.
        radius=max(1,int(30/step))
        values=np.where(mask,z,np.nan)
        windows=np.lib.stride_tricks.sliding_window_view(
            np.pad(values,radius,constant_values=np.nan),(2*radius+1,)*2)
        samples=windows[mask]
        ordered=np.sort(samples.reshape(len(samples),-1),axis=1)
        n=np.sum(np.isfinite(ordered),axis=1)
        z[mask]=ordered[np.arange(len(n)),(n-1)//4]
        for _ in range(2):
            weights=np.zeros_like(z)
            total=np.zeros_like(z)
            for axis in (0,1):
                for shift in (-1,1):
                    inside=np.roll(mask,shift,axis)
                    weights+=inside
                    total+=np.where(inside,np.roll(z,shift,axis),0)
            z[mask]=((total+4*z)/(weights+4))[mask]
        terrain['water_surface']={'policy':'local-water-percentile-v1','inferred':True,
                                  'radius_m':radius*step,'smoothing_steps':2}
    terrain['heights']=z.tolist()


def enrich(data,osm,xy,terrain_input=None):
    s=data['scene'];lat,lon=s['origin'];terrain=copy.deepcopy(terrain_input)if terrain_input is not None else terrain_sources.read(lat,lon)
    water=unary_union([Polygon(p[0],p[1:]).buffer(0) for p in s['water']])
    if not water.is_empty:fit_water(terrain,water,shared=bool(os.environ.get('EARTH_WORLD_CELL')))
    from road_closures import supported_network
    network,closures=supported_network(osm,xy,terrain,s['water'])
    s['road_closures']=closures
    finalize(terrain,network)
    checks=validate(network,terrain)
    additions=[g for g in network['surfaces']if g['kind']=='approach'or g.get('ordering_inferred')]
    if additions:protected=unary_union([Polygon(p[0],p[1:]).buffer(0)for p in s['pavements']]+[Polygon(p[0],p[1:]).buffer(0)for b in s['buildings']for p in b['parts']])
    overlays=[]
    for surface in additions:
        original=unary_union([Polygon(p[0],p[1:]).buffer(0)for p in surface['parts']])
        footprint=original.difference(protected).buffer(0)
        surface['parts']=export(footprint);surface['clipped_from_protected_ground_m2']=original.difference(footprint).area
        overlays.append((surface['surface'],footprint))
    if overlays:
        from surface_mesh import source_shape
        mask=unary_union([g for _,g in overlays])
        owners={k:source_shape(v).difference(mask) for k,v in s['surfaces'].items()}
        claimed=Polygon()
        for family,footprint in reversed(overlays):
            owners[family]=owners.get(family,Polygon()).union(footprint.difference(claimed))
            claimed=claimed.union(footprint)
        s['surfaces']={k:export(g) for k,g in owners.items()}
        s['roads']=export(source_shape(s['roads']).union(mask))
    decks=[g for g in network['surfaces']if g['kind']=='deck']
    if decks:
        nearest=min(decks,key=lambda g:LineString(g['points']).distance(Point(0,0)))
        point=LineString(nearest['points']).interpolate(LineString(nearest['points']).project(Point(0,0)))
        if abs(point.x)<80 and abs(point.y)<80:s['spawn']={'x':point.x,'y':point.y,'surface_id':nearest['id']}
    from bridge_structures import attach,finish_obstacles
    attach(s,network,terrain,osm,xy)
    # Do not publish bridge edges that intersect an unrelated building. Ground
    # solids below a deck are filtered by height in the browser.
    from shapely import STRtree
    shapes=[unary_union([Polygon(p[0],p[1:]).buffer(0) for p in b.get('collision_parts',b['parts'])])
            for b in s['buildings']] if decks else []
    index=STRtree(shapes)
    for bridge in network['report']['records']:
        deck=next(g for g in network['surfaces']if g['id']==bridge['id'])
        ribbon=LineString(deck['points']).buffer(deck['width']/2)
        for i in sorted(index.query(ribbon)):
            building=s['buildings'][i];shape=shapes[i]
            if ribbon.intersection(shape).area>.1:
                centre=shape.centroid
                from terrain import profile_at
                if height_at(terrain,centre.x,centre.y)+building['height']>=profile_at(deck,centre.x,centre.y)[0]-.45:
                    from surface_mesh import source_shape
                    before=source_shape(deck['parts']);blocked=before.intersection(shape.buffer(.15))
                    deck['parts']=export(before.difference(shape.buffer(.15)));deck['blocked_parts']=export(source_shape(deck.get('blocked_parts',[])).union(shape.buffer(.15)))
                    network['report']['omitted'].append({'id':deck['id'],'reason':'Bridge section inside mapped building remains blocked; no building passage or floor inferred',
                        'blocked_area_m2':blocked.area,'building_height_m':building['height']})
    obstacles(network,terrain)
    finish_obstacles(network)
    s.update(terrain=terrain,surface_network=network,bridge_report=network['report'],bridge_checks=checks)
    s['notes'].append('Bridges use mapped topology, inferred metric profiles and generic structures; terrain is relative, provider-dependent elevation.')
    return data
