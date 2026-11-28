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

  async function showCard(title) {
    const card = $('card');
    try {
      const s = await api.invoke('hyper.summary', title);
      if (!s) { card.hidden = true; return null; }
      card.replaceChildren();
      if (s.image) { const img = new Image(); img.alt = ''; img.src = s.image; img.onerror = () => img.remove(); card.append(img); }
      const inner = el('div', 'in');
      const box = el('div');
      box.setAttribute('data-no-i18n', ''); // Wikipedia-Text nie „übersetzen“
      box.append(el('h2', null, s.title));
      if (s.description) box.append(el('div', 'd', s.description));
      box.append(el('p', null, s.extract));
      inner.append(box);
      const a = el('a', null, 'Ganzen Artikel lesen');
      a.href = s.url;
      inner.append(a);
      card.append(inner);
      card.hidden = false;
      return s;
    } catch { card.hidden = true; return null; }
  }

  // ---------------------------------------------------------------- KI-Übersicht
  let aiState = { mode: 'off', hasKey: false };
  let aiRun = { id: '', text: '', sources: [] };
  const aiBox = $('ai'), aiBody = $('ai-body');

  // Antwort der KI sicher (ohne HTML) darstellen: Absätze, Stichpunkte, **fett**, Quellen [1]
  function inline(target, line) {
    const re = /\*\*([^*]+)\*\*|\[(\d{1,2})\]/g;
    let last = 0, m;
    while ((m = re.exec(line))) {
      target.append(line.slice(last, m.index));
      if (m[1]) target.append(el('b', null, m[1]));
      else {
        const src = aiRun.sources[Number(m[2]) - 1];
        if (src) { const a = el('a', 'cite', m[2]); a.href = src.url; a.title = src.title; target.append(a); }
      }
      last = m.index + m[0].length;
    }
    target.append(line.slice(last));
  }
  // Antwort wie eine Lexikon-Karte zeigen: Titel, graue Einordnung, ein Absatz
  const LABEL = /^\**\s*([\p{L}]{3,12})\s*\**\s*:\s*/u;
  function parseCard(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    let title = '', subtitle = '';
    if (lines[0] && LABEL.test(lines[0])) title = lines.shift().replace(LABEL, '');
    if (lines[0] && LABEL.test(lines[0])) subtitle = lines.shift().replace(LABEL, '');
    const body = lines.map(l => l.replace(/^[-•*]\s+/, '')).join(' ');
    const clean = (t) => t.replace(/\s*\[\d{1,2}\]/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
    return { title: clean(title), subtitle: clean(subtitle), body: clean(body) };
  }
  function renderAi(loading) {
    if (loading && !aiRun.text.includes('\n')) return; // Titel kommt noch
    const c = parseCard(aiRun.text);
    aiBody.replaceChildren();
    const box = el('div');
    box.setAttribute('data-no-i18n', '');
    if (c.title) box.append(el('h2', 'hsx-ai-h', c.title));
    if (c.subtitle) box.append(el('div', 'hsx-ai-subt', c.subtitle));
    if (c.body) box.append(el('p', null, c.body));
    aiBody.append(box);
    aiBody.classList.toggle('loading', !!loading);
  }
  function renderAiSources() { $('ai-src').replaceChildren(); }
  function startAi(q, sources) {
    aiRun = { id: Math.random().toString(36).slice(2), text: '', sources };
    $('ai-go').hidden = true;
    $('ai-setup').hidden = true;
    $('ai-src').replaceChildren();
    aiBody.replaceChildren(el('span', 'wait', `${aiState.name} denkt nach …`));
    aiBody.classList.remove('loading');
    $('ai-by').textContent = `${aiState.name} · ${aiState.company}`;
    aiBox.hidden = false;
    api.invoke('ai.overview', aiRun.id, q, sources.map(s => ({ title: s.title, text: s.text })))
      .then(r => { if (r && r.error && r.error !== 'leer') { aiBody.replaceChildren(el('span', 'err', r.error === 'aus' ? 'KI-Übersicht ist ausgeschaltet.' : r.error)); } })
      .catch(() => aiBody.replaceChildren(el('span', 'err', 'Die KI-Übersicht ist gerade nicht verfügbar.')));
  }
  if (api && api.on) api.on('ai-chunk', (m) => {
    if (!m || m.id !== aiRun.id) return;
    if (m.error) { aiBody.classList.remove('loading'); aiBody.replaceChildren(el('span', 'err', m.error)); return; }
    if (m.text) { aiRun.text += m.text; renderAi(true); }
    if (m.done) { renderAi(false); renderAiSources(); if (!aiRun.text.trim()) aiBody.replaceChildren(el('span', 'wait', 'Keine Antwort erhalten.')); }
  });
  // Übersicht ohne KI: passende Sätze aus dem Internet, mit Tipp-Effekt angezeigt
  async function webFor(q) {
    const run = aiRun = { id: Math.random().toString(36).slice(2), text: '', sources: [] };
    $('ai-title').textContent = 'Übersicht';
    $('ai-go').hidden = true; $('ai-setup').hidden = true;
    $('ai-src').replaceChildren();
    $('ai-by').textContent = '';
    $('ai-note').textContent = 'Automatisch aus den Quellen zusammengestellt – ohne KI. Wichtiges bitte in den Quellen prüfen.';
    aiBody.replaceChildren(el('span', 'wait', 'Suche die passenden Stellen im Internet …'));
    aiBox.hidden = false;
    let r = null;
    try { r = await api.invoke('overview.web', q); } catch {}
    if (aiRun !== run) return;
    if (!r || !r.text) { aiBox.hidden = true; return; }
    if (!r.subtitle) r.subtitle = '';
    $('ai-by').textContent = r.count === 1 ? 'aus 1 Quelle · ohne KI' : `aus ${r.count} Quellen · ohne KI`;
    const full = `TITEL: ${r.title}\nUNTERTITEL: ${r.subtitle || ''}\n\n${r.text}`;
    // Wort für Wort aufbauen – wie eine KI, nur schneller
    const parts = full.match(/\S+\s*/g) || [];
    for (let i = 0; i < parts.length && aiRun === run; i += 3) {
      run.text += parts.slice(i, i + 3).join('');
      renderAi(true);
      await new Promise(res => setTimeout(res, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 18));
    }
    if (aiRun !== run) return;
    run.text = full;
    renderAi(false);
    renderAiSources();
  }

  function aiFor(q, sources, isCalc) {
    if (isCalc || q.replace(/\s+/g, '').length < 2 || aiState.overview === 'off') { aiBox.hidden = true; return; }
    if (aiState.overview !== 'ai') { webFor(q); return; }
    $('ai-title').textContent = 'KI-Übersicht';
    $('ai-note').textContent = 'KI kann Fehler machen – wichtige Infos bitte in den Quellen prüfen.';
    if (aiState.mode === 'off') { aiBox.hidden = true; return; }
    if (!aiState.hasKey) {
      $('ai-by').textContent = '';
      aiBody.replaceChildren(el('span', 'wait', 'Mit deinem eigenen API-Schlüssel (Claude oder ChatGPT) schreibt dir HyperSearch X hier eine kurze KI-Antwort mit Quellen.'));
      $('ai-src').replaceChildren();
      $('ai-setup').hidden = false; $('ai-go').hidden = true;
      aiBox.hidden = false;
      return;
    }
    if (aiState.mode === 'button') {
      $('ai-by').textContent = `${aiState.name} · ${aiState.company}`;
      aiBody.replaceChildren();
      $('ai-src').replaceChildren();
      $('ai-go').hidden = false; $('ai-setup').hidden = true;
      $('ai-go').onclick = () => startAi(q, sources);
      aiBox.hidden = false;
      return;
    }
    startAi(q, sources);
  }
  $('ai-setup').addEventListener('click', () => api.invoke('ai.settings'));

  async function run(q) {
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
      $('count').textContent = r.hits.length ? `Wissen · ${r.total.toLocaleString(LOC())} Treffer` : 'Wissen';
      if (!r.hits.length) {
        list.replaceChildren(el('div', 'empty', c !== null ? 'Ergebnis siehe oben.' : 'Keine Wissens-Treffer – probier die Websuche oben.'));
        aiFor(q, [], c !== null);
        return;
      }
      const sources = r.hits.slice(0, 5).map(h => ({ title: h.title, text: h.snippet, url: h.url }));
      list.replaceChildren(...r.hits.map(h => {
        const d = el('div', 'hit');
        d.setAttribute('data-no-i18n', ''); // Wikipedia-Texte nie „übersetzen“
        const a = el('a', null, h.title);
        a.href = h.url;
        const u = el('div', 'u', `${r.lang}.wikipedia.org › ${h.title}`);
        const p = el('p');
        highlight(p, h.snippet + ' …', q);
        d.append(a, u, p);
        return d;
      }));
      const summary = await Promise.race([showCard(r.hits[0].title), new Promise(res => setTimeout(() => res(null), 1500))]);
      if (summary && sources[0]) sources[0].text = summary.extract;
      aiFor(q, sources, c !== null);
    } catch {
      $('speed').textContent = 'Wissen gerade nicht erreichbar';
      list.replaceChildren(el('div', 'empty', 'Wikipedia ist gerade nicht erreichbar – nutze die Websuche oben.'));
      aiFor(q, [], c !== null);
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
    try { aiState = await api.invoke('ai.status'); } catch {}
    renderWeb(query);
    if (!query) { $('home').hidden = false; qEl.focus(); return; }
    document.title = `${query} – HyperSearch X`;
    run(query);
  })();
}
