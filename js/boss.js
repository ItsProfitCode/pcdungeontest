// boss.js — Final Boss Stage 4: Jensen Huang (visual analog horror/brainrot prosedural, 3 fase, animasi Nyam Grab).
import * as THREE from 'three';
import { GENS, GEN_MULT } from './items.js';

function drawJensenFace(canvas, enraged, glitchSeed) {
  const g = canvas.getContext('2d');
  const scale = canvas.width / 256;
  const W = 256;
  const H = 256;
  g.save();
  g.scale(scale, scale);
  // Wajah karikatur analog horror kontras ekstrem (prosedural, bukan foto asli)
  g.fillStyle = enraged ? '#e8d4c8' : '#e2c9b4';
  g.fillRect(0, 0, W, H);

  // Rambut putih/perak khas di bagian atas
  g.fillStyle = '#e8ecee';
  g.fillRect(0, 0, W, 46);
  g.fillStyle = '#b9c2c9';
  for (let i = 0; i < 8; i++) g.fillRect(i * 32, 34, 24, 18);

  // Bayangan pipi ekstrem (analog horror)
  g.fillStyle = 'rgba(15, 10, 10, 0.55)';
  g.fillRect(0, 145, 42, 111);
  g.fillRect(W - 42, 145, 42, 111);
  g.fillStyle = 'rgba(0, 0, 0, 0.35)';
  g.fillRect(42, 85, 68, 52);
  g.fillRect(146, 85, 68, 52);

  // Kacamata tebal kotak
  g.strokeStyle = '#111111';
  g.lineWidth = 8;
  g.strokeRect(42, 84, 70, 50);
  g.strokeRect(144, 84, 70, 50);
  g.beginPath();
  g.moveTo(112, 106);
  g.lineTo(144, 106);
  g.stroke();

  // Mata melotot putih + pupil merah menyala saat aggro/enrage
  for (const cx of [77, 179]) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(cx, 109, 25, 21, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = enraged ? '#ff0000' : '#cc1111';
    g.beginPath();
    g.arc(cx + Math.sin(glitchSeed * 7) * 4, 109, enraged ? 13 : 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx - 3, 105, 3, 0, Math.PI * 2);
    g.fill();
  }

  // Mulut gelap bergigi tajam
  const mh = enraged ? 76 : 56;
  g.fillStyle = '#070203';
  g.fillRect(46, 162, 164, mh);
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 8; i++) {
    const tx = 52 + i * 20;
    // gigi atas
    g.beginPath();
    g.moveTo(tx, 162);
    g.lineTo(tx + 8, 162 + (enraged ? 24 : 16));
    g.lineTo(tx + 16, 162);
    g.fill();
    // gigi bawah
    g.beginPath();
    g.moveTo(tx, 162 + mh);
    g.lineTo(tx + 8, 162 + mh - (enraged ? 22 : 14));
    g.lineTo(tx + 16, 162 + mh);
    g.fill();
  }

  // Scanline VHS & glitch horizontal
  g.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 2);
  if (Math.random() < (enraged ? 0.85 : 0.4)) {
    const gy = Math.floor(Math.random() * H);
    g.fillStyle = Math.random() < 0.5 ? 'rgba(118,185,0,0.45)' : 'rgba(255,0,40,0.45)';
    g.fillRect(0, gy, W, 6 + Math.random() * 10);
  }
  g.restore();
}

export class JensenBoss {
  constructor(game, arenaCenter, arenaHalf, gen, onDefeated, diffOpts = null) {
    this.game = game;
    this.arenaCenter = arenaCenter.clone();
    this.arenaHalf = arenaHalf;
    this.gen = gen;
    this.genData = GENS[gen] || GENS[1];
    const dTag = diffOpts && diffOpts.tag ? ` [${diffOpts.tag}]` : '';
    const hpMul = (diffOpts && diffOpts.hpMul) || 1;
    const dmgMul = (diffOpts && diffOpts.dmgMul) || 1;
    const spdMul = (diffOpts && diffOpts.spdMul) || 1;
    this.name = this.genData.boss + dTag;
    this.baseSpeed = this.genData.bossSpeed * spdMul;
    this.onDefeated = onDefeated;

    const mult = GEN_MULT[gen] || 1;
    this.maxHp = Math.round(950 * mult * hpMul);
    this.hp = this.maxHp;
    this.dmg = Math.round(24 * mult * dmgMul);
    this.phase = 1;
    this.alive = true;
    this.radius = 1.9;
    this.height = 4.6;
    this.facing = 0;
    this.slowT = 0;
    this.flashT = 0;
    this.time = 0;
    this.attackCd = 1.8;
    this.state = 'chase'; // chase | slam | laser | raytrace | dash | grab | phase_shift
    this.stateT = 0;
    this.targetPos = new THREE.Vector3();
    this.telegraphs = [];
    this.hazards = [];
    this.glitchTimer = 0;

    this.root = new THREE.Group();
    this.root.position.copy(arenaCenter).add(new THREE.Vector3(0, 0, -10));
    this.pos = this.root.position;
    game.scene.add(this.root);

    this._buildModel();
  }

  _buildModel() {
    this.mLeather = new THREE.MeshStandardMaterial({ color: 0x111316, roughness: 0.3, metalness: 0.35 });
    this.mDark = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.7 });
    this.mZipper = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.25, metalness: 0.85 });
    this.mGreen = new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.9 });
    this.mSkin = new THREE.MeshStandardMaterial({ color: 0xdcc0a8, roughness: 0.65 });

    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 512;
    drawJensenFace(this.faceCanvas, false, 0);
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.mFace = new THREE.MeshBasicMaterial({ map: this.faceTex });

    this.body = new THREE.Group();
    this.root.add(this.body);

    const add = (geo, mat, x, y, z, parent = this.body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    // Jaket kulit hitam high-poly (48 segmen)
    const jacket = add(new THREE.CapsuleGeometry(0.95, 1.0, 24, 48), this.mLeather, 0, 2.0, 0);
    jacket.scale.set(1.12, 1, 0.72);
    const collar = add(new THREE.TorusGeometry(0.76, 0.16, 18, 48), this.mLeather, 0, 2.9, 0);
    collar.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.045, 0.045, 1.75, 20), this.mZipper, 0, 2.0, 0.68);
    add(new THREE.CapsuleGeometry(0.08, 0.2, 12, 24), this.mGreen, 0.5, 2.32, 0.66).rotation.z = Math.PI / 2;

    // Kaki kapsul high-poly
    this.legL = add(new THREE.CapsuleGeometry(0.36, 0.68, 16, 32), this.mDark, 0.5, 0.58, 0);
    this.legR = add(new THREE.CapsuleGeometry(0.36, 0.68, 16, 32), this.mDark, -0.5, 0.58, 0);

    // Tangan berjaket kulit high-poly
    this.armL = new THREE.Group();
    this.armL.position.set(1.36, 2.68, 0);
    this.body.add(this.armL);
    add(new THREE.SphereGeometry(0.38, 28, 20), this.mLeather, 0, 0, 0, this.armL);
    add(new THREE.CapsuleGeometry(0.3, 1.15, 16, 32), this.mLeather, 0, -0.78, 0, this.armL);

    this.armR = new THREE.Group();
    this.armR.position.set(-1.36, 2.68, 0);
    this.body.add(this.armR);
    add(new THREE.SphereGeometry(0.38, 28, 20), this.mLeather, 0, 0, 0, this.armR);
    add(new THREE.CapsuleGeometry(0.3, 1.15, 16, 32), this.mLeather, 0, -0.78, 0, this.armR);

    // Kepala kapsul high-poly dengan proyeksi wajah HD 512x512 di bagian depan
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 3.05, 0);
    this.body.add(this.headPivot);
    this.headMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.96, 0.48, 24, 48), this.mSkin);
    this.headMesh.position.y = 0.98;
    this.headMesh.castShadow = true;
    this.headPivot.add(this.headMesh);
    const faceShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.98, 0.98, 1.48, 48, 1, true, -0.85, 1.7),
      this.mFace
    );
    faceShield.position.y = 0.98;
    this.headPivot.add(faceShield);
  }

  getHeadWorldPos(out = new THREE.Vector3()) {
    return this.headMesh.getWorldPosition(out);
  }

  takeDamage(amount) {
    if (!this.alive) return 0;
    const dmg = Math.max(1, Math.round(amount));
    this.hp = Math.max(0, this.hp - dmg);
    this.flashT = 0.12;
    const frac = this.hp / this.maxHp;

    if (this.phase === 1 && frac <= 0.66) this._enterPhase(2);
    else if (this.phase === 2 && frac <= 0.33) this._enterPhase(3);

    if (this.hp <= 0) {
      this.alive = false;
      this._clearTelegraphs();
      this._clearHazards();
      this.root.visible = false;
      if (this.onDefeated) this.onDefeated(this);
    }
    return dmg;
  }

  _enterPhase(p) {
    this.phase = p;
    this.state = 'phase_shift';
    this.stateT = 1.1;
    this._clearTelegraphs();
    this.game.audio.bossRoar();
    this.game.camRig.shake(0.85);
    this.game.ui.flashRed();
    // Skala boss sedikit membesar tiap fase
    const sc = p === 2 ? 1.1 : 1.22;
    this.body.scale.setScalar(sc);
    if (p === 3) {
      this.headPivot.scale.setScalar(1.32); // kepala membesar saat enrage
      this.game.ui.toast(`${this.name} ENRAGE! Waspadai DLSS Dash & Nyam Grab!`, 3200);
    } else {
      this.game.ui.toast(`${this.name} masuk Fase 2! Waspadai Laser & Ray Tracing!`, 3000);
    }
    drawJensenFace(this.faceCanvas, p === 3, this.time);
    this.faceTex.needsUpdate = true;
  }

  _addCircleTelegraph(pos, radius, color = 0xff2222) {
    const geo = new THREE.RingGeometry(0.1, radius, 36);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.08, pos.z);
    this.game.scene.add(mesh);
    this.telegraphs.push(mesh);
    return mesh;
  }

  _addLineTelegraph(from, dir, length, width = 0.7, color = 0xff1e1e) {
    const geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(from.x + dir.x * (length * 0.5), 0.1, from.z + dir.z * (length * 0.5));
    mesh.rotation.y = Math.atan2(dir.x, dir.z);
    this.game.scene.add(mesh);
    this.telegraphs.push(mesh);
    return mesh;
  }

  _clearTelegraphs() {
    for (const m of this.telegraphs) {
      this.game.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.telegraphs.length = 0;
  }

  _spawnHazardZone(pos) {
    const geo = new THREE.CircleGeometry(3.6, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2200, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.07, pos.z);
    this.game.scene.add(mesh);
    this.hazards.push({ pos: pos.clone(), radius: 3.6, life: 6.5, tick: 0.3, mesh, mat });
  }

  _clearHazards() {
    for (const h of this.hazards) {
      this.game.scene.remove(h.mesh);
      h.mesh.geometry.dispose();
      h.mesh.material.dispose();
    }
    this.hazards.length = 0;
  }

  _clampToArena() {
    const pad = 2.6;
    const minX = this.arenaCenter.x - this.arenaHalf + pad;
    const maxX = this.arenaCenter.x + this.arenaHalf - pad;
    const minZ = this.arenaCenter.z - this.arenaHalf + pad;
    const maxZ = this.arenaCenter.z + this.arenaHalf - pad;
    this.pos.x = Math.max(minX, Math.min(maxX, this.pos.x));
    this.pos.z = Math.max(minZ, Math.min(maxZ, this.pos.z));
  }

  _getActivePlayers() {
    const list = [this.game.player];
    if (this.game.coop && this.game.coop.active && this.game.player2) list.push(this.game.player2);
    return list;
  }

  _getTargetPlayer() {
    const p1 = this.game.player;
    const p2 = (this.game.coop && this.game.coop.active && this.game.player2) ? this.game.player2 : null;
    if (!p2 || p2.isDefeated) return p1;
    if (p1.isDefeated) return p2;
    const d1 = this.pos.distanceToSquared(p1.pos);
    const d2 = this.pos.distanceToSquared(p2.pos);
    return d2 < d1 ? p2 : p1;
  }

  _damageActivePlayer(pl, amount, sourcePos) {
    if (!pl || pl.isDefeated) return;
    if (pl === this.game.player2) this.game.combat.damagePlayer2(amount, sourcePos);
    else this.game.combat.damagePlayer(amount, sourcePos);
  }

  update(dt, dungeon) {
    if (!this.alive) return;
    this.time += dt;
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);

    // Glitch wajah analog horror berkala
    this.glitchTimer -= dt;
    if (this.glitchTimer <= 0) {
      this.glitchTimer = this.phase === 3 ? 0.14 : 0.38;
      drawJensenFace(this.faceCanvas, this.phase === 3, this.time);
      this.faceTex.needsUpdate = true;
    }

    // Kepala bergetar miring saat aggro/marah
    const shakeAmp = this.phase === 3 ? 0.22 : (this.phase === 2 ? 0.11 : 0.05);
    this.headPivot.rotation.z = Math.sin(this.time * (this.phase === 3 ? 34 : 18)) * shakeAmp;
    this.headPivot.rotation.x = Math.cos(this.time * 22) * shakeAmp * 0.5;

    // Hit flash
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt);
      this.mLeather.emissive.setRGB(0.7, 0.7, 0.7);
    } else {
      this.mLeather.emissive.setRGB(0, 0, 0);
    }

    // Update zona lantai berbahaya Fase 3 (kena P1 & P2 di Co-Op)
    const players = this._getActivePlayers();
    const player = this._getTargetPlayer();
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.life -= dt;
      h.tick -= dt;
      h.mat.opacity = 0.3 + 0.18 * Math.sin(this.time * 10);
      if (h.tick <= 0) {
        let hitAny = false;
        for (const pl of players) {
          if (pl.isDefeated) continue;
          if (Math.hypot(pl.pos.x - h.pos.x, pl.pos.z - h.pos.z) < h.radius) {
            this._damageActivePlayer(pl, Math.round(this.dmg * 0.55), h.pos);
            hitAny = true;
          }
        }
        if (hitAny) h.tick = 0.65;
      }
      if (h.life <= 0) {
        this.game.scene.remove(h.mesh);
        h.mesh.geometry.dispose();
        h.mesh.material.dispose();
        this.hazards.splice(i, 1);
      }
    }

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;

    if (this.state === 'phase_shift') {
      this.stateT -= dt;
      this.armL.rotation.x = -2.6;
      this.armR.rotation.x = -2.6;
      if (this.stateT <= 0) {
        this.state = 'chase';
        this.attackCd = 0.9;
      }
      return;
    }

    if (this.state === 'chase') {
      this.facing = Math.atan2(dx, dz);
      this.root.rotation.y = this.facing;
      const spd = this.baseSpeed * (this.phase === 3 ? 1.25 : 1) * (this.slowT > 0 ? 0.6 : 1);
      if (dist > 3.2) {
        this.pos.x += (dx / dist) * spd * dt;
        this.pos.z += (dz / dist) * spd * dt;
        this._clampToArena();
      }
      const sw = Math.sin(this.time * 7) * 0.5;
      this.legL.rotation.x = sw;
      this.legR.rotation.x = -sw;
      this.armL.rotation.x = -sw * 0.7;
      this.armR.rotation.x = sw * 0.7;

      this.attackCd -= dt;
      if (this.attackCd <= 0 && !player.isDefeated) {
        this._pickAttack(dungeon);
      }
      return;
    }

    if (this.state === 'slam') {
      this.stateT -= dt;
      this.armL.rotation.x = -2.8;
      this.armR.rotation.x = -2.8;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.explosion();
        this.game.camRig.shake(0.55);
        this.game.combat.spawnTimeframeExplosion(this.targetPos, 5.2);
        this.game.combat.spawnShockwave(this.targetPos, 5.5, 0xff2b2b, 0.35);
        this.game.combat.spawnBurst(this.targetPos.clone().add(new THREE.Vector3(0, 0.5, 0)), 0x76b900, 18, 8, 1.1);
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.targetPos.x, pl.pos.z - this.targetPos.z) <= 5.5) {
            this._damageActivePlayer(pl, Math.round(this.dmg * 1.2), this.targetPos);
          }
        }
        this.state = 'chase';
        this.attackCd = this.phase === 3 ? 1.4 : 2.1;
      }
      return;
    }

    if (this.state === 'laser') {
      this.stateT -= dt;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.laser();
        this.game.camRig.shake(0.4);
        const eye = this.getHeadWorldPos();
        const dir = this.targetPos.clone().sub(this.pos).setY(0).normalize();
        const end = eye.clone().addScaledVector(dir, 36);
        this.game.combat.spawnBeam(eye, end, 0xff1122, 0.32, 0.38);
        this._checkLineHit(this.pos, dir, 36, 1.4, Math.round(this.dmg * 1.15));
        this.state = 'chase';
        this.attackCd = 1.8;
      }
      return;
    }

    if (this.state === 'raytrace') {
      this.stateT -= dt;
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.game.audio.laser();
        this.game.camRig.shake(0.5);
        const eye = this.getHeadWorldPos();
        for (const dir of this._rayDirs) {
          const end = eye.clone().addScaledVector(dir, 34);
          this.game.combat.spawnBeam(eye, end, 0x76b900, 0.24, 0.42);
          this._checkLineHit(this.pos, dir, 34, 1.2, Math.round(this.dmg * 1.05));
        }
        this.state = 'chase';
        this.attackCd = 2.0;
      }
      return;
    }

    if (this.state === 'dash') {
      this.stateT -= dt;
      if (this.stateT > 0.35) {
        // ancang-ancang DLSS Dash
        this.body.position.y = -0.25;
      } else {
        this.body.position.y = 0;
        this.pos.addScaledVector(this._dashDir, (this.baseSpeed * 3.4) * dt);
        this._clampToArena();
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) < 2.6) {
            this._damageActivePlayer(pl, Math.round(this.dmg * 1.1), this.pos);
          }
        }
      }
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.body.position.y = 0;
        this.state = 'chase';
        this.attackCd = 1.3;
      }
      return;
    }

    if (this.state === 'grab') {
      // Nyam Grab: telegraf 1.2 detik, lalu menerkam
      this.stateT -= dt;
      this.armL.rotation.x = -1.6;
      this.armR.rotation.x = -1.6;
      this.headPivot.scale.setScalar(1.32 + Math.sin(this.time * 40) * 0.12);
      if (this.stateT <= 0) {
        this._clearTelegraphs();
        this.headPivot.scale.setScalar(1.32);
        this.game.audio.bossRoar();
        this.game.camRig.shake(0.65);
        const dir = this.targetPos.clone().sub(this.pos).setY(0).normalize();
        this.pos.addScaledVector(dir, Math.min(8, this.pos.distanceTo(this.targetPos)));
        this._clampToArena();
        for (const pl of players) {
          if (Math.hypot(pl.pos.x - this.pos.x, pl.pos.z - this.pos.z) <= 4.4) {
            this._damageActivePlayer(pl, Math.round(this.dmg * 1.75), this.pos);
          }
        }
        this.state = 'chase';
        this.attackCd = 1.6;
      }
    }
  }

  _checkLineHit(origin, dir, length, halfWidth, damage) {
    for (const pl of this._getActivePlayers()) {
      if (pl.isDefeated) continue;
      const p = pl.pos;
      const rx = p.x - origin.x;
      const rz = p.z - origin.z;
      const proj = rx * dir.x + rz * dir.z;
      if (proj < 0 || proj > length) continue;
      const perp = Math.abs(rx * dir.z - rz * dir.x);
      if (perp <= halfWidth) {
        this._damageActivePlayer(pl, damage, origin);
      }
    }
  }

  _pickAttack(dungeon) {
    const player = this._getTargetPlayer();
    const r = Math.random();

    if (this.phase === 1) {
      if (r < 0.34) {
        // Lempar GPU Shard (3 proyektil kipas)
        this.game.audio.enemyShoot();
        const origin = this.pos.clone().add(new THREE.Vector3(0, 2.4, 0));
        const baseAng = Math.atan2(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
        for (const off of [-0.25, 0, 0.25]) {
          const dir = new THREE.Vector3(Math.sin(baseAng + off), -0.05, Math.cos(baseAng + off)).normalize();
          this.game.combat.spawnProjectile({
            pos: origin.clone(),
            dir,
            speed: 22,
            damage: this.dmg,
            fromPlayer: false,
            color: 0x76b900,
            radius: 0.45,
            scaleX: 1.5,
            scaleY: 0.7,
            scaleZ: 1.6,
            life: 2.5
          });
        }
        this.attackCd = 1.7;
      } else if (r < 0.72) {
        // Area Slam dengan telegraf lingkaran merah
        this.state = 'slam';
        this.stateT = 0.95;
        this.targetPos.copy(player.pos);
        this.game.audio.telegraph();
        this._addCircleTelegraph(this.targetPos, 5.5, 0xff2222);
      } else {
        // Memanggil minion (maks 4 hidup)
        if (dungeon && this.game.enemies.countAliveInRoom(3) < 3) {
          this.game.audio.bossRoar();
          const pool = ['bug_crawler', 'screw_bot', 'fan_drone'];
          for (let i = 0; i < 2; i++) {
            const ang = Math.random() * Math.PI * 2;
            const sp = this.pos.clone().add(new THREE.Vector3(Math.cos(ang) * 5, 0, Math.sin(ang) * 5));
            dungeon.spawnBossMinion(pool[Math.floor(Math.random() * pool.length)], sp);
          }
          this.game.ui.toast(`${this.name} memanggil pasukan minion!`);
        }
        this.attackCd = 2.2;
      }
      return;
    }

    if (this.phase === 2) {
      if (r < 0.36) {
        // Laser dari mata (garis telegraf merah 1 detik)
        this.state = 'laser';
        this.stateT = 1.0;
        this.targetPos.copy(player.pos);
        const dir = this.targetPos.clone().sub(this.pos).setY(0).normalize();
        this.facing = Math.atan2(dir.x, dir.z);
        this.root.rotation.y = this.facing;
        this.game.audio.telegraph();
        this._addLineTelegraph(this.pos, dir, 36, 1.3, 0xff1e1e);
      } else if (r < 0.68) {
        // Pola Ray Tracing: 5 laser menyebar
        this.state = 'raytrace';
        this.stateT = 1.05;
        const base = Math.atan2(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
        this._rayDirs = [];
        for (let i = -2; i <= 2; i++) {
          const a = base + i * 0.35;
          const d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
          this._rayDirs.push(d);
          this._addLineTelegraph(this.pos, d, 34, 1.0, 0x76b900);
        }
        this.game.audio.telegraph();
      } else {
        // Teleport glitch
        this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 2, 0)), 0x76b900, 14, 6, 0.9);
        const ang = Math.random() * Math.PI * 2;
        this.pos.set(
          this.arenaCenter.x + Math.cos(ang) * (this.arenaHalf * 0.55),
          0,
          this.arenaCenter.z + Math.sin(ang) * (this.arenaHalf * 0.55)
        );
        this._clampToArena();
        this.game.combat.spawnBurst(this.pos.clone().add(new THREE.Vector3(0, 2, 0)), 0xff2222, 14, 6, 0.9);
        this.game.audio.portal();
        this.attackCd = 1.2;
      }
      return;
    }

    // Fase 3: Enrage
    if (r < 0.34) {
      // Nyam Grab (telegraf 1.2 detik)
      this.state = 'grab';
      this.stateT = 1.2;
      this.targetPos.copy(player.pos);
      this.facing = Math.atan2(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      this.root.rotation.y = this.facing;
      this.game.audio.telegraph();
      this._addCircleTelegraph(this.targetPos, 4.4, 0xff0022);
      this.game.ui.toast('AWAS! NYAM GRAB!', 1100);
    } else if (r < 0.68) {
      // DLSS Dash cepat
      this.state = 'dash';
      this.stateT = 0.85;
      this._dashDir = player.pos.clone().sub(this.pos).setY(0).normalize();
      this.facing = Math.atan2(this._dashDir.x, this._dashDir.z);
      this.root.rotation.y = this.facing;
      this._addLineTelegraph(this.pos, this._dashDir, 18, 2.2, 0x76b900);
      this.game.audio.telegraph();
    } else {
      // Zona lantai berbahaya
      this.game.audio.explosion();
      this._spawnHazardZone(player.pos.clone());
      this._spawnHazardZone(player.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 0, (Math.random() - 0.5) * 10)));
      this.attackCd = 1.5;
    }
  }

  dispose() {
    this._clearTelegraphs();
    this._clearHazards();
    this.faceTex.dispose();
    this.mFace.dispose();
    this.mLeather.dispose();
    this.mDark.dispose();
    this.mZipper.dispose();
    this.mGreen.dispose();
    this.mSkin.dispose();
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.game.scene.remove(this.root);
  }
}
