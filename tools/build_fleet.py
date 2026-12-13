"""Rebuild original everyday vehicles with Blender in an empty scene.

Run blender --background --factory-startup --python tools/build_fleet.py -- <new output folder>
Copy reviewed assets into the next web/fleet identity before freezing.
"""
import bpy
import json
import math
import sys
from pathlib import Path

out = Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(parents=True, exist_ok=False)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.max_bounces = 3
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = 192
scene.render.resolution_y = 384
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.world = bpy.data.worlds.new('Studio sky')
scene.world.color = (.62, .68, .76)
bpy.ops.object.camera_add(location=(0,0,25))
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
for loc,power,size in [((-6,4,9),2200,7),((6,0,5),900,4)]:
    bpy.ops.object.light_add(type='AREA',location=loc)
    light=bpy.context.object
    light.rotation_euler=(-light.location).to_track_quat('-Z','Y').to_euler()
    light.data.energy=power
    light.data.shape='DISK'
    light.data.size=size


def material(name,rgb,metal=.12,rough=.34):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bsdf=m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(*rgb,1)
    bsdf.inputs['Metallic'].default_value=metal
    bsdf.inputs['Roughness'].default_value=rough
    return m


glass=material('Smoke glass',(.016,.043,.066),.54,.18)
trim=material('Rubber',(.009,.013,.017),0,.68)
silver=material('Alloy',(.37,.43,.48),.82)
white=material('Enamel',(.87,.87,.82))
red=material('Red',(.76,.013,.012))
blue=material('Blue',(.008,.075,.64))
amber=material('Amber',(.98,.46,.008))
fleet=[
    # kind, name, width, length, height, paint, estimated kg, wheelbase, 0-100 s, top km/h
    ('Hatch','Linden Hatch',1.76,3.98,1.46,(.035,.33,.31),1190,2.52,10.6,180),
    ('Sedan','Meridian Saloon',1.84,4.78,1.45,(.24,.32,.42),1560,2.85,8.4,222),
    ('Estate','Meridian Estate',1.85,4.89,1.54,(.26,.031,.024),1710,2.88,9.3,210),
    ('Sport','Solis Coupé',1.94,4.43,1.23,(.90,.12,.021),1490,2.61,4.3,284),
    ('SUV','Atlas SUV',1.98,4.82,1.78,(.055,.10,.08),2120,2.91,8.8,197),
    ('Taxi','City Taxi',1.84,4.75,1.5,(.95,.49,.014),1670,2.84,10.2,192),
    ('Pickup','Summit Pickup',2.03,5.55,1.87,(.13,.19,.28),2280,3.42,9.1,181),
    ('Van','Parcel Van',2.02,5.89,2.48,(.69,.67,.59),3100,3.65,16,151),
    ('Police','Patrol Interceptor',1.9,4.98,1.54,(.012,.03,.095),1820,2.95,6.1,240),
    ('Ambulance','Rescue Ambulance',2.26,6.38,2.87,(.85,.88,.70),4100,3.79,15.2,160),
    ('Bus','City Bus',2.52,11.92,3.22,(.035,.33,.45),13800,6.02,37,105),
    ('Coach','Intercity Coach',2.55,12.58,3.75,(.4,.46,.52),15600,6.65,32,115),
    ('Box','Freight Truck',2.49,8.52,3.62,(.56,.045,.016),9450,4.9,23,123),
    ('Compact','Marin Compact',1.70,3.69,1.56,(.52,.62,.18),1010,2.39,12.6,162),
    ('Delivery','Express Courier',1.96,5.15,2.22,(.88,.41,.03),2530,3.34,13.2,157),
    ('Executive','Nocturne Executive',1.94,5.2,1.5,(.037,.034,.052),2010,3.14,5.7,250),
]
records=[]
for kind,name,w,l,h,rgb,kg,axles,sprint,top in fleet:
    paint=material(name,rgb,.42,.25)
    pieces=[]
    # Body coordinates use the actual proportions of each model.
    def part(label,x,y,z,width,length,height,mat,radius=.035,tilt=0):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(x*w,y*l,z*h))
        item=bpy.context.object
        item.name=kind+' '+label
        item.dimensions=(width*w,length*l,height*h)
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        item.rotation_euler[0]=tilt
        bevel=item.modifiers.new('Rolled edge','BEVEL')
        bevel.width=radius
        bevel.segments=4
        item.data.materials.append(mat)
        pieces.append(item)
    bus=kind in ('Bus','Coach')
    work=kind in ('Box','Van','Delivery','Ambulance')
    part('sill',0,0,.24,.93,.99,.31,trim,.14)
    part('body',0,0,.46,.96,.985,.40,paint,.21)
    cabin=.295 if work else .09 if kind=='Pickup' else -.034
    roof=.23 if work else .34 if kind=='Pickup' else .49 if kind in ('SUV','Estate','Compact','Hatch') else .32
    for sign in (-1,1):
        for axle in (-1,1):
            part('tyre',sign*.42,axle*axles/l/2,.21,.15,.13,.33,trim,.065)
        part('headlamp',sign*.31,.462,.659,.225,.043,.038,white,.022)
        part('stop lens',sign*.319,-.468,.647,.24,.045,.051,red)
        part('mirror',sign*.485,.35 if work or bus else .161,.67,.069,.042,.083,paint)
    if bus or work:
        part('window band',0,0,.70,.965,.972,.331,glass,.11)
        front=.417 if bus else .371
        part('roof',0,-.027,.896,.926,.903 if bus else .829,.16,paint,.11)
        if kind=='Box':
            part('cargo bay',0,-.121,.82,.98,.732,.386,white,.065)
        for sign in (-1,1):
            part('rail',sign*.393,-.06,.977,.014,.774,.017,silver)
        for n in range(2 if bus else 1):
            yy=-.29+n*.416
            part('air conditioner',0,yy,.991,.534,.164,.053,silver)
            for f in range(7):
                part('vent',0,yy-.056+f*.018,1.02,.434,.009,.009,trim)
        if kind=='Ambulance':
            part('rescue strip',0,.038,.99,.49,.046,.017,red)
            part('rescue strip',0,.038,1,.12,.172,.017,red)
    else:
        part('glazing',0,cabin,.69,.877,roof+.24,.396,glass,.247)
        part('roof',0,cabin,.891,.766,roof,.209,paint,.149)
        for sign in (-1,1):
            part('pillar',sign*.395,cabin,.846,.039,roof+.093,.064,paint,.028)
            part('trim',sign*.431,cabin,.773,.013,roof+.07,.04,silver)
            part('hood crease',sign*.277,.365,.662,.013,.143,.01,silver)
        if kind in ('SUV','Estate'):
            for sign in (-1,1):part('rack',sign*.30,cabin,.997,.025,roof*.91,.045,silver)
        if kind=='Pickup':
            part('load bed',0,-.31,.68,.827,.295,.073,trim)
            for i in range(-4,5):part('liner',i*.077,-.31,.719,.023,.255,.009,silver)
        if kind in ('Sport','Executive','Sedan','Hatch'):
            part('sunroof',0,.006,1,.589,.14,.012,glass)
        if kind=='Taxi':part('taxi sign',0,.05,1.02,.29,.035,.092,amber)
        if kind=='Police':part('door stripe',0,-.156,.88,.864,.119,.241,white)
    if kind in ('Ambulance','Police'):
        for sign in (-1,1):part('light bar',sign*.174,.288 if work else .038,1.04,.33,.044,.045,red if sign>0 else blue)
    cam.data.ortho_scale=max(w*2.15,l*1.03)
    scene.render.filepath=str(out/(kind+'.png'))
    bpy.ops.render.render(write_still=True)
    records.append(dict(kind=kind,name=name,width=w,length=l,height=h,mass=kg,wheelbase=axles,
                        sprint=sprint,top=top,scale=cam.data.ortho_scale,asset='fleet/'+kind+'.png'))
    for item in pieces:bpy.data.objects.remove(item,do_unlink=True)

(out/'catalog.json').write_text(json.dumps(records,indent=2))
base=Path(__file__).resolve().parents[1]
manifest=json.loads((base/'assets/materials/batch-manifest.json').read_text(encoding='utf-8-sig'))
for row in manifest:
    source=base/row['files'][0]['path']
    img=bpy.data.images.load(str(source))
    img.scale(256,256)
    img.file_format='JPEG'
    img.filepath_raw=str(out/(row['id']+'.jpg'))
    img.save()
