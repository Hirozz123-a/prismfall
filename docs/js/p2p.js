// Room transport for static hosting (GitHub Pages): browsers talk directly over WebRTC.
// PeerJS's public broker is used only to find the room. Same interface and messages as the relay in server.py.
const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
const SRI = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';
const PREFIX = 'prismfall-v1-', ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 4, PART = 15000, MAX_MSG = 512 * 1024, SILENT = 20000;

let lib = null;
const load = () => lib ||= new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = LIB; s.integrity = SRI; s.crossOrigin = 'anonymous';
  s.onload = () => res(window.Peer);
  s.onerror = () => { lib = null; s.remove(); rej(new Error('offline')); };
  document.head.append(s);
});
const newCode = () => [...crypto.getRandomValues(new Uint32Array(5))].map(n => ABC[n % ABC.length]).join('');

// One data channel: splits long messages, limits the incoming rate, and notices silence.
class Link {
  constructor(conn, onmsg, onclose) {
    this.c = conn; this.buf = ''; this.seen = Date.now(); this.budget = 1500; this.stamp = Date.now(); this.dead = false; this.onclose = onclose;
    conn.on('data', d => {
      if (this.dead) return;
      const now = Date.now(); this.seen = now;
      this.budget = Math.min(1500, this.budget + (now - this.stamp) * 0.6) - 1; this.stamp = now;
      if (typeof d !== 'string' || this.budget < 0 || this.buf.length + d.length > MAX_MSG) return this.drop();
      this.buf += d.slice(1);
      if (d[0] !== '1') return;
      const text = this.buf; this.buf = '';
      let m; try { m = JSON.parse(text); } catch { return; }
      if (m && typeof m === 'object' && m.t !== 'hb') onmsg(m);
    });
    conn.on('close', () => this.drop()); conn.on('error', () => this.drop());
    this.beat = setInterval(() => { if (Date.now() - this.seen > SILENT) this.drop(); else this.send({ t: 'hb' }); }, 3000);
  }
  send(m) {
    if (this.dead || !this.c.open) return;
    const s = JSON.stringify(m);
    try { for (let i = 0; i < s.length; i += PART) this.c.send((i + PART >= s.length ? '1' : '0') + s.slice(i, i + PART)); } catch { this.drop(); }
  }
  get backlog() { return (this.c.dataChannel?.bufferedAmount || 0) + (this.c.bufferSize || 0) * PART; }
  drop() { if (this.dead) return; this.dead = true; clearInterval(this.beat); setTimeout(() => { try { this.c.close(); } catch { /* already closed */ } }, 200); this.onclose(); }
}

export class P2P {
  constructor(on) { this.on = on; this.peer = null; this.id = null; this.code = ''; this.host = false; this.urls = []; this.pub = true; this.closed = false; this.links = new Map(); this.next = 1; }
  async create() {
    const Peer = await load();
    for (let i = 0; i < 4; i++) {
      try { await this.listen(Peer, newCode()); return this; } catch (e) { if (e.message !== 'taken') { this.close(); throw e; } }
    }
    this.close(); throw new Error('offline');
  }
  listen(Peer, code) {
    return new Promise((res, rej) => {
      const p = (this.peer = new Peer(PREFIX + code, { debug: 0 }));
      let up = false;
      const fail = m => { clearTimeout(timer); p.destroy(); rej(new Error(m)); };
      const timer = setTimeout(() => fail('timeout'), 25000);
      p.on('open', () => {
        if (up) return;
        up = true; clearTimeout(timer);
        this.host = true; this.id = 'p0'; this.code = code; this.urls = [location.origin + location.pathname.replace(/\/(index\.html)?$/, '')];
        res(this);
      });
      p.on('connection', c => this.accept(c));
      // Losing the broker does not end a running room; reconnect so more friends can still join.
      p.on('disconnected', () => { if (up && !this.closed) setTimeout(() => { if (!this.closed && !p.destroyed && p.disconnected) p.reconnect(); }, 3000); });
      p.on('error', e => { if (!up) fail(e.type === 'unavailable-id' ? 'taken' : 'offline'); });
    });
  }
  accept(c) {
    c.on('open', () => {
      if (this.closed) return c.close();
      if (this.links.size + 1 >= MAX_PLAYERS) { c.send('1' + JSON.stringify({ t: 'err', m: 'roomfull' })); setTimeout(() => c.close(), 1500); return; }
      const id = 'p' + this.next++;
      const link = new Link(c, m => { if (m.t === 'm') this.on.msg?.(m.d, id); else if (m.t === 'bye') link.drop(); },
        () => { if (this.links.delete(id) && !this.closed) this.on.left?.(id); });
      this.links.set(id, link);
      link.send({ t: 'joined', id }); this.on.peer?.(id);
    });
  }
  async join(code) {
    const Peer = await load();
    return new Promise((res, rej) => {
      const p = (this.peer = new Peer(PREFIX + 'g-' + crypto.randomUUID(), { debug: 0 }));
      let up = false, done = false;
      const fail = m => { if (done) return; done = true; clearTimeout(timer); rej(new Error(m)); this.close(); };
      let timer = setTimeout(() => fail('timeout'), 25000); // The free broker can take several seconds.
      const dial = left => {
        if (done || this.closed) return;
        const c = p.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
        if (!c) return fail('offline');
        this.link = new Link(c, m => {
          if (m.t === 'joined' && !done) { up = done = true; clearTimeout(timer); this.id = m.id; this.code = code; res(this); }
          else if (m.t === 'err') fail(m.m);
          else if (m.t === 'm') this.on.msg?.(m.d);
          else if (m.t === 'closed') this.end('closed');
        }, () => { if (up) this.end('lost'); else if (left > 1) setTimeout(() => dial(left - 1), 500); else fail('nolink'); });
      };
      p.on('error', e => fail(e.type === 'peer-unavailable' ? 'noroom' : 'offline'));
      p.on('open', () => { if (done || this.link) return; clearTimeout(timer); timer = setTimeout(() => fail('nolink'), 40000); dial(3); });
    });
  }
  raw(m) { if (m.t === 'kick') { const l = this.links.get(m.id); if (l) { l.send({ t: 'closed' }); l.drop(); } } }
  send(d, to) {
    if (!this.host) this.link?.send({ t: 'm', d });
    else if (to) this.links.get(to)?.send({ t: 'm', d });
    else for (const l of this.links.values()) l.send({ t: 'm', d });
  }
  get backlog() { let n = 0; for (const l of this.links.values()) n = Math.max(n, l.backlog); return n; }
  end(why) { if (this.closed) return; this.close(); this.on.end?.(why); }
  close() {
    if (this.closed) return;
    this.closed = true;
    for (const l of this.links.values()) { l.send({ t: 'closed' }); l.drop(); }
    if (this.link) { this.link.send({ t: 'bye' }); this.link.drop(); }
    const p = this.peer; setTimeout(() => p?.destroy(), 400); // Lets the goodbye leave first.
  }
}
