// main.js — entry point & game loop lengkap STEAL A PC (Hub, Dungeon 1-6, Combat, Boss Jensen, PC Build, UI, Save, Audio).
import * as THREE from 'three';
import {
  ROLES, ROLE_ORDER, GENS, STAGES, SLOTS, MAX_GEN, MAX_STAGE, DUPLICATE_CUDA_PER_GEN, RARITIES,
  SKINS, SKIN_ORDER, DEFAULT_SKIN,
  componentName, computeCudaRate, computeTotalCudaRate, computeStats, isStageUnlocked,
  upgradeCost, sellValue, formatNum, isFreeAimRole, generateEquipment
} from './items.js';
import { SaveSystem, defaultSave, computeOffline } from './save.js';
import { AudioSys } from './audio.js';
import { UI } from './ui.js';
import { Input, Player2Input, Player, CameraRig, SkinCatalogShowcase, buildRx480GpuModel, disposeTree } from './player.js';
import { HubWorld, makeLabelSprite } from './world.js';
import { CombatSys } from './combat.js';
import { EnemyManager } from './enemies.js';
import { DungeonWorld } from './dungeon.js';
import { CyberMapWorld, SPECIAL_MAPS } from './cybermap.js';
import { F1MuseumWorld } from './f1map.js';
import { BinusMapWorld } from './binusmap.js';
import { SecretRoomWorld } from './secretroom.js';
import { FinalBossWorld } from './finalboss.js';

const INTRO_LINES = [
  { title: true, html: 'STEAL A <span>PC</span>' },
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
    this._tmpVec = new THREE.Vector3();
    this.lastTime = 0;
    this.rafId = 0;
    this._boundLoop = this._loop.bind(this);
    this._lastW = Math.max(1, window.innerWidth);
    this._lastH = Math.max(1, window.innerHeight);
    this._lastRenderSplit = null;
    this._lastState = '';
    this._needsRender = true;
    // Buffer objek & cache string HUD (ZERO per-frame object/spread/formatNum allocations!)
    this._buffsBuf = [];
    this._hudState = {};
    this._p2HudState = {};
    this._p2DataProxy = {};
    this._fmtCache = { cudaK: -1, cudaS: '0', scrapK: -1, scrapS: '0', crysK: -1, crysS: '0', rateK: -1, rateS: '' };

    this.hub = null;
    this.dungeon = null;
    this.cyberMap = null;
    this.f1Map = null;
    this.binusMap = null;
    this.secretRoom = null;
    this.finalBossMap = null;
    this.himbidiUnlocked = false;
    this.player = null;
    this.camRig = null;
    this.player2 = null;
    this.camera2 = null;
    this.camRig2 = null;
    this.input2 = null;
    this.p1Tag = null;
    this.p2Tag = null;
    this.coop = {
      active: false,
      mode: 'kbm_pad',
      p2Role: 'sword',
      p2Skin: DEFAULT_SKIN,
      p1RespawnT: 0,
      p2RespawnT: 0
    };
    this.combat = null;
    this.enemies = null;

    this.armorySelected = null;
    this.skinCategory = 'all';
    this.runSnapshot = null;
    this.cutscene = null; // { type: 'nyam' | 'defeat' | 'gpu_win' | 'stage_reward', t, dur, ... }
    this._rewardShowcaseMesh = null;
    this._rewardShowcaseT = 0;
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
      // Render shadow map 1x per frame (bukan 2x saat Co-Op Split Screen!)
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    } catch (e) {
      this.ui.showWebGLError();
      return;
    }

    window.__STEALAPC_BOOTED__ = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 920);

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
    this.player.onWaterSplash = (str) => {
      if (this.audio.waterSplash) this.audio.waterSplash(str);
      if (this.combat && this.hub && this.hub.waterConfig) {
        const sp = new THREE.Vector3(this.player.pos.x, this.hub.waterConfig.seaY + 0.08, this.player.pos.z);
        this.combat.spawnShockwave(sp, 3.2 + str * 1.4, 0x7dd3fc, 0.42);
        this.combat.spawnBurst(sp, 0xe0faff, 16, 6.2, 0.72, 4);
      }
    };
    this.player.onSwimStroke = (fast) => {
      if (this.audio.swimStroke) this.audio.swimStroke(fast);
      if (this.combat && this.hub && this.hub.waterConfig) {
        const sp = new THREE.Vector3(this.player.pos.x, this.hub.waterConfig.seaY + 0.06, this.player.pos.z);
        this.combat.spawnBurst(sp, 0xe6fbff, fast ? 6 : 3, fast ? 4.2 : 2.6, 0.48, 3);
      }
    };
    this.camRig = new CameraRig(this.camera);

    // Player 2 & Kamera kedua untuk mode Offline Co-Op Split Screen (2P)
    this.camera2 = new THREE.PerspectiveCamera(70, (window.innerWidth * 0.5) / Math.max(1, window.innerHeight), 0.1, 920);
    this.player2 = new Player(this.scene);
    this.player2.onJump = () => this.audio.jump();
    this.player2.onDoubleJump = () => {
      this.audio.attack('sword');
      this.audio.jump();
      this.combat.spawnShockwave(this.player2.pos, 2.6, 0x38bdf8, 0.28);
      this.combat.spawnBurst(this.player2.pos.clone().add(new THREE.Vector3(0, 0.25, 0)), 0x38bdf8, 16, 7.5, 0.75, 5);
      if (this.camRig2) this.camRig2.shake(0.16);
      if (this.input2) this.input2.rumble(75, 0.35, 0.45);
    };
    this.player2.onLand = () => this.audio.land();
    this.player2.onWaterSplash = (str) => {
      if (this.audio.waterSplash) this.audio.waterSplash(str * 0.85);
      if (this.combat && this.hub && this.hub.waterConfig) {
        const sp = new THREE.Vector3(this.player2.pos.x, this.hub.waterConfig.seaY + 0.08, this.player2.pos.z);
        this.combat.spawnShockwave(sp, 3.0 + str * 1.2, 0x7dd3fc, 0.4);
        this.combat.spawnBurst(sp, 0xe0faff, 12, 5.5, 0.65, 4);
      }
    };
    this.player2.onSwimStroke = (fast) => {
      if (this.combat && this.hub && this.hub.waterConfig) {
        const sp = new THREE.Vector3(this.player2.pos.x, this.hub.waterConfig.seaY + 0.06, this.player2.pos.z);
        this.combat.spawnBurst(sp, 0xe6fbff, fast ? 5 : 2, fast ? 4.0 : 2.4, 0.45, 3);
      }
    };
    this.player2.root.visible = false;
    this.player2.blob.visible = false;
    this.camRig2 = new CameraRig(this.camera2);
    this.input2 = new Player2Input(this.input);

    // Penanda 3D melayang "P1" & "P2" agar rekan tim selalu terlihat jelas di Split Screen
    this.p1Tag = makeLabelSprite(['P1'], { accent: '#76b900', bg: '#76b900', titleColor: '#ffffff', lineHeight: 0.36 });
    this.p1Tag.position.set(0, 2.68, 0);
    this.p1Tag.visible = false;
    this.player.root.add(this.p1Tag);
    this.p2Tag = makeLabelSprite(['P2'], { accent: '#0284c7', bg: '#0284c7', titleColor: '#ffffff', lineHeight: 0.36 });
    this.p2Tag.position.set(0, 2.68, 0);
    this.p2Tag.visible = false;
    this.player2.root.add(this.p2Tag);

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
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this._boundLoop);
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
    const coopOn = !!(this.coop && this.coop.active);
    if (this.camera) {
      this.camera.aspect = coopOn ? ((w * 0.5) / h) : (w / h);
      this.camera.updateProjectionMatrix();
    }
    if (this.camera2) {
      this.camera2.aspect = (w * 0.5) / h;
      this.camera2.updateProjectionMatrix();
    }
    // Batasi resolusi render internal + dukung Dynamic Resolution 60 FPS!
    const maxW = quality === 'low' ? 1280 : quality === 'high' ? 1600 : 1920;
    const maxH = quality === 'low' ? 720 : quality === 'high' ? 900 : 1080;
    const baseDpr = Math.min(window.devicePixelRatio || 1, 1.0);
    const dyn = this._dynResScale || 1.0;
    const scale = Math.min(1, maxW / (w * baseDpr), maxH / (h * baseDpr)) * dyn;
    this.renderer.setPixelRatio(Math.max(0.55, baseDpr * scale));
    this.renderer.setSize(w, h, false);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this._lastRenderSplit = null;
    this._needsRender = true;
  }

  _renderFrame() {
    const w = this._lastW;
    const h = this._lastH;
    const split = !!(this.coop && this.coop.active && this.camera2 && this.state !== 'menu' && this.state !== 'intro');
    // Update shadow map tiap 2 frame di Hub & maks 1x/frame di Co-Op 2P (hemat 50% biaya shadow pass -> kunci 60 FPS!)
    if (this.renderer.shadowMap.enabled) {
      this._shadowTick = (this._shadowTick || 0) + 1;
      if (this.mode !== 'hub' || (this._shadowTick & 1) === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    if (split) {
      const half = Math.floor(w * 0.5);
      const rightW = w - half;
      const splitChanged = this._lastRenderSplit !== true;
      if (splitChanged) {
        this._lastRenderSplit = true;
        this.camera.aspect = half / h;
        this.camera.updateProjectionMatrix();
        this.camera2.aspect = rightW / h;
        this.camera2.updateProjectionMatrix();
      }
      this.renderer.setScissorTest(true);

      // Layar Kiri = Player 1 (mengupdate shadow map frame ini)
      this.renderer.setViewport(0, 0, half, h);
      this.renderer.setScissor(0, 0, half, h);
      this.renderer.render(this.scene, this.camera);

      // Layar Kanan = Player 2 (memakai ulang shadow map yang sudah dirender P1!)
      this.renderer.shadowMap.needsUpdate = false;
      this.renderer.setViewport(half, 0, rightW, h);
      this.renderer.setScissor(half, 0, rightW, h);
      this.renderer.render(this.scene, this.camera2);

      this.renderer.setScissorTest(false);
    } else {
      if (this._lastRenderSplit !== false) {
        this._lastRenderSplit = false;
        this.renderer.setScissorTest(false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setViewport(0, 0, w, h);
      }
      this.renderer.render(this.scene, this.camera);
    }
    this._needsRender = false;
  }

  _syncPlayer2At(basePos, yaw) {
    if (!this.coop.active || !this.player2) return;
    const p2Data = { ...this.data, role: this.coop.p2Role };
    const st2 = computeStats(p2Data);
    this.player2.setRole(this.coop.p2Role);
    this.player2.setSkin(this.coop.p2Skin || DEFAULT_SKIN);
    this.combat.resetForRoleP2(this.coop.p2Role);
    this.player2.maxHp = st2.maxHp;
    this.player2.hp = st2.maxHp;
    this.player2.carrying = false;
    this.coop.p1RespawnT = 0;
    this.coop.p2RespawnT = 0;
    const spawn2 = new THREE.Vector3(basePos.x + 2.1, basePos.y, basePos.z);
    this.player2.reset(spawn2, yaw);
    this.player2.root.visible = !this.camRig2.firstPerson;
    this.player2.blob.visible = !this.camRig2.firstPerson;
    this.camRig2.snapBehind(yaw, 0.22);
  }

  selectRoleP2(roleId) {
    if (!ROLES[roleId] || !this.player2) return;
    if (this.coop.p2Role === roleId) {
      this.ui.toast(`Player 2 sudah memakai Role ${ROLES[roleId].name}.`);
      return;
    }
    this.coop.p2Role = roleId;
    this.player2.setRole(roleId);
    this.combat.resetForRoleP2(roleId);
    const st2 = computeStats({ ...this.data, role: roleId });
    const ratio = this.player2.maxHp > 0 ? this.player2.hp / this.player2.maxHp : 1;
    this.player2.maxHp = st2.maxHp;
    this.player2.hp = Math.min(st2.maxHp, Math.max(1, Math.round(st2.maxHp * ratio)));
    this.audio.roleSelect(roleId);
    const r = ROLES[roleId];
    this.combat.spawnBurst(this.player2.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), r.color, 14, 6, 0.7);
    this.ui.toast(`Player 2 berganti Role: ${r.name}! (${r.skill} / ${r.skill2})`, 2800);
  }

  startCoopSession(saveVal, mode, p1Role, p1Skin, p2Role, p2Skin) {
    const prevSettings = this.data.settings;
    if (saveVal === 'new') {
      const slot = SaveSystem.pickDefaultNewSlot();
      this.data = defaultSave('Co-Op 2P', slot);
      this.data.settings = prevSettings;
    } else {
      const loaded = SaveSystem.loadSlot(Number(saveVal));
      if (loaded) this.data = loaded;
    }
    if (ROLES[p1Role]) this.data.role = p1Role;
    if (SKINS[p1Skin]) this.data.activeSkin = p1Skin;
    SaveSystem.save(this.data);

    this.coop.active = true;
    this.coop.mode = mode || 'kbm_pad';
    this.coop.p2Role = ROLES[p2Role] ? p2Role : 'sword';
    this.coop.p2Skin = SKINS[p2Skin] ? p2Skin : DEFAULT_SKIN;
    this.coop.p1RespawnT = 0;
    this.coop.p2RespawnT = 0;

    this.input.ignoreArrowKeys = true;
    this.input.gamepadSlot = mode === 'dual_pad' ? 0 : -1;
    this.input2.mode = this.coop.mode;
    this.input2.releaseAll();

    this._applySettings(this.data.settings);
    this._syncPlayerWithSave();
    this._syncPlayer2At(this.hub.spawn, this.hub.spawnYaw);
    if (this.p1Tag) this.p1Tag.visible = true;
    if (this.p2Tag) this.p2Tag.visible = true;
    this.ui.setCoopMode(true);
    this.hub.refresh(this.data);
    this.ui.hide('coop-modal');
    this._enterPlay(false);
    this.ui.popup({
      kicker: 'OFFLINE CO-OP 2P AKTIF',
      title: 'SPLIT SCREEN SIAP!',
      sub: `Kiri (P1): ${ROLES[this.data.role].name}  •  Kanan (P2): ${ROLES[this.coop.p2Role].name}`,
      color: '#0284c7',
      big: true
    });
  }

  stopCoopSession() {
    this.coop.active = false;
    this.coop.p1RespawnT = 0;
    this.coop.p2RespawnT = 0;
    this.input.ignoreArrowKeys = false;
    this.input.gamepadSlot = null;
    if (this.input2) this.input2.releaseAll();
    if (this.player2) {
      this.player2.root.visible = false;
      this.player2.blob.visible = false;
    }
    if (this.p1Tag) this.p1Tag.visible = false;
    if (this.p2Tag) this.p2Tag.visible = false;
    this.ui.setCoopMode(false);
    this._applyViewportResolution(this.data.settings.quality);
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
            this._secretBuf.endsWith('himt') ||
            this._secretBuf.endsWith('himb') ||
            this._secretBuf.endsWith('himbi') ||
            this._secretBuf.endsWith('himbid')
          ) {
            this._suppressCodeKeys = now + 1500;
          }
          if (this._secretBuf.endsWith('himti')) {
            this._secretBuf = '';
            this._suppressCodeKeys = now + 260;
            this._triggerHimtiSecret();
          } else if (this._secretBuf.endsWith('himbidi')) {
            this._secretBuf = '';
            this._suppressCodeKeys = now + 260;
            this._triggerHimbidiSecret();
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
      this.stopCoopSession();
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
          this.stopCoopSession();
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

    // ---------- OFFLINE CO-OP SPLIT SCREEN LOBBY ----------
    const updateCoopHints = () => {
      const m = el['coop-mode'].value;
      if (m === 'kbm_pad') {
        el['coop-p1-hint'].innerHTML = '<b>Keyboard + Mouse:</b> WASD Gerak &bull; Mouse Bidik/Kamera &bull; Klik Kiri Serang &bull; Q/F Skill &bull; Spasi Lompat &bull; E Interaksi';
        el['coop-p2-hint'].innerHTML = '<b>Controller #1</b> (L-Stick Gerak, R-Stick Kamera, RT/R2 Serang, LB/RB Skill, A/&#10005; Lompat, Y/&#9651; Interaksi) <i>atau cadangan Panah + J/L/N/U/O/P</i>';
      } else if (m === 'dual_kbd') {
        el['coop-p1-hint'].innerHTML = '<b>Keyboard Kiri + Mouse:</b> WASD Gerak &bull; Shift Kiri Sprint &bull; Spasi Lompat &bull; Klik Kiri Serang &bull; Q/F Skill &bull; E Interaksi';
        el['coop-p2-hint'].innerHTML = '<b>Keyboard Kanan:</b> &#8593;&#8595;&#8592;&#8594; Gerak &bull; J/L Putar Kamera &bull; N / . / / Serang &bull; R-Shift / Enter Lompat &bull; ; Sprint &bull; U/O Skill &bull; P Interaksi &bull; [ Kamera';
      } else {
        el['coop-p1-hint'].innerHTML = '<b>Controller #1 (Pad 1):</b> L-Stick Gerak &bull; R-Stick Kamera &bull; RT/R2 Serang &bull; LB/RB Skill &bull; A/&#10005; Lompat &bull; Y/&#9651; Interaksi';
        el['coop-p2-hint'].innerHTML = '<b>Controller #2 (Pad 2):</b> L-Stick Gerak &bull; R-Stick Kamera &bull; RT/R2 Serang &bull; LB/RB Skill &bull; A/&#10005; Lompat &bull; Y/&#9651; Interaksi';
      }
    };

    const populateCoopSkins = (saveData) => {
      const unlocked = new Set((saveData && saveData.unlockedSkins) || [DEFAULT_SKIN]);
      const fillSkin = (sel, preferred) => {
        const prev = preferred || sel.value || DEFAULT_SKIN;
        sel.innerHTML = '';
        for (const id of SKIN_ORDER) {
          const sk = SKINS[id];
          if (!sk) continue;
          if (!unlocked.has(id) && sk.cost > 0) continue;
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = `${sk.name} (${sk.tag})`;
          sel.appendChild(opt);
        }
        sel.value = unlocked.has(prev) ? prev : DEFAULT_SKIN;
      };
      fillSkin(el['coop-p1-skin'], saveData && saveData.activeSkin);
      fillSkin(el['coop-p2-skin'], this.coop.p2Skin || DEFAULT_SKIN);
    };

    const openCoopModal = () => {
      const recent = SaveSystem.getRecentSlots().filter((e) => e.data);
      const saveSel = el['coop-save-select'];
      saveSel.innerHTML = '';
      for (const entry of recent) {
        const opt = document.createElement('option');
        opt.value = String(entry.slotIndex);
        opt.textContent = `Slot ${entry.slotIndex + 1}: ${entry.data.saveName || ('Save ' + (entry.slotIndex + 1))} (Gen ${entry.data.activeGen || 1})`;
        saveSel.appendChild(opt);
      }
      const newOpt = document.createElement('option');
      newOpt.value = 'new';
      newOpt.textContent = '+ Buat Save Baru (Co-Op 2P)';
      saveSel.appendChild(newOpt);
      saveSel.value = recent.length > 0 ? String(recent[0].slotIndex) : 'new';

      const fillRoles = (sel, defVal) => {
        sel.innerHTML = '';
        for (const id of ROLE_ORDER) {
          const r = ROLES[id];
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = `${r.name} — ${r.weapon}`;
          sel.appendChild(opt);
        }
        sel.value = ROLES[defVal] ? defVal : ROLE_ORDER[0];
      };
      const firstSave = recent.length > 0 ? recent[0].data : null;
      fillRoles(el['coop-p1-role'], (firstSave && firstSave.role) || 'assassin');
      fillRoles(el['coop-p2-role'], this.coop.p2Role || 'sword');
      populateCoopSkins(firstSave);
      el['coop-mode'].value = this.coop.mode || 'kbm_pad';
      updateCoopHints();
      this._refreshCoopPadStatus();

      this.ui.hide('menu');
      this.ui.show('coop-modal');
    };

    el['coop-save-select'].addEventListener('change', () => {
      const v = el['coop-save-select'].value;
      const d = v === 'new' ? null : SaveSystem.loadSlot(Number(v));
      if (d && ROLES[d.role]) el['coop-p1-role'].value = d.role;
      populateCoopSkins(d);
    });
    el['coop-mode'].addEventListener('change', () => {
      this.audio.click();
      updateCoopHints();
    });
    el['btn-coop'].addEventListener('click', () => {
      this.audio.init();
      this.audio.click();
      openCoopModal();
    });
    el['btn-coop-cancel'].addEventListener('click', () => {
      this.audio.click();
      this.ui.hide('coop-modal');
      this.ui.showMenu(SaveSystem.exists());
    });
    el['btn-coop-start'].addEventListener('click', () => {
      this.audio.init();
      this.audio.click();
      this.startCoopSession(
        el['coop-save-select'].value,
        el['coop-mode'].value,
        el['coop-p1-role'].value,
        el['coop-p1-skin'].value,
        el['coop-p2-role'].value,
        el['coop-p2-skin'].value
      );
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
      } else if (this.mode === 'secret') {
        this._teardownSecretRoom();
      } else if (this.mode === 'finalboss') {
        this._teardownFinalBoss();
      }
      if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
      if (this.hub && (this.hub.isHeliRiding() || this.hub.isSubRiding())) {
        if (this.hub.isHeliRiding()) this.hub.resetHeli();
        if (this.hub.isSubRiding()) this.hub.resetSub();
        this.player.root.visible = !this.camRig.firstPerson;
        this.player.blob.visible = !this.camRig.firstPerson;
      }
      SaveSystem.save(this.data);
      this.stopCoopSession();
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
      SaveSystem.saveSoon(this.data);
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

  _refreshCoopPadStatus() {
    const el = this.ui.el['coop-pad-status'];
    if (!el) return;
    let count = 0;
    const names = [];
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) {
          count++;
          names.push(`Pad #${count}`);
        }
      }
    }
    el.textContent = count > 0
      ? `Controller terdeteksi: ${count} (${names.join(', ')}) — Siap untuk Co-Op!`
      : 'Controller terdeteksi: 0 (tekan tombol di stik jika pakai Controller, atau pilih mode 1 Keyboard Berdua)';
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    if (this.input2) this.input2.releaseAll();
    this._exitPointerLock();
    const modeTag = this.coop.active ? ' • CO-OP 2P' : '';
    this.ui.showPause(this.data.settings, `Save Aktif: ${this.data.saveName || 'Save 1'} (Slot ${(this.data.slotIndex || 0) + 1})${modeTag}`);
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
    if (this.input2) this.input2.releaseAll();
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
    if (this.input2) this.input2.releaseAll();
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
    if (this.skinShowcase) this.skinShowcase.stop();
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

  _previewSkin3D(skinId) {
    const sk = SKINS[skinId] || SKINS[DEFAULT_SKIN];
    if (!sk) return;
    if (this.ui.el['skin-preview-title']) this.ui.el['skin-preview-title'].textContent = sk.name;
    if (this.ui.el['skin-preview-tag']) {
      this.ui.el['skin-preview-tag'].textContent = sk.tag;
      this.ui.el['skin-preview-tag'].style.background = sk.accent;
    }
    if (this.skinShowcase) {
      this.skinShowcase.setSkin(sk.id, this.data.role, sk.accent);
    }
  }

  openSkinCatalog() {
    if (this.state !== 'playing') return;
    this.state = 'modal';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    if (this.input2) this.input2.releaseAll();
    this._exitPointerLock();
    this.audio.click();
    this.ui.show('skin-modal');
    if (!this.skinShowcase && this.ui.el['skin-preview-canvas']) {
      this.skinShowcase = new SkinCatalogShowcase(this.ui.el['skin-preview-canvas']);
    }
    this._refreshSkinCatalogUI();
    this._previewSkin3D(this.data.activeSkin || DEFAULT_SKIN);
    if (this.skinShowcase) this.skinShowcase.start();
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
        this._previewSkin3D(skinId);
        this._needsRender = true;
        if (sk.category === 'repo' && this.audio.warHorn) this.audio.warHorn();
        else this.audio.roleSelect(this.data.role);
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
          this.ui.toast('Kristal Skin belum cukup! Selesaikan Raid atau kunjungi Altar Pulau Naga untuk mendapat +1 Kristal.');
          return;
        }
        this.data.crystals = cur - sk.cost;
        if (!Array.isArray(this.data.unlockedSkins)) this.data.unlockedSkins = [DEFAULT_SKIN];
        if (!this.data.unlockedSkins.includes(skinId)) this.data.unlockedSkins.push(skinId);
        this.data.activeSkin = skinId;
        this.player.setSkin(skinId);
        this._previewSkin3D(skinId);
        this._needsRender = true;
        if (this.audio.warHorn) this.audio.warHorn();
        else this.audio.powerOn();
        SaveSystem.save(this.data);
        this.combat.spawnBurst(this.player.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), parseInt(sk.accent.slice(1), 16), 24, 8, 0.9);
        this.ui.popup({
          kicker: 'SKIN HIGH-POLY TERBUKA!',
          title: sk.name,
          sub: `${sk.tag} • Langsung terpasang pada Ksatria High-Poly kamu!`,
          color: sk.accent,
          big: true
        });
        this._refreshSkinCatalogUI();
      },
      (skinId) => this._previewSkin3D(skinId)
    );
  }

  openGenTerminal() {
    if (this.state !== 'playing') return;
    this.state = 'modal';
    this.canvas.classList.remove('free-aim-cursor');
    this.input.releaseAll();
    if (this.input2) this.input2.releaseAll();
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
      if (this.coop.active && this.player2) {
        this.player2.hp = this.player2.maxHp;
        this.player2.stamina = 100;
      }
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

  _triggerHimbidiSecret() {
    this.audio.init();
    const first = !this.himbidiUnlocked;
    this.himbidiUnlocked = true;
    if (this.hub) this.hub.openHimbidiHatch();

    if (first) {
      this.audio.door();
      this.audio.powerOn();
      if (this.camRig) this.camRig.shake(0.55);
      if (this.combat && this.mode === 'hub') {
        this.combat.spawnShockwave(new THREE.Vector3(0, 0.3, 8.2), 7.5, 0xf5c23b, 0.55);
        this.combat.spawnBurst(new THREE.Vector3(0, 1.2, 8.2), 0xf5c23b, 28, 9, 1.0, 6);
      }
      this.ui.popup({
        kicker: 'KODE RAHASIA "HIMBIDI" TERBUKA!',
        title: 'RUANG RAHASIA BAWAH TANAH',
        sub: 'Pintu bunker rahasia terbuka di depan Spawn Binusian Lab! Tekan [E] di pintu (atau ketik "himbidi" lagi) untuk masuk!',
        color: '#f5c23b',
        big: true
      });
      return;
    }

    // Jika sudah terbuka & sedang bermain di Hub / Ruang Rahasia: bisa langsung masuk/keluar cepat!
    if (this.state === 'playing' && !this.transitioning) {
      if (this.mode === 'hub' && !(this.hub && (this.hub.isLiftRiding() || this.hub.isHeliRiding() || this.hub.isSubRiding()))) {
        this.enterSecretRoom();
      } else if (this.mode === 'secret') {
        this.exitSecretRoom();
      }
    }
  }

  _recalcPlayerHp() {
    const st = computeStats(this.data);
    const ratio = this.player.maxHp > 0 ? this.player.hp / this.player.maxHp : 1;
    this.player.maxHp = st.maxHp;
    this.player.hp = Math.min(st.maxHp, Math.max(1, Math.round(st.maxHp * ratio)));
    if (this.coop.active && this.player2) {
      const st2 = computeStats({ ...this.data, role: this.coop.p2Role });
      const r2 = this.player2.maxHp > 0 ? this.player2.hp / this.player2.maxHp : 1;
      this.player2.maxHp = st2.maxHp;
      this.player2.hp = Math.min(st2.maxHp, Math.max(1, Math.round(st2.maxHp * r2)));
    }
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
    this.audio.roleSelect(roleId);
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

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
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
    this._syncPlayer2At(this.cyberMap.spawn, this.cyberMap.spawnYaw);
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
    this.hub.portalCooldown = 1.4;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(ret[0], ret[1], ret[2]), Math.PI);
    this.camRig.snapBehind(Math.PI, 0.22);
    this._syncPlayer2At(this.player.pos, Math.PI);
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

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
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
    this._syncPlayer2At(this.f1Map.spawn, this.f1Map.spawnYaw);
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
    this.hub.portalCooldown = 1.4;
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
    this._syncPlayer2At(this.player.pos, 0);
    this.camera.fov = this.camRig.fovBase;
    this.camera.updateProjectionMatrix();
    if (this.camera2 && this.camRig2) {
      this.camera2.fov = this.camRig2.fovBase;
      this.camera2.updateProjectionMatrix();
    }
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

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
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
    this._syncPlayer2At(this.binusMap.spawn, this.binusMap.spawnYaw);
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
    this.hub.portalCooldown = 1.4;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    this.hub.setLiftFloor(true);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(0, 26.05, -108.5), 0);
    this.camRig.snapBehind(0, 0.22);
    this._syncPlayer2At(this.player.pos, 0);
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

  // ===================== RUANG RAHASIA BAWAH TANAH HIMBIDI =====================
  async enterSecretRoom() {
    if (this.transitioning || !this.himbidiUnlocked) return;
    this.transitioning = true;
    this.audio.door();
    this.audio.portal();
    this.ui.setPrompt(null);
    if (this.coop.active) this.ui.setP2Prompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 350);

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.secretRoom = new SecretRoomWorld(this);
    this.scene.add(this.secretRoom.group);
    this.secretRoom.applyAtmosphere(this.scene);
    this.mode = 'secret';

    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = false;
    this.player.reset(this.secretRoom.spawn, this.secretRoom.spawnYaw);
    this.combat.resetForRole(this.data.role);
    this.camRig.snapBehind(this.secretRoom.spawnYaw, 0.22);
    this._syncPlayer2At(this.secretRoom.spawn, this.secretRoom.spawnYaw);
    this.audio.setMusic('hub');
    this.ui.setObjective('RUANG RAHASIA BAWAH TANAH HIMBIDI — Klaim Brankas Emas, nyalakan Mode Pesta Neon RGB, & buka 3 Peti Rahasia!');

    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.ui.popup({
      kicker: 'LEVEL -1 • BAWAH TANAH',
      title: 'HIMBIDI SECRET VAULT',
      sub: 'Selamat datang di bunker rahasia bawah tanah HIMBIDI!',
      color: '#f5c23b',
      big: true
    });
  }

  _teardownSecretRoom() {
    if (this.secretRoom) {
      this.secretRoom.dispose(this.scene);
      this.secretRoom = null;
    }
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.portalCooldown = 1.4;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(0, 0, 12.2), Math.PI);
    this.camRig.snapBehind(Math.PI, 0.22);
    this._syncPlayer2At(this.player.pos, Math.PI);
    this.audio.setMusic('hub');
    this._updateObjective();
  }

  async exitSecretRoom() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.door();
    await this.ui.fadeTo(1, 350);
    this._teardownSecretRoom();
    SaveSystem.save(this.data);
    await this.ui.fadeTo(0, 350);
    this.transitioning = false;
    this.state = 'playing';
    this.ui.toast('Kembali ke permukaan Binusian Lab!');
  }

  // ===================== ARENA FINAL BOSS RAGNAROK (MALAKOR • DEWA KEHAMPAAN) =====================
  async enterFinalBoss(returnHubPos, islandName = 'Pulau Luar') {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.bossPortal();
    if (this.audio.warHorn) this.audio.warHorn(0.08);
    this.ui.setPrompt(null);
    if (this.coop.active) this.ui.setP2Prompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 380);

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.finalBossMap = new FinalBossWorld(this, this.data.activeGen, returnHubPos);
    this.scene.add(this.finalBossMap.group);
    this.finalBossMap.applyAtmosphere(this.scene);
    this.mode = 'finalboss';

    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = false;
    this.player.reset(this.finalBossMap.spawn, this.finalBossMap.spawnYaw);
    this.combat.resetForRole(this.data.role);
    this.camRig.snapBehind(this.finalBossMap.spawnYaw, 0.22);
    this._syncPlayer2At(this.finalBossMap.spawn, this.finalBossMap.spawnYaw);
    this.audio.setMusic('special_boss');
    this.ui.setObjective('FINAL BOSS RAGNAROK — Kalahkan MALAKOR (4 Fase)! Hindari meteor, berlindung di balik Pilar Obsidian dari sinar laser, & LOMPAT [Spasi] melewati cincin merah!');

    await this.ui.fadeTo(0, 380);
    this.transitioning = false;
    this.ui.popup({
      kicker: `PORTAL FINAL BOSS RAKSASA (${islandName.toUpperCase()})`,
      title: 'MALAKOR \u2022 DEWA KEHAMPAAN RAGNAROK',
      sub: '4 Fase Ekstrem \u2022 Hanya 2 Nyawa \u2022 Hadiah: 2 Gear Legendaris + 3 \uD83D\uDC8E Kristal + CUDA Raksasa!',
      color: '#ff1e2e',
      big: true
    });
  }

  _teardownFinalBoss() {
    const ret = (this.finalBossMap && this.finalBossMap.returnHubPos) || [75.0, 0.28, -113.5];
    if (this.finalBossMap) {
      this.finalBossMap.dispose(this.scene);
      this.finalBossMap = null;
    }
    this.ui.hideBossBar();
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.portalCooldown = 1.8;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    this.player.reset(new THREE.Vector3(ret[0], ret[1], ret[2]), 0);
    this.camRig.snapBehind(0, 0.22);
    this._syncPlayer2At(this.player.pos, 0);
    this.audio.setMusic('hub');
    this._updateObjective();
  }

  async exitFinalBoss() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.audio.portal();
    await this.ui.fadeTo(1, 350);
    this._teardownFinalBoss();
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

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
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
    this._syncPlayer2At(this.dungeon.spawn, this.dungeon.spawnYaw);
    this.audio.setMusic('dungeon');

    await this.ui.fadeTo(0, 350);
    this.transitioning = false;

    if (!this.data.flags.loreSeen[stageId]) {
      this.data.flags.loreSeen[stageId] = true;
      SaveSystem.save(this.data);
      this.ui.toast(STAGES[stageId].lore, 5000);
    }
  }

  async enterDifficultyDungeon(difficulty, islandName = 'Pulau Besar', returnPos = null) {
    if (this.transitioning) return;
    const isExt = difficulty === 'extreme';
    this.transitioning = true;
    this.audio.bossPortal();
    this.ui.setPrompt(null);
    this.ui.hideBubble();
    this.dialog.open = false;

    await this.ui.fadeTo(1, 380);

    this.runSnapshot = {
      scrap: this.data.scrap,
      invIds: new Set(this.data.inventory.map((it) => it.id))
    };

    if (this.hub && this.hub.disengageAllDragons) this.hub.disengageAllDragons();
    this.hub.group.visible = false;
    this.combat.clearAll();
    this.enemies.clearAll();
    this.dungeon = new DungeonWorld(this, MAX_STAGE, this.data.activeGen, difficulty, returnPos);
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
    this._syncPlayer2At(this.dungeon.spawn, this.dungeon.spawnYaw);
    this.audio.setMusic('special_boss');

    await this.ui.fadeTo(0, 380);
    this.transitioning = false;
    this.ui.popup({
      kicker: `PORTAL ${isExt ? 'MODE EXTREME' : 'MODE HARDCORE'} (${islandName.toUpperCase()})`,
      title: isExt ? 'DUNGEON MODE EXTREME \u2022 1 NYAWA!' : 'DUNGEON MODE HARDCORE \u2022 1 NYAWA!',
      sub: isExt
        ? 'Musuh 3x HP & Mini-Boss di tiap ruangan! Hadiah: +4 \uD83D\uDC8E + 2 Gear Legendaris OC + GPU Flagship!'
        : 'Musuh 2x lebih ganas tanpa respawn! Hadiah: +2 \uD83D\uDC8E + 3.000x CUDA + 2 Gear Epic/Legendaris!',
      color: isExt ? '#c084fc' : '#ff3355',
      big: true,
      ms: 4200
    });
  }

  _clearRewardShowcase() {
    if (this._rewardShowcaseMesh) {
      if (this._rewardShowcaseMesh.parent) this._rewardShowcaseMesh.parent.remove(this._rewardShowcaseMesh);
      disposeTree(this._rewardShowcaseMesh);
      this._rewardShowcaseMesh = null;
      this._rewardShowcaseT = 0;
    }
  }

  _teardownDungeon() {
    this._clearRewardShowcase();
    const retHub = (this.dungeon && this.dungeon.returnHubPos) || null;
    if (this.dungeon) {
      this.dungeon.dispose(this.scene);
      this.dungeon = null;
    }
    this.combat.clearAll();
    this.enemies.clearAll();
    this.mode = 'hub';
    this.hub.group.visible = true;
    this.hub.portalCooldown = retHub ? 2.0 : 1.4;
    this.hub.applyAtmosphere(this.scene);
    this.hub.refresh(this.data);
    const st = computeStats(this.data);
    this.player.maxHp = st.maxHp;
    this.player.hp = st.maxHp;
    this.player.carrying = this.data.pending.length > 0;
    const spawnPos = retHub ? new THREE.Vector3(retHub[0], retHub[1], retHub[2]) : this.hub.spawn;
    const spawnYaw = retHub ? 0 : this.hub.spawnYaw;
    this.player.reset(spawnPos, spawnYaw);
    this.camRig.snapBehind(spawnYaw, 0.22);
    this._syncPlayer2At(spawnPos, spawnYaw);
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

  onDungeonBossCleared(stageId, gen, bossPos = null) {
    this.audio.victory();
    const heliWasUnlocked = this.hub ? this.hub.isHeliUnlocked(this.data) : false;
    const heliJustUnlocked = stageId === 1 && !heliWasUnlocked;
    this.ui.toast(
      heliJustUnlocked
        ? `${STAGES[stageId].winLore} (+1 \uD83D\uDC8E Kristal & Helikopter Pulau 2 TERBUKA!)`
        : `${STAGES[stageId].winLore} (+1 \uD83D\uDC8E Kristal Skin!)`,
      5000
    );

    // Tampilkan hadiah komponen PC 3D (model RX 480 GPU PBR) berputar dramatis saat menyelesaikan dungeon!
    this._clearRewardShowcase();
    const stColor = (STAGES[stageId] && STAGES[stageId].color) || 0x76b900;
    const p = bossPos
      ? new THREE.Vector3(bossPos.x, 2.1, bossPos.z)
      : new THREE.Vector3(this.player.pos.x, 2.1, this.player.pos.z - 2.4);

    const gpuMesh = buildRx480GpuModel({ scale: 2.35, accentColor: stColor, withPedestal: true });
    gpuMesh.position.copy(p);
    this.scene.add(gpuMesh);
    this._rewardShowcaseMesh = gpuMesh;
    this._rewardShowcaseT = 0;

    this.combat.spawnShockwave(new THREE.Vector3(p.x, 0.15, p.z), 8.5, stColor, 0.55);
    this.combat.spawnBurst(p, stColor, 28, 9, 1.0, 6);

    this.state = 'cutscene';
    this.input.releaseAll();
    this.cutscene = {
      type: 'stage_reward',
      t: 0,
      dur: 2.2,
      gpuMesh,
      baseY: p.y,
      accentColor: stColor,
      stageId,
      gen
    };
  }

  _finishStageBossClear(stageId, gen) {
    this.data.cleared[gen] = Math.max(this.data.cleared[gen] || 0, stageId);
    this.data.stats.componentsFound++;
    this.awardSkinCrystal(1);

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
    const diff = (this.dungeon && this.dungeon.difficulty) || 'normal';
    const accent = diff === 'extreme' ? 0xc026d3 : (diff === 'hardcore' ? 0xff2244 : 0x76b900);
    const winMsg = diff === 'extreme'
      ? 'MODE EXTREME DITAKLUKKAN! Kamu adalah Builder Legendaris sejati!'
      : diff === 'hardcore'
        ? 'MODE HARDCORE DITAKLUKKAN! Tanpa tumbang sekali pun!'
        : STAGES[MAX_STAGE].winLore;
    this.ui.toast(winMsg, 4500);
    this.state = 'cutscene';
    this.input.releaseAll();

    this._clearRewardShowcase();
    const gpuMesh = buildRx480GpuModel({ scale: 2.65, accentColor: accent, withPedestal: true });
    gpuMesh.position.set(bossPos.x, 2.2, bossPos.z);
    this.scene.add(gpuMesh);
    this._rewardShowcaseMesh = gpuMesh;
    this._rewardShowcaseT = 0;

    this.combat.spawnShockwave(new THREE.Vector3(bossPos.x, 0.15, bossPos.z), 10.0, accent, 0.6);
    this.combat.spawnBurst(gpuMesh.position, accent, 36, 10, 1.15, 7);

    this.cutscene = { type: 'gpu_win', t: 0, dur: 2.5, gpuMesh, baseY: 2.2, accentColor: accent };
  }

  _finishJensenVictory() {
    const gen = this.dungeon.gen;
    const diff = this.dungeon.difficulty || 'normal';

    if (diff === 'hardcore' || diff === 'extreme') {
      const isExt = diff === 'extreme';
      const crystals = isExt ? 4 : 2;
      const cudaGain = (isExt ? 6000 : 3000) * gen;
      const scrapGain = (isExt ? 1600 : 800) * gen;
      this.data.cuda += cudaGain;
      this.data.scrap += scrapGain;
      this.data.stats.componentsFound++;
      this.awardSkinCrystal(crystals);

      const drops = [];
      for (let i = 0; i < 2; i++) {
        if (this.data.inventory.length < 24) {
          const minR = (isExt || i === 0) ? 'legendary' : 'epic';
          const it = generateEquipment(Math.min(MAX_GEN, gen + (isExt ? 1 : 0)), minR, this.data.nextItemId++);
          if (isExt) {
            it.name = `${it.name} [EXTREME OC]`;
            for (const k of Object.keys(it.stats)) it.stats[k] = Math.round(it.stats[k] * 1.2);
          }
          this.data.inventory.push(it);
          drops.push(`${RARITIES[it.rarity].name} ${it.name}`);
        }
      }

      // Bonus Komponen GPU Flagship untuk pemenang Mode Extreme!
      let gpuNote = '';
      if (isExt) {
        const strongGpuGen = Math.min(MAX_GEN, Math.max(5, gen + 2));
        const activeRig = this.data.rigs && this.data.rigs[gen];
        if (activeRig && (!activeRig.gpu || activeRig.gpu.gen < strongGpuGen)) {
          activeRig.gpu = { slot: 'gpu', gen: strongGpuGen };
          gpuNote = ` + GPU ${GENS[strongGpuGen].gpu} (Gen ${strongGpuGen})`;
        } else {
          const extraCuda = 2500 * gen;
          this.data.cuda += extraCuda;
          gpuNote = ` + ${formatNum(extraCuda)} Bonus GPU CUDA`;
        }
      }
      SaveSystem.save(this.data);

      this.state = 'modal';
      this._exitPointerLock();
      this.ui.showStageClear({
        stageId: isExt ? 'EXTREME' : 'HARDCORE',
        stageName: isExt ? 'MODE EXTREME CLEAR!' : 'MODE HARDCORE CLEAR!',
        titleOverride: `${isExt ? 'MODE EXTREME' : 'MODE HARDCORE'} CLEAR! (Gen ${gen})`,
        gen,
        time: this.dungeon.elapsed,
        kills: this.dungeon.kills,
        scrap: this.dungeon.runScrap + scrapGain,
        items: this.dungeon.runItems.length + drops.length,
        componentText: `+${crystals} \uD83D\uDC8E Kristal Skin + ${formatNum(cudaGain)} CUDA${gpuNote}` + (drops.length ? ` + ${drops.join(' & ')}` : '')
      }, () => this.returnToHub());
      return;
    }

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
    if (this.input2) this.input2.releaseAll();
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
      this._syncPlayer2At(this.cyberMap.spawn, this.cyberMap.spawnYaw);
      if (this.coop.active && this.player2) this.player2.invulnT = 1.8;
      this.state = 'playing';
      this.ui.toast(`Respawn di ${this.cyberMap.cfg.title}!`);
      return;
    }
    if (this.mode === 'binus' && this.binusMap) {
      this.player.reset(this.binusMap.spawn, this.binusMap.spawnYaw);
      this.player.invulnT = 1.8;
      this.camRig.snapBehind(this.binusMap.spawnYaw, 0.22);
      this._syncPlayer2At(this.binusMap.spawn, this.binusMap.spawnYaw);
      if (this.coop.active && this.player2) this.player2.invulnT = 1.8;
      this.state = 'playing';
      this.ui.toast('Respawn di Kampus BINUS University!');
      return;
    }
    if (this.mode === 'finalboss' && this.finalBossMap) {
      this.finalBossMap.lives--;
      if (this.finalBossMap.lives > 0) {
        const sp = this.finalBossMap.spawn;
        this.player.reset(sp, this.finalBossMap.spawnYaw);
        this.player.invulnT = 2.2;
        this.camRig.snapBehind(this.finalBossMap.spawnYaw, 0.22);
        this._syncPlayer2At(sp, this.finalBossMap.spawnYaw);
        if (this.coop.active && this.player2) this.player2.invulnT = 2.2;
        this.state = 'playing';
        this.ui.toast(`Bangkit kembali di Koloseum Ragnarok! Sisa nyawa: ${this.finalBossMap.lives}`, 2600);
      } else {
        SaveSystem.save(this.data);
        this.state = 'modal';
        this._exitPointerLock();
        this.ui.showGameOver(() => this.exitFinalBoss());
      }
      return;
    }
    if (this.mode === 'hub' && this.hub) {
      if (this.hub.disengageAllDragons) this.hub.disengageAllDragons();
      this.player.reset(this.hub.spawn, this.hub.spawnYaw);
      this.player.invulnT = 2.0;
      this.camRig.snapBehind(this.hub.spawnYaw, 0.22);
      this._syncPlayer2At(this.hub.spawn, this.hub.spawnYaw);
      if (this.coop.active && this.player2) this.player2.invulnT = 2.0;
      this.audio.setMusic('hub');
      this.state = 'playing';
      this.ui.toast('Kamu tumbang di Arena Boss Pulau! Bangkit kembali di Binusian Lab!', 3000);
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
      this._syncPlayer2At(sp, Math.PI);
      if (this.coop.active && this.player2) this.player2.invulnT = 1.8;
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
      const p2Needs = this.coop.active && this.player2 && !this.player2.isDefeated && this.player2.hp < this.player2.maxHp;
      if (this.player.hp >= this.player.maxHp && !p2Needs) { this.ui.toast('HP sudah penuh.'); return; }
      this.data.consumables.repair--;
      const heal = Math.round(this.player.maxHp * 0.4);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      if (p2Needs) {
        const heal2 = Math.round(this.player2.maxHp * 0.4);
        this.player2.hp = Math.min(this.player2.maxHp, this.player2.hp + heal2);
        this.combat.spawnDamageNumber(this.player2.pos, `+${heal2} HP`, 'heal');
      }
      this.audio.pickup();
      this.ui.flashHotbar(1);
      this.combat.spawnDamageNumber(this.player.pos, `+${heal} HP`, 'heal');
      SaveSystem.save(this.data);
    } else if (slot === 2) {
      if (this.data.consumables.energy <= 0) { this.audio.error(); this.ui.toast('Energy Drink habis!'); return; }
      this.data.consumables.energy--;
      this.player.speedBuffT = 8;
      if (this.coop.active && this.player2) this.player2.speedBuffT = 8;
      this.audio.pickup();
      this.ui.flashHotbar(2);
      this.ui.toast('Energy Drink aktif! Kecepatan +30% selama 8 detik.');
      SaveSystem.save(this.data);
    }
  }

  _updateObjective() {
    if (this.mode === 'dungeon' || this.mode === 'finalboss') return;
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
    this.rafId = requestAnimationFrame(this._boundLoop);
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.input.pollGamepad(dt);
    this.audio.update();

    if (this.state !== this._lastState) {
      this._lastState = this.state;
      this._needsRender = true;
    }

    if (this.state !== 'playing') {
      this.canvas.classList.remove('free-aim-cursor');
    }

    if (this.state === 'menu') {
      this.hub.update(dt, this);
      this.ui.updateGamepadUI(this.input, dt);
      if (this.ui.isVisible('coop-modal')) {
        this._refreshCoopPadStatus();
        if (this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB')) {
          this.ui.el['btn-coop-cancel'].click();
        }
      } else if (this.ui.isVisible('load-modal') && (this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB'))) {
        this.ui.el['btn-load-close'].click();
      } else if (this.ui.isVisible('newsave-modal') && this.input.wasPressed('GamepadB')) {
        this.ui.el['btn-newsave-cancel'].click();
      } else if (this.ui.isVisible('controls-panel') && (this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB'))) {
        this.ui.el['btn-controls-close'].click();
      } else if (this.ui.isVisible('menu') && this.input.activeDevice !== 'kbm' && this.input.wasPressed('GamepadStart')) {
        const targetBtn = SaveSystem.exists() ? this.ui.el['btn-continue'] : this.ui.el['btn-start'];
        if (targetBtn && !targetBtn.classList.contains('hidden')) targetBtn.click();
      }
      const a = now * 0.00014;
      this.camera.position.set(Math.sin(a) * 32, 13.5, Math.cos(a) * 32 + 6);
      this.camera.lookAt(0, 7.5, -26);
      this._renderFrame();
      this.input.endFrame();
      if (this.input2) this.input2.endFrame();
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
      this._renderFrame();
      this.input.endFrame();
      if (this.input2) this.input2.endFrame();
      return;
    }

    if (this.state === 'paused') {
      this.ui.updateGamepadUI(this.input, dt);
      if ((this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB')) && !this.ui.isVisible('controls-panel')) this.resumeGame();
      else if (this.input.wasPressed('GamepadB') && this.ui.isVisible('controls-panel')) this.ui.el['btn-controls-close'].click();
      // Skip render 60 FPS saat game jeda penuh (0% beban GPU idle; render 1x saat masuk pause atau resize!)
      if (this._needsRender) this._renderFrame();
      this.input.endFrame();
      if (this.input2) this.input2.endFrame();
      return;
    }

    if (this.state === 'modal') {
      this.ui.updateGamepadUI(this.input, dt);
      if (this.input.wasPressed('KeyI') && this.ui.isVisible('inv-modal')) this.closeModals();
      else if (this.input.wasPressed('KeyK') && this.ui.isVisible('skin-modal')) this.closeModals();
      else if ((this.input.wasPressed('Escape') || this.input.wasPressed('GamepadB')) && (this.ui.isVisible('inv-modal') || this.ui.isVisible('armory-modal') || this.ui.isVisible('gen-modal') || this.ui.isVisible('skin-modal'))) this.closeModals();
      if (this._rewardShowcaseMesh) {
        this._rewardShowcaseT += dt;
        const m = this._rewardShowcaseMesh;
        if (m.userData.gpuSpin) {
          m.userData.gpuSpin.rotation.y += dt * 1.85;
          m.userData.gpuSpin.position.y = Math.sin(this._rewardShowcaseT * 3.0) * 0.14;
        } else {
          m.rotation.y += dt * 1.85;
        }
        if (m.userData.ringA) m.userData.ringA.rotation.z += dt * 1.3;
        if (m.userData.ringB) m.userData.ringB.rotation.z -= dt * 2.0;
        this._needsRender = true;
      }
      if (this._needsRender) this._renderFrame();
      this.input.endFrame();
      if (this.input2) this.input2.endFrame();
      return;
    }

    if (this.state === 'cutscene' && this.cutscene) {
      this._updateCutscene(dt);
      this._renderFrame();
      this.input.endFrame();
      if (this.input2) this.input2.endFrame();
      return;
    }

    if (this.state === 'playing') {
      if (this.ui._gpFocusEl) this.ui.clearGamepadFocus();
      this._updatePlaying(dt);
      // Adaptive 60 FPS Dynamic Resolution Scaler (otomatis jaga 60 FPS di GPU apapun!)
      if (dt > 0.001 && dt < 0.1) {
        const curFps = 1 / dt;
        this._fpsEma = this._fpsEma ? (this._fpsEma * 0.92 + curFps * 0.08) : 60;
        this._dynTimer = (this._dynTimer || 0) + dt;
        if (this._dynTimer >= 1.2) {
          this._dynTimer = 0;
          const prev = this._dynResScale || 1.0;
          let next = prev;
          if (this._fpsEma < 52 && prev > 0.6) next = Math.max(0.6, +(prev - 0.1).toFixed(2));
          else if (this._fpsEma > 58 && prev < 1.0) next = Math.min(1.0, +(prev + 0.05).toFixed(2));
          if (next !== prev) {
            this._dynResScale = next;
            this._applyViewportResolution(this.data.settings.quality);
          }
        }
      }
    }

    this._renderFrame();
    this.input.endFrame();
    if (this.input2) this.input2.endFrame();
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
            : this.mode === 'secret' && this.secretRoom
              ? this.secretRoom.colliders
              : this.hub.colliders;
      this.player.update(dt, this.input, this.camRig.yaw, colliders, { stats: computeStats(this.data), canMove: false });
      this.camRig.update(dt, this.player, colliders, false);
      if (cs.t >= cs.dur) {
        this.cutscene = null;
        this._afterDefeatCutscene();
      }
      return;
    }

    if (cs.type === 'gpu_win' || cs.type === 'stage_reward') {
      const m = cs.gpuMesh;
      if (m.userData.gpuSpin) {
        m.userData.gpuSpin.rotation.y += dt * 2.6;
        m.userData.gpuSpin.rotation.x = Math.sin(cs.t * 2.4) * 0.12;
      } else {
        m.rotation.y += dt * 2.6;
      }
      if (m.userData.ringA) m.userData.ringA.rotation.z += dt * 1.8;
      if (m.userData.ringB) m.userData.ringB.rotation.z -= dt * 2.6;
      const baseY = cs.baseY !== undefined ? cs.baseY : 2.1;
      m.position.y = baseY + Math.sin(cs.t * 4.5) * 0.22 + f * 0.75;
      if (Math.random() < 0.25) {
        this.combat.spawnBurst(m.position, cs.accentColor || 0x76b900, 1, 3.2, 0.55, 4);
      }
      this.combat.update(dt, [], []);
      const p = m.position;
      const orbitR = cs.type === 'gpu_win' ? 4.3 : 3.9;
      this.camera.position.set(
        p.x + Math.sin(cs.t * 1.45) * orbitR,
        p.y + 0.85,
        p.z + Math.cos(cs.t * 1.45) * orbitR
      );
      this.camera.lookAt(p);
      if (cs.t >= cs.dur) {
        this.cutscene = null;
        if (cs.type === 'gpu_win') {
          this._finishJensenVictory();
        } else {
          this._finishStageBossClear(cs.stageId, cs.gen);
        }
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

    const vehDrivingEarly = this.mode === 'hub' && this.hub && (this.hub.isHeliRiding() || this.hub.isSubRiding());
    const freeAim = isFreeAimRole(this.data.role) && !vehDrivingEarly;
    const usingPad = inp.activeDevice !== 'kbm';
    if (!vehDrivingEarly && inp.wasPressed('KeyC')) {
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
        // Crosshair bergerak bebas mengikuti kursor mouse 1:1 (gunakan dimensi viewport ter-cache!)
        const W = Math.max(1, this.coop.active ? this._lastW * 0.5 : this._lastW);
        const H = Math.max(1, this._lastH);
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
    const heliRiding = this.mode === 'hub' && this.hub.isHeliRiding();
    const subRiding = this.mode === 'hub' && this.hub.isSubRiding();
    const colliders = this.mode === 'dungeon' && this.dungeon
      ? this.dungeon.colliders
      : this.mode === 'cyber' && this.cyberMap
        ? this.cyberMap.colliders
        : this.mode === 'f1' && this.f1Map
          ? this.f1Map.colliders
          : this.mode === 'binus' && this.binusMap
            ? this.binusMap.colliders
            : this.mode === 'secret' && this.secretRoom
              ? this.secretRoom.colliders
              : this.mode === 'finalboss' && this.finalBossMap
                ? this.finalBossMap.colliders
                : this.hub.colliders;
    const targets = this.mode === 'dungeon' && this.dungeon
      ? this.dungeon.getAllTargets()
      : this.mode === 'finalboss' && this.finalBossMap
        ? this.finalBossMap.getAllTargets()
        : (this.mode === 'cyber' || this.mode === 'binus')
          ? this.enemies.getActive()
          : (this.mode === 'hub' && this.hub && this.hub.getOpenWorldTargets)
            ? this.hub.getOpenWorldTargets()
            : [];

    if (f1Driving) {
      // Sedang mengemudikan Mobil F1 di F1 Temple Run (mendukung Solo & Co-Op Split Screen 2P!)
      this.ui.setPrompt(null);
      if (this.coop.active) {
        this.ui.setP2Prompt(null);
        if (this.input2) this.input2.poll(dt);
      }
      this.f1Map.update(
        dt,
        inp,
        this.camera,
        this.coop.active ? this.input2 : null,
        this.coop.active ? this.camera2 : null
      );
      this.combat.update(dt, [], []);
    } else if (liftRiding || heliRiding || subRiding) {
      // Sedang naik/turun Lift Kaca Panorama, mengendarai Helikopter 3D, atau mengemudikan Kapal Selam Nitro!
      this.ui.setPrompt(null);
      if (this.coop.active) {
        this.ui.setP2Prompt(null);
        if (this.input2) {
          this.input2.poll(dt);
          if (this.camRig2) {
            if (this.input2.gpLookX !== 0 || this.input2.gpLookY !== 0) {
              this.camRig2.lookDelta(this.input2.gpLookX * 920 * dt, this.input2.gpLookY * 680 * dt, sens);
            }
            this.camRig2.zoom(this.input2, dt);
          }
        }
      }
      this.hub.update(dt, this);
      const stillHeli = this.hub.isHeliRiding();
      const stillSub = this.hub.isSubRiding();
      const stillVeh = stillHeli || stillSub;
      const vehDist = stillSub ? 17.5 : 16.5;
      const prevDist = this.camRig.targetDist;
      if (stillVeh) this.camRig.targetDist = Math.max(prevDist, vehDist);
      this.camRig.update(dt, this.player, [], false);
      if (stillVeh) this.camRig.targetDist = prevDist;
      if (this.coop.active && this.camRig2 && this.player2) {
        const prevD2 = this.camRig2.targetDist;
        if (stillVeh) this.camRig2.targetDist = Math.max(prevD2, vehDist);
        this.camRig2.update(dt, this.player2, [], false);
        if (stillVeh) this.camRig2.targetDist = prevD2;
      }
      // Pastikan player & label P1/P2 tetap 100% tersembunyi di dalam kokpit setelah CameraRig.update()!
      if (stillVeh) this.hub._setPassengersHidden(true);
      this.combat.update(dt, [], []);
    } else {
      // Hitung titik bidik 3D di bawah crosshair sebelum menembak/melempar
      this.combat.updateAim(targets, colliders);

      if (!this.player.isDefeated) {
        const wantAttack = (inp.mouseDown && !this._adminHovered) || inp.gpAttack;
        const hubDragonActive = this.mode === 'hub' && this.hub && this.hub.hasActiveDragonFight && this.hub.hasActiveDragonFight();
        if (wantAttack && (freeAim || inp.gpAttack || this.input.locked || this.mode === 'dungeon' || this.mode === 'cyber' || this.mode === 'binus' || this.mode === 'finalboss' || hubDragonActive)) {
          this.combat.tryAttack(targets);
        }
        if (inp.wasPressed('KeyQ')) {
          this.combat.trySkill(targets);
        }
        if (inp.wasPressed('KeyF')) {
          this.combat.trySkill2(targets);
        }
      }

      const stats = computeStats(this.data);
      const wantAttackVisual = !this.player.isDefeated && ((inp.mouseDown && !this._adminHovered) || inp.gpAttack);
      let aimYaw = null;
      if (freeAim && !this.camRig.firstPerson && (this.player.aimHold > 0 || wantAttackVisual || inp.gpLT || this.combat.aimTarget || !this.player.moving)) {
        const adx = this.combat.aimPoint.x - this.player.pos.x;
        const adz = this.combat.aimPoint.z - this.player.pos.z;
        if (adx * adx + adz * adz > 0.04) aimYaw = Math.atan2(adx, adz);
      }
      const faceCam = this.camRig.firstPerson;
      const hubWater = this.mode === 'hub' && this.hub ? this.hub.waterConfig : null;
      this.player.update(dt, inp, this.camRig.yaw, colliders, {
        stats,
        canMove: !this.player.isDefeated,
        faceCamera: faceCam,
        aimYaw,
        speedMul: this.admin.speed ? 2.2 : 1,
        flyMode: this.admin.fly,
        flySpeed: this.admin.flySpeed,
        water: hubWater
      });
      if (this.admin.fly && !this.player.isDefeated && Math.random() < 0.45) {
        this._tmpVec.set(this.player.pos.x, this.player.pos.y + 0.15, this.player.pos.z);
        this.combat.spawnBurst(this._tmpVec, 0x8fe000, 1, 2.2, 0.45, 4);
      }
      this.camRig.update(dt, this.player, colliders, this.player.sprinting);

      // ---------- UPDATE PLAYER 2 (OFFLINE CO-OP SPLIT SCREEN) ----------
      if (this.coop.active && this.player2 && this.input2 && this.camRig2) {
        const inp2 = this.input2;
        inp2.poll(dt);
        if (inp2.wasPressed('KeyV')) this.camRig2.toggleView();
        if (inp2.gpLookX !== 0 || inp2.gpLookY !== 0) {
          this.camRig2.lookDelta(inp2.gpLookX * 920 * dt, inp2.gpLookY * 680 * dt, sens);
        }
        this.camRig2.zoom(inp2, dt);

        if (!this.player2.isDefeated) {
          if (inp2.gpAttack) this.combat.tryAttackP2(targets);
          if (inp2.wasPressed('KeyQ')) this.combat.trySkillP2(targets);
          if (inp2.wasPressed('KeyF')) this.combat.trySkill2P2(targets);
        }

        // Reuse objek proxy P2 (hindari { ...this.data } spread clone setiap frame!)
        const p2p = this._p2DataProxy;
        p2p.role = this.coop.p2Role;
        p2p.equipped = this.data.equipped;
        p2p.rigs = this.data.rigs;
        p2p.components = this.data.components;
        const p2Stats = computeStats(p2p);
        this.player2.update(dt, inp2, this.camRig2.yaw, colliders, {
          stats: p2Stats,
          canMove: !this.player2.isDefeated,
          faceCamera: this.camRig2.firstPerson,
          speedMul: this.admin.speed ? 2.2 : 1,
          flyMode: this.admin.fly,
          flySpeed: this.admin.flySpeed,
          water: hubWater
        });
        this.camRig2.update(dt, this.player2, colliders, this.player2.sprinting);
      }

      if (this.mode === 'hub') {
        this.hub.update(dt, this);
        const inter = !this.player.isDefeated ? this.hub.getInteractable(this.player.pos) : null;
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();

        if (this.coop.active && this.player2 && !this.player2.isDefeated) {
          const inter2 = this.hub.getInteractable(this.player2.pos);
          if (inter2 && inter2.id && inter2.id.startsWith('role-')) {
            const rid = inter2.id.slice(5);
            const r = ROLES[rid];
            const lbl2 = this.coop.p2Role === rid
              ? `${r.name} sedang aktif (P2)`
              : `[E] Pilih role P2: ${r.name} (${r.skill} / ${r.skill2})`;
            this.ui.setP2Prompt(lbl2, this.input2.activeDevice);
            if (this.input2.wasPressed('KeyE')) this.selectRoleP2(rid);
          } else {
            this.ui.setP2Prompt(inter2 ? inter2.label() : null, this.input2.activeDevice);
            if (inter2 && this.input2.wasPressed('KeyE')) inter2.action();
          }
        } else if (this.coop.active) {
          this.ui.setP2Prompt(null);
        }

        if (this.dialog.open) {
          const d = this.player.pos.distanceTo(this.hub.npc.group.position);
          if (d > 6) {
            this.dialog.open = false;
            this.hub.npc.talking = false;
            this.ui.hideBubble();
          } else {
            this.projVec.copy(this.hub.npcHeadPos).project(this.camera);
            const vis = this.projVec.z < 1;
            const viewW = this.coop.active ? this._lastW * 0.5 : this._lastW;
            this.ui.positionBubble(
              (this.projVec.x * 0.5 + 0.5) * viewW,
              (-this.projVec.y * 0.5 + 0.5) * this._lastH,
              vis
            );
          }
        }
      } else if (this.dungeon) {
        this.dungeon.update(dt);
        this.enemies.update(dt, colliders);
        const inter = !this.player.isDefeated ? this.dungeon.getInteractable(this.player.pos) : null;
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
        if (this.coop.active && this.player2 && !this.player2.isDefeated) {
          const inter2 = this.dungeon.getInteractable(this.player2.pos);
          this.ui.setP2Prompt(inter2 ? inter2.label() : null, this.input2.activeDevice);
          if (inter2 && this.input2.wasPressed('KeyE')) inter2.action();
        } else if (this.coop.active) this.ui.setP2Prompt(null);
      } else if (this.mode === 'cyber' && this.cyberMap) {
        this.cyberMap.update(dt);
        this.enemies.update(dt, colliders);
        const inter = !this.player.isDefeated ? this.cyberMap.getInteractable(this.player.pos) : null;
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
        if (this.coop.active && this.player2 && !this.player2.isDefeated) {
          const inter2 = this.cyberMap.getInteractable(this.player2.pos);
          this.ui.setP2Prompt(inter2 ? inter2.label() : null, this.input2.activeDevice);
          if (inter2 && this.input2.wasPressed('KeyE')) inter2.action();
        } else if (this.coop.active) this.ui.setP2Prompt(null);
      } else if (this.mode === 'f1' && this.f1Map) {
        this.f1Map.update(dt, inp, this.camera, this.coop.active ? this.input2 : null, this.coop.active ? this.camera2 : null);
        const inter = !this.player.isDefeated ? this.f1Map.getInteractable(this.player.pos) : null;
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
        if (this.coop.active && this.player2 && !this.player2.isDefeated) {
          const inter2 = this.f1Map.getInteractable(this.player2.pos);
          if (inter2 && inter2.id && inter2.id.startsWith('f1-team-') && inter2.team) {
            const t2 = inter2.team;
            const lbl2 = this.f1Map.selectedTeamIdx2 === inter2.teamIdx
              ? `${t2.name} sudah terpilih untuk P2!`
              : `[E] Pilih Mobil F1 P2: ${t2.name} (#${t2.num})`;
            this.ui.setP2Prompt(lbl2, this.input2.activeDevice);
            if (this.input2.wasPressed('KeyE')) this.f1Map.selectTeamP2(inter2.teamIdx);
          } else {
            this.ui.setP2Prompt(inter2 ? inter2.label() : null, this.input2.activeDevice);
            if (inter2 && this.input2.wasPressed('KeyE')) inter2.action();
          }
        } else if (this.coop.active) this.ui.setP2Prompt(null);
      } else if (this.mode === 'binus' && this.binusMap) {
        this.binusMap.update(dt);
        this.enemies.update(dt, colliders);
        const inter = !this.player.isDefeated ? this.binusMap.getInteractable(this.player.pos) : null;
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
        if (this.coop.active && this.player2 && !this.player2.isDefeated) {
          const inter2 = this.binusMap.getInteractable(this.player2.pos);
          this.ui.setP2Prompt(inter2 ? inter2.label() : null, this.input2.activeDevice);
          if (inter2 && this.input2.wasPressed('KeyE')) inter2.action();
        } else if (this.coop.active) this.ui.setP2Prompt(null);
      } else if (this.mode === 'secret' && this.secretRoom) {
        this.secretRoom.update(dt);
        const inter = !this.player.isDefeated ? this.secretRoom.getInteractable(this.player.pos) : null;
        this.ui.setPrompt(inter ? inter.label() : null);
        if (inter && inp.wasPressed('KeyE')) inter.action();
        if (this.coop.active && this.player2 && !this.player2.isDefeated) {
          const inter2 = this.secretRoom.getInteractable(this.player2.pos);
          this.ui.setP2Prompt(inter2 ? inter2.label() : null, this.input2.activeDevice);
          if (inter2 && this.input2.wasPressed('KeyE')) inter2.action();
        } else if (this.coop.active) this.ui.setP2Prompt(null);
      } else if (this.mode === 'finalboss' && this.finalBossMap) {
        this.finalBossMap.update(dt);
        this.enemies.update(dt, colliders);
        this.ui.setPrompt(null);
        if (this.coop.active) this.ui.setP2Prompt(null);
      }

      this.combat.update(dt, targets, colliders);
    }

    // ---------- CO-OP AUTO-REVIVE & DEFEAT CHECK ----------
    if (this.coop.active && this.player2) {
      if (this.player.hp <= 0 && !this.player.isDefeated) {
        if (!this.player2.isDefeated) {
          this.player.playDefeat();
          this.coop.p1RespawnT = 4.0;
          this.audio.defeat();
          this.ui.toast('Player 1 tumbang! Bangkit di dekat Player 2 dalam 4 detik...', 3000);
        } else {
          this._triggerPlayerDefeat();
          return;
        }
      }
      if (this.player2.hp <= 0 && !this.player2.isDefeated) {
        if (!this.player.isDefeated) {
          this.player2.playDefeat();
          this.coop.p2RespawnT = 4.0;
          this.audio.defeat();
          this.ui.toast('Player 2 tumbang! Bangkit di dekat Player 1 dalam 4 detik...', 3000);
        } else {
          this._triggerPlayerDefeat();
          return;
        }
      }
      if (this.coop.p1RespawnT > 0) {
        this.coop.p1RespawnT -= dt;
        if (this.coop.p1RespawnT <= 0 && !this.player2.isDefeated) {
          this.coop.p1RespawnT = 0;
          const revPos = this.player2.pos.clone().add(new THREE.Vector3(-1.8, 0, 0));
          this.player.reset(revPos, this.player2.facing);
          this.player.hp = Math.max(1, Math.round(this.player.maxHp * 0.7));
          this.player.invulnT = 2.0;
          this.audio.pickup();
          this.combat.spawnBurst(revPos.clone().add(new THREE.Vector3(0, 1, 0)), 0x76b900, 16, 6, 0.7);
          this.ui.toast('Player 1 bangkit kembali!', 2000);
        }
      }
      if (this.coop.p2RespawnT > 0) {
        this.coop.p2RespawnT -= dt;
        if (this.coop.p2RespawnT <= 0 && !this.player.isDefeated) {
          this.coop.p2RespawnT = 0;
          const revPos = this.player.pos.clone().add(new THREE.Vector3(1.8, 0, 0));
          this.player2.reset(revPos, this.player.facing);
          this.player2.hp = Math.max(1, Math.round(this.player2.maxHp * 0.7));
          this.player2.invulnT = 2.0;
          this.audio.pickup();
          this.combat.spawnBurst(revPos.clone().add(new THREE.Vector3(0, 1, 0)), 0x38bdf8, 16, 6, 0.7);
          this.ui.toast('Player 2 bangkit kembali!', 2000);
        }
      }
      if (this.player.isDefeated && this.player2.isDefeated) {
        this._triggerPlayerDefeat();
        return;
      }
    } else if (this.player.hp <= 0 && !this.player.isDefeated) {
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
    const buffs = this._buffsBuf;
    buffs.length = 0;
    if (this.admin.fly) buffs.push('HIMTI FLY ON');
    if (this.admin.god) buffs.push('GOD MODE');
    if (this.admin.noCd) buffs.push('NO CD');
    if (this.admin.dmg10x) buffs.push('DMG 10x');
    if (this.player.inWater) buffs.push('BERENANG \u2022 [Shift] Cepat \u2022 [Spasi] Lompat Naik');
    if (this.player.speedBuffT > 0) buffs.push(`Kecepatan +30% (${Math.ceil(this.player.speedBuffT)}s)`);
    if (this.combat.shieldWallT > 0) buffs.push(`Thunder Armor -70% DMG (${Math.ceil(this.combat.shieldWallT)}s)`);
    const ammoText = this.data.role === 'marksman'
      ? (this.combat.reloadT > 0 ? 'RELOAD...' : `${this.combat.ammo} / ${this.combat.maxAmmo}`)
      : '';
    const livesText = this.mode === 'dungeon' && this.dungeon
      ? 'NYAWA: ' + '\u2665 '.repeat(Math.max(0, this.dungeon.lives)).trim()
      : this.mode === 'finalboss' && this.finalBossMap
        ? 'NYAWA: ' + '\u2665 '.repeat(Math.max(0, this.finalBossMap.lives)).trim()
        : '';

    // Cache hasil format angka (hanya format ulang jika integer berubah!)
    const fc = this._fmtCache;
    const cudaI = Math.floor(this.data.cuda);
    if (cudaI !== fc.cudaK) { fc.cudaK = cudaI; fc.cudaS = formatNum(cudaI); }
    const scrapI = Math.floor(this.data.scrap);
    if (scrapI !== fc.scrapK) { fc.scrapK = scrapI; fc.scrapS = formatNum(scrapI); }
    const crysI = Math.floor(this.data.crystals || 0);
    if (crysI !== fc.crysK) { fc.crysK = crysI; fc.crysS = formatNum(crysI); }
    if (rate.rate !== fc.rateK) { fc.rateK = rate.rate; fc.rateS = rate.rate > 0 ? `+${rate.rate}/s` : ''; }

    const hs = this._hudState;
    hs.hp = this.player.hp;
    hs.maxHp = this.player.maxHp;
    hs.stamina = this.player.stamina;
    hs.roleName = role.name;
    hs.roleColor = role.css;
    hs.cudaText = fc.cudaS;
    hs.cudaRateText = fc.rateS;
    hs.scrapText = fc.scrapS;
    hs.crystalText = fc.crysS;
    hs.genText = String(this.data.activeGen);
    hs.skillName = role.skill;
    hs.skillFrac = role.skillCd > 0 ? this.combat.skillCd / role.skillCd : 0;
    hs.skillText = this.combat.skillCd > 0 ? Math.ceil(this.combat.skillCd) + 's' : '';
    hs.skill2Name = role.skill2;
    hs.skill2Frac = role.skill2Cd > 0 ? this.combat.skill2Cd / role.skill2Cd : 0;
    hs.skill2Text = this.combat.skill2Cd > 0 ? Math.ceil(this.combat.skill2Cd) + 's' : '';
    hs.repair = this.data.consumables.repair;
    hs.energy = this.data.consumables.energy;
    hs.buffText = buffs.length > 0 ? buffs.join(' \u2022 ') : '';
    hs.device = inp.activeDevice;
    hs.crosshair = freeAim && !this._adminHovered && !f1Driving && !heliRiding && !subRiding;
    hs.crosshairX = this.coop.active ? inp.aimX * 0.5 : inp.aimX;
    hs.crosshairY = inp.aimY;
    hs.crosshairColor = role.css;
    hs.crosshairLocked = !!this.combat.aimTarget;
    hs.crosshairBloom = this.combat.crosshairBloom;
    hs.lockHint = !freeAim && !usingPad && !this.input.locked && !f1Driving && !heliRiding && !subRiding;
    hs.livesText = livesText;
    hs.ammoText = ammoText;
    this.ui.updateHUD(dt, hs);

    if (this.coop.active && this.player2) {
      const r2 = ROLES[this.coop.p2Role] || ROLES.sword;
      const s2 = this.combat.p2;
      const p2Stat = this.coop.p2RespawnT > 0
        ? `BANGKIT DALAM ${Math.ceil(this.coop.p2RespawnT)}s...`
        : (this.coop.p1RespawnT > 0 ? `P1 BANGKIT ${Math.ceil(this.coop.p1RespawnT)}s!` : '');
      const h2 = this._p2HudState;
      h2.hp = this.player2.hp;
      h2.maxHp = this.player2.maxHp;
      h2.stamina = this.player2.stamina;
      h2.roleName = r2.name;
      h2.roleColor = r2.css;
      h2.statusText = p2Stat;
      h2.skillName = r2.skill;
      h2.skillFrac = r2.skillCd > 0 ? s2.skillCd / r2.skillCd : 0;
      h2.skillText = s2.skillCd > 0 ? Math.ceil(s2.skillCd) + 's' : '';
      h2.skill2Name = r2.skill2;
      h2.skill2Frac = r2.skill2Cd > 0 ? s2.skill2Cd / r2.skill2Cd : 0;
      h2.skill2Text = s2.skill2Cd > 0 ? Math.ceil(s2.skill2Cd) + 's' : '';
      h2.device = this.input2 ? this.input2.activeDevice : 'kbm';
      this.ui.updateP2HUD(h2);
    }
  }
}

const game = new Game();
game.boot();
