'use strict';
// node test/avolos.test.js – prüft die Logik der Avolos-Engine und des Spiel-Schutzes
const assert = require('assert');
const a = require('../avolos.js');
const { registrable } = require('../protect.js');

// GPU-Profile
assert.deepStrictEqual(a.gpuSwitches('sparsam'), [['force_low_power_gpu']]);
assert.ok(a.gpuSwitches('leistung').some(s => s[0] === 'force_high_performance_gpu'));
assert.ok(!a.gpuSwitches('ausgewogen').some(s => /force_/.test(s[0])));
assert.strictEqual(a.gpuProfileOf({ highPerfGpu: true }), 'leistung');
assert.strictEqual(a.gpuProfileOf({ highPerfGpu: false }), 'ausgewogen');
assert.strictEqual(a.gpuProfileOf({ gpuProfile: 'sparsam', highPerfGpu: true }), 'sparsam');
assert.strictEqual(a.gpuProfileOf({ gpuProfile: 'quatsch' }), 'leistung');

// RAM
assert.strictEqual(a.memoryPressure(1, 16), true);
assert.strictEqual(a.memoryPressure(4, 16), false);
assert.strictEqual(a.memoryPressure(1, 0), false);

// Energie
assert.strictEqual(a.energyActive('auto', true), true);
assert.strictEqual(a.energyActive('auto', false), false);
assert.strictEqual(a.energyActive('an', false), true);
assert.strictEqual(a.energyActive('aus', true), false);
assert.strictEqual(a.sleepMinutes(30, true), 10);
assert.strictEqual(a.sleepMinutes(5, true), 5);
assert.strictEqual(a.sleepMinutes(30, false), 30);

// Referrer kürzen
assert.strictEqual(a.trimReferrer('https://www.derstandard.at/story/123/geheim?x=1', 'https://ads.example.com/p.js', registrable), 'https://www.derstandard.at/');
assert.strictEqual(a.trimReferrer('https://www.derstandard.at/story/123', 'https://images.derstandard.at/a.jpg', registrable), null); // gleiche Seite
assert.strictEqual(a.trimReferrer('https://www.derstandard.at/', 'https://ads.example.com/', registrable), null); // schon gekürzt
assert.strictEqual(a.trimReferrer('', 'https://ads.example.com/', registrable), null);
assert.strictEqual(a.trimReferrer('elektron://start/index.html', 'https://ads.example.com/', registrable), null);

// Spiel-Schutz: Programmliste lesen und Spiel finden
const csv = [
  '"System Idle Process","0","Services","0","8 K"',
  '"explorer.exe","4120","Console","1","150.300 K"',
  '"VALORANT-Win64-Shipping.exe","9921","Console","1","3.100.000 K"',
  '"Discord.exe","5500","Console","1","300.000 K"'
].join('\r\n');
const running = a.parseTasklist(csv);
assert.ok(running.has('valorant-win64-shipping.exe'));
assert.ok(running.has('explorer.exe'));
assert.deepStrictEqual(a.findGame(running), { exe: 'valorant-win64-shipping.exe', name: 'VALORANT' });
assert.strictEqual(a.findGame(new Set(['explorer.exe', 'discord.exe'])), null);
assert.strictEqual(a.findGame(new Set(['unrealeditor.exe'])), null); // Unreal Editor ist kein Spiel
assert.deepStrictEqual(a.findGame(new Set(['meinspiel.exe']), ['meinspiel.exe']), { exe: 'meinspiel.exe', name: 'Meinspiel' });

// Eigene Spiele säubern
assert.deepStrictEqual(a.cleanCustomGames('MeinSpiel.exe, C:\\Games\\Super Game.exe; anderes'), ['meinspiel.exe', 'super game.exe', 'anderes.exe']);
assert.deepStrictEqual(a.cleanCustomGames(['<script>.exe', '', 'ok.exe', 'ok.exe']), ['ok.exe']);
assert.deepStrictEqual(a.cleanCustomGames({ kaputt: true }), []);
assert.strictEqual(a.prettyExe('palworld-win64-shipping.exe'), 'Palworld');

console.log('avolos ok');
