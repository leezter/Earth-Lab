"""Send runtime inputs, retaining complete generation/provenance evidence on disk."""
FIELDS={'origin','version','extent','context','buildings','roads','terrain',
        'surface_network','bridge_report','spawn','bake','renderer_freeze','world_cell',
        'surfaces','path_surfaces','pavements','green','gardens','water','landcover',
        'parked_cars','boundary_solids','traffic_hardware','notes','site_surfaces','site_report','road_closures'}


def compact(data):
    result={key:data[key]for key in ('content_identity','renderer_freeze','credits')if key in data}
    result['scene']={key:value for key,value in data['scene'].items()if key in FIELDS}
    result['delivery']={'policy':'runtime-inputs-v1','complete_evidence_retained':True}
    return result
