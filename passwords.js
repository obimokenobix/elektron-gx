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
let loaded = false;

function init(dir, safeStorage) {
  file = path.join(dir, 'passwoerter.dat');
  safe = safeStorage;
  load();
}

function available() {
  try { return !!(safe && safe.isEncryptionAvailable()); } catch { return false; }
}

function load() {
  loaded = true;
  entries = []; never = [];
  if (!fs.existsSync(file)) return;
  try {
    const raw = fs.readFileSync(file);
    const json = JSON.parse(safe.decryptString(raw));
    if (Array.isArray(json.entries)) entries = json.entries.filter(e => e && e.origin && typeof e.password === 'string');
    if (Array.isArray(json.never)) never = json.never.filter(s => typeof s === 'string');
  } catch (e) {
    // Datei nicht lesbar (z. B. anderes Windows-Konto) – nicht überschreiben, Sicherung anlegen
    try { fs.copyFileSync(file, file + '.nicht-lesbar-' + Date.now()); } catch {}
    console.warn('Passwörter konnten nicht gelesen werden:', e.message);
  }
}

function persist() {
  if (!available()) throw new Error('Verschlüsselung nicht verfügbar');
  const data = safe.encryptString(JSON.stringify({ v: 1, entries, never }));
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
  else entries.push({ id: crypto.randomBytes(8).toString('hex'), origin, username, password, created: now, used: now });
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

module.exports = { init, available, originOf, forOrigin, shouldOffer, save, markUsed, neverFor, remove, update, removeNever, list, reveal, generate, count, weak };
