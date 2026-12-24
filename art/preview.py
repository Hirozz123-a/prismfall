"""Renders assembled models to check them.  blender -b -P preview.py -- <output.png> <names,comma separated> [yaw] [top]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, math
from lib import *
import heroes as H

args = sys.argv[sys.argv.index('--') + 1:]
out, names = args[0], args[1].split(',')
yaw = float(args[2]) if len(args) > 2 else 0.5
top = float(args[3]) if len(args) > 3 else 0.25
bpy.ops.wm.read_factory_settings(use_empty=True)
rigs = {}
if any(n.startswith('hero') for n in names):
    H.heroes()
    for n in ('blade', 'bow', 'staff', 'hammer'):
        rigs['hero_' + n] = H.rig(n)
if any(not n.startswith('hero') for n in names):
    import monsters as M
    M.monsters([n for n in names if not n.startswith('hero')])
    rigs.update(M.RIGS)
for k in [k for k in PARTS if k.split('__')[0] not in names]:
    del PARTS[k]
objs = build()
tris = {}
POSE = {'armL': (0, 0, -0.22), 'armR': (-0.55, 0, 0.2), 'foreR': (-0.5, 0, 0), 'foreL': (-0.3, 0, 0)}
gap = float(args[4]) if len(args) > 4 else 1.7
for i, n in enumerate(names):
    rig = rigs[n]

    def world(p):
        parent, at = rig[p][0], rig[p][1]
        r = POSE.get(p, (0, 0, 0)) if n.startswith('hero') else (0, 0, 0)
        m = Matrix.Translation(V(at)) @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[0], 4, 'X') @ Matrix.Rotation(r[2], 4, 'Z')
        return (world(parent) @ m) if parent else m
    S = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for p in rig:
        o = objs.get(n + '__' + p)
        if o:
            o.matrix_world = Matrix.Translation(((i - (len(names) - 1) / 2) * gap, 0, 0)) @ Matrix.Rotation(yaw, 4, 'Z') @ S @ world(p) @ S.inverted()
            tris[n] = tris.get(n, 0) + sum(len(f.vertices) - 2 for f in o.data.polygons)
print('TRIS', tris)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH' if '--flat' in args else next(e for e in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE') if e in {i.identifier for i in sc.render.bl_rna.properties['engine'].enum_items})
sc.render.resolution_x, sc.render.resolution_y = 1500, 850
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.12, 0.15, 0.22, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.2
for loc, e, c in (((-4, -6, 7), 900, (1, 0.95, 0.88)), ((5, -3, 3), 260, (0.6, 0.8, 1)), ((0, 6, 5), 700, (0.7, 0.8, 1))):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.color = c; l.size = 3
    o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (V((0, 0, 1)) - V(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
hgt = float(args[5]) if len(args) > 5 else 1.05
d = max(len(names) * gap * 1.15, hgt * 4.4)
cam.lens = 50
co.location = (0, -d * 1.25 * math.cos(top), hgt + d * 1.25 * math.sin(top))
co.rotation_euler = (V((0, 0, hgt)) - co.location).to_track_quat('-Z', 'Y').to_euler()
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
