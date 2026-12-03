// binusmap.js — Map Dunia "GEDUNG BINUS UNIVERSITY" (sesuai foto referensi: blok kaca biru langit + kisi putih + logo BINUS + podium fin vertikal + skyline apartemen + HIMTI Booth & Hackathon Raid).
import * as THREE from 'three';
import { RARITIES, generateEquipment, formatNum } from './items.js';
import { canvasTexture, makeCanvas, makeLabelSprite, roundRect, addSurfaceGrain, makeBumpFromCanvas, brushedMetalTexture, spawnBambooForestFromGLB, createArcPortalVisual } from './world.js';
import { disposeTree } from './player.js';

// ===================== TEKSTUR REALISTIS GEDUNG BINUS & KOTA =====================
function binusMainFacadeTexture() {
  // Fasad kaca biru langit reflektif khas foto referensi + kisi putih horizontal + jendela panjang kanan + logo "BINUS" kanan atas!
  const c = makeCanvas(1024, 512, (g, W, H) => {
    // Langit biru pantulan kaca
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#1076b8');
    gr.addColorStop(0.35, '#2b9be0');
    gr.addColorStop(0.7, '#1b85cc');
    gr.addColorStop(1, '#1264a0');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // Pantulan awan putih alami di kaca gedung biru
    for (let i = 0; i < 24; i++) {
      const cx = (i * 117 + 40) % W;
      const cy = 65 + (i % 7) * 58;
      g.fillStyle = i % 2 === 0 ? 'rgba(235, 248, 255, 0.34)' : 'rgba(255, 255, 255, 0.22)';
      g.beginPath();
      g.ellipse(cx, cy, 75 + (i % 4) * 32, 16 + (i % 3) * 8, -0.05, 0, Math.PI * 2);
      g.fill();
    }

    // Grid panel kaca curtain-wall tajam
    g.strokeStyle = 'rgba(8, 38, 66, 0.42)';
    g.lineWidth = 2;
    for (let x = 0; x <= W; x += 32) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    for (let y = 0; y <= H; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    // Strip kisi horizontal putih asimetris di bagian kiri & tengah (persis foto referensi!)
    g.fillStyle = 'rgba(244, 249, 255, 0.92)';
    const stripes = [
      [18, 92, 170, 14], [120, 142, 230, 12], [28, 212, 210, 12],
      [96, 268, 270, 13], [42, 326, 330, 13], [220, 382, 420, 14],
      [48, 436, 480, 14], [520, 436, 340, 12], [720, 382, 260, 12]
    ];
    for (const [sx, sy, sw, sh] of stripes) {
      g.fillRect(sx, sy, sw, sh);
      g.fillStyle = 'rgba(10, 40, 70, 0.28)';
      g.fillRect(sx, sy + sh, sw, 4);
      g.fillStyle = 'rgba(244, 249, 255, 0.92)';
    }

    // Jendela galeri putih memanjang besar di bagian tengah-kanan (persis foto referensi!)
    g.fillStyle = '#dce7f0';
    g.fillRect(390, 145, 595, 118);
    g.strokeStyle = '#1d3952';
    g.lineWidth = 6;
    g.strokeRect(390, 145, 595, 118);
    // Garis kisi halus di dalam jendela putih
    g.strokeStyle = 'rgba(70, 102, 128, 0.32)';
    g.lineWidth = 2;
    for (let y = 162; y < 260; y += 14) {
      g.beginPath(); g.moveTo(394, y); g.lineTo(981, y); g.stroke();
    }

    // LOGO "BINUS" putih tegas & emboss gelap di kanan atas fasad kaca biru!
    g.font = '900 84px "Segoe UI", "Arial Black", sans-serif';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(6, 26, 46, 0.72)';
    g.fillText('BINUS', W - 46, 84);
    g.fillStyle = '#ffffff';
    g.fillText('BINUS', W - 52, 78);

    addSurfaceGrain(g, W, H, 10, 971);
  });
  const map = canvasTexture(c);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function binusPodiumTexture() {
  // Podium bawah kaca pirus terang dengan sirip baja vertikal rapat (persis bagian bawah foto!)
  const c = makeCanvas(512, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#c6e2e8');
    gr.addColorStop(0.5, '#eef7fa');
    gr.addColorStop(1, '#a9cbd4');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Lantai horizontal kaca mal/kampus
    g.fillStyle = '#2d4554';
    for (let y = 0; y < H; y += 64) g.fillRect(0, y, W, 8);
    // Sirip vertikal baja tipis rapat khas fasad podium
    for (let x = 0; x < W; x += 12) {
      g.fillStyle = x % 48 === 0 ? '#1b2b36' : '#3d5869';
      g.fillRect(x, 0, x % 48 === 0 ? 4 : 2.5, H);
    }
    addSurfaceGrain(g, W, H, 12, 972);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

function apartmentTowerTexture() {
  // Gedung apartemen putih-krem dengan balkon bertingkat rapi di kanan & belakang foto referensi!
  const c = makeCanvas(256, 512, (g, W, H) => {
    g.fillStyle = '#e7e4de';
    g.fillRect(0, 0, W, H);
    for (let y = 8; y < H - 8; y += 20) {
      g.fillStyle = '#c8c3ba';
      g.fillRect(0, y + 14, W, 4);
      for (let x = 10; x < W - 10; x += 28) {
        g.fillStyle = ((x + y) % 5 === 0) ? '#4b6c85' : '#263442';
        g.fillRect(x, y, 20, 12);
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fillRect(x + 2, y + 2, 16, 3);
      }
    }
    addSurfaceGrain(g, W, H, 14, 973);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.9) };
}

function blueOfficeTexture() {
  // Menara perkantoran kaca biru gelap horizontal di sebelah kiri foto referensi
  const c = makeCanvas(256, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, '#13578a');
    gr.addColorStop(0.5, '#3b9be0');
    gr.addColorStop(1, '#104a78');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 22) {
      g.fillStyle = '#0c2740';
      g.fillRect(0, y, W, 5);
      g.fillStyle = 'rgba(220,245,255,0.24)';
      g.fillRect(0, y + 6, W, 4);
    }
    addSurfaceGrain(g, W, H, 10, 974);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function campusPlazaTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#a6aeb8';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 64) {
      for (let x = 0; x < W; x += 64) {
        const alt = ((x + y) / 64) % 2 === 0;
        g.fillStyle = alt ? '#cfd6de' : '#bcc4ce';
        g.fillRect(x + 2, y + 2, 60, 60);
        g.strokeStyle = 'rgba(52, 66, 82, 0.35)';
        g.lineWidth = 2;
        g.strokeRect(x + 2, y + 2, 60, 60);
      }
    }
    addSurfaceGrain(g, W, H, 16, 975);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function sunnyCitySkyTexture() {
  const c = makeCanvas(512, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0.0, '#1468b8');
    gr.addColorStop(0.45, '#52a7e8');
    gr.addColorStop(0.75, '#b8e0f7');
    gr.addColorStop(1.0, '#e3f2fa');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 32; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(240,248,255,0.45)';
      g.beginPath();
      g.ellipse((i * 89 + 20) % W, 42 + (i % 7) * 16, 36 + (i % 4) * 18, 8 + (i % 3) * 4, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
  return canvasTexture(c);
}

// ===================== DUNIA KAMPUS BINUS UNIVERSITY =====================
export class BinusMapWorld {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'binus_campus';
    this.colliders = [];
    this.interactables = [];
    this.crates = [];
    this.holos = [];
    this.jumpPads = [];
    this.time = 0;
    this.raidActive = false;
    this.raidWave = 0;
    this.himtiClaimed = false;

    this.spawn = new THREE.Vector3(0, 0, 28);
    this.spawnYaw = Math.PI;
    this.bgColor = new THREE.Color(0x88c8f2);
    this.fog = new THREE.Fog(0xb9dff5, 85, 290);

    this._buildMaterials();
    this._buildSkyAndLights();
    this._buildCampusGround();
    this._buildBinusBuilding();
    this._buildCitySkyline();
    this._buildHimtiBooth();
    this._buildHackathonTerminal();
    this._buildCampusCrates();
    this._buildJumpPads();
    this._buildReturnPortal();
  }

  _buildMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const setT = (t, rx, ry) => { t.repeat.set(rx, ry); t.anisotropy = anis; return t; };

    const plaza = campusPlazaTexture();
    setT(plaza.map, 26, 26); setT(plaza.bump, 26, 26);

    const facade = binusMainFacadeTexture();
    facade.map.anisotropy = anis; facade.bump.anisotropy = anis;

    const podium = binusPodiumTexture();
    setT(podium.map, 4, 1); setT(podium.bump, 4, 1);

    const apt = apartmentTowerTexture();
    setT(apt.map, 2, 5); setT(apt.bump, 2, 5);

    const office = blueOfficeTexture();
    setT(office.map, 2, 4); setT(office.bump, 2, 4);

    const darkMetal = brushedMetalTexture('#283340', '#161d26', 976);
    setT(darkMetal.map, 2, 2); setT(darkMetal.bump, 2, 2);

    this.mats = {
      plaza: new THREE.MeshStandardMaterial({ map: plaza.map, bumpMap: plaza.bump, bumpScale: 0.05, roughness: 0.55 }),
      asphalt: new THREE.MeshStandardMaterial({ color: 0x2a2f36, bumpMap: plaza.bump, bumpScale: 0.04, roughness: 0.78 }),
      binusFront: new THREE.MeshStandardMaterial({ map: facade.map, bumpMap: facade.bump, bumpScale: 0.04, roughness: 0.18, metalness: 0.35 }),
      binusGlass: new THREE.MeshStandardMaterial({ color: 0x1668a6, roughness: 0.16, metalness: 0.48 }),
      podium: new THREE.MeshStandardMaterial({ map: podium.map, bumpMap: podium.bump, bumpScale: 0.07, roughness: 0.28, metalness: 0.38 }),
      apt: new THREE.MeshStandardMaterial({ map: apt.map, bumpMap: apt.bump, bumpScale: 0.05, roughness: 0.62 }),
      office: new THREE.MeshStandardMaterial({ map: office.map, bumpMap: office.bump, bumpScale: 0.04, roughness: 0.22, metalness: 0.42 }),
      dark: new THREE.MeshStandardMaterial({ map: darkMetal.map, bumpMap: darkMetal.bump, bumpScale: 0.04, roughness: 0.45, metalness: 0.55 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.32 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x0090da, emissive: 0x006ca8, emissiveIntensity: 0.7, roughness: 0.25 }),
      orange: new THREE.MeshStandardMaterial({ color: 0xf5a623, emissive: 0xd97706, emissiveIntensity: 0.65, roughness: 0.3 }),
      green: new THREE.MeshStandardMaterial({ color: 0x3b8a3a, roughness: 0.78 }),
      trunk: new THREE.MeshStandardMaterial({ color: 0x6b4f38, roughness: 0.88 })
    };
  }

  _buildSkyAndLights() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const fallbackSky = sunnyCitySkyTexture();
    const skyMat = new THREE.MeshBasicMaterial({
      map: fallbackSky,
      side: THREE.BackSide,
      fog: false,
      toneMapped: false
    });
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(280, 48, 32),
      skyMat
    );
    this.skyDome.position.y = -2;
    this.skyDome.rotation.y = 2.4;
    this.group.add(this.skyDome);

    const skyLoader = new THREE.TextureLoader();
    skyLoader.load(
      'assets/sky_anime.jpg',
      (tex) => {
        if (!this.skyDome || !this.skyDome.parent) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.repeat.set(-1, 1);
        tex.offset.set(1, 0);
        tex.anisotropy = anis;
        tex.needsUpdate = true;
        if (skyMat.map && skyMat.map !== tex) skyMat.map.dispose();
        skyMat.map = tex;
        skyMat.needsUpdate = true;
      },
      undefined,
      (err) => {
        console.warn('[BinusMap] Gagal memuat assets/sky_anime.jpg:', err);
      }
    );

    this.group.add(new THREE.HemisphereLight(0xeef8ff, 0x607890, 1.15));
    const sun = new THREE.DirectionalLight(0xfff9ee, 1.75);
    sun.position.set(36, 54, 42);
    this.group.add(sun);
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

  _buildCampusGround() {
    const m = this.mats;
    // Plaza granit kampus BINUS luas
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), m.plaza);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Jalan aspal drop-off kampus di depan gedung BINUS
    const road = new THREE.Mesh(new THREE.PlaneGeometry(140, 11), m.asphalt);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, 4);
    this.group.add(road);

    // Lingkaran plaza kampus depan gedung
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.2, 8, 44), m.blue);
    ringA.rotation.x = Math.PI / 2;
    ringA.position.set(0, 0.08, 18);
    this.group.add(ringA);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(11.3, 0.12, 8, 44), m.orange);
    ringB.rotation.x = Math.PI / 2;
    ringB.position.set(0, 0.08, 18);
    this.group.add(ringB);

    // Batas area jelajah kampus ±56 m
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-58, 0, -58), new THREE.Vector3(58, 12, -56)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-58, 0, 56), new THREE.Vector3(58, 12, 58)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-58, 0, -58), new THREE.Vector3(-56, 12, 58)));
    this.colliders.push(new THREE.Box3(new THREE.Vector3(56, 0, -58), new THREE.Vector3(58, 12, 58)));
  }

  _buildBinusBuilding() {
    // GEDUNG BINUS UTAMA — mencontoh persis arsitektur foto referensi!
    const m = this.mats;
    const zBase = -16;

    // 1. Podium Bawah Modern dengan sirip baja vertikal rapat (lebar 48 m, tinggi 11 m)
    this._box(48, 11, 20, m.podium, 0, 5.5, zBase, true);
    // Sirip vertikal 3D nyata di fasad depan podium agar tampak sangat tajam & tidak flat
    for (let x = -23; x <= 23; x += 2.0) {
      this._box(0.28, 11.1, 0.55, m.dark, x, 5.55, zBase + 10.2);
    }
    // Lis atap podium gelap modern
    this._box(49.2, 0.75, 21.2, m.dark, 0, 11.2, zBase);

    // 2. Blok Kaca Biru Langit Melayang Ikonik "BINUS" di atas podium!
    const blockW = 34;
    const blockH = 18;
    const blockD = 15;
    const blockY = 20.8;
    // Inti balok kaca biru gelap di samping/belakang + panel depan khusus dengan logo BINUS & kisi putih!
    const blockMats = [
      m.binusGlass, // +X kanan
      m.dark,       // -X kiri gelap seperti foto referensi
      m.dark,       // +Y atap
      m.dark,       // -Y bawah
      m.binusFront, // +Z DEPAN (Kaca biru langit + kisi putih + jendela panjang + BINUS!)
      m.binusGlass  // -Z belakang
    ];
    const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(blockW, blockH, blockD), blockMats);
    mainBlock.position.set(-2, blockY, zBase + 1.2);
    this.group.add(mainBlock);

    // Bingkai baja tipis mengelilingi blok kaca BINUS + kolom penyangga bawah
    this._box(blockW + 0.6, 0.55, blockD + 0.6, m.dark, -2, blockY + blockH / 2 + 0.2, zBase + 1.2);
    this._box(blockW + 0.6, 0.55, blockD + 0.6, m.dark, -2, blockY - blockH / 2 - 0.2, zBase + 1.2);

    // 3. Kanopi Drop-off Lobby Putih Modern di sisi kanan depan (persis kanan bawah foto!)
    this._box(12.5, 0.55, 7.2, m.white, 15.5, 4.4, zBase + 13.4);
    this._box(12.8, 0.18, 7.5, m.dark, 15.5, 4.72, zBase + 13.4);
    for (const px of [10.2, 20.8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.4, 12), m.dark);
      col.position.set(px, 2.2, zBase + 16.4);
      this.group.add(col);
    }
    // Pintu kaca lobby utama di bawah kanopi + aksen logo merah/biru di sudut kanan podium
    this._box(7.5, 3.6, 0.3, m.blue, 15.5, 1.8, zBase + 10.15);
    this._box(3.5, 11.0, 1.2, m.binusGlass, 22.8, 5.5, zBase + 10.4);
    const emblem = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), new THREE.MeshBasicMaterial({ color: 0xe11d48 }));
    emblem.scale.set(1, 1.1, 0.3);
    emblem.position.set(22.8, 7.6, zBase + 11.1);
    this.group.add(emblem);

    // 4. Planter Bambu 3D (assets/bamboo.glb) sepanjang depan podium kampus BINUS!
    const binusBamboos = [];
    for (const px of [-20, -12, -4, 4, 24, 28, 32]) {
      this._box(2.6, 0.7, 2.2, m.white, px, 0.35, zBase + 12.2, true);
      binusBamboos.push({
        x: px, y: 0.65, z: zBase + 12.2,
        scaleY: 0.56,
        scaleXZ: 0.38,
        rotY: px * 0.45,
        colorIdx: Math.abs(px) % 4
      });
    }
    spawnBambooForestFromGLB(this.group, binusBamboos);

    // Monumen Tugu "BINUS UNIVERSITY" di tengah plaza depan
    const monTex = canvasTexture(makeCanvas(512, 160, (g, W, H) => {
      g.fillStyle = '#0077b6'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#f5a623'; g.fillRect(0, H - 18, W, 18);
      g.fillStyle = '#ffffff'; g.font = '900 46px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('BINUS UNIVERSITY', W / 2, 68);
      g.fillStyle = '#ffe599'; g.font = '800 22px "Segoe UI", Arial, sans-serif';
      g.fillText('FOSTERING & EMPOWERING', W / 2, 114);
    }));
    this._box(6.4, 2.1, 0.7, m.white, -12, 1.05, 12, true);
    const monFace = new THREE.Mesh(new THREE.PlaneGeometry(6.0, 1.85), new THREE.MeshBasicMaterial({ map: monTex }));
    monFace.position.set(-12, 1.05, 12.38);
    this.group.add(monFace);
  }

  _buildCitySkyline() {
    // Skyline gedung bertingkat di belakang, kiri, & kanan — mencocokkan komposisi foto referensi!
    const m = this.mats;

    // 1. Menara Perkantoran Kaca Biru Kiri (persis kiri foto)
    this._box(18, 56, 20, m.office, -38, 28, -14, true);
    this._box(18.6, 1.2, 20.6, m.dark, -38, 56.2, -14);

    // 2. Menara Apartemen Krem Bermahkota Biru Kanan (persis kanan foto!)
    for (const [tx, tz, bw, bh, bd] of [
      [34, -18, 17, 60, 18],
      [52, -26, 16, 48, 18]
    ]) {
      this._box(bw, bh, bd, m.apt, tx, bh / 2, tz, true);
      // Mahkota biru langit khas atap apartemen kanan di foto
      this._box(bw + 0.8, 3.8, bd + 0.8, m.blue, tx, bh + 1.9, tz);
    }

    // 3. Kompleks Apartemen Bertingkat Krem di belakang gedung BINUS (persis latar belakang foto!)
    const backSpecs = [
      [-24, -44, 15, 58, 14],
      [-9, -48, 16, 54, 14],
      [7, -46, 15, 50, 14],
      [21, -50, 14, 44, 14],
      [-48, -42, 16, 46, 16],
      [66, -10, 18, 42, 18],
      [-64, 14, 18, 38, 18]
    ];
    for (const [bx, bz, bw, bh, bd] of backSpecs) {
      this._box(bw, bh, bd, m.apt, bx, bh / 2, bz);
      this._box(bw + 0.5, 1.2, bd + 0.5, m.white, bx, bh + 0.6, bz);
    }
  }

  _buildHimtiBooth() {
    // Stand HIMTI (Himpunan Mahasiswa Teknik Informatika) di sisi timur plaza kampus!
    const m = this.mats;
    const x = 16;
    const z = 14;
    this._box(5.0, 1.1, 2.2, m.blue, x, 0.55, z, true);
    this._box(5.2, 0.14, 2.4, m.orange, x, 1.15, z);
    this._box(0.2, 3.6, 0.2, m.dark, x - 2.3, 1.8, z - 0.9);
    this._box(0.2, 3.6, 0.2, m.dark, x + 2.3, 1.8, z - 0.9);
    const signTex = canvasTexture(makeCanvas(512, 192, (g, W, H) => {
      g.fillStyle = '#0c1f33'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#00a8e8'; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
      g.fillStyle = '#ffffff'; g.font = '900 54px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('STAND HIMTI BINUS', W / 2, 74);
      g.fillStyle = '#ffdf6b'; g.font = '800 26px "Segoe UI", Arial, sans-serif';
      g.fillText('ONE FAMILY ONE GOAL \u2022 BONUS CUDA', W / 2, 136);
    }));
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.9), new THREE.MeshBasicMaterial({ map: signTex }));
    board.position.set(x, 3.3, z - 0.8);
    this.group.add(board);

    this.interactables.push({
      id: 'binus-himti-booth',
      pos: new THREE.Vector3(x, 0, z + 2.1),
      radius: 3.2,
      label: () => (this.himtiClaimed ? '[E] Sapa Stand HIMTI BINUS (One Family One Goal!)' : '[E] Klaim Bonus Stand HIMTI BINUS (+250 CUDA & +1 Energy)'),
      action: () => {
        if (!this.himtiClaimed) {
          this.himtiClaimed = true;
          const bonus = 250 * this.game.data.activeGen;
          this.game.data.cuda += bonus;
          this.game.data.consumables.energy++;
          this.game.audio.victory();
          this.game.combat.spawnBurst(new THREE.Vector3(x, 2, z), 0x0090da, 18, 7, 0.8);
          this.game.ui.popup({
            kicker: 'STAND HIMTI BINUS',
            title: `+${formatNum(bonus)} CUDA & +1 Energy!`,
            sub: 'One Family, One Goal — Semangat Coding & Gaming!',
            color: '#0090da'
          });
        } else {
          this.game.audio.blip();
          this.game.ui.toast('HIMTI BINUS: One Family, One Goal! Coba juga Hackathon Raid di tengah plaza!');
        }
      }
    });
  }

  _buildHackathonTerminal() {
    const m = this.mats;
    const x = 0;
    const z = 18;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.15, 20), m.dark);
    ped.position.set(x, 0.575, z);
    this.group.add(ped);
    this.colliders.push(new THREE.Box3(new THREE.Vector3(x - 1.2, 0, z - 1.2), new THREE.Vector3(x + 1.2, 1.4, z + 1.2)));
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 1), m.blue);
    core.position.set(x, 2.25, z);
    this.group.add(core);
    this.holos.push(core);

    const lbl = makeLabelSprite(['TERMINAL HACKATHON RAID', 'Kalahkan Bug Kampus = Bonus CUDA & Loot!'], { accent: '#0090da', titleColor: '#0077b6', lineHeight: 0.38 });
    lbl.position.set(x, 3.85, z);
    this.group.add(lbl);

    this.interactables.push({
      id: 'binus-raid',
      pos: new THREE.Vector3(x, 0, z + 2.2),
      radius: 3.6,
      label: () => (this.raidActive ? 'Hackathon Raid sedang berlangsung! Kalahkan semua bug!' : `[E] Mulai BINUS Hackathon Raid Wave #${this.raidWave + 1}`),
      action: () => this.startHackathonRaid()
    });
  }

  startHackathonRaid() {
    if (this.raidActive) {
      this.game.ui.toast('Kalahkan musuh Hackathon Raid yang tersisa dulu!');
      return;
    }
    this.raidActive = true;
    this.raidWave++;
    const gen = this.game.data.activeGen;
    const count = 4 + Math.min(5, this.raidWave);
    const pool = ['bug_crawler', 'dust_spitter', 'volt_phantom', 'laser_drone', 'cryo_shard'];
    this.game.audio.bossRoar();
    this.game.ui.toast(`BINUS HACKATHON RAID WAVE #${this.raidWave}! Basmi ${count} bug sistem!`, 3000);
    this.game.ui.setObjective(`GEDUNG BINUS — Hackathon Raid #${this.raidWave}: Sisa ${count} musuh!`);

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const rad = 11 + (i % 2) * 4;
      const pos = new THREE.Vector3(Math.cos(ang) * rad, 0, 18 + Math.sin(ang) * rad);
      const typeId = (this.raidWave % 3 === 0 && i === 0) ? 'quantum_architect' : pool[Math.floor(Math.random() * pool.length)];
      this.game.enemies.spawn(typeId, pos, gen, 98, (e) => this._onRaidEnemyDied(e));
    }
  }

  _onRaidEnemyDied(e) {
    this.game.data.stats.kills++;
    this.game.audio.enemyDie();
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x0090da, 12, 7, 0.85);
    this.game.combat.spawnBurst(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xf5a623, 8, 6, 0.85);

    const alive = this.game.enemies.countAliveInRoom(98);
    if (alive > 0) {
      this.game.ui.setObjective(`GEDUNG BINUS — Sisa musuh Hackathon Raid: ${alive}`);
      return;
    }

    this.raidActive = false;
    const gen = this.game.data.activeGen;
    const cudaBonus = Math.round((130 + this.raidWave * 35) * gen);
    const scrapBonus = Math.round((65 + this.raidWave * 20) * gen);
    this.game.data.cuda += cudaBonus;
    this.game.data.scrap += scrapBonus;
    this.game.awardSkinCrystal(1);
    this.game.audio.victory();
    this.game.ui.popup({
      kicker: `HACKATHON RAID #${this.raidWave} SELESAI!`,
      title: `+1 \uD83D\uDC8E Kristal Skin & +${formatNum(cudaBonus)} CUDA`,
      sub: `+${formatNum(scrapBonus)} Scrap • Tekan [K] buka Katalog Skin!`,
      color: '#0090da'
    });
    if (this.game.data.inventory.length < 24) {
      const it = generateEquipment(gen, 'epic', this.game.data.nextItemId++);
      this.game.data.inventory.push(it);
      const r = RARITIES[it.rarity];
      this.game.ui.toast(`Dapat ${r.name}: ${it.name}!`);
    }
    this.game.ui.setObjective('GEDUNG BINUS UNIVERSITY — Kunjungi Stand HIMTI, mulai Hackathon Raid, atau kembali ke Rooftop Menara.');
  }

  _buildCampusCrates() {
    const m = this.mats;
    const coords = [[-22, 18], [26, 20], [-20, 4]];
    coords.forEach(([cx, cz], idx) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      this.group.add(g);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.2), m.dark);
      body.position.y = 0.5;
      g.add(body);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 1.26), idx % 2 === 0 ? m.blue : m.orange);
      strip.position.y = 0.78;
      g.add(strip);
      const lbl = makeLabelSprite(['BINUS TECH CRATE', '[E] Buka'], { accent: '#0090da', lineHeight: 0.34 });
      lbl.position.y = 2.0;
      g.add(lbl);
      const crate = { pos: new THREE.Vector3(cx, 0, cz), strip, lbl, opened: false };
      this.crates.push(crate);
      this.interactables.push({
        id: 'binus-crate-' + idx,
        pos: crate.pos,
        radius: 3.0,
        label: () => (crate.opened ? '' : '[E] Buka BINUS Tech Crate'),
        action: () => {
          if (crate.opened) return;
          crate.opened = true;
          crate.lbl.visible = false;
          crate.strip.visible = false;
          const gen = this.game.data.activeGen;
          const cuda = 90 * gen;
          const scrap = 50 * gen;
          this.game.data.cuda += cuda;
          this.game.data.scrap += scrap;
          this.game.data.consumables.repair++;
          this.game.audio.chest();
          this.game.combat.spawnBurst(crate.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0x0090da, 14, 6, 0.7);
          this.game.ui.popup({
            kicker: 'BINUS TECH CRATE DIBUKA',
            title: `+${formatNum(cuda)} CUDA & +${formatNum(scrap)} Scrap`,
            sub: '+1 Repair Kit',
            color: '#0090da'
          });
        }
      });
    });
  }

  _buildJumpPads() {
    const m = this.mats;
    for (const [jx, jz] of [[-12, 22], [12, 22]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.14, 8, 28), m.blue);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(jx, 0.12, jz);
      this.group.add(ring);
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.4, 24),
        new THREE.MeshBasicMaterial({ color: 0x0090da, transparent: true, opacity: 0.38 })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(jx, 0.08, jz);
      this.group.add(disc);
      this.jumpPads.push({ x: jx, z: jz, cd: 0 });
    }
  }

  _buildReturnPortal() {
    const px = 0;
    const pz = 38;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    g.rotation.y = Math.PI;
    this.group.add(g);

    this.returnPortalVisual = createArcPortalVisual(g, {
      scale: 0.84,
      color1: 0x0090da,
      color2: 0xf5a623,
      css: '#0090da',
      stoneHex: 0xe8e4db,
      reliefHex: 0xb6b2a8,
      trimHex: 0x2b5c8a,
      auraPower: 1.5,
      tierLevel: 5
    });
    this.colliders.push(
      new THREE.Box3(new THREE.Vector3(px - 3.6, 0, pz - 1.7), new THREE.Vector3(px - 1.35, 8.5, pz + 1.7)),
      new THREE.Box3(new THREE.Vector3(px + 1.35, 0, pz - 1.7), new THREE.Vector3(px + 3.6, 8.5, pz + 1.7))
    );
    const lbl = makeLabelSprite(['PORTAL KEMBALI', 'Rooftop Menara Tsushima', 'Masuki Portal untuk Kembali'], { accent: '#0090da', titleColor: '#0077b6', lineHeight: 0.44 });
    lbl.position.set(0, 9.4, 0.4);
    g.add(lbl);

    this.returnPortalPos = new THREE.Vector3(px, 0, pz);
    this.portalCooldown = 1.4;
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
    if (this.returnPortalVisual) this.returnPortalVisual.animate(dt, this.time, 1.8);
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    if (this.portalCooldown <= 0 && this.returnPortalPos && this.game.state === 'playing' && !this.game.transitioning) {
      const pList = (this.game.coop && this.game.coop.active && this.game.player2)
        ? [this.game.player, this.game.player2] : [this.game.player];
      for (let i = 0; i < pList.length; i++) {
        const pl = pList[i];
        if (!pl || pl.isDefeated) continue;
        if (Math.abs(pl.pos.x - this.returnPortalPos.x) <= 1.45 && Math.abs(pl.pos.z - this.returnPortalPos.z) <= 1.35 && pl.pos.y < 3.6) {
          this.portalCooldown = 1.6;
          this.game.exitBinusMap();
          break;
        }
      }
    }
    for (const h of this.holos) {
      h.rotation.y += dt * 1.3;
      h.rotation.x += dt * 0.5;
    }
    const players = (this.game.coop && this.game.coop.active && this.game.player2)
      ? [this.game.player, this.game.player2] : [this.game.player];
    for (const jp of this.jumpPads) {
      if (jp.cd > 0) jp.cd -= dt;
      if (jp.cd > 0) continue;
      for (const pl of players) {
        const d = Math.hypot(pl.pos.x - jp.x, pl.pos.z - jp.z);
        if (d < 1.5 && pl.pos.y < 0.8) {
          pl.vel.y = 16.5;
          pl.onGround = false;
          jp.cd = 0.45;
          this.game.audio.jump();
          this.game.combat.spawnBurst(pl.pos, 0x0090da, 10, 5, 0.6);
          break;
        }
      }
    }
  }

  dispose(scene) {
    this.game.enemies.clearAll();
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
