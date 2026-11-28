'use strict';
/* Test mit einer kleinen Test-Webseite auf dem eigenen PC (kein Internet nötig) */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { open } = require('../src/db');
const { Crawler } = require('../src/crawler');
const { makeSearch } = require('../src/search');
const { parse } = require('../src/html');
const { parseRobots, allowed } = require('../src/robots');

const pages = {
  '/robots.txt': 'User-agent: *\nDisallow: /privat\n',
  '/': '<html lang="de"><head><title>Gaming-Testseite</title><meta name="description" content="Startseite mit Spielen"></head><body><nav>Menü Menü</nav><p>Willkommen bei den Tests für Spiele und Mods.</p><a href="/minecraft">Minecraft</a> <a href="/raketen?utm_source=x">Raketen</a> <a href="/privat/geheim">Geheim</a> <a href="/noindex">Nicht</a> <a href="https://fremd.example/x">Fremd</a></body></html>',
  '/minecraft': '<html lang="de"><head><title>Minecraft – Blöcke bauen</title><meta name="description" content="Alles über Minecraft: Blöcke, Höhlen und Redstone."></head><body><article><h1>Minecraft</h1><p>Minecraft ist ein Open-World-Spiel, in dem man aus Blöcken baut, Höhlen erkundet und mit Redstone Schaltungen bastelt. Es wurde von Mojang entwickelt und ist eines der meistverkauften Spiele.</p></article><a href="/minecraft/redstone">Redstone</a></body></html>',
  '/minecraft/redstone': '<html lang="de"><head><title>Redstone in Minecraft</title></head><body><p>Redstone ist das Strom-System von Minecraft. Damit baut man Türen, Fallen und sogar Computer aus Blöcken. Diese Seite erklärt Kolben, Verstärker und Komparatoren ausführlich.</p></body></html>',
  '/raketen': '<html lang="de"><head><title>Kerbal Space Program – Raketen bauen</title></head><body><p>In Kerbal Space Program baut man eigene Raketen und fliegt zum Mun. Das Spiel erklärt Raketentechnik spielerisch mit Stufen, Treibstoff und Umlaufbahnen &amp; Manövern.</p></body></html>',
  '/privat/geheim': '<html><head><title>Geheim</title></head><body><p>Diese Seite darf laut robots.txt nicht gecrawlt werden, sie enthält das Wort Geheimnis sehr oft und lange genug für den Index.</p></body></html>',
  '/noindex': '<html><head><title>Nicht indexieren</title><meta name="robots" content="noindex"></head><body><p>Diese Seite will nicht im Index landen, obwohl sie lang genug ist und ganz viele Wörter enthält, zum Beispiel Minecraft.</p></body></html>'
};
const seen = [];

(async () => {
  // Einzelteile
  const r = parseRobots('User-agent: *\nDisallow: /a\nAllow: /a/ok\n\nUser-agent: HyperSearchBot\nDisallow: /nurbot\n');
  assert.ok(!allowed(r, 'https://x.at/nurbot/1') && allowed(r, 'https://x.at/a'), 'eigene Gruppe gewinnt');
  const r2 = parseRobots('User-agent: *\nDisallow: /a\nAllow: /a/ok\n');
  assert.ok(!allowed(r2, 'https://x.at/a/b') && allowed(r2, 'https://x.at/a/ok/c'), 'längste Regel gewinnt');
  assert.ok(allowed(parseRobots('User-agent: *\nDisallow:\n'), 'https://x.at/egal'), 'leeres Disallow');
  const p = parse(pages['/minecraft'], 'http://t/minecraft');
  assert.strictEqual(p.title, 'Minecraft – Blöcke bauen');
  assert.strictEqual(p.lang, 'de');
  assert.ok(p.links.includes('http://t/minecraft/redstone'));

  // Test-Webseite starten
  const srv = http.createServer((req, res) => {
    seen.push(req.url);
    const body = pages[req.url.split('?')[0]];
    if (!body) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': req.url === '/robots.txt' ? 'text/plain' : 'text/html; charset=utf-8' });
    res.end(body);
  }).listen(0);
  await new Promise(r => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hsx-'));
  const db = open(path.join(dir, 'index.db'));
  const crawler = new Crawler(db, { allowedDomains: ['127.0.0.1'], seeds: [base + '/'], hostDelaySec: 0.05, maxDepth: 3, concurrency: 2, languages: ['de', 'en'] }, { log: () => {} });
  crawler.seed();
  await crawler.run({ stopWhenEmpty: true });
  srv.close();
  const st = crawler.status();
  console.log('Status', st);
  assert.ok(!seen.some(u => u.startsWith('/privat')), 'robots.txt beachtet');
  assert.ok(!seen.some(u => u.includes('utm_source')), 'Tracking-Anhang entfernt');

  const search = makeSearch(db);
  const s1 = search('minecraft redstone');
  console.log('Suche „minecraft redstone“:', s1.results.map(x => x.title));
  assert.strictEqual(s1.results[0].title, 'Redstone in Minecraft');
  const s2 = search('Blocke');               // ohne Umlaut
  assert.ok(s2.results.some(x => x.title.startsWith('Minecraft')), 'Umlaute egal');
  const s3 = search('raket');                 // Wortanfang
  assert.ok(s3.results[0].title.startsWith('Kerbal'), 'Wortanfang');
  assert.ok(s3.results[0].snippet.length > 20);
  const s4 = search('Nicht indexieren');
  assert.ok(!s4.results.some(x => x.title === 'Nicht indexieren'), 'noindex beachtet');
  const s5 = search('minecraft kerbal');      // UND findet nichts → ODER
  assert.ok(s5.results.length >= 2 && s5.mode === 'or');
  const s6 = search('"; DROP TABLE docs; --');
  assert.ok(Array.isArray(s6.results), 'Sonderzeichen sicher');
  console.log('Alle Tests bestanden ✓');
})().catch(e => { console.error('TEST FEHLGESCHLAGEN:', e.message); process.exit(1); });
