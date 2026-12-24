// Synthesised sound effects and a small generative soundtrack. No audio files.
export class Audio {
  constructor() { this.c = null; this.sfx = 0.7; this.mus = 0.45; this.last = {}; this.mood = 'menu'; this.biome = 0; this.step = 0; }
  start() { // Must be called from a user gesture.
    if (this.c) { if (this.c.state === 'suspended') this.c.resume().catch(() => {}); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = (this.c = new C());
    this.out = c.createDynamicsCompressor(); this.out.connect(c.destination);
    this.gs = c.createGain(); this.gm = c.createGain(); this.gs.connect(this.out); this.gm.connect(this.out);
    const len = c.sampleRate * 2.4, b = c.createBuffer(2, len, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.rev = c.createConvolver(); this.rev.buffer = b; const rg = c.createGain(); rg.gain.value = 0.32; this.rev.connect(rg); rg.connect(this.out);
    const n = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    this.vol(this.sfx, this.mus); this.next = c.currentTime + 0.1;
    this.timer = setInterval(() => this.music(), 60);
  }
  vol(s, m) { this.sfx = s; this.mus = m; if (this.c) { this.gs.gain.value = s * 0.8; this.gm.gain.value = m * 0.5; } }
  tone(f, f2, d, type = 'sine', v = 0.3, when = 0, wet = 0, dest = this.gs, a = 0.004) {
    const c = this.c, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(dest); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.rev); o.onended = () => { g.disconnect(); w.disconnect(); }; } else o.onended = () => g.disconnect();
    o.start(t); o.stop(t + d + 0.02);
  }
  hiss(f, f2, d, v = 0.3, q = 1, type = 'bandpass', when = 0, dest = this.gs) {
    const c = this.c, t = c.currentTime + when, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(b); b.connect(g); g.connect(dest); s.onended = () => g.disconnect(); s.start(t, Math.random()); s.stop(t + d + 0.02);
  }
  play(k, v = 1) {
    if (!this.c || this.c.state !== 'running' || !this.sfx) return;
    const now = this.c.currentTime, gap = { hit: 0.035, pop: 0.05, die: 0.04, haz: 0.05 }[k] ?? 0.02;
    if (now - (this.last[k] || 0) < gap) return; this.last[k] = now;
    const r = 0.94 + Math.random() * 0.12;
    switch (k) {
      case 'slash': this.hiss(1800 * r, 5200, 0.13, 0.22 * v, 1.2); this.tone(520 * r, 180, 0.09, 'triangle', 0.08 * v); break;
      case 'bow': this.tone(900 * r, 220, 0.1, 'triangle', 0.16 * v); this.hiss(3500, 1200, 0.08, 0.13 * v); break;
      case 'staff': this.tone(420 * r, 980, 0.16, 'sine', 0.16 * v, 0, 0.3); break;
      case 'hammer': this.hiss(400, 1400, 0.18, 0.14 * v); break;
      case 'slam': this.tone(130 * r, 34, 0.32, 'sine', 0.6 * v); this.hiss(900, 120, 0.24, 0.35 * v, 0.7, 'lowpass'); break;
      case 'hit': this.tone(240 * r, 90, 0.07, 'square', 0.07 * v); this.hiss(2600 * r, 700, 0.06, 0.2 * v); break;
      case 'crit': this.tone(1250 * r, 420, 0.14, 'triangle', 0.17 * v, 0, 0.2); this.hiss(4200, 900, 0.09, 0.26 * v); break;
      case 'block': this.tone(1900 * r, 1500, 0.16, 'triangle', 0.12 * v, 0, 0.3); break;
      case 'pop': this.hiss(1500, 500, 0.07, 0.07 * v); break;
      case 'die': this.tone(300 * r, 48, 0.26, 'sawtooth', 0.11 * v); this.hiss(1800, 200, 0.22, 0.2 * v, 0.8); break;
      case 'boom': this.tone(110 * r, 30, 0.42, 'sine', 0.5 * v); this.hiss(1400, 90, 0.38, 0.34 * v, 0.6, 'lowpass'); break;
      case 'zap': this.tone(1600 * r, 200, 0.13, 'sawtooth', 0.09 * v); this.hiss(5200, 2400, 0.1, 0.13 * v); break;
      case 'ice': [1800, 2400, 3100].forEach((f, i) => this.tone(f * r, f, 0.25, 'sine', 0.06 * v, i * 0.03, 0.5)); break;
      case 'hurt': this.tone(190, 60, 0.22, 'sawtooth', 0.26); this.hiss(700, 200, 0.16, 0.3, 0.7, 'lowpass'); break;
      case 'dash': this.hiss(700, 3200, 0.17, 0.2 * v, 0.9); break;
      case 'heal': [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.28, 'sine', 0.1, i * 0.06, 0.4)); break;
      case 'node': this.tone(660 * r, 880 * r, 0.16, 'triangle', 0.17, 0, 0.5); break;
      case 'bad': this.tone(220, 140, 0.3, 'square', 0.12); this.tone(233, 120, 0.3, 'square', 0.1); break;
      case 'solved': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.6, 'triangle', 0.15, i * 0.08, 0.7)); break;
      case 'clear': [392, 523, 659, 784].forEach((f, i) => this.tone(f, f, 0.55, 'triangle', 0.13, i * 0.1, 0.6)); break;
      case 'gain': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.4, 'sine', 0.12, i * 0.05, 0.6)); break;
      case 'ult': this.tone(90, 700, 0.35, 'sawtooth', 0.2, 0, 0.5); this.tone(140, 28, 0.9, 'sine', 0.6, 0.25); this.hiss(5000, 120, 0.9, 0.4, 0.5, 'lowpass', 0.25); break;
      case 'boss': [55, 58.3, 82.4].forEach(f => this.tone(f, f * 0.98, 2.2, 'sawtooth', 0.18, 0, 0.6)); this.tone(70, 30, 1.4, 'sine', 0.6); break;
      case 'over': [392, 349, 311, 233].forEach((f, i) => this.tone(f, f, 0.9, 'triangle', 0.14, i * 0.28, 0.7)); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.8, 'triangle', 0.14, i * 0.15, 0.7)); break;
      case 'ui': this.tone(740, 880, 0.06, 'sine', 0.09); break;
      case 'buy': this.tone(1200, 1200, 0.08, 'square', 0.06); this.tone(1600, 1600, 0.16, 'square', 0.06, 0.07); break;
    }
  }
  music() {
    const c = this.c; if (!c || c.state !== 'running') return;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05; // Tab was asleep.
    const bpm = { menu: 66, calm: 74, fight: 116, boss: 134 }[this.mood] || 74, st = 60 / bpm / 4;
    while (this.next < c.currentTime + 0.18) { if (this.mus) this.beat(this.step, this.next - c.currentTime, st); this.step = (this.step + 1) % 256; this.next += st; }
  }
  beat(s, w, st) {
    w = Math.max(0, w);
    const root = [45, 41, 43, 38][this.biome], sc = [[0, 2, 3, 7, 9], [0, 2, 3, 7, 10], [0, 1, 5, 7, 8], [0, 3, 6, 7, 10]][this.biome];
    const hz = n => 440 * Math.pow(2, (n - 69) / 12), bar = Math.floor(s / 16), ch = [0, 0, 5, 3][Math.floor(bar / 2) % 4], hot = this.mood === 'fight' || this.mood === 'boss';
    if (s % 32 === 0) for (const n of [0, 7, 12, 15]) this.tone(hz(root + ch + n), hz(root + ch + n), st * 34, 'sine', 0.075, w, 0.7, this.gm, st * 9);
    const rnd = Math.sin(s * 12.9898 + bar * 4.1) * 43758.5453, q = rnd - Math.floor(rnd);
    if (q < (hot ? 0.5 : 0.27)) { const n = root + 24 + ch + sc[Math.floor(q * 97) % 5] + (q > 0.15 ? 12 : 0); this.tone(hz(n), hz(n), 0.5, 'triangle', hot ? 0.06 : 0.075, w, 0.8, this.gm); }
    if (!hot) return;
    const boss = this.mood === 'boss';
    if (s % 4 === 0) this.tone(115, 38, 0.17, 'sine', 0.5, w, 0, this.gm);
    if (s % 8 === 4) this.hiss(1900, 900, 0.13, 0.2, 0.8, 'bandpass', w, this.gm);
    if (s % 2 === 1 || boss) this.hiss(8000, 7000, 0.035, 0.055, 1, 'highpass', w, this.gm);
    if ([0, 3, 6, 8, 11, 14].includes(s % 16)) { const n = root - 12 + ch + (boss && s % 16 === 14 ? 1 : 0); this.tone(hz(n), hz(n), st * 1.8, 'sawtooth', 0.12, w, 0, this.gm); }
  }
}
