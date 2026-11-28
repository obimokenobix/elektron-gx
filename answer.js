'use strict';
/*
 * Volt – Übersicht ohne KI für HyperSearch X.
 *
 * Holt passende Texte aus dem Internet (mehrere Wikipedia-Artikel und die kostenlose
 * Sofort-Antwort-Schnittstelle von DuckDuckGo) und sucht daraus die Sätze heraus, die am
 * besten zur Suchanfrage passen. Daraus entsteht eine kurze Übersicht mit Quellen [1], [2] –
 * ganz ohne KI-Modell und ohne API-Schlüssel. Es wird nichts erfunden: jeder Satz steht
 * so in einer der Quellen.
 */

const STOP = new Set(('der die das ein eine einer eines einem einen und oder aber auch als am an auf aus bei bis da dass den dem des du er es für hat hatte ich ihr im in ist mit nach nicht noch nur ob sich sie sind so um und uns von vor war was wie wir wird wurde zu zum zur über unter wer wann wo warum wieso weshalb welche welcher welches wieviel viele gibt kann können man mehr sehr diese dieser dieses dort ' +
  'the a an and or but of to in on at by for with from is are was were be been being it its this that these those what who when where why how which as into than then there their they he she we you your our not no yes do does did can could would should will about').split(/\s+/));

const ABBR = /\b(z\.\s?B|u\.\s?a|d\.\s?h|bzw|ca|etc|evtl|ggf|inkl|Nr|Dr|Prof|St|vgl|usw|Jh|Jhd|Mio|Mrd|v\.\s?Chr|n\.\s?Chr|e\.\s?V|Co|Inc|Ltd|Mr|Mrs|vs|No|bspw|sog|geb|gest)\.$/i;

function words(text) {
  return String(text || '').toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) || [];
}
function terms(query) {
  return [...new Set(words(query).filter(w => (w.length >= 3 || /\d/.test(w)) && !STOP.has(w)))];
}

/** Text in Sätze zerlegen (mit Rücksicht auf Abkürzungen wie „z. B.“ und Zahlen wie „3.5“) */
function sentences(text) {
  const clean = String(text || '').replace(/\s*\([^()]{0,120}\)/g, (m) => (/[\p{L}]{3}/u.test(m) && m.length < 28 && !/\b(von|lat|engl|griech|franz|ital|IPA)\b/i.test(m) ? m : ''))
    .replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim();
  const out = [];
  let cur = '';
  const parts = clean.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}„"«(])/u);
  for (const p of parts) {
    cur = cur ? cur + ' ' + p : p;
    if (ABBR.test(cur) || /\b\d{1,2}\.$/.test(cur) || /(^|[\s(])\p{L}\.$/u.test(cur)) continue; // „z. B.“, „3.“ (Datum) – weiterlesen
    out.push(cur.trim());
    cur = '';
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(s => s.length >= 25);
}

// Wortstamm-Treffer: „raketen“ passt zu „rakete“, „startete“ zu „start“
function hit(word, term) {
  if (word === term) return 1;
  const n = Math.min(term.length, word.length);
  if (n >= 4 && (word.startsWith(term.slice(0, Math.max(4, n - 2))) || term.startsWith(word.slice(0, Math.max(4, n - 2))))) return 0.8;
  return 0;
}

function similar(a, b) {
  const A = new Set(words(a).filter(w => !STOP.has(w))), B = new Set(words(b).filter(w => !STOP.has(w)));
  let same = 0;
  for (const w of A) if (B.has(w)) same++;
  return same / Math.max(1, Math.min(A.size, B.size));
}

function shorten(s, max = 260) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:–-]\s*$/, '') + ' …';
}

/**
 * Baut die Übersicht.
 * docs: [{ title, url, text, kind: 'wiki'|'ddg' }] – in der Reihenfolge ihrer Relevanz
 * Ergebnis: { text, used: [Index der Quelle …] } – text mit [n] und „- “-Stichpunkten
 */
function build(query, docs) {
  const qt = terms(query);
  if (!docs.length) return null;
  // Wie selten ist ein Suchwort? Seltene Wörter zählen mehr (IDF über alle Sätze)
  const all = [];
  docs.forEach((d, di) => sentences(d.text).forEach((s, si) => all.push({ s, di, si, w: words(s) })));
  if (!all.length) return null;
  const idf = {};
  for (const t of qt) {
    const n = all.filter(x => x.w.some(w => hit(w, t))).length;
    idf[t] = Math.log(1 + all.length / (1 + n));
  }
  for (const x of all) {
    let score = 0, matched = 0;
    for (const t of qt) {
      const best = Math.max(0, ...x.w.map(w => hit(w, t)));
      if (best) { score += best * (idf[t] || 1); matched++; }
    }
    if (qt.length) score *= 0.6 + 0.4 * (matched / qt.length);   // alle Suchwörter drin? besser
    x.matched = matched;
    if (qt.length && !matched && !(x.si === 0 && x.di === 0)) score -= 1.5; // ohne Bezug zur Frage
    score += x.si === 0 ? 1.2 : x.si === 1 ? 0.5 : 0;           // Anfang eines Artikels erklärt meist am besten
    score += 0.8 / (x.di + 1);                                   // bessere Quellen zuerst
    if (docs[x.di].kind === 'ddg' && docs[x.di].answer) score += 3; // direkte Antwort von DuckDuckGo
    if (x.s.length < 45) score -= 0.6;
    if (x.s.length > 380) score -= 0.8;
    if (/^(siehe|see|vgl)\b|:$/i.test(x.s)) score -= 2;
    x.score = score;
  }
  // Einleitung: bester „Erklär-Satz“ (Artikelanfang einer guten Quelle)
  const ranked = all.slice().sort((a, b) => b.score - a.score);
  const picked = [];
  const perDoc = {};
  for (const x of ranked) {
    if (picked.length >= 5) break;
    if ((perDoc[x.di] || 0) >= 2) continue;
    if (picked.some(p => similar(p.s, x.s) > 0.7)) continue;
    if (x.score <= 0.3) continue;
    picked.push(x);
    perDoc[x.di] = (perDoc[x.di] || 0) + 1;
  }
  if (!picked.length) return null;
  // Einleitung: bester Satz, dazu höchstens ein weiterer erklärender Satz vom Artikelanfang
  const intro = [picked[0]];
  const second = picked.slice(1).find(p => p.si <= 1 && (p.matched || !qt.length));
  if (second) intro.push(second);
  intro.sort((a, b) => a.di - b.di || a.si - b.si); // Erklärung vom Artikelanfang zuerst
  const rest = picked.filter(p => !intro.includes(p) && (p.matched || !qt.length)).slice(0, 3);
  // Wenige Treffer (z. B. „Minecraft“): mit den nächsten Sätzen der besten Quelle auffüllen
  if (rest.length < 2) {
    for (const x of all.filter(x => x.di === intro[0].di && x.si >= 1 && x.si <= 5).sort((a, b) => a.si - b.si)) {
      if (rest.length >= 3) break;
      if (intro.includes(x) || rest.includes(x) || x.score <= -1.5 || x.s.length < 40) continue;
      if ([...intro, ...rest].some(p => similar(p.s, x.s) > 0.7)) continue;
      rest.push(x);
    }
  }
  const cite = (p) => ` [${p.di + 1}]`;
  const end = (t) => (/[.!?…]$/.test(t) ? t : t + '.');
  const lines = [intro.map(p => end(shorten(p.s, 320)) + cite(p)).join(' ')];
  for (const p of rest) lines.push('- ' + shorten(p.s, 220) + cite(p));
  picked.splice(0, picked.length, ...intro, ...rest);
  const used = [...new Set(picked.map(p => p.di))].sort((a, b) => a - b);
  return { text: lines.join('\n'), used };
}

module.exports = { build, sentences, terms };
