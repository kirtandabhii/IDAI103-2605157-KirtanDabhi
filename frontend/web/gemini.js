// Talks to Gemini from the visitor's browser with the visitor's own key. The same tries and waits as gemini_client.py.
const HOST = 'https://generativelanguage.googleapis.com/v1beta/models/', TRIES = 3, LIMIT = 18000;
const pause = ms => new Promise(r => setTimeout(r, ms));

// One answer: { text, reason }, or { code } or { offline } when it did not work. Never throws.
export async function askGemini(key, { model, prompt, system, schema, temperature, top_p, max_tokens }, wait = 2000) {
  const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], ...(system && { systemInstruction: { parts: [{ text: system }] } }),
    generationConfig: { temperature, topP: top_p, maxOutputTokens: max_tokens, ...(schema && { responseMimeType: 'application/json', responseJsonSchema: schema }) } });
  let out;
  for (let n = 0; n < TRIES; n++) {
    let stalled = false;
    try {
      const r = await fetch(`${HOST}${model}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body, signal: AbortSignal.timeout(LIMIT), referrerPolicy: 'no-referrer' });
      if (r.ok) { const first = (await r.json()).candidates?.[0]; return first ? { text: (first.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''), reason: first.finishReason } : { empty: true }; }
      out = { code: r.status }; stalled = r.status === 504; if (r.status !== 429 && r.status < 500) return out;
    } catch (e) { stalled = e.name === 'TimeoutError'; out = stalled ? { code: 504 } : { offline: true }; }
    if (n < TRIES - 1 && !stalled) await pause(wait * 2 ** n); // a stalled request has waited long enough already
  }
  return out;
}

// Does this key work? Asks only for the model's description, which uses none of the visitor's allowance.
export async function tryKey(key, model) {
  try {
    const r = await fetch(HOST + model, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(LIMIT), referrerPolicy: 'no-referrer' });
    return r.ok ? '' : r.status === 429 ? 'This key has reached its limit for now. Wait a minute and try again.' : r.status >= 500 ? 'Gemini is having trouble right now. Try again shortly.' : 'Google did not accept that key. Copy it again from Google AI Studio.';
  } catch { return 'Could not reach Google. Check the internet connection and try again.'; }
}
