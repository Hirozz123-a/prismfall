// Particles, telegraphs, projectiles and short-lived effects.
import * as THREE from 'three';

const MAXP = 5000;
const H = `varying vec2 p;varying vec2 u;`;

export class Fx {
  constructor(root, kit) {
    this.root = root; this.kit = kit; this.t = 0; this.live = []; this.tele = new Map(); this.shots = {}; this.density = 1;
    // GPU particles: attributes are written once at spawn, motion happens in the shader.
    const g = (this.pg = new THREE.BufferGeometry());
    this.at = {};
    for (const [n, s] of [['position', 3], ['vel', 3], ['col', 3], ['inf', 4]]) { const a = new THREE.BufferAttribute(new Float32Array(MAXP * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); this.at[n] = a; }
    this.at.inf.array.fill(-99); this.head = 0; this.dirty = false;
    this.pm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, map: { value: kit.glow }, px: { value: 900 } },
      vertexShader: `attribute vec3 vel,col;attribute vec4 inf;uniform float t,px;varying vec3 c;varying float a;
        void main(){float k=t-inf.x,l=k/max(inf.y,.001);if(l<0.||l>1.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;a=0.;c=col;return;}
        float d=(1.-exp(-3.*k))/3.;vec3 q=position+vel*d+vec3(0.,-inf.w*k*k*.5,0.);if(q.y<.05&&inf.w>0.)q.y=.05;
        vec4 m=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(180.,inf.z*(1.-l*.75)*px/-m.z);a=(1.-l)*smoothstep(0.,.05,l+.02);c=col;}`,
      fragmentShader: 'uniform sampler2D map;varying vec3 c;varying float a;void main(){float s=texture2D(map,gl_PointCoord).a;gl_FragColor=vec4(c*s*a,1.);}',
    });
    this.points = new THREE.Points(g, this.pm); this.points.frustumCulled = false; root.add(this.points);
    this.unit = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.lane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    this.cyl = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.ball = new THREE.IcosahedronGeometry(1, 3);
    this.bolt = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0);
    const shot = (geo, color, k, n = 280) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(color).multiplyScalar(k) }), n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; root.add(m); return m; };
    const dart = new THREE.OctahedronGeometry(1, 0).scale(0.32, 0.32, 1.9), orb = new THREE.IcosahedronGeometry(1, 2);
    const wave = new THREE.TorusGeometry(1, 0.13, 6, 24, 2.2).rotateZ((Math.PI - 2.2) / 2).rotateX(Math.PI / 2);
    this.shots = { arrow: shot(dart, 0x9fe8ff, 2.2), orb: shot(orb, 0xb58cff, 2), wave: shot(wave, 0x8fe4ff, 2), shard: shot(dart, 0xff3a5e, 2.2), orbE: shot(orb, 0xff3f7a, 1.9) };
    this.halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false, map: kit.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 300);
    this.halo.frustumCulled = false; this.halo.count = 0; for (let i = 0; i < 300; i++) this.halo.setColorAt(i, new THREE.Color(1, 1, 1)); root.add(this.halo);
    this.M = new THREE.Matrix4(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.C = new THREE.Color();
    this.slashMat = c => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, k: { value: 0 }, half_: { value: 1 }, dir: { value: 1 } },
      vertexShader: 'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 c;uniform float k,half_,dir;varying vec2 p;void main(){float r=length(p),a=(r>1e-4?atan(p.x,p.y):0.)*dir/half_;float head=-1.+k*3.2;float tr=smoothstep(head-1.5,head,a)*step(a,head)*step(abs(a),1.);
        float b=smoothstep(.62,.95,r)*smoothstep(1.,.96,r);gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.85,.95,r)*.7)*tr*b*1.35*(1.-k*.5),1.);}`,
    });
  }

  p(x, y, z, vx, vy, vz, color, size, life, grav = 0, k = 1.6) {
    const i = this.head; this.head = (i + 1) % MAXP;
    const c = this.C.set(color);
    this.at.position.setXYZ(i, x, y, z); this.at.vel.setXYZ(i, vx, vy, vz); this.at.col.setXYZ(i, c.r * k, c.g * k, c.b * k); this.at.inf.setXYZW(i, this.t, life, size, grav); this.dirty = true;
  }
  burst(x, y, z, n, color, spd, size = 0.35, life = 0.6, grav = 6, up = 0.6) {
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = spd * (0.35 + Math.random() * 0.9), e = Math.random() * up; this.p(x, y, z, Math.sin(a) * s, e * spd * 1.5 + Math.random(), Math.cos(a) * s, color, size * (0.5 + Math.random()), life * (0.5 + Math.random() * 0.8), grav); }
  }
  add(o, life, f) { this.root.add(o); this.live.push({ o, t: 0, life, f }); return o; }
  ring(x, z, r, color, life = 0.45, k = 1.6, y = 0.12) {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(k) }, k: { value: 0 } },
      vertexShader: 'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 c;uniform float k;varying vec2 p;void main(){float r=length(p),e=max(1.-pow(max(1.-k,0.),3.),.001);float b=smoothstep(e-.22,e,r)*smoothstep(e+.02,e,r)+.25*smoothstep(e,0.,r)*(1.-k);gl_FragColor=vec4(c*b*(1.-k),1.);}' });
    const o = new THREE.Mesh(this.unit, m); o.position.set(x, y, z); o.scale.setScalar(r);
    this.add(o, life, k => { m.uniforms.k.value = k; });
  }
  slash(x, z, a, r, half, color, dir = 1, life = 0.24, y = 1) {
    const m = this.slashMat(color); m.uniforms.half_.value = half; m.uniforms.dir.value = dir;
    const o = new THREE.Mesh(this.unit, m); o.position.set(x, y, z); o.rotation.y = a; o.scale.set(r, 1, r); this.add(o, life, k => { m.uniforms.k.value = k; }); return o;
  }
  flash(x, y, z, r, color, life = 0.22, k = 2) {
    const m = new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const o = new THREE.Mesh(this.ball, m); o.position.set(x, y, z); this.add(o, life, t => { o.scale.setScalar(r * (0.4 + 0.6 * Math.sqrt(t))); m.opacity = (1 - t) * 0.8; });
  }
  zap(x1, y1, z1, x2, y2, z2, color, life = 0.22) {
    const n = 7, pts = [], a = this.V.set(x1, y1, z1).clone(), b = new THREE.Vector3(x2, y2, z2);
    for (let i = 0; i <= n; i++) { const v = a.clone().lerp(b, i / n); if (i && i < n) v.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.9)); pts.push(v); }
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(color).multiplyScalar(2.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < n; i++) { const s = new THREE.Mesh(this.bolt, m), d = pts[i + 1].clone().sub(pts[i]), L = d.length() || 0.01; s.position.copy(pts[i]); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L)); s.scale.set(0.05, L, 0.05); g.add(s); }
    g.userData.m = m; this.add(g, life, k => { m.opacity = 1 - k; });
  }
  pillar(x, z, r, color, life = 0.6, h = 14) {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) }, k: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;uniform float k;varying vec2 u;void main(){gl_FragColor=vec4(c*pow(clamp(1.-u.y,0.,1.),1.6)*(1.-k)*1.3,1.);}' });
    const o = new THREE.Mesh(this.bolt, m); o.position.set(x, 0, z); this.add(o, life, k => { m.uniforms.k.value = k; o.scale.set(r * (1 - k * 0.6), h, r * (1 - k * 0.6)); });
  }

  // ---------- telegraphs ----------
  makeTele(h) {
    const laser = h.k === 'z', lane = laser || h.k === 'l';
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2,
      uniforms: { k: { value: 0 }, t: { value: 0 }, w: { value: h.w }, inn: { value: h.k === 'ring' ? h.w / h.r : 0 }, asp: { value: h.len / (h.w || 1) } },
      vertexShader: 'varying vec2 p;varying vec2 u;void main(){p=position.xz;u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: lane
        ? H + `uniform float k,t,asp;void main(){float x=abs(p.x)*2.,y=p.y;float edge=smoothstep(.8,.97,x);float ch=step(.5,fract(y*asp*.8-t*2.-x*.35));float f=step(y,k);vec3 c=mix(vec3(1.,.16,.1),vec3(1.,.75,.3),edge);gl_FragColor=vec4(c*1.3,.16+edge*.7+f*.25+ch*.12*f);}`
        : H + `uniform float k,t,w,inn;void main(){float r=length(p);if(r>1.||r<inn)discard;${h.k === 'cone' ? 'float a=r>1e-4?abs(atan(p.x,p.y)):0.;if(a>w*.5)discard;float se=smoothstep(w*.5-.09,w*.5-.02,a);' : 'float se=0.;'}
          float edge=max(smoothstep(.92,.985,r),se);if(inn>0.)edge=max(edge,smoothstep(inn+.05,inn+.01,r));float q=inn+(1.-inn)*k;float f=step(r,q),fr=smoothstep(q-.12,q,r)*f;vec3 c=mix(vec3(1.,.13,.08),vec3(1.,.8,.35),max(edge,fr*.8));gl_FragColor=vec4(c*1.35,.14+edge*.75+f*.22+fr*.35);}`,
    });
    const o = new THREE.Mesh(lane ? this.lane : this.unit, m); o.renderOrder = 2; this.root.add(o);
    const r = { o, m };
    if (laser) {
      r.core = new THREE.Mesh(this.cyl, new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(2, 0.9, 0.75) }));
      r.aura = new THREE.Mesh(this.cyl, new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(0.55, 0.07, 0.05), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.root.add(r.core, r.aura);
    }
    if (h.fall) { r.rock = new THREE.Mesh(this.ball, new THREE.MeshBasicMaterial({ fog: false, color: new THREE.Color(2.4, 1.1, 0.6) })); this.root.add(r.rock); }
    return r;
  }
  killTele(r) { for (const o of [r.o, r.core, r.aura, r.rock]) if (o) { o.removeFromParent(); o.material.dispose(); } }
  syncTele(map, tint) {
    for (const h of map.values()) {
      let r = this.tele.get(h.id);
      if (!r) this.tele.set(h.id, (r = this.makeTele(h)));
      const k = Math.min(1, h.t / h.dur), u = r.m.uniforms;
      u.k.value = k; u.t.value = this.t;
      r.o.position.set(h.x, 0.09, h.z); r.o.rotation.y = h.a;
      if (h.k === 'l' || h.k === 'z') r.o.scale.set(h.w, 1, h.len); else r.o.scale.set(h.r, 1, h.r);
      if (r.core) {
        const on = h.t >= h.dur, w = on ? 1 + Math.sin(this.t * 50) * 0.12 : 0.06;
        for (const [m, s] of [[r.core, 0.2], [r.aura, 0.52]]) { m.position.set(h.x, 1, h.z); m.rotation.y = h.a; m.scale.set(h.w * s * w, h.w * s * w, h.len); }
        r.o.visible = !on || Math.sin(this.t * 40) > -2;
        if (on && Math.random() < 0.6 * this.density) { const d = Math.random() * h.len; this.p(h.x + Math.sin(h.a) * d, 0.5, h.z + Math.cos(h.a) * d, (Math.random() - 0.5) * 4, 3 * Math.random(), (Math.random() - 0.5) * 4, 0xff7050, 0.3, 0.4); }
      }
      if (r.rock) { const y = (1 - k) * 16 + 0.3; r.rock.material.color.set(tint).lerp(this.C.set(0xffffff), 0.4).multiplyScalar(2); r.rock.position.set(h.x + (1 - k) * 3, y, h.z - (1 - k) * 3); r.rock.scale.setScalar(k > 0.45 ? 0.42 : 0.01); if (k > 0.45 && Math.random() < 0.7) this.p(r.rock.position.x, y, r.rock.position.z, 0, 2, 0, tint, 0.55, 0.4); }
    }
    for (const [id, r] of this.tele) if (!map.has(id)) { this.killTele(r); this.tele.delete(id); }
  }

  syncShots(map, alpha) {
    const n = {}; for (const k in this.shots) n[k] = 0;
    let h = 0;
    for (const s of map.values()) {
      const m = this.shots[s.k]; if (!m || n[s.k] >= 280) continue;
      const x = s.px + (s.x - s.px) * alpha, z = s.pz + (s.z - s.pz) * alpha, R = s.k === 'wave' ? s.r * 1.2 : s.r;
      this.M.compose(this.V.set(x, 0.95, z), this.Q.setFromEuler(this.E.set(0, s.a, 0)), this.S.set(R, R, R)); m.setMatrixAt(n[s.k]++, this.M);
      if (h < 300) { this.M.compose(this.V.set(x, 0.12, z), this.Q.identity(), this.S.setScalar(R * 4.2)); this.halo.setMatrixAt(h, this.M); this.halo.setColorAt(h++, s.own ? this.C.setRGB(0.18, 0.5, 0.75) : this.C.setRGB(0.8, 0.1, 0.22)); }
      if (Math.random() < 0.35 * this.density) this.p(x, 0.95, z, 0, 0.4, 0, s.own ? (s.k === 'orb' ? 0xa070ff : 0x66d0ff) : 0xff3060, R * 0.9, 0.28, 0, 1);
    }
    for (const k in this.shots) { this.shots[k].count = n[k]; this.shots[k].instanceMatrix.needsUpdate = true; }
    this.halo.count = h; this.halo.instanceMatrix.needsUpdate = true; this.halo.instanceColor.needsUpdate = true;
  }

  ambient(dt, cx, cz, color) { // Drifting motes around the camera target.
    this.am = (this.am || 0) + dt * 26 * this.density;
    while (this.am > 1) { this.am--; this.p(cx + (Math.random() - 0.5) * 36, Math.random() * 5 - 1, cz + (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 1.4, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 1.4, color, 0.12 + Math.random() * 0.14, 3 + Math.random() * 2, 0, 1.2); }
  }
  update(dt) {
    this.t += dt; this.pm.uniforms.t.value = this.t;
    if (this.dirty) { for (const k in this.at) this.at[k].needsUpdate = true; this.dirty = false; }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]; l.t += dt;
      if (l.t >= l.life) { this.live.splice(i, 1); this.drop(l.o); } else l.f(l.t / l.life, dt);
    }
  }
  drop(o) { o.removeFromParent(); (o.userData.m || o.material).dispose(); }
  clear() { for (const l of this.live) this.drop(l.o); this.live = []; for (const r of this.tele.values()) this.killTele(r); this.tele.clear(); }
}
