'use strict';
const { api, el, favicon } = window.ui;

// Volt Store – handverlesene Erweiterungen, die in Volt funktionieren. Klick öffnet sie im Chrome Web Store.
// (VPN-Erweiterungen fehlen absichtlich: Volt hat ein eingebautes VPN, und solche Erweiterungen laufen hier nicht.)
const POPULAR = [
  { name: 'Bitwarden', cat: 'Sicherheit', q: 'Bitwarden Password Manager', domain: 'bitwarden.com', text: 'Passwort-Manager mit Sync auf Handy und PC.' },
  { name: 'Avast Online Security', cat: 'Sicherheit', q: 'Avast Online Security & Privacy', domain: 'avast.com', text: 'Warnt vor gefährlichen Seiten und Phishing.' },
  { name: 'Malwarebytes Browser Guard', cat: 'Sicherheit', q: 'Malwarebytes Browser Guard', domain: 'malwarebytes.com', text: 'Blockiert Betrugsseiten, Malware und Tracker.' },
  { name: 'SponsorBlock', cat: 'YouTube', q: 'SponsorBlock', domain: 'sponsor.ajay.app', text: 'Überspringt Sponsor-Teile in YouTube-Videos.' },
  { name: 'Return YouTube Dislike', cat: 'YouTube', q: 'Return YouTube Dislike', domain: 'returnyoutubedislike.com', text: 'Zeigt wieder die Dislikes unter YouTube-Videos.' },
  { name: 'Enhancer for YouTube', cat: 'YouTube', q: 'Enhancer for YouTube', domain: 'mrfdev.com', text: 'Lautstärke mit dem Mausrad, Kino-Modus, Wunsch-Qualität.' },
  { name: '7TV', cat: 'Twitch', q: '7TV', domain: '7tv.app', text: 'Eigene Emotes und ein besserer Chat auf Twitch und YouTube.' },
  { name: 'BetterTTV', cat: 'Twitch', q: 'BetterTTV', domain: 'betterttv.com', text: 'Mehr Emotes und Chat-Funktionen für Twitch.' },
  { name: 'Augmented Steam', cat: 'Gaming', q: 'Augmented Steam', domain: 'augmentedsteam.com', text: 'Preisverlauf, Bewertungen und mehr direkt auf Steam.' },
  { name: 'Steam Inventory Helper', cat: 'Gaming', q: 'Steam Inventory Helper', domain: 'steaminventoryhelper.com', text: 'Preise und schnelleres Verkaufen im Steam-Inventar.' },
  { name: 'Dark Reader', cat: 'Design', q: 'Dark Reader', domain: 'darkreader.org', text: 'Dunkles Design für jede Webseite.' },
  { name: 'Stylus', cat: 'Design', q: 'Stylus', domain: 'add0n.com', text: 'Eigene Designs für einzelne Webseiten.' },
  { name: 'LanguageTool', cat: 'Schreiben', q: 'LanguageTool', domain: 'languagetool.org', text: 'Rechtschreib- und Grammatikprüfung auf Deutsch und Englisch.' },
  { name: 'DeepL', cat: 'Schreiben', q: 'DeepL Translate', domain: 'deepl.com', text: 'Sehr gute Übersetzungen – Funkia übersetzt auch offline.' },
  { name: 'ChatGPT', cat: 'KI', q: 'ChatGPT', domain: 'chatgpt.com', text: 'ChatGPT direkt im Browser nutzen.' },
  { name: 'Claude', cat: 'KI', q: 'Claude', domain: 'claude.ai', text: 'Claude als Erweiterung – oder einfach über die Seitenleiste.' },
  { name: 'Tampermonkey', cat: 'Entwickler', q: 'Tampermonkey', domain: 'tampermonkey.net', text: 'Eigene Skripte für Webseiten ausführen.' },
  { name: 'React Developer Tools', cat: 'Entwickler', q: 'React Developer Tools', domain: 'react.dev', text: 'React-Seiten untersuchen und Fehler finden.' },
  { name: 'JSON Formatter', cat: 'Entwickler', q: 'JSON Formatter', domain: 'github.com', text: 'Zeigt JSON-Daten übersichtlich und farbig an.' },
  { name: 'ColorZilla', cat: 'Entwickler', q: 'ColorZilla', domain: 'colorzilla.com', text: 'Farben auf jeder Webseite abgreifen.' }
];
let storeCat = 'Alle';

function notice(text) {
  const n = document.getElementById('notice');
  n.hidden = !text;
  n.textContent = text || '';
}

function logo(icon, name) {
  const box = el('span', 'logo');
  if (icon) { const img = new Image(); img.src = icon; img.alt = ''; box.appendChild(img); }
  else box.textContent = (name[0] || '?').toUpperCase();
  return box;
}

async function load() {
  const list = await api.invoke('ext.list');
  const box = document.getElementById('installed');
  box.replaceChildren();
  if (!list.length) {
    box.appendChild(el('div', 'empty-card', 'Noch keine Erweiterungen installiert. Öffne den Chrome Web Store und klick dort auf „Hinzufügen“.'));
  }
  for (const e of list) {
    const card = el('div', 'ext');
    const top = el('div', 'top');
    const info = el('div');
    const h = el('h3', null, e.name);
    if (e.unpacked) h.appendChild(el('span', 'tag', 'entpackt'));
    info.append(h, el('div', 'ver', 'Version ' + e.version));
    top.append(logo(e.icon, e.name), info);
    card.append(top);
    if (e.description) card.append(el('p', null, e.description));
    if (e.permissions && e.permissions.length) card.append(el('div', 'perms', 'Darf: ' + e.permissions.join(' · ')));
    const acts = el('div', 'acts');
    if (e.options) {
      const o = el('button', 'btn', 'Optionen');
      o.type = 'button';
      o.addEventListener('click', () => api.invoke('ext.options', e.options));
      acts.append(o);
    }
    const r = el('button', 'btn danger', 'Entfernen');
    r.type = 'button';
    r.addEventListener('click', async () => {
      if (!confirm(`„${e.name}“ entfernen?`)) return;
      await api.invoke('ext.remove', e.id);
      load();
    });
    acts.append(r);
    card.append(acts);
    box.appendChild(card);
  }
}

function renderPopular() {
  const cats = ['Alle', ...new Set(POPULAR.map(p => p.cat))];
  const chips = document.getElementById('store-cats');
  chips.replaceChildren(...cats.map(c => {
    const b = el('button', c === storeCat ? 'on' : null, c);
    b.type = 'button';
    b.addEventListener('click', () => { storeCat = c; renderPopular(); });
    return b;
  }));
  const box = document.getElementById('popular');
  box.replaceChildren();
  for (const p of POPULAR.filter(x => storeCat === 'Alle' || x.cat === storeCat)) {
    const card = el('div', 'ext');
    const top = el('div', 'top');
    const info = el('div');
    info.append(el('div', 'cat', p.cat), el('h3', null, p.name));
    const fav = favicon('https://' + p.domain);
    fav.className = 'logo';
    top.append(fav, info);
    card.append(top, el('p', null, p.text));
    card.addEventListener('click', () => api.invoke('ext.store', p.q));
    box.appendChild(card);
  }
}

document.getElementById('store').addEventListener('click', () => api.invoke('ext.store', ''));
document.getElementById('update').addEventListener('click', async () => { notice('Suche nach Updates …'); await api.invoke('ext.update'); notice(''); load(); });
document.getElementById('unpacked').addEventListener('click', async () => {
  const r = await api.invoke('ext.loadUnpacked');
  if (!r) return;
  notice(r.error ? 'Konnte nicht geladen werden: ' + r.error : `„${r.name}“ wurde geladen.`);
  load();
});
api.on('extensions-changed', load);
renderPopular();
load();
