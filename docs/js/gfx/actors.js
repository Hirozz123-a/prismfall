// Characters. Built from shared geometry; each actor owns only its two materials.
import * as THREE from 'three';
import { lerpAng, clamp } from '../util.js';
import { ENEMIES } from '../content.js';
import { paint } from './models.js';

let G = null;
function geos(kit) {
  if (G) return G;
  G = {
    kit, ball: new THREE.SphereGeometry(1, 20, 14), ico: new THREE.IcosahedronGeometry(1, 0), ico1: new THREE.IcosahedronGeometry(1, 1), oct: new THREE.OctahedronGeometry(1, 0),
    cone: new THREE.ConeGeometry(1, 1, 10), cone5: new THREE.ConeGeometry(1, 1, 5), cap: new THREE.CapsuleGeometry(1, 1, 6, 14), box: kit.box, cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    robe: new THREE.LatheGeometry([[0.02, 1.5], [0.3, 1.45], [0.36, 1.1], [0.42, 0.7], [0.62, 0.2], [0.72, 0]].map(p => new THREE.Vector2(...p)), 16),
    ring: new THREE.TorusGeometry(1, 0.06, 8, 40), arc: new THREE.TorusGeometry(1, 0.07, 8, 24, 2.4), cape: new THREE.PlaneGeometry(0.95, 1.15, 6, 8).translate(0, -0.575, 0),
  };
  return G;
}

class Actor {
  constructor(kit, body, glow, k = 2) {
    this.G = geos(kit); this.g = new THREE.Group(); this.root = new THREE.Group(); this.g.add(this.root);
    this.body = new THREE.MeshStandardMaterial({ color: body, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.2 });
    const rim = this.rim = new THREE.Color(glow).lerp(new THREE.Color(1, 1, 1), 0.25).multiplyScalar(0.55); // Rim light keeps silhouettes readable on dark floors.
    this.body.onBeforeCompile = s => { s.uniforms.rimC = { value: rim }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimC;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += rimC * pow(clamp(1. - dot(normal, normalize(vViewPosition)), 0., 1.), 2.6);'); };
    this.glow = new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: k, roughness: 0.25, flatShading: true });
    this.base = new THREE.Color(body); this.glowK = k; this.flash = 0; this.t = Math.random() * 9; this.walk = 0; this.extra = [];
  }
  m(geo, mat, x, y, z, sx = 1, sy = sx, sz = sx, parent = this.root, rx = 0, ry = 0, rz = 0) {
    const o = new THREE.Mesh(this.G[geo], mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
  }
  pivot(x, y, z, parent = this.root) { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; }
  mat(o) { const m = new THREE.MeshStandardMaterial(o); this.extra.push(m); return m; }
  dispose() { this.g.removeFromParent(); this.body.dispose(); this.glow.dispose(); for (const m of this.extra) m.dispose(); }
}

export class PlayerActor extends Actor {
  constructor(kit, p) {
    super(kit, 0x2b3550, p.color, 2.2);
    this.weapon = p.weapon; this.color = p.color; this.atk = 9; this.atkK = 0; this.a = p.a; this.down = 0;
    const gold = this.mat({ color: 0xd9ae5f, metalness: 1, roughness: 0.28, envMapIntensity: 1.5 }), cloth = this.mat({ color: new THREE.Color(p.color).multiplyScalar(0.45), roughness: 0.85, side: THREE.DoubleSide });
    const skin = this.mat({ color: 0x141a28, roughness: 0.5 });
    this.torso = this.pivot(0, 0.86, 0);
    this.m('cap', this.body, 0, 0.22, 0, 0.27, 0.24, 0.21, this.torso);
    this.m('oct', this.glow, 0, 0.32, 0.21, 0.09, 0.13, 0.05, this.torso);
    for (const s of [-1, 1]) { this.m('ball', gold, s * 0.35, 0.46, 0, 0.17, 0.13, 0.18, this.torso); this.m('cone5', this.glow, s * 0.44, 0.6, 0, 0.05, 0.24, 0.05, this.torso, 0, 0, -s * 0.5); }
    this.m('cyl', gold, 0, -0.02, 0, 0.26, 0.07, 0.22, this.torso);
    this.head = this.pivot(0, 0.78, 0, this.torso);
    this.m('ball', this.body, 0, 0.08, 0, 0.23, 0.25, 0.24, this.head);
    this.m('ball', skin, 0, 0.06, 0.07, 0.18, 0.18, 0.19, this.head);
    this.m('box', this.glow, 0, 0.08, 0.25, 0.22, 0.05, 0.04, this.head);
    this.m('cone5', gold, 0, 0.36, -0.06, 0.07, 0.3, 0.12, this.head, -0.3);
    this.legs = [-1, 1].map(s => { const l = this.pivot(s * 0.15, 0.82, 0); this.m('cap', this.body, 0, -0.34, 0, 0.1, 0.24, 0.1, l); this.m('box', gold, 0, -0.72, 0.05, 0.19, 0.16, 0.32, l); return l; });
    this.arms = [-1, 1].map(s => { const l = this.pivot(s * 0.38, 0.4, 0, this.torso); this.m('cap', this.body, 0, -0.24, 0, 0.085, 0.2, 0.085, l); this.m('ball', gold, 0, -0.48, 0, 0.1, 0.1, 0.1, l); return l; });
    this.cape = new THREE.Mesh(this.G.cape.clone(), cloth); this.cape.position.set(0, 0.52, -0.2); this.cape.castShadow = true; this.torso.add(this.cape); this.capeBase = this.cape.geometry.attributes.position.array.slice();
    const w = (this.wp = this.pivot(0, -0.5, 0.05, this.arms[1]));
    if (p.weapon === 'blade') { this.m('cyl', gold, 0, 0, 0, 0.035, 0.36, 0.035, w, Math.PI / 2); this.m('box', gold, 0, 0, 0.2, 0.4, 0.07, 0.08, w); this.m('oct', this.glow, 0, 0, 0.88, 0.1, 0.025, 0.72, w); }
    else if (p.weapon === 'bow') { this.m('arc', gold, 0, 0, 0.1, 0.72, 0.72, 0.6, w, 0, -Math.PI / 2, Math.PI / 2 - 1.2 - Math.PI / 2 + 1.57); this.m('oct', this.glow, 0, 0, 0.8, 0.05, 0.05, 0.3, w); }
    else if (p.weapon === 'staff') { this.m('cyl', gold, 0, 0, 0.1, 0.035, 1.7, 0.035, w, Math.PI / 2); this.m('oct', this.glow, 0, 0, 1.08, 0.17, 0.17, 0.24, w); this.m('ring', gold, 0, 0, 1.08, 0.27, 0.27, 0.27, w); }
    else { this.m('cyl', gold, 0, 0, 0.35, 0.045, 1.5, 0.045, w, Math.PI / 2); this.m('box', this.body, 0, 0, 1.12, 0.42, 0.78, 0.42, w); for (const s of [-1, 1]) this.m('oct', this.glow, 0, s * 0.42, 1.12, 0.19, 0.12, 0.19, w); }
    this.light = new THREE.PointLight(p.color, 9, 7, 1.8); this.light.position.y = 1.9; this.g.add(this.light);
  }
  attack(k = 0) { this.atk = 0; this.atkK = k; }
  update(p, x, z, dt) {
    this.t += dt; this.atk += dt; this.flash = Math.max(0, this.flash - dt * 5);
    const vx = (x - this.g.position.x) / Math.max(dt, 1e-3), vz = (z - this.g.position.z) / Math.max(dt, 1e-3), sp = clamp(Math.hypot(vx, vz), 0, 22);
    this.sp = (this.sp || 0) + (sp - (this.sp || 0)) * Math.min(1, dt * 12);
    this.g.position.set(x, 0, z);
    this.a = lerpAng(this.a, p.a, Math.min(1, dt * 22)); this.root.rotation.y = this.a;
    const run = clamp(this.sp / 7, 0, 1), dash = this.sp > 12 ? 1 : 0;
    // Forward component picks the walk direction, so strafing and backing up read correctly.
    const fwd = Math.sin(this.a) * vx + Math.cos(this.a) * vz;
    this.walk += dt * (4 + this.sp * 1.7) * (fwd < -1 ? -1 : 1);
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin(this.walk + i * Math.PI) * 0.95 * run * (dash ? 0.3 : 1) + dash * 0.7; });
    this.down += ((p.down ? 1 : 0) - this.down) * Math.min(1, dt * 7);
    this.torso.position.y = 0.86 + Math.abs(Math.sin(this.walk)) * 0.07 * run + Math.sin(this.t * 2) * 0.015;
    this.torso.rotation.x = 0.12 * run + dash * 0.5;
    this.root.rotation.x = 0; this.root.position.y = this.down * 0.15; this.root.rotation.z = this.down * 1.45;
    const [la, ra] = this.arms; const at = this.atk;
    la.rotation.set(-Math.sin(this.walk) * 0.7 * run, 0, -0.18); ra.rotation.set(-0.5, 0, 0.15); this.torso.rotation.y = 0;
    if (this.weapon === 'blade') {
      if (at < 0.3) { const k = 1 - Math.pow(1 - at / 0.3, 3), s = this.atkK === 1 ? -1 : 1; if (this.atkK === 2) { ra.rotation.set(-2.9 + k * 2.6, 0, 0); this.torso.rotation.x += k * 0.35; } else { ra.rotation.set(-1.45, 0, s * (1.5 - k * 3)); this.torso.rotation.y = s * (0.6 - k * 1.2); } }
    } else if (this.weapon === 'bow') { la.rotation.set(at < 0.5 ? -1.5 : -0.4, 0.3, 0); ra.rotation.set(at < 0.5 ? -1.5 : -0.6, 0, at < 0.15 ? 0.5 : 0); }
    else if (this.weapon === 'staff') ra.rotation.x = at < 0.3 ? -1.7 + at * 3 : -0.8;
    else if (at < 0.55) { const k = at < 0.18 ? at / 0.18 : 1; ra.rotation.x = at < 0.18 ? -0.5 - k * 2.5 : -3 + Math.min(1, (at - 0.18) / 0.09) * 2.5; this.torso.rotation.x += at > 0.2 ? 0.4 : -0.2; }
    const pos = this.cape.geometry.attributes.position, b = this.capeBase;
    for (let i = 0; i < pos.count; i++) { const y = -b[i * 3 + 1], w = y * y; pos.array[i * 3 + 2] = -w * (0.12 + run * 0.6 + dash * 0.5) + Math.sin(this.t * 7 + y * 4 + b[i * 3] * 3) * 0.07 * y * (0.5 + run); }
    pos.needsUpdate = true;
    const inv = p.inv > 0.05 && !p.down ? 0.5 + 0.5 * Math.sin(this.t * 30) : 0;
    this.body.emissive.setRGB(this.flash + inv * 0.12, this.flash * 0.25 + inv * 0.16, this.flash * 0.25 + inv * 0.22);
    this.glow.emissiveIntensity = this.down > 0.5 ? 0.3 : p.ult >= 100 ? 3.4 + Math.sin(this.t * 8) : 2.2;
  }
  dispose() { this.cape.geometry.dispose(); super.dispose(); }
}

// Sculpted heroes: hair and outfit by weapon, cloth and glow in the player's own colour.
const HERO = {
  blade: { hair: 0x1f2740, cloth2: 0xb3bace, body: 0x171d2e }, bow: { hair: 0xc08a3c, cloth2: 0xb8ae98, body: 0x2b2a33, leather: 0x6b4028 },
  staff: { hair: 0x9f8ad0, cloth2: 0xb6aecb, body: 0x2a2140, leather: 0x4a3040 }, hammer: { hair: 0xb8432a, body: 0x23222c, steel: 0xc6cedd, cloth2: 0xe5dccb },
};
export class HeroActor extends Actor {
  constructor(kit, p) {
    super(kit, 0xffffff, p.color, 2.2); this.body.dispose();
    this.weapon = p.weapon; this.color = p.color; this.atk = 9; this.atkK = 0; this.a = p.a; this.down = 0;
    const c = new THREE.Color(p.color), dye = c.clone().multiplyScalar(0.62), eye = c.clone().multiplyScalar(0.42);
    this.body = paint(kit.models, { ...HERO[p.weapon], cloth: dye, iris: eye }, this.glow, c.clone().lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(0.5));
    this.j = kit.models.build('hero_' + p.weapon, this.root, this.body); this.pose = {};
    this.root.scale.setScalar(1.12); this.light = new THREE.PointLight(p.color, 6, 8, 1.8); this.light.position.y = 3.6; this.g.add(this.light);
  }
  attack(k = 0) { this.atk = 0; this.atkK = k; }
  // Eases a joint toward an angle, so poses flow into each other.
  to(n, x, y, z, k) { const j = this.j[n]; if (!j) return; const r = j.rotation; r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k); }
  update(p, x, z, dt) {
    this.t += dt; this.atk += dt; this.flash = Math.max(0, this.flash - dt * 5);
    const vx = (x - this.g.position.x) / Math.max(dt, 1e-3), vz = (z - this.g.position.z) / Math.max(dt, 1e-3), sp = clamp(Math.hypot(vx, vz), 0, 22);
    this.sp = (this.sp || 0) + (sp - (this.sp || 0)) * Math.min(1, dt * 12);
    this.g.position.set(x, 0, z);
    this.a = lerpAng(this.a, p.a, Math.min(1, dt * 22)); this.root.rotation.y = this.a;
    const { torso, head } = this.j, run = clamp(this.sp / 7, 0, 1), dash = this.sp > 12 ? 1 : 0, at = this.atk, t = this.t, w = this.weapon;
    const f = Math.sin(this.a) * vx + Math.cos(this.a) * vz, side = clamp((Math.cos(this.a) * vx - Math.sin(this.a) * vz) / 9, -1, 1) * run, back = f < -1 ? -1 : 1;
    this.walk += dt * (3 + this.sp * 1.45) * back;
    const s = Math.sin(this.walk), c = Math.cos(this.walk), k = Math.min(1, dt * 16), q = Math.min(1, dt * 45), idle = Math.sin(t * 2);
    for (const [n, m] of [['L', 1], ['R', -1]]) {
      this.to('leg' + n, dash ? (m > 0 ? -0.9 : 0.75) : s * m * 0.85 * run - 0.05, 0, m * (0.05 - 0.02 * run) * -1, dash ? k : Math.min(1, dt * 28));
      this.to('shin' + n, dash ? (m > 0 ? 1.1 : 0.5) : 0.08 + (0.15 + Math.max(0, -c * m * back) * 1.15) * run, 0, 0, dash ? k : Math.min(1, dt * 28));
    }
    this.down += ((p.down ? 1 : 0) - this.down) * Math.min(1, dt * 7);
    torso.position.y = 0.92 - run * 0.05 + Math.abs(c) * 0.06 * run + idle * 0.006 - dash * 0.12;
    this.root.position.y = this.down * 0.18; this.root.rotation.z = this.down * 1.45;
    // Right arm, elbow, weapon angle; then the free arm. 1.5 on the weapon means "in line with the arm".
    let ra = [0.25 * s * run - 0.35, 0, 0.16], fa = -0.55, wp = 1.15, la = [-s * 0.75 * run - 0.05, 0, -0.2], fl = -0.3 - run * 0.6, tx = 0.14 * run + dash * 0.55, ty = s * 0.12 * run, kk = k;
    if (w === 'bow') { wp = 0.15; }
    else if (w === 'staff') { ra = [-0.75, 0, 0.12]; fa = -0.7; wp = 0.12; }
    else if (w === 'hammer') { ra = [-0.45 + 0.12 * s * run, 0, 0.2]; fa = -1.0; wp = 0.35; }
    if (w === 'blade' && at < 0.42) {
      const e = 1 - Math.pow(1 - Math.min(1, at / 0.24), 3), d = this.atkK === 1 ? -1 : 1; kk = q; wp = 1.5; fa = -0.12;
      if (this.atkK === 2) { ra = [-3.0 + e * 2.7, 0, 0.1]; tx += -0.15 + e * 0.5; } else { ra = [-1.45, 0, d * (1.5 - e * 2.9)]; ty = d * (0.65 - e * 1.25); }
      la = [0.5, 0, -0.55];
    } else if (w === 'bow' && at < 0.55) { kk = q; ra = [-1.52, 0, 0.05]; fa = 0; wp = 0; ty = -0.35; ra[1] = 0; la = [-1.45, 0, 0.35]; fl = at < 0.12 ? -0.4 : -1.7; }
    else if (w === 'staff' && at < 0.4) { const e = Math.min(1, at / 0.1); kk = q; ra = [-1.1 - e * 0.45, 0, 0.05]; fa = -0.25; wp = 0.9 + e * 0.35; la = [-0.9, 0, -0.5]; fl = -0.6; ty = -0.25 * e; }
    else if (w === 'hammer' && at < 0.6) { const e = at < 0.18 ? at / 0.18 : 1, h = clamp((at - 0.18) / 0.09, 0, 1); kk = q; ra = [-0.6 - e * 2.3 + h * 2.4, 0, 0.12]; la = [ra[0], 0, 0.25]; fa = fl = -0.2; wp = 1.45; tx += h ? 0.5 * h : -0.3 * e; }
    this.to('armR', ...ra, kk); this.to('foreR', fa, 0, 0, kk); this.to('weapon', wp, 0, 0, kk);
    this.to('armL', ...la, kk); this.to('foreL', fl, 0, 0, kk); this.to('torso', tx, ty, -side * 0.12, kk);
    head.rotation.set(-torso.rotation.x * 0.7 + idle * 0.02, -torso.rotation.y * 0.8, 0);
    this.to('padL', this.j.armL.rotation.x * 0.35, 0, Math.min(0, this.j.armL.rotation.z) * 0.4, 1); this.to('padR', this.j.armR.rotation.x * 0.35, 0, Math.max(0, this.j.armR.rotation.z) * 0.4, 1);
    const wind = run * back + dash, l = Math.min(1, dt * 7);
    this.to('tail', 0.04 + wind * 0.28 - tx * 0.6, 0, side * 0.2, l); this.to('cape', 0.1 + wind * 0.55, 0, side * 0.25, l); this.to('pony', 0.05 + wind * 0.5 + Math.abs(c) * 0.12 * run, 0, side * 0.3 + idle * 0.03, l);
    const u = this.body.userData.u, inv = p.inv > 0.05 && !p.down ? 0.5 + 0.5 * Math.sin(t * 30) : 0; u.uT.value = t; u.uW.value = run + dash;
    this.body.emissive.setRGB(this.flash + inv * 0.12, this.flash * 0.25 + inv * 0.16, this.flash * 0.25 + inv * 0.22);
    this.glow.emissiveIntensity = this.down > 0.5 ? 0.3 : p.ult >= 100 ? 3 + Math.sin(t * 8) : 1.9;
  }
}
export const makePlayer = (kit, p) => (kit.models ? new HeroActor(kit, p) : new PlayerActor(kit, p));

// Enemy outfits. Glow follows EYE below.
const LOOK = {
  grunt: { flesh: 0x6a3040, cloth: 0x7a1f1a, steel: 0x8b8f9c }, wisp: { bone: 0xb8a88c, cloth: 0xc2451c, steel: 0xf0d9b0 }, archer: { cloth: 0x6a4a12, leather: 0x3a2a1c, steel: 0xa39a80 },
  bomber: { dark: 0x241a1c, steel: 0x7d7480 }, charger: { fur: 0x4a2234, steel: 0x8f8a9e }, mage: { cloth: 0x4a2288, dark: 0x1a1230 }, knight: { steel: 0x8fa6c8, cloth: 0x1f4f8f, dark: 0x1a2030 },
  turret: { rock: 0x6a5a78, dark: 0x221a30, steel: 0xb09ac0 }, summoner: { cloth: 0x2c5a26, dark: 0x141c18 },
  boss0: { rock: 0x59706a, cloth: 0x3f8a3a, gold: 0xd0b060 }, boss1: { cloth: 0x4a86d8, cloth2: 0xa4b6d2, hair: 0xa9bfe0, skin: 0xcdbfcb, glass: 0x7fc0ee }, boss2: { dark: 0x2a1c1a, steel: 0x6e5a58, bone: 0x9c8868 }, boss3: { cloth: 0x7a3ac8, cloth2: 0xa79cc4, dark: 0x1a1030 },
};
const SPIN = { wisp: [3], bomber: [2.2], mage: [1.4], turret: [1.8, -1.5], summoner: [1.8], boss1: [0.9], boss2: [0.7], boss3: [0.7, -1.05, 1.4] };
const HOVER = { wisp: 0.9, bomber: 0.75, mage: 0.25, summoner: 0.2, boss1: 0.35, boss2: 0.45, boss3: 0.5 };
const RAISE = { archer: 0.2, mage: 0.45, summoner: 0.7 };  // How far the arms lift while winding up.

const EYE = { grunt: 0xff4a3a, wisp: 0xffa040, archer: 0xffd23f, bomber: 0xff5a1f, charger: 0xff2f6a, mage: 0xb65cff, knight: 0x7fd4ff, turret: 0xff3fc0, summoner: 0x7dff6a, boss0: 0x3dffb8, boss1: 0x8fdcff, boss2: 0xff7a24, boss3: 0xe07bff };

export class EnemyActor extends Actor {
  constructor(kit, e) {
    const boss = ENEMIES[e.k].boss;
    super(kit, e.k === 'boss1' ? 0x9fc4e6 : e.k === 'knight' ? 0x4b5a78 : e.k === 'boss2' ? 0x3a2220 : 0x241f33, EYE[e.k], boss ? 1.9 : 2.4);
    this.k = e.k; this.legs = []; this.arms = []; this.spinners = []; this.a = e.a; this.born = 0; this.hover = 0; if (kit.models && boss) this.glowK = 1.15;
    if (kit.models) this.sculpt(kit, e.k); else this['b_' + e.k]();
    this.size = e.r / ENEMIES[e.k].r; this.g.scale.setScalar(0.01);
    if (e.el) { const c = { quick: 0x4fffe0, split: 0xffe04f, volatile: 0xff4f2f }[e.el], m = this.mat({ color: c, emissive: c, emissiveIntensity: 2.4 }); const y = this.top ? this.top + 0.2 : 2.15; this.halo = this.m('ring', m, 0, y, 0, 0.5, 0.5, 0.5, this.root, Math.PI / 2); for (let i = 0; i < 5; i++) this.m('cone5', m, Math.sin(i * 1.257) * 0.5, y + 0.13, Math.cos(i * 1.257) * 0.5, 0.07, 0.3, 0.07); }
  }
  sculpt(kit, k) {
    const j = kit.models.build(k, this.root, (this.body.dispose(), this.body = paint(kit.models, LOOK[k], this.glow, this.rim)));
    this.base.set(0xffffff); this.hover = HOVER[k] || 0; this.top = kit.models.height(k); this.raise = RAISE[k]; this.wings = k === 'boss1' || k === 'boss3';
    for (const n in j) { if (n.startsWith('leg')) this.legs.push(j[n]); else if (/^arm[^S]/.test(n)) this.arms.push(j[n]); else if (n.startsWith('spin')) this.spinners.push([j[n], SPIN[k][+n[4]]]); }
    if (j.core) { this.core = j.core; this.coreK = 1; }
  }
  eyes(y, z, d, s, parent = this.root) { for (const k of [-1, 1]) this.m('ball', this.glow, k * d, y, z, s, s * 0.7, s * 0.6, parent); }
  leg(x, y, z, s, len) { const l = this.pivot(x, y, z); this.m('cap', this.body, 0, -len / 2, 0, s, len * 0.45, s, l); this.legs.push(l); return l; }
  arm(x, y, z, s, len) { const l = this.pivot(x, y, z); this.m('cap', this.body, 0, -len / 2, 0, s, len * 0.45, s, l); for (let i = -1; i < 2; i++) this.m('cone5', this.glow, i * s * 0.8, -len - s, s * 0.6, s * 0.3, s * 2.2, s * 0.3, l, Math.PI - 0.4); this.arms.push(l); return l; }

  b_grunt() {
    this.m('ico1', this.body, 0, 0.95, 0, 0.52, 0.6, 0.46, this.root, 0.4); this.m('ico', this.body, 0, 1.45, 0.25, 0.3, 0.28, 0.32); this.eyes(1.47, 0.5, 0.12, 0.07);
    for (let i = 0; i < 4; i++) this.m('cone5', this.glow, 0, 1.35 - i * 0.2, -0.35 - i * 0.05, 0.07, 0.36, 0.07, this.root, -1.1);
    this.leg(-0.22, 0.6, 0, 0.13, 0.5); this.leg(0.22, 0.6, 0, 0.13, 0.5); this.arm(-0.55, 1.15, 0.1, 0.13, 0.55); this.arm(0.55, 1.15, 0.1, 0.13, 0.55);
  }
  b_wisp() { this.hover = 0.9; this.m('ico1', this.glow, 0, 0, 0, 0.24); const s = this.pivot(0, 0, 0); for (let i = 0; i < 5; i++) this.m('oct', this.body, Math.sin(i * 1.257) * 0.42, 0, Math.cos(i * 1.257) * 0.42, 0.07, 0.2, 0.07, s); this.spinners.push([s, 3]); }
  b_archer() {
    this.m('robe', this.body, 0, 0, 0, 0.75, 0.95, 0.75); this.m('ico1', this.body, 0, 1.6, 0.04, 0.22, 0.26, 0.24); this.eyes(1.62, 0.25, 0.08, 0.05); this.m('cone5', this.body, 0, 1.9, -0.08, 0.2, 0.5, 0.2, this.root, -0.35);
    const b = this.pivot(0.1, 1.15, 0.6); this.m('arc', this.glow, 0, 0, 0, 0.62, 0.62, 0.4, b, 0, -Math.PI / 2, 1.94 - Math.PI / 2 + 0); this.arms.push(b);
  }
  b_bomber() { this.hover = 0.75; this.core = this.m('ico1', this.glow, 0, 0, 0, 0.36); const s = this.pivot(0, 0, 0); for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.6, 0.6, 0.6], [-0.6, 0.6, -0.6], [0.6, -0.6, -0.6], [-0.6, -0.6, 0.6]]) { const c = this.m('oct', this.body, x * 0.42, y * 0.42, z * 0.42, 0.2, 0.2, 0.2, s); c.rotation.set(x, y, z); } this.spinners.push([s, 2.2]); }
  b_charger() {
    this.m('ico1', this.body, 0, 1, -0.1, 0.62, 0.55, 0.95); this.m('ico', this.body, 0, 1.15, 0.9, 0.36, 0.34, 0.42); this.eyes(1.25, 1.2, 0.17, 0.07);
    for (const s of [-1, 1]) { this.m('cone5', this.glow, s * 0.28, 1.45, 1.25, 0.1, 0.95, 0.1, this.root, 1.1, 0, -s * 0.35); this.leg(s * 0.4, 0.85, 0.5, 0.16, 0.7); this.leg(s * 0.4, 0.85, -0.65, 0.16, 0.7); }
    for (let i = 0; i < 4; i++) this.m('cone5', this.glow, 0, 1.55, 0.3 - i * 0.32, 0.09, 0.4, 0.09, this.root, -0.5);
  }
  b_mage() { this.hover = 0.25; this.m('robe', this.body, 0, 0, 0, 0.8, 1.05, 0.8); this.m('ico', this.glow, 0, 1.75, 0, 0.2, 0.26, 0.2); const h = this.pivot(0, 1.75, 0); this.m('ring', this.glow, 0, 0, 0, 0.42, 0.42, 0.42, h, 1.3); this.spinners.push([h, 1.4]); const a = this.pivot(0.55, 1.1, 0.2); this.m('cyl', this.body, 0, 0, 0, 0.04, 1.7, 0.04, a); this.m('oct', this.glow, 0, 1, 0, 0.17, 0.26, 0.17, a); this.arms.push(a); }
  b_knight() {
    this.m('ico1', this.body, 0, 1.3, 0, 0.6, 0.66, 0.46); this.m('box', this.body, 0, 2.02, 0, 0.44, 0.5, 0.46); this.m('box', this.glow, 0, 2.04, 0.23, 0.32, 0.06, 0.05); this.m('cone5', this.glow, 0, 2.5, -0.05, 0.09, 0.5, 0.2);
    this.leg(-0.27, 0.85, 0, 0.18, 0.7); this.leg(0.27, 0.85, 0, 0.18, 0.7);
    const gl = this.mat({ color: 0xa8e4ff, metalness: 1, roughness: 0.05, emissive: 0x2a7fb8, emissiveIntensity: 0.5, envMapIntensity: 2 }); const s = this.pivot(-0.25, 1.15, 0.72); this.m('box', gl, 0, 0, 0, 1.15, 1.6, 0.1, s); this.m('oct', this.glow, 0, 0, 0.08, 0.16, 0.3, 0.06, s);
    const a = this.pivot(0.72, 1.6, 0.1); this.m('cap', this.body, 0, -0.3, 0, 0.14, 0.28, 0.14, a); this.m('oct', this.glow, 0, -0.6, 0.75, 0.1, 0.05, 0.9, a); this.arms.push(a);
  }
  b_turret() { this.m('cyl', this.body, 0, 0.25, 0, 0.75, 0.5, 0.75); this.m('cone5', this.body, 0, 0.8, 0, 0.5, 0.8, 0.5); this.core = this.m('oct', this.glow, 0, 1.75, 0, 0.42, 0.55, 0.42); for (let i = 0; i < 2; i++) { const s = this.pivot(0, 1.75, 0); this.m('ring', this.body, 0, 0, 0, 0.75 + i * 0.18, 0.75 + i * 0.18, 1.2, s, i ? 1.57 : 0.5); this.spinners.push([s, i ? -1.5 : 1.8]); } }
  b_summoner() { this.hover = 0.2; this.m('robe', this.body, 0, 0, 0, 0.9, 1.3, 0.9); this.m('ico1', this.body, 0, 2.15, 0.05, 0.27, 0.32, 0.3); this.eyes(2.18, 0.31, 0.1, 0.06); for (const s of [-1, 1]) this.m('cone5', this.glow, s * 0.3, 2.55, 0, 0.07, 0.7, 0.07, this.root, 0, 0, -s * 0.45); const o = this.pivot(0, 1.4, 0); for (let i = 0; i < 3; i++) this.m('ico1', this.glow, Math.sin(i * 2.094) * 0.95, 0, Math.cos(i * 2.094) * 0.95, 0.14, 0.14, 0.14, o); this.spinners.push([o, 1.8]); }
  b_boss0() {
    this.m('ico1', this.body, 0, 2.3, 0, 1.35, 1.2, 1); this.m('ico', this.body, 0, 3.5, 0.45, 0.55, 0.5, 0.55); this.eyes(3.55, 0.95, 0.22, 0.12); this.m('oct', this.glow, 0, 2.4, 0.95, 0.42, 0.6, 0.25);
    for (let i = 0; i < 7; i++) this.m('cone5', this.glow, Math.sin(i * 0.9 - 2.7) * 1, 3.2 + (i % 3) * 0.2, -0.45 - (i % 2) * 0.3, 0.2, 1.3, 0.2, this.root, -0.5, 0, -Math.sin(i * 0.9 - 2.7) * 0.6);
    for (const s of [-1, 1]) { this.leg(s * 0.7, 1.5, 0, 0.42, 1.2); const a = this.pivot(s * 1.6, 3, 0); this.m('ico1', this.body, 0, 0, 0, 0.6, 0.6, 0.6, a); this.m('cap', this.body, 0, -0.9, 0.1, 0.3, 0.5, 0.3, a); this.m('ico1', this.body, 0, -1.9, 0.25, 0.65, 0.7, 0.65, a); this.m('cone5', this.glow, s * 0.45, -1.8, 0.3, 0.18, 0.8, 0.18, a, 0, 0, -s * 1.4); this.arms.push(a); }
  }
  b_boss1() {
    this.hover = 0.35; this.m('robe', this.body, 0, 0, 0, 1.75, 1.75, 1.75); this.m('cap', this.body, 0, 2.7, 0, 0.36, 0.32, 0.27); this.m('ball', this.body, 0, 3.4, 0.04, 0.3, 0.36, 0.32); this.eyes(3.43, 0.34, 0.12, 0.06);
    for (let i = 0; i < 7; i++) this.m('cone5', this.glow, Math.sin(i * 0.45 - 1.35) * 0.34, 3.85 + Math.cos(i * 0.45 - 1.35) * 0.18, 0, 0.06, 0.4 + Math.cos(i * 0.45 - 1.35) * 0.5, 0.06, this.root, 0, 0, -(i * 0.45 - 1.35) * 0.5);
    for (const s of [-1, 1]) { const w = this.pivot(s * 0.4, 2.7, -0.4); for (let i = 0; i < 5; i++) this.m('oct', this.glow, s * (0.8 + i * 0.28), 0.9 - i * 0.42, -0.1 * i, 0.12, 0.95 - i * 0.1, 0.06, w, 0, 0, -s * (0.5 + i * 0.32)); this.arms.push(w); }
    const r = this.pivot(0, 1.5, 0); for (let i = 0; i < 8; i++) this.m('oct', this.glow, Math.sin(i * 0.785) * 1.8, 0, Math.cos(i * 0.785) * 1.8, 0.1, 0.32, 0.1, r); this.spinners.push([r, 0.9]);
  }
  b_boss2() {
    this.hover = 0.3; this.core = this.m('ico1', this.glow, 0, 2.1, 0, 0.95); const p = this.pivot(0, 2.1, 0); for (let i = 0; i < 8; i++) this.m('box', this.body, Math.sin(i * 0.785) * 1.3, Math.cos(i * 1.57) * 0.35, Math.cos(i * 0.785) * 1.3, 0.85, 1.25, 0.28, p, 0, i * 0.785, 0); this.spinners.push([p, 0.7]);
    this.m('ico', this.body, 0, 3.55, 0.2, 0.55, 0.5, 0.55); this.eyes(3.6, 0.7, 0.2, 0.1); for (const s of [-1, 1]) { this.m('cone5', this.glow, s * 0.55, 4, 0.1, 0.13, 1.1, 0.13, this.root, 0, 0, -s * 0.6); const a = this.pivot(s * 2, 2.6, 0); this.m('ico1', this.body, 0, -0.9, 0.3, 0.62, 0.72, 0.62, a); this.m('oct', this.glow, 0, -0.9, 0.95, 0.26, 0.26, 0.16, a); this.arms.push(a); }
    this.m('cone', this.body, 0, 0.75, 0, 0.8, -1.3, 0.8);
  }
  b_boss3() {
    this.hover = 0.5; const c = this.pivot(0, 2.3, 0); this.core = this.m('oct', this.glow, 0, 0, 0, 0.9, 1.4, 0.9, c); this.spinners.push([c, 1.1]);
    for (let i = 0; i < 3; i++) { const s = this.pivot(0, 2.3, 0); this.m('ring', this.body, 0, 0, 0, 1.7 + i * 0.32, 1.7 + i * 0.32, 2.2, s, i * 1.05, 0, i * 0.7); for (let j = 0; j < 4; j++) this.m('oct', this.glow, Math.sin(j * 1.57 + i) * (1.75 + i * 0.32), 0.2 * i, Math.cos(j * 1.57 + i) * (1.75 + i * 0.32), 0.12, 0.42, 0.12, s); this.spinners.push([s, (i % 2 ? -1 : 1) * (0.7 + i * 0.35)]); }
  }

  update(e, x, z, dt) {
    const fr = e.frz > 0, d = fr ? 0 : dt;
    this.t += d; this.born += dt; this.flash = Math.max(0, this.flash - dt * 7);
    const sp = Math.hypot(x - this.g.position.x, z - this.g.position.z) / Math.max(dt, 1e-3);
    this.sp = (this.sp || 0) + (Math.min(sp, 12) - (this.sp || 0)) * Math.min(1, dt * 10);
    this.g.position.set(x, 0, z);
    if (!fr) { this.a = lerpAng(this.a, e.a, Math.min(1, dt * 14)); this.root.rotation.y = this.a; }
    const boss = ENEMIES[this.k].boss, grow = e.st === 'spawn' ? clamp(this.born / (boss ? 1.6 : 0.7), 0.01, 1) : 1;
    this.g.scale.setScalar(this.size * grow * (2 - grow));
    this.walk += d * this.sp * (boss ? 1.4 : 2.6);
    this.legs.forEach((l, i) => { l.rotation.x = Math.sin(this.walk + (i % 2 ? Math.PI : 0) + (i > 1 ? 1.6 : 0)) * clamp(this.sp / 4, 0, 1) * 0.8; });
    const wind = e.st === 'wind' || e.st === 'dash';
    this.w = (this.w || 0) + ((wind ? 1 : 0) - (this.w || 0)) * Math.min(1, d * 9);
    if (this.wings) this.arms.forEach((a, i) => { const s = i ? 1 : -1, f = Math.sin(this.t * 2.4); a.rotation.set(0.1 - this.w * 0.2, s * (0.25 + f * 0.18 - this.w * 0.35), s * (f * 0.1 + this.w * 0.35)); });
    else this.arms.forEach((a, i) => { a.rotation.x = Math.sin(this.t * 2 + i * 2) * 0.12 - this.w * (this.raise ?? (boss ? 1.5 : 1.1)); if (this.k === 'boss1') a.rotation.y = (i ? 1 : -1) * Math.sin(this.t * 2.4) * 0.3; });
    for (const [s, v] of this.spinners) s.rotation.y += d * v * (1 + this.w * 2.5);
    if (this.core) this.core.rotation[this.coreK ? 'y' : 'x'] += d;
    if (this.core && this.k === 'bomber') this.core.scale.setScalar((this.coreK || 0.36) * (1 + this.w * (0.35 + 0.35 * Math.sin(this.t * 40))));
    this.root.position.y = this.hover + (this.hover ? Math.sin(this.t * 2.6) * 0.12 : Math.abs(Math.sin(this.walk)) * 0.05) - (e.st === 'stun' ? 0.3 : 0);
    this.root.rotation.x = e.st === 'dash' ? 0.25 : e.st === 'stun' ? 0.35 : -this.w * 0.16;
    if (this.halo) this.halo.rotation.z += dt * 2;
    const f = this.flash, b = this.body;
    if (fr) b.color.set(0x9fe0ff); else if (e.chill > 0) b.color.copy(this.base).lerp(ICE, 0.45); else b.color.copy(this.base);
    b.emissive.setRGB(f + (e.burnT > 0 ? 0.35 + 0.15 * Math.sin(this.t * 18) : 0), f + (e.burnT > 0 ? 0.09 : 0) + (fr ? 0.12 : 0), f + (fr ? 0.25 : 0) + (e.vul > 0 ? 0.25 : 0));
    this.glow.emissiveIntensity = fr ? 0.4 : this.glowK * (1 + this.w * 0.9) + f * 2;
    if (e.shield && !this.shell) { this.shellM = new THREE.MeshBasicMaterial({ fog: false, color: 0x66c8ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }); this.shell = new THREE.Mesh(this.G.ico1, this.shellM); this.shell.position.y = 2; this.g.add(this.shell); this.extra.push(this.shellM); }
    if (this.shell) { this.shell.visible = e.shield; this.shell.scale.setScalar(3 + Math.sin(this.t * 4) * 0.1); this.shell.rotation.y += dt; this.shell.userData.noAO = true; }
  }
}
const ICE = new THREE.Color(0x7fd0ff);
