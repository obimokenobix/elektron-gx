// Vorübergehender Test: lädt das Funkia-Modell und testet funkia.js (alle Modi, Abbrechen, Entladen).
import fs from 'fs';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const funkia = require('../funkia.js');

const file = process.env.RUNNER_TEMP + '/Qwen3.5-2B-Q4_K_M.gguf';
const r = await fetch(funkia.MODEL.url, { redirect: 'follow' });
await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(file));
process.env.ELEKTRON_FUNKIA_MODEL = file;
process.env.ELEKTRON_TEST = '1';
funkia.init({ dataDir: process.env.RUNNER_TEMP, onChange: (s) => { if (s.status !== 'ready') console.log('STATUS', s.status, s.error || ''); } });
const t = Date.now();
await funkia.ensureLoaded();
console.log('GELADEN in', ((Date.now() - t) / 1000).toFixed(1), 's', funkia.status().gpu);
const tests = [
  ['a', 'profi', 'Was ist die Hauptstadt von Österreich?'],
  ['a', 'profi', 'Und wie viele Einwohner hat sie ungefähr?'],
  ['b', 'witzig', 'Erklär mir in zwei Sätzen, was RAM ist.'],
  ['c', 'uebersetzer', 'The quick brown fox jumps over the lazy dog because it was late for school.'],
  ['d', 'coder', 'Schreib eine JavaScript-Funktion, die prüft, ob eine Zahl eine Primzahl ist.'],
  ['e', 'denker', 'Ein Schläger und ein Ball kosten zusammen 1,10 €. Der Schläger kostet 1 € mehr als der Ball. Was kostet der Ball?']
];
for (const [conv, mode, q] of tests) {
  const a = Date.now(); let n = 0, th = 0;
  const out = await funkia.ask(conv, mode, q, (c) => { if (c.thought) th++; else n++; });
  console.log(`--- ${mode} (${((Date.now() - a) / 1000).toFixed(1)} s, ${n} Stücke, ${th} Denk-Stücke)\n${out.trim()}\n`);
}
// Abbrechen
setTimeout(() => funkia.stop(), 800);
const ab = await funkia.ask('f', 'kreativ', 'Schreib eine sehr lange Geschichte über einen Fuchs.', () => {});
console.log('ABGEBROCHEN nach', ab.length, 'Zeichen');
await funkia.unload();
console.log('ENTLADEN', funkia.status().status);
