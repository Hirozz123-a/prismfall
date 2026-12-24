"""Modelling helpers for Blender. Everything is written in game axes: x right, y up, z forward."""
import bpy, bmesh, math, random
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree

PARTS = {}      # "actor__part" -> list of (bmesh, material name)
CUR = [None]


def part(name):
    CUR[0] = PARTS.setdefault(name, [])


def put(bm, mat, sub=0, angle=40):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    CUR[0].append((bm, mat, sub, angle))
    return bm


def lerp(a, b, t):
    return a + (b - a) * t


def curve(keys, t):
    """Smooth interpolation through [(t, value or tuple)]."""
    n = len(keys)
    for i in range(n - 1):
        if t <= keys[i + 1][0] or i == n - 2:
            t0, t1 = keys[i][0], keys[i + 1][0]
            u = max(0, min(1, (t - t0) / (t1 - t0)))
            p1, p2 = keys[i][1], keys[i + 1][1]
            p0, p3 = keys[max(0, i - 1)][1], keys[min(n - 1, i + 2)][1]
            f = lambda a, b, c, d: 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)
            return tuple(f(*q) for q in zip(p0, p1, p2, p3)) if isinstance(p1, (tuple, list)) else f(p0, p1, p2, p3)


def grid(f, nu, nv, closed_u=False, cap=(False, False), thick=0.0):
    """Surface from f(u, v) with u around and v along."""
    bm = bmesh.new()
    rows = [[bm.verts.new(f(i / nu, j / nv)) for i in range(nu if closed_u else nu + 1)] for j in range(nv + 1)]
    w = len(rows[0])
    for j in range(nv):
        for i in range(w if closed_u else w - 1):
            a, b = i, (i + 1) % w
            bm.faces.new((rows[j][a], rows[j][b], rows[j + 1][b], rows[j + 1][a]))
    if closed_u:
        for k, row in ((0, rows[0]), (1, rows[-1])):
            if cap[k]:
                bm.faces.new(row)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if thick:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    return bm


def sup(a, n):
    """Point on a superellipse; n=2 is round, larger is boxier."""
    c, s = math.cos(a), math.sin(a)
    return math.copysign(abs(c) ** (2 / n), c), math.copysign(abs(s) ** (2 / n), s)


def loft(mat, secs, seg=18, rows=None, n=2.0, a0=0.0, a1=1.0, thick=0.0, cap=(True, True), fn=None, sub=0, angle=40):
    """secs: [(y, rx, rz, cx, cz)] bottom to top. a0..a1 leaves an opening; 0 is the front (+z)."""
    secs = [tuple(s) + (0,) * (5 - len(s)) for s in secs]
    m = len(secs) - 1
    keys = [(i / m, s) for i, s in enumerate(secs)]
    closed = a0 == 0 and a1 == 1

    def f(u, v):
        y, rx, rz, cx, cz = curve(keys, v)
        a = (a0 + (a1 - a0) * u) * math.tau
        s, c = sup(math.pi / 2 - a, n)[::1]
        p = V((cx + abs(rx) * s, y, cz + abs(rz) * c))
        return fn(p, u, v) if fn else p
    return put(grid(f, seg, rows or m * 3, closed, cap if closed else (False, False), thick), mat, sub, angle)


def tube(mat, pts, rad, seg=10, rows=None, flat=1.0, up=(0, 0, 1), cap=(True, True), sub=0, n=2.0, angle=50):
    """Tube through points. rad: number or list; flat squashes it along the second axis."""
    pts = [V(p) for p in pts]
    m = len(pts) - 1
    rad = rad if isinstance(rad, (list, tuple)) else [rad] * (m + 1)
    pk = [(i / m, tuple(p)) for i, p in enumerate(pts)]
    rk = [(i / (len(rad) - 1), float(r)) for i, r in enumerate(rad)]
    rows = rows or max(m * 4, 4)
    path = [V(curve(pk, j / rows)) for j in range(rows + 1)]
    frames, ref = [], V(up)
    for j in range(rows + 1):
        t = (path[min(rows, j + 1)] - path[max(0, j - 1)]).normalized()
        x = t.cross(ref)
        x = x.normalized() if x.length > 1e-4 else t.orthogonal().normalized()
        y = x.cross(t).normalized()
        ref = y
        frames.append((x, y))

    def f(u, v):
        j = round(v * rows)
        r = max(1e-4, curve(rk, v))
        c, s = sup(u * math.tau, n)
        return path[j] + frames[j][0] * c * r + frames[j][1] * s * r * flat
    return put(grid(f, seg, rows, True, cap), mat, sub, angle)


def ball(mat, c, r, seg=20, rows=12, fn=None, sub=0, angle=60):
    r = r if isinstance(r, (list, tuple)) else (r, r, r)

    def f(u, v):
        a, b = u * math.tau, (v - 0.5) * math.pi
        p = V((math.cos(b) * math.sin(a), math.sin(b), math.cos(b) * math.cos(a)))
        p = V((c[0] + p.x * r[0], c[1] + p.y * r[1], c[2] + p.z * r[2]))
        return fn(p) if fn else p
    return put(grid(f, seg, rows, True), mat, sub, angle)


def box(mat, c, s, bevel=0.02, rot=(0, 0, 0), taper=1.0, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = taper if v.co.y > 0 else 1
        v.co = V((v.co.x * s[0] * k, v.co.y * s[1], v.co.z * s[2] * k))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect='EDGES', profile=0.7)
    return place(put(bm, mat), c, rot)


def place(bm, c=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    m = Matrix.Translation(V(c)) @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Diagonal((*scale, 1))
    bm.transform(m)
    return bm


def plate(mat, outline, depth, c=(0, 0, 0), rot=(0, 0, 0), bevel=0.01, angle=35, dome=0.0):
    """Flat shape given in x,y, extruded along z with soft edges."""
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x, y, -depth / 2)) for x, y in outline])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in r['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z += depth
    if bevel:
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6], offset=bevel, segments=2, affect='EDGES', profile=0.6)
    if dome:
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2)
        for v in bm.verts:
            v.co.z -= dome * (v.co.x ** 2 + v.co.y ** 2)
    return place(put(bm, mat, 0, angle), c, rot)


def blade(mat, secs, x=0, y=0, thick_edge=0.0025, angle=20):
    """Sword blade along +z. secs: [(z, half width, half thickness, sideways offset)]."""
    bm = bmesh.new()
    rings = []
    for s in secs:
        z, w, t, o = tuple(s) + (0,) * (4 - len(s))
        rings.append([bm.verts.new(p) for p in ((x + o + w, y - thick_edge, z), (x + o + w, y + thick_edge, z), (x + o + w * 0.25, y + t, z), (x + o - w * 0.25, y + t, z), (x + o - w, y + thick_edge, z), (x + o - w, y - thick_edge, z), (x + o - w * 0.25, y - t, z), (x + o + w * 0.25, y - t, z))])
    for a, b in zip(rings, rings[1:]):
        for i in range(8):
            j = (i + 1) % 8
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    return put(bm, mat, 0, angle)


def spike(mat, a, b, r, bend=(0, 0, 0), seg=7, flat=1.0, tip=0.0, rows=6):
    a, b = V(a), V(b)
    return tube(mat, [a, (a + b) / 2 + V(bend), b], [r, r * 0.72, max(tip, r * 0.03)], seg, rows, flat)


def gem(mat, c, r, rot=(0, 0, 0), seg=6):
    bm = bmesh.new()
    top, bot = bm.verts.new((0, r[1], 0)), bm.verts.new((0, -r[1], 0))
    ring = [[bm.verts.new((math.sin(i * math.tau / seg) * r[0] * k, y * r[1], math.cos(i * math.tau / seg) * r[2] * k)) for i in range(seg)] for y, k in ((0.28, 1), (-0.2, 0.94))]
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((top, ring[0][i], ring[0][j]))
        bm.faces.new((ring[0][i], ring[1][i], ring[1][j], ring[0][j]))
        bm.faces.new((bot, ring[1][j], ring[1][i]))
    return place(put(bm, mat, 0, 1), c, rot)


def ring(mat, c, r, t, rot=(0, 0, 0), seg=36, sides=8, flat=1.0, arc=1.0):
    """Ring lying in the xz plane."""
    def f(u, v):
        a, b = v * math.tau * arc, u * math.tau
        k = r + math.cos(b) * t
        return V((math.sin(a) * k, math.sin(b) * t * flat, math.cos(a) * k))
    return place(put(grid(f, sides, seg, True, (arc < 1, arc < 1)), mat), c, rot)


def rock(mat, c, r, seed=0, rough=0.18, sub=3, angle=28):
    """Chipped stone with flat facets."""
    from mathutils import noise
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    rnd = random.Random(seed)
    planes = [(V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized(), rnd.uniform(0.7, 0.92)) for _ in range(16)]
    r = r if isinstance(r, (list, tuple)) else (r, r, r)
    for v in bm.verts:
        p = v.co.copy()
        for n, d in planes:
            k = p.dot(n)
            if k > d:
                p -= n * (k - d)
        p *= 1 + rough * 0.35 * noise.noise(p * 2.3 + V((seed * 3.1, 0, 0)))
        v.co = V((c[0] + p.x * r[0], c[1] + p.y * r[1], c[2] + p.z * r[2]))
    return put(bm, mat, 0, angle)


def tree_of(bms):
    bm = bmesh.new()
    for b in bms:
        me = bpy.data.meshes.new('t')
        b.to_mesh(me)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    return BVHTree.FromBMesh(bm)


def decal(mat, tree, outline, lift=0.003, cuts=3, z=2.0):
    """Lays a flat x,y shape onto the front (+z side) of a surface."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts)
    for v in bm.verts:
        hit = tree.ray_cast(V((v.co.x, v.co.y, z)), V((0, 0, -1)))
        v.co.z = (hit[0].z if hit[0] else 0) + lift
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])     # The game hides back faces.
    CUR[0].append((bm, mat, 0, 80))
    return bm


COLORS = {
    'body': (0.05, 0.07, 0.13), 'steel': (0.62, 0.68, 0.78), 'gold': (0.8, 0.52, 0.2), 'cloth': (0.12, 0.35, 0.6), 'cloth2': (0.75, 0.78, 0.86), 'leather': (0.16, 0.09, 0.06), 'skin': (0.95, 0.7, 0.58),
    'hair': (0.75, 0.8, 0.95), 'eyew': (0.95, 0.96, 1), 'iris': (0.1, 0.5, 0.95), 'ink': (0.03, 0.03, 0.05), 'glow': (0.2, 0.9, 1), 'bone': (0.75, 0.7, 0.6), 'rock': (0.2, 0.22, 0.24), 'dark': (0.03, 0.03, 0.045), 'glass': (0.6, 0.85, 1), 'flesh': (0.25, 0.2, 0.32), 'fur': (0.2, 0.15, 0.14),
}


def material(name):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        c = COLORS.get(name, (0.5, 0.5, 0.5))
        m.diffuse_color = (*c, 1)
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value = (*c, 1)
        b.inputs['Metallic'].default_value = 0.9 if name in ('steel', 'gold') else 0.0
        b.inputs['Roughness'].default_value = 0.3 if name in ('steel', 'gold', 'glass') else 0.6
        if name in ('glow', 'iris'):
            b.inputs['Emission Color'].default_value = (*c, 1)
            b.inputs['Emission Strength'].default_value = 3 if name == 'glow' else 0.4
    return m


def build():
    """Turns the collected parts into Blender objects, one per part, one slot per material."""
    out, S = {}, Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for name, items in PARTS.items():
        objs = []
        for bm, mat, sub, angle in items:
            bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
            bm.transform(S)
            me = bpy.data.meshes.new(name)
            bm.to_mesh(me)
            me.materials.append(material(mat))
            me.shade_smooth()
            me.set_sharp_from_angle(angle=math.radians(angle))
            o = bpy.data.objects.new(name, me)
            bpy.context.collection.objects.link(o)
            objs.append(o)
            if sub:
                o.modifiers.new('s', 'SUBSURF').levels = sub
        with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs, selected_objects=objs, object=objs[0]):
            if any(o.modifiers for o in objs):
                bpy.ops.object.convert(target='MESH')
            if len(objs) > 1:
                bpy.ops.object.join()
        objs[0].name = name
        out[name] = objs[0]
    return out
