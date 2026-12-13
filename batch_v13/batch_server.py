"""Local incremental-region API. Ready geometry and detailed tiles are separate."""
from pathlib import Path
import sys,json,time,webbrowser
from urllib.parse import urlparse,parse_qs
from http.server import SimpleHTTPRequestHandler
ROOT=Path(__file__).resolve().parent;REPO=ROOT.parent;sys.path.insert(0,str(REPO))
from network_runtime import configure,SourceUnavailable
configure()
import earth_backend as baseline
import region_jobs as jobs
import journey_storage
from region_integrity import playable
from functools import lru_cache
import place_search

@lru_cache(maxsize=4)
def data(identifier,stamp):
 folder=jobs.folder(identifier);playable(folder)
 source=jobs.read(folder/'district-data.json')
 from viewer_payload import compact
 result=compact(source);result['scene']['bridge_overheads']=source['scene'].get('bridge_overheads',[])
 result['scene']['pavements']=source['scene'].get('pavements',[])
 result['scene']['surfaces']=source['scene'].get('surfaces',{})
 result['scene']['landcover']=source['scene'].get('landcover',{})
 result['scene']['green']=source['scene'].get('green',[]);result['scene']['water']=source['scene'].get('water',[])
 result['scene']['bake']['region_id']=identifier
 return result

@lru_cache(maxsize=256)
def validated_edge(left,right,left_digest,right_digest,version):
    from world_grid import seam
    # Called only after both certificates and their referenced files have been verified.
    return seam(jobs.read(left/'district-data.json'),jobs.read(right/'district-data.json'))

class Handler(baseline.Handler):
 def __init__(self,*args,**kwargs):SimpleHTTPRequestHandler.__init__(self,*args,directory=str(ROOT/'web'),**kwargs)
 def translate_path(self,path):
  uri=urlparse(path)
  if uri.path.startswith('/rv/'):
   name=uri.path[4:];local=(ROOT/'runtime'/name).resolve();shared=(REPO/'web/rv'/name).resolve()
   if not local.is_relative_to(ROOT/'runtime')or not shared.is_relative_to(REPO/'web/rv'):return str(ROOT/'missing')
   return str(local if local.is_file()else shared)
  if uri.path.startswith('/baked/'):
   parts=uri.path.split('/')
   try:
    folder=jobs.folder(parts[2]);manifest=jobs.read(folder/'tile-manifest.json');names={i['name']for tile in manifest['tiles'].values()for i in [tile['ground']]+tile.get('patches',[])}
    if len(parts)==4 and parts[3]in names:return str(folder/'baked/tiles'/parts[3])
   except(ValueError,FileNotFoundError,KeyError):pass
   return str(ROOT/'missing')
  return SimpleHTTPRequestHandler.translate_path(self,path)
 def raw(self,value,mime='text/html; charset=utf-8'):
  payload=value.encode();self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
 def do_POST(self):
  route=urlparse(self.path).path
  if route not in {'/api/world/depart','/api/generate','/api/world/generate','/api/world/interest','/api/tiles/request'}:return super().do_POST()
  try:
   if self.headers.get('Origin')and self.headers['Origin']!='http://'+self.headers.get('Host',''):return self.reply({'error':'Origin mismatch'},403)
   if self.headers.get('Content-Type','').split(';')[0]!='application/json':return self.reply({'error':'JSON required'},415)
   size=int(self.headers.get('Content-Length',0))
   if not 0<size<=8192:raise ValueError('Invalid request size')
   body=json.loads(self.rfile.read(size))
   if route=='/api/world/depart':
    if self.headers.get('Origin') not in ('http://127.0.0.1:47855','http://localhost:47855'):
     return self.reply({'error':'Local game required'},403)
    result=journey_storage.switch(body['source'],body['destination'])
    data.cache_clear()
    return self.reply(result)
   if route=='/api/tiles/request':return self.reply(jobs.request_tiles(body['id'],body['tiles'],bool(body.get('retry')),body.get('client'),body.get('rank',0)))
   if route=='/api/world/interest':return self.reply(jobs.interest(body['frame'],body['cells']))
   with jobs.LOCK:
    if body.get('background') and body.get('fromRegion'):
     previous=body['fromRegion']
     if previous in jobs.RETIRING or not (jobs.folder(previous)/'job.json').exists():
      raise ValueError('This journey has ended')
    result=jobs.submit(lat=body.get('lat'),lon=body.get('lon'),frame=body.get('frame'),x=body.get('x',0),y=body.get('y',0),fixture=body.get('fixture'),retry=bool(body.get('retry')),all_tiles=bool(body.get('all_tiles',False)),priority=body.get('priority',10 if body.get('background')else 0))
   return self.reply(result)
  except PermissionError:return self.reply({'error':'Region data temporarily busy','retryable':True},503)
  except(ValueError,TypeError,KeyError,FileNotFoundError)as error:
   busy=str(error).startswith('Preparation queue is full')
   return self.reply({'error':str(error),'retryable':busy},503 if busy else 400)
 def do_GET(self):
  uri=urlparse(self.path);query=parse_qs(uri.query);route=uri.path
  try:
   if route=='/api/health':return self.reply({'ok':True,'edition':'streaming-v13','renderer':jobs.read(ROOT/'freeze.json')['id']})
   if route=='/api/sites':return self.reply(jobs.catalog(max(0,int(query.get('offset',['0'])[0])),query.get('places')==['1']))
   if route=='/api/render-queue':return self.reply(jobs.queue_state())
   if route=='/config.js':
    from parked_cars import vehicle_catalog
    fleet=[{k:v[k] for k in ('kind','variant','asset','width','length','height','mass','wheelbase','sprint','top','scale','name') if k in v}for v in vehicle_catalog()]
    return self.raw('window.EARTH_BATCH_SITES='+json.dumps(jobs.catalog(places=True))+';window.EARTH_FLEET='+json.dumps(fleet)+';','application/javascript')
   if route=='/api/job':return self.reply(jobs.snapshot(query.get('id',[''])[0]))
   if route=='/api/data':
    identifier=query.get('id',[''])[0];folder=jobs.folder(identifier)
    if not jobs.snapshot(identifier)['geometry_ready']:return self.reply({'error':'Shared geometry is not ready'},409)
    return self.reply(data(identifier,(folder/'playable-acceptance.json').stat().st_mtime_ns))
   if route=='/api/tiles':
    folder=jobs.folder(query.get('id',[''])[0]);path=folder/'tile-manifest.json'
    manifest=jobs.read(path)if path.exists()else{'tiles':{},'version':0}
    return self.reply({**manifest,'job':jobs.snapshot(folder.name)})
   if route=='/api/world/seam':
    first=jobs.folder(query['a'][0]);second=jobs.folder(query['b'][0])
    left,right=playable(first),playable(second)
    result=validated_edge(first,second,left['files']['district-data.json'],right['files']['district-data.json'],jobs.read(ROOT/'freeze.json')['id'])
    target=ROOT/'custom/seams';target.mkdir(exist_ok=True)
    evidence=target/(first.name+'-'+second.name+'.json')
    if not evidence.exists():jobs.save(evidence,result)
    return self.reply(result)
   if route=='/api/conditions':
    import conditions
    return self.reply(conditions.current(float(query['lat'][0]),float(query['lon'][0])))
   if route=='/api/search':return self.reply(place_search.search(query.get('q',[''])[0]))
   if route=='/api/credits':return self.reply({'map':'Overture and OpenStreetMap contributors, ODbL; see https://www.openstreetmap.org/copyright','conditions':'Current model and time zone from Open-Meteo, https://open-meteo.com/ (CC BY 4.0)','materials':'Poly Haven CC0; source manifest retains authors and licences','terrain':'Mapterhorn / upstream providers and AWS Terrain Tiles; relative local datum','vegetation':'ESA WorldCover / Meta-WRI canopy; positions inferred','preview':'Mapped/inferred geometry preview; not a Cycles render or surveyed visual reconstruction','details':'See batch_v13/README.md and retained source evidence'})
   return SimpleHTTPRequestHandler.do_GET(self)
  except PermissionError:return self.reply({'error':'Region data temporarily busy','retryable':True},503)
  except SourceUnavailable as error:return self.reply({'error':str(error),'retryable':True},503)
  except(FileNotFoundError,KeyError,ValueError)as error:return self.reply({'error':str(error)},400)

if __name__=='__main__':
 jobs.SERVER_ACTIVE=True
 server=baseline.Server(('127.0.0.1',47855),Handler);(ROOT/'server-token.txt').write_text(baseline.STOP_TOKEN)
 journey_storage.start()
 print('Earth Lab incremental regions: http://127.0.0.1:47855',flush=True)
 if '--no-browser'not in sys.argv:webbrowser.open('http://127.0.0.1:47855/')
 try:server.serve_forever()
 finally:server.server_close()
