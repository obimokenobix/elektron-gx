'use strict';
const assert = require('assert');
const fs = require('fs'), path = require('path');
const g = require('../guard');
const S = 'elektron://start/';
// Webseiten kommen nicht auf interne Seiten, eigene Seiten schon
assert.equal(g.mayNavigate('https://boese.example/', S + 'passwords.html'), false);
assert.equal(g.mayNavigate('', S + 'passwords.html'), false);
assert.equal(g.mayNavigate('https://boese.example/', 'ELEKTRON://start/passwords.html'), false);
assert.equal(g.mayNavigate(S, 'elektron-ui://app/index.html'), false);
assert.equal(g.mayNavigate(S, S + 'search.html?q=x'), true);
assert.equal(g.mayNavigate(S, 'https://orf.at/'), true);
assert.equal(g.mayNavigate('https://a.example/', 'https://b.example/'), true);
assert.equal(g.mayNavigate('https://a.example/', 'file:///C:/Windows/win.ini'), false);
assert.equal(g.webLink('file:///etc/passwd'), false);
assert.equal(g.webImage('data:image/svg+xml;base64,AA'), false);
assert.equal(g.webImage('data:image/png;base64,AA'), true);
// Rechte pro Seite
assert.equal(g.mayInvoke(S + 'passwords.html', 'pw.reveal'), true);
assert.equal(g.mayInvoke(S + 'reader.html?id=1', 'pw.reveal'), false);
assert.equal(g.mayInvoke(S, 'steam.games'), true);
assert.equal(g.mayInvoke(S + 'blocked.html', 'protect.allowHttp'), false);
assert.equal(g.mayInvoke(S + 'constructor', 'pw.list'), false);
assert.equal(g.mayInvoke('https://boese.example/passwords.html', 'look'), false);
// Jeder Befehl, den eine Seite im Quellcode benutzt, muss dort auch erlaubt sein
const dir = path.join(__dirname, '..', 'start');
let n = 0;
for (const html of fs.readdirSync(dir).filter(f => f.endsWith('.html'))) {
  const src = fs.readFileSync(path.join(dir, html), 'utf8');
  for (const [, js] of src.matchAll(/<script[^>]+src="([^"]+\.js)"/g)) {
    for (const [, cmd] of fs.readFileSync(path.join(dir, js), 'utf8').matchAll(/invoke\(\s*'([\w.]+)'/g)) {
      if (js === 'warn.js') continue; // gemeinsam für zwei Seiten, unten geprüft
      n++; assert.ok(g.mayInvoke(S + html, cmd), `${html} braucht ${cmd}`);
    }
  }
}
assert.ok(n > 40, 'zu wenige Befehle gefunden: ' + n);
assert.ok(g.mayInvoke(S + 'blocked.html', 'protect.allow') && g.mayInvoke(S + 'insecure.html', 'protect.allowHttp'));
// Ein Klick = ein Fenster
let now = 1000; const q = new g.Gestures(() => now);
assert.equal(q.consume(1), false); q.touch(1);
assert.equal(q.consume(1), true); assert.equal(q.consume(1), false);
q.touch(1); now += 6000; assert.equal(q.consume(1), false); assert.equal(q.recent(1, 30000), true);
// Dateinamen
assert.equal(g.safeFileName('rechnung\u202Efdp.exe'), 'rechnungfdp.exe');
assert.equal(g.safeFileName('../../x.txt'), '.._.._x.txt');
assert.equal(g.safeFileName('CON.txt'), '_CON.txt');
assert.equal(g.safeFileName('a.exe. . '), 'a.exe');
assert.ok(g.safeFileName('x'.repeat(400) + '.pdf').endsWith('.pdf'));
assert.ok(g.isDangerousFile('Setup.EXE') && g.isDangerousFile('a.pdf.lnk') && !g.isDangerousFile('foto.png') && !g.isDangerousFile('ohne'));
// Sicherung
assert.equal(g.validSetting('accent', 'red;}', '#ff2b4e'), false);
assert.equal(g.validSetting('camera', 'immer', 'block'), false);
assert.equal(g.validSetting('ramLimit', { enabled: true, mb: 'x' }, { enabled: false, mb: 1 }), false);
assert.equal(g.validSetting('ramLimit', { enabled: true, mb: 2048 }, { enabled: false, mb: 1 }), true);
assert.equal(g.validSetting('shieldGames', [{}], []), false);
assert.equal(g.validSetting('adblock', 'ja', true), false);
// Lru
const l = new g.Lru(2); let made = 0; const mk = k => { made++; return k; };
l.get('a', mk); l.get('a', mk); l.get('b', mk); l.get('c', mk); l.get('a', mk); assert.equal(made, 4);
console.log('guard ok');
