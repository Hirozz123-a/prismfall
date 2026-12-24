// HUD, floating labels and overlay helpers. All text goes through textContent, never HTML.
import { BOONS, RARITY, WEAPONS, ROOM_TYPES, REWARDS, PUZZLES, BIOMES, ENEMIES, ROOMS_PER_FLOOR } from './content.js';
import { nearestUse } from './sim.js';

export function el(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const k in props) { const v = props[k]; if (k === 'on') for (const n in v) e.addEventListener(n, v[n]); else if (k === 'style') for (const s in v) e.style.setProperty(s, v[s]); else if (k in e) e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}
const $ = id => document.getElementById(id);
const set = (n, v) => { if (n.textContent !== v) n.textContent = v; };

export class Hud {
  constructor(stage) {
    this.stage = stage; this.h = $('hud'); this.lab = $('labels'); this.nums = []; this.pool = []; this.world = []; this.showNums = true; this.key = '';
    this.build();
  }
  build() {
    this.h.replaceChildren();
    const bar = cls => { const f = el('div.' + cls), t = el('span'); return { f, t, b: el('div.bar', {}, f, t) }; };
    this.lag = el('div.lag'); this.hp = bar('hp'); this.hp.b.prepend(this.lag); this.bk = el('div.bk'); this.hp.b.insertBefore(this.bk, this.hp.t);
    const sk = (ic, k, c = '') => { const cd = el('div.cd'), n = el('div.n'), i = el('span', {}, ic); return { d: el('div' + c, {}, cd, i, n, el('div.k', {}, k)), cd, n, i }; };
    this.s1 = sk('➹', 'Space'); this.s2 = sk('❖', 'คลิกขวา'); this.s3 = sk('✺', 'Q', '.ult');
    this.where = el('div.where'); this.prog = el('div'); this.gold = el('div.gold');
    this.boons = el('div.boons'); this.mates = el('div');
    this.bossN = el('div'); this.bossB = bar('hp'); this.boss = el('div.boss', { hidden: true }, this.bossN, this.bossB.b);
    this.tipA = el('div'); this.tipB = el('small'); this.tip = el('div.tip', { hidden: true }, this.tipA, this.tipB); this.toastBox = el('div.toast');
    this.h.append(el('div.tl', {}, this.where, this.prog, this.gold), el('div.tr', {}, this.boons, this.mates), el('div.bl', {}, this.hp.b, el('div.sk', {}, this.s1.d, this.s2.d, this.s3.d)), this.boss, this.tip, this.toastBox);
  }
  show(v) { this.h.hidden = !v; this.lab.hidden = !v; if (!v) this.clear(); }
  clear() { for (const n of this.nums) n.e.remove(); this.nums = []; for (const w of this.world) w.e.remove(); this.world = []; this.key = ''; this.toastBox.replaceChildren(); }
  toast(a, b = '') { this.toastBox.replaceChildren(el('div', {}, el('b', {}, a), b ? el('small', {}, b) : null)); }

  num(x, z, v, cls) {
    if (this.nums.length > 60) { const o = this.nums.shift(); o.e.remove(); this.pool.push(o.e); }
    const e = this.pool.pop() || el('div'); e.className = 'lb dm ' + cls; e.textContent = v; this.lab.append(e);
    this.nums.push({ e, x: x + (Math.random() - 0.5) * 0.9, y: 1.9, z, t: 0, vx: (Math.random() - 0.5) * 1.3 });
  }

  frame(view, me, dt, opt) {
    const p = view.players.get(me), room = view.room; if (!p || !room) return;
    const frac = Math.max(0, p.hp / p.st.maxHp), pc = v => (v * 100).toFixed(1) + '%';
    this.hp.f.style.width = this.lag.style.width = pc(frac); this.hp.f.classList.toggle('low', frac < 0.3);
    this.bk.style.width = pc(Math.min(1, p.bar / p.st.maxHp)); set(this.hp.t, `${Math.ceil(p.hp)} / ${p.st.maxHp}` + (p.bar > 0 ? ` +${Math.ceil(p.bar)}` : ''));
    const sk = (s, n, max, re, cd) => { s.d.classList.toggle('rdy', n > 0); s.cd.style.height = n >= max ? '0' : pc(Math.min(1, re / cd)); set(s.n, max > 1 ? String(n) : ''); };
    sk(this.s1, p.dashC, p.st.dashN, p.dashRe, p.st.dashCd); sk(this.s2, p.skC, p.st.skillN, p.skRe, WEAPONS[p.weapon].cd * p.st.skillCd);
    this.s3.d.classList.toggle('rdy', p.ult >= 100); this.s3.cd.style.height = pc(p.ult / 100);
    const b = BIOMES[room.biome];
    set(this.where, `${b.name}  ชั้น ${room.floor + 1}`); set(this.prog, `ห้อง ${room.idx + 1}/${ROOMS_PER_FLOOR}  ${ROOM_TYPES[room.type].name}`); set(this.gold, `◈ ทอง ${p.gold}`);
    const bk = JSON.stringify(p.boons);
    if (bk !== this.key) {
      this.key = bk;
      this.boons.replaceChildren(...Object.entries(p.boons).filter(([k]) => BOONS[k]).map(([k, n]) => el('span', { title: `${BOONS[k].name}: ${BOONS[k].desc}`, style: { '--rc': RARITY[BOONS[k].r].color } }, BOONS[k].ic, n > 1 ? el('sub', {}, String(n)) : null)));
    }
    const others = [...view.players.values()].filter(q => q.id !== me);
    while (this.mates.children.length > others.length) this.mates.lastChild.remove();
    others.forEach((q, i) => {
      let m = this.mates.children[i]; if (!m) { m = el('div.mate', {}, el('span'), el('div.bar', {}, el('div.hp'))); this.mates.append(m); }
      set(m.firstChild, (q.name || '') + (q.down ? '  ล้มอยู่ ยืนใกล้เพื่อช่วย' : '')); m.firstChild.style.color = '#' + (q.color || 0xffffff).toString(16).padStart(6, '0'); m.lastChild.firstChild.style.width = pc(Math.max(0, q.hp / q.st.maxHp));
    });
    let be = null; for (const e of view.enemies.values()) if (ENEMIES[e.k].boss) be = e;
    this.boss.hidden = !be;
    if (be) { set(this.bossN, ENEMIES[be.k].name + (be.shield ? '  เกราะปริซึม: แก้ลำดับรูนเพื่อทำลาย' : '')); this.bossB.f.style.width = pc(be.hp / be.mhp); this.boss.classList.toggle('sh', be.shield); }
    this.tips(view, p, opt); this.labels(view, p, dt);
  }

  tips(view, p, opt) {
    const room = view.room; let a = '', b = '';
    const u = p.down ? null : nearestUse(room, p);
    if (p.down) { a = 'คุณล้มลง'; b = 'รอเพื่อนมายืนใกล้ ๆ ราว 3 วินาที หรือรอเคลียร์ห้อง'; }
    else if (view.go) { a = `ออกเดินทางใน ${Math.max(1, Math.ceil(view.go.t))}`; b = ROOM_TYPES[room.portals[view.go.i]?.type]?.name || ''; }
    else if (u) {
      if (u.t === 'node') a = { mirror: 'E  หมุนกระจก', pad: 'E  สลับแผ่นแสง', stele: 'E  แตะรูน', rune: 'E  เปิดรูน' }[u.o.k];
      else if (u.t === 'portal') { a = `E  เข้าสู่${ROOM_TYPES[u.o.type].name}`; b = p.offers.length ? 'ยังมีพลังรอเลือกอยู่ กด F' : REWARDS[u.o.reward] ? 'รางวัล: ' + REWARDS[u.o.reward] : ''; }
      else { a = `E  ซื้อ ${u.o.name}`; b = `${u.o.cost} ทอง` + (p.gold < u.o.cost ? '  (ทองไม่พอ)' : ''); }
    }
    if (room.pz && !room.pz.solved && !p.down) { const q = PUZZLES[room.pz.kind]; if (!a) a = q.name; if (!b) b = q.help + (room.pz.hint ? '  (วงสีทองคือคำใบ้)' : ''); }
    else if (!a && room.cleared && room.portals.length && !p.offers.length) { a = room.type === 'shop' ? 'พ่อค้าเร่' : room.type === 'rest' ? 'พลังชีวิตฟื้นคืน' : 'ประตูเปิดแล้ว'; b = 'เดินขึ้นไปด้านบน แล้วเลือกประตูที่จะไปต่อ'; }
    if (opt.bot) b = 'โหมดสาธิต: บอตกำลังเล่น';
    this.tip.hidden = !a && !b; set(this.tipA, a); set(this.tipB, b);
  }

  labels(view, p, dt) {
    const st = this.stage, put = (e, x, y, z) => { const q = st.project(x, y, z); e.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) translate(-50%,-50%)`; e.style.visibility = q.on ? 'visible' : 'hidden'; };
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt; if (n.t > 0.8) { n.e.remove(); this.pool.push(n.e); this.nums.splice(i, 1); continue; }
      n.y += dt * 2.4 * (1 - n.t); n.x += n.vx * dt; put(n.e, n.x, n.y, n.z); n.e.style.opacity = n.t > 0.5 ? (0.8 - n.t) / 0.3 : 1;
    }
    const want = [], r = view.room;
    r.portals.forEach((q, i) => want.push({ k: `p${r.uid}.${i}`, x: q.x, y: 4.6, z: q.z, a: `${ROOM_TYPES[q.type].ic} ${ROOM_TYPES[q.type].name}`, b: REWARDS[q.reward] || (q.type === 'boss' ? 'พลังมหากาพย์' : ''), c: ROOM_TYPES[q.type].color }));
    r.shop.forEach((q, i) => { if (!q.sold[p.id]) want.push({ k: `s${r.uid}.${i}`, x: q.x, y: 3, z: q.z, a: `◈ ${q.cost}`, b: q.name, c: p.gold >= q.cost ? 0xffd27a : 0xff6076 }); });
    for (const q of view.players.values()) if (q.id !== p.id && q.name) want.push({ k: 'n' + q.id, x: q.px, y: 2.7, z: q.pz, a: q.name, b: q.down ? `${Math.round(q.rev * 100)}%` : '', c: q.color, o: q });
    const keys = new Set(want.map(w => w.k));
    this.world = this.world.filter(w => { if (keys.has(w.k)) return true; w.e.remove(); return false; });
    for (const w of want) {
      let q = this.world.find(v => v.k === w.k); if (!q) { q = { k: w.k, e: el('div.lb', {}, el('span'), el('small')) }; this.lab.append(q.e); this.world.push(q); }
      set(q.e.firstChild, w.a); set(q.e.lastChild, w.b); q.e.style.color = '#' + w.c.toString(16).padStart(6, '0');
      const a = w.o && st.players.get(w.o.id); put(q.e, a ? a.vx : w.x, w.y, a ? a.vz : w.z);
    }
  }
}

export const Screen = {
  root: () => $('screen'),
  show(...n) { $('screen').replaceChildren(...n); },
  clear() { $('screen').replaceChildren(); },
  overlay(slim, ...kids) { const o = el('div.over', {}, el('div.pane' + (slim ? '.slim' : ''), {}, ...kids)); $('screen').replaceChildren(o); return o; },
};

export function offerCards(of, p, cb) {
  return el('div.over', { id: 'offer' }, el('div', {},
    el('div.pickh', {}, el('h2', {}, 'เลือกพลังหนึ่งอย่าง'), el('div', { style: { color: 'var(--dim)' } }, p.offers.length > 1 ? `เหลืออีก ${p.offers.length} ครั้ง` : 'กด 1 2 3 หรือคลิก')),
    el('div.cards', {}, of.c.map((k, i) => { const b = BOONS[k], n = p.boons[k] || 0; return el('button.card', { style: { '--rc': RARITY[b.r].color }, on: { click: () => cb({ a: 'pick', o: of.o, i }) } }, el('em', {}, RARITY[b.r].name), el('i', {}, b.ic), el('b', {}, b.name), el('p', {}, b.desc), el('em', {}, b.hidden ? '' : n ? `มีแล้ว ${n}/${b.max}` : 'ใหม่')); })),
    el('div.foot', { style: { 'justify-content': 'center' } },
      el('button', { disabled: p.rerolls < 1, on: { click: () => cb({ a: 'reroll', o: of.o }) } }, `สุ่มใหม่ (R) เหลือ ${p.rerolls}`),
      el('button', { on: { click: () => cb({ a: 'skip', o: of.o }) } }, 'ข้ามแลกทอง'),
      el('button', { on: { click: () => cb(null) } }, 'ไว้ทีหลัง (F)'))));
}
