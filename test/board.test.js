import test from 'node:test';
import assert from 'node:assert/strict';
import { BLACK, Board, KING, WHITE, colOf, fromBit, moveName, neighbors, parseMoves, rowOf, squareAt, toBits } from '../src/board.js';
import { Game } from '../src/game.js';

const names = fen => Board.fromFen(fen).moves().map(moveName).sort();
const perft = (b, d) => d === 0 ? 1 : b.moves().reduce((n, m) => n + perft(b.play(m), d - 1), 0);

test('move counts from the start match the published ones', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(d => perft(Board.start(), d)), [7, 49, 302, 1469, 7361, 36768]);
});
test('squares are numbered as in checkers books', () => {
  assert.equal(squareAt(0, 1), 1); assert.equal(squareAt(7, 6), 32); assert.equal(squareAt(0, 0), 0);
  for (let s = 1; s <= 32; s++) assert.equal(squareAt(rowOf(s), colOf(s)), s);
  assert.deepEqual(neighbors(4), [8]); assert.deepEqual(neighbors(1), [5, 6]);
});
test('a jump must be taken, and finished', () => {
  assert.deepEqual(names('B:W15,24:B11,1'), ['11x18']);
  assert.deepEqual(names('B:W15,23:B11,1'), ['11x18x27']);
});
test('a man that is crowned by a jump stops there', () => {
  const b = Board.fromFen('B:W25,26:B21'), [m] = b.moves();
  assert.equal(moveName(m), '21x30'); assert.ok(m.crowns);
  assert.equal(b.play(m).at(30), 3);
});
test('a king can jump round in a circle to where it began', () => {
  const b = Board.fromFen('B:W9,10,17,18:BK6'), all = b.moves().map(moveName);
  assert.ok(all.some(n => n.endsWith('x6') && n.split('x').length === 5), all.join(' '));
});
test('men don\'t jump backwards', () => assert.deepEqual(names('B:W10:B15'), ['15-18', '15-19']));
test('a side that can\'t move has lost', () => {
  assert.equal(Board.fromFen('W:W5:B1,K14').winner, BLACK);
  assert.equal(Board.fromFen('B:W21:B').winner, WHITE);
});
test('FEN goes out and back in; a bad one is refused', () => {
  const fen = 'B:W21,22,K30:B1,K2'; assert.equal(Board.fromFen(fen).fen, fen);
  for (const bad of ['', 'x', 'B:W33:B1', 'B:W1:B1', 'B:Q1:B2']) assert.throws(() => Board.fromFen(bad));
});
test('the engine\'s squares map back to ours', () => {
  const { p1, p2, player } = toBits(Board.start());
  assert.equal(player, 2);
  const on = bits => { const out = []; for (let i = 0; i < 64; i++) if (bits >> BigInt(i) & 1n) out.push(fromBit(i)); return out; };
  assert.deepEqual(on(p2), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); assert.equal(on(p1)[0], 21);
});
test('typed moves', () => {
  assert.equal(parseMoves(Board.start(), '11 to 15').map(moveName).join(), '11-15');
  assert.equal(parseMoves(Board.fromFen('B:W15,23:B11'), '11x27').length, 1);
  assert.equal(parseMoves(Board.start(), 'hello').length, 0);
});
test('a game is saved and read back, as PDN and as data', () => {
  const g = new Game();
  for (const t of ['11-15', '23-19', '8-11', '22-17']) g.play(parseMoves(g.node.board, t)[0]);
  const again = Game.fromPdn(g.toPdn({ Black: 'You "x"' }));
  assert.equal(again.node.board.key, g.node.board.key);
  assert.equal(Game.load(JSON.parse(JSON.stringify(g.save()))).node.board.key, g.node.board.key);
  assert.equal(Game.fromPdn('1. 11-15 {good} 23-19 (22-18 15x22) 2. 8-11 *').node.depth, 3);
  assert.throws(() => Game.fromPdn('1. 11-20'), /Move 1/);
});
test('taking back and trying another move keeps both', () => {
  const g = new Game(), [a, b] = g.node.board.moves();
  g.play(a); g.goto(g.root); g.play(b);
  assert.equal(g.root.children.length, 2); assert.equal(g.line().length, 2);
});
test('the third time in the same position is a draw', () => {
  const g = new Game(Board.fromFen('B:WK32,K30:BK1,K3'));
  const go = t => g.play(parseMoves(g.node.board, t)[0]);
  for (let i = 0; i < 2; i++) { assert.equal(g.result(), null); go('1-5'); go('32-28'); go('5-1'); go('28-32'); }
  assert.equal(g.result().winner, 0);
});
void KING;
test('a short jump that could go two ways is settled by the moves after it, or reported', () => {
  const read = moves => Game.fromPdn(`[FEN "B:W13,K18,19,25,26,27,28,29,30:B3,5,11,12,15"]\n1. ${moves}`), first = g => moveName(g.line()[1].move);
  // By 22 it takes the king on 18, by 24 the man on 19: whichever moves next is still there.
  assert.equal(first(read('15x31 19-15')), '15x22x31'); assert.equal(first(read('15x31 18-14')), '15x24x31');
  assert.ok(!read('15x31 19-15').unclear); assert.ok(read('15x31 13-9').unclear); assert.ok(!read('15x24x31 13-9').unclear);
  assert.throws(() => read('15x31 1-5'), /Move 2/);
});
test('a huge or deeply nested file is dealt with quickly', () => {
  const n = 200000, start = performance.now();
  assert.equal(Game.fromPdn(`1. 11-15 ${'('.repeat(n)}22-18${')'.repeat(n)} 23-19`).node.depth, 2);
  assert.ok(performance.now() - start < 2000);
});
