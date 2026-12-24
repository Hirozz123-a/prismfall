// Procedural puzzles. Every generator builds from a solved state, so each one is solvable.
// Common shape: { kind, nodes:[{x,z,k,s,...}], solved, t, par, hint }
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const HINT_AFTER = 50;

const reflect = (o, dx, dz) => (o === 0 ? [-dz, -dx] : [dz, dx]);

export function traceBeams(pz) {
  const solid = new Map();
  pz.nodes.forEach((n, i) => solid.set(n.cx + ',' + n.cz, { t: 'm', i }));
  pz.emit.forEach((n, i) => solid.set(n.cx + ',' + n.cz, { t: 'e', i }));
  pz.tgt.forEach((n, i) => solid.set(n.cx + ',' + n.cz, { t: 't', i }));
  const segs = [], lit = pz.tgt.map(() => false);
  const wx = c => (c - (pz.W - 1) / 2) * pz.cell, wz = c => (c - (pz.H - 1) / 2) * pz.cell;
  pz.emit.forEach((e, ei) => {
    let x = e.cx, z = e.cz, dx = e.dx, dz = e.dz, sx = x, sz = z;
    for (let guard = 0; guard < 200; guard++) {
      x += dx; z += dz;
      if (x < 0 || z < 0 || x >= pz.W || z >= pz.H) {
        segs.push([wx(sx), wz(sz), wx(x - dx * 0.4), wz(z - dz * 0.4), ei]);
        break;
      }
      const s = solid.get(x + ',' + z);
      if (!s) continue;
      segs.push([wx(sx), wz(sz), wx(x), wz(z), ei]);
      if (s.t === 'm') {
        [dx, dz] = reflect(pz.nodes[s.i].s, dx, dz);
        sx = x; sz = z;
      } else {
        if (s.t === 't' && pz.tgt[s.i].c === ei) lit[s.i] = true;
        break;
      }
    }
  });
  return { segs, lit };
}

function tryBeam(rng, diff) {
  const W = 7, H = 5, cell = 3;
  const solid = new Set(), path = new Set();
  const nodes = [], emit = [], tgt = [];
  const key = (x, z) => x + ',' + z, inb = (x, z) => x >= 0 && z >= 0 && x < W && z < H;
  const nPaths = diff >= 3 ? 2 : 1, turns = Math.min(2 + Math.floor(diff / 2) + (nPaths === 1 ? 1 : 0), 5);
  for (let p = 0; p < nPaths; p++) {
    const side = rng.int(0, 3);
    let x, z, d;
    if (side === 0) { x = 0; z = rng.int(0, H - 1); d = 0; }
    else if (side === 1) { x = rng.int(0, W - 1); z = 0; d = 1; }
    else if (side === 2) { x = W - 1; z = rng.int(0, H - 1); d = 2; }
    else { x = rng.int(0, W - 1); z = H - 1; d = 3; }
    if (solid.has(key(x, z)) || path.has(key(x, z))) return null;
    solid.add(key(x, z));
    emit.push({ cx: x, cz: z, dx: DIRS[d][0], dz: DIRS[d][1], c: p });
    for (let t = 0; t <= turns; t++) {
      const [dx, dz] = DIRS[d], opts = [], cells = [];
      let cx = x + dx, cz = z + dz;
      while (inb(cx, cz) && !solid.has(key(cx, cz))) {
        cells.push([cx, cz]);
        if (!path.has(key(cx, cz))) opts.push(cells.length);
        cx += dx; cz += dz;
      }
      if (!opts.length) return null;
      const n = rng.pick(opts);
      for (let i = 0; i < n - 1; i++) path.add(key(...cells[i]));
      [x, z] = cells[n - 1];
      solid.add(key(x, z));
      if (t === turns) { tgt.push({ cx: x, cz: z, c: p, lit: false }); break; }
      const nd = (d + (rng.chance(0.5) ? 1 : 3)) % 4;
      const [ox, oz] = DIRS[nd];
      const r0 = reflect(0, dx, dz);
      const o = r0[0] === ox && r0[1] === oz ? 0 : 1;
      nodes.push({ cx: x, cz: z, k: 'mirror', s: o, sol: o });
      d = nd;
    }
  }
  const pz = { kind: 'beam', W, H, cell, nodes, emit, tgt };
  if (!traceBeams(pz).lit.every(Boolean)) return null;
  let decoys = Math.min(diff, 4);
  for (let i = 0; i < 40 && decoys > 0; i++) {
    const x = rng.int(0, W - 1), z = rng.int(0, H - 1);
    if (solid.has(key(x, z)) || path.has(key(x, z))) continue;
    solid.add(key(x, z));
    nodes.push({ cx: x, cz: z, k: 'mirror', s: rng.int(0, 1), sol: -1 });
    decoys--;
  }
  const real = nodes.filter(n => n.sol >= 0);
  let ok = false;
  for (let i = 0; i < 30 && !ok; i++) {
    for (const n of real) n.s = rng.int(0, 1);
    ok = traceBeams(pz).lit.every(l => !l) && real.filter(n => n.s !== n.sol).length >= 2;
  }
  if (!ok) return null;
  const wx = c => (c - (W - 1) / 2) * cell, wz = c => (c - (H - 1) / 2) * cell;
  for (const n of [...nodes, ...emit, ...tgt]) { n.x = wx(n.cx); n.z = wz(n.cz); }
  pz.par = 14 + real.length * 5;
  return pz;
}

function ring(rng, n, rx, rz) {
  const off = rng.next() * Math.PI, out = [];
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * Math.PI * 2;
    out.push({ x: Math.sin(a) * rx, z: Math.cos(a) * rz });
  }
  return out;
}

export function genSeq(rng, diff, rx = 7, rz = 5.2) {
  const n = Math.min(4 + Math.floor(diff / 2), 6), len = Math.min(3 + Math.floor(diff / 2), 6);
  const nodes = ring(rng, n, rx, rz).map((p, i) => ({ ...p, k: 'stele', s: 0, g: i }));
  const seq = [];
  for (let i = 0; i < len; i++) {
    let v;
    do v = rng.int(0, n - 1); while (i && v === seq[i - 1]);
    seq.push(v);
  }
  return { kind: 'seq', nodes, seq, prog: 0, clock: 0, show: true, par: 10 + len * 4 };
}

function genLights(rng, diff) {
  const n = diff >= 4 ? 4 : 3, cell = 3, nodes = [];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    nodes.push({ x: (x - (n - 1) / 2) * cell, z: (z - (n - 1) / 2) * cell, k: 'pad', s: 1, sol: 0 });
  }
  const pz = { kind: 'lights', n, nodes };
  const presses = Math.min(2 + Math.floor(diff / 2), 5);
  let guard = 0;
  do {
    nodes.forEach(m => { m.s = 1; m.sol = 0; });
    const idx = rng.shuffle(nodes.map((_, i) => i)).slice(0, presses);
    for (const i of idx) toggle(pz, i);
  } while (nodes.every(m => m.s) && ++guard < 20);
  if (nodes.every(m => m.s)) toggle(pz, 0);
  pz.par = 12 + presses * 7;
  return pz;
}
function toggle(pz, i) {
  const n = pz.n, x = i % n, z = Math.floor(i / n);
  pz.nodes[i].sol ^= 1;
  for (const [dx, dz] of [[0, 0], ...DIRS]) {
    const a = x + dx, b = z + dz;
    if (a >= 0 && b >= 0 && a < n && b < n) pz.nodes[b * n + a].s ^= 1;
  }
}

function genPairs(rng, diff) {
  const pairs = Math.min(3 + Math.floor(diff / 2), 6);
  const gl = [];
  for (let i = 0; i < pairs; i++) gl.push(i, i);
  rng.shuffle(gl);
  const cols = Math.ceil(gl.length / 2);
  const nodes = gl.map((g, i) => ({
    x: ((i % cols) - (cols - 1) / 2) * 3.4, z: i < cols ? -2.6 : 2.6, k: 'rune', s: 0, g,
  }));
  return { kind: 'pairs', nodes, a: -1, b: -1, wait: 0, par: 14 + pairs * 7 };
}

export function genPuzzle(rng, diff, kind) {
  kind = kind || rng.pick(['beam', 'beam', 'seq', 'lights', 'pairs']);
  let pz = null;
  if (kind === 'beam') {
    for (let d = diff; d >= 0 && !pz; d--) for (let i = 0; i < 300 && !pz; i++) pz = tryBeam(rng, d);
    if (!pz) kind = 'lights';
  }
  if (kind === 'seq') pz = genSeq(rng, diff);
  if (kind === 'lights') pz = genLights(rng, diff);
  if (kind === 'pairs') pz = genPairs(rng, diff);
  pz.solved = false; pz.t = 0; pz.hint = false;
  if (pz.kind === 'beam') { const tr = traceBeams(pz); pz.segs = tr.segs; pz.tgt.forEach((t, i) => { t.lit = tr.lit[i]; }); }
  return pz;
}

const SHOW = 0.62;
// Advances clocks. Returns true when visible state changed.
export function puzzleTick(pz, dt) {
  if (pz.solved) return false;
  pz.t += dt;
  let ch = false;
  if (!pz.hint && pz.t > HINT_AFTER) { pz.hint = true; ch = true; }
  if (pz.kind === 'seq') {
    pz.clock += dt;
    let on = -1;
    if (pz.show) {
      const c = pz.clock - 0.8, i = Math.floor(c / SHOW);
      if (c >= 0 && i < pz.seq.length) { if (c - i * SHOW < SHOW * 0.72) on = pz.seq[i]; }
      else if (i >= pz.seq.length) { pz.show = false; pz.clock = 0; ch = true; }
    } else if (pz.clock > (pz.prog ? 9 : 5)) { pz.show = true; pz.clock = 0; pz.prog = 0; ch = true; }
    pz.nodes.forEach((n, i) => {
      const v = i === on ? 1 : 0;
      if (n.s !== v && !(n.hold > 0)) { n.s = v; ch = true; }
      if (n.hold > 0) { n.hold -= dt; if (n.hold <= 0) { n.s = 0; ch = true; } }
    });
  } else if (pz.kind === 'pairs' && pz.wait > 0) {
    pz.wait -= dt;
    if (pz.wait <= 0) {
      pz.nodes[pz.a].s = 0; pz.nodes[pz.b].s = 0; pz.a = pz.b = -1; ch = true;
    }
  }
  return ch;
}

// Returns 'ok' | 'bad' | 'solved' | 'none'
export function puzzleUse(pz, i) {
  const n = pz.nodes[i];
  if (!n || pz.solved) return 'none';
  if (pz.kind === 'beam') {
    n.s ^= 1;
    const tr = traceBeams(pz);
    pz.segs = tr.segs;
    pz.tgt.forEach((t, j) => { t.lit = tr.lit[j]; });
    if (tr.lit.every(Boolean)) { pz.solved = true; return 'solved'; }
    return 'ok';
  }
  if (pz.kind === 'lights') {
    toggle(pz, i);
    if (pz.nodes.every(m => m.s)) { pz.solved = true; return 'solved'; }
    return 'ok';
  }
  if (pz.kind === 'seq') {
    if (pz.show) { // Input during the demo skips straight to answering.
      pz.show = false;
      pz.nodes.forEach(m => { m.s = 0; });
    }
    pz.clock = 0;
    if (pz.seq[pz.prog] === i) {
      n.s = 2; n.hold = 0.35; pz.prog++;
      if (pz.prog >= pz.seq.length) { pz.solved = true; pz.nodes.forEach(m => { m.s = 2; }); return 'solved'; }
      return 'ok';
    }
    pz.prog = 0; pz.show = true; pz.clock = -0.3;
    n.s = 3; n.hold = 0.5;
    return 'bad';
  }
  if (pz.kind === 'pairs') {
    if (n.s || pz.wait > 0) return 'none';
    n.s = 1;
    if (pz.a < 0) { pz.a = i; return 'ok'; }
    if (pz.nodes[pz.a].g === n.g) {
      pz.nodes[pz.a].s = 2; n.s = 2; pz.a = -1;
      if (pz.nodes.every(m => m.s === 2)) { pz.solved = true; return 'solved'; }
      return 'ok';
    }
    pz.b = i; pz.wait = 1;
    return 'miss';
  }
  return 'none';
}

// Which node a hint (or the test bot) should point at; -1 when none.
export function puzzleHint(pz) {
  if (pz.solved) return -1;
  if (pz.kind === 'beam') return pz.nodes.findIndex(n => n.sol >= 0 && n.s !== n.sol);
  if (pz.kind === 'lights') return pz.nodes.findIndex(n => n.sol);
  if (pz.kind === 'seq') return pz.seq[pz.prog];
  if (pz.wait > 0) return -1;
  if (pz.a >= 0) return pz.nodes.findIndex((n, i) => i !== pz.a && n.g === pz.nodes[pz.a].g);
  return pz.nodes.findIndex(n => n.s === 0);
}
