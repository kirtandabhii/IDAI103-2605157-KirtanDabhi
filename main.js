// The github.io version. It opens the same screens as the Streamlit app, but Python runs in the browser and the visitor brings their own key.
import start from './app.js?v=6b7ca5be4c';
import { askGemini, tryKey } from './gemini.js?v=6b7ca5be4c';

const root = document.querySelector('#coachbot'), SLOT = 'coachbot.gemini-key', MODEL = 'gemini-3.1-flash-lite';
let key = ''; try { key = sessionStorage.getItem(SLOT) || ''; } catch { /* private window: the key lasts until the page is closed */ }
const store = value => { key = value; try { value ? sessionStorage.setItem(SLOT, value) : sessionStorage.removeItem(SLOT); } catch { /* as above */ } };

// ---- Python, loaded only when something needs it ----
let python, count = 0; const jobs = new Map();
function warm() {
  if (python) return python; const worker = new Worker(new URL('worker.js?v=6b7ca5be4c', import.meta.url), { type: 'module' });
  return python = new Promise((done, fail) => {
    const stop = why => { python = null; worker.terminate(); fail(Error(why)); for (const j of jobs.values()) j.fail(Error(why)); jobs.clear(); }; worker.onerror = e => stop(e.message);
    worker.onmessage = ({ data: d }) => { if (d.ready) return done(worker); if (d.failed) return stop(d.failed); const j = jobs.get(d.n); jobs.delete(d.n); d.error ? j?.fail(Error(d.error)) : j?.done(JSON.parse(d.out)); };
  });
}
async function work(request, answers) { const worker = await warm(), n = ++count; return new Promise((done, fail) => { jobs.set(n, { done, fail }); worker.postMessage({ n, request: JSON.stringify(request), answers: JSON.stringify(answers) }); }); }

async function answer(request) {
  const refuse = why => ({ id: request.id, ok: false, reasons: [why] }), answers = [];
  try {
    for (;;) {
      const { reply, needs } = await work(request, answers); if (reply) return reply;
      if (!key) return refuse('Gemini is not connected yet. Tap the club\u2019s name to connect it.');
      answers.push(await askGemini(key, needs));
    }
  } catch (e) { console.warn('CoachBot could not finish a request:', e.message); return refuse('This part of CoachBot could not load. Check the internet connection and try again.'); }
}

// ---- the screens ----
const connect = { warm: () => warm().catch(() => {}), async use(value) { const wrong = await tryKey(value, MODEL); if (!wrong) { store(value); show(); } return wrong; }, forget() { store(''); show(); } };
let catalogue, reply; const show = () => start({ parentElement: root, data: { catalogue, reply, live: !!key, connect }, setTriggerValue: async (_, request) => { reply = await answer(request); show(); } });
fetch(new URL('catalogue.json?v=6b7ca5be4c', import.meta.url)).then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(c => { catalogue = c; show(); }).catch(() => { root.querySelector('.boot').textContent = 'CoachBot could not load. Refresh the page to try again.'; });
