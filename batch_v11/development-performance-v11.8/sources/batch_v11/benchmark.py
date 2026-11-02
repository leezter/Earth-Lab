"""Serial A/B builds from identical retained inputs, without overwriting evidence."""
from pathlib import Path
from datetime import datetime,timezone
import argparse,hashlib,json,time,uuid
import custom_places as jobs


def wait(job):
    previous=None
    while True:
        job=jobs.read(jobs.directory(job['id'])/'job.json')
        if job['status']!=previous:
            print(job['id'],job['status'],job.get('error',''),flush=True)
            previous=job['status']
        if job['status']in {'built','failed'}:return job
        time.sleep(1)


def compare(first,second):
    from PIL import Image,ImageChops,ImageStat
    a=jobs.directory(first['id']);b=jobs.directory(second['id'])
    result=[]
    ma=jobs.read(a/'baked/manifest.json');mb=jobs.read(b/'baked/manifest.json')
    for left,right in zip(ma['files']+ma['patches'],mb['files']+mb['patches']):
        if left['name']!=right['name']:raise ValueError('A/B manifests have different images')
        with Image.open(a/'baked/tiles'/left['name'])as x,Image.open(b/'baked/tiles'/right['name'])as y:
            # Transparent RGB is undefined and must not affect visual acceptance.
            alpha_error=None
            if 'A'in x.getbands():
                alpha_error=ImageStat.Stat(ImageChops.difference(x.getchannel('A'),y.getchannel('A'))).mean[0]
                background=Image.new('RGBA',x.size,(128,128,128,255))
                x=Image.alpha_composite(background,x.convert('RGBA'))
                y=Image.alpha_composite(background,y.convert('RGBA'))
            difference=ImageChops.difference(x.convert('RGB'),y.convert('RGB'))
            stat=ImageStat.Stat(difference)
            result.append({'image':left['name'],'mean_absolute_error_8bit':sum(stat.mean)/3,
                           'rms_error_8bit':sum(stat.rms)/3,'alpha_mean_absolute_error_8bit':alpha_error,
                           'byte_identical':left['sha256']==right['sha256']})
    return result


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--replay',type=Path,action='append',default=[])
    parser.add_argument('--fixture',choices=['flat','hills','overpass','junctions'],action='append',default=[])
    parser.add_argument('--repeat',type=int,default=1)
    args=parser.parse_args()
    if not args.replay and not args.fixture:parser.error('Choose retained inputs or a synthetic fixture')
    if not 1<=args.repeat<=10:parser.error('Repeat must be between 1 and 10')
    run=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:6]
    report={'schema':1,'run':run,'renderer':jobs.read(jobs.ROOT/'freeze.json')['id'],
        'scope':'Fresh serial Blender A/B builds; identical retained source inputs or authored fixtures. No cold-network timing claim.',
        'resolution':{'tiles':9,'tile_pixels':2048,'metres':192,'samples':48},'cases':[]}
    destination=jobs.ROOT/'custom'/('benchmark-'+run+'.json')
    for case in args.replay+args.fixture:
        replay=case.resolve()if isinstance(case,Path)else None
        fixture=None if replay else case
        source_hashes={name:hashlib.sha256((replay/name).read_bytes()).hexdigest()for name in ('district-data.json','pavement-inputs.json')}if replay else{}
        for repetition in range(args.repeat):
            entry={'source':str(case),'repetition':repetition,'input_sha256':source_hashes,'builds':[]}
            report['cases'].append(entry)
            # Alternate order on repeated runs to expose warm-up/order effects.
            for profile in (['baseline','fast']if repetition%2==0 else['fast','baseline']):
                job=wait(jobs.submit_measured(0,0,'Benchmark '+str(case),profile,fixture,replay,run+'-'+str(repetition)))
                folder=jobs.directory(job['id'])
                entry['builds'].append({'job':job,'timings':jobs.read(folder/'timings.json'),
                    'blender':jobs.read(folder/'blender-timings.json')if(folder/'blender-timings.json').exists()else None,
                    'encoding':jobs.read(folder/'encoding-timings.json')if(folder/'encoding-timings.json').exists()else None})
                jobs.save(destination,report)
                if job['status']!='built':raise RuntimeError('Benchmark build failed: '+job['id'])
            by_profile={b['job']['performance_profile']:b['job']for b in entry['builds']}
            entry['speedup']=by_profile['baseline']['total_seconds']/by_profile['fast']['total_seconds']
            entry['image_comparison']=compare(by_profile['baseline'],by_profile['fast'])
            jobs.save(destination,report)
            print('RESULT',str(case),'speedup',round(entry['speedup'],3),flush=True)
    print('REPORT',destination,flush=True)


if __name__=='__main__':main()
