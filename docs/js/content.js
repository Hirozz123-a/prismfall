// All game data: weapons, boons, enemies, biomes, meta upgrades.
export const VERSION = 1;
export const ROOMS_PER_FLOOR = 7;
export const FLOORS = 4;
export const MAX_HEAT = 10;

export const COLORS = [0x4fd8ff, 0xffb84f, 0xff6fae, 0x8dff7a];

export const BIOMES = [
  { name: 'วิหารมรกตร้าง', accent: 0x2fffc8, accent2: 0x7a5cff, floor: 0x5c6f6b, rock: 0x35443f, sky: [0x04110f, 0x0c3a3a, 0x2a1a55], light: 0xfff0d6, fog: 0x0a2422 },
  { name: 'สุสานเหมันต์', accent: 0x6fc4ff, accent2: 0xd8f1ff, floor: 0x74879e, rock: 0x42546b, sky: [0x040a18, 0x123058, 0x3f6fa0], light: 0xfff2ea, fog: 0x0d1d33 },
  { name: 'เตาหลอมดารา', accent: 0xff6a22, accent2: 0xffd05a, floor: 0x5e4c48, rock: 0x3a2723, sky: [0x100403, 0x451208, 0x8a3310], light: 0xffd9b8, fog: 0x2a0d07 },
  { name: 'ห้วงปริซึม', accent: 0xc86bff, accent2: 0xff5fa8, floor: 0x564f78, rock: 0x2f2850, sky: [0x07030f, 0x2a1050, 0x6b1f6e], light: 0xffe4ee, fog: 0x190a30 },
];

export const WEAPONS = {
  blade: { name: 'ดาบแสง', desc: 'ฟันต่อเนื่อง 3 จังหวะ ระยะใกล้ คล่องตัว', skill: 'พายุหมุน: ฟันรอบตัวสองครั้ง', dmg: 14, rate: 0.32, cd: 5, cost: 0 },
  bow: { name: 'ธนูดารา', desc: 'ยิงไกล ทะลุศัตรู ต้องรักษาระยะ', skill: 'ฝนดาว: ยิงกระจาย 7 ดอก', dmg: 17, rate: 0.4, cd: 5.5, cost: 0 },
  staff: { name: 'คทาวิญญาณ', desc: 'ลูกพลังติดตามเป้า ระเบิดวงเล็ก', skill: 'หลุมดำ: ดูดศัตรูแล้วระเบิด', dmg: 13, rate: 0.38, cd: 7, cost: 60 },
  hammer: { name: 'ค้อนอุกกาบาต', desc: 'ช้าแต่หนักมาก โจมตีเป็นวงและผลักศัตรู', skill: 'แผ่นดินแยก: คลื่นกระแทกวงกว้าง', dmg: 38, rate: 0.78, cd: 6.5, cost: 100 },
};

export const RARITY = [
  { name: 'ธรรมดา', color: '#b9c7d6' },
  { name: 'หายาก', color: '#4fb4ff' },
  { name: 'มหากาพย์', color: '#c47bff' },
  { name: 'ตำนาน', color: '#ffb52e' },
];

// ap(s, n): mutate the stat block for n stacks.
export const BOONS = {
  sharp: { r: 0, max: 8, ic: '⚔', name: 'คมปริซึม', desc: 'พลังโจมตี +12%', ap: (s, n) => { s.dmg += 0.12 * n; } },
  swift: { r: 0, max: 6, ic: '≫', name: 'จังหวะไว', desc: 'ความเร็วโจมตี +10%', ap: (s, n) => { s.atkSpd += 0.1 * n; } },
  boots: { r: 0, max: 5, ic: '➶', name: 'ย่างก้าวลม', desc: 'ความเร็วเคลื่อนที่ +7%', ap: (s, n) => { s.move += 0.07 * n; } },
  vital: { r: 0, max: 8, ic: '♥', name: 'หัวใจศิลา', desc: 'พลังชีวิตสูงสุด +20 และฟื้นฟู 20', heal: 20, ap: (s, n) => { s.maxHp += 20 * n; } },
  eye: { r: 0, max: 6, ic: '◎', name: 'เนตรเหยี่ยว', desc: 'โอกาสคริติคอล +6%', ap: (s, n) => { s.crit += 0.06 * n; } },
  cruel: { r: 0, max: 5, ic: '✦', name: 'ปลิดชีพ', desc: 'ความเสียหายคริติคอล +25%', ap: (s, n) => { s.critDmg += 0.25 * n; } },
  guard: { r: 0, max: 5, ic: '⛨', name: 'ผิวผลึก', desc: 'รับความเสียหายลดลง 6%', ap: (s, n) => { s.armor += 0.06 * n; } },
  focus: { r: 0, max: 5, ic: '⟳', name: 'สมาธิ', desc: 'คูลดาวน์สกิล -10%', ap: (s, n) => { s.skillCd *= Math.pow(0.9, n); } },
  greed: { r: 0, max: 4, ic: '◈', name: 'มือทอง', desc: 'ได้ทองเพิ่ม 25%', ap: (s, n) => { s.gold += 0.25 * n; } },
  wide: { r: 0, max: 4, ic: '◌', name: 'คลื่นกว้าง', desc: 'ระยะและขนาดการโจมตี +12%', ap: (s, n) => { s.area += 0.12 * n; } },

  burn: { r: 1, max: 3, ic: '🔥', name: 'ตราเพลิง', desc: 'โจมตีติดไฟ เผาต่อเนื่อง 3 วินาที', ap: (s, n) => { s.burn += n; } },
  chill: { r: 1, max: 3, ic: '❄', name: 'ตราเหมันต์', desc: 'โจมตีสะสมความเย็น ครบแล้วศัตรูถูกแช่แข็ง', ap: (s, n) => { s.chill += n; } },
  shock: { r: 1, max: 3, ic: '⚡', name: 'ตราอัสนี', desc: 'มีโอกาส 18% ปล่อยสายฟ้าลามใส่ศัตรูใกล้เคียง', ap: (s, n) => { s.shock += n; } },
  leech: { r: 1, max: 3, ic: '❥', name: 'ดูดวิญญาณ', desc: 'ฟื้น 2 HP เมื่อสังหารศัตรู', ap: (s, n) => { s.killHeal += 2 * n; } },
  barrier: { r: 1, max: 3, ic: '⬡', name: 'เกราะแสง', desc: 'เริ่มทุกห้องพร้อมเกราะ 20 หน่วย', ap: (s, n) => { s.barrier += 20 * n; } },
  dashblade: { r: 1, max: 3, ic: '➹', name: 'พุ่งสังหาร', desc: 'การพุ่งหลบสร้างความเสียหาย 25', ap: (s, n) => { s.dashDmg += 25 * n; } },
  thorns: { r: 1, max: 2, ic: '✹', name: 'หนามสะท้อน', desc: 'เมื่อโดนโจมตี ปล่อยแรงระเบิด 40 รอบตัว', ap: (s, n) => { s.thorns += 40 * n; } },
  execute: { r: 1, max: 2, ic: '☠', name: 'เพชฌฆาต', desc: 'ศัตรูทั่วไปที่เหลือ HP ต่ำกว่า 10% ตายทันที', ap: (s, n) => { s.execute += 0.1 * n; } },
  rage: { r: 1, max: 2, ic: '♨', name: 'เลือดเดือด', desc: 'ยิ่ง HP ต่ำยิ่งแรง สูงสุด +40%', ap: (s, n) => { s.rage += 0.4 * n; } },
  opening: { r: 1, max: 2, ic: '✧', name: 'เปิดฉาก', desc: 'แรงขึ้น 40% ต่อศัตรูที่ HP เกิน 90%', ap: (s, n) => { s.opening += 0.4 * n; } },
  ultc: { r: 1, max: 3, ic: '✺', name: 'แสงเอ่อล้น', desc: 'เกจท่าไม้ตายเต็มไวขึ้น 30%', ap: (s, n) => { s.ult += 0.3 * n; } },
  mend: { r: 1, max: 3, ic: '✚', name: 'น้ำค้างแห่งรุ่งอรุณ', desc: 'ฟื้น 5% ของ HP สูงสุดเมื่อเคลียร์ห้อง', ap: (s, n) => { s.mend += 0.05 * n; } },
  gale: { r: 1, max: 3, ic: '≋', name: 'วายุ', desc: 'พุ่งหลบฟื้นไวขึ้น 18%', ap: (s, n) => { s.dashCd *= Math.pow(0.82, n); } },
  beam: { r: 1, max: 2, ic: '☀', name: 'ผู้ภักดีต่อแสง', desc: 'ลำแสงปริศนาทำร้ายศัตรูแรงขึ้น 2 เท่า และพลังโจมตี +6%', ap: (s, n) => { s.beam += n; s.dmg += 0.06 * n; } },

  multi: { r: 2, max: 2, ic: '⋔', name: 'เงาสะท้อน', desc: 'กระสุน +1 (อาวุธประชิดปล่อยคลื่นพลังเสริม)', ap: (s, n) => { s.multi += n; } },
  orbit: { r: 2, max: 3, ic: '☄', name: 'ดาวบริวาร', desc: 'ผลึกโคจรรอบตัว 1 ลูก ชนศัตรูที่เข้าใกล้', ap: (s, n) => { s.orbit += n; } },
  blast: { r: 2, max: 3, ic: '✸', name: 'ดาวระเบิด', desc: 'ศัตรูที่ตายจะระเบิดใส่พวกเดียวกัน', ap: (s, n) => { s.blast += n; } },
  dash2: { r: 2, max: 2, ic: '⇉', name: 'ก้าวคู่ขนาน', desc: 'พุ่งหลบได้เพิ่ม 1 ครั้ง', ap: (s, n) => { s.dashN += n; } },
  glass: { r: 2, max: 1, ic: '◇', name: 'แก้วเปราะ', desc: 'พลังโจมตี +45% แต่ HP สูงสุด -25%', ap: s => { s.dmg += 0.45; s.hpMul *= 0.75; } },
  react: { r: 2, max: 2, ic: '⚗', name: 'นักเล่นแร่แปรธาตุ', desc: 'ปฏิกิริยาธาตุแรงขึ้น 60% และเสริมตราเพลิงครึ่งขั้น', ap: (s, n) => { s.react += 0.6 * n; s.burn += 0.5 * n; } },
  timeslow: { r: 2, max: 1, ic: '⌛', name: 'หลบเสี้ยววินาที', desc: 'พุ่งหลบทันเวลา ทำให้ศัตรูช้าลง 1.5 วินาที', ap: s => { s.slow = 1; } },
  skill2: { r: 2, max: 1, ic: '❖', name: 'ทักษะซ้อน', desc: 'เก็บสกิลได้ 2 ครั้ง', ap: s => { s.skillN += 1; } },

  phoenix: { r: 3, max: 1, ic: '♛', name: 'ขนนกฟีนิกซ์', desc: 'ฟื้นคืนชีพ 1 ครั้งด้วย HP 60%', ap: () => {} },
  storm: { r: 3, max: 1, ic: '☈', name: 'พายุสวรรค์', desc: 'ทุก 3 วินาที สายฟ้าฟาดศัตรู 4 ตัว', ap: s => { s.storm = 1; } },
  prism: { r: 3, max: 1, ic: '▲', name: 'หัวใจปริซึม', desc: 'ได้ทุกตราธาตุ +1 และพลังโจมตี +10%', ap: s => { s.burn++; s.chill++; s.shock++; s.dmg += 0.1; } },
  vampire: { r: 3, max: 1, ic: '♆', name: 'ราชันโลหิต', desc: 'ดูดเลือด 2% ของความเสียหาย', ap: s => { s.steal += 0.02; } },

  essence: { r: 0, max: 9999, hidden: true, ic: '✶', name: 'แก่นแสง', desc: 'พลังโจมตี +5% และ HP สูงสุด +5', ap: (s, n) => { s.dmg += 0.05 * n; s.maxHp += 5 * n; } },
  vein: { r: 0, max: 9999, hidden: true, ic: '♡', name: 'สายธารชีวิต', desc: 'HP สูงสุด +15', ap: (s, n) => { s.maxHp += 15 * n; } },
};

export const META = {
  hp: { name: 'กายาแกร่ง', desc: 'HP เริ่มต้น +10', max: 6, cost: n => 15 + n * 15, ap: (s, n) => { s.maxHp += 10 * n; } },
  dmg: { name: 'ฝีมือช่ำชอง', desc: 'พลังโจมตี +4%', max: 6, cost: n => 20 + n * 18, ap: (s, n) => { s.dmg += 0.04 * n; } },
  crit: { name: 'สัญชาตญาณ', desc: 'โอกาสคริติคอล +2%', max: 5, cost: n => 18 + n * 14, ap: (s, n) => { s.crit += 0.02 * n; } },
  luck: { name: 'ดวงดาวนำทาง', desc: 'เจอพลังหายากบ่อยขึ้น', max: 5, cost: n => 25 + n * 20, ap: (s, n) => { s.luck += 0.12 * n; } },
  gold: { name: 'ถุงเดินทาง', desc: 'เริ่มพร้อมทอง 25', max: 4, cost: n => 12 + n * 12, ap: () => {} },
  reroll: { name: 'ชะตาพลิกผัน', desc: 'สุ่มพลังใหม่ได้ +1 ครั้งต่อรอบ', max: 4, cost: n => 25 + n * 25, ap: () => {} },
  ult: { name: 'แสงในกาย', desc: 'เกจท่าไม้ตายไวขึ้น 8%', max: 5, cost: n => 18 + n * 15, ap: (s, n) => { s.ult += 0.08 * n; } },
  revive: { name: 'ปฏิเสธความตาย', desc: 'ฟื้นคืนชีพ 1 ครั้งต่อรอบด้วย HP 40%', max: 1, cost: () => 150, ap: () => {} },
};

// m: knockback resistance, c: spawn cost, d: first depth it appears
export const ENEMIES = {
  grunt: { name: 'เศษเงา', hp: 42, spd: 4.3, r: 0.6, dmg: 12, m: 1, c: 1, d: 0, g: 2 },
  wisp: { name: 'ภูตไฟ', hp: 14, spd: 6, r: 0.4, dmg: 7, m: 0.6, c: 0.5, d: 1, g: 1 },
  archer: { name: 'พลธนูผลึก', hp: 32, spd: 3.6, r: 0.55, dmg: 11, m: 1, c: 1.4, d: 1, g: 3 },
  bomber: { name: 'แกนระเบิด', hp: 26, spd: 5.6, r: 0.55, dmg: 20, m: 0.8, c: 1.2, d: 3, g: 3 },
  charger: { name: 'อสูรเขาแก้ว', hp: 75, spd: 3.6, r: 0.8, dmg: 18, m: 2, c: 2.2, d: 4, g: 5 },
  mage: { name: 'นักเวทแตกสลาย', hp: 48, spd: 3, r: 0.55, dmg: 15, m: 1, c: 2.2, d: 6, g: 5 },
  knight: { name: 'อัศวินกระจก', hp: 95, spd: 3, r: 0.8, dmg: 17, m: 2.5, c: 2.8, d: 8, g: 6 },
  turret: { name: 'เนตรปริซึม', hp: 85, spd: 0, r: 0.8, dmg: 10, m: 99, c: 2.6, d: 9, g: 6 },
  summoner: { name: 'ผู้เรียกภูต', hp: 85, spd: 2.8, r: 0.65, dmg: 8, m: 1.4, c: 3.2, d: 11, g: 8 },
  boss0: { name: 'โกเลมมรกต', boss: true, hp: 950, spd: 2.6, r: 1.8, dmg: 20, m: 99, g: 40 },
  boss1: { name: 'ราชินีเหมันต์', boss: true, hp: 1050, spd: 3.4, r: 1.3, dmg: 18, m: 99, g: 50 },
  boss2: { name: 'ผู้หลอมดวงดาว', boss: true, hp: 1200, spd: 3, r: 1.7, dmg: 21, m: 99, g: 60 },
  boss3: { name: 'ปริซึมสุดท้าย', boss: true, hp: 1450, spd: 2.2, r: 1.6, dmg: 21, m: 99, g: 80 },
};

export const ROOM_TYPES = {
  combat: { name: 'สังเวียน', ic: '⚔', color: 0xff5a5a },
  puzzle: { name: 'ปริศนา', ic: '◈', color: 0x4fd8ff },
  hybrid: { name: 'ปริศนากลางศึก', ic: '✦', color: 0xffa33a },
  elite: { name: 'ตัวเป้ง', ic: '☠', color: 0xd03aff },
  shop: { name: 'พ่อค้าเร่', ic: '◎', color: 0xffd75a },
  rest: { name: 'บ่อน้ำแสง', ic: '✚', color: 0x66ff99 },
  boss: { name: 'บอส', ic: '♛', color: 0xff2a4d },
  next: { name: 'ชั้นถัดไป', ic: '⇣', color: 0xffffff },
  win: { name: 'กลับสู่รุ่งอรุณ', ic: '☀', color: 0xfff0a0 },
};
export const REWARDS = {
  boon: 'พลังใหม่', rare: 'พลังหายากขึ้นไป', gold: 'ทองก้อนโต', heal: 'ฟื้นฟู HP', hp: 'HP สูงสุด +15', shard: 'เศษปริซึม', none: '',
};
export const PUZZLES = {
  beam: { name: 'สะท้อนแสง', help: 'กด E หมุนกระจก ส่งลำแสงไปให้ถึงผลึกสีเดียวกัน' },
  seq: { name: 'ลำดับรูน', help: 'จำลำดับแสงของแท่นศิลา แล้วกด E ตามลำดับเดิม' },
  lights: { name: 'แผ่นแสง', help: 'กด E บนแผ่นหิน จะสลับแผ่นนั้นและแผ่นติดกัน ทำให้สว่างทั้งหมด' },
  pairs: { name: 'คู่วิญญาณ', help: 'กด E เปิดรูนทีละสองแท่น จับคู่ที่เหมือนกันให้ครบ' },
};
