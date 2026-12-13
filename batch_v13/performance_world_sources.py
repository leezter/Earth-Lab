"""Read every immutable adapter cell intersecting a world scene's context.

The installed adapter is read-only. Features crossing source-cell boundaries
are merged by ID, including split land-use polygons, before local compilation.
"""
import hashlib,json,math
from types import SimpleNamespace
import numpy as np
import mapdata,mapcells
import earth_backend as backend
from shapely.geometry import Polygon,LineString
from shapely.ops import unary_union,linemerge

CACHE={}


def native(value):
    return value.item()if hasattr(value,'item')else value


def polygon_parts(geometry):
    if geometry.is_empty:return []
    if geometry.geom_type=='Polygon':
        return [[[list(p)for p in ring.coords]for ring in [geometry.exterior,*geometry.interiors]]]
    return [part for child in getattr(geometry,'geoms',[])for part in polygon_parts(child)]


def merge_parts(first,second,kind):
    if first==second:return first
    if kind==3:
        return polygon_parts(unary_union([Polygon(p[0],p[1:]).buffer(0)for p in first+second]))
    if kind==2:
        geometry=unary_union([LineString(line)for part in first+second for line in part if len(line)>1])
        if geometry.geom_type=='MultiLineString':geometry=linemerge(geometry)
        lines=[geometry]if geometry.geom_type=='LineString'else list(geometry.geoms)
        return [[[list(p)for p in line.coords]]for line in lines if line.geom_type=='LineString']
    return first


class Features:
    def __init__(self,items):
        self.rows=[items[key]for key in sorted(items)]
        self.ids=[row['id']for row in self.rows]
        self.kind=[row['kind']for row in self.rows]
        keys={key for row in self.rows for key in row['attrs']}
        self.attrs={key:[row['attrs'].get(key)for row in self.rows]for key in keys}

    def parts(self,index):return self.rows[index]['parts']


class Reader:
    def __init__(self,*args):self.md=None

    def cell_at(self,lat,lon,layers=()):
        key=round(lat,9),round(lon,9)
        if key in CACHE:return CACHE[key]
        import os
        scale=111319.490793*math.cos(math.radians(float(os.environ.get('EARTH_WORLD_LAT',lat))))
        bounds=(lat-612/111319.490793,lon-612/scale,lat+612/111319.490793,lon+612/scale)
        from projection import active
        if active():bounds=active().bounds(612)
        from world_grid import longitude_ranges
        ranges=longitude_ranges(bounds[1],bounds[3])
        keys=sorted({key for west,east in ranges for key in mapcells.cells_for_bbox(bounds[0],west,bounds[2],east)})
        from map_release import acquire
        merged={name:{}for name in ('roads','buildings','land_use','water')}
        credits=[];provenance=[];duplicates={name:0 for name in merged}
        cells,release=acquire(backend.CACHE,backend.FETCH,keys,tuple(merged))
        for cell in cells:
            credits.append(cell.credit_line());provenance.extend(cell.provenance)
            for name,items in merged.items():
                features=cell.layers.get(name)
                if features is None:continue
                for index,fid in enumerate(features.ids):
                    parts=[[ring.round(8).tolist()for ring in part]for part in features.parts(index)]
                    if len(ranges)>1:
                        for part in parts:
                            for ring in part:
                                for point in ring:point[0]+=round((lon-point[0])/360)*360
                    points=[point for part in parts for ring in part for point in ring]
                    if not points:continue
                    xs,ys=zip(*points)
                    if max(xs)<bounds[1]or min(xs)>bounds[3]or max(ys)<bounds[0]or min(ys)>bounds[2]:continue
                    fid=str(fid);kind=int(features.kind[index])
                    attrs={key:native(values[index])for key,values in features.attrs.items()}
                    if fid in items:
                        duplicates[name]+=1
                        items[fid]['parts']=merge_parts(items[fid]['parts'],parts,kind)
                    else:
                        items[fid]={'id':fid,'kind':kind,'attrs':attrs,'parts':parts,
                                    'feature':features,'index':index}
        layers={name:Features(items)for name,items in merged.items()}
        hashes={name:hashlib.sha256(json.dumps([
            {key:row[key]for key in ('id','kind','attrs','parts')}for row in feature.rows
        ],sort_keys=True,default=str,separators=(',',':')).encode()).hexdigest()for name,feature in layers.items()}
        sources={'release':release,'policy':'covering-source-cells-v1','cells':list(map(str,keys)),
                 'layer_sha256':hashes,'merged_duplicate_features':duplicates,'provenance':provenance}
        result=SimpleNamespace(layers=layers,key=','.join(map(str,keys)),
                               credit_line=lambda:'; '.join(sorted(set(credits))),world_sources=sources)
        CACHE.clear();CACHE[key]=result
        return result

    def close(self):
        if self.md is not None:self.md.close()


def features(lat,lon):
    reader=Reader()
    try:cell=reader.cell_at(lat,lon)
    finally:reader.close()
    result={'roads':[],'buildings':[],'credits':cell.credit_line(),'cell':cell.key,'world_sources':cell.world_sources}
    def attr(row,key,default=''):
        value=row['attrs'].get(key)
        return default if value is None or(isinstance(value,float)and not math.isfinite(value))else value
    for row in cell.layers['buildings'].rows:
        if not attr(row,'is_underground',False):result['buildings'].append({'id':row['id'],'parts':row['parts'],'name':attr(row,'name')})
    for row in cell.layers['roads'].rows:
        source,index=row['feature'],row['index'];cls=attr(row,'class');osm=attr(row,'osm_surface')
        def major(name,default=None):
            rules=source.rules.get(name)
            if rules is None:return default
            i=rules.major(index)
            return native(rules.value[i])if i>=0 else default
        spans=source.rules.get('surface');spans=spans.for_feature(index)if spans is not None else[]
        width=attr(row,'osm_width',0)or major('width',0)
        try:width=float(width or 0)
        except(TypeError,ValueError):width=0
        if not math.isfinite(width)or width<=0:width={'motorway':12,'primary':10,'secondary':9,'tertiary':8,'residential':7,'service':4,'footway':2,'path':2,'cycleway':2,'steps':2}.get(cls,6)
        surface=str(osm or major('surface','unknown'))
        if not osm and not spans:surface='unknown'
        result['roads'].append({'id':row['id'],'parts':row['parts'],'width':min(40,max(1,width)),
            'class':cls,'surface':surface,'name':attr(row,'name'),'sidewalk':attr(row,'osm_sidewalk'),
            'level':attr(row,'osm_layer',0),'lanes':attr(row,'osm_lanes',None),'smoothness':attr(row,'osm_smoothness',None),
            'surface_source':'OpenStreetMap'if osm else'Overture'if spans else'inferred',
            'surface_rules':[]if osm else spans,'appearance_inferred':surface in ['unknown','paved','unpaved','']})
    return result
