// audio.js — semua suara prosedural lewat Web Audio API (SFX + BGM generatif).
// Konteks audio baru dibuat setelah interaksi pertama pengguna (kebijakan autoplay).

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

const MUSIC = {
  hub: { bpm: 84, vol: 0.9 },
  dungeon: { bpm: 108, vol: 0.85 },
  boss: { bpm: 150, vol: 0.85 }
};

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.7;
    this.muted = false;
    this.mode = 'none';
    this.wanted = 'hub';
    this.step = 0;
    this.nextTime = 0;
    this.stepDur = 0.18;
    this.switchToken = 0;
    this.switchTimer = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -12;
    this.comp.ratio.value = 4;
    this.master.connect(this.comp);
    this.comp.connect(c.destination);
    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);
    this.musicBus = c.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.master);

    const len = Math.floor(c.sampleRate * 2);
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.ready = true;
    this.applyVolume();
    if (c.state === 'suspended') c.resume().catch(() => {});
    const w = this.wanted;
    this.mode = 'none';
    this.setMusic(w);
  }

  applyVolume() {
    if (!this.ready) return;
    const v = this.muted ? 0 : this.volume;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  setVolume(v) { this.volume = Math.min(1, Math.max(0, v)); this.applyVolume(); }
  setMuted(m) { this.muted = !!m; this.applyVolume(); }

  // ---------- Primitif ----------
  _time(o) {
    if (o.at !== undefined) return o.at;
    return this.ctx.currentTime + (o.delay || 0);
  }

  tone(o) {
    if (!this.ready) return;
    const c = this.ctx;
    const t = this._time(o);
    const dur = o.dur || 0.2;
    const vol = Math.max(0.0002, o.vol === undefined ? 0.2 : o.vol);
    const atk = o.attack || 0.005;
    const osc = c.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, o.freq), t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t + dur);
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, atk + 0.01));
    let node = osc;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = o.filter;
      f.frequency.setValueAtTime(o.filterFreq || 1000, t);
      f.Q.value = o.q || 1;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(o.dest || this.sfxBus);
    osc.start(t);
    osc.stop(t + Math.max(dur, atk + 0.01) + 0.05);
  }

  noise(o) {
    if (!this.ready) return;
    const c = this.ctx;
    const t = this._time(o);
    const dur = o.dur || 0.1;
    const vol = Math.max(0.0002, o.vol === undefined ? 0.2 : o.vol);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 1000, t);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + dur);
    f.Q.value = o.q || 0.8;
    const g = c.createGain();
    const atk = o.attack || 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, atk + 0.01));
    src.connect(f);
    f.connect(g);
    g.connect(o.dest || this.sfxBus);
    src.start(t, Math.random() * 1.5, Math.max(dur, atk + 0.01) + 0.05);
  }

  // ---------- SFX ----------
  click() { this.tone({ type: 'square', freq: 880, dur: 0.05, vol: 0.05, filter: 'lowpass', filterFreq: 3000 }); }
  blip() {
    this.tone({ type: 'square', freq: 620 + Math.random() * 120, dur: 0.05, vol: 0.04, filter: 'lowpass', filterFreq: 2500 });
    this.tone({ type: 'square', freq: 820 + Math.random() * 120, dur: 0.05, vol: 0.035, delay: 0.06, filter: 'lowpass', filterFreq: 2500 });
  }
  footstep(sprint) {
    this.noise({ dur: 0.07, vol: sprint ? 0.11 : 0.07, filter: 'lowpass', freq: 280 + Math.random() * 260 });
    this.tone({ type: 'sine', freq: 85 + Math.random() * 25, freqEnd: 55, dur: 0.07, vol: 0.05 });
  }
  jump() { this.tone({ type: 'square', freq: 280, freqEnd: 620, dur: 0.13, vol: 0.045, filter: 'lowpass', filterFreq: 1800 }); }
  land() { this.noise({ dur: 0.12, vol: 0.1, filter: 'lowpass', freq: 380 }); }
  pickup() {
    [0, 4, 7, 12].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(76 + n), dur: 0.16, vol: 0.07, delay: i * 0.05 }));
  }
  coin() {
    this.tone({ type: 'square', freq: 1320, dur: 0.06, vol: 0.04, filter: 'lowpass', filterFreq: 4000 });
    this.tone({ type: 'square', freq: 1760, dur: 0.12, vol: 0.04, delay: 0.06, filter: 'lowpass', filterFreq: 4000 });
  }
  upgrade() {
    [0, 4, 7, 11, 14, 19].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(72 + n), dur: 0.25, vol: 0.07, delay: i * 0.06 }));
    this.noise({ dur: 0.6, vol: 0.05, filter: 'highpass', freq: 6000, delay: 0.1 });
    this.tone({ type: 'sine', freq: 180, freqEnd: 90, dur: 0.2, vol: 0.12 });
  }
  portal() {
    this.noise({ dur: 1.1, vol: 0.16, filter: 'bandpass', freq: 200, freqEnd: 3200, q: 2, attack: 0.2 });
    this.tone({ type: 'sawtooth', freq: 70, freqEnd: 700, dur: 1.0, vol: 0.05, filter: 'lowpass', filterFreq: 1500, attack: 0.1 });
    this.tone({ type: 'sine', freq: 300, freqEnd: 1200, dur: 0.9, vol: 0.05, attack: 0.3 });
  }
  roleSelect() {
    [60, 64, 67, 72].forEach((n, i) => this.tone({ type: 'square', freq: midi(n), dur: 0.18, vol: 0.04, delay: i * 0.07, filter: 'lowpass', filterFreq: 2200 }));
    this.tone({ type: 'triangle', freq: midi(84), dur: 0.5, vol: 0.06, delay: 0.3 });
  }
  install() {
    this.noise({ dur: 0.04, vol: 0.12, filter: 'highpass', freq: 2500 });
    this.noise({ dur: 0.04, vol: 0.12, filter: 'highpass', freq: 2500, delay: 0.12 });
    this.tone({ type: 'sine', freq: 220, freqEnd: 880, dur: 0.4, vol: 0.08, delay: 0.18 });
  }
  powerOn() {
    this.tone({ type: 'sawtooth', freq: 55, freqEnd: 220, dur: 1.2, vol: 0.07, filter: 'lowpass', filterFreq: 900, attack: 0.3 });
    [0, 7, 12, 16, 19, 24].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(64 + n), dur: 0.4, vol: 0.06, delay: 0.5 + i * 0.08 }));
  }
  error() {
    this.tone({ type: 'square', freq: 160, dur: 0.12, vol: 0.06, filter: 'lowpass', filterFreq: 900 });
    this.tone({ type: 'square', freq: 120, dur: 0.16, vol: 0.06, delay: 0.13, filter: 'lowpass', filterFreq: 900 });
  }
  hit(crit) {
    this.noise({ dur: 0.08, vol: crit ? 0.2 : 0.14, filter: 'bandpass', freq: crit ? 2200 : 1300, q: 1.2 });
    this.tone({ type: 'sine', freq: crit ? 260 : 180, freqEnd: 60, dur: 0.12, vol: 0.12 });
  }
  hurt() {
    this.tone({ type: 'sawtooth', freq: 240, freqEnd: 100, dur: 0.22, vol: 0.09, filter: 'lowpass', filterFreq: 1200 });
    this.noise({ dur: 0.1, vol: 0.1, filter: 'lowpass', freq: 900 });
  }
  attack(role) {
    switch (role) {
      case 'assassin':
        this.noise({ dur: 0.12, vol: 0.12, filter: 'highpass', freq: 2000, freqEnd: 6000, attack: 0.01 });
        this.tone({ type: 'triangle', freq: 1200, freqEnd: 500, dur: 0.08, vol: 0.03 });
        break;
      case 'marksman':
        this.tone({ type: 'sawtooth', freq: 1800, freqEnd: 120, dur: 0.25, vol: 0.08, filter: 'lowpass', filterFreq: 4000 });
        this.noise({ dur: 0.15, vol: 0.12, filter: 'bandpass', freq: 3000, freqEnd: 400 });
        this.tone({ type: 'sine', freq: 90, freqEnd: 40, dur: 0.2, vol: 0.14 });
        break;
      case 'guardian':
        this.noise({ dur: 0.25, vol: 0.08, filter: 'lowpass', freq: 600, freqEnd: 200, attack: 0.08 });
        this.tone({ type: 'sine', freq: 120, freqEnd: 45, dur: 0.3, vol: 0.18, delay: 0.18 });
        this.noise({ dur: 0.15, vol: 0.14, filter: 'lowpass', freq: 1200, delay: 0.18 });
        break;
      case 'hacker':
        this.tone({ type: 'square', freq: 400, freqEnd: 1600, dur: 0.14, vol: 0.04, filter: 'lowpass', filterFreq: 3000 });
        this.tone({ type: 'sine', freq: 900, freqEnd: 1800, dur: 0.12, vol: 0.04, delay: 0.03 });
        break;
      case 'sword':
        this.noise({ dur: 0.18, vol: 0.15, filter: 'bandpass', freq: 900, freqEnd: 3200, q: 1.2, attack: 0.01 });
        this.tone({ type: 'sawtooth', freq: 340, freqEnd: 110, dur: 0.16, vol: 0.06, filter: 'lowpass', filterFreq: 1600 });
        break;
      case 'rpg':
        this.noise({ dur: 0.35, vol: 0.22, filter: 'bandpass', freq: 600, freqEnd: 180, q: 0.9, attack: 0.01 });
        this.tone({ type: 'sawtooth', freq: 180, freqEnd: 55, dur: 0.3, vol: 0.14, filter: 'lowpass', filterFreq: 900 });
        break;
      case 'cyclops':
        // Suara tembakan laser Ruby-Quartz Cyclops X-Men yang khas!
        this.tone({ type: 'sawtooth', freq: 1450, freqEnd: 420, dur: 0.22, vol: 0.11, filter: 'bandpass', filterFreq: 1800, q: 1.8 });
        this.tone({ type: 'square', freq: 240, freqEnd: 140, dur: 0.18, vol: 0.08, filter: 'lowpass', filterFreq: 1100 });
        this.noise({ dur: 0.18, vol: 0.12, filter: 'bandpass', freq: 2800, freqEnd: 900, q: 1.5 });
        break;
      default:
        this.click();
    }
  }
  skill(role) {
    switch (role) {
      case 'assassin':
        this.noise({ dur: 0.35, vol: 0.16, filter: 'bandpass', freq: 600, freqEnd: 5000, q: 1.5 });
        this.tone({ type: 'sine', freq: 200, freqEnd: 900, dur: 0.25, vol: 0.06 });
        break;
      case 'marksman':
        this.tone({ type: 'sawtooth', freq: 200, freqEnd: 2400, dur: 0.35, vol: 0.05, filter: 'lowpass', filterFreq: 5000 });
        this.tone({ type: 'sawtooth', freq: 2600, freqEnd: 80, dur: 0.45, vol: 0.1, delay: 0.32, filter: 'lowpass', filterFreq: 5000 });
        this.noise({ dur: 0.4, vol: 0.18, filter: 'bandpass', freq: 2500, freqEnd: 200, delay: 0.32 });
        break;
      case 'guardian':
        this.tone({ type: 'triangle', freq: 220, dur: 0.6, vol: 0.08, attack: 0.05 });
        this.tone({ type: 'triangle', freq: 330, dur: 0.6, vol: 0.06, attack: 0.05 });
        this.noise({ dur: 0.3, vol: 0.08, filter: 'highpass', freq: 4000 });
        break;
      case 'hacker':
        for (let i = 0; i < 6; i++) this.tone({ type: 'square', freq: 200 + Math.random() * 1200, dur: 0.06, vol: 0.035, delay: i * 0.05, filter: 'lowpass', filterFreq: 3000 });
        this.tone({ type: 'sawtooth', freq: 60, freqEnd: 40, dur: 0.6, vol: 0.06, filter: 'lowpass', filterFreq: 400 });
        break;
      case 'sword':
        this.noise({ dur: 0.5, vol: 0.22, filter: 'bandpass', freq: 600, freqEnd: 2400, q: 1.0 });
        this.tone({ type: 'sawtooth', freq: 180, freqEnd: 70, dur: 0.45, vol: 0.12, filter: 'lowpass', filterFreq: 1400 });
        this.tone({ type: 'square', freq: 820, freqEnd: 260, dur: 0.22, vol: 0.05, delay: 0.05, filter: 'lowpass', filterFreq: 2800 });
        break;
      case 'rpg':
        this.noise({ dur: 0.55, vol: 0.25, filter: 'lowpass', freq: 1400, freqEnd: 140 });
        this.tone({ type: 'sawtooth', freq: 240, freqEnd: 42, dur: 0.48, vol: 0.16, filter: 'lowpass', filterFreq: 1000 });
        break;
      case 'cyclops':
        // Raungan laser optik raksasa Cyclops X-Men!
        this.tone({ type: 'sawtooth', freq: 980, freqEnd: 190, dur: 0.52, vol: 0.15, filter: 'bandpass', filterFreq: 1500, q: 1.4 });
        this.tone({ type: 'sawtooth', freq: 1960, freqEnd: 520, dur: 0.44, vol: 0.1, filter: 'highpass', filterFreq: 600 });
        this.noise({ dur: 0.48, vol: 0.2, filter: 'bandpass', freq: 2400, freqEnd: 450, q: 1.2 });
        break;
      default:
        this.click();
    }
  }
  reload() {
    this.noise({ dur: 0.05, vol: 0.1, filter: 'highpass', freq: 3000 });
    this.tone({ type: 'sine', freq: 300, freqEnd: 900, dur: 0.6, vol: 0.04, delay: 0.1, attack: 0.3 });
    this.noise({ dur: 0.05, vol: 0.12, filter: 'highpass', freq: 3000, delay: 1.1 });
  }
  enemyAttack() { this.tone({ type: 'square', freq: 300, freqEnd: 150, dur: 0.12, vol: 0.04, filter: 'lowpass', filterFreq: 1500 }); }
  enemyShoot() { this.tone({ type: 'square', freq: 900, freqEnd: 300, dur: 0.12, vol: 0.035, filter: 'lowpass', filterFreq: 2500 }); }
  enemyDie() {
    this.noise({ dur: 0.3, vol: 0.14, filter: 'lowpass', freq: 2200, freqEnd: 200 });
    this.tone({ type: 'square', freq: 420, freqEnd: 70, dur: 0.25, vol: 0.05, filter: 'lowpass', filterFreq: 1800 });
  }
  thunder() {
    this.noise({ dur: 0.85, vol: 0.3, filter: 'lowpass', freq: 2600, freqEnd: 90, attack: 0.005 });
    this.tone({ type: 'sawtooth', freq: 920, freqEnd: 65, dur: 0.55, vol: 0.15, filter: 'bandpass', filterFreq: 700 });
    this.tone({ type: 'sine', freq: 95, freqEnd: 28, dur: 0.7, vol: 0.24 });
  }
  explosion() {
    this.noise({ dur: 0.6, vol: 0.25, filter: 'lowpass', freq: 1800, freqEnd: 100 });
    this.tone({ type: 'sine', freq: 110, freqEnd: 30, dur: 0.5, vol: 0.22 });
  }
  heliFlight() {
    // Suara baling-baling helikopter lepas landas & melaju melintasi lautan!
    for (let i = 0; i < 16; i++) {
      const delay = i * 0.24;
      const f = 140 + Math.sin(i * 0.4) * 35;
      this.noise({ dur: 0.14, vol: 0.11, filter: 'lowpass', freq: 420 + (i % 3) * 80, delay });
      this.tone({ type: 'triangle', freq: f, freqEnd: 65, dur: 0.14, vol: 0.08, delay });
    }
  }
  chest() {
    this.noise({ dur: 0.08, vol: 0.1, filter: 'lowpass', freq: 800 });
    [0, 3, 7, 12, 15].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(67 + n), dur: 0.2, vol: 0.06, delay: 0.1 + i * 0.06 }));
  }
  door() {
    this.tone({ type: 'sawtooth', freq: 70, freqEnd: 50, dur: 0.8, vol: 0.07, filter: 'lowpass', filterFreq: 400 });
    this.noise({ dur: 0.8, vol: 0.06, filter: 'lowpass', freq: 500 });
  }
  telegraph() { this.tone({ type: 'sawtooth', freq: 400, freqEnd: 900, dur: 0.35, vol: 0.05, filter: 'lowpass', filterFreq: 2500 }); }
  laser() {
    this.tone({ type: 'sawtooth', freq: 1200, freqEnd: 600, dur: 0.5, vol: 0.07, filter: 'lowpass', filterFreq: 3500 });
    this.tone({ type: 'square', freq: 1215, freqEnd: 610, dur: 0.5, vol: 0.03 });
  }
  bossRoar() {
    this.tone({ type: 'sawtooth', freq: 120, freqEnd: 50, dur: 1.3, vol: 0.16, filter: 'lowpass', filterFreq: 900, attack: 0.05 });
    this.tone({ type: 'sawtooth', freq: 126, freqEnd: 53, dur: 1.3, vol: 0.12, filter: 'lowpass', filterFreq: 900, attack: 0.05 });
    this.noise({ dur: 1.2, vol: 0.14, filter: 'bandpass', freq: 400, freqEnd: 150, q: 1.5, attack: 0.05 });
  }
  victory() {
    [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, i) => this.tone({ type: 'square', freq: midi(64 + n), dur: 0.22, vol: 0.05, delay: i * 0.12, filter: 'lowpass', filterFreq: 2600 }));
    this.tone({ type: 'triangle', freq: midi(88), dur: 1.2, vol: 0.06, delay: 1.0 });
  }
  defeat() {
    [7, 3, 0, -5].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(60 + n), dur: 0.4, vol: 0.07, delay: i * 0.25 }));
  }
  jumpscare() {
    this.noise({ dur: 1.35, vol: 0.55, filter: 'highpass', freq: 300, attack: 0.005 });
    this.tone({ type: 'sawtooth', freq: 1500, freqEnd: 280, dur: 1.3, vol: 0.28, attack: 0.005 });
    this.tone({ type: 'sawtooth', freq: 1580, freqEnd: 300, dur: 1.3, vol: 0.22, attack: 0.005 });
    this.tone({ type: 'square', freq: 58, freqEnd: 40, dur: 1.35, vol: 0.3, attack: 0.005 });
    this.tone({ type: 'square', freq: 3100, freqEnd: 2200, dur: 0.5, vol: 0.08, attack: 0.005 });
  }

  // ---------- BGM generatif ----------
  setMusic(mode) {
    this.wanted = mode;
    if (!this.ready || mode === this.mode) return;
    const token = ++this.switchToken;
    const c = this.ctx;
    this.musicBus.gain.cancelScheduledValues(c.currentTime);
    this.musicBus.gain.setTargetAtTime(0, c.currentTime, 0.12);
    clearTimeout(this.switchTimer);
    this.switchTimer = setTimeout(() => {
      if (token !== this.switchToken || !this.ready) return;
      this.mode = mode;
      this.step = 0;
      this.nextTime = this.ctx.currentTime + 0.05;
      const cfg = MUSIC[mode];
      if (cfg) {
        this.stepDur = 60 / cfg.bpm / 4;
        this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
        this.musicBus.gain.setTargetAtTime(cfg.vol, this.ctx.currentTime, 0.4);
      }
    }, 500);
  }

  update() {
    if (!this.ready || !MUSIC[this.mode]) return;
    const c = this.ctx;
    if (c.state !== 'running') return;
    if (this.nextTime < c.currentTime - 0.3) this.nextTime = c.currentTime + 0.05;
    let guard = 0;
    while (this.nextTime < c.currentTime + 0.25 && guard++ < 32) {
      this.playStep(this.mode, this.step, this.nextTime);
      this.nextTime += this.stepDur;
      this.step++;
    }
  }

  playStep(mode, step, t) {
    const s = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const M = this.musicBus;
    const sd = this.stepDur;
    if (mode === 'hub') {
      const chords = [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 64]];
      const ch = chords[bar];
      if (s === 0) {
        for (const n of ch) this.tone({ type: 'triangle', freq: midi(n - 12), at: t, dur: sd * 16 * 0.98, vol: 0.03, attack: 0.6, dest: M, filter: 'lowpass', filterFreq: 1100 });
        this.tone({ type: 'sine', freq: midi(ch[0] - 24), at: t, dur: sd * 14, vol: 0.06, attack: 0.2, dest: M });
      }
      if (s % 2 === 0) {
        const pat = [0, 2, 1, 3, 2, 1, 3, 2];
        const n = ch[pat[(s / 2) % 8]] + 12;
        if (Math.random() < 0.8) this.tone({ type: 'sine', freq: midi(n), at: t, dur: 0.55, vol: 0.028, attack: 0.01, dest: M });
      }
      if (s === 10 && Math.random() < 0.5) this.tone({ type: 'sine', freq: midi(ch[1] + 24), at: t, dur: 1.4, vol: 0.016, dest: M });
    } else if (mode === 'dungeon') {
      const roots = [45, 41, 38, 40];
      const qual = [[0, 3, 7], [0, 4, 7], [0, 3, 7], [0, 4, 7]];
      const r = roots[bar];
      if (s === 0) for (const q of qual[bar]) this.tone({ type: 'sawtooth', freq: midi(r + 24 + q), at: t, dur: sd * 16, vol: 0.012, attack: 0.5, dest: M, filter: 'lowpass', filterFreq: 700 });
      if (s % 2 === 0) this.tone({ type: 'sawtooth', freq: midi(r + (s % 8 === 6 ? 12 : 0)), at: t, dur: sd * 1.8, vol: 0.055, dest: M, filter: 'lowpass', filterFreq: 480 });
      if (s === 0 || s === 8 || s === 10) this.tone({ type: 'sine', freq: 130, freqEnd: 45, at: t, dur: 0.18, vol: 0.2, dest: M });
      if (s % 4 === 2) this.noise({ at: t, dur: 0.04, vol: 0.025, filter: 'highpass', freq: 7000, dest: M });
      if (s === 4 || s === 12) this.noise({ at: t, dur: 0.12, vol: 0.05, filter: 'bandpass', freq: 1800, dest: M });
      if (s % 4 === 0 && Math.random() < 0.35) {
        const scale = [69, 72, 74, 76, 79, 81];
        this.tone({ type: 'square', freq: midi(scale[Math.floor(Math.random() * scale.length)]), at: t, dur: 0.3, vol: 0.022, dest: M, filter: 'lowpass', filterFreq: 1800 });
      }
    } else if (mode === 'boss') {
      const roots = [50, 46, 43, 45];
      const qual = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 3, 7, 12], [0, 4, 7, 12]];
      const r = roots[bar];
      if (s % 4 === 0) this.tone({ type: 'sine', freq: 150, freqEnd: 40, at: t, dur: 0.16, vol: 0.24, dest: M });
      if (s === 4 || s === 12) {
        this.noise({ at: t, dur: 0.14, vol: 0.08, filter: 'bandpass', freq: 1700, dest: M });
        this.tone({ type: 'triangle', freq: 220, freqEnd: 140, at: t, dur: 0.08, vol: 0.06, dest: M });
      }
      this.noise({ at: t, dur: 0.03, vol: s % 2 ? 0.012 : 0.022, filter: 'highpass', freq: 8000, dest: M });
      this.tone({ type: 'sawtooth', freq: midi(r - 12 + (s % 4 === 3 ? 12 : 0)), at: t, dur: sd * 0.9, vol: 0.045, dest: M, filter: 'lowpass', filterFreq: 650 });
      if (s % 2 === 0) {
        const q = qual[bar][(s / 2) % 4];
        this.tone({ type: 'square', freq: midi(r + 12 + q), at: t, dur: sd * 1.6, vol: 0.022, dest: M, filter: 'lowpass', filterFreq: 2400 });
      }
      if (s === 0) for (const q of qual[bar]) this.tone({ type: 'sawtooth', freq: midi(r + q), at: t, dur: 0.3, vol: 0.022, dest: M, filter: 'lowpass', filterFreq: 1500 });
    }
  }
}
