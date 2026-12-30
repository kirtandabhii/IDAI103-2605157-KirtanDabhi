// Match: the tunnel, the choices, and one rehearsal from walking out to full time.
import { h, button, dots, word, area, blank, day, shortDate, until, when, save, uid } from './ui.js';
import { Sound } from './sound.js';
import { poster } from './poster.js';
import { agree, connect, problem } from './club.js';
import { editPlayer } from './squad.js';
import { Solo, front, rivals, drill } from './solo.js';

export const football = p => p.sport === 'Football';
const wait = s => new Promise(r => setTimeout(r, s * 1000));
const enough = notes => (notes || '').trim().split(/\s+/).filter(Boolean).length > 3;
const latest = (store, p, f) => f && store.matchesOf(p.id).findLast(m => m.fixture === f.id);
const CLOCKS = [[5, '5 seconds'], [8, '8 seconds'], [12, '12 seconds'], [0, 'no clock']];

// Who and what comes next: the first player who has not prepared, then the one who agreed least
export function chosen(app) {
  const { store } = app, coming = store.upcoming(), fixture = coming.find(f => f.id === app.pick.fixture) || coming[0], squad = store.data.players.filter(football), done = p => latest(store, p, fixture);
  const sample = !app.live && squad.find(p => p.position === app.catalogue.sample.position), player = squad.find(p => p.id === app.pick.player) || sample || squad.find(p => !done(p)) || [...squad].sort((a, b) => done(a).result.same - done(b).result.same)[0];
  return { fixture, player, squad, coming, clock: app.pick.clock ?? 8 };
}

// ---- the tunnel ----
export function opening(app, player) {
  const { store } = app; if (player) app.pick.player = player.id; const { fixture, player: who, squad, clock } = chosen(app), due = store.past().find(f => !f.score);
  const flat = app.stage?.flat, say = (title, text, action, ...more) => app.show('open', { nav: 'Match', club: true, cloth: flat, who: flat && (who || { name: '', shirt: 8 }) }, h('div.say', h('h1', title), text && h('p', text), action && h('div.row', action), more));
  app.stage?.cover(who?.shirt ?? 8);
  if (!store.data.players.length) return say('Who is your first player?', 'A first name, a number and a position. That is all it takes.', [button('Add a player', 'go', () => editPlayer(app)), button('Try a sample match', 'text', () => walk(app, null))]);
  if (!squad.length) return say('Match rehearsal is for football.', 'Coach works for every sport.', button('Open Coach', 'go', () => app.go('coach')));
  if (!fixture) return say('Who do you play next?', null, [button('Add a match', 'go', () => editMatch(app)), button('Try a sample match', 'text', () => walk(app, who))]);
  const asked = who.age < 18 ? 'Five moments, no clock.' : `Five moments, ${clock ? `${clock} seconds each` : 'no clock'}.`;
  say([`${fixture.opponent} ${when(fixture.date)}. `, h('span.ask-ready', `Is ${who.name} ready?`)], app.live ? asked : 'Gemini is not connected, so this plays a sample match.', [button('Walk out', 'go', () => walk(app, who, app.live && fixture)), button('Change', 'text', () => setup(app)), !app.live && app.link && button('Connect Gemini', 'text', () => connect(app, () => opening(app), () => opening(app)))], due && button(`How did ${due.opponent} go?`, 'text small', () => result(app, due)));
}

// Build the match while the player waits, then walk out
async function walk(app, player, fixture) {
  if (!fixture) return enter(app, { match: app.catalogue.sample, sample: true, player, adult: player?.age ? player.age >= 18 : true, clock: app.pick.clock ?? 8 });
  if (!enough(fixture.notes)) return ask(app, fixture, () => { opening(app); walk(app, player, app.store.fixture(fixture.id)); });
  if (!app.store.data.agreed18) return agree(app, () => { opening(app); walk(app, player, fixture); }, () => rivals(app, 'coach'));
  const began = performance.now(), clock = h('p', 'Gemini is writing five moments from your notes.'), tick = setInterval(() => { if (!clock.isConnected) return clearInterval(tick); clock.textContent = `Gemini is writing five moments from your notes. ${Math.round((performance.now() - began) / 1000)} seconds.`; }, 1000);
  app.show('open', {}, h('div.say', { role: 'status' }, h('h1', `Getting ${fixture.opponent} ready.`), clock, h('div.row', button('Cancel', 'text', () => opening(app))))); const run = app.turn();
  try { const { match } = await app.request('match', { position: player.position, age: player.age, notes: fixture.notes, gap: app.store.gapOf(player.id) }); if (app.current(run)) enter(app, { match, player, fixture, adult: player.age >= 18, clock: app.pick.clock ?? 8 }); }
  catch (e) { if (app.current(run)) app.show('open', { nav: 'Match', club: true }, h('div.say', { role: 'alert' }, h('h1', 'The match did not arrive.'), h('p', e.message), h('div.row', button('Try again', 'go', () => { opening(app); walk(app, player, fixture); }), button('Try a sample match', 'text', () => walk(app, player))))); }
}
export async function enter(app, setup) {
  const run = app.turn(); app.root.classList.add('leaving'); await app.stage.walk(1.1); app.flash(true); await wait(app.reduced ? 0 : 0.65); app.root.classList.remove('leaving'); if (!app.current(run)) return app.flash(false);
  app.play = new Play(app, setup); app.play.moment(0); app.flash(false);
}

// ---- the choices, as one sentence ----
export function setup(app) {
  const { store } = app, { fixture, player, squad, coming, clock } = chosen(app), again = () => setup(app);
  app.show('page', { nav: 'Match', who: player }, h('div.q', h('p.sentence', word(squad.map(p => [p.id, p.name]), player.id, id => { app.pick.player = id; app.keep(); again(); }, 'Player'), ' rehearses ', word(coming.map(f => [f.id, f.opponent]), fixture.id, id => { app.pick.fixture = id; again(); }, 'Opponent'), player.age < 18 ? '. You keep the phone, and there is no clock.' : [' with ', word(CLOCKS, clock, v => { app.pick.clock = Number(v); app.keep(); }, 'Time for each choice'), ' for each choice.']),
    h('div.note', h('p', fixture.notes || 'You have not written anything about them yet.'), button(fixture.notes ? 'Edit what you know' : 'Write what you know', 'text', () => ask(app, fixture, again))),
    h('div.row', button('Ready', 'go', () => opening(app)), button('All matches', 'text', () => matches(app)))));
}
function ask(app, fixture, then) {
  const notes = area({ maxlength: 400, value: fixture.notes || '', placeholder: 'They press high, their wingers are quick, and they tire late on.', 'aria-label': 'What you know about them' }), note = h('p.warn', { role: 'alert' });
  app.show('page', { nav: 'Match' }, h('div.q', h('h1', `What do you know about ${fixture.opponent}?`), notes, h('p.small', 'Write it the way you would tell another coach. Leave out full names.'), note, h('div.row', button('Save', 'go', () => { if (!enough(notes.value)) { note.textContent = 'Add a few more words. The match is built from them.'; return notes.focus(); } app.store.put('fixtures', { ...fixture, notes: notes.value.trim() }); then(); }), button('Back', 'text', () => opening(app))))); notes.focus();
}

// ---- every match, and its result ----
export function matches(app) {
  const { store } = app, squad = store.data.players.filter(football), row = (f, go) => h('button.line', { type: 'button', onclick: go }, h('span.score', f.score ? f.score.replace('-', '\u2013') : shortDate(f.date).split(' ').slice(1).join(' ')), h('b', f.opponent), h('small', f.score ? shortDate(f.date) : until(f.date) < 0 ? 'Add the score' : `${squad.filter(p => latest(store, p, f)).length} of ${squad.length} prepared`)), up = store.upcoming(), past = store.past();
  app.show('page', { nav: 'Match' }, h('div.q', h('h1', 'Matches'), h('div.lines', up.map(f => row(f, () => editMatch(app, f))), past.map(f => row(f, () => result(app, f)))), !up.length && !past.length && h('p', 'None yet.'), h('div.row', button('Add a match', 'go', () => editMatch(app)), button('Back', 'text', () => opening(app)))));
}
export function editMatch(app, f) {
  const { store } = app, who = blank({ maxlength: 40, value: f?.opponent || '', placeholder: 'Opponent', 'aria-label': 'Opponent', class: 'blank huge' }), date = h('input.blank', { type: 'date', value: f?.date || '', 'aria-label': 'Date' }), note = h('p.warn', { role: 'alert' });
  const done = () => { const name = who.value.trim(); if (!name) { note.textContent = 'Add the opponent.'; return who.focus(); } if (!date.value) { note.textContent = 'Add the date.'; return date.focus(); } const saved = store.put('fixtures', { score: '', notes: '', ...f, id: f?.id || uid(), opponent: name, date: date.value }); if (until(saved.date) < 0) return result(app, saved); app.pick.fixture = saved.id; saved.notes ? opening(app) : ask(app, saved, () => opening(app)); };
  app.show('page', { nav: 'Match' }, h('div.q', who, h('div.pair', h('span', 'on'), date), note, h('div.row', button('Save', 'go', done), button('Back', 'text', () => store.data.fixtures.length ? matches(app) : opening(app)), f && button('Remove', 'text', () => app.confirm(`Remove ${f.opponent}?`, 'Rehearsals for it are kept.', 'Remove', () => { store.remove('fixtures', f.id); matches(app); }))))); if (!f) who.focus();
}
export function result(app, f) {
  const { store } = app, [a, b] = (f.score || '').split('-'), num = (v, label) => h('input.blank.goal', { type: 'number', min: 0, max: 30, inputmode: 'numeric', value: v || '', placeholder: '0', 'aria-label': label }), us = num(a, store.data.club.name), them = num(b, f.opponent), note = h('p.warn', { role: 'alert' });
  const played = store.matchesOf().filter(m => m.fixture === f.id && store.player(m.player)), said = Object.fromEntries(played.map(m => [m.id, m.happened || ''])), ok = n => n.value !== '' && n.value >= 0 && n.value <= 30;
  app.show('page', { nav: 'Match' }, h('div.q', h('h1', `${store.data.club.name} v ${f.opponent}`), h('div.scoreline', us, h('span', '\u2013'), them), played.map(m => h('p', `\u201c${m.result.gap_title}\u201d `, word([['', 'may have'], ['yes', 'did'], ['no', 'did not']], said[m.id], v => { said[m.id] = v; }, `Did it come up for ${store.player(m.player).name}?`), ` come up for ${store.player(m.player).name}.`)), note,
    h('div.row', button('Save', 'go', () => { if (!ok(us) || !ok(them)) { note.textContent = 'Add both scores, from 0 to 30.'; return; } store.put('fixtures', { ...f, score: `${Number(us.value)}-${Number(them.value)}` }); for (const m of played) store.put('matches', { ...m, happened: said[m.id] || null }); matches(app); }), button('Change details', 'text', () => editMatch(app, f)), button('Back', 'text', () => matches(app)))));
}

// ---- the rehearsal ----
class Play {
  constructor(app, setup) { Object.assign(this, { app, setup, picks: [], coaching: [], run: 0, sound: new Sound(), who: setup.player?.name || 'the player' }); this.sound.on = !app.pick.mute; this.sound.start(); this.sound.whistle(); this.keys = e => this.#key(e); this.press = () => { this.pressed = performance.now(); }; addEventListener('keydown', this.keys); addEventListener('pointerdown', this.press, true); }
  get stage() { return this.app.stage; }
  get scenes() { return this.setup.match.scenes; }
  #still(run) { return run === this.run && !this.closed; }
  #show(name, opts, ...kids) {
    const mute = button(this.sound.on ? 'Mute' : 'Sound', 'text', () => { const on = this.sound.toggle(); mute.textContent = on ? 'Mute' : 'Sound'; this.app.pick.mute = !on; this.app.keep(); });
    this.frame = null; this.answer = null; this.app.show(name, opts, h('div.corner', opts.cloth ? null : mute, button('Leave', 'text', () => this.leave())), ...kids.map(k => typeof k === 'function' ? k() : k)); // built last, so a new screen's labels replace the old ones
  }
  #top(...kids) { const [a, b] = this.scene.score, { fixture, sample } = this.setup; return h('div.top', h('p.min', `${this.scene.minute}\u2032`, h('span', `${this.app.store.data.club.name} ${a}\u2013${b} ${sample || !fixture ? 'Opponent' : fixture.opponent}`)), kids); }
  leave() { const go = () => { this.close(); front(this.app); }; if (!this.coaching.length || this.result) return go(); this.app.confirm('Leave this rehearsal?', 'The choices made so far will not be saved.', 'Leave', go); }

  async moment(i) {
    const run = ++this.run; this.at = i; this.scene = { ...this.scenes[i], shirt: this.setup.player?.shirt }; this.#show('coach', {}, this.#top(h('h2', this.scene.title), h('p.ask', this.scene.story))); const top = this.app.ui.querySelector('.top').offsetHeight / this.app.ui.clientHeight;
    this.stage.load(this.scene); this.stage.leave?.(Math.max(0, Math.min(0.36, top - 0.1))); await this.stage.go('above', 0); if (!this.#still(run)) return; this.sound.swell(0.5); await this.stage.play(this.app.reduced ? 0.01 : 3); if (!this.#still(run)) return; this.#freeze(); this.#coach();
  }
  #freeze() { this.sound.swell(0.05, 0.08); this.sound.note(1400, 0.12, 0.06, 'triangle'); }

  // The coach taps a choice on the grass for every moment, and only then passes the phone
  #coach() {
    const s = this.scene, n = this.scenes.length;
    this.#show('coach', {}, this.#top(h('h2', `What should ${this.who} do?`), h('p.ask', s.story), h('p.count', `${this.at + 1} of ${n}`)), () => this.#marks('', coach => { this.coaching.push(coach); this.at + 1 < n ? this.moment(this.at + 1) : this.#shirt(); }));
  }
  #marks(kind, then) {
    const s = this.scene, tags = s.options.map(o => { const go = () => { if (!this.answer) return; this.answer = null; this.sound.tap(); then(o.id); }; return { o, b: button(o.label, 'mark', go, { 'data-id': o.id }), dot: h('i.dot'), line: h('i.line'), go }; }), box = h('div.marks', { class: `marks ${kind}` }, tags.map(t => [t.line, t.dot]), tags.map(t => t.b));
    this.answer = id => tags.find(t => t.o.id === id)?.go(); this.frame = () => place(tags, this.stage, s, box); return box;
  }

  // The phone becomes the player's shirt. This is the only time it changes hands.
  #shirt() {
    const { adult, player } = this.setup, start = () => this.#player(), hold = adult ? holder('Hold to start', start) : button('Start', 'go', start);
    this.#show('shirt', { cloth: true }, h('div.back', { 'aria-hidden': 'true' }, h('span.name', player?.name || 'Player'), h('span.num', { class: `num ${player?.shirt > 9 ? 'two' : ''}` }, String(player?.shirt ?? 8))), h('div.foot', h('p', adult ? `Pass it to ${this.who}. Your answers are hidden.` : `Keep the phone. Read each story to ${this.who} and tap what they choose.`), hold)); hold.focus({ preventScroll: true }); this.sound.swell(0.1);
  }
  // The player plays the same match, and sees each choice happen
  #player() {
    const { app, setup } = this, inner = this.inner = new Solo(app, { ...setup, opponent: setup.fixture?.opponent || 'Opponent' }, { sound: this.sound, who: this.who, clock: setup.adult ? setup.clock : 0, leave: () => this.leave(), done: picks => { inner.close(); this.inner = null; this.picks = picks.map((p, i) => ({ coach: this.coaching[i], guess: this.coaching[i], player: p.id, seconds: setup.adult ? p.took : 0 })); this.full(); } });
    this.frame = () => this.inner?.frame?.(); inner.begin(0);
  }

  async full() {
    const run = ++this.run, { app, setup } = this, { match, player, fixture, sample } = setup; this.sound.whistle(); this.sound.swell(0.6); if (!this.result) this.#show('shirt', { cloth: true }, h('div.back'));
    try { this.result ??= (await app.request('score', { match, picks: this.picks })).result; } catch (e) { if (this.#still(run)) this.#show('page', {}, h('div.q', problem('The result did not arrive.', e), h('div.row', button('Try again', 'go', () => this.full())))); return; } if (!this.#still(run)) return; this.sound.swell(0, 1.5);
    const r = this.result; if (!sample && !setup.ready && player) app.store.put('matches', { id: match.id, player: player.id, fixture: fixture.id, date: new Date().toISOString().slice(0, 10), match, result: r, happened: null }); const out = go => () => { this.close(); go(); };
    this.#show('shirt full', { cloth: true }, h('div.back', h('span.name', 'Agreed'), h('span.num', String(r.same), ' ', h('small', `of ${r.total}`))), h('div.foot', dots(r.rows), h('p', r.agreed_on_all ? 'Same idea, every time.' : `Widest gap: \u201c${r.gap_title}\u201d.`, sample || setup.ready ? '' : app.store.saved ? '' : ' This browser is not saving data, so this result goes when you close the page.'),
      h('div.row', button('Compare your choices', 'go', () => lookBack(app, { match, result: r, player }, () => this.full(), 0)), button('Train it', 'text', out(() => setup.ready || !player ? drill(app, r.gap) : app.go('coach', { player, drill: { match, result: r } }))), button('Save a picture', 'text', () => save(poster(app, { match, result: r, player, fixture, sample }), 'coachbot-match.png')))));
  }
  #key(e) {
    if (e.composedPath()[0]?.matches?.('input, textarea, select') || this.app.root.querySelector('dialog')) return;
    if (this.stage?.view === 'eyes' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { this.stage.turn(e.key === 'ArrowLeft' ? 0.12 : -0.12); e.preventDefault(); }
    const i = ['1', '2', '3'].indexOf(e.key); if (i >= 0 && this.answer) this.answer(this.scene.options[i].id);
  }
  close() { this.inner?.close(); this.closed = true; this.run++; this.frame = null; removeEventListener('keydown', this.keys); removeEventListener('pointerdown', this.press, true); this.sound.close(); this.app.play = null; }
}

// Labels sit beside their spot with a short line to it, and never cover the player
function place(tags, stage, s, box) {
  const wide = box.clientWidth, tall = box.clientHeight, me = stage.project(s.hero, 0), up = [], down = [], gap = wide < 760 ? 34 : 52, roof = (box.parentElement?.querySelector('.top')?.getBoundingClientRect().bottom || 100) + 8, spots = tags.map(t => stage.project(t.o.at, 0));
  tags.forEach((t, i) => { const q = spots[i], w = t.b.offsetWidth, tl = t.b.offsetHeight, above = q.y <= me.y && me.y - tl > roof + 40; (above ? up : down).push({ t, q, w, h: tl, x: Math.max(12 + w / 2, Math.min(wide - 12 - w / 2, q.x)), y: above ? Math.min(q.y - gap - tl, me.y - 50 - tl) : Math.max(q.y + gap, me.y + 46) }); });
  const clash = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 8 && Math.abs(a.y - b.y) < a.h + 8, covers = (n, q) => Math.abs(q.x - n.x) < n.w / 2 + 10 && q.y > n.y - 8 && q.y < n.y + n.h + 10; up.sort((a, b) => b.y - a.y); down.sort((a, b) => a.y - b.y);
  for (let k = 0; k < 4; k++) { up.forEach((n, i) => { for (const q of spots) if (covers(n, q)) n.y = q.y - n.h - 14; for (const m of up.slice(0, i)) if (clash(n, m)) n.y = m.y - n.h - 9; }); down.forEach((n, i) => { for (const q of spots) if (covers(n, q)) n.y = q.y + 14; for (const m of down.slice(0, i)) if (clash(n, m)) n.y = m.y + m.h + 9; }); }
  const low = Math.min(...up.map(n => n.y)); if (low < roof) for (const n of up) n.y += roof - low; const over = Math.max(...down.map(n => n.y + n.h)) - (tall - 14); if (over > 0) for (const n of down) n.y -= over;
  for (const n of [...up, ...down]) { const x = Math.max(n.x - n.w / 2 + 20, Math.min(n.x + n.w / 2 - 20, n.q.x)), y = n.y + n.h / 2, dx = n.q.x - x, dy = n.q.y - y; n.t.b.style.transform = `translate(${n.x - n.w / 2}px, ${n.y}px)`; n.t.dot.style.transform = `translate(${n.q.x - 7}px, ${n.q.y - 7}px)`; n.t.line.style.width = `${Math.hypot(dx, dy)}px`; n.t.line.style.transform = `translate(${x}px, ${y}px) rotate(${Math.atan2(dy, dx)}rad)`; }
}

// A button that must be held, so nobody starts the clock by accident while passing the phone
function holder(label, then) {
  const fill = h('i'), b = button([fill, h('span', label)], 'go hold', null); let t = 0, held = false, raf, last;
  const step = now => { if (!b.isConnected) return; t = Math.max(0, Math.min(1, t + (held ? 1 : -3) * (now - last) / 700)); last = now; fill.style.transform = `scaleX(${t})`; if (t === 1) return then(); if (held || t > 0) raf = requestAnimationFrame(step); }, on = () => { if (held) return; held = true; cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(step); }, off = () => { held = false; };
  b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); on(); }); for (const n of ['pointerup', 'pointercancel', 'blur']) b.addEventListener(n, off); b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); on(); } }); b.addEventListener('keyup', off); b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (e.detail === 0 && e.pointerType === '' && !held && t === 0) then(); }); return b; // screen readers click without holding
}

async function draw(stage, s, p, calm, still = () => true) {
  const spot = id => s.options.find(o => o.id === id).at, same = p.coach === p.player, pause = () => wait(calm ? 0 : 0.7); stage.line(spot(p.coach), 'coach', same ? -1 : 0); await pause(); if (!still()) return;
  if (p.player) { stage.line(spot(p.player), 'player', same ? 1 : 0); await pause(); if (!still()) return; } if (s.best !== p.coach && s.best !== p.player) stage.line(spot(s.best), 'bot');
}
function verdict(s, p, who, actions) {
  const name = id => s.options.find(o => o.id === id)?.label, same = p.coach === p.player, best = s.best !== p.coach && s.best !== p.player, chosen = p.player && s.options.find(o => o.id === p.player).result;
  const why = h('div.why', { hidden: true }, chosen && h('p', chosen), h('p', `CoachBot would choose \u201c${name(s.best)}\u201d. ${s.why || ''}`)), more = button('Why?', 'text', () => { why.hidden = !why.hidden; more.textContent = why.hidden ? 'Why?' : 'Hide'; more.setAttribute('aria-expanded', String(!why.hidden)); }, { 'aria-expanded': 'false' });
  return h('div.say', h('h1', same ? 'Same idea.' : p.player ? 'Different ideas.' : 'Out of time.'), h('p.who', h('span.c', h('i'), `You: ${name(p.coach)}`), h('span.p', h('i'), `${who}: ${p.player ? name(p.player) : 'no answer'}`), best && h('span.b', h('i'), `CoachBot: ${name(s.best)}`)), h('p.talk', s.look_for?.replace(/[^.?!]$/, '$&?') || 'What did each of you see?'), why, h('div.row', actions, more));
}

// Every moment again, one at a time
export async function lookBack(app, m, done, i = m.match.scenes.findIndex(s => s.moment === m.result.gap)) {
  const s = { ...m.match.scenes[Math.max(0, i)], shirt: m.player?.shirt }, p = m.result.rows[Math.max(0, i)], to = k => lookBack(app, m, done, k), last = i >= m.match.scenes.length - 1; app.stage.leave?.(0); app.stage.load(s); app.stage.go('above', 0); app.stage.pose(1);
  app.show('reveal', {}, last ? null : h('div.corner', button('Done', 'text', done)), h('p.count', `${s.title}, ${Math.max(0, i) + 1} of ${m.match.scenes.length}`), verdict(s, p, m.player?.name || 'Player', [button(last ? 'Done' : 'Next', 'go', () => last ? done() : to(i + 1)), i > 0 && button('Back', 'text', () => to(i - 1))])); const run = app.turn(); draw(app.stage, s, p, app.reduced, () => app.current(run));
}
