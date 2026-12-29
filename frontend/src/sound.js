// Stadium sound made in the browser, so there are no audio files to load.
export class Sound {
  constructor() { this.on = true; }
  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.5 : 0; this.out.connect(c.destination);
    const noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = noise.getChannelData(0);
    for (let i = 0, last = 0; i < d.length; i++) { last = (last + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = last * 4; }
    const crowd = c.createBufferSource(); crowd.buffer = noise; crowd.loop = true;
    const tone = c.createBiquadFilter(); tone.type = 'bandpass'; tone.frequency.value = 520; tone.Q.value = 0.5;
    this.crowd = c.createGain(); this.crowd.gain.value = 0;
    crowd.connect(tone).connect(this.crowd).connect(this.out); crowd.start();
  }
  toggle() { this.on = !this.on; if (this.out) this.out.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.05); return this.on; }
  swell(level, time = 0.4) { this.crowd?.gain.setTargetAtTime(level, this.ctx.currentTime, time); }
  note(freq, length, volume = 0.15, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + length + 0.05);
  }
  whistle() { for (let i = 0; i < 9; i++) this.note(i % 2 ? 2350 : 2480, 0.07, 0.07, 'triangle', i * 0.045); }
  heartbeat() { this.note(58, 0.16, 0.7); this.note(48, 0.2, 0.55, 'sine', 0.17); }
  tap() { this.note(880, 0.07, 0.08, 'triangle'); }
  kick() { this.note(95, 0.13, 0.8); this.note(210, 0.05, 0.25, 'triangle'); }
  roar() { this.swell(2.6, 0.07); setTimeout(() => this.swell(0.7, 1.6), 2600); }
  sigh() { this.kick(); this.swell(0.22, 0.5); }
  same() { [392, 494, 587, 784].forEach((f, i) => this.note(f, 0.7, 0.11, 'triangle', i * 0.08)); this.swell(0.9, 0.1); setTimeout(() => this.swell(0.35, 0.9), 900); }
  apart() { this.note(196, 0.6, 0.14, 'triangle'); this.note(185, 0.7, 0.12, 'triangle', 0.12); }
  close() { this.ctx?.close(); }
}
