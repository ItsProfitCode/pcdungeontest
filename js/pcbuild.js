// pcbuild.js — PC Build Station 3D di Binusian Lab: meja rakit dengan 4 slot (RAM, Casing, CPU, GPU).
import * as THREE from 'three';
import { SLOTS, SLOT_NAMES, GENS, componentName, computeCudaRate } from './items.js';
import { makeLabelSprite, setLabelSprite } from './world.js';

const GEN_ACCENT = [0x76b900, 0x76b900, 0x4fd11a, 0x2f8cff, 0xa64dff, 0xffbf1a, 0x22d3ee, 0xec4899, 0xff5a18];
const GEN_ACCENT_CSS = ['#76b900', '#76b900', '#4fd11a', '#2f8cff', '#a64dff', '#ffbf1a', '#22d3ee', '#ec4899', '#ff5a18'];

export class PCBuildStation {
  constructor(game, world, pos, ry = 0, gen = 1) {
    this.game = game;
    this.world = world;
    this.gen = gen;
    this.root = new THREE.Group();
    this.root.position.copy(pos);
    this.root.rotation.y = ry;
    world.group.add(this.root);

    this.leds = [];
    this.fans = [];
    this.slotMeshes = {};
    this.holoMeshes = {};
    this.powered = false;

    this._buildDesk();
    this._buildRigSlots();
    this._buildLabel();
    this._buildParticles();

    // Collider meja (dalam koordinat dunia)
    this.root.updateWorldMatrix(true, true);
    const deskBox = new THREE.Box3(
      new THREE.Vector3(-2.3, 0, -1.1),
      new THREE.Vector3(2.3, 1.05, 1.1)
    ).applyMatrix4(this.root.matrixWorld);
    world.colliders.push(deskBox);

    // Posisi interaksi di depan meja (lokal +Z -> arah pemain)
    const front = new THREE.Vector3(0, 0, 2.0).applyMatrix4(this.root.matrixWorld);
    world.interactables.push({
      id: 'pcbuild-' + gen,
      pos: front,
      radius: 2.9,
      label: () => this._promptText(),
      action: () => this.game.interactPCBuild(this.gen)
    });
  }

  _box(w, h, d, mat, x, y, z, parent = this.root, cast = true) {
    const m = new THREE.Mesh(this.world.geo(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  _buildDesk() {
    const m = this.world.mats;
    // Top meja putih bersih + trim hijau
    this._box(4.4, 0.16, 2.0, m.pure, 0, 0.96, 0);
    this._box(4.46, 0.06, 2.06, m.green, 0, 1.05, 0, this.root, false);
    // Kaki meja (castShadow=false untuk komponen kecil — hemat ~96 draw call shadow map di 8 stasiun!)
    for (const sx of [-1.95, 1.95]) {
      for (const sz of [-0.75, 0.75]) {
        this._box(0.22, 0.9, 0.22, m.dark, sx, 0.45, sz, this.root, false);
      }
    }
    // Rak bawah & alas anti-statis
    this._box(3.8, 0.08, 1.4, m.white, 0, 0.28, 0, this.root, false);
    this._box(3.6, 0.02, 1.5, m.dark, 0, 1.09, 0, this.root, false);

    // Motherboard dasar + heatsink VRM & slot PCIe
    const mbMat = new THREE.MeshStandardMaterial({ color: 0x162418, roughness: 0.65, metalness: 0.25 });
    this._box(1.5, 0.07, 1.15, mbMat, 0, 1.14, 0, this.root, false);
    this._box(0.18, 0.14, 0.72, m.metal, -0.58, 1.22, -0.15, this.root, false);
    this._box(0.75, 0.06, 0.1, m.metal, 0, 1.19, 0.24, this.root, false);
    this._box(1.42, 0.015, 0.04, m.green, 0, 1.18, -0.45, this.root, false);
    this._box(1.42, 0.015, 0.04, m.green, 0, 1.18, 0.45, this.root, false);

    // Pilar penjepit ekstraksi & lampu indikator atas meja
    const accentMat = new THREE.MeshStandardMaterial({ color: GEN_ACCENT[this.gen], emissive: GEN_ACCENT[this.gen], emissiveIntensity: 0.55 });
    this._box(0.12, 2.1, 0.12, m.dark, -2.05, 2.05, -0.78, this.root, false);
    this._box(0.12, 2.1, 0.12, m.dark, 2.05, 2.05, -0.78, this.root, false);
    this._box(4.25, 0.14, 0.16, m.dark, 0, 3.1, -0.78, this.root, false);
    this._box(3.9, 0.06, 0.18, accentMat, 0, 3.04, -0.78, this.root, false);
    this.leds.push(accentMat);

    // Monitor kecil diagnostik di sisi kiri meja
    this._box(0.12, 0.45, 0.12, m.dark, -1.55, 1.3, -0.3, this.root, false);
    this._box(0.85, 0.55, 0.07, m.dark, -1.55, 1.65, -0.3, this.root, false);
    this.miniLedMat = new THREE.MeshStandardMaterial({ color: 0x3a4a38, emissive: 0x112208, emissiveIntensity: 0.4 });
    this._box(0.76, 0.45, 0.02, this.miniLedMat, -1.55, 1.65, -0.25, this.root, false);
  }

  _buildRigSlots() {
    const holoMat = () => new THREE.MeshBasicMaterial({
      color: 0x76b900,
      wireframe: true,
      transparent: true,
      opacity: 0.45
    });

    // --- 1. CASING ---
    const casingGroup = new THREE.Group();
    casingGroup.position.set(0, 1.12, 0);
    this.root.add(casingGroup);
    this.casingFrameMat = new THREE.MeshStandardMaterial({ color: 0xf4f8f2, roughness: 0.4, metalness: 0.25 });
    this.casingGlassMat = new THREE.MeshStandardMaterial({ color: 0xdff5dc, transparent: true, opacity: 0.24, roughness: 0.15, metalness: 0.1 });
    this.casingLedMat = new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.2 });
    this.leds.push(this.casingLedMat);

    // Dinding casing (kiri, kanan, belakang, atas, pilar depan)
    this._box(1.85, 0.08, 1.4, this.casingFrameMat, 0, 0.04, 0, casingGroup);
    this._box(1.85, 0.08, 1.4, this.casingFrameMat, 0, 1.56, 0, casingGroup);
    this._box(0.08, 1.56, 1.4, this.casingFrameMat, -0.9, 0.8, 0, casingGroup);
    this._box(0.08, 1.56, 1.4, this.casingFrameMat, 0.9, 0.8, 0, casingGroup);
    this._box(1.8, 1.56, 0.08, this.casingFrameMat, 0, 0.8, -0.68, casingGroup);
    // Panel kaca depan transparan
    this._box(1.72, 1.44, 0.03, this.casingGlassMat, 0, 0.8, 0.68, casingGroup, false);
    // Strip LED di tepi depan
    this._box(1.82, 0.06, 0.06, this.casingLedMat, 0, 1.52, 0.69, casingGroup, false);
    this._box(1.82, 0.06, 0.06, this.casingLedMat, 0, 0.08, 0.69, casingGroup, false);
    this._box(0.06, 1.48, 0.06, this.casingLedMat, -0.88, 0.8, 0.69, casingGroup, false);
    this._box(0.06, 1.48, 0.06, this.casingLedMat, 0.88, 0.8, 0.69, casingGroup, false);

    // 2 kipas casing di sisi kanan
    for (const yOff of [0.48, 1.1]) {
      const fanPivot = new THREE.Group();
      fanPivot.position.set(0.84, yOff, 0);
      fanPivot.rotation.y = -Math.PI / 2;
      casingGroup.add(fanPivot);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(this.world.geo(0.08, 0.34, 0.02), this.casingLedMat);
        blade.rotation.z = (i * Math.PI) / 4;
        fanPivot.add(blade);
      }
      this.fans.push(fanPivot);
    }
    casingGroup.visible = false;
    this.slotMeshes.casing = casingGroup;

    const casingHolo = new THREE.Mesh(this.world.geo(1.85, 1.55, 1.4), holoMat());
    casingHolo.position.set(0, 1.9, 0);
    this.root.add(casingHolo);
    this.holoMeshes.casing = casingHolo;

    // --- 2. RAM ---
    const ramGroup = new THREE.Group();
    ramGroup.position.set(0.36, 1.38, -0.22);
    this.root.add(ramGroup);
    this.ramBodyMat = new THREE.MeshStandardMaterial({ color: 0x20262b, roughness: 0.4, metalness: 0.5 });
    this.ramLedMat = new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.3 });
    this.leds.push(this.ramLedMat);
    for (let i = 0; i < 4; i++) {
      const x = -0.15 + i * 0.1;
      this._box(0.04, 0.42, 0.48, this.ramBodyMat, x, 0, 0, ramGroup, false);
      this._box(0.045, 0.05, 0.49, this.ramLedMat, x, 0.22, 0, ramGroup, false);
    }
    ramGroup.visible = false;
    this.slotMeshes.ram = ramGroup;

    const ramHolo = new THREE.Mesh(this.world.geo(0.42, 0.44, 0.5), holoMat());
    ramHolo.position.copy(ramGroup.position);
    this.root.add(ramHolo);
    this.holoMeshes.ram = ramHolo;

    // --- 3. CPU (Blok pendingin AIO silinder high-poly) ---
    const cpuGroup = new THREE.Group();
    cpuGroup.position.set(-0.28, 1.32, -0.22);
    this.root.add(cpuGroup);
    this.cpuBlockMat = new THREE.MeshStandardMaterial({ color: 0xeef3ee, roughness: 0.28, metalness: 0.55 });
    this.cpuAccentMat = new THREE.MeshStandardMaterial({ color: 0x2f8cff, emissive: 0x2f8cff, emissiveIntensity: 0.65 });
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.28, 18), this.cpuBlockMat);
    pump.castShadow = false;
    cpuGroup.add(pump);
    const pumpRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 10, 20), this.cpuAccentMat);
    pumpRing.rotation.x = Math.PI / 2;
    pumpRing.position.y = 0.145;
    cpuGroup.add(pumpRing);
    cpuGroup.visible = false;
    this.slotMeshes.cpu = cpuGroup;

    const cpuHolo = new THREE.Mesh(this.world.geo(0.44, 0.3, 0.44), holoMat());
    cpuHolo.position.copy(cpuGroup.position);
    this.root.add(cpuHolo);
    this.holoMeshes.cpu = cpuHolo;

    // --- 4. GPU ---
    const gpuGroup = new THREE.Group();
    gpuGroup.position.set(0.0, 1.42, 0.24);
    this.root.add(gpuGroup);
    this.gpuBodyMat = new THREE.MeshStandardMaterial({ color: 0x1d2226, roughness: 0.35, metalness: 0.55 });
    this.gpuLedMat = new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.4 });
    this.leds.push(this.gpuLedMat);
    this._box(1.18, 0.34, 0.28, this.gpuBodyMat, 0, 0, 0, gpuGroup, false);
    this._box(1.2, 0.06, 0.3, this.gpuLedMat, 0, 0.15, 0, gpuGroup, false);
    // 2 kipas GPU di depan
    for (const xOff of [-0.3, 0.3]) {
      const f = new THREE.Group();
      f.position.set(xOff, -0.02, 0.15);
      gpuGroup.add(f);
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(this.world.geo(0.06, 0.22, 0.02), this.gpuLedMat);
        b.rotation.z = (i * Math.PI) / 4;
        f.add(b);
      }
      this.fans.push(f);
    }
    gpuGroup.visible = false;
    this.slotMeshes.gpu = gpuGroup;

    const gpuHolo = new THREE.Mesh(this.world.geo(1.2, 0.36, 0.3), holoMat());
    gpuHolo.position.copy(gpuGroup.position);
    this.root.add(gpuHolo);
    this.holoMeshes.gpu = gpuHolo;
  }

  _buildLabel() {
    const g = GENS[this.gen];
    this.label = makeLabelSprite([`STASIUN PC #${this.gen} \u2022 ${g.tier.toUpperCase()}`, '0/4 Komponen Terpasang'], { accent: GEN_ACCENT_CSS[this.gen], lineHeight: 0.38 });
    this.label.position.set(0, 3.85, 0);
    this.root.add(this.label);
  }

  _buildParticles() {
    const N = 36;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 1.8;
      pos[i * 3 + 1] = 1.2 + Math.random() * 1.8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 1.3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x8fe000, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false });
    this.particles = new THREE.Points(geo, mat);
    this.particles.visible = false;
    this.root.add(this.particles);
  }

  _promptText() {
    const d = this.game.data;
    const rig = d.rigs && d.rigs[this.gen];
    if (d.pending && d.pending.length > 0) {
      const match = d.pending.find((p) => p.gen === this.gen);
      if (match) return `[E] Pasang ${componentName(match.slot, match.gen, match.brand)} di Stasiun #${this.gen}`;
      const p = d.pending[0];
      return `Bawa ${componentName(p.slot, p.gen, p.brand)} ke Stasiun PC #${p.gen} (Gen ${p.gen})`;
    }
    const r = computeCudaRate(rig);
    if (r.full) return `[E] Cek Stasiun PC #${this.gen} (+${r.rate} CUDA/detik aktif)`;
    return `[E] Cek Stasiun PC #${this.gen} (${r.count}/4 komponen Gen ${this.gen})`;
  }

  refresh(data) {
    if (!data) return;
    const rig = (data.rigs && data.rigs[this.gen]) || {};
    const r = computeCudaRate(rig);
    this.powered = r.full;

    for (const s of SLOTS) {
      const c = rig[s];
      this.slotMeshes[s].visible = !!c;
      this.holoMeshes[s].visible = !c;
      if (c) {
        const col = GEN_ACCENT[c.gen] || 0x76b900;
        if (s === 'casing') {
          this.casingFrameMat.color.setHex(c.gen >= 5 ? 0xffffff : c.gen >= 3 ? 0xeef3ee : 0xd5dcd4);
        } else if (s === 'cpu') {
          const brandCol = c.brand === 'amd' ? 0xff4a22 : 0x2f8cff;
          this.cpuAccentMat.color.setHex(brandCol);
          this.cpuAccentMat.emissive.setHex(brandCol);
        } else if (s === 'gpu') {
          this.gpuLedMat.color.setHex(col);
        }
      }
    }

    this.particles.visible = this.powered;
    this.miniLedMat.color.setHex(this.powered ? 0x8fe000 : 0x3a4a38);
    this.miniLedMat.emissive.setHex(this.powered ? 0x76b900 : 0x112208);

    const matchPending = (data.pending || []).filter((p) => p.gen === this.gen).length;
    const line2 = matchPending > 0
      ? `${matchPending} komponen siap dipasang [E]!`
      : r.full
        ? `PC MENYALA \u2022 +${r.rate} CUDA/detik`
        : `${r.count}/4 Komponen Terpasang`;
    const g = GENS[this.gen];
    setLabelSprite(this.label, [`STASIUN PC #${this.gen} \u2022 ${g.tier.toUpperCase()}`, line2], {
      accent: matchPending > 0 ? '#ffbf1a' : GEN_ACCENT_CSS[this.gen],
      titleColor: '#14210a',
      lineHeight: 0.38
    });
  }

  update(dt, data, time) {
    // Denyut hologram hanya jika belum semua slot terpasang
    if (!this.powered) {
      const hp = 0.25 + 0.25 * (Math.sin(time * 3.5) * 0.5 + 0.5);
      for (let i = 0; i < SLOTS.length; i++) {
        const h = this.holoMeshes[SLOTS[i]];
        if (h.visible) h.material.opacity = hp;
      }
      if (this._wasPowered !== false) {
        this._wasPowered = false;
        for (let i = 0; i < this.leds.length; i++) this.leds[i].emissiveIntensity = 0.15;
      }
      return;
    }

    this._wasPowered = true;
    const glow = 0.9 + 0.45 * Math.sin(time * 4);
    for (let i = 0; i < this.leds.length; i++) this.leds[i].emissiveIntensity = glow;
    for (let i = 0; i < this.fans.length; i++) this.fans[i].rotation.z += dt * 9;

    // Partikel CUDA naik dari PC
    const arr = this.particles.geometry.attributes.position.array;
    for (let i = 1; i < arr.length; i += 3) {
      arr[i] += dt * 0.85;
      if (arr[i] > 3.1) arr[i] = 1.25;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;
  }
}
