// Loads the sculpted models (made by art/build.py) and the material that paints them.
import * as THREE from 'three';

export class Models {
  static async load(url) {
    const r = await fetch(url); if (!r.ok) throw new Error('models ' + r.status);
    return new Models(await r.arrayBuffer());
  }
  constructor(buf) {
    const dv = new DataView(buf); if (dv.getUint32(0) !== 0x50464d31) throw new Error('models: wrong file');
    const n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), at = 8 + n;
    this.mats = head.mats; this.list = head.models;
    for (const [name, parts] of Object.entries(head.models)) for (const p of Object.values(parts)) if (p.n) p.geo = this.geometry(buf, at, p, name === 'props');
  }
  geometry(buf, at, p, prop) {
    const v = new Int16Array(buf, at + p.v, p.n * 4), w = new Int8Array(buf, at + p.w, p.n * 4), pos = new Float32Array(p.n * 3), d = new Uint8Array(p.n * 4), k = p.s / 32767;
    for (let i = 0; i < p.n; i++) {
      for (let j = 0; j < 3; j++) pos[i * 3 + j] = v[i * 4 + j] * k;
      d[i * 4] = v[i * 4 + 3] & 255; d[i * 4 + 1] = Math.max(0, w[i * 4 + 3]); d[i * 4 + 2] = v[i * 4 + 3] >> 8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(w, 4), 3, 0, true));
    g.setIndex(new THREE.BufferAttribute(p.n < 65536 ? new Uint16Array(buf, at + p.i, p.c) : new Uint32Array(buf, at + p.i, p.c), 1));
    if (prop) { // Stone textures are projected from the side each surface faces.
      const uv = new Float32Array(p.n * 2), col = new Float32Array(p.n * 3);
      for (let i = 0; i < p.n; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], a = Math.abs(w[i * 4]), b = Math.abs(w[i * 4 + 1]), c = Math.abs(w[i * 4 + 2]);
        uv[i * 2] = (b >= a && b >= c ? x : a > c ? z : x) * 0.5; uv[i * 2 + 1] = (b >= a && b >= c ? z : y) * 0.5;
        col.fill(0.3 + 0.7 * d[i * 4 + 1] / 127, i * 3, i * 3 + 3);
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      p.g.forEach(([, s, c], i) => g.addGroup(s, c, i)); p.slots = p.g.map(q => this.mats[q[0]]);
    } else g.setAttribute('aD', new THREE.BufferAttribute(d, 4));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  // Adds the model's joints and meshes to a group and returns the joints by name.
  build(name, root, mat) {
    const out = {}, parts = this.list[name];
    const make = k => {
      if (out[k]) return out[k];
      const p = parts[k], j = (out[k] = new THREE.Group()); j.position.set(...p.at); (p.p ? make(p.p) : root).add(j);
      if (p.geo) { const m = new THREE.Mesh(p.geo, mat); m.castShadow = m.receiveShadow = true; j.add(m); }
      return j;
    };
    Object.keys(parts).forEach(make);
    return out;
  }
  height(name) { let h = 0; for (const p of Object.values(this.list[name])) if (p.geo && !p.p) h = Math.max(h, p.at[1] + p.geo.boundingBox.max.y); return h; }
}

// name: [colour, metalness, roughness, glow, rim light, anime shading]
const BASE = {
  body: [0x1b2338, 0.1, 0.62, 0, 1, 0.8], steel: [0xb9c6da, 0.92, 0.3, 0, 0.8, 0], gold: [0xe0a94c, 1, 0.28, 0, 0.5, 0], cloth: [0x3a6ea8, 0, 0.8, 0, 0.9, 1], cloth2: [0xa9b1c6, 0, 0.78, 0, 0.6, 1],
  leather: [0x4a2d20, 0.05, 0.6, 0, 0.8, 0.7], skin: [0xe9b498, 0, 0.6, 0.13, 0.5, 1], hair: [0x2a2f45, 0, 0.42, 0, 1, 1], eyew: [0xd8dcea, 0, 0.6, 0.1, 0, 0], iris: [0x2f8fff, 0, 0.3, 0.18, 0, 0], ink: [0x120f18, 0, 0.6, 0, 0, 0],
  glow: [0xffffff, 0, 0.25, 1, 0, 0], bone: [0xa89b82, 0, 0.6, 0, 0.6, 0.8], rock: [0x4a505a, 0, 0.9, 0, 0.3, 0.4], dark: [0x17141f, 0.2, 0.55, 0, 1.1, 0.6], glass: [0xbfe9ff, 0.3, 0.08, 0.16, 1, 0], flesh: [0x4a3a5e, 0, 0.6, 0, 1, 0.8], fur: [0x3a2a30, 0, 0.8, 0, 1, 0.8],
};

// One material paints a whole character: every vertex carries the number of its surface.
export function paint(models, look, glowMat, rim) {
  const pal = [], par = [], c = new THREE.Color();
  for (const n of models.mats) { const b = BASE[n], o = look[n], [hex, metal, rough, glow, r, toon] = Array.isArray(o) ? [...o, ...b.slice(o.length)] : [o ?? b[0], ...b.slice(1)]; c.set(hex); pal.push(new THREE.Vector4(c.r, c.g, c.b, metal)); par.push(new THREE.Vector4(rough, glow, r, toon)); }
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 1, envMapIntensity: 1.1 });
  const u = (m.userData.u = { pal: { value: pal }, par: { value: par }, rimC: { value: new THREE.Color(rim) }, gC: { value: glowMat.emissive }, gK: { get value() { return glowMat.emissiveIntensity; } }, uT: { value: 0 }, uW: { value: 0 } });
  m.onBeforeCompile = s => {
    Object.defineProperties(s.uniforms, Object.getOwnPropertyDescriptors(u));
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aD;uniform vec4 pal[${pal.length}];uniform vec4 par[${pal.length}];uniform float uT,uW;varying vec4 vPal;varying vec4 vPar;varying float vAo;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      int mi=int(aD.x+.5);vPal=pal[mi];vPar=par[mi];vAo=aD.y/127.;float sw=aD.z*.01;
      transformed.x+=sin(uT*5.+position.y*5.)*.035*sw*(.5+uW);transformed.z+=sin(uT*6.3+position.y*6.+position.x*5.)*.04*sw*(.5+uW);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimC,gC;uniform float gK;varying vec4 vPal;varying vec4 vPar;varying float vAo;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb*=vPal.rgb*mix(vec3(.62,.5,.62),vec3(1.),smoothstep(0.,.75,vAo));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vPar.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vPal.a;')
      .replace('#include <emissivemap_fragment>', `{float fr=clamp(1.-dot(normal,normalize(vViewPosition)),0.,1.);
        totalEmissiveRadiance+=rimC*vPar.z*fr*fr*fr*(.35+.65*vAo);
        // Pure glow takes the character's colour; eyes and ice shine in their own.
        totalEmissiveRadiance+=(vPar.y>.99?gC*(.75+.5*(1.-fr)):vPal.rgb*vPar.y)*gK*(vPar.y>.99?.5:.6);if(vPar.y>.99)diffuseColor.rgb*=gC;}`)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL=saturate(dot(geometryNormal,directLight.direction));dotNL=mix(dotNL,smoothstep(.1,.24,dotNL)*.45+smoothstep(.5,.62,dotNL)*.25,vPar.w);'))
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=mix(.3,1.,vAo);reflectedLight.indirectSpecular*=mix(.15,1.,vAo);reflectedLight.directDiffuse*=mix(.6,1.,vAo);');
  };
  return m;
}
