'use strict';
/*
 * Volt – Passwort-Manager.
 *
 * Passwörter werden mit der Windows-Verschlüsselung (DPAPI über Electrons safeStorage)
 * verschlüsselt im Benutzerordner gespeichert. Nur dein Windows-Konto auf diesem PC kann
 * sie entschlüsseln. Ohne verfügbare Verschlüsselung speichert Volt gar nichts – niemals
 * im Klartext.
 *
 * Gespeichert wird pro Ursprung (z. B. https://www.example.com). Ausgefüllt wird nur
 * auf genau diesem Ursprung, im Hauptfenster der Seite und erst, wenn du ein Feld anklickst.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let file = null;
let safe = null;            // Electron safeStorage (oder ein Ersatz für Tests)
let entries = [];           // { id, origin, username, password, created, used }
let never = [];             // Ursprünge, für die nie gefragt werden soll
let removed = [];           // gelöschte Einträge für Volt Sync: { origin, username, at }
let loaded = false;

function init(dir, safeStorage) {
  file = path.join(dir, 'passwoerter.dat');
  safe = safeStorage;
  usable = null;
  load();
}

let usable = null; // einmal festgestellt reicht – wird bei jedem Seitenrahmen gebraucht
function available() {
  if (usable) return true;
  try { usable = !!(safe && safe.isEncryptionAvailable()); } catch { usable = false; }
  return usable;
}

function load() {
  loaded = true;
  entries = []; never = []; removed = [];
  if (!fs.existsSync(file)) return;
  try {
    const raw = fs.readFileSync(file);
    const json = JSON.parse(safe.decryptString(raw));
    if (Array.isArray(json.entries)) entries = json.entries.filter(e => e && e.origin && typeof e.password === 'string');
    if (Array.isArray(json.never)) never = json.never.filter(s => typeof s === 'string');
    if (Array.isArray(json.removed)) removed = json.removed.filter(r => r && r.origin);
  } catch (e) {
    // Datei nicht lesbar (z. B. anderes Windows-Konto) – nicht überschreiben, Sicherung anlegen
    try { fs.copyFileSync(file, file + '.nicht-lesbar-' + Date.now()); } catch {}
    console.warn('Passwörter konnten nicht gelesen werden:', e.message);
  }
}

function persist() {
  if (!available()) throw new Error('Verschlüsselung nicht verfügbar');
  const data = safe.encryptString(JSON.stringify({ v: 1, entries, never, removed }));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

/** Ursprung einer Adresse – nur https (und http für localhost). Sonst null. */
function originOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') return u.origin;
    if (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) return u.origin;
  } catch {}
  return null;
}

function clean(s, max) { return String(s == null ? '' : s).slice(0, max); }

/** Passwörter für einen Ursprung, zuletzt benutzte zuerst. */
function forOrigin(origin) {
  return entries.filter(e => e.origin === origin).sort((a, b) => (b.used || 0) - (a.used || 0));
}

/** Prüft, ob nach dem Speichern gefragt werden soll: 'neu', 'aendern' oder null. */
function shouldOffer(origin, username, password) {
  if (!origin || !password || never.includes(origin)) return null;
  const same = entries.find(e => e.origin === origin && e.username === username);
  if (!same) return 'neu';
  return same.password === password ? null : 'aendern';
}

function save(origin, username, password) {
  origin = originOf(origin);
  if (!origin) throw new Error('Nur für https-Seiten');
  username = clean(username, 300); password = clean(password, 1000);
  if (!password) throw new Error('Kein Passwort');
  const now = Date.now();
  const same = entries.find(e => e.origin === origin && e.username === username);
  if (same) { same.password = password; same.used = now; same.changed = now; }
  else entries.push({ id: crypto.randomBytes(8).toString("hex"), origin, username, password, created: now, changed: now, used: now });
  persist();
  return true;
}

function markUsed(id) {
  const e = entries.find(x => x.id === id);
  if (e) { e.used = Date.now(); try { persist(); } catch {} }
}

function neverFor(origin) {
  origin = originOf(origin);
  if (origin && !never.includes(origin)) { never.push(origin); persist(); }
}

function remove(id) {
  const n = entries.length;
  const gone = entries.find(e => e.id === id);
  if (gone) removed = removed.filter(r => !(r.origin === gone.origin && r.username === gone.username))
    .concat({ origin: gone.origin, username: gone.username, at: Date.now() }).slice(-500);
  entries = entries.filter(e => e.id !== id);
  if (entries.length !== n) persist();
  return entries.length !== n;
}

function update(id, data) {
  const e = entries.find(x => x.id === id);
  if (!e) return false;
  if (data.username !== undefined) e.username = clean(data.username, 300);
  if (data.password !== undefined && String(data.password)) e.password = clean(data.password, 1000);
  e.changed = Date.now();
  persist();
  return true;
}

function removeNever(origin) {
  never = never.filter(o => o !== origin);
  persist();
}

/** Liste für die Verwaltungsseite – ohne Passwörter. */
function list() {
  return {
    available: available(),
    entries: entries.map(e => ({ id: e.id, origin: e.origin, host: hostOf(e.origin), username: e.username, created: e.created, used: e.used, weak: weak(e.password), reused: reused(e) }))
      .sort((a, b) => a.host.localeCompare(b.host) || a.username.localeCompare(b.username)),
    never: never.slice()
  };
}

function reveal(id) {
  const e = entries.find(x => x.id === id);
  return e ? e.password : null;
}

function hostOf(origin) { try { return new URL(origin).host.replace(/^www\./, ''); } catch { return origin; } }

function weak(pw) {
  if (pw.length < 8) return true;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
  return pw.length < 12 && kinds < 3;
}
function reused(e) { return entries.some(x => x !== e && x.password === e.password); }

/** Sicheres Passwort erzeugen (20 Zeichen, ohne leicht verwechselbare Zeichen). */
function generate(len = 20) {
  const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!#$%&*+-=?@_'];
  const all = sets.join('');
  const pick = (s) => s[crypto.randomInt(s.length)];
  const out = sets.map(pick);
  while (out.length < len) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

function count() { return entries.length; }

// ------------------------------------------------------------------ Volt Sync
/** Alle Einträge (mit Passwort) und Löschungen für die verschlüsselte Sync-Datei. */
function exportForSync() {
  return entries.map(e => ({ origin: e.origin, username: e.username, password: e.password, changed: e.changed || e.created || 0 }))
    .concat(removed.map(r => ({ origin: r.origin, username: r.username, deleted: true, changed: r.at })));
}
/** Zusammengeführten Stand übernehmen: pro Seite + Benutzer gewinnt der neueste Eintrag. */
function applySync(list) {
  if (!available() || !Array.isArray(list)) return 0;
  let n = 0;
  for (const it of list) {
    const origin = originOf(it && it.origin);
    if (!origin) continue;
    const username = clean(it.username, 300);
    const local = entries.find(e => e.origin === origin && e.username === username);
    const localAt = local ? (local.changed || local.created || 0) : 0;
    if (it.deleted) {
      if (local && (it.changed || 0) >= localAt) { entries = entries.filter(e => e !== local); n++; }
      if (!removed.some(r => r.origin === origin && r.username === username)) removed.push({ origin, username, at: it.changed || Date.now() });
      continue;
    }
    if (typeof it.password !== 'string' || !it.password) continue;
    if (!local) {
      if (removed.some(r => r.origin === origin && r.username === username && r.at >= (it.changed || 0))) continue;
      entries.push({ id: crypto.randomBytes(8).toString('hex'), origin, username, password: clean(it.password, 1000), created: it.changed || Date.now(), changed: it.changed || Date.now(), used: 0 });
      n++;
    } else if ((it.changed || 0) > localAt && local.password !== it.password) {
      local.password = clean(it.password, 1000); local.changed = it.changed; n++;
    }
  }
  if (n) persist();
  return n;
}

module.exports = { init, available, originOf, forOrigin, shouldOffer, save, markUsed, neverFor, remove, update, removeNever, list, reveal, generate, count, weak, exportForSync, applySync };
