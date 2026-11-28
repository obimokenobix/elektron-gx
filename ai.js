'use strict';
/*
 * Volt – KI-Übersicht für HyperSearch X (wie „AI Overview“ bei Google).
 *
 * Jeder Nutzer trägt seinen eigenen API-Schlüssel ein (Anthropic oder OpenAI). Volt schickt
 * die Suchanfrage und die gefundenen Wikipedia-Ausschnitte an das gewählte Modell und zeigt
 * die Antwort Wort für Wort (Streaming) oben auf der Suchseite an.
 * Der Schlüssel bleibt auf dem PC (verschlüsselt mit Windows, siehe main.js).
 */

const PROVIDERS = {
  anthropic: { name: 'Claude', company: 'Anthropic', model: 'claude-haiku-5-5', url: 'https://api.anthropic.com/v1/messages' },
  openai: { name: 'ChatGPT', company: 'OpenAI', model: 'gpt-6-luna', url: 'https://api.openai.com/v1/chat/completions' }
};

const MAX_TOKENS = 600;

/** Anbieter am Schlüssel erkennen: sk-ant-… → Anthropic, sk-… → OpenAI */
function providerFromKey(key) {
  const k = String(key || '').trim();
  if (/^sk-ant-/i.test(k)) return 'anthropic';
  if (/^sk-/i.test(k)) return 'openai';
  return null;
}

function validKey(key) {
  const k = String(key || '').trim();
  return k.length >= 20 && k.length <= 400 && /^[A-Za-z0-9_\-.]+$/.test(k);
}

/** Anweisung und Nachricht für das Modell bauen */
function buildPrompt(query, sources, langName) {
  const list = (sources || []).slice(0, 6).map((s, i) =>
    `[${i + 1}] ${String(s.title || '').slice(0, 200)}\n${String(s.text || '').slice(0, 1500)}`).join('\n\n');
  const system = [
    'Du bist die KI-Übersicht der Suchmaschine HyperSearch X im Browser Volt.',
    `Antworte immer auf ${langName}.`,
    'Antworte genau in diesem Format, wie eine Lexikon-Karte:',
    'Zeile 1: "TITEL: " und das Thema in 1 bis 4 Wörtern.',
    'Zeile 2: "UNTERTITEL: " und eine kurze Einordnung in höchstens 6 Wörtern (z. B. „kleineres Wasserfahrzeug“).',
    'Danach eine Leerzeile und ein einziger Absatz mit 2 bis 3 kurzen, sachlichen Sätzen, der die Suchanfrage beantwortet.',
    'Keine Stichpunkte, keine Quellenangaben wie [1], keine Links.',
    'Stütze dich auf die Quellen. Wenn sie nicht reichen, antworte mit allgemeinem Wissen.',
    'Erfinde nichts. Bei Gesundheit, Recht oder Geld: kurz auf Fachleute verweisen.',
    'Kein Markdown, keine Einleitung wie „Gerne“.'
  ].join(' ');
  const user = `Suchanfrage: ${String(query).slice(0, 500)}\n\n${list ? 'Quellen:\n' + list : 'Keine Quellen gefunden.'}`;
  return { system, user };
}

function requestFor(provider, key, system, user) {
  const p = PROVIDERS[provider];
  if (!p) throw new Error('Unbekannter Anbieter');
  if (provider === 'anthropic') {
    return {
      url: p.url,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: p.model, max_tokens: MAX_TOKENS, stream: true, system, messages: [{ role: 'user', content: user }] })
      }
    };
  }
  return {
    url: p.url,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: p.model, max_completion_tokens: MAX_TOKENS, stream: true,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }] })
    }
  };
}

/** Verständliche Fehlermeldung zu einer HTTP-Antwort */
function errorText(status, body) {
  const b = String(body || '').toLowerCase();
  if (status === 401 || status === 403) return 'Der API-Schlüssel ist ungültig oder hat keinen Zugriff.';
  if (status === 402 || b.includes('credit') || b.includes('insufficient_quota') || b.includes('billing')) return 'Das Guthaben deines API-Kontos ist aufgebraucht.';
  if (status === 429) return 'Zu viele Anfragen – kurz warten und nochmal versuchen.';
  if (status === 404 || b.includes('model')) return 'Das KI-Modell ist gerade nicht verfügbar.';
  if (status >= 500) return 'Der KI-Dienst ist gerade überlastet.';
  return `Die KI hat nicht geantwortet (Fehler ${status}).`;
}

/** Text-Stückchen aus einem SSE-Ereignis holen */
function chunkFrom(provider, data) {
  if (!data || data === '[DONE]') return '';
  let j;
  try { j = JSON.parse(data); } catch { return ''; }
  if (provider === 'anthropic') {
    if (j.type === 'error') throw new Error((j.error && j.error.message) || 'Fehler der KI');
    return j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta' ? String(j.delta.text || '') : '';
  }
  if (j.error) throw new Error(j.error.message || 'Fehler der KI');
  const c = j.choices && j.choices[0];
  return c && c.delta && typeof c.delta.content === 'string' ? c.delta.content : '';
}

/**
 * Fragt die KI und ruft onText für jedes Stückchen auf.
 * fetchImpl: fetch-kompatible Funktion (in Volt net.fetch).
 */
async function overview({ provider, key, query, sources, langName, fetchImpl, signal, onText }) {
  const { system, user } = buildPrompt(query, sources, langName || 'Deutsch');
  const { url, init } = requestFor(provider, key, system, user);
  const res = await fetchImpl(url, { ...init, signal });
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch {}
    throw new Error(errorText(res.status, body));
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let cut;
    while ((cut = buf.search(/\r?\n\r?\n/)) >= 0) {
      const event = buf.slice(0, cut);
      buf = buf.slice(cut).replace(/^\r?\n\r?\n/, '');
      const data = event.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
      const t = chunkFrom(provider, data);
      if (t) { full += t; onText(t); }
    }
  }
  return full;
}

module.exports = { PROVIDERS, providerFromKey, validKey, buildPrompt, requestFor, chunkFrom, errorText, overview };
