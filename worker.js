// CoachBot's Python rules, running in the background so the screens never freeze. The Gemini key is never sent here.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v0.29.5/full/pyodide.mjs';

const ready = (async () => {
  const [py, files] = await Promise.all([loadPyodide(), fetch(new URL('python.json?v=6b7ca5be4c', import.meta.url)).then(r => { if (!r.ok) throw Error(r.status); return r.json(); })]);
  for (const [name, text] of Object.entries(files)) py.FS.writeFile(name, text);
  return py.runPython('import sys; sys.path.insert(0, "."); from browser import work; work');
})();
ready.then(() => postMessage({ ready: true }), e => postMessage({ failed: String(e) }));
onmessage = async ({ data: { n, request, answers } }) => { try { postMessage({ n, out: (await ready)(request, answers) }); } catch (e) { postMessage({ n, error: String(e) }); } };
