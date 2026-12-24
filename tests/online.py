"""Two or more real browser pages play together through the relay, with bots at the controls.
  python online.py <output folder> <browser profile folder> [seconds]"""
import os, sys, time
from cdp import Browser, WS

out, prof, secs = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 25
os.makedirs(out, exist_ok=True)
bad = []
LOCAL = os.environ.get("HOST_URL", "http://127.0.0.1:8765")  # A static copy of docs/ tests the direct browser link.
REMOTE = os.environ.get("GUEST_URL", LOCAL)  # Guests can come in through a public link.


def ok(c, m):
    print("ok  " if c else "FAIL", m)
    if not c:
        bad.append(m)


def until(f, secs=50):
    end = time.time() + secs
    while time.time() < end and not f():
        time.sleep(0.2)


def click(p, text):
    return p.js("const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(%r));if(!b)return false;b.click();return true" % text)


STATE = ("const g=PF.game;if(!g)return null;const v=g.view,m={};for(const p of v.players.values())m[p.id]=[Math.round(p.x*10)/10,Math.round(p.z*10)/10,p.name,p.down];"
         "return {mode:g.mode,uid:v.room.uid,type:v.room.type,en:v.enemies.size,pl:m,over:!!g.over}")
BOT = "const {Bot}=await import(new URL('js/bot.js',location.href));PF.game.bot=new Bot(PF.game.me,new PF.RNG('%s'));return 1"
b = Browser(prof, int(os.environ.get("CDP_PORT", 9444)), "1280,720")
try:
    host, guest = b.page(), b.page()
    for p, n in ((host, "Host"), (guest, "<b>Guest</b>")):
        p.go((LOCAL if p is host else REMOTE) + "/?debug=1&q=low", 1)
        until(lambda: p.js("return !!window.PF&&[...document.querySelectorAll('button')].some(b=>b.textContent.includes('เล่นออนไลน์'))"))
        p.js("PF.db.name=%r;return 1" % n)
        ok(click(p, "เล่นออนไลน์"), n + " opens online menu")
    click(host, "สร้างห้อง"); until(lambda: host.js("return !!PF.lobby"))
    ok(host.js("return PF.lobby.net.constructor.name") == ("Net" if ":8765" in LOCAL else "P2P"), "expected transport in use")
    code = host.js("return PF.lobby&&PF.lobby.net.code")
    ok(bool(code) and len(code) == 5, "room code " + str(code))
    guest.js("const i=document.querySelector('input[maxlength=\"5\"]');i.value='ZZZZZ';return 1"); click(guest, "เข้าร่วม"); time.sleep(0.3); until(lambda: "กำลัง" not in guest.js("return document.querySelector('.err').textContent"))
    ok("ไม่พบห้อง" in guest.js("return document.querySelector('.err').textContent"), "wrong code is explained: " + guest.js("return document.querySelector('.err').textContent"))
    guest.js("const i=document.querySelector('input[maxlength=\"5\"]');i.value=%r;return 1" % code.lower()); click(guest, "เข้าร่วม"); until(lambda: host.js("return document.querySelectorAll('.list div').length") == 2); time.sleep(0.3)
    ok(host.js("return document.querySelectorAll('.list div').length") == 2, "host lobby lists both players")
    ok(guest.js("return document.querySelectorAll('.list b').length") == 0, "player names are never parsed as HTML")
    if REMOTE != LOCAL:
        ok(REMOTE in host.js("return document.body.textContent"), "lobby shows the public invite link")
    host.shot(os.path.join(out, "lobby.jpg"))
    click(host, "เริ่มเกม"); time.sleep(1.2)
    a, c = host.js(STATE), guest.js(STATE)
    ok(a and c and c["mode"] == "guest" and a["uid"] == c["uid"] and len(c["pl"]) == 2, "both pages are in the same room")
    # Guest input must move the guest on the host, and prediction must agree with the host.
    x0 = host.js(STATE)["pl"]["p1"][0]
    guest.cmd("Page.bringToFront"); guest.key("KeyD", "d"); time.sleep(0.5); guest.key("KeyD", "d", False); time.sleep(0.5)
    h, g = host.js(STATE)["pl"]["p1"], guest.js(STATE)["pl"]["p1"]
    ok(h[0] - x0 > 1.5, "guest key press moves the guest on the host (%.1f)" % (h[0] - x0))
    ok(abs(h[0] - g[0]) < 0.4 and abs(h[1] - g[1]) < 0.4, "prediction matches host %s %s" % (h[:2], g[:2]))
    host.js(BOT % "h"); guest.js(BOT % "g")
    host.js("for(const p of PF.game.sim.players.values()){p.boons.vein=60;PF.game.sim.recalc(p);p.hp=p.st.maxHp}return 1")
    rooms, worst, t0 = set(), 0, time.time()
    while time.time() - t0 < secs:
        time.sleep(1.5)
        a, c = host.js(STATE), guest.js(STATE)
        if not a or not c or a["over"]:
            break
        rooms.add(c["uid"])
        if a["uid"] == c["uid"]:
            worst = max(worst, abs(a["en"] - c["en"]))
    host.shot(os.path.join(out, "host.jpg")); guest.shot(os.path.join(out, "guest.jpg"))
    ok(len(rooms) >= 2, "rooms travelled together: %d" % len(rooms)); ok(worst <= 6, "enemy count drift %d" % worst)
    ok(guest.js("return PF.game.view.players.get(PF.game.me).st.maxHp") > 500, "stats replicate to guest")
    late = b.page(); late.go(REMOTE + "/?debug=1&q=low&join=" + code, 1); until(lambda: late.js("return !!window.PF&&[...document.querySelectorAll('button')].some(b=>b.textContent.includes('เข้าร่วม'))")); time.sleep(0.5); click(late, "เข้าร่วม"); until(lambda: late.js("return !!PF.game")); time.sleep(0.5)
    s = late.js(STATE); ok(s and len(s["pl"]) == 3, "third player joins mid-run")
    late.cmd("Page.close"); until(lambda: len(host.js(STATE)["pl"]) == 2, 30); ok(len(host.js(STATE)["pl"]) == 2, "leaving player is removed")
    host.cmd("Page.bringToFront"); host.js("PF.game.sim.finish(false);return 1"); time.sleep(2.5)
    ok(guest.js("return !!PF.game.over"), "guest sees the result screen"); ok(click(host, "กลับห้องรอ"), "host reopens the lobby"); time.sleep(0.8)
    ok(guest.js("return !PF.game&&!!PF.lobby"), "guest returns to the lobby"); ok(click(host, "เริ่มเกม"), "host starts again"); time.sleep(1)
    ok(guest.js(STATE) is not None, "second run starts"); host.cmd("Page.close"); until(lambda: guest.js("return !PF.game"), 30)
    ok(guest.js("return !PF.game&&!PF.lobby&&document.body.textContent.includes('สิ้นสุดลง')"), "guest is told when the host leaves")
    ok(not host.errors and not guest.errors, "no page errors"); [print("  ", e[:400]) for e in list(dict.fromkeys(host.errors + guest.errors))[:6]]
finally:
    b.close()
print("FAILED %d" % len(bad) if bad else "ALL PASSED")
sys.exit(1 if bad else 0)
