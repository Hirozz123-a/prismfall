// Renderer, camera, post-processing, and the bridge from game state to visuals.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { BIOMES, ENEMIES } from '../content.js';
import { orbitPos } from '../sim.js';
import { clamp } from '../util.js';
import { Kit, Arena } from './arena.js';
import { makePlayer, EnemyActor } from './actors.js';
import { Models } from './models.js';
import { Fx } from './fx.js';

const Grade = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hurt: { value: 0 }, low: { value: 0 }, slow: { value: 0 }, ab: { value: 0 }, tint: { value: new THREE.Color(1, 1, 1) } },
  vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float t,hurt,low,slow,ab;uniform vec3 tint;varying vec2 u;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t)*43758.5453);}
    void main(){vec2 d=u-.5;float r=dot(d,d);vec2 o=d*(r*.012+ab*.02);
      vec3 c=vec3(texture2D(tDiffuse,u+o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-o).b);
      float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.12);c=mix(c,c*c*(3.-2.*c),.35);c*=mix(vec3(1.),tint,.18);
      c=mix(c,vec3(l)*vec3(.65,.85,1.25),slow*.55);
      c*=1.-smoothstep(.16,.62,r)*.62;c+=vec3(.75,.02,.05)*(hurt*.9+low*(.22+.12*sin(t*5.)))*smoothstep(.08,.5,r);
      c+=(h(u)-.5)*.022;gl_FragColor=vec4(c,1.);}`,
};

// One broken (NaN or infinite) pixel would be spread over the whole screen by bloom and turn it black.
const Clean = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;varying vec2 u;
    // Tests the bits, because shader compilers remove isnan().
    float f(float v){return (floatBitsToUint(v)&0x7f800000u)==0x7f800000u?0.:clamp(v,0.,60.);}
    void main(){vec4 c=texture2D(tDiffuse,u);gl_FragColor=vec4(f(c.r),f(c.g),f(c.b),1.);}`,
};

export class Stage {
  constructor(canvas, quality = 'high') {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.08;
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(40, 1, 0.5, 400);
    this.fxRoot = new THREE.Group(); this.scene.add(this.fxRoot);
    this.kit = new Kit(); this.fx = new Fx(this.fxRoot, this.kit);
    this.sun = new THREE.DirectionalLight(0xffffff, 3.3); this.sun.position.set(-13, 26, 10); this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.camera.left = s.camera.bottom = -24; s.camera.right = s.camera.top = 24; s.camera.near = 1; s.camera.far = 70; s.bias = -0.0004; s.normalBias = 0.04;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 0.7);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.players = new Map(); this.enemies = new Map(); this.hearts = new Map(); this.orbs = []; this.arena = null; this.biome = -1; this.envs = [];
    this.shake = 0; this.hurt = 0; this.ab = 0; this.focus = new THREE.Vector3(); this.V = new THREE.Vector3(); this.zoom = 1; this.t = 0; this.slowV = 0;
    this.ray = new THREE.Raycaster(); this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9); this.shakeOn = 1; this.frames = []; this.scale = 1;
    this.orbMat = new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(0xffd98a).multiplyScalar(2) }); this.heartMat = new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(0xff4f7a).multiplyScalar(2) });
    this.setQuality(quality);
    // Resizing wipes the canvas, so it waits for the next render instead of showing an empty frame.
    this.onResize = () => { this.stale = true; }; addEventListener('resize', this.onResize);
    // The browser can take the GPU away (driver reset, sleep). Rebuild what lived only on the GPU.
    canvas.addEventListener('webglcontextrestored', () => { this.envs = []; if (this.arena) this.arena.uid = NaN; this.setQuality(this.q); });
  }

  // The game also works without the sculpted models, with simpler built-in shapes.
  async load() {
    for (let i = 0; i < 2 && !this.kit.models; i++) try { this.kit.models = await Models.load(new URL('../../models.bin', import.meta.url)); } catch (e) { console.warn('models not loaded', e); }
  }

  setQuality(q) {
    this.q = q; this.scale = 1; this.frames.length = 0;
    this.composer?.dispose(); this.passes?.forEach(p => p.dispose?.());
    const hi = q === 'high', lo = q === 'low';
    this.sun.castShadow = !lo; this.fx.density = lo ? 0.4 : hi ? 1 : 0.7;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lo ? 0 : 4 });
    this.composer = new EffectComposer(this.r, rt);
    this.passes = [new RenderPass(this.scene, this.cam)];
    if (hi) {
      const ao = new GTAOPass(this.scene, this.cam, 4, 4);
      ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12 });
      // The AO prepass must not see additive effects, telegraphs or particles.
      const hidden = [];
      ao.overrideVisibility = () => { hidden.length = 0; this.scene.traverse(o => { if (o.visible && (o === this.fxRoot || o.userData.noAO)) hidden.push(o); }); for (const o of hidden) o.visible = false; };
      ao.restoreVisibility = () => { for (const o of hidden) o.visible = true; };
      this.passes.push(ao);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), lo ? 0.4 : 0.55, 0.65, 0.92);
    this.grade = new ShaderPass(Grade);
    this.passes.push(new ShaderPass(Clean), this.bloom, new OutputPass(), this.grade);
    for (const p of this.passes) this.composer.addPass(p);
    this.resize();
  }
  resize() {
    this.stale = false;
    const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight), pr = Math.min(devicePixelRatio || 1, this.q === 'high' ? 1.5 : 1) * this.scale;
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false); this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.fx.pm.uniforms.px.value = h * pr / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
  }
  // Drops the internal resolution when the GPU cannot keep up.
  adapt(dt) {
    if (dt > 0.2) return;
    this.frames.push(dt); if (this.frames.length < 120) return;
    const avg = this.frames.sort((a, b) => a - b)[60]; this.frames = [];
    if (avg > 0.0215 && this.scale > 0.55) { this.scale *= 0.85; this.stale = true; }
  }

  env(i) { // Image-based lighting rendered from the biome's own sky.
    if (this.envs[i]) return this.envs[i];
    const b = BIOMES[i], s = new THREE.Scene(), pm = new THREE.PMREMGenerator(this.r), trash = [];
    const add = (geo, c, k, x, y, z, sc) => { const m = new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(...sc); o.lookAt(0, 0, 0); s.add(o); trash.push(m, geo); };
    s.background = new THREE.Color(b.sky[1]).multiplyScalar(0.9);
    add(new THREE.PlaneGeometry(), b.light, 9, -10, 14, 6, [9, 9, 1]); add(new THREE.PlaneGeometry(), b.accent, 6, 14, 4, -4, [5, 10, 1]); add(new THREE.PlaneGeometry(), b.accent2, 5, -8, 3, -14, [12, 4, 1]); add(new THREE.PlaneGeometry(), b.light, 2.5, 4, 6, 15, [14, 4, 1]); add(new THREE.PlaneGeometry(), b.fog, 1, 0, -10, 0.1, [40, 40, 1]);
    this.envs[i] = pm.fromScene(s, 0.03).texture; pm.dispose(); trash.forEach(x => x.dispose());
    return this.envs[i];
  }

  setRoom(room) {
    this.arena?.dispose(); this.fx.clear();
    for (const a of this.enemies.values()) a.dispose(); this.enemies.clear();
    for (const h of this.hearts.values()) h.removeFromParent(); this.hearts.clear();
    this.arena = new Arena(this.kit, room, this.fxRoot); this.scene.add(this.arena.g);
    const b = BIOMES[room.biome];
    this.scene.environment = this.env(room.biome); this.scene.environmentIntensity = 0.75;
    this.scene.fog = new THREE.FogExp2(b.fog, 0.0125);
    if (this.kit.models && !this.warm) this.warmUp();
    this.sun.color.set(b.light); this.hemi.color.set(b.light); this.hemi.groundColor.set(b.accent).multiplyScalar(0.35);
    this.grade.uniforms.tint.value.set(b.light); this.snap = true;
  }
  // Sends every enemy to the GPU behind the loading screen, so the first fight does not stutter.
  warmUp() {
    this.warm = true; const all = Object.keys(ENEMIES).map((k, i) => { const a = new EnemyActor(this.kit, { k, a: 0, r: ENEMIES[k].r, st: 'move', el: i ? 0 : 'quick', shield: i === 1 }); a.update({ k, a: 0, st: 'move', shield: i === 1 }, 0, 0, 1); a.g.traverse(o => { o.frustumCulled = false; }); this.scene.add(a.g); return a; });
    this.cam.position.set(0, 20, 14); this.cam.lookAt(0, 0, 0); this.render(0.001); for (const a of all) a.dispose();
  }
  clearActors() { for (const m of [this.players, this.enemies]) { for (const a of m.values()) a.dispose(); m.clear(); } for (const o of this.orbs) o.removeFromParent(); this.orbs = []; }

  aim(nx, ny, out) { this.ray.setFromCamera(this.V.set(nx, ny, 0), this.cam); const h = this.ray.ray.intersectPlane(this.ground, this.V); if (h) { out.x = h.x; out.z = h.z; } return !!h; }
  project(x, y, z) { const v = this.V.set(x, y, z).project(this.cam); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, on: v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15 }; }
  kick(v) { this.shake = Math.min(1.1, this.shake + v * this.shakeOn); }

  sync(view, dt, me, look) {
    const room = view.room; this.t += dt;
    if (!this.arena || this.arena.uid !== room.uid) this.setRoom(room);
    this.arena.sync(room);
    const al = Math.min(1.25, view.alpha ?? 1), pos = o => o.rx !== undefined ? [o.rx, o.rz] : [o.px + (o.x - o.px) * al, o.pz + (o.z - o.pz) * al];
    for (const p of view.players.values()) {
      let a = this.players.get(p.id);
      if (a && (a.weapon !== p.weapon || a.color !== p.color)) { a.dispose(); this.players.delete(p.id); a = null; }
      if (!a) { if (!p.weapon) continue; a = makePlayer(this.kit, p); this.players.set(p.id, a); this.scene.add(a.g); }
      const [x, z] = pos(p); a.update(p, x, z, dt); a.vx = x; a.vz = z;
      if (p.dashT > 0) this.fx.p(x + (Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 1.2, z + (Math.random() - 0.5) * 0.6, 0, 0.3, 0, p.color, 0.7, 0.35);
    }
    for (const [id, a] of this.players) if (!view.players.has(id)) { a.dispose(); this.players.delete(id); }
    for (const e of view.enemies.values()) {
      let a = this.enemies.get(e.id);
      if (!a) { a = new EnemyActor(this.kit, e); this.enemies.set(e.id, a); this.scene.add(a.g); const c = ENEMIES[e.k].boss ? 0xff3355 : 0xc050ff; this.fx.pillar(e.x, e.z, e.r * 1.6, c, ENEMIES[e.k].boss ? 1.8 : 0.8); this.fx.ring(e.x, e.z, e.r * 3, c, 0.8); }
      const [x, z] = pos(e); a.update(e, x, z, dt);
      if (e.burnT > 0 && Math.random() < dt * 22) this.fx.p(x + (Math.random() - 0.5) * e.r, 0.8 + Math.random(), z + (Math.random() - 0.5) * e.r, 0, 2.4, 0, 0xff7a20, 0.5, 0.5);
    }
    for (const [id, a] of this.enemies) if (!view.enemies.has(id)) { a.dispose(); this.enemies.delete(id); }
    for (const k of view.pickups.values()) {
      let h = this.hearts.get(k.id);
      if (!h) { h = new THREE.Mesh(this.kit.shard, this.heartMat); this.hearts.set(k.id, h); this.fxRoot.add(h); }
      h.position.set(k.x, 0.8 + Math.sin(this.t * 3) * 0.15, k.z); h.rotation.y = this.t * 2; h.scale.setScalar(0.65);
    }
    for (const [id, h] of this.hearts) if (!view.pickups.has(id)) { h.removeFromParent(); this.hearts.delete(id); }
    let n = 0;
    for (const p of view.players.values()) if (!p.down) for (let i = 0; i < p.st.orbit; i++) {
      const a = this.players.get(p.id); if (!a) break;
      const o = orbitPos({ x: a.vx, z: a.vz }, i, p.st.orbit, view.t); let m = this.orbs[n];
      if (!m) { m = new THREE.Mesh(this.kit.shard, this.orbMat); this.fxRoot.add(m); this.orbs.push(m); }
      m.visible = true; m.position.set(o.x, 1, o.z); m.scale.setScalar(0.65); m.rotation.y = this.t * 6; n++;
      if (Math.random() < 0.3) this.fx.p(o.x, 1, o.z, 0, 0, 0, 0xffc860, 0.35, 0.3);
    }
    for (; n < this.orbs.length; n++) this.orbs[n].visible = false;
    const b = BIOMES[room.biome];
    this.fx.syncTele(view.hazards, b.accent); this.fx.syncShots(view.shots, al);
    this.fx.ambient(dt, this.focus.x, this.focus.z, Math.random() < 0.6 ? b.accent : b.accent2);
    if (room.pz && !room.pz.solved && room.pz.kind === 'beam' && Math.random() < 0.5) for (const s of room.pz.segs) this.fx.p(s[2], 1.15, s[3], (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, s[4] ? 0xffb040 : 0x59e8ff, 0.25, 0.4);
    const mine = view.players.get(me), act = mine && this.players.get(me);
    this.arena.update(dt, mine);
    if (act) {
      const lx = look ? clamp(look.x - act.vx, -8, 8) * 0.14 : 0, lz = look ? clamp(look.z - act.vz, -8, 8) * 0.14 : 0;
      // Boss fights pull back and lean toward the boss so it never leaves the frame.
      let bx = 0, bz = 0, boss = null; for (const e of view.enemies.values()) if (ENEMIES[e.k].boss) boss = e;
      if (boss) { bx = (boss.x - act.vx) * 0.36; bz = (boss.z - act.vz) * 0.4; }
      this.zoom += ((boss ? 1.2 + clamp((Math.hypot(bx, bz) - 3) * 0.05, 0, 0.18) : 1) - this.zoom) * Math.min(1, dt * 2.5);
      this.camera(act.vx * 0.86 + lx + bx, act.vz * 0.8 + lz + bz, dt);
      this.grade.uniforms.low.value += ((mine.hp / mine.st.maxHp < 0.3 && !mine.down ? 1 : 0) - this.grade.uniforms.low.value) * Math.min(1, dt * 4);
    }
    this.slowV += ((view.slowT > 0 ? 1 : 0) - this.slowV) * Math.min(1, dt * 8);
  }

  camera(x, z, dt) {
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 7); this.snap = false;
    this.focus.x += (x - this.focus.x) * k; this.focus.z += (z - this.focus.z) * k;
    this.shake = Math.max(0, this.shake - dt * 2.4); const s = this.shake * this.shake * 0.9, t = this.t * 38;
    const wide = clamp(1.6 / this.cam.aspect, 1, 1.5) * this.zoom;
    this.cam.position.set(this.focus.x + Math.sin(t) * s, 18 * wide + Math.sin(t * 1.3 + 1) * s, this.focus.z + 13.1 * wide + Math.cos(t * 1.1) * s);
    this.cam.lookAt(this.focus.x + Math.sin(t) * s, 0.4, this.focus.z - 0.6);
  }
  orbitCam(dt, x = 0, z = 0) { // Title screen.
    this.t += dt; const a = Math.sin(this.t * 0.11) * 0.55;
    this.cam.position.set(x + Math.sin(a) * 5.6, 2.1 + Math.sin(this.t * 0.2) * 0.3, z + Math.cos(a) * 5.6); this.cam.lookAt(x - 1.15 * Math.cos(a), 1.55, z + 1.15 * Math.sin(a));
  }

  event(e, view, me) {
    const fx = this.fx, pl = e.p !== undefined ? this.players.get(e.p) : null, c = pl ? pl.color : 0xffffff, mine = e.p === me;
    switch (e.t) {
      case 'atk':
        if (!pl) break; pl.attack(e.c);
        if (e.w === 'blade') { fx.slash(pl.vx, pl.vz, e.a, e.r, e.c === 2 ? 1.4 : 1.15, c, e.c === 1 ? -1 : 1, e.c === 2 ? 0.3 : 0.22, 1.05); }
        else if (e.w !== 'hammer') fx.flash(pl.vx + Math.sin(e.a) * 0.8, 1, pl.vz + Math.cos(e.a) * 0.8, 0.4, c, 0.1);
        break;
      case 'spin': if (pl) { for (let i = 0; i < 2; i++) fx.slash(pl.vx, pl.vz, i * 3.14, e.r, 3.1, c, 1, 0.35, 0.8 + i * 0.5); fx.ring(pl.vx, pl.vz, e.r, c, 0.35); if (mine) this.kick(0.25); } break;
      case 'slam': fx.ring(e.x, e.z, e.r * 1.1, c, 0.45, 2.2); fx.burst(e.x, 0.2, e.z, e.big ? 60 : 26, 0xffc88a, e.r * 2.4, 0.42, 0.6, 9); fx.flash(e.x, 0.3, e.z, e.r * 0.5, c); this.kick(e.big ? 0.65 : mine ? 0.38 : 0.12); break;
      case 'skill': if (pl) pl.attack(2); break;
      case 'hole': fx.add(this.holeMesh(e), 1.15, () => {}); for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, d = e.r * (0.6 + Math.random() * 0.5); fx.p(e.x + Math.sin(a) * d, 0.3 + Math.random() * 2, e.z + Math.cos(a) * d, -Math.sin(a) * d * 2.6 + Math.cos(a) * 5, 0, -Math.cos(a) * d * 2.6 - Math.sin(a) * 5, 0xa060ff, 0.45, 1.1); } break;
      case 'ult': fx.ring(e.x, e.z, e.r, 0xffffff, 0.8, 2.4); fx.ring(e.x, e.z, e.r * 0.7, c, 1, 2); fx.pillar(e.x, e.z, 1.6, c, 1, 22); fx.burst(e.x, 1, e.z, 160, c, e.r * 1.6, 0.6, 1, 2); fx.flash(e.x, 1, e.z, 3, c, 0.4); this.kick(1); this.ab = 1; for (let i = 0; i < 8; i++) { const a = i * 0.785; fx.zap(e.x, 1, e.z, e.x + Math.sin(a) * e.r, 1, e.z + Math.cos(a) * e.r, c, 0.45); } break;
      case 'hit': { const a = this.enemies.get(e.e); if (a) a.flash = e.c ? 1 : 0.6; fx.burst(e.x, 1, e.z, e.c ? 14 : 6, e.c ? 0xffe27a : 0xffffff, 6, 0.26, 0.35, 8); if (e.c) fx.flash(e.x, 1, e.z, 0.8, 0xffe27a, 0.14); break; }
      case 'block': fx.flash(e.x, 1.2, e.z, 0.9, 0x7fd4ff, 0.15); break;
      case 'die': { const k = e.b ? 1 : 0; fx.burst(e.x, 1, e.z, k ? 220 : 34, k ? 0xffffff : 0xc070ff, k ? 16 : 7, k ? 0.8 : 0.42, k ? 1.6 : 0.7, 5); fx.flash(e.x, 1, e.z, k ? 6 : e.r * 1.6, k ? 0xffffff : 0xd090ff, k ? 0.7 : 0.2); fx.ring(e.x, e.z, k ? 14 : 2.2, k ? 0xffffff : 0xb060ff, k ? 1.1 : 0.4); this.kick(k ? 1.1 : 0.1); if (k) this.ab = 1; break; }
      case 'pop': fx.burst(e.x, 0.9, e.z, e.r > 1 ? 18 : 6, e.k === 'orb' ? 0xa070ff : e.k === 'arrow' || e.k === 'wave' ? 0x8fe0ff : 0xff4a6a, 5, 0.28, 0.35, 4); if (e.r > 1) { fx.ring(e.x, e.z, e.r, 0xa070ff, 0.3); fx.flash(e.x, 0.9, e.z, e.r * 0.5, 0xb58cff, 0.15); } break;
      case 'boom': { const q = e.c === 'violet' ? 0xa060ff : 0xffb040; fx.ring(e.x, e.z, e.r, q, 0.45, 2); fx.flash(e.x, 0.8, e.z, e.r * 0.55, q); fx.burst(e.x, 0.8, e.z, 40, q, e.r * 2.2, 0.45, 0.6, 4); this.kick(0.22); break; }
      case 'react': { const q = { steam: 0xbfefff, overload: 0xff9a3a, super: 0x9a8cff }[e.k]; fx.ring(e.x, e.z, e.r * 1.2, q, 0.5, 2.2); fx.flash(e.x, 1, e.z, e.r * 0.6, q); fx.burst(e.x, 1, e.z, 34, q, 9, 0.5, 0.7, 2); this.kick(0.18); break; }
      case 'freeze': fx.flash(e.x, 1, e.z, 1.2, 0x9fe4ff, 0.25); fx.burst(e.x, 1, e.z, 16, 0xbff0ff, 5, 0.3, 0.6, 6); break;
      case 'chain': for (let i = 1; i < e.pts.length; i++) fx.zap(e.pts[0][0], 1, e.pts[0][1], e.pts[i][0], 1, e.pts[i][1], 0xaed0ff); break;
      case 'bolt': fx.zap(e.x, 14, e.z, e.x, 0, e.z, 0xcfe0ff, 0.28); fx.ring(e.x, e.z, 1.8, 0xaed0ff, 0.3); break;
      case 'haz': if (e.b) { fx.ring(e.x, e.z, e.r, 0xff7a3a, 0.45, 2); fx.burst(e.x, 0.3, e.z, 26, 0xff8a4a, e.r * 2, 0.45, 0.6, 6); fx.flash(e.x, 0.4, e.z, e.r * 0.45, 0xff9a5a); this.kick(0.14); } else if (e.k === 'cone') fx.slash(e.x, e.z, e.a, e.r, e.w / 2, 0xff4a3a, 1, 0.22, 0.9); break;
      case 'hurt': if (pl) pl.flash = 1; fx.burst(e.x, 1, e.z, 16, 0xff3344, 6, 0.32, 0.5, 8); if (mine) { this.kick(0.55); this.hurt = 1; this.ab = 0.7; } break;
      case 'heal': fx.burst(e.x, 0.4, e.z, 14, 0x6dffa0, 2, 0.35, 0.9, -3); break;
      case 'revive': case 'phoenix': fx.pillar(e.x, e.z, 1.4, 0xffd070, 1.2, 18); fx.ring(e.x, e.z, 6, 0xffc060, 0.8, 2); fx.burst(e.x, 1, e.z, 70, 0xffb040, 8, 0.5, 1, 0); break;
      case 'down': fx.ring(e.x, e.z, 5, 0xff3344, 0.8, 2); this.kick(0.7); break;
      case 'dash': if (pl) { fx.ring(pl.vx, pl.vz, 1.6, c, 0.3); fx.burst(pl.vx, 0.3, pl.vz, 12, c, 3, 0.35, 0.4, 0); } break;
      case 'node': fx.ring(e.x, e.z, 2, e.r === 'bad' || e.r === 'miss' ? 0xff4050 : 0x7dffd8, 0.4, 2); fx.burst(e.x, 1.2, e.z, 14, e.r === 'bad' ? 0xff4050 : 0x9dffe8, 4, 0.3, 0.5, 2); break;
      case 'solved': fx.ring(0, 0, 18, 0xbffff0, 1.4, 2); for (const n of this.arena?.nodes || []) if (n.n) fx.pillar(n.n.x, n.n.z, 0.8, 0x9dffe8, 1.2, 14); this.kick(0.3); break;
      case 'clear': fx.ring(0, 0, 16, 0xffffff, 1.2, 1.2); break;
      case 'shield': fx.ring(e.x, e.z, 8, 0x66c8ff, 0.8, 2.4); this.kick(0.6); break;
      case 'break': fx.ring(e.x, e.z, 12, 0xffffff, 0.9, 2.6); fx.burst(e.x, 2, e.z, 140, 0x8fdcff, 13, 0.6, 1.1, 7); this.kick(1); this.ab = 1; break;
      case 'blink': fx.pillar(e.x, e.z, 1.6, 0x9fdcff, 0.5); fx.burst(e.x, 1.5, e.z, 40, 0xbfe8ff, 6, 0.4, 0.6, 1); break;
      case 'charge': fx.burst(e.x, 0.2, e.z, 26, 0xffb080, 6, 0.5, 0.6, 3); this.kick(0.15); break;
      case 'boss': this.kick(0.9); break;
      case 'gain': if (pl) { fx.pillar(pl.vx, pl.vz, 1, 0xffe09a, 0.8, 9); fx.burst(pl.vx, 0.5, pl.vz, 30, 0xffe09a, 3, 0.35, 0.9, -4); } break;
    }
  }
  holeMesh(e) {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float t;varying vec2 p;void main(){float r=length(p),a=atan(p.x,p.y);float s=.5+.5*sin(a*5.+log(r+.02)*9.+t*14.);float e=smoothstep(1.,.5,r);vec3 c=mix(vec3(.75,.3,1.6)*s,vec3(0.),smoothstep(.3,.16,r));gl_FragColor=vec4(c+vec3(1.6,.9,2.2)*smoothstep(.05,.0,abs(r-.27)),e*max(s,smoothstep(.34,.2,r)));}' });
    const o = new THREE.Mesh(this.fx.unit, m); o.position.set(e.x, 0.25, e.z); o.scale.setScalar(e.r); o.onBeforeRender = () => { m.uniforms.t.value = this.t; }; return o;
  }

  render(dt) {
    if (this.stale) this.resize();
    this.fx.update(dt);
    this.hurt = Math.max(0, this.hurt - dt * 2.6); this.ab = Math.max(0, this.ab - dt * 2.5);
    const u = this.grade.uniforms; u.t.value = this.t % 100; u.hurt.value = this.hurt; u.ab.value = this.ab; u.slow.value = this.slowV;
    this.composer.render(dt);
  }
}
