// Every sound is synthesized with Web Audio, so the game ships with no audio
// files. Sounds are short layered recipes of oscillators and filtered noise.

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicOn = true;
    this.last = {};
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain(); this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.2; this.musicBus.connect(this.master);
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ambience();
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }

  // ---- building blocks
  out(pan) {
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan || 0; p.connect(this.sfxBus); return p; }
    return this.sfxBus;
  }
  tone(dest, { type = 'sine', f0 = 440, f1 = f0, t = 0.2, v = 0.3, at = 0.005, delay = 0 }) {
    const c = this.ctx, now = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + t);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(v, now + at);
    g.gain.exponentialRampToValueAtTime(0.0001, now + t);
    o.connect(g).connect(dest);
    o.start(now); o.stop(now + t + 0.05);
  }
  hiss(dest, { t = 0.2, v = 0.3, type = 'lowpass', f0 = 2000, f1 = f0, q = 0.8, at = 0.005, delay = 0 }) {
    const c = this.ctx, now = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, now);
    fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + t);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(v, now + at);
    g.gain.exponentialRampToValueAtTime(0.0001, now + t);
    s.connect(fl).connect(g).connect(dest);
    s.start(now, Math.random() * 0.5); s.stop(now + t + 0.05);
  }

  play(name, pan = 0, pitch = 1) {
    if (!this.ctx || this.muted) return;
    // don't stack the same sound many times in one frame
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < 35) return;
    this.last[name] = now;
    const o = this.out(pan);
    const P = pitch || 1;
    switch (name) {
      case 'hit':
        this.hiss(o, { t: 0.09, v: 0.5, f0: 3000 * P, f1: 600, type: 'bandpass', q: 1.2 });
        this.tone(o, { type: 'sine', f0: 160 * P, f1: 60, t: 0.12, v: 0.6 });
        break;
      case 'smash':
        this.hiss(o, { t: 0.25, v: 0.6, f0: 4000, f1: 300, type: 'lowpass' });
        this.tone(o, { type: 'triangle', f0: 220, f1: 40, t: 0.3, v: 0.7 });
        this.tone(o, { type: 'square', f0: 900, f1: 1800, t: 0.08, v: 0.08 });
        break;
      case 'whoosh': this.hiss(o, { t: 0.16, v: 0.18 * P, f0: 600, f1: 2600, type: 'bandpass', q: 2 }); break;
      case 'jump': this.tone(o, { type: 'sine', f0: 280 * P, f1: 560 * P, t: 0.12, v: 0.15 }); break;
      case 'land': this.hiss(o, { t: 0.1, v: 0.2, f0: 500, f1: 120 }); break;
      case 'thud': this.tone(o, { f0: 110, f1: 45, t: 0.2, v: 0.5 }); this.hiss(o, { t: 0.15, v: 0.3, f0: 800, f1: 150 }); break;
      case 'splash':
        this.hiss(o, { t: 0.7, v: 0.6, f0: 5000, f1: 400, type: 'lowpass' });
        this.hiss(o, { t: 0.35, v: 0.35, f0: 1200, f1: 3000, type: 'bandpass', q: 3, delay: 0.05 });
        this.tone(o, { f0: 400, f1: 90, t: 0.25, v: 0.25 });
        break;
      case 'crack':
        for (let i = 0; i < 5; i++) this.hiss(o, { t: 0.06, v: 0.45, f0: 3500 - i * 400, f1: 900, type: 'bandpass', q: 4, delay: i * 0.035 });
        this.tone(o, { type: 'sawtooth', f0: 90, f1: 30, t: 0.7, v: 0.5 });
        this.hiss(o, { t: 0.9, v: 0.4, f0: 300, f1: 60 });
        break;
      case 'fall': this.tone(o, { type: 'triangle', f0: 700, f1: 90, t: 0.8, v: 0.25 }); break;
      case 'boing': this.tone(o, { type: 'sine', f0: 180, f1: 700, t: 0.35, v: 0.35 }); this.tone(o, { type: 'sine', f0: 360, f1: 1200, t: 0.3, v: 0.1 }); break;
      case 'quake':
        this.tone(o, { type: 'sawtooth', f0: 55, f1: 28, t: 1.2, v: 0.7, at: 0.02 });
        this.hiss(o, { t: 1.3, v: 0.6, f0: 400, f1: 50, at: 0.02 });
        this.tone(o, { type: 'sine', f0: 80, f1: 30, t: 0.6, v: 0.8 });
        break;
      case 'clank':
        [1, 1.5, 2.3].forEach((m, i) => this.tone(o, { type: 'square', f0: 620 * m, f1: 600 * m, t: 0.3 - i * 0.05, v: 0.07 }));
        this.hiss(o, { t: 0.15, v: 0.3, f0: 6000, f1: 2000, type: 'highpass' });
        break;
      case 'tentacle': this.hiss(o, { t: 0.5, v: 0.35, f0: 300, f1: 1200, type: 'bandpass', q: 6 }); this.tone(o, { type: 'sine', f0: 90, f1: 140, t: 0.5, v: 0.3 }); break;
      case 'block': this.tone(o, { type: 'triangle', f0: 300, f1: 200, t: 0.15, v: 0.3 }); this.hiss(o, { t: 0.12, v: 0.3, f0: 1500, f1: 400, type: 'bandpass', q: 2 }); break;
      case 'scythe': this.hiss(o, { t: 0.22, v: 0.3, f0: 2000, f1: 6000, type: 'bandpass', q: 5 }); break;
      case 'charge': this.tone(o, { type: 'sine', f0: 200 * P, f1: 800 * P, t: 0.45, v: 0.15 }); break;
      case 'smashWarn':
        // a harsh two note alarm beep, unlike any other sound in the game
        this.tone(o, { type: 'sawtooth', f0: 620 * P, f1: 620 * P, t: 0.14, v: 0.3 });
        this.tone(o, { type: 'square', f0: 877 * P, f1: 877 * P, t: 0.14, v: 0.2 });
        break;
      case 'fireball': this.hiss(o, { t: 0.45, v: 0.45, f0: 800, f1: 200, type: 'lowpass' }); this.tone(o, { type: 'sawtooth', f0: 140, f1: 60, t: 0.3, v: 0.12 }); break;
      case 'skip': this.tone(o, { type: 'square', f0: 520 * P, f1: 300 * P, t: 0.07, v: 0.14 }); this.hiss(o, { t: 0.08, v: 0.35, f0: 2400, f1: 700, type: 'bandpass', q: 2 }); break;
      case 'sizzle': this.hiss(o, { t: 0.22, v: 0.3, f0: 5000, f1: 2500, type: 'highpass' }); break;
      case 'sniff': [0, 0.16, 0.32].forEach((delay, i) => this.hiss(o, { t: 0.11, v: 0.3, f0: 900 + i * 250, f1: 2600 + i * 400, type: 'bandpass', q: 5, at: 0.06, delay })); break;
      case 'bite': this.hiss(o, { t: 0.05, v: 0.6, f0: 5000, f1: 1800, type: 'bandpass', q: 3 }); this.tone(o, { type: 'square', f0: 240, f1: 70, t: 0.09, v: 0.3 }); this.hiss(o, { t: 0.06, v: 0.4, f0: 3000, f1: 900, type: 'bandpass', q: 3, delay: 0.07 }); break;
      case 'rocket': this.hiss(o, { t: 0.8, v: 0.5, f0: 300, f1: 2500, type: 'bandpass', q: 1 }); break;
      case 'boom': this.tone(o, { f0: 140 * P, f1: 35, t: 0.5, v: 0.8 }); this.hiss(o, { t: 0.6, v: 0.55, f0: 2500, f1: 100 }); break;
      case 'zap': this.tone(o, { type: 'sawtooth', f0: 1600, f1: 200, t: 0.18, v: 0.15 }); this.hiss(o, { t: 0.2, v: 0.3, f0: 8000, f1: 3000, type: 'highpass' }); break;
      case 'thunder':
        this.hiss(o, { t: 0.08, v: 0.7, f0: 9000, f1: 3000, type: 'highpass' });
        this.hiss(o, { t: 1.4, v: 0.55, f0: 600, f1: 60, delay: 0.05 });
        this.tone(o, { type: 'square', f0: 70, f1: 40, t: 0.6, v: 0.2, delay: 0.05 });
        break;
      case 'heart': this.tone(o, { type: 'triangle', f0: 660, f1: 330, t: 0.3, v: 0.25 }); this.tone(o, { type: 'triangle', f0: 440, f1: 220, t: 0.35, v: 0.2, delay: 0.12 }); break;
      case 'out': [523, 392, 330, 262].forEach((f, i) => this.tone(o, { type: 'triangle', f0: f, f1: f * 0.98, t: 0.25, v: 0.25, delay: i * 0.13 })); break;
      case 'powerup': [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(o, { type: 'square', f0: f, f1: f, t: 0.12, v: 0.06, delay: i * 0.06 })); break;
      case 'appear': this.tone(o, { type: 'sine', f0: 300, f1: 900, t: 0.6, v: 0.15 }); break;
      case 'locked': this.tone(o, { type: 'square', f0: 140, f1: 120, t: 0.15, v: 0.1 }); break;
      case 'tick': this.tone(o, { type: 'square', f0: 660, f1: 660, t: 0.12, v: 0.12 }); break;
      case 'go': this.tone(o, { type: 'square', f0: 990, f1: 990, t: 0.4, v: 0.15 }); this.tone(o, { type: 'square', f0: 1320, f1: 1320, t: 0.4, v: 0.08 }); break;
      case 'win': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(o, { type: 'triangle', f0: f, f1: f, t: 0.22, v: 0.25, delay: i * 0.14 })); break;
      case 'click': this.tone(o, { type: 'sine', f0: 900, f1: 700, t: 0.06, v: 0.15 }); break;
      default: break;
    }
  }

  // Gentle surf and breeze so the island never sounds dead.
  ambience() {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const g = c.createGain(); g.gain.value = 0.05;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.12;
    const lg = c.createGain(); lg.gain.value = 0.035;
    lfo.connect(lg).connect(g.gain);
    s.connect(lp).connect(g).connect(this.master);
    s.start(); lfo.start();
  }

  // Simple upbeat loop: bass, plucks and a light beat.
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const c = this.ctx;
    const bpm = 124, beat = 60 / bpm;
    const prog = [[45, 57, 60, 64], [41, 53, 57, 60], [43, 55, 59, 62], [40, 52, 55, 59]];
    let step = 0;
    let next = c.currentTime + 0.1;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const sched = () => {
      while (next < c.currentTime + 0.3) {
        const bar = Math.floor(step / 8) % 4, s8 = step % 8;
        const chord = prog[bar];
        const o = this.musicBus;
        if (s8 % 2 === 0) this.tone(o, { type: 'triangle', f0: mtof(chord[0] - 12), f1: mtof(chord[0] - 12), t: beat * 0.9, v: 0.5, delay: next - c.currentTime });
        const note = chord[1 + ((step * 3) % 3)] + (s8 === 7 ? 12 : 0);
        if (s8 !== 3) this.tone(o, { type: 'square', f0: mtof(note), f1: mtof(note), t: beat * 0.35, v: 0.07, delay: next - c.currentTime });
        if (s8 % 4 === 0) this.tone(o, { type: 'sine', f0: 130, f1: 40, t: 0.18, v: 0.7, delay: next - c.currentTime });
        if (s8 % 4 === 2) this.hiss(o, { t: 0.12, v: 0.25, f0: 3000, f1: 1500, type: 'bandpass', q: 1, delay: next - c.currentTime });
        this.hiss(o, { t: 0.04, v: 0.08, f0: 9000, f1: 7000, type: 'highpass', delay: next - c.currentTime });
        next += beat / 2;
        step++;
      }
    };
    this.musicTimer = setInterval(sched, 60);
  }
  stopMusic() { clearInterval(this.musicTimer); this.musicTimer = null; }
  setMusic(on) { this.musicOn = on; if (this.musicBus) this.musicBus.gain.value = on ? 0.2 : 0; }
}
