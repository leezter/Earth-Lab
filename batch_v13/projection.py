"""One continuous rotated spherical Mercator frame, in metres at the trip origin.

Rotate the origin onto the equator. X wraps by a circumference, Y grows
toward the two rotated poles. Never change basis at a region boundary.
"""
import json, math, os
from functools import lru_cache

R=6378137.
MODEL='oblique-mercator-sphere-v1'
LIMIT=85.04  # Leave room for the source and elevation context.


class Projection:
    def __init__(self,cell):
        lat,self.lon=cell['frame']['origin']
        self.c=math.cos(math.radians(lat))
        self.s=math.sin(math.radians(lat))
        self.x=math.remainder(cell['x']*384,math.tau*R)
        self.y=cell['y']*384

    def point(self,p):
        lon,lat=p
        d=math.radians(lon-self.lon)
        a=math.radians(lat)
        h=math.cos(a)
        u,v,w=h*math.cos(d),h*math.sin(d),math.sin(a)
        x=R*math.atan2(v,self.c*u+self.s*w)
        y=-R*math.atanh(max(-1+1e-15,min(1-1e-15,self.c*w-self.s*u)))
        return [math.remainder(x-self.x,math.tau*R),y-self.y]

    def project(self,lons,lats):
        import numpy as np
        d=np.radians(lons-self.lon)
        a=np.radians(lats)
        u,v,w=np.cos(a)*np.cos(d),np.cos(a)*np.sin(d),np.sin(a)
        x=R*np.arctan2(v,self.c*u+self.s*w)
        return x-self.x-np.rint((x-self.x)/(math.tau*R))*(math.tau*R),-R*np.arctanh(self.c*w-self.s*u)-self.y

    def geo(self,x=0,y=0,lib=math):
        a,b=(self.x+x)/R,-(self.y+y)/R
        h=1/lib.cosh(b)
        u,v,w=h*lib.cos(a),h*lib.sin(a),lib.tanh(b)
        if lib is math:
            return (math.degrees(math.asin(max(-1,min(1,self.s*u+self.c*w)))),
                    (self.lon+math.degrees(math.atan2(v,self.c*u-self.s*w))+180)%360-180)
        return lib.degrees(lib.arcsin(self.s*u+self.c*w)),self.lon+lib.degrees(lib.arctan2(v,self.c*u-self.s*w))

    def samples(self,x,y):
        import numpy as np
        lat,lon=self.geo(x,y,np)
        centre=self.geo()[1]
        return lat,lon-360*np.rint((lon-centre)/360)

    def bounds(self,half):
        # Extremes on the boundary. Sample edge curvature as well as corners.
        lon=self.geo()[1]
        samples=[self.geo(*p) for i in range(-4,5) for side in (-half,half)
                 for p in ((side,half*i/4),(half*i/4,side))]
        ys,xs=zip(*samples)
        xs=[lon+math.remainder(x-lon,360) for x in xs]
        return min(ys)-1e-6,min(xs)-1e-5,max(ys)+1e-6,max(xs)+1e-5


@lru_cache(maxsize=8)
def _active(text):
    cell=json.loads(text) if text else None
    if cell and cell['frame'].get('projection')==MODEL:return Projection(cell)


def active():
    return _active(os.getenv('EARTH_WORLD_CELL'))
