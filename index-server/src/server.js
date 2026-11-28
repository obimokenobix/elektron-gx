'use strict';
/*
 * HyperSearch-Index – Server.
 * Startet die Such-Schnittstelle (GET /search?q=…) und den Crawler im Hintergrund.
 *   node --no-warnings src/server.js
 * Einstellungen: config.json (Domains, Startseiten, Grenzen) und Umgebungsvariablen PORT, DATA_DIR.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { open } = require('./db');
const { Crawler } = require('./crawler');
const { makeSearch } = require('./search');

const ROOT = path.join(__dirname, '..');
const cfgFile = process.env.CONFIG || path.join(ROOT, 'config.json');
const config = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || config.port || 8080);

const db = open(path.join(DATA, 'index.db'));
const search = makeSearch(db);
const crawler = new Crawler(db, config);

// ---------------------------------------------------------------- einfacher Schutz vor Überlastung
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const h = hits.get(ip) || { n: 0, t: now };
  if (now - h.t > 10000) { h.n = 0; h.t = now; }
  h.n++;
  hits.set(ip, h);
  if (hits.size > 50000) hits.clear();
  return h.n > (config.rateLimitPer10s || 40);
}
const cache = new Map();

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'content-type': type,
    'cache-control': code === 200 ? 'public, max-age=300' : 'no-store',
    'access-control-allow-origin': '*',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  let u;
  try { u = new URL(req.url, 'http://x'); } catch { return send(res, 400, { error: 'Ungültige Anfrage' }); }
  if (req.method !== 'GET') return send(res, 405, { error: 'Nur GET' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (u.pathname === '/search') {
    if (limited(ip)) return send(res, 429, { error: 'Zu viele Anfragen' });
    const q = (u.searchParams.get('q') || '').slice(0, 200);
    const key = JSON.stringify([q, u.searchParams.get('page'), u.searchParams.get('lang')]);
    if (cache.has(key)) return send(res, 200, cache.get(key));
    const r = search(q, { page: u.searchParams.get('page'), lang: (u.searchParams.get('lang') || '').slice(0, 5) });
    cache.set(key, r);
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    // Suchanfragen werden nicht gespeichert und nicht protokolliert
    return send(res, 200, r);
  }
  if (u.pathname === '/stats') return send(res, 200, { ...crawler.status(), name: 'HyperSearch-Index', version: 1 });
  if (u.pathname === '/' || u.pathname === '/index.html') {
    const s = crawler.status();
    return send(res, 200, `<!doctype html><meta charset="utf-8"><title>HyperSearch-Index</title>
<body style="font:16px system-ui;background:#0b0b0f;color:#eee;max-width:640px;margin:60px auto;padding:0 20px">
<h1>⚡ HyperSearch-Index</h1><p>Suchindex für den Volt-Browser.</p>
<p><b>${s.documents.toLocaleString('de-AT')}</b> Seiten im Index · ${s.queued.toLocaleString('de-AT')} in der Warteschlange</p>
<form action="/search"><input name="q" placeholder="Test-Suche" style="padding:8px;width:70%"> <button>Suchen</button></form>
<p style="color:#999;font-size:13px">Suchanfragen werden nicht gespeichert. Der HyperSearchBot hält sich an robots.txt.</p></body>`, 'text/html; charset=utf-8');
  }
  return send(res, 404, { error: 'Nicht gefunden' });
});

server.listen(PORT, () => {
  console.log(`HyperSearch-Index läuft auf Port ${PORT} – Daten in ${DATA}`);
  if (process.env.NO_CRAWL !== '1') {
    const added = crawler.seed();
    console.log(`Crawler startet (${added} Startseiten neu in der Warteschlange)`);
    crawler.run().catch(e => console.error('Crawler beendet:', e));
  }
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { crawler.stop(); server.close(); setTimeout(() => process.exit(0), 3000); });

module.exports = { server, crawler, search };
