"""Create explicit new cache records after a strictly viewer-only freeze change."""
from pathlib import Path
import argparse,hashlib,json,shutil,time
import custom_places as jobs
from validation import outputs
from performance import policy


def upgrade(previous):
    root=jobs.ROOT;current=jobs.read(root/'freeze.json')
    old=jobs.read(root/('development-'+previous)/'source-manifest.json')
    if set(old['source_hashes'])!=set(current['source_hashes']):raise ValueError('Frozen input set changed; full generation required')
    changed=[p for p,h in current['source_hashes'].items()if old['source_hashes'][p]!=h]
    if not changed or any(not p.startswith('batch_v11/web/')for p in changed):raise ValueError('Only viewer changes permit image reuse')
    for name,digest in current['source_hashes'].items():
        if hashlib.sha256((root.parent/name).read_bytes()).hexdigest()!=digest:raise ValueError('Current frozen input changed: '+name)
    report={'from':previous,'to':current['id'],'changed_viewer_files':changed,'images_rerendered':False,'builds':[]}
    for job in jobs.entries():
        if job.get('renderer_freeze')!=previous or job['status']!='built':continue
        start=time.monotonic();source=jobs.directory(job['id'])
        if job.get('world_cell'):
            options=dict(lat=float(job['lat']),lon=float(job['lon']),profile=job.get('performance_profile','fast'),
                         fixture=job.get('fixture'),replay=None,run=None,world_cell=job['world_cell'])
            key=json.dumps([options,current['source_hashes']],sort_keys=True)
            sid=('fixture-'if job.get('fixture')else'place-')+hashlib.sha256(key.encode()).hexdigest()[:16]
        else:sid=jobs.fixture_identifier(job['fixture'])if job.get('fixture')else jobs.identifier(job['lat'],job['lon'])
        target=jobs.directory(sid)
        if target.exists():
            if jobs.read(target/'job.json')['status']=='built':continue
            raise ValueError('Refusing to overwrite retained attempt: '+sid)
        shutil.copytree(source,target,ignore=shutil.ignore_patterns('*.log','*.png','job.json','acceptance.json','*timings.json'))
        data=jobs.read(target/'district-data.json');s=data['scene'];inputs=jobs.read(target/'pavement-inputs.json')
        content={'freeze':current['id'],'sources':inputs,'terrain':s['terrain'],'network':s['surface_network'],
                 'parked_cars':s['parked_cars'],'performance':policy(job.get('performance_profile','fast')),'world_cell':job.get('world_cell')}
        identity=hashlib.sha256(json.dumps(content,sort_keys=True,separators=(',',':')).encode()).hexdigest()
        data['renderer_freeze']=s['renderer_freeze']=current['id'];data['content_identity']=identity
        s['bake'].update(tile_url='/baked/'+sid+'/',content_identity=identity);jobs.save(target/'district-data.json',data)
        geometry=jobs.read(target/'geometry.json');geometry.update(renderer_freeze=current['id'],bake=s['bake']);jobs.save(target/'geometry.json',geometry)
        manifest=jobs.read(target/'baked/manifest.json');manifest['content_identity']=identity;jobs.save(target/'baked/manifest.json',manifest)
        reuse={'type':'viewer-only upgrade','original_job':job['id'],'original_freeze':previous,'current_freeze':current['id'],
               'renderer_inputs_unchanged':True,'changed_viewer_files':changed,'images_rerendered':False,
               'original_generation_seconds':job.get('render_cache_reuse',{}).get('original_generation_seconds',job['total_seconds'])}
        d={**job,'id':sid,'renderer_freeze':current['id'],'status':'validating cached outputs',
           'content_identity':identity,'render_cache_reuse':reuse,'timing_report':None}
        jobs.save(target/'cache-reuse.json',reuse);jobs.save(target/'job.json',d)
        try:
            audit=outputs(target);jobs.save(target/'acceptance.json',audit)
            d.update(status='built',acceptance=audit,total_seconds=time.monotonic()-start)
        except Exception as error:
            d.update(status='failed',error=str(error));jobs.save(target/'job.json',d);raise
        jobs.save(target/'job.json',d);report['builds'].append({'id':sid,'original_job':job['id'],'acceptance':audit})
        print(sid,'revalidated cached images',flush=True)
    jobs.save(root/'viewer-upgrade-report.json',report);return report


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--from-freeze',required=True)
    upgrade(parser.parse_args().from_freeze)
