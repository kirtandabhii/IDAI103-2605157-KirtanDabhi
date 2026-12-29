// A 2D board with the same methods as Stage, for devices without WebGL.
import { drawPitch, W, L } from './pitch.js';
import { COLOURS } from './palette.js';

export class FlatStage {
  constructor(canvas, reduced, { kits }) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.kits = kits; this.lines = []; this.view = 'idle'; }
  load(scene) { this.scene3 = scene; this.lines = []; }
  get flat() { return true; } // the opening shows the shirt instead of the tunnel
  cover() { this.view = 'cover'; this.lines = []; }
  walk() { return Promise.resolve(); }
  play() { return Promise.resolve(); }
  go(view) { this.view = view; return Promise.resolve(); }
  idle() { this.view = 'idle'; }
  pose() {} turn() {}
  line(to, who, lane = 0) { this.lines.push([to, who, lane]); }
  clearLines() { this.lines = []; }
  project([x, y]) { return this.at ? { x: this.at.X(x) / this.ratio, y: this.at.Y(y) / this.ratio, off: false } : { x: 0, y: 0, off: true }; }
  resize() { const r = this.canvas.getBoundingClientRect(); this.ratio = Math.min(devicePixelRatio || 1, 2); this.canvas.width = r.width * this.ratio; this.canvas.height = r.height * this.ratio; }
  frame() {
    const { ctx, canvas: c } = this, s = Math.min(c.width / (W + 6), c.height / (L + 6));
    ctx.fillStyle = '#0f1a14'; ctx.fillRect(0, 0, c.width, c.height);
    const { X, Y } = this.at = drawPitch(ctx, c.width * (c.width > c.height * 1.3 ? 0.71 : 0.5) - W * s / 2, (c.height - L * s) / 2, s, { a: '#1f5c36', b: '#1b5230' });
    if (!this.scene3) return;
    for (const f of this.scene3.figures) {
      const [x, y] = f.at; ctx.fillStyle = f.keeper ? '#f0c419' : this.kits[f.team].shirt; ctx.beginPath();
      f.team === 'us' ? ctx.arc(X(x), Y(y), s * 1.5, 0, 7) : ctx.rect(X(x) - s * 1.3, Y(y) - s * 1.3, s * 2.6, s * 2.6); ctx.fill(); ctx.strokeStyle = '#0b0e11'; ctx.lineWidth = s * 0.25; ctx.stroke();
      if (f.hero) { ctx.strokeStyle = COLOURS.player; ctx.lineWidth = s * 0.6; ctx.beginPath(); ctx.arc(X(x), Y(y), s * 2.4, 0, 7); ctx.stroke(); }
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X(this.scene3.ball[0]), Y(this.scene3.ball[1]), s * 0.8, 0, 7); ctx.fill();
    for (const [to, who, lane] of this.lines) { const h = this.scene3.hero; ctx.strokeStyle = COLOURS[who]; ctx.lineWidth = s * 0.7; ctx.beginPath(); ctx.moveTo(X(h[0]) + lane * s, Y(h[1])); ctx.lineTo(X(to[0]) + lane * s, Y(to[1])); ctx.stroke(); }
  }
  dispose() {}
}
