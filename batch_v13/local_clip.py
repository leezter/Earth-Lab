"""Index disjoint polygons once when clipping many independent small features."""
from shapely import STRtree, get_parts, union_all


class LocalClip:
    def __init__(self,region):
        self.parts=get_parts(region)
        self.index=STRtree(self.parts)

    def difference(self,geometry):
        matches=self.index.query(geometry,predicate='intersects')
        if not len(matches):return geometry
        if len(matches)==1:return geometry.difference(self.parts[matches[0]])
        return geometry.difference(union_all(self.parts[sorted(matches)]))
