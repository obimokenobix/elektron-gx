'use strict';
const { api, el, favicon, iconBtn } = window.ui;
const $ = (id) => document.getElementById(id);
const list = $('list'), q = $('q'), notice = $('notice');
let data = { available: true, entries: [], never: [] };
const shown = new Map(); // id → sichtbares Passwort

const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const COPY = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>';
const icon = (svg, title, fn) => { const b = iconBtn('edit', title, fn); b.innerHTML = svg; return b; };

function say(text) {
  notice.textContent = text;
  notice.hidden = !text;
  clearTimeout(say.t);
  if (text) say.t = setTimeout(() => { notice.hidden = true; }, 4000);
}

async function load() {
  data = await api.invoke('pw.list');
  render();
}

function render() {
  const s = q.value.trim().toLowerCase();
  const items = s ? data.entries.filter(e => e.host.toLowerCase().includes(s) || e.username.toLowerCase().includes(s)) : data.entries;
  const weak = data.entries.filter(e => e.weak).length, reused = data.entries.filter(e => e.reused).length;
  const sum = $('summary');
  sum.replaceChildren();
  if (!data.available) {
    sum.append(el('span', 'warn', 'Die Windows-Verschlüsselung ist auf diesem PC nicht verfügbar – Volt speichert deshalb keine Passwörter.'));
  } else if (data.entries.length) {
    sum.append(el('b', null, `${data.entries.length} Passwörter gespeichert`));
    if (weak) sum.append(' · ', el('span', 'warn', `${weak} schwach`));
    if (reused) sum.append(' · ', el('span', 'warn', `${reused} mehrfach verwendet`));
  }
  list.replaceChildren();
  if (!items.length) {
    const e = el('div', 'empty');
    e.append(el('b', null, s ? 'Nichts gefunden' : 'Noch keine Passwörter'),
      s ? '' : 'Melde dich auf einer Webseite an – Volt fragt dann, ob das Passwort gespeichert werden soll.');
    list.appendChild(e);
  } else {
    for (const e of items) list.appendChild(row(e));
  }
  const nv = $('never'), nt = $('never-title');
  nv.hidden = nt.hidden = !data.never.length;
  nv.replaceChildren(...data.never.map(o => {
    const r = el('div', 'row');
    const m = el('div', 'main');
    m.append(el('span', 'name', o.replace(/^https?:\/\//, '')));
    const acts = el('div', 'acts');
    acts.append(iconBtn('del', 'Entfernen', async () => { await api.invoke('pw.removeNever', o); load(); }));
    r.append(favicon(o), m, acts);
    return r;
  }));
}

function row(e) {
  const r = el('div', 'row');
  const main = el('div', 'main');
  const a = el('a', null, e.host);
  a.href = e.origin;
  main.append(a, el('small', null, e.username || '(kein Benutzername)'));
  const secret = el('span', 'pw-secret', shown.has(e.id) ? shown.get(e.id) : '••••••••••');
  secret.setAttribute('data-no-i18n', '');
  const acts = el('div', 'acts');
  acts.append(
    icon(EYE, shown.has(e.id) ? 'Verbergen' : 'Anzeigen', async () => {
      if (shown.has(e.id)) shown.delete(e.id);
      else { const v = await api.invoke('pw.reveal', e.id); if (v != null) shown.set(e.id, v); }
      render();
    }),
    icon(COPY, 'Passwort kopieren', async () => { if (await api.invoke('pw.copy', e.id)) say('Passwort kopiert – wird in 30 Sekunden wieder gelöscht'); }),
    iconBtn('edit', 'Bearbeiten', () => edit(r, e)),
    iconBtn('del', 'Löschen', async () => {
      if (!confirm(`Passwort für ${e.host}${e.username ? ' (' + e.username + ')' : ''} wirklich löschen?`)) return;
      await api.invoke('pw.remove', e.id); shown.delete(e.id); load();
    })
  );
  r.append(favicon(e.origin), main);
  if (e.weak) r.append(el('span', 'badge', 'Schwach'));
  if (e.reused) r.append(el('span', 'badge reuse', 'Mehrfach'));
  r.append(secret, acts);
  return r;
}

function edit(r, e) {
  if (r.classList.contains('editing')) return;
  r.classList.add('editing');
  const box = el('div', 'pw-edit-box');
  const u = el('input', 'pw-edit'); u.value = e.username; u.placeholder = 'Benutzername';
  const p = el('input', 'pw-edit'); p.type = 'password'; p.placeholder = 'Neues Passwort (leer = unverändert)'; p.autocomplete = 'new-password';
  const ok = el('button', 'btn primary', 'Speichern'); ok.type = 'button';
  const no = el('button', 'btn', 'Abbrechen'); no.type = 'button';
  ok.addEventListener('click', async () => { await api.invoke('pw.update', e.id, { username: u.value, password: p.value || undefined }); shown.delete(e.id); load(); });
  no.addEventListener('click', () => render());
  box.append(u, p, no, ok);
  r.appendChild(box);
  u.focus();
}

// Hinzufügen
const form = $('add-form');
$('add').addEventListener('click', () => { form.hidden = !form.hidden; if (!form.hidden) $('add-site').focus(); });
$('add-cancel').addEventListener('click', () => { form.hidden = true; form.reset(); });
$('add-fill').addEventListener('click', async () => {
  const p = $('add-pass');
  p.value = await api.invoke('pw.generate', 20);
  p.type = 'text';
});
form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const r = await api.invoke('pw.add', $('add-site').value, $('add-user').value, $('add-pass').value);
  if (!r.ok) { say('Konnte nicht gespeichert werden: ' + (r.error || '')); return; }
  form.reset(); form.hidden = true; $('add-pass').type = 'password';
  say('Passwort gespeichert');
  load();
});

// Generator
$('gen').addEventListener('click', async () => {
  const pw = await api.invoke('pw.generate', 20);
  await api.invoke('pw.copyText', pw);
  notice.replaceChildren(el('span', 'gen-out', pw), ' – kopiert (wird in 30 Sekunden wieder gelöscht)');
  notice.firstChild.setAttribute('data-no-i18n', '');
  notice.hidden = false;
  clearTimeout(say.t);
  say.t = setTimeout(() => { notice.hidden = true; }, 8000);
});

q.addEventListener('input', render);
api.on('passwords-changed', load);
load();
