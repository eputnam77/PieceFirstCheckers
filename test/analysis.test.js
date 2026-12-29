import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, entryOf, WIN, winChance } from '../src/analysis.js';
import { Board, findMove, moveId, parseMoves } from '../src/board.js';
import { chooseMove, gradeMove, hintsFor, LEVELS, levelSearch, nextLevel } from '../src/coach.js';
import { canBeJumped, moveFacts, outcome } from '../src/explain.js';
import { goodPoints } from '../src/wording.js';
import { nodeEngine } from './engine.js';

const search = await nodeEngine();
const read = (fen, o = {}) => analyze({ board: typeof fen === 'string' ? Board.fromFen(fen) : fen, search, depths: [7, 11], ms: 20000, ...o });

test('every legal move is read, best first, with a line that can be played', async () => {
  const an = await read(Board.start());
  assert.equal(an.moves.length, 7);
  for (let i = 1; i < 7; i++) assert.ok(an.moves[i - 1].score >= an.moves[i].score);
  for (const m of an.moves) { let b = an.board; for (const x of m.line) { assert.ok(findMove(b, moveId(x))); b = b.play(x); } assert.ok(m.line.length >= 6); }
});
test('the worst move is a mistake, and the coach can say what it does', async () => {
  const an = await read('B:W20,24,27,28,31,32:B1,2,3,10,11,12'), worst = an.moves.at(-1), facts = moveFacts(an.board, worst, an.moves[0]);
  assert.ok(gradeMove(an, worst.id).flagged);
  assert.ok(facts.some(f => ['loses', 'losing', 'missed', 'letsCrown'].includes(f.type)), JSON.stringify(facts));
});
test('a shot is found, and called one', async () => {
  // 7-11 12x3 11x18x27: one given up, two taken, and it stays that way.
  const an = await read('B:W12,13,15,17,19,20,23:B6,7,8,9,10,21,24', { depths: [9, 13] }), [best] = an.moves, o = outcome(an.board, best.line);
  assert.equal(best.id, '7-11'); assert.equal(o.lost, 1); assert.equal(o.took, 2);
  const [first] = goodPoints(moveFacts(an.board, best, best));
  assert.match(first, /shot: you give up one and take two/);
});
test('backing up a piece is only claimed when it closes a jump', async () => {
  const claims = async (fen, id) => { const an = await read(fen, { depths: [7] }); return moveFacts(an.board, entryOf(an, id)).filter(f => f.type === 'supports').flatMap(f => f.at); };
  // A jump over 17 would land on 22. Nothing can jump over 13: it's on the edge.
  assert.deepEqual(await claims('W:W17,21,25,26,27,28,29,30,31,32:B1,2,3,4,5,6,7,8,9,19', '25-22'), [17]);
  assert.deepEqual(await claims('W:W13,21,30,31,32:B1,2,3,4,5', '21-17'), []);
});
test('a piece won and then lost again is not called a win', async () => {
  const b = Board.fromFen('W:W21,22,23,25,26,27,28,30,32:B1,2,4,6,7,12,13,14,16'), line = [];
  let x = b; for (const id of ['23-19', '16x23', '27x18x9', '1-5', '26-23', '5x14']) { const m = findMove(x, id); line.push(m); x = x.play(m); }
  const o = outcome(b, line); assert.equal(o.took, 2); assert.equal(o.net, 0);
});
test('winning at once scores as won', async () => {
  const an = await read('B:W18:BK14,K1');
  assert.ok(an.moves[0].score > WIN); assert.equal(winChance(an.moves[0].score), 1);
});
test('the same position gives the same read, whatever was asked before', async () => {
  const fen = 'B:W18,21,25,26,29,30,31,32:B1,2,3,5,6,7,9,10', fresh = await nodeEngine();
  const a = await analyze({ board: Board.fromFen(fen), search: fresh, depths: [9], ms: 20000 });
  await read(Board.start());
  await read(fen);
  const b = await read(fen, { depths: [9] });
  assert.ok(Math.abs(a.moves[0].score - b.moves[0].score) <= 25, `${a.moves[0].score} ${b.moves[0].score}`);
});
test('coming back to a position for the third time is a draw, not a win', async () => {
  const b = Board.fromFen('B:WK32:BK1,K3'), after = b.play(parseMoves(b, '1-5')[0]);
  const an = await read(b, { history: [after, b, after], depths: [5] });
  assert.equal(entryOf(an, '1-5').score, 0);
});
test('both builds of the engine agree', async () => {
  const scalar = await nodeEngine('marcher-scalar'), job = { board: Board.start(), depth: 9, ms: 20000 };
  assert.equal((await (await nodeEngine())(job)).score, (await scalar(job)).score);
});
test('a hint is never graded a mistake', async () => {
  let b = Board.start(), n = 0;
  for (let i = 0; i < 30 && b.moves().length; i++) {
    const an = await read(b, { depths: [7], lines: false });
    for (const h of hintsFor(an, 'strong')) { n++; assert.ok(!gradeMove(an, h.id, 'strong').flagged); }
    assert.equal(hintsFor(an, 'beginner')[0].id, an.moves[0].id);
    b = b.play(an.moves[(i * 7) % an.moves.length].move);
  }
  assert.ok(n > 20);
});
test('stopping a read gives nothing', async () => assert.equal(await read(Board.start(), { stopped: () => true }), null));
test('levels choose legal moves; the lowest don\'t always choose the best', async () => {
  const an = await analyze({ board: Board.start(), search, ...levelSearch(LEVELS[0]) });
  let i = 0; const random = () => (i = (i * 16807 + 11) % 2147483647) / 2147483647;
  assert.ok(new Set(Array.from({ length: 60 }, () => moveId(chooseMove(an, LEVELS[0], random)))).size > 2);
  assert.equal(nextLevel(0, -1).step, 'bottom'); assert.equal(nextLevel(3, 1).level, 4);
});
test('what can be jumped is a matter of rules', () => {
  assert.deepEqual(canBeJumped(Board.fromFen('B:W19:B15,1'), 1), [15]);
  assert.deepEqual(canBeJumped(Board.fromFen('B:W19:B15,10'), 1), []);
});
