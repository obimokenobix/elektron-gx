'use strict';
/* HyperSearch X – Suchseite von Volt (elektron://start/search.html?q=…) */
{
  const { api, el } = window.ui;
  const $ = (id) => document.getElementById(id);
  const qEl = $('q');
  const query = (new URLSearchParams(location.search).get('q') || '').trim();
  const LOC = () => document.documentElement.lang || 'de-AT';

  // gleiche Regeln wie hyper.js im Hauptprozess (Seite rechnet ohne Umweg sofort)
  function calc(text) {
    let s = String(text || '').replace(/\s+/g, '').replace(/,/g, '.').replace(/[x×]/g, '*').replace(/÷/g, '/').replace(/=$/, '');
    if (s.length > 120) return null;
    if (!/^[\d.+\-*/()%^]+$/.test(s) || !/\d/.test(s) || !/[+\-*/%^]/.test(s.replace(/^-/, ''))) return null;
    if (/^\d{1,4}[-./]\d{1,2}[-./]\d{1,4}$/.test(s)) return null;
    if ((s.match(/\(/g) || []).length > 20) return null;
    try {
      const v = evalMath(s);
      return typeof v === 'number' && isFinite(v) ? Number(v.toPrecision(12)) : null;
    } catch { return null; }
  }

  // Kleiner Rechen-Parser (ohne eval – die Seite erlaubt kein eval): + - * / ^ %, Klammern, Vorzeichen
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

  let info = { web: 'duckduckgo', engines: [], extra: [], lang: 'de' };

  function webUrl(id, q) {
    const e = info.engines.concat(info.extra).find(x => x.id === id);
    return e ? e.url + encodeURIComponent(q) : null;
  }

  function renderWeb(q) {
    const box = $('web');
    if (!box) return; // Leiste „Im ganzen Web suchen“ gibt es nicht mehr
    box.replaceChildren(...info.engines.concat(info.extra).map(e => {
      const a = el('a', 'chip' + (e.id === info.web ? ' def' : ''), e.name);
      a.href = q ? e.url + encodeURIComponent(q) : '#';
      a.title = info.engines.some(x => x.id === e.id) ? 'Rechtsklick: als Standard für die Websuche setzen' : '';
      a.addEventListener('click', (ev) => { if (!q) { ev.preventDefault(); qEl.focus(); } });
      a.addEventListener('contextmenu', async (ev) => {
        if (!info.engines.some(x => x.id === e.id)) return;
        ev.preventDefault();
        info = await api.invoke('hyper.setWeb', e.id);
        renderWeb(q);
      });
      return a;
    }));
  }

  function highlight(target, text, q) {
    const words = q.split(/\s+/).filter(w => w.length > 1).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) { target.textContent = text; return; }
    const re = new RegExp('(' + words.join('|') + ')', 'gi');
    let last = 0;
    for (const m of text.matchAll(re)) {
      target.append(text.slice(last, m.index), el('mark', null, m[0]));
      last = m.index + m[0].length;
    }
    target.append(text.slice(last));
  }

  // ---------------------------------------------------------------- Übersicht (Wikipedia-Karte oben)
  const box = $('ai'), boxBody = $('ai-body');
  let showId = 0;
  async function showOverview(title) {
    const id = ++showId;
    if (info.overview === 'off') { box.hidden = true; return; }
    let s = null;
    try { s = await api.invoke('hyper.summary', title); } catch {}
    if (id !== showId) return;
    if (!s || !s.extract) { box.hidden = true; return; }
    const card = el('div');
    card.setAttribute('data-no-i18n', ''); // Wikipedia-Text nie „übersetzen“
    const h = el('h2', 'hsx-ai-h', s.title);
    const sub = s.description ? el('div', 'hsx-ai-subt', s.description) : null;
    const p = el('p');
    card.append(h);
    if (sub) card.append(sub);
    card.append(p);
    boxBody.replaceChildren(card);
    box.hidden = false;
    // Wort für Wort aufbauen
    const parts = s.extract.match(/\S+\s*/g) || [];
    const fast = matchMedia('(prefers-reduced-motion: reduce)').matches;
    boxBody.classList.add('loading');
    for (let i = 0; i < parts.length && id === showId; i += 3) {
      p.textContent += parts.slice(i, i + 3).join('');
      if (!fast) await new Promise(res => setTimeout(res, 16));
    }
    if (id === showId) { p.textContent = s.extract; boxBody.classList.remove('loading'); }
  }

  // ---------------------------------------------------------------- Web-Treffer aus dem eigenen HyperSearch-Index
  async function runWeb(q) {
    const box = $('webres');
    if (!info.index) { box.hidden = true; return; }
    let r = null;
    try { r = await api.invoke('hyper.web', q, 1); } catch {}
    if (qEl.value.trim() !== q && query !== q) return;
    if (!r || !r.results.length) { box.hidden = true; return; }
    $('wcount').textContent = `Web · ${r.total.toLocaleString(LOC())} Treffer`;
    $('wlist').replaceChildren(...r.results.map(h => {
      const d = el('div', 'hit');
      d.setAttribute('data-no-i18n', '');
      const a = el('a', null, h.title);
      a.href = h.url;
      let path = '';
      try { path = decodeURI(new URL(h.url).pathname).replace(/\/$/, '').split('/').filter(Boolean).slice(0, 3).join(' › '); } catch {}
      const u = el('div', 'u', h.host + (path ? ' › ' + path : ''));
      const p = el('p');
      highlight(p, h.snippet, q);
      d.append(a, u, p);
      return d;
    }));
    box.hidden = false;
  }

  // ---------------------------------------------------------------- Echte Web-Treffer (DuckDuckGo + offizielle Webseite)
  let liveOk = null; // null = lädt noch, true = Treffer da, false = keine
  function hitEl(h, q, official) {
    const d = el('div', 'hit' + (official ? ' official' : ''));
    if (official) d.append(el('div', 'hsx-badge', '✓ Offizielle Webseite'));
    const body = el('div');
    body.setAttribute('data-no-i18n', ''); // Titel und Text der Webseite nie „übersetzen“
    const a = el('a', null, h.title);
    a.href = h.url;
    let path = '';
    try { path = decodeURI(new URL(h.url).pathname).replace(/\/$/, '').split('/').filter(Boolean).slice(0, 3).join(' › '); } catch {}
    const u = el('div', 'u', h.host + (path ? ' › ' + path : ''));
    body.append(a, u);
    if (h.snippet) { const p = el('p'); highlight(p, h.snippet, q); body.append(p); }
    d.append(body);
    return d;
  }
  async function runLive(q) {
    const box = $('live'), list = $('llist');
    if (calc(q) !== null) { box.hidden = true; liveOk = false; return; }
    box.hidden = false;
    list.replaceChildren(el('div', 'hsx-skel'), el('div', 'hsx-skel'), el('div', 'hsx-skel'));
    let r = null;
    try { r = await api.invoke('hyper.live', q); } catch {}
    if (qEl.value.trim() !== q && query !== q) return;
    if (r && r.results.length) {
      list.replaceChildren(...r.results.map(h => hitEl(h, q, h.official)));
      liveOk = true;
    } else {
      const note = el('div', 'hsx-note');
      const link = el('a', null, 'direkt bei DuckDuckGo suchen');
      link.href = 'https://duckduckgo.com/?q=' + encodeURIComponent(q);
      note.append(r && r.blocked ? 'DuckDuckGo möchte gerade eine Bestätigung – ' : 'Web-Treffer gerade nicht verfügbar – ', link);
      list.replaceChildren(note);
      liveOk = false;
    }
    showWiki();
  }

  // Wikipedia-Liste: neben echten Web-Treffern nur die ersten 3, der Rest auf Knopfdruck
  let wikiHits = [], wikiOpen = false, wikiQ = '';
  function showWiki() {
    const list = $('list'), more = $('wmore');
    if (!wikiHits.length) { more.hidden = true; return; }
    const n = liveOk === false || wikiOpen ? wikiHits.length : 3;
    list.replaceChildren(...wikiHits.slice(0, n).map(h => {
      const d = el('div', 'hit');
      d.setAttribute('data-no-i18n', ''); // Wikipedia-Texte nie „übersetzen“
      const a = el('a', null, h.title);
      a.href = h.url;
      const u = el('div', 'u', `${info.lang}.wikipedia.org › ${h.title}`);
      const p = el('p');
      highlight(p, h.snippet + ' …', wikiQ);
      d.append(a, u, p);
      return d;
    }));
    more.hidden = n >= wikiHits.length;
    more.textContent = `Alle ${wikiHits.length} anzeigen`;
  }
  $('wmore').addEventListener('click', () => { wikiOpen = true; showWiki(); });

  async function run(q) {
    runWeb(q);
    runLive(q);
    const t0 = performance.now();
    const c = calc(q);
    if (c !== null) {
      $('calc').hidden = false;
      $('calc-q').textContent = q + ' =';
      $('calc-r').textContent = c.toLocaleString(LOC(), { maximumFractionDigits: 10 });
    }
    const list = $('list');
    list.replaceChildren(el('div', 'empty', 'Suche läuft …'));
    try {
      const r = await api.invoke('hyper.wiki', q);
      $('speed').innerHTML = '';
      $('speed').append('⚡ ', el('b', null, Math.round(performance.now() - t0) + ' ms'));
      $('count').textContent = 'Mehr auf Wikipedia';
      if (!r.hits.length) {
        list.replaceChildren(el('div', 'empty', c !== null ? 'Ergebnis siehe oben.' : 'Keine Treffer auf Wikipedia.'));
        return;
      }
      info.lang = r.lang || info.lang;
      wikiHits = r.hits; wikiQ = q; wikiOpen = false;
      showWiki();
      if (c === null) showOverview(r.hits[0].title);
    } catch {
      $('speed').textContent = 'Wissen gerade nicht erreichbar';
      list.replaceChildren(el('div', 'empty', 'Wikipedia ist gerade nicht erreichbar.'));
    }
  }

  function bang(text) {
    const m = text.match(/(^|\s)!([a-z]+)(?=\s|$)/i);
    const base = m && info.bangs && info.bangs[m[2].toLowerCase()];
    if (!base) return null;
    const rest = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).trim();
    return rest ? base + encodeURIComponent(rest) : new URL(base).origin + '/';
  }

  function go(text) {
    const q = String(text || '').trim();
    if (!q) return;
    const b = bang(q);
    if (b) { location.href = b; return; }
    location.href = 'search.html?q=' + encodeURIComponent(q);
  }

  $('f').addEventListener('submit', (e) => { e.preventDefault(); go(qEl.value); });
  qEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const u = webUrl(info.web, qEl.value.trim());
      if (u && qEl.value.trim()) location.href = u;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== qEl) { e.preventDefault(); qEl.focus(); qEl.select(); }
  });

  (async () => {
    qEl.value = query;
    try { info = await api.invoke('hyper.info'); } catch {}
    renderWeb(query);
    if (!query) { $('home').hidden = false; qEl.focus(); return; }
    document.title = `${query} – HyperSearch X`;
    run(query);
  })();
}
