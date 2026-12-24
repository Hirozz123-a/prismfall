"""PRISMFALL server: static files + WebSocket room relay. Python standard library only.

  python server.py                 solo, reachable from this computer only
  python server.py --lan           also reachable from other computers on the network
  python server.py --public        for a hosting service; uses the PORT (and optional HOST) environment variable
  python server.py --share         this computer plus a temporary public link (tools/cloudflared)
  options: --port N  --open
"""
import argparse, asyncio, base64, hashlib, json, os, random, re, shutil, socket, struct, subprocess, sys, time, webbrowser
from urllib.parse import unquote, urlsplit

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs"))
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8"}
CDN = "https://cdn.jsdelivr.net/npm/three@0.170.0/"
MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_MSG = 512 * 1024
MAX_PLAYERS = 4
MAX_ROOMS = 200
MAX_CLIENTS = 500
MAX_BACKLOG = 2 * 1024 * 1024
rooms = {}
clients = 0


class Closed(Exception):
    pass


class Client:
    def __init__(self, reader, writer):
        self.r, self.w = reader, writer
        self.id = None
        self.room = None
        self.seen = time.monotonic()

    def send(self, obj):
        if self.w.is_closing():
            return
        if self.w.transport.get_write_buffer_size() > MAX_BACKLOG:
            self.w.transport.abort()  # Too slow to keep up; the reader loop then cleans up.
            return
        self.frame(1, json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode())

    def frame(self, op, data=b""):
        n = len(data)
        head = bytes([0x80 | op])
        if n < 126:
            head += bytes([n])
        elif n < 65536:
            head += b"\x7e" + struct.pack(">H", n)
        else:
            head += b"\x7f" + struct.pack(">Q", n)
        try:
            self.w.write(head + data)
        except (ConnectionError, RuntimeError):
            pass

    async def recv(self):
        """Next complete text message, answering pings on the way."""
        buf = b""
        while True:
            h = await self.r.readexactly(2)
            fin, op, masked, n = h[0] & 0x80, h[0] & 15, h[1] & 0x80, h[1] & 127
            if n == 126:
                n = struct.unpack(">H", await self.r.readexactly(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", await self.r.readexactly(8))[0]
            if not masked or n + len(buf) > MAX_MSG:
                raise Closed
            mask = await self.r.readexactly(4)
            data = await self.r.readexactly(n)
            if n:
                key = (mask * (n // 4 + 1))[:n]
                data = (int.from_bytes(data, "big") ^ int.from_bytes(key, "big")).to_bytes(n, "big")
            self.seen = time.monotonic()
            if op == 8:
                raise Closed
            if op == 9:
                self.frame(10, data[:125])
                continue
            if op == 10:
                continue
            buf += data
            if fin:
                return buf.decode("utf-8")


class Room:
    def __init__(self, code, host):
        self.code, self.host, self.guests, self.next = code, host, {}, 1


def leave(c):
    room, c.room = c.room, None
    if not room:
        return
    if room.host is c:
        rooms.pop(room.code, None)
        for g in list(room.guests.values()):
            g.room = None
            g.send({"t": "closed"})
        room.guests.clear()
    elif room.guests.pop(c.id, None):
        room.host.send({"t": "left", "id": c.id})


def handle(c, m):
    t = m.get("t")
    if t == "m":
        room = c.room
        if not room:
            return
        if room.host is c:
            out = {"t": "m", "d": m.get("d")}
            if m.get("to"):
                g = room.guests.get(m["to"])
                if g:
                    g.send(out)
            else:
                for g in list(room.guests.values()):
                    g.send(out)
        else:
            room.host.send({"t": "m", "from": c.id, "d": m.get("d")})
    elif t == "create":
        leave(c)
        if len(rooms) >= MAX_ROOMS:
            return c.send({"t": "err", "m": "full"})
        while True:
            code = "".join(random.SystemRandom().choice("ABCDEFGHJKMNPQRSTUVWXYZ23456789") for _ in range(5))
            if code not in rooms:
                break
        c.id = "p0"
        c.room = rooms[code] = Room(code, c)
        c.send({"t": "created", "code": code, "id": c.id, "urls": [SHARE] if SHARE else lan_urls(), "pub": PUBLIC or bool(SHARE)})
    elif t == "join":
        leave(c)
        room = rooms.get(str(m.get("code", "")).strip().upper())
        if not room:
            return c.send({"t": "err", "m": "noroom"})
        if len(room.guests) + 1 >= MAX_PLAYERS:
            return c.send({"t": "err", "m": "roomfull"})
        c.id = "p%d" % room.next
        room.next += 1
        room.guests[c.id] = c
        c.room = room
        c.send({"t": "joined", "code": room.code, "id": c.id})
        room.host.send({"t": "peer", "id": c.id})
    elif t == "kick" and c.room and c.room.host is c:
        g = c.room.guests.get(m.get("id"))
        if g:
            leave(g)
            g.send({"t": "closed"})
    elif t == "leave":
        leave(c)


async def websocket(reader, writer, headers):
    key = headers.get("sec-websocket-key", "")
    accept = base64.b64encode(hashlib.sha1((key + MAGIC).encode()).digest()).decode()
    writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                  "Sec-WebSocket-Accept: %s\r\n\r\n" % accept).encode())
    sock = writer.get_extra_info("socket")
    if sock:
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    c = Client(reader, writer)

    async def beat():
        while not writer.is_closing():
            await asyncio.sleep(10)
            if time.monotonic() - c.seen > 35:
                writer.transport.abort()
                return
            c.frame(9)

    task = asyncio.create_task(beat())
    budget, stamp = 400.0, time.monotonic()
    try:
        while True:
            msg = await c.recv()
            now = time.monotonic()
            budget = min(400.0, budget + (now - stamp) * 200) - 1
            stamp = now
            if budget < 0:
                raise Closed
            try:
                m = json.loads(msg)
            except ValueError:
                continue
            if isinstance(m, dict):
                handle(c, m)
    except (Closed, asyncio.IncompleteReadError, ConnectionError, UnicodeDecodeError):
        pass
    finally:
        task.cancel()
        leave(c)


def respond(writer, status, body=b"", ctype="text/plain; charset=utf-8", head=False):
    writer.write(("HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-cache\r\n"
                  "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: keep-alive\r\n\r\n"
                  % (status, ctype, len(body))).encode())
    if not head:
        writer.write(body)


def static(path):
    rel = unquote(path).lstrip("/") or "index.html"
    full = os.path.realpath(os.path.join(ROOT, rel))
    if "\0" in rel or not full.startswith(ROOT + os.sep) or not os.path.isfile(full):
        return None, None
    with open(full, "rb") as f:
        body = f.read()
    if rel == "index.html":
        local = os.path.isfile(os.path.join(ROOT, "vendor", "three", "build", "three.module.js"))
        if local:
            body = body.replace(CDN.encode(), b"/vendor/three/")
        body = body.replace(b"<!--relay-->", b'<meta name="relay">')  # Tells the page to use the rooms on this server.
    return body, TYPES.get(os.path.splitext(full)[1].lower(), "application/octet-stream")


async def client(reader, writer):
    global clients
    clients += 1
    try:
        if clients > MAX_CLIENTS:
            respond(writer, "503 Service Unavailable", b"busy")
            return
        while True:
            raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 60)
            lines = raw.decode("latin-1").split("\r\n")
            parts = lines[0].split(" ")
            if len(parts) != 3:
                break
            headers = {}
            for ln in lines[1:]:
                if ":" in ln:
                    k, v = ln.split(":", 1)
                    headers[k.strip().lower()] = v.strip()
            path = urlsplit(parts[1]).path
            if path == "/ws":
                origin = headers.get("origin")
                same = not origin or urlsplit(origin).netloc.lower() == headers.get("host", "").lower()
                if headers.get("upgrade", "").lower() != "websocket" or not same:
                    respond(writer, "403 Forbidden", b"forbidden")
                    break
                await websocket(reader, writer, headers)
                break
            if parts[0] not in ("GET", "HEAD"):
                respond(writer, "405 Method Not Allowed")
                break
            if path == "/ping":
                respond(writer, "200 OK", b"prismfall")
            else:
                body, ctype = static(path)
                if body is None:
                    respond(writer, "404 Not Found", b"not found")
                else:
                    respond(writer, "200 OK", body, ctype, parts[0] == "HEAD")
            await writer.drain()
    except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError, ConnectionError, ValueError, OSError):
        pass
    finally:
        clients -= 1
        try:
            writer.close()
        except RuntimeError:
            pass


LAN = False
PUBLIC = False
SHARE = ""
PORT = 8765


def lan_urls():
    if not LAN:
        return []
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 9))  # Picks the outgoing interface; UDP connect sends nothing.
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return ["http://%s:%d" % (ip, PORT) for ip in sorted(ips) if not ip.startswith("127.")]


def open_game(url):
    for base in (os.environ.get("ProgramFiles(x86)", ""), os.environ.get("ProgramFiles", "")):
        edge = os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")
        if base and os.path.isfile(edge):
            subprocess.Popen([edge, "--app=" + url, "--start-maximized"])
            return
    webbrowser.open(url)


def ours(port):
    try:
        with socket.create_connection(("127.0.0.1", port), 0.5) as s:
            s.settimeout(1)
            s.sendall(b"GET /ping HTTP/1.1\r\nHost: x\r\n\r\n")
            got = b""
            while b"prismfall" not in got:
                part = s.recv(1024)
                if not part:
                    return False
                got += part
            return True
    except OSError:
        return False


async def share():
    """Publish this server through a Cloudflare quick tunnel; the link lives until the window closes."""
    global SHARE
    exe = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tools", "cloudflared", "cloudflared.exe")
    p = await asyncio.create_subprocess_exec(exe, "tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:%d" % PORT,
                                             stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    url = ""
    try:
        while True:
            line = (await p.stderr.readline()).decode("utf-8", "replace")
            if not line:
                break
            found = re.search(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com", line)
            if found:
                url = found.group(0)
            if url and not SHARE and "Registered tunnel connection" in line:
                SHARE = url
                print("PUBLIC LINK (send this to friends):", SHARE, flush=True)
        SHARE = ""
        print("The public link has stopped. Close this window and start again for a new one.", flush=True)
    finally:
        if p.returncode is None:
            p.kill()


async def main():
    global LAN, PORT, PUBLIC
    ap = argparse.ArgumentParser()
    ap.add_argument("--lan", action="store_true")
    ap.add_argument("--public", action="store_true")
    ap.add_argument("--share", action="store_true")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--open", action="store_true")
    a = ap.parse_args()
    LAN = a.lan
    if a.public:
        PUBLIC = True
        PORT = int(os.environ.get("PORT", a.port))
        server = await asyncio.start_server(client, os.environ.get("HOST", "0.0.0.0"), PORT, limit=65536)
        print("PRISMFALL public server on port", PORT, flush=True)
        async with server:
            await server.serve_forever()
    server = None
    for port in range(a.port, a.port + 10):
        if ours(port):
            if a.lan or a.share:  # Same port on purpose: browser saves belong to the address and port.
                sys.exit("PRISMFALL is already open. Close its other window first, then start this again.")
            print("PRISMFALL is already running on port", port)
            if a.open:
                open_game("http://127.0.0.1:%d/" % port)
            return
        try:
            server = await asyncio.start_server(client, "0.0.0.0" if a.lan else "127.0.0.1", port, limit=65536)
            PORT = port
            break
        except OSError:
            continue
    if not server:
        sys.exit("No free port found.")
    if PORT != a.port:
        print("Port %d is used by another program, so saved progress from it will not show here." % a.port)
    print("PRISMFALL: http://127.0.0.1:%d/" % PORT)
    for u in lan_urls():
        print("Friends on the same network open:", u)
    print("Keep this window open while playing. Close it to stop.", flush=True)
    if a.open:
        open_game("http://127.0.0.1:%d/" % PORT)
    tunnel = asyncio.create_task(share()) if a.share else None
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
