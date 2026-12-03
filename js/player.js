// player.js — input, karakter blocky ala Roblox (animasi prosedural), fisika gerak, dan kamera 1st/3rd person.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROLES, DEFAULT_SKIN, queryCollidersAABB } from './items.js';

export const PLAYER_RADIUS = 0.4;
export const PLAYER_HEIGHT = 2.1;
export const GRAVITY = 24;
export const JUMP_VELOCITY = Math.sqrt(2 * GRAVITY * 1.6); // tinggi lompat 1.6 m
export const STEP_HEIGHT = 0.35;

const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

function wrapAngle(a) {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}
function lerpAngle(a, b, t) { return a + wrapAngle(b - a) * t; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

// ===================== INPUT =====================
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.dx = 0;
    this.dy = 0;
    this.rightDx = 0;
    this.rightDy = 0;
    this.lockDx = 0;
    this.lockDy = 0;
    this.mouseX = window.innerWidth * 0.5;
    this.mouseY = window.innerHeight * 0.5;
    this.aimX = 0.5;
    this.aimY = 0.5;
    this.wheel = 0;
    this.mouseDown = false;
    this.rightDown = false;
    this.clicked = false;
    this.locked = false;

    // Dukungan Controller Xbox / PlayStation (HTML5 Gamepad API)
    this.activeDevice = 'kbm'; // 'kbm' | 'xbox' | 'ps'
    this.gpConnected = false;
    this.gpType = 'xbox';
    this.gpName = '';
    this.gpIndex = -1;
    this.gpMoveX = 0;
    this.gpMoveY = 0;
    this.gpLookX = 0;
    this.gpLookY = 0;
    this.gpAttack = false;
    this.gpLT = false;
    this.gpSprint = false;
    this.gpJumpDown = false;
    this.gpDescendDown = false;
    this.gpPrev = new Array(20).fill(false);
    this.onGamepadChange = null;
    this.ignoreArrowKeys = false; // aktif saat Co-Op agar tombol Panah & ShiftRight khusus untuk P2
    this.gamepadSlot = null;      // null = bebas (solo), -1 = nonaktif (kbm_pad P1), 0 = Gamepad #1 (dual_pad P1)
    this._lastMouseX = this.mouseX;
    this._lastMouseY = this.mouseY;

    window.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      if (GAME_KEYS.has(e.code) && !typing) e.preventDefault();
      if (e.repeat) return;
      this.activeDevice = 'kbm';
      this.keys.add(e.code);
      this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => this.releaseAll());
    canvas.addEventListener('mousedown', (e) => {
      this.activeDevice = 'kbm';
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      if (e.button === 0) { this.mouseDown = true; this.clicked = true; }
      else if (e.button === 2) this.rightDown = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
      else if (e.button === 2) this.rightDown = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (Math.abs(e.clientX - this._lastMouseX) + Math.abs(e.clientY - this._lastMouseY) > 3 || this.locked) {
        this.activeDevice = 'kbm';
      }
      this._lastMouseX = e.clientX;
      this._lastMouseY = e.clientY;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      if (!(this.locked || this.mouseDown || this.rightDown)) return;
      const mx = e.movementX || 0;
      const my = e.movementY || 0;
      if (Math.abs(mx) > 300 || Math.abs(my) > 300) return; // buang lonjakan saat lock
      this.dx += mx;
      this.dy += my;
      if (this.rightDown) { this.rightDx += mx; this.rightDy += my; }
      if (this.locked) { this.lockDx += mx; this.lockDy += my; }
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.activeDevice = 'kbm';
      let d = e.deltaY;
      if (e.deltaMode === 1) d *= 33;
      else if (e.deltaMode === 2) d *= 400;
      this.wheel += d;
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('gamepadconnected', (e) => {
      const gp = e.gamepad;
      this.gpConnected = true;
      this.gpIndex = gp.index;
      this.gpType = /playstation|dualshock|dualsense|sony|054c|wireless controller/i.test(gp.id) ? 'ps' : 'xbox';
      this.gpName = this.gpType === 'ps' ? 'PlayStation' : 'Xbox';
      this.activeDevice = this.gpType;
      if (this.onGamepadChange) this.onGamepadChange(true, this.gpName, gp.id);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad && e.gamepad.index === this.gpIndex) {
        this.gpConnected = false;
        this.gpIndex = -1;
        this.gpMoveX = 0; this.gpMoveY = 0;
        this.gpLookX = 0; this.gpLookY = 0;
        this.gpAttack = false; this.gpLT = false; this.gpSprint = false;
        this.activeDevice = 'kbm';
        if (this.onGamepadChange) this.onGamepadChange(false, this.gpName, '');
      }
    });
  }

  _stickCurve(x, y, dead = 0.16) {
    const m = Math.hypot(x, y);
    if (m <= dead) return [0, 0];
    const norm = Math.min(1, (m - dead) / (1 - dead));
    const curved = Math.pow(norm, 1.35);
    return [(x / m) * curved, (y / m) * curved];
  }

  pollGamepad(dt) {
    if (this.gamepadSlot === -1) {
      this.gpMoveX = 0; this.gpMoveY = 0;
      this.gpLookX = 0; this.gpLookY = 0;
      this.gpAttack = false; this.gpLT = false; this.gpSprint = false;
      this.activeDevice = 'kbm';
      return;
    }
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let gp = null;
    if (this.gamepadSlot !== null) {
      const connected = [];
      for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) connected.push(pads[i]);
      gp = connected[this.gamepadSlot] || null;
      if (gp) {
        this.gpIndex = gp.index;
        this.gpConnected = true;
        this.gpType = /playstation|dualshock|dualsense|sony|054c|wireless controller/i.test(gp.id) ? 'ps' : 'xbox';
        this.gpName = this.gpType === 'ps' ? 'PlayStation' : 'Xbox';
      }
    } else {
      gp = (this.gpIndex >= 0 && pads[this.gpIndex]) ? pads[this.gpIndex] : null;
      if (!gp) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected) { gp = pads[i]; break; }
        }
        if (gp && !this.gpConnected) {
          this.gpConnected = true;
          this.gpIndex = gp.index;
          this.gpType = /playstation|dualshock|dualsense|sony|054c|wireless controller/i.test(gp.id) ? 'ps' : 'xbox';
          this.gpName = this.gpType === 'ps' ? 'PlayStation' : 'Xbox';
          if (this.onGamepadChange) this.onGamepadChange(true, this.gpName, gp.id);
        }
      }
    }
    if (!gp || !gp.connected) {
      this.gpMoveX = 0; this.gpMoveY = 0;
      this.gpLookX = 0; this.gpLookY = 0;
      this.gpAttack = false; this.gpLT = false;
      return;
    }

    const [lx, ly] = this._stickCurve(gp.axes[0] || 0, gp.axes[1] || 0, 0.16);
    const [rx, ry] = this._stickCurve(gp.axes[2] || 0, gp.axes[3] || 0, 0.15);
    this.gpMoveX = lx;
    this.gpMoveY = ly;
    this.gpLookX = rx;
    this.gpLookY = ry;

    const btns = gp.buttons || [];
    const btnDown = (idx) => {
      const b = btns[idx];
      return !!(b && (b.pressed || b.value > 0.35));
    };

    let anyInput = Math.hypot(lx, ly) > 0.2 || Math.hypot(rx, ry) > 0.2;
    const mapEdge = [
      [0, 'Space'],    // A / Cross = Lompat
      [1, 'GamepadB'], // B / Circle = Kembali / Tutup Modal
      [2, 'KeyR'],     // X / Square = Reload
      [3, 'KeyE'],     // Y / Triangle = Interaksi
      [4, 'KeyQ'],     // LB / L1 = Skill 1
      [5, 'KeyF'],     // RB / R1 = Skill 2
      [8, 'KeyI'],     // View / Share = Inventori
      [9, 'Escape'],   // Menu / Options = Pause
      [11, 'KeyV'],    // R3 = Ganti Kamera 1st/3rd Person
      [14, 'Digit1'],  // D-Pad Kiri = Repair Kit
      [15, 'Digit2'],  // D-Pad Kanan = Energy Drink
      [17, 'KeyI']     // PS Touchpad = Inventori
    ];

    for (let i = 0; i < Math.min(20, btns.length); i++) {
      const cur = btnDown(i);
      if (cur) anyInput = true;
      const edge = cur && !this.gpPrev[i];
      if (edge) {
        if (i === 10) this.gpSprint = !this.gpSprint; // L3 toggle sprint
        for (let m = 0; m < mapEdge.length; m++) {
          if (mapEdge[m][0] === i) this.pressed.add(mapEdge[m][1]);
        }
      }
      this.gpPrev[i] = cur;
    }

    if (Math.hypot(lx, ly) < 0.22) this.gpSprint = false;
    this.gpJumpDown = btnDown(0);
    this.gpDescendDown = btnDown(1);
    this.gpLT = btnDown(6);
    this.gpAttack = btnDown(7);
    if (btnDown(12)) this.wheel -= 420 * dt; // D-Pad Atas: Zoom In
    if (btnDown(13)) this.wheel += 420 * dt; // D-Pad Bawah: Zoom Out
    if (anyInput) this.activeDevice = this.gpType;
  }

  rumble(durationMs = 120, weak = 0.35, strong = 0.65) {
    if (this.activeDevice === 'kbm' || !this.gpConnected || !navigator.getGamepads) return;
    try {
      const gp = navigator.getGamepads()[this.gpIndex];
      const act = gp && gp.vibrationActuator;
      if (act && act.playEffect) {
        act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, weak),
          strongMagnitude: Math.min(1, strong)
        });
      }
    } catch (e) { /* abaikan bila browser tidak mendukung getar */ }
  }

  releaseAll() {
    this.keys.clear();
    this.mouseDown = false;
    this.rightDown = false;
    this.gpAttack = false;
    this.gpLT = false;
    this.gpSprint = false;
  }
  down(code) {
    if (this.ignoreArrowKeys && (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'ShiftRight')) {
      return false;
    }
    return this.keys.has(code);
  }
  wasPressed(code) { return this.pressed.has(code); }
  endFrame() {
    this.dx = 0;
    this.dy = 0;
    this.rightDx = 0;
    this.rightDy = 0;
    this.lockDx = 0;
    this.lockDy = 0;
    this.wheel = 0;
    this.pressed.clear();
    this.clicked = false;
  }
}

// ===================== INPUT KHUSUS PLAYER 2 (OFFLINE CO-OP SPLIT SCREEN) =====================
export class Player2Input {
  constructor(p1Input) {
    this.p1 = p1Input; // berbagi listener keyboard window tanpa bentrok tombol!
    this.pressed = new Set();
    this.gpPrev = new Array(20).fill(false);
    this.gpMoveX = 0;
    this.gpMoveY = 0;
    this.gpLookX = 0;
    this.gpLookY = 0;
    this.gpAttack = false;
    this.gpLT = false;
    this.gpSprint = false;
    this.gpJumpDown = false;
    this.gpDescendDown = false;
    this.gpIndex = -1;
    this.gpConnected = false;
    this.gpType = 'xbox';
    this.activeDevice = 'kbm';
    this.wheel = 0;
    this.dx = 0;
    this.dy = 0;
    this.rightDx = 0;
    this.rightDy = 0;
    this.lockDx = 0;
    this.lockDy = 0;
    this.locked = false;
    this.mouseDown = false;
    this.rightDown = false;
    this.mode = 'kbm_pad'; // 'kbm_pad' | 'dual_kbd' | 'dual_pad'
  }

  _stickCurve(x, y, dead = 0.16) {
    const m = Math.hypot(x, y);
    if (m <= dead) return [0, 0];
    const norm = Math.min(1, (m - dead) / (1 - dead));
    const curved = Math.pow(norm, 1.35);
    return [(x / m) * curved, (y / m) * curved];
  }

  poll(dt) {
    const rawKeys = this.p1.keys;
    const rawPressed = this.p1.pressed;
    this.gpMoveX = 0;
    this.gpMoveY = 0;
    this.gpLookX = 0;
    this.gpLookY = 0;
    this.gpAttack = false;
    this.gpLT = false;
    this.gpJumpDown = false;
    this.gpDescendDown = false;

    const allowKbd = this.mode === 'dual_kbd' || this.mode === 'kbm_pad';
    if (allowKbd) {
      if (rawKeys.has('KeyJ')) this.gpLookX -= 0.85;
      if (rawKeys.has('KeyL')) this.gpLookX += 0.85;
      if (rawKeys.has('Slash') || rawKeys.has('Period') || rawKeys.has('Numpad0') || rawKeys.has('KeyN')) {
        this.gpAttack = true;
      }
      if (rawPressed.has('ShiftRight') || rawPressed.has('Enter')) this.pressed.add('Space');
      if (rawPressed.has('ArrowLeft')) this.pressed.add('ArrowLeft');
      if (rawPressed.has('ArrowRight')) this.pressed.add('ArrowRight');
      if (rawPressed.has('KeyU')) this.pressed.add('KeyQ');
      if (rawPressed.has('KeyO')) this.pressed.add('KeyF');
      if (rawPressed.has('KeyP') || rawPressed.has('Backspace')) this.pressed.add('KeyE');
      if (rawPressed.has('BracketLeft')) this.pressed.add('KeyV');
      if (rawPressed.has('BracketRight')) this.pressed.add('KeyR');
      if (rawKeys.has('Semicolon')) this.gpSprint = true;
      else if (this.activeDevice === 'kbm') this.gpSprint = false;
      if (rawKeys.has('ArrowUp') || rawKeys.has('ArrowDown') || rawKeys.has('ArrowLeft') || rawKeys.has('ArrowRight') || rawKeys.has('KeyJ') || rawKeys.has('KeyL')) {
        this.activeDevice = 'kbm';
      }
    }

    // Baca Controller Xbox / PS untuk Player 2 (Gamepad #1 pada kbm_pad, Gamepad #2 pada dual_pad)
    const wantSlot = this.mode === 'dual_pad' ? 1 : this.mode === 'kbm_pad' ? 0 : -1;
    if (wantSlot >= 0 && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const connected = [];
      for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) connected.push(pads[i]);
      const gp = connected[wantSlot] || null;
      if (gp) {
        this.gpConnected = true;
        this.gpIndex = gp.index;
        this.gpType = /playstation|dualshock|dualsense|sony|054c|wireless controller/i.test(gp.id) ? 'ps' : 'xbox';
        const [lx, ly] = this._stickCurve(gp.axes[0] || 0, gp.axes[1] || 0, 0.16);
        const [rx, ry] = this._stickCurve(gp.axes[2] || 0, gp.axes[3] || 0, 0.15);
        this.gpMoveX = lx;
        this.gpMoveY = ly;
        if (Math.abs(rx) > 0.01) this.gpLookX = rx;
        if (Math.abs(ry) > 0.01) this.gpLookY = ry;

        const btns = gp.buttons || [];
        const btnDown = (idx) => !!(btns[idx] && (btns[idx].pressed || btns[idx].value > 0.35));
        let anyPad = Math.hypot(lx, ly) > 0.2 || Math.hypot(rx, ry) > 0.2;
        const mapEdge = [
          [0, 'Space'],
          [2, 'KeyR'],
          [3, 'KeyE'],
          [4, 'KeyQ'],
          [5, 'KeyF'],
          [11, 'KeyV']
        ];
        for (let i = 0; i < Math.min(20, btns.length); i++) {
          const cur = btnDown(i);
          if (cur) anyPad = true;
          const edge = cur && !this.gpPrev[i];
          if (edge) {
            if (i === 10) this.gpSprint = !this.gpSprint;
            for (let m = 0; m < mapEdge.length; m++) {
              if (mapEdge[m][0] === i) this.pressed.add(mapEdge[m][1]);
            }
          }
          this.gpPrev[i] = cur;
        }
        if (Math.hypot(lx, ly) < 0.22 && this.activeDevice !== 'kbm') this.gpSprint = false;
        this.gpJumpDown = btnDown(0);
        this.gpDescendDown = btnDown(1);
        this.gpLT = btnDown(6);
        if (btnDown(7)) this.gpAttack = true;
        if (btnDown(12)) this.wheel -= 420 * dt;
        if (btnDown(13)) this.wheel += 420 * dt;
        if (anyPad) this.activeDevice = this.gpType;
      } else {
        this.gpConnected = false;
        this.gpIndex = -1;
      }
    }
  }

  down(code) {
    const allowKbd = this.mode === 'dual_kbd' || this.mode === 'kbm_pad';
    if (!allowKbd) return false;
    const k = this.p1.keys;
    if (code === 'KeyW' || code === 'ArrowUp') return k.has('ArrowUp');
    if (code === 'KeyS' || code === 'ArrowDown') return k.has('ArrowDown');
    if (code === 'KeyD' || code === 'ArrowRight') return k.has('ArrowRight');
    if (code === 'KeyA' || code === 'ArrowLeft') return k.has('ArrowLeft');
    if (code === 'ShiftLeft' || code === 'ShiftRight') return k.has('Semicolon');
    if (code === 'Space') return k.has('ShiftRight') || k.has('Enter');
    return false;
  }

  wasPressed(code) { return this.pressed.has(code); }

  rumble(durationMs = 120, weak = 0.35, strong = 0.65) {
    if (this.activeDevice === 'kbm' || !this.gpConnected || !navigator.getGamepads) return;
    try {
      const gp = navigator.getGamepads()[this.gpIndex];
      const act = gp && gp.vibrationActuator;
      if (act && act.playEffect) {
        act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, weak),
          strongMagnitude: Math.min(1, strong)
        });
      }
    } catch (e) { /* abaikan */ }
  }

  releaseAll() {
    this.pressed.clear();
    this.gpAttack = false;
    this.gpSprint = false;
    this.gpMoveX = 0; this.gpMoveY = 0;
    this.gpLookX = 0; this.gpLookY = 0;
  }

  endFrame() {
    this.wheel = 0;
    this.pressed.clear();
  }
}

// ===================== TEKSTUR =====================
function makeFaceTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f5cd30';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1b1b1b';
  g.beginPath(); g.ellipse(44, 54, 8, 13, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(84, 54, 8, 13, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(46, 49, 3, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(86, 49, 3, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1b1b1b';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath(); g.arc(64, 74, 24, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeKeycapTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#1d2226';
  g.fillRect(0, 0, 128, 64);
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 8; k++) {
      const green = (r === 1 && k === 3) || (r === 2 && k === 6);
      g.fillStyle = green ? '#76b900' : '#e9eef0';
      g.fillRect(4 + k * 15.5, 4 + r * 20, 12, 16);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Cache global model 3D Blades of Chaos (assets/blades_of_chaos.glb) agar hanya dimuat 1x untuk P1, P2 Co-Op, Pedestal, Armory, & Lemparan Rantai
let _chaosBladePromise = null;
function loadChaosBladeModel() {
  if (!_chaosBladePromise) {
    _chaosBladePromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        'assets/blades_of_chaos.glb',
        (gltf) => {
          const root = gltf.scene;
          const seenMats = new Set();
          root.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            o.userData.sharedAsset = true;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const mt of mats) {
              if (!mt || seenMats.has(mt)) continue;
              seenMats.add(mt);
              mt.side = THREE.DoubleSide;
              mt.metalness = 0.52;
              mt.roughness = 0.72;
              // Sedikit bara hangat di logam pedang agar terlihat jelas di Dungeon gelap maupun Hub terang
              mt.emissive = new THREE.Color(0x2a0b02);
              mt.emissiveIntensity = 0.35;
              mt.needsUpdate = true;
            }
          });
          resolve(root);
        },
        undefined,
        (err) => {
          console.warn('[createChaosBladeMesh] Gagal memuat assets/blades_of_chaos.glb:', err);
          resolve(null);
        }
      );
    });
  }
  return _chaosBladePromise;
}

export function createChaosBladeMesh(withForearmLinks = false) {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.45, metalness: 0.55 });
  if (withForearmLinks) {
    const linkGeo = new THREE.TorusGeometry(0.065, 0.018, 10, 20);
    for (let i = 0; i < 4; i++) {
      const link = new THREE.Mesh(linkGeo, dark);
      link.position.set(0, 0.14 + i * 0.11, 0);
      link.rotation.set(i % 2 ? Math.PI / 2 : 0, i * 0.6, 0);
      g.add(link);
    }
  }

  // Fallback ringan sementara assets/blades_of_chaos.glb dimuat
  const fb = new THREE.Group();
  const fbMat = new THREE.MeshStandardMaterial({ color: 0x2b2826, roughness: 0.45, metalness: 0.55 });
  const fbHilt = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.28, 14), fbMat);
  fb.add(fbHilt);
  const fbBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.22), fbMat);
  fbBlade.position.set(0, -0.68, 0.06);
  fb.add(fbBlade);
  g.add(fb);

  loadChaosBladeModel().then((master) => {
    if (!master || g.userData.disposed) return;
    if (fb.parent === g) {
      g.remove(fb);
      disposeTree(fb);
    }
    const clone = master.clone(true);
    clone.traverse((o) => { if (o.isMesh) o.userData.sharedAsset = true; });
    g.add(clone);
  });

  // Aura Api Chaos lembut memeluk tepi bilah tanpa menutupi detail ukiran 3D Blades of Chaos!
  const fireOuter = new THREE.MeshBasicMaterial({
    color: 0xff4e0e,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const fireInner = new THREE.MeshBasicMaterial({
    color: 0xffc43a,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.085 + (i % 2) * 0.025, 0.34, 8), i % 2 === 0 ? fireOuter : fireInner);
    fl.position.set(((i % 2) - 0.5) * 0.04, -0.52 - i * 0.24, 0.14);
    fl.rotation.x = Math.PI + 0.14;
    fl.userData.baseY = fl.position.y;
    g.add(fl);
    flames.push(fl);
  }
  const glowShell = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.58, 6, 10), fireOuter);
  glowShell.scale.set(0.55, 1, 1.15);
  glowShell.position.set(0, -0.78, 0.05);
  glowShell.userData.baseY = -0.78;
  g.add(glowShell);
  flames.push(glowShell);

  g.userData.flames = flames;
  return g;
}

// ===================== SENJATA PER ROLE =====================
// Cache global model 3D Dual Blade (Tonfa Plasma) agar hanya dimuat 1x untuk P1, P2 Co-Op, Pedestal, & Armory
let _dualBladePromise = null;
function loadDualBladeModel() {
  if (!_dualBladePromise) {
    _dualBladePromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        'assets/dual_blade.glb',
        (gltf) => {
          const root = gltf.scene;
          const seenMats = new Set();
          root.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            o.userData.sharedAsset = true;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const mt of mats) {
              if (!mt || seenMats.has(mt)) continue;
              seenMats.add(mt);
              mt.side = THREE.DoubleSide;
              if (mt.name === 'PlasmaGlow') {
                mt.emissive = new THREE.Color(0xff3808);
                mt.emissiveIntensity = 2.6;
              }
              mt.needsUpdate = true;
            }
          });
          resolve(root);
        },
        undefined,
        (err) => {
          console.warn('[buildWeapon] Gagal memuat assets/dual_blade.glb:', err);
          resolve(null);
        }
      );
    });
  }
  return _dualBladePromise;
}

// Cache global model 3D Hand RailGun (assets/railgun.glb) agar hanya dimuat 1x untuk P1, P2 Co-Op, Pedestal, & Armory
let _railgunPromise = null;
function loadRailgunModel() {
  if (!_railgunPromise) {
    _railgunPromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        'assets/railgun.glb',
        (gltf) => {
          const root = gltf.scene;
          const seenMats = new Set();
          root.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            o.userData.sharedAsset = true;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const mt of mats) {
              if (!mt || seenMats.has(mt)) continue;
              seenMats.add(mt);
              mt.side = THREE.DoubleSide;
              if (mt.name === 'HandRailGun_screen') {
                mt.emissiveIntensity = 1.45;
              } else {
                // Batasi metalness agar tetap cerah & detail di pencahayaan langsung tanpa envMap
                mt.metalness = 0.56;
                mt.roughness = 0.78;
                mt.emissiveIntensity = 2.2;
              }
              mt.needsUpdate = true;
            }
          });
          resolve(root);
        },
        undefined,
        (err) => {
          console.warn('[buildWeapon] Gagal memuat assets/railgun.glb:', err);
          resolve(null);
        }
      );
    });
  }
  return _railgunPromise;
}

// Senjata menjulur ke arah -Y lokal tangan (perpanjangan lengan).
export function buildWeapon(roleId) {
  const role = ROLES[roleId] || ROLES.assassin;
  const dark = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.5, metalness: 0.4 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.25, metalness: 0.7 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x76b900, emissive: 0x76b900, emissiveIntensity: 0.9 });
  const accent = new THREE.MeshStandardMaterial({ color: role.color, emissive: role.color, emissiveIntensity: 0.35 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const B = (w, h, d, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const right = new THREE.Group();
  let left = null;
  let orb = null;
  let bolts = null;
  let flames = null;
  switch (roleId) {
    case 'assassin': {
      // Model 3D Cyberpunk Tonfa Dual Blade (assets/dual_blade.glb) + fallback ringan sementara saat loading
      const mkDual = (g) => {
        const fb = new THREE.Group();
        B(0.09, 0.24, 0.09, dark, 0, -0.02, 0, fb);
        B(0.24, 0.05, 0.14, accent, 0, -0.16, 0, fb);
        B(0.05, 0.62, 0.14, steel, 0, -0.5, 0.02, fb);
        B(0.056, 0.6, 0.03, glow, 0, -0.5, 0.09, fb);
        g.add(fb);
        loadDualBladeModel().then((master) => {
          if (!master || g.userData.disposed) return;
          if (fb.parent === g) {
            g.remove(fb);
            disposeTree(fb);
          }
          const clone = master.clone(true);
          clone.traverse((o) => { if (o.isMesh) o.userData.sharedAsset = true; });
          g.add(clone);
        });
        return g;
      };
      mkDual(right);
      left = mkDual(new THREE.Group());
      break;
    }
    case 'marksman': {
      // Model 3D Hand RailGun (assets/railgun.glb) + fallback ringan sementara saat loading
      const fb = new THREE.Group();
      B(0.12, 0.3, 0.26, dark, 0, 0.08, -0.04, fb);
      B(0.18, 0.95, 0.22, dark, 0, -0.45, 0.02, fb);
      B(0.04, 0.9, 0.04, glow, 0.11, -0.5, 0.09, fb);
      B(0.04, 0.9, 0.04, glow, -0.11, -0.5, 0.09, fb);
      for (let i = 0; i < 3; i++) B(0.24, 0.06, 0.28, accent, 0, -0.25 - i * 0.25, 0.02, fb);
      B(0.1, 0.12, 0.1, glow, 0, -0.98, 0.02, fb);
      right.add(fb);
      loadRailgunModel().then((master) => {
        if (!master || right.userData.disposed) return;
        if (fb.parent === right) {
          right.remove(fb);
          disposeTree(fb);
        }
        const clone = master.clone(true);
        clone.traverse((o) => { if (o.isMesh) o.userData.sharedAsset = true; });
        right.add(clone);
      });
      break;
    }
    case 'guardian': {
      // Mjolnir (Palu Petir Thor murni — TANPA perisai) + Aura Petir Cyan
      const uru = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.28, metalness: 0.88 });
      const leather = new THREE.MeshStandardMaterial({ color: 0x593a22, roughness: 0.8 });
      const boltMat = new THREE.MeshBasicMaterial({ color: 0x6ef2ff });
      const auraMat = new THREE.MeshBasicMaterial({
        color: 0x26c6ff,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });

      // Gagang balut kulit & pommel perak
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.72, 14), leather);
      grip.position.set(0, -0.34, 0);
      grip.castShadow = true;
      right.add(grip);
      const pommel = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.018, 8, 16), steel);
      pommel.position.set(0, 0.04, 0);
      right.add(pommel);

      // Kepala palu Uru bersegi beveled + rune petir menyala
      const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.4), uru);
      hHead.position.set(0, -0.84, 0);
      hHead.castShadow = true;
      right.add(hHead);
      for (const sx of [-0.37, 0.37]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 0.1, 4), uru);
        cap.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        cap.rotation.x = Math.PI / 4;
        cap.position.set(sx, -0.84, 0);
        right.add(cap);
      }
      B(0.7, 0.048, 0.42, boltMat, 0, -0.84, 0, right);
      B(0.22, 0.4, 0.42, boltMat, 0, -0.84, 0, right);

      // Aura Petir bercahaya & 4 sambaran listrik hidup mengelilingi Mjolnir
      const auraShell = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12), auraMat);
      auraShell.scale.set(1.18, 0.74, 0.78);
      auraShell.position.set(0, -0.84, 0);
      right.add(auraShell);
      bolts = [auraShell];
      const lineMat = new THREE.LineBasicMaterial({ color: 0xaafaff });
      for (let i = 0; i < 4; i++) {
        const pts = [];
        for (let k = 0; k < 6; k++) pts.push(new THREE.Vector3());
        const lGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(lGeo, lineMat);
        line.position.set(0, -0.84, 0);
        right.add(line);
        bolts.push(line);
      }
      break;
    }
    case 'sword': {
      const rBlade = createChaosBladeMesh(true);
      const lBlade = createChaosBladeMesh(true);
      right.add(rBlade);
      left = new THREE.Group();
      left.add(lBlade);
      flames = [...(rBlade.userData.flames || []), ...(lBlade.userData.flames || [])];
      break;
    }
    case 'rpg': {
      // Tactical Cyber-RPG Launcher + Hulu Ledak Roket
      const olive = new THREE.MeshStandardMaterial({ color: 0x3b4d38, roughness: 0.5, metalness: 0.4 });
      const warheadMat = new THREE.MeshStandardMaterial({ color: 0xd93822, emissive: 0xff4500, emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.5 });
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.45, 16), olive);
      tube.position.set(0, -0.35, 0.04);
      tube.castShadow = true;
      right.add(tube);
      // Corong buang belakang
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.25, 16), dark);
      vent.position.set(0, 0.44, 0.04);
      right.add(vent);
      // Sabuk pelindung tengah & bidikan holo
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.28, 16), dark);
      band.position.set(0, -0.32, 0.04);
      right.add(band);
      B(0.08, 0.18, 0.16, dark, 0.13, -0.42, 0.06, right);
      B(0.06, 0.08, 0.08, accent, 0.13, -0.42, 0.14, right);
      // Hulu ledak roket mencuat di ujung moncong
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.42, 16), warheadMat);
      cone.rotation.x = Math.PI;
      cone.position.set(0, -1.24, 0.04);
      cone.castShadow = true;
      right.add(cone);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.155, 0.12, 16), accent);
      collar.position.set(0, -1.03, 0.04);
      right.add(collar);
      break;
    }
    case 'cyclops': {
      // Kacamata Laser Ruby-Quartz ikonik Cyclops X-Men!
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.82 });
      const titanMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.78 });
      const rubyMat = new THREE.MeshStandardMaterial({ color: 0xff1e2e, emissive: 0xff0022, emissiveIntensity: 2.3, roughness: 0.08 });
      const buildGlasses = (parent, sc = 1) => {
        const g = new THREE.Group();
        g.scale.setScalar(sc);
        // Bingkai visor emas & titanium melengkung
        B(0.78, 0.22, 0.18, goldMat, 0, 0, 0, g);
        B(0.82, 0.05, 0.22, titanMat, 0, 0.1, 0, g);
        B(0.82, 0.05, 0.22, titanMat, 0, -0.1, 0, g);
        // Lensa celah Ruby-Quartz menyala merah terang!
        B(0.7, 0.11, 0.22, rubyMat, 0, 0, 0.02, g);
        // Tombol pengatur laser samping (dial X emas) + gagang kacamata
        for (const sx of [-0.41, 0.41]) {
          const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 16), goldMat);
          dial.rotation.z = Math.PI / 2;
          dial.position.set(sx, 0, -0.02);
          g.add(dial);
          const gem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 12), rubyMat);
          gem.rotation.z = Math.PI / 2;
          gem.position.set(sx, 0, -0.02);
          g.add(gem);
          // Gagang kacamata ke belakang telinga
          B(0.05, 0.07, 0.52, titanMat, sx * 0.96, 0, -0.26, g);
        }
        parent.add(g);
        return g;
      };
      // Model display besar di Pedestal Dojo / Armory (dalam right)
      buildGlasses(right, 1.35);
      // Model terpasang langsung di wajah karakter Viking High-Poly (headVisor)
      const headVisor = new THREE.Group();
      buildGlasses(headVisor, 0.48);
      headVisor.position.set(0, 0.205, 0.115);
      return { right, left, orb, glow, bolts, flames, headVisor, visorMat: rubyMat };
    }
    case 'hacker':
    default: {
      B(0.07, 1.55, 0.07, dark, 0, -0.55, 0, right);
      orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), glow);
      orb.position.set(0, -1.42, 0);
      right.add(orb);
      B(0.16, 0.05, 0.16, accent, 0, -1.2, 0, right);
      B(0.14, 0.05, 0.14, accent, 0, 0.15, 0, right);
      B(0.03, 0.3, 0.2, glow, 0, -1.1, 0, right);
      break;
    }
  }
  return { right, left, orb, glow, bolts, flames };
}

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.userData && o.userData.sharedAsset) return;
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        for (const key of ['map', 'emissiveMap', 'alphaMap']) if (m[key]) m[key].dispose();
        m.dispose();
      }
    }
  });
}

// ===================== SHARED HIGH-POLY VIKING WARRIOR LOADER =====================
let _vikingTemplatePromise = null;
function _getVikingTemplate() {
  if (!_vikingTemplatePromise) {
    _vikingTemplatePromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        'assets/viking_warrior.glb',
        (gltf) => {
          const parts = {};
          gltf.scene.traverse((obj) => {
            if (!obj.name || !obj.name.startsWith('Viking')) return;
            const meshes = [];
            if (obj.isMesh && obj.geometry && obj.material) {
              meshes.push({ geo: obj.geometry, mat: obj.material });
            } else {
              obj.traverse((ch) => {
                if (ch.isMesh && ch.geometry && ch.material) {
                  meshes.push({ geo: ch.geometry, mat: ch.material });
                }
              });
            }
            if (meshes.length > 0) parts[obj.name] = meshes;
          });
          resolve(parts);
        },
        undefined,
        (err) => {
          console.warn('[Player] Gagal memuat assets/viking_warrior.glb:', err);
          resolve(null);
        }
      );
    });
  }
  return _vikingTemplatePromise;
}

// ===================== SHARED 3D RX 480 GPU REWARD LOADER =====================
let _rx480GpuTemplatePromise = null;
function _getRx480GpuTemplate() {
  if (!_rx480GpuTemplatePromise) {
    _rx480GpuTemplatePromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        'assets/rx480_gpu.glb',
        (gltf) => {
          const meshes = [];
          gltf.scene.traverse((obj) => {
            if (obj.isMesh && obj.geometry && obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const mt of mats) {
                if (!mt) continue;
                mt.side = THREE.DoubleSide;
                if (mt.emissive) {
                  mt.emissive.setHex(0x18222e);
                  mt.emissiveIntensity = 0.28;
                }
                if (mt.roughness !== undefined) mt.roughness = Math.min(mt.roughness, 0.72);
                mt.needsUpdate = true;
              }
              meshes.push({ geo: obj.geometry, mat: obj.material, name: obj.name || 'gpu_part' });
            }
          });
          resolve(meshes.length > 0 ? meshes : null);
        },
        undefined,
        (err) => {
          console.warn('[RX480] Gagal memuat assets/rx480_gpu.glb:', err);
          resolve(null);
        }
      );
    });
  }
  return _rx480GpuTemplatePromise;
}

export function buildRx480GpuModel(opts = {}) {
  const scale = opts.scale !== undefined ? opts.scale : 1.0;
  const accentColor = opts.accentColor !== undefined ? opts.accentColor : 0x76b900;
  const withPedestal = !!opts.withPedestal;

  const root = new THREE.Group();
  root.name = 'rx480_gpu_reward';

  const gpuSpin = new THREE.Group();
  root.add(gpuSpin);

  // Fallback ringan sementara GLB belum selesai ter-cache (~20ms pertama)
  const fallback = new THREE.Group();
  const fbBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.0 * scale, 0.54 * scale, 0.14 * scale),
    new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.35, metalness: 0.6 })
  );
  const fbStrip = new THREE.Mesh(
    new THREE.BoxGeometry(1.02 * scale, 0.08 * scale, 0.16 * scale),
    new THREE.MeshBasicMaterial({ color: accentColor })
  );
  fbStrip.position.y = 0.22 * scale;
  fallback.add(fbBody, fbStrip);
  gpuSpin.add(fallback);

  if (withPedestal) {
    const rOuter = 0.76 * scale;
    const ringA = new THREE.Mesh(
      new THREE.TorusGeometry(rOuter, 0.03 * scale, 12, 40),
      new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.9 })
    );
    ringA.rotation.x = Math.PI / 2;
    ringA.position.y = -0.46 * scale;
    root.add(ringA);

    const ringB = new THREE.Mesh(
      new THREE.TorusGeometry(rOuter * 0.72, 0.022 * scale, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, opacity: 0.85 })
    );
    ringB.rotation.x = Math.PI / 2;
    ringB.position.y = -0.44 * scale;
    root.add(ringB);

    const haloDisc = new THREE.Mesh(
      new THREE.CircleGeometry(rOuter * 0.95, 32),
      new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    haloDisc.rotation.x = -Math.PI / 2;
    haloDisc.position.y = -0.47 * scale;
    root.add(haloDisc);

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(rOuter * 0.42, rOuter * 0.72, 2.2 * scale, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.y = 0.45 * scale;
    root.add(beam);

    // Cahaya sorot lembut agar detail kipas & backplate RX 480 berkilau tajam di dungeon gelap
    const keyLight = new THREE.PointLight(0xffffff, 2.6, 12);
    keyLight.position.set(0.6 * scale, 0.85 * scale, 1.15 * scale);
    root.add(keyLight);
    const rimLight = new THREE.PointLight(accentColor, 2.8, 12);
    rimLight.position.set(-0.6 * scale, -0.25 * scale, -1.05 * scale);
    root.add(rimLight);

    root.userData.ringA = ringA;
    root.userData.ringB = ringB;
  }

  root.userData.gpuSpin = gpuSpin;

  _getRx480GpuTemplate().then((meshes) => {
    if (!meshes || !gpuSpin.parent) return;
    const holder = new THREE.Group();
    holder.scale.setScalar(scale);
    for (let i = 0; i < meshes.length; i++) {
      const m = new THREE.Mesh(meshes[i].geo, meshes[i].mat);
      m.name = meshes[i].name;
      m.castShadow = false;
      m.receiveShadow = true;
      m.userData.sharedAsset = true;
      holder.add(m);
    }
    if (fallback.parent) {
      gpuSpin.remove(fallback);
      disposeTree(fallback);
    }
    gpuSpin.add(holder);
  });

  return root;
}

// ===================== PLAYER =====================
const REST = {
  assassin: { r: -0.15, l: -0.15, dur: 0.24 },
  marksman: { r: -0.9, l: 0, dur: 0.32 },
  guardian: { r: -0.5, l: -0.9, dur: 0.56 },
  hacker: { r: -0.35, l: 0, dur: 0.36 },
  sword: { r: -0.25, l: -0.25, dur: 0.34 },
  rpg: { r: -1.25, l: -0.85, dur: 0.52 },
  cyclops: { r: -0.2, l: -0.15, dur: 0.24 }
};

export class Player {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'player';
    this.body = new THREE.Group();
    this.root.add(this.body);

    // Material dasar & fallback sementara (dipakai sebelum GLB Viking selesai dimuat ~120ms)
    this.mMetal = new THREE.MeshStandardMaterial({ color: 0x8b95a0, roughness: 0.32, metalness: 0.72 });
    this.mShirt = new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.52, metalness: 0.22 });
    this.mHead = new THREE.MeshStandardMaterial({ color: 0xdab492, roughness: 0.55, metalness: 0.08 });
    this.mPants = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.62, metalness: 0.14 });
    this.mShoe = new THREE.MeshStandardMaterial({ color: 0x2a201a, roughness: 0.65, metalness: 0.22 });
    this.mTrim = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xb45309, emissiveIntensity: 0.55, roughness: 0.28 });
    this.mWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.1 });
    this.mBeam = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.42, depthWrite: false });
    this.mFlash = 0;

    // Grup fallback humanoid sementara (otomatis disembunyikan begitu High-Poly Viking GLB terpasang!)
    this.fallbackGroup = new THREE.Group();
    this.body.add(this.fallbackGroup);
    this._add(new THREE.CapsuleGeometry(0.24, 0.52, 16, 28), this.mShirt, 0, 1.32, 0, this.fallbackGroup);

    // Sendi artikulasi presisi cocok 100% dengan titik potong High-Poly Viking Warrior GLB!
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 1.775, 0);
    this.body.add(this.headPivot);
    this.fallbackHead = this._add(new THREE.SphereGeometry(0.16, 24, 16), this.mHead, 0, 0.18, 0, this.headPivot);

    this.armL = new THREE.Group();
    this.armL.position.set(0.191, 1.559, 0);
    this.body.add(this.armL);
    this.fallbackArmL = this._add(new THREE.CapsuleGeometry(0.085, 0.46, 12, 20), this.mShirt, 0.09, -0.28, 0, this.armL);

    this.armR = new THREE.Group();
    this.armR.position.set(-0.191, 1.559, 0);
    this.body.add(this.armR);
    this.fallbackArmR = this._add(new THREE.CapsuleGeometry(0.085, 0.46, 12, 20), this.mShirt, -0.09, -0.28, 0, this.armR);

    this.legL = new THREE.Group();
    this.legL.position.set(0.148, 0.874, 0);
    this.body.add(this.legL);
    this.fallbackLegL = this._add(new THREE.CapsuleGeometry(0.105, 0.58, 12, 20), this.mPants, 0, -0.44, 0, this.legL);

    this.legR = new THREE.Group();
    this.legR.position.set(-0.148, 0.874, 0);
    this.body.add(this.legR);
    this.fallbackLegR = this._add(new THREE.CapsuleGeometry(0.105, 0.58, 12, 20), this.mPants, 0, -0.44, 0, this.legR);

    this.handR = new THREE.Group();
    this.handR.position.set(-0.12, -0.56, 0.08);
    this.armR.add(this.handR);
    this.handL = new THREE.Group();
    this.handL.position.set(0.11, -0.58, 0.04);
    this.armL.add(this.handL);

    // Wadah perisai Nordik di punggung + daftar material PBR Viking (untuk pewarnaan Katalog Skin High-Poly!)
    this.vikingShieldHolder = new THREE.Group();
    this.vikingShieldHolder.position.set(0, 1.38, -0.25);
    this.vikingShieldHolder.scale.setScalar(0.84);
    this.body.add(this.vikingShieldHolder);
    this.vikingMats = new Map();
    this.vikingLoaded = false;

    // Muat & pasangkan 7 bagian High-Poly Viking Medieval Warrior secara artikulatif!
    this._attachHighPolyViking();

    // Wadah aksesori 3D High-Poly Katalog Skin (rambut, ikat kepala, jubah, helm, cakar, katana, aura!)
    this.skinAccHead = new THREE.Group();
    this.headPivot.add(this.skinAccHead);
    this.skinAccBody = new THREE.Group();
    this.body.add(this.skinAccBody);
    this.skinAccHandL = new THREE.Group();
    this.handL.add(this.skinAccHandL);
    this.skinAccHandR = new THREE.Group();
    this.handR.add(this.skinAccHandR);
    this.skinId = DEFAULT_SKIN;
    this.skinAnim = {};
    this._colBuf = [];

    // Komponen PC hadiah dungeon (3D RX 480 GPU) yang sedang dibawa di atas kepala + sorotan energi
    this.carryBox = new THREE.Group();
    this.carryBox.position.y = 2.74;
    const carryGpu = buildRx480GpuModel({ scale: 1.24, accentColor: 0x76b900 });
    carryGpu.rotation.x = -0.15;
    this.carryBox.add(carryGpu);
    const carryHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.028, 10, 28),
      this.mTrim
    );
    carryHalo.rotation.x = Math.PI / 2;
    carryHalo.position.y = -0.36;
    this.carryBox.add(carryHalo);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, 0.56, 16), this.mBeam);
    beam.position.y = -0.56;
    this.carryBox.add(beam);
    this.carryBox.visible = false;
    this.body.add(this.carryBox);

    // Bayangan blob di bawah kaki ksatria
    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.renderOrder = 1;

    // Cincin riak air laut 3D di sekeliling perenang!
    this.swimRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 1.05, 28),
      new THREE.MeshBasicMaterial({
        color: 0xdffeff,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.swimRing.rotation.x = -Math.PI / 2;
    this.swimRing.visible = false;
    this.swimRing.renderOrder = 2;

    scene.add(this.root);
    scene.add(this.blob);
    scene.add(this.swimRing);

    this.pos = this.root.position;
    this.vel = new THREE.Vector3();
    this.onGround = true;
    this.groundY = 0;
    this.facing = Math.PI;
    this.hp = 100;
    this.maxHp = 100;
    this.stamina = 100;
    this.staminaDelay = 0;
    this.exhausted = false;
    this.sprinting = false;
    this.moving = false;
    this.phase = 0;
    this.time = 0;
    this.attackT = 1;
    this.attackDur = 0.3;
    this.attackSide = 0;
    this.attackStyle = 'assassin';
    this.aimHold = 0;
    this.guardPose = 0;
    this.flinchT = 0;
    this.landT = 0;
    this.defeatT = -1;
    this.carrying = false;
    this.installT = 0;
    this.speedBuffT = 0;
    this.invulnT = 0;
    this.firstPerson = false;
    this.hideRightBlade = false;
    this.hideLeftBlade = false;
    this.flying = false;
    this.inWater = false;
    this.swimPhase = 0;
    this._swimSeaY = -1.55;
    this.jumpsUsed = 0;
    this.doubleFlipT = 0;
    this.onDoubleJump = null;
    this.roleId = null;
    this.weapon = null;
    this.restR = 0;
    this.restL = 0;
    this.onFootstep = null;
    this.onJump = null;
    this.onLand = null;
    this.onWaterSplash = null;
    this.onSwimStroke = null;

    const keys = ['legL', 'legR', 'armLx', 'armRx', 'armLz', 'armRz', 'lean', 'bodyY', 'twist', 'headX'];
    this._t = {};
    this._c = {};
    for (const k of keys) { this._t[k] = 0; this._c[k] = 0; }
  }

  _attachHighPolyViking() {
    _getVikingTemplate().then((parts) => {
      if (!parts || !this.root || !this.root.parent) return;
      const getMatClone = (srcMat) => {
        const key = srcMat.name || 'VikingDefault';
        let cm = this.vikingMats.get(key);
        if (!cm) {
          cm = srcMat.clone();
          cm.userData.baseRough = cm.roughness;
          cm.userData.baseMetal = cm.metalness;
          cm.userData.baseEmissive = new THREE.Color(0x000000);
          cm.userData.baseEmissiveInt = 0;
          this.vikingMats.set(key, cm);
        }
        return cm;
      };
      const mountPart = (nodeName, targetParent) => {
        const list = parts[nodeName];
        if (!list) return;
        const g = new THREE.Group();
        g.name = nodeName + '_inst';
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const mat = getMatClone(item.mat);
          const mesh = new THREE.Mesh(item.geo, mat);
          mesh.userData.sharedAsset = true;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          g.add(mesh);
        }
        targetParent.add(g);
      };

      mountPart('VikingTorso', this.body);
      mountPart('VikingHead', this.headPivot);
      mountPart('VikingLegL', this.legL);
      mountPart('VikingLegR', this.legR);
      mountPart('VikingArmL', this.armL);
      mountPart('VikingArmR', this.armR);
      mountPart('VikingShield', this.vikingShieldHolder);

      // Sembunyikan fallback sementara
      this.fallbackGroup.visible = false;
      this.fallbackHead.visible = false;
      this.fallbackArmL.visible = false;
      this.fallbackArmR.visible = false;
      this.fallbackLegL.visible = false;
      this.fallbackLegR.visible = false;
      this.vikingLoaded = true;
      this._applySkinColors();
    });
  }

  _add(geo, mat, x, y, z, parent) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  setRole(roleId) {
    const role = ROLES[roleId] || ROLES.assassin;
    this.roleId = role.id;
    if (this.weapon) {
      this.weapon.right.traverse((o) => { o.userData.disposed = true; });
      if (this.weapon.right.parent) this.weapon.right.parent.remove(this.weapon.right);
      disposeTree(this.weapon.right);
      if (this.weapon.left) {
        this.weapon.left.traverse((o) => { o.userData.disposed = true; });
        if (this.weapon.left.parent) this.weapon.left.parent.remove(this.weapon.left);
        disposeTree(this.weapon.left);
      }
      if (this.weapon.headVisor) {
        if (this.weapon.headVisor.parent) this.weapon.headVisor.parent.remove(this.weapon.headVisor);
        disposeTree(this.weapon.headVisor);
      }
    }
    this.weapon = buildWeapon(role.id);
    if (this.weapon.headVisor) {
      // Role X-Men Cyclops: pasang Kacamata Laser Ruby-Quartz langsung di wajah pemain!
      this.headPivot.add(this.weapon.headVisor);
    } else {
      this.handR.add(this.weapon.right);
      if (this.weapon.left) this.handL.add(this.weapon.left);
    }
    const r = REST[role.id];
    this.restR = r.r;
    this.restL = r.l;
    this.attackStyle = role.id;
    this.attackDur = r.dur;
    this.attackT = 1;
    this._applySkinColors();
  }

  _clearSkinGroup(grp) {
    while (grp.children.length > 0) {
      const ch = grp.children[0];
      grp.remove(ch);
      disposeTree(ch);
    }
  }

  setSkin(skinId) {
    this.skinId = skinId || DEFAULT_SKIN;
    this._clearSkinGroup(this.skinAccHead);
    this._clearSkinGroup(this.skinAccBody);
    this._clearSkinGroup(this.skinAccHandL);
    this._clearSkinGroup(this.skinAccHandR);
    this.skinAnim = {};
    this._applySkinColors();
    this._buildSkinAccessories(this.skinId);
  }

  _applySkinColors() {
    const role = ROLES[this.roleId] || ROLES.assassin;
    const isVikingBackShield = this.skinId === 'repo_original' || this.skinId === 'repo_gold' || this.skinId === 'repo_shadow';
    if (this.vikingShieldHolder) this.vikingShieldHolder.visible = isVikingBackShield;

    // Skema pewarnaan PBR untuk 9 material High-Poly Viking Warrior agar semua 11 Skin mempertahankan relief kulit, baju zirah & normal map!
    // _8: Kepala/tubuh dasar | _9: Sepatu bot | _3: Sabuk & rok zirah | _5: Zirah dada
    // _4: Pelindung bahu | _0: Kerah bulu | _7: Lengan & sarung tangan | wire: Gesper logam | _2: Perisai punggung
    const themes = {
      repo_original: {
        all: 0xffffff, metal: null, rough: null, em: 0x000000, ei: 0,
        trim: role.color, beam: role.color
      },
      repo_gold: {
        all: 0xffe066, skin: 0xf7e3b5, boots: 0xd99b1e,
        metal: 0.86, rough: 0.19, em: 0x6b4500, ei: 0.24,
        trim: 0x22c55e, beam: 0xf5b81d
      },
      repo_shadow: {
        all: 0x2c3952, skin: 0x3b4860, fur: 0x162033, shield: 0x1e2c44,
        metal: 0.78, rough: 0.26, em: 0x005270, ei: 0.34,
        trim: 0x00f0ff, beam: 0x00f0ff
      },
      naruto_uzumaki: {
        all: 0xff8a1f, skin: 0xffe2c6, chest: 0xff7a00, shoulder: 0x222630, fur: 0x1b1e28,
        arms: 0xff8519, belt: 0x2b3040, boots: 0x1d2333,
        em: 0x4a1d00, ei: 0.14, trim: 0xff9f1c, beam: 0xff7a00
      },
      sasuke_uchiha: {
        all: 0xeaf0f8, skin: 0xfae0cc, chest: 0xf1f5f9, shoulder: 0x262f4d, fur: 0x7c3aed,
        arms: 0x1e253d, belt: 0x6d28d9, boots: 0x181e30,
        em: 0x220c45, ei: 0.16, trim: 0x7c3aed, beam: 0x38e8ff
      },
      kakashi_hatake: {
        all: 0x3a7d54, skin: 0xf6d8c0, chest: 0x3b8659, shoulder: 0x2f6b47, fur: 0x223042,
        arms: 0x232d40, belt: 0x202838, boots: 0x1a2230,
        em: 0x0a2e1c, ei: 0.12, trim: 0x4ade80, beam: 0x22c55e
      },
      itachi_uchiha: {
        all: 0x1b1d26, skin: 0xf5d9c4, chest: 0x181920, shoulder: 0x1c1e28, fur: 0xdc2626,
        arms: 0x161820, belt: 0x991b1b, boots: 0x14151c,
        em: 0x3d0808, ei: 0.18, trim: 0xdc2626, beam: 0xdc2626
      },
      wolverine: {
        all: 0xfacc15, skin: 0xf7cfa9, chest: 0xfacc15, shoulder: 0x2563eb, fur: 0x1d4ed8,
        arms: 0xfacc15, belt: 0x1e3a8a, boots: 0x1d4ed8,
        em: 0x3b2c00, ei: 0.14, trim: 0xef4444, beam: 0xfacc15
      },
      cyclops: {
        all: 0x2456c4, skin: 0xf5d1b2, chest: 0x1e4bb8, shoulder: 0xfacc15, fur: 0x1b3f9c,
        arms: 0x2456c4, belt: 0xfacc15, boots: 0xfacc15,
        em: 0x0c1e4a, ei: 0.16, trim: 0xef4444, beam: 0xef4444
      },
      magneto: {
        all: 0xb91c2c, skin: 0xf4d3b6, chest: 0xaa1c28, shoulder: 0x7e22ce, fur: 0x6b21a8,
        arms: 0x991b1b, belt: 0x6b21a8, boots: 0x6b21a8,
        metal: 0.52, rough: 0.32, em: 0x330a3d, ei: 0.2, trim: 0xa855f7, beam: 0xa855f7
      },
      deadpool: {
        all: 0xdc2626, skin: 0xdc2626, chest: 0xdc2626, shoulder: 0x1c1e26, fur: 0x16181f,
        arms: 0xc81e1e, belt: 0x3b2416, boots: 0x181a22,
        em: 0x3b0707, ei: 0.15, trim: 0xffffff, beam: 0xe11d48
      }
    };
    const th = themes[this.skinId] || themes.repo_original;

    this.mTrim.color.setHex(th.trim || 0xd97706);
    this.mTrim.emissive.setHex(th.trim || 0xd97706);
    this.mTrim.emissiveIntensity = 0.72;
    this.mBeam.color.setHex(th.beam || 0xf59e0b);
    this.mShirt.color.setHex(th.chest || th.all || 0x5c4330);
    this.mHead.color.setHex(th.skin || th.all || 0xdab492);
    this.mPants.color.setHex(th.belt || th.boots || 0x3b3532);

    for (const [name, mt] of this.vikingMats.entries()) {
      let col = th.all;
      if (name.includes('_8___Default')) col = th.skin !== undefined ? th.skin : th.all;
      else if (name.includes('_5___Default')) col = th.chest !== undefined ? th.chest : th.all;
      else if (name.includes('_4___Default')) col = th.shoulder !== undefined ? th.shoulder : th.all;
      else if (name.includes('_0___Default')) col = th.fur !== undefined ? th.fur : th.all;
      else if (name.includes('_7___Default')) col = th.arms !== undefined ? th.arms : th.all;
      else if (name.includes('_3___Default')) col = th.belt !== undefined ? th.belt : th.all;
      else if (name.includes('_9___Default')) col = th.boots !== undefined ? th.boots : th.all;
      else if (name.includes('_2___Default')) col = th.shield !== undefined ? th.shield : th.all;
      mt.color.setHex(col);
      mt.metalness = th.metal !== null && th.metal !== undefined ? th.metal : mt.userData.baseMetal;
      mt.roughness = th.rough !== null && th.rough !== undefined ? th.rough : mt.userData.baseRough;
      mt.userData.baseEmissive.setHex(th.em || 0x000000);
      mt.userData.baseEmissiveInt = th.ei || 0;
      mt.emissive.copy(mt.userData.baseEmissive);
      mt.emissiveIntensity = mt.userData.baseEmissiveInt;
      mt.needsUpdate = true;
    }
  }

  _buildSkinAccessories(skinId) {
    // Aksesori 3D HIGH-POLY (24-48 segmen halus!) disesuaikan presisi dengan proporsi Ksatria Viking High-Poly!
    const H = this.skinAccHead;   // headPivot di y=1.775 -> kepala berada di y=0..0.34, wajah depan z=+0.12
    const B = this.skinAccBody;   // body di y=0 -> dada y=1.42, pinggang y=1.02, bahu y=1.64, punggung z=-0.22
    const HL = this.skinAccHandL;
    const HR = this.skinAccHandR;
    const mkMat = (col, o = {}) => new THREE.MeshStandardMaterial({
      color: col,
      roughness: o.r !== undefined ? o.r : 0.36,
      metalness: o.m !== undefined ? o.m : 0.22,
      emissive: o.e || 0x000000,
      emissiveIntensity: o.ei || 0,
      side: o.dbl ? THREE.DoubleSide : THREE.FrontSide,
      transparent: !!o.tr,
      opacity: o.op !== undefined ? o.op : 1
    });
    const addM = (geo, mat, x, y, z, parent, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    if (skinId === 'repo_original') {
      // Cincin aura rune Nordik halus di sabuk mengikuti warna Role aktif
      const role = ROLES[this.roleId] || ROLES.sword;
      const runeMat = mkMat(role.color, { e: role.color, ei: 1.25, m: 0.65, r: 0.2 });
      addM(new THREE.TorusGeometry(0.085, 0.018, 16, 32), runeMat, 0, 1.06, 0.24, B);
      return;
    }

    if (skinId === 'repo_gold') {
      // Mahkota Halo Emas Dewa Nordik High-Poly + permata zamrud dada
      const goldMat = mkMat(0xffe066, { m: 0.94, r: 0.1, e: 0xf5b81d, ei: 1.35 });
      const emMat = mkMat(0x22c55e, { e: 0x16a34a, ei: 1.6, r: 0.12 });
      const halo = addM(new THREE.TorusGeometry(0.32, 0.032, 24, 48), goldMat, 0, 0.52, -0.02, H, Math.PI / 2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addM(new THREE.OctahedronGeometry(0.038, 1), emMat, Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0, halo);
      }
      addM(new THREE.OctahedronGeometry(0.08, 1), emMat, 0, 1.46, 0.24, B);
      this.skinAnim.halo = halo;
      return;
    }

    if (skinId === 'repo_shadow') {
      // Visor Rune Cyber Cyan High-Poly + Sepasang Tanduk Viking Energi Kembar!
      const cyan = mkMat(0x00f0ff, { e: 0x00d8ff, ei: 1.9, r: 0.08 });
      const obs = mkMat(0x162033, { m: 0.85, r: 0.2 });
      const purp = mkMat(0xa855f7, { e: 0xa855f7, ei: 1.7 });
      const visor = addM(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 36, 1, true, -Math.PI * 0.38, Math.PI * 0.76), cyan, 0, 0.21, -0.01, H);
      visor.material.side = THREE.DoubleSide;
      for (const sx of [-1, 1]) {
        // Tanduk Viking melengkung high-poly di kedua sisi helm!
        const horn = addM(new THREE.ConeGeometry(0.048, 0.34, 24), obs, sx * 0.2, 0.34, -0.02, H, -0.15, 0, sx * -0.72);
        addM(new THREE.TorusGeometry(0.046, 0.012, 12, 24), cyan, 0, -0.08, 0, horn, Math.PI / 2);
        addM(new THREE.SphereGeometry(0.036, 16, 12), purp, sx * 0.32, 0.45, -0.05, H);
      }
      const aura = addM(new THREE.TorusGeometry(0.54, 0.024, 16, 48), mkMat(0x00f0ff, { e: 0x00d4ff, ei: 1.4, tr: true, op: 0.65 }), 0, 1.05, 0, B, Math.PI / 2);
      this.skinAnim.halo = aura;
      return;
    }

    if (skinId === 'naruto_uzumaki') {
      const hair = mkMat(0xffd23f, { r: 0.38, m: 0.08, e: 0x6b4a00, ei: 0.15 });
      const navy = mkMat(0x162038, { r: 0.52 });
      const steel = mkMat(0xe2e8f0, { m: 0.9, r: 0.14 });
      const black = mkMat(0x181920, { r: 0.48 });
      const red = mkMat(0xe11d48, { r: 0.35, e: 0x881337, ei: 0.3 });
      // Ikat kepala Konoha High-Poly (36 segmen) + pelat logam + pita melambai
      addM(new THREE.CylinderGeometry(0.185, 0.185, 0.072, 36), navy, 0, 0.26, -0.02, H);
      addM(new THREE.CylinderGeometry(0.194, 0.194, 0.062, 32, 1, true, -0.58, 1.16), steel, 0, 0.26, -0.01, H);
      addM(new THREE.TorusGeometry(0.018, 0.005, 10, 20), black, 0, 0.26, 0.19, H);
      addM(new THREE.BoxGeometry(0.045, 0.24, 0.016), navy, -0.05, 0.16, -0.22, H, 0.38, 0, -0.22);
      addM(new THREE.BoxGeometry(0.045, 0.24, 0.016), navy, 0.05, 0.16, -0.22, H, 0.38, 0, 0.22);
      // Rambut kuning runcing High-Poly (12 helai 18-segmen halus!)
      const spikes = [
        [0, 0.44, 0.01, 0.095, 0.24, 0.15, 0, 0],
        [-0.12, 0.4, 0.04, 0.085, 0.22, 0.22, 0, 0.48],
        [0.12, 0.4, 0.04, 0.085, 0.22, 0.22, 0, -0.48],
        [-0.18, 0.32, 0.02, 0.08, 0.2, 0.1, 0, 0.88],
        [0.18, 0.32, 0.02, 0.08, 0.2, 0.1, 0, -0.88],
        [0, 0.38, -0.14, 0.1, 0.24, -0.68, 0, 0],
        [-0.13, 0.34, -0.12, 0.085, 0.21, -0.55, 0, 0.5],
        [0.13, 0.34, -0.12, 0.085, 0.21, -0.55, 0, -0.5],
        [-0.08, 0.33, 0.14, 0.06, 0.16, 0.82, 0, 0.28],
        [0.08, 0.33, 0.14, 0.06, 0.16, 0.82, 0, -0.28]
      ];
      for (const [x, y, z, r, h, rx, ry, rz] of spikes) {
        addM(new THREE.ConeGeometry(r, h, 18), hair, x, y, z, H, rx, ry, rz);
      }
      // Lambang spiral Uzumaki merah punggung + Cincin Chakra Kurama High-Poly berputar!
      addM(new THREE.TorusGeometry(0.14, 0.024, 16, 36), red, 0, 1.38, -0.25, B);
      const chakra = addM(new THREE.TorusGeometry(0.56, 0.028, 16, 48), mkMat(0xff7a00, { e: 0xff5500, ei: 1.7, tr: true, op: 0.78 }), 0, 1.08, 0, B, Math.PI / 2);
      const orbMat = mkMat(0xffb703, { e: 0xff6b00, ei: 2.0 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        addM(new THREE.SphereGeometry(0.055, 16, 12), orbMat, Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0, chakra);
      }
      this.skinAnim.halo = chakra;
      return;
    }

    if (skinId === 'sasuke_uchiha') {
      const hair = mkMat(0x161b2c, { r: 0.35, m: 0.16 });
      const purple = mkMat(0x7c3aed, { r: 0.42, e: 0x4c1d95, ei: 0.3 });
      const sharingan = mkMat(0xef4444, { e: 0xdc2626, ei: 2.0 });
      // Mata Sharingan merah menyala + rambut tajam High-Poly ala Sasuke
      for (const sx of [-0.055, 0.055]) addM(new THREE.SphereGeometry(0.022, 16, 12), sharingan, sx, 0.21, 0.135, H);
      addM(new THREE.SphereGeometry(0.185, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.22, -0.02, H);
      for (const [x, y, z, r, h, rx, rz] of [
        [0, 0.38, -0.16, 0.1, 0.28, -1.05, 0],
        [-0.12, 0.34, -0.17, 0.085, 0.24, -0.95, 0.45],
        [0.12, 0.34, -0.17, 0.085, 0.24, -0.95, -0.45],
        [-0.16, 0.27, -0.13, 0.075, 0.2, -0.75, 0.85],
        [0.16, 0.27, -0.13, 0.075, 0.2, -0.75, -0.85],
        [-0.15, 0.16, 0.1, 0.045, 0.22, 0.15, 0.18],
        [0.15, 0.16, 0.1, 0.045, 0.22, 0.15, -0.18]
      ]) {
        addM(new THREE.ConeGeometry(r, h, 18), hair, x, y, z, H, rx, 0, rz);
      }
      // Sabuk tali ungu Shimenawa High-Poly (36 segmen) + kipas Uchiha punggung + petir Chidori!
      addM(new THREE.TorusGeometry(0.28, 0.058, 20, 36), purple, 0, 1.04, 0, B, Math.PI / 2);
      addM(new THREE.SphereGeometry(0.11, 20, 14), purple, 0, 1.04, -0.3, B);
      addM(new THREE.CircleGeometry(0.13, 28), mkMat(0xdc2626, { dbl: true, e: 0x7f1d1d, ei: 0.4 }), 0, 1.44, -0.26, B);
      const chidori = new THREE.Group();
      HR.add(chidori);
      const spMat = mkMat(0x38e8ff, { e: 0x00d8ff, ei: 2.2 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addM(new THREE.OctahedronGeometry(0.048, 1), spMat, Math.cos(a) * 0.2, 0.06, Math.sin(a) * 0.2, chidori);
      }
      this.skinAnim.orbit = chidori;
      return;
    }

    if (skinId === 'kakashi_hatake') {
      const silver = mkMat(0xe2e8f0, { r: 0.36, m: 0.12 });
      const navy = mkMat(0x162033, { r: 0.52 });
      const steel = mkMat(0xdce6f2, { m: 0.9, r: 0.14 });
      const red = mkMat(0xdc2626, { e: 0x991b1b, ei: 0.6 });
      // Masker ninja High-Poly + ikat kepala miring menutup satu mata + mata Sharingan kiri!
      addM(new THREE.CylinderGeometry(0.178, 0.165, 0.14, 32), navy, 0, 0.1, -0.01, H);
      addM(new THREE.SphereGeometry(0.022, 16, 12), mkMat(0xef4444, { e: 0xdc2626, ei: 2.0 }), 0.055, 0.21, 0.135, H);
      const hb = new THREE.Group();
      hb.position.set(0, 0.245, -0.01);
      hb.rotation.z = 0.24;
      H.add(hb);
      addM(new THREE.CylinderGeometry(0.19, 0.19, 0.085, 36), navy, 0, 0, 0, hb);
      addM(new THREE.CylinderGeometry(0.198, 0.198, 0.068, 32, 1, true, -0.55, 1.1), steel, 0, 0, 0.005, hb);
      // Rambut perak miring High-Poly
      for (const [x, y, z, r, h, rx, rz] of [
        [-0.04, 0.45, -0.01, 0.11, 0.28, -0.1, 0.38],
        [-0.14, 0.41, 0.04, 0.09, 0.24, 0.1, 0.65],
        [0.08, 0.43, -0.03, 0.095, 0.25, -0.2, 0.18],
        [-0.1, 0.38, -0.12, 0.09, 0.24, -0.55, 0.45],
        [0.07, 0.36, -0.14, 0.085, 0.22, -0.65, 0.05]
      ]) {
        addM(new THREE.ConeGeometry(r, h, 18), silver, x, y, z, H, rx, 0, rz);
      }
      addM(new THREE.TorusGeometry(0.13, 0.022, 16, 36), red, 0, 1.4, -0.25, B);
      return;
    }

    if (skinId === 'itachi_uchiha') {
      const hair = mkMat(0x111218, { r: 0.35 });
      const navy = mkMat(0x1a1d28, { r: 0.48 });
      const steel = mkMat(0xdce6f2, { m: 0.9, r: 0.14 });
      const cloak = mkMat(0x111217, { r: 0.55, dbl: true });
      const red = mkMat(0xdc2626, { e: 0x991b1b, ei: 0.65, r: 0.32 });
      // Mata Mangekyo Sharingan + ikat kepala tergores + kuncir rambut High-Poly
      for (const sx of [-0.055, 0.055]) addM(new THREE.SphereGeometry(0.024, 16, 12), mkMat(0xff1e2e, { e: 0xdc2626, ei: 2.2 }), sx, 0.21, 0.135, H);
      addM(new THREE.CylinderGeometry(0.186, 0.186, 0.072, 36), navy, 0, 0.26, -0.02, H);
      addM(new THREE.CylinderGeometry(0.194, 0.194, 0.062, 32, 1, true, -0.55, 1.1), steel, 0, 0.26, -0.01, H);
      addM(new THREE.BoxGeometry(0.18, 0.012, 0.03), hair, 0, 0.26, 0.19, H);
      addM(new THREE.SphereGeometry(0.185, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.22, -0.02, H);
      addM(new THREE.ConeGeometry(0.065, 0.3, 18), hair, 0, 0.12, -0.22, H, -0.35, 0, 0);
      // Kerah tinggi Akatsuki & Jubah berkibar High-Poly berawan merah 3D!
      addM(new THREE.CylinderGeometry(0.29, 0.27, 0.24, 36, 1, true), cloak, 0, 1.72, -0.01, B);
      addM(new THREE.CylinderGeometry(0.272, 0.254, 0.21, 36, 1, true), red, 0, 1.72, -0.01, B);
      const cape = addM(new THREE.PlaneGeometry(0.84, 1.24, 12, 12), cloak, 0, 1.06, -0.26, B, 0.16, Math.PI, 0);
      for (const [cx, cy] of [[-0.18, 0.22], [0.18, -0.06], [0, -0.32]]) {
        addM(new THREE.SphereGeometry(0.065, 16, 12), red, cx, cy, 0.03, cape);
        addM(new THREE.SphereGeometry(0.048, 14, 10), red, cx - 0.055, cy - 0.015, 0.03, cape);
        addM(new THREE.SphereGeometry(0.048, 14, 10), red, cx + 0.055, cy - 0.015, 0.03, cape);
      }
      this.skinAnim.cape = cape;
      return;
    }

    if (skinId === 'wolverine') {
      const black = mkMat(0x11131a, { r: 0.32, m: 0.2 });
      const whiteGlow = mkMat(0xffffff, { e: 0xffffff, ei: 1.5 });
      const red = mkMat(0xdc2626, { r: 0.35 });
      const gold = mkMat(0xfacc15, { m: 0.78, r: 0.2 });
      const adamantium = mkMat(0xf1f5f9, { m: 0.96, r: 0.06, e: 0x94a3b8, ei: 0.45 });
      // Topeng sayap hitam High-Poly khas Wolverine + mata putih menyala
      for (const sx of [-1, 1]) {
        addM(new THREE.ConeGeometry(0.085, 0.36, 16), black, sx * 0.21, 0.32, 0.02, H, -0.25, 0, sx * -0.58);
        addM(new THREE.SphereGeometry(0.026, 16, 12), whiteGlow, sx * 0.06, 0.21, 0.135, H).scale.set(1.3, 0.75, 0.6);
      }
      addM(new THREE.TorusGeometry(0.28, 0.04, 16, 36), red, 0, 1.04, 0, B, Math.PI / 2);
      addM(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 24), gold, 0, 1.04, 0.29, B, Math.PI / 2);
      // 6 CAKAR ADAMANTIUM HIGH-POLY MENGILAP (3 bilah tajam di tangan kiri + 3 di tangan kanan!)
      for (const handG of [HL, HR]) {
        for (const cx of [-0.055, 0, 0.055]) {
          addM(new THREE.BoxGeometry(0.016, 0.48, 0.048), adamantium, cx, -0.22, 0.09, handG, 0.18, 0, 0);
        }
      }
      return;
    }

    if (skinId === 'cyclops') {
      const gold = mkMat(0xfacc15, { m: 0.82, r: 0.18 });
      const ruby = mkMat(0xff1e2e, { e: 0xff0022, ei: 2.5, r: 0.06 });
      const red = mkMat(0xdc2626, { r: 0.32 });
      // Visor Ruby-Quartz melengkung High-Poly!
      addM(new THREE.CylinderGeometry(0.192, 0.192, 0.095, 36, 1, true, -0.72, 1.44), gold, 0, 0.21, -0.01, H);
      addM(new THREE.CylinderGeometry(0.198, 0.198, 0.052, 36, 1, true, -0.64, 1.28), ruby, 0, 0.21, -0.005, H);
      // Sabuk selempang emas dada + logo X merah High-Poly
      addM(new THREE.TorusGeometry(0.28, 0.042, 16, 36), gold, 0, 1.04, 0, B, Math.PI / 2);
      addM(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 24), red, 0, 1.45, 0.24, B, Math.PI / 2);
      addM(new THREE.BoxGeometry(0.14, 0.028, 0.05), gold, 0, 1.45, 0.25, B, 0, 0, Math.PI / 4);
      addM(new THREE.BoxGeometry(0.14, 0.028, 0.05), gold, 0, 1.45, 0.25, B, 0, 0, -Math.PI / 4);
      return;
    }

    if (skinId === 'magneto') {
      const crimson = mkMat(0xaa1c28, { m: 0.72, r: 0.2 });
      const purple = mkMat(0x7e22ce, { m: 0.42, r: 0.3, dbl: true });
      const metalShard = mkMat(0xe2e8f0, { m: 0.94, r: 0.08, e: 0xa855f7, ei: 0.75 });
      // Helm bertanduk High-Poly (36 segmen) + pelindung pipi + jubah ungu megah + 6 serpihan logam mengorbit!
      addM(new THREE.SphereGeometry(0.205, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.58), crimson, 0, 0.22, -0.02, H);
      addM(new THREE.BoxGeometry(0.06, 0.22, 0.18), crimson, -0.17, 0.14, 0.04, H);
      addM(new THREE.BoxGeometry(0.06, 0.22, 0.18), crimson, 0.17, 0.14, 0.04, H);
      addM(new THREE.CylinderGeometry(0.212, 0.212, 0.065, 36, 1, true, -0.75, 1.5), purple, 0, 0.27, -0.01, H);
      addM(new THREE.ConeGeometry(0.052, 0.18, 16), purple, -0.15, 0.37, 0.1, H, 0.2, 0, 0.45);
      addM(new THREE.ConeGeometry(0.052, 0.18, 16), purple, 0.15, 0.37, 0.1, H, 0.2, 0, -0.45);
      const cape = addM(new THREE.PlaneGeometry(0.88, 1.32, 12, 12), purple, 0, 1.06, -0.26, B, 0.18, Math.PI, 0);
      this.skinAnim.cape = cape;
      const orbG = new THREE.Group();
      orbG.position.y = 1.25;
      B.add(orbG);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addM(new THREE.OctahedronGeometry(0.085, 1), metalShard, Math.cos(a) * 0.72, (i % 2 ? 0.22 : -0.16), Math.sin(a) * 0.72, orbG);
      }
      this.skinAnim.orbit = orbG;
      return;
    }

    if (skinId === 'deadpool') {
      const black = mkMat(0x111218, { r: 0.38 });
      const whiteGlow = mkMat(0xffffff, { e: 0xffffff, ei: 1.4 });
      const brown = mkMat(0x5c3820, { r: 0.55 });
      const silver = mkMat(0xe2e8f0, { m: 0.92, r: 0.12 });
      const red = mkMat(0xdc2626, { r: 0.35 });
      // Topeng Deadpool High-Poly: bercak hitam + mata putih ekspresif
      for (const sx of [-0.062, 0.062]) {
        const patch = addM(new THREE.SphereGeometry(0.056, 20, 14), black, sx, 0.21, 0.12, H);
        patch.scale.set(0.95, 1.35, 0.55);
        addM(new THREE.SphereGeometry(0.025, 16, 12), whiteGlow, sx, 0.21, 0.15, H).scale.set(1.2, 0.85, 0.5);
      }
      addM(new THREE.TorusGeometry(0.28, 0.045, 16, 36), brown, 0, 1.04, 0, B, Math.PI / 2);
      addM(new THREE.CylinderGeometry(0.072, 0.072, 0.04, 24), red, 0, 1.04, 0.29, B, Math.PI / 2);
      // SEPASANG KATANA HIGH-POLY MENYILANG (X) DI PUNGGUNG DEADPOOL!
      for (const ang of [0.58, -0.58]) {
        const kat = new THREE.Group();
        kat.position.set(0, 1.4, -0.26);
        kat.rotation.z = ang;
        B.add(kat);
        addM(new THREE.BoxGeometry(0.058, 1.06, 0.036), black, 0, -0.06, 0, kat);
        addM(new THREE.CylinderGeometry(0.065, 0.065, 0.022, 20), silver, 0, 0.47, 0, kat);
        addM(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 16), red, 0, 0.64, 0, kat);
      }
    }
  }

  reset(pos, yaw) {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.facing = yaw;
    this.root.rotation.set(0, yaw, 0);
    this.root.scale.setScalar(1);
    this.body.rotation.set(0, 0, 0);
    this.onGround = true;
    this.inWater = false;
    this.swimPhase = 0;
    if (this.swimRing) this.swimRing.visible = false;
    this.groundY = pos.y;
    this.defeatT = -1;
    this.attackT = 1;
    this.flinchT = 0;
    this.installT = 0;
    this.speedBuffT = 0;
    this.invulnT = 0;
    this.aimHold = 0;
    this.guardPose = 0;
    this.stamina = 100;
    this.exhausted = false;
    this.hp = this.maxHp;
  }

  getHandWorldPos(side, out = new THREE.Vector3()) {
    if (this.firstPerson) {
      const fx = Math.sin(this.facing);
      const fz = Math.cos(this.facing);
      const rx = -Math.cos(this.facing);
      const rz = Math.sin(this.facing);
      const s = side === 'left' ? -0.45 : 0.45;
      return out.set(this.pos.x + fx * 0.4 + rx * s, this.pos.y + 1.4, this.pos.z + fz * 0.4 + rz * s);
    }
    const hand = side === 'left' ? this.handL : this.handR;
    return hand.getWorldPosition(out);
  }

  playAttack(durScale = 1) {
    this.attackT = 0;
    this.attackDurCur = this.attackDur * durScale;
    if (this.attackStyle === 'assassin' || this.attackStyle === 'sword') this.attackSide = 1 - this.attackSide;
    if (this.attackStyle === 'marksman') this.aimHold = 0.8;
  }
  playInstall() { this.installT = 0.9; }
  flinch() { this.flinchT = 0.25; this.mFlash = 0.15; }
  playDefeat() { if (this.defeatT < 0) this.defeatT = 0; }
  get isDefeated() { return this.defeatT >= 0; }
  setFirstPerson(fp) {
    this.firstPerson = fp;
    this.root.visible = !fp;
    this.blob.visible = !fp;
  }

  // opts: { stats, canMove, faceCamera, speedMul }
  update(dt, input, camYaw, colliders, opts) {
    this.time += dt;
    const stats = opts.stats;
    if (this.defeatT >= 0) {
      this.defeatT += dt;
      this.vel.x = 0;
      this.vel.z = 0;
      this.vel.y -= GRAVITY * dt;
      this._moveAndCollide(dt, colliders);
      this._animate(dt);
      return;
    }

    let f = 0;
    let s = 0;
    if (opts.canMove) {
      if (input.down('KeyW') || input.down('ArrowUp')) f += 1;
      if (input.down('KeyS') || input.down('ArrowDown')) f -= 1;
      if (input.down('KeyD') || input.down('ArrowRight')) s += 1;
      if (input.down('KeyA') || input.down('ArrowLeft')) s -= 1;
      // Gabungkan analog Left Stick controller (gerak halus 360°)
      f += -input.gpMoveY;
      s += input.gpMoveX;
    }
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    const rx = -Math.cos(camYaw);
    const rz = Math.sin(camYaw);
    let mx = fx * f + rx * s;
    let mz = fz * f + rz * s;
    const ml = Math.hypot(mx, mz);
    const moveMag = Math.min(1, ml);
    if (ml > 1) { mx /= ml; mz /= ml; }
    this.moving = ml > 0.08;

    // Stamina: sprint menguras 22/detik, regen 18/detik setelah jeda 0.8 detik.
    const wantSprint = opts.canMove && this.moving && (input.down('ShiftLeft') || input.down('ShiftRight') || input.gpSprint);
    this.flying = !!opts.flyMode;

    if (this.flying) {
      // HIMTI Admin Fly Mode: bebas terbang 3D tanpa gravitasi (Spasi naik, Ctrl/Z turun, Shift turbo)
      this.onGround = false;
      this.inWater = false;
      this.sprinting = wantSprint;
      this.stamina = 100;
      this.exhausted = false;
      const flyMul = opts.flySpeed || 1.8;
      const hSpeed = (wantSprint ? 22 : 12.5) * flyMul * (moveMag > 0.08 ? moveMag : 1);
      const vSpeed = (wantSprint ? 17 : 11) * flyMul;
      const dirX = ml > 0.08 ? mx / ml : 0;
      const dirZ = ml > 0.08 ? mz / ml : 0;
      let vyGoal = 0;
      if (opts.canMove) {
        if (input.down('Space') || input.gpJumpDown) vyGoal += vSpeed;
        if (input.down('ControlLeft') || input.down('ControlRight') || input.down('KeyZ') || input.gpDescendDown) vyGoal -= vSpeed;
      }
      const fk = Math.min(1, 11 * dt);
      this.vel.x += (dirX * hSpeed - this.vel.x) * fk;
      this.vel.z += (dirZ * hSpeed - this.vel.z) * fk;
      this.vel.y += (vyGoal - this.vel.y) * fk;

      if (opts.aimYaw !== undefined && opts.aimYaw !== null) this.facing = lerpAngle(this.facing, opts.aimYaw, Math.min(1, dt * 20));
      else if (opts.faceCamera) this.facing = lerpAngle(this.facing, camYaw, Math.min(1, dt * 20));
      else if (this.moving) this.facing = lerpAngle(this.facing, Math.atan2(mx, mz), Math.min(1, dt * 14));
      this.facing = wrapAngle(this.facing);
      this.root.rotation.y = this.facing;

      this.pos.x += this.vel.x * dt;
      this.pos.y += this.vel.y * dt;
      this.pos.z += this.vel.z * dt;
      this.pos.y = clamp(this.pos.y, 0.2, 95);
      this.groundY = 0;
    } else {
      const water = opts.water || null;
      if (water) this._swimSeaY = water.seaY;
      const overOceanNow = !!(water && this.pos.z < water.shoreZ);
      if (!overOceanNow && this.inWater) this.inWater = false;

      if (this.stamina <= 0) this.exhausted = true;
      if (this.exhausted && this.stamina >= 20) this.exhausted = false;
      this.sprinting = wantSprint && !this.exhausted && this.stamina > 0;
      if (this.sprinting) {
        this.stamina = Math.max(0, this.stamina - (this.inWater ? 16 : 22) * dt);
        this.staminaDelay = 0.8;
      } else if (this.staminaDelay > 0) {
        this.staminaDelay -= dt;
      } else {
        this.stamina = Math.min(100, this.stamina + 18 * dt);
      }

      let speed = this.inWater
        ? (this.sprinting ? 10.8 : 6.6) * (moveMag > 0.08 ? moveMag : 1)
        : (this.sprinting ? stats.sprintSpeed : stats.moveSpeed) * (moveMag > 0.08 ? moveMag : 1);
      if (this.speedBuffT > 0) speed *= 1.3;
      if (opts.speedMul) speed *= opts.speedMul;
      const accel = this.inWater ? 7.5 : (this.onGround ? 16 : 6);
      const k = Math.min(1, accel * dt);
      const dirX = ml > 0.08 ? mx / ml : 0;
      const dirZ = ml > 0.08 ? mz / ml : 0;
      this.vel.x += (dirX * speed - this.vel.x) * k;
      this.vel.z += (dirZ * speed - this.vel.z) * k;

      if (opts.aimYaw !== undefined && opts.aimYaw !== null) this.facing = lerpAngle(this.facing, opts.aimYaw, Math.min(1, dt * 20));
      else if (opts.faceCamera) this.facing = lerpAngle(this.facing, camYaw, Math.min(1, dt * 20));
      else if (this.moving) this.facing = lerpAngle(this.facing, Math.atan2(mx, mz), Math.min(1, dt * 14));
      this.facing = wrapAngle(this.facing);
      this.root.rotation.y = this.facing;

      if (this.onGround || this.inWater) this.jumpsUsed = 0;
      let justWaterLeaped = false;
      if (opts.canMove && input.wasPressed('Space')) {
        if (this.inWater) {
          // Lompatan air bertenaga agar mudah naik ke bebatuan karang, dermaga, atau pantai pulau!
          this.vel.y = 11.4;
          this.inWater = false;
          this.onGround = false;
          this.jumpsUsed = 1;
          justWaterLeaped = true;
          if (this.onWaterSplash) this.onWaterSplash(0.65);
          if (this.onJump) this.onJump();
        } else if (this.onGround) {
          this.vel.y = JUMP_VELOCITY;
          this.onGround = false;
          this.jumpsUsed = 1;
          if (this.onJump) this.onJump();
        } else if (this.roleId === 'sword' && this.jumpsUsed < 2) {
          // Double Jump khusus alat Sword (Blades of Chaos) di udara!
          this.vel.y = JUMP_VELOCITY * 0.98;
          this.jumpsUsed = 2;
          this.doubleFlipT = 0.42;
          if (this.onDoubleJump) this.onDoubleJump();
          else if (this.onJump) this.onJump();
        }
      }
      if (this.doubleFlipT > 0) this.doubleFlipT = Math.max(0, this.doubleFlipT - dt);

      if (this.inWater && water) {
        // Gaya apung alami di permukaan laut berombak
        const targetY = water.swimY + Math.sin(this.time * 2.8) * 0.08;
        this.vel.y += ((targetY - this.pos.y) * 9.5 - this.vel.y * 5.2) * dt;
        this.onGround = false;
      } else {
        this.vel.y -= GRAVITY * dt;
        if (this.vel.y < -40) this.vel.y = -40;
      }

      const wasInWater = this.inWater;
      const fallSpd = -this.vel.y;
      this._moveAndCollide(dt, colliders, water);
      if (this.onGround) {
        this.jumpsUsed = 0;
        if (!water || this.pos.y > water.swimY + 0.35) this.inWater = false;
      }

      // Deteksi tercebur ke lautan & batasan berenang aman (tidak tembus bawah daratan Hub!)
      if (water) {
        const nowOverOcean = this.pos.z < water.shoreZ;
        if (nowOverOcean) {
          if (this.pos.x < water.minX) this.pos.x = water.minX;
          else if (this.pos.x > water.maxX) this.pos.x = water.maxX;
          if (this.pos.z < water.minZ) this.pos.z = water.minZ;

          if (!justWaterLeaped && !this.onGround && this.pos.y <= water.swimY + 0.16) {
            this.inWater = true;
            if (this.pos.y < water.swimY - 0.55) {
              this.pos.y = water.swimY - 0.55;
              if (this.vel.y < 0) this.vel.y *= 0.25;
            }
            if (!wasInWater && this.onWaterSplash) {
              this.onWaterSplash(Math.min(1.8, Math.max(0.55, fallSpd / 11)));
            }
          }
          // Cegah berenang masuk ke bawah tanah daratan Hub di sisi luar pantai barat/timur (|x| > 84)
          if (this.inWater && Math.abs(this.pos.x) > 84.0 && this.pos.z > water.shoreZ - 2.6) {
            this.pos.z = water.shoreZ - 2.6;
          }
        } else {
          this.inWater = false;
        }
      }
    }

    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.inWater) {
      if (hs > 0.7) {
        const prev = Math.floor(this.swimPhase / Math.PI);
        this.swimPhase += dt * (this.sprinting ? 8.2 : 5.4);
        if (Math.floor(this.swimPhase / Math.PI) !== prev && this.onSwimStroke) {
          this.onSwimStroke(this.sprinting);
        }
      } else {
        this.swimPhase += dt * 2.2;
      }
    } else if (this.onGround && hs > 1) {
      const prev = Math.floor(this.phase / Math.PI);
      this.phase += dt * hs * 1.7;
      if (Math.floor(this.phase / Math.PI) !== prev && this.onFootstep) this.onFootstep(this.sprinting);
    } else if (hs <= 1) {
      this.phase = 0;
    }

    if (this.attackT < 1) this.attackT = Math.min(1, this.attackT + dt / (this.attackDurCur || this.attackDur));
    if (this.aimHold > 0) this.aimHold -= dt;
    if (this.flinchT > 0) this.flinchT = Math.max(0, this.flinchT - dt);
    if (this.landT > 0) this.landT = Math.max(0, this.landT - dt);
    if (this.installT > 0) this.installT = Math.max(0, this.installT - dt);
    if (this.speedBuffT > 0) this.speedBuffT = Math.max(0, this.speedBuffT - dt);
    if (this.invulnT > 0) this.invulnT = Math.max(0, this.invulnT - dt);
    if (this.guardPose > 0) this.guardPose = Math.max(0, this.guardPose - dt);

    this._animate(dt);
  }

  _moveAndCollide(dt, colliders, water = null) {
    const p = this.pos;
    const v = this.vel;
    const r = PLAYER_RADIUS;
    p.x += v.x * dt;
    p.z += v.z * dt;
    // Query Spatial Hash Grid 1x per frame di sekitar AABB pemain (O(1) vs 4x full scan semua collider!)
    const pad = r + 1.25;
    const nearCols = queryCollidersAABB(colliders, p.x - pad, p.z - pad, p.x + pad, p.z + pad, this._colBuf);
    const nLen = nearCols.length;
    const r2 = r * r;
    const stepH = this.inWater ? 0.95 : STEP_HEIGHT;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < nLen; i++) {
        const b = nearCols[i];
        if (b.max.y <= p.y + stepH || b.min.y >= p.y + PLAYER_HEIGHT) continue;
        const cx = clamp(p.x, b.min.x, b.max.x);
        const cz = clamp(p.z, b.min.z, b.max.z);
        const dx = p.x - cx;
        const dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          p.x += nx * (r - d);
          p.z += nz * (r - d);
          const vn = v.x * nx + v.z * nz;
          if (vn < 0) { v.x -= vn * nx; v.z -= vn * nz; }
        } else {
          const left = p.x - b.min.x;
          const right = b.max.x - p.x;
          const back = p.z - b.min.z;
          const front = b.max.z - p.z;
          const m = Math.min(left, right, back, front);
          if (m === left) p.x = b.min.x - r;
          else if (m === right) p.x = b.max.x + r;
          else if (m === back) p.z = b.min.z - r;
          else p.z = b.max.z + r;
        }
      }
    }

    const wasGround = this.onGround;
    const oldY = p.y;
    p.y += v.y * dt;

    // Langit-langit
    if (v.y > 0) {
      for (let i = 0; i < nLen; i++) {
        const b = nearCols[i];
        if (b.min.y < oldY + PLAYER_HEIGHT - 0.01 || b.min.y > p.y + PLAYER_HEIGHT) continue;
        if (this._overlapXZ(b, r * 0.8)) {
          p.y = b.min.y - PLAYER_HEIGHT;
          v.y = 0;
        }
      }
    }

    // Tanah (di atas lautan terbuka z < shoreZ tidak ada lantai y = 0 sehingga bisa jatuh tercebur & berenang!)
    const overOcean = !!(water && p.z < water.shoreZ);
    let ground = overOcean ? -7.0 : 0;
    for (let i = 0; i < nLen; i++) {
      const b = nearCols[i];
      if (b.max.y > p.y + stepH + 0.01 || b.max.y <= ground) continue;
      if (this._overlapXZ(b, r * 0.72)) ground = b.max.y;
    }
    if (v.y <= 0 && p.y <= ground) {
      if (!wasGround && v.y < -6 && this.onLand) this.onLand(-v.y);
      if (!wasGround) this.landT = 0.15;
      p.y = ground;
      v.y = 0;
      this.onGround = true;
    } else if (wasGround && v.y <= 0 && p.y - ground <= stepH) {
      p.y = ground;
      v.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }
    this.groundY = ground;
  }

  _overlapXZ(b, r) {
    const p = this.pos;
    const cx = clamp(p.x, b.min.x, b.max.x);
    const cz = clamp(p.z, b.min.z, b.max.z);
    const dx = p.x - cx;
    const dz = p.z - cz;
    return dx * dx + dz * dz < r * r;
  }

  _animate(dt) {
    const v = this.vel;
    const hs = Math.hypot(v.x, v.z);
    const amt = Math.min(1, hs / 6);
    const run = this.sprinting && hs > 1;
    const amp = run ? 1.05 : 0.7;
    const sw = Math.sin(this.phase) * amp * amt;
    const T = this._t;
    T.legL = sw;
    T.legR = -sw;
    T.armLx = -sw * 0.85 + this.restL;
    T.armRx = sw * 0.85 + this.restR;
    T.armLz = 0.07;
    T.armRz = -0.07;
    T.twist = 0;
    T.headX = 0;
    T.lean = run ? 0.24 : amt * 0.06;
    if (hs < 0.4) {
      const b = Math.sin(this.time * 2.2);
      T.bodyY = b * 0.025;
      T.armLz = 0.07 + b * 0.03;
      T.armRz = -T.armLz;
    } else {
      T.bodyY = Math.abs(Math.sin(this.phase)) * 0.07 * amt;
    }

    if (this.inWater) {
      // Animasi Berenang 3D realistis (gaya bebas / gaya dada saat bergerak, mengapung treading water saat diam!)
      const activeSwim = hs > 0.7;
      const sp = this.swimPhase;
      if (activeSwim) {
        const stroke = Math.sin(sp);
        const strokeC = Math.cos(sp);
        T.lean = 1.05;
        T.headX = -0.78;
        T.bodyY = 0.08 + strokeC * 0.05;
        T.armLx = -1.65 + stroke * 1.35;
        T.armRx = -1.65 - stroke * 1.35;
        T.armLz = 0.55 + Math.abs(strokeC) * 0.42;
        T.armRz = -0.55 - Math.abs(strokeC) * 0.42;
        T.legL = 0.35 + Math.sin(sp * 2.0) * 0.52;
        T.legR = 0.35 - Math.sin(sp * 2.0) * 0.52;
        T.twist = stroke * 0.22;
      } else {
        const tread = Math.sin(sp);
        T.lean = 0.18;
        T.headX = -0.1;
        T.bodyY = tread * 0.06;
        T.armLx = -0.95 + tread * 0.28;
        T.armRx = -0.95 - tread * 0.28;
        T.armLz = 0.65 + Math.cos(sp) * 0.25;
        T.armRz = -0.65 - Math.cos(sp) * 0.25;
        T.legL = 0.25 + tread * 0.32;
        T.legR = 0.25 - tread * 0.32;
      }
    } else if (this.flying) {
      // Pose melayang / terbang halus ala superhero HIMTI Admin!
      T.legL = 0.22 + Math.min(0.45, hs * 0.025);
      T.legR = 0.38 + Math.min(0.45, hs * 0.025);
      T.armLx = this.restL - 0.15;
      T.armRx = this.restR - 0.15;
      T.armLz = 0.32;
      T.armRz = -0.32;
      T.lean = Math.min(0.62, hs * 0.032);
      T.bodyY = Math.sin(this.time * 4.5) * 0.13;
    } else if (!this.onGround) {
      if (v.y > 0) { // tekuk
        T.legL = -0.8; T.legR = -0.35;
        T.armLx = -2.5; T.armRx = -2.5; T.armLz = 0.25; T.armRz = -0.25;
      } else { // rentang
        T.legL = 0.25; T.legR = -0.25;
        T.armLx = -0.5; T.armRx = -0.5; T.armLz = 0.95; T.armRz = -0.95;
      }
      T.lean = 0.05;
      T.bodyY = 0;
    }

    const carry = this.carrying || this.installT > 0;
    if (carry) {
      if (this.installT > 0) {
        const w = Math.sin(this.time * 18) * 0.15;
        T.armLx = -1.5 + w; T.armRx = -1.5 - w; T.armLz = -0.15; T.armRz = 0.15;
      } else {
        T.armLx = -2.95; T.armRx = -2.95; T.armLz = 0.18; T.armRz = -0.18;
      }
    }
    this.carryBox.visible = this.carrying && this.installT <= 0;
    if (this.carryBox.visible) this.carryBox.rotation.y = Math.sin(this.time * 2) * 0.2;
    if (this.weapon) {
      this.weapon.right.visible = !carry && !this.hideRightBlade;
      if (this.weapon.left) this.weapon.left.visible = !carry && !this.hideLeftBlade;
      if (this.weapon.orb) {
        this.weapon.orb.rotation.y += dt * 3;
        const sc = 1 + Math.sin(this.time * 6) * 0.12 + (this.attackT < 1 ? 0.4 * Math.sin(this.attackT * Math.PI) : 0);
        this.weapon.orb.scale.setScalar(sc);
      }
      // Animasi Aura Petir Mjolnir
      if (this.weapon.bolts && this.weapon.right.visible) {
        const shell = this.weapon.bolts[0];
        shell.material.opacity = 0.24 + 0.16 * Math.abs(Math.sin(this.time * 16));
        shell.scale.set(1.15 + Math.sin(this.time * 22) * 0.08, 0.72, 0.75);
        for (let b = 1; b < this.weapon.bolts.length; b++) {
          const line = this.weapon.bolts[b];
          const pos = line.geometry.attributes.position.array;
          for (let k = 0; k < 6; k++) {
            const frac = k / 5;
            const ang = b * 1.57 + this.time * 9 + frac * 3.1;
            const r = 0.34 + Math.random() * 0.18;
            pos[k * 3] = Math.cos(ang) * r;
            pos[k * 3 + 1] = (frac - 0.5) * 0.48 + (Math.random() - 0.5) * 0.12;
            pos[k * 3 + 2] = Math.sin(ang) * r;
          }
          line.geometry.attributes.position.needsUpdate = true;
        }
      }
      // Animasi kilau Kacamata Laser Ruby-Quartz Cyclops
      if (this.weapon.visorMat) {
        this.weapon.visorMat.emissiveIntensity = this.attackT < 1
          ? 2.4 + Math.sin(this.attackT * Math.PI) * 3.6
          : 2.0 + Math.sin(this.time * 5) * 0.35;
      }
      // Animasi Aura Api Blades of Chaos
      if (this.weapon.flames && (this.weapon.right.visible || (this.weapon.left && this.weapon.left.visible))) {
        for (let i = 0; i < this.weapon.flames.length; i++) {
          const fl = this.weapon.flames[i];
          const p = 0.85 + Math.sin(this.time * 22 + i * 1.9) * 0.25;
          fl.scale.y = p;
          if (fl.userData.baseY !== undefined) {
            fl.position.y = fl.userData.baseY + Math.sin(this.time * 18 + i) * 0.03;
          }
        }
      }
    }

    let snap = false;
    if (!carry && this.attackT < 1) {
      snap = true;
      const t = this.attackT;
      const s = Math.sin(t * Math.PI);
      switch (this.attackStyle) {
        case 'assassin': {
          const sign = this.attackSide ? 1 : -1;
          const ax = -2.4 + t * 2.8;
          const az = sign * (0.9 - t * 1.6);
          if (this.attackSide) { T.armLx = ax; T.armLz = az; } else { T.armRx = ax; T.armRz = az; }
          T.twist = -sign * 0.45 * s;
          T.lean = 0.15;
          break;
        }
        case 'marksman':
          T.armRx = -1.55 - 0.4 * Math.max(0, 1 - t * 3);
          T.armRz = 0;
          T.armLx = -1.4;
          T.armLz = -0.55;
          T.lean = -0.06 * s;
          break;
        case 'guardian': {
          const ax = t < 0.35
            ? THREE.MathUtils.lerp(this.restR, -2.85, t / 0.35)
            : THREE.MathUtils.lerp(-2.85, -1.25, Math.min(1, (t - 0.35) / 0.25));
          T.armRx = ax;
          T.lean = t < 0.35 ? -0.12 : 0.22 * s;
          T.armLx = -0.35 * s;
          break;
        }
        case 'sword': {
          // Pose lempar rantai Blades of Chaos (tangan melontar ke depan bergantian)
          const sign = this.attackSide ? 1 : -1;
          const throwArm = -1.75 + Math.sin(t * Math.PI) * -0.35;
          if (this.attackSide) {
            T.armLx = throwArm;
            T.armLz = 0.35 * s;
          } else {
            T.armRx = throwArm;
            T.armRz = -0.35 * s;
          }
          T.twist = -sign * 0.5 * s;
          T.lean = 0.22 * s;
          break;
        }
        case 'rpg':
          T.armRx = -1.65 - 0.35 * Math.max(0, 1 - t * 2.5);
          T.armRz = -0.05;
          T.armLx = -1.35;
          T.armLz = -0.45;
          T.lean = -0.14 * s;
          break;
        case 'cyclops':
          // Pose ikonik Cyclops X-Men: tangan kanan menyentuh tombol kacamata visor saat menembakkan laser!
          T.armRx = -2.15;
          T.armRz = 0.42;
          T.armLx = -0.35;
          T.lean = -0.08 * s;
          break;
        case 'hacker':
        default:
          T.armRx = -0.35 - 1.3 * s;
          T.armRz = -0.1;
          T.lean = 0.08 * s;
          break;
      }
    } else if (!carry && this.aimHold > 0 && this.attackStyle === 'marksman') {
      T.armRx = -1.55; T.armRz = 0; T.armLx = -1.4; T.armLz = -0.55;
    }
    if (!carry && this.guardPose > 0) { T.armRx = -1.9; T.armRz = -0.25; }
    if (this.flinchT > 0) {
      const fl = this.flinchT / 0.25;
      T.lean -= 0.4 * fl;
      T.headX = -0.3 * fl;
    }

    const k = 1 - Math.exp(-dt * 18);
    const ka = snap ? Math.min(1, k * 2.5) : k;
    const C = this._c;
    // Unrolled lerp (hindari for..in enumerasi properti objek tiap frame!)
    C.legL  += (T.legL  - C.legL)  * k;
    C.legR  += (T.legR  - C.legR)  * k;
    C.armLx += (T.armLx - C.armLx) * ka;
    C.armRx += (T.armRx - C.armRx) * ka;
    C.armLz += (T.armLz - C.armLz) * ka;
    C.armRz += (T.armRz - C.armRz) * ka;
    C.twist += (T.twist - C.twist) * k;
    C.headX += (T.headX - C.headX) * k;
    C.lean  += (T.lean  - C.lean)  * k;
    C.bodyY += (T.bodyY - C.bodyY) * k;
    this.legL.rotation.x = C.legL;
    this.legR.rotation.x = C.legR;
    this.armL.rotation.x = C.armLx;
    this.armR.rotation.x = C.armRx;
    this.armL.rotation.z = C.armLz;
    this.armR.rotation.z = C.armRz;
    if (this.doubleFlipT > 0) {
      // Putaran salto keren saat Sword Double Jump di udara!
      const p = 1 - this.doubleFlipT / 0.42;
      this.body.rotation.x = p * Math.PI * 2;
    } else {
      this.body.rotation.x = C.lean;
    }
    this.body.rotation.y = C.twist;
    this.body.position.y = C.bodyY;
    this.headPivot.rotation.x = C.headX;
    if (this.jawPivot) {
      const jawOpen = this.flinchT > 0
        ? 0.35
        : (this.attackT < 1 ? 0.22 * Math.sin(this.attackT * Math.PI) : Math.max(0, Math.sin(this.time * 6) * 0.05 + (hs > 1 ? 0.08 : 0)));
      this.jawPivot.rotation.x = jawOpen;
    }
    this.body.scale.y = this.landT > 0 ? 1 - 0.1 * (this.landT / 0.15) : 1;

    // Animasi aksesori Katalog Skin (Halo emas, Chakra Kurama, pecahan logam Magneto, Chidori, jubah!)
    if (this.skinAnim) {
      if (this.skinAnim.halo) {
        this.skinAnim.halo.rotation.z += dt * 2.2;
      }
      if (this.skinAnim.orbit) {
        this.skinAnim.orbit.rotation.y += dt * 3.4;
      }
      if (this.skinAnim.cape) {
        this.skinAnim.cape.rotation.x = 0.16 + Math.min(0.42, hs * 0.04) + Math.sin(this.time * 7) * 0.06;
      }
    }

    // kilatan saat terkena hit (diterapkan ke seluruh armor PBR Viking High-Poly!)
    if (this.mFlash > 0) {
      this.mFlash = Math.max(0, this.mFlash - dt);
      const fl = this.mFlash * 5.5;
      this.mShirt.emissive.setRGB(fl, fl * 0.3, fl * 0.2);
      for (const mt of this.vikingMats.values()) {
        mt.emissive.setRGB(fl, fl * 0.25, fl * 0.15);
        mt.emissiveIntensity = 1.0;
      }
      this._wasFlashing = true;
    } else if (this._wasFlashing) {
      this._wasFlashing = false;
      this.mShirt.emissive.setRGB(0, 0, 0);
      for (const mt of this.vikingMats.values()) {
        mt.emissive.copy(mt.userData.baseEmissive);
        mt.emissiveIntensity = mt.userData.baseEmissiveInt;
      }
    }

    if (this.defeatT >= 0) {
      const t = this.defeatT;
      this.body.rotation.x = -Math.min(1, t / 0.45) * Math.PI / 2;
      const sc = t < 0.6 ? 1 : Math.max(0.001, 1 - (t - 0.6) / 0.6);
      this.root.scale.setScalar(sc);
    }

    const h = Math.max(0, this.pos.y - this.groundY);
    if (this.inWater) {
      this.blob.visible = false;
      if (this.swimRing) {
        this.swimRing.visible = !this.firstPerson;
        const pulse = 1.0 + Math.sin(this.time * 5.2) * 0.14 + Math.min(0.4, hs * 0.035);
        this.swimRing.position.set(this.pos.x, this._swimSeaY + 0.055, this.pos.z);
        this.swimRing.scale.set(pulse, pulse, 1);
        this.swimRing.material.opacity = 0.42 + Math.sin(this.time * 5.2) * 0.18;
      }
    } else {
      if (this.swimRing) this.swimRing.visible = false;
      this.blob.visible = !this.firstPerson && this.root.visible;
      this.blob.position.set(this.pos.x, this.groundY + 0.025, this.pos.z);
      const bs = Math.max(0.3, 1 - h * 0.25) * (this.defeatT >= 0 ? this.root.scale.x : 1);
      this.blob.scale.set(bs, bs, bs);
    }
  }

  dispose() {
    this.scene.remove(this.root);
    this.scene.remove(this.blob);
    if (this.swimRing) {
      this.scene.remove(this.swimRing);
      disposeTree(this.swimRing);
    }
    disposeTree(this.root);
    disposeTree(this.blob);
  }
}

// ===================== KAMERA =====================
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI;
    this.pitch = 0.22;
    this.dist = 6;
    this.targetDist = 6;
    this.lastThird = 6;
    this.collDist = 6;
    this.trauma = 0;
    this.fovBase = 70;
    this.fov = 70;
    this.maxDist = 12;
    this.ray = new THREE.Ray();
    this.target = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this._colBuf = [];
  }

  get firstPerson() { return this.collDist < 0.7; }

  lookDelta(dx, dy, sensitivity) {
    const k = 0.0022 * sensitivity;
    this.yaw = wrapAngle(this.yaw - dx * k);
    this.pitch = clamp(this.pitch + dy * k, -1.25, 1.3);
  }

  look(input, sensitivity) {
    this.lookDelta(input.dx, input.dy, sensitivity);
  }

  zoom(input, dt) {
    let delta = 0;
    if (input.wheel !== 0) delta += input.wheel * 0.006 * Math.max(1, this.targetDist * 0.35);
    if (input.down('Equal') || input.down('NumpadAdd')) delta -= 6 * dt;
    if (input.down('Minus') || input.down('NumpadSubtract')) delta += 6 * dt;
    if (delta === 0) return;
    let d = this.targetDist + delta;
    if (delta < 0 && d < 1.2) d = 0; // mentok ke dalam -> orang pertama
    if (delta > 0 && this.targetDist === 0) d = 1.6;
    else if (delta > 0 && d < 1.6) d = 1.6;
    this.targetDist = clamp(d, 0, this.maxDist);
    if (this.targetDist >= 1.6) this.lastThird = this.targetDist;
  }

  toggleView() {
    if (this.targetDist === 0) this.targetDist = Math.max(this.lastThird, 3);
    else { this.lastThird = this.targetDist; this.targetDist = 0; }
  }

  shake(amount) { this.trauma = Math.min(1, this.trauma + amount); }

  snapBehind(yaw, pitch = 0.22) {
    this.yaw = yaw;
    this.pitch = pitch;
    this.collDist = this.dist;
  }

  update(dt, player, colliders, sprinting) {
    this.dist += (this.targetDist - this.dist) * Math.min(1, dt * 9);
    if (Math.abs(this.dist - this.targetDist) < 0.01) this.dist = this.targetDist;
    const h = player.inWater ? 1.48 : (1.8 - Math.min(1, this.dist / 3) * 0.2);
    const p = player.pos;
    this.target.set(p.x, p.y + h, p.z);
    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);

    let allowed = this.dist;
    if (allowed > 0.01 && colliders && colliders.length > 0) {
      this.ray.origin.copy(this.target);
      this.ray.direction.copy(this.dir).negate();
      const endX = this.target.x + this.ray.direction.x * (allowed + 0.5);
      const endZ = this.target.z + this.ray.direction.z * (allowed + 0.5);
      const nearCols = queryCollidersAABB(
        colliders,
        Math.min(this.target.x, endX) - 0.5,
        Math.min(this.target.z, endZ) - 0.5,
        Math.max(this.target.x, endX) + 0.5,
        Math.max(this.target.z, endZ) + 0.5,
        this._colBuf
      );
      for (let i = 0; i < nearCols.length; i++) {
        const b = nearCols[i];
        if (b.containsPoint(this.target)) continue;
        const hit = this.ray.intersectBox(b, this.tmp);
        if (hit) {
          const d = this.tmp.distanceTo(this.target);
          if (d < allowed + 0.3) allowed = Math.min(allowed, Math.max(0, d - 0.3));
        }
      }
    }
    if (allowed < this.collDist) this.collDist = allowed;
    else this.collDist += (allowed - this.collDist) * Math.min(1, dt * 6);

    this.camPos.copy(this.target).addScaledVector(this.dir, -this.collDist);
    const minCamY = player.inWater ? Math.max(-1.12, player.pos.y + 1.15) : 0.3;
    if (this.camPos.y < minCamY) this.camPos.y = minCamY;

    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.trauma * this.trauma;
    this.camera.position.copy(this.camPos);
    if (sh > 0) {
      this.camera.position.x += (Math.random() * 2 - 1) * sh * 0.4;
      this.camera.position.y += (Math.random() * 2 - 1) * sh * 0.4;
      this.camera.position.z += (Math.random() * 2 - 1) * sh * 0.4;
    }
    this.lookAt.copy(this.camPos).add(this.dir);
    this.camera.lookAt(this.lookAt);
    if (sh > 0) this.camera.rotateZ((Math.random() * 2 - 1) * sh * 0.05);

    const fovT = this.fovBase + (sprinting ? 7 : 0);
    const nf = this.fov + (fovT - this.fov) * Math.min(1, dt * 6);
    if (Math.abs(nf - this.camera.fov) > 0.01) {
      this.fov = nf;
      this.camera.fov = nf;
      this.camera.updateProjectionMatrix();
    }
    player.setFirstPerson(this.collDist < 0.9);
  }
}

// ===================== LIVE 3D HIGH-POLY SKIN CATALOG SHOWCASE =====================
export class SkinCatalogShowcase {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    this.camera.position.set(0, 1.38, 4.15);
    this.camera.lookAt(0, 1.08, 0);

    // Pencahayaan 3-titik dramatis bergaya God of War (Golden Key + Nordic Cyan Rim + Warm Fill!)
    this.scene.add(new THREE.HemisphereLight(0xdcefff, 0x2a1f18, 0.95));
    const key = new THREE.DirectionalLight(0xffe9c2, 2.1);
    key.position.set(3.2, 5.2, 4.2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x38bdf8, 1.45);
    rim.position.set(-3.5, 3.2, -3.2);
    this.scene.add(rim);

    // Podium Batu Rune Nordik High-Poly berputar di bawah karakter
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.08, 0.24, 40),
      new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.48, metalness: 0.55 })
    );
    pedBase.position.y = -0.12;
    this.scene.add(pedBase);
    this.runeRingMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xd97706, emissiveIntensity: 1.4, roughness: 0.2 });
    this.runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.032, 16, 48), this.runeRingMat);
    this.runeRing.rotation.x = Math.PI / 2;
    this.runeRing.position.y = 0.01;
    this.scene.add(this.runeRing);

    this.model = new Player(this.scene);
    this.model.blob.visible = false;
    this.model.pos.set(0, 0, 0);
    this.model.setRole('sword');
    this.model.setSkin(DEFAULT_SKIN);

    this.yaw = 0.35;
    this.dragging = false;
    this.lastX = 0;
    this.active = false;
    this.raf = 0;
    this.lastT = 0;

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += (e.clientX - this.lastX) * 0.014;
      this.lastX = e.clientX;
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
  }

  setSkin(skinId, roleId, accentHex) {
    if (roleId && this.model.roleId !== roleId) this.model.setRole(roleId);
    this.model.setSkin(skinId || DEFAULT_SKIN);
    if (accentHex) {
      this.runeRingMat.color.set(accentHex);
      this.runeRingMat.emissive.set(accentHex);
    }
  }

  resize() {
    const w = Math.max(220, this.canvas.clientWidth || 320);
    const h = Math.max(260, this.canvas.clientHeight || 380);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.resize();
    this.lastT = performance.now();
    const tick = (now) => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      if (!this.dragging) this.yaw += dt * 0.55;
      this.model.root.rotation.y = this.yaw;
      this.model.time += dt;
      // Nafas halus & animasi aksesori skin secara live di katalog!
      const b = Math.sin(this.model.time * 2.2);
      this.model.body.position.y = b * 0.02;
      this.model.armL.rotation.x = this.model.restL;
      this.model.armR.rotation.x = this.model.restR;
      this.model.armL.rotation.z = 0.08 + b * 0.03;
      this.model.armR.rotation.z = -(0.08 + b * 0.03);
      this.runeRing.rotation.z += dt * 0.7;
      if (this.model.skinAnim) {
        if (this.model.skinAnim.halo) this.model.skinAnim.halo.rotation.z += dt * 2.1;
        if (this.model.skinAnim.orbit) this.model.skinAnim.orbit.rotation.y += dt * 3.2;
        if (this.model.skinAnim.cape) this.model.skinAnim.cape.rotation.x = 0.16 + Math.sin(this.model.time * 3.5) * 0.06;
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.active = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
