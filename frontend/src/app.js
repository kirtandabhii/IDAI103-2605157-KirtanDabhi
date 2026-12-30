// CoachBot. Python holds the key and the rules; everything the coach touches is here.
import { h, button, cloth } from './ui.js';
import { Store, clashKit, fabric } from './store.js';
import { FlatStage } from './flat.js';
import { Stage } from './stage.js';
import { ready } from './athlete.js';
import { opening } from './match.js';
import { front } from './solo.js';
import { coach } from './coach.js';
import { squad } from './squad.js';
import { club } from './club.js';

const PLACES = [['Match', front], ['Squad', squad], ['Coach', coach]];

class App {
  constructor(root) {
    this.root = root; this.store = new Store(); this.waiting = new Map(); this.asked = new Map(); this.shown = 0; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; this.pick = { ...this.store.data.pick };
    this.back = h('div.sky'); this.ui = h('main.ui', { tabindex: '-1' }); this.light = h('div.flash'); this.keys = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && this.turning && !e.composedPath()[0]?.matches?.('input, textarea, select')) this.turning(d); }; addEventListener('keydown', this.keys);
    let last = performance.now(), slow = 0, drawn = 0;
    const loop = now => { this.raf = requestAnimationFrame(loop); const gap = now - last; last = now; if (!this.stage || document.hidden || this.root.classList.contains('cloth')) return; const idle = this.stage.view === 'cover' && !this.stage.tunnel?.walking; if (idle && now - drawn < 30) return; // the waiting tunnel needs half the frames
      slow = gap > 40 && gap < 400 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 45 && !this.stage.light) { this.stage.light = true; this.stage.ratio = 1; if (this.stage.tunnel?.blur) this.stage.tunnel.blur.enabled = false; this.stage.resize(); slow = 0; } // lighter graphics on slow devices
      const dt = Math.min(0.12, (now - (drawn || now)) / 1000); drawn = now; this.stage.frame(dt, now / 1000); this.play?.frame?.(); };
    this.raf = requestAnimationFrame(loop);
  }

  update({ data, setTriggerValue }) {
    this.send = setTriggerValue; this.live = data.live; this.link = data.connect; /* only on github.io, where visitors bring their own key */ const first = !this.catalogue; this.catalogue = data.catalogue;
    const reply = data.reply, job = reply && this.waiting.get(reply.id); if (job) { this.waiting.delete(reply.id); clearTimeout(job.timer); reply.ok ? job.done(reply) : job.fail(Object.assign(Error(reply.reasons.join(' ')), { reasons: reply.reasons })); }
    if (first) { this.root.style.setProperty('--cloth', cloth()); this.first(); }
  }
  request(type, body = {}) { // ask Python for something. One at a time, because Streamlit keeps only the newest request.
    const id = Math.random().toString(36).slice(2), ask = () => new Promise((done, fail) => { this.waiting.set(id, { done, fail, timer: setTimeout(() => { this.waiting.delete(id); fail(Error('No answer yet. Check the connection and try again.')); }, 150000) }); this.send('ask', { id, type, ...body }); });
    const job = (this.queue ?? Promise.resolve()).then(ask); this.queue = job.catch(() => {}); return job; // longer than two 60-second tries at Gemini
  }
  async first() { // the first visit opens in the tunnel with an example club, so there is something to play at once
    this.pick = { ...this.store.data.pick }; if (!this.store.data.club) this.store.demoClub(this.catalogue); this.paint(); await this.canvas(); this.root.replaceChildren(this.back, this.ui, this.light); this.stage.resize(); front(this);
  }

  // ---- the 3D pitch behind everything ----
  get kits() { const us = this.store.kit; return { us, them: clashKit(us) }; }
  async canvas() {
    const { kits } = this, name = this.store.data.club.name, key = JSON.stringify([name, kits.us]); if (this.key === key) return; this.key = key; this.stage?.dispose(); this.sizes?.disconnect();
    await Promise.race([document.fonts.load('800 84px Archivo'), new Promise(r => setTimeout(r, 1500))]).catch(() => {}); const make = () => this.back.replaceChildren(this.view = h('canvas', { 'aria-hidden': 'true' })); make(); if (!this.back.isConnected) this.root.append(this.back);
    try { await ready(); this.stage = new Stage(this.view, this.reduced, { kits, name }); } catch (e) { console.warn('3D is not available, using the flat board', e.message); this.root.classList.add('board'); make(); this.stage = new FlatStage(this.view, this.reduced, { kits }); }
    this.sizes = new ResizeObserver(() => this.stage.resize()); this.sizes.observe(this.view); this.stage.resize();
  }
  flash(on) { this.light.classList.toggle('on', on); }

  // ---- screens ----
  // Every screen is one call. Pages and shirts are cloth, everything else is the pitch.
  show(name, { nav, club: tag, cloth: soft = name === 'page', turn, bright, who = nav === 'Coach' ? this.store.player(this.pick.player) : null } = {}, ...kids) {
    this.shown++; if (nav === 'Coach') this.link?.warm(); this.turning = turn; this.root.dataset.at = name; this.root.classList.toggle('cloth', soft); if (this.ui.contains(this.root.getRootNode().activeElement)) this.ui.focus({ preventScroll: true });
    const { club: c, demo } = this.store.data, links = nav == null ? null : h('nav', { 'aria-label': 'Main' }, PLACES.map(([t, go]) => button(t, nav === t ? 'on' : '', async () => { this.play?.close(); await this.canvas(); go(this); }, { 'aria-current': nav === t ? 'page' : null })));
    const print = who && soft && (name === 'page' || name === 'open') && h('div', { class: `print ${bright ? 'bright' : ''}`, 'aria-hidden': 'true' }, h('span.name', who.name), h('span.num', { class: `num ${who.shirt > 9 ? 'two' : ''}` }, String(who.shirt))); // whose shirt this is
    this.ui.replaceChildren(...[print, tag && button([c.name, demo && h('small', 'Example club')], 'club', () => club(this), { 'aria-label': `${c.name}, club settings` }), ...kids.flat(9), links].filter(Boolean)); if (this.shown > 1 && !this.ui.contains(this.root.getRootNode().activeElement)) this.ui.focus({ preventScroll: true });
  }
  turn() { return this.shown; }
  current(run) { return run === this.shown; }
  go(place, params) { ({ squad, coach })[place](this, params); }
  keep() { this.store.data.pick = this.pick; this.store.save(); }
  paint(kit = this.store.kit) {
    const [base, ink, paper, fold] = fabric(kit), soft = `color-mix(in oklab, ${kit.trim} 13%, transparent)`, bands = { stripes: `repeating-linear-gradient(90deg, ${soft} 0 9%, transparent 9% 18%)`, hoops: `repeating-linear-gradient(0deg, ${soft} 0 11%, transparent 11% 22%)`, sash: `linear-gradient(118deg, transparent 41%, ${soft} 41% 59%, transparent 59%)` };
    for (const [k, v] of Object.entries({ shirt: base, ink, paper, fold, trim: kit.trim, bands: bands[kit.pattern] || 'none', print: ink === '#ffffff' ? '66%' : '92%', sunk: `color-mix(in oklab, ${base}, ${ink === '#ffffff' ? '#000' : '#fff'} 34%)` })) this.root.style.setProperty(`--${k}`, v);
  }
  confirm(title, text, yes, then) { const d = h('dialog', { 'aria-label': title, onclose: () => d.remove(), onclick: e => { if (e.target === d) d.close(); } }, h('h2', title), h('p', text), h('div.row', button(yes, 'go', () => { d.close(); then(); }), button('Cancel', 'text', () => d.close()))); this.root.append(d); d.showModal(); }
  toast(text) { const t = h('div.toast', { role: 'status' }, text); this.root.append(t); setTimeout(() => t.remove(), 4500); }
  dispose() { cancelAnimationFrame(this.raf); removeEventListener('keydown', this.keys); this.play?.close(); this.sizes?.disconnect(); this.stage?.dispose(); }
}

const live = new WeakMap();
export default function (context) {
  const root = context.parentElement.querySelector('.app'); let app = live.get(root); if (!app) { app = new App(root); live.set(root, app); } app.update(context);
  return () => { app.dispose(); live.delete(root); };
}
