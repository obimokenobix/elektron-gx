'use strict';
/*
 * HyperSearch X – Bausteine für die Adressleiste und die Suchseite (start/search.html):
 *  • Rechner: „(12+8)*3“, „2^10“, „20 % * 50“ werden sofort ausgerechnet
 *  • Abkürzungen (Bangs): „!yt minecraft“ sucht direkt auf YouTube
 *  • Wikipedia-Sprache passend zur Browser-Sprache
 *  • Web-Treffer: Ergebnisseite von DuckDuckGo auslesen, offizielle Webseite aus Wikidata
 */

const BANGS = {
  yt: { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=' },
  w: { name: 'Wikipedia', url: (lang) => `https://${lang}.wikipedia.org/w/index.php?search=` },
  gh: { name: 'GitHub', url: 'https://github.com/search?q=' },
  map: { name: 'Karte', url: 'https://www.openstreetmap.org/search?query=' },
  d: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  b: { name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
  sp: { name: 'Startpage', url: 'https://www.startpage.com/sp/search?query=' },
  g: { name: 'Google', url: 'https://www.google.com/search?q=' },
  r: { name: 'Reddit', url: 'https://www.reddit.com/search/?q=' },
  tw: { name: 'Twitch', url: 'https://www.twitch.tv/search?term=' },
  st: { name: 'Steam', url: 'https://store.steampowered.com/search/?term=' }
};

/** „!yt minecraft“ → Such-Adresse, sonst null */
function bang(text, lang = 'de') {
  const m = String(text || '').match(/(^|\s)!([a-z]+)(?=\s|$)/i);
  if (!m) return null;
  const b = BANGS[m[2].toLowerCase()];
  if (!b) return null;
  const q = (String(text).slice(0, m.index) + ' ' + String(text).slice(m.index + m[0].length)).trim();
  const base = typeof b.url === 'function' ? b.url(lang) : b.url;
  if (!q) { try { return new URL(base).origin + '/'; } catch { return null; } }
  return base + encodeURIComponent(q);
}

/** Sicherer Rechner (ohne eval) – nur Ziffern, + - * / ( ) % ^ und Komma/Punkt; sonst null */
function calc(text) {
  let s = String(text || '').replace(/\s+/g, '').replace(/,/g, '.').replace(/[x×]/g, '*').replace(/÷/g, '/').replace(/=$/, '');
  if (s.length > 120) return null;
  if (!/^[\d.+\-*/()%^]+$/.test(s) || !/\d/.test(s) || !/[+\-*/%^]/.test(s.replace(/^-/, ''))) return null;
  if (/^\d{1,4}[-./]\d{1,2}[-./]\d{1,4}$/.test(s)) return null; // Datum, keine Rechnung
  if ((s.match(/\(/g) || []).length > 20) return null;
  try {
    const v = evalMath(s);
    if (typeof v !== 'number' || !isFinite(v)) return null;
    return Number(v.toPrecision(12));
  } catch { return null; }
}

// Kleiner Rechen-Parser (ohne eval): + - * / ^ %, Klammern, Vorzeichen
function evalMath(src) {
  let i = 0;
  const peek = () => src[i];
  const num = () => {
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(src.slice(i));
    if (!m) throw new Error('Zahl erwartet');
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === '%') { i++; v /= 100; }
    return v;
  };
  const atom = () => {
    if (peek() === '-') { i++; return -atom(); }
    if (peek() === '+') { i++; return atom(); }
    if (peek() === '(') { i++; const v = sum(); if (peek() !== ')') throw new Error(') erwartet'); i++; return v; }
    return num();
  };
  const pow = () => { const b = atom(); if (peek() === '^') { i++; return Math.pow(b, pow()); } return b; };
  const prod = () => {
    let v = pow();
    while (peek() === '*' || peek() === '/') { const op = src[i++]; const r = pow(); v = op === '*' ? v * r : v / r; }
    return v;
  };
  const sum = () => {
    let v = prod();
    while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = prod(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  const v = sum();
  if (i !== src.length) throw new Error('unerwartetes Zeichen');
  return v;
}

/** Wikipedia-Sprachcode passend zur Oberflächensprache */
function wikiLang(code) {
  const base = String(code || 'de').toLowerCase().split('-')[0];
  return ({ nb: 'no', fil: 'tl', 'zh': 'zh' })[base] || base || 'de';
}

// ------------------------------------------------------------------ Web-Treffer (DuckDuckGo HTML/Lite) + offizielle Webseite (Wikidata)
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  // DuckDuckGo schreibt Satzzeichen manchmal als benannte Zeichen („&comma;“, „&period;“)
  comma: ',', period: '.', colon: ':', semi: ';', excl: '!', quest: '?', lpar: '(', rpar: ')', sol: '/', hyphen: '-',
  ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  euro: '€', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•' };
function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}
const stripTags = (s) => decodeEntities(String(s || '').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

function httpUrl(t) {
  try { const u = new URL(t); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; }
}
/** Link aus der DuckDuckGo-Seite → echte Ziel-Adresse (Umleitung //duckduckgo.com/l/?uddg=… auflösen, Werbung/Interne weg) */
function ddgTarget(href) {
  let h = decodeEntities(href).trim();
  if (h.startsWith('//')) h = 'https:' + h;
  let u;
  try { u = new URL(h, 'https://duckduckgo.com/'); } catch { return null; }
  if (/(^|\.)duckduckgo\.com$/i.test(u.hostname)) {
    if (u.pathname === '/l/' || u.pathname === '/l') { const t = u.searchParams.get('uddg'); return t ? httpUrl(t) : null; }
    return null; // y.js (Werbung) und andere interne Seiten
  }
  return httpUrl(u.href);
}
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };

/** Ergebnisseite von html.duckduckgo.com oder lite.duckduckgo.com → { blocked, results:[{title,url,host,snippet}] } */
function parseDdg(html) {
  const s = String(html || '');
  const linkRe = /<a\b([^>]*\bclass=(["'])[^"']*\b(?:result__a|result-link)\b[^"']*\2[^>]*)>([\s\S]*?)<\/a>/gi;
  const marks = [];
  let m;
  while ((m = linkRe.exec(s))) marks.push({ start: m.index, end: linkRe.lastIndex, attrs: m[1], title: m[3] });
  const results = [];
  for (let i = 0; i < marks.length; i++) {
    const k = marks[i];
    const before = s.slice(i ? marks[i - 1].end : 0, k.start);
    const after = s.slice(k.end, i + 1 < marks.length ? marks[i + 1].start : s.length);
    // Werbung: der Block dieses Treffers beginnt mit class="… result--ad …" (Lite: Zeile „result-sponsored“)
    if (/\bresult--ad\b|\bresult-sponsored\b/i.test(before)) continue;
    const hm = k.attrs.match(/\bhref=(["'])([^"']*)\1/i);
    const url = hm && ddgTarget(hm[2]);
    if (!url) continue;
    const sm = after.match(/\bclass=(["'])[^"']*\b(?:result__snippet|result-snippet)\b[^"']*\1[^>]*>([\s\S]*?)<\/(?:a|td|div|span)>/i);
    const title = stripTags(k.title).slice(0, 200);
    if (!title) continue;
    results.push({ title, url, host: hostOf(url), snippet: sm ? stripTags(sm[2]).slice(0, 320) : '' });
  }
  const blocked = !results.length && /anomaly-modal|challenge-form|bots use DuckDuckGo|captcha/i.test(s);
  return { blocked, results };
}

/** Wikidata-Antwort (wbgetentities) → offizielle Webseite (P856), bevorzugter Rang zuerst */
function officialFromWikidata(d) {
  const ent = d && d.entities && Object.values(d.entities).find(e => e && e.claims);
  const claims = ent && Array.isArray(ent.claims.P856) ? ent.claims.P856 : [];
  const rank = { preferred: 0, normal: 1, deprecated: 9 };
  const sorted = claims.filter(c => c.rank !== 'deprecated').sort((a, b) => (rank[a.rank] ?? 5) - (rank[b.rank] ?? 5));
  for (const c of sorted) {
    const v = c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value;
    const url = typeof v === 'string' && httpUrl(v);
    if (url) return url.replace(/^http:\/\//, 'https://');
  }
  return null;
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Passt der Wikipedia-Titel zur Suche? („xiaomi“ → „Xiaomi“, „xiaomi handy“ → „Xiaomi“, aber „ticket buchen“ → nicht „Ticket (Begriff)“) */
function titleMatches(q, title) {
  const nq = norm(q), nt = norm(String(title || '').replace(/\s*\([^)]*\)\s*$/, ''));
  if (!nq || !nt) return false;
  if (nq === nt) return true;
  const qw = nq.split(' '), tw = nt.split(' ');
  return nt.length >= 4 && qw.length <= 4 && tw.every(w => qw.includes(w)) && tw.length >= qw.length - 1;
}

/** Region für DuckDuckGo aus der Sprache: „de-AT“ → „at-de“, „de“ → „de-de“ */
function ddgRegion(code) {
  const [l, r] = String(code || 'de').toLowerCase().split(/[-_]/);
  const kl = r ? `${r}-${l}` : `${l}-${l}`;
  return /^[a-z]{2}-[a-z]{2}$/.test(kl) ? kl : 'wt-wt';
}

/** Offizielle Webseite zuerst, dann höchstens 2 Treffer pro Seite, ohne Wikipedia (die steht schon darunter) */
function mergeWeb(official, results, max = 10) {
  const out = [];
  const perHost = new Map();
  const seen = new Set();
  const add = (r) => {
    const key = r.url.replace(/[#?].*$/, '').replace(/\/$/, '').replace(/^https?:\/\/(www\.)?/, '');
    if (seen.has(key)) return;
    const h = r.host || hostOf(r.url);
    if (/(^|\.)wikipedia\.org$/.test(h) || /(^|\.)wikidata\.org$/.test(h)) return;
    if ((perHost.get(h) || 0) >= 2) return;
    perHost.set(h, (perHost.get(h) || 0) + 1);
    seen.add(key);
    out.push(r);
  };
  if (official) add({ ...official, official: true });
  for (const r of results || []) { if (out.length >= max) break; add(r); }
  return out;
}

module.exports = { BANGS, bang, calc, wikiLang, decodeEntities, ddgTarget, parseDdg, officialFromWikidata, titleMatches, ddgRegion, mergeWeb, hostOf };
