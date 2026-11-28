'use strict';
/*
 * HyperSearch-Index – Datenbank (SQLite mit Volltextsuche FTS5, in Node eingebaut).
 *  docs   – durchsuchbare Seiten (Titel, Beschreibung, Text)
 *  queue  – Adressen, die der Crawler noch besuchen will
 *  hosts  – robots.txt und letzter Besuch pro Webseite (für höfliches Crawlen)
 */
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE VIRTUAL TABLE IF NOT EXISTS docs USING fts5(
      url UNINDEXED, host UNINDEXED, lang UNINDEXED, fetched UNINDEXED,
      title, description, body,
      tokenize = 'unicode61 remove_diacritics 2'
    );
    CREATE TABLE IF NOT EXISTS pages (url TEXT PRIMARY KEY, rowid_doc INTEGER, fetched INTEGER, status INTEGER);
    CREATE TABLE IF NOT EXISTS queue (url TEXT PRIMARY KEY, host TEXT, depth INTEGER, due INTEGER, tries INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS queue_due ON queue(due);
    CREATE TABLE IF NOT EXISTS hosts (host TEXT PRIMARY KEY, robots TEXT, robots_at INTEGER, last_fetch INTEGER DEFAULT 0);
  `);
  return db;
}

module.exports = { open };
