'use strict';
/*
 * Übernimmt HyperSearch X vom PC in die Android-App (android/app/src/main/assets/hyper/).
 * Dieselben Dateien wie start/search.html – nur mit volt-android.js davor, das die Daten
 * über die App holt statt über den Hauptprozess. Läuft im Release-Workflow vor dem APK-Bau.
 *   node scripts/android-hyper.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'hyper');
fs.mkdirSync(out, { recursive: true });

for (const f of ['search.css', 'internal.css', 'internal.js', 'search.js']) {
  fs.copyFileSync(path.join(root, 'start', f), path.join(out, f));
}
fs.copyFileSync(path.join(root, 'hyper.js'), path.join(out, 'hyper.js'));

let html = fs.readFileSync(path.join(root, 'start', 'search.html'), 'utf8');
const before = '<script src="internal.js"></script>';
if (!html.includes(before)) throw new Error('search.html: <script src="internal.js"> nicht gefunden');
html = html
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <meta name="volt-token" content="%%VOLT_TOKEN%%">')
  .replace('<link rel="stylesheet" href="search.css">', '<link rel="stylesheet" href="search.css">\n  <link rel="stylesheet" href="volt-android.css">')
  .replace(before, '<script src="volt-android.js"></script>\n  <script src="hyper.js"></script>\n  ' + before);
fs.writeFileSync(path.join(out, 'search.html'), html);
console.log('HyperSearch X für Android aktualisiert:', fs.readdirSync(out).join(', '));
