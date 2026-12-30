// The club: its name and shirt, the agreement, what is stored, and starting again.
import { h, button } from './ui.js';
import { PALETTE, makeKit } from './store.js';
import { opening } from './match.js';

export const problem = (title, e) => h('div', { role: 'alert' }, h('h1', title), (e.reasons || [e.message]).map(r => h('p', r)));
const ADULT = 'I am 18 or over, and I coach, teach or look after these players.';
const tick = () => h('input', { type: 'checkbox' });

// Asked once, before anything is sent to Google
export function agree(app, then, back = () => opening(app)) {
  const box = tick(), note = h('p.warn', { role: 'alert' });
  app.show('page', { nav: null }, h('div.q', h('h1', 'Before Gemini writes anything'), h('p.body', 'What you type about the match or the player goes to Google Gemini. On its free tier, Google may use and review it. Leave out full names and medical records.'), h('label.tick', box, h('span', ADULT)), note, h('div.row', button('Continue', 'go', () => { if (!box.checked) { note.textContent = 'Tick the box to continue.'; return; } app.store.data.agreed18 = new Date().toISOString(); app.store.save(); then(); }), button('Not now', 'text', back))));
}

// The github.io version has no server to keep a key on, so visitors bring their own. It is checked with Google, then kept until the tab closes.
export function connect(app, then, back) {
  const key = h('input', { type: 'password', class: 'blank huge key', 'aria-label': 'Gemini API key', placeholder: 'Paste your key', autocomplete: 'off', spellcheck: 'false' }), note = h('p.warn', { role: 'alert' }), use = button('Connect', 'go', async () => {
    const value = key.value.trim(); if (!value) { note.textContent = 'Paste your key first.'; return key.focus(); } const run = app.turn(); use.disabled = true; note.textContent = 'Checking it with Google.';
    const wrong = await app.link.use(value); if (!app.current(run)) return; use.disabled = false; if (wrong) { note.textContent = wrong; return key.focus(); } then(); });
  key.addEventListener('keydown', e => { if (e.key === 'Enter') use.click(); }); app.link.warm();
  app.show('page', { nav: null }, h('div.q', h('h1', 'Connect Gemini'), h('p.body', 'Building your own opponents and writing plans needs a Gemini key. You can make one in ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener noreferrer' }, 'Google AI Studio'), '.'), key, h('p.small', 'It stays in this tab, goes only to Google, and is forgotten when you close the tab.'), note, h('div.row', use, button('Not now', 'text', back)))); key.focus();
}

// Name and colours, chosen on the shirt itself
function dress(app, kit, draw) {
  const row = h('div.colours', { role: 'radiogroup', 'aria-label': 'Shirt colour' }), cut = h('div.cuts', { role: 'radiogroup', 'aria-label': 'Shirt pattern' });
  const paint = () => { row.replaceChildren(...PALETTE.map(([n, c]) => h('button.swatch', { type: 'button', role: 'radio', 'aria-checked': String(kit.name === n), 'aria-label': n, title: n, style: { background: c }, onclick: () => { kit.name = n; paint(); draw(); } }))); cut.replaceChildren(...['Plain', 'Stripes', 'Hoops', 'Sash'].map(t => h('button.text', { type: 'button', role: 'radio', 'aria-checked': String(kit.pattern === t.toLowerCase()), onclick: () => { kit.pattern = t.toLowerCase(); paint(); draw(); } }, t))); app.paint(makeKit(kit.name, kit.pattern)); }; paint(); return h('div.dress', row, cut);
}
const nameTag = value => h('input.name', { type: 'text', maxlength: 24, value, placeholder: 'Club name', 'aria-label': 'Club name', autocomplete: 'off' });

export function club(app) {
  const { store } = app, { club: c, demo } = store.data, kit = { name: c.kit.name, pattern: c.kit.pattern }, name = nameTag(c.name), keep = () => { c.kit = makeKit(kit.name, kit.pattern); store.save(); }; name.addEventListener('change', () => { if (name.value.trim()) { c.name = name.value.trim(); store.save(); } else name.value = c.name; });
  app.show('edit club', { nav: '', cloth: true }, h('div.back', name, dress(app, kit, keep), h('div.about', app.link ? h('div.row', h('p', `Gemini is ${app.live ? '' : 'not '}connected.`), app.live ? button('Forget my key', 'text', () => { app.link.forget(); club(app); }) : button('Connect it', 'text', () => connect(app, () => club(app), () => club(app)))) : h('p', `Gemini is ${app.live ? 'connected' : 'not connected. Add GEMINI_API_KEY to this app\u2019s secrets'}.`), h('div.row', button('Done', 'go', () => opening(app)), button('Privacy', 'text', () => privacy(app)), demo ? button('Start my own club', 'text', () => begin(app)) : button('Delete everything', 'text', () => app.confirm('Delete everything?', 'Your squad, matches, rehearsals and plans are removed from this browser. This cannot be undone.', 'Delete', () => { store.clear(); app.first(); }))))));
}
function begin(app) {
  const kit = { name: 'Blue', pattern: 'plain' }, name = nameTag(''), box = tick(), note = h('p.warn', { role: 'alert' });
  const go = () => { if (!name.value.trim()) { note.textContent = 'Write your club\u2019s name on the shirt.'; return name.focus(); } if (!box.checked) { note.textContent = 'Tick the box to continue.'; return box.focus(); } app.store.clear(); app.pick = {}; app.store.data.club = { name: name.value.trim(), kit: makeKit(kit.name, kit.pattern) }; app.store.data.agreed18 = new Date().toISOString(); app.store.save(); app.paint(); app.canvas().then(() => opening(app)); };
  app.show('edit club', { nav: null, cloth: true }, h('div.back', name, dress(app, kit, () => {}), h('div.about', h('label.tick', box, h('span', ADULT)), h('p.small', 'Saved in this browser only. This replaces the example club.'), note, h('div.row', button('Start', 'go', go), button('Back', 'text', () => { app.paint(); club(app); }))))); name.focus();
}
function privacy(app) {
  app.show('page', { nav: '' }, h('div.q', h('h1', 'What is kept, and what is sent'), h('p.body', 'Your squad, matches and rehearsals stay in this browser. Injuries, allergies and diet are never saved.'), h('p.body', 'When you ask for a match or a plan, what you typed goes to Google Gemini. On its free tier, Google may use and review it. The sample match sends nothing to Google.'), app.link && h('p.body', 'Your Gemini key stays in this tab and goes only to Google. CoachBot has no server that could see it.'), h('p.body', 'CoachBot is for coaches, teachers and parents aged 18 or over. It is not a medical service.'), h('div.row', button('Back', 'go', () => club(app)))));
}
