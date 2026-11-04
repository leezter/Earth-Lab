"""Frozen physical domains for shared regional preparation and incremental tiles."""
REGION_METRES=384
REGION_HALF=192
TILE_METRES=64
TILE_PIXELS=2048
PIXELS_PER_METRE=32
TILES_PER_SIDE=6
GUTTER_PIXELS=2
MESH_HALF=252
GROUND_HALF=260
CONTEXT_HALF=612


def tile_bounds(x,y,gutter=False):
    if type(x)is not int or type(y)is not int or not(0<=x<TILES_PER_SIDE and 0<=y<TILES_PER_SIDE):
        raise ValueError('Tile address outside prepared region')
    margin=GUTTER_PIXELS/PIXELS_PER_METRE if gutter else 0
    return [x*TILE_METRES-REGION_HALF-margin,y*TILE_METRES-REGION_HALF-margin,
            (x+1)*TILE_METRES-REGION_HALF+margin,(y+1)*TILE_METRES-REGION_HALF+margin]
