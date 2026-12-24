"""Bot plays the real rendered game while rooms are cycled quickly; checks for page errors and GPU memory growth.
  python soak.py <browser profile folder>"""
import sys, time
from cdp import Browser

b = Browser(sys.argv[1], 9666, "1280,720")
bad = 0
try:
    p = b.page()
    p.go("http://127.0.0.1:8765/?debug=1&bot=1&seed=soak", 3)
    p.js("PF.game.sim.players.get('p0').boons.vein=400;PF.game.sim.recalc(PF.game.sim.players.get('p0'));return 1")
    time.sleep(18)
    print("natural play: room", p.js("const s=PF.game.sim;return [s.floor,s.idx,s.kills,s.room.type]"))
    mem = "const m=PF.stage.r.info;return [m.memory.geometries,m.memory.textures,m.programs.length,document.querySelectorAll('*').length]"
    kinds = ["combat", "elite", "hybrid", "puzzle", "shop", "rest", "boss"]
    marks = []
    for i in range(64):
        p.js("const s=PF.game.sim,q=s.players.get('p0');s.floor=%d;s.idx=3;s.depth=%d;q.hp=q.st.maxHp;s.phase='play';s.loadRoom('%s','boon');q.ult=100;return 1" % (i % 4, 6 + i % 20, kinds[i % 7]))
        time.sleep(0.45)
        if i in (31, 63):
            marks.append(p.js(mem))
    print("memory after 32 and 64 rooms", marks)
    if marks[1][0] > marks[0][0] * 1.25 + 20 or marks[1][1] > marks[0][1] + 15 or marks[1][2] > marks[0][2] + 15:
        bad = 1
        print("FAIL resource growth")
    p.js("localStorage.prismfall='{broken';return 1")
    p.go("http://127.0.0.1:8765/?debug=1", 3)
    r = p.js("return [!!document.querySelector('.title'),PF.db.shards]")
    print("damaged save recovers", r)
    bad |= not r[0]
    for q in ("low", "medium"):
        p.go("http://127.0.0.1:8765/?debug=1&bot=1&q=" + q, 4)
    print("errors", len(p.errors))
    for e in list(dict.fromkeys(p.errors))[:6]:
        print("  ", e[:500])
    bad |= bool(p.errors)
finally:
    b.close()
print("FAILED" if bad else "ALL PASSED")
sys.exit(int(bad))
