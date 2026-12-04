// ui.js — semua UI DOM: loading, menu, HUD, prompt, pop-up, toast, dialog bubble, pause, inventori, armory, stage clear, ending, fade.
import {
  ROLES, EQUIP_SLOTS, EQUIP_NAMES, RARITIES, GENS, MAX_GEN, MAX_UPGRADE,
  SKINS, SKIN_CATEGORIES, SKIN_ORDER, DEFAULT_SKIN,
  itemStat, computeStats, computeCudaRate, upgradeCost, sellValue, formatStatLine, formatNum
} from './items.js';

export const TIPS = [
  'Tips: Tahan Shift untuk sprint, tapi perhatikan bar Stamina.',
  'Tips: Tekan V untuk berganti kamera orang pertama / ketiga.',
  'Tips: Komponen PC tidak pernah hilang, walaupun kamu kalah di dungeon.',
  'Tips: Pasang 4 komponen di PC Build Station agar PC menyala dan farming CUDA.',
  'Tips: Prosesor Intel menambah kecepatan serang 10%, AMD menambah HP maksimum 10%.',
  'Tips: Komponen duplikat otomatis dikonversi jadi bonus CUDA (500 x Gen).',
  'Tips: Upgrade perlengkapan di Armory memakai Scrap dan CUDA.',
  'Tips: Jensen Huang punya serangan "Nyam Grab". Menjauh saat telegraf muncul!',
  'Tips: Gunakan skill Q di saat genting. Tiap role punya skill berbeda.',
  'Tips: Farming offline tetap berjalan maksimal 30 menit dengan efisiensi 50%.',
  'Tips: Scroll mouse untuk zoom. Zoom mentok ke dalam = mode orang pertama.',
  'Tips: Role bisa diganti kapan saja di pedestal Binusian Lab.',
  'Lore: Silicon Realm dulunya surga para Builder sebelum disegel Jensen Huang.',
  'Lore: Teknisi Bot adalah satu-satunya mesin di Binusian Lab yang lolos dari segel Jensen.'
];

const IDS = [
  'webgl-error', 'fatal-error', 'fatal-text', 'loading', 'load-fill', 'load-tip', 'menu', 'btn-start', 'btn-continue', 'btn-coop',
  'newsave-modal', 'newsave-name', 'newsave-err', 'newsave-slots', 'newsave-warn', 'btn-newsave-go', 'btn-newsave-cancel',
  'load-modal', 'load-list', 'btn-load-close',
  'coop-modal', 'coop-save-select', 'coop-mode', 'coop-pad-status',
  'coop-p1-role', 'coop-p1-skin', 'coop-p1-hint', 'coop-p2-role', 'coop-p2-skin', 'coop-p2-hint',
  'btn-coop-start', 'btn-coop-cancel',
  'btn-controls', 'controls-panel', 'btn-controls-close', 'confirm', 'confirm-title', 'confirm-text',
  'confirm-yes', 'confirm-no', 'intro', 'intro-crawl', 'hud', 'hud-role-dot', 'hud-role', 'hp-lag', 'hp-fill',
  'hp-text', 'st-fill', 'hud-lives', 'cuda-val', 'cuda-rate', 'scrap-val', 'hud-crystal-box', 'crystal-val', 'gen-val', 'objective', 'obj-text',
  'bossbar', 'boss-name', 'boss-lag', 'boss-fill', 'skill-ring', 'skill-cd-text', 'skill-name',
  'skill2-ring', 'skill2-cd-text', 'skill2-name', 'hot-1', 'hot-2',
  'hot-3', 'hot-1-count', 'hot-2-count', 'hot-3-count', 'ammo', 'buffs', 'crosshair', 'lock-hint', 'damage-layer',
  'coop-divider', 'p2-hud', 'p2-role-dot', 'p2-role', 'p2-hp-fill', 'p2-hp-text', 'p2-st-fill', 'p2-status',
  'p2-skills', 'p2-skill-ring', 'p2-skill-key', 'p2-skill-cd', 'p2-skill-name',
  'p2-skill2-ring', 'p2-skill2-key', 'p2-skill2-cd', 'p2-skill2-name', 'p2-prompt',
  'prompt', 'dialog-bubble', 'dialog-who', 'dialog-text', 'popups', 'toasts', 'pause', 'pause-save-name', 'set-sens', 'set-sens-val',
  'set-vol', 'set-vol-val', 'set-quality', 'set-mute', 'pause-resume', 'pause-fullscreen', 'pause-controls', 'pause-menu', 'fade',
  'inv-modal', 'inv-close', 'inv-stats', 'inv-equipped', 'inv-count', 'inv-bag',
  'armory-modal', 'armory-close', 'armory-scrap', 'armory-cuda', 'armory-list', 'armory-detail',
  'gen-modal', 'gen-close', 'gen-modal-active', 'gen-modal-cuda', 'gen-grid',
  'skin-modal', 'skin-close', 'skin-modal-crystals', 'skin-tabs', 'skin-grid',
  'skin-preview-canvas', 'skin-preview-title', 'skin-preview-tag',
  'cpu-modal', 'btn-cpu-intel', 'btn-cpu-amd', 'cpu-intel-name', 'cpu-amd-name',
  'clear-modal', 'clear-title', 'clear-stats', 'btn-clear-hub',
  'gameover-modal', 'btn-gameover-hub',
  'ending-modal', 'ending-stats', 'btn-ending-continue',
  'nyam-overlay', 'red-flash',
  'admin-pill', 'admin-panel', 'admin-close',
  'adm-fly', 'adm-fly-spd', 'adm-fly-spd-val', 'adm-god', 'adm-speed', 'adm-nocd', 'adm-dmg',
  'adm-cuda', 'adm-scrap', 'adm-heal', 'adm-gen', 'adm-crystal'
];

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class UI {
  constructor() {
    this.el = {};
    for (const id of IDS) this.el[id] = document.getElementById(id);
    this.hp = 1;
    this.hpLag = 1;
    this.st = 1;
    this.boss = 1;
    this.bossLag = 1;
    this.cache = {};
    this.promptText = null;
    this.bubbleVisible = false;
    this.controlsReturn = null;
    this.fadeTimer = 0;
    this._vw = Math.max(1, window.innerWidth);
    this._vh = Math.max(1, window.innerHeight);
    window.addEventListener('resize', () => {
      this._vw = Math.max(1, window.innerWidth);
      this._vh = Math.max(1, window.innerHeight);
    }, { passive: true });
  }

  show(id) { this.el[id].classList.remove('hidden'); }
  hide(id) { this.el[id].classList.add('hidden'); }
  isVisible(id) { return !this.el[id].classList.contains('hidden'); }

  // Tulis ke DOM hanya jika nilainya berubah.
  _set(key, value, fn) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    fn(value);
  }

  randomTip() { return TIPS[Math.floor(Math.random() * TIPS.length)]; }

  showWebGLError() {
    this.hide('loading');
    this.show('webgl-error');
  }
  showFatal(msg) {
    this.hide('loading');
    this.el['fatal-text'].textContent = msg;
    this.show('fatal-error');
  }

  setLoading(p, tip) {
    this.el['load-fill'].style.width = Math.round(Math.min(1, Math.max(0, p)) * 100) + '%';
    if (tip) this.el['load-tip'].textContent = tip;
  }

  showMenu(hasSave) {
    this.el['btn-continue'].disabled = !hasSave;
    this.show('menu');
  }

  renderNewSaveSlots(slots, selectedIdx, onSelect) {
    const box = this.el['newsave-slots'];
    box.innerHTML = '';
    slots.forEach((data, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ns-slot' + (idx === selectedIdx ? ' selected' : '');
      if (data) {
        const gen = data.activeGen || 1;
        btn.innerHTML =
          `<div class="ns-slot-top">SLOT ${idx + 1}</div>` +
          `<div class="ns-slot-name">${escapeHtml(data.saveName || ('Save ' + (idx + 1)))}</div>` +
          `<div class="ns-slot-meta">Gen ${gen} &bull; ${formatNum(data.cuda || 0)} CUDA</div>`;
      } else {
        btn.innerHTML =
          `<div class="ns-slot-top">SLOT ${idx + 1}</div>` +
          `<div class="ns-slot-name">Kosong</div>` +
          `<div class="ns-slot-meta">Siap dipakai</div>`;
      }
      btn.addEventListener('click', () => onSelect(idx));
      box.appendChild(btn);
    });
    const occupied = !!slots[selectedIdx];
    this.el['newsave-warn'].classList.toggle('hidden', !occupied);
  }

  renderLoadSlots(entries, onLoad, onDelete) {
    const list = this.el['load-list'];
    list.innerHTML = '';
    const formatDate = (ts) => {
      if (!ts) return '-';
      try {
        return new Date(ts).toLocaleString('id-ID', {
          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });
      } catch (e) {
        return '-';
      }
    };

    entries.forEach((entry, rank) => {
      const { slotIndex, data } = entry;
      const card = document.createElement('div');
      if (!data) {
        card.className = 'load-card empty';
        card.textContent = `Slot ${slotIndex + 1} Kosong — Klik "Mulai" di menu awal untuk membuat save baru`;
        list.appendChild(card);
        return;
      }

      const role = ROLES[data.role] || ROLES.assassin;
      const skin = SKINS[data.activeSkin] || SKINS[DEFAULT_SKIN];
      const mins = Math.max(1, Math.round(((data.stats && data.stats.playTime) || 0) / 60));
      const isLatest = rank === 0;
      card.className = 'load-card' + (isLatest ? ' latest' : '');
      card.innerHTML =
        `<div class="load-info">` +
          `<div class="load-head">` +
            `<span class="load-name">${escapeHtml(data.saveName || ('Save ' + (slotIndex + 1)))}</span>` +
            `<span class="load-pill">Slot ${slotIndex + 1}</span>` +
            (isLatest ? `<span class="load-pill latest">TERAKHIR</span>` : '') +
          `</div>` +
          `<div class="load-meta">` +
            `<span><span class="load-role-dot" style="background:${role.css}"></span>${escapeHtml(role.name)}</span>` +
            `<span>Skin: <b>${escapeHtml(skin ? skin.name : 'Original')}</b></span>` +
            `<span>Gen <b>${data.activeGen || 1}</b></span>` +
            `<span>CUDA: <b>${formatNum(data.cuda || 0)}</b></span>` +
            `<span>&#128142; <b>${formatNum(data.crystals || 0)}</b></span>` +
            `<span>Main: <b>${mins} mnt</b></span>` +
          `</div>` +
          `<div class="load-time">Terakhir disimpan: ${escapeHtml(formatDate(data.lastSaved))}</div>` +
        `</div>` +
        `<div class="load-actions">` +
          `<button class="btn primary small-btn load-play">Muat Save</button>` +
          `<button class="btn danger small-btn load-del">Hapus</button>` +
        `</div>`;
      card.querySelector('.load-play').addEventListener('click', () => onLoad(slotIndex));
      card.querySelector('.load-del').addEventListener('click', () => onDelete(slotIndex, data.saveName || ('Save ' + (slotIndex + 1))));
      list.appendChild(card);
    });
  }

  confirm(title, text) {
    return new Promise((resolve) => {
      this.el['confirm-title'].textContent = title;
      this.el['confirm-text'].textContent = text;
      this.show('confirm');
      const yesBtn = this.el['confirm-yes'];
      const noBtn = this.el['confirm-no'];
      const cleanup = () => {
        this.hide('confirm');
        yesBtn.removeEventListener('click', yes);
        noBtn.removeEventListener('click', no);
      };
      const yes = () => { cleanup(); resolve(true); };
      const no = () => { cleanup(); resolve(false); };
      yesBtn.addEventListener('click', yes);
      noBtn.addEventListener('click', no);
    });
  }

  toast(msg, ms = 2400) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    const box = this.el.toasts;
    box.appendChild(t);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, ms + 450);
  }

  popup({ kicker = '', title = '', sub = '', color = '#76b900', big = false, ms = 3300 }) {
    const p = document.createElement('div');
    p.className = 'popup' + (big ? ' big' : '');
    p.style.setProperty('--c', color);
    // Fade-out mengikuti durasi sebenarnya (sebelumnya hard-coded 2.8s -> popup ms>3.3s menghilang dini)
    p.style.animationDelay = '0s,' + Math.max(0.6, (ms - 450) / 1000).toFixed(2) + 's';
    p.innerHTML =
      (kicker ? `<div class="p-kicker">${escapeHtml(kicker)}</div>` : '') +
      `<div class="p-title">${escapeHtml(title)}</div>` +
      (sub ? `<div class="p-sub">${escapeHtml(sub)}</div>` : '');
    const box = this.el.popups;
    box.appendChild(p);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => { if (p.parentNode) p.parentNode.removeChild(p); }, ms);
  }

  setPrompt(text) {
    const dev = this.inputDevice || 'kbm';
    const keySig = (text || '') + '|' + dev;
    if (keySig === this.promptText) return;
    this.promptText = keySig;
    const el = this.el.prompt;
    if (!text) { el.classList.add('hidden'); return; }
    // Format: "[E] teks" -> tombol adaptif (E / Y Xbox / △ PS).
    const m = /^\[(\w+)\]\s*(.*)$/.exec(text);
    if (m) {
      let btn = m[1];
      if (btn === 'E') btn = dev === 'ps' ? '\u25B3' : dev === 'xbox' ? 'Y' : 'E';
      el.innerHTML = `<span class="k">${escapeHtml(btn)}</span>${escapeHtml(m[2])}`;
    } else {
      el.textContent = text;
    }
    el.classList.remove('hidden');
  }

  setObjective(text) {
    this._set('obj', text, (v) => { this.el['obj-text'].textContent = v; });
  }

  showBubble(name, text) {
    this.el['dialog-who'].textContent = name;
    this.el['dialog-text'].textContent = text;
    this.show('dialog-bubble');
    this.bubbleVisible = true;
  }
  hideBubble() {
    this.hide('dialog-bubble');
    this.bubbleVisible = false;
  }
  positionBubble(x, y, visible) {
    const el = this.el['dialog-bubble'];
    if (!this.bubbleVisible) return;
    const vis = visible ? 'visible' : 'hidden';
    this._set('bubvis', vis, (v) => { el.style.visibility = v; });
    if (!visible) return;
    const rx = Math.round(x);
    const ry = Math.round(y);
    const key = (rx << 16) | (ry & 0xffff);
    this._set('bubpos', key, () => {
      el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
    });
  }

  fadeTo(opacity, ms = 400) {
    return new Promise((resolve) => {
      const el = this.el.fade;
      el.style.transition = `opacity ${ms}ms ease`;
      el.style.pointerEvents = opacity > 0.5 ? 'auto' : 'none';
      void el.offsetWidth;
      el.style.opacity = String(opacity);
      clearTimeout(this.fadeTimer);
      this.fadeTimer = setTimeout(resolve, ms + 20);
    });
  }

  startIntro(lines) {
    const crawl = this.el['intro-crawl'];
    crawl.innerHTML = lines.map((l) => (l.title ? `<p class="title">${l.html}</p>` : `<p>${escapeHtml(l.text)}</p>`)).join('');
    crawl.style.animation = 'none';
    void crawl.offsetWidth;
    crawl.style.animation = '';
    this.show('intro');
  }
  endIntro() { this.hide('intro'); }

  showControls(returnTo) {
    this.controlsReturn = returnTo || null;
    this.show('controls-panel');
  }

  showPause(settings, saveLabel = '') {
    this.syncSettings(settings);
    if (this.el['pause-save-name']) {
      this.el['pause-save-name'].textContent = saveLabel;
    }
    this.show('pause');
  }
  hidePause() { this.hide('pause'); }

  syncSettings(s) {
    this.el['set-sens'].value = String(s.sensitivity);
    this.el['set-sens-val'].textContent = Number(s.sensitivity).toFixed(2);
    this.el['set-vol'].value = String(Math.round(s.volume * 100));
    this.el['set-vol-val'].textContent = Math.round(s.volume * 100) + '%';
    this.el['set-quality'].value = s.quality;
    this.el['set-mute'].checked = !!s.muted;
  }

  bindSettings(onChange) {
    this.el['set-sens'].addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      this.el['set-sens-val'].textContent = v.toFixed(2);
      onChange({ sensitivity: v });
    });
    this.el['set-vol'].addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      this.el['set-vol-val'].textContent = v + '%';
      onChange({ volume: v / 100 });
    });
    this.el['set-quality'].addEventListener('change', (e) => onChange({ quality: e.target.value }));
    this.el['set-mute'].addEventListener('change', (e) => onChange({ muted: e.target.checked }));
  }

  flashHotbar(n) {
    const el = this.el['hot-' + n];
    if (!el) return;
    el.classList.add('used');
    setTimeout(() => el.classList.remove('used'), 140);
  }

  // Dipanggil tiap frame saat bermain. s = objek status HUD.
  updateHUD(dt, s) {
    const hpT = s.maxHp > 0 ? Math.max(0, Math.min(1, s.hp / s.maxHp)) : 0;
    const k = Math.min(1, dt * 10);
    this.hp += (hpT - this.hp) * k;
    if (hpT > this.hpLag) this.hpLag = hpT;
    else this.hpLag += (hpT - this.hpLag) * Math.min(1, dt * 2.2);
    this.st += (s.stamina / 100 - this.st) * k;

    this._set('hpw', (this.hp * 100).toFixed(1), (v) => { this.el['hp-fill'].style.width = v + '%'; });
    this._set('hplag', (this.hpLag * 100).toFixed(1), (v) => { this.el['hp-lag'].style.width = v + '%'; });
    this._set('stw', (this.st * 100).toFixed(1), (v) => { this.el['st-fill'].style.width = v + '%'; });
    this._set('hpt', `${Math.ceil(s.hp)} / ${s.maxHp}`, (v) => { this.el['hp-text'].textContent = v; });
    this._set('hplow', hpT < 0.3, (v) => { this.el['hp-fill'].parentNode.classList.toggle('low', v); });

    this._set('role', s.roleName, (v) => { this.el['hud-role'].textContent = v; });
    this._set('rolec', s.roleColor, (v) => { this.el['hud-role-dot'].style.background = v; });
    this._set('cuda', s.cudaText, (v) => { this.el['cuda-val'].textContent = v; });
    this._set('cudar', s.cudaRateText, (v) => { this.el['cuda-rate'].textContent = v; });
    this._set('scrap', s.scrapText, (v) => { this.el['scrap-val'].textContent = v; });
    this._set('crys', s.crystalText !== undefined ? s.crystalText : '0', (v) => { if (this.el['crystal-val']) this.el['crystal-val'].textContent = v; });
    this._set('gen', s.genText, (v) => { this.el['gen-val'].textContent = v; });

    this._set('skn', s.skillName, (v) => { this.el['skill-name'].textContent = v; });
    this._set('skp', Math.round(s.skillFrac * 100), (v) => { this.el['skill-ring'].style.setProperty('--p', String(v)); });
    this._set('skt', s.skillText, (v) => { this.el['skill-cd-text'].textContent = v; });

    this._set('sk2n', s.skill2Name, (v) => { this.el['skill2-name'].textContent = v; });
    this._set('sk2p', Math.round((s.skill2Frac || 0) * 100), (v) => { this.el['skill2-ring'].style.setProperty('--p', String(v)); });
    this._set('sk2t', s.skill2Text || '', (v) => { this.el['skill2-cd-text'].textContent = v; });

    this._set('h1', s.repair, (v) => {
      this.el['hot-1-count'].textContent = 'x' + v;
      this.el['hot-1'].classList.toggle('zero', v <= 0);
    });
    this._set('h2', s.energy, (v) => {
      this.el['hot-2-count'].textContent = 'x' + v;
      this.el['hot-2'].classList.toggle('zero', v <= 0);
    });

    this._set('buffs', s.buffText, (v) => {
      this.el.buffs.innerHTML = v ? `<div class="buff">${escapeHtml(v)}</div>` : '';
    });
    this._set('dev', s.device || 'kbm', (dev) => {
      this.inputDevice = dev;
      const qKey = this.el['skill-ring'].querySelector('.key');
      const fKey = this.el['skill2-ring'].querySelector('.key');
      const h1Key = this.el['hot-1'].querySelector('.key');
      const h2Key = this.el['hot-2'].querySelector('.key');
      const dlgHint = this.el['dialog-bubble'].querySelector('.hint');
      if (qKey) qKey.textContent = dev === 'ps' ? 'L1' : dev === 'xbox' ? 'LB' : 'Q';
      if (fKey) fKey.textContent = dev === 'ps' ? 'R1' : dev === 'xbox' ? 'RB' : 'F';
      if (h1Key) h1Key.textContent = dev === 'kbm' ? '1' : '\u25C0';
      if (h2Key) h2Key.textContent = dev === 'kbm' ? '2' : '\u25B6';
      if (dlgHint) dlgHint.textContent = dev === 'ps' ? '[\u25B3] lanjut' : dev === 'xbox' ? '[Y] lanjut' : '[E] lanjut';
    });
    this._set('cross', s.crosshair, (v) => { this.el.crosshair.classList.toggle('hidden', !v); });
    if (s.crosshair) {
      const ch = this.el.crosshair;
      const cx = Math.round((s.crosshairX ?? 0.5) * this._vw);
      const cy = Math.round((s.crosshairY ?? 0.5) * this._vh);
      this._set('chpos', (cx << 16) | (cy & 0xffff), () => {
        ch.style.setProperty('--cx', cx + 'px');
        ch.style.setProperty('--cy', cy + 'px');
      });
      this._set('chcol', s.crosshairColor || '#ffffff', (v) => { ch.style.setProperty('--cc', v); });
      this._set('chlock', !!s.crosshairLocked, (v) => { ch.classList.toggle('locked-target', v); });
      this._set('chbl', Math.round((s.crosshairBloom || 0) * 6), (v) => { ch.style.setProperty('--bloom', v + 'px'); });
    }
    this._set('lock', s.lockHint, (v) => { this.el['lock-hint'].classList.toggle('hidden', !v); });
    if (s.lockHintText) this._set('locktxt', s.lockHintText, (v) => { this.el['lock-hint'].textContent = v; });
    this._set('lives', s.livesText, (v) => {
      this.el['hud-lives'].textContent = v;
      this.el['hud-lives'].classList.toggle('hidden', !v);
    });
    this._set('ammo', s.ammoText, (v) => {
      this.el.ammo.textContent = v;
      this.el.ammo.classList.toggle('hidden', !v);
    });
  }

  // ---------- HUD Co-Op Split Screen (Player 2) ----------
  setCoopMode(active) {
    const on = !!active;
    if (this._coopShown === on) return;
    this._coopShown = on;
    document.body.classList.toggle('coop-active', on);
    this.el['coop-divider'].classList.toggle('hidden', !on);
    this.el['p2-hud'].classList.toggle('hidden', !on);
    this.el['p2-skills'].classList.toggle('hidden', !on);
    if (!on) {
      this.el['p2-prompt'].classList.add('hidden');
      this.p2PromptText = null;
    }
  }

  updateP2HUD(s) {
    const hpT = s.maxHp > 0 ? Math.max(0, Math.min(1, s.hp / s.maxHp)) : 0;
    this._set('p2hpw', (hpT * 100).toFixed(1), (v) => { this.el['p2-hp-fill'].style.width = v + '%'; });
    this._set('p2hpt', `${Math.ceil(s.hp)} / ${s.maxHp}`, (v) => { this.el['p2-hp-text'].textContent = v; });
    this._set('p2hplow', hpT < 0.3, (v) => { this.el['p2-hp-fill'].parentNode.classList.toggle('low', v); });
    this._set('p2stw', Math.round(Math.max(0, Math.min(100, s.stamina))), (v) => { this.el['p2-st-fill'].style.width = v + '%'; });
    this._set('p2role', s.roleName, (v) => { this.el['p2-role'].textContent = v; });
    this._set('p2rolec', s.roleColor, (v) => { this.el['p2-role-dot'].style.background = v; });
    this._set('p2stat', s.statusText || '', (v) => {
      this.el['p2-status'].textContent = v;
      this.el['p2-status'].classList.toggle('hidden', !v);
    });
    this._set('p2skn', s.skillName, (v) => { this.el['p2-skill-name'].textContent = v; });
    this._set('p2skp', Math.round((s.skillFrac || 0) * 100), (v) => { this.el['p2-skill-ring'].style.setProperty('--p', String(v)); });
    this._set('p2skt', s.skillText || '', (v) => { this.el['p2-skill-cd'].textContent = v; });
    this._set('p2sk2n', s.skill2Name, (v) => { this.el['p2-skill2-name'].textContent = v; });
    this._set('p2sk2p', Math.round((s.skill2Frac || 0) * 100), (v) => { this.el['p2-skill2-ring'].style.setProperty('--p', String(v)); });
    this._set('p2sk2t', s.skill2Text || '', (v) => { this.el['p2-skill2-cd'].textContent = v; });
    this._set('p2dev', s.device || 'kbm', (dev) => {
      this.el['p2-skill-key'].textContent = dev === 'ps' ? 'L1' : dev === 'xbox' ? 'LB' : 'U';
      this.el['p2-skill2-key'].textContent = dev === 'ps' ? 'R1' : dev === 'xbox' ? 'RB' : 'O';
    });
  }

  setP2Prompt(text, dev = 'kbm') {
    const sig = (text || '') + '|' + dev;
    if (sig === this.p2PromptText) return;
    this.p2PromptText = sig;
    const el = this.el['p2-prompt'];
    if (!text) { el.classList.add('hidden'); return; }
    const m = /^\[(\w+)\]\s*(.*)$/.exec(text);
    if (m) {
      let btn = m[1];
      if (btn === 'E') btn = dev === 'ps' ? '\u25B3' : dev === 'xbox' ? 'Y' : 'P';
      el.innerHTML = `<span class="k">${escapeHtml(btn)}</span>${escapeHtml(m[2])}`;
    } else {
      el.textContent = text;
    }
    el.classList.remove('hidden');
  }

  // ---------- Boss Bar & Overlays ----------
  showBossBar(name) {
    this.boss = 1;
    this.bossLag = 1;
    this.cache.bossw = '100.0';
    this.cache.bosslag = '100.0';
    this.el['boss-name'].textContent = name;
    this.el['boss-fill'].style.width = '100%';
    this.el['boss-lag'].style.width = '100%';
    this.show('bossbar');
  }
  updateBossBar(dt, frac) {
    const f = Math.max(0, Math.min(1, frac));
    this.boss += (f - this.boss) * Math.min(1, dt * 12);
    if (f > this.bossLag) this.bossLag = f;
    else this.bossLag += (f - this.bossLag) * Math.min(1, dt * 2.5);
    this._set('bossw', (this.boss * 100).toFixed(1), (v) => { this.el['boss-fill'].style.width = v + '%'; });
    this._set('bosslag', (this.bossLag * 100).toFixed(1), (v) => { this.el['boss-lag'].style.width = v + '%'; });
  }
  hideBossBar() { this.hide('bossbar'); }

  flashRed() {
    const el = this.el['red-flash'];
    el.style.opacity = '1';
    setTimeout(() => { el.style.opacity = '0'; }, 120);
  }
  showNyam(on) {
    this.el['nyam-overlay'].classList.toggle('hidden', !on);
  }

  // ---------- Inventori & Perlengkapan ----------
  renderInventory(data, { onEquip, onUnequip, onSell }) {
    const st = computeStats(data);
    this.el['inv-stats'].innerHTML =
      `<span>HP Maks: <b>${st.maxHp}</b></span>` +
      `<span>Damage: <b>${Math.round(st.dmgMul * 100)}%</b></span>` +
      `<span>Kecepatan Serang: <b>${Math.round(st.atkSpeed * 100)}%</b></span>` +
      `<span>Crit: <b>${Math.round(st.crit * 100)}%</b></span>` +
      `<span>Gerak: <b>${st.moveSpeed.toFixed(1)} m/s</b></span>`;

    const eqBox = this.el['inv-equipped'];
    eqBox.innerHTML = '';
    for (const slot of EQUIP_SLOTS) {
      const it = data.equipped[slot];
      const card = document.createElement('div');
      if (!it) {
        card.className = 'item-card empty';
        card.textContent = `${EQUIP_NAMES[slot]} (Kosong)`;
      } else {
        const rar = RARITIES[it.rarity] || RARITIES.common;
        card.className = 'item-card';
        card.style.setProperty('--r', rar.css);
        const statLines = Object.keys(it.stats).map((k) => formatStatLine(k, itemStat(it, k))).join('<br>');
        card.innerHTML =
          `<div class="ic-slot">${EQUIP_NAMES[slot]} &bull; ${rar.name}</div>` +
          `<div class="ic-name">${escapeHtml(it.name)} ${it.level ? '+' + it.level : ''}</div>` +
          `<div class="ic-stats">${statLines}</div>` +
          `<div class="ic-actions"><button class="ic-btn">Lepas</button></div>`;
        card.querySelector('button').addEventListener('click', () => onUnequip(slot));
      }
      eqBox.appendChild(card);
    }

    this.el['inv-count'].textContent = String(data.inventory.length);
    const bag = this.el['inv-bag'];
    bag.innerHTML = '';
    if (data.inventory.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'item-card empty';
      empty.textContent = 'Tas masih kosong. Kalahkan musuh atau buka peti di dungeon!';
      bag.appendChild(empty);
      return;
    }
    data.inventory.forEach((it, idx) => {
      const rar = RARITIES[it.rarity] || RARITIES.common;
      const card = document.createElement('div');
      card.className = 'item-card';
      card.style.setProperty('--r', rar.css);
      const statLines = Object.keys(it.stats).map((k) => formatStatLine(k, itemStat(it, k))).join('<br>');
      const sv = sellValue(it);
      card.innerHTML =
        `<div class="ic-slot">${EQUIP_NAMES[it.slot]} &bull; ${rar.name}</div>` +
        `<div class="ic-name">${escapeHtml(it.name)} ${it.level ? '+' + it.level : ''}</div>` +
        `<div class="ic-stats">${statLines}</div>` +
        `<div class="ic-actions">` +
          `<button class="ic-btn eq">Pasang</button>` +
          `<button class="ic-btn sell">Jual +${sv}</button>` +
        `</div>`;
      card.querySelector('.eq').addEventListener('click', () => onEquip(idx));
      card.querySelector('.sell').addEventListener('click', () => onSell(idx));
      bag.appendChild(card);
    });
  }

  // ---------- Armory & Upgrade ----------
  renderArmory(data, selectedRef, onSelect, onUpgrade) {
    this.el['armory-scrap'].textContent = formatNum(data.scrap);
    this.el['armory-cuda'].textContent = formatNum(data.cuda);

    const all = [];
    for (const slot of EQUIP_SLOTS) {
      if (data.equipped[slot]) all.push({ ref: 'eq:' + slot, item: data.equipped[slot], tag: 'Terpasang' });
    }
    data.inventory.forEach((it, idx) => all.push({ ref: 'bag:' + idx, item: it, tag: 'Tas' }));

    const list = this.el['armory-list'];
    list.innerHTML = '';
    if (all.length === 0) {
      list.innerHTML = '<div class="item-card empty">Belum ada perlengkapan untuk di-upgrade.</div>';
      this.el['armory-detail'].innerHTML = 'Kumpulkan perlengkapan dari dungeon terlebih dahulu.';
      return;
    }

    let sel = all.find((x) => x.ref === selectedRef) || all[0];
    all.forEach((entry) => {
      const rar = RARITIES[entry.item.rarity] || RARITIES.common;
      const btn = document.createElement('button');
      btn.className = 'armory-row' + (entry.ref === sel.ref ? ' active' : '');
      btn.style.setProperty('--r', rar.css);
      btn.textContent = `[${entry.tag}] ${entry.item.name} +${entry.item.level || 0} (${rar.name})`;
      btn.addEventListener('click', () => onSelect(entry.ref));
      list.appendChild(btn);
    });

    const it = sel.item;
    const rar = RARITIES[it.rarity] || RARITIES.common;
    const lvl = it.level || 0;
    const detail = this.el['armory-detail'];
    if (lvl >= MAX_UPGRADE) {
      const lines = Object.keys(it.stats).map((k) => formatStatLine(k, itemStat(it, k))).join('<br>');
      detail.innerHTML =
        `<h3 style="margin:0 0 6px;color:${rar.css}">${escapeHtml(it.name)} +${lvl} (MAKS)</h3>` +
        `<div class="upg-compare">${lines}</div>` +
        `<p>Item ini sudah mencapai level upgrade maksimal (+10).</p>`;
      return;
    }

    const cost = upgradeCost(it);
    const nextMock = { ...it, level: lvl + 1 };
    const cmp = Object.keys(it.stats).map((k) => {
      const before = formatStatLine(k, itemStat(it, k));
      const after = formatStatLine(k, itemStat(nextMock, k));
      return `${before} <span class="upg-arrow">&rarr; ${after}</span>`;
    }).join('<br>');
    const canAfford = data.scrap >= cost.scrap && data.cuda >= cost.cuda;

    detail.innerHTML =
      `<h3 style="margin:0 0 6px;color:${rar.css}">${escapeHtml(it.name)} +${lvl} &rarr; +${lvl + 1}</h3>` +
      `<div>Slot: <b>${EQUIP_NAMES[it.slot]}</b> &bull; Rarity: <b>${rar.name}</b> &bull; Sukses: <b>100%</b></div>` +
      `<div class="upg-compare">${cmp}</div>` +
      `<div style="margin-bottom:12px">Biaya: <b>${formatNum(cost.scrap)} Scrap</b> &amp; <b>${formatNum(cost.cuda)} CUDA</b></div>` +
      `<button id="btn-do-upgrade" class="btn primary" ${canAfford ? '' : 'disabled'}>Upgrade ke +${lvl + 1}</button>`;
    const upgBtn = detail.querySelector('#btn-do-upgrade');
    if (upgBtn) upgBtn.addEventListener('click', () => onUpgrade(sel));
  }

  // ---------- CPU Choice (Stage 3) ----------
  showCpuChoice(gen, onPick) {
    const g = GENS[gen] || GENS[1];
    this.el['cpu-intel-name'].textContent = g.cpu.intel;
    this.el['cpu-amd-name'].textContent = g.cpu.amd;
    this.show('cpu-modal');
    const bi = this.el['btn-cpu-intel'];
    const ba = this.el['btn-cpu-amd'];
    const cleanup = () => {
      this.hide('cpu-modal');
      bi.removeEventListener('click', pickI);
      ba.removeEventListener('click', pickA);
    };
    const pickI = () => { cleanup(); onPick('intel'); };
    const pickA = () => { cleanup(); onPick('amd'); };
    bi.addEventListener('click', pickI);
    ba.addEventListener('click', pickA);
  }

  showStageClear(info, onDone) {
    this.el['clear-title'].textContent = info.titleOverride || `Stage ${info.stageId}: ${info.stageName} (Gen ${info.gen})`;
    const secs = Math.floor(info.time);
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    this.el['clear-stats'].innerHTML =
      `Waktu: <b>${mm}:${ss}</b><br>` +
      `Musuh dikalahkan: <b>${info.kills}</b><br>` +
      `Scrap didapat: <b>+${formatNum(info.scrap)}</b><br>` +
      `Perlengkapan: <b>${info.items} item</b><br>` +
      `Hadiah Komponen: <b>${escapeHtml(info.componentText)}</b>`;
    this.show('clear-modal');
    const btn = this.el['btn-clear-hub'];
    const click = () => {
      btn.removeEventListener('click', click);
      this.hide('clear-modal');
      onDone();
    };
    btn.addEventListener('click', click);
  }

  showGameOver(onDone) {
    this.show('gameover-modal');
    const btn = this.el['btn-gameover-hub'];
    const click = () => {
      btn.removeEventListener('click', click);
      this.hide('gameover-modal');
      onDone();
    };
    btn.addEventListener('click', click);
  }

  renderGenTerminal(data, onSelect, onUnlock) {
    const cur = GENS[data.activeGen] || GENS[1];
    this.el['gen-modal-active'].textContent = `Gen ${cur.gen} (${cur.tier})`;
    this.el['gen-modal-cuda'].textContent = formatNum(data.cuda);
    const grid = this.el['gen-grid'];
    grid.innerHTML = '';

    for (let g = 1; g <= MAX_GEN; g++) {
      const cfg = GENS[g];
      const unlocked = g <= data.genUnlocked;
      const active = g === data.activeGen;
      const nextLock = g === data.genUnlocked + 1;
      const rig = data.rigs && data.rigs[g];
      const rr = computeCudaRate(rig);

      const card = document.createElement('div');
      card.className = 'gen-card' + (active ? ' active' : !unlocked ? ' locked' : '');
      card.innerHTML =
        `<div class="gen-card-head"><span>GEN ${g} &bull; ${escapeHtml(cfg.tier)}</span><span class="gen-badge">${active ? 'AKTIF' : unlocked ? 'TERBUKA' : 'TERKUNCI'}</span></div>` +
        `<div class="gen-specs">` +
        `<b>RAM:</b> ${escapeHtml(cfg.ram)}<br>` +
        `<b>Casing:</b> ${escapeHtml(cfg.casing)}<br>` +
        `<b>CPU:</b> ${escapeHtml(cfg.cpu.intel)} / ${escapeHtml(cfg.cpu.amd)}<br>` +
        `<b>GPU:</b> ${escapeHtml(cfg.gpu)}` +
        `</div>` +
        `<div class="gen-meta">PC #${g}: ${rr.count}/4 terpasang &bull; +${cfg.cuda} CUDA/s</div>`;

      const btn = document.createElement('button');
      btn.className = 'btn small-btn' + (active ? '' : unlocked ? ' primary' : '');
      if (active) {
        btn.textContent = 'Sedang Aktif';
        btn.disabled = true;
      } else if (unlocked) {
        btn.textContent = `Pilih Gen ${g}`;
        btn.addEventListener('click', () => onSelect(g));
      } else if (nextLock) {
        const canBuy = data.cuda >= cfg.unlockCost;
        btn.textContent = `Buka (${formatNum(cfg.unlockCost)} CUDA)`;
        btn.disabled = !canBuy;
        if (canBuy) {
          btn.className = 'btn small-btn primary';
          btn.addEventListener('click', () => onUnlock(g));
        }
      } else {
        btn.textContent = `Buka Gen ${g - 1} dulu`;
        btn.disabled = true;
      }
      card.appendChild(btn);
      grid.appendChild(card);
    }
  }

  renderSkinCatalog(data, activeCat, onCategory, onEquip, onUnlock, onPreview) {
    const crystals = data.crystals || 0;
    const unlocked = new Set(data.unlockedSkins || [DEFAULT_SKIN]);
    const activeSkin = data.activeSkin || DEFAULT_SKIN;
    this.el['skin-modal-crystals'].textContent = formatNum(crystals);

    const tabs = this.el['skin-tabs'];
    tabs.innerHTML = '';
    for (const cat of SKIN_CATEGORIES) {
      const b = document.createElement('button');
      b.className = 'skin-tab' + (activeCat === cat.id ? ' active' : '');
      b.textContent = cat.name;
      b.addEventListener('click', () => onCategory(cat.id));
      tabs.appendChild(b);
    }

    const grid = this.el['skin-grid'];
    grid.innerHTML = '';
    for (const id of SKIN_ORDER) {
      const sk = SKINS[id];
      if (!sk) continue;
      if (activeCat !== 'all' && sk.category !== activeCat) continue;
      const isOwned = unlocked.has(id) || sk.cost === 0;
      const isEquipped = activeSkin === id;

      const card = document.createElement('div');
      card.className = 'skin-card' + (isEquipped ? ' equipped' : isOwned ? ' unlocked' : ' locked');
      card.style.setProperty('--sk', sk.accent);
      if (onPreview) {
        card.addEventListener('mouseenter', () => onPreview(id));
        card.addEventListener('click', () => onPreview(id));
      }

      const dots = (sk.swatch || [sk.accent])
        .map((c) => `<span class="skin-dot" style="background:${c}"></span>`)
        .join('');

      card.innerHTML =
        `<div class="skin-preview">` +
          `<div class="skin-swatches">${dots}</div>` +
          `<span class="skin-tag">${escapeHtml(sk.tag)}</span>` +
        `</div>` +
        `<div class="skin-name">${escapeHtml(sk.name)}</div>` +
        `<div class="skin-desc">${escapeHtml(sk.desc)}</div>`;

      const btn = document.createElement('button');
      if (isEquipped) {
        btn.className = 'skin-btn active';
        btn.textContent = '\u2713 Sedang Dipakai';
        btn.disabled = true;
      } else if (isOwned) {
        btn.className = 'skin-btn equip';
        btn.textContent = 'Pakai Skin Ini';
        btn.addEventListener('click', () => onEquip(id));
      } else {
        const canBuy = crystals >= sk.cost;
        btn.className = 'skin-btn buy';
        btn.textContent = canBuy
          ? `Tukar ${sk.cost} \uD83D\uDC8E Kristal Skin`
          : `Butuh ${sk.cost} \uD83D\uDC8E Kristal (Mainkan Raid!)`;
        btn.disabled = !canBuy;
        if (canBuy) btn.addEventListener('click', () => onUnlock(id));
      }
      card.appendChild(btn);
      grid.appendChild(card);
    }
  }

  showEnding(data, onContinue) {
    const mins = Math.max(1, Math.round((data.stats.playTime || 0) / 60));
    this.el['ending-stats'].innerHTML =
      `Total Musuh Dikalahkan: <b>${formatNum(data.stats.kills)}</b><br>` +
      `Boss Dikalahkan: <b>${formatNum(data.stats.bossKills)}</b><br>` +
      `Komponen Ditemukan: <b>${formatNum(data.stats.componentsFound)}</b><br>` +
      `Waktu Bermain: <b>${mins} menit</b>`;
    this.show('ending-modal');
    const btn = this.el['btn-ending-continue'];
    const click = () => {
      btn.removeEventListener('click', click);
      this.hide('ending-modal');
      onContinue();
    };
    btn.addEventListener('click', click);
  }

  // ===================== NAVIGASI UI CONTROLLER (XBOX / PLAYSTATION) =====================
  clearGamepadFocus() {
    if (this._gpFocusEl) {
      this._gpFocusEl.classList.remove('gp-focus');
      this._gpFocusEl = null;
    }
  }

  updateGamepadUI(input, dt) {
    if (!input || input.activeDevice === 'kbm' || !input.gpConnected) {
      this.clearGamepadFocus();
      return;
    }
    const order = [
      'ending-modal', 'coop-modal', 'newsave-modal', 'load-modal',
      'controls-panel', 'skin-modal', 'armory-modal', 'inv-modal',
      'gen-modal', 'stageclear', 'gameover', 'pause', 'menu'
    ];
    let root = null;
    for (let i = 0; i < order.length; i++) {
      const el = this.el[order[i]];
      if (el && !el.classList.contains('hidden')) { root = el; break; }
    }
    if (!root) {
      this.clearGamepadFocus();
      return;
    }

    // Kumpulkan semua elemen interaktif yang terlihat di modal/menu aktif
    const raw = root.querySelectorAll('button, input[type="range"], select, .tab-btn');
    const items = [];
    for (let i = 0; i < raw.length; i++) {
      const it = raw[i];
      if (it.disabled || it.classList.contains('hidden')) continue;
      if (it.offsetParent === null) continue;
      items.push(it);
    }
    if (!items.length) {
      this.clearGamepadFocus();
      return;
    }

    let idx = items.indexOf(this._gpFocusEl);
    if (idx < 0) {
      idx = 0;
      this.clearGamepadFocus();
      this._gpFocusEl = items[0];
      this._gpFocusEl.classList.add('gp-focus');
    }

    // Scroll konten modal secara halus dengan Right Stick Y
    if (Math.abs(input.gpLookY) > 0.18) {
      const scroller = root.querySelector('.modal-body, .skin-grid, .inv-list, .armory-grid, .controls-body, .panel') || root;
      if (scroller && scroller.scrollHeight > scroller.clientHeight) {
        scroller.scrollTop += input.gpLookY * 460 * dt;
      }
    }

    // Pindah Tab dengan LB / RB bila modal punya tab
    if (input.wasPressed('GamepadLB') || input.wasPressed('GamepadRB')) {
      const tabs = Array.from(root.querySelectorAll('.tab-btn, [data-tab]')).filter((t) => !t.disabled && t.offsetParent !== null);
      if (tabs.length > 1) {
        let curT = tabs.findIndex((t) => t.classList.contains('active'));
        if (curT < 0) curT = 0;
        const dir = input.wasPressed('GamepadRB') ? 1 : -1;
        const nextTab = tabs[(curT + dir + tabs.length) % tabs.length];
        nextTab.click();
        if (input.rumble) input.rumble(30, 0.14, 0.22);
        return;
      }
    }

    // Navigasi fokus dengan D-Pad atau Left Stick (dengan repeat cooldown)
    if (this._gpNavCd === undefined) this._gpNavCd = 0;
    if (this._gpNavCd > 0) this._gpNavCd = Math.max(0, this._gpNavCd - dt);

    let step = 0;
    let horiz = 0;
    if (input.wasPressed('GamepadDown')) step = 1;
    else if (input.wasPressed('GamepadUp')) step = -1;
    else if (input.wasPressed('GamepadRight')) { step = 1; horiz = 1; }
    else if (input.wasPressed('GamepadLeft')) { step = -1; horiz = -1; }
    else if (this._gpNavCd <= 0) {
      if (input.gpMoveY > 0.55) { step = 1; this._gpNavCd = 0.19; }
      else if (input.gpMoveY < -0.55) { step = -1; this._gpNavCd = 0.19; }
      else if (input.gpMoveX > 0.55) { step = 1; horiz = 1; this._gpNavCd = 0.19; }
      else if (input.gpMoveX < -0.55) { step = -1; horiz = -1; this._gpNavCd = 0.19; }
    }

    // Jika fokus berada pada slider volume/sensitivitas, kiri/kanan langsung ubah nilainya!
    const curEl = items[idx];
    if (horiz !== 0 && curEl && curEl.tagName === 'INPUT' && curEl.type === 'range') {
      const min = parseFloat(curEl.min || '0');
      const max = parseFloat(curEl.max || '100');
      const stp = parseFloat(curEl.step || '1') || (max - min) / 20;
      const nextVal = Math.max(min, Math.min(max, parseFloat(curEl.value || '0') + horiz * stp * 2));
      curEl.value = String(nextVal);
      curEl.dispatchEvent(new Event('input', { bubbles: true }));
      curEl.dispatchEvent(new Event('change', { bubbles: true }));
      if (input.rumble) input.rumble(20, 0.1, 0.15);
      step = 0;
    }

    if (step !== 0) {
      idx = (idx + step + items.length) % items.length;
      this.clearGamepadFocus();
      this._gpFocusEl = items[idx];
      this._gpFocusEl.classList.add('gp-focus');
      if (this._gpFocusEl.scrollIntoView) {
        this._gpFocusEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (input.rumble) input.rumble(22, 0.08, 0.12);
    }

    // Tombol A / Cross atau X / Square = klik tombol terfokus!
    if (input.wasPressed('GamepadA') || input.wasPressed('GamepadX')) {
      const target = this._gpFocusEl;
      if (target && !target.disabled && target.offsetParent !== null) {
        target.click();
        if (input.rumble) input.rumble(40, 0.18, 0.28);
      }
    }
  }
}
