'use strict';
/* HTML einer Seite in Titel, Beschreibung, Text, Sprache und Links zerlegen – ohne Zusatzpakete */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
  bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
  eacute: 'é', egrave: 'è', agrave: 'à', copy: '©', reg: '®', trade: '™', middot: '·', euro: '€' };

function decode(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    }
    return ENT[e] !== undefined ? ENT[e] : m;
  });
}

const clean = (s) => decode(s).replace(/\s+/g, ' ').trim();

function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? '') : null;
}

function meta(html, key) {
  const re = /<meta\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const t = m[0];
    const n = (attr(t, 'name') || attr(t, 'property') || '').toLowerCase();
    if (n === key) return attr(t, 'content');
  }
  return null;
}

/**
 * Zerlegt eine Seite.
 * Ergebnis: { title, description, body, lang, links: [abs. URL], noindex, nofollow, canonical }
 */
function parse(html, baseUrl) {
  html = String(html || '').slice(0, 3 * 1024 * 1024);
  const robots = (meta(html, 'robots') || '').toLowerCase();
  const title = clean((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || meta(html, 'og:title') || '');
  const description = clean(meta(html, 'description') || meta(html, 'og:description') || '');
  const lang = ((/<html\b[^>]*\blang\s*=\s*["']?([a-zA-Z-]{2,10})/i.exec(html) || [])[1] || '').toLowerCase().split('-')[0];
  let canonical = null;
  const cm = /<link\b[^>]*rel\s*=\s*["']?canonical["']?[^>]*>/i.exec(html);
  if (cm) { const h = attr(cm[0], 'href'); try { canonical = new URL(h, baseUrl).href; } catch {} }

  // Links einsammeln
  let base = baseUrl;
  const bm = /<base\b[^>]*>/i.exec(html);
  if (bm) { try { base = new URL(attr(bm[0], 'href') || '', baseUrl).href; } catch {} }
  const links = new Set();
  const lre = /<a\b[^>]*>/gi;
  let m;
  while ((m = lre.exec(html)) && links.size < 400) {
    const t = m[0];
    if (/\brel\s*=\s*["'][^"']*nofollow/i.test(t)) continue;
    const href = attr(t, 'href');
    if (!href || /^(javascript|mailto|tel|data):/i.test(href) || href.startsWith('#')) continue;
    try {
      const u = new URL(href, base);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = '';
      links.add(u.href);
    } catch {}
  }

  // Lesbarer Text: Skripte, Menüs und Fußzeilen weg, Tags raus
  let body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|nav|footer|header|aside|form|select|button)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  body = decode(body).replace(/[ \t\f\v\r]+/g, ' ').replace(/\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim();

  return {
    title: title.slice(0, 300), description: description.slice(0, 600), body: body.slice(0, 30000), lang, links: [...links],
    noindex: /noindex|none/.test(robots), nofollow: /nofollow|none/.test(robots), canonical
  };
}

module.exports = { parse, decode };
