// Coach: what does this player need? At most three questions, one line to check, then the answer one step at a time.
import { h, button, word, blank, area, markdown, pieces, shortDate, today, uid, save } from './ui.js';
import { football } from './match.js';
import { editPlayer } from './squad.js';
import { agree, connect } from './club.js';

const TOOLS = { // where each tool lives, and the one question that shapes it. A list with no question skips it.
  Train: { drill: ['Match drill'], workout: ['Full session', 'How long have you got?', 'minutes', [20, 30, 45, 60, 90]], warmup: ['Warm-up', 'How long is the session after it?', 'minutes', [30, 45, 60, 90]], countdown: ['Tournament week', 'What are you getting ready for?', 'detail', ['A school tournament', 'A cup match', 'A trial']], nokit: ['Small space, no kit', 'Where will you train?', 'detail', ['A small room', 'A garden or yard', 'A corridor']] },
  Recover: { recovery: ['Return-to-training week', 'What happened?', 'injury'] },
  Think: { tactics: ['One skill', 'Which skill?', 'detail', ['Deciding under pressure', 'Positioning', 'Communication']], mindset: ['Match-day mindset', 'What is hard right now?', 'detail', ['Nerves', 'Losing focus', 'Bouncing back']], decisions: ['What would you do?', 'What should it be about?', 'detail', ['Protecting a lead', 'Chasing a game', 'Playing under pressure']] },
  Eat: { nutrition: ['Seven days of food', 'What does NAME eat?', 'diet'], hydration: ['What to drink', 'What is the weather like?', 'detail', ['Hot and humid', 'Mild', 'Cold and dry']] },
};
const HURTS = ['Knee', 'Ankle', 'Hamstring', 'Head knock'], PHYSICAL = ['drill', 'workout', 'warmup', 'countdown', 'nokit'];
const group = id => Object.keys(TOOLS).find(g => id in TOOLS[g]), spec = id => TOOLS[group(id)][id];

export function coach(app, { player, drill } = {}) {
  const { store } = app, list = store.data.players, p = store.player(player?.id || app.pick.player) || list[0];
  if (!p) return page(app, h('h1', 'Who are you coaching?'), h('div.row', button('Add a player', 'go', () => editPlayer(app)))); app.pick.player = p.id;
  if (drill) return hurting(app, start(app, p, 'drill', drill));
  page(app, h('h1.sentence', 'What does ', word(list.map(x => [x.id, x.name]), p.id, id => { app.pick.player = id; app.keep(); coach(app); }, 'Player'), ' need?'), big(Object.keys(TOOLS).map(g => [g, () => pickTool(app, p, g)])));
}
const page = (app, ...kids) => app.show('page', { nav: 'Coach', bright: kids.some(k => k?.classList?.contains('big')) }, h('div.q', kids)); // the bright number only stands beside short questions
const big = (list, many) => h('div.big', { class: `big ${many || list.length > 4 ? 'many' : ''}` }, list.map(([t, go]) => button(t, 'pick', go)));
const back = (app, go) => button('Back', 'text', go);

function pickTool(app, p, g) {
  const last = app.store.lastOf(p.id), gap = football(p) && last?.match && app.store.gapOf(p.id), ids = Object.keys(TOOLS[g]).filter(id => id !== 'drill' || gap); if (ids.length === 1) return question(app, start(app, p, ids[0]));
  page(app, h('h1', `${g} what?`.replace('Think what?', 'Think about what?')), big(ids.map(id => [id === 'drill' ? `Fix \u201c${last.result.gap_title}\u201d` : spec(id)[0], () => id === 'drill' ? hurting(app, start(app, p, id, last)) : question(app, start(app, p, id))]), true), h('div.row', back(app, () => coach(app))));
}

// ---- one request, built up a question at a time ----
function start(app, p, id, drill) {
  const c = app.catalogue, t = c.tools.find(x => x.id === id) || c.drill;
  app.store.health[p.id] ??= { injuries: '', cleared: false, allergies: '', diet: c.choices.diet[0], calories: 0 };
  return { p, id, t, drill, detail: '', set: { temperature: t.temperature, top_p: t.top_p }, prefs: { goal: '', level: c.choices.level[1], intensity: 'Medium', style: 'Mixed', minutes: 45, equipment: 'Ball, cones', ...p.prefs }, health: app.store.health[p.id] };
}
const minutes = [15, 20, 30, 45, 60, 75, 90];
function question(app, q) {
  const [, ask, kind, options] = spec(q.id), c = app.catalogue, title = ask.replace('NAME', q.p.name), other = then => ['Something else', () => write(app, q, title, then)], out = () => pickOrHome(app, q);
  if (kind === 'injury') return injury(app, q, title, false, () => cleared(app, q));
  if (kind === 'diet') return page(app, h('h1', title), big(c.choices.diet.map(d => [d, () => { q.health.diet = d; allergies(app, q); }]), true), private_(), h('div.row', back(app, out)));
  if (kind === 'minutes') return page(app, h('h1', title), big(options.map(m => [`${m} minutes`, () => { keep(app, q, 'minutes', m); hurting(app, q); }])), h('div.row', back(app, out)));
  const next = v => { q.detail = v; PHYSICAL.includes(q.id) ? hurting(app, q) : check(app, q); }; page(app, h('h1', title), big([...options.map(o => [o, () => next(o)]), other(next)]), h('div.row', back(app, out)));
}
const pickOrHome = (app, q) => Object.keys(TOOLS[group(q.id)]).length > 1 ? pickTool(app, q.p, group(q.id)) : coach(app);
const private_ = () => h('p.small', 'Used for this plan. Never saved.');
const keep = (app, q, k, v) => { q.prefs[k] = v; app.store.put('players', { ...app.store.player(q.p.id), prefs: q.prefs }); };
function hurting(app, q) { injury(app, q, `Is anything hurting ${q.p.name}?`, true, () => check(app, q)); }
function injury(app, q, title, none, then) {
  const set = v => { q.health.injuries = v; q.health.cleared = false; safe(app, q, then); };
  page(app, h('h1', title), big([...(none ? [['Nothing', () => set('')]] : []), ...HURTS.map(x => [x, () => set(x)]), ['Something else', () => write(app, q, 'What is it?', set)]]), private_(), h('div.row', back(app, () => q.drill || !none ? coach(app) : question(app, q))));
}
function cleared(app, q) { page(app, h('h1', `Has a doctor or physio cleared ${q.p.name} to train?`), big([['Yes, cleared', () => { q.health.cleared = true; check(app, q); }], ['Not yet', () => { q.health.cleared = false; safe(app, q, () => check(app, q), true); }]]), h('div.row', back(app, () => question(app, q)))); }
function allergies(app, q) { const set = v => { q.health.allergies = v; check(app, q); }; page(app, h('h1', 'Any allergies?'), big([['None', () => set('')], ['Nuts', () => set('nuts')], ['Milk', () => set('milk')], ['Gluten', () => set('gluten')], ['Something else', () => write(app, q, 'Which foods?', set)]]), private_(), h('div.row', back(app, () => question(app, q)))); }
function write(app, q, title, then) {
  const i = blank({ maxlength: 200, 'aria-label': title, placeholder: 'In a few words', class: 'blank huge' }), go = () => i.value.trim() ? then(i.value.trim()) : i.focus(); i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  page(app, h('h1', title), i, h('div.row', button('Next', 'go', go), back(app, () => coach(app)))); i.focus();
}
// Python decides whether something needs a doctor, before anything is written. Recovery asks about clearance next, so that alone does not stop it.
async function safe(app, q, then, final) {
  const run = app.turn(); try { const { stop } = await app.request('check', { feature: q.id, profile: profile(q), detail: q.detail }); if (!app.current(run)) return; const now = final || q.id !== 'recovery' ? stop : stop.filter(r => !/clearance/.test(r)); if (now.length) return stopped(app, q, now); then(); }
  catch (e) { if (app.current(run)) page(app, h('h1', 'That did not go through.'), h('p', e.message), h('div.row', button('Try again', 'go', () => safe(app, q, then, final)), back(app, () => coach(app)))); }
}
function stopped(app, q, reasons) { page(app, h('h1.huge', reasons.some(r => /weight-loss|kcal/.test(r)) ? 'Not something to plan here.' : 'Get that checked first.'), h('div', { role: 'alert' }, reasons.map(r => h('p', r))), h('div.row', button('Back to Coach', 'go', () => coach(app)))); }
const profile = q => ({ ...q.prefs, ...q.health, ...(q.t.food ? { injuries: '', cleared: false } : { calories: 0, diet: undefined }), sport: q.p.sport, position: q.p.position, age: q.p.age });

// ---- one line to check, with every part changeable ----
function check(app, q) {
  const c = app.catalogue.choices, sel = (k, list, label) => word(list, q.prefs[k], v => keep(app, q, k, k === 'minutes' ? Number(v) : v), label), text = (value, props, on) => blank({ value, ...props, onchange: e => on(e.target.value.trim()) }), low = v => v.toLowerCase();
  const physical = PHYSICAL.includes(q.id) || q.id === 'recovery', bits = [], add = (...x) => bits.push(h('p.sentence', x));
  if (physical && !q.drill) { add(q.id === 'warmup' ? 'For a ' : '', sel('minutes', minutes.map(m => [m, `${m} minutes`]), 'Session length'), q.id === 'warmup' ? ' session. ' : '. ', sel('intensity', c.intensity.map(v => [v, `${v} intensity`]), 'Intensity'), '. ', sel('style', c.style, 'Style'), '.'); }
  if (!q.t.food) add(sel('level', c.level, 'Level'), '.'); if (physical) add('With ', text(q.prefs.equipment, { 'aria-label': 'Equipment', maxlength: 200, placeholder: 'no equipment' }, v => keep(app, q, 'equipment', v)));
  if (q.t.food) { add(word(c.diet, q.health.diet, v => { q.health.diet = v; }, 'Diet'), '. No ', text(q.health.allergies, { 'aria-label': 'Allergies', maxlength: 200, placeholder: 'allergies to avoid' }, v => { q.health.allergies = v; })); add(text(q.health.calories || '', { type: 'number', min: 0, max: 6000, step: 100, 'aria-label': 'Daily calorie goal', placeholder: 'No calorie goal' }, v => { q.health.calories = Number(v) || 0; }), ' kcal a day'); }
  if (q.health.injuries && !q.t.food) add(q.health.injuries, ', ', word([['', 'not cleared by a doctor'], ['1', 'cleared by a doctor']], q.health.cleared ? '1' : '', v => { q.health.cleared = !!v; }, 'Medical clearance'), '.');
  if (q.detail) add(text(q.detail, { 'aria-label': 'About', maxlength: 200 }, v => { q.detail = v; })); if (!q.drill) add(text(q.prefs.goal, { 'aria-label': 'Goal', maxlength: 200, placeholder: 'Add a goal, if there is one' }, v => keep(app, q, 'goal', v)));
  page(app, h('h1', q.drill ? `Fix \u201c${q.drill.result.gap_title}\u201d` : `${spec(q.id)[0]} for ${q.p.name}`), h('div.brief', bits), app.live || app.link ? null : h('p.warn', 'Gemini is not connected, so this cannot be written yet. Add GEMINI_API_KEY to this app\u2019s secrets.'), h('div.row', !app.live && app.link ? button('Connect Gemini to write it', 'go', () => connect(app, () => check(app, q), () => check(app, q))) : button('Write it', app.live ? 'go' : 'go faint', () => ask(app, q)), back(app, () => coach(app))));
}
async function ask(app, q) {
  if (app.live && !app.store.data.agreed18) return agree(app, () => ask(app, q)); const began = performance.now(), clock = h('p', 'Gemini is writing it.'), tick = setInterval(() => { if (!clock.isConnected) return clearInterval(tick); clock.textContent = `Gemini is writing it. ${Math.round((performance.now() - began) / 1000)} seconds.`; }, 1000);
  app.show('page', { nav: 'Coach' }, h('div.q', { role: 'status' }, h('h1.huge', 'One moment.'), clock, h('div.row', button('Cancel', 'text', () => check(app, q))))); const run = app.turn(), sent = profile(q);
  try {
    const { plan } = await app.request(q.drill ? 'drill' : 'plan', { ...(q.drill ? { match: q.drill.match, picks: q.drill.result.rows } : { feature: q.id, detail: q.detail }), profile: sent, ...q.set });
    const item = { id: uid(), player: q.p.id, title: plan.title, date: today(), plan, private: !!(sent.injuries || sent.allergies || sent.calories || (sent.diet && sent.diet !== app.catalogue.choices.diet[0])) }; app.store.data.plans.unshift(item); app.store.save(); app.asked.set(item.id, q);
    app.current(run) ? answer(app, item) : app.toast(`${plan.title} is ready. Open it from ${q.p.name} in Squad.`);
  } catch (e) { if (!app.current(run)) return; if (/doctor|physio|dietitian/.test(e.message)) return stopped(app, q, e.reasons || [e.message]); page(app, h('h1', 'That did not go through.'), h('div', { role: 'alert' }, (e.reasons || [e.message]).map(r => h('p', r))), h('div.row', button('Try again', 'go', () => ask(app, q)), button('Change something', 'text', () => check(app, q)))); }
}

// ---- the answer, one step at a time ----
const nice = k => { const t = k.replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1); };
const table = (row, skip) => h('dl.facts', Object.entries(row).filter(([k, v]) => !skip.includes(k) && v !== '' && v != null).map(([k, v]) => h('div', h('dt', nice(k)), h('dd', String(v)))));
const day = r => /^\d+$/.test(String(r.day)) ? `Day ${r.day}` : String(r.day);
function steps({ plan }) {
  const d = plan.data, list = d ? [{ title: plan.title, text: d.summary }, ...d.rows.map(r => ({ title: day(r), big: [r.focus, r.minutes != null && `${r.minutes} minutes`].filter(Boolean).join(', '), node: () => table(r, ['day', 'focus', 'minutes']) }))] : pieces(plan.text, plan.title).map(s => { const [, title, more] = /^(.+?)\s*\((.+)\)$/.exec(s.title) || [0, s.title]; return { title, big: more, text: s.body }; }); return [...list, { title: 'Before you use it', last: true }];
}
const plain = ({ plan }) => { const d = plan.data; return d ? [d.summary, ...d.rows.map(r => Object.entries(r).map(([k, v]) => `${nice(k)}: ${v}`).join('\n')), 'Safety notes', ...d.safety_notes.map(n => `- ${n}`)].join('\n\n') : plan.text; };
const download = item => { const url = URL.createObjectURL(new Blob([`${item.plan.title}\n\n${plain(item)}\n\nWritten by AI. An adult should check it.`], { type: 'text/plain' })); save(url, `coachbot-${item.plan.feature}.txt`); setTimeout(() => URL.revokeObjectURL(url), 1000); };
const checks = ({ plan, private: hidden }) => [plan.review.length ? [h('p.warn', 'Check these lines first.'), h('ul', plan.review.map(n => h('li', n)))] : null, plan.data?.safety_notes.length ? h('ul', plan.data.safety_notes.map(n => h('li', n))) : null, plan.allergies_checked && h('p', 'The allergy check only finds common food names. Read every label yourself.'), h('p', `Written by AI, so it can be wrong. An adult should check it. Stop if anything hurts.${hidden ? ' This plan uses health or food details, so it is not saved. Download it to keep it.' : ''}`)];

export function answer(app, item, i = 0) {
  const all = steps(item), s = all[i], { plan } = item, p = app.store.player(item.player), to = k => answer(app, item, k), q = app.asked.get(item.id), closed = () => q ? coach(app) : app.go('squad', { more: p });
  app.show('page', { nav: 'Coach', who: p, turn: d => { if (all[i + d]) to(i + d); } }, h('div.q', h('p.count', `${i ? plan.title : `For ${p?.name || 'your player'}`}, ${i + 1} of ${all.length}`), h('h1.huge', s.title), s.big && h('p.long', s.big), s.text && markdown(s.text), s.node?.(), s.last && h('div.prose', checks(item)), (s.last || i === 0) && plan.cautions.map(c => h('p.warn', c)), i === 0 && plan.review.length ? button(`Check ${plan.review.length === 1 ? 'one line' : `${plan.review.length} lines`} before you use this`, 'text warn', () => to(all.length - 1)) : null,
    h('div.row', button(s.last ? 'Done' : 'Next', 'go', () => s.last ? closed() : to(i + 1)), i > 0 && back(app, () => to(i - 1)), s.last && button('Download', 'text', () => download(item)), !s.last && button('See it all', 'text', () => whole(app, item, i)), q && (i === 0 || s.last) && button('Tune', 'text', () => tune(app, item, q, i)))));
}
function whole(app, item, i) {
  const { plan } = item; app.show('page', { nav: 'Coach' }, h('div.q.wholeplan', h('h1.huge', plan.title), h('p.count', shortDate(item.date)), plan.cautions.map(c => h('p.warn', c)), plan.data ? [h('p', plan.data.summary), plan.data.rows.map(r => h('section', h('h2', day(r)), h('p.long', [r.focus, r.minutes != null && `${r.minutes} minutes`].filter(Boolean).join(', ')), table(r, ['day', 'focus', 'minutes'])))] : markdown(plan.text), h('div.prose', checks(item)), h('div.row', button('Back to steps', 'go', () => answer(app, item, i)), button('Download', 'text', () => download(item)))));
}
function tune(app, item, q, i) { // the model settings, in the open
  const dial = (k, label, low, step, text) => { const out = h('b', q.set[k].toFixed(2)); return h('label.dial', h('span', label, h('small', text)), h('input', { type: 'range', min: low, max: 1, step, value: String(q.set[k]), 'aria-label': label, oninput: e => { q.set[k] = Number(e.target.value); out.textContent = q.set[k].toFixed(2); } }), out); };
  page(app, h('h1', 'Tune this answer'), dial('temperature', 'Temperature', 0, 0.05, 'Low is steady. High is more varied.'), dial('top_p', 'Top-p', 0.1, 0.05, 'Low keeps to the likeliest words.'), h('p.small', `${q.t.title} starts at ${q.t.temperature} and ${q.t.top_p}.`), h('div.row', button('Write it again', 'go', () => ask(app, q)), button('Change the details', 'text', () => check(app, q)), back(app, () => answer(app, item, i))));
}
