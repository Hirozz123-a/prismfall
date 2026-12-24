// Builds the scenery of one room: floating island, floor, decor, sky, portals, puzzle props.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RNG } from '../util.js';
import { BIOMES, ROOM_TYPES } from '../content.js';
import { stoneTextures, glowTexture, runeTexture, glyphTexture, GLYPHS } from './textures.js';

// Flat-shaded faces seen edge-on have no usable derivative; normalizing that gives broken (NaN) pixels.
THREE.ShaderChunk.normal_fragment_begin = THREE.ShaderChunk.normal_fragment_begin.replace('vec3 normal = normalize( cross( fdx, fdy ) );',
  'vec3 fcr = cross( fdx * 1e4, fdy * 1e4 ); float fcl = dot( fcr, fcr ); vec3 normal = fcl > 1e-12 ? fcr * inversesqrt( fcl ) : vec3( 0., 0., 1. );');

const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}`;
export const BEAM_COLORS = [0x59e8ff, 0xffb040];

export class Kit { // Assets shared by every room, created once.
  constructor() {
    const st = stoneTextures();
    this.stone = st; this.glow = glowTexture(); this.rune = runeTexture();
    this.tile = new RoundedBoxGeometry(1.95, 0.7, 1.95, 2, 0.09);
    this.crystal = new THREE.CylinderGeometry(0, 0.42, 2, 6, 1).translate(0, 1, 0);
    this.shard = new THREE.OctahedronGeometry(0.5, 0);
    this.box = new RoundedBoxGeometry(1, 1, 1, 2, 0.06);
    this.cyl = new THREE.CylinderGeometry(1, 1, 1, 20);
    this.cyl8 = new THREE.CylinderGeometry(0.85, 1, 1, 8);
    this.sphere = new THREE.SphereGeometry(1, 24, 16);
    this.plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.rocks = [1, 2, 3].map(s => {
      const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = 1 + 0.2 * Math.sin(v.x * 3.1 + s * 5) * Math.cos(v.y * 2.7 + s) + 0.13 * Math.sin(v.z * 6.3 + s * 2) + 0.07 * Math.sin(v.x * 11 + v.y * 9 + s);
        v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals(); return g;
    });
  }
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), COL = new THREE.Color();
const setInst = (m, i, x, y, z, rx, ry, rz, sx, sy, sz) => { m.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz))); };

export class Arena {
  constructor(kit, room, fxRoot) {
    this.kit = kit; this.uid = room.uid; this.own = [];
    this.g = new THREE.Group(); this.fx = new THREE.Group(); fxRoot.add(this.fx); this.fxRoot = fxRoot;
    const b = (this.biome = BIOMES[room.biome]), rng = new RNG('decor' + room.seed);
    this.t = 0; this.crystals = []; this.portals = []; this.nodes = []; this.shopM = []; this.ver = -1; this.obsKey = '';
    const st = kit.stone;
    this.floorMat = this.mat({ ...st, color: b.floor, metalness: 0.18, roughness: 0.82, envMapIntensity: 0.9 });
    this.rockMat = this.mat({ ...st, color: b.rock, metalness: 0.05, roughness: 1 });
    this.trimMat = this.mat({ ...st, color: new THREE.Color(b.floor).multiplyScalar(1.25), metalness: 0.35, roughness: 0.6 });
    this.goldMat = this.mat({ color: 0xc79a4a, metalness: 1, roughness: 0.32, envMapIntensity: 1.4 });
    this.crysMat = this.mat({ color: b.accent, emissive: b.accent, emissiveIntensity: 1.15, metalness: 0.1, roughness: 0.12, flatShading: true });
    this.crysMat2 = this.mat({ color: b.accent2, emissive: b.accent2, emissiveIntensity: 0.9, metalness: 0.1, roughness: 0.12, flatShading: true });
    const ao = (m, o) => { const c = this.keep(m.clone()); c.setValues({ vertexColors: true, ...o }); return c; };
    this.paints = { rock: ao(this.trimMat), dark: ao(this.rockMat), gold: this.goldMat, glow: this.crysMat, glass: this.crysMat2, cloth: this.mat({ color: new THREE.Color(b.accent).lerp(new THREE.Color(b.floor), 0.5).multiplyScalar(0.16), roughness: 0.95, vertexColors: true }) };
    this.floor(room, rng); this.under(room, rng); this.decor(room, rng); this.sky(b); this.inlay(room, b); this.lamps(room, b);
    this.obst = new THREE.Group(); this.g.add(this.obst);
    this.props = new THREE.Group(); this.g.add(this.props);
    this.propsFx = new THREE.Group(); this.fx.add(this.propsFx);
  }
  keep(o) { this.own.push(o); return o; }
  mat(o) { return this.keep(new THREE.MeshStandardMaterial(o)); }
  // Places a sculpted prop; swap replaces the paint of one of its surfaces. Without the models file it returns nothing.
  prop(name, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, parent = this.g, swap = null, shadow = true) {
    const p = this.kit.models?.list.props[name]; if (!p) return null;
    return this.add(p.geo, p.slots.map(s => swap?.[s] || this.paints[s]), x, y, z, sx, sy, sz, ry, parent, shadow);
  }
  add(geo, mat, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, parent = this.g, shadow = true) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry; m.castShadow = shadow; m.receiveShadow = shadow; parent.add(m); return m;
  }
  glowMat(color, k = 1, opacity = 1) {
    return this.keep(new THREE.MeshBasicMaterial({ fog: false, map: this.kit.glow, color: new THREE.Color(color).multiplyScalar(k), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  }
  inst(geo, mat, n, shadow = true) { const m = this.keep(new THREE.InstancedMesh(geo, mat, n)); m.castShadow = shadow; m.receiveShadow = shadow; m.frustumCulled = false; this.g.add(m); return m; }

  inShape(room, x, z, pad) { return room.round ? Math.hypot(x, z) < room.hx + pad : Math.abs(x) < room.hx + pad && Math.abs(z) < room.hz + pad; }

  floor(room, rng) {
    const cells = [], R = Math.ceil(Math.max(room.hx, room.hz) / 2) + 2;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const x = i * 2, z = j * 2;
      if (this.inShape(room, x, z, 0.9)) cells.push([x, z, 0]);
      else if (this.inShape(room, x, z, 3) && rng.chance(0.45)) cells.push([x, z, 1]);
    }
    const m = this.inst(this.kit.models?.list.props.tile.geo || this.kit.tile, this.floorMat, cells.length);
    m.castShadow = false;
    cells.forEach(([x, z, broken], i) => {
      const y = broken ? -0.7 - rng.next() * 1.3 : -0.35 - rng.next() * 0.035;
      setInst(m, i, x, y, z, broken ? rng.range(-0.25, 0.25) : 0, (rng.int(0, 3) * Math.PI) / 2, broken ? rng.range(-0.25, 0.25) : 0, 1, 1, 1);
      const v = 0.72 + rng.next() * 0.42;
      m.setColorAt(i, COL.setRGB(v, v * (0.97 + rng.next() * 0.06), v));
    });
  }

  under(room, rng) {
    const n = 46, m = this.inst(this.kit.rocks[0], this.rockMat, n, false);
    for (let i = 0; i < n; i++) {
      const a = rng.next() * 6.283, d = Math.sqrt(rng.next()), x = Math.sin(a) * d * room.hx, z = Math.cos(a) * d * room.hz, s = rng.range(2.2, 3.8), sy = s * (0.9 + (1 - d) * 1.5);
      setInst(m, i, x * 0.94, -1 - sy * 1.42, z * 0.94, 0, rng.next() * 6, 0, s, sy, s);
    }
  }

  decor(room, rng) {
    const { kit } = this, P = [];
    const rim = room.round ? null : [];
    const put = (x, z, tall) => P.push([x, z, tall]);
    if (room.round) for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283 + 0.17; put(Math.sin(a) * (room.hx + 1.1), Math.cos(a) * (room.hx + 1.1), Math.cos(a) < 0.25); }
    else {
      for (let x = -room.hx; x <= room.hx + 0.1; x += (room.hx * 2) / 6) { put(x, -room.hz - 1.1, true); put(x, room.hz + 1.1, false); }
      for (let i = 1; i < 4; i++) { const z = -room.hz + (i * room.hz) / 2; put(-room.hx - 1.1, z, z < 1); put(room.hx + 1.1, z, z < 1); }
    }
    void rim;
    for (const [x, z, tall] of P) {
      const r = rng.next(), ry = rng.next() * 6;
      if (tall && r < 0.6 && kit.models) {
        const k = rng.next();
        if (k < 0.3) this.prop('ruin', x, 0, z, 1, rng.range(0.85, 1.3), 1, ry);
        else if (k < 0.52) this.prop('statue', x, 0, z, 1.05, 1.05, 1.05, Math.atan2(-x, -z));
        else { this.prop('column', x, 0, z, 1, rng.range(0.9, 1.1), 1, (Math.round(ry) * Math.PI) / 2); this.float(x, 7.4, z, 0.75, rng); }
      } else if (tall && r < 0.6) {
        const h = rng.chance(0.4) ? rng.range(1.4, 3) : rng.range(4.5, 6.5);
        this.add(kit.box, this.trimMat, x, 0.2, z, 1.7, 0.55, 1.7);
        this.add(kit.cyl8, this.trimMat, x, h / 2 + 0.4, z, 0.55, h, 0.55, ry);
        if (h > 4) { this.add(kit.box, this.trimMat, x, h + 0.55, z, 1.5, 0.45, 1.5); this.add(kit.cyl, this.goldMat, x, h + 0.25, z, 0.66, 0.12, 0.66); this.float(x, h + 1.7, z, 0.75, rng); }
      } else if (r < 0.85) this.cluster(x, z, tall ? rng.range(0.8, 1.5) : rng.range(0.35, 0.65), rng);
      else this.prop('rock' + rng.int(1, 3), x, 0.1, z, tall ? 1.3 : 0.7, tall ? 1.1 : 0.45, 1.1, ry) || this.add(rng.pick(kit.rocks), this.rockMat, x, 0.1, z, tall ? 1.3 : 0.7, tall ? 1.1 : 0.45, 1.1, ry);
    }
    // Distant islands give the void some depth.
    this.isles = [];
    for (let i = 0; i < 11; i++) {
      const a = rng.range(1.9, 4.4), d = rng.range(32, 70), g = new THREE.Group(), s = rng.range(2, 6);
      g.position.set(Math.sin(a) * d, rng.range(-16, 4), Math.cos(a) * d);
      if (!this.prop('isle', 0, s * 0.4, 0, s * 1.1, s * 1.1, s * 1.1, rng.next() * 6, g, null, false)) this.add(rng.pick(kit.rocks), this.rockMat, 0, 0, 0, s * 1.4, s, s * 1.2, rng.next() * 6, g, false);
      if (!kit.models) for (let k = 0; k < 4; k++) { const c = this.add(kit.crystal, k % 2 ? this.crysMat : this.crysMat2, rng.range(-s, s) * 0.7, s * 0.6, rng.range(-s, s) * 0.6, s * 0.35, s * rng.range(0.4, 0.9), s * 0.35, 0, g, false); c.rotation.z = rng.range(-0.4, 0.4); }
      this.g.add(g); this.isles.push([g, g.position.y, rng.next() * 6]);
    }
  }
  cluster(x, z, s, rng, parent = this.g) {
    const n = this.kit.models ? 0 : rng.int(3, 6);
    if (!n) this.prop('cluster' + rng.int(1, 2), x, 0, z, s * 1.15, s * rng.range(1, 1.4), s * 1.15, rng.next() * 6, parent);
    for (let i = 0; i < n; i++) {
      const m = this.add(this.kit.crystal, i % 3 ? this.crysMat : this.crysMat2, x + rng.range(-0.5, 0.5) * s, -0.1, z + rng.range(-0.5, 0.5) * s, s * rng.range(0.5, 1), s * rng.range(0.5, 1.25), s * rng.range(0.5, 1), rng.next() * 6, parent);
      m.rotation.x = rng.range(-0.45, 0.45); m.rotation.z = rng.range(-0.45, 0.45);
    }
    const g = new THREE.Mesh(this.kit.plane, this.haloMat || (this.haloMat = this.glowMat(this.biome.accent, 0.5, 0.55)));
    g.position.set(x, 0.05, z); g.scale.setScalar(5 * s); this.fx.add(g);
  }
  float(x, y, z, s, rng) { const m = this.add(this.kit.shard, this.crysMat, x, y, z, s, s * 1.6, s); this.crystals.push([m, y, rng.next() * 6]); }

  inlay(room, b) {
    const m = this.keep(new THREE.MeshBasicMaterial({ fog: false, map: this.kit.rune, color: new THREE.Color(b.accent).multiplyScalar(0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 }));
    const p = new THREE.Mesh(this.kit.plane, m); p.position.y = 0.03; p.scale.setScalar(Math.min(room.hx, room.hz) * 1.55); this.fx.add(p); this.rune = p;
  }

  lamps(room, b) {
    const pos = room.round ? [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    this.lights = pos.map(([x, z], i) => {
      const l = new THREE.PointLight(i % 2 ? b.accent : b.accent2, 48, 24, 1.8); l.position.set(x * (room.hx - 0.9), 4.3, z * (room.hz - 0.9)); this.g.add(l); this.prop('lamp', x * (room.hx + 0.55), 0, z * (room.hz + 0.55), 1, 1, 1, 0, this.g, { glow: i % 2 ? this.crysMat : this.crysMat2 }); return l;
    });
    // Soft volumetric shafts.
    const mat = this.keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { c: { value: new THREE.Color(b.light) }, t: { value: 0 } },
      vertexShader: 'varying vec2 u;varying float f;void main(){u=uv;vec4 m=modelViewMatrix*vec4(position,1.);f=abs(dot(normalize(normalMatrix*normal),normalize(m.xyz)));gl_Position=projectionMatrix*m;}',
      fragmentShader: 'uniform vec3 c;uniform float t;varying vec2 u;varying float f;void main(){float a=f*f*1.5*smoothstep(0.,.35,u.y)*smoothstep(1.,.5,u.y)*(.55+.45*sin(u.x*37.+t*.4)*sin(u.x*13.-t*.3));gl_FragColor=vec4(c*a*.06,1.);}',
    }));
    this.shaft = mat;
    const geo = this.keep(new THREE.CylinderGeometry(1.4, 4.2, 22, 32, 1, true));
    for (const [x, z] of [[-room.hx * 0.55, -room.hz * 0.5], [room.hx * 0.5, -room.hz * 0.15]]) { const s = new THREE.Mesh(geo, mat); s.position.set(x, 9, z); s.rotation.z = 0.28; this.fx.add(s); }
  }

  sky(b) {
    const [a, m, h] = b.sky.map(c => new THREE.Color(c));
    this.skyMat = this.keep(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { a: { value: a }, m: { value: m }, h: { value: h }, g: { value: new THREE.Color(b.accent) }, t: { value: 0 } },
      vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: NOISE + `uniform vec3 a,m,h,g;uniform float t;varying vec3 d;void main(){vec3 n=normalize(d);
        vec2 p=n.xz/(abs(n.y)+.35);float f=fbm(p*1.7+t*.006),f2=fbm(p*3.4-t*.01+f*2.);
        vec3 c=mix(m,a,smoothstep(-.45,.7,n.y));c=mix(c,h,smoothstep(.42,.85,f)*.75);c+=g*pow(max(f2,0.),4.)*.55*smoothstep(.35,.8,f);
        vec2 q=n.xz/(abs(n.y)+.2)*60.;vec2 i=floor(q);float s=step(.985,h21(i))*smoothstep(.35,.0,length(fract(q)-.5));
        c+=s*(.5+.5*sin(t*2.+h21(i)*40.))*.9;gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`,
    }));
    const dome = new THREE.Mesh(this.keep(new THREE.SphereGeometry(180, 32, 20)), this.skyMat); dome.frustumCulled = false; this.fx.add(dome);
    this.cloudMat = this.keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { m: { value: m }, g: { value: new THREE.Color(b.accent) }, t: { value: 0 }, k: { value: b === BIOMES[2] ? 1.5 : 0.32 } },
      vertexShader: 'varying vec2 p;void main(){p=(modelMatrix*vec4(position,1.)).xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: NOISE + `uniform vec3 m,g;uniform float t,k;varying vec2 p;void main(){vec2 q=p*.035;float f=fbm(q+vec2(t*.02,t*.013)),v=fbm(q*2.6+f*2.4-t*.03);
        float e=smoothstep(120.,30.,length(p));float r=pow(clamp(1.-abs(v*2.-1.),0.,1.),9.);
        gl_FragColor=vec4(m*(.35+f*1.5)+g*r*k*(.3+f),e*(.55+.45*f));}`,
    }));
    const c = new THREE.Mesh(this.kit.plane, this.cloudMat); c.position.y = -17; c.scale.setScalar(260); this.fx.add(c);
  }

  // ---------- parts that follow live room state ----------
  sync(room) {
    if (room.ver === this.ver) return;
    this.ver = room.ver;
    const key = JSON.stringify(room.obs) + (room.pz ? room.pz.kind : '');
    if (key !== this.obsKey) {
      this.obsKey = key; this.obst.clear();
      const rng = new RNG('obs' + room.seed);
      for (const o of room.obs) {
        if (o.k === 'pillar' && this.prop('pillar', o.x, 0, o.z, o.r, rng.range(0.8, 1.15), o.r, rng.next() * 6, this.obst)) continue;
        if (o.k === 'crystal' && this.prop('cluster' + rng.int(1, 2), o.x, 0, o.z, o.r * 1.1, o.r * rng.range(0.95, 1.25), o.r * 1.1, rng.next() * 6, this.obst)) continue;
        if (o.k === 'rock' && this.prop('rock' + rng.int(1, 3), o.x, 0.3, o.z, o.r, o.r * 0.9, o.r, rng.next() * 6, this.obst)) continue;
        if (o.k === 'pillar') { const h = rng.range(1.6, 3.4); this.add(this.kit.box, this.trimMat, o.x, 0.2, o.z, o.r * 1.9, 0.5, o.r * 1.9, 0, this.obst); this.add(this.kit.cyl8, this.trimMat, o.x, h / 2, o.z, o.r * 0.8, h, o.r * 0.8, 0.3, this.obst); this.add(this.kit.cyl, this.goldMat, o.x, h * 0.8, o.z, o.r * 0.82, 0.14, o.r * 0.82, 0, this.obst); }
        else if (o.k === 'crystal') { for (let i = 0; i < 5; i++) { const c = this.add(this.kit.crystal, i % 2 ? this.crysMat : this.crysMat2, o.x + rng.range(-0.4, 0.4) * o.r, -0.1, o.z + rng.range(-0.4, 0.4) * o.r, o.r * rng.range(0.8, 1.3), o.r * rng.range(0.7, 1.4), o.r * rng.range(0.8, 1.3), rng.next() * 6, this.obst); c.rotation.x = rng.range(-0.4, 0.4); c.rotation.z = rng.range(-0.4, 0.4); } }
        else if (o.k === 'rock') this.add(rng.pick(this.kit.rocks), this.rockMat, o.x, 0.3, o.z, o.r, o.r * 0.9, o.r, rng.next() * 6, this.obst);
      }
      this.buildPuzzle(room.pz);
    }
    if (room.pz) this.syncPuzzle(room.pz);
    if (room.portals.length && !this.portals.length) this.buildPortals(room.portals);
    if (room.shop.length && !this.shopM.length) this.buildShop(room.shop);
    if (room.type === 'rest' && !this.pool) this.buildPool();
  }

  buildPuzzle(pz) {
    this.props.clear(); this.propsFx.clear(); this.nodes = []; this.beams = []; this.tgts = [];
    if (!pz) return;
    const k = this.kit, base = (n, s = 0.75) => { if (this.prop('pedestal', n.x, 0, n.z, s, 1, s, 0, this.props)) return; this.add(k.cyl, this.trimMat, n.x, 0.18, n.z, s, 0.36, s, 0, this.props); this.add(k.cyl, this.goldMat, n.x, 0.37, n.z, s * 0.86, 0.06, s * 0.86, 0, this.props); };
    const halo = n => { const h = new THREE.Mesh(k.plane, this.glowMat(this.biome.accent, 0.8, 0)); h.position.set(n.x, 0.07, n.z); h.scale.setScalar(4.4); this.propsFx.add(h); return h; };
    for (const n of pz.nodes) {
      const o = { halo: halo(n) };
      if (n.k === 'mirror') {
        base(n);
        const g = new THREE.Group(); g.position.set(n.x, 1.15, n.z);
        if (!this.prop('mirror', 0, 0, 0, 1, 1, 1, 0, g)) this.add(k.box, this.goldMat, 0, 0, 0, 1.75, 1.35, 0.1, 0, g);
        const glass = this.keep(new THREE.MeshStandardMaterial({ color: 0xdff6ff, metalness: 1, roughness: 0.04, envMapIntensity: 2.2, emissive: 0x3f8fb0, emissiveIntensity: 0.35 }));
        this.add(k.box, glass, 0, 0, 0, 1.55, 1.15, 0.16, 0, g);
        g.rotation.y = n.s ? -Math.PI / 4 : Math.PI / 4; this.props.add(g); o.g = g;
      } else if (n.k === 'pad') {
        const mt = this.mat({ color: 0x33404d, emissive: this.biome.accent, emissiveIntensity: 0, metalness: 0.4, roughness: 0.4 });
        o.m = this.add(k.box, mt, n.x, 0.09, n.z, 2.3, 0.22, 2.3, 0, this.props); o.mat = mt;
      } else {
        base(n);
        const mt = this.mat({ ...k.stone, color: 0x8292a5, emissive: 0xffffff, emissiveIntensity: 0, metalness: 0.3, roughness: 0.6 });
        o.m = this.prop('stele', n.x, 1.3, n.z, 1, 1, 1, 0, this.props, { rock: mt }) || this.add(k.box, mt, n.x, 1.3, n.z, 1.05, 1.9, 0.55, 0, this.props); o.mat = mt;
        const gm = this.keep(new THREE.MeshBasicMaterial({ fog: false, map: glyphTexture(GLYPHS[n.g % GLYPHS.length]), transparent: true, depthWrite: false, color: 0xffffff }));
        o.glyph = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(1.15, 1.15)), gm); o.glyph.position.set(n.x, 1.45, n.z + 0.3); o.glyph.rotation.x = -0.15; this.propsFx.add(o.glyph);
      }
      this.nodes.push(o);
    }
    if (pz.kind === 'beam') {
      for (const e of pz.emit) {
        base(e, 0.8); const c = BEAM_COLORS[e.c];
        const mt = this.mat({ color: c, emissive: c, emissiveIntensity: 2.2, roughness: 0.2, flatShading: true });
        if (this.prop('emitter', e.x, 1.15, e.z, 1, 1, 1, Math.atan2(e.dx, e.dz), this.props, { glow: mt })) continue;
        this.add(k.shard, mt, e.x, 1.15, e.z, 1.2, 1.2, 1.2, 0, this.props);
        const nz = this.add(k.cyl, this.goldMat, e.x + e.dx * 0.6, 1.15, e.z + e.dz * 0.6, 0.28, 0.5, 0.28, 0, this.props); nz.rotation.set(e.dz ? Math.PI / 2 : 0, 0, e.dx ? Math.PI / 2 : 0);
      }
      for (const t of pz.tgt) {
        base(t, 0.85); const c = BEAM_COLORS[t.c], mt = this.mat({ color: c, emissive: c, emissiveIntensity: 0.12, roughness: 0.15, metalness: 0.2, flatShading: true });
        this.prop('claw', t.x, 0.38, t.z, 1, 1, 1, 0, this.props);
        const m = this.add(k.shard, mt, t.x, 1.35, t.z, 1.35, 2, 1.35, 0, this.props);
        const h = new THREE.Mesh(k.plane, this.glowMat(c, 1, 0.35)); h.position.set(t.x, 0.07, t.z); h.scale.setScalar(4.6); this.propsFx.add(h);
        this.tgts.push({ m, mt, h });
      }
      this.beamG = new THREE.Group(); this.propsFx.add(this.beamG);
      this.beamGeo = this.beamGeo || this.keep(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2));
      this.beamMats = this.beamMats || BEAM_COLORS.map(c => [
        this.keep(new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(c).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(2.4) })),
        this.keep(new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(c).multiplyScalar(0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })),
      ]);
    }
  }

  syncPuzzle(pz) {
    pz.nodes.forEach((n, i) => {
      const o = this.nodes[i]; if (!o) return;
      o.n = n;
      if (n.k === 'pad') o.want = n.s ? 1.5 : 0.02;
      else if (o.glyph) {
        const vis = pz.kind === 'seq' || n.s > 0;
        o.glyph.visible = vis;
        const c = n.s === 3 ? 0xff3040 : n.s === 2 ? 0x7dffb0 : n.s === 1 ? this.biome.accent : 0x8fa3b8;
        o.glyph.material.color.set(c).multiplyScalar(n.s ? 2.4 : 0.55);
        o.mat.emissive.set(n.s ? c : 0x000000); o.want = n.s ? 0.55 : 0;
      }
    });
    if (pz.kind === 'beam') {
      this.beamG.clear();
      for (const [x1, z1, x2, z2, c] of pz.segs) {
        const L = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(x2 - x1, z2 - z1);
        for (const [k, r] of [[0, 0.055], [1, 0.2]]) { const m = new THREE.Mesh(this.beamGeo, this.beamMats[c][k]); m.position.set((x1 + x2) / 2, 1.15, (z1 + z2) / 2); m.scale.set(r, r, L); m.rotation.y = a; this.beamG.add(m); }
      }
      pz.tgt.forEach((t, i) => { this.tgts[i].mt.emissiveIntensity = t.lit ? 3 : 0.12; this.tgts[i].h.material.opacity = t.lit ? 1 : 0.3; });
    }
    this.pz = pz;
  }

  buildPortals(list) {
    for (const p of list) {
      const g = new THREE.Group(); g.position.set(p.x, 0, p.z - 0.5);
      const c = new THREE.Color(ROOM_TYPES[p.type].color);
      if (!this.prop('arch', 0, 0, 0, 1, 1, 1, 0, g)) for (const s of [-1, 1]) { this.add(this.kit.box, this.trimMat, s * 1.45, 1.5, 0, 0.55, 3, 0.7, 0, g); this.add(this.kit.box, this.goldMat, s * 1.45, 3.05, 0, 0.7, 0.18, 0.85, 0, g); const k = this.add(this.kit.shard, this.crysMat, s * 1.45, 3.6, 0, 0.45, 0.8, 0.45, 0, g); this.crystals.push([k, 3.6, s]); }
      const mt = this.keep(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: c }, t: { value: 0 } },
        vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: NOISE + `uniform vec3 c;uniform float t;varying vec2 u;void main(){float r=length(u*vec2(1.,.9)),a=r>1e-4?atan(u.y,u.x):0.;float s=fbm(vec2(a*1.6+r*4.-t*1.2,r*3.-t*.7));
          float e=smoothstep(1.,.82,r);float rim=smoothstep(.62,.9,r)*e;gl_FragColor=vec4(c*(s*1.1+rim*2.2)+vec3(1.)*pow(max(s,0.),5.)*1.5,e*(.72+rim));}`,
      }));
      const disc = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(2.7, 3.2)), mt); disc.position.y = 1.65; g.add(disc);
      const gl = new THREE.Mesh(this.kit.plane, this.glowMat(c, 0.9, 0.8)); gl.position.set(p.x, 0.06, p.z + 0.6); gl.scale.set(5.5, 1, 5); this.fx.add(gl);
      g.scale.y = 0.01; this.g.add(g); this.portals.push({ g, mt });
    }
  }
  buildShop(list) {
    for (const it of list) {
      if (!this.prop('stand', it.x, 0, it.z)) { this.add(this.kit.cyl8, this.trimMat, it.x, 0.45, it.z, 0.7, 0.9, 0.7); this.add(this.kit.cyl, this.goldMat, it.x, 0.93, it.z, 0.72, 0.08, 0.72); }
      const c = { heal: 0x66ff99, boon: 0x4fb4ff, rare: 0xc47bff, hp: 0xff6f8f, reroll: 0xffd75a }[it.k];
      const m = this.add(this.kit.shard, this.mat({ color: c, emissive: c, emissiveIntensity: 1.5, roughness: 0.15, flatShading: true }), it.x, 1.75, it.z, 0.75, 1, 0.75);
      this.crystals.push([m, 1.75, it.x]); this.shopM.push(m);
    }
  }
  buildPool() {
    const basin = this.prop('basin', 0, 0, 0); this.pool = basin || this.add(this.kit.cyl, this.trimMat, 0, 0.15, 0, 2.6, 0.5, 2.6);
    const w = this.mat({ color: this.kit.models ? 0x1f7a5c : 0x4fffc0, emissive: 0x2fd89a, emissiveIntensity: this.kit.models ? 0.12 : 0.45, roughness: this.kit.models ? 0.35 : 0.05, metalness: 0.4, envMapIntensity: this.kit.models ? 0.25 : 1 }); this.add(this.kit.cyl, w, 0, 0.42, 0, 2.3, 0.05, 2.3);
    if (!basin) this.cluster(0, 0, 0.75, new RNG('pool'));
  }

  update(dt, me) {
    this.t += dt; const t = this.t;
    this.skyMat.uniforms.t.value = this.cloudMat.uniforms.t.value = this.shaft.uniforms.t.value = t;
    this.rune.rotation.y = t * 0.03; this.rune.material.opacity = 0.28 + Math.sin(t * 1.3) * 0.08;
    this.crysMat.emissiveIntensity = 1.1 + Math.sin(t * 1.7) * 0.25;
    for (const [m, y, o] of this.crystals) { m.position.y = y + Math.sin(t * 1.6 + o) * 0.14; m.rotation.y = t * 0.8 + o; }
    for (const [g, y, o] of this.isles) g.position.y = y + Math.sin(t * 0.3 + o) * 0.9;
    for (const p of this.portals) { p.mt.uniforms.t.value = t; p.g.scale.y = Math.min(1, p.g.scale.y + dt * 2.2); }
    const pz = this.pz, k = Math.min(1, dt * 12);
    this.nodes.forEach((o, i) => {
      const n = o.n; if (!n) return;
      if (o.g) { const w = n.s ? -Math.PI / 4 : Math.PI / 4; o.g.rotation.y += (w - o.g.rotation.y) * k; }
      if (o.mat) o.mat.emissiveIntensity += (o.want - o.mat.emissiveIntensity) * k;
      const near = me && pz && !pz.solved && Math.hypot(me.x - n.x, me.z - n.z) < 2.2;
      const hint = pz && pz.hint && !pz.solved && ((pz.kind === 'beam' && n.sol >= 0 && n.s !== n.sol) || (pz.kind === 'lights' && n.sol));
      o.halo.material.opacity = near ? 0.9 : hint ? 0.45 + 0.35 * Math.sin(t * 5) : 0;
      if (i >= 0 && hint) o.halo.material.color.set(0xffd45a); else o.halo.material.color.set(this.biome.accent);
    });
  }
  dispose() { this.g.removeFromParent(); this.fx.removeFromParent(); for (const o of this.own) o.dispose(); this.own = []; }
}
