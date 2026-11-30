'use strict';
/*
 * Funkia – die eingebaute KI von Volt.
 *
 * Läuft komplett auf deinem PC (llama.cpp über node-llama-cpp, mit Grafikkarte über Vulkan,
 * sonst auf dem Prozessor). Kein Konto, kein API-Schlüssel, nichts verlässt den PC.
 * Ein einziges Modell (Qwen3.5-2B, Apache-2.0) für alle Modi – die Modi sind nur
 * verschiedene Anweisungen an dasselbe Modell.
 *
 * Das Modell (ca. 1,3 GB) wird einmalig beim ersten Start von Funkia geladen und mit
 * einer festen SHA-256-Prüfsumme geprüft. Es steckt absichtlich nicht im Setup – sonst
 * müsste jedes Volt-Update 1,3 GB mitschleppen.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');

const MODEL = {
  name: 'Qwen3.5-2B (Q4_K_M)',
  file: 'Qwen3.5-2B-Q4_K_M.gguf',
  url: 'https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf',
  sha256: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
  size: 1280835840,
  license: 'Apache-2.0 (Qwen-Team, Alibaba Cloud)'
};

const BASE = 'Du bist Funkia, die eingebaute KI im Browser Volt (von Elektron). ' +
  'Antworte in der Sprache des Nutzers (meistens Deutsch) und komm direkt zur Sache – stell dich nicht vor. ' +
  'Erfinde keine Fakten – wenn du dir bei Zahlen oder Fakten nicht sicher bist, sag das.';
const MODES = {
  profi: { name: 'Profi', prompt: 'Antworte sachlich, präzise und gut strukturiert, wie ein Experte.' },
  witzig: { name: 'Witzig', prompt: 'Antworte locker, frech und mit Humor, aber trotzdem richtig.' },
  kreativ: { name: 'Kreativ', prompt: 'Sei kreativ und fantasievoll: Ideen, Geschichten, Namen, Texte.' },
  uebersetzer: { name: 'Übersetzer', prompt: 'Du bist Übersetzer. Übersetze den Text des Nutzers. Gib nur die Übersetzung aus, ohne Erklärung.' },
  coder: { name: 'Coder', prompt: 'Du bist ein erfahrener Programmierer. Gib funktionierenden Code in Markdown-Codeblöcken und erkläre kurz.' },
  lehrer: { name: 'Lehrer', prompt: 'Erkläre wie ein geduldiger Lehrer: einfach, Schritt für Schritt, mit Beispielen.' },
  denker: { name: 'Denker', prompt: 'Denk gründlich nach, bevor du antwortest, und prüfe deine Antwort.', think: 1024 }
};

let dir = '';
let langName = () => 'Deutsch';
let onChange = () => {};
let state = { status: 'missing', percent: 0, error: '', gpu: '' };
let llama = null, model = null, context = null;
let loading = null;
let downloadAbort = null;
const sessions = new Map(); // Gesprächs-ID → { session, sequence, mode }
let idleTimer = null;
let running = null; // AbortController der laufenden Antwort

function init(opts) {
  dir = path.join(opts.dataDir, 'funkia');
  onChange = opts.onChange || onChange;
  if (opts.langName) langName = opts.langName;
  state.status = fs.existsSync(modelPath()) ? 'installed' : 'missing';
}
function modelPath() { return process.env.ELEKTRON_FUNKIA_MODEL || path.join(dir, MODEL.file); }
function set(p) { state = { ...state, ...p }; onChange(status()); }
function status() { return { ...state, model: MODEL.name, license: MODEL.license, modes: Object.entries(MODES).map(([id, m]) => ({ id, name: m.name })) }; }

// ------------------------------------------------------------------ Herunterladen (mit Fortsetzen)
async function download() {
  if (state.status === 'downloading') return;
  if (fs.existsSync(modelPath())) { set({ status: 'installed' }); return; }
  fs.mkdirSync(dir, { recursive: true });
  const part = modelPath() + '.part';
  let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  downloadAbort = new AbortController();
  set({ status: 'downloading', percent: 0, error: '' });
  try {
    const r = await fetch(MODEL.url, { redirect: 'follow', signal: downloadAbort.signal, headers: have ? { Range: `bytes=${have}-` } : {} });
    if (r.status === 200 && have) have = 0; // Server kann nicht fortsetzen → neu
    else if (!r.ok && r.status !== 206) throw new Error('Download fehlgeschlagen (' + r.status + ')');
    const total = have + Number(r.headers.get('content-length') || 0);
    const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
    let got = have, lastPush = 0;
    for await (const chunk of Readable.fromWeb(r.body)) {
      if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
      got += chunk.length;
      if (Date.now() - lastPush > 400) { lastPush = Date.now(); set({ percent: total ? Math.floor(got / total * 100) : 0, got, total }); }
    }
    await new Promise((res, rej) => out.end(err => err ? rej(err) : res()));
    set({ status: 'checking', percent: 100 });
    const hash = await sha256(part);
    if (hash !== MODEL.sha256) {
      fs.rmSync(part, { force: true });
      throw new Error('Prüfsumme falsch – Download beschädigt oder verändert, bitte nochmal');
    }
    fs.renameSync(part, modelPath());
    set({ status: 'installed', percent: 100 });
  } catch (e) {
    set({ status: 'missing', error: e.name === 'AbortError' ? '' : String(e.message || e).slice(0, 200) });
  } finally { downloadAbort = null; }
}
function cancelDownload() { if (downloadAbort) downloadAbort.abort(); }
function sha256(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

// ------------------------------------------------------------------ Laden / Entladen
async function ensureLoaded() {
  if (context) { touch(); return; }
  if (loading) return loading;
  if (!fs.existsSync(modelPath())) throw new Error('Funkia ist noch nicht eingerichtet');
  loading = (async () => {
    set({ status: 'loading', error: '' });
    try {
      const { getLlama } = await import('node-llama-cpp');
      if (!llama) llama = await getLlama({ gpu: process.env.ELEKTRON_TEST ? false : 'auto', build: 'never', logLevel: 'error' });
      model = await llama.loadModel({ modelPath: modelPath() });
      context = await model.createContext({ contextSize: { max: 8192 }, sequences: 4 });
      set({ status: 'ready', gpu: llama.gpu || 'cpu' });
      touch();
    } catch (e) {
      await unload();
      set({ status: 'installed', error: 'Funkia konnte nicht starten: ' + String(e.message || e).slice(0, 160) });
      throw e;
    } finally { loading = null; }
  })();
  return loading;
}
function touch() {
  clearTimeout(idleTimer);
  // Nach 10 Minuten ohne Frage den Arbeitsspeicher wieder freigeben
  idleTimer = setTimeout(() => unload(), 10 * 60000);
  if (idleTimer.unref) idleTimer.unref();
}
async function unload() {
  clearTimeout(idleTimer);
  if (running) running.abort();
  for (const s of sessions.values()) { try { s.sequence.dispose(); } catch {} }
  sessions.clear();
  try { if (context) await context.dispose(); } catch {}
  try { if (model) await model.dispose(); } catch {}
  context = null; model = null;
  if (state.status === 'ready' || state.status === 'loading') set({ status: fs.existsSync(modelPath()) ? 'installed' : 'missing' });
}

// ------------------------------------------------------------------ Fragen
async function ask(convId, mode, text, onChunk) {
  const m = MODES[mode] ? mode : 'profi';
  text = String(text || '').slice(0, 12000).trim();
  if (!text) return '';
  await ensureLoaded();
  if (running) running.abort();
  let s = sessions.get(convId);
  if (s && s.mode !== m) { try { s.sequence.dispose(); } catch {} sessions.delete(convId); s = null; }
  if (!s) {
    if (sessions.size >= 3) { const [k, old] = sessions.entries().next().value; try { old.sequence.dispose(); } catch {} sessions.delete(k); }
    const { LlamaChatSession } = await import('node-llama-cpp');
    const sequence = context.getSequence();
    const lang = langName();
    const langRule = m === 'uebersetzer'
      ? `Zielsprache ist ${lang}; ist der Text schon auf ${lang}, übersetze ins Englische.`
      : `Antworte auf ${lang}, außer der Nutzer schreibt eindeutig in einer anderen Sprache.`;
    s = { sequence, mode: m, session: new LlamaChatSession({ contextSequence: sequence, systemPrompt: BASE + ' ' + MODES[m].prompt + ' ' + langRule }) };
    sessions.set(convId, s);
  }
  const ctrl = new AbortController();
  running = ctrl;
  touch();
  const think = MODES[m].think || 0;
  let collected = '';
  try {
    const answer = await s.session.prompt(text, {
      signal: ctrl.signal,
      stopOnAbortSignal: true,
      maxTokens: 2048 + think,
      temperature: m === 'kreativ' || m === 'witzig' ? 0.9 : m === 'uebersetzer' || m === 'coder' ? 0.2 : 0.6,
      budgets: { thoughtTokens: think },
      onResponseChunk: (c) => {
        if (!c || !c.text) return;
        const thought = c.type === 'segment' && c.segmentType === 'thought';
        if (thought && !think) return; // leere Denk-Blöcke der anderen Modi nicht anzeigen
        if (!thought) collected += c.text;
        onChunk({ text: c.text, thought });
      }
    });
    return answer;
  } catch (e) {
    if (ctrl.signal.aborted) return collected; // gestoppt: bisherige Antwort behalten
    throw e;
  } finally { if (running === ctrl) running = null; touch(); }
}
function stop() { if (running) running.abort(); }
function forget(convId) {
  const s = sessions.get(convId);
  if (s) { try { s.sequence.dispose(); } catch {} sessions.delete(convId); }
}
async function remove() {
  await unload();
  cancelDownload();
  for (const f of [modelPath(), modelPath() + '.part']) { try { fs.rmSync(f, { force: true }); } catch {} }
  set({ status: 'missing', percent: 0 });
}

module.exports = { init, status, download, cancelDownload, ensureLoaded, unload, ask, stop, forget, remove, MODES, MODEL };
