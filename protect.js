'use strict';
/*
 * Elektron – Schutz
 *  • Phishing- und Malware-Schutz über öffentliche Sperrlisten
 *      - Phishing.Database (aktive Phishing-Domains, MIT-Lizenz)
 *      - URLhaus von abuse.ch (Domains, die Schadsoftware verteilen, CC0)
 *    Die Listen werden alle 6 Stunden aktualisiert und kompakt als Hash-Tabelle gespeichert
 *    (ca. 3 MB statt 30 MB im Arbeitsspeicher).
 *  • HTTPS-Modus: Seiten werden verschlüsselt geladen; nur-unsichere Seiten bekommen eine Warnseite.
 *  • Virenscan für Downloads mit dem in Windows eingebauten Microsoft Defender.
 */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { Lru } = require('./guard');

const LISTS = [
  // Die große Liste ist Ende 2026 von GitHub auf phish.co.za umgezogen (offizielle Adresse laut Projektseite).
  // Reserve: die von Hand gepflegte Teilliste desselben Projekts auf GitHub – nur, solange es keine große Liste gibt.
  { kind: 'phishing', url: 'https://phish.co.za/latest/phishing-domains-ACTIVE.txt', format: 'domains',
    fallback: 'https://raw.githubusercontent.com/Phishing-Database/phishing/master/additions/permanent/domains.list' },
  // URLhaus selbst gibt seine Listen seit 21.10.2026 nur noch mit persönlichem Schlüssel heraus (HTTP 410).
  // Deshalb kommt sie jetzt über das freie Projekt malware-filter, das URLhaus zweimal täglich übernimmt.
  { kind: 'malware', url: 'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts.txt', format: 'hosts' }
];
const REFRESH_MS = 6 * 3600 * 1000;
const RETRY_MS = 15 * 60 * 1000;   // nach einem Fehler schneller noch einmal versuchen
const MAX_LIST_BYTES = 80 * 1024 * 1024;

// Große, seriöse Anbieter, auf denen Betrüger einzelne Seiten hosten (Google Docs, Sites …).
// Diese Domains werden nie als Ganzes gesperrt – sonst wäre z. B. ganz docs.google.com blockiert.
const NEVER_BLOCK = new Set([
  'google.com', 'google.at', 'google.de', 'youtube.com', 'gstatic.com', 'googleusercontent.com',
  'microsoft.com', 'live.com', 'office.com', 'microsoftonline.com', 'sharepoint.com', 'onedrive.com', 'bing.com',
  'apple.com', 'icloud.com', 'amazon.com', 'amazon.de', 'github.com', 'githubusercontent.com',
  'discord.com', 'discord.gg', 'twitch.tv', 'steampowered.com', 'steamcommunity.com', 'roblox.com',
  'facebook.com', 'instagram.com', 'whatsapp.com', 'reddit.com', 'wikipedia.org', 'claude.ai', 'anthropic.com',
  'openai.com', 'chatgpt.com', 'dropbox.com', 'paypal.com', 'obimokenobix.github.io'
]);

let tldts = null;
try { tldts = require('tldts-experimental'); } catch {}

// ---------------------------------------------------------------- kompakte Hash-Tabelle
function hash53(str) {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
    h2 ^= h2 >>> 15;
  }
  return (h1 >>> 0) * 2097152 + ((h2 >>> 0) & 0x1fffff);
}

function buildTable(hosts) {
  const arr = new Float64Array(hosts.length);
  let n = 0;
  for (const h of hosts) arr[n++] = hash53(h);
  const sorted = arr.subarray(0, n).sort();
  return sorted;
}

function has(table, host) {
  if (!table || !table.length) return false;
  const key = hash53(host);
  let lo = 0, hi = table.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = table[mid];
    if (v === key) return true;
    if (v < key) lo = mid + 1; else hi = mid - 1;
  }
  return false;
}

// ---------------------------------------------------------------- Listen laden
const tables = {};          // kind -> Float64Array
const verdicts = new Lru(8000); // Host -> Ergebnis (dieselben Hosts kommen auf einer Seite hundertfach vor)
const info = {};            // kind -> { count, updated }
let refreshTimer = null;

const cacheFile = (kind) => path.join(app.getPath('userData'), `schutz-${kind}.bin`);

const pause = () => new Promise(r => setImmediate(r));

// In kleinen Häppchen, damit der Browser beim Verarbeiten von 400 000 Zeilen nicht ruckelt
async function parse(text, format) {
  const out = [];
  let n = 0, pos = 0;
  while (pos < text.length) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = text.length;
    let line = text.slice(pos, end).trim();
    pos = end + 1;
    if (++n % 5000 === 0) await pause();
    if (!line || line.startsWith('#')) continue;
    if (format === 'hosts') {
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      line = parts[1];
    }
    line = line.toLowerCase().replace(/\.$/, '');
    if (line === 'localhost' || !line.includes('.') || line.length > 253) continue;
    out.push(line);
  }
  return out;
}

function loadCache(list) {
  try {
    const buf = fs.readFileSync(cacheFile(list.kind));
    const stat = fs.statSync(cacheFile(list.kind));
    const n = Math.floor(buf.byteLength / 8);
    if (!n) return false;
    // eigener, passend ausgerichteter Speicher (kleine Dateien liegen sonst an krummen Adressen)
    const table = new Float64Array(n);
    Buffer.from(table.buffer).set(buf.subarray(0, n * 8));
    setTable(list.kind, table, stat.mtimeMs);
    return Date.now() - stat.mtimeMs < REFRESH_MS;
  } catch { return false; }
}

function setTable(kind, table, updated, partial = false) {
  tables[kind] = table;
  info[kind] = { count: table.length, updated, partial };
  verdicts.clear();
}

async function fetchList(url, format, fetchImpl) {
  const res = await fetchImpl(url, { headers: { 'user-agent': 'ElektronGX-Schutz' }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  if (Number(res.headers.get('content-length') || 0) > MAX_LIST_BYTES) throw new Error('Liste zu groß');
  const text = await res.text();
  if (text.length > MAX_LIST_BYTES) throw new Error('Liste zu groß');
  const hosts = await parse(text, format);
  if (hosts.length < 50) throw new Error('Liste zu kurz');
  return buildTable(hosts);
}

async function download(list, fetchImpl) {
  let table;
  try { table = await fetchList(list.url, list.format, fetchImpl); }
  catch (e) {
    // Reserve nur nutzen, wenn gar nichts da ist – eine ältere große Liste schützt besser als eine kleine neue
    if (list.fallback && (!tables[list.kind] || info[list.kind].partial)) {
      try { setTable(list.kind, await fetchList(list.fallback, 'domains', fetchImpl), Date.now(), true); } catch {}
    }
    throw e;
  }
  setTable(list.kind, table, Date.now());
  const file = cacheFile(list.kind);
  try {
    await fs.promises.writeFile(file + '.tmp', Buffer.from(table.buffer, table.byteOffset, table.byteLength));
    await fs.promises.rename(file + '.tmp', file);
  } catch {}
}

/** Gespeicherte Listen sofort laden – vor dem ersten Tab, damit auch wiederhergestellte Seiten geprüft werden */
function loadCaches() { for (const list of LISTS) if (!tables[list.kind]) loadCache(list); }

/** Veraltete Listen neu laden. Gibt false zurück, wenn etwas nicht geklappt hat. */
async function refresh(fetchImpl, force = false) {
  loadCaches();
  const results = await Promise.all(LISTS.map(async (list) => {
    const i = info[list.kind];
    if (!force && i && !i.partial && Date.now() - i.updated < REFRESH_MS) return true;
    try { await download(list, fetchImpl); return true; }
    catch (e) { console.warn(`Schutzliste ${list.kind}:`, e.message); return false; }
  }));
  return results.every(Boolean);
}

function start(fetchImpl) {
  clearTimeout(refreshTimer);
  const run = async () => {
    let ok = false;
    try { ok = await refresh(fetchImpl); } catch {}
    refreshTimer = setTimeout(run, ok ? REFRESH_MS + 1000 : RETRY_MS);
  };
  run();
}

// ---------------------------------------------------------------- Prüfen
const domains = new Lru(4000);
function registrable(host) {
  if (!tldts) return host.split('.').slice(-2).join('.');
  return domains.get(host, (h) => tldts.getDomain(h, { allowPrivateDomains: true }) || h);
}

/** Gibt 'phishing' | 'malware' | null zurück. */
function check(url) {
  let host;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    host = u.hostname.toLowerCase().replace(/\.$/, '');
  } catch { return null; }
  return verdicts.get(host, checkHost);
}

function checkHost(host) {
  if (!host.includes('.')) return null;
  const base = registrable(host);
  if (NEVER_BLOCK.has(base) || NEVER_BLOCK.has(host)) return null;
  // Host selbst und übergeordnete Domains bis zur eigentlichen Domain prüfen
  const candidates = [];
  let h = host;
  while (true) {
    candidates.push(h);
    if (h === base || !h.includes('.')) break;
    h = h.slice(h.indexOf('.') + 1);
  }
  for (const c of candidates) {
    if (NEVER_BLOCK.has(c)) continue;
    if (has(tables.malware, c)) return 'malware';
    if (has(tables.phishing, c)) return 'phishing';
  }
  return null;
}

function status() {
  return {
    phishing: info.phishing || null,
    malware: info.malware || null
  };
}

// ---------------------------------------------------------------- HTTPS
function isLocalHost(host) {
  host = host.toLowerCase();
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.lan') || host.endsWith('.home') || host.endsWith('.internal')) return true;
  if (/^\[.*\]$/.test(host)) return true; // IPv6
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || a === 0;
  }
  return false;
}

// ---------------------------------------------------------------- Virenscan (Microsoft Defender)
let defender = { at: 0, path: null };
function defenderPath() {
  if (process.platform !== 'win32') return null;
  // Wird bei jeder Änderung der Oberfläche gebraucht – nicht jedes Mal die Festplatte durchsuchen
  if (Date.now() - defender.at < 10 * 60 * 1000) return defender.path;
  defender = { at: Date.now(), path: findDefender() };
  return defender.path;
}
function findDefender() {
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe')
  ];
  // neuere Versionen liegen unter ProgramData\Microsoft\Windows Defender\Platform\<Version>\
  try {
    const plat = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform');
    const vers = fs.readdirSync(plat).sort().reverse();
    for (const v of vers) candidates.unshift(path.join(plat, v, 'MpCmdRun.exe'));
  } catch {}
  return candidates.find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

/**
 * Prüft eine Datei. Ergebnis: 'clean' | 'threat' | 'unavailable'.
 * Bei 'threat' hat Defender die Datei bereits in Quarantäne verschoben.
 */
function scanFile(file) {
  return new Promise((resolve) => {
    let exe = defenderPath();
    if (exe && !fs.existsSync(exe)) { defender.at = 0; exe = defenderPath(); } // Defender wurde gerade aktualisiert
    if (!exe || !fs.existsSync(file)) return resolve('unavailable');
    execFile(exe, ['-Scan', '-ScanType', '3', '-File', file], { windowsHide: true, timeout: 5 * 60 * 1000 }, (err, stdout) => {
      const code = err && typeof err.code === 'number' ? err.code : (err ? -1 : 0);
      const out = String(stdout || '');
      if (code === 2 || /found \d+ threats?/i.test(out) && !/found no threats/i.test(out)) return resolve('threat');
      if (code === 0) return resolve('clean');
      resolve('unavailable');
    });
  });
}

// nur für automatische Tests
function addTestHost(kind, host) {
  const old = tables[kind] ? Array.from(tables[kind]) : [];
  old.push(hash53(host));
  setTable(kind, Float64Array.from(old).sort(), Date.now());
}

module.exports = { start, refresh, loadCaches, check, status, isLocalHost, scanFile, defenderPath, addTestHost, registrable };
