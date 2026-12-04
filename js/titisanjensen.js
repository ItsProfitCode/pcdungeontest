// titisanjensen.js — Special Boss Pulau Sedang #2: TITISAN JENSEN HUANG (assets/titisan_jensen.glb)!
// Otomatis masuk mode bertarung saat pemain mendekat, dengan 6 bagian 3D beranimasi (Turbin RTX Dada berputar, Lengan Cakar Baja, Kepala Heatsink)
// Hadiah Spesial: +3 Kristal Skin + Komponen GPU Kuat (RTX 5090..RTX NOVA-X 9090) + Gear Legendary GPU Overclock!
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  GENS, MAX_GEN, GEN_MULT, RARITIES, generateEquipment, formatNum
} from './items.js';
import { makeLabelSprite, setLabelSprite } from './world.js';
import { disposeTree, buildRx480GpuModel } from './player.js';
import { SaveSystem } from './save.js';

// Hadiah penuh Special Boss (3 Kristal Skin + GPU Flagship + Gear Legendary) dibatasi 1x per 3 jam (anti-farming).
export const JENSEN_REWARD_COOLDOWN_MS = 3 * 60 * 60 * 1000;
const BOSS_CULL_DIST_SQ = 115 * 115;

function fmtCooldown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}j ${String(m).padStart(2, '0')}m` : `${m}m ${String(s % 60).padStart(2, '0')}d`;
}

export class OpenWorldJensenBoss {
  constructor(game, parentGroup, opts = {}) {
    this.game = game;
    this.parentGroup = parentGroup;
    this.id = opts.id || 'titisan_jensen';
    this.baseName = opts.name || 'TITISAN JENSEN HUANG';
    this.center = new THREE.Vector3(opts.cx || 0, opts.deckY || 0.25, opts.cz || 0);
    this.deckY = opts.deckY || 0.25;
    this.arenaRadius = opts.arenaRadius || 16.5;
    this.aggroRadius = opts.aggroRadius || 15.8;
    this.leashRadius = opts.leashRadius || 34.0;
    this.accentHex = opts.accentHex !== undefined ? opts.accentHex : 0x76b900;
    this.accentCss = opts.accentCss || '#8fe000';
    this.beamColor = opts.beamColor !== undefined ? opts.beamColor : 0x76b900;
    this.modelScale = opts.modelScale || 2.15;

    this.root = new THREE.Group();
    this.root.name = 'openworld_titisan_jensen_' + this.id;
    this.pos = this.root.position;
    this.pos.copy(this.center);
    parentGroup.add(this.root);

    this.modelPivot = new THREE.Group();
    this.root.add(this.modelPivot);

    this.fxGroup = new THREE.Group();
    parentGroup.add(this.fxGroup);

    // Properti kontrak target CombatSys (kompatibel penuh dengan semua 7 senjata & Co-Op 2P!)
    this.alive = true;
    this.radius = 2.35;
    this.height = 7.4;
    this.facing = 0;
    this.slowT = 0;
    this.flashT = 0;
    this.time = Math.random() * 6;

    this.gen = 1;
    this.maxHp = 3600;
    this.hp = 3600;
    this.dmg = 28;
    this.phase = 1;

    this.engaged = false;
    this.leashTimer = 0;
    this.respawnT = 0;
    this.respawnAt = 0;
    this._lastRespawnSec = -1;
    this._playersBuf = [];

    this.state = 'idle'; // idle | chase | rtx_barrage | cuda_beam | claw_dash | thermal_nova
    this.stateT = 0;
    this.attackCd = 1.5;
    this.lastAttack = '';
    this.targetPos = new THREE.Vector3();
    this._dashStart = new THREE.Vector3();
    this._novaSpots = [];
    this._telegraphs = [];
    this._victoryTrophy = null;

    // Bagian artikulasi 3D dari assets/titisan_jensen.glb
    this.parts = { body: null, head: null, turbine: null, leftArm: null, rightArm: null, auraRing: null };
    this.flashMats = [];
    this.emissiveMats = [];
    this.fallbackMesh = null;

    this._buildFallback();
    this._buildStatusLabel();
    this._loadModel();
    this._syncStatsForGen();
  }

  _syncStatsForGen() {
    const gen = (this.game && this.game.data && this.game.data.activeGen) || 1;
    this.gen = Math.max(1, gen);
    const mult = GEN_MULT[this.gen] || 1;
    this.maxHp = Math.round(3600 * mult);
    this.hp = this.maxHp;
    this.dmg = Math.round(28 * mult);
    this.name = `${this.baseName} (SPECIAL BOSS GEN ${this.gen})`;
  }

  _buildFallback() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 5.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x0c1014, emissive: 0x163800, emissiveIntensity: 0.45, roughness: 0.5 })
    );
    body.position.y = 2.6;
    const core = new THREE.Mesh(
      new THREE.TorusGeometry(0.65, 0.14, 10, 20),
      new THREE.MeshBasicMaterial({ color: 0x76b900 })
    );
    core.position.set(0, 3.1, 1.0);
    g.add(body, core);
    this.modelPivot.add(g);
    this.fallbackMesh = g;
  }

  _buildStatusLabel() {
    this.statusLabel = makeLabelSprite(
      [this.baseName, 'SPECIAL BOSS \u2022 HADIAH: 3 \uD83D\uDC8E + GPU KUAT', 'Mendekat untuk Memicu Pertarungan!'],
      { accent: this.accentCss, titleColor: '#3f6212', lineHeight: 0.46 }
    );
    this.statusLabel.position.set(this.center.x, this.deckY + 8.8, this.center.z);
    this.parentGroup.add(this.statusLabel);
  }

  _loadModel() {
    const loader = new GLTFLoader();
    loader.load(
      'assets/titisan_jensen.glb',
      (gltf) => {
        if (!this.modelPivot || !this.modelPivot.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        const flashMats = [];
        const emissiveMats = [];
        const seenMats = new Set();

        model.traverse((obj) => {
          if (obj.name === 'Body') this.parts.body = obj;
          else if (obj.name === 'Head') this.parts.head = obj;
          else if (obj.name === 'ChestTurbine') this.parts.turbine = obj;
          else if (obj.name === 'LeftArm') this.parts.leftArm = obj;
          else if (obj.name === 'RightArm') this.parts.rightArm = obj;
          else if (obj.name === 'AuraRing') this.parts.auraRing = obj;

          if (obj.isMesh) {
            obj.frustumCulled = true;
            if (obj.geometry && !obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mt of mats) {
              if (!mt || seenMats.has(mt)) continue;
              seenMats.add(mt);
              mt.side = THREE.DoubleSide;
              if (mt.name === 'rtx_green' || mt.name === 'blade' || mt.name === 'cable_green') {
                mt.emissiveIntensity = mt.name === 'rtx_green' ? 1.75 : 0.95;
                emissiveMats.push(mt);
              } else {
                mt.userData.baseEmissive = mt.emissive ? mt.emissive.getHex() : 0x000000;
                mt.userData.baseEmissiveInt = mt.emissiveIntensity !== undefined ? mt.emissiveIntensity : 0.3;
                flashMats.push(mt);
              }
              mt.needsUpdate = true;
            }
          }
        });

        model.scale.setScalar(this.modelScale);
        this.flashMats = flashMats;
        this.emissiveMats = emissiveMats;

        if (this.fallbackMesh) {
          this.modelPivot.remove(this.fallbackMesh);
          disposeTree(this.fallbackMesh);
          this.fallbackMesh = null;
        }
        this.modelPivot.add(model);
      },
      undefined,
      (err) => {
        console.warn('[TitisanJensen] Gagal memuat assets/titisan_jensen.glb:', err);
      }
    );
  }

  _getActivePlayers() {
    const list = this._playersBuf;
    list.length = 0;
    const g = this.game;
    if (!g || g.mode !== 'hub') return list;
    if (g.hub && (g.hub.isHeliRiding() || g.hub.isSubRiding())) return list;
    if (g.player && !g.player.isDefeated) list.push(g.player);
    if (g.coop && g.coop.active && g.player2 && !g.player2.isDefeated) list.push(g.player2);
    return list;
  }

  _getNearestPlayer(players) {
    if (!players.length) return null;
    if (players.length === 1) return players[0];
    const d0 = this.pos.distanceToSquared(players[0].pos);
    const d1 = this.pos.distanceToSquared(players[1].pos);
    return d1 < d0 ? players[1] : players[0];
  }

  _damagePlayer(pl, amount, src = this.pos) {
    if (!pl || pl.isDefeated) return;
    if (this.game.coop && this.game.coop.active && pl === this.game.player2) {
      this.game.combat.damagePlayer2(amount, src);
    } else {
      this.game.combat.damagePlayer(amount, src);
    }
  }

  _engage() {
    if (this.engaged || !this.alive) return;
    this._syncStatsForGen();
    this.engaged = true;
    this.phase = 1;
    this.leashTimer = 0;
    this.state = 'chase';
    this.attackCd = 1.2;
    if (this.statusLabel) this.statusLabel.visible = false;

    this.game.audio.bossRoar();
    if (this.game.audio.warHorn) this.game.audio.warHorn(0.06);
    this.game.audio.bossPortal();
    this.game.audio.setMusic('special_boss');
    this.game.camRig.shake(0.65);
    this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.15, this.pos.z), 15, this.accentHex, 0.55);
    this.game.combat.spawnBurst(new THREE.Vector3(this.pos.x, this.pos.y + 3.5, this.pos.z), this.accentHex, 32, 11, 1.05, 6);
    this.game.ui.showBossBar(this.name);
    this.game.ui.toast('TITISAN JENSEN HUANG BANGKIT! Kalahkan untuk +3 \uD83D\uDC8E Kristal Skin & GPU Kuat!', 4000);
  }

  disengage(restoreHubMusic = true) {
    if (!this.engaged) return;
    this.engaged = false;
    this.state = 'idle';
    this.phase = 1;
    this.leashTimer = 0;
    this.hp = this.maxHp;
    this._clearTelegraphs();
    this.pos.copy(this.center);
    this.modelPivot.position.y = 0;
    if (this.statusLabel && this.alive) {
      this.statusLabel.visible = true;
      setLabelSprite(
        this.statusLabel,
        [this.baseName, 'SPECIAL BOSS \u2022 HADIAH: 3 \uD83D\uDC8E + GPU KUAT', 'Mendekat untuk Memicu Pertarungan!'],
        { accent: this.accentCss, titleColor: '#3f6212', lineHeight: 0.46 }
      );
    }
    const otherActive = this.game.hub && this.game.hub.hasActiveDragonFight && this.game.hub.hasActiveDragonFight(this);
    if (!otherActive) {
      this.game.ui.hideBossBar();
      if (restoreHubMusic && this.game.mode === 'hub') this.game.audio.setMusic('hub');
    }
  }

  takeDamage(amount) {
    if (!this.alive) return 0;
    if (!this.engaged) this._engage();

    const dmg = Math.max(1, Math.round(amount * (this.phase >= 2 ? 0.85 : 1.0)));
    this.hp = Math.max(0, this.hp - dmg);
    this.flashT = 0.12;

    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      this.game.audio.bossRoar();
      this.game.audio.thunder(0.06);
      this.game.camRig.shake(0.72);
      this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.2, this.pos.z), 16, 0x8fe000, 0.55);
      this.game.combat.spawnBurst(new THREE.Vector3(this.pos.x, this.pos.y + 3.5, this.pos.z), 0x8fe000, 36, 12, 1.1, 7);
      this.game.ui.el['boss-name'].textContent = `${this.baseName} [OVERCLOCK FASE 2!]`;
      this.game.ui.toast('TITISAN JENSEN HUANG MASUK MODE OVERCLOCK! Turbin RTX berputar maksimal!', 3400);
    }

    if (this.hp <= 0) {
      this._onDefeated();
    }
    return dmg;
  }

  _clearVictoryTrophy() {
    if (this._victoryTrophy) {
      if (this._victoryTrophy.parent) this._victoryTrophy.parent.remove(this._victoryTrophy);
      disposeTree(this._victoryTrophy);
      this._victoryTrophy = null;
    }
  }

  _onDefeated() {
    this.alive = false;
    this.engaged = false;
    this.state = 'dead';
    this.respawnT = 120;
    this.respawnAt = Date.now() + 120000;
    this._lastRespawnSec = -1;
    this._clearTelegraphs();
    this.root.visible = false;

    const deathPos = new THREE.Vector3(this.pos.x, this.pos.y + 3.2, this.pos.z);
    this.game.combat.spawnBurst(deathPos, 0x8fe000, 48, 14, 1.4, 8);
    this.game.combat.spawnBurst(deathPos, 0xffd700, 30, 12, 1.3, 6);
    this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.2, this.pos.z), 19, 0x76b900, 0.78);
    this.game.audio.victory();
    this.game.audio.explosion(true);
    this.game.combat.spawnTimeframeExplosion(this.pos, 9.0, { isNuke: true, tint: 0xd8ff88, emissive: 0x76b900 });
    this.game.camRig.shake(0.9);

    const otherActive = this.game.hub && this.game.hub.hasActiveDragonFight && this.game.hub.hasActiveDragonFight(this);
    if (!otherActive) {
      this.game.ui.hideBossBar();
      if (this.game.mode === 'hub') this.game.audio.setMusic('hub');
    }

    // Trofi 3D RX 480 GPU berputar di tengah arena selama cooldown respawn!
    this._clearVictoryTrophy();
    this._victoryTrophy = buildRx480GpuModel({ scale: 2.15, accentColor: 0x76b900, withPedestal: true });
    this._victoryTrophy.position.set(this.center.x, this.deckY + 2.35, this.center.z);
    this.fxGroup.add(this._victoryTrophy);

    // ================= HADIAH SPECIAL BOSS TITISAN JENSEN HUANG (COOLDOWN 3 JAM) =================
    const d = this.game.data;
    const gen = this.gen;
    d.bossRewardAt = d.bossRewardAt || {};
    const nowMs = Date.now();
    const readyAt = d.bossRewardAt[this.id] || 0;
    const fullReward = readyAt <= nowMs;

    const cudaGain = fullReward ? 2000 * gen : 200 * gen;
    const scrapGain = fullReward ? 500 * gen : 100 * gen;
    d.cuda += cudaGain;
    d.scrap += scrapGain;
    d.stats.bossKills = (d.stats.bossKills || 0) + 1;

    if (fullReward) {
      d.bossRewardAt[this.id] = nowMs + JENSEN_REWARD_COOLDOWN_MS;
      d.stats.componentsFound = (d.stats.componentsFound || 0) + 1;
      if (this.game.awardSkinCrystal) this.game.awardSkinCrystal(3);
      else d.crystals = (d.crystals || 0) + 3;
    }

    const strongGpuGen = Math.min(MAX_GEN, Math.max(5, gen + 2));
    const gpuModelName = (GENS[strongGpuGen] && GENS[strongGpuGen].gpu) || 'RTX 5090';
    let gpuInstallNote = '';
    if (fullReward) {
      // Gunakan alur instalasi resmi (_installComponentData) agar bonus duplikat, HP, & Gen1 ending konsisten!
      if (d.rigs && d.rigs[strongGpuGen] && this.game._installComponentData) {
        const dup = this.game._installComponentData({ slot: 'gpu', gen: strongGpuGen });
        gpuInstallNote = dup
          ? `GPU ${gpuModelName} (Gen ${strongGpuGen}) sudah terpasang (+Bonus CUDA Duplikat)!`
          : `GPU ${gpuModelName} (Gen ${strongGpuGen}) langsung terpasang di Stasiun PC #${strongGpuGen}!`;
        if (this.game._checkGen1Ending) this.game._checkGen1Ending();
      } else if (d.rigs && d.rigs[gen] && (!d.rigs[gen].gpu || d.rigs[gen].gpu.gen < strongGpuGen)) {
        d.rigs[gen].gpu = { slot: 'gpu', gen: strongGpuGen };
        gpuInstallNote = `GPU ${gpuModelName} (Gen ${strongGpuGen}) terpasang di Stasiun PC #${gen}!`;
      }
      if (this.game.hub && this.game.hub.refresh) this.game.hub.refresh(d);
    } else {
      gpuInstallNote = `Hadiah penuh (3 \uD83D\uDC8E + GPU ${gpuModelName}) siap lagi dalam ${fmtCooldown(readyAt - nowMs)}.`;
    }

    let gearText = '';
    if (d.inventory.length < 24) {
      const gpuGear = generateEquipment(fullReward ? strongGpuGen : gen, fullReward ? 'legendary' : 'rare', d.nextItemId++, 'weapon');
      if (fullReward) {
        gpuGear.name = `GPU Core ${gpuModelName} (Titisan Jensen)`;
        if (gpuGear.stats.dmg) gpuGear.stats.dmg = Math.round(gpuGear.stats.dmg * 1.35);
        if (gpuGear.stats.crit) gpuGear.stats.crit = Math.round(gpuGear.stats.crit * 1.35);
      }
      d.inventory.push(gpuGear);
      gearText = ` \u2022 Drop ${RARITIES[gpuGear.rarity].name}: ${gpuGear.name}!`;
    }
    SaveSystem.save(d);

    this.game.ui.popup({
      kicker: 'SPECIAL BOSS TITISAN JENSEN HUANG DIKALAHKAN!',
      title: fullReward
        ? `+3 \uD83D\uDC8E Kristal Skin \u2022 GPU ${gpuModelName} \u2022 +${formatNum(cudaGain)} CUDA`
        : `+${formatNum(cudaGain)} CUDA \u2022 +${formatNum(scrapGain)} Scrap (Cooldown Hadiah)`,
      sub: `${gpuInstallNote}${gearText} (Bangkit kembali dalam 120 detik)`,
      color: '#8fe000',
      big: fullReward,
      ms: 5200
    });

    if (this.statusLabel) {
      this.statusLabel.visible = true;
    }
  }

  _clearTelegraphs() {
    for (const m of this._telegraphs) {
      if (m.parent) m.parent.remove(m);
      disposeTree(m);
    }
    this._telegraphs.length = 0;
  }

  _addCircleTelegraph(pos, radius, color = 0x76b900) {
    const g = new THREE.Group();
    g.position.set(pos.x, this.deckY + 0.08, pos.z);
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
    );
    fill.rotation.x = -Math.PI / 2;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.2, radius - 0.25), radius, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(fill, ring);
    this.fxGroup.add(g);
    this._telegraphs.push(g);
    return g;
  }

  _addBeamLaneTelegraph(origin, ang, length, width) {
    const g = new THREE.Group();
    g.position.set(origin.x, this.deckY + 0.1, origin.z);
    g.rotation.y = ang;
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({ color: 0x76b900, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.z = length * 0.5;
    g.add(lane);
    this.fxGroup.add(g);
    this._telegraphs.push(g);
    return g;
  }

  _animateBody(dt) {
    const t = this.time;
    const p = this.parts;

    // 1. Turbin Kipas RTX di dada berputar terus (ekstra kencang saat bertarung / serangan RTX!)
    if (p.turbine) {
      const spinSpd = this.state === 'rtx_barrage' || this.state === 'cuda_beam'
        ? 24.0
        : (this.engaged ? (this.phase >= 2 ? 15.0 : 10.5) : 4.2);
      p.turbine.rotation.z += dt * spinSpd;
    }

    // 2. Cincin Aura RTX di bawah jubah berputar halus
    if (p.auraRing) {
      p.auraRing.rotation.y += dt * (this.engaged ? 2.4 : 0.85);
    }

    // 3. Kepala Heatsink menoleh & bernapas mengancam
    if (p.head) {
      p.head.rotation.y = Math.sin(t * (this.engaged ? 2.4 : 1.1)) * 0.14;
      p.head.rotation.x = this.state === 'claw_dash' ? -0.22 : Math.sin(t * 2.0) * 0.06;
    }

    // 4. Kedua Lengan Cakar Baja dianimasikan sesuai state serangan
    let armLx = Math.sin(t * 2.2) * 0.12;
    let armRx = -Math.sin(t * 2.2) * 0.12;
    let armLz = 0.06;
    let armRz = -0.06;
    if (this.state === 'claw_dash') {
      armLx = -1.15; armRx = -1.15; armLz = 0.25; armRz = -0.25;
    } else if (this.state === 'thermal_nova') {
      armLx = -1.45 + Math.sin(t * 14) * 0.15;
      armRx = -1.45 - Math.sin(t * 14) * 0.15;
      armLz = 0.35; armRz = -0.35;
    } else if (this.state === 'rtx_barrage' || this.state === 'cuda_beam') {
      armLx = -0.55; armRx = -0.55; armLz = 0.42; armRz = -0.42;
    } else if (this.engaged) {
      armLx = -0.3 + Math.sin(t * 5.2) * 0.25;
      armRx = -0.3 - Math.sin(t * 5.2) * 0.25;
    }
    const lerpK = Math.min(1, dt * 10);
    if (p.leftArm) {
      p.leftArm.rotation.x += (armLx - p.leftArm.rotation.x) * lerpK;
      p.leftArm.rotation.z += (armLz - p.leftArm.rotation.z) * lerpK;
    }
    if (p.rightArm) {
      p.rightArm.rotation.x += (armRx - p.rightArm.rotation.x) * lerpK;
      p.rightArm.rotation.z += (armRz - p.rightArm.rotation.z) * lerpK;
    }

    // 5. Melayang halus di atas lantai arena
    this.modelPivot.position.y = (this.engaged ? 0.22 : 0.12) + Math.sin(t * (this.engaged ? 3.8 : 2.0)) * 0.16;

    // 6. Denyut cahaya RTX Green pada mata & turbin
    const emPulse = this.engaged
      ? (this.phase >= 2 ? 2.1 + Math.sin(t * 10) * 0.55 : 1.55 + Math.sin(t * 6) * 0.35)
      : 1.25 + Math.sin(t * 2.5) * 0.2;
    for (let i = 0; i < this.emissiveMats.length; i++) {
      this.emissiveMats[i].emissiveIntensity = emPulse;
    }
  }

  _clampToArena() {
    const dx = this.pos.x - this.center.x;
    const dz = this.pos.z - this.center.z;
    const d = Math.hypot(dx, dz);
    if (d > this.arenaRadius && d > 0.001) {
      const s = this.arenaRadius / d;
      this.pos.x = this.center.x + dx * s;
      this.pos.z = this.center.z + dz * s;
    }
  }

  update(dt) {
    this.time += dt;
    const players = this._getActivePlayers();

    // Animasi trofi GPU 3D jika boss sedang dalam masa respawn
    if (this._victoryTrophy) {
      const tr = this._victoryTrophy;
      if (tr.userData.gpuSpin) {
        tr.userData.gpuSpin.rotation.y += dt * 1.9;
        tr.userData.gpuSpin.position.y = Math.sin(this.time * 3.0) * 0.16;
      } else {
        tr.rotation.y += dt * 1.9;
      }
      if (tr.userData.ringA) tr.userData.ringA.rotation.z += dt * 1.4;
      if (tr.userData.ringB) tr.userData.ringB.rotation.z -= dt * 2.1;
    }

    if (!this.alive) {
      this.respawnT = Math.max(0, (this.respawnAt - Date.now()) / 1000);
      const sec = Math.ceil(this.respawnT);
      if (this.statusLabel && sec !== this._lastRespawnSec) {
        this._lastRespawnSec = sec;
        setLabelSprite(
          this.statusLabel,
          [this.baseName, 'SPECIAL BOSS DIKALAHKAN \u2713', `Bangkit kembali dalam ${sec} detik`],
          { accent: '#8fe000', titleColor: '#15803d', lineHeight: 0.42 }
        );
      }
      if (this.respawnT <= 0) {
        this._clearVictoryTrophy();
        this.alive = true;
        this.engaged = false;
        this.state = 'idle';
        this.pos.copy(this.center);
        this.root.visible = true;
        this._syncStatsForGen();
        if (this.statusLabel) {
          this.statusLabel.visible = true;
          setLabelSprite(
            this.statusLabel,
            [this.baseName, 'SPECIAL BOSS \u2022 HADIAH: 3 \uD83D\uDC8E + GPU KUAT', 'Mendekat untuk Memicu Pertarungan!'],
            { accent: this.accentCss, titleColor: '#3f6212', lineHeight: 0.46 }
          );
        }
      }
      return;
    }

    // Kilat putih saat terkena hit senjata pemain
    if (this.flashT > 0) {
      this.flashT -= dt;
      for (let i = 0; i < this.flashMats.length; i++) {
        const mt = this.flashMats[i];
        if (mt.emissive) {
          mt.emissive.setHex(0xffffff);
          mt.emissiveIntensity = 1.25;
        }
      }
    } else {
      for (let i = 0; i < this.flashMats.length; i++) {
        const mt = this.flashMats[i];
        if (mt.emissive) {
          mt.emissive.setHex(mt.userData.baseEmissive || 0x000000);
          mt.emissiveIntensity = mt.userData.baseEmissiveInt !== undefined ? mt.userData.baseEmissiveInt : 0.3;
        }
      }
    }

    // Distance culling saat pemain jauh di daratan utama (>115m): hemat ~73K segitiga/frame!
    if (!this.engaged) {
      const p1 = this.game && this.game.player;
      const p2 = this.game && this.game.coop && this.game.coop.active ? this.game.player2 : null;
      let nearSq = Infinity;
      if (p1) {
        const dx1 = p1.pos.x - this.center.x, dz1 = p1.pos.z - this.center.z;
        nearSq = dx1 * dx1 + dz1 * dz1;
      }
      if (p2) {
        const dx2 = p2.pos.x - this.center.x, dz2 = p2.pos.z - this.center.z;
        const d2 = dx2 * dx2 + dz2 * dz2;
        if (d2 < nearSq) nearSq = d2;
      }
      const vis = nearSq <= BOSS_CULL_DIST_SQ;
      this.root.visible = vis;
      if (this.statusLabel) this.statusLabel.visible = vis;
      if (!vis) return;
    }

    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    this._animateBody(dt);

    // ---------- MODE SIAGA (LANGSUNG BERTARUNG SAAT PEMAIN MENDEKAT!) ----------
    if (!this.engaged) {
      this.pos.copy(this.center);
      this.facing = Math.sin(this.time * 0.45) * 0.55;
      this.root.rotation.y = this.facing;

      for (let i = 0; i < players.length; i++) {
        const pl = players[i];
        const dCenter = Math.hypot(pl.pos.x - this.center.x, pl.pos.z - this.center.z);
        if (dCenter <= this.aggroRadius && pl.pos.y >= this.deckY - 1.2) {
          this._engage();
          break;
        }
      }
      return;
    }

    // ---------- MODE BERTARUNG AKTIF ----------
    this.game.ui.updateBossBar(dt, this.hp / this.maxHp);

    let anyNear = false;
    for (let i = 0; i < players.length; i++) {
      if (Math.hypot(players[i].pos.x - this.center.x, players[i].pos.z - this.center.z) <= this.leashRadius) {
        anyNear = true;
        break;
      }
    }
    if (!anyNear) {
      this.leashTimer += dt;
      if (this.leashTimer >= 3.0) {
        this.disengage(true);
        return;
      }
    } else {
      this.leashTimer = 0;
    }

    const target = this._getNearestPlayer(players);
    if (!target) return;

    const dx = target.pos.x - this.pos.x;
    const dz = target.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    const toAng = Math.atan2(dx, dz);
    const slowMul = this.slowT > 0 ? 0.65 : 1.0;
    const p2Mul = this.phase >= 2 ? 0.74 : 1.0;

    if (this.state === 'chase') {
      const diff = Math.atan2(Math.sin(toAng - this.facing), Math.cos(toAng - this.facing));
      this.facing += diff * Math.min(1, dt * 6.0);
      this.root.rotation.y = this.facing;

      const spd = (this.phase >= 2 ? 8.6 : 6.4) * slowMul;
      if (dist > 5.5) {
        this.pos.x += (dx / dist) * spd * dt;
        this.pos.z += (dz / dist) * spd * dt;
      } else {
        this.pos.x += (-dz / dist) * spd * 0.55 * dt;
        this.pos.z += (dx / dist) * spd * 0.55 * dt;
      }
      this._clampToArena();

      this.attackCd -= dt;
      if (this.attackCd <= 0) {
        this._pickAttack(target);
      }
      return;
    }

    // 1. RENTETAN TURBIN RAY-TRACING (7 bola plasma RTX-Green!)
    if (this.state === 'rtx_barrage') {
      this.stateT -= dt;
      this.facing = toAng;
      this.root.rotation.y = this.facing;
      if (this.stateT <= 0) {
        this.game.audio.enemyShoot();
        const origin = new THREE.Vector3(
          this.pos.x + Math.sin(this.facing) * 1.5,
          this.pos.y + 3.1,
          this.pos.z + Math.cos(this.facing) * 1.5
        );
        const spread = this.phase >= 2
          ? [-0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54]
          : [-0.40, -0.20, 0, 0.20, 0.40];
        for (const off of spread) {
          const dir = new THREE.Vector3(Math.sin(this.facing + off), -0.11, Math.cos(this.facing + off)).normalize();
          this.game.combat.spawnProjectile({
            pos: origin.clone(),
            dir,
            speed: this.phase >= 2 ? 25 : 21,
            damage: this.dmg,
            fromPlayer: false,
            color: 0x76b900,
            radius: 0.5,
            scaleX: 1.3,
            scaleY: 1.3,
            scaleZ: 1.55,
            life: 2.4
          });
        }
        this.state = 'chase';
        this.attackCd = 1.55 * p2Mul;
      }
      return;
    }

    // 2. SINAR LASER CUDA OVERCLOCK (Sinar raksasa menembus arena!)
    if (this.state === 'cuda_beam') {
      this.stateT -= dt;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.thunder(0);
        this.game.camRig.shake(0.58);
        const start = new THREE.Vector3(
          this.pos.x + Math.sin(this.facing) * 1.5,
          this.pos.y + 3.1,
          this.pos.z + Math.cos(this.facing) * 1.5
        );
        const end = new THREE.Vector3(
          this.pos.x + Math.sin(this.facing) * 24,
          this.deckY + 1.1,
          this.pos.z + Math.cos(this.facing) * 24
        );
        this.game.combat.spawnBeam(start, end, 0x8fe000, 0.55, 0.5);
        this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.15, this.pos.z), 6.5, 0x76b900, 0.4);

        const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
        for (const pl of players) {
          const rx = pl.pos.x - this.pos.x, rz = pl.pos.z - this.pos.z;
          const along = rx * fx + rz * fz;
          const perp = Math.abs(rx * fz - rz * fx);
          if (along >= 0 && along <= 24.5 && perp <= 2.3) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.45), start);
          }
        }
        this.state = 'chase';
        this.attackCd = 1.75 * p2Mul;
      }
      return;
    }

    // 3. TERJANGAN CAKAR BAJA JENSEN (Dash & Slam!)
    if (this.state === 'claw_dash') {
      this.stateT -= dt;
      const dur = 0.78;
      const u = 1 - Math.max(0, this.stateT / dur);
      this.pos.x = this._dashStart.x + (this.targetPos.x - this._dashStart.x) * u;
      this.pos.z = this._dashStart.z + (this.targetPos.z - this._dashStart.z) * u;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this._clampToArena();
        this.game.audio.explosion(false);
        this.game.camRig.shake(0.72);
        const hitP = new THREE.Vector3(this.pos.x, this.deckY + 0.15, this.pos.z);
        this.game.combat.spawnTimeframeExplosion(hitP, 5.8, { tint: 0xd8ff88, emissive: 0x76b900 });
        this.game.combat.spawnShockwave(hitP, 6.4, 0x76b900, 0.48);
        this.game.combat.spawnBurst(hitP.clone().add(new THREE.Vector3(0, 1.0, 0)), 0x8fe000, 26, 11, 0.9, 6);
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) <= 6.0) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.4), hitP);
          }
        }
        this.state = 'chase';
        this.attackCd = 1.65 * p2Mul;
      }
      return;
    }

    // 4. BADAI THERMAL HEATSINK & OVERLOAD NOVA (4 titik petir + ring 360° Fase 2!)
    if (this.state === 'thermal_nova') {
      this.stateT -= dt;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.thunder(0);
        this.game.camRig.shake(0.6);
        for (const sp of this._novaSpots) {
          const top = new THREE.Vector3(sp.x, this.deckY + 24, sp.z);
          const bot = new THREE.Vector3(sp.x, this.deckY + 0.1, sp.z);
          this.game.combat.spawnBeam(top, bot, 0x8fe000, 0.42, 0.45);
          this.game.combat.spawnShockwave(bot, 4.4, 0xffd700, 0.42);
          this.game.combat.spawnBurst(bot.clone().add(new THREE.Vector3(0, 0.6, 0)), 0x76b900, 14, 8, 0.75, 5);
          for (const pl of players) {
            if (Math.hypot(pl.pos.x - sp.x, pl.pos.z - sp.z) <= 4.1) {
              this._damagePlayer(pl, Math.round(this.dmg * 1.25), bot);
            }
          }
        }
        if (this.phase >= 2) {
          const origin = new THREE.Vector3(this.pos.x, this.pos.y + 3.0, this.pos.z);
          for (let k = 0; k < 8; k++) {
            const a = this.facing + (k / 8) * Math.PI * 2;
            const dir = new THREE.Vector3(Math.sin(a), -0.09, Math.cos(a)).normalize();
            this.game.combat.spawnProjectile({
              pos: origin.clone(),
              dir,
              speed: 19,
              damage: Math.round(this.dmg * 0.9),
              fromPlayer: false,
              color: k % 2 === 0 ? 0x8fe000 : 0xffd700,
              radius: 0.46,
              scaleX: 1.2,
              scaleY: 1.2,
              scaleZ: 1.3,
              life: 2.4
            });
          }
        }
        this._novaSpots.length = 0;
        this.state = 'chase';
        this.attackCd = 1.75 * p2Mul;
      }
    }
  }

  _pickAttack(target) {
    const pool = ['rtx_barrage', 'cuda_beam', 'claw_dash', 'thermal_nova'];
    let choice = pool[Math.floor(Math.random() * pool.length)];
    if (choice === this.lastAttack && pool.length > 1) {
      choice = pool[(pool.indexOf(choice) + 1) % pool.length];
    }
    this.lastAttack = choice;

    if (choice === 'rtx_barrage') {
      this.state = 'rtx_barrage';
      this.stateT = 0.58;
      this.game.audio.telegraph();
    } else if (choice === 'cuda_beam') {
      this.state = 'cuda_beam';
      this.stateT = 0.85;
      this.facing = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
      this.root.rotation.y = this.facing;
      this._addBeamLaneTelegraph(this.pos, this.facing, 24, 4.2);
      this.game.audio.telegraph();
    } else if (choice === 'claw_dash') {
      this.state = 'claw_dash';
      this.stateT = 0.78;
      this._dashStart.copy(this.pos);
      this.targetPos.set(target.pos.x, this.deckY, target.pos.z);
      this.facing = Math.atan2(this.targetPos.x - this.pos.x, this.targetPos.z - this.pos.z);
      this.root.rotation.y = this.facing;
      this._addCircleTelegraph(this.targetPos, 5.8, 0xff2a1e);
      this.game.audio.telegraph();
    } else {
      this.state = 'thermal_nova';
      this.stateT = 0.92;
      this._novaSpots = [new THREE.Vector3(target.pos.x, this.deckY, target.pos.z)];
      const extra = this.phase >= 2 ? 3 : 2;
      for (let i = 0; i < extra; i++) {
        const a = (i / extra) * Math.PI * 2 + Math.random() * 0.8;
        const r = 4.2 + Math.random() * 4.6;
        this._novaSpots.push(new THREE.Vector3(target.pos.x + Math.cos(a) * r, this.deckY, target.pos.z + Math.sin(a) * r));
      }
      for (const sp of this._novaSpots) this._addCircleTelegraph(sp, 4.1, 0x76b900);
      this.game.audio.telegraph();
    }
  }

  dispose() {
    this._clearTelegraphs();
    this._clearVictoryTrophy();
    if (this.statusLabel && this.statusLabel.parent) {
      this.statusLabel.parent.remove(this.statusLabel);
      disposeTree(this.statusLabel);
    }
    if (this.fxGroup.parent) this.fxGroup.parent.remove(this.fxGroup);
    if (this.root.parent) this.root.parent.remove(this.root);
    disposeTree(this.root);
  }
}
