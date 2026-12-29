// The club's data. It stays in this browser. Injuries, allergies and diet are kept in memory only and are never saved.
import { iso, uid } from './ui.js';

const KEY = 'coachbot.club', EMPTY = { club: null, players: [], fixtures: [], matches: [], plans: [], demo: false };
export const PALETTE = [['White', '#f4f4f0', '#14213d'], ['Red', '#c0202c', '#f4f4f0'], ['Blue', '#1f4fd1', '#f4f4f0'], ['Sky', '#7cc4ee', '#14213d'], ['Yellow', '#f3c61c', '#14181c'], ['Green', '#17784a', '#f4f4f0'], ['Claret', '#6d1a33', '#8fc7ea'], ['Orange', '#ef6a1f', '#14181c'], ['Black', '#1b1e22', '#f3c61c']];
export const makeKit = (name, pattern = 'plain') => { const [, shirt, trim] = PALETTE.find(p => p[0] === name) || PALETTE[0], pale = trim === '#f4f4f0'; return { name, shirt, trim, pattern, shorts: pale ? (name === 'Red' ? '#f4f4f0' : shirt) : trim === '#8fc7ea' ? '#f4f4f0' : trim === '#f3c61c' ? shirt : trim, socks: shirt }; };
// Each kit is also the cloth the app is made of: the fabric, the ink printed on it, the ink on a button, and how deep the folds are
const CLOTH = { White: ['#f6f5f1', '#14213d', '#ffffff', 0.5], Red: ['#d0202e', '#ffffff', '#0a0c0f', 1], Blue: ['#2356e0', '#ffffff', '#0a0c0f', 1], Sky: ['#9ad4f7', '#0d1f38', '#ffffff', 0.5], Yellow: ['#ffd52e', '#17150c', '#ffffff', 0.5], Green: ['#128350', '#ffffff', '#0a0c0f', 1], Claret: ['#a3183f', '#ffffff', '#0a0c0f', 1], Orange: ['#ff9450', '#1b0d04', '#ffffff', 0.4], Black: ['#3a4048', '#ffffff', '#0a0c0f', 1] };
export const fabric = kit => CLOTH[kit.name] || CLOTH.White;
export const clashKit = ours => makeKit(['Red', 'Claret', 'Orange'].includes(ours.name) ? 'White' : 'Red', ['Red', 'Claret', 'Orange'].includes(ours.name) ? 'plain' : 'stripes');

export class Store {
  constructor() { this.health = {}; try { this.data = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { this.data = { ...EMPTY }; } this.saved = true;
    for (const m of this.data.matches) if (this.player(m.player)?.age < 18) for (const r of m.result.rows) r.seconds = 0; // older demo clubs held times for under-18s
    if (this.data.demo && !this.data.dressed) { this.data.dressed = true; if (this.data.club.kit.name === 'White') this.data.club.kit = makeKit('Claret'); this.save(); } } // and always wore white
  save() { const slim = { ...this.data, matches: this.data.matches.slice(-60), plans: this.data.plans.filter(p => !p.private).slice(0, 30) }; try { localStorage.setItem(KEY, JSON.stringify(slim)); this.saved = true; } catch { this.saved = false; } }
  get kit() { return this.data.club?.kit || makeKit('Claret'); }
  player(id) { return this.data.players.find(p => p.id === id); }
  fixture(id) { return this.data.fixtures.find(f => f.id === id); }
  put(kind, item) { const list = this.data[kind], i = list.findIndex(x => x.id === item.id); if (i < 0) list.push(item); else list[i] = { ...list[i], ...item }; this.save(); return item; }
  remove(kind, id) { this.data[kind] = this.data[kind].filter(x => x.id !== id); if (kind === 'players') { this.data.matches = this.data.matches.filter(m => m.player !== id); this.data.plans = this.data.plans.filter(p => p.player !== id); delete this.health[id]; } this.save(); }
  clear() { this.data = structuredClone(EMPTY); this.health = {}; try { localStorage.removeItem(KEY); localStorage.removeItem('coachbot.season'); } catch { /* nothing saved */ } }
  upcoming() { const now = iso(new Date()); return this.data.fixtures.filter(f => f.date >= now && !f.score).sort((a, b) => a.date.localeCompare(b.date)); }
  past() { const now = iso(new Date()); return this.data.fixtures.filter(f => f.date < now || f.score).sort((a, b) => b.date.localeCompare(a.date)); }
  matchesOf(id) { return this.data.matches.filter(m => m.result && (!id || m.player === id)); }
  lastOf(id) { return this.matchesOf(id).at(-1); }
  // The gap to work on next: the biggest gap from the last rehearsal, unless the coach said it never came up
  gapOf(id) { const m = this.lastOf(id); return m && m.happened !== 'no' ? m.result.gap : ''; }

  demoClub(catalogue) { // example data, always labelled as a demo
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); }, m = catalogue.moments;
    const players = [['p1', 8, 'Ash', 'Midfielder', 19], ['p2', 9, 'Remi', 'Striker', 22], ['p3', 4, 'Noor', 'Centre-back', 17], ['p4', 1, 'Kit', 'Goalkeeper', 20], ['p5', 11, 'Sol', 'Winger', 16]].map(([id, shirt, name, position, age]) => ({ id, shirt, name, position, age, sport: 'Football' }));
    const fixtures = [{ id: 'f1', opponent: 'Harbour Athletic', date: day(-17), notes: 'Sat deep and broke quickly through one fast striker.', score: '1-1' }, { id: 'f2', opponent: 'Kingsmead', date: day(-9), notes: 'Direct, strong in the air, long throws into the box.', score: '0-2' }, { id: 'f3', opponent: 'Northgate Rovers', date: day(4), notes: 'They press very high from the first whistle. Their centre-backs are slow to turn and they tire after an hour.', score: '' }, { id: 'f4', opponent: 'Vale United', date: day(12), notes: '', score: '' }];
    const play = (id, player, fixture, ago, answers) => { const position = players.find(p => p.id === player).position, rows = m[position].map((x, i) => { const [coach, guess, pick, seconds] = answers[i]; return { moment: x.id, title: x.title, coach, guess, player: pick, same: coach === pick, guessed: guess === pick, seconds: players.find(p => p.id === player).age < 18 ? 0 : seconds }; }), apart = rows.filter(r => !r.same), gap = apart[0] || rows[0];
      return { id, player, fixture, date: day(ago), match: null, result: { rows, same: rows.length - apart.length, guessed: rows.filter(r => r.guessed).length, total: 5, gap: gap.moment, gap_title: gap.title, agreed_on_all: !apart.length }, happened: ago < -10 ? 'yes' : null }; };
    const a = 'A', b = 'B', c = 'C';
    const matches = [play('m1', 'p1', 'f1', -18, [[a, a, b, 6.1], [b, a, c, 7.2], [a, a, a, 4.4], [c, c, b, 5.8], [a, b, null, 8]]), play('m2', 'p2', 'f1', -18, [[a, b, b, 5], [b, b, b, 3.9], [a, a, c, 6.6], [c, a, a, 7.1], [a, a, a, 4.8]]), play('m3', 'p1', 'f2', -10, [[a, a, a, 4.9], [b, b, c, 6.3], [a, a, a, 3.8], [c, b, b, 5.1], [a, a, a, 5.6]]), play('m4', 'p3', 'f2', -10, [[c, c, c, 4.2], [a, a, b, 6.4], [b, b, b, 5], [a, c, c, 6.9], [b, b, b, 3.7]])];
    const sample = catalogue.sample, picks = sample.scenes.map((s, i) => { const other = s.options.find(o => o.id !== s.best).id; return { coach: s.best, guess: i === 1 ? other : s.best, player: i === 3 ? other : s.best, seconds: [3.6, 4.4, 2.9, 5.2, 4.1][i] }; }), rows = sample.scenes.map((s, i) => ({ ...picks[i], moment: s.moment, title: s.title, same: picks[i].coach === picks[i].player, guessed: picks[i].guess === picks[i].player })), gap = rows.find(r => !r.same);
    matches.push({ id: 'm5', player: 'p1', fixture: 'f3', date: day(-1), match: sample, result: { rows, same: 4, guessed: rows.filter(r => r.guessed).length, total: 5, gap: gap.moment, gap_title: gap.title, agreed_on_all: false }, happened: null });
    this.data = { club: { name: 'Riverside', kit: makeKit('Claret') }, players, fixtures, matches, plans: [], demo: true, dressed: true, agreed: new Date().toISOString() }; this.save();
  }
}
export { uid };
