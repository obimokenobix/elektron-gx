'use strict';
/*
 * Volt VPN – kostenlos über das Tor-Netzwerk.
 *
 * Volt startet das mitgelieferte tor.exe (offizielles „Tor Expert Bundle“, beim Bau mit der
 * Signatur des Tor-Projekts geprüft) und leitet die Tabs über einen lokalen SOCKS5-Proxy.
 * Webseiten sehen dann die IP-Adresse eines Tor-Ausgangs im gewählten Land statt deiner.
 * Kein Konto, kein eigener Server, keine Kosten.
 *
 * Hinweis: Tor ist langsamer als ein normales VPN und manche Seiten blockieren Tor.
 * Volt ist kein Tor Browser – gegen Wiedererkennung am Browser schützt das nicht so stark.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');

// Länder für die Standortwahl: Code → Name (Tor nutzt ISO-Ländercodes)
// Nur Länder mit genug Tor-Ausgängen – sonst käme keine Verbindung zustande (StrictNodes).
const LOCATIONS = [
  ['auto', 'Schnellster Standort'],
  ['at', 'Österreich'], ['de', 'Deutschland'], ['ch', 'Schweiz'], ['nl', 'Niederlande'],
  ['fr', 'Frankreich'], ['se', 'Schweden'], ['fi', 'Finnland'], ['gb', 'Großbritannien'],
  ['us', 'USA'], ['ca', 'Kanada'], ['jp', 'Japan'], ['sg', 'Singapur'],
  ['lu', 'Luxemburg'], ['no', 'Norwegen'], ['dk', 'Dänemark'], ['is', 'Island'], ['pl', 'Polen'],
  ['cz', 'Tschechien'], ['sk', 'Slowakei'], ['ro', 'Rumänien'], ['bg', 'Bulgarien'], ['md', 'Moldau'],
  ['es', 'Spanien'], ['it', 'Italien'], ['be', 'Belgien'], ['lt', 'Litauen'], ['lv', 'Lettland'],
  ['ua', 'Ukraine'], ['au', 'Australien'], ['hk', 'Hongkong']
];
// Flagge aus dem Ländercode (Regional-Indicator-Zeichen)
const flagOf = (c) => String.fromCodePoint(...[...c.toUpperCase()].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65));
const FLAGS = Object.fromEntries(LOCATIONS.map(([c]) => [c, c === 'auto' ? '⚡' : flagOf(c)]));

let proc = null;
let state = { status: 'off', percent: 0, location: 'auto', port: 0, error: '' };
let onChange = () => {};
let applyProxy = async () => {};
let dataDir = '';
let blockAll = false;  // Notausschalter: ohne VPN geht nichts ins Internet (statt heimlich über die echte IP)
const NO_WAY_OUT = 'socks5://127.0.0.1:1'; // hier hört nie jemand zu – jede Verbindung scheitert sofort
let gen = 0; // erhöht sich bei jedem Start/Stopp – alte Prozesse melden sich dann nicht mehr

function init(opts) {
  dataDir = opts.dataDir;
  onChange = opts.onChange || onChange;
  applyProxy = opts.applyProxy || applyProxy;
}

/** Notausschalter an/aus. Gibt ein Versprechen zurück, das nach dem Umstellen erfüllt ist. */
async function setBlock(on) {
  blockAll = !!on;
  if (state.status !== 'on') await applyProxy(blockAll ? NO_WAY_OUT : null);
}
/** Proxy, der gerade gelten muss (null = direkt) */
function proxyRules() { return state.status === 'on' ? `socks5://127.0.0.1:${state.port}` : blockAll ? NO_WAY_OUT : null; }

/** Pfad zu tor.exe: im Programmordner (resources/tor) oder für Tests über ELEKTRON_TOR. */
function torPaths() {
  if (process.env.ELEKTRON_TOR) return { exe: process.env.ELEKTRON_TOR, geo: process.env.ELEKTRON_TOR_GEO || '' };
  const base = path.join(process.resourcesPath || '', 'tor');
  const exe = path.join(base, 'tor', process.platform === 'win32' ? 'tor.exe' : 'tor');
  return { exe, geo: path.join(base, 'data') };
}
let found = { exe: '', at: 0, ok: false };
function available() {
  const { exe } = torPaths();
  if (found.exe !== exe || Date.now() - found.at > 60000) {
    let ok = false;
    try { ok = fs.existsSync(exe); } catch {}
    found = { exe, at: Date.now(), ok };
  }
  return found.ok;
}

function validLocation(code) { return LOCATIONS.some(([c]) => c === code) ? code : 'auto'; }

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

/** torrc für das gewählte Land. */
function torrc(port, location, geo) {
  const lines = [
    `SocksPort 127.0.0.1:${port}`,
    `DataDirectory ${path.join(dataDir, 'tor-daten')}`,
    'ClientOnly 1',
    'AvoidDiskWrites 1',
    'Log notice stdout',
    `__OwningControllerProcess ${process.pid}`
  ];
  if (geo && fs.existsSync(path.join(geo, 'geoip'))) {
    lines.push(`GeoIPFile ${path.join(geo, 'geoip')}`, `GeoIPv6File ${path.join(geo, 'geoip6')}`);
  }
  if (location !== 'auto') lines.push(`ExitNodes {${location}}`, 'StrictNodes 1');
  return lines.join('\n') + '\n';
}

function set(patch) {
  state = { ...state, ...patch };
  onChange(status());
}

function status() {
  return { ...state, blocking: blockAll && state.status !== 'on', available: available(), locationName: nameOf(state.location), flag: FLAGS[state.location] || '' };
}
function nameOf(code) { const l = LOCATIONS.find(([c]) => c === code); return l ? l[1] : code; }

async function start(location = state.location) {
  location = validLocation(location);
  await stop(true);
  const my = ++gen;
  const { exe, geo } = torPaths();
  if (!fs.existsSync(exe)) { set({ status: 'error', error: 'Tor fehlt in dieser Installation', location }); return; }
  let port;
  try { port = await freePort(); } catch { set({ status: 'error', error: 'Kein freier Port', location }); return; }
  if (my !== gen) return; // inzwischen anders entschieden
  fs.mkdirSync(path.join(dataDir, 'tor-daten'), { recursive: true });
  const rc = path.join(dataDir, 'torrc');
  fs.writeFileSync(rc, torrc(port, location, geo));
  set({ status: 'connecting', percent: 0, location, port, error: '' });
  let p;
  try {
    p = spawn(exe, ['-f', rc], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], cwd: path.dirname(exe) });
  } catch (e) { set({ status: 'error', error: 'Tor startet nicht' }); return; }
  proc = p;
  let buf = '';
  const onData = async (chunk) => {
    if (my !== gen) return;
    buf = (buf + chunk.toString()).slice(-4000);
    let m;
    const re = /Bootstrapped (\d+)%/g;
    let last = null;
    while ((m = re.exec(buf))) last = Number(m[1]);
    if (last !== null && last !== state.percent && state.status === 'connecting') {
      if (last >= 100) {
        try { await applyProxy(`socks5://127.0.0.1:${port}`); } catch { set({ status: 'error', error: 'Proxy konnte nicht gesetzt werden' }); return; }
        if (my === gen) set({ status: 'on', percent: 100 });
      } else set({ percent: last });
    }
    if (/\[err\]/i.test(chunk.toString())) set({ error: chunk.toString().split('[err]').pop().trim().slice(0, 160) });
  };
  p.on('error', async () => {
    if (my !== gen) return;
    proc = null;
    try { await applyProxy(blockAll ? NO_WAY_OUT : null); } catch {}
    set({ status: 'error', error: 'Tor startet nicht' });
  });
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  p.on('exit', async (code) => {
    if (my !== gen) return;
    proc = null;
    try { await applyProxy(blockAll ? NO_WAY_OUT : null); } catch {}
    set({ status: state.status === 'off' ? 'off' : 'error', error: state.error || `Tor wurde beendet (${code})` });
  });
  // Nach 90 Sekunden ohne Verbindung aufgeben
  setTimeout(async () => {
    if (my === gen && state.status === 'connecting') {
      await stop();
      set({ status: 'error', error: 'Keine Verbindung zum Tor-Netzwerk (Zeitüberschreitung)' });
    }
  }, 90000).unref();
}

async function stop(silent = false) {
  gen++;
  const p = proc;
  proc = null;
  state = { ...state, status: silent ? 'connecting' : 'off' };
  try { await applyProxy(blockAll ? NO_WAY_OUT : null); } catch {}
  if (p) { try { p.kill(); } catch {} }
  if (!silent) set({ status: 'off', percent: 0, port: 0, error: '' });
}

function isOn() { return state.status === 'on'; }

module.exports = { init, setBlock, proxyRules, start, stop, status, isOn, available, LOCATIONS, FLAGS, validLocation, torrc, nameOf };
