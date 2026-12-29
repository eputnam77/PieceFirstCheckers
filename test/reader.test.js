import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/analysis.js';
import { Board } from '../src/board.js';
import { createOpponent, createReader, tryRead } from '../src/reader.js';

const soon = () => new Promise(r => setTimeout(r, 0));
const opts = { stopped: () => false }, full = { complete: true, moves: [1] };
test('a read is tried twice for the engine, once for our own bug, and not when stopped', async () => {
  let n = 0; const seen = [], report = kind => seen.push(kind);
  assert.deepEqual(await tryRead(async () => ++n > 1 ? full : null, opts, report), { an: full });
  n = 0; assert.equal((await tryRead(async () => { n++; return null; }, opts, report)).why, 'engine'); assert.equal(n, 2);
  n = 0; assert.equal((await tryRead(async () => { n++; throw new Error('x'); }, opts, report)).why, 'bug'); assert.equal(n, 1);
  assert.equal((await tryRead(async () => null, { stopped: () => true }, report)).why, 'stopped');
  assert.deepEqual(seen, ['engine', 'bug']);
});
function reading(analyzeWith) {
  const n = { board: Board.start() }; let calls = 0, reads = 0;
  const r = createReader({ analyze: async o => { calls++; return analyzeWith(o); }, down: () => '', report() {}, options: (w, stopped) => ({ stopped }), onRead: () => { reads++; r.schedule(); },
    wanted: () => [...(n.analysis || n.unread ? [] : [{ n, threat: false, priority: 5 }]), ...(n.threat || n.noThreat ? [] : [{ n, threat: true, priority: 4 }])] });
  return { n, r, get calls() { return calls; } };
}
test('a position that can\'t be read is given up on, not tried forever', async () => {
  for (const bad of [() => { throw new Error('x'); }, () => null, () => ({ ...full, complete: false })]) {
    const t = reading(bad); t.r.schedule(); await soon();
    assert.ok(t.n.unread && t.n.noThreat && !t.n.analysis); assert.ok(t.calls <= 4); assert.ok(!t.r.busy);
  }
  const t = reading(() => full); t.r.schedule(); await soon(); assert.equal(t.n.analysis, full); assert.equal(t.n.threat, full);
});
function opponent(answers) {
  let node = { id: 1 }, game = 'a'; const played = [], stuck = [];
  const o = createOpponent({ analyze: async () => answers.shift(), node: () => node, gameId: () => game, level: () => 'L', canPlay: () => true, options: (n, l, stopped) => ({ stopped }),
    play: (an, lv) => { played.push([an, lv]); node = { id: 2 }; }, onStuck: () => stuck.push(1), report() {}, wait: async () => {} });
  return { o, played, stuck, node: () => node, go: n => { node = n; }, start: g => { game = g; o.reset(); } };
}
test('one failed read doesn\'t stop the AI; two do, until it\'s asked to try again', async () => {
  const a = opponent([null, full]); a.o.turn(); await soon(); assert.deepEqual(a.played, [[full, 'L']]);
  const b = opponent([null, null, full]); b.o.turn(); await soon();
  assert.equal(b.played.length, 0); assert.ok(b.o.stuck(b.node())); assert.equal(b.stuck.length, 1);
  b.o.turn(); await soon(); assert.equal(b.played.length, 0);
  b.o.retry(); await soon(); assert.equal(b.played.length, 1);
});
test('a move read for a game that\'s gone isn\'t played', async () => {
  const t = opponent([full]); t.o.turn(); t.start('b'); t.go({ id: 9 }); await soon(); assert.equal(t.played.length, 0);
});
test('a read that runs out of time falls back to a shallower one, or says it isn\'t complete', async () => {
  const engine = limit => async ({ depth }) => ({ from: 0, to: 0, score: depth, depth, done: depth <= limit });
  const at = (limit, depths = [7, 11]) => analyze({ board: Board.start(), search: engine(limit), depths, lines: false });
  let an = await at(20); assert.deepEqual([an.depth, an.complete], [11, true]);
  an = await at(7); assert.deepEqual([an.depth, an.complete], [7, true]);
  an = await at(5); assert.deepEqual([an.depth, an.complete], [5, true]);
  an = await at(3); assert.deepEqual([an.depth, an.complete], [3, true]);
  an = await at(0); assert.equal(an.complete, false);
  an = await at(0, [1]); assert.deepEqual([an.complete, an.moves.length], [false, 7]);
});
