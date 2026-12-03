// dungeon.js — 6 Stage Dungeon bertema unik dengan ruangan 3D gothic stone (assets/dungeon_room.glb), pintu terkunci, peti, loot magnet, dan mini-boss/Jensen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STAGES, RARITIES, generateEquipment, formatNum, attachColliderGrid } from './items.js';
import { canvasTexture, makeCanvas, makeLabelSprite, repoWallTexture, repoWallBumpTexture, addSurfaceGrain, makeBumpFromCanvas, brushedMetalTexture } from './world.js';
import { disposeTree } from './player.js';
import { JensenBoss } from './boss.js';

const THEMES = {
  1: { bg: 0x3b486b, fog: 0x45547a, wall: 0x9aa8cc, floorA: '#d4dcf0', floorB: '#7a5cff', accent: 0x7a5cff, light: 0xdfe8ff, enemies: ['bug_crawler', 'dust_spitter'], boss: 'memory_slime' },
  2: { bg: 0x6b482e, fog: 0x7d5638, wall: 0xd1b397, floorA: '#ebe0d0', floorB: '#e87f1e', accent: 0xff8a1f, light: 0xffe8cc, enemies: ['screw_bot', 'fan_drone'], boss: 'chassis_golem' },
  3: { bg: 0x16425b, fog: 0x1e5673, wall: 0x9ee0f5, floorA: '#d6f4ff', floorB: '#06b6d4', accent: 0x22d3ee, light: 0xdcf8ff, enemies: ['cryo_shard', 'frost_turret'], boss: 'cryo_overlord' },
  4: { bg: 0x6e2a22, fog: 0x80352b, wall: 0xd19f94, floorA: '#eddcd7', floorB: '#d93822', accent: 0xff4a22, light: 0xffddd4, enemies: ['thermal_imp', 'cache_sentinel'], boss: 'overclock_warden' },
  5: { bg: 0x2c1447, fog: 0x3b1a5e, wall: 0xc99ef2, floorA: '#e8dcfa', floorB: '#d946ef', accent: 0xd946ef, light: 0xf4e4ff, enemies: ['volt_phantom', 'laser_drone', 'cache_sentinel'], boss: 'quantum_architect' },
  6: { bg: 0x264a32, fog: 0x305c3e, wall: 0xa4c9ac, floorA: '#d9ebd9', floorB: '#76b900', accent: 0x76b900, light: 0xe6ffe6, enemies: ['bug_crawler', 'screw_bot', 'cryo_shard', 'thermal_imp', 'volt_phantom'], boss: 'jensen' }
};

function makeDungeonFloorTex(theme) {
  const c = makeCanvas(512, 512, (g, w, h) => {
    g.fillStyle = '#32363a';
    g.fillRect(0, 0, w, h);
    // Ubin batu kuil & lempeng baja realistis dengan bevel cahaya, retakan halus & rune sirkuit
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const x = i * 128 + 3;
        const y = row * 256 + 3;
        const bw = 122;
        const bh = 250;
        const gr = g.createLinearGradient(x, y, x + bw, y + bh);
        gr.addColorStop(0, theme.floorA);
        gr.addColorStop(1, '#8c949c');
        g.fillStyle = gr;
        g.fillRect(x, y, bw, bh);
        // Bevel terang atas-kiri + bayangan celah bawah-kanan
        g.strokeStyle = 'rgba(255,255,255,0.34)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(x + 2, y + bh - 2); g.lineTo(x + 2, y + 2); g.lineTo(x + bw - 2, y + 2); g.stroke();
        g.strokeStyle = 'rgba(20,24,28,0.52)';
        g.lineWidth = 3;
        g.strokeRect(x, y, bw, bh);
        // Retakan batu organik tipis
        g.strokeStyle = 'rgba(25,28,32,0.28)';
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x + 24, y + 40 + (i % 3) * 30);
        g.lineTo(x + 62, y + 78 + (row * 45));
        g.lineTo(x + 95, y + 66 + (row * 45));
        g.stroke();
      }
    }
    g.strokeStyle = theme.floorB;
    g.globalAlpha = 0.62;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(0, 128); g.lineTo(192, 128); g.lineTo(256, 192); g.lineTo(512, 192);
    g.moveTo(128, 0); g.lineTo(128, 320); g.lineTo(384, 320); g.lineTo(384, 512);
    g.stroke();
    g.fillStyle = '#f5c23b';
    g.globalAlpha = 0.88;
    for (const [nx, ny] of [[256, 192], [128, 320], [384, 320]]) {
      g.beginPath(); g.arc(nx, ny, 11, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    addSurfaceGrain(g, w, h, 18, 801);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

const DIFFICULTY_MODES = {
  hardcore: {
    tag: 'HARDCORE',
    title: 'DUNGEON MODE HARDCORE',
    lives: 1,
    hpMul: 1.9,
    dmgMul: 1.55,
    spdMul: 1.2,
    bossHpMul: 2.25,
    bossDmgMul: 1.65,
    bossSpdMul: 1.18,
    extraWave: 2,
    theme: {
      bg: 0x2b0a10, fog: 0x3f1018, wall: 0xb8767e, floorA: '#d9b8bc', floorB: '#ff2244',
      accent: 0xff2244, light: 0xffd2d6,
      enemies: ['screw_bot', 'cryo_shard', 'thermal_imp', 'cache_sentinel', 'volt_phantom', 'laser_drone'],
      boss: 'jensen'
    }
  },
  extreme: {
    tag: 'EXTREME',
    title: 'DUNGEON MODE EXTREME',
    lives: 1,
    hpMul: 3.0,
    dmgMul: 2.15,
    spdMul: 1.32,
    bossHpMul: 3.6,
    bossDmgMul: 2.25,
    bossSpdMul: 1.28,
    extraWave: 3,
    theme: {
      bg: 0x130626, fog: 0x220c42, wall: 0xb78ff0, floorA: '#d8ccf5', floorB: '#c026d3',
      accent: 0xc026d3, light: 0xe6d4ff,
      enemies: ['thermal_imp', 'cache_sentinel', 'volt_phantom', 'laser_drone', 'frost_turret'],
      boss: 'jensen'
    }
  }
};

export class DungeonWorld {
  constructor(game, stageId, gen, difficulty = 'normal', returnHubPos = null) {
    this.game = game;
    this.stageId = stageId;
    this.gen = gen;
    this.difficulty = (difficulty === 'hardcore' || difficulty === 'extreme') ? difficulty : 'normal';
    this.diffCfg = DIFFICULTY_MODES[this.difficulty] || null;
    this.diffScale = this.diffCfg
      ? { hpMul: this.diffCfg.hpMul, dmgMul: this.diffCfg.dmgMul, spdMul: this.diffCfg.spdMul }
      : null;
    this.returnHubPos = returnHubPos ? returnHubPos.slice() : null;
    this.stage = STAGES[stageId];
    this.theme = this.diffCfg ? this.diffCfg.theme : THEMES[stageId];
    this.group = new THREE.Group();
    this.group.name = 'dungeon_' + stageId + '_' + this.difficulty;
    this.colliders = [];
    this.baseColliders = [];
    this.fallbackColliders = [];
    this.staticColliders = this.baseColliders;
    this.doors = [];
    this.chests = [];
    this.drops = [];
    this.rooms = [];
    this.spinners = [];
    this.torchLights = [];
    this._roomLightRoom = -1;
    this._dropGeo = new THREE.OctahedronGeometry(0.34, 1);
    this._disposed = false;
    this.currentRoom = 0;
    this.highestRoom = 0;
    this.boss = null; // JensenBoss atau PooledEnemy mini-boss
    this.jensen = null;
    this.cleared = false;
    this.time = 0;
    this.elapsed = 0;
    this.kills = 0;
    this.runScrap = 0;
    this.runItems = [];
    this.lives = this.diffCfg ? this.diffCfg.lives : 3;

    this.bgColor = new THREE.Color(this.theme.bg);
    this.fog = new THREE.Fog(this.theme.fog, 22, 92);

    this.spawn = new THREE.Vector3(0, 0, 7.5);
    this.spawnYaw = Math.PI;

    this._buildMaterials();
    this._buildLights();
    this._buildLayout();
    this._buildAmbientParticles();

    // Mulai wave ruangan 0
    this._startRoom(0);
  }

  _buildMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const floorPack = makeDungeonFloorTex(this.theme);
    floorPack.map.repeat.set(8, 8);
    floorPack.map.anisotropy = anis;
    floorPack.bump.repeat.set(8, 8);
    floorPack.bump.anisotropy = anis;
    const wallTex = repoWallTexture();
    wallTex.repeat.set(4, 2);
    wallTex.anisotropy = anis;
    const wallBump = repoWallBumpTexture();
    wallBump.repeat.set(4, 2);
    wallBump.anisotropy = anis;
    const darkMetal = brushedMetalTexture('#282e36', '#161a20', 802);
    darkMetal.map.repeat.set(2, 2); darkMetal.map.anisotropy = anis;
    darkMetal.bump.repeat.set(2, 2); darkMetal.bump.anisotropy = anis;
    this.mats = {
      floor: new THREE.MeshStandardMaterial({ map: floorPack.map, bumpMap: floorPack.bump, bumpScale: 0.08, roughness: 0.56, metalness: 0.35 }),
      wall: new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallBump, bumpScale: 0.11, color: this.theme.light, roughness: 0.65, metalness: 0.3 }),
      accent: new THREE.MeshStandardMaterial({ color: this.theme.accent, emissive: this.theme.accent, emissiveIntensity: 0.6 }),
      green: new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.8 }),
      door: new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: 0xcc1111, emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }),
      dark: new THREE.MeshStandardMaterial({ map: darkMetal.map, bumpMap: darkMetal.bump, bumpScale: 0.04, roughness: 0.52, metalness: 0.48 }),
      stoneDoor: new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallBump, bumpScale: 0.14, color: new THREE.Color(0x5a5652).lerp(new THREE.Color(this.theme.light), 0.14), roughness: 0.86, metalness: 0.12 }),
      corFloor: new THREE.MeshStandardMaterial({ map: floorPack.map, bumpMap: floorPack.bump, bumpScale: 0.1, color: 0x807a74, roughness: 0.78, metalness: 0.15 }),
      subFloor: new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.96, metalness: 0.04 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffbf1a, bumpMap: darkMetal.bump, bumpScale: 0.025, emissive: 0xaa7700, emissiveIntensity: 0.4, roughness: 0.32, metalness: 0.65 })
    };
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0xf6f0e6, 0x3b3842, 0.95);
    this.group.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff4e4, 1.35);
    dir.position.set(14, 32, 12);
    this.group.add(dir);
  }

  _box(w, h, d, mat, x, y, z, collide = false, parent = this.group, isFallback = false) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    parent.add(m);
    if (collide) {
      const b = new THREE.Box3(
        new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
        new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2)
      );
      if (isFallback) this.fallbackColliders.push(b);
      else this.baseColliders.push(b);
    }
    return m;
  }

  _buildLayout() {
    const m = this.mats;
    const bossSize = this.stageId === 6 ? 50 : 32;
    const specs = [
      { idx: 0, size: 24, cz: 0 },
      { idx: 1, size: 24, cz: -30 },
      { idx: 2, size: 24, cz: -60 },
      { idx: 3, size: bossSize, cz: -78 - bossSize / 2 }
    ];

    // Cangkang prosedural fallback — dilepas otomatis setelah model 3D assets/dungeon_room.glb dimuat
    this.proceduralShell = new THREE.Group();
    this.group.add(this.proceduralShell);
    const shell = this.proceduralShell;

    const H = 6.5;
    for (const r of specs) {
      const half = r.size / 2;

      // Alas batu gelap tipis di bawah ubin 3D agar tidak ada celah fog terlihat
      const subFloor = new THREE.Mesh(new THREE.PlaneGeometry(r.size + 10, r.size + 10), m.subFloor);
      subFloor.rotation.x = -Math.PI / 2;
      subFloor.position.set(0, -0.14, r.cz);
      this.group.add(subFloor);

      // Lantai fallback ruangan (hanya tampil sebelum GLB selesai load)
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.size, r.size), m.floor);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, 0, r.cz);
      floor.receiveShadow = true;
      shell.add(floor);

      // Dinding kiri & kanan: collider tetap permanen, mesh kotak prosedural masuk shell fallback
      this._box(1, H, r.size, m.wall, -half - 0.5, H / 2, r.cz, true, shell, false);
      this._box(1, H, r.size, m.wall, half + 0.5, H / 2, r.cz, true, shell, false);
      this._box(0.15, 0.35, r.size, m.green, -half + 0.08, 0.4, r.cz, false, shell);
      this._box(0.15, 0.35, r.size, m.green, half - 0.08, 0.4, r.cz, false, shell);

      // Dinding selatan (+Z): penuh di ruang 0 (terbuka ke sanctuary 3D), portal batu 6 m di ruang 1-3
      if (r.idx === 0) {
        this._box(r.size + 2, H, 1, m.wall, 0, H / 2, r.cz + half + 0.5, true, shell, false);
      } else {
        const seg = (r.size - 6) / 2;
        this._box(seg, H, 1, m.stoneDoor, -(3 + seg / 2), H / 2, r.cz + half + 0.5, true, this.group, false);
        this._box(seg, H, 1, m.stoneDoor, (3 + seg / 2), H / 2, r.cz + half + 0.5, true, this.group, false);
        // Bingkai gerbang batu gothic di mulut koridor selatan
        this._box(0.75, H + 0.4, 1.35, m.dark, -3.28, (H + 0.4) / 2, r.cz + half + 0.45);
        this._box(0.75, H + 0.4, 1.35, m.dark, 3.28, (H + 0.4) / 2, r.cz + half + 0.45);
        this._box(7.4, 0.9, 1.45, m.dark, 0, H + 0.05, r.cz + half + 0.45);
      }

      // Dinding utara (-Z): penuh di ruang boss (terbuka ke takhta 3D), portal batu 6 m + pintu terkunci di ruang 0-2
      if (r.idx === 3) {
        this._box(r.size + 2, H, 1, m.wall, 0, H / 2, r.cz - half - 0.5, true, shell, false);
      } else {
        const seg = (r.size - 6) / 2;
        this._box(seg, H, 1, m.stoneDoor, -(3 + seg / 2), H / 2, r.cz - half - 0.5, true, this.group, false);
        this._box(seg, H, 1, m.stoneDoor, (3 + seg / 2), H / 2, r.cz - half - 0.5, true, this.group, false);
        // Bingkai gerbang batu gothic di mulut koridor utara
        this._box(0.75, H + 0.4, 1.35, m.dark, -3.28, (H + 0.4) / 2, r.cz - half - 0.45);
        this._box(0.75, H + 0.4, 1.35, m.dark, 3.28, (H + 0.4) / 2, r.cz - half - 0.45);
        this._box(7.4, 0.9, 1.45, m.dark, 0, H + 0.05, r.cz - half - 0.45);

        // Koridor batu gelap 6x6 menuju ruangan berikut (dengan atap batu & lampu aksen)
        const corZ = r.cz - half - 3;
        const corFloor = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4), m.corFloor);
        corFloor.rotation.x = -Math.PI / 2;
        corFloor.position.set(0, -0.01, corZ);
        corFloor.receiveShadow = true;
        this.group.add(corFloor);
        this._box(1, H, 6, m.stoneDoor, -3.5, H / 2, corZ, true, this.group, false);
        this._box(1, H, 6, m.stoneDoor, 3.5, H / 2, corZ, true, this.group, false);
        this._box(8.0, 0.5, 6.2, m.stoneDoor, 0, H + 0.25, corZ, false, this.group, false);
        this._box(0.18, 0.22, 4.2, m.accent, -2.92, 3.6, corZ, false, this.group, false);
        this._box(0.18, 0.22, 4.2, m.accent, 2.92, 3.6, corZ, false, this.group, false);

        // Pintu terkunci energi merah
        const doorZ = r.cz - half - 0.5;
        const doorMesh = this._box(6, H - 0.5, 0.5, m.door, 0, (H - 0.5) / 2, doorZ, false, this.group, false);
        const doorBox = new THREE.Box3(
          new THREE.Vector3(-3, 0, doorZ - 0.4),
          new THREE.Vector3(3, H, doorZ + 0.4)
        );
        this.doors.push({ roomIdx: r.idx, mesh: doorMesh, box: doorBox, open: false });
      }

      // Balok langit-langit & pilar dinding fallback (digantikan kubah 3D saat GLB selesai load)
      for (const side of [-1, 1]) {
        for (let zOff = -half + 4; zOff <= half - 4; zOff += 8) {
          this._box(0.55, H, 0.7, m.dark, side * (half - 0.25), H / 2, r.cz + zOff, false, shell);
          this._box(0.6, 0.25, 0.74, m.green, side * (half - 0.25), 1.4, r.cz + zOff, false, shell);
        }
      }
      this._box(r.size, 0.4, 0.5, m.dark, 0, H - 0.3, r.cz, false, shell);
      this._box(2.0, 0.18, 0.6, m.dark, 0, H - 0.6, r.cz, false, shell);
      this._box(1.7, 0.08, 0.4, m.accent, 0, H - 0.72, r.cz, false, shell);

      // Dekorasi tema tiap stage
      this._decorateRoom(r);

      // Peti loot acak di ruangan 0, 1, 2
      if (r.idx < 3 && (r.idx === 1 || Math.random() < 0.7)) {
        const cx = (Math.random() < 0.5 ? -1 : 1) * (half - 3.6);
        const cz = r.cz + (Math.random() - 0.5) * 8;
        this._buildChest(new THREE.Vector3(cx, 0, cz));
      }

      this.rooms.push({
        idx: r.idx,
        size: r.size,
        half,
        cz: r.cz,
        spawn: new THREE.Vector3(0, 0, r.idx === 0 ? 7.5 : r.cz + half - 3.5),
        started: false,
        cleared: false
      });
    }

    this._rebuildColliders();
    this._loadDungeonRoomGLB(specs);
  }

  _makeOpenNaveClone(srcScene, zCut = 0.72) {
    // Potong dinding belakang (> zCut) khusus untuk Ruangan 1 & 2 agar kedua pintu Utara-Selatan 100% terbuka!
    const grp = new THREE.Group();
    srcScene.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const srcGeo = o.geometry;
      const pos = srcGeo.attributes.position;
      if (!pos) return;
      const idx = srcGeo.index;
      const triCount = idx ? idx.count / 3 : pos.count / 3;
      const keptIndices = [];
      let needsClamp = false;
      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        const z0 = pos.getZ(i0), z1 = pos.getZ(i1), z2 = pos.getZ(i2);
        const y0 = pos.getY(i0), y1 = pos.getY(i1), y2 = pos.getY(i2);
        const maxZ = Math.max(z0, z1, z2);
        const minZ = Math.min(z0, z1, z2);
        const maxY = Math.max(y0, y1, y2);
        if (maxZ <= zCut) {
          keptIndices.push(i0, i1, i2);
        } else if (maxY <= 0.045 && minZ < zCut - 0.04) {
          // Pertahankan ubin lantai datar di ambang pintu lalu sejajarkan tepat di zCut
          keptIndices.push(i0, i1, i2);
          needsClamp = true;
        }
      }
      if (keptIndices.length === 0) return;
      const newGeo = srcGeo.clone();
      newGeo.setIndex(keptIndices);
      if (needsClamp) {
        const np = newGeo.attributes.position;
        for (let k = 0; k < keptIndices.length; k++) {
          const vi = keptIndices[k];
          if (np.getZ(vi) > zCut) np.setZ(vi, zCut);
        }
        np.needsUpdate = true;
      }
      const mesh = new THREE.Mesh(newGeo, o.material);
      mesh.position.copy(o.position);
      mesh.rotation.copy(o.rotation);
      mesh.scale.copy(o.scale);
      mesh.receiveShadow = true;
      grp.add(mesh);
    });
    return grp;
  }

  _loadDungeonRoomGLB(specs) {
    const loader = new GLTFLoader();
    loader.load(
      'assets/dungeon_room.glb',
      (gltf) => {
        if (this._disposed) {
          disposeTree(gltf.scene);
          return;
        }

        const tintColor = new THREE.Color(this.theme.light);
        const seenMats = new Set();
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          o.receiveShadow = true;
          o.castShadow = false;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) {
            if (!mt || seenMats.has(mt)) continue;
            seenMats.add(mt);
            mt.side = THREE.DoubleSide;
            if (mt.color) {
              mt.color.lerp(tintColor, 0.16);
            }
            if (mt.roughness !== undefined) mt.roughness = 0.80;
            if (mt.metalness !== undefined) mt.metalness = 0.10;
            if (mt.alphaTest > 0 || mt.transparent) {
              mt.alphaTest = 0.35;
              mt.transparent = false;
            }
            mt.needsUpdate = true;
          }
        });

        const glbGroup = new THREE.Group();
        glbGroup.name = 'dungeon_rooms_3d';
        const openNaveBase = this._makeOpenNaveClone(gltf.scene, 0.72);
        const shroudMat = new THREE.MeshStandardMaterial({ color: 0x15171e, roughness: 0.96, metalness: 0.04, side: THREE.DoubleSide });

        for (const r of specs) {
          const half = r.size / 2;
          // Skala persis: lorong antar pilar X=[-1.14..+1.14] sejajar collider ±half,
          // ruang terbuka Z=[-3.00..+0.72] sejajar panjang ruangan, sanctuary Z=[+0.72..+2.55] membingkai belakang!
          const sx = half / 1.14;
          const targetH = r.idx === 3 ? (this.stageId === 6 ? 14.0 : 10.2) : 8.2;
          const sy = targetH / 1.37;
          const sz = r.size / 3.72;
          const posY = -0.008 * sy - 0.01;

          let roomModel;
          let rotY = 0;
          let posZ = 0;
          if (r.idx === 0) {
            roomModel = gltf.scene;
            rotY = 0;
            posZ = (r.cz - half) + 3.00 * sz;
          } else if (r.idx === 1) {
            roomModel = openNaveBase;
            rotY = 0;
            posZ = (r.cz - half) + 3.00 * sz;
          } else if (r.idx === 2) {
            roomModel = openNaveBase.clone(true);
            rotY = Math.PI;
            posZ = (r.cz + half) - 3.00 * sz;
          } else {
            roomModel = gltf.scene.clone(true);
            rotY = Math.PI;
            posZ = (r.cz + half) - 3.00 * sz;
          }

          roomModel.position.set(0, posY, posZ);
          roomModel.rotation.set(0, rotY, 0);
          roomModel.scale.set(sx, sy, sz);
          glbGroup.add(roomModel);

          // Selubung bayangan luar di belakang lengkungan samping agar nuansa ruang bawah tanah pekat
          const sideX = 1.54 * sx;
          const sideLen = r.size + (r.idx === 0 || r.idx === 3 ? 2.1 * sz : 4);
          const sideZ = r.idx === 0 ? r.cz + 0.95 * sz : r.idx === 3 ? r.cz - 0.95 * sz : r.cz;
          for (const sxSign of [-1, 1]) {
            const sideWall = new THREE.Mesh(new THREE.PlaneGeometry(sideLen, targetH + 4), shroudMat);
            sideWall.position.set(sxSign * sideX, (targetH + 2) / 2, sideZ);
            sideWall.rotation.y = sxSign > 0 ? -Math.PI / 2 : Math.PI / 2;
            glbGroup.add(sideWall);
          }
        }

        // Gunakan 3 PointLight aktif yang berpindah mengikuti ruangan pemain (turun dari 9 PointLight -> hemat 67% PBR shader cost, ZERO shader recompile!)
        const warmLight = new THREE.PointLight(0xffb970, 20, 38, 1.35);
        const accentLight = new THREE.PointLight(this.theme.accent, 18, 40, 1.35);
        const bossSpec = specs[3];
        const bossH = this.stageId === 6 ? 14.0 : 10.2;
        const throneLight = new THREE.PointLight(this.theme.light, 30, bossSpec.size * 1.55, 1.25);
        throneLight.position.set(0, bossH * 0.68, bossSpec.cz - bossSpec.size * 0.5 - 4.0);
        glbGroup.add(warmLight, accentLight, throneLight);
        this.torchLights.push(
          { light: warmLight, base: 20, role: 'warm' },
          { light: accentLight, base: 18, role: 'accent' },
          { light: throneLight, base: 30, role: 'throne' }
        );
        this._syncRoomLights(this.currentRoom);

        this.group.add(glbGroup);

        // Lepas cangkang prosedural fallback & collider fallback (pertahankan this.mats bersama)
        if (this.proceduralShell) {
          this.group.remove(this.proceduralShell);
          const sharedMats = new Set(Object.values(this.mats));
          this.proceduralShell.traverse((o) => {
            if (o.geometry) o.geometry.dispose();
            if (o.material) {
              const arr = Array.isArray(o.material) ? o.material : [o.material];
              for (const mt of arr) {
                if (mt && !sharedMats.has(mt)) mt.dispose();
              }
            }
          });
          this.proceduralShell = null;
        }
        this.fallbackColliders = [];
        this._rebuildColliders();
      },
      undefined,
      (err) => {
        console.warn('[DungeonWorld] Gagal memuat assets/dungeon_room.glb, menggunakan ruangan fallback:', err);
      }
    );
  }

  _decorateRoom(r) {
    const m = this.mats;
    const half = r.size / 2;
    const shell = this.proceduralShell || this.group;
    if (this.stageId === 1) {
      // Balok RAM fallback (tergantikan oleh pilar gothic 3D saat GLB selesai dimuat)
      for (const side of [-1, 1]) {
        this._box(0.5, 4.4, 3.6, m.dark, side * (half - 0.5), 2.6, r.cz - 4, false, shell);
        this._box(0.56, 0.3, 3.6, m.accent, side * (half - 0.5), 4.7, r.cz - 4, false, shell);
        this._box(0.56, 0.25, 3.4, m.gold, side * (half - 0.5), 0.5, r.cz - 4, false, shell);
      }
    } else if (this.stageId === 2) {
      // Konveyor & tiang industri fallback
      for (const side of [-1, 1]) {
        this._box(1.4, 0.4, r.size - 6, m.dark, side * (half - 2.2), 0.2, r.cz, true, shell, true);
        this._box(1.45, 0.1, r.size - 6, m.accent, side * (half - 2.2), 0.45, r.cz, false, shell);
      }
    } else if (this.stageId === 3) {
      // Cryo Cooling Vault fallback
      const iceMat = new THREE.MeshStandardMaterial({ color: 0x7ef2ff, emissive: 0x0ea5e9, emissiveIntensity: 0.45, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.84 });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = sx * (half - 2.6);
          const pz = r.cz + sz * (half - 2.6);
          const spire = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.4, 6), iceMat);
          spire.position.set(px, 2.7, pz);
          shell.add(spire);
          this.fallbackColliders.push(new THREE.Box3(new THREE.Vector3(px - 1, 0, pz - 1), new THREE.Vector3(px + 1, 5.4, pz + 1)));
        }
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 4.6, 14), iceMat);
        tank.position.set(sx * (half - 1.1), 2.3, r.cz);
        shell.add(tank);
      }
    } else if (this.stageId === 4) {
      // CPU Core Fortress fallback
      const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff4512 });
      for (const sx of [-1, 1]) {
        this._box(1.1, 0.08, r.size - 4, lavaMat, sx * (half - 1.0), 0.04, r.cz, false, shell);
        for (const sz of [-1, 1]) {
          const px = sx * (half - 2.4);
          const pz = r.cz + sz * (half - 2.4);
          this._box(2.2, 4.5, 2.2, m.dark, px, 2.25, pz, true, shell, true);
          for (let f = 0; f < 4; f++) {
            this._box(2.3, 0.14, 2.3, m.accent, px, 1.0 + f * 0.9, pz, false, shell);
          }
        }
      }
    } else if (this.stageId === 5) {
      // Quantum Matrix: cincin kuantum melayang tinggi di bawah kubah 3D
      const qRing = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.14, 10, 36), m.accent);
      qRing.position.set(0, 5.6, r.cz);
      this.group.add(qRing);
      this.spinners.push(qRing);
      const qRing2 = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.1, 8, 32), m.gold);
      qRing2.position.set(0, 5.6, r.cz);
      this.group.add(qRing2);
      this.spinners.push(qRing2);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = sx * (half - 2.8);
          const pz = r.cz + sz * (half - 2.8);
          this._box(1.3, 4.8, 1.3, m.dark, px, 2.4, pz, true, shell, true);
          const crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), m.gold);
          crys.position.set(px, 5.5, pz);
          shell.add(crys);
        }
      }
    } else if (this.stageId === 6) {
      // GPU Citadel: papan neon "RTX" ikonik menggantung di atas gerbang / takhta Jensen
      const rtxTex = canvasTexture(makeCanvas(512, 256, (g, w, h) => {
        g.fillStyle = '#071209'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#76b900'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
        g.fillStyle = '#76b900'; g.font = '900 160px "Segoe UI", Arial, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('RTX', w / 2, h / 2 + 8);
      }));
      const mat = new THREE.MeshBasicMaterial({ map: rtxTex });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), mat);
      sign.position.set(0, r.idx === 3 ? 8.2 : 5.4, r.cz - half + 0.35);
      this.group.add(sign);
      if (r.idx === 3) {
        // Pilar neon fallback arena 50x50 m
        for (const sx of [-14, 14]) {
          for (const sz of [-14, 14]) {
            this._box(2.2, 6.2, 2.2, m.dark, sx, 3.1, r.cz + sz, true, shell, true);
            this._box(2.3, 0.35, 2.3, m.green, sx, 5.8, r.cz + sz, false, shell);
          }
        }
      }
    }
  }

  _buildChest(pos) {
    const g = new THREE.Group();
    g.position.copy(pos);
    this.group.add(g);
    // Pod ekstraksi kuil (halus & hemat FPS)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.76, 20), this.mats.dark);
    base.position.y = 0.38;
    g.add(base);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.06, 10, 24), this.mats.green);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.72;
    g.add(band);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.66, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), this.mats.gold);
    lid.position.y = 0.76;
    g.add(lid);
    const lbl = makeLabelSprite(['POD LOOT', '[E] Buka'], { accent: '#ffbf1a', lineHeight: 0.32 });
    lbl.position.y = 1.95;
    g.add(lbl);
    this.chests.push({ pos: pos.clone(), group: g, lid, lbl, opened: false });
  }

  _buildAmbientParticles() {
    const N = 120;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 44;
      pos[i * 3 + 1] = Math.random() * 6;
      pos[i * 3 + 2] = -Math.random() * 125;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: this.theme.accent, size: 0.16, transparent: true, opacity: 0.7, depthWrite: false });
    this.ambParticles = new THREE.Points(geo, mat);
    this.group.add(this.ambParticles);
  }

  _syncRoomLights(roomIdx) {
    if (this._roomLightRoom === roomIdx || this.torchLights.length < 2) return;
    const room = this.rooms[roomIdx];
    if (!room) return;
    this._roomLightRoom = roomIdx;
    const half = room.half;
    const h = roomIdx === 3 ? (this.stageId === 6 ? 14.0 : 10.2) : 8.2;
    const wl = this.torchLights[0];
    const al = this.torchLights[1];
    wl.base = roomIdx === 3 ? 26 : 18;
    wl.light.distance = room.size * 1.45;
    wl.light.position.set(-half * 0.42, h * 0.62, room.cz + half * 0.25);
    al.base = roomIdx === 3 ? 28 : 16;
    al.light.distance = room.size * 1.5;
    al.light.position.set(half * 0.42, h * 0.62, room.cz - half * 0.25);
  }

  _rebuildColliders() {
    this.colliders = this.baseColliders.concat(this.fallbackColliders);
    for (const d of this.doors) {
      if (!d.open) this.colliders.push(d.box);
    }
    attachColliderGrid(this.colliders, 12);
  }

  _startRoom(idx) {
    const room = this.rooms[idx];
    if (!room || room.started) return;
    room.started = true;
    this.currentRoom = idx;
    this.highestRoom = Math.max(this.highestRoom, idx);

    if (idx < 3) {
      // Wave musuh (normal: 3 + idx; Hardcore: +2 musuh; Extreme: +3 musuh + Mini-Boss Elit!)
      const extra = this.diffCfg ? this.diffCfg.extraWave : 0;
      const count = 3 + idx + extra;
      const types = this.theme.enemies;
      for (let i = 0; i < count; i++) {
        const typeId = types[Math.floor(Math.random() * types.length)];
        const angle = (i / count) * Math.PI * 2;
        const rad = 5 + Math.random() * 4.5;
        const pos = new THREE.Vector3(Math.cos(angle) * rad, 0, room.cz - 2 + Math.sin(angle) * rad);
        this.game.enemies.spawn(typeId, pos, this.gen, idx, (e) => this._onEnemyDied(e), this.diffScale);
      }
      // Mini-boss penjaga ruangan pada Mode Hardcore (Ruang 3) & Mode Extreme (Ruang 2 & 3)!
      if (this.difficulty === 'hardcore' && idx === 2) {
        this.game.enemies.spawn('overclock_warden', new THREE.Vector3(0, 0, room.cz - 3), this.gen, idx, (e) => this._onEnemyDied(e), this.diffScale);
      } else if (this.difficulty === 'extreme' && idx >= 1) {
        const mbType = idx === 1 ? 'overclock_warden' : 'quantum_architect';
        this.game.enemies.spawn(mbType, new THREE.Vector3(0, 0, room.cz - 3), this.gen, idx, (e) => this._onEnemyDied(e), this.diffScale);
      }
      const modeLabel = this.diffCfg ? `${this.diffCfg.title} (1 NYAWA)` : `Stage ${this.stageId}`;
      this.game.ui.setObjective(`${modeLabel} \u2014 Ruangan ${idx + 1}/3: Kalahkan semua musuh!`);
    } else {
      // Ruang Boss
      if (this.stageId === 6) {
        this.game.audio.setMusic('boss');
        const bossDiff = this.diffCfg
          ? { hpMul: this.diffCfg.bossHpMul, dmgMul: this.diffCfg.bossDmgMul, spdMul: this.diffCfg.bossSpdMul, tag: this.diffCfg.tag }
          : null;
        this.jensen = new JensenBoss(this.game, new THREE.Vector3(0, 0, room.cz), room.half, this.gen, (b) => this._onJensenDefeated(b), bossDiff);
        this.boss = this.jensen;
        // Pengawal elit di ruang Boss untuk Hardcore (2) & Extreme (3)!
        if (this.diffCfg) {
          const escorts = this.difficulty === 'extreme' ? ['volt_phantom', 'laser_drone', 'cache_sentinel'] : ['volt_phantom', 'cache_sentinel'];
          for (let ei = 0; ei < escorts.length; ei++) {
            const a = (ei / escorts.length) * Math.PI * 2;
            const ep = new THREE.Vector3(Math.cos(a) * 8.5, 0, room.cz + Math.sin(a) * 6.5);
            this.game.enemies.spawn(escorts[ei], ep, this.gen, 3, (e) => this._onEnemyDied(e), this.diffScale);
          }
        }
        this.game.ui.showBossBar(this.jensen.name);
        this.game.ui.setObjective(`FINAL BOSS: Kalahkan ${this.jensen.name}!`);
        this.game.audio.bossRoar();
      } else {
        this.game.audio.setMusic('boss');
        const bossPos = new THREE.Vector3(0, 0, room.cz - 4);
        const mb = this.game.enemies.spawn(this.theme.boss, bossPos, this.gen, 3, (e) => this._onMiniBossDied(e), this.diffScale);
        this.boss = mb;
        if (mb) {
          this.game.ui.showBossBar(mb.cfg.name);
          this.game.ui.setObjective(`MINI-BOSS: Kalahkan ${mb.cfg.name}!`);
        }
      }
    }
  }

  spawnBossMinion(typeId, pos) {
    this.game.enemies.spawn(typeId, pos, this.gen, 3, (e) => this._onEnemyDied(e), this.diffScale);
  }

  _onEnemyDied(e) {
    this.kills++;
    this.game.data.stats.kills++;
    this.game.audio.enemyDie();
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x76b900, 14, 7, 0.9);
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), e.cfg.color, 8, 6, 1.1);

    // Drop Scrap + peluang perlengkapan 8% + peluang consumable 15%
    const scrap = Math.round((8 + Math.random() * 8) * (1 + (this.gen - 1) * 0.5));
    this._spawnDrop('scrap', e.pos, { amount: scrap });
    if (Math.random() < 0.08) {
      const it = generateEquipment(this.gen, 'common', this.game.data.nextItemId++);
      this._spawnDrop('equip', e.pos, { item: it });
    } else if (Math.random() < 0.15) {
      this._spawnDrop('consumable', e.pos, { kind: Math.random() < 0.6 ? 'repair' : 'energy' });
    }

    // Cek apakah ruangan selesai
    if (e.roomIdx < 3 && this.game.enemies.countAliveInRoom(e.roomIdx) === 0) {
      this._clearRoom(e.roomIdx);
    }
  }

  _onMiniBossDied(e) {
    this.kills++;
    this.game.data.stats.kills++;
    this.game.data.stats.bossKills++;
    this.game.audio.explosion();
    this.game.camRig.shake(0.6);
    this.game.combat.spawnTimeframeExplosion(e.pos, 5.8);
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x76b900, 26, 9, 1.3);
    this.game.ui.hideBossBar();

    // Mini-boss drop 100% minimal Rare + Scrap
    const it = generateEquipment(this.gen, 'rare', this.game.data.nextItemId++);
    this._collectEquipment(it);
    this.runScrap += 45 * this.gen;
    this.game.data.scrap += 45 * this.gen;

    this.cleared = true;
    this.game.onDungeonBossCleared(this.stageId, this.gen, e.pos);
  }

  _onJensenDefeated(boss) {
    this.kills++;
    this.game.data.stats.kills++;
    this.game.data.stats.bossKills++;
    this.game.enemies.clearAll();
    this.game.audio.explosion();
    this.game.camRig.shake(0.95);
    this.game.combat.spawnTimeframeExplosion(boss.pos, 8.8, { isNuke: true });
    this.game.combat.spawnBurst(boss.pos.clone().add(new THREE.Vector3(0, 2.2, 0)), 0x76b900, 42, 11, 1.5);
    this.game.combat.spawnBurst(boss.pos.clone().add(new THREE.Vector3(0, 2.2, 0)), 0x15181c, 24, 9, 1.4);
    this.game.ui.hideBossBar();

    // Final boss drop 100% minimal Epic
    const it = generateEquipment(this.gen, 'epic', this.game.data.nextItemId++);
    this._collectEquipment(it);
    this.runScrap += 100 * this.gen;
    this.game.data.scrap += 100 * this.gen;

    this.cleared = true;
    this.game.onJensenDefeatedCutscene(boss.pos.clone());
  }

  _clearRoom(idx) {
    const room = this.rooms[idx];
    if (!room || room.cleared) return;
    room.cleared = true;
    const door = this.doors.find((d) => d.roomIdx === idx);
    if (door && !door.open) {
      door.open = true;
      door.mesh.visible = false;
      this._rebuildColliders();
      this.game.audio.door();
      this.game.ui.toast(`Ruangan ${idx + 1} selesai! Pintu menuju ruangan berikutnya terbuka.`);
      this.game.ui.setObjective(`Lanjut ke utara menuju ${idx === 2 ? 'Ruang Boss' : 'Ruangan ' + (idx + 2)}!`);
    }
  }

  _spawnDrop(kind, pos, payload) {
    const color = kind === 'scrap' ? 0xcfd5d9
      : kind === 'consumable' ? (payload.kind === 'repair' ? 0xe53935 : 0x76b900)
      : (RARITIES[payload.item.rarity] ? RARITIES[payload.item.rarity].color : 0x76b900);
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.65, roughness: 0.22, metalness: 0.45 });
    const mesh = new THREE.Mesh(this._dropGeo, mat);
    mesh.userData.sharedDropGeo = true;
    mesh.position.set(pos.x + (Math.random() - 0.5) * 1.4, 0.55, pos.z + (Math.random() - 0.5) * 1.4);
    this.group.add(mesh);
    this.drops.push({ kind, payload, mesh, mat, baseY: 0.55, t: Math.random() * 6 });
  }

  _collectEquipment(item) {
    this.runItems.push(item);
    if (this.game.data.inventory.length < 24) {
      this.game.data.inventory.push(item);
      const r = RARITIES[item.rarity];
      this.game.ui.popup({
        kicker: `PERLENGKAPAN ${r.name.toUpperCase()}`,
        title: item.name,
        sub: 'Masuk ke Inventori (tekan I)',
        color: r.css
      });
    } else {
      const val = 20 * this.gen;
      this.game.data.scrap += val;
      this.runScrap += val;
      this.game.ui.toast(`Inventori penuh! ${item.name} dijual otomatis (+${val} Scrap).`);
    }
  }

  getInteractable(playerPos) {
    for (const c of this.chests) {
      if (c.opened) continue;
      if (playerPos.distanceTo(c.pos) < 2.8) {
        return {
          label: () => '[E] Buka Peti Loot',
          action: () => this._openChest(c)
        };
      }
    }
    return null;
  }

  _openChest(c) {
    c.opened = true;
    c.lid.rotation.x = -0.9;
    c.lbl.visible = false;
    this.game.audio.chest();
    this.game.combat.spawnBurst(c.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffbf1a, 14, 5, 0.7);
    const scrap = Math.round((20 + Math.random() * 15) * this.gen);
    this.game.data.scrap += scrap;
    this.runScrap += scrap;
    if (Math.random() < 0.6) {
      const it = generateEquipment(this.gen, 'common', this.game.data.nextItemId++);
      this._collectEquipment(it);
    } else {
      const kind = Math.random() < 0.6 ? 'repair' : 'energy';
      this.game.data.consumables[kind]++;
      this.game.ui.toast(`Peti: +${scrap} Scrap & +1 ${kind === 'repair' ? 'Repair Kit' : 'Energy Drink'}!`);
    }
  }

  getRespawnPoint() {
    const r = this.rooms[this.currentRoom] || this.rooms[0];
    return r.spawn.clone();
  }

  getAllTargets() {
    const list = this.game.enemies.getActive();
    if (this.jensen && this.jensen.alive) list.push(this.jensen);
    return list;
  }

  applyAtmosphere(scene) {
    scene.background = this.bgColor;
    scene.fog = this.fog;
  }

  update(dt) {
    this.time += dt;
    if (!this.cleared) this.elapsed += dt;
    const p1 = this.game.player;
    const p2 = (this.game.coop && this.game.coop.active && this.game.player2) ? this.game.player2 : null;
    const pp = p1.pos;

    // Deteksi masuk ruangan baru (tanpa alokasi array tiap frame; geser 3 PointLight ke ruangan aktif)
    for (let ri = 0; ri < this.rooms.length; ri++) {
      const r = this.rooms[ri];
      let triggeredBy = null;
      if (Math.abs(pp.x) <= r.half && Math.abs(pp.z - r.cz) <= r.half) triggeredBy = p1;
      else if (p2 && Math.abs(p2.pos.x) <= r.half && Math.abs(p2.pos.z - r.cz) <= r.half) triggeredBy = p2;
      if (triggeredBy) {
        this.currentRoom = r.idx;
        this._syncRoomLights(r.idx);
        if (!r.started) {
          this._startRoom(r.idx);
          if (p2) {
            const other = triggeredBy === p1 ? p2 : p1;
            if (Math.abs(other.pos.z - r.cz) > r.half) {
              other.pos.set(Math.max(-r.half + 2.5, Math.min(r.half - 2.5, triggeredBy.pos.x + 1.8)), 0, r.spawn.z);
              other.vel.set(0, 0, 0);
            }
          }
        }
        break;
      }
    }

    // Update Jensen Boss & Boss Bar
    if (this.jensen && this.jensen.alive) {
      this.jensen.update(dt, this);
      this.game.ui.updateBossBar(dt, this.jensen.hp / this.jensen.maxHp);
    } else if (this.boss && this.boss.alive) {
      this.game.ui.updateBossBar(dt, this.boss.hp / this.boss.maxHp);
    }

    // Update drop berputar & magnet ke pemain terdekat (jarak kuadrat tanpa Math.hypot berulang!)
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt;
      d.mesh.rotation.y += dt * 2.8;
      d.mesh.position.y = d.baseY + Math.sin(d.t * 4) * 0.14;
      let targetPos = pp;
      let d2Best = Infinity;
      if (!p1.isDefeated) {
        const dx1 = pp.x - d.mesh.position.x;
        const dz1 = pp.z - d.mesh.position.z;
        d2Best = dx1 * dx1 + dz1 * dz1;
      }
      if (p2 && !p2.isDefeated) {
        const dx2 = p2.pos.x - d.mesh.position.x;
        const dz2 = p2.pos.z - d.mesh.position.z;
        const d2 = dx2 * dx2 + dz2 * dz2;
        if (d2 < d2Best) { d2Best = d2; targetPos = p2.pos; }
      }
      if (d2Best < 20.25) { // 4.5^2
        const pull = Math.min(1, dt * 8);
        d.mesh.position.x += (targetPos.x - d.mesh.position.x) * pull;
        d.mesh.position.z += (targetPos.z - d.mesh.position.z) * pull;
      }
      if (d2Best < 1.5625) { // 1.25^2
        if (d.kind === 'scrap') {
          this.game.data.scrap += d.payload.amount;
          this.runScrap += d.payload.amount;
          this.game.audio.coin();
          this.game.combat.spawnDamageNumber(targetPos, `+${d.payload.amount} Scrap`, 'heal');
        } else if (d.kind === 'consumable') {
          this.game.data.consumables[d.payload.kind]++;
          this.game.audio.pickup();
          this.game.ui.toast(`Dapat +1 ${d.payload.kind === 'repair' ? 'Repair Kit' : 'Energy Drink'}`);
        } else if (d.kind === 'equip') {
          this.game.audio.pickup();
          this._collectEquipment(d.payload.item);
        }
        this.group.remove(d.mesh);
        d.mat.dispose();
        this.drops.splice(i, 1);
      }
    }

    // Partikel atmosfer (salju turun di Stage 3 Cryo, bara naik di Stage 4, energi naik di stage lain)
    const arr = this.ambParticles.geometry.attributes.position.array;
    const fallSnow = this.stageId === 3;
    const pSpd = this.stageId === 4 ? 1.3 : fallSnow ? -1.1 : 0.55;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * pSpd;
      if (fallSnow && arr[i + 1] < 0.2) arr[i + 1] = 6.0;
      else if (!fallSnow && arr[i + 1] > 6.2) arr[i + 1] = 0.2;
    }
    this.ambParticles.geometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < this.spinners.length; i++) {
      this.spinners[i].rotation.y += dt * (i % 2 === 0 ? 1.1 : -1.5);
      this.spinners[i].rotation.x += dt * 0.45;
    }

    for (let i = 0; i < this.torchLights.length; i++) {
      const tl = this.torchLights[i];
      tl.light.intensity = tl.base * (0.92 + Math.sin(this.time * 6.5 + i * 2.3) * 0.08);
    }
  }

  dispose(scene) {
    this._disposed = true;
    if (this.jensen) {
      this.jensen.dispose();
      this.jensen = null;
    }
    this.game.enemies.clearAll();
    this.game.ui.hideBossBar();
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    if (this._dropGeo) {
      this._dropGeo.dispose();
      this._dropGeo = null;
    }
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
