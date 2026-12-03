// enemies.js — sistem musuh & mini-boss dengan object pooling, AI deteksi 14 m, telegraf 0.4 dtk, health bar 3D.
import * as THREE from 'three';
import { GEN_MULT, queryCollidersAABB } from './items.js';

export const ENEMY_TYPES = {
  // Stage 1: Memory Lane
  bug_crawler: {
    name: 'Bug Crawler', hp: 55, dmg: 11, speed: 5.4, range: 1.9, cd: 1.0,
    ranged: false, flying: false, radius: 0.65, height: 1.2, color: 0x7a5cff, accent: 0x8fe000, scale: 0.9, miniBoss: false
  },
  dust_spitter: {
    name: 'Dust Spitter', hp: 48, dmg: 12, speed: 3.4, range: 11.5, cd: 1.7,
    ranged: true, flying: false, radius: 0.65, height: 1.6, color: 0x9fa8b3, accent: 0x7a5cff, scale: 1.0, miniBoss: false
  },
  memory_slime: {
    name: 'Memory Leak Slime', hp: 260, dmg: 20, speed: 4.1, range: 3.0, cd: 1.5,
    ranged: false, aoe: 3.6, flying: false, radius: 1.35, height: 2.3, color: 0x6244e8, accent: 0x76b900, scale: 1.75, miniBoss: true
  },
  // Stage 2: Chassis Foundry
  screw_bot: {
    name: 'Screw Bot', hp: 78, dmg: 15, speed: 4.4, range: 2.1, cd: 1.15,
    ranged: false, flying: false, radius: 0.72, height: 1.7, color: 0xc26e28, accent: 0xffbf1a, scale: 1.05, miniBoss: false
  },
  fan_drone: {
    name: 'Fan Drone', hp: 62, dmg: 14, speed: 4.8, range: 12.0, cd: 1.5,
    ranged: true, flying: true, radius: 0.7, height: 1.4, color: 0x3b444c, accent: 0xff8a1f, scale: 1.0, miniBoss: false
  },
  chassis_golem: {
    name: 'Heavy Chassis Golem', hp: 360, dmg: 26, speed: 3.3, range: 3.4, cd: 1.8,
    ranged: false, aoe: 4.2, flying: false, radius: 1.5, height: 2.9, color: 0xd96818, accent: 0x76b900, scale: 1.95, miniBoss: true
  },
  // Stage 3: CPU Core Fortress
  thermal_imp: {
    name: 'Thermal Imp', hp: 88, dmg: 17, speed: 5.0, range: 3.0, cd: 1.35,
    ranged: false, aoe: 3.2, flying: false, radius: 0.72, height: 1.6, color: 0xe63c1e, accent: 0xffc107, scale: 1.0, miniBoss: false
  },
  cache_sentinel: {
    name: 'Cache Sentinel', hp: 105, dmg: 16, speed: 3.3, range: 11.5, cd: 1.65,
    ranged: true, shieldFront: true, flying: false, radius: 0.8, height: 1.9, color: 0xb82b18, accent: 0x76b900, scale: 1.15, miniBoss: false
  },
  overclock_warden: {
    name: 'Overclock Warden', hp: 460, dmg: 30, speed: 5.0, range: 3.5, cd: 1.3,
    ranged: true, aoe: 3.8, flying: false, radius: 1.45, height: 2.8, color: 0xd12610, accent: 0x8fe000, scale: 1.85, miniBoss: true
  },
  // Stage 3: Cryo Cooling Vault & Frostbyte Map
  cryo_shard: {
    name: 'Cryo Shard', hp: 82, dmg: 16, speed: 5.2, range: 2.2, cd: 1.1,
    ranged: false, flying: false, radius: 0.68, height: 1.5, color: 0x22d3ee, accent: 0xe0faff, scale: 1.0, miniBoss: false
  },
  frost_turret: {
    name: 'Frost Drone', hp: 74, dmg: 15, speed: 4.5, range: 13.0, cd: 1.45,
    ranged: true, flying: true, radius: 0.72, height: 1.45, color: 0x0ea5e9, accent: 0x7dd3fc, scale: 1.05, miniBoss: false
  },
  cryo_overlord: {
    name: 'Cryo Overlord', hp: 420, dmg: 28, speed: 3.9, range: 3.6, cd: 1.55,
    ranged: true, aoe: 4.4, flying: false, radius: 1.5, height: 2.85, color: 0x06b6d4, accent: 0xffffff, scale: 1.9, miniBoss: true
  },
  // Stage 5: Quantum Matrix & Magma Volcano Map
  volt_phantom: {
    name: 'Volt Phantom', hp: 112, dmg: 20, speed: 5.8, range: 2.4, cd: 1.0,
    ranged: false, flying: false, radius: 0.72, height: 1.75, color: 0xd946ef, accent: 0xffdf6b, scale: 1.08, miniBoss: false
  },
  laser_drone: {
    name: 'Quantum Eye', hp: 96, dmg: 19, speed: 5.1, range: 13.5, cd: 1.35,
    ranged: true, flying: true, radius: 0.74, height: 1.5, color: 0xa855f7, accent: 0xfde047, scale: 1.08, miniBoss: false
  },
  quantum_architect: {
    name: 'Quantum Architect', hp: 560, dmg: 34, speed: 4.8, range: 4.0, cd: 1.25,
    ranged: true, aoe: 4.6, flying: false, radius: 1.55, height: 3.0, color: 0xc026d3, accent: 0xffdf6b, scale: 2.0, miniBoss: true
  }
};

const POOL_SIZE = 28;
const DETECT_RADIUS = 14;
const LEASH_RADIUS = 26;

function makeHpBarSprite() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 28;
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.6, 0.35, 1);
  sp.userData = { canvas: c, ctx: c.getContext('2d'), tex, lastFrac: -1, lastName: '' };
  return sp;
}

function drawHpBar(sp, frac, name) {
  const u = sp.userData;
  const q = Math.round(frac * 50) / 50;
  if (u.lastFrac === q && u.lastName === name) return;
  u.lastFrac = q;
  u.lastName = name;
  const g = u.ctx;
  g.clearRect(0, 0, 128, 28);
  g.fillStyle = 'rgba(15,20,14,0.8)';
  g.fillRect(4, 14, 120, 12);
  g.fillStyle = q > 0.35 ? '#76b900' : '#e53935';
  g.fillRect(6, 16, Math.max(0, Math.round(116 * q)), 8);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  g.strokeRect(4, 14, 120, 12);
  g.fillStyle = '#ffffff';
  g.font = 'bold 11px Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText(name.slice(0, 18), 64, 10);
  u.tex.needsUpdate = true;
}

// Geometri bersama untuk seluruh pool musuh agar hemat VRAM & FPS tetap tinggi
let SHARED_ENEMY_GEO = null;
function getEnemyGeo() {
  if (SHARED_ENEMY_GEO) return SHARED_ENEMY_GEO;
  SHARED_ENEMY_GEO = {
    torso: new THREE.CapsuleGeometry(0.45, 0.55, 10, 20),
    collar: new THREE.TorusGeometry(0.44, 0.06, 8, 22),
    core: new THREE.OctahedronGeometry(0.18, 1),
    head: new THREE.SphereGeometry(0.36, 20, 14),
    eye: new THREE.SphereGeometry(0.085, 10, 8),
    pauldron: new THREE.SphereGeometry(0.22, 12, 10),
    arm: new THREE.CapsuleGeometry(0.14, 0.52, 8, 14),
    leg: new THREE.CapsuleGeometry(0.16, 0.34, 8, 14),
    pacTop: new THREE.SphereGeometry(0.74, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    pacBot: new THREE.SphereGeometry(0.74, 24, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    pacCap: new THREE.CircleGeometry(0.73, 24),
    pacLip: new THREE.TorusGeometry(0.73, 0.032, 8, 24),
    pacEye: new THREE.SphereGeometry(0.11, 12, 10),
    pacPupil: new THREE.SphereGeometry(0.055, 10, 8),
    shield: new THREE.CylinderGeometry(0.95, 0.95, 1.25, 20, 1, true, -0.75, 1.5)
  };
  return SHARED_ENEMY_GEO;
}

class PooledEnemy {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.visible = false;
    parent.add(this.root);

    this.body = new THREE.Group();
    this.root.add(this.body);

    const G = getEnemyGeo();
    this.mMain = new THREE.MeshStandardMaterial({ color: 0x7a5cff, roughness: 0.5 });
    this.mAccent = new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.4 });
    this.mDark = new THREE.MeshStandardMaterial({ color: 0x1d2226, roughness: 0.6 });
    this.mEye = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    this.mMouth = new THREE.MeshBasicMaterial({ color: 0x120608, side: THREE.DoubleSide });
    this.mShield = new THREE.MeshStandardMaterial({ color: 0x76b900, transparent: true, opacity: 0.55, emissive: 0x76b900, emissiveIntensity: 0.5 });

    // 1. Model mini-boss halus (geometri bersama hemat FPS)
    this.humanGroup = new THREE.Group();
    this.body.add(this.humanGroup);

    this.torso = new THREE.Mesh(G.torso, this.mMain);
    this.torso.position.y = 0.98;
    this.torso.castShadow = true;
    this.humanGroup.add(this.torso);

    const collar = new THREE.Mesh(G.collar, this.mAccent);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.38;
    this.humanGroup.add(collar);
    const chestCore = new THREE.Mesh(G.core, this.mAccent);
    chestCore.position.set(0, 1.05, 0.43);
    this.humanGroup.add(chestCore);

    this.head = new THREE.Mesh(G.head, this.mMain);
    this.head.position.y = 1.72;
    this.head.castShadow = true;
    this.humanGroup.add(this.head);

    this.eyeL = new THREE.Mesh(G.eye, this.mEye);
    this.eyeL.position.set(-0.14, 1.74, 0.31);
    this.humanGroup.add(this.eyeL);
    this.eyeR = new THREE.Mesh(G.eye, this.mEye);
    this.eyeR.position.set(0.14, 1.74, 0.31);
    this.humanGroup.add(this.eyeR);

    for (const sx of [-0.58, 0.58]) {
      const pauldron = new THREE.Mesh(G.pauldron, this.mAccent);
      pauldron.position.set(sx, 1.32, 0);
      this.humanGroup.add(pauldron);
    }
    this.armL = new THREE.Mesh(G.arm, this.mAccent);
    this.armL.position.set(0.62, 0.98, 0);
    this.humanGroup.add(this.armL);
    this.armR = new THREE.Mesh(G.arm, this.mAccent);
    this.armR.position.set(-0.62, 0.98, 0);
    this.humanGroup.add(this.armR);

    this.legL = new THREE.Mesh(G.leg, this.mDark);
    this.legL.position.set(0.22, 0.3, 0);
    this.humanGroup.add(this.legL);
    this.legR = new THREE.Mesh(G.leg, this.mDark);
    this.legR.position.set(-0.22, 0.3, 0);
    this.humanGroup.add(this.legR);

    // 2. Model Pac-Man mangap-mangap halus (geometri bersama hemat FPS)
    this.pacGroup = new THREE.Group();
    this.pacGroup.position.y = 0.82;
    this.body.add(this.pacGroup);

    this.pacTop = new THREE.Group();
    this.pacGroup.add(this.pacTop);
    const topDome = new THREE.Mesh(G.pacTop, this.mMain);
    topDome.castShadow = true;
    this.pacTop.add(topDome);
    const topCap = new THREE.Mesh(G.pacCap, this.mMouth);
    topCap.rotation.x = Math.PI / 2;
    this.pacTop.add(topCap);
    const topLip = new THREE.Mesh(G.pacLip, this.mAccent);
    topLip.rotation.x = Math.PI / 2;
    this.pacTop.add(topLip);

    const pacEyeL = new THREE.Mesh(G.pacEye, this.mDark);
    pacEyeL.scale.set(0.85, 1.15, 0.65);
    pacEyeL.position.set(-0.24, 0.34, 0.57);
    this.pacTop.add(pacEyeL);
    const pacEyeR = new THREE.Mesh(G.pacEye, this.mDark);
    pacEyeR.scale.set(0.85, 1.15, 0.65);
    pacEyeR.position.set(0.24, 0.34, 0.57);
    this.pacTop.add(pacEyeR);

    const pacPupilL = new THREE.Mesh(G.pacPupil, this.mAccent);
    pacPupilL.position.set(-0.24, 0.35, 0.63);
    this.pacTop.add(pacPupilL);
    const pacPupilR = new THREE.Mesh(G.pacPupil, this.mAccent);
    pacPupilR.position.set(0.24, 0.35, 0.63);
    this.pacTop.add(pacPupilR);

    this.pacBot = new THREE.Group();
    this.pacGroup.add(this.pacBot);
    const botDome = new THREE.Mesh(G.pacBot, this.mMain);
    botDome.castShadow = true;
    this.pacBot.add(botDome);
    const botCap = new THREE.Mesh(G.pacCap, this.mMouth);
    botCap.rotation.x = -Math.PI / 2;
    this.pacBot.add(botCap);

    this.shieldMesh = new THREE.Mesh(G.shield, this.mShield);
    this.shieldMesh.position.set(0, 0.95, 0.15);
    this.shieldMesh.visible = false;
    this.body.add(this.shieldMesh);

    this.hpBar = makeHpBarSprite();
    this.hpBar.position.y = 2.45;
    this.root.add(this.hpBar);

    this.pos = this.root.position;
    this.vel = new THREE.Vector3();
    this.alive = false;
    this.typeId = 'bug_crawler';
    this.cfg = ENEMY_TYPES.bug_crawler;
    this.hp = 50;
    this.maxHp = 50;
    this.dmg = 10;
    this.facing = 0;
    this.radius = 0.65;
    this.height = 1.6;
    this.aggro = false;
    this.attackCd = 0;
    this.telegraphT = 0;
    this.flashT = 0;
    this.slowT = 0;
    this.time = 0;
    this.roomIdx = 0;
    this.onDeath = null;
  }

  spawn(typeId, pos, gen, roomIdx, onDeath, scaleOpts = null) {
    const cfg = ENEMY_TYPES[typeId] || ENEMY_TYPES.bug_crawler;
    const mult = GEN_MULT[gen] || 1;
    const hpMul = (scaleOpts && scaleOpts.hpMul) || 1;
    const dmgMul = (scaleOpts && scaleOpts.dmgMul) || 1;
    this.speedMul = (scaleOpts && scaleOpts.spdMul) || 1;
    this.typeId = typeId;
    this.cfg = cfg;
    this.alive = true;
    this.root.visible = true;
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.maxHp = Math.round(cfg.hp * mult * hpMul);
    this.hp = this.maxHp;
    this.dmg = Math.round(cfg.dmg * mult * dmgMul);
    this.radius = cfg.radius;
    this.height = cfg.height;
    this.facing = Math.random() * Math.PI * 2;
    this.root.rotation.y = this.facing;
    this.aggro = false;
    this.attackCd = 0.5 + Math.random() * 0.6;
    this.telegraphT = 0;
    this.flashT = 0;
    this.slowT = 0;
    this.time = Math.random() * 6;
    this.roomIdx = roomIdx;
    this.onDeath = onDeath;

    this.body.scale.setScalar(cfg.scale);
    this.humanGroup.visible = !!cfg.miniBoss;
    this.pacGroup.visible = !cfg.miniBoss;
    this.mMain.color.setHex(cfg.miniBoss ? cfg.color : 0xffd500);
    this.mMain.emissive.setRGB(0, 0, 0);
    this.mAccent.color.setHex(cfg.accent);
    this.mAccent.emissive.setHex(cfg.accent);
    this.mAccent.emissiveIntensity = 0.35;
    this.shieldMesh.visible = !!cfg.shieldFront;
    this.legL.visible = !cfg.flying;
    this.legR.visible = !cfg.flying;
    this.pacTop.rotation.x = 0;
    this.pacBot.rotation.x = 0;
    this.hpBar.position.y = cfg.height + 0.65;
    drawHpBar(this.hpBar, 1, cfg.name);
  }

  takeDamage(amount, knockDir, knockForce = 1, attackerPos = null) {
    if (!this.alive) return 0;
    let dmg = amount;
    // Cache Sentinel: perisai depan mengurangi damage dari depan 65%
    if (this.cfg.shieldFront && attackerPos) {
      const toAtkX = attackerPos.x - this.pos.x;
      const toAtkZ = attackerPos.z - this.pos.z;
      const len = Math.hypot(toAtkX, toAtkZ) || 1;
      const dot = (toAtkX / len) * Math.sin(this.facing) + (toAtkZ / len) * Math.cos(this.facing);
      if (dot > 0.35) dmg = Math.max(1, Math.round(dmg * 0.35));
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.flashT = 0.14;
    this.aggro = true;
    if (knockDir && knockForce > 0) {
      const kf = (this.cfg.miniBoss ? 2.5 : 6.0) * knockForce;
      this.vel.x += knockDir.x * kf;
      this.vel.z += knockDir.z * kf;
    }
    drawHpBar(this.hpBar, this.hp / this.maxHp, this.cfg.name);
    if (this.hp <= 0) {
      this.alive = false;
      this.root.visible = false;
      if (this.onDeath) this.onDeath(this);
    }
    return dmg;
  }

  despawn() {
    this.alive = false;
    this.root.visible = false;
    this.onDeath = null;
  }

  dispose() {
    this.mMain.dispose();
    this.mAccent.dispose();
    this.mDark.dispose();
    this.mEye.dispose();
    this.mMouth.dispose();
    this.mShield.dispose();
    this.hpBar.userData.tex.dispose();
    this.hpBar.material.dispose();
  }
}

export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'enemies';
    game.scene.add(this.group);
    this.pool = [];
    this._activeList = [];
    this._colBuf = [];
    this._tmpOrigin = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push(new PooledEnemy(this.group));
    }
  }

  spawn(typeId, pos, gen, roomIdx, onDeath, scaleOpts = null) {
    for (let i = 0; i < this.pool.length; i++) {
      const e = this.pool[i];
      if (!e.alive) {
        e.spawn(typeId, pos, gen, roomIdx, onDeath, scaleOpts);
        return e;
      }
    }
    return null;
  }

  getActive() {
    // Reuse array buffer (ZERO Array allocation per frame!)
    this._activeList.length = 0;
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i].alive) this._activeList.push(this.pool[i]);
    }
    return this._activeList;
  }

  countAliveInRoom(roomIdx) {
    let n = 0;
    for (const e of this.pool) if (e.alive && e.roomIdx === roomIdx) n++;
    return n;
  }

  clearAll() {
    for (const e of this.pool) e.despawn();
  }

  update(dt, colliders) {
    const p1 = this.game.player;
    const p2 = (this.game.coop && this.game.coop.active && this.game.player2) ? this.game.player2 : null;

    for (let i = 0; i < this.pool.length; i++) {
      const e = this.pool[i];
      if (!e.alive) continue;
      e.time += dt;
      if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
      if (e.attackCd > 0) e.attackCd = Math.max(0, e.attackCd - dt);

      // Pilih target terdekat yang masih hidup (mendukung Co-Op 2P)
      let targetPlayer = p1;
      if (p2 && !p2.isDefeated) {
        if (p1.isDefeated) {
          targetPlayer = p2;
        } else {
          const d1 = (p1.pos.x - e.pos.x) ** 2 + (p1.pos.z - e.pos.z) ** 2;
          const d2 = (p2.pos.x - e.pos.x) ** 2 + (p2.pos.z - e.pos.z) ** 2;
          if (d2 < d1) targetPlayer = p2;
        }
      }
      const pp = targetPlayer.pos;
      const dx = pp.x - e.pos.x;
      const dz = pp.z - e.pos.z;
      const dist = Math.hypot(dx, dz);

      // AI deteksi 14 m, berhenti mengejar jika terlalu jauh
      if (!e.aggro && dist <= DETECT_RADIUS) e.aggro = true;
      else if (e.aggro && dist > LEASH_RADIUS) e.aggro = false;

      // Telegraf serangan 0.4 detik
      if (e.telegraphT > 0) {
        e.telegraphT -= dt;
        e.body.position.y = (e.cfg.flying ? 1.15 : 0) - 0.14;
        e.mMain.emissive.setRGB(0.85, 0.1, 0.1);
        if (!e.cfg.miniBoss) {
          e.pacTop.rotation.x = -0.68;
          e.pacBot.rotation.x = 0.68;
        }
        if (e.telegraphT <= 0) {
          this._executeAttack(e, dx, dz, dist, targetPlayer);
          e.attackCd = e.cfg.cd;
        }
      } else {
        // Warna kilatan hit putih atau normal
        if (e.flashT > 0) {
          e.flashT = Math.max(0, e.flashT - dt);
          e.mMain.emissive.setRGB(0.95, 0.95, 0.95);
        } else {
          e.mMain.emissive.setRGB(0, 0, 0);
        }

        // Gerak & kejar
        let moveX = 0;
        let moveZ = 0;
        if (e.aggro && !targetPlayer.isDefeated) {
          e.facing = Math.atan2(dx, dz);
          e.root.rotation.y = e.facing;
          const idealRange = e.cfg.ranged ? Math.max(4.5, e.cfg.range * 0.72) : (e.cfg.range - 0.35);
          if (dist > idealRange) {
            const spd = e.cfg.speed * (e.speedMul || 1) * (e.slowT > 0 ? 0.6 : 1);
            moveX = (dx / (dist || 1)) * spd;
            moveZ = (dz / (dist || 1)) * spd;
          }
          if (dist <= e.cfg.range && e.attackCd <= 0) {
            e.telegraphT = 0.4;
            this.game.audio.telegraph();
          }
        }

        // Redam knockback & gabungkan kecepatan
        e.vel.x += (moveX - e.vel.x) * Math.min(1, dt * 8);
        e.vel.z += (moveZ - e.vel.z) * Math.min(1, dt * 8);
        e.pos.x += e.vel.x * dt;
        e.pos.z += e.vel.z * dt;

        // Kolisi dinding via Spatial Hash Grid O(1)
        const er = e.radius;
        const er2 = er * er;
        const nearCols = queryCollidersAABB(colliders, e.pos.x - er - 0.5, e.pos.z - er - 0.5, e.pos.x + er + 0.5, e.pos.z + er + 0.5, this._colBuf);
        for (let c = 0; c < nearCols.length; c++) {
          const b = nearCols[c];
          if (b.max.y < 0.5) continue;
          const cx = Math.max(b.min.x, Math.min(e.pos.x, b.max.x));
          const cz = Math.max(b.min.z, Math.min(e.pos.z, b.max.z));
          const ox = e.pos.x - cx;
          const oz = e.pos.z - cz;
          const d2 = ox * ox + oz * oz;
          if (d2 < er2 && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            e.pos.x += (ox / d) * (er - d);
            e.pos.z += (oz / d) * (er - d);
          }
        }

        // Animasi bobbing, jalan, dan Pac-Man mangap-mangap
        const hs = Math.hypot(e.vel.x, e.vel.z);
        if (e.cfg.miniBoss) {
          const bob = e.cfg.flying ? 1.15 + Math.sin(e.time * 4.5) * 0.2 : Math.abs(Math.sin(e.time * 7)) * (hs > 0.5 ? 0.09 : 0.03);
          e.body.position.y = bob;
          const sw = Math.sin(e.time * 8) * Math.min(1, hs / 4) * 0.6;
          e.legL.rotation.x = sw;
          e.legR.rotation.x = -sw;
          e.armL.rotation.x = -sw;
          e.armR.rotation.x = sw;
        } else {
          const chompSpeed = hs > 0.5 ? 11 : 5;
          const jaw = hs > 0.5
            ? 0.06 + 0.46 * Math.abs(Math.sin(e.time * chompSpeed))
            : 0.12 + 0.14 * Math.sin(e.time * chompSpeed);
          e.pacTop.rotation.x = -jaw;
          e.pacBot.rotation.x = jaw;
          const bob = e.cfg.flying
            ? 1.15 + Math.sin(e.time * 4.5) * 0.2
            : Math.abs(Math.sin(e.time * chompSpeed)) * (hs > 0.5 ? 0.12 : 0.04);
          e.body.position.y = bob;
        }
      }

      // Dorong antar musuh agar tidak bertumpuk
      for (let j = i + 1; j < this.pool.length; j++) {
        const o = this.pool[j];
        if (!o.alive) continue;
        const sx = e.pos.x - o.pos.x;
        const sz = e.pos.z - o.pos.z;
        const minD = e.radius + o.radius;
        const d2 = sx * sx + sz * sz;
        if (d2 < minD * minD && d2 > 1e-5) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.5;
          e.pos.x += (sx / d) * push;
          e.pos.z += (sz / d) * push;
          o.pos.x -= (sx / d) * push;
          o.pos.z -= (sz / d) * push;
        }
      }
    }
  }

  _executeAttack(e, dx, dz, dist, targetPlayer = null) {
    const combat = this.game.combat;
    const p1 = this.game.player;
    const p2 = (this.game.coop && this.game.coop.active && this.game.player2) ? this.game.player2 : null;
    const tp = targetPlayer || p1;
    const hitPlayer = (pl) => {
      if (!pl || pl.isDefeated) return;
      if (pl === p2) combat.damagePlayer2(e.dmg, e.pos);
      else combat.damagePlayer(e.dmg, e.pos);
    };

    if (e.cfg.ranged) {
      this.game.audio.enemyShoot();
      this._tmpOrigin.set(e.pos.x, e.pos.y + (e.cfg.flying ? 1.5 : 1.25), e.pos.z);
      this._tmpTarget.set(tp.pos.x, tp.pos.y + 1.0, tp.pos.z);
      this._tmpDir.copy(this._tmpTarget).sub(this._tmpOrigin).normalize();
      combat.spawnProjectile({
        pos: this._tmpOrigin,
        dir: this._tmpDir,
        speed: e.cfg.miniBoss ? 22 : 17,
        damage: e.dmg,
        fromPlayer: false,
        color: e.cfg.accent,
        radius: 0.35,
        scaleX: 0.9,
        scaleY: 0.9,
        scaleZ: 1.4,
        life: 2.6
      });
      if (e.cfg.aoe) {
        const d1 = Math.hypot(p1.pos.x - e.pos.x, p1.pos.z - e.pos.z);
        const d2 = p2 ? Math.hypot(p2.pos.x - e.pos.x, p2.pos.z - e.pos.z) : Infinity;
        if (d1 <= e.cfg.aoe || d2 <= e.cfg.aoe) {
          combat.spawnShockwave(e.pos, e.cfg.aoe, 0xff4a22, 0.3);
          if (d1 <= e.cfg.aoe) hitPlayer(p1);
          if (p2 && d2 <= e.cfg.aoe) hitPlayer(p2);
        }
      }
    } else {
      this.game.audio.enemyAttack();
      const hitRange = e.cfg.aoe || (e.cfg.range + 0.65);
      if (e.cfg.aoe) {
        combat.spawnShockwave(e.pos, e.cfg.aoe, e.cfg.accent, 0.3);
        if (Math.hypot(p1.pos.x - e.pos.x, p1.pos.z - e.pos.z) <= hitRange) hitPlayer(p1);
        if (p2 && Math.hypot(p2.pos.x - e.pos.x, p2.pos.z - e.pos.z) <= hitRange) hitPlayer(p2);
      } else if (dist <= hitRange) {
        hitPlayer(tp);
      }
    }
  }

  dispose() {
    for (const e of this.pool) e.dispose();
    this.game.scene.remove(this.group);
  }
}
