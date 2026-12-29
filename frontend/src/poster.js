// One picture of the whole rehearsal, to save or send
import { h } from './ui.js';
import { drawPitch } from './pitch.js';
import { COLOURS } from './palette.js';
import { fabric } from './store.js';

export function poster(app, { match: m, result: r, player, fixture, sample }) {
  const c = h('canvas'), g = c.getContext('2d'), [base, ink] = fabric(app.store.kit), who = player?.name || 'Player'; c.width = 1080; c.height = 1440;
  const say = (t, x, y, size, w = 500, max = 960, stretch = 'normal') => { g.fillStyle = ink; g.fontStretch = stretch; g.font = `${w} ${size}px Archivo, Arial, sans-serif`; g.fillText(t, x, y, max); };
  g.fillStyle = base; g.fillRect(0, 0, 1080, 1440); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, 0, 1080, 1440); say(String(r.same), 56, 300, 330, 800, 400, 'condensed'); const w = g.measureText(String(r.same)).width; say(`of ${r.total}`, 80 + w, 300, 84, 700); say(`${who} and the coach`, 80 + w, 138, 46, 700, 920 - w); say(sample ? 'Sample match' : `${app.store.data.club.name} v ${fixture?.opponent || 'Opponent'}`, 80 + w, 192, 34, 500, 920 - w);
  const { X, Y } = drawPitch(g, 60, 360, 8.6, { a: '#2f6b47', b: '#2b6442', line: 'rgba(255,255,255,.65)' });
  r.rows.forEach((p, i) => { const s = m.scenes[i], a = s.hero, same = p.coach === p.player;
    for (const [k, id, side] of [['coach', p.coach, -1], ['player', p.player, 1]]) { const b = s.options.find(o => o.id === id)?.at; if (!b) continue; const o = same ? side * 5 : 0; g.strokeStyle = g.fillStyle = COLOURS[k]; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(X(a[0]) + o, Y(a[1]) + o); g.lineTo(X(b[0]) + o, Y(b[1]) + o); g.stroke(); g.beginPath(); g.arc(X(b[0]) + o, Y(b[1]) + o, 10, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(a[0]), Y(a[1]), 17, 0, 7); g.fill(); g.fillStyle = '#101514'; g.font = '700 22px Archivo, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(String(i + 1), X(a[0]), Y(a[1]) + 8); g.textAlign = 'left'; });
  r.rows.forEach((p, i) => { const s = m.scenes[i], y = 400 + i * 178, name = id => s.options.find(o => o.id === id)?.label || 'No answer in time'; say(`${i + 1}. ${s.title}`, 690, y, 29, 700, 340); [['coach', p.coach, 'You'], ['player', p.player, who]].forEach(([k, id, t], n) => { g.fillStyle = '#101514'; g.beginPath(); g.arc(700, y + 34 + n * 40, 12, 0, 7); g.fill(); g.fillStyle = COLOURS[k]; g.beginPath(); g.arc(700, y + 34 + n * 40, 9, 0, 7); g.fill(); say(`${t}: ${name(id)}`, 724, y + 43 + n * 40, 25, 500, 306); }); });
  say(r.agreed_on_all ? 'Same idea, every time.' : `Work on next: ${r.gap_title}`, 60, 1346, 38, 700, 780); g.textAlign = 'right'; say('CoachBot', 1024, 1392, 30, 700, 300); g.textAlign = 'left'; return c.toDataURL('image/png');
}
