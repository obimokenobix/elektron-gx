'use strict';
/* HyperSearch-Index – Suche im Index (BM25, Titel zählt am meisten) */

const STOP = new Set('der die das ein eine und oder ist im in mit von zu für auf den dem des the a an and or of to in on for is are with'.split(' '));

/** Suchanfrage → sichere FTS5-Abfrage (keine Sonderzeichen der Abfragesprache durchlassen) */
function ftsQuery(q, mode = 'and') {
  const words = (String(q || '').toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || []).slice(0, 12);
  const useful = words.filter(w => !STOP.has(w));
  const list = (useful.length ? useful : words).map(w => `"${w.replace(/"/g, '')}"`);
  if (!list.length) return null;
  list[list.length - 1] += '*'; // letztes Wort darf weitergehen: „minec“ → „minecraft“
  return list.join(mode === 'or' ? ' OR ' : ' ');
}

function makeSearch(db) {
  const stmt = db.prepare(`
    SELECT url, host, lang, title, description,
           snippet(docs, 6, '', '', ' … ', 24) AS snip,
           bm25(docs, 0, 0, 0, 0, 10.0, 3.0, 1.0) AS score
    FROM docs WHERE docs MATCH ? ORDER BY score LIMIT ? OFFSET ?`);
  const count = db.prepare('SELECT count(*) n FROM docs WHERE docs MATCH ?');
  return function search(q, { page = 1, size = 10, lang = '' } = {}) {
    const t0 = Date.now();
    page = Math.max(1, Math.min(10, Number(page) || 1));
    size = Math.max(1, Math.min(20, Number(size) || 10));
    for (const mode of ['and', 'or']) {
      const fq = ftsQuery(q, mode);
      if (!fq) return { query: q, total: 0, results: [], ms: 0 };
      let rows;
      try { rows = stmt.all(fq, size * 3, (page - 1) * size); } catch { return { query: q, total: 0, results: [], ms: Date.now() - t0 }; }
      if (!rows.length && mode === 'and') continue;
      // gleiche Sprache bevorzugen, höchstens 2 Treffer pro Webseite
      const perHost = {};
      const sorted = rows.sort((a, b) => (a.score - (lang && a.lang === lang ? 2 : 0)) - (b.score - (lang && b.lang === lang ? 2 : 0)));
      const results = [];
      for (const r of sorted) {
        if ((perHost[r.host] = (perHost[r.host] || 0) + 1) > 2) continue;
        results.push({ title: r.title, url: r.url, host: r.host, snippet: (r.description || r.snip || '').slice(0, 300) });
        if (results.length >= size) break;
      }
      let total = 0;
      try { total = count.get(fq).n; } catch {}
      return { query: q, total, results, ms: Date.now() - t0, mode };
    }
    return { query: q, total: 0, results: [], ms: Date.now() - t0 };
  };
}

module.exports = { makeSearch, ftsQuery };
