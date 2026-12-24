// Autoplayer used by the soak tests and by the ?bot=1 demo mode.
import { angTo, dist } from './util.js';
import { emptyInput, nearestUse } from './sim.js';
import { puzzleHint } from './puzzle.js';

export class Bot {
  constructor(id, rng) { this.id = id; this.rng = rng; this.inp = emptyInput(); this.useT = 0; this.wob = 0; this.side = 1; this.stuck = 0; }

  // `act(msg)` receives boon picks.
  think(view, dt, act) {
    const p = view.players.get(this.id), room = view.room, i = this.inp;
    if (!p || !room) return i;
    i.seq++; i.mx = i.mz = 0; i.atk = false; this.useT -= dt;
    if (p.offers.length) { const o = p.offers[0]; act({ a: 'pick', o: o.o, i: Math.floor(this.rng.next() * o.c.length) }); }
    if (p.down) return i;
    let foe = null, bd = 1e9;
    for (const e of view.enemies.values()) { if (e.st === 'spawn' || e.shield) continue; const d = dist(p, e); if (d < bd) { bd = d; foe = e; } }
    const ranged = p.weapon === 'bow' || p.weapon === 'staff';
    const move = (a, m = 1) => { i.mx += Math.sin(a) * m; i.mz += Math.cos(a) * m; };
    if (foe) {
      i.a = angTo(p, foe); i.ax = foe.x; i.az = foe.z;
      const want = ranged ? 7 : 2.2 + foe.r;
      if (bd > want) move(i.a); else if (bd < want * 0.6) move(i.a + Math.PI, 0.7);
      move(i.a + 1.57 * this.side, 0.6);
      if (this.rng.next() < dt * 0.6) this.side *= -1;
      i.atk = bd < (ranged ? 13 : 3 + foe.r);
      if (bd < 5 && this.rng.next() < dt * 1.5) i.skN++;
      if (p.ult >= 100 && bd < 7) i.ulN++;
    }
    const pz = room.pz && !room.pz.solved ? room.pz : null;
    const calm = !foe || bd > 5 || room.type === 'hybrid' || [...view.enemies.values()].some(e => e.shield);
    // Only one bot works a puzzle, otherwise two of them undo each other's moves.
    const lead = [...view.players.values()].find(q => !q.down);
    if (pz && calm && lead === p) {
      const h = pz.kind === 'seq' && pz.show ? -1 : puzzleHint(pz);
      if (h >= 0) this.go(p, room, pz.nodes[h], 'node', h, move);
    } else if (room.cleared && !p.offers.length) {
      let t = null, ti = -1;
      room.shop.forEach((s, k) => { if (!t && !s.sold[p.id] && s.cost <= p.gold) { t = s; ti = k; } });
      if (t) this.go(p, room, t, 'shop', ti, move);
      else if (room.portals.length) {
        const k = room.portals.length === 1 ? 0 : (room.uid * 7 + 3) % room.portals.length;
        this.go(p, room, room.portals[k], 'portal', k, move);
      }
    }
    for (const h of view.hazards.values()) {
      const d = dist(p, h);
      if (h.k === 'z' || h.t < h.dur * 0.35 || d > (h.k === 'l' ? h.len : h.r) + 0.6) continue;
      i.mx = i.mz = 0; move(h.k === 'l' ? h.a + 1.57 * this.side : d < 0.2 ? this.side : angTo(h, p));
      if (this.rng.next() < dt * 4) i.dashN++;
      break;
    }
    // Wiggle free when progress stalls against geometry.
    if (Math.hypot(i.mx, i.mz) > 0.3 && Math.hypot(p.x - (this.lx ?? 99), p.z - (this.lz ?? 99)) < 0.02) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt);
    this.lx = p.x; this.lz = p.z;
    if (this.stuck > 0.4) { this.stuck = 0; this.wob = 0.5; this.wa = this.rng.next() * 6.28; }
    if (this.wob > 0) { this.wob -= dt; i.mx = Math.sin(this.wa); i.mz = Math.cos(this.wa); }
    const l = Math.hypot(i.mx, i.mz);
    if (l > 1) { i.mx /= l; i.mz /= l; }
    return i;
  }

  go(p, room, t, type, idx, move) {
    this.inp.mx = this.inp.mz = 0;
    const u = nearestUse(room, p);
    if (u && u.t === type && u.i === idx) { if (this.useT <= 0) { this.inp.useN++; this.useT = 0.45; } if (type === 'node') return; }
    move(angTo(p, t));
    for (const o of room.obs) {
      const d = dist(p, o);
      if (d < o.r + 1.1 && Math.hypot(o.x - t.x, o.z - t.z) > 0.1) move(angTo(o, p) + 0.9 * this.side, 0.9);
    }
  }
}
