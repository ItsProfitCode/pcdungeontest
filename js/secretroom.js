// secretroom.js — Ruang Rahasia Bawah Tanah HIMBIDI (hanya terbuka setelah mengetik kode rahasia "himbidi").
import * as THREE from 'three';
import { RARITIES, generateEquipment, formatNum } from './items.js';
import {
  canvasTexture, makeCanvas, makeLabelSprite, roundRect,
  addSurfaceGrain, makeBumpFromCanvas, brushedMetalTexture
} from './world.js';
import { disposeTree } from './player.js';

function vaultFloorTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#0d111a';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 64) {
      for (let x = 0; x < W; x += 64) {
        const alt = ((x + y) / 64) % 2 === 0;
        const gr = g.createLinearGradient(x, y, x + 64, y + 64);
        gr.addColorStop(0, alt ? '#1a2234' : '#121826');
        gr.addColorStop(1, alt ? '#111724' : '#0b0f18');
        g.fillStyle = gr;
        g.fillRect(x + 2, y + 2, 60, 60);
        g.strokeStyle = 'rgba(245, 194, 59, 0.16)';
        g.lineWidth = 1.5;
        g.strokeRect(x + 2, y + 2, 60, 60);
      }
    }
    // Jalur sirkuit emas-biru digital di lantai bunker
    g.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 256); g.lineTo(512, 256);
    g.moveTo(256, 0); g.lineTo(256, 512);
    g.stroke();
    addSurfaceGrain(g, W, H, 14, 717);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function bunkerWallTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#141923';
    g.fillRect(0, 0, W, H);
    // Panel baja beton bawah tanah + paku keling & garis peringatan emas
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 2; col++) {
        const x = col * 256 + 6;
        const y = row * 128 + 6;
        const gr = g.createLinearGradient(x, y, x, y + 116);
        gr.addColorStop(0, '#222b3b');
        gr.addColorStop(1, '#171d29');
        g.fillStyle = gr;
        g.fillRect(x, y, 244, 116);
        g.strokeStyle = '#090d14';
        g.lineWidth = 4;
        g.strokeRect(x, y, 244, 116);
        g.fillStyle = '#475569';
        for (const [rx, ry] of [[x + 14, y + 14], [x + 230, y + 14], [x + 14, y + 102], [x + 230, y + 102]]) {
          g.beginPath(); g.arc(rx, ry, 4, 0, Math.PI * 2); g.fill();
        }
      }
    }
    // Garis hazard kuning-hitam di bagian bawah dinding bunker
    g.fillStyle = '#f59e0b';
    g.fillRect(0, H - 36, W, 28);
    g.fillStyle = '#111827';
    for (let x = -40; x < W + 40; x += 48) {
      g.beginPath();
      g.moveTo(x, H - 36); g.lineTo(x + 24, H - 36);
      g.lineTo(x + 8, H - 8); g.lineTo(x - 16, H - 8);
      g.closePath(); g.fill();
    }
    addSurfaceGrain(g, W, H, 16, 718);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

function makeHimbidiBannerTex(title, sub, accent = '#f5c23b') {
  const c = makeCanvas(1024, 320, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#070b14');
    gr.addColorStop(0.5, '#111b33');
    gr.addColorStop(1, '#090d18');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = accent;
    g.lineWidth = 12;
    roundRect(g, 14, 14, W - 28, H - 28, 22);
    g.stroke();

    // Aksen neon biru-emas
    g.fillStyle = '#38bdf8';
    g.fillRect(42, 42, 160, 10);
    g.fillRect(W - 202, H - 52, 160, 10);

    g.fillStyle = accent;
    g.font = '900 84px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(title, W / 2, 132);

    g.fillStyle = '#e2f1ff';
    g.font = '800 34px "Segoe UI", Arial, sans-serif';
    g.fillText(sub, W / 2, 228);
  });
  return canvasTexture(c);
}

function makeServerRackTex() {
  const c = makeCanvas(256, 512, (g, W, H) => {
    g.fillStyle = '#0a0e16';
    g.fillRect(0, 0, W, H);
    for (let y = 14; y < H - 14; y += 36) {
      g.fillStyle = '#151d2b';
      g.fillRect(14, y, W - 28, 28);
      g.strokeStyle = '#293548';
      g.lineWidth = 2;
      g.strokeRect(14, y, W - 28, 28);
      // Lampu LED server warna cyan, hijau, emas
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i === 0 ? '#22c55e' : (i % 3 === 0 ? '#f5c23b' : '#38bdf8');
        g.fillRect(24 + i * 16, y + 10, 9, 8);
      }
      g.fillStyle = '#0b1220';
      g.fillRect(136, y + 8, 94, 12);
    }
  });
  return canvasTexture(c);
}

export class SecretRoomWorld {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'himbidi_secret_room';
    this.colliders = [];
    this.interactables = [];
    this.holos = [];
    this.neonStrips = [];
    this.partyLights = [];
    this.crates = [];
    this.partyMode = false;
    this.time = 0;

    this.spawn = new THREE.Vector3(0, 0, 14.5);
    this.spawnYaw = Math.PI;
    this.bgColor = new THREE.Color(0x050811);
    this.fog = new THREE.Fog(0x060a14, 24, 62);

    this._buildMaterials();
    this._buildLights();
    this._buildUndergroundChamber();
    this._buildCentralVaultAltar();
    this._buildServerWallAndLounge();
    this._buildSecretCrates();
    this._buildExitStaircase();
    this._buildFloatingDust();
  }

  _buildMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const fl = vaultFloorTexture();
    fl.map.repeat.set(7, 7); fl.map.anisotropy = anis;
    fl.bump.repeat.set(7, 7); fl.bump.anisotropy = anis;

    const wl = bunkerWallTexture();
    wl.map.repeat.set(6, 2); wl.map.anisotropy = anis;
    wl.bump.repeat.set(6, 2); wl.bump.anisotropy = anis;

    const steel = brushedMetalTexture('#364152', '#1c2330', 719);
    steel.map.repeat.set(2, 2); steel.map.anisotropy = anis;

    this.mats = {
      floor: new THREE.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 0.05, roughness: 0.28, metalness: 0.45 }),
      wall: new THREE.MeshStandardMaterial({ map: wl.map, bumpMap: wl.bump, bumpScale: 0.1, roughness: 0.62, metalness: 0.38 }),
      ceil: new THREE.MeshStandardMaterial({ color: 0x0e131e, roughness: 0.8, metalness: 0.25 }),
      steel: new THREE.MeshStandardMaterial({ map: steel.map, bumpMap: steel.bump, bumpScale: 0.04, roughness: 0.35, metalness: 0.68 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xf5c23b, emissive: 0xb47b08, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.85 }),
      cyan: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.2, roughness: 0.2 }),
      purple: new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 1.1, roughness: 0.2 }),
      green: new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 1.1, roughness: 0.2 }),
      leather: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.12 }),
      server: new THREE.MeshBasicMaterial({ map: makeServerRackTex() })
    };
  }

  _buildLights() {
    this.group.add(new THREE.HemisphereLight(0x88ccff, 0x1a1528, 0.85));
    const topLight = new THREE.DirectionalLight(0xfff4d6, 1.0);
    topLight.position.set(8, 12, 10);
    this.group.add(topLight);

    const specs = [
      [0, 6.8, 0, 0xf5c23b, 26, 30],
      [-12, 6.5, -10, 0x38bdf8, 18, 26],
      [12, 6.5, -10, 0xc084fc, 18, 26],
      [0, 6.2, 13, 0x4ade80, 15, 22]
    ];
    for (const [x, y, z, col, inten, dist] of specs) {
      const pl = new THREE.PointLight(col, inten, dist, 1.5);
      pl.position.set(x, y, z);
      this.group.add(pl);
      this.partyLights.push({ light: pl, baseColor: new THREE.Color(col) });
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

  _buildUndergroundChamber() {
    const m = this.mats;
    const S = 38; // Ruang bunker 38x38 m, tinggi 9.5 m!
    const H = 9.5;
    const half = S / 2;

    // Lantai & langit-langit bunker tertutup rapat (suasana benar-benar di bawah tanah!)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), m.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(S, S), m.ceil);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H;
    this.group.add(ceil);

    // 4 Dinding beton bunker tebal
    this._box(S + 2, H, 1.5, m.wall, 0, H / 2, -half - 0.5, true);
    this._box(S + 2, H, 1.5, m.wall, 0, H / 2, half + 0.5, true);
    this._box(1.5, H, S + 2, m.wall, -half - 0.5, H / 2, 0, true);
    this._box(1.5, H, S + 2, m.wall, half + 0.5, H / 2, 0, true);

    // 4 Pilar baja raksasa + balok langit-langit & pipa ventilasi bawah tanah
    for (const sx of [-11.5, 11.5]) {
      for (const sz of [-10.5, 10.5]) {
        this._box(1.8, H, 1.8, m.steel, sx, H / 2, sz, true);
        const strip = this._box(1.92, 0.28, 1.92, m.cyan, sx, 2.2, sz);
        const strip2 = this._box(1.92, 0.28, 1.92, m.gold, sx, 6.8, sz);
        this.neonStrips.push(strip.material, strip2.material);
      }
      // Balok langit-langit memanjang
      this._box(0.8, 0.7, S, m.steel, sx, H - 0.35, 0);
    }
    for (const sz of [-10.5, 0, 10.5]) {
      this._box(S, 0.7, 0.8, m.steel, 0, H - 0.35, sz);
      // Lampu LED memanjang di langit-langit
      const lamp = this._box(12, 0.12, 0.45, m.cyan, 0, H - 0.75, sz);
      this.neonStrips.push(lamp.material);
    }

    // Strip LED keliling lantai dinding
    this._box(S - 1, 0.18, 0.14, m.gold, 0, 0.15, -half + 0.32);
    this._box(S - 1, 0.18, 0.14, m.gold, 0, 0.15, half - 0.32);
    this._box(0.14, 0.18, S - 1, m.cyan, -half + 0.32, 0.15, 0);
    this._box(0.14, 0.18, S - 1, m.cyan, half - 0.32, 0.15, 0);

    // Banner raksasa HIMBIDI SECRET VAULT di dinding utara
    const mainSign = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 5.5),
      new THREE.MeshBasicMaterial({ map: makeHimbidiBannerTex('HIMBIDI SECRET VAULT', 'RUANG RAHASIA BAWAH TANAH \u2022 LEVEL -1', '#f5c23b') })
    );
    mainSign.position.set(0, 5.6, -half + 0.35);
    this.group.add(mainSign);

    // Banner samping kiri & kanan
    const leftSign = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 3.4),
      new THREE.MeshBasicMaterial({ map: makeHimbidiBannerTex('BUSINESS DIGITAL', 'INNOVATION \u2022 TECH \u2022 FUTURE', '#38bdf8') })
    );
    leftSign.position.set(-half + 0.35, 5.5, 0);
    leftSign.rotation.y = Math.PI / 2;
    this.group.add(leftSign);

    const rightSign = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 3.4),
      new THREE.MeshBasicMaterial({ map: makeHimbidiBannerTex('HIMBIDI LOUNGE', 'RAHASIA KHUSUS PENEMUAN KODE', '#c084fc') })
    );
    rightSign.position.set(half - 0.35, 5.5, 0);
    rightSign.rotation.y = -Math.PI / 2;
    this.group.add(rightSign);
  }

  _buildCentralVaultAltar() {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(0, 0, -2.5);
    this.group.add(g);

    // Podium bundar bertingkat emas-obsidian di tengah ruang bawah tanah
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.1, 0.32, 32), m.steel);
    base1.position.y = 0.16;
    g.add(base1);
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.38, 28), m.steel);
    base2.position.y = 0.48;
    g.add(base2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.1, 10, 48), m.gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.34;
    g.add(ring);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 1.35, 20), m.steel);
    ped.position.y = 1.25;
    g.add(ped);
    this.colliders.push(new THREE.Box3(new THREE.Vector3(-1.4, 0, -3.9), new THREE.Vector3(1.4, 2.2, -1.1)));

    // Inti Kristal Emas HIMBIDI raksasa melayang + 2 cincin hologram berputar!
    this.vaultGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.92, 0), m.gold);
    this.vaultGem.position.y = 3.1;
    g.add(this.vaultGem);
    this.holos.push(this.vaultGem);

    this.vaultRingA = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.08, 10, 36), m.cyan);
    this.vaultRingA.position.y = 3.1;
    g.add(this.vaultRingA);
    this.vaultRingB = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.06, 10, 36), m.purple);
    this.vaultRingB.position.y = 3.1;
    g.add(this.vaultRingB);

    const lbl = makeLabelSprite(['BRANKAS EMAS HIMBIDI', 'Hadiah Rahasia: +25K CUDA, +5K Scrap, +3 Kristal & Legendary!'], {
      accent: '#f5c23b',
      titleColor: '#b45309',
      lineHeight: 0.38
    });
    lbl.position.set(0, 5.4, 0);
    g.add(lbl);

    this.interactables.push({
      id: 'himbidi-vault-altar',
      pos: new THREE.Vector3(0, 0, 1.6),
      radius: 4.4,
      label: () => {
        const claimed = !!(this.game.data.flags && this.game.data.flags.himbidiVaultClaimed);
        return claimed
          ? '[E] Isi Energi HIMBIDI (HP 100% + Speed Boost 20 dtk)'
          : '[E] Klaim Harta Brankas HIMBIDI (+25K CUDA, +5K Scrap, +3 Kristal, Gear Legendary!)';
      },
      action: () => {
        const gGame = this.game;
        if (!gGame.data.flags) gGame.data.flags = {};
        if (gGame.player) {
          gGame.player.hp = gGame.player.maxHp;
          gGame.player.stamina = 100;
          gGame.player.speedBuffT = Math.max(gGame.player.speedBuffT, 20);
        }
        if (gGame.coop && gGame.coop.active && gGame.player2) {
          gGame.player2.hp = gGame.player2.maxHp;
          gGame.player2.stamina = 100;
          gGame.player2.speedBuffT = Math.max(gGame.player2.speedBuffT, 20);
        }
        gGame.combat.spawnBurst(new THREE.Vector3(0, 3.1, -2.5), 0xf5c23b, 32, 10, 1.1, 8);
        gGame.combat.spawnShockwave(new THREE.Vector3(0, 0.4, -2.5), 7.5, 0x38bdf8, 0.45);

        if (!gGame.data.flags.himbidiVaultClaimed) {
          gGame.data.flags.himbidiVaultClaimed = true;
          const gen = gGame.data.activeGen || 1;
          gGame.data.cuda += 25000;
          gGame.data.scrap += 5000;
          gGame.awardSkinCrystal(3);
          let gearSub = '+5.000 Scrap & +3 \uD83D\uDC8E Kristal Skin!';
          if (gGame.data.inventory.length < 24) {
            const leg = generateEquipment(gen, 'legendary', gGame.data.nextItemId++);
            gGame.data.inventory.push(leg);
            gearSub = `+5K Scrap, +3 \uD83D\uDC8E Kristal & LEGENDARY ${leg.name}!`;
          }
          gGame.audio.victory();
          gGame.ui.popup({
            kicker: 'HARTA RAHASIA HIMBIDI TERKLAIM!',
            title: '+25.000 CUDA!',
            sub: gearSub,
            color: '#f5c23b',
            big: true
          });
        } else {
          gGame.audio.powerOn();
          gGame.ui.toast('Energi HIMBIDI aktif! HP 100% & Kecepatan +30% selama 20 detik!', 2800);
        }
      }
    });
  }

  _buildServerWallAndLounge() {
    const m = this.mats;
    // 1. Deretan Rak Superkomputer HIMBIDI di sisi utara (-Z)
    for (const sx of [-13, -9.5, 9.5, 13]) {
      this._box(2.4, 4.4, 1.5, m.steel, sx, 2.2, -16.8, true);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 4.1), m.server);
      front.position.set(sx, 2.2, -16.02);
      this.group.add(front);
    }

    // 2. Sudut Lounge Sofa VIP + Meja Neon + Konsol Mode Pesta RGB di sisi timur (+X)
    const lx = 13.5;
    const lz = 2.0;
    // Sofa L kulit mewah
    this._box(1.5, 0.7, 6.2, m.leather, lx + 2.4, 0.35, lz, true);
    this._box(0.45, 1.4, 6.2, m.leather, lx + 3.0, 0.9, lz);
    this._box(1.6, 0.65, 3.6, m.steel, lx - 0.2, 0.325, lz, true);
    this._box(1.7, 0.08, 3.7, m.purple, lx - 0.2, 0.69, lz);

    // Konsol DJ / Lampu Pesta Neon HIMBIDI di sisi barat (-X)
    const djX = -14.2;
    const djZ = 1.5;
    this._box(2.2, 1.15, 4.2, m.steel, djX, 0.575, djZ, true);
    this._box(2.3, 0.12, 4.3, m.cyan, djX, 1.18, djZ);
    const djCore = new THREE.Mesh(new THREE.TorusKnotGeometry(0.45, 0.14, 48, 8), m.purple);
    djCore.position.set(djX, 2.25, djZ);
    this.group.add(djCore);
    this.holos.push(djCore);

    const djLbl = makeLabelSprite(['KONSOL NEON HIMBIDI', '[E] Nyalakan / Matikan Mode Pesta RGB'], {
      accent: '#c084fc',
      titleColor: '#9333ea',
      lineHeight: 0.36
    });
    djLbl.position.set(djX, 3.85, djZ);
    this.group.add(djLbl);

    this.interactables.push({
      id: 'himbidi-party',
      pos: new THREE.Vector3(djX + 2.2, 0, djZ),
      radius: 3.6,
      label: () => (this.partyMode ? '[E] Matikan Mode Pesta Neon HIMBIDI' : '[E] Nyalakan Mode Pesta Neon RGB HIMBIDI!'),
      action: () => {
        this.partyMode = !this.partyMode;
        this.game.audio.powerOn();
        this.game.combat.spawnBurst(new THREE.Vector3(djX, 2.3, djZ), 0xc084fc, 22, 8, 0.9, 6);
        this.game.ui.toast(
          this.partyMode ? 'MODE PESTA NEON HIMBIDI AKTIF!!' : 'Pencahayaan normal ruang bawah tanah dikembalikan.',
          2400
        );
      }
    });
  }

  _buildSecretCrates() {
    const m = this.mats;
    const spots = [[-13.5, -11.5], [13.5, -11.5], [-13.5, 12.5]];
    spots.forEach(([cx, cz], idx) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      this.group.add(g);
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.05, 1.25), m.steel);
      body.position.y = 0.525;
      g.add(body);
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 1.32), m.gold);
      band.position.y = 0.78;
      g.add(band);
      const lbl = makeLabelSprite(['PETI RAHASIA HIMBIDI', '[E] Buka'], { accent: '#f5c23b', titleColor: '#b45309', lineHeight: 0.34 });
      lbl.position.y = 2.05;
      g.add(lbl);

      const crate = { pos: new THREE.Vector3(cx, 0, cz), band, lbl, opened: false };
      this.crates.push(crate);
      this.interactables.push({
        id: 'himbidi-crate-' + idx,
        pos: crate.pos,
        radius: 3.2,
        label: () => (crate.opened ? '' : '[E] Buka Peti Rahasia HIMBIDI'),
        action: () => {
          if (crate.opened) return;
          crate.opened = true;
          crate.band.visible = false;
          crate.lbl.visible = false;
          const gen = this.game.data.activeGen || 1;
          const cuda = 450 * gen;
          const scrap = 200 * gen;
          this.game.data.cuda += cuda;
          this.game.data.scrap += scrap;
          this.game.data.consumables.repair += 2;
          this.game.data.consumables.energy += 2;
          this.game.audio.chest();
          this.game.combat.spawnBurst(crate.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xf5c23b, 18, 7, 0.85, 6);
          this.game.ui.popup({
            kicker: 'PETI RAHASIA DIBUKA!',
            title: `+${formatNum(cuda)} CUDA & +${formatNum(scrap)} Scrap`,
            sub: '+2 Repair Kit & +2 Energy Drink',
            color: '#f5c23b'
          });
        }
      });
    });
  }

  _buildExitStaircase() {
    const m = this.mats;
    // Pintu Bunker & Tangga Naik Kembali ke Permukaan Binusian Lab (di sisi selatan z = +18)
    const exZ = 18.2;
    this._box(5.6, 5.2, 0.9, m.steel, 0, 2.6, exZ);
    this._box(4.4, 4.2, 0.3, m.green, 0, 2.4, exZ - 0.38);
    // Anak tangga menuju pintu keluar permukaan
    for (let s = 0; s < 5; s++) {
      this._box(4.2, 0.25, 0.7, m.steel, 0, 0.125 + s * 0.22, exZ - 3.6 + s * 0.65);
    }
    const exitLbl = makeLabelSprite(['PINTU KELUAR PERMUKAAN', 'Naik Kembali ke Binusian Lab', '[E] Keluar'], {
      accent: '#4ade80',
      titleColor: '#15803d',
      lineHeight: 0.4
    });
    exitLbl.position.set(0, 6.2, exZ - 1.2);
    this.group.add(exitLbl);

    this.interactables.push({
      id: 'himbidi-exit',
      pos: new THREE.Vector3(0, 0, exZ - 2.6),
      radius: 4.0,
      label: () => '[E] Naik Kembali ke Permukaan Binusian Lab',
      action: () => this.game.exitSecretRoom()
    });
  }

  _buildFloatingDust() {
    const N = 160;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const c1 = new THREE.Color(0xf5c23b);
    const c2 = new THREE.Color(0x38bdf8);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = 0.5 + Math.random() * 8.2;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
      const c = i % 2 === 0 ? c1 : c2;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({ vertexColors: true, size: 0.18, transparent: true, opacity: 0.85, depthWrite: false }));
    this.group.add(this.dust);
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
    const t = this.time;
    for (const h of this.holos) {
      h.rotation.y += dt * 1.3;
      h.rotation.x += dt * 0.55;
    }
    if (this.vaultRingA) {
      this.vaultRingA.rotation.x = t * 1.1;
      this.vaultRingA.rotation.y = t * 0.8;
    }
    if (this.vaultRingB) {
      this.vaultRingB.rotation.z = -t * 1.35;
      this.vaultRingB.rotation.x = Math.sin(t * 0.9) * 0.7;
    }
    if (this.vaultGem) {
      this.vaultGem.position.y = 3.1 + Math.sin(t * 2.6) * 0.22;
    }

    // Mode Pesta Neon RGB jika dinyalakan!
    for (let i = 0; i < this.partyLights.length; i++) {
      const pl = this.partyLights[i];
      if (this.partyMode) {
        const hue = (t * 0.45 + i * 0.25) % 1;
        pl.light.color.setHSL(hue, 0.95, 0.58);
        pl.light.intensity = 24 + Math.sin(t * 10 + i * 2) * 8;
      } else {
        pl.light.color.copy(pl.baseColor);
        pl.light.intensity = i === 0 ? 26 : 18;
      }
    }

    const arr = this.dust.geometry.attributes.position.array;
    for (let i = 1; i < arr.length; i += 3) {
      arr[i] += dt * (this.partyMode ? 1.4 : 0.42);
      if (arr[i] > 8.8) arr[i] = 0.4;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
  }

  dispose(scene) {
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
