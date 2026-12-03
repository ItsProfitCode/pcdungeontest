// combat.js — sistem combat 5 role (termasuk lempar rantai Blades of Chaos), object pooling, Virus Zone, dan damage number.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROLES, computeStats, isFreeAimRole, queryCollidersAABB } from './items.js';
import { createChaosBladeMesh, disposeTree } from './player.js';

const MAX_PARTICLES = 180;
const MAX_PROJECTILES = 90;
const MAX_BEAMS = 64;
const MAX_SHOCKWAVES = 24;
const MAX_SLASHES = 12;
const MAX_EXPLOSIONS = 48;
const MAX_MESH_EXPLOSIONS = 12;
const MAX_DMG_NUMS = 36;

export class CombatSys {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.group = new THREE.Group();
    this.group.name = 'combat';
    this.scene.add(this.group);

    this.attackCd = 0;
    this.skillCd = 0;
    this.skill2Cd = 0;
    this.ammo = 8;
    this.maxAmmo = 8;
    this.reloadT = 0;
    this.shieldWallT = 0;
    this.dashT = 0;
    this.dashDir = new THREE.Vector3();

    this.zones = []; // Virus Zone aktif
    this.expSphereGeo = new THREE.SphereGeometry(1, 14, 10);
    this.dmgLayer = document.getElementById('damage-layer');

    // Scratch vectors & buffers (ZERO per-frame Vector3 / Ray / Array allocations di combat hot-loop!)
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
    this._tmpE = new THREE.Vector3();
    this._tmpF = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._tmpScale = new THREE.Vector3();
    this._tmpMat = new THREE.Matrix4();
    this._zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    this._tmpColor = new THREE.Color();
    this._tmpRay = new THREE.Ray();
    this._colBuf = [];
    this._lightningPts = Array.from({ length: 7 }, () => new THREE.Vector3());

    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._hitPt = new THREE.Vector3();
    this._sphere = new THREE.Sphere();
    this.aimPoint = new THREE.Vector3();
    this.aimTarget = null;
    this.crosshairBloom = 0;
    this.chaosSide = 0;
    this.swordCombo = 0;
    this.swordComboT = 0;
    this.p2 = {
      attackCd: 0,
      skillCd: 0,
      skill2Cd: 0,
      shieldWallT: 0,
      dashT: 0,
      dashDir: new THREE.Vector3(),
      swordCombo: 0,
      swordComboT: 0
    };

    this._initParticlePool();
    this._initProjectilePool();
    this._initVfxPools();
    this._initDamagePool();
    this._initChaosPool();
  }

  _initChaosPool() {
    this.chainLinkGeo = new THREE.TorusGeometry(0.11, 0.032, 8, 16);
    this.chainIronMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.35, metalness: 0.8 });
    this.chainFireMat = new THREE.MeshBasicMaterial({ color: 0xff5a18 });
    this.chaosThrows = [];
    for (const side of ['right', 'left']) {
      const blade = createChaosBladeMesh(false);
      blade.scale.setScalar(1.2);
      blade.visible = false;
      this.group.add(blade);
      const links = [];
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(this.chainLinkGeo, i % 3 === 0 ? this.chainFireMat : this.chainIronMat);
        m.visible = false;
        this.group.add(m);
        links.push(m);
      }
      this.chaosThrows.push({
        side,
        active: false,
        mode: 'whip', // 'whip' | 'cyclone'
        blade,
        links,
        t: 0,
        dur: 0.36,
        dir: new THREE.Vector3(),
        rightVec: new THREE.Vector3(),
        reach: 10.5,
        arcSign: side === 'right' ? 1 : -1,
        angleOffset: side === 'right' ? 0 : Math.PI,
        damage: 32,
        crit: false,
        hitSet: new Set()
      });
    }
  }

  _initParticlePool() {
    // 1 SINGLE InstancedMesh draw call untuk hingga 180 partikel aktif (turun dari 180 draw call + 180 material!)
    this.pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    this.pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pInst = new THREE.InstancedMesh(this.pGeo, this.pMat, MAX_PARTICLES);
    this.pInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pInst.frustumCulled = false;
    this.pInst.visible = false;
    this.group.add(this.pInst);

    this.particles = [];
    this.activeParticleCount = 0;
    this._pCursor = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pInst.setMatrixAt(i, this._zeroMat);
      this.pInst.setColorAt(i, this._tmpColor.setHex(0x76b900));
      this.particles.push({
        idx: i,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Vector3(),
        ang: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        gravity: 12,
        scale: 1
      });
    }
    this.pInst.instanceMatrix.needsUpdate = true;
    if (this.pInst.instanceColor) {
      this.pInst.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.pInst.instanceColor.needsUpdate = true;
    }
  }

  _initVfxPools() {
    // Pool Beam / Petir (shared unit cylinder, ZERO geometry/material alloc selama combat!)
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    this.beamGeo.rotateX(Math.PI / 2);
    this.beamPool = [];
    this._beamCursor = 0;
    for (let i = 0; i < MAX_BEAMS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x76b900, transparent: true, opacity: 0.9, depthWrite: false });
      const mesh = new THREE.Mesh(this.beamGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.beamPool.push({ active: false, mesh, mat, life: 0, maxLife: 0.16 });
    }

    // Pool Shockwave (shared unit ring)
    this.shockGeo = new THREE.RingGeometry(0.2, 1.0, 28);
    this.shockGeo.rotateX(-Math.PI / 2);
    this.shockPool = [];
    this._shockCursor = 0;
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xf2a516, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(this.shockGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.shockPool.push({ active: false, mesh, mat, life: 0, maxLife: 0.25, baseScale: 1 });
    }

    // Pool Slash Arc (shared unit additive arc)
    this.slashGeo = new THREE.RingGeometry(0.58, 1.0, 20, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.slashPool = [];
    this._slashCursor = 0;
    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff5a18,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.slashGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.slashPool.push({ active: false, mesh, mat, life: 0, maxLife: 0.2, baseScale: 1 });
    }

    // Pool Bola Api & Asap Ledakan (24 additive + 24 normal — ZERO MeshBasicMaterial alloc/dispose saat RPG meledak!)
    this.expPool = [];
    for (let i = 0; i < MAX_EXPLOSIONS; i++) {
      const additive = i < (MAX_EXPLOSIONS >> 1);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff5212,
        transparent: true,
        opacity: additive ? 0.95 : 0.78,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.expSphereGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.expPool.push({ active: false, additive, mesh, mat, t: 0, dur: 0.5, startR: 1, endR: 2, riseY: 1, baseOp: mat.opacity });
    }

    // Pool Ledakan 3D 12-Frame Timeframe (lazy-load setelah frame interaktif pertama agar startup cepat!)
    this.expFrameGeos = [];
    this.expFrameTex = null;
    this.meshExpPool = [];
    const deferLoad = () => this._initTimeframeExplosionPool();
    if (typeof requestIdleCallback === 'function') requestIdleCallback(deferLoad, { timeout: 1500 });
    else setTimeout(deferLoad, 900);
  }

  _initTimeframeExplosionPool() {
    const loader = new GLTFLoader();
    loader.load(
      'assets/timeframe_explosion.glb',
      (gltf) => {
        const geos = new Array(12).fill(null);
        let sharedTex = null;
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry) return;
          const m = /^Frame_(\d+)$/.exec(obj.name || '');
          if (m) {
            const idx = parseInt(m[1], 10);
            if (idx >= 0 && idx < 12) geos[idx] = obj.geometry;
          }
          if (!sharedTex && obj.material && obj.material.map) {
            sharedTex = obj.material.map;
          }
        });
        const valid = geos.filter(Boolean);
        if (!valid.length) return;
        this.expFrameGeos = valid;
        this.expFrameTex = sharedTex;

        for (let i = 0; i < MAX_MESH_EXPLOSIONS; i++) {
          const mat = new THREE.MeshStandardMaterial({
            map: sharedTex,
            emissive: new THREE.Color(0xffb454),
            emissiveMap: sharedTex,
            emissiveIntensity: 1.5,
            roughness: 0.82,
            metalness: 0.0,
            transparent: true,
            opacity: 1.0,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          const mesh = new THREE.Mesh(valid[0], mat);
          mesh.visible = false;
          mesh.frustumCulled = false;
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.renderOrder = 3;
          this.group.add(mesh);
          this.meshExpPool.push({
            active: false,
            mesh,
            mat,
            t: 0,
            dur: 1.05,
            baseScale: 3.5,
            frameIdx: 0,
            emissiveHex: 0xffb454
          });
        }
      },
      undefined,
      (err) => {
        console.warn('[CombatSys] Gagal memuat assets/timeframe_explosion.glb:', err);
      }
    );
  }

  // Mainkan animasi ledakan 3D 12-frame (timeframe_explosion.glb) di titik pos!
  spawnTimeframeExplosion(pos, radius = 5.0, opts = {}) {
    if (!this.expFrameGeos.length || !this.meshExpPool.length) return false;
    const isNuke = !!opts.isNuke;
    let slot = null;
    let oldest = null;
    let maxAge = -1;
    for (let i = 0; i < this.meshExpPool.length; i++) {
      const s = this.meshExpPool[i];
      if (!s.active) { slot = s; break; }
      const age = s.t / s.dur;
      if (age > maxAge) { maxAge = age; oldest = s; }
    }
    if (!slot) slot = oldest;
    slot.active = true;
    slot.t = 0;
    slot.dur = opts.dur || (isNuke ? 1.55 : 1.05);
    slot.baseScale = Math.max(1.2, radius * (isNuke ? 0.92 : 0.78));
    slot.frameIdx = 0;
    slot.emissiveHex = opts.emissive !== undefined ? opts.emissive : 0xffb454;

    slot.mat.color.setHex(opts.tint !== undefined ? opts.tint : 0xffffff);
    slot.mat.emissive.setHex(slot.emissiveHex);
    slot.mat.emissiveIntensity = isNuke ? 1.95 : 1.65;
    slot.mat.opacity = 1.0;

    slot.mesh.geometry = this.expFrameGeos[0];
    slot.mesh.position.set(pos.x, Math.max(0.04, pos.y - 0.2), pos.z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(slot.baseScale * 0.72);
    slot.mesh.visible = true;
    return true;
  }

  _initDamagePool() {
    // Pool 36 elemen DOM damage number — ZERO createElement/appendChild/removeChild saat hit bertubi-tubi!
    this.dmgPool = [];
    this._dmgCursor = 0;
    if (!this.dmgLayer) return;
    this.dmgLayer.innerHTML = '';
    for (let i = 0; i < MAX_DMG_NUMS; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-num normal';
      el.style.visibility = 'hidden';
      el.style.willChange = 'transform, opacity';
      this.dmgLayer.appendChild(el);
      this.dmgPool.push({
        active: false,
        visible: false,
        el,
        pos: new THREE.Vector3(),
        life: 0,
        maxLife: 0.85
      });
    }
  }

  _initProjectilePool() {
    this.projGeo = new THREE.BoxGeometry(0.24, 0.24, 0.55);
    this.projectiles = [];
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x76b900 });
      const mesh = new THREE.Mesh(this.projGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.projectiles.push({
        active: false,
        mesh,
        mat,
        pos: mesh.position,
        vel: new THREE.Vector3(),
        fromPlayer: true,
        damage: 10,
        crit: false,
        radius: 0.35,
        life: 0,
        homing: false,
        pierce: false,
        hitSet: new Set()
      });
    }
  }

  resetForRole(roleId) {
    this.attackCd = 0;
    this.skillCd = 0;
    this.skill2Cd = 0;
    this.ammo = this.maxAmmo;
    this.reloadT = 0;
    this.shieldWallT = 0;
    this.dashT = 0;
    for (const ct of this.chaosThrows) {
      ct.active = false;
      ct.blade.visible = false;
      ct.hitSet.clear();
      for (const l of ct.links) l.visible = false;
    }
    if (this.game.player) {
      this.game.player.hideRightBlade = false;
      this.game.player.hideLeftBlade = false;
    }
  }

  resetForRoleP2() {
    this.p2.attackCd = 0;
    this.p2.skillCd = 0;
    this.p2.skill2Cd = 0;
    this.p2.shieldWallT = 0;
    this.p2.dashT = 0;
    this.p2.swordCombo = 0;
    this.p2.swordComboT = 0;
  }

  clearAll() {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.active) {
        p.active = false;
        this.pInst.setMatrixAt(i, this._zeroMat);
      }
    }
    this.activeParticleCount = 0;
    this.pInst.visible = false;
    this.pInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      pr.active = false;
      pr.mesh.visible = false;
      pr.hitSet.clear();
    }
    for (const ct of this.chaosThrows) {
      ct.active = false;
      ct.blade.visible = false;
      ct.hitSet.clear();
      for (const l of ct.links) l.visible = false;
    }
    if (this.game.player) {
      this.game.player.hideRightBlade = false;
      this.game.player.hideLeftBlade = false;
    }
    for (const z of this.zones) {
      this.group.remove(z.mesh);
      z.mesh.geometry.dispose();
      z.mesh.material.dispose();
    }
    this.zones.length = 0;
    for (let i = 0; i < this.beamPool.length; i++) {
      this.beamPool[i].active = false;
      this.beamPool[i].mesh.visible = false;
    }
    for (let i = 0; i < this.shockPool.length; i++) {
      this.shockPool[i].active = false;
      this.shockPool[i].mesh.visible = false;
    }
    for (let i = 0; i < this.slashPool.length; i++) {
      this.slashPool[i].active = false;
      this.slashPool[i].mesh.visible = false;
    }
    if (this.meshExpPool) {
      for (let i = 0; i < this.meshExpPool.length; i++) {
        this.meshExpPool[i].active = false;
        this.meshExpPool[i].mesh.visible = false;
      }
    }
    for (let i = 0; i < this.expPool.length; i++) {
      this.expPool[i].active = false;
      this.expPool[i].mesh.visible = false;
    }
    for (let i = 0; i < this.dmgPool.length; i++) {
      const d = this.dmgPool[i];
      d.active = false;
      if (d.visible) {
        d.visible = false;
        d.el.style.visibility = 'hidden';
      }
    }
  }

  // ---------- Object Pooled Particles (1 InstancedMesh Draw Call!) ----------
  spawnBurst(pos, color = 0x76b900, count = 12, speed = 6, scale = 1, gravity = 14) {
    let spawned = 0;
    const len = this.particles.length;
    this._tmpColor.setHex(color);
    for (let k = 0; k < len && spawned < count; k++) {
      const idx = (this._pCursor + k) % len;
      const p = this.particles[idx];
      if (p.active) continue;
      p.active = true;
      this.activeParticleCount++;
      this._pCursor = (idx + 1) % len;
      p.pos.set(
        pos.x + (Math.random() - 0.5) * 0.4,
        pos.y + (Math.random() - 0.5) * 0.4,
        pos.z + (Math.random() - 0.5) * 0.4
      );
      p.vel.set(
        (Math.random() - 0.5) * speed * 2,
        Math.random() * speed * 1.1 + 1.5,
        (Math.random() - 0.5) * speed * 2
      );
      p.rot.set(Math.random() * 8, Math.random() * 8, Math.random() * 8);
      p.ang.set(0, 0, 0);
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.4;
      p.gravity = gravity;
      p.scale = scale * (0.6 + Math.random() * 0.7);
      this._tmpScale.setScalar(p.scale);
      this._tmpQuat.identity();
      this._tmpMat.compose(p.pos, this._tmpQuat, this._tmpScale);
      this.pInst.setMatrixAt(idx, this._tmpMat);
      this.pInst.setColorAt(idx, this._tmpColor);
      spawned++;
    }
    if (spawned > 0) {
      this.pInst.visible = true;
      this.pInst.instanceMatrix.needsUpdate = true;
      if (this.pInst.instanceColor) this.pInst.instanceColor.needsUpdate = true;
    }
  }

  // ---------- Object Pooled Projectiles ----------
  spawnProjectile(opts) {
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (pr.active) continue;
      pr.active = true;
      pr.mesh.visible = true;
      pr.pos.copy(opts.pos);
      pr.vel.copy(opts.dir).normalize().multiplyScalar(opts.speed || 26);
      pr.fromPlayer = opts.fromPlayer !== false;
      pr.damage = opts.damage || 15;
      pr.crit = !!opts.crit;
      pr.radius = opts.radius || 0.38;
      pr.life = opts.life || 2.5;
      pr.homing = !!opts.homing;
      pr.pierce = !!opts.pierce;
      pr.explosiveRadius = opts.explosiveRadius || 0;
      pr.trailSmoke = !!opts.trailSmoke;
      pr.isNuke = !!opts.isNuke;
      pr.hitSet.clear();
      pr.mat.color.setHex(opts.color || 0x76b900);
      const sx = opts.scaleX || 1;
      const sy = opts.scaleY || 1;
      const sz = opts.scaleZ || 1;
      pr.mesh.scale.set(sx, sy, sz);
      this._tmpA.copy(pr.pos).add(pr.vel);
      pr.mesh.lookAt(this._tmpA);
      return pr;
    }
    return null;
  }

  spawnBeam(from, to, color = 0x76b900, radius = 0.08, dur = 0.16) {
    const lenPool = this.beamPool.length;
    let slot = null;
    for (let k = 0; k < lenPool; k++) {
      const idx = (this._beamCursor + k) % lenPool;
      if (!this.beamPool[idx].active) {
        slot = this.beamPool[idx];
        this._beamCursor = (idx + 1) % lenPool;
        break;
      }
    }
    if (!slot) {
      slot = this.beamPool[this._beamCursor];
      this._beamCursor = (this._beamCursor + 1) % lenPool;
    }
    const dir = this._tmpA.copy(to).sub(from);
    const len = Math.max(0.1, dir.length());
    slot.active = true;
    slot.life = dur;
    slot.maxLife = dur;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.9;
    slot.mesh.position.copy(from).addScaledVector(dir, 0.5);
    slot.mesh.lookAt(to);
    slot.mesh.scale.set(radius, radius, len);
    slot.mesh.visible = true;
  }

  spawnShockwave(pos, radius, color = 0xf2a516, dur = 0.25) {
    const lenPool = this.shockPool.length;
    let slot = null;
    for (let k = 0; k < lenPool; k++) {
      const idx = (this._shockCursor + k) % lenPool;
      if (!this.shockPool[idx].active) {
        slot = this.shockPool[idx];
        this._shockCursor = (idx + 1) % lenPool;
        break;
      }
    }
    if (!slot) {
      slot = this.shockPool[this._shockCursor];
      this._shockCursor = (this._shockCursor + 1) % lenPool;
    }
    slot.active = true;
    slot.life = dur;
    slot.maxLife = dur;
    slot.baseScale = radius;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.85;
    slot.mesh.position.set(pos.x, pos.y + 0.08, pos.z);
    slot.mesh.scale.setScalar(radius);
    slot.mesh.visible = true;
  }

  // Sambaran petir zig-zag 3D realistis (ZERO Vector3 & ZERO geometry alloc!)
  spawnJaggedLightning(from, to, color = 0x6ef2ff, thickness = 0.12, dur = 0.22) {
    const segs = 6;
    const pts = this._lightningPts;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const p = pts[i].lerpVectors(from, to, f);
      if (i > 0 && i < segs) {
        const spread = 0.55 * Math.sin(f * Math.PI);
        p.x += (Math.random() - 0.5) * spread * 2;
        p.y += (Math.random() - 0.5) * spread * 1.4;
        p.z += (Math.random() - 0.5) * spread * 2;
      }
    }
    for (let i = 0; i < segs; i++) {
      this.spawnBeam(pts[i], pts[i + 1], color, thickness, dur);
      if (i % 2 === 0) this.spawnBeam(pts[i], pts[i + 1], 0xffffff, thickness * 0.45, dur * 0.85);
    }
  }

  // Efek tebasan sabit RPG bercahaya 3D pooled
  spawnSlashArc(origin, dir, tilt = 0.3, radius = 2.6, color = 0xff5a18, dur = 0.2) {
    const lenPool = this.slashPool.length;
    let slot = null;
    for (let k = 0; k < lenPool; k++) {
      const idx = (this._slashCursor + k) % lenPool;
      if (!this.slashPool[idx].active) {
        slot = this.slashPool[idx];
        this._slashCursor = (idx + 1) % lenPool;
        break;
      }
    }
    if (!slot) {
      slot = this.slashPool[this._slashCursor];
      this._slashCursor = (this._slashCursor + 1) % lenPool;
    }
    slot.active = true;
    slot.life = dur;
    slot.maxLife = dur;
    slot.baseScale = radius;
    slot.mat.color.setHex(color);
    slot.mat.opacity = 0.92;
    slot.mesh.position.copy(origin).addScaledVector(dir, 1.35);
    slot.mesh.lookAt(this._tmpC.copy(origin).addScaledVector(dir, 10));
    slot.mesh.rotateX(Math.PI / 2);
    slot.mesh.rotateY(tilt);
    slot.mesh.scale.setScalar(radius);
    slot.mesh.visible = true;
  }

  // Ledakan 3D multi-lapisan detail pooled (ZERO MeshBasicMaterial alloc/dispose!)
  spawnDetailedExplosion(pos, radius, baseDmg, targets, isNuke = false) {
    const px = pos.x;
    const py = Math.max(0.25, pos.y);
    const pz = pos.z;
    const p = this._tmpF.set(px, py, pz);
    this.game.audio.explosion(isNuke);
    this.game.camRig.shake(isNuke ? 0.95 : 0.55);
    this.game.input.rumble(isNuke ? 420 : 210, isNuke ? 0.9 : 0.45, isNuke ? 1.0 : 0.78);

    const half = MAX_EXPLOSIONS >> 1;
    const addSphere = (color, startR, endR, dur, riseY, additive = false, offX = 0, offY = 0, offZ = 0) => {
      const startIdx = additive ? 0 : half;
      const endIdx = additive ? half : MAX_EXPLOSIONS;
      let slot = null;
      let oldest = null;
      let maxAge = -1;
      for (let i = startIdx; i < endIdx; i++) {
        const s = this.expPool[i];
        if (!s.active) { slot = s; break; }
        const age = s.t / s.dur;
        if (age > maxAge) { maxAge = age; oldest = s; }
      }
      if (!slot) slot = oldest;
      slot.active = true;
      slot.t = 0;
      slot.dur = dur;
      slot.startR = startR;
      slot.endR = endR;
      slot.riseY = riseY;
      slot.baseOp = additive ? 0.95 : 0.78;
      slot.mat.color.setHex(color);
      slot.mat.opacity = slot.baseOp;
      slot.mesh.position.set(px + offX, py + offY, pz + offZ);
      slot.mesh.scale.setScalar(startR);
      slot.mesh.visible = true;
    };

    // 1. Ledakan 3D 12-Frame Timeframe (model 3D utama!) + kilat inti menyilaukan
    const played3D = this.spawnTimeframeExplosion(p, radius, { isNuke });
    addSphere(0xfffbe0, radius * 0.16, radius * 0.58, 0.20, 0.35, true);
    if (!played3D) {
      // Fallback bola api sementara assets/timeframe_explosion.glb masih dimuat
      addSphere(0xff5212, radius * 0.22, radius * 0.92, isNuke ? 0.85 : 0.52, isNuke ? 2.4 : 1.1, true);
      const puffCount = isNuke ? 9 : 6;
      for (let i = 0; i < puffCount; i++) {
        const ang = (i / puffCount) * Math.PI * 2;
        const d = radius * 0.32;
        addSphere(
          i % 3 === 0 ? 0xff941a : 0x2a2626,
          radius * 0.16,
          radius * (0.48 + (i % 3) * 0.12),
          isNuke ? 1.25 : 0.82,
          isNuke ? 4.8 : 2.5,
          i % 3 === 0,
          Math.cos(ang) * d,
          0.3 + (i % 2) * 0.5,
          Math.sin(ang) * d
        );
      }
    } else if (isNuke) {
      // Tambahan kilat plasma atas ekstra megah untuk Tactical Nuke!
      addSphere(0xff8c1a, radius * 0.28, radius * 1.05, 0.45, 3.2, true, 0, 1.8, 0);
    }

    // 4. Cincin gelombang kejut ganda & hujan percikan bara api
    this.spawnShockwave(p, radius, 0xff5a12, isNuke ? 0.55 : 0.34);
    this.spawnShockwave(p, radius * 0.7, 0xffe44d, isNuke ? 0.45 : 0.26);
    this.spawnBurst(p, 0xffe040, isNuke ? 28 : 16, isNuke ? 14 : 9, 0.9, 10);
    this.spawnBurst(p, 0xff4512, isNuke ? 24 : 14, isNuke ? 12 : 8, 1.0, 12);
    this.spawnBurst(p, 0x222020, 8, 7, 0.85, 16);

    // 5. Damage splash area ke semua musuh dalam radius ledakan
    if (baseDmg > 0 && targets) {
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!t.alive) continue;
        const dx = t.pos.x - px;
        const dz = t.pos.z - pz;
        const maxR = radius + (t.radius || 0.6);
        const d2 = dx * dx + dz * dz;
        if (d2 > maxR * maxR) continue;
        const dist = Math.sqrt(d2);
        const falloff = Math.max(0.55, 1 - (dist / (radius + 1)) * 0.45);
        const dmg = Math.max(1, Math.round(baseDmg * falloff));
        const dir = dist > 0.05 ? this._tmpE.set(dx / dist, 0, dz / dist) : this._tmpE.set(0, 0, 1);
        this.damageTarget(t, dmg, isNuke || dist < radius * 0.35, isNuke ? 'crit' : 'normal', dir, isNuke ? 2.2 : 1.5);
      }
    }
  }

  // ---------- Damage Numbers (DOM Object Pool — ZERO createElement/removeChild!) ----------
  spawnDamageNumber(worldPos, text, type = 'normal') {
    const len = this.dmgPool.length;
    if (len === 0) return;
    let slot = null;
    for (let k = 0; k < len; k++) {
      const idx = (this._dmgCursor + k) % len;
      if (!this.dmgPool[idx].active) {
        slot = this.dmgPool[idx];
        this._dmgCursor = (idx + 1) % len;
        break;
      }
    }
    if (!slot) {
      slot = this.dmgPool[this._dmgCursor];
      this._dmgCursor = (this._dmgCursor + 1) % len;
    }
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.85;
    slot.pos.set(
      worldPos.x + (Math.random() - 0.5) * 0.6,
      worldPos.y + 1.4,
      worldPos.z + (Math.random() - 0.5) * 0.6
    );
    const cls = 'dmg-num ' + type;
    if (slot.el.className !== cls) slot.el.className = cls;
    slot.el.textContent = text;
  }

  // ---------- Hitung titik 3D dunia tepat di bawah Crosshair bergerak ----------
  updateAim(targets, colliders) {
    this._lastColliders = colliders || null;
    const game = this.game;
    const role = game.data.role;
    if (!isFreeAimRole(role)) {
      this.aimTarget = null;
      return;
    }
    const inp = game.input;
    const cam = game.camera;
    const player = game.player;
    cam.updateMatrixWorld();
    this._ndc.set(inp.aimX * 2 - 1, -(inp.aimY * 2 - 1));
    this._raycaster.setFromCamera(this._ndc, cam);
    const ray = this._raycaster.ray;

    let bestDist = 60;
    let lockedEnemy = null;
    const camToPlayer = cam.position.distanceTo(player.pos);
    const minWorldDist = Math.max(1.2, camToPlayer * 0.55);

    // 1. Prioritas tertinggi: musuh / boss tepat di garis crosshair (aim-assist lebih lebar utk controller!)
    const assistPad = inp.activeDevice !== 'kbm' ? 0.88 : 0.52;
    if (targets && targets.length > 0) {
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!t.alive) continue;
        const cy = t.pos.y + (t.height || 1.7) * 0.54;
        this._sphere.center.set(t.pos.x, cy, t.pos.z);
        this._sphere.radius = (t.radius || 0.7) + assistPad;
        if (ray.intersectSphere(this._sphere, this._hitPt)) {
          const d = ray.origin.distanceTo(this._hitPt);
          if (d > 1.0 && d < bestDist) {
            bestDist = d;
            lockedEnemy = t;
            this.aimPoint.copy(this._sphere.center);
          }
        }
      }
    }

    // 2. Dinding / halangan (gunakan Spatial Hash Grid sepanjang koridor ray agar tidak scan semua box!)
    if (!lockedEnemy && colliders && colliders.length > 0) {
      const endX = ray.origin.x + ray.direction.x * bestDist;
      const endZ = ray.origin.z + ray.direction.z * bestDist;
      const nearCols = queryCollidersAABB(
        colliders,
        Math.min(ray.origin.x, endX) - 1,
        Math.min(ray.origin.z, endZ) - 1,
        Math.max(ray.origin.x, endX) + 1,
        Math.max(ray.origin.z, endZ) + 1,
        this._colBuf
      );
      for (let i = 0; i < nearCols.length; i++) {
        if (ray.intersectBox(nearCols[i], this._hitPt)) {
          const d = ray.origin.distanceTo(this._hitPt);
          if (d > minWorldDist && d < bestDist) {
            bestDist = d;
            this.aimPoint.copy(this._hitPt);
          }
        }
      }
    }

    // 3. Bidang lantai (jika crosshair diarahkan ke bawah)
    if (!lockedEnemy && ray.direction.y < -0.015) {
      const groundY = (player ? player.groundY : 0) + 0.14;
      const t = (groundY - ray.origin.y) / ray.direction.y;
      if (t > minWorldDist && t < bestDist) {
        bestDist = t;
        this.aimPoint.copy(ray.origin).addScaledVector(ray.direction, t);
      }
    }

    // 4. Fallback cakrawala jauh
    if (!lockedEnemy && bestDist >= 60) {
      this.aimPoint.copy(ray.origin).addScaledVector(ray.direction, 55);
    }
    this.aimTarget = lockedEnemy;
  }

  // ---------- Arah bidik dari asal senjata menuju titik Crosshair 3D ----------
  _aimDirection(origin = null) {
    if (origin && isFreeAimRole(this.game.data.role)) {
      const dir = this.aimPoint.clone().sub(origin);
      if (dir.lengthSq() >= 0.36) return dir.normalize();
      return this._raycaster.ray.direction.clone().normalize();
    }
    return new THREE.Vector3(0, 0, -1).applyQuaternion(this.game.camera.quaternion).normalize();
  }

  _rollDamage(base, stats, extraCrit = 0) {
    const crit = Math.random() < Math.min(0.95, stats.crit + extraCrit);
    let dmg = Math.round(base * stats.dmgMul * (crit ? 1.65 : 1));
    if (this.game.admin && this.game.admin.dmg10x) dmg *= 10;
    return { dmg, crit };
  }

  // ---------- Tembakan Sinar Laser Optik Ruby-Quartz Cyclops X-Men ----------
  _fireOpticBeam(origin, dir, range, hitWidth, baseDmg, stats, targets, opts = {}) {
    const d = dir.clone().normalize();
    let maxDist = range;
    const colls = this._lastColliders;
    if (colls && colls.length > 0 && !opts.ignoreWalls) {
      const ray = new THREE.Ray(origin, d);
      const hitPt = new THREE.Vector3();
      for (let i = 0; i < colls.length; i++) {
        if (ray.intersectBox(colls[i], hitPt)) {
          const dist = origin.distanceTo(hitPt);
          if (dist > 0.6 && dist < maxDist) maxDist = dist;
        }
      }
    }
    const end = origin.clone().addScaledVector(d, maxDist);
    const outerR = opts.outerR || 0.16;
    const innerR = opts.innerR || 0.07;
    const dur = opts.dur || 0.18;

    // 2 Lapisan sinar laser: selubung merah delima + inti putih-merah menyilaukan!
    this.spawnBeam(origin, end, 0xff0022, outerR, dur);
    this.spawnBeam(origin, end, 0xffd1da, innerR, dur * 0.85);
    this.spawnBurst(origin, 0xff2244, opts.mega ? 12 : 4, 4, 0.55, 2);
    this.spawnBurst(end, 0xff1e2e, opts.mega ? 26 : 10, opts.mega ? 11 : 6, opts.mega ? 1.0 : 0.65, 8);
    if (opts.mega) {
      this.spawnShockwave(end, 6.4, 0xff0022, 0.48);
      this.spawnShockwave(end, 4.2, 0xffccd5, 0.34);
    } else {
      this.spawnShockwave(end, 1.8, 0xff1e2e, 0.2);
    }

    // Hit detection tembus sepanjang lintasan sinar laser (knockback konkusi khas Cyclops!)
    const hitSet = opts.sharedHits || new Set();
    const flatDir = new THREE.Vector3(d.x, 0, d.z);
    if (flatDir.lengthSq() > 0.001) flatDir.normalize();
    else flatDir.set(0, 0, 1);
    const toE = new THREE.Vector3();
    for (const t of targets) {
      if (!t.alive || hitSet.has(t)) continue;
      const ey = t.pos.y + (t.height || 1.7) * 0.52;
      toE.set(t.pos.x - origin.x, ey - origin.y, t.pos.z - origin.z);
      const proj = toE.dot(d);
      if (proj < 0 || proj > maxDist + (t.radius || 0.7)) continue;
      const cx = origin.x + d.x * proj - t.pos.x;
      const cy = origin.y + d.y * proj - ey;
      const cz = origin.z + d.z * proj - t.pos.z;
      const perp = Math.hypot(cx, cy, cz);
      if (perp > hitWidth + (t.radius || 0.7)) continue;
      hitSet.add(t);
      const { dmg, crit } = this._rollDamage(baseDmg, stats, opts.extraCrit || 0);
      this.damageTarget(
        t,
        dmg,
        crit || !!opts.forceCrit,
        (crit || opts.forceCrit) ? 'crit' : 'normal',
        flatDir,
        opts.knockback || 1.35
      );
      this.spawnBurst(new THREE.Vector3(t.pos.x, ey, t.pos.z), 0xff1e2e, opts.mega ? 14 : 7, 7, 0.7, 6);
    }
    return end;
  }

  // ---------- Serangan Dasar 4 Role ----------
  tryAttack(targets) {
    const game = this.game;
    const player = game.player;
    if (this.attackCd > 0 || player.carrying || player.isDefeated) return;
    const role = game.data.role;
    const stats = computeStats(game.data);

    if (role === 'marksman') {
      if (this.reloadT > 0) return;
      if (this.ammo <= 0) {
        this.startReload();
        return;
      }
      this.ammo--;
      this.attackCd = 0.28 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('marksman');
      game.camRig.shake(0.16);

      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
      const dir = this._aimDirection(origin);
      this.crosshairBloom = 1;
      const { dmg, crit } = this._rollDamage(24, stats);
      this.spawnProjectile({
        pos: origin.clone().addScaledVector(dir, 0.8),
        dir,
        speed: 48,
        damage: dmg,
        crit,
        color: 0x2f8cff,
        scaleX: 0.6,
        scaleY: 0.6,
        scaleZ: 2.2,
        life: 1.5
      });
      if (this.ammo <= 0) this.startReload();
      return;
    }

    if (role === 'hacker') {
      this.attackCd = 0.36 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('hacker');
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
      const dir = this._aimDirection(origin);
      this.crosshairBloom = 0.85;
      const { dmg, crit } = this._rollDamage(20, stats);
      this.spawnProjectile({
        pos: origin.clone().addScaledVector(dir, 0.8),
        dir,
        speed: 24,
        damage: dmg,
        crit,
        homing: true,
        color: 0x19d3a2,
        scaleX: 1.1,
        scaleY: 1.1,
        scaleZ: 1.1,
        life: 2.4
      });
      return;
    }

    if (role === 'assassin') {
      this.attackCd = 0.24 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('assassin');
      const fx = Math.sin(player.facing);
      const fz = Math.cos(player.facing);
      const fwd = new THREE.Vector3(fx, 0, fz);
      const slashPos = player.pos.clone().add(new THREE.Vector3(fx * 1.4, 1.1, fz * 1.4));
      this.spawnBurst(slashPos, 0xe8384f, 5, 3, 0.55, 2);

      for (const t of targets) {
        if (!t.alive) continue;
        const toT = this._tmpA.copy(t.pos).sub(player.pos);
        const dist = Math.hypot(toT.x, toT.z);
        if (dist > 3.1 + (t.radius || 0.6)) continue;
        toT.y = 0;
        if (dist > 0.01) toT.divideScalar(dist);
        if (fwd.dot(toT) < 0.2) continue;

        // Cek backstab: pemain berada di belakang musuh (arah hadap musuh searah dengan vektor pemain->musuh)
        const eFwdX = Math.sin(t.facing || 0);
        const eFwdZ = Math.cos(t.facing || 0);
        const backstab = (toT.x * eFwdX + toT.z * eFwdZ) > 0.35;
        let { dmg, crit } = this._rollDamage(26, stats);
        if (backstab) dmg = Math.round(dmg * 1.5);
        this.damageTarget(t, dmg, crit, backstab ? 'backstab' : (crit ? 'crit' : 'normal'), fwd);
      }
      return;
    }

    if (role === 'guardian') {
      // Mjolnir (tanpa perisai): hantaman petir + MENEMBAKKAN PETIR ZIG-ZAG 3D LANGSUNG KE ARAH MUSUH!
      this.attackCd = 0.52 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('guardian');
      game.audio.thunder();
      game.camRig.shake(0.28);
      game.input.rumble(140, 0.4, 0.65);

      const fx = Math.sin(player.facing);
      const fz = Math.cos(player.facing);
      const handOrigin = player.getHandWorldPos('right', new THREE.Vector3());
      const meleeCenter = player.pos.clone().add(new THREE.Vector3(fx * 2.0, 0, fz * 2.0));
      this.spawnShockwave(meleeCenter, 3.4, 0x38c9ff, 0.28);
      this.spawnBurst(handOrigin, 0x70f4ff, 10, 5, 0.7, 4);

      // Cari musuh terdekat dalam jarak 19 m di depan / sekitar pemain untuk disambar petir Mjolnir!
      const hitMelee = new Set();
      let primary = null;
      let bestScore = Infinity;
      for (const t of targets) {
        if (!t.alive) continue;
        const dx = t.pos.x - player.pos.x;
        const dz = t.pos.z - player.pos.z;
        const dist = Math.hypot(dx, dz);
        // Damage melee jika dekat
        if (Math.hypot(t.pos.x - meleeCenter.x, t.pos.z - meleeCenter.z) <= 3.5 + (t.radius || 0.6)) {
          hitMelee.add(t);
          const { dmg, crit } = this._rollDamage(36, stats);
          const dir = new THREE.Vector3(dx, 0, dz).normalize();
          this.damageTarget(t, dmg, crit, crit ? 'crit' : 'normal', dir, 1.5);
        }
        if (dist <= 19) {
          const dot = (dx * fx + dz * fz) / (dist || 1);
          const score = dist - dot * 6;
          if (score < bestScore) { bestScore = score; primary = t; }
        }
      }

      if (primary) {
        // Tembakkan sambaran petir zig-zag dari Mjolnir tepat ke musuh target!
        const tPos = primary.pos.clone().add(new THREE.Vector3(0, (primary.height || 1.7) * 0.55, 0));
        this.spawnJaggedLightning(handOrigin, tPos, 0x38e8ff, 0.14, 0.24);
        this.spawnShockwave(primary.pos, 2.4, 0x6ef2ff, 0.25);
        this.spawnBurst(tPos, 0x9cf7ff, 14, 7, 0.75, 6);
        if (!hitMelee.has(primary)) {
          const { dmg, crit } = this._rollDamage(34, stats, 0.1);
          const kdir = new THREE.Vector3(primary.pos.x - player.pos.x, 0, primary.pos.z - player.pos.z).normalize();
          this.damageTarget(primary, dmg, crit, crit ? 'crit' : 'normal', kdir, 1.1);
        }
        // Rantai petir menyambar 1 musuh terdekat lain di sekitar target pertama!
        let chainT = null;
        let chainD = 7.5;
        for (const t of targets) {
          if (!t.alive || t === primary) continue;
          const d = t.pos.distanceTo(primary.pos);
          if (d < chainD) { chainD = d; chainT = t; }
        }
        if (chainT) {
          const cPos = chainT.pos.clone().add(new THREE.Vector3(0, (chainT.height || 1.7) * 0.55, 0));
          this.spawnJaggedLightning(tPos, cPos, 0x70f4ff, 0.1, 0.22);
          this.spawnBurst(cPos, 0x70f4ff, 10, 6, 0.65, 6);
          const { dmg, crit } = this._rollDamage(26, stats);
          this.damageTarget(chainT, dmg, crit, crit ? 'crit' : 'normal', null, 0.7);
        }
      } else {
        // Tidak ada musuh dekat: tembakkan sambaran petir Mjolnir 16 m ke depan!
        const aimDir = new THREE.Vector3(0, 0, -1).applyQuaternion(game.camera.quaternion).normalize();
        const endPt = handOrigin.clone().addScaledVector(aimDir, 15.5);
        endPt.y = Math.max(0.25, endPt.y);
        this.spawnJaggedLightning(handOrigin, endPt, 0x38e8ff, 0.14, 0.24);
        this.spawnShockwave(endPt, 2.4, 0x6ef2ff, 0.25);
        this.spawnBurst(endPt, 0x9cf7ff, 12, 6, 0.7, 6);
      }
      return;
    }

    if (role === 'rpg') {
      // Tembakan Roket RPG dengan asap knalpot & ledakan 3D detail!
      this.attackCd = 0.9 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('rpg');
      game.camRig.shake(0.32);
      game.input.rumble(140, 0.4, 0.65);
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
      const dir = this._aimDirection(origin);
      this.crosshairBloom = 1;
      const muzzle = origin.clone().addScaledVector(dir, 1.15);
      // Asap & kilat moncong peluncur RPG
      this.spawnBurst(muzzle, 0xff9d1a, 8, 4, 0.65, 2);
      this.spawnBurst(origin.clone().addScaledVector(dir, -0.7), 0x888888, 6, 3, 0.75, 1);
      const { dmg, crit } = this._rollDamage(48, stats);
      this.spawnProjectile({
        pos: muzzle,
        dir,
        speed: 34,
        damage: dmg,
        crit,
        radius: 0.48,
        explosiveRadius: 4.8,
        trailSmoke: true,
        color: 0xff5a12,
        scaleX: 1.1,
        scaleY: 1.1,
        scaleZ: 2.6,
        life: 3.0
      });
      return;
    }

    if (role === 'sword') {
      // Blades of Chaos: Kombo 3-Hit Action-RPG Impact (Tebasan Sabit Api 3D + Lempar Rantai + Finisher X-Cross)!
      this.attackCd = 0.32 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('sword');
      const comboStep = this.swordComboT > 0 ? (this.swordCombo + 1) % 3 : 0;
      this.swordCombo = comboStep;
      this.swordComboT = 1.15;
      const isFinisher = comboStep === 2;

      game.camRig.shake(isFinisher ? 0.36 : 0.22);
      game.input.rumble(isFinisher ? 150 : 80, isFinisher ? 0.55 : 0.3, isFinisher ? 0.75 : 0.4);
      this.crosshairBloom = isFinisher ? 1.0 : 0.9;

      const sideIdx = this.chaosSide;
      this.chaosSide = 1 - this.chaosSide;
      const ct = this.chaosThrows[sideIdx];
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.32, 0));
      const aim = this._aimDirection(origin);
      aim.y = Math.max(-0.55, Math.min(0.55, aim.y));
      aim.normalize();

      // Efek Slash Arc RPG bercahaya di udara saat Left-Click!
      if (isFinisher) {
        this.spawnSlashArc(origin, aim, 0.55, 3.6, 0xff3b00, 0.24);
        this.spawnSlashArc(origin, aim, -0.55, 3.6, 0xffd23f, 0.24);
        const impactPt = player.pos.clone().addScaledVector(aim.clone().setY(0).normalize(), 3.2);
        this.spawnShockwave(impactPt, 4.2, 0xff5a18, 0.32);
        this.spawnBurst(impactPt.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xff6a1a, 18, 8.5, 0.9, 8);
      } else {
        this.spawnSlashArc(origin, aim, sideIdx === 0 ? 0.38 : -0.38, 2.8, 0xff6a1a, 0.19);
        this.spawnBurst(origin.clone().addScaledVector(aim, 1.8), 0xffa62b, 8, 5, 0.6, 5);
      }

      // Impact RPG jarak dekat langsung ke musuh di depan tebasan
      const flatAim = aim.clone().setY(0);
      if (flatAim.lengthSq() > 0.001) flatAim.normalize();
      for (const t of targets) {
        if (!t.alive) continue;
        const dx = t.pos.x - player.pos.x;
        const dz = t.pos.z - player.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > (isFinisher ? 4.4 : 3.4) + (t.radius || 0.6)) continue;
        if ((dx * flatAim.x + dz * flatAim.z) / (d || 1) < 0.15) continue;
        const { dmg, crit } = this._rollDamage(isFinisher ? 44 : 24, stats, isFinisher ? 0.25 : 0.05);
        this.damageTarget(t, dmg, crit || isFinisher, isFinisher ? 'crit' : (crit ? 'crit' : 'normal'), flatAim, isFinisher ? 1.9 : 1.1);
        this.spawnShockwave(t.pos, isFinisher ? 2.6 : 1.7, 0xff5a18, 0.22);
      }

      const { dmg, crit } = this._rollDamage(isFinisher ? 46 : 32, stats, isFinisher ? 0.2 : 0);
      ct.active = true;
      ct.mode = 'whip';
      ct.t = 0;
      ct.dur = Math.max(0.24, 0.38 / stats.atkSpeed);
      ct.dir.copy(aim);
      ct.rightVec.set(-aim.z, 0, aim.x);
      if (ct.rightVec.lengthSq() < 0.0001) ct.rightVec.set(1, 0, 0);
      else ct.rightVec.normalize();
      ct.reach = isFinisher ? 12.0 : 10.5;
      ct.arcSign = sideIdx === 0 ? 1 : -1;
      ct.damage = dmg;
      ct.crit = crit;
      ct.hitSet.clear();
      ct.blade.visible = true;
      for (const l of ct.links) l.visible = true;
      if (ct.side === 'right') player.hideRightBlade = true;
      else player.hideLeftBlade = true;
      return;
    }

    if (role === 'cyclops') {
      // Kacamata Laser Ruby-Quartz Cyclops X-Men: sinar laser merah instan menembus musuh ke arah crosshair!
      this.attackCd = 0.24 / stats.atkSpeed;
      player.playAttack(1 / stats.atkSpeed);
      game.audio.attack('cyclops');
      game.camRig.shake(0.15);
      game.input.rumble(65, 0.28, 0.36);
      this.crosshairBloom = 0.92;
      const origin = player.pos.clone().add(new THREE.Vector3(Math.sin(player.facing) * 0.34, 1.79, Math.cos(player.facing) * 0.34));
      const dir = this._aimDirection(origin);
      this._fireOpticBeam(origin, dir, 44, 0.85, 28, stats, targets, {
        outerR: 0.16,
        innerR: 0.07,
        dur: 0.18,
        extraCrit: 0.1,
        knockback: 1.4
      });
    }
  }

  startReload() {
    if (this.reloadT > 0 || this.ammo >= this.maxAmmo) return;
    this.reloadT = 1.2;
    this.game.audio.reload();
  }

  // ---------- Skill Q 4 Role ----------
  trySkill(targets) {
    const game = this.game;
    const player = game.player;
    if (this.skillCd > 0 || player.isDefeated) return;
    const roleId = game.data.role;
    const role = ROLES[roleId];
    const stats = computeStats(game.data);

    this.skillCd = role.skillCd;
    game.audio.skill(roleId);

    if (roleId === 'assassin') {
      // Shadow Dash: dash 8 m, kebal 0.3 detik
      const yaw = game.camRig.yaw;
      this.dashDir.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
      this.dashT = 0.25; // 32 m/s * 0.25 s = 8 m
      player.invulnT = Math.max(player.invulnT, 0.3);
      this.spawnBurst(player.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xe8384f, 14, 5, 0.7, 4);
      game.camRig.shake(0.2);
    } else if (roleId === 'marksman') {
      // Overcharge Shot: tembakan tembus 3x damage tepat ke arah crosshair
      player.playAttack(0.9);
      game.camRig.shake(0.45);
      this.crosshairBloom = 1;
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
      const dir = this._aimDirection(origin);
      const end = origin.clone().addScaledVector(dir, 45);
      this.spawnBeam(origin, end, 0x76b900, 0.16, 0.3);
      const { dmg, crit } = this._rollDamage(72, stats, 0.15);
      this.spawnProjectile({
        pos: origin.clone().addScaledVector(dir, 0.7),
        dir,
        speed: 70,
        damage: dmg,
        crit,
        pierce: true,
        radius: 0.75,
        color: 0x8fe000,
        scaleX: 1.4,
        scaleY: 1.4,
        scaleZ: 3.4,
        life: 0.9
      });
    } else if (roleId === 'guardian') {
      // Thunder Surge (tanpa perisai!): Armor Petir -70% DMG selama 3.5 detik + sambaran petir berantai ke hingga 4 musuh!
      this.shieldWallT = 3.5;
      player.guardPose = 0.7;
      game.audio.thunder();
      game.camRig.shake(0.42);
      game.input.rumble(240, 0.6, 0.8);
      this.spawnShockwave(player.pos, 4.5, 0x38e8ff, 0.4);
      const handOrigin = player.getHandWorldPos('right', new THREE.Vector3());
      const near = targets
        .filter((t) => t.alive && t.pos.distanceTo(player.pos) <= 18)
        .sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos))
        .slice(0, 4);
      if (near.length > 0) {
        for (const t of near) {
          const tp = t.pos.clone().add(new THREE.Vector3(0, (t.height || 1.7) * 0.55, 0));
          this.spawnJaggedLightning(handOrigin, tp, 0x6ef2ff, 0.15, 0.3);
          this.spawnShockwave(t.pos, 2.5, 0x38e8ff, 0.28);
          this.spawnBurst(tp, 0x9cf7ff, 14, 7, 0.8, 6);
          const { dmg, crit } = this._rollDamage(46, stats, 0.15);
          this.damageTarget(t, dmg, crit, 'crit', null, 1.2);
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + player.facing;
          const end = player.pos.clone().add(new THREE.Vector3(Math.sin(a) * 10, 1.2, Math.cos(a) * 10));
          this.spawnJaggedLightning(handOrigin, end, 0x6ef2ff, 0.14, 0.28);
        }
      }
    } else if (roleId === 'hacker') {
      // Virus Zone: mendarat langsung di titik crosshair (jarak maks 14 m)!
      const toAim = this.aimPoint.clone().sub(player.pos);
      toAim.y = 0;
      const dist = Math.min(14, Math.max(2.5, toAim.length()));
      if (toAim.lengthSq() > 0.01) toAim.normalize();
      else toAim.set(Math.sin(player.facing), 0, Math.cos(player.facing));
      const center = player.pos.clone().addScaledVector(toAim, dist);
      center.y = player.groundY;
      const geo = new THREE.CircleGeometry(5.0, 36);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ color: 0x19d3a2, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(center.x, center.y + 0.06, center.z);
      this.group.add(mesh);
      this.zones.push({
        pos: center,
        radius: 5.0,
        life: 4.0,
        tick: 0,
        dps: Math.round(18 * stats.dmgMul),
        mesh,
        mat
      });
    } else if (roleId === 'sword') {
      // Cyclone of Chaos: lempar KEDUA Blades of Chaos berputar 360° dengan rantai api!
      player.playAttack(1.2);
      game.camRig.shake(0.5);
      this.spawnShockwave(player.pos, 5.2, 0xff4518, 0.45);
      this.spawnBurst(player.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), 0xff4518, 22, 9, 0.95, 6);
      this.spawnBurst(player.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), 0xffbf1a, 14, 7, 0.8, 6);
      const { dmg, crit } = this._rollDamage(64, stats, 0.15);
      for (const ct of this.chaosThrows) {
        ct.active = true;
        ct.mode = 'cyclone';
        ct.t = 0;
        ct.dur = 0.65;
        ct.reach = 5.2;
        ct.damage = dmg;
        ct.crit = crit;
        ct.hitSet.clear();
        ct.blade.visible = true;
        for (const l of ct.links) l.visible = true;
      }
      player.hideRightBlade = true;
      player.hideLeftBlade = true;
    } else if (roleId === 'rpg') {
      // Barrage Salvo (Q): tembak 3 roket RPG beruntun menyebar ke arah crosshair!
      player.playAttack(1.1);
      game.camRig.shake(0.48);
      this.crosshairBloom = 1;
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.55, 0));
      const baseDir = this._aimDirection(origin);
      const rightV = new THREE.Vector3(-baseDir.z, 0, baseDir.x);
      if (rightV.lengthSq() < 0.0001) rightV.set(1, 0, 0);
      else rightV.normalize();
      const { dmg, crit } = this._rollDamage(44, stats, 0.1);
      for (const spread of [-0.14, 0, 0.14]) {
        const d = baseDir.clone().addScaledVector(rightV, spread).normalize();
        this.spawnProjectile({
          pos: origin.clone().addScaledVector(d, 1.1),
          dir: d,
          speed: 32,
          damage: dmg,
          crit,
          radius: 0.45,
          explosiveRadius: 4.5,
          trailSmoke: true,
          color: 0xff9d1a,
          scaleX: 1.0,
          scaleY: 1.0,
          scaleZ: 2.4,
          life: 3.0
        });
      }
    } else if (roleId === 'cyclops') {
      // Optic Sweep (Q): sapuan 5 sinar laser merah Ruby-Quartz selebar 110° mendorong & membakar semua musuh!
      player.playAttack(1.0);
      game.camRig.shake(0.45);
      game.input.rumble(210, 0.55, 0.72);
      this.crosshairBloom = 1;
      const origin = player.pos.clone().add(new THREE.Vector3(Math.sin(player.facing) * 0.34, 1.79, Math.cos(player.facing) * 0.34));
      const baseDir = this._aimDirection(origin);
      const sharedHits = new Set();
      this.spawnShockwave(player.pos, 4.4, 0xff1e2e, 0.36);
      for (const ang of [-0.55, -0.275, 0, 0.275, 0.55]) {
        const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang).normalize();
        this._fireOpticBeam(origin, d, 24, 1.35, 62, stats, targets, {
          outerR: 0.24,
          innerR: 0.1,
          dur: 0.32,
          extraCrit: 0.2,
          knockback: 2.4,
          sharedHits
        });
      }
    }
  }

  // ---------- Skill 2 (Tombol F) Unik Masing-Masing Role ----------
  trySkill2(targets) {
    const game = this.game;
    const player = game.player;
    if (this.skill2Cd > 0 || player.isDefeated) return;
    const roleId = game.data.role;
    const role = ROLES[roleId];
    const stats = computeStats(game.data);

    this.skill2Cd = role.skill2Cd || 9;
    game.audio.skill2(roleId);

    if (roleId === 'assassin') {
      // Phantom Kunai: lempar 5 belati bayangan menembus dalam kipas
      player.playAttack(0.8);
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const fwd = this._aimDirection();
      const rightV = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();
      const { dmg, crit } = this._rollDamage(36, stats, 0.35);
      for (const sp of [-0.26, -0.13, 0, 0.13, 0.26]) {
        const dir = fwd.clone().addScaledVector(rightV, sp).normalize();
        this.spawnProjectile({
          pos: origin.clone().addScaledVector(dir, 0.8),
          dir,
          speed: 44,
          damage: dmg,
          crit,
          pierce: true,
          color: 0xe8384f,
          scaleX: 0.5,
          scaleY: 0.35,
          scaleZ: 2.0,
          life: 1.1
        });
      }
      this.spawnBurst(origin, 0xe8384f, 10, 5, 0.6);
    } else if (roleId === 'marksman') {
      // Micro-Missiles: 4 misil pelacak meledak di arah crosshair
      player.playAttack(0.9);
      this.crosshairBloom = 1;
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.65, 0));
      const fwd = this._aimDirection(origin);
      const rightV = new THREE.Vector3(-fwd.z, 0, fwd.x);
      if (rightV.lengthSq() < 0.0001) rightV.set(1, 0, 0);
      else rightV.normalize();
      const { dmg, crit } = this._rollDamage(34, stats, 0.1);
      for (const sp of [-0.3, -0.1, 0.1, 0.3]) {
        const dir = fwd.clone().addScaledVector(rightV, sp).add(new THREE.Vector3(0, 0.18, 0)).normalize();
        this.spawnProjectile({
          pos: origin.clone().addScaledVector(rightV, sp * 2),
          dir,
          speed: 28,
          damage: dmg,
          crit,
          homing: true,
          explosiveRadius: 3.0,
          trailSmoke: true,
          color: 0x2f8cff,
          scaleX: 0.75,
          scaleY: 0.75,
          scaleZ: 1.8,
          life: 2.6
        });
      }
    } else if (roleId === 'guardian') {
      // Bifrost Thunder: sambaran petir zig-zag Mjolnir raksasa dari langit langsung ke arah musuh terdekat!
      player.playAttack(1.1);
      game.audio.thunder();
      game.camRig.shake(0.75);
      game.input.rumble(320, 0.75, 0.95);
      let center = player.pos.clone().add(new THREE.Vector3(Math.sin(player.facing) * 4.5, 0, Math.cos(player.facing) * 4.5));
      let bestD = 17;
      for (const t of targets) {
        if (!t.alive) continue;
        const d = t.pos.distanceTo(player.pos);
        if (d < bestD) { bestD = d; center = t.pos.clone(); }
      }
      this.spawnJaggedLightning(center.clone().add(new THREE.Vector3(0, 26, 0)), center, 0x70f4ff, 0.42, 0.45);
      this.spawnBeam(center.clone().add(new THREE.Vector3(0, 26, 0)), center, 0xffffff, 0.24, 0.36);
      this.spawnShockwave(center, 6.2, 0x38c9ff, 0.5);
      this.spawnShockwave(center, 4.0, 0xffffff, 0.35);
      this.spawnBurst(center.clone().add(new THREE.Vector3(0, 1.0, 0)), 0x70f4ff, 26, 10, 0.95, 8);
      const { dmg, crit } = this._rollDamage(74, stats, 0.2);
      for (const t of targets) {
        if (!t.alive) continue;
        const dx = t.pos.x - center.x;
        const dz = t.pos.z - center.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 6.2 + (t.radius || 0.6)) continue;
        t.slowT = Math.max(t.slowT || 0, 2.5);
        const dir = dist > 0.05 ? new THREE.Vector3(dx / dist, 0, dz / dist) : new THREE.Vector3(0, 0, 1);
        this.damageTarget(t, dmg, crit, 'crit', dir, 2.0);
      }
    } else if (roleId === 'hacker') {
      // System EMP Overdrive: hancurkan semua proyektil musuh, damage & slow 7.2 m, + heal 20% HP!
      game.camRig.shake(0.45);
      this.spawnShockwave(player.pos, 7.2, 0x19d3a2, 0.5);
      this.spawnBurst(player.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), 0x19d3a2, 22, 8, 0.8, 4);
      for (const pr of this.projectiles) {
        if (pr.active && !pr.fromPlayer) {
          this.spawnBurst(pr.pos, 0x19d3a2, 4, 3, 0.4);
          pr.active = false;
          pr.mesh.visible = false;
        }
      }
      const heal = Math.round(player.maxHp * 0.2);
      player.hp = Math.min(player.maxHp, player.hp + heal);
      this.spawnDamageNumber(player.pos, `+${heal} HP`, 'heal');
      const { dmg, crit } = this._rollDamage(48, stats, 0.15);
      for (const t of targets) {
        if (!t.alive) continue;
        if (Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z) <= 7.2 + (t.radius || 0.6)) {
          t.slowT = Math.max(t.slowT || 0, 3.5);
          this.damageTarget(t, dmg, crit, 'virus', null, 0.8);
        }
      }
    } else if (roleId === 'sword') {
      // Spartan Rage Slam: hantaman api magma ke arah bidik crosshair + buff kecepatan 5 detik!
      player.playAttack(1.1);
      player.speedBuffT = Math.max(player.speedBuffT, 5);
      this.crosshairBloom = 1;
      const toAim = this.aimPoint.clone().sub(player.pos);
      toAim.y = 0;
      const dist = Math.min(7.5, Math.max(2.5, toAim.length()));
      if (toAim.lengthSq() > 0.01) toAim.normalize();
      else toAim.set(Math.sin(player.facing), 0, Math.cos(player.facing));
      const center = player.pos.clone().addScaledVector(toAim, dist);
      const { dmg } = this._rollDamage(78, stats, 0.2);
      this.spawnDetailedExplosion(center, 6.5, dmg, targets, false);
    } else if (roleId === 'rpg') {
      // Tactical Nuke Warhead: hulu ledak raksasa ledakan mushroom tepat ke arah crosshair!
      player.playAttack(1.3);
      game.camRig.shake(0.5);
      this.crosshairBloom = 1;
      const origin = player.pos.clone().add(new THREE.Vector3(0, 1.55, 0));
      const dir = this._aimDirection(origin);
      const { dmg, crit } = this._rollDamage(115, stats, 0.25);
      this.spawnProjectile({
        pos: origin.clone().addScaledVector(dir, 1.2),
        dir,
        speed: 25,
        damage: dmg,
        crit,
        radius: 0.72,
        explosiveRadius: 8.5,
        trailSmoke: true,
        isNuke: true,
        color: 0xffe040,
        scaleX: 1.8,
        scaleY: 1.8,
        scaleZ: 3.4,
        life: 3.6
      });
    } else if (roleId === 'cyclops') {
      // Mega Optic Blast (F): lepas pengunci visor & tembakkan meriam laser merah RAKSASA 3.8x DMG menembus semua musuh!
      player.playAttack(1.4);
      game.camRig.shake(0.75);
      game.input.rumble(360, 0.85, 1.0);
      this.crosshairBloom = 1;
      const origin = player.pos.clone().add(new THREE.Vector3(Math.sin(player.facing) * 0.38, 1.79, Math.cos(player.facing) * 0.38));
      const dir = this._aimDirection(origin);
      this.spawnShockwave(player.pos, 5.5, 0xff0022, 0.42);
      const end = this._fireOpticBeam(origin, dir, 48, 2.6, 110, stats, targets, {
        outerR: 0.85,
        innerR: 0.42,
        dur: 0.48,
        extraCrit: 0.5,
        forceCrit: true,
        knockback: 3.2,
        mega: true
      });
      // Ledakan energi optik merah di titik dampak akhir
      const { dmg } = this._rollDamage(55, stats, 0.25);
      for (const t of targets) {
        if (!t.alive) continue;
        const dist = Math.hypot(t.pos.x - end.x, t.pos.z - end.z);
        if (dist <= 6.4 + (t.radius || 0.7)) {
          this.damageTarget(t, dmg, true, 'crit', dir.clone().setY(0).normalize(), 2.4);
        }
      }
    }
  }

  // ===================== COMBAT KHUSUS PLAYER 2 (OFFLINE CO-OP SPLIT SCREEN) =====================
  _aimDirectionP2(origin, targets) {
    const g = this.game;
    const p2 = g.player2;
    const cam2 = g.camera2;
    const base = cam2
      ? new THREE.Vector3(0, 0, -1).applyQuaternion(cam2.quaternion).normalize()
      : new THREE.Vector3(Math.sin(p2.facing), 0, Math.cos(p2.facing)).normalize();
    // Auto-assist lembut ke musuh di depan kamera P2 agar nyaman di controller & keyboard!
    let bestDir = null;
    let bestScore = 0.84;
    if (targets && targets.length > 0) {
      for (const t of targets) {
        if (!t.alive) continue;
        const tp = new THREE.Vector3(t.pos.x, t.pos.y + (t.height || 1.7) * 0.54, t.pos.z);
        const toT = tp.sub(origin);
        const d = toT.length();
        if (d < 0.5 || d > 36) continue;
        toT.divideScalar(d);
        const dot = base.dot(toT);
        if (dot > bestScore) { bestScore = dot; bestDir = toT; }
      }
    }
    return bestDir || base;
  }

  tryAttackP2(targets) {
    const g = this.game;
    const p2 = g.player2;
    const s2 = this.p2;
    if (!p2 || s2.attackCd > 0 || p2.carrying || p2.isDefeated) return;
    const role = g.coop.p2Role || 'sword';
    const stats = computeStats(g.data);

    if (role === 'marksman') {
      s2.attackCd = 0.28 / stats.atkSpeed;
      p2.playAttack(1 / stats.atkSpeed);
      g.audio.attack('marksman');
      if (g.camRig2) g.camRig2.shake(0.14);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
      const dir = this._aimDirectionP2(origin, targets);
      const { dmg, crit } = this._rollDamage(24, stats);
      this.spawnProjectile({ pos: origin.clone().addScaledVector(dir, 0.8), dir, speed: 48, damage: dmg, crit, color: 0x2f8cff, scaleX: 0.6, scaleY: 0.6, scaleZ: 2.2, life: 1.5 });
      return;
    }
    if (role === 'hacker') {
      s2.attackCd = 0.36 / stats.atkSpeed;
      p2.playAttack(1 / stats.atkSpeed);
      g.audio.attack('hacker');
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
      const dir = this._aimDirectionP2(origin, targets);
      const { dmg, crit } = this._rollDamage(20, stats);
      this.spawnProjectile({ pos: origin.clone().addScaledVector(dir, 0.8), dir, speed: 24, damage: dmg, crit, homing: true, color: 0x19d3a2, scaleX: 1.1, scaleY: 1.1, scaleZ: 1.1, life: 2.4 });
      return;
    }
    if (role === 'rpg') {
      s2.attackCd = 0.9 / stats.atkSpeed;
      p2.playAttack(1 / stats.atkSpeed);
      g.audio.attack('rpg');
      if (g.camRig2) g.camRig2.shake(0.28);
      if (g.input2) g.input2.rumble(120, 0.35, 0.6);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
      const dir = this._aimDirectionP2(origin, targets);
      const muzzle = origin.clone().addScaledVector(dir, 1.15);
      this.spawnBurst(muzzle, 0xff9d1a, 8, 4, 0.65, 2);
      const { dmg, crit } = this._rollDamage(48, stats);
      this.spawnProjectile({ pos: muzzle, dir, speed: 34, damage: dmg, crit, radius: 0.48, explosiveRadius: 4.8, trailSmoke: true, color: 0xff5a12, scaleX: 1.1, scaleY: 1.1, scaleZ: 2.6, life: 3.0 });
      return;
    }
    if (role === 'cyclops') {
      s2.attackCd = 0.24 / stats.atkSpeed;
      p2.playAttack(1 / stats.atkSpeed);
      g.audio.attack('cyclops');
      if (g.camRig2) g.camRig2.shake(0.14);
      if (g.input2) g.input2.rumble(65, 0.25, 0.35);
      const origin = p2.pos.clone().add(new THREE.Vector3(Math.sin(p2.facing) * 0.34, 1.79, Math.cos(p2.facing) * 0.34));
      const dir = this._aimDirectionP2(origin, targets);
      this._fireOpticBeam(origin, dir, 44, 0.9, 28, stats, targets, { outerR: 0.16, innerR: 0.07, dur: 0.18, extraCrit: 0.1, knockback: 1.4 });
      return;
    }
    if (role === 'guardian') {
      s2.attackCd = 0.52 / stats.atkSpeed;
      p2.playAttack(1 / stats.atkSpeed);
      g.audio.attack('guardian');
      g.audio.thunder();
      if (g.camRig2) g.camRig2.shake(0.24);
      const fx = Math.sin(p2.facing);
      const fz = Math.cos(p2.facing);
      const handOrigin = p2.getHandWorldPos('right', new THREE.Vector3());
      const center = p2.pos.clone().add(new THREE.Vector3(fx * 2.0, 0, fz * 2.0));
      this.spawnShockwave(center, 3.4, 0x38c9ff, 0.28);
      let primary = null;
      let bestScore = Infinity;
      for (const t of targets) {
        if (!t.alive) continue;
        const dx = t.pos.x - p2.pos.x;
        const dz = t.pos.z - p2.pos.z;
        const dist = Math.hypot(dx, dz);
        if (Math.hypot(t.pos.x - center.x, t.pos.z - center.z) <= 3.5 + (t.radius || 0.6)) {
          const { dmg, crit } = this._rollDamage(36, stats);
          this.damageTarget(t, dmg, crit, crit ? 'crit' : 'normal', new THREE.Vector3(dx, 0, dz).normalize(), 1.4);
        }
        if (dist <= 19) {
          const score = dist - ((dx * fx + dz * fz) / (dist || 1)) * 6;
          if (score < bestScore) { bestScore = score; primary = t; }
        }
      }
      if (primary) {
        const tp = primary.pos.clone().add(new THREE.Vector3(0, (primary.height || 1.7) * 0.55, 0));
        this.spawnJaggedLightning(handOrigin, tp, 0x38e8ff, 0.14, 0.24);
        this.spawnBurst(tp, 0x9cf7ff, 12, 6, 0.7, 6);
        const { dmg, crit } = this._rollDamage(34, stats, 0.1);
        this.damageTarget(primary, dmg, crit, crit ? 'crit' : 'normal', new THREE.Vector3(primary.pos.x - p2.pos.x, 0, primary.pos.z - p2.pos.z).normalize(), 1.1);
      } else {
        const dir = this._aimDirectionP2(handOrigin, targets);
        const end = handOrigin.clone().addScaledVector(dir, 14.5);
        end.y = Math.max(0.25, end.y);
        this.spawnJaggedLightning(handOrigin, end, 0x38e8ff, 0.14, 0.24);
      }
      return;
    }
    if (role === 'sword') {
      s2.attackCd = 0.32 / stats.atkSpeed;
      p2.playAttack(1 / stats.atkSpeed);
      g.audio.attack('sword');
      const step = s2.swordComboT > 0 ? (s2.swordCombo + 1) % 3 : 0;
      s2.swordCombo = step;
      s2.swordComboT = 1.15;
      const fin = step === 2;
      if (g.camRig2) g.camRig2.shake(fin ? 0.32 : 0.18);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.32, 0));
      const aim = this._aimDirectionP2(origin, targets);
      const flat = aim.clone().setY(0);
      if (flat.lengthSq() > 0.001) flat.normalize(); else flat.set(Math.sin(p2.facing), 0, Math.cos(p2.facing));
      this.spawnSlashArc(origin, flat, fin ? 0.5 : (step === 0 ? 0.36 : -0.36), fin ? 3.6 : 2.8, fin ? 0xff3b00 : 0xff6a1a, 0.22);
      if (fin) {
        this.spawnSlashArc(origin, flat, -0.5, 3.6, 0xffd23f, 0.22);
        this.spawnShockwave(p2.pos.clone().addScaledVector(flat, 3.2), 4.0, 0xff5a18, 0.3);
      }
      // Proyektil tebasan api jarak menengah + impact jarak dekat
      for (const t of targets) {
        if (!t.alive) continue;
        const dx = t.pos.x - p2.pos.x;
        const dz = t.pos.z - p2.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > (fin ? 5.2 : 4.2) + (t.radius || 0.6)) continue;
        if ((dx * flat.x + dz * flat.z) / (d || 1) < 0.15) continue;
        const { dmg, crit } = this._rollDamage(fin ? 48 : 30, stats, fin ? 0.25 : 0.08);
        this.damageTarget(t, dmg, crit || fin, fin ? 'crit' : (crit ? 'crit' : 'normal'), flat, fin ? 1.8 : 1.1);
        this.spawnBurst(t.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xff5a18, 10, 6, 0.7, 6);
      }
      const { dmg, crit } = this._rollDamage(fin ? 38 : 26, stats);
      this.spawnProjectile({ pos: origin.clone().addScaledVector(aim, 1.0), dir: aim, speed: 30, damage: dmg, crit, pierce: true, color: 0xff5a18, scaleX: 1.5, scaleY: 0.35, scaleZ: 1.4, life: 0.42 });
      return;
    }
    // Assassin
    s2.attackCd = 0.24 / stats.atkSpeed;
    p2.playAttack(1 / stats.atkSpeed);
    g.audio.attack('assassin');
    const fx = Math.sin(p2.facing);
    const fz = Math.cos(p2.facing);
    const fwd = new THREE.Vector3(fx, 0, fz);
    this.spawnBurst(p2.pos.clone().add(new THREE.Vector3(fx * 1.4, 1.1, fz * 1.4)), 0xe8384f, 5, 3, 0.55, 2);
    for (const t of targets) {
      if (!t.alive) continue;
      const toT = this._tmpA.copy(t.pos).sub(p2.pos);
      const dist = Math.hypot(toT.x, toT.z);
      if (dist > 3.2 + (t.radius || 0.6)) continue;
      toT.y = 0;
      if (dist > 0.01) toT.divideScalar(dist);
      if (fwd.dot(toT) < 0.2) continue;
      const { dmg, crit } = this._rollDamage(28, stats, 0.15);
      this.damageTarget(t, dmg, crit, crit ? 'crit' : 'normal', fwd);
    }
  }

  trySkillP2(targets) {
    const g = this.game;
    const p2 = g.player2;
    const s2 = this.p2;
    if (!p2 || s2.skillCd > 0 || p2.isDefeated) return;
    const roleId = g.coop.p2Role || 'sword';
    const role = ROLES[roleId] || ROLES.sword;
    const stats = computeStats(g.data);
    s2.skillCd = role.skillCd;
    g.audio.skill(roleId);

    if (roleId === 'assassin') {
      const yaw = g.camRig2 ? g.camRig2.yaw : p2.facing;
      s2.dashDir.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();
      s2.dashT = 0.25;
      p2.invulnT = Math.max(p2.invulnT, 0.35);
      this.spawnBurst(p2.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xe8384f, 14, 5, 0.7, 4);
    } else if (roleId === 'marksman') {
      p2.playAttack(0.9);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
      const dir = this._aimDirectionP2(origin, targets);
      this.spawnBeam(origin, origin.clone().addScaledVector(dir, 45), 0x76b900, 0.16, 0.3);
      const { dmg, crit } = this._rollDamage(72, stats, 0.15);
      this.spawnProjectile({ pos: origin.clone().addScaledVector(dir, 0.7), dir, speed: 70, damage: dmg, crit, pierce: true, radius: 0.75, color: 0x8fe000, scaleX: 1.4, scaleY: 1.4, scaleZ: 3.4, life: 0.9 });
    } else if (roleId === 'guardian') {
      s2.shieldWallT = 3.5;
      g.audio.thunder();
      this.spawnShockwave(p2.pos, 4.5, 0x38e8ff, 0.4);
      const ho = p2.getHandWorldPos('right', new THREE.Vector3());
      const near = targets.filter((t) => t.alive && t.pos.distanceTo(p2.pos) <= 18).slice(0, 4);
      for (const t of near) {
        const tp = t.pos.clone().add(new THREE.Vector3(0, (t.height || 1.7) * 0.55, 0));
        this.spawnJaggedLightning(ho, tp, 0x6ef2ff, 0.15, 0.3);
        const { dmg, crit } = this._rollDamage(46, stats, 0.15);
        this.damageTarget(t, dmg, crit, 'crit', null, 1.2);
      }
    } else if (roleId === 'hacker') {
      const dir = new THREE.Vector3(Math.sin(p2.facing), 0, Math.cos(p2.facing));
      const center = p2.pos.clone().addScaledVector(dir, 6.0);
      center.y = p2.groundY;
      const geo = new THREE.CircleGeometry(5.0, 36); geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ color: 0x19d3a2, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(center.x, center.y + 0.06, center.z);
      this.group.add(mesh);
      this.zones.push({ pos: center, radius: 5.0, life: 4.0, tick: 0, dps: Math.round(18 * stats.dmgMul), mesh, mat });
    } else if (roleId === 'sword') {
      p2.playAttack(1.1);
      this.spawnShockwave(p2.pos, 5.4, 0xff4518, 0.45);
      this.spawnBurst(p2.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xff4518, 22, 9, 0.95, 6);
      const { dmg, crit } = this._rollDamage(64, stats, 0.15);
      for (const t of targets) {
        if (!t.alive) continue;
        if (Math.hypot(t.pos.x - p2.pos.x, t.pos.z - p2.pos.z) <= 5.6 + (t.radius || 0.6)) {
          this.damageTarget(t, dmg, crit, 'crit', new THREE.Vector3(t.pos.x - p2.pos.x, 0, t.pos.z - p2.pos.z).normalize(), 1.8);
        }
      }
    } else if (roleId === 'rpg') {
      p2.playAttack(1.1);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.55, 0));
      const baseDir = this._aimDirectionP2(origin, targets);
      const rightV = new THREE.Vector3(-baseDir.z, 0, baseDir.x).normalize();
      const { dmg, crit } = this._rollDamage(44, stats, 0.1);
      for (const sp of [-0.14, 0, 0.14]) {
        const d = baseDir.clone().addScaledVector(rightV, sp).normalize();
        this.spawnProjectile({ pos: origin.clone().addScaledVector(d, 1.1), dir: d, speed: 32, damage: dmg, crit, radius: 0.45, explosiveRadius: 4.5, trailSmoke: true, color: 0xff9d1a, scaleX: 1, scaleY: 1, scaleZ: 2.4, life: 3.0 });
      }
    } else if (roleId === 'cyclops') {
      p2.playAttack(1.0);
      const origin = p2.pos.clone().add(new THREE.Vector3(Math.sin(p2.facing) * 0.34, 1.79, Math.cos(p2.facing) * 0.34));
      const baseDir = this._aimDirectionP2(origin, targets);
      const sharedHits = new Set();
      this.spawnShockwave(p2.pos, 4.4, 0xff1e2e, 0.36);
      for (const ang of [-0.55, -0.275, 0, 0.275, 0.55]) {
        const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang).normalize();
        this._fireOpticBeam(origin, d, 24, 1.35, 62, stats, targets, { outerR: 0.24, innerR: 0.1, dur: 0.32, extraCrit: 0.2, knockback: 2.4, sharedHits });
      }
    }
  }

  trySkill2P2(targets) {
    const g = this.game;
    const p2 = g.player2;
    const s2 = this.p2;
    if (!p2 || s2.skill2Cd > 0 || p2.isDefeated) return;
    const roleId = g.coop.p2Role || 'sword';
    const role = ROLES[roleId] || ROLES.sword;
    const stats = computeStats(g.data);
    s2.skill2Cd = role.skill2Cd || 9;
    g.audio.skill2(roleId);

    if (roleId === 'assassin') {
      p2.playAttack(0.8);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const fwd = this._aimDirectionP2(origin, targets);
      const rightV = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();
      const { dmg, crit } = this._rollDamage(36, stats, 0.35);
      for (const sp of [-0.26, -0.13, 0, 0.13, 0.26]) {
        const dir = fwd.clone().addScaledVector(rightV, sp).normalize();
        this.spawnProjectile({ pos: origin.clone().addScaledVector(dir, 0.8), dir, speed: 44, damage: dmg, crit, pierce: true, color: 0xe8384f, scaleX: 0.5, scaleY: 0.35, scaleZ: 2.0, life: 1.1 });
      }
    } else if (roleId === 'marksman') {
      p2.playAttack(0.9);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.65, 0));
      const fwd = this._aimDirectionP2(origin, targets);
      const rightV = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();
      const { dmg, crit } = this._rollDamage(34, stats, 0.1);
      for (const sp of [-0.3, -0.1, 0.1, 0.3]) {
        const dir = fwd.clone().addScaledVector(rightV, sp).add(new THREE.Vector3(0, 0.18, 0)).normalize();
        this.spawnProjectile({ pos: origin.clone().addScaledVector(rightV, sp * 2), dir, speed: 28, damage: dmg, crit, homing: true, explosiveRadius: 3.0, trailSmoke: true, color: 0x2f8cff, scaleX: 0.75, scaleY: 0.75, scaleZ: 1.8, life: 2.6 });
      }
    } else if (roleId === 'guardian') {
      p2.playAttack(1.1);
      g.audio.thunder();
      let center = p2.pos.clone().add(new THREE.Vector3(Math.sin(p2.facing) * 4.5, 0, Math.cos(p2.facing) * 4.5));
      let bestD = 17;
      for (const t of targets) { if (t.alive && t.pos.distanceTo(p2.pos) < bestD) { bestD = t.pos.distanceTo(p2.pos); center = t.pos.clone(); } }
      this.spawnJaggedLightning(center.clone().add(new THREE.Vector3(0, 26, 0)), center, 0x70f4ff, 0.42, 0.45);
      this.spawnShockwave(center, 6.2, 0x38c9ff, 0.5);
      const { dmg, crit } = this._rollDamage(74, stats, 0.2);
      for (const t of targets) {
        if (!t.alive) continue;
        if (Math.hypot(t.pos.x - center.x, t.pos.z - center.z) <= 6.2 + (t.radius || 0.6)) {
          t.slowT = Math.max(t.slowT || 0, 2.5);
          this.damageTarget(t, dmg, crit, 'crit', null, 1.8);
        }
      }
    } else if (roleId === 'hacker') {
      this.spawnShockwave(p2.pos, 7.2, 0x19d3a2, 0.5);
      const heal = Math.round(p2.maxHp * 0.25);
      p2.hp = Math.min(p2.maxHp, p2.hp + heal);
      const { dmg, crit } = this._rollDamage(48, stats, 0.15);
      for (const t of targets) {
        if (t.alive && Math.hypot(t.pos.x - p2.pos.x, t.pos.z - p2.pos.z) <= 7.2 + (t.radius || 0.6)) {
          t.slowT = Math.max(t.slowT || 0, 3.5);
          this.damageTarget(t, dmg, crit, 'virus', null, 0.8);
        }
      }
    } else if (roleId === 'sword') {
      p2.playAttack(1.1);
      p2.speedBuffT = Math.max(p2.speedBuffT, 5);
      const center = p2.pos.clone().add(new THREE.Vector3(Math.sin(p2.facing) * 4.5, 0, Math.cos(p2.facing) * 4.5));
      const { dmg } = this._rollDamage(78, stats, 0.2);
      this.spawnDetailedExplosion(center, 6.5, dmg, targets, false);
    } else if (roleId === 'rpg') {
      p2.playAttack(1.3);
      const origin = p2.pos.clone().add(new THREE.Vector3(0, 1.55, 0));
      const dir = this._aimDirectionP2(origin, targets);
      const { dmg, crit } = this._rollDamage(115, stats, 0.25);
      this.spawnProjectile({ pos: origin.clone().addScaledVector(dir, 1.2), dir, speed: 25, damage: dmg, crit, radius: 0.72, explosiveRadius: 8.5, trailSmoke: true, isNuke: true, color: 0xffe040, scaleX: 1.8, scaleY: 1.8, scaleZ: 3.4, life: 3.6 });
    } else if (roleId === 'cyclops') {
      p2.playAttack(1.4);
      if (g.camRig2) g.camRig2.shake(0.65);
      const origin = p2.pos.clone().add(new THREE.Vector3(Math.sin(p2.facing) * 0.38, 1.79, Math.cos(p2.facing) * 0.38));
      const dir = this._aimDirectionP2(origin, targets);
      this.spawnShockwave(p2.pos, 5.5, 0xff0022, 0.42);
      this._fireOpticBeam(origin, dir, 48, 2.6, 110, stats, targets, { outerR: 0.85, innerR: 0.42, dur: 0.48, extraCrit: 0.5, forceCrit: true, knockback: 3.2, mega: true });
    }
  }

  damagePlayer2(amount, sourcePos = null) {
    const p2 = this.game.player2;
    if (!p2 || p2.invulnT > 0 || p2.isDefeated) return 0;
    if (this.game.admin && this.game.admin.god) return 0;
    let dmg = amount;
    if (this.p2.shieldWallT > 0) dmg = Math.max(1, Math.round(dmg * 0.3));
    p2.hp = Math.max(0, p2.hp - dmg);
    p2.flinch();
    p2.invulnT = 0.25;
    this.game.audio.hurt();
    if (this.game.camRig2) this.game.camRig2.shake(0.32);
    if (this.game.input2) this.game.input2.rumble(150, 0.5, 0.7);
    this.spawnDamageNumber(p2.pos, `-${dmg}`, 'player-hit');
    if (sourcePos) {
      const k = this._tmpA.copy(p2.pos).sub(sourcePos);
      k.y = 0;
      if (k.lengthSq() > 0.001) {
        k.normalize().multiplyScalar(5.5);
        p2.vel.x += k.x;
        p2.vel.z += k.z;
      }
    }
    return dmg;
  }

  damageTarget(target, dmg, crit, type = 'normal', knockDir = null, knockForce = 1.0) {
    const actual = target.takeDamage(dmg, knockDir, knockForce, this.game.player.pos);
    if (actual <= 0) return;
    this.game.audio.hit(crit, this.game.data ? this.game.data.role : null);
    this._tmpD.set(target.pos.x, target.pos.y + 1.1, target.pos.z);
    this.spawnBurst(this._tmpD, crit ? 0xffbf1a : 0x8fe000, crit ? 10 : 6, 5, 0.65);
    const label = type === 'backstab' ? `${actual} BACKSTAB!` : (crit ? `${actual}!` : `${actual}`);
    this.spawnDamageNumber(target.pos, label, type);
  }

  damagePlayer(amount, sourcePos = null) {
    const player = this.game.player;
    if (player.invulnT > 0 || player.isDefeated || (this.game.admin && this.game.admin.god)) return 0;
    let dmg = amount;
    if (this.shieldWallT > 0) dmg = Math.max(1, Math.round(dmg * 0.3));
    player.hp = Math.max(0, player.hp - dmg);
    player.flinch();
    player.invulnT = 0.25;
    this.game.audio.hurt();
    this.game.camRig.shake(0.35);
    this.game.input.rumble(160, 0.5, 0.7);
    this.spawnDamageNumber(player.pos, `-${dmg}`, 'player-hit');
    if (sourcePos) {
      const k = this._tmpA.copy(player.pos).sub(sourcePos);
      k.y = 0;
      if (k.lengthSq() > 0.001) {
        k.normalize().multiplyScalar(5.5);
        player.vel.x += k.x;
        player.vel.z += k.z;
      }
    }
    return dmg;
  }

  // ---------- Update ----------
  update(dt, targets, colliders) {
    const player = this.game.player;
    if (this.attackCd > 0) this.attackCd = Math.max(0, this.attackCd - dt);
    if (this.skillCd > 0) this.skillCd = Math.max(0, this.skillCd - dt);
    if (this.skill2Cd > 0) this.skill2Cd = Math.max(0, this.skill2Cd - dt);
    if (this.game.admin && this.game.admin.noCd) {
      this.skillCd = 0;
      this.skill2Cd = 0;
      if (this.attackCd > 0.12) this.attackCd = 0.12;
      this.ammo = this.maxAmmo;
      this.reloadT = 0;
    }
    if (this.shieldWallT > 0) this.shieldWallT = Math.max(0, this.shieldWallT - dt);
    if (this.swordComboT > 0) this.swordComboT = Math.max(0, this.swordComboT - dt);
    // Update timer combat Player 2 (Co-Op)
    const s2 = this.p2;
    if (s2.attackCd > 0) s2.attackCd = Math.max(0, s2.attackCd - dt);
    if (s2.skillCd > 0) s2.skillCd = Math.max(0, s2.skillCd - dt);
    if (s2.skill2Cd > 0) s2.skill2Cd = Math.max(0, s2.skill2Cd - dt);
    if (this.game.admin && this.game.admin.noCd) { s2.skillCd = 0; s2.skill2Cd = 0; }
    if (s2.shieldWallT > 0) s2.shieldWallT = Math.max(0, s2.shieldWallT - dt);
    if (s2.swordComboT > 0) s2.swordComboT = Math.max(0, s2.swordComboT - dt);
    if (s2.dashT > 0 && this.game.player2) {
      s2.dashT -= dt;
      this.game.player2.vel.x = s2.dashDir.x * 32;
      this.game.player2.vel.z = s2.dashDir.z * 32;
    }
    if (this.crosshairBloom > 0) this.crosshairBloom = Math.max(0, this.crosshairBloom - dt * 5.5);
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloadT = 0;
        this.ammo = this.maxAmmo;
      }
    }

    // Shadow Dash momentum
    if (this.dashT > 0) {
      this.dashT -= dt;
      player.vel.x = this.dashDir.x * 32;
      player.vel.z = this.dashDir.z * 32;
      // Shadow Dash trail (tanpa alokasi Vector3)
      if (Math.random() < 0.6) {
        this._tmpD.set(player.pos.x, player.pos.y + 0.9, player.pos.z);
        this.spawnBurst(this._tmpD, 0xe8384f, 1, 1.5, 0.5, 1);
      }
    }

    // Update Virus Zones
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      z.tick -= dt;
      z.mesh.rotation.z += dt * 1.4;
      z.mat.opacity = Math.min(0.38, z.life * 0.25);
      for (const t of targets) {
        if (!t.alive) continue;
        const d = Math.hypot(t.pos.x - z.pos.x, t.pos.z - z.pos.z);
        if (d <= z.radius + (t.radius || 0.5)) {
          t.slowT = Math.max(t.slowT || 0, 0.35);
          if (z.tick <= 0) {
            this.damageTarget(t, Math.max(1, Math.round(z.dps * 0.5)), false, 'virus', null, 0);
          }
        }
      }
      if (z.tick <= 0) z.tick = 0.5;
      if (z.life <= 0) {
        this.group.remove(z.mesh);
        z.mesh.geometry.dispose();
        z.mesh.material.dispose();
        this.zones.splice(i, 1);
      }
    }

    // Update Projectiles
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (!pr.active) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        if (pr.explosiveRadius > 0) this.spawnDetailedExplosion(pr.pos, pr.explosiveRadius, pr.damage, targets, pr.isNuke);
        pr.active = false;
        pr.mesh.visible = false;
        continue;
      }

      // Gravitasi ringan pada roket RPG agar melengkung realistis dan meledak saat menghantam tanah
      if (pr.trailSmoke && !pr.homing) {
        pr.vel.y -= (pr.isNuke ? 4.8 : 2.1) * dt;
      }

      // Homing lemah untuk Hacker
      if (pr.homing && pr.fromPlayer && targets.length > 0) {
        let best = null;
        let bd = 14;
        for (const t of targets) {
          if (!t.alive) continue;
          const d = pr.pos.distanceTo(t.pos);
          if (d < bd) { bd = d; best = t; }
        }
        if (best) {
          const speed = pr.vel.length();
          this._tmpA.set(best.pos.x, best.pos.y + (best.height || 1.5) * 0.55, best.pos.z).sub(pr.pos).normalize();
          pr.vel.normalize().lerp(this._tmpA, Math.min(1, dt * 4.5)).normalize().multiplyScalar(speed);
        }
      }

      pr.pos.addScaledVector(pr.vel, dt);
      this._tmpA.copy(pr.pos).add(pr.vel);
      pr.mesh.lookAt(this._tmpA);

      // Jejak asap & api knalpot untuk roket RPG / misil
      if (pr.trailSmoke && Math.random() < 0.85) {
        this.spawnBurst(pr.pos, Math.random() < 0.45 ? 0xff7a12 : 0x555555, 1, 1.4, pr.isNuke ? 0.9 : 0.55, 1);
      }

      // Cek tabrakan dinding via Spatial Hash Grid O(1)
      let wallHit = false;
      const pCols = colliders && colliders._grid
        ? colliders._grid.queryPoint(pr.pos.x, pr.pos.z, this._colBuf)
        : colliders;
      for (let c = 0; c < pCols.length; c++) {
        if (pCols[c].containsPoint(pr.pos)) { wallHit = true; break; }
      }
      if (wallHit || pr.pos.y < 0.14) {
        if (pr.explosiveRadius > 0) {
          this.spawnDetailedExplosion(pr.pos, pr.explosiveRadius, pr.damage, targets, pr.isNuke);
        } else {
          this.spawnBurst(pr.pos, pr.mat.color.getHex(), 4, 3, 0.45);
        }
        pr.active = false;
        pr.mesh.visible = false;
        continue;
      }

      if (pr.fromPlayer) {
        for (const t of targets) {
          if (!t.alive || pr.hitSet.has(t)) continue;
          const ty = t.pos.y + (t.height || 1.6) * 0.5;
          const dx = pr.pos.x - t.pos.x;
          const dy = pr.pos.y - ty;
          const dz = pr.pos.z - t.pos.z;
          const r = (t.radius || 0.65) + pr.radius;
          if (dx * dx + dz * dz < r * r && Math.abs(dy) < (t.height || 1.8) * 0.65 + pr.radius) {
            pr.hitSet.add(t);
            if (pr.explosiveRadius > 0) {
              this.spawnDetailedExplosion(pr.pos, pr.explosiveRadius, pr.damage, targets, pr.isNuke);
              pr.active = false;
              pr.mesh.visible = false;
              break;
            }
            const knock = this._tmpB.copy(pr.vel).setY(0).normalize();
            this.damageTarget(t, pr.damage, pr.crit, pr.crit ? 'crit' : 'normal', knock, pr.pierce ? 1.3 : 0.7);
            if (!pr.pierce) {
              pr.active = false;
              pr.mesh.visible = false;
              break;
            }
          }
        }
      } else {
        // Proyektil musuh kena pemain (P1 atau P2 saat Co-Op!)
        const dx = pr.pos.x - player.pos.x;
        const dz = pr.pos.z - player.pos.z;
        const dy = pr.pos.y - (player.pos.y + 1.05);
        if (!player.isDefeated && dx * dx + dz * dz < (0.55 + pr.radius) ** 2 && Math.abs(dy) < 1.1) {
          this.damagePlayer(pr.damage, pr.pos);
          this.spawnBurst(pr.pos, pr.mat.color.getHex(), 6, 4, 0.55);
          pr.active = false;
          pr.mesh.visible = false;
        } else if (this.game.coop && this.game.coop.active && this.game.player2 && !this.game.player2.isDefeated) {
          const p2 = this.game.player2;
          const dx2 = pr.pos.x - p2.pos.x;
          const dz2 = pr.pos.z - p2.pos.z;
          const dy2 = pr.pos.y - (p2.pos.y + 1.05);
          if (dx2 * dx2 + dz2 * dz2 < (0.55 + pr.radius) ** 2 && Math.abs(dy2) < 1.1) {
            this.damagePlayer2(pr.damage, pr.pos);
            this.spawnBurst(pr.pos, pr.mat.color.getHex(), 6, 4, 0.55);
            pr.active = false;
            pr.mesh.visible = false;
          }
        }
      }
    }

    // Update Particles (InstancedMesh tunggal — skip total bila tidak ada partikel aktif!)
    if (this.activeParticleCount > 0) {
      let dirty = false;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        dirty = true;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          this.activeParticleCount--;
          this.pInst.setMatrixAt(i, this._zeroMat);
          continue;
        }
        p.vel.y -= p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.08) {
          p.pos.y = 0.08;
          p.vel.y *= -0.4;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        }
        p.ang.x += p.rot.x * dt;
        p.ang.y += p.rot.y * dt;
        const frac = 1 - p.life / p.maxLife;
        this._tmpEuler.set(p.ang.x, p.ang.y, 0);
        this._tmpQuat.setFromEuler(this._tmpEuler);
        this._tmpScale.setScalar(p.scale * frac);
        this._tmpMat.compose(p.pos, this._tmpQuat, this._tmpScale);
        this.pInst.setMatrixAt(i, this._tmpMat);
      }
      if (dirty) this.pInst.instanceMatrix.needsUpdate = true;
      if (this.activeParticleCount <= 0) {
        this.activeParticleCount = 0;
        this.pInst.visible = false;
      }
    }

    // Update Lemparan Rantai Blades of Chaos
    this._updateChaosThrows(dt, targets, colliders);

    // Update Ledakan 3D Detail (Pooled)
    for (let i = 0; i < this.expPool.length; i++) {
      const ex = this.expPool[i];
      if (!ex.active) continue;
      ex.t += dt;
      if (ex.t >= ex.dur) {
        ex.active = false;
        ex.mesh.visible = false;
      } else {
        const f = ex.t / ex.dur;
        const inv = 1 - f;
        const ease = 1 - inv * inv * inv;
        ex.mesh.scale.setScalar(ex.startR + (ex.endR - ex.startR) * ease);
        ex.mesh.position.y += ex.riseY * dt * (1 - f * 0.5);
        ex.mat.opacity = ex.baseOp * Math.max(0, 1 - f * Math.sqrt(f));
      }
    }

    // Update Animasi Ledakan 3D 12-Frame Timeframe (Pooled)
    if (this.meshExpPool && this.expFrameGeos.length > 0) {
      const nFrames = this.expFrameGeos.length;
      for (let i = 0; i < this.meshExpPool.length; i++) {
        const mx = this.meshExpPool[i];
        if (!mx.active) continue;
        mx.t += dt;
        if (mx.t >= mx.dur) {
          mx.active = false;
          mx.mesh.visible = false;
        } else {
          const f = mx.t / mx.dur;
          const fi = Math.min(nFrames - 1, Math.floor(f * nFrames));
          if (fi !== mx.frameIdx) {
            mx.frameIdx = fi;
            mx.mesh.geometry = this.expFrameGeos[fi];
          }
          // Punch-in cepat di awal ledakan lalu sedikit memuai saat asap mengepul
          const scMul = f < 0.16 ? (0.72 + (f / 0.16) * 0.32) : (1.04 + (f - 0.16) * 0.16);
          mx.mesh.scale.setScalar(mx.baseScale * scMul);
          // Cahaya api membara di frame awal -> mendingin menjadi kepulan asap di frame akhir
          if (f < 0.35) {
            mx.mat.emissiveIntensity = 1.75 - f * 1.4;
          } else if (f < 0.75) {
            mx.mat.emissiveIntensity = Math.max(0.28, 1.25 - (f - 0.35) * 2.2);
          } else {
            mx.mat.emissiveIntensity = Math.max(0.05, 0.28 * (1 - (f - 0.75) / 0.25));
          }
          mx.mat.opacity = f > 0.76 ? Math.max(0, 1 - (f - 0.76) / 0.24) : 1.0;
        }
      }
    }

    // Update Pooled Beams, Shockwaves, & Slash Arcs
    for (let i = 0; i < this.beamPool.length; i++) {
      const b = this.beamPool[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.mesh.visible = false;
      } else {
        b.mat.opacity = (b.life / b.maxLife) * 0.9;
      }
    }
    for (let i = 0; i < this.shockPool.length; i++) {
      const sw = this.shockPool[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
      } else {
        const f = sw.life / sw.maxLife;
        sw.mat.opacity = f * 0.85;
        sw.mesh.scale.setScalar(sw.baseScale * (1 + (1 - f) * 0.45));
      }
    }
    for (let i = 0; i < this.slashPool.length; i++) {
      const sl = this.slashPool[i];
      if (!sl.active) continue;
      sl.life -= dt;
      if (sl.life <= 0) {
        sl.active = false;
        sl.mesh.visible = false;
      } else {
        const f = sl.life / sl.maxLife;
        sl.mat.opacity = f * 0.92;
        sl.mesh.scale.setScalar(sl.baseScale * (1 + (1 - f) * 0.45));
      }
    }

    // Update Floating Damage Numbers (Pooled DOM + GPU translate3d + cached viewport!)
    const W = this.game._lastW || window.innerWidth;
    const H = this.game._lastH || window.innerHeight;
    const isCoop = !!(this.game.coop && this.game.coop.active && this.game.camera2);
    const p2 = isCoop ? this.game.player2 : null;
    for (let i = 0; i < this.dmgPool.length; i++) {
      const d = this.dmgPool[i];
      if (!d.active) continue;
      d.life += dt;
      d.pos.y += dt * 1.45;
      if (d.life >= d.maxLife) {
        d.active = false;
        if (d.visible) {
          d.visible = false;
          d.el.style.visibility = 'hidden';
        }
        continue;
      }
      let useP2Cam = false;
      if (p2) {
        useP2Cam = d.pos.distanceToSquared(p2.pos) < d.pos.distanceToSquared(player.pos);
      }
      this._tmpProj.copy(d.pos).project(useP2Cam ? this.game.camera2 : this.game.camera);
      if (this._tmpProj.z > 1 || Math.abs(this._tmpProj.x) > 1.05) {
        if (d.visible) {
          d.visible = false;
          d.el.style.visibility = 'hidden';
        }
      } else {
        if (!d.visible) {
          d.visible = true;
          d.el.style.visibility = 'visible';
        }
        const halfW = W * 0.5;
        const sx = isCoop
          ? (useP2Cam ? halfW + (this._tmpProj.x * 0.5 + 0.5) * halfW : (this._tmpProj.x * 0.5 + 0.5) * halfW)
          : (this._tmpProj.x * 0.5 + 0.5) * W;
        const sy = (-this._tmpProj.y * 0.5 + 0.5) * H;
        const lf = d.life / d.maxLife;
        d.el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
        d.el.style.opacity = String(Math.max(0, 1 - lf * lf));
      }
    }
  }

  _updateChaosThrows(dt, targets, colliders) {
    const player = this.game.player;
    const handPos = this._tmpA;
    const bladePos = this._tmpB;
    const linkPos = this._tmpC;
    const nextPos = this._tmpD;

    for (let ci = 0; ci < this.chaosThrows.length; ci++) {
      const ct = this.chaosThrows[ci];
      if (!ct.active) continue;
      ct.t += dt;
      const u = Math.min(1, ct.t / ct.dur);
      player.getHandWorldPos(ct.side, handPos);

      if (ct.mode === 'whip') {
        // Kurva lempar keluar lalu ditarik cepat kembali ke tangan
        const ext = Math.sin(u * Math.PI);
        const sideSweep = Math.sin(u * Math.PI * 2) * 1.15 * ct.arcSign;
        bladePos.copy(handPos)
          .addScaledVector(ct.dir, ext * ct.reach)
          .addScaledVector(ct.rightVec, sideSweep);
        bladePos.y = Math.max(0.45, bladePos.y);

        // Cek dinding via Spatial Hash Grid O(1)
        if (u < 0.5) {
          const bCols = colliders && colliders._grid
            ? colliders._grid.queryPoint(bladePos.x, bladePos.z, this._colBuf)
            : colliders;
          for (let c = 0; c < bCols.length; c++) {
            if (bCols[c].containsPoint(bladePos)) {
              ct.t = ct.dur * (1 - u);
              this.spawnBurst(bladePos, 0xff5a18, 6, 4, 0.55);
              break;
            }
          }
        }
        ct.blade.position.copy(bladePos);
        ct.blade.rotation.set(u * 14, Math.atan2(ct.dir.x, ct.dir.z), u * 10 * ct.arcSign);
      } else {
        // Mode Cyclone of Chaos: mengorbit 360° di sekitar pemain dengan rantai api
        const ang = ct.angleOffset + u * Math.PI * 4.5;
        const r = Math.sin(u * Math.PI) * ct.reach;
        bladePos.set(
          player.pos.x + Math.cos(ang) * r,
          player.pos.y + 1.15 + Math.sin(ang * 2) * 0.25,
          player.pos.z + Math.sin(ang) * r
        );
        ct.blade.position.copy(bladePos);
        ct.blade.rotation.set(Math.PI / 2, -ang, u * 18);
      }

      // Percikan api di ujung bilah yang terlempar
      if (Math.random() < 0.7) {
        this.spawnBurst(bladePos, Math.random() < 0.5 ? 0xff4518 : 0xffc83d, 1, 2.5, 0.45, 3);
      }

      // Susun 14 mata rantai melengkung halus dari tangan ke pedang
      const N = ct.links.length;
      for (let i = 0; i < N; i++) {
        const frac = (i + 1) / (N + 1);
        const sag = Math.sin(frac * Math.PI) * (ct.mode === 'whip' ? 0.45 * ct.arcSign : 0.3);
        linkPos.lerpVectors(handPos, bladePos, frac);
        if (ct.mode === 'whip') linkPos.addScaledVector(ct.rightVec, sag);
        else linkPos.y -= Math.sin(frac * Math.PI) * 0.25;
        const lm = ct.links[i];
        lm.position.copy(linkPos);
        nextPos.lerpVectors(handPos, bladePos, Math.min(1, frac + 0.08));
        lm.lookAt(nextPos);
        if (i % 2 === 1) lm.rotateZ(Math.PI / 2);
      }

      // Deteksi hit pada semua musuh di jalur bilah terbang
      const hitRad = ct.mode === 'cyclone' ? 1.85 : 1.5;
      for (let ti = 0; ti < targets.length; ti++) {
        const target = targets[ti];
        if (!target.alive || ct.hitSet.has(target)) continue;
        const dx = bladePos.x - target.pos.x;
        const dz = bladePos.z - target.pos.z;
        const rr = (target.radius || 0.65) + hitRad;
        if (dx * dx + dz * dz <= rr * rr) {
          ct.hitSet.add(target);
          const dir = ct.mode === 'cyclone'
            ? this._tmpE.set(player.pos.x - target.pos.x, 0, player.pos.z - target.pos.z).normalize()
            : this._tmpE.set(ct.dir.x, 0, ct.dir.z).normalize();
          this.damageTarget(target, ct.damage, ct.crit, ct.crit ? 'crit' : 'normal', dir, 1.35);
          this.spawnBurst(bladePos, 0xff4518, 14, 7.5, 0.85, 6);
          this.spawnBurst(bladePos, 0xffd23f, 8, 6.5, 0.65, 5);
          this.spawnShockwave(target.pos, 2.2, 0xff5a18, 0.22);
          this.game.camRig.shake(0.22);
          this.game.input.rumble(90, 0.4, 0.55);
        }
      }

      if (ct.t >= ct.dur) {
        ct.active = false;
        ct.blade.visible = false;
        ct.hitSet.clear();
        for (const l of ct.links) l.visible = false;
        if (ct.side === 'right') player.hideRightBlade = false;
        else player.hideLeftBlade = false;
      }
    }
  }

  dispose() {
    this.clearAll();
    this.pGeo.dispose();
    this.pMat.dispose();
    this.expSphereGeo.dispose();
    this.beamGeo.dispose();
    this.shockGeo.dispose();
    this.slashGeo.dispose();
    for (const b of this.beamPool) b.mat.dispose();
    for (const sw of this.shockPool) sw.mat.dispose();
    for (const sl of this.slashPool) sl.mat.dispose();
    for (const ex of this.expPool) ex.mat.dispose();
    this.projGeo.dispose();
    for (const pr of this.projectiles) pr.mat.dispose();
    this.chainLinkGeo.dispose();
    this.chainIronMat.dispose();
    this.chainFireMat.dispose();
    for (const ct of this.chaosThrows) disposeTree(ct.blade);
    if (this.dmgLayer) this.dmgLayer.innerHTML = '';
    this.dmgPool.length = 0;
    this.scene.remove(this.group);
  }
}
