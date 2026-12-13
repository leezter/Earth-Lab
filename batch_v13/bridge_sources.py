"""Bridge evidence and conservative matching to copied baseline centrelines."""
from shapely.geometry import LineString,box
from shapely.ops import unary_union
from shapely import STRtree
from layout import MESH_HALF

DRIVE = {'motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link',
         'tertiary','tertiary_link','residential','living_street','unclassified','service'}


def is_bridge(tags):
    return tags.get('bridge') not in {None,'','no','false','0'}


def unsupported(tags):
    if tags.get('tunnel')=='building_passage':
        return 'Building passage omitted; ground building collision remains'
    if tags.get('tunnel') not in {None,'','no','false','0'}:
        return 'Tunnel driving is not supported'
    if tags.get('bridge') in {'movable','temporary','low_water_crossing'} or tags.get('bridge:movable') not in {None,'','no'}:
        return 'Movable/temporary/low-water bridges are not supported'
    if tags.get('access') in {'no','private'} or tags.get('motor_vehicle')=='no':
        return 'Restricted motor access'
    return None


def strip_elevated(raw,osm,xy,allow_closures=False,inverse=None):
    """Clip aligned elevated ribbons, never a crossing lower road at the same XY."""
    elevated=[]
    for e in osm.get('elements',[]):
        t=e.get('tags',{})
        if e.get('type')!='way' or not t.get('highway'):
            continue
        if not (is_bridge(t) or t.get('tunnel') not in {None,'','no'} or str(t.get('layer','0')) not in {'','0'}):
            continue
        pts=[xy((p['lon'],p['lat'])) for p in e.get('geometry',[])]
        if len(pts)>1:
            elevated.append((e,LineString(pts)))
    corridors=[g.buffer(2.5,cap_style=2)for _,g in elevated]
    index=STRtree(corridors);extent=box(-612,-612,612,612)
    roads=[]; matches=[]
    for road in raw['roads']:
        pieces=[]; matched=[];in_context=False;needed=False
        for part in road['parts']:
            for ring in part:
                if len(ring)<2:continue
                line=LineString([xy(p)for p in ring]);cuts=[]
                if not line.intersects(extent):
                    continue
                in_context=True
                needed=needed or line.buffer(float(road.get('width',40))/2).intersects(box(-MESH_HALF-10,-MESH_HALF-10,MESH_HALF+10,MESH_HALF+10))
                # Compare individual baseline segments, so curves are supported.
                for a,b in zip(line.coords,list(line.coords)[1:]):
                    segment=LineString([a,b]);dx,dy=b[0]-a[0],b[1]-a[1]
                    for i in sorted(map(int,index.query(segment))):
                        e,g=elevated[i];corridor=corridors[i]
                        near=segment.intersection(corridor)
                        if near.length<min(2,segment.length*.6):continue
                        mid=segment.interpolate(.5,normalized=True);s=g.project(mid)
                        p,q=g.interpolate(max(0,s-1)),g.interpolate(min(g.length,s+1))
                        dot=abs(dx*(q.x-p.x)+dy*(q.y-p.y))/max(1e-9,segment.length*p.distance(q))
                        if dot>.85:
                            cuts.append(corridor);matched.append(str(e['id']))
                clipped=line.difference(unary_union(cuts)) if cuts else line
                for piece in ([clipped] if clipped.geom_type=='LineString' else getattr(clipped,'geoms',[])):
                    if piece.geom_type=='LineString' and piece.length>.2:
                        if inverse:
                            coords=[list(inverse(x,y)[::-1]) for x,y in piece.coords]
                        else:
                            # Legacy affine fixtures have no geographic projection.
                            o=xy((0,0));ex=xy((1,0));ey=xy((0,1))
                            coords=[[(x-o[0])/(ex[0]-o[0]),(y-o[1])/(ey[1]-o[1])]for x,y in piece.coords]
                        pieces.append([coords])
        if in_context and str(road.get('level',0)) not in {'','0','0.0','None'} and not matched:
            if road.get('class') in DRIVE:
                if needed and allow_closures:
                    from road_closures import record
                    matches.append(record('baseline:'+road['id'],'Non-ground baseline road lacks matched OSM evidence',
                        [LineString([xy(p)for p in ring])for part in road['parts']for ring in part if len(ring)>1],float(road.get('width',40)),road))
                    continue
                if needed:raise ValueError('Non-ground baseline road lacks matched OSM evidence: '+road['id'])
                matches.append({'baseline_id':road['id'],'reason':'Unmatched non-ground road outside mesh and vegetation domain omitted'})
                continue
            matches.append({'baseline_id':road['id'],'reason':'Unsupported non-ground pedestrian/cycle geometry omitted'})
            continue
        if pieces:roads.append({**road,'parts':pieces})
        if matched:matches.append({'baseline_id':road['id'],'osm_ids':sorted(set(matched)),'policy':'aligned portions removed from ground'})
    return {**raw,'roads':roads},matches
