"""World-addressed procedural candidates and exact incremental distance queries."""
import hashlib,math
import numpy as np
from functools import lru_cache


def candidates(cell,kind):
    # A global lattice gives each inferred plant one identity in overlapping contexts.
    pitch=6 if kind=='tree'else 6
    ox,oy=cell['x']*384,cell['y']*384
    @lru_cache(maxsize=16384)
    def candidate(ix,iy):
        seed=int(hashlib.sha256(f"{cell['frame']['id']}:{kind}:{ix}:{iy}".encode()).hexdigest()[:12],16)
        rng=np.random.default_rng(seed)
        return round((ix+.15+rng.random()*.7)*pitch,2),round((iy+.15+rng.random()*.7)*pitch,2),seed
    for ix in range(math.floor((ox-252)/pitch)-1,math.ceil((ox+252)/pitch)+1):
        for iy in range(math.floor((oy-252)/pitch)-1,math.ceil((oy+252)/pitch)+1):
            gx,gy,seed=candidate(ix,iy)
            neighbours=[candidate(nx,ny)for nx in range(ix-1,ix+2)for ny in range(iy-1,iy+2)if(nx,ny)!=(ix,iy)]
            if any(s<seed and(gx-x)**2+(gy-y)**2<36 for x,y,s in neighbours):continue
            x,y=gx-ox,gy-oy
            if -252<=x<=252 and -252<=y<=252:yield x,y,seed


def close(plants,x,y,spacing,index):
    count=index.setdefault('count',0)
    for plant in plants[count:]:
        key=math.floor(plant['x']/spacing),math.floor(plant['y']/spacing)
        index.setdefault(key,[]).append(plant)
    index['count']=len(plants)
    gx,gy=math.floor(x/spacing),math.floor(y/spacing)
    return any((x-p['x'])**2+(y-p['y'])**2<spacing**2
        for i in range(gx-1,gx+2)for j in range(gy-1,gy+2)for p in index.get((i,j),[]))
