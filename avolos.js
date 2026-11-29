'use strict';
/*
 * Avolos – die Engine von Volt.
 *
 * Avolos ist die Schicht, mit der Volt das eingebaute Chromium steuert:
 *  1. Optimierte RAM-Verwaltung   – Speicher-Druck-Schutz: wird der RAM des ganzen PCs knapp,
 *                                   schlafen die ältesten Hintergrund-Tabs automatisch ein
 *  2. Eigene GPU-Optimierungen    – Grafik-Profile Leistung / Ausgewogen / Sparsam
 *  3. Integrierter Tracking-Schutz – Referrer kürzen: fremde Seiten erfahren nur die Domain,
 *                                   von der du kommst, nie die ganze Adresse
 *  4. Energieverwaltung           – Energiesparmodus (automatisch im Akkubetrieb)
 *  5. Sicherheitsupdates          – stündliche Update-Suche, Chromium-Fixes täglich (GitHub-Workflow)
 * Dazu der Spiel-Schutz: Volt erkennt laufende PC-Spiele und schützt deren Ping.
 *
 * Dieses Modul enthält nur die reine Logik (ohne Electron), damit sie sich testen lässt.
 */

const NAME = 'Avolos';
const VERSION = '1.0';

// ---------------------------------------------------------------- GPU-Profile
const GPU_PROFILES = ['leistung', 'ausgewogen', 'sparsam'];

/** Chromium-Schalter für ein Grafik-Profil (werden vor dem Start gesetzt). */
function gpuSwitches(profile) {
  switch (profile) {
    case 'sparsam':
      // Prozessor-Grafik statt RTX, keine erzwungene GPU-Rasterung – spart Strom und Wärme
      return [['force_low_power_gpu']];
    case 'ausgewogen':
      // Windows entscheidet über die Grafikkarte, Rasterung auf der GPU
      return [['enable-gpu-rasterization'], ['enable-zero-copy']];
    default:
      // Leistung: dedizierte Grafikkarte, alles auf der GPU, auch bei Treibern auf Chromiums Sperrliste
      return [['force_high_performance_gpu'], ['enable-gpu-rasterization'], ['enable-zero-copy'], ['ignore-gpu-blocklist']];
  }
}

function gpuProfileOf(settings) {
  if (GPU_PROFILES.includes(settings.gpuProfile)) return settings.gpuProfile;
  return settings.highPerfGpu === false ? 'ausgewogen' : 'leistung';
}

// ---------------------------------------------------------------- RAM
/** true, wenn der Arbeitsspeicher des ganzen PCs knapp ist (weniger als 12 % frei). */
function memoryPressure(freeBytes, totalBytes) {
  if (!totalBytes) return false;
  return freeBytes / totalBytes < 0.12;
}

// ---------------------------------------------------------------- Energie
const ENERGY_MODES = ['auto', 'an', 'aus'];

function energyActive(mode, onBattery) {
  if (mode === 'an') return true;
  if (mode === 'aus') return false;
  return !!onBattery;
}

/** Im Energiesparmodus schlafen unbenutzte Tabs spätestens nach 10 Minuten. */
function sleepMinutes(userMinutes, energy) {
  return energy ? Math.min(userMinutes, 10) : userMinutes;
}

// ---------------------------------------------------------------- Tracking-Schutz: Referrer kürzen
function registrableOf(host, registrable) {
  try { return registrable(String(host).toLowerCase()); } catch { return String(host).toLowerCase(); }
}

/**
 * Gibt den gekürzten Referrer zurück (nur Ursprung, z. B. „https://beispiel.at/“),
 * wenn eine Anfrage an eine fremde Seite geht und der Referrer mehr verrät. Sonst null.
 */
function trimReferrer(referrer, targetUrl, registrable) {
  if (!referrer) return null;
  let r, t;
  try { r = new URL(referrer); t = new URL(targetUrl); } catch { return null; }
  if (!/^https?:$/.test(r.protocol) || !/^https?:$/.test(t.protocol)) return null;
  if (registrableOf(r.hostname, registrable) === registrableOf(t.hostname, registrable)) return null;
  const origin = r.origin + '/';
  return referrer === origin ? null : origin;
}

// ---------------------------------------------------------------- Spiel-Schutz
// Programmname (klein geschrieben) → Anzeigename
const GAMES = {
  'valorant-win64-shipping.exe': 'VALORANT',
  'fortniteclient-win64-shipping.exe': 'Fortnite',
  'cs2.exe': 'Counter-Strike 2',
  'league of legends.exe': 'League of Legends',
  'r5apex.exe': 'Apex Legends',
  'r5apex_dx12.exe': 'Apex Legends',
  'robloxplayerbeta.exe': 'Roblox',
  'gta5.exe': 'GTA V',
  'gta5_enhanced.exe': 'GTA V',
  'rocketleague.exe': 'Rocket League',
  'overwatch.exe': 'Overwatch 2',
  'dota2.exe': 'Dota 2',
  'rainbowsix.exe': 'Rainbow Six Siege',
  'rainbowsix_be.exe': 'Rainbow Six Siege',
  'escapefromtarkov.exe': 'Escape from Tarkov',
  'tslgame.exe': 'PUBG',
  'destiny2.exe': 'Destiny 2',
  'marvel-win64-shipping.exe': 'Marvel Rivals',
  'eldenring.exe': 'Elden Ring',
  'minecraft.windows.exe': 'Minecraft',
  'cod.exe': 'Call of Duty',
  'cod24-cod.exe': 'Call of Duty',
  'fc25.exe': 'EA SPORTS FC 25',
  'fc26.exe': 'EA SPORTS FC 26',
  'helldivers2.exe': 'Helldivers 2',
  'deadlock.exe': 'Deadlock',
  'thefinals.exe': 'THE FINALS',
  'bf2042.exe': 'Battlefield 2042',
  'witcher3.exe': 'The Witcher 3',
  'cyberpunk2077.exe': 'Cyberpunk 2077',
  'rdr2.exe': 'Red Dead Redemption 2',
  'warframe.x64.exe': 'Warframe',
  'pathofexile.exe': 'Path of Exile',
  'pathofexile_x64.exe': 'Path of Exile',
  'wow.exe': 'World of Warcraft',
  'genshinimpact.exe': 'Genshin Impact',
  'zenlesszonezero.exe': 'Zenless Zone Zero',
  'starrail.exe': 'Honkai: Star Rail',
  'forzahorizon5.exe': 'Forza Horizon 5',
  'eurotrucks2.exe': 'Euro Truck Simulator 2',
  'palworld-win64-shipping.exe': 'Palworld',
  'rust.exe': 'Rust',
  'unrealeditor.exe': null // Unreal Editor ist kein Spiel – nie als Spiel erkennen
};

/** Eigene Spiele aus den Einstellungen säubern: nur Programmnamen wie „meinspiel.exe“. */
function cleanCustomGames(list) {
  if (!Array.isArray(list)) list = String(list || '').split(/[,;\n]+/);
  const out = [];
  for (let s of list) {
    s = String(s).trim().toLowerCase().replace(/^.*[\\/]/, '');
    if (!s) continue;
    if (!s.endsWith('.exe')) s += '.exe';
    if (/^[a-z0-9 ._()+\-]{1,80}\.exe$/.test(s) && !out.includes(s)) out.push(s);
  }
  return out.slice(0, 30);
}

/** Liest die Ausgabe von „tasklist /fo csv /nh“ und gibt die Programmnamen (klein) zurück. */
function parseTasklist(csv) {
  const names = new Set();
  for (const line of String(csv).split(/\r?\n/)) {
    const m = /^"([^"]+)"/.exec(line.trim());
    if (m) names.add(m[1].toLowerCase());
  }
  return names;
}

/** Erstes laufendes Spiel finden: { exe, name } oder null. */
function findGame(running, customGames = []) {
  for (const exe of running) {
    if (Object.prototype.hasOwnProperty.call(GAMES, exe)) {
      if (GAMES[exe]) return { exe, name: GAMES[exe] };
      continue;
    }
    if (customGames.includes(exe)) return { exe, name: prettyExe(exe) };
  }
  return null;
}

function prettyExe(exe) {
  const base = exe.replace(/\.exe$/i, '').replace(/[-_](win64|shipping|x64|dx12)/gi, '').replace(/[-_]+/g, ' ').trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : exe;
}

// Während eines Spiels bekommen Tabs höchstens so viel Bandbreite (KB/s) – reicht für Musik, Discord und 1080p-Videos
const SHIELD_NET_KBS = 1024;

module.exports = {
  NAME, VERSION, GPU_PROFILES, gpuSwitches, gpuProfileOf, memoryPressure,
  ENERGY_MODES, energyActive, sleepMinutes, trimReferrer,
  GAMES, cleanCustomGames, parseTasklist, findGame, prettyExe, SHIELD_NET_KBS
};
