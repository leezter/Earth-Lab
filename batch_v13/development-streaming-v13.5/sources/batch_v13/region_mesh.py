"""Build and accept detailed meshes independently of playable map preparation."""
from pathlib import Path
import sys,time,subprocess,traceback
ROOT=Path(__file__).resolve().parent;sys.path.insert(0,str(ROOT));sys.path.insert(1,str(ROOT.parent))
import region_jobs as jobs
from region_integrity import playable,geometry,check_freeze
from performance import Timings

folder=jobs.folder(sys.argv[1]);attempt=str(time.time_ns());timings=Timings(folder/('mesh-timings-'+attempt+'.json'))
try:
    playable(folder);freeze=check_freeze(ROOT)
    with timings.stage('shared detailed mesh preparation'):
        with(folder/('geometry-'+attempt+'.log')).open('w')as log:
            result=subprocess.run([sys.executable,str(ROOT/'prepare.py'),str(folder)],cwd=ROOT.parent,
                                  stdout=log,stderr=subprocess.STDOUT,timeout=1200)
        if result.returncode:raise RuntimeError('Detailed mesh preparation failed; see geometry-'+attempt+'.log')
    with timings.stage('independent detailed mesh acceptance'):
        certificate=geometry(folder)
        if check_freeze(ROOT)!=freeze:raise ValueError('Renderer changed during mesh preparation')
        jobs.save(folder/'preparation-acceptance.json',certificate)
except Exception:
    (folder/('mesh-failure-'+attempt+'.txt')).write_text(traceback.format_exc());raise
finally:timings.save()
