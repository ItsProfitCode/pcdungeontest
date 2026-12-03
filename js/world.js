// world.js — Open World luas bertema Ghost of Tsushima (Full HD 60 FPS, Portal Dungeon realistis, Spawn Shrine detail, Monitor bebas bug).
import * as THREE from 'three';
import {
  ROLES, ROLE_ORDER, STAGES, GENS, SLOTS, SLOT_NAMES, MAX_GEN, MAX_STAGE,
  componentName, computeCudaRate, computeTotalCudaRate,
  isStageUnlocked, isStageCleared, formatNum
} from './items.js';
import { buildWeapon, disposeTree } from './player.js';
import { PCBuildStation } from './pcbuild.js';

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
    this.lastSig = '';
    this.dirty = true;
  }

  _signature(data) {
    if (!data) return 'none';
    const r = computeTotalCudaRate(data);
    return `${data.role}|${data.activeGen}|${data.genUnlocked}|${Math.floor(data.cuda)}|${r.rate}|${r.totalParts}|${data.pending.length}|${data.cleared[data.activeGen]}`;
  }

  update(dt, data) {
    const sig = this._signature(data);
    if (this.dirty || sig !== this.lastSig) {
      this.lastSig = sig;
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
    this.bgColor = new THREE.Color(0xcfdcd4);
    this.fog = new THREE.Fog(0xd8ddd0, 96, 355);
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
    this.windsock = null;
    this.lighthouseBeam = null;
    this.islandShrineHolo = null;
    this.islandShrineClaimed = false;

    this._buildSkyAndLights();
    this._buildOpenWorldTerrain();
    this._buildOceanBehindMap();
    this._buildSpawnCourtyard();
    this._buildKoiPond();
    this._buildNorthernPagoda();
    this._buildHelipadAndSecondIsland();
    this._buildTsushimaNature();
    this._buildDungeonPortals();
    this._buildCyberPortal();
    this._buildPedestals();
    this._buildArmory();
    this._buildSkinKiosk();
    this._buildGenTerminal();
    this._buildNPC();
    this._buildSigns();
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
  }

  _makeMaterials() {
    const anis = this.game.renderer ? Math.min(8, this.game.renderer.capabilities.getMaxAnisotropy()) : 4;
    const setTex = (t, rx, ry) => { t.repeat.set(rx, ry); t.anisotropy = anis; return t; };

    const meadow = tsushimaMeadowTexture();
    setTex(meadow.map, 42, 27); setTex(meadow.bump, 42, 27);

    const path = stonePathTexture();
    setTex(path.map, 3, 3); setTex(path.bump, 3, 3);

    const pathUnit = stonePathTexture();
    setTex(pathUnit.map, 1, 1); setTex(pathUnit.bump, 1, 1);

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

    const ocean = oceanWaterTexture();
    setTex(ocean.map, 26, 14); setTex(ocean.bump, 26, 14);
    this.oceanMap = ocean.map;
    this.oceanBump = ocean.bump;

    const pondWater = pondWaterTexture();
    setTex(pondWater.map, 2, 2); setTex(pondWater.bump, 2, 2);
    this.pondWaterMap = pondWater.map;
    this.pondWaterBump = pondWater.bump;

    const pebble = koiPebbleTexture();
    setTex(pebble.map, 2.5, 2.5); setTex(pebble.bump, 2.5, 2.5);

    const bamCulm = bambooCulmTexture();
    setTex(bamCulm.map, 1, 3); setTex(bamCulm.bump, 1, 3);
    const bamLeafMap = bambooLeafTexture();
    bamLeafMap.anisotropy = anis;

    return {
      grass: new THREE.MeshStandardMaterial({ map: meadow.map, bumpMap: meadow.bump, bumpScale: 0.08, roughness: 0.88 }),
      road: new THREE.MeshStandardMaterial({ map: path.map, bumpMap: path.bump, bumpScale: 0.09, roughness: 0.72 }),
      roadTile: new THREE.MeshStandardMaterial({
        map: pathUnit.map,
        bumpMap: pathUnit.bump,
        bumpScale: 0.09,
        roughness: 0.72,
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
      water: new THREE.MeshStandardMaterial({ map: pondWater.map, bumpMap: pondWater.bump, bumpScale: 0.06, roughness: 0.08, metalness: 0.24, transparent: true, opacity: 0.78 }),
      ocean: new THREE.MeshStandardMaterial({ map: ocean.map, bumpMap: ocean.bump, bumpScale: 0.16, roughness: 0.14, metalness: 0.32 }),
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
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(280, 28, 18),
      new THREE.MeshBasicMaterial({ map: tsushimaSkyTexture(), side: THREE.BackSide, fog: false })
    );
    this.group.add(this.skyDome);

    const hemi = new THREE.HemisphereLight(0xffe9c2, 0x4a6b42, 1.0);
    this.group.add(hemi);

    // Shadow map 1024x1024 tajam & sangat ringan untuk 60 FPS stabil!
    const sun = new THREE.DirectionalLight(0xffe5b0, 1.75);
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
      const su = w / 3.4;
      const sv = d / 3.4;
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

    // Pegunungan jauh berkabut (seluruh kubah bukit hijau/bush bulat dihapus dan diganti Hutan Bambu lebat!)
    const mtnGeo = new THREE.ConeGeometry(1, 1, 9);
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0x4b6375, bumpMap: m.stone.bumpMap, bumpScale: 0.08, roughness: 0.94 });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.18;
      if (Math.sin(ang) < -0.18) continue; // Cakrawala utara terbuka ke lautan
      const dist = 185 + (i % 2) * 26;
      const mh = 54 + (i % 4) * 18;
      const pk = new THREE.Mesh(mtnGeo, mtnMat);
      pk.scale.set(36 + (i % 3) * 10, mh, 36 + (i % 3) * 10);
      pk.position.set(Math.cos(ang) * dist, mh * 0.45, Math.sin(ang) * dist);
      this.group.add(pk);
    }

    // Batas jelajah open world (utara terbelah di x = -3.4..+3.4 untuk akses Jembatan Laut menuju Pulau Menara!)
    this.addColliderBox(-87, 0, -51, -3.4, 12, -49.2);
    this.addColliderBox(3.4, 0, -51, 87, 12, -49.2);
    this.addColliderBox(-87, 0, 85, 87, 12, 87);
    this.addColliderBox(-87, 0, -52, -85, 12, 87);
    this.addColliderBox(85, 0, -52, 87, 12, 87);
  }

  _buildOceanBehindMap() {
    // LAUTAN LUAS DI BELAKANG MAP (Utara di balik Dungeon & Giant Monitor)
    const m = this.mats;

    // Permukaan lautan biru-pirus bergelombang (beranimasi halus di update())
    const oceanPlane = new THREE.Mesh(new THREE.PlaneGeometry(640, 320), m.ocean);
    oceanPlane.rotation.x = -Math.PI / 2;
    oceanPlane.position.set(0, -1.55, -206);
    oceanPlane.receiveShadow = true;
    this.group.add(oceanPlane);

    // Dasar laut dalam untuk kedalaman warna
    const deepBed = new THREE.Mesh(
      new THREE.PlaneGeometry(640, 320),
      new THREE.MeshBasicMaterial({ color: 0x072136 })
    );
    deepBed.rotation.x = -Math.PI / 2;
    deepBed.position.set(0, -3.2, -206);
    this.group.add(deepBed);

    // Buih ombak putih beranimasi yang menyapu tepi tebing pantai
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false
    });
    this.shoreFoam = new THREE.Mesh(new THREE.PlaneGeometry(360, 4.2), foamMat);
    this.shoreFoam.rotation.x = -Math.PI / 2;
    this.shoreFoam.position.set(0, -1.46, -55.4);
    this.group.add(this.shoreFoam);

    // Dinding tebing karang pantai memanjang di z = -52.2
    this.box(480, 3.2, 3.4, m.stone, 0, -1.55, -52.4, { cast: false });
    const rockGeo = new THREE.DodecahedronGeometry(2.2, 1);
    for (let i = -20; i <= 20; i++) {
      const rx = i * 6.4 + ((i * 7) % 3);
      const rz = -52.2 - (Math.abs(i) % 3) * 1.4;
      const rk = new THREE.Mesh(rockGeo, m.stone);
      rk.position.set(rx, -0.85 + (Math.abs(i) % 2) * 0.45, rz);
      rk.scale.set(1.5 + (Math.abs(i) % 3) * 0.45, 0.9 + (Math.abs(i) % 2) * 0.45, 1.3);
      rk.rotation.set(i * 0.3, i * 0.8, 0.2);
      this.group.add(rk);
    }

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

    // Karang raksasa (Sea Stacks) menjulang dari laut
    for (const [sx, sz, rx, ry, rz] of [
      [34, -84, 5.5, 9.0, 5.0],
      [44, -92, 3.6, 5.8, 3.4],
      [-58, -98, 6.2, 11.5, 5.5],
      [122, -120, 8.5, 14.0, 7.0],
      [-82, -124, 9.0, 13.0, 7.5]
    ]) {
      const stack = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 7), m.stone);
      stack.scale.set(rx, ry, rz);
      stack.position.set(sx, -1.8 + ry * 0.45, sz);
      this.group.add(stack);
      // Rumpun bambu pantai kecil di puncak karang (tanpa bola bush hijau!)
      const topY = -1.8 + ry * 0.85;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const bh = 3.2 + (k % 2) * 1.4;
        const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, bh, 6), m.bambooCulm);
        sb.position.set(sx + Math.cos(a) * 0.55, topY + bh * 0.45, sz + Math.sin(a) * 0.55);
        sb.rotation.set(Math.sin(a) * 0.12, a, Math.cos(a) * 0.12);
        this.group.add(sb);
      }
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
    // Collider lantai jembatan (menyatu mulus dari dermaga sampai pulau)
    this.addColliderBox(-3.3, -0.8, -85.5, 3.3, DECK_Y, -49.8);
    // Collider pagar samping jembatan agar pemain tidak jatuh ke laut
    this.addColliderBox(-3.8, 0, -85.2, -3.15, 3.8, -50.4);
    this.addColliderBox(3.15, 0, -85.2, 3.8, 3.8, -50.4);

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
    const grassPlateau = new THREE.Mesh(new THREE.CylinderGeometry(20.2, 20.8, 0.6, 24), m.grass);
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

    // Collider lantai pulau + batas tepi pulau (sisi selatan terbelah di x = -3.3..+3.3 untuk jembatan!)
    this.addColliderBox(-19.6, -1.2, -123.6, 19.6, DECK_Y, -84.2);
    this.addColliderBox(-20.4, 0, -124.2, -19.0, 4.0, -84.0);
    this.addColliderBox(19.0, 0, -124.2, 20.4, 4.0, -84.0);
    this.addColliderBox(-20.4, 0, -124.2, 20.4, 4.0, -122.8);
    this.addColliderBox(-20.4, 0, -85.2, -3.3, 4.0, -83.8);
    this.addColliderBox(3.3, 0, -85.2, 20.4, 4.0, -83.8);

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

    // 3. MENARA PAGODA 5 TINGKAT (center x = 0, z = -110.5, naik dari y = 0.25 sampai Rooftop y = 26.0!)
    const towerZ = -110.5;
    const ROOF_Y = 26.0;
    const tg = new THREE.Group();
    tg.position.set(0, 0, towerZ);
    this.group.add(tg);

    // Pondasi batu kokoh + 5 tingkat Pagoda Tsushima dengan jendela hangat bercahaya
    this.box(12.8, 1.8, 12.8, m.stone, 0, DECK_Y + 0.9, 0, { parent: tg, cast: false });
    for (let tier = 0; tier < 5; tier++) {
      const w = 11.2 - tier * 0.45;
      const ty = DECK_Y + 3.7 + tier * 4.55;
      this.box(w, 3.6, w, m.vermilion, 0, ty, 0, { parent: tg, cast: false });
      // Frame kayu gelap sudut tiap tingkat
      this.box(w + 0.22, 0.28, w + 0.22, m.darkWood, 0, ty - 1.7, 0, { parent: tg, cast: false });
      this.box(w + 0.22, 0.28, w + 0.22, m.gold, 0, ty + 1.7, 0, { parent: tg, cast: false });
      // Jendela shoji menyala di kiri, kanan, belakang
      this.box(w + 0.14, 1.2, 2.2, m.lantern, 0, ty, 0, { parent: tg, cast: false });
      this.box(2.2, 1.2, w + 0.14, m.lantern, 0, ty, 0, { parent: tg, cast: false });
      // Atap genteng bertingkat menjorok keluar (level 0..3)
      if (tier < 4) {
        const eave = new THREE.Mesh(new THREE.ConeGeometry(w * 0.95, 1.5, 4), m.darkRoof);
        eave.rotation.y = Math.PI / 4;
        eave.position.y = ty + 2.35;
        tg.add(eave);
      }
    }
    // Collider badan menara berhenti tepat di y = 24.8 (DI BAWAH lantai rooftop y = 26.0!)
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

    // Pelat lantai Rooftop tebal + pinggiran emas + karpet sky-blue ke Portal BINUS
    this.box(roofW, 1.2, roofD, m.stone, 0, ROOF_Y - 0.6, roofCenterZ, { cast: false });
    this.box(roofW - 0.8, 0.12, roofD - 0.8, m.road, 0, ROOF_Y - 0.04, roofCenterZ, { cast: false });
    this.box(roofW + 0.4, 0.24, roofD + 0.4, m.vermilion, 0, ROOF_Y - 0.22, roofCenterZ, { cast: false });
    this.box(3.4, 0.05, 11.2, cyanGlow, 0, ROOF_Y + 0.02, -109.5, { cast: false });

    // Collider lantai Rooftop + 4 pagar pengaman sekeliling (pemain aman & tidak bisa jatuh!)
    this.addColliderBox(roofMinX - 0.2, ROOF_Y - 1.2, roofMinZ - 0.2, roofMaxX + 0.2, ROOF_Y, roofMaxZ + 0.2);
    this.addColliderBox(roofMinX - 0.6, ROOF_Y, roofMinZ - 0.4, roofMinX + 0.3, ROOF_Y + 3.2, roofMaxZ + 0.4);
    this.addColliderBox(roofMaxX - 0.3, ROOF_Y, roofMinZ - 0.4, roofMaxX + 0.6, ROOF_Y + 3.2, roofMaxZ + 0.4);
    this.addColliderBox(roofMinX - 0.6, ROOF_Y, roofMinZ - 0.5, roofMaxX + 0.6, ROOF_Y + 3.2, roofMinZ + 0.4);
    this.addColliderBox(roofMinX - 0.6, ROOF_Y, roofMaxZ - 0.4, roofMaxX + 0.6, ROOF_Y + 3.2, roofMaxZ + 0.5);

    // Pagar pengaman visual merah-emas + 4 lentera sudut Rooftop
    this.box(roofW, 0.14, 0.18, m.vermilion, 0, ROOF_Y + 1.12, roofMinZ + 0.15, { cast: false });
    this.box(roofW, 0.14, 0.18, m.vermilion, 0, ROOF_Y + 1.12, roofMaxZ - 0.15, { cast: false });
    this.box(0.18, 0.14, roofD, m.vermilion, roofMinX + 0.15, ROOF_Y + 1.12, roofCenterZ, { cast: false });
    this.box(0.18, 0.14, roofD, m.vermilion, roofMaxX - 0.15, ROOF_Y + 1.12, roofCenterZ, { cast: false });
    for (let rx = -9; rx <= 9; rx += 3) {
      this.box(0.2, 1.24, 0.2, m.vermilion, rx, ROOF_Y + 0.62, roofMinZ + 0.15, { cast: false });
      this.box(0.2, 1.24, 0.2, m.vermilion, rx, ROOF_Y + 0.62, roofMaxZ - 0.15, { cast: false });
    }
    for (let rz = -119; rz <= -101; rz += 3) {
      this.box(0.2, 1.24, 0.2, m.vermilion, roofMinX + 0.15, ROOF_Y + 0.62, rz, { cast: false });
      this.box(0.2, 1.24, 0.2, m.vermilion, roofMaxX - 0.15, ROOF_Y + 0.62, rz, { cast: false });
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

    // 6. PORTAL BARU DI ROOFTOP: PORTAL GEDUNG BINUS UNIVERSITY!
    const bpZ = -115.2;
    const bpG = new THREE.Group();
    bpG.position.set(0, ROOF_Y, bpZ);
    this.group.add(bpG);

    const binusBlueMat = new THREE.MeshStandardMaterial({
      color: 0x0090da,
      emissive: 0x0080cc,
      emissiveIntensity: 1.35,
      roughness: 0.18
    });
    const binusOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xf5a623,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.2,
      roughness: 0.2
    });

    const bPad = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.36, 6), m.dark);
    bPad.position.y = 0.18;
    bpG.add(bPad);
    const bPadRing = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.1, 8, 6), binusBlueMat);
    bPadRing.rotation.x = Math.PI / 2;
    bPadRing.position.y = 0.38;
    bpG.add(bPadRing);

    for (const sx of [-2.85, 2.85]) {
      this.box(0.55, 6.2, 0.72, m.dark, sx, 3.1, 0, { parent: bpG, cast: false });
      this.box(0.16, 5.7, 0.8, binusBlueMat, sx, 3.1, 0, { parent: bpG, cast: false });
      this.box(0.68, 0.26, 0.86, binusOrangeMat, sx, 6.25, 0, { parent: bpG, cast: false });
    }
    this.box(6.5, 0.56, 0.9, m.dark, 0, 6.35, 0, { parent: bpG, cast: false });
    this.box(6.0, 0.16, 0.96, binusOrangeMat, 0, 6.66, 0, { parent: bpG, cast: false });

    const bRingA = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.14, 10, 40), binusBlueMat);
    bRingA.position.y = 3.25;
    bpG.add(bRingA);
    const bRingB = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.09, 10, 40), binusOrangeMat);
    bRingB.position.y = 3.25;
    bpG.add(bRingB);
    const bDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.94, 32),
      new THREE.MeshBasicMaterial({ map: portalSwirlTexture('#0090da'), transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
    );
    bDisc.position.y = 3.25;
    bpG.add(bDisc);

    const binusSign = makeLabelSprite(
      ['PORTAL ROOFTOP', 'GEDUNG BINUS UNIVERSITY', 'Kampus BINUS + Stand HIMTI'],
      { accent: '#0090da', titleColor: '#0077b6', lineHeight: 0.48 }
    );
    binusSign.position.set(0, 7.95, 0);
    bpG.add(binusSign);

    this.binusPortal = { ringA: bRingA, ringB: bRingB, disc: bDisc };
    this.interactables.push({
      id: 'rooftop-binus-portal',
      pos: new THREE.Vector3(0, ROOF_Y, bpZ + 2.4),
      radius: 4.2,
      label: () => '[E] Masuk Portal Rooftop: GEDUNG BINUS UNIVERSITY',
      action: () => this.game.enterBinusMap()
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
    this.heliHubLabel.position.set(hubPad.x, 5.8, hubPad.z);
    this.group.add(this.heliHubLabel);

    this.interactables.push({
      id: 'heli-pad-hub',
      pos: new THREE.Vector3(hubPad.x, DECK_Y, hubPad.z + 4.4),
      radius: 5.4,
      label: () => {
        if (!this.heliUnlocked) return 'Helikopter Terkunci — Selesaikan Dungeon Portal Stage 1 (Memory Lane) dulu!';
        if (this.heli && this.heli.flying) return 'Helikopter sedang terbang...';
        return '[E] Naik Helikopter ke Pulau 2 (Pulau Mercusuar)';
      },
      action: () => this.startHeliFlight(true)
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
    const grassTop = new THREE.Mesh(new THREE.CylinderGeometry(22.8, 23.4, 0.6, 28), m.grass);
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

    // Collider lantai walkable Pulau 2 + pagar batas aman keliling pulau agar tidak jatuh ke laut!
    this.addColliderBox(islX - 22.2, -1.2, islZ - 22.2, islX + 22.2, DECK_Y, islZ + 22.2);
    this.addColliderBox(islX - 23.0, 0, islZ - 23.0, islX - 21.8, 4.5, islZ + 23.0);
    this.addColliderBox(islX + 21.8, 0, islZ - 23.0, islX + 23.0, 4.5, islZ + 23.0);
    this.addColliderBox(islX - 23.0, 0, islZ - 23.0, islX + 23.0, 4.5, islZ - 21.8);
    this.addColliderBox(islX - 23.0, 0, islZ + 21.8, islX + 23.0, 4.5, islZ + 23.0);

    // Helipad B di sisi barat Pulau 2 (x = 64, z = -102)
    const islPad = new THREE.Vector3(64, DECK_Y, -102);
    const padBRingMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.15, roughness: 0.25 });
    this._buildHelipadPlatform(islPad.x, islPad.z, padMat, padBRingMat, DECK_Y);

    const padBLabel = makeLabelSprite(
      ['HELIPAD PULAU MERCUSUAR', 'Pulau Rahasia #2', '[E] Terbang Kembali ke Binusian Lab'],
      { accent: '#22c55e', titleColor: '#15803d', lineHeight: 0.4 }
    );
    padBLabel.position.set(islPad.x, 5.8, islPad.z);
    this.group.add(padBLabel);

    this.interactables.push({
      id: 'heli-pad-island2',
      pos: new THREE.Vector3(islPad.x, DECK_Y, islPad.z + 4.4),
      radius: 5.4,
      label: () => (this.heli && this.heli.flying ? 'Helikopter sedang terbang...' : '[E] Naik Helikopter Kembali ke Binusian Lab'),
      action: () => this.startHeliFlight(false)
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
    const chestCoords = [[83, -93], [72, -119], [91, -104]];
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

    // Rumpun bambu & lentera batu menghiasi Pulau 2
    const bCulm = new THREE.CylinderGeometry(0.085, 0.125, 1, 8);
    const bLeaf = new THREE.PlaneGeometry(2.8, 2.4);
    for (const [tx, tz] of [[63, -118], [92, -98], [67, -89], [80, -121]]) {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + tx * 0.15;
        const r = k === 0 ? 0 : 0.7 + (k % 3) * 0.45;
        const bx = tx + Math.cos(a) * r;
        const bz = tz + Math.sin(a) * r;
        const h = 7.2 + (k % 4) * 1.5;
        const st = new THREE.Mesh(bCulm, m.bambooCulm);
        st.scale.set(1, h, 1);
        st.position.set(bx, DECK_Y + h * 0.5, bz);
        st.rotation.set(((k % 3) - 1) * 0.04, a, (((k + 1) % 3) - 1) * 0.04);
        this.group.add(st);
        if (k % 2 === 0) {
          for (const ry of [a, a + Math.PI * 0.5]) {
            const lf = new THREE.Mesh(bLeaf, m.bambooLeaf);
            lf.position.set(bx, DECK_Y + h * 0.88, bz);
            lf.rotation.set(0.18, ry, 0);
            this.group.add(lf);
          }
        }
      }
      this.addColliderBox(tx - 1.0, DECK_Y, tz - 1.0, tx + 1.0, DECK_Y + 6, tz + 1.0);
    }
    this._buildStoneLantern(70, -104);
    this._buildStoneLantern(81, -109);
    this._buildStoneLantern(78, -96);

    // 3. HELIKOPTER 3D YANG BISA DITERBANGKAN ANTARA HELIPAD HUB <-> PULAU 2!
    const hMesh = this._buildHelicopterMesh();
    hMesh.group.position.copy(hubPad);
    hMesh.group.rotation.y = Math.PI * 0.78; // Menghadap ke Pulau Mercusuar di Timur-Utara
    this.group.add(hMesh.group);

    this.heli = {
      group: hMesh.group,
      mainRotor: hMesh.mainRotor,
      tailRotor: hMesh.tailRotor,
      blurMat: hMesh.blurMat,
      hubPos: hubPad.clone(),
      islandPos: islPad.clone(),
      fromPos: hubPad.clone(),
      toPos: islPad.clone(),
      flying: false,
      toIsland: true,
      atIsland: false,
      t: 0,
      dur: 4.6,
      rotorSpeed: 0
    };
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
          ? ['HELIPAD BINUSIAN LAB', 'TERBUKA \u2713 \u2022 Helikopter Siap!', '[E] Terbang ke Pulau Mercusuar']
          : ['HELIPAD BINUSIAN LAB', 'TERKUNCI', 'Selesaikan Portal Stage 1 dulu!'],
        {
          accent: unlocked ? '#22c55e' : '#e11d48',
          titleColor: unlocked ? '#15803d' : '#e11d48',
          lineHeight: 0.42
        }
      );
    }
  }

  startHeliFlight(toIsland) {
    if (!this.heli || this.heli.flying) return;
    if (toIsland && !this.heliUnlocked) {
      if (this.game && this.game.audio) this.game.audio.error();
      if (this.game && this.game.ui) {
        this.game.ui.toast('Helikopter terkunci! Selesaikan Dungeon Portal Stage 1 (Memory Lane) dulu!', 3200);
      }
      return;
    }
    const h = this.heli;
    h.toIsland = !!toIsland;
    h.fromPos.copy(toIsland ? h.hubPos : h.islandPos);
    h.toPos.copy(toIsland ? h.islandPos : h.hubPos);
    h.group.position.copy(h.fromPos);
    h.flying = true;
    h.t = 0;

    if (this.game && this.game.player) {
      this.game.player.root.visible = false;
      this.game.player.blob.visible = false;
      this.game.player.vel.set(0, 0, 0);
    }
    if (this.game && this.game.coop && this.game.coop.active && this.game.player2) {
      this.game.player2.root.visible = false;
      this.game.player2.blob.visible = false;
      this.game.player2.vel.set(0, 0, 0);
    }
    if (this.game && this.game.audio && this.game.audio.heliFlight) this.game.audio.heliFlight();
    if (this.game && this.game.ui) {
      this.game.ui.toast(
        toIsland
          ? 'Helikopter lepas landas menuju Pulau Mercusuar (Pulau 2)...'
          : 'Helikopter lepas landas kembali ke Binusian Lab...',
        3200
      );
    }
  }

  isHeliRiding() {
    return !!(this.heli && this.heli.flying);
  }

  resetHeli() {
    if (!this.heli) return;
    this.heli.flying = false;
    this.heli.atIsland = false;
    this.heli.t = 0;
    this.heli.group.position.copy(this.heli.hubPos);
    this.heli.group.rotation.set(0, Math.PI * 0.78, 0);
  }

  _buildTsushimaNature() {
    // HUTAN BAMBU ARASHIYAMA / TSUSHIMA (menggantikan seluruh pohon berdaun bulat & bush besar!)
    const m = this.mats;
    const dummy = new THREE.Object3D();

    const stalkList = []; // [x, z, radiusScale, height, leanX, leanZ, colorIdx]
    const leafList = [];  // [x, y, z, scale, rotY, tiltX, colorIdx]

    const addBambooStalk = (bx, bz, h, rSc, leanX, leanZ, cIdx, withLeaves = true) => {
      stalkList.push([bx, bz, rSc, h, leanX, leanZ, cIdx]);
      if (!withLeaves) return;
      // Rumpun daun bambu tipis menyebar di bagian atas batang (2 kartu menyilang = 3D alami, ringan 60 FPS!)
      const topX = bx + Math.sin(leanZ) * h * 0.42;
      const topZ = bz + Math.sin(leanX) * h * 0.42;
      const baseRot = (bx * 0.7 + bz * 1.1) % (Math.PI * 2);
      // Kanopi puncak
      leafList.push([topX, h * 0.94, topZ, 1.05 + (cIdx % 3) * 0.16, baseRot, 0.22, cIdx]);
      leafList.push([topX, h * 0.94, topZ, 1.05 + (cIdx % 3) * 0.16, baseRot + Math.PI * 0.5, -0.18, cIdx]);
      // Ranting daun menengah di 68% tinggi batang
      if (h > 8.5) {
        const midX = bx + Math.sin(leanZ) * h * 0.25;
        const midZ = bz + Math.sin(leanX) * h * 0.25;
        leafList.push([midX, h * 0.68, midZ, 0.85, baseRot + 0.8, 0.28, (cIdx + 1) % 4]);
      }
    };

    // 1. Rumpun Hutan Bambu Utama (menggantikan 42 pohon daun besar + memperluas hutan sekeliling map!)
    let groveCount = 0;
    for (let i = 0; i < 150 && groveCount < 64; i++) {
      const ang = i * 2.39996;
      const dist = 20 + (i % 13) * 4.8;
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      if (Math.abs(gx) > 79 || gz > 79 || gz < -46) continue;
      if (isClearZone(gx, gz)) continue;

      const culmsInGrove = 6 + (i % 4);
      for (let k = 0; k < culmsInGrove; k++) {
        const ka = k * 1.85 + i * 0.7;
        const kr = k === 0 ? 0.15 : 0.65 + (k % 4) * 0.62;
        const bx = gx + Math.cos(ka) * kr;
        const bz = gz + Math.sin(ka) * kr;
        if (Math.abs(bx) > 81 || bz > 81 || bz < -46 || isClearZone(bx, bz)) continue;
        const h = 8.4 + ((i + k * 3) % 7) * 1.1;
        const rSc = 0.85 + ((i + k) % 4) * 0.14;
        const lx = (((i + k) % 5) - 2) * 0.028;
        const lz = (((i * 2 + k) % 5) - 2) * 0.028;
        addBambooStalk(bx, bz, h, rSc, lx, lz, (i + k) % 4, k % 2 === 0);
      }
      // Collider halus di pusat rumpun agar hutan tetap lega dijelajahi
      this.addColliderBox(gx - 0.9, 0, gz - 0.9, gx + 0.9, 5.5, gz + 0.9);
      groveCount++;
    }

    // 2. Bambu Muda & Tunas Bambu Ramping (menggantikan 125 semak bulat/bush di seluruh map!)
    let sproutCount = 0;
    for (let i = 0; i < 320 && sproutCount < 165; i++) {
      const ang = i * 1.91 + 0.5;
      const dist = 16 + (i % 15) * 4.5;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      if (Math.abs(bx) > 80 || bz > 80 || bz < -46) continue;
      if (isClearZone(bx, bz)) continue;

      // Tiap bekas spot semak menjadi 2 batang bambu ramping tinggi/sedang!
      const h1 = 5.2 + (i % 6) * 1.35;
      const lx = ((i % 5) - 2) * 0.036;
      const lz = (((i + 2) % 5) - 2) * 0.036;
      addBambooStalk(bx, bz, h1, 0.72 + (i % 3) * 0.12, lx, lz, i % 4, i % 2 === 0);
      if (i % 2 === 0) {
        const bx2 = bx + Math.cos(i) * 0.55;
        const bz2 = bz + Math.sin(i) * 0.55;
        if (!isClearZone(bx2, bz2)) {
          addBambooStalk(bx2, bz2, h1 * 0.68, 0.58, -lx * 1.2, lz * 0.9, (i + 2) % 4, false);
        }
      }
      sproutCount++;
    }

    // 3. Rimba Bambu Raksasa di pinggiran barat, timur, & selatan untuk nuansa Hutan Bambu lebat!
    const deepGroves = [[-44, -20], [-48, 22], [44, -22], [62, 26], [-38, 44], [56, 54], [-58, 0], [58, 0], [0, 56]];
    for (let gIdx = 0; gIdx < deepGroves.length; gIdx++) {
      const [gx, gz] = deepGroves[gIdx];
      for (let k = 0; k < 18; k++) {
        const ka = k * 1.7 + gIdx;
        const kr = 1.1 + (k % 5) * 1.25;
        const bx = gx + Math.cos(ka) * kr;
        const bz = gz + Math.sin(ka) * kr;
        if (Math.abs(bx) > 82 || bz > 82 || bz < -46 || isClearZone(bx, bz)) continue;
        const h = 10.5 + (k % 5) * 1.35;
        addBambooStalk(bx, bz, h, 0.95 + (k % 3) * 0.15, ((k % 5) - 2) * 0.024, (((k + 1) % 5) - 2) * 0.024, (gIdx + k) % 4, k % 2 === 0);
      }
    }

    // 4. Dinding Hutan Bambu Lebat mengelilingi batas barat, timur, & selatan map (menggantikan seluruh kubah bukit/bush luar!)
    for (let ring = 0; ring < 3; ring++) {
      const offset = 86 + ring * 11;
      // Sisi Barat (x = -86..-108) dan Sisi Timur (x = +86..+108)
      for (const side of [-1, 1]) {
        for (let z = -44; z <= 96; z += 4.6) {
          const jx = side * (offset + ((Math.abs(z * 7 + ring * 13)) % 5));
          const jz = z + ((Math.abs(z * 3 + ring * 5)) % 3) - 1.5;
          const h = 14.0 + ((Math.abs(Math.round(z)) + ring * 3) % 8) * 1.35;
          addBambooStalk(jx, jz, h, 1.1 + (ring * 0.14), ((ring % 3) - 1) * 0.02, side * 0.022, (Math.abs(Math.round(z)) + ring) % 4, (Math.round(z) + ring) % 2 === 0);
        }
      }
      // Sisi Selatan (z = 86..108, memanjang dari barat ke timur)
      for (let x = -96; x <= 96; x += 4.6) {
        const jx = x + ((Math.abs(x * 5 + ring * 7)) % 3) - 1.5;
        const jz = offset + ((Math.abs(x * 7 + ring * 11)) % 5);
        const h = 14.5 + ((Math.abs(Math.round(x)) + ring * 2) % 8) * 1.35;
        addBambooStalk(jx, jz, h, 1.12 + (ring * 0.14), 0.02, ((ring % 3) - 1) * 0.022, (Math.abs(Math.round(x)) + ring) % 4, (Math.round(x) + ring) % 2 === 0);
      }
    }

    // Render seluruh batang bambu beruas dalam 1 InstancedMesh (60 FPS super ringan!)
    const culmGeo = new THREE.CylinderGeometry(0.085, 0.125, 1, 8);
    const stalkCols = [
      new THREE.Color(0xffffff), // Hijau giok cerah
      new THREE.Color(0xdcf5b0), // Hijau muda terkena matahari
      new THREE.Color(0xbce08e), // Hijau zaitun alami
      new THREE.Color(0xeaf2a6)  // Bambu keemasan tua
    ];
    const stalkInst = new THREE.InstancedMesh(culmGeo, m.bambooCulm, stalkList.length);
    stalkList.forEach(([bx, bz, rSc, h, lx, lz, ci], idx) => {
      dummy.position.set(bx, h * 0.5, bz);
      dummy.scale.set(rSc, h, rSc);
      dummy.rotation.set(lx, idx * 0.7, lz);
      dummy.updateMatrix();
      stalkInst.setMatrixAt(idx, dummy.matrix);
      stalkInst.setColorAt(idx, stalkCols[ci % stalkCols.length]);
    });
    stalkInst.instanceMatrix.needsUpdate = true;
    if (stalkInst.instanceColor) stalkInst.instanceColor.needsUpdate = true;
    this.group.add(stalkInst);

    // Render seluruh rumpun daun bambu tipis lancip di atas batang dalam 1 InstancedMesh!
    const leafGeo = new THREE.PlaneGeometry(3.1, 2.7);
    const leafCols = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xdbf7a8),
      new THREE.Color(0xbbe084),
      new THREE.Color(0xf2f09b)
    ];
    const leafInst = new THREE.InstancedMesh(leafGeo, m.bambooLeaf, leafList.length);
    leafList.forEach(([lx, ly, lz, sc, ry, tx, ci], idx) => {
      dummy.position.set(lx, ly, lz);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(tx, ry, 0);
      dummy.updateMatrix();
      leafInst.setMatrixAt(idx, dummy.matrix);
      leafInst.setColorAt(idx, leafCols[ci % leafCols.length]);
    });
    leafInst.instanceMatrix.needsUpdate = true;
    if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
    this.group.add(leafInst);
  }

  _buildDungeonPortals() {
    // 6 Gerbang Goa Dungeon Batu Realistis + Torii Kuil & Lentera Batu!
    const m = this.mats;
    this.portals = [];
    const rockGeo = new THREE.DodecahedronGeometry(1.4, 1);

    for (let s = 1; s <= MAX_STAGE; s++) {
      const st = STAGES[s];
      const px = PORTAL_X[s - 1];
      const pz = PORTAL_Z;
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      this.group.add(g);

      // Tangga batu bertingkat menuju mulut goa dungeon
      this.box(6.4, 0.22, 2.8, m.stone, 0, 0.11, 1.5, { parent: g, cast: false });
      this.box(5.6, 0.22, 1.8, m.stone, 0, 0.33, 0.8, { parent: g, cast: false });

      // Dinding batu tebal + pilar lengkung mulut goa dungeon
      this.box(1.5, 5.2, 3.6, m.stone, -2.7, 2.6, -1.2, { parent: g, cast: true });
      this.box(1.5, 5.2, 3.6, m.stone, 2.7, 2.6, -1.2, { parent: g, cast: true });
      this.box(7.2, 1.6, 3.8, m.stone, 0, 5.5, -1.2, { parent: g, cast: true });
      // Lorong goa gelap di bagian dalam agar terasa dalam & realistis
      this.box(4.2, 4.6, 0.3, m.caveDark, 0, 2.5, -2.6, { parent: g, cast: false });
      this.addColliderBox(px - 3.5, 0, pz - 3.0, px - 1.9, 5.6, pz + 0.6);
      this.addColliderBox(px + 1.9, 0, pz - 3.0, px + 3.5, 5.6, pz + 0.6);
      this.addColliderBox(px - 3.5, 0, pz - 3.0, px + 3.5, 5.6, pz - 2.2);

      // Bongkahan batu tebing alami di sisi & atap mulut dungeon
      for (const [rx, ry, rz, sx, sy, sz] of [
        [-3.5, 1.2, -0.5, 1.2, 1.1, 1.3], [3.5, 1.2, -0.5, 1.2, 1.1, 1.3],
        [-2.8, 5.6, -0.8, 1.4, 0.9, 1.4], [2.8, 5.6, -0.8, 1.4, 0.9, 1.4],
        [0, 6.4, -1.2, 2.4, 0.85, 1.5]
      ]) {
        const rk = new THREE.Mesh(rockGeo, m.stone);
        rk.position.set(rx, ry, rz);
        rk.scale.set(sx, sy, sz);
        rk.rotation.set(rx * 0.4, ry, rz);
        g.add(rk);
      }

      // Bingkai Torii kuil kuno membingkai pintu masuk dungeon
      this.box(0.32, 4.9, 0.32, m.vermilion, -2.15, 2.45, 0.45, { parent: g, cast: false });
      this.box(0.32, 4.9, 0.32, m.vermilion, 2.15, 2.45, 0.45, { parent: g, cast: false });
      this.box(6.0, 0.34, 0.55, m.vermilion, 0, 5.0, 0.45, { parent: g, cast: false });
      this.box(6.6, 0.3, 0.7, m.darkRoof, 0, 5.3, 0.45, { parent: g, cast: false });

      // Lentera batu pengapit kanan & kiri pintu dungeon
      this._buildStoneLantern(px - 3.6, pz + 1.8);
      this._buildStoneLantern(px + 3.6, pz + 1.8);

      // Kabut portal energi redup di dalam lorong batu
      const innerMat = new THREE.MeshStandardMaterial({ color: st.color, emissive: st.color, emissiveIntensity: 0.95 });
      const ringInner = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.09, 10, 36), innerMat);
      ringInner.position.set(0, 2.55, -0.7);
      g.add(ringInner);
      const discMat = new THREE.MeshBasicMaterial({ map: portalSwirlTexture(st.css), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.75, 32), discMat);
      disc.position.set(0, 2.55, -0.75);
      g.add(disc);

      // Jeruji besi dungeon (terlihat saat stage terkunci)
      const bars = new THREE.Group();
      for (let b = -1.4; b <= 1.45; b += 0.56) {
        this.box(0.08, 4.2, 0.08, m.dark, b, 2.4, -0.1, { parent: bars, cast: false });
      }
      this.box(3.8, 0.12, 0.1, m.dark, 0, 2.5, -0.1, { parent: bars, cast: false });
      g.add(bars);

      const label = makeLabelSprite([`STAGE ${s}`, st.name], { accent: st.css, titleColor: st.css, lineHeight: 0.48 });
      label.position.set(0, 7.6, 0.4);
      g.add(label);
      const lockMat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false });
      const lock = new THREE.Sprite(lockMat);
      lock.position.set(0, 2.7, 0.5);
      lock.scale.set(2.5, 2.5 * 300 / 512, 1);
      g.add(lock);

      this.portals.push({ s, group: g, ringInner, disc, discMat, innerMat, bars, label, lock, unlocked: null, lockText: '' });
      this.interactables.push({
        id: 'portal' + s,
        pos: new THREE.Vector3(px, 0, pz + 2.0),
        radius: 3.6,
        label: () => {
          const data = this.game.data;
          if (!isStageUnlocked(data, s)) return `Terkunci: selesaikan Stage ${s - 1} (Gen ${data.activeGen}) dulu`;
          return `[E] Masuk Dungeon Stage ${s}: ${st.name} (Gen ${data.activeGen})`;
        },
        action: () => this.game.enterStage(s)
      });
    }
  }

  _refreshPortals(data) {
    for (const p of this.portals) {
      const unlocked = isStageUnlocked(data, p.s);
      const cleared = isStageCleared(data, p.s);
      const st = STAGES[p.s];
      const status = cleared ? 'SELESAI \u2713' : unlocked ? `Gen ${data.activeGen} \u2022 TERBUKA` : 'TERKUNCI';
      setLabelSprite(p.label, [`STAGE ${p.s}`, st.name, status], {
        accent: unlocked ? st.css : '#7a7a78',
        titleColor: unlocked ? st.css : '#7a7a78',
        lineHeight: 0.48
      });
      if (p.unlocked !== unlocked) {
        p.unlocked = unlocked;
        p.innerMat.color.setHex(unlocked ? st.color : 0x555555);
        p.innerMat.emissive.setHex(unlocked ? st.color : 0x000000);
        p.discMat.opacity = unlocked ? 0.85 : 0.25;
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
    // 3 Special World Portals dengan variasi map ekstrem: Cyberpunk, Frostbyte Glacier (Es), & Magma Volcano!
    const m = this.mats;
    this.specialPortals = [];
    const specs = [
      {
        id: 'cyber', px: -14.5, pz: 23.5, ry: Math.PI,
        c1: 0x00f0ff, c2: 0xff00aa, css: '#00f0ff', titleCss: '#00a8c6',
        lines: ['SPECIAL PORTAL 1', 'NEO CYBER CITY 2099', 'Kota Neon + Cyber Raid'],
        prompt: '[E] Masuk Special Portal: NEO CYBER CITY 2099 (Cyberpunk)'
      },
      {
        id: 'frost', px: -30.0, pz: 26.5, ry: Math.PI - 0.35,
        c1: 0x38e8ff, c2: 0x8b5cf6, css: '#38e8ff', titleCss: '#0284c7',
        lines: ['SPECIAL PORTAL 2', 'FROSTBYTE GLACIER', 'Dunia Salju Aurora + Blizzard Raid'],
        prompt: '[E] Masuk Special Portal: FROSTBYTE GLACIER (Dunia Salju & Es)'
      },
      {
        id: 'volcano', px: 30.0, pz: 26.5, ry: Math.PI + 0.35,
        c1: 0xff5a12, c2: 0xffd23f, css: '#ff6a1a', titleCss: '#dc2626',
        lines: ['SPECIAL PORTAL 3', 'MAGMA VOLCANO FORGE', 'Sungai Lava + Inferno Raid'],
        prompt: '[E] Masuk Special Portal: MAGMA VOLCANO FORGE (Gunung Berapi)'
      },
      {
        id: 'f1', px: 0, pz: 35.0, ry: Math.PI,
        c1: 0xdc0000, c2: 0x00d2be, css: '#dc0000', titleCss: '#dc0000',
        lines: ['SPECIAL PORTAL 4', 'F1 GRAND PRIX MUSEUM', '6 Tim F1 + Temple Run Tabrak Pac-Man'],
        prompt: '[E] Masuk Special Portal: F1 GRAND PRIX MUSEUM (Mobil F1 + Temple Run)'
      }
    ];

    for (const sp of specs) {
      const g = new THREE.Group();
      g.position.set(sp.px, 0, sp.pz);
      g.rotation.y = sp.ry;
      this.group.add(g);

      const matA = new THREE.MeshStandardMaterial({ color: sp.c1, emissive: sp.c1, emissiveIntensity: 1.2, roughness: 0.2 });
      const matB = new THREE.MeshStandardMaterial({ color: sp.c2, emissive: sp.c2, emissiveIntensity: 1.15, roughness: 0.2 });

      const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.36, 6), m.dark);
      pad.position.y = 0.18;
      pad.receiveShadow = true;
      g.add(pad);
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(3.35, 0.09, 8, 6), matA);
      padRing.rotation.x = Math.PI / 2;
      padRing.position.y = 0.36;
      g.add(padRing);

      // Pilar unik tiap tema (kristal es untuk frost, batu vulkanik untuk volcano, krom neon untuk cyber)
      if (sp.id === 'frost') {
        for (const sx of [-2.6, 2.6]) {
          const spire = new THREE.Mesh(new THREE.ConeGeometry(0.55, 5.6, 6), matA);
          spire.position.set(sx, 2.8, 0);
          g.add(spire);
        }
      } else if (sp.id === 'volcano') {
        for (const sx of [-2.6, 2.6]) {
          this.box(0.65, 5.2, 0.65, m.dark, sx, 2.6, 0, { parent: g, cast: true });
          const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), matA);
          orb.position.set(sx, 5.6, 0);
          g.add(orb);
        }
      } else {
        this.box(0.45, 5.2, 0.55, m.dark, -2.6, 2.6, 0, { parent: g, cast: true });
        this.box(0.45, 5.2, 0.55, m.dark, 2.6, 2.6, 0, { parent: g, cast: true });
        this.box(0.14, 4.8, 0.62, matA, -2.6, 2.6, 0, { parent: g, cast: false });
        this.box(0.14, 4.8, 0.62, matB, 2.6, 2.6, 0, { parent: g, cast: false });
      }
      this.addColliderBox(sp.px - 3.0, 0, sp.pz - 0.6, sp.px - 2.1, 5.2, sp.pz + 0.6);
      this.addColliderBox(sp.px + 2.1, 0, sp.pz - 0.6, sp.px + 3.0, 5.2, sp.pz + 0.6);

      const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.15, 12, 40), matA);
      ringA.position.y = 2.9;
      g.add(ringA);
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.1, 10, 36), matB);
      ringB.position.y = 2.9;
      g.add(ringB);
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(1.85, 32),
        new THREE.MeshBasicMaterial({ map: portalSwirlTexture(sp.css), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
      );
      disc.position.y = 2.9;
      g.add(disc);

      const lbl = makeLabelSprite(sp.lines, { accent: sp.css, titleColor: sp.titleCss, lineHeight: 0.42 });
      lbl.position.set(0, 6.2, 0);
      g.add(lbl);

      this.specialPortals.push({ id: sp.id, ringA, ringB, disc });
      this.interactables.push({
        id: 'special-portal-' + sp.id,
        pos: new THREE.Vector3(sp.px, 0, sp.pz - 2.2),
        radius: 3.9,
        label: () => sp.prompt,
        action: () => (sp.id === 'f1' ? this.game.enterF1Museum() : this.game.enterCyberMap(sp.id))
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
      ['KATALOG SKIN', 'R.E.P.O. \u2022 NARUTO \u2022 X-MEN', '[E] / [K] Tukar Kristal Skin'],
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
    let best = null;
    let bd = Infinity;
    for (const it of this.interactables) {
      if (Math.abs(p.y - it.pos.y) > 4.2) continue;
      const lbl = it.label ? it.label() : '';
      if (!lbl) continue;
      const dx = p.x - it.pos.x;
      const dz = p.z - it.pos.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < it.radius && d < bd) { bd = d; best = it; }
    }
    return best;
  }

  update(dt, game) {
    this.time += dt;
    const t = this.time;
    const data = game.data;
    this.mats.led.emissiveIntensity = 0.8 + 0.4 * Math.sin(t * 2.4);
    if (this.skyDome) this.skyDome.rotation.y += dt * 0.005;

    for (const p of this.portals) {
      const on = p.unlocked;
      p.ringInner.rotation.z -= dt * (on ? 1.4 : 0.15);
      p.disc.rotation.z -= dt * (on ? 1.8 : 0.2);
      if (on) p.innerMat.emissiveIntensity = 0.75 + 0.4 * Math.sin(t * 3.5 + p.s);
    }

    if (this.specialPortals) {
      for (const sp of this.specialPortals) {
        sp.ringA.rotation.z += dt * 1.4;
        sp.ringB.rotation.z -= dt * 2.1;
        sp.disc.rotation.z -= dt * 2.5;
      }
    }
    if (this.binusPortal) {
      this.binusPortal.ringA.rotation.z += dt * 1.45;
      this.binusPortal.ringB.rotation.z -= dt * 2.05;
      this.binusPortal.disc.rotation.z -= dt * 2.4;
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
    // Animasi Helipad, Windsock, Mercusuar, Altar Pulau 2, & Penerbangan Helikopter 3D!
    if (this.windsock) {
      this.windsock.rotation.y = Math.sin(t * 3.8) * 0.22;
    }
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 0.85;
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
      const targetSpd = h.flying ? 26.0 : (this.heliUnlocked ? 7.5 : 0);
      h.rotorSpeed += (targetSpd - h.rotorSpeed) * Math.min(1, dt * 3.5);
      h.mainRotor.rotation.y += dt * h.rotorSpeed;
      h.tailRotor.rotation.x += dt * h.rotorSpeed * 1.4;
      h.blurMat.opacity = Math.max(0, Math.min(0.32, (h.rotorSpeed - 10) / 48));

      if (h.flying) {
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
          // Fase 1: Lepas landas vertikal mulus
          const f = u / 0.22;
          const s = f * f * (3 - 2 * f);
          curY = h.fromPos.y + s * 17.5;
          pitch = -0.05 * s;
        } else if (u < 0.78) {
          // Fase 2: Terbang meluncur melintasi Laut Utara dengan lengkungan elegan!
          const f = (u - 0.22) / 0.56;
          const s = f * f * (3 - 2 * f);
          curX = h.fromPos.x + dx * s;
          curZ = h.fromPos.z + dz * s;
          curY = h.fromPos.y + 17.5 + Math.sin(f * Math.PI) * 5.5;
          pitch = 0.16 * Math.sin(f * Math.PI);
          roll = Math.sin(f * Math.PI * 2) * 0.08;
        } else {
          // Fase 3: Mendarat halus tepat di atas huruf "H" Helipad tujuan
          const f = (u - 0.78) / 0.22;
          const s = f * f * (3 - 2 * f);
          curX = h.toPos.x;
          curZ = h.toPos.z;
          curY = h.toPos.y + (1 - s) * 17.5;
          pitch = -0.04 * (1 - s);
        }

        h.group.position.set(curX, curY, curZ);
        h.group.rotation.set(pitch, travelYaw, roll);

        if (game.player) {
          game.player.pos.set(curX, curY + 1.2, curZ);
          game.player.vel.set(0, 0, 0);
          game.player.root.position.copy(game.player.pos);
        }
        if (game.coop && game.coop.active && game.player2) {
          game.player2.pos.set(curX, curY + 1.2, curZ);
          game.player2.vel.set(0, 0, 0);
          game.player2.root.position.copy(game.player2.pos);
        }

        if (u >= 1) {
          h.flying = false;
          h.atIsland = h.toIsland;
          h.group.position.copy(h.toPos);
          h.group.rotation.set(0, h.toIsland ? -Math.PI * 0.22 : Math.PI * 0.78, 0);
          if (game.audio) game.audio.pickup();
          if (game.player) {
            const dropZ = h.toPos.z + 5.6;
            game.player.pos.set(h.toPos.x, h.toPos.y + 0.05, dropZ);
            game.player.vel.set(0, 0, 0);
            game.player.onGround = true;
            game.player.facing = h.toIsland ? Math.PI * 0.35 : 0;
            game.player.root.position.copy(game.player.pos);
            game.player.root.rotation.y = game.player.facing;
            game.player.root.visible = !(game.camRig && game.camRig.firstPerson);
            game.player.blob.visible = !(game.camRig && game.camRig.firstPerson);
            if (game.player.blob) game.player.blob.position.set(game.player.pos.x, game.player.pos.y + 0.02, game.player.pos.z);
          }
          if (game.coop && game.coop.active && game.player2) {
            const dropZ = h.toPos.z + 5.6;
            game.player2.pos.set(h.toPos.x + 2.0, h.toPos.y + 0.05, dropZ);
            game.player2.vel.set(0, 0, 0);
            game.player2.onGround = true;
            game.player2.facing = h.toIsland ? Math.PI * 0.35 : 0;
            game.player2.root.position.copy(game.player2.pos);
            game.player2.root.rotation.y = game.player2.facing;
            game.player2.root.visible = !(game.camRig2 && game.camRig2.firstPerson);
            game.player2.blob.visible = !(game.camRig2 && game.camRig2.firstPerson);
            if (game.player2.blob) game.player2.blob.position.set(game.player2.pos.x, game.player2.pos.y + 0.02, game.player2.pos.z);
          }
          if (game.ui) {
            game.ui.toast(
              h.toIsland
                ? 'Tiba di Pulau Mercusuar (Pulau 2)! Jelajahi Mercusuar, Altar Berkah, & 3 Peti Harta!'
                : 'Tiba kembali di Helipad Binusian Lab!',
              3400
            );
          }
        }
      }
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

    // Animasi Laut di belakang map: ombak mengalir, buih pantai, & perahu layar terombang-ambing
    if (this.oceanMap && this.oceanBump) {
      this.oceanMap.offset.y = (this.oceanMap.offset.y - dt * 0.09) % 1;
      this.oceanMap.offset.x = (this.oceanMap.offset.x + dt * 0.025) % 1;
      this.oceanBump.offset.y = (this.oceanBump.offset.y - dt * 0.13) % 1;
      this.oceanBump.offset.x = (this.oceanBump.offset.x - dt * 0.03) % 1;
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
    for (const k of this.koiFish) {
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

  dispose(scene) {
    if (this.group.parent) this.group.parent.remove(this.group);
    disposeTree(this.group);
    this.monitor.dispose();
    for (const g of this.geoCache.values()) g.dispose();
    this.geoCache.clear();
    if (scene && scene.fog === this.fog) scene.fog = null;
  }
}
