"""Tiny Chrome DevTools client (standard library only) used by the browser tests."""
import base64, json, os, socket, struct, subprocess, time, urllib.request

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"


class WS:
    def __init__(self, url):
        rest = url.split("://", 1)[1]
        host, path = rest.split("/", 1)
        h, p = host.split(":")
        self.s = socket.create_connection((h, int(p)), 10)
        self.s.settimeout(90)
        self.s.sendall(("GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n"
                        % (path, host, base64.b64encode(os.urandom(16)).decode())).encode())
        self.f = self.s.makefile("rb")
        self.status = self.f.readline()
        while self.f.readline().strip():
            pass

    def send(self, text, op=1):
        d = text.encode() if isinstance(text, str) else text
        n, m = len(d), os.urandom(4)
        head = bytes([0x80 | op]) + (bytes([0x80 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536 else b"\xff" + struct.pack(">Q", n))
        key = (m * (n // 4 + 1))[:n]
        self.s.sendall(head + m + bytes(a ^ b for a, b in zip(d, key)))

    def recv(self):
        out = b""
        while True:
            h = self.f.read(2)
            if len(h) < 2:
                raise ConnectionError("closed")
            n = h[1] & 127
            if n == 126:
                n = struct.unpack(">H", self.f.read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self.f.read(8))[0]
            d = self.f.read(n)
            op = h[0] & 15
            if op == 8:
                raise ConnectionError("closed")
            if op == 9:
                self.send(d, 10)
                continue
            if op == 10:
                continue
            out += d
            if h[0] & 0x80:
                return out.decode()


class Page:
    def __init__(self, url):
        self.ws, self.n, self.errors = WS(url), 0, []
        for m in ("Runtime.enable", "Page.enable", "Log.enable"):
            self.cmd(m)

    def cmd(self, method, **params):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("method") == "Runtime.exceptionThrown":
                d = m["params"]["exceptionDetails"]
                self.errors.append(d.get("exception", {}).get("description", d["text"]))
            elif m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] in ("error", "warning"):
                self.errors.append(" ".join(str(a.get("description", a.get("value"))) for a in m["params"]["args"]))
            elif m.get("id") == self.n:
                if "error" in m:
                    raise RuntimeError(m["error"])
                return m["result"]

    def js(self, code):
        r = self.cmd("Runtime.evaluate", expression="(async()=>{%s})()" % code, awaitPromise=True, returnByValue=True, userGesture=True)
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description"))
        return r["result"].get("value")

    def go(self, url, wait=3):
        self.cmd("Page.navigate", url=url)
        time.sleep(wait)

    def shot(self, path):
        with open(path, "wb") as f:
            f.write(base64.b64decode(self.cmd("Page.captureScreenshot", format="jpeg", quality=88)["data"]))

    def key(self, code, key, down=True):
        self.cmd("Input.dispatchKeyEvent", type="keyDown" if down else "keyUp", code=code, key=key)

    def mouse(self, kind, x, y, button="none"):
        self.cmd("Input.dispatchMouseEvent", type=kind, x=x, y=y, button=button, clickCount=1 if button != "none" else 0, buttons={"left": 1, "right": 2}.get(button, 0) if kind != "mouseReleased" else 0)


class Browser:
    def __init__(self, profile, port=9333, size="1600,900"):
        self.port = port
        self.p = subprocess.Popen([EDGE, "--headless=new", "--remote-debugging-port=%d" % port, "--user-data-dir=" + profile, "--window-size=" + size, "--no-first-run", "--mute-audio",
                                   "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--autoplay-policy=no-user-gesture-required", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try:
                self.get("/json/version")
                return
            except OSError:
                time.sleep(0.2)
        raise RuntimeError("Edge did not start")

    def get(self, path, method="GET"):
        with urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:%d%s" % (self.port, path), method=method), timeout=5) as r:
            return json.loads(r.read())

    def page(self):
        return Page(self.get("/json/new?about:blank", "PUT")["webSocketDebuggerUrl"])

    def close(self):
        try:
            WS(self.get("/json/version")["webSocketDebuggerUrl"]).send(json.dumps({"id": 1, "method": "Browser.close"}))
            self.p.wait(10)
        except Exception:
            self.p.kill()
