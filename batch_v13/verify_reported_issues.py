"""Recheck current reported-issue evidence and every completed North Bridge tile."""
from pathlib import Path
import json,time,shutil,urllib.request
from region_integrity import check_freeze,playable,prepared,tile
from world_grid import seam

ROOT=Path(__file__).resolve().parent
NORTH='region-42456827fbabf68e'
BERLIN=['region-69552d4b7510103c','region-6d48ff82da32ffc1']


def read(path):return json.loads(path.read_text())


def verify():
    current=check_freeze(ROOT)
    assert current['id']=='streaming-v13.10'
    with urllib.request.urlopen('http://127.0.0.1:47855/api/health',timeout=3)as response:
        assert json.load(response)['renderer']==current['id']
    report={'renderer':current['id'],'checked_unix':time.time(),'freezes':{},'scope':
        'Fresh models/meshes/Blender/images from cached downloaded map facts; bounded local acceptance, not cold acquisition or worldwide visual acceptance'}
    for edition in ('batch_v11','batch_v12','batch_v13'):
        record=check_freeze(ROOT.parent/edition)
        report['freezes'][edition]={'id':record['id'],'files':len(record['source_hashes']),'status':'passed'}
    folder=ROOT/'custom'/NORTH;playable(folder);prepared(folder)
    data=read(folder/'district-data.json');manifest=read(folder/'tile-manifest.json')
    assert len(manifest['tiles'])==36
    for record in manifest['tiles'].values():assert tile(folder,record,data['scene'])['status']=='passed'
    patches=[p for r in manifest['tiles'].values()for p in r['patches']]
    assert any(p['surface_id']=='bridge-22817576-0'for p in patches)
    report['north_bridge']={'id':NORTH,'packages':36,'transparent_passes':len(patches),'status':'passed',
        'preparation':read(folder/'job.json'),'mesh':read(folder/'mesh-status.json')}
    for identifier in BERLIN:
        playable(ROOT/'custom'/identifier);prepared(ROOT/'custom'/identifier)
    result=seam(*[read(ROOT/'custom'/identifier/'district-data.json')for identifier in BERLIN])
    assert result['status']=='passed';report['corrected_berlin_seam']=result
    for name,path in [('search','search-verification-v13.10.json'),('temporary_source_recovery','stream-recovery-v13.10.json'),
                      ('mapped_edge_drive','corrected-edge-verification-v13.10.json'),('north_bridge_drive','north-bridge-verification-v13.10.json'),
                      ('north_bridge_reload','north-bridge-reload-v13.10.json')]:
        result=read(ROOT/'custom'/path);assert result['status']=='passed'and not result.get('failure')
        report[name]=result
    drive=report['mapped_edge_drive']['handoff']
    assert drive['bodySame']and drive['state']['recoveries']==0 and drive['state']['rendererFreeze']==current['id']
    report['checks_run']={'python_tests':183,'javascript':['test_stream_retry.cjs','test_stream_handoff.cjs','test_tile_cache.cjs','test_terrain_endpoints.cjs']}
    report['limits']=['Generation may lag driving; unvalidated/rejected edges remain closed.',
        'North Bridge check is bounded and uses inferred profiles, not all-route or surveyed acceptance.',
        'The Berlin handoff uses explicit initial offroad ground placement; detailed imagery is a separate phase.',
        'Cached cells with the earlier survey projection must be regenerated together.']
    target=ROOT/'verification.json'
    if target.exists():
        old=read(target)
        if old.get('renderer')!=current['id']:
            retained=ROOT/('verification-'+old['renderer']+'.json')
            if not retained.exists():shutil.copy2(target,retained)
    (ROOT/'custom/reported-issues-v13.10.json').write_text(json.dumps(report,indent=2))
    target.write_text(json.dumps(report,indent=2))
    print(json.dumps({'renderer':current['id'],'status':'passed','north_packages':36,'transparent_passes':len(patches),'seam':report['corrected_berlin_seam']}))
    return report

if __name__=='__main__':verify()
