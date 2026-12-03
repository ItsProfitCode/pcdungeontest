// items.js — data murni game: role, generasi, stage, komponen PC, rarity, dan kalkulasi statistik.

export const ROLE_ORDER = ['assassin', 'marksman', 'guardian', 'hacker', 'sword', 'rpg', 'cyclops'];
export const FREE_AIM_ROLES = new Set(['marksman', 'hacker', 'sword', 'rpg', 'cyclops']);
export function isFreeAimRole(roleId) { return FREE_AIM_ROLES.has(roleId); }

export const ROLES = {
  assassin: {
    id: 'assassin', name: 'Assassin', color: 0xe8384f, css: '#e8384f',
    hpMul: 0.8, weapon: 'Dual Blade',
    skill: 'Shadow Dash', skillCd: 6,
    skill2: 'Phantom Kunai', skill2Cd: 8,
    desc: 'Dual blade, melee cepat. Damage tinggi, crit 25%, backstab x1.5.',
    skillDesc: 'Q: Dash 8 m kebal 0.3s | F: Lempar 5 kunai bayangan tembus.'
  },
  marksman: {
    id: 'marksman', name: 'Marksman', color: 0x2f8cff, css: '#2f8cff',
    hpMul: 0.9, weapon: 'Railgun',
    skill: 'Overcharge Shot', skillCd: 8,
    skill2: 'Micro-Missiles', skill2Cd: 10,
    desc: 'Railgun jarak jauh, magazine 8 peluru, reload 1.2 detik.',
    skillDesc: 'Q: Tembakan tembus 3x DMG | F: 4 misil pelacak meledak.'
  },
  guardian: {
    id: 'guardian', name: 'Guardian', color: 0x38c9ff, css: '#38c9ff',
    hpMul: 1.6, weapon: 'Mjolnir',
    skill: 'Thunder Surge', skillCd: 10,
    skill2: 'Bifrost Thunder', skill2Cd: 9,
    desc: 'Palu petir Mjolnir murni (tanpa perisai). Menembakkan sambaran petir langsung ke arah musuh!',
    skillDesc: 'Q: Petir berantai + Armor Petir -70% DMG (3.5s) | F: Panggil sambaran petir langit 6 m.'
  },
  hacker: {
    id: 'hacker', name: 'Hacker', color: 0x19d3a2, css: '#19d3a2',
    hpMul: 0.9, weapon: 'Tongkat Data',
    skill: 'Virus Zone', skillCd: 9,
    skill2: 'EMP Overdrive', skill2Cd: 11,
    desc: 'Tongkat data dengan proyektil energi homing.',
    skillDesc: 'Q: Area 5 m DoT & slow 40% | F: Gelombang EMP 7 m & heal 20% HP.'
  },
  sword: {
    id: 'sword', name: 'Sword', color: 0xff4518, css: '#ff4518',
    hpMul: 1.15, weapon: 'Blades of Chaos',
    skill: 'Cyclone of Chaos', skillCd: 7,
    skill2: 'Spartan Slam', skill2Cd: 10,
    desc: 'Dual Blades of Chaos: bisa Double Jump di udara, kombo 3-hit RPG impact & lempar rantai api!',
    skillDesc: 'Q: Putaran rantai api 360° | F: Hantaman magma ledakan 6.5 m.'
  },
  rpg: {
    id: 'rpg', name: 'RPG', color: 0xff9d1a, css: '#ff9d1a',
    hpMul: 1.05, weapon: 'Cyber-RPG Launcher',
    skill: 'Barrage Salvo', skillCd: 9,
    skill2: 'Tactical Nuke', skill2Cd: 14,
    desc: 'Peluncur roket jarak jauh dengan ledakan 3D dahsyat area 4.5 m.',
    skillDesc: 'Q: Tembak 3 roket beruntun | F: Hulu ledak raksasa radius 8.5 m.'
  },
  cyclops: {
    id: 'cyclops', name: 'X-Men Cyclops', color: 0xff1e2e, css: '#ff1e2e',
    hpMul: 1.0, weapon: 'Laser Glasses',
    skill: 'Optic Sweep', skillCd: 7,
    skill2: 'Mega Optic Blast', skill2Cd: 11,
    desc: 'Kacamata Ruby-Quartz Cyclops X-Men! Menembakkan sinar laser optik merah instan menembus musuh ke arah crosshair.',
    skillDesc: 'Q: Sapuan 5 sinar laser lebar 110° dorong musuh | F: Mega Optic Blast raksasa 3.8x DMG menembus semua target!'
  }
};

export const MAX_GEN = 8;
export const MAX_STAGE = 6;

export const GENS = [
  null,
  { gen: 1, tier: 'Entry', unlockCost: 0, ram: 'DDR4 8GB 2666', casing: 'Basic ATX', cpu: { intel: 'i3-10100', amd: 'Ryzen 3 3100' }, gpu: 'GTX 1650', cuda: 6, boss: 'Jensen v1.0 GTX', bossSpeed: 5.8 },
  { gen: 2, tier: 'Mid-Range', unlockCost: 1200, ram: 'DDR4 16GB 3200', casing: 'Mesh RGB', cpu: { intel: 'i5-12400F', amd: 'Ryzen 5 5600X' }, gpu: 'RTX 3070', cuda: 12, boss: 'Jensen v2.0 RTX 3090', bossSpeed: 7.0 },
  { gen: 3, tier: 'Pro Gaming', unlockCost: 3500, ram: 'DDR5 32GB 6000', casing: 'O11 Dynamic', cpu: { intel: 'i7-13700K', amd: 'Ryzen 7 7800X3D' }, gpu: 'RTX 4080', cuda: 20, boss: 'Jensen v3.0 RTX 4090 OC', bossSpeed: 8.2 },
  { gen: 4, tier: 'Flagship', unlockCost: 8500, ram: 'DDR5 64GB 6400', casing: 'Hyte Y70', cpu: { intel: 'i9-14900K', amd: 'Ryzen 9 7950X3D' }, gpu: 'RTX 4090', cuda: 32, boss: 'Jensen v4.0 H100 AI', bossSpeed: 9.4 },
  { gen: 5, tier: 'Blackwell', unlockCost: 18000, ram: 'DDR5 96GB 7200', casing: 'RTX White Edition', cpu: { intel: 'Core Ultra 9 285K', amd: 'Ryzen 9 9950X' }, gpu: 'RTX 5090', cuda: 50, boss: 'Jensen v5.0 BLACKWELL', bossSpeed: 10.6 },
  { gen: 6, tier: 'Quantum Core', unlockCost: 36000, ram: 'DDR6 128GB 9600', casing: 'Cryo Titanium X', cpu: { intel: 'Core Quantum X9', amd: 'Ryzen 11 10950X3D' }, gpu: 'RTX 6090 Ti', cuda: 80, boss: 'Jensen v6.0 QUANTUM', bossSpeed: 11.4 },
  { gen: 7, tier: 'Singularity AI', unlockCost: 70000, ram: 'HBM4 256GB ECC', casing: 'Neural Monolith', cpu: { intel: 'Xeon Singularity', amd: 'Threadripper AI-9' }, gpu: 'B300 Ultra AI', cuda: 125, boss: 'Jensen v7.0 SINGULARITY', bossSpeed: 12.2 },
  { gen: 8, tier: 'Hypernova', unlockCost: 140000, ram: 'PhotonRAM 512GB', casing: 'Aether Forge V8', cpu: { intel: 'HyperCore Omega', amd: 'Zen Omega 9999X' }, gpu: 'RTX NOVA-X 9090', cuda: 200, boss: 'Jensen v8.0 HYPERNOVA', bossSpeed: 13.0 }
];

// Skala HP & damage musuh per Generasi (Gen 1..8).
export const GEN_MULT = [0, 1.0, 1.6, 2.4, 3.4, 4.6, 6.2, 8.2, 10.8];

export const SLOTS = ['ram', 'casing', 'cpu', 'gpu'];
export const SLOT_NAMES = { ram: 'RAM', casing: 'Casing', cpu: 'Prosesor', gpu: 'GPU' };

export const EQUIP_SLOTS = ['weapon', 'armor', 'accessory', 'boots'];
export const EQUIP_NAMES = { weapon: 'Senjata', armor: 'Armor', accessory: 'Aksesori', boots: 'Boots' };

export const RARITIES = {
  common: { id: 'common', name: 'Common', css: '#cfd5d9', color: 0xcfd5d9, mul: 1.0 },
  rare: { id: 'rare', name: 'Rare', css: '#4fd11a', color: 0x4fd11a, mul: 1.35 },
  epic: { id: 'epic', name: 'Epic', css: '#a64dff', color: 0xa64dff, mul: 1.8 },
  legendary: { id: 'legendary', name: 'Legendary', css: '#ffbf1a', color: 0xffbf1a, mul: 2.4 }
};

export const STAGES = [
  null,
  {
    id: 1, name: 'Memory Lane', reward: 'ram', color: 0x7a5cff, css: '#7a5cff',
    lore: 'Memory Lane: lorong data yang tak pernah tidur. Bug Crawler menggerogoti setiap sel memori.',
    winLore: 'RAM berhasil direbut! Ingatan Silicon Realm mulai pulih.'
  },
  {
    id: 2, name: 'Chassis Foundry', reward: 'casing', color: 0xff8a1f, css: '#ff8a1f',
    lore: 'Chassis Foundry: pabrik logam tempat casing ditempa. Waspadai percikan api dan Screw Bot.',
    winLore: 'Casing jadi milikmu! Kerangka PC impian mulai berdiri.'
  },
  {
    id: 3, name: 'Cryo Cooling Vault', reward: 'bonus_cryo', color: 0x22d3ee, css: '#22d3ee',
    lore: 'Cryo Cooling Vault: ruang pendingin nitrogen cair beku tempat kristal dingin menjaga suhu overclock.',
    winLore: 'Cryo Overlord tumbang! Kamu merebut Epic Loot + Bonus CUDA & Scrap besar!'
  },
  {
    id: 4, name: 'CPU Core Fortress', reward: 'cpu', color: 0xff4a22, css: '#ff4a22',
    lore: 'CPU Core Fortress: benteng membara tempat jantung komputasi disegel.',
    winLore: 'Prosesor direbut! Inti PC-mu kini berdetak.'
  },
  {
    id: 5, name: 'Quantum Matrix', reward: 'bonus_quantum', color: 0xd946ef, css: '#d946ef',
    lore: 'Quantum Matrix: kuil sirkuit emas-ungu tempat kecerdasan kuantum menguji para Builder elit.',
    winLore: 'Quantum Architect dikalahkan! Hadiah Epic/Legendary Loot & CUDA melimpah!'
  },
  {
    id: 6, name: 'GPU Citadel', reward: 'gpu', color: 0x76b900, css: '#76b900',
    lore: 'GPU Citadel: istana neon milik Jensen Huang. Di sinilah GPU terkuat disegel.',
    winLore: 'Jensen tumbang! GPU legendaris kembali ke tangan Builder.'
  }
];

export const DUPLICATE_CUDA_PER_GEN = 500;
export const INVENTORY_SIZE = 24;

export function componentName(slot, gen, brand) {
  const g = GENS[gen];
  if (!g) return '-';
  switch (slot) {
    case 'ram': return 'RAM ' + g.ram;
    case 'casing': return 'Casing ' + g.casing;
    case 'cpu': return brand === 'amd' ? g.cpu.amd + ' (AMD)' : g.cpu.intel + ' (Intel)';
    case 'gpu': return 'GPU ' + g.gpu;
    default: return '-';
  }
}

// Tiap komponen menyumbang 25% CUDA/s Gen-nya. Farming aktif hanya jika 4 slot terisi.
export function computeCudaRate(components) {
  let potential = 0;
  let count = 0;
  for (const s of SLOTS) {
    const c = components && components[s];
    if (c && GENS[c.gen]) {
      potential += GENS[c.gen].cuda * 0.25;
      count++;
    }
  }
  potential = Math.round(potential * 100) / 100;
  const full = count === SLOTS.length;
  return { rate: full ? potential : 0, potential, full, count };
}

// Total CUDA/detik gabungan dari 5 PC Build Station (Gen 1..5).
export function computeTotalCudaRate(data) {
  let rate = 0;
  let potential = 0;
  let activeRigs = 0;
  let totalParts = 0;
  const rigs = data && data.rigs;
  if (rigs) {
    for (let g = 1; g <= MAX_GEN; g++) {
      const r = computeCudaRate(rigs[g]);
      rate += r.rate;
      potential += r.potential;
      if (r.full) activeRigs++;
      totalParts += r.count;
    }
  } else if (data && data.components) {
    const r = computeCudaRate(data.components);
    rate = r.rate;
    potential = r.potential;
    if (r.full) activeRigs = 1;
    totalParts = r.count;
  }
  return {
    rate: Math.round(rate * 100) / 100,
    potential: Math.round(potential * 100) / 100,
    activeRigs,
    totalParts,
    full: activeRigs > 0
  };
}

export function stagesCleared(data, gen) {
  const g = gen === undefined ? data.activeGen : gen;
  return (data.cleared && data.cleared[g]) || 0;
}

export function isStageUnlocked(data, stage, gen) {
  if (stage <= 1) return true;
  return stagesCleared(data, gen) >= stage - 1;
}

export function isStageCleared(data, stage, gen) {
  return stagesCleared(data, gen) >= stage;
}

// Nilai stat item setelah upgrade (+12% per level dari nilai dasar).
export function itemStat(item, key) {
  const base = (item && item.stats && item.stats[key]) || 0;
  const lvl = (item && item.level) || 0;
  return base * (1 + 0.12 * lvl);
}

export function computeStats(data) {
  const role = ROLES[data.role] || ROLES.assassin;
  let maxHp = 100 * role.hpMul;
  let dmgMul = 1;
  let atkSpeed = 1;
  let crit = role.id === 'assassin' ? 0.25 : 0.05;
  let spd = 0;
  const eq = data.equipped || {};
  for (const slot of EQUIP_SLOTS) {
    const it = eq[slot];
    if (!it || !it.stats) continue;
    for (const k of Object.keys(it.stats)) {
      const v = itemStat(it, k);
      if (k === 'dmg') dmgMul += v / 100;
      else if (k === 'hp') maxHp += v;
      else if (k === 'crit') crit += v / 100;
      else if (k === 'atkspd') atkSpeed += v / 100;
      else if (k === 'spd') spd += v / 100;
    }
  }
  let hasIntel = false;
  let hasAmd = false;
  if (data.rigs) {
    for (let g = 1; g <= MAX_GEN; g++) {
      const c = data.rigs[g] && data.rigs[g].cpu;
      if (c && c.brand === 'intel') hasIntel = true;
      if (c && c.brand === 'amd') hasAmd = true;
    }
  } else if (data.components && data.components.cpu) {
    if (data.components.cpu.brand === 'intel') hasIntel = true;
    if (data.components.cpu.brand === 'amd') hasAmd = true;
  }
  if (hasIntel) atkSpeed *= 1.1;
  if (hasAmd) maxHp *= 1.1;
  return {
    maxHp: Math.max(1, Math.round(maxHp)),
    dmgMul,
    atkSpeed,
    crit: Math.min(crit, 0.9),
    moveSpeed: 6 * (1 + spd),
    sprintSpeed: 9.5 * (1 + spd),
    spdBonus: spd
  };
}

export function formatNum(n) {
  // Formatter ribuan dot-separated cepat tanpa Intl.NumberFormat (jauh lebih ringan di loop 60 FPS)
  const v = Math.floor(n);
  if (v > -1000 && v < 1000) return String(v);
  const neg = v < 0;
  const s = String(neg ? -v : v);
  let out = '';
  const len = s.length;
  for (let i = 0; i < len; i++) {
    if (i > 0 && (len - i) % 3 === 0) out += '.';
    out += s[i];
  }
  return neg ? '-' + out : out;
}

// ===================== PERLENGKAPAN, DROP & UPGRADE =====================
export const MAX_UPGRADE = 10;

const EQUIP_PREFIX = {
  common: ['Standar', 'Klasik', 'Polos'],
  rare: ['Overclock', 'Taktis', 'Neon'],
  epic: ['Quantum', 'Cyber', 'Hyper'],
  legendary: ['Blackwell', 'Apex', 'Titan']
};

const EQUIP_BASE_NAME = {
  weapon: ['Core Modul', 'Pulse Blade', 'Volt Emitter', 'Matrix Edge'],
  armor: ['Heatsink Vest', 'Chassis Plate', 'Carbon Rig', 'Silicon Mail'],
  accessory: ['Thermal Chip', 'Clock Crystal', 'Cache Ring', 'Flux Core'],
  boots: ['Turbo Greaves', 'Stride Thruster', 'Nano Boots', 'Glide Treads']
};

export const STAT_LABELS = {
  dmg: 'Damage',
  hp: 'HP Maks',
  crit: 'Crit',
  atkspd: 'Kecepatan Serang',
  spd: 'Kecepatan Gerak'
};

export function rollRarity(minRarity = 'common') {
  if (minRarity === 'legendary') return 'legendary';
  const r = Math.random();
  if (minRarity === 'epic') return r < 0.2 ? 'legendary' : 'epic';
  if (minRarity === 'rare') {
    if (r < 0.08) return 'legendary';
    if (r < 0.34) return 'epic';
    return 'rare';
  }
  if (r < 0.03) return 'legendary';
  if (r < 0.14) return 'epic';
  if (r < 0.42) return 'rare';
  return 'common';
}

export function generateEquipment(gen, minRarity = 'common', nextId = 1, forcedSlot = null) {
  const g = Math.max(1, Math.min(MAX_GEN, gen || 1));
  const slot = forcedSlot || EQUIP_SLOTS[Math.floor(Math.random() * EQUIP_SLOTS.length)];
  const rarityId = rollRarity(minRarity);
  const rar = RARITIES[rarityId];
  const scale = rar.mul * (1 + (g - 1) * 0.45);
  const stats = {};
  if (slot === 'weapon') {
    stats.dmg = Math.round((8 + Math.random() * 5) * scale);
    if (rarityId !== 'common') stats.crit = Math.round((2 + Math.random() * 3) * rar.mul);
  } else if (slot === 'armor') {
    stats.hp = Math.round((18 + Math.random() * 10) * scale);
  } else if (slot === 'accessory') {
    stats.atkspd = Math.round((4 + Math.random() * 3) * scale);
    stats.crit = Math.round((2 + Math.random() * 2.5) * rar.mul);
  } else if (slot === 'boots') {
    stats.spd = Math.round((5 + Math.random() * 3) * (0.85 + rar.mul * 0.35 + (g - 1) * 0.15));
    stats.hp = Math.round((6 + Math.random() * 5) * scale);
  }
  const prefs = EQUIP_PREFIX[rarityId];
  const bases = EQUIP_BASE_NAME[slot];
  const name = `${prefs[Math.floor(Math.random() * prefs.length)]} ${bases[Math.floor(Math.random() * bases.length)]}`;
  return {
    id: nextId,
    slot,
    rarity: rarityId,
    gen: g,
    level: 0,
    name,
    stats
  };
}

// Biaya upgrade: base * 1.35^level (Scrap dan CUDA), maks +10.
export function upgradeCost(item) {
  const lvl = item.level || 0;
  const rarMul = (RARITIES[item.rarity] && RARITIES[item.rarity].mul) || 1;
  const genMul = 1 + ((item.gen || 1) - 1) * 0.5;
  const factor = Math.pow(1.35, lvl);
  return {
    scrap: Math.round(25 * rarMul * genMul * factor),
    cuda: Math.round(15 * rarMul * genMul * factor)
  };
}

export function sellValue(item) {
  const rarMul = (RARITIES[item.rarity] && RARITIES[item.rarity].mul) || 1;
  const genMul = 1 + ((item.gen || 1) - 1) * 0.5;
  return Math.round((15 + (item.level || 0) * 10) * rarMul * genMul);
}

export function formatStatLine(key, val) {
  const label = STAT_LABELS[key] || key;
  const v = Math.round(val * 10) / 10;
  if (key === 'hp') return `${label} +${Math.round(v)}`;
  return `${label} +${v}%`;
}

// ===================== KATALOG SKIN HIGH-POLY 3D (VIKING BASE, NARUTO, X-MEN) =====================
export const DEFAULT_SKIN = 'repo_original';

export const SKIN_CATEGORIES = [
  { id: 'all', name: 'Semua Skin' },
  { id: 'repo', name: 'Viking (Base)' },
  { id: 'naruto', name: 'Naruto' },
  { id: 'xmen', name: 'X-Men' }
];

export const SKIN_ORDER = [
  'repo_original', 'repo_gold', 'repo_shadow',
  'naruto_uzumaki', 'sasuke_uchiha', 'kakashi_hatake', 'itachi_uchiha',
  'wolverine', 'cyclops', 'magneto', 'deadpool'
];

export const SKINS = {
  repo_original: {
    id: 'repo_original',
    category: 'repo',
    tag: 'BASE HIGH-POLY',
    name: 'Viking Medieval Warrior',
    cost: 0,
    accent: '#d97706',
    swatch: ['#7c5a3c', '#94a3b8', '#d97706'],
    desc: 'Karakter dasar High-Poly 3D Ksatria Viking dengan zirah baja-kulit PBR, mantel bulu, perisai Nordik di punggung & suara perang ala God of War.'
  },
  repo_gold: {
    id: 'repo_gold',
    category: 'repo',
    tag: 'VIKING HIGH-POLY',
    name: 'Valhalla Golden Viking',
    cost: 1,
    accent: '#f5b81d',
    swatch: ['#f5b81d', '#fff3b0', '#22c55e'],
    desc: 'Ksatria Viking High-Poly berlapis emas Asgard murni, perisai emas berkilau, aura rune & cincin mahkota halo emas melayang.'
  },
  repo_shadow: {
    id: 'repo_shadow',
    category: 'repo',
    tag: 'VIKING HIGH-POLY',
    name: 'Odin Shadow Phantom',
    cost: 1,
    accent: '#00f0ff',
    swatch: ['#151a24', '#00f0ff', '#a855f7'],
    desc: 'Ksatria Viking High-Poly berbaju zirah obsidian gelap dengan visor rune cyan tajam, tanduk kembar berpendar & perisai bayangan.'
  },
  naruto_uzumaki: {
    id: 'naruto_uzumaki',
    category: 'naruto',
    tag: 'NARUTO HIGH-POLY',
    name: 'Naruto Uzumaki',
    cost: 1,
    accent: '#ff7a00',
    swatch: ['#ff7a00', '#ffd23f', '#1c1e24'],
    desc: 'Armor ksatria High-Poly oranye-hitam, rambut kuning runcing 3D, ikat kepala baja Konoha & pusaran cincin Chakra Kurama!'
  },
  sasuke_uchiha: {
    id: 'sasuke_uchiha',
    category: 'naruto',
    tag: 'NARUTO HIGH-POLY',
    name: 'Sasuke Uchiha',
    cost: 1,
    accent: '#7c3aed',
    swatch: ['#1d2238', '#f1f5f9', '#7c3aed'],
    desc: 'Zirah High-Poly putih-biru gelap, rambut tajam, mata Sharingan menyala, sabuk tali ungu Shimenawa & petir Chidori mengorbit!'
  },
  kakashi_hatake: {
    id: 'kakashi_hatake',
    category: 'naruto',
    tag: 'NARUTO HIGH-POLY',
    name: 'Kakashi Hatake',
    cost: 1,
    accent: '#2e8b57',
    swatch: ['#2e8b57', '#d8dee9', '#1e293b'],
    desc: 'Armor Jonin High-Poly hijau taktis, rambut perak menjulang, ikat kepala miring, masker ninja & mata Sharingan menyala!'
  },
  itachi_uchiha: {
    id: 'itachi_uchiha',
    category: 'naruto',
    tag: 'NARUTO HIGH-POLY',
    name: 'Itachi Uchiha (Akatsuki)',
    cost: 1,
    accent: '#dc2626',
    swatch: ['#121216', '#dc2626', '#7f1d1d'],
    desc: 'Jubah ksatria hitam Akatsuki High-Poly berawan merah 3D, ikat kepala tergores, kerah crimson & mata Mangekyo Sharingan!'
  },
  wolverine: {
    id: 'wolverine',
    category: 'xmen',
    tag: 'X-MEN HIGH-POLY',
    name: 'Wolverine (Logan)',
    cost: 1,
    accent: '#facc15',
    swatch: ['#facc15', '#1d4ed8', '#111827'],
    desc: 'Zirah kuning-biru High-Poly bergaris loreng, topeng sayap hitam & 6 Cakar Adamantium baja tajam di kedua tangan!'
  },
  cyclops: {
    id: 'cyclops',
    category: 'xmen',
    tag: 'X-MEN HIGH-POLY',
    name: 'Cyclops (Scott Summers)',
    cost: 1,
    accent: '#ef4444',
    swatch: ['#1d4ed8', '#facc15', '#ef4444'],
    desc: 'Armor biru-emas High-Poly X-Men, sabuk selempang emas berlambang X & Visor Ruby-Quartz menyala sinar optik merah!'
  },
  magneto: {
    id: 'magneto',
    category: 'xmen',
    tag: 'X-MEN HIGH-POLY',
    name: 'Magneto',
    cost: 1,
    accent: '#a855f7',
    swatch: ['#991b1b', '#7e22ce', '#cbd5e1'],
    desc: 'Armor merah-ungu High-Poly, helm bertanduk legendaris Magneto, jubah ungu berkibar & 6 serpihan logam magnetik mengorbit!'
  },
  deadpool: {
    id: 'deadpool',
    category: 'xmen',
    tag: 'X-MEN HIGH-POLY',
    name: 'Deadpool',
    cost: 1,
    accent: '#e11d48',
    swatch: ['#dc2626', '#111827', '#f8fafc'],
    desc: 'Armor taktis merah-hitam High-Poly, mata topeng putih ekspresif & sepasang Katana 3D menyilang di punggung!'
  }
};

// ===================== SPATIAL HASH GRID 2D (O(1) COLLIDER LOOKUP, ZERO-ALLOC) =====================
export class ColliderGrid {
  constructor(colliders, cellSize = 12) {
    this.cellSize = cellSize;
    this.invCell = 1 / cellSize;
    this.cells = new Map();
    this.colliders = colliders || [];
    this._stamps = new Int32Array(this.colliders.length);
    this._stamp = 0;
    this.rebuild(this.colliders);
  }

  rebuild(colliders) {
    this.colliders = colliders || [];
    this.cells.clear();
    if (this._stamps.length < this.colliders.length) {
      this._stamps = new Int32Array(this.colliders.length);
    }
    this._stamp = 0;
    const inv = this.invCell;
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      const x0 = Math.floor(b.min.x * inv);
      const x1 = Math.floor(b.max.x * inv);
      const z0 = Math.floor(b.min.z * inv);
      const z1 = Math.floor(b.max.z * inv);
      for (let cx = x0; cx <= x1; cx++) {
        const base = (cx + 16384) * 32768;
        for (let cz = z0; cz <= z1; cz++) {
          const key = base + (cz + 16384);
          let bucket = this.cells.get(key);
          if (!bucket) {
            bucket = [];
            this.cells.set(key, bucket);
          }
          bucket.push(i);
        }
      }
    }
  }

  queryAABB(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    const inv = this.invCell;
    const x0 = Math.floor(minX * inv);
    const x1 = Math.floor(maxX * inv);
    const z0 = Math.floor(minZ * inv);
    const z1 = Math.floor(maxZ * inv);
    let stamp = ++this._stamp;
    if (stamp >= 0x7ffffff0) {
      this._stamps.fill(0);
      this._stamp = 1;
      stamp = 1;
    }
    const stamps = this._stamps;
    const cols = this.colliders;
    for (let cx = x0; cx <= x1; cx++) {
      const base = (cx + 16384) * 32768;
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this.cells.get(base + (cz + 16384));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (stamps[idx] === stamp) continue;
          stamps[idx] = stamp;
          out.push(cols[idx]);
        }
      }
    }
    return out;
  }

  queryPoint(x, z, out) {
    out.length = 0;
    const cx = Math.floor(x * this.invCell);
    const cz = Math.floor(z * this.invCell);
    const bucket = this.cells.get((cx + 16384) * 32768 + (cz + 16384));
    if (!bucket) return out;
    const cols = this.colliders;
    for (let k = 0; k < bucket.length; k++) {
      out.push(cols[bucket[k]]);
    }
    return out;
  }
}

export function attachColliderGrid(colliders, cellSize = 12) {
  if (!colliders) return null;
  if (colliders._grid) colliders._grid.rebuild(colliders);
  else colliders._grid = new ColliderGrid(colliders, cellSize);
  return colliders._grid;
}

export function queryCollidersAABB(colliders, minX, minZ, maxX, maxZ, out) {
  if (colliders && colliders._grid) {
    return colliders._grid.queryAABB(minX, minZ, maxX, maxZ, out);
  }
  return colliders;
}



