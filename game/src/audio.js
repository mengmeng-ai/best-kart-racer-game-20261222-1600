// audio.js — every sound is synthesized with WebAudio: a puttering kart
// engine that follows your speed, a bouncy marimba-ish race loop, and
// one-shot effects for pickups, boosts, spins and the finish fanfare.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.musicTimer = 0;
    this.step = 0;
  }

  // Browsers need a user gesture first; call from click / key handlers.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a low-pass, pitch set per frame.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  // speed01: 0..1 of top speed; racing: engine audible only in a race.
  setEngine(speed01, racing, boosting) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const rpm = 62 + speed01 * 168 + (boosting ? 34 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.045 + speed01 * 0.05 : 0, t, 0.09);
  }

  tone(freq, dur, { type = 'sine', vol = 0.16, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { vol = 0.12, freq = 900, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, (dur * this.ctx.sampleRate) | 0);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  countBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.42 : 0.16, { type: 'square', vol: 0.11 });
  }
  pickup() {
    this.tone(660, 0.09, { type: 'triangle', vol: 0.16 });
    this.tone(990, 0.14, { type: 'triangle', vol: 0.16, delay: 0.07 });
  }
  boost() {
    this.noise(0.5, { vol: 0.16, freq: 1400 });
    this.tone(300, 0.45, { type: 'sawtooth', vol: 0.06, slideTo: 900 });
  }
  shieldUp() {
    this.tone(520, 0.3, { type: 'sine', vol: 0.14, slideTo: 780 });
  }
  spinOut() {
    this.tone(700, 0.55, { type: 'triangle', vol: 0.15, slideTo: 140 });
    this.noise(0.3, { vol: 0.08, freq: 500 });
  }
  bump() {
    this.noise(0.12, { vol: 0.14, freq: 320 });
    this.tone(120, 0.12, { type: 'sine', vol: 0.16, slideTo: 70 });
  }
  driftSpark() {
    this.noise(0.16, { vol: 0.05, freq: 2600 });
  }
  overtake() {
    this.tone(784, 0.1, { type: 'triangle', vol: 0.11 });
    this.tone(1046, 0.16, { type: 'triangle', vol: 0.11, delay: 0.08 });
  }
  lapJingle(finalLap) {
    const notes = finalLap ? [523, 659, 784, 1046] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.15, delay: i * 0.11 }));
  }
  fanfare() {
    [523, 523, 523, 659, 784, 1046, 784, 1046].forEach((f, i) =>
      this.tone(f, 0.34, { type: 'square', vol: 0.08, delay: i * 0.16 }));
    this.noise(0.8, { vol: 0.05, freq: 3200, delay: 0.2 });
  }

  // Cheerful two-bar loop: marimba melody over a soft bass, scheduled a
  // step at a time from the game loop so pause/mute stay trivial.
  updateMusic(dt, playing) {
    if (!this.ctx || !playing) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.21;
    const melody = [
      659, 0, 784, 880, 0, 784, 659, 587,
      523, 0, 587, 659, 0, 0, 587, 0,
      659, 0, 784, 880, 1046, 0, 880, 784,
      659, 587, 523, 587, 659, 0, 0, 0,
    ];
    const bass = [131, 196, 147, 196, 110, 165, 147, 196];
    const note = melody[this.step % melody.length];
    if (note) this.tone(note, 0.2, { type: 'triangle', vol: 0.075 });
    if (this.step % 4 === 0) {
      this.tone(bass[((this.step / 4) | 0) % bass.length], 0.42, { type: 'sine', vol: 0.11 });
    }
    if (this.step % 2 === 1) this.noise(0.04, { vol: 0.016, freq: 6000 });
    this.step++;
  }
}
