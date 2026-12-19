// Fully synthesised audio (no downloads): crowd bed, cheers, bat crack, stumps, umpire whistle-ish UI.
// Replace with recorded samples by dropping files into /public/assets/audio and calling loadSample().

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.samples = {};
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    this.master.connect(this.ctx.destination);
    this.noiseBuf = this.makeNoise(2);
    this.startCrowd();
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  makeNoise(seconds) {
    const len = this.ctx.sampleRate * seconds;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; // pinkish
    }
    return buf;
  }

  startCrowd() {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.crowdGain = c.createGain(); this.crowdGain.gain.value = 0.12;
    // slow murmur modulation
    const lfo = c.createOscillator(); lfo.frequency.value = 0.23;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.03;
    lfo.connect(lfoGain).connect(this.crowdGain.gain);
    src.connect(bp).connect(lp).connect(this.crowdGain).connect(this.master);
    src.start(); lfo.start();
    this.crowdFilter = bp;
  }

  /** Crowd swell: 0..1 intensity for `dur` seconds. */
  cheer(intensity = 1, dur = 3) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const g = this.crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.12 + 0.5 * intensity, t, 0.15);
    g.setTargetAtTime(0.12, t + dur, 0.8);
    this.crowdFilter.frequency.setTargetAtTime(900 + 900 * intensity, t, 0.2);
    this.crowdFilter.frequency.setTargetAtTime(900, t + dur, 0.8);
    // air horns / whistles for big moments
    if (intensity > 0.7) {
      for (let i = 0; i < 3; i++) this.tone(420 + Math.random() * 60, 0.35, 0.05, t + 0.1 + i * 0.45, 'sawtooth');
    }
  }

  groan() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    this.crowdFilter.frequency.setTargetAtTime(450, t, 0.1);
    this.crowdFilter.frequency.setTargetAtTime(900, t + 1.2, 0.5);
    this.crowdGain.gain.setTargetAtTime(0.3, t, 0.1);
    this.crowdGain.gain.setTargetAtTime(0.12, t + 1.2, 0.5);
  }

  tone(freq, dur, vol = 0.1, when = 0, type = 'sine') {
    const c = this.ctx;
    const t = when || c.currentTime;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noiseHit(freq, q, dur, vol, type = 'bandpass') {
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  /** Willow "crack" – sharper and louder for well-timed shots. */
  bat(quality = 1) {
    if (!this.ctx) return;
    this.noiseHit(2400 + quality * 1200, 1.2, 0.09, 0.9 * (0.4 + quality * 0.6));
    this.tone(640 + quality * 200, 0.12, 0.35 * quality, 0, 'triangle');
    this.tone(1300, 0.05, 0.15, 0, 'square');
  }

  edge() { if (this.ctx) { this.noiseHit(4200, 3, 0.04, 0.4); this.tone(1800, 0.04, 0.08, 0, 'square'); } }
  pad() { if (this.ctx) this.noiseHit(500, 0.8, 0.12, 0.6, 'lowpass'); }
  bounce() { if (this.ctx) this.noiseHit(300, 1, 0.08, 0.35, 'lowpass'); }
  gloves() { if (this.ctx) this.noiseHit(700, 0.7, 0.1, 0.5); }
  stumps() {
    if (!this.ctx) return;
    this.noiseHit(1500, 4, 0.3, 0.7);
    this.tone(980, 0.25, 0.2, 0, 'triangle');
    this.tone(1470, 0.2, 0.12, 0, 'triangle');
  }
  click() { if (this.ctx) this.tone(880, 0.05, 0.05, 0, 'square'); }
}
