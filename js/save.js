// save.js — penyimpanan localStorage ber-versi, migrasi, dan farming offline.
import { ROLE_ORDER, MAX_GEN, MAX_STAGE, INVENTORY_SIZE, SLOTS, SKINS, DEFAULT_SKIN } from './items.js';

export const SAVE_KEY = 'stealapc3d_save_v2';
export const SAVE_VERSION = 2;
const OFFLINE_CAP_SECONDS = 30 * 60;
const OFFLINE_EFFICIENCY = 0.5;

export function defaultSettings() {
  return { sensitivity: 1, volume: 0.7, quality: 'fhd', muted: false };
}

function emptyRig() {
  return { ram: null, casing: null, cpu: null, gpu: null };
}

export function defaultSave() {
  const rigs = {};
  const cleared = {};
  for (let g = 1; g <= MAX_GEN; g++) {
    rigs[g] = emptyRig();
    cleared[g] = 0;
  }
  return {
    version: SAVE_VERSION,
    role: 'assassin',
    cuda: 0,
    scrap: 0,
    crystals: 0,
    activeSkin: DEFAULT_SKIN,
    unlockedSkins: [DEFAULT_SKIN],
    inventory: [],
    equipped: { weapon: null, armor: null, accessory: null, boots: null },
    consumables: { repair: 2, energy: 1 },
    components: emptyRig(),
    rigs,
    pending: [],
    genUnlocked: 1,
    activeGen: 1,
    cleared,
    stats: { kills: 0, deaths: 0, bossKills: 0, playTime: 0, runs: 0, componentsFound: 0 },
    flags: { introSeen: false, tutorialDone: false, loreSeen: {}, endingSeen: {} },
    settings: defaultSettings(),
    nextItemId: 1,
    lastSaved: Date.now()
  };
}

function clone(v) {
  return v === null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v));
}

// Isi kunci yang hilang dari default dan perbaiki tipe primitif yang salah.
function fill(obj, def) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj) !== Array.isArray(def)) return clone(def);
  if (Array.isArray(def)) return obj;
  for (const k of Object.keys(def)) {
    const dv = def[k];
    const ov = obj[k];
    if (ov === undefined) { obj[k] = clone(dv); continue; }
    if (dv === null) continue;
    if (typeof dv === 'object') {
      if (Object.keys(dv).length === 0 && !Array.isArray(dv)) {
        if (ov === null || typeof ov !== 'object' || Array.isArray(ov)) obj[k] = {};
      } else {
        obj[k] = fill(ov, dv);
      }
    } else if (typeof ov !== typeof dv || (typeof dv === 'number' && !Number.isFinite(ov))) {
      obj[k] = dv;
    }
  }
  return obj;
}

function validComponent(c, slot) {
  if (!c || typeof c !== 'object') return null;
  const gen = Math.floor(Number(c.gen));
  if (!(gen >= 1 && gen <= MAX_GEN)) return null;
  const out = { gen };
  if (slot === 'cpu') out.brand = c.brand === 'amd' ? 'amd' : 'intel';
  return out;
}

export function migrate(raw) {
  const def = defaultSave();
  const d = fill(raw, def);
  // Versi lama (v1) memakai struktur sama; cukup dinormalisasi.
  d.version = SAVE_VERSION;
  if (!ROLE_ORDER.includes(d.role)) d.role = 'assassin';
  d.cuda = Math.max(0, d.cuda);
  d.scrap = Math.max(0, Math.floor(d.scrap));
  d.crystals = Math.max(0, Math.floor(Number(d.crystals) || 0));
  if (!Array.isArray(d.unlockedSkins)) d.unlockedSkins = [DEFAULT_SKIN];
  d.unlockedSkins = Array.from(new Set([DEFAULT_SKIN, ...d.unlockedSkins.filter((id) => !!SKINS[id])]));
  if (!SKINS[d.activeSkin] || !d.unlockedSkins.includes(d.activeSkin)) d.activeSkin = DEFAULT_SKIN;
  d.genUnlocked = Math.min(MAX_GEN, Math.max(1, Math.floor(d.genUnlocked)));
  d.activeGen = Math.min(d.genUnlocked, Math.max(1, Math.floor(d.activeGen)));
  for (let g = 1; g <= MAX_GEN; g++) {
    const v = Math.floor(Number(d.cleared[g]) || 0);
    d.cleared[g] = Math.min(MAX_STAGE, Math.max(0, v));
  }
  for (const s of SLOTS) {
    d.components[s] = validComponent(d.components[s], s);
  }
  for (let g = 1; g <= MAX_GEN; g++) {
    if (!d.rigs[g] || typeof d.rigs[g] !== 'object') d.rigs[g] = emptyRig();
    for (const s of SLOTS) d.rigs[g][s] = validComponent(d.rigs[g][s], s);
  }
  // Migrasi komponen lama ke rigs[gen]
  for (const s of SLOTS) {
    const oldC = d.components[s];
    if (oldC && !d.rigs[oldC.gen][s]) d.rigs[oldC.gen][s] = oldC;
  }
  d.pending = d.pending
    .filter(p => p && SLOTS.includes(p.slot))
    .map(p => Object.assign({ slot: p.slot }, validComponent(p, p.slot)))
    .filter(p => p.gen);
  d.inventory = d.inventory.filter(it => it && typeof it === 'object').slice(0, INVENTORY_SIZE);
  d.consumables.repair = Math.max(0, Math.floor(d.consumables.repair));
  d.consumables.energy = Math.max(0, Math.floor(d.consumables.energy));
  const s = d.settings;
  s.sensitivity = Math.min(3, Math.max(0.2, s.sensitivity));
  s.volume = Math.min(1, Math.max(0, s.volume));
  if (s.quality === 'ultra4k') s.quality = 'fhd';
  if (s.quality !== 'low' && s.quality !== 'high' && s.quality !== 'fhd') s.quality = 'fhd';
  return d;
}

export const SaveSystem = {
  exists() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  },
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return migrate(parsed);
    } catch (e) {
      return null;
    }
  },
  save(data) {
    try {
      data.version = SAVE_VERSION;
      data.lastSaved = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      return false;
    }
  },
  reset() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* storage tidak tersedia */ }
  }
};

// Farming offline: maksimal 30 menit, efisiensi 50%.
export function computeOffline(data, rate) {
  const now = Date.now();
  const last = Number(data.lastSaved) || now;
  const elapsed = Math.max(0, (now - last) / 1000);
  const seconds = Math.min(elapsed, OFFLINE_CAP_SECONDS);
  const gain = rate > 0 ? Math.floor(rate * seconds * OFFLINE_EFFICIENCY) : 0;
  return { gain, seconds };
}
