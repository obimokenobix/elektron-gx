// Vorübergehender Test: lädt das Funkia-Modell, prüft SHA-256 und lässt es auf Deutsch antworten.
import fs from 'fs';
import crypto from 'crypto';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { getLlama, LlamaChatSession } from 'node-llama-cpp';

const url = process.argv[2];
const file = '/tmp/funkia.gguf';
const t0 = Date.now();
const r = await fetch(url, { redirect: 'follow' });
if (!r.ok) throw new Error('Download ' + r.status);
await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(file));
const h = crypto.createHash('sha256');
await pipeline(fs.createReadStream(file), h);
console.log('GROESSE', fs.statSync(file).size, 'SHA256', h.digest('hex'), 'Download s', ((Date.now() - t0) / 1000).toFixed(1));

const llama = await getLlama({ gpu: false });
const model = await llama.loadModel({ modelPath: file });
const ctx = await model.createContext({ contextSize: 4096 });
for (const [mode, sys, q, think] of [
  ['Profi', 'Du bist Funkia, die KI im Browser Volt. Antworte immer auf Deutsch, kurz und richtig.', 'Was ist die Hauptstadt von Österreich und wie viele Einwohner hat sie ungefähr?', 0],
  ['Witzig', 'Du bist Funkia, die KI im Browser Volt. Antworte auf Deutsch, locker und mit einem Witz.', 'Erklär mir in zwei Sätzen, was RAM ist.', 0],
  ['Übersetzer', 'Du bist Funkia. Übersetze den Text ins Deutsche. Gib nur die Übersetzung aus.', 'The quick brown fox jumps over the lazy dog because it was late for school.', 0],
  ['Denker', 'Du bist Funkia. Denk gründlich nach und antworte auf Deutsch.', 'Ein Schläger und ein Ball kosten zusammen 1,10 €. Der Schläger kostet 1 € mehr als der Ball. Was kostet der Ball?', 1500]
]) {
  const seq = ctx.getSequence();
  const s = new LlamaChatSession({ contextSequence: seq, systemPrompt: sys });
  const a = Date.now();
  let n = 0;
  const out = await s.prompt(q, { maxTokens: 400, budgets: { thoughtTokens: think }, onTextChunk: () => { n++; } });
  console.log(`--- ${mode} (${((Date.now() - a) / 1000).toFixed(1)} s, ${n} Stücke)\n${out}\nWRAPPER ${s.chatWrapper.wrapperName}`);
  seq.dispose();
}
