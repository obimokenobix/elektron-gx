'use strict';
/*
 * Volt für Android – HyperSearch X ohne Hauptprozess.
 * Ersetzt window.elektron.invoke() der PC-Version (main.js: hyperInfo, hyperWiki, hyperSummary, hyperLive).
 * Die Daten holt die App selbst (AssetServer.kt), weil die Seite wegen CORS nicht direkt darf:
 *   /api/info                  Einstellungen (Übersicht an/aus)
 *   /api/json?u=…              Wikipedia und Wikidata (nur diese Adressen)
 *   /api/ddg?q=…&kl=…&lite=…   DuckDuckGo-Ergebnisseite
 * Jede Anfrage braucht den Schlüssel aus <meta name="volt-token">, den nur diese Seite lesen kann.
 * Diese Datei wird vor hyper.js geladen und stellt dafür „module.exports“ bereit.
 */
window.module = { exports: {} };
(() => {
  const TOKEN = (document.querySelector('meta[name="volt-token"]') || {}).content || '';
  const H = () => window.module.exports; // hyper.js – gleiche Bausteine wie am PC
  const LOCALE = () => navigator.language || 'de-AT';

  async function api(path, params = {}) {
    const u = new URL('/api/' + path, location.origin);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set('t', TOKEN);
    const r = await fetch(u, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  }

  let base = null;
  const settings = () => base || (base = api('info').then(r => r.json()).catch(() => ({ overview: 'web' })));
  // Akzentfarbe aus GX Control
  settings().then(s => { if (/^#[0-9a-f]{6}$/i.test(s.accent || '')) document.documentElement.style.setProperty('--accent', s.accent); });

  const cache = new Map();
  function getJson(url) {
    if (cache.has(url)) return cache.get(url);
    const p = api('json', { u: url }).then(r => r.json());
    cache.set(url, p);
    p.catch(() => cache.delete(url));
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return p;
  }

  const ENGINES = [
    { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
    { id: 'brave', name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
    { id: 'startpage', name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=' },
    { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=' }
  ];
  function savedWeb() { try { return localStorage.getItem('hyperWeb') || 'duckduckgo'; } catch { return 'duckduckgo'; } }

  async function info() {
    const s = await settings();
    const h = H();
    const lang = h.wikiLang(LOCALE());
    return {
      lang, overview: s.overview === 'off' ? 'off' : 'web', index: false, web: savedWeb(), engines: ENGINES,
      extra: [['yt', 'YouTube'], ['map', 'Karte'], ['gh', 'GitHub'], ['st', 'Steam']].map(([k, n]) => ({ id: k, name: n, url: h.BANGS[k].url })),
      bangs: Object.fromEntries(Object.entries(h.BANGS).map(([k, b]) => [k, typeof b.url === 'function' ? b.url(lang) : b.url]))
    };
  }

  const strip = (x) => String(x || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

  async function wiki(q) {
    if (!q.trim()) return { total: 0, hits: [] };
    const lang = H().wikiLang(LOCALE());
    const d = await getJson(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=10&srprop=snippet&utf8=1&format=json`);
    return {
      lang,
      total: (d.query && d.query.searchinfo && d.query.searchinfo.totalhits) || 0,
      hits: ((d.query && d.query.search) || []).map(x => ({
        title: String(x.title), snippet: strip(x.snippet),
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(x.title).replace(/ /g, '_'))}`
      }))
    };
  }

  async function summary(title) {
    if (!title.trim()) return null;
    const lang = H().wikiLang(LOCALE());
    const s = await getJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
    if (!s || !s.extract || s.type === 'disambiguation') return null;
    const img = s.thumbnail && /^https:\/\/upload\.wikimedia\.org\//.test(s.thumbnail.source) ? s.thumbnail.source : null;
    return { title: String(s.title || title), description: String(s.description || ''), extract: String(s.extract), image: img,
      url: (s.content_urls && s.content_urls.desktop && s.content_urls.desktop.page) || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}` };
  }

  async function officialSite(q) {
    const h = H();
    const lang = h.wikiLang(LOCALE());
    const w = await wiki(q);
    const top = w && w.hits && w.hits[0];
    if (!top || !h.titleMatches(q, top.title)) return null;
    const d = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&sites=${lang}wiki&titles=${encodeURIComponent(top.title)}&props=claims&format=json`);
    const url = h.officialFromWikidata(d);
    return url ? { title: top.title, url, host: h.hostOf(url), snippet: '' } : null;
  }

  const ddg = async (q, kl, lite) => (await api('ddg', { q, kl, lite: lite ? 1 : 0 })).text();

  const liveCache = new Map();
  async function live(q) {
    q = q.trim();
    const h = H();
    if (!q || h.calc(q) !== null) return null;
    const kl = h.ddgRegion(LOCALE());
    const key = q.toLowerCase() + '|' + kl;
    const hit = liveCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.data;
    const [official, web] = await Promise.all([
      officialSite(q).catch(() => null),
      (async () => {
        let r = { blocked: false, results: [] };
        try { r = h.parseDdg(await ddg(q, kl, false)); } catch { r.error = true; }
        if (!r.results.length) {
          try { const r2 = h.parseDdg(await ddg(q, kl, true)); if (r2.results.length) return r2; r.blocked = r.blocked || r2.blocked; } catch {}
        }
        return r;
      })()
    ]);
    const data = { official: !!official, results: h.mergeWeb(official, web.results), blocked: !!web.blocked, error: !!web.error };
    if (web.results.length) {
      liveCache.set(key, { at: Date.now(), data });
      if (liveCache.size > 100) liveCache.delete(liveCache.keys().next().value);
    }
    return data;
  }

  window.elektron = {
    async invoke(cmd, ...args) {
      const s = (i) => String(args[i] || '');
      switch (cmd) {
        case 'hyper.info': return info();
        case 'hyper.wiki': return wiki(s(0).slice(0, 300));
        case 'hyper.summary': return summary(s(0).slice(0, 300));
        case 'hyper.live': return live(s(0).slice(0, 300));
        case 'hyper.web': return null; // eigener Suchindex: nur am PC
        case 'hyper.setWeb':
          if (ENGINES.some(e => e.id === args[0])) { try { localStorage.setItem('hyperWeb', args[0]); } catch {} }
          return info();
        default: throw new Error('Nicht verfügbar: ' + cmd);
      }
    }
  };
})();
