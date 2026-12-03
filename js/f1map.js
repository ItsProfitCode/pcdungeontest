// f1map.js — Map Dunia "F1 GRAND PRIX MUSEUM": pameran 6 tim F1 (Ferrari, Mercedes, Red Bull, McLaren, Aston Martin, Alpine) + F1 Temple Run menabrak Pac-Man!
import * as THREE from 'three';
import { RARITIES, generateEquipment, formatNum } from './items.js';
import { canvasTexture, makeCanvas, makeLabelSprite, roundRect, addSurfaceGrain, makeBumpFromCanvas, brushedMetalTexture } from './world.js';
import { disposeTree } from './player.js';

export const F1_TEAMS = [
  { id: 'ferrari', name: 'Scuderia Ferrari', short: 'FERRARI', num: '16', chassis: 'SF-24', primary: 0xdc0000, accent: 0xffdf00, rim: 0xffdf00, css: '#dc0000', speed: '355 km/j' },
  { id: 'mercedes', name: 'Mercedes-AMG Petronas', short: 'MERCEDES', num: '44', chassis: 'W15 EQ', primary: 0xc2ccd4, accent: 0x00d2be, rim: 0x00d2be, css: '#00d2be', speed: '352 km/j' },
  { id: 'redbull', name: 'Oracle Red Bull Racing', short: 'RED BULL', num: '1', chassis: 'RB20', primary: 0x16244f, accent: 0xff1e2e, rim: 0xffd200, css: '#ff1e2e', speed: '358 km/j' },
  { id: 'mclaren', name: 'McLaren F1 Team', short: 'McLAREN', num: '4', chassis: 'MCL38', primary: 0xff8000, accent: 0x181c22, rim: 0xff8000, css: '#ff8000', speed: '354 km/j' },
  { id: 'aston', name: 'Aston Martin Aramco', short: 'ASTON MARTIN', num: '14', chassis: 'AMR24', primary: 0x00594f, accent: 0xcedc00, rim: 0xcedc00, css: '#00a884', speed: '349 km/j' },
  { id: 'alpine', name: 'BWT Alpine F1 Team', short: 'ALPINE', num: '10', chassis: 'A524', primary: 0x005aff, accent: 0xff4da6, rim: 0xff4da6, css: '#0070ff', speed: '348 km/j' }
];

const LANES = [-4.2, 0, 4.2];

// ===================== TEKSTUR REALISTIS MUSEUM & SIRKUIT F1 =====================
function museumFloorTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#181c24';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 64) {
      for (let x = 0; x < W; x += 64) {
        const alt = ((x + y) / 64) % 2 === 0;
        const gr = g.createLinearGradient(x, y, x + 64, y + 64);
        gr.addColorStop(0, alt ? '#2b313d' : '#1e232d');
        gr.addColorStop(1, alt ? '#212630' : '#161a22');
        g.fillStyle = gr;
        g.fillRect(x + 1, y + 1, 62, 62);
        g.strokeStyle = 'rgba(255,255,255,0.08)';
        g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, 62, 62);
      }
    }
    addSurfaceGrain(g, W, H, 14, 951);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function f1TrackTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    // Aspal sirkuit Grand Prix hitam pekat + kerikil halus + 3 jalur + kerb merah-putih FIA
    g.fillStyle = '#1d2026';
    g.fillRect(0, 0, W, H);

    // Kerb balap merah-putih kiri & kanan
    for (let y = 0; y < H; y += 64) {
      g.fillStyle = (y / 64) % 2 === 0 ? '#dc1414' : '#f5f5f5';
      g.fillRect(0, y, 36, 64);
      g.fillRect(W - 36, y, 36, 64);
    }
    // Garis tepi lintasan putih tajam
    g.fillStyle = '#ffffff';
    g.fillRect(38, 0, 8, H);
    g.fillRect(W - 46, 0, 8, H);

    // Pemisah 3 jalur putus-putus (lane -1, 0, +1)
    g.fillStyle = 'rgba(255, 255, 255, 0.72)';
    const l1 = Math.round(W * 0.355);
    const l2 = Math.round(W * 0.645);
    for (let y = 12; y < H; y += 84) {
      g.fillRect(l1 - 3, y, 6, 44);
      g.fillRect(l2 - 3, y, 6, 44);
    }

    // Bekas ban racing gelap halus di tengah tiap jalur
    g.fillStyle = 'rgba(8, 10, 12, 0.25)';
    for (const cx of [W * 0.21, W * 0.5, W * 0.79]) {
      g.fillRect(cx - 22, 0, 12, H);
      g.fillRect(cx + 10, 0, 12, H);
    }

    addSurfaceGrain(g, W, H, 22, 952);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

function checkeredTexture() {
  const c = makeCanvas(256, 256, (g, W, H) => {
    const s = 32;
    for (let y = 0; y < H; y += s) {
      for (let x = 0; x < W; x += s) {
        g.fillStyle = ((x / s + y / s) % 2 === 0) ? '#f6f7f9' : '#12151a';
        g.fillRect(x, y, s, s);
      }
    }
    addSurfaceGrain(g, W, H, 10, 953);
  });
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function f1SkyTexture() {
  const c = makeCanvas(512, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0.0, '#0a162e');
    gr.addColorStop(0.35, '#183666');
    gr.addColorStop(0.62, '#5a6e99');
    gr.addColorStop(0.8, '#ffae66');
    gr.addColorStop(1.0, '#1e2430');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    const sun = g.createRadialGradient(W * 0.5, H * 0.72, 10, W * 0.5, H * 0.72, 110);
    sun.addColorStop(0, 'rgba(255,244,210,0.95)');
    sun.addColorStop(0.45, 'rgba(255,158,82,0.45)');
    sun.addColorStop(1, 'rgba(255,120,60,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H);
  });
  return canvasTexture(c);
}

function makeTeamBannerTex(team) {
  const c = makeCanvas(512, 320, (g, W, H) => {
    g.fillStyle = '#11151d';
    g.fillRect(0, 0, W, H);
    g.fillStyle = team.css;
    g.fillRect(0, 0, W, 24);
    g.fillRect(0, H - 16, W, 16);
    g.strokeStyle = team.css;
    g.lineWidth = 8;
    roundRect(g, 8, 8, W - 16, H - 16, 14);
    g.stroke();

    g.fillStyle = '#ffffff';
    g.font = '900 44px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(team.short, W / 2, 82);

    g.fillStyle = team.css;
    g.font = '900 84px "Segoe UI", Arial, sans-serif';
    g.fillText('#' + team.num, W / 2, 165);

    g.fillStyle = '#dbe4ee';
    g.font = '800 26px "Segoe UI", Arial, sans-serif';
    g.fillText(`${team.name}`, W / 2, 232);
    g.fillStyle = '#ffdf6b';
    g.font = '700 22px "Segoe UI", Arial, sans-serif';
    g.fillText(`Sasis: ${team.chassis}  \u2022  Top Speed: ${team.speed}`, W / 2, 274);
  });
  return canvasTexture(c);
}

// ===================== MODEL MOBIL FORMULA 1 3D DETAIL =====================
export function createF1CarMesh(team) {
  const g = new THREE.Group();
  const mBody = new THREE.MeshStandardMaterial({ color: team.primary, roughness: 0.22, metalness: 0.58 });
  const mAcc = new THREE.MeshStandardMaterial({ color: team.accent, emissive: team.accent, emissiveIntensity: 0.22, roughness: 0.28, metalness: 0.45 });
  const mCarbon = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.42, metalness: 0.55 });
  const mTire = new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.85, metalness: 0.08 });
  const mRim = new THREE.MeshStandardMaterial({ color: team.rim, emissive: team.rim, emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.65 });
  const mHelmet = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.2, metalness: 0.3 });
  const mVisor = new THREE.MeshStandardMaterial({ color: 0x0b1624, roughness: 0.1, metalness: 0.9 });

  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };

  // Floor karbon diffuser bawah
  box(1.75, 0.12, 4.4, mCarbon, 0, 0.24, 0.1);
  // Monokok utama memanjang ke depan (-Z)
  box(0.86, 0.52, 3.2, mBody, 0, 0.52, 0.1);
  // Hidung runcing F1 (nosecone menghadap -Z)
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.4, 2.0, 12), mBody);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1.0, 1.0, 0.62);
  nose.position.set(0, 0.46, -2.15);
  nose.castShadow = true;
  g.add(nose);
  // Strip aksen tim di hidung & bodi
  box(0.24, 0.08, 3.6, mAcc, 0, 0.79, -0.6);

  // Sayap depan lebar (Front Wing) + endplates
  box(2.35, 0.1, 0.56, mCarbon, 0, 0.24, -2.95);
  box(2.28, 0.06, 0.24, mAcc, 0, 0.31, -2.8);
  box(0.08, 0.34, 0.62, mBody, -1.16, 0.36, -2.92);
  box(0.08, 0.34, 0.62, mBody, 1.16, 0.36, -2.92);

  // Sidepod aerodinamis kiri & kanan + lubang intake
  for (const sx of [-0.72, 0.72]) {
    box(0.62, 0.44, 1.95, mBody, sx, 0.48, 0.45);
    box(0.66, 0.1, 1.85, mAcc, sx, 0.66, 0.45);
    box(0.46, 0.28, 0.12, mCarbon, sx, 0.5, -0.52);
  }

  // Kokpit, Helm Pembalap, & Halo Titanium!
  box(0.66, 0.22, 0.95, mCarbon, 0, 0.76, -0.1);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), mHelmet);
  helmet.position.set(0, 0.98, 0.05);
  g.add(helmet);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.1, 16, 1, true, -0.9, 1.8), mVisor);
  visor.position.set(0, 0.99, 0.05);
  visor.rotation.y = Math.PI;
  g.add(visor);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.042, 8, 20, Math.PI * 1.2), mCarbon);
  halo.rotation.x = Math.PI / 2 - 0.15;
  halo.rotation.z = -Math.PI * 0.1;
  halo.position.set(0, 1.05, -0.15);
  g.add(halo);
  const haloPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.38, 8), mCarbon);
  haloPost.position.set(0, 0.9, -0.54);
  haloPost.rotation.x = -0.35;
  g.add(haloPost);

  // Airbox atas mesin & Sirip Hiu (Shark Fin)
  box(0.44, 0.48, 1.45, mBody, 0, 1.02, 1.05);
  box(0.08, 0.42, 1.25, mAcc, 0, 1.18, 1.55);

  // Sayap Belakang DRS (Rear Wing) + Lampu Hujan Merah FIA
  box(0.1, 0.78, 0.45, mCarbon, -0.78, 0.88, 2.25);
  box(0.1, 0.78, 0.45, mCarbon, 0.78, 0.88, 2.25);
  box(1.66, 0.1, 0.5, mBody, 0, 1.22, 2.25);
  box(1.64, 0.08, 0.28, mAcc, 0, 1.33, 2.38);
  const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.1), new THREE.MeshBasicMaterial({ color: 0xff1e1e }));
  rainLight.position.set(0, 0.45, 2.38);
  g.add(rainLight);

  // Api knalpot turbo (menyala saat Nitro di Temple Run!)
  const exhaustMat = new THREE.MeshBasicMaterial({
    color: 0xff6a1a,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const exhaustFlame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.6, 10), exhaustMat);
  exhaustFlame.rotation.x = Math.PI / 2;
  exhaustFlame.position.set(0, 0.46, 3.15);
  exhaustFlame.visible = false;
  g.add(exhaustFlame);

  // 4 Roda Slick F1 Pirelli + Pelek Berwarna Tim
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.46, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.TorusGeometry(0.24, 0.045, 8, 16);
  rimGeo.rotateY(Math.PI / 2);
  const wCoords = [
    [-1.12, 0.42, -1.85], [1.12, 0.42, -1.85],
    [-1.16, 0.45, 1.55], [1.16, 0.45, 1.55]
  ];
  for (const [wx, wy, wz] of wCoords) {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(tireGeo, mTire);
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(rimGeo, mRim);
    rim.position.x = wx < 0 ? -0.22 : 0.22;
    wg.add(rim);
    g.add(wg);
    wheels.push(wg);
  }

  return { group: g, wheels, exhaustFlame, rainLight };
}

// ===================== MODEL OBJEK PAC-MAN UNTUK DITABRAK DI TEMPLE RUN =====================
let PAC_GEO = null;
function getPacGeo() {
  if (PAC_GEO) return PAC_GEO;
  PAC_GEO = {
    top: new THREE.SphereGeometry(0.95, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    bot: new THREE.SphereGeometry(0.95, 22, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    cap: new THREE.CircleGeometry(0.94, 22),
    eye: new THREE.SphereGeometry(0.14, 10, 8),
    pupil: new THREE.SphereGeometry(0.07, 8, 6),
    ring: new THREE.TorusGeometry(1.15, 0.06, 8, 24)
  };
  return PAC_GEO;
}

function createSmashPacMan(tier) {
  // tier: 'yellow' | 'cyan' | 'gold'
  const G = getPacGeo();
  const g = new THREE.Group();
  const color = tier === 'gold' ? 0xffbf1a : tier === 'cyan' ? 0x00f0ff : 0xffe033;
  const sc = tier === 'gold' ? 1.32 : tier === 'cyan' ? 1.05 : 0.96;

  const mainMat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: tier === 'gold' ? 0.55 : 0.25,
    roughness: 0.26,
    metalness: tier === 'gold' ? 0.55 : 0.15
  });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x160408, side: THREE.DoubleSide });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupMat = new THREE.MeshBasicMaterial({ color: 0x101216 });

  const topJaw = new THREE.Group();
  const topDome = new THREE.Mesh(G.top, mainMat);
  const topCap = new THREE.Mesh(G.cap, mouthMat);
  topCap.rotation.x = Math.PI / 2;
  topJaw.add(topDome, topCap);
  for (const sx of [-0.36, 0.36]) {
    const eye = new THREE.Mesh(G.eye, eyeMat);
    eye.position.set(sx, 0.52, 0.68);
    topJaw.add(eye);
    const pup = new THREE.Mesh(G.pupil, pupMat);
    pup.position.set(sx, 0.52, 0.78);
    topJaw.add(pup);
  }
  g.add(topJaw);

  const botJaw = new THREE.Group();
  const botDome = new THREE.Mesh(G.bot, mainMat);
  const botCap = new THREE.Mesh(G.cap, mouthMat);
  botCap.rotation.x = -Math.PI / 2;
  botJaw.add(botDome, botCap);
  g.add(botJaw);

  const halo = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 }));
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.82;
  g.add(halo);

  g.scale.setScalar(sc);
  return { group: g, topJaw, botJaw, tier, color };
}

// ===================== DUNIA F1 GRAND PRIX MUSEUM + F1 TEMPLE RUN =====================
export class F1MuseumWorld {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'f1_museum';
    this.colliders = [];
    this.interactables = [];
    this.exhibits = [];
    this.trackProps = [];
    this.pacTargets = [];
    this.time = 0;

    this.selectedTeamIdx = 0;  // Default P1: Scuderia Ferrari!
    this.selectedTeamIdx2 = 1; // Default P2: Mercedes-AMG Petronas!
    this.running = false;      // true saat sedang main F1 Temple Run!
    this.laneIdx = 1;          // 0 (kiri -4.2), 1 (tengah 0), 2 (kanan +4.2)
    this.carX = 0;
    this.carY = 0;
    this.carVy = 0;
    this.carZOff = 0;
    this.carSpeed = 30;
    this.nitro = false;
    // State Mobil F1 Player 2 (Co-Op Split Screen!)
    this.laneIdx2 = 2;
    this.carX2 = LANES[2];
    this.carY2 = 0;
    this.carVy2 = 0;
    this.carZOff2 = 0;
    this.nitro2 = false;
    this.laneCd2 = 0;
    this.driveCar2 = null;
    this.p1CarTag = null;
    this.p2CarTag = null;

    this.smashed = 0;
    this.smashedP1 = 0;
    this.smashedP2 = 0;
    this.combo = 0;
    this.score = 0;
    this.runCuda = 0;
    this.runScrap = 0;
    this.spawnTimer = 0;
    this.laneCd = 0;
    this.driveCar = null;
    this.gateLbl = null;

    this.spawn = new THREE.Vector3(0, 0, 22);
    this.spawnYaw = Math.PI;
    this.bgColor = new THREE.Color(0x162440);
    this.fog = new THREE.Fog(0x1e2c44, 65, 260);

    this._buildMaterials();
    this._buildSkyAndLights();
    this._buildMuseumHall();
    this._buildTeamExhibits();
    this._buildTempleRunTrack();
    this._buildReturnPortal();
    this._rebuildDriveCar();
    this._rebuildDriveCar2();
  }

  _buildMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const floor = museumFloorTexture();
    floor.map.repeat.set(16, 16); floor.map.anisotropy = anis;
    floor.bump.repeat.set(16, 16); floor.bump.anisotropy = anis;

    const track = f1TrackTexture();
    track.map.repeat.set(1, 22); track.map.anisotropy = anis;
    track.bump.repeat.set(1, 22); track.bump.anisotropy = anis;
    this.trackMap = track.map;
    this.trackBump = track.bump;

    const metal = brushedMetalTexture('#adb7c2', '#707b87', 960);
    metal.map.repeat.set(2, 2); metal.map.anisotropy = anis;
    const dark = brushedMetalTexture('#242934', '#13161d', 961);
    dark.map.repeat.set(2, 2); dark.map.anisotropy = anis;

    this.mats = {
      floor: new THREE.MeshStandardMaterial({ map: floor.map, bumpMap: floor.bump, bumpScale: 0.05, roughness: 0.25, metalness: 0.35 }),
      track: new THREE.MeshStandardMaterial({ map: track.map, bumpMap: track.bump, bumpScale: 0.08, roughness: 0.65, metalness: 0.15 }),
      checker: new THREE.MeshStandardMaterial({ map: checkeredTexture(), roughness: 0.4 }),
      metal: new THREE.MeshStandardMaterial({ map: metal.map, bumpMap: metal.bump, bumpScale: 0.03, roughness: 0.28, metalness: 0.72 }),
      dark: new THREE.MeshStandardMaterial({ map: dark.map, bumpMap: dark.bump, bumpScale: 0.04, roughness: 0.45, metalness: 0.55 }),
      red: new THREE.MeshStandardMaterial({ color: 0xdc0000, emissive: 0x990000, emissiveIntensity: 0.45, roughness: 0.3 }),
      teal: new THREE.MeshStandardMaterial({ color: 0x00d2be, emissive: 0x00a896, emissiveIntensity: 0.5, roughness: 0.3 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xaa7700, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.75 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.35 })
    };
  }

  _buildSkyAndLights() {
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(290, 28, 18),
      new THREE.MeshBasicMaterial({ map: f1SkyTexture(), side: THREE.BackSide, fog: false })
    );
    this.group.add(this.skyDome);

    this.group.add(new THREE.HemisphereLight(0xeef6ff, 0x262e3d, 1.05));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.6);
    sun.position.set(28, 42, 24);
    this.group.add(sun);

    for (const [lx, lz, col] of [[-14, 6, 0xdc0000], [14, 6, 0x00d2be], [0, -14, 0xffd23f]]) {
      const pl = new THREE.PointLight(col, 16, 38, 1.4);
      pl.position.set(lx, 9, lz);
      this.group.add(pl);
    }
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

  _buildMuseumHall() {
    const m = this.mats;
    // Aula Museum F1 Megah (76x64 m, z = -18..+44)
    const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(76, 64), m.floor);
    hallFloor.rotation.x = -Math.PI / 2;
    hallFloor.position.set(0, 0, 13);
    hallFloor.receiveShadow = true;
    this.group.add(hallFloor);

    // Karpet kotak-kotak garis start-finish di tengah museum
    const carpet = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 42), m.checker);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.02, 5);
    this.group.add(carpet);

    // Dinding galeri kanan, kiri, belakang + lengkungan atap kaca museum
    this._box(1.5, 11, 64, m.dark, -37.5, 5.5, 13, true);
    this._box(1.5, 11, 64, m.dark, 37.5, 5.5, 13, true);
    this._box(76, 11, 1.5, m.dark, 0, 5.5, 44.5, true);
    // Dinding depan kiri/kanan dengan bukaan lebar menuju lintasan F1 Temple Run!
    this._box(29, 11, 1.5, m.dark, -23.5, 5.5, -18.5, true);
    this._box(29, 11, 1.5, m.dark, 23.5, 5.5, -18.5, true);

    // Garis lampu LED merah Ferrari & pirus Mercedes sepanjang dinding museum
    this._box(0.25, 0.35, 62, m.red, -36.6, 8.8, 13);
    this._box(0.25, 0.35, 62, m.teal, 36.6, 8.8, 13);

    // Balok lengkung atap galeri megah
    for (let z = -14; z <= 36; z += 12.5) {
      this._box(75, 0.7, 0.9, m.metal, 0, 11.4, z);
    }

    // Papan Judul Besar Museum F1 di atas gerbang start
    const titleTex = canvasTexture(makeCanvas(1024, 256, (g, W, H) => {
      g.fillStyle = '#0e1118'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#dc0000'; g.fillRect(0, 0, W, 20);
      g.fillStyle = '#00d2be'; g.fillRect(0, H - 20, W, 20);
      g.fillStyle = '#ffffff'; g.font = '900 72px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('F1 GRAND PRIX MUSEUM', W / 2, 100);
      g.fillStyle = '#ffdf6b'; g.font = '800 34px "Segoe UI", Arial, sans-serif';
      g.fillText('FERRARI \u2022 MERCEDES \u2022 RED BULL \u2022 McLAREN \u2022 ASTON MARTIN \u2022 ALPINE', W / 2, 178);
    }));
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(24, 6), new THREE.MeshBasicMaterial({ map: titleTex }));
    banner.position.set(0, 10.2, -17.6);
    this.group.add(banner);
    this.museumBanner = banner;
  }

  _buildTeamExhibits() {
    const m = this.mats;
    // 6 Mobil F1 dipajang di 3 bay kiri & 3 bay kanan museum!
    const coords = [
      [-17, -4, Math.PI / 2],   // Ferrari
      [17, -4, -Math.PI / 2],   // Mercedes
      [-17, 10, Math.PI / 2],   // Red Bull
      [17, 10, -Math.PI / 2],   // McLaren
      [-17, 24, Math.PI / 2],   // Aston Martin
      [17, 24, -Math.PI / 2]    // Alpine
    ];

    F1_TEAMS.forEach((team, idx) => {
      const [px, pz, ry] = coords[idx];
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      this.group.add(g);

      const accentMat = new THREE.MeshStandardMaterial({ color: team.primary, emissive: team.primary, emissiveIntensity: 0.75 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.4, 0.36, 32), m.dark);
      base.position.y = 0.18;
      base.receiveShadow = true;
      g.add(base);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.1, 10, 36), accentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.36;
      g.add(ring);

      const turntable = new THREE.Group();
      turntable.position.y = 0.36;
      turntable.rotation.y = ry;
      g.add(turntable);
      const car = createF1CarMesh(team);
      turntable.add(car.group);

      // Papan info tim F1 besar di belakang podium
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 4.2),
        new THREE.MeshBasicMaterial({ map: makeTeamBannerTex(team) })
      );
      const wallDir = px < 0 ? -1 : 1;
      sign.position.set(wallDir * 6.2, 3.6, 0);
      sign.rotation.y = wallDir < 0 ? Math.PI / 2 : -Math.PI / 2;
      g.add(sign);

      const activeBadge = makeLabelSprite(['MOBIL P1'], { bg: '#76b900', accent: '#ffffff', titleColor: '#ffffff', lineHeight: 0.34 });
      activeBadge.position.set(0, 3.4, 0);
      activeBadge.visible = idx === this.selectedTeamIdx;
      g.add(activeBadge);

      const p2Badge = makeLabelSprite(['MOBIL P2'], { bg: '#0284c7', accent: '#ffffff', titleColor: '#ffffff', lineHeight: 0.34 });
      p2Badge.position.set(0, 4.15, 0);
      p2Badge.visible = !!(this.game.coop && this.game.coop.active && idx === this.selectedTeamIdx2);
      g.add(p2Badge);

      this.colliders.push(new THREE.Box3(new THREE.Vector3(px - 3.6, 0, pz - 3.6), new THREE.Vector3(px + 3.6, 2.2, pz + 3.6)));
      this.exhibits.push({ idx, team, turntable, activeBadge, p2Badge, accentMat });

      this.interactables.push({
        id: 'f1-team-' + team.id,
        teamIdx: idx,
        team,
        pos: new THREE.Vector3(px - wallDir * 4.8, 0, pz),
        radius: 3.4,
        label: () => (this.selectedTeamIdx === idx ? `${team.name} sudah terpilih untuk balapan!` : `[E] Pilih Mobil F1: ${team.name} (#${team.num})`),
        action: () => {
          this.selectedTeamIdx = idx;
          this._rebuildDriveCar();
          this.exhibits.forEach((ex) => { ex.activeBadge.visible = ex.idx === idx; });
          this.game.audio.roleSelect();
          this.game.ui.popup({
            kicker: 'MOBIL F1 P1 DIPILIH',
            title: team.name,
            sub: `Sasis ${team.chassis} \u2022 Siap dipakai di F1 Temple Run!`,
            color: team.css
          });
        }
      });
    });
  }

  _buildTempleRunTrack() {
    const m = this.mats;
    // Lintasan Sirkuit F1 Temple Run 3 Jalur (panjang 260 m ke utara, seamless endless scroll!)
    const track = new THREE.Mesh(new THREE.PlaneGeometry(16.5, 260), m.track);
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0.03, -148);
    track.receiveShadow = true;
    this.group.add(track);

    // Rumput hijau sirkuit kiri & kanan lintasan
    const turfMat = new THREE.MeshStandardMaterial({ color: 0x2e5e2d, roughness: 0.9 });
    for (const sx of [-48, 48]) {
      const turf = new THREE.Mesh(new THREE.PlaneGeometry(80, 260), turfMat);
      turf.rotation.x = -Math.PI / 2;
      turf.position.set(sx, -0.02, -148);
      this.group.add(turf);
    }

    // Pembatas lintasan (barrier wall)
    this._box(0.8, 1.2, 260, m.white, -8.8, 0.6, -148);
    this._box(0.8, 1.2, 260, m.white, 8.8, 0.6, -148);

    // 10 Gerbang Checkered & Lampu Sirkuit + Tribun yang meluncur mundur saat balapan Temple Run!
    for (let i = 0; i < 10; i++) {
      const z = -26 - i * 24;
      const prop = new THREE.Group();
      prop.position.set(0, 0, z);
      this.group.add(prop);

      // Tiang lampu & lengkungan kotak-kotak di atas sirkuit
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.6, 0.65), m.dark);
      pL.position.set(-9.2, 3.8, 0);
      prop.add(pL);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 7.6, 0.65), m.dark);
      pR.position.set(9.2, 3.8, 0);
      prop.add(pR);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(19.2, 1.15, 0.8), i % 2 === 0 ? m.checker : m.red);
      topBar.position.set(0, 7.6, 0);
      prop.add(topBar);
      // Tribun penonton di sisi lintasan
      for (const sx of [-16.5, 16.5]) {
        const stand = new THREE.Mesh(new THREE.BoxGeometry(6.5, 5.2, 16), m.dark);
        stand.position.set(sx, 2.6, 0);
        prop.add(stand);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.35, 16.2), sx < 0 ? m.red : m.teal);
        strip.position.set(sx, 5.3, 0);
        prop.add(strip);
      }
      this.trackProps.push(prop);
    }

    // Gerbang Start F1 Temple Run tepat di ujung utara aula museum (0, 0, -17)
    const gateLbl = makeLabelSprite(['F1 TEMPLE RUN ARENA', 'Tabrak Pac-Man pakai Mobil F1!', '[E] Mulai Balapan'], {
      accent: '#dc0000',
      titleColor: '#dc0000',
      lineHeight: 0.44
    });
    gateLbl.position.set(0, 5.4, -17.2);
    this.group.add(gateLbl);
    this.gateLbl = gateLbl;

    // Pembatas tak terlihat saat belum mulai balapan agar pemain tidak jalan kaki jauh ke lintasan
    this.gateBlocker = new THREE.Box3(new THREE.Vector3(-9, 0, -20.5), new THREE.Vector3(9, 8, -18.5));
    this.colliders.push(this.gateBlocker);

    this.interactables.push({
      id: 'f1-start-run',
      pos: new THREE.Vector3(0, 0, -15.5),
      radius: 4.5,
      label: () => {
        const coopOn = !!(this.game.coop && this.game.coop.active);
        return coopOn
          ? `[E] Mulai F1 Co-Op 2P (${F1_TEAMS[this.selectedTeamIdx].short} & ${F1_TEAMS[this.selectedTeamIdx2].short})!`
          : `[E] Mulai F1 Temple Run (${F1_TEAMS[this.selectedTeamIdx].short}) — Tabrak Pac-Man!`;
      },
      action: () => this.startF1Run()
    });
  }

  _buildReturnPortal() {
    const m = this.mats;
    const px = 0;
    const pz = 35;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    this.group.add(g);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.35, 24), m.dark);
    base.position.y = 0.175;
    g.add(base);
    this.returnRingA = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.14, 10, 36), m.red);
    this.returnRingA.position.y = 2.8;
    g.add(this.returnRingA);
    this.returnRingB = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.1, 10, 36), m.teal);
    this.returnRingB.position.y = 2.8;
    g.add(this.returnRingB);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.75, 28),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    disc.position.y = 2.8;
    g.add(disc);
    const lbl = makeLabelSprite(['PORTAL KEMBALI', 'Tsushima Hub'], { accent: '#dc0000', titleColor: '#dc0000', lineHeight: 0.45 });
    lbl.position.set(0, 5.6, 0);
    g.add(lbl);

    this.interactables.push({
      id: 'f1-return',
      pos: new THREE.Vector3(px, 0, pz - 1.8),
      radius: 3.8,
      label: () => '[E] Kembali ke Tsushima Hub',
      action: () => this.game.exitF1Museum()
    });
  }

  _rebuildDriveCar() {
    if (this.driveCar) {
      this.group.remove(this.driveCar.group);
      disposeTree(this.driveCar.group);
    }
    this.driveCar = createF1CarMesh(F1_TEAMS[this.selectedTeamIdx]);
    this.p1CarTag = makeLabelSprite(['P1'], { bg: '#76b900', accent: '#ffffff', titleColor: '#ffffff', lineHeight: 0.34 });
    this.p1CarTag.position.set(0, 2.25, 0);
    this.p1CarTag.visible = !!(this.game.coop && this.game.coop.active);
    this.driveCar.group.add(this.p1CarTag);
    this.driveCar.group.position.set(0, 0, -24);
    this.driveCar.group.visible = this.running;
    this.group.add(this.driveCar.group);
  }

  _rebuildDriveCar2() {
    if (this.driveCar2) {
      this.group.remove(this.driveCar2.group);
      disposeTree(this.driveCar2.group);
    }
    this.driveCar2 = createF1CarMesh(F1_TEAMS[this.selectedTeamIdx2]);
    this.p2CarTag = makeLabelSprite(['P2'], { bg: '#0284c7', accent: '#ffffff', titleColor: '#ffffff', lineHeight: 0.34 });
    this.p2CarTag.position.set(0, 2.25, 0);
    this.driveCar2.group.add(this.p2CarTag);
    this.driveCar2.group.position.set(LANES[2], 0, -24);
    this.driveCar2.group.visible = !!(this.running && this.game.coop && this.game.coop.active);
    this.group.add(this.driveCar2.group);
  }

  selectTeamP2(idx) {
    const team = F1_TEAMS[idx];
    if (!team) return;
    this.selectedTeamIdx2 = idx;
    this._rebuildDriveCar2();
    this.exhibits.forEach((ex) => {
      if (ex.p2Badge) ex.p2Badge.visible = !!(this.game.coop && this.game.coop.active && ex.idx === idx);
    });
    this.game.audio.roleSelect();
    this.game.ui.toast(`Player 2 memilih Mobil F1: ${team.name} (#${team.num})!`, 2600);
  }

  startF1Run() {
    if (this.running) return;
    const coopOn = !!(this.game.coop && this.game.coop.active);
    this.running = true;
    this.laneIdx = coopOn ? 0 : 1;
    this.carX = LANES[this.laneIdx];
    this.carY = 0;
    this.carVy = 0;
    this.carZOff = 0;
    this.carSpeed = 30;
    this.nitro = false;

    this.laneIdx2 = 2;
    this.carX2 = LANES[2];
    this.carY2 = 0;
    this.carVy2 = 0;
    this.carZOff2 = 0;
    this.nitro2 = false;
    this.laneCd2 = 0;

    this.smashed = 0;
    this.smashedP1 = 0;
    this.smashedP2 = 0;
    this.combo = 0;
    this.score = 0;
    this.runCuda = 0;
    this.runScrap = 0;
    this.spawnTimer = 0.2;
    this.laneCd = 0;
    this._clearPacTargets();

    // Sembunyikan papan gerbang "[E] Mulai Balapan", banner museum, & prompt agar tidak menghalangi kamera balap!
    if (this.gateLbl) this.gateLbl.visible = false;
    if (this.museumBanner) this.museumBanner.visible = false;
    this.game.ui.setPrompt(null);
    this.game.ui.setP2Prompt(null);

    if (this.p1CarTag) this.p1CarTag.visible = coopOn;
    this.driveCar.group.visible = true;
    this.driveCar.group.position.set(this.carX, 0, -24);
    this.driveCar.group.rotation.set(0, 0, 0);
    this.game.player.root.visible = false;
    this.game.player.blob.visible = false;

    if (this.driveCar2) {
      this.driveCar2.group.visible = coopOn;
      this.driveCar2.group.position.set(this.carX2, 0, -24);
      this.driveCar2.group.rotation.set(0, 0, 0);
    }
    if (coopOn && this.game.player2) {
      this.game.player2.root.visible = false;
      this.game.player2.blob.visible = false;
    }

    this.game.audio.powerOn();
    const team = F1_TEAMS[this.selectedTeamIdx];
    const team2 = F1_TEAMS[this.selectedTeamIdx2];
    this.game.ui.popup({
      kicker: coopOn ? 'F1 CO-OP 2P DIMULAI!' : 'F1 TEMPLE RUN DIMULAI!',
      title: coopOn ? `${team.short} vs ${team2.short}` : `${team.short} #${team.num}`,
      sub: coopOn
        ? 'P1: A/D Jalur • Spasi Lompat • Shift Nitro  |  P2: ←/→ Jalur • R-Shift Lompat • ↑/; Nitro!'
        : 'A/D Pindah Jalur \u2022 Spasi Lompat \u2022 Shift Nitro \u2022 TABRAK PAC-MAN!',
      color: team.css
    });
    this._updateRunObjective();
  }

  stopF1Run() {
    if (!this.running) return;
    const coopOn = !!(this.game.coop && this.game.coop.active);
    this.running = false;
    this._clearPacTargets();
    if (this.gateLbl) this.gateLbl.visible = true;
    if (this.museumBanner) this.museumBanner.visible = true;
    if (this.driveCar) this.driveCar.group.visible = false;
    if (this.driveCar2) this.driveCar2.group.visible = false;
    this.game.player.root.visible = !this.game.camRig.firstPerson;
    this.game.player.blob.visible = !this.game.camRig.firstPerson;
    this.game.player.reset(new THREE.Vector3(coopOn ? -1.5 : 0, 0, -13.5), Math.PI);
    this.game.camRig.snapBehind(Math.PI, 0.22);
    if (this.game.camera) {
      this.game.camera.fov = this.game.camRig.fovBase;
      this.game.camera.updateProjectionMatrix();
    }
    if (coopOn && this.game.player2 && this.game.camRig2) {
      this.game.player2.root.visible = !this.game.camRig2.firstPerson;
      this.game.player2.blob.visible = !this.game.camRig2.firstPerson;
      this.game.player2.reset(new THREE.Vector3(1.5, 0, -13.5), Math.PI);
      this.game.camRig2.snapBehind(Math.PI, 0.22);
      if (this.game.camera2) {
        this.game.camera2.fov = this.game.camRig2.fovBase;
        this.game.camera2.updateProjectionMatrix();
      }
    }
    this.game.audio.victory();
    const scoreBreakdown = coopOn ? ` (P1: ${this.smashedP1} • P2: ${this.smashedP2})` : '';
    this.game.ui.popup({
      kicker: 'F1 TEMPLE RUN SELESAI!',
      title: `${this.smashed} Pac-Man Ditabrak!`,
      sub: `+${formatNum(this.runCuda)} CUDA & +${formatNum(this.runScrap)} Scrap${scoreBreakdown}`,
      color: F1_TEAMS[this.selectedTeamIdx].css,
      big: true
    });
    this.game.ui.setObjective('F1 GRAND PRIX MUSEUM — Pilih mobil tim F1 atau tekan E di Gerbang Start untuk balapan lagi!');
  }

  _clearPacTargets() {
    for (const p of this.pacTargets) {
      this.group.remove(p.mesh.group);
      disposeTree(p.mesh.group);
    }
    this.pacTargets.length = 0;
  }

  _spawnPacWave() {
    // Spawn 1-2 (atau 2-3 saat Co-Op 2P) objek Pac-Man di 3 jalur untuk ditabrak mobil F1!
    const coopOn = !!(this.game.coop && this.game.coop.active);
    const count = coopOn ? (Math.random() < 0.35 ? 3 : 2) : (Math.random() < 0.42 ? 2 : 1);
    const usedLanes = new Set();
    for (let i = 0; i < count; i++) {
      let lane = Math.floor(Math.random() * 3);
      while (usedLanes.has(lane)) lane = (lane + 1) % 3;
      usedLanes.add(lane);

      const r = Math.random();
      const tier = r < 0.14 ? 'gold' : r < 0.38 ? 'cyan' : 'yellow';
      const air = tier === 'gold' && Math.random() < 0.45;
      const mesh = createSmashPacMan(tier);
      const x = LANES[lane];
      const y = air ? 2.9 : 1.05;
      const z = -195 - i * 10;
      mesh.group.position.set(x, y, z);
      this.group.add(mesh.group);
      this.pacTargets.push({ mesh, x, y, baseY: y, z, tier, air, phase: Math.random() * 6 });
    }
  }

  _updateRunObjective() {
    const team = F1_TEAMS[this.selectedTeamIdx];
    const coopOn = !!(this.game.coop && this.game.coop.active);
    if (coopOn) {
      const team2 = F1_TEAMS[this.selectedTeamIdx2];
      this.game.ui.setObjective(
        `F1 CO-OP (${team.short} & ${team2.short}) \u2022 P1: ${this.smashedP1} | P2: ${this.smashedP2} \u2022 Combo x${this.combo} \u2022 +${formatNum(this.runCuda)} CUDA  |  [E/P] Selesai`
      );
      return;
    }
    this.game.ui.setObjective(
      `F1 TEMPLE RUN (${team.short}) \u2022 Tabrak: ${this.smashed} Pac-Man \u2022 Combo x${this.combo} \u2022 +${formatNum(this.runCuda)} CUDA  |  [A/D] Jalur \u2022 [Spasi] Lompat \u2022 [Shift] Nitro \u2022 [E] Selesai`
    );
  }

  applyAtmosphere(scene) {
    scene.background = this.bgColor;
    scene.fog = this.fog;
  }

  getInteractable(p) {
    if (this.running) return null;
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

  _awardPacSmash(p, byP2, isNitro) {
    const gen = this.game.data.activeGen;
    const coopOn = !!(this.game.coop && this.game.coop.active);
    this.smashed++;
    if (byP2) this.smashedP2++;
    else this.smashedP1++;
    this.combo++;
    const mul = (isNitro ? 1.5 : 1.0) * (1 + Math.min(2.0, this.combo * 0.05));
    const baseC = p.tier === 'gold' ? 150 : p.tier === 'cyan' ? 60 : 35;
    const baseS = p.tier === 'gold' ? 60 : p.tier === 'cyan' ? 25 : 15;
    const gainC = Math.round(baseC * gen * mul);
    const gainS = Math.round(baseS * gen * mul);
    const pts = Math.round((p.tier === 'gold' ? 500 : p.tier === 'cyan' ? 200 : 100) * mul);
    this.runCuda += gainC;
    this.runScrap += gainS;
    this.score += pts;
    this.game.data.cuda += gainC;
    this.game.data.scrap += gainS;
    this.game.data.stats.kills++;

    const hitPos = new THREE.Vector3(p.x, p.y, p.z);
    this.game.combat.spawnBurst(hitPos, p.mesh.color, p.tier === 'gold' ? 28 : 16, 11, 0.95, 10);
    this.game.combat.spawnBurst(hitPos, 0xffffff, 8, 9, 0.7, 8);
    this.game.combat.spawnShockwave(new THREE.Vector3(p.x, 0.15, p.z), p.tier === 'gold' ? 5.0 : 3.2, p.mesh.color, 0.32);
    const tag = coopOn ? (byP2 ? 'P2 SMASH!' : 'P1 SMASH!') : 'SMASH!';
    this.game.combat.spawnDamageNumber(hitPos, `${tag} +${gainC} CUDA`, p.tier === 'gold' ? 'crit' : 'heal');
    this.game.audio.hit(p.tier === 'gold');
    if (p.tier === 'gold') this.game.audio.explosion();
    if (byP2) {
      if (this.game.camRig2) this.game.camRig2.shake(p.tier === 'gold' ? 0.45 : 0.22);
      if (this.game.input2) this.game.input2.rumble(p.tier === 'gold' ? 220 : 95, 0.5, p.tier === 'gold' ? 0.9 : 0.55);
    } else {
      this.game.camRig.shake(p.tier === 'gold' ? 0.45 : 0.22);
      this.game.input.rumble(p.tier === 'gold' ? 220 : 95, 0.5, p.tier === 'gold' ? 0.9 : 0.55);
    }

    // Milestone tiap 10 Pac-Man ditabrak!
    if (this.smashed % 10 === 0) {
      const bonus = 250 * gen;
      this.game.data.cuda += bonus;
      this.runCuda += bonus;
      this.game.audio.victory();
      if (this.game.data.inventory.length < 24) {
        const it = generateEquipment(gen, this.smashed >= 20 ? 'epic' : 'rare', this.game.data.nextItemId++);
        this.game.data.inventory.push(it);
        const r = RARITIES[it.rarity];
        this.game.ui.toast(`MILESTONE ${this.smashed} PAC-MAN! +${formatNum(bonus)} CUDA & ${r.name}: ${it.name}!`, 3200);
      } else {
        this.game.ui.toast(`MILESTONE ${this.smashed} PAC-MAN! Bonus +${formatNum(bonus)} CUDA!`, 2800);
      }
    }
  }

  update(dt, inp, camera, inp2 = null, camera2 = null) {
    this.time += dt;
    const t = this.time;

    if (this.returnRingA) {
      this.returnRingA.rotation.z += dt * 1.4;
      this.returnRingB.rotation.z -= dt * 2.0;
    }
    for (const ex of this.exhibits) {
      ex.turntable.rotation.y += dt * 0.45;
    }

    if (!this.running) return;

    const coopOn = !!(this.game.coop && this.game.coop.active && inp2 && this.driveCar2);

    // ===================== LOGIKA BALAPAN F1 TEMPLE RUN (SOLO & CO-OP 2P) =====================
    if (inp.wasPressed('KeyE') || inp.wasPressed('GamepadB') || (coopOn && inp2.wasPressed('KeyE'))) {
      this.stopF1Run();
      return;
    }

    // --- KONTROL MOBIL PLAYER 1 (LAYAR KIRI) ---
    if (this.laneCd > 0) this.laneCd -= dt;
    const goLeft = inp.wasPressed('KeyA') || (!coopOn && inp.wasPressed('ArrowLeft')) || (inp.gpMoveX < -0.55 && this.laneCd <= 0);
    const goRight = inp.wasPressed('KeyD') || (!coopOn && inp.wasPressed('ArrowRight')) || (inp.gpMoveX > 0.55 && this.laneCd <= 0);
    if (goLeft && this.laneIdx > 0) {
      this.laneIdx--;
      this.laneCd = 0.2;
      this.game.audio.click();
    } else if (goRight && this.laneIdx < 2) {
      this.laneIdx++;
      this.laneCd = 0.2;
      this.game.audio.click();
    }

    // F1 Jump P1 untuk menabrak Pac-Man Emas melayang!
    if ((inp.wasPressed('Space') || inp.gpJumpDown) && this.carY <= 0.02) {
      this.carVy = 14.5;
      this.game.audio.jump();
    }
    this.carVy -= 34 * dt;
    this.carY += this.carVy * dt;
    if (this.carY < 0) { this.carY = 0; this.carVy = 0; }

    this.nitro = inp.down('ShiftLeft') || (!coopOn && inp.down('ShiftRight')) || inp.down('KeyW') || inp.gpAttack || inp.gpSprint;

    // --- KONTROL MOBIL PLAYER 2 (LAYAR KANAN, CO-OP 2P!) ---
    if (coopOn) {
      if (this.laneCd2 > 0) this.laneCd2 -= dt;
      const goLeft2 = inp2.wasPressed('ArrowLeft') || (inp2.gpMoveX < -0.55 && this.laneCd2 <= 0);
      const goRight2 = inp2.wasPressed('ArrowRight') || (inp2.gpMoveX > 0.55 && this.laneCd2 <= 0);
      if (goLeft2 && this.laneIdx2 > 0) {
        this.laneIdx2--;
        this.laneCd2 = 0.2;
        this.game.audio.click();
      } else if (goRight2 && this.laneIdx2 < 2) {
        this.laneIdx2++;
        this.laneCd2 = 0.2;
        this.game.audio.click();
      }
      if ((inp2.wasPressed('Space') || inp2.gpJumpDown) && this.carY2 <= 0.02) {
        this.carVy2 = 14.5;
        this.game.audio.jump();
      }
      this.carVy2 -= 34 * dt;
      this.carY2 += this.carVy2 * dt;
      if (this.carY2 < 0) { this.carY2 = 0; this.carVy2 = 0; }
      this.nitro2 = inp2.down('KeyW') || inp2.down('ShiftLeft') || inp2.gpAttack || inp2.gpSprint;
    } else {
      this.nitro2 = false;
    }

    const baseSpeed = Math.min(56, 30 + this.smashed * 0.45);
    const anyNitro = this.nitro || this.nitro2;
    this.carSpeed = baseSpeed * (anyNitro ? 1.42 : 1.0);

    // Offset maju kecil saat 1 pemain menyalakan Nitro agar efek salip-menyalip terasa nyata!
    const targetZ1 = (coopOn && this.nitro && !this.nitro2) ? -2.4 : 0;
    const targetZ2 = (coopOn && this.nitro2 && !this.nitro) ? -2.4 : 0;
    this.carZOff += (targetZ1 - this.carZOff) * Math.min(1, dt * 6);
    this.carZOff2 += (targetZ2 - this.carZOff2) * Math.min(1, dt * 6);

    // Gerak mulus P1 antar 3 jalur + miring aerodinamis saat berbelok
    const targetX = LANES[this.laneIdx];
    const diffX = targetX - this.carX;
    this.carX += diffX * Math.min(1, dt * 15);

    const car = this.driveCar;
    const carZ = -24 + this.carZOff;
    car.group.position.set(this.carX, this.carY, carZ);
    if (this.game.player) this.game.player.pos.set(this.carX, this.carY, carZ);
    car.group.rotation.z = -diffX * 0.06;
    car.group.rotation.y = -diffX * 0.09;
    car.group.rotation.x = this.carY > 0.05 ? Math.min(0.22, this.carVy * 0.014) : 0;
    for (const w of car.wheels) w.rotation.x -= this.carSpeed * dt * 2.2;
    car.exhaustFlame.visible = this.nitro || this.carSpeed > 44;
    if (car.exhaustFlame.visible) {
      const fsc = 0.85 + Math.sin(t * 42) * 0.25;
      car.exhaustFlame.scale.set(fsc, this.nitro ? 1.45 * fsc : 0.8 * fsc, fsc);
      if (Math.random() < 0.65) {
        this.game.combat.spawnBurst(new THREE.Vector3(this.carX, this.carY + 0.45, carZ + 2.8), this.nitro ? 0x00f0ff : 0xff6a1a, 1, 3, 0.5, 2);
      }
    }

    // Gerak mulus P2 antar 3 jalur + animasi roda & api knalpot turbo
    const carZ2 = -24 + this.carZOff2;
    if (coopOn) {
      const targetX2 = LANES[this.laneIdx2];
      const diffX2 = targetX2 - this.carX2;
      this.carX2 += diffX2 * Math.min(1, dt * 15);
      const car2 = this.driveCar2;
      car2.group.visible = true;
      car2.group.position.set(this.carX2, this.carY2, carZ2);
      if (this.game.player2) this.game.player2.pos.set(this.carX2, this.carY2, carZ2);
      car2.group.rotation.z = -diffX2 * 0.06;
      car2.group.rotation.y = -diffX2 * 0.09;
      car2.group.rotation.x = this.carY2 > 0.05 ? Math.min(0.22, this.carVy2 * 0.014) : 0;
      for (const w of car2.wheels) w.rotation.x -= this.carSpeed * dt * 2.2;
      car2.exhaustFlame.visible = this.nitro2 || this.carSpeed > 44;
      if (car2.exhaustFlame.visible) {
        const fsc2 = 0.85 + Math.sin(t * 42 + 1.5) * 0.25;
        car2.exhaustFlame.scale.set(fsc2, this.nitro2 ? 1.45 * fsc2 : 0.8 * fsc2, fsc2);
        if (Math.random() < 0.65) {
          this.game.combat.spawnBurst(new THREE.Vector3(this.carX2, this.carY2 + 0.45, carZ2 + 2.8), this.nitro2 ? 0x38bdf8 : 0xff6a1a, 1, 3, 0.5, 2);
        }
      }
    }

    // Scroll aspal sirkuit & gerbang tribun secara endless!
    const distDelta = this.carSpeed * dt;
    this.trackMap.offset.y = (this.trackMap.offset.y + distDelta * 0.085) % 1;
    this.trackBump.offset.y = (this.trackBump.offset.y + distDelta * 0.085) % 1;
    for (const pr of this.trackProps) {
      pr.position.z += distDelta;
      if (pr.position.z > -16) pr.position.z -= 240;
    }

    // Spawn & animasikan objek Pac-Man yang bergerak menuju mobil F1 untuk ditabrak!
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this._spawnPacWave();
      this.spawnTimer = Math.max(0.36, (coopOn ? 0.8 : 0.92) - this.smashed * 0.012);
    }

    for (let i = this.pacTargets.length - 1; i >= 0; i--) {
      const p = this.pacTargets[i];
      p.z += distDelta;
      p.phase += dt * 11;
      const chomp = 0.08 + Math.abs(Math.sin(p.phase)) * 0.52;
      p.mesh.topJaw.rotation.x = -chomp;
      p.mesh.botJaw.rotation.x = chomp;
      p.y = p.baseY + Math.sin(p.phase * 0.5) * 0.16;
      p.mesh.group.position.set(p.x, p.y, p.z);

      // DETEKSI TABRAKAN MOBIL F1 P1 ATAU P2 -> PAC-MAN HANCUR MELEDAK!
      const hitP1 = Math.abs(this.carX - p.x) < 2.05 && Math.abs(carZ - p.z) < 2.85 && Math.abs((this.carY + 0.9) - p.y) < 1.95;
      const hitP2 = coopOn && Math.abs(this.carX2 - p.x) < 2.05 && Math.abs(carZ2 - p.z) < 2.85 && Math.abs((this.carY2 + 0.9) - p.y) < 1.95;
      if (hitP1 || hitP2) {
        this._awardPacSmash(p, !hitP1, !hitP1 ? this.nitro2 : this.nitro);
        this.group.remove(p.mesh.group);
        disposeTree(p.mesh.group);
        this.pacTargets.splice(i, 1);
        this._updateRunObjective();
        continue;
      }

      // Lewat di belakang mobil -> reset combo
      if (p.z > -18) {
        this.combo = 0;
        this.group.remove(p.mesh.group);
        disposeTree(p.mesh.group);
        this.pacTargets.splice(i, 1);
        this._updateRunObjective();
      }
    }

    // Chase Camera P1 (Layar Kiri)
    if (camera) {
      const targetFov = this.nitro ? 86 : 74;
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 8);
      camera.updateProjectionMatrix();
      const shakeAmt = this.game.camRig.trauma * this.game.camRig.trauma * 0.45;
      this.game.camRig.trauma = Math.max(0, this.game.camRig.trauma - dt * 2.2);
      const sx = (Math.random() - 0.5) * shakeAmt;
      const sy = (Math.random() - 0.5) * shakeAmt;
      camera.position.set(this.carX * 0.72 + sx, 4.3 + this.carY * 0.55 + sy, carZ + 9.2);
      camera.lookAt(this.carX * 0.85, 1.5 + this.carY * 0.3, carZ - 28);
    }

    // Chase Camera P2 (Layar Kanan, Co-Op Split Screen!)
    if (coopOn && camera2 && this.game.camRig2) {
      const targetFov2 = this.nitro2 ? 86 : 74;
      camera2.fov += (targetFov2 - camera2.fov) * Math.min(1, dt * 8);
      camera2.updateProjectionMatrix();
      const shakeAmt2 = this.game.camRig2.trauma * this.game.camRig2.trauma * 0.45;
      this.game.camRig2.trauma = Math.max(0, this.game.camRig2.trauma - dt * 2.2);
      const sx2 = (Math.random() - 0.5) * shakeAmt2;
      const sy2 = (Math.random() - 0.5) * shakeAmt2;
      camera2.position.set(this.carX2 * 0.72 + sx2, 4.3 + this.carY2 * 0.55 + sy2, carZ2 + 9.2);
      camera2.lookAt(this.carX2 * 0.85, 1.5 + this.carY2 * 0.3, carZ2 - 28);
    }
  }

  dispose(scene) {
    this._clearPacTargets();
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
