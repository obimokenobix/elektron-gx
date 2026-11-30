'use strict';
// node test/sync.test.js – Volt Sync: Verschlüsselung und Zusammenführen
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const s = require('../sync.js');

const enc = s.encrypt({ hallo: 'welt' }, 'geheim123');
assert.ok(!enc.includes('welt'));
assert.deepStrictEqual(s.decrypt(enc, 'geheim123'), { hallo: 'welt' });
assert.throws(() => s.decrypt(enc, 'falsch'), /Falsches Sync-Passwort/);
// manipulierte Datei fällt auf
const bad = JSON.parse(enc); bad.data = Buffer.from('xxxx').toString('base64');
assert.throws(() => s.decrypt(JSON.stringify(bad), 'geheim123'));

const now = Date.now();
const pcA = { bookmarks: [{ url: 'https://a.at/', title: 'A', added: now - 5000 }, { url: 'https://alt.at/', title: 'alt', added: now - 90000 }],
  removedBookmarks: [], passwords: [{ origin: 'https://x.com', username: 'j', password: 'alt', changed: now - 10000 }],
  tabs: { 'PC-A': { at: now, list: [{ url: 'https://tab-a.at/' }] } } };
const pcB = { bookmarks: [{ url: 'https://b.at/', title: 'B', added: now }], removedBookmarks: [{ url: 'https://alt.at/', at: now - 1000 }],
  passwords: [{ origin: 'https://x.com', username: 'j', password: 'neu', changed: now - 100 }, { origin: 'https://y.com', username: 'k', deleted: true, changed: now }],
  tabs: { 'PC-B': { at: now, list: [{ url: 'https://tab-b.at/' }] }, 'Alt-PC': { at: now - 40 * 864e5, list: [] } } };
const m = s.merge(pcA, pcB);
assert.deepStrictEqual(m.bookmarks.map(b => b.url).sort(), ['https://a.at/', 'https://b.at/']); // gelöschtes ist weg
assert.strictEqual(m.passwords.find(p => p.origin === 'https://x.com').password, 'neu');       // neuestes gewinnt
assert.ok(m.passwords.find(p => p.origin === 'https://y.com').deleted);
assert.deepStrictEqual(Object.keys(m.tabs).sort(), ['PC-A', 'PC-B']);                           // alte Geräte verworfen

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-'));
assert.strictEqual(s.read(dir, 'pw12345678'), null);
s.write(dir, 'pw12345678', m);
assert.strictEqual(s.read(dir, 'pw12345678').bookmarks.length, 2);
console.log('sync ok');
