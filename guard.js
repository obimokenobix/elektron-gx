'use strict';
/*
 * Volt – Wächter: Regeln, die Webseiten von den eigenen Seiten des Browsers fernhalten.
 * Reine Logik ohne Electron, damit sie sich testen lässt (test/guard.test.js).
 *
 *  • Webseiten dürfen interne Seiten (Passwörter, Einstellungen …) weder öffnen noch einbetten
 *  • Jede interne Seite darf nur die Befehle benutzen, die sie wirklich braucht
 *  • Fenster und Programm-Downloads nur, wenn du vorher geklickt oder getippt hast
 *  • Einstellungen aus einer Sicherungsdatei werden geprüft, bevor sie gelten
 */

const isInternal = (url) => /^elektron(-ui)?:/i.test(String(url || ''));

/** Darf eine Seite (from) von sich aus zu dieser Adresse (to) wechseln, sie öffnen oder einbetten? */
function mayNavigate(from, to) {
  to = String(to || '');
  if (/^(elektron|elektron-ui):/i.test(to)) return /^elektron:\/\/start\//i.test(String(from || '')) && !/^elektron-ui:/i.test(to);
  if (/^file:/i.test(to)) return /^file:/i.test(String(from || ''));
  return true;
}

/** Adressen, die aus einer Webseite heraus (Link, Bild) in einem Tab geöffnet werden dürfen */
function webLink(url) { return /^https?:\/\//i.test(String(url || '')); }
function webImage(url) { return webLink(url) || /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(String(url || '')); }

// ---------------------------------------------------------------- Rechte der eigenen Seiten
// Seite → erlaubte Befehle. Findet jemand eine Lücke z. B. im Lesemodus, kommt er damit trotzdem nicht an die Passwörter.
const COMMON = ['look'];
const PAGE_COMMANDS = {
  'index.html': ['hyper.resolve', 'steam.'],
  'search.html': ['hyper.'],
  'bookmarks.html': ['bookmarks.'],
  'history.html': ['history.'],
  'downloads.html': ['downloads.'],
  'passwords.html': ['pw.'],
  'extensions.html': ['ext.'],
  'welcome.html': ['welcome.'],
  'design.html': ['design.'],
  'funkia.html': ['funkia.'],
  'vpn.html': ['vpn.'],
  'reader.html': ['reader.'],
  'sprachen.html': ['lang.'],
  'studio.html': ['studio.', 'flows.', 'look.'],
  'blocked.html': ['protect.allow'],
  'insecure.html': ['protect.allowHttp']
};
function mayInvoke(pageUrl, command) {
  let page;
  try {
    const u = new URL(pageUrl);
    if (u.protocol !== 'elektron:' || u.hostname !== 'start') return false;
    page = u.pathname.replace(/^\/+/, '') || 'index.html';
  } catch { return false; }
  command = String(command);
  if (COMMON.includes(command)) return true;
  const list = Object.prototype.hasOwnProperty.call(PAGE_COMMANDS, page) ? PAGE_COMMANDS[page] : [];
  return list.some(c => (c.endsWith('.') ? command.startsWith(c) : command === c));
}

// ---------------------------------------------------------------- Fenster nur nach einem Klick
const GESTURE_MS = 5000;
/** Zählt Klicks/Tasten pro Seite: ein Klick erlaubt höchstens ein neues Fenster. */
class Gestures {
  constructor(now = Date.now) { this.now = now; this.map = new Map(); }
  touch(id) { this.map.set(id, { at: this.now(), used: false }); }
  /** true, wenn ein Klick vorliegt – und verbraucht ihn */
  consume(id) {
    const g = this.map.get(id);
    if (!g || g.used || this.now() - g.at > GESTURE_MS) return false;
    g.used = true;
    return true;
  }
  recent(id, ms) { const g = this.map.get(id); return !!g && this.now() - g.at <= ms; }
  forget(id) { this.map.delete(id); }
}

// ---------------------------------------------------------------- Downloads
// Dateien, die beim Öffnen Code ausführen können
const DANGEROUS_EXT = new Set(('exe msi msix msixbundle appx appxbundle com scr pif cpl bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta ' +
  'jar lnk url scf inf reg dll sys iso img vhd vhdx chm hlp msc msp mst gadget application appinstaller xll settingcontent-ms').split(' '));
/** Dateiname ohne Tricks: unsichtbare Zeichen, die Endungen umdrehen („rechnung[RLO]fdp.exe“), Steuerzeichen, Punkte am Ende */
function safeFileName(name) {
  let n = String(name || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '').trim();
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;
  if (n.length > 180) { const m = /\.[^.]{1,12}$/.exec(n); const ext = m ? m[0] : ''; n = n.slice(0, 180 - ext.length) + ext; }
  return n || 'download';
}
function isDangerousFile(name) {
  const m = /\.([^.]+)$/.exec(String(name || '').toLowerCase().trim());
  return !!m && DANGEROUS_EXT.has(m[1]);
}

// ---------------------------------------------------------------- Sicherung prüfen
const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = (...a) => (v) => a.includes(v);
const VALID = {
  accent: (v) => HEX.test(v), accentNormal: (v) => HEX.test(v),
  style: oneOf('gaming', 'normal'), preferredAI: oneOf('claude', 'chatgpt'),
  camera: oneOf('block', 'ask', 'allow'), mic: oneOf('block', 'ask', 'allow'),
  searchEngine: oneOf('google', 'duckduckgo', 'brave', 'startpage', 'hyper'),
  hyperWeb: oneOf('google', 'duckduckgo', 'brave', 'startpage'), overviewMode: oneOf('web', 'off'),
  energyMode: oneOf('auto', 'an', 'aus'), gpuProfile: oneOf('leistung', 'ausgewogen', 'sparsam')
};
/** Wert aus einer Sicherungsdatei: true, wenn er denselben Aufbau wie der Standardwert hat und erlaubt ist */
function validSetting(key, value, def) {
  if (Object.prototype.hasOwnProperty.call(VALID, key)) return typeof value === 'string' && VALID[key](value);
  if (Array.isArray(def)) return Array.isArray(value) && value.every(x => typeof x === 'string');
  if (def && typeof def === 'object') {
    return !!value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(def).every(k => typeof value[k] === typeof def[k] && (typeof value[k] !== 'number' || (Number.isFinite(value[k]) && value[k] > 0)));
  }
  return typeof value === typeof def && (typeof value !== 'number' || Number.isFinite(value));
}

// ---------------------------------------------------------------- Zwischenspeicher
/** Kleiner Zwischenspeicher mit fester Größe (älteste Einträge fallen heraus) */
class Lru {
  constructor(max) { this.max = max; this.map = new Map(); }
  get(key, make) {
    const m = this.map;
    if (m.has(key)) return m.get(key);
    const v = make(key);
    if (m.size >= this.max) m.delete(m.keys().next().value);
    m.set(key, v);
    return v;
  }
  clear() { this.map.clear(); }
}

module.exports = { isInternal, mayNavigate, webLink, webImage, mayInvoke, PAGE_COMMANDS, Gestures, GESTURE_MS, safeFileName, isDangerousFile, validSetting, Lru };
