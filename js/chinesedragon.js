// chinesedragon.js — Boss Naga Tiongkok 3D SkinnedMesh (assets/chinese_dragon.glb) di Arena Pulau Sedang Open-World!
// Otomatis aktif masuk mode bertarung saat pemain mendekati naga (atau menyerangnya), lengkap dengan animasi tubuh melata 10-tulang!
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GEN_MULT, RARITIES, generateEquipment, formatNum } from './items.js';
import { makeLabelSprite, setLabelSprite } from './world.js';
import { disposeTree } from './player.js';
import { SaveSystem } from './save.js';

// Hadiah penuh (Kristal + CUDA besar + gear Epic/Legendary) hanya sekali per 3 jam per naga (anti-farming).
// Di luar itu naga tetap bisa dilawan dan hanya memberi hadiah hiburan kecil.
export const DRAGON_REWARD_COOLDOWN_MS = 3 * 60 * 60 * 1000;
const DRAGON_CULL_DIST_SQ = 115 * 115;

function fmtCooldown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}j ${String(m).padStart(2, '0')}m` : `${m}m ${String(s % 60).padStart(2, '0')}d`;
}

export class OpenWorldChineseDragon {
  constructor(game, parentGroup, opts = {}) {
    this.game = game;
    this.parentGroup = parentGroup;
    this.id = opts.id || 'chinese_dragon';
    this.baseName = opts.name || 'SHENLONG \u2022 NAGA KAISAR LANGIT';
    this.center = new THREE.Vector3(opts.cx || 0, opts.deckY || 0.25, opts.cz || 0);
    this.deckY = opts.deckY || 0.25;
    this.arenaRadius = opts.arenaRadius || 16.5;
    this.aggroRadius = opts.aggroRadius || 16.0;
    this.leashRadius = opts.leashRadius || 34.0;
    this.scaleColor = opts.scaleColor !== undefined ? opts.scaleColor : 0xdc1e28;
    this.emissiveColor = opts.emissiveColor !== undefined ? opts.emissiveColor : 0x7f1d1d;
    this.accentHex = opts.accentHex !== undefined ? opts.accentHex : 0xffbf1a;
    this.accentCss = opts.accentCss || '#ffbf1a';
    this.beamColor = opts.beamColor !== undefined ? opts.beamColor : 0xff5a12;
    this.dragonLength = opts.dragonLength || 14.5;

    this.root = new THREE.Group();
    this.root.name = 'openworld_chinese_dragon_' + this.id;
    this.pos = this.root.position;
    this.pos.copy(this.center);
    parentGroup.add(this.root);

    this.modelPivot = new THREE.Group();
    this.modelPivot.position.y = 3.0;
    this.root.add(this.modelPivot);

    this.fxGroup = new THREE.Group();
    parentGroup.add(this.fxGroup);

    // Properti kontrak target CombatSys (kompatibel penuh dengan semua 7 senjata & Co-Op 2P!)
    this.alive = true;
    this.radius = 2.65;
    this.height = 5.6;
    this.facing = 0;
    this.slowT = 0;
    this.flashT = 0;
    this.time = Math.random() * 10;

    this.gen = 1;
    this.maxHp = 2400;
    this.hp = 2400;
    this.dmg = 24;
    this.phase = 1;

    this.engaged = false;
    this.leashTimer = 0;
    this.respawnT = 0;
    this.respawnAt = 0;
    this._lastRespawnSec = -1;
    this._playersBuf = [];

    this.state = 'idle'; // idle | chase | breath | lightning | dive | spiral
    this.stateT = 0;
    this.attackCd = 1.6;
    this.lastAttack = '';
    this.targetPos = new THREE.Vector3();
    this._diveStart = new THREE.Vector3();
    this._lightningSpots = [];
    this._telegraphs = [];

    this.bones = [];
    this.bodyMats = [];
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
    this.maxHp = Math.round(2400 * mult);
    this.hp = this.maxHp;
    this.dmg = Math.round(24 * mult);
    this.name = `${this.baseName} (GEN ${this.gen})`;
  }

  _buildFallback() {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: this.scaleColor,
      emissive: this.emissiveColor,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.3
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 7.5, 8, 16), mat);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    this.modelPivot.add(g);
    this.fallbackMesh = g;
  }

  _buildStatusLabel() {
    this.statusLabel = makeLabelSprite(
      [this.baseName, 'ARENA PERTARUNGAN NAGA', 'Mendekat untuk Memicu Pertarungan!'],
      { accent: this.accentCss, titleColor: this.accentCss, lineHeight: 0.46 }
    );
    this.statusLabel.position.set(this.center.x, this.deckY + 7.2, this.center.z);
    this.parentGroup.add(this.statusLabel);
  }

  _loadModel() {
    const loader = new GLTFLoader();
    loader.load(
      'assets/chinese_dragon.glb',
      (gltf) => {
        if (!this.modelPivot || !this.modelPivot.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        const foundBones = [];
        const bodyMats = [];
        model.traverse((obj) => {
          if (obj.isBone && /^Spine_\d+$/.test(obj.name)) {
            const idx = parseInt(obj.name.slice(6), 10);
            foundBones[idx] = obj;
          }
          if (obj.isMesh || obj.isSkinnedMesh) {
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mt of mats) {
              if (!mt) continue;
              mt.side = THREE.DoubleSide;
              if (mt.name === 'DragonScales') {
                mt.color.setHex(this.scaleColor);
                mt.emissive.setHex(this.emissiveColor);
                mt.emissiveIntensity = 0.32;
                mt.roughness = 0.36;
                mt.metalness = 0.34;
                bodyMats.push(mt);
              } else if (mt.name === 'DragonEyes') {
                mt.emissive.setHex(this.accentHex);
                mt.emissiveIntensity = 1.65;
              }
              mt.needsUpdate = true;
            }
          }
        });

        model.scale.setScalar(this.dragonLength);
        this.bones = foundBones.filter(Boolean);
        this.bodyMats = bodyMats;

        if (this.fallbackMesh) {
          this.modelPivot.remove(this.fallbackMesh);
          disposeTree(this.fallbackMesh);
          this.fallbackMesh = null;
        }
        this.modelPivot.add(model);
      },
      undefined,
      (err) => {
        console.warn('[ChineseDragon] Gagal memuat assets/chinese_dragon.glb:', err);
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
    this.attackCd = 1.25;
    if (this.statusLabel) this.statusLabel.visible = false;

    this.game.audio.bossRoar();
    if (this.game.audio.warHorn) this.game.audio.warHorn(0.06);
    this.game.audio.bossPortal();
    this.game.audio.setMusic('special_boss');
    this.game.camRig.shake(0.58);
    this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.15, this.pos.z), 14, this.accentHex, 0.55);
    this.game.combat.spawnBurst(new THREE.Vector3(this.pos.x, this.pos.y + 3.0, this.pos.z), this.accentHex, 28, 10, 1.0, 6);
    this.game.ui.showBossBar(this.name);
    this.game.ui.toast(`${this.baseName} BANGKIT! Mode Bertarung Aktif — Kalahkan Naga untuk Loot Epik!`, 3600);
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
    this.modelPivot.position.y = 3.0;
    if (this.statusLabel && this.alive) {
      this.statusLabel.visible = true;
      setLabelSprite(
        this.statusLabel,
        [this.baseName, 'ARENA PERTARUNGAN NAGA', 'Mendekat untuk Memicu Pertarungan!'],
        { accent: this.accentCss, titleColor: this.accentCss, lineHeight: 0.46 }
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

    const dmg = Math.max(1, Math.round(amount * (this.phase >= 2 ? 0.88 : 1.0)));
    this.hp = Math.max(0, this.hp - dmg);
    this.flashT = 0.12;

    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      this.game.audio.bossRoar();
      this.game.audio.thunder(0.08);
      this.game.camRig.shake(0.65);
      this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.2, this.pos.z), 15, this.beamColor, 0.5);
      this.game.ui.el['boss-name'].textContent = `${this.baseName} [MURKA FASE 2!]`;
      this.game.ui.toast(`${this.baseName} MENGAMUK! Kecepatan & serangan badai naga meningkat!`, 3000);
    }

    if (this.hp <= 0) {
      this._onDefeated();
    }
    return dmg;
  }

  _onDefeated() {
    this.alive = false;
    this.engaged = false;
    this.state = 'dead';
    this.respawnT = 90;
    this.respawnAt = Date.now() + 90000;
    this._lastRespawnSec = -1;
    this._clearTelegraphs();
    this.root.visible = false;

    const deathPos = new THREE.Vector3(this.pos.x, this.pos.y + 2.8, this.pos.z);
    this.game.combat.spawnBurst(deathPos, this.accentHex, 42, 13, 1.35, 7);
    this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.2, this.pos.z), 18, this.accentHex, 0.75);
    this.game.audio.victory();
    this.game.audio.explosion(false);
    this.game.combat.spawnTimeframeExplosion(this.pos, 8.2, { isNuke: true });
    this.game.camRig.shake(0.85);

    const otherActive = this.game.hub && this.game.hub.hasActiveDragonFight && this.game.hub.hasActiveDragonFight(this);
    if (!otherActive) {
      this.game.ui.hideBossBar();
      if (this.game.mode === 'hub') this.game.audio.setMusic('hub');
    }

    // Hadiah Epik/Legendaris!
    const d = this.game.data;
    const gen = this.gen;
    const cudaGain = 1200 * gen;
    const scrapGain = 350 * gen;
    d.bossRewardAt = d.bossRewardAt || {};
    const nowMs = Date.now();
    const readyAt = d.bossRewardAt[this.id] || 0;
    const fullReward = readyAt <= nowMs;
    const cudaPaid = fullReward ? cudaGain : Math.round(cudaGain * 0.1);
    const scrapPaid = fullReward ? scrapGain : Math.round(scrapGain * 0.2);
    const crystalGain = fullReward ? 1 : 0;
    if (fullReward) d.bossRewardAt[this.id] = nowMs + DRAGON_REWARD_COOLDOWN_MS;
    d.cuda += cudaPaid;
    d.scrap += scrapPaid;
    d.stats.bossKills = (d.stats.bossKills || 0) + 1;
    if (crystalGain > 0) {
      if (this.game.awardSkinCrystal) this.game.awardSkinCrystal(crystalGain);
      else d.crystals = (d.crystals || 0) + crystalGain;
    }
    const cdNote = fullReward ? '' : ` \u2022 Hadiah penuh lagi dalam ${fmtCooldown(readyAt - nowMs)}`;

    let gearText = '';
    if (d.inventory.length < 24) {
      const rarity = fullReward ? (Math.random() < 0.3 ? 'legendary' : 'epic') : 'rare';
      const it = generateEquipment(gen, rarity, d.nextItemId++);
      d.inventory.push(it);
      gearText = ` • Drop ${RARITIES[it.rarity].name}: ${it.name}!`;
    }
    SaveSystem.save(d);

    this.game.ui.popup({
      kicker: 'NAGA ARENA PULAU DIKALAHKAN!',
      title: `+${formatNum(cudaPaid)} CUDA \u2022 +${formatNum(scrapPaid)} Scrap${crystalGain > 0 ? ' \u2022 +1 \uD83D\uDC8E Kristal' : ''}`,
      sub: `${this.baseName} tumbang!${gearText} (Bangkit lagi dalam 90 detik)${cdNote}`,
      color: this.accentCss,
      big: true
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

  _addCircleTelegraph(pos, radius, color = 0xff2a1e) {
    const g = new THREE.Group();
    g.position.set(pos.x, this.deckY + 0.08, pos.z);
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
    );
    fill.rotation.x = -Math.PI / 2;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.2, radius - 0.25), radius, 32),
      new THREE.MeshBasicMaterial({ color: this.accentHex, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(fill, ring);
    this.fxGroup.add(g);
    this._telegraphs.push(g);
    return g;
  }

  _animateSpine(dt) {
    if (!this.bones.length) return;
    const t = this.time;
    const spd = this.engaged ? (this.phase >= 2 ? 7.2 : 5.4) : 2.8;
    const ampY = this.engaged ? (this.state === 'dive' ? 0.14 : 0.26) : 0.19;
    const ampX = this.engaged ? 0.14 : 0.09;
    for (let i = 1; i < this.bones.length; i++) {
      const b = this.bones[i];
      const wave = t * spd - i * 0.62;
      b.rotation.y = Math.sin(wave) * ampY;
      b.rotation.x = Math.cos(wave * 0.85) * ampX;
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

    // Status mati -> hitung mundur respawn di arena pulau
    if (!this.alive) {
      this.respawnT = Math.max(0, (this.respawnAt - Date.now()) / 1000);
      const sec = Math.ceil(this.respawnT);
      if (this.statusLabel && sec !== this._lastRespawnSec) {
        this._lastRespawnSec = sec;
        setLabelSprite(
          this.statusLabel,
          [this.baseName, 'DIKALAHKAN \u2713', `Bangkit kembali dalam ${sec} detik`],
          { accent: '#22c55e', titleColor: '#15803d', lineHeight: 0.42 }
        );
      }
      if (this.respawnT <= 0) {
        this.alive = true;
        this.engaged = false;
        this.state = 'idle';
        this.pos.copy(this.center);
        this.modelPivot.position.y = 3.0;
        this.root.visible = true;
        this._syncStatsForGen();
        if (this.statusLabel) {
          this.statusLabel.visible = true;
          setLabelSprite(
            this.statusLabel,
            [this.baseName, 'ARENA PERTARUNGAN NAGA', 'Mendekat untuk Memicu Pertarungan!'],
            { accent: this.accentCss, titleColor: this.accentCss, lineHeight: 0.46 }
          );
        }
      }
      return;
    }

    // Kilat hit flash pada sisik naga
    if (this.flashT > 0) {
      this.flashT -= dt;
      for (let i = 0; i < this.bodyMats.length; i++) {
        this.bodyMats[i].emissive.setHex(0xffffff);
        this.bodyMats[i].emissiveIntensity = 1.4;
      }
    } else {
      for (let i = 0; i < this.bodyMats.length; i++) {
        this.bodyMats[i].emissive.setHex(this.emissiveColor);
        this.bodyMats[i].emissiveIntensity = this.engaged ? (0.45 + Math.sin(this.time * 6) * 0.14) : 0.28;
      }
    }

    // Distance culling saat pemain jauh di daratan utama (>115m): hemat ~50K segitiga SkinnedMesh/frame!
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
      const vis = nearSq <= DRAGON_CULL_DIST_SQ;
      this.root.visible = vis;
      if (this.statusLabel) this.statusLabel.visible = vis;
      if (!vis) return;
    }

    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    this._animateSpine(dt);

    // ---------- MODE IDLE (MENUNGGU DI ARENA PULAU -> OTOMATIS BERTARUNG SAAT PEMAIN MENDEKAT!) ----------
    if (!this.engaged) {
      const orbAng = this.time * 0.65;
      this.pos.set(
        this.center.x + Math.cos(orbAng) * 5.2,
        this.deckY,
        this.center.z + Math.sin(orbAng) * 5.2
      );
      this.facing = Math.atan2(-Math.sin(orbAng), Math.cos(orbAng));
      this.root.rotation.y = this.facing;
      this.modelPivot.position.y = 3.4 + Math.sin(this.time * 2.2) * 0.55;

      // Cek kedekatan pemain (P1 atau P2) -> langsung masuk mode bertarung!
      for (let i = 0; i < players.length; i++) {
        const pl = players[i];
        const dCenter = Math.hypot(pl.pos.x - this.center.x, pl.pos.z - this.center.z);
        const dDragon = Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z);
        if ((dCenter <= this.aggroRadius || dDragon <= this.aggroRadius) && pl.pos.y >= this.deckY - 1.2) {
          this._engage();
          break;
        }
      }
      return;
    }

    // ---------- MODE BERTARUNG AKTIF ----------
    this.game.ui.updateBossBar(dt, this.hp / this.maxHp);

    // Cek leash jika semua pemain menjauh dari pulau (berenang / terbang kabur)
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
    const p2Mul = this.phase >= 2 ? 0.76 : 1.0;

    if (this.state === 'chase') {
      const diff = Math.atan2(Math.sin(toAng - this.facing), Math.cos(toAng - this.facing));
      this.facing += diff * Math.min(1, dt * 5.2);
      this.root.rotation.y = this.facing;
      this.modelPivot.position.y = 2.65 + Math.sin(this.time * 4.0) * 0.42;

      const spd = (this.phase >= 2 ? 9.2 : 7.0) * slowMul;
      if (dist > 6.5) {
        this.pos.x += (dx / dist) * spd * dt;
        this.pos.z += (dz / dist) * spd * dt;
      } else {
        // Mengitari pemain sambil mengancam
        this.pos.x += (-dz / dist) * spd * 0.72 * dt;
        this.pos.z += (dx / dist) * spd * 0.72 * dt;
      }
      this._clampToArena();

      this.attackCd -= dt;
      if (this.attackCd <= 0) {
        this._pickAttack(target);
      }
      return;
    }

    // 1. SEMBURAN BOLA API / ENERGI NAGA (5 proyektil kipas!)
    if (this.state === 'breath') {
      this.stateT -= dt;
      this.facing = toAng;
      this.root.rotation.y = this.facing;
      this.modelPivot.position.y = 3.2 + Math.sin(this.time * 12) * 0.25;
      if (this.stateT <= 0) {
        this.game.audio.bossRoar();
        const origin = new THREE.Vector3(
          this.pos.x + Math.sin(this.facing) * 4.5,
          this.pos.y + 2.8,
          this.pos.z + Math.cos(this.facing) * 4.5
        );
        const spread = this.phase >= 2 ? [-0.42, -0.21, 0, 0.21, 0.42] : [-0.32, -0.16, 0, 0.16, 0.32];
        for (const off of spread) {
          const dir = new THREE.Vector3(Math.sin(this.facing + off), -0.12, Math.cos(this.facing + off)).normalize();
          this.game.combat.spawnProjectile({
            pos: origin.clone(),
            dir,
            speed: this.phase >= 2 ? 24 : 20,
            damage: this.dmg,
            fromPlayer: false,
            color: this.beamColor,
            radius: 0.52,
            scaleX: 1.35,
            scaleY: 1.35,
            scaleZ: 1.6,
            life: 2.4
          });
        }
        this.state = 'chase';
        this.attackCd = 1.65 * p2Mul;
      }
      return;
    }

    // 2. SAMBARAN PETIR LANGIT NAGA (3 titik telegraf!)
    if (this.state === 'lightning') {
      this.stateT -= dt;
      this.modelPivot.position.y = 4.6 + Math.sin(this.time * 10) * 0.3;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.thunder(0);
        this.game.camRig.shake(0.5);
        for (const sp of this._lightningSpots) {
          const top = new THREE.Vector3(sp.x, this.deckY + 24, sp.z);
          const bot = new THREE.Vector3(sp.x, this.deckY + 0.1, sp.z);
          this.game.combat.spawnBeam(top, bot, this.accentHex, 0.45, 0.42);
          this.game.combat.spawnShockwave(bot, 4.2, this.accentHex, 0.4);
          this.game.combat.spawnBurst(bot.clone().add(new THREE.Vector3(0, 0.6, 0)), this.beamColor, 14, 8, 0.7, 5);
          for (const pl of players) {
            if (Math.hypot(pl.pos.x - sp.x, pl.pos.z - sp.z) <= 4.0) {
              this._damagePlayer(pl, Math.round(this.dmg * 1.2), bot);
            }
          }
        }
        this._lightningSpots.length = 0;
        this.state = 'chase';
        this.attackCd = 1.85 * p2Mul;
      }
      return;
    }

    // 3. TERJANGAN TUKIK NAGA (DIVE SLAM!)
    if (this.state === 'dive') {
      this.stateT -= dt;
      const dur = 0.9;
      const u = 1 - Math.max(0, this.stateT / dur);
      this.pos.x = this._diveStart.x + (this.targetPos.x - this._diveStart.x) * u;
      this.pos.z = this._diveStart.z + (this.targetPos.z - this._diveStart.z) * u;
      this.modelPivot.position.y = 2.4 + Math.sin(u * Math.PI) * 6.5;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this._clampToArena();
        this.modelPivot.position.y = 2.4;
        this.game.audio.explosion(false);
        this.game.camRig.shake(0.68);
        const hitP = new THREE.Vector3(this.pos.x, this.deckY + 0.15, this.pos.z);
        this.game.combat.spawnTimeframeExplosion(hitP, 5.4);
        this.game.combat.spawnShockwave(hitP, 5.8, this.beamColor, 0.45);
        this.game.combat.spawnBurst(hitP.clone().add(new THREE.Vector3(0, 0.8, 0)), this.accentHex, 22, 10, 0.85, 6);
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) <= 5.5) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.35), hitP);
          }
        }
        this.state = 'chase';
        this.attackCd = 1.75 * p2Mul;
      }
      return;
    }

    // 4. PUSARAN MUTIARA NAGA (8 proyektil 360° — Fase 2!)
    if (this.state === 'spiral') {
      this.stateT -= dt;
      this.facing += dt * 7.5;
      this.root.rotation.y = this.facing;
      this.modelPivot.position.y = 3.2;
      if (this.stateT <= 0) {
        this.game.audio.enemyShoot();
        this.game.combat.spawnShockwave(new THREE.Vector3(this.pos.x, this.deckY + 0.2, this.pos.z), 7.5, this.accentHex, 0.4);
        const origin = new THREE.Vector3(this.pos.x, this.pos.y + 2.4, this.pos.z);
        for (let k = 0; k < 8; k++) {
          const a = this.facing + (k / 8) * Math.PI * 2;
          const dir = new THREE.Vector3(Math.sin(a), -0.08, Math.cos(a)).normalize();
          this.game.combat.spawnProjectile({
            pos: origin.clone(),
            dir,
            speed: 19,
            damage: Math.round(this.dmg * 0.9),
            fromPlayer: false,
            color: k % 2 === 0 ? this.beamColor : this.accentHex,
            radius: 0.48,
            scaleX: 1.2,
            scaleY: 1.2,
            scaleZ: 1.3,
            life: 2.5
          });
        }
        this.state = 'chase';
        this.attackCd = 1.5;
      }
    }
  }

  _pickAttack(target) {
    const pool = ['breath', 'lightning', 'dive'];
    if (this.phase >= 2) pool.push('spiral', 'dive');
    let choice = pool[Math.floor(Math.random() * pool.length)];
    if (choice === this.lastAttack && pool.length > 1) {
      choice = pool[(pool.indexOf(choice) + 1) % pool.length];
    }
    this.lastAttack = choice;

    if (choice === 'breath') {
      this.state = 'breath';
      this.stateT = 0.62;
      this.game.audio.telegraph();
    } else if (choice === 'lightning') {
      this.state = 'lightning';
      this.stateT = 0.92;
      this._lightningSpots = [
        new THREE.Vector3(target.pos.x, this.deckY, target.pos.z)
      ];
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 4.2 + Math.random() * 4.5;
        this._lightningSpots.push(new THREE.Vector3(target.pos.x + Math.cos(a) * r, this.deckY, target.pos.z + Math.sin(a) * r));
      }
      for (const sp of this._lightningSpots) this._addCircleTelegraph(sp, 4.0, this.beamColor);
      this.game.audio.telegraph();
    } else if (choice === 'dive') {
      this.state = 'dive';
      this.stateT = 0.9;
      this._diveStart.copy(this.pos);
      this.targetPos.set(target.pos.x, this.deckY, target.pos.z);
      this.facing = Math.atan2(this.targetPos.x - this.pos.x, this.targetPos.z - this.pos.z);
      this.root.rotation.y = this.facing;
      this._addCircleTelegraph(this.targetPos, 5.5, 0xff1e2e);
      this.game.audio.telegraph();
    } else {
      this.state = 'spiral';
      this.stateT = 0.68;
      this.game.audio.telegraph();
    }
  }

  dispose() {
    this._clearTelegraphs();
    if (this.statusLabel && this.statusLabel.parent) {
      this.statusLabel.parent.remove(this.statusLabel);
      disposeTree(this.statusLabel);
    }
    if (this.fxGroup.parent) this.fxGroup.parent.remove(this.fxGroup);
    if (this.root.parent) this.root.parent.remove(this.root);
    disposeTree(this.root);
  }
}
