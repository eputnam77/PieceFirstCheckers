import test from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../src/board.js';
import { EnginePool } from '../src/engine-client.js';

const job = { board: Board.start(), depth: 1, ms: 100 }, OK = { from: 0, to: 0, score: 5, depth: 1, done: true };
// A pool of fake workers. answer(message, worker number): what it posts back, or undefined for silence.
function pool(size, answer) {
  const timers = new Set(), errors = [], sent = []; let made = 0;
  const p = new EnginePool({ size, onError: (message, dead) => errors.push([message, dead]), later: (f, ms) => { const t = { f, ms }; timers.add(t); return t; }, cancel: t => timers.delete(t),
    make: () => { const n = ++made, w = { terminate() { w.gone = true; }, postMessage(m) { sent.push(m); const r = answer(m, n); if (r) queueMicrotask(() => w.onmessage({ data: { id: m.id, ...r } })); } }; return w; } });
  return { p, errors, sent, timers, get made() { return made; }, expire() { for (const t of [...timers]) { timers.delete(t); t.f(); } } };
}
test('a search is answered, and leaves no timer behind', async () => {
  const t = pool(1, () => ({ result: OK }));
  assert.deepEqual(await t.p.searcher(1)(job), OK); assert.equal(t.timers.size, 0); assert.equal(t.errors.length, 0);
});
test('a failed search is tried again in a new worker', async () => {
  const t = pool(1, (m, n) => n === 1 ? { error: 'broke' } : { result: OK });
  assert.deepEqual(await t.p.searcher(1)(job), OK); assert.equal(t.made, 2); assert.deepEqual(t.errors, [['broke', false]]);
});
test('a worker that stops answering is replaced', async () => {
  const t = pool(1, (m, n) => n === 1 ? undefined : { result: OK }), r = t.p.searcher(1)(job);
  assert.ok([...t.timers][0].ms > job.ms); t.expire();
  assert.deepEqual(await r, OK); assert.match(t.errors[0][0], /stopped answering/);
});
test('an answer that makes no sense counts as a failure', async () => {
  const t = pool(1, (m, n) => ({ result: n === 1 ? { ...OK, score: NaN } : OK }));
  assert.deepEqual(await t.p.searcher(1)(job), OK); assert.equal(t.made, 2);
});
test('when every worker is lost, all searches end and the page is told once', async () => {
  const t = pool(2, () => ({ error: 'broke' }));
  const all = await Promise.all([1, 2, 3, 4, 5].map(i => t.p.searcher(i)(job)));
  assert.ok(all.every(r => r === undefined)); assert.equal(t.errors.filter(([, dead]) => dead).length, 1);
  assert.equal(await t.p.searcher(1)(job), undefined);
});
test('the most urgent search goes first, and one nobody wants is dropped', async () => {
  const t = pool(1, () => ({ result: OK })), at = depth => ({ ...job, depth });
  const all = await Promise.all([t.p.searcher(1)(at(1)), t.p.searcher(1)(at(2)), t.p.searcher(9)(at(3)), t.p.searcher(5, () => true)(at(4))]);
  assert.deepEqual(t.sent.map(m => m.depth), [1, 3, 2]); assert.equal(all[3], undefined);
});
