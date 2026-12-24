"""Relay and static-file checks.  python server_test.py   (server must be running on 8765)"""
import json, socket, sys
from cdp import WS

bad = 0
UP = "." * 2


def ok(c, m):
    global bad
    print("ok  " if c else "FAIL", m)
    bad += not c


def get(path, extra=""):
    s = socket.create_connection(("127.0.0.1", 8765), 5)
    s.settimeout(5)
    s.sendall(("GET %s HTTP/1.1\r\nHost: 127.0.0.1:8765\r\n%s\r\n" % (path, extra)).encode())
    d = s.recv(65536)
    s.close()
    return d.decode("latin-1")


def J(w):
    return json.loads(w.recv())


def conn(msg=None):
    w = WS("ws://127.0.0.1:8765/ws")
    if msg:
        w.send(json.dumps(msg))
    return w


ok("200 OK" in get("/") and "text/html" in get("/"), "index served")
ok("text/javascript" in get("/js/main.js"), "js mime type")
for p in ("/" + UP + "/server.py", "/" + UP + "%2fserver.py", "/%2e%2e/server.py", "/" + UP + "%5cserver.py", "/C:/Windows/win.ini", "/js/%00"):
    ok("404" in get(p).split("\r\n")[0], "blocked " + p)
ok("403" in get("/ws", "Upgrade: websocket\r\nOrigin: http://evil.example\r\nSec-WebSocket-Key: x\r\n"), "foreign origin refused")
h = conn({"t": "create"})
code = J(h)["code"]
gs = []
for i in range(3):
    g = conn({"t": "join", "code": code})
    ok(J(g)["id"] == "p%d" % (i + 1), "guest joins")
    ok(J(h)["t"] == "peer", "host told")
    gs.append(g)
x = conn({"t": "join", "code": code})
ok(J(x)["m"] == "roomfull", "fifth player refused")
for junk in ("not json", "[1]", '{"t":"m","d":1}', '{"t":"join"}'):
    x.send(junk)
ok(J(x)["m"] == "noroom", "garbage survives")
gs[0].send(json.dumps({"t": "m", "d": {"a": "ไทย"}}))
m = J(h)
ok(m["from"] == "p1" and m["d"]["a"] == "ไทย", "guest to host")
h.send(json.dumps({"t": "m", "d": 5}))
ok(all(J(g)["d"] == 5 for g in gs), "host to all")
h.send(json.dumps({"t": "m", "to": "p2", "d": 6}))
ok(J(gs[1])["d"] == 6, "host to one")
h.send(json.dumps({"t": "m", "d": "z" * 100000}))
ok(len(J(gs[2])["d"]) == 100000, "large frame")
h.f.close()
h.s.close()
J(gs[1])
ok(J(gs[1])["t"] == "closed", "guests told when host drops")
sys.exit(1 if bad else 0)
