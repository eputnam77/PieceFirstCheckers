import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../src/coach.js';
import { countResult } from '../src/ladder.js';

test('a win goes up a level and a loss down one, within the levels', () => {
  const at = (result, level) => countResult({ result, on: true, level, counted: false });
  assert.equal(at(1, 2).level, 3); assert.equal(at(-1, 2).level, 1); assert.equal(at(0, 2).level, 2);
  assert.equal(at(1, LEVELS.length - 1).level, LEVELS.length - 1); assert.equal(at(-1, 0).level, 0);
  assert.match(at(1, 2).note, /Silver/); assert.ok(at(0, 2).counted);
});
test('only the first result of a game counts', () => {
  const first = countResult({ result: -1, on: true, level: 3, counted: false }), again = countResult({ result: 1, on: true, level: first.level, counted: first.counted });
  assert.equal(first.level, 2); assert.equal(again.level, 2); assert.match(again.note, /first result/);
});
test('with the ladder off nothing changes, and nothing is said', () => {
  for (const counted of [true, false]) assert.deepEqual(countResult({ result: 1, on: false, level: 3, counted }), { level: 3, note: '', counted: true });
});
