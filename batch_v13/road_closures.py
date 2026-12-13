"""Conservative, visible closures; unsupported geometry never becomes a road."""
import copy,re
from shapely import set_precision
from shapely.geometry import LineString,Polygon,box
from shapely.ops import unary_union


def record(identifier,reason,lines,width,source):
    from surface_network import export
    shape=set_precision(unary_union([line.buffer(width/2+1,cap_style=1)for line in lines]),.001)
    return {'id':identifier,'reason':reason,'parts':export(shape),'closure':True,
            'closed_all_levels':True,'boundary_inferred':True,'source':copy.deepcopy(source),
            'visible_in_cell':shape.intersects(box(-192,-192,192,192)),
            'policy':'unsupported-road-closure-v1'}


def supported_network(osm,xy,terrain,water):
    from surface_network import compile_network,UnsupportedLayout,road_width
    from bridge_sources import is_bridge,DRIVE
    working=copy.deepcopy(osm);closed=[];branched=False
    # Only known source/layout limitations are recoverable here. Bugs, missing
    # terrain, corrupt data and independent validation failures still propagate.
    limits=('Bridge approach needs one unambiguous road','Insufficient unbranched approach context',
            'Inferred approach would fill mapped water','Overlapping bridge decks are outside',
            'Bridge and lower road share an interior source node')
    while True:
        trial=copy.deepcopy(terrain)
        try:
            network=compile_network(working,xy,trial,water,allow_closures=True,branched=branched)
            terrain.clear();terrain.update(trial)
            closed.extend(o for o in network['report']['omitted']if o.get('closure'))
            return network,closed
        except ValueError as error:
            if not isinstance(error,UnsupportedLayout)and not str(error).startswith(limits):raise
            if not branched and str(error).startswith(limits[:2]) and trial['source']['status']=='available':
                # Let the shared-node grade solver try the branching layout.
                # A failed solve still closes the affected component below.
                branched=True
                continue
            special=[e for e in working['elements']if e.get('type')=='way'and e.get('tags',{}).get('highway')in DRIVE
                     and(is_bridge(e['tags'])or str(e['tags'].get('layer','0'))not in ('','0'))]
            if not special:raise
            shapes={e['id']:LineString([xy((p['lon'],p['lat']))for p in e['geometry']])for e in special}
            targets={int(s)for s in re.findall(r'(?:bridge-|osm-)(\d+)',str(error))}&shapes.keys()
            if not targets:targets=set(shapes) # No reliable attribution: close all unresolved structures explicitly.
            ribbons={e['id']:shapes[e['id']].buffer(road_width(e['tags'])/2+1) for e in special}
            changed=True
            while changed:
                changed=False
                for e in special:
                    if e['id']in targets:continue
                    if any(set(map(str,e.get('nodes',[])))&set(map(str,other.get('nodes',[])))or ribbons[e['id']].intersects(ribbons[other['id']])for other in special if other['id']in targets):
                        targets.add(e['id']);changed=True
            group=[e for e in special if e['id']in targets]
            for e in group:
                closed.append(record('osm:'+str(e['id']),str(error),[shapes[e['id']]],road_width(e['tags']),e))
            # Approaches consumed by a failed design must also remain closed.
            nodes={str(n)for e in group for n in e.get('nodes',[])}
            influence=unary_union([shapes[e['id']]for e in group]).buffer(300)
            for e in working['elements']:
                if e.get('type')!='way'or e.get('tags',{}).get('highway')not in DRIVE or e['id']in targets:continue
                if not(nodes&set(map(str,e.get('nodes',[])))):continue
                line=LineString([xy((p['lon'],p['lat']))for p in e['geometry']]).intersection(influence)
                lines=[line]if line.geom_type=='LineString'else [p for p in getattr(line,'geoms',[])if p.geom_type=='LineString']
                if lines:closed.append(record('approach:'+str(e['id']),str(error),lines,road_width(e['tags']),e))
            working['elements']=[e for e in working['elements']if not(e.get('type')=='way'and e['id']in targets)]


def attach(scene,closures):
    from surface_network import export
    from surface_mesh import source_shape
    combined={}
    for closure in closures:
        if closure['id']not in combined:combined[closure['id']]=closure
        else:
            old=combined[closure['id']]
            old['parts']=export(source_shape(old['parts']).union(source_shape(closure['parts'])))
            if closure['reason']not in old['reason']:old['reason']+='; '+closure['reason']
    closures=list(combined.values());scene['road_closures']=closures
    if not closures:return
    blocked=source_shape([p for c in closures for p in c['parts']])
    for key in ('roads','reserved_lanes','mobility_paint','parking_paint'):
        if key in scene:scene[key]=export(source_shape(scene[key]).difference(blocked))
    for key in ('surfaces','road_paint','mobility_surfaces','parking_surfaces'):
        for name,parts in scene.get(key,{}).items():scene[key][name]=export(source_shape(parts).difference(blocked))
    from local_clip import LocalClip
    clip=LocalClip(blocked)
    for surface in scene['surface_network']['surfaces']:
        surface['parts']=export(clip.difference(source_shape(surface['parts'])))
    scene.pop('spawn',None)
    scene['notes'].append('Red hatched roads are closed because generation lacks supported geometry; closure extents are conservative inference, not mapped physical barriers.')


def validate_closures(scene):
    from surface_mesh import source_shape
    closed=scene.get('road_closures',[])
    for closure in closed:
        if not closure.get('reason')or not closure.get('source')or not closure.get('closed_all_levels'):
            raise ValueError('Closure lacks source, reason or blocking policy')
        shape=source_shape(closure['parts'])
        if not shape.is_valid:raise ValueError('Invalid closure polygon')
    blocked=source_shape([p for c in closed for p in c['parts']])
    if source_shape(scene['roads']).intersection(blocked).area>1e-7:raise ValueError('Closed road remains drivable')
    for surface in scene['surface_network']['surfaces']:
        if source_shape(surface['parts']).intersection(blocked).area>1e-7:raise ValueError('Closed supporting surface remains drivable')
    for car in scene.get('parked_cars',[]):
        if source_shape(car['parts']).intersects(blocked):raise ValueError('Parked car inside closure')
    return {'status':'passed','closures':len(closed)}
