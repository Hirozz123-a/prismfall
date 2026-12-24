"""Scenery. 'rock' becomes the biome's carved stone, 'dark' raw rock, 'gold' trim, 'glow'/'glass' the two crystal colours, 'cloth' plants or banners."""
import math, random
from lib import *

TAU = math.tau


def P(n):
    part('props__' + n)


def fluted(y0, y1, r, flutes=12, seg=48, rows=6, bulge=0.04, ragged=0, seed=1):
    rnd = random.Random(seed)
    top = [rnd.uniform(-1, 1) for _ in range(9)]

    def f(u, v):
        a = u * TAU
        k = r * (1 - 0.1 * v + bulge * math.sin(v * math.pi)) * (1 - 0.055 * abs(math.sin(a * flutes / 2)) ** 0.6)
        y = lerp(y0, y1, v)
        if ragged and v > 0.99:
            i = u * 8
            y += ragged * lerp(top[int(i) % 8], top[(int(i) + 1) % 8], i % 1)
        return V((math.sin(a) * k, y, math.cos(a) * k))
    put(grid(f, seg, rows, True, (False, True)), 'rock', 0, 30)


def base(r, y=0.0, h=0.5):
    box('rock', (0, y + h * 0.25, 0), (r * 2, h * 0.5, r * 2), 0.05)
    loft('rock', [(y + h * 0.5, r * 0.96, r * 0.96), (y + h * 0.68, r * 0.98, r * 0.98), (y + h * 0.8, r * 0.8, r * 0.8), (y + h, r * 0.78, r * 0.78)], 28, 9)


def crystals(seed, n, r, h, mats=('glow', 'glass', 'glow')):
    rnd = random.Random(seed)
    for i in range(n):
        a = i * 2.4 + rnd.uniform(-0.3, 0.3)
        d = 0 if i == 0 else rnd.uniform(0.3, 0.75) * r
        k = 1 if i == 0 else rnd.uniform(0.4, 0.75)
        lean = d / r * 0.75
        w = r * 0.3 * (0.6 + k * 0.5)
        bm = bmesh.new()
        L = h * k
        rings = [[bm.verts.new((math.sin(j * TAU / 6) * w * q, y, math.cos(j * TAU / 6) * w * q)) for j in range(6)] for y, q in ((-0.2, 0.8), (L * 0.68, 1.0))]
        tip = bm.verts.new((w * 0.25, L, 0))
        for j in range(6):
            q = (j + 1) % 6
            bm.faces.new((rings[0][j], rings[0][q], rings[1][q], rings[1][j]))
            bm.faces.new((rings[1][j], rings[1][q], tip))
        place(put(bm, mats[i % 3], 0, 1), (math.sin(a) * d, 0, math.cos(a) * d), (math.cos(a) * lean, 0, 0))
        bm.transform(Matrix.Translation(V((math.sin(a) * d, 0, math.cos(a) * d))) @ Matrix.Rotation(-math.sin(a) * lean, 4, 'Z') @ Matrix.Translation(-V((math.sin(a) * d, 0, math.cos(a) * d))))


def props():
    P('tile')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = V((v.co.x * 1.95, v.co.y * 0.7, v.co.z * 1.95))
    top = [f for f in bm.faces if f.normal.y > 0.9]
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if all(v.co.y > 0 for v in e.verts)], offset=0.07, segments=1, affect='EDGES')
    top = [max(bm.faces, key=lambda f: f.calc_center_median().y)]
    r = bmesh.ops.inset_region(bm, faces=top, thickness=0.16)
    bmesh.ops.inset_region(bm, faces=top, thickness=0.035, depth=-0.03)
    bmesh.ops.inset_region(bm, faces=top, thickness=0.05, depth=0.026)
    put(bm, 'rock', 0, 20)

    P('column')         # 5.8 tall
    base(0.85, 0, 0.62)
    fluted(0.6, 4.75, 0.56, rows=10)
    for y in (0.72, 4.45):
        ring('gold', (0, y, 0), 0.55 if y < 1 else 0.52, 0.05, seg=40)
    for i in range(8):
        a = i * TAU / 8
        tube('rock', [(math.sin(a) * 0.47, 4.7, math.cos(a) * 0.47), (math.sin(a) * 0.6, 5.0, math.cos(a) * 0.6), (math.sin(a) * 0.82, 5.12, math.cos(a) * 0.82), (math.sin(a) * 0.84, 4.98, math.cos(a) * 0.84)], [0.13, 0.13, 0.07, 0.03], 8, 12, 0.6)
    loft('rock', [(4.7, 0.5, 0.5), (5.15, 0.66, 0.66)], 28, 4)
    box('rock', (0, 5.28, 0), (1.55, 0.26, 1.55), 0.05)
    box('gold', (0, 5.44, 0), (1.36, 0.07, 1.36), 0.02)
    box('rock', (0, 5.56, 0), (1.42, 0.2, 1.42), 0.05)

    P('ruin')           # Broken column, about 2.2 tall
    base(0.85, 0, 0.62)
    fluted(0.6, 2.1, 0.56, rows=5, ragged=0.42, seed=5)
    ring('gold', (0, 0.72, 0), 0.55, 0.05, seg=40)
    rock('rock', (0.85, 0.12, 0.55), (0.34, 0.26, 0.3), 3, 0.12, 2)
    rock('rock', (-0.7, 0.08, 0.85), (0.22, 0.17, 0.2), 4, 0.12, 2)

    P('pillar')         # Obstacle, radius 1, 2.6 tall
    base(0.95, 0, 0.55)
    fluted(0.52, 2.05, 0.74, 14, rows=6)
    for y in (0.64, 1.86):
        ring('gold', (0, y, 0), 0.73 if y < 1 else 0.7, 0.055, seg=44)
    loft('rock', [(2.0, 0.66, 0.66), (2.2, 0.86, 0.86), (2.32, 0.9, 0.9), (2.42, 0.8, 0.8)], 30, 8)
    for i in range(4):
        a = i * TAU / 4 + math.pi / 4
        gem('glow', (math.sin(a) * 0.7, 1.25, math.cos(a) * 0.7), (0.1, 0.22, 0.1))
    crystals(9, 5, 0.5, 0.75)
    for bm, *_ in CUR[0][-5:]:
        bm.transform(Matrix.Translation((0, 2.4, 0)))

    for k, seed in ((1, 3), (2, 8)):
        P('cluster%d' % k)
        crystals(seed, 8, 0.85, 1.75)
        rock('dark', (0, -0.02, 0), (0.85, 0.24, 0.8), seed, 0.2, 2)

    for k in (1, 2, 3):
        P('rock%d' % k)
        rock('dark', (0, 0, 0), 1, k * 7, 0.35, 3, 32)

    P('arch')           # Portal frame, opening 2.7 wide and 3.2 high
    for s in (-1, 1):
        place(box('rock', (0, 0, 0), (0.95, 0.4, 1.1), 0.06), (s * 1.62, 0.2, 0))
        place(box('rock', (0, 0, 0), (0.74, 0.22, 0.86), 0.05), (s * 1.62, 0.5, 0))
        loft('rock', [(0.6, 0.29, 0.34, s * 1.62), (2.3, 0.26, 0.31, s * 1.62)], 20, 5, 3.4)
        for y in (0.72, 1.45, 2.22):
            loft('gold', [(y, 0.31, 0.36, s * 1.62), (y + 0.09, 0.31, 0.36, s * 1.62)], 20, 1, 3.4)
        gem('glow', (s * 1.62, 1.08, 0.33), (0.1, 0.22, 0.07))
        gem('glow', (s * 1.62, 1.84, 0.32), (0.1, 0.22, 0.07))
        tube('gold', [(s * 1.75, 2.35, 0.1), (s * 2.15, 2.75, 0.1), (s * 2.25, 3.3, 0.05), (s * 2.0, 3.75, 0)], [0.1, 0.11, 0.08, 0.005], 9, 18, 0.7)
    n = 9
    for i in range(n):   # Arch stones
        a0, a1 = (i + 0.04) / n * math.pi, (i + 0.96) / n * math.pi
        out = [(math.cos(a) * r, math.sin(a) * r * 0.92) for r, aa in ((1.36, (a0, (a0 + a1) / 2, a1)), (1.9 if i != n // 2 else 2.1, (a1, (a0 + a1) / 2, a0))) for a in aa]
        plate('rock', out, 0.62 if i != n // 2 else 0.78, (0, 2.3, 0), bevel=0.035)
    tube('gold', [(math.cos(a) * 1.64, 2.3 + math.sin(a) * 1.5, 0.31) for a in [math.pi * i / 10 for i in range(11)]], 0.045, 8, 40)
    gem('glow', (0, 4.02, 0.4), (0.2, 0.32, 0.12))
    for s in (-1, 0, 1):
        spike('gold', (s * 0.24, 4.15, 0), (s * 0.55, 4.95 - abs(s) * 0.25, 0), 0.1, (s * 0.05, 0, 0), 7, 0.6)

    P('pedestal')       # Radius 1, 0.4 tall
    loft('rock', [(0, 1.0, 1.0), (0.14, 1.0, 1.0), (0.17, 0.9, 0.9), (0.3, 0.86, 0.86), (0.36, 0.92, 0.92), (0.4, 0.9, 0.9)], 32, 12, angle=30)
    ring('gold', (0, 0.385, 0), 0.82, 0.04, seg=44)
    for i in range(8):
        a = i * TAU / 8
        gem('glow', (math.sin(a) * 0.9, 0.24, math.cos(a) * 0.9), (0.05, 0.075, 0.05))

    P('mirror')         # Frame around a 1.55 x 1.15 pane, centred
    for s in (-1, 1):
        tube('gold', [(-0.86, s * 0.62, 0), (0, s * 0.68, 0), (0.86, s * 0.62, 0)], 0.075, 10, 16, 0.9)
        tube('gold', [(s * 0.84, -0.64, 0), (s * 0.9, 0, 0), (s * 0.84, 0.64, 0)], 0.075, 10, 14, 0.9)
        for q in (-1, 1):
            gem('glow', (s * 0.88, q * 0.66, 0), (0.1, 0.13, 0.1))
            tube('gold', [(s * 0.3, q * 0.68, 0), (s * 0.62, q * 0.88, 0), (s * 0.98, q * 0.84, 0)], [0.05, 0.055, 0.004], 8, 12)
    gem('glow', (0, 0.8, 0), (0.1, 0.16, 0.08))
    tube('rock', [(0, -0.76, 0), (0, -0.7, 0)], [0.24, 0.16], 14, 2, up=(0, 0, 1))

    P('stele')          # Rune stone, 1.05 x 1.9, centred
    pts = [(-0.5, -0.95), (0.5, -0.95), (0.56, 0.55), (0.34, 0.86), (0, 1.02), (-0.34, 0.86), (-0.56, 0.55)]
    plate('rock', pts, 0.46, bevel=0.05)
    for s in (-1, 1):
        tube('gold', [(s * 0.42, -0.9, 0.235), (s * 0.47, 0.5, 0.235), (s * 0.28, 0.77, 0.235), (0, 0.9, 0.235)], 0.026, 7, 26)
        box('gold', (s * 0.54, -0.2, 0), (0.09, 0.5, 0.52), 0.02)
    box('rock', (0, -0.88, 0), (1.25, 0.2, 0.74), 0.04)

    P('emitter')        # Crystal cannon, fires toward +z, centred on the crystal
    gem('glow', (0, 0, 0), (0.36, 0.42, 0.36), seg=8)
    for i in range(4):
        a = i * TAU / 4 + math.pi / 4
        x, y = math.cos(a), math.sin(a)
        tube('gold', [(x * 0.1, y * 0.1, -0.6), (x * 0.5, y * 0.5, -0.3), (x * 0.5, y * 0.5, 0.2), (x * 0.24, y * 0.24, 0.62)], [0.07, 0.075, 0.065, 0.03], 8, 18)
    ring('gold', (0, 0, 0.6), 0.26, 0.055, (math.pi / 2, 0, 0), 30)
    ring('gold', (0, 0, -0.15), 0.53, 0.035, (math.pi / 2, 0, 0), 40)
    tube('rock', [(0, -0.78, 0), (0, -0.45, 0)], [0.32, 0.18], 14, 4, up=(0, 0, 1))

    P('claw')           # Holds a target crystal; origin on the pedestal top
    for i in range(4):
        a = i * TAU / 4 + math.pi / 4
        x, z = math.sin(a), math.cos(a)
        tube('gold', [(x * 0.3, 0, z * 0.3), (x * 0.68, 0.3, z * 0.68), (x * 0.74, 0.85, z * 0.74), (x * 0.46, 1.35, z * 0.46)], [0.085, 0.08, 0.055, 0.004], 8, 18)
    ring('gold', (0, 0.3, 0), 0.68, 0.035, seg=40)

    P('stand')          # Shop plinth, 0.95 tall
    loft('rock', [(0, 0.68, 0.68), (0.12, 0.68, 0.68), (0.2, 0.5, 0.5), (0.62, 0.42, 0.42), (0.78, 0.62, 0.62), (0.9, 0.64, 0.64)], 8, 16, angle=25)
    ring('gold', (0, 0.86, 0), 0.62, 0.05, seg=40)
    ball('cloth', (0, 0.93, 0), (0.5, 0.1, 0.5), 24, 8)
    for i in range(4):
        a = i * TAU / 4
        ball('gold', (math.sin(a) * 0.5, 0.92, math.cos(a) * 0.5), 0.05, 10, 6)

    P('basin')          # Healing spring, radius 2.6
    loft('rock', [(0, 2.75, 2.75), (0.18, 2.75, 2.75), (0.22, 2.6, 2.6), (0.4, 2.55, 2.55), (0.52, 2.68, 2.68), (0.56, 2.6, 2.6), (0.54, 2.34, 2.34), (0.34, 2.3, 2.3)], 64, 21, cap=(False, True), angle=30)
    ring('gold', (0, 0.55, 0), 2.5, 0.05, seg=90)
    loft('rock', [(0.3, 0.62, 0.62), (0.7, 0.34, 0.34), (1.2, 0.26, 0.26), (1.4, 0.62, 0.62), (1.52, 0.86, 0.86)], 32, 14, angle=40)
    ring('gold', (0, 1.52, 0), 0.86, 0.045, seg=48)
    gem('glow', (0, 2.1, 0), (0.24, 0.42, 0.24), seg=8)
    for i in range(8):
        a = i * TAU / 8
        place(box('rock', (0, 0, 0), (0.42, 0.5, 0.42), 0.05), (math.sin(a) * 2.62, 0.3, math.cos(a) * 2.62), (0, a, 0))
        gem('glow', (math.sin(a) * 2.62, 0.68, math.cos(a) * 2.62), (0.09, 0.15, 0.09))

    P('lamp')           # Corner lantern, light at 3.2
    base(0.42, 0, 0.42)
    tube('gold', [(0, 0.4, 0), (0, 1.6, 0), (0, 2.5, 0)], [0.1, 0.055, 0.07], 10, 12, up=(0, 0, 1))
    for y in (0.75, 1.6, 2.3):
        ring('gold', (0, y, 0), 0.08, 0.035, seg=20)
    for i in range(4):
        a = i * TAU / 4
        x, z = math.sin(a), math.cos(a)
        tube('gold', [(0, 2.45, 0), (x * 0.34, 2.6, z * 0.34), (x * 0.38, 3.1, z * 0.38), (x * 0.1, 3.72, z * 0.1)], [0.05, 0.045, 0.04, 0.02], 7, 18)
    gem('glow', (0, 3.1, 0), (0.22, 0.46, 0.22), seg=6)
    gem('gold', (0, 3.85, 0), (0.07, 0.22, 0.07))

    P('statue')         # Winged guardian resting on a sword, 4.6 tall
    base(0.95, 0, 0.8)
    def robe(u, v):
        a = u * TAU
        r = lerp(0.62, 0.27, v ** 0.6) + 0.045 * math.sin(a * 9) * (1 - v)
        return V((math.sin(a) * r, 0.78 + 1.75 * v, math.cos(a) * r * 0.8))
    put(grid(robe, 54, 12, True, (False, True)), 'rock', 0, 50)
    loft('rock', [(2.4, 0.27, 0.2), (2.8, 0.37, 0.27), (3.1, 0.38, 0.24), (3.24, 0.16, 0.14), (3.32, 0.11, 0.11)], 24, 12, 2.4)
    ball('rock', (0, 3.52, 0.05), (0.2, 0.25, 0.22), 20, 14)
    loft('rock', [(3.15, 0.33, 0.29, 0, -0.06), (3.45, 0.28, 0.29, 0, -0.04), (3.75, 0.2, 0.22, 0, -0.05), (3.86, 0.04, 0.05, 0, -0.08)], 26, 10, 2, 0.13, 0.87, 0.03)
    ring('gold', (0, 3.72, -0.05), 0.42, 0.025, (0.5, 0, 0), 44)
    for s in (-1, 1):
        tube('rock', [(s * 0.36, 3.05, 0), (s * 0.5, 2.7, 0.2), (s * 0.08, 2.42, 0.5)], [0.13, 0.12, 0.08], 12, 14)
        dome_y = place(ball('rock', (0, 0, 0), (0.2, 0.16, 0.2), 16, 8), (s * 0.4, 3.08, 0))
        for j in range(7):
            ang = 1.25 - j * 0.24
            l = 2.0 - j * 0.17
            tube('rock', [(s * 0.15, 2.95 - j * 0.05, -0.24), (s * (0.2 + math.cos(ang) * l * 0.55), 2.95 + math.sin(ang) * l * 0.6, -0.42), (s * (0.2 + math.cos(ang) * l * 0.95), 2.8 + math.sin(ang) * l * 0.85, -0.45)], [0.07, 0.16, 0.01], 8, 10, 0.3, up=(0, 0, 1))
    bm = blade('rock', [(0, 0.11, 0.035), (1.45, 0.09, 0.03), (1.65, 0.004, 0.004)])
    place(bm, (0, 2.35, 0.55), (math.pi / 2, 0, 0))
    tube('gold', [(-0.32, 2.36, 0.55), (0, 2.33, 0.55), (0.32, 2.36, 0.55)], [0.03, 0.05, 0.03], 8, 10)
    tube('rock', [(0, 2.33, 0.55), (0, 2.7, 0.55)], 0.04, 8, 4)
    gem('glow', (0, 2.77, 0.55), (0.08, 0.1, 0.08))

    P('isle')           # Distant floating island with ruins, radius about 1.4
    def ground(u, v):
        a = u * TAU
        w = 1 + 0.12 * math.sin(a * 3 + 1) + 0.07 * math.sin(a * 7)
        if v < 0.3:
            r, y = v / 0.3 * 1.4, 0.12 * (1 - (v / 0.3) ** 2)
        else:
            k = (v - 0.3) / 0.7
            r, y = 1.4 * (1 - k) ** 0.75 * (1 - 0.15 * math.sin(k * 9 + a * 5)), -1.9 * k ** 1.2
        return V((math.sin(a) * r * w, y, math.cos(a) * r * w))
    put(grid(ground, 40, 18, True), 'dark', 0, 35)
    ball('cloth', (0, 0.0, 0), (1.42, 0.17, 1.42), 26, 6, lambda p: V((p.x * (1 + 0.1 * math.sin(math.atan2(p.x, p.z) * 3 + 1)), max(p.y, -0.06), p.z * (1 + 0.1 * math.sin(math.atan2(p.x, p.z) * 3 + 1)))))
    for x, z, h in ((-0.6, -0.4, 1.5), (0.1, -0.7, 1.7), (0.7, -0.35, 0.8), (-0.8, 0.35, 0.55)):
        tube('rock', [(x, 0.05, z), (x, h, z)], [0.13, 0.11], 10, 3, up=(0, 0, 1))
        box('rock', (x, h, z), (0.34, 0.1, 0.34), 0.02)
    place(box('rock', (0, 0, 0), (1.0, 0.13, 0.3), 0.02), (-0.25, 1.68, -0.55), (0, 0.4, 0.17))
    for x, z, h in ((0.45, 0.35, 0.9), (0.62, 0.5, 0.55), (0.28, 0.55, 0.45)):
        gem('glow', (x, h * 0.4, z), (0.12, h * 0.62, 0.12))


def rig():
    return {k.split('__')[1]: (None, (0, 0, 0)) for k in PARTS if k.startswith('props__')}
