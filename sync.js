'use strict';
/*
 * Volt Sync – Lesezeichen, Passwörter und offene Tabs zwischen deinen Geräten abgleichen,
 * ohne eigenen Server: Volt legt eine verschlüsselte Datei „Volt-Sync.voltsync“ in einen Ordner
 * deiner Wahl, zum Beispiel deinen OneDrive- oder Google-Drive-Ordner. Die Cloud transportiert
 * die Datei zu deinen anderen PCs und zum Handy (Volt für Android).
 *
 * Verschlüsselung: AES-256-GCM, Schlüssel aus deinem Sync-Passwort per PBKDF2-SHA256
 * (310 000 Runden, zufälliges Salz). Ohne das Passwort kann niemand – auch nicht Microsoft
 * oder Google – den Inhalt lesen. Das Passwort selbst verlässt nie das Gerät.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const FILE = 'Volt-Sync.voltsync';
const ITER = 310000;

function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(String(password).normalize('NFC'), salt, ITER, 32, 'sha256');
}

function encrypt(obj, password) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', deriveKey(password, salt), iv);
  const data = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final()]);
  return JSON.stringify({ app: 'Volt Sync', v: 1, kdf: 'pbkdf2-sha256', iter: ITER,
    salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') });
}

function decrypt(text, password) {
  const f = JSON.parse(text);
  if (f.app !== 'Volt Sync' || f.v !== 1) throw new Error('Keine Volt-Sync-Datei');
  const key = crypto.pbkdf2Sync(String(password).normalize('NFC'), Buffer.from(f.salt, 'base64'), Number(f.iter) || ITER, 32, 'sha256');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(f.iv, 'base64'));
  d.setAuthTag(Buffer.from(f.tag, 'base64'));
  try {
    const out = Buffer.concat([d.update(Buffer.from(f.data, 'base64')), d.final()]);
    return JSON.parse(out.toString('utf8'));
  } catch { throw new Error('Falsches Sync-Passwort'); }
}

function emptyPayload() { return { bookmarks: [], removedBookmarks: [], passwords: [], tabs: {}, updated: 0 }; }

/**
 * Zwei Stände zusammenführen.
 * - Lesezeichen: Vereinigung nach Adresse (gelöschte werden über „removedBookmarks“ mitgeteilt)
 * - Passwörter: pro Seite + Benutzername gewinnt der neueste Stand; Löschungen als Grabstein
 * - Tabs: jedes Gerät hat seinen eigenen Eintrag
 */
function merge(remote, local) {
  const r = { ...emptyPayload(), ...(remote || {}) }, l = { ...emptyPayload(), ...(local || {}) };
  const removed = new Map();
  for (const x of [...r.removedBookmarks, ...l.removedBookmarks]) if (x && x.url) removed.set(x.url, Math.max(removed.get(x.url) || 0, x.at || 0));
  const bms = new Map();
  for (const b of [...r.bookmarks, ...l.bookmarks]) {
    if (!b || !b.url || bms.has(b.url)) continue;
    const gone = removed.get(b.url);
    if (gone && gone >= (b.added || 0)) continue;
    bms.set(b.url, { url: b.url, title: String(b.title || b.url).slice(0, 300), added: b.added || 0 });
  }
  const pws = new Map();
  for (const p of [...r.passwords, ...l.passwords]) {
    if (!p || !p.origin) continue;
    const k = p.origin + '\n' + (p.username || '');
    const cur = pws.get(k);
    if (!cur || (p.changed || 0) > (cur.changed || 0)) pws.set(k, p);
  }
  const tabs = { ...r.tabs, ...l.tabs };
  // Tabs von Geräten, die sich seit 30 Tagen nicht gemeldet haben, verwerfen
  for (const [dev, t] of Object.entries(tabs)) if (!t || Date.now() - (t.at || 0) > 30 * 864e5) delete tabs[dev];
  const keepRemoved = [...removed].filter(([, at]) => Date.now() - at < 90 * 864e5).map(([url, at]) => ({ url, at }));
  return { bookmarks: [...bms.values()], removedBookmarks: keepRemoved, passwords: [...pws.values()], tabs, updated: Date.now() };
}

function filePath(folder) { return path.join(folder, FILE); }

function read(folder, password) {
  const f = filePath(folder);
  if (!fs.existsSync(f)) return null;
  return decrypt(fs.readFileSync(f, 'utf8'), password);
}

function write(folder, password, payload) {
  const f = filePath(folder);
  const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, encrypt(payload, password));
  fs.renameSync(tmp, f);
}

function deviceName() {
  return (os.hostname() || 'PC').slice(0, 40);
}

module.exports = { FILE, encrypt, decrypt, merge, read, write, filePath, deviceName, emptyPayload };
