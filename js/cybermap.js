// cybermap.js — 3 Map Dunia Spesial dengan variasi tema ekstrem: Neo Cyber City 2099 (Cyberpunk), Frostbyte Glacier (Es/Aurora), & Magma Volcano Forge (Gunung Berapi).
import * as THREE from 'three';
import { RARITIES, generateEquipment, formatNum } from './items.js';
import { canvasTexture, makeCanvas, makeLabelSprite, roundRect, addSurfaceGrain, makeBumpFromCanvas, brushedMetalTexture, createArcPortalVisual } from './world.js';
import { disposeTree } from './player.js';

export const SPECIAL_MAPS = {
  cyber: {
    id: 'cyber',
    title: 'NEO CYBER CITY 2099',
    sub: 'Kota Neon Cyberpunk \u2022 Cyber Raid',
    raidName: 'CYBER RAID',
    crateName: 'CYBER DATA CRATE',
    accent: 0x00f0ff,
    accent2: 0xff00aa,
    css: '#00f0ff',
    titleCss: '#00b8cc',
    bg: 0x0b0520,
    fog: 0x13082e,
    returnHubPos: [-14.5, 0, 19.5],
    enemies: ['bug_crawler', 'dust_spitter', 'screw_bot', 'fan_drone', 'volt_phantom', 'laser_drone'],
    bossEvery3: 'quantum_architect'
  },
  frost: {
    id: 'frost',
    title: 'FROSTBYTE GLACIER',
    sub: 'Dunia Salju & Aurora \u2022 Blizzard Raid',
    raidName: 'BLIZZARD RAID',
    crateName: 'CRYO SUPPLY CRATE',
    accent: 0x38e8ff,
    accent2: 0x8b5cf6,
    css: '#38e8ff',
    titleCss: '#0284c7',
    bg: 0x0b1f38,
    fog: 0x163859,
    returnHubPos: [-29.5, 0, 22.0],
    enemies: ['cryo_shard', 'frost_turret', 'dust_spitter', 'fan_drone'],
    bossEvery3: 'cryo_overlord'
  },
  volcano: {
    id: 'volcano',
    title: 'MAGMA VOLCANO FORGE',
    sub: 'Gunung Berapi & Lava \u2022 Inferno Raid',
    raidName: 'INFERNO RAID',
    crateName: 'OBSIDIAN VAULT CRATE',
    accent: 0xff5a12,
    accent2: 0xffd23f,
    css: '#ff6a1a',
    titleCss: '#dc2626',
    bg: 0x260906,
    fog: 0x3d110a,
    returnHubPos: [29.5, 0, 22.0],
    enemies: ['thermal_imp', 'cache_sentinel', 'screw_bot', 'volt_phantom'],
    bossEvery3: 'overclock_warden'
  }
};

// ===================== TEKSTUR REALISTIS & TAJAM TIAP BIOMA =====================
function cyberStreetTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#0f131d';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 128) {
      for (let x = 0; x < W; x += 128) {
        const gr = g.createLinearGradient(x, y, x + 128, y + 128);
        gr.addColorStop(0, '#181e2c');
        gr.addColorStop(1, '#0c1018');
        g.fillStyle = gr;
        g.fillRect(x + 2, y + 2, 124, 124);
        g.strokeStyle = 'rgba(0, 240, 255, 0.24)';
        g.lineWidth = 2;
        g.strokeRect(x + 2, y + 2, 124, 124);
      }
    }
    g.fillStyle = 'rgba(255, 0, 170, 0.42)';
    g.fillRect(0, 252, W, 6);
    g.fillStyle = 'rgba(0, 240, 255, 0.48)';
    g.fillRect(252, 0, 6, H);
    for (let i = 0; i < 85; i++) {
      g.fillStyle = i % 3 === 0 ? 'rgba(0, 240, 255, 0.09)' : i % 3 === 1 ? 'rgba(255, 0, 170, 0.08)' : 'rgba(255,255,255,0.04)';
      g.beginPath();
      g.ellipse((i * 83) % W, (i * 127) % H, 18 + (i % 24), 5 + (i % 8), 0, 0, Math.PI * 2);
      g.fill();
    }
    addSurfaceGrain(g, W, H, 20, 901);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.9) };
}

function frostGroundTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#ccebf7');
    gr.addColorStop(0.5, '#dff6ff');
    gr.addColorStop(1, '#b6dff2');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Retakan es gletser & tumpukan salju bertekstur
    for (let i = 0; i < 120; i++) {
      const x = (i * 113) % W;
      const y = (i * 179) % H;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(92,184,226,0.22)';
      g.beginPath();
      g.ellipse(x, y, 20 + (i % 28), 10 + (i % 16), (i % 5) * 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(28, 128, 176, 0.36)';
    g.lineWidth = 2;
    for (let i = 0; i < 34; i++) {
      const sx = (i * 97) % W;
      const sy = (i * 149) % H;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + 26, sy + 14);
      g.lineTo(sx + 48, sy - 8);
      g.stroke();
    }
    addSurfaceGrain(g, W, H, 16, 911);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

function volcanoGroundTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#1b1414';
    g.fillRect(0, 0, W, H);
    // Lempeng batu basalt vulkanik & retakan bara magma menyala
    for (let i = 0; i < 140; i++) {
      const x = (i * 107) % W;
      const y = (i * 163) % H;
      g.fillStyle = i % 3 === 0 ? '#2b2020' : i % 3 === 1 ? '#221919' : '#352624';
      g.beginPath();
      g.ellipse(x, y, 18 + (i % 26), 14 + (i % 20), i * 0.5, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 36; i++) {
      const sx = (i * 131) % W;
      const sy = (i * 89) % H;
      g.strokeStyle = i % 2 === 0 ? 'rgba(255, 86, 18, 0.72)' : 'rgba(255, 194, 48, 0.55)';
      g.lineWidth = i % 3 === 0 ? 3.2 : 1.8;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + 24, sy + 18);
      g.lineTo(sx + 52, sy + 6);
      g.stroke();
    }
    addSurfaceGrain(g, W, H, 24, 921);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.2) };
}

function lavaFlowTexture() {
  const c = makeCanvas(256, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#ff3300');
    gr.addColorStop(0.5, '#ff8811');
    gr.addColorStop(1, '#ffe040');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(90, 12, 0, 0.35)' : 'rgba(255, 250, 180, 0.45)';
      g.beginPath();
      g.ellipse((i * 53) % W, (i * 89) % H, 22 + (i % 20), 6 + (i % 6), 0.2, 0, Math.PI * 2);
      g.fill();
    }
    addSurfaceGrain(g, W, H, 12, 922);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return map;
}

function skyscraperWindowTexture() {
  const c = makeCanvas(256, 512, (g, W, H) => {
    g.fillStyle = '#0e1220';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#192033';
    for (let x = 0; x < W; x += 26) g.fillRect(x, 0, 4, H);
    for (let y = 0; y < H; y += 22) g.fillRect(0, y, W, 3);
    const cols = ['#00f0ff', '#ff00aa', '#ffe44d', '#76b900', '#7a5cff'];
    for (let y = 10; y < H - 10; y += 22) {
      for (let x = 8; x < W - 8; x += 26) {
        const lit = ((x * 13 + y * 29) % 10) < 6;
        g.fillStyle = lit ? cols[(x + y) % cols.length] : '#171d30';
        g.globalAlpha = lit ? 0.88 : 1;
        g.fillRect(x, y, 16, 12);
        if (lit) {
          g.fillStyle = 'rgba(255,255,255,0.35)';
          g.fillRect(x + 2, y + 2, 12, 3);
        }
      }
    }
    g.globalAlpha = 1;
    addSurfaceGrain(g, W, H, 13, 902);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function makeSpecialSkyTexture(themeId) {
  const c = makeCanvas(512, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    if (themeId === 'frost') {
      // Langit Arktik + Pita Aurora Borealis Zamrud-Violet
      gr.addColorStop(0.0, '#040b1c');
      gr.addColorStop(0.35, '#0b2242');
      gr.addColorStop(0.62, '#1c4d73');
      gr.addColorStop(0.82, '#8be6ff');
      gr.addColorStop(1.0, '#d8f4ff');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 6; i++) {
        const ag = g.createLinearGradient(0, 26 + i * 14, W, 76 + i * 14);
        ag.addColorStop(0, 'rgba(34,255,190,0)');
        ag.addColorStop(0.35, i % 2 === 0 ? 'rgba(56,245,195,0.42)' : 'rgba(155,95,255,0.35)');
        ag.addColorStop(0.7, 'rgba(56,220,255,0.36)');
        ag.addColorStop(1, 'rgba(34,255,190,0)');
        g.fillStyle = ag;
        g.beginPath();
        g.moveTo(0, 48 + i * 12);
        g.bezierCurveTo(W * 0.3, 18 + i * 16, W * 0.65, 86 + i * 8, W, 38 + i * 12);
        g.lineTo(W, 64 + i * 12);
        g.bezierCurveTo(W * 0.65, 110 + i * 8, W * 0.3, 44 + i * 16, 0, 72 + i * 12);
        g.closePath();
        g.fill();
      }
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 150; i++) g.fillRect((i * 137) % W, (i * 53) % (H * 0.55), 1.6, 1.6);
    } else if (themeId === 'volcano') {
      // Langit Gunung Berapi Membara Merah-Oranye
      gr.addColorStop(0.0, '#140406');
      gr.addColorStop(0.35, '#3b0b0c');
      gr.addColorStop(0.62, '#8c1d10');
      gr.addColorStop(0.78, '#ff5912');
      gr.addColorStop(0.92, '#ffbe3d');
      gr.addColorStop(1.0, '#2a0d08');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 24; i++) {
        g.fillStyle = i % 2 === 0 ? 'rgba(30, 8, 8, 0.38)' : 'rgba(255, 110, 32, 0.25)';
        g.beginPath();
        g.ellipse((i * 93) % W, 42 + (i % 6) * 18, 42 + (i % 4) * 18, 9 + (i % 3) * 5, 0, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // Langit Synthwave Cyberpunk
      gr.addColorStop(0.0, '#04020e');
      gr.addColorStop(0.38, '#12072b');
      gr.addColorStop(0.58, '#3d0c59');
      gr.addColorStop(0.72, '#ff1e88');
      gr.addColorStop(0.84, '#00c8ff');
      gr.addColorStop(1.0, '#090b16');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      const sx = W * 0.5;
      const sy = H * 0.6;
      const sun = g.createRadialGradient(sx, sy, 8, sx, sy, 68);
      sun.addColorStop(0, '#fff275');
      sun.addColorStop(0.5, '#ff2e93');
      sun.addColorStop(1, 'rgba(255,30,136,0)');
      g.fillStyle = sun;
      g.beginPath(); g.arc(sx, sy, 68, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 120; i++) g.fillRect((i * 173) % W, (i * 59) % (H * 0.45), 1.5, 1.5);
    }
  });
  return canvasTexture(c);
}

function makeBillboardTex(title, sub, borderCss, bgCss) {
  const c = makeCanvas(512, 256, (g, W, H) => {
    g.fillStyle = bgCss || '#0a071a';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = borderCss;
    g.lineWidth = 14;
    roundRect(g, 10, 10, W - 20, H - 20, 18);
    g.stroke();
    g.fillStyle = borderCss;
    g.font = '900 56px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(title, W / 2, H * 0.42);
    g.fillStyle = '#ffffff';
    g.font = '800 30px "Segoe UI", Arial, sans-serif';
    g.fillText(sub, W / 2, H * 0.72);
  });
  return canvasTexture(c);
}

export class CyberMapWorld {
  constructor(game, themeId = 'cyber') {
    this.game = game;
    this.themeId = SPECIAL_MAPS[themeId] ? themeId : 'cyber';
    this.cfg = SPECIAL_MAPS[this.themeId];
    this.group = new THREE.Group();
    this.group.name = 'special_' + this.themeId;
    this.colliders = [];
    this.interactables = [];
    this.crates = [];
    this.hoverCars = [];
    this.holos = [];
    this.jumpPads = [];
    this.lavaTex = null;
    this.time = 0;
    this.raidActive = false;
    this.raidWave = 0;

    this.spawn = new THREE.Vector3(0, 0, 26);
    this.spawnYaw = Math.PI;
    this.bgColor = new THREE.Color(this.cfg.bg);
    this.fog = new THREE.Fog(this.cfg.fog, 48, 195);

    this._buildMaterials();
    this._buildSkyAndLights();
    this._buildBiomeLayout();
    this._buildBiomeLandmarks();
    this._buildReturnPortal();
    this._buildRaidTerminal();
    this._buildDataCrates();
    this._buildJumpPads();
    this._buildAmbientWeather();
  }

  _buildMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const groundPack = this.themeId === 'frost'
      ? frostGroundTexture()
      : this.themeId === 'volcano'
        ? volcanoGroundTexture()
        : cyberStreetTexture();
    groundPack.map.repeat.set(22, 22); groundPack.map.anisotropy = anis;
    groundPack.bump.repeat.set(22, 22); groundPack.bump.anisotropy = anis;

    const winTex = skyscraperWindowTexture();
    winTex.map.repeat.set(2, 4); winTex.map.anisotropy = anis;
    winTex.bump.repeat.set(2, 4); winTex.bump.anisotropy = anis;

    const darkMetal = brushedMetalTexture(
      this.themeId === 'frost' ? '#365872' : this.themeId === 'volcano' ? '#2e1d1c' : '#232b40',
      this.themeId === 'frost' ? '#1c364d' : this.themeId === 'volcano' ? '#170e0e' : '#121726',
      903
    );
    darkMetal.map.repeat.set(2, 2); darkMetal.map.anisotropy = anis;
    darkMetal.bump.repeat.set(2, 2); darkMetal.bump.anisotropy = anis;

    this.mats = {
      street: new THREE.MeshStandardMaterial({
        map: groundPack.map,
        bumpMap: groundPack.bump,
        bumpScale: this.themeId === 'volcano' ? 0.11 : 0.08,
        roughness: this.themeId === 'frost' ? 0.35 : this.themeId === 'volcano' ? 0.72 : 0.26,
        metalness: this.themeId === 'cyber' ? 0.48 : 0.18
      }),
      building: new THREE.MeshStandardMaterial({ map: winTex.map, bumpMap: winTex.bump, bumpScale: 0.06, roughness: 0.38, metalness: 0.52, emissive: 0x1a1230 }),
      dark: new THREE.MeshStandardMaterial({ map: darkMetal.map, bumpMap: darkMetal.bump, bumpScale: 0.05, roughness: 0.44, metalness: 0.58 }),
      cyan: new THREE.MeshStandardMaterial({ color: this.cfg.accent, emissive: this.cfg.accent, emissiveIntensity: 1.2 }),
      magenta: new THREE.MeshStandardMaterial({ color: this.cfg.accent2, emissive: this.cfg.accent2, emissiveIntensity: 1.15 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffe44d, emissive: 0xffb300, emissiveIntensity: 0.9 }),
      green: new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 1.1 }),
      ice: new THREE.MeshStandardMaterial({ color: 0x8ef3ff, emissive: 0x0ea5e9, emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.85 })
    };
  }

  _buildSkyAndLights() {
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(240, 28, 18),
      new THREE.MeshBasicMaterial({ map: makeSpecialSkyTexture(this.themeId), side: THREE.BackSide, fog: false })
    );
    this.group.add(this.skyDome);

    const hemiTop = this.themeId === 'frost' ? 0xc8f4ff : this.themeId === 'volcano' ? 0xffaa70 : 0x88d8ff;
    const hemiBot = this.themeId === 'frost' ? 0x1d4b70 : this.themeId === 'volcano' ? 0x451208 : 0x2a0c4a;
    this.group.add(new THREE.HemisphereLight(hemiTop, hemiBot, 1.05));

    const dirCol = this.themeId === 'frost' ? 0xe0f8ff : this.themeId === 'volcano' ? 0xffb880 : 0xffb8e6;
    const dir = new THREE.DirectionalLight(dirCol, 1.45);
    dir.position.set(24, 38, 20);
    this.group.add(dir);

    const pLight1 = new THREE.PointLight(this.cfg.accent, 22, 52, 1.4);
    pLight1.position.set(0, 10, -4);
    this.group.add(pLight1);
    const pLight2 = new THREE.PointLight(this.cfg.accent2, 18, 44, 1.4);
    pLight2.position.set(0, 8, 22);
    this.group.add(pLight2);
  }

  _box(w, h, d, mat, x, y, z, collide = false) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.group.add(m);
    if (collide) {
      this.colliders.push(new THREE.Box3(
        new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
        new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2)
      ));
    }
    return m;
  }

  _buildBiomeLayout() {
    const m = this.mats;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), m.street);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Arena pusat bundar sesuai bioma
    const arenaRing = new THREE.Mesh(new THREE.TorusGeometry(14, 0.25, 10, 48), m.cyan);
    arenaRing.rotation.x = Math.PI / 2;
    arenaRing.position.set(0, 0.12, -4);
    this.group.add(arenaRing);
    const arenaOuter = new THREE.Mesh(new THREE.TorusGeometry(20, 0.18, 8, 56), m.magenta);
    arenaOuter.rotation.x = Math.PI / 2;
    arenaOuter.position.set(0, 0.1, -4);
    this.group.add(arenaOuter);

    if (this.themeId === 'frost') {
      // Danau es cermin berkilau di tengah arena gletser
      const iceLake = new THREE.Mesh(new THREE.CircleGeometry(13.8, 36), m.ice);
      iceLake.rotation.x = -Math.PI / 2;
      iceLake.position.set(0, 0.04, -4);
      this.group.add(iceLake);
    } else if (this.themeId === 'volcano') {
      // Sungai Lava menyala membelah kaldera + jembatan obsidian kokoh!
      this.lavaTex = lavaFlowTexture();
      this.lavaTex.repeat.set(3, 18);
      const lavaMat = new THREE.MeshBasicMaterial({ map: this.lavaTex });
      for (const lx of [-24, 24]) {
        const river = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 160), lavaMat);
        river.rotation.x = -Math.PI / 2;
        river.position.set(lx, 0.05, 0);
        this.group.add(river);
        // Jembatan obsidian melintasi sungai lava
        this._box(11.5, 0.35, 6.2, m.dark, lx, 0.18, 12);
        this._box(11.5, 0.35, 6.2, m.dark, lx, 0.18, -16);
      }
    }

    // 6 Menara/Pilar Arena sesuai tema bioma
    for (const [lx, lz] of [[-18, 14], [18, 14], [-18, -22], [18, -22], [-30, -4], [30, -4]]) {
      if (this.themeId === 'frost') {
        const spire = new THREE.Mesh(new THREE.ConeGeometry(1.5, 11, 6), m.ice);
        spire.position.set(lx, 5.5, lz);
        this.group.add(spire);
        this.colliders.push(new THREE.Box3(new THREE.Vector3(lx - 1.1, 0, lz - 1.1), new THREE.Vector3(lx + 1.1, 10, lz + 1.1)));
      } else if (this.themeId === 'volcano') {
        this._box(1.5, 9.5, 1.5, m.dark, lx, 4.75, lz, true);
        const brazier = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), m.cyan);
        brazier.position.set(lx, 10.4, lz);
        this.group.add(brazier);
        this.holos.push(brazier);
      } else {
        this._box(0.8, 10, 0.8, m.dark, lx, 5, lz, true);
        this._box(0.95, 9.2, 0.2, (lx + lz) % 4 === 0 ? m.cyan : m.magenta, lx, 5, lz);
        this._box(2.4, 0.3, 0.9, m.dark, lx, 10.1, lz);
      }
    }

    // Batas arena ±58 m
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-60, 0, -60), new THREE.Vector3(60, 12, -58)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-60, 0, 58), new THREE.Vector3(60, 12, 60)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-60, 0, -60), new THREE.Vector3(-58, 12, 60)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(58, 0, -60), new THREE.Vector3(60, 12, 60)));
  }

  _buildBiomeLandmarks() {
    const m = this.mats;
    if (this.themeId === 'cyber') {
      // Pencakar langit neon + papan hologram + 10 mobil terbang
      const bGeo = new THREE.BoxGeometry(1, 1, 1);
      const stripMats = [m.cyan, m.magenta, m.green, m.gold];
      for (let i = 0; i < 28; i++) {
        const ang = (i / 28) * Math.PI * 2;
        const dist = 66 + (i % 3) * 14;
        const bx = Math.cos(ang) * dist;
        const bz = Math.sin(ang) * dist;
        const bw = 10 + (i % 4) * 3.5;
        const bh = 28 + (i % 5) * 14;
        const b = new THREE.Mesh(bGeo, m.building);
        b.scale.set(bw, bh, bw);
        b.position.set(bx, bh / 2, bz);
        this.group.add(b);
        const trim = new THREE.Mesh(bGeo, stripMats[i % stripMats.length]);
        trim.scale.set(bw + 0.5, 0.7, bw + 0.5);
        trim.position.set(bx, bh + 0.35, bz);
        this.group.add(trim);
      }
      const boards = [
        { x: 0, y: 17, z: -48, ry: 0, t: 'NEO CYBER CITY', s: 'SECTOR 2099 \u2022 OVERDRIVE', c: '#00f0ff' },
        { x: -46, y: 15, z: -4, ry: Math.PI / 2, t: 'RTX GRID', s: 'RAY TRACING DISTRICT', c: '#76b900' },
        { x: 46, y: 15, z: -4, ry: -Math.PI / 2, t: 'CYBER RAID', s: 'FARM CUDA & LOOT', c: '#ff00aa' }
      ];
      for (const bd of boards) {
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(18, 9),
          new THREE.MeshBasicMaterial({ map: makeBillboardTex(bd.t, bd.s, bd.c), transparent: true, opacity: 0.92, side: THREE.DoubleSide })
        );
        mesh.position.set(bd.x, bd.y, bd.z);
        mesh.rotation.y = bd.ry;
        this.group.add(mesh);
      }
      const carGeo = new THREE.BoxGeometry(1.4, 0.55, 3.2);
      const lightGeo = new THREE.BoxGeometry(1.1, 0.2, 0.15);
      for (let i = 0; i < 10; i++) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(carGeo, m.dark));
        const front = new THREE.Mesh(lightGeo, m.cyan); front.position.set(0, 0, 1.62); g.add(front);
        const rear = new THREE.Mesh(lightGeo, m.magenta); rear.position.set(0, 0, -1.62); g.add(rear);
        this.group.add(g);
        this.hoverCars.push({ g, r: 26 + (i % 4) * 10, y: 12 + (i % 5) * 3.2, ang: (i / 10) * Math.PI * 2, spd: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 3) * 0.12) });
      }
    } else if (this.themeId === 'frost') {
      // Pegunungan Gletser Es Raksasa + Kristal Aurora Melayang mengelilingi lembah salju!
      const peakGeo = new THREE.ConeGeometry(1, 1, 6);
      const snowMat = new THREE.MeshStandardMaterial({ color: 0xe6f8ff, roughness: 0.5 });
      for (let i = 0; i < 26; i++) {
        const ang = (i / 26) * Math.PI * 2;
        const dist = 68 + (i % 3) * 16;
        const h = 24 + (i % 5) * 11;
        const w = 11 + (i % 4) * 4;
        const pk = new THREE.Mesh(peakGeo, i % 3 === 0 ? m.ice : snowMat);
        pk.scale.set(w, h, w);
        pk.position.set(Math.cos(ang) * dist, h * 0.45, Math.sin(ang) * dist);
        this.group.add(pk);
      }
      // Pohon pinus bersalju di sudut arena
      const pineMat = new THREE.MeshStandardMaterial({ color: 0x265947, roughness: 0.8 });
      for (const [px, pz] of [[-38, 22], [38, 22], [-40, -30], [40, -30], [-22, -42], [22, -42]]) {
        const tr = new THREE.Mesh(new THREE.ConeGeometry(3.2, 8.5, 8), pineMat);
        tr.position.set(px, 4.5, pz);
        this.group.add(tr);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(2.3, 4.2, 8), snowMat);
        cap.position.set(px, 6.8, pz);
        this.group.add(cap);
      }
    } else if (this.themeId === 'volcano') {
      // Puncak Gunung Berapi Aktif + Monolit Obsidian & Kawah Menyala!
      const volGeo = new THREE.ConeGeometry(1, 1, 8);
      const lavaGlow = new THREE.MeshBasicMaterial({ color: 0xff5a12 });
      for (let i = 0; i < 20; i++) {
        const ang = (i / 20) * Math.PI * 2;
        const dist = 70 + (i % 3) * 18;
        const h = 32 + (i % 4) * 14;
        const w = 16 + (i % 3) * 6;
        const pk = new THREE.Mesh(volGeo, m.dark);
        pk.scale.set(w, h, w);
        pk.position.set(Math.cos(ang) * dist, h * 0.45, Math.sin(ang) * dist);
        this.group.add(pk);
        if (i % 4 === 0) {
          const glow = new THREE.Mesh(new THREE.SphereGeometry(w * 0.28, 12, 8), lavaGlow);
          glow.position.set(Math.cos(ang) * dist, h * 0.92, Math.sin(ang) * dist);
          this.group.add(glow);
        }
      }
    }

    // Monumen kristal berputar di langit utara setiap bioma
    const holo = new THREE.Mesh(
      new THREE.OctahedronGeometry(4.4, 0),
      new THREE.MeshBasicMaterial({ color: this.cfg.accent, wireframe: true })
    );
    holo.position.set(0, 22, -26);
    this.group.add(holo);
    this.holos.push(holo);
  }

  _buildReturnPortal() {
    const px = 0;
    const pz = 34;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    g.rotation.y = Math.PI;
    this.group.add(g);

    const stoneByTheme = {
      cyber:   { stone: 0x9aaec2, relief: 0x62748a, trim: 0x26354a },
      frost:   { stone: 0xcbe8f7, relief: 0x8db6cc, trim: 0x3a6485 },
      volcano: { stone: 0x8c736b, relief: 0x5c4640, trim: 0x3d1e17 }
    };
    const st = stoneByTheme[this.themeId] || stoneByTheme.cyber;
    this.returnPortalVisual = createArcPortalVisual(g, {
      scale: 0.84,
      color1: this.cfg.accent,
      color2: this.cfg.accent2,
      css: this.cfg.css,
      stoneHex: st.stone,
      reliefHex: st.relief,
      trimHex: st.trim,
      auraPower: 1.5,
      tierLevel: 5
    });
    this.colliders.push(
      new THREE.Box3(new THREE.Vector3(px - 3.6, 0, pz - 1.7), new THREE.Vector3(px - 1.35, 8.5, pz + 1.7)),
      new THREE.Box3(new THREE.Vector3(px + 1.35, 0, pz - 1.7), new THREE.Vector3(px + 3.6, 8.5, pz + 1.7))
    );
    const lbl = makeLabelSprite(['PORTAL KEMBALI', 'Tsushima Hub', 'Masuki Portal untuk Kembali'], { accent: this.cfg.css, titleColor: this.cfg.titleCss, lineHeight: 0.45 });
    lbl.position.set(0, 9.4, 0.4);
    g.add(lbl);

    this.returnPortalPos = new THREE.Vector3(px, 0, pz);
    this.portalCooldown = 1.4;
  }

  _buildRaidTerminal() {
    const m = this.mats;
    const x = 0;
    const z = -4;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.15, 20), m.dark);
    ped.position.set(x, 0.575, z);
    this.group.add(ped);
    this.colliders.push(new THREE.Box3(new THREE.Vector3(x - 1.2, 0, z - 1.2), new THREE.Vector3(x + 1.2, 1.4, z + 1.2)));
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), m.magenta);
    core.position.set(x, 2.2, z);
    this.group.add(core);
    this.holos.push(core);

    const lbl = makeLabelSprite([`TERMINAL ${this.cfg.raidName}`, 'Kalahkan Wave = Bonus CUDA & Loot!'], { accent: this.cfg.css, titleColor: this.cfg.titleCss, lineHeight: 0.4 });
    lbl.position.set(x, 3.8, z);
    this.group.add(lbl);

    this.interactables.push({
      id: 'special-raid',
      pos: new THREE.Vector3(x, 0, z + 2.0),
      radius: 3.5,
      label: () => (this.raidActive ? `${this.cfg.raidName} berlangsung! Kalahkan semua musuh!` : `[E] Mulai ${this.cfg.raidName} Wave #${this.raidWave + 1} (Bonus CUDA & Loot)`),
      action: () => this.startCyberRaid()
    });
  }

  startCyberRaid() {
    if (this.raidActive) {
      this.game.ui.toast(`Kalahkan musuh ${this.cfg.raidName} yang tersisa dulu!`);
      return;
    }
    this.raidActive = true;
    this.raidWave++;
    const gen = this.game.data.activeGen;
    const count = 4 + Math.min(5, this.raidWave);
    const pool = this.cfg.enemies;
    this.game.audio.bossRoar();
    this.game.ui.toast(`${this.cfg.raidName} WAVE #${this.raidWave} DIMULAI! Kalahkan ${count} musuh!`, 3000);
    this.game.ui.setObjective(`${this.cfg.title} — ${this.cfg.raidName} #${this.raidWave}: Kalahkan ${count} musuh!`);

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const rad = 11 + (i % 2) * 4;
      const pos = new THREE.Vector3(Math.cos(ang) * rad, 0, -4 + Math.sin(ang) * rad);
      const isBossWave = this.raidWave % 3 === 0 && i === 0;
      const typeId = isBossWave ? this.cfg.bossEvery3 : pool[Math.floor(Math.random() * pool.length)];
      this.game.enemies.spawn(typeId, pos, gen, 99, (e) => this._onRaidEnemyDied(e));
    }
  }

  _onRaidEnemyDied(e) {
    this.game.data.stats.kills++;
    this.game.audio.enemyDie();
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), this.cfg.accent, 12, 7, 0.85);
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), this.cfg.accent2, 8, 6, 0.85);

    const alive = this.game.enemies.countAliveInRoom(99);
    if (alive > 0) {
      this.game.ui.setObjective(`${this.cfg.title} — Sisa musuh ${this.cfg.raidName}: ${alive}`);
      return;
    }

    this.raidActive = false;
    const gen = this.game.data.activeGen;
    const mult = this.themeId === 'volcano' ? 1.4 : this.themeId === 'frost' ? 1.2 : 1.0;
    const cudaBonus = Math.round((95 + this.raidWave * 30) * gen * mult);
    const scrapBonus = Math.round((50 + this.raidWave * 18) * gen * mult);
    this.game.data.cuda += cudaBonus;
    this.game.data.scrap += scrapBonus;
    this.game.awardSkinCrystal(1);
    this.game.audio.victory();
    this.game.ui.popup({
      kicker: `${this.cfg.raidName} #${this.raidWave} SELESAI!`,
      title: `+1 \uD83D\uDC8E Kristal Skin & +${formatNum(cudaBonus)} CUDA`,
      sub: `+${formatNum(scrapBonus)} Scrap • Tekan [K] buka Katalog Skin!`,
      color: this.cfg.css
    });
    if (this.game.data.inventory.length < 24) {
      const minRar = this.raidWave % 3 === 0 || this.themeId === 'volcano' ? 'epic' : 'rare';
      const it = generateEquipment(gen, minRar, this.game.data.nextItemId++);
      this.game.data.inventory.push(it);
      const r = RARITIES[it.rarity];
      this.game.ui.toast(`Dapat ${r.name}: ${it.name}!`);
    }
    this.game.ui.setObjective(`${this.cfg.title} — Tekan E di Terminal untuk ${this.cfg.raidName} lagi, atau kembali ke Hub.`);
  }

  _buildDataCrates() {
    const m = this.mats;
    const coords = [[-32, 12], [32, 12], [0, -34], [-18, -32], [18, -32]];
    coords.forEach(([cx, cz], idx) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      this.group.add(g);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.2), m.dark);
      body.position.y = 0.5;
      g.add(body);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 1.26), idx % 2 === 0 ? m.cyan : m.magenta);
      strip.position.y = 0.78;
      g.add(strip);
      const lbl = makeLabelSprite([this.cfg.crateName, '[E] Buka'], { accent: this.cfg.css, lineHeight: 0.34 });
      lbl.position.y = 2.0;
      g.add(lbl);
      const crate = { pos: new THREE.Vector3(cx, 0, cz), strip, lbl, opened: false };
      this.crates.push(crate);
      this.interactables.push({
        id: 'special-crate-' + idx,
        pos: crate.pos,
        radius: 3.0,
        label: () => (crate.opened ? '' : `[E] Buka ${this.cfg.crateName}`),
        action: () => {
          if (crate.opened) return;
          crate.opened = true;
          crate.lbl.visible = false;
          crate.strip.visible = false;
          const gen = this.game.data.activeGen;
          const cuda = 75 * gen;
          const scrap = 45 * gen;
          this.game.data.cuda += cuda;
          this.game.data.scrap += scrap;
          this.game.data.consumables.energy++;
          this.game.audio.chest();
          this.game.combat.spawnBurst(crate.pos.clone().add(new THREE.Vector3(0, 1, 0)), this.cfg.accent, 14, 6, 0.7);
          this.game.ui.popup({
            kicker: `${this.cfg.crateName} DIBUKA`,
            title: `+${formatNum(cuda)} CUDA & +${formatNum(scrap)} Scrap`,
            sub: '+1 Energy Drink',
            color: this.cfg.css
          });
        }
      });
    });
  }

  _buildJumpPads() {
    const m = this.mats;
    for (const [jx, jz] of [[-14, -4], [14, -4], [0, 14]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.14, 8, 28), m.cyan);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(jx, 0.12, jz);
      this.group.add(ring);
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.4, 24),
        new THREE.MeshBasicMaterial({ color: this.cfg.accent, transparent: true, opacity: 0.38 })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(jx, 0.08, jz);
      this.group.add(disc);
      this.jumpPads.push({ x: jx, z: jz, cd: 0 });
    }
  }

  _buildAmbientWeather() {
    const N = 200;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const c1 = new THREE.Color(this.themeId === 'frost' ? 0xffffff : this.cfg.accent);
    const c2 = new THREE.Color(this.themeId === 'frost' ? 0xa5f3fc : this.cfg.accent2);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 95;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 95;
      const c = i % 2 === 0 ? c1 : c2;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({ vertexColors: true, size: this.themeId === 'frost' ? 0.24 : 0.19, transparent: true, opacity: 0.88, depthWrite: false }));
    this.group.add(this.rain);
  }

  applyAtmosphere(scene) {
    scene.background = this.bgColor;
    scene.fog = this.fog;
  }

  getInteractable(p) {
    let best = null;
    let bd = Infinity;
    for (const it of this.interactables) {
      const label = it.label();
      if (!label) continue;
      const d = Math.hypot(p.x - it.pos.x, p.z - it.pos.z);
      if (d < it.radius && d < bd) { bd = d; best = it; }
    }
    return best;
  }

  update(dt) {
    this.time += dt;
    if (this.returnPortalVisual) this.returnPortalVisual.animate(dt, this.time, 0.6);
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    if (this.portalCooldown <= 0 && this.returnPortalPos && this.game.state === 'playing' && !this.game.transitioning) {
      const pList = (this.game.coop && this.game.coop.active && this.game.player2)
        ? [this.game.player, this.game.player2] : [this.game.player];
      for (let i = 0; i < pList.length; i++) {
        const pl = pList[i];
        if (!pl || pl.isDefeated) continue;
        if (Math.abs(pl.pos.x - this.returnPortalPos.x) <= 1.45 && Math.abs(pl.pos.z - this.returnPortalPos.z) <= 1.35 && pl.pos.y < 3.6) {
          this.portalCooldown = 1.6;
          this.game.exitCyberMap();
          break;
        }
      }
    }
    for (const h of this.holos) {
      h.rotation.y += dt * 1.2;
      h.rotation.x += dt * 0.5;
    }
    for (const car of this.hoverCars) {
      car.ang += car.spd * dt;
      const x = Math.cos(car.ang) * car.r;
      const z = Math.sin(car.ang) * car.r;
      car.g.position.set(x, car.y, z);
      car.g.rotation.y = -car.ang + (car.spd > 0 ? 0 : Math.PI);
    }
    if (this.lavaTex) {
      this.lavaTex.offset.y = (this.lavaTex.offset.y - dt * 0.18) % 1;
    }

    const players = (this.game.coop && this.game.coop.active && this.game.player2)
      ? [this.game.player, this.game.player2] : [this.game.player];
    for (const jp of this.jumpPads) {
      if (jp.cd > 0) jp.cd -= dt;
      if (jp.cd > 0) continue;
      for (const pl of players) {
        const d = Math.hypot(pl.pos.x - jp.x, pl.pos.z - jp.z);
        if (d < 1.5 && pl.pos.y < 0.8) {
          pl.vel.y = 16.0;
          pl.onGround = false;
          jp.cd = 0.45;
          this.game.audio.jump();
          this.game.combat.spawnBurst(pl.pos, this.cfg.accent, 10, 5, 0.6);
          break;
        }
      }
    }

    // Cuaca bioma: hujan neon (cyber), badai salju (frost), atau percikan bara naik (volcano)
    const arr = this.rain.geometry.attributes.position.array;
    const rise = this.themeId === 'volcano';
    const spd = this.themeId === 'frost' ? 3.8 : rise ? 4.2 : 9.5;
    for (let i = 1; i < arr.length; i += 3) {
      if (rise) {
        arr[i] += dt * spd;
        if (arr[i] > 24) arr[i] = 0.2;
      } else {
        arr[i] -= dt * spd;
        if (arr[i] < 0.2) arr[i] = 24;
      }
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  dispose(scene) {
    this.game.enemies.clearAll();
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
