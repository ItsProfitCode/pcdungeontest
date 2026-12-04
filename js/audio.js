// audio.js — semua suara prosedural lewat Web Audio API (SFX + BGM generatif).
// Konteks audio baru dibuat setelah interaksi pertama pengguna (kebijakan autoplay).

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

const MUSIC = {
  hub: { bpm: 84, vol: 0.9 },
  dungeon: { bpm: 108, vol: 0.85 },
  boss: { bpm: 150, vol: 0.85 },
  special_boss: { bpm: 136, vol: 0.95 }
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
    this.comp.threshold.value = -10;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 5;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.14;
    this.master.connect(this.comp);
    this.comp.connect(c.destination);
    this.sfxBus = c.createGain();
    this.sfxBus.gain.value = 0.92;
    this.sfxBus.connect(this.master);

    // Stereo room reverb ringan (0.42s) agar dentingan baja, petir Mjolnir, rantai Blades of Chaos & laser terasa sinematik!
    this.wetBus = c.createGain();
    this.wetBus.gain.value = 0.24;
    this.reverbConv = c.createConvolver();
    const irLen = Math.floor(c.sampleRate * 0.42);
    const irBuf = c.createBuffer(2, irLen, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const chD = irBuf.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const env = Math.pow(1 - i / irLen, 2.8);
        chD[i] = (Math.random() * 2 - 1) * env;
      }
    }
    this.reverbConv.buffer = irBuf;
    this.wetBus.connect(this.reverbConv);
    this.reverbConv.connect(this.master);

    this.musicBus = c.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.master);

    // Pre-bake kurva saturasi & hard-clipping WaveShaper (ZERO alokasi saat combat!)
    const makeCurve = (drive) => {
      const n = 256;
      const arr = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        arr[i] = Math.tanh(x * drive);
      }
      return arr;
    };
    this.distCurve = makeCurve(3.4);
    this.hardClipCurve = makeCurve(8.5);
    this._bladeFlip = 0;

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
      if (o.filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filterEnd), t + dur);
      f.Q.value = o.q || 1;
      node.connect(f);
      node = f;
    }
    if (o.dist) {
      const ws = c.createWaveShaper();
      ws.curve = o.dist === 'hard' ? this.hardClipCurve : this.distCurve;
      node.connect(ws);
      node = ws;
    }
    node.connect(g);
    const dest = o.dest || this.sfxBus;
    g.connect(dest);
    if (o.wet && this.wetBus) g.connect(this.wetBus);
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
    let node = f;
    src.connect(f);
    if (o.dist) {
      const ws = c.createWaveShaper();
      ws.curve = o.dist === 'hard' ? this.hardClipCurve : this.distCurve;
      node.connect(ws);
      node = ws;
    }
    node.connect(g);
    g.connect(o.dest || this.sfxBus);
    if (o.wet && this.wetBus) g.connect(this.wetBus);
    src.start(t, Math.random() * 1.5, Math.max(dur, atk + 0.01) + 0.05);
  }

  // Sintesis FM (Carrier + Modulator) untuk suara logam asli, sinar laser Cyclops, kumparan Railgun & petir Mjolnir!
  fm(o) {
    if (!this.ready) return;
    const c = this.ctx;
    const t = this._time(o);
    const dur = o.dur || 0.25;
    const atk = o.attack || 0.004;
    const vol = Math.max(0.0002, o.vol === undefined ? 0.12 : o.vol);
    const car = c.createOscillator();
    const mod = c.createOscillator();
    const modGain = c.createGain();
    car.type = o.type || 'sine';
    mod.type = o.modType || 'sine';
    car.frequency.setValueAtTime(Math.max(1, o.freq || 440), t);
    if (o.freqEnd) car.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t + dur);
    mod.frequency.setValueAtTime(Math.max(1, o.modFreq || 120), t);
    if (o.modFreqEnd) mod.frequency.exponentialRampToValueAtTime(Math.max(1, o.modFreqEnd), t + dur);
    const idx = Math.max(1, o.modDepth || 220);
    modGain.gain.setValueAtTime(idx, t);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, o.modDepthEnd || idx * 0.25), t + dur);
    mod.connect(modGain);
    modGain.connect(car.frequency);

    let node = car;
    if (o.filter) {
      const f = c.createBiquadFilter();
      f.type = o.filter;
      f.frequency.setValueAtTime(o.filterFreq || 1800, t);
      if (o.filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filterEnd), t + dur);
      f.Q.value = o.q || 1.2;
      node.connect(f);
      node = f;
    }
    if (o.dist) {
      const ws = c.createWaveShaper();
      ws.curve = o.dist === 'hard' ? this.hardClipCurve : this.distCurve;
      node.connect(ws);
      node = ws;
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, atk + 0.01));
    node.connect(g);
    g.connect(o.dest || this.sfxBus);
    if (o.wet && this.wetBus) g.connect(this.wetBus);
    const stopAt = t + Math.max(dur, atk + 0.01) + 0.05;
    mod.start(t); car.start(t);
    mod.stop(stopAt); car.stop(stopAt);
  }

  // Resonator modal logam inharmonik (suara asli baja katana, rantai besi Blades of Chaos, palu Uru Mjolnir!)
  metalRing(freqs, dur = 0.28, vol = 0.055, delay = 0, wet = true) {
    if (!this.ready) return;
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      const decay = dur * (1 - i * 0.14);
      this.tone({
        type: i === 0 ? 'triangle' : 'sine',
        freq: f * (1 + (Math.random() - 0.5) * 0.012),
        freqEnd: f * 0.985,
        dur: Math.max(0.04, decay),
        vol: vol / (1 + i * 0.55),
        attack: 0.002,
        delay,
        wet
      });
    }
  }

  // Letupan bunga api tegangan tinggi / petir (Mjolnir, Railgun, EMP)
  crackle(count = 5, spread = 0.22, vol = 0.14, delay = 0) {
    if (!this.ready) return;
    for (let i = 0; i < count; i++) {
      const d = delay + (i / Math.max(1, count)) * spread + Math.random() * 0.02;
      this.noise({
        dur: 0.018 + Math.random() * 0.022,
        vol: vol * (0.65 + Math.random() * 0.45),
        filter: 'bandpass',
        freq: 2600 + Math.random() * 3400,
        q: 2.2,
        attack: 0.001,
        delay: d,
        dist: 'hard',
        wet: true
      });
    }
  }

  // Suara vokal geraman prajurit berat bergaya God of War / Kratos / Viking (sintesis formant pita suara bass!)
  warriorGrunt(mode = 'attack', delay = 0) {
    if (!this.ready) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const r = (Math.random() - 0.5) * 0.12;
    let f0 = 96, f1 = 68, dur = 0.22, vol = 0.14, form1 = 520, form2 = 1180;
    if (mode === 'jump') { f0 = 104; f1 = 82; dur = 0.16; vol = 0.11; form1 = 480; form2 = 1080; }
    else if (mode === 'skill') { f0 = 118; f1 = 62; dur = 0.44; vol = 0.18; form1 = 640; form2 = 1380; }
    else if (mode === 'hurt') { f0 = 88; f1 = 48; dur = 0.28; vol = 0.17; form1 = 420; form2 = 940; }
    f0 *= (1 + r); f1 *= (1 + r);

    // Sumber glottal serak (2 osilator sedikit detune + modulasi serak guttural)
    const o1 = c.createOscillator();
    const o2 = c.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(f0, t);
    o1.frequency.exponentialRampToValueAtTime(Math.max(32, f1), t + dur);
    o2.frequency.setValueAtTime(f0 * 0.503, t); // Sub-harmonik pita suara berat Kratos!
    o2.frequency.exponentialRampToValueAtTime(Math.max(24, f1 * 0.5), t + dur);

    const mix = c.createGain();
    mix.gain.setValueAtTime(0.0001, t);
    mix.gain.exponentialRampToValueAtTime(vol, t + 0.022);
    mix.gain.exponentialRampToValueAtTime(vol * 0.72, t + dur * 0.55);
    mix.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    // 2 Formant tenggorokan & dada (F1 + F2) paralel + saturasi hangat
    const bp1 = c.createBiquadFilter();
    bp1.type = 'bandpass'; bp1.frequency.setValueAtTime(form1, t);
    bp1.frequency.exponentialRampToValueAtTime(form1 * 0.72, t + dur); bp1.Q.value = 3.2;
    const bp2 = c.createBiquadFilter();
    bp2.type = 'bandpass'; bp2.frequency.setValueAtTime(form2, t);
    bp2.frequency.exponentialRampToValueAtTime(form2 * 0.75, t + dur); bp2.Q.value = 4.0;
    const g2 = c.createGain(); g2.gain.value = 0.55;

    const ws = c.createWaveShaper();
    ws.curve = this.distCurve;

    o1.connect(mix); o2.connect(mix);
    mix.connect(ws);
    ws.connect(bp1); ws.connect(bp2);
    bp1.connect(this.sfxBus);
    bp2.connect(g2); g2.connect(this.sfxBus);
    if (this.wetBus) { bp1.connect(this.wetBus); g2.connect(this.wetBus); }

    const stopAt = t + dur + 0.05;
    o1.start(t); o2.start(t);
    o1.stop(stopAt); o2.stop(stopAt);

    // Hembusan napas tenggorokan serak (raspy breath layer)
    this.noise({ dur: dur * 0.85, vol: vol * 0.55, filter: 'bandpass', freq: form2 * 0.9, freqEnd: form1, q: 2.0, attack: 0.015, delay, wet: true });
  }

  // Terompet Perang Nordik (Gjallarhorn / God of War Brass Horn!)
  warHorn(delay = 0) {
    if (!this.ready) return;
    const base = 73.42; // D2 — nada epik God of War!
    this.tone({ type: 'sawtooth', freq: base, freqEnd: base * 0.992, dur: 1.45, vol: 0.13, attack: 0.14, delay, filter: 'lowpass', filterFreq: 520, filterEnd: 290, dist: 'soft', wet: true });
    this.tone({ type: 'sawtooth', freq: base * 1.5, freqEnd: base * 1.495, dur: 1.35, vol: 0.075, attack: 0.18, delay: delay + 0.04, filter: 'lowpass', filterFreq: 680, filterEnd: 340, dist: 'soft', wet: true });
    this.tone({ type: 'triangle', freq: base * 2.0, dur: 1.25, vol: 0.055, attack: 0.22, delay: delay + 0.06, filter: 'lowpass', filterFreq: 860, wet: true });
    this.tone({ type: 'sine', freq: base, dur: 1.35, vol: 0.16, attack: 0.12, delay });
  }

  // ---------- SFX ----------
  click() { this.tone({ type: 'triangle', freq: 520, freqEnd: 290, dur: 0.055, vol: 0.06, filter: 'lowpass', filterFreq: 1800 }); }
  blip() {
    this.tone({ type: 'triangle', freq: 520 + Math.random() * 90, dur: 0.05, vol: 0.045, filter: 'lowpass', filterFreq: 2000 });
    this.tone({ type: 'triangle', freq: 680 + Math.random() * 90, dur: 0.05, vol: 0.04, delay: 0.06, filter: 'lowpass', filterFreq: 2000 });
  }
  footstep(sprint) {
    // Langkah sepatu bot kulit berat & armor baja ksatria Viking + gemerincing pelat rantai saat berlari!
    this.noise({ dur: sprint ? 0.095 : 0.075, vol: sprint ? 0.17 : 0.11, filter: 'lowpass', freq: sprint ? 420 + Math.random() * 240 : 280 + Math.random() * 180, dist: 'soft' });
    this.tone({ type: 'sine', freq: (sprint ? 98 : 78) + Math.random() * 18, freqEnd: 34, dur: sprint ? 0.1 : 0.08, vol: sprint ? 0.14 : 0.09 });
    if (sprint) {
      this.metalRing([1620 + Math.random() * 260, 2980 + Math.random() * 340], 0.055, 0.014, 0.01, false);
    }
  }
  jump() {
    // Lompatan ksatria berat: hentakan bot + derak kulit armor + geraman usaha ala Kratos!
    this.tone({ type: 'sine', freq: 115, freqEnd: 46, dur: 0.14, vol: 0.15 });
    this.noise({ dur: 0.14, vol: 0.13, filter: 'bandpass', freq: 420, freqEnd: 1100, q: 1.2, wet: true });
    this.metalRing([1480, 2760], 0.08, 0.022, 0.01, false);
    this.warriorGrunt('jump', 0.01);
  }
  land() {
    // Pendaratan ksatria berbaju zirah berat: hantaman tanah sub-bass + batu berderak + denting pelat baja!
    this.tone({ type: 'sine', freq: 122, freqEnd: 28, dur: 0.22, vol: 0.24 });
    this.noise({ dur: 0.18, vol: 0.2, filter: 'lowpass', freq: 520, freqEnd: 140, dist: 'soft', wet: true });
    this.metalRing([980, 1840, 3120], 0.12, 0.026, 0.015, true);
  }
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
  bossPortal() {
    // Stinger sinematik Triple-A saat memasuki portal Special Boss / Final Boss!
    // 1) Sub-bass BRAAAM impact + gong logam megah
    this.tone({ type: 'sine', freq: 92, freqEnd: 32, dur: 1.5, vol: 0.28, attack: 0.02, wet: true });
    this.tone({ type: 'sawtooth', freq: midi(38), dur: 1.45, vol: 0.11, attack: 0.06, filter: 'lowpass', filterFreq: 420, dist: 'soft', wet: true });
    this.tone({ type: 'sawtooth', freq: midi(45), dur: 1.35, vol: 0.08, attack: 0.10, filter: 'lowpass', filterFreq: 680, wet: true });
    this.metalRing([146.8, 220, 329.6, 587.3, 880], 1.65, 0.075, 0.04, true);
    // 2) Swell orkestra paduan suara (choir/brass swell) masuk ke arena boss
    const chord = [50, 53, 57, 62, 69]; // D minor megah
    for (let i = 0; i < chord.length; i++) {
      this.tone({ type: 'triangle', freq: midi(chord[i]), dur: 1.6, vol: 0.042, delay: 0.18 + i * 0.04, attack: 0.38, filter: 'lowpass', filterFreq: 1450, wet: true });
    }
    this.noise({ dur: 1.25, vol: 0.14, filter: 'bandpass', freq: 180, freqEnd: 2600, q: 1.8, attack: 0.25, wet: true });
  }
  roleSelect(role) {
    // Efek suara autentik khas saat mengambil / menghunus masing-masing senjata di Dojo!
    switch (role) {
      case 'assassin':
        // Hunusan bilah katana/dual blade tajam "SHIIING!"
        this.noise({ dur: 0.28, vol: 0.13, filter: 'bandpass', freq: 1800, freqEnd: 6800, q: 3.5, attack: 0.015, wet: true });
        this.metalRing([2450, 3920, 5680, 7420], 0.48, 0.06, 0.04, true);
        break;
      case 'marksman':
        // Kokang mekanik Railgun + kumparan elektromagnetik menyala!
        this.noise({ dur: 0.04, vol: 0.14, filter: 'highpass', freq: 2400 });
        this.metalRing([920, 1840, 3100], 0.12, 0.05, 0.03, false);
        this.fm({ type: 'sawtooth', freq: 280, freqEnd: 1750, modFreq: 95, modFreqEnd: 240, modDepth: 120, dur: 0.34, vol: 0.065, delay: 0.08, filter: 'bandpass', filterFreq: 1400, wet: true });
        this.tone({ type: 'sine', freq: 2100, dur: 0.06, vol: 0.05, delay: 0.42 });
        break;
      case 'guardian':
        // Dengungan logam Uru palu Mjolnir + percikan listrik petir Thor!
        this.metalRing([196, 541, 892, 1480, 2310], 0.85, 0.085, 0.0, true);
        this.tone({ type: 'sine', freq: 98, freqEnd: 55, dur: 0.45, vol: 0.16, wet: true });
        this.crackle(4, 0.24, 0.11, 0.06);
        break;
      case 'sword':
        // Gemerincing rantai besi Blades of Chaos + semburan nyala api!
        for (let i = 0; i < 4; i++) {
          this.metalRing([2100 + i * 320, 3550 + i * 240, 5200], 0.14, 0.048, i * 0.045, true);
        }
        this.noise({ dur: 0.42, vol: 0.2, filter: 'bandpass', freq: 420, freqEnd: 1850, q: 1.1, attack: 0.04, delay: 0.12, dist: 'soft', wet: true });
        this.tone({ type: 'sawtooth', freq: 140, freqEnd: 58, dur: 0.35, vol: 0.11, delay: 0.12, filter: 'lowpass', filterFreq: 520 });
        break;
      case 'rpg':
        // Dentang tabung baja peluncur RPG-7 + klik hulu ledak terkunci!
        this.metalRing([310, 690, 1240], 0.18, 0.075, 0.0, true);
        this.tone({ type: 'triangle', freq: 150, freqEnd: 62, dur: 0.14, vol: 0.15, delay: 0.14 });
        this.noise({ dur: 0.05, vol: 0.16, filter: 'bandpass', freq: 1800, delay: 0.14 });
        this.metalRing([1480, 2940], 0.1, 0.05, 0.22, false);
        break;
      case 'cyclops':
        // Klik mekanik visor kacamata Ruby-Quartz Cyclops + dengung energi merah!
        this.noise({ dur: 0.025, vol: 0.16, filter: 'highpass', freq: 3400 });
        this.metalRing([1850, 3700], 0.09, 0.05, 0.01, false);
        this.fm({ type: 'sawtooth', freq: 240, freqEnd: 310, modFreq: 86, modDepth: 190, dur: 0.34, vol: 0.08, delay: 0.05, filter: 'bandpass', filterFreq: 1450, q: 2.0, dist: 'soft', wet: true });
        break;
      case 'hacker':
        // Boot-up cyberdeck + arpeggio kristal data hologram!
        [64, 69, 71, 76, 81].forEach((n, i) => {
          this.fm({ type: 'sine', freq: midi(n), modFreq: midi(n) * 2, modDepth: 90, dur: 0.14, vol: 0.055, delay: i * 0.045, wet: true });
        });
        break;
      default:
        [60, 64, 67, 72].forEach((n, i) => this.tone({ type: 'square', freq: midi(n), dur: 0.18, vol: 0.04, delay: i * 0.07, filter: 'lowpass', filterFreq: 2200 }));
        this.tone({ type: 'triangle', freq: midi(84), dur: 0.5, vol: 0.06, delay: 0.3 });
        break;
    }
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
  hit(crit, role) {
    // Dampak pukulan sesuai material senjata (baja katana, api chaos, listrik Mjolnir, kinetik Railgun, laser Cyclops!)
    if (role === 'assassin' || role === 'sword') {
      this.noise({ dur: 0.07, vol: crit ? 0.22 : 0.15, filter: 'highpass', freq: crit ? 2800 : 1900, dist: 'soft' });
      this.metalRing(crit ? [3100, 4850, 6900] : [2200, 3650], 0.16, crit ? 0.06 : 0.04, 0, true);
      if (role === 'sword') this.noise({ dur: 0.12, vol: 0.12, filter: 'bandpass', freq: 1100, freqEnd: 340, delay: 0.01 });
    } else if (role === 'guardian') {
      this.tone({ type: 'sine', freq: crit ? 190 : 140, freqEnd: 38, dur: 0.16, vol: 0.18 });
      this.metalRing([520, 1180, 2150], 0.22, 0.055, 0, true);
      this.crackle(2, 0.06, 0.1, 0);
    } else if (role === 'cyclops') {
      this.noise({ dur: 0.1, vol: crit ? 0.22 : 0.15, filter: 'bandpass', freq: 2600, freqEnd: 950, q: 1.8, dist: 'soft' });
      this.tone({ type: 'sawtooth', freq: 420, freqEnd: 110, dur: 0.1, vol: 0.08, filter: 'lowpass', filterFreq: 1600 });
    } else if (role === 'hacker') {
      this.fm({ type: 'square', freq: crit ? 1320 : 880, freqEnd: 360, modFreq: 420, modDepth: 300, dur: 0.09, vol: 0.07, filter: 'bandpass', filterFreq: 2200 });
    } else {
      this.noise({ dur: 0.08, vol: crit ? 0.22 : 0.15, filter: 'bandpass', freq: crit ? 2400 : 1400, q: 1.2 });
      this.tone({ type: 'sine', freq: crit ? 260 : 180, freqEnd: 55, dur: 0.12, vol: 0.13 });
    }
  }
  hurt() {
    // Hantaman keras mengenai armor baja + geraman kesakitan prajurit berat ala God of War!
    this.tone({ type: 'sine', freq: 140, freqEnd: 34, dur: 0.24, vol: 0.22 });
    this.metalRing([760, 1520, 2680], 0.18, 0.045, 0, true);
    this.noise({ dur: 0.14, vol: 0.16, filter: 'lowpass', freq: 950, dist: 'soft' });
    this.warriorGrunt('hurt', 0.015);
  }
  attack(role) {
    this._bladeFlip = 1 - (this._bladeFlip || 0);
    const pitchVar = this._bladeFlip ? 1.07 : 0.94;
    if ((role === 'sword' || role === 'guardian' || role === 'assassin') && Math.random() < 0.62) {
      this.warriorGrunt('attack', 0.0);
    }
    switch (role) {
      case 'assassin':
        // Dual Blade / Tonfa Katana: tebasan udara tajam + kilau denting baja karbon kiri/kanan!
        this.noise({ dur: 0.11, vol: 0.18, filter: 'bandpass', freq: 1400 * pitchVar, freqEnd: 6200 * pitchVar, q: 2.2, attack: 0.008, wet: true });
        this.noise({ dur: 0.08, vol: 0.1, filter: 'highpass', freq: 4200, delay: 0.025 });
        this.metalRing([2750 * pitchVar, 4380 * pitchVar, 6420 * pitchVar], 0.2, 0.048, 0.01, true);
        this.tone({ type: 'triangle', freq: 420 * pitchVar, freqEnd: 160, dur: 0.07, vol: 0.065 });
        break;
      case 'marksman':
        // Hand Railgun Elektromagnetik Asli: ledakan supersonik + pecutan kapasitor HV + denting rel baja + tendangan bass!
        this.noise({ dur: 0.045, vol: 0.28, filter: 'highpass', freq: 1400, attack: 0.001, dist: 'hard', wet: true });
        this.fm({ type: 'sawtooth', freq: 4400, freqEnd: 320, modFreq: 1120, modFreqEnd: 160, modDepth: 1600, dur: 0.16, vol: 0.13, attack: 0.001, filter: 'bandpass', filterFreq: 2600, filterEnd: 520, dist: 'hard', wet: true });
        this.tone({ type: 'sine', freq: 165, freqEnd: 36, dur: 0.2, vol: 0.24, attack: 0.002 });
        this.metalRing([1240, 2980, 4820], 0.24, 0.055, 0.015, true);
        this.tone({ type: 'sine', freq: 1580, freqEnd: 460, dur: 0.18, vol: 0.032, delay: 0.05, wet: true });
        break;
      case 'guardian':
        // Mjolnir (Thor): ayunan palu berat + hantaman logam Uru "KRRANG-THOOM!" + percikan petir!
        this.noise({ dur: 0.18, vol: 0.12, filter: 'bandpass', freq: 340, freqEnd: 140, q: 1.4, attack: 0.04 });
        this.tone({ type: 'sine', freq: 135, freqEnd: 34, dur: 0.34, vol: 0.26, delay: 0.09, wet: true });
        this.metalRing([290, 715, 1340, 2580], 0.42, 0.075, 0.09, true);
        this.fm({ type: 'sawtooth', freq: 1450, freqEnd: 180, modFreq: 420, modDepth: 950, dur: 0.18, vol: 0.09, delay: 0.09, filter: 'bandpass', filterFreq: 1900, dist: 'hard', wet: true });
        this.crackle(3, 0.14, 0.12, 0.1);
        break;
      case 'hacker':
        // Tongkat Data Netrunner: pulsa data digital FM cepat + dengung proyektil plasma homing!
        this.fm({ type: 'square', freq: 720 * pitchVar, freqEnd: 1840 * pitchVar, modFreq: 310, modFreqEnd: 780, modDepth: 480, dur: 0.12, vol: 0.068, filter: 'bandpass', filterFreq: 2100, q: 2.0, wet: true });
        this.tone({ type: 'sine', freq: 1120 * pitchVar, freqEnd: 2240 * pitchVar, dur: 0.1, vol: 0.045, delay: 0.03, wet: true });
        this.noise({ dur: 0.07, vol: 0.07, filter: 'bandpass', freq: 3400, freqEnd: 1400, q: 2.8 });
        break;
      case 'sword':
        // Blades of Chaos (God of War): gemerincing rantai besi beruntun + cambukan api membakar + sub-impact!
        for (let i = 0; i < 4; i++) {
          this.metalRing([1980 * pitchVar + i * 280, 3320 + i * 310, 5150], 0.13, 0.045, i * 0.028, true);
        }
        this.noise({ dur: 0.24, vol: 0.22, filter: 'bandpass', freq: 720, freqEnd: 3600, q: 1.8, attack: 0.01, dist: 'soft', wet: true });
        this.noise({ dur: 0.22, vol: 0.16, filter: 'lowpass', freq: 620, freqEnd: 180, delay: 0.04, dist: 'soft' });
        this.tone({ type: 'sawtooth', freq: 185 * pitchVar, freqEnd: 52, dur: 0.2, vol: 0.13, filter: 'lowpass', filterFreq: 780, dist: 'soft' });
        break;
      case 'rpg':
        // Peluncur Roket RPG-7 Asli: letupan tabung "PTOOM!" + semburan motor roket "FSHHHHHH!"!
        this.tone({ type: 'triangle', freq: 185, freqEnd: 48, dur: 0.18, vol: 0.28, attack: 0.002 });
        this.noise({ dur: 0.08, vol: 0.28, filter: 'bandpass', freq: 440, q: 2.4, attack: 0.002, dist: 'hard', wet: true });
        this.noise({ dur: 0.52, vol: 0.24, filter: 'bandpass', freq: 1950, freqEnd: 320, q: 0.9, attack: 0.025, delay: 0.03, dist: 'soft', wet: true });
        this.tone({ type: 'sawtooth', freq: 130, freqEnd: 46, dur: 0.42, vol: 0.12, delay: 0.03, filter: 'lowpass', filterFreq: 680, dist: 'soft' });
        break;
      case 'cyclops':
        // Kacamata Laser Ruby-Quartz Cyclops X-Men Asli: klik visor + getaran concussive beam "BZZZ-KSHHH!"!
        this.noise({ dur: 0.02, vol: 0.16, filter: 'highpass', freq: 3800 });
        this.fm({ type: 'sawtooth', freq: 270, freqEnd: 215, modFreq: 94, modFreqEnd: 78, modDepth: 340, dur: 0.25, vol: 0.14, attack: 0.004, filter: 'bandpass', filterFreq: 1850, filterEnd: 920, q: 1.8, dist: 'hard', wet: true });
        this.tone({ type: 'sawtooth', freq: 546, freqEnd: 430, dur: 0.24, vol: 0.075, filter: 'bandpass', filterFreq: 2100, q: 1.5, dist: 'soft', wet: true });
        this.noise({ dur: 0.24, vol: 0.17, filter: 'bandpass', freq: 2600, freqEnd: 1050, q: 2.2, dist: 'soft', wet: true });
        this.tone({ type: 'sine', freq: 138, freqEnd: 54, dur: 0.18, vol: 0.15 });
        break;
      default:
        this.click();
    }
  }
  skill(role) {
    // Skill Q autentik masing-masing senjata + teriakan perang Viking/Spartan!
    this.warriorGrunt('skill', 0.0);
    switch (role) {
      case 'assassin':
        // Shadow Dash (Shunpo / Flash-Step anime ninja!)
        this.noise({ dur: 0.28, vol: 0.24, filter: 'bandpass', freq: 380, freqEnd: 5600, q: 2.2, attack: 0.006, dist: 'soft', wet: true });
        this.tone({ type: 'sine', freq: 190, freqEnd: 48, dur: 0.18, vol: 0.19 });
        this.metalRing([3200, 5100, 7200], 0.28, 0.055, 0.02, true);
        break;
      case 'marksman':
        // Overcharge Piercing Railgun Shot: kumparan menjerit tinggi -> ledakan hipersonik menggelegar!
        this.fm({ type: 'sawtooth', freq: 240, freqEnd: 3400, modFreq: 80, modFreqEnd: 420, modDepth: 380, dur: 0.3, vol: 0.09, filter: 'bandpass', filterFreq: 1200, filterEnd: 4200, wet: true });
        this.noise({ dur: 0.08, vol: 0.34, filter: 'highpass', freq: 1100, delay: 0.28, dist: 'hard', wet: true });
        this.fm({ type: 'sawtooth', freq: 5200, freqEnd: 110, modFreq: 1400, modFreqEnd: 90, modDepth: 2200, dur: 0.42, vol: 0.16, delay: 0.28, filter: 'lowpass', filterFreq: 5200, filterEnd: 380, dist: 'hard', wet: true });
        this.tone({ type: 'sine', freq: 140, freqEnd: 28, dur: 0.42, vol: 0.3, delay: 0.28 });
        this.metalRing([1180, 2650, 4420], 0.48, 0.075, 0.3, true);
        break;
      case 'guardian':
        // Thunder Surge (Mjolnir Storm Charge + Armor Petir!)
        this.fm({ type: 'sawtooth', freq: 110, freqEnd: 340, modFreq: 55, modFreqEnd: 165, modDepth: 260, dur: 0.45, vol: 0.11, filter: 'bandpass', filterFreq: 900, filterEnd: 2400, dist: 'soft', wet: true });
        this.metalRing([220, 610, 1140, 2180], 0.68, 0.085, 0.02, true);
        this.crackle(7, 0.38, 0.18, 0.04);
        break;
      case 'hacker':
        // Virus Zone Breach (cascade glitch modem + sub-drone korup!)
        for (let i = 0; i < 7; i++) {
          this.fm({ type: 'square', freq: 340 + ((i * 290) % 1400), freqEnd: 180 + i * 110, modFreq: 620, modDepth: 520, dur: 0.065, vol: 0.06, delay: i * 0.042, filter: 'bandpass', filterFreq: 2400 });
        }
        this.tone({ type: 'sawtooth', freq: 88, freqEnd: 38, dur: 0.62, vol: 0.13, filter: 'lowpass', filterFreq: 380, dist: 'soft', wet: true });
        this.noise({ dur: 0.38, vol: 0.1, filter: 'bandpass', freq: 2800, freqEnd: 650, q: 2.5, delay: 0.08 });
        break;
      case 'sword':
        // Cyclone of Chaos 360°: badai putaran rantai baja & pusaran api Kratos!
        for (let i = 0; i < 8; i++) {
          this.metalRing([1950 + (i % 3) * 420, 3450 + (i % 4) * 290, 5400], 0.14, 0.052, i * 0.055, true);
        }
        this.noise({ dur: 0.56, vol: 0.25, filter: 'bandpass', freq: 520, freqEnd: 2800, q: 1.5, dist: 'soft', wet: true });
        this.noise({ dur: 0.52, vol: 0.19, filter: 'lowpass', freq: 950, freqEnd: 240, delay: 0.08, dist: 'soft', wet: true });
        this.tone({ type: 'sawtooth', freq: 210, freqEnd: 64, dur: 0.48, vol: 0.14, filter: 'lowpass', filterFreq: 1100, dist: 'soft' });
        break;
      case 'rpg':
        // Barrage Salvo (3x tembakan tabung RPG beruntun!)
        for (let i = 0; i < 3; i++) {
          const dl = i * 0.11;
          this.tone({ type: 'triangle', freq: 180 - i * 12, freqEnd: 46, dur: 0.16, vol: 0.22, delay: dl });
          this.noise({ dur: 0.06, vol: 0.24, filter: 'bandpass', freq: 460, q: 2.2, delay: dl, dist: 'hard' });
          this.noise({ dur: 0.36, vol: 0.18, filter: 'bandpass', freq: 1800, freqEnd: 320, delay: dl + 0.02, dist: 'soft', wet: true });
        }
        break;
      case 'cyclops':
        // Optic Sweep (5 sinar laser optik menyapu lebar 110°!)
        this.noise({ dur: 0.03, vol: 0.18, filter: 'highpass', freq: 3600 });
        this.fm({ type: 'sawtooth', freq: 310, freqEnd: 180, modFreq: 108, modFreqEnd: 74, modDepth: 480, dur: 0.52, vol: 0.17, filter: 'bandpass', filterFreq: 1200, filterEnd: 2600, q: 1.6, dist: 'hard', wet: true });
        this.tone({ type: 'sawtooth', freq: 626, freqEnd: 365, dur: 0.48, vol: 0.1, filter: 'bandpass', filterFreq: 2200, filterEnd: 950, dist: 'soft', wet: true });
        this.noise({ dur: 0.48, vol: 0.22, filter: 'bandpass', freq: 2900, freqEnd: 650, q: 1.6, dist: 'soft', wet: true });
        break;
      default:
        this.click();
    }
  }
  skill2(role) {
    // Skill F (Ultimate) autentik masing-masing senjata + raungan perang epik ala God of War!
    this.warriorGrunt('skill', 0.0);
    switch (role) {
      case 'assassin':
        // Phantom Kunai: 5 lemparan kunai baja beruntun "TSK-TSK-TSK-TSK-TSK!"
        for (let i = 0; i < 5; i++) {
          const dl = i * 0.034;
          this.noise({ dur: 0.065, vol: 0.14, filter: 'highpass', freq: 3400 + i * 280, delay: dl, wet: true });
          this.metalRing([3200 + i * 240, 5400 + i * 190], 0.14, 0.045, dl, true);
        }
        break;
      case 'marksman':
        // Micro-Missiles Salvo: 4 peluncuran pod misil pneumatik beruntun!
        for (let i = 0; i < 4; i++) {
          const dl = i * 0.062;
          this.tone({ type: 'triangle', freq: 340 + i * 30, freqEnd: 110, dur: 0.08, vol: 0.14, delay: dl });
          this.noise({ dur: 0.24, vol: 0.16, filter: 'bandpass', freq: 2400, freqEnd: 780, q: 1.6, delay: dl + 0.01, dist: 'soft', wet: true });
        }
        break;
      case 'guardian':
        // Bifrost Thunder Sky Strike: hisapan badai langit + dengung logam Uru + bunga api petir (berpadu dgn thunder()!)
        this.noise({ dur: 0.16, vol: 0.18, filter: 'bandpass', freq: 220, freqEnd: 2800, q: 2.0, attack: 0.12, wet: true });
        this.crackle(8, 0.35, 0.22, 0.04);
        this.metalRing([185, 510, 990, 1890], 0.9, 0.095, 0.04, true);
        break;
      case 'hacker':
        // EMP Overdrive: penurunan frekuensi EMP sinematik "BWWWWOOOOOOM-BZZZT!" + chime heal!
        this.fm({ type: 'sawtooth', freq: 1480, freqEnd: 34, modFreq: 320, modFreqEnd: 24, modDepth: 950, dur: 0.65, vol: 0.18, filter: 'lowpass', filterFreq: 3600, filterEnd: 180, dist: 'hard', wet: true });
        this.tone({ type: 'sine', freq: 120, freqEnd: 26, dur: 0.65, vol: 0.26 });
        this.crackle(6, 0.3, 0.14, 0.05);
        [72, 76, 79, 84].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(n), dur: 0.24, vol: 0.055, delay: 0.26 + i * 0.05, wet: true }));
        break;
      case 'sword':
        // Spartan Slam: tarik rantai keras -> hantaman magma vulkanik + dentang pedang baja!
        for (let i = 0; i < 4; i++) this.metalRing([2200 + i * 260, 3800], 0.12, 0.05, i * 0.025, true);
        this.tone({ type: 'sine', freq: 125, freqEnd: 24, dur: 0.65, vol: 0.32, delay: 0.08 });
        this.noise({ dur: 0.6, vol: 0.28, filter: 'lowpass', freq: 1600, freqEnd: 110, delay: 0.08, dist: 'hard', wet: true });
        this.metalRing([360, 820, 1650], 0.55, 0.07, 0.09, true);
        break;
      case 'rpg':
        // Tactical Nuke Launch: bunyi peringatan hulu ledak + dorongan roket berat raksasa!
        this.tone({ type: 'square', freq: 920, freqEnd: 680, dur: 0.11, vol: 0.085, filter: 'bandpass', filterFreq: 1400 });
        this.tone({ type: 'triangle', freq: 145, freqEnd: 32, dur: 0.42, vol: 0.3, delay: 0.06 });
        this.noise({ dur: 0.72, vol: 0.28, filter: 'lowpass', freq: 1500, freqEnd: 150, delay: 0.06, dist: 'hard', wet: true });
        this.tone({ type: 'sawtooth', freq: 110, freqEnd: 34, dur: 0.68, vol: 0.18, delay: 0.06, filter: 'lowpass', filterFreq: 540, dist: 'soft' });
        break;
      case 'cyclops':
        // MEGA OPTIC BLAST: buka visor penuh -> tembok suara sinar optik Ruby-Quartz raksasa 0.85 detik!
        this.noise({ dur: 0.03, vol: 0.22, filter: 'highpass', freq: 3400, dist: 'hard' });
        this.metalRing([1600, 3200], 0.12, 0.06, 0, false);
        this.fm({ type: 'sawtooth', freq: 195, freqEnd: 148, modFreq: 88, modFreqEnd: 66, modDepth: 620, dur: 0.85, vol: 0.22, delay: 0.02, filter: 'bandpass', filterFreq: 1650, filterEnd: 680, q: 1.4, dist: 'hard', wet: true });
        this.tone({ type: 'sawtooth', freq: 394, freqEnd: 292, dur: 0.82, vol: 0.13, delay: 0.02, filter: 'bandpass', filterFreq: 2100, dist: 'hard', wet: true });
        this.tone({ type: 'sawtooth', freq: 782, freqEnd: 580, dur: 0.75, vol: 0.08, delay: 0.02, filter: 'highpass', filterFreq: 550, dist: 'soft', wet: true });
        this.noise({ dur: 0.82, vol: 0.26, filter: 'bandpass', freq: 2400, freqEnd: 420, q: 1.2, delay: 0.02, dist: 'hard', wet: true });
        this.tone({ type: 'sine', freq: 92, freqEnd: 28, dur: 0.72, vol: 0.28, delay: 0.02 });
        break;
      default:
        this.skill(role);
    }
  }
  reload() {
    // Reload Railgun 3 tahap autentik: lepas sel daya -> masukkan sel baru -> kumparan isi daya -> bunyi siap!
    this.noise({ dur: 0.045, vol: 0.14, filter: 'highpass', freq: 2800 });
    this.metalRing([1350, 2680], 0.1, 0.045, 0.01, false);
    this.tone({ type: 'triangle', freq: 220, freqEnd: 95, dur: 0.07, vol: 0.12, delay: 0.28 });
    this.noise({ dur: 0.045, vol: 0.16, filter: 'bandpass', freq: 2200, delay: 0.28 });
    this.fm({ type: 'sawtooth', freq: 280, freqEnd: 1920, modFreq: 70, modFreqEnd: 280, modDepth: 140, dur: 0.68, vol: 0.06, delay: 0.36, attack: 0.18, filter: 'bandpass', filterFreq: 1600, wet: true });
    this.tone({ type: 'sine', freq: 2240, dur: 0.06, vol: 0.055, delay: 1.06 });
    this.tone({ type: 'sine', freq: 2980, dur: 0.08, vol: 0.055, delay: 1.13 });
  }
  enemyAttack() { this.tone({ type: 'square', freq: 300, freqEnd: 150, dur: 0.12, vol: 0.04, filter: 'lowpass', filterFreq: 1500 }); }
  enemyShoot() { this.tone({ type: 'square', freq: 900, freqEnd: 300, dur: 0.12, vol: 0.035, filter: 'lowpass', filterFreq: 2500 }); }
  enemyDie() {
    this.noise({ dur: 0.3, vol: 0.14, filter: 'lowpass', freq: 2200, freqEnd: 200 });
    this.tone({ type: 'square', freq: 420, freqEnd: 70, dur: 0.25, vol: 0.05, filter: 'lowpass', filterFreq: 1800 });
  }
  thunder(delay = 0) {
    // Sambaran petir realistis: pecutan kilat instan -> robekan listrik -> guntur bergema rendah!
    this.noise({ dur: 0.07, vol: 0.34, filter: 'highpass', freq: 1800, attack: 0.001, delay, dist: 'hard', wet: true });
    this.crackle(5, 0.26, 0.18, delay + 0.02);
    this.noise({ dur: 1.05, vol: 0.32, filter: 'lowpass', freq: 2200, freqEnd: 75, attack: 0.008, delay: delay + 0.02, dist: 'soft', wet: true });
    this.fm({ type: 'sawtooth', freq: 680, freqEnd: 46, modFreq: 180, modFreqEnd: 28, modDepth: 520, dur: 0.62, vol: 0.15, delay: delay + 0.01, filter: 'bandpass', filterFreq: 640, dist: 'hard', wet: true });
    this.tone({ type: 'sine', freq: 92, freqEnd: 22, dur: 0.92, vol: 0.28, delay: delay + 0.02 });
  }
  explosion(isNuke = false) {
    // Ledakan multi-lapisan realistis (retakan kejut -> bola api bergemuruh -> serpihan puing -> sub-bass concussion!)
    const dur = isNuke ? 1.35 : 0.72;
    this.noise({ dur: 0.06, vol: isNuke ? 0.38 : 0.3, filter: 'highpass', freq: 1200, attack: 0.001, dist: 'hard', wet: true });
    this.noise({ dur, vol: isNuke ? 0.36 : 0.28, filter: 'lowpass', freq: isNuke ? 1600 : 1900, freqEnd: isNuke ? 55 : 85, attack: 0.006, dist: 'hard', wet: true });
    this.tone({ type: 'sine', freq: isNuke ? 95 : 118, freqEnd: isNuke ? 19 : 26, dur: isNuke ? 1.15 : 0.58, vol: isNuke ? 0.36 : 0.28 });
    this.crackle(isNuke ? 7 : 4, isNuke ? 0.55 : 0.28, 0.12, 0.08);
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
  subLaunch() {
    // Mesin kapal selam Nitro menyala: katup palka menutup -> tangki ballast mendesis -> turbin diesel-elektrik & sonar PING!
    this.metalRing([320, 680], 0.18, 0.06, 0, true);
    this.noise({ dur: 0.42, vol: 0.15, filter: 'bandpass', freq: 1100, freqEnd: 340, q: 1.8, delay: 0.05, wet: true });
    this.fm({ type: 'sawtooth', freq: 58, freqEnd: 92, modFreq: 28, modFreqEnd: 46, modDepth: 34, dur: 0.72, vol: 0.12, delay: 0.08, attack: 0.12, filter: 'lowpass', filterFreq: 320, dist: 'soft' });
    this.tone({ type: 'sine', freq: 1320, dur: 0.85, vol: 0.075, delay: 0.22, attack: 0.004, wet: true });
  }
  subSonar() {
    // Sonar kapal selam ikonik bawah laut: "PING...!" bergema jernih + gelembung selam!
    this.tone({ type: 'sine', freq: 1480, freqEnd: 1465, dur: 1.05, vol: 0.095, attack: 0.003, wet: true });
    this.tone({ type: 'sine', freq: 2960, dur: 0.35, vol: 0.025, attack: 0.003, wet: true });
    this.noise({ dur: 0.36, vol: 0.11, filter: 'bandpass', freq: 520, freqEnd: 190, q: 2.2, delay: 0.04, wet: true });
  }
  subNitro() {
    // Dorongan Nitro Hydro-Jet: turbin plasma melengking -> kavitasi air bertekanan tinggi!
    this.fm({ type: 'sawtooth', freq: 95, freqEnd: 290, modFreq: 48, modFreqEnd: 135, modDepth: 110, dur: 0.48, vol: 0.13, filter: 'bandpass', filterFreq: 420, filterEnd: 1450, dist: 'soft', wet: true });
    this.noise({ dur: 0.56, vol: 0.2, filter: 'bandpass', freq: 650, freqEnd: 1900, q: 1.4, dist: 'soft', wet: true });
    this.tone({ type: 'sine', freq: 115, freqEnd: 48, dur: 0.44, vol: 0.2 });
  }
  waterSplash(strength = 1.0) {
    // Suara tercebur / melompat ke air laut yang segar & alami!
    const s = Math.max(0.45, Math.min(1.6, strength));
    this.tone({ type: 'sine', freq: 165 * s, freqEnd: 48, dur: 0.22, vol: 0.19 * Math.min(1.2, s) });
    this.noise({ dur: 0.44, vol: 0.22 * Math.min(1.25, s), filter: 'bandpass', freq: 1450, freqEnd: 380, q: 0.85, attack: 0.008, wet: true });
    this.noise({ dur: 0.26, vol: 0.14 * Math.min(1.2, s), filter: 'highpass', freq: 2400, delay: 0.03, wet: true });
    this.tone({ type: 'sine', freq: 520, freqEnd: 880, dur: 0.09, vol: 0.055, delay: 0.06, wet: true });
  }
  swimStroke(fast = false) {
    // Kayuhan tangan berenang di permukaan air laut
    this.noise({
      dur: fast ? 0.22 : 0.28,
      vol: fast ? 0.125 : 0.085,
      filter: 'bandpass',
      freq: fast ? 1250 : 900,
      freqEnd: 360,
      q: 1.2,
      attack: 0.025,
      wet: true
    });
    this.tone({ type: 'sine', freq: fast ? 140 : 110, freqEnd: 62, dur: 0.12, vol: fast ? 0.06 : 0.04 });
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
    // Terompet Perang Nordik + Genderang Perang + Fanfare Kemenangan Epik!
    this.warHorn(0);
    this.tone({ type: 'sine', freq: 110, freqEnd: 32, dur: 0.32, vol: 0.26, delay: 0 });
    this.tone({ type: 'sine', freq: 110, freqEnd: 32, dur: 0.38, vol: 0.28, delay: 0.36 });
    [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, i) => this.tone({ type: 'triangle', freq: midi(62 + n), dur: 0.28, vol: 0.06, delay: 0.1 + i * 0.12, filter: 'lowpass', filterFreq: 2600, wet: true }));
    this.tone({ type: 'triangle', freq: midi(86), dur: 1.3, vol: 0.075, delay: 1.05, wet: true });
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
    } else if (mode === 'special_boss') {
      // BGM Orkestra Epik Bergaya Boss Triple-A (8-bar D Minor / Phrygian: Taiko, Brass, Cathedral Choir, & Strings Ostinato!)
      const bar8 = Math.floor(step / 16) % 8;
      const roots = [38, 38, 34, 36, 38, 41, 34, 33]; // D2, D2, Bb1, C2, D2, F2, Bb1, A1
      const chords = [
        [0, 3, 7, 12], [0, 3, 7, 10], [0, 4, 7, 12], [0, 4, 7, 12],
        [0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 10]
      ];
      const r = roots[bar8];
      const ch = chords[bar8];

      // 1) Perkusi Perang Taiko & Timpani berat (pola sinematik menggelegar)
      if (s === 0 || s === 6 || s === 8 || s === 12 || (bar8 % 2 === 1 && s === 14)) {
        const accent = s === 0 ? 1.0 : (s === 8 ? 0.85 : 0.65);
        this.tone({ type: 'sine', freq: 120, freqEnd: 36, at: t, dur: 0.24, vol: 0.26 * accent, dest: M });
        this.tone({ type: 'triangle', freq: midi(r), freqEnd: midi(r - 3), at: t, dur: 0.22, vol: 0.11 * accent, dest: M, filter: 'lowpass', filterFreq: 380 });
      }
      if (s === 4 || s === 12) {
        this.noise({ at: t, dur: 0.15, vol: 0.085, filter: 'bandpass', freq: 1450, q: 1.2, dest: M, wet: true });
      }
      if (s === 15 && (bar8 === 3 || bar8 === 7)) {
        this.noise({ at: t, dur: 0.26, vol: 0.075, filter: 'highpass', freq: 4200, dest: M, wet: true });
      }

      // 2) Low Brass (Trombone / French Horn BRAAAM di awal bar & swell di ketukan 10)
      if (s === 0) {
        this.tone({ type: 'sawtooth', freq: midi(r), at: t, dur: sd * 14, vol: 0.052, attack: 0.08, dest: M, filter: 'lowpass', filterFreq: 520, wet: true });
        this.tone({ type: 'sawtooth', freq: midi(r + 12), at: t, dur: sd * 12, vol: 0.036, attack: 0.14, dest: M, filter: 'lowpass', filterFreq: 980, wet: true });
        // 3) Cathedral Choir Pad (akor minor megah bergema)
        for (let ci = 0; ci < ch.length; ci++) {
          this.tone({ type: 'triangle', freq: midi(r + 24 + ch[ci]), at: t, dur: sd * 15.5, vol: 0.022, attack: 0.35, dest: M, filter: 'lowpass', filterFreq: 1250, wet: true });
        }
      }
      if (s === 10 && bar8 % 2 === 1) {
        this.tone({ type: 'sawtooth', freq: midi(r + 19), at: t, dur: sd * 5.5, vol: 0.032, attack: 0.12, dest: M, filter: 'lowpass', filterFreq: 1350, wet: true });
      }

      // 4) Strings Ostinato 16th-note yang tegang & agresif
      const ostPat = [0, 2, 1, 3, 0, 2, 3, 1];
      const ostNote = ch[ostPat[(s >> 1) % 8]];
      this.tone({
        type: 'sawtooth',
        freq: midi(r + 12 + ostNote + (s % 2 === 1 ? 12 : 0)),
        at: t,
        dur: sd * 0.85,
        vol: s % 2 === 0 ? 0.026 : 0.015,
        dest: M,
        filter: 'lowpass',
        filterFreq: s % 4 === 0 ? 2200 : 1450
      });

      // 5) Melodi Lead Heroik / Tragis di paruh kedua (bar 4..7)
      if (bar8 >= 4 && s % 4 === 0) {
        const leadBars = [
          [74, 77, 76, 74], // D5 F5 E5 D5
          [77, 79, 81, 77], // F5 G5 A5 F5
          [82, 81, 79, 77], // Bb5 A5 G5 F5
          [76, 77, 76, 73]  // E5 F5 E5 C#5 (Phrygian tension -> D)
        ];
        const note = leadBars[bar8 - 4][(s / 4) % 4];
        this.tone({ type: 'sawtooth', freq: midi(note), at: t, dur: sd * 3.6, vol: 0.028, attack: 0.05, dest: M, filter: 'lowpass', filterFreq: 2100, wet: true });
      }
    }
  }
}
