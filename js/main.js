// main.js — entry point & game loop lengkap STEAL A PC 3D (Hub, Dungeon 1-4, Combat, Boss Jensen, PC Build, UI, Save, Audio).
import * as THREE from 'three';
import {
  ROLES, GENS, STAGES, SLOTS, MAX_GEN, MAX_STAGE, DUPLICATE_CUDA_PER_GEN, RARITIES,
  SKINS, DEFAULT_SKIN,
  componentName, computeCudaRate, computeTotalCudaRate, computeStats, isStageUnlocked,
  upgradeCost, sellValue, formatNum, isFreeAimRole, generateEquipment
} from './items.js';
import { SaveSystem, defaultSave, computeOffline } from './save.js';
import { AudioSys } from './audio.js';
import { UI } from './ui.js';
import { Input, Player, CameraRig } from './player.js';
import { HubWorld } from './world.js';
import { CombatSys } from './combat.js';
import { EnemyManager } from './enemies.js';
import { DungeonWorld } from './dungeon.js';
import { CyberMapWorld, SPECIAL_MAPS } from './cybermap.js';
import { F1MuseumWorld } from './f1map.js';
import { BinusMapWorld } from './binusmap.js';

const INTRO_LINES = [
  { title: true, html: 'STEAL A PC <span>3D</span>' },
  { text: 'Jensen Huang telah menyegel seluruh komponen PC impian di dalam 4 dungeon Silicon Realm.' },
  { text: 'RAM, Casing, Prosesor, dan GPU terkuat dijaga ketat oleh pasukan mesin dan boss berbahaya.' },
  { text: 'Sebagai seorang Builder di Binusian Lab, tugasmu adalah merebut kembali setiap komponen.' },
  { text: 'Pilih role-mu, masuki portal, dan rakit PC legendaris!' }
];

const NPC_TUTORIAL = [
  'Halo Builder! Selamat datang di Tsushima Silicon Realm, markas terakhir kita.',
  'Di sebelah kiri ada 7 pedestal Role: Assassin, Marksman, Guardian (Mjolnir), Hacker, Sword (Blades of Chaos), RPG, dan X-Men Cyclops (Laser Glasses)! Tiap role punya Skill Q dan Skill unik F.',
  'Di depan sana ada Terminal Generasi Komponen (Gen 1-8), 6 Goa Dungeon, Kolam Koi, 4 Special Portal (Cyberpunk, Es, Lava, Museum F1), serta Jembatan Laut ke Pulau Menara yang punya Lift ke Rooftop & Portal Gedung BINUS!',
  'Setelah dapat komponen dari boss, pasang di 8 Stasiun PC sebelah kanan agar PC menyala dan farming CUDA otomatis!',
  'Gunakan CUDA dan Scrap di Armory untuk upgrade perlengkapanmu atau buka generasi baru di Terminal Generasi Komponen!'
];

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ui = new UI();
    this.audio = new AudioSys();
    this.input = new Input(this.canvas);
    this.data = SaveSystem.load() || defaultSave();
    this.state = 'loading'; // loading | menu | intro | playing | paused | modal | cutscene
    this.mode = 'hub'; // hub | dungeon
    this.introT = 0;
    this.saveTimer = 0;
    this.dialog = { open: false, lines: [], idx: 0 };
    this.projVec = new THREE.Vector3();
    this.lastTime = 0;
    this.rafId = 0;

    this.hub = null;
    this.dungeon = null;
    this.cyberMap = null;
    this.f1Map = null;
    this.binusMap = null;
    this.player = null;
    this.camRig = null;
    this.combat = null;
    this.enemies = null;

    this.armorySelected = null;
    this.skinCategory = 'all';
    this.runSnapshot = null;
    this.cutscene = null; // { type: 'nyam' | 'defeat' | 'gpu_win', t, dur, ... }
    this.transitioning = false;
    this._suppressPauseOnUnlock = false;
    this.admin = {
      unlocked: false,
      open: false,
      fly: false,
      flySpeed: 1.8,
      god: false,
      speed: false,
      noCd: false,
      dmg10x: false
    };
    this._secretBuf = '';
    this._secretTime = 0;
    this._suppressCodeKeys = 0;
    this._adminHovered = false;
  }

  boot() {
    if (window.__WEBGL_OK__ === false) {
      this.ui.showWebGLError();
      return;
    }
    try {
      this.ui.setLoading(0.15, this.ui.randomTip());
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.canvas.style.width = '';
      this.canvas.style.height = '';
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    } catch (e) {
      this.ui.showWebGLError();
      return;
    }

    window.__STEALAPC_BOOTED__ = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 460);

    this.ui.setLoading(0.4, this.ui.randomTip());
    this.hub = new HubWorld(this);
    this.scene.add(this.hub.group);
    this.hub.applyAtmosphere(this.scene);

    this.ui.setLoading(0.65, this.ui.randomTip());
    this.player = new Player(this.scene);
    this.player.onFootstep = (s) => this.audio.footstep(s);
    this.player.onJump = () => this.audio.jump();
    this.player.onDoubleJump = () => {
      this.audio.attack('sword');
      this.audio.jump();
      this.combat.spawnShockwave(this.player.pos, 2.6, 0xff5a18, 0.28);
      this.combat.spawnBurst(this.player.pos.clone().add(new THREE.Vector3(0, 0.25, 0)), 0xff6a1a, 16, 7.5, 0.75, 5);
      this.combat.spawnBurst(this.player.pos.clone().add(new THREE.Vector3(0, 0.25, 0)), 0xffdf6b, 10, 6.0, 0.55, 4);
      this.camRig.shake(0.16);
      this.input.rumble(75, 0.35, 0.45);
    };
    this.player.onLand = () => this.audio.land();
    this.camRig = new CameraRig(this.camera);

    this.ui.setLoading(0.85, this.ui.randomTip());
    this.combat = new CombatSys(this);
    this.enemies = new EnemyManager(this);

    this._applySettings(this.data.settings);
    this._syncPlayerWithSave();
    this.hub.refresh(this.data);
    this._bindEvents();

    this.input.onGamepadChange = (connected, brand) => {
      if (connected) {
        this.ui.toast(`Controller ${brand} terhubung! Dual kontrol (Keyboard+Mouse & ${brand}) aktif.`, 3600);
      } else {
        this.ui.toast('Controller terputus. Beralih ke Keyboard & Mouse.', 2600);
      }
    };

    this.ui.setLoading(1.0, 'Binusian Lab siap!');
    setTimeout(() => {
      this.ui.hide('loading');
      this.state = 'menu';
      this.ui.showMenu(SaveSystem.exists());
    }, 350);

    this.lastTime = performance.now();
    this._loop(this.lastTime);
  }

  _syncPlayerWithSave() {
    const stats = computeStats(this.data);
    this.player.setRole(this.data.role);
    this.player.setSkin(this.data.activeSkin || DEFAULT_SKIN);
    this.combat.resetForRole(this.data.role);
    this.player.maxHp = stats.maxHp;
    this.player.hp = stats.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(this.hub.spawn, this.hub.spawnYaw);
    this.camRig.snapBehind(this.hub.spawnYaw, 0.22);
    this._updateObjective();
  }

  _applyViewportResolution(quality) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this._lastW = w;
    this._lastH = h;
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    // Batasi resolusi render internal ke Full HD (1920x1080) sambil tetap mengisi 100% layar penuh tanpa terpotong!
    const maxW = quality === 'low' ? 1280 : quality === 'high' ? 1600 : 1920;
    const maxH = quality === 'low' ? 720 : quality === 'high' ? 900 : 1080;
    const baseDpr = Math.min(window.devicePixelRatio || 1, quality === 'fhd' ? 1.25 : 1);
    const scale = Math.min(1, maxW / (w * baseDpr), maxH / (h * baseDpr));
    this.renderer.setPixelRatio(Math.max(0.65, baseDpr * scale));
    this.renderer.setSize(w, h, false);
    this.renderer.setViewport(0, 0, w, h);
  }

  toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        const el = document.documentElement;
        if (el.requestFullscreen) el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      } else {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    } catch (e) { /* abaikan jika diblokir browser */ }
  }

  _syncFullscreenButtons() {
    const label = document.fullscreenElement ? 'Keluar Layar Penuh (F11)' : 'Layar Penuh (F11)';
    if (this.ui.el['btn-fullscreen']) this.ui.el['btn-fullscreen'].textContent = label;
    if (this.ui.el['pause-fullscreen']) this.ui.el['pause-fullscreen'].textContent = label;
  }

  _applySettings(s) {
    const high = s.quality !== 'low';
    this._applyViewportResolution(s.quality);
    this.renderer.shadowMap.enabled = high;
    if (this.hub) this.hub.setQuality(s.quality);
    this.audio.setVolume(s.volume);
    this.audio.setMuted(s.muted);
  }

  _exitPointerLock(silent = false) {
    if (document.pointerLockElement === this.canvas && document.exitPointerLock) {
      if (silent) this._suppressPauseOnUnlock = true;
      try { document.exitPointerLock(); } catch (e) { /* abaikan */ }
    }
  }

  _requestPointerLock() {
    if (this.canvas.requestPointerLock) {
      try { this.canvas.requestPointerLock(); } catch (e) { /* fallback drag */ }
    }
  }

  _bindEvents() {
    const unlockAudio = () => this.audio.init();
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    window.addEventListener('resize', () => {
      this._applyViewportResolution(this.data.settings.quality);
    });

    document.addEventListener('fullscreenchange', () => {
      this._syncFullscreenButtons();
      this._applyViewportResolution(this.data.settings.quality);
      setTimeout(() => this._applyViewportResolution(this.data.settings.quality), 120);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'F11' || (e.altKey && e.code === 'Enter')) {
        e.preventDefault();
        this.toggleFullscreen();
        return;
      }
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'F9' && this.admin.unlocked) {
        e.preventDefault();
        this.toggleAdminPanel();
        return;
      }
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && e.key && e.key.length === 1) {
        const ch = e.key.toLowerCase();
        if (ch >= 'a' && ch <= 'z') {
          const now = performance.now();
          if (now - this._secretTime > 2000) this._secretBuf = '';
          this._secretTime = now;
          this._secretBuf = (this._secretBuf + ch).slice(-10);
          if (
            this._secretBuf === 'h' ||
            this._secretBuf.endsWith('h') ||
            this._secretBuf.endsWith('hi') ||
            this._secretBuf.endsWith('him') ||
            this._secretBuf.endsWith('himt')
          ) {
            this._suppressCodeKeys = now + 1500;
          }
          if (this._secretBuf.endsWith('himti')) {
            this._secretBuf = '';
            this._suppressCodeKeys = now + 260;
            this._triggerHimtiSecret();
          }
        }
      }
    });

    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.input.locked && !isFreeAimRole(this.data.role)) {
        this._requestPointerLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      const wasLocked = this.input.locked;
      this.input.locked = locked;
      if (wasLocked && !locked && this.state === 'playing') {
        if (this._suppressPauseOnUnlock) {
          this._suppressPauseOnUnlock = false;
        } else {
          this.pauseGame();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') {
        this.pauseGame();
      }
    });

    const el = this.ui.el;
    this.selectedNewSlot = 0;

    const openNewSaveModal = () => {
      const slots = SaveSystem.listSlots();
      this.selectedNewSlot = SaveSystem.pickDefaultNewSlot();
      el['newsave-name'].value = '';
      el['newsave-err'].classList.add('hidden');
      const renderSlots = () => {
        this.ui.renderNewSaveSlots(slots, this.selectedNewSlot, (idx) => {
          this.audio.click();
          this.selectedNewSlot = idx;
          renderSlots();
        });
      };
      renderSlots();
      this.ui.hide('menu');
      this.ui.show('newsave-modal');
      setTimeout(() => el['newsave-name'].focus(), 40);
    };

    const submitNewSave = async () => {
      const rawName = (el['newsave-name'].value || '').trim().slice(0, 24);
      if (!rawName) {
        this.audio.error();
        el['newsave-err'].classList.remove('hidden');
        el['newsave-name'].focus();
        return;
      }
      el['newsave-err'].classList.add('hidden');
      const existing = SaveSystem.loadSlot(this.selectedNewSlot);
      if (existing) {
        const ok = await this.ui.confirm(
          'Timpa Slot Save?',
          `Slot ${this.selectedNewSlot + 1} ("${existing.saveName}") akan diganti dengan save baru "${rawName}". Lanjutkan?`
        );
        if (!ok) return;
      }
      this.audio.click();
      const prevSettings = this.data.settings;
      this.data = defaultSave(rawName, this.selectedNewSlot);
      this.data.settings = prevSettings;
      SaveSystem.save(this.data);
      this._syncPlayerWithSave();
      this.hub.refresh(this.data);
      this.ui.hide('newsave-modal');
      this._startIntro();
    };

    const openLoadModal = () => {
      const entries = SaveSystem.getRecentSlots();
      this.ui.renderLoadSlots(
        entries,
        (slotIdx) => {
          this.audio.click();
          const loaded = SaveSystem.loadSlot(slotIdx);
          if (!loaded) return;
          this.data = loaded;
          this._applySettings(this.data.settings);
          this._syncPlayerWithSave();
          this.hub.refresh(this.data);
          this.ui.hide('load-modal');
          this._enterPlay(true);
        },
        async (slotIdx, name) => {
          this.audio.click();
          const ok = await this.ui.confirm('Hapus Save?', `Save "${name}" di Slot ${slotIdx + 1} akan dihapus permanen.`);
          if (!ok) return;
          SaveSystem.deleteSlot(slotIdx);
          this.ui.toast(`Save "${name}" berhasil dihapus.`);
          if (!SaveSystem.exists()) {
            this.ui.hide('load-modal');
            this.ui.showMenu(false);
          } else {
            openLoadModal();
          }
        }
      );
      this.ui.hide('menu');
      this.ui.show('load-modal');
    };

    el['btn-start'].addEventListener('click', () => {
      this.audio.init();
      this.audio.click();
      openNewSaveModal();
    });

    el['btn-newsave-go'].addEventListener('click', () => submitNewSave());
    el['newsave-name'].addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitNewSave();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        el['btn-newsave-cancel'].click();
      }
    });
    el['newsave-name'].addEventListener('input', () => {
      el['newsave-err'].classList.add('hidden');
    });
    el['btn-newsave-cancel'].addEventListener('click', () => {
      this.audio.click();
      this.ui.hide('newsave-modal');
      this.ui.showMenu(SaveSystem.exists());
    });

    el['btn-continue'].addEventListener('click', () => {
      this.audio.init();
      this.audio.click();
      if (!SaveSystem.exists()) return;
      openLoadModal();
    });

    el['btn-load-close'].addEventListener('click', () => {
      this.audio.click();
      this.ui.hide('load-modal');
      this.ui.showMenu(SaveSystem.exists());
    });

    el['btn-fullscreen'].addEventListener('click', () => {
      this.audio.init();
      this.audio.click();
      this.toggleFullscreen();
    });

    el['btn-controls'].addEventListener('click', () => {
      this.audio.init();
      this.audio.click();
      this.ui.hide('menu');
      this.ui.showControls('menu');
    });

    el['btn-controls-close'].addEventListener('click', () => {
      this.audio.click();
      this.ui.hide('controls-panel');
      if (this.ui.controlsReturn === 'menu') this.ui.showMenu(SaveSystem.exists());
      else if (this.ui.controlsReturn === 'pause') this.ui.showPause(this.data.settings, `Save: ${this.data.saveName || 'Save 1'} (Slot ${(this.data.slotIndex || 0) + 1})`);
    });

    el['btn-reset'].addEventListener('click', async () => {
      this.audio.init();
      this.audio.click();
      const ok = await this.ui.confirm('Hapus Semua Save?', 'Semua 3 slot save, komponen PC, skin, dan inventori akan dihapus permanen.');
      if (!ok) return;
      SaveSystem.reset();
      this.data = defaultSave();
      this._applySettings(this.data.settings);
      this._syncPlayerWithSave();
      this.hub.refresh(this.data);
      this.ui.showMenu(false);
      this.ui.toast('Semua slot save berhasil dihapus.');
    });

    el['intro'].addEventListener('click', () => {
      if (this.state === 'intro') this._finishIntro();
    });

    el['pause-resume'].addEventListener('click', () => {
      this.audio.click();
      this.resumeGame();
    });
    el['pause-fullscreen'].addEventListener('click', () => {
      this.audio.click();
      this.toggleFullscreen();
    });
    el['pause-controls'].addEventListener('click', () => {
      this.audio.click();
      this.ui.hidePause();
      this.ui.showControls('pause');
    });
    el['pause-menu'].addEventListener('click', async () => {
      this.audio.click();
      if (this.mode === 'dungeon') {
        this._teardownDungeon();
      } else if (this.mode === 'cyber') {
        this._teardownCyberMap();
      } else if (this.mode === 'f1') {
        this._teardownF1Museum();
      } else if (this.mode === 'binus') {
        this._teardownBinusMap();
      }
      SaveSystem.save(this.data);
      this.ui.hidePause();
      this.ui.hide('hud');
      this.ui.setPrompt(null);
      this.ui.hideBubble();
      this.dialog.open = false;
      this.state = 'menu';
      this.ui.showMenu(SaveSystem.exists());
    });

    el['inv-close'].addEventListener('click', () => this.closeModals());
    el['armory-close'].addEventListener('click', () => this.closeModals());
    el['gen-close'].addEventListener('click', () => this.closeModals());
    el['skin-close'].addEventListener('click', () => this.closeModals());
    if (el['hud-crystal-box']) {
      el['hud-crystal-box'].addEventListener('mousedown', (e) => { e.stopPropagation(); this.input.mouseDown = false; });
      el['hud-crystal-box'].addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.state === 'playing' && !(this.mode === 'f1' && this.f1Map && this.f1Map.running)) {
          this.openSkinCatalog();
        }
      });
    }

    this._bindAdminEvents();

    this.ui.bindSettings((patch) => {
      Object.assign(this.data.settings, patch);
      this._applySettings(this.data.settings);
      SaveSystem.save(this.data);
    });
  }

  _startIntro() {
    this.state = 'intro';
    this.introT = 0;
    this.ui.startIntro(INTRO_LINES);
    this.audio.setMusic('hub');
  }

  _finishIntro() {
    if (this.state !== 'intro') return;
    this.data.flags.introSeen = true;
    SaveSystem.save(this.data);
    this.ui.endIntro();
    this._enterPlay(false);
  }

  _enterPlay(checkOffline) {
    this.state = 'playing';
    this.mode = 'hub';
    this.ui.show('hud');
    this.audio.setMusic('hub');
    this.hub.refresh(this.data);
    this._updateObjective();
    if (checkOffline) {
      const rate = computeTotalCudaRate(this.data).rate;
      const off = computeOffline(this.data, rate);
      if (off.gain > 0) {
        this.data.cuda += off.gain;
        SaveSystem.save(this.data);
        const mins = Math.max(1, Math.round(off.seconds / 60));
        this.ui.popup({
          kicker: 'FARMING OFFLINE',
          title: `+${formatNum(off.gain)} CUDA`,
          sub: `${mins} menit offline (efisiensi 50%)`
        });
      }
    }
    const sn = this.data.saveName || `Save ${(this.data.slotIndex || 0) + 1}`;
    this.ui.toast(`Selamat datang, ${sn}! Tekan E untuk berinteraksi.`);
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    this._exitPointerLock();
    this.ui.showPause(this.data.settings, `Save Aktif: ${this.data.saveName || 'Save 1'} (Slot ${(this.data.slotIndex || 0) + 1})`);
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.ui.hidePause();
    this.state = 'playing';
    if (!isFreeAimRole(this.data.role)) this._requestPointerLock();
  }

  // ===================== INVENTORI & ARMORY =====================
  openInventory() {
    if (this.state !== 'playing') return;
    this.state = 'modal';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    this._exitPointerLock();
    this.audio.click();
    this._refreshInventoryUI();
    this.ui.show('inv-modal');
  }

  _refreshInventoryUI() {
    this.ui.renderInventory(this.data, {
      onEquip: (idx) => {
        const item = this.data.inventory[idx];
        if (!item) return;
        const prev = this.data.equipped[item.slot];
        this.data.inventory.splice(idx, 1);
        if (prev) this.data.inventory.push(prev);
        this.data.equipped[item.slot] = item;
        this._recalcPlayerHp();
        this.audio.click();
        SaveSystem.save(this.data);
        this._refreshInventoryUI();
      },
      onUnequip: (slot) => {
        const prev = this.data.equipped[slot];
        if (!prev) return;
        if (this.data.inventory.length >= 24) {
          this.audio.error();
          this.ui.toast('Tas penuh (24/24)! Jual item dulu.');
          return;
        }
        this.data.equipped[slot] = null;
        this.data.inventory.push(prev);
        this._recalcPlayerHp();
        this.audio.click();
        SaveSystem.save(this.data);
        this._refreshInventoryUI();
      },
      onSell: (idx) => {
        const item = this.data.inventory[idx];
        if (!item) return;
        const val = sellValue(item);
        this.data.inventory.splice(idx, 1);
        this.data.scrap += val;
        this.audio.coin();
        SaveSystem.save(this.data);
        this.ui.toast(`Terjual: +${val} Scrap`);
        this._refreshInventoryUI();
      }
    });
  }

  openArmory() {
    if (this.state !== 'playing') return;
    this.state = 'modal';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    this._exitPointerLock();
    this.audio.click();
    this._refreshArmoryUI();
    this.ui.show('armory-modal');
  }

  _refreshArmoryUI() {
    this.ui.renderArmory(
      this.data,
      this.armorySelected,
      (ref) => {
        this.armorySelected = ref;
        this.audio.click();
        this._refreshArmoryUI();
      },
      (entry) => {
        const it = entry.item;
        const cost = upgradeCost(it);
        if (this.data.scrap < cost.scrap || this.data.cuda < cost.cuda) {
          this.audio.error();
          return;
        }
        this.data.scrap -= cost.scrap;
        this.data.cuda -= cost.cuda;
        it.level = (it.level || 0) + 1;
        this._recalcPlayerHp();
        this.audio.upgrade();
        SaveSystem.save(this.data);
        this.ui.toast(`Upgrade berhasil! ${it.name} +${it.level}`);
        this._refreshArmoryUI();
      }
    );
  }

  closeModals() {
    this.audio.click();
    this.ui.hide('inv-modal');
    this.ui.hide('armory-modal');
    this.ui.hide('gen-modal');
    this.ui.hide('skin-modal');
    if (this.state === 'modal') {
      this.state = 'playing';
    }
  }

  awardSkinCrystal(amount = 1) {
    this.data.crystals = (this.data.crystals || 0) + amount;
    SaveSystem.save(this.data);
  }

  openSkinCatalog() {
    if (this.state !== 'playing') return;
    this.state = 'modal';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    this._exitPointerLock();
    this.audio.click();
    this._refreshSkinCatalogUI();
    this.ui.show('skin-modal');
  }

  _refreshSkinCatalogUI() {
    this.ui.renderSkinCatalog(
      this.data,
      this.skinCategory,
      (cat) => {
        this.skinCategory = cat;
        this.audio.click();
        this._refreshSkinCatalogUI();
      },
      (skinId) => {
        const sk = SKINS[skinId];
        if (!sk) return;
        this.data.activeSkin = skinId;
        this.player.setSkin(skinId);
        this.audio.roleSelect();
        SaveSystem.save(this.data);
        this.combat.spawnBurst(this.player.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), parseInt(sk.accent.slice(1), 16), 16, 6.5, 0.7);
        this.ui.toast(`Skin aktif: ${sk.name}!`);
        this._refreshSkinCatalogUI();
      },
      (skinId) => {
        const sk = SKINS[skinId];
        if (!sk) return;
        const cur = this.data.crystals || 0;
        if (cur < sk.cost) {
          this.audio.error();
          this.ui.toast('Kristal Skin belum cukup! Selesaikan Raid untuk mendapat +1 Kristal.');
          return;
        }
        this.data.crystals = cur - sk.cost;
        if (!Array.isArray(this.data.unlockedSkins)) this.data.unlockedSkins = [DEFAULT_SKIN];
        if (!this.data.unlockedSkins.includes(skinId)) this.data.unlockedSkins.push(skinId);
        this.data.activeSkin = skinId;
        this.player.setSkin(skinId);
        this.audio.powerOn();
        SaveSystem.save(this.data);
        this.combat.spawnBurst(this.player.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), parseInt(sk.accent.slice(1), 16), 24, 8, 0.9);
        this.ui.popup({
          kicker: 'SKIN BARU TERBUKA!',
          title: sk.name,
          sub: `${sk.tag} • Langsung terpasang pada karaktermu!`,
          color: sk.accent,
          big: true
        });
        this._refreshSkinCatalogUI();
      }
    );
  }

  openGenTerminal() {
    if (this.state !== 'playing') return;
    this.state = 'modal';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    this._exitPointerLock();
    this.audio.click();
    this._refreshGenTerminalUI();
    this.ui.show('gen-modal');
  }

  _refreshGenTerminalUI() {
    this.ui.renderGenTerminal(
      this.data,
      (gen) => {
        this.data.activeGen = gen;
        this.audio.roleSelect();
        this.hub.refresh(this.data);
        this._updateObjective();
        SaveSystem.save(this.data);
        this._refreshGenTerminalUI();
        this.ui.toast(`Generasi Komponen aktif: Gen ${gen} (${GENS[gen].tier})!`);
      },
      (gen) => {
        const cfg = GENS[gen];
        if (!cfg || this.data.cuda < cfg.unlockCost) {
          this.audio.error();
          this.ui.toast('CUDA belum cukup!');
          return;
        }
        this.data.cuda -= cfg.unlockCost;
        this.data.genUnlocked = Math.max(this.data.genUnlocked, gen);
        this.data.activeGen = gen;
        this.audio.powerOn();
        this.hub.refresh(this.data);
        this._updateObjective();
        SaveSystem.save(this.data);
        this._refreshGenTerminalUI();
        this.ui.popup({
          kicker: 'GENERASI KOMPONEN TERBUKA!',
          title: `GEN ${gen} \u2022 ${cfg.tier}`,
          sub: `RAM ${cfg.ram} \u2022 GPU ${cfg.gpu}`,
          color: '#76b900',
          big: true
        });
      }
    );
  }

  // ===================== HIDDEN HIMTI ADMIN PANEL =====================
  _bindAdminEvents() {
    const el = this.ui.el;
    const panel = el['admin-panel'];
    const pill = el['admin-pill'];
    if (!panel || !pill) return;

    const blockGameClick = (e) => {
      e.stopPropagation();
      this.input.mouseDown = false;
    };
    panel.addEventListener('mousedown', blockGameClick);
    panel.addEventListener('click', blockGameClick);
    panel.addEventListener('mouseenter', () => { this._adminHovered = true; });
    panel.addEventListener('mouseleave', () => { this._adminHovered = false; });

    pill.addEventListener('mousedown', blockGameClick);
    pill.addEventListener('mouseenter', () => { this._adminHovered = true; });
    pill.addEventListener('mouseleave', () => { this._adminHovered = false; });
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.click();
      this.setAdminPanelOpen(true);
    });

    el['admin-close'].addEventListener('click', () => {
      this.audio.click();
      this.setAdminPanelOpen(false);
    });

    const bindToggle = (id, key, onLabel, offLabel) => {
      el[id].addEventListener('click', () => {
        this.admin[key] = !this.admin[key];
        this.audio.click();
        if (key === 'fly') {
          if (this.admin.fly && this.player) {
            this.player.pos.y = Math.max(this.player.pos.y, 1.2);
            this.player.vel.y = 4.5;
            this.player.onGround = false;
          } else if (this.player) {
            this.player.flying = false;
          }
        }
        this._syncAdminUI();
        this.ui.toast(this.admin[key] ? onLabel : offLabel, 2200);
      });
    };

    bindToggle('adm-fly', 'fly', 'HIMTI Mode Terbang: ON! (Spasi: Naik, Ctrl/Z: Turun)', 'HIMTI Mode Terbang: OFF.');
    bindToggle('adm-god', 'god', 'God Mode: ON (Kebal Damage)', 'God Mode: OFF.');
    bindToggle('adm-speed', 'speed', 'Super Speed (2.2x): ON', 'Super Speed: OFF.');
    bindToggle('adm-nocd', 'noCd', 'No Cooldown Skill Q/F: ON', 'No Cooldown: OFF.');
    bindToggle('adm-dmg', 'dmg10x', 'Admin Damage 10x: ON', 'Admin Damage 10x: OFF.');

    el['adm-fly-spd'].addEventListener('input', (e) => {
      this.admin.flySpeed = parseFloat(e.target.value) || 1.8;
      el['adm-fly-spd-val'].textContent = this.admin.flySpeed.toFixed(1) + 'x';
    });

    el['adm-cuda'].addEventListener('click', () => {
      this.data.cuda += 10000;
      this.audio.coin();
      this.hub.refresh(this.data);
      SaveSystem.save(this.data);
      this.ui.toast('HIMTI Admin: +10.000 CUDA ditambahkan!');
    });
    el['adm-scrap'].addEventListener('click', () => {
      this.data.scrap += 5000;
      this.audio.coin();
      SaveSystem.save(this.data);
      this.ui.toast('HIMTI Admin: +5.000 Scrap ditambahkan!');
    });
    el['adm-heal'].addEventListener('click', () => {
      this.player.hp = this.player.maxHp;
      this.player.stamina = 100;
      this.audio.pickup();
      this.combat.spawnDamageNumber(this.player.pos, 'HP PENUH!', 'heal');
    });
    el['adm-gen'].addEventListener('click', () => {
      this.data.genUnlocked = MAX_GEN;
      this.audio.powerOn();
      this.hub.refresh(this.data);
      SaveSystem.save(this.data);
      this.ui.toast(`HIMTI Admin: Semua Generasi Komponen (Gen 1 - Gen ${MAX_GEN}) terbuka!`);
    });
    if (el['adm-crystal']) {
      el['adm-crystal'].addEventListener('click', () => {
        this.awardSkinCrystal(5);
        this.audio.powerOn();
        this.ui.toast('HIMTI Admin: +5 \uD83D\uDC8E Kristal Skin ditambahkan! Tekan [K] buka Katalog Skin.');
      });
    }
  }

  _syncAdminUI() {
    const el = this.ui.el;
    const setBtn = (id, on) => {
      if (!el[id]) return;
      el[id].textContent = on ? 'ON' : 'OFF';
      el[id].classList.toggle('on', !!on);
    };
    setBtn('adm-fly', this.admin.fly);
    setBtn('adm-god', this.admin.god);
    setBtn('adm-speed', this.admin.speed);
    setBtn('adm-nocd', this.admin.noCd);
    setBtn('adm-dmg', this.admin.dmg10x);
    if (el['adm-fly-spd']) el['adm-fly-spd'].value = String(this.admin.flySpeed);
    if (el['adm-fly-spd-val']) el['adm-fly-spd-val'].textContent = this.admin.flySpeed.toFixed(1) + 'x';
  }

  setAdminPanelOpen(open) {
    this.admin.open = !!open;
    if (!this.admin.unlocked) {
      this.ui.hide('admin-panel');
      this.ui.hide('admin-pill');
      return;
    }
    if (this.admin.open) {
      this._exitPointerLock(true);
      this._syncAdminUI();
      this.ui.show('admin-panel');
      this.ui.hide('admin-pill');
    } else {
      this._adminHovered = false;
      this.ui.hide('admin-panel');
      this.ui.show('admin-pill');
    }
  }

  toggleAdminPanel() {
    this.setAdminPanelOpen(!this.admin.open);
  }

  _triggerHimtiSecret() {
    const first = !this.admin.unlocked;
    this.admin.unlocked = true;
    this.audio.init();
    if (first) {
      this.audio.upgrade();
      this.setAdminPanelOpen(true);
      this.ui.popup({
        kicker: 'HIDDEN FEATURE TERBUKA!',
        title: 'HIMTI ADMIN PANEL',
        sub: 'Aktifkan Mode Terbang (ON / OFF) & fitur admin lainnya!',
        color: '#8fe000',
        big: true
      });
    } else {
      this.audio.click();
      this.toggleAdminPanel();
    }
  }

  _recalcPlayerHp() {
    const st = computeStats(this.data);
    const ratio = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
    this.player.maxHp = st.maxHp;
    this.player.hp = Math.min(st.maxHp, Math.max(1, Math.round(st.maxHp * ratio)));
  }

  // ===================== INTERAKSI HUB =====================
  selectRole(roleId) {
    if (!ROLES[roleId]) return;
    if (this.data.role === roleId) {
      this.ui.toast(`Role ${ROLES[roleId].name} sudah aktif.`);
      return;
    }
    this.data.role = roleId;
    this.player.setRole(roleId);
    this.combat.resetForRole(roleId);
    this.input.aimX = 0.5;
    this.input.aimY = 0.5;
    if (isFreeAimRole(roleId)) {
      this._exitPointerLock(true);
    } else {
      this.canvas.classList.remove('free-aim-cursor');
    }
    this._recalcPlayerHp();
    this.audio.roleSelect();
    this.hub.refresh(this.data);
    SaveSystem.save(this.data);
    const r = ROLES[roleId];
    this.ui.popup({
      kicker: 'ROLE DIGANTI',
      title: r.name,
      sub: `${r.weapon} \u2022 Q: ${r.skill} | F: ${r.skill2}`,
      color: r.css
    });
    if (isFreeAimRole(roleId)) {
      this.ui.toast('Mode Crosshair Bebas aktif! Gerakkan mouse untuk bidik, Klik Kanan + geser putar kamera.', 3500);
    }
  }

  talkNPC() {
    this.audio.blip();
    if (!this.dialog.open) {
      this.dialog.lines = !this.data.flags.tutorialDone ? NPC_TUTORIAL : [this._npcHint()];
      this.dialog.idx = 0;
      this.dialog.open = true;
      this.hub.npc.talking = true;
      this.ui.showBubble('Teknisi Bot', this.dialog.lines[0]);
      return;
    }
    this.dialog.idx++;
    if (this.dialog.idx >= this.dialog.lines.length) {
      this.dialog.open = false;
      this.hub.npc.talking = false;
      this.ui.hideBubble();
      if (!this.data.flags.tutorialDone) {
        this.data.flags.tutorialDone = true;
        this.hub.refresh(this.data);
        SaveSystem.save(this.data);
      }
    } else {
      this.ui.showBubble('Teknisi Bot', this.dialog.lines[this.dialog.idx]);
    }
  }

  _npcHint() {
    if (this.data.pending.length > 0) {
      const p = this.data.pending[0];
      return `Kamu membawa komponen Gen ${p.gen}! Pasang segera di Stasiun PC #${p.gen} sebelah kanan.`;
    }
    const r = computeTotalCudaRate(this.data);
    if (r.full) return `${r.activeRigs}/${MAX_GEN} Stasiun PC menyala (+${r.rate} CUDA/detik)! Buka generasi baru di Terminal Generasi Komponen atau jelajahi 3 Special Portal.`;
    return `Masuki 6 portal dungeon untuk merebut komponen PC (${r.totalParts}/${MAX_GEN * 4} bagian di ${MAX_GEN} stasiun). Cek Terminal Generasi Komponen untuk detail Gen 1-${MAX_GEN}.`;
  }

  _installComponentData(item) {
    const gen = item.gen || 1;
    const rig = this.data.rigs[gen];
    const prev = rig[item.slot];
    const wasFull = computeCudaRate(rig).full;
    let duplicated = false;
    if (prev && prev.gen >= gen && (item.slot !== 'cpu' || prev.brand === item.brand)) {
      const bonus = DUPLICATE_CUDA_PER_GEN * gen;
      this.data.cuda += bonus;
      duplicated = true;
      this.audio.coin();
      this.ui.popup({
        kicker: 'KOMPONEN DUPLIKAT',
        title: `+${formatNum(bonus)} CUDA`,
        sub: componentName(item.slot, gen, item.brand)
      });
    } else {
      const comp = item.slot === 'cpu'
        ? { gen, brand: item.brand || 'intel' }
        : { gen };
      rig[item.slot] = comp;
      this.data.components[item.slot] = comp;
      this._recalcPlayerHp();
      this.audio.install();
      this.ui.popup({
        kicker: `STASIUN PC #${gen} TERPASANG`,
        title: componentName(item.slot, gen, item.brand),
        sub: `Gen ${gen} \u2022 ${GENS[gen].tier}`
      });
    }
    const rigRate = computeCudaRate(rig);
    if (!wasFull && rigRate.full) {
      this.audio.powerOn();
      this.ui.popup({
        kicker: `STASIUN PC #${gen} MENYALA!`,
        title: 'FARMING CUDA AKTIF',
        sub: `+${rigRate.rate} CUDA/s (Total: +${computeTotalCudaRate(this.data).rate}/s)`,
        big: true
      });
    }
    return duplicated;
  }

  interactPCBuild(stationGen = 1) {
    if (this.data.pending.length > 0) {
      const idx = this.data.pending.findIndex((p) => p.gen === stationGen);
      if (idx === -1) {
        const p = this.data.pending[0];
        this.audio.error();
        this.ui.toast(`Komponen ini untuk Gen ${p.gen}! Pasang di Stasiun PC #${p.gen}.`);
        return;
      }
      const [item] = this.data.pending.splice(idx, 1);
      this.player.playInstall();
      this._installComponentData(item);
      this.player.carrying = this.data.pending.length > 0;
      this.hub.refresh(this.data);
      this._updateObjective();
      SaveSystem.save(this.data);
      this._checkGen1Ending();
      return;
    }
    const rig = this.data.rigs[stationGen];
    const r = computeCudaRate(rig);
    this.audio.click();
    if (r.full) {
      this.ui.toast(`Stasiun PC #${stationGen} menyala: +${r.rate} CUDA/s (Total semua PC: +${computeTotalCudaRate(this.data).rate}/s).`);
    } else {
      const missing = SLOTS.filter((s) => !rig[s]).map((s) => s.toUpperCase()).join(', ');
      this.ui.toast(`Stasiun PC #${stationGen}: ${r.count}/4. Slot kosong: ${missing} (Gen ${stationGen}).`);
    }
  }

  cycleGen() {
    this.openGenTerminal();
  }

  // ===================== 3 SPECIAL OPEN-WORLD MAPS FLOW (CYBER / FROST / VOLCANO) =====================
  async enterCyberMap(themeId = 'cyber') {
    if (this.transitioning) return;
    const cfg = SPECIAL_MAPS[themeId] || SPECIAL_MAPS.cyber;
    this.transitioning = true;
    this.audio.portal();
    this.ui.setPrompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 350);

    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.cyberMap = new CyberMapWorld(this, cfg.id);
    this.scene.add(this.cyberMap.group);
    this.cyberMap.applyAtmosphere(this.scene);
    this.mode = 'cyber';

    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = false;
    this.player.reset(this.cyberMap.spawn, this.cyberMap.spawnYaw);
    this.combat.resetForRole(this.data.role);
    this.camRig.snapBehind(this.cyberMap.spawnYaw, 0.22);
    this.audio.setMusic('dungeon');
    this.ui.setObjective(`${cfg.title} — Buka ${cfg.crateName} atau tekan E di Terminal ${cfg.raidName}!`);

    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.ui.popup({
      kicker: 'SPECIAL MAP TERBUKA',
      title: cfg.title,
      sub: cfg.sub,
      color: cfg.css
    });
  }

  _teardownCyberMap() {
    const ret = (this.cyberMap && this.cyberMap.cfg && this.cyberMap.cfg.returnHubPos) || [-14.5, 0, 19.5];
    if (this.cyberMap) {
      this.cyberMap.dispose(this.scene);
      this.cyberMap = null;
    }
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(ret[0], ret[1], ret[2]), Math.PI);
    this.camRig.snapBehind(Math.PI, 0.22);
    this.audio.setMusic('hub');
    this._updateObjective();
  }

  async exitCyberMap() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.portal();
    await this.ui.fadeTo(1, 350);
    this._teardownCyberMap();
    SaveSystem.save(this.data);
    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.state = 'playing';
  }

  // ===================== F1 GRAND PRIX MUSEUM + TEMPLE RUN FLOW =====================
  async enterF1Museum() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.portal();
    this.ui.setPrompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 350);

    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.f1Map = new F1MuseumWorld(this);
    this.scene.add(this.f1Map.group);
    this.f1Map.applyAtmosphere(this.scene);
    this.mode = 'f1';

    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = false;
    this.player.reset(this.f1Map.spawn, this.f1Map.spawnYaw);
    this.combat.resetForRole(this.data.role);
    this.camRig.snapBehind(this.f1Map.spawnYaw, 0.22);
    this.audio.setMusic('hub');
    this.ui.setObjective('F1 GRAND PRIX MUSEUM — Pilih mobil Ferrari/Mercedes/Red Bull/McLaren/Aston/Alpine lalu tekan E di Gerbang F1 Temple Run!');

    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.ui.popup({
      kicker: 'SPECIAL MAP TERBUKA',
      title: 'F1 GRAND PRIX MUSEUM',
      sub: '6 Tim F1 + Arena F1 Temple Run Tabrak Pac-Man!',
      color: '#dc0000',
      big: true
    });
  }

  _teardownF1Museum() {
    if (this.f1Map) {
      this.f1Map.dispose(this.scene);
      this.f1Map = null;
    }
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.root.visible = !this.camRig.firstPerson;
    this.player.blob.visible = !this.camRig.firstPerson;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(0, 0, 30.5), 0);
    this.camRig.snapBehind(0, 0.22);
    this.camera.fov = this.camRig.fovBase;
    this.camera.updateProjectionMatrix();
    this.audio.setMusic('hub');
    this._updateObjective();
  }

  async exitF1Museum() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.portal();
    await this.ui.fadeTo(1, 350);
    this._teardownF1Museum();
    SaveSystem.save(this.data);
    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.state = 'playing';
  }

  // ===================== GEDUNG BINUS UNIVERSITY FLOW =====================
  async enterBinusMap() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.portal();
    this.ui.setPrompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 350);

    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.binusMap = new BinusMapWorld(this);
    this.scene.add(this.binusMap.group);
    this.binusMap.applyAtmosphere(this.scene);
    this.mode = 'binus';

    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = false;
    this.player.reset(this.binusMap.spawn, this.binusMap.spawnYaw);
    this.combat.resetForRole(this.data.role);
    this.camRig.snapBehind(this.binusMap.spawnYaw, 0.22);
    this.audio.setMusic('hub');
    this.ui.setObjective('GEDUNG BINUS UNIVERSITY — Kunjungi Stand HIMTI, mulai Hackathon Raid, buka BINUS Tech Crate, atau kembali ke Rooftop!');

    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.ui.popup({
      kicker: 'PORTAL ROOFTOP TERBUKA',
      title: 'GEDUNG BINUS UNIVERSITY',
      sub: 'Kampus BINUS + Stand HIMTI + Hackathon Raid!',
      color: '#0090da',
      big: true
    });
  }

  _teardownBinusMap() {
    if (this.binusMap) {
      this.binusMap.dispose(this.scene);
      this.binusMap = null;
    }
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    this.hub.setLiftFloor(true);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(0, 26.05, -108.5), 0);
    this.camRig.snapBehind(0, 0.22);
    this.audio.setMusic('hub');
    this._updateObjective();
  }

  async exitBinusMap() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.portal();
    await this.ui.fadeTo(1, 350);
    this._teardownBinusMap();
    SaveSystem.save(this.data);
    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.state = 'playing';
  }

  // ===================== DUNGEON FLOW =====================
  async enterStage(stageId) {
    if (this.transitioning) return;
    if (!isStageUnlocked(this.data, stageId)) {
      this.audio.error();
      this.ui.toast(`Stage ${stageId} terkunci! Selesaikan Stage ${stageId - 1} dulu.`);
      return;
    }
    this.transitioning = true;
    this.audio.portal();
    this.ui.setPrompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 350);

    this.runSnapshot = {
      scrap: this.data.scrap,
      invIds: new Set(this.data.inventory.map((it) => it.id))
    };

    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.dungeon = new DungeonWorld(this, stageId, this.data.activeGen);
    this.scene.add(this.dungeon.group);
    this.dungeon.applyAtmosphere(this.scene);
    this.mode = 'dungeon';
    this.data.stats.runs++;

    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = false;
    this.player.reset(this.dungeon.spawn, this.dungeon.spawnYaw);
    this.combat.resetForRole(this.data.role);
    this.camRig.snapBehind(this.dungeon.spawnYaw, 0.22);
    this.audio.setMusic('dungeon');

    await this.ui.fadeTo(0, 350);
    this.transitioning = false;

    if (!this.data.flags.loreSeen[stageId]) {
      this.data.flags.loreSeen[stageId] = true;
      SaveSystem.save(this.data);
      this.ui.toast(STAGES[stageId].lore, 5000);
    }
  }

  _teardownDungeon() {
    if (this.dungeon) {
      this.dungeon.dispose(this.scene);
      this.dungeon = null;
    }
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(this.hub.spawn, this.hub.spawnYaw);
    this.camRig.snapBehind(this.hub.spawnYaw, 0.22);
    this.audio.setMusic('hub');
    this._updateObjective();
  }

  async returnToHub() {
    if (this.transitioning) return;
    this.transitioning = true;
    await this.ui.fadeTo(1, 350);
    this._teardownDungeon();
    SaveSystem.save(this.data);
    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.state = 'playing';
    this._checkGen1Ending();
  }

  onDungeonBossCleared(stageId, gen) {
    this.audio.victory();
    this.data.cleared[gen] = Math.max(this.data.cleared[gen] || 0, stageId);
    this.data.stats.componentsFound++;
    this.awardSkinCrystal(1);
    this.ui.toast(`${STAGES[stageId].winLore} (+1 \uD83D\uDC8E Kristal Skin!)`, 4500);

    const finishWithComponent = (slot, brand) => {
      const comp = slot === 'cpu' ? { slot, gen, brand } : { slot, gen };
      this.data.pending.push(comp);
      SaveSystem.save(this.data);
      this.state = 'modal';
      this.input.releaseAll();
      this._exitPointerLock();
      this.ui.showStageClear({
        stageId,
        stageName: STAGES[stageId].name,
        gen,
        time: this.dungeon.elapsed,
        kills: this.dungeon.kills,
        scrap: this.dungeon.runScrap,
        items: this.dungeon.runItems.length,
        componentText: componentName(slot, gen, brand) + ' + 1 \uD83D\uDC8E Kristal Skin!'
      }, () => this.returnToHub());
    };

    const reward = STAGES[stageId].reward;
    if (stageId === 4 || reward === 'cpu') {
      this.state = 'modal';
      this.input.releaseAll();
      this._exitPointerLock();
      this.ui.showCpuChoice(gen, (brand) => {
        this.audio.pickup();
        finishWithComponent('cpu', brand);
      });
    } else if (reward === 'bonus_cryo' || reward === 'bonus_quantum') {
      // Stage 3 (Cryo Cooling Vault) & Stage 5 (Quantum Matrix): hadiah CUDA besar + Epic/Legendary Gear!
      const cudaBonus = (reward === 'bonus_quantum' ? 650 : 350) * gen;
      const scrapBonus = (reward === 'bonus_quantum' ? 220 : 120) * gen;
      this.data.cuda += cudaBonus;
      this.data.scrap += scrapBonus;
      let lootText = `+1 \uD83D\uDC8E Kristal Skin + ${formatNum(cudaBonus)} CUDA & ${formatNum(scrapBonus)} Scrap`;
      if (this.data.inventory.length < 24) {
        const it = generateEquipment(gen, 'epic', this.data.nextItemId++);
        this.data.inventory.push(it);
        const r = RARITIES[it.rarity];
        lootText += ` + ${r.name} ${it.name}`;
      }
      SaveSystem.save(this.data);
      this.state = 'modal';
      this.input.releaseAll();
      this._exitPointerLock();
      this.ui.showStageClear({
        stageId,
        stageName: STAGES[stageId].name,
        gen,
        time: this.dungeon.elapsed,
        kills: this.dungeon.kills,
        scrap: this.dungeon.runScrap + scrapBonus,
        items: this.dungeon.runItems.length + 1,
        componentText: lootText
      }, () => this.returnToHub());
    } else {
      finishWithComponent(reward, null);
    }
  }

  onJensenDefeatedCutscene(bossPos) {
    this.audio.victory();
    this.ui.toast(STAGES[MAX_STAGE].winLore, 4500);
    this.state = 'cutscene';
    this.input.releaseAll();

    const gpuMesh = new THREE.Group();
    gpuMesh.position.set(bossPos.x, 2.0, bossPos.z);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.7, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.3, metalness: 0.6 })
    );
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.14, 0.54),
      new THREE.MeshBasicMaterial({ color: 0x76b900 })
    );
    strip.position.y = 0.25;
    gpuMesh.add(body, strip);
    this.scene.add(gpuMesh);

    this.cutscene = { type: 'gpu_win', t: 0, dur: 2.3, gpuMesh };
  }

  _finishJensenVictory() {
    const gen = this.dungeon.gen;
    this.data.cleared[gen] = MAX_STAGE;
    if (gen < MAX_GEN && this.data.genUnlocked <= gen) {
      this.data.genUnlocked = gen + 1;
    }
    this.data.stats.componentsFound++;
    this.awardSkinCrystal(1);
    this._installComponentData({ slot: 'gpu', gen });
    SaveSystem.save(this.data);

    this.state = 'modal';
    this._exitPointerLock();
    this.ui.showStageClear({
      stageId: MAX_STAGE,
      stageName: STAGES[MAX_STAGE].name,
      gen,
      time: this.dungeon.elapsed,
      kills: this.dungeon.kills,
      scrap: this.dungeon.runScrap,
      items: this.dungeon.runItems.length,
      componentText: componentName('gpu', gen) + ' + 1 \uD83D\uDC8E Kristal Skin!'
    }, () => this.returnToHub());
  }

  _checkGen1Ending() {
    if (this.data.flags.endingSeen[1]) return;
    const clearedGen1 = (this.data.cleared[1] || 0) >= MAX_STAGE;
    const full = computeCudaRate(this.data.rigs[1]).full;
    if (clearedGen1 && full) {
      this.data.flags.endingSeen[1] = true;
      SaveSystem.save(this.data);
      this.state = 'modal';
      this.input.releaseAll();
      this._exitPointerLock();
      this.audio.victory();
      this.ui.showEnding(this.data, () => {
        if (this.data.genUnlocked >= 2) this.data.activeGen = 2;
        this.hub.refresh(this.data);
        this._updateObjective();
        SaveSystem.save(this.data);
        this.state = 'playing';
      });
    }
  }

  _triggerPlayerDefeat() {
    this.data.stats.deaths++;
    this.input.releaseAll();
    const byJensen = this.mode === 'dungeon' && this.dungeon && this.dungeon.jensen && this.dungeon.jensen.alive;
    if (byJensen) {
      this.state = 'cutscene';
      this.audio.jumpscare();
      this.ui.showNyam(true);
      this.player.setFirstPerson(false);
      this.cutscene = {
        type: 'nyam',
        t: 0,
        dur: 1.35,
        startPos: this.player.pos.clone(),
        jensen: this.dungeon.jensen
      };
    } else {
      this.state = 'cutscene';
      this.player.playDefeat();
      this.audio.defeat();
      this.cutscene = { type: 'defeat', t: 0, dur: 1.2 };
    }
  }

  _afterDefeatCutscene() {
    this.ui.showNyam(false);
    this.player.root.scale.setScalar(1);
    if (this.mode === 'cyber' && this.cyberMap) {
      this.player.reset(this.cyberMap.spawn, this.cyberMap.spawnYaw);
      this.player.invulnT = 1.8;
      this.camRig.snapBehind(this.cyberMap.spawnYaw, 0.22);
      this.state = 'playing';
      this.ui.toast(`Respawn di ${this.cyberMap.cfg.title}!`);
      return;
    }
    if (this.mode === 'binus' && this.binusMap) {
      this.player.reset(this.binusMap.spawn, this.binusMap.spawnYaw);
      this.player.invulnT = 1.8;
      this.camRig.snapBehind(this.binusMap.spawnYaw, 0.22);
      this.state = 'playing';
      this.ui.toast('Respawn di Kampus BINUS University!');
      return;
    }
    if (this.mode !== 'dungeon' || !this.dungeon) {
      this.state = 'playing';
      return;
    }
    this.dungeon.lives--;
    if (this.dungeon.lives > 0) {
      const sp = this.dungeon.getRespawnPoint();
      this.player.reset(sp, Math.PI);
      this.player.invulnT = 1.8;
      this.camRig.snapBehind(Math.PI, 0.22);
      this.state = 'playing';
      this.ui.toast(`Respawn di awal ruangan! Sisa nyawa: ${this.dungeon.lives}`);
    } else {
      if (this.runSnapshot) {
        this.data.scrap = this.runSnapshot.scrap;
        this.data.inventory = this.data.inventory.filter((it) => this.runSnapshot.invIds.has(it.id));
      }
      SaveSystem.save(this.data);
      this.state = 'modal';
      this._exitPointerLock();
      this.ui.showGameOver(() => this.returnToHub());
    }
  }

  _useConsumable(slot) {
    if (slot === 1) {
      if (this.data.consumables.repair <= 0) { this.audio.error(); this.ui.toast('Repair Kit habis!'); return; }
      if (this.player.hp >= this.player.maxHp) { this.ui.toast('HP sudah penuh.'); return; }
      this.data.consumables.repair--;
      const heal = Math.round(this.player.maxHp * 0.4);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.audio.pickup();
      this.ui.flashHotbar(1);
      this.combat.spawnDamageNumber(this.player.pos, `+${heal} HP`, 'heal');
      SaveSystem.save(this.data);
    } else if (slot === 2) {
      if (this.data.consumables.energy <= 0) { this.audio.error(); this.ui.toast('Energy Drink habis!'); return; }
      this.data.consumables.energy--;
      this.player.speedBuffT = 8;
      this.audio.pickup();
      this.ui.flashHotbar(2);
      this.ui.toast('Energy Drink aktif! Kecepatan +30% selama 8 detik.');
      SaveSystem.save(this.data);
    }
  }

  _updateObjective() {
    if (this.mode === 'dungeon') return;
    if (this.data.pending.length > 0) {
      const p = this.data.pending[0];
      this.ui.setObjective(`Pasang ${componentName(p.slot, p.gen, p.brand)} di Stasiun PC #${p.gen}.`);
      return;
    }
    const r = computeTotalCudaRate(this.data);
    if (r.full) {
      this.ui.setObjective(`${r.activeRigs}/${MAX_GEN} PC menyala (+${r.rate} CUDA/s). Taklukkan Gen ${this.data.activeGen} & 3 Special Portal!`);
      return;
    }
    const nextStage = Math.min(MAX_STAGE, (this.data.cleared[this.data.activeGen] || 0) + 1);
    this.ui.setObjective(`Pilih role di pedestal, lalu masuki Stage ${nextStage}: ${STAGES[nextStage].name} (Gen ${this.data.activeGen}).`);
  }

  // ===================== LOOP =====================
  _loop(now) {
    this.rafId = requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.input.pollGamepad(dt);
    this.audio.update();

    if (window.innerWidth !== this._lastW || window.innerHeight !== this._lastH) {
      this._applyViewportResolution(this.data.settings.quality);
    }

    if (this.state !== 'playing') {
      this.canvas.classList.remove('free-aim-cursor');
    }

    if (this.state === 'menu') {
      this.hub.update(dt, this);
      if (this.ui.isVisible('load-modal') && (this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB'))) {
        this.ui.el['btn-load-close'].click();
      } else if (this.ui.isVisible('newsave-modal') && this.input.wasPressed('GamepadB')) {
        this.ui.el['btn-newsave-cancel'].click();
      } else if (this.ui.isVisible('menu') && this.input.activeDevice !== 'kbm' && (this.input.wasPressed('Space') || this.input.wasPressed('Escape'))) {
        // Tombol A / Cross atau Start / Options pada controller bisa langsung masuk dari menu utama
        const targetBtn = SaveSystem.exists() ? this.ui.el['btn-continue'] : this.ui.el['btn-start'];
        if (targetBtn && !targetBtn.classList.contains('hidden')) targetBtn.click();
      }
      const a = now * 0.00014;
      this.camera.position.set(Math.sin(a) * 32, 13.5, Math.cos(a) * 32 + 6);
      this.camera.lookAt(0, 7.5, -26);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    if (this.state === 'intro') {
      this.introT += dt;
      this.hub.update(dt, this);
      const t = Math.min(1, this.introT / 10);
      this.camera.position.set(Math.sin(t * 1.4) * 26, 15 - t * 4.5, 32 - t * 22);
      this.camera.lookAt(0, 10, -45);
      if (this.input.wasPressed('Space') || this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB') || this.introT >= 10) {
        this._finishIntro();
      }
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    if (this.state === 'paused') {
      if ((this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB')) && !this.ui.isVisible('controls-panel')) this.resumeGame();
      else if (this.input.wasPressed('GamepadB') && this.ui.isVisible('controls-panel')) this.ui.el['btn-controls-close'].click();
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    if (this.state === 'modal') {
      if (this.input.wasPressed('KeyI') && this.ui.isVisible('inv-modal')) this.closeModals();
      else if (this.input.wasPressed('KeyK') && this.ui.isVisible('skin-modal')) this.closeModals();
      else if ((this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB')) && (this.ui.isVisible('inv-modal') || this.ui.isVisible('armory-modal') || this.ui.isVisible('gen-modal') || this.ui.isVisible('skin-modal'))) this.closeModals();
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    if (this.state === 'cutscene' && this.cutscene) {
      this._updateCutscene(dt);
      this.renderer.render(this.scene, this.camera);
      this.input.endFrame();
      return;
    }

    if (this.state === 'playing') {
      this._updatePlaying(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
  }

  _updateCutscene(dt) {
    const cs = this.cutscene;
    cs.t += dt;
    const f = Math.min(1, cs.t / cs.dur);

    if (cs.type === 'nyam') {
      const j = cs.jensen;
      const headPos = j.getHeadWorldPos();
      j.headPivot.scale.setScalar(1.3 + f * 1.2);
      j.headPivot.rotation.z = Math.sin(cs.t * 55) * 0.35;
      this.player.pos.lerpVectors(cs.startPos, headPos, f);
      this.player.root.scale.setScalar(Math.max(0.05, 1 - f * 0.95));
      const fwd = new THREE.Vector3(Math.sin(j.facing), 0, Math.cos(j.facing));
      const camGoal = headPos.clone().addScaledVector(fwd, 5.5 - f * 3.0);
      camGoal.y += 0.2;
      this.camera.position.set(
        camGoal.x + (Math.random() - 0.5) * 0.65,
        camGoal.y + (Math.random() - 0.5) * 0.65,
        camGoal.z + (Math.random() - 0.5) * 0.65
      );
      this.camera.lookAt(headPos);
      if (cs.t >= cs.dur) {
        j.headPivot.scale.setScalar(j.phase === 3 ? 1.32 : 1);
        this.cutscene = null;
        this._afterDefeatCutscene();
      }
      return;
    }

    if (cs.type === 'defeat') {
      const colliders = this.mode === 'dungeon' && this.dungeon
        ? this.dungeon.colliders
        : this.mode === 'cyber' && this.cyberMap
          ? this.cyberMap.colliders
          : this.mode === 'binus' && this.binusMap
            ? this.binusMap.colliders
            : this.hub.colliders;
      this.player.update(dt, this.input, this.camRig.yaw, colliders, { stats: computeStats(this.data), canMove: false });
      this.camRig.update(dt, this.player, colliders, false);
      if (cs.t >= cs.dur) {
        this.cutscene = null;
        this._afterDefeatCutscene();
      }
      return;
    }

    if (cs.type === 'gpu_win') {
      cs.gpuMesh.rotation.y += dt * 3.5;
      cs.gpuMesh.position.y = 2.0 + Math.sin(cs.t * 5) * 0.35 + f * 1.2;
      this.combat.update(dt, [], []);
      const p = cs.gpuMesh.position;
      this.camera.position.set(p.x + Math.sin(cs.t * 1.4) * 5, p.y + 1.4, p.z + Math.cos(cs.t * 1.4) * 5);
      this.camera.lookAt(p);
      if (cs.t >= cs.dur) {
        this.scene.remove(cs.gpuMesh);
        cs.gpuMesh.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
        this.cutscene = null;
        this._finishJensenVictory();
      }
    }
  }

  _updatePlaying(dt) {
    const inp = this.input;

    const typingSecret = performance.now() < this._suppressCodeKeys;
    if (inp.wasPressed('Escape')) { this.pauseGame(); return; }
    if (!typingSecret && inp.wasPressed('KeyM')) {
      this.data.settings.muted = !this.data.settings.muted;
      this._applySettings(this.data.settings);
      SaveSystem.save(this.data);
      this.ui.toast(this.data.settings.muted ? 'Suara dimatikan (Mute).' : 'Suara diaktifkan.');
    }
    if (inp.wasPressed('KeyV')) this.camRig.toggleView();
    if (!typingSecret && inp.wasPressed('KeyI')) { this.openInventory(); return; }
    if (!typingSecret && inp.wasPressed('KeyK') && !(this.mode === 'f1' && this.f1Map && this.f1Map.running)) { this.openSkinCatalog(); return; }
    if (inp.wasPressed('KeyR') && this.data.role === 'marksman') this.combat.startReload();
    if (inp.wasPressed('Digit1')) this._useConsumable(1);
    if (inp.wasPressed('Digit2')) this._useConsumable(2);

    const freeAim = isFreeAimRole(this.data.role);
    const usingPad = inp.activeDevice !== 'kbm';
    if (inp.wasPressed('KeyC')) {
      if (inp.locked) this._exitPointerLock(true);
      else this._requestPointerLock();
    }
    this.canvas.classList.toggle('free-aim-cursor', freeAim && !inp.locked && !usingPad && !this._adminHovered);

    const sens = this.data.settings.sensitivity;
    if (usingPad) {
      // Kontrol Controller Xbox / PlayStation (Right Stick untuk kamera & bidik crosshair!)
      if (freeAim) {
        if (inp.gpLT && !this.camRig.firstPerson) {
          // Tahan LT / L2: Right Stick menggerakkan crosshair bebas presisi di layar (kelebihan gerak memutar kamera)
          const spd = 0.72 * sens * dt;
          let nx = inp.aimX + inp.gpLookX * spd;
          let ny = inp.aimY + inp.gpLookY * spd;
          let ovX = 0;
          let ovY = 0;
          if (nx < 0.14) { ovX = (nx - 0.14) / spd; nx = 0.14; }
          else if (nx > 0.86) { ovX = (nx - 0.86) / spd; nx = 0.86; }
          if (ny < 0.14) { ovY = (ny - 0.14) / spd; ny = 0.14; }
          else if (ny > 0.86) { ovY = (ny - 0.86) / spd; ny = 0.86; }
          inp.aimX = nx;
          inp.aimY = ny;
          if (ovX !== 0 || ovY !== 0) this.camRig.lookDelta(ovX * 520 * dt, ovY * 420 * dt, sens);
        } else {
          // Normal controller: Right Stick putar kamera halus + crosshair bergerak responsif mengikuti arah belok
          if (inp.gpLookX !== 0 || inp.gpLookY !== 0) {
            this.camRig.lookDelta(inp.gpLookX * 920 * dt, inp.gpLookY * 680 * dt, sens);
          }
          const targetAx = this.camRig.firstPerson ? 0.5 : 0.5 + inp.gpLookX * 0.12;
          const targetAy = this.camRig.firstPerson ? 0.5 : 0.48 + inp.gpLookY * 0.1;
          const rec = Math.min(1, dt * 8);
          inp.aimX += (targetAx - inp.aimX) * rec;
          inp.aimY += (targetAy - inp.aimY) * rec;
        }
      } else {
        inp.aimX = 0.5;
        inp.aimY = 0.5;
        if (inp.gpLookX !== 0 || inp.gpLookY !== 0) {
          this.camRig.lookDelta(inp.gpLookX * 960 * dt, inp.gpLookY * 720 * dt, sens);
        }
      }
    } else if (freeAim) {
      if (!inp.locked) {
        // Crosshair bergerak bebas mengikuti kursor mouse 1:1; Klik Kanan + geser memutar kamera
        const W = Math.max(1, window.innerWidth);
        const H = Math.max(1, window.innerHeight);
        inp.aimX = Math.max(0.02, Math.min(0.98, inp.mouseX / W));
        inp.aimY = Math.max(0.02, Math.min(0.98, inp.mouseY / H));
        if (inp.rightDown) this.camRig.lookDelta(inp.rightDx, inp.rightDy, sens);
      } else if (this.camRig.firstPerson) {
        inp.aimX = 0.5;
        inp.aimY = 0.5;
        this.camRig.look(inp, sens);
      } else if (inp.rightDown) {
        this.camRig.lookDelta(inp.lockDx, inp.lockDy, sens);
      } else {
        // Pointer-lock Free-Aim: mouse menggerakkan crosshair bebas di layar, tepi layar ikut memutar kamera 360°
        const aimSpeed = 0.0012 * sens;
        let nx = inp.aimX + inp.lockDx * aimSpeed;
        let ny = inp.aimY + inp.lockDy * aimSpeed;
        let overX = 0;
        let overY = 0;
        if (nx < 0.14) { overX = (nx - 0.14) / aimSpeed; nx = 0.14; }
        else if (nx > 0.86) { overX = (nx - 0.86) / aimSpeed; nx = 0.86; }
        if (ny < 0.14) { overY = (ny - 0.14) / aimSpeed; ny = 0.14; }
        else if (ny > 0.86) { overY = (ny - 0.86) / aimSpeed; ny = 0.86; }
        inp.aimX = nx;
        inp.aimY = ny;
        if (overX !== 0 || overY !== 0) this.camRig.lookDelta(overX, overY, sens);
      }
    } else {
      inp.aimX = 0.5;
      inp.aimY = 0.5;
      this.camRig.look(inp, sens);
    }
    this.camRig.zoom(inp, dt);

    const f1Driving = this.mode === 'f1' && this.f1Map && this.f1Map.running;
    const liftRiding = this.mode === 'hub' && this.hub.isLiftRiding();
    const colliders = this.mode === 'dungeon' && this.dungeon
      ? this.dungeon.colliders
      : this.mode === 'cyber' && this.cyberMap
        ? this.cyberMap.colliders
        : this.mode === 'f1' && this.f1Map
          ? this.f1Map.colliders
          : this.mode === 'binus' && this.binusMap
            ? this.binusMap.colliders
            : this.hub.colliders;
    const targets = this.mode === 'dungeon' && this.dungeon
      ? this.dungeon.getAllTargets()
      : (this.mode === 'cyber' || this.mode === 'binus')
        ? this.enemies.getActive()
        : [];

    if (f1Driving) {
      // Sedang mengemudikan Mobil F1 di F1 Temple Run!
      this.ui.setPrompt(null);
      this.f1Map.update(dt, inp, this.camera);
      this.combat.update(dt, [], []);
    } else if (liftRiding) {
      // Sedang naik/turun Lift Kaca Panorama Menara Pulau!
      this.ui.setPrompt(null);
      this.hub.update(dt, this);
      this.camRig.update(dt, this.player, [], false);
      this.combat.update(dt, [], []);
    } else {
      // Hitung titik bidik 3D di bawah crosshair sebelum menembak/melempar
      this.combat.updateAim(targets, colliders);

      const wantAttack = (inp.mouseDown && !this._adminHovered) || inp.gpAttack;
      if (wantAttack && (freeAim || inp.gpAttack || this.input.locked || this.mode === 'dungeon' || this.mode === 'cyber' || this.mode === 'binus')) {
        this.combat.tryAttack(targets);
      }
      if (inp.wasPressed('KeyQ')) {
        this.combat.trySkill(targets);
      }
      if (inp.wasPressed('KeyF')) {
        this.combat.trySkill2(targets);
      }

      const stats = computeStats(this.data);
      let aimYaw = null;
      if (freeAim && !this.camRig.firstPerson && (this.player.aimHold > 0 || wantAttack || inp.gpLT || this.combat.aimTarget || !this.player.moving)) {
        const adx = this.combat.aimPoint.x - this.player.pos.x;
        const adz = this.combat.aimPoint.z - this.player.pos.z;
        if (adx * adx + adz * adz > 0.04) aimYaw = Math.atan2(adx, adz);
      }
      const faceCam = this.camRig.firstPerson;
      this.player.update(dt, inp, this.camRig.yaw, colliders, {
        stats,
        canMove: true,
        faceCamera: faceCam,
        aimYaw,
        speedMul: this.admin.speed ? 2.2 : 1,
        flyMode: this.admin.fly,
        flySpeed: this.admin.flySpeed
      });
      if (this.admin.fly && Math.random() < 0.45) {
        this.combat.spawnBurst(this.player.pos.clone().add(new THREE.Vector3(0, 0.15, 0)), 0x8fe000, 1, 2.2, 0.45, 4);
      }
      this.camRig.update(dt, this.player, colliders, this.player.sprinting);

      if (this.mode === 'hub') {
        this.hub.update(dt, this);
        const inter = this.hub.getInteractable(this.player.pos);
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();

        if (this.dialog.open) {
          const d = this.player.pos.distanceTo(this.hub.npc.group.position);
          if (d > 6) {
            this.dialog.open = false;
            this.hub.npc.talking = false;
            this.ui.hideBubble();
          } else {
            this.projVec.copy(this.hub.npcHeadPos).project(this.camera);
            const vis = this.projVec.z < 1;
            this.ui.positionBubble(
              (this.projVec.x * 0.5 + 0.5) * window.innerWidth,
              (-this.projVec.y * 0.5 + 0.5) * window.innerHeight,
              vis
            );
          }
        }
      } else if (this.dungeon) {
        this.dungeon.update(dt);
        this.enemies.update(dt, colliders);
        const inter = this.dungeon.getInteractable(this.player.pos);
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
      } else if (this.mode === 'cyber' && this.cyberMap) {
        this.cyberMap.update(dt);
        this.enemies.update(dt, colliders);
        const inter = this.cyberMap.getInteractable(this.player.pos);
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
      } else if (this.mode === 'f1' && this.f1Map) {
        this.f1Map.update(dt, inp, this.camera);
        const inter = this.f1Map.getInteractable(this.player.pos);
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
      } else if (this.mode === 'binus' && this.binusMap) {
        this.binusMap.update(dt);
        this.enemies.update(dt, colliders);
        const inter = this.binusMap.getInteractable(this.player.pos);
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
      }

      this.combat.update(dt, targets, colliders);
    }

    if (this.player.hp <= 0 && !this.player.isDefeated) {
      this._triggerPlayerDefeat();
      return;
    }

    this.data.stats.playTime += dt;
    const rate = computeTotalCudaRate(this.data);
    if (rate.rate > 0) this.data.cuda += rate.rate * dt;

    this.saveTimer += dt;
    if (this.saveTimer >= 10) {
      this.saveTimer = 0;
      SaveSystem.save(this.data);
    }

    const role = ROLES[this.data.role];
    const buffs = [];
    if (this.admin.fly) buffs.push('HIMTI FLY ON');
    if (this.admin.god) buffs.push('GOD MODE');
    if (this.admin.noCd) buffs.push('NO CD');
    if (this.admin.dmg10x) buffs.push('DMG 10x');
    if (this.player.speedBuffT > 0) buffs.push(`Kecepatan +30% (${Math.ceil(this.player.speedBuffT)}s)`);
    if (this.combat.shieldWallT > 0) buffs.push(`Thunder Armor -70% DMG (${Math.ceil(this.combat.shieldWallT)}s)`);
    const ammoText = this.data.role === 'marksman'
      ? (this.combat.reloadT > 0 ? 'RELOAD...' : `${this.combat.ammo} / ${this.combat.maxAmmo}`)
      : '';
    const livesText = this.mode === 'dungeon' && this.dungeon
      ? 'NYAWA: ' + '\u2665 '.repeat(Math.max(0, this.dungeon.lives)).trim()
      : '';

    this.ui.updateHUD(dt, {
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      stamina: this.player.stamina,
      roleName: role.name,
      roleColor: role.css,
      cudaText: formatNum(this.data.cuda),
      cudaRateText: rate.rate > 0 ? `+${rate.rate}/s` : '',
      scrapText: formatNum(this.data.scrap),
      crystalText: formatNum(this.data.crystals || 0),
      genText: String(this.data.activeGen),
      skillName: role.skill,
      skillFrac: role.skillCd > 0 ? this.combat.skillCd / role.skillCd : 0,
      skillText: this.combat.skillCd > 0 ? Math.ceil(this.combat.skillCd) + 's' : '',
      skill2Name: role.skill2,
      skill2Frac: role.skill2Cd > 0 ? this.combat.skill2Cd / role.skill2Cd : 0,
      skill2Text: this.combat.skill2Cd > 0 ? Math.ceil(this.combat.skill2Cd) + 's' : '',
      repair: this.data.consumables.repair,
      energy: this.data.consumables.energy,
      buffText: buffs.join(' \u2022 '),
      device: inp.activeDevice,
      crosshair: freeAim && !this._adminHovered && !f1Driving,
      crosshairX: inp.aimX,
      crosshairY: inp.aimY,
      crosshairColor: role.css,
      crosshairLocked: !!this.combat.aimTarget,
      crosshairBloom: this.combat.crosshairBloom,
      lockHint: !freeAim && !usingPad && !this.input.locked,
      livesText,
      ammoText
    });
  }
}

const game = new Game();
game.boot();
