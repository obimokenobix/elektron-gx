'use strict';
/*
 * GX Control – Volt für Android.
 * Spricht nur mit window.VoltGX (SettingsActivity.kt). Diese Brücke gibt es nur in der eigenen
 * Einstellungs-Ansicht, nie im Browser-Fenster mit fremden Webseiten.
 *   VoltGX.state()            → JSON mit Einstellungen, Zahlen, Listen, Sync
 *   VoltGX.set(name, json)    → neuer Zustand (unbekannte Namen/Werte lehnt die App ab)
 *   VoltGX.action(name)       → Meldung für den Hinweis unten
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const bridge = window.VoltGX;
  let S = null;

  function load() {
    try { S = JSON.parse(bridge.state()); } catch { S = null; }
    if (S) render();
  }

  let toastTimer = 0;
  function toast(msg) {
    if (!msg) return;
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function set(name, value) {
    try { S = JSON.parse(bridge.set(name, JSON.stringify(value))); } catch { toast('Konnte nicht gespeichert werden'); }
    render();
  }

  function action(name) {
    let msg = '';
    try { msg = bridge.action(name); } catch { msg = 'Hat nicht geklappt'; }
    toast(msg);
    setTimeout(load, 300);
  }

  const fmt = (n) => Number(n || 0).toLocaleString('de-AT');
  function ago(ms) {
    if (!ms) return '';
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 2) return 'gerade eben';
    if (m < 60) return `vor ${m} Minuten`;
    const h = Math.round(m / 60);
    if (h < 36) return `vor ${h} ${h === 1 ? 'Stunde' : 'Stunden'}`;
    return `vor ${Math.round(h / 24)} Tagen`;
  }

  // Sicherheits-Check wie am PC: was ist an?
  function checks() {
    const s = S.settings, L = S.lists;
    const fresh = (k) => L[k] && L[k].count > 0;
    return [
      ['Werbeblocker', s.adblock],
      ['Phishing- und Malware-Schutz', s.phishingProtect],
      ['Schutzlisten geladen', fresh('phishing') && fresh('malware')],
      ['Drittanbieter-Cookies blockiert', s.blockThirdPartyCookies],
      ['Pop-ups blockiert', s.popupBlock],
      ['Nur HTTPS', true]
    ];
  }

  function render() {
    const s = S.settings;
    document.documentElement.style.setProperty('--accent', s.accent);
    // Schrift auf der Akzentfarbe: dunkel auf hellen Farben (Gelb, Cyan, Grün), sonst weiß
    const n = parseInt(s.accent.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    document.documentElement.style.setProperty('--on-accent', lum > 0.6 ? '#0c1020' : '#fff');

    $('t-ram').textContent = S.stats.ramMb ? `${fmt(S.stats.ramMb)} MB` : '–';
    $('t-blocked').textContent = fmt(S.stats.blocked);
    const c = checks(), on = c.filter(x => x[1]).length, pct = Math.round(on / c.length * 100);
    $('t-score').textContent = pct + ' %';
    $('sec-score').textContent = pct + ' %';
    $('sec-bar').style.width = pct + '%';
    const off = c.filter(x => !x[1]).map(x => x[0]);
    $('sec-sum').textContent = off.length ? 'Noch nicht an: ' + off.join(', ') : 'Alles ist eingeschaltet. Sehr gut!';
    $('sec-all').hidden = !off.some(n => n !== 'Schutzlisten geladen');

    for (const box of document.querySelectorAll('.seg[data-setting]')) {
      const v = String(s[box.dataset.setting]);
      for (const b of box.querySelectorAll('button')) b.classList.toggle('active', b.dataset.v === v);
    }
    for (const i of document.querySelectorAll('input[type=checkbox][data-setting]')) i.checked = !!s[i.dataset.setting];

    const L = S.lists;
    const ads = $('ads-info');
    ads.className = 'info' + (L.ads && L.ads.count ? ' ok' : '');
    ads.textContent = L.ads && L.ads.count ? `${fmt(L.ads.count)} Werbe-Adressen · aktualisiert ${ago(L.ads.updated)}` : 'Liste wird beim nächsten Start geladen.';
    const li = $('lists-info');
    const ph = L.phishing || {}, mw = L.malware || {};
    if (ph.count || mw.count) {
      li.className = 'info ok';
      li.textContent = `${fmt(ph.count)} Betrugsseiten · ${fmt(mw.count)} Schadsoftware-Seiten · aktualisiert ${ago(Math.min(ph.updated || Date.now(), mw.updated || Date.now()))}`;
    } else {
      li.className = 'info warn';
      li.textContent = S.loading ? 'Listen werden geladen …' : (S.metered && !s.listsOnMobileData ? 'Listen werden geladen, sobald du im WLAN bist.' : 'Listen noch nicht geladen.');
    }
    $('lists-now').disabled = !!S.loading;
    $('lists-now').textContent = S.loading ? 'Wird geladen …' : 'Listen jetzt aktualisieren';

    const sw = $('swatches');
    if (!sw.childElementCount) {
      for (const [hex, name] of S.accents) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'sw'; b.title = name; b.setAttribute('aria-label', name);
        b.style.setProperty('--c', hex); b.dataset.hex = hex;
        b.append(document.createElement('span'));
        b.addEventListener('click', () => set('accent', hex));
        sw.append(b);
      }
    }
    for (const b of sw.children) b.classList.toggle('active', b.dataset.hex === s.accent);

    $('home-field').hidden = s.homePage !== 'custom';
    if (document.activeElement !== $('home-url')) $('home-url').value = s.homeUrl || '';

    const sy = S.sync;
    $('sync-pill').textContent = sy.connected ? 'Verbunden' : 'Aus';
    $('sync-pill').classList.toggle('on', sy.connected);
    $('sync-setup').hidden = sy.connected;
    $('sync-now').hidden = !sy.connected;
    $('sync-off').hidden = !sy.connected;
    $('sync-text').textContent = sy.connected
      ? `${fmt(sy.bookmarks)} Lesezeichen · ${fmt(sy.devices)} ${sy.devices === 1 ? 'anderes Gerät' : 'andere Geräte'}`
      : 'Mit Volt für Windows – über eine verschlüsselte Datei in deinem Google-Drive- oder OneDrive-Ordner.';

    $('about').textContent = `Volt für Android ${S.version} · © 2026 Elektron`;
  }

  // ---------------------------------------------------------------- Bedienung
  for (const box of document.querySelectorAll('.seg[data-setting]')) {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) set(box.dataset.setting, b.dataset.v);
    });
  }
  for (const i of document.querySelectorAll('input[type=checkbox][data-setting]')) {
    i.addEventListener('change', () => set(i.dataset.setting, i.checked));
  }
  $('sec-all').addEventListener('click', () => {
    for (const k of ['adblock', 'phishingProtect', 'blockThirdPartyCookies', 'popupBlock']) if (!S.settings[k]) set(k, true);
    toast('Alle Schutzfunktionen sind an');
  });
  $('lists-now').addEventListener('click', () => action('updateLists'));
  $('home-save').addEventListener('click', () => {
    const v = $('home-url').value.trim();
    if (v && !/^https:\/\/\S+$/i.test(v)) { toast('Bitte eine Adresse mit https:// eingeben'); return; }
    set('homeUrl', v);
    toast(v ? 'Startseite gespeichert' : 'Eigene Startseite gelöscht');
  });
  $('sync-setup').addEventListener('click', () => action('syncSetup'));
  $('sync-now').addEventListener('click', () => action('syncNow'));
  $('sync-off').addEventListener('click', () => action('syncOff'));
  for (const b of document.querySelectorAll('[data-action]')) b.addEventListener('click', () => action(b.dataset.action));
  $('back').addEventListener('click', () => action('close'));

  load();
  setInterval(() => { if (!document.hidden) load(); }, 2000);
})();
