"""Collect current checks without relabelling the earlier renderer's evidence."""
from pathlib import Path
import json,shutil
from verify_current_acceptance import verify

ROOT=Path(__file__).resolve().parent

def collect():
    report=verify()
    browser=json.loads((ROOT/'custom/final-mapped-verification.json').read_text())
    assert not browser['errors'] and not browser.get('failure')
    for key in ('crossing','detail','resumed','returned'):
        assert browser[key]['bodySame']
        assert browser[key]['state']['rendererFreeze']==report['renderer']
        assert browser[key]['state']['recoveries']==0
    assert browser['detail']['state']['streaming']['active']['x']==1
    assert browser['detail']['bounds']['x0']<-192 and browser['detail']['oldDraws']>0
    assert browser['returned']['state']['streaming']['handoffs']==2
    assert browser['returned']['bounds']['x1']>192
    assert browser['job']['ready_tiles']==36
    automatic=json.loads((ROOT/'custom/automatic-streaming.json').read_text())
    report.update(mapped_browser=browser,earlier_automatic={
        'renderer':automatic['main']['renderer_freeze'],
        'scope':automatic['scope'],'drive':automatic['drive'],
        'frontierDetailedBeforeMainCompletion':automatic['frontierDetailedBeforeMainCompletion']},
        checks_run={'python_tests':177,'javascript':['test_stream_handoff.cjs','test_tile_cache.cjs','test_terrain_endpoints.cjs']},
        limits=['Retained preparation and Blender-scene reuse in mapped demonstration; new images.',
                'Mapped driving test uses initial shared-edge ground placement, not every road/bridge route.',
                'Fresh offscreen Blender construction measured 368.32 seconds; cannot yield during construction.',
                'Earlier SF larger-crop profile still rejected an ambiguous bridge approach.'])
    target=ROOT/'verification.json'
    if target.exists():
        previous=json.loads(target.read_text())
        if previous.get('renderer')!=report['renderer']:
            retained=ROOT/('verification-'+previous['renderer']+'.json')
            if not retained.exists():shutil.copy2(target,retained)
    target.write_text(json.dumps(report,indent=2))
    print('Current mapped round trip, progressive images, complete output and frozen identities passed:',report['renderer'])

if __name__=='__main__':collect()
