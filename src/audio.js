// ---------------------------------------------------------------------------
// Audio — tiny WebAudio synth. No external assets.
// ---------------------------------------------------------------------------

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambience = null;
    this.started = false;
  }

  init() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.muted = !!this._mutedFlag;
      this.startAmbience();
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m) {
    this.muted = m;
    this._mutedFlag = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  // --- helpers -------------------------------------------------------------
  tone(freq, dur, { type = 'sine', vol = 0.25, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { vol = 0.12, freq = 900, q = 0.8, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0);
  }

  startAmbience() {
    if (!this.ctx || this.ambience) return;
    const t = this.ctx.currentTime;
    // deep drone: two detuned sines + filtered noise bed
    const g = this.ctx.createGain(); g.gain.value = 0.055;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    g.connect(lp); lp.connect(this.master);

    const o1 = this.ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 56;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 57.4;
    o1.connect(g); o2.connect(g); o1.start(t); o2.start(t);

    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 22;
    lfo.connect(lfoGain); lfoGain.connect(lp.frequency); lfo.start(t);

    // water noise bed
    const len = this.ctx.sampleRate * 4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const nf = this.ctx.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 420;
    const ng = this.ctx.createGain(); ng.gain.value = 0.05;
    src.connect(nf); nf.connect(ng); ng.connect(this.master); src.start(t);

    this.ambience = { g, o1, o2, lfo };
  }

  // --- game sounds ---------------------------------------------------------
  pickup(rarityIdx = 0) {
    const freqs = [880, 988, 1175, 1397, 1760];
    this.tone(freqs[Math.min(rarityIdx, 4)], 0.12, { type: 'triangle', vol: 0.22 });
    this.tone(freqs[Math.min(rarityIdx, 4)] * 1.5, 0.18, { type: 'sine', vol: 0.14, delay: 0.05 });
  }
  hatch(rare) {
    const seq = rare ? [523, 659, 784, 1047, 1319] : [523, 659, 784];
    seq.forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.2, delay: i * 0.07 }));
    if (rare) this.tone(1568, 0.5, { type: 'sine', vol: 0.16, delay: 0.36 });
  }
  coin() {
    this.tone(1320, 0.06, { type: 'square', vol: 0.08 });
    this.tone(1760, 0.09, { type: 'square', vol: 0.07, delay: 0.05 });
  }
  buy() {
    this.tone(392, 0.1, { type: 'square', vol: 0.12 });
    this.tone(587, 0.16, { type: 'square', vol: 0.12, delay: 0.08 });
  }
  deny() {
    this.tone(180, 0.18, { type: 'sawtooth', vol: 0.12, slide: -60 });
  }
  bubble() {
    this.tone(500 + Math.random() * 500, 0.09, { type: 'sine', vol: 0.05, slide: 300 });
  }
  splash() {
    this.noise(0.5, { vol: 0.2, freq: 1400, q: 0.5 });
    this.tone(240, 0.3, { type: 'sine', vol: 0.1, slide: -120 });
  }
  alarm() {
    this.tone(660, 0.12, { type: 'square', vol: 0.1 });
    this.tone(660, 0.12, { type: 'square', vol: 0.1, delay: 0.2 });
  }
  growl() {
    this.tone(90, 0.5, { type: 'sawtooth', vol: 0.14, slide: -30 });
    this.noise(0.4, { vol: 0.1, freq: 220, q: 1.4 });
  }
  hurt() {
    this.tone(140, 0.25, { type: 'sawtooth', vol: 0.18, slide: -80 });
    this.noise(0.3, { vol: 0.14, freq: 500 });
  }
  bigEgg() {
    [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) =>
      this.tone(f, 0.4, { type: 'triangle', vol: 0.16, delay: i * 0.09 }));
  }
  click() { this.tone(880, 0.04, { type: 'square', vol: 0.05 }); }
}
