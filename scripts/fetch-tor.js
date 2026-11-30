'use strict';
/*
 * Lädt beim Bauen das offizielle „Tor Expert Bundle“ für Windows (x64) herunter, prüft die
 * Signatur des Tor-Projekts und legt tor.exe + GeoIP-Daten nach build/tor/ – von dort kommt
 * es ins Setup (resources/tor). Läuft im Release-Workflow auf Windows.
 *
 *   node scripts/fetch-tor.js [ziel]      (Standard: build/tor)
 *
 * Sicherheit: Ohne gültige Signatur mit dem Schlüssel der Tor-Browser-Entwickler
 * (Fingerabdruck unten) bricht das Skript ab – dann wird kein Setup gebaut.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

// Signierschlüssel „Tor Browser Developers“ (siehe https://support.torproject.org/tbb/how-to-verify-signature/)
const TOR_KEY_FPR = 'EF6E286DDA85EA2A4BA7DE684E2C6E8793298290';
const ARCH = 'windows-x86_64';
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'build', 'tor'));

async function get(url, binary = false) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { redirect: 'follow' });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise(res => setTimeout(res, 3000 * (i + 1)));
    }
  }
}

function gpgBin() {
  const candidates = ['gpg', 'C:\\Program Files\\Git\\usr\\bin\\gpg.exe', 'C:\\Program Files (x86)\\GnuPG\\bin\\gpg.exe'];
  for (const c of candidates) {
    try { execFileSync(c, ['--version'], { stdio: 'ignore' }); return c; } catch {}
  }
  throw new Error('gpg nicht gefunden – Signatur kann nicht geprüft werden');
}

async function main() {
  // Aktuelle stabile Version (gleiche Quelle, die der Tor Browser für Updates nutzt)
  const dl = JSON.parse(await get('https://aus1.torproject.org/torbrowser/update_3/release/downloads.json'));
  const ver = String(dl.version || '').trim();
  if (!/^\d+\.\d+(\.\d+)*$/.test(ver)) throw new Error('Unbekannte Tor-Version: ' + ver);
  const file = `tor-expert-bundle-${ARCH}-${ver}.tar.gz`;
  const bases = [`https://dist.torproject.org/torbrowser/${ver}/`, `https://archive.torproject.org/tor-package-archive/torbrowser/${ver}/`];
  let tgz = null, sig = null;
  for (const b of bases) {
    try { tgz = await get(b + file, true); sig = await get(b + file + '.asc', true); break; } catch (e) { console.log('Quelle nicht erreichbar:', b, e.message); }
  }
  if (!tgz || !sig) throw new Error('Tor Expert Bundle nicht gefunden: ' + file);
  console.log(`Tor Expert Bundle ${ver}: ${(tgz.length / 1e6).toFixed(1)} MB`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tor-'));
  const home = path.join(tmp, 'gnupg');
  fs.mkdirSync(home, { mode: 0o700 });
  const tgzPath = path.join(tmp, file);
  fs.writeFileSync(tgzPath, tgz);
  fs.writeFileSync(tgzPath + '.asc', sig);

  // Schlüssel holen (Web Key Directory des Tor-Projekts, Ersatz: keys.openpgp.org) und Signatur prüfen.
  // Ob der Schlüssel stimmt, entscheidet allein der fest eingetragene Fingerabdruck.
  const keySources = [
    'https://openpgpkey.torproject.org/.well-known/openpgpkey/torproject.org/hu/kounek7zrdx745qydx6p59t9mqjpuhdf',
    `https://keys.openpgp.org/vks/v1/by-fingerprint/${TOR_KEY_FPR}`
  ];
  const gpg = gpgBin();
  // Relative Pfade + Arbeitsordner: das gpg aus Git für Windows versteht keine C:\-Pfade
  const g = (args) => execFileSync(gpg, ['--homedir', 'gnupg', '--batch', '--no-tty', ...args], { encoding: 'utf8', cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'] });
  let imported = false;
  for (const src of keySources) {
    try {
      fs.writeFileSync(path.join(tmp, 'tor.key'), await get(src, true));
      g(['--import', 'tor.key']);
      imported = true;
      break;
    } catch (e) { console.log('Schlüssel-Quelle fehlgeschlagen:', src, String(e.stderr || e.message).slice(0, 300)); }
  }
  if (!imported) throw new Error('Signierschlüssel des Tor-Projekts nicht verfügbar');
  let st = '';
  try { st = g(['--status-fd', '1', '--verify', file + '.asc', file]); }
  catch (e) { st = String(e.stdout || '') + String(e.stderr || ''); }
  const valid = st.split('\n').find(l => l.startsWith('[GNUPG:] VALIDSIG'));
  if (!valid || !valid.trim().split(/\s+/).includes(TOR_KEY_FPR)) {
    console.error(st);
    throw new Error('Signatur des Tor Expert Bundle ist NICHT gültig – Abbruch');
  }
  console.log('Signatur gültig (Tor Browser Developers)');

  // Entpacken: tor/ (ohne pluggable_transports) und data/geoip*
  const ex = path.join(tmp, 'x');
  fs.mkdirSync(ex);
  execFileSync('tar', ['-xzf', tgzPath, '-C', ex], { stdio: 'inherit' });
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'tor'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  for (const f of fs.readdirSync(path.join(ex, 'tor'))) {
    const src = path.join(ex, 'tor', f);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(OUT, 'tor', f));
  }
  for (const f of ['geoip', 'geoip6']) fs.copyFileSync(path.join(ex, 'data', f), path.join(OUT, 'data', f));
  fs.writeFileSync(path.join(OUT, 'VERSION.txt'), `Tor Expert Bundle ${ver} (${ARCH})\nQuelle: https://www.torproject.org/download/tor/\nLizenz: siehe https://gitlab.torproject.org/tpo/core/tor/-/blob/main/LICENSE\n`);
  if (!fs.existsSync(path.join(OUT, 'tor', 'tor.exe'))) throw new Error('tor.exe fehlt im Paket');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('Tor bereit in', OUT, '→', fs.readdirSync(path.join(OUT, 'tor')).join(', '));
}

main().catch((e) => { console.error('FEHLER:', e.message); process.exit(1); });
