"""Recheck retained evidence against actual current output, without rebuilding it."""
from pathlib import Path
import json,time
from region_integrity import check_freeze,playable,prepared,tile

ROOT=Path(__file__).resolve().parent

def verify():
    report={'checked_unix':time.time(),'renderer':check_freeze(ROOT)['id'],'freezes':{},'regions':[]}
    for edition in ('batch_v11','batch_v12','batch_v13'):
        frozen=check_freeze(ROOT.parent/edition)
        report['freezes'][edition]={'id':frozen['id'],'files':len(frozen['source_hashes']),'status':'passed'}
    for identifier in ('region-e70fbdb8ff5a51bc','region-a3b95bce4ae9a0e1'):
        folder=ROOT/'custom'/identifier
        source=playable(folder);mesh=prepared(folder)
        scene=json.loads((folder/'district-data.json').read_text())['scene']
        manifest=json.loads((folder/'tile-manifest.json').read_text())
        for record in manifest['tiles'].values():
            assert tile(folder,record,scene)['status']=='passed'
        record={'id':identifier,'playable':source['status'],'mesh':mesh['status'],
                'accepted_packages':len(manifest['tiles']),
                'transparent_passes':sum(len(t['patches'])for t in manifest['tiles'].values()),
                'image_reuse':False,'input_provenance':json.loads((folder/'job.json').read_text())['reuse_provenance']}
        reprojection=folder/'blender-reprojection.json'
        if reprojection.exists():record['blender_reprojection']=json.loads(reprojection.read_text())
        report['regions'].append(record)
    assert report['regions'][0]['accepted_packages']==36
    assert report['regions'][1]['accepted_packages']>0
    target=ROOT/'custom/current-acceptance.json'
    target.write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
    return report

if __name__=='__main__':verify()
