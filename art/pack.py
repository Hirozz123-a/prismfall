"""Packs art/build/*.npz into docs/models.bin: 'PFM1', header length, JSON header, then the arrays, each aligned to 4 bytes."""
import json, os, struct, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
MATS = ['body', 'steel', 'gold', 'cloth', 'cloth2', 'leather', 'skin', 'hair', 'eyew', 'iris', 'ink', 'glow', 'bone', 'rock', 'dark', 'glass', 'flesh', 'fur']
blob, head = bytearray(), {'mats': MATS, 'models': {}}


def put(a):
    at = len(blob)
    blob.extend(a.tobytes())
    blob.extend(b'\0' * (-len(blob) % 4))
    return at


for n in sys.argv[sys.argv.index('--') + 1:]:
    z = np.load(os.path.join(HERE, 'build', n + '.npz'))
    rig = json.loads(str(z['rig']))
    model = head['models'][n] = {}
    for p, (parent, at) in rig.items():
        e = model[p] = {'p': parent, 'at': at}
        if p + '.pos' not in z:
            continue
        pos, nor = z[p + '.pos'], z[p + '.nor']
        s = float(np.abs(pos).max()) or 1.0
        v = np.zeros((len(pos), 4), np.int16)
        v[:, :3] = np.round(pos / s * 32767)
        v[:, 3] = z[p + '.mat'].astype(np.int32) | (np.round(z[p + '.sway'] * 100).astype(np.int32) << 8)
        w = np.zeros((len(pos), 4), np.int8)
        w[:, :3] = np.round(nor * 127)
        w[:, 3] = np.round(z[p + '.ao'] * 127)
        idx, tm = z[p + '.idx'], z[p + '.tm']
        groups = [[int(m), int(np.argmax(tm == m)) * 3, int((tm == m).sum()) * 3] for m in np.unique(tm)]
        e.update(n=len(pos), s=round(s, 6), v=put(v), w=put(w), i=put(idx.astype(np.uint16 if len(pos) < 65536 else np.uint32)), c=len(idx), g=groups)
h = json.dumps(head, separators=(',', ':')).encode()
h += b' ' * (-len(h) % 4)
with open(os.path.join(HERE, '..', 'docs', 'models.bin'), 'wb') as f:
    f.write(b'PFM1' + struct.pack('<I', len(h)) + h + blob)
