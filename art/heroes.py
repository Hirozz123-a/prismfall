"""Four original heroes, one per weapon, sharing one rig.
Pivots: torso (0,.92,0) > head (0,.66,0) > pony; torso > arm (+-.235,.55,0) > fore (0,-.29,0) > weapon (0,-.33,.02); root > leg (+-.1,.9,0) > shin (0,-.42,0); torso > tail (0,.06,0)."""
import math, random
from lib import *


def face(style):
    def shape(p):
        y = p.y - 0.17
        if y < 0.02:
            t = min(1, (0.02 - y) / 0.2)
            p.x *= 1 - 0.52 * t ** 1.7
            p.z = p.z * (1 - 0.3 * t ** 1.6) + 0.03 * t
        return p
    skin = ball('skin', (0, 0.17, 0), (0.15, 0.18, 0.155), 28, 20, shape)
    tr = tree_of([skin])
    for s in (-1, 1):
        ex, ey, w, h = 0.062 * s, 0.135, 0.034, 0.041
        slim = 0.8 if style == 'hammer' else 1
        h *= slim
        el = lambda cx, cy, a, b, n=16: [(cx + math.sin(i * math.tau / n) * a, cy + math.cos(i * math.tau / n) * b) for i in range(n)]
        decal('eyew', tr, el(ex, ey, w, h), 0.002)
        decal('iris', tr, el(ex - s * 0.003, ey - 0.003, w * 0.84, h * 0.97), 0.004)
        decal('ink', tr, el(ex - s * 0.003, ey + 0.004, w * 0.42, h * 0.55), 0.0055)
        decal('eyew', tr, el(ex - s * 0.003 + 0.011, ey + 0.017, 0.008, 0.01, 8), 0.007, 1)
        decal('ink', tr, [(ex - s * w * 1.05, ey + h * 0.62), (ex - s * w * 0.5, ey + h * 1.12), (ex + s * w * 0.4, ey + h * 1.16), (ex + s * w * 1.35, ey + h * 0.5), (ex + s * w * 0.95, ey + h * 0.55), (ex, ey + h * 0.74)], 0.006, 2)
        tilt = 0.012 if style in ('blade', 'hammer') else 0.004
        decal('hair', tr, [(ex - s * 0.032, ey + 0.058 - tilt), (ex + s * 0.036, ey + 0.066 + tilt * 0.4), (ex + s * 0.036, ey + 0.072 + tilt * 0.4), (ex - s * 0.032, ey + 0.068 - tilt)], 0.005, 2)
        ball('skin', (s * 0.148, 0.135, -0.005), (0.016, 0.032, 0.022), 10, 8)
    decal('ink', tr, [(-0.016, 0.052), (0, 0.049), (0.016, 0.052), (0.013, 0.0545), (0, 0.052), (-0.013, 0.0545)], 0.003, 1)
    spike('skin', (0, 0.108, 0.143), (0, 0.092, 0.157), 0.008, seg=6)
    loft('skin', [(-0.09, 0.05, 0.048), (-0.02, 0.043, 0.042), (0.06, 0.045, 0.045, 0, 0.005)], 14)
    return tr


def lock(a, b, w, out, flat=0.42, mat='hair', up=(0, 1, 0)):
    a, b, o = V(a), V(b), V(out)
    tube(mat, [a, a.lerp(b, 0.38) + o, a.lerp(b, 0.72) + o * 0.75, b], [w * 0.7, w, w * 0.66, 0.002], 8, 9, flat, up=o.normalized() if o.length else up, angle=70)


def hair(style, seed):
    rnd = random.Random(seed)
    top = V((0, 0.2, -0.012))
    ball('hair', top, (0.162, 0.168, 0.168), 26, 16, lambda p: V((p.x, max(p.y, 0.13 + max(0, p.z + 0.02) * 1.1) if p.z > -0.02 else max(p.y, 0.09), p.z if p.y > 0.2 or p.z < 0.04 else min(p.z, 0.12))))
    # Locks follow the skull from the crown and lift at the tips, so the shape reads from above.
    spiky = style in ('blade', 'hammer')

    def on(a, lat, k):
        return top + V((math.sin(a) * math.cos(lat) * 0.165, math.sin(lat) * 0.17, math.cos(a) * math.cos(lat) * 0.168)) * k
    rows = ((6, 1.45, 0.6, 0.058), (10, 1.1, 0.12, 0.062), (13, 0.62, -0.42, 0.06))
    for r, (n, l0, l1, w) in enumerate(rows):
        if style == 'staff' and r == 0:
            continue
        for i in range(n):
            a = (i + 0.5 * (r % 2)) / n * math.tau + rnd.uniform(-0.1, 0.1)
            front = math.cos(a)
            if (r == 2 and front > 0.3) or (r == 1 and front > 0.75):
                continue
            tw = rnd.uniform(-0.16, 0.16)
            end = l1 + rnd.uniform(-0.1, 0.1) - (0.25 if r == 2 and not spiky else 0)
            flick = (1.42 if style == 'blade' else 1.36) + rnd.uniform(-0.05, 0.1) if spiky else 1.16 + rnd.uniform(0, 0.05)
            if style == 'hammer':
                end += 0.45
            pts = [on(a, l0, 0.98), on(a + tw * 0.3, lerp(l0, end, 0.4), 1.09), on(a + tw * 0.7, lerp(l0, end, 0.75), 1.16 if spiky else 1.12), on(a + tw, end, flick)]
            q = w * rnd.uniform(0.9, 1.12)
            tube('hair', pts, [q * 0.6, q, q * 0.78, 0.002], 8, 9, 0.42, up=on(a, l0, 1) - top, angle=70)
    # Fringe
    bangs = {'blade': (-0.1, -0.055, -0.012, 0.03, 0.075, 0.112), 'bow': (-0.115, -0.08, -0.035, 0.04, 0.085, 0.118), 'staff': (-0.1, -0.062, -0.022, 0.022, 0.062, 0.1), 'hammer': (-0.09, -0.03, 0.035, 0.095)}[style]
    for i, x in enumerate(bangs):
        depth = {'blade': 0.115 + 0.03 * abs(math.sin(i * 2.1)), 'bow': 0.125 + 0.05 * abs(x) * 8, 'staff': 0.128, 'hammer': 0.075}[style]
        lean = {'blade': 0.03, 'bow': 0.035 if x > 0 else -0.02, 'staff': 0.0, 'hammer': 0.02}[style]
        lock((x * 0.45, 0.352, 0.075), (x * 1.12 + lean, 0.33 - depth, 0.168 - abs(x) * 0.42), 0.038, (x * 0.3, 0.012, 0.062), 0.4)
    for s in (-1, 1):  # Side locks frame the face.
        ln = {'blade': 0.19, 'bow': 0.24, 'staff': 0.3, 'hammer': 0.1}[style]
        lock((s * 0.1, 0.3, 0.06), (s * 0.145, 0.26 - ln, 0.085), 0.034, (s * 0.055, 0, 0.02), 0.5)
    if style == 'blade':  # One rebellious tuft and long back hair.
        lock((0.0, 0.36, 0.01), (0.09, 0.455, 0.07), 0.02, (0.0, 0.05, 0.0), 0.5)
        for i in range(7):
            x = (i - 3) / 3
            lock((x * 0.1, 0.16, -0.13), (x * 0.17, -0.1 - 0.05 * math.cos(x * 1.6) + rnd.uniform(-0.03, 0.03), -0.21 + 0.05 * abs(x)), 0.05, (x * 0.03, 0, -0.05), 0.5)


def pony(style):
    if style == 'bow':
        ball('gold', (0, 0, 0.005), (0.036, 0.036, 0.03), 12, 8)
        for i, (x, l) in enumerate(((0, 0.62), (-0.06, 0.52), (0.06, 0.54), (-0.03, 0.44), (0.035, 0.42))):
            tube('hair', [(0, 0, 0), (x * 0.8, 0.02, -0.13), (x * 1.3, -l * 0.45, -0.19), (x * 0.6, -l, -0.13)], [0.026, 0.055, 0.05, 0.003], 8, 14, 0.6)
    elif style == 'staff':
        for s in (-1, 1):
            ball('gold', (s * 0.15, 0.08, 0), (0.03, 0.03, 0.03), 12, 8)
            for x, l in ((0, 0.78), (0.045, 0.64), (-0.035, 0.6)):
                tube('hair', [(s * 0.15, 0.08, 0), (s * (0.25 + x), 0.05, -0.03), (s * (0.27 + x * 1.5), -l * 0.45, -0.06), (s * (0.2 + x), -l, -0.03)], [0.024, 0.05, 0.05, 0.003], 8, 14, 0.62)


def torso(style):
    girl = style in ('bow', 'staff')
    hip, waist, chest = (0.142, 0.098, 0.148) if girl else (0.14, 0.13, 0.182)
    if style == 'hammer':
        hip, waist, chest = 0.155, 0.165, 0.215
    secs = [(-0.08, hip, 0.108), (0.05, waist, 0.088), (0.22, chest * 0.88, 0.108), (0.38, chest, 0.122), (0.5, chest * 0.92, 0.1), (0.575, 0.078, 0.062), (0.62, 0.052, 0.05)]
    bust = (lambda p, u, v: p + V((0, 0, 0.032 * math.exp(-((p.y - 0.36) / 0.07) ** 2) * max(0, p.z) / 0.1 * (0.75 + 0.25 * math.cos(p.x * 38))))) if girl else None
    loft('body', secs, 24, 24, 2.3, fn=bust)
    g = lambda k, y0, y1: [(y, rx * k + 0.004, rz * k + 0.004, cx, cz) for y, rx, rz, cx, cz in ((lerp(y0, y1, i / 6), *curve([(q[0], (q[1], q[2], 0, 0)) for q in secs], lerp(y0, y1, i / 6))) for i in range(7))]
    if style == 'blade':
        loft('cloth2', g(1.1, 0.02, 0.56), 26, 16, 2.3, 0.085, 0.915, 0.012)                       # Open white coat
        for s in (-1, 1):
            tube('glow', [(s * 0.075, 0.03, 0.1), (s * 0.088, 0.25, 0.121), (s * 0.085, 0.42, 0.129), (s * 0.05, 0.545, 0.09)], 0.0065, 6, 14)
            plate('cloth', [(0, 0), (0.075, 0.03), (0.1, 0.13), (0.04, 0.2), (-0.01, 0.14)], 0.014, (s * 0.02, 0.46, 0.1), (-0.35, s * 0.35, -s * 0.15), 0.004)
        loft('steel', [(0.24, 0.128, 0.102, 0, 0.012), (0.33, 0.142, 0.116, 0, 0.014), (0.44, 0.135, 0.108, 0, 0.01)], 14, 8, 2.4, -0.1, 0.1, 0.012)
        gem('glow', (0, 0.36, 0.142), (0.026, 0.042, 0.016))
    if style == 'bow':
        loft('cloth', g(1.09, 0.04, 0.47), 26, 14, 2.3, thick=0.0, cap=(False, False), fn=lambda p, u, v: bust(p, u, v))
        loft('leather', g(1.16, 0.03, 0.2), 26, 8, 2.3, 0.04, 0.96, 0.012)
        for y in (0.06, 0.11, 0.16):
            tube('gold', [(-0.032, y, 0.108), (0, y + 0.012, 0.114), (0.032, y, 0.108)], 0.005, 6)
        tube('leather', [(0.15, 0.5, 0.05), (0.03, 0.36, 0.165), (-0.12, 0.14, 0.085)], [0.018, 0.02, 0.018], 8, 14, 0.45)
        tube('leather', [(-0.12, 0.14, 0.05), (-0.03, 0.25, -0.13), (0.14, 0.5, -0.05)], [0.018, 0.02, 0.018], 8, 14, 0.45)
        place(loft('leather', [(-0.24, 0.045, 0.036), (0.2, 0.06, 0.048)], 12, 6, 2.4), (-0.03, 0.34, -0.17), (0, 0, 0.42))
        for i in range(5):
            a = (i - 2) * 0.022
            place(tube('steel', [(a, 0.18, 0), (a, 0.34, 0)], 0.004, 5), (-0.03, 0.34, -0.17), (0, 0, 0.42))
            place(plate('glow', [(-0.013, 0), (0, 0.075), (0.013, 0)], 0.004, (a, 0.27, 0), bevel=0), (-0.03, 0.34, -0.17), (0, 0, 0.42))
    if style == 'staff':
        loft('cloth2', g(1.08, 0.05, 0.55), 26, 14, 2.3, cap=(False, False), fn=lambda p, u, v: bust(p, u, v))
        loft('cloth', g(1.15, 0.02, 0.27), 26, 10, 2.3, 0.0, 1.0, 0.0, (False, False))
        loft('cloth', [(0.36, 0.232, 0.17, 0, -0.005), (0.44, 0.21, 0.15), (0.53, 0.13, 0.1), (0.585, 0.075, 0.068)], 30, 10, 2.1, 0.045, 0.955, 0.012)    # Capelet
        loft('gold', [(0.352, 0.236, 0.174, 0, -0.005), (0.368, 0.236, 0.172, 0, -0.005)], 30, 2, 2.1, 0.045, 0.955, 0.016)
        gem('glow', (0, 0.5, 0.125), (0.03, 0.042, 0.018))
        for s in (-1, 1):
            plate('cloth', [(0, 0), (s * 0.085, 0.045), (s * 0.095, -0.03)], 0.016, (s * 0.01, 0.485, 0.128), (-0.2, 0, 0), 0.005)
    if style == 'hammer':
        loft('steel', g(1.13, 0.1, 0.53), 28, 14, 2.6, cap=(False, False), fn=lambda p, u, v: p + V((0, 0, 0.022 * math.exp(-(p.x / 0.05) ** 2) if p.z > 0 else 0)))
        for y, k in ((0.1, 1.17), (0.165, 1.16), (0.52, 0.96)):
            s0 = g(k, y, y + 0.02)
            loft('gold', s0, 28, 2, 2.6, cap=(False, False), thick=0.008)
        gem('glow', (0, 0.37, 0.17), (0.045, 0.06, 0.026))
        ring('gold', (0, 0.37, 0.157), 0.055, 0.009, (math.pi / 2, 0, 0), 24, 6)
        loft('steel', [(0.52, 0.13, 0.115), (0.6, 0.12, 0.112), (0.655, 0.135, 0.128)], 26, 6, 2.2, 0.09, 0.91, 0.014)
        loft('gold', [(0.65, 0.135, 0.128), (0.664, 0.138, 0.131)], 26, 1, 2.2, 0.09, 0.91, 0.018)
    # Belt
    loft('leather', g(1.17 if style != 'hammer' else 1.12, -0.005, 0.045), 26, 3, 2.3, cap=(False, False), thick=0.012)
    box('gold', (0, 0.02, 0.116), (0.062, 0.052, 0.018), 0.007)
    gem('glow', (0, 0.02, 0.127), (0.014, 0.018, 0.008))
    for s in (-1, 1):
        box('leather', (s * 0.165, -0.02, 0.05), (0.035, 0.075, 0.06), 0.01, (0, s * 0.25, 0))


def pauldron(s, style):
    """Shoulder armour, in arm space so it moves with the arm."""
    def shell(mat, c, r, tilt, lo=0.08, th=0.012, seg=20):
        bm = grid(lambda u, v: V((math.cos(v * 1.45) * math.sin(u * math.tau) * r[0], math.sin(v * 1.45) * r[1] + lo * 0, math.cos(v * 1.45) * math.cos(u * math.tau) * r[2])), seg, 7, True, (False, False), th)
        return place(put(bm, mat), c, (0, 0, tilt))
    if style == 'blade' and s > 0:   # One bold shoulder guard, on the sword arm.
        for i in range(3):
            shell('steel', (0.02 + i * 0.024, 0.04 - i * 0.048, 0), (0.115 - i * 0.008, 0.075, 0.12 - i * 0.008), -0.5 - i * 0.2)
            t = -0.5 - i * 0.2
            ring('gold', (0.02 + i * 0.024, 0.04 - i * 0.048, 0), 0.116 - i * 0.008, 0.006, (0, 0, t), 28, 6)
        spike('steel', (0.07, 0.09, 0), (0.2, 0.2, -0.03), 0.03, (0.0, 0.02, 0), 6, 0.6)
        gem('glow', (0.085, 0.075, 0.07), (0.02, 0.026, 0.014), (0.6, 0, -0.5))
    elif style == 'hammer':
        for i in range(4):
            shell('steel', (s * (0.03 + i * 0.03), 0.075 - i * 0.055, 0), (0.15 - i * 0.012, 0.1, 0.16 - i * 0.012), -s * (0.4 + i * 0.2), th=0.018)
            ring('gold', (s * (0.03 + i * 0.03), 0.075 - i * 0.055, 0), 0.153 - i * 0.012, 0.008, (0, 0, -s * (0.4 + i * 0.2)), 30, 6)
        for z in (-0.07, 0.0, 0.07):
            spike('glow', (s * 0.06, 0.15, z), (s * 0.13, 0.29 - abs(z), z * 1.5), 0.024, seg=6)
    elif style == 'blade':
        shell('cloth2', (s * 0.012, 0.012, 0), (0.078, 0.062, 0.078), -s * 0.5)
    elif style == 'bow' and s < 0:
        shell('leather', (s * 0.02, 0.02, 0), (0.09, 0.07, 0.095), -s * 0.5)
        ring('gold', (s * 0.02, 0.02, 0), 0.092, 0.006, (0, 0, -s * 0.5), 24, 6)


def arm(style, s):
    girl = style in ('bow', 'staff')
    k = 0.86 if girl else 1.25 if style == 'hammer' else 1
    sleeve = {'blade': 'cloth2', 'bow': 'skin', 'staff': 'cloth2', 'hammer': 'body'}[style]
    loft(sleeve, [(-0.3, 0.036 * k, 0.038 * k), (-0.2, 0.043 * k, 0.045 * k), (-0.09, 0.05 * k, 0.052 * k), (0, 0.062 * k, 0.062 * k), (0.045, 0.045 * k, 0.05 * k), (0.066, 0.016 * k, 0.02 * k)], 16, 12)
    if style == 'bow':
        loft('cloth', [(-0.12, 0.056, 0.058), (-0.04, 0.06, 0.062), (0.03, 0.05, 0.054)], 16, 5, cap=(False, False), thick=0.008)
    if style == 'staff':
        loft('cloth', [(-0.1, 0.066, 0.068), (-0.03, 0.074, 0.076), (0.04, 0.05, 0.055)], 18, 6)


def hand(k=1.0, mat='skin'):
    ball(mat, (0, -0.315, 0.004), (0.031 * k, 0.04 * k, 0.036 * k), 14, 10)
    for i in range(4):  # Curled around a grip that points forward.
        x = (i - 1.5) * 0.0
        z = (i - 1.5) * 0.0165 * k
        tube(mat, [(0.026 * k + x, -0.325, z), (0.036 * k, -0.352, z), (0.008 * k, -0.368, z), (-0.016 * k, -0.352, z)], [0.0095 * k, 0.0098 * k, 0.009 * k, 0.0075 * k], 6, 8)
    tube(mat, [(-0.02 * k, -0.3, 0.024), (-0.034 * k, -0.33, 0.03), (-0.012 * k, -0.355, 0.03)], [0.011 * k, 0.0105 * k, 0.008 * k], 6, 6)


def fore(style, s):
    girl = style in ('bow', 'staff')
    k = 0.86 if girl else 1.3 if style == 'hammer' else 1
    base = {'blade': 'cloth2', 'bow': 'skin', 'staff': 'cloth2', 'hammer': 'body'}[style]
    loft(base, [(-0.29, 0.026 * k, 0.029 * k), (-0.15, 0.036 * k, 0.038 * k), (-0.04, 0.041 * k, 0.043 * k), (0.02, 0.034 * k, 0.036 * k)], 16, 9)
    if style == 'blade':
        loft('body', [(-0.285, 0.034, 0.037), (-0.2, 0.045, 0.047), (-0.13, 0.053, 0.055)], 16, 6, thick=0.008, cap=(False, False))
        plate('steel', [(-0.026, -0.08), (0.026, -0.08), (0.036, 0.05), (0, 0.095), (-0.036, 0.05)], 0.014, (s * 0.047, -0.195, 0), (0, math.pi / 2, 0), 0.005)
        ring('glow', (0, -0.135, 0), 0.056, 0.0045, seg=24, sides=6)
        hand(1, 'body')
    elif style == 'bow':
        loft('leather', [(-0.285, 0.031, 0.034), (-0.17, 0.042, 0.044), (-0.09, 0.047, 0.049)], 16, 6, thick=0.008, cap=(False, False))
        for y in (-0.24, -0.18, -0.12):
            ring('gold', (0, y, 0), 0.041 + (y + 0.24) * 0.07, 0.0035, seg=20, sides=5)
        hand(0.86, 'leather')
    elif style == 'staff':   # Bell sleeve
        loft('cloth2', [(-0.27, 0.105, 0.11, 0, -0.01), (-0.18, 0.076, 0.08), (-0.08, 0.05, 0.052), (0.0, 0.042, 0.044)], 22, 9, thick=0.006, cap=(False, False))
        loft('cloth', [(-0.283, 0.112, 0.117, 0, -0.012), (-0.25, 0.1, 0.105, 0, -0.008)], 22, 2, thick=0.009, cap=(False, False))
        hand(0.84)
    else:
        loft('steel', [(-0.29, 0.052, 0.056), (-0.2, 0.07, 0.074), (-0.1, 0.083, 0.087), (-0.04, 0.095, 0.099)], 20, 8, 2.6, thick=0.012, cap=(False, False))
        for y, r in ((-0.045, 0.1), (-0.27, 0.058)):
            ring('gold', (0, y, 0), r, 0.008, seg=26, sides=6)
        spike('steel', (s * 0.08, -0.08, 0), (s * 0.15, 0.04, 0), 0.03, seg=6, flat=0.5)
        hand(1.45, 'steel')


def leg(style, s):
    girl = style in ('bow', 'staff')
    k = 0.96 if girl else 1.25 if style == 'hammer' else 1.04
    loft('skin' if style == 'staff' else 'body', [(-0.43, 0.045 * k, 0.048 * k), (-0.3, 0.056 * k, 0.06 * k), (-0.12, 0.072 * k, 0.076 * k), (0.02, 0.078 * k, 0.085 * k)], 18, 10)
    if style == 'hammer':
        loft('steel', [(-0.36, 0.076, 0.082), (-0.2, 0.09, 0.098), (-0.06, 0.106, 0.112)], 20, 7, 2.4, thick=0.012, cap=(False, False))
    if style == 'bow':
        ring('leather', (0, -0.24, 0), 0.064, 0.009, seg=22, sides=6)
        loft('cloth', [(-0.16, 0.085, 0.09), (-0.05, 0.088, 0.096), (0.03, 0.08, 0.09)], 18, 5, thick=0.006, cap=(False, False))


def shin(style, s):
    girl = style in ('bow', 'staff')
    k = 0.92 if girl else 1.3 if style == 'hammer' else 1.04
    mat = {'blade': 'body', 'bow': 'leather', 'staff': 'leather', 'hammer': 'steel'}[style]
    loft(mat, [(-0.42, 0.04 * k, 0.046 * k), (-0.3, 0.043 * k, 0.05 * k), (-0.15, 0.054 * k, 0.062 * k, 0, -0.008), (-0.03, 0.054 * k, 0.058 * k), (0.03, 0.045 * k, 0.05 * k)], 18, 12)
    # Boot: heel, sole and toe
    ball(mat, (0, -0.425, 0.045), (0.047 * k, 0.048 * k, 0.108 * k), 18, 10, lambda p: V((p.x, max(p.y, -0.468), p.z)))
    loft('dark', [(-0.482, 0.041 * k, 0.1 * k, 0, 0.045), (-0.462, 0.043 * k, 0.103 * k, 0, 0.045)], 20, 1, 2.3)
    trim = 'steel' if style != 'hammer' else 'gold'
    plate(trim, [(-0.034 * k, -0.17), (0.034 * k, -0.17), (0.046 * k, 0.02), (0, 0.085), (-0.046 * k, 0.02)], 0.016, (0, -0.1, 0.056 * k), (0.06, 0, 0), 0.006)
    ring('gold', (0, 0.0 if style != 'staff' else -0.02, 0), 0.056 * k, 0.007, seg=22, sides=6)
    gem('glow', (0, 0.02, 0.07 * k), (0.014, 0.02, 0.009))


def tail(style):
    """Coat tails, skirt or cape. Hangs down from y=0; the game bends it by depth."""
    def skirt(mat, y1, r0, r1, a0, a1, waves, amp, thick=0.01, seg=36, rows=12, rag=0.0, flat=0.8):
        def f(u, v):
            a = (a0 + (a1 - a0) * u) * math.tau
            r = lerp(r0, r1, v ** 0.85) + math.sin(a * waves) * amp * v
            y = y1 * v * (1 + rag * abs(math.sin(a * waves * 0.5 + 0.6)))
            return V((math.sin(a) * r, y, math.cos(a) * r * lerp(flat, 0.95, v)))
        return put(grid(f, seg, rows, a0 == 0 and a1 == 1, (False, False), thick), mat, 0, 50)
    if style == 'blade':
        skirt('cloth2', -0.72, 0.152, 0.31, 0.13, 0.49, 9, 0.012, rag=0.05, seg=24)
        skirt('cloth2', -0.72, 0.152, 0.31, 0.51, 0.87, 9, 0.012, rag=0.05, seg=24)
        skirt('cloth', -0.68, 0.146, 0.29, 0.13, 0.87, 9, 0.012, seg=40)
        for a0, a1 in ((0.13, 0.49), (0.51, 0.87)):   # Glowing hem
            pts = []
            for i in range(9):
                a = lerp(a0, a1, i / 8) * math.tau
                pts.append((math.sin(a) * 0.314, -0.7 * (1 + 0.05 * abs(math.sin(a * 4.5 + 0.6))), math.cos(a) * 0.3))
            tube('glow', pts, 0.006, 5, 24)
    elif style == 'bow':
        skirt('cloth', -0.24, 0.142, 0.235, 0.0, 1.0, 10, 0.014)
        skirt('cloth2', -0.27, 0.136, 0.222, 0.0, 1.0, 10, 0.012, thick=0.006)
        skirt('cloth', -0.62, 0.15, 0.26, 0.36, 0.64, 8, 0.012, rag=0.12, seg=18)
    elif style == 'staff':
        skirt('cloth2', -0.36, 0.146, 0.3, 0.0, 1.0, 11, 0.02, thick=0.007, seg=60)
        skirt('cloth', -0.7, 0.155, 0.38, 0.1, 0.9, 10, 0.02, rag=0.05, seg=50)
        ring('gold', (0, -0.005, 0), 0.15, 0.007, seg=36, sides=6)
    else:
        for i, a in enumerate((-1.9, -0.95, 0, 0.95, 1.9)):
            for j in range(3):
                place(plate('steel', [(-0.075, 0), (0.075, 0), (0.088, -0.12), (0, -0.155), (-0.088, -0.12)], 0.016, (0, -j * 0.095, 0.142 + j * 0.03), (-0.26, 0, 0), 0.006), (0, 0, 0), (0, a, 0))
            place(plate('gold', [(-0.02, 0), (0.02, 0), (0, -0.07)], 0.02, (0, -0.25, 0.225), (-0.26, 0, 0), 0.004), (0, 0, 0), (0, a, 0))
        skirt('cloth', -0.78, 0.13, 0.3, 0.33, 0.67, 7, 0.02, rag=0.08, seg=22)


def cape(style):
    """Hangs from the shoulders behind the back."""
    def f(w0, w1, h, rag):
        return lambda u, v: V(((u - 0.5) * 2 * lerp(w0, w1, v), -h * v * (1 + rag * abs(math.sin(u * 11))), -0.035 * math.cos((u - 0.5) * 3.0) - 0.02 * math.sin(u * 25) * v - 0.04 * v))
    if style == 'hammer':
        put(grid(f(0.2, 0.36, 1.12, 0.06), 26, 16, thick=0.012), 'cloth', 0, 50)
        tube('gold', [(-0.2, 0.0, -0.01), (0, 0.012, -0.05), (0.2, 0.0, -0.01)], 0.016, 8, 12)
    elif style == 'bow':
        put(grid(f(0.12, 0.25, 0.5, 0.16), 20, 10, thick=0.01), 'cloth', 0, 50)
    elif style == 'blade':   # Two scarf ends in the player's colour
        for s in (-1, 1):
            put(grid(lambda u, v, s=s: V((s * (0.04 + 0.1 * v) + (u - 0.5) * lerp(0.05, 0.1, v), -0.62 * v - 0.05 * abs(u - 0.5) * v, -0.02 - 0.07 * v + 0.01 * math.sin(v * 9 + s))), 5, 14, thick=0.01), 'cloth', 0, 50)


def scarf():
    def f(u, v):
        a, b = u * math.tau, v * math.tau
        r = 0.088 + 0.03 * math.cos(b) + 0.006 * math.sin(a * 5)
        return V((math.sin(a) * r * 1.12, 0.585 + 0.034 * math.sin(b) + 0.012 * math.cos(a), math.cos(a) * r))
    put(grid(f, 28, 10, True), 'cloth', 0, 60)


def hat():
    """Wide hat for the staff hero; reads well from above."""
    def brim(u, v):
        a, r = u * math.tau, lerp(0.15, 0.36, v)
        return V((math.sin(a) * r, 0.285 + 0.03 * math.sin(a * 2 + 0.7) * v - 0.03 * v * v + 0.05 * v ** 3, -0.03 + math.cos(a) * r))
    put(grid(brim, 44, 7, True, thick=0.012), 'cloth', 0, 50)
    ring('gold', (0, 0.3, -0.03), 0.36, 0.0075, (0, 0, 0), 44, 6)
    tube('cloth', [(0, 0.27, -0.03), (0, 0.4, -0.04), (0.02, 0.53, -0.08), (0.09, 0.62, -0.16), (0.18, 0.6, -0.24)], [0.168, 0.135, 0.085, 0.045, 0.012], 24, 22, up=(1, 0, 0))
    loft('cloth2', [(0.295, 0.168, 0.168, 0, -0.03), (0.345, 0.156, 0.156, 0, -0.032)], 30, 3, cap=(False, False), thick=0.012)
    gem('glow', (0.0, 0.33, 0.138), (0.028, 0.034, 0.016))
    gem('glow', (0.185, 0.575, -0.245), (0.028, 0.045, 0.028))


def weapon(style):
    if style == 'blade':
        L = 1.28
        blade('steel', [(0.12, 0.05, 0.013), (0.2, 0.06, 0.015), (0.5, 0.05, 0.014), (0.95, 0.052, 0.012), (1.14, 0.045, 0.01), (L + 0.12, 0.002, 0.002)])
        blade('glow', [(0.17, 0.012, 0.0185), (0.3, 0.016, 0.0195), (0.8, 0.013, 0.017), (1.05, 0.004, 0.013)])
        tube('body', [(0, 0, -0.17), (0, 0, 0.09)], [0.0165, 0.0165], 10, 8, up=(0, 1, 0))
        for i in range(7):
            ring('gold', (0, 0, -0.15 + i * 0.035), 0.017, 0.0032, (math.pi / 2, 0, 0.25), 14, 5)
        for s in (-1, 1):   # Swept guard like a pair of wings
            tube('gold', [(0, 0, 0.1), (s * 0.08, 0, 0.09), (s * 0.15, 0, 0.13), (s * 0.19, 0, 0.23)], [0.03, 0.026, 0.017, 0.002], 8, 14, 0.62, up=(0, 1, 0))
            tube('gold', [(s * 0.02, 0, 0.1), (s * 0.09, 0, 0.055), (s * 0.13, 0, 0.0)], [0.018, 0.013, 0.002], 7, 10, 0.6, up=(0, 1, 0))
        gem('glow', (0, 0, 0.115), (0.03, 0.026, 0.036))
        gem('gold', (0, 0, -0.195), (0.026, 0.026, 0.034))
    elif style == 'bow':
        for s in (-1, 1):   # Limbs run along z, belly toward -y
            tube('steel', [(0, 0, 0), (0, -0.05, s * 0.2), (0, 0.02, s * 0.45), (0, 0.13, s * 0.62), (0, 0.1, s * 0.76)], [0.024, 0.03, 0.022, 0.013, 0.003], 8, 26, 0.6, up=(1, 0, 0))
            tube('gold', [(0, -0.03, s * 0.09), (0, -0.115, s * 0.26), (0, -0.09, s * 0.43)], [0.018, 0.016, 0.002], 7, 14, 0.5, up=(1, 0, 0))
            gem('glow', (0, -0.05, s * 0.2), (0.022, 0.02, 0.04))
            tube('glow', [(0, 0.125, s * 0.64), (0, 0.13, 0)], 0.0035, 5, 4)
        tube('leather', [(0, 0, -0.08), (0, 0, 0.08)], 0.024, 10, 4, up=(0, 1, 0))
        tube('steel', [(0, 0.14, 0), (0, -0.4, 0)], 0.007, 6, 4)
        gem('glow', (0, -0.46, 0), (0.024, 0.09, 0.024))
    elif style == 'staff':
        tube('body', [(0, 0, -0.62), (0, 0, 0.1), (0, 0, 0.82)], [0.014, 0.019, 0.022], 10, 16, up=(0, 1, 0))
        for z in (-0.6, -0.12, 0.12, 0.5, 0.78):
            ring('gold', (0, 0, z), 0.021, 0.0075, (math.pi / 2, 0, 0), 16, 6)
        for i in range(4):
            a = i * math.pi / 2 + math.pi / 4
            x, y = math.cos(a), math.sin(a)
            tube('gold', [(0, 0, 0.78), (x * 0.12, y * 0.12, 0.86), (x * 0.15, y * 0.15, 1.02), (x * 0.05, y * 0.05, 1.2)], [0.017, 0.019, 0.014, 0.002], 7, 16)
        gem('glow', (0, 0, 1.02), (0.075, 0.13, 0.075), (math.pi / 2, 0, 0), 8)
        ring('gold', (0, 0, 1.02), 0.2, 0.0085, (math.pi / 2, 0, 0), 40, 6)
        for i in range(8):
            a = i * math.pi / 4
            spike('glow', (math.cos(a) * 0.2, math.sin(a) * 0.2, 1.02), (math.cos(a) * 0.275, math.sin(a) * 0.275, 1.02), 0.014, seg=5)
    else:
        tube('leather', [(0, 0, -0.4), (0, 0, 0.75)], 0.024, 10, 10, up=(0, 1, 0))
        for z in (-0.4, -0.2, 0.3, 0.62):
            ring('gold', (0, 0, z), 0.027, 0.009, (math.pi / 2, 0, 0), 16, 6)
        gem('gold', (0, 0, -0.45), (0.035, 0.035, 0.045))
        box('steel', (0, 0, 0.92), (0.24, 0.44, 0.27), 0.035)
        for s in (-1, 1):
            place(box('steel', (0, 0, 0), (0.3, 0.12, 0.33), 0.03, taper=0.82), (0, s * 0.265, 0.92), (0 if s > 0 else math.pi, 0, 0))
            box('gold', (0, s * 0.2, 0.92), (0.262, 0.032, 0.292), 0.008)
            place(gem('glow', (0, 0, 0), (0.085, 0.06, 0.085), seg=8), (0, s * 0.325, 0.92))
            for z in (-1, 1):
                spike('steel', (s * 0.1, 0, 0.92 + z * 0.1), (s * 0.24, 0, 0.92 + z * 0.17), 0.03, seg=6)
            gem('glow', (s * 0.122, 0, 0.92), (0.022, 0.085, 0.055))


def heroes():
    for st, seed in (('blade', 3), ('bow', 8), ('staff', 5), ('hammer', 11)):
        P = lambda n: part('hero_%s__%s' % (st, n))
        P('head'); face(st); hair(st, seed)
        if st == 'staff':
            hat()
        if st in ('bow', 'staff'):
            P('pony'); pony(st)
        P('torso'); torso(st)
        if st in ('blade', 'bow'):
            scarf()
        for s, n in ((-1, 'L'), (1, 'R')):
            P('arm' + n); arm(st, s)
            P('fore' + n); fore(st, s)
            P('leg' + n); leg(st, s)
            if st == 'hammer' or st == 'blade' or (st == 'bow' and s < 0):
                P('pad' + n); pauldron(s, st)
            P('shin' + n); shin(st, s)
        P('tail'); tail(st)
        if st != 'staff':
            P('cape'); cape(st)
        P('weapon'); weapon(st)


# Where each part hangs, for previews and for the game.
RIG = {'torso': (None, (0, 0.92, 0)), 'head': ('torso', (0, 0.66, 0)), 'armL': ('torso', (-0.235, 0.52, 0)), 'armR': ('torso', (0.235, 0.52, 0)), 'padL': ('torso', (-0.235, 0.52, 0)), 'padR': ('torso', (0.235, 0.52, 0)), 'foreL': ('armL', (0, -0.29, 0)), 'foreR': ('armR', (0, -0.29, 0)),
       'legL': (None, (-0.095, 0.9, 0)), 'legR': (None, (0.095, 0.9, 0)), 'shinL': ('legL', (0, -0.42, 0)), 'shinR': ('legR', (0, -0.42, 0)), 'tail': ('torso', (0, 0.03, 0)), 'cape': ('torso', (0, 0.56, -0.1)), 'pony': ('head', (0, 0.27, -0.16)), 'weapon': ('foreR', (0, -0.345, 0))}


def rig(style):
    x = {'blade': 0.218, 'bow': 0.176, 'staff': 0.178, 'hammer': 0.262}[style]
    r = dict(RIG)
    for s, n in ((-1, 'L'), (1, 'R')):
        r['arm' + n] = ('torso', (s * x, 0.5, 0))
        r['pad' + n] = ('torso', (s * x, 0.5, 0))
        r['leg' + n] = (None, (s * (0.125 if style == 'hammer' else 0.09), 0.9, 0))
    if style == 'bow':
        r['pony'] = ('head', (0, 0.27, -0.165))
    if style == 'staff':
        r['pony'] = ('head', (0, 0.1, -0.02))
    return r
