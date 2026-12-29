// Small building blocks shared by every screen. Text is always added as text, never as HTML.
export function h(tag, props, ...kids) {
  const [name, ...classes] = tag.split('.'), n = document.createElement(name || 'div'); if (classes.length) n.className = classes.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'style') for (const [a, b] of Object.entries(v)) n.style.setProperty(a, b); else if (k in n && k !== 'list' && typeof v !== 'string') n[k] = v; else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.flat(9).filter(k => k != null && k !== false)); return n;
}
export const button = (label, kind, onclick, props) => h(`button.${kind || 'text'}`, { type: 'button', onclick, ...props }, label);

// A word in a sentence that can be changed
export function word(options, value, onchange, label) { return h('select.word', { 'aria-label': label, onchange: e => onchange(e.target.value) }, options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return h('option', { value: String(v), selected: String(v) === String(value) }, t); })); }
export const blank = props => h('input.blank', { type: 'text', autocomplete: 'off', ...props });
export const area = props => h('textarea.blank', { rows: 4, ...props });
// Five marks: filled where coach and player agreed
export const dots = rows => h('span.dots', { role: 'img', 'aria-label': `Agreed on ${rows.filter(r => r.same).length} of ${rows.length}` }, rows.map(r => h(r.same ? 'i.on' : 'i')));

let woven;
export function cloth() { // football-shirt fabric with soft folds, drawn once as a grey picture that darkens any kit colour
  if (woven) return woven; const N = 640, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), d = g.createImageData(N, N), H = new Float32Array((N + 1) ** 2);
  const R = Array.from({ length: 4096 }, (_, i) => { const x = Math.sin(i * 127.1 + 3) * 43758.5453; return x - Math.floor(x); }), n = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, e = y - j, u = f * f * (3 - 2 * f), v = e * e * (3 - 2 * e), r = (a, b) => R[(a & 63) + (b & 63) * 64]; return (r(i, j) * (1 - u) + r(i + 1, j) * u) * (1 - v) + (r(i, j + 1) * (1 - u) + r(i + 1, j + 1) * u) * v; };
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { const a = x / N, b = y / N, w = n(a * 3 + 5, b * 3) * 1.6, z = 2 * n(a * 4.4 + b * 2.4 + w, b * 1.4 + w * 0.6 + 9) - 1, r = 1.06 - Math.sqrt(z * z + 0.035); H[y * (N + 1) + x] = r * r * 15 + Math.sin(a * 21 + n(a * 4, b * 3 + 30) * 6) * 0.8; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * (N + 1) + x, knit = ((x + (y >> 1)) % 4 < 2 ? 4 : -4) + (y % 4 < 1 ? -6 : 0), v = 190 + (H[k + 1] - H[k]) * 210 + (H[k + N + 1] - H[k]) * 250 + knit, i = (y * N + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.max(84, Math.min(255, v)); d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return woven = `url(${c.toDataURL('image/jpeg', 0.9)})`;
}

export function markdown(text) { // just enough Markdown for a plan
  const out = h('div.prose'); let list = null, table = null;
  const inline = s => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map(p => p.startsWith('**') ? h('strong', p.slice(2, -2)) : p.startsWith('`') ? p.slice(1, -1) : p.replace(/(^|\s)[*_]([^*_]+)[*_](?=\W|$)/g, '$1$2'));
  for (const raw of String(text).split('\n')) {
    const line = raw.trimEnd(), row = /^\s*\|(.+)\|\s*$/.exec(line), item = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line), head = /^(#{1,6})\s+(.*)$/.exec(line);
    if (row) { if (/^[\s|:-]+$/.test(line)) continue; const cells = row[1].split('|').map(c => c.trim()); if (!table) { table = h('table'); out.append(h('div.scroll', table)); table.append(h('tr', cells.map(c => h('th', inline(c))))); } else table.append(h('tr', cells.map(c => h('td', inline(c))))); list = null; continue; } table = null;
    if (item) { const kind = item[2] ? 'ol' : 'ul'; if (!list || list.tagName.toLowerCase() !== kind) { list = h(kind, item[2] ? { start: Number(item[2]) } : null); out.append(list); } list.append(h(item[1].length > 1 ? 'li.deep' : 'li', inline(item[3]))); continue; }
    if (!line.trim()) continue; list = null; if (/^-{3,}$/.test(line.trim())) continue;
    out.append(head ? h(head[1].length < 3 ? 'h3' : 'h4', inline(head[2])) : h('p', inline(line)));
  }
  return out;
}

export const day = d => new Date(`${d}T12:00:00`);
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
export const until = d => Math.round((day(d) - day(today())) / 864e5);
export const shortDate = d => day(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const away = d => { const n = until(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 ? `In ${n} days` : n === -1 ? 'Yesterday' : `${-n} days ago`; };
export const uid = () => crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
// "today", "tomorrow", "on Monday" or "on 5 January"
export const when = d => { const n = until(d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `on ${day(d).toLocaleDateString('en-GB', n > 1 && n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`; };
export const save = (href, download) => h('a', { href, download }).click();

// A long answer becomes one step per screen, split at the heading level that gives the most natural pieces
export function pieces(text, title) {
  const lines = String(text).replace(/^\s*\*\*([^*]{2,70})\*\*:?\s*$/gm, '### $1').split('\n'), level = l => /^(#{1,6})\s+\S/.exec(l)?.[1].length || 0, found = lines.map(level).filter(Boolean);
  const cut = [1, 2, 3, 4].find(n => found.filter(x => x <= n).length > 2) || 0, out = [{ title, body: [] }];
  for (const l of lines) { const n = level(l); if (cut && n && n <= cut) out.push({ title: l.replace(/^#+\s+/, '').replace(/[*_:]+$|^[*_]+/g, '').trim(), body: [] }); else out.at(-1).body.push(l); }
  const kept = []; let above = ''; // a heading with nothing under it names the piece that follows
  for (const s of out) { const body = s.body.join('\n').trim(); if (body) { kept.push({ title: above ? `${above}: ${s.title}` : s.title, body }); above = ''; } else if (s !== out[0]) above = s.title; }
  return kept;
}
