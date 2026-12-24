// Headless rule tests + bot soak. Open /tests.html (add ?runs=N for a longer soak).
import { RNG } from './util.js';
import { Sim, STEP, calcStats } from './sim.js';
import { genPuzzle, puzzleHint, puzzleUse, puzzleTick, traceBeams } from './puzzle.js';
import { BOONS, WEAPONS, ENEMIES, META } from './content.js';
import { Bot } from './bot.js';
import { Snap, RemoteView } from './netview.js';

const q = new URLSearchParams(location.search);
const out = [];
const log = s => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; if (fails < 60) log('FAIL ' + m); } };
const breathe = () => new Promise(r => setTimeout(r));

function testPuzzles() {
  const kinds = {};
  for (let s = 0; s < 4000; s++) {
    const rng = new RNG('pz' + s), pz = genPuzzle(rng, s % 7, ['beam', 'seq', 'lights', 'pairs'][s % 4]);
    kinds[pz.kind] = (kinds[pz.kind] || 0) + 1;
    ok(!pz.solved, 'born solved ' + s);
    const pos = [...pz.nodes, ...(pz.emit || []), ...(pz.tgt || [])];
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) ok(Math.hypot(pos[i].x - pos[j].x, pos[i].z - pos[j].z) > 2.3, `nodes overlap ${pz.kind} ${s}`);
    if (pz.kind === 'beam') ok(!traceBeams(pz).lit.every(Boolean), 'beam already lit ' + s);
    let n = 0;
    while (!pz.solved && n++ < 200) {
      for (let k = 0; k < 400 && (pz.show || pz.wait > 0); k++) puzzleTick(pz, STEP);
      const h = puzzleHint(pz);
      if (h < 0) { puzzleTick(pz, 0.1); continue; }
      puzzleUse(pz, h);
    }
    ok(pz.solved, `unsolvable ${pz.kind} seed ${s}`);
  }
  log('puzzles ' + JSON.stringify(kinds));
}

function testStats() {
  for (const k in BOONS) {
    const p = { meta: {}, boons: { [k]: Math.min(BOONS[k].max, 50) } }, s = calcStats(p);
    for (const f in s) ok(Number.isFinite(s[f]), `stat ${f} from ${k}`);
    ok(s.maxHp > 0 && s.skillCd > 0 && s.dashCd > 0, 'bad stat ' + k);
  }
  const all = calcStats({ meta: Object.fromEntries(Object.keys(META).map(k => [k, META[k].max])), boons: Object.fromEntries(Object.keys(BOONS).map(k => [k, Math.min(5, BOONS[k].max)])) });
  ok(all.armor <= 0.6, 'armor cap');
}

function check(sim, tag) {
  const r = sim.room;
  for (const [nm, m] of [['player', sim.players], ['enemy', sim.enemies], ['shot', sim.shots], ['haz', sim.hazards]]) for (const o of m.values()) {
    ok(Number.isFinite(o.x) && Number.isFinite(o.z) && Number.isFinite(o.a ?? 0), `${tag} NaN ${nm} ${o.k}`);
    if (nm === 'player' || nm === 'enemy') {
      ok(Number.isFinite(o.hp), `${tag} hp NaN ${nm} ${o.k}`);
      const lim = r.round ? Math.hypot(o.x, o.z) <= r.hx + 0.05 : Math.abs(o.x) <= r.hx + 0.05 && Math.abs(o.z) <= r.hz + 0.05;
      ok(lim, `${tag} out of bounds ${nm} ${o.k}`);
    }
  }
  for (const p of sim.players.values()) ok(p.hp <= p.st.maxHp + 0.01 && p.gold >= 0 && (p.down || p.hp > 0), `${tag} player state hp=${p.hp}/${p.st.maxHp} gold=${p.gold}`);
  ok(sim.enemies.size < 60, tag + ' enemy flood');
}

const agg = { rooms: 0, over: 0, win: 0, depth: 0, best: 0, steps: 0, types: {}, slowest: 0, slowType: '' };
function run(seed, nP, god, maxT, viaNet) {
  const sim = new Sim({ seed: 's' + seed, heat: seed % 11 }), rng = new RNG('b' + seed), bots = [];
  const wk = Object.keys(WEAPONS);
  for (let i = 0; i < nP; i++) { sim.addPlayer('p' + i, { name: 'b' + i, weapon: wk[(seed + i) % 4], meta: god ? { hp: 6, dmg: 6, revive: 1 } : {} }); bots.push(new Bot('p' + i, rng)); }
  sim.start();
  const snap = new Snap(), rv = viaNet ? new RemoteView('p0') : null;
  if (rv) rv.apply(JSON.parse(JSON.stringify(snap.full(sim))));
  let uid = 0, since = 0;
  const max = maxT / STEP;
  for (let n = 0; n < max && sim.phase === 'play'; n++) {
    if (sim.room.uid !== uid) { uid = sim.room.uid; since = 0; agg.rooms++; agg.types[sim.room.type] = (agg.types[sim.room.type] || 0) + 1; }
    since += STEP;
    if (since > agg.slowest) { agg.slowest = since; agg.slowType = sim.room.type + (sim.room.pz ? ':' + sim.room.pz.kind : '') + ' seed ' + seed; }
    if (since > (sim.room.type === 'boss' ? 700 : 420)) { ok(false, `room stuck seed ${seed} ${sim.room.type} ${sim.room.pz?.kind} cleared=${sim.room.cleared} en=${[...sim.enemies.values()].map(e => e.k + e.st + (e.shield ? '*' : ''))}`); break; }
    if (god) for (const p of sim.players.values()) if (!p.down && since < 680) p.hp = p.st.maxHp;
    for (const b of bots) sim.setInput(b.id, { ...b.think(sim, STEP, m => sim.action(b.id, m)) });
    sim.step();
    if (n % 6 === 0) check(sim, `seed ${seed} t${n} ${sim.room.type}`);
    if (n % 3 === 0) {
      const s = snap.make(sim);
      if (rv) {
        rv.apply(JSON.parse(JSON.stringify(s)));
        ok(rv.enemies.size === sim.enemies.size && rv.shots.size === sim.shots.size && rv.players.size === sim.players.size && rv.hazards.size === sim.hazards.size, 'net mirror count mismatch');
        ok(rv.room.uid === sim.room.uid && rv.room.ver === sim.room.ver, 'net room mismatch');
        for (const p of sim.players.values()) ok(rv.players.get(p.id).offers.length === p.offers.length, 'net offers mismatch');
      }
      sim.events.length = 0;
    }
    if (nP === 1 && n % 5000 === 4999) {
      const again = Sim.load(sim.save(), 'p0');
      ok(again.room.type === sim.room.type && again.depth === sim.depth, 'save/load mismatch');
      again.step();
    }
    agg.steps++;
  }
  if (sim.phase === 'over') { agg.over++; if (sim.over.win) agg.win++; }
  agg.depth += sim.maxDepth; agg.best = Math.max(agg.best, sim.maxDepth);
  return sim;
}

function testSmash() { // Every weapon against every enemy with every boon stacked.
  for (const w in WEAPONS) for (const k in ENEMIES) {
    const sim = new Sim({ seed: w + k }), p = sim.addPlayer('p0', { weapon: w });
    sim.start(); sim.waves = []; sim.depth = 5;
    for (const b in BOONS) p.boons[b] = Math.min(BOONS[b].max, 3);
    sim.recalc(p); p.ult = 100;
    for (const el of ['', 'quick', 'split', 'volatile']) if (!ENEMIES[k].boss || !el) sim.spawn(k, 1, 0, { el });
    const b = new Bot('p0', new RNG(w + k));
    for (let n = 0; n < 1500; n++) { sim.setInput('p0', { ...b.think(sim, STEP, m => sim.action('p0', m)) }); sim.step(); if (n % 10 === 0) check(sim, `smash ${w}/${k}`); sim.events.length = 0; }
  }
  log('smash done');
}

function testCoop() {
  const sim = new Sim({ seed: 'coop' });
  const a = sim.addPlayer('a', { weapon: 'blade' }), b = sim.addPlayer('b', { weapon: 'bow' });
  sim.start(); sim.waves = [];
  sim.spawn('turret', 0, -5);
  b.inv = 0; b.dashT = 0; b.hp = 1; sim.hurt(b, 50, null);
  ok(b.down && sim.phase === 'play', 'downed not run-ending');
  a.x = b.x + 1; a.z = b.z; for (let i = 0; i < 300 && b.down; i++) { a.hp = a.st.maxHp; a.x = b.x + 1; a.z = b.z; sim.step(); }
  ok(!b.down, 'revive works');
  const c = sim.addPlayer('c', { name: '<img src=x onerror=alert(1)>', weapon: 'nope', meta: { dmg: 1e9, hp: -5 } });
  ok(c.weapon === 'blade' && c.meta.dmg === META.dmg.max && c.meta.hp === 0, 'profile sanitised');
  sim.setInput('c', { mx: NaN, mz: 1e9, a: Infinity, dashN: 'x' }); sim.step(); check(sim, 'bad input');
  const w = new Sim({ seed: 'win' }); w.addPlayer('a', {}); w.floor = 3; w.idx = 6; w.depth = 27; w.loadRoom('boss', 'epic');
  for (let i = 0; i < 200; i++) w.step();
  for (const e of w.enemies.values()) if (!e.dead) w.kill(e, null);
  w.step(); ok(w.room.cleared && w.room.portals[0].type === 'win', 'win portal');
  w.travel(0); ok(w.phase === 'over' && w.over.win && w.over.res.a.shards > 0, 'win ends run');
  sim.removePlayer('a'); sim.removePlayer('c');
  b.inv = 0; b.dashT = 0; b.bar = 0; b.hp = 1; sim.hurt(b, 50, null);
  ok(sim.phase === 'over', 'wipe ends run');
}

(async () => {
  const t0 = performance.now();
  try {
    testPuzzles(); await breathe(); testStats(); testSmash(); await breathe(); testCoop();
    const from = +(q.get('from') || 0), runs = from + +(q.get('runs') || 24);
    for (let i = from; i < runs; i++) {
      const s = run(i, 1 + (i % 4), i % 3 !== 0, i % 3 ? 2400 : 900, i % 2 === 0);
      log(`run ${i} p=${1 + (i % 4)} heat=${i % 11} ${i % 3 ? 'god' : 'fair'} depth=${s.maxDepth} floor=${s.floor} ${s.phase}${s.over?.win ? ' WIN' : ''} t=${Math.round(s.t)}`);
      await breathe();
    }
    log(JSON.stringify(agg));
  } catch (e) { fails++; log('CRASH ' + e.stack); }
  log(`${fails ? 'FAILED ' + fails : 'ALL PASSED'} in ${Math.round((performance.now() - t0) / 1000)}s`);
  document.title = fails ? 'FAILED' : 'PASSED';
})();
