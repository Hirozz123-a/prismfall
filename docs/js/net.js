// Thin WebSocket client for the room relay in server.py.
export class Net {
  constructor(on) { this.on = on; this.ws = null; this.id = null; this.code = ''; this.host = false; this.urls = []; this.closed = false; }
  open(first) {
    return new Promise((res, rej) => {
      const ws = (this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'));
      let settled = false;
      const fail = m => { if (!settled) { settled = true; this.close(); rej(new Error(m)); } };
      const timer = setTimeout(() => fail('timeout'), 8000);
      ws.onopen = () => this.raw(first);
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'created' || m.t === 'joined') { clearTimeout(timer); settled = true; this.id = m.id; this.code = m.code; this.host = m.t === 'created'; this.urls = m.urls?.length ? m.urls : m.pub ? [location.origin] : []; this.pub = !!m.pub; res(this); }
        else if (m.t === 'err') { clearTimeout(timer); fail(m.m); }
        else if (m.t === 'm') this.on.msg?.(m.d, m.from);
        else if (m.t === 'peer') this.on.peer?.(m.id);
        else if (m.t === 'left') this.on.left?.(m.id);
        else if (m.t === 'closed') this.end('closed');
      };
      ws.onclose = () => { clearTimeout(timer); if (settled) this.end('lost'); else fail('offline'); };
    });
  }
  create() { return this.open({ t: 'create' }); }
  join(code) { return this.open({ t: 'join', code }); }
  raw(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(d, to) { this.raw(to ? { t: 'm', to, d } : { t: 'm', d }); }
  get backlog() { return this.ws ? this.ws.bufferedAmount : 0; }
  end(why) { if (this.closed) return; this.closed = true; try { this.ws.close(); } catch { /* already closed */ } this.on.end?.(why); }
  close() { this.closed = true; if (this.ws) { this.ws.onclose = this.ws.onmessage = null; try { this.ws.close(); } catch { /* already closed */ } } }
}
