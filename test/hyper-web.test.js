'use strict';
// node test/hyper-web.test.js – prüft das Auslesen der Web-Treffer und die offizielle Webseite
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const h = require('../hyper.js');
const fx = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

// DuckDuckGo HTML: Werbung weg, Umleitung aufgelöst, Sonderzeichen dekodiert, javascript: verworfen
const a = h.parseDdg(fx('ddg-html-xiaomi.html'));
assert.strictEqual(a.blocked, false);
assert.deepStrictEqual(a.results.map(r => r.url), ['https://www.mi.com/at/', 'https://de.wikipedia.org/wiki/Xiaomi', 'https://www.computerbase.de/thema/xiaomi/']);
assert.strictEqual(a.results[0].title, 'Xiaomi Österreich | Offizielle Seite');
assert.strictEqual(a.results[0].snippet, 'Entdecke Smartphones, Tablets & mehr von Xiaomi – direkt beim Hersteller.');
assert.strictEqual(a.results[2].title, 'Xiaomi: News & Tests – ComputerBase');
assert.strictEqual(a.results[0].host, 'mi.com');

// DuckDuckGo Lite
const b = h.parseDdg(fx('ddg-lite-ticket.html'));
assert.deepStrictEqual(b.results.map(r => r.host), ['oebb.at', 'oeticket.com']);
assert.strictEqual(b.results[0].snippet, 'Zugtickets online buchen – schnell & einfach.');

// Bot-Prüfung erkannt
assert.strictEqual(h.parseDdg('<html>Unfortunately, bots use DuckDuckGo too. <form id="challenge-form"></form></html>').blocked, true);

// Wikidata (echte Antwort für Xiaomi, gekürzt): offizielle Webseite
const off = h.officialFromWikidata(JSON.parse(fx('wikidata-xiaomi.json')));
assert.ok(/^https:\/\/(www\.)?(mi|xiaomi)\.com\//.test(off), off);

// Titel passt zur Suche?
assert.ok(h.titleMatches('xiaomi', 'Xiaomi'));
assert.ok(h.titleMatches('Xiaomi', 'Xiaomi (Unternehmen)'));
assert.ok(h.titleMatches('xiaomi handy', 'Xiaomi'));
assert.ok(h.titleMatches('Österreichische Bundesbahnen', 'Österreichische Bundesbahnen'));
assert.ok(!h.titleMatches('ticket buchen', 'Fahrkarte'));
assert.ok(!h.titleMatches('wie baue ich ein haus aus holz', 'Holz'));

// Region
assert.strictEqual(h.ddgRegion('de-AT'), 'at-de');
assert.strictEqual(h.ddgRegion('de'), 'de-de');
assert.strictEqual(h.ddgRegion('xyz'), 'wt-wt');

// Zusammenführen: offizielle Seite zuerst, Wikipedia raus, max. 2 pro Seite, keine Doppelten
const m = h.mergeWeb({ title: 'Xiaomi', url: 'https://www.mi.com/', host: 'mi.com' }, [
  ...a.results,
  { title: 'mi 2', url: 'https://www.mi.com/at/phones', host: 'mi.com', snippet: '' },
  { title: 'mi 3', url: 'https://www.mi.com/at/tablets', host: 'mi.com', snippet: '' },
  { title: 'mi doppelt', url: 'https://mi.com/', host: 'mi.com', snippet: '' }
]);
assert.deepStrictEqual(m.map(r => r.url), ['https://www.mi.com/', 'https://www.mi.com/at/', 'https://www.computerbase.de/thema/xiaomi/']);
assert.strictEqual(m[0].official, true);

console.log('hyper-web: alle Tests ok');
