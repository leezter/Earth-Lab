"""Survey geometry must use the same metric frame as OSM and driving cells."""
from pathlib import Path
import json,math,os,sqlite3,tempfile,unittest,zlib
from unittest.mock import patch
from pyproj import Transformer
from shapely.geometry import Polygon
from shapely.ops import transform
from shapely.affinity import translate
from shapely import to_wkb
from pavement_sources import survey


class SurveyFrameTests(unittest.TestCase):
    def test_shared_mapped_polygon_does_not_drift_between_north_south_cells(self):
        origin=52.504367;lon=13.467609;metres=111319.490793
        scale=math.cos(math.radians(origin))*metres
        lat_a=origin+768/metres;lat_b=origin+1152/metres
        centre=origin+960/metres
        polygon=Polygon([(lon+x/scale,centre+y/metres)for x,y in ((90,-10),(110,-10),(110,10),(90,10))])
        utm=transform(Transformer.from_crs(4326,25833,always_xy=True).transform,polygon)
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'survey.sqlite'
            with sqlite3.connect(path) as db:
                db.execute('CREATE TABLE metadata(key TEXT,value TEXT)')
                db.executemany('INSERT INTO metadata VALUES(?,?)',[(key,json.dumps(value))for key,value in {'schema':2,'crs':'EPSG:25833','complete':True}.items()])
                db.execute('CREATE TABLE features(id INTEGER,layer TEXT,material TEXT,geom BLOB)')
                db.execute('CREATE TABLE bounds(id INTEGER,minx REAL,miny REAL,maxx REAL,maxy REAL)')
                db.execute('INSERT INTO features VALUES(1,?,?,?)',('cm_fahrbahn','02',zlib.compress(to_wkb(utm))))
                db.execute('INSERT INTO bounds VALUES(1,?,?,?,?)',utm.bounds)
            db.close()
            with patch.dict(os.environ,{'EARTH_LAB_PAVEMENT_SURVEY':str(path),'EARTH_WORLD_LAT':str(origin)}):
                a,ai=survey(lat_a,lon);b,bi=survey(lat_b,lon)
            self.assertEqual(ai['status'],'available');self.assertEqual(bi['status'],'available')
            self.assertLess(a[0]['geometry'].symmetric_difference(translate(b[0]['geometry'],0,-384)).area,1e-7)

if __name__=='__main__':unittest.main()
