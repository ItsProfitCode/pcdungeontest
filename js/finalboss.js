// finalboss.js — Arena Ragnarok & Final Boss Super Sulit 4-Fase: MALAKOR, DEWA KEHAMPAAN RAGNAROK!
// Diakses lewat 3 Portal Raksasa (Arc de Triomphe 1.4x) di pulau-pulau luar (Pulau Mercusuar, Pulau Kastil, & Pulau Naga Hitam).
import * as THREE from 'three';
import {
  GEN_MULT, RARITIES, generateEquipment, formatNum, attachColliderGrid
} from './items.js';
import {
  makeLabelSprite, setLabelSprite, createArcPortalVisual
} from './world.js';
import { disposeTree, buildRx480GpuModel } from './player.js';
import { SaveSystem } from './save.js';

const ARENA_R = 34.0;
const PLAY_R = 31.2;
const COVER_PILLARS = [
  { x: -13.5, z: -13.5, r: 1.85 },
  { x: 13.5, z: -13.5, r: 1.85 },
  { x: -13.5, z: 13.5, r: 1.85 },
  { x: 13.5, z: 13.5, r: 1.85 }
];

// ===================== FINAL BOSS 4-FASE: MALAKOR, DEWA KEHAMPAAN RAGNAROK =====================
export class RagnarokOverlordBoss {
  constructor(game, arenaWorld, gen, onDefeated) {
    this.game = game;
    this.arena = arenaWorld;
    this.gen = Math.max(1, gen || 1);
    this.onDefeated = onDefeated;

    const mult = GEN_MULT[this.gen] || 1;
    this.name = `MALAKOR • DEWA KEHAMPAAN (GEN ${this.gen})`;
    this.maxHp = Math.round(6200 * mult);
    this.hp = this.maxHp;
    this.dmg = Math.round(36 * mult);
    this.baseSpeed = 7.0 + Math.min(4.2, (this.gen - 1) * 0.55);

    this.phase = 1; // 1 (100-75%), 2 (75-50%), 3 (50-25%), 4 (25-0%)
    this.alive = true;
    this.radius = 2.45;
    this.height = 6.8;
    this.facing = 0;
    this.slowT = 0;
    this.flashT = 0;
    this.time = 0;
    this.scaleMul = 1.0;

    this.state = 'intro'; // intro | chase | cleave | meteors | dash | sweep_laser | leap_slam | ring_nova | blink_strike | apocalypse | phase_shift
    this.stateT = 1.4;
    this.subStep = 0;
    this.attackCd = 1.5;
    this.lastAttack = '';
    this.targetPos = new THREE.Vector3();
    this._dashDir = new THREE.Vector3(0, 0, 1);
    this._laserAngle = 0;
    this._laserSpinDir = 1;
    this._laserHitCd = 0;
    this._laserMeshes = [];
    this._leapStart = new THREE.Vector3();
    this._leapCount = 0;
    this._ringCount = 0;
    this._apocSpin = 0;
    this._apocFireT = 0;
    this._apocMeteorT = 0;

    this.telegraphs = [];
    this.meteors = [];
    this.magmaPools = [];
    this.shockRings = [];

    this.root = new THREE.Group();
    this.pos = this.root.position;
    this.pos.set(0, 0, -14.5);
    this.arena.group.add(this.root);

    this.fxGroup = new THREE.Group();
    this.arena.group.add(this.fxGroup);

    this._buildModel();
  }

  _buildModel() {
    this.body = new THREE.Group();
    this.root.add(this.body);

    this.mObsidian = new THREE.MeshStandardMaterial({
      color: 0x16121b,
      roughness: 0.34,
      metalness: 0.72
    });
    this.mArmor = new THREE.MeshStandardMaterial({
      color: 0x2a1824,
      emissive: 0x3b0712,
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.82
    });
    this.mGold = new THREE.MeshStandardMaterial({
      color: 0xf5b82e,
      emissive: 0x995500,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.9
    });
    this.mLava = new THREE.MeshStandardMaterial({
      color: 0xff2a1e,
      emissive: 0xff1e00,
      emissiveIntensity: 2.1,
      roughness: 0.16
    });
    this.mVoid = new THREE.MeshStandardMaterial({
      color: 0xc026d3,
      emissive: 0x9333ea,
      emissiveIntensity: 1.85,
      roughness: 0.14
    });

    // Kaki zirah titan berat + lutut berduri
    this.legL = new THREE.Group();
    this.legL.position.set(0.88, 1.95, 0);
    this.legR = new THREE.Group();
    this.legR.position.set(-0.88, 1.95, 0);
    this.body.add(this.legL, this.legR);
    for (const lg of [this.legL, this.legR]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 1.1, 10), this.mObsidian);
      thigh.position.y = -0.45;
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.15, 10), this.mArmor);
      shin.position.y = -1.38;
      const knee = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 6), this.mGold);
      knee.rotation.x = Math.PI * 0.42;
      knee.position.set(0, -0.92, 0.44);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 1.38), this.mObsidian);
      boot.position.set(0, -1.78, 0.16);
      lg.add(thigh, shin, knee, boot);
    }

    // Pinggang & Rok Zirah Berlapis Emas-Obsidian
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.38, 0.85, 10), this.mObsidian);
    waist.position.y = 2.25;
    this.body.add(waist);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.16, 8, 16), this.mGold);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 2.48;
    this.body.add(belt);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.32, 0.16), this.mArmor);
      plate.position.set(Math.sin(a) * 1.24, 1.82, Math.cos(a) * 1.24);
      plate.rotation.y = a;
      plate.rotation.x = -0.18;
      this.body.add(plate);
    }

    // Dada Raksasa dengan Inti Tungku Ragnarok Menyala
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.22, 2.35, 10), this.mArmor);
    torso.position.y = 3.72;
    torso.castShadow = true;
    this.body.add(torso);

    this.coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), this.mLava);
    this.coreMesh.position.set(0, 3.85, 1.38);
    this.body.add(this.coreMesh);

    for (let i = -1; i <= 1; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(2.35 - Math.abs(i) * 0.35, 0.15, 0.25), this.mLava);
      rib.position.set(0, 3.55 + i * 0.44, 1.45 - Math.abs(i) * 0.12);
      this.body.add(rib);
    }

    // Jubah Api Kehampaan Berkibar di Punggung
    this.cape = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 4.4, 4, 4),
      new THREE.MeshStandardMaterial({
        color: 0x3a0610,
        emissive: 0x6b0b1a,
        emissiveIntensity: 0.45,
        roughness: 0.7,
        side: THREE.DoubleSide
      })
    );
    this.cape.position.set(0, 2.85, -1.55);
    this.cape.rotation.x = 0.18;
    this.body.add(this.cape);

    // Sepasang Bahu Pauldron Raksasa Bertanduk + Kristal Magma Melayang
    for (const sx of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), this.mObsidian);
      pauldron.scale.set(1.25, 0.88, 1.05);
      pauldron.position.set(sx * 2.18, 4.65, 0);
      this.body.add(pauldron);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.11, 8, 18), this.mGold);
      trim.position.set(sx * 2.18, 4.65, 0);
      trim.rotation.y = Math.PI / 2;
      this.body.add(trim);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.45, 6), this.mLava);
      spike.position.set(sx * 2.75, 5.45, 0);
      spike.rotation.z = -sx * 0.48;
      this.body.add(spike);
    }

    // Kepala & Mahkota Tanduk Dewa Ragnarok
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 5.45, 0.15);
    this.body.add(this.headPivot);

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 1.25, 8), this.mObsidian);
    this.headPivot.add(helm);
    const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.11, 8, 16), this.mGold);
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.y = 0.48;
    this.headPivot.add(crownBand);
    // 5 Puncak Mahkota + 2 Tanduk Iblis Melengkung
    for (let i = -2; i <= 2; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65 - Math.abs(i) * 0.08, 5), this.mGold);
      sp.position.set(i * 0.28, 0.82, 0.56 - Math.abs(i) * 0.12);
      this.headPivot.add(sp);
    }
    for (const sx of [-1, 1]) {
      const h1 = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.65, 8), this.mArmor);
      h1.position.set(sx * 0.92, 0.65, -0.05);
      h1.rotation.z = -sx * 0.62;
      h1.rotation.x = -0.22;
      this.headPivot.add(h1);
      const h2 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.2, 7), this.mLava);
      h2.position.set(sx * 1.45, 1.38, 0.12);
      h2.rotation.z = -sx * 0.18;
      this.headPivot.add(h2);
    }
    // Visor Mata Merah Menyala Mematikan
    for (const sx of [-0.28, 0.28]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.14), this.mLava);
      eye.position.set(sx, 0.08, 0.72);
      eye.rotation.z = sx > 0 ? 0.22 : -0.22;
      this.headPivot.add(eye);
    }

    // Lengan Kanan + KAPAK RAKSASA RAGNAROK (Greataxe of Ragnarok!)
    this.armR = new THREE.Group();
    this.armR.position.set(-2.22, 4.35, 0);
    this.body.add(this.armR);
    const upperR = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 1.35, 10), this.mObsidian);
    upperR.position.y = -0.6;
    const foreR = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 1.35, 10), this.mArmor);
    foreR.position.set(0, -1.75, 0.22);
    foreR.rotation.x = -0.35;
    this.armR.add(upperR, foreR);

    this.axeGroup = new THREE.Group();
    this.axeGroup.position.set(0, -2.2, 0.65);
    this.axeGroup.rotation.x = Math.PI * 0.42;
    this.armR.add(this.axeGroup);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 6.2, 10), this.mObsidian);
    shaft.position.y = 1.4;
    this.axeGroup.add(shaft);
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), this.mGold);
    pommel.position.y = -1.72;
    this.axeGroup.add(pommel);
    const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.75), this.mGold);
    axeHead.position.y = 3.8;
    this.axeGroup.add(axeHead);
    // Sepasang Bilah Kapak Sabit Lava Raksasa
    for (const dir of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.35, 1.65), this.mArmor);
      blade.position.set(0, 3.85, dir * 1.12);
      this.axeGroup.add(blade);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.48, 0.32), this.mLava);
      edge.position.set(0, 3.85, dir * 1.95);
      this.axeGroup.add(edge);
    }

    // Lengan Kiri + Bola Singularitas Void
    this.armL = new THREE.Group();
    this.armL.position.set(2.22, 4.35, 0);
    this.body.add(this.armL);
    const upperL = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 1.35, 10), this.mObsidian);
    upperL.position.y = -0.6;
    const foreL = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 1.35, 10), this.mArmor);
    foreL.position.set(0, -1.75, 0.25);
    foreL.rotation.x = -0.4;
    this.voidOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 1), this.mVoid);
    this.voidOrb.position.set(0, -2.25, 0.92);
    this.armL.add(upperL, foreL, this.voidOrb);

    // HALO RAGNAROK + 6 BILAH RUNE MENGORBIT DI PUNGGUNG!
    this.haloGroup = new THREE.Group();
    this.haloGroup.position.set(0, 4.85, -1.35);
    this.body.add(this.haloGroup);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.13, 10, 36), this.mGold);
    this.haloGroup.add(haloRing);
    const haloInner = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.08, 8, 32), this.mLava);
    this.haloGroup.add(haloInner);
    this.runeBlades = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.35, 4), i % 2 === 0 ? this.mLava : this.mVoid);
      blade.position.set(Math.cos(a) * 3.15, Math.sin(a) * 3.15, 0);
      blade.rotation.z = a - Math.PI / 2;
      this.haloGroup.add(blade);
      this.runeBlades.push(blade);
    }
  }

  getHeadWorldPos() {
    return new THREE.Vector3(this.pos.x, this.pos.y + 5.3 * this.scaleMul, this.pos.z);
  }

  _getActivePlayers() {
    const list = [];
    if (this.game.player && !this.game.player.isDefeated) list.push(this.game.player);
    if (this.game.coop && this.game.coop.active && this.game.player2 && !this.game.player2.isDefeated) {
      list.push(this.game.player2);
    }
    return list;
  }

  _getTargetPlayer() {
    const list = this._getActivePlayers();
    if (list.length === 0) return this.game.player;
    if (list.length === 1) return list[0];
    const d0 = this.pos.distanceToSquared(list[0].pos);
    const d1 = this.pos.distanceToSquared(list[1].pos);
    return d1 < d0 ? list[1] : list[0];
  }

  _damagePlayer(pl, amount, sourcePos = this.pos) {
    if (!pl || pl.isDefeated) return;
    if (this.game.coop && this.game.coop.active && pl === this.game.player2) {
      this.game.combat.damagePlayer2(amount, sourcePos);
    } else {
      this.game.combat.damagePlayer(amount, sourcePos);
    }
  }

  takeDamage(amount) {
    if (!this.alive) return 0;
    let dmg = amount;
    // Ketahanan armor tinggi agar Final Boss benar-benar menantang!
    if (this.state === 'phase_shift' || this.state === 'intro') dmg = Math.max(1, Math.round(dmg * 0.2));
    else if (this.phase === 3) dmg = Math.max(1, Math.round(dmg * 0.8));
    else if (this.phase === 4) dmg = Math.max(1, Math.round(dmg * 0.7));

    this.hp = Math.max(0, this.hp - dmg);
    this.flashT = 0.1;

    const frac = this.hp / this.maxHp;
    if (this.phase === 1 && frac <= 0.75) {
      this._enterPhase(2);
    } else if (this.phase === 2 && frac <= 0.50) {
      this._enterPhase(3);
    } else if (this.phase === 3 && frac <= 0.25) {
      this._enterPhase(4);
    }

    if (this.hp <= 0) {
      this.alive = false;
      this._clearTelegraphs();
      this._clearLaserMeshes();
      this.root.visible = false;
      this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 3.2, 0)), 0xffbf1a, 48, 16, 1.5, 8);
      this.game.combat.spawnShockwave(this.pos.clone(), 24, 0xff2a1e, 0.9);
      this.game.camRig.shake(1.1);
      if (this.onDefeated) this.onDefeated(this.pos.clone());
    }
    return dmg;
  }

  _enterPhase(p) {
    this.phase = p;
    this._clearTelegraphs();
    this._clearLaserMeshes();
    this.root.visible = true;
    this.pos.y = 0;
    this.state = 'phase_shift';
    this.stateT = 1.65;
    this.scaleMul = p === 2 ? 1.08 : (p === 3 ? 1.16 : 1.26);
    this.root.scale.setScalar(this.scaleMul);

    this.game.audio.bossRoar();
    if (this.game.audio.warHorn) this.game.audio.warHorn(0.08);
    if (p >= 3) this.game.audio.thunder(0.18);
    if (p === 4) this.game.audio.explosion(true);
    this.game.camRig.shake(0.95);
    this.game.ui.flashRed();
    this.game.combat.spawnShockwave(this.pos.clone(), 20, p === 4 ? 0xff0022 : 0xff4500, 0.7);
    this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 3.5, 0)), 0xff2a1e, 36, 13, 1.2, 6);

    const titles = {
      2: `MALAKOR • MURKA RAGNAROK [FASE 2/4]`,
      3: `MALAKOR • KEHAMPAAN ABADI [FASE 3/4 • ARMOR +20%]`,
      4: `MALAKOR • KIAMAT RAGNAROK [FASE AKHIR • ARMOR +30%]`
    };
    const toasts = {
      2: 'FASE 2/4! Malakor membangkitkan Sinar Kembar Ragnarok & Lompatan Kiamat + Pasukan Elite!',
      3: 'FASE 3/4! Armor Obsidian aktif (-20% DMG)! Waspadai Gelombang Cincin (LOMPAT!) & Teleportasi!',
      4: 'FASE AKHIR 4/4! Langit berdarah — Malakor memasuki KIAMAT RAGNAROK! Kecepatan & serangan ekstrem!'
    };
    this.game.ui.el['boss-name'].textContent = titles[p] || this.name;
    this.game.ui.toast(toasts[p] || '', 4200);

    // Ubah warna langit & aura colosseum pada Fase 4!
    if (p === 4 && this.arena && this.arena.enterApocalypseSky) {
      this.arena.enterApocalypseSky();
    }

    // Panggil pasukan elite di Fase 2 & 3
    if (p === 2 || p === 3) {
      this._summonElites(p === 2 ? 2 : 3);
    }
  }

  _summonElites(count) {
    const aliveNow = this.game.enemies.getActive().length;
    const canSpawn = Math.max(0, Math.min(count, 4 - aliveNow));
    const pool = this.phase >= 3
      ? ['volt_phantom', 'laser_drone', 'thermal_imp']
      : ['overclock_warden', 'thermal_imp', 'cache_sentinel'];
    for (let i = 0; i < canSpawn; i++) {
      const ang = (i / Math.max(1, canSpawn)) * Math.PI * 2 + this.time;
      const sx = Math.max(-24, Math.min(24, this.pos.x + Math.cos(ang) * 7.5));
      const sz = Math.max(-24, Math.min(24, this.pos.z + Math.sin(ang) * 7.5));
      const sp = new THREE.Vector3(sx, 0, sz);
      const tId = pool[i % pool.length];
      this.game.enemies.spawn(tId, sp, this.gen, 99, () => {
        this.game.combat.spawnBurst(sp.clone().add(new THREE.Vector3(0, 1, 0)), 0xff4500, 12, 6, 0.7);
      });
      this.game.combat.spawnShockwave(sp, 3.2, 0xc026d3, 0.45);
    }
  }

  _clearTelegraphs() {
    for (const m of this.telegraphs) {
      if (m.parent) m.parent.remove(m);
      disposeTree(m);
    }
    this.telegraphs.length = 0;
  }

  _clearLaserMeshes() {
    for (const m of this._laserMeshes) {
      if (m.parent) m.parent.remove(m);
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    }
    this._laserMeshes.length = 0;
  }

  _addCircleTelegraph(pos, radius, color = 0xff1e2e) {
    const g = new THREE.Group();
    g.position.set(pos.x, 0.1, pos.z);
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false })
    );
    fill.rotation.x = -Math.PI / 2;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.2, radius - 0.28), radius, 36),
      new THREE.MeshBasicMaterial({ color: 0xffdf6b, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(fill, ring);
    this.fxGroup.add(g);
    this.telegraphs.push(g);
    return g;
  }

  _addLineTelegraph(origin, dir, length, width, color = 0xff1e2e) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    mesh.position.set(origin.x + dir.x * (length * 0.5), 0.11, origin.z + dir.z * (length * 0.5));
    this.fxGroup.add(mesh);
    this.telegraphs.push(mesh);
    return mesh;
  }

  _clampToArena() {
    const r = Math.hypot(this.pos.x, this.pos.z);
    const maxR = PLAY_R - this.radius;
    if (r > maxR && r > 0.001) {
      const s = maxR / r;
      this.pos.x *= s;
      this.pos.z *= s;
    }
    // Hindari tembus 4 pilar monolith
    for (let i = 0; i < COVER_PILLARS.length; i++) {
      const p = COVER_PILLARS[i];
      const dx = this.pos.x - p.x;
      const dz = this.pos.z - p.z;
      const minD = p.r + this.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 1e-5) {
        const d = Math.sqrt(d2);
        this.pos.x = p.x + (dx / d) * minD;
        this.pos.z = p.z + (dz / d) * minD;
      }
    }
  }

  _rayBlockedByPillar(ox, oz, dx, dz, maxDist) {
    let bestT = maxDist;
    for (let i = 0; i < COVER_PILLARS.length; i++) {
      const p = COVER_PILLARS[i];
      const fx = p.x - ox;
      const fz = p.z - oz;
      const proj = fx * dx + fz * dz;
      if (proj <= 0 || proj >= bestT) continue;
      const perp2 = fx * fx + fz * fz - proj * proj;
      const r2 = (p.r + 0.25) * (p.r + 0.25);
      if (perp2 < r2) {
        const hitT = proj - Math.sqrt(Math.max(0, r2 - perp2));
        if (hitT > 0.4 && hitT < bestT) bestT = hitT;
      }
    }
    return bestT;
  }

  _spawnMeteorAt(x, z, delay = 0.95) {
    const cx = Math.max(-27, Math.min(27, x));
    const cz = Math.max(-27, Math.min(27, z));
    const r = Math.hypot(cx, cz);
    const tx = r > 28 ? (cx / r) * 28 : cx;
    const tz = r > 28 ? (cz / r) * 28 : cz;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.35, 3.85, 28),
      new THREE.MeshBasicMaterial({ color: 0xff2a1e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(tx, 0.12, tz);
    this.fxGroup.add(ring);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(3.65, 24),
      new THREE.MeshBasicMaterial({ color: 0xff5500, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(tx, 0.1, tz);
    this.fxGroup.add(fill);

    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.45, 0),
      new THREE.MeshStandardMaterial({ color: 0x2b1212, emissive: 0xff3b00, emissiveIntensity: 1.9, roughness: 0.4 })
    );
    rock.position.set(tx, 28, tz);
    this.fxGroup.add(rock);

    this.meteors.push({ x: tx, z: tz, t: delay, dur: delay, ring, fill, rock, radius: 3.85 });
  }

  _spawnMagmaPool(x, z, radius = 3.5, life = 5.8) {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 24),
      new THREE.MeshBasicMaterial({ color: 0xff3b00, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.08, z);
    this.fxGroup.add(mesh);
    this.magmaPools.push({ x, z, radius, life, maxLife: life, tickT: 0.25, mesh });
  }

  _spawnJumpShockRing(origin) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff2a1e,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.35, 40), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(origin.x, 0.22, origin.z);
    this.fxGroup.add(mesh);
    this.shockRings.push({
      ox: origin.x,
      oz: origin.z,
      r: 1.8,
      maxR: 32.5,
      speed: this.phase >= 4 ? 19.5 : 16.0,
      mesh,
      hitSet: new Set()
    });
  }

  _updatePersistentHazards(dt, players) {
    // 1. Meteor jatuh dari langit -> meledak & tinggalkan genangan magma!
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t -= dt;
      const p = 1 - Math.max(0, m.t / m.dur);
      m.rock.position.y = Math.max(0.8, 28 * (1 - p * p));
      m.rock.rotation.x += dt * 7;
      m.rock.rotation.z += dt * 5;
      m.fill.scale.setScalar(0.2 + p * 0.8);
      if (m.t <= 0) {
        const hitPos = new THREE.Vector3(m.x, 0.2, m.z);
        this.game.audio.explosion(false);
        this.game.camRig.shake(0.32);
        this.game.combat.spawnTimeframeExplosion(hitPos, m.radius * 0.95);
        this.game.combat.spawnShockwave(hitPos, m.radius + 0.6, 0xff4500, 0.42);
        this.game.combat.spawnBurst(hitPos.clone().add(new THREE.Vector3(0, 0.9, 0)), 0xff5a12, 16, 9, 0.85, 5);
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - m.x, pl.pos.z - m.z) <= m.radius) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.15), hitPos);
          }
        }
        this._spawnMagmaPool(m.x, m.z, 3.4, this.phase >= 4 ? 6.5 : 5.2);
        for (const obj of [m.ring, m.fill, m.rock]) {
          if (obj.parent) obj.parent.remove(obj);
          obj.geometry.dispose();
          obj.material.dispose();
        }
        this.meteors.splice(i, 1);
      }
    }

    // 2. Genangan Magma membakar pemain yang berdiri di atasnya
    for (let i = this.magmaPools.length - 1; i >= 0; i--) {
      const mp = this.magmaPools[i];
      mp.life -= dt;
      mp.tickT -= dt;
      mp.mesh.material.opacity = Math.min(0.54, (mp.life / mp.maxLife) * 0.72) * (0.85 + Math.sin(this.time * 12 + i) * 0.15);
      if (mp.tickT <= 0) {
        mp.tickT = 0.55;
        for (const pl of players) {
          if (pl.pos.y < 0.75 && Math.hypot(pl.pos.x - mp.x, pl.pos.z - mp.z) <= mp.radius) {
            this._damagePlayer(pl, Math.max(8, Math.round(this.dmg * 0.35)), new THREE.Vector3(mp.x, 0, mp.z));
          }
        }
      }
      if (mp.life <= 0) {
        if (mp.mesh.parent) mp.mesh.parent.remove(mp.mesh);
        mp.mesh.geometry.dispose();
        mp.mesh.material.dispose();
        this.magmaPools.splice(i, 1);
      }
    }

    // 3. Cincin Gelombang Kejut yang HARUS DILOMPATI (pos.y < 0.92 kena damage!)
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const sr = this.shockRings[i];
      sr.r += sr.speed * dt;
      sr.mesh.scale.setScalar(sr.r);
      sr.mesh.material.opacity = Math.max(0, 0.92 * (1 - sr.r / sr.maxR));
      for (const pl of players) {
        if (sr.hitSet.has(pl)) continue;
        const d = Math.hypot(pl.pos.x - sr.ox, pl.pos.z - sr.oz);
        if (Math.abs(d - sr.r) < 1.15 && pl.pos.y < 0.92) {
          sr.hitSet.add(pl);
          this._damagePlayer(pl, Math.round(this.dmg * 1.05), new THREE.Vector3(sr.ox, 0, sr.oz));
        }
      }
      if (sr.r >= sr.maxR) {
        if (sr.mesh.parent) sr.mesh.parent.remove(sr.mesh);
        sr.mesh.geometry.dispose();
        sr.mesh.material.dispose();
        this.shockRings.splice(i, 1);
      }
    }
  }

  update(dt) {
    const players = this._getActivePlayers();
    this._updatePersistentHazards(dt, players);
    if (!this.alive) return;

    this.time += dt;
    this.game.ui.updateBossBar(dt, this.hp / this.maxHp);

    // Animasi Halo, Bilah Rune, Inti Lava, & Kilatan Hit
    const spinRate = 1.1 + (this.phase - 1) * 0.85;
    this.haloGroup.rotation.z += dt * spinRate;
    this.coreMesh.rotation.y += dt * (2.2 + this.phase);
    this.coreMesh.rotation.x += dt * 1.4;
    this.voidOrb.rotation.y -= dt * 3.5;
    this.cape.rotation.x = 0.18 + Math.sin(this.time * 4.5) * 0.08;

    if (this.flashT > 0) {
      this.flashT -= dt;
      this.mArmor.emissive.setHex(0xffffff);
      this.mArmor.emissiveIntensity = 1.6;
    } else {
      this.mArmor.emissive.setHex(this.phase >= 4 ? 0x8b0014 : 0x3b0712);
      this.mArmor.emissiveIntensity = 0.35 + (this.phase - 1) * 0.22 + Math.sin(this.time * 6) * 0.12;
    }

    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
    const slowMul = this.slowT > 0 ? 0.65 : 1.0;
    const phaseCdMul = this.phase === 4 ? 0.62 : (this.phase === 3 ? 0.78 : (this.phase === 2 ? 0.88 : 1.0));

    const target = this._getTargetPlayer();
    const dx = target ? target.pos.x - this.pos.x : 0;
    const dz = target ? target.pos.z - this.pos.z : 1;
    const dist = Math.hypot(dx, dz) || 0.01;
    const toTargetAng = Math.atan2(dx, dz);

    // ---------- INTRO DRAMATIS ----------
    if (this.state === 'intro') {
      this.stateT -= dt;
      this.facing = toTargetAng;
      this.root.rotation.y = this.facing;
      this.armR.rotation.x = -1.1 + Math.sin(this.time * 8) * 0.15;
      this.armL.rotation.x = -0.9;
      if (this.stateT <= 0) {
        this.game.audio.bossRoar();
        this.game.camRig.shake(0.55);
        this.state = 'chase';
        this.attackCd = 1.0;
      }
      return;
    }

    // ---------- TRANSISI FASE ----------
    if (this.state === 'phase_shift') {
      this.stateT -= dt;
      this.body.position.y = Math.sin(this.time * 18) * 0.22 + 0.4;
      this.armR.rotation.x = -2.2;
      this.armL.rotation.x = -2.2;
      this.root.rotation.y += dt * 4.5;
      if (this.stateT <= 0) {
        this.body.position.y = 0;
        this.state = 'chase';
        this.attackCd = 0.65;
      }
      return;
    }

    // ---------- CHASE ----------
    if (this.state === 'chase') {
      const angDiff = Math.atan2(Math.sin(toTargetAng - this.facing), Math.cos(toTargetAng - this.facing));
      this.facing += angDiff * Math.min(1, dt * 6.5);
      this.root.rotation.y = this.facing;

      const spd = this.baseSpeed * (1 + (this.phase - 1) * 0.14) * slowMul;
      if (dist > 4.2) {
        this.pos.x += (dx / dist) * spd * dt;
        this.pos.z += (dz / dist) * spd * dt;
        this._clampToArena();
      }
      // Animasi langkah berat raksasa
      const step = Math.sin(this.time * 7.2);
      this.legL.rotation.x = step * 0.5;
      this.legR.rotation.x = -step * 0.5;
      this.armR.rotation.x = -0.35 - step * 0.3;
      this.armL.rotation.x = -0.25 + step * 0.3;
      this.body.position.y = Math.abs(step) * 0.18;

      this.attackCd -= dt;
      if (this.attackCd <= 0 && target) {
        this._pickAttack(target, dist, phaseCdMul);
      }
      return;
    }

    // ---------- 1. GREATAXE 2-HIT CLEAVE ----------
    if (this.state === 'cleave') {
      this.stateT -= dt;
      if (this.subStep === 0) {
        // Angkat kapak tinggi (telegraf 0.55s)
        this.facing = toTargetAng;
        this.root.rotation.y = this.facing;
        this.armR.rotation.x = -2.55;
        this.armL.rotation.x = -0.7;
        if (this.stateT <= 0) {
          this._clearTelegraphs();
          this.subStep = 1;
          this.stateT = 0.48;
          // Tebasan #1 + maju menerjang!
          const fx = Math.sin(this.facing);
          const fz = Math.cos(this.facing);
          this.pos.x += fx * 3.6;
          this.pos.z += fz * 3.6;
          this._clampToArena();
          this.armR.rotation.x = 0.85;
          this.game.audio.attack('sword');
          this.game.camRig.shake(0.42);
          const slamP = new THREE.Vector3(this.pos.x + fx * 3.2, 0.25, this.pos.z + fz * 3.2);
          this.game.combat.spawnShockwave(slamP, 6.2, 0xff2a1e, 0.38);
          for (const pl of players) {
            if (Math.hypot(pl.pos.x - slamP.x, pl.pos.z - slamP.z) <= 6.2) {
              this._damagePlayer(pl, Math.round(this.dmg * 1.15), slamP);
            }
          }
          // Siapkan telegraf tebasan #2!
          if (target) {
            this.facing = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
            this.root.rotation.y = this.facing;
          }
          const nextP = new THREE.Vector3(this.pos.x + Math.sin(this.facing) * 3.4, 0, this.pos.z + Math.cos(this.facing) * 3.4);
          this._addCircleTelegraph(nextP, 6.8, 0xff1e00);
        }
      } else {
        this.armR.rotation.x = -2.1 + (0.48 - Math.max(0, this.stateT)) * 1.1;
        if (this.stateT <= 0) {
          this._clearTelegraphs();
          const fx = Math.sin(this.facing);
          const fz = Math.cos(this.facing);
          this.pos.x += fx * 3.8;
          this.pos.z += fz * 3.8;
          this._clampToArena();
          this.armR.rotation.x = 1.05;
          this.game.audio.explosion(false);
          this.game.camRig.shake(0.58);
          const slamP = new THREE.Vector3(this.pos.x + fx * 3.4, 0.25, this.pos.z + fz * 3.4);
          this.game.combat.spawnShockwave(slamP, 6.8, 0xffbf1a, 0.45);
          for (const pl of players) {
            if (Math.hypot(pl.pos.x - slamP.x, pl.pos.z - slamP.z) <= 6.8) {
              this._damagePlayer(pl, Math.round(this.dmg * 1.35), slamP);
            }
          }
          this.state = 'chase';
          this.attackCd = 1.25 * phaseCdMul;
        }
      }
      return;
    }

    // ---------- 2. HUJAN METEOR RAGNAROK ----------
    if (this.state === 'meteors') {
      this.stateT -= dt;
      this.armL.rotation.x = -2.5;
      this.armR.rotation.x = -1.9;
      if (this.stateT <= 0) {
        this.game.audio.bossRoar();
        const total = this.phase >= 4 ? 7 : (this.phase >= 2 ? 6 : 5);
        for (let i = 0; i < total; i++) {
          if (i < players.length) {
            this._spawnMeteorAt(players[i].pos.x, players[i].pos.z, 0.92 + i * 0.14);
          } else {
            const ang = (i / total) * Math.PI * 2 + Math.random() * 0.6;
            const rad = 5 + Math.random() * 14;
            const bx = target ? target.pos.x : 0;
            const bz = target ? target.pos.z : 0;
            this._spawnMeteorAt(bx + Math.cos(ang) * rad, bz + Math.sin(ang) * rad, 0.95 + i * 0.16);
          }
        }
        this.state = 'chase';
        this.attackCd = 1.55 * phaseCdMul;
      }
      return;
    }

    // ---------- 3. VOID BLITZ DASH ----------
    if (this.state === 'dash') {
      this.stateT -= dt;
      if (this.stateT > 0.55) {
        // Ancang-ancang telegraf
        this.body.position.y = -0.45;
        this.armR.rotation.x = -1.8;
      } else {
        this.body.position.y = 0;
        const dashSpd = 32 + this.phase * 4;
        this.pos.addScaledVector(this._dashDir, dashSpd * dt);
        this._clampToArena();
        if (Math.random() < 0.7) {
          this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), 0xff2a1e, 2, 7, 0.5, 4);
        }
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) < 3.2) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.28), this.pos);
          }
        }
      }
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.explosion(false);
        this.game.combat.spawnShockwave(this.pos.clone(), 5.5, 0xff2a1e, 0.4);
        this.body.position.y = 0;
        this.state = 'chase';
        this.attackCd = 1.2 * phaseCdMul;
      }
      return;
    }

    // ---------- 4. SINAR KEMBAR RAGNAROK BERPUTAR (FASE 2+) ----------
    if (this.state === 'sweep_laser') {
      this.stateT -= dt;
      if (this.subStep === 0) {
        // Telegraf awal 0.9s
        this.armL.rotation.x = -1.6;
        this.armR.rotation.x = -1.6;
        if (this.stateT <= 0) {
          this._clearTelegraphs();
          this.subStep = 1;
          this.stateT = this.phase >= 4 ? 2.6 : 2.25;
          this._laserHitCd = 0;
          this.game.audio.laser();
          this.game.camRig.shake(0.5);
          // Buat 2 silinder laser kembar (berlawanan 180° — di Fase 4 jadi 3 sinar 120°!)
          const beamCount = this.phase >= 4 ? 3 : 2;
          for (let b = 0; b < beamCount; b++) {
            const bm = new THREE.Mesh(
              new THREE.CylinderGeometry(0.42, 0.42, 1, 10, 1, true),
              new THREE.MeshBasicMaterial({ color: b === 0 ? 0xff1e2e : 0xffbf1a, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
            );
            bm.rotation.x = Math.PI / 2;
            this.fxGroup.add(bm);
            this._laserMeshes.push(bm);
          }
        }
      } else {
        // Sapukan sinar berputar; terhalang oleh 4 pilar obsidian sebagai cover taktis!
        const rotSpd = (this.phase >= 4 ? 1.28 : 1.05) * this._laserSpinDir;
        this._laserAngle += rotSpd * dt;
        this.facing = this._laserAngle;
        this.root.rotation.y = this.facing;
        this._laserHitCd -= dt;

        const beamCount = this._laserMeshes.length;
        const originY = 1.45;
        for (let b = 0; b < beamCount; b++) {
          const ang = this._laserAngle + (b / beamCount) * Math.PI * 2;
          const bdx = Math.sin(ang);
          const bdz = Math.cos(ang);
          const len = this._rayBlockedByPillar(this.pos.x, this.pos.z, bdx, bdz, 38.0);
          const bm = this._laserMeshes[b];
          bm.scale.set(1, len, 1);
          bm.position.set(this.pos.x + bdx * (len * 0.5), originY, this.pos.z + bdz * (len * 0.5));
          bm.rotation.set(0, ang, 0);
          bm.rotateX(Math.PI / 2);

          if (this._laserHitCd <= 0) {
            for (const pl of players) {
              const rx = pl.pos.x - this.pos.x;
              const rz = pl.pos.z - this.pos.z;
              const proj = rx * bdx + rz * bdz;
              if (proj > 0.6 && proj < len) {
                const perp = Math.abs(rx * bdz - rz * bdx);
                if (perp < 1.15 && pl.pos.y < 2.2) {
                  this._damagePlayer(pl, Math.round(this.dmg * 0.9), this.pos);
                  this._laserHitCd = 0.28;
                }
              }
            }
          }
        }
        if (this.stateT <= 0) {
          this._clearLaserMeshes();
          this.state = 'chase';
          this.attackCd = 1.35 * phaseCdMul;
        }
      }
      return;
    }

    // ---------- 5. TRIPLE LOMPATAN KIAMAT (FASE 2+) ----------
    if (this.state === 'leap_slam') {
      this.stateT -= dt;
      const dur = 0.85;
      const u = 1 - Math.max(0, this.stateT / dur);
      // Busur parabolik setinggi 14 m!
      this.pos.x = this._leapStart.x + (this.targetPos.x - this._leapStart.x) * u;
      this.pos.z = this._leapStart.z + (this.targetPos.z - this._leapStart.z) * u;
      this.pos.y = Math.sin(u * Math.PI) * 14.5;
      this.armR.rotation.x = -2.6;
      this.armL.rotation.x = -2.2;
      if (this.stateT <= 0) {
        this.pos.y = 0;
        this._clampToArena();
        this._clearTelegraphs();
        this.game.audio.explosion(false);
        this.game.camRig.shake(0.75);
        this.game.combat.spawnShockwave(this.pos.clone(), 6.4, 0xff2a1e, 0.5);
        this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xff5a12, 22, 11, 0.9, 6);
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) <= 6.2) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.35), this.pos);
          }
        }
        this._spawnMagmaPool(this.pos.x, this.pos.z, 3.0, 4.8);
        this._leapCount--;
        if (this._leapCount > 0 && target) {
          this._leapStart.copy(this.pos);
          this.targetPos.set(target.pos.x, 0, target.pos.z);
          this.facing = Math.atan2(this.targetPos.x - this.pos.x, this.targetPos.z - this.pos.z);
          this.root.rotation.y = this.facing;
          this._addCircleTelegraph(this.targetPos, 6.2, 0xff1e2e);
          this.game.audio.telegraph();
          this.stateT = dur;
        } else {
          this.state = 'chase';
          this.attackCd = 1.45 * phaseCdMul;
        }
      }
      return;
    }

    // ---------- 6. GELOMBANG CINCIN LOMPAT + VOID BOLTS (FASE 3+) ----------
    if (this.state === 'ring_nova') {
      this.stateT -= dt;
      this.armR.rotation.x = -2.4;
      this.armL.rotation.x = -2.4;
      this.body.position.y = 0.65 + Math.sin(this.time * 16) * 0.18;
      if (this.stateT <= 0) {
        this.game.audio.thunder(0);
        this.game.camRig.shake(0.5);
        this._spawnJumpShockRing(this.pos);
        // Juga luncurkan 3 bola energi void ke arah pemain!
        if (target) {
          const baseA = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
          const origin = this.pos.clone().add(new THREE.Vector3(0, 2.4, 0));
          for (const off of [-0.28, 0, 0.28]) {
            const dir = new THREE.Vector3(Math.sin(baseA + off), -0.04, Math.cos(baseA + off)).normalize();
            this.game.combat.spawnProjectile({
              pos: origin.clone(),
              dir,
              speed: 23,
              damage: Math.round(this.dmg * 0.85),
              fromPlayer: false,
              color: 0xc026d3,
              radius: 0.5,
              scaleX: 1.25,
              scaleY: 1.25,
              scaleZ: 1.45,
              life: 2.6
            });
          }
        }
        this._ringCount--;
        if (this._ringCount > 0) {
          this.stateT = this.phase >= 4 ? 0.68 : 0.82;
        } else {
          this.body.position.y = 0;
          this.state = 'chase';
          this.attackCd = 1.4 * phaseCdMul;
        }
      }
      return;
    }

    // ---------- 7. TELEPORTASI EKSEKUSI KEHAMPAAN (FASE 3+) ----------
    if (this.state === 'blink_strike') {
      this.stateT -= dt;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.root.visible = true;
        this.pos.set(this.targetPos.x, 0, this.targetPos.z);
        this._clampToArena();
        if (target) {
          this.facing = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
          this.root.rotation.y = this.facing;
        }
        this.armR.rotation.x = 1.1;
        this.game.audio.explosion(false);
        this.game.audio.bossRoar();
        this.game.camRig.shake(0.82);
        this.game.combat.spawnShockwave(this.pos.clone(), 5.8, 0xc026d3, 0.48);
        this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), 0xff1e2e, 26, 12, 1.0, 6);
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) <= 5.6) {
            this._damagePlayer(pl, Math.round(this.dmg * 1.45), this.pos);
          }
        }
        this.state = 'chase';
        this.attackCd = 1.25 * phaseCdMul;
      }
      return;
    }

    // ---------- 8. KIAMAT SPIRAL BARRAGE (FASE 4 ULTIMATE!) ----------
    if (this.state === 'apocalypse') {
      this.stateT -= dt;
      // Tarik lembut ke pusat arena & melayang berputar memuntahkan badai bola kehampaan + meteor!
      this.pos.x += (0 - this.pos.x) * Math.min(1, dt * 3.5);
      this.pos.z += (0 - this.pos.z) * Math.min(1, dt * 3.5);
      this.pos.y = 2.8 + Math.sin(this.time * 8) * 0.35;
      this._apocSpin += dt * 4.4;
      this.root.rotation.y = this._apocSpin;
      this.armR.rotation.x = -1.6;
      this.armL.rotation.x = -1.6;

      this._apocFireT -= dt;
      if (this._apocFireT <= 0) {
        this._apocFireT = 0.28;
        this.game.audio.enemyShoot();
        const origin = this.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
        for (let k = 0; k < 6; k++) {
          const a = this._apocSpin + (k / 6) * Math.PI * 2;
          const dir = new THREE.Vector3(Math.sin(a), -0.1, Math.cos(a)).normalize();
          this.game.combat.spawnProjectile({
            pos: origin.clone(),
            dir,
            speed: 20,
            damage: Math.round(this.dmg * 0.8),
            fromPlayer: false,
            color: k % 2 === 0 ? 0xff1e2e : 0xffbf1a,
            radius: 0.48,
            scaleX: 1.2,
            scaleY: 1.2,
            scaleZ: 1.2,
            life: 2.8
          });
        }
      }

      this._apocMeteorT -= dt;
      if (this._apocMeteorT <= 0 && target) {
        this._apocMeteorT = 0.72;
        this._spawnMeteorAt(target.pos.x + (Math.random() - 0.5) * 4, target.pos.z + (Math.random() - 0.5) * 4, 0.92);
      }

      if (this.stateT <= 0) {
        this.pos.y = 0;
        this._spawnJumpShockRing(this.pos);
        this.game.audio.explosion(true);
        this.game.combat.spawnTimeframeExplosion(this.pos, 8.2, { isNuke: true });
        this.state = 'chase';
        this.attackCd = 1.35;
      }
    }
  }

  _pickAttack(target, dist, phaseCdMul) {
    const pool = ['cleave', 'meteors', 'dash'];
    if (this.phase >= 2) pool.push('sweep_laser', 'leap_slam');
    if (this.phase >= 3) pool.push('ring_nova', 'blink_strike');
    if (this.phase >= 4) pool.push('apocalypse', 'leap_slam', 'ring_nova');

    // Hindari mengulang serangan sama berturut-turut
    let choice = pool[Math.floor(Math.random() * pool.length)];
    if (choice === this.lastAttack && pool.length > 1) {
      choice = pool[(pool.indexOf(choice) + 1) % pool.length];
    }
    if (dist < 7.0 && Math.random() < 0.35 && this.lastAttack !== 'cleave') choice = 'cleave';
    this.lastAttack = choice;

    if (choice === 'cleave') {
      this.state = 'cleave';
      this.subStep = 0;
      this.stateT = 0.56 * phaseCdMul;
      this.facing = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
      this.root.rotation.y = this.facing;
      const slamP = new THREE.Vector3(this.pos.x + Math.sin(this.facing) * 3.2, 0, this.pos.z + Math.cos(this.facing) * 3.2);
      this._addCircleTelegraph(slamP, 6.2, 0xff1e2e);
      this.game.audio.telegraph();
    } else if (choice === 'meteors') {
      this.state = 'meteors';
      this.stateT = 0.55;
      this.game.audio.telegraph();
      this.game.ui.toast('AWAS! Hujan Meteor Ragnarok jatuh dari langit!', 1600);
    } else if (choice === 'dash') {
      this.state = 'dash';
      this.stateT = 1.25;
      this._dashDir.set(target.pos.x - this.pos.x, 0, target.pos.z - this.pos.z).normalize();
      this.facing = Math.atan2(this._dashDir.x, this._dashDir.z);
      this.root.rotation.y = this.facing;
      this._addLineTelegraph(this.pos, this._dashDir, 28, 3.8, 0xff2a1e);
      this.game.audio.telegraph();
    } else if (choice === 'sweep_laser') {
      this.state = 'sweep_laser';
      this.subStep = 0;
      this.stateT = 0.92;
      this._laserAngle = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z) - 0.55;
      this._laserSpinDir = Math.random() < 0.5 ? 1 : -1;
      const beamCount = this.phase >= 4 ? 3 : 2;
      for (let b = 0; b < beamCount; b++) {
        const a = this._laserAngle + (b / beamCount) * Math.PI * 2;
        this._addLineTelegraph(this.pos, new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 34, 1.5, 0xffbf1a);
      }
      this.game.audio.telegraph();
      this.game.ui.toast('SINAR KEMBAR RAGNAROK! Berlindung di balik Pilar Obsidian atau lari memutar!', 2200);
    } else if (choice === 'leap_slam') {
      this.state = 'leap_slam';
      this._leapCount = this.phase >= 4 ? 3 : 2;
      this._leapStart.copy(this.pos);
      this.targetPos.set(target.pos.x, 0, target.pos.z);
      this.facing = Math.atan2(this.targetPos.x - this.pos.x, this.targetPos.z - this.pos.z);
      this.root.rotation.y = this.facing;
      this._addCircleTelegraph(this.targetPos, 6.2, 0xff1e2e);
      this.game.audio.telegraph();
      this.game.ui.toast('LOMPATAN KIAMAT! Terus berlari menghindar!', 1700);
      this.stateT = 0.85;
    } else if (choice === 'ring_nova') {
      this.state = 'ring_nova';
      this._ringCount = 3;
      this.stateT = 0.52;
      this.game.audio.telegraph();
      this.game.ui.toast('GELOMBANG CINCIN RAGNAROK! LOMPAT [Spasi] melewati cincin merah!', 2300);
    } else if (choice === 'blink_strike') {
      this.state = 'blink_strike';
      this.stateT = 0.72;
      this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 2.5, 0)), 0xc026d3, 22, 9, 0.8, 5);
      this.root.visible = false;
      const behindAng = (target.facing || 0) + Math.PI;
      const tx = target.pos.x + Math.sin(behindAng) * 2.2;
      const tz = target.pos.z + Math.cos(behindAng) * 2.2;
      this.targetPos.set(tx, 0, tz);
      this._addCircleTelegraph(this.targetPos, 5.6, 0xc026d3);
      this.game.audio.portal();
      this.game.ui.toast('AWAS! Malakor berteleportasi ke belakangmu!', 1400);
    } else if (choice === 'apocalypse') {
      this.state = 'apocalypse';
      this.stateT = 3.2;
      this._apocSpin = this.facing;
      this._apocFireT = 0.25;
      this._apocMeteorT = 0.5;
      this.game.audio.bossRoar();
      if (this.game.audio.warHorn) this.game.audio.warHorn(0.05);
      this.game.ui.toast('KIAMAT SPIRAL RAGNAROK! Hindari badai peluru & hujan meteor!', 2600);
    }
  }

  dispose() {
    this._clearTelegraphs();
    this._clearLaserMeshes();
    for (const m of this.meteors) {
      for (const obj of [m.ring, m.fill, m.rock]) {
        if (obj.parent) obj.parent.remove(obj);
        obj.geometry.dispose();
        obj.material.dispose();
      }
    }
    this.meteors.length = 0;
    for (const mp of this.magmaPools) {
      if (mp.mesh.parent) mp.mesh.parent.remove(mp.mesh);
      mp.mesh.geometry.dispose();
      mp.mesh.material.dispose();
    }
    this.magmaPools.length = 0;
    for (const sr of this.shockRings) {
      if (sr.mesh.parent) sr.mesh.parent.remove(sr.mesh);
      sr.mesh.geometry.dispose();
      sr.mesh.material.dispose();
    }
    this.shockRings.length = 0;
    if (this.fxGroup.parent) this.fxGroup.parent.remove(this.fxGroup);
    if (this.root.parent) this.root.parent.remove(this.root);
    disposeTree(this.root);
  }
}

// ===================== ARENA FINAL BOSS: KOLOSEUM KEHAMPAAN RAGNAROK =====================
export class FinalBossWorld {
  constructor(game, gen, returnHubPos) {
    this.game = game;
    this.gen = Math.max(1, gen || 1);
    this.returnHubPos = returnHubPos || [75.0, 0.28, -113.5];

    this.group = new THREE.Group();
    this.group.name = 'finalboss_colosseum';
    this.colliders = [];
    this.interactables = [];
    this.time = 0;
    this.elapsed = 0;
    this.lives = 2;
    this.victory = false;
    this.portalCooldown = 2.0;

    this.spawn = new THREE.Vector3(0, 0, 22.5);
    this.spawnYaw = Math.PI;
    this.bgColor = new THREE.Color(0x160509);
    this.fog = new THREE.Fog(0x24070e, 38, 128);

    this.brazierFlames = [];
    this.runeRings = [];
    this.returnVisual = null;
    this.returnLabel = null;
    this.emberPoints = null;
    this.lavaMat = null;
    this.skyMat = null;

    this._buildArena();
    this._buildReturnPortal();
    this._buildEmbers();
    attachColliderGrid(this.colliders, 10);

    this.boss = new RagnarokOverlordBoss(game, this, this.gen, (bossPos) => this._onBossDefeated(bossPos));
    this.game.ui.showBossBar(this.boss.name);
  }

  _addBox(minX, minY, minZ, maxX, maxY, maxZ) {
    this.colliders.push(new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ)));
  }

  _buildArena() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const loader = new THREE.TextureLoader();

    // Kubah langit gerhana berdarah Ragnarok
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 512;
    skyCanvas.height = 256;
    const g = skyCanvas.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#090206');
    grad.addColorStop(0.45, '#2b0610');
    grad.addColorStop(0.75, '#6e1116');
    grad.addColorStop(1.0, '#180408');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    // Matahari Gerhana Hitam-Emas di langit utara!
    g.save();
    const rg = g.createRadialGradient(256, 86, 12, 256, 86, 68);
    rg.addColorStop(0, 'rgba(255,215,80,0.95)');
    rg.addColorStop(0.35, 'rgba(255,42,30,0.65)');
    rg.addColorStop(1, 'rgba(255,30,20,0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(256, 86, 68, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#070205';
    g.beginPath();
    g.arc(256, 86, 20, 0, Math.PI * 2);
    g.fill();
    g.restore();
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), this.skyMat);
    this.group.add(skyDome);

    // Pencahayaan apokaliptik vulkanik
    const hemi = new THREE.HemisphereLight(0xff7755, 0x26080e, 0.95);
    this.group.add(hemi);
    const sun = new THREE.DirectionalLight(0xffb48a, 1.55);
    sun.position.set(22, 36, 18);
    this.group.add(sun);
    const rim = new THREE.DirectionalLight(0xff1e2e, 0.9);
    rim.position.set(-24, 18, -28);
    this.group.add(rim);

    // Lautan Lava di bawah Koloseum
    this.lavaMat = new THREE.MeshBasicMaterial({ color: 0xcc2200 });
    const lavaSea = new THREE.Mesh(new THREE.CircleGeometry(130, 32), this.lavaMat);
    lavaSea.rotation.x = -Math.PI / 2;
    lavaSea.position.y = -3.8;
    this.group.add(lavaSea);

    // Lantai Batu Obsidian Koloseum dengan tekstur vulkanik asli
    const floorMap = loader.load('assets/dragon_floor_albedo.jpg');
    floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
    floorMap.repeat.set(11, 11);
    floorMap.colorSpace = THREE.SRGBColorSpace;
    floorMap.anisotropy = anis;
    const floorNrm = loader.load('assets/dragon_floor_normal.jpg');
    floorNrm.wrapS = floorNrm.wrapT = THREE.RepeatWrapping;
    floorNrm.repeat.set(11, 11);
    floorNrm.anisotropy = anis;

    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      normalMap: floorNrm,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: 0xa496a8,
      roughness: 0.72,
      metalness: 0.16
    });
    const darkObsidian = new THREE.MeshStandardMaterial({ color: 0x17121c, roughness: 0.75, metalness: 0.25 });
    const goldRuneMat = new THREE.MeshStandardMaterial({
      color: 0xffbf1a,
      emissive: 0xff5a00,
      emissiveIntensity: 1.45,
      roughness: 0.25
    });
    const crimsonGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff1e2e,
      emissive: 0xe6001a,
      emissiveIntensity: 1.75,
      roughness: 0.2
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff6a1a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const platform = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R, ARENA_R + 4.5, 4.0, 32), darkObsidian);
    platform.position.y = -2.0;
    platform.receiveShadow = true;
    this.group.add(platform);

    const floorTop = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R - 0.3, ARENA_R, 0.16, 32), floorMat);
    floorTop.position.y = -0.08;
    floorTop.receiveShadow = true;
    this.group.add(floorTop);

    // Collider lantai arena
    this._addBox(-ARENA_R, -1.5, -ARENA_R, ARENA_R, 0, ARENA_R);

    // Cincin Rune Ragnarok Bercahaya di lantai arena
    for (const [rad, mat] of [[9.5, crimsonGlowMat], [19.5, goldRuneMat], [31.5, crimsonGlowMat]]) {
      const rMesh = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.16, 8, 48), mat);
      rMesh.rotation.x = Math.PI / 2;
      rMesh.position.y = 0.04;
      this.group.add(rMesh);
      this.runeRings.push(rMesh);
    }

    // 16 Dinding Tembok Obsidian Berduri & Angklo Api Ragnarok di sekeliling Koloseum (penahan arena bundar!)
    const segs = 16;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const wx = Math.cos(a) * (ARENA_R - 0.8);
      const wz = Math.sin(a) * (ARENA_R - 0.8);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(13.8, 5.2, 2.2), darkObsidian);
      wall.position.set(wx, 2.5, wz);
      wall.rotation.y = -a + Math.PI / 2;
      this.group.add(wall);

      // Kolom menara + api abadi di tiap sudut tembok
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.55, 11.2, 6), darkObsidian);
      col.position.set(Math.cos(a + Math.PI / segs) * (ARENA_R - 0.5), 5.6, Math.sin(a + Math.PI / segs) * (ARENA_R - 0.5));
      this.group.add(col);
      const fl = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 0), flameMat);
      fl.position.set(col.position.x, 12.1, col.position.z);
      fl.scale.set(0.9, 1.65, 0.9);
      this.group.add(fl);
      this.brazierFlames.push({ mesh: fl, baseY: 12.1, phase: i * 0.8 });

      // AABB dinding melingkar (overlap aman agar pemain tak bisa keluar koloseum)
      const cx = Math.cos(a) * (PLAY_R + 1.4);
      const cz = Math.sin(a) * (PLAY_R + 1.4);
      this._addBox(cx - 4.4, 0, cz - 4.4, cx + 4.4, 8.0, cz + 4.4);
    }

    // 4 Pilar Monolith Obsidian di dalam arena (bisa dipakai berlindung dari Sinar Kembar Ragnarok!)
    for (let i = 0; i < COVER_PILLARS.length; i++) {
      const cp = COVER_PILLARS[i];
      const base = new THREE.Mesh(new THREE.CylinderGeometry(cp.r + 0.35, cp.r + 0.65, 0.75, 8), darkObsidian);
      base.position.set(cp.x, 0.375, cp.z);
      this.group.add(base);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(cp.r * 0.88, cp.r, 9.2, 8), darkObsidian);
      shaft.position.set(cp.x, 4.9, cp.z);
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      this.group.add(shaft);
      const band = new THREE.Mesh(new THREE.TorusGeometry(cp.r * 0.96, 0.14, 8, 16), goldRuneMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(cp.x, 4.8, cp.z);
      this.group.add(band);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), crimsonGlowMat);
      cap.position.set(cp.x, 10.6, cp.z);
      this.group.add(cap);
      this.brazierFlames.push({ mesh: cap, baseY: 10.6, phase: i * 1.5 });
      this._addBox(cp.x - cp.r, 0, cp.z - cp.r, cp.x + cp.r, 10.0, cp.z + cp.r);
    }
  }

  _buildReturnPortal() {
    const g = new THREE.Group();
    g.position.set(0, 0, 28.4);
    g.rotation.y = Math.PI;
    this.group.add(g);

    this.returnVisual = createArcPortalVisual(g, {
      scale: 0.86,
      color1: 0xff5a12,
      color2: 0xffbf1a,
      css: '#ff5a12',
      stoneHex: 0x3b2a34,
      reliefHex: 0x261a22,
      trimHex: 0x8f1d1d,
      auraPower: 1.4,
      tierLevel: 6
    });
    this._addBox(-3.65, 0, 26.8, -1.35, 8.6, 30.0);
    this._addBox(1.35, 0, 26.8, 3.65, 8.6, 30.0);

    this.returnLabel = makeLabelSprite(
      ['PORTAL MUNDUR', 'Kembali ke Pulau', 'Sentuh portal untuk keluar'],
      { accent: '#ff5a12', titleColor: '#ef4444', lineHeight: 0.44 }
    );
    this.returnLabel.position.set(0, 9.5, 0.4);
    g.add(this.returnLabel);
  }

  _buildEmbers() {
    const count = 240;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    this._emberVel = new Float32Array(count);
    const pal = [new THREE.Color(0xff2a1e), new THREE.Color(0xff8a1f), new THREE.Color(0xffdf6b)];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * (ARENA_R + 6);
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = Math.sin(a) * r;
      this._emberVel[i] = 1.6 + Math.random() * 3.4;
      const c = pal[i % pal.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.34,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.emberPoints = new THREE.Points(geo, mat);
    this.emberPoints.frustumCulled = false;
    this.group.add(this.emberPoints);
  }

  enterApocalypseSky() {
    this.bgColor.setHex(0x2b0408);
    this.fog.color.setHex(0x4a060e);
    this.fog.near = 28;
    this.fog.far = 105;
    if (this.game && this.game.scene) {
      this.game.scene.background = this.bgColor;
      this.game.scene.fog = this.fog;
    }
  }

  applyAtmosphere(scene) {
    scene.background = this.bgColor;
    scene.fog = this.fog;
  }

  getAllTargets() {
    const active = this.game.enemies.getActive();
    if (this.boss && this.boss.alive) return [...active, this.boss];
    return active;
  }

  getInteractable() {
    return null;
  }

  _onBossDefeated(bossPos) {
    if (this.victory) return;
    this.victory = true;
    this.game.ui.hideBossBar();
    this.game.enemies.clearAll();
    this.game.audio.victory();
    this.game.audio.explosion(true);

    // Ubah portal pulang menjadi Emas Legendaris!
    if (this.returnVisual) {
      this.returnVisual.energyMat.color.setHex(0xffd700);
      this.returnVisual.energyMat.emissive.setHex(0xffbf1a);
      this.returnVisual.ringAMat.color.setHex(0xffd700);
      this.returnVisual.ringAMat.emissive.setHex(0xffbf1a);
      this.returnVisual.ringBMat.color.setHex(0x22c55e);
      this.returnVisual.ringBMat.emissive.setHex(0x22c55e);
      this.returnVisual.floorAuraMat.color.setHex(0xffd700);
      this.returnVisual.floorRingMat.color.setHex(0x22c55e);
    }
    if (this.returnLabel) {
      setLabelSprite(
        this.returnLabel,
        ['KEMENANGAN RAGNAROK!', 'MALAKOR TELAH TUMBANG!', 'Masuki Portal \u2192 Kembali ke Pulau'],
        { accent: '#ffd700', titleColor: '#b45309', lineHeight: 0.46 }
      );
    }

    // Hadiah Legendaris raksasa sepadan dengan tingkat kesulitannya!
    const d = this.game.data;
    const gen = this.gen;
    const cudaGain = 3500 * gen;
    const scrapGain = 900 * gen;
    d.cuda += cudaGain;
    d.scrap += scrapGain;
    d.stats.finalBossKills = (d.stats.finalBossKills || 0) + 1;
    if (this.game.awardSkinCrystal) this.game.awardSkinCrystal(3);
    else d.crystals = (d.crystals || 0) + 3;

    const lootNames = [];
    for (let i = 0; i < 2; i++) {
      if (d.inventory.length < 24) {
        const it = generateEquipment(gen, 'legendary', d.nextItemId++);
        d.inventory.push(it);
        lootNames.push(`${RARITIES[it.rarity].name} ${it.name}`);
      } else {
        d.scrap += 300 * gen;
      }
    }

    if (this.game.player) this.game.player.hp = this.game.player.maxHp;
    if (this.game.coop && this.game.coop.active && this.game.player2) {
      this.game.player2.hp = this.game.player2.maxHp;
    }
    SaveSystem.save(d);

    this.game.combat.spawnTimeframeExplosion(bossPos, 10.5, { isNuke: true });
    this.game.combat.spawnBurst(bossPos.clone().add(new THREE.Vector3(0, 2.5, 0)), 0xffd700, 42, 14, 1.4, 8);
    // Trofi Hadiah 3D RX 480 GPU Emas Legendaris melayang di titik tumbangnya Malakor!
    if (!this.victoryTrophy) {
      this.victoryTrophy = buildRx480GpuModel({ scale: 2.35, accentColor: 0xffd700, withPedestal: true });
      this.victoryTrophy.position.set(bossPos.x, 2.35, bossPos.z);
      this.group.add(this.victoryTrophy);
    }
    this.game.ui.popup({
      kicker: 'FINAL BOSS RAGNAROK DITAKLUKKAN!',
      title: `+${formatNum(cudaGain)} CUDA \u2022 +${formatNum(scrapGain)} Scrap \u2022 +3 \uD83D\uDC8E Kristal`,
      sub: lootNames.length > 0
        ? `Drop Legendaris: ${lootNames.join(' & ')}! Masuki Portal Emas di belakang untuk kembali.`
        : 'Tas penuh (+Bonus Scrap)! Masuki Portal Emas di belakang untuk kembali ke pulau.',
      color: '#ffd700',
      big: true
    });
    this.game.ui.setObjective('KEMENANGAN! Malakor telah tumbang! Masuki Portal Emas di sisi selatan arena untuk kembali ke pulau!');
  }

  update(dt) {
    this.time += dt;
    if (!this.victory) this.elapsed += dt;
    const t = this.time;

    if (this.lavaMat) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      this.lavaMat.color.setRGB(0.75 + pulse * 0.25, 0.1 + pulse * 0.14, 0.02);
    }
    for (let i = 0; i < this.brazierFlames.length; i++) {
      const bf = this.brazierFlames[i];
      bf.mesh.rotation.y += dt * 2.4;
      bf.mesh.position.y = bf.baseY + Math.sin(t * 5.8 + bf.phase) * 0.2;
    }
    for (let i = 0; i < this.runeRings.length; i++) {
      this.runeRings[i].rotation.z += dt * (i % 2 === 0 ? 0.22 : -0.18);
    }
    if (this.returnVisual) this.returnVisual.animate(dt, t, 3.1);
    if (this.victoryTrophy) {
      this.victoryTrophy.rotation.y += dt * 1.65;
      this.victoryTrophy.position.y = 2.35 + Math.sin(t * 2.8) * 0.25;
      if (this.victoryTrophy.userData.ringA) this.victoryTrophy.userData.ringA.rotation.z += dt * 1.4;
      if (this.victoryTrophy.userData.ringB) this.victoryTrophy.userData.ringB.rotation.z -= dt * 2.1;
    }

    // Partikel abu & bara vulkanik naik ke langit
    if (this.emberPoints) {
      const arr = this.emberPoints.geometry.attributes.position.array;
      for (let i = 0; i < this._emberVel.length; i++) {
        const iy = i * 3 + 1;
        arr[iy] += this._emberVel[i] * dt;
        arr[i * 3] += Math.sin(t * 1.8 + i) * dt * 0.65;
        if (arr[iy] > 26) arr[iy] = 0.2;
      }
      this.emberPoints.geometry.attributes.position.needsUpdate = true;
    }

    if (this.boss) this.boss.update(dt);

    // Deteksi Sentuh Portal Pulang (tanpa tombol E!)
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    if (this.portalCooldown <= 0 && !this.game.transitioning && this.game.state === 'playing') {
      const p1 = this.game.player;
      const p2 = (this.game.coop && this.game.coop.active) ? this.game.player2 : null;
      for (const pl of [p1, p2]) {
        if (!pl || pl.isDefeated) continue;
        if (Math.abs(pl.pos.x) <= 1.55 && Math.abs(pl.pos.z - 28.4) <= 1.45 && pl.pos.y <= 3.8) {
          this.portalCooldown = 2.0;
          this.game.exitFinalBoss();
          break;
        }
      }
    }
  }

  dispose(scene) {
    if (this.boss) {
      this.boss.dispose();
      this.boss = null;
    }
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
