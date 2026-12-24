// Game rules. Pure logic: no DOM, no rendering, so it runs headless in tests.
import { RNG, TAU, clamp, dist, angTo, angDiff, r2 } from './util.js';
import { WEAPONS, BOONS, META, ENEMIES, ROOMS_PER_FLOOR, FLOORS, MAX_HEAT, COLORS } from './content.js';
import { genPuzzle, genSeq, puzzleTick, puzzleUse } from './puzzle.js';

export const STEP = 1 / 60;
const DASH_T = 0.17, DASH_V = 21, PR = 0.5, MAX_ENEMIES = 18;

export const emptyInput = () => ({ mx: 0, mz: 0, a: 0, ax: 0, az: 0, atk: false, dashN: 0, useN: 0, skN: 0, ulN: 0, seq: 0 });

// ---------- movement shared with client-side prediction ----------
export function collide(o, r, room) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of room.obs) {
      let dx = o.x - b.x, dz = o.z - b.z;
      const m = r + b.r, d2 = dx * dx + dz * dz;
      if (d2 >= m * m) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-4) { dx = 0.7; dz = 0.7; d = 1; }
      o.x = b.x + (dx / d) * m; o.z = b.z + (dz / d) * m;
    }
    if (room.round) {
      const d = Math.hypot(o.x, o.z), m = room.hx - r;
      if (d > m) { o.x *= m / d; o.z *= m / d; }
    } else {
      o.x = clamp(o.x, -room.hx + r, room.hx - r);
      o.z = clamp(o.z, -room.hz + r, room.hz - r);
    }
  }
}

export function stepMove(p, inp, dt, room) {
  const s = p.st;
  let dashed = false;
  if (p.dashC < s.dashN) {
    p.dashRe += dt;
    if (p.dashRe >= s.dashCd) { p.dashRe = 0; p.dashC++; }
  }
  let mx = inp.mx, mz = inp.mz;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  if (inp.dashN !== p.dashSeen) {
    p.dashSeen = inp.dashN;
    if (p.dashC > 0 && p.dashT <= 0) {
      p.dashC--; p.dashT = DASH_T; dashed = true;
      const a = l > 0.1 ? Math.atan2(mx, mz) : p.a;
      p.dx = Math.sin(a); p.dz = Math.cos(a);
    }
  }
  if (p.dashT > 0) {
    p.dashT -= dt;
    p.x += p.dx * DASH_V * dt; p.z += p.dz * DASH_V * dt;
    p.vx = p.dx * 6; p.vz = p.dz * 6;
  } else {
    const spd = 7 * s.move * (inp.atk ? 0.72 : 1), k = Math.min(1, dt * 14);
    p.vx += (mx * spd - p.vx) * k; p.vz += (mz * spd - p.vz) * k;
    p.x += p.vx * dt; p.z += p.vz * dt;
  }
  p.a = inp.a;
  collide(p, PR, room);
  return dashed;
}

export function nearestUse(room, p) {
  let best = null, bd = 1e9;
  const test = (o, t, i, reach) => {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < reach && d < bd) { bd = d; best = { t, i, o }; }
  };
  if (room.pz && !room.pz.solved) room.pz.nodes.forEach((n, i) => test(n, 'node', i, n.k === 'pad' ? 1.9 : 2.2));
  room.portals.forEach((n, i) => test(n, 'portal', i, 2.2));
  room.shop.forEach((n, i) => { if (!n.sold[p.id]) test(n, 'shop', i, 2); });
  return best;
}

// ---------- stats ----------
export function calcStats(p) {
  const s = {
    maxHp: 100, hpMul: 1, dmg: 1, atkSpd: 1, move: 1, crit: 0.05, critDmg: 1.7, armor: 0, skillCd: 1, gold: 1, area: 1,
    burn: 0, chill: 0, shock: 0, killHeal: 0, barrier: 0, dashDmg: 0, thorns: 0, execute: 0, rage: 0, opening: 0, ult: 1,
    mend: 0, dashCd: 1.5, beam: 1, multi: 0, orbit: 0, blast: 0, dashN: 2, react: 1, slow: 0, skillN: 1, storm: 0, steal: 0, luck: 0,
  };
  for (const k in p.meta) if (META[k]) META[k].ap(s, p.meta[k]);
  for (const k in p.boons) if (BOONS[k]) BOONS[k].ap(s, p.boons[k]);
  s.maxHp = Math.round(s.maxHp * s.hpMul);
  s.armor = Math.min(s.armor, 0.6);
  return s;
}

const cleanMeta = m => {
  const o = {};
  for (const k in META) o[k] = clamp(Math.floor(Number(m && m[k]) || 0), 0, META[k].max);
  return o;
};

export class Sim {
  constructor(opt = {}) {
    this.seed = String(opt.seed ?? Date.now());
    this.heat = clamp(Math.floor(opt.heat || 0), 0, MAX_HEAT);
    this.daily = !!opt.daily;
    this.rng = new RNG(this.seed + ':act' + (opt.salt || ''));
    this.players = new Map(); this.enemies = new Map(); this.shots = new Map(); this.hazards = new Map(); this.pickups = new Map();
    this.inputs = new Map();
    this.events = []; this.timers = [];
    this.nid = 1; this.t = 0; this.tick = 0;
    this.floor = 0; this.idx = 0; this.depth = 0; this.kills = 0; this.bosses = 0; this.puzzles = 0;
    this.phase = 'play'; this.over = null; this.slowT = 0; this.go = null;
    this.room = null; this.uid = 0; this.endless = false;
    this.maxDepth = 0;
  }

  // ---------- players ----------
  addPlayer(id, prof = {}, saved = null) {
    const used = new Set([...this.players.values()].map(p => p.slot));
    let slot = 0; while (used.has(slot)) slot++;
    const p = {
      id, slot, name: String(prof.name || 'ผู้เล่น').slice(0, 16), color: COLORS[slot % COLORS.length],
      weapon: WEAPONS[prof.weapon] ? prof.weapon : 'blade', meta: cleanMeta(prof.meta), boons: {},
      x: 0, z: 0, px: 0, pz: 0, a: Math.PI, vx: 0, vz: 0, dx: 0, dz: 1, r: PR,
      hp: 1, bar: 0, down: false, rev: 0, inv: 1.5, gold: 0, shards: 0, ult: 0,
      dashC: 2, dashRe: 0, dashT: 0, dashSeen: 0, useSeen: 0, skSeen: 0, ulSeen: 0, synced: false,
      atkT: 0, wind: 0, combo: 0, comboT: 0, skC: 1, skRe: 0, orbT: 0, stormT: 0, ackSeq: 0,
      offers: [], oid: 1, rerolls: 0, revives: 0, phx: 0, dealt: 0, iv: 1,
    };
    if (saved) {
      for (const k of ['boons', 'gold', 'shards', 'ult', 'rerolls', 'revives', 'phx', 'dealt', 'offers', 'oid']) if (saved[k] !== undefined) p[k] = saved[k];
      p.st = calcStats(p); p.hp = clamp(saved.hp || 1, 1, p.st.maxHp);
    } else {
      p.st = calcStats(p); p.hp = p.st.maxHp;
      p.gold = p.meta.gold * 25; p.rerolls = 1 + p.meta.reroll; p.revives = p.meta.revive;
    }
    p.dashC = p.st.dashN; p.skC = p.st.skillN;
    this.players.set(id, p);
    this.inputs.set(id, emptyInput());
    if (this.room) { this.place(p); p.bar = p.st.barrier; if (!saved && this.depth > 0) this.catchUp(p); }
    return p;
  }
  catchUp(p) { // Late joiners get part of the power everybody else already has.
    const n = Math.min(12, Math.floor(this.depth * 0.6));
    for (let i = 0; i < n; i++) this.offer(p, 0);
    p.gold += this.depth * 6;
  }
  removePlayer(id) {
    this.players.delete(id); this.inputs.delete(id);
    if (this.go && !this.players.size) this.go = null;
    if (this.players.size && this.phase === 'play') this.checkWipe();
  }
  setInput(id, inp) {
    const p = this.players.get(id);
    if (!p || !inp) return;
    const f = v => (Number.isFinite(v) ? v : 0);
    const n = {
      mx: clamp(f(inp.mx), -1, 1), mz: clamp(f(inp.mz), -1, 1), a: f(inp.a) % TAU, ax: clamp(f(inp.ax), -60, 60), az: clamp(f(inp.az), -60, 60),
      atk: !!inp.atk, dashN: f(inp.dashN), useN: f(inp.useN), skN: f(inp.skN), ulN: f(inp.ulN), seq: f(inp.seq),
    };
    if (!p.synced) { p.synced = true; p.dashSeen = n.dashN; p.useSeen = n.useN; p.skSeen = n.skN; p.ulSeen = n.ulN; }
    this.inputs.set(id, n);
  }
  alive() { return [...this.players.values()].filter(p => !p.down); }
  place(p) {
    const n = p.slot;
    p.x = p.px = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1.6; p.z = p.pz = (this.room.round ? this.room.hx : this.room.hz) - 2.2;
    p.vx = p.vz = 0; p.dashT = 0; p.inv = 1.6; p.wind = 0;
    p.warp = (p.warp || 0) + 1;
  }
  recalc(p) {
    const old = p.st.maxHp;
    p.st = calcStats(p);
    if (p.st.maxHp > old && !p.down) p.hp += p.st.maxHp - old;
    p.hp = Math.min(p.hp, p.st.maxHp);
    p.dashC = Math.min(p.dashC, p.st.dashN); p.skC = Math.min(p.skC, p.st.skillN);
    p.iv++;
  }
  heal(p, v) {
    if (p.down || v <= 0) return;
    const b = p.hp; p.hp = Math.min(p.st.maxHp, p.hp + v);
    if (p.hp - b >= 1) this.ev({ t: 'heal', x: r2(p.x), z: r2(p.z), v: Math.round(p.hp - b) });
  }
  ev(e) { this.events.push(e); }

  // ---------- rooms ----------
  start() { this.loadRoom('combat', 'boon'); }

  hpScale() { return (1 + 0.13 * this.depth + 0.0025 * this.depth * this.depth) * (1 + 0.08 * this.heat); }
  dmgScale() { return (1 + 0.035 * this.depth) * (1 + 0.07 * this.heat); }

  loadRoom(type, reward) {
    const rng = new RNG(`${this.seed}:${this.floor}:${this.idx}:${type}`);
    this.enemies.clear(); this.shots.clear(); this.hazards.clear(); this.pickups.clear();
    this.timers = []; this.go = null; this.slowT = 0;
    const diff = clamp(Math.floor(this.depth / 4) + (this.heat >= 5 ? 1 : 0), 0, 6);
    const room = {
      uid: ++this.uid, ver: 1, type, reward, floor: this.floor, idx: this.idx, biome: this.floor % 4, seed: rng.int(1, 1e9),
      round: false, hx: 14, hz: 11, obs: [], pz: null, portals: [], shop: [], cleared: false, boss: 0, waves: 0, bonus: false,
    };
    this.room = room; this.waves = []; this.hybT = 3;
    if (type === 'boss') { room.round = true; room.hx = room.hz = 14; }
    else if (type === 'combat' || type === 'elite') {
      room.round = rng.chance(0.35);
      if (room.round) room.hx = room.hz = rng.range(12, 14); else { room.hx = rng.range(13, 17); room.hz = rng.range(10, 12.5); }
      this.scatter(room, rng);
    } else if (type === 'shop' || type === 'rest') { room.round = true; room.hx = room.hz = 10; }
    if (type === 'puzzle' || type === 'hybrid') {
      room.pz = genPuzzle(rng, type === 'hybrid' ? Math.max(0, diff - 1) : diff, type === 'hybrid' ? rng.pick(['beam', 'beam', 'seq', 'lights']) : undefined);
      this.puzzleObs();
    }
    const n = Math.max(1, this.players.size), co = 1 + 0.35 * (n - 1);
    if (type === 'combat') {
      const cnt = this.depth < 2 ? 2 : this.depth < 12 ? 3 : 4, b = Math.min(3.2 + this.depth * 0.55, 15) * co;
      for (let i = 0; i < cnt; i++) this.waves.push(this.makeWave(rng, b * (0.85 + i * 0.15)));
    } else if (type === 'elite') {
      const pool = Object.keys(ENEMIES).filter(k => !ENEMIES[k].boss && k !== 'wisp' && k !== 'bomber' && ENEMIES[k].d <= this.depth + 3);
      const w = this.makeWave(rng, Math.min(2 + this.depth * 0.3, 8) * co);
      w.unshift({ k: rng.pick(pool), el: rng.pick(['quick', 'split', 'volatile']) });
      if (this.depth > 14) w.unshift({ k: rng.pick(pool), el: rng.pick(['quick', 'split', 'volatile']) });
      this.waves.push(w);
    } else if (type === 'boss') this.waves.push([{ k: 'boss' + (this.floor % FLOORS) }]);
    room.waves = this.waves.length;
    for (const p of this.players.values()) {
      if (p.down) { p.down = false; p.hp = Math.max(1, p.st.maxHp * 0.3); }
      this.place(p); p.bar = p.st.barrier; p.rev = 0; p.orbT = 0; p.iv++;
    }
    if (type === 'shop') this.stock(rng);
    if (type === 'rest') { this.rest = true; for (const p of this.players.values()) this.heal(p, p.st.maxHp * 0.4); }
    if (type === 'shop' || type === 'rest') this.clearRoom(true);
    this.ev({ t: 'room', u: room.uid });
  }

  scatter(room, rng) {
    const n = rng.int(2, 6);
    for (let i = 0, g = 0; i < n && g < 80; g++) {
      const r = rng.range(0.7, 1.25), lx = room.hx - 4, lz = room.hz - 4;
      const x = rng.range(-lx, lx) * (room.round ? 0.7 : 1), z = rng.range(-lz, lz) * (room.round ? 0.7 : 1);
      if (z > room.hz - 5 && Math.abs(x) < 4) continue;
      if (room.obs.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 2.6)) continue;
      room.obs.push({ x: r2(x), z: r2(z), r: r2(r), k: rng.pick(['pillar', 'crystal', 'rock']) }); i++;
    }
  }
  puzzleObs() {
    const pz = this.room.pz;
    for (const n of pz.nodes) if (n.k !== 'pad') this.room.obs.push({ x: n.x, z: n.z, r: 0.75, k: 'pz' });
    if (pz.kind === 'beam') for (const n of [...pz.emit, ...pz.tgt]) this.room.obs.push({ x: n.x, z: n.z, r: 0.8, k: 'pz' });
  }

  makeWave(rng, budget) {
    const list = [], pool = Object.entries(ENEMIES).filter(([, d]) => !d.boss && d.d <= this.depth);
    let turrets = 0;
    while (budget > 0.4 && list.length < 12) {
      const ok = pool.filter(([k, d]) => d.c <= budget + 0.3 && !(k === 'turret' && turrets > 1));
      if (!ok.length) break;
      const k = rng.weighted(ok.map(([key, d]) => [key, 1 + d.d * 0.12]));
      if (k === 'turret') turrets++;
      list.push({ k }); budget -= ENEMIES[k].c;
    }
    if (!list.length) list.push({ k: 'grunt' });
    return list;
  }

  freeSpot(min = 5) {
    const room = this.room, o = { x: 0, z: 0 };
    for (let i = 0; i < 40; i++) {
      if (room.round) { const a = this.rng.range(0, TAU), d = Math.sqrt(this.rng.next()) * (room.hx - 1.5); o.x = Math.sin(a) * d; o.z = Math.cos(a) * d; }
      else { o.x = this.rng.range(-room.hx + 1.5, room.hx - 1.5); o.z = this.rng.range(-room.hz + 1.5, room.hz - 1.5); }
      if (room.obs.some(b => dist(b, o) < b.r + 1.2)) continue;
      if ([...this.players.values()].some(p => dist(p, o) < min)) continue;
      break;
    }
    return o;
  }

  spawn(k, x, z, opt = {}) {
    const d = ENEMIES[k];
    const n = Math.max(1, this.players.size);
    let hp = d.hp * this.hpScale() * (d.boss ? 1 + 0.75 * (n - 1) : 1 + 0.25 * (n - 1));
    if (d.boss) hp *= 1 + 0.25 * Math.floor(this.floor / FLOORS);
    if (opt.el) hp *= 3.6;
    const e = {
      id: this.nid++, k, x, z, px: x, pz: z, a: 0, r: d.r * (opt.el ? 1.35 : 1), hp, mhp: hp, st: 'spawn', t: d.boss ? 1.8 : 0.8, cd: this.rng.range(0.4, 1.4),
      el: opt.el || '', shield: false, dead: false, kx: 0, kz: 0, burnT: 0, burnD: 0, burnP: 0, burnTick: 0, chill: 0, frz: 0, vul: 0, reT: 0, tgt: 0, tgtT: 0,
      dash: 0, dvx: 0, dvz: 0, side: this.rng.chance(0.5) ? 1 : -1, ph: 0, last: '', minion: !!opt.minion, hitBy: 0, spin: 0,
    };
    collide(e, e.r, this.room); e.px = e.x; e.pz = e.z;
    this.enemies.set(e.id, e);
    return e;
  }

  // ---------- main step ----------
  step(dt = STEP) {
    if (this.phase !== 'play') return;
    this.t += dt; this.tick++;
    for (const m of [this.players, this.enemies, this.shots, this.hazards]) for (const o of m.values()) { o.px = o.x; o.pz = o.z; }
    if (this.slowT > 0) this.slowT -= dt;
    const edt = this.slowT > 0 ? dt * 0.35 : dt;
    const due = [];
    this.timers = this.timers.filter(tm => { tm.t -= edt; if (tm.t > 0) return true; due.push(tm); return false; });
    for (const tm of due) { tm.f(); if (this.phase !== 'play') return; }
    for (const p of this.players.values()) this.stepPlayer(p, dt);
    const uid = this.room.uid;
    this.stepUse();
    if (this.room.uid !== uid || this.phase !== 'play') return;
    for (const e of [...this.enemies.values()]) if (!e.dead) this.stepEnemy(e, edt);
    this.separate();
    this.stepShots(dt, edt);
    this.stepHazards(edt);
    this.stepPickups(dt);
    this.stepPuzzle(dt);
    for (const e of [...this.enemies.values()]) if (e.dead) this.enemies.delete(e.id);
    if (this.phase === 'play') this.stepFlow(dt);
  }

  after(t, f, owner) { this.timers.push({ t, f: () => { if (!owner || (!owner.dead && this.enemies.has(owner.id))) f(); } }); }

  stepPlayer(p, dt) {
    const inp = this.inputs.get(p.id), s = p.st;
    p.ackSeq = inp.seq;
    if (p.inv > 0) p.inv -= dt;
    if (p.down) {
      p.dashSeen = inp.dashN; p.skSeen = inp.skN; p.ulSeen = inp.ulN; p.useSeen = inp.useN;
      const near = this.alive().some(q => dist(p, q) < 2.2);
      p.rev = clamp(p.rev + (near ? dt / 3 : -dt / 6), 0, 1);
      if (p.rev >= 1) { p.down = false; p.rev = 0; p.hp = s.maxHp * 0.4; p.inv = 2; this.ev({ t: 'revive', p: p.id, x: r2(p.x), z: r2(p.z) }); }
      return;
    }
    if (stepMove(p, inp, dt, this.room)) {
      this.ev({ t: 'dash', p: p.id });
      p.dashHit = new Set();
      if (s.slow && this.slowT <= 0) p.just = 0.2;
    }
    if (p.just > 0) p.just -= dt;
    if (p.dashT > 0 && s.dashDmg) {
      for (const e of this.enemies.values()) if (!e.dead && !p.dashHit.has(e.id) && dist(e, p) < e.r + 1.1) { p.dashHit.add(e.id); this.hit(e, s.dashDmg * s.dmg, p, { a: p.a, kb: 3, proc: 0.5 }); }
    }
    if (p.skC < s.skillN) {
      p.skRe += dt;
      if (p.skRe >= WEAPONS[p.weapon].cd * s.skillCd) { p.skRe = 0; p.skC++; }
    }
    if (p.atkT > 0) p.atkT -= dt;
    if (p.comboT > 0) { p.comboT -= dt; if (p.comboT <= 0) p.combo = 0; }
    if (p.wind > 0) { p.wind -= dt; if (p.wind <= 0) this.hammerHit(p); }
    if (inp.atk && p.atkT <= 0 && p.dashT <= 0) this.attack(p);
    if (inp.skN !== p.skSeen) { p.skSeen = inp.skN; if (p.skC > 0) { p.skC--; this.skill(p, inp); } }
    if (inp.ulN !== p.ulSeen) { p.ulSeen = inp.ulN; if (p.ult >= 100) { p.ult = 0; this.ultimate(p); } }
    if (s.orbit) {
      p.orbT += dt;
      for (let i = 0; i < s.orbit; i++) {
        const o = orbitPos(p, i, s.orbit, this.t);
        for (const e of this.enemies.values()) {
          if (e.dead || Math.hypot(e.x - o.x, e.z - o.z) > e.r + 0.5) continue;
          e.orb = e.orb || {};
          const key = p.id + '_' + i;
          if ((e.orb[key] || 0) > this.t) continue;
          e.orb[key] = this.t + 0.5;
          this.hit(e, 12 * s.dmg, p, { a: angTo(p, e), kb: 2, proc: 0.5 });
        }
      }
    }
    if (s.storm && this.enemies.size) {
      p.stormT += dt;
      if (p.stormT >= 3) {
        p.stormT = 0;
        const list = this.rng.shuffle([...this.enemies.values()].filter(e => !e.dead && e.st !== 'spawn')).slice(0, 4);
        for (const e of list) { this.ev({ t: 'bolt', x: r2(e.x), z: r2(e.z) }); this.hit(e, 28 * s.dmg, p, { proc: 0 }); }
      }
    }
  }

  // ---------- attacks ----------
  arc(p, range, half, dmg, o) {
    let n = 0;
    for (const e of this.enemies.values()) {
      if (e.dead) continue;
      const d = dist(p, e);
      if (d > range + e.r) continue;
      if (half < Math.PI && d > e.r + 0.6 && Math.abs(angDiff(o.a, angTo(p, e))) > half) continue;
      this.hit(e, dmg, p, { ...o, ka: angTo(p, e) }); n++;
    }
    return n;
  }
  shoot(o) {
    const s = { id: this.nid++, x: 0, z: 0, a: 0, v: 20, r: 0.3, dmg: 1, own: 0, pierce: 0, life: 1.6, k: 'arrow', hits: new Set(), home: 0, splash: 0, proc: 1, src: 0, ...o };
    s.px = s.x; s.pz = s.z;
    if (this.shots.size < 260) this.shots.set(s.id, s);
    return s;
  }
  attack(p) {
    const w = WEAPONS[p.weapon], s = p.st;
    p.atkT = w.rate / s.atkSpd;
    const a = p.a, x = p.x + Math.sin(a) * 0.7, z = p.z + Math.cos(a) * 0.7;
    if (p.weapon === 'blade') {
      const c = p.combo; p.combo = (c + 1) % 3; p.comboT = 0.8;
      const range = (c === 2 ? 3.4 : 2.9) * s.area, dmg = w.dmg * (c === 2 ? 1.8 : 1);
      this.ev({ t: 'atk', p: p.id, w: 'blade', c, r: r2(range), a: r2(a) });
      this.arc(p, range, c === 2 ? 1.25 : 1.05, dmg * s.dmg, { a, kb: c === 2 ? 7 : 3 });
      if (c === 2) this.waves2(p, a);
      if (c === 2) p.atkT *= 1.35;
    } else if (p.weapon === 'bow') {
      this.ev({ t: 'atk', p: p.id, w: 'bow', a: r2(a) });
      const n = 1 + s.multi;
      for (let i = 0; i < n; i++) this.shoot({ x, z, a: a + (i - (n - 1) / 2) * 0.13, v: 27, dmg: w.dmg * s.dmg * (i ? 0.7 : 1), own: p.id, pierce: 1, r: 0.35 * s.area, k: 'arrow', life: 1 });
    } else if (p.weapon === 'staff') {
      this.ev({ t: 'atk', p: p.id, w: 'staff', a: r2(a) });
      const n = 1 + s.multi;
      for (let i = 0; i < n; i++) this.shoot({ x, z, a: a + (i - (n - 1) / 2) * 0.4, v: 16, dmg: w.dmg * s.dmg * (i ? 0.7 : 1), own: p.id, r: 0.4, k: 'orb', life: 1.6, home: 5, splash: 1.7 * s.area });
    } else {
      p.wind = 0.2 / s.atkSpd;
      this.ev({ t: 'atk', p: p.id, w: 'hammer', a: r2(a) });
    }
  }
  waves2(p, a) {
    const s = p.st;
    for (let i = 0; i < s.multi; i++) this.shoot({ x: p.x, z: p.z, a: a + (i - (s.multi - 1) / 2) * 0.35, v: 17, dmg: 15 * s.dmg, own: p.id, r: 0.8 * s.area, k: 'wave', pierce: 9, life: 0.7, proc: 0.5 });
  }
  hammerHit(p) {
    const s = p.st, r = 2.5 * s.area, c = { x: p.x + Math.sin(p.a) * 1.8, z: p.z + Math.cos(p.a) * 1.8, id: p.id };
    this.ev({ t: 'slam', x: r2(c.x), z: r2(c.z), r: r2(r), p: p.id });
    for (const e of this.enemies.values()) if (!e.dead && dist(c, e) < r + e.r) this.hit(e, WEAPONS.hammer.dmg * s.dmg, p, { ka: angTo(p, e), kb: 11 });
    this.waves2(p, p.a);
  }
  skill(p, inp) {
    const s = p.st, a = p.a;
    this.ev({ t: 'skill', p: p.id, w: p.weapon });
    if (p.weapon === 'blade') {
      const spin = () => {
        if (p.down || !this.players.has(p.id)) return;
        this.ev({ t: 'spin', p: p.id, r: r2(4 * s.area) });
        this.arc(p, 4 * s.area, Math.PI, 30 * s.dmg, { a, kb: 6 });
        this.clearShots(p, 4 * s.area);
      };
      spin(); this.timers.push({ t: 0.25, f: spin });
    } else if (p.weapon === 'bow') {
      const n = 7 + s.multi * 2;
      for (let i = 0; i < n; i++) this.shoot({ x: p.x, z: p.z, a: a + (i - (n - 1) / 2) * 0.14, v: 27, dmg: 20 * s.dmg, own: p.id, pierce: 3, r: 0.4 * s.area, k: 'arrow', life: 0.9, proc: 0.7 });
    } else if (p.weapon === 'staff') {
      const c = { x: inp.ax, z: inp.az }, d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > 9) { c.x = p.x + ((c.x - p.x) / d) * 9; c.z = p.z + ((c.z - p.z) / d) * 9; }
      collide(c, 0.5, { ...this.room, obs: [] });
      const R = 4.6 * s.area;
      this.ev({ t: 'hole', x: r2(c.x), z: r2(c.z), r: r2(R) });
      for (let i = 1; i <= 8; i++) this.timers.push({ t: i * 0.14, f: () => {
        if (!this.players.has(p.id)) return;
        const last = i === 8;
        for (const e of this.enemies.values()) {
          const dd = dist(c, e);
          if (e.dead || dd > R + e.r) continue;
          if (last) this.hit(e, 55 * s.dmg, p, { ka: angTo(c, e), kb: 4 });
          else { if (ENEMIES[e.k].m < 50 && dd > 0.6) { e.kx += ((c.x - e.x) / dd) * 5; e.kz += ((c.z - e.z) / dd) * 5; } this.hit(e, 4 * s.dmg, p, { proc: 0.2, kb: 0 }); }
        }
        if (last) this.ev({ t: 'boom', x: r2(c.x), z: r2(c.z), r: r2(R), c: 'violet' });
      } });
    } else {
      const R = 5.4 * s.area;
      this.ev({ t: 'slam', x: r2(p.x), z: r2(p.z), r: r2(R), p: p.id, big: 1 });
      p.inv = Math.max(p.inv, 0.35);
      for (const e of this.enemies.values()) if (!e.dead && dist(p, e) < R + e.r) { this.hit(e, 60 * s.dmg, p, { ka: angTo(p, e), kb: 14 }); if (!ENEMIES[e.k].boss && !e.el) e.frz = Math.max(e.frz, 0.7); }
      this.clearShots(p, R);
    }
  }
  ultimate(p) {
    const s = p.st, R = 10 * s.area;
    p.inv = Math.max(p.inv, 1.2);
    this.ev({ t: 'ult', p: p.id, x: r2(p.x), z: r2(p.z), r: r2(R) });
    this.clearShots(p, 40);
    for (let i = 0; i < 3; i++) this.timers.push({ t: 0.15 + i * 0.2, f: () => {
      if (!this.players.has(p.id)) return;
      this.arc(p, R, Math.PI, 55 * s.dmg, { a: 0, kb: 5, noUlt: true });
    } });
  }
  clearShots(c, r) { for (const s of [...this.shots.values()]) if (!s.own && dist(s, c) < r) this.shots.delete(s.id); }

  // ---------- damage ----------
  hit(e, dmg, p, o = {}) {
    if (e.dead || e.st === 'spawn') return 0;
    if (e.shield) { this.ev({ t: 'block', x: r2(e.x), z: r2(e.z) }); return 0; }
    const s = p ? p.st : null, proc = o.proc ?? 1;
    let crit = false;
    if (s) {
      if (s.rage) dmg *= 1 + s.rage * (1 - p.hp / s.maxHp);
      if (s.opening && e.hp > e.mhp * 0.9) dmg *= 1 + s.opening;
      if (!o.flat && this.rng.chance(s.crit)) { crit = true; dmg *= s.critDmg; }
    }
    if (e.vul > 0) dmg *= 1.3;
    if (e.k === 'knight' && p && e.frz <= 0 && !o.flat && Math.abs(angDiff(e.a, angTo(e, p))) < 0.95) { dmg *= 0.25; this.ev({ t: 'block', x: r2(e.x), z: r2(e.z) }); }
    e.hp -= dmg; e.hitBy = this.t;
    this.ev({ t: 'hit', e: e.id, x: r2(e.x), z: r2(e.z), v: Math.max(1, Math.round(dmg)), c: crit ? 1 : 0 });
    if (o.kb) { const a = o.ka ?? o.a ?? 0, k = o.kb / ENEMIES[e.k].m; e.kx += Math.sin(a) * k; e.kz += Math.cos(a) * k; }
    if (p) {
      p.dealt += dmg;
      if (!o.noUlt) p.ult = Math.min(100, p.ult + (dmg / this.hpScale()) * 0.075 * s.ult);
      if (s.steal && !p.down) p.hp = Math.min(s.maxHp, p.hp + Math.min(dmg * s.steal, 3));
      if (e.hp > 0 && proc > 0) this.elements(e, dmg, p, proc);
      if (s.execute && !ENEMIES[e.k].boss && e.hp > 0 && e.hp < e.mhp * s.execute) e.hp = 0;
    }
    if (e.hp <= 0 && !e.dead) this.kill(e, p);
    else if (ENEMIES[e.k].boss) this.bossPhase(e);
    return dmg;
  }
  elements(e, dmg, p, proc) {
    const s = p.st, boss = ENEMIES[e.k].boss;
    if (s.burn) {
      const dps = dmg * 0.22 * s.burn * proc;
      e.burnT = 3; e.burnD = Math.max(e.burnD, dps); e.burnP = p.id;
    }
    if (s.chill && e.frz <= 0) {
      e.chill += (boss || e.el ? 5 : 20) * s.chill * proc;
      if (e.chill >= 100) {
        e.chill = 0; e.frz = boss ? 0.6 : e.el ? 0.8 : 1.5;
        this.ev({ t: 'freeze', x: r2(e.x), z: r2(e.z) });
        if (e.burnT > 0) { e.burnT = 0; this.reaction('steam', e, dmg * 1.2, 3.2, p); }
      }
    }
    if (s.shock && !e.dead && this.rng.chance(0.18 * s.shock * proc)) {
      const near = [...this.enemies.values()].filter(q => q !== e && !q.dead && q.st !== 'spawn' && dist(q, e) < 6.5).sort((a, b) => dist(a, e) - dist(b, e)).slice(0, 3);
      const pts = [[r2(e.x), r2(e.z)], ...near.map(q => [r2(q.x), r2(q.z)])];
      this.ev({ t: 'chain', pts });
      if (e.burnT > 0) this.reaction('overload', e, dmg * 0.8, 2.8, p);
      if (e.chill > 25 || e.frz > 0) { if (e.vul <= 0) this.ev({ t: 'react', k: 'super', x: r2(e.x), z: r2(e.z), r: 1 }); e.vul = 3; }
      this.hit(e, dmg * 0.35, p, { proc: 0, flat: true });
      for (const q of near) this.hit(q, dmg * 0.45, p, { proc: 0, flat: true });
    }
  }
  reaction(k, e, dmg, r, p) {
    if (e.reT > this.t) return;
    e.reT = this.t + 0.8;
    this.ev({ t: 'react', k, x: r2(e.x), z: r2(e.z), r });
    for (const q of [...this.enemies.values()]) if (!q.dead && dist(q, e) < r + q.r) this.hit(q, dmg * p.st.react, p, { proc: 0, flat: true });
  }
  kill(e, p) {
    e.dead = true; e.hp = 0;
    const d = ENEMIES[e.k];
    this.kills++;
    this.ev({ t: 'die', e: e.id, k: e.k, x: r2(e.x), z: r2(e.z), r: e.r, b: d.boss ? 1 : 0 });
    for (const h of [...this.hazards.values()]) if (h.own === e.id) this.hazards.delete(h.id);
    if (!e.minion) for (const q of this.players.values()) this.gold(q, d.g * (e.el ? 5 : 1) * (0.8 + this.rng.next() * 0.4));
    if (p && p.st.killHeal) this.heal(p, p.st.killHeal);
    if (p && p.st.blast) {
      this.ev({ t: 'boom', x: r2(e.x), z: r2(e.z), r: 2.6, c: 'gold' });
      for (const q of [...this.enemies.values()]) if (!q.dead && dist(q, e) < 2.6 + q.r) this.hit(q, 18 * p.st.blast * p.st.dmg, p, { proc: 0, flat: true });
    }
    if (e.el === 'split') for (let i = 0; i < 4; i++) this.spawn('wisp', e.x + Math.sin(i * 1.57) * 1.2, e.z + Math.cos(i * 1.57) * 1.2, { minion: true });
    if (e.el === 'volatile') this.hazard({ k: 'c', x: e.x, z: e.z, r: 3.6, dur: 1.1, dmg: 26 });
    if (!d.boss && !e.minion && this.rng.chance(e.el ? 1 : 0.045)) { const id = this.nid++; this.pickups.set(id, { id, x: e.x, z: e.z, k: 'heart', life: 14 }); }
    if (d.boss) {
      this.bosses++;
      this.timers = []; this.hazards.clear();
      this.clearShots(e, 99);
      if (this.room.pz) this.dropPuzzle();
      for (const q of [...this.enemies.values()]) if (!q.dead && q !== e) this.kill(q, null);
      for (const q of this.players.values()) q.shards += 12;
    }
  }
  gold(p, v) { p.gold += Math.max(1, Math.round(v * p.st.gold)); p.iv++; }

  hurt(p, dmg, src) {
    if (p.down || this.phase !== 'play') return false;
    if (p.dashT > 0) {
      if (p.just > 0) { p.just = 0; this.slowT = 1.5; this.ev({ t: 'slow' }); }
      return false;
    }
    if (p.inv > 0) return false;
    let v = dmg * this.dmgScale() * (1 - p.st.armor);
    p.inv = 0.55;
    if (p.bar > 0) { const b = Math.min(p.bar, v); p.bar -= b; v -= b; }
    p.hp -= v;
    this.ev({ t: 'hurt', p: p.id, x: r2(p.x), z: r2(p.z), v: Math.round(v) });
    if (p.st.thorns) {
      this.ev({ t: 'boom', x: r2(p.x), z: r2(p.z), r: 3, c: 'gold' });
      for (const e of [...this.enemies.values()]) if (!e.dead && dist(e, p) < 3 + e.r) this.hit(e, p.st.thorns * p.st.dmg, p, { ka: angTo(p, e), kb: 6, proc: 0 });
    }
    if (p.hp <= 0) this.fall(p);
    return true;
  }
  fall(p) {
    p.hp = 0;
    const back = f => { p.hp = p.st.maxHp * f; p.inv = 2.5; p.iv++; this.clearShots(p, 8); this.ev({ t: 'phoenix', p: p.id, x: r2(p.x), z: r2(p.z) }); };
    if (p.boons.phoenix && !p.phx) { p.phx = 1; back(0.6); return; }
    if (p.revives > 0) { p.revives--; back(0.4); return; }
    p.down = true; p.rev = 0; p.wind = 0; p.vx = p.vz = 0;
    this.ev({ t: 'down', p: p.id, x: r2(p.x), z: r2(p.z) });
    this.checkWipe();
  }
  checkWipe() { if (!this.alive().length) this.finish(false); }
  finish(win) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    const res = {};
    for (const p of this.players.values()) {
      const base = this.maxDepth * 3 + p.shards + (win ? 60 : 0);
      res[p.id] = { shards: Math.round(base * (1 + 0.15 * this.heat)), dealt: Math.round(p.dealt) };
    }
    this.over = { win, floor: this.floor, idx: this.idx, depth: this.maxDepth, kills: this.kills, bosses: this.bosses, puzzles: this.puzzles, time: Math.round(this.t), heat: this.heat, res };
    this.ev({ t: 'over', o: this.over });
  }

  // ---------- enemies ----------
  hazard(o) {
    const h = { id: this.nid++, k: 'c', x: 0, z: 0, r: 1, a: 0, len: 0, w: 0, t: 0, dur: 0.6, dmg: 10, own: 0, spin: 0, live: 0, kb: 0, ...o };
    h.px = h.x; h.pz = h.z;
    if (this.hazards.size < 140) this.hazards.set(h.id, h);
    return h;
  }
  target(e, dt) {
    e.tgtT -= dt;
    let p = this.players.get(e.tgt);
    if (!p || p.down || e.tgtT <= 0) {
      e.tgtT = 0.7; let bd = 1e9; p = null;
      for (const q of this.players.values()) { if (q.down) continue; const d = dist(q, e); if (d < bd) { bd = d; p = q; } }
      e.tgt = p ? p.id : 0;
    }
    return p;
  }
  walk(e, a, spd, dt) {
    const v = spd * (e.chill > 0 ? 0.75 : 1) * (e.el === 'quick' ? 1.35 : 1);
    // Steer around round obstacles that sit straight ahead.
    let na = a;
    const fx = Math.sin(a), fz = Math.cos(a);
    for (const b of this.room.obs) {
      const ox = b.x - e.x, oz = b.z - e.z, f = ox * fx + oz * fz;
      if (f < 0 || f > b.r + e.r + 1.4) continue;
      const side = ox * fz - oz * fx;
      if (Math.abs(side) < b.r + e.r + 0.15) { na = a + (side > 0 ? -1 : 1) * 1.15; break; }
    }
    e.x += Math.sin(na) * v * dt; e.z += Math.cos(na) * v * dt;
  }

  stepEnemy(e, dt) {
    const d = ENEMIES[e.k];
    if (e.burnT > 0) {
      e.burnT -= dt; e.burnTick += dt;
      if (e.burnTick >= 0.5) { e.burnTick = 0; const p = this.players.get(e.burnP); this.hit(e, e.burnD * 0.5, p || null, { proc: 0, flat: true, noUlt: true }); if (e.dead) return; }
    } else e.burnD = 0;
    if (e.vul > 0) e.vul -= dt;
    if (e.chill > 0) e.chill = Math.max(0, e.chill - dt * 6);
    e.x += e.kx * dt; e.z += e.kz * dt;
    const f = Math.max(0, 1 - dt * 7); e.kx *= f; e.kz *= f;
    if (e.frz > 0) { e.frz -= dt; collide(e, e.r, this.room); return; }
    e.t -= dt; e.cd -= dt;
    if (e.st === 'spawn') {
      if (e.t <= 0) { e.st = 'move'; e.t = 0; }
      return;
    }
    const p = this.target(e, dt);
    if (!p) return;
    const D = dist(e, p), A = angTo(e, p);
    if (d.boss) this.boss(e, p, D, A, dt);
    else this.mob(e, d, p, D, A, dt);
    collide(e, e.r, this.room);
  }

  mob(e, d, p, D, A, dt) {
    const turn = (rate = 8) => { e.a += clamp(angDiff(e.a, A), -rate * dt, rate * dt); };
    const wind = t => { e.st = 'wind'; e.t = t; }, rest = t => { e.st = 'rec'; e.t = t; };
    const q = e.el === 'quick' ? 0.75 : 1;
    if (e.st === 'rec') { if (e.k !== 'charger') turn(3); if (e.t <= 0) e.st = 'move'; return; }
    switch (e.k) {
      case 'grunt':
        if (e.st === 'wind') { if (e.t <= 0) rest(0.55 * q); return; }
        turn(); this.walk(e, A, d.spd, dt);
        if (D < 2.1 && e.cd <= 0) {
          e.a = A; e.cd = 1.2 * q; wind(0.55 * q);
          this.hazard({ k: 'cone', x: e.x, z: e.z, r: 2.6 * (e.el ? 1.3 : 1), a: A, w: 1.9, dur: 0.55 * q, dmg: d.dmg, own: e.id });
        }
        break;
      case 'wisp':
        turn(12);
        this.walk(e, A + Math.sin(this.t * 4 + e.id) * 0.6, d.spd, dt);
        if (D < e.r + p.r + 0.1 && e.cd <= 0) { e.cd = 0.9; this.hurt(p, d.dmg, e); e.kx -= Math.sin(A) * 9; e.kz -= Math.cos(A) * 9; }
        break;
      case 'archer':
        turn();
        if (e.st === 'wind') {
          if (e.t <= 0) {
            this.shoot({ x: e.x, z: e.z, a: e.a, v: 14, dmg: d.dmg, r: 0.28, k: 'shard', life: 2.4 });
            if (e.el) for (const o of [-0.25, 0.25]) this.shoot({ x: e.x, z: e.z, a: e.a + o, v: 14, dmg: d.dmg, r: 0.28, k: 'shard', life: 2.4 });
            e.cd = 1.7 * q; rest(0.35);
          }
          return;
        }
        if (D > 9.5) this.walk(e, A, d.spd, dt); else if (D < 5.5) this.walk(e, A + Math.PI, d.spd, dt); else this.walk(e, A + 1.57 * e.side, d.spd * 0.55, dt);
        if (this.rng.chance(dt * 0.3)) e.side *= -1;
        if (D < 12 && e.cd <= 0) wind(0.6 * q);
        break;
      case 'bomber':
        if (e.st === 'wind') { if (e.t <= 0) { this.kill(e, null); } return; }
        turn(); this.walk(e, A, d.spd, dt);
        if (D < 1.9) { wind(0.75); this.hazard({ k: 'c', x: e.x, z: e.z, r: 2.7, dur: 0.75, dmg: d.dmg, boom: 1 }); }
        break;
      case 'charger':
        if (e.st === 'wind') {
          if (e.t <= 0) { e.st = 'dash'; e.t = 0.6; e.dvx = Math.sin(e.a) * 19; e.dvz = Math.cos(e.a) * 19; e.dash = 0; this.ev({ t: 'charge', x: r2(e.x), z: r2(e.z) }); }
          return;
        }
        if (e.st === 'dash') {
          e.x += e.dvx * dt; e.z += e.dvz * dt;
          for (const pl of this.players.values()) if (!pl.down && dist(pl, e) < e.r + pl.r + 0.15) this.hurt(pl, d.dmg, e);
          if (e.t <= 0) rest(0.9 * q);
          return;
        }
        turn(5); this.walk(e, D > 7 ? A : A + 1.3 * e.side, d.spd, dt);
        if (D < 10 && e.cd <= 0) {
          e.a = A; e.cd = 2.6 * q; wind(0.75 * q);
          this.hazard({ k: 'l', x: e.x, z: e.z, a: A, len: 11.4, w: 1.9, dur: 0.75 * q, dmg: 0, own: e.id });
        }
        break;
      case 'mage':
        turn();
        if (e.st === 'wind') { if (e.t <= 0) rest(0.6); return; }
        if (D < 6) this.walk(e, A + Math.PI, d.spd, dt); else if (D > 11) this.walk(e, A, d.spd, dt); else this.walk(e, A + 1.57 * e.side, d.spd * 0.5, dt);
        if (e.cd <= 0) {
          e.cd = 3.2 * q; wind(0.9);
          for (let i = 0; i < 3; i++) this.after(i * 0.32, () => {
            const t = this.players.get(e.tgt);
            if (t && !t.down) this.hazard({ k: 'c', x: t.x + t.vx * 0.25, z: t.z + t.vz * 0.25, r: 2.1, dur: 0.95, dmg: d.dmg, boom: 1 });
          }, e);
        }
        break;
      case 'knight':
        if (e.st === 'wind') { if (e.t <= 0) rest(1.1 * q); return; }
        turn(1.9); this.walk(e, A, d.spd * (D < 2 ? 0 : 1), dt);
        if (D < 3 && e.cd <= 0 && Math.abs(angDiff(e.a, A)) < 0.6) {
          e.cd = 2 * q; wind(0.7 * q);
          this.hazard({ k: 'cone', x: e.x, z: e.z, r: 4, a: e.a, w: 1.7, dur: 0.7 * q, dmg: d.dmg, own: e.id });
        }
        break;
      case 'turret':
        e.a += dt * 1.2;
        if (e.cd <= 0) {
          e.cd = 0.5 * q; e.ph++;
          if (e.ph % 9 < 6) for (let i = 0; i < 3; i++) this.shoot({ x: e.x, z: e.z, a: e.a + (i * TAU) / 3, v: 7.5, dmg: d.dmg, r: 0.32, k: 'orbE', life: 3 });
        }
        break;
      case 'summoner':
        turn();
        if (e.st === 'wind') {
          if (e.t <= 0) {
            for (let i = 0; i < 3 && this.enemies.size < MAX_ENEMIES; i++) this.spawn('wisp', e.x + Math.sin(i * 2.1) * 1.6, e.z + Math.cos(i * 2.1) * 1.6, { minion: true });
            rest(0.8);
          }
          return;
        }
        if (D < 7.5) this.walk(e, A + Math.PI, d.spd, dt); else this.walk(e, A + 1.57 * e.side, d.spd * 0.5, dt);
        if (e.cd <= 0) { e.cd = 6 * q; if ([...this.enemies.values()].filter(x => x.minion).length < 6) wind(1.1); }
        break;
    }
  }

  // ---------- bosses ----------
  bossPhase(e) {
    if (e.ph >= 1 || e.hp > e.mhp * 0.5 || e.hp <= 0) return;
    e.ph = 1; e.shield = true; e.frz = 0; e.st = 'rec'; e.t = 0.9; e.spin = 0;
    this.timers = [];
    for (const h of [...this.hazards.values()]) if (h.own === e.id) this.hazards.delete(h.id);
    const diff = clamp(this.floor, 0, 5);
    const pz = genSeq(this.rng, diff, 9.5, 9.5);
    pz.solved = false; pz.t = 0; pz.hint = false; pz.clock = -0.6;
    this.room.pz = pz; this.puzzleObs(); this.room.ver++;
    this.ev({ t: 'shield', x: r2(e.x), z: r2(e.z) });
  }
  dropPuzzle() {
    this.room.pz = null;
    this.room.obs = this.room.obs.filter(o => o.k !== 'pz');
    this.room.ver++;
  }
  radial(e, n, off, o = {}) { for (let i = 0; i < n; i++) this.shoot({ x: e.x, z: e.z, a: off + (i / n) * TAU, v: 8, dmg: 12, r: 0.34, k: 'orbE', life: 3.6, ...o }); }

  boss(e, p, D, A, dt) {
    const d = ENEMIES[e.k], fast = (e.ph >= 1 ? 0.8 : 1) * (e.shield ? 1.6 : 1), rng = this.rng;
    if (e.st === 'wind') { if (e.spin) e.a += e.spin * dt; if (e.t <= 0) { e.st = 'rec'; e.t = 0.5 * fast; e.spin = 0; } return; }
    if (e.st === 'dash') {
      e.x += e.dvx * dt; e.z += e.dvz * dt;
      for (const pl of this.players.values()) if (!pl.down && dist(pl, e) < e.r + pl.r + 0.2) this.hurt(pl, d.dmg, e);
      if (e.t <= 0) { e.st = 'rec'; e.t = 0.7; }
      return;
    }
    if (e.st === 'rec') { if (e.t <= 0) e.st = 'move'; return; }
    if (e.st === 'stun') { if (e.t <= 0) e.st = 'move'; return; }
    e.a += clamp(angDiff(e.a, A), -4 * dt, 4 * dt);
    if (D > 4) this.walk(e, A, d.spd, dt);
    if (e.cd > 0) return;
    const wind = t => { e.st = 'wind'; e.t = t; };
    const sets = {
      boss0: D < 5 ? ['slam', 'ring', 'charge'] : ['charge', 'rocks', 'ring'],
      boss1: ['fan', 'blizzard', 'blink', 'minions', 'ring'],
      boss2: ['meteor', 'sweep', 'charge', 'spiral'],
      boss3: ['cross', 'spiral', 'meteor', 'fan', 'blink', 'ring'],
    };
    const mv = rng.pick(sets[e.k].filter(m => m !== e.last));
    e.last = mv; e.cd = (e.k === 'boss3' ? 1.1 : 1.4) * fast;
    this.ev({ t: 'cast', e: e.id, k: mv });
    switch (mv) {
      case 'slam':
        e.a = A; wind(0.85);
        this.hazard({ k: 'c', x: e.x + Math.sin(A) * 2.4, z: e.z + Math.cos(A) * 2.4, r: 4, dur: 0.8, dmg: d.dmg, own: e.id, boom: 1 });
        if (e.ph) this.after(0.85, () => this.radial(e, 12, rng.next()), e);
        break;
      case 'ring':
        wind(1.5);
        this.hazard({ k: 'c', x: e.x, z: e.z, r: 4.2, dur: 0.75, dmg: d.dmg, own: e.id, boom: 1 });
        this.after(0.7, () => this.hazard({ k: 'ring', x: e.x, z: e.z, r: 8.2, w: 4.2, dur: 0.75, dmg: d.dmg, own: e.id, boom: 1 }), e);
        break;
      case 'charge':
        e.a = A; wind(5);
        this.hazard({ k: 'l', x: e.x, z: e.z, a: A, len: 15, w: e.r * 2, dur: 0.85, dmg: 0, own: e.id });
        this.after(0.85, () => { e.st = 'dash'; e.t = 0.62; e.dvx = Math.sin(e.a) * 22; e.dvz = Math.cos(e.a) * 22; this.ev({ t: 'charge', x: r2(e.x), z: r2(e.z) }); }, e);
        break;
      case 'rocks':
        wind(1.2);
        for (let i = 0; i < 3; i++) this.after(0.4 + i * 0.3, () => this.radial(e, 10, i * 0.31, { v: 9, dmg: 11, k: 'orbE' }), e);
        break;
      case 'fan':
        wind(1.3);
        for (let i = 0; i < 3; i++) this.after(0.45 + i * 0.32, () => {
          const t = this.players.get(e.tgt); if (!t) return;
          const a = angTo(e, t); e.a = a;
          for (let j = -3; j <= 3; j++) this.shoot({ x: e.x, z: e.z, a: a + j * 0.19 + (i % 2) * 0.095, v: 11.5, dmg: 12, r: 0.3, k: 'shard', life: 2.6 });
        }, e);
        break;
      case 'blizzard':
      case 'meteor': {
        wind(1.6);
        const n = 9 + (e.ph ? 4 : 0);
        for (let i = 0; i < n; i++) this.after(i * 0.13, () => {
          const al = this.alive(); if (!al.length) return;
          const t = rng.pick(al), s = { x: t.x + rng.range(-4.5, 4.5) * (i % 3 ? 1 : 0.1), z: t.z + rng.range(-4.5, 4.5) * (i % 3 ? 1 : 0.1) };
          collide(s, 0.5, { ...this.room, obs: [] });
          this.hazard({ k: 'c', x: s.x, z: s.z, r: 2.1, dur: 1, dmg: d.dmg * 0.9, own: e.id, boom: 1, fall: 1 });
        }, e);
        break;
      }
      case 'blink': {
        wind(1);
        this.ev({ t: 'blink', x: r2(e.x), z: r2(e.z) });
        const s = this.freeSpot(4); e.x = e.px = s.x; e.z = e.pz = s.z; e.warp = (e.warp || 0) + 1;
        this.ev({ t: 'blink', x: r2(e.x), z: r2(e.z) });
        this.after(0.55, () => this.radial(e, 16, rng.next(), { v: 7.5, dmg: 11, k: 'shard' }), e);
        break;
      }
      case 'minions':
        wind(0.9);
        for (let i = 0; i < 3 && this.enemies.size < 8; i++) { const s = this.freeSpot(3); this.spawn(this.depth > 12 ? rng.pick(['grunt', 'archer', 'wisp']) : 'wisp', s.x, s.z, { minion: true }); }
        break;
      case 'sweep': {
        const dir = rng.chance(0.5) ? 1 : -1;
        e.a = A - dir * 1.1; wind(2.5);
        this.hazard({ k: 'z', x: e.x, z: e.z, a: e.a, len: 24, w: 1.3, dur: 0.8, live: 1.6, spin: dir * 1.35, dmg: d.dmg * 0.8, own: e.id });
        break;
      }
      case 'cross': {
        wind(4.2); const n = e.ph ? 4 : 3, spin = (rng.chance(0.5) ? 1 : -1) * 0.75;
        for (let i = 0; i < n; i++) this.hazard({ k: 'z', x: e.x, z: e.z, a: A + 0.5 + (i * TAU) / n, len: 24, w: 1.1, dur: 1, live: 3, spin, dmg: d.dmg * 0.75, own: e.id });
        break;
      }
      case 'spiral':
        wind(2.4);
        for (let i = 0; i < 20; i++) this.after(0.3 + i * 0.1, () => { for (let j = 0; j < 3; j++) this.shoot({ x: e.x, z: e.z, a: i * 0.33 + (j * TAU) / 3, v: 7.5, dmg: 11, r: 0.32, k: 'orbE', life: 3.4 }); }, e);
        break;
    }
  }

  separate() {
    const l = [...this.enemies.values()].filter(e => !e.dead);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j], m = a.r + b.r;
      let dx = b.x - a.x, dz = b.z - a.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= m * m) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
      const ma = ENEMIES[a.k].m, mb = ENEMIES[b.k].m, push = (m - Math.min(d, m)) * 0.5, wa = mb / (ma + mb);
      a.x -= (dx / d) * push * wa; a.z -= (dz / d) * push * wa;
      b.x += (dx / d) * push * (1 - wa); b.z += (dz / d) * push * (1 - wa);
    }
    for (const e of l) collide(e, e.r, this.room);
  }

  // ---------- projectiles, hazards, pickups ----------
  stepShots(dt, edt) {
    const room = this.room;
    for (const s of [...this.shots.values()]) {
      if (!this.shots.has(s.id)) continue;
      const t = s.own ? dt : edt;
      s.life -= t;
      if (s.home) {
        let best = null, bd = 8;
        for (const e of this.enemies.values()) { if (e.dead || e.st === 'spawn') continue; const d = dist(e, s); if (d < bd && Math.abs(angDiff(s.a, angTo(s, e))) < 1.4) { bd = d; best = e; } }
        if (best) s.a += clamp(angDiff(s.a, angTo(s, best)), -s.home * t, s.home * t);
      }
      s.x += Math.sin(s.a) * s.v * t; s.z += Math.cos(s.a) * s.v * t;
      let end = s.life <= 0;
      const out = room.round ? Math.hypot(s.x, s.z) > room.hx + 0.5 : Math.abs(s.x) > room.hx + 0.5 || Math.abs(s.z) > room.hz + 0.5;
      if (out) end = true;
      if (!end && s.k !== 'wave') for (const b of room.obs) if (Math.hypot(s.x - b.x, s.z - b.z) < b.r + s.r * 0.4) { end = true; break; }
      if (!end) {
        if (s.own) {
          const p = this.players.get(s.own);
          if (!p) end = true;
          else for (const e of this.enemies.values()) {
            if (e.dead || e.st === 'spawn' || s.hits.has(e.id) || dist(e, s) > e.r + s.r) continue;
            s.hits.add(e.id);
            if (s.splash) { end = true; break; }
            this.hit(e, s.dmg, p, { ka: s.a, kb: 3, proc: s.proc });
            if (s.pierce-- <= 0) { end = true; break; }
          }
        } else for (const p of this.players.values()) {
          if (p.down || dist(p, s) > p.r + s.r) continue;
          if (this.hurt(p, s.dmg, null)) { end = true; break; }
        }
      }
      if (end) {
        this.shots.delete(s.id);
        const p = s.own && this.players.get(s.own);
        if (s.splash && p) {
          this.ev({ t: 'pop', x: r2(s.x), z: r2(s.z), r: r2(s.splash), k: s.k });
          for (const e of [...this.enemies.values()]) if (!e.dead && dist(e, s) < s.splash + e.r) this.hit(e, s.dmg, p, { ka: angTo(s, e), kb: 2, proc: s.proc });
        } else this.ev({ t: 'pop', x: r2(s.x), z: r2(s.z), r: 0.4, k: s.k });
      }
    }
  }

  inside(h, p) {
    const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz), pr = p.r * 0.5;
    if (h.k === 'c') return d < h.r + pr;
    if (h.k === 'ring') return d < h.r + pr && d > h.w - pr;
    if (h.k === 'cone') return d < h.r + pr && (d < 0.8 || Math.abs(angDiff(h.a, Math.atan2(dx, dz))) < h.w / 2);
    const u = dx * Math.sin(h.a) + dz * Math.cos(h.a), v = dx * Math.cos(h.a) - dz * Math.sin(h.a);
    return u > 0 && u < h.len && Math.abs(v) < h.w / 2 + pr;
  }
  stepHazards(dt) {
    for (const h of [...this.hazards.values()]) {
      if (!this.hazards.has(h.id)) continue;
      if (h.own) {
        const e = this.enemies.get(h.own);
        if (!e || e.dead) { this.hazards.delete(h.id); continue; }
        if (e.frz > 0) continue; // Freezing an attacker pauses its attack.
        if (h.k === 'z') { h.x = e.x; h.z = e.z; }
      }
      h.t += dt;
      if (h.k === 'z') {
        if (h.t < h.dur) continue;
        h.a += h.spin * dt;
        for (const p of this.players.values()) if (!p.down && this.inside(h, p)) this.hurt(p, h.dmg, null);
        if (h.t >= h.dur + h.live) this.hazards.delete(h.id);
        continue;
      }
      if (h.t < h.dur) continue;
      this.hazards.delete(h.id);
      if (h.dmg > 0) for (const p of this.players.values()) if (!p.down && this.inside(h, p)) this.hurt(p, h.dmg, null);
      this.ev({ t: 'haz', k: h.k, x: r2(h.x), z: r2(h.z), r: r2(h.r), a: r2(h.a), w: h.w, b: h.boom || 0 });
    }
  }
  stepPickups(dt) {
    for (const k of [...this.pickups.values()]) {
      k.life -= dt;
      if (k.life <= 0) { this.pickups.delete(k.id); continue; }
      for (const p of this.players.values()) if (!p.down && p.hp < p.st.maxHp && dist(p, k) < 1.3) { this.heal(p, p.st.maxHp * 0.12); this.pickups.delete(k.id); break; }
    }
  }

  // ---------- puzzles ----------
  stepPuzzle(dt) {
    const pz = this.room.pz;
    if (!pz) return;
    if (puzzleTick(pz, dt)) this.room.ver++;
    if (pz.kind === 'beam') {
      this.beamT = (this.beamT || 0) - dt;
      if (this.beamT <= 0 && this.enemies.size) {
        this.beamT = 0.25;
        const p = this.alive()[0];
        if (p) for (const [x1, z1, x2, z2] of pz.segs) for (const e of this.enemies.values()) {
          if (e.dead) continue;
          const lx = x2 - x1, lz = z2 - z1, L = lx * lx + lz * lz || 1, u = clamp(((e.x - x1) * lx + (e.z - z1) * lz) / L, 0, 1);
          if (Math.hypot(e.x - x1 - lx * u, e.z - z1 - lz * u) < e.r + 0.35) this.hit(e, 9 * p.st.beam * this.hpScale() ** 0.8, p, { proc: 0, flat: true, noUlt: true });
        }
      }
    }
  }
  stepUse() {
    for (const p of [...this.players.values()]) {
      const inp = this.inputs.get(p.id);
      if (!inp || inp.useN === p.useSeen) continue;
      p.useSeen = inp.useN;
      if (p.down) continue;
      const u = nearestUse(this.room, p);
      if (!u) continue;
      if (u.t === 'node') this.useNode(u.i, u.o, p);
      else if (u.t === 'shop') this.buy(p, u.i);
      else if (u.t === 'portal') {
        if (this.players.size === 1) { this.travel(u.i); return; }
        if (!this.go) { this.go = { i: u.i, t: 4 }; this.ev({ t: 'go', i: u.i, p: p.id }); }
        else if (this.go.i !== u.i) this.go.i = u.i;
      }
    }
  }
  useNode(i, n, p) {
    const pz = this.room.pz, res = puzzleUse(pz, i);
    if (res === 'none') return;
    this.room.ver++;
    this.ev({ t: 'node', r: res, x: r2(n.x), z: r2(n.z), n: i });
    if (res === 'bad') {
      const boss = [...this.enemies.values()].some(e => e.shield);
      if (!boss) this.after(0.4, () => { for (let j = 0; j < 2; j++) if (this.room.pz === pz && !pz.solved && this.enemies.size < 8) { const s = this.freeSpot(3); this.spawn('wisp', s.x, s.z, { minion: true }); } });
    }
    if (res !== 'solved') return;
    this.puzzles++;
    this.room.bonus = pz.t <= pz.par;
    this.ev({ t: 'solved', x: r2(n.x), z: r2(n.z), b: this.room.bonus ? 1 : 0 });
    const boss = [...this.enemies.values()].find(e => e.shield);
    if (boss) {
      boss.shield = false; boss.st = 'stun'; boss.t = 4.5; boss.spin = 0;
      for (const h of [...this.hazards.values()]) if (h.own === boss.id) this.hazards.delete(h.id);
      this.timers = [];
      this.ev({ t: 'break', x: r2(boss.x), z: r2(boss.z) });
      this.dropPuzzle();
    } else if (this.room.type === 'hybrid') {
      this.ev({ t: 'ult', p: p.id, x: 0, z: 0, r: 16 });
      for (const e of [...this.enemies.values()]) if (!e.dead) { e.st = e.st === 'spawn' ? 'move' : e.st; this.hit(e, 9999, null, { flat: true }); }
      this.shots.clear(); this.hazards.clear(); this.timers = [];
    }
  }

  // ---------- run flow ----------
  stepFlow(dt) {
    const r = this.room;
    if (r.cleared) {
      if (this.go) { this.go.t -= dt; if (this.go.t <= 0) this.travel(this.go.i); }
      return;
    }
    if (r.type === 'puzzle') { if (r.pz.solved && !this.enemies.size) this.clearRoom(); return; }
    if (r.type === 'hybrid') {
      if (r.pz.solved) { if (!this.enemies.size) this.clearRoom(); return; }
      this.hybT -= dt;
      if (this.hybT <= 0) {
        this.hybT = 8;
        if (this.enemies.size < 5) for (const w of this.makeWave(this.rng, Math.min(2 + this.depth * 0.18, 6) * (1 + 0.35 * (this.players.size - 1)))) if (w.k !== 'turret') { const s = this.freeSpot(5); this.spawn(w.k, s.x, s.z, w); }
      }
      return;
    }
    if (this.enemies.size <= (r.type === 'boss' ? 0 : 1) && this.waves.length) {
      const w = this.waves.shift();
      for (const m of w) {
        const b = ENEMIES[m.k].boss, s = b ? { x: 0, z: -4 } : this.freeSpot();
        const e = this.spawn(m.k, s.x, s.z, m);
        if (b) { r.boss = e.id; r.ver++; this.ev({ t: 'boss', k: m.k }); }
      }
      return;
    }
    if (!this.enemies.size && !this.waves.length) this.clearRoom();
  }

  clearRoom(quiet) {
    const r = this.room;
    r.cleared = true; r.boss = 0;
    this.shots.clear(); this.hazards.clear(); this.timers = [];
    this.maxDepth = Math.max(this.maxDepth, this.depth + (quiet ? 0 : 1));
    for (const p of this.players.values()) {
      if (p.down) { p.down = false; p.hp = p.st.maxHp * 0.3; p.inv = 1; this.ev({ t: 'revive', p: p.id, x: r2(p.x), z: r2(p.z) }); }
      if (quiet) continue;
      this.heal(p, p.st.maxHp * p.st.mend);
      this.grant(p, r.reward);
      if (r.bonus) { this.gold(p, 12 + this.depth * 1.2); this.heal(p, p.st.maxHp * 0.08); }
      p.iv++;
    }
    this.makePortals();
    r.ver++;
    if (!quiet) this.ev({ t: 'clear', b: r.bonus ? 1 : 0 });
  }
  grant(p, w) {
    if (w === 'boon') this.offer(p, 0);
    else if (w === 'rare') this.offer(p, 1);
    else if (w === 'epic') this.offer(p, 2);
    else if (w === 'gold') this.gold(p, 45 + this.depth * 3);
    else if (w === 'heal') this.heal(p, p.st.maxHp * 0.35);
    else if (w === 'hp') { p.boons.vein = (p.boons.vein || 0) + 1; this.recalc(p); }
    else if (w === 'shard') p.shards += 6 + Math.floor(this.depth / 4);
  }

  makePortals() {
    const r = this.room, list = [];
    const rng = new RNG(`${this.seed}:p:${this.floor}:${this.idx}`);
    if (r.type === 'boss') {
      if (this.floor === FLOORS - 1 && !this.endless) list.push({ type: 'win', reward: 'none' });
      list.push({ type: 'next', reward: 'boon' });
    } else if (this.idx === ROOMS_PER_FLOOR - 2) list.push({ type: 'boss', reward: 'epic' });
    else {
      const n = rng.chance(0.55) ? 3 : 2, next = this.idx + 1, pool = [['combat', 4], ['puzzle', 3], ['hybrid', this.depth >= 1 ? 2.4 : 0]];
      if (next >= 2) pool.push(['elite', 1.8]);
      if (next >= 2 && r.type !== 'shop') pool.push(['shop', 1.4]);
      if (next >= 3 && r.type !== 'rest') pool.push(['rest', 1]);
      const seen = new Set();
      if (next === ROOMS_PER_FLOOR - 2) { const t = r.type === 'shop' ? 'rest' : r.type === 'rest' ? 'shop' : rng.pick(['shop', 'rest']); seen.add(t); list.push({ type: t, reward: 'none' }); }
      while (list.length < n) {
        const t = rng.weighted(pool.filter(([k]) => !seen.has(k)));
        seen.add(t);
        let w = 'none';
        if (t === 'elite') w = 'rare';
        else if (t === 'hybrid') w = rng.weighted([['rare', 3], ['boon', 3], ['shard', 1]]);
        else if (t === 'combat' || t === 'puzzle') w = rng.weighted([['boon', 6], ['gold', 1.6], ['heal', 1.2], ['hp', 1.3], ['shard', 1]]);
        list.push({ type: t, reward: w });
      }
      rng.shuffle(list);
    }
    const z = (r.round ? -r.hx : -r.hz) + 2.4;
    r.portals = list.map((p, i) => ({ ...p, x: (i - (list.length - 1) / 2) * 4.4, z: r2(z + (r.round ? Math.abs(i - (list.length - 1) / 2) * 1.3 : 0)) }));
    r.obs = r.obs.filter(o => !r.portals.some(p => Math.hypot(p.x - o.x, p.z - o.z) < o.r + 1.8));
  }

  travel(i) {
    const p = this.room.portals[i];
    if (!p) { this.go = null; return; }
    if (p.type === 'win') { this.finish(true); return; }
    if (p.type === 'next') {
      if (this.floor === FLOORS - 1) this.endless = true;
      this.floor++; this.idx = 0; this.depth++;
      this.loadRoom('combat', 'boon');
    } else { this.idx++; this.depth++; this.loadRoom(p.type, p.reward); }
  }

  // ---------- offers and shop ----------
  roll(p, minR, not = []) {
    const luck = p.st.luck + this.depth * 0.012;
    const open = r => Object.keys(BOONS).filter(k => BOONS[k].r === r && !BOONS[k].hidden && (p.boons[k] || 0) < BOONS[k].max && !not.includes(k));
    const w = [[0, minR > 0 ? 0 : 60], [1, minR > 1 ? 0 : 30 * (1 + luck)], [2, 9 * (1 + luck * 1.6)], [3, 1.6 * (1 + luck * 2)]];
    const left = w.map(([r, v]) => [r, open(r).length ? v : 0]).filter(x => x[1] > 0);
    if (left.length) return this.rng.pick(open(this.rng.weighted(left)));
    const any = [0, 1, 2, 3].flatMap(open);
    return any.length ? this.rng.pick(any) : 'essence';
  }
  offer(p, minR) {
    const c = [];
    for (let i = 0; i < 3; i++) { const k = this.roll(p, minR, c); if (!(k === 'essence' && c.includes(k))) c.push(k); }
    p.offers.push({ o: p.oid++, c, m: minR });
    p.iv++;
  }
  gain(p, k) {
    p.boons[k] = (p.boons[k] || 0) + 1;
    this.recalc(p);
    this.ev({ t: 'gain', p: p.id, k });
  }
  action(id, m) {
    const p = this.players.get(id);
    if (!p || !m || this.phase !== 'play') return;
    const of = p.offers.find(x => x.o === m.o);
    if (!of) return;
    if (m.a === 'pick') {
      const k = of.c[m.i];
      if (!k) return;
      p.offers = p.offers.filter(x => x !== of);
      this.gain(p, k);
      // A queued offer can hold something that has just been maxed out.
      for (const q of p.offers) q.c = q.c.map(c => ((p.boons[c] || 0) >= BOONS[c].max ? this.roll(p, q.m, q.c) : c)).filter((c, i, a) => a.indexOf(c) === i);
    } else if (m.a === 'reroll' && p.rerolls > 0) {
      p.rerolls--; const c = [];
      for (let i = 0; i < 3; i++) { const k = this.roll(p, of.m, c); if (!(k === 'essence' && c.includes(k))) c.push(k); }
      of.c = c;
    } else if (m.a === 'skip') { p.offers = p.offers.filter(x => x !== of); this.gold(p, 20 + this.depth); }
    p.iv++;
  }
  stock(rng) {
    const k = 1 + this.depth * 0.035, c = v => Math.round(v * k);
    const items = [
      { k: 'heal', name: 'ยาแสง ฟื้น 40% HP', cost: c(35) },
      { k: 'boon', name: 'พลังสุ่ม 3 เลือก 1', cost: c(65) },
      { k: 'rare', name: 'พลังหายากขึ้นไป', cost: c(120) },
      rng.pick([{ k: 'hp', name: 'HP สูงสุด +15', cost: c(60) }, { k: 'reroll', name: 'สุ่มพลังใหม่ +2 ครั้ง', cost: c(40) }]),
    ];
    this.room.shop = items.map((o, i) => ({ ...o, x: (i - 1.5) * 3.2, z: -0.5, sold: {} }));
  }
  buy(p, i) {
    const it = this.room.shop[i];
    if (!it || it.sold[p.id]) return;
    if (p.gold < it.cost) { this.ev({ t: 'poor', p: p.id }); return; }
    p.gold -= it.cost; it.sold[p.id] = 1; this.room.ver++; p.iv++;
    this.ev({ t: 'buy', p: p.id });
    if (it.k === 'heal') this.heal(p, p.st.maxHp * 0.4);
    else if (it.k === 'reroll') p.rerolls += 2;
    else this.grant(p, it.k);
  }

  // ---------- saves (solo, taken at room start) ----------
  save() {
    const p = [...this.players.values()][0];
    const keep = {};
    for (const k of ['boons', 'gold', 'shards', 'ult', 'rerolls', 'revives', 'phx', 'dealt', 'hp', 'offers', 'oid']) keep[k] = p[k];
    return JSON.parse(JSON.stringify({
      seed: this.seed, heat: this.heat, daily: this.daily, floor: this.floor, idx: this.idx, depth: this.depth, maxDepth: this.maxDepth, endless: this.endless,
      kills: this.kills, bosses: this.bosses, puzzles: this.puzzles, t: this.t, type: this.room.type, reward: this.room.reward,
      prof: { name: p.name, weapon: p.weapon, meta: p.meta }, p: keep,
    }));
  }
  static load(sv, id) {
    const s = new Sim({ seed: sv.seed, heat: sv.heat, daily: sv.daily, salt: ':' + sv.depth });
    for (const k of ['floor', 'idx', 'depth', 'maxDepth', 'endless', 'kills', 'bosses', 'puzzles', 't']) s[k] = sv[k];
    const p = s.addPlayer(id, sv.prof, sv.p);
    s.loadRoom(sv.type, sv.reward);
    p.hp = clamp(sv.p.hp, 1, p.st.maxHp);
    return s;
  }
}

export function orbitPos(p, i, n, t) {
  const a = t * 2.6 + (i / n) * TAU;
  return { x: p.x + Math.sin(a) * 2.3, z: p.z + Math.cos(a) * 2.3 };
}
