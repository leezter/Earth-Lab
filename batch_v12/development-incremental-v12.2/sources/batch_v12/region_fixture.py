"""Authored four-cell loop and crossing fixtures; never a mapped-place claim."""
from shapely.geometry import LineString,box
from shapely.ops import unary_union
from fixtures import scene as old_fixture
from surface_network import compile_network,export,validate
from terrain_sources import flat
from terrain import finalize
from bridge_geometry import obstacles


def scene(name,descriptor,origin):
    data=old_fixture('flat');s=data['scene'];ox,oy=descriptor['x']*384,descriptor['y']*384
    t=flat();t['source'].update(status='available',provider='authored incremental fixture',absolute_reference_m=0)
    elements=[]
    for i,y in enumerate([-96,96]):
        if abs(y-oy)>612:continue
        inside=[(p,f'n{j}{i}')for j,p in enumerate([-96-ox,96-ox])if -612<p<612]
        points=[(-612,y-oy)]+[(p,y-oy)for p,n in inside]+[(612,y-oy)]
        nodes=[f'w{i}']+[n for p,n in inside]+[f'e{i}']
        elements.append({'type':'way','id':100+i,'nodes':nodes,'geometry':[{'lon':x,'lat':y}for x,y in points],
                         'tags':{'highway':'residential','width':'14','surface':'asphalt','name':'Synthetic east-west road'}})
    for i,x in enumerate([-96,96]):
        if abs(x-ox)>612:continue
        inside=[(p,f'n{i}{j}')for j,p in enumerate([-96-oy,96-oy])if -612<p<612]
        points=[(x-ox,-612)]+[(x-ox,p)for p,n in inside]+[(x-ox,612)]
        nodes=[f'n{i}']+[n for p,n in inside]+[f's{i}']
        elements.append({'type':'way','id':200+i,'nodes':nodes,'geometry':[{'lon':x,'lat':y}for x,y in points],
                         'tags':{'highway':'residential','width':'14','surface':'asphalt','name':'Synthetic north-south road'}})
    if name=='bridge':
        return bridge_scene(descriptor,origin)
    osm={'elements':elements};network=compile_network(osm,lambda p:p,t);finalize(t,network);obstacles(network,t)
    roads=unary_union([LineString(r['points']).buffer(r['width']/2,cap_style=2)for r in network['surfaces']])
    s.update(origin=origin,world_cell=descriptor,terrain=t,surface_network=network,bridge_report=network['report'],
             bridge_checks=validate(network,t),roads=export(roads),surfaces={'asphalt':export(roads)},
             landcover={'grass':export(box(-252,-252,252,252).difference(roads))},
             spawn={'x':max(-180,min(180,-96-ox)),'y':max(-180,min(180,-96-oy))},
             notes=['Authored four-cell fixture, not a real location.'])
    data['pavement_inputs']={'osm':osm,'survey':[]};return data


def bridge_scene(descriptor,origin):
    data=old_fixture('overpass');s=data['scene'];s.update(origin=origin,world_cell=descriptor)
    return data
