import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoves } from '../src/board.js';
import { Game } from '../src/game.js';
import { createLog } from '../src/log.js';
import { KEY, DAMAGED, cleanSettings, loadSaved, writeSaved } from '../src/saved.js';
import { safeStorage } from '../src/storage.js';
import { trainingStore } from '../src/training.js';

const DEFAULTS = cleanSettings();
const holding = text => { const s = safeStorage(() => null); if (text !== undefined) s.setItem(KEY, text); return s; };
const played = (...moves) => { const g = new Game(); for (const t of moves) g.play(parseMoves(g.node.board, t)[0]); return g; };

test('whatever a setting holds, it comes back usable', () => {
  for (const k of Object.keys(DEFAULTS)) for (const bad of [null, [], {}, { a: 1 }, 'constructor', '', -1, 1.5, 99]) {
    const got = cleanSettings({ [k]: bad })[k];
    assert.deepEqual(got, k === 'folds' && JSON.stringify(bad) === '{}' ? {} : DEFAULTS[k], `${k}: ${JSON.stringify(bad)}`);
  }
  for (const bad of [null, [], 'x', 3]) assert.deepEqual(cleanSettings(bad), DEFAULTS);
  assert.deepEqual(cleanSettings({ level: 4, folds: { tips: true }, other: 1 }), { ...DEFAULTS, level: 4, folds: { tips: true } });
});
test('a game and its settings are saved and read back', () => {
  const s = holding(), game = played('11-15', '23-19');
  assert.ok(writeSaved(s, { settings: { ...DEFAULTS, level: 5 }, game, gameId: 'g1', counted: true }));
  const d = loadSaved(s);
  assert.equal(d.game.node.board.key, game.node.board.key); assert.equal(d.settings.level, 5);
  assert.deepEqual([d.gameId, d.counted, d.note], ['g1', true, '']); assert.equal(s.getItem(DAMAGED), null);
});
test('what the first version saved can still be read', () => {
  const d = loadSaved(holding(JSON.stringify({ settings: { level: 2 }, game: played('11-15').save(), gameId: 'old', finished: true })));
  assert.deepEqual([d.settings.level, d.game.line().length, d.gameId, d.counted, d.note], [2, 2, 'old', true, '']);
});
test('a damaged game is kept aside, and the player is told', () => {
  const good = played('11-15', '23-19', '8-11').save();
  const cut = JSON.stringify({ game: { ...good, moves: ['11-15', '99-1', '8-11'] }, gameId: 'g', settings: { level: 3 } }), a = holding(cut), d = loadSaved(a);
  assert.equal(d.game.line().length, 2); assert.match(d.note, /first 1 moves/); assert.equal(a.getItem(DAMAGED), cut); assert.equal(d.settings.level, 3);
  for (const text of ['{"game":{"fen":"bad"}}', '{"game":{"fen":"B:W21:B1","moves":null}}', 'not json', '[1]', '7']) {
    const s = holding(text), x = loadSaved(s);
    assert.equal(x.game.line().length, 1, text); assert.match(x.note, /couldn't be opened/, text); assert.equal(s.getItem(DAMAGED), text);
  }
  assert.equal(loadSaved(holding()).note, '');
});
test('two tabs both add to the coach\'s memory', () => {
  const kept = new Map(), local = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) };
  const a = trainingStore(safeStorage(() => local)), b = trainingStore(safeStorage(() => local)), row = id => ({ id, game: 'g', at: 1, answers: [] });
  a.add(row('1')); b.add(row('2')); a.add(row('3'));
  assert.deepEqual(a.rows.map(r => r.id), ['1', '2', '3']);
  b.clear(); a.add(row('4')); assert.deepEqual(a.rows.map(r => r.id), ['4']);
});
test('the problem log is short, and counts what repeats', () => {
  const log = createLog({ now: () => new Date(0) });
  assert.match(log.report(), /No problems/);
  for (let i = 0; i < 3; i++) log.add('engine', 'gone');
  assert.equal(log.entries.length, 1); assert.match(log.report({ version: 'v1' }), /version: v1[^]*engine \(3 times\): gone/);
  for (let i = 0; i < 200; i++) log.add('bug', new Error(`e${i}`));
  assert.equal(log.entries.length, 50);
});
