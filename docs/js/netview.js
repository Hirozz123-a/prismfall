// Snapshot encoding (host) and the mirrored world a guest renders from.
import { r2, clamp } from './util.js';
import { ENEMIES } from './content.js';
import { calcStats, stepMove, STEP } from './sim.js';

const INFO = ['name', 'color', 'weapon', 'slot', 'meta', 'boons', 'gold', 'shards', 'offers', 'rerolls', 'revives'];

export class Snap {
  constructor() { this.iv = new Map(); this.rv = ''; }
  info(p) { const o = {}; for (const k of INFO) o[k] = p[k]; return o; }
  full(sim) { return this.make(sim, true); }
  // `all` includes everything a new guest needs and does not disturb the delta state.
  make(sim, all = false, events = sim.events) {
    const s = { t: r2(sim.t), pl: [], en: [], sh: [], hz: [], pk: [], ev: all ? [] : events.slice(), go: sim.go ? [sim.go.i, r2(sim.go.t)] : 0, sl: sim.slowT > 0 ? 1 : 0, k: sim.kills };
    for (const p of sim.players.values()) {
      s.pl.push([p.id, r2(p.x), r2(p.z), r2(p.a), Math.ceil(p.hp), Math.ceil(p.bar), p.down ? 1 : 0, r2(p.rev), Math.floor(p.ult), p.dashC, r2(p.dashRe), p.skC, r2(p.skRe), p.ackSeq, p.warp, r2(p.dashT), r2(Math.max(0, p.inv)), r2(p.vx), r2(p.vz)]);
      if (all || this.iv.get(p.id) !== p.iv) { (s.inf = s.inf || {})[p.id] = this.info(p); if (!all) this.iv.set(p.id, p.iv); }
    }
    for (const e of sim.enemies.values()) {
      if (e.dead) continue;
      s.en.push([e.id, e.k, r2(e.x), r2(e.z), r2(e.a), Math.ceil(e.hp), Math.ceil(e.mhp), e.st, r2(e.r), e.el, (e.shield ? 1 : 0) | (e.frz > 0 ? 2 : 0) | (e.burnT > 0 ? 4 : 0) | (e.chill > 0 ? 8 : 0) | (e.vul > 0 ? 16 : 0), e.warp || 0]);
    }
    for (const b of sim.shots.values()) s.sh.push([b.id, b.k, r2(b.x), r2(b.z), r2(b.a), r2(b.r), b.own ? 1 : 0]);
    for (const h of sim.hazards.values()) s.hz.push([h.id, h.k, r2(h.x), r2(h.z), r2(h.a), r2(h.t), r2(h.dur), r2(h.r), r2(h.len), r2(h.w), h.live, h.fall || 0]);
    for (const k of sim.pickups.values()) s.pk.push([k.id, k.k, r2(k.x), r2(k.z)]);
    const key = sim.room.uid + '.' + sim.room.ver;
    if (all || key !== this.rv) { s.room = sim.room; if (!all) this.rv = key; }
    return s;
  }
}

export class RemoteView {
  constructor(me) {
    this.me = me; this.players = new Map(); this.enemies = new Map(); this.shots = new Map(); this.hazards = new Map(); this.pickups = new Map();
    this.room = null; this.events = []; this.t = 0; this.go = null; this.slowT = 0; this.kills = 0; this.since = 0; this.gap = 0.05; this.hist = [];
  }
  get alpha() { return clamp(this.since / this.gap, 0, 1.25); }

  sync(map, list, make, set) {
    const seen = new Set();
    for (const r of list) {
      seen.add(r[0]);
      let o = map.get(r[0]);
      const fresh = !o;
      if (fresh) { o = make(r); map.set(r[0], o); }
      const a = this.alpha, cx = fresh ? 0 : o.px + (o.x - o.px) * a, cz = fresh ? 0 : o.pz + (o.z - o.pz) * a;
      const jump = set(o, r, fresh);
      if (fresh || jump) { o.px = o.x; o.pz = o.z; } else { o.px = cx; o.pz = cz; }
    }
    for (const id of map.keys()) if (!seen.has(id)) map.delete(id);
  }

  apply(s) {
    if (s.room) { const nu = !this.room || this.room.uid !== s.room.uid; this.room = s.room; if (nu) { this.enemies.clear(); this.shots.clear(); this.hazards.clear(); } }
    this.t = s.t; this.go = s.go ? { i: s.go[0], t: s.go[1] } : null; this.slowT = s.sl; this.kills = s.k;
    this.sync(this.players, s.pl, r => ({ id: r[0], r: 0.5, boons: {}, offers: [], meta: {}, x: r[1], z: r[2], a: r[3], vx: 0, vz: 0, dx: 0, dz: 1, dashT: 0, dashSeen: 0, dashC: 2, dashRe: 0, st: calcStats({ meta: {}, boons: {} }) }), (p, r, fresh) => {
      const warp = p.warp !== r[14];
      [, , , , p.hp, p.bar] = r; p.down = !!r[6]; p.rev = r[7]; p.ult = r[8]; p.skC = r[11]; p.skRe = r[12]; p.warp = r[14]; p.inv = r[16];
      if (p.id === this.me && !fresh && !warp && !p.down) { this.reconcile(p, r); return false; }
      p.x = r[1]; p.z = r[2]; p.a = r[3]; p.dashC = r[9]; p.dashRe = r[10]; p.dashT = r[15]; p.vx = r[17]; p.vz = r[18];
      if (p.id === this.me) { this.hist.length = 0; p.dashT = 0; p.ox = p.x; p.oz = p.z; }
      return warp;
    });
    if (s.inf) for (const id in s.inf) { const p = this.players.get(id); if (p) { Object.assign(p, s.inf[id]); p.st = calcStats(p); } }
    this.sync(this.enemies, s.en, r => ({ id: r[0], k: r[1], r: r[8], el: r[9], warp: r[11] }), (e, r) => {
      const j = e.warp !== r[11]; if (!e.st) e.a = r[4];
      e.x = r[2]; e.z = r[3]; e.a = r[4]; e.hp = r[5]; e.mhp = r[6]; e.st = r[7]; e.warp = r[11];
      const f = r[10]; e.shield = !!(f & 1); e.frz = f & 2 ? 1 : 0; e.burnT = f & 4 ? 1 : 0; e.chill = f & 8 ? 1 : 0; e.vul = f & 16 ? 1 : 0;
      return j;
    });
    this.sync(this.shots, s.sh, r => ({ id: r[0], k: r[1], r: r[5], own: r[6] }), (b, r) => { b.x = r[2]; b.z = r[3]; b.a = r[4]; });
    this.sync(this.hazards, s.hz, r => ({ id: r[0], k: r[1] }), (h, r) => { [, , h.x, h.z, h.a, h.t, h.dur, h.r, h.len, h.w, h.live, h.fall] = r; });
    this.sync(this.pickups, s.pk, r => ({ id: r[0], k: r[1] }), (k, r) => { k.x = r[2]; k.z = r[3]; });
    for (const e of s.ev) this.events.push(e);
    if (this.since > 0.01) this.gap = clamp(this.gap * 0.9 + this.since * 0.1, 0.03, 0.2);
    this.since = 0;
  }

  // Own movement runs locally at once; the host's answer only nudges it.
  predict(inp) {
    const p = this.players.get(this.me);
    if (!p || p.down || !this.room) return;
    p.ox = p.x; p.oz = p.z;
    if (p.syncd === undefined) { p.syncd = 1; p.dashSeen = inp.dashN; }
    stepMove(p, inp, STEP, this.room);
    this.hist.push([inp.seq, p.x, p.z]);
    if (this.hist.length > 180) this.hist.shift();
  }
  reconcile(p, r) {
    while (this.hist.length && this.hist[0][0] < r[13]) this.hist.shift();
    const h = this.hist[0];
    if (!h || h[0] !== r[13]) return;
    const ex = r[1] - h[1], ez = r[2] - h[2], d = Math.hypot(ex, ez);
    if (d < (Math.hypot(p.vx, p.vz) > 0.5 ? 0.25 : 0.03)) return;
    const k = d > 3 ? 1 : 0.18;
    p.x += ex * k; p.z += ez * k; p.ox += ex * k; p.oz += ez * k;
    for (const q of this.hist) { q[1] += ex * k; q[2] += ez * k; }
  }
  tick(dt) { this.since += dt; for (const h of this.hazards.values()) h.t += dt; }
}

export const enemyDef = e => ENEMIES[e.k];
