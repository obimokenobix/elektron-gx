'use strict';
const { api, el } = window.ui;
const $ = (id) => document.getElementById(id);
const LOC = () => document.documentElement.lang || 'de-AT';
let st = null;
let mode = 'profi';
let conv = 'c' + Date.now().toString(36);
let busy = false;
let cur = null; // { box, textEl, thinkEl, raw, think }

const IDEAS = {
  profi: ['Erklär mir, wie ein VPN funktioniert', 'Was ist der Unterschied zwischen RAM und SSD?'],
  witzig: ['Erzähl mir einen Witz über Gamer', 'Beschreib Montag als Bösewicht in einem Spiel'],
  kreativ: ['Gib mir 5 Namen für einen Gaming-Clan', 'Schreib ein kurzes Gedicht über Blitze'],
  uebersetzer: ['Good luck, have fun!', 'Where is the nearest train station?'],
  coder: ['Schreib eine Funktion, die prüft, ob ein Wort ein Palindrom ist', 'Was macht async/await in JavaScript?'],
  lehrer: ['Erklär mir Bruchrechnen mit Pizza', 'Wie funktioniert Photosynthese?'],
  denker: ['Ein Schläger und ein Ball kosten 1,10 €. Der Schläger kostet 1 € mehr. Was kostet der Ball?', 'Welche Zahl kommt als Nächstes: 2, 6, 12, 20, …?']
};

// ---------------------------------------------------------------- einfache Formatierung (ohne HTML aus der KI)
function render(target, text) {
  target.replaceChildren();
  const parts = text.split(/```/);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      const pre = el('pre');
      const code = el('code', null, part.replace(/^[\w+-]*\n/, ''));
      pre.appendChild(code);
      target.appendChild(pre);
      return;
    }
    const re = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
    let last = 0, m;
    while ((m = re.exec(part))) {
      target.append(part.slice(last, m.index));
      const t = m[0];
      target.appendChild(t.startsWith('**') ? el('b', null, t.slice(2, -2)) : el('code', null, t.slice(1, -1)));
      last = m.index + t.length;
    }
    target.append(part.slice(last));
  });
}

function addMsg(who, text) {
  $('hello').hidden = true;
  const box = el('div', 'msg ' + who);
  box.setAttribute('data-no-i18n', '');
  const body = el('div');
  render(body, text);
  box.appendChild(body);
  $('msgs').appendChild(box);
  scroll();
  return { box, body };
}
function scroll() { const m = $('msgs'); m.scrollTop = m.scrollHeight; }

// ---------------------------------------------------------------- Modi & Zustand
function renderModes() {
  const box = $('modes');
  box.replaceChildren(...(st ? st.modes : []).map(m => {
    const b = el('button', m.id === mode ? 'on' : null, m.name);
    b.type = 'button';
    b.addEventListener('click', () => { mode = m.id; renderModes(); renderIdeas(); $('q').focus(); });
    return b;
  }));
}
function renderIdeas() {
  $('ideas').replaceChildren(...(IDEAS[mode] || []).map(t => {
    const b = el('button', null, t);
    b.type = 'button';
    b.addEventListener('click', () => { $('q').value = t; send(); });
    return b;
  }));
}
function gb(n) { return (n / 1e9).toLocaleString(LOC(), { maximumFractionDigits: 2 }) + ' GB'; }

function applyStatus(s) {
  st = s;
  const ready = ['installed', 'loading', 'ready'].includes(s.status);
  $('setup').hidden = ready;
  $('chat').hidden = !ready;
  $('legal').textContent = `Modell: ${s.model} – Lizenz ${s.license}`;
  const dl = s.status === 'downloading' || s.status === 'checking';
  $('progress').hidden = !dl;
  $('install').hidden = dl;
  $('cancel').hidden = s.status !== 'downloading';
  if (dl) {
    $('bar').style.width = (s.percent || 0) + '%';
    $('ptext').textContent = s.status === 'checking' ? 'Prüfe Download …' : s.total ? `${gb(s.got || 0)} von ${gb(s.total)} (${s.percent} %)` : `${s.percent || 0} %`;
  }
  $('serr').hidden = !s.error || ready;
  $('serr').textContent = s.error || '';
  const stEl = $('status');
  stEl.textContent = s.status === 'loading' ? 'Funkia startet …' : (s.error && ready ? s.error : s.status === 'ready' ? `Bereit · ${s.gpu && s.gpu !== 'cpu' && s.gpu !== false ? 'Grafikkarte (' + s.gpu + ')' : 'Prozessor'}` : '');
  renderModes();
}

// ---------------------------------------------------------------- Senden
async function send(textArg) {
  const q = $('q');
  const text = (textArg != null ? textArg : q.value).trim();
  if (!text || busy) return;
  q.value = ''; autosize();
  addMsg('me', text);
  const { box, body } = addMsg('ai', '');
  body.classList.add('cursor');
  cur = { box, body, raw: '', think: '', thinkEl: null };
  setBusy(true);
  try {
    const answer = await api.invoke('funkia.ask', conv, mode, text);
    cur.raw = answer || cur.raw;
    render(body, cur.raw.trim() || '…');
    addActs(box, cur.raw);
  } catch (e) {
    box.classList.add('err');
    render(body, String(e && e.message || e).replace(/^Error invoking remote method 'internal': (Error: )?/, ''));
  } finally {
    body.classList.remove('cursor');
    cur = null;
    setBusy(false);
  }
}
function addActs(box, text) {
  const acts = el('div', 'acts');
  const copy = el('button', null, 'Kopieren');
  copy.type = 'button';
  copy.addEventListener('click', () => { navigator.clipboard.writeText(text.trim()).then(() => { copy.textContent = 'Kopiert ✓'; setTimeout(() => { copy.textContent = 'Kopieren'; }, 1500); }); });
  acts.appendChild(copy);
  box.appendChild(acts);
}
function setBusy(b) {
  busy = b;
  $('send').hidden = b;
  $('stop').hidden = !b;
}

api.on('funkia-chunk', (c) => {
  if (!cur || c.conv !== conv) return;
  if (c.thought) {
    if (!cur.thinkEl) {
      cur.thinkEl = el('details', 'think');
      cur.thinkEl.appendChild(el('summary', null, 'Funkia denkt nach …'));
      cur.thinkText = el('div');
      cur.thinkEl.appendChild(cur.thinkText);
      cur.box.insertBefore(cur.thinkEl, cur.body);
    }
    cur.think += c.text;
    cur.thinkText.textContent = cur.think;
  } else {
    if (cur.thinkEl) cur.thinkEl.querySelector('summary').textContent = 'Gedankengang anzeigen';
    cur.raw += c.text;
    render(cur.body, cur.raw.replace(/^\s+/, ''));
  }
  scroll();
});
api.on('funkia-status', applyStatus);

// ---------------------------------------------------------------- Eingabe
const q = $('q');
function autosize() { q.style.height = 'auto'; q.style.height = Math.min(180, q.scrollHeight) + 'px'; }
q.addEventListener('input', autosize);
q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
$('form').addEventListener('submit', (e) => { e.preventDefault(); send(); });
$('stop').addEventListener('click', () => api.invoke('funkia.stop'));
$('new').addEventListener('click', () => {
  api.invoke('funkia.forget', conv);
  conv = 'c' + Date.now().toString(36);
  $('msgs').replaceChildren($('hello'));
  $('hello').hidden = false;
  q.focus();
});
$('install').addEventListener('click', () => api.invoke('funkia.download'));
$('cancel').addEventListener('click', () => api.invoke('funkia.cancel'));

(async () => {
  applyStatus(await api.invoke('funkia.status'));
  const p = new URLSearchParams(location.search);
  if (p.get('mode') && st.modes.some(m => m.id === p.get('mode'))) mode = p.get('mode');
  renderModes(); renderIdeas();
  if (p.get('q') && !$('chat').hidden) send(p.get('q').slice(0, 8000));
  else if (p.get('q')) q.value = p.get('q').slice(0, 8000);
  q.focus();
})();
