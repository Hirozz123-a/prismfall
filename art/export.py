"""Builds every model and packs them into docs/models.bin.
  blender -b -P export.py -- <name>      one actor (hero_blade, grunt, boss0, props ...) into art/build/<name>.npz
  python build.py                        all of them in parallel, then the pack
Vertex layout: position, normal, shading (ambient occlusion), material id, cloth weight."""
import os, sys, json, math, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
import numpy as np
from lib import *

MATS = ['body', 'steel', 'gold', 'cloth', 'cloth2', 'leather', 'skin', 'hair', 'eyew', 'iris', 'ink', 'glow', 'bone', 'rock', 'dark', 'glass', 'flesh', 'fur']
name = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
if name.startswith('hero_'):
    import heroes as H
    H.heroes()
    rig, keep = H.rig(name[5:]), 0.5
elif name == 'props':
    import props as R
    R.props()
    rig, keep = R.rig(), 1.0
else:
    import monsters as M
    M.monsters([name])
    rig, keep = M.RIGS[name], 0.75 if name.startswith('boss') else 0.55
for k in [k for k in PARTS if k.split('__')[0] != name]:
    del PARTS[k]
objs = build()


def world(p):
    parent, at = rig[p]
    return (world(parent) if parent else V((0, 0, 0))) + V(at)


data = {}
for full, o in objs.items():
    p = full.split('__')[1]
    if keep < 1 and p != 'head' and name != 'boss1':     # Faces carry thin painted-on eyes that simplifying would destroy.
        m = o.modifiers.new('d', 'DECIMATE')
        m.ratio, m.use_collapse_triangulate = keep, True
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    tl, tm = np.zeros(n * 3, np.int32), np.zeros(n, np.int32)
    me.loop_triangles.foreach_get('loops', tl)
    me.loop_triangles.foreach_get('material_index', tm)
    lv = np.zeros(len(me.loops), np.int32)
    me.loops.foreach_get('vertex_index', lv)
    co = np.zeros(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    nr = np.zeros(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', nr)
    turn = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    co, nr = turn(co.reshape(-1, 3)), turn(nr.reshape(-1, 3))
    slot = np.array([MATS.index(m.name) for m in me.materials], np.int32)
    order = np.argsort(slot[tm], kind='stable')
    tl, tm = tl.reshape(-1, 3)[order], slot[tm][order]
    a, b, c = (co[lv[tl[:, i]]] for i in range(3))
    ok = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9       # Slivers would only cause shading trouble.
    tl, tm = tl[ok], tm[ok]
    q = np.round(np.nan_to_num(nr[tl.ravel()]) * 60).astype(np.int32)
    rows = np.column_stack([lv[tl.ravel()], q, np.repeat(tm, 3)])
    uniq, first, inv = np.unique(rows, axis=0, return_index=True, return_inverse=True)
    pos, nor = co[uniq[:, 0]], nr[tl.ravel()][first]
    nor = nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-6)
    nor[np.linalg.norm(nor, axis=1) < 0.5] = (0, 1, 0)
    data[p] = dict(pos=pos, nor=nor, mat=uniq[:, 4], idx=inv.reshape(-1).astype(np.int32), tm=tm)

# Ambient occlusion against the whole model at rest.
reach = 0.9 if name == 'props' else 0.7 if name.startswith('boss') else 0.3
verts, faces, base = [], [], 0


def tree(parts):
    vs, fs, k = [], [], 0
    for p in parts:
        w = np.array(world(p))
        vs += (data[p]['pos'] + w).tolist()
        painted = np.isin(data[p]['tm'], [MATS.index(m) for m in ('eyew', 'iris', 'ink')])
        fs += (data[p]['idx'].reshape(-1, 3)[~painted] + k).tolist()
        k += len(data[p]['pos'])
    return BVHTree.FromPolygons(vs, fs)


still = [p for p in data if p[:4] not in ('spin',) and p not in ('weapon',)]
whole = None if name == 'props' else tree(still)
rnd = random.Random(1)
rays = []
for i in range(20):
    z, a = (i + 0.5) / 20, i * 2.39996
    rays.append((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z, z))
for p, d in data.items():
    t = whole if whole and p in still else tree([p])
    w = V(world(p)) if (whole and p in still) or name != 'props' else V((0, 0, 0))
    ao = np.ones(len(d['pos']))
    glowing = (d['mat'] == MATS.index('glow')) | (d['mat'] == MATS.index('eyew')) | (d['mat'] == MATS.index('iris')) | (d['mat'] == MATS.index('ink'))
    for i, (c, n) in enumerate(zip(d['pos'].tolist(), d['nor'].tolist())):
        if glowing[i]:
            continue
        n = V(n)
        x = n.orthogonal().normalized()
        y = n.cross(x)
        o = V(c) + w + n * 0.004
        s = tot = 0.0
        for rx, ry, rz, k in rays:
            tot += k
            hit = t.ray_cast(o, x * rx + y * ry + n * (rz + 0.02), reach)
            if hit[0] is not None:
                s += k * (1 - hit[3] / reach) ** 0.7
        ao[i] = max(0.0, 1 - s / tot * 1.15)
    d['ao'] = ao
    y = d['pos'][:, 1]
    d['sway'] = np.clip(-y / 0.8, 0, 1) if p in ('tail', 'cape', 'pony') else np.zeros(len(y))
os.makedirs(os.path.join(HERE, 'build'), exist_ok=True)
out = {'rig': np.array(json.dumps({p: [rig[p][0], [round(float(v), 4) for v in rig[p][1]]] for p in rig if p in data or any(rig[q][0] == p for q in data)}))}
for p, d in data.items():
    for k in ('pos', 'nor', 'mat', 'idx', 'ao', 'sway', 'tm'):
        out[p + '.' + k] = d[k]
np.savez(os.path.join(HERE, 'build', name + '.npz'), **out)
print('BUILT', name, 'verts', sum(len(d['pos']) for d in data.values()), 'tris', sum(len(d['tm']) for d in data.values()))
