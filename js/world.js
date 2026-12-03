// world.js — Open World luas bertema Ghost of Tsushima (Full HD 60 FPS, Portal Dungeon realistis, Spawn Shrine detail, Monitor bebas bug).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import {
  ROLES, ROLE_ORDER, STAGES, GENS, SLOTS, SLOT_NAMES, MAX_GEN, MAX_STAGE,
  componentName, computeCudaRate, computeTotalCudaRate,
  isStageUnlocked, isStageCleared, formatNum, attachColliderGrid
} from './items.js';
import { buildWeapon, disposeTree } from './player.js';
import { PCBuildStation } from './pcbuild.js';
import { OpenWorldChineseDragon } from './chinesedragon.js';
import { OpenWorldJensenBoss } from './titisanjensen.js';

export function spawnBambooForestFromGLB(parentGroup, placements, fallbackGroup = null) {
  if (!parentGroup || !placements || placements.length === 0) return;
  const loader = new GLTFLoader();
  loader.load(
    'assets/bamboo.glb',
    (gltf) => {
      // Pastikan grup induk masih aktif di scene (belum di-dispose saat berpindah map)
      if (!parentGroup.parent && parentGroup.children.length === 0) return;
      const parts = [];
      gltf.scene.traverse((obj) => {
        if (obj.isMesh && obj.geometry && obj.material) {
          const mat = obj.material;
          mat.side = THREE.DoubleSide;
          if (mat.name === 'BambooLeafMat' || mat.alphaMode === 'MASK' || mat.alphaTest > 0) {
            mat.alphaTest = 0.32;
            mat.transparent = false;
            mat.depthWrite = true;
          }
          parts.push({ geo: obj.geometry, mat });
        }
      });
      if (parts.length === 0) return;

      const tints = [
        new THREE.Color(0xffffff),
        new THREE.Color(0xf0ffdc),
        new THREE.Color(0xe4f5ca),
        new THREE.Color(0xfaf8d6)
      ];
      const dummy = new THREE.Object3D();
      const holder = new THREE.Group();
      holder.name = 'bamboo_3d_forest';

      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geo, part.mat, placements.length);
        inst.castShadow = false;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          dummy.position.set(p.x, p.y || 0, p.z);
          dummy.rotation.set(p.tiltX || 0, p.rotY || 0, p.tiltZ || 0);
          dummy.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          inst.setColorAt(i, tints[(p.colorIdx || 0) % tints.length]);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        holder.add(inst);
      }

      parentGroup.add(holder);
      if (fallbackGroup && fallbackGroup.parent) {
        fallbackGroup.parent.remove(fallbackGroup);
        disposeTree(fallbackGroup);
      }
    },
    undefined,
    (err) => {
      console.warn('Gagal memuat assets/bamboo.glb, menggunakan bambu cadangan:', err);
    }
  );
}

export function spawnTreeForestFromGLB(parentGroup, placements) {
  if (!parentGroup || !placements || placements.length === 0) return;
  const loader = new GLTFLoader();
  loader.load(
    'assets/tree.glb',
    (gltf) => {
      if (!parentGroup.parent && parentGroup.children.length === 0) return;
      const parts = [];
      gltf.scene.traverse((obj) => {
        if (obj.isMesh && obj.geometry && obj.material) {
          const mat = obj.material;
          mat.side = THREE.DoubleSide;
          const isLeaf = mat.name === 'TreeLeavesMat' || mat.alphaMode === 'MASK' || mat.alphaTest > 0;
          if (isLeaf) {
            mat.alphaTest = 0.36;
            mat.transparent = false;
            mat.depthWrite = true;
          }
          parts.push({ geo: obj.geometry, mat, isLeaf });
        }
      });
      if (parts.length === 0) return;

      const leafTints = [
        new THREE.Color(0xffffff),
        new THREE.Color(0xf1ffe6),
        new THREE.Color(0xe2f5cc),
        new THREE.Color(0xfffbe0)
      ];
      const trunkColor = new THREE.Color(0xffffff);
      const dummy = new THREE.Object3D();
      const holder = new THREE.Group();
      holder.name = 'tree_3d_forest';

      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geo, part.mat, placements.length);
        inst.castShadow = false;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          dummy.position.set(p.x, p.y || 0, p.z);
          dummy.rotation.set(p.tiltX || 0, p.rotY || 0, p.tiltZ || 0);
          dummy.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          inst.setColorAt(i, part.isLeaf ? leafTints[(p.colorIdx || 0) % leafTints.length] : trunkColor);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        holder.add(inst);
      }

      parentGroup.add(holder);
    },
    undefined,
    (err) => {
      console.warn('Gagal memuat assets/tree.glb:', err);
    }
  );
}

// ===================== 3D ARC DE TRIOMPHE PORTAL (SHARED GLB TEMPLATE + AURA DINAMIS) =====================
let _arcPortalPromise = null;
function _getArcPortalParts() {
  if (!_arcPortalPromise) {
    _arcPortalPromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        'assets/portal_arch.glb',
        (gltf) => {
          const parts = [];
          gltf.scene.traverse((obj) => {
            if (obj.isMesh && obj.geometry && obj.material) {
              const name = obj.material.name || '';
              parts.push({ geo: obj.geometry, matName: name });
            }
          });
          resolve(parts);
        },
        undefined,
        (err) => {
          console.warn('[Portal] Gagal memuat assets/portal_arch.glb:', err);
          resolve([]);
        }
      );
    });
  }
  return _arcPortalPromise;
}

export function createArcPortalVisual(parentGroup, opts = {}) {
  const scale = opts.scale || 1.0;
  const color1 = opts.color1 !== undefined ? opts.color1 : 0x38bdf8;
  const color2 = opts.color2 !== undefined ? opts.color2 : color1;
  const css = opts.css || '#38bdf8';
  const stoneHex = opts.stoneHex !== undefined ? opts.stoneHex : 0xd9d1be;
  const reliefHex = opts.reliefHex !== undefined ? opts.reliefHex : 0x9b9280;
  const trimHex = opts.trimHex !== undefined ? opts.trimHex : 0x5c544b;
  const auraPower = opts.auraPower || 1.25;
  const tierLevel = opts.tierLevel || 1;
  const lockedColor = 0x52525b;

  const root = new THREE.Group();
  root.scale.setScalar(scale);
  parentGroup.add(root);

  // Material 4 lapis unik tiap portal (berbagi GPU BufferGeometry yang sama -> hemat VRAM & 60 FPS!)
  const stoneMat = new THREE.MeshStandardMaterial({
    color: stoneHex,
    emissive: color1,
    emissiveIntensity: 0.08 * auraPower,
    roughness: 0.76,
    metalness: 0.08
  });
  const reliefMat = new THREE.MeshStandardMaterial({
    color: reliefHex,
    emissive: color2,
    emissiveIntensity: 0.06 * auraPower,
    roughness: 0.80,
    metalness: 0.12
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimHex,
    emissive: color1,
    emissiveIntensity: 0.14 * auraPower,
    roughness: 0.56,
    metalness: 0.30
  });
  const energyMat = new THREE.MeshStandardMaterial({
    color: color1,
    emissive: color1,
    emissiveIntensity: 1.55 * auraPower,
    roughness: 0.18,
    metalness: 0.1,
    side: THREE.DoubleSide
  });

  // Fallback lengkung batu sementara menunggu assets/portal_arch.glb selesai dimuat (~60ms)
  const fallback = new THREE.Group();
  const fbL = new THREE.Mesh(new THREE.BoxGeometry(2.5, 9.4, 3.6), stoneMat);
  fbL.position.set(-2.9, 4.7, 0);
  const fbR = new THREE.Mesh(new THREE.BoxGeometry(2.5, 9.4, 3.6), stoneMat);
  fbR.position.set(2.9, 4.7, 0);
  const fbTop = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.9, 3.8), stoneMat);
  fbTop.position.set(0, 7.85, 0);
  fallback.add(fbL, fbR, fbTop);
  root.add(fallback);

  // 1) Tirai pusaran portal bercahaya penuh mengisi seluruh lengkungan dalam Arc de Triomphe (3.0m x 5.5m)
  const discMat = new THREE.MeshBasicMaterial({
    map: portalSwirlTexture(css),
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.52, 32), discMat);
  disc.scale.set(0.98, 1.82, 1);
  disc.position.set(0, 2.82, 0.14);
  root.add(disc);

  // Inti kilau aura tambahan di tengah portal
  const coreGlowMat = new THREE.MeshBasicMaterial({
    color: color2,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const coreGlow = new THREE.Mesh(new THREE.CircleGeometry(1.24, 28), coreGlowMat);
  coreGlow.scale.set(0.92, 1.66, 1);
  coreGlow.position.set(0, 2.82, 0.08);
  root.add(coreGlow);

  // 2) Sepasang Cincin Aura Berputar di mulut lengkungan portal
  const ringAMat = new THREE.MeshStandardMaterial({
    color: color1,
    emissive: color1,
    emissiveIntensity: 1.25 * auraPower,
    roughness: 0.2
  });
  const ringBMat = new THREE.MeshStandardMaterial({
    color: color2,
    emissive: color2,
    emissiveIntensity: 1.15 * auraPower,
    roughness: 0.2
  });
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.075, 10, 36), ringAMat);
  ringA.scale.set(1.0, 1.48, 1);
  ringA.position.set(0, 2.95, 0.24);
  root.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.055, 10, 32), ringBMat);
  ringB.scale.set(1.0, 1.40, 1);
  ringB.position.set(0, 2.95, -0.06);
  root.add(ringB);

  // 3) Kolam Aura Lantai di ambang pintu (penanda visual area sentuh langsung masuk!)
  const floorAuraMat = new THREE.MeshBasicMaterial({
    color: color1,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const floorAura = new THREE.Mesh(new THREE.CircleGeometry(1.95, 28), floorAuraMat);
  floorAura.rotation.x = -Math.PI / 2;
  floorAura.position.set(0, 0.055, 0.1);
  root.add(floorAura);

  const floorRingMat = new THREE.MeshBasicMaterial({
    color: color2,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const floorRing = new THREE.Mesh(new THREE.TorusGeometry(1.86, 0.065, 8, 32), floorRingMat);
  floorRing.rotation.x = Math.PI / 2;
  floorRing.position.set(0, 0.08, 0.1);
  root.add(floorRing);

  // Muat mesh Arc de Triomphe 3D dari cache global (berbagi GPU geometry via sharedAsset!)
  let archHolder = null;
  _getArcPortalParts().then((parts) => {
    if (!parts.length || !root.parent) return;
    archHolder = new THREE.Group();
    archHolder.name = 'arc_portal_3d';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      let mat = stoneMat;
      if (part.matName === 'PortalArchRelief') mat = reliefMat;
      else if (part.matName === 'PortalArchTrim') mat = trimMat;
      else if (part.matName === 'PortalEnergyCore') mat = energyMat;
      const mesh = new THREE.Mesh(part.geo, mat);
      mesh.userData.sharedAsset = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      archHolder.add(mesh);
    }
    root.add(archHolder);
    if (fallback.parent === root) {
      root.remove(fallback);
      fbL.geometry.dispose();
      fbR.geometry.dispose();
      fbTop.geometry.dispose();
    }
  });

  const ctrl = {
    root,
    disc,
    discMat,
    coreGlow,
    coreGlowMat,
    ringA,
    ringB,
    ringAMat,
    ringBMat,
    floorAura,
    floorAuraMat,
    floorRing,
    floorRingMat,
    stoneMat,
    reliefMat,
    trimMat,
    energyMat,
    unlocked: true,
    auraPower,
    tierLevel,
    genBoost: 1.0,
    setUnlocked(on, genMult = 1.0) {
      ctrl.unlocked = !!on;
      ctrl.genBoost = genMult;
      const pwr = auraPower * genMult;
      if (on) {
        stoneMat.color.setHex(stoneHex);
        stoneMat.emissive.setHex(color1);
        stoneMat.emissiveIntensity = 0.08 * pwr;
        reliefMat.color.setHex(reliefHex);
        reliefMat.emissive.setHex(color2);
        reliefMat.emissiveIntensity = 0.06 * pwr;
        trimMat.color.setHex(trimHex);
        trimMat.emissive.setHex(color1);
        trimMat.emissiveIntensity = 0.15 * pwr;
        energyMat.color.setHex(color1);
        energyMat.emissive.setHex(color1);
        energyMat.emissiveIntensity = 1.55 * pwr;
        ringAMat.color.setHex(color1);
        ringAMat.emissive.setHex(color1);
        ringAMat.emissiveIntensity = 1.25 * pwr;
        ringBMat.color.setHex(color2);
        ringBMat.emissive.setHex(color2);
        ringBMat.emissiveIntensity = 1.15 * pwr;
        discMat.opacity = 0.90;
        coreGlow.visible = true;
        ringB.visible = true;
        floorAura.visible = true;
        floorRing.visible = true;
      } else {
        stoneMat.color.setHex(0x6b7078);
        stoneMat.emissive.setHex(0x000000);
        stoneMat.emissiveIntensity = 0;
        reliefMat.color.setHex(0x4b5058);
        reliefMat.emissive.setHex(0x000000);
        reliefMat.emissiveIntensity = 0;
        trimMat.color.setHex(0x363a40);
        trimMat.emissive.setHex(0x000000);
        trimMat.emissiveIntensity = 0;
        energyMat.color.setHex(lockedColor);
        energyMat.emissive.setHex(0x18181b);
        energyMat.emissiveIntensity = 0.15;
        ringAMat.color.setHex(lockedColor);
        ringAMat.emissive.setHex(0x000000);
        ringAMat.emissiveIntensity = 0;
        discMat.opacity = 0.18;
        coreGlow.visible = false;
        ringB.visible = false;
        floorAura.visible = false;
        floorRing.visible = false;
      }
    },
    animate(dt, t, phase = 0) {
      const on = ctrl.unlocked;
      const spdMul = 1 + (tierLevel - 1) * 0.12;
      ringA.rotation.z += dt * (on ? 1.25 * spdMul : 0.12);
      ringB.rotation.z -= dt * (on ? 1.85 * spdMul : 0.15);
      disc.rotation.z -= dt * (on ? 1.65 * spdMul : 0.16);
      if (on) {
        const pulse = 0.5 + 0.5 * Math.sin(t * (2.8 + tierLevel * 0.25) + phase);
        const pwr = auraPower * ctrl.genBoost;
        energyMat.emissiveIntensity = (1.35 + pulse * 0.75) * pwr;
        ringAMat.emissiveIntensity = (1.0 + pulse * 0.55) * pwr;
        coreGlowMat.opacity = 0.22 + pulse * 0.22;
        floorAuraMat.opacity = 0.26 + pulse * 0.20;
        floorRing.rotation.z += dt * 0.9 * spdMul;
      }
    }
  };

  return ctrl;
}

// ===================== HELPER =====================
export function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawLabelCanvas(lines, o) {
  const fs = o.fontSize || 48;
  const pad = 28;
  const lh = fs * 1.22;
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const fontFor = (i) => `${i === 0 ? 900 : 700} ${i === 0 ? fs : Math.round(fs * 0.78)}px "Segoe UI", Arial, sans-serif`;
  let w = 0;
  lines.forEach((l, i) => { g.font = fontFor(i); w = Math.max(w, g.measureText(l).width); });
  c.width = Math.ceil(w + pad * 2);
  c.height = Math.ceil(lh * lines.length + pad * 1.1);
  g.fillStyle = o.bg || 'rgba(255,252,245,0.95)';
  roundRect(g, 4, 4, c.width - 8, c.height - 8, 22);
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = o.accent || '#c92a1d';
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    g.font = fontFor(i);
    g.fillStyle = i === 0 ? (o.titleColor || '#1b1714') : (o.fg || '#38302a');
    g.fillText(l, c.width / 2, pad * 0.55 + lh * (i + 0.5));
  });
  return c;
}

export function setLabelSprite(sprite, lines, opts) {
  const o = opts || sprite.userData.labelOpts || {};
  sprite.userData.labelOpts = o;
  const key = lines.join('\n') + '|' + (o.accent || '') + (o.titleColor || '') + (o.bg || '');
  if (sprite.userData.labelKey === key) return;
  sprite.userData.labelKey = key;
  const c = drawLabelCanvas(lines, o);
  const tex = canvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  if (sprite.material.map) sprite.material.map.dispose();
  sprite.material.map = tex;
  sprite.material.needsUpdate = true;
  const h = (o.lineHeight || 0.42) * (lines.length + 0.45);
  sprite.scale.set(h * c.width / c.height, h, 1);
}

export function makeLabelSprite(lines, opts = {}) {
  const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false });
  const s = new THREE.Sprite(mat);
  setLabelSprite(s, lines, opts);
  return s;
}

export function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

export function disposeObject(obj) {
  disposeTree(obj);
}

// ===================== HELPER TEKSTUR REALISTIS & TAJAM =====================
export function addSurfaceGrain(g, W, H, strength = 16, seed = 1337) {
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  let s = seed >>> 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const n1 = ((s >>> 24) / 255 - 0.5) * 2 * strength;
      const n2 = Math.sin(x * 0.19 + y * 0.13) * Math.cos(x * 0.07 - y * 0.23) * (strength * 0.45);
      const delta = n1 + n2;
      const idx = (y * W + x) * 4;
      d[idx] = Math.max(0, Math.min(255, d[idx] + delta));
      d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + delta));
      d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + delta));
    }
  }
  g.putImageData(img, 0, 0);
}

export function makeBumpFromCanvas(srcCanvas, contrast = 1.7) {
  const W = srcCanvas.width;
  const H = srcCanvas.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.drawImage(srcCanvas, 0, 0);
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const v = Math.max(0, Math.min(255, 128 + (lum - 128) * contrast));
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function brushedMetalTexture(baseA = '#a9b4bc', baseB = '#7b8790', seed = 401) {
  const c = makeCanvas(256, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, baseA);
    gr.addColorStop(0.5, baseB);
    gr.addColorStop(1, baseA);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 420; i++) {
      const y = (i * 37) % H;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)';
      g.fillRect(0, y, W, 1 + (i % 2));
    }
    for (let i = 0; i < 36; i++) {
      g.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(15,18,22,0.18)';
      g.lineWidth = 1;
      const sx = (i * 53) % W;
      const sy = (i * 89) % H;
      g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + 18 + (i % 24), sy + ((i % 3) - 1) * 4); g.stroke();
    }
    addSurfaceGrain(g, W, H, 10, seed);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function woodGrainTexture(baseA, baseB, darkStripe, seed = 202) {
  const c = makeCanvas(256, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, baseA);
    gr.addColorStop(0.5, baseB);
    gr.addColorStop(1, baseA);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Serat kayu halus memanjang & sambungan papan
    for (let x = 0; x < W; x += 3) {
      g.strokeStyle = x % 6 === 0 ? darkStripe : 'rgba(255,255,255,0.06)';
      g.lineWidth = 1.2;
      g.beginPath();
      for (let y = 0; y <= H; y += 16) {
        const off = Math.sin(y * 0.045 + x * 0.14) * 2.4;
        if (y === 0) g.moveTo(x + off, y); else g.lineTo(x + off, y);
      }
      g.stroke();
    }
    g.strokeStyle = 'rgba(0,0,0,0.34)';
    g.lineWidth = 2;
    for (let x = 64; x < W; x += 64) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    addSurfaceGrain(g, W, H, 12, seed);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.9) };
}

function barkTexture() {
  const c = makeCanvas(256, 256, (g, W, H) => {
    g.fillStyle = '#4a3525';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 85; i++) {
      const x = (i * 19) % W;
      const w = 3 + (i % 7);
      g.fillStyle = i % 3 === 0 ? '#2b1d13' : i % 3 === 1 ? '#5e4430' : '#3a291c';
      g.fillRect(x, 0, w, H);
    }
    for (let i = 0; i < 55; i++) {
      const x = (i * 47) % W;
      const y = (i * 73) % H;
      g.fillStyle = i % 4 === 0 ? 'rgba(84,116,52,0.35)' : 'rgba(18,12,8,0.42)';
      g.fillRect(x, y, 6 + (i % 10), 18 + (i % 26));
    }
    addSurfaceGrain(g, W, H, 22, 303);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.3) };
}

function roofTileTexture() {
  const c = makeCanvas(256, 256, (g, W, H) => {
    g.fillStyle = '#252930';
    g.fillRect(0, 0, W, H);
    const rw = 32;
    const rh = 32;
    for (let y = 0; y < H; y += rh) {
      const off = ((y / rh) % 2) * (rw / 2);
      for (let x = -rw; x < W + rw; x += rw) {
        const gr = g.createLinearGradient(x + off, y, x + off + rw, y + rh);
        gr.addColorStop(0, '#3d444f');
        gr.addColorStop(0.5, '#2b3038');
        gr.addColorStop(1, '#171a20');
        g.fillStyle = gr;
        g.fillRect(x + off + 1, y + 1, rw - 2, rh - 2);
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.fillRect(x + off + 3, y + 2, rw - 6, 3);
      }
    }
    addSurfaceGrain(g, W, H, 13, 404);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.1) };
}

function oceanWaterTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#0c4d73');
    gr.addColorStop(0.5, '#136b8c');
    gr.addColorStop(1, '#0b476b');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Gelombang laut berlapis & riak matahari tajam
    for (let i = 0; i < 160; i++) {
      const x = (i * 97) % W;
      const y = (i * 53) % H;
      const rx = 24 + (i % 38);
      const ry = 4 + (i % 7);
      g.fillStyle = i % 3 === 0 ? 'rgba(98, 206, 232, 0.22)' : i % 3 === 1 ? 'rgba(6, 34, 58, 0.28)' : 'rgba(210, 245, 255, 0.16)';
      g.beginPath();
      g.ellipse(x, y, rx, ry, ((i % 5) - 2) * 0.06, 0, Math.PI * 2);
      g.fill();
    }
    // Garis puncak ombak terang berkilau
    for (let i = 0; i < 95; i++) {
      const x = (i * 131 + 17) % W;
      const y = (i * 83 + 9) % H;
      g.strokeStyle = i % 3 === 0 ? 'rgba(235, 252, 255, 0.42)' : 'rgba(84, 198, 224, 0.26)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x - 16, y);
      g.quadraticCurveTo(x, y - 4, x + 16, y + 1);
      g.stroke();
    }
    addSurfaceGrain(g, W, H, 9, 505);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.2) };
}

function koiPebbleTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#1d3330';
    g.fillRect(0, 0, W, H);
    const cols = ['#4e5d56', '#3d4c48', '#686b5e', '#32423d', '#7b7462', '#465e54'];
    for (let i = 0; i < 360; i++) {
      const x = (i * 113 + (i % 17) * 9) % W;
      const y = (i * 197 + (i % 13) * 11) % H;
      const rx = 10 + (i % 14);
      const ry = 7 + (i % 10);
      const rot = (i % 7) * 0.45;
      g.fillStyle = cols[i % cols.length];
      g.beginPath();
      g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(12,24,22,0.55)';
      g.lineWidth = 1.5;
      g.stroke();
      g.fillStyle = 'rgba(215,240,232,0.16)';
      g.beginPath();
      g.ellipse(x - rx * 0.22, y - ry * 0.22, rx * 0.4, ry * 0.35, rot, 0, Math.PI * 2);
      g.fill();
    }
    addSurfaceGrain(g, W, H, 15, 606);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.9) };
}

function pondWaterTexture() {
  const c = makeCanvas(256, 256, (g, W, H) => {
    const gr = g.createRadialGradient(W / 2, H / 2, 12, W / 2, H / 2, W * 0.65);
    gr.addColorStop(0, '#36b5c4');
    gr.addColorStop(0.6, '#1f8ea6');
    gr.addColorStop(1, '#146278');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Jaring kaustik sinar matahari di air kolam
    g.strokeStyle = 'rgba(205, 250, 255, 0.34)';
    g.lineWidth = 2;
    for (let i = 0; i < 42; i++) {
      const cx = (i * 67) % W;
      const cy = (i * 97) % H;
      g.beginPath();
      g.arc(cx, cy, 12 + (i % 22), 0, Math.PI * 2);
      g.stroke();
    }
    addSurfaceGrain(g, W, H, 8, 707);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

// ===================== TEKSTUR GHOST OF TSUSHIMA (REALISTIS & TAJAM) =====================
function tsushimaMeadowTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#4d7d3a');
    gr.addColorStop(0.5, '#63923c');
    gr.addColorStop(1, '#467335');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // Lapisan tanah lembap, lumut, dan semburat emas ilalang Tsushima
    for (let i = 0; i < 280; i++) {
      const x = (i * 131) % W;
      const y = (i * 227) % H;
      const r = 10 + (i % 26);
      g.fillStyle = i % 4 === 0 ? 'rgba(214, 180, 72, 0.25)' : i % 4 === 1 ? 'rgba(46, 84, 30, 0.26)' : i % 4 === 2 ? 'rgba(104, 78, 46, 0.16)' : 'rgba(185, 72, 38, 0.14)';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    // 1500 helai rumput tajam berlapis (akar gelap -> ujung cerah)
    for (let i = 0; i < 1500; i++) {
      const x = (i * 73 + (i % 13) * 9) % W;
      const y = (i * 157 + (i % 19) * 7) % H;
      const len = 6 + (i % 7);
      const lean = ((i % 5) - 2) * 1.4;
      g.strokeStyle = i % 3 === 0 ? 'rgba(232, 214, 122, 0.42)' : i % 3 === 1 ? 'rgba(34, 62, 24, 0.42)' : 'rgba(118, 168, 68, 0.38)';
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + lean, y - len);
      g.stroke();
    }
    // Guguran daun maple merah & bunga ginkgo emas
    const petals = ['#d93223', '#f5b81d', '#ff6438', '#ffe375'];
    for (let i = 0; i < 180; i++) {
      const x = (i * 211 + 19) % W;
      const y = (i * 317 + 37) % H;
      g.fillStyle = petals[i % petals.length];
      g.beginPath();
      g.ellipse(x, y, 3.2, 1.9, (i % 6) * 0.5, 0, Math.PI * 2);
      g.fill();
    }
    addSurfaceGrain(g, W, H, 18, 101);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.8) };
}

function stonePathTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#4a473f';
    g.fillRect(0, 0, W, H);
    const step = 64;
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * 32;
      for (let col = -1; col < 9; col++) {
        const x = col * step + off;
        const y = r * step;
        const sh = (r * 7 + col * 11) % 4;
        const base = sh === 0 ? '#aba596' : sh === 1 ? '#999384' : sh === 2 ? '#bab3a4' : '#8e887b';
        const bgr = g.createLinearGradient(x, y, x + step, y + step);
        bgr.addColorStop(0, base);
        bgr.addColorStop(1, '#6f6a5f');
        g.fillStyle = bgr;
        roundRect(g, x + 3, y + 3, step - 6, step - 6, 7);
        g.fill();
        // Highlight tepi batu terkena cahaya atas-kiri + bayangan celah bawah-kanan
        g.strokeStyle = 'rgba(255,250,235,0.28)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x + 6, y + step - 7); g.lineTo(x + 6, y + 6); g.lineTo(x + step - 7, y + 6);
        g.stroke();
        g.strokeStyle = 'rgba(28, 32, 22, 0.58)';
        g.lineWidth = 2.5;
        roundRect(g, x + 3, y + 3, step - 6, step - 6, 7);
        g.stroke();
        // Retakan halus alami pada sebagian batu
        if ((r + col) % 3 === 0) {
          g.strokeStyle = 'rgba(35,32,28,0.32)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(x + 16, y + 14); g.lineTo(x + 32, y + 28); g.lineTo(x + 44, y + 24);
          g.stroke();
        }
      }
    }
    // Lumut hijau alami tumbuh di sela batu kuil
    for (let i = 0; i < 65; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(72, 114, 46, 0.36)' : 'rgba(98, 138, 56, 0.24)';
      g.beginPath();
      g.ellipse((i * 89) % W, (i * 64) % H, 10 + (i % 12), 3 + (i % 4), 0, 0, Math.PI * 2);
      g.fill();
    }
    addSurfaceGrain(g, W, H, 20, 102);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 2.0) };
}

function tsushimaSkyTexture() {
  const c = makeCanvas(512, 256, (g, W, H) => {
    // Langit senja keemasan khas Ghost of Tsushima (biru tua -> pirus lembut -> emas hangat -> jingga lembut)
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0.0, '#1f4e8c');
    sky.addColorStop(0.3, '#528ec4');
    sky.addColorStop(0.48, '#b8d7d6');
    sky.addColorStop(0.58, '#ffd89b');
    sky.addColorStop(0.7, '#f29f6d');
    sky.addColorStop(1.0, '#6a8058');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // Matahari senja hangat
    const sun = g.createRadialGradient(W * 0.5, H * 0.48, 6, W * 0.5, H * 0.48, 120);
    sun.addColorStop(0, 'rgba(255, 250, 224, 1)');
    sun.addColorStop(0.3, 'rgba(255, 210, 125, 0.65)');
    sun.addColorStop(1, 'rgba(255, 165, 100, 0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H);

    // Sapuan awan lembut senja
    for (let i = 0; i < 28; i++) {
      const cx = (i * 97 + 20) % W;
      const cy = 48 + (i % 7) * 12;
      g.fillStyle = i % 2 === 0 ? 'rgba(255, 240, 210, 0.35)' : 'rgba(255, 195, 165, 0.25)';
      g.beginPath();
      g.ellipse(cx, cy, 34 + (i % 4) * 14, 7 + (i % 3) * 4, 0, 0, Math.PI * 2);
      g.fill();
    }
  });
  return canvasTexture(c);
}

export function repoWallTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    // Batu pahat benteng, tebing pantai, & kuil Tsushima realistis
    g.fillStyle = '#383632';
    g.fillRect(0, 0, W, H);
    for (let r = 0; r < 8; r++) {
      const y = r * 64;
      const off = (r % 2) * 48;
      for (let col = -1; col < 6; col++) {
        const x = col * 96 + off;
        const sh = (r * 5 + col * 7) % 4;
        const topC = sh === 0 ? '#858075' : sh === 1 ? '#747066' : sh === 2 ? '#918b7e' : '#69655c';
        const botC = sh === 0 ? '#5c5850' : sh === 1 ? '#504d46' : sh === 2 ? '#68635a' : '#4a4741';
        const bg = g.createLinearGradient(x, y, x, y + 64);
        bg.addColorStop(0, topC);
        bg.addColorStop(1, botC);
        g.fillStyle = bg;
        roundRect(g, x + 3, y + 3, 90, 58, 5);
        g.fill();
        // Pahat tepi atas terkena cahaya
        g.strokeStyle = 'rgba(255,250,240,0.22)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x + 6, y + 58); g.lineTo(x + 6, y + 6); g.lineTo(x + 90, y + 6);
        g.stroke();
        // Retakan & tekstur pahatan batu
        if ((r * 3 + col) % 2 === 0) {
          g.strokeStyle = 'rgba(24,22,20,0.34)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(x + 22, y + 18); g.lineTo(x + 48, y + 34); g.lineTo(x + 66, y + 29);
          g.stroke();
        }
      }
    }
    // Lumut organik di dasar dinding & celah lembap
    for (let i = 0; i < 48; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(62, 102, 42, 0.28)' : 'rgba(84, 122, 52, 0.22)';
      g.beginPath();
      g.ellipse((i * 73) % W, 430 + (i % 70), 18 + (i % 24), 8 + (i % 10), 0, 0, Math.PI * 2);
      g.fill();
    }
    addSurfaceGrain(g, W, H, 24, 103);
  });
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function repoWallBumpTexture() {
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#242424';
    g.fillRect(0, 0, W, H);
    for (let r = 0; r < 8; r++) {
      const y = r * 64;
      const off = (r % 2) * 48;
      for (let col = -1; col < 6; col++) {
        const x = col * 96 + off;
        const lum = 158 + ((r * 13 + col * 19) % 40);
        g.fillStyle = `rgb(${lum},${lum},${lum})`;
        roundRect(g, x + 4, y + 4, 88, 56, 5);
        g.fill();
        if ((r * 3 + col) % 2 === 0) {
          g.strokeStyle = '#404040';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(x + 22, y + 18); g.lineTo(x + 48, y + 34); g.lineTo(x + 66, y + 29);
          g.stroke();
        }
      }
    }
    addSurfaceGrain(g, W, H, 28, 104);
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function bambooCulmTexture() {
  // Tekstur batang bambu hijau beruas tajam (cincin ruas krem + bayangan ruas + serat vertikal!)
  const c = makeCanvas(256, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0.0, '#366920');
    gr.addColorStop(0.28, '#69a838');
    gr.addColorStop(0.55, '#55942d');
    gr.addColorStop(0.82, '#3d7422');
    gr.addColorStop(1.0, '#366920');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);

    // Serat vertikal halus khas kulit bambu
    for (let x = 0; x < W; x += 4) {
      g.fillStyle = x % 8 === 0 ? 'rgba(220,255,170,0.09)' : 'rgba(15,38,10,0.12)';
      g.fillRect(x, 0, 2, H);
    }

    // 4 Ruas buku bambu (node rings) yang ikonik!
    const segH = H / 4;
    for (let i = 0; i < 4; i++) {
      const ny = Math.round(i * segH + 18);
      // Gradasi gelap dekat ruas bawah
      const sg = g.createLinearGradient(0, ny - 26, 0, ny + 18);
      sg.addColorStop(0, 'rgba(20, 48, 12, 0)');
      sg.addColorStop(0.45, 'rgba(18, 42, 10, 0.42)');
      sg.addColorStop(0.62, 'rgba(218, 224, 152, 0.85)'); // Cincin ruas kuning-krem
      sg.addColorStop(0.75, 'rgba(15, 34, 8, 0.65)');     // Alur lipatan ruas
      sg.addColorStop(1, 'rgba(20, 48, 12, 0)');
      g.fillStyle = sg;
      g.fillRect(0, ny - 26, W, 44);
    }
    addSurfaceGrain(g, W, H, 16, 108);
  });
  const map = canvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  const bump = makeBumpFromCanvas(c, 2.0);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

function bambooLeafTexture() {
  // Tekstur ranting & helai daun bambu tipis lancip transparan (BUKAN bola bulat!)
  const c = makeCanvas(256, 256, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    // Ranting tipis bercabang dari pangkal bawah-tengah
    g.strokeStyle = '#3b6a22';
    g.lineWidth = 3;
    for (const [tx, ty] of [[44, 68], [212, 72], [72, 148], [186, 142], [128, 36]]) {
      g.beginPath();
      g.moveTo(W * 0.5, H * 0.82);
      g.quadraticCurveTo(W * 0.5 + (tx - W * 0.5) * 0.45, H * 0.52, tx, ty);
      g.stroke();
    }
    // Helai-helai daun bambu runcing memanjang
    const drawBlade = (cx, cy, len, wid, ang, col) => {
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(len * 0.45, -wid, len, 0);
      g.quadraticCurveTo(len * 0.45, wid, 0, 0);
      g.fill();
      g.strokeStyle = 'rgba(230,255,180,0.35)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(4, 0); g.lineTo(len * 0.85, 0); g.stroke();
      g.restore();
    };
    const greens = ['#4e962c', '#63ad37', '#3c7d22', '#7bc244', '#2f6b1b'];
    const clusters = [
      [128, 175, -1.55, 7], [78, 142, -2.35, 7], [178, 142, -0.78, 7],
      [62, 82, -2.6, 6], [194, 82, -0.52, 6], [128, 66, -1.55, 7]
    ];
    let idx = 0;
    for (const [cx, cy, baseA, cnt] of clusters) {
      for (let k = 0; k < cnt; k++) {
        const spread = (k - (cnt - 1) * 0.5) * 0.34;
        const len = 46 + ((idx * 17) % 28);
        const wid = 7 + (idx % 4);
        drawBlade(cx, cy, len, wid, baseA + spread, greens[idx % greens.length]);
        idx++;
      }
    }
  });
  const map = canvasTexture(c);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return map;
}

function helipadTexture() {
  // Tekstur landasan Helipad beton-aspal tajam dengan lingkaran kuning & huruf H besar!
  const c = makeCanvas(512, 512, (g, W, H) => {
    g.fillStyle = '#30363d';
    g.fillRect(0, 0, W, H);
    // Tekstur beton halus & sambungan panel
    g.strokeStyle = 'rgba(20, 24, 28, 0.45)';
    g.lineWidth = 4;
    for (let i = 64; i < W; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, H); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(W, i); g.stroke();
    }
    // Lingkaran keselamatan kuning-putih luar & dalam
    g.strokeStyle = '#facc15';
    g.lineWidth = 22;
    g.beginPath();
    g.arc(W / 2, H / 2, 214, 0, Math.PI * 2);
    g.stroke();

    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 6;
    g.setLineDash([28, 18]);
    g.beginPath();
    g.arc(W / 2, H / 2, 182, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    // Huruf H tegas khas Helipad internasional
    g.fillStyle = '#facc15';
    g.fillRect(166, 134, 42, 244);
    g.fillRect(304, 134, 42, 244);
    g.fillRect(166, 234, 180, 44);
    addSurfaceGrain(g, W, H, 18, 119);
  });
  const map = canvasTexture(c);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, bump: makeBumpFromCanvas(c, 1.5) };
}

function portalSwirlTexture(css) {
  const c = makeCanvas(256, 256, (g) => {
    const grd = g.createRadialGradient(128, 128, 12, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)');
    grd.addColorStop(0.35, css);
    grd.addColorStop(0.78, 'rgba(15,18,22,0.85)');
    grd.addColorStop(1, 'rgba(5,6,8,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 6;
    for (let a = 0; a < 3; a++) {
      g.beginPath();
      for (let t = 0.08; t < 0.92; t += 0.03) {
        const ang = a * (Math.PI * 2 / 3) + t * 5.2;
        const r = t * 112;
        const x = 128 + Math.cos(ang) * r;
        const y = 128 + Math.sin(ang) * r;
        if (t <= 0.08) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  });
  return canvasTexture(c);
}

function lockCanvas(text) {
  return makeCanvas(512, 300, (g) => {
    g.fillStyle = 'rgba(22,18,16,0.9)';
    roundRect(g, 6, 6, 500, 288, 24);
    g.fill();
    g.strokeStyle = '#d93223';
    g.lineWidth = 6;
    g.stroke();
    g.strokeStyle = '#ffdf6b';
    g.lineWidth = 14;
    g.beginPath();
    g.arc(256, 92, 38, Math.PI, 0);
    g.lineTo(294, 120);
    g.moveTo(218, 92);
    g.lineTo(218, 120);
    g.stroke();
    g.fillStyle = '#ffdf6b';
    roundRect(g, 192, 112, 128, 88, 12);
    g.fill();
    g.fillStyle = '#1a1410';
    g.beginPath(); g.arc(256, 148, 12, 0, Math.PI * 2); g.fill();
    g.fillRect(250, 150, 12, 28);
    g.fillStyle = '#ffffff';
    g.font = '900 32px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 250);
  });
}

// ===================== GIANT MONITOR (BEBAS Z-FIGHTING & HEMAT FPS) =====================
class GiantMonitor {
  constructor(world) {
    this.world = world;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 576;
    this.g = this.canvas.getContext('2d');
    this.tex = canvasTexture(this.canvas);
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });

    const W = 18;
    const H = W * 9 / 16;
    const z = -37;
    const y = 12.2;
    const m = world.mats;

    // Bingkai kuil kayu gelap & atap genteng Jepang + posisi layar 0.56 m di depan bingkai (ZERO z-fighting!)
    world.box(W + 1.4, H + 1.4, 0.8, m.darkWood, 0, y, z, { cast: false });
    world.box(W + 2.4, 0.45, 1.3, m.vermilion, 0, y + H / 2 + 0.85, z, { cast: false });
    world.box(W + 3.2, 0.5, 1.8, m.darkRoof, 0, y + H / 2 + 1.35, z, { cast: false });
    world.box(W + 1.6, 0.35, 1.0, m.gold, 0, y - H / 2 - 0.85, z, { cast: false });

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(W, H), this.mat);
    screen.position.set(0, y, z + 0.56);
    world.group.add(screen);

    for (const sx of [-7.2, 7.2]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.78, 7.4, 18), m.vermilion);
      col.position.set(sx, 3.7, z);
      col.castShadow = true;
      world.group.add(col);
      world.addColliderBox(sx - 0.8, 0, z - 0.8, sx + 0.8, 7.4, z + 0.8);
    }
    this.lastStructSig = '';
    this.lastCudaInt = -1;
    this.cudaTimer = 0;
    this.dirty = true;
  }

  _structSignature(data) {
    if (!data) return 'none';
    const r = computeTotalCudaRate(data);
    return `${data.role}|${data.activeGen}|${data.genUnlocked}|${r.rate}|${r.totalParts}|${data.pending.length}|${data.cleared[data.activeGen]}`;
  }

  update(dt, data) {
    // Throttle redraw papan 1024x576: perubahan struktural langsung redraw, ticker CUDA pasif maks 2 Hz (hemat 97% upload tekstur GPU!)
    this.cudaTimer += dt;
    const structSig = this._structSignature(data);
    const cudaInt = data ? Math.floor(data.cuda) : -1;
    const structChanged = structSig !== this.lastStructSig;
    const cudaChanged = cudaInt !== this.lastCudaInt && this.cudaTimer >= 0.5;
    if (this.dirty || structChanged || cudaChanged) {
      this.lastStructSig = structSig;
      this.lastCudaInt = cudaInt;
      this.cudaTimer = 0;
      this.dirty = false;
      this.draw(data);
      this.tex.needsUpdate = true;
    }
  }

  draw(data) {
    const g = this.g;
    const W = 1024;
    const H = 576;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#121814');
    bg.addColorStop(1, '#1c2a1e');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // Header merah-emas Tsushima + hijau NVIDIA
    g.fillStyle = '#c92a1d';
    g.fillRect(0, 0, W, 62);
    g.fillStyle = '#ffdf6b';
    g.fillRect(0, 58, W, 5);
    g.fillStyle = '#ffffff';
    g.font = '900 32px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('STEAL A PC  \u2022  PAPAN STATUS & 8 STASIUN PC', 24, 31);
    g.textAlign = 'right';
    g.fillStyle = '#ffdf6b';
    g.font = '900 22px "Segoe UI", Arial, sans-serif';
    g.fillText('TSUSHIMA REALM', W - 24, 31);

    if (!data) return;
    const totalRate = computeTotalCudaRate(data);
    const activeRig = (data.rigs && data.rigs[data.activeGen]) || data.components;
    const rigRate = computeCudaRate(activeRig);

    g.textAlign = 'left';
    g.fillStyle = '#ffdf6b';
    g.font = '900 22px "Segoe UI", Arial, sans-serif';
    g.fillText(`STASIUN PC #${data.activeGen} (GEN ${data.activeGen})`, 30, 94);
    SLOTS.forEach((slot, i) => {
      const y = 114 + i * 74;
      const comp = activeRig && activeRig[slot];
      const pend = data.pending.find((p) => p.slot === slot && p.gen === data.activeGen);
      g.fillStyle = comp ? 'rgba(118,185,0,0.24)' : 'rgba(255,255,255,0.06)';
      roundRect(g, 26, y, 520, 64, 12);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = comp ? '#8fe000' : pend ? '#ffbf1a' : '#4a5248';
      g.stroke();
      g.fillStyle = '#ffffff';
      g.font = '900 18px "Segoe UI", Arial, sans-serif';
      g.fillText(SLOT_NAMES[slot].toUpperCase(), 42, y + 20);
      g.font = '700 22px "Segoe UI", Arial, sans-serif';
      if (comp) {
        g.fillStyle = '#d8ffb0';
        g.fillText(componentName(slot, comp.gen, comp.brand), 42, y + 46);
        g.textAlign = 'right';
        g.fillStyle = '#ffdf6b';
        g.font = '900 20px "Segoe UI", Arial, sans-serif';
        g.fillText('GEN ' + comp.gen, 532, y + 20);
        g.textAlign = 'left';
      } else if (pend) {
        g.fillStyle = '#ffbf1a';
        g.fillText('MENUNGGU DIPASANG (E)', 42, y + 46);
      } else {
        g.fillStyle = '#8b998a';
        g.fillText('KOSONG', 42, y + 46);
      }
    });

    g.fillStyle = '#9be22a';
    g.font = '900 18px "Segoe UI", Arial, sans-serif';
    g.fillText(`${MAX_GEN} STASIUN PC (${totalRate.activeRigs}/${MAX_GEN} MENYALA)`, 30, 428);
    for (let st = 1; st <= MAX_GEN; st++) {
      const rr = computeCudaRate(data.rigs && data.rigs[st]);
      const col = (st - 1) % 4;
      const row = Math.floor((st - 1) / 4);
      const bx = 26 + col * 132;
      const by = 442 + row * 56;
      g.fillStyle = rr.full ? '#76b900' : rr.count > 0 ? '#3a5730' : '#242c24';
      roundRect(g, bx, by, 124, 48, 8);
      g.fill();
      g.strokeStyle = st === data.activeGen ? '#ffdf6b' : '#4d5c4a';
      g.lineWidth = st === data.activeGen ? 3 : 2;
      g.stroke();
      g.fillStyle = rr.full ? '#0b1608' : '#ffffff';
      g.font = '900 16px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText(`PC #${st} (${rr.count}/4)`, bx + 62, by + 17);
      g.font = '700 13px "Segoe UI", Arial, sans-serif';
      g.fillText(rr.full ? `+${rr.rate}/s` : `Gen ${st}`, bx + 62, by + 36);
    }
    g.textAlign = 'left';

    const x = 580;
    const role = ROLES[data.role] || ROLES.assassin;
    g.fillStyle = '#ffdf6b';
    g.font = '900 22px "Segoe UI", Arial, sans-serif';
    g.fillText('ROLE AKTIF', x, 92);
    g.fillStyle = role.css;
    g.fillRect(x, 108, 14, 36);
    g.fillStyle = '#ffffff';
    g.font = '900 34px "Segoe UI", Arial, sans-serif';
    g.fillText(role.name.toUpperCase(), x + 26, 128);

    g.fillStyle = '#9be22a';
    g.font = '900 20px "Segoe UI", Arial, sans-serif';
    g.fillText('GENERASI KOMPONEN', x, 174);
    g.fillStyle = '#ffffff';
    g.font = '900 26px "Segoe UI", Arial, sans-serif';
    g.fillText(`GEN ${data.activeGen} \u2022 ${GENS[data.activeGen].tier}`, x, 204);
    for (let i = 1; i <= MAX_GEN; i++) {
      const open = i <= data.genUnlocked;
      const col = (i - 1) % 4;
      const row = Math.floor((i - 1) / 4);
      const gx = x + col * 102;
      const gy = 220 + row * 34;
      g.fillStyle = i === data.activeGen ? '#76b900' : open ? '#3d6b00' : '#2c332c';
      roundRect(g, gx, gy, 94, 28, 7);
      g.fill();
      g.fillStyle = open ? '#ffffff' : '#737d72';
      g.font = '900 16px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText(open ? 'GEN ' + i : 'X', gx + 47, gy + 15);
      g.textAlign = 'left';
    }

    g.fillStyle = '#9be22a';
    g.font = '900 20px "Segoe UI", Arial, sans-serif';
    g.fillText(`PROGRES ${MAX_STAGE} STAGE (GEN ${data.activeGen})`, x, 312);
    for (let s = 1; s <= MAX_STAGE; s++) {
      const cleared = isStageCleared(data, s);
      const unlocked = isStageUnlocked(data, s);
      const bx = x + (s - 1) * 69;
      g.fillStyle = cleared ? '#76b900' : unlocked ? STAGES[s].css : '#2c332c';
      roundRect(g, bx, 330, 62, 64, 9);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = '900 20px "Segoe UI", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('S' + s, bx + 31, 350);
      if (cleared) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(bx + 19, 376); g.lineTo(bx + 28, 385); g.lineTo(bx + 44, 366);
        g.stroke();
      } else {
        g.font = '800 12px "Segoe UI", Arial, sans-serif';
        g.fillText(unlocked ? 'BUKA' : 'KUNCI', bx + 31, 378);
      }
      g.textAlign = 'left';
    }

    g.fillStyle = '#ffdf6b';
    g.font = '900 22px "Segoe UI", Arial, sans-serif';
    g.fillText('TOTAL CUDA / DETIK', x, 436);
    g.fillStyle = totalRate.full ? '#ffffff' : '#8d9b8c';
    g.font = '900 64px "Segoe UI", Arial, sans-serif';
    g.fillText('+' + totalRate.rate, x, 486);
    g.fillStyle = '#d3e2d3';
    g.font = '700 20px "Segoe UI", Arial, sans-serif';
    g.fillText(totalRate.full ? `${totalRate.activeRigs} PC aktif farming` : `Stasiun #${data.activeGen}: ${rigRate.count}/4 terpasang`, x, 526);
    g.fillText('Total CUDA: ' + formatNum(data.cuda), x, 552);
  }

  dispose() {
    this.tex.dispose();
    this.mat.dispose();
  }
}

// ===================== OPEN WORLD HUB (GHOST OF TSUSHIMA) =====================
const PORTAL_X = [-32, -19.2, -6.4, 6.4, 19.2, 32];
const PORTAL_Z = -26;
const PEDESTAL_Z = [-16.5, -11, -5.5, 0, 5.5, 11, 16.5];
const PEDESTAL_X = -25;
const KOI_POND = { x: -12.5, z: 10.5, r: 4.3 };

// Zona bebas semak & pohon agar 6 portal dungeon, 3 portal spesial, 8 PC station, monitor, kolam koi, & pantai 100% bersih!
function isClearZone(x, z) {
  if (z < -46) return true;                                  // Tebing & Laut Utara di belakang map
  if (x > -42 && x < 42 && z > -48 && z < -10) return true;  // Zona 6 Portal Dungeon + Monitor + jalan masuknya
  if (Math.abs(x) < 9.5 && z > -14 && z < 34) return true;   // Jalan utama & Halaman Spawn
  if (Math.abs(z) < 9.5 && Math.abs(x) < 42) return true;    // Jalan barat-timur
  if (x < -15 && x > -36 && Math.abs(z) < 23) return true;   // Zona 6 Pedestal Role
  if (x > 16 && x < 45 && z > -20 && z < 21) return true;    // Zona 8 PC Build Station (2 baris)
  if (x > 5 && x < 24 && z > 15 && z < 32) return true;      // Zona Armory Forge
  if (x < -5 && x > -42 && z > 15 && z < 38) return true;    // Zona Special Portal Cyber & Frostbyte
  if (x > 16 && x < 48 && z > 14 && z < 44) return true;     // Zona Special Portal 3 Volcano (100% bebas semak/bambu!)
  if (Math.hypot(x - 30.0, z - 26.5) < 18.5) return true;    // Radius bersih luas mengelilingi Special Portal 3
  if (Math.abs(x) < 11 && z > 24 && z < 44) return true;     // Zona Special Portal Museum F1
  if (Math.hypot(x - KOI_POND.x, z - KOI_POND.z) < 7.6) return true; // Zona Kolam Ikan Koi
  if (Math.hypot(x - 12.2, z - 10.5) < 5.2) return true;            // Zona Kios Katalog Skin
  if (x > -58 && x < -35 && z > -47 && z < -20) return true;        // Zona Rumah Zen Jepang (3D Ryokan)
  if (x > 42 && x < 67 && z > -43 && z < -17) return true;          // Zona Rumah Samurai Jepang (Timur-Utara)
  if (x > -66 && x < -42 && z > -5 && z < 21) return true;          // Zona Vila Jepang Barat
  return false;
}

export class HubWorld {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'hub';
    this.colliders = [];
    this.interactables = [];
    this.geoCache = new Map();
    this.time = 0;
    this.spawn = new THREE.Vector3(0, 0, 18);
    this.spawnYaw = Math.PI;
    this.bgColor = new THREE.Color(0x8fd3ff);
    this.fog = new THREE.Fog(0xbde7ff, 150, 560);
    this.waterConfig = {
      seaY: -1.55,
      swimY: -2.28,
      shoreZ: -51.4,
      minX: -410,
      maxX: 410,
      minZ: -355
    };
    this.quality = 'fhd';
    this.mats = this._makeMaterials();
    this.lanternGlows = [];
    this.koiFish = [];
    this.pondRipples = [];
    this.seaBoats = [];
    this.towerLift = null;
    this.binusPortal = null;
    this.liftGear = null;
    this.heli = null;
    this.heliUnlocked = false;
    this.heliHubLabel = null;
    this.heliPadRingMat = null;
    this.heliBeacons = [];
    this.sub = null;
    this.subBuoys = [];
    this._subScratch = new THREE.Vector3();
    this.touchPortals = [];
    this.portalCooldown = 1.4;
    this.portalLockToastCd = 0;
    this.windsock = null;
    this.lighthouseBeam = null;
    this.islandShrineHolo = null;
    this.islandShrineClaimed = false;
    this.dragonMixer = null;
    this.dragonFlames = [];
    this.dragonAltarCrystal = null;
    this.dragonShrineClaimed = false;
    this.finalBossPortals = [];
    this.extraIslands = [];
    this.extraIslandCrystals = [];
    this.extraIslandBeams = [];
    this.openWorldDragons = [];
    this._dragonTargetsBuf = [];
    this.bambooPlacements = [];
    this.himbidiHatch = null;

    this._buildSkyAndLights();
    this._buildOpenWorldTerrain();
    this._buildCloudyMountains();
    this._buildOceanBehindMap();
    this._buildSpawnCourtyard();
    this._buildKoiPond();
    this._buildNorthernPagoda();
    this._buildHelipadAndSecondIsland();
    this._buildNitroSubmarine();
    this._buildTsushimaNature();
    this._buildDungeonPortals();
    this._buildCyberPortal();
    this._buildPedestals();
    this._buildArmory();
    this._buildSkinKiosk();
    this._buildGenTerminal();
    this._buildNPC();
    this._buildSigns();
    this._buildJapaneseHouse();
    this._buildJapaneseMansions();
    this._buildHimbidiSecretHatch();
    this._buildGuidingWindLeaves();

    this.monitor = new GiantMonitor(this);
    // 8 PC Build Station (Gen 1..8) dalam 2 baris rapi di sayap timur!
    this.pcs = [];
    const pcCoords = [
      [24.5, -11.0], [24.5, -3.5], [24.5, 4.0], [24.5, 11.5],
      [36.5, -11.0], [36.5, -3.5], [36.5, 4.0], [36.5, 11.5]
    ];
    for (let g = 1; g <= MAX_GEN; g++) {
      const [px, pz] = pcCoords[g - 1];
      this.pcs.push(new PCBuildStation(game, this, new THREE.Vector3(px, 0, pz), -Math.PI / 2, g));
    }

    // Bangun Spatial Hash Grid 2D untuk semua collider Hub agar deteksi tabrakan O(1) tanpa scan linier
    attachColliderGrid(this.colliders, 12);
  }

  _makeMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const setTex = (t, rx, ry) => { t.repeat.set(rx, ry); t.anisotropy = anis; return t; };

    // Tekstur prosedural hanya dibuat untuk material yang benar-benar dipakai (hemat ~16 MB VRAM & ~500ms waktu boot!)
    const stoneTex = setTex(repoWallTexture(), 3, 2);
    const stoneBump = setTex(repoWallBumpTexture(), 3, 2);

    const vermWood = woodGrainTexture('#c92a1d', '#a61f15', 'rgba(65,10,8,0.22)', 210);
    setTex(vermWood.map, 2, 2); setTex(vermWood.bump, 2, 2);

    const dkWood = woodGrainTexture('#3b291d', '#291c14', 'rgba(12,8,5,0.34)', 211);
    setTex(dkWood.map, 2, 2); setTex(dkWood.bump, 2, 2);

    const bark = barkTexture();
    setTex(bark.map, 2, 3); setTex(bark.bump, 2, 3);

    const roof = roofTileTexture();
    setTex(roof.map, 4, 3); setTex(roof.bump, 4, 3);

    const metalTex = brushedMetalTexture('#c2ccd2', '#8f9ba3', 212);
    setTex(metalTex.map, 2, 2); setTex(metalTex.bump, 2, 2);

    const darkMetal = brushedMetalTexture('#323840', '#20252b', 213);
    setTex(darkMetal.map, 2, 2); setTex(darkMetal.bump, 2, 2);

    const pebble = koiPebbleTexture();
    setTex(pebble.map, 2.5, 2.5); setTex(pebble.bump, 2.5, 2.5);

    const bamCulm = bambooCulmTexture();
    setTex(bamCulm.map, 1, 3); setTex(bamCulm.bump, 1, 3);
    const bamLeafMap = bambooLeafTexture();
    bamLeafMap.anisotropy = anis;

    // Cache sumber tekstur file (load 1x per URL, berbagi Image/Source GPU untuk semua skala repeat — hemat 70% VRAM!)
    const texLoader = new THREE.TextureLoader();
    const sharedSources = new Map();
    const mkFloorTex = (url, rx, ry, isColor) => {
      let entry = sharedSources.get(url);
      if (!entry) {
        const clones = [];
        const base = texLoader.load(url, () => {
          for (let i = 0; i < clones.length; i++) clones[i].needsUpdate = true;
        });
        base.wrapS = base.wrapT = THREE.RepeatWrapping;
        base.repeat.set(rx, ry);
        base.anisotropy = anis;
        base.minFilter = THREE.LinearMipmapLinearFilter;
        if (isColor) base.colorSpace = THREE.SRGBColorSpace;
        entry = { base, clones };
        sharedSources.set(url, entry);
        return base;
      }
      const c = entry.base.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.anisotropy = anis;
      c.minFilter = THREE.LinearMipmapLinearFilter;
      if (isColor) c.colorSpace = THREE.SRGBColorSpace;
      if (entry.base.image && entry.base.image.complete) c.needsUpdate = true;
      entry.clones.push(c);
      return c;
    };
    // Lantai hutan daun kering & lumut realistis 3D (di-bake dari floor-clean-900000.obj + leafyfloor.jpg!)
    const cfMainMap = mkFloorTex('assets/leafy_floor_albedo.jpg', 56, 36, true);
    const cfMainNrm = mkFloorTex('assets/leafy_floor_normal.jpg', 56, 36, false);
    const cfIslMap  = mkFloorTex('assets/leafy_floor_albedo.jpg', 6.5, 6.5, true);
    const cfIslNrm  = mkFloorTex('assets/leafy_floor_normal.jpg', 6.5, 6.5, false);
    const cfRoadMap = mkFloorTex('assets/leafy_floor_albedo.jpg', 2.6, 2.6, true);
    const cfRoadNrm = mkFloorTex('assets/leafy_floor_normal.jpg', 2.6, 2.6, false);
    const cfTileMap = mkFloorTex('assets/leafy_floor_albedo.jpg', 1, 1, true);
    const cfTileNrm = mkFloorTex('assets/leafy_floor_normal.jpg', 1, 1, false);

    // Lautan & air bergaya Stronghold (biru-pirus kaustik bercahaya — diterapkan ke SEMUA laut & air di game!)
    this.oceanMap = mkFloorTex('assets/stronghold_ocean.jpg', 66, 40, true);
    this.oceanBump = mkFloorTex('assets/stronghold_ocean_normal.jpg', 66, 40, false);
    this.oceanCausticMap = mkFloorTex('assets/stronghold_ocean_caustics.jpg', 50, 30, true);
    this.pondWaterMap = mkFloorTex('assets/stronghold_ocean.jpg', 2.4, 2.4, true);
    this.pondWaterBump = mkFloorTex('assets/stronghold_ocean_normal.jpg', 2.4, 2.4, false);

    return {
      grass: new THREE.MeshStandardMaterial({
        map: cfMainMap,
        normalMap: cfMainNrm,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughness: 0.90,
        metalness: 0.02
      }),
      islandFloor: new THREE.MeshStandardMaterial({
        map: cfIslMap,
        normalMap: cfIslNrm,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughness: 0.90,
        metalness: 0.02
      }),
      road: new THREE.MeshStandardMaterial({
        map: cfRoadMap,
        normalMap: cfRoadNrm,
        normalScale: new THREE.Vector2(1.25, 1.25),
        color: 0xeae4da,
        roughness: 0.86,
        metalness: 0.03
      }),
      roadTile: new THREE.MeshStandardMaterial({
        map: cfTileMap,
        normalMap: cfTileNrm,
        normalScale: new THREE.Vector2(1.25, 1.25),
        color: 0xeee8de,
        roughness: 0.86,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      }),
      stone: new THREE.MeshStandardMaterial({ map: stoneTex, bumpMap: stoneBump, bumpScale: 0.12, roughness: 0.78 }),
      pebble: new THREE.MeshStandardMaterial({ map: pebble.map, bumpMap: pebble.bump, bumpScale: 0.08, roughness: 0.75 }),
      caveDark: new THREE.MeshBasicMaterial({ color: 0x07080a }),
      vermilion: new THREE.MeshStandardMaterial({ map: vermWood.map, bumpMap: vermWood.bump, bumpScale: 0.045, roughness: 0.42, metalness: 0.08 }),
      darkWood: new THREE.MeshStandardMaterial({ map: dkWood.map, bumpMap: dkWood.bump, bumpScale: 0.06, roughness: 0.72 }),
      darkRoof: new THREE.MeshStandardMaterial({ map: roof.map, bumpMap: roof.bump, bumpScale: 0.08, roughness: 0.55, metalness: 0.18 }),
      white: new THREE.MeshStandardMaterial({ color: 0xf4f2ea, bumpMap: metalTex.bump, bumpScale: 0.015, roughness: 0.44 }),
      pure: new THREE.MeshStandardMaterial({ color: 0xffffff, bumpMap: metalTex.bump, bumpScale: 0.012, roughness: 0.34 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xf5c23b, bumpMap: metalTex.bump, bumpScale: 0.025, emissive: 0x996500, emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.68 }),
      lantern: new THREE.MeshBasicMaterial({ color: 0xffd578 }),
      water: new THREE.MeshStandardMaterial({
        map: this.pondWaterMap,
        normalMap: this.pondWaterBump,
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0xd8ffff,
        emissive: 0x0a4957,
        emissiveIntensity: 0.28,
        roughness: 0.12,
        metalness: 0.22,
        transparent: true,
        opacity: 0.80
      }),
      ocean: new THREE.MeshStandardMaterial({
        map: this.oceanMap,
        normalMap: this.oceanBump,
        normalScale: new THREE.Vector2(0.9, 0.9),
        emissive: 0x094352,
        emissiveIntensity: 0.26,
        roughness: 0.16,
        metalness: 0.24
      }),
      oceanCaustic: new THREE.MeshBasicMaterial({
        map: this.oceanCausticMap,
        transparent: true,
        opacity: 0.30,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }),
      green: new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.4, roughness: 0.35 }),
      led: new THREE.MeshStandardMaterial({ color: 0x8fe000, emissive: 0x76b900, emissiveIntensity: 1.1 }),
      dark: new THREE.MeshStandardMaterial({ map: darkMetal.map, bumpMap: darkMetal.bump, bumpScale: 0.04, roughness: 0.48, metalness: 0.45 }),
      metal: new THREE.MeshStandardMaterial({ map: metalTex.map, bumpMap: metalTex.bump, bumpScale: 0.035, roughness: 0.28, metalness: 0.7 }),
      bark: new THREE.MeshStandardMaterial({ map: bark.map, bumpMap: bark.bump, bumpScale: 0.14, roughness: 0.92 }),
      bambooCulm: new THREE.MeshStandardMaterial({ map: bamCulm.map, bumpMap: bamCulm.bump, bumpScale: 0.09, roughness: 0.46, metalness: 0.06 }),
      bambooLeaf: new THREE.MeshStandardMaterial({ map: bamLeafMap, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.65 })
    };
  }

  geo(w, h, d) {
    const key = `${w}|${h}|${d}`;
    let g = this.geoCache.get(key);
    if (!g) { g = new THREE.BoxGeometry(w, h, d); this.geoCache.set(key, g); }
    return g;
  }

  box(w, h, d, mat, x, y, z, o = {}) {
    const m = new THREE.Mesh(this.geo(w, h, d), mat);
    m.position.set(x, y, z);
    if (o.ry) m.rotation.y = o.ry;
    m.castShadow = o.cast !== undefined ? o.cast : true;
    m.receiveShadow = o.receive !== undefined ? o.receive : true;
    (o.parent || this.group).add(m);
    if (o.collide) this.addCollider(m);
    return m;
  }

  addCollider(obj) {
    obj.updateWorldMatrix(true, true);
    const b = new THREE.Box3().setFromObject(obj);
    this.colliders.push(b);
    return b;
  }

  addColliderBox(minX, minY, minZ, maxX, maxY, maxZ) {
    const b = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
    this.colliders.push(b);
    return b;
  }

  _buildSkyAndLights() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const fallbackSky = tsushimaSkyTexture();
    const skyMat = new THREE.MeshBasicMaterial({
      map: fallbackSky,
      side: THREE.BackSide,
      fog: false,
      toneMapped: false
    });
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(460, 48, 32),
      skyMat
    );
    this.skyDome.position.y = -2;
    this.skyDome.rotation.y = 2.4;
    this.group.add(this.skyDome);

    // Muat tekstur langit anime 360° (assets/sky_anime.jpg) secara halus tanpa kedipan hitam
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
        console.warn('[HubWorld] Gagal memuat assets/sky_anime.jpg:', err);
      }
    );

    const hemi = new THREE.HemisphereLight(0xdcf2ff, 0x4f7850, 1.08);
    this.group.add(hemi);

    // Shadow map 1024x1024 tajam & sangat ringan untuk 60 FPS stabil!
    const sun = new THREE.DirectionalLight(0xfff4d6, 1.8);
    sun.position.set(32, 44, 28);
    sun.target.position.set(0, 0, -6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 2; sc.far = 140;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.group.add(sun);
    this.group.add(sun.target);
    this.sun = sun;
  }

  _buildToriiGate(x, z, ry = 0, scale = 1) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    g.scale.setScalar(scale);
    this.group.add(g);
    const colGeo = new THREE.CylinderGeometry(0.28, 0.34, 5.2, 14);
    for (const sx of [-2.5, 2.5]) {
      const col = new THREE.Mesh(colGeo, m.vermilion);
      col.position.set(sx, 2.6, 0);
      col.castShadow = true;
      g.add(col);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.55, 14), m.darkRoof);
      base.position.set(sx, 0.275, 0);
      g.add(base);
    }
    this.box(6.2, 0.32, 0.36, m.vermilion, 0, 4.35, 0, { parent: g, cast: true });
    this.box(7.2, 0.36, 0.52, m.vermilion, 0, 5.25, 0, { parent: g, cast: true });
    this.box(7.6, 0.28, 0.64, m.darkRoof, 0, 5.52, 0, { parent: g, cast: false });
    this.box(0.55, 0.9, 0.24, m.darkWood, 0, 4.82, 0, { parent: g, cast: false });
  }

  _buildStoneLantern(x, z) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    this.group.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.35, 8), m.stone);
    base.position.y = 0.175;
    g.add(base);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.15, 8), m.stone);
    post.position.y = 0.92;
    g.add(post);
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.36, 6), m.lantern);
    glow.position.y = 1.65;
    g.add(glow);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.38, 6), m.stone);
    roof.position.y = 2.0;
    g.add(roof);
    this.lanternGlows.push(glow);
  }

  _buildOpenWorldTerrain() {
    const m = this.mats;
    // Daratan Semenanjung Tsushima: z = -52..+248 (bagian utara z < -52 langsung terbuka ke Laut Luas!)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(480, 300), m.grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, 98);
    ground.receiveShadow = true;
    this.group.add(ground);

    const addRoad = (w, d, x, z, y = 0.035) => {
      // Skala UV sesuai ukuran asli (meter) agar batu jalan selalu persegi tajam & TIDAK pernah melar atau glitch dari samping!
      const geo = new THREE.PlaneGeometry(w, d);
      const uv = geo.attributes.uv;
      const su = w / 5.6;
      const sv = d / 5.6;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      }
      uv.needsUpdate = true;
      const p = new THREE.Mesh(geo, m.roadTile);
      p.rotation.x = -Math.PI / 2;
      p.position.set(x, y, z);
      p.receiveShadow = true;
      this.group.add(p);
    };
    // Jalan & pelataran dipisah rapi tanpa bidang tumpang-tindih (ZERO z-fighting dari arah mana pun!)
    addRoad(6.8, 19.5, 0, -36.5, 0.035);   // Jalan utara: dari Pelataran Dungeon (z=-26.75) sampai Dermaga Laut (z=-46.25)
    addRoad(6.8, 43.0, 0, 3.25, 0.035);    // Jalan tengah-selatan: dari Pelataran Dungeon (z=-18.25) sampai Spawn/F1 (z=24.75)
    addRoad(17.1, 6.4, -11.95, 1, 0.035);  // Jalan barat (x=-20.5..-3.4, persis menyambung ke jalan tengah & Dojo!)
    addRoad(16.1, 6.4, 11.45, 1, 0.035);   // Jalan timur (x=3.4..19.5, persis menyambung ke jalan tengah & Stasiun PC!)
    addRoad(76, 8.5, 0, -22.5, 0.035);     // Pelataran 6 Goa Dungeon (z=-26.75..-18.25)
    addRoad(22.0, 34, 30.5, 0.5, 0.035);   // Teras 8 PC Station (x=19.5..41.5, z=-16.5..17.5)
    addRoad(9.0, 36.7, -25, 0.15, 0.035);  // Teras 7 Role Dojo (x=-29.5..-20.5, z=-18.2..18.5)
    addRoad(14, 10, 14.5, 22.5, 0.035);    // Halaman Armory Forge
    addRoad(28, 12, -22, 24.5, 0.035);     // Halaman Special Portal Cyberpunk & Frostbyte
    addRoad(14, 12, 30.5, 26.5, 0.035);    // Halaman Special Portal Magma Volcano
    addRoad(14, 16, 0, 32.75, 0.035);      // Halaman Special Portal F1 Grand Prix Museum (z=24.75..40.75)

    // Cakrawala 360° dibiarkan terbuka bersih agar pegunungan & awan langit anime (assets/sky_anime.jpg) tampil penuh!

    // Batas jelajah daratan sisi selatan, barat, & timur (sisi utara z = -51 terbuka penuh ke bebatuan karang yang bisa diloncati & lautan berenang!)
    this.addColliderBox(-87, 0, 85, 87, 12, 87);
    this.addColliderBox(-87, 0, -52, -85, 12, 87);
    this.addColliderBox(85, 0, -52, 87, 12, 87);
  }

  _buildCloudyMountains() {
    // PEGUNUNGAN BERAWAN 3D (assets/cloudy_mountain.glb) mengisi cakrawala belakang kosong secara megah & hemat VRAM (shared geometry!)
    const loader = new GLTFLoader();
    loader.load(
      'assets/cloudy_mountain.glb',
      (gltf) => {
        if (!this.group || !this.group.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const proto = gltf.scene;
        proto.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mt of mats) {
            if (!mt) continue;
            mt.side = THREE.DoubleSide;
            if (mt.name === 'MountainCloud') {
              mt.transparent = true;
              mt.opacity = 0.84;
              mt.depthWrite = false;
              mt.roughness = 0.96;
              mt.emissive = new THREE.Color(0xdbeafe);
              mt.emissiveIntensity = 0.16;
            } else if (mt.name === 'MountainBase') {
              mt.color.setHex(0xdce6f0);
              mt.roughness = 0.92;
            } else if (mt.name === 'MountainCliff') {
              mt.roughness = 0.86;
              mt.metalness = 0.04;
            }
            mt.needsUpdate = true;
          }
        });

        // 4 Puncak Pegunungan Berawan: barisan utama di belakang kosong (Selatan + Barat-Daya + Tenggara) + puncak jauh di cakrawala Utara laut!
        const placements = [
          { x: 0,    y: -5.0, z: 170,  sx: 225, sy: 270, sz: 190, ry: 0.14 },
          { x: -152, y: -6.0, z: 148,  sx: 172, sy: 215, sz: 162, ry: 1.18 },
          { x: 152,  y: -6.0, z: 148,  sx: 172, sy: 220, sz: 162, ry: -1.12 },
          { x: 0,    y: -8.0, z: -405, sx: 255, sy: 290, sz: 205, ry: Math.PI + 0.18 }
        ];

        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const inst = i === 0 ? proto : proto.clone(true);
          if (i > 0) {
            inst.traverse((o) => {
              if (o.isMesh) o.userData.sharedAsset = true;
            });
          }
          inst.position.set(p.x, p.y, p.z);
          inst.rotation.y = p.ry;
          inst.scale.set(p.sx, p.sy, p.sz);
          this.group.add(inst);
        }
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/cloudy_mountain.glb:', err);
      }
    );
  }

  _buildOceanBehindMap() {
    // LAUTAN LUAS BERGAYA STRONGHOLD (Biru-Pirus Kaustik Bercahaya mengelilingi seluruh pulau & samudra!)
    const m = this.mats;

    // Permukaan lautan biru-pirus kaustik luas tak berujung (1600x960m — bisa dijelajahi Kapal Selam Nitro ke seluruh samudra!)
    const oceanPlane = new THREE.Mesh(new THREE.PlaneGeometry(1600, 960), m.ocean);
    oceanPlane.rotation.x = -Math.PI / 2;
    oceanPlane.position.set(0, -1.55, -456);
    oceanPlane.receiveShadow = true;
    this.group.add(oceanPlane);

    // Lapisan kilau kaustik Stronghold bergerak berlawanan arah agar ombak tampak hidup bercahaya!
    const oceanCausticPlane = new THREE.Mesh(new THREE.PlaneGeometry(1600, 960), m.oceanCaustic);
    oceanCausticPlane.rotation.x = -Math.PI / 2;
    oceanCausticPlane.position.set(0, -1.50, -456);
    this.group.add(oceanCausticPlane);

    // Dasar laut pirus dalam (cukup dalam di y = -7.5 agar Kapal Selam Nitro leluasa menyelam!)
    const deepBed = new THREE.Mesh(
      new THREE.PlaneGeometry(1600, 960),
      new THREE.MeshBasicMaterial({ color: 0x073b47 })
    );
    deepBed.rotation.x = -Math.PI / 2;
    deepBed.position.set(0, -7.5, -456);
    this.group.add(deepBed);

    // Buih ombak putih beranimasi yang menyapu tepi tebing pantai
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false
    });
    this.shoreFoam = new THREE.Mesh(new THREE.PlaneGeometry(480, 4.2), foamMat);
    this.shoreFoam.rotation.x = -Math.PI / 2;
    this.shoreFoam.position.set(0, -1.46, -55.4);
    this.group.add(this.shoreFoam);

    // Dinding tebing karang pantai memanjang di z = -52.2 + BEBATUAN KARANG 3D SOLID YANG BISA DILONCATI KE LAUTAN!
    this.box(480, 3.2, 3.4, m.stone, 0, -1.55, -52.4, { cast: false });
    this._coastalRockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    for (let i = -13; i <= 13; i++) {
      const rx = i * 6.2 + ((i * 7) % 3);
      if (Math.abs(rx) < 4.6) continue;           // Celah bersih Jembatan Laut
      if (rx > 7.2 && rx < 18.0) continue;        // Celah bersih Dermaga Kapal Selam Hub
      const tier = Math.abs(i) % 3;
      const rz = -52.4 - tier * 1.15;
      const sx = 2.6 + (Math.abs(i) % 3) * 0.65;
      const sz = 2.3 + ((Math.abs(i) + 1) % 2) * 0.55;
      const topY = tier === 0 ? 0.85 : (tier === 1 ? 0.32 : -0.32);
      this._addJumpableRock(rx, topY, rz, sx, 1.55, sz, i * 0.75);
      // Tambahkan batu pijakan lebih rendah di depan ombak agar perenang bisa naik/lompat kembali dari lautan!
      if (Math.abs(i) % 2 === 0) {
        this._addJumpableRock(rx + (i > 0 ? 1.1 : -1.1), -0.92, rz - 2.6, 2.2, 1.15, 2.0, i * 1.3);
      }
    }
    // Rantai batu loncatan keren di pantai barat & pantai timur (bisa lompat batu ke batu menuju lautan!)
    for (const [bx, topY, bz, sx, sz] of [
      [-12.5, 0.35, -52.8, 2.5, 2.2], [-14.2, -0.35, -56.2, 2.3, 2.1], [-16.0, -0.92, -59.5, 2.1, 2.0],
      [21.5,  0.35, -52.8, 2.5, 2.2], [23.2,  -0.35, -56.2, 2.3, 2.1], [24.8,  -0.92, -59.5, 2.1, 2.0],
      [-32.0, 0.55, -53.2, 2.7, 2.3], [-33.0, -0.45, -56.8, 2.3, 2.1], [-34.0, -0.95, -60.2, 2.0, 1.9],
      [42.0,  0.55, -53.2, 2.7, 2.3], [43.0,  -0.45, -56.8, 2.3, 2.1], [44.0,  -0.95, -60.2, 2.0, 1.9]
    ]) {
      this._addJumpableRock(bx, topY, bz, sx, 1.35, sz, bx * 0.4 + bz * 0.2);
    }

    // Tangga kayu turun-naik air di sisi timur Dermaga Kapal Selam Hub agar perenang mudah naik kembali ke dermaga!
    this.box(2.4, 0.24, 1.6, m.darkWood, 18.2, -0.45, -49.6, { cast: false });
    this.addColliderBox(16.9, -1.6, -50.6, 19.5, -0.33, -48.6);
    this.box(2.4, 0.24, 1.8, m.darkWood, 18.2, -1.02, -51.4, { cast: false });
    this.addColliderBox(16.9, -2.0, -52.5, 19.5, -0.90, -50.4);

    // Dermaga Kayu & Pagar Kuil Tebing Pantai (terbelah di tengah sebagai gerbang masuk Jembatan Pulau Menara!)
    this.box(16, 0.25, 5.2, m.darkWood, 0, 0.125, -48.5, { cast: false });
    this.addColliderBox(-8.1, -0.5, -51.1, 8.1, 0.25, -45.9);
    // Pagar kiri & kanan menyisakan celah lebar 6.8 m untuk masuk ke Jembatan Laut
    this.box(4.8, 0.14, 0.16, m.vermilion, -5.7, 1.15, -50.8, { cast: false });
    this.box(4.8, 0.14, 0.16, m.vermilion, 5.7, 1.15, -50.8, { cast: false });
    for (const px of [-7.8, -5.6, -3.4, 3.4, 5.6, 7.8]) {
      this.box(0.24, 1.32, 0.24, m.vermilion, px, 0.66, -50.8, { cast: false });
    }
    this._buildStoneLantern(-7.8, -49.2);
    this._buildStoneLantern(7.8, -49.2);
    const bridgeEntrySign = makeLabelSprite(
      ['JEMBATAN PULAU MENARA', 'Lift Rooftop \u2192 Portal Gedung BINUS'],
      { accent: '#0090da', titleColor: '#0077b6', lineHeight: 0.42 }
    );
    bridgeEntrySign.position.set(0, 4.4, -50.6);
    this.group.add(bridgeEntrySign);

    // Gerbang Torii Merah Ikonik berdiri megah di tengah ombak laut (ala Itsukushima / Ghost of Tsushima!)
    const seaTorii = new THREE.Group();
    seaTorii.position.set(-28, -1.55, -82);
    seaTorii.rotation.y = 0.24;
    seaTorii.scale.setScalar(2.1);
    this.group.add(seaTorii);
    const colGeo = new THREE.CylinderGeometry(0.28, 0.36, 5.6, 14);
    for (const sx of [-2.5, 2.5]) {
      const col = new THREE.Mesh(colGeo, m.vermilion);
      col.position.set(sx, 2.8, 0);
      seaTorii.add(col);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.56, 0.9, 12), m.stone);
      base.position.set(sx, 0.45, 0);
      seaTorii.add(base);
    }
    this.box(6.4, 0.34, 0.38, m.vermilion, 0, 4.6, 0, { parent: seaTorii, cast: false });
    this.box(7.6, 0.38, 0.56, m.vermilion, 0, 5.5, 0, { parent: seaTorii, cast: false });
    this.box(8.0, 0.3, 0.68, m.darkRoof, 0, 5.82, 0, { parent: seaTorii, cast: false });
    this.box(0.6, 0.95, 0.26, m.darkWood, 0, 5.05, 0, { parent: seaTorii, cast: false });

    // Karang raksasa (Sea Stacks) menjulang dari laut (bebas dari pulau-pulau!)
    for (const [sx, sz, rx, ry, rz] of [
      [34, -84, 5.5, 9.0, 5.0],
      [44, -92, 3.6, 5.8, 3.4],
      [-40, -90, 5.4, 10.2, 4.8],
      [110, -144, 8.2, 13.5, 6.8],
      [-124, -74, 8.2, 13.0, 7.0]
    ]) {
      const stack = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 7), m.stone);
      stack.scale.set(rx, ry, rz);
      stack.position.set(sx, -1.8 + ry * 0.45, sz);
      this.group.add(stack);
      // Rumpun bambu 3D pantai di puncak karang (menggunakan model assets/bamboo.glb!)
      const topY = -1.8 + ry * 0.84;
      this.bambooPlacements.push({
        x: sx, y: topY, z: sz,
        scaleY: 0.48 + (Math.abs(sx) % 3) * 0.08,
        scaleXZ: 0.44 + (Math.abs(sz) % 3) * 0.07,
        rotY: sx * 0.4 + sz * 0.2,
        colorIdx: Math.abs(Math.round(sx)) % 4
      });
    }

    // 2 Perahu layar kayu Jepang (Wabune) terombang-ambing halus di lautan
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xf7eed8, roughness: 0.82, side: THREE.DoubleSide });
    for (const [bx, bz, ry] of [[24, -74, -0.5], [-46, -108, 0.7]]) {
      const boat = new THREE.Group();
      boat.position.set(bx, -1.35, bz);
      boat.rotation.y = ry;
      this.group.add(boat);
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.55, 5.2, 8), m.darkWood);
      hull.rotation.z = Math.PI / 2;
      hull.scale.set(0.65, 1, 1.25);
      boat.add(hull);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8), m.darkWood);
      mast.position.set(0, 2.2, 0);
      boat.add(mast);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2), sailMat);
      sail.position.set(0, 2.6, 0.18);
      boat.add(sail);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), m.lantern);
      lamp.position.set(2.1, 0.9, 0);
      boat.add(lamp);
      this.seaBoats.push({ group: boat, baseY: -1.35, phase: bx * 0.17 });
    }
  }

  _addJumpableRock(x, topY, z, rx, ry, rz, rotY = 0) {
    // Batu karang 3D asli dengan collider padat di bagian atasnya — bisa diinjak & diloncati ke laut maupun untuk naik dari laut!
    const geo = this._coastalRockGeo || (this._coastalRockGeo = new THREE.DodecahedronGeometry(1.0, 1));
    const rk = new THREE.Mesh(geo, this.mats.stone);
    rk.scale.set(rx, ry, rz);
    rk.position.set(x, topY - ry * 0.72, z);
    rk.rotation.set(0.08, rotY, -0.06);
    rk.receiveShadow = true;
    this.group.add(rk);
    this.addColliderBox(x - rx * 0.76, -3.2, z - rz * 0.76, x + rx * 0.76, topY, z + rz * 0.76);
    return rk;
  }

  _addIslandShoreRocks(cx, cz, radius, count = 10, deckY = 0.25) {
    // Lingkaran batu karang tepi pulau yang bisa diloncati ke laut & dipakai perenang untuk memanjat kembali ke pulau!
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.22;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const rEdge = radius + 0.85;
      const rx = cx + cosA * rEdge;
      const rz = cz + sinA * rEdge;
      const topY = i % 2 === 0 ? deckY - 0.35 : deckY + 0.35;
      this._addJumpableRock(rx, topY, rz, 2.35, 1.35, 2.15, a);
      // Batu tangga rendah di air pada tiap batu genap agar sangat mudah naik dari berenang!
      if (i % 2 === 0) {
        const lx = cx + cosA * (radius + 3.2);
        const lz = cz + sinA * (radius + 3.2);
        this._addJumpableRock(lx, -0.92, lz, 2.05, 1.05, 1.95, a + 0.6);
      }
    }
  }

  _createKoiMesh(bodyHex, spotHex, scale = 1) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.22, metalness: 0.08 });
    const spotMat = new THREE.MeshStandardMaterial({ color: spotHex, roughness: 0.25 });
    const finMat = new THREE.MeshStandardMaterial({ color: bodyHex, transparent: true, opacity: 0.82, roughness: 0.35, side: THREE.DoubleSide });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0d0f12 });

    // Badan ikan koi ramping & halus (menghadap +Z)
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), bodyMat);
    body.scale.set(0.55, 0.52, 1.65);
    g.add(body);

    // Corak belang khas Koi Jepang
    const spotA = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), spotMat);
    spotA.scale.set(0.85, 0.65, 1.2);
    spotA.position.set(0, 0.06, 0.14);
    g.add(spotA);
    const spotB = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), spotMat);
    spotB.scale.set(0.75, 0.58, 1.0);
    spotB.position.set(0.03, 0.05, -0.15);
    g.add(spotB);

    // Sirip punggung & sepasang sirip dada
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), finMat);
    dorsal.position.set(0, 0.14, -0.02);
    dorsal.rotation.x = -0.5;
    dorsal.scale.set(0.25, 1, 1.5);
    g.add(dorsal);
    for (const sx of [-1, 1]) {
      const pec = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.12), finMat);
      pec.position.set(sx * 0.14, -0.03, 0.14);
      pec.rotation.set(Math.PI / 2, 0, sx * 0.55);
      g.add(pec);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), eyeMat);
      eye.position.set(sx * 0.085, 0.03, 0.34);
      g.add(eye);
    }

    // Ekor ikan koi beranimasi mengibas kiri-kanan
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0, -0.39);
    g.add(tailPivot);
    const tailFin = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 4), finMat);
    tailFin.rotation.x = -Math.PI / 2;
    tailFin.scale.set(0.22, 1.0, 1.25);
    tailFin.position.set(0, 0, -0.14);
    tailPivot.add(tailFin);

    g.scale.setScalar(scale);
    return { group: g, tailPivot };
  }

  _buildKoiPond() {
    // KOLAM IKAN KOI JEPANG YANG DETAIL & HIDUP di sisi barat-depan Spawn!
    const m = this.mats;
    const cx = KOI_POND.x;
    const cz = KOI_POND.z;
    const R = KOI_POND.r;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    this.group.add(g);

    // Dasar kolam berbatu kerikil sungai realistis
    const bed = new THREE.Mesh(new THREE.CircleGeometry(R + 0.15, 36), m.pebble);
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = 0.03;
    bed.receiveShadow = true;
    g.add(bed);

    // Permukaan air kolam pirus jernih berkilau & beriak
    const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(R, 36), m.water);
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.28;
    waterDisc.receiveShadow = true;
    g.add(waterDisc);

    // Cincin riak air putih lembut yang membesar di permukaan kolam
    for (let i = 0; i < 3; i++) {
      const rMat = new THREE.MeshBasicMaterial({ color: 0xe2fbff, transparent: true, opacity: 0.45, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.25, 24), rMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set((i - 1) * 1.4, 0.3, ((i % 2) * 2 - 1) * 1.1);
      g.add(ring);
      this.pondRipples.push({ mesh: ring, mat: rMat, phase: i * 0.33 });
    }

    // Lingkaran batu sungai berlumut mengelilingi kolam (26 batu organik)
    const rockGeo = new THREE.DodecahedronGeometry(0.55, 1);
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const dist = R + 0.05 + (i % 3) * 0.16;
      const rk = new THREE.Mesh(rockGeo, m.stone);
      rk.position.set(Math.cos(ang) * dist, 0.22 + (i % 3) * 0.08, Math.sin(ang) * dist);
      rk.scale.set(1.1 + (i % 4) * 0.28, 0.62 + (i % 3) * 0.18, 1.0 + (i % 3) * 0.24);
      rk.rotation.set(i * 0.5, ang, i * 0.3);
      rk.castShadow = i % 2 === 0;
      rk.receiveShadow = true;
      g.add(rk);
    }

    // Batu pijakan datar dari jalan utama menuju tepi kolam
    for (let i = 0; i < 4; i++) {
      const step = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.1, 10), m.road);
      step.position.set(R + 1.0 + i * 1.25, 0.05, 0.2 + Math.sin(i) * 0.4);
      step.receiveShadow = true;
      g.add(step);
    }

    // 8 Daun Teratai Hijau & 4 Bunga Teratai Mekar (Pink & Putih)
    const padMat = new THREE.MeshStandardMaterial({ color: 0x3b8a3a, roughness: 0.55 });
    const petalPink = new THREE.MeshStandardMaterial({ color: 0xff82b2, emissive: 0x5c1835, emissiveIntensity: 0.15, roughness: 0.4 });
    const petalWhite = new THREE.MeshStandardMaterial({ color: 0xfff5f8, roughness: 0.4 });
    const padCoords = [
      [-1.9, -1.6, 0.55, true, true], [-2.5, -0.7, 0.42, false, false],
      [1.8, -2.1, 0.52, true, false], [2.4, -1.2, 0.38, false, false],
      [-1.4, 2.2, 0.56, true, true], [-0.4, 2.6, 0.44, false, false],
      [2.1, 1.6, 0.48, true, false], [1.2, 2.4, 0.4, false, false]
    ];
    for (const [px, pz, pr, hasFlower, isPink] of padCoords) {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 0.04, 14, 1, false, 0.25, Math.PI * 1.85), padMat);
      pad.position.set(px, 0.3, pz);
      pad.rotation.y = px * 2.1;
      g.add(pad);
      if (hasFlower) {
        const fl = new THREE.Group();
        fl.position.set(px, 0.34, pz);
        const pMat = isPink ? petalPink : petalWhite;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const pet = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), pMat);
          pet.scale.set(0.65, 0.45, 1.4);
          pet.position.set(Math.cos(a) * 0.14, 0.04, Math.sin(a) * 0.14);
          pet.rotation.y = -a;
          fl.add(pet);
        }
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), m.gold);
        core.position.y = 0.07;
        fl.add(core);
        g.add(fl);
      }
    }

    // Jembatan Kayu Lengkung Merah Zen di sisi timur kolam
    const bridge = new THREE.Group();
    bridge.position.set(2.45, 0, 0);
    bridge.rotation.y = Math.PI / 2;
    g.add(bridge);
    for (let s = -3; s <= 3; s++) {
      const arcY = 0.42 + (1 - (s / 3.2) ** 2) * 0.42;
      this.box(1.5, 0.12, 0.48, m.darkWood, 0, arcY, s * 0.52, { parent: bridge, cast: true });
      if (Math.abs(s) === 3 || s === 0) {
        for (const sx of [-0.72, 0.72]) {
          this.box(0.12, 0.85, 0.12, m.vermilion, sx, arcY + 0.42, s * 0.52, { parent: bridge, cast: false });
        }
      }
    }
    for (const sx of [-0.72, 0.72]) {
      this.box(0.1, 0.1, 3.3, m.vermilion, sx, 1.15, 0, { parent: bridge, cast: false });
    }

    // Pancuran Bambu (Shishi-odoshi) & Lentera Batu di tepi barat-utara kolam
    this.box(0.14, 1.05, 0.14, m.darkWood, -R - 0.1, 0.52, -0.8, { parent: g, cast: false });
    const bambooPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.4, 8), m.green);
    bambooPipe.position.set(-R + 0.35, 0.88, -0.8);
    bambooPipe.rotation.z = -1.25;
    g.add(bambooPipe);
    const trickle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.045, 0.65, 8),
      new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.72 })
    );
    trickle.position.set(-R + 0.95, 0.52, -0.8);
    g.add(trickle);
    this._buildStoneLantern(cx - R - 0.7, cz + 2.3);

    // 7 Ikan Koi 3D warna-warni berenang hidup di dalam kolam!
    const koiSpecs = [
      { body: 0xffffff, spot: 0xe63222, rX: 2.3, rZ: 1.9, spd: 0.55, ph: 0.0, y: 0.18, sc: 1.05 }, // Kohaku Putih-Merah
      { body: 0xffb71c, spot: 0xff5a12, rX: 1.6, rZ: 2.4, spd: -0.48, ph: 1.2, y: 0.16, sc: 1.12 }, // Yamabuki Emas
      { body: 0xfff8f0, spot: 0x1b1e24, rX: 2.8, rZ: 2.5, spd: 0.42, ph: 2.5, y: 0.19, sc: 0.95 }, // Shiro Utsuri
      { body: 0xff5a1f, spot: 0xffffff, rX: 1.2, rZ: 1.1, spd: 0.68, ph: 3.7, y: 0.17, sc: 0.88 }, // Koi Oranye-Putih
      { body: 0xf7e7ce, spot: 0xd62820, rX: 3.1, rZ: 1.6, spd: -0.52, ph: 4.9, y: 0.18, sc: 1.0 }, // Tancho
      { body: 0xffd23f, spot: 0xfff5d6, rX: 2.0, rZ: 2.9, spd: 0.45, ph: 5.8, y: 0.16, sc: 0.96 }, // Gold Koi
      { body: 0xe83b28, spot: 0x20242a, rX: 1.4, rZ: 2.0, spd: -0.62, ph: 0.7, y: 0.19, sc: 0.92 }  // Hi Utsuri Merah-Hitam
    ];
    for (const ks of koiSpecs) {
      const koi = this._createKoiMesh(ks.body, ks.spot, ks.sc);
      g.add(koi.group);
      this.koiFish.push({ ...ks, group: koi.group, tailPivot: koi.tailPivot });
    }

    const lbl = makeLabelSprite(['KOLAM KOI TSUSHIMA', '[E] Beri Pakan Ikan Koi'], {
      accent: '#28b8c9',
      titleColor: '#0e7c8c',
      lineHeight: 0.34
    });
    lbl.position.set(0, 2.35, -R - 0.5);
    g.add(lbl);

    // Collider lembut di tengah kolam agar pemain berjalan rapi di tepi batu & jembatan
    this.addColliderBox(cx - 2.9, 0, cz - 2.9, cx + 1.5, 0.9, cz + 2.9);

    this.interactables.push({
      id: 'koi-pond',
      pos: new THREE.Vector3(cx + R + 0.8, 0, cz),
      radius: 3.4,
      label: () => '[E] Beri Pakan Ikan Koi (+10 HP Zen)',
      action: () => {
        this.game.audio.pickup();
        const p = this.game.player;
        if (p && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 10);
          this.game.combat.spawnDamageNumber(p.pos, '+10 HP Zen', 'heal');
        }
        this.game.combat.spawnBurst(new THREE.Vector3(cx, 0.5, cz), 0xffe066, 12, 3.5, 0.5, 8);
        this.game.ui.toast('Ikan koi berenang riang menyantap pakan!');
      }
    });
  }

  _buildSpawnCourtyard() {
    // Halaman Spawn Kuil Tsushima yang detail!
    const m = this.mats;
    const sx = 0;
    const sz = 18;

    // Pelataran batu segi delapan + cincin bingkai kuil
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.18, 8), m.road);
    deck.position.set(sx, 0.09, sz);
    deck.receiveShadow = true;
    this.group.add(deck);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(6.9, 0.12, 8, 8), m.stone);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(sx, 0.18, sz);
    this.group.add(rim);

    // Gerbang Torii merah menyala di utara halaman spawn menyambut ke arena dungeon
    this._buildToriiGate(0, 10.5, 0, 1.15);
    // Gerbang Torii menuju Role Dojo (barat) & 5 PC Station (timur)
    this._buildToriiGate(-15.5, 0, Math.PI / 2, 0.95);
    this._buildToriiGate(15.5, 1, Math.PI / 2, 0.95);

    // 4 Lentera Batu (Tōrō) di sudut halaman spawn + 2 di jalan menuju dungeon
    for (const [lx, lz] of [[-5.4, 13.4], [5.4, 13.4], [-5.4, 22.6], [5.4, 22.6], [-4.2, -7], [4.2, -7]]) {
      this._buildStoneLantern(lx, lz);
    }

    // Kolam batu wudhu kuil (Tsukubai) di sisi kiri spawn
    const basinX = -4.6;
    const basinZ = 18.2;
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 0.72, 16), m.stone);
    basin.position.set(basinX, 0.36, basinZ);
    basin.castShadow = true;
    this.group.add(basin);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), m.water);
    water.rotation.x = -Math.PI / 2;
    water.position.set(basinX, 0.74, basinZ);
    this.group.add(water);
    // Pancuran bambu kecil
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 8), m.green);
    spout.position.set(basinX - 0.5, 1.05, basinZ);
    spout.rotation.z = -0.8;
    this.group.add(spout);
    this.addColliderBox(basinX - 1.1, 0, basinZ - 1.1, basinX + 1.1, 1.2, basinZ + 1.1);

    // Rak Katana & Panji Kuil Merah di sisi kanan belakang spawn
    const rackX = 4.6;
    const rackZ = 19.2;
    this.box(0.14, 1.4, 0.14, m.darkWood, rackX - 0.7, 0.7, rackZ);
    this.box(0.14, 1.4, 0.14, m.darkWood, rackX + 0.7, 0.7, rackZ);
    this.box(1.7, 0.08, 0.1, m.metal, rackX, 1.05, rackZ);
    this.box(1.5, 0.08, 0.1, m.gold, rackX, 0.65, rackZ);
    // Panji kain merah Tsushima
    this.box(0.1, 4.4, 0.1, m.darkWood, -4.6, 2.2, 23.2);
    this.box(1.0, 2.6, 0.05, m.vermilion, -4.05, 2.9, 23.2, { cast: false });
    this.box(0.1, 4.4, 0.1, m.darkWood, 4.6, 2.2, 23.2);
    this.box(1.0, 2.6, 0.05, m.vermilion, 4.05, 2.9, 23.2, { cast: false });

    // Pagar batu rendah terbelah di sisi selatan spawn (membuka jalan lurus menuju Portal Museum F1!)
    this.box(2.0, 0.75, 0.45, m.stone, -3.2, 0.375, 24.5, { collide: true });
    this.box(2.0, 0.75, 0.45, m.stone, 3.2, 0.375, 24.5, { collide: true });
  }

  _buildNorthernPagoda() {
    // 1. JEMBATAN LAUT MEGAH (z = -50.5 sampai -85.0) menghubungkan Dermaga Hub ke Pulau Menara!
    const m = this.mats;
    const DECK_Y = 0.25;
    const bridgeLen = 35.0;
    const bridgeZ = -67.8;

    // Dek jembatan kayu gelap + karpet merah kuil + balok penyangga
    this.box(6.4, 0.36, bridgeLen, m.darkWood, 0, DECK_Y - 0.18, bridgeZ, { cast: false });
    this.box(2.4, 0.04, bridgeLen - 0.6, m.vermilion, 0, DECK_Y + 0.015, bridgeZ, { cast: false });
    this.box(6.8, 0.24, bridgeLen, m.stone, 0, DECK_Y - 0.44, bridgeZ, { cast: false });
    // Collider lantai jembatan & pagar sebatas tinggi pagar nyata (bisa lompat pagar langsung terjun ke laut!)
    this.addColliderBox(-3.3, -0.8, -85.5, 3.3, DECK_Y, -49.8);
    this.addColliderBox(-3.6, 0, -85.2, -3.15, DECK_Y + 1.05, -50.4);
    this.addColliderBox(3.15, 0, -85.2, 3.6, DECK_Y + 1.05, -50.4);

    // Pagar merah kuil kiri & kanan + tiang pancang ke laut + lentera jembatan
    for (const sx of [-3.15, 3.15]) {
      this.box(0.18, 0.14, bridgeLen, m.vermilion, sx, DECK_Y + 1.08, bridgeZ, { cast: false });
      this.box(0.12, 0.09, bridgeLen, m.darkWood, sx, DECK_Y + 0.56, bridgeZ, { cast: false });
    }
    const postGeo = new THREE.CylinderGeometry(0.22, 0.28, 3.8, 10);
    const finialGeo = new THREE.SphereGeometry(0.16, 10, 8);
    for (let pz = -52; pz >= -84; pz -= 4) {
      for (const sx of [-3.15, 3.15]) {
        this.box(0.22, 1.32, 0.22, m.vermilion, sx, DECK_Y + 0.66, pz, { cast: false });
        const fin = new THREE.Mesh(finialGeo, m.gold);
        fin.position.set(sx, DECK_Y + 1.38, pz);
        this.group.add(fin);
        if (Math.abs(pz) % 8 === 4) {
          const piling = new THREE.Mesh(postGeo, m.darkWood);
          piling.position.set(sx * 0.96, -1.7, pz);
          this.group.add(piling);
        }
      }
      if (pz === -56 || pz === -68 || pz === -80) {
        for (const sx of [-3.15, 3.15]) {
          const lp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.36), m.lantern);
          lp.position.set(sx, DECK_Y + 1.72, pz);
          this.group.add(lp);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.22, 4), m.darkRoof);
          cap.rotation.y = Math.PI / 4;
          cap.position.set(sx, DECK_Y + 2.04, pz);
          this.group.add(cap);
        }
      }
    }
    // Gerbang Torii Merah megah di tengah Jembatan Laut
    this._buildToriiGate(0, -67.5, 0, 1.25);

    // 2. PULAU MENARA (Walkable Island di center z = -104, permukaan datar tepat di y = 0.25!)
    const islZ = -104.0;
    const islG = new THREE.Group();
    islG.position.set(0, 0, islZ);
    this.group.add(islG);

    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(20.5, 29.5, 4.0, 24), m.stone);
    cliff.position.y = -2.1;
    islG.add(cliff);
    const grassPlateau = new THREE.Mesh(new THREE.CylinderGeometry(20.2, 20.8, 0.6, 24), m.islandFloor);
    grassPlateau.position.y = DECK_Y - 0.3;
    grassPlateau.receiveShadow = true;
    islG.add(grassPlateau);

    // Buih ombak putih melingkari pulau
    const foamRing = new THREE.Mesh(
      new THREE.RingGeometry(27.5, 32.0, 32),
      new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.5, depthWrite: false })
    );
    foamRing.rotation.x = -Math.PI / 2;
    foamRing.position.y = -1.46;
    islG.add(foamRing);

    // Jalan batu dari ujung jembatan langsung menuju Lobby Lift Menara (tanpa tumpang-tindih!)
    this.box(5.8, 0.06, 12.2, m.road, 0, DECK_Y + 0.02, -90.6, { cast: false });
    this.box(8.8, 0.08, 7.6, m.road, 0, DECK_Y + 0.03, -100.5, { cast: false });

    // Collider lantai pulau + bebatuan karang tepi yang bisa diloncati ke laut & dipanjat dari air!
    this.addColliderBox(-19.6, -1.8, -123.6, 19.6, DECK_Y, -84.2);
    this._addIslandShoreRocks(0, islZ, 20.0, 10, DECK_Y);

    // 4 Rumpun Bambu Hias di sisi kiri & kanan Pulau Menara (menggantikan pohon daun bulat!)
    const islCulmGeo = new THREE.CylinderGeometry(0.085, 0.125, 1, 8);
    const islLeafGeo = new THREE.PlaneGeometry(2.8, 2.4);
    for (const [tx, tz] of [[-12.5, -93], [12.5, -93], [-14.2, -110], [14.2, -110]]) {
      for (let k = 0; k < 7; k++) {
        const ang = (k / 7) * Math.PI * 2 + tx * 0.2;
        const rad = k === 0 ? 0 : 0.75 + (k % 3) * 0.45;
        const bx = tx + Math.cos(ang) * rad;
        const bz = tz + Math.sin(ang) * rad;
        const h = 7.5 + (k % 4) * 1.6;
        const stalk = new THREE.Mesh(islCulmGeo, m.bambooCulm);
        stalk.scale.set(1, h, 1);
        stalk.position.set(bx, DECK_Y + h * 0.5, bz);
        stalk.rotation.set(((k % 3) - 1) * 0.04, ang, (((k + 1) % 3) - 1) * 0.04);
        this.group.add(stalk);
        if (k % 2 === 0) {
          for (const ry of [ang, ang + Math.PI * 0.5]) {
            const lf = new THREE.Mesh(islLeafGeo, m.bambooLeaf);
            lf.position.set(bx, DECK_Y + h * 0.88, bz);
            lf.rotation.set(0.18, ry, 0);
            this.group.add(lf);
          }
        }
      }
      this.addColliderBox(tx - 1.1, DECK_Y, tz - 1.1, tx + 1.1, DECK_Y + 6.5, tz + 1.1);
    }
    this._buildStoneLantern(-5.2, -88.5);
    this._buildStoneLantern(5.2, -88.5);
    this._buildStoneLantern(-5.2, -97.5);
    this._buildStoneLantern(5.2, -97.5);

    // 3. MENARA BATU 3D (assets/binus_tower.glb — center x = 0, z = -110.5, naik dari y = 0.25 sampai Rooftop y = 26.0!)
    const towerZ = -110.5;
    const ROOF_Y = 26.0;
    const tg = new THREE.Group();
    tg.position.set(0, 0, towerZ);
    this.group.add(tg);

    // Fallback prosedural sementara saat assets/binus_tower.glb sedang dimuat
    const fallbackTower = new THREE.Group();
    tg.add(fallbackTower);
    this.box(11.4, 1.8, 11.4, m.stone, 0, DECK_Y + 0.9, 0, { parent: fallbackTower, cast: false });
    this.box(8.8, 23.2, 8.8, m.stone, 0, DECK_Y + 13.4, 0, { parent: fallbackTower, cast: false });

    const towerLoader = new GLTFLoader();
    towerLoader.load(
      'assets/binus_tower.glb',
      (gltf) => {
        if (!tg.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        model.position.set(0, DECK_Y, 0);
        model.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) {
            if (!mt) continue;
            mt.side = THREE.DoubleSide;
            if (mt.roughness !== undefined) mt.roughness = 0.85;
            if (mt.metalness !== undefined) mt.metalness = 0.06;
            mt.needsUpdate = true;
          }
        });
        tg.add(model);
        // Lepas menara fallback sementara (pertahankan this.mats bersama)
        if (fallbackTower.parent === tg) {
          tg.remove(fallbackTower);
          fallbackTower.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
        }
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/binus_tower.glb:', err);
      }
    );

    // Collider badan menara 3D berhenti tepat di y = 24.8 (DI BAWAH lantai rooftop y = 26.0!)
    this.addColliderBox(-5.7, DECK_Y, towerZ - 5.7, 5.7, 24.8, towerZ + 5.7);

    // 4. LIFT KACA PANORAMA 3D (menempel di sisi depan menara, x = 0, z = -102.6!)
    const liftZ = -102.6;
    const shaftH = ROOF_Y - DECK_Y + 3.4;
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x9de6ff,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide
    });
    const cyanGlow = new THREE.MeshStandardMaterial({
      color: 0x00d8ff,
      emissive: 0x00a8e8,
      emissiveIntensity: 1.25,
      roughness: 0.2
    });

    // 4 Rel baja emas vertikal dari dasar pulau hingga puncak atap lift
    for (const rx of [-1.85, 1.85]) {
      for (const rz of [liftZ - 1.75, liftZ + 1.75]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, shaftH, 10), m.gold);
        rail.position.set(rx, DECK_Y + shaftH * 0.5, rz);
        this.group.add(rail);
      }
    }
    // Lampu indikator lantai sepanjang jalur rel lift
    for (let ly = 4; ly <= 24; ly += 4) {
      this.box(0.12, 0.36, 0.24, cyanGlow, -1.85, ly, liftZ + 1.82, { cast: false });
      this.box(0.12, 0.36, 0.24, cyanGlow, 1.85, ly, liftZ + 1.82, { cast: false });
    }
    // Bingkai atas katrol lift di atas Rooftop + roda gigi berputar
    const crownY = ROOF_Y + 3.45;
    this.box(4.2, 0.32, 4.0, m.dark, 0, crownY, liftZ, { cast: false });
    this.box(4.4, 0.16, 4.2, m.gold, 0, crownY + 0.2, liftZ, { cast: false });
    this.liftGear = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.12, 8, 18), m.gold);
    this.liftGear.position.set(0, crownY + 0.65, liftZ);
    this.group.add(this.liftGear);

    // Gerbang Lobby Lift di Lantai Dasar
    this.box(4.4, 0.35, 0.45, m.dark, 0, DECK_Y + 3.4, liftZ + 1.85, { cast: false });
    this.box(4.5, 0.14, 0.52, cyanGlow, 0, DECK_Y + 3.62, liftZ + 1.85, { cast: false });
    const groundLiftSign = makeLabelSprite(
      ['LIFT MENARA', '[E] Naik ke Rooftop & Portal BINUS'],
      { accent: '#0090da', titleColor: '#0077b6', lineHeight: 0.4 }
    );
    groundLiftSign.position.set(0, DECK_Y + 4.75, liftZ + 2.0);
    this.group.add(groundLiftSign);

    // Kabin Lift 3D yang bergerak naik-turun mulus!
    const cabin = new THREE.Group();
    cabin.position.set(0, DECK_Y + 0.04, liftZ);
    this.group.add(cabin);
    this.box(3.4, 0.26, 3.2, m.dark, 0, 0.13, 0, { parent: cabin, cast: false });
    this.box(3.52, 0.1, 3.32, m.gold, 0, 0.26, 0, { parent: cabin, cast: false });
    this.box(2.6, 0.04, 2.4, cyanGlow, 0, 0.29, 0, { parent: cabin, cast: false });
    // Dinding kaca kiri, kanan, belakang (depan terbuka agar mudah masuk!)
    const sideGlassL = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.7), glassMat);
    sideGlassL.rotation.y = Math.PI / 2;
    sideGlassL.position.set(-1.66, 1.65, 0);
    cabin.add(sideGlassL);
    const sideGlassR = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.7), glassMat);
    sideGlassR.rotation.y = -Math.PI / 2;
    sideGlassR.position.set(1.66, 1.65, 0);
    cabin.add(sideGlassR);
    const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.7), glassMat);
    backGlass.position.set(0, 1.65, -1.56);
    cabin.add(backGlass);
    // Tiang sudut kabin + atap kabin bercahaya
    for (const cx of [-1.62, 1.62]) {
      for (const cz of [-1.52, 1.52]) {
        this.box(0.12, 2.85, 0.12, m.gold, cx, 1.68, cz, { parent: cabin, cast: false });
      }
    }
    this.box(3.48, 0.22, 3.28, m.dark, 0, 3.12, 0, { parent: cabin, cast: false });
    this.box(2.2, 0.1, 2.0, m.lantern, 0, 2.98, 0, { parent: cabin, cast: false });

    this.towerLift = {
      cabin,
      liftZ,
      groundY: DECK_Y + 0.04,
      roofY: ROOF_Y + 0.02,
      y: DECK_Y + 0.04,
      startY: DECK_Y + 0.04,
      targetY: DECK_Y + 0.04,
      moving: false,
      t: 0,
      dur: 3.1,
      dir: 'up'
    };

    // Interactable Lift Lantai Dasar (Pulau)
    this.interactables.push({
      id: 'tower-lift-ground',
      pos: new THREE.Vector3(0, DECK_Y, -99.4),
      radius: 4.2,
      label: () => (this.towerLift.moving ? 'Lift sedang bergerak ke Rooftop...' : '[E] Naik Lift Menara ke Rooftop (Portal BINUS)'),
      action: () => this.startTowerLift('up')
    });

    // 5. ROOFTOP OBSERVASI PANORAMA (y = 26.0, 19 x 19.5 m!)
    const roofMinX = -9.5;
    const roofMaxX = 9.5;
    const roofMinZ = -120.0;
    const roofMaxZ = -100.5;
    const roofCenterZ = (roofMinZ + roofMaxZ) * 0.5; // -110.25
    const roofW = roofMaxX - roofMinX; // 19.0
    const roofD = roofMaxZ - roofMinZ; // 19.5

    // Pelat lantai Rooftop batu + pinggiran emas + karpet sky-blue ke Portal BINUS
    this.box(roofW, 1.2, roofD, m.stone, 0, ROOF_Y - 0.6, roofCenterZ, { cast: false });
    this.box(roofW - 0.8, 0.12, roofD - 0.8, m.road, 0, ROOF_Y - 0.04, roofCenterZ, { cast: false });
    this.box(roofW + 0.4, 0.24, roofD + 0.4, m.dark, 0, ROOF_Y - 0.22, roofCenterZ, { cast: false });
    this.box(3.4, 0.05, 11.2, cyanGlow, 0, ROOF_Y + 0.02, -109.5, { cast: false });

    // Collider lantai Rooftop + 4 pagar pengaman sekeliling (pemain aman & tidak bisa jatuh!)
    this.addColliderBox(roofMinX - 0.2, ROOF_Y - 1.2, roofMinZ - 0.2, roofMaxX + 0.2, ROOF_Y, roofMaxZ + 0.2);
    this.addColliderBox(roofMinX - 0.6, ROOF_Y, roofMinZ - 0.4, roofMinX + 0.3, ROOF_Y + 3.2, roofMaxZ + 0.4);
    this.addColliderBox(roofMaxX - 0.3, ROOF_Y, roofMinZ - 0.4, roofMaxX + 0.6, ROOF_Y + 3.2, roofMaxZ + 0.4);
    this.addColliderBox(roofMinX - 0.6, ROOF_Y, roofMinZ - 0.5, roofMaxX + 0.6, ROOF_Y + 3.2, roofMinZ + 0.4);
    this.addColliderBox(roofMinX - 0.6, ROOF_Y, roofMaxZ - 0.4, roofMaxX + 0.6, ROOF_Y + 3.2, roofMaxZ + 0.5);

    // Pagar pengaman batu-besi gelap serasi Menara Batu 3D + 4 lentera sudut Rooftop
    this.box(roofW, 0.16, 0.22, m.dark, 0, ROOF_Y + 1.12, roofMinZ + 0.15, { cast: false });
    this.box(roofW, 0.16, 0.22, m.dark, 0, ROOF_Y + 1.12, roofMaxZ - 0.15, { cast: false });
    this.box(0.22, 0.16, roofD, m.dark, roofMinX + 0.15, ROOF_Y + 1.12, roofCenterZ, { cast: false });
    this.box(0.22, 0.16, roofD, m.dark, roofMaxX - 0.15, ROOF_Y + 1.12, roofCenterZ, { cast: false });
    for (let rx = -9; rx <= 9; rx += 3) {
      this.box(0.32, 1.24, 0.32, m.stone, rx, ROOF_Y + 0.62, roofMinZ + 0.15, { cast: false });
      this.box(0.32, 1.24, 0.32, m.stone, rx, ROOF_Y + 0.62, roofMaxZ - 0.15, { cast: false });
    }
    for (let rz = -119; rz <= -101; rz += 3) {
      this.box(0.32, 1.24, 0.32, m.stone, roofMinX + 0.15, ROOF_Y + 0.62, rz, { cast: false });
      this.box(0.32, 1.24, 0.32, m.stone, roofMaxX - 0.15, ROOF_Y + 0.62, rz, { cast: false });
    }
    for (const [lx, lz] of [[roofMinX + 0.5, roofMinZ + 0.5], [roofMaxX - 0.5, roofMinZ + 0.5], [roofMinX + 0.5, roofMaxZ - 0.5], [roofMaxX - 0.5, roofMaxZ - 0.5]]) {
      this.box(0.55, 1.6, 0.55, m.stone, lx, ROOF_Y + 0.8, lz, { cast: false });
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.54, 0.48), m.lantern);
      glow.position.set(lx, ROOF_Y + 1.85, lz);
      this.group.add(glow);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.34, 4), m.darkRoof);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(lx, ROOF_Y + 2.28, lz);
      this.group.add(cap);
    }

    // Tiang tombol panggil Lift di Rooftop
    this.box(0.55, 1.6, 0.55, m.dark, 2.75, ROOF_Y + 0.8, -103.5, { cast: false });
    this.box(0.32, 0.32, 0.12, cyanGlow, 2.75, ROOF_Y + 1.25, -103.82, { cast: false });
    const roofLiftSign = makeLabelSprite(['LIFT TURUN', '[E] Kembali ke Pulau'], { accent: '#f5a623', titleColor: '#d97706', lineHeight: 0.36 });
    roofLiftSign.position.set(2.75, ROOF_Y + 2.65, -103.5);
    this.group.add(roofLiftSign);

    this.interactables.push({
      id: 'tower-lift-roof',
      pos: new THREE.Vector3(0, ROOF_Y, liftZ),
      radius: 3.5,
      label: () => (this.towerLift.moving ? 'Lift sedang bergerak turun...' : '[E] Turun Lift ke Pulau Menara'),
      action: () => this.startTowerLift('down')
    });

    // 6. PORTAL BARU DI ROOFTOP: PORTAL ARC DE TRIOMPHE GEDUNG BINUS UNIVERSITY! (Sentuh langsung masuk!)
    const bpZ = -115.2;
    const bpG = new THREE.Group();
    bpG.position.set(0, ROOF_Y, bpZ);
    this.group.add(bpG);

    const binusArc = createArcPortalVisual(bpG, {
      scale: 0.86,
      color1: 0x0090da,
      color2: 0xf5a623,
      css: '#0090da',
      stoneHex: 0xe8e4db,
      reliefHex: 0xb6b2a8,
      trimHex: 0x2b5c8a,
      auraPower: 1.5,
      tierLevel: 5
    });

    // Collider 2 pilar kiri & kanan monumen Rooftop (tengah lengkungan 100% terbuka untuk langsung masuk!)
    this.addColliderBox(-3.65, ROOF_Y, bpZ - 1.7, -1.35, ROOF_Y + 8.5, bpZ + 1.7);
    this.addColliderBox(1.35, ROOF_Y, bpZ - 1.7, 3.65, ROOF_Y + 8.5, bpZ + 1.7);

    const binusSign = makeLabelSprite(
      ['PORTAL ROOFTOP', 'GEDUNG BINUS UNIVERSITY', 'Masuki Portal \u2192 Kampus BINUS & HIMTI'],
      { accent: '#0090da', titleColor: '#0077b6', lineHeight: 0.48 }
    );
    binusSign.position.set(0, 9.7, 0.5);
    bpG.add(binusSign);

    this.binusPortal = { visual: binusArc };
    this.touchPortals.push({
      id: 'rooftop-binus-portal',
      pos: new THREE.Vector3(0, ROOF_Y, bpZ),
      ry: 0,
      halfW: 1.45,
      halfD: 1.35,
      maxY: 3.8,
      isUnlocked: () => true,
      enter: () => this.game.enterBinusMap()
    });
  }

  startTowerLift(dir) {
    const lift = this.towerLift;
    if (!lift || lift.moving) return;
    lift.dir = dir;
    lift.moving = true;
    lift.t = 0;
    if (dir === 'up') {
      lift.startY = lift.groundY;
      lift.targetY = lift.roofY;
    } else {
      lift.startY = lift.roofY;
      lift.targetY = lift.groundY;
    }
    lift.y = lift.startY;
    lift.cabin.position.y = lift.y;
    if (this.game && this.game.audio) this.game.audio.powerOn();
    if (this.game && this.game.ui) {
      this.game.ui.toast(
        dir === 'up'
          ? 'Lift Menara naik ke Rooftop Observasi (Portal Gedung BINUS)...'
          : 'Lift Menara turun kembali ke Pulau Menara...',
        2600
      );
    }
  }

  setLiftFloor(atRooftop) {
    const lift = this.towerLift;
    if (!lift) return;
    lift.moving = false;
    lift.t = 0;
    lift.y = atRooftop ? lift.roofY : lift.groundY;
    lift.targetY = lift.y;
    lift.cabin.position.y = lift.y;
  }

  isLiftRiding() {
    return !!(this.towerLift && this.towerLift.moving);
  }

  // ===================== HELIPAD, HELIKOPTER 3D, & PULAU KE-2 (PULAU MERCUSUAR) =====================
  _buildHelipadPlatform(px, pz, padMat, ringMat, y = 0.25) {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    this.group.add(g);

    // Landasan beton segi-16 menonjol rapi dengan tekstur "H" kuning tajam
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.9, 0.28, 24), m.dark);
    base.position.y = y - 0.14;
    base.receiveShadow = true;
    g.add(base);
    const topDisc = new THREE.Mesh(new THREE.CircleGeometry(5.35, 32), padMat);
    topDisc.rotation.x = -Math.PI / 2;
    topDisc.position.y = y + 0.015;
    topDisc.receiveShadow = true;
    g.add(topDisc);

    // Cincin status bercahaya mengelilingi helipad (merah saat terkunci, hijau saat terbuka!)
    const statusRing = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.12, 10, 36), ringMat);
    statusRing.rotation.x = Math.PI / 2;
    statusRing.position.y = y + 0.06;
    g.add(statusRing);

    // 8 Lampu suar landasan berkedip mengelilingi tepi helipad
    const lampGeo = new THREE.SphereGeometry(0.16, 10, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const lamp = new THREE.Mesh(lampGeo, bMat);
      lamp.position.set(Math.cos(a) * 5.6, y + 0.22, Math.sin(a) * 5.6);
      g.add(lamp);
      this.heliBeacons.push({ mat: bMat, phase: i * 0.78 });
    }
    this.addColliderBox(px - 5.6, -0.6, pz - 5.6, px + 5.6, y, pz + 5.6);
    return g;
  }

  _buildHelicopterMesh() {
    const g = new THREE.Group();
    const m = this.mats;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.28, metalness: 0.45 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.26, metalness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c222b, roughness: 0.35, metalness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.7,
      transparent: true,
      opacity: 0.78
    });
    const redGlow = new THREE.MeshBasicMaterial({ color: 0xff2233 });
    const greenGlow = new THREE.MeshBasicMaterial({ color: 0x22ff66 });

    // Sepasang ski pendaratan baja (landing skids)
    for (const sx of [-1.25, 1.25]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 4.4, 10), m.metal);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.12, 0.1);
      g.add(skid);
      for (const sz of [-0.95, 1.05]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.88, 8), darkMat);
        strut.position.set(sx * 0.85, 0.5, sz);
        strut.rotation.z = sx > 0 ? 0.3 : -0.3;
        g.add(strut);
      }
    }

    // Badan utama helikopter aerodinamis (menghadap +Z)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.55, 3.8), bodyMat);
    hull.position.set(0, 1.55, 0.1);
    hull.castShadow = true;
    g.add(hull);
    // Strip livery putih-emas di samping badan
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.28, 3.65), whiteMat);
    stripe.position.set(0, 1.32, 0.1);
    g.add(stripe);
    const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.09, 3.66), m.gold);
    goldTrim.position.set(0, 1.14, 0.1);
    g.add(goldTrim);

    // Hidung kokpit melengkung + kaca kokpit panorama
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.06, 18, 12), bodyMat);
    nose.scale.set(1.0, 0.72, 1.25);
    nose.position.set(0, 1.38, 1.92);
    g.add(nose);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.98, 18, 12), glassMat);
    canopy.scale.set(0.96, 0.66, 1.15);
    canopy.position.set(0, 1.78, 1.72);
    g.add(canopy);
    // Jendela samping kokpit
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.62, 1.45), glassMat);
    sideWin.position.set(0, 1.78, 0.65);
    g.add(sideWin);
    // Lampu sorot hidung
    const headLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), m.lantern);
    headLight.position.set(0, 1.05, 3.12);
    g.add(headLight);

    // Sayap kecil lampu navigasi merah (kiri) & hijau (kanan)
    const stubWing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.65), darkMat);
    stubWing.position.set(0, 1.32, -0.2);
    g.add(stubWing);
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), redGlow);
    navL.position.set(-1.72, 1.35, -0.2);
    g.add(navL);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), greenGlow);
    navR.position.set(1.72, 1.35, -0.2);
    g.add(navR);

    // Buntut ekor ramping + sirip ekor tegak + rotor ekor berputar
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 4.2, 12), bodyMat);
    tailBoom.rotation.x = Math.PI / 2;
    tailBoom.position.set(0, 1.65, -3.55);
    g.add(tailBoom);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 0.85), whiteMat);
    tailFin.position.set(0, 2.25, -5.45);
    tailFin.rotation.x = -0.22;
    g.add(tailFin);
    const tailStab = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 0.45), darkMat);
    tailStab.position.set(0, 1.68, -4.65);
    g.add(tailStab);

    const tailRotor = new THREE.Group();
    tailRotor.position.set(0.2, 2.28, -5.48);
    g.add(tailRotor);
    const trBladeA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.35, 0.14), darkMat);
    const trBladeB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 1.35), darkMat);
    tailRotor.add(trBladeA, trBladeB);

    // Rumah mesin atas & tiang baling-baling utama
    const engineCowling = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 2.2), darkMat);
    engineCowling.position.set(0, 2.52, -0.1);
    g.add(engineCowling);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.72, 12), m.metal);
    mast.position.set(0, 3.05, 0.15);
    g.add(mast);

    // Baling-baling utama 4 bilah + efek piringan buram saat terbang cepat!
    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 3.38, 0.15);
    g.add(mainRotor);
    const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.2, 12), m.gold);
    mainRotor.add(hubCap);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 4.4), darkMat);
      blade.rotation.y = (i * Math.PI) / 2;
      blade.position.set(Math.sin((i * Math.PI) / 2) * 2.15, 0.04, Math.cos((i * Math.PI) / 2) * 2.15);
      mainRotor.add(blade);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.055, 0.35), m.gold);
      tip.rotation.y = (i * Math.PI) / 2;
      tip.position.set(Math.sin((i * Math.PI) / 2) * 4.2, 0.04, Math.cos((i * Math.PI) / 2) * 4.2);
      mainRotor.add(tip);
    }
    const blurMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
    const rotorBlur = new THREE.Mesh(new THREE.RingGeometry(0.5, 4.35, 32), blurMat);
    rotorBlur.rotation.x = -Math.PI / 2;
    rotorBlur.position.y = 0.02;
    mainRotor.add(rotorBlur);

    return { group: g, mainRotor, tailRotor, blurMat };
  }

  _buildHelipadAndSecondIsland() {
    const m = this.mats;
    const DECK_Y = 0.25;
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const hpTex = helipadTexture();
    hpTex.map.anisotropy = anis;
    hpTex.bump.anisotropy = anis;
    const padMat = new THREE.MeshStandardMaterial({ map: hpTex.map, bumpMap: hpTex.bump, bumpScale: 0.05, roughness: 0.62 });

    // 1. HELIPAD A DI PANTAI TIMUR-UTARA BINUSIAN LAB (x = 28, z = -42.5)
    const hubPad = new THREE.Vector3(28, DECK_Y, -42.5);
    this.heliPadRingMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, emissive: 0xe11d48, emissiveIntensity: 1.1, roughness: 0.25 });
    this._buildHelipadPlatform(hubPad.x, hubPad.z, padMat, this.heliPadRingMat, DECK_Y);

    // Tiang windsock (penunjuk arah angin oranye-putih) di samping Helipad Hub
    const wsPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.6, 8), m.metal);
    wsPole.position.set(hubPad.x + 6.4, 2.3, hubPad.z - 2.4);
    this.group.add(wsPole);
    this.windsock = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 1.5, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6, side: THREE.DoubleSide })
    );
    this.windsock.rotation.z = Math.PI / 2;
    this.windsock.position.set(hubPad.x + 7.2, 4.35, hubPad.z - 2.4);
    this.group.add(this.windsock);

    this.heliHubLabel = makeLabelSprite(
      ['HELIPAD BINUSIAN LAB', 'TERKUNCI', 'Selesaikan Portal Stage 1 dulu!'],
      { accent: '#e11d48', titleColor: '#e11d48', lineHeight: 0.42 }
    );
    this.heliHubLabel.position.set(hubPad.x, 7.6, hubPad.z);
    this.group.add(this.heliHubLabel);

    this.interactables.push({
      id: 'heli-pad-hub',
      pos: new THREE.Vector3(hubPad.x, DECK_Y, hubPad.z),
      radius: 6.2,
      label: () => {
        if (!this.heliUnlocked) return 'Helikopter Terkunci — Selesaikan Dungeon Portal Stage 1 (Memory Lane) dulu!';
        if (!this.heli || this.isHeliRiding()) return '';
        const d = Math.hypot(this.heli.group.position.x - hubPad.x, this.heli.group.position.z - hubPad.z);
        return d > 11 ? '[E] Panggil Helikopter ke Helipad Binusian Lab' : '';
      },
      action: () => this.recallHelicopterTo(hubPad, Math.PI * 0.78, 'Helipad Binusian Lab')
    });

    // 2. PULAU KE-2 DI LAUT TIMUR-UTARA: PULAU MERCUSUAR (center x = 76, z = -106, radius 23 m!)
    const islX = 76;
    const islZ = -106;
    const islG = new THREE.Group();
    islG.position.set(islX, 0, islZ);
    this.group.add(islG);

    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(23.2, 33.5, 4.2, 28), m.stone);
    cliff.position.y = -2.15;
    islG.add(cliff);
    const grassTop = new THREE.Mesh(new THREE.CylinderGeometry(22.8, 23.4, 0.6, 28), m.islandFloor);
    grassTop.position.y = DECK_Y - 0.3;
    grassTop.receiveShadow = true;
    islG.add(grassTop);
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(31.5, 36.5, 36),
      new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.5, depthWrite: false })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = -1.46;
    islG.add(foam);

    // Collider lantai walkable Pulau 2 + bebatuan tepi pantai yang bisa diloncati ke laut!
    this.addColliderBox(islX - 22.2, -1.8, islZ - 22.2, islX + 22.2, DECK_Y, islZ + 22.2);
    this._addIslandShoreRocks(islX, islZ, 22.6, 12, DECK_Y);

    // Helipad B di sisi barat Pulau 2 (x = 64, z = -102)
    const islPad = new THREE.Vector3(64, DECK_Y, -102);
    const padBRingMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.15, roughness: 0.25 });
    this._buildHelipadPlatform(islPad.x, islPad.z, padMat, padBRingMat, DECK_Y);

    const padBLabel = makeLabelSprite(
      ['HELIPAD PULAU MERCUSUAR', 'Pulau Rahasia #2', '[E] Kendarai / Panggil Helikopter'],
      { accent: '#22c55e', titleColor: '#15803d', lineHeight: 0.4 }
    );
    padBLabel.position.set(islPad.x, 7.6, islPad.z);
    this.group.add(padBLabel);

    this.interactables.push({
      id: 'heli-pad-island2',
      pos: new THREE.Vector3(islPad.x, DECK_Y, islPad.z),
      radius: 6.2,
      label: () => {
        if (!this.heliUnlocked || !this.heli || this.isHeliRiding()) return '';
        const d = Math.hypot(this.heli.group.position.x - islPad.x, this.heli.group.position.z - islPad.z);
        return d > 11 ? '[E] Panggil Helikopter ke Helipad Pulau Mercusuar' : '';
      },
      action: () => this.recallHelicopterTo(islPad, -Math.PI * 0.22, 'Helipad Pulau Mercusuar')
    });

    // Jalan batu menghubungkan Helipad B -> Altar Pulau -> Mercusuar & Gazebo
    this.box(16, 0.06, 4.2, m.road, 75, DECK_Y + 0.02, -105, { cast: false });
    this.box(4.2, 0.06, 15, m.road, 78, DECK_Y + 0.025, -100, { cast: false });

    // Mercusuar (Lighthouse) ikonik belang merah-putih dengan lampu sorot berputar!
    const lhX = 87;
    const lhZ = -114;
    const lhG = new THREE.Group();
    lhG.position.set(lhX, DECK_Y, lhZ);
    this.group.add(lhG);
    const lhRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
    const lhWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    for (let seg = 0; seg < 6; seg++) {
      const rBot = 3.0 - seg * 0.24;
      const rTop = 2.76 - seg * 0.24;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 2.8, 18), seg % 2 === 0 ? lhWhite : lhRed);
      cyl.position.y = 1.4 + seg * 2.8;
      lhG.add(cyl);
    }
    const deckGal = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.1, 0.45, 18), m.dark);
    deckGal.position.y = 17.0;
    lhG.add(deckGal);
    const lampGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 2.2, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff3a8, transparent: true, opacity: 0.85 })
    );
    lampGlass.position.y = 18.3;
    lhG.add(lampGlass);
    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.8, 16), lhRed);
    lhCap.position.y = 20.3;
    lhG.add(lhCap);

    // Berkas cahaya Mercusuar 3D berputar menyapu lautan!
    const beamPivot = new THREE.Group();
    beamPivot.position.y = 18.3;
    lhG.add(beamPivot);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe878, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const dir of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(3.8, 28, 14, 1, true), beamMat);
      cone.rotation.z = dir * (Math.PI / 2);
      cone.position.x = dir * 14.5;
      beamPivot.add(cone);
    }
    this.lighthouseBeam = beamPivot;
    this.addColliderBox(lhX - 3.1, DECK_Y, lhZ - 3.1, lhX + 3.1, DECK_Y + 18, lhZ + 3.1);

    // Gazebo Kayu Santai di sisi tenggara Pulau 2 (x = 83, z = -93)
    const gzX = 83;
    const gzZ = -93;
    this.box(7.0, 0.36, 7.0, m.darkWood, gzX, DECK_Y + 0.18, gzZ, { cast: false });
    this.addColliderBox(gzX - 3.6, DECK_Y - 0.2, gzZ - 3.6, gzX + 3.6, DECK_Y + 0.36, gzZ + 3.6);
    for (const dx of [-3.1, 3.1]) {
      for (const dz of [-3.1, 3.1]) {
        this.box(0.28, 3.8, 0.28, m.vermilion, gzX + dx, DECK_Y + 2.1, gzZ + dz, { cast: false });
      }
    }
    const gzRoof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.1, 4), m.darkRoof);
    gzRoof.rotation.y = Math.PI / 4;
    gzRoof.position.set(gzX, DECK_Y + 4.9, gzZ);
    this.group.add(gzRoof);

    // Altar Berkah Pulau Rahasia di tengah Pulau 2 (x = 76, z = -106)
    const shX = 76;
    const shZ = -106;
    const shBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.9, 12), m.stone);
    shBase.position.set(shX, DECK_Y + 0.45, shZ);
    this.group.add(shBase);
    this.addColliderBox(shX - 1.6, DECK_Y, shZ - 1.6, shX + 1.6, DECK_Y + 1.8, shZ + 1.6);
    this.islandShrineHolo = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62, 0),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x22c55e, emissiveIntensity: 1.4, roughness: 0.15 })
    );
    this.islandShrineHolo.position.set(shX, DECK_Y + 2.2, shZ);
    this.group.add(this.islandShrineHolo);
    const shLbl = makeLabelSprite(['ALTAR PULAU MERCUSUAR', '[E] Klaim Berkah Pulau (+CUDA & Heal)'], { accent: '#22c55e', titleColor: '#15803d', lineHeight: 0.36 });
    shLbl.position.set(shX, DECK_Y + 3.6, shZ);
    this.group.add(shLbl);
    this.interactables.push({
      id: 'island2-shrine',
      pos: new THREE.Vector3(shX, DECK_Y, shZ + 2.3),
      radius: 3.4,
      label: () => (this.islandShrineClaimed ? '[E] Pulihkan HP 100% di Altar Pulau' : '[E] Klaim Berkah Pulau (+300×Gen CUDA & +100×Gen Scrap & Heal)'),
      action: () => {
        const g = this.game;
        const p = g.player;
        if (p) {
          p.hp = p.maxHp;
          p.stamina = 100;
          g.combat.spawnDamageNumber(p.pos, 'HP PENUH!', 'heal');
        }
        if (g.coop && g.coop.active && g.player2) {
          g.player2.hp = g.player2.maxHp;
          g.player2.stamina = 100;
          g.combat.spawnDamageNumber(g.player2.pos, 'HP PENUH!', 'heal');
        }
        g.combat.spawnBurst(new THREE.Vector3(shX, DECK_Y + 2.0, shZ), 0x22c55e, 18, 7, 0.85);
        if (!this.islandShrineClaimed) {
          this.islandShrineClaimed = true;
          const gen = g.data.activeGen || 1;
          const cBonus = 300 * gen;
          const sBonus = 100 * gen;
          g.data.cuda += cBonus;
          g.data.scrap += sBonus;
          g.audio.victory();
          g.ui.popup({
            kicker: 'BERKAH PULAU MERCUSUAR!',
            title: `+${formatNum(cBonus)} CUDA & +${formatNum(sBonus)} Scrap`,
            sub: 'HP & Stamina pulih 100%!',
            color: '#22c55e'
          });
        } else {
          g.audio.pickup();
          g.ui.toast('HP & Stamina pulih 100%!');
        }
      }
    });

    // 3 Peti Harta Pulau di sekeliling Pulau 2
    const chestCoords = [[83, -93], [88, -100], [91, -104]];
    chestCoords.forEach(([cx, cz], idx) => {
      const cy = idx === 0 ? DECK_Y + 0.36 : DECK_Y;
      const cg = new THREE.Group();
      cg.position.set(cx, cy, cz);
      this.group.add(cg);
      this.box(1.3, 0.72, 0.9, m.darkWood, 0, 0.36, 0, { parent: cg, cast: false });
      const band = this.box(1.36, 0.14, 0.96, m.gold, 0, 0.56, 0, { parent: cg, cast: false });
      const clbl = makeLabelSprite(['PETI PULAU', '[E] Buka'], { accent: '#f5b81d', titleColor: '#b45309', lineHeight: 0.32 });
      clbl.position.set(0, 1.55, 0);
      cg.add(clbl);
      let opened = false;
      this.interactables.push({
        id: 'island2-chest-' + idx,
        pos: new THREE.Vector3(cx, cy, cz),
        radius: 3.1,
        label: () => (opened ? '' : '[E] Buka Peti Harta Pulau'),
        action: () => {
          if (opened) return;
          opened = true;
          band.visible = false;
          clbl.visible = false;
          const gen = this.game.data.activeGen || 1;
          const c = 120 * gen;
          const s = 60 * gen;
          this.game.data.cuda += c;
          this.game.data.scrap += s;
          if (idx % 2 === 0) this.game.data.consumables.repair++;
          else this.game.data.consumables.energy++;
          this.game.audio.chest();
          this.game.combat.spawnBurst(new THREE.Vector3(cx, cy + 0.9, cz), 0xffdf6b, 16, 6, 0.75);
          this.game.ui.popup({
            kicker: 'PETI PULAU DIBUKA',
            title: `+${formatNum(c)} CUDA & +${formatNum(s)} Scrap`,
            sub: idx % 2 === 0 ? '+1 Repair Kit' : '+1 Energy Drink',
            color: '#f5b81d'
          });
        }
      });
    });

    // Rumpun bambu 3D (assets/bamboo.glb) & lentera batu menghiasi Pulau 2
    for (const [tx, tz, scY] of [[63, -118, 1.0], [92, -98, 1.05], [67, -89, 0.88], [61, -113, 1.02], [89, -118, 0.92], [62, -95, 0.82]]) {
      this.bambooPlacements.push({
        x: tx, y: DECK_Y, z: tz,
        scaleY: scY,
        scaleXZ: scY * 0.88,
        rotY: tx * 0.5 + tz * 0.3,
        colorIdx: Math.abs(Math.round(tx + tz)) % 4
      });
      this.addColliderBox(tx - 1.1, DECK_Y, tz - 1.1, tx + 1.1, DECK_Y + 6, tz + 1.1);
    }
    this._buildStoneLantern(70, -104);
    this._buildStoneLantern(81, -109);
    this._buildStoneLantern(78, -96);

    // PORTAL FINAL BOSS RAKSASA #1 di sisi utara Pulau Mercusuar (1.48x lebih besar dari portal biasa!)
    this._buildFinalBossPortal(75.0, DECK_Y, -122.0, 0, 1.48, [75.0, 0.28, -113.5], 'Pulau Mercusuar');

    // 3. HELIKOPTER 3D (MODEL CUSTOM assets/helicopter.glb DIPERBESAR + BISA DIKENDARAI BEBAS!)
    const heliRoot = new THREE.Group();
    heliRoot.position.copy(hubPad);
    heliRoot.rotation.y = Math.PI * 0.78; // Menghadap ke Pulau Mercusuar di Timur-Utara
    this.group.add(heliRoot);

    const hMesh = this._buildHelicopterMesh();
    hMesh.group.scale.setScalar(1.45);
    heliRoot.add(hMesh.group);

    this.heli = {
      group: heliRoot,
      fallbackGroup: hMesh.group,
      customModel: null,
      customLoaded: false,
      mixer: null,
      mainRotor: hMesh.mainRotor,
      tailRotor: hMesh.tailRotor,
      blurMat: hMesh.blurMat,
      hubPos: hubPad.clone(),
      islandPos: islPad.clone(),
      castlePos: new THREE.Vector3(-60, DECK_Y, -92),
      dragonPos: new THREE.Vector3(4.5, DECK_Y, -191.5),
      fromPos: hubPad.clone(),
      toPos: islPad.clone(),
      vel: new THREE.Vector3(),
      yaw: Math.PI * 0.78,
      pitch: 0,
      roll: 0,
      piloting: false,
      flying: false,
      toIsland: true,
      dest: 'island2',
      atIsland: false,
      boardGrace: 0,
      t: 0,
      dur: 4.6,
      rotorSpeed: 0
    };

    // Interaksi dinamis menempel di posisi helikopter berada agar bisa dinaiki & dikendarai dari mana saja!
    this.interactables.push({
      id: 'heli-board',
      pos: heliRoot.position,
      radius: 8.6,
      label: () => {
        if (!this.heliUnlocked) return 'Helikopter Terkunci — Selesaikan Dungeon Portal Stage 1 (Memory Lane) dulu!';
        if (this.isHeliRiding()) return '';
        return '[E] Kendarai Helikopter (Terbang Bebas ke Pulau Mercusuar, Pulau Kastil, & Keliling Map!)';
      },
      action: () => this.boardHelicopter()
    });
    // 4. PULAU TAMBAHAN #3: PULAU KASTIL STRONGHOLD (3D Stronghold Castle Island + Helipad C + Harta Kastil!)
    this._buildCastleIsland(padMat, DECK_Y);

    // 5. PULAU SPESIAL #4: PULAU NAGA HITAM (Black Dragon 3D Beranimasi + Helipad D + Dermaga Kapal Selam + Harta Naga!)
    this._buildDragonIsland(padMat, DECK_Y);

    // 6. 2 PULAU BESAR + 2 PULAU SEDANG BARU (Masing-masing dilengkapi Dock Kapal Selam + Helipad + Bebatuan Loncat + Harta!)
    this._buildFourNewIslands(padMat, DECK_Y);

    this._loadCustomHelicopter();
  }

  _buildCastleIsland(padMat, DECK_Y) {
    const m = this.mats;
    // Pusat Model 3D Pulau Kastil Stronghold di laut Barat-Utara (x = -92, z = -124)
    const castleX = -92;
    const castleZ = -124;
    const castleGroup = new THREE.Group();
    castleGroup.position.set(castleX, -1.55, castleZ);
    castleGroup.rotation.y = 0.45;
    this.group.add(castleGroup);

    // Buih ombak putih lembut mengelilingi tebing Pulau Kastil Stronghold
    const castleFoam = new THREE.Mesh(
      new THREE.RingGeometry(34.5, 41.5, 42),
      new THREE.MeshBasicMaterial({ color: 0xdffeff, transparent: true, opacity: 0.48, depthWrite: false })
    );
    castleFoam.rotation.x = -Math.PI / 2;
    castleFoam.position.y = 0.08;
    castleGroup.add(castleFoam);

    // Muat model 3D Stronghold Castle Island (assets/stronghold_island.glb)
    const cLoader = new GLTFLoader();
    cLoader.load(
      'assets/stronghold_island.glb',
      (gltf) => {
        if (!castleGroup.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        model.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) {
            if (!mt) continue;
            mt.side = THREE.DoubleSide;
            if (mt.alphaTest > 0 || mt.transparent) {
              mt.alphaTest = 0.36;
              mt.transparent = false;
              mt.depthWrite = true;
            }
            if (mt.name === 'StrongholdBuilding') {
              mt.emissiveIntensity = 1.65;
            }
            mt.needsUpdate = true;
          }
        });
        castleGroup.add(model);
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/stronghold_island.glb:', err);
      }
    );

    // Label landmark raksasa di atas puncak menara Kastil Stronghold
    const castleTitle = makeLabelSprite(
      ['PULAU KASTIL STRONGHOLD', 'Pulau Tambahan #3', 'Terbang ke Helipad C untuk mendarat!'],
      { accent: '#f59e0b', titleColor: '#b45309', lineHeight: 0.56 }
    );
    castleTitle.position.set(castleX, 35.5, castleZ);
    this.group.add(castleTitle);

    // Dermaga & Pelataran Pendaratan Helipad C di teluk tenggara Pulau Kastil (x = -60, z = -92)
    const pierX = -60;
    const pierZ = -92;
    const pierG = new THREE.Group();
    pierG.position.set(pierX, 0, pierZ);
    this.group.add(pierG);

    const pierCliff = new THREE.Mesh(new THREE.CylinderGeometry(14.5, 20.5, 4.0, 24), m.stone);
    pierCliff.position.y = -2.05;
    pierG.add(pierCliff);
    const pierTop = new THREE.Mesh(new THREE.CylinderGeometry(14.2, 14.6, 0.6, 24), m.islandFloor);
    pierTop.position.y = DECK_Y - 0.3;
    pierTop.receiveShadow = true;
    pierG.add(pierTop);
    const pierFoam = new THREE.Mesh(
      new THREE.RingGeometry(19.2, 23.0, 28),
      new THREE.MeshBasicMaterial({ color: 0xdffeff, transparent: true, opacity: 0.48, depthWrite: false })
    );
    pierFoam.rotation.x = -Math.PI / 2;
    pierFoam.position.y = -1.46;
    pierG.add(pierFoam);

    // Collider lantai walkable Pelataran Kastil + bebatuan pantai yang bisa diloncati ke laut!
    this.addColliderBox(pierX - 13.6, -1.8, pierZ - 13.6, pierX + 13.6, DECK_Y, pierZ + 13.6);
    this._addIslandShoreRocks(pierX, pierZ, 14.0, 8, DECK_Y);

    // Helipad C (Pulau Kastil Stronghold)
    const castlePad = new THREE.Vector3(pierX, DECK_Y, pierZ);
    const padCRingMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 1.25, roughness: 0.25 });
    this._buildHelipadPlatform(castlePad.x, castlePad.z, padMat, padCRingMat, DECK_Y);

    const padCLabel = makeLabelSprite(
      ['HELIPAD PULAU KASTIL', 'Pulau Stronghold #3', '[E] Kendarai / Panggil Helikopter'],
      { accent: '#f59e0b', titleColor: '#b45309', lineHeight: 0.4 }
    );
    padCLabel.position.set(castlePad.x, 7.6, castlePad.z);
    this.group.add(padCLabel);

    this.interactables.push({
      id: 'heli-pad-castle',
      pos: new THREE.Vector3(castlePad.x, DECK_Y, castlePad.z),
      radius: 6.2,
      label: () => {
        if (!this.heliUnlocked || !this.heli || this.isHeliRiding()) return '';
        const d = Math.hypot(this.heli.group.position.x - castlePad.x, this.heli.group.position.z - castlePad.z);
        return d > 11 ? '[E] Panggil Helikopter ke Helipad Pulau Kastil' : '';
      },
      action: () => this.recallHelicopterTo(castlePad, Math.PI * 0.25, 'Helipad Pulau Kastil Stronghold')
    });

    // Altar Harta Kerajaan Kastil Stronghold di sisi barat-selatan pelataran dermaga!
    const shX = pierX - 8.5;
    const shZ = pierZ + 6.5;
    const shPed = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 0.72, 8), m.stone);
    shPed.position.set(shX, DECK_Y + 0.36, shZ);
    this.group.add(shPed);
    const shGoldRing = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.1, 8, 24), m.gold);
    shGoldRing.rotation.x = Math.PI / 2;
    shGoldRing.position.set(shX, DECK_Y + 0.74, shZ);
    this.group.add(shGoldRing);
    this.castleCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.12, metalness: 0.65 })
    );
    this.castleCrystal.position.set(shX, DECK_Y + 2.35, shZ);
    this.group.add(this.castleCrystal);
    this.castleShrineClaimed = false;

    const shLbl = makeLabelSprite(
      ['HARTA KASTIL STRONGHOLD', '[E] Klaim Berkah Kastil'],
      { accent: '#f59e0b', titleColor: '#b45309', lineHeight: 0.38 }
    );
    shLbl.position.set(shX, DECK_Y + 4.1, shZ);
    this.group.add(shLbl);

    this.interactables.push({
      id: 'castle-island-shrine',
      pos: new THREE.Vector3(shX, DECK_Y, shZ + 1.8),
      radius: 3.6,
      label: () => (this.castleShrineClaimed ? '[E] Pulihkan HP 100% di Altar Kastil' : '[E] Klaim Harta Kastil (+400×Gen CUDA & +120×Gen Scrap & Heal)'),
      action: () => {
        const g = this.game;
        if (g.player) {
          g.player.hp = g.player.maxHp;
          g.player.energy = g.player.maxEnergy;
        }
        if (g.coop && g.coop.active && g.player2) {
          g.player2.hp = g.player2.maxHp;
          g.player2.energy = g.player2.maxEnergy;
        }
        if (g.audio) g.audio.victory();
        if (g.combat) g.combat.spawnBurst(new THREE.Vector3(shX, DECK_Y + 2.2, shZ), 0xf59e0b, 32, 9, 1.2, 6);
        if (!this.castleShrineClaimed) {
          this.castleShrineClaimed = true;
          const gen = g.data ? Math.max(1, g.data.activeGen || 1) : 1;
          const cAdd = 400 * gen;
          const sAdd = 120 * gen;
          if (g.data) {
            g.data.cuda += cAdd;
            g.data.scrap += sAdd;
          }
          if (g.ui) g.ui.toast(`Harta Kastil Stronghold diklaim! +${formatNum(cAdd)} CUDA, +${sAdd} Scrap, & HP 100%!`, 3600);
          if (g.save) g.save();
        } else if (g.ui) {
          g.ui.toast('HP & Energi dipulihkan 100% oleh Altar Kastil Stronghold!', 2200);
        }
      }
    });

    // PORTAL FINAL BOSS RAKSASA #2 di sisi utara Pelataran Pulau Kastil Stronghold (1.38x lebih besar dari portal biasa!)
    this._buildFinalBossPortal(pierX + 0.5, DECK_Y, pierZ - 9.5, 0, 1.38, [pierX + 6.2, 0.28, pierZ + 5.5], 'Pulau Kastil Stronghold');
  }

  _buildDragonIsland(padMat, DECK_Y) {
    // PULAU SPESIAL #4: PULAU NAGA HITAM (x = 16, z = -206, radius 30 m — bisa diakses lewat Kapal Selam Nitro & Helikopter!)
    const m = this.mats;
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const dx = 16;
    const dz = -206;
    const g = new THREE.Group();
    g.name = 'dragon_special_island';
    g.position.set(dx, 0, dz);
    this.group.add(g);

    // Tekstur lantai batu vulkanik gelap asli dari paket model Naga Hitam
    const tLoader = new THREE.TextureLoader();
    const dFloorMap = tLoader.load('assets/dragon_floor_albedo.jpg');
    dFloorMap.wrapS = dFloorMap.wrapT = THREE.RepeatWrapping;
    dFloorMap.repeat.set(8, 8);
    dFloorMap.colorSpace = THREE.SRGBColorSpace;
    dFloorMap.anisotropy = anis;
    const dFloorNrm = tLoader.load('assets/dragon_floor_normal.jpg');
    dFloorNrm.wrapS = dFloorNrm.wrapT = THREE.RepeatWrapping;
    dFloorNrm.repeat.set(8, 8);
    dFloorNrm.anisotropy = anis;

    const obsidianCliffMat = new THREE.MeshStandardMaterial({ color: 0x1e1a24, roughness: 0.88, metalness: 0.14 });
    const dragonFloorMat = new THREE.MeshStandardMaterial({
      map: dFloorMap,
      normalMap: dFloorNrm,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: 0xc8c2cf,
      roughness: 0.78,
      metalness: 0.12
    });
    const magmaGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff4500,
      emissive: 0xea2a00,
      emissiveIntensity: 1.6,
      roughness: 0.25
    });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    // Tebing pulau obsidian + permukaan datar sanctuary + cincin magma tepi pantai + buih ombak laut
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(30.4, 41.5, 4.4, 32), obsidianCliffMat);
    cliff.position.y = -2.25;
    g.add(cliff);

    const topPlate = new THREE.Mesh(new THREE.CylinderGeometry(29.8, 30.5, 0.62, 32), dragonFloorMat);
    topPlate.position.y = DECK_Y - 0.3;
    topPlate.receiveShadow = true;
    g.add(topPlate);

    const lavaShore = new THREE.Mesh(new THREE.TorusGeometry(32.5, 0.35, 8, 40), magmaGlowMat);
    lavaShore.rotation.x = Math.PI / 2;
    lavaShore.position.y = -0.75;
    g.add(lavaShore);

    const surfFoam = new THREE.Mesh(
      new THREE.RingGeometry(39.0, 45.5, 42),
      new THREE.MeshBasicMaterial({ color: 0xdffeff, transparent: true, opacity: 0.48, depthWrite: false })
    );
    surfFoam.rotation.x = -Math.PI / 2;
    surfFoam.position.y = -1.46;
    g.add(surfFoam);

    // Collider lantai walkable Pulau Naga Hitam + bebatuan pantai yang bisa diloncati ke laut!
    this.addColliderBox(dx - 28.6, -1.8, dz - 28.6, dx + 28.6, DECK_Y, dz + 28.6);
    this._addIslandShoreRocks(dx, dz, 29.5, 14, DECK_Y);

    // Podium Tahta Obsidian Bertingkat untuk Sang Naga Hitam (pusat utara pulau: local z = -8.5 -> world z = -214.5)
    const daisLocalZ = -8.5;
    const daisBase = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 12.6, 0.8, 12), obsidianCliffMat);
    daisBase.position.set(0, DECK_Y + 0.4, daisLocalZ);
    daisBase.receiveShadow = true;
    g.add(daisBase);
    const daisTop = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.6, 0.65, 12), dragonFloorMat);
    daisTop.position.set(0, DECK_Y + 1.12, daisLocalZ);
    daisTop.receiveShadow = true;
    g.add(daisTop);
    const daisRuneRing = new THREE.Mesh(new THREE.TorusGeometry(10.3, 0.16, 10, 36), magmaGlowMat);
    daisRuneRing.rotation.x = Math.PI / 2;
    daisRuneRing.position.set(0, DECK_Y + 1.46, daisLocalZ);
    g.add(daisRuneRing);
    // Collider podium naga agar pemain tidak menembus tubuh naga raksasa
    this.addColliderBox(dx - 8.6, DECK_Y, dz + daisLocalZ - 8.6, dx + 8.6, DECK_Y + 9.0, dz + daisLocalZ + 8.6);

    // 6 Menara Pilar Obsidian & Angklo Api Naga mengelilingi arena sang Naga Hitam!
    const pillarGeo = new THREE.CylinderGeometry(0.65, 1.15, 7.6, 6);
    const flameGeo = new THREE.OctahedronGeometry(0.85, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const pxL = Math.cos(ang) * 21.5;
      const pzL = Math.sin(ang) * 21.5;
      const pil = new THREE.Mesh(pillarGeo, obsidianCliffMat);
      pil.position.set(pxL, DECK_Y + 3.8, pzL);
      g.add(pil);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.12, 8, 12), magmaGlowMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(pxL, DECK_Y + 7.45, pzL);
      g.add(ring);
      const fl = new THREE.Mesh(flameGeo, flameMat);
      fl.position.set(pxL, DECK_Y + 8.5, pzL);
      fl.scale.set(0.85, 1.55, 0.85);
      g.add(fl);
      this.dragonFlames.push({ mesh: fl, baseY: DECK_Y + 8.5, phase: i * 1.1 });
      this.addColliderBox(dx + pxL - 1.1, DECK_Y, dz + pzL - 1.1, dx + pxL + 1.1, DECK_Y + 8.0, dz + pzL + 1.1);
    }

    // MUAT MODEL 3D NAGA HITAM BERANIMASI (assets/black_dragon.fbx + dragon_albedo.jpg + dragon_normal.jpg)!
    const dragonHolder = new THREE.Group();
    dragonHolder.position.set(0, DECK_Y + 1.44, daisLocalZ);
    g.add(dragonHolder);
    this.blackDragonHolder = dragonHolder;
    this.blackDragonWorldPos = new THREE.Vector3(dx, DECK_Y, dz + daisLocalZ);

    const mgr = new THREE.LoadingManager();
    const blankImg = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    mgr.setURLModifier((url) => {
      const u = String(url || '');
      if (/Dragon_Bump_Col/i.test(u)) return 'assets/dragon_albedo.jpg';
      if (/Dragon_Nor_mirror/i.test(u)) return 'assets/dragon_normal.jpg';
      if (/Floor_/i.test(u)) return blankImg;
      return u;
    });

    const dragonAlbedo = tLoader.load('assets/dragon_albedo.jpg');
    dragonAlbedo.colorSpace = THREE.SRGBColorSpace;
    dragonAlbedo.anisotropy = anis;
    const dragonNormal = tLoader.load('assets/dragon_normal.jpg');
    dragonNormal.anisotropy = anis;

    const fbxLoader = new FBXLoader(mgr);
    fbxLoader.load(
      'assets/black_dragon.fbx',
      (fbx) => {
        if (!dragonHolder.parent) {
          disposeTree(fbx);
          return;
        }
        // Hapus bidang lantai preview ("Plane") bawaan file FBX agar naga berdiri megah langsung di Podium Obsidian!
        const toRemove = [];
        fbx.traverse((obj) => {
          if (obj.isMesh || obj.isSkinnedMesh) {
            const nm = (obj.name || '').toLowerCase();
            const mtName = obj.material && obj.material.name ? obj.material.name.toLowerCase() : '';
            if (nm === 'plane' || mtName.includes('floor')) {
              toRemove.push(obj);
              return;
            }
            obj.frustumCulled = false;
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            const upgraded = mats.map(() => new THREE.MeshStandardMaterial({
              map: dragonAlbedo,
              normalMap: dragonNormal,
              normalScale: new THREE.Vector2(1.15, 1.15),
              color: 0xdad6e2,
              emissive: 0x3a0c0c,
              emissiveIntensity: 0.28,
              roughness: 0.42,
              metalness: 0.26,
              side: THREE.DoubleSide
            }));
            obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
          }
        });
        for (const rm of toRemove) {
          if (rm.parent) rm.parent.remove(rm);
          if (rm.geometry) rm.geometry.dispose();
        }

        // Normalisasi skala Naga Hitam Raksasa (bentang 24 m!) tepat di atas podium menghadap Selatan (+Z)
        fbx.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(fbx);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const sc = 24.0 / maxDim;
        fbx.scale.setScalar(sc);
        fbx.position.set(-center.x * sc, -box.min.y * sc, -center.z * sc);
        dragonHolder.add(fbx);

        // Jalankan animasi idle skeletal bawaan Black Dragon FBX!
        if (fbx.animations && fbx.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(fbx);
          const action = mixer.clipAction(fbx.animations[0]);
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.play();
          this.dragonMixer = mixer;
        }
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/black_dragon.fbx:', err);
      }
    );

    // Papan Landmark Raksasa di langit atas Pulau Naga Hitam (tampak jelas dari kejauhan di lautan!)
    const dragonBanner = makeLabelSprite(
      ['PULAU SPESIAL • PULAU NAGA HITAM', 'Black Dragon Sanctuary', 'Berlayar dgn Kapal Selam / Terbang dgn Helikopter!'],
      { accent: '#ef4444', titleColor: '#b91c1c', lineHeight: 0.56 }
    );
    dragonBanner.position.set(0, 23.5, daisLocalZ);
    g.add(dragonBanner);

    // Helipad D di sisi Barat-Selatan Pulau Naga Hitam (world x = 4.5, z = -191.5)
    const dragPad = new THREE.Vector3(4.5, DECK_Y, -191.5);
    const padDRingMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.35, roughness: 0.25 });
    this._buildHelipadPlatform(dragPad.x, dragPad.z, padMat, padDRingMat, DECK_Y);

    const padDLabel = makeLabelSprite(
      ['HELIPAD PULAU NAGA', 'Pulau Spesial #4', '[E] Kendarai / Panggil Helikopter'],
      { accent: '#ef4444', titleColor: '#b91c1c', lineHeight: 0.4 }
    );
    padDLabel.position.set(dragPad.x, 7.6, dragPad.z);
    this.group.add(padDLabel);

    this.interactables.push({
      id: 'heli-pad-dragon',
      pos: new THREE.Vector3(dragPad.x, DECK_Y, dragPad.z),
      radius: 6.2,
      label: () => {
        if (!this.heliUnlocked || !this.heli || this.isHeliRiding()) return '';
        const d = Math.hypot(this.heli.group.position.x - dragPad.x, this.heli.group.position.z - dragPad.z);
        return d > 11 ? '[E] Panggil Helikopter ke Helipad Pulau Naga Hitam' : '';
      },
      action: () => this.recallHelicopterTo(dragPad, Math.PI * 0.1, 'Helipad Pulau Naga Hitam')
    });

    // Altar Berkah Naga Hitam di depan podium sang Naga (world x = 16, z = -199.5)
    const alX = dx;
    const alZ = dz + 6.5;
    const alBase = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.25, 0.85, 8), obsidianCliffMat);
    alBase.position.set(alX, DECK_Y + 0.425, alZ);
    this.group.add(alBase);
    const alRing = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.11, 8, 24), magmaGlowMat);
    alRing.rotation.x = Math.PI / 2;
    alRing.position.set(alX, DECK_Y + 0.88, alZ);
    this.group.add(alRing);
    this.dragonAltarCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.88, 0),
      new THREE.MeshStandardMaterial({ color: 0xff5a12, emissive: 0xea2a00, emissiveIntensity: 1.55, roughness: 0.12, metalness: 0.55 })
    );
    this.dragonAltarCrystal.position.set(alX, DECK_Y + 2.45, alZ);
    this.group.add(this.dragonAltarCrystal);
    this.addColliderBox(alX - 1.6, DECK_Y, alZ - 1.6, alX + 1.6, DECK_Y + 2.0, alZ + 1.6);

    const alSign = makeLabelSprite(
      ['ALTAR NAGA HITAM', '[E] Bangkitkan Raungan & Klaim Berkah Naga!'],
      { accent: '#ef4444', titleColor: '#b91c1c', lineHeight: 0.38 }
    );
    alSign.position.set(alX, DECK_Y + 4.2, alZ);
    this.group.add(alSign);

    this.interactables.push({
      id: 'dragon-island-shrine',
      pos: new THREE.Vector3(alX, DECK_Y, alZ + 2.3),
      radius: 4.0,
      label: () => (this.dragonShrineClaimed
        ? '[E] Raungan Naga Hitam (HP & Stamina 100% + Speed +35%)'
        : '[E] Klaim Berkah Naga Hitam (+600×Gen CUDA, +180×Gen Scrap, +1 Kristal Skin & Buff!)'),
      action: () => {
        const gm = this.game;
        if (gm.player) {
          gm.player.hp = gm.player.maxHp;
          gm.player.stamina = 100;
          gm.player.speedBuffT = Math.max(gm.player.speedBuffT || 0, 20);
        }
        if (gm.coop && gm.coop.active && gm.player2) {
          gm.player2.hp = gm.player2.maxHp;
          gm.player2.stamina = 100;
          gm.player2.speedBuffT = Math.max(gm.player2.speedBuffT || 0, 20);
        }
        if (gm.audio && gm.audio.bossRoar) gm.audio.bossRoar();
        if (gm.combat) {
          gm.combat.spawnShockwave(new THREE.Vector3(dx, DECK_Y + 1.5, dz + daisLocalZ), 18, 0xff4500, 0.75);
          gm.combat.spawnBurst(new THREE.Vector3(alX, DECK_Y + 2.4, alZ), 0xff5a12, 34, 10, 1.2, 6);
        }
        if (!this.dragonShrineClaimed) {
          this.dragonShrineClaimed = true;
          const gen = gm.data ? Math.max(1, gm.data.activeGen || 1) : 1;
          const cAdd = 600 * gen;
          const sAdd = 180 * gen;
          if (gm.data) {
            gm.data.cuda += cAdd;
            gm.data.scrap += sAdd;
            gm.data.crystals = (gm.data.crystals || 0) + 1;
          }
          if (gm.ui) {
            gm.ui.popup({
              kicker: 'BERKAH NAGA HITAM!',
              title: `+${formatNum(cAdd)} CUDA \u2022 +${formatNum(sAdd)} Scrap \u2022 +1 \uD83D\uDC8E Kristal`,
              sub: 'Naga Hitam mengaum! HP 100% + Kecepatan +35% selama 20 detik!',
              color: '#ef4444',
              big: true
            });
          }
          if (gm.save) gm.save();
        } else if (gm.ui) {
          gm.ui.toast('Naga Hitam mengaum! HP & Stamina 100% + Kecepatan +35% (20 detik)!', 2800);
        }
      }
    });

    // 2 Peti Harta Naga Emas mengapit Tahta Naga Hitam!
    const dragonChests = [[dx - 16, dz - 8], [dx + 14, dz - 17]];
    dragonChests.forEach(([cx, cz], idx) => {
      const cg = new THREE.Group();
      cg.position.set(cx, DECK_Y, cz);
      this.group.add(cg);
      this.box(1.45, 0.78, 0.96, m.dark, 0, 0.39, 0, { parent: cg, cast: false });
      const band = this.box(1.5, 0.16, 1.02, m.gold, 0, 0.6, 0, { parent: cg, cast: false });
      const clbl = makeLabelSprite(['PETI HARTA NAGA', '[E] Buka'], { accent: '#ef4444', titleColor: '#b91c1c', lineHeight: 0.34 });
      clbl.position.set(0, 1.65, 0);
      cg.add(clbl);
      let opened = false;
      this.interactables.push({
        id: 'dragon-chest-' + idx,
        pos: new THREE.Vector3(cx, DECK_Y, cz),
        radius: 3.3,
        label: () => (opened ? '' : '[E] Buka Peti Harta Naga Emas'),
        action: () => {
          if (opened) return;
          opened = true;
          band.visible = false;
          clbl.visible = false;
          const gen = this.game.data.activeGen || 1;
          const c = 220 * gen;
          const s = 90 * gen;
          this.game.data.cuda += c;
          this.game.data.scrap += s;
          if (idx === 0) this.game.data.consumables.repair++;
          else this.game.data.consumables.energy++;
          this.game.audio.chest();
          this.game.combat.spawnBurst(new THREE.Vector3(cx, DECK_Y + 0.95, cz), 0xff8a1f, 20, 7, 0.85);
          this.game.ui.popup({
            kicker: 'PETI HARTA NAGA DIBUKA!',
            title: `+${formatNum(c)} CUDA & +${formatNum(s)} Scrap`,
            sub: idx === 0 ? '+1 Repair Kit' : '+1 Energy Drink',
            color: '#f59e0b'
          });
        }
      });
    });

    // PORTAL FINAL BOSS RAKSASA #3 di sisi timur Pulau Spesial Naga Hitam (1.44x lebih besar dari portal biasa!)
    this._buildFinalBossPortal(dx + 20.0, DECK_Y, dz, -Math.PI / 2, 1.44, [dx + 10.5, 0.28, dz], 'Pulau Naga Hitam');
  }

  // ===================== PORTAL RAKSASA PULAU LUAR (FINAL BOSS RAGNAROK / MODE HARDCORE / MODE EXTREME) =====================
  _buildFinalBossPortal(px, py, pz, ry, scale, returnPos, islandName, opts = {}) {
    const g = new THREE.Group();
    g.position.set(px, py, pz);
    g.rotation.y = ry;
    this.group.add(g);

    const color1 = opts.color1 !== undefined ? opts.color1 : 0xff1e2e;
    const color2 = opts.color2 !== undefined ? opts.color2 : 0xffd700;
    const css = opts.css || '#ff1e2e';
    const stoneHex = opts.stoneHex !== undefined ? opts.stoneHex : 0x261a24;
    const reliefHex = opts.reliefHex !== undefined ? opts.reliefHex : 0x3b222c;
    const trimHex = opts.trimHex !== undefined ? opts.trimHex : 0xb45309;
    const auraPower = opts.auraPower !== undefined ? opts.auraPower : 2.35;
    const tierLevel = opts.tierLevel !== undefined ? opts.tierLevel : 7;
    const crownAltColor = opts.crownAltColor !== undefined ? opts.crownAltColor : color2;
    const crownEmissive = opts.crownEmissive !== undefined ? opts.crownEmissive : 0xff6a00;
    const flameColor = opts.flameColor !== undefined ? opts.flameColor : 0xff5a12;

    // Monumen 3D Arc de Triomphe Raksasa dengan aura & warna unik sesuai jenis portal!
    const visual = createArcPortalVisual(g, {
      scale,
      color1,
      color2,
      css,
      stoneHex,
      reliefHex,
      trimHex,
      auraPower,
      tierLevel
    });

    // Mahkota Cincin Raksasa berputar megah di atas puncak portal agar tampak jelas dari kejauhan!
    const crown = new THREE.Group();
    crown.position.set(0, 10.45 * scale, 0);
    g.add(crown);
    const crownGold = new THREE.MeshStandardMaterial({
      color: crownAltColor,
      emissive: crownEmissive,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.85
    });
    const crownCrimson = new THREE.MeshStandardMaterial({
      color: color1,
      emissive: color1,
      emissiveIntensity: 1.9,
      roughness: 0.18
    });
    const outerHalo = new THREE.Mesh(new THREE.TorusGeometry(2.55 * scale, 0.13 * scale, 10, 36), crownGold);
    outerHalo.rotation.x = Math.PI / 2;
    crown.add(outerHalo);
    const innerHalo = new THREE.Mesh(new THREE.TorusGeometry(1.85 * scale, 0.09 * scale, 8, 28), crownCrimson);
    innerHalo.rotation.x = Math.PI / 2;
    crown.add(innerHalo);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.36 * scale, 0), i % 2 === 0 ? crownCrimson : crownGold);
      shard.position.set(Math.cos(a) * 2.55 * scale, 0.35 * scale, Math.sin(a) * 2.55 * scale);
      shard.scale.set(0.7, 1.7, 0.7);
      crown.add(shard);
    }

    // Sepasang Pilar Api Obsidian Pengapit Portal Raksasa
    const flames = [];
    const obsMat = new THREE.MeshStandardMaterial({ color: 0x19131f, roughness: 0.72, metalness: 0.28 });
    const flMat = new THREE.MeshBasicMaterial({
      color: flameColor,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    for (const sx of [-1, 1]) {
      const bx = sx * 4.55 * scale;
      const bz = 1.95 * scale;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * scale, 0.72 * scale, 2.5 * scale, 6), obsMat);
      ped.position.set(bx, 1.25 * scale, bz);
      g.add(ped);
      const fl = new THREE.Mesh(new THREE.OctahedronGeometry(0.55 * scale, 0), flMat);
      fl.position.set(bx, 3.05 * scale, bz);
      fl.scale.set(0.85, 1.65, 0.85);
      g.add(fl);
      flames.push({ mesh: fl, baseY: 3.05 * scale, phase: sx * 1.3 + px * 0.1 });
    }

    // Collider 2 pilar batu kiri & kanan mengikuti rotasi portal (lubang tengah raksasa 100% terbuka untuk sentuh langsung masuk!)
    const cosR = Math.cos(ry);
    const sinR = Math.sin(ry);
    const addLocalPillarBox = (x0, x1, z0, z1, h) => {
      const corners = [
        [x0, z0], [x0, z1], [x1, z0], [x1, z1]
      ];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [lx, lz] of corners) {
        const wx = px + lx * cosR + lz * sinR;
        const wz = pz - lx * sinR + lz * cosR;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      }
      this.addColliderBox(minX, py, minZ, maxX, py + h, maxZ);
    };
    addLocalPillarBox(-4.2 * scale, -1.55 * scale, -1.95 * scale, 1.95 * scale, 9.8 * scale);
    addLocalPillarBox(1.55 * scale, 4.2 * scale, -1.95 * scale, 1.95 * scale, 9.8 * scale);

    // Papan Nama Raksasa di atas Portal!
    const labelLines = opts.labelLines || [
      'PORTAL FINAL BOSS RAKSASA',
      'MALAKOR \u2022 DEWA KEHAMPAAN RAGNAROK',
      'KESULITAN EKSTREM \u2022 Sentuh Langsung Masuk!'
    ];
    const label = makeLabelSprite(
      labelLines,
      { accent: opts.labelAccent || css, titleColor: opts.labelTitleColor || '#dc2626', lineHeight: 0.62 }
    );
    label.position.set(0, 12.6 * scale + 0.8, 0.4);
    g.add(label);

    const idx = this.finalBossPortals.length;
    this.finalBossPortals.push({ visual, crown, flames, phase: idx * 1.7, islandName });

    this.touchPortals.push({
      id: (opts.idPrefix || 'final-boss-portal-') + idx,
      pos: new THREE.Vector3(px, py, pz),
      ry,
      halfW: 1.55 * scale,
      halfD: 1.48 * scale,
      maxY: 4.5 * scale,
      isUnlocked: () => true,
      enter: opts.onEnter || (() => this.game.enterFinalBoss(returnPos, islandName))
    });
  }

  // ===================== 2 PULAU BESAR + 2 PULAU SEDANG (MASING-MASING DOCK KAPAL + HELIPAD!) =====================
  _buildFourNewIslands(padMat, DECK_Y) {
    const m = this.mats;
    const SEA_Y = -1.55;
    const specs = [
      {
        id: 'sakura',
        kind: 'large',
        tag: 'PULAU BESAR #1 \u2022 PORTAL HARDCORE',
        name: 'Pulau Kuil Sakura Agung',
        cx: 148, cz: -196, radius: 31, walkHalf: 29.5, cliffBot: 42.0, subAvoidR: 43.0,
        padX: 134, padZ: -184, padName: 'Helipad E (Portal Hardcore)',
        dockX: 148, dockZ: -163.5, dockW: 6.2, dockD: 9.0, buoyX: 148, buoyZ: -148.5, dockName: 'Dermaga Portal Hardcore',
        accentHex: 0xff2244, accentCss: '#ff3355', titleCss: '#be123c',
        cudaBonus: 500, scrapBonus: 150, speedBuff: false,
        chests: [[166, -194], [136, -214]],
        bamboos: [[168, -208, 1.05], [130, -218, 1.0], [164, -180, 0.96], [138, -218, 1.1], [162, -214, 0.94]]
      },
      {
        id: 'viking',
        kind: 'large',
        tag: 'PULAU BESAR #2 \u2022 PORTAL EXTREME',
        name: 'Pulau Benteng Viking',
        cx: -146, cz: -214, radius: 31, walkHalf: 29.5, cliffBot: 42.0, subAvoidR: 43.0,
        padX: -132, padZ: -200, padName: 'Helipad F (Portal Extreme)',
        dockX: -146, dockZ: -181.5, dockW: 6.2, dockD: 9.0, buoyX: -146, buoyZ: -166.5, dockName: 'Dermaga Portal Extreme',
        accentHex: 0xa855f7, accentCss: '#c084fc', titleCss: '#7e22ce',
        cudaBonus: 500, scrapBonus: 150, speedBuff: true,
        chests: [[-166, -210], [-136, -231]],
        bamboos: [[-168, -224, 1.04], [-128, -234, 0.96], [-164, -198, 1.0], [-156, -236, 1.08], [-136, -236, 0.95]]
      },
      {
        id: 'coral',
        kind: 'medium',
        tag: 'PULAU SEDANG #1 \u2022 ARENA NAGA',
        name: 'Pulau Arena Shenlong',
        cx: 148, cz: -96, radius: 23.5, walkHalf: 22.0, cliffBot: 32.0, subAvoidR: 33.5,
        padX: 136, padZ: -84, padName: 'Helipad G (Arena Shenlong)',
        dockX: 150.5, dockZ: -72.2, dockW: 5.6, dockD: 8.2, buoyX: 150.5, buoyZ: -59.2, dockName: 'Dermaga Arena Shenlong',
        accentHex: 0x22d3ee, accentCss: '#22d3ee', titleCss: '#0e7490',
        cudaBonus: 350, scrapBonus: 100, speedBuff: false,
        dragon: {
          name: 'SHENLONG \u2022 NAGA LANGIT SAMUDRA',
          scaleColor: 0x16a3e6, emissiveColor: 0x0c4a6e, accentHex: 0x38bdf8, accentCss: '#38bdf8', beamColor: 0x22d3ee
        },
        chests: [[164, -84], [134, -95]],
        bamboos: [[130, -106, 0.95], [166, -108, 1.02], [166, -88, 0.88]]
      },
      {
        id: 'mist',
        kind: 'medium',
        tag: 'PULAU SEDANG #2 \u2022 SPECIAL BOSS',
        name: 'Pulau Arena Titisan Jensen',
        cx: -158, cz: -106, radius: 23.5, walkHalf: 22.0, cliffBot: 32.0, subAvoidR: 33.5,
        padX: -170, padZ: -94, padName: 'Helipad H (Titisan Jensen)',
        dockX: -155.5, dockZ: -82.2, dockW: 5.6, dockD: 8.2, buoyX: -155.5, buoyZ: -69.2, dockName: 'Dermaga Titisan Jensen',
        accentHex: 0x76b900, accentCss: '#8fe000', titleCss: '#3f6212',
        cudaBonus: 350, scrapBonus: 100, speedBuff: false,
        jensenBoss: {
          name: 'TITISAN JENSEN HUANG',
          accentHex: 0x76b900, accentCss: '#8fe000', beamColor: 0x8fe000
        },
        chests: [[-142, -94], [-172, -105]],
        bamboos: [[-176, -116, 0.98], [-140, -118, 0.96], [-140, -98, 0.88]]
      }
    ];

    const dockNeon = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      roughness: 0.2
    });

    for (let idx = 0; idx < specs.length; idx++) {
      const sp = specs[idx];
      const g = new THREE.Group();
      g.name = 'extra_island_' + sp.id;
      g.position.set(sp.cx, 0, sp.cz);
      this.group.add(g);

      // 1) Tebing pulau, permukaan datar walkable, buih ombak, & bebatuan loncat sekeliling pulau!
      const cliff = new THREE.Mesh(new THREE.CylinderGeometry(sp.radius + 0.4, sp.cliffBot, 4.3, 28), m.stone);
      cliff.position.y = -2.2;
      g.add(cliff);

      const topPlate = new THREE.Mesh(new THREE.CylinderGeometry(sp.radius, sp.radius + 0.5, 0.62, 28), m.islandFloor);
      topPlate.position.y = DECK_Y - 0.3;
      topPlate.receiveShadow = true;
      g.add(topPlate);

      const foam = new THREE.Mesh(
        new THREE.RingGeometry(sp.cliffBot - 2.0, sp.cliffBot + 4.5, 36),
        new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.48, depthWrite: false })
      );
      foam.rotation.x = -Math.PI / 2;
      foam.position.y = -1.46;
      g.add(foam);

      // Collider lantai pulau + bebatuan karang tepi yang bisa diloncati ke lautan & dipanjat dari air!
      this.addColliderBox(sp.cx - sp.walkHalf, -1.8, sp.cz - sp.walkHalf, sp.cx + sp.walkHalf, DECK_Y, sp.cz + sp.walkHalf);
      this._addIslandShoreRocks(sp.cx, sp.cz, sp.radius - 0.2, sp.kind === 'large' ? 12 : 8, DECK_Y);

      // Papan Landmark Tinggi agar tampak dari kejauhan saat berlayar / terbang / berenang!
      const banner = makeLabelSprite(
        [`${sp.tag} \u2022 ${sp.name.toUpperCase()}`, 'Dock Kapal + Helipad Tersedia'],
        { accent: sp.accentCss, titleColor: sp.titleCss, lineHeight: 0.54 }
      );
      banner.position.set(0, sp.kind === 'large' ? 22.0 : 16.5, -4);
      g.add(banner);

      // 2) HELIPAD LENGKAP DI SETIAP PULAU!
      const padPos = new THREE.Vector3(sp.padX, DECK_Y, sp.padZ);
      const padRingMat = new THREE.MeshStandardMaterial({
        color: sp.accentHex,
        emissive: sp.accentHex,
        emissiveIntensity: 1.25,
        roughness: 0.25
      });
      this._buildHelipadPlatform(sp.padX, sp.padZ, padMat, padRingMat, DECK_Y);
      const padLbl = makeLabelSprite(
        [sp.padName.toUpperCase(), sp.tag, '[E] Kendarai / Panggil Helikopter'],
        { accent: sp.accentCss, titleColor: sp.titleCss, lineHeight: 0.38 }
      );
      padLbl.position.set(sp.padX, 7.6, sp.padZ);
      this.group.add(padLbl);

      this.interactables.push({
        id: 'heli-pad-' + sp.id,
        pos: new THREE.Vector3(sp.padX, DECK_Y, sp.padZ),
        radius: 6.2,
        label: () => {
          if (!this.heliUnlocked || !this.heli || this.isHeliRiding()) return '';
          const d = Math.hypot(this.heli.group.position.x - sp.padX, this.heli.group.position.z - sp.padZ);
          return d > 11 ? `[E] Panggil Helikopter ke ${sp.padName}` : '';
        },
        action: () => this.recallHelicopterTo(padPos, 0, sp.padName)
      });

      // 3) DOCK KAPAL / DERMAGA KAYU MENJOROK KE LAUT + TANGGA RENANG + BOLDER + LAMPU SUAR!
      this.box(sp.dockW, 0.32, sp.dockD, m.darkWood, sp.dockX, DECK_Y - 0.16, sp.dockZ, { cast: false });
      this.box(sp.dockW + 0.12, 0.08, 0.2, dockNeon, sp.dockX, DECK_Y + 0.04, sp.dockZ + sp.dockD * 0.5 - 0.12, { cast: false });
      this.addColliderBox(
        sp.dockX - sp.dockW * 0.52, -1.2, sp.dockZ - sp.dockD * 0.52,
        sp.dockX + sp.dockW * 0.52, DECK_Y, sp.dockZ + sp.dockD * 0.52
      );
      // 4 Tiang pancang dermaga ke dasar laut + 2 bolder tambat bercahaya
      for (const sx of [-sp.dockW * 0.42, sp.dockW * 0.42]) {
        for (const sz of [-sp.dockD * 0.35, sp.dockD * 0.4]) {
          const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 3.6, 8), m.darkWood);
          pile.position.set(sp.dockX + sx, -1.5, sp.dockZ + sz);
          this.group.add(pile);
        }
        const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.85, 8), m.dark);
        bol.position.set(sp.dockX + sx, DECK_Y + 0.42, sp.dockZ + sp.dockD * 0.42);
        this.group.add(bol);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), dockNeon);
        cap.position.set(sp.dockX + sx, DECK_Y + 0.92, sp.dockZ + sp.dockD * 0.42);
        this.group.add(cap);
      }
      // Tangga kayu sisi kanan dermaga agar perenang bisa naik/turun air dengan mulus!
      const stairX = sp.dockX + sp.dockW * 0.5 + 1.1;
      const stairZ = sp.dockZ + 1.2;
      this.box(2.2, 0.22, 1.8, m.darkWood, stairX, -0.42, stairZ, { cast: false });
      this.addColliderBox(stairX - 1.15, -1.6, stairZ - 0.95, stairX + 1.15, -0.30, stairZ + 0.95);
      this.box(2.2, 0.22, 1.9, m.darkWood, stairX, -1.00, stairZ + 1.8, { cast: false });
      this.addColliderBox(stairX - 1.15, -2.0, stairZ + 0.8, stairX + 1.15, -0.88, stairZ + 2.8);

      const dockSign = makeLabelSprite(
        [sp.dockName.toUpperCase(), '[E] Naik / Panggil Kapal Selam Nitro'],
        { accent: '#38bdf8', titleColor: '#0369a1', lineHeight: 0.36 }
      );
      dockSign.position.set(sp.dockX, DECK_Y + 3.2, sp.dockZ + sp.dockD * 0.38);
      this.group.add(dockSign);

      // Jalan batu dari Dermaga & Helipad menuju pusat pulau
      this.box(4.4, 0.06, sp.radius * 0.95, m.road, sp.cx, DECK_Y + 0.02, sp.cz + sp.radius * 0.42, { cast: false });
      this.box(sp.radius * 0.72, 0.06, 4.2, m.road, (sp.cx + sp.padX) * 0.5, DECK_Y + 0.025, sp.padZ, { cast: false });

      // 4) ARSITEKTUR LANDMARK UNIK TIAP PULAU!
      if (sp.id === 'sakura') {
        // Kuil Pagoda Sakura 3-Tingkat Megah + Pohon Sakura Merah Muda + Gerbang Torii!
        const tx = sp.cx + 4;
        const tz = sp.cz - 10;
        this.box(10.5, 0.7, 10.5, m.stone, tx, DECK_Y + 0.35, tz, { cast: false });
        this.addColliderBox(tx - 5.2, DECK_Y, tz - 5.2, tx + 5.2, DECK_Y + 12, tz + 5.2);
        const sakuraPink = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, emissive: 0x9d174d, emissiveIntensity: 0.16, roughness: 0.58 });
        for (let lv = 0; lv < 3; lv++) {
          const w = 7.4 - lv * 1.65;
          const by = DECK_Y + 0.7 + lv * 3.8;
          this.box(w, 3.2, w, lv % 2 === 0 ? m.white : m.vermilion, tx, by + 1.6, tz, { cast: false });
          const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.98, 1.9, 4), m.darkRoof);
          roof.rotation.y = Math.PI / 4;
          roof.position.set(tx, by + 3.85, tz);
          this.group.add(roof);
        }
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 3.2, 8), m.gold);
        spire.position.set(tx, DECK_Y + 14.5, tz);
        this.group.add(spire);
        this._buildToriiGate(tx, tz + 10.5, 0, 1.2);
        // 4 Pohon Sakura mekar mengapit Kuil
        for (const [sx, sz] of [[tx - 10, tz - 2], [tx + 10, tz - 2], [tx - 9, tz + 10], [tx + 11, tz + 11]]) {
          const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 4.4, 8), m.bark);
          tr.position.set(sx, DECK_Y + 2.2, sz);
          this.group.add(tr);
          const cr = new THREE.Mesh(new THREE.DodecahedronGeometry(3.1, 1), sakuraPink);
          cr.scale.set(1.2, 0.75, 1.15);
          cr.position.set(sx, DECK_Y + 5.2, sz);
          this.group.add(cr);
          this.addColliderBox(sx - 0.8, DECK_Y, sz - 0.8, sx + 0.8, DECK_Y + 5, sz + 0.8);
        }
        // PORTAL HARDCORE RAKSASA di sisi barat pelataran Pulau Kuil Sakura Agung (sentuh langsung masuk!)
        this._buildFinalBossPortal(
          sp.cx - 19.5, DECK_Y, sp.cz - 8.5, Math.PI / 2, 1.32,
          [sp.cx - 12.5, 0.28, sp.cz - 8.5], sp.name,
          {
            idPrefix: 'hardcore-portal-',
            color1: 0xff2244,
            color2: 0xffbf1a,
            css: '#ff3355',
            stoneHex: 0x3b1218,
            reliefHex: 0x7a1c28,
            trimHex: 0xff6a00,
            auraPower: 2.15,
            tierLevel: 7,
            crownAltColor: 0xffbf1a,
            crownEmissive: 0xff4500,
            flameColor: 0xff3b1f,
            labelLines: [
              'PORTAL MODE HARDCORE',
              '1 NYAWA \u2022 MUSUH & BOSS 2x LEBIH GANAS!',
              'Hadiah: +2 \uD83D\uDC8E + 2 Gear Epic/Legendaris \u2022 Sentuh Masuk!'
            ],
            labelAccent: '#ff3355',
            labelTitleColor: '#be123c',
            onEnter: () => this.game.enterDifficultyDungeon('hardcore', sp.name, [sp.cx - 12.5, 0.28, sp.cz - 8.5])
          }
        );
      } else if (sp.id === 'viking') {
        // Benteng Batu Viking + Aula Besar Nordik + Menara Pengawas + Tungku Api Abadi!
        const vx = sp.cx - 4;
        const vz = sp.cz - 10;
        this.box(12.5, 5.2, 8.6, m.stone, vx, DECK_Y + 2.6, vz, { cast: false });
        this.addColliderBox(vx - 6.4, DECK_Y, vz - 4.5, vx + 6.4, DECK_Y + 8, vz + 4.5);
        const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(8.6, 4.4, 4), m.darkWood);
        hallRoof.rotation.y = Math.PI / 4;
        hallRoof.scale.set(1.15, 1.0, 0.85);
        hallRoof.position.set(vx, DECK_Y + 7.4, vz);
        this.group.add(hallRoof);
        const fireMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
        for (const sx of [-9.5, 9.5]) {
          const tw = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.7, 9.5, 8), m.stone);
          tw.position.set(vx + sx, DECK_Y + 4.75, vz + 3.5);
          this.group.add(tw);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.4, 8), m.darkRoof);
          cap.position.set(vx + sx, DECK_Y + 10.7, vz + 3.5);
          this.group.add(cap);
          const fl = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), fireMat);
          fl.position.set(vx + sx, DECK_Y + 12.6, vz + 3.5);
          this.group.add(fl);
          this.extraIslandCrystals.push({ mesh: fl, baseY: DECK_Y + 12.6, phase: sx });
          this.addColliderBox(vx + sx - 2.6, DECK_Y, vz + 3.5 - 2.6, vx + sx + 2.6, DECK_Y + 10, vz + 3.5 + 2.6);
        }
        // PORTAL MODE EXTREME RAKSASA di sisi timur pelataran Pulau Benteng Viking (sentuh langsung masuk!)
        this._buildFinalBossPortal(
          sp.cx + 19.5, DECK_Y, sp.cz - 7.5, -Math.PI / 2, 1.38,
          [sp.cx + 12.5, 0.28, sp.cz - 7.5], sp.name,
          {
            idPrefix: 'extreme-portal-',
            color1: 0xa855f7,
            color2: 0x22d3ee,
            css: '#c084fc',
            stoneHex: 0x18102e,
            reliefHex: 0x4c1d95,
            trimHex: 0x38bdf8,
            auraPower: 2.45,
            tierLevel: 7,
            crownAltColor: 0x22d3ee,
            crownEmissive: 0x9333ea,
            flameColor: 0xc026d3,
            labelLines: [
              'PORTAL MODE EXTREME',
              '1 NYAWA \u2022 GAUNTLET 3x SUPER BRUTAL!',
              'Hadiah: +4 \uD83D\uDC8E + 2 Gear Legendaris OC + GPU \u2022 Sentuh Masuk!'
            ],
            labelAccent: '#c084fc',
            labelTitleColor: '#7e22ce',
            onEnter: () => this.game.enterDifficultyDungeon('extreme', sp.name, [sp.cx + 12.5, 0.28, sp.cz - 7.5])
          }
        );
      } else if (sp.dragon) {
        // ARENA PERTARUNGAN NAGA TIONGKOK LANGSUNG DI PULAU SEDANG (terbuka luas & otomatis bertarung saat didekati!)
        const ax = sp.cx;
        const az = sp.cz - 3.5;
        const arenaMat = new THREE.MeshStandardMaterial({ color: 0x261d24, roughness: 0.72, metalness: 0.18 });
        const runeMat = new THREE.MeshStandardMaterial({
          color: sp.dragon.accentHex,
          emissive: sp.dragon.accentHex,
          emissiveIntensity: 1.45,
          roughness: 0.2
        });
        const arenaDisc = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 14.4, 0.16, 32), arenaMat);
        arenaDisc.position.set(ax, DECK_Y + 0.06, az);
        arenaDisc.receiveShadow = true;
        this.group.add(arenaDisc);

        for (const rad of [6.5, 13.4]) {
          const rMesh = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.16, 8, 40), runeMat);
          rMesh.rotation.x = Math.PI / 2;
          rMesh.position.set(ax, DECK_Y + 0.16, az);
          this.group.add(rMesh);
        }

        // 6 Pilar Gerbang Naga Merah-Emas mengelilingi sisi utara, barat, & timur arena (sisi selatan terbuka lebar dari Dock & Helipad!)
        const pillarAngles = [-Math.PI * 0.92, -Math.PI * 0.72, -Math.PI * 0.56, -Math.PI * 0.44, -Math.PI * 0.28, -Math.PI * 0.08];
        for (let pi = 0; pi < pillarAngles.length; pi++) {
          const a = pillarAngles[pi];
          const px = ax + Math.cos(a) * 14.8;
          const pz = az + Math.sin(a) * 14.8;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 6.2, 10), m.vermilion);
          col.position.set(px, DECK_Y + 3.1, pz);
          this.group.add(col);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 0.45, 8), m.gold);
          cap.position.set(px, DECK_Y + 6.3, pz);
          this.group.add(cap);
          const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), runeMat);
          orb.position.set(px, DECK_Y + 7.25, pz);
          this.group.add(orb);
          this.extraIslandCrystals.push({ mesh: orb, baseY: DECK_Y + 7.25, phase: pi * 0.9 + idx });
          this.addColliderBox(px - 0.75, DECK_Y, pz - 0.75, px + 0.75, DECK_Y + 6.5, pz + 0.75);
        }

        // Spawn Boss Naga Tiongkok 3D SkinnedMesh (assets/chinese_dragon.glb) yang langsung bertarung saat pemain mendekat!
        const dragonBoss = new OpenWorldChineseDragon(this.game, this.group, {
          id: sp.id,
          name: sp.dragon.name,
          cx: ax,
          cz: az,
          deckY: DECK_Y,
          arenaRadius: 15.5,
          aggroRadius: 15.8,
          leashRadius: 34.0,
          scaleColor: sp.dragon.scaleColor,
          emissiveColor: sp.dragon.emissiveColor,
          accentHex: sp.dragon.accentHex,
          accentCss: sp.dragon.accentCss,
          beamColor: sp.dragon.beamColor,
          dragonLength: 14.5
        });
        this.openWorldDragons.push(dragonBoss);
      } else if (sp.jensenBoss) {
        // ARENA SPECIAL BOSS TITISAN JENSEN HUANG DI PULAU SEDANG #2 (otomatis bertarung saat didekati!)
        const ax = sp.cx;
        const az = sp.cz - 3.5;
        const arenaMat = new THREE.MeshStandardMaterial({ color: 0x101815, roughness: 0.58, metalness: 0.35 });
        const runeMat = new THREE.MeshStandardMaterial({
          color: 0x76b900,
          emissive: 0x76b900,
          emissiveIntensity: 1.55,
          roughness: 0.2
        });
        const copperMat = new THREE.MeshStandardMaterial({
          color: 0xc86432,
          metalness: 0.85,
          roughness: 0.26
        });
        const arenaDisc = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 14.4, 0.16, 32), arenaMat);
        arenaDisc.position.set(ax, DECK_Y + 0.06, az);
        arenaDisc.receiveShadow = true;
        this.group.add(arenaDisc);

        for (const rad of [6.5, 13.4]) {
          const rMesh = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.16, 8, 40), runeMat);
          rMesh.rotation.x = Math.PI / 2;
          rMesh.position.set(ax, DECK_Y + 0.16, az);
          this.group.add(rMesh);
        }

        // 6 Pilar Cyber-RTX Obsidian & Tembaga mengelilingi sisi utara, barat, & timur arena
        const pillarAngles = [-Math.PI * 0.92, -Math.PI * 0.72, -Math.PI * 0.56, -Math.PI * 0.44, -Math.PI * 0.28, -Math.PI * 0.08];
        for (let pi = 0; pi < pillarAngles.length; pi++) {
          const a = pillarAngles[pi];
          const px = ax + Math.cos(a) * 14.8;
          const pz = az + Math.sin(a) * 14.8;
          const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.74, 6.4, 8), m.dark);
          col.position.set(px, DECK_Y + 3.2, pz);
          this.group.add(col);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.72, 0.48, 8), copperMat);
          cap.position.set(px, DECK_Y + 6.5, pz);
          this.group.add(cap);
          const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), runeMat);
          orb.position.set(px, DECK_Y + 7.45, pz);
          this.group.add(orb);
          this.extraIslandCrystals.push({ mesh: orb, baseY: DECK_Y + 7.45, phase: pi * 0.9 + idx });
          this.addColliderBox(px - 0.75, DECK_Y, pz - 0.75, px + 0.75, DECK_Y + 6.6, pz + 0.75);
        }

        // Spawn Special Boss TITISAN JENSEN HUANG (assets/titisan_jensen.glb) yang langsung bertarung saat pemain mendekat!
        const jensenBoss = new OpenWorldJensenBoss(this.game, this.group, {
          id: sp.id,
          name: sp.jensenBoss.name,
          cx: ax,
          cz: az,
          deckY: DECK_Y,
          arenaRadius: 15.5,
          aggroRadius: 15.8,
          leashRadius: 34.0,
          accentHex: sp.jensenBoss.accentHex,
          accentCss: sp.jensenBoss.accentCss,
          beamColor: sp.jensenBoss.beamColor,
          modelScale: 2.15
        });
        this.openWorldDragons.push(jensenBoss);
      }

      // 5) ALTAR BERKAH PULAU + KRISTAL BERPUTAR! (Untuk pulau sedang arena boss, ditempatkan rapi di tepi tenggara dekat dermaga!)
      const hasBossArena = !!(sp.dragon || sp.jensenBoss);
      const shX = hasBossArena ? (sp.cx + 12.5) : (sp.cx + (sp.id === 'sakura' ? 4 : -4));
      const shZ = hasBossArena ? (sp.cz + 12.0) : (sp.cz + 1);
      const shBase = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 2.05, 0.82, 10), m.stone);
      shBase.position.set(shX, DECK_Y + 0.41, shZ);
      this.group.add(shBase);
      this.addColliderBox(shX - 1.5, DECK_Y, shZ - 1.5, shX + 1.5, DECK_Y + 1.8, shZ + 1.5);
      const crys = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.72, 0),
        new THREE.MeshStandardMaterial({ color: sp.accentHex, emissive: sp.accentHex, emissiveIntensity: 1.5, roughness: 0.14 })
      );
      crys.position.set(shX, DECK_Y + 2.25, shZ);
      this.group.add(crys);
      this.extraIslandCrystals.push({ mesh: crys, baseY: DECK_Y + 2.25, phase: idx * 1.4 });
      const shLbl = makeLabelSprite(
        [`ALTAR ${sp.name.toUpperCase()}`, `[E] Klaim Berkah (+${sp.cudaBonus}×Gen CUDA & Heal)`],
        { accent: sp.accentCss, titleColor: sp.titleCss, lineHeight: 0.36 }
      );
      shLbl.position.set(shX, DECK_Y + 3.85, shZ);
      this.group.add(shLbl);

      let shrineClaimed = false;
      this.interactables.push({
        id: 'extra-shrine-' + sp.id,
        pos: new THREE.Vector3(shX, DECK_Y, shZ + 2.2),
        radius: 3.6,
        label: () => (shrineClaimed
          ? `[E] Pulihkan HP & Stamina 100% (${sp.name})`
          : `[E] Klaim Berkah ${sp.name} (+${sp.cudaBonus}×Gen CUDA & +${sp.scrapBonus}×Gen Scrap)`),
        action: () => {
          const gm = this.game;
          if (gm.player) {
            gm.player.hp = gm.player.maxHp;
            gm.player.stamina = 100;
            if (sp.speedBuff) gm.player.speedBuffT = Math.max(gm.player.speedBuffT || 0, 15);
          }
          if (gm.coop && gm.coop.active && gm.player2) {
            gm.player2.hp = gm.player2.maxHp;
            gm.player2.stamina = 100;
            if (sp.speedBuff) gm.player2.speedBuffT = Math.max(gm.player2.speedBuffT || 0, 15);
          }
          if (gm.combat) gm.combat.spawnBurst(new THREE.Vector3(shX, DECK_Y + 2.2, shZ), sp.accentHex, 24, 8, 1.0, 5);
          if (!shrineClaimed) {
            shrineClaimed = true;
            const gen = gm.data ? Math.max(1, gm.data.activeGen || 1) : 1;
            const cAdd = sp.cudaBonus * gen;
            const sAdd = sp.scrapBonus * gen;
            if (gm.data) {
              gm.data.cuda += cAdd;
              gm.data.scrap += sAdd;
            }
            if (gm.audio) gm.audio.victory();
            if (gm.ui) {
              gm.ui.popup({
                kicker: `BERKAH ${sp.name.toUpperCase()}!`,
                title: `+${formatNum(cAdd)} CUDA \u2022 +${formatNum(sAdd)} Scrap`,
                sub: sp.speedBuff ? 'HP 100% + Kecepatan +30% (15 detik)!' : 'HP & Stamina pulih 100%!',
                color: sp.accentCss
              });
            }
            if (gm.save) gm.save();
          } else {
            if (gm.audio) gm.audio.pickup();
            if (gm.ui) gm.ui.toast(`HP & Stamina pulih 100% di ${sp.name}!`);
          }
        }
      });

      // 6) 2 PETI HARTA & RUMPUN BAMBU 3D DI TIAP PULAU!
      sp.chests.forEach(([cx, cz], ci) => {
        const cg = new THREE.Group();
        cg.position.set(cx, DECK_Y, cz);
        this.group.add(cg);
        this.box(1.35, 0.74, 0.92, m.darkWood, 0, 0.37, 0, { parent: cg, cast: false });
        const band = this.box(1.4, 0.14, 0.98, m.gold, 0, 0.57, 0, { parent: cg, cast: false });
        const clbl = makeLabelSprite(['PETI PULAU', '[E] Buka'], { accent: '#f5b81d', titleColor: '#b45309', lineHeight: 0.32 });
        clbl.position.set(0, 1.55, 0);
        cg.add(clbl);
        let opened = false;
        this.interactables.push({
          id: `extra-chest-${sp.id}-${ci}`,
          pos: new THREE.Vector3(cx, DECK_Y, cz),
          radius: 3.2,
          label: () => (opened ? '' : `[E] Buka Peti Harta ${sp.name}`),
          action: () => {
            if (opened) return;
            opened = true;
            band.visible = false;
            clbl.visible = false;
            const gen = this.game.data.activeGen || 1;
            const c = (sp.kind === 'large' ? 200 : 140) * gen;
            const s = (sp.kind === 'large' ? 85 : 65) * gen;
            this.game.data.cuda += c;
            this.game.data.scrap += s;
            if (ci === 0) this.game.data.consumables.repair++;
            else this.game.data.consumables.energy++;
            this.game.audio.chest();
            this.game.combat.spawnBurst(new THREE.Vector3(cx, DECK_Y + 0.9, cz), 0xffdf6b, 18, 6.5, 0.8);
            this.game.ui.popup({
              kicker: `PETI ${sp.name.toUpperCase()}`,
              title: `+${formatNum(c)} CUDA & +${formatNum(s)} Scrap`,
              sub: ci === 0 ? '+1 Repair Kit' : '+1 Energy Drink',
              color: '#f5b81d'
            });
          }
        });
      });

      for (const [bx, bz, scY] of sp.bamboos) {
        this.bambooPlacements.push({
          x: bx, y: DECK_Y, z: bz,
          scaleY: scY,
          scaleXZ: scY * 0.88,
          rotY: bx * 0.35 + bz * 0.25,
          colorIdx: Math.abs(Math.round(bx + bz)) % 4
        });
        this.addColliderBox(bx - 1.0, DECK_Y, bz - 1.0, bx + 1.0, DECK_Y + 5.5, bz + 1.0);
      }

      // Daftarkan ke daftar pulau tambahan agar Helikopter & Kapal Selam otomatis mengenali semuanya!
      this.extraIslands.push({
        id: sp.id,
        name: sp.name,
        tag: sp.tag,
        cx: sp.cx,
        cz: sp.cz,
        radius: sp.radius,
        landR: sp.radius - 1.5,
        subAvoidR: sp.subAvoidR,
        padPos: padPos.clone(),
        dockPx: sp.dockX,
        dockPy: DECK_Y,
        dockPz: sp.dockZ,
        buoyPos: new THREE.Vector3(sp.buoyX, SEA_Y, sp.buoyZ),
        dockName: sp.dockName
      });
    }
  }

  _loadCustomHelicopter() {
    const loader = new GLTFLoader();
    loader.load(
      'assets/helicopter.glb',
      (gltf) => {
        if (!this.heli || !this.heli.group) return;
        const model = gltf.scene;

        // Hapus bidang lantai Blender bawaan ("Plane" / material "FLOOR") agar mendarat mulus di atas Helipad "H"
        const toRemove = [];
        model.traverse((obj) => {
          if (obj.isMesh) {
            const matName = obj.material && obj.material.name ? obj.material.name : '';
            if (obj.name === 'Plane' || matName === 'FLOOR') {
              toRemove.push(obj);
              return;
            }
            obj.castShadow = true;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mt of mats) {
              if (!mt) continue;
              if (mt.name === 'WINDSHIELD') {
                // Kaca kokpit gelap solid agar pemain di dalam benar-benar tidak terlihat!
                mt.transparent = true;
                mt.opacity = 0.88;
                mt.color.setHex(0x0b1a2a);
                mt.roughness = 0.1;
                mt.metalness = 0.45;
              } else if (mt.name === 'LIGHTS') {
                mt.emissiveIntensity = Math.max(mt.emissiveIntensity || 1.0, 1.8);
              } else if (mt.isMeshStandardMaterial || mt.isMeshPhysicalMaterial) {
                // Jaga logam tetap terang & terbaca jelas di bawah cahaya matahari luar ruangan
                if (typeof mt.metalness === 'number' && mt.metalness > 0.58) mt.metalness = 0.58;
                if (typeof mt.roughness === 'number' && mt.roughness < 0.24) mt.roughness = 0.24;
              }
            }
          }
        });
        for (const rm of toRemove) {
          if (rm.parent) rm.parent.remove(rm);
          if (rm.geometry) rm.geometry.dispose();
        }

        // Perbesar ukuran helikopter (bentang 15.2 m) agar megah & badan player tertutup penuh di kokpit!
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxHoriz = Math.max(size.x, size.z, 0.001);
        const scale = 15.2 / maxHoriz;
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -box.min.y * scale + 0.06, -center.z * scale);

        // Gantikan helikopter prosedural dengan model custom GLB
        if (this.heli.fallbackGroup) {
          this.heli.group.remove(this.heli.fallbackGroup);
          disposeTree(this.heli.fallbackGroup);
          this.heli.fallbackGroup = null;
        }
        this.heli.group.add(model);
        this.heli.customModel = model;
        this.heli.customLoaded = true;

        // Jalankan animasi rotor/turbin bawaan file GLB (dikontrol kecepatan oleh status idle / terbang)
        if (gltf.animations && gltf.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(model);
          const action = mixer.clipAction(gltf.animations[0]);
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.play();
          this.heli.mixer = mixer;
        }
      },
      undefined,
      (err) => {
        console.warn('Gagal memuat assets/helicopter.glb, menggunakan model cadangan:', err);
      }
    );
  }

  isHeliUnlocked(data) {
    if (!data || !data.cleared) return false;
    return Object.values(data.cleared).some((v) => Number(v) >= 1);
  }

  _refreshHelipad(data) {
    const unlocked = this.isHeliUnlocked(data);
    this.heliUnlocked = unlocked;
    if (!unlocked) this.resetHeli();
    if (this.heliPadRingMat) {
      this.heliPadRingMat.color.setHex(unlocked ? 0x22c55e : 0xe11d48);
      this.heliPadRingMat.emissive.setHex(unlocked ? 0x16a34a : 0xe11d48);
    }
    if (this.heliHubLabel) {
      setLabelSprite(
        this.heliHubLabel,
        unlocked
          ? ['HELIPAD BINUSIAN LAB', 'TERBUKA \u2713 \u2022 Helikopter Siap!', '[E] Kendarai Helikopter Bebas']
          : ['HELIPAD BINUSIAN LAB', 'TERKUNCI', 'Selesaikan Portal Stage 1 dulu!'],
        {
          accent: unlocked ? '#22c55e' : '#e11d48',
          titleColor: unlocked ? '#15803d' : '#e11d48',
          lineHeight: 0.42
        }
      );
    }
  }

  _getHeliLandInfo(x, z) {
    // Cek permukaan aman di bawah helikopter (Rooftop Menara, semua 8 Pulau, Helipad, atau Hub utama)
    if (Math.abs(x) <= 9.2 && z >= -116 && z <= -100) return { landable: true, y: 26.05, zone: 'rooftop' };
    if (Math.hypot(x - 16, z - (-206)) <= 27.0) return { landable: true, y: 0.25, zone: 'dragon' };
    if (Math.hypot(x - 76, z - (-106)) <= 20.5) return { landable: true, y: 0.25, zone: 'island2' };
    if (Math.hypot(x - (-60), z - (-92)) <= 13.5) return { landable: true, y: 0.25, zone: 'castle' };
    if (this.extraIslands) {
      for (let i = 0; i < this.extraIslands.length; i++) {
        const ei = this.extraIslands[i];
        if (Math.hypot(x - ei.cx, z - ei.cz) <= ei.landR) {
          return { landable: true, y: 0.25, zone: ei.id, island: ei };
        }
      }
    }
    if (Math.hypot(x, z - (-104)) <= 18.0 && !(Math.abs(x) <= 8.5 && z >= -115 && z <= -100)) return { landable: true, y: 0.25, zone: 'pagoda' };
    if (Math.hypot(x - 28, z - (-42.5)) <= 6.4) return { landable: true, y: 0.25, zone: 'hubpad' };
    if (Math.abs(x) <= 78 && z >= -46 && z <= 78) return { landable: true, y: 0.05, zone: 'hub' };
    return { landable: false, y: 1.8, zone: 'ocean' };
  }

  _setPassengersHidden(hidden) {
    const g = this.game;
    if (!g) return;
    if (g.player) {
      g.player.root.visible = hidden ? false : !(g.camRig && g.camRig.firstPerson);
      g.player.blob.visible = hidden ? false : !(g.camRig && g.camRig.firstPerson);
      if (hidden) {
        g.player.inWater = false;
        if (g.player.swimRing) g.player.swimRing.visible = false;
      }
      if (g.p1Tag) g.p1Tag.visible = hidden ? false : !!(g.coop && g.coop.active);
    }
    if (g.coop && g.coop.active && g.player2) {
      g.player2.root.visible = hidden ? false : !(g.camRig2 && g.camRig2.firstPerson);
      g.player2.blob.visible = hidden ? false : !(g.camRig2 && g.camRig2.firstPerson);
      if (hidden) {
        g.player2.inWater = false;
        if (g.player2.swimRing) g.player2.swimRing.visible = false;
      }
      if (g.p2Tag) g.p2Tag.visible = hidden ? false : true;
    }
  }

  boardHelicopter() {
    if (!this.heli || this.isHeliRiding()) return;
    if (!this.heliUnlocked) {
      if (this.game && this.game.audio) this.game.audio.error();
      if (this.game && this.game.ui) {
        this.game.ui.toast('Helikopter terkunci! Selesaikan Dungeon Portal Stage 1 (Memory Lane) dulu!', 3200);
      }
      return;
    }
    const h = this.heli;
    h.piloting = true;
    h.flying = false;
    h.boardGrace = 0.38;
    h.vel.set(0, 4.8, 0); // Langsung terangkat mulus dari landasan!
    h.pitch = 0;
    h.roll = 0;
    h.yaw = h.group.rotation.y;

    this._setPassengersHidden(true);
    if (this.game && this.game.player) this.game.player.vel.set(0, 0, 0);
    if (this.game && this.game.coop && this.game.coop.active && this.game.player2) this.game.player2.vel.set(0, 0, 0);
    if (this.game && this.game.combat) {
      this.game.combat.spawnShockwave(h.group.position.clone(), 6.8, 0x38bdf8, 0.42);
      this.game.combat.spawnBurst(h.group.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xdbeafe, 16, 7, 0.75, 4);
    }
    if (this.game && this.game.audio && this.game.audio.heliFlight) this.game.audio.heliFlight();
    if (this.game && this.game.ui) {
      this.game.ui.setPrompt(null);
      this.game.ui.setP2Prompt(null);
      this.game.ui.toast('Kamu mengendarai Helikopter! [WASD] Terbang • [Spasi] Naik • [Ctrl/Z] Turun • [Shift] Turbo • [Q] Auto Pulau/Kastil/Hub • [E] Turun', 4200);
    }
  }

  startHeliFlight(target) {
    if (!this.heli) return;
    const dest = target === true ? 'island2' : (target === false ? 'hub' : (target || 'island2'));
    if (dest !== 'hub' && !this.heliUnlocked) {
      if (this.game && this.game.audio) this.game.audio.error();
      if (this.game && this.game.ui) {
        this.game.ui.toast('Helikopter terkunci! Selesaikan Dungeon Portal Stage 1 (Memory Lane) dulu!', 3200);
      }
      return;
    }
    const h = this.heli;
    h.piloting = false;
    h.dest = dest;
    h.toIsland = dest !== 'hub';
    h.fromPos.copy(h.group.position);
    const extraDest = this.extraIslands ? this.extraIslands.find((ei) => ei.id === dest) : null;
    const destPos = extraDest
      ? extraDest.padPos
      : (dest === 'dragon'
        ? h.dragonPos
        : (dest === 'castle' ? h.castlePos : (dest === 'island2' ? h.islandPos : h.hubPos)));
    h.toPos.copy(destPos);
    h.flying = true;
    h.t = 0;
    h.vel.set(0, 0, 0);
    this._setPassengersHidden(true);
    if (this.game && this.game.audio && this.game.audio.heliFlight) this.game.audio.heliFlight();
    if (this.game && this.game.ui) {
      const msg = extraDest
        ? `Auto-Pilot aktif menuju ${extraDest.name} (${extraDest.tag}) — tekan WASD untuk ambil alih manual...`
        : (dest === 'dragon'
          ? 'Auto-Pilot aktif menuju Pulau Spesial Naga Hitam (tekan WASD untuk ambil alih manual)...'
          : (dest === 'castle'
            ? 'Auto-Pilot aktif menuju Pulau Kastil Stronghold (tekan WASD untuk ambil alih manual)...'
            : (dest === 'island2'
              ? 'Auto-Pilot aktif menuju Pulau Mercusuar (tekan WASD untuk ambil alih manual)...'
              : 'Auto-Pilot aktif kembali ke Helipad Binusian Lab (tekan WASD untuk manual)...')));
      this.game.ui.toast(msg, 3000);
    }
  }

  exitHelicopter() {
    if (!this.heli || !this.isHeliRiding()) return;
    const h = this.heli;
    const pos = h.group.position;
    const land = this._getHeliLandInfo(pos.x, pos.z);
    if (!land.landable) {
      if (this.game && this.game.audio) this.game.audio.error();
      if (this.game && this.game.ui) {
        this.game.ui.toast('Tidak bisa turun di atas laut! Terbanglah ke daratan, Pulau Mercusuar, Pulau Kastil, Rooftop, atau Helipad dulu.', 2800);
      }
      return;
    }

    h.piloting = false;
    h.flying = false;
    h.vel.set(0, 0, 0);
    h.pitch = 0;
    h.roll = 0;
    pos.y = land.y;
    h.group.rotation.set(0, h.yaw, 0);
    h.atIsland = land.zone !== 'hub' && land.zone !== 'hubpad';

    // Tempatkan pemain di samping aman helikopter (mengarah ke pusat pulau/hub agar tidak terjebak pagar)
    let cx = 0;
    let cz = 0;
    if (land.island) { cx = land.island.cx; cz = land.island.cz; }
    else if (land.zone === 'dragon') { cx = 16; cz = -194; }
    else if (land.zone === 'island2') { cx = 76; cz = -106; }
    else if (land.zone === 'castle') { cx = -60; cz = -92; }
    else if (land.zone === 'rooftop' || land.zone === 'pagoda') { cx = 0; cz = -107; }
    let ex = cx - pos.x;
    let ez = cz - pos.z;
    const el = Math.hypot(ex, ez);
    if (el > 0.2) { ex /= el; ez /= el; } else { ex = 0; ez = 1; }
    let dropX = pos.x + ex * 6.8;
    let dropZ = pos.z + ez * 6.8;
    if (land.zone === 'rooftop') {
      dropX = Math.max(-7.2, Math.min(7.2, dropX));
      dropZ = Math.max(-113.5, Math.min(-101.5, dropZ));
    } else if (land.zone === 'castle') {
      dropX = Math.max(-71.2, Math.min(-50.4, dropX));
      dropZ = Math.max(-103.2, Math.min(-80.8, dropZ));
    }

    const g = this.game;
    if (g && g.audio) g.audio.land();
    if (g && g.combat) g.combat.spawnShockwave(pos.clone(), 5.8, 0x22c55e, 0.35);
    if (g && g.player) {
      g.player.pos.set(dropX, land.y + 0.06, dropZ);
      g.player.vel.set(0, 0, 0);
      g.player.onGround = true;
      g.player.facing = h.yaw;
      g.player.root.position.copy(g.player.pos);
      g.player.root.rotation.y = g.player.facing;
      if (g.player.blob) g.player.blob.position.set(dropX, land.y + 0.08, dropZ);
    }
    if (g && g.coop && g.coop.active && g.player2) {
      g.player2.pos.set(dropX + 1.9, land.y + 0.06, dropZ);
      g.player2.vel.set(0, 0, 0);
      g.player2.onGround = true;
      g.player2.facing = h.yaw;
      g.player2.root.position.copy(g.player2.pos);
      g.player2.root.rotation.y = g.player2.facing;
      if (g.player2.blob) g.player2.blob.position.set(dropX + 1.9, land.y + 0.08, dropZ);
    }
    this._setPassengersHidden(false);
    if (g && g._updateObjective) g._updateObjective();
    if (g && g.ui) g.ui.toast('Helikopter mendarat! Tekan [E] di dekat helikopter untuk mengendarai lagi.', 2600);
  }

  recallHelicopterTo(padPos, yaw, padName) {
    if (!this.heli || !this.heliUnlocked || this.isHeliRiding()) return;
    const h = this.heli;
    h.group.position.copy(padPos);
    h.yaw = yaw;
    h.pitch = 0;
    h.roll = 0;
    h.vel.set(0, 0, 0);
    h.group.rotation.set(0, yaw, 0);
    h.atIsland = padPos.distanceTo(h.islandPos) < 5;
    if (this.game && this.game.audio) this.game.audio.portal();
    if (this.game && this.game.combat) {
      this.game.combat.spawnShockwave(padPos.clone(), 6.5, 0x38bdf8, 0.42);
      this.game.combat.spawnBurst(padPos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0x38bdf8, 22, 8, 0.85, 5);
    }
    if (this.game && this.game.ui) {
      this.game.ui.toast(`Helikopter dipanggil ke ${padName}! Tekan [E] untuk mengendarai!`, 2600);
    }
  }

  isHeliRiding() {
    return !!(this.heli && (this.heli.piloting || this.heli.flying));
  }

  resetHeli() {
    if (!this.heli) return;
    this.heli.piloting = false;
    this.heli.flying = false;
    this.heli.atIsland = false;
    this.heli.t = 0;
    this.heli.vel.set(0, 0, 0);
    this.heli.yaw = Math.PI * 0.78;
    this.heli.pitch = 0;
    this.heli.roll = 0;
    this.heli.group.position.copy(this.heli.hubPos);
    this.heli.group.rotation.set(0, this.heli.yaw, 0);
    this._setPassengersHidden(false);
  }

  _buildSubmarineFallbackMesh() {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x243040, metalness: 0.65, roughness: 0.3 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.6, metalness: 0.5, roughness: 0.25 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.4, transparent: true, opacity: 0.72, roughness: 0.1 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.75, 9.4, 10, 18), hullMat);
    body.rotation.x = Math.PI / 2;
    body.scale.set(1.15, 1, 0.72);
    body.position.y = 0.25;
    g.add(body);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.35, 3.4), trimMat);
    tower.position.set(0, 1.15, 0.6);
    g.add(tower);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10), glassMat);
    canopy.scale.set(1.0, 0.65, 1.45);
    canopy.position.set(0, 0.85, 3.6);
    g.add(canopy);
    return g;
  }

  _buildNitroSubmarine() {
    // KAPAL SELAM NITRO 3D (assets/submarine.glb) — BISA DINAIKI & JELAJAHI SELURUH LAUTAN TANPA BATAS!
    const m = this.mats;
    const SEA_Y = -1.55;
    const DECK_Y = 0.25;
    const homePos = new THREE.Vector3(14.5, SEA_Y, -59.5);
    const homeYaw = Math.PI * 0.86;

    // 1. DERMAGA KAPAL SELAM NITRO di sisi Timur Dermaga Utara Hub (x = 12.6, z = -47.8)
    const pierX = 12.6;
    const pierZ = -47.8;
    const neonCyan = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.3
    });
    // Perluasan dermaga kayu tepat menyambung dari Dermaga Utara (x = 8..17.2)
    this.box(9.2, 0.25, 4.8, m.darkWood, pierX, 0.125, pierZ, { cast: false });
    this.box(9.3, 0.08, 0.18, neonCyan, pierX, 0.28, pierZ - 2.35, { cast: false });
    this.addColliderBox(pierX - 4.7, -0.5, pierZ - 2.5, pierX + 4.7, 0.25, pierZ + 2.5);
    // 2 Bolder tambat kapal + pelampung suar bercahaya
    for (const bx of [pierX - 3.2, pierX + 3.2]) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.85, 10), m.dark);
      bollard.position.set(bx, 0.65, pierZ - 1.9);
      this.group.add(bollard);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), neonCyan);
      cap.position.set(bx, 1.15, pierZ - 1.9);
      this.group.add(cap);
    }
    const hubDockSign = makeLabelSprite(
      ['DERMAGA KAPAL SELAM NITRO', '[E] Naik / Panggil Kapal Selam', 'Jelajahi Seluruh Lautan & 3 Pulau!'],
      { accent: '#38bdf8', titleColor: '#0369a1', lineHeight: 0.42 }
    );
    hubDockSign.position.set(pierX, 4.1, pierZ - 1.9);
    this.group.add(hubDockSign);

    // 2. GRUP UTAMA KAPAL SELAM NITRO (mengapung tepat di depan Dermaga Hub!)
    const subRoot = new THREE.Group();
    subRoot.name = 'nitro_submarine';
    subRoot.position.copy(homePos);
    subRoot.rotation.y = homeYaw;
    this.group.add(subRoot);

    const fallbackMesh = this._buildSubmarineFallbackMesh();
    subRoot.add(fallbackMesh);

    // Efek Semburan Nitro Hydro-Jet (menyala terang biru-cyan saat menekan [Shift] Nitro Boost!)
    const jetMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const jetGroup = new THREE.Group();
    jetGroup.position.set(0, 0.18, -6.75);
    subRoot.add(jetGroup);
    for (const jx of [-1.05, 1.05]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.68, 4.2, 12, 1, true), jetMat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.set(jx, 0, -2.1);
      jetGroup.add(cone);
    }

    // Lampu sorot bawah laut di moncong kapal selam (+Z)
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xbaf4ff,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const headBeam = new THREE.Mesh(new THREE.ConeGeometry(2.8, 13.5, 14, 1, true), beamMat);
    headBeam.rotation.x = Math.PI / 2;
    headBeam.position.set(0, -0.05, 12.2);
    subRoot.add(headBeam);

    // Label melayang di atas Kapal Selam saat sedang terparkir
    const subFloatLabel = makeLabelSprite(
      ['NITRO SUBMARINE', '[E] Naik & Kemudikan Kapal!'],
      { accent: '#38bdf8', titleColor: '#0284c7', lineHeight: 0.42 }
    );
    subFloatLabel.position.set(0, 4.1, 0);
    subRoot.add(subFloatLabel);

    this.sub = {
      group: subRoot,
      fallbackGroup: fallbackMesh,
      customModel: null,
      thrusterMats: [],
      jetGroup,
      jetMat,
      headBeam,
      floatLabel: subFloatLabel,
      homePos: homePos.clone(),
      homeYaw,
      seaY: SEA_Y,
      vel: new THREE.Vector3(),
      yaw: homeYaw,
      pitch: 0,
      roll: 0,
      depth: 0,
      piloting: false,
      boardGrace: 0,
      nitroSoundCd: 0,
      wasSubmerged: false,
      bridgeTipShown: false
    };

    // 3. INTERAKSI DINAMIS MENEMPEL DI KAPAL SELAM (bisa dinaiki dari dermaga/pantai pulau mana saja!)
    this.interactables.push({
      id: 'sub-board-dynamic',
      pos: subRoot.position,
      radius: 17.5,
      label: () => {
        if (this.isSubRiding() || this.isHeliRiding()) return '';
        return '[E] Naik Kapal Selam Nitro (Jelajahi Lautan Bebas!)';
      },
      action: () => this.boardSubmarine()
    });

    // 4. POS DERMAGA & PANGGIL KAPAL SELAM DI HUB + SELURUH 8 PULAU (termasuk 2 Pulau Besar & 2 Pulau Sedang baru!)
    const dockPoints = [
      { id: 'sub-dock-hub',      name: 'Dermaga Utama Hub',         px: pierX, py: DECK_Y, pz: pierZ,  dock: homePos.clone(),                       yaw: homeYaw,        buildPost: false },
      { id: 'sub-dock-tower',    name: 'Dermaga Pulau Menara',      px: 17.0,  py: DECK_Y, pz: -96.5,  dock: new THREE.Vector3(33.5, SEA_Y, -96.5), yaw: Math.PI * 0.5,  buildPost: true },
      { id: 'sub-dock-island2',  name: 'Dermaga Pulau Mercusuar',   px: 76.0,  py: DECK_Y, pz: -86.2,  dock: new THREE.Vector3(76.0, SEA_Y, -68.0), yaw: Math.PI,        buildPost: true },
      { id: 'sub-dock-castle',   name: 'Dermaga Pulau Kastil',      px: -49.0, py: DECK_Y, pz: -84.0,  dock: new THREE.Vector3(-46.0, SEA_Y, -71.5), yaw: Math.PI * 0.15, buildPost: true },
      { id: 'sub-dock-dragon',   name: 'Dermaga Pulau Naga Hitam',  px: 24.5,  py: DECK_Y, pz: -180.5, dock: new THREE.Vector3(26.0, SEA_Y, -162.0), yaw: 0,              buildPost: true }
    ];
    if (this.extraIslands) {
      for (const ei of this.extraIslands) {
        dockPoints.push({
          id: 'sub-dock-' + ei.id,
          name: ei.dockName,
          px: ei.dockPx,
          py: ei.dockPy,
          pz: ei.dockPz,
          dock: ei.buoyPos.clone(),
          yaw: 0,
          buildPost: false
        });
      }
    }
    for (const dp of dockPoints) {
      if (dp.buildPost) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.3, 10), m.dark);
        post.position.set(dp.px, dp.py + 0.65, dp.pz);
        this.group.add(post);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), neonCyan);
        orb.position.set(dp.px, dp.py + 1.45, dp.pz);
        this.group.add(orb);
        const lbl = makeLabelSprite(
          ['DERMAGA KAPAL SELAM', '[E] Naik / Panggil Kapal'],
          { accent: '#38bdf8', titleColor: '#0369a1', lineHeight: 0.34 }
        );
        lbl.position.set(dp.px, dp.py + 2.75, dp.pz);
        this.group.add(lbl);
      }
      // Pelampung suar mengapung di air tempat tambat kapal
      const buoy = new THREE.Group();
      buoy.position.set(dp.dock.x, SEA_Y + 0.15, dp.dock.z);
      this.group.add(buoy);
      const bRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.18, 8, 16), neonCyan);
      bRing.rotation.x = Math.PI / 2;
      buoy.add(bRing);
      this.subBuoys.push({ group: buoy, baseY: SEA_Y + 0.15, phase: dp.dock.x * 0.13 + dp.dock.z * 0.07 });

      this.interactables.push({
        id: dp.id,
        pos: new THREE.Vector3(dp.px, dp.py, dp.pz),
        radius: 6.2,
        label: () => {
          if (!this.sub || this.isSubRiding() || this.isHeliRiding()) return '';
          const d = Math.hypot(this.sub.group.position.x - dp.dock.x, this.sub.group.position.z - dp.dock.z);
          return d > 20
            ? `[E] Panggil & Naik Kapal Selam Nitro ke ${dp.name}`
            : `[E] Naik Kapal Selam Nitro (${dp.name})`;
        },
        action: () => {
          const d = Math.hypot(this.sub.group.position.x - dp.dock.x, this.sub.group.position.z - dp.dock.z);
          if (d > 20) this.recallSubmarineTo(dp.dock, dp.yaw, dp.name);
          this.boardSubmarine();
        }
      });
    }

    this._loadCustomSubmarine();
  }

  _loadCustomSubmarine() {
    const loader = new GLTFLoader();
    loader.load(
      'assets/submarine.glb',
      (gltf) => {
        if (!this.sub || !this.sub.group || !this.sub.group.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        const thrusterMats = [];
        model.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mt of mats) {
            if (!mt) continue;
            mt.side = THREE.DoubleSide;
            if (mt.name === 'SubThrusters') {
              mt.emissive = new THREE.Color(0x22d3ee);
              mt.emissiveIntensity = 1.25;
              thrusterMats.push(mt);
            } else if (mt.name === 'SubNitroTrim') {
              mt.emissiveIntensity = 1.15;
            } else if (mt.name === 'SubLights') {
              mt.emissiveIntensity = 2.1;
            } else if (mt.name === 'SubGlass') {
              mt.transparent = true;
              mt.opacity = 0.72;
              mt.roughness = 0.08;
              mt.metalness = 0.35;
            }
            mt.needsUpdate = true;
          }
        });

        if (this.sub.fallbackGroup) {
          this.sub.group.remove(this.sub.fallbackGroup);
          disposeTree(this.sub.fallbackGroup);
          this.sub.fallbackGroup = null;
        }
        this.sub.group.add(model);
        this.sub.customModel = model;
        this.sub.thrusterMats = thrusterMats;
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/submarine.glb, memakai model cadangan:', err);
      }
    );
  }

  isSubRiding() {
    return !!(this.sub && this.sub.piloting);
  }

  boardSubmarine() {
    if (!this.sub || this.isSubRiding() || this.isHeliRiding()) return;
    const s = this.sub;
    s.piloting = true;
    s.boardGrace = 0.38;
    s.vel.set(0, 0, 0);
    s.pitch = 0;
    s.roll = 0;
    s.yaw = s.group.rotation.y;
    s.nitroSoundCd = 0;
    if (s.floatLabel) s.floatLabel.visible = false;

    this._setPassengersHidden(true);
    if (this.game && this.game.player) this.game.player.vel.set(0, 0, 0);
    if (this.game && this.game.coop && this.game.coop.active && this.game.player2) this.game.player2.vel.set(0, 0, 0);
    if (this.game && this.game.combat) {
      this._subScratch.set(s.group.position.x, s.seaY + 0.15, s.group.position.z);
      this.game.combat.spawnShockwave(this._subScratch, 7.2, 0x38bdf8, 0.45);
      this.game.combat.spawnBurst(this._subScratch, 0xdffeff, 18, 7, 0.75, 4);
    }
    if (this.game && this.game.audio && this.game.audio.subLaunch) this.game.audio.subLaunch();
    if (this.game && this.game.ui) {
      this.game.ui.setPrompt(null);
      this.game.ui.setP2Prompt(null);
      this.game.ui.toast('Kamu mengemudikan Kapal Selam Nitro! [WASD] Kemudi • [Shift] NITRO • [Ctrl/Z] Selam (Bisa Lewat Bawah Jembatan!) • [Spasi] Muncul • [Q] Pulang Dermaga • [E] Turun', 4800);
    }
  }

  _getSubDisembarkInfo(x, z) {
    // Cek daratan / pulau terdekat agar pemain bisa turun dengan aman dari kapal selam!
    if (z >= -74 && Math.abs(x) <= 95) {
      const dropX = x < -6 ? -12.5 : 12.6;
      return { ok: true, name: 'Dermaga Utama Hub', x: dropX, y: 0.28, z: -47.6, facing: 0 };
    }
    if (Math.hypot(x, z - (-104)) <= 45) {
      return { ok: true, name: 'Pulau Menara', x: 0, y: 0.28, z: -90.5, facing: Math.PI };
    }
    if (Math.hypot(x - 76, z - (-106)) <= 50) {
      return { ok: true, name: 'Pulau Mercusuar', x: 72.0, y: 0.28, z: -95.0, facing: Math.PI * 0.2 };
    }
    if (Math.hypot(x - 16, z - (-206)) <= 56) {
      return { ok: true, name: 'Pulau Spesial Naga Hitam', x: 22.0, y: 0.28, z: -183.5, facing: Math.PI };
    }
    if (Math.hypot(x - (-60), z - (-92)) <= 38 || Math.hypot(x - (-92), z - (-124)) <= 56) {
      return { ok: true, name: 'Pulau Kastil Stronghold', x: -53.0, y: 0.28, z: -86.0, facing: -Math.PI * 0.75 };
    }
    if (this.extraIslands) {
      for (let i = 0; i < this.extraIslands.length; i++) {
        const ei = this.extraIslands[i];
        if (Math.hypot(x - ei.cx, z - ei.cz) <= ei.radius + 28 || Math.hypot(x - ei.buoyPos.x, z - ei.buoyPos.z) <= 22) {
          return { ok: true, name: ei.dockName, x: ei.dockPx, y: 0.28, z: ei.dockPz, facing: Math.PI };
        }
      }
    }
    return { ok: false };
  }

  _resolveSubOceanObstacles(pos, depth) {
    // Batas luas samudra yang dapat dijelajahi (920m x 462m lautan lepas!)
    pos.x = Math.max(-460, Math.min(460, pos.x));
    pos.z = Math.max(-520, Math.min(-57.8, pos.z));

    // Jembatan Laut Pulau Menara (x ∈ [-3.4, +3.4], z ∈ [-86, -50]):
    // Saat di permukaan (depth > -0.65), dorong halus ke samping; saat MENYELAM (depth <= -0.65), bisa lewat langsung di bawah jembatan!
    if (depth > -0.65 && pos.z > -87 && pos.z < -53 && Math.abs(pos.x) < 6.4) {
      pos.x = pos.x >= 0 ? 6.4 : -6.4;
      if (this.sub && !this.sub.bridgeTipShown && this.game && this.game.ui) {
        this.sub.bridgeTipShown = true;
        this.game.ui.toast('Tips: Tahan [Ctrl] atau [Z] untuk MENYELAM melewati kolong Jembatan Laut!', 3200);
      }
    }

    // Dorong keluar radial halus terhadap tebing 8 pulau, karang laut, & 2 tiang Torii Laut (tengah gerbang Torii terbuka lebar!)
    const circles = [
      [0, -104, 31.5],      // Pulau Menara
      [76, -106, 35.5],     // Pulau Mercusuar (Pulau #2)
      [-92, -124, 40.5],    // Pulau Kastil Stronghold (Pulau #3)
      [-60, -92, 22.5],     // Pelataran Helipad C Pulau Kastil
      [16, -206, 42.5],     // Pulau Spesial Naga Hitam (Pulau #4)
      [34, -84, 7.6],       // Karang Laut
      [44, -92, 5.8],
      [-40, -90, 7.6],
      [110, -144, 10.2],
      [-124, -74, 10.2],
      [-33.1, -83.2, 2.5],  // Tiang kiri Gerbang Torii Laut (tengah Torii bisa diterobos!)
      [-22.9, -80.8, 2.5]   // Tiang kanan Gerbang Torii Laut
    ];
    if (this.extraIslands) {
      for (let i = 0; i < this.extraIslands.length; i++) {
        const ei = this.extraIslands[i];
        circles.push([ei.cx, ei.cz, ei.subAvoidR]);
      }
    }
    for (let i = 0; i < circles.length; i++) {
      const cx = circles[i][0];
      const cz = circles[i][1];
      const minR = circles[i][2];
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < minR * minR) {
        const d = Math.sqrt(d2) || 0.001;
        pos.x = cx + (dx / d) * minR;
        pos.z = cz + (dz / d) * minR;
      }
    }
  }

  exitSubmarine() {
    if (!this.sub || !this.isSubRiding()) return;
    const s = this.sub;
    const pos = s.group.position;
    const info = this._getSubDisembarkInfo(pos.x, pos.z);
    if (!info.ok) {
      if (this.game && this.game.audio) this.game.audio.error();
      if (this.game && this.game.ui) {
        this.game.ui.toast('Terlalu jauh di tengah laut! Mendekatlah ke Dermaga Hub, Pulau Menara, Pulau Mercusuar, atau Pulau Kastil — atau tekan [Q] pulang cepat ke Dermaga!', 3400);
      }
      return;
    }

    s.piloting = false;
    s.vel.set(0, 0, 0);
    s.depth = 0;
    s.pitch = 0;
    s.roll = 0;
    pos.y = s.seaY;
    s.group.rotation.set(0, s.yaw, 0);
    if (s.jetMat) s.jetMat.opacity = 0;
    if (s.floatLabel) s.floatLabel.visible = true;

    const g = this.game;
    if (g && g.audio) g.audio.land();
    if (g && g.player) {
      g.player.pos.set(info.x, info.y, info.z);
      g.player.vel.set(0, 0, 0);
      g.player.onGround = true;
      g.player.facing = info.facing;
      g.player.root.position.copy(g.player.pos);
      g.player.root.rotation.y = g.player.facing;
      if (g.player.blob) g.player.blob.position.set(info.x, info.y + 0.02, info.z);
    }
    if (g && g.coop && g.coop.active && g.player2) {
      g.player2.pos.set(info.x + 1.8, info.y, info.z);
      g.player2.vel.set(0, 0, 0);
      g.player2.onGround = true;
      g.player2.facing = info.facing;
      g.player2.root.position.copy(g.player2.pos);
      g.player2.root.rotation.y = g.player2.facing;
      if (g.player2.blob) g.player2.blob.position.set(info.x + 1.8, info.y + 0.02, info.z);
    }
    this._setPassengersHidden(false);
    if (g && g._updateObjective) g._updateObjective();
    if (g && g.ui) g.ui.toast(`Turun di ${info.name}! Tekan [E] di dermaga atau dekat kapal untuk berlayar lagi.`, 2800);
  }

  recallSubmarineTo(dockPos, yaw, dockName) {
    if (!this.sub || this.isSubRiding()) return;
    const s = this.sub;
    s.group.position.copy(dockPos);
    s.yaw = yaw;
    s.depth = 0;
    s.pitch = 0;
    s.roll = 0;
    s.vel.set(0, 0, 0);
    s.group.rotation.set(0, yaw, 0);
    if (this.game && this.game.audio && this.game.audio.subSonar) this.game.audio.subSonar();
    if (this.game && this.game.combat) {
      this._subScratch.set(dockPos.x, s.seaY + 0.2, dockPos.z);
      this.game.combat.spawnShockwave(this._subScratch, 7.0, 0x38bdf8, 0.45);
      this.game.combat.spawnBurst(this._subScratch, 0xdffeff, 20, 7, 0.8, 4);
    }
    if (this.game && this.game.ui) {
      this.game.ui.toast(`Kapal Selam Nitro merapat ke ${dockName}!`, 2400);
    }
  }

  resetSub() {
    if (!this.sub) return;
    const s = this.sub;
    s.piloting = false;
    s.vel.set(0, 0, 0);
    s.depth = 0;
    s.pitch = 0;
    s.roll = 0;
    s.yaw = s.homeYaw;
    s.group.position.copy(s.homePos);
    s.group.rotation.set(0, s.homeYaw, 0);
    if (s.jetMat) s.jetMat.opacity = 0;
    if (s.floatLabel) s.floatLabel.visible = true;
    this._setPassengersHidden(false);
  }

  _buildTsushimaNature() {
    // HUTAN BAMBU 3D REALISTIS (menggunakan model custom assets/bamboo.glb via InstancedMesh 2 draw calls!)
    const m = this.mats;
    const dummy = new THREE.Object3D();

    // 1. Rumpun Hutan Bambu 3D Utama mengelilingi arena Hub
    let groveCount = 0;
    for (let i = 0; i < 150 && groveCount < 58; i++) {
      const ang = i * 2.39996;
      const dist = 21 + (i % 13) * 4.7;
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      if (Math.abs(gx) > 78 || gz > 78 || gz < -45) continue;
      if (isClearZone(gx, gz)) continue;

      const scY = 0.88 + (i % 5) * 0.11;
      this.bambooPlacements.push({
        x: gx, y: 0, z: gz,
        scaleY: scY,
        scaleXZ: scY * (0.82 + (i % 3) * 0.1),
        rotY: i * 1.37,
        tiltX: ((i % 3) - 1) * 0.025,
        tiltZ: (((i + 1) % 3) - 1) * 0.025,
        colorIdx: i % 4
      });
      this.addColliderBox(gx - 0.95, 0, gz - 0.95, gx + 0.95, 5.5, gz + 0.95);
      groveCount++;
    }

    // 2. Rumpun Bambu Muda 3D menggantikan seluruh titik semak (bush) di area dalam Hub!
    let sproutCount = 0;
    for (let i = 0; i < 240 && sproutCount < 52; i++) {
      const ang = i * 1.91 + 0.5;
      const dist = 18 + (i % 14) * 4.4;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      if (Math.abs(bx) > 79 || bz > 79 || bz < -45) continue;
      if (isClearZone(bx, bz)) continue;

      const scY = 0.56 + (i % 5) * 0.09;
      this.bambooPlacements.push({
        x: bx, y: 0, z: bz,
        scaleY: scY,
        scaleXZ: scY * 0.78,
        rotY: i * 2.13,
        tiltX: ((i % 5) - 2) * 0.02,
        tiltZ: (((i + 2) % 5) - 2) * 0.02,
        colorIdx: (i + 1) % 4
      });
      sproutCount++;
    }

    // 3. Rimba Bambu 3D Lebat di pinggiran barat, timur, & selatan
    const deepGroves = [[-44, -20], [-48, 22], [44, -22], [62, 26], [-38, 44], [56, 54], [-58, 0], [58, 0], [0, 56]];
    for (let gIdx = 0; gIdx < deepGroves.length; gIdx++) {
      const [gx, gz] = deepGroves[gIdx];
      for (let k = 0; k < 3; k++) {
        const ka = k * 2.1 + gIdx;
        const kr = k === 0 ? 0.5 : 3.8;
        const bx = gx + Math.cos(ka) * kr;
        const bz = gz + Math.sin(ka) * kr;
        if (Math.abs(bx) > 81 || bz > 81 || bz < -45 || isClearZone(bx, bz)) continue;
        const scY = 1.12 + ((gIdx + k) % 4) * 0.14;
        this.bambooPlacements.push({
          x: bx, y: 0, z: bz,
          scaleY: scY,
          scaleXZ: scY * 0.92,
          rotY: gIdx * 1.4 + k * 2.0,
          colorIdx: (gIdx + k) % 4
        });
      }
    }

    // 4. Dinding Hutan Bambu 3D Menjulang mengelilingi batas barat, timur, & selatan map!
    for (let ring = 0; ring < 2; ring++) {
      const offset = 86 + ring * 13;
      for (const side of [-1, 1]) {
        for (let z = -42; z <= 94; z += 9.5) {
          const jx = side * (offset + ((Math.abs(Math.round(z) * 7 + ring * 13)) % 5));
          const jz = z + ((Math.abs(Math.round(z) * 3 + ring * 5)) % 4) - 2.0;
          const scY = 1.48 + ((Math.abs(Math.round(z)) + ring * 3) % 5) * 0.18;
          this.bambooPlacements.push({
            x: jx, y: 0, z: jz,
            scaleY: scY,
            scaleXZ: scY * 0.96,
            rotY: z * 0.7 + ring * 1.9,
            colorIdx: (Math.abs(Math.round(z)) + ring) % 4
          });
        }
      }
      for (let x = -92; x <= 92; x += 9.5) {
        const jx = x + ((Math.abs(Math.round(x) * 5 + ring * 7)) % 4) - 2.0;
        const jz = offset + ((Math.abs(Math.round(x) * 7 + ring * 11)) % 5);
        const scY = 1.52 + ((Math.abs(Math.round(x)) + ring * 2) % 5) * 0.18;
        this.bambooPlacements.push({
          x: jx, y: 0, z: jz,
          scaleY: scY,
          scaleXZ: scY * 0.96,
          rotY: x * 0.6 + ring * 2.2,
          colorIdx: (Math.abs(Math.round(x)) + ring) % 4
        });
      }
    }

    // Placeholder ringan sementara assets/bamboo.glb sedang dimuat (~274 KB), langsung diganti total saat selesai!
    const fallbackGroup = new THREE.Group();
    const culmGeo = new THREE.CylinderGeometry(0.11, 0.16, 10, 6);
    const fbInst = new THREE.InstancedMesh(culmGeo, m.bambooCulm, this.bambooPlacements.length);
    this.bambooPlacements.forEach((p, idx) => {
      dummy.position.set(p.x, (p.y || 0) + 5 * p.scaleY, p.z);
      dummy.scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
      dummy.rotation.set(0, p.rotY || 0, 0);
      dummy.updateMatrix();
      fbInst.setMatrixAt(idx, dummy.matrix);
    });
    fbInst.instanceMatrix.needsUpdate = true;
    fallbackGroup.add(fbInst);
    this.group.add(fallbackGroup);

    spawnBambooForestFromGLB(this.group, this.bambooPlacements, fallbackGroup);

    // 5. POHON 3D RINDANG DI SEKITAR MAP (assets/tree.glb via InstancedMesh — 2 draw calls!)
    const treePlacements = [];
    const farFromBamboo = (x, z, minDist) => {
      for (let k = 0; k < this.bambooPlacements.length; k++) {
        const b = this.bambooPlacements[k];
        if (Math.hypot(x - b.x, z - b.z) < minDist) return false;
      }
      return true;
    };
    const farFromTrees = (x, z, minDist) => {
      for (let k = 0; k < treePlacements.length; k++) {
        const t = treePlacements[k];
        if (Math.hypot(x - t.x, z - t.z) < minDist) return false;
      }
      return true;
    };

    // 5a. Pohon peneduh rindang di dalam taman & sisi luar arena Hub (bebas jalan, portal, & helipad!)
    let innerTrees = 0;
    for (let i = 0; i < 220 && innerTrees < 26; i++) {
      const ang = i * 2.39996 + 1.15;
      const dist = 22 + (i % 12) * 5.0;
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      if (Math.abs(tx) > 77 || tz > 77 || tz < -43) continue;
      if (isClearZone(tx, tz)) continue;
      if (Math.hypot(tx - 28, tz - (-42.5)) < 12.5) continue; // Jaga jarak dari Helipad A
      if (!farFromBamboo(tx, tz, 4.6) || !farFromTrees(tx, tz, 9.5)) continue;

      const sc = 0.95 + (i % 5) * 0.11;
      treePlacements.push({
        x: tx, y: 0, z: tz,
        scaleY: sc,
        scaleXZ: sc * (0.94 + (i % 3) * 0.06),
        rotY: i * 1.73,
        tiltX: ((i % 3) - 1) * 0.02,
        tiltZ: (((i + 1) % 3) - 1) * 0.02,
        colorIdx: i % 4
      });
      this.addColliderBox(tx - 0.65, 0, tz - 0.65, tx + 0.65, 5.5, tz + 0.65);
      innerTrees++;
    }

    // 5b. Barisan Pohon Hutan Raksasa di tepi Barat, Timur, & Selatan sekeliling map!
    for (const side of [-1, 1]) {
      for (let z = -38; z <= 86; z += 13.5) {
        const tx = side * (82.5 + ((Math.abs(Math.round(z) * 5)) % 7));
        const tz = z + ((Math.abs(Math.round(z) * 3)) % 5) - 2.5;
        const sc = 1.28 + ((Math.abs(Math.round(z))) % 4) * 0.16;
        treePlacements.push({
          x: tx, y: 0, z: tz,
          scaleY: sc,
          scaleXZ: sc * 1.02,
          rotY: z * 0.9 + side,
          colorIdx: Math.abs(Math.round(z)) % 4
        });
      }
    }
    for (let x = -78; x <= 78; x += 13.5) {
      const tx = x + ((Math.abs(Math.round(x) * 3)) % 5) - 2.5;
      const tz = 82.5 + ((Math.abs(Math.round(x) * 7)) % 7);
      const sc = 1.32 + ((Math.abs(Math.round(x))) % 4) * 0.16;
      treePlacements.push({
        x: tx, y: 0, z: tz,
        scaleY: sc,
        scaleXZ: sc * 1.02,
        rotY: x * 0.8 + 1.2,
        colorIdx: (Math.abs(Math.round(x)) + 1) % 4
      });
    }

    // 5c. Pohon 3D di Pulau Menara (mengapit Menara Batu 3D menuju Portal BINUS)
    const towerIslandTrees = [
      [-14.2, -104.5, 1.08], [14.2, -104.5, 1.12],
      [-12.4, -115.2, 1.02], [12.4, -115.2, 1.06]
    ];
    for (let i = 0; i < towerIslandTrees.length; i++) {
      const [tx, tz, sc] = towerIslandTrees[i];
      treePlacements.push({
        x: tx, y: 0.25, z: tz,
        scaleY: sc, scaleXZ: sc, rotY: i * 1.85 + 0.4, colorIdx: i % 4
      });
      this.addColliderBox(tx - 0.65, 0.25, tz - 0.65, tx + 0.65, 5.5, tz + 0.65);
    }

    // 5d. Pohon 3D di Pulau Mercusuar (Pulau 2 — aman dari Helipad B, Mercusuar, Gazebo, & Portal Final Boss!)
    const island2Trees = [
      [60.5, -111.5, 1.08], [92.5, -103.5, 1.08],
      [67.0, -90.5, 1.04],  [76.5, -88.5, 1.10]
    ];
    for (let i = 0; i < island2Trees.length; i++) {
      const [tx, tz, sc] = island2Trees[i];
      treePlacements.push({
        x: tx, y: 0.25, z: tz,
        scaleY: sc, scaleXZ: sc, rotY: i * 2.1 + 0.9, colorIdx: (i + 2) % 4
      });
      this.addColliderBox(tx - 0.65, 0.25, tz - 0.65, tx + 0.65, 5.5, tz + 0.65);
    }

    spawnTreeForestFromGLB(this.group, treePlacements);
  }

  _buildDungeonPortals() {
    // 6 Portal Monumen 3D Arc de Triomphe (assets/portal_arch.glb) dengan aura & warna unik tiap Stage (Stage 1..6) — sentuh dalam portal langsung masuk dungeon!
    const m = this.mats;
    this.portals = [];

    // Skema warna aura & nuansa batu monumen bertingkat sesuai tema & level tiap Stage (1..6)
    const stageThemes = [
      null,
      { c2: 0x38bdf8, stone: 0xd9d2e6, relief: 0x9b92b0, trim: 0x4c3f6e, pwr: 1.12 }, // Stage 1: Memory Lane (Violet-Biru)
      { c2: 0xfde047, stone: 0xe3cfb4, relief: 0xa88f72, trim: 0x6b4b2a, pwr: 1.24 }, // Stage 2: Chassis Foundry (Oranye-Emas)
      { c2: 0xbae6fd, stone: 0xcbe4ee, relief: 0x89aab8, trim: 0x2d687d, pwr: 1.36 }, // Stage 3: Cryo Cooling Vault (Es-Sian)
      { c2: 0xfbbf24, stone: 0xc4aba4, relief: 0x856a63, trim: 0x61281d, pwr: 1.50 }, // Stage 4: CPU Core Fortress (Merah-Bara)
      { c2: 0xfacc15, stone: 0xd8c3de, relief: 0x997ca6, trim: 0x5c246b, pwr: 1.68 }, // Stage 5: Quantum Matrix (Magenta-Emas)
      { c2: 0xd4ff00, stone: 0xc6dab5, relief: 0x7e9968, trim: 0x2d5414, pwr: 1.92 }  // Stage 6: GPU Citadel (Hijau Legendaris-Neon)
    ];

    for (let s = 1; s <= MAX_STAGE; s++) {
      const st = STAGES[s];
      const th = stageThemes[s];
      const px = PORTAL_X[s - 1];
      const pz = PORTAL_Z;
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      this.group.add(g);

      // Model 3D Arc de Triomphe Portal + tirai pusaran energi & kolam aura sentuh!
      const visual = createArcPortalVisual(g, {
        scale: 1.0,
        color1: st.color,
        color2: th.c2,
        css: st.css,
        stoneHex: th.stone,
        reliefHex: th.relief,
        trimHex: th.trim,
        auraPower: th.pwr,
        tierLevel: s
      });

      // Collider hanya pada 2 pilar batu kiri & kanan — bagian tengah lengkungan 100% terbuka untuk berjalan langsung masuk portal!
      this.addColliderBox(px - 4.2, 0, pz - 1.95, px - 1.55, 9.8, pz + 1.95);
      this.addColliderBox(px + 1.55, 0, pz - 1.95, px + 4.2, 9.8, pz + 1.95);

      // Lentera batu pengapit kanan & kiri monumen portal
      this._buildStoneLantern(px - 4.65, pz + 2.3);
      this._buildStoneLantern(px + 4.65, pz + 2.3);

      // Jeruji besi pengaman (hanya tampil saat stage masih terkunci)
      const bars = new THREE.Group();
      for (let b = -1.25; b <= 1.3; b += 0.5) {
        this.box(0.09, 5.2, 0.09, m.dark, b, 2.6, 0.28, { parent: bars, cast: false });
      }
      this.box(3.0, 0.14, 0.12, m.dark, 0, 2.75, 0.28, { parent: bars, cast: false });
      g.add(bars);

      const label = makeLabelSprite([`STAGE ${s}`, st.name, 'MASUKI PORTAL'], { accent: st.css, titleColor: st.css, lineHeight: 0.48 });
      label.position.set(0, 11.2, 0.6);
      g.add(label);

      const lockMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false });
      const lock = new THREE.Sprite(lockMat);
      lock.position.set(0, 2.85, 0.72);
      lock.scale.set(2.5, 2.5 * 300 / 512, 1);
      g.add(lock);

      this.portals.push({ s, group: g, visual, bars, label, lock, unlocked: null, lockText: '', genKey: 0 });
      this.touchPortals.push({
        id: 'portal' + s,
        pos: new THREE.Vector3(px, 0, pz),
        ry: 0,
        halfW: 1.52,
        halfD: 1.35,
        maxY: 3.6,
        isUnlocked: () => isStageUnlocked(this.game.data, s),
        lockedMsg: () => `Stage ${s} (${st.name}) terkunci! Selesaikan Stage ${s - 1} (Gen ${this.game.data.activeGen}) dulu.`,
        enter: () => this.game.enterStage(s)
      });
    }
  }

  _refreshPortals(data) {
    const activeGen = Math.max(1, (data && data.activeGen) || 1);
    const genMult = 1 + (activeGen - 1) * 0.08;
    for (const p of this.portals) {
      const unlocked = isStageUnlocked(data, p.s);
      const cleared = isStageCleared(data, p.s);
      const st = STAGES[p.s];
      const status = cleared
        ? `SELESAI \u2713 \u2022 Sentuh Portal (Gen ${activeGen})`
        : unlocked
          ? `Gen ${activeGen} \u2022 LANGSUNG MASUK!`
          : 'TERKUNCI';
      setLabelSprite(p.label, [`STAGE ${p.s}`, st.name, status], {
        accent: unlocked ? st.css : '#7a7a78',
        titleColor: unlocked ? st.css : '#7a7a78',
        lineHeight: 0.48
      });
      if (p.unlocked !== unlocked || p.genKey !== activeGen) {
        p.unlocked = unlocked;
        p.genKey = activeGen;
        if (p.visual) p.visual.setUnlocked(unlocked, genMult);
        p.bars.visible = !unlocked;
      }
      p.lock.visible = !unlocked;
      const lockText = `Selesaikan Stage ${p.s - 1}`;
      if (!unlocked && p.lockText !== lockText) {
        p.lockText = lockText;
        if (p.lock.material.map) p.lock.material.map.dispose();
        const tex = canvasTexture(lockCanvas(lockText));
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        p.lock.material.map = tex;
        p.lock.material.needsUpdate = true;
      }
    }
  }

  _buildCyberPortal() {
    // 4 Special World Portals berbentuk Monumen 3D Arc de Triomphe dengan aura tema unik — sentuh dalam portal langsung masuk!
    this.specialPortals = [];
    const specs = [
      {
        id: 'cyber', px: -14.5, pz: 23.5, ry: Math.PI,
        c1: 0x00f0ff, c2: 0xff00aa, css: '#00f0ff', titleCss: '#00a8c6',
        stone: 0x9aaec2, relief: 0x62748a, trim: 0x26354a, pwr: 1.55,
        lines: ['SPECIAL PORTAL 1', 'NEO CYBER CITY 2099', 'Masuki Portal \u2192 Kota Neon & Cyber Raid']
      },
      {
        id: 'frost', px: -30.0, pz: 26.5, ry: Math.PI - 0.35,
        c1: 0x38e8ff, c2: 0x8b5cf6, css: '#38e8ff', titleCss: '#0284c7',
        stone: 0xcbe8f7, relief: 0x8db6cc, trim: 0x3a6485, pwr: 1.55,
        lines: ['SPECIAL PORTAL 2', 'FROSTBYTE GLACIER', 'Masuki Portal \u2192 Dunia Salju & Blizzard Raid']
      },
      {
        id: 'volcano', px: 30.0, pz: 26.5, ry: Math.PI + 0.35,
        c1: 0xff5a12, c2: 0xffd23f, css: '#ff6a1a', titleCss: '#dc2626',
        stone: 0x8c736b, relief: 0x5c4640, trim: 0x3d1e17, pwr: 1.65,
        lines: ['SPECIAL PORTAL 3', 'MAGMA VOLCANO FORGE', 'Masuki Portal \u2192 Sungai Lava & Inferno Raid']
      },
      {
        id: 'f1', px: 0, pz: 35.0, ry: Math.PI,
        c1: 0xdc0000, c2: 0x00d2be, css: '#dc0000', titleCss: '#dc0000',
        stone: 0xeee9df, relief: 0xbab3a6, trim: 0x6e2020, pwr: 1.6,
        lines: ['SPECIAL PORTAL 4', 'F1 GRAND PRIX MUSEUM', 'Masuki Portal \u2192 6 Tim F1 & Temple Run']
      }
    ];

    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const g = new THREE.Group();
      g.position.set(sp.px, 0, sp.pz);
      g.rotation.y = sp.ry;
      this.group.add(g);

      const visual = createArcPortalVisual(g, {
        scale: 0.96,
        color1: sp.c1,
        color2: sp.c2,
        css: sp.css,
        stoneHex: sp.stone,
        reliefHex: sp.relief,
        trimHex: sp.trim,
        auraPower: sp.pwr,
        tierLevel: 4 + (i % 3)
      });

      // Collider 2 pilar kiri & kanan monumen mengikuti sudut rotasi portal (tengah lengkungan 100% terbuka!)
      const cosR = Math.cos(sp.ry);
      const sinR = Math.sin(sp.ry);
      for (const side of [-2.85, 2.85]) {
        const cx = sp.px + side * cosR;
        const cz = sp.pz - side * sinR;
        this.addColliderBox(cx - 1.25, 0, cz - 1.25, cx + 1.25, 9.5, cz + 1.25);
      }

      const lbl = makeLabelSprite(sp.lines, { accent: sp.css, titleColor: sp.titleCss, lineHeight: 0.44 });
      lbl.position.set(0, 10.8, 0.5);
      g.add(lbl);

      this.specialPortals.push({ id: sp.id, visual });
      this.touchPortals.push({
        id: 'special-portal-' + sp.id,
        pos: new THREE.Vector3(sp.px, 0, sp.pz),
        ry: sp.ry,
        halfW: 1.5,
        halfD: 1.35,
        maxY: 3.6,
        isUnlocked: () => true,
        enter: () => (sp.id === 'f1' ? this.game.enterF1Museum() : this.game.enterCyberMap(sp.id))
      });
    }
    this.cyberPortal = this.specialPortals[0];
  }

  _buildPedestals() {
    const m = this.mats;
    this.pedestals = [];
    const baseGeo = new THREE.CylinderGeometry(1.4, 1.62, 0.56, 24);
    const topGeo = new THREE.CylinderGeometry(1.18, 1.25, 0.12, 24);
    const ringGeo = new THREE.TorusGeometry(1.58, 0.06, 10, 32);
    const beamGeo = new THREE.CylinderGeometry(0.8, 0.9, 3.4, 20, 1, true);

    ROLE_ORDER.forEach((id, i) => {
      const role = ROLES[id];
      const z = PEDESTAL_Z[i];
      const g = new THREE.Group();
      g.position.set(PEDESTAL_X, 0, z);
      this.group.add(g);
      const base = new THREE.Mesh(baseGeo, m.stone);
      base.position.y = 0.28;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);
      this.addColliderBox(PEDESTAL_X - 1.5, 0, z - 1.5, PEDESTAL_X + 1.5, 0.7, z + 1.5);
      const topMat = new THREE.MeshStandardMaterial({ color: role.color, emissive: role.color, emissiveIntensity: 0.45, roughness: 0.3 });
      const topDisc = new THREE.Mesh(topGeo, topMat);
      topDisc.position.y = 0.62;
      g.add(topDisc);
      const baseRing = new THREE.Mesh(ringGeo, m.vermilion);
      baseRing.rotation.x = Math.PI / 2;
      baseRing.position.y = 0.08;
      g.add(baseRing);
      const beamMat = new THREE.MeshBasicMaterial({ color: role.color, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 2.4;
      g.add(beam);
      const holo = new THREE.Group();
      holo.position.y = 2.4;
      g.add(holo);
      const w = buildWeapon(id);
      if (id === 'rpg') {
        w.right.rotation.set(0.15, Math.PI / 2, 0);
        w.right.position.set(0, 0.25, 0);
      } else if (id === 'cyclops') {
        w.right.rotation.set(0.08, 0, 0);
        w.right.position.set(0, 0.25, 0);
      } else {
        w.right.rotation.x = Math.PI;
        w.right.position.y = -0.5;
      }
      holo.add(w.right);
      if (w.left) {
        w.left.rotation.x = Math.PI;
        const dual = id === 'assassin' || id === 'sword';
        w.left.position.set(dual ? 0.35 : 0.6, -0.5, 0);
        w.right.position.x = dual ? -0.35 : -0.3;
        holo.add(w.left);
      }
      const label = makeLabelSprite(
        [role.name, `HP x${role.hpMul} \u2022 ${role.weapon}`, `Q: ${role.skill} | F: ${role.skill2}`],
        { accent: role.css, titleColor: role.css, lineHeight: 0.36 }
      );
      label.position.set(0, 5.1, 0);
      g.add(label);
      const active = makeLabelSprite(['AKTIF'], { accent: '#76b900', bg: '#76b900', titleColor: '#ffffff', lineHeight: 0.34 });
      active.position.set(0, 1.25, 1.45);
      g.add(active);
      this.pedestals.push({ id, group: g, holo, beam, beamMat, topMat, active, weaponObj: w });
      this.interactables.push({
        id: 'role-' + id,
        pos: new THREE.Vector3(PEDESTAL_X + 2.2, 0, z),
        radius: 2.6,
        label: () => (this.game.data.role === id ? `${role.name} sedang aktif` : `[E] Pilih role ${role.name} (${role.skill} / ${role.skill2})`),
        action: () => this.game.selectRole(id)
      });
    });
  }

  _refreshPedestals(data) {
    for (const p of this.pedestals) {
      const on = data.role === p.id;
      p.active.visible = on;
      p.beamMat.opacity = on ? 0.38 : 0.14;
      p.topMat.emissiveIntensity = on ? 1.0 : 0.38;
    }
  }

  _buildArmory() {
    const m = this.mats;
    const x = 14.5;
    const z = 22.5;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.2, 24), m.stone);
    pad.position.set(x, 0.1, z);
    pad.receiveShadow = true;
    this.group.add(pad);
    this.box(4.2, 1.0, 1.8, m.darkWood, x, 0.5, z, { collide: true });
    this.box(4.24, 0.1, 1.84, m.gold, x, 1.02, z, { cast: false });
    this.box(1.0, 0.45, 0.7, m.dark, x - 0.8, 1.3, z);
    const termTex = canvasTexture(makeCanvas(512, 320, (g, w, h) => {
      g.fillStyle = '#181412'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c92a1d'; g.fillRect(0, 0, w, 60);
      g.fillStyle = '#ffffff'; g.font = '900 36px "Segoe UI", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('PANDAI BESI ARMORY', w / 2, 32);
      g.fillStyle = '#ffdf6b'; g.font = '800 30px "Segoe UI", Arial, sans-serif';
      g.fillText('+0  \u2192  +10', w / 2, 120);
      g.fillStyle = '#9be22a'; g.font = '700 24px "Segoe UI", Arial, sans-serif';
      g.fillText('Scrap + CUDA', w / 2, 175);
      g.fillText('+12% stat / level', w / 2, 215);
      g.fillText('Tanpa gagal!', w / 2, 255);
    }));
    this.box(0.15, 1.2, 0.15, m.dark, x + 0.9, 1.6, z + 0.4);
    const term = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), new THREE.MeshBasicMaterial({ map: termTex, toneMapped: false }));
    term.position.set(x + 0.9, 2.35, z + 0.32);
    term.rotation.y = Math.PI;
    this.group.add(term);
    this.box(1.4, 0.9, 0.08, m.dark, x + 0.9, 2.35, z + 0.4, { cast: false });
    this.box(7.2, 2.6, 0.25, m.darkWood, x, 2.2, z + 1.4, { collide: true });
    this.box(7.6, 0.22, 0.7, m.darkRoof, x, 3.6, z + 1.4, { cast: false });
    ROLE_ORDER.forEach((id, i) => {
      const w = buildWeapon(id);
      const holder = new THREE.Group();
      holder.position.set(x - 2.7 + i * 0.9, id === 'cyclops' ? 2.55 : 3.0, z + 1.15);
      holder.rotation.set(0, Math.PI, 0);
      holder.add(w.right);
      w.right.rotation.set(id === 'rpg' ? Math.PI / 2 : 0, 0, 0);
      if (id === 'cyclops') w.right.scale.setScalar(0.62);
      if (w.left) {
        holder.add(w.left);
        const dual = id === 'assassin' || id === 'sword';
        w.left.position.set(dual ? 0.25 : 0, dual ? 0 : -0.6, dual ? 0 : 0.15);
        if (id === 'guardian') w.left.rotation.x = Math.PI / 2;
      }
      this.group.add(holder);
    });
    const label = makeLabelSprite(['ARMORY FORGE', 'Upgrade perlengkapan +0 s/d +10'], { accent: '#c92a1d', lineHeight: 0.42 });
    label.position.set(x, 4.4, z);
    this.group.add(label);
    this.interactables.push({
      id: 'armory',
      pos: new THREE.Vector3(x, 0, z - 2.2),
      radius: 2.8,
      label: () => '[E] Buka Armory & Upgrade',
      action: () => this.game.openArmory()
    });
  }

  _buildSkinKiosk() {
    // KIOS KATALOG SKIN (R.E.P.O. Original, Naruto, X-Men) — menukar Kristal Skin hasil Raid!
    const m = this.mats;
    const x = 12.2;
    const z = 10.5;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    this.group.add(g);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x7c3aed,
      emissiveIntensity: 1.35,
      roughness: 0.12,
      metalness: 0.35
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.0,
      roughness: 0.2
    });

    // Pelataran podium segi delapan + 3 pilar showcase tema (R.E.P.O. Hijau, Naruto Oranye, X-Men Kuning-Merah)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.36, 8), m.dark);
    base.position.y = 0.18;
    base.receiveShadow = true;
    g.add(base);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.08, 8, 8), ringMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.38;
    g.add(trim);

    const mainPed = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 1.35, 16), m.stone);
    mainPed.position.y = 1.0;
    g.add(mainPed);
    this.addColliderBox(x - 1.3, 0, z - 1.3, x + 1.3, 2.2, z + 1.3);

    // Kristal Skin 3D raksasa melayang & berputar di tengah kios
    this.skinCrystalGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), crystalMat);
    this.skinCrystalGem.scale.set(0.78, 1.35, 0.78);
    this.skinCrystalGem.position.y = 2.65;
    g.add(this.skinCrystalGem);

    this.skinCrystalRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.055, 8, 28), crystalMat);
    this.skinCrystalRing.position.y = 2.65;
    g.add(this.skinCrystalRing);

    // 3 Orb pilar mini mewakili 3 Katalog: Original R.E.P.O., Naruto, & X-Men
    for (const [ox, oz, col] of [[-1.7, -0.7, 0x76b900], [0, -1.7, 0xff7a00], [1.7, -0.7, 0xfacc15]]) {
      const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 1.1, 10), m.dark);
      colMesh.position.set(ox, 0.85, oz);
      g.add(colMesh);
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 14, 10),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.2 })
      );
      orb.position.set(ox, 1.62, oz);
      g.add(orb);
    }

    const lbl = makeLabelSprite(
      ['KATALOG SKIN HIGH-POLY 3D', 'VIKING BASE \u2022 NARUTO \u2022 X-MEN', '[E] / [K] Tukar Kristal Skin'],
      { accent: '#38bdf8', titleColor: '#0284c7', lineHeight: 0.4 }
    );
    lbl.position.set(0, 4.4, 0);
    g.add(lbl);

    this.interactables.push({
      id: 'skin-kiosk',
      pos: new THREE.Vector3(x, 0, z + 2.2),
      radius: 3.4,
      label: () => `[E] Buka Katalog Skin (\uD83D\uDC8E Kristal: ${this.game.data.crystals || 0})`,
      action: () => this.game.openSkinCatalog()
    });
  }

  _buildGenTerminal() {
    // TERMINAL GENERASI KOMPONEN — menampilkan spesifikasi 4 komponen tiap generasi & buka modal interaktif!
    const m = this.mats;
    const x = 0;
    const z = -12.5;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.55, 1.12, 24), m.stone);
    ped.position.set(x, 0.56, z);
    ped.castShadow = true;
    this.group.add(ped);
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.07, 10, 32), m.green);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.set(x, 0.08, z);
    this.group.add(baseRing);
    this.addColliderBox(x - 1.3, 0, z - 1.3, x + 1.3, 1.3, z + 1.3);

    // Hologram kristal komponen berputar di atas terminal
    this.genHolo = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), m.led);
    this.genHolo.position.set(x, 3.05, z);
    this.group.add(this.genHolo);

    this.genCanvas = document.createElement('canvas');
    this.genCanvas.width = 640;
    this.genCanvas.height = 380;
    this.genTex = canvasTexture(this.genCanvas);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.36), new THREE.MeshBasicMaterial({ map: this.genTex, toneMapped: false }));
    screen.position.set(x, 1.92, z + 0.18);
    screen.rotation.x = -0.32;
    this.group.add(screen);
    this.box(2.44, 1.48, 0.1, m.darkWood, x, 1.9, z + 0.08, { cast: false }).rotation.x = -0.32;

    const lbl = makeLabelSprite(['TERMINAL GENERASI KOMPONEN', 'Pilih & Buka Gen 1 - Gen 8'], { accent: '#76b900', titleColor: '#4a7500', lineHeight: 0.36 });
    lbl.position.set(x, 4.15, z);
    this.group.add(lbl);

    this.interactables.push({
      id: 'gen',
      pos: new THREE.Vector3(x, 0, z + 1.8),
      radius: 2.9,
      label: () => `[E] Buka Terminal Generasi Komponen (Aktif: Gen ${this.game.data.activeGen} / ${MAX_GEN})`,
      action: () => this.game.openGenTerminal()
    });
  }

  _drawGenTerminal(data) {
    const g = this.genCanvas.getContext('2d');
    const w = 640;
    const h = 380;
    g.fillStyle = '#0f1611'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1f5e16'; g.fillRect(0, 0, w, 58);
    g.fillStyle = '#8fe000'; g.fillRect(0, 54, w, 5);
    g.fillStyle = '#ffffff'; g.font = '900 28px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TERMINAL GENERASI KOMPONEN', w / 2, 29);

    const gen = GENS[data.activeGen] || GENS[1];
    g.fillStyle = '#ffdf6b'; g.font = '900 38px "Segoe UI", Arial, sans-serif';
    g.fillText(`GEN ${gen.gen} \u2022 ${gen.tier.toUpperCase()}`, w / 2, 98);
    g.fillStyle = '#9be22a'; g.font = '800 20px "Segoe UI", Arial, sans-serif';
    g.fillText(`Terbuka: ${data.genUnlocked}/${MAX_GEN}  \u2022  +${gen.cuda} CUDA/s Full Rig`, w / 2, 134);

    // 4 Spesifikasi Komponen PC Generasi Aktif
    g.textAlign = 'left';
    const specs = [
      ['RAM', gen.ram],
      ['CASING', gen.casing],
      ['CPU', `${gen.cpu.intel} / ${gen.cpu.amd}`],
      ['GPU', gen.gpu]
    ];
    specs.forEach(([k, val], idx) => {
      const y = 162 + idx * 38;
      g.fillStyle = 'rgba(118,185,0,0.18)';
      roundRect(g, 28, y, w - 56, 32, 7);
      g.fill();
      g.fillStyle = '#ffdf6b'; g.font = '900 17px "Segoe UI", Arial, sans-serif';
      g.fillText(k, 42, y + 17);
      g.fillStyle = '#ffffff'; g.font = '700 18px "Segoe UI", Arial, sans-serif';
      g.fillText(val, 138, y + 17);
    });

    g.textAlign = 'center';
    g.fillStyle = '#8fe000'; g.font = '900 22px "Segoe UI", Arial, sans-serif';
    g.fillText('[E] BUKA TERMINAL GENERASI KOMPONEN', w / 2, 348);
    this.genTex.needsUpdate = true;
  }

  _buildNPC() {
    const m = this.mats;
    const g = new THREE.Group();
    g.position.set(4.5, 0, 15.2);
    g.rotation.y = -Math.PI / 2 - 0.5;
    this.group.add(g);
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x8fe000, emissive: 0x76b900, emissiveIntensity: 1.1 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111417 });
    const body = new THREE.Group();
    g.add(body);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.42, 20), m.vermilion);
    wheel.position.y = 0.21;
    wheel.castShadow = true;
    g.add(wheel);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.48, 12, 22), m.pure);
    torso.position.y = 0.98;
    torso.castShadow = true;
    body.add(torso);
    const head = new THREE.Group();
    head.position.y = 1.65;
    body.add(head);
    const skull = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 22), m.pure);
    skull.position.y = 0.15;
    head.add(skull);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), m.pure);
    dome.position.y = 0.28;
    head.add(dome);
    // Topi jerami ronin (Kasa) ala Ghost of Tsushima untuk Teknisi Bot!
    const kasa = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.36, 20), m.gold);
    kasa.position.y = 0.72;
    kasa.castShadow = true;
    head.add(kasa);
    for (const sx of [-0.17, 0.17]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), visorMat);
      eye.scale.set(0.9, 1.15, 0.55);
      eye.position.set(sx, 0.22, 0.37);
      head.add(eye);
      const pup = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), pupilMat);
      pup.position.set(sx, 0.22, 0.43);
      head.add(pup);
    }
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffdf59, emissive: 0xffbf1a, emissiveIntensity: 1.4 });
    const armL = new THREE.Group(); armL.position.set(0.55, 1.3, 0); body.add(armL);
    const armR = new THREE.Group(); armR.position.set(-0.55, 1.3, 0); body.add(armR);
    const armGeo = new THREE.CapsuleGeometry(0.085, 0.44, 8, 14);
    for (const ap of [armL, armR]) {
      const am = new THREE.Mesh(armGeo, m.darkWood);
      am.position.y = -0.3;
      ap.add(am);
    }
    const mark = makeLabelSprite(['!'], { bg: '#ffbf1a', accent: '#ffffff', titleColor: '#14210a', lineHeight: 0.5 });
    mark.position.y = 3.2;
    g.add(mark);
    const name = makeLabelSprite(['Teknisi Ronin Bot'], { accent: '#c92a1d', lineHeight: 0.3 });
    name.position.y = 2.75;
    g.add(name);
    this.addColliderBox(g.position.x - 0.55, 0, g.position.z - 0.55, g.position.x + 0.55, 2.3, g.position.z + 0.55);
    this.npc = { group: g, body, head, armL, armR, bulbMat, mark, talking: false };
    this.npcHeadPos = new THREE.Vector3(g.position.x, 3.0, g.position.z);
    this.interactables.push({
      id: 'npc',
      pos: g.position.clone(),
      radius: 2.8,
      label: () => (this.game.dialog.open ? '[E] Lanjut' : '[E] Bicara dengan Teknisi Bot'),
      action: () => this.game.talkNPC()
    });
  }

  _buildSigns() {
    // Papan petunjuk kuil Jepang (Kōsatsu) bertiang samping kiri-kanan + kanvas 1024x512 tajam (ZERO tiang tembus & ZERO teks tabrakan!)
    const m = this.mats;
    const sz = 6.2;
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;

    // 2 Tiang kayu di kiri & kanan papan (di luar bidang tulisan!) + atap genteng kecil
    for (const sx of [-2.06, 2.06]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 4.0, 12), m.darkWood);
      post.position.set(sx, 2.0, sz);
      post.castShadow = true;
      this.group.add(post);
      this.addColliderBox(sx - 0.2, 0, sz - 0.2, sx + 0.2, 3.8, sz + 0.2);
    }
    // Palang bawah, bingkai papan, & atap kuil kecil
    this.box(4.2, 0.14, 0.18, m.darkWood, 0, 1.85, sz, { cast: false });
    this.box(4.1, 2.02, 0.14, m.darkWood, 0, 2.95, sz, { cast: false });
    this.box(4.7, 0.22, 0.56, m.vermilion, 0, 4.05, sz, { cast: false });
    this.box(4.9, 0.2, 0.76, m.darkRoof, 0, 4.24, sz, { cast: false });

    const drawBoard = (topText, leftText, rightText, botText) => {
      const t = canvasTexture(makeCanvas(1024, 512, (g, w, h) => {
        g.fillStyle = '#fff9ee';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#c92a1d';
        g.lineWidth = 18;
        g.strokeRect(10, 10, w - 20, h - 20);
        // Garis pemisah tipis antar baris agar super rapi & mudah dibaca
        g.strokeStyle = 'rgba(201, 42, 29, 0.22)';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(42, 168); g.lineTo(w - 42, 168);
        g.moveTo(42, 344); g.lineTo(w - 42, 344);
        g.moveTo(w / 2, 192); g.lineTo(w / 2, 320);
        g.stroke();

        g.textBaseline = 'middle';
        // Baris 1: Arah depan (utara / selatan)
        g.fillStyle = '#1b1714';
        g.font = '900 38px "Segoe UI", Arial, sans-serif';
        g.textAlign = 'center';
        g.fillText(topText, w / 2, 96);

        // Baris 2: Kiri & Kanan terpisah rapi di masing-masing kolom!
        g.font = '900 34px "Segoe UI", Arial, sans-serif';
        g.fillText(leftText, w * 0.26, 256);
        g.fillText(rightText, w * 0.74, 256);

        // Baris 3: Arah belakang
        g.fillStyle = '#c92a1d';
        g.font = '900 33px "Segoe UI", Arial, sans-serif';
        g.fillText(botText, w / 2, 424);
      }));
      t.anisotropy = anis;
      return t;
    };

    // Sisi depan (terlihat saat jalan dari Spawn ke Utara)
    const frontTex = drawBoard(
      '\u25B2 6 DUNGEON  \u2022  JEMBATAN PULAU BINUS',
      '\u25C4 7 DOJO ROLE & KOI',
      '8 STASIUN PC & SKIN \u25BA',
      '\u25BC 4 SPECIAL PORTAL (CYBER \u2022 ES \u2022 LAVA \u2022 F1)'
    );
    const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.48 });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.92, 1.88), frontMat);
    board.position.set(0, 2.95, sz + 0.09);
    this.group.add(board);

    // Sisi belakang (terlihat saat kembali dari Dungeon ke Selatan — arah kiri/kanan otomatis tepat!)
    const backTex = drawBoard(
      '\u25B2 SPAWN  \u2022  4 SPECIAL PORTAL (CYBER/ES/LAVA/F1)',
      '\u25C4 8 STASIUN PC & SKIN',
      '7 DOJO ROLE & KOI \u25BA',
      '\u25BC 6 DUNGEON  \u2022  JEMBATAN PULAU BINUS'
    );
    const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.48 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(3.92, 1.88), backMat);
    back.position.set(0, 2.95, sz - 0.09);
    back.rotation.y = Math.PI;
    this.group.add(back);
  }

  _buildJapaneseHouse() {
    // RUMAH ZEN JEPANG 3D (assets/japanese_house.glb) — Paviliun Tatami & Shoji yang bisa dimasuki pemain di sisi Barat-Utara Hub!
    const m = this.mats;
    const hx = -46;
    const hz = -35;
    const g = new THREE.Group();
    g.name = 'japanese_zen_house';
    g.position.set(hx, 0, hz);
    this.group.add(g);

    // Muat model 3D interior & struktur Rumah Jepang (open veranda +X diputar -90° menghadap Selatan +Z ke Pelataran!)
    const loader = new GLTFLoader();
    loader.load(
      'assets/japanese_house.glb',
      (gltf) => {
        if (!g.parent) {
          disposeTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        model.rotation.y = -Math.PI / 2;
        model.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) {
            if (!mt) continue;
            mt.side = THREE.DoubleSide;
            if (mt.name === 'BonsaiTree' || mt.name === 'VaseBranch' || mt.alphaTest > 0) {
              mt.alphaTest = 0.35;
              mt.transparent = false;
              mt.depthWrite = true;
            } else if (mt.name === 'ShojiGlow') {
              mt.emissiveIntensity = 1.25;
            } else if (mt.name === 'UkiyoeArt') {
              mt.emissiveIntensity = 0.32;
            }
            mt.needsUpdate = true;
          }
        });
        g.add(model);
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/japanese_house.glb:', err);
      }
    );

    // Atap genteng lengkung Jepang & bingkai kayu eksterior agar tampak megah dari luar & dari Helikopter!
    this.box(15.6, 0.35, 15.6, m.vermilion, 0, 7.45, 0, { parent: g, cast: false });
    const roofLower = new THREE.Mesh(new THREE.ConeGeometry(11.8, 3.0, 4), m.darkRoof);
    roofLower.rotation.y = Math.PI / 4;
    roofLower.position.set(0, 9.05, 0);
    roofLower.castShadow = false;
    roofLower.receiveShadow = true;
    g.add(roofLower);
    this.box(4.8, 0.35, 0.42, m.gold, 0, 10.65, 0, { parent: g, cast: false });

    // Pilar bingkai depan kiri & kanan serambi + dinding luar tipis agar eksterior rapi (sisi Barat terbuka untuk cahaya Shoji!)
    for (const sx of [-6.35, 6.35]) {
      this.box(0.42, 7.4, 0.42, m.darkWood, sx, 3.7, 6.45, { parent: g, cast: true });
      this.box(0.42, 7.4, 0.42, m.darkWood, sx, 3.7, -6.45, { parent: g, cast: false });
    }
    this.box(13.2, 0.46, 0.46, m.vermilion, 0, 7.18, 6.45, { parent: g, cast: false });
    this.box(13.6, 7.3, 0.24, m.darkWood, 0, 3.65, -6.78, { parent: g, cast: false });
    this.box(0.24, 1.4, 13.6, m.darkWood, -6.62, 0.7, 0, { parent: g, cast: false });
    this.box(0.24, 7.3, 13.6, m.darkWood, 6.78, 3.65, 0, { parent: g, cast: false });

    // Jalan setapak batu & 2 lentera taman menghubungkan Pelataran Dungeon ke teras masuk Rumah Zen Jepang
    this.box(9.6, 0.08, 6.2, m.road, 0, 0.04, 9.4, { parent: g, cast: false });
    this._buildStoneLantern(hx - 6.6, hz + 7.6);
    this._buildStoneLantern(hx + 6.6, hz + 7.6);

    const sign = makeLabelSprite(
      ['RUMAH ZEN JEPANG', 'Interior Tatami • Lukisan Ukiyo-e • Teh Matcha'],
      { accent: '#c92a1d', titleColor: '#1b1714', lineHeight: 0.4 }
    );
    sign.position.set(0, 8.2, 7.2);
    g.add(sign);

    // Collider 3 dinding tertutup + lantai tatami walkable (step 0.22 m naik mulus tanpa lompat!) + meja chabudai
    this.addColliderBox(hx - 6.9, 0, hz - 6.9, hx + 6.9, 7.6, hz - 5.9);     // Dinding Utara (belakang)
    this.addColliderBox(hx - 6.9, 0, hz - 6.9, hx - 5.45, 7.6, hz + 6.5);    // Dinding Barat (Shoji)
    this.addColliderBox(hx + 5.95, 0, hz - 6.9, hx + 6.9, 7.6, hz + 6.5);    // Dinding Timur (Lukisan Ukiyo-e)
    this.addColliderBox(hx - 5.5, -0.5, hz - 6.0, hx + 6.0, 0.22, hz + 6.55); // Lantai Tatami walkable
    this.addColliderBox(hx - 1.5, 0.2, hz - 1.75, hx + 2.1, 0.92, hz + 0.72); // Meja rendah Chabudai di tengah

    // Interaksi Meja Teh Matcha Zen di dalam Rumah Jepang (Pulihkan HP & Stamina 100% + Buff Kecepatan!)
    const teaSign = makeLabelSprite(
      ['MEJA TEH MATCHA ZEN', '[E] Istirahat & Pulihkan Energi'],
      { accent: '#76b900', titleColor: '#1b3b12', lineHeight: 0.34 }
    );
    teaSign.position.set(0.3, 2.35, -0.4);
    g.add(teaSign);

    this.interactables.push({
      id: 'japanese-house-tea',
      pos: new THREE.Vector3(hx + 0.3, 0.22, hz + 1.8),
      radius: 3.4,
      label: () => '[E] Minum Teh Matcha Zen (Heal 100% + Stamina Penuh + Speed +30%)',
      action: () => {
        const gm = this.game;
        if (gm.player) {
          gm.player.hp = gm.player.maxHp;
          gm.player.stamina = 100;
          gm.player.speedBuffT = Math.max(gm.player.speedBuffT || 0, 12);
        }
        if (gm.coop && gm.coop.active && gm.player2) {
          gm.player2.hp = gm.player2.maxHp;
          gm.player2.stamina = 100;
          gm.player2.speedBuffT = Math.max(gm.player2.speedBuffT || 0, 12);
        }
        if (gm.audio) gm.audio.pickup();
        if (gm.combat) gm.combat.spawnBurst(new THREE.Vector3(hx + 0.3, 1.35, hz - 0.4), 0x8fe000, 18, 5, 0.7, 3);
        if (gm.ui) gm.ui.toast('Teh Matcha Zen dinikmati! HP & Stamina 100% + Kecepatan +30% selama 12 detik!', 3200);
      }
    });
  }

  _buildJapaneseMansions() {
    // RUMAH SAMURAI JEPANG 2 LANTAI PBR 3D (assets/japanese_mansion.glb — 1 load dipakai bersama untuk 2 bangunan!)
    const m = this.mats;
    const placements = [
      { name: 'mansion_east', x: 54, z: -30, rotY: -0.35, halfX: 7.4, halfZ: 6.4 },
      { name: 'mansion_west', x: -54, z: 8,  rotY: Math.PI / 2, halfX: 6.2, halfZ: 7.4 }
    ];

    const holders = placements.map((pl) => {
      const g = new THREE.Group();
      g.name = pl.name;
      g.position.set(pl.x, 0, pl.z);
      g.rotation.y = pl.rotY;
      this.group.add(g);
      // Collider solid eksterior rumah agar pemain tidak menembus tembok
      this.addColliderBox(pl.x - pl.halfX, 0, pl.z - pl.halfZ, pl.x + pl.halfX, 10.6, pl.z + pl.halfZ);
      return { pl, group: g };
    });

    // Muat assets/japanese_mansion.glb 1x lalu clone(true) untuk vila kedua (hemat VRAM & download!)
    const loader = new GLTFLoader();
    loader.load(
      'assets/japanese_mansion.glb',
      (gltf) => {
        if (!holders[0].group.parent) {
          disposeTree(gltf.scene);
          return;
        }
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mt of mats) {
            if (!mt) continue;
            mt.side = THREE.DoubleSide;
            if (mt.name === 'MansionWindowGlow') {
              mt.emissiveIntensity = 1.35;
            }
            mt.needsUpdate = true;
          }
        });
        holders[0].group.add(gltf.scene);
        holders[1].group.add(gltf.scene.clone(true));
      },
      undefined,
      (err) => {
        console.warn('[HubWorld] Gagal memuat assets/japanese_mansion.glb:', err);
      }
    );

    // Halaman batu, lentera taman, papan nama, & Altar Berkah Shogun di depan Rumah Samurai Timur-Utara (54, -30)
    const eX = 54, eZ = -30;
    this.box(10.5, 0.08, 7.0, m.road, eX - 3.5, 0.04, eZ + 8.5, { cast: false, ry: -0.35 });
    this._buildStoneLantern(eX - 8.2, eZ + 6.5);
    this._buildStoneLantern(eX + 3.2, eZ + 9.2);
    const eastSign = makeLabelSprite(
      ['RUMAH SAMURAI JEPANG', 'Kediaman Shogun • PBR 2 Lantai'],
      { accent: '#d97706', titleColor: '#1b1714', lineHeight: 0.44 }
    );
    eastSign.position.set(eX, 11.8, eZ);
    this.group.add(eastSign);

    this.shogunBlessClaimed = false;
    const shogunLanternSign = makeLabelSprite(
      ['BERKAH KEDIAMAN SHOGUN', '[E] Klaim Hadiah & Heal 100%'],
      { accent: '#f59e0b', titleColor: '#b45309', lineHeight: 0.34 }
    );
    shogunLanternSign.position.set(eX - 3.0, 2.75, eZ + 8.6);
    this.group.add(shogunLanternSign);

    this.interactables.push({
      id: 'japanese-mansion-shogun',
      pos: new THREE.Vector3(eX - 3.0, 0, eZ + 8.6),
      radius: 3.8,
      label: () => (this.shogunBlessClaimed
        ? '[E] Istirahat di Kediaman Shogun (Heal HP & Stamina 100%)'
        : '[E] Klaim Berkah Shogun (+250×Gen CUDA & +60×Gen Scrap & Heal)'),
      action: () => {
        const gm = this.game;
        if (gm.player) { gm.player.hp = gm.player.maxHp; gm.player.stamina = 100; }
        if (gm.coop && gm.coop.active && gm.player2) { gm.player2.hp = gm.player2.maxHp; gm.player2.stamina = 100; }
        if (gm.audio) gm.audio.victory();
        if (gm.combat) gm.combat.spawnBurst(new THREE.Vector3(eX - 3.0, 1.8, eZ + 8.6), 0xf59e0b, 22, 7, 0.9, 5);
        if (!this.shogunBlessClaimed) {
          this.shogunBlessClaimed = true;
          const gen = gm.data ? Math.max(1, gm.data.activeGen || 1) : 1;
          const cAdd = 250 * gen;
          const sAdd = 60 * gen;
          if (gm.data) { gm.data.cuda += cAdd; gm.data.scrap += sAdd; }
          if (gm.ui) gm.ui.toast(`Berkah Shogun diklaim! +${formatNum(cAdd)} CUDA, +${sAdd} Scrap, & HP 100%!`, 3400);
          if (gm.save) gm.save();
        } else if (gm.ui) {
          gm.ui.toast('HP & Stamina dipulihkan 100% di Kediaman Shogun!', 2200);
        }
      }
    });

    // Lentera taman & papan nama untuk Vila Jepang Barat (-54, 8)
    const wX = -54, wZ = 8;
    this.box(6.5, 0.08, 9.2, m.road, wX + 8.2, 0.04, wZ, { cast: false });
    this._buildStoneLantern(wX + 7.4, wZ - 5.2);
    this._buildStoneLantern(wX + 7.4, wZ + 5.2);
    const westSign = makeLabelSprite(
      ['VILA TRADISIONAL JEPANG', 'Desa Tsushima Barat'],
      { accent: '#c92a1d', titleColor: '#1b1714', lineHeight: 0.4 }
    );
    westSign.position.set(wX, 11.8, wZ);
    this.group.add(westSign);
  }

  _buildHimbidiSecretHatch() {
    // Pintu Rahasia Bawah Tanah HIMBIDI di depan halaman Spawn (0, 0, 8.2) — 100% TERSEMBUNYI hingga mengetik "himbidi"!
    const m = this.mats;
    const hx = 0;
    const hz = 8.2;
    const g = new THREE.Group();
    g.position.set(hx, 0, hz);
    g.visible = false;
    this.group.add(g);

    // Bingkai bunker baja tebal tertanam di tanah + lubang gelap tangga turun ke bawah tanah
    this.box(4.6, 0.24, 4.6, m.dark, 0, 0.12, 0, { parent: g, cast: false });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xf5c23b, emissive: 0xd97706, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.7 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.1, 8, 4), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.z = Math.PI / 4;
    rim.position.y = 0.25;
    g.add(rim);

    // Lubang tangga gelap berpendar emas-biru di dalam pintu bawah tanah
    const pitMat = new THREE.MeshBasicMaterial({ color: 0x050812 });
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), pitMat);
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.245;
    g.add(pit);
    for (let s = 0; s < 4; s++) {
      const step = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.42), new THREE.MeshBasicMaterial({ color: s % 2 === 0 ? 0x1e293b : 0x38bdf8, transparent: true, opacity: 0.55 - s * 0.1 }));
      step.rotation.x = -Math.PI / 2;
      step.position.set(0, 0.25, -1.1 + s * 0.72);
      g.add(step);
    }

    // 2 Daun pintu baja geser (kiri & kanan) yang membuka mulus begitu kode "himbidi" diketik!
    const doorL = this.box(1.85, 0.16, 3.7, m.metal, -0.94, 0.28, 0, { parent: g, cast: false });
    const doorR = this.box(1.85, 0.16, 3.7, m.metal, 0.94, 0.28, 0, { parent: g, cast: false });

    // Pilar sinar keemasan menjulang ke langit agar pemain langsung melihat pintu rahasia yang baru terbuka
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xf5c23b, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 18, 20, 1, true), beamMat);
    beam.position.y = 9.0;
    g.add(beam);

    const lbl = makeLabelSprite(['BUNKER RAHASIA BAWAH TANAH', 'HIMBIDI SECRET VAULT', '[E] Masuk ke Bawah Tanah'], {
      accent: '#f5c23b',
      titleColor: '#b45309',
      lineHeight: 0.4
    });
    lbl.position.set(0, 3.8, 0);
    g.add(lbl);

    this.himbidiHatch = { group: g, doorL, doorR, beam, beamMat, unlocked: false, openT: 0 };

    this.interactables.push({
      id: 'himbidi-secret-hatch',
      pos: new THREE.Vector3(hx, 0, hz),
      radius: 3.8,
      label: () => (this.himbidiHatch && this.himbidiHatch.unlocked ? '[E] Masuk Ruang Rahasia Bawah Tanah HIMBIDI' : ''),
      action: () => {
        if (this.himbidiHatch && this.himbidiHatch.unlocked) this.game.enterSecretRoom();
      }
    });
  }

  openHimbidiHatch() {
    if (!this.himbidiHatch) return;
    this.himbidiHatch.unlocked = true;
    this.himbidiHatch.group.visible = true;
  }

  _buildGuidingWindLeaves() {
    // Daun maple merah & ginkgo emas terbawa angin penuntun khas Ghost of Tsushima (ringan untuk 60 FPS)
    const N = 220;
    this.bitCount = N;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    this.bitSpeed = new Float32Array(N);
    const palette = [new THREE.Color(0xd93223), new THREE.Color(0xf5b81d), new THREE.Color(0xff6b38), new THREE.Color(0xfff0b0)];
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 75;
      pos[i * 3 + 1] = 0.5 + Math.random() * 14;
      pos[i * 3 + 2] = (Math.random() * 2 - 1) * 75;
      this.bitSpeed[i] = 1.4 + Math.random() * 1.8;
      const c = palette[i % palette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({ vertexColors: true, size: 0.24, transparent: true, opacity: 0.92, depthWrite: false });
    this.bits = new THREE.Points(geo, mat);
    this.bits.frustumCulled = false;
    this.group.add(this.bits);
  }

  applyAtmosphere(scene) {
    scene.background = this.bgColor;
    scene.fog = this.fog;
  }

  setQuality(q) {
    this.quality = typeof q === 'string' ? q : (q ? 'fhd' : 'low');
    const high = this.quality !== 'low';
    this.sun.castShadow = high;
    const drawCount = this.quality === 'fhd' ? this.bitCount : high ? 140 : 70;
    this.bits.geometry.setDrawRange(0, drawCount);
  }

  refresh(data) {
    this._refreshPortals(data);
    this._refreshPedestals(data);
    this._refreshHelipad(data);
    this._drawGenTerminal(data);
    this.npc.mark.visible = !data.flags.tutorialDone;
    this.monitor.dirty = true;
    for (const pc of this.pcs) pc.refresh(data);
  }

  getInteractable(p) {
    // Cek jarak kuadrat SEBELUM memanggil it.label() (hindari alokasi string & computeCudaRate tiap frame!)
    let best = null;
    let bd2 = Infinity;
    const list = this.interactables;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (Math.abs(p.y - it.pos.y) > 4.2) continue;
      const dx = p.x - it.pos.x;
      const dz = p.z - it.pos.z;
      const d2 = dx * dx + dz * dz;
      const r = it.radius;
      if (d2 >= r * r || d2 >= bd2) continue;
      const lbl = it.label ? it.label() : '';
      if (!lbl) continue;
      bd2 = d2;
      best = it;
    }
    return best;
  }

  update(dt, game) {
    this.time += dt;
    const t = this.time;
    const data = game.data;
    this.mats.led.emissiveIntensity = 0.8 + 0.4 * Math.sin(t * 2.4);

    for (let i = 0; i < this.portals.length; i++) {
      const p = this.portals[i];
      if (p.visual) p.visual.animate(dt, t, p.s * 0.9);
    }

    if (this.specialPortals) {
      for (let i = 0; i < this.specialPortals.length; i++) {
        const sp = this.specialPortals[i];
        if (sp.visual) sp.visual.animate(dt, t, i * 1.4);
      }
    }
    if (this.binusPortal && this.binusPortal.visual) {
      this.binusPortal.visual.animate(dt, t, 2.2);
    }
    if (this.finalBossPortals && this.finalBossPortals.length > 0) {
      for (let i = 0; i < this.finalBossPortals.length; i++) {
        const fp = this.finalBossPortals[i];
        if (fp.visual) fp.visual.animate(dt, t, fp.phase);
        if (fp.crown) {
          fp.crown.rotation.y += dt * 1.15;
          fp.crown.rotation.z = Math.sin(t * 1.6 + fp.phase) * 0.08;
        }
        if (fp.flames) {
          for (let f = 0; f < fp.flames.length; f++) {
            const fl = fp.flames[f];
            fl.mesh.rotation.y += dt * 2.6;
            fl.mesh.position.y = fl.baseY + Math.sin(t * 7.0 + fl.phase) * 0.16;
          }
        }
      }
    }

    // DETEKSI SENTUH PORTAL OTOMATIS (tanpa tekan [E] — berjalan masuk ke dalam portal langsung teleport ke Dungeon/Dunia!)
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    if (this.portalLockToastCd > 0) this.portalLockToastCd = Math.max(0, this.portalLockToastCd - dt);
    const canTouchPortal = game && game.state === 'playing' && !game.transitioning
      && !this.isHeliRiding() && !this.isSubRiding() && !this.isLiftRiding();
    if (canTouchPortal && this.touchPortals && this.touchPortals.length > 0) {
      const p1 = game.player;
      const p2 = (game.coop && game.coop.active) ? game.player2 : null;
      let triggered = false;
      for (let pi = 0; pi < this.touchPortals.length && !triggered; pi++) {
        const tp = this.touchPortals[pi];
        const cosR = Math.cos(tp.ry || 0);
        const sinR = Math.sin(tp.ry || 0);
        for (let k = 0; k < 2; k++) {
          const pl = k === 0 ? p1 : p2;
          if (!pl || pl.isDefeated) continue;
          if (Math.abs(pl.pos.y - tp.pos.y) > tp.maxY) continue;
          const dx = pl.pos.x - tp.pos.x;
          const dz = pl.pos.z - tp.pos.z;
          const lx = dx * cosR - dz * sinR;
          const lz = dx * sinR + dz * cosR;
          if (Math.abs(lx) <= tp.halfW && Math.abs(lz) <= tp.halfD) {
            if (tp.isUnlocked()) {
              if (this.portalCooldown <= 0) {
                this.portalCooldown = 1.6;
                triggered = true;
                tp.enter();
                break;
              }
            } else {
              // Portal masih terkunci -> dorong halus keluar dari jeruji besi + tampilkan pesan!
              const pushZ = tp.halfD + 0.32;
              pl.pos.x = tp.pos.x + lx * cosR + pushZ * sinR;
              pl.pos.z = tp.pos.z - lx * sinR + pushZ * cosR;
              pl.root.position.copy(pl.pos);
              if (this.portalLockToastCd <= 0) {
                this.portalLockToastCd = 2.4;
                if (game.audio) game.audio.error();
                if (game.ui && tp.lockedMsg) game.ui.toast(tp.lockedMsg(), 2800);
              }
            }
          }
        }
      }
    }
    if (this.towerLift) {
      const lift = this.towerLift;
      if (lift.moving) {
        lift.t += dt;
        const u = Math.min(1, lift.t / lift.dur);
        const s = u * u * (3 - 2 * u);
        lift.y = lift.startY + (lift.targetY - lift.startY) * s;
        lift.cabin.position.y = lift.y;
        if (this.liftGear) this.liftGear.rotation.z += dt * (lift.dir === 'up' ? 4.8 : -4.8);
        if (game.player) {
          game.player.pos.set(0, lift.y + 0.30, lift.liftZ);
          game.player.vel.set(0, 0, 0);
          game.player.onGround = true;
          game.player.root.position.copy(game.player.pos);
          if (game.player.blob) game.player.blob.position.set(0, lift.y + 0.32, lift.liftZ);
        }
        if (game.coop && game.coop.active && game.player2) {
          game.player2.pos.set(0.95, lift.y + 0.30, lift.liftZ);
          game.player2.vel.set(0, 0, 0);
          game.player2.onGround = true;
          game.player2.root.position.copy(game.player2.pos);
          if (game.player2.blob) game.player2.blob.position.set(0.95, lift.y + 0.32, lift.liftZ);
        }
        if (u >= 1) {
          lift.moving = false;
          if (game.audio) game.audio.pickup();
          if (game.player) {
            if (lift.dir === 'up') {
              game.player.pos.set(0, 26.05, -106.6);
              game.player.facing = Math.PI;
              game.player.root.rotation.y = Math.PI;
              if (game.ui) game.ui.toast('Tiba di Rooftop Menara! Masuki Portal Gedung BINUS di depanmu!', 3200);
            } else {
              game.player.pos.set(0, 0.28, -98.8);
              game.player.facing = 0;
              game.player.root.rotation.y = 0;
              if (game.ui) game.ui.toast('Tiba kembali di Pulau Menara.', 2400);
            }
            game.player.vel.set(0, 0, 0);
            game.player.onGround = true;
            game.player.root.position.copy(game.player.pos);
            if (game.player.blob) game.player.blob.position.set(game.player.pos.x, game.player.pos.y + 0.02, game.player.pos.z);
          }
          if (game.coop && game.coop.active && game.player2) {
            game.player2.pos.set(1.8, game.player.pos.y, game.player.pos.z);
            game.player2.facing = game.player.facing;
            game.player2.vel.set(0, 0, 0);
            game.player2.onGround = true;
            game.player2.root.position.copy(game.player2.pos);
            game.player2.root.rotation.y = game.player2.facing;
            if (game.player2.blob) game.player2.blob.position.set(game.player2.pos.x, game.player2.pos.y + 0.02, game.player2.pos.z);
          }
        }
      } else if (this.liftGear) {
        this.liftGear.rotation.z += dt * 0.45;
      }
    }
    if (this.genHolo) {
      this.genHolo.rotation.y += dt * 1.6;
      this.genHolo.rotation.x += dt * 0.7;
      this.genHolo.position.y = 3.05 + Math.sin(t * 2.8) * 0.14;
    }
    if (this.skinCrystalGem) {
      this.skinCrystalGem.rotation.y += dt * 1.8;
      this.skinCrystalGem.position.y = 2.65 + Math.sin(t * 2.6) * 0.18;
      if (this.skinCrystalRing) {
        this.skinCrystalRing.rotation.x = Math.PI * 0.32 + Math.sin(t * 1.6) * 0.25;
        this.skinCrystalRing.rotation.y -= dt * 1.9;
      }
    }
    // Animasi Pintu Rahasia Bawah Tanah HIMBIDI (membuka geser & berpendar saat sudah di-unlock via kode "himbidi")
    if (this.himbidiHatch && this.himbidiHatch.unlocked) {
      const hh = this.himbidiHatch;
      if (hh.openT < 1) {
        hh.openT = Math.min(1, hh.openT + dt * 0.9);
        const s = hh.openT * hh.openT * (3 - 2 * hh.openT);
        hh.doorL.position.x = -0.94 - s * 1.75;
        hh.doorR.position.x = 0.94 + s * 1.75;
      }
      hh.beam.rotation.y += dt * 0.9;
      hh.beamMat.opacity = 0.2 + Math.sin(t * 3.5) * 0.08;
    }
    // Animasi Helipad, Windsock, Mercusuar, Altar Pulau 2, & Penerbangan Helikopter 3D!
    if (this.windsock) {
      this.windsock.rotation.y = Math.sin(t * 3.8) * 0.22;
    }
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 0.85;
    }
    if (this.extraIslandBeams) {
      for (let i = 0; i < this.extraIslandBeams.length; i++) {
        this.extraIslandBeams[i].rotation.y += dt * (i % 2 === 0 ? 0.9 : -0.82);
      }
    }
    if (this.extraIslandCrystals) {
      for (let i = 0; i < this.extraIslandCrystals.length; i++) {
        const ec = this.extraIslandCrystals[i];
        ec.mesh.rotation.y += dt * 1.75;
        ec.mesh.position.y = ec.baseY + Math.sin(t * 2.7 + ec.phase) * 0.2;
      }
    }
    if (this.openWorldDragons) {
      for (let i = 0; i < this.openWorldDragons.length; i++) {
        this.openWorldDragons[i].update(dt);
      }
    }
    if (this.islandShrineHolo) {
      this.islandShrineHolo.rotation.y += dt * 1.6;
      this.islandShrineHolo.position.y = 2.45 + Math.sin(t * 2.5) * 0.18;
    }
    for (const bc of this.heliBeacons) {
      const blink = Math.sin(t * 5.2 + bc.phase) > 0;
      bc.mat.color.setHex(blink ? 0xfef08a : 0x854d0e);
    }
    if (this.heli) {
      const h = this.heli;
      const activeFlight = h.piloting || h.flying;
      const inp = game.input;
      const turbo = activeFlight && inp && (inp.down('ShiftLeft') || inp.down('ShiftRight') || inp.gpSprint);
      const targetSpd = activeFlight ? (turbo ? 34.0 : 26.0) : (this.heliUnlocked ? 7.5 : 0);
      h.rotorSpeed += (targetSpd - h.rotorSpeed) * Math.min(1, dt * 3.5);
      if (h.mixer) {
        const animRate = activeFlight ? (turbo ? 3.4 : 2.3) : (this.heliUnlocked ? 0.65 : 0);
        if (animRate > 0) h.mixer.update(dt * animRate);
      } else if (!h.customLoaded && h.mainRotor) {
        h.mainRotor.rotation.y += dt * h.rotorSpeed;
        h.tailRotor.rotation.x += dt * h.rotorSpeed * 1.4;
        h.blurMat.opacity = Math.max(0, Math.min(0.32, (h.rotorSpeed - 10) / 48));
      }

      if (h.boardGrace > 0) h.boardGrace = Math.max(0, h.boardGrace - dt);

      // 1) MODE KENDARAAN HELIKOPTER TERBANG BEBAS (MANUAL PILOTING!)
      if (h.piloting && inp) {
        this._setPassengersHidden(true);
        const wantExit = h.boardGrace <= 0 && (
          inp.wasPressed('KeyE') ||
          inp.wasPressed('GamepadB') ||
          (game.coop && game.coop.active && game.input2 && game.input2.wasPressed('KeyE'))
        );
        if (wantExit) {
          this.exitHelicopter();
        } else if (h.boardGrace <= 0 && inp.wasPressed('KeyQ')) {
          const pads = [
            { id: 'hub', pos: h.hubPos },
            { id: 'island2', pos: h.islandPos },
            { id: 'castle', pos: h.castlePos },
            { id: 'dragon', pos: h.dragonPos }
          ];
          if (this.extraIslands) {
            for (const ei of this.extraIslands) pads.push({ id: ei.id, pos: ei.padPos });
          }
          let closestIdx = 0;
          let bestD = Infinity;
          for (let pi = 0; pi < pads.length; pi++) {
            const d = pads[pi].pos ? h.group.position.distanceTo(pads[pi].pos) : Infinity;
            if (d < bestD) { bestD = d; closestIdx = pi; }
          }
          const nextDest = pads[(closestIdx + 1) % pads.length].id;
          this.startHeliFlight(nextDest);
        } else {
          let f = 0;
          let s = 0;
          if (inp.down('KeyW') || inp.down('ArrowUp')) f += 1;
          if (inp.down('KeyS') || inp.down('ArrowDown')) f -= 1;
          if (inp.down('KeyD') || inp.down('ArrowRight')) s += 1;
          if (inp.down('KeyA') || inp.down('ArrowLeft')) s -= 1;
          f += -inp.gpMoveY;
          s += inp.gpMoveX;

          const camYaw = game.camRig ? game.camRig.yaw : h.yaw;
          const fx = Math.sin(camYaw);
          const fz = Math.cos(camYaw);
          const rx = -Math.cos(camYaw);
          const rz = Math.sin(camYaw);
          let mx = fx * f + rx * s;
          let mz = fz * f + rz * s;
          const ml = Math.hypot(mx, mz);
          if (ml > 1) { mx /= ml; mz /= ml; }

          const hSpd = turbo ? 40 : 24;
          const vSpd = turbo ? 22 : 14;
          let vyTarget = 0;
          if (inp.down('Space') || inp.gpJumpDown || inp.gpAttack) vyTarget += vSpd;
          if (inp.down('ControlLeft') || inp.down('ControlRight') || inp.down('KeyZ') || inp.down('KeyC') || inp.gpDescendDown || inp.gpLT) vyTarget -= vSpd;

          const accel = Math.min(1, dt * 4.5);
          h.vel.x += (mx * hSpd - h.vel.x) * accel;
          h.vel.z += (mz * hSpd - h.vel.z) * accel;
          h.vel.y += (vyTarget - h.vel.y) * Math.min(1, dt * 5.5);

          const pos = h.group.position;
          pos.x = Math.max(-260, Math.min(260, pos.x + h.vel.x * dt));
          pos.z = Math.max(-330, Math.min(115, pos.z + h.vel.z * dt));
          const land = this._getHeliLandInfo(pos.x, pos.z);
          const minY = land.y;
          pos.y = Math.max(minY, Math.min(68, pos.y + h.vel.y * dt));
          if (pos.y <= minY + 0.01 && h.vel.y < 0) h.vel.y = 0;

          // Arahkan hidung helikopter mulus mengikuti arah terbang + kemiringan pitch & roll realistis!
          const horizSpd = Math.hypot(h.vel.x, h.vel.z);
          if (ml > 0.12) {
            const targetYaw = Math.atan2(mx, mz);
            let diff = targetYaw - h.yaw;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            h.yaw += diff * Math.min(1, dt * 5.2);
          }
          const sinY = Math.sin(h.yaw);
          const cosY = Math.cos(h.yaw);
          const localFwd = h.vel.x * sinY + h.vel.z * cosY;
          const localSide = h.vel.x * (-cosY) + h.vel.z * sinY;
          const targetPitch = Math.max(-0.22, Math.min(0.28, (localFwd / hSpd) * (turbo ? 0.26 : 0.18)));
          const targetRoll = Math.max(-0.28, Math.min(0.28, -(localSide / hSpd) * 0.24 - (s * 0.12)));
          h.pitch += (targetPitch - h.pitch) * Math.min(1, dt * 6);
          h.roll += (targetRoll - h.roll) * Math.min(1, dt * 6);

          const hoverBob = (pos.y > minY + 0.4) ? Math.sin(t * 2.8) * 0.06 : 0;
          h.group.rotation.order = 'YXZ';
          h.group.rotation.set(h.pitch, h.yaw, h.roll);

          // Jejak percikan mesin turbin saat melaju kencang / Turbo! (reuse Vector3 -> zero GC!)
          if ((turbo || horizSpd > 14) && game.combat && Math.random() < (turbo ? 0.75 : 0.35)) {
            if (!this._tmpHeliTail) this._tmpHeliTail = new THREE.Vector3();
            this._tmpHeliTail.set(pos.x - sinY * 5.8, pos.y + 2.2, pos.z - cosY * 5.8);
            game.combat.spawnBurst(this._tmpHeliTail, turbo ? 0x38bdf8 : 0xff9d1a, 1, 3.5, 0.5, 2);
          }

          if (game.player) {
            game.player.pos.set(pos.x, pos.y + 2.4 + hoverBob, pos.z);
            game.player.vel.set(0, 0, 0);
            game.player.root.position.copy(game.player.pos);
          }
          if (game.coop && game.coop.active && game.player2) {
            game.player2.pos.set(pos.x, pos.y + 2.4 + hoverBob, pos.z);
            game.player2.vel.set(0, 0, 0);
            game.player2.root.position.copy(game.player2.pos);
          }
          if (game.ui) {
            const alt = Math.max(0, Math.round(pos.y - minY));
            const kmh = Math.round(horizSpd * 3.6);
            game.ui.setObjective(
              `PILOT HELIKOPTER \u2022 Alt: ${alt}m \u2022 ${kmh} km/j${turbo ? ' (TURBO!)' : ''}  |  [WASD] Terbang \u2022 [Spasi] Naik \u2022 [Ctrl/Z] Turun \u2022 [Shift] Turbo \u2022 [Q] Auto Pulau/Kastil/Hub \u2022 [E] Turun`
            );
          }
        }
      } else if (h.flying) {
        // 2) MODE AUTO-PILOT CEPAT ANTAR HELIPAD (tekan WASD/Spasi kapan saja untuk ambil alih manual!)
        this._setPassengersHidden(true);
        const manualOverride = inp && (
          inp.down('KeyW') || inp.down('KeyS') || inp.down('KeyA') || inp.down('KeyD') ||
          inp.down('Space') || Math.hypot(inp.gpMoveX, inp.gpMoveY) > 0.25
        );
        if (manualOverride) {
          h.flying = false;
          h.piloting = true;
          h.boardGrace = 0.25;
          h.yaw = h.group.rotation.y;
          if (game.ui) game.ui.toast('Kendali Manual Helikopter aktif!', 1800);
        } else {
          h.t += dt;
          const u = Math.min(1, h.t / h.dur);
          const dx = h.toPos.x - h.fromPos.x;
          const dz = h.toPos.z - h.fromPos.z;
          const travelYaw = Math.atan2(dx, dz);
          let curX = h.fromPos.x;
          let curY = h.fromPos.y;
          let curZ = h.fromPos.z;
          let pitch = 0;
          let roll = 0;

          if (u < 0.22) {
            const f = u / 0.22;
            const s = f * f * (3 - 2 * f);
            curY = h.fromPos.y + s * 17.5;
            pitch = -0.05 * s;
          } else if (u < 0.78) {
            const f = (u - 0.22) / 0.56;
            const s = f * f * (3 - 2 * f);
            curX = h.fromPos.x + dx * s;
            curZ = h.fromPos.z + dz * s;
            curY = h.fromPos.y + 17.5 + Math.sin(f * Math.PI) * 5.5;
            pitch = 0.16 * Math.sin(f * Math.PI);
            roll = Math.sin(f * Math.PI * 2) * 0.08;
          } else {
            const f = (u - 0.78) / 0.22;
            const s = f * f * (3 - 2 * f);
            curX = h.toPos.x;
            curZ = h.toPos.z;
            curY = h.toPos.y + (1 - s) * 17.5;
            pitch = -0.04 * (1 - s);
          }

          h.yaw = travelYaw;
          h.group.position.set(curX, curY, curZ);
          h.group.rotation.order = 'YXZ';
          h.group.rotation.set(pitch, travelYaw, roll);

          if (game.player) {
            game.player.pos.set(curX, curY + 2.4, curZ);
            game.player.vel.set(0, 0, 0);
            game.player.root.position.copy(game.player.pos);
          }
          if (game.coop && game.coop.active && game.player2) {
            game.player2.pos.set(curX, curY + 2.4, curZ);
            game.player2.vel.set(0, 0, 0);
            game.player2.root.position.copy(game.player2.pos);
          }

          if (u >= 1) {
            h.flying = false;
            h.piloting = false;
            h.atIsland = h.dest !== 'hub';
            h.yaw = h.dest === 'castle' ? Math.PI * 0.25 : (h.dest === 'island2' ? -Math.PI * 0.22 : Math.PI * 0.78);
            h.group.position.copy(h.toPos);
            h.group.rotation.set(0, h.yaw, 0);
            if (game.audio) game.audio.pickup();
            const landFacing = h.dest === 'castle' ? -Math.PI * 0.78 : (h.dest === 'island2' ? Math.PI * 0.35 : 0);
            if (game.player) {
              const dropZ = h.toPos.z + 6.8;
              game.player.pos.set(h.toPos.x, h.toPos.y + 0.05, dropZ);
              game.player.vel.set(0, 0, 0);
              game.player.onGround = true;
              game.player.facing = landFacing;
              game.player.root.position.copy(game.player.pos);
              game.player.root.rotation.y = game.player.facing;
              if (game.player.blob) game.player.blob.position.set(game.player.pos.x, game.player.pos.y + 0.02, game.player.pos.z);
            }
            if (game.coop && game.coop.active && game.player2) {
              const dropZ = h.toPos.z + 6.8;
              game.player2.pos.set(h.toPos.x + 2.0, h.toPos.y + 0.05, dropZ);
              game.player2.vel.set(0, 0, 0);
              game.player2.onGround = true;
              game.player2.facing = landFacing;
              game.player2.root.position.copy(game.player2.pos);
              game.player2.root.rotation.y = game.player2.facing;
              if (game.player2.blob) game.player2.blob.position.set(game.player2.pos.x, game.player2.pos.y + 0.02, game.player2.pos.z);
            }
            this._setPassengersHidden(false);
            if (game._updateObjective) game._updateObjective();
            if (game.ui) {
              const exDest = this.extraIslands ? this.extraIslands.find((ei) => ei.id === h.dest) : null;
              const arrivalMsg = exDest
                ? `Tiba di ${exDest.name} (${exDest.tag})! Tersedia Dock Kapal, Helipad, Altar & Peti Harta!`
                : (h.dest === 'dragon'
                  ? 'Tiba di Pulau Spesial Naga Hitam (Pulau 4)! Jelajahi Altar & Harta Naga Hitam!'
                  : (h.dest === 'castle'
                    ? 'Tiba di Pulau Kastil Stronghold (Pulau 3)! Tekan [E] di dekat helikopter untuk mengendarai lagi!'
                    : (h.dest === 'island2'
                      ? 'Tiba di Pulau Mercusuar (Pulau 2)! Tekan [E] di dekat helikopter untuk mengendarai lagi!'
                      : 'Tiba kembali di Helipad Binusian Lab!')));
              game.ui.toast(arrivalMsg, 3400);
            }
          }
        }
      }
    }

    // Animasi & Kendali KAPAL SELAM NITRO (Bisa Dinaiki & Akses Seluruh Lautan + Nitro Boost + Selam!)
    if (this.sub) {
      const s = this.sub;
      const inp = game.input;
      if (s.boardGrace > 0) s.boardGrace = Math.max(0, s.boardGrace - dt);
      if (s.nitroSoundCd > 0) s.nitroSoundCd = Math.max(0, s.nitroSoundCd - dt);

      if (s.piloting && inp) {
        this._setPassengersHidden(true);
        const wantExit = s.boardGrace <= 0 && (
          inp.wasPressed('KeyE') ||
          inp.wasPressed('GamepadB') ||
          (game.coop && game.coop.active && game.input2 && game.input2.wasPressed('KeyE'))
        );
        if (wantExit) {
          this.exitSubmarine();
        } else if (s.boardGrace <= 0 && inp.wasPressed('KeyQ')) {
          // Pulang cepat ke Dermaga Utama Hub!
          s.group.position.copy(s.homePos);
          s.yaw = s.homeYaw;
          s.depth = 0;
          s.pitch = 0;
          s.roll = 0;
          s.vel.set(0, 0, 0);
          s.group.rotation.set(0, s.yaw, 0);
          if (game.audio && game.audio.subSonar) game.audio.subSonar();
          if (game.combat) {
            this._subScratch.set(s.homePos.x, s.seaY + 0.2, s.homePos.z);
            game.combat.spawnShockwave(this._subScratch, 7.5, 0x38bdf8, 0.45);
          }
          if (game.ui) game.ui.toast('Kapal Selam Nitro merapat kembali ke Dermaga Utama Hub! Tekan [E] untuk turun.', 2800);
        } else {
          let f = 0;
          let side = 0;
          if (inp.down('KeyW') || inp.down('ArrowUp')) f += 1;
          if (inp.down('KeyS') || inp.down('ArrowDown')) f -= 1;
          if (inp.down('KeyD') || inp.down('ArrowRight')) side += 1;
          if (inp.down('KeyA') || inp.down('ArrowLeft')) side -= 1;
          f += -inp.gpMoveY;
          side += inp.gpMoveX;

          const camYaw = game.camRig ? game.camRig.yaw : s.yaw;
          const fx = Math.sin(camYaw);
          const fz = Math.cos(camYaw);
          const rx = -Math.cos(camYaw);
          const rz = Math.sin(camYaw);
          let mx = fx * f + rx * side;
          let mz = fz * f + rz * side;
          const ml = Math.hypot(mx, mz);
          if (ml > 1) { mx /= ml; mz /= ml; }

          const nitro = (inp.down('ShiftLeft') || inp.down('ShiftRight') || inp.gpSprint) && ml > 0.08;
          if (nitro && s.nitroSoundCd <= 0) {
            s.nitroSoundCd = 0.95;
            if (game.audio && game.audio.subNitro) game.audio.subNitro();
          }

          const maxSpd = nitro ? 46 : 24;
          const accel = Math.min(1, dt * (nitro ? 5.2 : 3.4));
          s.vel.x += (mx * maxSpd - s.vel.x) * accel;
          s.vel.z += (mz * maxSpd - s.vel.z) * accel;

          // Kendali Selam [Ctrl/Z] & Muncul [Spasi]
          let diveInput = 0;
          if (inp.down('Space') || inp.gpJumpDown || inp.gpAttack) diveInput += 1;
          if (inp.down('ControlLeft') || inp.down('ControlRight') || inp.down('KeyZ') || inp.down('KeyC') || inp.gpDescendDown || inp.gpLT) diveInput -= 1;
          s.depth = Math.max(-2.25, Math.min(0, s.depth + diveInput * dt * 2.2));
          const nowSubmerged = s.depth < -0.55;
          if (nowSubmerged && !s.wasSubmerged && game.audio && game.audio.subSonar) {
            game.audio.subSonar();
          }
          s.wasSubmerged = nowSubmerged;

          const pos = s.group.position;
          pos.x += s.vel.x * dt;
          pos.z += s.vel.z * dt;
          this._resolveSubOceanObstacles(pos, s.depth);

          const waveBob = Math.sin(t * 2.1) * (nowSubmerged ? 0.04 : 0.14);
          pos.y = s.seaY + s.depth + waveBob;

          const horizSpd = Math.hypot(s.vel.x, s.vel.z);
          if (ml > 0.1) {
            const targetYaw = Math.atan2(mx, mz);
            let diff = targetYaw - s.yaw;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            s.yaw += diff * Math.min(1, dt * 4.4);
          }

          const sinY = Math.sin(s.yaw);
          const cosY = Math.cos(s.yaw);
          const localSide = s.vel.x * (-cosY) + s.vel.z * sinY;
          const targetPitch = diveInput !== 0
            ? (-diveInput * 0.18)
            : (nitro ? -0.08 : -(horizSpd / 46) * 0.04);
          const targetRoll = Math.max(-0.22, Math.min(0.22, -(localSide / Math.max(12, maxSpd)) * 0.22 - side * 0.08));
          s.pitch += (targetPitch - s.pitch) * Math.min(1, dt * 5.2);
          s.roll += (targetRoll - s.roll) * Math.min(1, dt * 5.2);

          s.group.rotation.order = 'YXZ';
          s.group.rotation.set(s.pitch, s.yaw, s.roll);

          // Nyalakan pendorong Nitro plasma & kerucut hydro-jet buritan
          const glow = nitro ? (3.2 + Math.sin(t * 28) * 0.6) : (1.15 + (horizSpd / 24) * 0.85);
          for (let i = 0; i < s.thrusterMats.length; i++) {
            s.thrusterMats[i].emissiveIntensity = glow;
          }
          if (s.jetMat && s.jetGroup) {
            const jetAlpha = nitro ? (0.58 + Math.sin(t * 32) * 0.14) : (horizSpd > 4 ? 0.22 : 0.0);
            s.jetMat.opacity = jetAlpha;
            const scZ = nitro ? (1.45 + Math.sin(t * 25) * 0.22) : 0.68;
            s.jetGroup.scale.set(nitro ? 1.2 : 0.8, nitro ? 1.2 : 0.8, scZ);
          }

          // Jejak buih ombak buritan & percikan Nitro Hydro-Jet!
          if (horizSpd > 3.5 && game.combat && Math.random() < (nitro ? 0.92 : 0.45)) {
            this._subScratch.set(pos.x - sinY * 6.8, Math.max(s.seaY - 0.1, pos.y + 0.15), pos.z - cosY * 6.8);
            game.combat.spawnBurst(this._subScratch, nitro ? 0x38bdf8 : 0xe6fbff, nitro ? 2 : 1, nitro ? 6.5 : 3.2, nitro ? 0.72 : 0.45, 2);
          }

          // Sinkronkan posisi pemain di dalam kokpit kapal selam (Solo & Co-Op 2P!)
          const camTrackY = Math.max(s.seaY + 1.4, pos.y + 2.35);
          if (game.player) {
            game.player.pos.set(pos.x, camTrackY, pos.z);
            game.player.vel.set(0, 0, 0);
            game.player.root.position.copy(game.player.pos);
          }
          if (game.coop && game.coop.active && game.player2) {
            game.player2.pos.set(pos.x, camTrackY, pos.z);
            game.player2.vel.set(0, 0, 0);
            game.player2.root.position.copy(game.player2.pos);
          }
          if (game.ui) {
            const knots = Math.round(horizSpd * 1.944);
            const depthM = Math.abs(s.depth).toFixed(1);
            const dockNear = this._getSubDisembarkInfo(pos.x, pos.z);
            const dockHint = dockNear.ok ? `[E] Turun ke ${dockNear.name}` : '[Q] Pulang Dermaga';
            game.ui.setObjective(
              `KAPAL SELAM NITRO \u2022 ${knots} knot \u2022 Kedalaman: ${depthM}m${nitro ? ' (NITRO BOOST!)' : ''}${nowSubmerged ? ' [MENYELAM]' : ''}  |  [WASD] Kemudi \u2022 [Shift] Nitro \u2022 [Ctrl/Z] Selam \u2022 [Spasi] Muncul \u2022 ${dockHint}`
            );
          }
        }
      } else {
        // Terparkir tenang terombang-ambing halus di atas ombak laut
        s.group.position.y = s.seaY + Math.sin(t * 1.65) * 0.16;
        s.group.rotation.order = 'YXZ';
        s.group.rotation.set(Math.cos(t * 1.1) * 0.025, s.yaw, Math.sin(t * 1.35) * 0.04);
        for (let i = 0; i < s.thrusterMats.length; i++) {
          s.thrusterMats[i].emissiveIntensity = 0.85 + Math.sin(t * 3.0) * 0.28;
        }
        if (s.jetMat) s.jetMat.opacity = 0;
      }
    }

    // Jaga Kubah Langit 360° selalu mengikuti posisi pemain secara horizontal agar cakrawala laut tak pernah terputus!
    if (this.skyDome && game.player) {
      this.skyDome.position.set(game.player.pos.x, -2, game.player.pos.z);
    }
    for (let i = 0; i < this.subBuoys.length; i++) {
      const sb = this.subBuoys[i];
      sb.group.position.y = sb.baseY + Math.sin(t * 2.1 + sb.phase) * 0.14;
    }

    for (const ped of this.pedestals) {
      ped.holo.rotation.y += dt * (data && data.role === ped.id ? 1.8 : 0.8);
      ped.holo.position.y = 2.4 + Math.sin(t * 2 + ped.group.position.z) * 0.12;
      // Animasi aura petir Mjolnir & aura api Blades of Chaos di atas pedestal!
      const wObj = ped.weaponObj;
      if (wObj && wObj.bolts && wObj.bolts.length) {
        const shell = wObj.bolts[0];
        shell.scale.setScalar(1 + Math.sin(t * 12) * 0.14);
        for (let b = 1; b < wObj.bolts.length; b++) {
          const line = wObj.bolts[b];
          line.rotation.y += dt * (7 + b * 2.5);
          line.visible = ((Math.floor(t * 18) + b) % 3) !== 0;
        }
      }
      if (wObj && wObj.flames && wObj.flames.length) {
        wObj.flames.forEach((fl, idx) => {
          fl.scale.set(0.9 + Math.sin(t * 16 + idx) * 0.18, 0.85 + Math.cos(t * 19 + idx) * 0.25, 0.9 + Math.sin(t * 14 + idx) * 0.18);
        });
      }
    }

    // Animasi Laut Stronghold: ombak biru-pirus mengalir, kilau kaustik menyilang, buih pantai, & perahu layar
    if (this.oceanMap && this.oceanBump) {
      this.oceanMap.offset.y = (this.oceanMap.offset.y - dt * 0.055) % 1;
      this.oceanMap.offset.x = (this.oceanMap.offset.x + dt * 0.022) % 1;
      this.oceanBump.offset.y = (this.oceanBump.offset.y - dt * 0.075) % 1;
      this.oceanBump.offset.x = (this.oceanBump.offset.x - dt * 0.028) % 1;
    }
    if (this.oceanCausticMap) {
      this.oceanCausticMap.offset.x = (this.oceanCausticMap.offset.x - dt * 0.036) % 1;
      this.oceanCausticMap.offset.y = (this.oceanCausticMap.offset.y + dt * 0.044) % 1;
    }
    if (this.castleCrystal) {
      this.castleCrystal.rotation.y += dt * 1.4;
      this.castleCrystal.position.y = 2.6 + Math.sin(t * 2.4) * 0.22;
    }
    // Animasi Naga Hitam 3D + distance culling >135m (hemat skinning CPU & draw calls saat jauh di daratan Hub!)
    const p1Pos = game && game.player ? game.player.pos : null;
    let nearBlackDragon = true;
    if (p1Pos && this.blackDragonWorldPos) {
      const bdx = p1Pos.x - this.blackDragonWorldPos.x;
      const bdz = p1Pos.z - this.blackDragonWorldPos.z;
      nearBlackDragon = (bdx * bdx + bdz * bdz) <= 135 * 135;
      if (this.blackDragonHolder) this.blackDragonHolder.visible = nearBlackDragon;
    }
    if (this.dragonMixer && nearBlackDragon) {
      this.dragonMixer.update(dt);
    }
    if (this.dragonAltarCrystal) {
      this.dragonAltarCrystal.rotation.y += dt * 1.85;
      this.dragonAltarCrystal.position.y = 2.7 + Math.sin(t * 2.9) * 0.24;
    }
    for (let i = 0; i < this.dragonFlames.length; i++) {
      const df = this.dragonFlames[i];
      df.mesh.rotation.y += dt * 2.2;
      const sc = 0.82 + Math.sin(t * 9.5 + df.phase) * 0.2;
      df.mesh.scale.set(sc, 1.35 + Math.cos(t * 11 + df.phase) * 0.3, sc);
      df.mesh.position.y = df.baseY + Math.sin(t * 6.0 + df.phase) * 0.14;
    }
    if (this.shoreFoam) {
      this.shoreFoam.position.z = -55.4 + Math.sin(t * 1.6) * 1.1;
      this.shoreFoam.material.opacity = 0.42 + Math.sin(t * 1.6) * 0.22;
    }
    for (const b of this.seaBoats) {
      b.group.position.y = b.baseY + Math.sin(t * 1.4 + b.phase) * 0.22;
      b.group.rotation.z = Math.sin(t * 1.1 + b.phase) * 0.07;
      b.group.rotation.x = Math.cos(t * 0.9 + b.phase) * 0.04;
    }

    // Animasi Kolam Ikan Koi: air beriak, cincin riak membesar, & 7 ikan koi berenang anggun!
    if (this.pondWaterMap && this.pondWaterBump) {
      this.pondWaterMap.offset.x = (this.pondWaterMap.offset.x + dt * 0.035) % 1;
      this.pondWaterMap.offset.y = (this.pondWaterMap.offset.y + dt * 0.02) % 1;
      this.pondWaterBump.offset.x = (this.pondWaterBump.offset.x - dt * 0.04) % 1;
    }
    for (const r of this.pondRipples) {
      const f = (t * 0.35 + r.phase) % 1;
      r.mesh.scale.setScalar(0.6 + f * 3.8);
      r.mat.opacity = (1 - f) * 0.45;
    }
    const nearKoi = !p1Pos || ((p1Pos.x * p1Pos.x + (p1Pos.z - 11) * (p1Pos.z - 11)) <= 60 * 60);
    if (nearKoi) for (const k of this.koiFish) {
      const a = t * k.spd + k.ph;
      const x = Math.cos(a) * k.rX;
      const z = Math.sin(a) * k.rZ;
      const vx = -Math.sin(a) * k.rX * k.spd;
      const vz = Math.cos(a) * k.rZ * k.spd;
      k.group.position.set(x, k.y + Math.sin(t * 2.2 + k.ph) * 0.02, z);
      k.group.rotation.y = Math.atan2(vx, vz);
      k.tailPivot.rotation.y = Math.sin(t * 8.5 + k.ph) * 0.42;
    }

    const n = this.npc;
    n.body.position.y = Math.sin(t * 2.5) * 0.04;
    n.armL.rotation.x = Math.sin(t * 2.5) * 0.2;
    n.armR.rotation.x = n.talking ? -1.2 + Math.sin(t * 10) * 0.3 : -Math.sin(t * 2.5) * 0.2;
    n.mark.position.y = 3.2 + Math.sin(t * 4) * 0.1;
    if (game.player) {
      const pp = game.player.pos;
      const dx = pp.x - n.group.position.x;
      const dz = pp.z - n.group.position.z;
      if (dx * dx + dz * dz < 64) {
        const target = Math.atan2(dx, dz);
        let diff = target - n.group.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        n.group.rotation.y += diff * Math.min(1, dt * 5);
      }
    }
    this.npcHeadPos.set(n.group.position.x, 3.0 + n.body.position.y, n.group.position.z);

    // Angin penuntun (Guiding Wind) membawa daun maple ke arah utara (menuju 4 Dungeon!)
    const arr = this.bits.geometry.attributes.position.array;
    const count = Math.min(this.bitCount, this.bits.geometry.drawRange.count || this.bitCount);
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      const iy = ix + 1;
      const iz = ix + 2;
      arr[iz] -= this.bitSpeed[i] * dt * 1.4;
      arr[ix] += Math.sin(t * 1.4 + i) * dt * 0.8;
      arr[iy] -= dt * 0.45;
      if (arr[iy] < 0.2 || arr[iz] < -75) {
        arr[iy] = 8 + (i % 7);
        arr[iz] = 72 - (i % 20);
      }
    }
    this.bits.geometry.attributes.position.needsUpdate = true;

    this.monitor.update(dt, data);
    for (const pc of this.pcs) pc.update(dt, data, t);
  }

  getOpenWorldTargets() {
    this._dragonTargetsBuf.length = 0;
    if (this.openWorldDragons) {
      for (let i = 0; i < this.openWorldDragons.length; i++) {
        if (this.openWorldDragons[i].alive) this._dragonTargetsBuf.push(this.openWorldDragons[i]);
      }
    }
    return this._dragonTargetsBuf;
  }

  hasActiveDragonFight(exclude = null) {
    if (!this.openWorldDragons) return false;
    for (let i = 0; i < this.openWorldDragons.length; i++) {
      const dr = this.openWorldDragons[i];
      if (dr !== exclude && dr.alive && dr.engaged) return true;
    }
    return false;
  }

  disengageAllDragons() {
    if (!this.openWorldDragons) return;
    for (let i = 0; i < this.openWorldDragons.length; i++) {
      this.openWorldDragons[i].disengage(false);
    }
  }

  dispose(scene) {
    if (this.openWorldDragons) {
      for (let i = 0; i < this.openWorldDragons.length; i++) this.openWorldDragons[i].dispose();
      this.openWorldDragons.length = 0;
    }
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    this.monitor.dispose();
    for (const g of this.geoCache.values()) g.dispose();
    this.geoCache.clear();
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
