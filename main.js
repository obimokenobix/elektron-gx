'use strict';
process.on('uncaughtException', (e) => { console.error('UNCAUGHT', e && e.stack || e); });
process.on('unhandledRejection', (e) => { console.error('UNHANDLED', e && e.stack || e); });
/*
 * Volt – der schnelle, sichere Gaming-Browser (hieß früher „Elektron“; Elektron bleibt der Name der Marke)
 * Hauptprozess: Fenster, Tabs, Seitenleiste, GX-Control (RAM-/CPU-/Netzwerk-Limiter),
 * Gaming-Modus, Werbeblocker, Downloads, Berechtigungen.
 */
const {
  app, BaseWindow, WebContentsView, ipcMain, session, Menu, MenuItem, dialog, nativeImage,
  protocol, shell, clipboard, net, webContents: wcModule, powerMonitor, safeStorage
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');
const crypto = require('crypto');
const avolos = require('./avolos');
const passwords = require('./passwords');
const vpn = require('./vpn');
const funkia = require('./funkia');
const voltSync = require('./sync');
// Der Browser hieß früher „Elektron GX“ und „Elektron“ (jetzt Volt) – Lesezeichen, Verlauf und Einstellungen bleiben im bisherigen Ordner
try { app.setPath('userData', path.join(app.getPath('appData'), 'Elektron GX')); } catch {}
const { createStore } = require('./store');
const extmod = require('./extensions');
const protect = require('./protect');
const guard = require('./guard');
const hashscan = require('./hashscan');
const hyper = require('./hyper');
const privacy = require('./privacy');
const favicons = require('./favicons');
const lookalike = require('./lookalike');
const flows = require('./flows');
const i18n = require('./i18n');
const T = (s) => i18n.t(s);
const extras = require('./extras');

const APP_NAME = 'Volt';
const T0 = Date.now();
const perf = (label) => { if (process.env.ELEKTRON_PERF) console.log(`PERF ${label} ${Date.now() - T0}ms`); };
const PARTITION = 'persist:elektron';
const PRIVATE_PARTITION = 'elektron-private'; // ohne "persist:" = nur im Arbeitsspeicher
const HOME = 'elektron://start/';
const ICON = path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

// Layout (muss zu ui/style.css passen)
const TAB_H = 40;
const TOOL_H = 46;
const BM_H = 32;
const top = () => TAB_H + TOOL_H + (settings.showBookmarkBar ? BM_H : 0);
// Platzhalter in package.json – solange er drin steht, ist keine Update-Adresse eingestellt
const UPDATE_PLACEHOLDER = 'DEINE-WEBSEITE';
const RAIL_W = 52;
const PANEL_W = 380;

const WEB_PANELS = {
  claude: 'https://claude.ai/new',
  chatgpt: 'https://chatgpt.com/',
  discord: 'https://discord.com/app',
  twitch: 'https://www.twitch.tv/',
  youtube: 'https://www.youtube.com/',
  whatsapp: 'https://web.whatsapp.com/',
  funkia: 'elektron://start/funkia.html'
};

// ------------------------------------------------------------------ Einstellungen
const DEFAULTS = {
  accent: '#ff2b4e',
  ramLimit: { enabled: false, mb: 3072 },
  cpuLimit: { enabled: false, percent: 25 },
  netLimit: { enabled: false, kbs: 2048 },
  autoSleep: { enabled: true, minutes: 30 }, // unbenutzte Tabs nach X Minuten schlafen legen (RAM sparen)
  adblock: true,
  ytSkip: true,
  camera: 'block',      // 'block' | 'ask' | 'allow'
  mic: 'ask',
  autoPip: true,
  showBookmarkBar: true,
  welcomeDone: false,
  style: 'gaming',          // 'gaming' | 'normal'
  accentNormal: '#3b82f6',
  background: 'neon',       // neon | schlicht | nebel | galaxie | berge | aurora | wellen | eigenes
  bgVersion: 0,
  preferredAI: 'claude',
  welcomeVersion: 0,
  httpsOnly: true,
  phishingProtect: true,
  scanDownloads: true,
  cloudScan: true,         // zweiter Virenscanner: Malware Hash Registry (nur Fingerabdruck, nie die Datei)
  secureDns: true,
  blockThirdPartyCookies: true,
  fingerprintProtect: true,
  cleanLinks: true,
  searchEngine: 'duckduckgo', // google | duckduckgo | brave | startpage | hyper (HyperSearch X)
  hyperWeb: 'duckduckgo',  // HyperSearch X: Suchmaschine für „Im ganzen Web suchen“
  overviewMode: 'web',     // Übersicht oben in HyperSearch X (Wikipedia-Karte): web | off
  indexUrl: '',            // eigener HyperSearch-Index (index-server/), z. B. https://suche.deinedomain.at
  searchMigrated: true,
  searchSuggest: true,
  gpc: true,
  webrtcProtect: true,
  preconnect: true,
  autoUpdate: true,
  updateUrl: '',
  freezeOnMinimize: true,
  clearOnExit: false,
  restoreSession: true,
  highPerfGpu: true,
  gpuProfile: '',          // Avolos-Grafikprofil: leistung | ausgewogen | sparsam ('' = aus highPerfGpu ableiten)
  avolosRam: true,         // Avolos: Speicher-Druck-Schutz (Tabs schlafen, wenn der RAM des PCs knapp wird)
  refererTrim: true,       // Avolos: fremde Seiten erfahren nur die Domain, von der du kommst
  energyMode: 'auto',      // Avolos-Energiesparmodus: auto (im Akkubetrieb) | an | aus
  gameShield: true,        // Spiel-Schutz: läuft ein PC-Spiel, schützt Volt dessen Ping und Leistung
  gameShieldNet: true,     // Spiel-Schutz: Bandbreite der Tabs drosseln und Downloads pausieren
  shieldGames: [],         // eigene Spiele für den Spiel-Schutz (Programmnamen, z. B. meinspiel.exe)
  syncOn: false,           // Volt Sync: verschlüsselte Datei in einem Cloud-Ordner (OneDrive, Google Drive …)
  syncFolder: '',
  syncDevice: '',          // zufällige Geräte-Kennung für die Tabs anderer Geräte
  vpnOn: false,            // VPN (Tor) beim Start wieder einschalten, wenn es zuletzt an war
  vpnKillSwitch: true,     // Notausschalter: bricht das VPN ab, geht nichts mehr ins Internet (statt über die echte IP)
  popupBlock: true,        // Fenster nur nach einem Klick
  fastTabs: true,          // nächsten neuen Tab im Hintergrund vorbereiten
  vpnLocation: 'auto',     // VPN-Standort: auto oder Ländercode (at, de, us …)
  passwordManager: true,   // Passwort-Manager: Passwörter speichern und ausfüllen (verschlüsselt auf diesem PC)
  unlockFps: false,
  maxSecurity: false,      // V8 ohne JIT (wie Edge „Verstärkte Sicherheit“) – sicherer, aber langsamer
  blockedTotal: 0,
  flows: null,            // Abläufe aus dem Volt Studio
  flowsEnabled: true,
  language: 'auto',        // 'auto' = Windows-Sprache, sonst Sprachcode (de, en, es, …)
  siteShields: {},        // Ausnahmen pro Seite: { 'beispiel.de': { adblock: false, cookies: false, fp: false } }
  siteStyles: {},         // eigene Designs pro Seite: { 'youtube.com': 'css …' }
  uiCss: '',              // eigenes Design für die Browser-Oberfläche
  permissions: {},
  lastSession: null
};

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    return {
      ...DEFAULTS, ...raw,
      ramLimit: { ...DEFAULTS.ramLimit, ...(raw.ramLimit || {}) },
      cpuLimit: { ...DEFAULTS.cpuLimit, ...(raw.cpuLimit || {}) },
      netLimit: { ...DEFAULTS.netLimit, ...(raw.netLimit || {}) },
      autoSleep: { ...DEFAULTS.autoSleep, ...(raw.autoSleep || {}) },
      permissions: raw.permissions || {}
    };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULTS));
  }
}

let settings = loadSettings();
// ------------------------------------------------------------------ Sprache
function systemLanguage() {
  let list = [];
  try { list = app.getPreferredSystemLanguages(); } catch {}
  if (!list || !list.length) { try { list = [app.getLocale()]; } catch {} }
  if (!list || !list.length) list = [process.env.LANG || 'de'];
  for (const l of list) { const m = i18n.match(l); if (m && i18n.available(m)) return m; }
  return i18n.available('en') ? 'en' : 'de';
}
function resolveLanguage() {
  const want = process.env.ELEKTRON_LANG || (settings.language && settings.language !== 'auto' ? settings.language : systemLanguage());
  return i18n.available(want) ? want : 'de';
}
i18n.load(resolveLanguage());
if (i18n.current().code !== 'de' || settings.language !== 'auto') { try { app.commandLine.appendSwitch('lang', i18n.current().code); } catch {} }
// Menüs, Hinweise und Dialoge automatisch übersetzen
{
  const build = Menu.buildFromTemplate.bind(Menu);
  Menu.buildFromTemplate = (tpl) => build(i18n.menu(tpl));
  const wrap = (name) => {
    const orig = dialog[name].bind(dialog);
    dialog[name] = (...args) => {
      const i = args[0] && typeof args[0].isDestroyed === 'function' ? 1 : 0; // erstes Argument ist evtl. das Fenster
      const o = args[i];
      if (o && typeof o === 'object') {
        const c = { ...o };
        for (const k of ['title', 'message', 'detail', 'checkboxLabel', 'buttonLabel']) if (typeof c[k] === 'string') c[k] = T(c[k]);
        if (Array.isArray(c.buttons)) c.buttons = c.buttons.map(T);
        if (Array.isArray(c.filters)) c.filters = c.filters.map(f => ({ ...f, name: T(f.name) }));
        args[i] = c;
      }
      return orig(...args);
    };
  };
  for (const n of ['showMessageBox', 'showOpenDialog', 'showSaveDialog', 'showMessageBoxSync', 'showErrorBox']) if (typeof dialog[n] === 'function' && n !== 'showErrorBox') wrap(n);
}
function acceptLanguages() {
  const c = i18n.current().code;
  const base = c.split('-')[0];
  const list = [c];
  if (base !== c) list.push(base);
  if (base !== 'en') list.push('en');
  return list.map((l, i) => i ? `${l};q=${(1 - i * 0.1).toFixed(1)}` : l).join(',');
}

// Einmalige Umstellung auf eine private Suchmaschine (ab 2.7) – jederzeit zurückstellbar
let searchSwitchedNotice = false;
if (!settings.searchMigrated) {
  if (settings.searchEngine === 'google') { settings.searchEngine = 'duckduckgo'; searchSwitchedNotice = true; }
  settings.searchMigrated = true;
  setTimeout(() => saveSettings(), 0);
}
// 4.3: Die KI-Übersicht mit API-Schlüssel gibt es nicht mehr – gespeicherte Schlüssel und alte Einstellungen löschen
if (settings.overviewMode !== 'off') settings.overviewMode = 'web';
if (['aiKeyEnc', 'aiOverview', 'aiProvider', 'overviewMigrated'].some(k => k in settings)) {
  for (const k of ['aiKeyEnc', 'aiOverview', 'aiProvider', 'overviewMigrated']) delete settings[k];
  setTimeout(() => saveSettings(), 0);
}
settings.gpuProfile = avolos.gpuProfileOf(settings);
settings.highPerfGpu = settings.gpuProfile === 'leistung';
settings.shieldGames = avolos.cleanCustomGames(settings.shieldGames);
if (!avolos.ENERGY_MODES.includes(settings.energyMode)) settings.energyMode = 'auto';
const bootSettings = { gpuProfile: settings.gpuProfile, unlockFps: settings.unlockFps, maxSecurity: settings.maxSecurity };
let saveTimer = null;
let lastSaved = '';

function saveSettingsNow() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    const data = JSON.stringify(settings, null, 2);
    if (data === lastSaved) return;
    // Erst vollständig schreiben, dann austauschen – ein Absturz kann die Einstellungen so nicht zerstören
    const tmp = settingsFile() + '.tmp';
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, settingsFile());
    lastSaved = data;
  } catch (e) { console.warn('Einstellungen konnten nicht gespeichert werden:', e.message); }
}
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveSettingsNow, 400);
}

// ------------------------------------------------------------------ Chromium-Schalter (vor "ready")
app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId('at.elektron.gx');
// Avolos: Grafik-Profil (Leistung / Ausgewogen / Sparsam)
for (const sw of avolos.gpuSwitches(settings.gpuProfile)) app.commandLine.appendSwitch(...sw);
// Maximale Sicherheit: JavaScript ohne JIT-Compiler – schließt die häufigste Angriffsfläche, kostet Tempo
if (settings.maxSecurity) app.commandLine.appendSwitch('js-flags', '--jitless');
// Datenschutz: Werbe-Schnittstellen von Chromium abschalten (Topics, Interessengruppen/FLEDGE, Attribution, Shared Storage)
app.commandLine.appendSwitch('disable-features', [
  'BrowsingTopics', 'BrowsingTopicsDocumentAPI', 'InterestGroupStorage', 'Fledge', 'AdInterestGroupAPI',
  'PrivacySandboxAdsAPIsOverride', 'AttributionReportingCrossAppWeb', 'ConversionMeasurement', 'SharedStorageAPI',
  'InterestFeedContentSuggestions', 'MediaRouter', 'OptimizationHints'
].join(','));
app.commandLine.appendSwitch('disk-cache-size', String(1024 * 1024 * 1024)); // bis 1 GB Zwischenspeicher: schon besuchte Seiten laden schneller
app.commandLine.appendSwitch('enable-features', [
  'ParallelDownloading',                                    // große Downloads in mehreren Teilen gleichzeitig laden
  ...(settings.maxSecurity ? ['StrictOriginIsolation'] : []) // Maximale Sicherheit: jede Adresse in einem eigenen Prozess
].join(','));
if (settings.unlockFps) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}

if (process.env.ELEKTRON_HOSTMAP) app.commandLine.appendSwitch('host-resolver-rules', process.env.ELEKTRON_HOSTMAP);

protocol.registerSchemesAsPrivileged([
  { scheme: 'elektron', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // Die Browser-Oberfläche selbst (Tabs, Adressleiste) – eigenes Protokoll statt file://
  { scheme: 'elektron-ui', privileges: { standard: true, secure: true } }
]);

const UI_DIR = path.join(__dirname, 'ui');
let uiProtocolReady = false;
function setupUiProtocol() {
  if (uiProtocolReady) return;
  uiProtocolReady = true;
  session.defaultSession.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'preload-i18n.js') });
  // ui/… und die gemeinsam genutzten Bilder (assets/, start/bg/) – sonst nichts
  const ROOTS = [UI_DIR, path.join(__dirname, 'assets'), path.join(__dirname, 'start', 'bg'), path.join(__dirname, 'start', 'flags')];
  session.defaultSession.protocol.handle('elektron-ui', async (req) => {
    const u = new URL(req.url);
    if (u.hostname !== 'app') return new Response('Nicht gefunden', { status: 404 });
    let rel;
    try { rel = decodeURIComponent(u.pathname); } catch { return new Response('', { status: 400 }); }
    if (rel === '/favicon') return favicons.response(req.url);
    if (rel === '/tabicon') return tabIconResponse(u);
    const candidates = [path.normalize(path.join(UI_DIR, rel)), path.normalize(path.join(__dirname, rel))];
    for (const file of candidates) {
      if (!ROOTS.some(r => file.startsWith(r + path.sep))) continue;
      const r = await ownFile(file);
      if (r) return r;
    }
    return new Response('Nicht gefunden', { status: 404 });
  });
}
const uiUrl = (name) => 'elektron-ui://app/' + name;

// Eigene Dateien (Oberfläche, Startseite) aus dem Arbeitsspeicher liefern – beim zweiten Mal ohne Festplatte
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg' };
const ownFiles = new Map();
async function ownFile(file) {
  let f = ownFiles.get(file);
  if (!f) {
    const type = MIME[path.extname(file).toLowerCase()];
    if (!type) return null;
    try { f = { body: await fs.promises.readFile(file), type }; } catch { return null; }
    ownFiles.set(file, f);
  }
  return new Response(f.body, { headers: {
    'content-type': f.type,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    // Eigene Seiten dürfen nirgends eingebettet werden (Schutz vor Klick-Fallen)
    ...(f.type.startsWith('text/html') ? { 'content-security-policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'", 'x-frame-options': 'DENY' } : {})
  } });
}
// Symbol eines Tabs für die Tab-Leiste: über die Sitzung des Tabs laden, damit VPN und private Tabs dicht bleiben
function tabIconResponse(u) {
  const t = getTab(Number(u.searchParams.get('t')));
  if (!t || !t.favicon) return new Response('', { status: 404 });
  const ses = t.private ? privateSes : mainSes;
  return favicons.tabIcon(t.favicon, (url, o) => ses.fetch(url, o), t.private ? 'privat' : 'normal');
}
function tabIconUrl(t) {
  if (!t.favicon || /^data:image\//i.test(t.favicon)) return t.favicon;
  return `tabicon?t=${t.id}&v=${encodeURIComponent(crypto.createHash('sha1').update(t.favicon).digest('hex').slice(0, 10))}`;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

// ------------------------------------------------------------------ Zustand
let win = null;
let uiView = null;
let mainSes = null;
let tabs = [];
let activeId = null;
let nextId = 1;
const closedStack = [];
const panelViews = new Map();
let panel = null;              // 'gx' | 'web:discord' | ...
let htmlFullscreen = false;
let userFullscreen = false;
let gamingMode = false;
let blocker = null;
let stats = { ram: 0, cpu: 0 };
let cpuOver = 0;
let quitting = false;
let downloadSeq = 1;
let markWindowReady;
const windowReady = new Promise(r => { markWindowReady = r; });
let split = null;              // { a, b, ratio, geo } – zwei Tabs nebeneinander
let splitDragging = false;
const floatsByBar = new Map(); // webContents-ID der Fensterleiste -> schwebendes Fenster
const store = createStore(app.getPath('userData'));
// Passwort-Manager: erst nach app.ready verfügbar (Windows-Verschlüsselung)
let privateSes = null;
let suggestView = null;
let suggest = { items: [], selected: -1, query: '', seq: 0, open: false };
const activeDownloads = new Map(); // Download-ID -> DownloadItem
let update = { state: 'idle', version: null, percent: 0, message: '' };
// Avolos
let onBattery = false;          // Laptop läuft gerade mit Akku
let energyOn = false;           // Energiesparmodus aktiv
let shield = null;              // Spiel-Schutz: { exe, name, ownGaming, paused: [Download-IDs], misses }
let avolosMemFreed = 0;         // Tabs, die der Speicher-Druck-Schutz schlafen gelegt hat
let referrersTrimmed = 0;       // gekürzte Referrer
let lastPressureDiscard = 0;

const getTab = (id) => tabs.find(t => t.id === id);
const activeTab = () => getTab(activeId);
const immersive = () => htmlFullscreen || userFullscreen;
const alive = (wc) => wc && !wc.isDestroyed();
const inSplit = (id) => !!split && (split.a === id || split.b === id);
const isShown = (t) => !!t.floating || t.id === activeId || inSplit(t.id);

// ------------------------------------------------------------------ Hilfsfunktionen
function toURL(text) {
  text = (text || '').trim();
  if (!text) return null;
  if (/^(https?|elektron|file):\/\//i.test(text) || /^about:blank$/i.test(text)) return text;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(text)) return 'http://' + text;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(text)) return 'http://' + text;
  if (!/\s/.test(text) && /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(text)) return 'https://' + text;
  const b = hyper.bang(text, hyper.wikiLang(i18n.current().code)); // „!yt minecraft“ → direkt auf YouTube
  if (b) return b;
  return searchUrl(text);
}

function displayURL(url) {
  if (!url) return '';
  if (/^elektron:\/\/start\/(error|blocked|insecure|reader)\.html/.test(url)) {
    try { return new URL(url).searchParams.get('u') || ''; } catch { return ''; }
  }
  if (url.startsWith('elektron://start/search.html')) {
    try { return new URL(url).searchParams.get('q') || ''; } catch { return ''; }
  }
  if (url.startsWith('elektron://start')) return '';
  return url;
}

function cleanUserAgent(ua) {
  return ua.replace(/\s+Electron\/\S+/i, '').replace(/\s+elektron-gx\/\S+/i, '').replace(/\s+Elektron GX\/\S+/i, '').replace(/\s+Elektron\/\S+/i, '').replace(/\s+Volt\/\S+/i, '');
}

let stateQueued = false;
function pushState() {
  if (stateQueued) return;
  stateQueued = true;
  setTimeout(() => {
    stateQueued = false;
    if (!uiView || !alive(uiView.webContents)) return;
    const snap = snapshot();
    // Nichts geändert? Dann muss die Oberfläche auch nichts neu zeichnen
    const sig = JSON.stringify(snap);
    if (sig === lastState) return;
    lastState = sig;
    uiView.webContents.send('state', snap);
  }, 16);
}
let lastState = '';

function toast(text, extra = {}) {
  if (extra && extra.action) extra = { ...extra, action: T(extra.action) };
  if (uiView && alive(uiView.webContents)) uiView.webContents.send('toast', { text: T(text), ...extra });
}

function snapshot() {
  const a = activeTab();
  const wc = a && a.view && alive(a.view.webContents) ? a.view.webContents : null;
  return {
    tabs: tabs.map(t => ({
      id: t.id, title: t.title, url: displayURL(t.url), favicon: tabIconUrl(t),
      loading: t.loading, audible: t.audible, muted: t.muted,
      frozen: t.frozen, discarded: t.discarded, crashed: t.crashed,
      floating: !!t.floating, split: inSplit(t.id), private: !!t.private
    })),
    activeId,
    split: split ? { a: split.a, b: split.b, ratio: split.ratio, geo: split.geo || null } : null,
    splitDragging,
    nav: a ? {
      url: displayURL(a.url),
      isStart: a.url.startsWith('elektron://start') && !/^elektron:\/\/start\/(error|blocked|insecure|reader|search|design)\.html/.test(a.url),
      warning: /^elektron:\/\/start\/blocked\.html/.test(a.url) ? 'danger' : /^elektron:\/\/start\/insecure\.html/.test(a.url) || /^http:/i.test(a.url) ? 'insecure' : null,
      pwCount: passwordsReady && settings.passwordManager ? (() => { const o = passwords.originOf(a.url); return o ? passwords.forOrigin(o).length : 0; })() : 0,
      canGoBack: wc ? wc.navigationHistory.canGoBack() : false,
      canGoForward: wc ? wc.navigationHistory.canGoForward() : false,
      loading: a.loading,
      secure: a.url.startsWith('https:') || a.url.startsWith('elektron:'),
      zoom: wc ? Math.round(Math.pow(1.2, wc.getZoomLevel()) * 100) : 100,
      private: !!a.private,
      wcId: wc ? wc.id : null,
      bookmarked: /^(https?|file):/i.test(a.url) && !!store.findBookmark(a.url),
      canBookmark: /^(https?|file):/i.test(a.url)
    } : null,
    bookmarks: settings.showBookmarkBar ? store.bookmarks().slice(0, 60).map(b => ({ id: b.id, title: b.title, url: b.url })) : [],
    downloads: downloadSummary(),
    protect: { lists: protect.status(), defender: !!protect.defenderPath(), cookiesBlocked, linksCleaned, hardened: app.isPackaged },
    update,
    panel,
    gamingMode,
    immersive: immersive(),
    adblockReady: !!blocker,
    settings: {
      accent: accentNow(),
      style: settings.style, background: settings.background, bgVersion: settings.bgVersion,
      hasUserBg: !!userBgFile(), preferredAI: settings.preferredAI,
      ramLimit: settings.ramLimit, cpuLimit: settings.cpuLimit, netLimit: settings.netLimit, autoSleep: settings.autoSleep,
      adblock: settings.adblock, ytSkip: settings.ytSkip,
      camera: settings.camera, mic: settings.mic, autoPip: settings.autoPip,
      showBookmarkBar: settings.showBookmarkBar, autoUpdate: settings.autoUpdate,
      httpsOnly: settings.httpsOnly, phishingProtect: settings.phishingProtect, scanDownloads: settings.scanDownloads, cloudScan: settings.cloudScan,
      secureDns: settings.secureDns, blockThirdPartyCookies: settings.blockThirdPartyCookies, fingerprintProtect: settings.fingerprintProtect,
      searchEngine: settings.searchEngine, searchEngineName: engine().name, searchSuggest: settings.searchSuggest, hyperWeb: settings.hyperWeb,
      overviewMode: settings.overviewMode, indexUrl: settings.indexUrl,
      language: settings.language || 'auto', languageInfo: i18n.info(),
      cleanLinks: settings.cleanLinks, gpc: settings.gpc, webrtcProtect: settings.webrtcProtect, preconnect: settings.preconnect,
      updateUrl: effectiveUpdateUrl(),
      freezeOnMinimize: settings.freezeOnMinimize,
      clearOnExit: settings.clearOnExit, restoreSession: settings.restoreSession,
      highPerfGpu: settings.highPerfGpu, unlockFps: settings.unlockFps, maxSecurity: settings.maxSecurity,
      gpuProfile: settings.gpuProfile, avolosRam: settings.avolosRam, refererTrim: settings.refererTrim,
      energyMode: settings.energyMode, gameShield: settings.gameShield, gameShieldNet: settings.gameShieldNet,
      shieldGames: avolos.cleanCustomGames(settings.shieldGames).join(', '),
      passwordManager: settings.passwordManager,
      popupBlock: settings.popupBlock, fastTabs: settings.fastTabs, vpnKillSwitch: settings.vpnKillSwitch
    },
    passwords: { count: passwordsReady ? passwords.count() : 0, available: passwordsReady && passwords.available() },
    vpn: vpn.status(),
    sync: { on: settings.syncOn, folder: settings.syncFolder, ...syncState },
    avolos: { energy: energyOn, battery: onBattery, game: shield ? shield.name : null, memFreed: avolosMemFreed, referrers: referrersTrimmed },
    needsRestart: settings.gpuProfile !== bootSettings.gpuProfile || settings.unlockFps !== bootSettings.unlockFps || settings.maxSecurity !== bootSettings.maxSecurity,
    versions: { app: app.getVersion(), chrome: process.versions.chrome, electron: process.versions.electron, engine: avolos.NAME + ' ' + avolos.VERSION }
  };
}

// ------------------------------------------------------------------ Layout
function layout() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  uiView.setBounds({ x: 0, y: 0, width: w, height: h });
  const imm = immersive();
  const panelOpen = !!panel && !imm;
  const cx = imm ? 0 : RAIL_W + (panelOpen ? PANEL_W : 0);
  const cy = imm ? 0 : top();
  const bounds = { x: cx, y: cy, width: Math.max(1, w - cx), height: Math.max(1, h - cy) };

  // Split-Screen: zwei Tabs nebeneinander
  const sa = split && getTab(split.a), sb = split && getTab(split.b);
  const splitOn = !!(split && !imm && sa && sb && sa.view && sb.view && !sa.floating && !sb.floating);
  if (splitOn) {
    const GAP = 8;
    const avail = bounds.width - GAP;
    const lw = Math.round(avail * split.ratio);
    sa.view.setBounds({ x: bounds.x, y: bounds.y, width: Math.max(1, lw), height: bounds.height });
    sb.view.setBounds({ x: bounds.x + lw + GAP, y: bounds.y, width: Math.max(1, avail - lw), height: bounds.height });
    split.geo = { x: bounds.x, y: bounds.y, w: bounds.width, leftW: lw, gap: GAP };
  } else if (split) {
    split.geo = null;
  }

  for (const t of tabs) {
    if (!t.view || t.floating) continue;
    const inPair = splitOn && inSplit(t.id);
    if (!inPair) t.view.setBounds(bounds);
    t.view.setVisible(splitOn ? inPair : t.id === activeId);
  }
  for (const [name, v] of panelViews) {
    const vis = panel === 'web:' + name && !imm;
    if (vis) v.setBounds({ x: RAIL_W, y: top(), width: PANEL_W, height: Math.max(1, h - top()) });
    v.setVisible(vis);
  }
}

// ------------------------------------------------------------------ DevTools-Protokoll (Einfrieren, Netzwerk-Limiter)
function ensureDebugger(wc) {
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
}

async function setFrozen(tab, frozen, reason) {
  if (!tab || !tab.view) return;
  const wc = tab.view.webContents;
  if (!alive(wc) || tab.frozen === frozen) return;
  try {
    ensureDebugger(wc);
    await wc.debugger.sendCommand('Page.setWebLifecycleState', { state: frozen ? 'frozen' : 'active' });
    tab.frozen = frozen;
    tab.freezeReason = frozen ? reason : null;
    pushState();
  } catch { /* sichtbare Seiten lassen sich nicht einfrieren */ }
}

// WebRTC (Video-Chat-Technik) darf die lokale/echte IP-Adresse nicht verraten – auch nicht hinter einem VPN
function applyWebRtcPolicy(wc) {
  // Mit VPN: WebRTC nur noch über den Proxy – sonst könnte ein Video-Chat deine echte IP verraten
  const policy = vpn.isOn() ? 'disable_non_proxied_udp' : settings.webrtcProtect ? 'default_public_interface_only' : 'default';
  try { if (wc && !wc.isDestroyed()) wc.setWebRTCIPHandlingPolicy(policy); } catch {}
}

// ------------------------------------------------------------------ VPN (Tor)
let vpnLast = 'off';
function initVpn() {
  vpn.init({
    dataDir: app.getPath('userData'),
    applyProxy: async (rules) => {
      if (rules) ensurePrivateSession(); // private Tabs sollen den Proxy schon haben, bevor der erste aufgeht
      // auch die Sitzung der Oberfläche (Symbole, Schutzlisten)
      const sess = [mainSes, privateSes, session.defaultSession].filter(Boolean);
      await Promise.all(sess.map(async (ses) => {
        await ses.setProxy(rules ? { proxyRules: rules, proxyBypassRules: '<local>' } : { mode: 'direct' });
        try { await ses.closeAllConnections(); } catch {}
      }));
    },
    onChange: (st) => {
      if (st.status !== vpnLast) {
        if (st.status === 'on') { toast('VPN verbunden – {0}'.replace('{0}', st.locationName), { kind: 'gaming' }); retryBlockedTabs(); }
        else if (st.status === 'error') {
          if (st.blocking) toast('VPN unterbrochen – Internet gesperrt, damit deine echte IP geheim bleibt', { action: 'Ohne VPN weiter', cmd: 'vpnOff' });
          else toast('VPN: {0}'.replace('{0}', st.error || 'Fehler'));
        }
        else if (st.status === 'off' && vpnLast !== 'off') toast('VPN aus');
        vpnLast = st.status;
        allWebContents().forEach(applyWebRtcPolicy);
      }
      pushState();
      // VPN-Seite mit der Erde auf dem Laufenden halten
      for (const wc of internalPages('elektron://start/vpn')) wc.send('internal:vpn-status', vpnPageState());
    }
  });
}
function vpnPageState() {
  return { ...vpn.status(), killSwitch: !!settings.vpnKillSwitch, countries: vpn.LOCATIONS.map(([c, n]) => [c, n]) };
}
// Vor dem ersten Tab: war das VPN zuletzt an, geht bis zur Verbindung nichts über die echte IP ins Netz
async function resumeVpn() {
  if (!settings.vpnOn || !vpn.available()) return;
  if (settings.vpnKillSwitch) { try { await vpn.setBlock(true); } catch {} }
  reloadAfterVpn();
  vpn.start(settings.vpnLocation).catch(() => {});
}
// Seiten, die während des Verbindens nicht laden konnten, einmal neu laden
let vpnReload = false;
function reloadAfterVpn() { vpnReload = true; }
function retryBlockedTabs() {
  if (!vpnReload) return;
  vpnReload = false;
  for (const t of tabs) {
    if (!t.view || !alive(t.view.webContents) || !/^https?:/i.test(t.failedUrl || '')) continue;
    t.view.webContents.loadURL(t.failedUrl).catch(() => {});
  }
}
function vpnToggle(on = !(vpn.status().status === 'on' || vpn.status().status === 'connecting')) {
  settings.vpnOn = on; saveSettings();
  if (on) {
    if (!vpn.available()) { toast('VPN ist in dieser Installation nicht enthalten – bitte Volt neu installieren'); settings.vpnOn = false; return; }
    const go = settings.vpnKillSwitch ? vpn.setBlock(true) : Promise.resolve();
    reloadAfterVpn();
    go.catch(() => {}).then(() => { if (settings.vpnOn) vpn.start(settings.vpnLocation); });
  } else { vpn.setBlock(false).catch(() => {}).then(() => { if (!settings.vpnOn) vpn.stop(); }); }
}
function vpnSetLocation(code) {
  settings.vpnLocation = vpn.validLocation(code); saveSettings();
  if (settings.vpnOn) { reloadAfterVpn(); vpn.start(settings.vpnLocation); }
  else vpnToggle(true);
}
// ------------------------------------------------------------------ Volt Sync
let syncState = { status: 'off', at: 0, error: '', devices: 0 };
let syncTabs = {};
let syncTimer = null;
const SYNC_KEY_FILE = () => path.join(app.getPath('userData'), 'sync-schluessel.dat');
function syncPassword() {
  try { return safeStorage.decryptString(fs.readFileSync(SYNC_KEY_FILE())); } catch { return null; }
}
function syncDeviceKey() {
  if (!settings.syncDevice) { settings.syncDevice = crypto.randomBytes(3).toString('hex'); saveSettings(); }
  return `${voltSync.deviceName()} (${settings.syncDevice})`;
}
function localSyncPayload() {
  const list = tabs.filter(t => !t.private && t.view && alive(t.view.webContents))
    .map(t => ({ url: t.view.webContents.getURL(), title: t.view.webContents.getTitle() }))
    .filter(t => /^https?:/i.test(t.url)).slice(0, 100);
  return {
    bookmarks: store.bookmarks().filter(b => /^https?:/i.test(b.url)).map(b => ({ url: b.url, title: b.title, added: b.created || 0 })),
    removedBookmarks: store.removedBookmarks(),
    passwords: passwordsReady && passwords.available() ? passwords.exportForSync() : [],
    tabs: { [syncDeviceKey()]: { at: Date.now(), name: voltSync.deviceName(), app: 'Volt für Windows', list } }
  };
}
function runSync(quiet = true) {
  if (!settings.syncOn || !settings.syncFolder) return false;
  const pw = syncPassword();
  if (!pw) { syncState = { ...syncState, status: 'error', error: 'Sync-Passwort fehlt – bitte neu verbinden' }; pushState(); return false; }
  try {
    if (!fs.existsSync(settings.syncFolder)) throw new Error('Sync-Ordner nicht gefunden');
    let remote = null;
    try { remote = voltSync.read(settings.syncFolder, pw); }
    catch (e) { if (/Passwort/.test(e.message)) throw e; remote = null; }
    const merged = voltSync.merge(remote, localSyncPayload());
    voltSync.write(settings.syncFolder, pw, merged);
    const nb = store.applySyncedBookmarks(merged.bookmarks, merged.removedBookmarks);
    if (nb) bookmarksChanged();
    if (passwordsReady) passwords.applySync(merged.passwords);
    const me = syncDeviceKey();
    syncTabs = Object.fromEntries(Object.entries(merged.tabs).filter(([k]) => k !== me));
    syncState = { status: 'ok', at: Date.now(), error: '', devices: Object.keys(merged.tabs).length };
    if (!quiet) toast('Volt Sync: alles abgeglichen');
  } catch (e) {
    syncState = { ...syncState, status: 'error', error: String(e.message || e).slice(0, 160) };
    if (!quiet) toast('Volt Sync: ' + syncState.error);
  }
  pushState();
  return syncState.status === 'ok';
}
async function syncConnect(password) {
  password = String(password || '');
  if (password.length < 8) { toast('Das Sync-Passwort braucht mindestens 8 Zeichen'); return; }
  if (!safeStorage.isEncryptionAvailable()) { toast('Die Windows-Verschlüsselung ist nicht verfügbar'); return; }
  const r = await dialog.showOpenDialog(win, { title: 'Ordner für Volt Sync wählen (z. B. OneDrive oder Google Drive)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return;
  const folder = r.filePaths[0];
  try { voltSync.read(folder, password); }
  catch (e) { toast(/Passwort/.test(e.message) ? 'In diesem Ordner liegt schon eine Sync-Datei mit einem anderen Passwort' : 'Die Sync-Datei in diesem Ordner ist nicht lesbar'); return; }
  fs.writeFileSync(SYNC_KEY_FILE(), safeStorage.encryptString(password));
  settings.syncFolder = folder; settings.syncOn = true; saveSettings();
  if (runSync(true)) toast('Volt Sync verbunden – mach das auf deinen anderen Geräten mit demselben Ordner und Passwort');
  startSyncTimer();
}
function syncDisconnect() {
  settings.syncOn = false; saveSettings();
  try { fs.rmSync(SYNC_KEY_FILE(), { force: true }); } catch {}
  syncState = { status: 'off', at: 0, error: '', devices: 0 }; syncTabs = {};
  clearInterval(syncTimer);
  toast('Volt Sync getrennt – die Datei im Cloud-Ordner bleibt erhalten');
  pushState();
}
function startSyncTimer() {
  clearInterval(syncTimer);
  if (settings.syncOn) syncTimer = setInterval(() => runSync(true), 5 * 60000);
}
function showSyncTabsMenu() {
  const devs = Object.entries(syncTabs);
  const items = devs.length ? devs.flatMap(([k, d]) => [
    { label: `${d.name || k} · ${new Date(d.at).toLocaleString(i18n.current().code)}`, enabled: false },
    ...(d.list || []).slice(0, 25).map(t => ({ label: '   ' + String(t.title || t.url).slice(0, 70), click: () => createTab(t.url) })),
    { type: 'separator' }
  ]) : [{ label: T('Noch keine anderen Geräte – richte Volt Sync dort mit demselben Ordner und Passwort ein.'), enabled: false }];
  Menu.buildFromTemplate(items).popup({ window: win });
}

function showVpnMenu() {
  const st = vpn.status();
  const on = st.status === 'on' || st.status === 'connecting';
  const statusText = st.status === 'on' ? `Verbunden – ${st.locationName}`
    : st.status === 'connecting' ? `Verbinde … ${st.percent} %`
    : st.status === 'error' ? `Fehler: ${st.error}` : 'Nicht verbunden';
  Menu.buildFromTemplate([
    { label: T(statusText), enabled: false },
    { label: T(on ? 'VPN ausschalten' : 'VPN einschalten'), click: () => vpnToggle(!on) },
    { type: 'separator' },
    { label: T('Standort'), enabled: false },
    ...vpn.LOCATIONS.map(([code, name]) => ({
      label: `${vpn.FLAGS[code] || ''}  ${T(name)}`, type: 'radio', checked: settings.vpnLocation === code,
      click: () => vpnSetLocation(code)
    })),
    { type: 'separator' },
    { label: T('Kostenlos über das Tor-Netzwerk – langsamer als normales Surfen, manche Seiten blockieren Tor.'), enabled: false }
  ]).popup({ window: win });
}

// Wirksames Bandbreiten-Limit (KB/s) für eine Seite – 0 = keins.
// Der Spiel-Schutz drosselt nur Tabs, nicht die Seitenleiste (Discord-Sprachkanal läuft weiter).
function netLimitKbs(wc) {
  let kbs = settings.netLimit.enabled ? Math.max(1, settings.netLimit.kbs) : 0;
  if (shield && settings.gameShieldNet && !isPanelWc(wc)) kbs = kbs ? Math.min(kbs, avolos.SHIELD_NET_KBS) : avolos.SHIELD_NET_KBS;
  return kbs;
}
function isPanelWc(wc) {
  for (const v of panelViews.values()) if (v.webContents === wc) return true;
  return false;
}

async function applyNetLimit(wc) {
  if (!alive(wc)) return;
  const kbs = netLimitKbs(wc);
  const on = kbs > 0;
  if (!on && !wc.debugger.isAttached()) return;
  try {
    ensureDebugger(wc);
    if (on) {
      const bps = kbs * 1024;
      await wc.debugger.sendCommand('Network.enable');
      await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
        offline: false, latency: 0, downloadThroughput: bps, uploadThroughput: bps
      });
    } else {
      await wc.debugger.sendCommand('Network.emulateNetworkConditions', {
        offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1
      });
      await wc.debugger.sendCommand('Network.disable');
    }
  } catch { /* ignorieren */ }
}

function allWebContents() {
  const list = [];
  for (const t of tabs) if (t.view && alive(t.view.webContents)) list.push(t.view.webContents);
  for (const v of panelViews.values()) if (alive(v.webContents)) list.push(v.webContents);
  for (const wc of popups) if (alive(wc)) list.push(wc);
  return list;
}

// ------------------------------------------------------------------ Tabs
function newTabView(isPrivate = false) {
  return new WebContentsView({
    webPreferences: {
      partition: isPrivate ? PRIVATE_PARTITION : PARTITION,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: true,
      nodeIntegrationInSubFrames: true, // nur damit der Schutz (preload-internal.js) auch in iframes läuft – Node bleibt aus (Sandbox)
      spellcheck: true,
      plugins: true // eingebauter PDF-Viewer
    }
  });
}

// Vorbereiteter neuer Tab: Die Startseite ist schon fertig geladen, Strg+T zeigt sie sofort
let warmView = null;
let warmTimer = null;
function warmAllowed() {
  return settings.fastTabs && !quitting && win && !win.isDestroyed() && !gamingMode && !shield && !energyOn &&
    os.totalmem() > 6e9 && !avolos.memoryPressure(os.freemem(), os.totalmem()) &&
    !(settings.ramLimit.enabled && stats.ram > settings.ramLimit.mb * 0.8);
}
function scheduleWarm(ms = 1200) {
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => {
    if (warmView || !warmAllowed()) return;
    const v = newTabView(false);
    warmView = v;
    v.setVisible(false);
    v.webContents.loadURL(HOME).catch(() => { if (warmView === v) dropWarm(); });
  }, ms);
}
function dropWarm() {
  const v = warmView;
  warmView = null;
  if (v) { try { if (alive(v.webContents)) v.webContents.close(); } catch {} }
}
function takeWarm() {
  const v = warmView;
  if (!v || !alive(v.webContents) || v.webContents.isLoading() || v.webContents.getURL() !== HOME) return null;
  if (v.webContents.isCrashed()) { dropWarm(); return null; }
  warmView = null;
  return v;
}

function spawnView(tab, warm = null) {
  if (tab.private) ensurePrivateSession();
  const view = warm || newTabView(!!tab.private);
  win.contentView.addChildView(view);
  tab.view = view;
  tab.discarded = false;
  tab.frozen = false;
  tab.crashed = false;
  wireWebContents(view.webContents, tab);
  if (!tab.private) extmod.addTab(view.webContents);
  applyNetLimit(view.webContents);
  return view;
}

function createTab(url = HOME, opts = {}) {
  const { activate = true, lazy = false, title = 'Neuer Tab', index } = opts;
  const isPrivate = !!opts.private;
  if (isPrivate && url === HOME) url = HOME + '?private=1';
  const tab = {
    id: nextId++, url, title, favicon: null, loading: false, audible: false,
    muted: false, frozen: false, freezeReason: null, discarded: false, crashed: false,
    lastActive: Date.now(), view: null, memMB: 0, cpu: 0, floating: null, private: isPrivate
  };
  const cur = tabs.findIndex(t => t.id === activeId);
  const at = typeof index === 'number' ? index : (cur >= 0 ? cur + 1 : tabs.length);
  tabs.splice(Math.min(at, tabs.length), 0, tab);
  if (lazy && !activate) {
    tab.discarded = true;
  } else {
    const warm = url === HOME && !isPrivate ? takeWarm() : null;
    spawnView(tab, warm);
    if (warm) { tab.title = warm.webContents.getTitle() || title; applyAccentToStart(warm.webContents); }
    else tab.view.webContents.loadURL(url);
    if (!isPrivate) scheduleWarm();
  }
  if (activate) activateTab(tab.id);
  else { layout(); pushState(); }
  return tab;
}

function activateTab(id) {
  const tab = getTab(id);
  if (!tab) return;
  if (tab.floating) { tab.floating.win.show(); tab.floating.win.focus(); return; }
  const prev = activeTab();
  if (prev && prev !== tab) prev.lastActive = Date.now();
  if (split && !inSplit(id)) split = null;
  if (prev && prev !== tab && prev.view && alive(prev.view.webContents)) {
    try { prev.view.webContents.stopFindInPage('clearSelection'); } catch {}
    if (uiView) uiView.webContents.send('find-close');
  }
  hideSuggest();
  activeId = id;
  // Video beim Tab-Wechsel automatisch ausklappen (Bild-in-Bild)
  if (settings.autoPip && prev && prev !== tab && prev.audible && !prev.floating && !isShown(prev)) {
    pipTab(prev, { silent: true, onlyEnter: true });
  }
  tab.lastActive = Date.now();
  if (tab.discarded || !tab.view) {
    spawnView(tab);
    tab.view.webContents.loadURL(tab.url);
  } else if (tab.crashed) {
    tab.crashed = false;
    tab.view.webContents.reload();
  }
  layout();
  if (tab.frozen) setFrozen(tab, false);
  if (tab.view && !tab.private) extmod.selectTab(tab.view.webContents);
  if (tab.url.startsWith(HOME) && !/^elektron:\/\/start\/(error|search|design)/.test(tab.url)) focusAddress();
  else if (tab.view) tab.view.webContents.focus();
  pushState();
}

function destroyView(view) {
  try { win.contentView.removeChildView(view); } catch {}
  try { if (alive(view.webContents)) view.webContents.close(); } catch {}
}

function closeTab(id) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx < 0) return;
  const tab = tabs[idx];
  if (!tab.url.startsWith(HOME)) closedStack.push({ url: tab.url, title: tab.title, index: idx });
  if (closedStack.length > 25) closedStack.shift();
  tabs.splice(idx, 1);
  setTimeout(() => forgetIfUnused(tab.url), 1500);
  if (inSplit(id)) {
    const other = split.a === id ? split.b : split.a;
    split = null;
    if (activeId === id) activeId = other;
  }
  if (tab.floating) {
    const f = tab.floating;
    tab.floating = null;
    try { f.win.contentView.removeChildView(tab.view); } catch {}
    closeFloatWindow(f);
  }
  if (tab.view) destroyView(tab.view);
  if (tab.private && privateSes && !tabs.some(t => t.private)) {
    privateSes.clearStorageData().catch(() => {});
    privateSes.clearCache().catch(() => {});
    favicons.forgetScope('privat');
  }
  if (!tabs.length) { createTab(HOME); return; }
  if (activeId === id || !getTab(activeId)) {
    const candidates = tabs.filter(t => !t.floating);
    const next = candidates[Math.min(idx, candidates.length - 1)];
    if (next) activateTab(next.id); else createTab(HOME);
  } else { layout(); pushState(); }
}

function discardTab(tab) {
  if (!tab.view || isShown(tab)) return;
  destroyView(tab.view);
  tab.view = null;
  tab.discarded = true;
  tab.frozen = false;
  tab.loading = false;
  tab.audible = false;
  pushState();
}

// ------------------------------------------------------------------ Eigene Designs (Seiten & Oberfläche)
const STYLE_MAX = 64 * 1024;
function styleHost(url) { return hostOf(url).replace(/^www\./, ''); }
function cleanStyles() {
  const src = settings.siteStyles && typeof settings.siteStyles === 'object' && !Array.isArray(settings.siteStyles) ? settings.siteStyles : {};
  const out = {};
  for (const [h, css] of Object.entries(src).slice(0, 300)) {
    if (/^[a-z0-9.-]{1,253}$/.test(h) && typeof css === 'string' && css.trim()) out[h] = css.slice(0, STYLE_MAX);
  }
  settings.siteStyles = out;
  settings.uiCss = typeof settings.uiCss === 'string' ? settings.uiCss.slice(0, STYLE_MAX) : '';
}
cleanStyles();
// Design einer Seite: gilt auch für Unterseiten (youtube.com → m.youtube.com)
function siteCss(url) {
  const parts = styleHost(url).split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const css = settings.siteStyles[parts.slice(i).join('.')];
    if (css) return css;
  }
  return '';
}
async function applySiteStyle(wc) {
  if (!alive(wc)) return;
  const old = wc.__voltCss;
  wc.__voltCss = null;
  if (old) { try { await wc.removeInsertedCSS(old); } catch {} }
  const url = wc.getURL();
  if (!/^https?:/i.test(url)) return;
  const css = siteCss(url);
  if (!css) return;
  try { wc.__voltCss = await wc.insertCSS(css); } catch {}
}
async function applyUiStyle() {
  if (!uiView || !alive(uiView.webContents)) return;
  const wc = uiView.webContents;
  const old = wc.__voltCss;
  wc.__voltCss = null;
  if (old) { try { await wc.removeInsertedCSS(old); } catch {} }
  // Notausgang: „Volt --ohne-design“ startet ohne eigenes Oberflächen-Design
  if (!settings.uiCss.trim() || process.argv.includes('--ohne-design')) return;
  try { wc.__voltCss = await wc.insertCSS(settings.uiCss); } catch {}
}
function applyAllStyles() {
  for (const t of tabs) if (t.view && alive(t.view.webContents)) applySiteStyle(t.view.webContents);
  applyUiStyle();
}
function saveSiteStyle(host, css) {
  host = host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#:].*$/, '').replace(/^www\./, '');
  if (!/^[a-z0-9.-]{1,253}$/.test(host) || !host.includes('.')) return false;
  if (css.trim()) settings.siteStyles[host] = css.slice(0, STYLE_MAX);
  else delete settings.siteStyles[host];
  saveSettings();
  applyAllStyles();
  return true;
}

// ------------------------------------------------------------------ Split-Screen
function ensureLoaded(tab) {
  if (tab.discarded || !tab.view) { spawnView(tab); tab.view.webContents.loadURL(tab.url); }
  if (tab.frozen) setFrozen(tab, false);
}

function startSplit(otherId) {
  const cur = activeTab();
  if (!cur) return;
  let other = otherId != null ? getTab(otherId) : null;
  if (!other || other === cur) {
    // zuletzt benutzten anderen Tab nehmen – sonst neuen Tab öffnen
    other = tabs.filter(t => t !== cur && !t.floating).sort((a, b) => b.lastActive - a.lastActive)[0];
    if (!other) other = createTab(HOME, { activate: false });
  }
  if (other.floating) dockTab(other.id, { activate: false });
  ensureLoaded(cur);
  ensureLoaded(other);
  const ci = tabs.indexOf(cur), oi = tabs.indexOf(other);
  split = ci <= oi ? { a: cur.id, b: other.id, ratio: 0.5 } : { a: other.id, b: cur.id, ratio: 0.5 };
  layout();
  pushState();
  toast('Split-Screen an – Trennlinie ziehen zum Anpassen');
}

function toggleSplit(otherId) {
  if (split && otherId == null) { endSplit(); return; }
  startSplit(otherId);
}

function endSplit() {
  if (!split) return;
  split = null;
  layout();
  const t = activeTab();
  if (t && t.view) t.view.webContents.focus();
  pushState();
}

function swapSplit() {
  if (!split) return;
  split = { ...split, a: split.b, b: split.a, ratio: 1 - split.ratio };
  layout();
  pushState();
}

function setSplitRatio(r) {
  if (!split) return;
  const n = Number(r);
  if (!Number.isFinite(n)) return;
  split.ratio = Math.min(0.8, Math.max(0.2, n));
  layout();
  pushState();
}

function setSplitDragging(on) {
  if (splitDragging === on) return;
  splitDragging = on;
  if (on) {
    // Oberfläche kurz nach oben holen, damit sie die Maus beim Ziehen behält
    uiView.setBackgroundColor('#00000000');
    win.contentView.addChildView(uiView);
  } else {
    uiView.setBackgroundColor('#0b0b0f');
    for (const t of tabs) if (t.view && !t.floating) win.contentView.addChildView(t.view);
    for (const v of panelViews.values()) win.contentView.addChildView(v);
  }
  layout();
  pushState();
}

// ------------------------------------------------------------------ Bild-in-Bild (Video ausklappen)
const PIP_JS = `(async (onlyEnter) => {
  try {
    if (document.pictureInPictureElement) {
      if (onlyEnter) return 'ok';
      await document.exitPictureInPicture();
      return 'exit';
    }
    const vids = Array.from(document.querySelectorAll('video')).filter(v => v.readyState > 0);
    if (!vids.length) return 'none';
    vids.sort((a, b) => (Number(!b.paused) - Number(!a.paused)) ||
      (b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight));
    const v = vids[0];
    if (onlyEnter && v.paused) return 'none';
    v.removeAttribute('disablepictureinpicture');
    v.disablePictureInPicture = false;
    await v.requestPictureInPicture();
    return 'ok';
  } catch (e) { return 'err:' + e.message; }
})`;

async function pipTab(tab, { silent = false, onlyEnter = false } = {}) {
  if (!tab || !tab.view || !alive(tab.view.webContents)) return;
  if (tab.frozen) await setFrozen(tab, false);
  const wc = tab.view.webContents;
  let frames;
  try { frames = wc.mainFrame.framesInSubtree; } catch { frames = [wc.mainFrame]; }
  let res = 'none';
  for (const fr of frames) {
    try {
      const r = await fr.executeJavaScript(`${PIP_JS}(${onlyEnter})`, true);
      if (r === 'ok' || r === 'exit') { res = r; break; }
      if (typeof r === 'string' && r.startsWith('err') && res === 'none') res = r;
    } catch { /* Frame nicht erreichbar */ }
  }
  if (silent) return;
  if (res === 'none') toast('Auf dieser Seite läuft kein Video');
  else if (res.startsWith('err')) toast('Dieses Video lässt sich nicht ausklappen');
}

// ------------------------------------------------------------------ Schwebende Fenster
function floatTab(id) {
  const tab = getTab(id);
  if (!tab || tab.floating) return;
  ensureLoaded(tab);
  if (inSplit(id)) split = null;

  const [wx, wy] = win.getPosition();
  const [ww] = win.getSize();
  const fw = new BaseWindow({
    width: 560, height: 350, x: Math.max(0, wx + ww - 600), y: wy + 130,
    minWidth: 260, minHeight: 170, frame: false, alwaysOnTop: true,
    title: tab.title || APP_NAME, icon: ICON, backgroundColor: '#0b0b0f'
  });
  fw.setAlwaysOnTop(true, 'screen-saver');
  fw.setVisibleOnAllWorkspaces?.(true);

  const bar = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload-float.js'), contextIsolation: true, sandbox: true }
  });
  bar.setBackgroundColor('#0b0b0f');
  bar.webContents.loadURL(uiUrl('float.html'));
  bar.webContents.on('will-navigate', (e) => e.preventDefault());

  try { win.contentView.removeChildView(tab.view); } catch {}
  fw.contentView.addChildView(tab.view);
  fw.contentView.addChildView(bar);
  tab.view.setVisible(true);

  const f = { win: fw, bar, tab, fs: false, pinned: true };
  tab.floating = f;
  floatsByBar.set(bar.webContents.id, f);
  fw.on('resize', () => layoutFloat(f));
  fw.on('closed', () => {
    floatsByBar.delete(f.barId);
    try { if (alive(bar.webContents)) bar.webContents.close(); } catch {}
    if (tab.floating === f) { tab.floating = null; closeTab(tab.id); }
  });
  f.barId = bar.webContents.id;
  bar.webContents.on('did-finish-load', () => sendFloatInfo(f));
  layoutFloat(f);

  if (activeId === id) {
    const next = tabs.filter(t => !t.floating).sort((a, b) => b.lastActive - a.lastActive)[0];
    if (next) activateTab(next.id); else createTab(HOME);
  } else { layout(); pushState(); }
  toast('Tab schwebt jetzt über allen Fenstern');
}

function layoutFloat(f) {
  if (!f || f.win.isDestroyed() || !f.tab.view) return;
  const [w, h] = f.win.getContentSize();
  const BAR = 30;
  if (f.fs) {
    f.bar.setVisible(false);
    f.tab.view.setBounds({ x: 0, y: 0, width: w, height: h });
  } else {
    f.bar.setVisible(true);
    f.bar.setBounds({ x: 0, y: 0, width: w, height: BAR });
    f.tab.view.setBounds({ x: 0, y: BAR, width: w, height: Math.max(1, h - BAR) });
  }
}

function sendFloatInfo(f) {
  if (!f || !alive(f.bar.webContents)) return;
  f.bar.webContents.send('info', {
    title: f.tab.title, favicon: tabIconUrl(f.tab), accent: accentNow(),
    opacity: Math.round(f.win.getOpacity() * 100), pinned: f.pinned
  });
  try { f.win.setTitle(f.tab.title || APP_NAME); } catch {}
}

function closeFloatWindow(f) {
  floatsByBar.delete(f.barId);
  try { if (alive(f.bar.webContents)) f.bar.webContents.close(); } catch {}
  try { if (!f.win.isDestroyed()) f.win.destroy(); } catch {}
}

function dockTab(id, { activate = true } = {}) {
  const tab = getTab(id);
  if (!tab || !tab.floating) return;
  const f = tab.floating;
  tab.floating = null;
  try { f.win.contentView.removeChildView(tab.view); } catch {}
  win.contentView.addChildView(tab.view);
  closeFloatWindow(f);
  if (activate) activateTab(id); else { layout(); pushState(); }
}

ipcMain.on('float:cmd', (e, name, arg) => {
  const f = floatsByBar.get(e.sender.id);
  if (!f || f.win.isDestroyed()) return;
  switch (name) {
    case 'opacity': f.win.setOpacity(Math.min(1, Math.max(0.2, Number(arg) / 100 || 1))); break;
    case 'pin':
      f.pinned = !f.pinned;
      f.win.setAlwaysOnTop(f.pinned, 'screen-saver');
      sendFloatInfo(f);
      break;
    case 'dock': dockTab(f.tab.id); win.focus(); break;
    case 'close': closeTab(f.tab.id); break;
    case 'pip': pipTab(f.tab); break;
  }
});

function reopenClosed() {
  const last = closedStack.pop();
  if (last) createTab(last.url, { index: last.index });
}

function cycleTab(dir) {
  if (tabs.length < 2) return;
  const idx = tabs.findIndex(t => t.id === activeId);
  activateTab(tabs[(idx + dir + tabs.length) % tabs.length].id);
}

function moveTab(id, toIndex) {
  const idx = tabs.findIndex(t => t.id === id);
  if (idx < 0) return;
  const [t] = tabs.splice(idx, 1);
  tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, t);
  pushState();
}

function navigate(text) {
  const url = toURL(text);
  const tab = activeTab();
  if (!url || !tab) return;
  if (!tab.view) spawnView(tab);
  tab.url = url;
  tab.view.webContents.loadURL(url);
  tab.view.webContents.focus();
  pushState();
}

function setZoom(delta) {
  const tab = activeTab();
  if (!tab || !tab.view) return;
  const wc = tab.view.webContents;
  wc.setZoomLevel(delta === 0 ? 0 : Math.max(-5, Math.min(5, wc.getZoomLevel() + delta * 0.5)));
  pushState();
}

function focusAddress() {
  if (!uiView) return;
  uiView.webContents.focus();
  uiView.webContents.send('focus-address');
}

function setUserFullscreen(on) {
  userFullscreen = on;
  win.setFullScreen(on || htmlFullscreen);
  layout();
  pushState();
}

// ------------------------------------------------------------------ WebContents verdrahten (Tabs & Seitenleiste)
function wireWebContents(wc, tab) {
  // Schild-Zähler pro Seite zurücksetzen, sobald eine neue Seite geladen wird
  if (tab) wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) { tab.shieldAds = 0; tab.shieldCookies = 0; } });
  protectWebContents(wc);
  wc.setWindowOpenHandler(({ url, disposition }) => {
    const from = wc.getURL();
    if (!guard.mayNavigate(from, url)) return { action: 'deny' };
    if (isAdPopup(url, from)) { countBlocked(); return { action: 'deny' }; }
    if (popupBlocked(wc, from)) { offerPopup(url, tab); return { action: 'deny' }; }
    if (disposition === 'new-window') {
      // echte Popups (z. B. Login-Fenster) behalten window.opener
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520, height: 720, autoHideMenuBar: true, icon: ICON,
          backgroundColor: '#0b0b0f', title: APP_NAME
        }
      };
    }
    if (/^(https?|elektron|chrome-extension):/i.test(url)) createTab(url, { activate: disposition !== 'background-tab', private: !!(tab && tab.private) });
    return { action: 'deny' };
  });

  try { wc.setWebRTCIPHandlingPolicy('default_public_interface_only'); } catch {}
  wc.on('did-create-window', (child) => wirePopup(child, tab));
  wc.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && !input.isAutoRepeat) gestures.touch(wc.id);
    if (handleShortcut(input)) e.preventDefault();
  });
  wc.on('context-menu', (e, p) => showContextMenu(wc, p, tab));
  wc.on('dom-ready', () => injectYouTubeSkipper(wc));
  applyWebRtcPolicy(wc);
  // Schneller: Verbindung zum Ziel schon aufbauen, während die Maus auf einem Link liegt
  let lastPre = '';
  wc.on('update-target-url', (e, url) => {
    if (!url || !/^https?:/i.test(url) || !settings.preconnect || (tab && tab.private)) return;
    let origin = '';
    try { origin = new URL(url).origin; } catch { return; }
    if (origin === lastPre) return;
    lastPre = origin;
    try { wc.session.preconnect({ url: origin, numSockets: 1 }); } catch {}
  });

  if (!tab) return; // Seitenleisten-Panel

  wc.on('dom-ready', () => applySiteStyle(wc)); // eigene Designs (start/design.html)

  // Im Split-Screen: angeklickte Seite wird zum aktiven Tab
  wc.on('focus', () => {
    if (inSplit(tab.id) && activeId !== tab.id) { activeId = tab.id; tab.lastActive = Date.now(); pushState(); }
  });
  wc.on('page-title-updated', (e, title) => {
    tab.title = title || tab.title;
    if (!tab.private && title) store.updateTitle(wc.getURL(), title);
    if (tab.floating) sendFloatInfo(tab.floating);
    pushState();
  });
  wc.on('found-in-page', (e, r) => {
    if (tab.id === activeId && uiView) uiView.webContents.send('find-result', { active: r.activeMatchOrdinal, matches: r.matches });
  });
  wc.on('page-favicon-updated', (e, favs) => {
    tab.favicon = favs && favs[0] ? favs[0] : null;
    if (tab.favicon && !tab.private) favicons.remember(wc.getURL(), tab.favicon);
    if (tab.floating) sendFloatInfo(tab.floating);
    pushState();
  });
  wc.on('did-start-loading', () => { tab.loading = true; pushState(); });
  wc.on('did-stop-loading', () => { tab.loading = false; pushState(); });
  wc.on('did-navigate', (e, url) => {
    if (/^https:/i.test(url)) upgraded.delete(wc.id);
    pendingBlock.delete(wc.id);
    if (/^https?:/i.test(url)) tab.failedUrl = null;
    const prevUrl = tab.url;
    tab.url = url;
    if (siteKey(prevUrl) !== siteKey(url)) setTimeout(() => forgetIfUnused(prevUrl), 1500);
    if (!tab.private && /^https?:/i.test(url)) flows.event('page', { url });
    tab.favicon = url.startsWith('elektron:') ? null : tab.favicon;
    if (!tab.private) store.addVisit(url, wc.getTitle());
    pushState();
  });
  wc.on('did-navigate-in-page', (e, url, isMain) => {
    if (!isMain) return;
    tab.url = url;
    if (!tab.private) store.addVisit(url, wc.getTitle());
    pushState();
  });
  wc.on('did-finish-load', () => {
    if (!wc.__perfDone) { wc.__perfDone = true; perf('first-page ' + wc.getURL().slice(0, 40)); }
    if (wc.getURL().startsWith('elektron://start')) applyAccentToStart(wc);
  });
  wc.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain) return;
    if (handleProtectedFailure(wc, code, url)) return;
    if (code === -3 || url.startsWith('elektron:')) return;
    tab.failedUrl = url;
    const err = `elektron://start/error.html?u=${encodeURIComponent(url)}&c=${code}&d=${encodeURIComponent(desc)}`;
    wc.loadURL(err);
  });
  wc.on('audio-state-changed', (e) => { tab.audible = !!e.audible; pushState(); });
  wc.on('render-process-gone', (e, details) => {
    if (details.reason === 'clean-exit') return;
    tab.crashed = true;
    tab.title = 'Tab abgestürzt – klicken zum Neuladen';
    pushState();
  });
  wc.on('enter-html-full-screen', () => {
    if (tab.floating) { tab.floating.fs = true; tab.floating.win.setFullScreen(true); layoutFloat(tab.floating); return; }
    htmlFullscreen = true;
    win.setFullScreen(true);
    layout(); pushState();
  });
  wc.on('leave-html-full-screen', () => {
    if (tab.floating) { tab.floating.fs = false; tab.floating.win.setFullScreen(false); layoutFloat(tab.floating); return; }
    htmlFullscreen = false;
    if (!userFullscreen) win.setFullScreen(false);
    layout(); pushState();
  });
}

// ------------------------------------------------------------------ Wächter: interne Seiten, Popups, Klicks
const gestures = new guard.Gestures();
const popups = new Set(); // webContents echter Popup-Fenster (z. B. Anmelde-Fenster)
// Die Seite meldet echte Klicks (preload-internal.js) – ohne Klick darf sie keine Fenster öffnen
ipcMain.on('gesture', (e) => gestures.touch(e.sender.id));

function protectWebContents(wc) {
  const id = wc.id;
  // Webseiten dürfen nicht auf Volts eigene Seiten oder Dateien des PCs wechseln – auch nicht in einem iframe
  wc.on('will-frame-navigate', (d) => {
    if (!/^(elektron|elektron-ui|file):/i.test(d.url)) return;
    let from = '';
    try { from = (d.initiator && d.initiator.url) || (d.frame && d.frame.url) || ''; } catch {}
    // Im iframe hat eine eigene Seite nie etwas zu suchen
    if (!d.isMainFrame || !guard.mayNavigate(from, d.url)) d.preventDefault();
  });
  wc.on('will-redirect', (d) => { if (/^(elektron|elektron-ui|file):/i.test(d.url)) d.preventDefault(); });
  wc.once('destroyed', () => { gestures.forget(id); popups.delete(wc); });
}
function popupBlocked(wc, from) {
  if (!settings.popupBlock || /^(elektron|chrome-extension):/i.test(from)) return false;
  return !gestures.consume(wc.id);
}
let blockedPopup = null;
function offerPopup(url, tab) {
  countBlocked();
  if (!guard.webLink(url)) return;
  blockedPopup = { url, private: !!(tab && tab.private) };
  toast('Popup blockiert: {0}'.replace('{0}', hostOf(url)), { action: 'Öffnen', cmd: 'openPopup' });
}
// Popup-Fenster bekommen denselben Schutz wie Tabs und zeigen immer, von welcher Seite sie stammen
function wirePopup(child, tab) {
  const wc = child.webContents;
  popups.add(wc);
  protectWebContents(wc);
  applyWebRtcPolicy(wc);
  const isPrivate = !!(tab && tab.private);
  const title = () => {
    if (child.isDestroyed() || !alive(wc)) return;
    const url = displayURL(wc.getURL());
    const mark = /^http:/i.test(url) && !protect.isLocalHost(hostOf(url)) ? '⚠ ' : '';
    child.setTitle(`${mark}${hostOf(url) || APP_NAME} – ${wc.getTitle() || APP_NAME}`);
  };
  child.on('page-title-updated', (e) => { e.preventDefault(); title(); });
  wc.on('did-navigate', (_e, url) => {
    if (/^https:/i.test(url)) upgraded.delete(wc.id);
    pendingBlock.delete(wc.id);
    title();
  });
  wc.on('before-input-event', (_e, input) => { if (input.type === 'keyDown' && !input.isAutoRepeat) gestures.touch(wc.id); });
  wc.on('did-fail-load', (_e, code, _desc, url, isMain) => { if (isMain) handleProtectedFailure(wc, code, url); });
  // Weitere Fenster aus einem Popup nur als normaler Tab
  wc.setWindowOpenHandler(({ url }) => {
    if (!guard.webLink(url)) return { action: 'deny' };
    if (isAdPopup(url, wc.getURL())) { countBlocked(); return { action: 'deny' }; }
    if (popupBlocked(wc, wc.getURL())) { offerPopup(url, tab); return { action: 'deny' }; }
    createTab(url, { private: isPrivate });
    return { action: 'deny' };
  });
  title();
}

const BACKGROUNDS = ['neon', 'schlicht', 'nebel', 'galaxie', 'berge', 'aurora', 'wellen', 'eigenes'];
const accentNow = () => (settings.style === 'normal' ? settings.accentNormal : settings.accent);
function lookInfo() {
  return { accent: accentNow(), style: settings.style, background: settings.background, bgVersion: settings.bgVersion, search: { name: engine().name, url: engine().url } };
}
function applyAccentToStart(wc) {
  if (!alive(wc)) return;
  wc.send('internal:look-changed', lookInfo());
}
function lookChanged() {
  for (const t of tabs) if (t.view && alive(t.view.webContents) && t.url.startsWith('elektron://start')) applyAccentToStart(t.view.webContents);
  if (warmView && alive(warmView.webContents)) applyAccentToStart(warmView.webContents);
  for (const f of floatsByBar.values()) sendFloatInfo(f);
  userBg = undefined;
  pushState();
}
let userBg; // Pfad des eigenen Hintergrunds – nicht bei jeder Änderung den Ordner durchsuchen
function userBgFile() {
  if (userBg !== undefined) return userBg;
  userBg = findUserBg();
  return userBg;
}
function findUserBg() {
  try {
    const f = fs.readdirSync(app.getPath('userData')).find(n => /^hintergrund\.(png|jpe?g|webp|gif)$/i.test(n));
    return f ? path.join(app.getPath('userData'), f) : null;
  } catch { return null; }
}
async function chooseBackground() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Eigenes Hintergrundbild wählen',
    filters: [{ name: 'Bilder', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
    properties: ['openFile']
  });
  if (r.canceled || !r.filePaths[0]) return;
  const src = r.filePaths[0];
  if (fs.statSync(src).size > 25 * 1024 * 1024) { toast('Das Bild ist zu groß (max. 25 MB)'); return; }
  const old = userBgFile();
  if (old) try { fs.unlinkSync(old); } catch {}
  fs.copyFileSync(src, path.join(app.getPath('userData'), 'hintergrund' + path.extname(src).toLowerCase()));
  userBg = undefined;
  settings.background = 'eigenes';
  settings.bgVersion = Date.now();
  saveSettings();
  lookChanged();
}
function setStyle(style) {
  if (!['gaming', 'normal'].includes(style) || settings.style === style) return;
  settings.style = style;
  if (style === 'normal' && gamingMode) setGamingMode(false);
  if (style === 'normal' && settings.background === 'neon') settings.background = 'schlicht';
  if (style === 'gaming' && settings.background === 'schlicht') settings.background = 'neon';
  saveSettings();
  lookChanged();
  toast(style === 'normal' ? 'Normaler Browser – Gaming-Elemente sind ausgeblendet' : 'Gaming-Browser ist zurück 🎮');
}

function showContextMenu(wc, p, tab) {
  const t = [];
  if (p.misspelledWord) {
    const sugg = (p.dictionarySuggestions || []).slice(0, 5);
    for (const w of sugg) t.push({ label: w, click: () => wc.replaceMisspelling(w) });
    if (!sugg.length) t.push({ label: 'Keine Vorschläge', enabled: false });
    t.push({ label: 'Zum Wörterbuch hinzufügen', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) },
      { type: 'separator' });
  }
  if (p.linkURL && guard.mayNavigate(wc.getURL(), p.linkURL)) {
    t.push(
      { label: 'Link in neuem Tab öffnen', click: () => createTab(p.linkURL, { activate: false, private: !!(tab && tab.private) }) },
      { label: 'Link in privatem Tab öffnen', click: () => createTab(p.linkURL, { private: true }) },
      { label: 'Link im Split-Screen öffnen', click: () => { const nt = createTab(p.linkURL, { activate: false }); startSplit(nt.id); } },
      { label: 'Link kopieren', click: () => clipboard.writeText(p.linkURL) },
      { type: 'separator' }
    );
  }
  if (p.mediaType === 'image' && p.srcURL && (guard.webImage(p.srcURL) || p.srcURL.startsWith('blob:'))) {
    t.push(
      { label: 'Bild in neuem Tab öffnen', enabled: guard.webImage(p.srcURL), click: () => createTab(p.srcURL, { activate: false }) },
      { label: 'Bild kopieren', click: () => wc.copyImageAt(p.x, p.y) },
      { label: 'Bild speichern …', click: () => wc.downloadURL(p.srcURL) },
      { type: 'separator' }
    );
  }
  if (p.isEditable) {
    t.push(
      { label: 'Ausschneiden', enabled: p.editFlags.canCut, click: () => wc.cut() },
      { label: 'Kopieren', enabled: p.editFlags.canCopy, click: () => wc.copy() },
      { label: 'Einfügen', enabled: p.editFlags.canPaste, click: () => wc.paste() },
      { label: 'Alles auswählen', click: () => wc.selectAll() },
      { type: 'separator' }
    );
  } else if (p.selectionText && p.selectionText.trim()) {
    const s = p.selectionText.trim();
    const short = s.length > 28 ? s.slice(0, 28) + '…' : s;
    const aiName = settings.preferredAI === 'chatgpt' ? 'ChatGPT' : 'Claude';
    t.push(
      { label: 'Kopieren', click: () => wc.copy() },
      { label: `Mit ${engine().name} suchen: „${short}“`, click: () => createTab(searchUrl(s)) },
      { label: `Mit ${aiName} erklären`, click: () => openAI(T('Erkläre mir das bitte einfach und auf Deutsch:') + '\n\n' + s.slice(0, 3000)) },
      { label: 'Übersetzen', click: () => translateText(s) },
      { label: 'Mit Funkia übersetzen (offline)', click: () => funkiaTab('uebersetzer', s) },
      { label: 'Mit Funkia erklären (offline)', click: () => funkiaTab('lehrer', T('Erkläre mir das bitte einfach:') + '\n\n' + s.slice(0, 3000)) },
      { type: 'separator' }
    );
  }
  if (tab && /^https?:/i.test(wc.getURL()) && !p.isEditable && !p.linkURL && !(p.selectionText && p.selectionText.trim())) {
    const aiName = settings.preferredAI === 'chatgpt' ? 'ChatGPT' : 'Claude';
    t.push(
      { label: `Seite mit ${aiName} zusammenfassen`, click: () => aiAboutPage(tab, 'summary') },
      { label: 'Seite auf Deutsch übersetzen', click: () => translatePage(tab) },
      { label: 'Lesemodus', click: () => readerMode() },
      { label: 'Design für diese Seite …', click: () => createTab('elektron://start/design.html?host=' + encodeURIComponent(styleHost(wc.getURL()))) },
      { label: 'Screenshot', submenu: [
        { label: 'Sichtbarer Bereich', click: () => screenshot(false) },
        { label: 'Ganze Seite', click: () => screenshot(true) }
      ] },
      { type: 'separator' }
    );
  }
  t.push(
    { label: 'Zurück', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
    { label: 'Vor', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
    { label: 'Neu laden', click: () => wc.reload() },
    { type: 'separator' },
    { label: 'Seite untersuchen', click: () => wc.inspectElement(p.x, p.y) }
  );
  if (!tab) {
    t.push({ type: 'separator' }, { label: 'Panel schließen', click: () => togglePanel(panel) });
  }
  const menu = Menu.buildFromTemplate(t);
  // Einträge von Erweiterungen (z. B. "Mit … übersetzen") oben einfügen
  const extItems = tab && !tab.private ? extmod.contextMenuItems(wc, p) : [];
  if (extItems.length) {
    menu.insert(0, new MenuItem({ type: 'separator' }));
    for (let i = extItems.length - 1; i >= 0; i--) menu.insert(0, extItems[i]);
  }
  menu.popup({ window: win });
}

// ------------------------------------------------------------------ Tastenkürzel
function handleShortcut(input) {
  if (input.type !== 'keyDown') return false;
  const ctrl = input.control || input.meta;
  const k = (input.key || '').length === 1 ? input.key.toLowerCase() : input.key;
  const tab = activeTab();
  const wc = tab && tab.view && alive(tab.view.webContents) ? tab.view.webContents : null;

  if (ctrl && input.shift && k === 't') { reopenClosed(); return true; }
  if (ctrl && input.shift && k === 'g') { if (settings.style === 'gaming') setGamingMode(!gamingMode); return true; }
  if (ctrl && input.shift && k === 's') { toggleSplit(); return true; }
  if (ctrl && input.shift && k === 'p') { pipTab(activeTab()); return true; }
  if (ctrl && input.shift && k === 'f') { if (activeId != null) floatTab(activeId); return true; }
  if (ctrl && input.shift && k === 'n') { createTab(HOME, { private: true }); return true; }
  if (ctrl && input.shift && k === 'x') { screenshot(false); return true; }
  if (ctrl && input.shift && k === 'e') { openInternal('studio'); return true; }
  if (ctrl && input.alt && !input.shift && /^[1-9]$/.test(k)) { flows.event('key', { key: k }); return true; }
  if (k === 'F9') { readerMode(); return true; }
  if (ctrl && input.shift && k === 'b') { setSetting('showBookmarkBar', !settings.showBookmarkBar); return true; }
  if (ctrl && input.shift && k === 'o') { openInternal('bookmarks'); return true; }
  if (ctrl && input.shift && k === 'Delete') { openInternal('history'); return true; }
  if (ctrl && !input.shift && k === 'd') { toggleBookmark(); return true; }
  if (ctrl && !input.shift && k === 'h') { openInternal('history'); return true; }
  if (ctrl && !input.shift && k === 'j') { openInternal('downloads'); return true; }
  if (ctrl && !input.shift && k === 'p') { if (wc) wc.print(); return true; }
  if (ctrl && !input.shift && k === 'f') { openFind(); return true; }
  if (k === 'F3' || (ctrl && k === 'g')) { if (uiView) uiView.webContents.send('find-next', { forward: !input.shift }); return true; }
  if (ctrl && input.shift && k === 'i') { if (wc) wc.toggleDevTools(); return true; }
  if (ctrl && !input.shift && k === 't') { createTab(); return true; }
  if (ctrl && k === 'w') { closeTab(activeId); return true; }
  if (ctrl && k === 'Tab') { cycleTab(input.shift ? -1 : 1); return true; }
  if (ctrl && k === 'PageDown') { cycleTab(1); return true; }
  if (ctrl && k === 'PageUp') { cycleTab(-1); return true; }
  if ((ctrl && k === 'l') || k === 'F6' || (input.alt && k === 'd')) { focusAddress(); return true; }
  if (k === 'F5' || (ctrl && k === 'r')) {
    if (wc) (ctrl || input.shift) ? wc.reloadIgnoringCache() : wc.reload();
    return true;
  }
  if (input.alt && k === 'ArrowLeft') { if (wc && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); return true; }
  if (input.alt && k === 'ArrowRight') { if (wc && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); return true; }
  if (input.alt && k === 'Home') { navigate(HOME); return true; }
  if (k === 'F11') { setUserFullscreen(!userFullscreen); return true; }
  if (k === 'F12') { if (wc) wc.toggleDevTools(); return true; }
  if (ctrl && (k === '+' || k === '=' || input.code === 'NumpadAdd')) { setZoom(1); return true; }
  if (ctrl && (k === '-' || input.code === 'NumpadSubtract')) { setZoom(-1); return true; }
  if (ctrl && (k === '0' || input.code === 'Numpad0')) { setZoom(0); return true; }
  if (ctrl && /^[1-9]$/.test(k)) {
    const n = Number(k);
    const t = n === 9 ? tabs[tabs.length - 1] : tabs[n - 1];
    if (t) activateTab(t.id);
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ Seitenleiste
function togglePanel(name) {
  panel = panel === name ? null : name;
  if (panel && panel.startsWith('web:')) {
    const key = panel.slice(4);
    if (!panelViews.has(key) && WEB_PANELS[key]) {
      const v = newTabView();
      win.contentView.addChildView(v);
      wireWebContents(v.webContents, null);
      applyNetLimit(v.webContents);
      v.webContents.loadURL(WEB_PANELS[key]);
      panelViews.set(key, v);
    }
  }
  layout();
  pushState();
  if (!panel) { const t = activeTab(); if (t && t.view) t.view.webContents.focus(); }
}

// ------------------------------------------------------------------ Gaming-Modus & Monitor
const lowered = new Set();

function lowerPriority(metrics) {
  const below = os.constants.priority.PRIORITY_BELOW_NORMAL;
  for (const m of metrics) {
    if (lowered.has(m.pid)) continue;
    try { os.setPriority(m.pid, below); lowered.add(m.pid); } catch { lowered.add(m.pid); }
  }
}

function restorePriority() {
  for (const pid of lowered) {
    try { os.setPriority(pid, os.constants.priority.PRIORITY_NORMAL); } catch {}
  }
  lowered.clear();
}

function setGamingMode(on, silent = false) {
  gamingMode = on;
  if (shield && !silent) shield.ownGaming = false; // von Hand umgeschaltet – der Spiel-Schutz fasst ihn danach nicht mehr an
  if (on) {
    for (const t of tabs) if (!isShown(t) && !t.audible) setFrozen(t, true, 'gaming');
    lowerPriority(app.getAppMetrics());
    if (!silent) toast('Gaming-Modus an – Hintergrund-Tabs eingefroren, Browser-Priorität gesenkt', { kind: 'gaming' });
  } else {
    for (const t of tabs) if (t.frozen && t.freezeReason === 'gaming') setFrozen(t, false);
    restorePriority();
    if (!silent) toast('Gaming-Modus aus');
  }
  pushState();
  flows.event('gaming', { on: !!on });
}

// ------------------------------------------------------------------ Avolos: Energiesparmodus
function updateEnergy() {
  const was = energyOn;
  energyOn = avolos.energyActive(settings.energyMode, onBattery);
  if (was === energyOn) { pushState(); return; }
  if (energyOn) {
    toast(settings.energyMode === 'an' ? 'Energiesparmodus an – Hintergrund-Tabs ruhen schneller' : 'Akkubetrieb – Energiesparmodus an', { kind: 'gaming' });
  } else {
    for (const t of tabs) if (t.frozen && t.freezeReason === 'energy') setFrozen(t, false);
    if (settings.energyMode === 'auto' && was) toast('Netzbetrieb – Energiesparmodus aus');
  }
  pushState();
}
function initEnergy() {
  try {
    onBattery = powerMonitor.isOnBatteryPower();
    powerMonitor.on('on-battery', () => { onBattery = true; updateEnergy(); });
    powerMonitor.on('on-ac', () => { onBattery = false; updateEnergy(); });
  } catch { onBattery = false; }
  energyOn = avolos.energyActive(settings.energyMode, onBattery);
}

// ------------------------------------------------------------------ Spiel-Schutz
// Erkennt laufende PC-Spiele (Programmliste von Windows) und macht Volt dann so klein wie möglich:
// Hintergrund-Tabs einfrieren, Priorität senken, Bandbreite der Tabs drosseln (Ping!), Downloads pausieren.
// Ist das Spiel zu, läuft alles automatisch weiter.
let gameScanTimer = null;
function scheduleGameScan(ms = 8000) {
  clearTimeout(gameScanTimer);
  gameScanTimer = setTimeout(scanGames, ms);
}
function runningPrograms() {
  if (process.env.ELEKTRON_TEST_GAME !== undefined) return Promise.resolve(new Set(process.env.ELEKTRON_TEST_GAME ? [process.env.ELEKTRON_TEST_GAME.toLowerCase()] : []));
  if (process.platform !== 'win32') return Promise.resolve(new Set());
  return new Promise((resolve) => {
    execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => {
      resolve(err ? new Set() : avolos.parseTasklist(out));
    });
  });
}
async function scanGames() {
  if (!settings.gameShield || quitting) { if (shield) endShield(); return; }
  try {
    const game = avolos.findGame(await runningPrograms(), avolos.cleanCustomGames(settings.shieldGames));
    if (game && !shield) startShield(game);
    else if (game && shield) shield.misses = 0;
    else if (!game && shield && ++shield.misses >= 2) endShield(); // zweimal nicht gefunden = Spiel wirklich zu
  } catch {}
  // Spiele startet man außerhalb des Browsers: Solange Volt im Vordergrund ist, reicht seltenes Nachsehen
  scheduleGameScan(shield ? 5000 : win && !win.isDestroyed() && win.isFocused() ? 30000 : 8000);
}
function startShield(game) {
  shield = { exe: game.exe, name: game.name, ownGaming: !gamingMode, paused: [], misses: 0 };
  funkia.unload(); // KI-Modell aus dem Speicher – der RAM gehört jetzt dem Spiel
  if (shield.ownGaming) setGamingMode(true, true);
  if (settings.gameShieldNet) { allWebContents().forEach(applyNetLimit); pauseDownloadsForShield(); }
  toast(settings.gameShieldNet
    ? '{0} erkannt – Spiel-Schutz an: Tabs eingefroren, Ping geschützt'.replace('{0}', game.name)
    : '{0} erkannt – Spiel-Schutz an: Tabs eingefroren'.replace('{0}', game.name), { kind: 'gaming' });
  flows.event('gaming', { on: true, game: game.name });
  pushState();
}
function endShield() {
  const s = shield;
  if (!s) return;
  shield = null;
  if (s.ownGaming && gamingMode) setGamingMode(false, true);
  allWebContents().forEach(applyNetLimit);
  resumeShieldDownloads(s);
  toast('{0} beendet – Volt läuft wieder normal'.replace('{0}', s.name));
  pushState();
}
function pauseDownloadsForShield() {
  if (!shield) return;
  for (const [id, item] of activeDownloads) {
    try {
      if (item.getState() === 'progressing' && !item.isPaused()) { item.pause(); shield.paused.push(id); }
    } catch {}
  }
  if (shield.paused.length) toast('{0} Downloads pausiert, bis du fertig gespielt hast'.replace('{0}', shield.paused.length));
}
function resumeShieldDownloads(s = shield) {
  if (!s) return;
  for (const id of s.paused) {
    const item = activeDownloads.get(id);
    try { if (item && item.isPaused() && item.canResume()) item.resume(); } catch {}
  }
  s.paused = [];
}

let hwTick = 0;
let lastHw = null;
let tickCount = 0;
function tick() {
  if (!win || win.isDestroyed()) return;
  // Minimiert oder während eines Spiels reicht ein Blick alle 5 Sekunden – spart CPU
  if (++tickCount % 5 && (shield || win.isMinimized())) return;
  if (warmView && !warmAllowed()) dropWarm();
  let metrics;
  try { metrics = app.getAppMetrics(); } catch { return; }
  const cores = os.cpus().length || 1;
  const byPid = new Map();
  let ramKB = 0, cpu = 0;
  for (const m of metrics) {
    byPid.set(m.pid, m);
    ramKB += m.memory.workingSetSize || 0;
    cpu += m.cpu.percentCPUUsage || 0;
  }
  cpu = cpu / cores;
  const ramMB = ramKB / 1024;
  stats = { ram: ramMB, cpu };

  for (const t of tabs) {
    if (!t.view || !alive(t.view.webContents)) { t.memMB = 0; t.cpu = 0; continue; }
    const m = byPid.get(t.view.webContents.getOSProcessId());
    t.memMB = m ? m.memory.workingSetSize / 1024 : 0;
    t.cpu = m ? m.cpu.percentCPUUsage / cores : 0;
  }

  const background = tabs.filter(t => !isShown(t) && t.view && !t.audible);

  // Auto-Schlaf: Tabs, die lange nicht benutzt wurden, geben ihren Arbeitsspeicher frei
  // (laden beim Anklicken neu – wie die Speicher-Sparfunktion von Chrome)
  if (settings.autoSleep.enabled || energyOn) {
    const minutes = avolos.sleepMinutes(settings.autoSleep.enabled ? settings.autoSleep.minutes : 240, energyOn);
    const limit = Date.now() - minutes * 60000;
    for (const t of background) if (!t.floating && !inSplit(t.id) && t.lastActive < limit) discardTab(t);
  }

  // RAM-Limiter: am längsten unbenutzten Tab schlafen legen
  if (settings.ramLimit.enabled && ramMB > settings.ramLimit.mb) {
    const victim = background.slice().sort((a, b) => a.lastActive - b.lastActive)[0];
    if (victim) discardTab(victim);
  }

  // Avolos-Speicher-Druck-Schutz: wird der RAM des ganzen PCs knapp, schläft alle 5 s der älteste Hintergrund-Tab ein
  if (settings.avolosRam && Date.now() - lastPressureDiscard > 5000 && avolos.memoryPressure(os.freemem(), os.totalmem())) {
    const victim = background.filter(t => !t.floating && !inSplit(t.id)).sort((a, b) => a.lastActive - b.lastActive)[0];
    if (victim) { discardTab(victim); avolosMemFreed++; lastPressureDiscard = Date.now(); }
  }

  // Avolos-Energiesparmodus: Hintergrund-Tabs ohne Ton nach 1 Minute einfrieren
  if (energyOn) {
    const now = Date.now();
    for (const t of background) if (!t.frozen && now - t.lastActive > 60000) setFrozen(t, true, 'energy');
  }

  // CPU-Limiter: hungrigsten Hintergrund-Tab einfrieren
  if (settings.cpuLimit.enabled) {
    cpuOver = cpu > settings.cpuLimit.percent ? cpuOver + 1 : 0;
    if (cpuOver >= 2) {
      const victim = background.filter(t => !t.frozen).sort((a, b) => b.cpu - a.cpu)[0];
      if (victim) setFrozen(victim, true, 'cpu');
      cpuOver = 0;
    }
  }

  if (gamingMode) {
    const now = Date.now();
    for (const t of background) if (!t.frozen && now - t.lastActive > 3000) setFrozen(t, true, 'gaming');
    lowerPriority(metrics);
  }

  if (panel === 'gx' && settings.style === 'gaming' && (++hwTick % 2 === 0)) {
    extras.hardware().then(hw => { lastHw = hw; }).catch(() => {});
  }
  if (uiView && alive(uiView.webContents)) {
    uiView.webContents.send('stats', {
      hw: panel === 'gx' && settings.style === 'gaming' ? lastHw : null,
      ram: ramMB, cpu, cores,
      tabs: tabs.length,
      frozen: tabs.filter(t => t.frozen).length,
      sleeping: tabs.filter(t => t.discarded).length,
      blocked: settings.blockedTotal,
      tabBlocked: (() => { const a = activeTab(); return a ? (a.shieldAds || 0) + (a.shieldCookies || 0) : 0; })(),
      shieldOff: (() => { const a = activeTab(); return !!a && /^https?:/i.test(a.url) && !(shieldOn(a.url, 'adblock') && shieldOn(a.url, 'cookies') && shieldOn(a.url, 'fp')); })()
    });
  }
}

// ------------------------------------------------------------------ Werbeblocker
async function initAdblock() {
  try {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
    // Volle Listen: Werbung, Tracker, Störer (Cookie-Banner, Popups); alle 3 Tage frisch laden
    const cache = path.join(app.getPath('userData'), 'adblock-full.bin');
    // Alte Listen sofort benutzen (kein ungeschützter Start) und danach im Hintergrund erneuern
    let old = false;
    try { old = Date.now() - fs.statSync(cache).mtimeMs > 3 * 24 * 3600 * 1000; } catch {}
    const viaTabs = (url, o) => mainSes.fetch(url, o); // gleicher Weg wie die Tabs (VPN)
    const write = async (file, data) => { await fs.promises.writeFile(file + '.tmp', data); await fs.promises.rename(file + '.tmp', file); };
    const use = (b) => {
      const was = blocker;
      if (was) disableAdblockAll();
      blocker = b;
      blocker.on('request-blocked', countBlocked);
      blocker.on('request-redirected', countBlocked);
      if (settings.adblock) enableAdblockAll();
      pushState();
    };
    use(await ElectronBlocker.fromPrebuiltFull(viaTabs, { path: cache, read: fs.promises.readFile, write }));
    adblockRetry = 0;
    perf('adblock-ready');
    if (old) setTimeout(() => {
      ElectronBlocker.fromPrebuiltFull(viaTabs, { path: cache, read: async () => { throw new Error('neu laden'); }, write }).then(use)
        .catch((e) => console.warn('Werbeblocker-Listen:', e.message));
    }, 20000);
  } catch (e) {
    blocker = null;
    console.warn('Werbeblocker konnte nicht geladen werden:', e.message);
    // Kein Internet beim Start? Später noch einmal versuchen
    setTimeout(() => { if (!blocker && settings.adblock) initAdblock(); }, Math.min(300000, 10000 * 2 ** adblockRetry++));
  }
}
let adblockRetry = 0;

function tabByWcId(id) { return id ? tabs.find(t => t.view && !t.view.webContents.isDestroyed() && t.view.webContents.id === id) : null; }
function countBlocked(request) {
  settings.blockedTotal++;
  const t = request && tabByWcId(request.tabId);
  if (t) t.shieldAds = (t.shieldAds || 0) + 1;
  // Der Zähler muss nicht bei jeder blockierten Anfrage auf die Festplatte (wird alle 30 Sekunden mitgespeichert)
}

// ------------------------------------------------------------------ Schutz pro Seite (Schild in der Adressleiste)
function siteKey(url) { return privacy.siteOf(url) || ''; }
function shieldOn(url, what) {
  const k = siteKey(url);
  const e = k && settings.siteShields ? settings.siteShields[k] : null;
  return !(e && e[what] === false);
}
function setSiteShield(url, what, on) {
  const k = siteKey(url);
  if (!k) return;
  const all = settings.siteShields || (settings.siteShields = {});
  const e = { ...(all[k] || {}) };
  for (const w of (what === 'all' ? ['adblock', 'cookies', 'fp'] : [what])) { if (on) delete e[w]; else e[w] = false; }
  if (Object.keys(e).length) all[k] = e; else delete all[k];
  saveSettings();
  const t = activeTab();
  if (t && t.view && alive(t.view.webContents)) t.view.webContents.reload();
  pushState();
}
function siteFlag(url, what) {
  const k = siteKey(url);
  const e = k && settings.siteShields ? settings.siteShields[k] : null;
  return !!(e && e[what] === true);
}
function setSiteFlag(url, what, on) {
  const k = siteKey(url);
  if (!k) return;
  const all = settings.siteShields || (settings.siteShields = {});
  const e = { ...(all[k] || {}) };
  if (on) e[what] = true; else delete e[what];
  if (Object.keys(e).length) all[k] = e; else delete all[k];
  saveSettings();
  const t = activeTab();
  if (what === 'noJs' && t && t.view && alive(t.view.webContents)) t.view.webContents.reload();
  pushState();
}
// „Seite beim Schließen vergessen“: Cookies und Website-Daten löschen, sobald kein Tab mehr auf der Seite ist
async function forgetIfUnused(url) {
  if (!/^https?:/i.test(url || '') || !siteFlag(url, 'forget') || !mainSes) return;
  const site = siteKey(url);
  if (tabs.some(t => !t.private && siteKey(t.url) === site)) return;
  try {
    const cookies = await mainSes.cookies.get({ domain: site });
    for (const c of cookies) {
      const host = c.domain.replace(/^\./, '');
      await mainSes.cookies.remove(`http${c.secure ? 's' : ''}://${host}${c.path || '/'}`, c.name).catch(() => {});
    }
    for (const o of [`https://${site}`, `https://www.${site}`, `http://${site}`]) {
      await mainSes.clearStorageData({ origin: o, storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage', 'websql', 'filesystem'] }).catch(() => {});
    }
    toast(`${site} wurde vergessen – Cookies und Website-Daten gelöscht`);
  } catch {}
}

function showShieldMenu() {
  const t = activeTab();
  const url = t ? t.url : '';
  const site = /^https?:/i.test(url) ? siteKey(url) : '';
  const items = [];
  if (site) {
    const ads = t.shieldAds || 0, ck = t.shieldCookies || 0;
    const ad = shieldOn(url, 'adblock'), co = shieldOn(url, 'cookies'), fp = shieldOn(url, 'fp');
    items.push(
      { label: `Schutz für ${site}`, enabled: false },
      { label: `Werbung/Tracker blockiert: ${ads} · Tracking-Cookies abgewehrt: ${ck}`, enabled: false },
      { type: 'separator' },
      { label: 'Werbe- und Tracker-Blocker', type: 'checkbox', checked: settings.adblock && ad, enabled: settings.adblock, click: () => setSiteShield(url, 'adblock', !ad) },
      { label: 'Fremd-Cookies blockieren', type: 'checkbox', checked: settings.blockThirdPartyCookies && co, enabled: settings.blockThirdPartyCookies, click: () => setSiteShield(url, 'cookies', !co) },
      { label: 'Schutz vor Fingerprinting', type: 'checkbox', checked: settings.fingerprintProtect && fp, enabled: settings.fingerprintProtect, click: () => setSiteShield(url, 'fp', !fp) },
      { type: 'separator' },
      { label: 'JavaScript auf dieser Seite blockieren', type: 'checkbox', checked: siteFlag(url, 'noJs'), click: () => setSiteFlag(url, 'noJs', !siteFlag(url, 'noJs')) },
      { label: 'Seite beim Schließen vergessen (Cookies löschen)', type: 'checkbox', checked: siteFlag(url, 'forget'), click: () => setSiteFlag(url, 'forget', !siteFlag(url, 'forget')) },
      { type: 'separator' },
      (ad && co && fp)
        ? { label: 'Seite funktioniert nicht? Schutz hier ausschalten', click: () => setSiteShield(url, 'all', false) }
        : { label: 'Schutz für diese Seite wieder einschalten', click: () => setSiteShield(url, 'all', true) },
      { type: 'separator' }
    );
  } else {
    items.push({ label: 'Auf dieser Seite gibt es nichts zu blockieren', enabled: false }, { type: 'separator' });
  }
  items.push({ label: 'Alle Schutz-Einstellungen …', click: () => { if (panel !== 'gx') togglePanel('gx'); setTimeout(() => uiView.webContents.executeJavaScript("document.querySelector('.seccheck') && document.querySelector('.seccheck').scrollIntoView({behavior:'smooth'})").catch(() => {}), 300); } });
  Menu.buildFromTemplate(items).popup({ window: win });
}

// Werbe-Popups und Weiterleitungen beim Öffnen neuer Fenster/Tabs abfangen
function isAdPopup(url, sourceUrl) {
  if (!blocker || !settings.adblock || !/^https?:/i.test(url)) return false;
  try {
    const { Request } = require('@ghostery/adblocker-electron');
    const req = Request.fromRawDetails({ url, sourceUrl: sourceUrl || '', type: 'main_frame' });
    const res = blocker.match(req);
    return !!(res && res.match);
  } catch { return false; }
}

// YouTube: Werbung überspringen, stummschalten und Werbeflächen ausblenden
const YT_JS = `(() => {
  if (window.__elektronYT) return;
  window.__elektronYT = true;
  const css = document.createElement('style');
  css.textContent = [
    'ytd-ad-slot-renderer', 'ytd-in-feed-ad-layout-renderer', 'ytd-banner-promo-renderer',
    'ytd-statement-banner-renderer', 'ytd-promoted-sparkles-web-renderer', 'ytd-display-ad-renderer',
    'ytd-companion-slot-renderer', 'ytd-player-legacy-desktop-watch-ads-renderer', 'ytd-merch-shelf-renderer',
    'ytd-promoted-video-renderer', 'ytd-search-pyv-renderer', '#masthead-ad', '#player-ads',
    '.ytp-ad-overlay-container', '.ytp-ad-overlay-slot', 'ytd-rich-item-renderer:has(ytd-ad-slot-renderer)',
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]'
  ].join(',') + '{display:none!important}';
  (document.head || document.documentElement).appendChild(css);
  let mutedByUs = false;
  setInterval(() => {
    const player = document.querySelector('#movie_player, .html5-video-player');
    if (!player) return;
    const v = player.querySelector('video');
    const ad = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
    const skip = player.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, button[id^="skip-button"]');
    if (skip) skip.click();
    if (!v) return;
    if (ad) {
      if (!v.muted) { v.muted = true; mutedByUs = true; }
      v.playbackRate = 16;
      if (isFinite(v.duration) && v.duration > 0.5 && v.currentTime < v.duration - 0.3) v.currentTime = v.duration - 0.2;
    } else if (mutedByUs) {
      v.muted = false;
      mutedByUs = false;
      if (v.playbackRate === 16) v.playbackRate = 1;
    }
  }, 250);
})();`;

function injectYouTubeSkipper(wc) {
  if (!settings.ytSkip || !settings.adblock || !alive(wc)) return;
  let host = '';
  try { host = new URL(wc.getURL()).hostname; } catch { return; }
  if (!/(^|\.)youtube\.com$/i.test(host)) return;
  wc.executeJavaScriptInIsolatedWorld(1999, [{ code: YT_JS }]).catch(() => {});
}

// Der Blocker registriert pro Sitzung dieselben IPC-Handler – vorher entfernen, damit
// er in der normalen und in der privaten Sitzung gleichzeitig laufen kann.
const adblockSessions = new Set();
function enableAdblockOn(ses) {
  if (!blocker || !ses || adblockSessions.has(ses)) return;
  ipcMain.removeHandler('@ghostery/adblocker/inject-cosmetic-filters');
  ipcMain.removeHandler('@ghostery/adblocker/is-mutation-observer-enabled');
  try { blocker.enableBlockingInSession(ses); adblockSessions.add(ses); }
  catch (e) { console.warn('Werbeblocker-Sitzung:', e.message); }
  // Kosmetische Filter (Werbeflächen ausblenden) auch pro Seite abschaltbar
  try {
    ipcMain.removeHandler('@ghostery/adblocker/inject-cosmetic-filters');
    ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', (event, url, msg) => {
      let top = url;
      try { top = event.sender.getURL() || url; } catch {}
      if (!blocker || !shieldOn(top, 'adblock')) return undefined;
      return blocker.onInjectCosmeticFilters(event, url, msg);
    });
  } catch {}
  installRequestFilter(ses);
}
function enableAdblockAll() {
  enableAdblockOn(mainSes);
  if (privateSes) enableAdblockOn(privateSes);
}
function disableAdblockAll() {
  for (const ses of adblockSessions) { try { blocker.disableBlockingInSession(ses); } catch {} }
  adblockSessions.clear();
  reinstallRequestFilters();
}

function setAdblock(on) {
  settings.adblock = on;
  if (blocker) { if (on) enableAdblockAll(); else disableAdblockAll(); }
  else if (on) initAdblock();
  reinstallRequestFilters();
}

// ------------------------------------------------------------------ Schutz: Phishing-/Malware-Sperre und HTTPS
// Electron erlaubt nur EINEN onBeforeRequest-Listener pro Sitzung – daher prüft dieser Filter zuerst
// auf gefährliche Seiten und HTTPS und gibt danach an den Werbeblocker weiter.
const pendingBlock = new Map();   // webContents-ID -> { url, kind }
const upgraded = new Map();       // webContents-ID -> ursprüngliche http-Adresse
const allowDanger = new Set();    // Hosts, die der Nutzer trotz Warnung öffnen will (bis zum Neustart)
const allowHttp = new Set();      // Hosts, die nur unverschlüsselt erreichbar sind und erlaubt wurden

function hostOf(url) { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } }

function requestFilter(ses) {
  return (details, cb) => {
    const type = details.resourceType;
    const url = details.url;
    // Auch Skripte, Verbindungen und Dateien von bekannten Virenseiten stoppen – nicht nur ganze Seiten
    if (type !== 'mainFrame' && type !== 'subFrame' && settings.phishingProtect && protect.check(url) === 'malware' && !allowDanger.has(hostOf(url))) {
      countBlocked(details);
      return cb({ cancel: true });
    }
    if ((type === 'mainFrame' || type === 'subFrame') && /^https?:/i.test(url)) {
      const host = hostOf(url);
      if (settings.phishingProtect && !allowDanger.has(host)) {
        const kind = protect.check(url);
        if (kind) {
          if (type === 'mainFrame' && details.webContentsId) pendingBlock.set(details.webContentsId, { url, kind });
          countBlocked();
          return cb({ cancel: true });
        }
        // Doppelgänger bekannter Seiten (paypa1.com, kyrillische Buchstaben …)
        if (type === 'mainFrame') {
          const real = lookalike.check(host);
          if (real) {
            if (details.webContentsId) pendingBlock.set(details.webContentsId, { url, kind: 'lookalike', real });
            countBlocked();
            return cb({ cancel: true });
          }
        }
      }
      if (type === 'mainFrame' && settings.cleanLinks && details.method === 'GET') {
        const clean = privacy.cleanUrl(url);
        if (clean) { linksCleaned++; return cb({ redirectURL: clean }); }
      }
      if (type === 'mainFrame' && settings.httpsOnly && /^http:/i.test(url) && !protect.isLocalHost(host) && !allowHttp.has(host)) {
        if (details.webContentsId) upgraded.set(details.webContentsId, url);
        return cb({ redirectURL: 'https:' + url.slice(5) });
      }
    }
    // Tracking-Pings (<a ping>, Beacons) an fremde Seiten blockieren
    if (type === 'ping' && settings.cleanLinks) {
      const top = topUrlOf(details);
      if (top && privacy.isThirdParty(top, url)) { linksCleaned++; return cb({ cancel: true }); }
    }
    if (blocker && adblockSessions.has(ses)) {
      if (type !== 'mainFrame' && !shieldOn(topUrlOf(details), 'adblock')) return cb({});
      return blocker.onBeforeRequest(details, cb);
    }
    cb({});
  };
}

// ------------------------------------------------------------------ Tracking-Schutz: Fremd-Cookies blockieren
let cookiesBlocked = 0;
let linksCleaned = 0;
function topUrlOf(details) {
  try { const f = details.frame; if (f && f.top && f.top.url) return f.top.url; } catch {}
  try { const wc = details.webContents || (details.webContentsId && wcModule.fromId(details.webContentsId)); if (wc && !wc.isDestroyed()) return wc.getURL(); } catch {}
  return '';
}
function stripThirdParty(details) {
  if (!settings.blockThirdPartyCookies || details.resourceType === 'mainFrame') return false;
  const top = topUrlOf(details);
  return !!top && shieldOn(top, 'cookies') && privacy.isThirdParty(top, details.url);
}
function countCookie(details) {
  cookiesBlocked++;
  const t = tabByWcId(details.webContentsId);
  if (t) t.shieldCookies = (t.shieldCookies || 0) + 1;
}
function sendHeadersFilter() {
  return (details, cb) => {
    const h = details.requestHeaders;
    let changed = false;
    if (stripThirdParty(details)) {
      let removed = false;
      for (const k of Object.keys(h)) if (k.toLowerCase() === 'cookie') { delete h[k]; removed = true; }
      if (removed) { countCookie(details); changed = true; }
    }
    // Detaillierte Geräte-Angaben (Client Hints) nicht verraten
    if (settings.fingerprintProtect) {
      for (const k of Object.keys(h)) {
        if (/^sec-ch-ua-(full-version|full-version-list|platform-version|arch|bitness|model|wow64|form-factors?)$/i.test(k)) { delete h[k]; changed = true; }
      }
    }
    // Global Privacy Control: „Meine Daten nicht verkaufen oder weitergeben“
    if (settings.gpc && /^https?:/i.test(details.url)) { h['Sec-GPC'] = '1'; changed = true; }
    // Avolos-Tracking-Schutz: fremde Seiten erfahren nur die Domain, von der du kommst – nicht die ganze Adresse
    if (settings.refererTrim) {
      const rk = Object.keys(h).find(k => k.toLowerCase() === 'referer');
      const trimmed = rk ? avolos.trimReferrer(h[rk], details.url, protect.registrable) : null;
      if (trimmed) { h[rk] = trimmed; changed = true; referrersTrimmed++; }
    }
    cb(changed ? { requestHeaders: h } : {});
  };
}
function headersFilter(ses) {
  return (details, cb) => {
    let changed = false;
    const h = details.responseHeaders || {};
    // JavaScript für diese Seite blockieren (zusätzliche Sicherheitsregel, die alle Skripte verbietet)
    const rt = details.resourceType;
    if ((rt === 'mainFrame' && siteFlag(details.url, 'noJs')) || (rt === 'subFrame' && siteFlag(topUrlOf(details), 'noJs'))) {
      const key = Object.keys(h).find(k => k.toLowerCase() === 'content-security-policy') || 'Content-Security-Policy';
      h[key] = [...(h[key] || []), "script-src 'none'"];
      changed = true;
    }
    if (stripThirdParty(details)) {
      for (const k of Object.keys(h)) if (k.toLowerCase() === 'set-cookie') { delete h[k]; changed = true; }
      if (changed) countCookie(details);
    }
    if (blocker && adblockSessions.has(ses)) {
      return blocker.onHeadersReceived(details, (r) => cb(r && r.responseHeaders ? r : (changed ? { responseHeaders: h } : {})));
    }
    cb(changed ? { responseHeaders: h } : {});
  };
}

// ------------------------------------------------------------------ Sicheres DNS (DNS über HTTPS)
function applyDns() {
  try {
    // Maximale Sicherheit: nur noch verschlüsselt, ohne Rückfall auf das normale DNS
    if (settings.secureDns) app.configureHostResolver({ secureDnsMode: settings.maxSecurity ? 'secure' : 'automatic', secureDnsServers: privacy.DOH_SERVERS });
    else app.configureHostResolver({ secureDnsMode: 'off' });
  } catch (e) { console.warn('DNS:', e.message); }
}

function installRequestFilter(ses) {
  if (!ses) return;
  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, requestFilter(ses));
  ses.webRequest.onBeforeSendHeaders({ urls: ['<all_urls>'] }, sendHeadersFilter());
  ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, headersFilter(ses));
}

function reinstallRequestFilters() {
  installRequestFilter(mainSes);
  if (privateSes) installRequestFilter(privateSes);
}

// Wird bei einem fehlgeschlagenen Laden im Hauptrahmen aufgerufen; true = selbst behandelt
function handleProtectedFailure(wc, code, url) {
  const blocked = pendingBlock.get(wc.id);
  if (blocked && code === -20) {
    pendingBlock.delete(wc.id);
    wc.loadURL(`elektron://start/blocked.html?u=${encodeURIComponent(blocked.url)}&k=${blocked.kind}${blocked.real ? '&m=' + encodeURIComponent(blocked.real) : ''}`);
    return true;
  }
  const original = upgraded.get(wc.id);
  if (original && /^https:/i.test(url) && hostOf(url) === hostOf(original) && ![-3, -105, -106, -20].includes(code)) {
    upgraded.delete(wc.id);
    wc.loadURL(`elektron://start/insecure.html?u=${encodeURIComponent(original)}&c=${code}`);
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ Einstellungen aus der UI
function setSetting(key, value) {
  switch (key) {
    case 'accent':
      if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
        if (settings.style === 'normal') settings.accentNormal = value; else settings.accent = value;
        lookChanged();
      }
      break;
    case 'style': setStyle(String(value)); return;
    case 'background':
      if (BACKGROUNDS.includes(value)) {
        if (value === 'eigenes' && !userBgFile()) { chooseBackground(); return; }
        settings.background = value;
        lookChanged();
      }
      break;
    case 'preferredAI': if (['claude', 'chatgpt'].includes(value)) settings.preferredAI = value; break;
    case 'ramLimit.enabled': settings.ramLimit.enabled = !!value; break;
    case 'ramLimit.mb': settings.ramLimit.mb = clamp(value, 512, 32768); break;
    case 'cpuLimit.enabled': settings.cpuLimit.enabled = !!value; cpuOver = 0; break;
    case 'cpuLimit.percent': settings.cpuLimit.percent = clamp(value, 5, 95); break;
    case 'autoSleep.enabled': settings.autoSleep.enabled = !!value; break;
    case 'autoSleep.minutes': settings.autoSleep.minutes = clamp(value, 5, 240); break;
    case 'netLimit.enabled': settings.netLimit.enabled = !!value; allWebContents().forEach(applyNetLimit); break;
    case 'netLimit.kbs': settings.netLimit.kbs = clamp(value, 64, 1024 * 1024); if (settings.netLimit.enabled) allWebContents().forEach(applyNetLimit); break;
    case 'adblock': setAdblock(!!value); break;
    case 'ytSkip': settings.ytSkip = !!value; break;
    case 'httpsOnly': settings.httpsOnly = !!value; break;
    case 'phishingProtect': settings.phishingProtect = !!value; break;
    case 'scanDownloads': settings.scanDownloads = !!value; break;
    case 'cloudScan': settings.cloudScan = !!value; break;
    case 'secureDns': settings.secureDns = !!value; applyDns(); break;
    case 'blockThirdPartyCookies': settings.blockThirdPartyCookies = !!value; break;
    case 'fingerprintProtect': settings.fingerprintProtect = !!value; break;
    case 'cleanLinks': settings.cleanLinks = !!value; break;
    case 'searchEngine': if (SEARCH_ENGINES[value]) { settings.searchEngine = value; lookChanged(); } break;
    case 'hyperWeb': if (WEB_ENGINES.includes(value)) settings.hyperWeb = value; break;
    case 'overviewMode': if (['web', 'off'].includes(value)) settings.overviewMode = value; break;
    case 'indexUrl': {
      const v = cleanIndexUrl(value);
      if (v === null) { toast('Bitte eine Adresse mit https:// eingeben, z. B. https://suche.deinedomain.at'); return; }
      settings.indexUrl = v; indexCache.clear();
      if (v) indexStats().then(st => toast(st ? `Suchindex verbunden – ${st.documents.toLocaleString(i18n.current().code)} Seiten` : 'Suchindex gespeichert, aber gerade nicht erreichbar')).catch(() => {});
      break;
    }
    case 'searchSuggest': settings.searchSuggest = !!value; break;
    case 'gpc': settings.gpc = !!value; break;
    case 'maxSecurity': settings.maxSecurity = !!value; applyDns(); break;
    case 'popupBlock': settings.popupBlock = !!value; break;
    case 'fastTabs': settings.fastTabs = !!value; if (value) scheduleWarm(); else dropWarm(); break;
    case 'vpnKillSwitch':
      settings.vpnKillSwitch = !!value;
      vpn.setBlock(settings.vpnKillSwitch && settings.vpnOn).then(pushState).catch(() => {});
      break;
    case 'webrtcProtect': settings.webrtcProtect = !!value; allWebContents().forEach(applyWebRtcPolicy); break;
    case 'preconnect': settings.preconnect = !!value; break;
    case 'showBookmarkBar': settings.showBookmarkBar = !!value; hideSuggest(); layout(); break;
    case 'autoUpdate': settings.autoUpdate = !!value; break;
    case 'updateUrl': {
      const u = String(value || '').trim();
      if (u && !/^https:\/\/\S+$/i.test(u)) { toast('Bitte eine Adresse mit https:// eingeben'); return; }
      settings.updateUrl = u;
      update = { state: 'idle', version: null, percent: 0, message: '' };
      if (u) setTimeout(() => checkUpdates(true), 200);
      break;
    }
    case 'autoPip': settings.autoPip = !!value; break;
    case 'camera':
    case 'mic':
      if (['block', 'ask', 'allow'].includes(value)) {
        settings[key] = value;
        // gemerkte Einzelentscheidungen für Kamera/Mikrofon verwerfen, die neue Regel gilt
        for (const k of Object.keys(settings.permissions)) if (k.includes('|media')) delete settings.permissions[k];
      }
      break;
    case 'freezeOnMinimize': settings.freezeOnMinimize = !!value; break;
    case 'clearOnExit': settings.clearOnExit = !!value; break;
    case 'restoreSession': settings.restoreSession = !!value; break;
    case 'highPerfGpu': settings.highPerfGpu = !!value; settings.gpuProfile = value ? 'leistung' : 'ausgewogen'; break;
    case 'gpuProfile':
      if (!avolos.GPU_PROFILES.includes(value)) return;
      settings.gpuProfile = value; settings.highPerfGpu = value === 'leistung'; break;
    case 'avolosRam': settings.avolosRam = !!value; break;
    case 'refererTrim': settings.refererTrim = !!value; break;
    case 'energyMode':
      if (!avolos.ENERGY_MODES.includes(value)) return;
      settings.energyMode = value; updateEnergy(); break;
    case 'gameShield': settings.gameShield = !!value; if (!value && shield) endShield(); scheduleGameScan(1000); break;
    case 'gameShieldNet':
      settings.gameShieldNet = !!value;
      if (shield) { allWebContents().forEach(applyNetLimit); if (value) pauseDownloadsForShield(); else resumeShieldDownloads(); }
      break;
    case 'passwordManager': settings.passwordManager = !!value; break;
    case 'shieldGames': settings.shieldGames = avolos.cleanCustomGames(value); scheduleGameScan(500); toast('Eigene Spiele gespeichert'); break;
    case 'unlockFps': settings.unlockFps = !!value; break;
    default: return;
  }
  saveSettings();
  pushState();
}

// Ein Knopf für alles, was schützt, ohne Webseiten langsamer zu machen („Maximale Sicherheit“ ohne JIT bleibt eine eigene Entscheidung)
function secureAll() {
  for (const k of ['adblock', 'phishingProtect', 'httpsOnly', 'secureDns', 'blockThirdPartyCookies', 'fingerprintProtect', 'cleanLinks',
    'webrtcProtect', 'gpc', 'refererTrim', 'scanDownloads', 'cloudScan', 'popupBlock', 'vpnKillSwitch', 'autoUpdate']) if (!settings[k]) setSetting(k, true);
  if (settings.searchEngine === 'google') setSetting('searchEngine', 'duckduckgo');
  if (settings.camera === 'allow') setSetting('camera', 'ask');
  if (settings.mic === 'allow') setSetting('mic', 'ask');
  toast('Alle Schutzfunktionen sind eingeschaltet');
}

// Verbindung schon aufbauen, während du noch tippst
let lastWarm = { origin: '', at: 0 };
function warmConnection(url) {
  if (!settings.preconnect || !mainSes || !/^https:/i.test(url || '')) return;
  const t = activeTab();
  if (t && t.private) return;
  let origin;
  try { origin = new URL(url).origin; } catch { return; }
  if (lastWarm.origin === origin && Date.now() - lastWarm.at < 8000) return;
  lastWarm = { origin, at: Date.now() };
  try { mainSes.preconnect({ url: origin, numSockets: 2 }); } catch {}
}

function clamp(v, lo, hi) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : lo;
}

async function clearBrowsingData() {
  await mainSes.clearStorageData();
  await mainSes.clearCache();
  toast('Browserdaten gelöscht');
}

function showMainMenu() {
  const t = activeTab();
  const wc = t && t.view ? t.view.webContents : null;
  Menu.buildFromTemplate([
    { label: 'Neuer Tab', accelerator: 'CmdOrCtrl+T', click: () => createTab() },
    { label: 'Geschlossenen Tab wiederherstellen', accelerator: 'CmdOrCtrl+Shift+T', enabled: closedStack.length > 0, click: reopenClosed },
    { type: 'separator' },
    { label: 'Vergrößern', accelerator: 'CmdOrCtrl+Plus', click: () => setZoom(1) },
    { label: 'Verkleinern', accelerator: 'CmdOrCtrl+-', click: () => setZoom(-1) },
    { label: 'Zoom zurücksetzen', accelerator: 'CmdOrCtrl+0', click: () => setZoom(0) },
    { label: 'Vollbild', accelerator: 'F11', click: () => setUserFullscreen(!userFullscreen) },
    { type: 'separator' },
    ...(settings.style === 'gaming' ? [
      { label: gamingMode ? 'Gaming-Modus ausschalten' : 'Gaming-Modus einschalten', accelerator: 'CmdOrCtrl+Shift+G', click: () => setGamingMode(!gamingMode) }
    ] : []),
    { label: settings.style === 'gaming' ? 'GX Control' : 'Einstellungen', click: () => togglePanel('gx') },
    { label: settings.style === 'gaming' ? 'Zum normalen Browser wechseln' : 'Zum Gaming-Browser wechseln', click: () => setStyle(settings.style === 'gaming' ? 'normal' : 'gaming') },
    { type: 'separator' },
    { label: split ? 'Split-Screen beenden' : 'Split-Screen', accelerator: 'CmdOrCtrl+Shift+S', click: () => toggleSplit() },
    { label: 'Video ausklappen (Bild-in-Bild)', accelerator: 'CmdOrCtrl+Shift+P', enabled: !!wc, click: () => pipTab(t) },
    { label: 'Tab als schwebendes Fenster', accelerator: 'CmdOrCtrl+Shift+F', enabled: !!t, click: () => floatTab(t.id) },
    { type: 'separator' },
    { label: 'Neuer privater Tab', accelerator: 'CmdOrCtrl+Shift+N', click: () => createTab(HOME, { private: true }) },
    { type: 'separator' },
    { label: 'Lesezeichen', accelerator: 'CmdOrCtrl+Shift+O', click: () => openInternal('bookmarks') },
    { label: settings.showBookmarkBar ? 'Lesezeichenleiste ausblenden' : 'Lesezeichenleiste anzeigen', accelerator: 'CmdOrCtrl+Shift+B', click: () => setSetting('showBookmarkBar', !settings.showBookmarkBar) },
    { label: 'Verlauf', accelerator: 'CmdOrCtrl+H', click: () => openInternal('history') },
    { label: 'Downloads', accelerator: 'CmdOrCtrl+J', click: () => openInternal('downloads') },
    { label: 'Passwörter', click: () => openInternal('passwords') },
    { label: 'Funkia KI', click: () => openInternal('funkia') },
    { label: 'Erweiterungen', click: () => openInternal('extensions') },
    { label: 'Designs & Anpassungen …', click: () => openInternal('design') },
    { label: 'Volt Studio (Shader & Abläufe)', accelerator: 'CmdOrCtrl+Shift+E', click: () => openInternal('studio') },
    { label: 'Chrome Web Store', click: () => extmod.openStore('') },
    { label: 'Auf der Seite suchen …', accelerator: 'CmdOrCtrl+F', enabled: !!wc, click: openFind },
    { label: 'Seite drucken …', enabled: !!wc, click: () => wc && wc.print() },
    { label: 'Entwicklertools', accelerator: 'F12', enabled: !!wc, click: () => wc && wc.toggleDevTools() },
    { type: 'separator' },
    { label: 'Screenshot (sichtbarer Bereich)', accelerator: 'CmdOrCtrl+Shift+X', enabled: !!wc, click: () => screenshot(false) },
    { label: 'Screenshot (ganze Seite)', enabled: !!wc, click: () => screenshot(true) },
    { label: 'Lesemodus', enabled: !!wc, click: () => readerMode() },
    { type: 'separator' },
    { label: 'Lesezeichen & Einstellungen sichern …', click: backupData },
    { label: 'Sicherung wiederherstellen …', click: restoreData },
    { type: 'separator' },
    { label: 'Volt weiterempfehlen', click: () => {
      clipboard.writeText('https://obimokenobix.github.io/elektron-gx/');
      toast('Link kopiert – schick ihn an deine Freunde!');
    } },
    { label: 'Browserdaten löschen', click: clearBrowsingData },
    { label: 'Nach Updates suchen', click: () => { if (panel !== 'gx') togglePanel('gx'); checkUpdates(true); } },
    ...(process.platform === 'win32' ? [{ label: 'Als Standardbrowser festlegen …', click: () => shell.openExternal('ms-settings:defaultapps?registeredAppUser=Volt') }] : []),
    { label: `Über ${APP_NAME}`, click: () => dialog.showMessageBox(win, {
      type: 'info', title: APP_NAME, message: `${APP_NAME} ${app.getVersion()}`,
      detail: `Der Gaming-Browser.\nChromium ${process.versions.chrome} · Electron ${process.versions.electron}`
    }) },
    { label: 'Beenden', click: () => app.quit() }
  ]).popup({ window: win });
}

function showTabMenu(id) {
  const t = getTab(id);
  if (!t) return;
  const wc = t.view && alive(t.view.webContents) ? t.view.webContents : null;
  Menu.buildFromTemplate([
    { label: 'Neu laden', click: () => { if (wc) wc.reload(); else activateTab(id); } },
    { label: 'Duplizieren', click: () => createTab(t.url) },
    { label: t.muted ? 'Ton einschalten' : 'Tab stummschalten', enabled: !!wc, click: () => toggleMute(id) },
    { type: 'separator' },
    inSplit(id)
      ? { label: 'Split-Screen beenden', click: endSplit }
      : { label: 'Im Split-Screen neben aktuellem Tab', enabled: id !== activeId && !t.floating, click: () => startSplit(id) },
    t.floating
      ? { label: 'Zurück in den Browser holen', click: () => dockTab(id) }
      : { label: 'Als schwebendes Fenster öffnen', click: () => floatTab(id) },
    { label: 'Video ausklappen (Bild-in-Bild)', enabled: !!wc, click: () => pipTab(t) },
    { type: 'separator' },
    { label: 'Einfrieren', enabled: !!wc && !t.frozen && !isShown(t), click: () => setFrozen(t, true, 'manual') },
    { label: 'Schlafen legen (RAM freigeben)', enabled: !!wc && !isShown(t), click: () => discardTab(t) },
    { type: 'separator' },
    { label: 'Tab schließen', click: () => closeTab(id) },
    { label: 'Andere Tabs schließen', enabled: tabs.length > 1, click: () => tabs.filter(x => x.id !== id).forEach(x => closeTab(x.id)) },
    { label: 'Tabs rechts schließen', click: () => { const i = tabs.findIndex(x => x.id === id); tabs.slice(i + 1).forEach(x => closeTab(x.id)); } }
  ]).popup({ window: win });
}

function toggleMute(id) {
  const t = getTab(id);
  if (!t || !t.view) return;
  t.muted = !t.muted;
  t.view.webContents.setAudioMuted(t.muted);
  pushState();
}

// ------------------------------------------------------------------ IPC von der Oberfläche
function fromUI(e) { return uiView && e.sender === uiView.webContents; }

ipcMain.on('ui:cmd', (e, name, ...args) => {
  if (!fromUI(e)) return;
  const t = activeTab();
  const wc = t && t.view && alive(t.view.webContents) ? t.view.webContents : null;
  switch (name) {
    case 'newTab': createTab(); break;
    case 'closeTab': closeTab(args[0]); break;
    case 'activateTab': activateTab(args[0]); break;
    case 'moveTab': moveTab(args[0], args[1]); break;
    case 'tabMenu': showTabMenu(args[0]); break;
    case 'toggleMute': toggleMute(args[0]); break;
    case 'navigate': navigate(args[0]); break;
    case 'back': if (wc && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); break;
    case 'forward': if (wc && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); break;
    case 'reload': if (wc) wc.reload(); else if (t) activateTab(t.id); break;
    case 'stop': if (wc) wc.stop(); break;
    case 'home': navigate(HOME); break;
    case 'zoomReset': setZoom(0); break;
    case 'focusPage': if (wc) wc.focus(); break;
    case 'togglePanel': togglePanel(args[0]); break;
    case 'gamingMode': setGamingMode(!gamingMode); break;
    case 'setSetting': setSetting(args[0], args[1]); break;
    case 'menu': showMainMenu(); break;
    case 'clearData': clearBrowsingData(); break;
    case 'restart': app.relaunch(); app.quit(); break;
    case 'openDownload': {
      const d = findDownload(String(args[0]));
      if (d) shell.showItemInFolder(d.path);
      break;
    }
    case 'openInternal': if (['bookmarks', 'history', 'downloads', 'extensions', 'welcome', 'design', 'search', 'passwords', 'funkia'].includes(args[0])) openInternal(args[0]); break;
    case 'openPopup': { const p = blockedPopup; blockedPopup = null; if (p) createTab(p.url, { private: p.private }); break; }
    case 'vpnOff': vpnToggle(false); break;
    case 'secureAll': secureAll(); break;
    case 'addressFocus': warmConnection(engine().url); break;
    case 'pwSave': savePendingPassword(String(args[0] || '')); break;
    case 'vpnMenu': openInternal('vpn'); break;
    case 'vpnQuickMenu': showVpnMenu(); break;   // Erde zum Auswählen (start/vpn.html)
    case 'syncConnect': syncConnect(args[0]); break;
    case 'syncNow': runSync(false); break;
    case 'syncTabs': runSync(true); showSyncTabsMenu(); break;
    case 'syncOff': syncDisconnect(); break;
    case 'chooseBg': chooseBackground(); break;
    case 'screenshot': screenshot(!!args[0]); break;
    case 'shieldMenu': showShieldMenu(); break;
    case 'openLanguages': openInternal('sprachen'); break;
    case 'searchGoogle': setSetting('searchEngine', 'google'); break;
    case 'reader': readerMode(); break;
    case 'showFile': if (typeof args[0] === 'string' && fs.existsSync(args[0])) shell.showItemInFolder(args[0]); break;
    case 'backup': backupData(); break;
    case 'restore': restoreData(); break;
    case 'privateTab': createTab(HOME, { private: true }); break;
    case 'bmToggle': toggleBookmark(); break;
    case 'bmOpen': openBookmark(String(args[0]), args[1]); break;
    case 'bmMenu': showBookmarkMenu(String(args[0])); break;
    case 'bmOverflow': showBookmarkOverflow(args[0]); break;
    case 'find': findInPage(args[0], args[1] || {}); break;
    case 'findStop': stopFind(); break;
    case 'suggest': updateSuggest(args[0], args[1]); break;
    case 'suggestMove': moveSuggest(Number(args[0]) || 0); break;
    case 'suggestClose': hideSuggest(); break;
    case 'enter': acceptSuggest(args[0]); break;
    case 'updateCheck': checkUpdates(true); break;
    case 'updateInstall': installUpdate(); break;
    case 'shortcut': handleShortcut(args[0]); break;
    case 'split': toggleSplit(args[0]); break;
    case 'splitSwap': swapSplit(); break;
    case 'splitEnd': endSplit(); break;
    case 'splitRatio': setSplitRatio(args[0]); break;
    case 'splitDrag': setSplitDragging(!!args[0]); break;
    case 'pip': pipTab(t); break;
    case 'float': if (args[0] != null) floatTab(args[0]); else if (t) floatTab(t.id); break;
    case 'dock': dockTab(args[0]); break;
  }
});

// ------------------------------------------------------------------ Sitzung
function sessionTabs() {
  return tabs
    .filter(t => !t.url.startsWith('elektron://start') && !t.private)
    .map(t => ({ url: t.url, title: t.title, active: t.id === activeId }));
}

function saveSession() {
  settings.lastSession = settings.restoreSession ? sessionTabs() : null;
  saveSettingsNow();
}

// ------------------------------------------------------------------ Sitzungen (normal & privat)
const AUTO_ALLOW = new Set(['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write']);
const ASK = {
  media: 'Kamera/Mikrofon', notifications: 'Benachrichtigungen', geolocation: 'deinen Standort',
  'clipboard-read': 'die Zwischenablage', midi: 'MIDI-Geräte', midiSysex: 'MIDI-Geräte',
  'display-capture': 'deinen Bildschirm'
};

const permKey = (origin, permission, types) => `${origin}|${permission}${types ? '|' + types : ''}`;
const privatePerms = {}; // Entscheidungen in privaten Tabs – nur im Arbeitsspeicher
const permsOf = (ses) => (privateSes && ses === privateSes ? privatePerms : settings.permissions);
// Harmlos: Bildschirm anlassen beim Video, Speicher behalten, im Hintergrund fertig senden
const CHECK_OK = new Set(['screen-wake-lock', 'background-sync', 'background-fetch', 'persistent-storage', 'mediaKeySystem', 'automatic-fullscreen', 'storage-access']);
// Fragt eine Seite nur nach dem Stand, bekommt sie „nein“, solange du nichts erlaubt hast
function checkPermission(ses, permission, origin, details) {
  if (AUTO_ALLOW.has(permission) || CHECK_OK.has(permission)) return true;
  if (!ASK[permission]) return false;
  try { origin = new URL(origin).origin; } catch { return false; }
  if (/^(elektron|chrome-extension):/i.test(origin)) return true;
  const perms = permsOf(ses);
  if (permission === 'media') {
    const kind = details && details.mediaType;
    const rule = kind === 'video' ? settings.camera : settings.mic;
    if (rule === 'block') return false;
    return rule === 'allow' || perms[permKey(origin, 'media', kind)] === true || perms[permKey(origin, 'media', 'audio+video')] === true;
  }
  return perms[permKey(origin, permission)] === true;
}
// Rechte, über die du für diese Seite noch nicht entschieden hast – die Seite soll „noch nicht gefragt“ sehen, nicht „abgelehnt“
function undecidedFor(e) {
  if (!isTopFrame(e)) return [];
  let origin;
  try { origin = new URL(e.senderFrame.url).origin; } catch { return []; }
  const perms = permsOf(e.sender.session);
  const open = (key) => !Object.prototype.hasOwnProperty.call(perms, key);
  const out = [];
  for (const p of ['notifications', 'geolocation', 'clipboard-read', 'midi']) if (open(permKey(origin, p))) out.push(p);
  if (settings.camera !== 'block' && open(permKey(origin, 'media', 'video'))) out.push('camera');
  if (settings.mic !== 'block' && open(permKey(origin, 'media', 'audio'))) out.push('microphone');
  return out;
}
// Fragen nacheinander stellen – eine Seite kann dich nicht mit Fenstern überhäufen
let askQueue = Promise.resolve();
const asking = new Map();
function askPermission(key, fn) {
  if (asking.has(key)) return asking.get(key);
  const p = askQueue.then(fn).catch(() => false).finally(() => asking.delete(key));
  asking.set(key, p);
  askQueue = p;
  return p;
}
async function handlePermission(wc, permission, callback, details) {
  if (AUTO_ALLOW.has(permission)) return callback(true);
  if (!ASK[permission]) return callback(false);
  let host = '?', origin = '?';
  try { const u = new URL(details.requestingUrl); host = u.host; origin = u.origin; } catch {}
  const types = (details.mediaTypes || []).slice().sort().join('+');
  const key = permKey(origin, permission, types);
  const perms = permsOf(wc && wc.session);
  if (permission === 'media') {
    // Kamera/Mikrofon nach der Regel aus GX Control: blockieren, fragen oder erlauben
    const mt = details.mediaTypes || [];
    const rules = [];
    if (mt.includes('video')) rules.push(settings.camera);
    if (mt.includes('audio') || !mt.length) rules.push(settings.mic);
    if (rules.includes('block')) return callback(false);
    if (rules.every(r => r === 'allow')) return callback(true);
  }
  if (Object.prototype.hasOwnProperty.call(perms, key)) return callback(perms[key] === true);
  let what = ASK[permission];
  if (permission === 'media') {
    what = types === 'audio' ? 'dein Mikrofon' : types === 'video' ? 'deine Kamera' : 'Kamera und Mikrofon';
  }
  const isPrivate = perms === privatePerms;
  const allow = await askPermission((isPrivate ? 'p|' : '') + key, async () => {
  if (!alive(wc) || !win) return false;
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Erlauben', 'Blockieren'], defaultId: 1, cancelId: 1,
    title: 'Berechtigung', message: `${host} möchte auf ${what} zugreifen.`,
    checkboxLabel: 'Entscheidung merken', checkboxChecked: true
  });
  const yes = r.response === 0;
  if (r.checkboxChecked) { perms[key] = yes; if (!isPrivate) saveSettings(); }
  return yes;
  });
  callback(allow);
}

function configureSession(ses) {
  ses.setUserAgent(app.userAgentFallback, acceptLanguages());
  const startDir = path.join(__dirname, 'start');
  ses.protocol.handle('elektron', async (req) => {
    const u = new URL(req.url);
    if (u.hostname !== 'start') return new Response('Nicht gefunden', { status: 404 });
    let rel;
    try { rel = decodeURIComponent(u.pathname); } catch { return new Response('', { status: 400 }); }
    if (rel === '/user-bg') {
      const f = userBgFile();
      return f ? net.fetch(pathToFileURL(f).toString()) : new Response('', { status: 404 });
    }
    if (rel === '/favicon') return favicons.response(req.url);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(startDir, rel));
    if (!file.startsWith(startDir + path.sep)) return new Response('Verboten', { status: 403 });
    return (await ownFile(file)) || new Response('Nicht gefunden', { status: 404 });
  });
  // Schnittstelle für die eigenen Seiten (Lesezeichen, Verlauf, Downloads)
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'preload-internal.js') });
  try {
    const avail = ses.availableSpellCheckerLanguages || [];
    const c = i18n.current().code, base = c.split('-')[0];
    const want = [...new Set([c, ...avail.filter(l => l.split('-')[0] === base).slice(0, 1), 'de-DE', 'en-US'])].filter(l => avail.includes(l));
    ses.setSpellCheckerLanguages(want.length ? want.slice(0, 3) : ['de-DE', 'en-US']);
  } catch {}
  // Übersetzung der eigenen Seiten
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'preload-i18n.js') });
  ses.setPermissionRequestHandler(handlePermission);
  ses.setPermissionCheckHandler((_wc, permission, origin, details) => checkPermission(ses, permission, origin, details));
  ses.setDevicePermissionHandler(() => false); // USB-, HID- und serielle Geräte bekommt keine Webseite
  ses.on('will-download', onWillDownload);
  installRequestFilter(ses);
}

function setupSession() {
  app.userAgentFallback = cleanUserAgent(app.userAgentFallback);
  mainSes = session.fromPartition(PARTITION);
  configureSession(mainSes);
  favicons.init({ dir: path.join(app.getPath('userData'), 'favicons'), fetch: (u, o) => mainSes.fetch(u, o), isLocalHost: protect.isLocalHost });
}

function ensurePrivateSession() {
  if (privateSes) return;
  privateSes = session.fromPartition(PRIVATE_PARTITION);
  configureSession(privateSes);
  const rules = vpn.proxyRules();
  if (rules) privateSes.setProxy({ proxyRules: rules, proxyBypassRules: '<local>' }).catch(() => {});
  if (blocker && settings.adblock) enableAdblockOn(privateSes);
}

// ------------------------------------------------------------------ Downloads
let dlBroadcastTimer = null;

function onWillDownload(e, item, wc) {
  // Alle Stationen der Umleitung prüfen, nicht nur die letzte Adresse
  let chain = [];
  try { chain = item.getURLChain(); } catch {}
  const bad = settings.phishingProtect ? [item.getURL(), ...chain].find(u => protect.check(u) && !allowDanger.has(hostOf(u))) : null;
  if (bad) {
    item.cancel();
    countBlocked();
    toast(`Download blockiert: ${hostOf(bad)} verteilt bekannte Schadsoftware`);
    return;
  }
  const dir = app.getPath('downloads');
  const name = guard.safeFileName(item.getFilename());
  const ext = path.extname(name);
  let target = path.join(dir, name);
  for (let i = 1; fs.existsSync(target); i++) target = path.join(dir, `${path.basename(name, ext)} (${i})${ext}`);
  item.setSavePath(target);
  const id = 'd' + (downloadSeq++) + Date.now().toString(36);
  // Programme nicht ungefragt speichern, wenn du auf der Seite gar nichts angeklickt hast („Drive-by-Download“)
  if (guard.isDangerousFile(name) && wc && alive(wc) && /^https?:/i.test(wc.getURL()) && !gestures.recent(wc.id, 60000)) {
    item.pause();
    dialog.showMessageBox(win, {
      type: 'warning', buttons: ['Verwerfen', 'Speichern'], defaultId: 0, cancelId: 0, title: 'Programm speichern?',
      message: `${hostOf(item.getURL())} möchte ohne dein Zutun ein Programm speichern.`,
      detail: `${name}\n\n` + T('Hast du das nicht selbst gestartet, verwirf die Datei.')
    }).then((r) => { try { if (r.response === 1) item.resume(); else item.cancel(); } catch {} }).catch(() => { try { item.cancel(); } catch {} });
  }
  activeDownloads.set(id, item);
  const rec = store.addDownload({
    id, name: path.basename(target), path: target, url: item.getURL(), state: 'progressing',
    received: 0, total: item.getTotalBytes(), started: Date.now(), speed: 0
  });
  toast(`Download gestartet: ${rec.name}`, { action: 'Downloads', cmd: 'openInternal', arg: 'downloads' });
  let lastBytes = 0, lastT = Date.now(), speed = 0;
  item.on('updated', () => {
    const now = Date.now();
    const rcv = item.getReceivedBytes();
    const dt = (now - lastT) / 1000;
    if (dt >= 0.5) { speed = Math.max(0, (rcv - lastBytes) / dt); lastBytes = rcv; lastT = now; }
    store.updateDownload(id, { received: rcv, total: item.getTotalBytes(), speed });
    scheduleDownloadBroadcast();
  });
  item.once('done', (ev, state) => {
    activeDownloads.delete(id);
    const st = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'failed';
    store.updateDownload(id, {
      state: st, received: item.getReceivedBytes(),
      total: item.getTotalBytes() || item.getReceivedBytes(), speed: 0
    }, true);
    if (st === 'completed') {
      markFromInternet(item.getSavePath(), item.getURL(), item.getReferrer && item.getReferrer());
      flows.event('download', { name: rec.name });
      if ((settings.scanDownloads && protect.defenderPath()) || settings.cloudScan) scanDownload(id, rec.name, item.getSavePath());
      else toast(`Download fertig: ${rec.name}`, { action: 'Im Ordner zeigen', cmd: 'openDownload', arg: id });
    } else if (st === 'failed') toast(`Download fehlgeschlagen: ${rec.name}`);
    broadcastDownloads();
  });
  broadcastDownloads();
}

// Windows-Markierung „aus dem Internet“ (Mark of the Web): Beim Öffnen prüft Windows SmartScreen
// die Datei und Office öffnet Dokumente in der geschützten Ansicht – wie bei Edge und Chrome.
function markFromInternet(file, url, referrer) {
  if (process.platform !== 'win32' || !file) return;
  const clean = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin + x.pathname : ''; } catch { return ''; } };
  const host = clean(url), ref = clean(referrer || '');
  const body = '[ZoneTransfer]\r\nZoneId=3\r\n' + (ref ? `ReferrerUrl=${ref}\r\n` : '') + (host ? `HostUrl=${host}\r\n` : '');
  try { fs.writeFileSync(file + ':Zone.Identifier', body); } catch {}
}

// Zwei Virenscanner gleichzeitig: Microsoft Defender (auf dem PC) und die Malware Hash Registry
// (Abgleich des Fingerabdrucks mit über 30 Antivirus-Datenbanken).
async function scanDownload(id, name, file) {
  store.updateDownload(id, { scan: 'scanning' }, true);
  broadcastDownloads();
  const useDefender = settings.scanDownloads && !!protect.defenderPath();
  const [def, hash] = await Promise.all([
    useDefender ? protect.scanFile(file) : Promise.resolve('off'),
    settings.cloudScan ? hashscan.scanFile(file).catch(() => ({ result: 'unavailable' })) : Promise.resolve({ result: 'off' })
  ]);
  const scanners = [];
  if (def === 'clean') scanners.push('defender');
  if (hash.result === 'clean') scanners.push('hash');
  if (def === 'threat') {
    store.updateDownload(id, { scan: 'threat', state: 'virus', virusBy: 'defender' }, true);
    toast(`Virus gefunden in ${name} – Windows Defender hat die Datei entfernt`);
  } else if (hash.result === 'threat') {
    const moved = quarantine(file, name);
    store.updateDownload(id, { scan: 'threat', state: 'virus', virusBy: 'hash', virusPercent: hash.percent, quarantine: moved || null }, true);
    toast(moved
      ? `Schadsoftware erkannt in ${name} – Volt hat die Datei in Quarantäne verschoben`
      : `Schadsoftware erkannt in ${name} – bitte nicht öffnen und löschen`);
  } else {
    const result = scanners.length ? 'clean' : 'unavailable';
    store.updateDownload(id, { scan: result, scanners }, true);
    toast(result === 'clean'
      ? (scanners.length === 2 ? `${name} ist fertig – 2 Virenscanner: kein Virus gefunden` : `${name} ist fertig – kein Virus gefunden`)
      : `Download fertig: ${name}`,
      { action: 'Im Ordner zeigen', cmd: 'openDownload', arg: id });
  }
  broadcastDownloads();
}

// Verdächtige Datei aus dem Download-Ordner holen: umbenannt (nicht mehr ausführbar) im Profilordner
function quarantine(file, name) {
  try {
    const dir = path.join(app.getPath('userData'), 'Quarantaene');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${Date.now()}-${String(name).replace(/[^\w.\- ]+/g, '_')}.gesperrt`);
    try { fs.renameSync(file, target); }
    catch { fs.copyFileSync(file, target); fs.unlinkSync(file); }
    return target;
  } catch { return null; }
}

function downloadSummary() {
  let rcv = 0, tot = 0, unknown = false;
  for (const item of activeDownloads.values()) {
    rcv += item.getReceivedBytes();
    const t = item.getTotalBytes();
    if (t) tot += t; else unknown = true;
  }
  return {
    active: activeDownloads.size,
    progress: activeDownloads.size && tot && !unknown ? rcv / tot : null,
    any: store.downloads().length > 0
  };
}

function internalPages(prefix) {
  const views = tabs.map(t => t.view).concat(Array.from(panelViews.values()));
  return views.filter(v => v && alive(v.webContents) && v.webContents.getURL().startsWith(prefix)).map(v => v.webContents);
}
function funkiaTab(mode, text) {
  createTab(`elektron://start/funkia.html?mode=${encodeURIComponent(mode)}&q=${encodeURIComponent(String(text).slice(0, 6000))}`);
}

function scheduleDownloadBroadcast() {
  if (dlBroadcastTimer) return;
  dlBroadcastTimer = setTimeout(() => { dlBroadcastTimer = null; broadcastDownloads(); }, 400);
}

function broadcastDownloads() {
  pushState();
  const data = store.downloads();
  for (const wc of internalPages('elektron://start/downloads')) wc.send('internal:downloads-changed', data);
}

function findDownload(id) { return store.downloads().find(d => d.id === id); }

// ------------------------------------------------------------------ Lesezeichen
function bookmarksChanged() {
  pushState();
  for (const wc of internalPages('elektron://start/bookmarks')) wc.send('internal:bookmarks-changed');
}

function toggleBookmark() {
  const t = activeTab();
  if (!t || !/^(https?|file):/i.test(t.url)) return;
  const ex = store.findBookmark(t.url);
  if (ex) { store.removeBookmark(ex.id); toast('Lesezeichen entfernt'); }
  else {
    store.addBookmark(t.url, t.title);
    toast('Lesezeichen gespeichert', { action: 'Verwalten', cmd: 'openInternal', arg: 'bookmarks' });
  }
  bookmarksChanged();
}

function openBookmark(id, mode) {
  const b = store.bookmarks().find(x => x.id === id);
  if (!b) return;
  if (mode === 'tab') createTab(b.url, { activate: false });
  else if (mode === 'private') createTab(b.url, { private: true });
  else navigate(b.url);
}

function showBookmarkMenu(id) {
  const b = store.bookmarks().find(x => x.id === id);
  if (!b) return;
  Menu.buildFromTemplate([
    { label: 'Öffnen', click: () => openBookmark(id, 'same') },
    { label: 'In neuem Tab öffnen', click: () => openBookmark(id, 'tab') },
    { label: 'In privatem Tab öffnen', click: () => openBookmark(id, 'private') },
    { type: 'separator' },
    { label: 'Bearbeiten …', click: () => openInternal('bookmarks') },
    { label: 'Löschen', click: () => { store.removeBookmark(id); bookmarksChanged(); } },
    { type: 'separator' },
    { label: 'Lesezeichenleiste ausblenden', click: () => setSetting('showBookmarkBar', false) }
  ]).popup({ window: win });
}

function showBookmarkOverflow(ids) {
  const all = store.bookmarks();
  const items = (ids || []).map(id => all.find(b => b.id === id)).filter(Boolean);
  if (!items.length) return;
  Menu.buildFromTemplate([
    ...items.map(b => ({ label: (b.title || b.url).slice(0, 60), click: () => openBookmark(b.id, 'same') })),
    { type: 'separator' },
    { label: 'Alle Lesezeichen verwalten …', click: () => openInternal('bookmarks') }
  ]).popup({ window: win });
}

function importBookmarks(src) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const candidates = {
    edge: [path.join(local, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks')],
    chrome: [path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks')],
    operagx: [
      path.join(roaming, 'Opera Software', 'Opera GX Stable', 'Default', 'Bookmarks'),
      path.join(roaming, 'Opera Software', 'Opera GX Stable', 'Bookmarks')
    ]
  }[src] || [];
  const file = candidates.find(f => { try { return fs.existsSync(f); } catch { return false; } });
  if (!file) return { error: 'keine Lesezeichen gefunden – ist der Browser auf diesem PC installiert?' };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const list = [];
    const walk = (n) => {
      if (!n) return;
      if (n.type === 'url' && n.url) list.push({ url: n.url, title: n.name });
      (n.children || []).forEach(walk);
    };
    Object.values(data.roots || {}).forEach(walk);
    const added = store.importBookmarks(list);
    bookmarksChanged();
    return { added };
  } catch {
    return { error: 'die Lesezeichen-Datei konnte nicht gelesen werden.' };
  }
}

// ------------------------------------------------------------------ Erweiterungen
function extensionsChanged() {
  pushState();
  for (const wc of internalPages('elektron://start/extensions')) wc.send('internal:extensions-changed');
}

// ------------------------------------------------------------------ Screenshot
async function screenshot(full) {
  const t = activeTab();
  if (!t || !t.view) return;
  const wc = t.view.webContents;
  let img;
  try {
    if (full) {
      ensureDebugger(wc);
      const m = await wc.debugger.sendCommand('Page.getLayoutMetrics');
      const size = m.cssContentSize || m.contentSize;
      const h = Math.min(Math.ceil(size.height), 16000);
      const r = await wc.debugger.sendCommand('Page.captureScreenshot', {
        format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: Math.ceil(size.width), height: h, scale: 1 }
      });
      img = nativeImage.createFromBuffer(Buffer.from(r.data, 'base64'));
    } else {
      img = await wc.capturePage();
    }
  } catch (e) {
    toast('Screenshot hat nicht geklappt');
    return;
  }
  const dir = path.join(app.getPath('pictures'), 'Volt');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-');
  const file = path.join(dir, `Screenshot ${stamp}.png`);
  fs.writeFileSync(file, img.toPNG());
  try { if (typeof clipboard.writeImage === 'function') clipboard.writeImage(img); else clipboard.write({ image: img }); } catch {}
  toast('Screenshot kopiert – mit Strg+V in Discord einfügen', { action: 'Im Ordner zeigen', cmd: 'showFile', arg: file });
}

// ------------------------------------------------------------------ KI (Claude / ChatGPT in der Seitenleiste)
function openAI(prompt) {
  const ai = settings.preferredAI === 'chatgpt' ? 'chatgpt' : 'claude';
  const url = ai === 'chatgpt'
    ? 'https://chatgpt.com/?q=' + encodeURIComponent(prompt)
    : 'https://claude.ai/new?q=' + encodeURIComponent(prompt);
  if (panel !== 'web:' + ai) togglePanel('web:' + ai);
  const v = panelViews.get(ai);
  if (v && alive(v.webContents)) v.webContents.loadURL(url);
}

async function aiAboutPage(tab, mode) {
  if (!tab || !tab.view) return;
  const wc = tab.view.webContents;
  let text = '';
  try {
    text = await wc.executeJavaScriptInIsolatedWorld(998, [{ code: `(() => {
      const el = document.querySelector('article, main, [role=main]') || document.body;
      return (el ? el.innerText : '').replace(/\\s+/g, ' ').trim().slice(0, 1800);
    })()` }]);
  } catch {}
  const head = T(mode === 'explain'
    ? 'Erkläre mir einfach und auf Deutsch, worum es auf dieser Webseite geht.'
    : 'Fasse diese Webseite kurz und auf Deutsch zusammen – die wichtigsten Punkte als Liste.');
  openAI(`${head}\n${T('Titel:')} ${wc.getTitle()}\n${T('Adresse:')} ${wc.getURL()}\n\n${T('Text (Auszug):')}\n${text}`);
}

// ------------------------------------------------------------------ Übersetzen
function translateTarget() { const c = i18n.current().code; return c === 'nb' ? 'no' : c === 'fil' ? 'tl' : c; }
function translatePage(tab) {
  if (!tab || !/^https?:/i.test(tab.url)) return;
  navigate(`https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(translateTarget())}&u=` + encodeURIComponent(tab.url));
}
function translateText(text) {
  createTab(`https://translate.google.com/?sl=auto&tl=${encodeURIComponent(translateTarget())}&op=translate&text=` + encodeURIComponent(text.slice(0, 4000)));
}

// ------------------------------------------------------------------ Lesemodus
const readerArticles = new Map();
let readerSeq = 1;
let readabilitySrc = null;
async function readerMode() {
  const t = activeTab();
  if (!t || !t.view || !/^https?:/i.test(t.url)) return;
  const wc = t.view.webContents;
  try {
    if (!readabilitySrc) readabilitySrc = fs.readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8');
    const art = await wc.executeJavaScriptInIsolatedWorld(997, [{ code: readabilitySrc + `
      ;(() => { try { const r = new Readability(document.cloneNode(true)).parse();
        return r && r.content && r.length > 400 ? { title: r.title, byline: r.byline, site: r.siteName, content: r.content } : null;
      } catch (e) { return null; } })()` }]);
    if (!art) { toast('Für diese Seite gibt es keinen Lesemodus'); return; }
    const id = 'r' + (readerSeq++);
    readerArticles.set(id, { ...art, url: wc.getURL() });
    if (readerArticles.size > 30) readerArticles.delete(readerArticles.keys().next().value);
    wc.loadURL(`elektron://start/reader.html?id=${id}&u=${encodeURIComponent(wc.getURL())}`);
  } catch (e) {
    toast('Für diese Seite gibt es keinen Lesemodus');
  }
}

// ------------------------------------------------------------------ Sichern & Wiederherstellen
const BACKUP_KEYS = ['accent', 'accentNormal', 'style', 'background', 'preferredAI', 'ramLimit', 'cpuLimit', 'netLimit',
  'autoSleep', 'adblock', 'ytSkip', 'camera', 'mic', 'autoPip', 'showBookmarkBar', 'freezeOnMinimize', 'restoreSession',
  'httpsOnly', 'phishingProtect', 'scanDownloads', 'cloudScan', 'secureDns', 'blockThirdPartyCookies', 'fingerprintProtect', 'cleanLinks', 'gpc', 'webrtcProtect', 'preconnect', 'searchEngine', 'searchSuggest', 'hyperWeb', 'siteStyles', 'uiCss', 'overviewMode', 'indexUrl',
  'gpuProfile', 'avolosRam', 'refererTrim', 'energyMode', 'gameShield', 'gameShieldNet', 'shieldGames', 'passwordManager', 'vpnLocation', 'popupBlock', 'fastTabs', 'vpnKillSwitch'];
async function backupData() {
  const r = await dialog.showSaveDialog(win, {
    title: 'Lesezeichen und Einstellungen sichern',
    defaultPath: path.join(app.getPath('documents'), `Volt-Sicherung-${new Date().toISOString().slice(0, 10)}.json`),
    filters: [{ name: 'Volt-Sicherung', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePath) return;
  const data = { app: 'Volt', version: 1, created: new Date().toISOString(),
    bookmarks: store.bookmarks().map(b => ({ url: b.url, title: b.title })),
    settings: Object.fromEntries(BACKUP_KEYS.map(k => [k, settings[k]])) };
  fs.writeFileSync(r.filePath, JSON.stringify(data, null, 2));
  toast('Sicherung gespeichert', { action: 'Im Ordner zeigen', cmd: 'showFile', arg: r.filePath });
}
async function restoreData() {
  const r = await dialog.showOpenDialog(win, {
    title: 'Sicherung wiederherstellen', properties: ['openFile'],
    filters: [{ name: 'Volt-Sicherung', extensions: ['json'] }]
  });
  if (r.canceled || !r.filePaths[0]) return;
  try {
    const data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    if (!['Volt', 'Elektron', 'Elektron GX'].includes(data.app)) throw new Error('keine Volt-Sicherung');
    const added = store.importBookmarks(Array.isArray(data.bookmarks) ? data.bookmarks : []);
    for (const k of BACKUP_KEYS) if (data.settings && Object.prototype.hasOwnProperty.call(data.settings, k) && guard.validSetting(k, data.settings[k], DEFAULTS[k])) settings[k] = data.settings[k];
    settings.shieldGames = avolos.cleanCustomGames(settings.shieldGames);
    settings.indexUrl = cleanIndexUrl(settings.indexUrl) || '';
    if (!BACKGROUNDS.includes(settings.background)) settings.background = DEFAULTS.background;
    cleanStyles();
    applyAllStyles();
    saveSettings();
    bookmarksChanged();
    lookChanged();
    toast(`Wiederhergestellt: ${added} neue Lesezeichen und deine Einstellungen`);
  } catch (e) {
    toast('Diese Datei konnte nicht gelesen werden');
  }
}

// ------------------------------------------------------------------ Eigene Seiten
// ------------------------------------------------------------------ Volt Studio (früher Elektron Studio)
// Bilder aus dem Internet für den Shader-Editor laden (ohne Cookies, nur echte Bilder, max. 25 MB)
async function studioFetchImage(url) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, error: 'Ungültige Adresse' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: 'Nur http- und https-Adressen' };
  if (protect.isLocalHost(u.hostname) && !process.env.ELEKTRON_TEST) return { ok: false, error: 'Lokale Adressen sind nicht erlaubt' };
  if (settings.phishingProtect && protect.check(u.href)) return { ok: false, error: 'Diese Seite steht auf der Liste gefährlicher Seiten' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await mainSes.fetch(u.href, { signal: ctl.signal, credentials: 'omit' });
    if (!res.ok) return { ok: false, error: `Server antwortet mit Fehler ${res.status}` };
    const len = Number(res.headers.get('content-length') || 0);
    if (len > 25 * 1024 * 1024) return { ok: false, error: 'Bild ist zu groß (max. 25 MB)' };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 25 * 1024 * 1024) return { ok: false, error: 'Bild ist zu groß (max. 25 MB)' };
    const type = imageType(buf) || '';
    if (!type) return { ok: false, error: 'Unter dieser Adresse liegt kein Bild (Tipp: Rechtsklick auf ein Bild → „Bildadresse kopieren“)' };
    return { ok: true, dataUrl: `data:${type};base64,${buf.toString('base64')}` };
  } catch (e) {
    return { ok: false, error: e.name === 'AbortError' ? 'Zeitüberschreitung beim Laden' : 'Bild konnte nicht geladen werden' };
  } finally { clearTimeout(timer); }
}
function imageType(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x47 && buf[1] === 0x49) return 'image/gif';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.slice(4, 12).toString().startsWith('ftypavif')) return 'image/avif';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  return null;
}
// Fertiges Studio-Bild als Startseiten-Hintergrund
function studioSetBackground(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return false;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 60 * 1024 * 1024 || imageType(buf) !== 'image/png') return false;
  const dir = app.getPath('userData');
  try {
    for (const f of fs.readdirSync(dir)) if (/^hintergrund\./i.test(f)) fs.unlinkSync(path.join(dir, f));
    fs.writeFileSync(path.join(dir, 'hintergrund.png'), buf);
  } catch { return false; }
  userBg = undefined;
  settings.background = 'eigenes';
  settings.bgVersion = (settings.bgVersion || 0) + 1;
  saveSettings();
  lookChanged();
  return true;
}
// Was die Abläufe im Browser tun dürfen
function setupFlows() {
  flows.init({
    openTab: (url, activate) => createTab(url, { activate }),
    isGaming: () => gamingMode,
    setGaming: (on) => { if (!!on !== gamingMode) setGamingMode(!!on); },
    setAdblock: (on) => { if (!!on !== settings.adblock) { setAdblock(!!on); pushState(); } },
    toast: (text) => toast(text),
    muteAll: (mute) => { for (const t of tabs) if (t.view && alive(t.view.webContents)) { t.muted = mute; t.view.webContents.setAudioMuted(mute); } pushState(); },
    screenshot: (full) => screenshot(full),
    reader: () => readerMode(),
    closeActive: () => { const t = activeTab(); if (t) closeTab(t.id); },
    openPanel: (which) => { const name = which === 'gx' ? 'gx' : 'web:' + which; if (which === 'gx' || WEB_PANELS[which]) { if (panel !== name) togglePanel(name); } },
    setBackground: (bg) => { if (BACKGROUNDS.includes(bg)) setSetting('background', bg); },
    setStyle: (st) => { if (settings.style !== st) setStyle(st); },
    activeUrl: () => { const t = activeTab(); return t ? t.url : ''; }
  });
  flows.setGraph(settings.flows || { nodes: [], links: [] }, settings.flowsEnabled !== false);
}

function openInternal(page) {
  const url = `elektron://start/${page}.html`;
  const ex = tabs.find(t => t.url.startsWith(url) && !t.private);
  if (ex) activateTab(ex.id);
  else createTab(url);
}

// Übersetzungen für die eigenen Seiten (preload-i18n.js)
ipcMain.on('i18n-dict', (e) => {
  let url = '';
  try { url = (e.senderFrame && e.senderFrame.url) || e.sender.getURL(); } catch {}
  if (!/^elektron(-ui)?:/.test(url)) { e.returnValue = null; return; }
  const c = i18n.current();
  e.returnValue = { code: c.code, dir: c.dir, keys: c.keys, values: c.values };
});
function setLanguage(code) {
  settings.language = code === 'auto' || i18n.available(code) ? code : 'auto';
  saveSettings();
  i18n.load(resolveLanguage());
  for (const ses of [mainSes, privateSes]) if (ses) { try { ses.setUserAgent(app.userAgentFallback, acceptLanguages()); } catch {} }
  dropWarm(); scheduleWarm(3000);
  lastState = '';
  // Oberfläche und eigene Seiten neu laden
  if (uiView && alive(uiView.webContents)) uiView.webContents.reload();
  if (suggestView && alive(suggestView.webContents)) suggestView.webContents.reload();
  for (const f of floatsByBar.values()) if (alive(f.bar.webContents)) f.bar.webContents.reload();
  for (const t of tabs) if (t.view && alive(t.view.webContents) && /^elektron:/.test(t.view.webContents.getURL())) t.view.webContents.reload();
  setTimeout(() => toast(`${i18n.info().name} ✓`), 1200);
}

// AMP-Seiten (abgespeckte Google-Kopien) → Originalseite laden
const deampDone = new Map(); // webContents-ID -> zuletzt umgeleitete Adresse (gegen Schleifen)
ipcMain.on('deamp', (e, canonical) => {
  if (!settings.cleanLinks) return;
  const wc = e.sender;
  if (!e.senderFrame || e.senderFrame !== wc.mainFrame) return;
  if (!tabs.some(t => t.view && t.view.webContents === wc)) return;
  let target;
  try { target = new URL(String(canonical)); } catch { return; }
  if (!/^https?:$/.test(target.protocol)) return;
  const cur = wc.getURL();
  if (target.href === cur || deampDone.get(wc.id) === cur) return;
  deampDone.set(wc.id, target.href);
  linksCleaned++;
  wc.loadURL(target.href);
});

// Fingerprint-Schutz: Einstellungen für das Seiten-Skript (preload-internal.js)
const FP_SEED = Math.floor(Math.random() * 0x7fffffff);
ipcMain.on('fp-config', (e) => {
  let top = '';
  try { top = (e.senderFrame && e.senderFrame.top && e.senderFrame.top.url) || e.sender.getURL(); } catch {}
  e.returnValue = { undecided: undecidedFor(e), on: !!settings.fingerprintProtect && shieldOn(top, 'fp'), seed: FP_SEED, gpc: !!settings.gpc, deamp: !!settings.cleanLinks,
    pw: !!(settings.passwordManager && passwordsReady && passwords.available() && isTopFrame(e) && passwords.originOf(top)) };
});

// ------------------------------------------------------------------ Passwort-Manager
// Die Seite meldet nur, was du eingetippt hast. Woher (welche Seite) bestimmt Volt selbst
// aus dem Frame – einer Seite wird nie geglaubt, für wen sie sich ausgibt.
let passwordsReady = false;
let pendingPw = null; // { id, origin, username, password, at }
function initPasswords() {
  // Nur im Test unter Linux ohne Schlüsselbund: die Testverschlüsselung von Chromium erlauben
  if (process.env.ELEKTRON_TEST && process.platform === 'linux') { try { safeStorage.setUsePlainTextEncryption(true); } catch {} }
  try { passwords.init(app.getPath('userData'), safeStorage); passwordsReady = true; } catch (e) { console.warn('Passwort-Manager:', e.message); }
}
function isTopFrame(e) {
  try { return !!e.senderFrame && !e.senderFrame.parent && e.senderFrame === e.sender.mainFrame; } catch { return false; }
}
function pwOriginOf(e) {
  if (!isTopFrame(e)) return null;
  const t = tabByWcId(e.sender.id);
  if (!t) return null; // nur echte Tabs, keine Seitenleiste
  return { origin: passwords.originOf(e.senderFrame.url), tab: t };
}
ipcMain.on('pw-capture', (e, username, password) => {
  if (!settings.passwordManager || !passwordsReady || !passwords.available()) return;
  const src = pwOriginOf(e);
  if (!src || !src.origin || src.tab.private) return;
  username = String(username || '').slice(0, 300); password = String(password || '').slice(0, 1000);
  const offer = passwords.shouldOffer(src.origin, username, password);
  if (!offer) return;
  pendingPw = { id: crypto.randomBytes(6).toString('hex'), origin: src.origin, username, password, at: Date.now() };
  const host = src.origin.replace(/^https?:\/\/(www\.)?/, '');
  toast((offer === 'neu' ? 'Passwort für {0} speichern?' : 'Geändertes Passwort für {0} speichern?').replace('{0}', host),
    { action: 'Speichern', cmd: 'pwSave', arg: pendingPw.id });
});
function savePendingPassword(id) {
  const p = pendingPw;
  if (!p || p.id !== id || Date.now() - p.at > 5 * 60000) return;
  pendingPw = null;
  try { passwords.save(p.origin, p.username, p.password); toast('Passwort gespeichert', { action: 'Passwörter', cmd: 'openInternal', arg: 'passwords' }); }
  catch (err) { toast('Passwort konnte nicht gespeichert werden'); }
  for (const wc of internalPages('elektron://start/passwords')) wc.send('internal:passwords-changed');
}
ipcMain.handle('pw-get', (e, typedUser) => {
  if (!settings.passwordManager || !passwordsReady) return null;
  const src = pwOriginOf(e);
  if (!src || !src.origin) return null;
  const list = passwords.forOrigin(src.origin);
  if (!list.length) return null;
  const typed = String(typedUser || '').trim().toLowerCase();
  // Steht schon ein anderer Benutzername da, nie das Passwort eines anderen Kontos eintragen
  const pick = typed ? list.find(x => x.username.toLowerCase() === typed) : list[0];
  if (!pick) return null;
  passwords.markUsed(pick.id);
  return { username: pick.username, password: pick.password, count: list.length };
});
let pwClipTimer = null;
function copySecret(text) {
  clipboard.writeText(text);
  clearTimeout(pwClipTimer);
  // Nach 30 Sekunden wieder aus der Zwischenablage entfernen (nur wenn noch dasselbe drinsteht)
  pwClipTimer = setTimeout(() => { if (clipboard.readText() === text) clipboard.writeText(''); }, 30000);
}

ipcMain.handle('internal', async (e, name, ...args) => {
  // Nur eigene Seiten, nur das Hauptfenster (nie eingebettet), und jede Seite nur ihre eigenen Befehle
  const from = isTopFrame(e) ? e.senderFrame.url : '';
  if (!guard.mayInvoke(from, name)) throw new Error('nicht erlaubt');
  switch (name) {
    case 'bookmarks.list': return store.bookmarks();
    case 'bookmarks.update': store.updateBookmark(String(args[0]), args[1] || {}); bookmarksChanged(); return true;
    case 'bookmarks.remove': store.removeBookmark(String(args[0])); bookmarksChanged(); return true;
    case 'bookmarks.move': store.moveBookmark(String(args[0]), Number(args[1])); bookmarksChanged(); return true;
    case 'bookmarks.import': return importBookmarks(String(args[0]));
    case 'history.search': return store.searchHistory(String(args[0] || ''), 600);
    case 'history.remove': store.removeVisit(String(args[0])); return true;
    case 'history.clear': store.clearHistory(Number(args[0]) || 0); return true;
    case 'downloads.list': return store.downloads();
    case 'downloads.open': {
      const d = findDownload(String(args[0]));
      if (!d) return false;
      if (!fs.existsSync(d.path)) { store.updateDownload(d.id, { state: 'missing' }, true); broadcastDownloads(); return false; }
      if (d.scan === 'threat' || d.state === 'virus') { toast('Diese Datei ist als Schadsoftware bekannt und wird nicht geöffnet'); return false; }
      if (d.scan === 'scanning') { toast('Die Datei wird noch auf Viren geprüft – bitte kurz warten'); return false; }
      if (guard.isDangerousFile(d.path) && d.scan !== 'clean') {
        const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Abbrechen', 'Trotzdem öffnen'], defaultId: 0, cancelId: 0,
          title: 'Programm öffnen?', message: 'Diese Datei ist ein Programm und wurde nicht auf Viren geprüft.', detail: `${d.name}\n${hostOf(d.url)}` });
        if (r.response !== 1) return false;
      }
      shell.openPath(d.path);
      return true;
    }
    case 'downloads.show': {
      const d = findDownload(String(args[0]));
      if (d) shell.showItemInFolder(d.path);
      return true;
    }
    case 'downloads.cancel': { const it = activeDownloads.get(String(args[0])); if (it) it.cancel(); return true; }
    case 'downloads.retry': { const d = findDownload(String(args[0])); if (d && /^https?:/i.test(d.url)) mainSes.downloadURL(d.url); return true; }
    case 'downloads.remove': store.removeDownload(String(args[0])); broadcastDownloads(); return true;
    case 'downloads.clear': store.clearDownloads(); broadcastDownloads(); return true;
    case 'downloads.folder': shell.openPath(app.getPath('downloads')); return true;
    case 'protect.allow': {
      const h = hostOf(String(args[0]));
      if (h) allowDanger.add(h);
      return true;
    }
    case 'protect.allowHttp': {
      const h = hostOf(String(args[0]));
      if (h) allowHttp.add(h);
      return true;
    }
    case 'vpn.state': return vpnPageState();
    case 'vpn.connect': vpnSetLocation(String(args[0] || 'auto')); return vpnPageState();
    case 'vpn.off': vpnToggle(false); return vpnPageState();
    case 'funkia.status': return funkia.status();
    case 'funkia.download': funkia.download(); return true;
    case 'funkia.cancel': funkia.cancelDownload(); return true;
    case 'funkia.stop': funkia.stop(); return true;
    case 'funkia.forget': funkia.forget(String(args[0] || '')); return true;
    case 'funkia.remove': await funkia.remove(); return true;
    case 'funkia.ask': {
      const conv = String(args[0] || '').slice(0, 40), sender = e.sender;
      if (shield) throw new Error(T('Funkia pausiert, solange du spielst (Spiel-Schutz).'));
      return funkia.ask(conv, String(args[1] || ''), String(args[2] || ''), (c) => { if (!sender.isDestroyed()) sender.send('internal:funkia-chunk', { conv, ...c }); });
    }
    case 'pw.list': return passwordsReady ? passwords.list() : { available: false, entries: [], never: [] };
    case 'pw.reveal': return passwordsReady ? passwords.reveal(String(args[0])) : null;
    case 'pw.copy': { const v = passwordsReady ? passwords.reveal(String(args[0])) : null; if (v) copySecret(v); return !!v; }
    case 'pw.copyText': copySecret(String(args[0] || '').slice(0, 1000)); return true;
    case 'pw.remove': return passwordsReady && passwords.remove(String(args[0]));
    case 'pw.update': return passwordsReady && passwords.update(String(args[0]), { username: args[1] && args[1].username, password: args[1] && args[1].password });
    case 'pw.add': {
      if (!passwordsReady) return { ok: false };
      let site = String(args[0] || '').trim();
      if (site && !/^https?:\/\//i.test(site)) site = 'https://' + site;
      try { passwords.save(site, String(args[1] || ''), String(args[2] || '')); return { ok: true }; } catch (err) { return { ok: false, error: err.message }; }
    }
    case 'pw.removeNever': if (passwordsReady) passwords.removeNever(String(args[0])); return true;
    case 'pw.generate': return passwords.generate(Math.min(64, Math.max(12, Number(args[0]) || 20)));
    case 'look': return lookInfo();
    case 'hyper.info': return hyperInfo();
    case 'design.get': return { sites: settings.siteStyles, ui: settings.uiCss };
    case 'design.save': return saveSiteStyle(String(args[0] || ''), String(args[1] || ''));
    case 'design.ui': settings.uiCss = String(args[0] || '').slice(0, STYLE_MAX); saveSettings(); applyUiStyle(); return true;
    case 'hyper.resolve': { const u = toURL(String(args[0] || '').slice(0, 2000)); return u && /^(https?:|elektron:\/\/start\/)/i.test(u) ? (hyper.calc(String(args[0])) !== null ? 'elektron://start/search.html?q=' + encodeURIComponent(String(args[0]).trim()) : u) : null; }
    case 'hyper.setWeb': if (WEB_ENGINES.includes(args[0])) { settings.hyperWeb = args[0]; saveSettings(); } return hyperInfo();
    case 'hyper.wiki': return hyperWiki(String(args[0] || '').slice(0, 300));
    case 'hyper.web': return indexSearch(String(args[0] || '').slice(0, 200), Number(args[1]) || 1);
    case 'hyper.live': return hyperLive(String(args[0] || '').slice(0, 300));
    case 'hyper.summary': return hyperSummary(String(args[0] || '').slice(0, 300));
    case 'steam.games': return extras.steamGames();
    case 'steam.play': {
      const id = String(args[0]);
      if (/^\d{1,10}$/.test(id)) shell.openExternal('steam://rungameid/' + id);
      return true;
    }
    case 'reader.get': return readerArticles.get(String(args[0])) || null;
    case 'look.chooseBg': chooseBackground(); return true;
    case 'studio.fetchImage': return studioFetchImage(String(args[0] || ''));
    case 'studio.setBackground': return studioSetBackground(String(args[0] || ''));
    case 'flows.get': return { graph: settings.flows || { nodes: [], links: [] }, enabled: settings.flowsEnabled !== false };
    case 'flows.save': {
      settings.flows = flows.setGraph(args[0], args[1] !== false);
      settings.flowsEnabled = args[1] !== false;
      saveSettings();
      return true;
    }
    case 'flows.test': return flows.test(String(args[0] || ''));
    case 'lang.list': return { setting: settings.language || 'auto', current: i18n.current().code, system: systemLanguage(),
      languages: i18n.LANGUAGES.filter(l => i18n.available(l.code)).map(l => ({ code: l.code, name: l.name, en: l.en, flags: l.flags, dir: l.dir || 'ltr' })) };
    case 'lang.set': setLanguage(String(args[0] || 'auto')); return true;
    case 'ext.list': return extmod.list();
    case 'welcome.state': return Object.keys(extmod.RECOMMENDED).map(id => ({ id, installed: extmod.isInstalled(id) }));
    case 'welcome.install': return extmod.installRecommended(String(args[0]));
    case 'welcome.done': settings.welcomeDone = true; settings.welcomeVersion = 2; saveSettings(); return true;
    case 'welcome.store': extmod.openStore(String(args[0] || '')); return true;
    case 'ext.remove': return extmod.remove(String(args[0]));
    case 'ext.loadUnpacked': return extmod.loadUnpacked();
    case 'ext.update': await extmod.updateAll(); return true;
    case 'ext.store': extmod.openStore(args[0] ? String(args[0]) : ''); return true;
    case 'ext.options': if (/^chrome-extension:\/\//.test(String(args[0]))) createTab(String(args[0])); return true;
  }
  throw new Error('unbekannt: ' + name);
});

// ------------------------------------------------------------------ Suchen auf der Seite
function openFind() {
  if (!uiView) return;
  uiView.webContents.focus();
  uiView.webContents.send('find-open');
}

function findInPage(text, opts = {}) {
  const t = activeTab();
  if (!t || !t.view) return;
  const wc = t.view.webContents;
  if (!text) { wc.stopFindInPage('clearSelection'); uiView.webContents.send('find-result', { active: 0, matches: 0 }); return; }
  wc.findInPage(String(text), { forward: opts.forward !== false, findNext: !!opts.findNext, matchCase: false });
}

function stopFind() {
  const t = activeTab();
  if (t && t.view && alive(t.view.webContents)) t.view.webContents.stopFindInPage('keepSelection');
}

// ------------------------------------------------------------------ Vorschläge unter der Adressleiste
function ensureSuggestView() {
  if (suggestView) return;
  suggestView = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'preload-suggest.js'), contextIsolation: true, sandbox: true }
  });
  suggestView.setBackgroundColor('#00000000');
  suggestView.webContents.loadURL(uiUrl('suggest.html'));
  suggestView.webContents.on('did-finish-load', () => { if (suggest.open) showSuggest(); });
  suggestView.setVisible(false);
  win.contentView.addChildView(suggestView);
}

// ------------------------------------------------------------------ Suchmaschinen
const SEARCH_ENGINES = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=', suggest: () => `https://suggestqueries.google.com/complete/search?client=firefox&hl=${encodeURIComponent(i18n.current().code)}&q=` },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=', suggest: 'https://duckduckgo.com/ac/?type=list&q=' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=', suggest: 'https://search.brave.com/api/suggest?q=' },
  startpage: { name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=', suggest: null },
  // HyperSearch X: eigene Suchseite mit Sofort-Antworten, Wikipedia-Wissen und Websuche ohne Tracking
  hyper: { name: 'HyperSearch X', url: 'elektron://start/search.html?q=', suggest: () => `https://${hyper.wikiLang(i18n.current().code)}.wikipedia.org/w/api.php?action=opensearch&limit=6&namespace=0&format=json&search=` }
};
const WEB_ENGINES = ['duckduckgo', 'brave', 'startpage', 'google'];
function engine() { return SEARCH_ENGINES[settings.searchEngine] || SEARCH_ENGINES.google; }

// ------------------------------------------------------------------ HyperSearch X (start/search.html)
function hyperInfo() {
  return {
    lang: hyper.wikiLang(i18n.current().code),
    overview: settings.overviewMode,
    index: !!settings.indexUrl,
    web: settings.hyperWeb,
    engines: WEB_ENGINES.map(k => ({ id: k, name: SEARCH_ENGINES[k].name, url: SEARCH_ENGINES[k].url })),
    extra: [['yt', 'YouTube'], ['map', 'Karte'], ['gh', 'GitHub'], ['st', 'Steam']].map(([k, n]) => ({ id: k, name: n, url: hyper.BANGS[k].url })),
    bangs: Object.fromEntries(Object.entries(hyper.BANGS).map(([k, b]) => [k, typeof b.url === 'function' ? b.url(hyper.wikiLang(i18n.current().code)) : b.url]))
  };
}
const hyperCache = new Map();
async function hyperGet(url) {
  if (hyperCache.has(url)) return hyperCache.get(url);
  const p = mainSes.fetch(url, { headers: { 'Api-User-Agent': 'Volt-Browser HyperSearchX' } }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  hyperCache.set(url, p);
  p.catch(() => hyperCache.delete(url));
  if (hyperCache.size > 200) hyperCache.delete(hyperCache.keys().next().value);
  return p;
}
// ------------------------------------------------------------------ Eigener Suchindex (index-server/)
function cleanIndexUrl(v) {
  v = String(v || '').trim().replace(/\/+$/, '');
  if (!v) return '';
  try {
    const u = new URL(v);
    const local = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
    if (u.username || u.password || u.search || u.hash) return null;
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch { return null; }
}
const indexCache = new Map();
async function indexGet(pathAndQuery) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await mainSes.fetch(settings.indexUrl + pathAndQuery, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function indexStats() {
  if (!settings.indexUrl) return null;
  try { const s = await indexGet('/stats'); return { documents: Number(s.documents) || 0, queued: Number(s.queued) || 0 }; } catch { return null; }
}
async function indexSearch(q, page) {
  if (!settings.indexUrl || !q.trim()) return null;
  const lang = hyper.wikiLang(i18n.current().code);
  const key = `${q}|${page}|${lang}`;
  if (indexCache.has(key)) return indexCache.get(key);
  const d = await indexGet(`/search?q=${encodeURIComponent(q)}&page=${page}&lang=${encodeURIComponent(lang)}`);
  // Antwort des Servers prüfen: nur Text und echte Web-Adressen weitergeben
  const results = (Array.isArray(d.results) ? d.results : []).slice(0, 20).map(r => {
    let url = '';
    try { const u = new URL(String(r.url)); if (/^https?:$/.test(u.protocol)) url = u.href; } catch {}
    return url ? { title: String(r.title || url).slice(0, 200), url, host: new URL(url).hostname.replace(/^www\./, ''), snippet: String(r.snippet || '').slice(0, 320) } : null;
  }).filter(Boolean);
  const out = { total: Number(d.total) || results.length, results };
  indexCache.set(key, out);
  if (indexCache.size > 200) indexCache.delete(indexCache.keys().next().value);
  return out;
}

async function hyperWiki(q) {
  if (!q.trim()) return { total: 0, hits: [] };
  const lang = hyper.wikiLang(i18n.current().code);
  const d = await hyperGet(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=10&srprop=snippet&utf8=1&format=json`);
  const strip = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return {
    lang,
    total: (d.query && d.query.searchinfo && d.query.searchinfo.totalhits) || 0,
    hits: ((d.query && d.query.search) || []).map(h => ({
      title: String(h.title), snippet: strip(h.snippet),
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`
    }))
  };
}
async function hyperSummary(title) {
  if (!title.trim()) return null;
  const lang = hyper.wikiLang(i18n.current().code);
  const s = await hyperGet(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
  if (!s || !s.extract) return null;
  if (s.type === 'disambiguation') return null; // Begriffsklärungen („SSS steht für: …“) sind keine Übersicht
  const img = s.thumbnail && /^https:\/\/upload\.wikimedia\.org\//.test(s.thumbnail.source) ? s.thumbnail.source : null;
  return { title: String(s.title || title), description: String(s.description || ''), extract: String(s.extract), image: img,
    url: (s.content_urls && s.content_urls.desktop && s.content_urls.desktop.page) || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}` };
}
// ------------------------------------------------------------------ Web-Treffer: echte Webseiten statt nur Wikipedia
// DuckDuckGo-Ergebnisseite (ohne Konto, ohne Tracking) + offizielle Webseite aus Wikidata. Kein API-Schlüssel nötig.
async function ddgFetchHtml(q, kl, lite) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 7000);
  try {
    const r = lite
      ? await mainSes.fetch(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(q)}&kl=${kl}`, { signal: ctrl.signal, referrerPolicy: 'no-referrer' })
      : await mainSes.fetch('https://html.duckduckgo.com/html/', {
        method: 'POST', body: new URLSearchParams({ q, kl }).toString(),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctrl.signal, referrerPolicy: 'no-referrer'
      });
    return await r.text();
  } finally { clearTimeout(t); }
}
async function officialSite(q) {
  const lang = hyper.wikiLang(i18n.current().code);
  const w = await hyperWiki(q);
  const top = w && w.hits && w.hits[0];
  if (!top || !hyper.titleMatches(q, top.title)) return null;
  const d = await hyperGet(`https://www.wikidata.org/w/api.php?action=wbgetentities&sites=${lang}wiki&titles=${encodeURIComponent(top.title)}&props=claims&format=json`);
  const url = hyper.officialFromWikidata(d);
  return url ? { title: top.title, url, host: hyper.hostOf(url), snippet: '' } : null;
}
const liveCache = new Map();
async function hyperLive(q) {
  q = q.trim();
  if (!q || hyper.calc(q) !== null) return null;
  const kl = hyper.ddgRegion(i18n.current().code);
  const key = q.toLowerCase() + '|' + kl;
  const hit = liveCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60e3) return hit.data;
  const [official, web] = await Promise.all([
    officialSite(q).catch(() => null),
    (async () => {
      let r = { blocked: false, results: [] };
      try { r = hyper.parseDdg(await ddgFetchHtml(q, kl, false)); } catch { r.error = true; }
      if (!r.results.length) {
        try { const r2 = hyper.parseDdg(await ddgFetchHtml(q, kl, true)); if (r2.results.length) return r2; r.blocked = r.blocked || r2.blocked; } catch {}
      }
      return r;
    })()
  ]);
  const data = { official: !!official, results: hyper.mergeWeb(official, web.results), blocked: !!web.blocked, error: !!web.error };
  if (web.results.length) {
    liveCache.set(key, { at: Date.now(), data });
    if (liveCache.size > 100) liveCache.delete(liveCache.keys().next().value);
  }
  return data;
}
function searchUrl(q) { return engine().url + encodeURIComponent(q); }
function googleSearch(q) { return searchUrl(q); }

function baseSuggestItems(q) {
  const target = toURL(q);
  const isSearch = target === googleSearch(q.trim());
  const first = isSearch ? { kind: 'search', title: q.trim(), url: target } : { kind: 'go', title: target, url: target };
  const local = store.suggest(q, 5).filter(x => x.url !== target).map(x => ({ kind: x.kind, title: x.title, url: x.url }));
  const r = hyper.calc(q);
  const calcItem = r === null ? [] : [{ kind: 'calc', title: `${q.trim()} = ${r.toLocaleString(i18n.current().code, { maximumFractionDigits: 10 })}`, url: 'elektron://start/search.html?q=' + encodeURIComponent(q.trim()) }];
  return [...calcItem, first, ...local];
}

async function updateSuggest(query, rect) {
  ensureSuggestView();
  const seq = ++suggest.seq;
  const q = String(query || '');
  suggest.query = q.trim();
  if (rect) suggest.rect = rect;
  if (!q.trim()) { hideSuggest(); return; }
  suggest.items = baseSuggestItems(q);
  suggest.selected = 0;
  showSuggest();
  const best = suggest.items.find(x => x.kind !== 'calc');
  if (best) warmConnection(best.kind === 'search' && suggest.items[1] && suggest.items[1].url ? suggest.items[1].url : best.url);
  const t = activeTab();
  if (t && t.private) return; // private Tabs: keine Eingaben an die Suchmaschine schicken
  const eng = engine();
  if (!settings.searchSuggest || !eng.suggest) return;
  try {
    const res = await mainSes.fetch((typeof eng.suggest === 'function' ? eng.suggest() : eng.suggest) + encodeURIComponent(q.trim()));
    let data = await res.json();
    if (Array.isArray(data) && data.length && data[0] && typeof data[0] === 'object' && 'phrase' in data[0]) data = [q, data.map(x => x.phrase)];
    if (seq !== suggest.seq || !suggest.open) return;
    const lower = q.trim().toLowerCase();
    const extra = (Array.isArray(data[1]) ? data[1] : [])
      .filter(x => typeof x === 'string' && x.toLowerCase() !== lower)
      .slice(0, 4)
      .map(x => ({ kind: 'suggestion', title: x, url: googleSearch(x) }));
    suggest.items = [...baseSuggestItems(q), ...extra].slice(0, 9);
    showSuggest();
  } catch { /* offline – nur lokale Vorschläge */ }
}

function showSuggest() {
  if (!suggestView || !suggest.rect || !suggest.items.length) { hideSuggest(); return; }
  const r = suggest.rect;
  const h = suggest.items.length * 34 + 10;
  suggestView.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: h });
  if (!suggest.open) { win.contentView.addChildView(suggestView); suggest.open = true; }
  suggestView.setVisible(true);
  suggestView.webContents.send('items', {
    items: suggest.items, selected: suggest.selected, query: suggest.query, accent: accentNow()
  });
}

function hideSuggest() {
  suggest.open = false;
  suggest.items = [];
  suggest.selected = 0;
  suggest.seq++;
  if (suggestView) suggestView.setVisible(false);
}

function moveSuggest(d) {
  if (!suggest.open || !suggest.items.length) return;
  const n = suggest.items.length;
  suggest.selected = (suggest.selected + d + n) % n;
  showSuggest();
  const it = suggest.items[suggest.selected];
  uiView.webContents.send('suggest-selected', { text: it.kind === 'search' || it.kind === 'suggestion' ? it.title : it.url });
}

function acceptSuggest(text) {
  const it = suggest.open ? suggest.items[suggest.selected] : null;
  hideSuggest();
  navigate(it ? it.url : text);
}

ipcMain.on('suggest:pick', (e, i) => {
  if (!suggestView || e.sender !== suggestView.webContents) return;
  const it = suggest.items[i];
  hideSuggest();
  uiView.webContents.send('suggest-closed');
  if (it) navigate(it.url);
});
ipcMain.on('suggest:hover', (e, i) => {
  if (!suggestView || e.sender !== suggestView.webContents || !suggest.items[i]) return;
  suggest.selected = i;
  showSuggest();
});

// ------------------------------------------------------------------ Automatische Updates
let autoUpdater = null;

function fileUpdateUrl() {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'update.json'), 'utf8'));
    return cfg.url && !cfg.url.includes(UPDATE_PLACEHOLDER) ? cfg.url : '';
  } catch { return ''; }
}

function effectiveUpdateUrl() {
  let u = (settings.updateUrl || fileUpdateUrl() || '').trim();
  if (!/^https:\/\//i.test(u)) u = fileUpdateUrl(); // Updates nie unverschlüsselt laden
  if (u && !u.endsWith('/')) u += '/';
  return u;
}

function setUpdate(patch) {
  update = { ...update, ...patch };
  pushState();
}

function setupUpdater() {
  if (process.windowsStore) { setUpdate({ state: 'store' }); return; } // Updates kommen über den Microsoft Store
  if (!app.isPackaged || process.platform !== 'win32') { setUpdate({ state: 'dev' }); return; }
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (e) { setUpdate({ state: 'error', message: 'Update-Modul fehlt' }); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking', message: '' }));
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'current', checked: Date.now() }));
  autoUpdater.on('update-available', (info) => {
    setUpdate({ state: 'downloading', version: info.version, percent: 0 });
    toast(`Update ${info.version} wird im Hintergrund geladen …`);
  });
  autoUpdater.on('download-progress', (p) => setUpdate({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => {
    setUpdate({ state: 'ready', version: info.version, percent: 100 });
    toast(`Update ${info.version} ist bereit`, { action: 'Jetzt neu starten', cmd: 'updateInstall' });
  });
  autoUpdater.on('error', (err) => setUpdate({ state: 'error', message: String(err && err.message || err).split('\n')[0].slice(0, 160) }));
  setTimeout(() => { if (settings.autoUpdate) checkUpdates(false); }, 15000);
  setInterval(() => { if (settings.autoUpdate) checkUpdates(false); }, 3600 * 1000); // stündlich – Sicherheitsupdates schnell verteilen
}

function checkUpdates(manual) {
  const url = effectiveUpdateUrl();
  if (!url) {
    setUpdate({ state: 'nourl' });
    if (manual) toast('Noch keine Update-Adresse eingetragen (GX Control → Updates)');
    return;
  }
  if (!autoUpdater) {
    if (manual) toast('Updates funktionieren in der installierten Version');
    return;
  }
  if (update.state === 'downloading' || update.state === 'ready') return;
  try {
    autoUpdater.setFeedURL({ provider: 'generic', url });
    autoUpdater.checkForUpdates().catch((e) => setUpdate({ state: 'error', message: String(e.message || e).split('\n')[0] }));
  } catch (e) { setUpdate({ state: 'error', message: e.message }); }
}

function installUpdate() {
  if (autoUpdater && update.state === 'ready') {
    saveSession();
    store.flushAll();
    autoUpdater.quitAndInstall(false, true);
  }
}

// ------------------------------------------------------------------ Start-Argumente (Links, HTML-/PDF-Dateien)
function parseLaunchArg(argv) {
  for (const a of argv.slice(1)) {
    if (/^https?:\/\//i.test(a)) return a;
    if (/\.(html?|xhtml|pdf|svg)$/i.test(a)) {
      try { if (fs.existsSync(a)) return pathToFileURL(path.resolve(a)).toString(); } catch {}
    }
  }
  return null;
}

// ------------------------------------------------------------------ Start

function createWindow() {
  win = new BaseWindow({
    width: 1400, height: 900, minWidth: 820, minHeight: 520,
    title: APP_NAME, icon: ICON, backgroundColor: '#0b0b0f', show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0b0b0f', symbolColor: '#d6d6e0', height: TAB_H }
  });

  uiView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload-ui.js'),
      // eigene, lokale Oberfläche: ohne Sandbox, damit die Erweiterungs-Leiste geladen werden kann
      contextIsolation: true, sandbox: false, nodeIntegration: false
    }
  });
  uiView.setBackgroundColor('#0b0b0f');
  win.contentView.addChildView(uiView);
  uiView.webContents.on('did-fail-load', (_e, code, desc, url) => console.error('UI-LADEFEHLER', code, desc, url));
  uiView.webContents.loadURL(uiUrl('index.html'));
  if (process.env.ELEKTRON_DEBUG) uiView.webContents.on('console-message', (e) => console.log('[ui]', e.level, e.message, e.lineNumber));
  uiView.webContents.on('before-input-event', (e, input) => { if (handleShortcut(input)) e.preventDefault(); });
  uiView.webContents.on('will-navigate', (e) => e.preventDefault());
  uiView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  uiView.webContents.on('dom-ready', () => applyUiStyle());
  uiView.webContents.once('dom-ready', () => {
    perf('ui-shown');
    win.show();
    ensureSuggestView();
    lastState = '';
    pushState();
  });
  uiView.webContents.on('did-finish-load', () => { lastState = ''; pushState(); }); // nach einem Neuladen alles neu schicken

  win.on('resize', () => { hideSuggest(); layout(); });
  win.on('enter-full-screen', layout);
  win.on('leave-full-screen', () => { htmlFullscreen = false; userFullscreen = false; layout(); pushState(); });
  win.on('minimize', () => {
    const a = activeTab();
    if (settings.autoPip && a && a.audible && !a.floating) pipTab(a, { silent: true, onlyEnter: true });
    if (!settings.freezeOnMinimize) return;
    for (const t of tabs) if (t.view && !t.audible && !t.frozen && !t.floating) setFrozen(t, true, 'minimize');
  });
  win.on('restore', () => {
    for (const t of tabs) if (t.frozen && t.freezeReason === 'minimize') setFrozen(t, false);
  });
  win.on('blur', () => { if (settings.gameShield && !shield) scheduleGameScan(3000); });
  win.on('focus', () => {
    const t = activeTab();
    if (t && t.frozen) setFrozen(t, false);
  });
  win.on('close', saveSession);
  win.on('closed', () => { win = null; });

  // Tabs öffnen: Kommandozeile > letzte Sitzung > Startseite
  const argUrl = parseLaunchArg(process.argv);
  const last = settings.restoreSession && Array.isArray(settings.lastSession) ? settings.lastSession : [];
  if (last.length) {
    let activeEntry = last.find(x => x.active) || last[last.length - 1];
    for (const entry of last) {
      if (entry === activeEntry) createTab(entry.url, { activate: false, title: entry.title });
      else createTab(entry.url, { activate: false, lazy: true, title: entry.title });
    }
    const idx = last.indexOf(activeEntry);
    if (!argUrl) activateTab(tabs[idx].id);
  }
  if (argUrl) createTab(argUrl);
  else if (!tabs.length) createTab(HOME);
  layout();
}

app.on('second-instance', (e, argv) => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  createTab(parseLaunchArg(argv) || HOME);
});

app.whenReady().then(async () => {
  initPasswords();
  perf('ready');
  applyDns();
  Menu.setApplicationMenu(null);
  setupSession();
  setupUiProtocol();
  // Schutz steht, bevor die erste Seite lädt: Sperrlisten, VPN-Notausschalter, Werbeblocker
  protect.loadCaches();
  initVpn();
  await resumeVpn();
  initAdblock();
  // Fenster sofort zeigen – Erweiterungen laden parallel im Hintergrund (schnellerer Start)
  createWindow();
  markWindowReady();
  const extReady = (async () => { try {
    await extmod.init({
      session: mainSes,
      win: () => win,
      createTab: async (url, active) => { await windowReady; return createTab(url || HOME, { activate: active }); },
      activateByWc: (wc) => { const t = tabs.find(x => x.view && x.view.webContents === wc); if (t) activateTab(t.id); },
      closeByWc: (wc) => { const t = tabs.find(x => x.view && x.view.webContents === wc); if (t) closeTab(t.id); },
      tabInfo: (wc) => tabs.find(x => x.view && x.view.webContents === wc) || null,
      toast: (text) => toast(text),
      changed: () => extensionsChanged()
    });
  } catch (e) { console.warn('Erweiterungen:', e.message); }
    // Tabs, die schon vor den Erweiterungen offen waren, nachträglich anmelden
    for (const t of tabs) if (t.view && !t.private && alive(t.view.webContents)) extmod.addTab(t.view.webContents);
    const at = activeTab();
    if (at && at.view && !at.private) extmod.selectTab(at.view.webContents);
    perf('extensions-ready');
  })();
  await Promise.race([extReady, new Promise(r => setTimeout(r, 1500))]);
  setupFlows();
  setTimeout(() => flows.event('start'), 1500);
  if (searchSwitchedNotice) setTimeout(() => toast('Mehr Datenschutz: Du suchst jetzt mit DuckDuckGo statt Google', { action: 'Zurück zu Google', cmd: 'searchGoogle' }), 4000);
  // Starttest für die automatische Veröffentlichung: läuft der Browser wirklich?
  if (process.env.ELEKTRON_SMOKE) {
    setTimeout(async () => {
      const t = activeTab();
      // Wurde die Oberfläche wirklich gezeichnet? (Tabs vorhanden und sichtbar)
      let uiOk = false;
      try { uiOk = await uiView.webContents.executeJavaScript("(() => { const e = document.querySelector('#tabs .tab'); return !!e && e.getBoundingClientRect().width > 20 && getComputedStyle(document.body).display !== 'none'; })()"); } catch {}
      const res = {
        ok: !!(uiOk && win && t && t.view), uiOk,
        tab: t && t.view ? t.view.webContents.getURL() : null,
        chrome: process.versions.chrome, app: app.getVersion(), packaged: app.isPackaged
      };
      try { fs.writeFileSync(process.env.ELEKTRON_SMOKE, JSON.stringify(res)); } catch {}
      app.exit(res.ok ? 0 : 3);
    }, 10000);
  }
  // Willkommensseite: beim ersten Start und einmal nach Updates mit neuen Empfehlungen (Version 2: Malwarebytes)
  if (!process.env.ELEKTRON_TEST && (!settings.welcomeDone || ((settings.welcomeVersion || 0) < 2 && !extmod.isInstalled('ihcjicgdanjaechkgeegckofjjedodee')))) {
    openInternal('welcome');
  }
  scheduleWarm(3000);
  protect.start((url, opts) => net.fetch(url, opts));
  setupUpdater();
  setInterval(tick, 1000);
  if (settings.syncOn) setTimeout(() => { runSync(true); startSyncTimer(); }, 5000);
  funkia.init({ dataDir: app.getPath('userData'), langName: () => { try { return new Intl.DisplayNames(['de'], { type: 'language' }).of(i18n.current().code) || 'Deutsch'; } catch { return 'Deutsch'; } }, onChange: (st) => { for (const w of internalPages('elektron://start/funkia')) w.send('internal:funkia-status', st); } });
  initEnergy();
  scheduleGameScan(4000);
  if (process.env.ELEKTRON_TEST) {
    // Testhilfe: ein paar Tabs öffnen und GX Control zeigen
    setTimeout(() => {
      createTab('elektron://start/error.html?u=https%3A%2F%2Fexample.com&c=-106&d=ERR_INTERNET_DISCONNECTED', { activate: false });
      createTab(HOME, { activate: false });
      const t = createTab(HOME, { activate: false });
      t.title = 'GeForce NOW'; t.discarded = true; destroyView(t.view); t.view = null;
      if (process.env.ELEKTRON_TEST === 'gx') togglePanel('gx');
      if (process.env.ELEKTRON_TEST === 'volt') voltTest();
      if (process.env.ELEKTRON_TEST === 'web') voltWebTest();
      if (process.env.ELEKTRON_TEST === 'index') voltIndexTest();
      if (process.env.ELEKTRON_TEST === 'live') voltLiveTest();
      if (process.env.ELEKTRON_TEST === 'avolos') avolosTest();
      if (process.env.ELEKTRON_TEST === 'passwords') passwordsTest();
      if (process.env.ELEKTRON_TEST === 'vpn') vpnTest();
      if (process.env.ELEKTRON_TEST === 'funkia') funkiaTest();
      if (process.env.ELEKTRON_TEST === 'sync') syncTest();
      if (process.env.ELEKTRON_TEST === 'gaming') { togglePanel('gx'); setGamingMode(true); }
      if (process.env.ELEKTRON_TEST === 'split') { startSplit(tabs[tabs.length - 2].id); setSplitRatio(0.55); }
      if (process.env.ELEKTRON_TEST === 'float') { startSplit(tabs[tabs.length - 2].id); const ft = createTab(HOME, { activate: false }); setTimeout(() => floatTab(ft.id), 800); setTimeout(async () => { for (const f of floatsByBar.values()) console.log('FLOAT-BAR', f.bar.webContents.getURL(), await f.bar.webContents.executeJavaScript('document.querySelector("#fav") ? document.querySelector("#fav").naturalWidth : -1')); }, 6000); }
      if (process.env.ELEKTRON_TEST === 'v2' || process.env.ELEKTRON_TEST === 'v2b') {
        for (const [u, t] of [['https://store.steampowered.com/', 'Steam'], ['https://www.twitch.tv/', 'Twitch'],
          ['https://www.youtube.com/', 'YouTube'], ['https://play.geforcenow.com/', 'GeForce NOW'],
          ['https://www.roblox.com/', 'Roblox'], ['https://www.reddit.com/r/gaming/', 'r/gaming']]) {
          store.addBookmark(u, t);
          store.addVisit(u, t);
        }
        store.addVisit('https://store.steampowered.com/app/1091500/Cyberpunk_2077/', 'Cyberpunk 2077 bei Steam');
        store.addVisit('https://www.speedtest.net/', 'Speedtest by Ookla');
        bookmarksChanged();
        createTab(HOME, { private: true, activate: false });
        if (process.env.ELEKTRON_TEST === 'v2') openInternal('bookmarks');
        else {
          openInternal('history');
          setTimeout(() => uiView.webContents.executeJavaScript(
            "const a=document.getElementById('address');a.focus();a.value='st';a.dispatchEvent(new Event('input'))"), 1500);
        }
      }
      if (process.env.ELEKTRON_TEST === 'v2c') {
        openInternal('bookmarks');
        togglePanel('gx');
        setTimeout(() => {
          openFind();
          uiView.webContents.executeJavaScript("const f=document.getElementById('find-input');f.value='Steam';f.dispatchEvent(new Event('input'));document.getElementById('updates-anchor').scrollIntoView()");
        }, 2000);
      }
      if (process.env.ELEKTRON_TEST === 'v2d') {
        store.addDownload({ id: 'x1', name: 'SteamSetup.exe', path: '/tmp/SteamSetup.exe', url: 'https://cdn.steamstatic.com/client/installer/SteamSetup.exe', state: 'completed', received: 2400000, total: 2400000, started: Date.now() - 3600e3, speed: 0 });
        store.addDownload({ id: 'x2', name: 'Elektron-GX-Setup-2.0.0.exe', path: '/tmp/x.exe', url: 'https://example.com/x.exe', state: 'progressing', received: 61e6, total: 112e6, started: Date.now(), speed: 8.4e6 });
        store.addDownload({ id: 'x3', name: 'mod-pack.zip', path: '/tmp/m.zip', url: 'https://example.com/m.zip', state: 'failed', received: 1e6, total: 9e6, started: Date.now() - 86400e3, speed: 0 });
        openInternal('downloads');
      }
      if (process.env.ELEKTRON_TEST === 'v2e') {
        const f = path.join(os.tmpdir(), 'elektron-test.bin');
        fs.writeFileSync(f, Buffer.alloc(3 * 1024 * 1024, 7));
        mainSes.downloadURL(pathToFileURL(f).toString());
        setTimeout(() => { console.log('DLTEST', JSON.stringify(store.downloads().slice(0, 1))); openInternal('downloads'); }, 2500);
      }
      if (process.env.ELEKTRON_TEST === 'ext') {
        mainSes.extensions.loadExtension(process.env.ELEKTRON_TESTEXT).then(async (e) => {
          console.log('EXT loaded', e.id, e.name);
          openInternal('extensions');
          setTimeout(async () => {
            const srv = require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>Testseite</title><body style="font:20px sans-serif;padding:40px">Testseite für Erweiterungen</body>'); }).listen(0, '127.0.0.1');
            await new Promise(r => srv.once('listening', r));
            const t = createTab('http://127.0.0.1:' + srv.address().port + '/', { activate: true });
            setTimeout(async () => {
              const v = await t.view.webContents.executeJavaScript("document.documentElement.getAttribute('data-test-ext')").catch(e => 'ERR ' + e.message);
              console.log('CONTENT-SCRIPT', v);
              const r = await uiView.webContents.executeJavaScript("(() => { const l = document.getElementById('ext-actions'); const b = l && l.shadowRoot && l.shadowRoot.querySelector('.action'); return JSON.stringify({ list: !!l, actions: l && l.shadowRoot ? l.shadowRoot.querySelectorAll('.action').length : -1 }); })()");
              console.log('ACTIONS', r);
              await uiView.webContents.executeJavaScript("document.getElementById('ext-actions').shadowRoot.querySelector('.action').click()");
              setTimeout(() => showContextMenu(t.view.webContents, { x: 300, y: 300, editFlags: {}, mediaType: 'none', selectionText: '', linkURL: '', isEditable: false, pageURL: t.url, frameURL: '' }, t), 2500);
            }, 2000);
          }, 1500);
        }).catch(e => console.log('EXT error', e.message));
      }
      if (process.env.ELEKTRON_TEST === 'extpage') {
        mainSes.extensions.loadExtension(process.env.ELEKTRON_TESTEXT).catch(() => {}).finally(() => openInternal('extensions'));
      }
      if (process.env.ELEKTRON_TEST === 'welcome' || process.env.ELEKTRON_TEST === 'welcome2') {
        openInternal('welcome');
        if (process.env.ELEKTRON_TEST === 'welcome2') setTimeout(() => {
          const t = activeTab();
          t.view.webContents.executeJavaScript("document.getElementById('go').click()");
        }, 1500);
      }
      if (process.env.ELEKTRON_TEST === 'phish') {
        protect.addTestHost('phishing', 'evil-login.example');
        navigate('https://evil-login.example/konto/login');
        setTimeout(() => console.log('PHISH-URL', activeTab().view.webContents.getURL()), 3000);
      }
      if (process.env.ELEKTRON_TEST === 'http' || process.env.ELEKTRON_TEST === 'http2') {
        require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>Alte Seite</title><body style="font:22px sans-serif;padding:40px">Unverschlüsselte Testseite</body>'); }).listen(8765, '127.0.0.1');
        navigate('http://insecure.test:8765/');
        setTimeout(async () => {
          const wc = activeTab().view.webContents;
          console.log('HTTP-STEP1', wc.getURL());
          if (process.env.ELEKTRON_TEST === 'http2') {
            await wc.executeJavaScript("document.getElementById('proceed').click()");
            setTimeout(() => console.log('HTTP-STEP2', wc.getURL(), activeTab().title), 2500);
          }
        }, 7000);
      }
      if (process.env.ELEKTRON_TEST === 'adtest') {
        let hits = [];
        require('http').createServer((q, r) => { hits.push(q.headers.host + q.url); r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>Ad-Test</title><script src="http://ads.doubleclick.net:8766/tag/js/gpt.js"></script><img src="http://tracker-friendly.example:8766/ok.png">'); }).listen(8766, '127.0.0.1');
        setTimeout(() => navigate('http://127.0.0.1:8766/'), 6000);
        setTimeout(() => console.log('ADTEST adblock=' + !!blocker, JSON.stringify(hits)), 10000);
      }
      if (process.env.ELEKTRON_TEST === 'look') {
        settings.style = 'gaming'; settings.background = 'berge'; lookChanged();
        togglePanel('gx');
        setTimeout(() => uiView.webContents.executeJavaScript("document.getElementById('hwcards').scrollIntoView(); "), 3000);
      }
      if (process.env.ELEKTRON_TEST === 'look2') {
        settings.style = 'gaming'; settings.background = 'aurora'; lookChanged();
        togglePanel('gx');
        setTimeout(() => uiView.webContents.executeJavaScript("document.querySelector('[data-setting=searchEngine]').scrollIntoView()"), 1500);
      }
      if (process.env.ELEKTRON_TEST === 'startbg') {
        settings.style = 'gaming'; settings.background = process.env.BG || 'berge'; lookChanged();
        createTab();
      }
      if (process.env.ELEKTRON_TEST === 'shot') {
        createTab(); setTimeout(() => screenshot(true).then(() => console.log('SHOT OK')).catch(e => console.log('SHOT ERR', e)), 4000);
      }
      if (process.env.ELEKTRON_TEST === 'privacy2') {
        const http = require('http');
        http.createServer((q, r) => {
          console.log('3P-REQ', q.url, 'cookie=' + (q.headers.cookie || '-'));
          if (q.url.startsWith('/set')) { r.setHeader('set-cookie', 'tracker=123; SameSite=None; Secure; Path=/'); r.setHeader('content-type', 'image/gif'); return r.end(Buffer.from('R0lGODlhAQABAAAAACw=', 'base64')); }
          r.setHeader('content-type', 'text/html'); r.end('<body style="color:#fff;background:#222;font:16px sans-serif">Cookie bei Drittanbieter: <b>' + (q.headers.cookie || 'keins') + '</b></body>');
        }).listen(8771, '127.0.0.1');
        http.createServer((q, r) => {
          r.setHeader('content-type', 'text/html; charset=utf-8');
          r.end(`<!doctype html><body style="font:16px sans-serif;background:#111;color:#eee;padding:20px"><h2>Sicherheits-Test</h2>
<img src="http://localhost:8771/set" width=1 height=1><script src="http://ads.doubleclick.net:8771/tag/js/gpt.js"></script><img src="http://ads.doubleclick.net:8771/pixel.gif">
<div id=o></div><iframe id=f style="width:600px;height:60px;border:1px solid #555"></iframe>
<script>
function hash(s){let h=0;for(let i=0;i<s.length;i++)h=Math.imul(31,h)+s.charCodeAt(i)|0;return (h>>>0).toString(16)}
function canvasFp(){const c=document.createElement('canvas');c.width=200;c.height=50;const x=c.getContext('2d');x.textBaseline='top';x.font='16px Arial';x.fillStyle='#f60';x.fillRect(10,10,100,30);x.fillStyle='#069';x.fillText('Elektron GX 😀',2,15);return hash(c.toDataURL())}
const gl=document.createElement('canvas').getContext('webgl');const ext=gl&&gl.getExtension('WEBGL_debug_renderer_info');
const rows=[['CPU-Kerne',navigator.hardwareConcurrency],['RAM (GB)',navigator.deviceMemory],['Grafikkarte',ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'-'],['Canvas 1',canvasFp()],['Canvas 2',canvasFp()],['toString',HTMLCanvasElement.prototype.toDataURL.toString()]];
document.getElementById('o').innerHTML=rows.map(r=>'<p>'+r[0]+': <b>'+r[1]+'</b></p>').join('');
console.log('FP', JSON.stringify(rows));
setTimeout(()=>{document.getElementById('f').src='http://localhost:8771/check'},1500);
</script>`);
        }).listen(8770, '127.0.0.1');
        settings.blockThirdPartyCookies = process.env.TPC !== '0';
        settings.fingerprintProtect = process.env.FP !== '0';
        settings.siteShields = process.env.SITEOFF ? { '127.0.0.1': { adblock: false, cookies: false, fp: false } } : {};
        createTab('http://127.0.0.1:8770/');
        if (process.env.SHIELDMENU) setTimeout(() => showShieldMenu(), 6000);
      }
      if (process.env.ELEKTRON_TEST === 'sec') {
        togglePanel('gx');
        setTimeout(() => uiView.webContents.executeJavaScript("document.querySelector('.seccheck').scrollIntoView()"), 2500);
      }
      if (process.env.ELEKTRON_TEST === 'links') {
        settings.siteShields = {};
        require('http').createServer((q, r) => {
          console.log('LINK-REQ', q.url, 'gpc=' + (q.headers['sec-gpc'] || '-'));
          r.setHeader('content-type', 'text/html; charset=utf-8');
          if (q.url.startsWith('/amp')) return r.end('<!doctype html><html amp><head><link rel="canonical" href="http://127.0.0.1:8772/original"></head><body>AMP-Version</body></html>');
          r.end(`<!doctype html><body style="font:18px sans-serif;background:#111;color:#eee;padding:20px"><h2>Seite: ${q.url}</h2><p>GPC: <b id=g></b></p><p>Topics-API: <b id=t></b></p><p>Client Hints: <b id=c></b></p><script>document.getElementById('g').textContent=navigator.globalPrivacyControl;document.getElementById('t').textContent=('browsingTopics' in document)?'AN':'aus';navigator.userAgentData.getHighEntropyValues(['platformVersion','fullVersionList','architecture']).then(v=>{document.getElementById('c').textContent=JSON.stringify(v);console.log('CH',JSON.stringify(v))})</script></body>`);
        }).listen(8772, '127.0.0.1');
        const t1 = createTab('http://127.0.0.1:8772/page?utm_source=newsletter&fbclid=abc&id=1');
        setTimeout(() => createTab('http://127.0.0.1:8772/amp/artikel'), 2500);
        setTimeout(() => { const t = activeTab(); console.log('LINK-FINAL', t.view.webContents.getURL(), 'webrtc=' + t1.view.webContents.getWebRTCIPHandlingPolicy()); }, 7000);
      }
      if (process.env.ELEKTRON_TEST === 'jsforget') {
        settings.siteShields = { '127.0.0.1': { noJs: true, forget: true } };
        require('http').createServer((q, r) => {
          r.setHeader('content-type', 'text/html; charset=utf-8');
          r.setHeader('set-cookie', 'sitzung=geheim; Path=/; Max-Age=3600');
          r.end('<!doctype html><body style="font:18px sans-serif;background:#111;color:#eee;padding:20px"><h2 id=h>JavaScript ist AUS</h2><script>document.getElementById("h").textContent="JavaScript läuft"</script></body>');
        }).listen(8773, '127.0.0.1');
        const tj = createTab('http://127.0.0.1:8773/');
        setTimeout(async () => {
          const before = await mainSes.cookies.get({ domain: '127.0.0.1' });
          const txt = await tj.view.webContents.executeJavaScript('document.getElementById("h").textContent');
          console.log('JSF text=' + txt, 'cookies-vorher=' + before.length);
          closeTab(tj.id);
          setTimeout(async () => { const after = await mainSes.cookies.get({ domain: '127.0.0.1' }); console.log('JSF cookies-nachher=' + after.length); }, 3000);
        }, 4000);
      }
      if (process.env.ELEKTRON_TEST === 'lookalike') {
        createTab('http://paypa1.com/login');
      }
      if (process.env.ELEKTRON_TEST === 'studio') {
        if (process.env.STUDIO_IMG) require('http').createServer((q, r) => { r.setHeader('content-type', 'image/png'); r.end(fs.readFileSync(process.env.STUDIO_IMG)); }).listen(8775, '127.0.0.1');
        if (process.env.STUDIO_IMG) setTimeout(() => {
          const t = activeTab();
          t.view.webContents.executeJavaScript(`loadShader({ nodes: [
            { id: 'img', type: 'image_url', x: 40, y: 120, params: { url: 'http://127.0.0.1:8775/bild.png', fit: 'cover' } },
            { id: 'k', type: 'kaleido', x: 340, y: 60, params: { seg: 8, spin: 0 } },
            { id: 'e', type: 'edges', x: 340, y: 300, params: { amt: 4, c: '#00e5ff', keep: 0.3 } },
            { id: 'm', type: 'mix', x: 600, y: 160, params: { mode: 'add', amt: 0.8 } },
            { id: 'o', type: 'output', x: 860, y: 160, params: {} }],
            links: [{ from: { node: 'img', port: 'out' }, to: { node: 'k', port: 'in' } }, { from: { node: 'img', port: 'out' }, to: { node: 'e', port: 'in' } },
              { from: { node: 'k', port: 'out' }, to: { node: 'm', port: 'a' } }, { from: { node: 'e', port: 'out' }, to: { node: 'm', port: 'b' } }, { from: { node: 'm', port: 'out' }, to: { node: 'o', port: 'in' } }] }); true`).catch(e => console.log('IMG-ERR', e.message));
        }, 3000);
        if (process.env.STUDIO_MODE === 'flows') {
          settings.flows = null; flows.setGraph({ nodes: [], links: [] }, true);
          require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Twitch-Test</title><h1>twitch</h1>'); }).listen(8776, '127.0.0.1');
          setTimeout(async () => {
            const t = activeTab();
            await t.view.webContents.executeJavaScript("document.getElementById('fl-example').click(); true");
            setTimeout(() => {
              console.log('FLOW-SAVED nodes=' + (settings.flows ? settings.flows.nodes.length : 0));
              createTab('http://127.0.0.1:8776/twitch.tv/stream');
              setTimeout(() => { console.log('FLOW-RESULT gaming=' + gamingMode); activateTab(t.id); }, 2500);
            }, 1500);
          }, 3500);
        }
        if (process.env.STUDIO_MENU) setTimeout(() => {
          activeTab().view.webContents.executeJavaScript("(() => { const g = document.getElementById('graph-shader'); g.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 420, clientY: 520 })); const s = document.querySelector('.g-msearch'); s.value = 'bild'; s.dispatchEvent(new Event('input')); return true; })()");
        }, 3500);
        if (process.env.STUDIO_ALL) setTimeout(async () => {
          const t = activeTab();
          const res = await t.view.webContents.executeJavaScript(`(() => {
            const SS = window.ShaderStudio; const out = [];
            const r = new SS.Renderer(document.createElement('canvas'));
            const variants = [['pattern', { kind: 'checker' }], ['pattern', { kind: 'stripes' }], ['pattern', { kind: 'dots' }], ['pattern', { kind: 'hex' }], ['transform', { tile: true }], ['gradient', { mode: 'radial' }], ['mask', { inv: true }], ['image_url', { fit: 'contain' }],
              ...['add', 'multiply', 'screen', 'overlay', 'difference'].map(m => ['mix', { mode: m }]), ['glsl', { code: 'return vec4(sampleA(uv + 0.1).rgb * b.rgb, 1.0);' }], ['glsl', { code: 'this is broken' }]];
            for (const [type, extra] of variants) {
              const def = SS.CATALOG[type]; const params = {}; for (const p of def.params || []) params[p.key] = p.default; Object.assign(params, extra);
              const g = { nodes: [{ id: 'g', type: 'gradient', params: { c1: '#000000', c2: '#ffffff', mode: 'linear', angle: 90 } }, { id: 'x', type, params }, { id: 'o', type: 'output', params: {} }],
                links: [{ from: { node: 'x', port: 'out' }, to: { node: 'o', port: 'in' } }] };
              for (const p of def.inputs || []) g.links.push({ from: { node: 'g', port: 'out' }, to: { node: 'x', port: p.name } });
              try { const c = SS.compile(g); r.use(c); r.draw(64, 36, 1); out.push(type + JSON.stringify(extra) + ':ok'); } catch (e) { const c = SS.compile(g); out.push(type + JSON.stringify(extra) + ':FEHLER node=' + SS.errorNode(c, e.message) + ' ' + String(e.message).split(String.fromCharCode(10))[0].slice(0, 120)); }
            }
            for (const [type, def] of Object.entries(SS.CATALOG)) {
              if (type === 'output') continue;
              const params = {}; for (const p of def.params || []) params[p.key] = p.default;
              const g = { nodes: [{ id: 'g', type: 'gradient', params: { c1: '#000000', c2: '#ffffff', mode: 'linear', angle: 90 } }, { id: 'x', type, params }, { id: 'o', type: 'output', params: {} }],
                links: [{ from: { node: 'x', port: 'out' }, to: { node: 'o', port: 'in' } }] };
              for (const p of def.inputs || []) g.links.push({ from: { node: 'g', port: 'out' }, to: { node: 'x', port: p.name } });
              try { const c = SS.compile(g); r.use(c); r.draw(64, 36, 1); out.push(type + ':ok'); } catch (e) { out.push(type + ':FEHLER ' + String(e.message).slice(0, 200)); }
            }
            return out.join(' | ');
          })()`);
          console.log('STUDIO-ALL', res);
        }, 5000);
        createTab('elektron://start/studio.html' + (process.env.STUDIO_MODE ? '?mode=' + process.env.STUDIO_MODE : ''));
      }
      if (process.env.ELEKTRON_TEST === 'langpage') {
        openInternal('sprachen');
        if (process.env.LANG_SWITCH) setTimeout(() => { setLanguage(process.env.LANG_SWITCH); togglePanel('gx'); }, 8000);
      }
      if (process.env.ELEKTRON_TEST === 'normal') {
        settings.style = 'gaming'; setStyle('normal'); createTab();
      }
      if (process.env.ELEKTRON_TEST === 'reader') {
        const para = 'Elektron GX ist ein kostenloser Browser für Gamer. Er friert Hintergrund-Tabs ein, blockiert Werbung und schützt vor Betrugsseiten. ';
        require('http').createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><title>Testartikel</title><body><nav>Menü · Start · Kontakt · Werbung</nav><div class="ad">WERBUNG!!!</div><article><h1>So spielt man schneller</h1><p class="byline">Von Max Muster</p>${'<p>' + para.repeat(4) + '</p>'.repeat(1)}<h2>Zweiter Abschnitt</h2><p>${para.repeat(5)}</p><p>${para.repeat(3)}</p></article><aside>Seitenleiste mit Links</aside></body>`); }).listen(8767, '127.0.0.1');
        navigate('http://127.0.0.1:8767/artikel');
        setTimeout(() => readerMode(), 3000);
      }
      if (process.env.ELEKTRON_TEST === 'privacy') {
        togglePanel('gx');
        setTimeout(() => uiView.webContents.executeJavaScript("document.querySelector('.panel-body').scrollTop = 980"), 600);
      }
    }, 1500);
  }
  setInterval(() => { if (win) { settings.lastSession = settings.restoreSession ? sessionTabs() : null; saveSettings(); } }, 30000);
});

app.on('web-contents-created', (e, wc) => {
  // Popup-Fenster: Shortcuts ebenfalls abfangen, keine weiteren Popups als Fenster
  wc.on('will-attach-webview', (ev) => ev.preventDefault());
});

app.on('before-quit', (e) => {
  if (gamingMode) restorePriority();
  try { runSync(true); } catch {}
  vpn.stop(true);
  store.flushAll();
  if (settings.clearOnExit && !quitting && mainSes) {
    e.preventDefault();
    quitting = true;
    settings.lastSession = null;
    saveSettingsNow();
    Promise.all([mainSes.clearStorageData(), mainSes.clearCache()]).finally(() => app.quit());
    return;
  }
  saveSettingsNow();
});

app.on('window-all-closed', () => app.quit());

// ------------------------------------------------------------------ Test für Volt 4.0 (ELEKTRON_TEST=volt, Bilder nach ELEKTRON_SHOTDIR)
async function syncTest() {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('SYNC-TEST', ...a);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'volt-sync-'));
  const pw = 'Test-Sync-123';
  // „Anderes Gerät“ hat schon eine Datei angelegt
  voltSync.write(dir, pw, voltSync.merge(null, {
    bookmarks: [{ url: 'https://vom-handy.example/', title: 'Vom Handy', added: Date.now() }],
    passwords: [{ origin: 'https://discord.com', username: 'johannes', password: 'Handy-Pass-1', changed: Date.now() }],
    tabs: { 'Pixel (ab12)': { at: Date.now(), name: 'Pixel', app: 'Volt für Android', list: [{ url: 'https://youtube.com/', title: 'YouTube' }] } }
  }));
  store.addBookmark('https://vom-pc.example/', 'Vom PC');
  fs.writeFileSync(SYNC_KEY_FILE(), safeStorage.encryptString(pw));
  settings.syncFolder = dir; settings.syncOn = true;
  createTab('https://example.com/'); await wait(500);
  log('ok', runSync(true), syncState.status, syncState.error, 'geraete', syncState.devices);
  log('lesezeichen-vom-handy', !!store.findBookmark('https://vom-handy.example/'));
  log('passwort-vom-handy', passwords.forOrigin('https://discord.com').map(e => e.password).join());
  const remote = voltSync.read(dir, pw);
  log('datei-hat-pc-lesezeichen', remote.bookmarks.some(b => b.url === 'https://vom-pc.example/'), 'tabs-geraete', Object.keys(remote.tabs).length);
  log('andere-tabs', JSON.stringify(Object.values(syncTabs).map(d => d.list.length)));
  log('verschluesselt', !fs.readFileSync(voltSync.filePath(dir), 'utf8').includes('Handy-Pass-1'));
  // Löschen auf diesem PC → nach dem Abgleich auch in der Datei weg
  const b = store.findBookmark('https://vom-handy.example/'); store.removeBookmark(b.id);
  runSync(true);
  log('loeschen-synct', !voltSync.read(dir, pw).bookmarks.some(x => x.url === 'https://vom-handy.example/'));
  // falsches Passwort
  fs.writeFileSync(SYNC_KEY_FILE(), safeStorage.encryptString('falsch-falsch'));
  runSync(true);
  log('falsches-passwort', syncState.status, syncState.error);
  togglePanel('gx'); await wait(1500);
  try { fs.writeFileSync(path.join(process.env.ELEKTRON_SHOTDIR || app.getPath('temp'), 'sync-gx.png'), (await uiView.webContents.capturePage()).toPNG()); } catch {}
  log('gx', await uiView.webContents.executeJavaScript("document.getElementById('sync-info').textContent + ' | setup-versteckt ' + document.getElementById('sync-setup').hidden"));
  log('fertig');
  setTimeout(() => app.exit(0), 300);
}

async function funkiaTest() {
  // Prüft im fertig gebauten Programm: node-llama-cpp lädt, das Modell antwortet, die Seite zeigt es an
  const out = process.env.ELEKTRON_FUNKIA_OUT;
  const res = { ok: false };
  try {
    const t0 = Date.now();
    let chunks = 0;
    res.answer = await funkia.ask('test', 'profi', 'Wie heißt die Hauptstadt von Österreich? Antworte mit einem Wort.', () => { chunks++; });
    res.chunks = chunks; res.seconds = (Date.now() - t0) / 1000; res.gpu = funkia.status().gpu;
    openInternal('funkia');
    await new Promise(r => setTimeout(r, 2500));
    const wc = activeTab().view.webContents;
    res.page = await wc.executeJavaScript(`document.getElementById('chat').hidden ? 'setup' : 'chat'`);
    res.ok = /wien|vienna/i.test(res.answer) && res.page === 'chat';
    try { fs.writeFileSync(path.join(process.env.ELEKTRON_SHOTDIR || app.getPath('temp'), 'funkia.png'), (await wc.capturePage()).toPNG()); } catch {}
  } catch (e) {
    res.error = String(e && e.stack || e);
    openInternal('funkia');
    await new Promise(r => setTimeout(r, 2000));
    try { fs.writeFileSync(path.join(process.env.ELEKTRON_SHOTDIR || app.getPath('temp'), 'funkia-setup.png'), (await activeTab().view.webContents.capturePage()).toPNG()); } catch {}
  }
  console.log('FUNKIA-TEST', JSON.stringify(res));
  if (out) fs.writeFileSync(out, JSON.stringify(res));
  setTimeout(() => app.exit(0), 300);
}

async function vpnTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('VPN-TEST', ...a);
  const http = require('http');
  const srv = await new Promise(res => { const x = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>ok</title><p id=t>ueber-vpn</p>'); }).listen(0, '127.0.0.1', () => res(x)); });
  const url = `http://volt-vpn-test.example:${srv.address().port}/`;
  settings.httpsOnly = false;
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(100); } return false; };
  log('verfuegbar', vpn.available(), 'status', vpn.status().status);
  // 1) ohne VPN: .example nicht erreichbar
  const t = createTab(url); await wait(2500);
  log('ohne-vpn-geladen', await t.view.webContents.executeJavaScript(`!!document.getElementById('t')`).catch(() => false));
  // 2) einschalten
  vpnToggle(true);
  log('verbindet', vpn.status().status);
  log('verbunden', await until(() => vpn.isOn()), vpn.status().percent, vpn.status().locationName);
  t.view.webContents.loadURL(url); await wait(1500);
  log('mit-vpn-geladen', await t.view.webContents.executeJavaScript(`document.getElementById('t') && document.getElementById('t').textContent`).catch(e => e.message));
  log('webrtc', t.view.webContents.getWebRTCIPHandlingPolicy());
  const flog = process.env.FAKE_TOR_LOG ? fs.readFileSync(process.env.FAKE_TOR_LOG, 'utf8') : '';
  log('ueber-proxy', /CONNECT volt-vpn-test\.example/.test(flog));
  // 3) Standort wechseln
  vpnSetLocation('de');
  await wait(300);
  log('standort', await until(() => vpn.isOn()), vpn.status().location, /ExitNodes \{de\}/.test(fs.readFileSync(path.join(app.getPath('userData'), 'torrc'), 'utf8')));
  // 4) privater Tab nutzt auch das VPN
  const pt = createTab(url, { private: true }); await wait(1800);
  log('privat-ueber-vpn', await pt.view.webContents.executeJavaScript(`!!document.getElementById('t')`).catch(() => false));
  // Screenshot der Leiste
  try { fs.writeFileSync(path.join(dir, 'vpn-leiste.png'), (await uiView.webContents.capturePage()).toPNG()); } catch {}
  // 5) ausschalten → direkt
  vpnToggle(false); await wait(800);
  t.view.webContents.loadURL(url); await wait(2500);
  log('aus', vpn.status().status, 'geladen', await t.view.webContents.executeJavaScript(`!!document.getElementById('t')`).catch(() => false), 'webrtc', t.view.webContents.getWebRTCIPHandlingPolicy());
  log('gemerkt', settings.vpnOn, settings.vpnLocation);
  // 6) Tor fehlt → klare Meldung
  process.env.ELEKTRON_TOR = '/gibt/es/nicht';
  vpnToggle(true); await wait(300);
  log('ohne-tor', vpn.status().available, settings.vpnOn);
  srv.close();
  log('fertig');
  setTimeout(() => app.exit(0), 300);
}

async function passwordsTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('PW-TEST', ...a);
  const http = require('http');
  const page = `<!doctype html><meta charset=utf-8><title>Login</title><form id=f action="/done" method=post>
    <input id=u name=u autocomplete=username><input id=p name=p type=password autocomplete=current-password><button type=submit>Anmelden</button></form>`;
  const mk = () => new Promise(res => { const srv = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(q.url.startsWith('/done') ? '<p>ok</p>' : page); }).listen(0, '127.0.0.1', () => res(srv)); });
  const a = await mk(), b = await mk();
  const A = `http://127.0.0.1:${a.address().port}/`, B = `http://127.0.0.1:${b.address().port}/`;
  const loaded = (wc) => new Promise(r => { if (!wc.isLoading()) return r(); wc.once('did-finish-load', r); });
  log('verfuegbar', passwordsReady, passwords.available(), 'backend', (() => { try { return safeStorage.getSelectedStorageBackend(); } catch { return '?'; } })());
  // 1) Anmelden → Volt fragt → speichern
  let t = createTab(A); await wait(300); await loaded(t.view.webContents); await wait(500);
  await t.view.webContents.executeJavaScript(`document.getElementById('u').value='johannes@example.com';document.getElementById('p').value='Geheim-123!';document.querySelector('button').click();`);
  await wait(1200);
  log('frage', !!pendingPw, pendingPw && pendingPw.origin, pendingPw && pendingPw.username);
  if (pendingPw) savePendingPassword(pendingPw.id);
  const l = passwords.list();
  log('gespeichert', l.entries.length, JSON.stringify(l.entries.map(e => [e.host, e.username, e.weak])), 'liste-ohne-passwort', !JSON.stringify(l).includes('Geheim-123!'));
  const pf = path.join(app.getPath('userData'), 'passwoerter.dat');
  if (fs.existsSync(pf)) log('datei-verschluesselt', !fs.readFileSync(path.join(app.getPath('userData'), 'passwoerter.dat')).toString('latin1').includes('Geheim-123!'));
  // 2) gleiche Seite → beim Anklicken ausfüllen
  t.view.webContents.loadURL(A); await wait(300); await loaded(t.view.webContents); await wait(500);
  const before = await t.view.webContents.executeJavaScript(`document.getElementById('p').value`);
  await t.view.webContents.executeJavaScript(`document.getElementById('u').focus()`);
  await wait(500);
  log('ohne-klick-leer', await t.view.webContents.executeJavaScript(`document.getElementById('p').value === ''`)); // ein Skript darf das Ausfüllen nicht auslösen
  const click = async (id) => {
    const r = await t.view.webContents.executeJavaScript(`(() => { const b = document.getElementById('${id}').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
    for (const type of ['mouseDown', 'mouseUp']) t.view.webContents.sendInputEvent({ type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  };
  await click('u');
  await wait(800);
  log('vor-klick-leer', before === '', 'ausgefuellt', await t.view.webContents.executeJavaScript(`document.getElementById('u').value + ' | ' + (document.getElementById('p').value === 'Geheim-123!')`));
  // 3) gleiches Passwort nochmal absenden → keine erneute Frage
  pendingPw = null;
  await t.view.webContents.executeJavaScript(`document.querySelector('button').click()`); await wait(1000);
  log('keine-doppelfrage', pendingPw === null);
  // 4) andere Seite (anderer Ursprung) → nichts ausfüllen
  t.view.webContents.loadURL(B); await wait(300); await loaded(t.view.webContents); await wait(500);
  await click('p'); await wait(800);
  log('fremde-seite-leer', await t.view.webContents.executeJavaScript(`document.getElementById('p').value === ''`));
  // 5) privater Tab → nicht nachfragen
  const pt = createTab(B, { private: true }); await wait(300); await loaded(pt.view.webContents); await wait(500);
  pendingPw = null;
  await pt.view.webContents.executeJavaScript(`document.getElementById('u').value='x';document.getElementById('p').value='y-Privat-1';document.querySelector('button').click();`);
  await wait(1000);
  log('privat-keine-frage', pendingPw === null);
  // 6) Ausschalten → kein Ausfüllen
  setSetting('passwordManager', false);
  t.view.webContents.loadURL(A); await wait(300); await loaded(t.view.webContents); await wait(500);
  await click('p'); await wait(800);
  log('aus-leer', await t.view.webContents.executeJavaScript(`document.getElementById('p').value === ''`));
  setSetting('passwordManager', true);
  // 7) Verwaltungsseite
  passwords.save('https://discord.com', 'johannes', '123456');
  passwords.save('https://github.com', 'johannes', '123456');
  log('generator', passwords.generate().length, /[A-Z]/.test(passwords.generate()) && /\d/.test(passwords.generate()));
  openInternal('passwords'); await wait(1500);
  const pg = activeTab().view.webContents;
  log('seite', await pg.executeJavaScript(`document.querySelectorAll('#list .row').length + ' | ' + document.getElementById('summary').textContent`));
  try { fs.writeFileSync(path.join(dir, 'pw-seite.png'), (await pg.capturePage()).toPNG()); } catch {}
  a.close(); b.close();
  log('fertig');
  setTimeout(() => app.exit(0), 300);
}

async function avolosTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('AVOLOS-TEST', ...a);
  const shot = async (wc, name) => { try { const img = await wc.capturePage(); fs.writeFileSync(path.join(dir, name + '.png'), img.toPNG()); } catch (e) { log('SHOT-FEHLER', e.message); } };
  log('engine', snapshot().versions.engine, 'gpu', settings.gpuProfile, 'boot', JSON.stringify(bootSettings));
  log('sprache', i18n.current().code, '|', T('Spiel-Schutz'), '|', T('{0} beendet – Volt läuft wieder normal'.replace('{0}', 'VALORANT')));
  // Spiel-Schutz: Spiel „starten“
  const bg = createTab('about:blank', { activate: false });
  await wait(800);
  process.env.ELEKTRON_TEST_GAME = 'VALORANT-Win64-Shipping.exe';
  await scanGames();
  log('spiel-an', JSON.stringify(shield && { name: shield.name, own: shield.ownGaming }), 'gaming', gamingMode, 'limit-tab', netLimitKbs(bg.view.webContents));
  togglePanel('gx');
  await wait(1800);
  await shot(uiView.webContents, 'avolos-gx-spiel');
  log('gx-status', await uiView.webContents.executeJavaScript("document.getElementById('shield-status').textContent + ' | ' + document.getElementById('avolos-title').textContent + ' | ' + document.getElementById('shield-card').classList.contains('on')"));
  // Spiel „beenden“: zweimal nicht gefunden
  process.env.ELEKTRON_TEST_GAME = '';
  await scanGames(); await scanGames();
  log('spiel-aus', shield, 'gaming', gamingMode, 'limit-tab', netLimitKbs(bg.view.webContents));
  // Von Hand Gaming-Modus an, dann Spiel: Spiel-Schutz darf ihn danach nicht ausschalten
  setGamingMode(true);
  process.env.ELEKTRON_TEST_GAME = 'cs2.exe';
  await scanGames();
  process.env.ELEKTRON_TEST_GAME = '';
  await scanGames(); await scanGames();
  log('hand-gaming-bleibt', gamingMode);
  setGamingMode(false);
  // Einstellungen
  setSetting('energyMode', 'an'); log('energie-an', energyOn);
  setSetting('energyMode', 'auto'); log('energie-auto', energyOn, 'akku', onBattery);
  setSetting('gpuProfile', 'sparsam'); log('gpu', settings.gpuProfile, settings.highPerfGpu, 'neustart', snapshot().needsRestart);
  setSetting('gpuProfile', 'leistung');
  setSetting('shieldGames', 'MeinSpiel.exe, C:\\Spiele\\Test Game.exe'); log('eigene', JSON.stringify(settings.shieldGames));
  process.env.ELEKTRON_TEST_GAME = 'meinspiel.exe';
  await scanGames(); log('eigenes-spiel', shield && shield.name);
  process.env.ELEKTRON_TEST_GAME = ''; await scanGames(); await scanGames();
  setSetting('shieldGames', '');
  // Referrer-Kürzung im echten Header-Filter
  const f = sendHeadersFilter();
  await new Promise(res => f({ url: 'https://tracker.example.net/p.gif', resourceType: 'image', requestHeaders: { Referer: 'https://www.orf.at/stories/3400000/' } }, (r) => { log('referer', r.requestHeaders && r.requestHeaders.Referer); res(); }));
  await uiView.webContents.executeJavaScript("document.querySelector('.avolos-card').scrollIntoView()");
  await wait(600);
  await shot(uiView.webContents, 'avolos-gx-engine');
  log('fertig');
  setTimeout(() => app.exit(0), 300);
}

async function voltTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const shot = async (wc, name) => { try { const img = await wc.capturePage(); fs.writeFileSync(path.join(dir, name + '.png'), img.toPNG()); } catch (e) { console.log('SHOT-FEHLER', name, e.message); } };
  const log = (...a) => console.log('VOLT-TEST', ...a);
  log('bang', toURL('!yt minecraft'), '|', toURL('minecraft !st'), '|', toURL('orf.at'));
  setSetting('searchEngine', 'hyper');
  log('suche', toURL('Rakete'));
  log('vorschlaege', JSON.stringify(baseSuggestItems('(12+8)*3').slice(0, 2)));
  log('design-speichern', saveSiteStyle('https://www.Example.com/pfad', 'body { outline: 5px solid #f2ff3d; }'), JSON.stringify(settings.siteStyles));
  log('design-unterseite', !!siteCss('https://m.example.com/x'), 'fremd', !!siteCss('https://example.org/'));
  log('design-ungueltig', saveSiteStyle('nicht gültig', 'x'));
  // Suchseite
  const s = createTab('elektron://start/search.html?q=' + encodeURIComponent('(12+8)*3'));
  await wait(3500);
  await shot(s.view.webContents, '1-suche');
  log('suchseite', await s.view.webContents.executeJavaScript("document.getElementById('calc-r').textContent + ' | ' + document.title"));
  // Designs
  const d = createTab('elektron://start/design.html?host=example.com');
  await wait(2500);
  await shot(d.view.webContents, '2-design');
  // Zweiter Virenscanner: Fund simulieren
  const f = path.join(app.getPath('temp'), 'volt-test-virus.exe');
  fs.writeFileSync(f, 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR');
  const realScan = hashscan.scanFile;
  hashscan.scanFile = async () => ({ result: 'threat', percent: 72 });
  store.addDownload({ id: 'vt1', name: 'volt-test-virus.exe', path: f, url: 'https://example.com/virus.exe', state: 'completed', received: 40, total: 40, started: Date.now(), speed: 0 });
  await scanDownload('vt1', 'volt-test-virus.exe', f);
  hashscan.scanFile = async () => ({ result: 'clean' });
  const f2 = path.join(app.getPath('temp'), 'volt-test-ok.zip');
  fs.writeFileSync(f2, 'ok');
  store.addDownload({ id: 'vt2', name: 'volt-test-ok.zip', path: f2, url: 'https://example.com/ok.zip', state: 'completed', received: 2, total: 2, started: Date.now(), speed: 0 });
  await scanDownload('vt2', 'volt-test-ok.zip', f2);
  hashscan.scanFile = realScan;
  const rec = store.downloads().find(x => x.id === 'vt1');
  log('quarantaene', rec.state, rec.virusBy, !fs.existsSync(f), !!(rec.quarantine && fs.existsSync(rec.quarantine)));
  openInternal('downloads');
  await wait(2500);
  await shot(activeTab().view.webContents, '3-downloads');
  // Startseite mit neuem Logo
  const h = createTab(HOME);
  await wait(2500);
  await shot(h.view.webContents, '4-start');
  // GX Control: Schutz und Limiter
  togglePanel('gx');
  await wait(1500);
  await uiView.webContents.executeJavaScript("document.querySelector('[data-setting=cloudScan]').closest('.card').scrollIntoView({block:'center'})");
  await wait(600);
  await shot(uiView.webContents, '5-gx-schutz');
  await uiView.webContents.executeJavaScript("document.getElementById('r-sleep').closest('.card').scrollIntoView({block:'center'})");
  await wait(600);
  await shot(uiView.webContents, '6-gx-schlaf');
  await uiView.webContents.executeJavaScript("document.getElementById('design-btn').closest('.card').scrollIntoView({block:'center'})");
  await wait(600);
  await shot(uiView.webContents, '7-gx-design');
  // Auto-Schlaf: alter Hintergrund-Tab wird schlafen gelegt
  const old = createTab('elektron://start/history.html', { activate: false });
  await wait(1500);
  activateTab(h.id);
  old.lastActive = Date.now() - 2 * 3600 * 1000;
  await wait(2500);
  log('auto-schlaf', old.discarded === true);
  // Oberflächen-Design
  settings.uiCss = ':root { --bg-0: #000; }';
  await applyUiStyle();
  log('ui-css', !!uiView.webContents.__voltCss);
  settings.uiCss = '';
  await applyUiStyle();
  log('fertig');
  setTimeout(() => app.exit(0), 500);
}

// ------------------------------------------------------------------ Test Übersicht (ELEKTRON_TEST=web, Wikipedia simuliert)
async function voltWebTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('WEB-TEST', ...a);
  setSetting('searchEngine', 'hyper');
  log('modus', settings.overviewMode, 'alte-ki-weg', !('aiKeyEnc' in settings));
  hyperWiki = async () => ({ lang: 'de', total: 2, hits: [
    { title: 'Boot', snippet: 'Als Boot wird im allgemeinen Sprachgebrauch ein kleines Wasserfahrzeug bezeichnet', url: 'https://de.wikipedia.org/wiki/Boot' },
    { title: 'U-Boot', snippet: 'Ein U-Boot ist ein Schiff, das für die Unterwasserfahrt gebaut wurde', url: 'https://de.wikipedia.org/wiki/U-Boot' }] });
  hyperSummary = async (t) => (t === 'Boot' ? { title: 'Boot', description: 'kleineres Wasserfahrzeug', extract: 'Als Boot wird im allgemeinen Sprachgebrauch ein kleines Wasserfahrzeug bezeichnet, welches in der Regel nicht eingedeckt ist.', image: null, url: 'https://de.wikipedia.org/wiki/Boot' } : null);
  const t = createTab('elektron://start/search.html?q=boot');
  await wait(4000);
  log('uebersicht', await t.view.webContents.executeJavaScript("document.getElementById('ai').hidden + ' || ' + [...document.querySelectorAll('#ai-body .hsx-ai-h, #ai-body .hsx-ai-subt, #ai-body p')].map(e => e.className + '=' + e.textContent).join(' | ') + ' || links:' + document.querySelectorAll('#ai a').length + ' karte-rechts:' + !!document.getElementById('card')"));
  try { fs.writeFileSync(path.join(dir, 'web-1.png'), (await t.view.webContents.capturePage()).toPNG()); } catch {}
  t.view.webContents.loadURL('elektron://start/search.html?q=' + encodeURIComponent('2+2'));
  await wait(2500);
  log('rechnung-ohne-uebersicht', await t.view.webContents.executeJavaScript("document.getElementById('ai').hidden"));
  setSetting('overviewMode', 'off');
  t.view.webContents.loadURL('elektron://start/search.html?q=boot');
  await wait(2500);
  log('aus', await t.view.webContents.executeJavaScript("document.getElementById('ai').hidden"));
  setSetting('overviewMode', 'web');
  togglePanel('gx');
  await wait(1200);
  await uiView.webContents.executeJavaScript("document.getElementById('ai-card').scrollIntoView({block:'center'})");
  await wait(500);
  try { fs.writeFileSync(path.join(dir, 'web-2.png'), (await uiView.webContents.capturePage()).toPNG()); } catch {}
  log('fertig');
  setTimeout(() => app.exit(0), 500);
}

// ------------------------------------------------------------------ Test Web-Treffer (ELEKTRON_TEST=live) – ohne Internet, mit Beispielseiten aus test/fixtures
async function voltLiveTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('LIVE-TEST', ...a);
  const fx = (f) => fs.readFileSync(path.join(__dirname, 'test', 'fixtures', f), 'utf8');
  setSetting('searchEngine', 'hyper');
  hyperWiki = async () => ({ lang: 'de', total: 5, hits: ['Xiaomi', 'Xiaomi Redmi', 'Xiaomi Mi Band', 'Lei Jun', 'MIUI'].map(t => ({ title: t, snippet: t + ' ist ein Artikel', url: 'https://de.wikipedia.org/wiki/' + encodeURIComponent(t) })) });
  hyperSummary = async () => ({ title: 'Xiaomi', description: 'chinesisches Elektronikunternehmen', extract: 'Xiaomi ist ein chinesisches Unternehmen für Elektronik.', image: null, url: 'https://de.wikipedia.org/wiki/Xiaomi' });
  const realGet = hyperGet;
  hyperGet = async (u) => (u.includes('wikidata.org') ? JSON.parse(fx('wikidata-xiaomi.json')) : realGet(u));
  let mode = 'ok';
  ddgFetchHtml = async (q, kl, lite) => (mode === 'ok' ? fx(lite ? 'ddg-lite-ticket.html' : 'ddg-html-xiaomi.html') : '<html>Unfortunately, bots use DuckDuckGo too.<form id="challenge-form"></form></html>');
  const t = createTab('elektron://start/search.html?q=xiaomi');
  await wait(4000);
  const state = () => t.view.webContents.executeJavaScript(`[
    'live-sichtbar=' + !document.getElementById('live').hidden,
    'treffer=' + [...document.querySelectorAll('#llist .hit')].map(h => (h.classList.contains('official') ? '[OFFIZIELL]' : '') + h.querySelector('a').href).join(' ; '),
    'badge=' + ((document.querySelector('#llist .hsx-badge') || {}).textContent || '-'),
    'hinweis=' + ((document.querySelector('#llist .hsx-note') || {}).textContent || '-'),
    'wiki=' + document.querySelectorAll('#list .hit').length + ' knopf=' + (!document.getElementById('wmore').hidden ? document.getElementById('wmore').textContent : '-'),
    'uebersicht=' + ((document.querySelector('#ai-body .hsx-ai-h') || {}).textContent || '-')
  ].join(' | ')`);
  log('normal', await state());
  try { fs.writeFileSync(path.join(dir, 'live-1.png'), (await t.view.webContents.capturePage()).toPNG()); } catch {}
  await t.view.webContents.executeJavaScript("document.getElementById('wmore').click()");
  await wait(300);
  log('alle-wiki', await t.view.webContents.executeJavaScript("document.querySelectorAll('#list .hit').length"));
  mode = 'bot'; liveCache.clear();
  t.view.webContents.loadURL('elektron://start/search.html?q=' + encodeURIComponent('ticket buchen'));
  hyperWiki = async () => ({ lang: 'de', total: 4, hits: ['Fahrkarte', 'Eintrittskarte', 'Buchung', 'Ticketsystem'].map(x => ({ title: x, snippet: x, url: 'https://de.wikipedia.org/wiki/' + x })) });
  await wait(3500);
  log('blockiert', await state());
  try { fs.writeFileSync(path.join(dir, 'live-2.png'), (await t.view.webContents.capturePage()).toPNG()); } catch {}
  t.view.webContents.loadURL('elektron://start/search.html?q=' + encodeURIComponent('12*3'));
  await wait(2500);
  log('rechnung', await t.view.webContents.executeJavaScript("document.getElementById('live').hidden"));
  log('fertig');
  setTimeout(() => app.exit(0), 500);
}

// ------------------------------------------------------------------ Test eigener Suchindex (ELEKTRON_TEST=index, ELEKTRON_INDEX=http://127.0.0.1:…)
async function voltIndexTest() {
  const dir = process.env.ELEKTRON_SHOTDIR || app.getPath('temp');
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const log = (...a) => console.log('INDEX-TEST', ...a);
  setSetting('searchEngine', 'hyper');
  log('ungueltig-abgelehnt', cleanIndexUrl('http://fremd.example') === null, cleanIndexUrl('https://user:pw@x.at') === null, cleanIndexUrl('https://suche.x.at/') === 'https://suche.x.at');
  setSetting('indexUrl', process.env.ELEKTRON_INDEX);
  log('gespeichert', settings.indexUrl, 'stats', JSON.stringify(await indexStats()));
  hyperWiki = async () => ({ lang: 'de', total: 0, hits: [] });
  const t = createTab('elektron://start/search.html?q=' + encodeURIComponent('minecraft redstone'));
  await wait(4000);
  log('web', await t.view.webContents.executeJavaScript("document.getElementById('webres').hidden + ' | ' + document.getElementById('wcount').textContent + ' | ' + [...document.querySelectorAll('#wlist .hit a')].map(a => a.textContent + ' <' + a.href + '>').join(' ; ')"));
  try { fs.writeFileSync(path.join(dir, 'index-1.png'), (await t.view.webContents.capturePage()).toPNG()); } catch {}
  setSetting('indexUrl', '');
  t.view.webContents.reload();
  await wait(2500);
  log('ohne-index-versteckt', await t.view.webContents.executeJavaScript("document.getElementById('webres').hidden"));
  log('fertig');
  setTimeout(() => app.exit(0), 500);
}
