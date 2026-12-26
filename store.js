'use strict';
/*
 * Elektron – Datenablage für Lesezeichen, Verlauf und Downloads.
 * Alles liegt als JSON im Benutzerordner (%APPDATA%\Elektron GX – Ordnername aus der Zeit vor der Umbenennung).
 */
const fs = require('fs');
const path = require('path');

class JsonFile {
  constructor(file, fallback, backup = false) {
    this.file = file;
    this.backup = backup; // nur Lesezeichen – vom Verlauf soll nach dem Löschen keine Kopie übrig bleiben
    this.timer = null;
    this.writing = false;
    this.data = fallback;
    // Normale Datei, sonst die letzte gute Kopie (Stromausfall, Absturz beim Schreiben)
    for (const f of backup ? [file, file + '.bak'] : [file]) {
      try {
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (d && typeof d === 'object') { this.data = d; break; }
      } catch (e) {
        if (backup && f === file && e.code !== 'ENOENT') { try { fs.copyFileSync(file, file + '.defekt'); } catch {} }
      }
    }
  }
  save(delay = 600) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flushAsync(), delay);
  }
  // Im laufenden Betrieb im Hintergrund schreiben – die Oberfläche wartet nie auf die Festplatte
  async flushAsync() {
    if (this.writing) { this.save(300); return; }
    this.writing = true;
    this.closed = false;
    const tmp = this.file + '.neu';
    try {
      await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
      await fs.promises.writeFile(tmp, JSON.stringify(this.data));
      if (this.closed) return; // beim Beenden wurde schon ein neuerer Stand gespeichert
      if (this.backup) await fs.promises.copyFile(this.file, this.file + '.bak').catch(() => {});
      if (this.closed) return;
      await fs.promises.rename(tmp, this.file);
    } catch (e) { console.warn('Speichern fehlgeschlagen:', this.file, e.message); }
    finally { this.writing = false; }
  }
  /** Sofort und vollständig speichern (beim Beenden) */
  flush() {
    clearTimeout(this.timer);
    if (this.writing) this.closed = true;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.warn('Speichern fehlgeschlagen:', this.file, e.message); }
  }
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = (u) => {
  u = String(u || '');
  const h = u.indexOf('#');
  if (h >= 0) u = u.slice(0, h);
  return u.endsWith('/') ? u.slice(0, -1) : u;
};

function createStore(dir) {
  const bm = new JsonFile(path.join(dir, 'bookmarks.json'), { items: [] }, true);
  const hist = new JsonFile(path.join(dir, 'history.json'), { items: [] });
  const dl = new JsonFile(path.join(dir, 'downloads.json'), { items: [] });
  if (!Array.isArray(bm.data.items)) bm.data = { items: [] };
  if (!Array.isArray(bm.data.removed)) bm.data.removed = []; // für Volt Sync: gelöschte Lesezeichen { url, at }
  if (!Array.isArray(hist.data.items)) hist.data = { items: [] };
  if (!Array.isArray(dl.data.items)) dl.data = { items: [] };

  const MAX_HISTORY = 20000;

  // Schnelles Nachschlagen statt Durchsuchen aller Lesezeichen (wird bei jeder Änderung der Oberfläche gebraucht)
  let bmIndex = null, bmItems = null, bmCount = -1;
  const bookmarkIndex = () => {
    if (!bmIndex || bmItems !== bm.data.items || bmCount !== bm.data.items.length) {
      bmIndex = new Map();
      for (const b of bm.data.items) { const k = norm(b.url); if (!bmIndex.has(k)) bmIndex.set(k, b); }
      bmItems = bm.data.items; bmCount = bmItems.length;
    }
    return bmIndex;
  };
  // Kleingeschriebene Texte für die Vorschläge nur einmal berechnen
  const lower = new WeakMap();
  const lowered = (e) => {
    let l = lower.get(e);
    if (!l || l.url !== e.url || l.title !== e.title) {
      l = { url: e.url, title: e.title, u: e.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, ''), t: (e.title || '').toLowerCase() };
      lower.set(e, l);
    }
    return l;
  };

  const store = {
    // ---------------------------------------------------------- Lesezeichen
    bookmarks: () => bm.data.items,
    findBookmark: (url) => bookmarkIndex().get(norm(url)),
    addBookmark(url, title) {
      const ex = store.findBookmark(url);
      if (ex) return ex;
      const b = { id: uid(), url, title: title || url, created: Date.now() };
      bm.data.items.push(b);
      bm.save();
      return b;
    },
    updateBookmark(id, patch) {
      const b = bm.data.items.find(x => x.id === id);
      if (!b) return null;
      if (typeof patch.title === 'string') b.title = patch.title.slice(0, 200);
      if (typeof patch.url === 'string' && /^(https?|elektron|file):/i.test(patch.url)) b.url = patch.url;
      bmIndex = null;
      bm.save();
      return b;
    },
    removeBookmark(id) {
      const b = bm.data.items.find(x => x.id === id);
      bm.data.items = bm.data.items.filter(x => x.id !== id);
      if (b && /^https?:/i.test(b.url)) {
        bm.data.removed = bm.data.removed.filter(r => r.url !== b.url).concat({ url: b.url, at: Date.now() }).slice(-500);
      }
      bm.save();
    },
    removedBookmarks: () => bm.data.removed,
    /** Stand aus Volt Sync übernehmen: fehlende hinzufügen, auf anderen Geräten gelöschte entfernen. */
    applySyncedBookmarks(list, removed) {
      let changed = 0;
      const gone = new Map((removed || []).map(r => [norm(r.url), r.at || 0]));
      const before = bm.data.items.length;
      bm.data.items = bm.data.items.filter(b => { const at = gone.get(norm(b.url)); return !(at && at >= (b.created || 0)); });
      changed += before - bm.data.items.length;
      for (const { url, title, added } of list || []) {
        if (!/^https?:/i.test(url) || store.findBookmark(url)) continue;
        bm.data.items.push({ id: uid(), url, title: title || url, created: added || Date.now() });
        changed++;
      }
      bm.data.removed = (removed || []).slice(-500);
      if (changed) bm.save(); else bm.save(5000);
      return changed;
    },
    moveBookmark(id, toIndex) {
      const i = bm.data.items.findIndex(b => b.id === id);
      if (i < 0) return;
      const [b] = bm.data.items.splice(i, 1);
      bm.data.items.splice(Math.max(0, Math.min(toIndex, bm.data.items.length)), 0, b);
      bm.save();
    },
    importBookmarks(list) {
      let added = 0;
      for (const { url, title } of list) {
        if (!/^https?:/i.test(url) || store.findBookmark(url)) continue;
        bm.data.items.push({ id: uid(), url, title: title || url, created: Date.now() });
        added++;
      }
      bm.save();
      return added;
    },

    // ---------------------------------------------------------- Verlauf
    history: () => hist.data.items,
    addVisit(url, title) {
      if (!/^https?:/i.test(url)) return;
      const items = hist.data.items;
      const last = items[items.length - 1];
      if (last && norm(last.url) === norm(url) && Date.now() - last.time < 30000) {
        if (title) last.title = title;
        last.time = Date.now();
      } else {
        items.push({ id: uid(), url, title: title || url, time: Date.now() });
        if (items.length > MAX_HISTORY) items.splice(0, items.length - MAX_HISTORY);
      }
      hist.save(2000);
    },
    updateTitle(url, title) {
      const items = hist.data.items;
      for (let i = items.length - 1; i >= Math.max(0, items.length - 20); i--) {
        if (norm(items[i].url) === norm(url)) { items[i].title = title; hist.save(2000); return; }
      }
    },
    searchHistory(q, limit = 300) {
      const s = String(q || '').toLowerCase().trim();
      const out = [];
      for (let i = hist.data.items.length - 1; i >= 0 && out.length < limit; i--) {
        const h = hist.data.items[i];
        if (!s || h.url.toLowerCase().includes(s) || (h.title || '').toLowerCase().includes(s)) out.push(h);
      }
      return out;
    },
    removeVisit(id) {
      hist.data.items = hist.data.items.filter(h => h.id !== id);
      hist.save(300);
    },
    clearHistory(sinceMs) {
      if (sinceMs) {
        const cut = Date.now() - sinceMs;
        hist.data.items = hist.data.items.filter(h => h.time < cut);
      } else {
        hist.data.items = [];
      }
      hist.save(100);
    },

    // ---------------------------------------------------------- Vorschläge
    suggest(q, limit = 6) {
      const s = String(q || '').toLowerCase().trim();
      if (!s) return [];
      const map = new Map();
      const add = (url, title, score, kind) => {
        const k = norm(url);
        const cur = map.get(k);
        if (cur) { cur.score += score; if (kind === 'bookmark') cur.kind = 'bookmark'; }
        else map.set(k, { url, title, score, kind });
      };
      const match = (e) => {
        const { u, t } = lowered(e);
        if (u.startsWith(s)) return 3;
        if (t.startsWith(s)) return 2;
        if (u.includes(s) || t.includes(s)) return 1;
        return 0;
      };
      for (const b of bm.data.items) {
        const m = match(b);
        if (m) add(b.url, b.title, 6 + m * 2, 'bookmark');
      }
      const now = Date.now();
      const items = hist.data.items;
      for (let i = items.length - 1; i >= Math.max(0, items.length - 6000); i--) {
        const h = items[i];
        const m = match(h);
        if (!m) continue;
        const ageDays = (now - h.time) / 86400000;
        add(h.url, h.title, m + 1 / (1 + ageDays), 'history');
      }
      return [...map.values()].sort((a, b) => b.score - a.score).slice(0, limit);
    },

    // ---------------------------------------------------------- Downloads
    downloads: () => dl.data.items,
    addDownload(d) {
      dl.data.items.unshift(d);
      if (dl.data.items.length > 300) dl.data.items.length = 300;
      dl.save();
      return d;
    },
    updateDownload(id, patch, saveNow = false) {
      const d = dl.data.items.find(x => x.id === id);
      if (!d) return null;
      Object.assign(d, patch);
      dl.save(saveNow ? 50 : 1500);
      return d;
    },
    removeDownload(id) {
      dl.data.items = dl.data.items.filter(d => d.id !== id);
      dl.save();
    },
    clearDownloads() {
      dl.data.items = dl.data.items.filter(d => d.state === 'progressing');
      dl.save();
    },

    flushAll() { bm.flush(); hist.flush(); dl.flush(); }
  };
  // abgebrochene Downloads vom letzten Mal markieren
  for (const d of dl.data.items) if (d.state === 'progressing') d.state = 'interrupted';
  return store;
}

module.exports = { createStore, uid };
