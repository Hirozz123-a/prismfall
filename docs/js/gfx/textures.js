// Procedural textures: every surface is generated at start-up, so the game ships no image files.
import * as THREE from 'three';

function noiseField(n, seed) { // Tileable fractal value noise.
  const out = new Float32Array(n * n);
  let amp = 0.5, tot = 0;
  const rnd = (x, y, k) => { let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(k + seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  for (let o = 0, f = 4; o < 6; o++, f *= 2, amp *= 0.55) {
    tot += amp;
    for (let y = 0; y < n; y++) {
      const gy = (y / n) * f, y0 = Math.floor(gy), ty = gy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const gx = (x / n) * f, x0 = Math.floor(gx), tx = gx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = rnd(x0 % f, y0 % f, o), b = rnd((x0 + 1) % f, y0 % f, o), c = rnd(x0 % f, (y0 + 1) % f, o), d = rnd((x0 + 1) % f, (y0 + 1) % f, o);
        out[y * n + x] += amp * (a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy);
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }
function toTex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function stoneTextures(n = 512) {
  const h = noiseField(n, 7), h2 = noiseField(n, 91), H = new Float32Array(n * n);
  for (let i = 0; i < H.length; i++) {
    const crack = Math.abs(h2[i] - 0.5) < 0.012 ? 1 - Math.abs(h2[i] - 0.5) / 0.012 : 0;
    H[i] = h[i] - crack * 0.25;
  }
  const alb = canvas(n), nor = canvas(n), rou = canvas(n);
  const put = (c, f) => { const x = c.getContext('2d'), d = x.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = f(i % n, (i / n) | 0, i); d.data[i * 4] = v[0]; d.data[i * 4 + 1] = v[1]; d.data[i * 4 + 2] = v[2]; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); };
  put(alb, (x, y, i) => { const v = 120 + H[i] * 190; return [v, v, v]; });
  put(nor, (x, y) => {
    const g = (a, b) => H[((b + n) % n) * n + ((a + n) % n)];
    const dx = (g(x - 1, y) - g(x + 1, y)) * 5, dy = (g(x, y - 1) - g(x, y + 1)) * 5, l = 1 / Math.hypot(dx, dy, 1);
    return [(dx * l * 0.5 + 0.5) * 255, (-dy * l * 0.5 + 0.5) * 255, (l * 0.5 + 0.5) * 255];
  });
  put(rou, (x, y, i) => { const v = 110 + h2[i] * 170; return [v, v, v]; });
  return { map: toTex(alb, true), normalMap: toTex(nor), roughnessMap: toTex(rou) };
}

export function glowTexture() {
  const c = canvas(128), x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(0.6, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return toTex(c, true);
}

export const GLYPHS = ['◆', '✶', '☾', '▲', '✚', '⬢', '≋', '☀'];
const glyphCache = new Map();
export function glyphTexture(ch) {
  if (glyphCache.has(ch)) return glyphCache.get(ch);
  const c = canvas(128), x = c.getContext('2d');
  x.font = '84px "Segoe UI Symbol","Segoe UI Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = '#fff'; x.shadowBlur = 10; x.fillStyle = '#fff'; x.fillText(ch, 64, 70);
  const t = toTex(c, true); glyphCache.set(ch, t); return t;
}

export function runeTexture() { // Circular inlay used in the arena centre.
  const n = 1024, c = canvas(n), x = c.getContext('2d'); x.translate(n / 2, n / 2);
  x.strokeStyle = x.fillStyle = '#fff'; x.lineCap = 'round';
  const circ = (r, w) => { x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); };
  circ(490, 5); circ(470, 2); circ(385, 4); circ(210, 5); circ(196, 2);
  for (let k = 0; k < 2; k++) { x.lineWidth = 3; x.beginPath(); for (let i = 0; i <= 3; i++) { const a = (i / 3) * 6.2832 + k * Math.PI; x[i ? 'lineTo' : 'moveTo'](Math.sin(a) * 385, Math.cos(a) * 385); } x.stroke(); }
  x.font = '46px "Segoe UI Symbol",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 24; i++) { x.save(); x.rotate((i / 24) * 6.2832); x.fillText(GLYPHS[(i * 5) % GLYPHS.length], 0, -428); x.restore(); }
  for (let i = 0; i < 48; i++) { x.save(); x.rotate((i / 48) * 6.2832); x.lineWidth = i % 4 ? 2 : 6; x.beginPath(); x.moveTo(0, -200); x.lineTo(0, i % 4 ? -188 : -172); x.stroke(); x.restore(); }
  return toTex(c, true);
}
