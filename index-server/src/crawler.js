'use strict';
/*
 * HyperSearch-Index – Crawler.
 * Besucht Webseiten höflich: hält sich an robots.txt, wartet pro Webseite mehrere Sekunden
 * zwischen zwei Abrufen, liest nur HTML und bleibt bei den erlaubten Domains aus config.json.
 */
const { parse } = require('./html');
const { parseRobots, allowed } = require('./robots');

const UA = 'HyperSearchBot/1.0 (+https://obimokenobix.github.io/elektron-gx/; Suchindex des Volt-Browsers)';
const DAY = 86400000;

// Host mit Port (z. B. „beispiel.at“ oder „127.0.0.1:8080“) – robots.txt und Wartezeit gelten pro Host
function hostOf(u) { try { return new URL(u).host.toLowerCase(); } catch { return ''; } }

function normalize(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    x.hostname = x.hostname.toLowerCase();
    // Tracking-Anhänge entfernen, Parameter sortieren
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|ref_src|mc_)/i.test(k)) x.searchParams.delete(k);
    x.searchParams.sort();
    if ((x.protocol === 'https:' && x.port === '443') || (x.protocol === 'http:' && x.port === '80')) x.port = '';
    return x.href;
  } catch { return null; }
}

class Crawler {
  constructor(db, config, opts = {}) {
    this.db = db;
    this.cfg = config;
    this.fetch = opts.fetch || globalThis.fetch;
    this.log = opts.log || ((...a) => console.log(new Date().toISOString(), ...a));
    this.running = false;
    this.active = new Set();
    this.stats = { fetched: 0, indexed: 0, errors: 0, skipped: 0 };
    this.q = {
      add: db.prepare('INSERT OR IGNORE INTO queue (url, host, depth, due) VALUES (?, ?, ?, ?)'),
      next: db.prepare(`SELECT q.url, q.host, q.depth, q.tries FROM queue q LEFT JOIN hosts h ON h.host = q.host
                        WHERE q.due <= ? AND (h.last_fetch IS NULL OR h.last_fetch <= ?) ORDER BY q.depth, q.due LIMIT 50`),
      del: db.prepare('DELETE FROM queue WHERE url = ?'),
      retry: db.prepare('UPDATE queue SET due = ?, tries = tries + 1 WHERE url = ?'),
      host: db.prepare('SELECT * FROM hosts WHERE host = ?'),
      hostSet: db.prepare('INSERT INTO hosts (host, robots, robots_at, last_fetch) VALUES (?, ?, ?, ?) ON CONFLICT(host) DO UPDATE SET robots = excluded.robots, robots_at = excluded.robots_at'),
      touch: db.prepare('INSERT INTO hosts (host, last_fetch) VALUES (?, ?) ON CONFLICT(host) DO UPDATE SET last_fetch = excluded.last_fetch'),
      page: db.prepare('SELECT * FROM pages WHERE url = ?'),
      pageSet: db.prepare('INSERT INTO pages (url, rowid_doc, fetched, status) VALUES (?, ?, ?, ?) ON CONFLICT(url) DO UPDATE SET rowid_doc = excluded.rowid_doc, fetched = excluded.fetched, status = excluded.status'),
      docDel: db.prepare('DELETE FROM docs WHERE rowid = ?'),
      docAdd: db.prepare('INSERT INTO docs (url, host, lang, fetched, title, description, body) VALUES (?, ?, ?, ?, ?, ?, ?)'),
      count: db.prepare('SELECT count(*) n FROM docs'),
      qcount: db.prepare('SELECT count(*) n FROM queue')
    };
  }

  /** Darf diese Domain gecrawlt werden? (Liste in config.json, Unterdomains inklusive) */
  inScope(host) {
    const list = this.cfg.allowedDomains || [];
    if (!list.length) return true;
    host = host.replace(/:\d+$/, '');
    return list.some(d => host === d || host.endsWith('.' + d));
  }

  enqueue(url, depth, due = Date.now()) {
    const n = normalize(url);
    if (!n) return false;
    const host = hostOf(n);
    if (!host || !this.inScope(host)) return false;
    if (/\.(jpe?g|png|gif|webp|svg|ico|pdf|zip|rar|7z|exe|msi|dmg|mp3|mp4|webm|mkv|avi|css|js|json|xml|woff2?|ttf)(\?|$)/i.test(n)) return false;
    if (n.length > 600) return false;
    const pg = this.q.page.get(n);
    if (pg && Date.now() - pg.fetched < (this.cfg.recrawlDays || 14) * DAY) return false;
    this.q.add.run(n, host, depth, due);
    return true;
  }

  seed() {
    let n = 0;
    for (const s of this.cfg.seeds || []) if (this.enqueue(s, 0)) n++;
    return n;
  }

  async robotsFor(host, proto) {
    const row = this.q.host.get(host);
    if (row && row.robots_at && Date.now() - row.robots_at < DAY) return row.robots ? JSON.parse(row.robots) : null;
    let robots = { rules: [], delay: null };
    try {
      const r = await this.get(`${proto}//${host}/robots.txt`, 512 * 1024);
      if (r.status >= 200 && r.status < 300) robots = parseRobots(r.text);
      else if (r.status >= 500) robots = { rules: [{ allow: false, path: '/' }], delay: null }; // Server-Problem: später nochmal
    } catch { robots = { rules: [{ allow: false, path: '/' }], delay: null }; }
    this.q.hostSet.run(host, JSON.stringify(robots), Date.now(), row ? row.last_fetch : 0);
    return robots;
  }

  async get(url, maxBytes) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.cfg.timeoutMs || 15000);
    try {
      const res = await this.fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1', 'accept-language': 'de,en;q=0.8' }, redirect: 'follow', signal: ctrl.signal });
      const type = (res.headers.get('content-type') || '').toLowerCase();
      let text = '';
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        const chunks = [];
        let size = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > maxBytes) { try { await reader.cancel(); } catch {} break; }
          chunks.push(value);
        }
        text = Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
      } else text = await res.text();
      return { status: res.status, type, text, url: res.url || url };
    } finally { clearTimeout(t); }
  }

  async visit(item) {
    const { url, host, depth } = item;
    const proto = url.startsWith('http:') ? 'http:' : 'https:';
    const robots = await this.robotsFor(host, proto);
    if (!allowed(robots, url)) { this.q.del.run(url); this.stats.skipped++; return; }
    const delay = Math.max((this.cfg.hostDelaySec || 5), (robots && robots.delay) || 0) * 1000;
    this.q.touch.run(host, Date.now() + delay - (this.cfg.hostDelaySec || 5) * 1000);
    let r;
    try {
      r = await this.get(url, (this.cfg.maxPageKB || 2048) * 1024);
    } catch (e) {
      this.stats.errors++;
      if ((item.tries || 0) >= 2) this.q.del.run(url); else this.q.retry.run(Date.now() + 3600000, url);
      return;
    }
    this.stats.fetched++;
    this.q.del.run(url);
    const now = Date.now();
    if (r.status !== 200 || !/html/.test(r.type)) { this.q.pageSet.run(url, null, now, r.status); return; }
    const finalUrl = normalize(r.url) || url;
    const doc = parse(r.text, finalUrl);
    // Links weiterverfolgen
    if (!doc.nofollow && depth < (this.cfg.maxDepth || 4)) {
      for (const l of doc.links) this.enqueue(l, depth + 1);
    }
    const canon = doc.canonical && hostOf(doc.canonical) === hostOf(finalUrl) ? normalize(doc.canonical) : finalUrl;
    if (doc.noindex || !doc.title || doc.body.length < 120) { this.q.pageSet.run(url, null, now, r.status); return; }
    if (this.cfg.languages && this.cfg.languages.length && doc.lang && !this.cfg.languages.includes(doc.lang)) { this.q.pageSet.run(url, null, now, r.status); return; }
    const old = this.q.page.get(canon);
    if (old && old.rowid_doc) this.q.docDel.run(old.rowid_doc);
    const info = this.q.docAdd.run(canon, hostOf(canon), doc.lang || '', now, doc.title, doc.description, doc.body);
    this.q.pageSet.run(canon, Number(info.lastInsertRowid), now, r.status);
    if (canon !== url) this.q.pageSet.run(url, null, now, r.status);
    this.stats.indexed++;
  }

  status() {
    return { ...this.stats, documents: this.q.count.get().n, queued: this.q.qcount.get().n, active: this.active.size, running: this.running };
  }

  async run({ maxPages = this.cfg.maxPages || 200000, concurrency = this.cfg.concurrency || 4, stopWhenEmpty = false } = {}) {
    this.running = true;
    const delayMs = (this.cfg.hostDelaySec || 5) * 1000;
    let idle = 0;
    while (this.running) {
      if (this.q.count.get().n >= maxPages) { this.log('Maximale Seitenzahl erreicht:', maxPages); break; }
      if (this.active.size >= concurrency) { await new Promise(r => setTimeout(r, 50)); continue; }
      const now = Date.now();
      const busy = new Set([...this.active].map(a => a.host));
      const item = this.q.next.all(now, now - delayMs).find(i => !busy.has(i.host));
      if (!item) {
        if (!this.active.size) {
          idle++;
          if (stopWhenEmpty && idle > 20) break;
        }
        await new Promise(r => setTimeout(r, 200));
        continue;
      }
      idle = 0;
      this.q.touch.run(item.host, now);
      const job = { host: item.host };
      this.active.add(job);
      this.visit(item).catch(e => { this.stats.errors++; this.log('Fehler', item.url, e.message); })
        .finally(() => this.active.delete(job));
      if (this.stats.fetched && this.stats.fetched % 100 === 0) this.log('Stand:', JSON.stringify(this.status()));
    }
    while (this.active.size) await new Promise(r => setTimeout(r, 50));
    this.running = false;
  }

  stop() { this.running = false; }
}

module.exports = { Crawler, normalize, UA };
