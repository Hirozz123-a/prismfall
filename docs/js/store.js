// Player progress in localStorage, validated on load so a damaged save can never break the game.
import { META, WEAPONS, VERSION, MAX_HEAT } from './content.js';
import { clamp } from './util.js';
const KEY = 'prismfall';
const def = () => ({ v: VERSION, name: '', weapon: 'blade', shards: 0, meta: {}, weapons: ['blade', 'bow'], heat: 0, heatMax: 0, run: null, set: { q: 'high', sfx: 70, mus: 45, shake: true, nums: true }, st: { runs: 0, wins: 0, best: 0, kills: 0, puzzles: 0, time: 0 }, seen: [], daily: {} });
const num = (v, a, b, d) => (Number.isFinite(v) ? clamp(v, a, b) : d);

export function load() {
  const d = def();
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    d.name = String(s.name || '').slice(0, 16); d.shards = Math.floor(num(s.shards, 0, 1e9, 0));
    for (const k in META) d.meta[k] = Math.floor(num(s.meta?.[k], 0, META[k].max, 0));
    if (Array.isArray(s.weapons)) d.weapons = Object.keys(WEAPONS).filter(k => !WEAPONS[k].cost || s.weapons.includes(k));
    d.weapon = d.weapons.includes(s.weapon) ? s.weapon : 'blade';
    d.heatMax = Math.floor(num(s.heatMax, 0, MAX_HEAT, 0)); d.heat = Math.floor(num(s.heat, 0, d.heatMax, 0));
    if (s.set) { d.set.q = ['low', 'medium', 'high'].includes(s.set.q) ? s.set.q : 'high'; d.set.sfx = num(s.set.sfx, 0, 100, 70); d.set.mus = num(s.set.mus, 0, 100, 45); d.set.shake = s.set.shake !== false; d.set.nums = s.set.nums !== false; }
    for (const k in d.st) d.st[k] = Math.floor(num(s.st?.[k], 0, 1e12, 0));
    if (Array.isArray(s.seen)) d.seen = s.seen.filter(x => typeof x === 'string');
    if (s.daily && typeof s.daily === 'object') d.daily = s.daily;
    if (s.v === VERSION && s.run && s.run.prof && s.run.p && s.run.type) d.run = s.run;
  } catch { /* fresh profile */ }
  for (const k in META) d.meta[k] = d.meta[k] || 0;
  return d;
}
export function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; } }
