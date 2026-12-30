// A whole match for one person: run with the ball, choose, and watch it happen, five times. Coach mode uses the same screens for the player.
import { h, button, blank, area, dots } from './ui.js';
import { Sound } from './sound.js';
import { Action, playable, inOrder } from './action.js';
import { opening, enter, football } from './match.js';
import { agree, connect } from './club.js';

const wait = s => new Promise(r => setTimeout(r, s * 1000));
const clockOf = app => app.pick.clock ?? 8;

export function front(app) {
  const secs = clockOf(app), flat = app.stage?.flat; app.stage?.cover(8);
  app.show('open', { nav: 'Match', club: true, cloth: flat, who: flat && { name: '', shirt: 8 } }, h('div.say', h('h1', secs ? `You have ${secs} seconds.` : 'Your ball. Your call.'), h('p.report', 'Five moments from one match. Choose, then watch it happen.'),
    h('div.row', button('Play', 'go', () => rivals(app)), button('Play with your coach', 'text', () => rivals(app, 'coach')))));
}

// Who to face. The best choice in each moment depends on it.
export function rivals(app, mode) {
  const best = app.pick.best || {}, list = app.catalogue.ready;
  app.show('page', { nav: 'Match' }, h('div.q', h('h1', 'Who are you facing?'), h('div.rivals', list.map(r => h('button.rival', { type: 'button', onclick: () => start(app, r, mode) }, h('b', r.opponent), h('span', r.notes), !mode && best[r.opponent] != null && h('small', `Best: ${best[r.opponent]} of 5`)))),
    h('div.row', mode ? button('Use your own fixture', 'text', () => opening(app)) : (app.live || app.link) && button('Describe your own opponent', 'text', () => app.live ? own(app) : connect(app, () => own(app), () => rivals(app))), button('Back', 'text', () => front(app)))));
}

// Gemini writes a new match from a few words. This is the only part of solo play that sends anything.
function own(app) {
  const kept = app.own ??= { name: '', notes: '' }, name = blank({ maxlength: 40, value: kept.name, placeholder: 'Their name', 'aria-label': 'Opponent', class: 'blank huge' }), notes = area({ maxlength: 400, value: kept.notes, placeholder: 'They press high, their wingers are quick, and they tire late on.', 'aria-label': 'How they play' }), note = h('p.warn', { role: 'alert' });
  const go = () => {
    Object.assign(kept, { name: name.value.trim(), notes: notes.value.trim() }); if (!kept.name) { note.textContent = 'Give them a name.'; return name.focus(); } if (kept.notes.split(/\s+/).filter(Boolean).length < 4) { note.textContent = 'Say a little more about how they play. The match is built from it.'; return notes.focus(); }
    app.store.data.agreed18 ? write(app) : agree(app, () => write(app), () => own(app));
  };
  app.show('page', { nav: 'Match' }, h('div.q', name, notes, h('p.small', 'Say how they play. Leave out full names.'), note, h('div.row', button('Build the match', 'go', go), button('Back', 'text', () => rivals(app))))); if (!kept.name) name.focus();
}
async function write(app) {
  const { name, notes } = app.own, say = (title, text, ...row) => app.show('open', {}, h('div.say', { role: 'status' }, h('h1', title), text, h('div.row', row))); app.stage?.cover(8);
  const began = performance.now(), clock = h('p', 'Gemini is writing five moments.'), tick = setInterval(() => { if (!clock.isConnected) return clearInterval(tick); clock.textContent = `Gemini is writing five moments. ${Math.round((performance.now() - began) / 1000)} seconds.`; }, 1000);
  say(`Getting ${name} ready.`, clock, button('Cancel', 'text', () => own(app))); const run = app.turn();
  try { const { match } = await app.request('match', { position: 'Midfielder', age: 18, notes }); if (app.current(run)) start(app, { opponent: name, notes, match, ends: {}, fresh: true }); }
  catch (e) { if (app.current(run)) say('The match did not arrive.', h('p', e.message), button('Try again', 'go', () => write(app)), button('Choose another opponent', 'text', () => rivals(app))); }
}

async function start(app, ready, mode) {
  app.stage?.cover(8); app.show('open', {}, h('div.say', h('h1', `${app.store.data.club.name} v ${ready.opponent}`)));
  if (mode) { const mid = app.store.data.players.filter(football).find(p => p.position === ready.match.position); return enter(app, { match: ready.match, ends: ready.ends, ready: true, player: mid, fixture: { opponent: ready.opponent }, adult: mid ? mid.age >= 18 : true, clock: clockOf(app) }); }
  const run = app.turn(); await wait(app.reduced ? 0 : 0.7); if (!app.current(run)) return; app.root.classList.add('leaving'); await app.stage.walk(1.1); app.flash(true); await wait(app.reduced ? 0 : 0.65); app.root.classList.remove('leaving');
  if (app.current(run)) { app.play = new Solo(app, ready); app.play.begin(0); } app.flash(false);
}

// coach: { sound, who, clock, leave, done } when a coach has already chosen and is waiting to compare
export class Solo {
  constructor(app, ready, coach) {
    const { opponent, match, ends = {} } = ready, shirt = ready.player?.shirt ?? 8;
    Object.assign(this, { app, ready, opponent, coach, ends, turn: 0, picks: [], score: [0, 0], sound: coach?.sound || new Sound() }); this.scenes = match.scenes.map(s => ({ ...s, shirt, options: inOrder(s, app.stage) }));
    if (!coach) { this.sound.on = !app.pick.mute; this.sound.start(); this.sound.whistle(); } this.keys = e => this.#key(e); addEventListener('keydown', this.keys);
  }
  get stage() { return this.app.stage; }
  get limit() { return this.coach ? this.coach.clock : clockOf(this.app); }
  #live(turn) { return turn === this.turn && !this.closed; }
  #leave() { if (this.coach) return this.coach.leave(); const go = () => { this.close(); front(this.app); }; !this.picks.length || this.over ? go() : this.app.confirm('Leave this match?', 'You will have to start it again.', 'Leave', go); }
  #show(name, opts, ...kids) {
    const mute = button(this.sound.on ? 'Mute' : 'Sound', 'text', () => { const on = this.sound.toggle(); mute.textContent = on ? 'Mute' : 'Sound'; this.app.pick.mute = !on; this.app.keep(); });
    this.frame = null; this.pick = null; this.app.show(name, opts, h('div.corner', opts.cloth ? null : mute, button('Leave', 'text', () => this.#leave())), ...kids);
  }
  #score() { const [a, b] = this.score; return h('p.min', `${this.scene.minute}\u2032`, h('span', `${this.app.store.data.club.name} ${a}\u2013${b} ${this.opponent}`)); }

  async begin(i) {
    const turn = ++this.turn, scene = this.scene = this.scenes[i]; this.at = i; this.best = scene.options.find(o => o.id === scene.best); this.score = this.score.map((n, k) => Math.max(n, scene.score[k])); this.before = [...this.score]; // goals you add are kept
    this.#show('solo', {}, h('div.top', this.#score(), h('p.ask', scene.story))); this.acted = !this.stage.flat && playable(scene); this.sound.swell(0.8, 0.7);
    if (this.stage.flat) { this.stage.load(scene); this.stage.go('above'); }
    else if (this.acted) { this.action = new Action(this.stage, scene, s => this.#hear(s), this.ends[scene.moment]); this.app.reduced ? this.action.rewind(false) : await this.action.arrived(); }
    else { this.stage.load(scene); this.stage.pose(0); this.stage.go('eyes', 0); await this.stage.play(this.app.reduced ? 0.01 : 3); } // situations without a written ending yet
    if (this.#live(turn)) this.#decide();
  }
  #hear(s) { const { sound } = this; ({ kick: () => sound.kick(), rise: () => sound.swell(1.3, 0.5), whistle: () => { sound.whistle(); sound.sigh(); }, goal: () => { sound.roar(); this.score[0]++; this.app.ui.querySelector('.min')?.replaceWith(this.#score()); }, save: () => sound.sigh(), tackle: () => sound.sigh(), lost: () => sound.sigh() })[s]?.(); }

  // Time slows to a crawl while the clock runs
  #decide() {
    if (this.stage.view === 'eyes') { const x = new Map(this.scene.options.map(o => [o, this.stage.project(o.at, 0).x])); this.scene.options.sort((a, b) => x.get(a) - x.get(b)); }
    const s = this.scene, limit = this.limit, who = this.coach?.who, began = performance.now(), n = h('b.left', String(limit)), bar = h('i.bar'), spots = s.options.map((o, i) => ({ o, n: h('i.spot', { 'aria-hidden': 'true' }, String(i + 1)) })); let shown = limit; this.sound.swell(0.06, 0.1);
    const choose = o => { if (!this.pick) return; this.pick = null; this.#keep(o, (performance.now() - began) / 1000); this.sound.tap(); this.#watch(o); };
    this.#show('solo', {}, limit ? bar : null, h('div.marks', spots.map(x => x.n)), h('div.top', limit ? h('div.clock', { role: 'timer' }, n, h('span', 'seconds')) : null, h('h2', who && !limit ? `${who}, what do you do?` : 'What do you do?'), h('p.ask', s.story), h('p.count', `${this.at + 1} of ${this.scenes.length}`)), h('div.strip', s.options.map((o, i) => button([h('i', { 'aria-hidden': 'true' }, String(i + 1)), h('span', o.label)], 'choice', () => choose(o)))));
    this.pick = i => s.options[i] && choose(s.options[i]);
    this.frame = () => {
      const wide = this.app.ui.clientWidth, edge = []; for (const x of spots) { const near = this.stage.view === 'eyes' && Math.hypot(x.o.at[0] - s.hero[0], x.o.at[1] - s.hero[1]) < 7, p = this.stage.project(x.o.at, near ? 0 : 2.3); if (near) { p.y = Math.min(p.y, this.app.ui.clientHeight * 0.76); p.off = false; } if (p.off) { for (const q of edge) if (Math.abs(q.x - p.x) < 30 && Math.abs(q.y - p.y) < 38) p.y = q.y + 38; edge.push(p); } x.n.classList.toggle('west', p.off && p.x < wide / 2); x.n.classList.toggle('east', p.off && p.x > wide / 2); x.n.style.transform = `translate(${p.x - 15}px, ${p.y - 15}px)`; }
      if (!limit || !this.pick) return; const left = limit - (performance.now() - began) / 1000; bar.style.transform = `scaleX(${Math.max(0, left / limit)})`; if (Math.ceil(left) !== shown) { shown = Math.ceil(left); n.textContent = Math.max(0, shown); if (shown > 0) this.sound.heartbeat(); } if (left <= 0) { this.pick = null; this.#keep(null, limit); this.#watch(null); } };
  }
  #keep(o, took) { this.picks[this.at] = { id: o?.id ?? null, took: Math.round(took * 10) / 10, same: o === this.best }; }

  // Play the choice out
  async #watch(o, shown) {
    const turn = ++this.turn; this.sound.swell(0.6, 0.2); if (this.coach && !this.acted) return this.#next(); this.#show('solo', {}, h('div.top', this.#score(), h('h2', o ? o.label : 'You waited.')));
    if (this.stage.flat) { this.stage.clearLines(); if (o) this.stage.line(o.at, shown ? 'bot' : 'player'); await wait(0.8); } else await this.action.choose(o, o === this.best);
    if (this.#live(turn)) this.#after(o, shown);
  }
  #next() { if (this.at + 1 === this.scenes.length) return this.coach ? this.coach.done(this.picks) : this.#full(); const { app } = this, turn = ++this.turn; app.flash(true); wait(app.reduced ? 0 : 0.45).then(() => { app.flash(false); if (this.#live(turn)) this.begin(this.at + 1); }); }
  #after(o, shown) {
    const { best, scene } = this, hit = o === best, last = this.at + 1 === this.scenes.length, title = this.stage.flat ? o?.label || 'Too slow.' : this.action.title, next = kind => button(last ? 'Full time' : 'Next moment', kind, () => { if (shown) this.score = this.real; this.#next(); });
    if (this.coach) return this.#show('after', {}, h('div.top.quiet', this.#score()), h('div.say', h('h1', title), h('div.row', next('go')))); // the coach's answer stays hidden until the end
    const see = () => { this.real = this.score; this.score = [...this.before]; this.turn++; this.action?.rewind(false); this.#watch(best, true); };
    const text = shown ? [h('p.talk', `CoachBot chose \u201c${best.label}\u201d.`), h('p', scene.why)] : hit ? [h('p.talk', `CoachBot picked the same. You took ${this.picks[this.at].took.toFixed(1)} seconds.`), h('p', scene.why)] : [h('p.talk', o ? o.result : 'You ran out of time.')];
    this.#show('after', {}, h('div.top.quiet', this.#score()), h('div.say', h('h1', title), text, h('div.row', shown || hit ? next('go') : [button('See CoachBot\u2019s choice', 'go', see), next('text')])));
  }

  // One result, and one thing to practise
  #full() {
    this.turn++; this.over = true; this.sound.whistle(); this.sound.swell(0.1, 1.5); const { app, picks, scenes, ready } = this, same = picks.filter(p => p.same).length, miss = picks.filter(p => !p.same), slow = (miss.length ? miss : picks).reduce((a, b) => b.took > a.took ? b : a), weak = scenes[picks.indexOf(slow)];
    if (!ready.fresh) { app.pick.best = { ...app.pick.best, [ready.opponent]: Math.max(same, app.pick.best?.[ready.opponent] ?? 0) }; app.keep(); }
    const go = f => () => { this.close(); f(); };
    this.#show('shirt full', { cloth: true }, h('div.back', h('span.name', 'You and CoachBot agreed'), h('span.num', String(same), ' ', h('small', `of ${picks.length}`))), h('div.foot', dots(picks), h('p', miss.length ? `Work on \u201c${weak.title}\u201d.` : `Every one. Your slowest was \u201c${weak.title}\u201d, in ${slow.took.toFixed(1)} seconds.`),
      h('div.row', button('Get the drill', 'go', go(() => drill(app, weak.moment, ready))), button('Play again', 'text', go(() => start(app, ready))), button('New opponent', 'text', go(() => rivals(app))))));
  }
  #key(e) { if (e.composedPath()[0]?.matches?.('input, textarea, select') || this.app.root.querySelector('dialog')) return; const i = ['1', '2', '3'].indexOf(e.key); if (i >= 0) this.pick?.(i); if (this.pick && this.stage.view === 'action' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { this.stage.turn(e.key === 'ArrowLeft' ? 0.12 : -0.12); e.preventDefault(); } }
  close() { this.closed = true; this.turn++; this.frame = null; this.pick = null; removeEventListener('keydown', this.keys); if (!this.coach) { this.sound.close(); this.app.play = null; } }
}

// Ten minutes, one friend and a ball
export function drill(app, moment, ready) {
  const d = app.catalogue.drills[moment]; if (!d) return app.go('coach');
  app.show('page', { nav: 'Match' }, h('div.q', h('h1', d.name), h('p.body', d.setup), h('ol.steps', d.steps.map(s => h('li', s))), h('p.long', d.cue), h('p.small', 'Ten minutes, two people, one ball. Drafted by Gemini, then edited. Stop if anything hurts.'),
    h('div.row', ready && button('Play again', 'go', () => start(app, ready)), button('Choose an opponent', ready ? 'text' : 'go', () => rivals(app)))));
}
