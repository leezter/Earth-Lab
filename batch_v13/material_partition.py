"""Assign material ownership on the same grid as exported scene boundaries."""
from shapely import set_precision,union_all
from shapely.ops import unary_union,polygonize
from shapely.prepared import prep


def export_owners(domain, owners, encode):
    """Apply the scene's area cutoff to entire footprints, never individual finishes."""
    from shapely import get_parts
    kept = prep(union_all([p for p in get_parts(domain)
                           if p.area > .03 or domain.geom_type == 'Polygon']))
    return {key: [encode(p) for p in get_parts(geometry)
                  if p.geom_type == 'Polygon' and not p.is_empty and
                  (p.area > .03 or kept.covers(p.representative_point()))]
            for key, geometry in owners.items()}


def partition(domain,groups):
    domain=set_precision(domain.buffer(0),.001)
    shapes={name:set_precision(unary_union(parts).buffer(0),.001)for name,parts in groups.items()}
    # Node every boundary together: sequential snapped differences can bend
    # one owner's boundary without inserting the same vertex in its neighbour.
    lines=union_all([domain.boundary,*[g.boundary for g in shapes.values()]],grid_size=.001)
    owners={name:[]for name in shapes};inside=prep(domain)
    prepared={name:prep(shape)for name,shape in shapes.items()}
    accepted=[]
    for face in polygonize(lines):
        point=face.representative_point()
        if not inside.covers(point):continue
        accepted.append(face)
        for name,shape in prepared.items():
            if shape.covers(point):owners[name].append(face);break
    return union_all(accepted,grid_size=.001),{name:union_all(faces,grid_size=.001)for name,faces in owners.items()}
