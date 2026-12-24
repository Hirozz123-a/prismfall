// Entry point: menus, input, and the solo / host / guest game loops.
import { WEAPONS, META, BIOMES, ROOM_TYPES, PUZZLES, ENEMIES, BOONS, RARITY, MAX_HEAT, ROOMS_PER_FLOOR, VERSION } from './content.js';
import { Sim, STEP, emptyInput } from './sim.js';
import { RNG, clamp } from './util.js';
import { Stage } from './gfx/stage.js';
import { Audio } from './audio.js';
import { Snap, RemoteView } from './netview.js';
import { Net } from './net.js';
import { P2P } from './p2p.js';
import { Hud, Screen, el, offerCards } from './ui.js';
import { Bot } from './bot.js';
import * as store from './store.js';

const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('view'), fade = document.getElementById('fade');
const db = store.load(), persist = () => store.save(db);
const stage = new Stage(canvas, Q.get('q') || db.set.q), audio = new Audio(), hud = new Hud(stage);
const applySettings = () => { audio.vol(db.set.sfx / 100, db.set.mus / 100); stage.shakeOn = db.set.shake ? 1 : 0; hud.showNums = db.set.nums; };
applySettings();

let game = null, lobby = null, paused = false, offerOpen = false, offerKey = '', offerHide = 0, menuView = null;

// ---------- input ----------
const keys = new Set(), mouse = { x: innerWidth / 2, y: innerHeight / 2, l: false }, inp = emptyInput(), look = { x: 0, y: 0, z: 0 };
const busy = () => paused || offerOpen || !game || game.over;
const DOWN = { Space: 'dashN', ShiftLeft: 'dashN', KeyE: 'useN', KeyQ: 'ulN' };
const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
addEventListener('keydown', e => {
  if (typing(e)) return;
  if (e.code === 'Escape' && game && !game.over) { e.preventDefault(); if (offerOpen) closeOffer(); else paused ? resume() : pause(); return; }
  if (!game) return;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (offerOpen) {
    const p = game.view.players.get(game.me), of = p?.offers[0]; if (!of) return;
    const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (i >= 0 && of.c[i]) choose({ a: 'pick', o: of.o, i }); else if (e.code === 'KeyR' && p.rerolls > 0) choose({ a: 'reroll', o: of.o }); else if (e.code === 'KeyF') closeOffer();
    return;
  }
  if (e.code === 'KeyF' && !busy()) { offerHide = 0; if (game.view.players.get(game.me)?.offers.length) openOffer(); return; }
  keys.add(e.code);
  if (!busy() && DOWN[e.code]) inp[DOWN[e.code]]++;
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.l = false; if (game && game.mode === 'solo' && !game.over && !offerOpen && !paused && !game.bot) pause(); });
addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('pointerdown', e => { audio.start(); if (busy()) return; if (e.button === 0) mouse.l = true; if (e.button === 2) inp.skN++; });
addEventListener('pointerup', e => { if (e.button === 0) mouse.l = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointerdown', () => audio.start(), true);

function readInput() {
  const k = c => (keys.has(c) ? 1 : 0), stop = busy();
  inp.mx = stop ? 0 : k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft');
  inp.mz = stop ? 0 : k('KeyS') + k('ArrowDown') - k('KeyW') - k('ArrowUp');
  inp.mx = clamp(inp.mx, -1, 1); inp.mz = clamp(inp.mz, -1, 1);
  inp.atk = !stop && mouse.l;
  const a = stage.players.get(game.me);
  if (a && !stop && stage.aim((mouse.x / innerWidth) * 2 - 1, 1 - (mouse.y / innerHeight) * 2, look)) { inp.a = Math.atan2(look.x - a.vx, look.z - a.vz); inp.ax = look.x; inp.az = look.z; }
}

// ---------- game sessions ----------
const profile = () => ({ name: db.name || 'นักเดินทาง', weapon: db.weapon, meta: db.meta });
function begin(mode, me, sim, view) {
  game = { mode, me, sim, view: view || sim, acc: 0, tick: 0, over: null, snap: mode === 'host' ? new Snap() : null, evs: [], pend: [], bot: Q.has('bot') ? new Bot(me, new RNG(Date.now())) : null };
  menuView = null; paused = offerOpen = false; offerKey = ''; offerHide = 0; mouse.l = false; keys.clear();
  stage.clearActors(); hud.clear(); hud.show(true); Screen.clear(); canvas.focus?.(); audio.start();
}
function startSolo(opt = {}) {
  const sim = new Sim({ seed: opt.seed ?? Math.random().toString(36).slice(2), heat: opt.daily ? 0 : db.heat, daily: !!opt.daily });
  sim.addPlayer('p0', profile()); sim.start(); begin('solo', 'p0', sim);
}
function resumeSolo() {
  try { const s = Sim.load(db.run, 'p0'); begin('solo', 'p0', s); }
  catch { db.run = null; persist(); menu('บันทึกเดิมเปิดไม่ได้ จึงเริ่มใหม่ให้แทน'); }
}
function quit() {
  lobby?.net.close(); lobby = null; game = null; paused = offerOpen = false; hud.show(false); stage.clearActors(); menu();
}

function pause() {
  paused = true; mouse.l = false; keys.clear();
  Screen.overlay(true, el('h2', {}, game.mode === 'solo' ? 'หยุดพัก' : 'เมนู'), el('div.sub', {}, game.mode === 'solo' ? 'เกมบันทึกไว้ที่จุดเริ่มห้องนี้' : 'เกมออนไลน์ยังเดินต่อระหว่างเปิดเมนู'),
    el('div.menu', { style: { width: '100%' } }, el('button.main', { on: { click: resume } }, 'เล่นต่อ'), el('button', { on: { click: () => settings(pause) } }, 'ตั้งค่า'), el('button', { on: { click: () => howto(pause) } }, 'วิธีเล่น'),
      el('button', { on: { click: quit } }, game.mode === 'solo' ? 'บันทึกแล้วกลับหน้าหลัก' : 'ออกจากห้อง')));
}
function resume() { paused = false; Screen.clear(); offerKey = ''; }

function openOffer() { offerOpen = true; mouse.l = false; keys.clear(); offerKey = ''; drawOffer(); }
function closeOffer() { offerOpen = false; offerHide = game.view.players.get(game.me)?.offers[0]?.o || 0; Screen.clear(); }
function choose(m) { if (!m) return closeOffer(); act(m); audio.play('ui'); }
function act(m) { if (game.mode === 'guest') lobby.net.send({ k: 'act', m }); else game.sim.action(game.me, m); }
function drawOffer() {
  const p = game.view.players.get(game.me), of = p?.offers[0];
  if (!of) { offerOpen = false; offerKey = ''; Screen.clear(); return; }
  const k = JSON.stringify([of, p.rerolls, p.offers.length]);
  if (k !== offerKey) { offerKey = k; Screen.show(offerCards(of, p, choose)); }
}

function handle(e) {
  const g = game, me = g.me, mine = e.p === me;
  stage.event(e, g.view, me);
  const S = { spin: 'slash', slam: 'slam', ult: 'ult', block: 'block', die: 'die', pop: 'pop', boom: 'boom', chain: 'zap', bolt: 'zap', freeze: 'ice', dash: 'dash', solved: 'solved', clear: 'clear', revive: 'heal', phoenix: 'solved', shield: 'boss', break: 'solved', blink: 'staff', charge: 'dash', hole: 'staff', react: 'boom' };
  if (S[e.t]) audio.play(S[e.t], e.p && !mine ? 0.5 : 1);
  switch (e.t) {
    case 'atk': audio.play({ blade: 'slash', bow: 'bow', staff: 'staff', hammer: 'hammer' }[e.w], mine ? 1 : 0.45); break;
    case 'hit': audio.play(e.c ? 'crit' : 'hit'); if (hud.showNums) hud.num(e.x, e.z, e.v, e.c ? 'c' : ''); break;
    case 'hurt': if (mine) audio.play('hurt'); if (e.v) hud.num(e.x, e.z, '-' + e.v, 'h'); break;
    case 'heal': audio.play('heal'); hud.num(e.x, e.z, '+' + e.v, 'g'); break;
    case 'haz': if (e.b) audio.play('boom', 0.6); break;
    case 'node': audio.play(e.r === 'bad' || e.r === 'miss' ? 'bad' : 'node'); break;
    case 'solved': hud.toast('ปริศนาคลี่คลาย', e.b ? 'เร็วมาก! ได้โบนัสทองและพลังชีวิต' : ''); break;
    case 'boss': audio.play('boss'); hud.toast(ENEMIES[e.k].name, 'ผู้พิทักษ์ประจำชั้น'); break;
    case 'shield': hud.toast('เกราะปริซึมทำงาน', 'จำลำดับแสงของรูนรอบสนาม แล้วกด E ตามลำดับ'); break;
    case 'break': hud.toast('เกราะแตก!', 'โจมตีให้เต็มที่'); break;
    case 'gain': if (mine) { audio.play('gain'); if (!db.seen.includes(e.k)) { db.seen.push(e.k); persist(); } } break;
    case 'buy': if (mine) audio.play('buy'); break;
    case 'poor': if (mine) { audio.play('bad'); hud.toast('ทองไม่พอ'); } break;
    case 'go': audio.play('ui'); break;
    case 'room': {
      const r = g.view.room; if (!r || r.uid !== e.u) break;
      fade.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => fade.classList.remove('on')));
      audio.biome = r.biome; offerHide = 0;
      if (r.type !== 'boss') hud.toast(r.idx === 0 ? BIOMES[r.biome].name : r.pz ? PUZZLES[r.pz.kind].name : ROOM_TYPES[r.type].name, r.idx === 0 ? `ชั้น ${r.floor + 1}` : '');
      if (g.mode === 'solo') { db.run = g.sim.save(); persist(); }
      break;
    }
    case 'over': finish(e.o); break;
  }
}

function finish(o) {
  if (!game || game.over) return;
  game.over = o; paused = offerOpen = false; mouse.l = false;
  const r = o.res[game.me] || { shards: 0, dealt: 0 }, wasBest = db.st.best;
  if (!game.bot) {
    db.shards += r.shards; db.st.runs++; db.st.kills += o.kills; db.st.puzzles += o.puzzles; db.st.time += o.time; db.st.best = Math.max(db.st.best, o.depth);
    if (o.win) { db.st.wins++; db.heatMax = clamp(Math.max(db.heatMax, o.heat + 1), 0, MAX_HEAT); }
    if (game.mode === 'solo' && game.sim.daily) { const k = game.sim.seed; db.daily = { [k]: Math.max(db.daily[k] || 0, o.depth) }; }
  }
  if (game.mode === 'solo') db.run = null;
  persist(); audio.play(o.win ? 'win' : 'over');
  const g = game, mm = `${Math.floor(o.time / 60)}:${String(o.time % 60).padStart(2, '0')}`, stat = (a, b) => el('div', {}, el('b', {}, String(a)), el('small', {}, b));
  setTimeout(() => {
    if (game !== g) return;
    Screen.overlay(false, el('h2', {}, o.win ? 'รุ่งอรุณกลับมาแล้ว' : 'แสงดับลง'), el('div.sub', {}, o.win ? 'คุณพิชิตปริซึมสุดท้าย ปลดล็อกระดับความมืดขั้นต่อไป' : `ไปได้ถึงชั้น ${o.floor + 1} ห้อง ${o.idx + 1}` + (o.depth > wasBest ? '  สถิติใหม่!' : '')),
      el('div.stats', {}, stat(o.depth, 'ห้องที่ผ่าน'), stat(o.kills, 'ศัตรูที่กำจัด'), stat(o.puzzles, 'ปริศนาที่แก้'), stat(o.bosses, 'บอสที่ล้ม'), stat(r.dealt.toLocaleString(), 'ความเสียหาย'), stat(mm, 'เวลา')),
      el('div', {}, 'ได้รับ ', el('span.cost', {}, `▲ ${r.shards} เศษปริซึม`), ` (มีทั้งหมด ${db.shards})`),
      el('div.foot', {}, g.mode === 'solo' ? el('button.main', { on: { click: () => startSolo() } }, 'ลองอีกครั้ง') : g.mode === 'host' ? el('button.main', { on: { click: backToLobby } }, 'กลับห้องรอ') : el('div.sub', { style: { margin: 0 } }, 'รอหัวห้องเริ่มรอบใหม่'),
        g.mode === 'solo' && el('button', { on: { click: () => { quit(); upgrades(); } } }, 'อัปเกรดถาวร'), el('button', { on: { click: quit } }, 'หน้าหลัก')));
  }, 1300);
}

// ---------- menus ----------
function backdrop() {
  if (!menuView) { const s = new Sim({ seed: 'title' }); s.floor = [0, 1, 3][new Date().getDate() % 3]; s.addPlayer('p0', profile()); s.loadRoom('rest', 'none'); const p = s.players.get('p0'); p.x = p.px = 0; p.z = p.pz = 3.6; p.a = 0.35; p.inv = 0; s.room.portals = []; s.events = []; menuView = s; }
  const p = menuView.players.get('p0'); if (p.weapon !== db.weapon) p.weapon = db.weapon;
}
function menu(msg = '') {
  audio.mood = 'menu'; backdrop();
  const today = new Date().toLocaleDateString('en-CA'), run = db.run;
  Screen.show(el('div.title', {}, el('div', {}, el('h1', {}, 'PRISMFALL'), el('p', {}, 'ฟันฝ่าวิหารที่เปลี่ยนไปทุกครั้ง ไขปริศนาแห่งแสงกลางสมรภูมิ')),
    el('div.menu', {},
      run && el('button.main', { on: { click: resumeSolo } }, 'เล่นต่อ', el('small', {}, `ชั้น ${run.floor + 1} ห้อง ${run.idx + 1}  ${WEAPONS[run.prof.weapon]?.name || ''}`)),
      el('button' + (run ? '' : '.main'), { on: { click: () => loadout('solo') } }, 'เล่นคนเดียว', run && el('small', {}, 'เริ่มรอบใหม่ จะแทนที่เกมที่ค้างไว้')),
      el('button', { on: { click: () => online() } }, 'เล่นออนไลน์', el('small', {}, 'ร่วมมือกันสูงสุด 4 คน')),
      el('button', { on: { click: () => startSolo({ seed: 'daily-' + today, daily: true }) } }, 'ความท้าทายประจำวัน', el('small', {}, db.daily['daily-' + today] ? `วันนี้ทำได้ ${db.daily['daily-' + today]} ห้อง` : 'ด่านชุดเดียวกันทั้งวัน')),
      el('div.row', {}, el('button', { on: { click: () => upgrades() } }, 'อัปเกรด', el('small', {}, `▲ ${db.shards}`)), el('button', { on: { click: () => codex() } }, 'สมุดบันทึก')),
      el('div.row', {}, el('button', { on: { click: () => howto(menu) } }, 'วิธีเล่น'), el('button', { on: { click: () => settings(menu) } }, 'ตั้งค่า'))),
    el('div.err', {}, typeof msg === 'string' ? msg : '')));
}
function weaponGrid(redraw) {
  return el('div.grid', {}, Object.entries(WEAPONS).map(([k, w]) => { const own = db.weapons.includes(k), can = db.shards >= w.cost;
    return el('button.item' + (db.weapon === k ? '.sel' : ''), { disabled: !own && !can, on: { click: () => { if (!own) { db.shards -= w.cost; db.weapons.push(k); audio.play('buy'); } db.weapon = k; persist(); audio.play('ui'); redraw(); } } }, el('b', {}, w.name), el('small', {}, w.desc), el('small', {}, w.skill), !own && el('span.cost', {}, `▲ ${w.cost} เพื่อปลดล็อก`)); }));
}
function heatRow(redraw) {
  if (!db.heatMax) return el('div.sub', { style: { margin: '16px 0 0' } }, 'ชนะหนึ่งรอบเพื่อปลดล็อกระดับความมืดที่ยากขึ้นและได้รางวัลมากขึ้น');
  return el('div.field', {}, el('label', {}, `ระดับความมืด ${db.heat}`), el('input', { type: 'range', min: 0, max: db.heatMax, value: db.heat, on: { change: e => { db.heat = +e.target.value; persist(); redraw(); } } }));
}
function loadout() {
  Screen.overlay(false, el('h2', {}, 'เลือกอาวุธ'), el('div.sub', {}, `เศษปริซึม ▲ ${db.shards}`), weaponGrid(() => loadout()), heatRow(() => loadout()),
    el('div.foot', {}, el('button.main', { on: { click: () => { db.run = null; startSolo(); } } }, 'ออกเดินทาง'), el('button', { on: { click: () => menu() } }, 'กลับ')));
}
function upgrades() {
  Screen.overlay(false, el('h2', {}, 'อัปเกรดถาวร'), el('div.sub', {}, `ใช้เศษปริซึมที่ได้จากทุกรอบ ไม่ว่าจะแพ้หรือชนะ  มีอยู่ ▲ ${db.shards}`),
    el('div.grid', {}, Object.entries(META).map(([k, m]) => { const n = db.meta[k], c = m.cost(n), full = n >= m.max;
      return el('button.item', { disabled: full || db.shards < c, on: { click: () => { db.shards -= c; db.meta[k]++; persist(); audio.play('buy'); upgrades(); } } }, el('b', {}, `${m.name}  ${n}/${m.max}`), el('small', {}, m.desc), full ? el('small', {}, 'เต็มแล้ว') : el('span.cost', {}, `▲ ${c}`)); })),
    el('div.foot', {}, el('button', { on: { click: () => menu() } }, 'กลับ')));
}
function codex() {
  const all = Object.entries(BOONS).filter(([, b]) => !b.hidden), s = db.st, stat = (a, b) => el('div', {}, el('b', {}, String(a)), el('small', {}, b));
  Screen.overlay(false, el('h2', {}, 'สมุดบันทึก'), el('div.stats', {}, stat(s.runs, 'รอบที่เล่น'), stat(s.wins, 'ชนะ'), stat(s.best, 'ไปได้ไกลสุด (ห้อง)'), stat(s.kills, 'ศัตรูที่กำจัด'), stat(s.puzzles, 'ปริศนาที่แก้')),
    el('div.sub', {}, `ค้นพบพลังแล้ว ${all.filter(([k]) => db.seen.includes(k)).length}/${all.length}`),
    el('div.grid', {}, all.sort((a, b) => a[1].r - b[1].r).map(([k, b]) => { const y = db.seen.includes(k); return el('div.item', { style: { border: '1px solid var(--line)', 'border-radius': '4px', opacity: y ? 1 : 0.45 } }, el('b', { style: { color: RARITY[b.r].color } }, y ? `${b.ic} ${b.name}` : '? ? ?'), el('small', {}, y ? b.desc : RARITY[b.r].name)); })),
    el('div.foot', {}, el('button', { on: { click: () => menu() } }, 'กลับ')));
}
function howto(back) {
  const k = (a, b) => [el('div', {}, a.split('+').map(x => [el('kbd', {}, x), ' '])), el('div', {}, b)];
  Screen.overlay(false, el('h2', {}, 'วิธีเล่น'), el('div.keys', {}, k('W+A+S+D', 'เคลื่อนที่'), k('เมาส์', 'เล็ง'), k('คลิกซ้าย', 'โจมตี (กดค้างได้)'), k('คลิกขวา', 'สกิลอาวุธ'), k('Space', 'พุ่งหลบ ไม่โดนดาเมจระหว่างพุ่ง'), k('Q', 'ท่าไม้ตาย เมื่อเกจเต็ม'), k('E', 'หมุนกระจก แตะรูน ซื้อของ เข้าประตู'), k('F', 'เปิดหน้าต่างเลือกพลัง'), k('Esc', 'เมนู')),
    el('p', {}, 'พื้นที่สีแดงคือจุดที่กำลังจะโดนโจมตี ให้ออกก่อนสีเต็ม ลำแสงปริศนาเผาศัตรูได้ จึงใช้เป็นอาวุธได้ด้วย'), el('p', {}, 'ผสมธาตุเพื่อสร้างปฏิกิริยา: ไฟกับสายฟ้าระเบิด ไฟกับน้ำแข็งเกิดไอน้ำ สายฟ้ากับน้ำแข็งทำให้ศัตรูเปราะ'), el('p', {}, 'บอสจะกางเกราะเมื่อเลือดเหลือครึ่ง ต้องแก้ลำดับรูนรอบสนามจึงจะทำลายได้'),
    el('div.foot', {}, el('button', { on: { click: () => back() } }, 'กลับ')));
}
function settings(back) {
  const s = db.set, range = k => el('input', { type: 'range', min: 0, max: 100, value: s[k], on: { input: e => { s[k] = +e.target.value; applySettings(); }, change: () => { persist(); audio.play('node'); } } }), chk = k => el('input', { type: 'checkbox', checked: s[k], on: { change: e => { s[k] = e.target.checked; applySettings(); persist(); } } }), f = (a, b) => el('div.field', {}, el('label', {}, a), b);
  const q = el('select', { on: { change: e => { s.q = e.target.value; stage.setQuality(s.q); persist(); } } }, [['high', 'สูง (การ์ดจอแยก)'], ['medium', 'กลาง'], ['low', 'ต่ำ (เครื่องเบา)']].map(([v, t]) => el('option', { value: v }, t))); q.value = s.q;
  Screen.overlay(true, el('h2', {}, 'ตั้งค่า'), f('คุณภาพกราฟิก', q), f('เสียงเอฟเฟกต์', range('sfx')), f('ดนตรี', range('mus')), f('กล้องสั่น', chk('shake')), f('ตัวเลขความเสียหาย', chk('nums')), el('div.foot', {}, el('button.main', { on: { click: () => back() } }, 'เสร็จ')));
}

// ---------- online ----------
const NETERR = { noroom: 'ไม่พบห้องนี้ เช็กรหัสอีกครั้ง', roomfull: 'ห้องเต็มแล้ว', full: 'เซิร์ฟเวอร์เต็ม', offline: 'ต่อเซิร์ฟเวอร์ไม่ได้', timeout: 'เซิร์ฟเวอร์ไม่ตอบ', nolink: 'ต่อกับหัวห้องไม่ติด ลองใหม่อีกครั้ง หรือเปลี่ยนเครือข่าย เช่น ใช้เน็ตมือถือ', ver: 'เวอร์ชันเกมไม่ตรงกับหัวห้อง ให้รีเฟรชหน้าเกม' };
function online(msg = '') {
  const name = el('input', { value: db.name, maxLength: 16, placeholder: 'ชื่อของคุณ' }), code = el('input', { maxLength: 5, placeholder: 'รหัส 5 ตัว', value: (Q.get('join') || '').slice(0, 5).toUpperCase(), on: { keydown: e => { if (e.key === 'Enter') go(false); } } }), err = el('div.err', {}, msg);
  let working = false;
  const go = async host => {
    if (working) return; if (!host && code.value.trim().length !== 5) { err.textContent = 'ใส่รหัสห้อง 5 ตัว'; return; }
    working = true; db.name = name.value.trim().slice(0, 16); persist(); err.textContent = 'กำลังเชื่อมต่อ… อาจใช้เวลาถึงครึ่งนาที';
    const L = { net: null, host, list: [], profs: new Map() }; L.net = new (document.querySelector('meta[name=relay]') ? Net : P2P)(netEvents(L));
    try { host ? await L.net.create() : await L.net.join(code.value.trim().toUpperCase()); }
    catch (e) { working = false; err.textContent = NETERR[e.message] || NETERR.offline; return; }
    lobby = L; if (host) L.profs.set('p0', profile()); else L.net.send({ k: 'hi', v: VERSION, prof: profile() });
    drawLobby();
  };
  Screen.overlay(false, el('h2', {}, 'เล่นออนไลน์'), el('div.sub', {}, 'เลือกอาวุธ แล้วสร้างห้องหรือใส่รหัสของเพื่อน'), el('div.field', {}, el('label', {}, 'ชื่อ'), name), weaponGrid(() => { db.name = name.value.trim(); online(); }), heatRow(() => online()),
    el('div.foot', {}, el('button.main', { on: { click: () => go(true) } }, 'สร้างห้อง'), el('span', {}, 'หรือ'), el('div', { style: { width: '150px' } }, code), el('button', { on: { click: () => go(false) } }, 'เข้าร่วม'), el('button', { on: { click: () => menu() } }, 'กลับ')), err);
}
function lobbyList() { return [...lobby.profs].map(([id, p]) => ({ id, name: String(p.name || 'ผู้เล่น').slice(0, 16), weapon: WEAPONS[p.weapon] ? p.weapon : 'blade' })); }
function drawLobby() {
  if (!lobby || game) return; backdrop(); audio.mood = 'menu';
  const L = lobby; if (L.host) { L.list = lobbyList(); L.net.send({ k: 'lobby', list: L.list }); }
  Screen.overlay(true, el('h2', {}, 'ห้องรอ'), el('div.code', {}, L.net.code),
    L.host && (L.net.urls.length ? el('div', {}, L.net.pub ? 'ส่งลิงก์นี้ให้เพื่อน ' : 'เพื่อนในเครือข่ายเดียวกันเปิด ', L.net.urls.map(u => el('div.url', {}, `${u}/?join=${L.net.code}`))) : el('div.sub', { style: { margin: '6px 0' } }, 'ตอนนี้เปิดให้เฉพาะเครื่องนี้ ถ้าจะให้เครื่องอื่นเข้า ให้เปิดเกมด้วยไฟล์ play-online.bat')),
    el('div.list', {}, L.list.map(p => el('div', {}, el('span', {}, p.name + (p.id === L.net.id ? ' (คุณ)' : '')), el('span', { style: { color: 'var(--dim)' } }, WEAPONS[p.weapon]?.name || '')))),
    el('div.foot', {}, L.host ? el('button.main', { on: { click: startHost } }, 'เริ่มเกม') : el('div.sub', { style: { margin: 0 } }, 'รอหัวห้องเริ่มเกม'), el('button', { on: { click: quit } }, 'ออก')));
}
function startHost() {
  const L = lobby, sim = new Sim({ seed: Math.random().toString(36).slice(2), heat: db.heat });
  for (const [id, p] of L.profs) sim.addPlayer(id, p);
  sim.start(); begin('host', 'p0', sim); const full = game.snap.full(sim);
  for (const id of L.profs.keys()) if (id !== 'p0') L.net.send({ k: 'start', s: full }, id);
}
function backToLobby() { game = null; hud.show(false); stage.clearActors(); drawLobby(); }

function netEvents(L) {
  const live = () => lobby === L;
  return {
    peer() {}, // The guest introduces itself with 'hi'.
    left(id) { if (!live()) return; const n = L.profs.get(id)?.name; L.profs.delete(id); if (game?.sim) { game.sim.removePlayer(id); if (n) hud.toast('', `${String(n).slice(0, 16)} ออกจากห้อง`); } else drawLobby(); },
    end() { if (!live()) return; quit(); menu('การเชื่อมต่อกับห้องสิ้นสุดลง'); },
    msg(d, from) {
      if (!live() || !d || typeof d !== 'object') return;
      if (L.host) {
        if (d.k === 'hi') {
          if (d.v !== VERSION) { L.net.send({ k: 'no', m: 'ver' }, from); L.net.raw({ t: 'kick', id: from }); return; }
          L.profs.set(from, d.prof && typeof d.prof === 'object' ? d.prof : {});
          if (game && game.sim && !game.over) { if (!game.sim.players.has(from)) game.sim.addPlayer(from, L.profs.get(from)); L.net.send({ k: 'start', s: game.snap.full(game.sim) }, from); } else if (!game) drawLobby();
        } else if (game?.sim) { if (d.k === 'in') game.sim.setInput(from, d.i); else if (d.k === 'act') game.sim.action(from, d.m); }
      } else if (d.k === 'lobby') { L.list = Array.isArray(d.list) ? d.list : []; if (game) { game = null; hud.show(false); stage.clearActors(); } drawLobby(); }
      else if (d.k === 'start') { const v = new RemoteView(L.net.id); v.apply(d.s); begin('guest', L.net.id, null, v); handle({ t: 'room', u: v.room.uid }); }
      else if (d.k === 's') { if (game?.mode === 'guest') { game.view.apply(d.s); } }
      else if (d.k === 'no') { quit(); online(NETERR[d.m] || ''); }
    },
  };
}

// ---------- main loop ----------
function botInput(dt) { Object.assign(inp, game.bot.think(game.view, dt, act)); look.x = inp.ax; look.z = inp.az; }
function stepSim(dt) {
  const g = game;
  g.acc = Math.min(g.acc + dt, 0.1);
  while (g.acc >= STEP) {
    g.acc -= STEP; inp.seq++; if (g.bot) botInput(STEP);
    g.sim.setInput(g.me, inp); g.sim.step(); g.tick++;
    if (g.sim.events.length) { const ev = g.sim.events; g.sim.events = []; g.evs.push(...ev); if (g.snap) g.pend.push(...ev); }
    if (g.snap && g.tick % 3 === 0) {
      if (g.sim.players.size > 1 && lobby.net.backlog < 400000) { lobby.net.send({ k: 's', s: g.snap.make(g.sim, false, g.pend) }); g.pend = []; } else if (g.sim.players.size < 2) g.pend = [];
    }
  }
  g.sim.alpha = g.acc / STEP;
}
function stepGuest(dt) {
  const g = game; g.acc = Math.min(g.acc + dt, 0.1);
  while (g.acc >= STEP) { g.acc -= STEP; inp.seq++; if (g.bot) botInput(STEP); g.view.predict(inp); if (++g.tick % 2 === 0) lobby.net.send({ k: 'in', i: inp }); }
  g.view.tick(dt);
  const p = g.view.players.get(g.me); if (p) { const a = g.acc / STEP; p.rx = p.ox === undefined ? p.x : p.ox + (p.x - p.ox) * a; p.rz = p.oz === undefined ? p.z : p.oz + (p.z - p.oz) * a; }
  g.evs.push(...g.view.events.splice(0));
}
function advance(dt) {
  if (!game.bot) readInput();
  if (game.mode === 'guest') stepGuest(dt); else if (game.mode === 'host' || !(paused || offerOpen)) stepSim(dt);
}
function flushEvents() { const g = game; while (g.evs.length && game === g) handle(g.evs.shift()); }

let last = performance.now(), errs = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0.0001, 0.1); last = now;
  try {
    if (game) {
      advance(dt); const g = game;
      const vdt = g.mode === 'solo' && (paused || offerOpen) ? 0.0001 : dt;
      stage.sync(g.view, vdt, g.me, busy() ? null : look); flushEvents();
      if (game === g) {
        hud.frame(g.view, g.me, vdt, { bot: !!g.bot });
        const p = g.view.players.get(g.me), r = g.view.room;
        if (p && !g.over && !paused && !g.bot) { if (offerOpen) drawOffer(); else if (p.offers.length && r.cleared && p.offers[0].o !== offerHide && !p.down) openOffer(); }
        audio.mood = r.cleared || r.type === 'puzzle' ? 'calm' : r.type === 'boss' ? 'boss' : 'fight';
      }
      stage.render(vdt);
    } else if (menuView) { stage.sync(menuView, dt, null, null); stage.orbitCam(dt, 0, 3.6); stage.render(dt); }
    stage.adapt(dt); errs = 0;
  } catch (e) { console.error(e); if (++errs > 30) { errs = 0; hud.show(false); game = null; menu('เกิดข้อผิดพลาด จึงพากลับหน้าหลัก เกมเดี่ยวบันทึกไว้ที่ต้นห้องล่าสุด'); } }
}
// A hidden tab gets no animation frames; a worker clock keeps online games moving.
const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' })));
clock.onmessage = () => {
  if (!document.hidden || !game || game.mode === 'solo') return;
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  // Rewards count even while the tab is hidden.
  try { mouse.l = false; keys.clear(); advance(dt); for (const e of game.evs.splice(0)) if (e.t === 'over') { finish(e.o); break; } } catch (e) { console.error(e); }
};

await Promise.race([stage.load(), new Promise(r => setTimeout(r, 30000))]);
menu();
if (Q.has('join')) online();
if (Q.has('bot')) startSolo({ seed: Q.get('seed') || 'demo' });
if (Q.has('debug')) window.PF = { stage, hud, audio, db, get game() { return game; }, get lobby() { return lobby; }, startSolo, inp, handle, RNG, ROOMS_PER_FLOOR };
requestAnimationFrame(t => { last = t; frame(t); const b = document.getElementById('boot'); b.style.opacity = 0; setTimeout(() => b.remove(), 700); });
