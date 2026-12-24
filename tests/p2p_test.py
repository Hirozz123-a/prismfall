"""Direct browser rooms (docs/js/p2p.js).  python p2p_test.py <browser profile folder> [site address]
Needs a static copy of docs/, such as: python -m http.server 8790 --directory <this project>"""
import os, sys
from cdp import Browser

base = sys.argv[2] if len(sys.argv) > 2 else "http://127.0.0.1:8790/docs"
b = Browser(sys.argv[1], int(os.environ.get("CDP_PORT", 9446)), "800,600")
bad = 0
try:
    p = b.page()
    p.go(base + "/tests.html", 2)
    r = p.js("""
const {P2P} = await import(new URL('js/p2p.js', location.href)), out = [], ok = (c, m) => out.push([!!c, m]);
const wait = async (f, s = 15) => { const e = Date.now() + s * 1000; while (!f() && Date.now() < e) await new Promise(r => setTimeout(r, 50)); return f(); };
const got = [], ev = [], mk = n => { const x = { got: [], end: null }; x.net = new P2P({ msg: d => x.got.push(d), end: w => { x.end = w; } }); return x; };
const h = new P2P({ msg: (d, from) => got.push([from, d]), peer: id => ev.push('+' + id), left: id => ev.push('-' + id) });
await h.create(); ok(/^[A-Z2-9]{5}$/.test(h.code), 'room created ' + h.code);
const g = [mk(), mk(), mk()]; for (const x of g) await x.net.join(h.code);
ok(g.map(x => x.net.id).join() === 'p1,p2,p3', 'three guests join');
const full = await mk().net.join(h.code).then(() => 'joined', e => e.message); ok(full === 'roomfull', 'fifth player refused: ' + full);
const none = await mk().net.join('ZZZZZ').then(() => 'joined', e => e.message); ok(none === 'noroom', 'unknown code: ' + none);
g[0].net.send({ a: 'ไทย' }); ok(await wait(() => got.length) && got[0][0] === 'p1' && got[0][1].a === 'ไทย', 'guest to host');
const big = 'ก'.repeat(200000); h.send(big); h.send('after');
ok(await wait(() => g.every(x => x.got.length === 2)) && g.every(x => x.got[0] === big && x.got[1] === 'after'), 'long message arrives whole and in order');
h.send(6, 'p2'); ok(await wait(() => g[1].got.length === 3) && g[0].got.length === 2, 'host to one');
for (let i = 0; i < 400; i++) g[0].net.send(i); ok(await wait(() => got.length === 401) && got.slice(1).every((x, i) => x[1] === i), '400 quick messages stay in order');
h.raw({ t: 'kick', id: 'p3' }); ok(await wait(() => g[2].end) === 'closed', 'kicked guest is told');
g[1].net.close(); ok(await wait(() => ev.includes('-p2')), 'host told when a guest leaves');
for (let i = 0; i < 6000; i++) g[0].net.send(i); ok(await wait(() => ev.includes('-p1')), 'flooding guest is dropped');
const z = mk(); await z.net.join(h.code); h.close(); ok(await wait(() => z.end) === 'closed', 'guests told when the host closes');
return out;""")
    for c, m in r + [[not p.errors, "no page errors"]]:
        print("ok  " if c else "FAIL", m)
        bad += not c
    print("\n".join(p.errors[:5]))
finally:
    b.close()
print("FAILED %d" % bad if bad else "ALL PASSED")
sys.exit(1 if bad else 0)
