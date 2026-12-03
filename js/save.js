// save.js — penyimpanan localStorage ber-versi, migrasi, dan farming offline.
import { ROLE_ORDER, MAX_GEN, MAX_STAGE, INVENTORY_SIZE, SLOTS, SKINS, DEFAULT_SKIN } from './items.js';

export const SAVE_KEY = 'stealapc3d_save_v2';
export const SLOTS_STORAGE_KEY = 'stealapc3d_saves_v3';
export const MAX_SAVE_SLOTS = 3;
export const SAVE_VERSION = 3;
const OFFLINE_CAP_SECONDS = 30 * 60;
const OFFLINE_EFFICIENCY = 0.5;

export function defaultSettings() {
  return { sensitivity: 1, volume: 0.7, quality: 'fhd', muted: false };
}

function emptyRig() {
  return { ram: null, casing: null, cpu: null, gpu: null };
}

export function defaultSave(saveName = 'Save 1', slotIndex = 0) {
  const rigs = {};
  const cleared = {};
  for (let g = 1; g <= MAX_GEN; g++) {
    rigs[g] = emptyRig();
    cleared[g] = 0;
  }
  return {
    version: SAVE_VERSION,
    saveName: String(saveName || 'Save 1').trim().slice(0, 24) || 'Save 1',
    slotIndex: Math.min(MAX_SAVE_SLOTS - 1, Math.max(0, Math.floor(Number(slotIndex) || 0))),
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
    f1NextPlayAt: 0,
    bossRewardAt: {},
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

export function migrate(raw, fallbackSlot = 0) {
  const def = defaultSave(`Save ${fallbackSlot + 1}`, fallbackSlot);
  const d = fill(raw, def);
  // Versi lama (v1/v2) memakai struktur sama; cukup dinormalisasi.
  d.version = SAVE_VERSION;
  d.slotIndex = Math.min(MAX_SAVE_SLOTS - 1, Math.max(0, Math.floor(Number(d.slotIndex !== undefined ? d.slotIndex : fallbackSlot) || 0)));
  const cleanedName = typeof d.saveName === 'string' ? d.saveName.trim().slice(0, 24) : '';
  d.saveName = cleanedName || `Save ${d.slotIndex + 1}`;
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
  d.f1NextPlayAt = Math.max(0, Math.floor(Number(d.f1NextPlayAt) || 0));
  const s = d.settings;
  s.sensitivity = Math.min(3, Math.max(0.2, s.sensitivity));
  s.volume = Math.min(1, Math.max(0, s.volume));
  if (s.quality === 'ultra4k') s.quality = 'fhd';
  if (s.quality !== 'low' && s.quality !== 'high' && s.quality !== 'fhd') s.quality = 'fhd';
  return d;
}

function readAllSlots() {
  const out = new Array(MAX_SAVE_SLOTS).fill(null);
  try {
    const raw = localStorage.getItem(SLOTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (let i = 0; i < MAX_SAVE_SLOTS; i++) {
          if (parsed[i] && typeof parsed[i] === 'object') {
            out[i] = migrate(parsed[i], i);
            out[i].slotIndex = i;
          }
        }
        return out;
      }
    }
    // Migrasi otomatis dari save tunggal lama (stealapc3d_save_v2) ke Slot 1!
    const legacyRaw = localStorage.getItem(SAVE_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (legacyParsed && typeof legacyParsed === 'object') {
        const m = migrate(legacyParsed, 0);
        m.slotIndex = 0;
        if (!legacyParsed.saveName) m.saveName = 'Save Utama';
        out[0] = m;
        localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(out));
      }
    }
  } catch (e) { /* storage tidak tersedia */ }
  return out;
}

function writeAllSlots(slots) {
  try {
    localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(slots));
    return true;
  } catch (e) {
    return false;
  }
}

export const SaveSystem = {
  listSlots() {
    return readAllSlots();
  },
  // Mengembalikan 3 slot diurutkan dari yang paling terakhir dimainkan (3 Load Terakhir)!
  getRecentSlots() {
    const slots = readAllSlots();
    const entries = slots.map((data, slotIndex) => ({ slotIndex, data }));
    entries.sort((a, b) => {
      if (a.data && !b.data) return -1;
      if (!a.data && b.data) return 1;
      if (!a.data && !b.data) return a.slotIndex - b.slotIndex;
      return (Number(b.data.lastSaved) || 0) - (Number(a.data.lastSaved) || 0);
    });
    return entries;
  },
  pickDefaultNewSlot() {
    const slots = readAllSlots();
    for (let i = 0; i < MAX_SAVE_SLOTS; i++) {
      if (!slots[i]) return i;
    }
    // Jika semua 3 slot penuh, sarankan slot yang paling lama tidak dimainkan
    let oldestIdx = 0;
    let oldestTime = Infinity;
    for (let i = 0; i < MAX_SAVE_SLOTS; i++) {
      const t = Number(slots[i].lastSaved) || 0;
      if (t < oldestTime) { oldestTime = t; oldestIdx = i; }
    }
    return oldestIdx;
  },
  exists() {
    return readAllSlots().some((s) => !!s);
  },
  loadSlot(slotIndex) {
    const slots = readAllSlots();
    const idx = Math.min(MAX_SAVE_SLOTS - 1, Math.max(0, Math.floor(Number(slotIndex) || 0)));
    return slots[idx] || null;
  },
  load() {
    const recent = this.getRecentSlots();
    return recent[0] && recent[0].data ? recent[0].data : null;
  },
  save(data) {
    try {
      const slots = readAllSlots();
      const idx = Math.min(MAX_SAVE_SLOTS - 1, Math.max(0, Math.floor(Number(data.slotIndex) || 0)));
      data.slotIndex = idx;
      data.version = SAVE_VERSION;
      data.lastSaved = Date.now();
      if (!data.saveName || !String(data.saveName).trim()) data.saveName = `Save ${idx + 1}`;
      slots[idx] = data;
      const ok = writeAllSlots(slots);
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return ok;
    } catch (e) {
      return false;
    }
  },
  _saveTimer: null,
  _pendingData: null,
  saveSoon(data, delayMs = 450) {
    this._pendingData = data;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      if (this._pendingData) {
        this.save(this._pendingData);
        this._pendingData = null;
      }
    }, delayMs);
  },
  deleteSlot(slotIndex) {
    const slots = readAllSlots();
    const idx = Math.min(MAX_SAVE_SLOTS - 1, Math.max(0, Math.floor(Number(slotIndex) || 0)));
    slots[idx] = null;
    writeAllSlots(slots);
    const remaining = slots.find((s) => !!s);
    try {
      if (remaining) localStorage.setItem(SAVE_KEY, JSON.stringify(remaining));
      else localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* abaikan */ }
  },
  reset() {
    try {
      localStorage.removeItem(SLOTS_STORAGE_KEY);
      localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* storage tidak tersedia */ }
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
