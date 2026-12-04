// blackdragon.js — Special Boss Naga Hitam 3D (assets/black_dragon.fbx) di Pulau Naga Hitam Open-World!
// Menggantikan model dekorasi statis menjadi Special Boss interaktif lengkap dengan Boss HUD, AI 3 serangan,
// backsound Triple-A ('special_boss'), reward anti-farming 3 jam, & distance culling 60 FPS.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GEN_MULT, RARITIES, generateEquipment, formatNum } from './items.js';
import { makeLabelSprite, setLabelSprite } from './world.js';
import { disposeTree } from './player.js';
import { SaveSystem } from './save.js';

export const BLACK_DRAGON_COOLDOWN_MS = 3 * 60 * 60 * 1000;
const BLACK_DRAGON_CULL_DIST_SQ = 135 * 135;

function fmtCd(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}j ${String(m).padStart(2, '0')}m` : `${m}m ${String(s % 60).padStart(2, '0')}d`;
}

export class OpenWorldBlackDragon {
  constructor(game, parentGroup, opts = {}) {
    this.game = game;
    this.parentGroup = parentGroup;
    this.id = opts.id || 'black_dragon_boss';
    this.baseName = opts.name || 'OBSIDIAN REX \u2022 BLACK DRAGON';
    this.center = new THREE.Vector3(opts.cx || 0, opts.deckY || 1.69, opts.cz || 0);
    this.deckY = opts.deckY || 1.69;
    this.arenaRadius = opts.arenaRadius || 24.0;
    this.aggroRadius = opts.aggroRadius || 23.0;
    this.leashRadius = opts.leashRadius || 52.0;

    this.root = new THREE.Group();
    this.root.name = 'openworld_black_dragon_' + this.id;
    this.pos = this.root.position;
    this.pos.copy(this.center);
    parentGroup.add(this.root);

    this.modelPivot = new THREE.Group();
    this.root.add(this.modelPivot);

    this.fxGroup = new THREE.Group();
    parentGroup.add(this.fxGroup);

    // Properti kontrak CombatSys (100% kompatibel 7 senjata & Co-Op 2P)
    this.alive = true;
    this.radius = 4.2;
    this.height = 9.5;
    this.facing = 0;
    this.slowT = 0;
    this.flashT = 0;
    this.time = 0;

    this.gen = 1;
    this.maxHp = 3200;
    this.hp = 3200;
    this.dmg = 28;
    this.phase = 1;

    this.engaged = false;
    this.leashTimer = 0;
    this.respawnT = 0;
    this.respawnAt = 0;
    this._lastRespawnSec = -1;
    this._playersBuf = [];
    this._hitCd = 0;

    this.state = 'idle'; // idle | stalk | fire_breath | wing_gust | tail_slam
    this.stateT = 0;
    this.attackCd = 1.8;
    this.lastAttack = '';
    this._slamSpots = [];
    this._telegraphs = [];
    this._breathMesh = null;
    this._breathDamagedAt = 0;
    this._wingDamaged = false;
    this._slamDamaged = false;

    this.mixer = null;
    this.bodyMats = [];
    this.fallbackMesh = null;
    this._anisotropy = opts.anisotropy || 4;

    this._buildFallback();
    this._buildStatusLabel();
    this._loadModel();
    this._syncStatsForGen();
  }

  _syncStatsForGen() {
    const gen = (this.game && this.game.data && this.game.data.activeGen) || 1;
    this.gen = Math.max(1, gen);
    const mult = GEN_MULT[this.gen] || 1;
    this.maxHp = Math.round(3200 * mult);
    this.hp = this.maxHp;
    this.dmg = Math.round(28 * mult);
    this.name = `${this.baseName} (GEN ${this.gen})`;
  }

  _buildFallback() {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1e1b24,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.35
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.6, 8.0, 8, 16), mat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 3.8;
    g.add(body);
    this.modelPivot.add(g);
    this.fallbackMesh = g;
  }

  _buildStatusLabel() {
    this.statusLabel = makeLabelSprite(
      ['SPECIAL BOSS \u2022 BLACK DRAGON', 'OBSIDIAN REX', 'Dekati atau serang untuk mulai bertarung!'],
      { accent: '#ef4444', titleColor: '#dc2626', lineHeight: 0.5 }
    );
    this.statusLabel.position.set(0, 14.5, 0);
    this.root.add(this.statusLabel);
  }

  _loadModel() {
    const mgr = new THREE.LoadingManager();
    const blankImg = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    mgr.setURLModifier((url) => {
      const u = String(url || '');
      if (/Dragon_Bump_Col/i.test(u)) return 'assets/dragon_albedo.jpg';
      if (/Dragon_Nor_mirror/i.test(u)) return 'assets/dragon_normal.jpg';
      if (/Floor_/i.test(u)) return blankImg;
      return u;
    });

    const tLoader = new THREE.TextureLoader();
    const dragonAlbedo = tLoader.load('assets/dragon_albedo.jpg');
    dragonAlbedo.colorSpace = THREE.SRGBColorSpace;
    dragonAlbedo.anisotropy = this._anisotropy;
    const dragonNormal = tLoader.load('assets/dragon_normal.jpg');
    dragonNormal.anisotropy = this._anisotropy;

    const fbxLoader = new FBXLoader(mgr);
    fbxLoader.load(
      'assets/black_dragon.fbx',
      (fbx) => {
        if (!this.modelPivot || !this.root.parent) {
          disposeTree(fbx);
          return;
        }
        const toRemove = [];
        fbx.traverse((obj) => {
          if (obj.isMesh || obj.isSkinnedMesh) {
            const nm = (obj.name || '').toLowerCase();
            const mtName = obj.material && obj.material.name ? obj.material.name.toLowerCase() : '';
            if (nm === 'plane' || mtName.includes('floor')) {
              toRemove.push(obj);
              return;
            }
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            const upgraded = mats.map(() => {
              const mt = new THREE.MeshStandardMaterial({
                map: dragonAlbedo,
                normalMap: dragonNormal,
                normalScale: new THREE.Vector2(1.15, 1.15),
                color: 0xdad6e2,
                emissive: 0x3a0c0c,
                emissiveIntensity: 0.3,
                roughness: 0.42,
                metalness: 0.28,
                side: THREE.DoubleSide
              });
              this.bodyMats.push(mt);
              return mt;
            });
            obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
          }
        });
        for (const rm of toRemove) {
          if (rm.parent) rm.parent.remove(rm);
          if (rm.geometry) rm.geometry.dispose();
        }

        fbx.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(fbx);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const sc = 24.0 / maxDim;
        fbx.scale.setScalar(sc);
        fbx.position.set(-center.x * sc, -box.min.y * sc, -center.z * sc);

        if (this.fallbackMesh && this.fallbackMesh.parent) {
          this.fallbackMesh.parent.remove(this.fallbackMesh);
          disposeTree(this.fallbackMesh);
          this.fallbackMesh = null;
        }
        this.modelPivot.add(fbx);

        if (fbx.animations && fbx.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(fbx);
          const action = mixer.clipAction(fbx.animations[0]);
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.play();
          this.mixer = mixer;
        }
      },
      undefined,
      (err) => {
        console.warn('[BlackDragonBoss] Gagal memuat assets/black_dragon.fbx:', err);
      }
    );
  }

  _collectPlayers() {
    const out = this._playersBuf;
    out.length = 0;
    const g = this.game;
    if (!g) return out;
    if (g.player && g.player.hp > 0 && !(g.hub && g.hub.heli && g.hub.heli.active)) {
      out.push(g.player);
    }
    if (g.coop && g.coop.active && g.player2 && g.player2.hp > 0) {
      out.push(g.player2);
    }
    return out;
  }

  _nearestPlayer(players) {
    let best = null;
    let bestD2 = Infinity;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const dx = p.pos.x - this.pos.x;
      const dz = p.pos.z - this.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = p; }
    }
    return { player: best, dist: Math.sqrt(bestD2) };
  }

  _engage() {
    if (this.engaged || !this.alive) return;
    this.engaged = true;
    this.leashTimer = 0;
    this.state = 'stalk';
    this.stateT = 0;
    this.attackCd = 1.4;
    if (this.statusLabel) this.statusLabel.visible = false;
    this._syncStatsForGen();
    this.game.ui.showBoss(this.name, this.hp, this.maxHp);
    this.game.audio.bossPortal();
    this.game.audio.setMusic('special_boss');
    this.game.ui.popup({
      kicker: 'SPECIAL BOSS PULAU NAGA HITAM',
      title: 'OBSIDIAN REX \u2022 BLACK DRAGON',
      sub: 'Hindari Semburan Api, Gelombang Sayap, & Meteor Obsidian! Hadiah: +2 \uD83D\uDC8E + Gear Epic/Legendaris!',
      color: '#ef4444',
      big: true,
      ms: 3600
    });
  }

  disengage(restoreHubMusic = true) {
    if (!this.engaged) return;
    this.engaged = false;
    this.state = 'idle';
    this.stateT = 0;
    this.leashTimer = 0;
    this._clearFX();
    this.hp = this.maxHp;
    this.phase = 1;
    if (this.mixer) this.mixer.timeScale = 1.0;
    if (this.statusLabel && this.alive) this.statusLabel.visible = true;
    if (this.game && this.game.ui) this.game.ui.hideBoss();
    if (restoreHubMusic && this.game && this.game.mode === 'hub') {
      const otherBoss = this.game.hub && this.game.hub.hasActiveDragonBoss && this.game.hub.hasActiveDragonBoss();
      if (!otherBoss) this.game.audio.setMusic('hub');
    }
  }

  _clearFX() {
    for (let i = 0; i < this._telegraphs.length; i++) {
      const m = this._telegraphs[i];
      if (m && m.parent) m.parent.remove(m);
      if (m) disposeTree(m);
    }
    this._telegraphs.length = 0;
    if (this._breathMesh) {
      if (this._breathMesh.parent) this._breathMesh.parent.remove(this._breathMesh);
      disposeTree(this._breathMesh);
      this._breathMesh = null;
    }
    this._slamSpots.length = 0;
  }

  takeDamage(amount, hitPos, isCrit = false, attacker = null) {
    if (!this.alive) return;
    if (!this.engaged) this._engage();
    const dmg = Math.max(1, Math.round(amount));
    this.hp = Math.max(0, this.hp - dmg);
    this.flashT = 0.14;
    this.game.ui.showBoss(this.name, this.hp, this.maxHp);
    if (this.hp <= this.maxHp * 0.5 && this.phase === 1) {
      this.phase = 2;
      if (this.mixer) this.mixer.timeScale = 1.42;
      this.game.ui.toast('OBSIDIAN REX AMUK FASE 2! Serangan api lebih cepat & ganas!');
      if (this.game.camRig) this.game.camRig.shake = Math.max(this.game.camRig.shake, 0.45);
    }
    if (this.hp <= 0) {
      this._onDefeated();
    }
  }

  _onDefeated() {
    this.alive = false;
    this.engaged = false;
    this.state = 'idle';
    this._clearFX();
    this.modelPivot.visible = false;
    if (this.game.ui) this.game.ui.hideBoss();
    if (this.game.camRig) this.game.camRig.shake = Math.max(this.game.camRig.shake, 0.7);
    if (this.game.audio) {
      this.game.audio.victory();
      const otherBoss = this.game.hub && this.game.hub.hasActiveDragonBoss && this.game.hub.hasActiveDragonBoss();
      if (this.game.mode === 'hub' && !otherBoss) this.game.audio.setMusic('hub');
    }

    const d = this.game.data;
    const mult = GEN_MULT[this.gen] || 1;
    if (!d.openWorldBossCooldowns) d.openWorldBossCooldowns = {};
    const now = Date.now();
    const nextRewardAt = d.openWorldBossCooldowns[this.id] || 0;

    if (now >= nextRewardAt) {
      d.openWorldBossCooldowns[this.id] = now + BLACK_DRAGON_COOLDOWN_MS;
      const bonusCuda = Math.round(2200 * mult);
      const crystals = 2;
      d.scrap = (d.scrap || 0) + bonusCuda;
      d.skinCrystals = (d.skinCrystals || 0) + crystals;
      const rar = Math.random() < 0.45 ? 'legendary' : 'epic';
      const gear = generateEquipment(this.gen, rar);
      let gearText = '';
      if (d.inventory.length < 28) {
        d.inventory.push(gear);
        gearText = ` • ${gear.name}`;
      } else {
        d.scrap += Math.round(500 * mult);
        gearText = ' • Tas Penuh (+Bonus CUDA)';
      }
      SaveSystem.saveSoon(d);
      this.game.ui.updateHud(this.game);
      this.game.ui.popup({
        kicker: 'SPECIAL BOSS DIKALAHKAN!',
        title: 'OBSIDIAN REX TUMBANG!',
        sub: `+${crystals} \uD83D\uDC8E Kristal Skin • +${formatNum(bonusCuda)} CUDA${gearText}`,
        color: '#f59e0b',
        big: true,
        ms: 4600
      });
    } else {
      const rem = fmtCd(nextRewardAt - now);
      const smallCuda = Math.round(350 * mult);
      d.scrap = (d.scrap || 0) + smallCuda;
      SaveSystem.saveSoon(d);
      this.game.ui.updateHud(this.game);
      this.game.ui.toast(`Black Dragon dikalahkan! +${formatNum(smallCuda)} CUDA (Hadiah penuh cooldown ${rem})`);
    }

    this.respawnAt = Date.now() + 110 * 1000;
    this.respawnT = 110;
    this._lastRespawnSec = -1;
    if (this.statusLabel) this.statusLabel.visible = true;
  }

  _damagePlayer(p, dmg, kb = 0) {
    if (!p || p.hp <= 0) return;
    if (p === this.game.player) {
      this.game.damagePlayer(dmg, this.pos, kb);
    } else if (this.game.damagePlayer2) {
      this.game.damagePlayer2(dmg, this.pos, kb);
    }
  }

  _spawnRingTelegraph(x, y, z, r, color = 0xef4444) {
    const geo = new THREE.RingGeometry(Math.max(0.2, r - 0.55), r, 32);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y + 0.14, z);
    this.fxGroup.add(m);
    this._telegraphs.push(m);
    return m;
  }

  _startAttack(target, players) {
    const choices = ['fire_breath', 'wing_gust', 'tail_slam'].filter((c) => c !== this.lastAttack);
    const pick = choices[Math.floor(Math.random() * choices.length)];
    this.lastAttack = pick;
    this.state = pick;
    this.stateT = 0;
    this._clearFX();

    if (pick === 'fire_breath') {
      this._breathDamagedAt = 0;
      const coneGeo = new THREE.ConeGeometry(4.2, 18.0, 18, 1, true);
      coneGeo.translate(0, -9.0, 0);
      coneGeo.rotateX(-Math.PI / 2);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xff4500,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(this.pos.x, this.pos.y + 3.6, this.pos.z);
      cone.rotation.y = this.facing;
      this.fxGroup.add(cone);
      this._breathMesh = cone;
    } else if (pick === 'wing_gust') {
      this._wingDamaged = false;
      this._spawnRingTelegraph(this.pos.x, this.deckY - 1.35, this.pos.z, 17.5, 0xf97316);
    } else if (pick === 'tail_slam') {
      this._slamDamaged = false;
      this._slamSpots.length = 0;
      const count = this.phase === 2 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const ref = players[i % players.length] || target;
        const ox = i === 0 ? 0 : (Math.random() - 0.5) * 11;
        const oz = i === 0 ? 0 : (Math.random() - 0.5) * 11;
        const sx = ref.pos.x + ox;
        const sz = ref.pos.z + oz;
        this._slamSpots.push({ x: sx, z: sz, r: 4.4 });
        this._spawnRingTelegraph(sx, this.deckY - 1.35, sz, 4.4, 0xdc2626);
      }
    }
  }

  update(dt) {
    this.time += dt;

    // Distance culling >135m saat tidak engaged agar 60 FPS di seluruh Hub
    const p1 = this.game && this.game.player ? this.game.player.pos : null;
    if (p1 && !this.engaged) {
      const dx = p1.x - this.center.x;
      const dz = p1.z - this.center.z;
      const near = (dx * dx + dz * dz) <= BLACK_DRAGON_CULL_DIST_SQ;
      this.root.visible = near;
      this.fxGroup.visible = near;
      if (!near) return;
    } else {
      this.root.visible = true;
      this.fxGroup.visible = true;
    }

    // Respawn wall-clock
    if (!this.alive) {
      const remMs = Math.max(0, this.respawnAt - Date.now());
      const sec = Math.ceil(remMs / 1000);
      if (sec !== this._lastRespawnSec && this.statusLabel) {
        this._lastRespawnSec = sec;
        setLabelSprite(
          this.statusLabel,
          ['SPECIAL BOSS \u2022 BLACK DRAGON', 'OBSIDIAN REX DIKALAHKAN', `Respawn dalam ${sec} detik...`],
          { accent: '#f59e0b', titleColor: '#b45309', lineHeight: 0.5 }
        );
      }
      if (remMs <= 0) {
        this.alive = true;
        this.modelPivot.visible = true;
        this._syncStatsForGen();
        this.phase = 1;
        if (this.mixer) this.mixer.timeScale = 1.0;
        if (this.statusLabel) {
          setLabelSprite(
            this.statusLabel,
            ['SPECIAL BOSS \u2022 BLACK DRAGON', 'OBSIDIAN REX', 'Dekati atau serang untuk mulai bertarung!'],
            { accent: '#ef4444', titleColor: '#dc2626', lineHeight: 0.5 }
          );
          this.statusLabel.visible = true;
        }
      }
      return;
    }

    // Update animasi skeletal FBX
    if (this.mixer) this.mixer.update(dt);

    // Hit flash emissive
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt);
      const ei = this.flashT > 0 ? 1.45 : (this.phase === 2 ? 0.58 : 0.30);
      const ec = this.flashT > 0 ? 0xff4422 : (this.phase === 2 ? 0x991b1b : 0x3a0c0c);
      for (let i = 0; i < this.bodyMats.length; i++) {
        this.bodyMats[i].emissive.setHex(ec);
        this.bodyMats[i].emissiveIntensity = ei;
      }
    }

    const players = this._collectPlayers();
    const { player: target, dist } = this._nearestPlayer(players);

    if (!this.engaged) {
      // Idle megah di atas podium obsidian, otomatis engage saat pemain mendekat
      this.facing = Math.sin(this.time * 0.35) * 0.28;
      this.modelPivot.rotation.y = this.facing;
      if (target && dist <= this.aggroRadius) {
        this._engage();
      }
      return;
    }

    // Leash check saat engaged
    if (!target || dist > this.leashRadius) {
      this.leashTimer += dt;
      if (this.leashTimer >= 4.5) this.disengage(true);
      return;
    }
    this.leashTimer = 0;

    // Hadapkan naga ke pemain terdekat secara halus
    const wantYaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
    let diff = wantYaw - this.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turnSpd = this.state === 'fire_breath' ? 1.15 : 2.6;
    this.facing += diff * Math.min(1, dt * turnSpd);
    this.modelPivot.rotation.y = this.facing;

    this.stateT += dt;
    const speedMul = this.phase === 2 ? 1.25 : 1.0;

    if (this.state === 'stalk') {
      this.attackCd -= dt * speedMul;
      if (this.attackCd <= 0) {
        this._startAttack(target, players);
      }
    } else if (this.state === 'fire_breath') {
      if (this._breathMesh) {
        this._breathMesh.rotation.y = this.facing;
        const active = this.stateT >= 0.7 && this.stateT <= 2.3;
        this._breathMesh.material.opacity = active ? (0.58 + Math.sin(this.time * 24) * 0.14) : 0.22;
        if (active && this.stateT - this._breathDamagedAt >= 0.32) {
          this._breathDamagedAt = this.stateT;
          const fx = Math.sin(this.facing);
          const fz = Math.cos(this.facing);
          for (let i = 0; i < players.length; i++) {
            const p = players[i];
            const px = p.pos.x - this.pos.x;
            const pz = p.pos.z - this.pos.z;
            const d = Math.hypot(px, pz);
            if (d > 1.5 && d <= 18.5) {
              const dot = (px * fx + pz * fz) / d;
              if (dot >= 0.84) this._damagePlayer(p, Math.round(this.dmg * 0.48), 5);
            }
          }
        }
      }
      if (this.stateT >= 2.65) {
        this._clearFX();
        this.state = 'stalk';
        this.stateT = 0;
        this.attackCd = this.phase === 2 ? 1.45 : 2.1;
      }
    } else if (this.state === 'wing_gust') {
      if (!this._wingDamaged && this.stateT >= 1.05) {
        this._wingDamaged = true;
        if (this.game.camRig) this.game.camRig.shake = Math.max(this.game.camRig.shake, 0.5);
        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          const d = Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
          if (d <= 17.5 && p.pos.y < this.deckY + 2.2) {
            this._damagePlayer(p, Math.round(this.dmg * 0.95), 14);
          }
        }
      }
      if (this.stateT >= 1.55) {
        this._clearFX();
        this.state = 'stalk';
        this.stateT = 0;
        this.attackCd = this.phase === 2 ? 1.35 : 2.0;
      }
    } else if (this.state === 'tail_slam') {
      if (!this._slamDamaged && this.stateT >= 1.15) {
        this._slamDamaged = true;
        if (this.game.camRig) this.game.camRig.shake = Math.max(this.game.camRig.shake, 0.55);
        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          for (let j = 0; j < this._slamSpots.length; j++) {
            const sp = this._slamSpots[j];
            if (Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z) <= sp.r) {
              this._damagePlayer(p, Math.round(this.dmg * 1.1), 10);
              break;
            }
          }
        }
      }
      if (this.stateT >= 1.65) {
        this._clearFX();
        this.state = 'stalk';
        this.stateT = 0;
        this.attackCd = this.phase === 2 ? 1.3 : 1.9;
      }
    }
  }

  dispose() {
    this._clearFX();
    if (this.root && this.root.parent) this.root.parent.remove(this.root);
    if (this.fxGroup && this.fxGroup.parent) this.fxGroup.parent.remove(this.fxGroup);
    disposeTree(this.root);
    disposeTree(this.fxGroup);
    this.bodyMats.length = 0;
    this.mixer = null;
  }
}
