"""Real-browser check of solo play: keyboard + mouse input, every room type, boss visuals, frame rate.
  python visual.py <output folder> <browser profile folder>      (server must be running on 8765)"""
import json, os, sys, time
from cdp import Browser

out, prof = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
b = Browser(prof)
fps = "let n=0,t0=performance.now();await new Promise(r=>{const f=()=>{n++;performance.now()-t0<2000?requestAnimationFrame(f):r()};requestAnimationFrame(f)});return Math.round(n/2)"
try:
    p = b.page()
    p.go("http://127.0.0.1:8765/?debug=1", 4)
    p.js("localStorage.clear();return 1")
    p.go("http://127.0.0.1:8765/?debug=1", 4)
    p.shot(os.path.join(out, "title.jpg"))
    print("gpu", p.js("const g=PF.stage.r.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)"))
    p.js("PF.startSolo({seed:'vis'});return 1")
    time.sleep(2)
    pos = "const q=PF.game.sim.players.get('p0');return [q.x,q.z,q.a]"
    a = p.js(pos)
    p.key("KeyW", "w"); p.mouse("mouseMoved", 1200, 200); time.sleep(0.6); p.mouse("mousePressed", 1200, 200, "left"); time.sleep(0.8)
    c = p.js(pos)
    n0 = p.js("return PF.game.sim.players.get('p0').atkT+PF.game.sim.players.get('p0').combo")
    p.mouse("mouseReleased", 1200, 200, "left"); p.key("KeyW", "w", False)
    p.key("Space", " "); time.sleep(0.05); d = p.js("return PF.game.sim.players.get('p0').dashC"); p.key("Space", " ", False)
    p.mouse("mousePressed", 900, 300, "right"); p.mouse("mouseReleased", 900, 300, "right"); time.sleep(0.1)
    sk = p.js("return PF.game.sim.players.get('p0').skC")
    print("input", a, c, "attack", n0, "dash charges", d, "skill charges", sk)
    p.key("Escape", "Escape"); time.sleep(0.3); t1 = p.js("return PF.game.sim.t"); time.sleep(0.5)
    print("paused holds", p.js("return PF.game.sim.t") == t1); p.shot(os.path.join(out, "pause.jpg")); p.key("Escape", "Escape")
    god = "const s=PF.game.sim,q=s.players.get('p0');q.inv=1e9;"
    for i, (fl, ty, name, wait) in enumerate([(0, "combat", "combat", 5), (1, "elite", "elite", 5), (2, "hybrid", "hybrid", 7), (3, "puzzle", "puzzle", 3), (0, "shop", "shop", 3), (1, "rest", "rest", 3)]):
        p.js(god + "PF.game.bot=null;s.floor=%d;s.idx=3;s.depth=%d;s.loadRoom('%s','boon');q.inv=1e9;return 1" % (fl, fl * 7 + 5, ty))
        time.sleep(wait)
        p.shot(os.path.join(out, name + ".jpg"))
        print(name, "fps", p.js(fps), "calls", p.js("PF.stage.r.info.autoReset=false;PF.stage.r.info.reset();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const c=PF.stage.r.info.render.calls;PF.stage.r.info.autoReset=true;return c"), "scale", p.js("return PF.stage.scale"))
    for k in ("beam", "seq", "lights", "pairs"):
        p.js("const {genPuzzle}=await import('/js/puzzle.js');" + god + "s.loadRoom('puzzle','boon');q.inv=1e9;s.room.obs=[];s.room.pz=genPuzzle(new PF.RNG('v'),4,'%s');s.puzzleObs();s.room.ver++;return 1" % k)
        time.sleep(2.2)
        p.shot(os.path.join(out, "pz_%s.jpg" % k))
    for f in range(4):
        p.js(god + "s.floor=%d;s.idx=6;s.depth=%d;s.loadRoom('boss','epic');q.inv=1e9;return 1" % (f, f * 7 + 6))
        time.sleep(5.5)
        p.shot(os.path.join(out, "boss%d.jpg" % f))
        print("boss", f, "fps", p.js(fps))
    p.js(god + "for(const e of s.enemies.values()){e.st='move';e.hp=e.mhp*.49;s.hit(e,1,null,{});}return 1"); time.sleep(3); p.shot(os.path.join(out, "shield.jpg"))
    p.js(god + "for(const e of s.enemies.values()){e.shield=false;s.kill(e,q);}return 1"); time.sleep(2.5); p.shot(os.path.join(out, "offer.jpg"))
    p.key("Digit1", "1"); p.key("Digit1", "1", False); time.sleep(0.4)
    print("boons after pick", p.js("return PF.game.sim.players.get('p0').boons"))
    time.sleep(1); p.shot(os.path.join(out, "portals.jpg"))
    p.js("PF.game.sim.finish(true);return 1"); time.sleep(2.5); p.shot(os.path.join(out, "over.jpg"))
    print("saved", p.js("const d=JSON.parse(localStorage.prismfall);return [d.shards,d.st,d.heatMax,d.run]"))
    print("errors", len(p.errors)); [print("  ", e[:400]) for e in list(dict.fromkeys(p.errors))[:8]]
finally:
    b.close()
