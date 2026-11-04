from pathlib import Path
import sys,os,json,cProfile,pstats,time
ROOT=Path(__file__).resolve().parent;sys.path.insert(0,str(ROOT));sys.path.insert(1,str(ROOT.parent))
frame={'id':'stream-profile-sf','origin':[37.787872,-122.406767],'fixture':None,'projection':'fixed-local-tangent-v1'}
os.environ['EARTH_WORLD_CELL']=json.dumps({'x':0,'y':0,'frame':frame,'metres':384})
os.environ['EARTH_WORLD_LAT']=str(frame['origin'][0])
import scene_builder
stem=os.environ.get('EARTH_PROFILE_RUN','optimized');profiler=cProfile.Profile();started=time.monotonic();profiler.enable()
try:
 data=scene_builder.scene(*frame['origin']);(ROOT/'custom/profile-scene.json').write_text(json.dumps(data));print('Scene ready',time.monotonic()-started,flush=True)
finally:
 profiler.disable();profiler.dump_stats(str(ROOT/('custom/'+stem+'-scene-profile.pstats')))
 with(ROOT/('custom/'+stem+'-scene-profile.txt')).open('w')as stream:pstats.Stats(profiler,stream=stream).sort_stats('cumtime').print_stats(45)
